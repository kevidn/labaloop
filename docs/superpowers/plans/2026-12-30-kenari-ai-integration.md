# Integrasi AI Kenari Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (inline, user memilih eksekusi inline). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menghubungkan AI Kenari langsung dari route server Next.js ke Audit, Approval Center, Produk, Studio Video AI (render nyata + fallback simulasi), dan Web Internal, dengan fallback deterministik di audit/video dan tanpa memanggil layanan berbayar saat pengujian.

**Architecture:** Helper server `src/lib/server/kenari.ts` (native `fetch`) + modul murni `src/lib/ai/` (prompt, parser, konstanta video) dipanggil dari `src/lib/server/data.ts` dan route API baru. Migrasi `0003_kenari_ai.sql` hanya menambah kolom job video + izin status `GAGAL`. UI menambah tombol AI di kartu yang sudah ada dan mengganti alur video simulasi menjadi AI + fallback.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Supabase (PostgREST + RLS), Tailwind CSS, Vitest 3, Kenari OpenAI-compatible REST (chat/vision/video).

**Spec:** `docs/superpowers/specs/2026-12-30-kenari-ai-integration-design.md`

## Global Constraints

- Tidak ada commit/push sampai user meminta; branch `faiz/dev`. Akhir tiap task: update ledger, bukan commit.
- Tidak ada dependency npm baru; pakai `fetch` bawaan.
- Semua teks UI bahasa Indonesia; kata "naskah" 0 kemunculan di `frontend/src` (termasuk prompt).
- Tidak ada rename/hapus kolom/tabel/field/env lama (`live_talking_points`, `live_webhook_status`, `LIVE_TEAM_WEBHOOK_URL`, event `LABALOOP_LIVE_GUARDRAIL`, dll.). Satu-satunya perubahan skema: migrasi baru `0003_kenari_ai.sql`.
- Floor price selalu dari kalkulator (`computeSafeFloorPrice`); AI tidak boleh mengubah floor; semua prompt melarang harga di bawah floor.
- `KENARI_API_KEY` hanya server; tidak pernah muncul di error/log/respons/bundle klien. Jangan cetak isi `frontend/.env` ke output.
- Tes tidak boleh memanggil jaringan/Kenari; mock `fetch` dan env. Jangan pernah memanggil endpoint media berbayar.
- Jangan menyalakan dev server (user memakai port 3000).
- Batas foto tetap: JPG/PNG/WebP, maks 5MB, SVG ditolak.
- Label/mode "Live" Shopee tidak disentuh.
- Setelah tiap task: jalankan tes terkait (atau `npx tsc --noEmit` untuk perubahan UI/data), lalu catat di `.superpowers/sdd/2026-12-30-kenari-ai-integration/progress.md`.

## Review Focus

- Respons AI dibungkus code fence/teks/terpotong → parser menolak dengan aman; audit/video fallback, fitur on-demand 503 tanpa mengubah data (test Task 2 & 3).
- Respons AI memuat SKU asing/duplikat/field kosong → SKU asing diabaikan, duplikat diambil yang valid pertama, panjang dipotong (test Task 2).
- Kenari membalas 401/402/403 → rantai fallback model berhenti di percobaan pertama (tidak membanjiri provider); create video tidak pernah retry otomatis (test Task 4).
- Create video tidak boleh mengirim `image_url` (wajib URL https) — wajib `input_images` data URL (test Task 4).
- Pesan error Kenari tidak memuat API key/body mentah; kolom/tabel `0003` belum ada → pesan migrasi menyebut `0003_kenari_ai.sql` dan preflight mencegah panggilan Kenari (test Task 1).

---

### Task 1: Migrasi 0003, pemetaan error skema, env Kenari

**Files:**
- Create: `frontend/supabase/migrations/0003_kenari_ai.sql`
- Modify: `frontend/src/lib/server/http.ts`
- Test: `frontend/src/lib/server/__tests__/http.test.ts`
- Modify: `frontend/.env.example`
- Modify: `frontend/.env` (hanya nilai `KENARI_MODEL`, `KENARI_MODEL_FALLBACK`; key jangan ditampilkan)

**Interfaces:**
- Produces: `isMissingSchemaError(error: { code?: string; message?: string } | null | undefined): boolean` diekspor dari `http.ts`; dipakai `throwDbError` dan preflight migrasi Task 9.
- `throwDbError` pesan tabel belum tersedia menyebut `0001_init.sql`, `0002_products_videos.sql`, `0003_kenari_ai.sql`.

- [ ] **Step 1: Tulis tes gagal** `frontend/src/lib/server/__tests__/http.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { HttpError, isMissingSchemaError, throwDbError } from "../http";

describe("schema error mapping", () => {
  it("mengenali kolom/tabel belum dimigrasi", () => {
    expect(isMissingSchemaError({ code: "42703" })).toBe(true);
    expect(isMissingSchemaError({ code: "PGRST204" })).toBe(true);
    expect(isMissingSchemaError({ code: "42P01" })).toBe(true);
    expect(isMissingSchemaError({ code: "PGRST205" })).toBe(true);
    expect(isMissingSchemaError({ code: "23505" })).toBe(false);
    expect(isMissingSchemaError(null)).toBe(false);
  });
  it("throwDbError memberi pesan yang menyebut 0003", () => {
    try {
      throwDbError({ code: "42703", message: "column provider_model does not exist" }, "Gagal");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).status).toBe(503);
      expect((error as Error).message).toContain("0003_kenari_ai.sql");
    }
  });
});
```

