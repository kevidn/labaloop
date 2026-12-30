import { requireAuth } from "@/lib/server/auth";
import { listAuditLogs } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const rawLimit = Number(request.nextUrl.searchParams.get("limit") || 100);
  const limit = Number.isFinite(rawLimit) ? rawLimit : 100;
  return listAuditLogs(supabase, user.id, limit);
});
