# Tab Produk & Studio Video AI (Simulasi) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dua tab sidebar baru — Produk (daftar SKU + unggah foto maks 5MB) dan Video (generate video iklan AI simulasi dari foto + brief).

**Architecture:** Foto disimpan di tabel Supabase `product_photos` (base64) dan disajikan lewat route API; job video disimpan di `video_jobs` dan statusnya maju dari PROSES ke SELESAI berdasarkan waktu (4 detik) saat dibaca server. Halaman React baru memakai API client yang sudah ada.

**Tech Stack:** Next.js 15 App Router, TypeScript, Tailwind CSS, Supabase Postgres + RLS, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-produk-video-simulasi-design.md`

## Global Constraints

- Foto JPG/PNG/WebP, maks `5 * 1024 * 1024` byte; SVG/tipe lain ditolak.
- Semua teks UI bahasa Indonesia.
- RLS `user_id = auth.uid()` di kedua tabel baru.
- Tanpa commit sampai user menyuruh (branch `faiz/dev`).
- Tidak mengubah backend Python atau label "Live" milik Shopee.

## Review Focus

- Foto >5MB atau bukan gambar asli (header palsu/SVG) → ditolak 422 sebelum disimpan.
- Generate video untuk SKU tanpa foto → ditolak 422 dengan pesan jelas.
- Tabel `0002` belum dimigrasi → pesan error menyebut file migrasi.
- Job berumur ≥4 detik langsung SELESAI saat dibaca, tanpa worker.
- Foto diganti setelah job selesai → kartu memakai foto terbaru (perilaku simulasi).

---

### Task 1: Helper simulasi video (pure functions) + unit test

**Files:**
- Create: `frontend/src/lib/video/simulation.ts`
- Create: `frontend/src/lib/video/__tests__/simulation.test.ts`

**Interfaces:**
- Produces:
  - `PHOTO_MAX_BYTES = 5 * 1024 * 1024`
  - `VIDEO_SIM_DURATION_MS = 4000`
  - `type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp"`
  - `detectImageMime(bytes: Uint8Array): AllowedImageMime | null`
  - `isValidPhotoSize(size: number): boolean`
  - `resolveVideoStatus(createdAt: string, status: string, now?: Date): { status: "PROSES" | "SELESAI"; completed_at: string | null }`
  - `fallbackVideoBrief(sku: string, name: string, floorPrice: number): string` (pakai `formatIdr` dari `@/lib/audit/calculator`, hasil `Brief generate video iklan AI <name> (<sku>) dengan floor price <Rp...>. Tampilkan foto produk sebagai hero, soroti keunggulan bahan, dan tutup dengan ajakan belanja.`)

- [ ] **Step 1: Write failing test** `simulation.test.ts`: `detectImageMime` accepts JPEG (`[0xff,0xd8,0xff,0xe0]`), PNG (`[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]`), WebP (`RIFF....WEBP`), rejects invalid/SVG text; `isValidPhotoSize(0)` false, `1` true, `PHOTO_MAX_BYTES` true, `PHOTO_MAX_BYTES + 1` false; `resolveVideoStatus` returns PROSES before 4s, SELESAI + completed_at at/after 4s, and preserves SELESAI status; `fallbackVideoBrief("KR-04","Kardigan","92500")` contains `Brief generate video iklan AI`, `KR-04`, `Rp92.500`.
- [ ] **Step 2: Run** `cd frontend; npx vitest run src/lib/video/__tests__/simulation.test.ts` → FAIL module missing.
- [ ] **Step 3: Implement** `simulation.ts` per Interfaces (magic-byte checks; elapsed = `now.getTime() - Date.parse(createdAt) >= VIDEO_SIM_DURATION_MS`; `completed_at = new Date(now).toISOString()`).
- [ ] **Step 4: Run test** → PASS.

### Task 2: Migrasi DB `0002_products_videos.sql`

**Files:**
- Create: `frontend/supabase/migrations/0002_products_videos.sql`

**Interfaces:**
- Produces: tabel `public.product_photos` (PK `user_id, sku`, kolom `mime_type`, `data_base64`, `updated_at`, composite FK ke `products(user_id, sku)`), `public.video_jobs` (`id` identity PK, `user_id`, `sku`, `status` default `PROSES` check `PROSES|SELESAI`, `brief`, `created_at`, `completed_at`, composite FK ke `products`), RLS + policy `own_all` `for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())`, index `idx_video_jobs_user_created`.

