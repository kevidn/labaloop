import { describe, expect, it } from "vitest";
import { HttpError, isMissingSchemaError, throwDbError } from "../http";

describe("schema error mapping", () => {
  it("mengenali kolom/tabel belum dimigrasi", () => {
    expect(isMissingSchemaError({ code: "42703" })).toBe(true);
    expect(isMissingSchemaError({ code: "PGRST204" })).toBe(true);
    expect(isMissingSchemaError({ code: "42P01" })).toBe(true);
    expect(isMissingSchemaError({ code: "PGRST205" })).toBe(true);
    expect(isMissingSchemaError({ code: "23505" })).toBe(false);
    expect(isMissingSchemaError(null)).toBe(false);
  });

  it("throwDbError memberi pesan yang menyebut 0003", () => {
    try {
      throwDbError({ code: "42703", message: "column provider_model does not exist" }, "Gagal");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).status).toBe(503);
      expect((error as Error).message).toContain("0003_kenari_ai.sql");
    }
  });
});
