import { requireAuth } from "@/lib/server/auth";
import { throwDbError, withApi } from "@/lib/server/http";
import { getShopeeConfig } from "@/lib/server/shopee";
import { isShopeeDemoMode } from "@/lib/server/shopee-demo";

export const dynamic = "force-dynamic";

export const GET = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const config = getShopeeConfig();
  const demo = isShopeeDemoMode(config);
  const env = config?.env ?? ((process.env.SHOPEE_ENV || "sandbox").toLowerCase() === "live" ? "live" : "sandbox");
  const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/+$/, "");
  const redirectUrl = config ? config.redirectUrl || `${appOrigin}/api/shopee/callback` : `${appOrigin}/api/shopee/callback`;

  const { data, error } = await supabase
    .from("shopee_shops")
    .select("shop_id,shop_name,region,connected_at,access_token_expires_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throwDbError(error, "Gagal memuat status toko Shopee.");
  const shop = data as Record<string, unknown> | null;

  const missing: string[] = [];
  if (!demo) {
    if (!(process.env.SHOPEE_PARTNER_ID || "").trim()) missing.push("SHOPEE_PARTNER_ID");
    if (!(process.env.SHOPEE_PARTNER_KEY || "").trim()) missing.push("SHOPEE_PARTNER_KEY");
  }

  return {
    configured: demo || Boolean(config),
    demo,
    connected: Boolean(shop),
    env,
    sandbox: env !== "live",
    shop_id: shop ? Number(shop.shop_id) : null,
    shop_name: shop ? String(shop.shop_name || "") : null,
    region: shop ? String(shop.region || "") : null,
    connected_at: shop?.connected_at ? String(shop.connected_at) : null,
    expires_at: shop?.access_token_expires_at ? String(shop.access_token_expires_at) : null,
    redirect_url: demo ? null : redirectUrl,
    missing,
  };
});
