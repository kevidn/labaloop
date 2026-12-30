import { describe, expect, it } from "vitest";

import {
  aggregateSettlementRows,
  calculateItemMetrics,
  computeEffectiveHpp,
  computeSafeFloorPrice,
  DEFAULT_STANDARD_FEE_RATE,
  loadDemoSettlementData,
  simulateDiscountSafety,
  toMoney,
  validateAndParseFile,
} from "../calculator";

const encoder = new TextEncoder();

function csvBytes(text: string): Uint8Array {
  return encoder.encode(text);
}

describe("validateAndParseFile", () => {
  it("parses a valid CSV with required columns", () => {
    const rows = validateAndParseFile(
      csvBytes(
        "sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\n" +
          "GM-01,2,230000,19550,0,0\n" +
          "HJ-02,1,55000,4675,0,0\n",
      ),
      ".csv",
    );
    expect(rows).toEqual([
      {
        sku: "GM-01",
        qty: 2,
        gross_sales: 230000,
        platform_fee_actual: 19550,
        shipping_diff: 0,
        return_cost: 0,
      },
      {
        sku: "HJ-02",
        qty: 1,
        gross_sales: 55000,
        platform_fee_actual: 4675,
        shipping_diff: 0,
        return_cost: 0,
      },
    ]);
  });

  it("handles BOM and quoted CSV fields", () => {
    const rows = validateAndParseFile(
      csvBytes(
        "\uFEFFsku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\n" +
          '"KR-04",3,"267000","29000",1000,2000\n',
      ),
      "csv",
    );
    expect(rows[0]).toMatchObject({ sku: "KR-04", qty: 3, gross_sales: 267000 });
  });

  it("parses JSON arrays and wrapped { items } payloads", () => {
    const payload = JSON.stringify({
      items: [{ sku: "MK-05", qty: 2, gross_sales: 300000, platform_fee_actual: 25500, shipping_diff: 0, return_cost: 0 }],
    });
    const rows = validateAndParseFile(csvBytes(payload), ".json");
    expect(rows).toHaveLength(1);
    expect(rows[0].sku).toBe("MK-05");
    expect(rows[0].gross_sales).toBe(300000);
  });

  it("rejects missing required columns", () => {
    expect(() =>
      validateAndParseFile(csvBytes("sku,qty,gross_sales\nGM-01,1,100000\n"), "csv"),
    ).toThrow(/Kolom wajib/);
  });

  it("rejects invalid numbers and zero qty", () => {
    expect(() =>
      validateAndParseFile(
        csvBytes("sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\nGM-01,1,abc,0,0,0\n"),
        "csv",
      ),
    ).toThrow(/angka yang valid/);

    expect(() =>
      validateAndParseFile(
        csvBytes("sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\nGM-01,0,1000,0,0,0\n"),
        "csv",
      ),
    ).toThrow(/lebih besar dari 0/);
  });

  it("rejects unsupported extensions, empty and oversized files", () => {
    expect(() => validateAndParseFile(csvBytes("a,b"), "txt")).toThrow(/tidak didukung/);
    expect(() => validateAndParseFile(new Uint8Array(), "csv")).toThrow(/kosong/i);
    expect(() => validateAndParseFile(new Uint8Array(5 * 1024 * 1024 + 1), "csv")).toThrow(/5 MB/);
  });
});

describe("deterministic metrics", () => {
  it("computes demo settlements with 3 healthy and 2 unhealthy SKUs", () => {
    const products = new Map([
      ["GM-01", 75000],
      ["HJ-02", 22000],
      ["KM-03", 65000],
      ["KR-04", 58000],
      ["MK-05", 95000],
    ]);

    const items = loadDemoSettlementData().map((row) =>
      calculateItemMetrics(row, products.get(row.sku) ?? 0),
    );
    const healthy = items.filter((item) => item.status === "MARGIN_SEHAT");
    const unhealthy = items.filter((item) => item.status === "MARGIN_TIDAK_SEHAT");

    expect(items).toHaveLength(5);
    expect(healthy).toHaveLength(3);
    expect(unhealthy).toHaveLength(2);

    const kr04 = items.find((item) => item.sku === "KR-04")!;
    expect(kr04.fee_overcharge).toBe(63050);
    expect(kr04.cash_leak).toBe(603050);
    expect(kr04.net_profit).toBe(100000);
    expect(kr04.status).toBe("MARGIN_TIDAK_SEHAT");

    const mk05 = items.find((item) => item.sku === "MK-05")!;
    expect(mk05.fee_overcharge).toBe(116875);
    expect(mk05.cash_leak).toBe(866875);
    expect(mk05.net_profit).toBe(110000);

    const totals = items.reduce(
      (acc, item) => ({
        gmv: acc.gmv + item.gross_sales,
        net: acc.net + item.net_profit,
        leak: acc.leak + item.cash_leak,
      }),
      { gmv: 0, net: 0, leak: 0 },
    );
    expect(toMoney(totals.gmv)).toBe(16_475_000);
    expect(toMoney(totals.net)).toBe(4_379_700);
    expect(toMoney(totals.leak)).toBe(1_469_925);
  });

  it("computes effective HPP and round-up floor price to Rp500", () => {
    const hppEffective = computeEffectiveHpp(58000, 30, 603050);
    expect(hppEffective).toBe(78101.67);
    expect(computeSafeFloorPrice(hppEffective)).toBe(102500);

    expect(computeEffectiveHpp(95000, 15, 866875)).toBe(152791.67);
    expect(computeSafeFloorPrice(152791.67)).toBe(200000);

    expect(computeSafeFloorPrice(100000, DEFAULT_STANDARD_FEE_RATE, 0.15)).toBe(131000);
    expect(() => computeSafeFloorPrice(100000, 0.5, 0.5)).toThrow(/kurang dari 1/);
  });

  it("aggregates duplicate SKU rows and keeps alphabetical order", () => {
    const aggregated = aggregateSettlementRows([
      { sku: "B", qty: 2, gross_sales: 100, platform_fee_actual: 10, shipping_diff: 1, return_cost: 0 },
      { sku: "A", qty: 1, gross_sales: 50, platform_fee_actual: 5, shipping_diff: 0, return_cost: 2 },
      { sku: "B", qty: 3, gross_sales: 150, platform_fee_actual: 15, shipping_diff: 2, return_cost: 1 },
    ]);
    expect(aggregated.map((row) => row.sku)).toEqual(["A", "B"]);
    expect(aggregated[1]).toMatchObject({
      qty: 5,
      gross_sales: 250,
      platform_fee_actual: 25,
      shipping_diff: 3,
      return_cost: 1,
    });
  });

  it("simulates discount safety against floor price", () => {
    const safe = simulateDiscountSafety(100000, 90000, 10);
    expect(safe.discounted_price).toBe(90000);
    expect(safe.is_safe).toBe(true);
    expect(safe.price_gap).toBe(0);
    expect(safe.margin_warning).toBe("");

    const unsafe = simulateDiscountSafety(100000, 90000, 20);
    expect(unsafe.discounted_price).toBe(80000);
    expect(unsafe.is_safe).toBe(false);
    expect(unsafe.price_gap).toBe(10000);
    expect(unsafe.margin_warning).toContain("10.000");
  });
});
