import { redirect } from "next/navigation";

import Sidebar from "@/components/Sidebar";
import { getAuthContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const ctx = await getAuthContext();
  if (!ctx.configured) redirect("/login?setup=1");
  if (!ctx.user || !ctx.profile) redirect("/login");

  return (
    <>
      <Sidebar user={ctx.profile} />
      <div className="min-h-screen bg-slate-50 lg:pl-64">
        <main className="min-h-screen pt-14 lg:pt-0">{children}</main>
      </div>
    </>
  );
}
