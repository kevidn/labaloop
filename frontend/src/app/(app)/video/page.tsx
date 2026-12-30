"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Film,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";

import {
  createVideoJob,
  fetchProducts,
  fetchVideoJobs,
  type Product,
  type VideoJob,
} from "@/lib/api";
import { VIDEO_AI_EST_COST_IDR } from "@/lib/ai/video";
import { formatDateTime, formatRupiah } from "@/lib/format";
import { VIDEO_SIM_DURATION_MS } from "@/lib/video/simulation";

interface Banner {
  tone: "success" | "error";
  text: string;
}

function photoUrl(sku: string, updatedAt: string | null): string {
  return `/api/v1/products/${encodeURIComponent(sku)}/photo?v=${encodeURIComponent(updatedAt ?? "")}`;
}

export default function VideoPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [selectedSku, setSelectedSku] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingSku, setCreatingSku] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    else setRefreshing(true);
    try {
      const [productList, jobList] = await Promise.all([fetchProducts(), fetchVideoJobs()]);
      setProducts(productList);
      setJobs(jobList);
      setSelectedSku((current) => {
        if (current && productList.some((p) => p.sku === current && p.has_photo)) return current;
        return productList.find((p) => p.has_photo)?.sku ?? "";
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data video.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const simProcessing = useMemo(
    () => jobs.some((job) => job.status === "PROSES" && job.is_simulation),
    [jobs],
  );
  const aiProcessing = useMemo(
    () => jobs.some((job) => job.status === "PROSES" && !job.is_simulation),
    [jobs],
  );

  useEffect(() => {
    if (!simProcessing && !aiProcessing) return;
    const timer = setInterval(async () => {
      try {
        setJobs(await fetchVideoJobs());
      } catch {
        // Biarkan polling berikutnya mencoba lagi.
      }
    }, simProcessing ? 1000 : 5000);
    return () => clearInterval(timer);
  }, [simProcessing, aiProcessing]);

  useEffect(() => {
    if (!simProcessing) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [simProcessing]);

  async function generateFor(sku: string) {
    if (!sku || creatingSku !== null) return;
    const confirmed = window.confirm(
      `Render video AI 5 detik memakai saldo Kenari (estimasi ${formatRupiah(VIDEO_AI_EST_COST_IDR)}). ` +
        "Jika AI gagal atau saldo kurang, video ditampilkan sebagai simulasi tanpa biaya. Lanjutkan?",
    );
    if (!confirmed) return;
    setCreatingSku(sku);
    setBanner(null);
    try {
      const job = await createVideoJob(sku);
      setJobs((prev) => [job, ...prev.filter((item) => item.id !== job.id)]);
      setNow(Date.now());
      if (!job.is_simulation) {
        setBanner({ tone: "success", text: `Video AI untuk ${job.sku} sedang dirender.` });
      } else if (job.error) {
        setBanner({ tone: "error", text: job.error });
      } else {
        setBanner({ tone: "success", text: `Video simulasi untuk ${job.sku} sedang diproses.` });
      }
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal membuat job video.",
      });
    } finally {
      setCreatingSku(null);
    }
  }

  const selectedProduct = products.find((product) => product.sku === selectedSku) ?? null;
  const hasPhotoProducts = products.filter((product) => product.has_photo);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-700">
            <Clapperboard className="h-4 w-4" aria-hidden />
            Studio Iklan AI
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Studio Video AI
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Buat video iklan dari foto produk dan brief generate video iklan AI. Render memakai
            AI Kenari dan dibayar dari saldo (estimasi {formatRupiah(VIDEO_AI_EST_COST_IDR)} per
            video 5 detik). Bila gagal atau saldo kurang, video ditampilkan sebagai simulasi tanpa
            biaya.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadData(false)}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
        >
          {refreshing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden />
          )}
          Muat ulang
        </button>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="break-words">{error}</span>
        </div>
      ) : null}

      {banner ? (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-rose-200 bg-rose-50 text-rose-700"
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

      <section className="rounded-2xl border border-emerald-200/70 bg-gradient-to-b from-emerald-50/80 to-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Sparkles className="h-4 w-4 text-emerald-600" aria-hidden />
          Buat Video
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Brief diambil otomatis dari proposal terbaru di Approval Center; bila belum ada, dipakai
          brief bawaan dari nama produk dan floor price.{" "}
          <Link href="/hitl" className="font-semibold text-emerald-700 hover:underline">
            Atur brief di Approval Center
          </Link>
          .
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm">
            <span className="font-medium text-slate-700">Produk</span>
            <select
              value={selectedSku}
              onChange={(event) => setSelectedSku(event.target.value)}
              disabled={loading || creatingSku !== null || hasPhotoProducts.length === 0}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50"
            >
              {products.length === 0 ? <option value="">Belum ada produk</option> : null}
              {products.length > 0 && hasPhotoProducts.length === 0 ? (
                <option value="">Belum ada produk berfoto</option>
              ) : null}
              {products.map((product) => (
                <option key={product.sku} value={product.sku} disabled={!product.has_photo}>
                  {product.sku} — {product.name}
                  {product.has_photo ? "" : " (belum ada foto)"}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => void generateFor(selectedSku)}
            disabled={!selectedProduct || !selectedProduct.has_photo || creatingSku !== null || loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {creatingSku === selectedSku ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Film className="h-4 w-4" aria-hidden />
            )}
            Generate Video
          </button>
        </div>
        {!loading && products.length > 0 && hasPhotoProducts.length === 0 ? (
          <p className="mt-2 text-xs text-amber-700">
            Unggah foto produk terlebih dahulu di tab{" "}
            <Link href="/products" className="font-semibold underline">
              Produk
            </Link>
            .
          </p>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Riwayat Video</h2>
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-10 text-sm text-slate-500 shadow-sm">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Memuat video…
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
            <Clapperboard className="mx-auto h-8 w-8 text-slate-300" aria-hidden />
            <p className="mt-2 text-sm font-semibold text-slate-700">Belum ada video.</p>
            <p className="mt-1 text-xs text-slate-500">
              Pilih produk berfoto lalu klik Generate Video.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {jobs.map((job) => {
              const processing = job.status === "PROSES";
              const failed = job.status === "GAGAL";
              const simJob = job.is_simulation;
              const elapsed = Math.max(0, now - Date.parse(job.created_at));
              const progress =
                processing && simJob
                  ? Math.min(100, Math.round((elapsed / VIDEO_SIM_DURATION_MS) * 100))
                  : 100;
              return (
                <article
                  key={job.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-slate-900">{job.sku}</p>
                      <p className="truncate text-xs text-slate-500">
                        {job.product_name || "-"} · {formatDateTime(job.created_at)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        failed
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : processing
                            ? "border-sky-200 bg-sky-50 text-sky-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {failed ? "Gagal" : processing ? "Proses" : "Selesai"}
                    </span>
                  </div>

                  {processing && simJob ? (
                    <div className="space-y-2 px-4 py-5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" aria-hidden />
                        Menyusun video simulasi… {progress}%
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  {processing && !simJob ? (
                    <div className="space-y-2 px-4 py-5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" aria-hidden />
                        Sedang dirender oleh AI (biasanya 1–3 menit)…
                      </div>
                      {job.provider_model ? (
                        <p className="text-[11px] text-slate-400">Model: {job.provider_model}</p>
                      ) : null}
                    </div>
                  ) : null}

                  {failed ? (
                    <div className="space-y-3 px-4 py-5">
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
                        {job.error || "Render video AI gagal."}
                      </div>
                      <button
                        type="button"
                        onClick={() => void generateFor(job.sku)}
                        disabled={creatingSku !== null}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                        Coba Lagi
                      </button>
                    </div>
                  ) : null}

                  {!processing && !failed && !simJob ? (
                    <div>
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        poster={job.has_photo ? photoUrl(job.sku, job.photo_updated_at) : undefined}
                        src={`/api/v1/video/jobs/${job.id}/content`}
                        className="aspect-video w-full bg-slate-950 object-contain"
                      />
                      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-2.5">
                        <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-700">
                          Video AI
                        </span>
                        {job.provider_model ? (
                          <span className="text-[11px] text-slate-500">{job.provider_model}</span>
                        ) : null}
                      </div>
                      <p className="max-h-32 overflow-y-auto whitespace-pre-line px-4 py-3 text-xs leading-relaxed text-slate-600">
                        {job.brief}
                      </p>
                    </div>
                  ) : null}

                  {!processing && !failed && simJob ? (
                    <div>
                      <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                        {job.has_photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photoUrl(job.sku, job.photo_updated_at)}
                            alt={`Video simulasi ${job.product_name || job.sku}`}
                            className="h-full w-full object-cover opacity-90"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                            Foto produk tidak tersedia
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 to-transparent p-3">
                          <p className="text-sm font-bold text-white">
                            Video Iklan AI — {job.product_name || job.sku}
                          </p>
                          <span className="mt-1 inline-flex rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                            Simulasi
                          </span>
                        </div>
                      </div>
                      {job.error ? (
                        <p className="border-t border-slate-100 px-4 py-2 text-[11px] text-amber-700">
                          {job.error}
                        </p>
                      ) : null}
                      <p className="max-h-32 overflow-y-auto whitespace-pre-line px-4 py-3 text-xs leading-relaxed text-slate-600">
                        {job.brief}
                      </p>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