- [ ] **Step 1:** Tulis file SQL sesuai blok Data di spec (tambahkan `drop policy if exists` sebelum `create policy`; `alter table ... enable row level security`).
- [ ] **Step 2:** Coba terapkan via `psql` memakai koneksi Supabase yang tersedia; jika koneksi tidak tersedia, catat langkah manual untuk user. Verifikasi dengan query `\dt public.product_photos`/`\dt public.video_jobs` bila berhasil.
- [ ] **Step 3:** Perbarui pesan error `frontend/src/lib/server/http.ts` `throwDbError` agar menyebut `0002_products_videos.sql` untuk tabel baru yang belum ada.

### Task 3: Data layer + API foto & video

**Files:**
- Modify: `frontend/src/lib/server/data.ts` (tambah fungsi; ubah `mapProduct`/`listProducts`)
- Create: `frontend/src/app/api/v1/products/[sku]/photo/route.ts` (`PUT`, `GET`)
- Create: `frontend/src/app/api/v1/video/jobs/route.ts` (`GET`, `POST`)

**Interfaces:**
- Consumes: helper Task 1, tipe `Product`, `VideoJob`, `ProductPhoto` dari Task 4 (definisikan tipe dulu di `lib/api.ts` atau paralel dengan Task 4; nama field: `has_photo: boolean`, `photo_updated_at: string | null`; `VideoJob { id, sku, product_name, status, brief, created_at, completed_at, has_photo, photo_updated_at }`).
- Produces di `data.ts`:
  - `listProducts` mengembalikan `Product[]` termasuk `has_photo`/`photo_updated_at` (query `product_photos` hanya `sku, updated_at, user_id`).
  - `uploadProductPhoto(supabase, userId, sku, bytes: Uint8Array, mime: AllowedImageMime): Promise<{ sku: string; mime_type: AllowedImageMime; updated_at: string }>` — cek produk ada (404), upsert `product_photos` (`onConflict: "user_id,sku"`), `data_base64 = Buffer.from(bytes).toString("base64")`, `updated_at = new Date().toISOString()`.
  - `getProductPhoto(supabase, userId, sku): Promise<{ mime_type: AllowedImageMime; data_base64: string } | null>`.
  - `listVideoJobs(supabase, userId): Promise<VideoJob[]>` — ambil maks 30 `video_jobs` urut `created_at desc`; untuk job `PROSES` panggil `resolveVideoStatus`; bila berubah ke SELESAI, update baris (`status`, `completed_at`); join metadata produk (`products`) dan foto (`product_photos` select `sku, updated_at`).
  - `createVideoJob(supabase, userId, sku): Promise<VideoJob>` — validasi produk ada (404), foto ada (422 `"Unggah foto produk terlebih dahulu."`); brief dari `recalibration_proposals` terbaru SKU dengan `live_talking_points` tidak kosong (`order created_at desc limit 1`), fallback `fallbackVideoBrief(sku, product.name, product.floor_price)`; insert `{ user_id, sku, status: "PROSES", brief }` `.select("*").single()`; kembalikan job dengan metadata produk/foto.
- Route foto: `PUT` baca `await request.arrayBuffer()` → `Uint8Array`; cek `isValidPhotoSize` (422 `"Ukuran foto maksimal 5MB."`), `detectImageMime` (422 `"Format foto harus JPG, PNG, atau WebP."`; mime dari magic bytes, abaikan header Content-Type); decode `decodeURIComponent(sku)`. `GET` kembalikan `new Response(Buffer.from(data.data_base64, "base64"), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=60", "X-Content-Type-Options": "nosniff" } })`; 404 `HttpError(404, "Foto produk tidak ditemukan.")` bila null.
- Route video jobs: `GET` → `listVideoJobs`; `POST` `readJsonBody<{ sku?: unknown }>` → `createVideoJob` → 201.

- [ ] **Step 1:** Tambah fungsi data layer; route baru dengan `withApi`, `requireAuth`.
- [ ] **Step 2:** Verifikasi `npx tsc --noEmit` bersih untuk file terkait (setelah Task 4 tipe lengkap).

### Task 4: API client `lib/api.ts`

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- `Product` + `has_photo?: boolean; photo_updated_at?: string | null`.
- `export interface VideoJob { id: number; sku: string; product_name: string; status: "PROSES" | "SELESAI"; brief: string; created_at: string; completed_at: string | null; has_photo: boolean; photo_updated_at: string | null; }`
- `export async function uploadProductPhoto(sku: string, file: File): Promise<{ sku: string; mime_type: string; updated_at: string }>` — panggil `apiFetch` `PUT /api/v1/products/${encodeURIComponent(sku)}/photo`, body `file`, header `Content-Type: file.type`.
- `export async function fetchVideoJobs(): Promise<VideoJob[]>` — `apiFetch("/api/v1/video/jobs")`.
- `export async function createVideoJob(sku: string): Promise<VideoJob>` — `apiFetch("/api/v1/video/jobs", { method: "POST", body: JSON.stringify({ sku }) })`.

