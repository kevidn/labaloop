import { NextResponse, type NextRequest } from "next/server";

import {
  exchangeShopeeCode,
  fetchShopeeShopInfo,
  getShopeeConfig,
  saveShopeeShop,
} from "@/lib/server/shopee";
import { verifyOAuthState } from "@/lib/shopee/sign";
import { getAuthContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function appOrigin(request: NextRequest): string {
  return (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/+$/, "");
}

function redirectShopee(request: NextRequest, query: string): NextResponse {
  const response = NextResponse.redirect(new URL(`/shopee?${query}`, appOrigin(request)));
  response.cookies.set("shopee_oauth_state", "", { path: "/", maxAge: 0 });
  return response;
}

export async function GET(request: NextRequest) {
  const config = getShopeeConfig();
  if (!config) {
    return redirectShopee(request, `error=${encodeURIComponent("Integrasi Shopee belum dikonfigurasi.")}`);
  }

  const params = request.nextUrl.searchParams;
  if (params.get("error")) {
    return redirectShopee(request, `error=${encodeURIComponent(params.get("error") || "Otorisasi Shopee dibatalkan.")}`);
  }
  const code = params.get("code") || "";
  const shopId = Number(params.get("shop_id") || 0);
  if (!code || !Number.isFinite(shopId) || shopId <= 0) {
    return redirectShopee(request, `error=${encodeURIComponent("Callback Shopee tidak lengkap (code/shop_id tidak ada).")}`);
  }

  const ctx = await getAuthContext();
  if (!ctx.configured) {
    return redirectShopee(request, `error=${encodeURIComponent("Supabase belum dikonfigurasi.")}`);
  }
  if (!ctx.supabase || !ctx.user) {
    return NextResponse.redirect(new URL("/login", appOrigin(request)));
  }

  const state = request.cookies.get("shopee_oauth_state")?.value;
  const verified = verifyOAuthState(state, config.stateSecret);
  if (!verified || verified.userId !== ctx.user.id) {
    return redirectShopee(request, `error=${encodeURIComponent("State OAuth Shopee tidak valid atau kedaluwarsa. Ulangi koneksi toko.")}`);
  }

  try {
    const tokens = await exchangeShopeeCode(config, code, shopId);
    const info = await fetchShopeeShopInfo(config, tokens.access_token, shopId);
    await saveShopeeShop(ctx.supabase, ctx.user.id, shopId, tokens, info);
    return redirectShopee(request, "connected=1");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal menghubungkan toko Shopee.";
    return redirectShopee(request, `error=${encodeURIComponent(message.slice(0, 240))}`);
  }
}
