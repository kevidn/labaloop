import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getKenariChatModels,
  getKenariVideoModel,
  isKenariConfigured,
  kenariChat,
  kenariCreateVideo,
  kenariFetchVideoContent,
  kenariGetVideo,
} from "../kenari";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubChatEnv() {
  vi.stubEnv("KENARI_API_KEY", "test-key");
  vi.stubEnv("KENARI_API_BASE", "https://kenari.test/v1");
  vi.stubEnv("KENARI_MODEL", "test-a");
  vi.stubEnv("KENARI_MODEL_FALLBACK", "test-b");
}

describe("konfigurasi Kenari", () => {
  it("membaca default dan dedupe daftar model", () => {
    vi.stubEnv("KENARI_MODEL", " model-a ");
    vi.stubEnv("KENARI_MODEL_FALLBACK", " model-b, model-a ,, model-c ");
    expect(getKenariChatModels()).toEqual(["model-a", "model-b", "model-c"]);
    vi.stubEnv("KENARI_MODEL_FALLBACK", "");
    expect(getKenariChatModels()).toEqual(["model-a"]);
    expect(getKenariVideoModel()).toBe("seedance-2.0-mini");
  });

  it("mendeteksi key kosong", () => {
    vi.stubEnv("KENARI_API_KEY", "");
    expect(isKenariConfigured()).toBe(false);
  });
});

describe("kenariChat", () => {
  it("tidak memanggil fetch tanpa key", async () => {
    vi.stubEnv("KENARI_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await kenariChat({
      messages: [{ role: "user", content: "Halo" }],
      maxTokens: 100,
    });

    expect(result).toMatchObject({ ok: false, error: "not_configured" });
    expect(result.duration_ms).toEqual(expect.any(Number));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("mencoba model fallback saat model utama 503", async () => {
    stubChatEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: { code: "upstream_error" } }, 503))
      .mockResolvedValueOnce(
        jsonResponse({
          model: "test-b",
          choices: [{ message: { content: '{"ok":true}' } }],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await kenariChat({
      messages: [{ role: "user", content: "Halo" }],
      maxTokens: 123,
      temperature: 0.2,
    });

    expect(result).toEqual({
      ok: true,
      text: '{"ok":true}',
      model: "test-b",
      duration_ms: expect.any(Number),
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstCall = fetchMock.mock.calls[0];
    const secondCall = fetchMock.mock.calls[1];
    expect(String(firstCall[0])).toMatch(/\/chat\/completions$/);
    expect(firstCall[1].headers.Authorization).toBe("Bearer test-key");
    expect(JSON.parse(firstCall[1].body)).toMatchObject({
      model: "test-a",
      max_tokens: 123,
      temperature: 0.2,
    });
    expect(JSON.parse(secondCall[1].body)).toMatchObject({ model: "test-b" });
  });

  it("berhenti pada 401 tanpa mencoba fallback dan tidak membocorkan key", async () => {
    stubChatEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: { code: "unauthorized" } }, 401));
    vi.stubGlobal("fetch", fetchMock);

    const result = await kenariChat({
      messages: [{ role: "user", content: "Halo" }],
      maxTokens: 100,
    });

    expect(result.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    if (!result.ok) {
      expect(result.error).toBe("http_401");
      expect(result.error).not.toContain("test-key");
    }
  });

  it("memetakan timeout", async () => {
    vi.stubEnv("KENARI_API_KEY", "test-key");
    vi.stubEnv("KENARI_MODEL", "test-a");
    vi.stubEnv("KENARI_MODEL_FALLBACK", "");
    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));

    const result = await kenariChat({
      messages: [{ role: "user", content: "Halo" }],
      maxTokens: 100,
    });

    expect(result).toMatchObject({ ok: false, error: "timeout" });
  });

  it("meneruskan pesan vision ke body", async () => {
    stubChatEnv();
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        model: "test-a",
        choices: [{ message: { content: "ok" } }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const messages = [
      { role: "system" as const, content: "Sistem" },
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: "Lihat foto" },
          {
            type: "image_url" as const,
            image_url: { url: "data:image/png;base64,AAA" },
          },
        ],
      },
    ];
    const result = await kenariChat({ messages, maxTokens: 100 });

    expect(result.ok).toBe(true);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.messages).toEqual(messages);
  });
});

