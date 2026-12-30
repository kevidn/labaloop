import { describe, expect, it } from "vitest";

import { DEMO_CATALOG, isShopeeDemoMode, pushShopeePriceDemo } from "../shopee-demo";

const config = {
  partnerId: 1,
  partnerKey: "k",
  env: "sandbox" as const,
  baseUrl: "",
  redirectUrl: null,
  stateSecret: "k",
};

describe("isShopeeDemoMode", () => {
  it("demo saat config null (kredensial kosong)", () => {
    expect(isShopeeDemoMode(null, "")).toBe(true);
  });

  it("flag SHOPEE_DEMO=true menang atas kredensial lengkap (case/whitespace-tolerant)", () => {
    expect(isShopeeDemoMode(config, " TRUE ")).toBe(true);
  });

  it("flag false dan undefined tidak mengaktifkan demo", () => {
    expect(isShopeeDemoMode(config, "false")).toBe(false);
    expect(isShopeeDemoMode(config, undefined)).toBe(false);
  });
});

describe("DEMO_CATALOG", () => {
  it("memetakan tepat 5 SKU seed dengan item ID unik", () => {
    expect(Object.keys(DEMO_CATALOG)).toEqual(["GM-01", "HJ-02", "KM-03", "KR-04", "MK-05"]);
    expect(new Set(Object.values(DEMO_CATALOG)).size).toBe(5);
  });
});

describe("pushShopeePriceDemo", () => {
  it("menolak harga <= 0 tanpa menyentuh database", async () => {
    const result = await pushShopeePriceDemo(null as never, "user-1", "GM-01", 0);
    expect(result).toBe("FAILED: Harga tidak valid.");
  });

  it("menolak harga NaN tanpa menyentuh database", async () => {
    const result = await pushShopeePriceDemo(null as never, "user-1", "GM-01", Number.NaN);
    expect(result).toBe("FAILED: Harga tidak valid.");
  });
});
