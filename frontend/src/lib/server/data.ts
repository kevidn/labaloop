import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  AgentTraceStep,
  AuditBatchResponse,
  AuditItem,
  AuditLogEntry,
  AuditRunResponse,
  DashboardSummary,
  GeneratedWebCopy,
  HitlProposal,
  InternalWebItem,
  Product,
  ProductAnalysis,
  ProductCreatePayload,
  PublicFeedItem,
  SimulateDiscountResponse,
  UploadProductPhotoResponse,
  VideoJob,
} from "@/lib/api";
import {
  aggregateSettlementRows,
  calculateItemMetrics,
  computeEffectiveHpp,
  computeSafeFloorPrice,
  simulateDiscountSafety,
  toMoney,
  type SettlementRow,
} from "@/lib/audit/calculator";
import {
  buildFallbackProposals,
  MIN_COMPANION_STOCK,
  type AuditItemWithProduct,
  type ProductLike,
} from "@/lib/audit/proposals";
import {
  buildAuditMessages,
  buildInternalWebMessages,
  buildProductAnalysisMessages,
  buildRegenerateMessages,
  parseAuditAiProposals,
  parseInternalWebCopy,
  parseProductAnalysis,
  parseRegenerateAiCopy,
  type AuditPromptItem,
  type PromptCompanion,
} from "@/lib/ai/prompts";
import {
  buildVideoPrompt,
  videoFailureMessage,
  videoFallbackReason,
} from "@/lib/ai/video";
import {
  fallbackVideoBrief,
  resolveVideoStatus,
  type AllowedImageMime,
} from "@/lib/video/simulation";

import { HttpError, isMissingSchemaError, throwDbError } from "./http";
import {
  isKenariConfigured,
  kenariChat,
  kenariCreateVideo,
  kenariGetVideo,
} from "./kenari";

type Row = Record<string, unknown>;

function n(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function s(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : value == null ? fallback : String(value);
}

function asRows(data: unknown): Row[] {
  return Array.isArray(data) ? (data as Row[]) : [];
}

function asRow(data: unknown): Row | null {
  return data && typeof data === "object" && !Array.isArray(data) ? (data as Row) : null;
}

const PROPOSAL_STATUSES = new Set(["PENDING_APPROVAL", "APPROVED", "REJECTED"]);

export function validateProposalStatus(status: string | null | undefined): string {
  const clean = (status || "PENDING_APPROVAL").toUpperCase();
  if (clean !== "ALL" && !PROPOSAL_STATUSES.has(clean)) {
    throw new HttpError(
      422,
      "Status tidak valid. Gunakan PENDING_APPROVAL, APPROVED, REJECTED, atau ALL.",
    );
  }
  return clean;
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
function mapProduct(row: Row): Product {
  return {
    sku: s(row.sku),
    name: s(row.name),
    hpp_base: n(row.hpp_base),
    hpp_effective: n(row.hpp_effective),
    current_price: n(row.current_price),
    floor_price: n(row.floor_price),
    stock: Math.trunc(n(row.stock)),
    updated_at: row.updated_at ? s(row.updated_at) : null,
  };
}

export async function listProducts(supabase: SupabaseClient, userId: string): Promise<Product[]> {
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("user_id", userId)
    .order("sku", { ascending: true });
  if (error) throwDbError(error, "Gagal memuat produk.");
  const { data: photoRows, error: photoError } = await supabase
    .from("product_photos")
    .select("sku, updated_at")
    .eq("user_id", userId);
  if (photoError) throwDbError(photoError, "Gagal memuat foto produk.");
  const photoMeta = new Map<string, string | null>();
  for (const row of asRows(photoRows)) {
    photoMeta.set(s(row.sku), row.updated_at ? s(row.updated_at) : null);
  }
  return asRows(data).map((row) => {
    const product = mapProduct(row);
    return {
      ...product,
      has_photo: photoMeta.has(product.sku),
      photo_updated_at: photoMeta.get(product.sku) ?? null,
    };
  });
}

export async function uploadProductPhoto(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
  bytes: Uint8Array,
  mime: AllowedImageMime,
): Promise<UploadProductPhotoResponse> {
  const { data: product, error: productError } = await supabase
    .from("products")
    .select("sku")
    .eq("user_id", userId)
    .eq("sku", sku)
    .maybeSingle();
  if (productError) throwDbError(productError, "Gagal memeriksa produk.");
  if (!product) throw new HttpError(404, `Produk dengan SKU ${sku} tidak ditemukan.`);

  const updatedAt = new Date().toISOString();
  const { error } = await supabase.from("product_photos").upsert(
    {
      user_id: userId,
      sku,
      mime_type: mime,
      data_base64: Buffer.from(bytes).toString("base64"),
      updated_at: updatedAt,
    },
    { onConflict: "user_id,sku" },
  );
  if (error) throwDbError(error, "Gagal menyimpan foto produk.");
  return { sku, mime_type: mime, updated_at: updatedAt };
}

export async function getProductPhoto(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
): Promise<{ mime_type: AllowedImageMime; data_base64: string } | null> {
  const { data, error } = await supabase
    .from("product_photos")
    .select("mime_type, data_base64")
    .eq("user_id", userId)
    .eq("sku", sku)
    .maybeSingle();
  if (error) throwDbError(error, "Gagal memuat foto produk.");
  if (!data) return null;
  const row = data as Row;
  return {
    mime_type: s(row.mime_type) as AllowedImageMime,
    data_base64: s(row.data_base64),
  };
}

async function fetchProductsMap(
  supabase: SupabaseClient,
  userId: string,
  skus: string[],
): Promise<Map<string, Product>> {
  const unique = Array.from(new Set(skus.filter(Boolean)));
  const result = new Map<string, Product>();
  if (unique.length === 0) return result;
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("user_id", userId)
    .in("sku", unique);
  if (error) throwDbError(error, "Gagal memuat produk.");
  for (const row of asRows(data)) {
    const product = mapProduct(row);
    result.set(product.sku, product);
  }
  return result;
}

export async function analyzeProductWithAi(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
): Promise<ProductAnalysis> {
  const cleanSku = s(sku).trim();
  if (!cleanSku) throw new HttpError(404, "Produk tidak ditemukan.");
  const products = await fetchProductsMap(supabase, userId, [cleanSku]);
  const product = products.get(cleanSku);
  if (!product) throw new HttpError(404, `Produk dengan SKU ${cleanSku} tidak ditemukan.`);

  const photo = await getProductPhoto(supabase, userId, cleanSku);
  if (!photo) throw new HttpError(422, "Unggah foto produk terlebih dahulu.");
  if (!isKenariConfigured()) {
    throw new HttpError(
      503,
      "Kenari AI belum dikonfigurasi. Isi KENARI_API_KEY di frontend/.env.",
    );
  }

  const result = await kenariChat({
    messages: buildProductAnalysisMessages(
      {
        sku: cleanSku,
        name: product.name,
        currentPrice: product.current_price,
        floorPrice: product.floor_price,
      },
      `data:${photo.mime_type};base64,${photo.data_base64}`,
    ),
    maxTokens: 700,
    temperature: 0.4,
  });
  if (!result.ok) {
    throw new HttpError(503, "Analisis AI gagal. Coba lagi beberapa saat.");
  }
  const parsed = parseProductAnalysis(result.text);
  if (!parsed) {
    throw new HttpError(503, "Analisis AI gagal. Coba lagi beberapa saat.");
  }
  return { sku: cleanSku, model: result.model, ...parsed };
}

export async function createProduct(
  supabase: SupabaseClient,
  userId: string,
  payload: ProductCreatePayload & { hpp_effective?: number | null },
): Promise<Product> {
  const sku = s(payload.sku).trim();
  const name = s(payload.name).trim();
  const hppBase = Number(payload.hpp_base);
  const hppEffective = payload.hpp_effective == null ? hppBase : Number(payload.hpp_effective);
  const currentPrice = Number(payload.current_price);
  const floorPrice = Number(payload.floor_price);
  const stock = Math.trunc(Number(payload.stock));

  if (!sku || sku.length > 50) throw new HttpError(422, "SKU wajib diisi (maksimal 50 karakter).");
  if (!name || name.length > 150) throw new HttpError(422, "Nama produk wajib diisi (maksimal 150 karakter).");
  if (!Number.isFinite(hppBase) || hppBase < 0) throw new HttpError(422, "HPP dasar tidak boleh negatif.");
  if (!Number.isFinite(hppEffective) || hppEffective < 0) throw new HttpError(422, "HPP efektif tidak boleh negatif.");
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) throw new HttpError(422, "Harga jual harus lebih besar dari 0.");
  if (!Number.isFinite(floorPrice) || floorPrice <= 0) throw new HttpError(422, "Floor price harus lebih besar dari 0.");
  if (!Number.isFinite(stock) || stock < 0) throw new HttpError(422, "Stok tidak boleh negatif.");

  const { data, error } = await supabase
    .from("products")
    .insert({
      user_id: userId,
      sku,
      name,
      hpp_base: hppBase,
      hpp_effective: hppEffective,
      current_price: currentPrice,
      floor_price: floorPrice,
      stock,
    })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") throw new HttpError(409, `SKU '${sku}' sudah terdaftar.`);
    throwDbError(error, "Gagal menyimpan produk.");
  }
  return mapProduct(asRow(data) ?? {});
}

