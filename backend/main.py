"""LabaLoop FastAPI application (SRS section 6)."""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path

import psycopg2
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

import config
from agent.agent import MCP_BUILD_PATH
from agent.runner import create_fallback_proposals, run_agent_recalibration
from models import schemas
from services import db_service
from services.calculator import (
    MAX_FILE_SIZE_BYTES,
    aggregate_settlement_rows,
    calculate_item_metrics,
    compute_effective_hpp,
    compute_safe_floor_price,
    load_demo_settlement_data,
    simulate_discount_safety,
    validate_and_parse_file,
)
from services.webhook_client import send_dispute_webhook, send_live_guardrail_webhook

logger = logging.getLogger("labaloop")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))

app = FastAPI(
    title="LabaLoop API",
    description="Closed-Loop Settlement-to-Live Guardrail Agent — backend API.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Exception handlers
# ---------------------------------------------------------------------------
@app.exception_handler(db_service.NotFoundError)
async def _not_found_handler(_request, exc: db_service.NotFoundError):
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(db_service.ConflictError)
async def _conflict_handler(_request, exc: db_service.ConflictError):
    return JSONResponse(status_code=409, content={"detail": str(exc)})


@app.exception_handler(db_service.DatabaseUnavailableError)
async def _db_unavailable_handler(_request, exc: db_service.DatabaseUnavailableError):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(psycopg2.Error)
async def _pg_error_handler(_request, exc: psycopg2.Error):
    logger.exception("PostgreSQL error", exc_info=exc)
    return JSONResponse(
        status_code=503,
        content={"detail": "Terjadi kesalahan pada basis data. Coba lagi beberapa saat."},
    )


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _validate_status_filter(status: str) -> str:
    clean = (status or "PENDING_APPROVAL").upper()
    if clean != "ALL" and clean not in db_service.PROPOSAL_STATUSES:
        raise HTTPException(
            status_code=422,
            detail=(
                "Status tidak valid. Gunakan PENDING_APPROVAL, APPROVED, REJECTED, atau ALL."
            ),
        )
    return clean


# ---------------------------------------------------------------------------
# System health
# ---------------------------------------------------------------------------
@app.get("/health", response_model=schemas.HealthResponse, tags=["system"])
def health():
    database_ok = db_service.check_database_connection()
    mcp_ready = False
    try:
        mcp_ready = Path(MCP_BUILD_PATH).exists() and shutil.which("node") is not None
    except Exception:  # noqa: BLE001
        mcp_ready = False
    return {
        "status": "ok" if database_ok and mcp_ready else "degraded",
        "database": "connected" if database_ok else "disconnected",
        "mcp_server": "ready" if mcp_ready else "not_ready",
        "timestamp": _utc_now_iso(),
    }


# ---------------------------------------------------------------------------
# Dashboard & master products
# ---------------------------------------------------------------------------
@app.get("/api/v1/dashboard/summary", response_model=schemas.DashboardSummary, tags=["dashboard"])
def dashboard_summary():
    return db_service.get_dashboard_summary()


@app.get("/api/v1/products", response_model=list[schemas.Product], tags=["products"])
def get_products():
    return db_service.list_products()


@app.post(
    "/api/v1/products",
    response_model=schemas.Product,
    status_code=201,
    tags=["products"],
)
def post_product(payload: schemas.ProductCreate):
    return db_service.create_product(payload.model_dump())


@app.post(
    "/api/v1/products/simulate-discount",
    response_model=schemas.SimulateDiscountResponse,
    tags=["products"],
)
def post_simulate_discount(payload: schemas.SimulateDiscountRequest):
    products = db_service.fetch_products_map([payload.sku])
    product = products.get(payload.sku)
    if product is None:
        raise HTTPException(status_code=404, detail=f"Produk dengan SKU {payload.sku} tidak ditemukan.")
    result = simulate_discount_safety(
        float(product["current_price"]),
        float(product["floor_price"]),
        payload.discount_pct,
    )
    return {
        "sku": product["sku"],
        "current_price": float(product["current_price"]),
        **result,
    }


# ---------------------------------------------------------------------------
# Audit settlement & agent execution
# ---------------------------------------------------------------------------
@app.post("/api/v1/audit/run", response_model=schemas.AuditRunResponse, tags=["audit"])
async def run_audit(
    file: UploadFile | None = File(default=None),
    use_demo_data: bool = Form(default=False),
    channel: str = Form(default="LiveCommerce_Sim"),
    standard_fee_rate: float = Form(default=0.085),
):
    if not (0.0 <= float(standard_fee_rate) < 1.0):
        raise HTTPException(
            status_code=422,
            detail="standard_fee_rate harus berada di antara 0 dan 1 (contoh 0.085 untuk 8,5%).",
        )

    channel_clean = (channel or "LiveCommerce_Sim").strip()[:50] or "LiveCommerce_Sim"

    if use_demo_data:
        frame = load_demo_settlement_data()
        filename = "demo_settlement.csv"
    elif file is not None:
        filename = os.path.basename(file.filename or "upload")
        ext = Path(filename).suffix.lower().lstrip(".")
        if ext not in {"csv", "json"}:
            raise HTTPException(
                status_code=422,
                detail="Format file tidak didukung. Gunakan file .csv atau .json.",
            )
        raw = await file.read(MAX_FILE_SIZE_BYTES + 1)
        if len(raw) > MAX_FILE_SIZE_BYTES:
            raise HTTPException(status_code=422, detail="Ukuran file melebihi batas maksimal 5 MB.")
        try:
            frame = validate_and_parse_file(raw, ext)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    else:
        raise HTTPException(
            status_code=422,
            detail="Unggah file settlement (.csv/.json) atau aktifkan use_demo_data.",
        )

    filename = os.path.basename(filename)[:255]
    aggregated = aggregate_settlement_rows(frame)
    input_skus = [str(sku) for sku in aggregated["sku"].tolist()]
    products = await run_in_threadpool(db_service.fetch_products_map, input_skus)

    unknown_skus: list[str] = []
    items: list[dict] = []
    for _, row in aggregated.iterrows():
        sku = str(row["sku"]).strip()
        product = products.get(sku)
        if product is None:
            if sku not in unknown_skus:
                unknown_skus.append(sku)
            continue
        metrics = calculate_item_metrics(row, float(product["hpp_base"]), float(standard_fee_rate))
        metrics["name"] = product["name"]
        metrics["hpp_base"] = float(product["hpp_base"])
        metrics["current_price"] = float(product["current_price"])
        metrics["floor_price"] = float(product["floor_price"])
        metrics["hpp_effective"] = compute_effective_hpp(
            float(product["hpp_base"]), metrics["qty"], metrics["cash_leak"]
        )
        metrics["proposed_floor_price"] = compute_safe_floor_price(
            metrics["hpp_effective"], float(standard_fee_rate)
        )
        items.append(metrics)

    summary = {
        "total_gmv": round(sum(float(item["gross_sales"]) for item in items), 2),
        "total_net_profit": round(sum(float(item["net_profit"]) for item in items), 2),
        "total_cash_leak": round(sum(float(item["cash_leak"]) for item in items), 2),
    }

    batch_id = await run_in_threadpool(
        db_service.insert_audit_batch_and_items,
        channel_clean,
        filename,
        summary,
        items,
        unknown_skus,
    )

    trace: list[dict] = [
        {
            "step": 1,
            "actor": "DETERMINISTIC_ENGINE",
            "action": "CSV_PARSED_AND_AUDITED",
            "status": "SUCCESS",
            "detail": f"{len(items)} SKU teraudit; {len(unknown_skus)} SKU tidak dikenal.",
        }
    ]
    pending_proposals = 0
    unhealthy_items = [item for item in items if item["status"] == "MARGIN_TIDAK_SEHAT"]

    if not items:
        trace.append(
            {
                "step": len(trace) + 1,
                "actor": "DETERMINISTIC_ENGINE",
                "action": "NO_KNOWN_SKU_IN_SETTLEMENT",
                "status": "WARNING",
                "detail": "Semua SKU tidak terdaftar di master produk; tidak ada kalibrasi otomatis.",
            }
        )
    elif not unhealthy_items:
        trace.append(
            {
                "step": len(trace) + 1,
                "actor": "DETERMINISTIC_ENGINE",
                "action": "NO_UNHEALTHY_MARGIN_SKIP_AGENT",
                "status": "SUCCESS",
                "detail": "Semua SKU sehat (MARGIN_SEHAT); tidak ada proposal yang perlu dibuat.",
            }
        )
    else:
        agent_items = [
            {
                **item,
                "old_floor_price": item.get("floor_price"),
                "standard_fee_rate": float(standard_fee_rate),
            }
            for item in unhealthy_items
        ]
        try:
            agent_trace = await run_agent_recalibration(batch_id, agent_items)
        except asyncio.TimeoutError:
            agent_trace = [
                {
                    "step": 1,
                    "actor": "ADK_AGENT",
                    "action": "AGENT_TIMEOUT",
                    "status": "FALLBACK",
                    "detail": (
                        "Agen melebihi batas waktu 20 detik; sistem memakai proposal "
                        "fallback deterministik agar alur tetap berjalan."
                    ),
                }
            ]
        except Exception as exc:  # noqa: BLE001 - graceful degradation for live demo
            logger.warning("Agent recalibration failed, using fallback: %s", exc)
            agent_trace = [
                {
                    "step": 1,
                    "actor": "ADK_AGENT",
                    "action": "AGENT_UNAVAILABLE",
                    "status": "FALLBACK",
                    "detail": str(exc)[:300],
                }
            ]

        trace.extend(agent_trace)

        # Ensure every MARGIN_TIDAK_SEHAT SKU has a proposal even if the agent failed
        # partially, timed out, or has no API key/MCP server yet.
        try:
            created = await asyncio.to_thread(create_fallback_proposals, batch_id, agent_items)
        except Exception as exc:  # noqa: BLE001
            logger.exception("Fallback proposal creation failed")
            created = []
            trace.append(
                {
                    "step": len(trace) + 1,
                    "actor": "SYSTEM_FALLBACK",
                    "action": "FALLBACK_PROPOSAL_FAILED",
                    "status": "ERROR",
                    "detail": str(exc)[:300],
                }
            )
        for created_item in created:
            trace.append(
                {
                    "step": len(trace) + 1,
                    "actor": "SYSTEM_FALLBACK",
                    "action": "FALLBACK_PROPOSAL_CREATED",
                    "args": {
                        "sku": created_item["sku"],
                        "proposal_id": created_item["proposal_id"],
                        "proposed_floor_price": created_item["proposed_floor_price"],
                    },
                    "status": "PENDING_APPROVAL",
                    "detail": "Proposal fallback deterministik dibuat dan menunggu persetujuan manusia.",
                }
            )

        proposals = await run_in_threadpool(db_service.list_proposals_for_batch, batch_id)
        pending_proposals = sum(1 for p in proposals if p.get("status") == "PENDING_APPROVAL")

    for index, step in enumerate(trace, start=1):
        step["step"] = index

    return {
        "batch_id": batch_id,
        "summary": summary,
        "unknown_skus": unknown_skus,
        "items": items,
        "agent_trace": trace,
        "pending_proposals": pending_proposals,
    }


@app.get(
    "/api/v1/audit/batches/{batch_id}",
    response_model=schemas.AuditBatchResponse,
    tags=["audit"],
)
def get_audit_batch(batch_id: int):
    return db_service.get_audit_batch(batch_id)


# ---------------------------------------------------------------------------
# HITL approval & audit trail
# ---------------------------------------------------------------------------
@app.get("/api/v1/hitl/proposals", response_model=list[schemas.HitlProposal], tags=["hitl"])
def get_hitl_proposals(status: str = Query(default="PENDING_APPROVAL")):
    clean_status = _validate_status_filter(status)
    return db_service.list_proposals(clean_status)


@app.post(
    "/api/v1/hitl/{proposal_id}/approve",
    response_model=schemas.ApproveResponse,
    tags=["hitl"],
)
async def approve_hitl_proposal(
    proposal_id: int,
    payload: schemas.ApproveRequest | None = None,
):
    approve_payload = payload or schemas.ApproveRequest()
    try:
        approved = await run_in_threadpool(
            db_service.execute_hitl_approval,
            proposal_id,
            approve_payload.model_dump(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    sandbox_url = config.get_env("SANDBOX_WEBHOOK_URL", "") or ""
    live_url = config.get_env("LIVE_TEAM_WEBHOOK_URL", "") or ""

    if float(approved.get("dispute_amount") or 0) > 0:
        dispute_status = await send_dispute_webhook(sandbox_url, approved)
    else:
        dispute_status = "NOT_REQUIRED"

    live_status = await send_live_guardrail_webhook(
        live_url, approved, approved["product_name"]
    )

    try:
        await run_in_threadpool(
            db_service.record_webhook_results, proposal_id, dispute_status, live_status
        )
    except Exception as exc:  # noqa: BLE001 - DB approval already committed
        logger.exception("Failed to persist webhook statuses: %s", exc)

    return {
        "proposal_id": proposal_id,
        "status": "APPROVED",
        "final_floor_price": approved["final_floor_price"],
        "hpp_effective": approved["hpp_effective"],
        "dispute_webhook_status": dispute_status,
        "live_webhook_status": live_status,
        "internal_web_synced": bool(approved["internal_web_synced"]),
    }


@app.post(
    "/api/v1/hitl/{proposal_id}/reject",
    response_model=schemas.RejectResponse,
    tags=["hitl"],
)
def reject_hitl_proposal(
    proposal_id: int,
    payload: schemas.RejectRequest | None = None,
):
    reason = (payload.reason or "") if payload else ""
    return db_service.execute_hitl_rejection(proposal_id, reason)


@app.get("/api/v1/logs", response_model=list[schemas.AuditLogEntry], tags=["logs"])
def get_logs(limit: int = Query(default=100, ge=1, le=100)):
    return db_service.get_audit_logs(limit)


# ---------------------------------------------------------------------------
# Side feature: Internal Web editor
# ---------------------------------------------------------------------------
@app.get(
    "/api/v1/internal-web/items",
    response_model=list[schemas.InternalWebItem],
    tags=["internal-web"],
)
def get_internal_web_items():
    return db_service.list_internal_web_items()


@app.put(
    "/api/v1/internal-web/items/{sku}",
    response_model=schemas.InternalWebItem,
    tags=["internal-web"],
)
def put_internal_web_item(sku: str, payload: schemas.UpdateInternalWebItemRequest):
    return db_service.update_internal_web_item(sku, payload.model_dump())


@app.get(
    "/api/v1/internal-web/public-feed",
    response_model=list[schemas.PublicFeedItem],
    tags=["internal-web"],
)
def get_internal_web_public_feed():
    return db_service.get_public_feed()
