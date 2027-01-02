import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const anonKey = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE ||
    ""
  ).trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export async function createSupabaseServerClient(): Promise<SupabaseClient | null> {
  const config = getSupabaseConfig();
  if (!config) return null;
  const cookieStore = await cookies();
  return createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies; middleware/route handlers can.
        }
      },
    },
  });
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: "admin" | "user";
}

export interface AuthContext {
  configured: boolean;
  supabase: SupabaseClient | null;
  user: User | null;
  profile: Profile | null;
}

export async function getAuthContext(): Promise<AuthContext> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { configured: false, supabase: null, user: null, profile: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { configured: true, supabase, user: null, profile: null };
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("id,email,full_name,role")
    .eq("id", user.id)
    .maybeSingle();

  const profile: Profile = profileRow
    ? {
        id: String(profileRow.id),
        email: String(profileRow.email || user.email || ""),
        full_name: String(profileRow.full_name || ""),
        role: profileRow.role === "admin" ? "admin" : "user",
      }
    : {
        id: user.id,
        email: user.email || "",
        full_name: String((user.user_metadata?.full_name as string | undefined) || ""),
        role: "user",
      };

  return { configured: true, supabase, user, profile };
}