export async function simulateDiscount(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
  discountPct: number,
): Promise<SimulateDiscountResponse> {
  if (!sku) throw new HttpError(422, "SKU wajib diisi.");
  if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100) {
    throw new HttpError(422, "Diskon harus berada di antara 0 dan 100%.");
  }
  const products = await fetchProductsMap(supabase, userId, [sku]);
  const product = products.get(sku);
  if (!product) throw new HttpError(404, `Produk dengan SKU ${sku} tidak ditemukan.`);
  const result = simulateDiscountSafety(product.current_price, product.floor_price, discountPct);
  return {
    sku: product.sku,
    current_price: product.current_price,
    ...result,
  };
}

// ---------------------------------------------------------------------------
// Video jobs (AI Kenari + fallback simulasi)
// ---------------------------------------------------------------------------
export async function listVideoJobs(
  supabase: SupabaseClient,
  userId: string,
): Promise<VideoJob[]> {
  const { data, error } = await supabase
    .from("video_jobs")
    .select(
      "id, sku, status, brief, created_at, completed_at, provider_model, provider_job_id, error",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) throwDbError(error, "Gagal memuat job video.");

  const rows: Row[] = asRows(data).slice();
  const now = new Date();

  // Job simulasi PROSES: auto-selesai ±4 detik (aturan lama).
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const isSimulation = !(s(row.provider_model) && s(row.provider_job_id));
    if (!isSimulation || s(row.status) !== "PROSES") continue;
    const next = resolveVideoStatus(s(row.created_at), s(row.status), now);
    if (next.status !== s(row.status)) {
      const { error: updateError } = await supabase
        .from("video_jobs")
        .update({ status: next.status, completed_at: next.completed_at })
        .eq("id", Math.trunc(n(row.id)))
        .eq("user_id", userId);
      if (updateError) throwDbError(updateError, "Gagal memperbarui status video.");
      rows[index] = { ...row, status: next.status, completed_at: next.completed_at };
    }
  }

  // Job AI PROSES: poll penyedia; error per job tidak menggagalkan daftar.
  const aiPending = rows
    .map((row, index) => ({ row, index }))
    .filter(
      ({ row }) =>
        s(row.status) === "PROSES" && s(row.provider_model) && s(row.provider_job_id),
    );

  await Promise.all(
    aiPending.map(async ({ row, index }) => {
      try {
        const poll = await kenariGetVideo(s(row.provider_job_id));
        const completedAt = new Date().toISOString();
        if (poll.kind === "status" && poll.status === "done") {
          const { error: updateError } = await supabase
            .from("video_jobs")
            .update({ status: "SELESAI", completed_at: completedAt, error: null })
            .eq("id", Math.trunc(n(row.id)))
            .eq("user_id", userId);
          if (updateError) throw updateError;
          rows[index] = { ...row, status: "SELESAI", completed_at: completedAt, error: null };
        } else if (
          poll.kind === "status" &&
          (poll.status === "failed" || poll.status === "expired")
        ) {
          const message = videoFailureMessage(poll.status, poll.failureReason, poll.failureCode);
          const { error: updateError } = await supabase
            .from("video_jobs")
            .update({ status: "GAGAL", completed_at: completedAt, error: message })
            .eq("id", Math.trunc(n(row.id)))
            .eq("user_id", userId);
          if (updateError) throw updateError;
          rows[index] = { ...row, status: "GAGAL", completed_at: completedAt, error: message };
        } else if (poll.kind === "fatal") {
          const message =
            poll.status === 404
              ? "Job video tidak ditemukan di penyedia AI."
              : `Render video AI gagal (HTTP ${poll.status ?? 0}).`;
          const { error: updateError } = await supabase
            .from("video_jobs")
            .update({ status: "GAGAL", completed_at: completedAt, error: message })
            .eq("id", Math.trunc(n(row.id)))
            .eq("user_id", userId);
          if (updateError) throw updateError;
          rows[index] = { ...row, status: "GAGAL", completed_at: completedAt, error: message };
        }
        // rendering / transient: biarkan PROSES, dicoba lagi pada polling berikutnya.
      } catch {
        // Error per job tidak menggagalkan daftar.
      }
    }),
  );

  const skus = Array.from(new Set(rows.map((row) => s(row.sku))));
  const productNames = new Map<string, string>();
  const photoMeta = new Map<string, string | null>();
  if (skus.length > 0) {
    const { data: productRows, error: productError } = await supabase
      .from("products")
      .select("sku, name")
      .eq("user_id", userId)
      .in("sku", skus);
    if (productError) throwDbError(productError, "Gagal memuat produk.");
    for (const product of asRows(productRows)) productNames.set(s(product.sku), s(product.name));

    const { data: photoRows, error: photoError } = await supabase
      .from("product_photos")
      .select("sku, updated_at")
      .eq("user_id", userId)
      .in("sku", skus);
    if (photoError) throwDbError(photoError, "Gagal memuat foto produk.");
    for (const photo of asRows(photoRows)) {
      photoMeta.set(s(photo.sku), photo.updated_at ? s(photo.updated_at) : null);
    }
  }

  return rows.map((row) => {
    const sku = s(row.sku);
    const providerModel = s(row.provider_model) || null;
    const providerJobId = s(row.provider_job_id) || null;
    const rawStatus = s(row.status);
    const status: VideoJob["status"] =
      rawStatus === "SELESAI" ? "SELESAI" : rawStatus === "GAGAL" ? "GAGAL" : "PROSES";
    return {
      id: Math.trunc(n(row.id)),
      sku,
      product_name: productNames.get(sku) ?? "",
      status,
      brief: s(row.brief),
      created_at: s(row.created_at),
      completed_at: row.completed_at ? s(row.completed_at) : null,
      has_photo: photoMeta.has(sku),
      photo_updated_at: photoMeta.get(sku) ?? null,
      is_simulation: !(providerModel && providerJobId),
      provider_model: providerModel,
      error: s(row.error) || null,
    };
  });
}

