"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Store,
} from "lucide-react";

import HitlProposalCard from "@/components/HitlProposalCard";
import {
  approveHitlProposal,
  fetchHitlProposals,
  fetchShopeeStatus,
  regenerateHitlProposal,
  rejectHitlProposal,
  type ApprovePayload,
  type HitlProposal,
} from "@/lib/api";
import { isWebhookSuccess, statusLabel } from "@/lib/format";

type FilterStatus = "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | "ALL";

const FILTERS: { value: FilterStatus; label: string }[] = [
  { value: "PENDING_APPROVAL", label: "Menunggu Persetujuan" },
  { value: "APPROVED", label: "Disetujui" },
  { value: "REJECTED", label: "Ditolak" },
  { value: "ALL", label: "Semua" },
];

interface Banner {
  tone: "success" | "error" | "info";
  text: string;
}

export default function HitlPage() {
  const [proposals, setProposals] = useState<HitlProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [filter, setFilter] = useState<FilterStatus>("PENDING_APPROVAL");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [shopeeConnected, setShopeeConnected] = useState(false);

  const loadProposals = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await fetchHitlProposals("ALL");
      setProposals(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat antrean proposal.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProposals();
  }, [loadProposals]);

  useEffect(() => {
    fetchShopeeStatus()
      .then((status) => setShopeeConnected(status.connected))
      .catch(() => setShopeeConnected(false));
  }, []);

  const counts = useMemo(() => {
    return {
      PENDING_APPROVAL: proposals.filter((p) => p.status === "PENDING_APPROVAL").length,
      APPROVED: proposals.filter((p) => p.status === "APPROVED").length,
      REJECTED: proposals.filter((p) => p.status === "REJECTED").length,
      ALL: proposals.length,
    };
  }, [proposals]);

  const visibleProposals = useMemo(() => {
    if (filter === "ALL") return proposals;
    return proposals.filter((proposal) => proposal.status === filter);
  }, [proposals, filter]);

  async function handleApprove(id: number, payload: ApprovePayload) {
    setBusyId(id);
    setBanner(null);
    try {
      const result = await approveHitlProposal(id, payload);
      const webhookOk = isWebhookSuccess(result.live_webhook_status);
      let shopeeNote = "";
      if (result.shopee_price_status) {
        const status = result.shopee_price_status;
        shopeeNote = status.startsWith("SUCCESS:")
          ? ` · Harga Shopee: ${status.slice("SUCCESS:".length).trim()}`
          : ` · Harga Shopee gagal: ${status.replace(/^FAILED:\s*/, "")}`;
      }
      setBanner({
        tone: result.shopee_price_status?.startsWith("FAILED") ? "info" : "success",
        text:
          `Proposal #${id} disetujui. Floor price final Rp${Math.round(result.final_floor_price).toLocaleString("id-ID")}. ` +
          `Webhook tim iklan: ${statusLabel(result.live_webhook_status)}` +
          (result.internal_web_synced ? " · Web Internal ikut disinkronkan." : "") +
          shopeeNote +
          (webhookOk ? "" : " (Status webhook gagal tercatat, data approval tetap tersimpan.)"),
      });
      await loadProposals(false);
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal menyetujui proposal.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(id: number, reason: string) {
    setBusyId(id);
    setBanner(null);
    try {
      await rejectHitlProposal(id, reason);
      setBanner({
        tone: "info",
        text: `Proposal #${id} ditolak. Harga produk tidak berubah dan tidak ada webhook yang dikirim.`,
      });
      await loadProposals(false);
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal menolak proposal.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRegenerate(id: number) {
    setBusyId(id);
    setBanner(null);
    try {
      const result = await regenerateHitlProposal(id);
      setBanner({
        tone: "success",
        text: `Proposal #${id} ditulis ulang dengan AI (${result.model}).`,
      });
      await loadProposals(false);
    } catch (err) {
      setBanner({
        tone: "error",
        text:
          err instanceof Error ? err.message : "Gagal menulis ulang proposal dengan AI.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-700">
            <ShieldCheck className="h-4 w-4" aria-hidden />
            Human-in-the-Loop
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Approval Center
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Tinjau, sunting, setujui, atau tolak setiap usulan agen sebelum harga resmi dan webhook dieksekusi.
            Tidak ada perubahan permanen sebelum Anda menekan <span className="font-semibold">Approve</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadProposals(false)}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
        >
          {refreshing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
          Muat ulang
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => {
          const active = filter === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
                active
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700"
              }`}
            >
              {active ? <Clock className="h-3.5 w-3.5" aria-hidden /> : null}
              {item.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {counts[item.value]}
              </span>
            </button>
          );
        })}
      </div>

      {!shopeeConnected ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          <Store className="h-3.5 w-3.5 text-slate-400" aria-hidden />
          Toko Shopee belum terhubung — opsi sinkron harga otomatis belum aktif.
          <Link href="/shopee" className="font-semibold text-emerald-700 hover:underline">
            Hubungkan di Integrasi Shopee
          </Link>
        </div>
      ) : null}

      {banner ? (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : banner.tone === "error"
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-sky-200 bg-sky-50 text-sky-800"
          }`}
        >
          {banner.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <span className="break-words">{banner.text}</span>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="break-words">{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-4">
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      ) : visibleProposals.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-sm">
          <Inbox className="mx-auto h-10 w-10 text-slate-300" aria-hidden />
          <h2 className="mt-3 text-base font-semibold text-slate-800">
            {filter === "PENDING_APPROVAL"
              ? "Tidak ada proposal yang menunggu persetujuan"
              : "Belum ada proposal pada filter ini"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Jalankan audit settlement dari halaman Dasbor Audit untuk menghasilkan proposal kalibrasi bagi SKU berstatus MARGIN TIDAK SEHAT.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleProposals.map((proposal) => (
            <HitlProposalCard
              key={proposal.id}
              proposal={proposal}
              busy={busyId === proposal.id}
              shopeeConnected={shopeeConnected}
              onApprove={handleApprove}
              onReject={handleReject}
              onRegenerate={handleRegenerate}
            />
          ))}
        </div>
      )}
    </div>
  );
}
