# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
See `VERSIONING.md` for the release rules.

## [Unreleased]

### Changed

- Replaced the top header with a persistent left sidebar (`Sidebar.tsx`) with a
  mobile drawer, removing the horizontal-scroll navigation.
- Renamed informal labels to formal Indonesian: status `BAKAR_UANG` → `MARGIN_TIDAK_SEHAT`,
  `CUAN_RIIL` → `MARGIN_SEHAT`, and "kebocoran kas" → "selisih biaya" across UI, API,
  database schema, and tests.
- Removed the "Opsional" label from navigation and page copy.

### Added

- Backend API (FastAPI): deterministic settlement audit (`POST /api/v1/audit/run`),
  dashboard summary, master products + discount simulation, HITL proposals
  (approve / edit-and-approve / reject), append-only audit trail, dual webhook
  dispatcher (dispute + live guardrail), and Internal Web editor + public feed.
- PostgreSQL schema + synthetic seed (`backend/db/schema.sql`, `backend/init_db.py`).
- Google ADK + MCP runner wrapper with 20s timeout, structured agent trace, and
  deterministic fallback proposals so the closed loop works even when the LLM or
  MCP server is unavailable.
- Backend tests (`backend/tests/`) covering calculator formulas and API flows.
- Frontend PWA pages: `/` Dasbor Audit, `/hitl` Approval Center, `/logs` Audit
  Trail, `/internal-web` Editor Web Internal, plus manifest + service worker.
- Deployment assets: `backend/Dockerfile`, `render.yaml`, `.dockerignore`.

### Changed

- Root `.env.example` now documents optional `TELEGRAM_CHAT_ID`; added
  `frontend/.env.example` for `NEXT_PUBLIC_API_BASE_URL`.
- Frontend adds `lucide-react` (SRS stack). Project scaffolding in `frontend/`
  (Next.js 15 App Router, React 19, TypeScript, Tailwind CSS 3.4, ESLint),
  `backend/` (Python virtual environment with pinned FastAPI/ADK dependencies),
  and `mcp-server/` (Node.js + TypeScript with MCP SDK and `pg`).

## [0.1.0] - 2026-12-26

### Added

- Initial repository configuration: `.gitignore`, `.gitattributes`,
  `.env.example`, and `LICENSE`.
- Versioning rules (`VERSIONING.md`), root `VERSION` file, and runtime version
  pins (`.nvmrc`, `.python-version`).
