import { describe, expect, it } from "vitest";

import { formatIdr } from "../calculator";
import { buildFallbackTexts, type ProductLike } from "../proposals";

const item = {
  sku: "KR-04",
  name: "Kardigan Rajut Cable Knit",
  cash_leak: 1000,
  fee_overcharge: 400,
  shipping_diff: 300,
  return_cost: 300,
};

const companion: ProductLike = {
  sku: "GM-01",
  name: "Gamis Rayon Premium Sage",
  current_price: 115000,
  hpp_base: 75000,
  hpp_effective: 75000,
  floor_price: 100000,
  stock: 45,
};

describe("buildFallbackTexts (brief generate video iklan AI)", () => {
  it("talkingPoints adalah brief generate video iklan AI dengan floor price", () => {
    const { talkingPoints } = buildFallbackTexts(7, item, 92500, companion);
    expect(talkingPoints).toContain("Brief generate video iklan AI Kardigan Rajut Cable Knit (KR-04)");
    expect(talkingPoints).toContain(formatIdr(92500));
    expect(talkingPoints).not.toContain("Host live");
  });

  it("bundle tetap menyebut paket bundling saat ada companion", () => {
    const { bundle } = buildFallbackTexts(7, item, 92500, companion);
    expect(bundle).toContain("Paket Bundling Hemat");
    expect(bundle).toContain("GM-01");
  });

  it("tidak lagi menghasilkan draf sengketa", () => {
    const texts = buildFallbackTexts(7, item, 92500, companion);
    expect(Object.keys(texts).sort()).toEqual(["bundle", "talkingPoints"]);
  });
});
