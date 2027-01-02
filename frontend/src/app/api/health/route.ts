import { getSupabaseConfig } from "@/lib/supabase/server";
import { withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const config = getSupabaseConfig();
  let database = "disconnected";
  if (config) {
    try {
      const response = await fetch(`${config.url}/auth/v1/settings`, {
        headers: { apikey: config.anonKey },
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      if (response.ok) database = "connected";
    } catch {
      database = "disconnected";
    }
  }
  return {
    status: database === "connected" ? "ok" : "degraded",
    database,
    mcp_server: "not_ready",
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
});
