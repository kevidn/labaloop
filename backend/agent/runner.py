"""ADK runner wrapper, agent trace extractor, and deterministic fallback proposals."""

from __future__ import annotations

import asyncio
import json
import os
from typing import Any

from google.adk.runners import InMemoryRunner
from google.genai import types

from agent.agent import MCP_BUILD_PATH, build_root_agent
from config import get_env
from services import db_service
from services.calculator import (
    DEFAULT_TARGET_MARGIN,
    compute_effective_hpp,
    compute_safe_floor_price,
    format_idr,
)

AGENT_TIMEOUT_SECONDS = 20.0
APP_NAME = "labalaoop"
USER_ID = "human_owner"
MIN_COMPANION_STOCK = 20


def build_agent_prompt(batch_id: int, items: list[dict[str, Any]]) -> str:
    payload = []
    for item in items:
        payload.append(
            {
                "sku": item["sku"],
                "product_name": item.get("name"),
                "qty": item.get("qty"),
                "gross_sales": item.get("gross_sales"),
                "net_profit": item.get("net_profit"),
                "cash_leak": item.get("cash_leak"),
                "hpp_base": item.get("hpp_base"),
                "old_floor_price": item.get("floor_price"),
                "proposed_floor_price": item.get("proposed_floor_price"),
                "status": item.get("status"),
            }
        )
    return (
        f"Batch audit #{batch_id} telah selesai dihitung secara deterministik. "
        "Berikut SKU berstatus MARGIN_TIDAK_SEHAT yang perlu ditangani:\n"
        f"{json.dumps(payload, ensure_ascii=False, indent=2)}\n\n"
        "Langkah wajib: panggil get_products_by_skus untuk semua SKU di atas, panggil "
        "get_margin_healthy_companions untuk tiap SKU, lalu panggil create_hitl_proposal "
        "untuk setiap SKU dengan batch_id, sku, old_floor_price, proposed_floor_price "
        "(pakai angka dari daftar di atas), proposed_bundle, live_talking_points, "
        "dispute_draft, dan dispute_amount (isi cash_leak jika > 0, selain itu 0)."
    )


def extract_agent_trace(events: list[Any]) -> list[dict[str, Any]]:
    """Convert ADK events into structured trace steps for the Live Agent Trace UI."""
    trace: list[dict[str, Any]] = []
    pending_by_id: dict[str, dict[str, Any]] = {}

    def next_step() -> int:
        return len(trace) + 1

    for event in events:
        try:
            calls = event.get_function_calls() or []
        except Exception:  # noqa: BLE001
            calls = []
        for call in calls:
            name = getattr(call, "name", None) or "unknown_tool"
            args = getattr(call, "args", None) or {}
            entry = {
                "step": next_step(),
                "actor": "ADK_MCP_TOOL",
                "tool": name,
                "args": dict(args) if isinstance(args, dict) else {"value": str(args)},
                "status": "RUNNING",
            }
            trace.append(entry)
            call_id = getattr(call, "id", None)
            if call_id:
                pending_by_id[call_id] = entry

        try:
            responses = event.get_function_responses() or []
        except Exception:  # noqa: BLE001
            responses = []
        for response in responses:
            name = getattr(response, "name", None) or "unknown_tool"
            response_id = getattr(response, "id", None)
            body = getattr(response, "response", None)
            is_error = False
            if isinstance(body, dict):
                is_error = bool(body.get("isError") or body.get("error"))
                # MCP ToolResult often wraps text content.
                if "error" in body and body.get("error"):
                    is_error = True
                text = body.get("text") if isinstance(body.get("text"), str) else None
                if text and "DB Error:" in text:
                    is_error = True
            elif isinstance(body, str):
                is_error = "error" in body.lower()
            else:
                is_error = False

            entry = pending_by_id.pop(response_id, None) if response_id else None
            if entry is None:
                # Response without a paired call: still record it.
                entry = {
                    "step": next_step(),
                    "actor": "ADK_MCP_TOOL",
                    "tool": name,
                    "status": "SUCCESS",
                }
                trace.append(entry)
            if is_error:
                entry["status"] = "ERROR"
                entry["detail"] = str(body)[:300] if body is not None else "Tool error"
            elif name == "create_hitl_proposal":
                entry["status"] = "PENDING_APPROVAL"
                entry["detail"] = "Usulan tersimpan dan menunggu persetujuan manusia"
            else:
                entry["status"] = "SUCCESS"

    # Any call that never received a response is marked failed.
    for entry in pending_by_id.values():
        entry["status"] = "NO_RESPONSE"
    return trace


async def run_agent_recalibration(batch_id: int, audit_items: list[dict]) -> list[dict]:
    """Run the Google ADK agent against the MCP server with a 20 second timeout.

    Raises on missing configuration / timeout / runtime errors; the caller is
    responsible for providing the deterministic fallback proposals.
    """
    if not get_env("GOOGLE_API_KEY"):
        raise RuntimeError("GOOGLE_API_KEY belum diatur.")
    if not MCP_BUILD_PATH.exists():
        raise RuntimeError(
            "MCP server belum dibangun (mcp-server/build/index.js tidak ditemukan)."
        )

    agent = build_root_agent()
    runner = InMemoryRunner(agent=agent, app_name=APP_NAME)
    session = runner.session_service.create_session(
        app_name=APP_NAME,
        user_id=USER_ID,
        state={"batch_id": batch_id},
    )
    prompt = build_agent_prompt(batch_id, audit_items)
    message = types.Content(role="user", parts=[types.Part(text=prompt)])

    async def _collect_events() -> list[Any]:
        events: list[Any] = []
        async for event in runner.run_async(
            user_id=USER_ID,
            session_id=session.id,
            new_message=message,
        ):
            events.append(event)
        return events

    events = await asyncio.wait_for(_collect_events(), timeout=AGENT_TIMEOUT_SECONDS)
    trace = extract_agent_trace(events)
    if not trace:
        trace = [
            {
                "step": 1,
                "actor": "ADK_AGENT",
                "action": "AGENT_FINISHED_WITHOUT_TOOL_CALL",
                "status": "WARNING",
            }
        ]
    return trace


