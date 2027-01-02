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
      <div className="flex-1 min-h-screen bg-slate-50/50 lg:pl-[240px]">
        <main className="px-8 py-7">
          <div className="mx-auto max-w-[1120px] space-y-6">{children}</div>
        </main>
      </div>
    </>
  );
}
