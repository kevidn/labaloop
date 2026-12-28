// Centralised HTTP client for the LabaLoop FastAPI backend (SRS section 7.6).

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface HealthStatus {
  status: string;
  database: string;
  mcp_server: string;
  timestamp: string;
}

export interface Product {
  sku: string;
  name: string;
  hpp_base: number;
  hpp_effective: number;
  current_price: number;
  floor_price: number;
  stock: number;
  updated_at?: string | null;
}

export interface ProductCreatePayload {
  sku: string;
  name: string;
  hpp_base: number;
  current_price: number;
  floor_price: number;
  stock: number;
}

export interface SimulateDiscountResponse {
  sku: string;
  current_price: number;
  discounted_price: number;
  floor_price: number;
  is_safe: boolean;
  price_gap: number;
  margin_warning: string;
}

export interface LatestBatch {
  id: number;
  channel: string;
  total_gmv: number;
  total_net_profit: number;
  total_cash_leak: number;
}

export interface DashboardSummary {
  latest_batch: LatestBatch | null;
  unhealthy_margin_count: number;
  pending_hitl_count: number;
}

export interface AuditItem {
  sku: string;
  name?: string | null;
  qty: number;
  gross_sales: number;
  hpp_base?: number | null;
  current_price?: number | null;
  floor_price?: number | null;
  platform_fee_actual: number;
  platform_fee_expected: number;
  fee_overcharge: number;
  shipping_diff: number;
  return_cost: number;
  cash_leak: number;
  net_profit: number;
  margin_pct: number;
  status: "MARGIN_SEHAT" | "MARGIN_TIDAK_SEHAT";
  hpp_effective?: number | null;
  proposed_floor_price?: number | null;
}

export interface AuditSummary {
  total_gmv: number;
  total_net_profit: number;
  total_cash_leak: number;
}

export interface AgentTraceStep {
  step: number;
  actor: string;
  action?: string | null;
  tool?: string | null;
  args?: Record<string, unknown> | null;
  status: string;
  detail?: string | null;
}

export interface AuditRunResponse {
  batch_id: number;
  summary: AuditSummary;
  unknown_skus: string[];
  items: AuditItem[];
  agent_trace: AgentTraceStep[];
  pending_proposals: number;
}

export interface HitlProposal {
  id: number;
  batch_id: number;
  sku: string;
  product_name?: string | null;
  current_price?: number | null;
  hpp_base?: number | null;
  old_floor_price: number;
  proposed_floor_price: number;
  final_floor_price?: number | null;
  proposed_bundle?: string | null;
  live_talking_points?: string | null;
  dispute_draft?: string | null;
  dispute_amount: number;
  dispute_webhook_status?: string | null;
  live_webhook_status?: string | null;
  status: string;
  created_at?: string | null;
  reviewed_at?: string | null;
}

export interface AuditBatchResponse {
  batch_id: number;
  channel: string;
  filename: string;
  created_at?: string | null;
  summary: AuditSummary;
  unknown_skus: string[];
  items: AuditItem[];
  proposals: HitlProposal[];
}

export interface ApprovePayload {
  edited_floor_price?: number | null;
  edited_talking_points?: string | null;
  edited_dispute_draft?: string | null;
  sync_to_internal_web?: boolean;
}

export interface ApproveResponse {
  proposal_id: number;
  status: string;
  final_floor_price: number;
  hpp_effective?: number | null;
  dispute_webhook_status: string;
  live_webhook_status: string;
  internal_web_synced: boolean;
}

export interface RejectResponse {
  proposal_id: number;
  status: string;
  reason: string;
}

export interface AuditLogEntry {
  id: number;
  proposal_id?: number | null;
  actor: string;
  action: string;
  details: Record<string, unknown>;
  created_at?: string | null;
  dispute_webhook_status?: string | null;
  live_webhook_status?: string | null;
}

export interface InternalWebItem {
  id: number;
  sku: string;
  display_title: string;
  web_price: number;
  promo_badge?: string | null;
  short_description?: string | null;
  is_published: boolean;
  last_synced_at?: string | null;
  product_name?: string | null;
  floor_price?: number | null;
  current_price?: number | null;
  below_floor_warning: boolean;
}

export interface UpdateWebItemPayload {
  display_title: string;
  web_price: number;
  promo_badge: string;
  short_description: string;
  is_published: boolean;
}

export interface PublicFeedItem {
  sku: string;
  display_title: string;
  web_price: number;
  promo_badge?: string | null;
  short_description?: string | null;
  last_synced_at?: string | null;
}

