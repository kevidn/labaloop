import { fallbackVideoBrief } from "@/lib/video/simulation";

export const VIDEO_AI_MODEL_DEFAULT = "seedance-2.0-mini";
export const VIDEO_AI_DURATION_S = 5;
export const VIDEO_AI_RESOLUTION = "480p";
export const VIDEO_AI_ASPECT_RATIO = "16:9";
export const VIDEO_AI_EST_COST_IDR = 2000;

export function buildVideoPrompt(
  brief: string,
  sku: string,
  name: string,
  floorPrice: number,
): string {
  const text = brief.trim() || fallbackVideoBrief(sku, name, floorPrice);
  return text.slice(0, 1500);
}

export function videoFailureMessage(
  status: "failed" | "expired",
  failureReason?: string | null,
  failureCode?: string | null,
): string {
  const reason = (failureReason || "").trim();
  if (reason) return reason.slice(0, 300);

  switch (failureCode) {
    case "content_policy":
      return "Prompt atau gambar ditolak kebijakan konten penyedia.";
    case "no_capacity":
      return "Kapasitas penyedia video sedang penuh; coba lagi.";
    case "timeout":
      return "Render video AI melebihi batas waktu.";
    case "unsupported_input":
      return "Input video tidak didukung penyedia.";
    case "expired":
      return "Render video AI kedaluwarsa (biaya dikembalikan).";
    default:
      return status === "expired"
        ? "Render video AI kedaluwarsa (biaya dikembalikan)."
        : "Render video AI gagal.";
  }
}

export function videoFallbackReason(error: { status?: number; code?: string | null }): string {
  const code = error.code || "";
  if (code === "insufficient_balance") return "Saldo Kenari tidak cukup untuk render video AI.";
  if (code === "all_providers_failed" || code === "upstream_error" || error.status === 503) {
    return "Layanan video AI sedang tidak tersedia.";
  }
  if (code === "reference_image_fetch_failed") {
    return "Foto produk tidak dapat dibaca penyedia video.";
  }
  if (error.status === 400) return "Permintaan video AI ditolak penyedia.";
  if (error.status === 429) return "Batas permintaan penyedia video tercapai; coba lagi sebentar.";
  if (code === "not_configured") return "Kenari AI belum dikonfigurasi.";
  return "Layanan video AI gagal dihubungi.";
}
