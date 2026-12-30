import { requireAuth } from "@/lib/server/auth";
import { rejectProposalRpc } from "@/lib/server/data";
import { HttpError, readJsonBody, withApi } from "@/lib/server/http";

export const POST = withApi<{ id: string }>(async (request, { params }) => {
  const { id } = await params;
  const proposalId = Number(id);
  if (!Number.isInteger(proposalId) || proposalId <= 0) {
    throw new HttpError(404, "Proposal tidak ditemukan.");
  }
  let body: { reason?: unknown } = {};
  try {
    body = await readJsonBody<{ reason?: unknown }>(request);
  } catch {
    body = {};
  }
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  const { supabase } = await requireAuth();
  return rejectProposalRpc(supabase, proposalId, reason);
});
