"""PostgreSQL access layer and deterministic HITL transactions."""

from __future__ import annotations

import json
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from urllib.parse import urlparse

import psycopg2
from psycopg2 import errors as pg_errors
from psycopg2.extras import Json, RealDictCursor

from config import get_database_uri
from services.calculator import (
    _to_money,
    compute_effective_hpp,
    compute_safe_floor_price,
)

PROPOSAL_STATUSES = {"PENDING_APPROVAL", "APPROVED", "REJECTED"}
WEBHOOK_STATUS_SENTINEL = "NOT_SENT"


class NotFoundError(Exception):
    """Requested resource does not exist (maps to HTTP 404)."""


class ConflictError(Exception):
    """Resource state conflicts with the requested action (maps to HTTP 409)."""


class DatabaseUnavailableError(RuntimeError):
    """DATABASE_URI missing or database unreachable (maps to HTTP 503)."""


def _coerce(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return value


def _row_to_dict(row: Any) -> dict[str, Any] | None:
    if row is None:
        return None
    return {key: _coerce(value) for key, value in dict(row).items()}


def _rows_to_dicts(rows: list[Any]) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for row in rows:
        item = _row_to_dict(row)
        if item is not None:
            result.append(item)
    return result


def get_db_connection():
    uri = get_database_uri()
    if not uri:
        raise DatabaseUnavailableError(
            "DATABASE_URI belum diatur. Salin .env.example menjadi .env lalu isi koneksi PostgreSQL."
        )
    if uri.startswith("postgres://"):
        uri = "postgresql://" + uri[len("postgres://"):]
    if "sslmode=" not in uri:
        host = (urlparse(uri).hostname or "").lower()
        if host not in {"", "localhost", "127.0.0.1", "::1"}:
            uri += ("&" if "?" in uri else "?") + "sslmode=require"
    try:
        return psycopg2.connect(uri, cursor_factory=RealDictCursor, connect_timeout=10)
    except psycopg2.OperationalError as exc:
        raise DatabaseUnavailableError(f"Tidak dapat terhubung ke PostgreSQL: {exc}") from exc


def check_database_connection() -> bool:
    try:
        conn = get_db_connection()
    except Exception:
        return False
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 AS ok")
            cur.fetchone()
        return True
    except Exception:
        return False
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------
def list_products() -> list[dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM products ORDER BY sku")
            return _rows_to_dicts(cur.fetchall())
    finally:
        conn.close()


def fetch_products_map(skus: list[str]) -> dict[str, dict[str, Any]]:
    if not skus:
        return {}
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM products WHERE sku = ANY(%s::text[])",
                (list(dict.fromkeys(skus)),),
            )
            rows = _rows_to_dicts(cur.fetchall())
            return {row["sku"]: row for row in rows}
    finally:
        conn.close()


def create_product(payload: dict[str, Any]) -> dict[str, Any]:
    hpp_base = float(payload["hpp_base"])
    hpp_effective = payload.get("hpp_effective")
    if hpp_effective is None:
        hpp_effective = hpp_base
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO products
                    (sku, name, hpp_base, hpp_effective, current_price, floor_price, stock)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                RETURNING *
                """,
                (
                    payload["sku"].strip(),
                    payload["name"].strip(),
                    hpp_base,
                    float(hpp_effective),
                    float(payload["current_price"]),
                    float(payload["floor_price"]),
                    int(payload["stock"]),
                ),
            )
            row = _row_to_dict(cur.fetchone())
        conn.commit()
        return row
    except pg_errors.UniqueViolation as exc:
        conn.rollback()
        raise ConflictError(f"SKU '{payload.get('sku')}' sudah terdaftar.") from exc
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Audit batches
# ---------------------------------------------------------------------------
def insert_audit_batch_and_items(
    channel: str,
    filename: str,
    summary: dict[str, Any],
    items: list[dict[str, Any]],
    unknown_skus: list[str],
) -> int:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO settlement_batches
                    (channel, filename, total_gmv, total_net_profit, total_cash_leak, unknown_skus)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id
                """,
                (
                    channel,
                    filename,
                    float(summary["total_gmv"]),
                    float(summary["total_net_profit"]),
                    float(summary["total_cash_leak"]),
                    Json(unknown_skus),
                ),
            )
            batch_id = int(cur.fetchone()["id"])
            for item in items:
                cur.execute(
                    """
                    INSERT INTO settlement_items
                        (batch_id, sku, qty, gross_sales, platform_fee_actual,
                         platform_fee_expected, shipping_diff, return_cost,
                         net_profit, cash_leak, status)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        batch_id,
                        item["sku"],
                        int(item["qty"]),
                        float(item["gross_sales"]),
                        float(item["platform_fee_actual"]),
                        float(item["platform_fee_expected"]),
                        float(item["shipping_diff"]),
                        float(item["return_cost"]),
                        float(item["net_profit"]),
                        float(item["cash_leak"]),
                        item["status"],
                    ),
                )
        conn.commit()
        return batch_id
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _hydrate_audit_item(row: dict[str, Any]) -> dict[str, Any]:
    """Add derived values used by the dashboard to a settlement item row."""
    gross = float(row["gross_sales"])
    net = float(row["net_profit"])
    qty = int(row["qty"])
    hpp_base = float(row.get("hpp_base") or 0)
    cash_leak = float(row["cash_leak"])
    fee_overcharge = _to_money(
        max(0.0, float(row["platform_fee_actual"]) - float(row["platform_fee_expected"]))
    )
    hpp_effective = compute_effective_hpp(hpp_base, qty, cash_leak)
    return {
        **row,
        "fee_overcharge": fee_overcharge,
        "margin_pct": round((net / gross) * 100, 2) if gross > 0 else 0.0,
        "hpp_effective": hpp_effective,
        "proposed_floor_price": compute_safe_floor_price(hpp_effective),
    }


def get_audit_batch(batch_id: int) -> dict[str, Any]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM settlement_batches WHERE id = %s", (batch_id,))
            batch = _row_to_dict(cur.fetchone())
            if batch is None:
                raise NotFoundError(f"Batch audit #{batch_id} tidak ditemukan.")
            cur.execute(
                """
                SELECT si.*, p.name, p.hpp_base, p.current_price, p.floor_price
                FROM settlement_items si
                JOIN products p ON p.sku = si.sku
                WHERE si.batch_id = %s
                ORDER BY si.id
                """,
                (batch_id,),
            )
            items = [_hydrate_audit_item(row) for row in _rows_to_dicts(cur.fetchall())]
            cur.execute(
                f"{_PROPOSAL_SELECT} WHERE r.batch_id = %s ORDER BY r.id",
                (batch_id,),
            )
            proposals = _rows_to_dicts(cur.fetchall())
    finally:
        conn.close()

    return {
        "batch_id": batch["id"],
        "channel": batch["channel"],
        "filename": batch["filename"],
        "created_at": batch["created_at"],
        "summary": {
            "total_gmv": batch["total_gmv"],
            "total_net_profit": batch["total_net_profit"],
            "total_cash_leak": batch["total_cash_leak"],
        },
        "unknown_skus": batch.get("unknown_skus") or [],
        "items": items,
        "proposals": proposals,
    }


def get_dashboard_summary() -> dict[str, Any]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, channel, total_gmv, total_net_profit, total_cash_leak
                FROM settlement_batches
                ORDER BY id DESC
                LIMIT 1
                """
            )
            latest = _row_to_dict(cur.fetchone())
            unhealthy_count = 0
            if latest is not None:
                cur.execute(
                    """
                    SELECT COUNT(*) AS count
                    FROM settlement_items
                    WHERE batch_id = %s AND status = 'MARGIN_TIDAK_SEHAT'
                    """,
                    (latest["id"],),
                )
                unhealthy_count = int(cur.fetchone()["count"])
            cur.execute(
                "SELECT COUNT(*) AS count FROM recalibration_proposals WHERE status = 'PENDING_APPROVAL'"
            )
            pending = int(cur.fetchone()["count"])
    finally:
        conn.close()

    return {
        "latest_batch": latest,
        "unhealthy_margin_count": unhealthy_count,
        "pending_hitl_count": pending,
    }


