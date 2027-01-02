"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ImageIcon,
  Loader2,
  Package,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

import {
  analyzeProduct,
  fetchProducts,
  uploadProductPhoto,
  type Product,
  type ProductAnalysis,
} from "@/lib/api";
import { formatRupiah } from "@/lib/format";
import { PHOTO_MAX_BYTES } from "@/lib/video/simulation";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface Banner {
  tone: "success" | "error";
  text: string;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [uploadingSku, setUploadingSku] = useState<string | null>(null);
  const [analyzingSku, setAnalyzingSku] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ProductAnalysis | null>(null);

  const loadProducts = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    else setRefreshing(true);
    try {
      const data = await fetchProducts();
      setProducts(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat produk.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  async function handleUpload(product: Product, input: HTMLInputElement, file: File) {
    setBanner(null);
    if (!ALLOWED_TYPES.includes(file.type)) {
      setBanner({ tone: "error", text: "Format foto harus JPG, PNG, atau WebP." });
      input.value = "";
      return;
    }
    if (file.size === 0 || file.size > PHOTO_MAX_BYTES) {
      setBanner({ tone: "error", text: "Ukuran foto harus lebih dari 0 dan maksimal 5MB." });
      input.value = "";
      return;
    }
    setUploadingSku(product.sku);
    try {
      await uploadProductPhoto(product.sku, file);
      await loadProducts(false);
      setBanner({ tone: "success", text: `Foto ${product.sku} berhasil disimpan.` });
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal mengunggah foto produk.",
      });
    } finally {
      setUploadingSku(null);
      input.value = "";
    }
  }

  async function handleAnalyze(product: Product) {
    setBanner(null);
    setAnalyzingSku(product.sku);
    try {
      const result = await analyzeProduct(product.sku);
      setAnalysis(result);
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Analisis AI gagal. Coba lagi beberapa saat.",
      });
    } finally {
      setAnalyzingSku(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-700">
            <Package className="h-4 w-4" aria-hidden />
            Katalog Produk
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Produk</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
            Daftar produk, modal, stok, dan foto — siap dipakai untuk membuat video iklan AI.
            Ukuran foto maksimal 5 MB (JPG, PNG, atau WebP).
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadProducts(false)}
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

      {analysis ? (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/50 p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-sky-600" aria-hidden />
                Analisis AI — {analysis.sku}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">Model: {analysis.model}</p>
            </div>
            <button
              type="button"
              onClick={() => setAnalysis(null)}
              aria-label="Tutup hasil analisis"
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-slate-600"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">
            {analysis.description}
          </p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Keunggulan
              </h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-600">
                {analysis.highlights.map((item, index) => (
                  <li key={`highlight-${index}`}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Saran Visual
              </h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-600">
                {analysis.visual_tips.map((item, index) => (
                  <li key={`tip-${index}`}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-500">Saran AI tidak mengubah data produk.</p>
        </section>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Memuat produk…
          </div>
        ) : products.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <ImageIcon className="mx-auto h-8 w-8 text-slate-300" aria-hidden />
            <p className="mt-2 text-sm font-semibold text-slate-700">Belum ada produk.</p>
            <p className="mt-1 text-xs text-slate-500">
              Sinkronkan katalog dari halaman Toko Shopee atau tambahkan produk terlebih dahulu.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Foto</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Nama</th>
                  <th className="px-4 py-3 text-right">Modal</th>
                  <th className="px-4 py-3 text-right">Stok</th>
                  <th className="px-4 py-3 text-right">Harga Jual</th>
                  <th className="px-4 py-3 text-right">Harga Batas Aman</th>
                  <th className="px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => {
                  const uploading = uploadingSku === product.sku;
                  return (
                    <tr key={product.sku} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        {product.has_photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/v1/products/${encodeURIComponent(product.sku)}/photo?v=${encodeURIComponent(product.photo_updated_at ?? "")}`}
                            alt={`Foto ${product.name}`}
                            className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-center text-[10px] leading-tight text-slate-400">
                            Belum ada foto
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-slate-900">
                        {product.sku}
                      </td>
                      <td className="min-w-40 px-4 py-3 text-slate-700">{product.name}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatRupiah(product.hpp_base)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                        {product.stock}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatRupiah(product.current_price)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                        {formatRupiah(product.floor_price)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <label
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 ${
                              uploading ? "pointer-events-none opacity-60" : ""
                            }`}
                          >
                            {uploading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                            ) : (
                              <Upload className="h-3.5 w-3.5" aria-hidden />
                            )}
                            {uploading
                              ? "Mengunggah…"
                              : product.has_photo
                                ? "Ganti Foto"
                                : "Unggah Foto"}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              disabled={uploading}
                              onChange={(event) => {
                                const input = event.currentTarget;
                                const file = input.files?.[0];
                                if (file) void handleUpload(product, input, file);
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => void handleAnalyze(product)}
                            disabled={!product.has_photo || analyzingSku !== null}
                            title={!product.has_photo ? "Unggah foto terlebih dahulu" : undefined}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {analyzingSku === product.sku ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" aria-hidden />
                            )}
                            {analyzingSku === product.sku ? "Menganalisis…" : "Analisis AI"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
