import { formatIdr } from "@/lib/audit/calculator";
import type { KenariChatMessage } from "./types";

export const CHAT_JSON_SYSTEM =
  "Kamu asisten pemasaran UMKM berbahasa Indonesia. " +
  "Balas HANYA JSON valid tanpa markdown atau teks tambahan. " +
  "Jangan mengarang klaim, sertifikasi, atau angka yang tidak diberikan. " +
  "Jangan pernah menyebut harga di bawah floor price yang diberikan.";

export interface PromptCompanion {
  sku: string;
  name: string;
  price: number;
}

export interface AuditPromptItem {
  sku: string;
  name: string;
  currentPrice: number;
  floorPrice: number;
  proposedFloorPrice: number;
  hppEffective: number;
  cashLeak: number;
  qty: number;
  companions: PromptCompanion[];
}

export interface RegeneratePromptInput {
  sku: string;
  name: string;
  currentPrice: number;
  oldFloorPrice: number;
  proposedFloorPrice: number;
  hppBase: number;
  currentBundle: string;
  currentBrief: string;
  companions: PromptCompanion[];
}

export interface ProductAnalysisPromptInput {
  sku: string;
  name: string;
  currentPrice: number;
  floorPrice: number;
}

export interface InternalWebPromptInput {
  sku: string;
  name: string;
  currentPrice: number;
  floorPrice: number;
  stock: number;
}

function companionsForPrompt(companions: PromptCompanion[]) {
  return companions.map((companion) => ({
    sku: companion.sku,
    nama: companion.name,
    harga: formatIdr(companion.price),
  }));
}

export function buildAuditMessages(items: AuditPromptItem[]): KenariChatMessage[] {
  const data = items.map((item) => ({
    sku: item.sku,
    nama: item.name,
    hargaJual: formatIdr(item.currentPrice),
    floorPriceLama: formatIdr(item.floorPrice),
    floorPriceBaru: formatIdr(item.proposedFloorPrice),
    hppEfektif: formatIdr(item.hppEffective),
    cashLeak: formatIdr(item.cashLeak),
    qty: item.qty,
    kandidatCompanion: companionsForPrompt(item.companions),
  }));
  return [
    { role: "system", content: CHAT_JSON_SYSTEM },
    {
      role: "user",
      content:
        "Buat usulan perbaikan margin untuk SKU bermargin tidak sehat berikut. " +
        "Floor price baru sudah dihitung tetap oleh kalkulator dan tidak boleh diubah. " +
        "Jangan menyebut harga di bawah floor price. " +
        "Tulis bundle (maks 600 karakter) dan brief (maks 800 karakter) berisi arahan visual siap pakai " +
        "untuk generate video iklan AI: adegan, gaya, gerakan kamera, dan ajakan belanja. " +
        "Gunakan hanya kandidat companion yang diberikan.\n\n" +
        "Data:\n" +
        JSON.stringify(data, null, 2) +
        "\n\nBalas HANYA JSON dengan bentuk: " +
        '{"proposals":[{"sku":"...","bundle":"...","brief":"..."}]}',
    },
  ];
}

export function buildRegenerateMessages(input: RegeneratePromptInput): KenariChatMessage[] {
  const data = {
    sku: input.sku,
    nama: input.name,
    hargaJual: formatIdr(input.currentPrice),
    floorPriceLama: formatIdr(input.oldFloorPrice),
    floorPriceBaru: formatIdr(input.proposedFloorPrice),
    hppDasar: formatIdr(input.hppBase),
    bundleLama: input.currentBundle,
    briefLama: input.currentBrief,
    kandidatCompanion: companionsForPrompt(input.companions),
  };
  return [
    { role: "system", content: CHAT_JSON_SYSTEM },
    {
      role: "user",
      content:
        "Tulis ulang bundle dan brief untuk proposal SKU berikut. " +
        "Teks lama adalah referensi yang boleh ditulis ulang bebas. " +
        "Floor price baru sudah dihitung tetap oleh kalkulator dan tidak boleh diubah. " +
        "Jangan menyebut harga di bawah floor price. " +
        "Tulis bundle (maks 600 karakter) dan brief (maks 800 karakter) berisi arahan visual siap pakai " +
        "untuk generate video iklan AI: adegan, gaya, gerakan kamera, dan ajakan belanja. " +
        "Gunakan hanya kandidat companion yang diberikan.\n\n" +
        "Data:\n" +
        JSON.stringify(data, null, 2) +
        "\n\nBalas HANYA JSON dengan bentuk: " +
        '{"bundle":"...","brief":"..."}',
    },
  ];
}

