import { requireAdmin } from "@/lib/server/auth";
import { HttpError, readJsonBody, throwDbError, withApi } from "@/lib/server/http";
import { mapAdminUser } from "@/lib/server/users";

export const PATCH = withApi<{ id: string }>(async (request, { params }) => {
  const { id } = await params;
  const { supabase, user } = await requireAdmin();
  const body = await readJsonBody<{ role?: unknown }>(request);
  const role = String(body.role ?? "");
  if (role !== "admin" && role !== "user") {
    throw new HttpError(422, "Role harus 'admin' atau 'user'.");
  }
  if (id === user.id && role !== "admin") {
    throw new HttpError(422, "Anda tidak dapat menurunkan role akun Anda sendiri.");
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({ role })
    .eq("id", id)
    .select("id,email,full_name,role,created_at")
    .maybeSingle();
  if (error) throwDbError(error, "Gagal memperbarui role pengguna.");
  if (!data) throw new HttpError(404, "Pengguna tidak ditemukan.");
  return mapAdminUser(data as Record<string, unknown>);
});
