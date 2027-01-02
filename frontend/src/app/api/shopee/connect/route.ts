import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/server/auth";
import { getShopeeConfig } from "@/lib/server/shopee";
import { connectDemoShopee, isShopeeDemoMode } from "@/lib/server/shopee-demo";
import { buildShopeeAuthUrl, createOAuthState } from "@/lib/shopee/sign";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const config = getShopeeConfig();
  const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/+$/, "");

  if (isShopeeDemoMode(config)) {
    try {
      await connectDemoShopee(supabase, user.id);
      return NextResponse.redirect(new URL("/shopee?connected=1", appOrigin));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Gagal menghubungkan toko demo Shopee.";
      return NextResponse.redirect(
        new URL(`/shopee?error=${encodeURIComponent(message.slice(0, 240))}`, appOrigin),
      );
    }
  }

  const redirectUrl = config!.redirectUrl || `${appOrigin}/api/shopee/callback`;
  const state = createOAuthState(user.id, config!.stateSecret);
  const authUrl = buildShopeeAuthUrl({
    baseUrl: config!.baseUrl,
    partnerId: config!.partnerId,
    partnerKey: config!.partnerKey,
    redirectUrl,
  });

  const response = NextResponse.redirect(authUrl);
  response.cookies.set("shopee_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 15 * 60,
  });
  return response;
});
