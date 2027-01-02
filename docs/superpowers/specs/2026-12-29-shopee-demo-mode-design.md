# Shopee Demo Mode — Design

## Intent
Tim tidak punya akun seller Shopee aktif sehingga tidak bisa mendapat `SHOPEE_PARTNER_ID/KEY`. Supaya alur integrasi Shopee tetap bisa didemonstrasikan (connect toko → tarik katalog → tarik & audit penjualan → approve HITL dengan sinkron harga → kirim harga manual), aplikasi menyediakan mode demo berbasis data lokal/simulasi.

## Goals
- Menghubungkan "toko demo" tanpa OAuth/kredensial Shopee.
- Tarik katalog memetakan 5 produk demo ke item ID palsu yang stabil.
- Tarik penjualan menjalankan audit deterministik dari data demo (`loadDemoSettlementData`) sehingga menghasilkan proposal HITL.
- Update harga (manual dan pasca-approve HITL) memperbarui `products.current_price` secara lokal dan mengembalikan status `SUCCESS`.
- Mode live tetap utuh: jika `SHOPEE_PARTNER_ID/KEY` diisi, aplikasi otomatis kembali ke Shopee Open Platform (kecuali `SHOPEE_DEMO=true`).

## Non-goals
- Scraping endpoint publik Shopee.
- Menyimpan riwayat simulasi harga Shopee terpisah.
- Mengubah skema database.

## Activation
`isShopeeDemoMode(config)` bernilai true jika `SHOPEE_DEMO=true` atau `getShopeeConfig()` null (kredensial tidak lengkap). Tidak perlu variabel env baru untuk menyalakan mode demo.

## Approaches considered
1. **Mock provider terisolasi (dipilih)** — file `lib/server/shopee-demo.ts` berisi implementasi demo; route/status/UI bercabang tipis saat mode demo. Risiko ke mode live kecil, mudah dihapus/dimatikan.
2. Scraper GET publik — ditolak: tidak memberi data order/escrow, rapuh, risiko blokir.
3. Flag di dalam tiap fungsi live — ditolak: mencampur logika demo ke jalur produksi.

## Design
- `frontend/src/lib/server/shopee-demo.ts`
  - `isShopeeDemoMode(config)`
  - `connectDemoShopee(supabase, userId)` — upsert `shopee_shops` dengan `shop_id` demo, nama `Toko Demo Shopee`, token dummy, expiry jauh.
  - `syncShopeeCatalogDemo(supabase, userId)` — update `shopee_item_id` tetap untuk SKU `GM-01..MK-05`; hasil `{ items_scanned: 5, mapped, unmatched_skus: [] }`.
  - `importShopeeSalesDemo(supabase, userId, feeRate, days)` — `loadDemoSettlementData()` → `runAuditFromRows`, `orders_scanned` tetap, `shop_name: "Toko Demo Shopee"`.
  - `pushShopeePriceDemo(supabase, userId, sku, price)` — cek toko demo terhubung + produk ada, update `current_price`, return `SUCCESS: ... (demo)`.
- Route:
  - `GET /api/shopee/status` menambah field `demo: boolean`; `configured` true saat demo; `missing` kosong; `redirect_url` null saat demo.
  - `GET /api/shopee/connect` saat demo langsung menyimpan toko demo lalu redirect `/shopee?connected=1`.
  - `POST /api/shopee/sync-catalog` & `import-sales` memanggil fungsi demo saat demo (tanpa cek config).
  - `pushShopeePriceForUser` bercabang ke demo sebelum cek config, sehingga route manual dan approve HITL sama-sama jalan.
- UI `ShopeePanel`: badge `Mode Demo`, info singkat bahwa data simulasi, tombol `Hubungkan Toko Demo`, sembunyikan redirect URL/config warning saat demo.
- `frontend/.env.example` dan `SETUP.md`: catatan singkat mode demo.
- Test unit untuk `isShopeeDemoMode` dan konsistensi katalog demo.

## Risks
- Data demo menumpuk di riwayat batch/proposal bila tombol penarikan diklik berulang (sama seperti upload CSV berulang).
- Saat kredensial live diisi, data toko demo lama (bila belum disconnect) akan dianggap toko terhubung; user perlu klik Putuskan Koneksi dulu.
