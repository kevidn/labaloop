import Link from "next/link";
import LabaLoopLogo from "@/components/LabaLoopLogo";
import {
  ArrowRight,
  BadgePercent,
  CheckCircle2,
  Clock,
  FileWarning,
  Globe,
  Megaphone,
  Play,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Upload,
  Wallet,
} from "lucide-react";

const NAV_LINKS = [
  { href: "#masalah", label: "Masalah" },
  { href: "#solusi", label: "Solusi" },
  { href: "#alur", label: "Alur kerja" },
];

const PROBLEMS = [
  {
    title: "Biaya tersembunyi",
    description:
      "Komisi berlebih, selisih ongkir, dan biaya retur menumpuk tanpa terlihat di laporan ringkas.",
    icon: TrendingDown,
  },
  {
    title: "Margin tipis, diskon terlalu besar",
    description:
      "Produk dengan untung di bawah 5% tetap ikut promo diskon dan berubah jadi rugi.",
    icon: BadgePercent,
  },
  {
    title: "Data tercecer",
    description:
      "Laporan pencairan, harga, dan stok tersebar di spreadsheet dan chat. Tidak ada satu sumber yang bisa dipercaya.",
    icon: Globe,
  },
  {
    title: "Keputusan terlambat",
    description:
      "Pemeriksaan manual baru selesai setelah promo berikutnya sudah berjalan.",
    icon: Clock,
  },
];

const SOLUTIONS = [
  {
    tag: "Hitungan pasti",
    title: "Angka dihitung, bukan dikira-kira",
    description:
      "Unggah laporan pencairan format CSV atau JSON. Sistem menghitung modal setelah biaya, laba bersih sebenarnya, selisih biaya, dan status margin tiap produk — tanpa menebak.",
    icon: Wallet,
  },
  {
    tag: "Keputusan di tangan Anda",
    title: "Saran dari AI, keputusan dari Anda",
    description:
      "Asisten AI menyiapkan harga batas aman, paket hemat, dan naskah video iklan di halaman Persetujuan. Kalau AI sedang tidak tersedia, sistem tetap memberi saran cadangan.",
    icon: ShieldCheck,
  },
  {
    tag: "Tindak lanjut otomatis",
    title: "Video iklan AI siap setelah Anda setujui",
    description:
      "Setujui usulan, lalu naskah dan video iklan AI diproses otomatis. Harga di toko juga bisa ikut diperbarui.",
    icon: Megaphone,
  },
];

const STEPS = [
  {
    number: "01",
    code: "Unggah",
    title: "Masukkan laporan pencairan",
    description:
      "Unggah file CSV atau JSON maksimal 5 MB, atau pakai data simulasi demo yang sudah tersedia.",
    icon: Upload,
  },
  {
    number: "02",
    code: "Periksa",
    title: "Temukan produk bermasalah",
    description:
      "Sistem menghitung laba tiap produk dan menandai yang marginnya tidak sehat beserta selisih biayanya.",
    icon: Sparkles,
  },
  {
    number: "03",
    code: "Saran",
    title: "Siapkan saran perbaikan",
    description:
      "Asisten AI atau sistem cadangan menyusun harga batas aman, paket hemat, dan naskah video iklan yang menunggu persetujuan Anda.",
    icon: FileWarning,
  },
  {
    number: "04",
    code: "Setujui",
    title: "Setujui, lalu biarkan sistem bekerja",
    description:
      "Anda bisa menyetujui, mengubah, atau menolak. Harga toko, notifikasi tim, dan video iklan baru diproses setelah disetujui.",
    icon: CheckCircle2,
  },
];

const MONITOR_ROWS = [
  {
    sku: "SKU-1042",
    name: "Kaos Polos",
    status: "Margin Sehat",
    statusStyle: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
    price: "Rp 89.000",
  },
  {
    sku: "SKU-2087",
    name: "Serum Vitamin",
    status: "Margin Tidak Sehat",
    statusStyle: "border-rose-200 bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
    price: "Rp 45.000",
  },
  {
    sku: "SKU-3104",
    name: "Tote Bag Kanvas",
    status: "Margin Sehat",
    statusStyle: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
    price: "Rp 64.000",
  },
];

