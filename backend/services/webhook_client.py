"""Dual webhook dispatcher (FR-04): dispute claim + live guardrail."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx

from services.calculator import format_idr

WEBHOOK_TIMEOUT_SECONDS = 15.0


def _status_label(code: int) -> str:
    try:
        reason = httpx.codes.get_reason_phrase(code).upper().replace(" ", "_")
    except Exception:  # noqa: BLE001
        reason = ""
    if 200 <= code < 300:
        return f"HTTP_{code}_{reason}" if reason else f"HTTP_{code}"
    return f"FAILED: HTTP_{code}_{reason}" if reason else f"FAILED: HTTP_{code}"


def _failure(prefix: str, exc: Exception) -> str:
    detail = str(exc).replace("\n", " ").strip()
    if len(detail) > 180:
        detail = detail[:177] + "..."
    return f"FAILED: {prefix}: {type(exc).__name__}: {detail}" if detail else f"FAILED: {prefix}: {type(exc).__name__}"


def _build_dispute_payload(proposal: dict[str, Any]) -> dict[str, Any]:
    return {
        "event": "LABALOOP_DISPUTE_CLAIM",
        "proposal_id": proposal.get("proposal_id"),
        "batch_id": proposal.get("batch_id"),
        "sku": proposal.get("sku"),
        "product_name": proposal.get("product_name"),
        "dispute_amount": float(proposal.get("dispute_amount") or 0),
        "draft": proposal.get("dispute_draft") or "",
        "requested_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }


def _build_live_message(proposal: dict[str, Any], product_name: str) -> str:
    sku = proposal.get("sku") or "-"
    final_floor = float(proposal.get("final_floor_price") or 0)
    bundle = (proposal.get("proposed_bundle") or "-").strip()
    talking_points = (proposal.get("live_talking_points") or "-").strip()
    lines = [
        "🚨 **LabaLoop Live Guardrail — Harga Terkunci**",
        f"**SKU:** {sku} — {product_name}",
        f"**Floor Price:** {format_idr(final_floor)} (JANGAN dijual di bawah harga ini)",
        "",
        "**Paket Bundling:**",
        bundle,
        "",
        "**Talking Points Host Live:**",
        talking_points,
    ]
    return "\n".join(lines)


def _build_live_payload(webhook_url: str, proposal: dict[str, Any], product_name: str) -> dict[str, Any]:
    message = _build_live_message(proposal, product_name)
    parsed = urlparse(webhook_url)
    host = (parsed.hostname or "").lower()

    # Discord webhook
    if "discord.com" in host or "discordapp.com" in host:
        return {"content": message}

    # Telegram Bot API: needs chat_id (from URL query or TELEGRAM_CHAT_ID env)
    if "api.telegram.org" in host:
        query_chat = parse_qs(parsed.query).get("chat_id", [None])[0]
        chat_id = query_chat or os.getenv("TELEGRAM_CHAT_ID")
        if not chat_id:
            raise ValueError(
                "TELEGRAM_CHAT_ID belum diatur untuk webhook Telegram (isi env atau query ?chat_id=)."
            )
        return {"chat_id": chat_id, "text": message}

    # Generic webhook (webhook.site, Slack-style, etc.)
    return {
        "event": "LABALOOP_LIVE_GUARDRAIL",
        "proposal_id": proposal.get("proposal_id"),
        "batch_id": proposal.get("batch_id"),
        "sku": proposal.get("sku"),
        "product_name": product_name,
        "final_floor_price": float(proposal.get("final_floor_price") or 0),
        "proposed_bundle": proposal.get("proposed_bundle") or "",
        "live_talking_points": proposal.get("live_talking_points") or "",
        "content": message,
        "text": message,
    }


async def send_dispute_webhook(webhook_url: str, proposal: dict) -> str:
    """Send the dispute claim payload to the sandbox webhook.

    Returns "HTTP_200_OK" (or other 2xx label) or "FAILED: <detail>". Never raises.
    """
    if not webhook_url:
        return "FAILED: SANDBOX_WEBHOOK_URL belum diatur"
    payload = _build_dispute_payload(proposal)
    try:
        async with httpx.AsyncClient(timeout=WEBHOOK_TIMEOUT_SECONDS) as client:
            response = await client.post(webhook_url, json=payload)
        return _status_label(response.status_code)
    except Exception as exc:  # noqa: BLE001 - webhook failure must not break approval
        return _failure("dispute webhook", exc)


async def send_live_guardrail_webhook(webhook_url: str, proposal: dict, product_name: str) -> str:
    """Send the live guardrail message to Discord/Telegram/generic webhook.

    Returns "HTTP_200_OK" / "HTTP_204_NO_CONTENT" or "FAILED: <detail>". Never raises.
    """
    if not webhook_url:
        return "FAILED: LIVE_TEAM_WEBHOOK_URL belum diatur"
    try:
        payload = _build_live_payload(webhook_url, proposal, product_name)
        async with httpx.AsyncClient(timeout=WEBHOOK_TIMEOUT_SECONDS) as client:
            response = await client.post(webhook_url, json=payload)
        return _status_label(response.status_code)
    except Exception as exc:  # noqa: BLE001 - webhook failure must not break approval
        return _failure("live guardrail webhook", exc)
