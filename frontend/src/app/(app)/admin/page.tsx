import { redirect } from "next/navigation";
import { Users } from "lucide-react";

import AdminUsersPanel from "@/components/AdminUsersPanel";
import { getAuthContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const ctx = await getAuthContext();
  if (!ctx.profile) redirect("/login");
  if (ctx.profile.role !== "admin") redirect("/dashboard");

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-700">
          <Users className="h-4 w-4" aria-hidden />
          Area Admin
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Kelola Pengguna Platform
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-slate-600">
          Lihat seluruh akun LabaLoop dan atur peran admin atau user biasa. Data
          audit setiap pengguna tetap terisolasi sesuai pemiliknya.
        </p>
      </div>

      <AdminUsersPanel currentUserId={ctx.profile.id} />
    </div>
  );
}
