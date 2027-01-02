"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Store,
  Wallet,
} from "lucide-react";

import LabaLoopLogo, { LabaLoopMark } from "@/components/LabaLoopLogo";
import { loginUser, registerUser } from "@/lib/api";

type Mode = "login" | "register";

const HIGHLIGHTS = [
  {
    icon: Wallet,
    title: "Hitungan pasti",
    text: "Modal, komisi, ongkir, dan retur dihitung sistem — bukan dikira-kira.",
  },
  {
    icon: ShieldCheck,
    title: "Anda yang memutuskan",
    text: "Setiap perubahan harga dan pengiriman notifikasi menunggu persetujuan Anda.",
  },
  {
    icon: Store,
    title: "Terhubung ke Shopee",
    text: "Tarik data penjualan dan perbarui harga toko setelah usulan disetujui.",
  },
];

export default function LoginForm({
  configured,
  nextPath,
}: {
  configured: boolean;
  nextPath: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !configured) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "login") {
        await loginUser(email, password);
        router.replace(nextPath);
        router.refresh();
        return;
      }
      const result = await registerUser(fullName, email, password);
      if (result.requires_confirmation) {
        setInfo(
          "Pendaftaran berhasil. Cek email Anda untuk konfirmasi akun, lalu masuk di sini.",
        );
        setMode("login");
        setPassword("");
        return;
      }
      router.replace(nextPath);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="relative min-h-[125vh] overflow-hidden bg-[#041314] text-white"
      style={{ zoom: 0.8 }}
    >
      <div
        className="pointer-events-none absolute -left-32 top-10 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-24 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#5FD5B6]/15 blur-3xl"
        aria-hidden
      />

      <div className="relative mx-auto grid min-h-[125vh] max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <section className="hidden flex-col justify-center lg:flex">
          <Link href="/" className="inline-flex w-fit items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
              <LabaLoopMark className="h-8 w-8 text-white" />
            </span>
            <LabaLoopLogo className="h-8 w-auto text-white" />
          </Link>
          <h1 className="mt-8 max-w-lg text-4xl font-bold leading-tight tracking-tight">
            Pastikan setiap penjualan benar-benar untung — dari laporan sampai video iklan.
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-slate-300">
            LabaLoop memeriksa laporan penjualan marketplace Anda, menunjukkan produk
            mana yang diam-diam rugi, lalu membantu menjaga harga tetap aman setelah Anda
            setujui.
          </p>
          <div className="mt-10 space-y-4">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#5FD5B6]/30 bg-[#5FD5B6]/10 text-[#5FD5B6]">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="text-sm text-slate-400">{item.text}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5">
              <LabaLoopMark className="h-7 w-7 text-white" />
            </span>
            <LabaLoopLogo className="h-7 w-auto text-white" />
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl backdrop-blur-sm sm:p-8">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/30 p-1">
              {(["login", "register"] as Mode[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => switchMode(item)}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    mode === item
                      ? "bg-[#5FD5B6] text-[#041314] shadow-sm"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {item === "login" ? "Masuk" : "Daftar"}
                </button>
              ))}
            </div>

            <h2 className="mt-6 text-xl font-bold tracking-tight text-white">
              {mode === "login" ? "Selamat datang kembali" : "Buat akun LabaLoop"}
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              {mode === "login"
                ? "Masuk untuk melanjutkan pemeriksaan dan persetujuan."
                : "Akun pertama yang mendaftar otomatis menjadi admin."}
            </p>

            {!configured ? (
              <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-3 text-sm text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  Supabase belum terhubung. Isi{" "}
                  <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  dan{" "}
                  <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">
                    NEXT_PUBLIC_SUPABASE_ANON_KEY
                  </code>{" "}
                  di <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">frontend/.env</code>,
                  lalu jalankan migrasi{" "}
                  <code className="rounded bg-black/30 px-1.5 py-0.5 text-xs">
                    frontend/supabase/migrations/0001_init.sql
                  </code>{" "}
                  di Supabase SQL Editor.
                </span>
              </div>
            ) : null}

            {error ? (
              <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span className="break-words">{error}</span>
              </div>
            ) : null}

            {info ? (
              <div className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-3 text-sm text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span className="break-words">{info}</span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === "register" ? (
                <label className="block text-sm">
                  <span className="font-medium text-slate-300">Nama lengkap</span>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Contoh: Faiz"
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-[#5FD5B6] focus:ring-2 focus:ring-[#5FD5B6]/20"
                  />
                </label>
              ) : null}

              <label className="block text-sm">
                <span className="font-medium text-slate-300">Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nama@toko.id"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-[#5FD5B6] focus:ring-2 focus:ring-[#5FD5B6]/20"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-300">Kata sandi</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-[#5FD5B6] focus:ring-2 focus:ring-[#5FD5B6]/20"
                />
              </label>

              <button
                type="submit"
                disabled={busy || !configured}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#5FD5B6] px-4 py-2.5 text-sm font-bold text-[#041314] shadow-sm transition hover:bg-[#7be0c6] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <ArrowRight className="h-4 w-4" aria-hidden />
                )}
                {mode === "login" ? "Masuk" : "Buat Akun"}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-slate-500">
              {mode === "login" ? (
                <>
                  Belum punya akun?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("register")}
                    className="font-semibold text-[#5FD5B6] hover:underline"
                  >
                    Daftar
                  </button>
                </>
              ) : (
                <>
                  Sudah punya akun?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="font-semibold text-[#5FD5B6] hover:underline"
                  >
                    Masuk
                  </button>
                </>
              )}
            </p>
          </div>

          <p className="mt-5 text-center text-xs text-slate-500">
            <Link href="/" className="hover:text-slate-300">
              ← Kembali ke beranda
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
