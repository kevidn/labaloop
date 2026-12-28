from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DATABASE_URI = os.getenv("TEST_DATABASE_URI") or os.getenv("DATABASE_URI")


def _db_available() -> bool:
    if not TEST_DATABASE_URI:
        return False
    try:
        import psycopg2

        conn = psycopg2.connect(TEST_DATABASE_URI, connect_timeout=2)
        conn.close()
        return True
    except Exception:
        return False


requires_db = pytest.mark.skipif(
    not _db_available(),
    reason="PostgreSQL test database tidak tersedia (set TEST_DATABASE_URI atau DATABASE_URI).",
)


@pytest.fixture()
def client(monkeypatch):
    """FastAPI TestClient with a freshly reset schema + seed for every test."""
    if not _db_available():
        pytest.skip("PostgreSQL test database tidak tersedia.")
    monkeypatch.setenv("DATABASE_URI", TEST_DATABASE_URI)
    # Force deterministic fallback path (no real LLM calls) unless a test overrides it.
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.setenv("SANDBOX_WEBHOOK_URL", "")
    monkeypatch.setenv("LIVE_TEAM_WEBHOOK_URL", "")
    monkeypatch.setenv("FRONTEND_URL", "http://localhost:3000")

    import psycopg2
    from fastapi.testclient import TestClient

    schema_sql = (BACKEND_DIR / "db" / "schema.sql").read_text(encoding="utf-8")
    conn = psycopg2.connect(TEST_DATABASE_URI)
    try:
        with conn.cursor() as cur:
            cur.execute(
                "TRUNCATE TABLE audit_logs, recalibration_proposals, settlement_items, "
                "settlement_batches, internal_web_items, products RESTART IDENTITY CASCADE"
            )
            cur.execute(schema_sql)
        conn.commit()
    finally:
        conn.close()

    # Import after env is set so config picks up the test database.
    import main as main_module

    with TestClient(main_module.app) as test_client:
        yield test_client
