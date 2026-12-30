import {
  VIDEO_AI_ASPECT_RATIO,
  VIDEO_AI_DURATION_S,
  VIDEO_AI_MODEL_DEFAULT,
  VIDEO_AI_RESOLUTION,
} from "@/lib/ai/video";
import type { KenariChatMessage } from "@/lib/ai/types";

export type { KenariChatMessage };

export type KenariChatResult =
  | { ok: true; text: string; model: string; duration_ms: number }
  | { ok: false; error: string; duration_ms: number };

export type KenariVideoCreateResult =
  | { ok: true; id: string; model: string }
  | { ok: false; status?: number; code?: string; error: string };

export type KenariVideoPollResult =
  | {
      kind: "status";
      status: "rendering" | "done" | "failed" | "expired";
      failureReason?: string;
      failureCode?: string;
    }
  | { kind: "transient"; error: string }
  | { kind: "fatal"; status?: number; code?: string; error: string };

function envValue(name: string): string {
  return (process.env[name] || "").trim();
}

function apiBase(): string {
  return (envValue("KENARI_API_BASE") || "https://kenari.id/v1").replace(/\/+$/, "");
}

export function isKenariConfigured(): boolean {
  return Boolean(envValue("KENARI_API_KEY"));
}

export function getKenariChatModels(): string[] {
  const primary = envValue("KENARI_MODEL") || "glm-5-3-flash";
  const fallbackRaw =
    process.env.KENARI_MODEL_FALLBACK === undefined
      ? "deepseek-v4-1-flash-1214,hy4-1-flash"
      : process.env.KENARI_MODEL_FALLBACK;
  const models = [primary, ...fallbackRaw.split(",").map((model) => model.trim())];
  return Array.from(new Set(models.filter(Boolean)));
}

