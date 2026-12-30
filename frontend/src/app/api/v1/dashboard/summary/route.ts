import { requireAuth } from "@/lib/server/auth";
import { getDashboardSummary } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const { supabase, user } = await requireAuth();
  return getDashboardSummary(supabase, user.id);
});
