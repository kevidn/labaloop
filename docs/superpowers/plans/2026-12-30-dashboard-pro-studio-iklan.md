# Dashboard Profesional + Studio Iklan AI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dashboard user terasa profesional dengan section "Studio Iklan AI" (naskah iklan per SKU tidak sehat) dan narasi "live commerce" berganti menjadi "AI pembuat video iklan" di seluruh UI.

**Architecture:** Konten naskah dari mesin deterministik existing (`buildFallbackTexts`), disimpan tetap di kolom `live_talking_points` (tanpa migrasi). Studio Iklan AI dibangun dari state `proposals` yang sudah di-fetch dashboard — tanpa API/route baru. Relabel hanya menyentuh teks user-facing; identifier (kolom DB, field API, env, nama fungsi, event webhook) tidak berubah.

**Tech Stack:** Next.js 15 App Router, TypeScript, Tailwind, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-dashboard-pro-studio-iklan-design.md`

## Global Constraints
- Jangan commit/push sampai disuruh (instruksi user).
- Skema DB, nama kolom, field API, env (`live_talking_points`, `live_webhook_status`, `LIVE_TEAM_WEBHOOK_URL`), event `LABALOOP_LIVE_GUARDRAIL`, dan nama fungsi TIDAK berubah.
- Semua teks UI bahasa Indonesia; perhitungan uang tetap di `lib/audit/calculator.ts`.
- Jangan start dev server sendiri (user menjalankan port 3000); smoke test hanya GET read-only bila server user aktif.
- `SHOPEE_LIVE_BASE` / mode `live` Shopee API / badge "Live" di ShopeePanel adalah konsep API Shopee — JANGAN ikut direlabel.

## Review Focus
- Proposal lama berisi teks "Host live, …": harus tampil apa adanya tanpa error (hanya teks lama) — render string as-is, tanpa parsing.
- Akun baru tanpa batch/proposal: Studio Iklan AI menampilkan empty state, bukan blank/error.
- Urutan kartu Studio: PENDING_APPROVAL dulu, lalu APPROVED, lalu REJECTED.
- Naskah panjang di-clamp (mis. `line-clamp-3`) + tautan ke /hitl untuk versi penuh.
- Default kanal `Shopee_Sim` harus ganti di SEMUA titik (dashboard, `api.ts`, route audit, `data.ts`) — grep memastikan tidak ada `LiveCommerce_Sim` tersisa di jalur baru.
- Grep akhir: tidak ada lagi "Host live", "Talking Points Host Live", "tim live", "pagar harga live" di teks user-facing — identifier kode dikecualikan.

---

### Task 1: Brief naskah iklan di mesin deterministik

**Files:**
- Create: `frontend/src/lib/audit/__tests__/proposals.test.ts`
- Modify: `frontend/src/lib/audit/proposals.ts` (fungsi `buildFallbackTexts`, blok talkingPoints ~L83-90)

**Interfaces:**
- Produces: signature `buildFallbackTexts` tetap; isi `talkingPoints` kini diawali `"Naskah video iklan {name} ({sku}):"` dan tidak berisi "Host live".

- [ ] **Step 1: Tulis test gagal** — `buildFallbackTexts(7, { sku: "KR-04", name: "Kardigan Rajut Cable Knit", cash_leak: 1000, fee_overcharge: 0, shipping_diff: 0, return_cost: 0 }, 92500, companion)`:
  - `talkingPoints` mengandung `"Naskah video iklan Kardigan Rajut Cable Knit (KR-04)"` dan `formatIdr(92500)`;
  - `talkingPoints` TIDAK mengandung `"Host live"`;
  - `bundle` masih mengandung `"Paket Bundling Hemat"` bila companion ada; `disputeDraft` tetap diawali `"Yth. Tim Customer Service Marketplace,"` saat cash_leak > 0.
- [ ] **Step 2:** `cd frontend; npx vitest run src/lib/audit/__tests__/proposals.test.ts` → FAIL (template lama "Host live").
- [ ] **Step 3:** Ganti template talkingPoints: "Naskah video iklan {name} ({sku}): buka dengan situasi sehari-hari yang diselesaikan produk, tampilkan kualitas bahan dan manfaat utama. Jangan tampilkan harga di bawah {floor}. Tutup dengan ajakan membeli paket bundling bersama {companion} … / tawarkan varian lain yang stoknya aman." Tambah komentar 1 baris: kolom `live_talking_points` kini menyimpan brief naskah iklan AI (nama field dipertahankan agar tanpa migrasi).
- [ ] **Step 4:** Jalankan test yang sama → PASS.

### Task 2: Dashboard profesional + Studio Iklan AI

**Files:**
- Modify: `frontend/src/app/(app)/dashboard/page.tsx`

**Interfaces:**
- Consumes: state existing `summary`, `items`, `proposals`, `latestMeta`, `products`; tipe `HitlProposal` (sudah punya sku, product_name?, old_floor_price?, proposed_floor_price, proposed_bundle?, live_talking_points?, status).
- Produces: struktur visual baru (tidak ada kontrak baru ke luar file ini).

- [ ] **Step 1:** Muat skill `frontend-design` (wajib untuk pekerjaan UI) dan ikuti pedomannya.
- [ ] **Step 2:** Restrukturisasi per spec: hero ringkas (judul "Dashboard Keuangan Toko", chip: jumlah produk / batch terakhir / proposal pending, CTA Approval Center), ingesti jadi kartu kompak satu baris, KPI row dipertajam, rail kanan urutan: Studio Iklan AI → Simulasi Diskon → Agent Trace; modal "Talking Points Host Live" → "Naskah Video Iklan AI"; default kanal `Shopee_Sim` + datalist (Shopee_Sim, TikTok_Sim, Tokopedia_Sim); hapus kata "live" dari hero.
- [ ] **Step 3:** Bangun section Studio Iklan AI: kartu per proposal urut PENDING_APPROVAL → APPROVED → REJECTED; isi: SKU + nama produk (fallback join dari `items` bila `product_name` kosong), floor price lama→usulan, naskah `line-clamp-3`, bundling ringkas, chip status, CTA "Tinjau & Setujui" → /hitl; header note "Naskah yang disetujui otomatis diproduksi jadi video iklan oleh AI LabaLoop — menyusul."; empty state "Jalankan audit; SKU margin tidak sehat otomatis mendapat naskah iklan."
- [ ] **Step 4:** Verifikasi: `npx tsc --noEmit` → clean; `npm run lint` → clean; grep di file: tidak ada "Host live|pagar harga live|LiveCommerce_Sim|Talking Points Host Live".

### Task 3: Relabel global, webhook, default kanal

**Files:**
- Modify: `frontend/src/lib/server/__tests__/webhook.test.ts` (ekspektasi heading)
- Modify: `frontend/src/lib/server/webhook.ts` (`buildLiveMessage` heading)
- Modify: `frontend/src/components/HitlProposalCard.tsx` (label tampil + label edit + placeholder edit)
- Modify: `frontend/src/app/(app)/hitl/page.tsx` ("Webhook tim live:")
- Modify: `frontend/src/app/(app)/logs/page.tsx` ("Talking points:", badge "Live:")
- Modify: `frontend/src/app/page.tsx` (landing: "talking points" → "naskah iklan video AI")
- Modify: `frontend/src/lib/api.ts` (default channel `runSettlementAudit`), `frontend/src/app/api/v1/audit/run/route.ts` (default), `frontend/src/lib/server/data.ts` (fallback channel)

**Interfaces:**
- Consumes: Task 1 (teks baru muncul di kartu HITL otomatis via data).
- Produces: teks user-facing konsisten; signature fungsi & field tidak berubah.

- [ ] **Step 1:** Update `webhook.test.ts`: ekspektasi heading pesan `"**Naskah Video Iklan AI:**"`. Jalankan → FAIL (masih "Talking Points Host Live").
- [ ] **Step 2:** Implement: heading `buildLiveMessage` → `"**Naskah Video Iklan AI:**"`; relabel di HitlProposalCard ("Naskah Video Iklan AI", edit label "Naskah iklan video AI", placeholder), hitl page ("Webhook tim iklan:"), logs page ("Naskah iklan:", badge "Iklan:"), landing (2 kalimat "talking points" → "naskah iklan video AI"), ganti default kanal `"Shopee_Sim"` di `api.ts`, `audit/run/route.ts`, `data.ts`.
- [ ] **Step 3:** `npx vitest run` → semua PASS; `npx tsc --noEmit` → clean.
- [ ] **Step 4:** Grep verifikasi akhir (frontend/src): user-facing `"Host live|Talking Points|tim live|LiveCommerce_Sim|pagar harga live"` → nol hasil di JSX/teks; identifier kode (live_talking_points, LIVE_TEAM, SHOPEE_LIVE_BASE, LABALOOP_LIVE_GUARDRAIL, sendLiveGuardrailWebhook, "live" mode Shopee API) dikecualikan.

### Final verification
- [ ] `npm test` (29+2 test), `npx tsc --noEmit`, `npm run lint`, `npm run build` → semua sukses.
- [ ] Bila server user di port 3000 aktif: GET read-only `http://localhost:3000/dashboard` → 307 ke /login (auth guard tetap bekerja); TANPA memulai dev server sendiri.
- [ ] Tidak ada commit; semua perubahan tetap uncommitted di `faiz/dev`.
