# Desain: Integrasi AI Kenari di Seluruh Fitur

## Maksud dan alasan

LabaLoop sudah punya alur deterministik (kalkulator floor price, proposal bundling, HITL, halaman Produk, Studio Video AI simulasi, Web Internal). Backend Python/ADK/MCP belum terhubung. User meminta fitur AI **Kenari** dipanggil **langsung dari route server Next.js** (bukan dari `backend/` atau `mcp-server/`), dan memilih **Opsi A** untuk video: Studio Video AI merender video sungguhan lewat Kenari, dengan fallback ke pratinjau simulasi bila gagal atau saldo habis.

Akun Kenari user: paket **Indie** aktif (model chat/vision seperti `glm-5-3-flash` dan `deepseek-v4-1-flash-1214` tercakup paket) + **saldo** ±Rp50.000 untuk media. Media (video/gambar/TTS) selalu dibayar dari saldo: `seedance-2.0-mini` 480p 5 detik ≈ **Rp2.000/video**. User tidak akan menguji video dan meminta hemat token/saldo, jadi seluruh pengujian memakai mock tanpa memanggil endpoint media berbayar.

Catatan API Kenari yang mendasari desain (dari dokumentasi resmi):

- Chat: `POST /v1/chat/completions` (OpenAI-compatible), vision memakai part `{type:"image_url", image_url:{url:"data:<mime>;base64,..."}}` di `content`.
- Video: `POST /v1/videos/generations` → `{id, status:"rendering", model}`; biaya ditahan penuh saat job dibuat dan dikembalikan otomatis bila `failed`/`expired`. Poll `GET /v1/videos/{id}` → `rendering|done|failed|expired`; `429`/`503` saat poll = sementara. `GET /v1/videos/{id}/content` (header `Authorization: Bearer`) mengalirkan klip. `image_url` untuk frame awal wajib URL https; **`input_images`** (referensi produk) menerima **data URL** — jadi foto lokal dikirim lewat `input_images`.
- Error video: `402 insufficient_balance`, `503 upstream_error`/`all_providers_failed`, `400 reference_image_fetch_failed`/`bad_request` (tanpa biaya).

## Tujuan

- Helper server Kenari (`src/lib/server/kenari.ts`) tanpa dependency baru (native `fetch`), dengan fallback rantai model chat, timeout, dan pesan error yang aman.
- **Audit**: AI menulis `proposed_bundle` + `live_talking_points` (brief video iklan) untuk tiap SKU `MARGIN_TIDAK_SEHAT`; floor price tetap dari kalkulator; Jejak Agen AI menampilkan aktor `KENARI_MODEL` (model, durasi, `SUCCESS`/fallback).
- **Approval Center**: tombol "Tulis ulang dengan AI" menulis ulang bundle + brief proposal `PENDING_APPROVAL`.
- **Produk**: tombol "Analisis AI" pada produk berfoto → deskripsi, keunggulan, saran visual (hasil sementara, tidak disimpan).
- **Video**: render video AI nyata dari foto produk + brief; fallback otomatis ke simulasi bila gagal/saldo kurang; streaming hasil lewat endpoint ber-auth; label jelas "Video AI" vs "Simulasi"; polling adaptif.
- **Web Internal**: tombol "Tulis dengan AI" mengisi judul, lencana promo, dan deskripsi singkat; user tetap klik Simpan.
- Audit trail mencatat aksi AI (`AI_AGENT`) dan fallback (`SYSTEM`).

## Non-tujuan

- Tidak menyentuh `backend/`, `mcp-server/`, atau skema Python/ADK/MCP.
- Tidak menambah tabel atau kolom yang sudah ada direname/dihapus; tidak mengubah nama field/event/env lama.
- Tidak menambah dependency npm (tidak ada SDK Kenari, tidak ada library resize gambar).
- Tidak memakai TTS/gambar/musik Kenari; tidak ada auto-post media sosial; tidak ada generate video otomatis tanpa klik user.
- Tidak membuat worker/cron; polling status video terjadi saat klien memanggil `GET /api/v1/video/jobs`.
- Tidak membuat endpoint "info model"/mengubah `/api/health`; model ditampilkan di respons/trace tiap fitur.
- Tidak ada "fallback palsu" untuk Analisis Produk/Web Internal/regenerate HITL: bila AI gagal, kembalikan error dan jangan ubah data/form.
- Tidak mengubah endpoint/status Shopee, label "Live" Shopee, atau alur approval (`approve_hitl_proposal` RPC tidak diubah).

## Kendala

