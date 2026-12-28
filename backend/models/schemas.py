"""Pydantic v2 request/response schemas for the LabaLoop API."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
class HealthResponse(BaseModel):
    status: str
    database: str
    mcp_server: str
    timestamp: str


# ---------------------------------------------------------------------------
# Products & dashboard
# ---------------------------------------------------------------------------
class Product(BaseModel):
    sku: str
    name: str
    hpp_base: float
    hpp_effective: float
    current_price: float
    floor_price: float
    stock: int
    updated_at: str | None = None


class ProductCreate(BaseModel):
    sku: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=150)
    hpp_base: float = Field(ge=0)
    current_price: float = Field(gt=0)
    floor_price: float = Field(gt=0)
    stock: int = Field(ge=0)
    hpp_effective: float | None = Field(default=None, ge=0)


class SimulateDiscountRequest(BaseModel):
    sku: str = Field(min_length=1)
    discount_pct: float = Field(ge=0, le=100)


class SimulateDiscountResponse(BaseModel):
    sku: str
    current_price: float
    discounted_price: float
    floor_price: float
    is_safe: bool
    price_gap: float
    margin_warning: str


class LatestBatchSummary(BaseModel):
    id: int
    channel: str
    total_gmv: float
    total_net_profit: float
    total_cash_leak: float


class DashboardSummary(BaseModel):
    latest_batch: LatestBatchSummary | None = None
    unhealthy_margin_count: int
    pending_hitl_count: int


# ---------------------------------------------------------------------------
# Audit
# ---------------------------------------------------------------------------
class AuditItem(BaseModel):
    sku: str
    name: str | None = None
    qty: int
    gross_sales: float
    hpp_base: float | None = None
    current_price: float | None = None
    floor_price: float | None = None
    platform_fee_actual: float
    platform_fee_expected: float
    fee_overcharge: float
    shipping_diff: float
    return_cost: float
    cash_leak: float
    net_profit: float
    margin_pct: float
    status: Literal["MARGIN_SEHAT", "MARGIN_TIDAK_SEHAT"]
    hpp_effective: float | None = None
    proposed_floor_price: float | None = None


class AuditSummary(BaseModel):
    total_gmv: float
    total_net_profit: float
    total_cash_leak: float


class AgentTraceStep(BaseModel):
    step: int
    actor: str
    action: str | None = None
    tool: str | None = None
    args: dict[str, Any] | None = None
    status: str
    detail: str | None = None


class AuditRunResponse(BaseModel):
    batch_id: int
    summary: AuditSummary
    unknown_skus: list[str]
    items: list[AuditItem]
    agent_trace: list[AgentTraceStep]
    pending_proposals: int = 0


class AuditBatchResponse(BaseModel):
    batch_id: int
    channel: str
    filename: str
    created_at: str | None = None
    summary: AuditSummary
    unknown_skus: list[str]
    items: list[AuditItem]
    proposals: list[dict[str, Any]] = []


# ---------------------------------------------------------------------------
# HITL
# ---------------------------------------------------------------------------
class ApproveRequest(BaseModel):
    edited_floor_price: float | None = Field(default=None, gt=0)
    edited_talking_points: str | None = None
    edited_dispute_draft: str | None = None
    sync_to_internal_web: bool = False


class ApproveResponse(BaseModel):
    proposal_id: int
    status: str
    final_floor_price: float
    hpp_effective: float | None = None
    dispute_webhook_status: str
    live_webhook_status: str
    internal_web_synced: bool


class RejectRequest(BaseModel):
    reason: str | None = Field(default="", max_length=500)


class RejectResponse(BaseModel):
    proposal_id: int
    status: str
    reason: str


class HitlProposal(BaseModel):
    id: int
    batch_id: int
    sku: str
    product_name: str | None = None
    current_price: float | None = None
    hpp_base: float | None = None
    old_floor_price: float
    proposed_floor_price: float
    final_floor_price: float | None = None
    proposed_bundle: str | None = None
    live_talking_points: str | None = None
    dispute_draft: str | None = None
    dispute_amount: float = 0
    dispute_webhook_status: str | None = None
    live_webhook_status: str | None = None
    status: str
    created_at: str | None = None
    reviewed_at: str | None = None


class AuditLogEntry(BaseModel):
    id: int
    proposal_id: int | None = None
    actor: str
    action: str
    details: dict[str, Any] = {}
    created_at: str | None = None
    dispute_webhook_status: str | None = None
    live_webhook_status: str | None = None


# ---------------------------------------------------------------------------
# Internal Web (side feature)
# ---------------------------------------------------------------------------
class InternalWebItem(BaseModel):
    id: int
    sku: str
    display_title: str
    web_price: float
    promo_badge: str | None = ""
    short_description: str | None = ""
    is_published: bool
    last_synced_at: str | None = None
    product_name: str | None = None
    floor_price: float | None = None
    current_price: float | None = None
    below_floor_warning: bool = False


class UpdateInternalWebItemRequest(BaseModel):
    display_title: str = Field(min_length=1, max_length=180)
    web_price: float = Field(gt=0)
    promo_badge: str = Field(default="", max_length=50)
    short_description: str = Field(default="")
    is_published: bool = False


class PublicFeedItem(BaseModel):
    sku: str
    display_title: str
    web_price: float
    promo_badge: str | None = ""
    short_description: str | None = ""
    last_synced_at: str | None = None
