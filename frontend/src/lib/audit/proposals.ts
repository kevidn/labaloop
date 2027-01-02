// Deterministic fallback proposals (ported from backend/agent/runner.py).
// Used until the AI layer in backend/ is wired in again.

import {
  DEFAULT_STANDARD_FEE_RATE,
  DEFAULT_TARGET_MARGIN,
  computeEffectiveHpp,
  computeSafeFloorPrice,
  formatIdr,
  type ItemMetrics,
} from "./calculator";

export const MIN_COMPANION_STOCK = 20;

export interface ProductLike {
  sku: string;
  name: string;
  current_price: number;
  hpp_base: number;
  hpp_effective: number;
  floor_price: number;
  stock: number;
}

export interface AuditItemWithProduct extends ItemMetrics {
  name: string;
  hpp_base: number;
  current_price: number;
  floor_price: number;
  hpp_effective: number;
  proposed_floor_price: number;
  standard_fee_rate: number;
}

export interface FallbackProposalInput {
  sku: string;
  old_floor_price: number;
  proposed_floor_price: number;
  proposed_bundle: string;
  live_talking_points: string;
}

function chooseCompanion(
  sku: string,
  products: ProductLike[],
  excludedSkus?: Set<string>,
): ProductLike | null {
  const excluded = new Set(excludedSkus ?? []);
  excluded.add(sku);
  const candidates = products.filter(
    (product) =>
      !excluded.has(product.sku) &&
      Number(product.stock ?? 0) >= MIN_COMPANION_STOCK,
  );
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) =>
      Number(b.current_price) - Number(b.hpp_effective) -
      (Number(a.current_price) - Number(a.hpp_effective)),
  );
  return candidates[0];
}

export function buildFallbackTexts(
  _batchId: number,
  item: { sku: string; name?: string },
  floorPrice: number,
  companion: ProductLike | null,
): { bundle: string; talkingPoints: string } {
  const sku = item.sku;
  const name = item.name || sku;

  const bundle = companion
    ? `Paket Bundling Hemat: ${name} (${sku}) + ${companion.name} (${companion.sku}). ` +
      `Harga paket minimal ${formatIdr(floorPrice)} untuk SKU ${sku} ` +
      `ditambah harga normal ${companion.sku}.`
    : `Jual ${name} (${sku}) satuan minimal ${formatIdr(floorPrice)} atau ` +
      "gabungkan dengan produk stok melimpah lain yang bermargin tebal.";

  // live_talking_points kini menyimpan brief generate video iklan AI (nama field dipertahankan agar tanpa migrasi).
  const talkingPoints =
    `Brief generate video iklan AI ${name} (${sku}): buka dengan situasi sehari-hari yang diselesaikan produk, ` +
    `tampilkan kualitas bahan dan manfaat utamanya. Jangan tampilkan harga di bawah ${formatIdr(floorPrice)}. ` +
    (companion
      ? `Tutup dengan ajakan membeli paket bundling bersama ${companion.name} (${companion.sku}) ` +
        "agar nilai transaksi naik tanpa merusak margin."
      : "Tutup dengan ajakan memilih varian lain yang stoknya masih aman agar margin tetap sehat.");

  return { bundle, talkingPoints };
}

/** Build deterministic proposals for MARGIN_TIDAK_SEHAT SKUs that don't have one yet. */
export function buildFallbackProposals(
  batchId: number,
  auditItems: AuditItemWithProduct[],
  products: ProductLike[],
  existingSkus: Set<string> = new Set(),
): FallbackProposalInput[] {
  const unhealthy = auditItems.filter((item) => item.status === "MARGIN_TIDAK_SEHAT");
  if (unhealthy.length === 0) return [];

  const lossSkus = new Set(unhealthy.map((item) => item.sku));
  const result: FallbackProposalInput[] = [];

  for (const item of unhealthy) {
    if (existingSkus.has(item.sku)) continue;
    const product = products.find((p) => p.sku === item.sku);
    if (!product) continue;

    const qty = Math.trunc(Number(item.qty || 1));
    const cashLeak = Number(item.cash_leak || 0);
    const hppEffective = computeEffectiveHpp(Number(product.hpp_base), qty, cashLeak);
    const floorPrice = computeSafeFloorPrice(
      hppEffective,
      Number(item.standard_fee_rate || DEFAULT_STANDARD_FEE_RATE),
      DEFAULT_TARGET_MARGIN,
    );
    const companion = chooseCompanion(item.sku, products, lossSkus);
    const texts = buildFallbackTexts(
      batchId,
      { ...item, name: product.name },
      floorPrice,
      companion,
    );
    result.push({
      sku: item.sku,
      old_floor_price: Number(product.floor_price),
      proposed_floor_price: floorPrice,
      proposed_bundle: texts.bundle,
      live_talking_points: texts.talkingPoints,
    });
  }
  return result;
}
