import {
  MAX_FILE_SIZE_BYTES,
  loadDemoSettlementData,
  validateAndParseFile,
  type SettlementRow,
} from "@/lib/audit/calculator";
import { requireAuth } from "@/lib/server/auth";
import { runAuditFromRows } from "@/lib/server/data";
import { HttpError, withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const POST = withApi(async (request) => {
  const { supabase, user } = await requireAuth();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(422, "Permintaan audit harus berupa multipart form-data.");
  }

  const useDemo = String(form.get("use_demo_data") ?? "").toLowerCase() === "true";
  const channel = String(form.get("channel") ?? "Shopee_Sim");
  const feeRate = Number(form.get("standard_fee_rate") ?? 0.085);
  if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate >= 1) {
    throw new HttpError(
      422,
      "standard_fee_rate harus berada di antara 0 dan 1 (contoh 0.085 untuk 8,5%).",
    );
  }

  let rows: SettlementRow[];
  let filename: string;

  if (useDemo) {
    rows = loadDemoSettlementData();
    filename = "demo_settlement.csv";
  } else {
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new HttpError(
        422,
        "Unggah file settlement (.csv/.json) atau aktifkan use_demo_data.",
      );
    }
    filename = file.name || "upload";
    const ext = filename.toLowerCase().split(".").pop() || "";
    if (ext !== "csv" && ext !== "json") {
      throw new HttpError(422, "Format file tidak didukung. Gunakan file .csv atau .json.");
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new HttpError(422, "Ukuran file melebihi batas maksimal 5 MB.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    try {
      rows = validateAndParseFile(bytes, ext);
    } catch (error) {
      throw new HttpError(422, error instanceof Error ? error.message : "File tidak valid.");
    }
  }

  return runAuditFromRows(supabase, user.id, {
    rows,
    filename,
    channel,
    standardFeeRate: feeRate,
  });
});