describe("video Kenari", () => {
  function stubVideoEnv() {
    vi.stubEnv("KENARI_API_KEY", "test-key");
    vi.stubEnv("KENARI_API_BASE", "https://kenari.test/v1");
    vi.stubEnv("KENARI_VIDEO_MODEL", "");
  }

  it("membuat job memakai input_images tanpa image_url", async () => {
    stubVideoEnv();
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ id: "vid_1", status: "rendering", model: "seedance-2.0-mini" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await kenariCreateVideo({
      prompt: "Video iklan kardigan",
      imageDataUrl: "data:image/png;base64,AAA",
    });

    expect(result).toEqual({ ok: true, id: "vid_1", model: "seedance-2.0-mini" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/videos\/generations$/);
    expect(init.headers.Authorization).toBe("Bearer test-key");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      model: "seedance-2.0-mini",
      prompt: "Video iklan kardigan",
      duration: 5,
      resolution: "480p",
      aspect_ratio: "16:9",
      input_images: ["data:image/png;base64,AAA"],
    });
    expect(body).not.toHaveProperty("image_url");
  });

  it("memetakan 402 insufficient_balance", async () => {
    stubVideoEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ error: { code: "insufficient_balance" } }, 402));
    vi.stubGlobal("fetch", fetchMock);

    const result = await kenariCreateVideo({
      prompt: "Video",
      imageDataUrl: "data:image/png;base64,AAA",
    });

    expect(result).toMatchObject({
      ok: false,
      status: 402,
      code: "insufficient_balance",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("memetakan polling status rendering, done, failed, expired, transient, fatal", async () => {
    stubVideoEnv();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ status: "rendering" }))
      .mockResolvedValueOnce(jsonResponse({ status: "done" }))
      .mockResolvedValueOnce(
        jsonResponse({
          status: "failed",
          failure_reason: "Kapasitas penuh",
          failure_code: "no_capacity",
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ status: "expired" }))
      .mockResolvedValueOnce(jsonResponse({ error: { code: "upstream_error" } }, 503))
      .mockResolvedValueOnce(jsonResponse({ error: { code: "not_found" } }, 404));
    vi.stubGlobal("fetch", fetchMock);

    await expect(kenariGetVideo("vid_1")).resolves.toEqual({
      kind: "status",
      status: "rendering",
    });
    await expect(kenariGetVideo("vid_1")).resolves.toEqual({
      kind: "status",
      status: "done",
    });
    await expect(kenariGetVideo("vid_1")).resolves.toEqual({
      kind: "status",
      status: "failed",
      failureReason: "Kapasitas penuh",
      failureCode: "no_capacity",
    });
    await expect(kenariGetVideo("vid_1")).resolves.toEqual({
      kind: "status",
      status: "expired",
    });
    await expect(kenariGetVideo("vid_1")).resolves.toMatchObject({
      kind: "transient",
      error: expect.any(String),
    });
    await expect(kenariGetVideo("vid_1")).resolves.toMatchObject({
      kind: "fatal",
      status: 404,
      error: expect.any(String),
    });
  });

  it("mengunduh konten dengan Bearer dan Range", async () => {
    vi.stubEnv("KENARI_API_KEY", "test-key");
    vi.stubEnv("KENARI_API_BASE", "https://kenari.test/v1");
    const upstream = new Response("video-bytes", {
      status: 206,
      headers: { "Content-Type": "video/mp4" },
    });
    const fetchMock = vi.fn().mockResolvedValue(upstream);
    vi.stubGlobal("fetch", fetchMock);

    const result = await kenariFetchVideoContent("vid_1", "bytes=0-99");

    expect(result).toBe(upstream);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/videos\/vid_1\/content$/);
    expect(init.headers.Authorization).toBe("Bearer test-key");
    expect(init.headers.Range).toBe("bytes=0-99");
  });

  it("mengembalikan null bila upstream konten gagal", async () => {
    vi.stubEnv("KENARI_API_KEY", "test-key");
    vi.stubEnv("KENARI_API_BASE", "https://kenari.test/v1");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("err", { status: 500 })));

    await expect(kenariFetchVideoContent("vid_1")).resolves.toBeNull();
  });
});
