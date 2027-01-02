import type { SupabaseClient } from "@supabase/supabase-js";

import { formatIdr } from "@/lib/audit/calculator";
import {
  SHOPEE_PATHS,
  resolveShopeeBaseUrl,
  signPartner,
  signShop,
  type ShopeeEnv,
} from "@/lib/shopee/sign";

export interface ShopeeConfig {
  partnerId: number;
  partnerKey: string;
  env: ShopeeEnv;
  baseUrl: string;
  redirectUrl: string | null;
  stateSecret: string;
}

export interface ShopeeShopRow {
  id: number;
  user_id: string;
  shop_id: number;
  shop_name: string;
  region: string;
  access_token: string;
  refresh_token: string;
  access_token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  connected_at: string;
  updated_at: string;
}

export function getShopeeConfig(): ShopeeConfig | null {
  const partnerIdRaw = (process.env.SHOPEE_PARTNER_ID || "").trim();
  const partnerKey = (process.env.SHOPEE_PARTNER_KEY || "").trim();
  if (!partnerIdRaw || !partnerKey) return null;
  const partnerId = Number(partnerIdRaw);
  if (!Number.isFinite(partnerId)) return null;
  const env: ShopeeEnv = (process.env.SHOPEE_ENV || "sandbox").trim().toLowerCase() === "live" ? "live" : "sandbox";
  return {
    partnerId,
    partnerKey,
    env,
    baseUrl: resolveShopeeBaseUrl(env, process.env.SHOPEE_API_BASE),
    redirectUrl: (process.env.SHOPEE_REDIRECT_URL || "").trim() || null,
    stateSecret: (process.env.SHOPEE_STATE_SECRET || partnerKey).trim(),
  };
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : value == null ? fallback : String(value);
}

function num(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function parseShopeeResponse(response: Response, path: string): Promise<Record<string, unknown>> {
  let payload: Record<string, unknown> = {};
  try {
    payload = asRecord(await response.json());
  } catch {
    throw new Error(`Shopee ${path}: respons bukan JSON (HTTP ${response.status}).`);
  }
  const error = text(payload.error);
  if (!response.ok || error) {
    const message = text(payload.message) || error || `HTTP ${response.status}`;
    throw new Error(`Shopee ${path}: ${message}`);
  }
  return payload;
}

export async function shopeePartnerPost(
  config: ShopeeConfig,
  path: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const timestamp = nowSeconds();
  const sign = signPartner(config.partnerId, config.partnerKey, path, timestamp);
  const url = new URL(`${config.baseUrl}${path}`);
  url.searchParams.set("partner_id", String(config.partnerId));
  url.searchParams.set("timestamp", String(timestamp));
  url.searchParams.set("sign", sign);
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, partner_id: config.partnerId }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  return parseShopeeResponse(response, path);
}

