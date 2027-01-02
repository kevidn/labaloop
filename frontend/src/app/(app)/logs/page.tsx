"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileClock,
  Filter,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Webhook,
  XCircle,
} from "lucide-react";

import { fetchAuditLogs, type AuditLogEntry } from "@/lib/api";
import {
  formatDateTime,
  formatRupiah,
  isWebhookSuccess,
  statusLabel,
} from "@/lib/format";

function actorTone(actor: string): string {
  if (actor === "HUMAN_OWNER") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (actor === "AI_AGENT") return "border-sky-200 bg-sky-50 text-sky-700";
  return "border-slate-200 bg-slate-100 text-slate-600";
}

function webhookTone(status: string | null | undefined): string {
  if (!status) return "border-slate-200 bg-slate-50 text-slate-500";
  if (status === "NOT_REQUIRED" || status === "NOT_SENT") {
    return "border-slate-200 bg-slate-50 text-slate-500";
  }
  if (isWebhookSuccess(status)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  return "border-rose-200 bg-rose-50 text-rose-700";
}

function LogDetails({ log }: { log: AuditLogEntry }) {
  const d = log.details || {};
  const num = (key: string) => {
    const value = Number(d[key] ?? 0);
    return Number.isFinite(value) ? value : 0;
  };

  if (log.action === "APPROVE" || log.action === "EDIT_AND_APPROVE") {
    return (
      <div className="space-y-1 text-xs text-slate-600">
        <p>
          <span className="font-semibold text-slate-800">{String(d.sku ?? "-")}</span>
          {" · "}Harga batas aman {formatRupiah(num("old_floor_price"))} →{" "}
          <span className="font-semibold text-emerald-700">{formatRupiah(num("final_floor_price"))}</span>
          {d.proposed_floor_price != null ? (
            <span className="text-slate-400"> (usulan {formatRupiah(num("proposed_floor_price"))})</span>
          ) : null}
        </p>
        <p>
          Modal setelah biaya {formatRupiah(num("old_hpp_effective"))} → {formatRupiah(num("new_hpp_effective"))}
          {d.sync_to_internal_web ? " · Situs web toko ikut diperbarui" : " · Situs web toko tidak diubah"}
        </p>
        {d.edited_floor_price != null ? (
          <p className="text-slate-500">Diubah manual: harga batas aman {formatRupiah(num("edited_floor_price"))}.</p>
        ) : null}
        {typeof d.new_live_talking_points === "string" && d.new_live_talking_points ? (
          <p className="line-clamp-2 text-slate-500" title={d.new_live_talking_points}>
            Naskah iklan: {d.new_live_talking_points}
          </p>
        ) : null}
      </div>
    );
  }

  if (log.action === "REJECT") {
    return (
      <div className="space-y-1 text-xs text-slate-600">
        <p>
          <span className="font-semibold text-slate-800">{String(d.sku ?? "-")}</span> ditolak; harga produk tidak diubah.
        </p>
        {d.reason ? <p className="text-slate-500">&ldquo;{String(d.reason)}&rdquo;</p> : <p className="text-slate-400">Tanpa alasan tertulis.</p>}
      </div>
    );
  }

  if (log.action === "WEBHOOKS_DISPATCHED") {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-slate-500">Tim iklan:</span>
        <span className={`rounded-full border px-2 py-0.5 font-medium ${webhookTone(String(d.live_webhook_status ?? ""))}`}>
          {statusLabel(String(d.live_webhook_status ?? "-"))}
        </span>
      </div>
    );
  }

  if (log.action === "SHOPEE_PRICE_SYNCED") {
    const status = String(d.shopee_price_status ?? "");
    const ok = status.startsWith("SUCCESS");
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-slate-600">
          Harga Shopee <span className="font-semibold text-slate-800">{String(d.sku ?? "-")}</span> →{" "}
          <span className="font-semibold text-slate-800">{formatRupiah(num("price"))}</span>
        </span>
        <span
          className={`rounded-full border px-2 py-0.5 font-medium ${
            ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
          }`}
        >
          {status || "Tidak diketahui"}
        </span>
      </div>
    );
  }

  if (
    log.action === "FALLBACK_PROPOSAL_CREATED" ||
    log.action === "PROPOSAL_CREATED" ||
    log.action === "AI_PROPOSAL_CREATED" ||
    log.action === "AI_PROPOSAL_REGENERATED"
  ) {
    const isRegenerated = log.action === "AI_PROPOSAL_REGENERATED";
    const viaAi = log.action === "AI_PROPOSAL_CREATED" || isRegenerated;
    const model = typeof d.model === "string" && d.model ? ` (model: ${d.model})` : "";
    return (
      <p className="text-xs text-slate-600">
        Usulan untuk <span className="font-semibold text-slate-800">{String(d.sku ?? "-")}</span>{" "}
        {isRegenerated ? "ditulis ulang dengan AI" : viaAi ? "dibuat dengan AI" : "dibuat"} dengan
        usulan harga batas aman{" "}
        <span className="font-semibold text-slate-800">{formatRupiah(num("proposed_floor_price"))}</span>
        {viaAi ? model : ""}.
      </p>
    );
  }

  return (
    <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
      {JSON.stringify(log.details, null, 2)}
    </pre>
  );
}

