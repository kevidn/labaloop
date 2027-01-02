import { requireAdmin } from "@/lib/server/auth";
import { throwDbError, withApi } from "@/lib/server/http";
import { mapAdminUser } from "@/lib/server/users";

export const GET = withApi(async () => {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,full_name,role,created_at")
    .order("created_at", { ascending: true });
  if (error) throwDbError(error, "Gagal memuat daftar pengguna.");
  return (data ?? []).map((row) => mapAdminUser(row as Record<string, unknown>));
});
