from __future__ import annotations

import asyncio
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from services import db_service
from services.webhook_client import send_dispute_webhook, send_live_guardrail_webhook

from conftest import requires_db

pytestmark = requires_db


PRODUCTS_COUNT = 5


def _run_demo(client, **overrides):
    data = {
        "use_demo_data": "true",
        "channel": "LiveCommerce_Sim",
        "standard_fee_rate": "0.085",
    }
    data.update(overrides)
    return client.post("/api/v1/audit/run", data=data)


def test_health_and_products(client):
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["database"] == "connected"
    assert body["timestamp"].endswith("Z")
    assert body["mcp_server"] in {"ready", "not_ready"}

    products = client.get("/api/v1/products")
    assert products.status_code == 200
    assert len(products.json()) == PRODUCTS_COUNT
    assert {p["sku"] for p in products.json()} == {"GM-01", "HJ-02", "KM-03", "KR-04", "MK-05"}

    created = client.post(
        "/api/v1/products",
        json={
            "sku": "BL-06",
            "name": "Blouse Katun",
            "hpp_base": 45000,
            "current_price": 85000,
            "floor_price": 70000,
            "stock": 40,
        },
    )
    assert created.status_code == 201
    assert created.json()["sku"] == "BL-06"
    assert created.json()["hpp_effective"] == 45000.0

    duplicate = client.post(
        "/api/v1/products",
        json={
            "sku": "BL-06",
            "name": "Blouse Katun",
            "hpp_base": 45000,
            "current_price": 85000,
            "floor_price": 70000,
            "stock": 40,
        },
    )
    assert duplicate.status_code == 409


def test_simulate_discount(client):
    safe = client.post(
        "/api/v1/products/simulate-discount",
        json={"sku": "GM-01", "discount_pct": 10},
    )
    assert safe.status_code == 200
    body = safe.json()
    assert body["discounted_price"] == 103500.0
    assert body["floor_price"] == 100000.0
    assert body["is_safe"] is True
    assert body["margin_warning"] == ""

    unsafe = client.post(
        "/api/v1/products/simulate-discount",
        json={"sku": "GM-01", "discount_pct": 20},
    )
    assert unsafe.status_code == 200
    assert unsafe.json()["is_safe"] is False
    assert "8.000" in unsafe.json()["margin_warning"]

    missing = client.post(
        "/api/v1/products/simulate-discount",
        json={"sku": "NOPE", "discount_pct": 10},
    )
    assert missing.status_code == 404

    invalid = client.post(
        "/api/v1/products/simulate-discount",
        json={"sku": "GM-01", "discount_pct": 150},
    )
    assert invalid.status_code == 422


def test_audit_demo_creates_fallback_proposals(client):
    response = _run_demo(client)
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["batch_id"] == 1
    assert body["unknown_skus"] == []
    assert len(body["items"]) == 5

    by_sku = {item["sku"]: item for item in body["items"]}
    assert [sku for sku, item in by_sku.items() if item["status"] == "MARGIN_TIDAK_SEHAT"] == ["KR-04", "MK-05"]
    assert by_sku["KR-04"]["cash_leak"] == 603050.0
    assert by_sku["KR-04"]["net_profit"] == 100000.0
    assert by_sku["MK-05"]["cash_leak"] == 866875.0
    assert by_sku["MK-05"]["net_profit"] == 110000.0

    assert body["summary"] == {
        "total_gmv": 16475000.0,
        "total_net_profit": 4379700.0,
        "total_cash_leak": 1469925.0,
    }

    # First step is deterministic; the agent has no API key so fallback proposals are created.
    assert body["agent_trace"][0]["actor"] == "DETERMINISTIC_ENGINE"
    assert body["agent_trace"][0]["status"] == "SUCCESS"
    assert any(step["actor"] == "SYSTEM_FALLBACK" for step in body["agent_trace"])
    assert body["pending_proposals"] == 2

    summary = client.get("/api/v1/dashboard/summary").json()
    assert summary["latest_batch"]["id"] == 1
    assert summary["latest_batch"]["total_cash_leak"] == 1469925.0
    assert summary["unhealthy_margin_count"] == 2
    assert summary["pending_hitl_count"] == 2

    proposals = client.get("/api/v1/hitl/proposals?status=PENDING_APPROVAL").json()
    assert len(proposals) == 2
    prop_by_sku = {p["sku"]: p for p in proposals}
    assert prop_by_sku["KR-04"]["proposed_floor_price"] == 102500.0
    assert prop_by_sku["MK-05"]["proposed_floor_price"] == 200000.0
    assert prop_by_sku["KR-04"]["old_floor_price"] == 80000.0
    assert prop_by_sku["KR-04"]["dispute_amount"] == 603050.0
    assert prop_by_sku["KR-04"]["dispute_webhook_status"] == "NOT_SENT"
    bundle_text = (prop_by_sku["KR-04"]["proposed_bundle"] or "").lower()
    assert "bundling" in bundle_text or "paket" in bundle_text
    # Fallback companion must not be another MARGIN_TIDAK_SEHAT SKU.
    assert "MK-05" not in (prop_by_sku["KR-04"]["proposed_bundle"] or "")
    assert "KR-04" not in (prop_by_sku["MK-05"]["proposed_bundle"] or "")
    assert prop_by_sku["KR-04"]["live_talking_points"]

    batch = client.get("/api/v1/audit/batches/1")
    assert batch.status_code == 200
    batch_body = batch.json()
    assert len(batch_body["items"]) == 5
    assert len(batch_body["proposals"]) == 2

    assert client.get("/api/v1/audit/batches/999").status_code == 404
    assert client.get("/api/v1/hitl/proposals?status=WHATEVER").status_code == 422