export async function shopeeShopRequest(
  config: ShopeeConfig,
  path: string,
  accessToken: string,
  shopId: number,
  options: { params?: Record<string, string | number>; body?: Record<string, unknown> } = {},
): Promise<Record<string, unknown>> {
  const timestamp = nowSeconds();
  const sign = signShop(config.partnerId, config.partnerKey, path, timestamp, accessToken, shopId);
  const url = new URL(`${config.baseUrl}${path}`);
  url.searchParams.set("partner_id", String(config.partnerId));
  url.searchParams.set("timestamp", String(timestamp));
  url.searchParams.set("access_token", accessToken);
  url.searchParams.set("shop_id", String(shopId));
  url.searchParams.set("sign", sign);
  for (const [key, value] of Object.entries(options.params ?? {})) {
    url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, {
    method: options.body ? "POST" : "GET",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  return parseShopeeResponse(response, path);
}

interface TokenPayload {
  access_token: string;
  refresh_token: string;
  expire_in: number;
  refresh_token_expire_in: number | null;
}

function parseTokenPayload(payload: Record<string, unknown>): TokenPayload {
  const accessToken = text(payload.access_token);
  const refreshToken = text(payload.refresh_token);
  if (!accessToken || !refreshToken) {
    throw new Error("Shopee tidak mengembalikan access_token/refresh_token.");
  }
  const refreshExpireRaw = payload.refresh_token_expire_in;
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expire_in: num(payload.expire_in ?? payload.expires_in, 14_400),
    refresh_token_expire_in: refreshExpireRaw == null ? null : num(refreshExpireRaw),
  };
}

export async function exchangeShopeeCode(
  config: ShopeeConfig,
  code: string,
  shopId: number,
): Promise<TokenPayload> {
  const payload = await shopeePartnerPost(config, SHOPEE_PATHS.tokenGet, {
    code,
    shop_id: shopId,
  });
  return parseTokenPayload(payload);
}

export async function refreshShopeeToken(
  config: ShopeeConfig,
  refreshToken: string,
  shopId: number,
): Promise<TokenPayload> {
  const payload = await shopeePartnerPost(config, SHOPEE_PATHS.accessTokenGet, {
    refresh_token: refreshToken,
    shop_id: shopId,
  });
  return parseTokenPayload(payload);
}

export async function fetchShopeeShopInfo(
  config: ShopeeConfig,
  accessToken: string,
  shopId: number,
): Promise<{ shop_name: string; region: string }> {
  try {
    const payload = await shopeeShopRequest(config, SHOPEE_PATHS.shopInfo, accessToken, shopId);
    const response = asRecord(payload.response);
    return {
      shop_name: text(response.shop_name || response.name, `Shopee Shop ${shopId}`),
      region: text(response.region || response.country),
    };
  } catch {
    // get_shop_info needs its own module permission; connection can still work without it.
    return { shop_name: `Shopee Shop ${shopId}`, region: "" };
  }
}

export async function listShopeeShops(
  supabase: SupabaseClient,
  userId: string,
): Promise<ShopeeShopRow | null> {
  const { data, error } = await supabase
    .from("shopee_shops")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    ...data,
    id: num(data.id),
    shop_id: num(data.shop_id),
    shop_name: text(data.shop_name),
    region: text(data.region),
    access_token: text(data.access_token),
    refresh_token: text(data.refresh_token),
    access_token_expires_at: data.access_token_expires_at ?? null,
    refresh_token_expires_at: data.refresh_token_expires_at ?? null,
    connected_at: text(data.connected_at),
    updated_at: text(data.updated_at),
  } as ShopeeShopRow;
}

