import { createSupabaseServerClient } from "@/lib/supabase/server";
import { withApi } from "@/lib/server/http";

export const POST = withApi(async () => {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  return { ok: true };
});