- [ ] **Step 1:** Tambah tipe & fungsi di atas (ikuti pola fungsi lain di file); pastikan `apiFetch` tidak menimpa Content-Type bila sudah ada.

### Task 5: Sidebar + halaman Produk

**Files:**
- Modify: `frontend/src/components/Sidebar.tsx` (tambah `Package`, `Clapperboard`; `MAIN_NAV_ITEMS` → Dasbor Audit, Approval Center, Produk `/products`, Video `/video`, Audit Trail)
- Create: `frontend/src/app/(app)/products/page.tsx`

**Interfaces:**
- Consumes `fetchProducts`, `uploadProductPhoto`, `Product` dari `@/lib/api`; `formatRupiah`, `formatDateTime` dari `@/lib/format`.

**Perilaku halaman:**
- State: `products`, `loading`, `error`, `banner`, `uploadingSku`.
- Header: label kecil "Katalog Produk", h1 "Produk", subjudul "Daftar SKU, HPP, stok, dan foto produk yang siap dipakai untuk generate video iklan AI."
- Tombol "Muat ulang". Tabel responsif (`overflow-x-auto`) kolom: Foto, SKU, Nama, HPP, Stok, Harga, Floor Price, Aksi.
- Foto: bila `has_photo` tampilkan `<img src={`/api/v1/products/${encodeURIComponent(sku)}/photo?v=${encodeURIComponent(photo_updated_at ?? "")}`} className="h-14 w-14 rounded-lg object-cover" />`, else placeholder kotak "Belum ada foto".
- Aksi: `<input type="file" accept="image/jpeg,image/png,image/webp" hidden>` + label/tombol "Unggah Foto"/"Ganti Foto"; validasi klien `file.size <= 5 * 1024 * 1024` dan tipe diizinkan (pesan error di banner), panggil `uploadProductPhoto`, lalu muat ulang daftar, banner sukses `Foto <SKU> berhasil disimpan.`

- [ ] **Step 1:** Edit Sidebar.
- [ ] **Step 2:** Buat halaman Produk.

### Task 6: Halaman Video simulasi

**Files:**
- Create: `frontend/src/app/(app)/video/page.tsx`

**Interfaces:**
- Consumes `fetchProducts`, `fetchVideoJobs`, `createVideoJob`, `Product`, `VideoJob`; `VIDEO_SIM_DURATION_MS` dari `@/lib/video/simulation`; `formatDateTime` dari `@/lib/format`.

**Perilaku halaman:**
- Header: label "Studio Iklan AI", h1 "Studio Video AI", badge "Simulasi", subjudul menjelaskan hasil adalah simulasi tanpa render AI sungguhan dan brief diambil dari Approval Center.
- Panel "Buat Video": `<select>` produk berfoto (opsi produk tanpa foto disabled dengan label "— belum ada foto"); tombol "Generate Video" disabled bila tidak ada pilihan / sedang membuat; `createVideoJob(sku)` → refresh daftar, mulai polling 1 detik.
- Daftar job (terbaru di atas): kartu dengan SKU + nama produk, badge status (`PROSES` → "Proses", `SELESAI` → "Selesai"), progress bar saat `PROSES` (persentase = `min(100, elapsed / VIDEO_SIM_DURATION_MS * 100)` dihitung di komponen dengan state `now` tiap 250ms), dan saat `SELESAI` kartu preview: foto produk (`/api/v1/products/<sku>/photo?v=...`) sebagai bagian atas kartu dengan overlay judul "Video Iklan AI — <nama>", teks brief di bawah, label kecil "Simulasi".
- Polling: `useEffect` interval 1000ms saat ada job `PROSES`, memanggil `fetchVideoJobs`; bersihkan saat unmount / tidak ada job `PROSES`. Banner error/sukses, state kosong "Belum ada video. Pilih produk berfoto lalu klik Generate Video.", tautan ke `/hitl` ("Atur brief di Approval Center").

- [ ] **Step 1:** Buat halaman Video.

### Task 7: Verifikasi + ledger

- [ ] **Step 1:** `cd frontend; npx vitest run` → semua test PASS (termasuk test Task 1).
- [ ] **Step 2:** `npx tsc --noEmit` → bersih; `npm run lint` → bersih.
- [ ] **Step 3:** `npm run build` → sukses (pastikan port 3000 tidak dipakai dev server saat build; hapus `.next` bila error `/_not-found`).
- [ ] **Step 4:** Grep sisa referensi lama / teks Inggris; cek semua teks UI Indonesia.
- [ ] **Step 5:** Update `.superpowers/sdd/2026-12-30-dashboard-pro-studio-iklan/progress.md` dengan ringkasan fitur baru, hasil verifikasi, dan status migrasi.
