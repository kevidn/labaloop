import { requireAuth } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";

export const GET = withApi(async () => {
  const { profile } = await requireAuth();
  return { user: profile };
});