- Rahasia `KENARI_API_KEY` hanya di server; tidak boleh ada prefix `NEXT_PUBLIC_`.
- Tanpa migrasi/rename kolom lama. Satu migrasi baru `0003_kenari_ai.sql` boleh.
- `audit_logs.actor` dibatasi check `('AI_AGENT','HUMAN_OWNER','SYSTEM')` — AI memakai `AI_AGENT`, fallback tetap `SYSTEM`.
- `audit_logs.action` teks bebas; `video_jobs.status` check lama hanya `PROSES/SELESAI`.
- Floor price selalu angka kalkulator (`computeSafeFloorPrice`); AI tidak boleh mengubahnya. Semua prompt AI melarang menyebut harga di bawah floor price.
- Teks UI bahasa Indonesia; hindari framing yang salah — fitur video adalah **generate video iklan AI** (brief = arahan visual siap pakai).
- Foto produk maks 5MB JPG/PNG/WebP; SVG ditolak (aturan lama).
- Semua route memakai `requireAuth` + `withApi` + `readJsonBody`; data layer di `src/lib/server/data.ts`; error DB lewat `throwDbError`.
- Tidak ada commit sampai user meminta; branch `faiz/dev`.

## Pendekatan

1. **Next.js langsung ke Kenari (dipilih user)** — helper server-only di `frontend/src/lib/server/kenari.ts`, dipanggil dari `data.ts`/route. Tanpa layanan baru, tanpa deploy Python. Konsekuensi: route audit/regenerate/analisis bisa menunggu AI 3–20 detik; video create menunggu Kenari membuat job (bukan render).
2. Backend Python/ADK + MCP — arsitektur lama di SRS; ditolak user karena `backend/` belum terhubung dan menambah layanan.
3. SDK `openai` + SDK video Kenari — dependency baru; ditolak, cukup native `fetch`.

Untuk video dipilih **Opsi A** (render nyata + fallback simulasi) dibanding Opsi B (simulasi + TTS/gambar, hemat saldo). Fallback simulasi memakai tabel `video_jobs` yang sama: job simulasi = `provider_model` null. Alur pembuatan:

1. Preflight migrasi: `select provider_model limit 1` pada `video_jobs` (murah) untuk tahu apakah kolom `0003` sudah ada.
2. Insert baris placeholder `video_jobs` (`status='PROSES'`, `brief`, kolom lama saja) — bentuk job simulasi. Jika insert gagal, tidak ada panggilan Kenari (tidak ada biaya).
3. Bila migrasi belum ada → jangan panggil Kenari; return job simulasi dengan `error` di objek respons saja (kolom `error` belum ada; halaman daftar video memang menampilkan error migrasi sampai `0003` dijalankan).
4. Bila Kenari tidak dikonfigurasi → update `error` = "Kenari AI belum dikonfigurasi. Video ditampilkan sebagai simulasi." (migrasi sudah ada); return job simulasi.
5. Bila AI aktif → panggil `POST /v1/videos/generations` dengan `input_images:[dataUrl]`. Sukses → update baris dengan `provider_model`, `provider_job_id`. Gagal → update `error` berisi alasan singkat **dan `created_at = now()`** agar simulasi fallback tetap berjalan ±4 detik sejak kegagalan (bukan langsung selesai karena 20 detik menunggu Kenari); baris tetap job simulasi. Tidak ada retry otomatis saat create (mencegah biaya ganda).

## Konfigurasi & modul AI

### Env (`frontend/.env`, `frontend/.env.example`)

| Variabel | Default kode | Keterangan |
|---|---|---|
| `KENARI_API_KEY` | — | Wajib untuk fitur AI. Kosong → AI nonaktif (audit/video fallback deterministik; aksi AI lain 503 berpesan jelas). |
| `KENARI_API_BASE` | `https://kenari.id/v1` | Base URL OpenAI-compatible. |
| `KENARI_MODEL` | `glm-5-3-flash` | Model chat + vision utama. |
| `KENARI_MODEL_FALLBACK` | `deepseek-v4-1-flash-1214,hy4-1-flash` | Daftar dipisah koma; dicoba berurutan setelah model utama. |
| `KENARI_VIDEO_MODEL` | `seedance-2.0-mini` | Model video (dibayar saldo). |

- `.env` saat ini berisi `KENARI_MODEL=glm-4-7-flash:free` dan `KENARI_MODEL_FALLBACK=glm-4-6v-flash:free` (sering 503) → ubah ke nilai default di atas (key tidak diubah). `KENARI_VIDEO_MODEL` tidak wajib diisi karena ada default.
- `.env.example`: pindahkan `KENARI_API_KEY=` ke blok Kenari berkomentar (placeholder kosong; key asli tidak pernah masuk file ini), dokumentasikan biaya video.
- Semua model chat default ada di paket Indie (biaya marjinal Rp0 selama kuota paket). `glm-5-3-flash` mendukung input gambar; `KENARI_MODEL` harus model vision agar Analisis Produk jalan.
- Rantai model di-dedupe, trim, buang kosong; dibaca per panggilan (mudah diuji dengan `vi.stubEnv`), bukan cache modul.

### `src/lib/ai/prompts.ts` (murni, tanpa fetch)

