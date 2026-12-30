import { createHmac, timingSafeEqual } from "node:crypto";

export type ShopeeEnv = "sandbox" | "live";

export const SHOPEE_LIVE_BASE = "https://partner.shopeemobile.com";
export const SHOPEE_SANDBOX_BASE = "https://openplatform.sandbox.test-stable.shopee.sg";

export const SHOPEE_PATHS = {
  authPartner: "/api/v2/shop/auth_partner",
  tokenGet: "/api/v2/auth/token/get",
  accessTokenGet: "/api/v2/auth/access_token/get",
  shopInfo: "/api/v2/shop/get_shop_info",
  itemList: "/api/v2/product/get_item_list",
  itemBaseInfo: "/api/v2/product/get_item_base_info",
  modelList: "/api/v2/product/get_model_list",
  updatePrice: "/api/v2/product/update_price",
  orderList: "/api/v2/order/get_order_list",
  orderDetail: "/api/v2/order/get_order_detail",
  escrowDetail: "/api/v2/payment/get_escrow_detail",
} as const;

export function resolveShopeeBaseUrl(env: ShopeeEnv, override?: string | null): string {
  if (override && override.trim()) return override.trim().replace(/\/+$/, "");
  return env === "live" ? SHOPEE_LIVE_BASE : SHOPEE_SANDBOX_BASE;
}

export function signPartner(
  partnerId: number | string,
  partnerKey: string,
  path: string,
  timestamp: number,
): string {
  return createHmac("sha256", partnerKey)
    .update(`${partnerId}${path}${timestamp}`)
    .digest("hex");
}

export function signShop(
  partnerId: number | string,
  partnerKey: string,
  path: string,
  timestamp: number,
  accessToken: string,
  shopId: number | string,
): string {
  return createHmac("sha256", partnerKey)
    .update(`${partnerId}${path}${timestamp}${accessToken}${shopId}`)
    .digest("hex");
}

export function buildShopeeAuthUrl(params: {
  baseUrl: string;
  partnerId: number | string;
  partnerKey: string;
  redirectUrl: string;
  timestamp?: number;
}): string {
  const timestamp = params.timestamp ?? Math.floor(Date.now() / 1000);
  const sign = signPartner(
    params.partnerId,
    params.partnerKey,
    SHOPEE_PATHS.authPartner,
    timestamp,
  );
  const query = new URLSearchParams({
    partner_id: String(params.partnerId),
    timestamp: String(timestamp),
    sign,
    redirect: params.redirectUrl,
  });
  return `${params.baseUrl.replace(/\/+$/, "")}${SHOPEE_PATHS.authPartner}?${query.toString()}`;
}

const STATE_TTL_SECONDS = 15 * 60;

function base64UrlEncode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function stateSignature(userId: string, issuedAt: number, secret: string): string {
  return createHmac("sha256", secret).update(`${userId}.${issuedAt}`).digest("hex");
}

export function createOAuthState(userId: string, secret: string, nowMs = Date.now()): string {
  const issuedAt = Math.floor(nowMs / 1000);
  return base64UrlEncode(`${userId}.${issuedAt}.${stateSignature(userId, issuedAt, secret)}`);
}

export function verifyOAuthState(
  state: string | null | undefined,
  secret: string,
  nowMs = Date.now(),
): { userId: string } | null {
  if (!state) return null;
  try {
    const decoded = Buffer.from(state, "base64url").toString("utf8");
    const firstDot = decoded.indexOf(".");
    const lastDot = decoded.lastIndexOf(".");
    if (firstDot <= 0 || lastDot <= firstDot) return null;
    const userId = decoded.slice(0, firstDot);
    const issuedAt = Number(decoded.slice(firstDot + 1, lastDot));
    const signature = decoded.slice(lastDot + 1);
    if (!Number.isFinite(issuedAt)) return null;
    const age = Math.floor(nowMs / 1000) - issuedAt;
    if (age < 0 || age > STATE_TTL_SECONDS) return null;
    const expected = stateSignature(userId, issuedAt, secret);
    const a = Buffer.from(signature, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return { userId };
  } catch {
    return null;
  }
}