def test_audit_invalid_file_and_unknown_sku(client):
    missing_file = client.post("/api/v1/audit/run", data={"use_demo_data": "false"})
    assert missing_file.status_code == 422

    bad_ext = client.post(
        "/api/v1/audit/run",
        files={"file": ("data.xlsx", b"abc", "application/vnd.ms-excel")},
        data={"use_demo_data": "false"},
    )
    assert bad_ext.status_code == 422
    assert "tidak didukung" in bad_ext.json()["detail"]

    bad_csv = client.post(
        "/api/v1/audit/run",
        files={"file": ("settlement.csv", b"sku,qty\nGM-01,2\n", "text/csv")},
        data={"use_demo_data": "false"},
    )
    assert bad_csv.status_code == 422
    assert "Kolom wajib" in bad_csv.json()["detail"]

    csv_content = (
        "sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\n"
        "GM-01,2,230000,20000,0,0\n"
        "ZZ-99,1,50000,5000,0,0\n"
    )
    ok = client.post(
        "/api/v1/audit/run",
        files={"file": ("settlement.csv", csv_content.encode(), "text/csv")},
        data={"use_demo_data": "false", "channel": "uji-csv"},
    )
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert body["unknown_skus"] == ["ZZ-99"]
    assert len(body["items"]) == 1
    assert body["items"][0]["sku"] == "GM-01"
    assert body["pending_proposals"] == 0
    assert any(step.get("action") == "NO_UNHEALTHY_MARGIN_SKIP_AGENT" for step in body["agent_trace"])

    batch = client.get(f"/api/v1/audit/batches/{body['batch_id']}").json()
    assert batch["channel"] == "uji-csv"
    assert batch["unknown_skus"] == ["ZZ-99"]


