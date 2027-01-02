import { requireAuth } from "@/lib/server/auth";
import { simulateDiscount } from "@/lib/server/data";
import { readJsonBody, withApi } from "@/lib/server/http";

export const POST = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const body = await readJsonBody<{ sku?: unknown; discount_pct?: unknown }>(request);
  return simulateDiscount(
    supabase,
    user.id,
    String(body.sku ?? "").trim(),
    Number(body.discount_pct),
  );
});
