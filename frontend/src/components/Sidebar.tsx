"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Clapperboard,
  Globe,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  ScrollText,
  ShieldCheck,
  Store,
  Users,
  X,
} from "lucide-react";

import { LabaLoopMark } from "@/components/LabaLoopLogo";
import { logoutUser, type AuthUser } from "@/lib/api";

const MAIN_NAV_ITEMS = [
  { href: "/dashboard", label: "Dasbor", icon: LayoutDashboard },
  { href: "/hitl", label: "Persetujuan", icon: ShieldCheck },
  { href: "/products", label: "Produk", icon: Package },
  { href: "/video", label: "Video Iklan", icon: Clapperboard },
  { href: "/logs", label: "Riwayat", icon: ScrollText },
];

const SECONDARY_NAV_ITEMS = [
  { href: "/shopee", label: "Toko Shopee", icon: Store },
  { href: "/internal-web", label: "Situs Web Toko", icon: Globe },
];

export default function Sidebar({ user }: { user: AuthUser }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const secondaryItems = user.role === "admin"
    ? [...SECONDARY_NAV_ITEMS, { href: "/admin", label: "Pengguna", icon: Users }]
    : SECONDARY_NAV_ITEMS;

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logoutUser();
    } catch {
      // Session may already be gone; still send the user to login.
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      {/* Mobile menu trigger (floating, no top header) */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-[13px] font-medium text-slate-700 shadow-lg transition hover:bg-slate-50 lg:hidden"
        aria-label="Buka menu navigasi"
      >
        <Menu className="h-4 w-4" aria-hidden />
        Menu
      </button>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[240px] flex-col border-r border-slate-200/80 bg-white transition-transform duration-200 ease-out lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Navigasi samping"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-4">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#061A1C] shadow-sm">
              <LabaLoopMark className="h-7 w-7 text-white" />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-slate-900">
                LabaLoop
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Cek untung sebelum live
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 lg:hidden"
            aria-label="Tutup menu navigasi"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <nav
          className="flex-1 overflow-y-auto px-3 pt-1 pb-20 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]"
          aria-label="Navigasi utama"
        >
          <p className="mt-5 mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Menu Utama
          </p>
          <div className="space-y-0.5">
            {MAIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition ${
                    active
                      ? "bg-emerald-50 text-emerald-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </div>

          <p className="mt-5 mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Fitur Sampingan
          </p>
          <div className="space-y-0.5">
            {secondaryItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>

        <div className="border-t border-slate-200/80 bg-white p-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#061A1C] text-xs font-bold text-white">
              {(user.full_name || user.email || "?").slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-800">
                {user.full_name || user.email}
              </p>
              <p className="flex items-center gap-1.5 truncate text-[11px] text-slate-500">
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    user.role === "admin"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {user.role === "admin" ? "Admin" : "Pengguna"}
                </span>
                <span className="truncate">{user.email}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 disabled:opacity-60"
              title="Keluar"
              aria-label="Keluar dari akun"
            >
              {loggingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <LogOut className="h-4 w-4" aria-hidden />
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