def test_hitl_approve_edit_reject_and_audit_trail(client):
    audit = _run_demo(client)
    assert audit.status_code == 200
    proposals = client.get("/api/v1/hitl/proposals?status=PENDING_APPROVAL").json()
    prop_by_sku = {p["sku"]: p for p in proposals}
    kr_id = prop_by_sku["KR-04"]["id"]
    mk_id = prop_by_sku["MK-05"]["id"]

    # Edit & approve KR-04, syncing to internal web.
    approve = client.post(
        f"/api/v1/hitl/{kr_id}/approve",
        json={
            "edited_floor_price": 105000,
            "edited_talking_points": "Talking points revisi untuk KR-04.",
            "edited_dispute_draft": "Draf sengketa revisi untuk KR-04.",
            "sync_to_internal_web": True,
        },
    )
    assert approve.status_code == 200, approve.text
    result = approve.json()
    assert result["status"] == "APPROVED"
    assert result["final_floor_price"] == 105000.0
    assert result["dispute_webhook_status"].startswith("FAILED:")
    assert result["live_webhook_status"].startswith("FAILED:")
    assert result["internal_web_synced"] is True
    # hpp_effective = 58000 + 603050/30 = 78101.67
    assert result["hpp_effective"] == 78101.67

    products = {p["sku"]: p for p in client.get("/api/v1/products").json()}
    assert products["KR-04"]["floor_price"] == 105000.0
    assert products["KR-04"]["hpp_effective"] == 78101.67

    # Second approve -> 409 Conflict.
    again = client.post(f"/api/v1/hitl/{kr_id}/approve", json={})
    assert again.status_code == 409

    # Internal web item was synced.
    items = client.get("/api/v1/internal-web/items").json()
    kr_web = next(item for item in items if item["sku"] == "KR-04")
    assert kr_web["web_price"] == 105000.0
    assert kr_web["below_floor_warning"] is False
    assert kr_web["is_published"] is False
    assert kr_web["product_name"] == "Kardigan Rajut Cable Knit"

    # Reject MK-05 -> product untouched, no webhook.
    reject = client.post(
        f"/api/v1/hitl/{mk_id}/reject",
        json={"reason": "Harga pasar belum memungkinkan naik minggu ini."},
    )
    assert reject.status_code == 200, reject.text
    assert reject.json()["status"] == "REJECTED"
    products = {p["sku"]: p for p in client.get("/api/v1/products").json()}
    assert products["MK-05"]["floor_price"] == 140000.0
    assert client.post(f"/api/v1/hitl/{mk_id}/reject", json={}).status_code == 409
    assert client.post("/api/v1/hitl/99999/approve", json={}).status_code == 404
    assert client.post("/api/v1/hitl/99999/reject", json={}).status_code == 404

    approved_list = client.get("/api/v1/hitl/proposals?status=APPROVED").json()
    assert [p["id"] for p in approved_list] == [kr_id]
    assert approved_list[0]["final_floor_price"] == 105000.0
    assert approved_list[0]["live_talking_points"] == "Talking points revisi untuk KR-04."
    assert approved_list[0]["dispute_draft"] == "Draf sengketa revisi untuk KR-04."

    rejected_list = client.get("/api/v1/hitl/proposals?status=REJECTED").json()
    assert [p["id"] for p in rejected_list] == [mk_id]
    assert client.get("/api/v1/hitl/proposals?status=ALL").json().__len__() == 2

    logs = client.get("/api/v1/logs").json()
    actions = [entry["action"] for entry in logs]
    assert "EDIT_AND_APPROVE" in actions
    assert "REJECT" in actions
    assert "WEBHOOKS_DISPATCHED" in actions

    approval_log = next(entry for entry in logs if entry["action"] == "EDIT_AND_APPROVE")
    details = approval_log["details"]
    assert details["old_floor_price"] == 80000.0
    assert details["final_floor_price"] == 105000.0
    assert details["proposed_floor_price"] == 102500.0
    assert details["sync_to_internal_web"] is True

    # Pending queue now empty; dashboard reflects it.
    summary = client.get("/api/v1/dashboard/summary").json()
    assert summary["pending_hitl_count"] == 0


def test_hitl_plain_approve_without_sync_does_not_change_internal_web(client):
    # Make HJ-02 a MARGIN_TIDAK_SEHAT SKU via a CSV so it maps to an existing web item.
    csv_content = (
        "sku,qty,gross_sales,platform_fee_actual,shipping_diff,return_cost\n"
        "HJ-02,10,550000,80000,150000,100000\n"
    )
    audit = client.post(
        "/api/v1/audit/run",
        files={"file": ("hj.csv", csv_content.encode(), "text/csv")},
        data={"use_demo_data": "false"},
    )
    assert audit.status_code == 200, audit.text
    proposals = client.get("/api/v1/hitl/proposals?status=PENDING_APPROVAL").json()
    assert len(proposals) == 1
    proposal = proposals[0]
    assert proposal["sku"] == "HJ-02"

    before = next(item for item in client.get("/api/v1/internal-web/items").json() if item["sku"] == "HJ-02")
    response = client.post(f"/api/v1/hitl/{proposal['id']}/approve", json={})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["status"] == "APPROVED"
    assert result["internal_web_synced"] is False
    # No dispute amount? cash_leak = (80000-46750)+100000+50000 = 183250 > 0, so dispute attempted and fails w/o URL.
    assert result["dispute_webhook_status"].startswith("FAILED:")
    after = next(item for item in client.get("/api/v1/internal-web/items").json() if item["sku"] == "HJ-02")
    assert after["web_price"] == before["web_price"] == 55000.0
    assert after["display_title"] == before["display_title"]

    logs = client.get("/api/v1/logs").json()
    approval_log = next(entry for entry in logs if entry["action"] == "APPROVE")
    assert approval_log["details"]["old_floor_price"] == 38000.0
    assert approval_log["details"]["final_floor_price"] == proposal["proposed_floor_price"]


