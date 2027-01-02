import { ChevronRight, Flame, TrendingUp } from "lucide-react";

import type { AuditItem } from "@/lib/api";
import { formatNumber, formatPercent, formatRupiah } from "@/lib/format";

interface AuditSkuTableProps {
  items: AuditItem[];
  onSelect?: (item: AuditItem) => void;
}

export default function AuditSkuTable({ items, onSelect }: AuditSkuTableProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
        Belum ada data. Muat data simulasi demo atau unggah laporan pencairan (.csv/.json) untuk mulai memeriksa.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Produk</th>
              <th className="px-4 py-3 text-right">Jumlah</th>
              <th className="px-4 py-3 text-right">Harga Jual</th>
              <th className="px-4 py-3 text-right">Modal Dasar</th>
              <th className="px-4 py-3 text-right">Komisi (dipotong / wajar)</th>
              <th className="px-4 py-3 text-right">Ongkir + Retur</th>
              <th className="px-4 py-3 text-right">Laba Bersih Sebenarnya</th>
              <th className="px-4 py-3 text-right">Sisa Untung</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-2 py-3" aria-label="Detail" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const isLoss = item.status === "MARGIN_TIDAK_SEHAT";
              return (
                <tr
                  key={item.sku}
                  onClick={() => onSelect?.(item)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect?.(item);
                    }
                  }}
                  tabIndex={onSelect ? 0 : undefined}
                  className={`transition ${
                    onSelect ? "cursor-pointer" : ""
                  } ${isLoss ? "bg-rose-50/50 hover:bg-rose-50" : "hover:bg-slate-50"}`}
                >
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="font-semibold text-slate-900">{item.sku}</div>
                    <div className="max-w-[190px] truncate text-xs text-slate-500" title={item.name || ""}>
                      {item.name || "-"}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                    {formatNumber(item.qty)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                    {formatRupiah(item.current_price ?? item.gross_sales / Math.max(item.qty, 1))}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                    {formatRupiah(item.hpp_base ?? 0)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                    <div>{formatRupiah(item.platform_fee_actual)}</div>
                    <div className="text-xs text-slate-400">
                      seharusnya {formatRupiah(item.platform_fee_expected)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                    <div>{formatRupiah(item.shipping_diff + item.return_cost)}</div>
                    <div className="text-xs text-slate-400">
                      {formatRupiah(item.shipping_diff)} + {formatRupiah(item.return_cost)}
                    </div>
                  </td>
                  <td
                    className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                      item.net_profit <= 0 ? "text-rose-600" : "text-slate-900"
                    }`}
                  >
                    {formatRupiah(item.net_profit)}
                    {item.cash_leak > 0 ? (
                      <div className="text-xs font-medium text-orange-600">
                        selisih {formatRupiah(item.cash_leak)}
                      </div>
                    ) : null}
                  </td>
                  <td
                    className={`whitespace-nowrap px-4 py-3 text-right tabular-nums ${
                      item.margin_pct < 5 ? "font-semibold text-rose-600" : "text-slate-700"
                    }`}
                  >
                    {formatPercent(item.margin_pct)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        isLoss
                          ? "bg-rose-100 text-rose-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {isLoss ? (
                        <Flame className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <TrendingUp className="h-3.5 w-3.5" aria-hidden />
                      )}
                      {isLoss ? "Margin Tidak Sehat" : "Margin Sehat"}
                    </span>
                  </td>
                  <td className="px-2 py-3 text-slate-400">
                    {onSelect ? <ChevronRight className="h-4 w-4" aria-hidden /> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500">
        Klik baris produk untuk melihat rincian perhitungan &amp; saran. Produk berstatus{" "}
        <span className="font-semibold text-rose-600">Margin Tidak Sehat</span> jika laba bersih ≤ Rp0 atau sisa untung di bawah 5%.
      </div>
    </div>
  );
}
