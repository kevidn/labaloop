// Deterministic money calculations ported from backend/services/calculator.py.
// All arithmetic that touches money lives here and never goes through an LLM.

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
export const REQUIRED_COLUMNS = [
  "sku",
  "qty",
  "gross_sales",
  "platform_fee_actual",
  "shipping_diff",
  "return_cost",
] as const;
export const NUMERIC_COLUMNS = [
  "qty",
  "gross_sales",
  "platform_fee_actual",
  "shipping_diff",
  "return_cost",
] as const;
export const DEFAULT_STANDARD_FEE_RATE = 0.085;
export const DEFAULT_TARGET_MARGIN = 0.15;
export const MIN_HEALTHY_MARGIN = 0.05;

export interface SettlementRow {
  sku: string;
  qty: number;
  gross_sales: number;
  platform_fee_actual: number;
  shipping_diff: number;
  return_cost: number;
}

export interface ItemMetrics {
  sku: string;
  qty: number;
  gross_sales: number;
  platform_fee_actual: number;
  platform_fee_expected: number;
  fee_overcharge: number;
  shipping_diff: number;
  return_cost: number;
  cash_leak: number;
  net_profit: number;
  margin_pct: number;
  status: "MARGIN_SEHAT" | "MARGIN_TIDAK_SEHAT";
}

export interface DiscountSimulation {
  discounted_price: number;
  floor_price: number;
  is_safe: boolean;
  price_gap: number;
  margin_warning: string;
}

/** Python-style round-half-even to 2 decimals (keeps parity with the FastAPI engine). */
function roundHalfEven(value: number, digits = 2): number {
  const factor = 10 ** digits;
  const scaled = value * factor;
  const lower = Math.floor(scaled);
  const diff = scaled - lower;
  const eps = 1e-9;
  let rounded: number;
  if (Math.abs(diff - 0.5) < eps) {
    rounded = lower % 2 === 0 ? lower : lower + 1;
  } else {
    rounded = Math.round(scaled);
  }
  return rounded / factor;
}

export function toMoney(value: number): number {
  return roundHalfEven(Number(value) + 0, 2);
}

