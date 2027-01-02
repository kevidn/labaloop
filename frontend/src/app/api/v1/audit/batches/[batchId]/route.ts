import { requireAuth } from "@/lib/server/auth";
import { getAuditBatch } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi<{ batchId: string }>(async (_request, { params }) => {
  const { batchId } = await params;
  const { supabase, user } = await requireAuth();
  return getAuditBatch(supabase, user.id, Number(batchId));
});
