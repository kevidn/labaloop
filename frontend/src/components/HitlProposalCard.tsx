"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Megaphone,
  Package,
  Pencil,
  ShieldAlert,
  Sparkles,
  Store,
  X,
  XCircle,
} from "lucide-react";

import type { ApprovePayload, HitlProposal } from "@/lib/api";
import {
  formatDateTime,
  formatRupiah,
  isWebhookSuccess,
  statusLabel,
} from "@/lib/format";

interface HitlProposalCardProps {
  proposal: HitlProposal;
  busy?: boolean;
  shopeeConnected?: boolean;
  onApprove: (id: number, payload: ApprovePayload) => Promise<void>;
  onReject: (id: number, reason: string) => Promise<void>;
  onRegenerate: (id: number) => Promise<void>;
}

function webhookTone(status: string | null | undefined): string {
  if (isWebhookSuccess(status)) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === "NOT_REQUIRED") return "border-slate-200 bg-slate-50 text-slate-500";
  if (status === "NOT_SENT") return "border-slate-200 bg-slate-50 text-slate-500";
  return "border-rose-200 bg-rose-50 text-rose-700";
}

function shopeeTone(status: string | null | undefined): string {
  if (status && status.startsWith("SUCCESS")) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status && status.startsWith("FAILED")) return "border-rose-200 bg-rose-50 text-rose-700";
  return "border-slate-200 bg-slate-50 text-slate-500";
}

