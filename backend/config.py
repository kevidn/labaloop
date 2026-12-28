"""Centralised environment loading for the LabaLoop backend."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent

# Load .env from repo root first, then backend/.env (later calls do not override
# variables that are already set, so real process env always wins).
load_dotenv(REPO_ROOT / ".env")
load_dotenv(BACKEND_DIR / ".env")


def get_env(name: str, default: str | None = None) -> str | None:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    return value.strip()


def get_database_uri() -> str | None:
    return get_env("DATABASE_URI")


def get_cors_origins() -> list[str]:
    """Origins allowed to call the API from the browser.

    FRONTEND_URL may hold one origin or a comma-separated list. Local Next.js
    dev origins are always included so local testing works without extra env.
    """
    origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    raw = get_env("FRONTEND_URL")
    if raw:
        for origin in raw.split(","):
            origin = origin.strip().rstrip("/")
            if origin and origin not in origins:
                origins.append(origin)
    return origins
