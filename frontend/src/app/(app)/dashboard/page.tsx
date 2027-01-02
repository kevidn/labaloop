"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BadgePercent,
  CheckCircle2,
  Clapperboard,
  Eye,
  Flame,
  Loader2,
  Package,
  Play,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Upload,
  Wallet,
  X,
} from "lucide-react";

import AgentTracePanel from "@/components/AgentTracePanel";
import AuditSkuTable from "@/components/AuditSkuTable";
import {
  ApiError,
  createProduct,
  fetchAuditBatch,
  fetchDashboardSummary,
  fetchProducts,
  runSettlementAudit,
  simulateDiscount,
  type AgentTraceStep,
  type AuditItem,
  type DashboardSummary,
  type HitlProposal,
  type Product,
  type SimulateDiscountResponse,
} from "@/lib/api";
import { formatDateTime, formatPercent, formatRupiah } from "@/lib/format";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const DEFAULT_CHANNEL = "Shopee_Sim";

interface LatestMeta {
  batch_id: number;
  channel: string;
  filename: string;
  created_at?: string | null;
}

const EMPTY_UNKNOWN_FORM = {
  name: "",
  hpp_base: "",
  current_price: "",
  floor_price: "",
  stock: "",
};

function proposalStatusLabel(status: string): string {
  if (status === "PENDING_APPROVAL") return "Menunggu persetujuan";
  if (status === "APPROVED") return "Disetujui";
  if (status === "REJECTED") return "Ditolak";
  return status.replaceAll("_", " ");
}

