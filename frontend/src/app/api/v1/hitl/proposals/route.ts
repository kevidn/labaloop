import { requireAuth } from "@/lib/server/auth";
import { listProposals } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const status = request.nextUrl.searchParams.get("status") || "PENDING_APPROVAL";
  return listProposals(supabase, user.id, status);
});
