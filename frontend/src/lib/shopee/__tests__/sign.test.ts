import { describe, expect, it } from "vitest";

import {
  buildShopeeAuthUrl,
  createOAuthState,
  resolveShopeeBaseUrl,
  SHOPEE_LIVE_BASE,
  SHOPEE_PATHS,
  SHOPEE_SANDBOX_BASE,
  signPartner,
  signShop,
  verifyOAuthState,
} from "../sign";

describe("Shopee request signing", () => {
  it("signs partner requests with HMAC-SHA256 over partnerId+path+timestamp", () => {
    expect(signPartner(123456, "test-partner-key", SHOPEE_PATHS.authPartner, 1700000000)).toBe(
      "cf285c1fa6f988838a5f051a716736354a8941a3a560fc4836d32d31c98be106",
    );
  });

  it("signs shop requests with access token and shop id", () => {
    expect(
      signShop(123456, "test-partner-key", SHOPEE_PATHS.updatePrice, 1700000000, "access-token", 987654),
    ).toBe("a07d67ded0f2988e4b711b244f0db84a4c289df98ff07f21ac6af068edffc301");
  });

  it("builds the auth URL with query params and matching signature", () => {
    const url = new URL(
      buildShopeeAuthUrl({
        baseUrl: "https://partner.shopeemobile.com/",
        partnerId: 123456,
        partnerKey: "test-partner-key",
        redirectUrl: "http://localhost:3002/api/shopee/callback",
        timestamp: 1700000000,
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe(
      `https://partner.shopeemobile.com${SHOPEE_PATHS.authPartner}`,
    );
    expect(url.searchParams.get("partner_id")).toBe("123456");
    expect(url.searchParams.get("timestamp")).toBe("1700000000");
    expect(url.searchParams.get("redirect")).toBe("http://localhost:3002/api/shopee/callback");
    expect(url.searchParams.get("sign")).toBe(
      signPartner(123456, "test-partner-key", SHOPEE_PATHS.authPartner, 1700000000),
    );
  });

  it("resolves sandbox/live base URLs with optional override", () => {
    expect(resolveShopeeBaseUrl("sandbox")).toBe(SHOPEE_SANDBOX_BASE);
    expect(resolveShopeeBaseUrl("live")).toBe(SHOPEE_LIVE_BASE);
    expect(resolveShopeeBaseUrl("live", "https://custom.example.com/")).toBe(
      "https://custom.example.com",
    );
  });
});

describe("Shopee OAuth state", () => {
  const secret = "state-secret";
  const baseMs = 1_700_000_000_000;

  it("round-trips a valid, non-expired state for the same user", () => {
    const state = createOAuthState("user-1", secret, baseMs);
    expect(verifyOAuthState(state, secret, baseMs + 60_000)).toEqual({ userId: "user-1" });
  });

  it("rejects wrong secret, tampering, expiry and garbage", () => {
    const state = createOAuthState("user-1", secret, baseMs);
    expect(verifyOAuthState(state, "other-secret", baseMs)).toBeNull();
    expect(verifyOAuthState(state.slice(0, -2) + "xx", secret, baseMs)).toBeNull();
    expect(verifyOAuthState(state, secret, baseMs + 16 * 60 * 1000)).toBeNull();
    expect(verifyOAuthState("not-valid-base64!!!", secret, baseMs)).toBeNull();
    expect(verifyOAuthState("", secret, baseMs)).toBeNull();
    expect(verifyOAuthState(null, secret, baseMs)).toBeNull();
  });

  it("rejects states issued in the future", () => {
    const state = createOAuthState("user-1", secret, baseMs);
    expect(verifyOAuthState(state, secret, baseMs - 5_000)).toBeNull();
  });
});
