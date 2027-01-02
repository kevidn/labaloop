import type { SupabaseClient, User } from "@supabase/supabase-js";

import type { AuthUser } from "@/lib/api";

import { throwDbError } from "./http";

/** Loads the profile row created by the auth trigger; inserts a safe fallback if missing. */
export async function ensureProfileForUser(
  supabase: SupabaseClient,
  user: User,
): Promise<AuthUser> {
  const email = user.email || "";
  const fullName = String((user.user_metadata?.full_name as string | undefined) || "");

  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,full_name,role,created_at")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throwDbError(error, "Gagal memuat profil pengguna.");

  if (data) {
    return {
      id: String(data.id),
      email: String(data.email || email),
      full_name: String(data.full_name || ""),
      role: data.role === "admin" ? "admin" : "user",
    };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("profiles")
    .insert({ id: user.id, email, full_name: fullName, role: "user" })
    .select("id,email,full_name,role")
    .single();
  if (insertError) {
    throwDbError(
      insertError,
      "Profil pengguna tidak ditemukan. Pastikan migrasi Supabase (0001_init.sql) sudah dijalankan.",
    );
  }
  return {
    id: String(inserted.id),
    email: String(inserted.email || email),
    full_name: String(inserted.full_name || ""),
    role: inserted.role === "admin" ? "admin" : "user",
  };
}
