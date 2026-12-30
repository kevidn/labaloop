import { describe, expect, it } from "vitest";

import {
  detectImageMime,
  fallbackVideoBrief,
  isValidPhotoSize,
  PHOTO_MAX_BYTES,
  readLimitedBody,
  resolveVideoStatus,
  VIDEO_SIM_DURATION_MS,
} from "../simulation";

describe("detectImageMime", () => {
  it("menerima JPEG, PNG, dan WebP dari magic bytes", () => {
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe("image/png");
    expect(
      detectImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    ).toBe("image/webp");
  });

  it("menolak SVG dan data acak", () => {
    const svg = new TextEncoder().encode("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>");
    expect(detectImageMime(svg)).toBeNull();
    expect(detectImageMime(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    expect(detectImageMime(new Uint8Array([]))).toBeNull();
  });
});

describe("isValidPhotoSize", () => {
  it("hanya 1 byte sampai 5MB", () => {
    expect(isValidPhotoSize(0)).toBe(false);
    expect(isValidPhotoSize(1)).toBe(true);
    expect(isValidPhotoSize(PHOTO_MAX_BYTES)).toBe(true);
    expect(isValidPhotoSize(PHOTO_MAX_BYTES + 1)).toBe(false);
  });
});

describe("resolveVideoStatus", () => {
  const created = "2026-12-30T10:00:00.000Z";

  it("masih PROSES sebelum 4 detik", () => {
    const now = new Date(Date.parse(created) + VIDEO_SIM_DURATION_MS - 1);
    expect(resolveVideoStatus(created, "PROSES", now)).toEqual({
      status: "PROSES",
      completed_at: null,
    });
  });

  it("SELESAI setelah 4 detik dengan completed_at", () => {
    const now = new Date(Date.parse(created) + VIDEO_SIM_DURATION_MS);
    expect(resolveVideoStatus(created, "PROSES", now)).toEqual({
      status: "SELESAI",
      completed_at: now.toISOString(),
    });
  });

  it("tidak mengubah job yang sudah SELESAI", () => {
    expect(resolveVideoStatus(created, "SELESAI", new Date(Date.parse(created) + 1000))).toEqual({
      status: "SELESAI",
      completed_at: null,
    });
  });
});

describe("readLimitedBody", () => {
  it("mengembalikan byte bila di bawah batas", async () => {
    const request = new Request("http://localhost/photo", {
      method: "PUT",
      body: new Uint8Array([1, 2, 3]),
    });
    expect(await readLimitedBody(request, 5)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("menolak berdasarkan Content-Length tanpa membaca body", async () => {
    const request = new Request("http://localhost/photo", {
      method: "PUT",
      body: new Uint8Array(10),
    });
    expect(await readLimitedBody(request, 5)).toBeNull();
  });

  it("menolak stream yang melewati batas meski tanpa Content-Length", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(3));
        controller.enqueue(new Uint8Array(3));
        controller.close();
      },
    });
    const request = new Request("http://localhost/photo", {
      method: "PUT",
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(await readLimitedBody(request, 5)).toBeNull();
  });
});

describe("fallbackVideoBrief", () => {
  it("memuat SKU, nama, dan floor price terformat", () => {
    const brief = fallbackVideoBrief("KR-04", "Kardigan Rajut", 92500);
    expect(brief).toContain("Brief generate video iklan AI");
    expect(brief).toContain("KR-04");
    expect(brief).toContain("Kardigan Rajut");
    expect(brief).toContain("Rp92.500");
  });
});
