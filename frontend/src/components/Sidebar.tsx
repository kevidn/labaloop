"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  Cpu,
  Database,
  Globe,
  LayoutDashboard,
  Menu,
  ScrollText,
  ShieldCheck,
  X,
} from "lucide-react";

import { fetchHealth, type HealthStatus } from "@/lib/api";

const MAIN_NAV_ITEMS = [
  { href: "/", label: "Dasbor Audit", icon: LayoutDashboard },
  { href: "/hitl", label: "Approval Center", icon: ShieldCheck },
  { href: "/logs", label: "Audit Trail", icon: ScrollText },
];

const SECONDARY_NAV_ITEMS = [
  { href: "/internal-web", label: "Web Internal", icon: Globe },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    let active = true;
    async function loadHealth() {
      try {
        const data = await fetchHealth();
        if (!active) return;
        setHealth(data);
        setHealthError(false);
      } catch {
        if (!active) return;
        setHealth(null);
        setHealthError(true);
      }
    }
    loadHealth();
    const timer = setInterval(loadHealth, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const databaseOk = health?.database === "connected";
  const mcpOk = health?.mcp_server === "ready";

  return (
    <>
      {/* Mobile menu trigger (replaces the old top header) */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        className="fixed left-4 top-4 z-40 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 lg:hidden"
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
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 ease-out lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Navigasi samping"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <Activity className="h-5 w-5" aria-hidden />
            </span>
            <span className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-slate-900">
                LabaLoop
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Settlement → Live Guardrail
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

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Navigasi utama">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            Menu Utama
          </p>
          <div className="space-y-1">
            {MAIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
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

          <div className="my-4 h-px bg-slate-100" aria-hidden />

          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            Fitur Sampingan
          </p>
          <div className="space-y-1">
            {SECONDARY_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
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

        <div className="space-y-2.5 border-t border-slate-100 px-4 py-4">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            Status Sistem
          </p>
          <StatusRow
            icon={<Database className="h-4 w-4" aria-hidden />}
            label="Basis Data"
            value={
              healthError
                ? "Gagal terhubung"
                : health
                  ? databaseOk
                    ? "Terhubung"
                    : "Terputus"
                  : "Memeriksa…"
            }
            tone={healthError || (health && !databaseOk) ? "red" : databaseOk ? "green" : "slate"}
          />
          <StatusRow
            icon={<Cpu className="h-4 w-4" aria-hidden />}
            label="Agen AI & MCP"
            value={
              healthError
                ? "Gagal terhubung"
                : health
                  ? mcpOk
                    ? "Siap"
                    : "Belum siap"
                  : "Memeriksa…"
            }
            tone={healthError || (health && !mcpOk) ? "amber" : mcpOk ? "green" : "slate"}
          />
          <p className="pt-1 text-[10px] text-slate-400">Data sintetis · v0.1.0</p>
        </div>
      </aside>
    </>
  );
}

function StatusRow({
  icon,
  label,
  value,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone: "green" | "red" | "amber" | "slate";
}) {
  const toneClass = {
    green: "text-emerald-700",
    red: "text-rose-700",
    amber: "text-amber-700",
    slate: "text-slate-500",
  }[tone];
  const dotClass = {
    green: "bg-emerald-500",
    red: "bg-rose-500",
    amber: "bg-amber-500",
    slate: "bg-slate-300",
  }[tone];

  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
      <span className="text-slate-500">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-slate-500">{label}</p>
        <p className={`flex items-center gap-1.5 text-xs font-semibold ${toneClass}`}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden />
          {value}
        </p>
      </div>
    </div>
  );
}
