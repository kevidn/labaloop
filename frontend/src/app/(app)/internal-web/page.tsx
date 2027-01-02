"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  X,
} from "lucide-react";

import {
  fetchInternalWebItems,
  fetchInternalWebPublicFeed,
  generateInternalWebCopy,
  updateInternalWebItem,
  type InternalWebItem,
} from "@/lib/api";
import { formatDateTime, formatRupiah } from "@/lib/format";

interface Banner {
  tone: "success" | "error" | "info";
  text: string;
}

export default function InternalWebPage() {
  const [items, setItems] = useState<InternalWebItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewJson, setPreviewJson] = useState("");
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadItems = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await fetchInternalWebItems();
      setItems(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat produk situs web toko.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  async function openPreview() {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setCopied(false);
    try {
      const feed = await fetchInternalWebPublicFeed();
      setPreviewJson(JSON.stringify(feed, null, 2));
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : "Gagal memuat pratinjau data.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function copyPreview() {
    try {
      await navigator.clipboard.writeText(previewJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleSaved(updated: InternalWebItem) {
    setItems((prev) => prev.map((item) => (item.sku === updated.sku ? updated : item)));
    setBanner({
      tone: "success",
      text: `Produk ${updated.sku} berhasil disimpan.${updated.below_floor_warning ? " Perhatian: harga di situs toko masih di bawah harga batas aman." : ""}`,
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-slate-600">
            <Globe className="h-4 w-4" aria-hidden />
            Fitur Tambahan
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Situs Web Toko
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Atur nama, harga, label promo, deskripsi singkat, dan status tayang produk di situs web toko Anda.
            Bagian ini terpisah dari marketplace dan hanya ikut diperbarui saat Anda mencentang pilihannya di Halaman Persetujuan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadItems(false)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
          >
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
            Muat ulang
          </button>
          <button
            type="button"
            onClick={openPreview}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
          >
            <Code2 className="h-4 w-4" aria-hidden />
            Lihat Data untuk Situs Toko
          </button>
        </div>
      </div>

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
          {banner.tone === "error" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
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
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-sm">
          <Globe className="mx-auto h-10 w-10 text-slate-300" aria-hidden />
          <h2 className="mt-3 text-base font-semibold text-slate-800">Belum ada produk di situs web toko</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Centang pilihan situs web toko di Halaman Persetujuan atau sambungkan produk yang sudah terdaftar.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <InternalWebItemCard
              key={`${item.sku}-${item.last_synced_at ?? item.id}`}
              item={item}
              onSaved={handleSaved}
              onError={(message) => setBanner({ tone: "error", text: message })}
            />
          ))}
        </div>
      )}

      {previewOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-4 backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau data situs web toko"
          onClick={() => setPreviewOpen(false)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Pratinjau Data Situs Toko (JSON)</h3>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  Hanya produk yang sedang tayang yang muncul di sini
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup pratinjau"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-950 p-4">
              {previewLoading ? (
                <div className="flex items-center gap-2 text-sm text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Memuat data…
                </div>
              ) : previewError ? (
                <p className="text-sm text-rose-300">{previewError}</p>
              ) : (
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-emerald-100">
                  {previewJson}
                </pre>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
              <span className="text-xs text-slate-500">Data siap dipakai oleh situs web toko.</span>
              <button
                type="button"
                onClick={copyPreview}
                disabled={!previewJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
                {copied ? "Tersalin!" : "Salin JSON"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function InternalWebItemCard({
  item,
  onSaved,
  onError,
}: {
  item: InternalWebItem;
  onSaved: (item: InternalWebItem) => void;
  onError: (message: string) => void;
}) {
  const [displayTitle, setDisplayTitle] = useState(item.display_title);
  const [webPrice, setWebPrice] = useState(String(item.web_price));
  const [promoBadge, setPromoBadge] = useState(item.promo_badge || "");
  const [shortDescription, setShortDescription] = useState(item.short_description || "");
  const [isPublished, setIsPublished] = useState(item.is_published);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [aiModel, setAiModel] = useState<string | null>(null);

  const dirty =
    displayTitle !== item.display_title ||
    Number(webPrice) !== Number(item.web_price) ||
    promoBadge !== (item.promo_badge || "") ||
    shortDescription !== (item.short_description || "") ||
    isPublished !== item.is_published;

  async function handleSave() {
    const price = Number(webPrice);
    if (!displayTitle.trim()) {
      onError(`Nama tampilan untuk ${item.sku} tidak boleh kosong.`);
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      onError(`Harga di situs toko untuk ${item.sku} harus lebih besar dari 0.`);
      return;
    }
    setSaving(true);
    try {
      const updated = await updateInternalWebItem(item.sku, {
        display_title: displayTitle.trim(),
        web_price: price,
        promo_badge: promoBadge.trim(),
        short_description: shortDescription.trim(),
        is_published: isPublished,
      });
      onSaved(updated);
    } catch (err) {
      onError(err instanceof Error ? err.message : `Gagal menyimpan item ${item.sku}.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    try {
      const result = await generateInternalWebCopy(item.sku);
      setDisplayTitle(result.display_title);
      setPromoBadge(result.promo_badge);
      setShortDescription(result.short_description);
      setAiModel(result.model);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : `Gagal menulis dengan AI untuk ${item.sku}.`,
      );
    } finally {
      setGenerating(false);
    }
  }

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">{item.sku}</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                isPublished ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"
              }`}
            >
              {isPublished ? "Tayang" : "Disembunyikan"}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500" title={item.product_name || ""}>
            {item.product_name || "-"}
          </p>
        </div>
        <div className="text-right text-xs text-slate-500">
          <p>Harga batas aman</p>
          <p className="font-semibold text-slate-800">{formatRupiah(item.floor_price ?? 0)}</p>
        </div>
      </header>

      <div className="flex-1 space-y-3 p-5">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
            )}
            {generating ? "Menulis…" : "Tulis dengan AI"}
          </button>
          {aiModel ? (
            <p className="text-[11px] text-slate-500">
              Teks diisi AI ({aiModel}). Periksa lalu klik Simpan Perubahan.
            </p>
          ) : null}
        </div>
        <label className="block text-xs font-medium text-slate-600">
          Nama tampilan
          <input
            type="text"
            maxLength={180}
            value={displayTitle}
            onChange={(event) => setDisplayTitle(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-slate-600">
            Harga di situs toko (Rp)
            <input
              type="number"
              min={1}
              value={webPrice}
              onChange={(event) => setWebPrice(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Label promo
            <input
              type="text"
              maxLength={50}
              placeholder="Contoh: Best Seller"
              value={promoBadge}
              onChange={(event) => setPromoBadge(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
        </div>

        <label className="block text-xs font-medium text-slate-600">
          Deskripsi singkat
          <textarea
            rows={2}
            value={shortDescription}
            onChange={(event) => setShortDescription(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </label>

        {Number(webPrice) > 0 && Number(webPrice) < Number(item.floor_price ?? 0) ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              Harga di situs toko masih di bawah harga batas aman ({formatRupiah(item.floor_price ?? 0)}). Peringatan ini tidak menghalangi penyimpanan.
            </span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(event) => setIsPublished(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            Tampilkan di situs toko
          </label>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !dirty}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
            Simpan Perubahan
          </button>
        </div>
        <p className="text-[11px] text-slate-400">
          Terakhir diperbarui: {formatDateTime(item.last_synced_at)}
        </p>
      </div>
    </article>
  );
}
