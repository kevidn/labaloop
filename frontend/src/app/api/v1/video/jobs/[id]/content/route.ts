import { requireAuth } from "@/lib/server/auth";
import { getVideoContentProviderJobId } from "@/lib/server/data";
import { HttpError, withApi } from "@/lib/server/http";
import { kenariFetchVideoContent } from "@/lib/server/kenari";

export const dynamic = "force-dynamic";

export const GET = withApi<{ id: string }>(async (request, { params }) => {
  const { id } = await params;
  const jobId = Number(id);
  if (!Number.isInteger(jobId) || jobId <= 0) {
    throw new HttpError(404, "Job video tidak ditemukan.");
  }

  const { supabase, user } = await requireAuth();
  const providerJobId = await getVideoContentProviderJobId(supabase, user.id, jobId);

  const upstream = await kenariFetchVideoContent(
    providerJobId,
    request.headers.get("range"),
  );
  if (!upstream || !upstream.body) {
    throw new HttpError(502, "Gagal memuat video dari penyedia AI.");
  }

  const headers = new Headers();
  headers.set("Content-Type", upstream.headers.get("Content-Type") || "video/mp4");
  const contentLength = upstream.headers.get("Content-Length");
  if (contentLength) headers.set("Content-Length", contentLength);
  const contentRange = upstream.headers.get("Content-Range");
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "private, max-age=300");
  headers.set("X-Content-Type-Options", "nosniff");

  return new Response(upstream.body, {
    status: upstream.status === 206 ? 206 : 200,
    headers,
  });
});
