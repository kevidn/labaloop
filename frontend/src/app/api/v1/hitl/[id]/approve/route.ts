import { requireAuth } from "@/lib/server/auth";
import {
  approveProposalRpc,
  recordShopeePriceResult,
  recordWebhookResults,
} from "@/lib/server/data";
import { HttpError, readJsonBody, withApi } from "@/lib/server/http";
import { getShopeeConfig, pushShopeePriceForUser } from "@/lib/server/shopee";
import { isShopeeDemoMode, pushShopeePriceDemo } from "@/lib/server/shopee-demo";
import {
  sendLiveGuardrailWebhook,
  type WebhookProposal,
} from "@/lib/server/webhook";

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const POST = withApi<{ id: string }>(async (request, { params }) => {
  const { id } = await params;
  const proposalId = Number(id);
  if (!Number.isInteger(proposalId) || proposalId <= 0) {
    throw new HttpError(404, "Proposal tidak ditemukan.");
  }

  const body = await readJsonBody<{
    edited_floor_price?: unknown;
    edited_talking_points?: unknown;
    sync_to_internal_web?: unknown;
    sync_to_shopee?: unknown;
  }>(request);

  let editedFloor: number | null = null;
  if (body.edited_floor_price !== undefined && body.edited_floor_price !== null && body.edited_floor_price !== "") {
    editedFloor = Number(body.edited_floor_price);
    if (!Number.isFinite(editedFloor) || editedFloor <= 0) {
      throw new HttpError(422, "Floor price final harus lebih besar dari 0.");
    }
  }
  const editedTalking =
    body.edited_talking_points === undefined || body.edited_talking_points === null
      ? null
      : String(body.edited_talking_points);
  const syncInternalWeb = Boolean(body.sync_to_internal_web);
  const syncShopee = Boolean(body.sync_to_shopee);

  const { supabase, user } = await requireAuth();
  const approved = await approveProposalRpc(supabase, proposalId, {
    edited_floor_price: editedFloor,
    edited_talking_points: editedTalking,
    sync_to_internal_web: syncInternalWeb,
  });

  const finalFloor = toNumber(approved.final_floor_price);
  const proposal: WebhookProposal = {
    proposal_id: proposalId,
    batch_id: toNumber(approved.batch_id),
    sku: String(approved.sku ?? ""),
    product_name: String(approved.product_name ?? ""),
    final_floor_price: finalFloor,
    proposed_bundle: String(approved.proposed_bundle ?? ""),
    live_talking_points: String(approved.live_talking_points ?? ""),
  };

  const liveStatus = await sendLiveGuardrailWebhook(
    process.env.LIVE_TEAM_WEBHOOK_URL || "",
    proposal,
  );

  try {
    await recordWebhookResults(supabase, user.id, proposalId, liveStatus);
  } catch (error) {
    // Approval is already committed; webhook status persistence must not roll it back.
    console.error("[hitl] failed to persist webhook statuses:", error);
  }

  let shopeeStatus: string | null = null;
  if (syncShopee) {
    const shopeeConfig = getShopeeConfig();
    shopeeStatus = isShopeeDemoMode(shopeeConfig)
      ? await pushShopeePriceDemo(supabase, user.id, proposal.sku, finalFloor)
      : await pushShopeePriceForUser(supabase, user.id, proposal.sku, finalFloor, shopeeConfig);
    try {
      await recordShopeePriceResult(
        supabase,
        user.id,
        proposalId,
        proposal.sku,
        finalFloor,
        shopeeStatus,
      );
    } catch (error) {
      console.error("[hitl] failed to persist Shopee price status:", error);
    }
  }

  return {
    proposal_id: proposalId,
    status: "APPROVED",
    final_floor_price: finalFloor,
    hpp_effective: toNumber(approved.hpp_effective),
    live_webhook_status: liveStatus,
    internal_web_synced: Boolean(approved.internal_web_synced),
    shopee_price_status: shopeeStatus,
  };
});
