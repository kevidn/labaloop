import { formatIdr } from "@/lib/audit/calculator";

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const VIDEO_SIM_DURATION_MS = 4000;

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

export function detectImageMime(bytes: Uint8Array): AllowedImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function isValidPhotoSize(size: number): boolean {
  return Number.isFinite(size) && size > 0 && size <= PHOTO_MAX_BYTES;
}

export async function readLimitedBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function resolveVideoStatus(
  createdAt: string,
  status: string,
  now: Date = new Date(),
): { status: "PROSES" | "SELESAI"; completed_at: string | null } {
  if (status !== "PROSES") return { status: "SELESAI", completed_at: null };
  const elapsed = now.getTime() - Date.parse(createdAt);
  if (Number.isFinite(elapsed) && elapsed >= VIDEO_SIM_DURATION_MS) {
    return { status: "SELESAI", completed_at: now.toISOString() };
  }
  return { status: "PROSES", completed_at: null };
}

export function fallbackVideoBrief(sku: string, name: string, floorPrice: number): string {
  return (
    `Brief generate video iklan AI ${name} (${sku}) dengan floor price ${formatIdr(floorPrice)}. ` +
    `Tampilkan foto produk sebagai hero, soroti keunggulan bahan, dan tutup dengan ajakan belanja.`
  );
}
