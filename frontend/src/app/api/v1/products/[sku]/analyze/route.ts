import { requireAuth } from "@/lib/server/auth";
import { analyzeProductWithAi } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const POST = withApi<{ sku: string }>(async (_request, { params }) => {
  const { sku } = await params;
  const { supabase, user } = await requireAuth();
  return analyzeProductWithAi(supabase, user.id, decodeURIComponent(sku));
});
