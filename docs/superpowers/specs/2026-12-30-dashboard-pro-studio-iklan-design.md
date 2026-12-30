# Dashboard Profesional + Studio Iklan AI — Design

## Intent
Dashboard user (seller UMKM) harus terasa profesional, dan narasi produk berubah: yang selama ini disebut "live commerce" sebenarnya adalah **AI yang akan membuat video iklan untuk menambah omzet**. Fitur "Studio Iklan AI" tampil sekarang di dashboard dengan naskah iklan per SKU tidak sehat; produksi video otomatis menyusul saat AI di `backend/` siap.

## Goals
- Dashboard user punya hierarki jelas: hero ringkas dengan chip status, baris KPI, tabel audit, rail kanan (Studio Iklan AI, simulasi diskon, trace agen), ingesti jadi kartu kompak.
- Section "Studio Iklan AI" menampilkan naskah iklan per SKU MARGIN TIDAK_SEHAT dari data proposal yang ada (naskah, paket bundling, floor price lama→usulan, status persetujuan) plus status "produksi video oleh AI menyusul".
- Narasi konsisten di seluruh UI: HitlProposalCard, halaman HITL, halaman Logs, landing page, dan isi pesan webhook.
- Mesin deterministik (`buildFallbackTexts`) menghasilkan **brief naskah video iklan**, bukan instruksi "host live".

## Non-goals
- Tidak ada generate video sungguhan (AI di `backend/` belum ada).
- Tidak menambah halaman baru; tetap satu halaman dashboard.
- Tidak ada perubahan skema DB, nama kolom, field API, atau env (`live_talking_points`, `live_webhook_status`, `LIVE_TEAM_WEBHOOK_URL` tetap; hanya label UI dan teks konten yang berubah — diberi komentar di kode).

## Constraints
- Tanpa commit/push sampai disuruh (instruksi user). Semua teks UI bahasa Indonesia. Semua perhitungan uang tetap di `lib/audit/calculator.ts` (deterministik, tanpa LLM).

## Approaches
1. **Relabel + section baru dari data existing (dipilih)** — naskah iklan = konten `live_talking_points` dengan template teks baru; Studio Iklan AI membaca proposals yang sudah di-fetch dashboard. Nol migrasi, jalur HITL tidak berubah.
2. Kolom/tabel baru khusus naskah iklan — ditolak: migrasi tambahan + API baru untuk nilai yang sama.
3. Studio video mock murni tanpa data — ditolak: teater tanpa nilai, misleading.

## Design

### 1. Konten naskah iklan (proposals.ts)
`buildFallbackTexts().talkingPoints` berganti template (bahasa Indonesia, deterministik):
> `Naskah video iklan {name} ({sku}): buka dengan situasi sehari-hari yang diselesaikan produk, tampilkan kualitas bahan dan manfaat utama. Jangan tampilkan harga di bawah {floor}. Tutup dengan ajakan membeli paket bundling bersama {companion} agar nilai transaksi naik tanpa merusak margin.` (tanpa companion: varian CTA alternatif "tawarkan varian lain yang stoknya aman".)

Kolom/field tetap `live_talking_points`; komentar singkat menjelaskan itu kini brief naskah iklan AI.

### 2. Struktur dashboard (`(app)/dashboard/page.tsx`)
- **Hero ringkas**: sapaan "Dashboard Keuangan Toko", subjudul fokus "audit margin + naskah iklan AI", chip status (jumlah produk, batch terakhir, proposal pending), CTA Approval Center.
- **Ingesti kompak**: kartu satu baris (pilih demo/upload + kanal + tarif komisi + tombol Jalankan Audit) — bukan dua kolom besar.
- **KPI row**: 4 kartu tetap (GMV, Selisih Biaya, Laba Bersih Riil, SKU Tidak Sehat) dengan perbaikan tipografi.
- **Grid utama**: kiri = peringatan SKU tak dikenal + tabel audit; kanan = Studio Iklan AI (paling atas), Simulasi Diskon, Agent Trace.
- **Studio Iklan AI**: kartu per proposal (urutan PENDING_APPROVAL → APPROVED → REJECTED): SKU, floor price lama→usulan, naskah (3 baris clamp), paket bundling, chip status, CTA ke /hitl. Header section menjelaskan: "Naskah yang Anda setujui otomatis diproduksi jadi video iklan oleh AI LabaLoop — menyusul." Empty state: "Jalankan audit; SKU margin tidak sehat otomatis mendapat naskah iklan."
- **Default kanal** berganti `Shopee_Sim` (datalist: Shopee_Sim, TikTok_Sim, Tokopedia_Sim); batch lama tetap menampilkan channel tersimpan apa adanya.

### 3. Relabel narasi (UI saja, identifier tidak berubah)
- `HitlProposalCard.tsx`: "Talking Points Host Live" → "Naskah Video Iklan AI" (tampilan + label edit + placeholder).
- `(app)/hitl/page.tsx`: "Webhook tim live:" → "Webhook tim iklan:".
- `(app)/logs/page.tsx`: "Talking points:" → "Naskah iklan:"; badge "Live:" → "Iklan:".
- Dashboard modal: "Talking Points Host Live" → "Naskah Video Iklan AI"; hero tanpa kata "live".
- Landing `app/page.tsx`: "talking points" → "naskah iklan video AI".
- `webhook.ts` `buildLiveMessage`: heading "**Talking Points Host Live:**" → "**Naskah Video Iklan AI:**" (event name `LABALOOP_LIVE_GUARDRAIL` & nama fungsi tetap).

### 4. Test
- Update `webhook.test.ts` ekspektasi heading pesan.
- Tambah unit test kecil `buildFallbackTexts`: talkingPoints diawali "Naskah video iklan" dan menyebut floor price; tidak mengandung "Host live".

## Risks
- Proposal lama (batch eksisting) berisi teks "Host live, …" — tampil sebagai naskah versi lama; tidak rusak, hanya teks lama sampai audit baru dijalankan.
- User bisa mengira video sudah otomatis dibuat — dimitigasi label eksplisit "menyusul" di Studio Iklan AI.
- Nama field/env tidak berubah → sedikit disonansi teknis (kolom `live_talking_points` berisi naskah iklan); diterima demi tanpa-migrasi, diberi komentar kode.
