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
  ScrollText,
  ShieldCheck,
} from "lucide-react";

import { fetchHealth, type HealthStatus } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/", label: "Dasbor Audit", icon: LayoutDashboard },
  { href: "/hitl", label: "Approval Center", icon: ShieldCheck },
  { href: "/logs", label: "Audit Trail", icon: ScrollText },
];

export default function Navbar() {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState(false);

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
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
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

        <nav className="order-3 flex w-full items-center gap-1 overflow-x-auto md:order-none md:w-auto md:flex-1" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-50 text-emerald-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {item.label}
              </Link>
            );
          })}
          <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" aria-hidden />
          <Link
            href="/internal-web"
            className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
              pathname === "/internal-web"
                ? "bg-slate-900 text-white"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            }`}
            title="Fitur sampingan (opsional)"
          >
            <Globe className="h-4 w-4" aria-hidden />
            Web Internal
            <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
              Opsional
            </span>
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <StatusPill
            icon={<Database className="h-3.5 w-3.5" aria-hidden />}
            label="Database"
            value={
              healthError
                ? "Offline"
                : health
                  ? databaseOk
                    ? "Connected"
                    : "Disconnected"
                  : "Memeriksa…"
            }
            tone={healthError || (health && !databaseOk) ? "red" : databaseOk ? "green" : "slate"}
          />
          <StatusPill
            icon={<Cpu className="h-3.5 w-3.5" aria-hidden />}
            label="AI Agent & MCP"
            value={
              healthError
                ? "Offline"
                : health
                  ? mcpOk
                    ? "Ready"
                    : "Not ready"
                  : "Memeriksa…"
            }
            tone={healthError || (health && !mcpOk) ? "amber" : mcpOk ? "green" : "slate"}
          />
        </div>
      </div>
    </header>
  );
}

function StatusPill({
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
    green: "border-emerald-200 bg-emerald-50 text-emerald-700",
    red: "border-rose-200 bg-rose-50 text-rose-700",
    amber: "border-amber-200 bg-amber-50 text-amber-700",
    slate: "border-slate-200 bg-slate-50 text-slate-600",
  }[tone];
  const dotClass = {
    green: "bg-emerald-500",
    red: "bg-rose-500",
    amber: "bg-amber-500",
    slate: "bg-slate-400",
  }[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${toneClass}`}
      title={`${label}: ${value}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} aria-hidden />
      <span className="hidden sm:inline">{icon}</span>
      <span className="hidden lg:inline">{label}:</span>
      <span className="font-semibold">{value}</span>
    </span>
  );
}