export async function createVideoJob(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
): Promise<VideoJob> {
  const cleanSku = s(sku).trim();
  if (!cleanSku) throw new HttpError(422, "SKU wajib diisi.");

  const { data: productData, error: productError } = await supabase
    .from("products")
    .select("*")
    .eq("user_id", userId)
    .eq("sku", cleanSku)
    .maybeSingle();
  if (productError) throwDbError(productError, "Gagal memeriksa produk.");
  const product = productData ? mapProduct(asRow(productData) ?? {}) : null;
  if (!product) throw new HttpError(404, `Produk dengan SKU ${cleanSku} tidak ditemukan.`);

  const { data: photo, error: photoError } = await supabase
    .from("product_photos")
    .select("updated_at, mime_type, data_base64")
    .eq("user_id", userId)
    .eq("sku", cleanSku)
    .maybeSingle();
  if (photoError) throwDbError(photoError, "Gagal memeriksa foto produk.");
  if (!photo) throw new HttpError(422, "Unggah foto produk terlebih dahulu.");
  const photoRow = asRow(photo) ?? {};

  const { data: proposalRows, error: proposalError } = await supabase
    .from("recalibration_proposals")
    .select("live_talking_points")
    .eq("user_id", userId)
    .eq("sku", cleanSku)
    .order("created_at", { ascending: false })
    .limit(1);
  if (proposalError) throwDbError(proposalError, "Gagal memuat brief iklan.");
  const proposalBrief = s(asRows(proposalRows)[0]?.live_talking_points).trim();
  const brief = proposalBrief || fallbackVideoBrief(cleanSku, product.name, product.floor_price);

  // Preflight migrasi 0003: tanpa kolom provider_model, jangan panggil Kenari.
  const { error: preflightError } = await supabase
    .from("video_jobs")
    .select("provider_model")
    .limit(1);
  const schemaReady = !preflightError || !isMissingSchemaError(preflightError);
  if (preflightError && schemaReady) throwDbError(preflightError, "Gagal memeriksa skema video.");

  const { data: inserted, error: insertError } = await supabase
    .from("video_jobs")
    .insert({ user_id: userId, sku: cleanSku, status: "PROSES", brief })
    .select("id, sku, status, brief, created_at, completed_at")
    .single();
  if (insertError) throwDbError(insertError, "Gagal membuat job video.");
  const row = asRow(inserted) ?? {};
  const jobId = Math.trunc(n(row.id));

  const baseJob = {
    id: jobId,
    sku: cleanSku,
    product_name: product.name,
    status: "PROSES" as const,
    brief,
    created_at: s(row.created_at),
    completed_at: null,
    has_photo: true,
    photo_updated_at: s(photoRow.updated_at) || null,
  };

  if (!schemaReady) {
    return {
      ...baseJob,
      is_simulation: true,
      provider_model: null,
      error: "Migrasi 0003_kenari_ai.sql belum dijalankan; video ditampilkan sebagai simulasi.",
    };
  }

  if (!isKenariConfigured()) {
    const message = "Kenari AI belum dikonfigurasi. Video ditampilkan sebagai simulasi.";
    const { error: updateError } = await supabase
      .from("video_jobs")
      .update({ error: message })
      .eq("id", jobId)
      .eq("user_id", userId);
    if (updateError) throwDbError(updateError, "Gagal menyimpan catatan video.");
    return { ...baseJob, is_simulation: true, provider_model: null, error: message };
  }

  const prompt = buildVideoPrompt(brief, cleanSku, product.name, product.floor_price);
  const imageDataUrl = `data:${s(photoRow.mime_type)};base64,${s(photoRow.data_base64)}`;
  const result = await kenariCreateVideo({ prompt, imageDataUrl });

  if (result.ok) {
    const { error: updateError } = await supabase
      .from("video_jobs")
      .update({ provider_model: result.model, provider_job_id: result.id })
      .eq("id", jobId)
      .eq("user_id", userId);
    if (updateError) throwDbError(updateError, "Gagal menyimpan job video AI.");
    return { ...baseJob, is_simulation: false, provider_model: result.model, error: null };
  }

  const fallbackError = `${videoFallbackReason({ status: result.status, code: result.code })} Video ditampilkan sebagai simulasi.`
    .slice(0, 300);
  // Reset created_at agar simulasi fallback tetap berjalan ±4 detik sejak kegagalan.
  const fallbackCreatedAt = new Date().toISOString();
  const { error: updateError } = await supabase
    .from("video_jobs")
    .update({ error: fallbackError, created_at: fallbackCreatedAt })
    .eq("id", jobId)
    .eq("user_id", userId);
  if (updateError) throwDbError(updateError, "Gagal menyimpan catatan video.");
  return {
    ...baseJob,
    is_simulation: true,
    provider_model: null,
    error: fallbackError,
    created_at: fallbackCreatedAt,
  };
}

