import { requireAuth } from "@/lib/server/auth";
import { listInternalWebItems } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const { supabase, user } = await requireAuth();
  return listInternalWebItems(supabase, user.id);
});
