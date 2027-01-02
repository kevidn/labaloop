# Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a dark, TehcHouse-styled landing page at `/` and move the existing dashboard to `/dashboard` without breaking app pages.

**Architecture:** Move all existing app routes (`dashboard`, `hitl`, `logs`, `internal-web`) into a Next.js route group `(app)` whose layout renders the global `Sidebar`; root layout keeps only html/body, fonts, metadata, and service worker registration. `/` becomes a standalone server-rendered landing page using Tailwind theme tokens (dark + orange) and Archivo/DM Sans/Geist Mono fonts.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind CSS 3.4, lucide-react, next/font/google.

**Spec:** `docs/superpowers/specs/2026-12-29-landing-page-design.md`

## Global Constraints

- No new dependencies; icons from `lucide-react` only.
- Copy in Bahasa Indonesia.
- Accent `#E5641D`, background `#0D0D0D`, surface `#111`, surface-2 `#1A1A1A`, secondary text `#B0B0B0`, muted `#8C8C8C`.
- Existing app pages stay functional at `/dashboard`, `/hitl`, `/logs`, `/internal-web`.
- Sidebar must not render on `/`.

## Review Focus

- Any leftover link to `/` inside app pages or sidebar landing on the marketing page instead of the dashboard.
- Sidebar/layout rendering on `/` (must be absent) and on `/dashboard`, `/hitl`, `/logs`, `/internal-web` (must be present).
- Landing overflow on mobile (long display headline, grids collapsing to one column).
- Production build succeeds with the Google fonts fetched at build time and ESLint stays clean.
- Existing app pages remain visually usable after global font/color theme changes (no reliance on removed defaults).

---

### Task 1: Route group and dashboard move

**Files:**
- Move: `frontend/src/app/page.tsx` → `frontend/src/app/(app)/dashboard/page.tsx`
- Move: `frontend/src/app/hitl/page.tsx` → `frontend/src/app/(app)/hitl/page.tsx`
- Move: `frontend/src/app/logs/page.tsx` → `frontend/src/app/(app)/logs/page.tsx`
- Move: `frontend/src/app/internal-web/page.tsx` → `frontend/src/app/(app)/internal-web/page.tsx`
- Create: `frontend/src/app/(app)/layout.tsx`
- Modify: `frontend/src/app/layout.tsx`
- Modify: `frontend/src/components/Sidebar.tsx`
- Create (temporary): `frontend/src/app/page.tsx`

**Interfaces:**
- Produces: route group layout `AppLayout({ children })` that renders `<Sidebar />` plus `<div className="min-h-screen lg:pl-64"><main className="min-h-screen pt-14 lg:pt-0">{children}</main></div>`.
- Consumes: existing `Sidebar` default export.

- [ ] **Step 1: Move route files with git mv**

```powershell
cd frontend
New-Item -ItemType Directory -Force 'src/app/(app)' | Out-Null
git mv src/app/page.tsx 'src/app/(app)/dashboard/page.tsx'
git mv src/app/hitl 'src/app/(app)/hitl'
git mv src/app/logs 'src/app/(app)/logs'
git mv src/app/internal-web 'src/app/(app)/internal-web'
```

- [ ] **Step 2: Create `src/app/(app)/layout.tsx` and trim root layout**

`(app)/layout.tsx` renders Sidebar + existing wrapper from root layout. Root `layout.tsx` keeps `<html lang="id"><body ...><ServiceWorkerRegister />{children}</body></html>` with no Sidebar import.

- [ ] **Step 3: Update Sidebar links**

In `Sidebar.tsx`, change logo `Link href="/"` to `href="/dashboard"` and change `MAIN_NAV_ITEMS` entry `{ href: "/", label: "Dasbor Audit", ... }` to `href: "/dashboard"`. Keep active check `pathname === item.href`.

- [ ] **Step 4: Temporary root landing placeholder**

`src/app/page.tsx` exports a component linking to `/dashboard`, enough to keep `/` buildable until Task 2.

- [ ] **Step 5: Verify build**

Run: `cd frontend; npm run lint; npm run build`
Expected: lint clean, build succeeds with routes `/`, `/dashboard`, `/hitl`, `/logs`, `/internal-web`.

- [ ] **Step 6: Commit**

