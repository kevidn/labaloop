import { requireAuth } from "@/lib/server/auth";
import { regenerateProposalWithAi } from "@/lib/server/data";
import { HttpError, withApi } from "@/lib/server/http";

export const POST = withApi<{ id: string }>(async (_request, { params }) => {
  const { id } = await params;
  const proposalId = Number(id);
  if (!Number.isInteger(proposalId) || proposalId <= 0) {
    throw new HttpError(404, `Proposal #${id} tidak ditemukan.`);
  }
  const { supabase, user } = await requireAuth();
  return regenerateProposalWithAi(supabase, user.id, proposalId);
});