- `CHAT_JSON_SYSTEM` (bahasa Indonesia, "balas HANYA JSON valid tanpa markdown").
- Builder pesan: `buildAuditMessages(items)`, `buildRegenerateMessages(input)`, `buildProductAnalysisMessages(input, imageDataUrl)`, `buildInternalWebMessages(product)`.
- Parser + validasi (trim, batas panjang, buang item tidak valid; mengembalikan `null` bila tidak layak):
  - `extractJsonObject(raw: string): unknown | null` — coba `JSON.parse`, lepas code fence ```` ```json ````, ambil objek JSON pertama..terakhir yang seimbang; tolak array/teks.
  - `parseAuditAiProposals(raw: string, skus: string[]): Record<string, { bundle: string; brief: string }>` — ambil `proposals[]`; hanya SKU yang diminta; `bundle` 1..600 char, `brief` 1..800 char (kelebihan dipotong); entri kosong/duplikat dilewati.
  - `parseRegenerateAiCopy(raw: string): { bundle: string; brief: string } | null` — kedua field wajib non-kosong (batas sama).
  - `parseProductAnalysis(raw: string): { description: string; highlights: string[]; visual_tips: string[] } | null` — `description` 1..600; `highlights` array string non-kosong (≤120 char/item, maks 5, minimal 1); `visual_tips` (≤160 char/item, maks 4, minimal 1).
  - `parseInternalWebCopy(raw: string): { display_title: string; promo_badge: string; short_description: string } | null` — `display_title` 1..180; `promo_badge` string boleh kosong (≤50); `short_description` 1..500.
- Aturan isi prompt: floor price fixed dari kalkulator, jangan menyebut harga di bawah floor, jangan mengarang klaim/sertifikasi, bahasa Indonesia, tanpa kata "naskah". Brief video = arahan visual siap pakai (adegan, gaya, gerakan kamera, ajakan belanja) untuk model video.

### `src/lib/ai/video.ts` (murni, tanpa fetch)

- `VIDEO_AI_MODEL_DEFAULT = "seedance-2.0-mini"`, `VIDEO_AI_DURATION_S = 5`, `VIDEO_AI_RESOLUTION = "480p"`, `VIDEO_AI_ASPECT_RATIO = "16:9"`, `VIDEO_AI_EST_COST_IDR = 2000`.
- `buildVideoPrompt(brief, sku, name, floorPrice)` — `brief.trim()`; bila kosong pakai kalimat fallback (`fallbackVideoBrief`); potong maks 1500 char. Nilai ini yang dikirim sebagai `prompt` (tidak perlu kolom DB baru: `brief` sudah menyimpan prompt yang sama).
- `videoFailureMessage(status, failureReason, failureCode)` — `failureReason` dari Kenari (sudah bahasa Indonesia) diutamakan (trim, maks 300); bila kosong petakan `failure_code`: `content_policy` → "Prompt atau gambar ditolak kebijakan konten penyedia.", `no_capacity` → "Kapasitas penyedia video sedang penuh; coba lagi.", `timeout` → "Render video AI melebihi batas waktu.", `unsupported_input` → "Input video tidak didukung penyedia.", `expired` → "Render video AI kedaluwarsa (biaya dikembalikan).", default → "Render video AI gagal."
- `videoFallbackReason({ code, status })` → kalimat Indonesia singkat untuk kolom `error` saat create gagal: `insufficient_balance` → "Saldo Kenari tidak cukup untuk render video AI."; `all_providers_failed`/`upstream_error`/status 503 → "Layanan video AI sedang tidak tersedia."; `reference_image_fetch_failed` → "Foto produk tidak dapat dibaca penyedia video."; status 400 → "Permintaan video AI ditolak penyedia."; status 429 → "Batas permintaan penyedia video tercapai; coba lagi sebentar."; `not_configured` → "Kenari AI belum dikonfigurasi."; default → "Layanan video AI gagal dihubungi."
- `resolveVideoStatus` lama di `src/lib/video/simulation.ts` tidak diubah; hanya dipakai untuk job simulasi (`provider_model` null).

### `src/lib/server/kenari.ts` (server-only)

```ts
export type KenariChatContent =
  | string
  | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
export interface KenariChatMessage { role: "system" | "user"; content: KenariChatContent; }
export type KenariChatResult =
  | { ok: true; text: string; model: string; duration_ms: number }
  | { ok: false; error: string; duration_ms: number };
export type KenariVideoCreateResult =
  | { ok: true; id: string; model: string }
  | { ok: false; status?: number; code?: string; error: string };
export type KenariVideoPollResult =
  | { kind: "status"; status: "rendering" | "done" | "failed" | "expired"; failureReason?: string; failureCode?: string }
  | { kind: "transient"; error: string } // 429, 5xx, timeout, jaringan
  | { kind: "fatal"; status?: number; code?: string; error: string }; // 4xx lain (400/401/403/404)