export async function getVideoContentProviderJobId(
  supabase: SupabaseClient,
  userId: string,
  jobId: number,
): Promise<string> {
  const { data, error } = await supabase
    .from("video_jobs")
    .select("id, status, provider_model, provider_job_id")
    .eq("id", jobId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throwDbError(error, "Gagal memuat job video.");
  const row = asRow(data);
  if (!row) throw new HttpError(404, "Job video tidak ditemukan.");
  const providerModel = s(row.provider_model).trim();
  const providerJobId = s(row.provider_job_id).trim();
  if (!providerModel || !providerJobId) {
    throw new HttpError(404, "Video simulasi tidak memiliki berkas video.");
  }
  const status = s(row.status);
  if (status === "PROSES") throw new HttpError(404, "Video belum selesai dirender.");
  if (status === "GAGAL") throw new HttpError(404, "Video gagal dirender.");
  if (status !== "SELESAI") throw new HttpError(404, "Video belum tersedia.");
  return providerJobId;
}

// ---------------------------------------------------------------------------
// Audit batches
// ---------------------------------------------------------------------------
export async function runAuditFromRows(
  supabase: SupabaseClient,
  userId: string,
  options: {
    rows: SettlementRow[];
    filename: string;
    channel: string;
    standardFeeRate: number;
  },
): Promise<AuditRunResponse> {
  const feeRate = Number(options.standardFeeRate);
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate >= 1) {
    throw new HttpError(422, "standard_fee_rate harus berada di antara 0 dan 1 (contoh 0.085 untuk 8,5%).");
  }
  const channel = s(options.channel).trim().slice(0, 50) || "Shopee_Sim";
  const filename = s(options.filename, "upload").slice(0, 255);

  const aggregated = aggregateSettlementRows(options.rows);
  const productsMap = await fetchProductsMap(
    supabase,
    userId,
    aggregated.map((row) => row.sku),
  );

  const unknownSkus: string[] = [];
  const items: AuditItemWithProduct[] = [];
  for (const row of aggregated) {
    const product = productsMap.get(row.sku);
    if (!product) {
      if (!unknownSkus.includes(row.sku)) unknownSkus.push(row.sku);
      continue;
    }
    const metrics = calculateItemMetrics(row, product.hpp_base, feeRate);
    const hppEffective = computeEffectiveHpp(product.hpp_base, metrics.qty, metrics.cash_leak);
    items.push({
      ...metrics,
      name: product.name,
      hpp_base: product.hpp_base,
      current_price: product.current_price,
      floor_price: product.floor_price,
      hpp_effective: hppEffective,
      proposed_floor_price: computeSafeFloorPrice(hppEffective, feeRate),
      standard_fee_rate: feeRate,
    });
  }

  const summary = {
    total_gmv: toMoney(items.reduce((sum, item) => sum + item.gross_sales, 0)),
    total_net_profit: toMoney(items.reduce((sum, item) => sum + item.net_profit, 0)),
    total_cash_leak: toMoney(items.reduce((sum, item) => sum + item.cash_leak, 0)),
  };

  const { data: batchData, error: batchError } = await supabase
    .from("settlement_batches")
    .insert({
      user_id: userId,
      channel,
      filename,
      total_gmv: summary.total_gmv,
      total_net_profit: summary.total_net_profit,
      total_cash_leak: summary.total_cash_leak,
      unknown_skus: unknownSkus,
    })
    .select("id")
    .single();
  if (batchError) throwDbError(batchError, "Gagal menyimpan batch audit.");
  const batchId = Math.trunc(n(asRow(batchData)?.id));

  try {
    if (items.length > 0) {
      const itemRows = items.map((item) => ({
        user_id: userId,
        batch_id: batchId,
        sku: item.sku,
        product_name: item.name,
        qty: item.qty,
        gross_sales: item.gross_sales,
        hpp_base: item.hpp_base,
        current_price: item.current_price,
        floor_price: item.floor_price,
        platform_fee_actual: item.platform_fee_actual,
        platform_fee_expected: item.platform_fee_expected,
        shipping_diff: item.shipping_diff,
        return_cost: item.return_cost,
        net_profit: item.net_profit,
        cash_leak: item.cash_leak,
        status: item.status,
        hpp_effective: item.hpp_effective,
        proposed_floor_price: item.proposed_floor_price,
        standard_fee_rate: item.standard_fee_rate,
      }));
      const { error: itemsError } = await supabase.from("settlement_items").insert(itemRows);
      if (itemsError) throwDbError(itemsError, "Gagal menyimpan rincian item audit.");
    }

    const trace: AgentTraceStep[] = [
      {
        step: 1,
        actor: "DETERMINISTIC_ENGINE",
        action: "CSV_PARSED_AND_AUDITED",
        status: "SUCCESS",
        detail: `${items.length} SKU teraudit; ${unknownSkus.length} SKU tidak dikenal.`,
      },
    ];
    let pendingProposals = 0;
    const unhealthy = items.filter((item) => item.status === "MARGIN_TIDAK_SEHAT");

    if (items.length === 0) {
      trace.push({
        step: trace.length + 1,
        actor: "DETERMINISTIC_ENGINE",
        action: "NO_KNOWN_SKU_IN_SETTLEMENT",
        status: "WARNING",
        detail: "Semua SKU tidak terdaftar di master produk; tidak ada kalibrasi otomatis.",
      });
    } else if (unhealthy.length === 0) {
      trace.push({
        step: trace.length + 1,
        actor: "DETERMINISTIC_ENGINE",
        action: "NO_UNHEALTHY_MARGIN_SKIP_AGENT",
        status: "SUCCESS",
        detail: "Semua SKU sehat (MARGIN_SEHAT); tidak ada proposal yang perlu dibuat.",
      });
    } else {
      const allProducts = await listProducts(supabase, userId);
      const productLikes: ProductLike[] = allProducts.map((product) => ({
        sku: product.sku,
        name: product.name,
        current_price: product.current_price,
        hpp_base: product.hpp_base,
        hpp_effective: product.hpp_effective,
        floor_price: product.floor_price,
        stock: product.stock,
      }));
      const proposals = buildFallbackProposals(batchId, unhealthy, productLikes);
      const unhealthySkus = new Set(unhealthy.map((item) => item.sku));
      const itemsBySku = new Map(unhealthy.map((item) => [item.sku, item]));
      const promptItems: AuditPromptItem[] = proposals.map((proposal) => {
        const item = itemsBySku.get(proposal.sku);
        const product = productLikes.find((candidate) => candidate.sku === proposal.sku);
        const companions: PromptCompanion[] = productLikes
          .filter(
            (candidate) =>
              candidate.sku !== proposal.sku &&
              !unhealthySkus.has(candidate.sku) &&
              Number(candidate.stock ?? 0) >= MIN_COMPANION_STOCK,
          )
          .sort(
            (a, b) =>
              Number(b.current_price) - Number(b.hpp_effective) -
              (Number(a.current_price) - Number(a.hpp_effective)),
          )
          .slice(0, 3)
          .map((candidate) => ({
            sku: candidate.sku,
            name: candidate.name,
            price: candidate.current_price,
          }));
        return {
          sku: proposal.sku,
          name: product?.name || proposal.sku,
          currentPrice: product?.current_price ?? item?.current_price ?? 0,
          floorPrice: product?.floor_price ?? item?.floor_price ?? 0,
          proposedFloorPrice: proposal.proposed_floor_price,
          hppEffective: item?.hpp_effective ?? 0,
          cashLeak: Number(item?.cash_leak ?? 0),
          qty: Math.trunc(Number(item?.qty ?? 1)),
          companions,
        };
      });

      let aiProposals: Record<string, { bundle: string; brief: string }> = {};
      let aiAttempted = false;
      let aiError = "";
      let aiModel = "";
      let aiDuration = 0;
      if (proposals.length > 0 && isKenariConfigured()) {
        aiAttempted = true;
        try {
          const result = await kenariChat({
            messages: buildAuditMessages(promptItems),
            maxTokens: 1200,
            temperature: 0.4,
          });
          if (result.ok) {
            aiModel = result.model;
            aiDuration = result.duration_ms;
            aiProposals = parseAuditAiProposals(
              result.text,
              proposals.map((proposal) => proposal.sku),
            );
          } else {
            aiError = result.error;
          }
        } catch {
          aiError = "network";
        }
      }

      for (const proposal of proposals) {
        const aiCopy = aiProposals[proposal.sku];
        const usedAi = Boolean(aiCopy);
        const { data: proposalData, error: proposalError } = await supabase
          .from("recalibration_proposals")
          .insert({
            user_id: userId,
            batch_id: batchId,
            sku: proposal.sku,
            old_floor_price: proposal.old_floor_price,
            proposed_floor_price: proposal.proposed_floor_price,
            proposed_bundle: aiCopy?.bundle ?? proposal.proposed_bundle,
            live_talking_points: aiCopy?.brief ?? proposal.live_talking_points,
            status: "PENDING_APPROVAL",
          })
          .select("id")
          .single();
        if (proposalError) throwDbError(proposalError, "Gagal membuat proposal kalibrasi.");
        const proposalId = Math.trunc(n(asRow(proposalData)?.id));

        if (usedAi && aiCopy) {
          const { error: logError } = await supabase.from("audit_logs").insert({
            user_id: userId,
            proposal_id: proposalId,
            actor: "AI_AGENT",
            action: "AI_PROPOSAL_CREATED",
            details: {
              sku: proposal.sku,
              batch_id: batchId,
              proposed_floor_price: proposal.proposed_floor_price,
              model: aiModel,
              duration_ms: aiDuration,
            },
          });
          if (logError) throwDbError(logError, "Gagal mencatat audit log proposal.");
          trace.push({
            step: trace.length + 1,
            actor: "KENARI_MODEL",
            action: "AI_PROPOSAL_CREATED",
            args: {
              sku: proposal.sku,
              proposal_id: proposalId,
              proposed_floor_price: proposal.proposed_floor_price,
              model: aiModel,
              duration_ms: aiDuration,
            },
            status: "SUCCESS",
            detail: `Proposal AI oleh ${aiModel} (${aiDuration} ms) dibuat; floor price dari kalkulator; menunggu persetujuan manusia.`,
          });
        } else {
          const { error: logError } = await supabase.from("audit_logs").insert({
            user_id: userId,
            proposal_id: proposalId,
            actor: "SYSTEM",
            action: "FALLBACK_PROPOSAL_CREATED",
            details: {
              sku: proposal.sku,
              batch_id: batchId,
              proposed_floor_price: proposal.proposed_floor_price,
            },
          });
          if (logError) throwDbError(logError, "Gagal mencatat audit log proposal.");
          const reason = aiAttempted
            ? aiError || "AI tidak memberi usulan valid untuk SKU ini"
            : "";
          trace.push({
            step: trace.length + 1,
            actor: "SYSTEM_FALLBACK",
            action: "FALLBACK_PROPOSAL_CREATED",
            args: {
              sku: proposal.sku,
              proposal_id: proposalId,
              proposed_floor_price: proposal.proposed_floor_price,
            },
            status: "PENDING_APPROVAL",
            detail: reason
              ? `Proposal fallback deterministik dibuat (${reason}) dan menunggu persetujuan manusia.`
              : "Proposal fallback deterministik dibuat dan menunggu persetujuan manusia.",
          });
        }
        pendingProposals += 1;
      }
    }

    trace.forEach((step, index) => {
      step.step = index + 1;
    });

    return {
      batch_id: batchId,
      summary,
      unknown_skus: unknownSkus,
      items: items.map((item) => {
        const { standard_fee_rate, ...rest } = item;
        void standard_fee_rate;
        return rest;
      }),
      agent_trace: trace,
      pending_proposals: pendingProposals,
    };
  } catch (error) {
    // Best-effort cleanup so failed runs don't leave half-written batches.
    await supabase.from("settlement_batches").delete().eq("id", batchId).eq("user_id", userId);
    throw error;
  }
}

