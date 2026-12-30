import type { SupabaseClient } from "@supabase/supabase-js";

import type { ShopeeSalesImportResult } from "@/lib/api";
import type { SettlementRow } from "@/lib/audit/calculator";
import { SHOPEE_PATHS } from "@/lib/shopee/sign";

import { runAuditFromRows } from "./data";
import { HttpError } from "./http";
import { ensureShopeeAccessToken, shopeeShopRequest, type ShopeeConfig } from "./shopee";

// shortcut: maksimal 40 order COMPLETED terbaru per tarik penjualan, naikkan ke background job jika volume sudah besar
const MAX_ORDERS_PER_IMPORT = 40;
const ORDER_CONCURRENCY = 4;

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

interface LineContribution {
  sku: string;
  qty: number;
  gross: number;
  fee: number;
  shipping: number;
  returnCost: number;
}

export async function importShopeeSales(
  supabase: SupabaseClient,
  userId: string,
  config: ShopeeConfig,
  feeRate: number,
  days: number,
): Promise<ShopeeSalesImportResult> {
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate >= 1) {
    throw new HttpError(422, "standard_fee_rate harus berada di antara 0 dan 1 (contoh 0.085 untuk 8,5%).");
  }
  const safeDays = Math.min(15, Math.max(1, Math.trunc(Number(days) || 7)));
  const { shop, accessToken } = await ensureShopeeAccessToken(supabase, userId, config);

  const now = Math.floor(Date.now() / 1000);
  const orderListPayload = await shopeeShopRequest(config, SHOPEE_PATHS.orderList, accessToken, shop.shop_id, {
    params: {
      time_range_field: "create_time",
      time_from: now - safeDays * 86400,
      time_to: now,
      page_size: 100,
      order_status: "COMPLETED",
    },
  });
  const orderList = asArray(asRecord(orderListPayload.response).order_list)
    .map(asRecord)
    .slice(0, MAX_ORDERS_PER_IMPORT);

  if (orderList.length === 0) {
    throw new HttpError(
      422,
      `Tidak ada order COMPLETED dari Shopee dalam ${safeDays} hari terakhir.`,
    );
  }

  async function fetchOrderContributions(order: Record<string, unknown>): Promise<LineContribution[] | null> {
    const orderSn = text(order.order_sn);
    if (!orderSn) return null;
    try {
      const [detailPayload, escrowPayload] = await Promise.all([
        shopeeShopRequest(config!, SHOPEE_PATHS.orderDetail, accessToken, shop.shop_id, {
          params: { order_sn_list: orderSn, response_optional_fields: "item_list" },
        }),
        shopeeShopRequest(config!, SHOPEE_PATHS.escrowDetail, accessToken, shop.shop_id, {
          params: { order_sn: orderSn },
        }),
      ]);

      const detail = asRecord(asArray(asRecord(detailPayload.response).order_list)[0]);
      const items = asArray(detail.item_list).map(asRecord);
      if (items.length === 0) return null;

      const lineBase = items.map((item) => {
        const sku =
          text(item.model_sku).trim() ||
          text(item.item_sku).trim() ||
          `SHOPEE-ITEM-${text(item.item_id, "0")}`;
        const qty = Math.max(
          1,
          Math.trunc(
            num(
              item.model_quantity_purchased ??
                item.model_quantity ??
                item.quantity_purchased ??
                item.ordered_quantity,
              1,
            ),
          ),
        );
        const unitPrice = num(
          item.model_discounted_price ??
            item.model_original_price ??
            item.discounted_price ??
            item.original_price ??
            (num(item.total_price) > 0 ? num(item.total_price) / qty : 0),
        );
        return { sku, qty, gross: unitPrice * qty };
      });
      const totalGross = lineBase.reduce((sum, line) => sum + line.gross, 0);
      if (totalGross <= 0) return null;

      const escrowResponse = asRecord(escrowPayload.response);
      const income = asRecord(escrowResponse.order_income || escrowResponse);
      const fees =
        num(income.commission_fee) +
        num(income.service_fee) +
        num(income.seller_transaction_fee) +
        num(income.campaign_fee);
      const shipping =
        income.seller_absorbed_shipping_fee != null
          ? num(income.seller_absorbed_shipping_fee)
          : Math.max(
              0,
              num(income.actual_shipping_fee) -
                num(income.buyer_paid_shipping_fee) -
                num(income.shopee_shipping_rebate) -
                num(income.seller_shipping_coupon),
            );
      // Return burden = reverse shipping + return-to-seller shipping (avoid double counting refunded gross).
      const returnCost = num(income.reverse_shipping_fee) + num(income.return_to_seller_shipping_fee);

      return lineBase.map((line) => {
        const share = line.gross / totalGross;
        return {
          sku: line.sku,
          qty: line.qty,
          gross: line.gross,
          fee: fees * share,
          shipping: shipping * share,
          returnCost: returnCost * share,
        };
      });
    } catch {
      return null;
    }
  }

  const accumulated = new Map<string, SettlementRow>();
  let ordersScanned = 0;

  for (let i = 0; i < orderList.length; i += ORDER_CONCURRENCY) {
    const batch = orderList.slice(i, i + ORDER_CONCURRENCY);
    const results = await Promise.all(batch.map((order) => fetchOrderContributions(order)));
    for (const lines of results) {
      if (!lines) continue;
      ordersScanned += 1;
      for (const line of lines) {
        const existing = accumulated.get(line.sku);
        if (existing) {
          existing.qty += line.qty;
          existing.gross_sales += line.gross;
          existing.platform_fee_actual += line.fee;
          existing.shipping_diff += line.shipping;
          existing.return_cost += line.returnCost;
        } else {
          accumulated.set(line.sku, {
            sku: line.sku,
            qty: line.qty,
            gross_sales: line.gross,
            platform_fee_actual: line.fee,
            shipping_diff: line.shipping,
            return_cost: line.returnCost,
          });
        }
      }
    }
  }

  if (ordersScanned === 0) {
    throw new HttpError(
      422,
      "Order Shopee ditemukan, tetapi detail pesanan/escrow tidak dapat dibaca. Pastikan permission Order dan Payment sudah aktif untuk aplikasi Shopee Anda.",
    );
  }

  const rows = Array.from(accumulated.values()).sort((a, b) =>
    a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0,
  );
  const audit = await runAuditFromRows(supabase, userId, {
    rows,
    filename: `shopee_orders_${safeDays}d.json`,
    channel: "Shopee",
    standardFeeRate: feeRate,
  });

  return {
    ...audit,
    orders_scanned: ordersScanned,
    shop_name: shop.shop_name,
  };
}