export function getKenariVideoModel(): string {
  return envValue("KENARI_VIDEO_MODEL") || VIDEO_AI_MODEL_DEFAULT;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimeoutError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${envValue("KENARI_API_KEY")}`,
    ...extra,
  };
}

function extractChatText(data: unknown): string {
  if (!isObject(data) || !Array.isArray(data.choices) || data.choices.length === 0) {
    return "";
  }
  const first = data.choices[0];
  if (!isObject(first) || !isObject(first.message)) return "";
  const content = first.message.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        isObject(part) && typeof part.text === "string"
          ? part.text
          : typeof part === "string"
            ? part
            : "",
      )
      .join("")
      .trim();
  }
  return "";
}

async function readJsonSafe(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
}

function errorCodeFromBody(body: Record<string, unknown> | null): string | undefined {
  if (!body) return undefined;
  const error = body.error;
  if (isObject(error) && typeof error.code === "string" && error.code.trim()) {
    return error.code.trim();
  }
  if (typeof body.code === "string" && body.code.trim()) return body.code.trim();
  return undefined;
}

export async function kenariChat(input: {
  messages: KenariChatMessage[];
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
}): Promise<KenariChatResult> {
  const started = Date.now();
  if (!isKenariConfigured()) {
    return { ok: false, error: "not_configured", duration_ms: 0 };
  }

  const models = getKenariChatModels();
  const deadline = started + (input.timeoutMs ?? 20000);
  const temperature = input.temperature ?? 0.4;
  let lastError = "network";

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < 2000) break;
    const attemptTimeout = Math.min(12000, remaining);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, attemptTimeout);

    try {
      const response = await fetch(`${apiBase()}/chat/completions`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          model,
          messages: input.messages,
          max_tokens: input.maxTokens,
          temperature,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        lastError = `http_${response.status}`;
        if (response.status === 401 || response.status === 402 || response.status === 403) {
          return { ok: false, error: lastError, duration_ms: Date.now() - started };
        }
        continue;
      }

      const data = await readJsonSafe(response);
      const text = extractChatText(data);
      if (!text) {
        lastError = "empty";
        continue;
      }
      const responseModel =
        data && typeof data.model === "string" && data.model.trim() ? data.model.trim() : model;
      return {
        ok: true,
        text,
        model: responseModel,
        duration_ms: Date.now() - started,
      };
    } catch (error) {
      lastError = timedOut || isTimeoutError(error) ? "timeout" : "network";
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, error: lastError, duration_ms: Date.now() - started };
}

export async function kenariCreateVideo(input: {
  prompt: string;
  imageDataUrl: string;
}): Promise<KenariVideoCreateResult> {
  if (!isKenariConfigured()) {
    return { ok: false, code: "not_configured", error: "not_configured" };
  }

  const model = getKenariVideoModel();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 20000);

  try {
    const response = await fetch(`${apiBase()}/videos/generations`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        model,
        prompt: input.prompt,
        duration: VIDEO_AI_DURATION_S,
        resolution: VIDEO_AI_RESOLUTION,
        aspect_ratio: VIDEO_AI_ASPECT_RATIO,
        input_images: [input.imageDataUrl],
      }),
      signal: controller.signal,
    });

    const body = await readJsonSafe(response);
    if (!response.ok) {
      const code = errorCodeFromBody(body);
      return {
        ok: false,
        status: response.status,
        ...(code ? { code } : {}),
        error: `http_${response.status}`,
      };
    }

    const id = body && typeof body.id === "string" ? body.id.trim() : "";
    if (!id) {
      return { ok: false, status: response.status, error: "empty" };
    }
    const responseModel =
      body && typeof body.model === "string" && body.model.trim() ? body.model.trim() : model;
    return { ok: true, id, model: responseModel };
  } catch (error) {
    return {
      ok: false,
      error: timedOut || isTimeoutError(error) ? "timeout" : "network",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function kenariGetVideo(providerJobId: string): Promise<KenariVideoPollResult> {
  if (!isKenariConfigured()) {
    return { kind: "transient", error: "not_configured" };
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 8000);

  try {
    const response = await fetch(
      `${apiBase()}/videos/${encodeURIComponent(providerJobId)}`,
      {
        method: "GET",
        headers: authHeaders(),
        signal: controller.signal,
      },
    );
    const body = await readJsonSafe(response);

    if (!response.ok) {
      const code = errorCodeFromBody(body);
      const error = `http_${response.status}`;
      if (response.status === 429 || response.status >= 500) {
        return { kind: "transient", error };
      }
      return {
        kind: "fatal",
        status: response.status,
        ...(code ? { code } : {}),
        error,
      };
    }

    const status = body?.status;
    if (
      status !== "rendering" &&
      status !== "done" &&
      status !== "failed" &&
      status !== "expired"
    ) {
      return { kind: "transient", error: "invalid_status" };
    }
    if (status === "failed" || status === "expired") {
      const failureReason =
        typeof body?.failure_reason === "string" && body.failure_reason.trim()
          ? body.failure_reason.trim()
          : undefined;
      const failureCode =
        typeof body?.failure_code === "string" && body.failure_code.trim()
          ? body.failure_code.trim()
          : undefined;
      return {
        kind: "status",
        status,
        ...(failureReason ? { failureReason } : {}),
        ...(failureCode ? { failureCode } : {}),
      };
    }
    return { kind: "status", status };
  } catch (error) {
    return {
      kind: "transient",
      error: timedOut || isTimeoutError(error) ? "timeout" : "network",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function kenariFetchVideoContent(
  providerJobId: string,
  range?: string | null,
): Promise<Response | null> {
  if (!isKenariConfigured()) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);

  try {
    const headers = authHeaders();
    const rangeValue = (range || "").trim();
    if (rangeValue) headers.Range = rangeValue;
    const response = await fetch(
      `${apiBase()}/videos/${encodeURIComponent(providerJobId)}/content`,
      { method: "GET", headers, signal: controller.signal },
    );
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      return null;
    }
    return response;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