const RETRYABLE_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAY_MS = 2000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatErrorDetail(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          const record = item as Record<string, unknown>;
          const loc = Array.isArray(record.loc) ? record.loc.join(".") : "";
          return loc ? `${loc}: ${String(record.msg)}` : String(record.msg);
        }
        return typeof item === "string" ? item : JSON.stringify(item);
      })
      .join("; ");
  }
  if (detail && typeof detail === "object") return JSON.stringify(detail);
  return "Terjadi kesalahan pada server.";
}

interface RequestOptions {
  retries?: number;
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  // Only retry safe GET requests by default; mutations are never auto-retried to
  // avoid double-charging approvals/audits. POST /audit/run passes retries: 0.
  const retries = options.retries ?? (method === "GET" ? 3 : 0);
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers, cache: "no-store" });
    } catch (error) {
      lastError = error;
      throw new ApiError(
        `Tidak dapat terhubung ke backend LabaLoop (${API_BASE_URL}). Pastikan server berjalan.`,
        0,
      );
    }

    if (response.ok) {
      if (response.status === 204) return undefined as T;
      return (await response.json()) as T;
    }

    if (RETRYABLE_STATUSES.has(response.status) && attempt < retries) {
      await sleep(RETRY_DELAY_MS);
      continue;
    }

    let detail: unknown = null;
    try {
      const body = await response.json();
      detail = body?.detail ?? body;
    } catch {
      detail = response.statusText;
    }
    throw new ApiError(formatErrorDetail(detail), response.status);
  }

  if (lastError instanceof ApiError) throw lastError;
  throw new ApiError("Permintaan ke server gagal.", 0);
}

export function fetchHealth(): Promise<HealthStatus> {
  return apiFetch<HealthStatus>("/health", {}, { retries: 0 });
}

export function fetchDashboardSummary(): Promise<DashboardSummary> {
  return apiFetch<DashboardSummary>("/api/v1/dashboard/summary");
}

export function fetchProducts(): Promise<Product[]> {
  return apiFetch<Product[]>("/api/v1/products");
}

export function createProduct(payload: ProductCreatePayload): Promise<Product> {
  return apiFetch<Product>("/api/v1/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function simulateDiscount(
  sku: string,
  discountPct: number,
): Promise<SimulateDiscountResponse> {
  return apiFetch<SimulateDiscountResponse>("/api/v1/products/simulate-discount", {
    method: "POST",
    body: JSON.stringify({ sku, discount_pct: discountPct }),
  });
}

export function runSettlementAudit(
  file: File | null,
  useDemo: boolean,
  channel = "LiveCommerce_Sim",
  standardFeeRate = 0.085,
): Promise<AuditRunResponse> {
  const form = new FormData();
  if (useDemo) {
    form.append("use_demo_data", "true");
  } else {
    form.append("use_demo_data", "false");
    if (file) form.append("file", file);
  }
  form.append("channel", channel || "LiveCommerce_Sim");
  form.append("standard_fee_rate", String(standardFeeRate));
  return apiFetch<AuditRunResponse>(
    "/api/v1/audit/run",
    { method: "POST", body: form },
    { retries: 0 },
  );
}

export function fetchAuditBatch(batchId: number): Promise<AuditBatchResponse> {
  return apiFetch<AuditBatchResponse>(`/api/v1/audit/batches/${batchId}`);
}

export function fetchHitlProposals(status = "PENDING_APPROVAL"): Promise<HitlProposal[]> {
  return apiFetch<HitlProposal[]>(
    `/api/v1/hitl/proposals?status=${encodeURIComponent(status)}`,
  );
}

export function approveHitlProposal(id: number, body: ApprovePayload): Promise<ApproveResponse> {
  return apiFetch<ApproveResponse>(`/api/v1/hitl/${id}/approve`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function rejectHitlProposal(id: number, reason: string): Promise<RejectResponse> {
  return apiFetch<RejectResponse>(`/api/v1/hitl/${id}/reject`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function fetchAuditLogs(): Promise<AuditLogEntry[]> {
  return apiFetch<AuditLogEntry[]>("/api/v1/logs");
}

export function fetchInternalWebItems(): Promise<InternalWebItem[]> {
  return apiFetch<InternalWebItem[]>("/api/v1/internal-web/items");
}

export function updateInternalWebItem(
  sku: string,
  body: UpdateWebItemPayload,
): Promise<InternalWebItem> {
  return apiFetch<InternalWebItem>(`/api/v1/internal-web/items/${encodeURIComponent(sku)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function fetchInternalWebPublicFeed(): Promise<PublicFeedItem[]> {
  return apiFetch<PublicFeedItem[]>("/api/v1/internal-web/public-feed");
}
