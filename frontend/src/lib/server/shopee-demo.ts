// Shopee demo mode: simulasi lokal tanpa kredensial Shopee Open Platform.
// shortcut: data demo tidak merepresentasikan toko sungguhan; ganti ke API live saat kredensial tersedia.
import type { SupabaseClient } from "@supabase/supabase-js";

import { formatIdr, loadDemoSettlementData } from "@/lib/audit/calculator";
import type { ShopeeSalesImportResult } from "@/lib/api";

import { runAuditFromRows } from "./data";
import { HttpError } from "./http";
import { saveShopeeShop, type ShopeeConfig, type SyncCatalogResult } from "./shopee";

export const DEMO_SHOP_ID = 900001;
export const DEMO_SHOP_NAME = "Toko Demo Shopee";
export const DEMO_ORDERS_SCANNED = 10;

export const DEMO_CATALOG: Record<string, number> = {
  "GM-01": 900101,
  "HJ-02": 900102,
  "KM-03": 900103,
  "KR-04": 900104,
  "MK-05": 900105,
};

/** Demo aktif jika SHOPEE_DEMO=true atau kredensial Shopee belum lengkap. */
export function isShopeeDemoMode(
  config: ShopeeConfig | null,
  flag: string | undefined = process.env.SHOPEE_DEMO,
): boolean {
  return (flag ?? "").trim().toLowerCase() === "true" || !config;
}

export async function connectDemoShopee(supabase: SupabaseClient, userId: string): Promise<void> {
  await saveShopeeShop(
    supabase,
    userId,
    DEMO_SHOP_ID,
    {
      access_token: "demo-access-token",
      refresh_token: "demo-refresh-token",
      expire_in: 315_360_000,
      refresh_token_expire_in: 315_360_000,
    },
    { shop_name: DEMO_SHOP_NAME, region: "ID" },
  );
}

export async function syncShopeeCatalogDemo(
  supabase: SupabaseClient,
  userId: string,
): Promise<SyncCatalogResult> {
  const { data: products, error } = await supabase
    .from("products")
    .select("id,sku")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);

  let mapped = 0;
  for (const product of products ?? []) {
    const itemId = DEMO_CATALOG[String(product.sku).trim().toUpperCase()];
    if (!itemId) continue;
    const { error: updateError } = await supabase
      .from("products")
      .update({
        shopee_item_id: itemId,
        shopee_model_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", product.id)
      .eq("user_id", userId);
    if (updateError) throw new Error(updateError.message);
    mapped += 1;
  }

  return { items_scanned: Object.keys(DEMO_CATALOG).length, mapped, unmatched_skus: [] };
}

export async function importShopeeSalesDemo(
  supabase: SupabaseClient,
  userId: string,
  feeRate: number,
  days: number,
): Promise<ShopeeSalesImportResult> {
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate >= 1) {
    throw new HttpError(422, "standard_fee_rate harus berada di antara 0 dan 1 (contoh 0.085 untuk 8,5%).");
  }
  const safeDays = Math.min(15, Math.max(1, Math.trunc(Number(days) || 7)));

  const audit = await runAuditFromRows(supabase, userId, {
    rows: loadDemoSettlementData(),
    filename: `shopee_demo_orders_${safeDays}d.json`,
    channel: "Shopee",
    standardFeeRate: feeRate,
  });

  return { ...audit, orders_scanned: DEMO_ORDERS_SCANNED, shop_name: DEMO_SHOP_NAME };
}

export async function pushShopeePriceDemo(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
  price: number,
): Promise<string> {
  if (!Number.isFinite(price) || price <= 0) return "FAILED: Harga tidak valid.";
  try {
    const { data: shop } = await supabase
      .from("shopee_shops")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!shop) return "FAILED: Toko Shopee belum terhubung.";

    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id")
      .eq("user_id", userId)
      .eq("sku", sku)
      .maybeSingle();
    if (productError) throw new Error(productError.message);
    if (!product) return `FAILED: Produk ${sku} tidak ditemukan.`;

    const { error: updateError } = await supabase
      .from("products")
      .update({ current_price: price, updated_at: new Date().toISOString() })
      .eq("id", product.id)
      .eq("user_id", userId);
    if (updateError) throw new Error(updateError.message);

    return `SUCCESS: Harga Shopee ${sku} diubah ke ${formatIdr(price)} (demo).`;
  } catch (error) {
    return `FAILED: ${error instanceof Error ? error.message : String(error)}`;
  }
}