export default function LogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actorFilter, setActorFilter] = useState("ALL");

  const loadLogs = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await fetchAuditLogs();
      setLogs(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat riwayat.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const filtered = useMemo(() => {
    if (actorFilter === "ALL") return logs;
    return logs.filter((log) => log.actor === actorFilter);
  }, [logs, actorFilter]);

  const stats = useMemo(() => {
    const approvals = logs.filter((l) => l.action === "APPROVE" || l.action === "EDIT_AND_APPROVE").length;
    const rejections = logs.filter((l) => l.action === "REJECT").length;
    const webhookEntries = logs.filter((l) => l.action === "WEBHOOKS_DISPATCHED");
    const webhookFailures = webhookEntries.filter((l) =>
      String(l.details?.live_webhook_status ?? l.live_webhook_status ?? "").startsWith("FAILED"),
    ).length;
    return { approvals, rejections, webhookEntries: webhookEntries.length, webhookFailures };
  }, [logs]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-700">
            <FileClock className="h-4 w-4" aria-hidden />
            Riwayat yang Tidak Bisa Diubah
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Riwayat Keputusan &amp; Notifikasi
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Catatan kronologis keputusan Anda, usulan dari sistem, dan bukti pengiriman notifikasi ke tim iklan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadLogs(false)}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
        >
          {refreshing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
          Muat ulang
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStat label="Total catatan" value={String(logs.length)} icon={<FileClock className="h-4 w-4" aria-hidden />} tone="slate" />
        <SummaryStat label="Disetujui" value={String(stats.approvals)} icon={<CheckCircle2 className="h-4 w-4" aria-hidden />} tone="emerald" />
        <SummaryStat label="Ditolak" value={String(stats.rejections)} icon={<XCircle className="h-4 w-4" aria-hidden />} tone="rose" />
        <SummaryStat
          label="Notifikasi gagal"
          value={`${stats.webhookFailures} / ${stats.webhookEntries}`}
          icon={<Webhook className="h-4 w-4" aria-hidden />}
          tone={stats.webhookFailures > 0 ? "amber" : "emerald"}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" aria-hidden />
          {["ALL", "HUMAN_OWNER", "AI_AGENT", "SYSTEM"].map((actor) => (
            <button
              key={actor}
              type="button"
              onClick={() => setActorFilter(actor)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                actorFilter === actor
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"
              }`}
            >
              {actor === "ALL" ? "Semua pelaku" : statusLabel(actor)}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">Maksimal 100 entri terbaru · urut dari yang terbaru</p>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="break-words">{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2">
          <div className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-sm">
          <ShieldCheck className="mx-auto h-10 w-10 text-slate-300" aria-hidden />
          <h2 className="mt-3 text-base font-semibold text-slate-800">Belum ada catatan</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Setujui atau tolak usulan di halaman Persetujuan, lalu keputusan dan status notifikasinya akan tampil di sini.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pelaku</th>
                  <th className="px-4 py-3">Tindakan</th>
                  <th className="px-4 py-3">Usulan</th>
                  <th className="px-4 py-3">Detail</th>
                  <th className="px-4 py-3">Status Notifikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((log) => (
                  <tr key={log.id} className="align-top hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(log.created_at)}
                      <div className="text-[11px] text-slate-400">#{log.id}</div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${actorTone(log.actor)}`}>
                        {statusLabel(log.actor)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="text-xs font-semibold text-slate-800">{statusLabel(log.action)}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {log.proposal_id != null ? `#${log.proposal_id}` : "—"}
                    </td>
                    <td className="min-w-[260px] px-4 py-3">
                      <LogDetails log={log} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1 text-[11px]">
                        <span className={`inline-flex w-fit rounded-full border px-2 py-0.5 font-medium ${webhookTone(log.live_webhook_status)}`}>
                          Tim iklan: {statusLabel(log.live_webhook_status)}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryStat({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone: "slate" | "emerald" | "rose" | "amber";
}) {
  const toneClass = {
    slate: "bg-slate-100 text-slate-600",
    emerald: "bg-emerald-50 text-emerald-600",
    rose: "bg-rose-50 text-rose-600",
    amber: "bg-amber-50 text-amber-600",
  }[tone];
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${toneClass}`}>{icon}</span>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="text-lg font-bold tabular-nums text-slate-900">{value}</p>
      </div>
    </div>
  );
}
