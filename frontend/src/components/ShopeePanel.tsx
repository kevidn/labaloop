"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Link2Off,
  Loader2,
  PackageSearch,
  Plug,
  RefreshCw,
  Send,
  ShoppingBag,
  Store,
  Unplug,
} from "lucide-react";

import {
  disconnectShopee,
  fetchProducts,
  fetchShopeeStatus,
  importShopeeSales,
  pushShopeePrice,
  syncShopeeCatalog,
  type Product,
  type ShopeeCatalogSyncResult,
  type ShopeeSalesImportResult,
  type ShopeeStatus,
} from "@/lib/api";
import { formatDateTime, formatRupiah, statusLabel } from "@/lib/format";

interface Banner {
  tone: "success" | "error" | "info";
  text: string;
}

export default function ShopeePanel({
  initialNotice,
}: {
  initialNotice: Banner | null;
}) {
  const [status, setStatus] = useState<ShopeeStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);

  const [banner, setBanner] = useState<Banner | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [catalogResult, setCatalogResult] = useState<ShopeeCatalogSyncResult | null>(null);
  const [salesDays, setSalesDays] = useState(7);
  const [feeRatePct, setFeeRatePct] = useState("8.5");
  const [importResult, setImportResult] = useState<ShopeeSalesImportResult | null>(null);

  const [manualSku, setManualSku] = useState("");
  const [manualPrice, setManualPrice] = useState("");

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const data = await fetchShopeeStatus();
      setStatus(data);
      setStatusError(null);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Gagal memuat status toko Shopee.");
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      const data = await fetchProducts();
      setProducts(data);
    } catch {
      // Product list is only needed for the manual price form; keep the page usable.
    } finally {
      setProductsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
    loadProducts();
  }, [loadStatus, loadProducts]);

  useEffect(() => {
    if (!manualSku && products.length > 0) {
      const first = products[0];
      setManualSku(first.sku);
      setManualPrice(String(first.floor_price));
    }
  }, [products, manualSku]);

  const connected = Boolean(status?.connected);
  const configured = Boolean(status?.configured);
  const selectedProduct = useMemo(
    () => products.find((product) => product.sku === manualSku) ?? null,
    [products, manualSku],
  );
  const displayBanner = banner ?? initialNotice;

  function chooseSku(sku: string) {
    setManualSku(sku);
    const product = products.find((item) => item.sku === sku);
    if (product) setManualPrice(String(product.floor_price));
  }

  async function handleSyncCatalog() {
    setBusy("catalog");
    setBanner(null);
    try {
      const result = await syncShopeeCatalog();
      setCatalogResult(result);
      setBanner({
        tone: result.mapped > 0 ? "success" : "info",
        text: `Katalog Shopee ditarik: ${result.items_scanned} produk dicek, ${result.mapped} produk berhasil dicocokkan.` +
          (result.unmatched_skus.length > 0
            ? ` Produk belum cocok: ${result.unmatched_skus.slice(0, 8).join(", ")}${result.unmatched_skus.length > 8 ? ", …" : ""}.`
            : ""),
      });
      await loadProducts();
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal menarik katalog Shopee.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect() {
    if (!window.confirm("Putuskan koneksi toko Shopee dari akun ini?")) return;
    setBusy("disconnect");
    setBanner(null);
    try {
      await disconnectShopee();
      setCatalogResult(null);
      setBanner({ tone: "info", text: "Toko Shopee sudah diputus dari akun ini." });
      await loadStatus();
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal memutus koneksi Shopee.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleImportSales() {
    const feeRate = Number(feeRatePct);
    if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate >= 100) {
      setBanner({ tone: "error", text: "Biaya standar harus berada di antara 0 dan 100%." });
      return;
    }
    setBusy("sales");
    setBanner(null);
    try {
      const result = await importShopeeSales(feeRate / 100, salesDays);
      setImportResult(result);
      setBanner({
        tone: "success",
        text: `Pemeriksaan dari ${result.orders_scanned} pesanan Shopee selesai: ${result.pending_proposals} usulan baru menunggu persetujuan.`,
      });
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal menarik penjualan Shopee.",
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleManualPush() {
    const price = Number(manualPrice);
    if (!manualSku) {
      setBanner({ tone: "error", text: "Pilih produk terlebih dahulu." });
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setBanner({ tone: "error", text: "Harga harus lebih besar dari 0." });
      return;
    }
    setBusy("push");
    setBanner(null);
    try {
      const result = await pushShopeePrice(manualSku, price);
      const ok = result.status.startsWith("SUCCESS");
      setBanner({
        tone: ok ? "success" : "error",
        text: ok
          ? `Harga ${result.sku} di Shopee berhasil diubah ke ${formatRupiah(result.price)}.`
          : result.status.replace(/^FAILED:\s*/, ""),
      });
      if (ok) await loadProducts();
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "Gagal mengirim harga ke Shopee.",
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      {displayBanner ? (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${
            displayBanner.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : displayBanner.tone === "error"
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-sky-200 bg-sky-50 text-sky-800"
          }`}
        >
          {displayBanner.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          )}
          <span className="break-words">{displayBanner.text}</span>
        </div>
      ) : null}

      {statusError ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span className="break-words">{statusError}</span>
        </div>
      ) : null}

      {/* Status koneksi */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Store className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">Status Koneksi Toko</h2>
              <p className="text-xs text-slate-500">
                {status?.demo
                  ? "Mode demo · pakai data simulasi di komputer ini, tanpa kunci akses Shopee"
                  : "Terhubung resmi lewat Shopee Open Platform · kunci akses disimpan aman di server"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {status ? (
              <span
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  status.demo
                    ? "border-sky-200 bg-sky-50 text-sky-700"
                    : status.sandbox
                      ? "border-amber-200 bg-amber-50 text-amber-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                {status.demo ? "Mode Demo" : status.sandbox ? "Sandbox" : "Live"}
              </span>
            ) : null}
            {status ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  connected
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-500" : "bg-slate-400"}`}
                  aria-hidden
                />
                {connected ? "Terhubung" : "Belum terhubung"}
              </span>
            ) : null}
          </div>
        </div>

        {statusLoading ? (
          <div className="mt-4 space-y-2">
            <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
            <div className="h-10 animate-pulse rounded-xl bg-slate-100" />
          </div>
        ) : status ? (
          <div className="mt-4 space-y-4">
            {status.demo ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800">
                <p className="font-semibold">Mode Demo Shopee aktif.</p>
                <p className="mt-1">
                  Kunci akses Shopee belum diisi, jadi katalog, penjualan, dan perubahan harga
                  memakai data simulasi di komputer ini. Isi{" "}
                  <code className="rounded bg-sky-100 px-1">SHOPEE_PARTNER_ID</code> dan{" "}
                  <code className="rounded bg-sky-100 px-1">SHOPEE_PARTNER_KEY</code> di{" "}
                  <code className="rounded bg-sky-100 px-1">frontend/.env</code> untuk terhubung
                  ke API Shopee asli.
                </p>
              </div>
            ) : null}
            {!configured ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <p className="font-semibold">Koneksi Shopee belum diatur.</p>
                <p className="mt-1">
                  Isi variabel berikut di <code className="rounded bg-amber-100 px-1">frontend/.env</code>{" "}
                  lalu restart server:
                </p>
                <ul className="mt-2 list-inside list-disc text-xs">
                  {(status.missing ?? []).map((key) => (
                    <li key={key}>
                      <code>{key}</code>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {connected ? (
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Nama Toko</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800">{status.shop_name || "-"}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">ID Toko</dt>
                  <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-800">{status.shop_id}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Wilayah</dt>
                  <dd className="mt-0.5 font-semibold text-slate-800">{status.region || "-"}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Terhubung</dt>
                  <dd className="mt-0.5 text-xs font-medium text-slate-700">{formatDateTime(status.connected_at)}</dd>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <Clock className="h-3 w-3" aria-hidden />
                    Akses berlaku sampai
                  </dt>
                  <dd className="mt-0.5 text-xs font-medium text-slate-700">
                    {formatDateTime(status.expires_at)} (diperbarui otomatis saat dibutuhkan)
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-slate-600">
                Hubungkan toko untuk menarik katalog, mengirim harga, dan memeriksa
                penjualan Shopee.{" "}
                {status.demo
                  ? "Toko demo akan langsung terhubung tanpa perlu izin tambahan."
                  : "Anda akan diarahkan ke halaman izin Shopee."}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {connected ? (
                <>
                  <button
                    type="button"
                    onClick={handleSyncCatalog}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy === "catalog" ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <RefreshCw className="h-4 w-4" aria-hidden />
                    )}
                    Tarik Katalog &amp; Cocokkan Produk
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy === "disconnect" ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Unplug className="h-4 w-4" aria-hidden />
                    )}
                    Putuskan Koneksi
                  </button>
                </>
              ) : (
                <a
                  href="/api/shopee/connect"
                  aria-disabled={!configured}
                  onClick={(event) => {
                    if (!configured) event.preventDefault();
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition ${
                    configured
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "cursor-not-allowed bg-slate-300"
                  }`}
                >
                  <Plug className="h-4 w-4" aria-hidden />
                  {status.demo ? "Hubungkan Toko Demo" : "Hubungkan Toko Shopee"}
                </a>
              )}
            </div>

            {status.redirect_url && !status.demo ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <p className="font-semibold text-slate-700">Alamat Redirect untuk Shopee Open Platform</p>
                <code className="mt-1 block break-all rounded bg-white px-2 py-1.5 text-[11px] text-slate-700">
                  {status.redirect_url}
                </code>
                <p className="mt-1.5">
                  Daftarkan alamat ini sebagai Redirect URL aplikasi di konsol Shopee Partner
                  (samakan dengan <code>NEXT_PUBLIC_APP_URL</code> / <code>SHOPEE_REDIRECT_URL</code>).
                </p>
              </div>
            ) : null}

            {catalogResult ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm text-emerald-900">
                <p className="flex items-center gap-1.5 font-semibold">
                  <PackageSearch className="h-4 w-4" aria-hidden />
                  Hasil pencocokan katalog
                </p>
                <p className="mt-1 text-xs text-emerald-800">
                  {catalogResult.items_scanned} produk Shopee dicek · {catalogResult.mapped} produk berhasil dicocokkan.
                </p>
                {catalogResult.unmatched_skus.length > 0 ? (
                  <p className="mt-1 text-xs text-emerald-800">
                    Belum cocok: {catalogResult.unmatched_skus.join(", ")}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Tarik penjualan */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <ShoppingBag className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">Tarik Penjualan &amp; Cek Laba</h2>
            <p className="text-xs text-slate-500">
              Pesanan Shopee yang sudah selesai diubah menjadi laporan penjualan, lalu dicek untungnya secara otomatis.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Rentang hari</span>
            <select
              value={salesDays}
              onChange={(event) => setSalesDays(Number(event.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            >
              <option value={7}>7 hari terakhir</option>
              <option value={14}>14 hari terakhir</option>
              <option value={15}>15 hari terakhir (maks. Shopee)</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Komisi standar marketplace (%)</span>
            <input
              type="number"
              min={0}
              max={99}
              step={0.1}
              value={feeRatePct}
              onChange={(event) => setFeeRatePct(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleImportSales}
            disabled={!connected || busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "sales" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ArrowRight className="h-4 w-4" aria-hidden />
            )}
            Tarik &amp; Cek Laba
          </button>
          {!connected ? (
            <span className="text-xs text-slate-500">Hubungkan toko Shopee terlebih dahulu.</span>
          ) : (
            <span className="text-xs text-slate-500">Maksimal 40 pesanan terbaru setiap penarikan.</span>
          )}
        </div>

        {importResult ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
            <p className="text-sm font-semibold text-emerald-900">
              Pemeriksaan laporan #{importResult.batch_id} selesai dari {importResult.orders_scanned} pesanan {importResult.shop_name}
            </p>
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-white/80 p-2.5">
                <p className="text-slate-500">Total Omzet</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
                  {formatRupiah(importResult.summary.total_gmv)}
                </p>
              </div>
              <div className="rounded-lg bg-white/80 p-2.5">
                <p className="text-slate-500">Laba bersih</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
                  {formatRupiah(importResult.summary.total_net_profit)}
                </p>
              </div>
              <div className="rounded-lg bg-white/80 p-2.5">
                <p className="text-slate-500">Selisih biaya</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-orange-700">
                  {formatRupiah(importResult.summary.total_cash_leak)}
                </p>
              </div>
              <div className="rounded-lg bg-white/80 p-2.5">
                <p className="text-slate-500">Usulan baru</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
                  {importResult.pending_proposals}
                </p>
              </div>
            </div>
            {importResult.unknown_skus.length > 0 ? (
              <p className="mt-2 text-xs text-amber-800">
                Produk belum terdaftar (dilewati): {importResult.unknown_skus.join(", ")}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-emerald-700 hover:bg-emerald-50"
              >
                Lihat Dasbor
              </Link>
              <Link
                href="/hitl"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-emerald-700 hover:bg-emerald-50"
              >
                Lihat Usulan
              </Link>
            </div>
          </div>
        ) : null}
      </section>

      {/* Kirim harga manual */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
            <Send className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">Ubah Harga di Shopee</h2>
            <p className="text-xs text-slate-500">
              Perbarui harga di lapak Shopee untuk produk yang sudah dicocokkan.
              Untuk cara yang lebih aman, centang pilihan ikut perbarui harga Shopee saat menyetujui usulan di Halaman Persetujuan.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Produk</span>
            <select
              value={manualSku}
              onChange={(event) => chooseSku(event.target.value)}
              disabled={productsLoading || products.length === 0}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-50"
            >
              {products.length === 0 ? <option value="">Belum ada produk</option> : null}
              {products.map((product) => (
                <option key={product.sku} value={product.sku}>
                  {product.sku} — {product.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Harga baru (Rp)</span>
            <input
              type="number"
              min={1}
              step={500}
              value={manualPrice}
              onChange={(event) => setManualPrice(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <button
            type="button"
            onClick={handleManualPush}
            disabled={!connected || busy !== null || !manualSku}
            className="inline-flex h-[38px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "push" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Send className="h-4 w-4" aria-hidden />
            )}
            Kirim Harga
          </button>
        </div>

        {selectedProduct ? (
          <p className="mt-2.5 text-xs text-slate-500">
            Harga di toko {formatRupiah(selectedProduct.current_price)} · harga batas aman{" "}
            {formatRupiah(selectedProduct.floor_price)} · stok {selectedProduct.stock}
          </p>
        ) : null}
        {!connected ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
            <Link2Off className="h-3.5 w-3.5" aria-hidden />
            Tombol aktif setelah toko Shopee terhubung.
          </p>
        ) : null}
      </section>

      <p className="text-center text-xs text-slate-400">
        Status terakhir: {status ? (status.demo ? "Mode Demo" : statusLabel(status.env)) : "-"}
      </p>
    </div>
  );
}
