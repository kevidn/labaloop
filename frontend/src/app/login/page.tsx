import { redirect } from "next/navigation";

import LoginForm from "@/components/LoginForm";
import { getAuthContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; setup?: string }>;
}) {
  const ctx = await getAuthContext();
  if (ctx.user && ctx.profile) redirect("/dashboard");

  const params = await searchParams;
  const rawNext = params.next || "";
  const nextPath =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";

  return <LoginForm configured={ctx.configured} nextPath={nextPath} />;
}
