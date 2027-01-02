import { requireAuth } from "@/lib/server/auth";
import { getPublicFeed } from "@/lib/server/data";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const { supabase, user } = await requireAuth();
  return getPublicFeed(supabase, user.id);
});