```bash
git add frontend/src
git commit -m "refactor(frontend): move app pages under (app) route group"
```

---

### Task 2: Theme tokens, fonts, and landing page

**Files:**
- Modify: `frontend/tailwind.config.ts`
- Modify: `frontend/src/app/globals.css`
- Modify: `frontend/src/app/layout.tsx`
- Replace: `frontend/src/app/page.tsx`

**Interfaces:**
- Produces: Tailwind utilities `bg-ink`, `bg-surface`, `bg-surface-2`, `text-accent`, `border-accent`, `hover:bg-accent-hover`, `text-muted`, `text-faint`, and font families `font-display`, `font-sans`, `font-mono` mapped to CSS vars from `next/font/google` (`--font-archivo`, `--font-dm-sans`, `--font-geist-mono`).
- Consumes: nothing from Task 1 besides `/dashboard` route.

- [ ] **Step 1: Configure Tailwind theme**

Extend `theme.extend` in `tailwind.config.ts`:

```ts
colors: {
  ink: "#0D0D0D",
  surface: "#111111",
  "surface-2": "#1A1A1A",
  accent: "#E5641D",
  "accent-hover": "#C95316",
  muted: "#B0B0B0",
  faint: "#8C8C8C",
},
fontFamily: {
  display: ["var(--font-archivo)", "sans-serif"],
  sans: ["var(--font-dm-sans)", "sans-serif"],
  mono: ["var(--font-geist-mono)", "monospace"],
},
```

- [ ] **Step 2: Load fonts in root layout and apply variables**

In `layout.tsx`:

```ts
import { Archivo, DM_Sans, Geist_Mono } from "next/font/google";
const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
```

Put all three `.variable` classes on `<html>` or `<body>`. Keep existing metadata, viewport, ServiceWorkerRegister. Body background stays `bg-slate-50 text-slate-900` for app pages.

- [ ] **Step 3: Add landing motion utilities to `globals.css`**

Add keyframes/classes: `@keyframes fade-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }`, `.animate-fade-up { animation: fade-up .7s cubic-bezier(.2,.7,.2,1) both; }`, and respect `@media (prefers-reduced-motion: reduce) { .animate-fade-up { animation: none; } }`.

- [ ] **Step 4: Build landing page in `src/app/page.tsx`**

Server component (no `"use client"`). Structure per spec:
1. Sticky top navbar (`bg-ink/90 backdrop-blur`, border-b white/10): LabaLoop wordmark left, anchors `#masalah`, `#solusi`, `#alur`, CTA Link `/dashboard` "Buka Dashboard".
2. Hero section with subtle grid/radial glow background, mono eyebrow `[ CLOSED-LOOP SETTLEMENT-TO-LIVE GUARDRAIL ]`, `font-display` tight headline "Dari settlement kemarin ke pagar harga live malam ini.", subcopy, primary orange CTA to `/dashboard`, secondary anchor to `#alur`, staggered `animate-fade-up`.
3. Problem: `[ 01 THE PROBLEM ]`, 4 cards with lucide icons (e.g. TrendingDown, BadgePercent, FileWarning, Clock) and result line.
4. Solution: `[ 02 THE SOLUTION ]`, 3 cards (Audit Settlement Deterministik, Approval Center HITL, Webhook Sengketa & Guardrail Live).
5. How it works: `[ 03 HOW IT WORKS ]`, 4 numbered steps.
6. Closing CTA + minimal footer.

Use semantic `header/main/section/footer`, real heading hierarchy, focus-visible styles on links/buttons, responsive single-column grids below `md`.

- [ ] **Step 5: Verify**

Run: `cd frontend; npm run lint; npm run build`
Expected: both succeed.
Then run `npm run dev` (if not already running) and check with PowerShell:
`(Invoke-WebRequest http://localhost:3000 -UseBasicParsing).StatusCode` → 200 and content contains "Dari settlement kemarin".
`(Invoke-WebRequest http://localhost:3000/dashboard -UseBasicParsing).StatusCode` → 200.
Confirm `/` HTML contains no `Navigasi samping` (sidebar absent) and `/dashboard` HTML does.

- [ ] **Step 6: Commit**

```bash
git add frontend/tailwind.config.ts frontend/src/app
git commit -m "feat(frontend): add landing page with dark editorial theme"
```
