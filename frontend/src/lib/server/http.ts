import { NextResponse, type NextRequest } from "next/server";

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json({ detail: error.message }, { status: error.status });
  }

  const message = error instanceof Error ? error.message : String(error);
  if (message.startsWith("NOT_FOUND:")) {
    return NextResponse.json({ detail: message.slice("NOT_FOUND:".length).trim() }, { status: 404 });
  }
  if (message.startsWith("CONFLICT:")) {
    return NextResponse.json({ detail: message.slice("CONFLICT:".length).trim() }, { status: 409 });
  }
  if (message.startsWith("VALIDATION:")) {
    return NextResponse.json({ detail: message.slice("VALIDATION:".length).trim() }, { status: 422 });
  }
  if (message.startsWith("UNAUTHORIZED:")) {
    return NextResponse.json({ detail: message.slice("UNAUTHORIZED:".length).trim() }, { status: 401 });
  }

  console.error("[api] unexpected error:", error);
  return NextResponse.json(
    { detail: "Terjadi kesalahan pada server. Coba lagi beberapa saat." },
    { status: 500 },
  );
}

interface SupabaseLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export function isMissingSchemaError(error: SupabaseLikeError | null | undefined): boolean {
  if (!error) return false;
  const code = error.code || "";
  const message = error.message || "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    code === "PGRST202" ||
    code === "42703" ||
    code === "PGRST204" ||
    message.includes("Could not find the table") ||
    message.includes("Could not find the '") ||
    message.includes("column")
  );
}

export function throwDbError(error: SupabaseLikeError | null, fallback: string): never {
  if (!error) throw new HttpError(503, fallback);
  const code = error.code || "";
  const message = error.message || "";

  if (isMissingSchemaError(error)) {
    throw new HttpError(
      503,
      "Tabel atau kolom database Supabase belum tersedia. Jalankan file migrasi frontend/supabase/migrations/0001_init.sql, 0002_products_videos.sql, dan 0003_kenari_ai.sql di Supabase SQL Editor, lalu coba lagi.",
    );
  }
  if (code === "23505") {
    throw new HttpError(409, fallback);
  }
  if (message.startsWith("NOT_FOUND:") || message.startsWith("CONFLICT:") || message.startsWith("VALIDATION:") || message.startsWith("UNAUTHORIZED:")) {
    throw new Error(message);
  }
  console.error("[db]", code, message, error.details ?? "", error.hint ?? "");
  throw new HttpError(503, fallback);
}

type RouteContext<P> = { params: Promise<P> };

/**
 * Wrap a Next.js route handler: converts thrown HttpError / Postgres errors
 * into JSON `{ detail }` responses, and plain objects into JSON responses.
 */
export function withApi<P extends Record<string, string> = Record<string, string>>(
  handler: (request: NextRequest, context: RouteContext<P>) => Promise<Response | unknown>,
) {
  return async (request: NextRequest, context: RouteContext<P>): Promise<Response> => {
    try {
      const result = await handler(request, context);
      if (result instanceof Response) return result;
      return NextResponse.json(result);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function readJsonBody<T extends Record<string, unknown>>(request: NextRequest): Promise<T> {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(422, "Body permintaan harus berupa objek JSON.");
    }
    return body as T;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, "Body permintaan bukan JSON yang valid.");
  }
}
