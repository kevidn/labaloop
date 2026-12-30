import { requireAuth } from "@/lib/server/auth";
import { generateInternalWebCopyWithAi } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const POST = withApi<{ sku: string }>(async (_request, { params }) => {
  const { sku } = await params;
  const { supabase, user } = await requireAuth();
  return generateInternalWebCopyWithAi(supabase, user.id, decodeURIComponent(sku));
});
