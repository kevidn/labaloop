import { requireAuth } from "@/lib/server/auth";
import { throwDbError, withApi } from "@/lib/server/http";

export const POST = withApi(async () => {
  const { supabase, user } = await requireAuth();
  const { error } = await supabase.from("shopee_shops").delete().eq("user_id", user.id);
  if (error) throwDbError(error, "Gagal memutus koneksi toko Shopee.");
  return { connected: false };
});