export function formatIdr(value: number): string {
  const rounded = Math.round(Number(value));
  const sign = rounded < 0 ? "-" : "";
  return `${sign}Rp${Math.abs(rounded).toLocaleString("id-ID")}`;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      row.push(field);
      field = "";
      i += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
      if (ch === "\r" && text[i + 1] === "\n") i += 2;
      else i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  row.push(field);
  rows.push(row);
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

/** Parse and validate an uploaded settlement file (.csv or .json). Throws Error with user-facing Indonesian message. */
export function validateAndParseFile(fileBytes: Uint8Array, ext: string): SettlementRow[] {
  if (!fileBytes || fileBytes.length === 0) {
    throw new Error("File kosong. Unggah file .csv atau .json yang berisi data settlement.");
  }
  if (fileBytes.length > MAX_FILE_SIZE_BYTES) {
    throw new Error("Ukuran file melebihi batas maksimal 5 MB.");
  }

  const cleanExt = (ext || "").toLowerCase().trim().replace(/^\./, "");
  if (cleanExt !== "csv" && cleanExt !== "json") {
    throw new Error("Format file tidak didukung. Gunakan file .csv atau .json.");
  }

  let records: Record<string, unknown>[] = [];

  if (cleanExt === "csv") {
    let text: string;
    try {
      text = new TextDecoder("utf-8").decode(fileBytes).replace(/^\uFEFF/, "");
    } catch (error) {
      throw new Error(`Gagal membaca file CSV: ${error instanceof Error ? error.message : String(error)}`);
    }
    const rows = parseCsv(text);
    if (rows.length === 0) throw new Error("File tidak memiliki baris data.");
    const headers = rows[0].map((h) => h.trim());
    const dataRows = rows.slice(1);
    records = dataRows.map((cells) => {
      const record: Record<string, unknown> = {};
      headers.forEach((header, index) => {
        record[header] = cells[index] ?? "";
      });
      return record;
    });
  } else {
    let payload: unknown;
    try {
      const text = new TextDecoder("utf-8").decode(fileBytes).replace(/^\uFEFF/, "");
      payload = JSON.parse(text);
    } catch (error) {
      throw new Error(`Gagal membaca file JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const obj = payload as Record<string, unknown>;
      let unwrapped = false;
      for (const key of ["items", "data", "rows"]) {
        if (Array.isArray(obj[key])) {
          payload = obj[key];
          unwrapped = true;
          break;
        }
      }
      if (!unwrapped) payload = [obj];
    }
    if (!Array.isArray(payload)) {
      throw new Error("JSON harus berupa array objek baris settlement.");
    }
    records = payload.map((entry) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return {};
      const record: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(entry as Record<string, unknown>)) {
        record[key.trim()] = value;
      }
      return record;
    });
  }

  if (records.length === 0) {
    throw new Error("File tidak memiliki baris data.");
  }

  const headerSet = new Set<string>();
  for (const record of records) {
    for (const key of Object.keys(record)) headerSet.add(key);
  }
  const missing = REQUIRED_COLUMNS.filter((col) => !headerSet.has(col));
  if (missing.length > 0) {
    throw new Error(
      `Kolom wajib tidak ditemukan: ${missing.join(", ")}. Kolom wajib: ${REQUIRED_COLUMNS.join(", ")}.`,
    );
  }

  const validRecords = records.filter((record) => {
    const sku = record.sku;
    return !isBlank(sku);
  });
  if (validRecords.length === 0) {
    throw new Error("File tidak memiliki baris data yang valid.");
  }

  const parsed = validRecords.map((record) => {
    const row: Record<string, unknown> = { sku: String(record.sku).trim() };
    for (const col of NUMERIC_COLUMNS) {
      const raw = record[col];
      if (isBlank(raw)) {
        row[col] = Number.NaN;
      } else {
        const numeric = typeof raw === "number" ? raw : Number(String(raw).trim());
        if (!Number.isFinite(numeric)) {
          throw new Error(`Kolom '${col}' harus berisi angka yang valid.`);
        }
        row[col] = numeric;
      }
    }
    return row;
  });

  for (const col of NUMERIC_COLUMNS) {
    if (parsed.some((row) => Number.isNaN(row[col] as number))) {
      throw new Error("Terdapat nilai kosong pada kolom numerik wajib.");
    }
  }
  if (parsed.some((row) => (row.qty as number) <= 0)) {
    throw new Error("Kolom 'qty' harus lebih besar dari 0.");
  }
  if (parsed.some((row) => (row.gross_sales as number) < 0)) {
    throw new Error("Kolom 'gross_sales' tidak boleh negatif.");
  }
  if (parsed.some((row) => !Number.isInteger(row.qty as number))) {
    throw new Error("Kolom 'qty' harus berupa bilangan bulat.");
  }

  return parsed.map((row) => ({
    sku: row.sku as string,
    qty: row.qty as number,
    gross_sales: row.gross_sales as number,
    platform_fee_actual: row.platform_fee_actual as number,
    shipping_diff: row.shipping_diff as number,
    return_cost: row.return_cost as number,
  }));
}

/** Synthetic demo scenario: 5 SKUs, 3 MARGIN_SEHAT and 2 MARGIN_TIDAK_SEHAT. */
export function loadDemoSettlementData(): SettlementRow[] {
  return [
    { sku: "GM-01", qty: 40, gross_sales: 4_600_000, platform_fee_actual: 391_000, shipping_diff: 0, return_cost: 0 },
    { sku: "HJ-02", qty: 80, gross_sales: 4_400_000, platform_fee_actual: 374_000, shipping_diff: 0, return_cost: 0 },
    { sku: "KM-03", qty: 20, gross_sales: 2_180_000, platform_fee_actual: 185_300, shipping_diff: 0, return_cost: 0 },
    { sku: "KR-04", qty: 30, gross_sales: 2_670_000, platform_fee_actual: 290_000, shipping_diff: 210_000, return_cost: 330_000 },
    { sku: "MK-05", qty: 15, gross_sales: 2_625_000, platform_fee_actual: 340_000, shipping_diff: 150_000, return_cost: 600_000 },
  ];
}

/** Collapse multiple rows for the same SKU into one row per SKU. */
export function aggregateSettlementRows(rows: SettlementRow[]): SettlementRow[] {
  const grouped = new Map<string, SettlementRow>();
  for (const row of rows) {
    const existing = grouped.get(row.sku);
    if (existing) {
      existing.qty += row.qty;
      existing.gross_sales += row.gross_sales;
      existing.platform_fee_actual += row.platform_fee_actual;
      existing.shipping_diff += row.shipping_diff;
      existing.return_cost += row.return_cost;
    } else {
      grouped.set(row.sku, { ...row });
    }
  }
  return Array.from(grouped.values())
    .map((row) => ({ ...row, qty: Math.trunc(row.qty) }))
    .sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0));
}

export function calculateItemMetrics(
  row: SettlementRow,
  hppBase: number,
  standardFeeRate: number = DEFAULT_STANDARD_FEE_RATE,
): ItemMetrics {
  const qty = Math.trunc(row.qty);
  const grossSales = Number(row.gross_sales);
  const platformFeeActual = Number(row.platform_fee_actual);
  const shippingDiff = Number(row.shipping_diff);
  const returnCost = Number(row.return_cost);

  const platformFeeExpected = toMoney(grossSales * standardFeeRate);
  const feeOvercharge = toMoney(Math.max(0, platformFeeActual - platformFeeExpected));
  const cashLeak = toMoney(feeOvercharge + Math.max(0, shippingDiff) + Math.max(0, returnCost));
  const netProfit = toMoney(
    grossSales - Number(hppBase) * qty - platformFeeActual - shippingDiff - returnCost,
  );
  const margin = grossSales > 0 ? netProfit / grossSales : 0;
  const status: ItemMetrics["status"] =
    netProfit <= 0 || margin < MIN_HEALTHY_MARGIN ? "MARGIN_TIDAK_SEHAT" : "MARGIN_SEHAT";

  return {
    sku: String(row.sku ?? "").trim(),
    qty,
    gross_sales: toMoney(grossSales),
    platform_fee_actual: toMoney(platformFeeActual),
    platform_fee_expected: platformFeeExpected,
    fee_overcharge: feeOvercharge,
    shipping_diff: toMoney(shippingDiff),
    return_cost: toMoney(returnCost),
    cash_leak: cashLeak,
    net_profit: netProfit,
    margin_pct: Math.round(margin * 100 * 100) / 100,
    status,
  };
}

/** HPP riil per unit pasca-audit: hpp_base + total_leak_per_sku / qty. */
export function computeEffectiveHpp(hppBase: number, qty: number, totalLeakPerSku: number): number {
  if (qty <= 0) return toMoney(hppBase);
  return toMoney(Number(hppBase) + Number(totalLeakPerSku) / Math.trunc(qty));
}

/** Floor price aman, dibulatkan ke atas ke kelipatan Rp500 terdekat. */
export function computeSafeFloorPrice(
  hppEffective: number,
  feeRate: number = DEFAULT_STANDARD_FEE_RATE,
  targetMargin: number = DEFAULT_TARGET_MARGIN,
): number {
  const denominator = 1 - Number(feeRate) - Number(targetMargin);
  if (denominator <= 0) {
    throw new Error("fee_rate + target_margin harus kurang dari 1.");
  }
  const raw = Number(hppEffective) / denominator;
  return Math.ceil(raw / 500) * 500;
}

export function simulateDiscountSafety(
  currentPrice: number,
  floorPrice: number,
  discountPct: number,
): DiscountSimulation {
  const discounted = toMoney(Number(currentPrice) * (1 - Number(discountPct) / 100));
  const floor = toMoney(floorPrice);
  const gap = toMoney(floor - discounted);
  const isSafe = discounted >= floor;
  return {
    discounted_price: discounted,
    floor_price: floor,
    is_safe: isSafe,
    price_gap: gap > 0 ? gap : 0,
    margin_warning: isSafe ? "" : `Harga di bawah floor price sebesar ${formatIdr(gap)}`,
  };
}
