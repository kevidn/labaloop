import { requireAuth } from "@/lib/server/auth";
import { HttpError, readJsonBody, withApi } from "@/lib/server/http";
import { getShopeeConfig, pushShopeePriceForUser } from "@/lib/server/shopee";
import { isShopeeDemoMode, pushShopeePriceDemo } from "@/lib/server/shopee-demo";

export const POST = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const body = await readJsonBody<{ sku?: unknown; price?: unknown }>(request);
  const sku = String(body.sku ?? "").trim();
  const price = Number(body.price);
  if (!sku) throw new HttpError(422, "SKU wajib diisi.");
  if (!Number.isFinite(price) || price <= 0) throw new HttpError(422, "Harga harus lebih besar dari 0.");
  const config = getShopeeConfig();
  const status = isShopeeDemoMode(config)
    ? await pushShopeePriceDemo(supabase, user.id, sku, price)
    : await pushShopeePriceForUser(supabase, user.id, sku, price, config);
  return { sku, price, status };
});
