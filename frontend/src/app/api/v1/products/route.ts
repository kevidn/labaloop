import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/server/auth";
import { createProduct, listProducts } from "@/lib/server/data";
import { readJsonBody, withApi } from "@/lib/server/http";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const { supabase, user } = await requireAuth();
  return listProducts(supabase, user.id);
});

export const POST = withApi(async (request) => {
  const { supabase, user } = await requireAuth();
  const body = await readJsonBody<{
    sku?: unknown;
    name?: unknown;
    hpp_base?: unknown;
    hpp_effective?: unknown;
    current_price?: unknown;
    floor_price?: unknown;
    stock?: unknown;
  }>(request);
  const product = await createProduct(supabase, user.id, {
    sku: String(body.sku ?? ""),
    name: String(body.name ?? ""),
    hpp_base: Number(body.hpp_base),
    hpp_effective: body.hpp_effective == null ? null : Number(body.hpp_effective),
    current_price: Number(body.current_price),
    floor_price: Number(body.floor_price),
    stock: Number(body.stock),
  });
  return NextResponse.json(product, { status: 201 });
});