export async function saveShopeeShop(
  supabase: SupabaseClient,
  userId: string,
  shopId: number,
  tokens: TokenPayload,
  shopInfo: { shop_name: string; region: string },
): Promise<void> {
  const nowMs = Date.now();
  const accessExpires = new Date(nowMs + tokens.expire_in * 1000).toISOString();
  const refreshExpires = tokens.refresh_token_expire_in
    ? new Date(nowMs + tokens.refresh_token_expire_in * 1000).toISOString()
    : new Date(nowMs + 30 * 24 * 3600 * 1000).toISOString();
  const { error } = await supabase.from("shopee_shops").upsert(
    {
      user_id: userId,
      shop_id: shopId,
      shop_name: shopInfo.shop_name,
      region: shopInfo.region,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      access_token_expires_at: accessExpires,
      refresh_token_expires_at: refreshExpires,
      connected_at: new Date(nowMs).toISOString(),
      updated_at: new Date(nowMs).toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
}

/** Returns a valid access token, refreshing it when it expires within 5 minutes. */
export async function ensureShopeeAccessToken(
  supabase: SupabaseClient,
  userId: string,
  config: ShopeeConfig,
): Promise<{ shop: ShopeeShopRow; accessToken: string }> {
  const shop = await listShopeeShops(supabase, userId);
  if (!shop) throw new Error("Toko Shopee belum terhubung.");
  const expiresAtMs = shop.access_token_expires_at ? Date.parse(shop.access_token_expires_at) : 0;
  if (expiresAtMs && expiresAtMs - Date.now() > 5 * 60 * 1000) {
    return { shop, accessToken: shop.access_token };
  }
  const tokens = await refreshShopeeToken(config, shop.refresh_token, shop.shop_id);
  const nowMs = Date.now();
  const update = {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    access_token_expires_at: new Date(nowMs + tokens.expire_in * 1000).toISOString(),
    refresh_token_expires_at: tokens.refresh_token_expire_in
      ? new Date(nowMs + tokens.refresh_token_expire_in * 1000).toISOString()
      : shop.refresh_token_expires_at,
    updated_at: new Date(nowMs).toISOString(),
  };
  const { error } = await supabase.from("shopee_shops").update(update).eq("user_id", userId);
  if (error) throw new Error(error.message);
  return { shop: { ...shop, ...update }, accessToken: tokens.access_token };
}

export async function updateShopeePrice(
  config: ShopeeConfig,
  accessToken: string,
  shopId: number,
  itemId: number,
  modelId: number | null,
  price: number,
): Promise<Record<string, unknown>> {
  const priceEntry: Record<string, unknown> = { original_price: price };
  if (modelId && modelId > 0) priceEntry.model_id = modelId;
  const payload = await shopeeShopRequest(config, SHOPEE_PATHS.updatePrice, accessToken, shopId, {
    body: { item_id: itemId, price_list: [priceEntry] },
  });
  const response = asRecord(payload.response);
  const failureList = asArray(response.failure_list);
  if (failureList.length > 0) {
    const first = asRecord(failureList[0]);
    throw new Error(text(first.failed_reason || first.message || first.reason, "update_price ditolak Shopee"));
  }
  return response;
}

/** Updates one Shopee listing price using the user's connected shop + mapped product row. */
export async function pushShopeePriceForUser(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
  price: number,
  config: ShopeeConfig | null = getShopeeConfig(),
): Promise<string> {
  if (!Number.isFinite(price) || price <= 0) return "FAILED: Harga tidak valid.";
  if (!config) return "FAILED: Integrasi Shopee belum dikonfigurasi (SHOPEE_PARTNER_ID/KEY).";
  try {
    const shop = await listShopeeShops(supabase, userId);
    if (!shop) return "FAILED: Toko Shopee belum terhubung.";
    const { data: product, error } = await supabase
      .from("products")
      .select("sku,shopee_item_id,shopee_model_id")
      .eq("user_id", userId)
      .eq("sku", sku)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!product) return `FAILED: Produk ${sku} tidak ditemukan.`;
    if (!product.shopee_item_id) {
      return `FAILED: SKU ${sku} belum dipetakan ke item Shopee. Jalankan "Tarik Katalog Shopee" dulu.`;
    }
    const { accessToken } = await ensureShopeeAccessToken(supabase, userId, config);
    await updateShopeePrice(
      config,
      accessToken,
      shop.shop_id,
      num(product.shopee_item_id),
      product.shopee_model_id == null ? null : num(product.shopee_model_id),
      price,
    );
    await supabase
      .from("products")
      .update({ current_price: price, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("sku", sku);
    return `SUCCESS: Harga Shopee ${sku} diubah ke ${formatIdr(price)}.`;
  } catch (error) {
    return `FAILED: ${error instanceof Error ? error.message : String(error)}`;
  }
}

export interface SyncCatalogResult {
  items_scanned: number;
  mapped: number;
  unmatched_skus: string[];
}

/** Pulls the shop catalog and maps Shopee item/model SKUs to local product SKUs. */
export async function syncShopeeCatalog(
  supabase: SupabaseClient,
  userId: string,
  config: ShopeeConfig,
): Promise<SyncCatalogResult> {
  const { shop, accessToken } = await ensureShopeeAccessToken(supabase, userId, config);

  const { data: localProducts, error: productError } = await supabase
    .from("products")
    .select("id,sku")
    .eq("user_id", userId);
  if (productError) throw new Error(productError.message);
  const localBySku = new Map<string, { id: number; sku: string }>();
  for (const product of localProducts ?? []) {
    localBySku.set(String(product.sku).trim().toLowerCase(), { id: num(product.id), sku: String(product.sku) });
  }

  const itemIds: number[] = [];
  let offset = 0;
  for (let page = 0; page < 2; page += 1) {
    const payload = await shopeeShopRequest(config, SHOPEE_PATHS.itemList, accessToken, shop.shop_id, {
      params: { page_size: 50, offset, item_status: "NORMAL" },
    });
    const response = asRecord(payload.response);
    const items = asArray(response.item);
    for (const raw of items) {
      const item = asRecord(raw);
      const itemId = num(item.item_id);
      if (itemId > 0) itemIds.push(itemId);
    }
    const hasNext = Boolean(response.hasNextPage ?? response.has_next_page);
    offset = num(response.nextOffset ?? response.next_offset, offset + items.length);
    if (!hasNext || items.length === 0) break;
  }

  const unmatched = new Set<string>();
  let mapped = 0;
  const baseInfo: Record<string, unknown>[] = [];
  for (let i = 0; i < itemIds.length; i += 50) {
    const chunk = itemIds.slice(i, i + 50);
    const payload = await shopeeShopRequest(config, SHOPEE_PATHS.itemBaseInfo, accessToken, shop.shop_id, {
      params: { item_id_list: chunk.join(",") },
    });
    baseInfo.push(...asArray(asRecord(payload.response).item_list).map(asRecord));
  }

  for (const item of baseInfo) {
    const itemId = num(item.item_id);
    const hasModel = Boolean(item.has_model);
    const itemSku = text(item.item_sku).trim();
    const priceInfo = asRecord(asArray(item.price_info)[0]);
    const shopeePrice = num(priceInfo.current_price ?? priceInfo.original_price);

    if (!hasModel) {
      const local = localBySku.get(itemSku.toLowerCase());
      if (!local) {
        if (itemSku) unmatched.add(itemSku);
        continue;
      }
      const update: Record<string, unknown> = {
        shopee_item_id: itemId,
        shopee_model_id: null,
        updated_at: new Date().toISOString(),
      };
      if (shopeePrice > 0) update.current_price = shopeePrice;
      const { error } = await supabase.from("products").update(update).eq("id", local.id);
      if (error) throw new Error(error.message);
      mapped += 1;
      continue;
    }

    const modelPayload = await shopeeShopRequest(config, SHOPEE_PATHS.modelList, accessToken, shop.shop_id, {
      params: { item_id: itemId },
    });
    const modelResponse = asRecord(modelPayload.response);
    const models = asArray(modelResponse.model_list ?? modelResponse.model);
    for (const rawModel of models) {
      const model = asRecord(rawModel);
      const modelSku = text(model.model_sku).trim();
      const local = localBySku.get(modelSku.toLowerCase());
      if (!local) {
        if (modelSku) unmatched.add(modelSku);
        continue;
      }
      const modelPriceInfo = asRecord(asArray(model.price_info)[0]);
      const modelPrice = num(modelPriceInfo.current_price ?? modelPriceInfo.original_price);
      const update: Record<string, unknown> = {
        shopee_item_id: itemId,
        shopee_model_id: num(model.model_id),
        updated_at: new Date().toISOString(),
      };
      if (modelPrice > 0) update.current_price = modelPrice;
      const { error } = await supabase.from("products").update(update).eq("id", local.id);
      if (error) throw new Error(error.message);
      mapped += 1;
    }
  }

  return {
    items_scanned: baseInfo.length,
    mapped,
    unmatched_skus: Array.from(unmatched).slice(0, 50),
  };
}
