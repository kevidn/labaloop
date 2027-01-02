import { describe, expect, it } from "vitest";
import { formatIdr } from "@/lib/audit/calculator";
import {
  buildAuditMessages,
  buildInternalWebMessages,
  buildProductAnalysisMessages,
  buildRegenerateMessages,
  extractJsonObject,
  parseAuditAiProposals,
  parseInternalWebCopy,
  parseProductAnalysis,
  parseRegenerateAiCopy,
} from "../prompts";

describe("extractJsonObject", () => {
  it("membaca JSON polos dan code fence", () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(extractJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("mengambil objek seimbang dari teks pembungkus", () => {
    expect(extractJsonObject('Berikut: {"a":"}"} selesai')).toEqual({ a: "}" });
  });

  it("menolak JSON terpotong dan array", () => {
    expect(extractJsonObject('{"a":')).toBeNull();
    expect(extractJsonObject("[1,2]")).toBeNull();
  });
});

describe("parseAuditAiProposals", () => {
  it("hanya mengambil SKU yang diminta dan melewati duplikat", () => {
    const raw = JSON.stringify({
      proposals: [
        { sku: "A", bundle: "Paket A", brief: "Brief A" },
        { sku: "ASING", bundle: "Paket X", brief: "Brief X" },
        { sku: "A", bundle: "Paket A kedua", brief: "Brief A kedua" },
        { sku: "B", bundle: "Paket B", brief: "Brief B" },
      ],
    });
    expect(parseAuditAiProposals(raw, ["A", "B", "C"])).toEqual({
      A: { bundle: "Paket A", brief: "Brief A" },
      B: { bundle: "Paket B", brief: "Brief B" },
    });
  });

  it("memotong field yang terlalu panjang dan melewati field kosong", () => {
    const raw = JSON.stringify({
      proposals: [
        { sku: "A", bundle: "b".repeat(700), brief: "t".repeat(900) },
        { sku: "B", bundle: "  ", brief: "Brief B" },
      ],
    });
    const parsed = parseAuditAiProposals(raw, ["A", "B"]);
    expect(parsed.A.bundle).toHaveLength(600);
    expect(parsed.A.brief).toHaveLength(800);
    expect(parsed.B).toBeUndefined();
  });

  it("mengembalikan objek kosong untuk JSON rusak", () => {
    expect(parseAuditAiProposals("bukan json", ["A"])).toEqual({});
  });
});

describe("parseRegenerateAiCopy", () => {
  it("menerima bundle dan brief valid", () => {
    expect(
      parseRegenerateAiCopy('{"bundle":"Paket baru","brief":"Brief baru"}'),
    ).toEqual({ bundle: "Paket baru", brief: "Brief baru" });
  });

  it("menolak bundle kosong dan memotong brief", () => {
    expect(parseRegenerateAiCopy('{"bundle":"","brief":"Isi"}')).toBeNull();
    const parsed = parseRegenerateAiCopy(
      JSON.stringify({ bundle: "Paket", brief: "t".repeat(900) }),
    );
    expect(parsed?.brief).toHaveLength(800);
  });
});

describe("parseProductAnalysis", () => {
  it("menerima hasil valid", () => {
    expect(
      parseProductAnalysis(
        JSON.stringify({
          description: "Deskripsi produk",
          highlights: ["Bahan lembut", "Warna netral"],
          visual_tips: ["Gunakan cahaya alami"],
        }),
      ),
    ).toEqual({
      description: "Deskripsi produk",
      highlights: ["Bahan lembut", "Warna netral"],
      visual_tips: ["Gunakan cahaya alami"],
    });
  });

  it("menolak field yang hilang dan menyaring daftar", () => {
    expect(parseProductAnalysis('{"description":"Hanya deskripsi"}')).toBeNull();
    const parsed = parseProductAnalysis(
      JSON.stringify({
        description: "d".repeat(700),
        highlights: ["", 123, "a", "b", "c", "d", "e", "f", "g"],
        visual_tips: ["1", "2", "3", "4", "5", "6"],
      }),
    );
    expect(parsed?.description).toHaveLength(600);
    expect(parsed?.highlights).toEqual(["a", "b", "c", "d", "e"]);
    expect(parsed?.visual_tips).toEqual(["1", "2", "3", "4"]);
  });

  it("memotong item highlight dan visual tip", () => {
    const parsed = parseProductAnalysis(
      JSON.stringify({
        description: "Deskripsi",
        highlights: ["h".repeat(200)],
        visual_tips: ["v".repeat(200)],
      }),
    );
    expect(parsed?.highlights[0]).toHaveLength(120);
    expect(parsed?.visual_tips[0]).toHaveLength(160);
  });
});

describe("parseInternalWebCopy", () => {
  it("menerima badge kosong bila field lain valid", () => {
    expect(
      parseInternalWebCopy(
        JSON.stringify({
          display_title: "Judul Produk",
          short_description: "Deskripsi singkat",
        }),
      ),
    ).toEqual({
      display_title: "Judul Produk",
      promo_badge: "",
      short_description: "Deskripsi singkat",
    });
  });

  it("menolak judul atau deskripsi kosong", () => {
    expect(
      parseInternalWebCopy(
        JSON.stringify({ display_title: " ", short_description: "Deskripsi" }),
      ),
    ).toBeNull();
    expect(
      parseInternalWebCopy(
        JSON.stringify({ display_title: "Judul", short_description: " " }),
      ),
    ).toBeNull();
  });

  it("memotong batas panjang", () => {
    const parsed = parseInternalWebCopy(
      JSON.stringify({
        display_title: "j".repeat(200),
        promo_badge: "b".repeat(80),
        short_description: "d".repeat(600),
      }),
    );
    expect(parsed?.display_title).toHaveLength(180);
    expect(parsed?.promo_badge).toHaveLength(50);
    expect(parsed?.short_description).toHaveLength(500);
  });
});

describe("prompt builders", () => {
  const companions = [{ sku: "COMP-1", name: "Inner", price: 50000 }];

  it("buildAuditMessages memuat SKU, floor, companion, dan kata proposals", () => {
    const messages = buildAuditMessages([
      {
        sku: "SKU-1",
        name: "Kardigan",
        currentPrice: 120000,
        floorPrice: 90000,
        proposedFloorPrice: 92500,
        hppEffective: 60000,
        cashLeak: 5000,
        qty: 2,
        companions,
      },
    ]);
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
    const text = JSON.stringify(messages);
    expect(text).toContain("SKU-1");
    expect(text).toContain(formatIdr(92500));
    expect(text).toContain("COMP-1");
    expect(text).toContain("proposals");
    expect(text).not.toContain("naskah");
  });

  it("buildRegenerateMessages memuat teks lama dan floor baru", () => {
    const text = JSON.stringify(
      buildRegenerateMessages({
        sku: "SKU-1",
        name: "Kardigan",
        currentPrice: 120000,
        oldFloorPrice: 90000,
        proposedFloorPrice: 95000,
        hppBase: 60000,
        currentBundle: "Paket lama",
        currentBrief: "Brief lama",
        companions,
      }),
    );
    expect(text).toContain("Paket lama");
    expect(text).toContain("Brief lama");
    expect(text).toContain(formatIdr(95000));
    expect(text).toContain("COMP-1");
    expect(text).not.toContain("naskah");
  });

  it("buildProductAnalysisMessages mengirim part gambar data URL", () => {
    const messages = buildProductAnalysisMessages(
      { sku: "SKU-1", name: "Kardigan", currentPrice: 120000, floorPrice: 90000 },
      "data:image/png;base64,AAA",
    );
    expect(messages[0].role).toBe("system");
    expect(messages[1].role).toBe("user");
    expect(Array.isArray(messages[1].content)).toBe(true);
    expect(messages[1].content).toEqual([
      expect.objectContaining({ type: "text" }),
      { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } },
    ]);
    expect(JSON.stringify(messages)).not.toContain("naskah");
  });

  it("buildInternalWebMessages memuat harga dan floor", () => {
    const text = JSON.stringify(
      buildInternalWebMessages({
        sku: "SKU-1",
        name: "Kardigan",
        currentPrice: 120000,
        floorPrice: 90000,
        stock: 12,
      }),
    );
    expect(text).toContain(formatIdr(120000));
    expect(text).toContain(formatIdr(90000));
    expect(text).not.toContain("naskah");
  });
});