function mapAuditItemRow(row: Row): AuditItem {
  const gross = n(row.gross_sales);
  const net = n(row.net_profit);
  const feeActual = n(row.platform_fee_actual);
  const feeExpected = n(row.platform_fee_expected);
  const status = s(row.status) === "MARGIN_TIDAK_SEHAT" ? "MARGIN_TIDAK_SEHAT" : "MARGIN_SEHAT";
  return {
    sku: s(row.sku),
    name: s(row.product_name) || null,
    qty: Math.trunc(n(row.qty)),
    gross_sales: gross,
    hpp_base: n(row.hpp_base),
    current_price: n(row.current_price),
    floor_price: n(row.floor_price),
    platform_fee_actual: feeActual,
    platform_fee_expected: feeExpected,
    fee_overcharge: toMoney(Math.max(0, feeActual - feeExpected)),
    shipping_diff: n(row.shipping_diff),
    return_cost: n(row.return_cost),
    cash_leak: n(row.cash_leak),
    net_profit: net,
    margin_pct: gross > 0 ? Math.round((net / gross) * 100 * 100) / 100 : 0,
    status,
    hpp_effective: n(row.hpp_effective),
    proposed_floor_price: n(row.proposed_floor_price),
  };
}

export async function getAuditBatch(
  supabase: SupabaseClient,
  userId: string,
  batchId: number,
): Promise<AuditBatchResponse> {
  if (!Number.isFinite(batchId) || batchId <= 0) throw new HttpError(404, "Batch audit tidak ditemukan.");
  const { data: batchData, error: batchError } = await supabase
    .from("settlement_batches")
    .select("*")
    .eq("id", batchId)
    .eq("user_id", userId)
    .maybeSingle();
  if (batchError) throwDbError(batchError, "Gagal memuat batch audit.");
  const batch = asRow(batchData);
  if (!batch) throw new HttpError(404, `Batch audit #${batchId} tidak ditemukan.`);

  const { data: itemsData, error: itemsError } = await supabase
    .from("settlement_items")
    .select("*")
    .eq("batch_id", batchId)
    .eq("user_id", userId)
    .order("id", { ascending: true });
  if (itemsError) throwDbError(itemsError, "Gagal memuat rincian item audit.");

  const proposals = await listProposalsForBatch(supabase, userId, batchId);
  const rawUnknown = batch.unknown_skus;
  const unknownSkus = Array.isArray(rawUnknown)
    ? rawUnknown.map((value) => s(value)).filter(Boolean)
    : [];

  return {
    batch_id: Math.trunc(n(batch.id)),
    channel: s(batch.channel),
    filename: s(batch.filename),
    created_at: batch.created_at ? s(batch.created_at) : null,
    summary: {
      total_gmv: n(batch.total_gmv),
      total_net_profit: n(batch.total_net_profit),
      total_cash_leak: n(batch.total_cash_leak),
    },
    unknown_skus: unknownSkus,
    items: asRows(itemsData).map(mapAuditItemRow),
    proposals,
  };
}

