import { describe, expect, it } from "vitest";
import { formatIdr } from "@/lib/audit/calculator";
import {
  VIDEO_AI_ASPECT_RATIO,
  VIDEO_AI_DURATION_S,
  VIDEO_AI_EST_COST_IDR,
  VIDEO_AI_MODEL_DEFAULT,
  VIDEO_AI_RESOLUTION,
  buildVideoPrompt,
  videoFailureMessage,
  videoFallbackReason,
} from "../video";

describe("konstanta video AI", () => {
  it("memakai default hemat biaya", () => {
    expect(VIDEO_AI_MODEL_DEFAULT).toBe("seedance-2.0-mini");
    expect(VIDEO_AI_DURATION_S).toBe(5);
    expect(VIDEO_AI_RESOLUTION).toBe("480p");
    expect(VIDEO_AI_ASPECT_RATIO).toBe("16:9");
    expect(VIDEO_AI_EST_COST_IDR).toBe(2000);
  });
});

describe("buildVideoPrompt", () => {
  it("memakai brief fallback bila brief kosong", () => {
    const prompt = buildVideoPrompt("   ", "SKU-1", "Kardigan", 92500);
    expect(prompt).toContain("Brief generate video iklan AI");
    expect(prompt).toContain(formatIdr(92500));
    expect(prompt).toContain("SKU-1");
  });

  it("memotong prompt maks 1500 karakter", () => {
    expect(buildVideoPrompt("x".repeat(2000), "SKU-1", "Kardigan", 92500)).toHaveLength(1500);
  });
});

describe("videoFailureMessage", () => {
  it("mengutamakan failure_reason yang tidak kosong", () => {
    expect(videoFailureMessage("failed", "Kapasitas penuh", "no_capacity")).toBe(
      "Kapasitas penuh",
    );
  });

  it("memetakan kode kegagalan", () => {
    expect(videoFailureMessage("expired", null, null)).toContain("kedaluwarsa");
    expect(videoFailureMessage("failed", null, "content_policy")).toContain("kebijakan konten");
    expect(videoFailureMessage("failed", null, "no_capacity")).toContain("Kapasitas");
    expect(videoFailureMessage("failed", null, "timeout")).toContain("batas waktu");
    expect(videoFailureMessage("failed", null, "unsupported_input")).toContain("tidak didukung");
    expect(videoFailureMessage("failed", null, null)).toBe("Render video AI gagal.");
  });

  it("memotong failure_reason maks 300 karakter", () => {
    expect(videoFailureMessage("failed", "x".repeat(400), null)).toHaveLength(300);
  });
});

describe("videoFallbackReason", () => {
  it("memetakan kode dan status kegagalan create", () => {
    expect(videoFallbackReason({ code: "insufficient_balance" })).toContain("Saldo Kenari");
    expect(videoFallbackReason({ code: "all_providers_failed" })).toContain("tidak tersedia");
    expect(videoFallbackReason({ code: "upstream_error" })).toContain("tidak tersedia");
    expect(videoFallbackReason({ status: 503 })).toContain("tidak tersedia");
    expect(videoFallbackReason({ code: "reference_image_fetch_failed" })).toContain(
      "Foto produk tidak dapat dibaca",
    );
    expect(videoFallbackReason({ status: 400 })).toContain("ditolak penyedia");
    expect(videoFallbackReason({ status: 429 })).toContain("Batas permintaan");
    expect(videoFallbackReason({ code: "not_configured" })).toContain("belum dikonfigurasi");
    expect(videoFallbackReason({})).toBe("Layanan video AI gagal dihubungi.");
  });
});
