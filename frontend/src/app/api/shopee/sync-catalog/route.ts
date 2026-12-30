import { requireAuth } from "@/lib/server/auth";
import { HttpError, withApi } from "@/lib/server/http";
import { getShopeeConfig, syncShopeeCatalog } from "@/lib/server/shopee";
import { isShopeeDemoMode, syncShopeeCatalogDemo } from "@/lib/server/shopee-demo";

export const POST = withApi(async () => {
  const { supabase, user } = await requireAuth();
  const config = getShopeeConfig();
  try {
    if (isShopeeDemoMode(config)) return await syncShopeeCatalogDemo(supabase, user.id);
    if (!config) {
      throw new HttpError(503, "Integrasi Shopee belum dikonfigurasi (SHOPEE_PARTNER_ID/KEY).");
    }
    return await syncShopeeCatalog(supabase, user.id, config);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, error instanceof Error ? error.message : "Gagal menarik katalog Shopee.");
  }
});