```

- `isKenariConfigured()`, `getKenariVideoModel()`, `getKenariChatModels()`.
- `kenariChat({ messages, maxTokens, temperature, timeoutMs = 20000 }): Promise<KenariChatResult>`
  - Tidak dikonfigurasi → `{ ok:false, error:"not_configured" }` tanpa `fetch`.
  - Coba model berurutan (utama + fallback); tiap attempt timeout `min(12000, sisa waktu)`; berhenti bila sisa < 2 detik. Berhenti lebih awal pada 401/402/403 (tidak ada gunanya coba model lain). Gagal 400/404/429/5xx/timeout/jaringan/konten kosong → coba model berikutnya.
  - Respons dibaca `choices[0].message.content` (string; bila array gabung part `text`); `model` dari respons atau model yang dipakai. Error disimpan sebagai kode/ringkas aman (tanpa body mentah/header): `"not_configured"`, `"timeout"`, `"http_503"`, `"network"`, `"empty"`.
- `kenariCreateVideo({ prompt, imageDataUrl }): Promise<KenariVideoCreateResult>`
  - Body: `{ model: getKenariVideoModel(), prompt, duration: 5, resolution: "480p", aspect_ratio: "16:9", input_images: [imageDataUrl] }` — **tanpa** `image_url` (docs: itu wajib URL https). Timeout 20 detik, satu attempt (tidak retry model untuk video; hindari biaya ganda).
  - Sukses (`id` string) → `{ ok:true, id, model }`. Gagal → klasifikasi `status` + `error.code` dari body `{error:{code}}`; `error` string ringkas tanpa body mentah.
- `kenariGetVideo(providerJobId): Promise<KenariVideoPollResult>` — timeout 8 detik; `429`/`503`/5xx/timeout/jaringan → `transient`; `400/401/403/404` → `fatal`; sukses petakan `status` + `failure_reason`/`failure_code`.
- `kenariFetchVideoContent(providerJobId, range?: string | null): Promise<Response | null>` — panggil `GET /v1/videos/{id}/content` dengan Bearer + `Range` bila ada; kembalikan `null` bila tidak dikonfigurasi/jaringan/!ok. Timeout 120 detik.
- Semua header `Authorization: Bearer KEY`; tidak ada kebocoran key ke log/pesan error.

## Data (migrasi `frontend/supabase/migrations/0003_kenari_ai.sql`)

```sql
-- LabaLoop: integrasi AI Kenari (job video AI nyata + status GAGAL)
-- Jalankan setelah 0001_init.sql dan 0002_products_videos.sql.

alter table public.video_jobs
  add column if not exists provider_model text,
  add column if not exists provider_job_id text,
  add column if not exists error text;

alter table public.video_jobs drop constraint if exists video_jobs_status_check;
alter table public.video_jobs
  add constraint video_jobs_status_check
  check (status in ('PROSES', 'SELESAI', 'GAGAL'));
