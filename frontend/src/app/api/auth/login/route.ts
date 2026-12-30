import { createSupabaseServerClient } from "@/lib/supabase/server";
import { HttpError, readJsonBody, withApi } from "@/lib/server/http";
import { ensureProfileForUser } from "@/lib/server/profile";

export const POST = withApi(async (request) => {
  const body = await readJsonBody<{ email?: unknown; password?: unknown }>(request);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password) throw new HttpError(422, "Email dan kata sandi wajib diisi.");

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    throw new HttpError(
      503,
      "Supabase belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di frontend/.env.local.",
    );
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (error?.message.toLowerCase().includes("email not confirmed")) {
      throw new HttpError(403, "Email belum dikonfirmasi. Cek kotak masuk Anda terlebih dahulu.");
    }
    throw new HttpError(401, "Email atau kata sandi salah.");
  }

  const user = await ensureProfileForUser(supabase, data.user);
  return { user };
});
