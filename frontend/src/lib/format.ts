export function formatRupiah(value: number | null | undefined): string {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return "Rp0";
  const rounded = Math.round(numeric);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}Rp${Math.abs(rounded).toLocaleString("id-ID")}`;
}

export function formatNumber(value: number | null | undefined, fractionDigits = 0): string {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return "0";
  return numeric.toLocaleString("id-ID", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return "0%";
  return `${numeric.toLocaleString("id-ID", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const FRIENDLY_LABELS: Record<string, string> = {
  // Status usulan / persetujuan
  PENDING_APPROVAL: "Menunggu persetujuan",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  // Status margin produk
  MARGIN_SEHAT: "Margin Sehat",
  MARGIN_TIDAK_SEHAT: "Margin Tidak Sehat",
  // Pelaku
  HUMAN_OWNER: "Anda",
  HUMAN: "Anda",
  AI_AGENT: "Asisten AI",
  AI: "Asisten AI",
  SYSTEM: "Sistem",
  SYSTEM_FALLBACK: "Sistem (saran cadangan)",
  DETERMINISTIC_ENGINE: "Perhitungan sistem",
  ADK_MCP_TOOL: "Asisten AI (ambil data)",
  ADK_AGENT: "Asisten AI",
  KENARI_MODEL: "Asisten AI",
  // Status pengiriman / proses
  NOT_REQUIRED: "Tidak diperlukan",
  NOT_SENT: "Belum dikirim",
  SUCCESS: "Berhasil",
  FAILED: "Gagal",
  PENDING: "Menunggu",
  RUNNING: "Sedang berjalan",
  WARNING: "Perlu dicek",
  FALLBACK: "Pakai saran cadangan",
  NO_RESPONSE: "Tidak ada respons",
  sandbox: "Uji coba",
  live: "Aktif",
  // Nama tindakan pada riwayat & langkah sistem
  APPROVE: "Disetujui",
  EDIT_AND_APPROVE: "Diubah & disetujui",
  REJECT: "Ditolak",
  WEBHOOKS_DISPATCHED: "Notifikasi dikirim",
  SHOPEE_PRICE_SYNCED: "Harga Shopee diperbarui",
  PROPOSAL_CREATED: "Usulan dibuat",
  AI_PROPOSAL_CREATED: "Usulan dibuat dengan AI",
  AI_PROPOSAL_REGENERATED: "Usulan ditulis ulang dengan AI",
  FALLBACK_PROPOSAL_CREATED: "Saran cadangan dibuat",
  FALLBACK_PROPOSAL_FAILED: "Saran cadangan gagal dibuat",
  CSV_PARSED_AND_AUDITED: "Laporan selesai dibaca & dihitung",
  NO_UNHEALTHY_MARGIN_SKIP_AGENT: "Semua produk sehat — tidak perlu saran",
  NO_KNOWN_SKU_IN_SETTLEMENT: "Tidak ada produk terdaftar di laporan",
  AGENT_TIMEOUT: "Asisten AI terlalu lama, pakai saran cadangan",
  AGENT_UNAVAILABLE: "Asisten AI belum aktif, pakai saran cadangan",
  AGENT_FINISHED_WITHOUT_TOOL_CALL: "Asisten AI selesai tanpa mengambil data",
};

export function statusLabel(status: string | null | undefined): string {
  if (!status) return "Tidak diketahui";
  const clean = status.trim();
  if (FRIENDLY_LABELS[clean]) return FRIENDLY_LABELS[clean];

  if (clean.startsWith("HTTP_")) {
    const code = clean.slice(5, 8);
    if (code.startsWith("2")) return "Terkirim";
    return `Gagal (kode ${code || "?"})`;
  }
  if (clean.startsWith("SUCCESS:")) return `Berhasil: ${clean.slice("SUCCESS:".length).trim()}`;
  if (clean.startsWith("FAILED:")) return `Gagal: ${clean.slice("FAILED:".length).trim()}`;
  return clean
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function isWebhookSuccess(status: string | null | undefined): boolean {
  return Boolean(status && status.startsWith("HTTP_2"));
}
