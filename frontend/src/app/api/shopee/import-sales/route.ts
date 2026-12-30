import { requireAuth } from "@/lib/server/auth";
import { HttpError, readJsonBody, withApi } from "@/lib/server/http";
import { getShopeeConfig } from "@/lib/server/shopee";
import { importShopeeSales } from "@/lib/server/shopee-sales";
import { importShopeeSalesDemo, isShopeeDemoMode } from "@/lib/server/shopee-demo";

export const POST = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const body = await readJsonBody<{ standard_fee_rate?: unknown; days?: unknown }>(request);
  const feeRate = Number(body.standard_fee_rate ?? 0.085);
  const days = Number(body.days ?? 7);
  const config = getShopeeConfig();
  try {
    if (isShopeeDemoMode(config)) return await importShopeeSalesDemo(supabase, user.id, feeRate, days);
    if (!config) {
      throw new HttpError(503, "Integrasi Shopee belum dikonfigurasi (SHOPEE_PARTNER_ID/KEY).");
    }
    return await importShopeeSales(supabase, user.id, config, feeRate, days);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, error instanceof Error ? error.message : "Gagal menarik penjualan Shopee.");
  }
});
