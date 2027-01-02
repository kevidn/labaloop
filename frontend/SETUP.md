# Setup LabaLoop (Next.js Fullstack)

1. Isi `frontend/.env` (lihat `.env.example`):
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`.
   Kunci `SUPABASE_SERVICE_ROLE_KEY` tidak dipakai runtime aplikasi (semua query memakai sesi user + RLS).
2. Jalankan migrasi berikut secara berurutan di Supabase Dashboard → SQL Editor:
   `frontend/supabase/migrations/0001_init.sql`, lalu `0002_products_videos.sql`,
   lalu `0003_kenari_ai.sql`.
3. Jalankan `npm run dev` di `frontend/`, buka `/login`, dan daftar akun pertama.
   Akun pertama otomatis menjadi `admin`; akun berikutnya `user`. Setiap user baru mendapat 5 produk demo.
4. (Opsional) Integrasi Shopee: isi `SHOPEE_PARTNER_ID`, `SHOPEE_PARTNER_KEY`, `SHOPEE_ENV` (mulai dari `sandbox`).
   Daftarkan Redirect URL `http://localhost:<port-dev>/api/shopee/callback` di konsol Shopee Open Platform
   (nilai persisnya tampil di halaman **Integrasi Shopee**), pastikan permission Product, Order, dan Payment aktif,
   lalu hubungkan toko di menu **Integrasi Shopee**.
   - Tanpa kredensial Shopee, aplikasi otomatis masuk **mode demo**: toko simulasi lokal, katalog/penjualan
     demo, dan perubahan harga hanya memperbarui data lokal. Paksa mode demo dengan `SHOPEE_DEMO=true`.
     Sebelum beralih ke API live, putuskan koneksi toko demo terlebih dahulu.
5. (Opsional) AI Kenari: isi `KENARI_API_KEY` di `frontend/.env` (server-only, tanpa prefix `NEXT_PUBLIC_`).
   - Variabel lain (semua opsional): `KENARI_API_BASE` (default `https://kenari.id/v1`),
     `KENARI_MODEL` (default `glm-5-3-flash`), `KENARI_MODEL_FALLBACK`
     (default `deepseek-v4-1-flash-1214,hy4-1-flash`), `KENARI_VIDEO_MODEL` (default `seedance-2.0-mini`).
   - Jangan pakai model berakhiran `:free` — sering 503. Semua model chat/vision default tercakup paket Indie.
   - Tanpa `KENARI_API_KEY`: audit & Studio Video AI memakai fallback/simulasi deterministik;
     tombol AI lain (Tulis ulang, Analisis AI, Tulis dengan AI) menampilkan error 503.
   - **Biaya video**: render video AI dibayar dari saldo Kenari (±Rp2.000 per video 5 detik 480p),
     selalu dikonfirmasi lewat dialog sebelum kirim. Gagal/saldo kurang → otomatis fallback simulasi tanpa biaya.
   - **Privasi**: saat fitur AI dipakai, foto produk, nama/SKU produk, harga, dan teks brief dikirim ke Kenari
     untuk diproses. Jangan isi data yang tidak boleh keluar dari sistem Anda.
   - Sebelum migrasi `0003_kenari_ai.sql` dijalankan, halaman Video menampilkan error migrasi dan
     tombol Generate hanya membuat job simulasi tanpa memanggil Kenari.
6. Perintah lain: `npm test` (Vitest), `npm run lint`, `npm run build`.
