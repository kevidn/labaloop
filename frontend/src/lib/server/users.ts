import type { AdminUser } from "@/lib/api";

export function mapAdminUser(row: Record<string, unknown>): AdminUser {
  return {
    id: String(row.id),
    email: String(row.email || ""),
    full_name: String(row.full_name || ""),
    role: row.role === "admin" ? "admin" : "user",
    created_at: row.created_at ? String(row.created_at) : null,
  };
}
