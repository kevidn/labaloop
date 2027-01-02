import { createSupabaseServerClient } from "@/lib/supabase/server";
import { HttpError, readJsonBody, withApi } from "@/lib/server/http";
import { ensureProfileForUser } from "@/lib/server/profile";

export const POST = withApi(async (request) => {
  const body = await readJsonBody<{ full_name?: unknown; email?: unknown; password?: unknown }>(request);
  const fullName = String(body.full_name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");

  if (!fullName) throw new HttpError(422, "Nama lengkap wajib diisi.");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(422, "Format email tidak valid.");
  }
  if (password.length < 6) throw new HttpError(422, "Kata sandi minimal 6 karakter.");

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    throw new HttpError(
      503,
      "Supabase belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di frontend/.env.local.",
    );
  }

  const appOrigin = (process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin).replace(/\/+$/, "");
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${appOrigin}/login`,
    },
  });
  if (error) {
    const lower = error.message.toLowerCase();
    if (lower.includes("already registered") || lower.includes("already been registered")) {
      throw new HttpError(409, "Email sudah terdaftar. Silakan masuk.");
    }
    throw new HttpError(400, error.message || "Pendaftaran gagal.");
  }

  if (!data.session || !data.user) {
    return { requires_confirmation: true };
  }

  const user = await ensureProfileForUser(supabase, data.user);
  return { requires_confirmation: false, user };
});