# ---------------------------------------------------------------------------
# Proposals & HITL
# ---------------------------------------------------------------------------
_PROPOSAL_SELECT = """
SELECT r.id, r.batch_id, r.sku, p.name AS product_name,
       p.current_price, p.hpp_base, p.hpp_effective AS product_hpp_effective, p.stock,
       r.old_floor_price, r.proposed_floor_price, r.final_floor_price,
       r.proposed_bundle, r.live_talking_points, r.dispute_draft, r.dispute_amount,
       r.dispute_webhook_status, r.live_webhook_status, r.status,
       r.created_at, r.reviewed_at
FROM recalibration_proposals r
JOIN products p ON p.sku = r.sku
"""


def create_proposal(
    batch_id: int,
    sku: str,
    old_floor_price: float,
    proposed_floor_price: float,
    proposed_bundle: str = "",
    live_talking_points: str = "",
    dispute_draft: str = "",
    dispute_amount: float = 0,
    actor: str | None = None,
    log_action: str = "PROPOSAL_CREATED",
) -> int:
    """Create a PENDING_APPROVAL proposal (used by the deterministic fallback)."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO recalibration_proposals
                    (batch_id, sku, old_floor_price, proposed_floor_price, proposed_bundle,
                     live_talking_points, dispute_draft, dispute_amount, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'PENDING_APPROVAL')
                RETURNING id
                """,
                (
                    batch_id,
                    sku,
                    float(old_floor_price),
                    float(proposed_floor_price),
                    proposed_bundle,
                    live_talking_points,
                    dispute_draft,
                    float(dispute_amount),
                ),
            )
            proposal_id = int(cur.fetchone()["id"])
            if actor:
                append_audit_log(
                    conn,
                    proposal_id,
                    actor,
                    log_action,
                    {
                        "sku": sku,
                        "batch_id": batch_id,
                        "proposed_floor_price": float(proposed_floor_price),
                        "dispute_amount": float(dispute_amount),
                    },
                )
        conn.commit()
        return proposal_id
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def list_proposals(status: str = "PENDING_APPROVAL") -> list[dict[str, Any]]:
    clean_status = (status or "PENDING_APPROVAL").upper()
    if clean_status != "ALL" and clean_status not in PROPOSAL_STATUSES:
        raise ValueError(
            "Status tidak valid. Gunakan PENDING_APPROVAL, APPROVED, REJECTED, atau ALL."
        )
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            if clean_status == "ALL":
                cur.execute(f"{_PROPOSAL_SELECT} ORDER BY r.created_at DESC, r.id DESC")
            else:
                cur.execute(
                    f"{_PROPOSAL_SELECT} WHERE r.status = %s ORDER BY r.created_at DESC, r.id DESC",
                    (clean_status,),
                )
            return _rows_to_dicts(cur.fetchall())
    finally:
        conn.close()