# ---------------------------------------------------------------------------
# Deterministic fallback proposals (SRS section 10: graceful degradation)
# ---------------------------------------------------------------------------
def _choose_companion(
    sku: str,
    products: list[dict[str, Any]],
    excluded_skus: set[str] | None = None,
) -> dict[str, Any] | None:
    excluded = set(excluded_skus or set()) | {sku}
    candidates = [
        product
        for product in products
        if product["sku"] not in excluded
        and int(product.get("stock") or 0) >= MIN_COMPANION_STOCK
    ]
    if not candidates:
        return None
    candidates.sort(
        key=lambda product: (
            float(product["current_price"]) - float(product["hpp_effective"])
        ),
        reverse=True,
    )
    return candidates[0]


def _build_fallback_texts(
    batch_id: int,
    item: dict[str, Any],
    floor_price: float,
    companion: dict[str, Any] | None,
) -> tuple[str, str, str]:
    sku = item["sku"]
    name = item.get("name") or sku
    cash_leak = float(item.get("cash_leak") or 0)

    if companion:
        bundle = (
            f"Paket Bundling Hemat: {name} ({sku}) + "
            f"{companion['name']} ({companion['sku']}). "
            f"Harga paket minimal {format_idr(floor_price)} untuk SKU {sku} "
            f"ditambah harga normal {companion['sku']}."
        )
    else:
        bundle = (
            f"Jual {name} ({sku}) satuan minimal {format_idr(floor_price)} atau "
            "gabungkan dengan produk stok melimpah lain yang bermargin tebal."
        )

    talking_points = (
        f"Host live, jangan jual {name} ({sku}) di bawah {format_idr(floor_price)}. "
        "Mulai penawaran dari harga normal, tekankan kualitas bahan dan manfaat produk, "
        "bukan potongan harga. "
        + (
            f"Arahkan pembeli ke paket bundling bersama {companion['name']} ({companion['sku']}) "
            "agar nilai transaksi naik tanpa merusak margin."
            if companion
            else "Tawarkan varian lain yang stoknya masih aman agar margin tetap sehat."
        )
    )

    if cash_leak > 0:
        dispute_draft = (
            f"Yth. Tim Customer Service Marketplace,\n\n"
            f"Kami mengajukan peninjauan ulang atas potongan biaya dan beban retur untuk "
            f"SKU {sku} ({name}) pada batch settlement #{batch_id}. Terdapat potensi "
            f"selisih biaya sebesar {format_idr(cash_leak)} yang berasal dari selisih "
            f"komisi aktual sebesar {format_idr(item.get('fee_overcharge') or 0)}, "
            f"selisih ongkir {format_idr(item.get('shipping_diff') or 0)}, dan beban retur "
            f"{format_idr(item.get('return_cost') or 0)}. Mohon dilakukan verifikasi dan "
            f"pengembalian dana bila terbukti terdapat kelebihan potongan.\n\n"
            f"Hormat kami,\nPemilik Toko LabaLoop"
        )
    else:
        dispute_draft = ""
    return bundle, talking_points, dispute_draft


def create_fallback_proposals(batch_id: int, audit_items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Create deterministic PENDING_APPROVAL proposals for MARGIN_TIDAK_SEHAT SKUs that
    do not have a proposal yet. Safe to call after a partial agent run."""
    unhealthy_items = [item for item in audit_items if item.get("status") == "MARGIN_TIDAK_SEHAT"]
    if not unhealthy_items:
        return []

    existing_skus = db_service.get_proposal_skus_for_batch(batch_id)
    products = db_service.list_products()
    loss_skus = {item["sku"] for item in unhealthy_items}

    created: list[dict[str, Any]] = []
    for item in unhealthy_items:
        sku = item["sku"]
        if sku in existing_skus:
            continue
        product = next((p for p in products if p["sku"] == sku), None)
        if product is None:
            continue

        qty = int(item.get("qty") or 1)
        cash_leak = float(item.get("cash_leak") or 0)
        hpp_effective = compute_effective_hpp(float(product["hpp_base"]), qty, cash_leak)
        floor_price = compute_safe_floor_price(
            hpp_effective,
            fee_rate=float(item.get("standard_fee_rate") or 0.085),
            target_margin=DEFAULT_TARGET_MARGIN,
        )
        companion = _choose_companion(sku, products, excluded_skus=loss_skus)
        bundle, talking_points, dispute_draft = _build_fallback_texts(
            batch_id, {**item, "name": product["name"]}, floor_price, companion
        )
        dispute_amount = cash_leak if cash_leak > 0 else 0.0

        proposal_id = db_service.create_proposal(
            batch_id=batch_id,
            sku=sku,
            old_floor_price=float(product["floor_price"]),
            proposed_floor_price=floor_price,
            proposed_bundle=bundle,
            live_talking_points=talking_points,
            dispute_draft=dispute_draft,
            dispute_amount=dispute_amount,
            actor="SYSTEM",
            log_action="FALLBACK_PROPOSAL_CREATED",
        )
        created.append(
            {
                "proposal_id": proposal_id,
                "sku": sku,
                "proposed_floor_price": floor_price,
            }
        )
    return created