- [ ] **Step 2: Jalankan tes, pastikan gagal** — `cd frontend && npx vitest run src/lib/server/__tests__/http.test.ts` → gagal karena export belum ada.
- [ ] **Step 3: Implementasi**
  - Buat `0003_kenari_ai.sql` persis seperti bagian Data di spec (tambah `provider_model`, `provider_job_id`, `error`; drop `video_jobs_status_check`; add check `('PROSES','SELESAI','GAGAL')`).
  - `http.ts`: tambah `isMissingSchemaError` (kode `PGRST205`, `42P01`, `PGRST202`, `42703`, `PGRST204`, atau message memuat "Could not find the table"/"Could not find the '"/"column"); `throwDbError` memakai helper itu dan pesan menyebut ketiga file migrasi.
  - `.env.example`: blok Kenari berkomentar: `KENARI_API_KEY=` (kosong), `# KENARI_API_BASE=https://kenari.id/v1`, `# KENARI_MODEL=glm-5-3-flash`, `# KENARI_MODEL_FALLBACK=deepseek-v4-1-flash-1214,hy4-1-flash`, `# KENARI_VIDEO_MODEL=seedance-2.0-mini`, plus catatan biaya video dari saldo. Pindahkan `KENARI_API_KEY=` dari posisi lama di antara variabel Shopee.
  - `.env`: ubah hanya baris `KENARI_MODEL=glm-5-3-flash` dan `KENARI_MODEL_FALLBACK=deepseek-v4-1-flash-1214,hy4-1-flash` (pakai edit; jangan tampilkan key).
- [ ] **Step 4: Tes lulus** — `npx vitest run src/lib/server/__tests__/http.test.ts` PASS.
- [ ] **Step 5: Catat ledger** — buat `.superpowers/sdd/2026-12-30-kenari-ai-integration/progress.md` berisi daftar task dan status.

---

### Task 2: Modul murni prompt & parser AI

**Files:**
- Create: `frontend/src/lib/ai/types.ts`
- Create: `frontend/src/lib/ai/prompts.ts`
- Test: `frontend/src/lib/ai/__tests__/prompts.test.ts`

**Interfaces:**
- `types.ts`: `KenariChatContent = string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>`; `KenariChatMessage { role: "system" | "user"; content: KenariChatContent }`.
- `prompts.ts` exports:
  - `CHAT_JSON_SYSTEM: string`
  - Input types: `PromptCompanion { sku; name; price: number }`, `AuditPromptItem { sku; name: string; currentPrice; floorPrice; proposedFloorPrice; hppEffective; cashLeak; qty: number; companions: PromptCompanion[] }`, `RegeneratePromptInput { sku; name; currentPrice; oldFloorPrice; proposedFloorPrice; hppBase: number; currentBundle: string; currentBrief: string; companions: PromptCompanion[] }`, `ProductAnalysisPromptInput { sku; name; currentPrice; floorPrice: number }`, `InternalWebPromptInput { sku; name; currentPrice; floorPrice: number; stock: number }`.
  - Builders: `buildAuditMessages(items: AuditPromptItem[]): KenariChatMessage[]`, `buildRegenerateMessages(input: RegeneratePromptInput): KenariChatMessage[]`, `buildProductAnalysisMessages(input: ProductAnalysisPromptInput, imageDataUrl: string): KenariChatMessage[]`, `buildInternalWebMessages(product: InternalWebPromptInput): KenariChatMessage[]`.
  - Parser: `extractJsonObject(raw: string): Record<string, unknown> | null`, `parseAuditAiProposals(raw: string, skus: string[]): Record<string, { bundle: string; brief: string }>`, `parseRegenerateAiCopy(raw: string): { bundle: string; brief: string } | null`, `parseProductAnalysis(raw: string): { description: string; highlights: string[]; visual_tips: string[] } | null`, `parseInternalWebCopy(raw: string): { display_title: string; promo_badge: string; short_description: string } | null`.
  - Batas: bundle 600, brief 800, product description 600, highlight item 120 (maks 5), visual tip 160 (maks 4), web title 180, badge 50, web description 500.