export async function getDashboardSummary(
  supabase: SupabaseClient,
  userId: string,
): Promise<DashboardSummary> {
  const { data: batchData, error: batchError } = await supabase
    .from("settlement_batches")
    .select("id,channel,total_gmv,total_net_profit,total_cash_leak")
    .eq("user_id", userId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (batchError) throwDbError(batchError, "Gagal memuat ringkasan dashboard.");
  const latestRow = asRow(batchData);
  const latest = latestRow
    ? {
        id: Math.trunc(n(latestRow.id)),
        channel: s(latestRow.channel),
        total_gmv: n(latestRow.total_gmv),
        total_net_profit: n(latestRow.total_net_profit),
        total_cash_leak: n(latestRow.total_cash_leak),
      }
    : null;

  let unhealthyCount = 0;
  if (latest) {
    const { count, error } = await supabase
      .from("settlement_items")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("batch_id", latest.id)
      .eq("status", "MARGIN_TIDAK_SEHAT");
    if (error) throwDbError(error, "Gagal menghitung SKU tidak sehat.");
    unhealthyCount = count ?? 0;
  }

  const { count: pendingCount, error: pendingError } = await supabase
    .from("recalibration_proposals")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("status", "PENDING_APPROVAL");
  if (pendingError) throwDbError(pendingError, "Gagal menghitung proposal pending.");

  return {
    latest_batch: latest,
    unhealthy_margin_count: unhealthyCount,
    pending_hitl_count: pendingCount ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Proposals & HITL
// ---------------------------------------------------------------------------
interface ProductBrief {
  name: string;
  current_price: number;
  hpp_base: number;
}

async function hydrateProposals(
  supabase: SupabaseClient,
  userId: string,
  rows: Row[],
): Promise<HitlProposal[]> {
  if (rows.length === 0) return [];
  const skus = Array.from(new Set(rows.map((row) => s(row.sku)).filter(Boolean)));
  const briefs = new Map<string, ProductBrief>();
  if (skus.length > 0) {
    const { data, error } = await supabase
      .from("products")
      .select("sku,name,current_price,hpp_base")
      .eq("user_id", userId)
      .in("sku", skus);
    if (error) throwDbError(error, "Gagal memuat produk untuk proposal.");
    for (const raw of asRows(data)) {
      briefs.set(s(raw.sku), {
        name: s(raw.name),
        current_price: n(raw.current_price),
        hpp_base: n(raw.hpp_base),
      });
    }
  }

  return rows.map((row) => {
    const sku = s(row.sku);
    const brief = briefs.get(sku);
    return {
      id: Math.trunc(n(row.id)),
      batch_id: Math.trunc(n(row.batch_id)),
      sku,
      product_name: brief?.name ?? null,
      current_price: brief?.current_price ?? null,
      hpp_base: brief?.hpp_base ?? null,
      old_floor_price: n(row.old_floor_price),
      proposed_floor_price: n(row.proposed_floor_price),
      final_floor_price: row.final_floor_price == null ? null : n(row.final_floor_price),
      proposed_bundle: row.proposed_bundle == null ? null : s(row.proposed_bundle),
      live_talking_points: row.live_talking_points == null ? null : s(row.live_talking_points),
      live_webhook_status: row.live_webhook_status == null ? null : s(row.live_webhook_status),
      shopee_price_status: row.shopee_price_status == null ? null : s(row.shopee_price_status),
      status: s(row.status),
      created_at: row.created_at ? s(row.created_at) : null,
      reviewed_at: row.reviewed_at ? s(row.reviewed_at) : null,
    };
  });
}

export async function listProposals(
  supabase: SupabaseClient,
  userId: string,
  status: string = "PENDING_APPROVAL",
): Promise<HitlProposal[]> {
  const cleanStatus = validateProposalStatus(status);
  let query = supabase.from("recalibration_proposals").select("*").eq("user_id", userId);
  if (cleanStatus !== "ALL") query = query.eq("status", cleanStatus);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throwDbError(error, "Gagal memuat proposal.");
  return hydrateProposals(supabase, userId, asRows(data));
}

export async function listProposalsForBatch(
  supabase: SupabaseClient,
  userId: string,
  batchId: number,
): Promise<HitlProposal[]> {
  const { data, error } = await supabase
    .from("recalibration_proposals")
    .select("*")
    .eq("user_id", userId)
    .eq("batch_id", batchId)
    .order("id", { ascending: true });
  if (error) throwDbError(error, "Gagal memuat proposal batch.");
  return hydrateProposals(supabase, userId, asRows(data));
}

export interface ApproveRpcPayload {
  edited_floor_price?: number | null;
  edited_talking_points?: string | null;
  sync_to_internal_web?: boolean;
}

export async function approveProposalRpc(
  supabase: SupabaseClient,
  proposalId: number,
  payload: ApproveRpcPayload,
): Promise<Row> {
  const { data, error } = await supabase.rpc("approve_hitl_proposal", {
    p_proposal_id: proposalId,
    p_edited_floor_price: payload.edited_floor_price ?? null,
    p_edited_talking_points: payload.edited_talking_points ?? null,
    p_sync_to_internal_web: Boolean(payload.sync_to_internal_web),
  });
  if (error) throwDbError(error, "Gagal menyetujui proposal.");
  return asRow(data) ?? {};
}

export async function rejectProposalRpc(
  supabase: SupabaseClient,
  proposalId: number,
  reason: string,
): Promise<{ proposal_id: number; status: string; reason: string }> {
  const { data, error } = await supabase.rpc("reject_hitl_proposal", {
    p_proposal_id: proposalId,
    p_reason: reason || "",
  });
  if (error) throwDbError(error, "Gagal menolak proposal.");
  const row = asRow(data) ?? {};
  return {
    proposal_id: Math.trunc(n(row.proposal_id)),
    status: s(row.status, "REJECTED"),
    reason: s(row.reason),
  };
}

export async function regenerateProposalWithAi(
  supabase: SupabaseClient,
  userId: string,
  proposalId: number,
): Promise<{ model: string; duration_ms: number; proposal: HitlProposal }> {
  const { data: proposalData, error: proposalError } = await supabase
    .from("recalibration_proposals")
    .select("*")
    .eq("id", proposalId)
    .eq("user_id", userId)
    .maybeSingle();
  if (proposalError) throwDbError(proposalError, "Gagal memuat proposal.");
  const row = asRow(proposalData);
  if (!row) throw new HttpError(404, `Proposal #${proposalId} tidak ditemukan.`);
  if (s(row.status) !== "PENDING_APPROVAL") {
    throw new HttpError(
      409,
      "Hanya proposal berstatus PENDING_APPROVAL yang dapat ditulis ulang dengan AI.",
    );
  }
  if (!isKenariConfigured()) {
    throw new HttpError(
      503,
      "Kenari AI belum dikonfigurasi. Isi KENARI_API_KEY di frontend/.env.",
    );
  }

  const sku = s(row.sku);
  const products = await fetchProductsMap(supabase, userId, [sku]);
  const product = products.get(sku);
  const name = product?.name || sku;
  const currentPrice = product?.current_price ?? n(row.old_floor_price);
  const hppBase = product?.hpp_base ?? 0;
  const allProducts = await listProducts(supabase, userId);
  const companions: PromptCompanion[] = allProducts
    .filter(
      (candidate) =>
        candidate.sku !== sku && Number(candidate.stock ?? 0) >= MIN_COMPANION_STOCK,
    )
    .sort(
      (a, b) =>
        Number(b.current_price) - Number(b.hpp_effective) -
        (Number(a.current_price) - Number(a.hpp_effective)),
    )
    .slice(0, 5)
    .map((candidate) => ({
      sku: candidate.sku,
      name: candidate.name,
      price: candidate.current_price,
    }));

  const result = await kenariChat({
    messages: buildRegenerateMessages({
      sku,
      name,
      currentPrice,
      oldFloorPrice: n(row.old_floor_price),
      proposedFloorPrice: n(row.proposed_floor_price),
      hppBase,
      currentBundle: s(row.proposed_bundle),
      currentBrief: s(row.live_talking_points),
      companions,
    }),
    maxTokens: 900,
    temperature: 0.4,
  });
  if (!result.ok) {
    throw new HttpError(503, "Gagal menulis ulang proposal dengan AI. Coba lagi beberapa saat.");
  }
  const parsed = parseRegenerateAiCopy(result.text);
  if (!parsed) {
    throw new HttpError(503, "Gagal menulis ulang proposal dengan AI. Coba lagi beberapa saat.");
  }

  const { data: updated, error: updateError } = await supabase
    .from("recalibration_proposals")
    .update({
      proposed_bundle: parsed.bundle,
      live_talking_points: parsed.brief,
    })
    .eq("id", proposalId)
    .eq("user_id", userId)
    .eq("status", "PENDING_APPROVAL")
    .select("*")
    .single();
  if (updateError) throwDbError(updateError, "Gagal menyimpan proposal hasil AI.");

  const { error: logError } = await supabase.from("audit_logs").insert({
    user_id: userId,
    proposal_id: proposalId,
    actor: "AI_AGENT",
    action: "AI_PROPOSAL_REGENERATED",
    details: {
      sku,
      batch_id: Math.trunc(n(row.batch_id)),
      proposed_floor_price: n(row.proposed_floor_price),
      model: result.model,
      duration_ms: result.duration_ms,
    },
  });
  if (logError) throwDbError(logError, "Gagal mencatat audit log proposal.");

  const hydrated = await hydrateProposals(supabase, userId, [asRow(updated) ?? {}]);
  if (!hydrated[0]) throw new HttpError(404, `Proposal #${proposalId} tidak ditemukan.`);
  return { model: result.model, duration_ms: result.duration_ms, proposal: hydrated[0] };
}

export async function recordWebhookResults(
  supabase: SupabaseClient,
  userId: string,
  proposalId: number,
  liveStatus: string,
): Promise<void> {
  const { error: updateError } = await supabase
    .from("recalibration_proposals")
    .update({ live_webhook_status: liveStatus })
    .eq("id", proposalId)
    .eq("user_id", userId);
  if (updateError) throwDbError(updateError, "Gagal menyimpan status webhook.");
  const { error: logError } = await supabase.from("audit_logs").insert({
    user_id: userId,
    proposal_id: proposalId,
    actor: "SYSTEM",
    action: "WEBHOOKS_DISPATCHED",
    details: {
      live_webhook_status: liveStatus,
    },
  });
  if (logError) throwDbError(logError, "Gagal mencatat status webhook.");
}

export async function recordShopeePriceResult(
  supabase: SupabaseClient,
  userId: string,
  proposalId: number,
  sku: string,
  price: number,
  status: string,
): Promise<void> {
  const { error: updateError } = await supabase
    .from("recalibration_proposals")
    .update({ shopee_price_status: status })
    .eq("id", proposalId)
    .eq("user_id", userId);
  if (updateError) throwDbError(updateError, "Gagal menyimpan status harga Shopee.");
  const { error: logError } = await supabase.from("audit_logs").insert({
    user_id: userId,
    proposal_id: proposalId,
    actor: "SYSTEM",
    action: "SHOPEE_PRICE_SYNCED",
    details: { sku, price, shopee_price_status: status },
  });
  if (logError) throwDbError(logError, "Gagal mencatat status harga Shopee.");
}

export async function listAuditLogs(
  supabase: SupabaseClient,
  userId: string,
  limit = 100,
): Promise<AuditLogEntry[]> {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id,proposal_id,actor,action,details,created_at,recalibration_proposals(live_webhook_status)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(safeLimit);
  if (error) throwDbError(error, "Gagal memuat audit trail.");
  return asRows(data).map((row) => {
    const proposal = Array.isArray(row.recalibration_proposals)
      ? asRow(row.recalibration_proposals[0])
      : asRow(row.recalibration_proposals);
    return {
      id: Math.trunc(n(row.id)),
      proposal_id: row.proposal_id == null ? null : Math.trunc(n(row.proposal_id)),
      actor: s(row.actor),
      action: s(row.action),
      details: asRow(row.details) ?? {},
      created_at: row.created_at ? s(row.created_at) : null,
      live_webhook_status: proposal ? s(proposal.live_webhook_status) || null : null,
    };
  });
}

// ---------------------------------------------------------------------------
// Internal Web
// ---------------------------------------------------------------------------
function mapInternalWebItem(row: Row, product?: Product | null): InternalWebItem {
  const webPrice = n(row.web_price);
  const floorPrice = product?.floor_price ?? 0;
  return {
    id: Math.trunc(n(row.id)),
    sku: s(row.sku),
    display_title: s(row.display_title),
    web_price: webPrice,
    promo_badge: s(row.promo_badge),
    short_description: s(row.short_description),
    is_published: Boolean(row.is_published),
    last_synced_at: row.last_synced_at ? s(row.last_synced_at) : null,
    product_name: product?.name ?? null,
    floor_price: floorPrice,
    current_price: product?.current_price ?? null,
    below_floor_warning: webPrice < floorPrice,
  };
}

export async function listInternalWebItems(
  supabase: SupabaseClient,
  userId: string,
): Promise<InternalWebItem[]> {
  const { data, error } = await supabase
    .from("internal_web_items")
    .select("*")
    .eq("user_id", userId)
    .order("id", { ascending: true });
  if (error) throwDbError(error, "Gagal memuat item Web Internal.");
  const rows = asRows(data);
  const skus = rows.map((row) => s(row.sku)).filter(Boolean);
  const products = await fetchProductsMap(supabase, userId, skus);
  return rows.map((row) => mapInternalWebItem(row, products.get(s(row.sku))));
}

export async function generateInternalWebCopyWithAi(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
): Promise<GeneratedWebCopy> {
  const cleanSku = s(sku).trim();
  if (!cleanSku) throw new HttpError(404, "Produk tidak ditemukan.");
  const products = await fetchProductsMap(supabase, userId, [cleanSku]);
  const product = products.get(cleanSku);
  if (!product) throw new HttpError(404, `Produk dengan SKU ${cleanSku} tidak ditemukan.`);
  if (!isKenariConfigured()) {
    throw new HttpError(
      503,
      "Kenari AI belum dikonfigurasi. Isi KENARI_API_KEY di frontend/.env.",
    );
  }

  const result = await kenariChat({
    messages: buildInternalWebMessages({
      sku: cleanSku,
      name: product.name,
      currentPrice: product.current_price,
      floorPrice: product.floor_price,
      stock: product.stock,
    }),
    maxTokens: 500,
    temperature: 0.5,
  });
  if (!result.ok) {
    throw new HttpError(503, "Gagal menulis dengan AI. Coba lagi beberapa saat.");
  }
  const parsed = parseInternalWebCopy(result.text);
  if (!parsed) {
    throw new HttpError(503, "Gagal menulis dengan AI. Coba lagi beberapa saat.");
  }
  return { sku: cleanSku, model: result.model, ...parsed };
}

export async function updateInternalWebItem(
  supabase: SupabaseClient,
  userId: string,
  sku: string,
  payload: {
    display_title?: string;
    web_price?: number;
    promo_badge?: string;
    short_description?: string;
    is_published?: boolean;
  },
): Promise<InternalWebItem> {
  const cleanSku = s(sku).trim();
  const displayTitle = s(payload.display_title).trim();
  const webPrice = Number(payload.web_price);
  if (!cleanSku) throw new HttpError(422, "SKU wajib diisi.");
  if (!displayTitle || displayTitle.length > 180) {
    throw new HttpError(422, "Nama tampilan wajib diisi (maksimal 180 karakter).");
  }
  if (!Number.isFinite(webPrice) || webPrice <= 0) {
    throw new HttpError(422, "Harga web internal harus lebih besar dari 0.");
  }
  const promoBadge = s(payload.promo_badge).slice(0, 50);
  const shortDescription = s(payload.short_description);
  const isPublished = Boolean(payload.is_published);

  const products = await fetchProductsMap(supabase, userId, [cleanSku]);
  const product = products.get(cleanSku);
  if (!product) throw new HttpError(404, `Produk dengan SKU ${cleanSku} tidak ditemukan.`);

  const { data, error } = await supabase
    .from("internal_web_items")
    .upsert(
      {
        user_id: userId,
        sku: cleanSku,
        display_title: displayTitle,
        web_price: webPrice,
        promo_badge: promoBadge,
        short_description: shortDescription,
        is_published: isPublished,
        last_synced_at: new Date().toISOString(),
      },
      { onConflict: "user_id,sku" },
    )
    .select("*")
    .single();
  if (error) throwDbError(error, "Gagal menyimpan item Web Internal.");
  return mapInternalWebItem(asRow(data) ?? {}, product);
}

export async function getPublicFeed(
  supabase: SupabaseClient,
  userId: string,
): Promise<PublicFeedItem[]> {
  const { data, error } = await supabase
    .from("internal_web_items")
    .select("sku,display_title,web_price,promo_badge,short_description,last_synced_at")
    .eq("user_id", userId)
    .eq("is_published", true)
    .order("id", { ascending: true });
  if (error) throwDbError(error, "Gagal memuat feed publik.");
  return asRows(data).map((row) => ({
    sku: s(row.sku),
    display_title: s(row.display_title),
    web_price: n(row.web_price),
    promo_badge: s(row.promo_badge),
    short_description: s(row.short_description),
    last_synced_at: row.last_synced_at ? s(row.last_synced_at) : null,
  }));
}

export type { AgentTraceStep };