export default function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [items, setItems] = useState<AuditItem[]>([]);
  const [proposals, setProposals] = useState<HitlProposal[]>([]);
  const [unknownSkus, setUnknownSkus] = useState<string[]>([]);
  const [latestMeta, setLatestMeta] = useState<LatestMeta | null>(null);
  const [trace, setTrace] = useState<AgentTraceStep[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [useDemo, setUseDemo] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [channel, setChannel] = useState(DEFAULT_CHANNEL);
  const [feePercent, setFeePercent] = useState("8.5");

  const [selectedItem, setSelectedItem] = useState<AuditItem | null>(null);

  const [discountSku, setDiscountSku] = useState("");
  const [discountPct, setDiscountPct] = useState("20");
  const [discountResult, setDiscountResult] = useState<SimulateDiscountResponse | null>(null);
  const [discountLoading, setDiscountLoading] = useState(false);
  const [discountError, setDiscountError] = useState<string | null>(null);

  const [unknownTarget, setUnknownTarget] = useState<string | null>(null);
  const [unknownForm, setUnknownForm] = useState(EMPTY_UNKNOWN_FORM);
  const [unknownSaving, setUnknownSaving] = useState(false);
  const [unknownError, setUnknownError] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setLoadingInitial(true);
    try {
      const [summaryData, productsData] = await Promise.all([
        fetchDashboardSummary(),
        fetchProducts(),
      ]);
      setSummary(summaryData);
      setProducts(productsData);
      if (!discountSku && productsData.length > 0) {
        setDiscountSku(productsData[0].sku);
      }
      if (summaryData.latest_batch) {
        addRecentBatch(summaryData.latest_batch.id, setItems, setProposals, setUnknownSkus, setLatestMeta);
      } else {
        setItems([]);
        setProposals([]);
        setUnknownSkus([]);
        setLatestMeta(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data awal.");
    } finally {
      setLoadingInitial(false);
    }
  }, [discountSku]);

  useEffect(() => {
    loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleLoadDemo() {
    setUseDemo(true);
    setFile(null);
    setNotice("Data simulasi demo dimuat: 5 produk (3 Margin Sehat, 2 Margin Tidak Sehat). Tekan Jalankan Pemeriksaan.");
    setError(null);
  }

  function handleFileChange(selected: File | null) {
    setError(null);
    setNotice(null);
    if (selected && selected.size > MAX_FILE_SIZE) {
      setError("Ukuran file melebihi batas maksimal 5 MB.");
      setFile(null);
      setUseDemo(false);
      return;
    }
    setFile(selected);
    setUseDemo(false);
  }

  async function handleRunAudit() {
    if (!useDemo && !file) {
      setError("Unggah laporan pencairan (.csv/.json) atau muat data simulasi demo terlebih dahulu.");
      return;
    }
    const fee = Number(feePercent);
    if (!Number.isFinite(fee) || fee < 0 || fee >= 100) {
      setError("Tarif komisi standar harus di antara 0% dan 100% (contoh 8,5).");
      return;
    }
    setRunning(true);
    setError(null);
    setNotice(null);
    setSelectedItem(null);
    setTrace([]);
    try {
      const result = await runSettlementAudit(
        useDemo ? null : file,
        useDemo,
        channel.trim() || DEFAULT_CHANNEL,
        fee / 100,
      );
      setTrace(result.agent_trace);
      setItems(result.items);
      setUnknownSkus(result.unknown_skus);
      setLatestMeta({
        batch_id: result.batch_id,
        channel: channel.trim() || DEFAULT_CHANNEL,
        filename: useDemo ? "demo_settlement.csv" : file?.name || "upload",
      });
      const [summaryData, batch] = await Promise.all([
        fetchDashboardSummary(),
        fetchAuditBatch(result.batch_id),
      ]);
      setSummary(summaryData);
      setProposals(batch.proposals || []);
      setLatestMeta({
        batch_id: result.batch_id,
        channel: batch.channel,
        filename: batch.filename,
        created_at: batch.created_at,
      });
      const unhealthyCount = result.items.filter((item) => item.status === "MARGIN_TIDAK_SEHAT").length;
      setNotice(
        `Pemeriksaan batch #${result.batch_id} selesai: ${result.items.length} produk diperiksa, ${unhealthyCount} produk Margin Tidak Sehat, ${result.pending_proposals} usulan menunggu persetujuan.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pemeriksaan gagal dijalankan.");
    } finally {
      setRunning(false);
    }
  }

  async function handleSimulateDiscount() {
    if (!discountSku) return;
    const pct = Number(discountPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setDiscountError("Diskon harus berada di antara 0 dan 100%.");
      return;
    }
    setDiscountLoading(true);
    setDiscountError(null);
    setDiscountResult(null);
    try {
      const result = await simulateDiscount(discountSku, pct);
      setDiscountResult(result);
    } catch (err) {
      setDiscountError(err instanceof ApiError ? err.message : "Gagal mensimulasikan diskon.");
    } finally {
      setDiscountLoading(false);
    }
  }

  async function handleAddUnknownSku() {
    if (!unknownTarget) return;
    const hppBase = Number(unknownForm.hpp_base);
    const currentPrice = Number(unknownForm.current_price);
    const floorPrice = Number(unknownForm.floor_price);
    const stock = Number(unknownForm.stock);
    if (!unknownForm.name.trim()) {
      setUnknownError("Nama produk wajib diisi.");
      return;
    }
    if (!Number.isFinite(hppBase) || hppBase < 0 || !Number.isFinite(currentPrice) || currentPrice <= 0 || !Number.isFinite(floorPrice) || floorPrice <= 0 || !Number.isFinite(stock) || stock < 0) {
      setUnknownError("Pastikan modal, harga jual, harga batas aman, dan stok bernilai valid.");
      return;
    }
    setUnknownSaving(true);
    setUnknownError(null);
    try {
      await createProduct({
        sku: unknownTarget,
        name: unknownForm.name.trim(),
        hpp_base: hppBase,
        current_price: currentPrice,
        floor_price: floorPrice,
        stock: Math.trunc(stock),
      });
      setProducts(await fetchProducts());
      setUnknownSkus((prev) => prev.filter((sku) => sku !== unknownTarget));
      setUnknownTarget(null);
      setUnknownForm(EMPTY_UNKNOWN_FORM);
      setNotice(`Produk ${unknownTarget} berhasil ditambahkan. Jalankan ulang pemeriksaan agar produk ini ikut dihitung.`);
    } catch (err) {
      setUnknownError(err instanceof Error ? err.message : "Gagal menambahkan produk.");
    } finally {
      setUnknownSaving(false);
    }
  }

  const selectedProposal = useMemo(() => {
    if (!selectedItem) return null;
    return (
      proposals.find(
        (proposal) =>
          proposal.sku === selectedItem.sku &&
          (!latestMeta || proposal.batch_id === latestMeta.batch_id),
      ) || proposals.find((proposal) => proposal.sku === selectedItem.sku) || null
    );
  }, [proposals, selectedItem, latestMeta]);

  const latest = summary?.latest_batch ?? null;
  const pendingCount = summary?.pending_hitl_count ?? 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Hero */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
            Periksa Laba &amp; Buat Video Iklan
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Dasbor Toko
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Sistem memeriksa laporan pencairan, menunjukkan produk yang diam-diam rugi, lalu
            menyiapkan saran harga aman dan naskah video iklan AI.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2.5 sm:items-end">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1">
              <Package className="h-3 w-3 text-emerald-600" aria-hidden />
              {loadingInitial ? "…" : `${products.length} produk`}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1">
              {latest ? `Pemeriksaan #${latest.id} · ${latest.channel}` : "Belum ada pemeriksaan"}
            </span>
            {pendingCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-700">
                <Flame className="h-3 w-3" aria-hidden />
                {pendingCount} usulan menunggu
              </span>
            ) : null}
          </div>
          <Link
            href="/hitl"
            className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-800 shadow-sm transition hover:bg-amber-100"
          >
            <Flame className="h-4 w-4" aria-hidden />
            Halaman Persetujuan
            {pendingCount > 0 ? (
              <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-bold text-white">
                {pendingCount}
              </span>
            ) : null}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>

      {/* Ingesti kompak */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={running}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                useDemo
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-100"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40"
              }`}
            >
              <Sparkles className="h-4 w-4 text-emerald-600" aria-hidden />
              Data Demo
              {useDemo ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : null}
            </button>

            <label
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                file
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-100"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/40"
              }`}
            >
              <Upload className="h-4 w-4 text-emerald-600" aria-hidden />
              <span className="max-w-[220px] truncate">
                {file ? file.name : "Unggah CSV / JSON"}
              </span>
              <input
                type="file"
                accept=".csv,.json,text/csv,application/json"
                className="sr-only"
                disabled={running}
                onChange={(event) => handleFileChange(event.target.files?.[0] || null)}
              />
            </label>
          </div>

          <div className="grid flex-1 gap-2 sm:grid-cols-2 xl:max-w-md">
            <label className="block text-xs font-medium text-slate-600">
              Kanal penjualan
              <input
                type="text"
                list="channel-options"
                value={channel}
                onChange={(event) => setChannel(event.target.value)}
                disabled={running}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50"
              />
              <datalist id="channel-options">
                <option value="Shopee_Sim" />
                <option value="TikTok_Sim" />
                <option value="Tokopedia_Sim" />
              </datalist>
            </label>
            <label className="block text-xs font-medium text-slate-600">
              Tarif komisi standar (%)
              <input
                type="number"
                step={0.1}
                min={0}
                max={99}
                value={feePercent}
                onChange={(event) => setFeePercent(event.target.value)}
                disabled={running}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={handleRunAudit}
            disabled={running || (!useDemo && !file)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 xl:ml-auto"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Play className="h-4 w-4" aria-hidden />
            )}
            {running ? "Memeriksa…" : "Jalankan Pemeriksaan"}
          </button>
        </div>

        {error ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="break-words">{error}</span>
          </div>
        ) : null}
        {notice ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{notice}</span>
          </div>
        ) : null}
      </section>

      {/* KPI cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Omzet"
          value={loadingInitial ? "…" : formatRupiah(latest?.total_gmv ?? 0)}
          hint={latest ? `Pemeriksaan #${latest.id} · ${latest.channel}` : "Belum ada pemeriksaan"}
          icon={<Wallet className="h-5 w-5" aria-hidden />}
          tone="blue"
        />
        <KpiCard
          label="Total Selisih Biaya"
          value={loadingInitial ? "…" : formatRupiah(latest?.total_cash_leak ?? 0)}
          hint="Komisi berlebih, selisih ongkir, dan biaya retur"
          icon={<TrendingDown className="h-5 w-5" aria-hidden />}
          tone="orange"
        />
        <KpiCard
          label="Laba Bersih Sebenarnya"
          value={loadingInitial ? "…" : formatRupiah(latest?.total_net_profit ?? 0)}
          hint="Setelah modal, komisi aktual, ongkir & retur"
          icon={<TrendingUp className="h-5 w-5" aria-hidden />}
          tone="emerald"
        />
        <KpiCard
          label="Produk Margin Tidak Sehat"
          value={loadingInitial ? "…" : String(summary?.unhealthy_margin_count ?? 0)}
          hint={
            summary
              ? `${summary.pending_hitl_count} usulan menunggu persetujuan`
              : "Belum ada data"
          }
          icon={<Flame className="h-5 w-5" aria-hidden />}
          tone="rose"
        />
      </section>

      {/* Main content */}
      <div className="space-y-6">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Rincian Per Produk</h2>
              {latestMeta ? (
                <p className="mt-0.5 text-xs text-slate-500">
                  Pemeriksaan #{latestMeta.batch_id} · {latestMeta.channel} · {latestMeta.filename}
                  {latestMeta.created_at ? ` · ${formatDateTime(latestMeta.created_at)}` : ""}
                </p>
              ) : null}
            </div>
          </div>

          {unknownSkus.length > 0 ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex flex-wrap items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-amber-900">
                    {unknownSkus.length} produk belum terdaftar
                  </p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    Produk ini belum ada di daftar produk Anda, jadi dilewati dari pemeriksaan. Tambahkan dulu, lalu jalankan ulang pemeriksaan.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {unknownSkus.map((sku) => (
                      <button
                        key={sku}
                        type="button"
                        onClick={() => {
                          setUnknownTarget(sku);
                          setUnknownForm(EMPTY_UNKNOWN_FORM);
                          setUnknownError(null);
                        }}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                          unknownTarget === sku
                            ? "border-amber-500 bg-amber-500 text-white"
                            : "border-amber-300 bg-white text-amber-800 hover:bg-amber-100"
                        }`}
                      >
                        {sku}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {unknownTarget ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-white p-3">
                  <p className="text-xs font-semibold text-slate-700">
                    Tambah produk cepat: <span className="font-mono">{unknownTarget}</span>
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    <input
                      type="text"
                      placeholder="Nama produk"
                      value={unknownForm.name}
                      onChange={(event) => setUnknownForm({ ...unknownForm, name: event.target.value })}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-500"
                    />
                    <input
                      type="number"
                      placeholder="Modal / HPP dasar (Rp)"
                      value={unknownForm.hpp_base}
                      onChange={(event) => setUnknownForm({ ...unknownForm, hpp_base: event.target.value })}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-500"
                    />
                    <input
                      type="number"
                      placeholder="Harga jual (Rp)"
                      value={unknownForm.current_price}
                      onChange={(event) => setUnknownForm({ ...unknownForm, current_price: event.target.value })}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-500"
                    />
                    <input
                      type="number"
                      placeholder="Harga batas aman (Rp)"
                      value={unknownForm.floor_price}
                      onChange={(event) => setUnknownForm({ ...unknownForm, floor_price: event.target.value })}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-500"
                    />
                    <input
                      type="number"
                      placeholder="Stok"
                      value={unknownForm.stock}
                      onChange={(event) => setUnknownForm({ ...unknownForm, stock: event.target.value })}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-emerald-500"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleAddUnknownSku}
                        disabled={unknownSaving}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                      >
                        {unknownSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                        Simpan Produk
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnknownTarget(null)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                  {unknownError ? <p className="mt-2 text-xs text-rose-600">{unknownError}</p> : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <AuditSkuTable items={items} onSelect={setSelectedItem} />
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <BadgePercent className="h-4 w-4 text-emerald-600" aria-hidden />
              Cek Diskon Aman
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Mau kasih diskon? Cek dulu apakah harga masih di atas harga batas aman.
            </p>
            <div className="mt-3 space-y-2.5">
              <select
                value={discountSku}
                onChange={(event) => {
                  setDiscountSku(event.target.value);
                  setDiscountResult(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
              >
                {products.length === 0 ? <option value="">Belum ada produk</option> : null}
                {products.map((product) => (
                  <option key={product.sku} value={product.sku}>
                    {product.sku} — {product.name}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <label className="flex flex-1 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm">
                  <span className="text-xs text-slate-500">Diskon</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={discountPct}
                    onChange={(event) => setDiscountPct(event.target.value)}
                    className="w-full bg-transparent text-right text-sm outline-none"
                  />
                  <span className="text-slate-500">%</span>
                </label>
                <button
                  type="button"
                  onClick={handleSimulateDiscount}
                  disabled={discountLoading || !discountSku}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                >
                  {discountLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  Cek
                </button>
              </div>
              {discountError ? <p className="text-xs text-rose-600">{discountError}</p> : null}
              {discountResult ? (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    discountResult.is_safe
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-sm font-semibold">
                    {discountResult.is_safe ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden />
                    ) : (
                      <AlertTriangle className="h-4 w-4" aria-hidden />
                    )}
                    {discountResult.is_safe ? "Aman, masih di atas harga batas" : "Terlalu murah! Melewati harga batas aman"}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1">
                    <span className="opacity-70">Harga setelah diskon</span>
                    <span className="text-right font-semibold">{formatRupiah(discountResult.discounted_price)}</span>
                    <span className="opacity-70">Harga batas aman</span>
                    <span className="text-right font-semibold">{formatRupiah(discountResult.floor_price)}</span>
                  </div>
                  {discountResult.margin_warning ? (
                    <p className="mt-1.5 font-medium">{discountResult.margin_warning}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>

          <AgentTracePanel trace={trace} loading={running} />
        </div>
      </div>

      {selectedItem ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-4 backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Detail rekomendasi ${selectedItem.sku}`}
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-slate-100 bg-white px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">{selectedItem.sku}</h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      selectedItem.status === "MARGIN_TIDAK_SEHAT"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {selectedItem.status === "MARGIN_TIDAK_SEHAT" ? "Margin Tidak Sehat" : "Margin Sehat"}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-slate-500">{selectedItem.name || "-"}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup detail"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <MetricTile label="Jumlah" value={`${selectedItem.qty} pcs`} />
                <MetricTile label="Total Omzet" value={formatRupiah(selectedItem.gross_sales)} />
                <MetricTile label="Modal per unit" value={formatRupiah(selectedItem.hpp_base ?? 0)} />
                <MetricTile label="Komisi dipotong" value={formatRupiah(selectedItem.platform_fee_actual)} />
                <MetricTile label="Komisi seharusnya" value={formatRupiah(selectedItem.platform_fee_expected)} />
                <MetricTile label="Selisih biaya" value={formatRupiah(selectedItem.cash_leak)} tone="orange" />
                <MetricTile label="Laba bersih sebenarnya" value={formatRupiah(selectedItem.net_profit)} tone={selectedItem.net_profit <= 0 ? "rose" : "emerald"} />
                <MetricTile label="Sisa untung" value={formatPercent(selectedItem.margin_pct)} tone={selectedItem.margin_pct < 5 ? "rose" : "emerald"} />
                <MetricTile label="Modal setelah biaya" value={formatRupiah(selectedItem.hpp_effective ?? 0)} />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
                <span className="font-semibold text-slate-700">Rincian selisih biaya:</span>{" "}
                kelebihan komisi {formatRupiah(selectedItem.fee_overcharge)} + selisih ongkir{" "}
                {formatRupiah(Math.max(0, selectedItem.shipping_diff))} + beban retur{" "}
                {formatRupiah(Math.max(0, selectedItem.return_cost))} ={" "}
                <span className="font-semibold text-orange-700">{formatRupiah(selectedItem.cash_leak)}</span>.
                {selectedItem.status === "MARGIN_TIDAK_SEHAT"
                  ? " Produk ini ditandai Margin Tidak Sehat karena laba bersihnya minus atau sisa untungnya di bawah 5%."
                  : " Produk ini masih menghasilkan laba sehat."}
              </div>

              {selectedProposal ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm">
                    <span className="font-semibold text-emerald-900">
                      Saran Asisten AI · Harga batas aman {formatRupiah(selectedProposal.old_floor_price)} →{" "}
                      <span className="text-base">{formatRupiah(selectedProposal.proposed_floor_price)}</span>
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      {proposalStatusLabel(selectedProposal.status)}
                    </span>
                  </div>
                  <RecommendationBlock
                    icon={<Package className="h-3.5 w-3.5 text-emerald-600" aria-hidden />}
                    title="Paket Hemat"
                    text={selectedProposal.proposed_bundle || "-"}
                  />
                  <RecommendationBlock
                    icon={<Clapperboard className="h-3.5 w-3.5 text-emerald-600" aria-hidden />}
                    title="Naskah Video Iklan AI"
                    text={selectedProposal.live_talking_points || "-"}
                  />
                  <Link
                    href="/hitl"
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    <Eye className="h-4 w-4" aria-hidden />
                    Tinjau di Halaman Persetujuan
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </div>
              ) : selectedItem.status === "MARGIN_TIDAK_SEHAT" ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-800">
                  Saran untuk produk ini belum tersedia. Jalankan ulang pemeriksaan agar sistem membuatkan saran harga dan naskah video.
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
                  Produk ini marginnya sehat dan tidak perlu diubah. Harga batas aman yang disarankan:{" "}
                  <span className="font-semibold">{formatRupiah(selectedItem.proposed_floor_price ?? 0)}</span>.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

async function addRecentBatch(
  batchId: number,
  setItems: (items: AuditItem[]) => void,
  setProposals: (proposals: HitlProposal[]) => void,
  setUnknownSkus: (skus: string[]) => void,
  setLatestMeta: (meta: LatestMeta | null) => void,
) {
  try {
    const batch = await fetchAuditBatch(batchId);
    setItems(batch.items || []);
    setProposals(batch.proposals || []);
    setUnknownSkus(batch.unknown_skus || []);
    setLatestMeta({
      batch_id: batch.batch_id,
      channel: batch.channel,
      filename: batch.filename,
      created_at: batch.created_at,
    });
  } catch {
    // Latest batch might not be reachable; keep dashboard usable.
  }
}

function KpiCard({
  label,
  value,
  hint,
  icon,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ReactNode;
  tone: "blue" | "orange" | "emerald" | "rose";
}) {
  const iconClass = {
    blue: "bg-sky-50 text-sky-600 ring-sky-100",
    orange: "bg-orange-50 text-orange-600 ring-orange-100",
    emerald: "bg-emerald-50 text-emerald-600 ring-emerald-100",
    rose: "bg-rose-50 text-rose-600 ring-rose-100",
  }[tone];
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-1.5 truncate text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">{value}</p>
        </div>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${iconClass}`}>
          {icon}
        </span>
      </div>
      <p className="mt-2 truncate text-xs text-slate-500" title={hint}>{hint}</p>
    </div>
  );
}

function MetricTile({
  label,
  value,
  tone = "slate",
}: {
  label: string;
  value: string;
  tone?: "slate" | "orange" | "rose" | "emerald";
}) {
  const valueClass = {
    slate: "text-slate-900",
    orange: "text-orange-700",
    rose: "text-rose-600",
    emerald: "text-emerald-700",
  }[tone];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <p className="text-[11px] font-medium text-slate-500">{label}</p>
      <p className={`mt-0.5 text-sm font-bold tabular-nums ${valueClass}`}>{value}</p>
    </div>
  );
}

function RecommendationBlock({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 p-3.5">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
        {icon}
        {title}
      </p>
      <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">{text}</p>
    </div>
  );
}