- [ ] **Step 1: Tulis tes gagal** `prompts.test.ts` dengan kasus:
  - `extractJsonObject("{\"a\":1}")` → objek; ` ```json\n{\"a\":1}\n``` ` → objek; `"Berikut: {\"a\":\"}\"} selesai"` → `{a:"}"}` ; `"{\"a\":"` → null; `"[1,2]"` → null.
  - `parseAuditAiProposals` dengan 2 SKU diminta: entri valid dipakai; SKU asing diabaikan; duplikat SKU diambil yang valid pertama; `bundle` 700 char dipotong 600, `brief` 900 → 800; field kosong dilewati; JSON rusak → `{}`.
  - `parseRegenerateAiCopy`: valid; bundle kosong → null; brief 900 → 800.
  - `parseProductAnalysis`: valid; field hilang → null; highlights berisi string kosong/angka disaring, maks 5 item; visual_tips maks 4; description 700 → 600.
  - `parseInternalWebCopy`: badge hilang → `""`; title kosong → null; description kosong → null; title 200 → 180; badge 80 → 50; description 600 → 500.
  - Prompt: `buildAuditMessages` memuat SKU, `formatIdr(proposedFloorPrice)`, SKU companion, kata `"proposals"`; `buildRegenerateMessages` memuat teks lama dan floor baru; `buildProductAnalysisMessages` pesan user adalah array [part text, part image_url `{url: dataUrl}`]; `buildInternalWebMessages` memuat floor & harga; semua builder: role system+user, `JSON.stringify(messages)` tidak memuat `"naskah"`.

- [ ] **Step 2: Jalankan tes, pastikan gagal** — file belum ada.
- [ ] **Step 3: Implementasi** — `extractJsonObject`: trim, lepas code fence awal/akhir, coba `JSON.parse`, bila gagal scan karakter dari `{` pertama dengan pelacakan string/escape/kedalaman kurung sampai kurung penutup cocok, `JSON.parse` substring, tolak non-objek/array. Parser memakai `extractJsonObject`, trim, potong batas, saring tipe. Prompt builder memakai `formatIdr` dari `@/lib/audit/calculator`; `CHAT_JSON_SYSTEM` melarang kata terlarang & mewajibkan JSON tanpa markdown; prompt audit/regenerate menegaskan floor price fixed dari kalkulator dan jangan menyebut harga di bawah floor; prompt brief meminta arahan visual siap pakai untuk model video.
- [ ] **Step 4: Tes lulus** — `npx vitest run src/lib/ai/__tests__/prompts.test.ts` PASS.

---

### Task 3: Helper murni video AI

**Files:**
- Create: `frontend/src/lib/ai/video.ts`
- Test: `frontend/src/lib/ai/__tests__/video.test.ts`

**Interfaces:**
- Constants: `VIDEO_AI_MODEL_DEFAULT = "seedance-2.0-mini"`, `VIDEO_AI_DURATION_S = 5`, `VIDEO_AI_RESOLUTION = "480p"`, `VIDEO_AI_ASPECT_RATIO = "16:9"`, `VIDEO_AI_EST_COST_IDR = 2000`.
- `buildVideoPrompt(brief: string, sku: string, name: string, floorPrice: number): string` — brief trim atau `fallbackVideoBrief(sku, name, floorPrice)` bila kosong; potong 1500.
- `videoFailureMessage(status: "failed" | "expired", failureReason?: string | null, failureCode?: string | null): string` — `failureReason` trim (maks 300) diutamakan; fallback petakan `failureCode`: `content_policy` → "Prompt atau gambar ditolak kebijakan konten penyedia.", `no_capacity` → "Kapasitas penyedia video sedang penuh; coba lagi.", `timeout` → "Render video AI melebihi batas waktu.", `unsupported_input` → "Input video tidak didukung penyedia."; status `expired` tanpa kode → "Render video AI kedaluwarsa (biaya dikembalikan)."; lainnya → "Render video AI gagal.".
- `videoFallbackReason(error: { status?: number; code?: string | null }): string` — `insufficient_balance` → "Saldo Kenari tidak cukup untuk render video AI."; `all_providers_failed`/`upstream_error`/status 503 → "Layanan video AI sedang tidak tersedia."; `reference_image_fetch_failed` → "Foto produk tidak dapat dibaca penyedia video."; status 400 → "Permintaan video AI ditolak penyedia."; status 429 → "Batas permintaan penyedia video tercapai; coba lagi sebentar."; `not_configured` → "Kenari AI belum dikonfigurasi."; default → "Layanan video AI gagal dihubungi.".

- [ ] **Step 1: Tulis tes gagal** `video.test.ts`: konstanta (model/durasi/resolusi/aspect/biaya 2000); `buildVideoPrompt("", "SKU-1","Kardigan",92500)` memuat "Brief generate video iklan AI" dan `formatIdr(92500)`; brief 2000 char → length 1500; `videoFailureMessage("failed","Kapasitas penuh","no_capacity")` → "Kapasitas penuh"; `("expired",null,null)` → kalimat expired; `("failed",null,"content_policy")` → kalimat konten; `("failed",null,"no_capacity")` → kalimat kapasitas; `("failed","x".repeat(400),null)` → length 300; `videoFallbackReason` untuk semua kode/status di atas + `{}`.
- [ ] **Step 2: Jalankan tes, pastikan gagal**.
- [ ] **Step 3: Implementasi** `src/lib/ai/video.ts` (impor `fallbackVideoBrief` dari `@/lib/video/simulation`).
- [ ] **Step 4: Tes lulus** — `npx vitest run src/lib/ai/__tests__/video.test.ts` PASS.

---

### Task 4: Klien server Kenari

**Files:**
- Create: `frontend/src/lib/server/kenari.ts`
- Test: `frontend/src/lib/server/__tests__/kenari.test.ts`

**Interfaces:**
- `isKenariConfigured(): boolean` (`KENARI_API_KEY` non-kosong).
- `getKenariChatModels(): string[]` — `KENARI_MODEL` default `glm-5-3-flash` + pecah `KENARI_MODEL_FALLBACK` koma (default `deepseek-v4-1-flash-1214,hy4-1-flash`), trim, buang kosong, dedupe.
- `getKenariVideoModel(): string` — `KENARI_VIDEO_MODEL` default `VIDEO_AI_MODEL_DEFAULT`.
- `KenariChatResult` / `kenariChat({ messages, maxTokens, temperature?, timeoutMs? }): Promise<KenariChatResult>` (tipe sesuai spec; `temperature` default 0.4; hasil sukses `{ ok:true, text, model, duration_ms }`, gagal `{ ok:false, error, duration_ms }`).
- `kenariCreateVideo({ prompt, imageDataUrl }): Promise<KenariVideoCreateResult>` — `{ ok:true, id, model }` | `{ ok:false, status?, code?, error }`.
- `kenariGetVideo(providerJobId): Promise<KenariVideoPollResult>` — union `status`/`transient`/`fatal` sesuai spec.
- `kenariFetchVideoContent(providerJobId, range?): Promise<Response | null>`.

- [ ] **Step 1: Tulis tes gagal** `kenari.test.ts` (semua `vi.stubEnv`/`vi.stubGlobal("fetch", vi.fn())`, `afterEach` unstub):
  - Tanpa key: `kenariChat` → `{ok:false, error:"not_configured"}` dan `fetch` tidak dipanggil.
  - Fallback: env `KENARI_API_KEY=test-key`, `KENARI_MODEL=test-a`, `KENARI_MODEL_FALLBACK=test-b`; fetch pertama balas status 503 JSON error, kedua 200 `{model:"test-b", choices:[{message:{content:"{\"ok\":true}"}}]}`; hasil ok, model `"test-b"`, text benar, fetch 2 kali; cek URL mengandung `/chat/completions`, header `Authorization` = `Bearer test-key`, body percobaan 1 `model:"test-a"`, percobaan 2 `model:"test-b"`, ada `max_tokens` & `temperature`.
  - 401 berhenti: fetch pertama 401 `{error:{code:"unauthorized"}}`; hasil `{ok:false}` dan fetch hanya 1 kali meski ada fallback; `result.error` tidak memuat `test-key`.
  - Timeout: fetch reject `Object.assign(new Error("t"), { name: "TimeoutError" })` → `{ok:false, error:"timeout"}` (dengan 1 model).
  - Vision: `messages` dengan content array `image_url` diteruskan ke body fetch.
  - `kenariCreateVideo`: env key; fetch 200 `{id:"vid_1", status:"rendering", model:"seedance-2.0-mini"}`; hasil `{ok:true, id:"vid_1", model:"seedance-2.0-mini"}`; body mengandung `model`, `prompt`, `duration:5`, `resolution:"480p"`, `aspect_ratio:"16:9"`, `input_images:["data:image/png;base64,AAA"]`, **tidak punya** properti `image_url`; URL `/videos/generations`; fetch 1 kali.
  - `kenariCreateVideo` 402 `{error:{code:"insufficient_balance"}}` → `{ok:false, status:402, code:"insufficient_balance"}`, fetch 1 kali.
  - `kenariGetVideo`: 200 `rendering`/`done`/`failed` (`failure_reason`,`failure_code`)/`expired` dipetakan; 503 → `kind:"transient"`; 404 → `kind:"fatal"`.
  - `kenariFetchVideoContent("vid_1","bytes=0-99")`: cek URL `/videos/vid_1/content`, header Bearer + `Range`; mengembalikan Response; bila respons 500 → null.
- [ ] **Step 2: Jalankan tes, pastikan gagal**.
- [ ] **Step 3: Implementasi** `kenari.ts` (server-only; native fetch; base = `KENARI_API_BASE` trim slash default `https://kenari.id/v1`; timeout chat total default 20000, per attempt `min(12000, sisa)`, berhenti bila sisa < 2000; 401/402/403 stop chain; error string hanya kode `http_<status>`/`timeout`/`network`/`empty`/`not_configured`; create video timeout 20000 satu attempt; poll timeout 8000; content timeout 120000; parsing `error.code` dari JSON body aman dengan try/catch; jangan log header/body mentah).
- [ ] **Step 4: Tes lulus** — `npx vitest run src/lib/server/__tests__/kenari.test.ts` PASS.

---

### Task 5: Audit AI, jejak agen, log AI

**Files:**
- Modify: `frontend/src/lib/server/data.ts` (`runAuditFromRows`)
- Modify: `frontend/src/components/AgentTracePanel.tsx` (`actorIcon`)
- Modify: `frontend/src/app/(app)/logs/page.tsx` (`LogDetails`)

**Interfaces:**
- Consumes: `isKenariConfigured`, `kenariChat`, `buildAuditMessages`, `parseAuditAiProposals`, `MIN_COMPANION_STOCK`; `PromptCompanion`.
- Trace AI: `{ actor: "KENARI_MODEL", action: "AI_PROPOSAL_CREATED", status: "SUCCESS", args: { sku, proposal_id, proposed_floor_price, model, duration_ms }, detail: "Proposal AI oleh <model> (<duration_ms> ms) dibuat; floor price dari kalkulator; menunggu persetujuan manusia." }`; fallback trace/log tetap seperti lama, detail fallback yang dicoba AI menyebut alasan (`result.error` atau "AI tidak memberi usulan valid untuk SKU ini").
- `audit_logs` AI: `actor: "AI_AGENT"`, `action: "AI_PROPOSAL_CREATED"`, `details: { sku, batch_id, proposed_floor_price, model, duration_ms }`.

- [ ] **Step 1: Implementasi data**
  - Setelah `buildFallbackProposals`, jika `isKenariConfigured()` panggil `kenariChat({ messages: buildAuditMessages(items), maxTokens: 1200, temperature: 0.4 })` satu kali untuk semua proposal. `items` berisi per proposal: sku, name produk, currentPrice `product.current_price`, floorPrice `product.floor_price`, proposedFloorPrice `proposal.proposed_floor_price`, hppEffective dari item/`computeEffectiveHpp`, cashLeak, qty, companions (dari `productLikes`: `stock >= MIN_COMPANION_STOCK`, bukan SKU ini & bukan SKU tidak sehat lain, urut `current_price - hpp_effective` desc, maks 3, `{ sku, name, price: current_price }`).
  - Simpan peta `{bundle, brief}` hasil `parseAuditAiProposals(res.text, proposalSkus)`; bila `!res.ok` catat `aiError = res.error`.
  - Di loop insert proposal: bila ada teks AI → pakai teks AI + log/trace AI; selain itu teks fallback + log/trace fallback. Floor price & field lain tidak berubah.
- [ ] **Step 2: UI trace & log**
  - `AgentTracePanel.tsx` `actorIcon`: `KENARI_MODEL` dan `AI_AGENT` → `<Bot .../>`.
  - `logs/page.tsx` `LogDetails`: perluas cabang `FALLBACK_PROPOSAL_CREATED || PROPOSAL_CREATED` dengan `AI_PROPOSAL_CREATED || AI_PROPOSAL_REGENERATED`; kalimat "dibuat" vs "ditulis ulang dengan AI"; tampilkan ` (model: <d.model>)` bila `typeof d.model === "string" && d.model`.
- [ ] **Step 3: Cek** — `npx tsc --noEmit` PASS (tidak ada tes data layer; parser & klien sudah diuji Task 2/4).

---

### Task 6: Approval Center — Tulis ulang dengan AI

**Files:**
- Modify: `frontend/src/lib/server/data.ts` (tambah `regenerateProposalWithAi`)
- Create: `frontend/src/app/api/v1/hitl/[id]/regenerate/route.ts`
- Modify: `frontend/src/lib/api.ts` (tipe + fungsi `regenerateHitlProposal`)
- Modify: `frontend/src/components/HitlProposalCard.tsx` (prop `onRegenerate`, tombol)
- Modify: `frontend/src/app/(app)/hitl/page.tsx` (`handleRegenerate`, pass prop)

**Interfaces:**
- `regenerateProposalWithAi(supabase, userId, proposalId): Promise<{ model: string; duration_ms: number; proposal: HitlProposal }>`
- `RegenerateProposalResponse` di `api.ts`; `regenerateHitlProposal(id: number)` (POST, `retries: 0`).
- Route `POST /api/v1/hitl/[id]/regenerate`: id bukan integer positif → 404 `Proposal #<id> tidak ditemukan.`; teruskan hasil data.

- [ ] **Step 1: Data + route**
  - Ambil proposal milik user (`maybeSingle`); error DB → `throwDbError`; tidak ada → 404; status ≠ `PENDING_APPROVAL` → 409 "Hanya proposal berstatus PENDING_APPROVAL yang dapat ditulis ulang dengan AI."
  - Ambil produk (`fetchProductsMap`) untuk nama/harga/HPP (fallback SKU + angka proposal bila produk hilang); ambil kandidat companion dari `listProducts`: `stock >= MIN_COMPANION_STOCK`, `sku !==`, urut `(current_price - hpp_effective)` desc, maks 5.
  - Tidak dikonfigurasi → 503 "Kenari AI belum dikonfigurasi. Isi KENARI_API_KEY di frontend/.env."; panggil `kenariChat({ messages: buildRegenerateMessages({...}), maxTokens: 900, temperature: 0.4 })` dengan currentBundle `s(row.proposed_bundle)`, currentBrief `s(row.live_talking_points)`, oldFloorPrice `n(row.old_floor_price)`, proposedFloorPrice `n(row.proposed_floor_price)`, hppBase `product?.hpp_base ?? 0`, currentPrice `product?.current_price ?? 0`, name `product?.name || sku`, companions.
  - Gagal/tidak valid (`parseRegenerateAiCopy` null) → 503 "Gagal menulis ulang proposal dengan AI. Coba lagi beberapa saat."; data tidak diubah.
  - Update `proposed_bundle`, `live_talking_points` eq id/user/status `PENDING_APPROVAL` `.select("*").single()`; insert `audit_logs` `{ user_id, proposal_id, actor: "AI_AGENT", action: "AI_PROPOSAL_REGENERATED", details: { sku, batch_id, model: res.model, duration_ms: res.duration_ms } }`; return proposal lewat `hydrateProposals`.
- [ ] **Step 2: Klien + UI**
  - `api.ts`: `RegenerateProposalResponse { model; duration_ms; proposal: HitlProposal }`; `regenerateHitlProposal`.
  - `HitlProposalCard`: tambah prop `onRegenerate: (id: number) => Promise<void>`; di mode `view` saat `isPending`, tombol border sky dengan ikon `Sparkles` label "Tulis ulang dengan AI", disabled `busy`, `onClick={() => onRegenerate(proposal.id)}`.
  - `hitl/page.tsx`: `handleRegenerate(id)` set `busyId`, banner null; sukses → banner success `Proposal #${id} ditulis ulang dengan AI (${result.model}).`, `await loadProposals(false)`; gagal → banner error; finally `busyId(null)`. Oper `onRegenerate={handleRegenerate}`.
- [ ] **Step 3: Cek** — `npx tsc --noEmit` dan `npx vitest run` PASS.

---

### Task 7: Produk — Analisis AI

**Files:**
- Modify: `frontend/src/lib/server/data.ts` (tambah `analyzeProductWithAi`)
- Create: `frontend/src/app/api/v1/products/[sku]/analyze/route.ts`
- Modify: `frontend/src/lib/api.ts` (tipe `ProductAnalysis`, fungsi `analyzeProduct`)
- Modify: `frontend/src/app/(app)/products/page.tsx` (tombol + panel hasil)

**Interfaces:**
- `ProductAnalysis { sku: string; model: string; description: string; highlights: string[]; visual_tips: string[] }`; `analyzeProduct(sku: string): Promise<ProductAnalysis>` (POST, `retries: 0`).
- `analyzeProductWithAi(supabase, userId, sku): Promise<ProductAnalysis>`.
- Route `POST /api/v1/products/[sku]/analyze`: `analyzeProductWithAi(supabase, user.id, decodeURIComponent(sku))`.

- [ ] **Step 1: Data + route** — produk tidak ada → 404; `getProductPhoto` null → 422 "Unggah foto produk terlebih dahulu."; tidak dikonfigurasi → 503 pesan config; `kenariChat({ messages: buildProductAnalysisMessages({ sku, name, currentPrice, floorPrice }, `data:${photo.mime_type};base64,${photo.data_base64}`), maxTokens: 700, temperature: 0.4 })`; gagal/parse null → 503 "Analisis AI gagal. Coba lagi beberapa saat."; return `{ sku, model: res.model, ...parsed }`.
- [ ] **Step 2: UI products page**
  - State `analyzingSku: string | null`, `analysis: ProductAnalysis | null`; `handleAnalyze(product)`: banner null, set analyzingSku, await `analyzeProduct(product.sku)`, set analysis, error → banner error, finally null.
  - Kolom Aksi: `flex items-center gap-2`; tombol "Analisis AI" (ikon `Sparkles`, spinner `Loader2` + "Menganalisis…" saat `analyzingSku === product.sku`), disabled `!product.has_photo || analyzingSku !== null`, `title={!product.has_photo ? "Unggah foto terlebih dahulu" : undefined}`.
  - Panel hasil di atas tabel (setelah banner): judul `Analisis AI — {analysis.sku}`, teks kecil model, tombol tutup `X`, paragraf deskripsi, daftar "Keunggulan", daftar "Saran Visual", catatan "Saran AI tidak mengubah data produk."
- [ ] **Step 3: Cek** — `npx tsc --noEmit` & `npm run lint` (file terkait) PASS.

---

### Task 8: Web Internal — Tulis dengan AI

**Files:**
- Modify: `frontend/src/lib/server/data.ts` (tambah `generateInternalWebCopyWithAi`)
- Create: `frontend/src/app/api/v1/internal-web/items/[sku]/generate/route.ts`
- Modify: `frontend/src/lib/api.ts` (tipe `GeneratedWebCopy`, fungsi `generateInternalWebCopy`)
- Modify: `frontend/src/app/(app)/internal-web/page.tsx` (`InternalWebItemCard`)

**Interfaces:**
- `GeneratedWebCopy { sku: string; model: string; display_title: string; promo_badge: string; short_description: string }`; `generateInternalWebCopy(sku: string): Promise<GeneratedWebCopy>` (POST, `retries: 0`).
- `generateInternalWebCopyWithAi(supabase, userId, sku): Promise<GeneratedWebCopy>`.
- Route `POST /api/v1/internal-web/items/[sku]/generate`: `generateInternalWebCopyWithAi(supabase, user.id, decodeURIComponent(sku))`.

- [ ] **Step 1: Data + route** — produk tidak ada → 404; tidak dikonfigurasi → 503 pesan config; `kenariChat({ messages: buildInternalWebMessages({ sku, name, currentPrice, floorPrice, stock }), maxTokens: 500, temperature: 0.5 })`; gagal/parse null → 503 "Gagal menulis dengan AI. Coba lagi beberapa saat."; return `{ sku, model: res.model, ...parsed }`.
- [ ] **Step 2: UI `InternalWebItemCard`**
  - Import `Sparkles`; state `generating`, `aiModel: string | null`.
  - Tombol "Tulis dengan AI" (spinner + "Menulis…" saat proses) di bagian atas form, disabled `generating || saving`.
  - Handler: `setGenerating(true)`; sukses → `setDisplayTitle(res.display_title)`, `setPromoBadge(res.promo_badge)`, `setShortDescription(res.short_description)`, `setAiModel(res.model)`; error → `onError(message)`; finally false.
  - Catatan kecil saat `aiModel`: "Teks diisi AI ({aiModel}). Periksa lalu klik Simpan Perubahan." Harga, `is_published`, dan tombol Simpan tidak diubah.
- [ ] **Step 3: Cek** — `npx tsc --noEmit` & `npm run lint` PASS.

---

### Task 9: Studio Video AI — render Kenari + fallback simulasi

**Files:**
- Modify: `frontend/src/lib/api.ts` (`VideoJob` diperluas)
- Modify: `frontend/src/lib/server/data.ts` (`listVideoJobs`, `createVideoJob`, tambah `getVideoContentProviderJobId`)
- Create: `frontend/src/app/api/v1/video/jobs/[id]/content/route.ts`
- Modify: `frontend/src/app/(app)/video/page.tsx`

**Interfaces:**
- `VideoJob`: `status: "PROSES" | "SELESAI" | "GAGAL"`, tambah `is_simulation: boolean`, `provider_model: string | null`, `error: string | null` (field lama tetap).
- `listVideoJobs(supabase, userId): Promise<VideoJob[]>`; `createVideoJob(supabase, userId, sku): Promise<VideoJob>`; `getVideoContentProviderJobId(supabase, userId, jobId: number): Promise<string>` (melempar `HttpError(404, ...)` dengan pesan sesuai kondisi).
- Route `GET /api/v1/video/jobs/[id]/content` → 200/206 streaming; 502 JSON bila upstream gagal; auth via `requireAuth`.

- [ ] **Step 1: Data layer**
  - `listVideoJobs`: select tambah `provider_model, provider_job_id, error`. `isSimulation = !(provider_model && provider_job_id)`; job simulasi PROSES → `resolveVideoStatus` lama (auto SELESAI 4 dtk); job AI PROSES → poll `kenariGetVideo` paralel per job: `done` → DB update SELESAI + `completed_at=now` + `error=null`; `failed`/`expired` → GAGAL + `completed_at=now` + `error=videoFailureMessage(...)`; `fatal` → GAGAL + `completed_at=now` + `error` ("Job video tidak ditemukan di penyedia AI." untuk 404, lainnya `HTTP <status>` ringkas); `rendering`/`transient`/exception → biarkan PROSES. Error per job tidak menggagalkan daftar. Response tambah `is_simulation`, `provider_model` (`s(row.provider_model) || null`), `error` (`s(row.error) || null`), status GAGAL dipertahankan.
  - `createVideoJob`: validasi lama (produk 404, foto 422); ubah query foto jadi `select("updated_at, mime_type, data_base64")`; brief lama. Preflight `select("provider_model").limit(1)` → `schemaReady` (bila error dan bukan `isMissingSchemaError` → `throwDbError`). Insert placeholder kolom lama (`user_id, sku, status:"PROSES", brief`) `.select("id, sku, status, brief, created_at, completed_at").single()`; insert gagal → `throwDbError`. Bila `!schemaReady`: return job simulasi dengan `error: "Migrasi 0003_kenari_ai.sql belum dijalankan; video ditampilkan sebagai simulasi."` (tanpa update DB, tanpa Kenari). Bila `!isKenariConfigured()`: update `{ error: "Kenari AI belum dikonfigurasi. Video ditampilkan sebagai simulasi." }`; return simulasi dengan error itu. Selain itu: `prompt = buildVideoPrompt(brief, cleanSku, product.name, product.floor_price)`; `kenariCreateVideo({ prompt, imageDataUrl: \`data:${mime};base64,${data_base64}\` })`; sukses → update `{ provider_model: res.model, provider_job_id: res.id }` (gagal update → `throwDbError`), return job AI `is_simulation:false`, `provider_model:res.model`, `error:null`; gagal → `fallbackError = \`${videoFallbackReason({ status: res.status, code: res.code })} Video ditampilkan sebagai simulasi.\`.slice(0,300)`, `createdAt = new Date().toISOString()`, update `{ error: fallbackError, created_at: createdAt }`, return simulasi dengan `created_at: createdAt`, `error: fallbackError`.
  - `getVideoContentProviderJobId`: job tidak ada → 404 "Job video tidak ditemukan."; simulasi (provider fields null) → 404 "Video simulasi tidak memiliki berkas video."; status PROSES → 404 "Video belum selesai dirender."; status GAGAL → 404 "Video gagal dirender."; selain SELESAI/dengan provider_job_id → 404 "Video belum tersedia."; return provider_job_id.
- [ ] **Step 2: Route konten** — `GET` dengan params `{ id: string }`; `Number(id)` integer positif; auth; `providerId = await getVideoContentProviderJobId(...)`; `upstream = await kenariFetchVideoContent(providerId, request.headers.get("range"))`; null → `throw HttpError(502, "Gagal memuat video dari penyedia AI.")`; headers `Content-Type` (fallback `video/mp4`), `Content-Length`, `Content-Range`, `Accept-Ranges`, `Cache-Control: private, max-age=300`, `X-Content-Type-Options: nosniff`; `status: upstream.status === 206 ? 206 : 200`; body `upstream.body`.
- [ ] **Step 3: UI video page**
  - Import `RotateCcw` (atau ikon cocok), `formatRupiah`, `VIDEO_AI_EST_COST_IDR`; state `creatingSku: string | null` (ganti `creating`).
  - `generateFor(sku)`: `window.confirm(\`Render video AI 5 detik memakai saldo Kenari (estimasi ${formatRupiah(VIDEO_AI_EST_COST_IDR)}). Jika AI gagal atau saldo kurang, video ditampilkan sebagai simulasi tanpa biaya. Lanjutkan?\`)`; batal → return. Set `creatingSku`, banner null; `createVideoJob(sku)`; prepend job; `setNow(Date.now())`; banner: AI → success `Video AI untuk ${job.sku} sedang dirender.`; simulasi dengan `job.error` → error `job.error`; simulasi tanpa error → success `Video simulasi untuk ${job.sku} sedang diproses.`; catch → banner error; finally `creatingSku(null)`.
  - Header: tetap "Studio Video AI", hapus badge global "Simulasi", deskripsi baru menyebut render AI Kenari berbayar saldo ±Rp2.000 dan fallback simulasi.
  - Polling adaptif: ada simulasi PROSES → interval 1000 ms; hanya AI PROSES → 5000 ms; tidak ada PROSES → berhenti. Progress `now` ticker hanya saat ada simulasi PROSES.
  - Kartu: status badge (`Gagal` rose / `Proses` sky / `Selesai` emerald); simulasi PROSES → progress bar lama; AI PROSES → spinner + "Sedang dirender oleh AI (biasanya 1–3 menit)…" + nama model; GAGAL → panel rose isi `job.error || "Render video AI gagal."` + tombol "Coba Lagi" (panggil `generateFor(job.sku)`, disabled `creatingSku !== null`); AI SELESAI → `<video controls playsInline preload="metadata" poster={job.has_photo ? photoUrl(job.sku, job.photo_updated_at) : undefined} src={\`/api/v1/video/jobs/${job.id}/content\`} className="aspect-video w-full bg-slate-950 object-contain" />` + badge "Video AI" + `{job.provider_model}` + brief; simulasi SELESAI → pratinjau lama + badge "Simulasi" + catatan `job.error` bila ada.
  - Tombol Generate utama disabled `!selectedProduct || !selectedProduct.has_photo || creatingSku !== null || loading`; spinner bila `creatingSku === selectedSku`.
- [ ] **Step 4: Cek** — `npx tsc --noEmit` & `npm run lint` PASS.

---

### Task 10: Dokumentasi, verifikasi penuh, ledger

**Files:**
- Modify: `frontend/SETUP.md`
- Modify: `.superpowers/sdd/2026-12-30-kenari-ai-integration/progress.md`

- [ ] **Step 1: Update `frontend/SETUP.md`** — tambahkan migrasi `0002_products_videos.sql` dan `0003_kenari_ai.sql`, blok env Kenari (`KENARI_API_KEY`, `KENARI_API_BASE`, `KENARI_MODEL`, `KENARI_MODEL_FALLBACK`, `KENARI_VIDEO_MODEL`), perilaku fallback, biaya video dari saldo Kenari (±Rp2.000/video 5 dtk 480p), catatan foto/data dikirim ke Kenari, dan peringatan jangan pakai model `:free` yang tidak stabil.
- [ ] **Step 2: Verifikasi penuh** di `frontend/`:
  - `npx vitest run` (semua tes lama + baru lulus)
  - `npx tsc --noEmit`
  - `npm run lint`
  - `npm run build`
  Catat hasil di ledger; tidak ada panggilan jaringan/tes video berbayar.
- [ ] **Step 3: Ledger** — catat task selesai, keputusan implementasi, hasil verifikasi, dan item yang ditunda (bila ada). Jangan commit.
