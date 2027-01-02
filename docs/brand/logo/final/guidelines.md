# LabaLoop — Logo Guidelines (ringkas)

## 1. Logo

- **Idea:** Dua huruf **L** diputar 180° dan saling mengunci menjadi satu **loop** dengan dua celah diagonal — Laba + Loop; siklus settlement yang tertutup dan terpantau.
- **Versi:** horizontal (utama) · stacked · symbol-only · wordmark-only · small-size cut (tile favicon).
- **File:** SVG ada di folder ini (`labaloop-*.svg`) dan `exports/`; ikon web di `web-icons/`; board presentasi di `presentation.html` + `slides/`.
- **Geometri final:** filled outlines (tanpa stroke), kanvas symbol 256 × 256, kotak tinta 48–208 (160 × 160), tebal batang 32 unit, radius luar 40, radius dalam 8, round cap 16.

## 2. Clear space

- Ruang aman minimal **1 × tebal batang simbol** (32 unit pada kanvas 256 ≈ 1/5 lebar mark) di semua sisi logo.
- Zona ini ikut membesar/mengecil bersama logo; jangan menaruh teks, tepi panel, atau elemen lain di dalamnya.

## 3. Minimum size

| Versi | Layar | Cetak |
|---|---|---|
| Horizontal | 120 px lebar | 32 mm lebar |
| Stacked | 96 px lebar | 26 mm lebar |
| Wordmark | 96 px lebar | 25 mm lebar |
| Symbol dua warna | 24 px | 6 mm |
| Favicon / tile (`favicon.svg`, `labaloop-symbol-small.svg`) | 16 px | — |

Di bawah 24 px, pakai versi tile gelap + mint (bukan dua warna transparan) agar celah loop tetap terbaca.

## 4. Warna

| Nama | HEX | RGB | CMYK (perkiraan) |
|---|---|---|---|
| Pine (utama) | `#0B3B32` | 11 · 59 · 50 | 81 · 0 · 15 · 77 |
| Mint (aksen) | `#5FD5B6` | 95 · 213 · 182 | 55 · 0 · 15 · 16 |
| Deep Ink (tile gelap) | `#061A1C` | 6 · 26 · 28 | 79 · 7 · 0 · 89 |
| Hitam | `#000000` | 0 · 0 · 0 | 0 · 0 · 0 · 100 |
| Putih | `#FFFFFF` | 255 · 255 · 255 | 0 · 0 · 0 · 0 |

- CMYK hanya perkiraan konversi digital — **wajib proof cetak** dan cocokkan Pantone saat produksi (belum ditetapkan).
- Kontras: Pine di atas putih ± 12,5:1; Mint di atas Deep Ink ± 10:1. **Mint di atas putih hanya ± 1,8:1** — jangan dipakai sebagai satu-satunya warna di latar terang.

**Pasangan yang disetujui**

| Latar | Logo |
|---|---|
| Putih / krem `#F7F7F4` | `labaloop-horizontal.svg` (Pine + Mint + wordmark Pine) |
| `#061A1C` / hitam / foto gelap | `labaloop-horizontal-reversed.svg` (Putih + Mint + wordmark Putih) |
| Satu warna di latar terang | `exports/*-black.svg` atau `exports/*-mono-0b3b32.svg` |
| Satu warna di latar gelap | `exports/*-white.svg` atau `*-reversed.svg` |
| Tile / ikon / avatar | `exports/labaloop-symbol-app-icon.svg` atau `web-icons/icon-*.png` (mint di atas `#061A1C`) |
| Cetak satu warna / stempel / bordir | `exports/*-black.svg` atau `exports/*-white.svg` |

## 5. Tipografi

- Wordmark: **Inter SemiBold** (variable: `wght 600`, `opsz 32`), lowercase `labaloop`, tracking −0.02em, sudah di-outline menjadi path. Lisensi Inter: SIL Open Font License 1.1 — boleh dipakai di logo.
- UI dan landing: keluarga yang sama, Inter (300–550). Jangan mengganti wordmark dengan font lain atau menambah tagline di dalam kunci logo.

## 6. Penggunaan yang salah

- Jangan memutar, memantulkan, memipihkan, atau mengubah celah/proporsi simbol.
- Jangan menambah gradien, bayangan, outline, stroke, atau efek 3D.
- Jangan memakai Mint sebagai satu-satunya warna di atas latar terang.
- Jangan memisahkan salah satu potongan L dari loop-nya, atau memotong celah diagonal.
- Jangan menaruh logo dua warna langsung di atas foto ramai tanpa panel gelap/polos.
- Jangan mengetik ulang “LabaLoop/Labaloop” dengan font lain sebagai pengganti lockup resmi. Wordmark selalu huruf kecil `labaloop`; teks berjalan di aplikasi saat ini memakai `LabaLoop`.

## 7. File

| File | Isi |
|---|---|
| `labaloop-symbol.svg` | Master symbol dua warna (Pine + Mint) |
| `labaloop-symbol-reversed.svg` | Symbol untuk latar gelap (Putih + Mint) |
| `labaloop-symbol-small.svg` | Symbol satu warna, crop rapat untuk favicon |
| `labaloop-horizontal.svg` / `-reversed.svg` | Lockup horizontal (745 × 256) |
| `labaloop-stacked.svg` / `-reversed.svg` | Lockup stacked (561 × 415) |
| `labaloop-wordmark.svg` / `-reversed.svg` | Wordmark saja (513 × 256) |
| `exports/` | Varian satu warna (black, white, mono Pine, mono Mint), square, favicon, app-icon, PNG 256–1200 px |
| `web-icons/` | `favicon.ico`, `favicon.svg`, `favicon-16/32/48.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png`, `site.webmanifest`, `head-snippet.html` |
| `presentation.html`, `slides/` | Board presentasi final (5 slide) |
| `presentation-spec.json` | Spec untuk regenerate board |

## 8. Catatan serah terima

- **Sudah diuji:** audit SVG (symbol 100/100; lockup 99/100 — hanya info jumlah anchor dari outline teks), render 16–512 px, tile favicon di latar terang/gelap, varian satu warna, rotasi 180° (identik karena simetris), pasangan warna/kontras, symlink integrasi landing + ikon PWA.
- **Belum:** pencarian merek/trademark resmi (wajib sebelum publikasi), proof cetak fisik & penetapan Pantone, uji bordir/gravir.
- **Asumsi:** penulisan brand “Labaloop”; belum ada permintaan tagline di dalam logo.