```

- Tidak ada tabel baru; RLS `own_all_video_jobs` tetap. Kolom `prompt` tidak ditambahkan karena `brief` sudah menyimpan prompt yang dikirim.
- Baris lama (`provider_model` null) otomatis dianggap job simulasi.
- User menjalankan `0003` manual di Supabase SQL Editor (sama seperti `0002`); hingga dijalankan, `throwDbError` memetakan error kolom hilang (`42703`, `PGRST204`) dan tabel hilang ke pesan yang menyebut ketiga file migrasi.

## Per fitur

### 1. Audit (`runAuditFromRows`)

- Tetap hitung `buildFallbackProposals` (floor price + teks fallback) untuk semua SKU tidak sehat.
- Bila Kenari aktif: **satu** panggilan `kenariChat` untuk semua SKU (hemat token), `maxTokens: 1200`, `temperature: 0.4`. Prompt berisi data per SKU: `sku`, nama, harga jual, floor lama, floor baru, HPP efektif, cash leak, qty, dan kandidat companion stok ≥20 (nama/SKU/harga). Output `{"proposals":[{sku,bundle,brief}]}`.
- Pakai `parseAuditAiProposals`. Per SKU:
  - Valid → `proposed_bundle`/`live_talking_points` dari AI; `proposed_floor_price` tetap hasil kalkulator. Insert `audit_logs`: `actor: "AI_AGENT"`, `action: "AI_PROPOSAL_CREATED"`, `details: { sku, batch_id, proposed_floor_price, model, duration_ms }`. Trace step: `actor: "KENARI_MODEL"`, `action: "AI_PROPOSAL_CREATED"`, `status: "SUCCESS"`, `args: { sku, proposal_id, proposed_floor_price, model, duration_ms }`, `detail` menyebut model + durasi + menunggu persetujuan manusia.
  - Tidak valid / AI gagal / tidak dikonfigurasi → teks fallback seperti sekarang; log `SYSTEM`/`FALLBACK_PROPOSAL_CREATED`; trace `SYSTEM_FALLBACK`/`FALLBACK_PROPOSAL_CREATED`/`PENDING_APPROVAL` seperti sekarang. Bila AI dicoba tapi gagal/tidak lengkap, `detail` menyebut alasan singkat (`result.error` atau "AI tidak memberi usulan valid untuk SKU ini").
- Audit tidak pernah gagal karena AI. Batas waktu total AI 20 detik.
- `AgentTracePanel`: `actorIcon` mengenali `KENARI_MODEL` (dan `AI_AGENT`) → ikon `Bot`.

### 2. Approval Center — Tulis ulang dengan AI

- Endpoint baru `POST /api/v1/hitl/[id]/regenerate`:
  - Validasi id integer; ambil proposal milik user. Tidak ada → 404; status bukan `PENDING_APPROVAL` → 409 "Hanya proposal berstatus PENDING_APPROVAL yang dapat ditulis ulang dengan AI."
  - Data produk (nama, harga jual, HPP) diambil dari `products` (bila produk sudah tidak ada, pakai SKU + angka proposal).
  - Prompt memuat juga **teks lama** (`proposed_bundle`, `live_talking_points` saat ini sebagai referensi yang boleh ditulis ulang bebas) dan **kandidat companion** nyata: produk milik user dengan `stock >= MIN_COMPANION_STOCK` selain SKU ini, diurutkan margin tertinggi, maksimal 5 (pola `chooseCompanion` di `proposals.ts`), agar AI tidak mengarang SKU. Prompt: tulis ulang `bundle` + `brief` untuk SKU ini; floor price baru (`proposed_floor_price`) fixed dari kalkulator, jangan disebut lebih rendah; `maxTokens: 900`. Output `{"bundle","brief"}` divalidasi `parseRegenerateAiCopy`.
  - AI gagal/tidak valid → 503 "Gagal menulis ulang proposal dengan AI. Coba lagi beberapa saat."; **tidak mengubah data**.
  - Sukses → update `recalibration_proposals` set `proposed_bundle`, `live_talking_points` untuk `id`, `user_id`, `status='PENDING_APPROVAL'`; insert `audit_logs` `actor: "AI_AGENT"`, `action: "AI_PROPOSAL_REGENERATED"`, `details: { sku, batch_id, model, duration_ms }`; return `{ model, duration_ms, proposal }` (proposal terhidrasi lewat `hydrateProposals`).
- UI `HitlPage` + `HitlProposalCard`: prop baru `onRegenerate(id)`. Tombol **"Tulis ulang dengan AI"** (ikon `Sparkles`) muncul di mode lihat saat `PENDING_APPROVAL`, di samping Edit & Approve/Reject; disabled saat `busy`. `handleRegenerate` memakai `busyId`, sukses → banner "Proposal #id ditulis ulang dengan AI (model).", lalu `loadProposals(false)`. Gagal → banner error. Tombol tidak muncul di mode edit/reject dan tidak mengubah `proposed_floor_price`.
- `LogsPage`: `LogDetails` menangani `AI_PROPOSAL_CREATED` dan `AI_PROPOSAL_REGENERATED` (SKU, floor price, model; regenerate berlabel "ditulis ulang dengan AI"). Filter aktor sudah memuat `AI_AGENT`.

### 3. Produk — Analisis AI

- Endpoint baru `POST /api/v1/products/[sku]/analyze`:
  - Produk tidak ada → 404; belum ada foto → 422 "Unggah foto produk terlebih dahulu."
  - Data URL dari `product_photos` (`data:<mime>;base64,<data_base64>`); pesan user berisi part `text` (nama, SKU, harga, floor) + part `image_url`. `maxTokens: 700`, `temperature: 0.4`.
  - Output `{"description","highlights":[],"visual_tips":[]}` divalidasi `parseProductAnalysis`.
  - AI gagal/tidak valid → 503 "Analisis AI gagal. Coba lagi beberapa saat."; sukses → `200 { sku, model, description, highlights, visual_tips }` (tidak disimpan ke DB).
- UI `products/page.tsx`:
  - Kolom Aksi: tombol unggah yang ada + tombol **"Analisis AI"** (ikon `Sparkles`, `Loader2` saat jalan). Disabled bila produk belum berfoto (`title="Unggah foto terlebih dahulu"`) atau saat analisis lain berjalan.
  - Hasil tampil di panel di atas tabel: judul "Analisis AI — {sku}", label kecil model, deskripsi, daftar "Keunggulan", daftar "Saran Visual", tombol tutup. Catatan "Saran AI tidak mengubah data produk." Error lewat banner error yang ada.

### 4. Video — Opsi A (render nyata + fallback simulasi)

- Tipe `VideoJob` (`lib/api.ts`): `status: "PROSES" | "SELESAI" | "GAGAL"`, tambah `is_simulation: boolean`, `provider_model: string | null`, `error: string | null`.
- `createVideoJob` (`data.ts`):
  - Validasi SKU/produk/foto & brief seperti sekarang (proposal terbaru → fallback `fallbackVideoBrief`).
  - Preflight migrasi (`select provider_model` limit 1 → boolean `schemaReady`; error 42703/PGRST204 berarti belum siap), lalu insert placeholder (`user_id, sku, status:'PROSES', brief`) tanpa kolom 0003; bila insert gagal → 503 (tanpa panggilan Kenari).
  - Schema belum siap → return job simulasi (`is_simulation: true`) dengan `error` di respons saja = "Migrasi 0003_kenari_ai.sql belum dijalankan; video ditampilkan sebagai simulasi." (tidak ada update kolom baru, tidak panggil Kenari).
  - Kenari tidak dikonfigurasi → update `error` = "Kenari AI belum dikonfigurasi. Video ditampilkan sebagai simulasi."; return job simulasi.
  - Ambil foto (`mime_type`, `data_base64`) → `imageDataUrl`; `prompt = buildVideoPrompt(brief, sku, name, floor_price)`; `kenariCreateVideo({ prompt, imageDataUrl })` (timeout 20 dtk).
  - Sukses → update baris `provider_model`, `provider_job_id`; return job AI (`is_simulation: false`, status `PROSES`).
  - Gagal → update baris `error = videoFallbackReason(...) + " Video ditampilkan sebagai simulasi."` (maks 300 char) dan `created_at = now()`; return job simulasi (`is_simulation: true`, `error` terisi, `created_at` baru). Job simulasi selesai otomatis ±4 detik lewat `resolveVideoStatus` yang ada.
- `listVideoJobs` (`data.ts`):
  - Select kolom baru (`provider_model, provider_job_id, error`); petakan `is_simulation = !(provider_model && provider_job_id)`.
  - Job simulasi `PROSES` → `resolveVideoStatus` seperti sekarang (auto `SELESAI` setelah 4 dtk).
  - Job AI `PROSES` → poll `kenariGetVideo(provider_job_id)` untuk tiap job (paralel, error per job tidak menggagalkan daftar):
    - `done` → update `status='SELESAI'`, `completed_at=now`, `error=null`.
    - `failed`/`expired` → update `status='GAGAL'`, `completed_at=now`, `error=videoFailureMessage(...)`.
    - `rendering` atau `transient` → biarkan `PROSES`.
    - `fatal` → update `status='GAGAL'`, `completed_at=now`, `error` dari status/kode (mis. 404 → "Job video tidak ditemukan di penyedia AI.").
  - Respons memuat `provider_model` dan `error`; `provider_job_id` tidak diekspos ke klien.
- Endpoint streaming baru `GET /api/v1/video/jobs/[id]/content`:
  - Auth; ambil job milik user; bukan job AI / belum `SELESAI` / tidak ada `provider_job_id` → 404 ("Video belum tersedia." untuk PROSES, "Video simulasi tidak memiliki berkas video." untuk simulasi, "Video gagal dirender." untuk GAGAL).
  - Teruskan header `Range` ke `kenariFetchVideoContent`; upstream gagal → 502 "Gagal memuat video dari penyedia AI."
  - Balas `new Response(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers })` dengan `Content-Type` upstream (fallback `video/mp4`), `Content-Length`, `Content-Range`, `Accept-Ranges`, `Cache-Control: private, max-age=300`, `X-Content-Type-Options: nosniff`.
- UI `video/page.tsx`:
  - Header tetap "Studio Video AI"; hapus badge global "Simulasi"; subjudul menjelaskan render AI Kenari (berbayar dari saldo, estimasi ±Rp2.000 untuk video 5 detik) dan fallback simulasi bila gagal/saldo kurang.
  - Tombol Generate & "Coba Lagi" memanggil `window.confirm` berisi estimasi biaya (`VIDEO_AI_EST_COST_IDR`); batal → tidak memanggil API. State `creatingSku` (bukan boolean) agar spinner tepat di tombol yang diklik.
  - Setelah create: job AI → banner sukses "Video AI untuk {sku} sedang dirender."; simulasi dengan `error` → banner error berisi `job.error` apa adanya (mis. "Saldo Kenari tidak cukup untuk render video AI. Video ditampilkan sebagai simulasi."); simulasi tanpa `error` → banner sukses "Video simulasi untuk {sku} sedang diproses." Kartu job tetap muncul.
  - Polling adaptif: ada job simulasi `PROSES` → 1 detik; hanya job AI `PROSES` → 5 detik; berhenti saat tidak ada `PROSES`.
  - Kartu:
    - AI `PROSES`: badge "Proses", spinner + teks "Sedang dirender oleh AI (biasanya 1–3 menit)…" tanpa progress bar palsu.
    - AI `SELESAI`: `<video controls playsInline preload="metadata" poster={foto} className="aspect-video w-full bg-slate-950 object-contain">` dengan `src=/api/v1/video/jobs/{id}/content`, badge "Video AI" + nama model, lalu brief.
    - AI `GAGAL`: panel rose berisi `error` + tombol "Coba Lagi" (memanggil ulang `generateFor(job.sku)` dengan konfirmasi biaya).
    - Simulasi `PROSES`/`SELESAI`: tampilan & progress bar lama, badge "Simulasi"; bila `error` terisi, tampilkan catatan kecil alasan fallback.
  - Jika tidak ada job `PROSES`, tombol Muat ulang tetap ada.
- Risiko yang dicatat: dukungan `input_images` data URL untuk `seedance-2.0-mini` belum diuji render nyata (user tidak menguji video); bila ditolak, Kenari mengembalikan 400 `bad_request`/`reference_image_fetch_failed` tanpa biaya dan UI otomatis menampilkan simulasi. Foto mendekati 5MB (~6,7MB base64) juga bisa ditolak penyedia; pesan fallback/error akan muncul.

### 5. Web Internal — Tulis dengan AI

- Endpoint baru `POST /api/v1/internal-web/items/[sku]/generate`:
  - Produk tidak ada → 404. Pakai nama, harga jual, floor price, stok. `maxTokens: 500`, `temperature: 0.5`. Output `{"display_title","promo_badge","short_description"}` divalidasi `parseInternalWebCopy`.
  - AI gagal/tidak valid → 503 "Gagal menulis dengan AI. Coba lagi beberapa saat."; sukses → `200 { sku, model, display_title, promo_badge, short_description }` (tidak mengubah DB).
- UI `InternalWebItemCard`:
  - Tombol **"Tulis dengan AI"** (ikon `Sparkles`, `Loader2` saat jalan) di area form; disabled saat generating/saving.
  - Sukses → isi `displayTitle`, `promoBadge`, `shortDescription` di form (harga, status tayang, dan `is_published` tidak disentuh) + catatan kecil "Teks diisi AI ({model}). Periksa lalu klik Simpan Perubahan."; user tetap klik **Simpan Perubahan**. Error → `onError(...)` (banner yang ada).

### 6. Jejak & log

- Jejak Agen AI audit: aktor `KENARI_MODEL` untuk proposal AI (ikon `Bot`), fallback `SYSTEM_FALLBACK` seperti sekarang; `args` memuat model & durasi.
- Audit Trail: aksi baru `AI_PROPOSAL_CREATED` & `AI_PROPOSAL_REGENERATED` dengan aktor `AI_AGENT`; `LogDetails` menampilkan ringkasannya; action lain tetap jatuh ke JSON mentah.

## API & tipe klien (`src/lib/api.ts`)

| Metode & path | Body | Respons |
|---|---|---|
| `POST /api/v1/hitl/[id]/regenerate` | — | `{ model, duration_ms, proposal: HitlProposal }` |
| `POST /api/v1/products/[sku]/analyze` | — | `{ sku, model, description, highlights: string[], visual_tips: string[] }` |
| `POST /api/v1/internal-web/items/[sku]/generate` | — | `{ sku, model, display_title, promo_badge, short_description }` |
| `GET /api/v1/video/jobs/[id]/content` | — | streaming video (200/206) |
| `GET /api/v1/video/jobs` (diubah) | — | `VideoJob[]` dengan `status` + `GAGAL`, `is_simulation`, `provider_model`, `error` |
| `POST /api/v1/video/jobs` (diubah) | `{ sku }` | `VideoJob` |

Fungsi klien baru: `regenerateHitlProposal(id)`, `analyzeProduct(sku)`, `generateInternalWebCopy(sku)`; `VideoJob` diperluas. Semua POST memakai `retries: 0` (tidak auto-retry, hindari biaya/aksi ganda). SKU di path di-`encodeURIComponent` dan di-decode di route seperti pola yang ada.

## Kesalahan & fallback

- Kenari tidak dikonfigurasi: audit → fallback deterministik; video → job simulasi dengan catatan "Kenari AI belum dikonfigurasi. Video ditampilkan sebagai simulasi." (bila migrasi `0003` sudah ada); regenerate/analisis/web → 503 "Kenari AI belum dikonfigurasi. Isi KENARI_API_KEY di frontend/.env.".
- Timeout/jaringan/5xx/429 chat: coba model berikutnya sampai batas 20 dtk; gagal semua → fallback/503 sesuai fitur.
- Video create gagal (402/400/503/jaringan): job simulasi + `error` terisi; tidak ada biaya pada kegagalan (kecuali skenario sangat langka update DB gagal setelah Kenari sukses — dicatat lewat log server; preflight migrasi mencegah penyebab utamanya).
- Video render `failed`/`expired`: status `GAGAL`, `error` dari `failure_reason`, biaya dikembalikan otomatis oleh Kenari.
- Poll `429`/`503`/timeout: tetap `PROSES`, dicoba lagi pada polling berikutnya.
- Migrasi `0003` belum jalan: `throwDbError` (tambah kode `42703`, `PGRST204`) memberi pesan menyebut `0001_init.sql`, `0002_products_videos.sql`, dan `0003_kenari_ai.sql`; halaman Video sengaja menampilkan error migrasi ini sampai `0003` dijalankan. `POST /api/v1/video/jobs` tetap membuat job simulasi (kolom lama) tanpa memanggil Kenari dan tanpa update kolom `error`; respons membawa catatan migrasi.
- Foto >5MB/format salah tetap ditolak 422 oleh aturan lama.

## Biaya, keamanan & privasi

- Chat/vision memakai model paket Indie (tanpa potongan saldo selama kuota paket); `max_tokens` dibatasi dan audit = 1 panggilan per run. Video selalu dikonfirmasi biaya sebelum kirim; tidak ada retry otomatis.
- Pengujian otomatis tidak pernah memanggil jaringan: `fetch` di-mock (`vi.stubGlobal`), env di-stub; endpoint video berbayar tidak pernah dipanggil.
- Foto produk dan data harga dikirim ke Kenari saat fitur AI dipakai (dokumentasikan di `SETUP.md`).
- Proxy konten video hanya melayani job milik user yang login; `provider_job_id` tidak pernah dikirim ke klien dan tidak diterima dari klien.
- Output AI ditampilkan lewat React text (auto-escape), dipotong sesuai batas, tidak disisipkan sebagai HTML.
- `KENARI_API_KEY` tidak pernah muncul di pesan error, log, respons, atau bundle klien.

## Pengujian & verifikasi

Unit test baru (vitest, tanpa jaringan):

- `src/lib/ai/__tests__/prompts.test.ts`: `extractJsonObject` (JSON polos, code fence, teks pembungkus, terpotong → null); `parseAuditAiProposals` (SKU valid/tidak dikenal/duplikat, field kosong, potong batas panjang); `parseRegenerateAiCopy`; `parseProductAnalysis` (batas daftar & item, field hilang → null); `parseInternalWebCopy` (badge kosong boleh, judul/deskripsi kosong → null, clamp batas); isi prompt memuat floor price & instruksi JSON.
- `src/lib/ai/__tests__/video.test.ts`: konstanta biaya 2000 & model default; `buildVideoPrompt` (brief kosong → fallback, potong 1500); `videoFailureMessage` (failure_reason diutamakan, pemetaan failure_code, expired); `videoFallbackReason` (insufficient_balance, 503, 400, 429, default).
- `src/lib/server/__tests__/kenari.test.ts` (mock `fetch`, `vi.stubEnv`): chat model utama 503 → fallback sukses (model & header `Bearer` benar); 401 berhenti tanpa fallback; semua gagal → `{ok:false}`; tidak dikonfigurasi → tanpa fetch; pesan vision (part `image_url` data URL) diteruskan; create video mengirim `model`, `prompt`, `duration:5`, `resolution:"480p"`, `aspect_ratio:"16:9"`, `input_images:[dataUrl]`, **tanpa** `image_url`; create 402 → `code:"insufficient_balance"`; poll `rendering`/`done`/`failed`+`failure_reason`/503 transient/404 fatal; `kenariFetchVideoContent` mengirim Bearer + `Range` dan mengembalikan Response.

Verifikasi: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, `npm run build` di `frontend/`. Tidak menyalakan dev server sendiri (user memakai port 3000); tidak memanggil Kenari sungguhan saat verifikasi.

## Dokumentasi & operasional

- `frontend/.env.example`: blok Kenari berkomentar + placeholder `KENARI_API_KEY=`.
- `frontend/SETUP.md`: tambahkan `0002_products_videos.sql` dan `0003_kenari_ai.sql` ke langkah migrasi, variabel env Kenari, perilaku fallback, estimasi biaya video dari saldo, dan catatan data dikirim ke Kenari.
- `http.ts`: pesan migrasi menyebut ketiga file; kode `42703`/`PGRST204` ikut dipetakan.
- Ringkasan pekerjaan dicatat di ledger `.superpowers/sdd/2026-12-30-kenari-ai-integration/progress.md` saat implementasi.

## Panggilan yang diambil asisten (untuk dicek user)

1. Video memakai `input_images` data URL (bukan `image_url`) karena `image_url` wajib URL https publik; `aspect_ratio: "16:9"`, 5 detik, 480p, `seedance-2.0-mini`.
2. Hapus kolom rencana `prompt` di `video_jobs` — `brief` sudah menyimpan prompt yang dikirim.
3. Tidak ada env terpisah untuk vision; `KENARI_MODEL` + `KENARI_MODEL_FALLBACK` dipakai untuk chat dan vision.
4. Tidak ada fallback palsu untuk Analisis Produk, Tulis dengan AI Web Internal, dan Tulis ulang HITL — gagal = 503 dan data tidak berubah.
5. Kolom `error` pada job simulasi menyimpan alasan fallback; kartu simulasi menampilkan catatan kecil.
6. Job video AI yang `GAGAL` tidak otomatis membuat job simulasi baru; user menekan "Coba Lagi" (dengan konfirmasi biaya).
7. `KENARI_VIDEO_MODEL` default di kode; tidak wajib di `.env`.
8. Prompt "Tulis ulang dengan AI" menyertakan teks lama + maksimal 5 kandidat companion nyata (stok ≥20, margin tertinggi).
9. Saat create video fallback setelah panggilan Kenari gagal, `created_at` di-reset ke waktu fallback agar simulasi tetap berjalan ±4 detik.
10. Bila `KENARI_API_KEY` kosong, job simulasi diberi catatan di kolom `error` (migrasi `0003` sudah ada); tombol Generate tetap meminta konfirmasi biaya dengan teks bahwa kegagalan/tanpa AI memakai simulasi tanpa biaya.
11. Sebelum migrasi `0003` dijalankan, halaman Video menampilkan error migrasi; `POST /video/jobs` tidak memanggil Kenari dan membuat job simulasi kolom lama dengan catatan di respons saja.
