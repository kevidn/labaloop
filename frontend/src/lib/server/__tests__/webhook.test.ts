import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildLiveMessage,
  buildLivePayload,
  sendLiveGuardrailWebhook,
  type WebhookProposal,
} from "../webhook";

const proposal: WebhookProposal = {
  proposal_id: 12,
  batch_id: 7,
  sku: "KR-04",
  product_name: "Kardigan Rajut Cable Knit",
  final_floor_price: 102500,
  proposed_bundle: "Paket Bundling Hemat",
  live_talking_points: "Jangan jual di bawah floor price.",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("webhook payload builders", () => {
  it("builds the live message with SKU, floor price and talking points", () => {
    const message = buildLiveMessage(proposal);
    expect(message).toContain("KR-04");
    expect(message).toContain("Rp102.500");
    expect(message).toContain("Paket Bundling Hemat");
    expect(message).toContain("Jangan jual di bawah floor price.");
    expect(message).toContain("**Brief Generate Video Iklan AI:**");
    expect(message).not.toContain("Talking Points Host Live");
  });

  it("adapts live payload for Discord, Telegram and generic webhooks", () => {
    const discord = buildLivePayload("https://discord.com/api/webhooks/1/2", proposal);
    expect(discord).toEqual({ content: buildLiveMessage(proposal) });

    const telegram = buildLivePayload(
      "https://api.telegram.org/botTOKEN/sendMessage?chat_id=12345",
      proposal,
    );
    expect(telegram).toEqual({ chat_id: "12345", text: buildLiveMessage(proposal) });

    vi.stubEnv("TELEGRAM_CHAT_ID", "999");
    const telegramFromEnv = buildLivePayload(
      "https://api.telegram.org/botTOKEN/sendMessage",
      proposal,
    );
    expect(telegramFromEnv).toEqual({ chat_id: "999", text: buildLiveMessage(proposal) });

    vi.stubEnv("TELEGRAM_CHAT_ID", "");
    expect(() =>
      buildLivePayload("https://api.telegram.org/botTOKEN/sendMessage", proposal),
    ).toThrow(/TELEGRAM_CHAT_ID/);

    const generic = buildLivePayload("https://hooks.example.com/live", proposal);
    expect(generic).toMatchObject({
      event: "LABALOOP_LIVE_GUARDRAIL",
      proposal_id: 12,
      sku: "KR-04",
      final_floor_price: 102500,
    });
  });
});

describe("webhook senders", () => {
  it("reports missing webhook URLs without throwing", async () => {
    expect(await sendLiveGuardrailWebhook("", proposal)).toMatch(/^FAILED: .*LIVE_TEAM_WEBHOOK_URL/);
  });

  it("returns HTTP status labels from fetch responses", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response("{}", { status: 500 }))
      .mockRejectedValueOnce(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);

    expect(await sendLiveGuardrailWebhook("https://hooks.example.com/live", proposal)).toBe(
      "HTTP_204_NO_CONTENT",
    );
    expect(await sendLiveGuardrailWebhook("https://hooks.example.com/live", proposal)).toBe(
      "FAILED: HTTP_500_INTERNAL_SERVER_ERROR",
    );
    expect(await sendLiveGuardrailWebhook("https://hooks.example.com/live", proposal)).toBe(
      "FAILED: webhook iklan: Error: network down",
    );

    const firstCall = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(firstCall[0]).toBe("https://hooks.example.com/live");
    expect(JSON.parse(String(firstCall[1].body)).event).toBe("LABALOOP_LIVE_GUARDRAIL");
  });
});