export function buildProductAnalysisMessages(
  input: ProductAnalysisPromptInput,
  imageDataUrl: string,
): KenariChatMessage[] {
  const text =
    "Analisis foto produk berikut untuk kebutuhan pemasaran. " +
    "Berikan deskripsi singkat, keunggulan yang terlihat, dan saran visual untuk foto/video. " +
    "Jangan mengarang klaim atau sertifikasi. Jangan menyebut harga di bawah floor price.\n\n" +
    `SKU: ${input.sku}\nNama: ${input.name}\n` +
    `Harga jual: ${formatIdr(input.currentPrice)}\n` +
    `Floor price: ${formatIdr(input.floorPrice)}\n\n` +
    "Balas HANYA JSON dengan bentuk: " +
    '{"description":"...","highlights":["..."],"visual_tips":["..."]} ' +
    "(description maks 600 karakter, highlights 1-5 item masing-masing maks 120 karakter, " +
    "visual_tips 1-4 item masing-masing maks 160 karakter).";
  return [
    { role: "system", content: CHAT_JSON_SYSTEM },
    {
      role: "user",
      content: [
        { type: "text", text },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ],
    },
  ];
}

export function buildInternalWebMessages(product: InternalWebPromptInput): KenariChatMessage[] {
  const text =
    "Tulis teks etalase web internal untuk produk berikut. " +
    "Jangan mengarang klaim atau sertifikasi. Jangan menyebut harga di bawah floor price.\n\n" +
    `SKU: ${product.sku}\nNama: ${product.name}\n` +
    `Harga jual: ${formatIdr(product.currentPrice)}\n` +
    `Floor price: ${formatIdr(product.floorPrice)}\n` +
    `Stok: ${product.stock}\n\n` +
    "Balas HANYA JSON dengan bentuk: " +
    '{"display_title":"...","promo_badge":"...","short_description":"..."} ' +
    "(display_title 1-180 karakter, promo_badge boleh kosong maks 50 karakter, " +
    "short_description 1-500 karakter).";
  return [
    { role: "system", content: CHAT_JSON_SYSTEM },
    { role: "user", content: text },
  ];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function extractJsonObject(raw: string): Record<string, unknown> | null {
  if (typeof raw !== "string") return null;
  let text = raw.trim();
  if (!text) return null;

  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) text = fenced[1].trim();

  try {
    const parsed: unknown = JSON.parse(text);
    if (isPlainObject(parsed)) return parsed;
  } catch {
    // lanjut ke pemindaian objek seimbang
  }

  for (
    let start = text.indexOf("{");
    start !== -1;
    start = text.indexOf("{", start + 1)
  ) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === "{") {
        depth += 1;
      } else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          try {
            const parsed: unknown = JSON.parse(text.slice(start, i + 1));
            if (isPlainObject(parsed)) return parsed;
          } catch {
            // coba objek berikutnya
          }
          break;
        }
      }
    }
  }
  return null;
}

function trimmedText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseAuditAiProposals(
  raw: string,
  skus: string[],
): Record<string, { bundle: string; brief: string }> {
  const obj = extractJsonObject(raw);
  if (!obj || !Array.isArray(obj.proposals)) return {};
  const wanted = new Set(skus);
  const result: Record<string, { bundle: string; brief: string }> = {};
  for (const entry of obj.proposals) {
    if (!isPlainObject(entry)) continue;
    const sku = trimmedText(entry.sku);
    if (!sku || !wanted.has(sku) || result[sku]) continue;
    const bundle = trimmedText(entry.bundle).slice(0, 600);
    const brief = trimmedText(entry.brief).slice(0, 800);
    if (!bundle || !brief) continue;
    result[sku] = { bundle, brief };
  }
  return result;
}

export function parseRegenerateAiCopy(
  raw: string,
): { bundle: string; brief: string } | null {
  const obj = extractJsonObject(raw);
  if (!obj) return null;
  const bundle = trimmedText(obj.bundle).slice(0, 600);
  const brief = trimmedText(obj.brief).slice(0, 800);
  if (!bundle || !brief) return null;
  return { bundle, brief };
}

function stringList(value: unknown, itemMax: number, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, itemMax))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function parseProductAnalysis(
  raw: string,
): { description: string; highlights: string[]; visual_tips: string[] } | null {
  const obj = extractJsonObject(raw);
  if (!obj) return null;
  const description = trimmedText(obj.description).slice(0, 600);
  const highlights = stringList(obj.highlights, 120, 5);
  const visual_tips = stringList(obj.visual_tips, 160, 4);
  if (!description || highlights.length === 0 || visual_tips.length === 0) return null;
  return { description, highlights, visual_tips };
}

export function parseInternalWebCopy(
  raw: string,
): { display_title: string; promo_badge: string; short_description: string } | null {
  const obj = extractJsonObject(raw);
  if (!obj) return null;
  const display_title = trimmedText(obj.display_title).slice(0, 180);
  const short_description = trimmedText(obj.short_description).slice(0, 500);
  if (!display_title || !short_description) return null;
  const promo_badge = trimmedText(obj.promo_badge).slice(0, 50);
  return { display_title, promo_badge, short_description };
}
