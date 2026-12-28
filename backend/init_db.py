"""Initialize the LabaLoop PostgreSQL schema and synthetic seed data.

Usage (from the backend/ directory):
    python init_db.py
"""

from __future__ import annotations

from pathlib import Path

import config  # noqa: F401 - loads .env files
from services.db_service import get_db_connection


def main() -> None:
    schema_path = Path(__file__).resolve().parent / "db" / "schema.sql"
    sql = schema_path.read_text(encoding="utf-8")
    conn = get_db_connection()
    try:
        with conn.cursor() as cur:
            cur.execute(sql)
        conn.commit()
    finally:
        conn.close()
    print("Database LabaLoop berhasil diinisialisasi (schema + seed).")


if __name__ == "__main__":
    main()
