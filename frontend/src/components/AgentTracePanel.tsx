import {
  Activity,
  Bot,
  Calculator,
  CheckCircle2,
  CircleAlert,
  Loader2,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";

import type { AgentTraceStep } from "@/lib/api";
import { statusLabel } from "@/lib/format";

interface AgentTracePanelProps {
  trace: AgentTraceStep[];
  loading?: boolean;
}

function statusTone(status: string): string {
  const upper = status.toUpperCase();
  if (upper.includes("PENDING")) return "border-amber-200 bg-amber-50 text-amber-700";
  if (upper.includes("ERROR") || upper.includes("FAIL")) return "border-rose-200 bg-rose-50 text-rose-700";
  if (upper.includes("FALLBACK") || upper.includes("WARN") || upper.includes("NO_RESPONSE")) {
    return "border-orange-200 bg-orange-50 text-orange-700";
  }
  if (upper === "RUNNING") return "border-sky-200 bg-sky-50 text-sky-700";
  return "border-emerald-200 bg-emerald-50 text-emerald-700";
}

function toolLabel(tool: string): string {
  const labels: Record<string, string> = {
    get_products_by_skus: "Cek modal & stok produk",
    get_margin_healthy_companions: "Cari produk pendamping untuk paket hemat",
    create_hitl_proposal: "Simpan usulan untuk persetujuan",
    get_pending_proposals: "Cek usulan yang menunggu",
    sync_internal_web_item: "Perbarui situs web toko",
  };
  return labels[tool] ?? statusLabel(tool);
}

function actorIcon(actor: string) {
  if (actor === "DETERMINISTIC_ENGINE") return <Calculator className="h-4 w-4" aria-hidden />;
  if (actor === "ADK_MCP_TOOL") return <Wrench className="h-4 w-4" aria-hidden />;
  if (actor === "ADK_AGENT" || actor === "KENARI_MODEL" || actor === "AI_AGENT") {
    return <Bot className="h-4 w-4" aria-hidden />;
  }
  if (actor.includes("FALLBACK")) return <ShieldAlert className="h-4 w-4" aria-hidden />;
  return <Activity className="h-4 w-4" aria-hidden />;
}

export default function AgentTracePanel({ trace, loading = false }: AgentTracePanelProps) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Langkah Pemeriksaan</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Lihat apa yang dilakukan sistem, langkah demi langkah
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Activity className="h-3.5 w-3.5" aria-hidden />
          )}
          {loading ? "Berjalan" : `${trace.length} langkah`}
        </span>
      </div>

      {loading && trace.length === 0 ? (
        <div className="mt-4 space-y-2">
          <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-14 animate-pulse rounded-xl bg-slate-100" />
          <p className="pt-1 text-xs text-slate-500">
            Sedang memeriksa laporan dan meminta saran asisten AI (maks. 20 detik, lalu pakai saran cadangan).
          </p>
        </div>
      ) : trace.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
          Belum ada pemeriksaan. Unggah laporan pencairan atau pakai data simulasi demo.
        </div>
      ) : (
        <ol className="mt-4 space-y-3">
          {trace.map((step) => (
            <li
              key={`${step.step}-${step.actor}-${step.tool || step.action || ""}`}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-slate-600 shadow-sm ring-1 ring-slate-200">
                  {actorIcon(step.actor)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {step.step}. {statusLabel(step.actor)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${statusTone(step.status)}`}
                    >
                      {step.status.startsWith("SUCCESS") ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden />
                      ) : step.status.startsWith("PENDING") ? (
                        <CircleAlert className="h-3 w-3" aria-hidden />
                      ) : step.status.includes("ERROR") || step.status.includes("FAIL") ? (
                        <XCircle className="h-3 w-3" aria-hidden />
                      ) : (
                        <CircleAlert className="h-3 w-3" aria-hidden />
                      )}
                      {statusLabel(step.status)}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-sm font-medium text-slate-800">
                    {step.tool ? toolLabel(step.tool) : statusLabel(step.action || step.actor)}
                  </p>
                  {step.tool ? (
                    <p className="text-xs text-slate-400">{step.tool}</p>
                  ) : step.action ? (
                    <p className="text-xs text-slate-500">{statusLabel(step.action)}</p>
                  ) : null}
                  {step.args && Object.keys(step.args).length > 0 ? (
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900/95 px-2.5 py-2 text-[11px] leading-relaxed text-slate-100">
                      {JSON.stringify(step.args, null, 2)}
                    </pre>
                  ) : null}
                  {step.detail ? (
                    <p className="mt-1.5 break-words text-xs text-slate-600">{step.detail}</p>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
