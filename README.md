# Hifeh Tasty Kitchen

Hosted web application with two separate modules:

1. **Sales dashboard** — reads POS mirror tables from Supabase (never a local `pos.db`).
2. **Raw materials inventory** — ledger-based stock with manager-controlled releases.

Documentation:

- `Hifeh Tasty Kitchen - Web App Developer Specification.pdf` — v1.2 approved spec.
- `docs/V1.3-CLARIFICATION-ADDENDUM.md` — decisions that amend v1.2 (multi-item releases, adjustments/cancellation, WAT + NGN, etc.).

## Stack

Next.js (App Router) + TypeScript · Tailwind CSS + shadcn-style primitives · TanStack Query ·
React Hook Form + Zod · Recharts · Supabase Auth/Postgres · Vercel serverless Route Handlers.

Supabase keys: anon key client-side with RLS; service-role key **server-only** in Route Handlers.

## Setup

```bash
npm install
cp .env.example .env.local    # fill in Supabase values
npm run dev                   # http://localhost:3000
```

Apply the database migrations in order — in the Supabase SQL editor, or with `supabase db push` if the project is linked:

```text
supabase/migrations/0001_initial.sql
supabase/migrations/0002_functions.sql
supabase/migrations/0003_pos_mirror.sql
supabase/migrations/0004_auth_helpers.sql
supabase/migrations/0005_pin_auth.sql
supabase/migrations/0006_performance.sql
supabase/migrations/0007_hardening.sql
```

`0007_hardening.sql` is required for item/supplier/user writes (they audit inside a transaction) and for the retention cron. The PIN lockout path falls back to non-atomic counters until it is applied; the dashboard falls back to paged reads until `0006` is applied.

No manual user creation: a POS user is provisioned automatically on first PIN login. POS PINs must be unique.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Local development |
| `npm run build` | Production build |
| `npm run typecheck` | TypeScript check |
| `npm test` | Unit tests (status, reports, POS mapping, PIN, PIN rate limiting, stock concurrency, request bounds, API errors) |
| `npm run test:e2e` | Playwright acceptance tests |

## Guarantees implemented in the database

- `CHECK (quantity_on_hand >= 0)` — negative stock is impossible at the storage layer.
- `authorize_release` / `authorize_adjustment` lock items in deterministic order and recheck stock in one transaction; concurrent approvals cannot oversell.
- Ledger and audit tables have append-only triggers; only `run_retention()` may archive old ledger rows (into `raw_stock_ledger_archive`) or delete expired audit rows.
- Item `unit` cannot change once movements exist.
- All writes run through service-role transaction functions after `requireRole()` / `requireAuthorizer()` checks.
- Master-data writes (items, suppliers, users) commit their audit row in the same transaction via `save_raw_item`, `save_raw_supplier` and `update_app_user`.
- Actor identity is server-derived: `received_by`, `requested_by`, `issued_by` and the `*_user_id` audit columns come from the authenticated user, never from client input. Only `collected_by` is a free-text recipient name, capped in length.
- `record_pin_failure()` increments lockout counters atomically, and every request is size-bounded (string lengths and line counts) before it reaches the database.

## Current status

- ✅ Phases 0–6: foundation, PIN auth/roles, real-POS sales dashboard, inventory master, receipts, releases/approvals, and reports/alerts/audit/reconciliation.
- ✅ **PIN-only login:** the same POS PIN and Argon2id hash are used by POS and web. No email/password UI. POS `owner → owner`, `manager → manager`, `cashier → storekeeper`.
- ✅ **Login-only entry:** `/` sends signed-out visitors to `/login`; signed-in users go straight to a page their role can open. The sidebar is filtered by role and hidden routes are also blocked server-side. Users can sign out from the sidebar.
- ✅ **Sales dashboard is owner-only:** managers, storekeepers, auditors and kitchen staff land on Stock Overview; `/dashboard` and `/api/dashboard` both reject them.
- ✅ Manager authorization and rejection re-verify the current POS PIN server-side before writing.
- ✅ Functional forms: receive stock, multi-item release with live projections, adjustment request, manager authorize/reject/cancel, receipt history, ledger viewer, reports screen.
- ✅ Low-stock alerts are in-app only (v1 decision in `docs/PHASE-6-DESIGN.md`); Out overrides Low.
- ✅ **Real POS schema applied** (owner DDL): `orders.status='paid'`, integer kobo → NGN, `is_component` excluded, WAT text timestamps. All POS names are isolated in `src/lib/pos-mapping.ts`.
- ✅ Dashboard period filters: **Today / This week / This month / All time** (week starts Monday). One consolidated `/api/dashboard?period=…` request replaces five widget endpoints.
- ✅ **Fast navigation architecture:** the authenticated shell is server-rendered with identity already resolved, so there is no `/api/me` waterfall before the menu appears. Auth is deduped per request with React `cache`, pages live under an `(app)` route group with a bare login shell, client router caching is enabled (`staleTimes`), and query data stays warm for 30 seconds.
- ✅ **Read-path performance:** `0006_performance.sql` adds a `dashboard_summary` RPC (one SQL aggregate instead of paged row reads) plus supporting indexes. Today's payload is prefetched on the server and cached for each period's refresh window; Recharts loads on demand; list endpoints accept bounded `limit`/`offset` windows; history screens use progressive "Show more"; and `Intl` formatters are cached. The dashboard falls back to the previous paged reads until `0006` is applied.
- ✅ **Hardening pass (0007):** Next.js 16 + Zod 4, request size limits, audit writes inside the same transaction as master-data changes, server-derived actor identity, atomic PIN-failure counting, and daily retention via `run_retention()` (Vercel Cron at 03:00, `/api/maintenance/retention`, guarded by `CRON_SECRET`).
- ✅ **Refreshed interface (D18):** warm paper palette, palm-green shell, pepper/turmeric accents and Fraunces + Manrope type. Shared `.panel`/`.field`/`.btn`/`.alert` primitives replace repeated utility strings; user-facing screens use operational copy instead of developer notes.
- ✅ **Navigation hygiene:** Build Progress is no longer shown in the sidebar or mobile nav. The tracker stays reachable at `/progress` for the delivery team and is covered by its own page guard.
- ⏳ POS PINs are not yet unique. Ambiguous PINs are refused; fix uniqueness in the POS, then login works for those users automatically.
- ⏳ Freshness has no POS `sync_status` table; it is derived from `max(orders.updated_at)`. Confirm `POS_TIMESTAMP_TIMEZONE` in `.env.local`.
- ⏳ Confirm the POS writes via a direct/service connection. `0003_pos_mirror.sql` revokes anon/authenticated writes; adjust grants if the POS uses those keys.
- ⏳ Configure Vercel env vars and domain (Phase 7).

## Deployment

Push to Vercel, set the environment variables from `.env.local` in the Vercel dashboard, and configure
a custom domain (HTTPS is automatic). Add `CRON_SECRET` there too: Vercel Cron calls
`/api/maintenance/retention` daily at 03:00 UTC and the route rejects any request without
`Authorization: Bearer $CRON_SECRET`.
