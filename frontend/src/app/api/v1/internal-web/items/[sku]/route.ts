import { requireAuth } from "@/lib/server/auth";
import { updateInternalWebItem } from "@/lib/server/data";
import { readJsonBody, withApi } from "@/lib/server/http";

export const PUT = withApi<{ sku: string }>(async (request, { params }) => {
  const { sku } = await params;
  const { supabase, user } = await requireAuth();
  const body = await readJsonBody<{
    display_title?: unknown;
    web_price?: unknown;
    promo_badge?: unknown;
    short_description?: unknown;
    is_published?: unknown;
  }>(request);
  return updateInternalWebItem(supabase, user.id, decodeURIComponent(sku), {
    display_title: String(body.display_title ?? ""),
    web_price: Number(body.web_price),
    promo_badge: body.promo_badge == null ? "" : String(body.promo_badge),
    short_description: body.short_description == null ? "" : String(body.short_description),
    is_published: Boolean(body.is_published),
  });
});