def list_proposals_for_batch(batch_id: int) -> list[dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                f"{_PROPOSAL_SELECT} WHERE r.batch_id = %s ORDER BY r.id",
                (batch_id,),
            )
            return _rows_to_dicts(cur.fetchall())
    finally:
        conn.close()


def get_proposal_skus_for_batch(batch_id: int) -> set[str]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT DISTINCT sku FROM recalibration_proposals WHERE batch_id = %s",
                (batch_id,),
            )
            return {row["sku"] for row in cur.fetchall()}
    finally:
        conn.close()


def append_audit_log(
    conn,
    proposal_id: int | None,
    actor: str,
    action: str,
    details: dict[str, Any],
) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO audit_logs (proposal_id, actor, action, details)
            VALUES (%s, %s, %s, %s)
            """,
            (proposal_id, actor, action, Json(details, dumps=lambda obj: json.dumps(obj, default=str))),
        )


def execute_hitl_approval(proposal_id: int, payload: dict[str, Any]) -> dict[str, Any]:
    """Approve a proposal atomically (lock, update products, audit log, optional web sync)."""
    edited_floor_price = payload.get("edited_floor_price")
    edited_talking_points = payload.get("edited_talking_points")
    edited_dispute_draft = payload.get("edited_dispute_draft")
    sync_to_internal_web = bool(payload.get("sync_to_internal_web", False))

    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM recalibration_proposals WHERE id = %s FOR UPDATE",
                (proposal_id,),
            )
            proposal = _row_to_dict(cur.fetchone())
            if proposal is None:
                raise NotFoundError(f"Proposal #{proposal_id} tidak ditemukan.")
            if proposal["status"] != "PENDING_APPROVAL":
                raise ConflictError(
                    f"Proposal #{proposal_id} sudah diproses (status: {proposal['status']})."
                )

            cur.execute(
                "SELECT * FROM products WHERE sku = %s FOR UPDATE",
                (proposal["sku"],),
            )
            product = _row_to_dict(cur.fetchone())
            if product is None:
                raise NotFoundError(f"Produk untuk SKU {proposal['sku']} tidak ditemukan.")

            final_floor_price = (
                float(edited_floor_price)
                if edited_floor_price is not None
                else float(proposal["proposed_floor_price"])
            )
            final_talking_points = (
                edited_talking_points
                if edited_talking_points is not None
                else (proposal.get("live_talking_points") or "")
            )
            final_dispute_draft = (
                edited_dispute_draft
                if edited_dispute_draft is not None
                else (proposal.get("dispute_draft") or "")
            )

            # Recompute HPP Efektif from this batch's settlement item (deterministic).
            cur.execute(
                """
                SELECT COALESCE(SUM(qty), 0) AS total_qty,
                       COALESCE(SUM(cash_leak), 0) AS total_leak
                FROM settlement_items
                WHERE batch_id = %s AND sku = %s
                """,
                (proposal["batch_id"], proposal["sku"]),
            )
            leak_row = cur.fetchone()
            total_qty = int(leak_row["total_qty"] or 0)
            total_leak = float(leak_row["total_leak"] or 0)
            if total_qty > 0:
                new_hpp_effective = compute_effective_hpp(
                    float(product["hpp_base"]), total_qty, total_leak
                )
            else:
                new_hpp_effective = float(product["hpp_effective"])

            was_floor_edited = (
                edited_floor_price is not None
                and float(edited_floor_price) != float(proposal["proposed_floor_price"])
            )
            was_talking_edited = (
                edited_talking_points is not None
                and edited_talking_points != (proposal.get("live_talking_points") or "")
            )
            was_dispute_edited = (
                edited_dispute_draft is not None
                and edited_dispute_draft != (proposal.get("dispute_draft") or "")
            )
            action = (
                "EDIT_AND_APPROVE"
                if (was_floor_edited or was_talking_edited or was_dispute_edited)
                else "APPROVE"
            )

            cur.execute(
                """
                UPDATE recalibration_proposals
                SET status = 'APPROVED',
                    final_floor_price = %s,
                    live_talking_points = %s,
                    dispute_draft = %s,
                    reviewed_at = NOW()
                WHERE id = %s
                """,
                (final_floor_price, final_talking_points, final_dispute_draft, proposal_id),
            )
            cur.execute(
                """
                UPDATE products
                SET floor_price = %s, hpp_effective = %s, updated_at = NOW()
                WHERE sku = %s
                """,
                (final_floor_price, new_hpp_effective, proposal["sku"]),
            )

            internal_web_synced = False
            if sync_to_internal_web:
                cur.execute(
                    """
                    INSERT INTO internal_web_items
                        (sku, display_title, web_price, promo_badge, short_description,
                         is_published, last_synced_at)
                    VALUES (%s, %s, %s, '', '', FALSE, NOW())
                    ON CONFLICT (sku) DO UPDATE
                    SET web_price = EXCLUDED.web_price,
                        last_synced_at = NOW()
                    """,
                    (proposal["sku"], product["name"], final_floor_price),
                )
                internal_web_synced = True

            append_audit_log(
                conn,
                proposal_id,
                "HUMAN_OWNER",
                action,
                {
                    "sku": proposal["sku"],
                    "product_name": product["name"],
                    "batch_id": proposal["batch_id"],
                    "old_floor_price": float(product["floor_price"]),
                    "proposed_floor_price": float(proposal["proposed_floor_price"]),
                    "final_floor_price": final_floor_price,
                    "edited_floor_price": edited_floor_price,
                    "old_hpp_effective": float(product["hpp_effective"]),
                    "new_hpp_effective": new_hpp_effective,
                    "old_live_talking_points": proposal.get("live_talking_points") or "",
                    "new_live_talking_points": final_talking_points,
                    "old_dispute_draft": proposal.get("dispute_draft") or "",
                    "new_dispute_draft": final_dispute_draft,
                    "sync_to_internal_web": sync_to_internal_web,
                    "internal_web_synced": internal_web_synced,
                },
            )
        conn.commit()
        return {
            "proposal_id": proposal_id,
            "batch_id": proposal["batch_id"],
            "sku": proposal["sku"],
            "product_name": product["name"],
            "status": "APPROVED",
            "final_floor_price": final_floor_price,
            "hpp_effective": new_hpp_effective,
            "proposed_bundle": proposal.get("proposed_bundle") or "",
            "live_talking_points": final_talking_points,
            "dispute_draft": final_dispute_draft,
            "dispute_amount": float(proposal["dispute_amount"] or 0),
            "dispute_webhook_status": proposal.get("dispute_webhook_status") or WEBHOOK_STATUS_SENTINEL,
            "live_webhook_status": proposal.get("live_webhook_status") or WEBHOOK_STATUS_SENTINEL,
            "internal_web_synced": internal_web_synced,
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def execute_hitl_rejection(proposal_id: int, reason: str = "") -> dict[str, Any]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM recalibration_proposals WHERE id = %s FOR UPDATE",
                (proposal_id,),
            )
            proposal = _row_to_dict(cur.fetchone())
            if proposal is None:
                raise NotFoundError(f"Proposal #{proposal_id} tidak ditemukan.")
            if proposal["status"] != "PENDING_APPROVAL":
                raise ConflictError(
                    f"Proposal #{proposal_id} sudah diproses (status: {proposal['status']})."
                )
            cur.execute(
                """
                UPDATE recalibration_proposals
                SET status = 'REJECTED', reviewed_at = NOW()
                WHERE id = %s
                """,
                (proposal_id,),
            )
            append_audit_log(
                conn,
                proposal_id,
                "HUMAN_OWNER",
                "REJECT",
                {
                    "sku": proposal["sku"],
                    "batch_id": proposal["batch_id"],
                    "reason": reason or "",
                    "old_status": "PENDING_APPROVAL",
                    "new_status": "REJECTED",
                },
            )
        conn.commit()
        return {"proposal_id": proposal_id, "status": "REJECTED", "reason": reason or ""}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def record_webhook_results(
    proposal_id: int,
    dispute_status: str,
    live_status: str,
) -> None:
    """Persist webhook statuses after delivery attempts, without rolling back approval."""
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE recalibration_proposals
                SET dispute_webhook_status = %s, live_webhook_status = %s
                WHERE id = %s
                """,
                (dispute_status, live_status, proposal_id),
            )
            append_audit_log(
                conn,
                proposal_id,
                "SYSTEM",
                "WEBHOOKS_DISPATCHED",
                {
                    "dispute_webhook_status": dispute_status,
                    "live_webhook_status": live_status,
                },
            )
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_audit_logs(limit: int = 100) -> list[dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT l.id, l.proposal_id, l.actor, l.action, l.details, l.created_at,
                       r.dispute_webhook_status, r.live_webhook_status
                FROM audit_logs l
                LEFT JOIN recalibration_proposals r ON r.id = l.proposal_id
                ORDER BY l.created_at DESC, l.id DESC
                LIMIT %s
                """,
                (int(limit),),
            )
            return _rows_to_dicts(cur.fetchall())
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Internal Web (side feature)
# ---------------------------------------------------------------------------
_INTERNAL_WEB_SELECT = """
SELECT i.*, p.name AS product_name, p.floor_price, p.current_price,
       (i.web_price < p.floor_price) AS below_floor_warning
FROM internal_web_items i
JOIN products p ON p.sku = i.sku
"""


def list_internal_web_items() -> list[dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(f"{_INTERNAL_WEB_SELECT} ORDER BY i.id")
            return _rows_to_dicts(cur.fetchall())
    finally:
        conn.close()


def update_internal_web_item(sku: str, payload: dict[str, Any]) -> dict[str, Any]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT name FROM products WHERE sku = %s", (sku,))
            product = cur.fetchone()
            if product is None:
                raise NotFoundError(f"Produk dengan SKU {sku} tidak ditemukan.")
            cur.execute(
                """
                INSERT INTO internal_web_items
                    (sku, display_title, web_price, promo_badge, short_description,
                     is_published, last_synced_at)
                VALUES (%s, %s, %s, %s, %s, %s, NOW())
                ON CONFLICT (sku) DO UPDATE
                SET display_title = EXCLUDED.display_title,
                    web_price = EXCLUDED.web_price,
                    promo_badge = EXCLUDED.promo_badge,
                    short_description = EXCLUDED.short_description,
                    is_published = EXCLUDED.is_published,
                    last_synced_at = NOW()
                """,
                (
                    sku,
                    payload["display_title"],
                    float(payload["web_price"]),
                    payload.get("promo_badge") or "",
                    payload.get("short_description") or "",
                    bool(payload.get("is_published", False)),
                ),
            )
            cur.execute(f"{_INTERNAL_WEB_SELECT} WHERE i.sku = %s", (sku,))
            row = _row_to_dict(cur.fetchone())
        conn.commit()
        return row
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_public_feed() -> list[dict[str, Any]]:
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT sku, display_title, web_price, promo_badge, short_description, last_synced_at
                FROM internal_web_items
                WHERE is_published = TRUE
                ORDER BY id
                """
            )
            return _rows_to_dicts(cur.fetchall())
    finally:
        conn.close()
