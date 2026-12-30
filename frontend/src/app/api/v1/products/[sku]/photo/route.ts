import { requireAuth } from "@/lib/server/auth";
import { getProductPhoto, uploadProductPhoto } from "@/lib/server/data";
import { HttpError, withApi } from "@/lib/server/http";
import { detectImageMime, isValidPhotoSize, PHOTO_MAX_BYTES, readLimitedBody } from "@/lib/video/simulation";

export const dynamic = "force-dynamic";

export const PUT = withApi<{ sku: string }>(async (request, { params }) => {
  const { sku } = await params;
  const { supabase, user } = await requireAuth();
  const bytes = await readLimitedBody(request, PHOTO_MAX_BYTES);
  if (!bytes || !isValidPhotoSize(bytes.length)) {
    throw new HttpError(422, "Ukuran foto harus lebih dari 0 dan maksimal 5MB.");
  }
  const mime = detectImageMime(bytes);
  if (!mime) {
    throw new HttpError(422, "Format foto harus JPG, PNG, atau WebP.");
  }
  return uploadProductPhoto(supabase, user.id, decodeURIComponent(sku), bytes, mime);
});

export const GET = withApi<{ sku: string }>(async (_request, { params }) => {
  const { sku } = await params;
  const { supabase, user } = await requireAuth();
  const photo = await getProductPhoto(supabase, user.id, decodeURIComponent(sku));
  if (!photo) throw new HttpError(404, "Foto produk tidak ditemukan.");
  return new Response(new Uint8Array(Buffer.from(photo.data_base64, "base64")), {
    headers: {
      "Content-Type": photo.mime_type,
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