def test_internal_web_editor_and_public_feed(client):
    items = client.get("/api/v1/internal-web/items")
    assert items.status_code == 200
    assert len(items.json()) == 2

    updated = client.put(
        "/api/v1/internal-web/items/GM-01",
        json={
            "display_title": "Gamis Rayon Sage",
            "web_price": 90000,
            "promo_badge": "Stok Terbatas",
            "short_description": "Diskon uji di bawah floor price.",
            "is_published": True,
        },
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["web_price"] == 90000.0
    assert body["below_floor_warning"] is True
    assert body["floor_price"] == 100000.0

    feed = client.get("/api/v1/internal-web/public-feed").json()
    assert {item["sku"] for item in feed} == {"GM-01", "HJ-02"}
    gm_feed = next(item for item in feed if item["sku"] == "GM-01")
    assert gm_feed["web_price"] == 90000.0
    assert gm_feed["promo_badge"] == "Stok Terbatas"

    unpublished = client.put(
        "/api/v1/internal-web/items/HJ-02",
        json={
            "display_title": "Hijab Voal",
            "web_price": 55000,
            "promo_badge": "",
            "short_description": "",
            "is_published": False,
        },
    )
    assert unpublished.status_code == 200
    feed = client.get("/api/v1/internal-web/public-feed").json()
    assert {item["sku"] for item in feed} == {"GM-01"}

    missing = client.put(
        "/api/v1/internal-web/items/NOPE",
        json={"display_title": "X", "web_price": 1000, "is_published": True},
    )
    assert missing.status_code == 404


class _WebhookCapture(BaseHTTPRequestHandler):
    received: list[dict] = []

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length)
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception:
            body = {"raw": raw.decode("utf-8", errors="replace")}
        type(self).received.append({"path": self.path, "body": body})
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"ok":true}')

    def log_message(self, format, *args):  # noqa: A002
        return


def test_webhook_client_success_and_failure():
    _WebhookCapture.received = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebhookCapture)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        url = f"http://127.0.0.1:{port}/hook"
        proposal = {
            "proposal_id": 7,
            "batch_id": 1,
            "sku": "KR-04",
            "product_name": "Kardigan Rajut Cable Knit",
            "final_floor_price": 105000,
            "proposed_bundle": "Bundel KR-04 + GM-01",
            "live_talking_points": "Jangan jual di bawah 105 ribu.",
            "dispute_amount": 603050,
            "dispute_draft": "Mohon tinjau ulang.",
        }
        dispute_status = asyncio.run(send_dispute_webhook(url, proposal))
        live_status = asyncio.run(send_live_guardrail_webhook(url, proposal, proposal["product_name"]))
        assert dispute_status == "HTTP_200_OK"
        assert live_status == "HTTP_200_OK"
        assert len(_WebhookCapture.received) == 2
        dispute_body = _WebhookCapture.received[0]["body"]
        assert dispute_body["event"] == "LABALOOP_DISPUTE_CLAIM"
        assert dispute_body["dispute_amount"] == 603050
        live_body = _WebhookCapture.received[1]["body"]
        assert live_body["event"] == "LABALOOP_LIVE_GUARDRAIL"
        assert "105.000" in live_body["content"]
        assert "Bundel KR-04 + GM-01" in live_body["content"]

        assert asyncio.run(send_dispute_webhook("", proposal)).startswith("FAILED:")
        assert asyncio.run(send_live_guardrail_webhook("", proposal, "X")).startswith("FAILED:")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)


def test_approve_with_live_webhooks_records_http_status(client, monkeypatch):
    _WebhookCapture.received = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebhookCapture)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        url = f"http://127.0.0.1:{port}/hook"
        monkeypatch.setenv("SANDBOX_WEBHOOK_URL", url)
        monkeypatch.setenv("LIVE_TEAM_WEBHOOK_URL", url)

        audit = _run_demo(client)
        assert audit.status_code == 200
        proposal = next(
            p for p in client.get("/api/v1/hitl/proposals?status=PENDING_APPROVAL").json()
            if p["sku"] == "MK-05"
        )
        response = client.post(f"/api/v1/hitl/{proposal['id']}/approve", json={})
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["dispute_webhook_status"] == "HTTP_200_OK"
        assert body["live_webhook_status"] == "HTTP_200_OK"

        # Both webhooks arrived.
        events = {item["body"].get("event") for item in _WebhookCapture.received}
        assert events == {"LABALOOP_DISPUTE_CLAIM", "LABALOOP_LIVE_GUARDRAIL"}

        logs = client.get("/api/v1/logs").json()
        assert logs[0]["action"] == "WEBHOOKS_DISPATCHED"
        assert logs[0]["dispute_webhook_status"] == "HTTP_200_OK"
        assert logs[0]["live_webhook_status"] == "HTTP_200_OK"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)