export default function HitlProposalCard({
  proposal,
  busy = false,
  shopeeConnected = false,
  onApprove,
  onReject,
  onRegenerate,
}: HitlProposalCardProps) {
  const [mode, setMode] = useState<"view" | "edit" | "reject">("view");
  const [floorPrice, setFloorPrice] = useState(String(proposal.proposed_floor_price));
  const [talkingPoints, setTalkingPoints] = useState(proposal.live_talking_points || "");
  const [syncInternalWeb, setSyncInternalWeb] = useState(false);
  const [syncShopee, setSyncShopee] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const isPending = proposal.status === "PENDING_APPROVAL";
  const statusTone =
    proposal.status === "APPROVED"
      ? "bg-emerald-100 text-emerald-700"
      : proposal.status === "REJECTED"
        ? "bg-rose-100 text-rose-700"
        : "bg-amber-100 text-amber-800";

  function openEdit() {
    setFloorPrice(String(proposal.proposed_floor_price));
    setTalkingPoints(proposal.live_talking_points || "");
    setMode("edit");
  }

  async function handleApprove() {
    const payload: ApprovePayload = {
      sync_to_internal_web: syncInternalWeb,
      sync_to_shopee: syncShopee && shopeeConnected,
    };
    if (mode === "edit") {
      const parsed = Number(floorPrice);
      if (!Number.isFinite(parsed) || parsed <= 0) return;
      payload.edited_floor_price = parsed;
      payload.edited_talking_points = talkingPoints;
    }
    await onApprove(proposal.id, payload);
    setMode("view");
  }

  async function handleReject() {
    await onReject(proposal.id, rejectReason.trim());
    setMode("view");
    setRejectReason("");
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">{proposal.sku}</h3>
            <span className="truncate text-sm text-slate-600">{proposal.product_name || "-"}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Proposal #{proposal.id} · Batch #{proposal.batch_id} · dibuat {formatDateTime(proposal.created_at)}
          </p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusTone}`}>
          {proposal.status === "APPROVED" ? (
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
          ) : proposal.status === "REJECTED" ? (
            <XCircle className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <Clock className="h-3.5 w-3.5" aria-hidden />
          )}
          {statusLabel(proposal.status)}
        </span>
      </header>

      <div className="space-y-4 p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Kondisi Saat Ini
            </p>
            <dl className="mt-2 space-y-1.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Floor price</dt>
                <dd className="font-semibold text-slate-800">{formatRupiah(proposal.old_floor_price)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Harga jual</dt>
                <dd className="font-medium text-slate-700">{formatRupiah(proposal.current_price ?? 0)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">HPP dasar</dt>
                <dd className="font-medium text-slate-700">{formatRupiah(proposal.hpp_base ?? 0)}</dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              Usulan Agen Setelah Koreksi
            </p>
            <dl className="mt-2 space-y-1.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-emerald-800/70">Floor price baru</dt>
                <dd className="text-base font-bold text-emerald-800">
                  {formatRupiah(proposal.proposed_floor_price)}
                </dd>
              </div>
              {proposal.final_floor_price != null ? (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-emerald-800/70">Floor price final</dt>
                  <dd className="font-semibold text-emerald-800">{formatRupiah(proposal.final_floor_price)}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Package className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
            Paket Bundling
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">
            {proposal.proposed_bundle || "-"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Megaphone className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
            Brief Generate Video Iklan AI
          </p>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">
            {proposal.live_talking_points || "-"}
          </p>
        </div>

        {!isPending && proposal.status === "APPROVED" ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <span className="font-medium text-slate-600">Webhook tim iklan:</span>
            <span className={`rounded-full border px-2 py-0.5 font-medium ${webhookTone(proposal.live_webhook_status)}`}>
              {statusLabel(proposal.live_webhook_status)}
            </span>
            {proposal.shopee_price_status ? (
              <>
                <span className="font-medium text-slate-600">Harga Shopee:</span>
                <span className={`rounded-full border px-2 py-0.5 font-medium ${shopeeTone(proposal.shopee_price_status)}`}>
                  {proposal.shopee_price_status.replace(/^FAILED:\s*/, "Gagal: ")}
                </span>
              </>
            ) : null}
            {proposal.reviewed_at ? (
              <span className="text-slate-400">· ditinjau {formatDateTime(proposal.reviewed_at)}</span>
            ) : null}
          </div>
        ) : null}

        {isPending && mode === "edit" ? (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              Mode Sunting &amp; Setujui
            </p>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Floor price final (Rp)</span>
              <input
                type="number"
                min={1}
                step={500}
                value={floorPrice}
                onChange={(event) => setFloorPrice(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Brief generate video iklan AI</span>
              <textarea
                rows={3}
                value={talkingPoints}
                onChange={(event) => setTalkingPoints(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
            </label>
          </div>
        ) : null}

        {isPending && mode === "reject" ? (
          <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-4">
            <label className="block text-sm">
              <span className="font-medium text-slate-700">Alasan penolakan (tidak wajib)</span>
              <input
                type="text"
                maxLength={500}
                placeholder="Contoh: Harga pasar belum memungkinkan naik minggu ini."
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </label>
            <p className="text-xs text-rose-700">
              Menolak proposal tidak mengubah harga produk dan tidak mengirim webhook apa pun.
            </p>
          </div>
        ) : null}

        {isPending ? (
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={syncInternalWeb}
                onChange={(event) => setSyncInternalWeb(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <Globe className="h-3.5 w-3.5 text-slate-500" aria-hidden />
                  Ikut sinkronkan harga ini ke Web Internal
                </span>
                <span className="block text-xs text-slate-500">
                  Tidak wajib dicentang (default: tidak dicentang). Hanya dicentang manual jika Anda ingin harga situs web internal ikut diperbarui.
                </span>
              </span>
            </label>

            <label
              className={`flex items-start gap-2.5 text-sm text-slate-700 ${
                shopeeConnected ? "cursor-pointer" : "cursor-not-allowed opacity-70"
              }`}
            >
              <input
                type="checkbox"
                checked={syncShopee && shopeeConnected}
                disabled={!shopeeConnected}
                onChange={(event) => setSyncShopee(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 disabled:cursor-not-allowed"
              />
              <span>
                <span className="inline-flex items-center gap-1 font-medium">
                  <Store className="h-3.5 w-3.5 text-slate-500" aria-hidden />
                  Ikut perbarui harga di Shopee
                </span>
                <span className="block text-xs text-slate-500">
                  {shopeeConnected ? (
                    <>
                      Mengirim floor price final ke listing Shopee yang sudah dipetakan saat proposal disetujui.
                      Tidak wajib dicentang.
                    </>
                  ) : (
                    <>
                      Toko Shopee belum terhubung.{" "}
                      <Link href="/shopee" className="font-semibold text-emerald-700 hover:underline">
                        Hubungkan di halaman Integrasi Shopee
                      </Link>{" "}
                      untuk mengaktifkan opsi ini.
                    </>
                  )}
                </span>
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {mode === "view" ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleApprove}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={openEdit}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                    Edit &amp; Approve
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRegenerate(proposal.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3.5 py-2 text-sm font-semibold text-sky-700 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden />
                    Tulis ulang dengan AI
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setMode("reject")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <X className="h-4 w-4" aria-hidden />
                    Reject
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy || (mode === "edit" && (!Number.isFinite(Number(floorPrice)) || Number(floorPrice) <= 0))}
                    onClick={mode === "edit" ? handleApprove : handleReject}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      mode === "edit" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
                    }`}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldAlert className="h-4 w-4" aria-hidden />}
                    {mode === "edit" ? "Simpan & Setujui" : "Kirim Penolakan"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setMode("view")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                  >
                    Batal
                  </button>
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}
