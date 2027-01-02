# Landing Page LabaLoop — Design

## Intent & Why

Before the dashboard, visitors should see a landing page that explains the problem LabaLoop solves and leads them into the dashboard. Visual direction follows the TehcHouse reference: dark, editorial, monospace labels, orange accent.

## Goals

- Landing page at `/` explaining LabaLoop and linking to the dashboard.
- Dashboard intact at `/dashboard`; sidebar only shown on app pages.

## Non-Goals

- No auth, CMS, pricing page, or backend changes.
- No new dependencies.

## Constraints

- Next.js 15 App Router + Tailwind, Bahasa Indonesia copy.
- Existing dashboard, HITL, logs, internal-web pages keep working; only links to dashboard move from `/` to `/dashboard`.

## Approaches

- **Route group `(app)` with its own layout** (chosen): landing lives in `src/app/page.tsx`, existing app pages move under a route group whose layout renders the Sidebar. Clean separation, sidebar never flashes on landing.
- Conditional Sidebar in root layout via `usePathname`: fewer file moves, but sidebar logic leaks into root layout and risks hydration flash. Rejected.
- `/dashboard` as a separate layout and keeping `/` as landing with root sidebar hidden: same as chosen but extra layout duplication. Rejected.

## Design

### Visual system

- Background `#0D0D0D`, surface `#111`, surface-2 `#1A1A1A`, subtle borders (`white/8`), secondary text `#B0B0B0`, muted `#8C8C8C`, accent orange `#E5641D`.
- Fonts via `next/font/google`: Archivo (display), DM Sans (body), Geist Mono (labels). Tailwind theme extended with font families and colors.
- Label style: monospace uppercase, tracking 0.18em, e.g. `[ 01 THE PROBLEM ]`.
- CSS-only lightweight motion (fade-up on hero, hover transitions); no animation dependency.

### Sections (top to bottom)

1. **Navbar**: LabaLoop wordmark left; anchor links Masalah, Solusi, Alur Kerja; orange pill/rect CTA "Buka Dashboard" right.
2. **Hero**: eyebrow label `[ CLOSED-LOOP SETTLEMENT-TO-LIVE GUARDRAIL ]`; large Archivo headline "Dari settlement kemarin ke pagar harga live malam ini."; short subcopy; primary CTA "Buka Dashboard", secondary anchor "Lihat Alur Kerja". Subtle grid/glow background.
3. **`[ 01 THE PROBLEM ]`**: four feature-cell cards — selisih biaya komisi tak terlihat, margin tipis kebobolan diskon, data tersebar di spreadsheet/chat, keputusan telat; closing line about result.
4. **`[ 02 THE SOLUTION ]`**: three cards — Audit Settlement Deterministik, Approval Center HITL, Webhook Sengketa & Guardrail Live.
5. **`[ 03 HOW IT WORKS ]`**: four numbered steps — unggah settlement → audit & deteksi `MARGIN_TIDAK_SEHAT` → proposal HITL oleh agen/fallback → setujui lalu kirim webhook sengketa & guardrail live.
6. **Closing CTA** + minimal footer.

### Routing & layout

- `src/app/page.tsx` becomes the landing page (server component; small client bits only if needed).
- Move `src/app/page.tsx` (dashboard) to `src/app/(app)/dashboard/page.tsx`; move `hitl`, `logs`, `internal-web` into `(app)` group with `(app)/layout.tsx` rendering `Sidebar` and the `lg:pl-64` wrapper.
- Root layout keeps html/body, fonts, metadata, ServiceWorkerRegister only.
- Update links: Sidebar "Dasbor Audit" → `/dashboard`, Sidebar logo → `/dashboard` (or `/`), dashboard internal links to `/hitl` stay; any `/` links in app pages point to `/dashboard`.

## Left to Builder

- Exact responsive spacing/typography sizes and decorative background details.
- Whether to add a small "Masuk ke Dashboard" mobile menu on landing.
