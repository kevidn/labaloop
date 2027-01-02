import type { SupabaseClient, User } from "@supabase/supabase-js";

import { getAuthContext, type Profile } from "@/lib/supabase/server";

import { HttpError } from "./http";

export interface AuthedContext {
  supabase: SupabaseClient;
  user: User;
  profile: Profile;
}

export async function requireAuth(): Promise<AuthedContext> {
  const ctx = await getAuthContext();
  if (!ctx.configured) {
    throw new HttpError(
      503,
      "Supabase belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY di frontend/.env.local.",
    );
  }
  if (!ctx.supabase || !ctx.user || !ctx.profile) {
    throw new HttpError(401, "Silakan masuk terlebih dahulu.");
  }
  return { supabase: ctx.supabase, user: ctx.user, profile: ctx.profile };
}

export async function requireAdmin(): Promise<AuthedContext> {
  const ctx = await requireAuth();
  if (ctx.profile.role !== "admin") {
    throw new HttpError(403, "Halaman ini hanya untuk admin.");
  }
  return ctx;
}
