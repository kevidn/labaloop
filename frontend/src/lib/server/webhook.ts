// Webhook dispatcher untuk brief iklan (sebelumnya juga sengketa; fitur sengketa dihapus).

import { STATUS_CODES } from "node:http";

import { formatIdr } from "@/lib/audit/calculator";

const WEBHOOK_TIMEOUT_MS = 15_000;

function statusLabel(code: number): string {
  const reason = (STATUS_CODES[code] || "").toUpperCase().replace(/ /g, "_");
  if (code >= 200 && code < 300) return reason ? `HTTP_${code}_${reason}` : `HTTP_${code}`;
  return reason ? `FAILED: HTTP_${code}_${reason}` : `FAILED: HTTP_${code}`;
}

function failure(prefix: string, error: unknown): string {
  const name = error instanceof Error ? error.name : "Error";
  const detail = (error instanceof Error ? error.message : String(error))
    .replace(/\n/g, " ")
    .trim()
    .slice(0, 180);
  return detail ? `FAILED: ${prefix}: ${name}: ${detail}` : `FAILED: ${prefix}: ${name}`;
}

export interface WebhookProposal {
  proposal_id: number | string;
  batch_id: number | string;
  sku: string;
  product_name: string;
  final_floor_price: number;
  proposed_bundle: string;
  live_talking_points: string;
}

export function buildLiveMessage(proposal: WebhookProposal): string {
  const sku = proposal.sku || "-";
  const finalFloor = Number(proposal.final_floor_price || 0);
  const bundle = (proposal.proposed_bundle || "-").trim();
  const talkingPoints = (proposal.live_talking_points || "-").trim();
  return [
    "🚨 **LabaLoop Studio Iklan — Harga Terkunci**",
    `**SKU:** ${sku} — ${proposal.product_name}`,
    `**Floor Price:** ${formatIdr(finalFloor)} (JANGAN dijual di bawah harga ini)`,
    "",
    "**Paket Bundling:**",
    bundle,
    "",
    "**Brief Generate Video Iklan AI:**",
    talkingPoints,
  ].join("\n");
}

export function buildLivePayload(
  webhookUrl: string,
  proposal: WebhookProposal,
): Record<string, unknown> {
  const message = buildLiveMessage(proposal);
  const parsed = new URL(webhookUrl);
  const host = parsed.hostname.toLowerCase();

  if (host.includes("discord.com") || host.includes("discordapp.com")) {
    return { content: message };
  }

  if (host.includes("api.telegram.org")) {
    const chatId =
      parsed.searchParams.get("chat_id") || process.env.TELEGRAM_CHAT_ID || "";
    if (!chatId) {
      throw new Error(
        "TELEGRAM_CHAT_ID belum diatur untuk webhook Telegram (isi env atau query ?chat_id=).",
      );
    }
    return { chat_id: chatId, text: message };
  }

  return {
    event: "LABALOOP_LIVE_GUARDRAIL",
    proposal_id: proposal.proposal_id,
    batch_id: proposal.batch_id,
    sku: proposal.sku,
    product_name: proposal.product_name,
    final_floor_price: Number(proposal.final_floor_price || 0),
    proposed_bundle: proposal.proposed_bundle || "",
    live_talking_points: proposal.live_talking_points || "",
    content: message,
    text: message,
  };
}

async function postJson(url: string, payload: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    cache: "no-store",
  });
}

/** Returns "HTTP_200_OK" / "HTTP_204_NO_CONTENT" or "FAILED: <detail>". Never throws. */
export async function sendLiveGuardrailWebhook(
  webhookUrl: string,
  proposal: WebhookProposal,
): Promise<string> {
  if (!webhookUrl) return "FAILED: LIVE_TEAM_WEBHOOK_URL belum diatur";
  try {
    const payload = buildLivePayload(webhookUrl, proposal);
    const response = await postJson(webhookUrl, payload);
    return statusLabel(response.status);
  } catch (error) {
    return failure("webhook iklan", error);
  }
}