export default function LandingPage() {
  return (
    <div
      className="relative min-h-screen overflow-x-hidden bg-ink font-sans text-white antialiased"
      style={{ zoom: 0.8 }}
    >
      {/* Header */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.06] bg-black/70 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between px-6 md:px-10">
          <Link
            href="/"
            className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            aria-label="Labaloop — beranda"
          >
            <LabaLoopLogo className="h-9 w-auto text-white sm:h-10" />
          </Link>

          <nav aria-label="Navigasi landing page" className="hidden items-center gap-8 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-sm font-nav text-muted transition-colors duration-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-5 text-sm font-button text-black transition-colors duration-300 hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Buka Dashboard
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section aria-labelledby="hero-heading" className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(65% 65% at 15% 0%, rgba(6,26,28,0.95) 0%, rgba(0,0,0,0) 70%), radial-gradient(45% 45% at 90% 20%, rgba(134,92,255,0.14) 0%, rgba(0,0,0,0) 65%)",
              }}
            />
            <div className="animate-float-orb absolute -left-32 top-24 h-[420px] w-[420px] rounded-full bg-mint/10 blur-[130px]" />
            <div
              className="animate-float-orb absolute -right-24 bottom-0 h-[520px] w-[520px] rounded-full bg-violet/10 blur-[150px]"
              style={{ animationDelay: "-4s" }}
            />
          </div>

          <div className="relative mx-auto grid max-w-[1200px] items-center gap-16 px-6 pb-24 pt-36 md:px-10 md:pt-44 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12 lg:pb-32">
            <div>
              <p className="animate-fade-up flex items-center gap-2.5 text-sm font-medium tracking-[0.04em] text-mint">
                <span className="h-1.5 w-1.5 rounded-full bg-mint" aria-hidden />
                CEK UNTUNG SEBELUM LIVE
              </p>
              <h1
                id="hero-heading"
                className="animate-fade-up mt-7 text-[clamp(2.9rem,6.2vw,5.75rem)] font-light leading-[1.04] tracking-[-0.03em]"
                style={{ animationDelay: "80ms" }}
              >
                Omzet live ramai,{" "}
                <span className="text-muted">pastikan labanya juga nyata.</span>
              </h1>
              <p
                className="animate-fade-up mt-7 max-w-xl text-lg leading-[1.5] text-muted"
                style={{ animationDelay: "160ms" }}
              >
                Cek laporan pencairan marketplace tanpa ribet di Excel. LabaLoop bantu temukan
                produk yang diam-diam rugi, siapkan batas diskon aman untuk tim live, dan buat draf
                komplain—tinggal Anda setujui.
              </p>
              <div
                className="animate-fade-up mt-10 flex flex-wrap items-center gap-3"
                style={{ animationDelay: "240ms" }}
              >
                <Link
                  href="/dashboard"
                  className="inline-flex h-14 items-center gap-2 rounded-full bg-white px-6 text-[17px] font-button text-black transition-colors duration-300 hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Coba Demo
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
                <a
                  href="#alur"
                  className="inline-flex h-14 items-center gap-2.5 rounded-full border-2 border-white px-6 pl-4 text-[17px] font-button text-white transition-colors duration-300 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden />
                  Lihat cara kerja
                </a>
              </div>
              <p
                className="animate-fade-up mt-6 text-sm font-nav text-muted-2"
                style={{ animationDelay: "320ms" }}
              >
                Data simulasi demo sudah tersedia — tanpa perlu menyiapkan file.
              </p>
            </div>

            {/* Product UI mockup on dark green panel */}
            <div
              className="animate-fade-up relative mx-auto w-full max-w-[520px]"
              style={{ animationDelay: "200ms" }}
              aria-hidden
            >
              <div
                className="absolute -inset-8 -z-10 rounded-[48px] opacity-60 blur-3xl"
                style={{
                  background:
                    "linear-gradient(126.17deg, rgba(95,213,182,0.35) 0%, rgba(134,92,255,0.35) 100%)",
                }}
              />
              <div
                className="relative rounded-[32px] p-5 ring-1 ring-white/10 sm:p-8"
                style={{
                  background:
                    "linear-gradient(290.7deg, #061A1C 58.79%, #0D3A2D 100%)",
                }}
              >
                <div className="flex items-center justify-between px-1 pb-4">
                  <span className="text-xs font-medium tracking-[0.02em] text-mint">
                    LabaLoop Agent
                  </span>
                  <span className="flex items-center gap-2 text-xs font-nav text-muted">
                    <span className="h-1.5 w-1.5 rounded-full bg-mint" />
                    Batch #042
                  </span>
                </div>

                <div className="rounded-2xl bg-white p-4 text-slate-900 shadow-[0_24px_70px_rgba(0,0,0,0.45)] sm:p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">
                        Audit settlement
                      </p>
                      <p className="mt-1 text-lg font-normal tracking-[-0.02em] text-slate-900">
                        3 SKU teraudit
                      </p>
                    </div>
                    <span
                      className="rounded-full px-3 py-1.5 text-xs font-medium text-white"
                      style={{
                        background:
                          "linear-gradient(126.17deg, #5FD5B6 32.74%, #865CFF 100%)",
                      }}
                    >
                      1 perlu tindakan
                    </span>
                  </div>

                  <div className="mt-4 space-y-2">
                    {MONITOR_ROWS.map((row) => {
                      const unhealthy = row.status === "Margin Tidak Sehat";
                      return (
                        <div
                          key={row.sku}
                          className={`rounded-xl px-3.5 py-3 ${
                            unhealthy
                              ? "bg-rose-50/70 ring-1 ring-rose-200"
                              : "bg-slate-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-slate-500">
                                {row.sku}
                              </p>
                              <p className="truncate text-sm font-medium tracking-[-0.01em] text-slate-900">
                                {row.name}
                              </p>
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${row.statusStyle}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${row.dot}`} aria-hidden />
                              {row.status}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-3 text-xs">
                            <span className="text-slate-500">{row.price}</span>
                            {unhealthy ? (
                              <span className="font-medium text-[#0D3A2D]">
                                min. Rp 61.500
                              </span>
                            ) : (
                              <span className="text-slate-400">aman</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-900 px-4 py-3 text-white">
                    <span className="flex flex-wrap items-center gap-2 text-xs font-nav text-slate-200">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/15 px-2.5 py-1 text-[10px] font-semibold text-amber-200">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />
                        Menunggu Persetujuan
                      </span>
                      1 usulan butuh persetujuan
                    </span>
                    <span className="flex items-center gap-1.5 text-xs font-medium">
                      Tinjau <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>

                <div className="hidden items-center justify-between px-1 pt-4 sm:flex">
                  <span className="rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-nav text-emerald-200">
                    Settlement → harga aman
                  </span>
                  <span className="rounded-full border border-sky-300/30 bg-sky-400/10 px-3 py-1.5 text-[11px] font-nav text-sky-200">
                    HITL approved
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Stats */}
        <section aria-label="Ringkasan sistem" className="mx-auto max-w-[1200px] px-6 md:px-10">
          <div className="grid border-y border-white/10 py-10 sm:grid-cols-3">
            <div className="px-0 sm:pr-8">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-mint">
                Data simulasi
              </p>
              <div className="mt-3 flex items-end gap-5">
                <span className="text-[56px] font-light leading-none tracking-[-0.02em]">
                  05
                </span>
                <p className="mb-1.5 border-l border-white/15 pl-4 text-sm leading-snug text-muted">
                  produk contoh siap dicek tanpa upload file.
                </p>
              </div>
            </div>
            <div className="mt-8 border-t border-white/10 px-0 pt-8 sm:mt-0 sm:border-l sm:border-t-0 sm:px-8 sm:pt-0">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-mint">
                Hitungan pasti
              </p>
              <div className="mt-3 flex items-end gap-5">
                <span className="text-[56px] font-light leading-none tracking-[-0.02em]">
                  100%
                </span>
                <p className="mb-1.5 border-l border-white/15 pl-4 text-sm leading-snug text-muted">
                  semua angka dihitung sistem dengan rumus yang jelas.
                </p>
              </div>
            </div>
            <div className="mt-8 border-t border-white/10 px-0 pt-8 sm:mt-0 sm:border-l sm:border-t-0 sm:px-8 sm:pt-0">
              <p className="text-xs font-medium uppercase tracking-[0.06em] text-mint">
                Setelah persetujuan
              </p>
              <div className="mt-3 flex items-end gap-5">
                <span className="text-[56px] font-light leading-none tracking-[-0.02em]">
                  2
                </span>
                <p className="mb-1.5 border-l border-white/15 pl-4 text-sm leading-snug text-muted">
                  tindakan otomatis setelah disetujui: notifikasi &amp; naskah video iklan.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Problem */}
        <section id="masalah" className="scroll-mt-24 px-4 pt-24 sm:px-6 md:pt-36">
          <div
            className="mx-auto max-w-[1200px] rounded-[32px] p-8 ring-1 ring-white/[0.06] md:rounded-[40px] md:p-16"
            style={{
              background: "linear-gradient(290.7deg, #061A1C 58.79%, #0D3A2D 100%)",
            }}
          >
            <p className="text-sm font-medium tracking-[0.02em] text-mint">01 · Masalah</p>
            <h2 className="mt-5 max-w-3xl text-[clamp(2rem,3.89vw,3.5rem)] font-book leading-[1.02] tracking-[-0.02em]">
              Laba bocor diam-diam{" "}
              <span className="text-muted">sebelum Anda menyadarinya.</span>
            </h2>
            <p className="mt-5 max-w-2xl text-lg leading-[1.5] text-muted">
              Promo berganti tiap minggu, tetapi laporan pencairan baru datang belakangan. Di
              celah itulah kerugian kecil menumpuk jadi masalah besar.
            </p>

            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PROBLEMS.map((problem) => {
                const Icon = problem.icon;
                return (
                  <article
                    key={problem.title}
                    className="flex flex-col rounded-2xl bg-surface/90 p-6 ring-1 ring-white/10 transition-colors duration-300 hover:bg-black/40"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-mint ring-1 ring-white/10">
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <h3 className="mt-8 text-xl font-normal leading-[1.2] tracking-[-0.02em]">
                      {problem.title}
                    </h3>
                    <p className="mt-3 text-base leading-[1.5] text-muted">
                      {problem.description}
                    </p>
                  </article>
                );
              })}
            </div>

            <div className="mt-10 flex flex-col gap-2 border-l-2 border-mint pl-5 sm:flex-row sm:items-baseline sm:gap-4">
              <span className="shrink-0 text-sm font-medium text-mint">Hasilnya</span>
              <p className="text-lg leading-relaxed text-white/90">
                Biaya membengkak, keputusan melambat, dan masalah baru ketahuan setelah
                terlambat.
              </p>
            </div>
          </div>
        </section>

        {/* Solution */}
        <section id="solusi" className="scroll-mt-24 px-4 pt-6 sm:px-6 md:pt-8">
          <div
            className="mx-auto max-w-[1200px] overflow-hidden rounded-[32px] p-8 ring-1 ring-white/[0.06] md:rounded-[40px] md:p-16"
            style={{
              background:
                "radial-gradient(90% 100% at 100% 0%, rgba(134,92,255,0.24) 0%, rgba(134,92,255,0) 55%), radial-gradient(70% 80% at 0% 100%, rgba(95,213,182,0.12) 0%, rgba(95,213,182,0) 60%), #02090A",
            }}
          >
            <p className="text-sm font-medium tracking-[0.02em] text-mint">02 · Solusi</p>
            <h2 className="mt-5 max-w-3xl text-[clamp(2rem,3.89vw,3.5rem)] font-book leading-[1.02] tracking-[-0.02em]">
              Satu alur, dari laporan pencairan{" "}
              <span className="text-muted">sampai video iklan siap tayang.</span>
            </h2>
            <p className="mt-5 max-w-2xl text-lg leading-[1.5] text-muted">
              Tiga bagian yang saling melengkapi: angka dihitung pasti, saran disusun asisten
              AI, dan keputusan tetap di tangan Anda.
            </p>

            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {SOLUTIONS.map((solution) => {
                const Icon = solution.icon;
                return (
                  <article
                    key={solution.title}
                    className="group rounded-2xl bg-white/[0.03] p-8 ring-1 ring-white/10 transition-colors duration-300 hover:bg-white/[0.06]"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <span
                        className="flex h-11 w-11 items-center justify-center rounded-full text-white"
                        style={{
                          background:
                            "linear-gradient(126.17deg, #5FD5B6 32.74%, #865CFF 100%)",
                        }}
                      >
                        <Icon className="h-5 w-5" aria-hidden />
                      </span>
                      <span className="text-right text-xs font-medium uppercase tracking-[0.06em] text-muted-2">
                        {solution.tag}
                      </span>
                    </div>
                    <h3 className="mt-9 text-2xl font-normal leading-[1.15] tracking-[-0.02em]">
                      {solution.title}
                    </h3>
                    <p className="mt-4 text-base leading-[1.5] text-muted">
                      {solution.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="alur" className="scroll-mt-24 py-24 md:py-36">
          <div className="mx-auto max-w-[1200px] px-6 md:px-10">
            <p className="text-sm font-medium tracking-[0.02em] text-mint">03 · Alur kerja</p>
            <h2 className="mt-5 max-w-3xl text-[clamp(2rem,3.89vw,3.5rem)] font-book leading-[1.02] tracking-[-0.02em]">
              Empat langkah dari laporan pencairan{" "}
              <span className="text-muted">ke harga aman dan video iklan.</span>
            </h2>

            <ol className="mt-12 overflow-hidden rounded-[32px] bg-surface ring-1 ring-white/10">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <li
                    key={step.number}
                    className="grid gap-4 border-b border-white/10 px-6 py-8 transition-colors duration-300 last:border-b-0 hover:bg-white/[0.02] md:grid-cols-[96px_minmax(0,0.85fr)_minmax(0,1.15fr)] md:items-start md:gap-10 md:px-10 md:py-10"
                  >
                    <span className="text-[40px] font-light leading-none tracking-[-0.02em] text-white/80">
                      {step.number}
                    </span>
                    <div>
                      <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.08em] text-mint">
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                        {step.code}
                      </p>
                      <h3 className="mt-3 text-2xl font-normal leading-[1.15] tracking-[-0.02em]">
                        {step.title}
                      </h3>
                    </div>
                    <p className="max-w-xl text-base leading-[1.5] text-muted md:pt-7">
                      {step.description}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Closing CTA */}
        <section aria-labelledby="cta-heading" className="px-4 pb-24 sm:px-6 md:pb-36">
          <div
            className="relative mx-auto max-w-[1200px] overflow-hidden rounded-[40px] px-8 py-20 text-center ring-1 ring-white/[0.06] md:px-16 md:py-28"
            style={{
              background: "linear-gradient(290.7deg, #061A1C 45%, #0D3A2D 100%)",
            }}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -right-20 -top-24 h-[360px] w-[360px] rounded-full opacity-25 blur-[110px]"
              style={{
                background:
                  "linear-gradient(126.17deg, #5FD5B6 32.74%, #865CFF 100%)",
              }}
            />
            <div className="relative">
              <p className="text-sm font-medium tracking-[0.02em] text-mint">Siap mulai?</p>
              <h2
                id="cta-heading"
                className="mx-auto mt-6 max-w-3xl text-[clamp(2.2rem,4.8vw,4rem)] font-light leading-[1.04] tracking-[-0.02em]"
              >
                Mulai dari satu laporan pencairan.{" "}
                <span className="text-muted">Lihat produk mana yang benar-benar untung.</span>
              </h2>
              <p className="mx-auto mt-6 max-w-xl text-lg leading-[1.5] text-muted">
                Data simulasi demo sudah tersedia di dalam dasbor — tanpa perlu menyiapkan file
                apa pun.
              </p>
              <div className="mt-10 flex justify-center">
                <Link
                  href="/dashboard"
                  className="inline-flex h-14 items-center gap-2 rounded-full bg-white px-7 text-[17px] font-button text-black transition-colors duration-300 hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Buka Dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-4 px-6 py-10 md:flex-row md:items-center md:px-10">
          <div className="flex items-center gap-4">
            <LabaLoopLogo className="h-9 w-auto text-white" />
            <span className="hidden text-sm font-nav text-muted-2 sm:inline">
              Cek untung sebelum live
            </span>
          </div>
          <p className="text-sm font-nav text-muted-2">
            © 2026 LabaLoop · Semua angka dihitung otomatis dengan rumus yang jelas
          </p>
        </div>
      </footer>
    </div>
  );
}
