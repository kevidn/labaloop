import { Store } from "lucide-react";

import ShopeePanel from "@/components/ShopeePanel";

export const dynamic = "force-dynamic";

export default async function ShopeePage({
  searchParams,
}: {
  searchParams: Promise<{ connected?: string; error?: string }>;
}) {
  const params = await searchParams;
  const initialNotice = params.error
    ? { tone: "error" as const, text: params.error }
    : params.connected
      ? { tone: "success" as const, text: "Toko Shopee berhasil dihubungkan." }
      : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-700">
          <Store className="h-4 w-4" aria-hidden />
          Integrasi Marketplace
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Toko Shopee
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
          Hubungkan toko Shopee lewat Open Platform resmi, tarik penjualan untuk
          diaudit, petakan SKU, dan kirim harga baru setelah proposal disetujui.
        </p>
      </div>

      <ShopeePanel initialNotice={initialNotice} />
    </div>
  );
}
