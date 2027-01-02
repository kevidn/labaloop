import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/server/auth";
import { createVideoJob, listVideoJobs } from "@/lib/server/data";
import { readJsonBody, withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const { supabase, user } = await requireAuth();
  return listVideoJobs(supabase, user.id);
});

export const POST = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const body = await readJsonBody<{ sku?: unknown }>(request);
  const job = await createVideoJob(supabase, user.id, String(body.sku ?? ""));
  return NextResponse.json(job, { status: 201 });
});
