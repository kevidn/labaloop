# Shopee Demo Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Alur integrasi Shopee (connect, tarik katalog, tarik & audit penjualan, kirim harga manual/pasca-approve) bisa didemonstrasikan penuh tanpa kredensial Shopee Open Platform.

**Architecture:** Logika demo diisolasi di `frontend/src/lib/server/shopee-demo.ts`. Route API dan tombol harga HITL bercabang tipis ke fungsi demo saat `isShopeeDemoMode(config)` true. Mode live tetap memakai kode existing.

**Tech Stack:** Next.js 15 route handlers, TypeScript, Supabase JS (RLS), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-shopee-demo-mode-design.md`

## Global Constraints
- Jangan commit/push; semua perubahan tetap uncommitted di branch `faiz/dev` (instruksi user).
- Jangan ubah skema database / migration.
- Mode demo aktif otomatis jika `SHOPEE_PARTNER_ID`/`SHOPEE_PARTNER_KEY` kosong, atau dipaksa `SHOPEE_DEMO=true`.
- Jangan menampilkan atau menulis secret ke file/log.
- Pesan error/sukses berbahasa Indonesia, format status existing (`SUCCESS: ...` / `FAILED: ...`).

## Review Focus
- Kredensial parsial (partner ID ada, key kosong) harus dianggap mode demo, bukan error konfigurasi.
- Nilai `SHOPEE_DEMO` dengan casing/spasi (`" TRUE "`) harus mengaktifkan demo; `"false"`/kosong dengan kredensial lengkap tetap live.
- Harga tidak valid (`<= 0` / bukan angka) pada push demo harus mengembalikan `FAILED: Harga tidak valid.` tanpa menyentuh database.
- Katalog demo harus memetakan tepat 5 SKU seed (`GM-01..MK-05`) dengan item ID unik.

---

### Task 1: Modul demo Shopee + unit test

**Files:**
- Create: `frontend/src/lib/server/shopee-demo.ts`
- Create: `frontend/src/lib/server/__tests__/shopee-demo.test.ts`

**Interfaces:**
- Consumes: `ShopeeConfig`, `SyncCatalogResult`, `saveShopeeShop` dari `./shopee`; `loadDemoSettlementData`, `formatIdr` dari `@/lib/audit/calculator`; `runAuditFromRows` dari `./data`; `HttpError` dari `./http`; tipe `ShopeeSalesImportResult` dari `@/lib/api`.
- Produces:
  - `DEMO_SHOP_ID: number` (900001), `DEMO_SHOP_NAME: string` ("Toko Demo Shopee"), `DEMO_CATALOG: Record<string, number>` (`GM-01: 900101`, `HJ-02: 900102`, `KM-03: 900103`, `KR-04: 900104`, `MK-05: 900105`), `DEMO_ORDERS_SCANNED: number` (10)
  - `isShopeeDemoMode(config: ShopeeConfig | null, flag?: string): boolean`
  - `connectDemoShopee(supabase: SupabaseClient, userId: string): Promise<void>`
  - `syncShopeeCatalogDemo(supabase: SupabaseClient, userId: string): Promise<SyncCatalogResult>`
  - `importShopeeSalesDemo(supabase: SupabaseClient, userId: string, feeRate: number, days: number): Promise<ShopeeSalesImportResult>`
  - `pushShopeePriceDemo(supabase: SupabaseClient, userId: string, sku: string, price: number): Promise<string>`

- [ ] **Step 1: Write failing tests** in `frontend/src/lib/server/__tests__/shopee-demo.test.ts`:
  - `isShopeeDemoMode(null, "")` → true
  - `isShopeeDemoMode(config, " TRUE ")` → true; `isShopeeDemoMode(config, "false")` → false; `isShopeeDemoMode(config, undefined)` → false, dengan `config` minimal `{ partnerId: 1, partnerKey: "k", env: "sandbox", baseUrl: "", redirectUrl: null, stateSecret: "k" }`.
  - `Object.keys(DEMO_CATALOG)` sama dengan `["GM-01","HJ-02","KM-03","KR-04","MK-05"]` dan semua item ID unik.
  - `pushShopeePriceDemo(null as unknown as SupabaseClient, "u", "GM-01", 0)` → `"FAILED: Harga tidak valid."`; harga `NaN` juga sama.
- [ ] **Step 2: Run test pastikan gagal:** `cd frontend; npx vitest run src/lib/server/__tests__/shopee-demo.test.ts` → FAIL module belum ada.
- [ ] **Step 3: Implement `shopee-demo.ts`:**
  - `isShopeeDemoMode`: `flag?.trim().toLowerCase() === "true" || !config`.
  - `connectDemoShopee`: panggil `saveShopeeShop(supabase, userId, DEMO_SHOP_ID, { access_token: "demo-access-token", refresh_token: "demo-refresh-token", expire_in: 315360000, refresh_token_expire_in: 315360000 }, { shop_name: DEMO_SHOP_NAME, region: "ID" })`.
  - `syncShopeeCatalogDemo`: select `id,sku` products milik user; untuk SKU di `DEMO_CATALOG` update `shopee_item_id`, `shopee_model_id: null`, `updated_at: now` dengan filter `id` + `user_id`; return `{ items_scanned: 5, mapped, unmatched_skus: [] }`.
  - `importShopeeSalesDemo`: validasi `feeRate` 0..<1 dengan `HttpError(422, pesan sama seperti shopee-sales.ts)`; clamp `safeDays` 1..15 default 7; `rows = loadDemoSettlementData()`; panggil `runAuditFromRows(supabase, userId, { rows, filename: \`shopee_demo_orders_${safeDays}d.json\`, channel: "Shopee", standardFeeRate: feeRate })`; return `{ ...audit, orders_scanned: DEMO_ORDERS_SCANNED, shop_name: DEMO_SHOP_NAME }`.
  - `pushShopeePriceDemo`: cek harga valid dulu (string `FAILED: Harga tidak valid.`), cek baris `shopee_shops` user ada (`FAILED: Toko Shopee belum terhubung.`), cek produk SKU ada (`FAILED: Produk ${sku} tidak ditemukan.`), update `current_price = price, updated_at = now`, return `SUCCESS: Harga Shopee ${sku} diubah ke ${formatIdr(price)} (demo).`; error tak terduga dibungkus `FAILED: ...`.
- [ ] **Step 4: Run test pastikan pass:** `cd frontend; npx vitest run src/lib/server/__tests__/shopee-demo.test.ts` → PASS.

---

### Task 2: Wire route API + harga HITL + tipe status

**Files:**
- Modify: `frontend/src/lib/api.ts` (`ShopeeStatus` tambah `demo: boolean`)
- Modify: `frontend/src/app/api/shopee/status/route.ts`
- Modify: `frontend/src/app/api/shopee/connect/route.ts`
- Modify: `frontend/src/app/api/shopee/sync-catalog/route.ts`
- Modify: `frontend/src/app/api/shopee/import-sales/route.ts`
- Modify: `frontend/src/app/api/shopee/price/route.ts`
- Modify: `frontend/src/app/api/v1/hitl/[id]/approve/route.ts`

**Interfaces:**
- Consumes: exports Task 1; `getShopeeConfig`, `pushShopeePriceForUser`, `syncShopeeCatalog`, `importShopeeSales` existing.
- Produces: `GET /api/shopee/status` response `{ configured, demo, connected, ... }`; route connect/sync/import/price/HITL memakai demo saat aktif.

- [ ] **Step 1: Update status route:** hitung `demo = isShopeeDemoMode(config)`; `configured: demo || Boolean(config)`; `demo`; `missing` hanya diisi saat `!demo`; `redirect_url: demo ? null : redirectUrl`.
- [ ] **Step 2: Update connect route:** destructure `{ supabase, user }`; jika `isShopeeDemoMode(config)` → `connectDemoShopee(supabase, user.id)` lalu redirect `/shopee?connected=1` (catch error → `/shopee?error=...`). Jalur live existing dipertahankan.
- [ ] **Step 3: Update sync-catalog & import-sales:** parse body import-sales lebih dulu; `try { if demo → fungsi demo; if !config → HttpError(503, ...); else fungsi live } catch` pertahankan error handling existing. sync-catalog: demo → `syncShopeeCatalogDemo`, else cek config lalu `syncShopeeCatalog`.
- [ ] **Step 4: Update price route & HITL approve:** gunakan `getShopeeConfig()`; jika `isShopeeDemoMode(config)` panggil `pushShopeePriceDemo`, else `pushShopeePriceForUser(..., config)`. HITL tetap simpan `shopee_price_status` lewat `recordShopeePriceResult` seperti sebelumnya.
- [ ] **Step 5: Verifikasi:** `cd frontend; npx tsc --noEmit` → PASS; `npx vitest run` → PASS.

---

### Task 3: UI, docs, verifikasi penuh

**Files:**
- Modify: `frontend/src/components/ShopeePanel.tsx`
- Modify: `frontend/.env.example`
- Modify: `frontend/SETUP.md`

**Interfaces:**
- Consumes: `ShopeeStatus.demo` dari Task 2.
- Produces: UI badge & tombol mode demo; dokumentasi singkat.

- [ ] **Step 1: Update `ShopeePanel.tsx`:** badge status jadi `status.demo ? "Mode Demo" : status.sandbox ? "Sandbox" : "Live"`; subtitle status pakai teks simulasi lokal saat demo; tampilkan kotak info sky "Mode Demo Shopee aktif..." saat `status.demo`; label tombol connect `status.demo ? "Hubungkan Toko Demo" : "Hubungkan Toko Shopee"`; sembunyikan kotak redirect URL saat demo; footer status `status.demo ? "Mode Demo" : statusLabel(status.env)`.
- [ ] **Step 2: Update `.env.example`:** tambah komentar `# SHOPEE_DEMO=true` dan catatan aktif otomatis jika partner ID/key kosong. Update `frontend/SETUP.md` dengan bagian singkat mode demo.
- [ ] **Step 3: Verifikasi penuh:** di `frontend/`: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` → semua sukses.
- [ ] **Step 4: Smoke check dev server:** `GET http://localhost:3002/api/shopee/status` tanpa auth → 401 (route butuh login); halaman `/shopee` tetap 307 ke `/login` saat belum login. Catat bahwa uji klik UI butuh user login.
