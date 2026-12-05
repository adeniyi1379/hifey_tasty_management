# Phase 6 design — adjustments, reports, alerts & audit

This is the design gate for Phase 6. It amends nothing in v1.2/v1.3; it defines how the remaining screens behave.

## 1. Adjustment flow
Already implemented in Phase 5: request → pending → manager authorize/reject, with a 409 when a negative change would breach zero. Authority is checked in `requireAuthorizer()`, never by the UI.

## 2. Reports

| Report | Endpoint | Reader roles | Definition |
|---|---|---|---|
| Stock status | `GET /api/reports/stock-status` | owner, manager, storekeeper, auditor | Current balance and status per active item; counts of Healthy / Low / Out. Out overrides Low. WAT "as at" timestamp. |
| Releases | `GET /api/reports/releases?status=&from=&to=` | owner, manager, storekeeper, auditor | Releases with lines, filtered by status and WAT date range; totals by item and status counts. |
| Reconciliation | `GET /api/stock/reconcile` | owner, auditor | Per item: ledger sum, recorded balance, difference. Pass requires `difference = 0` for **every** item. |

Date filters are inclusive `YYYY-MM-DD` in Africa/Lagos, converted to UTC range server-side. Money is NGN; quantities carry the item's fixed unit. No conversions anywhere.

## 3. Low-stock alerts
- Condition: `balance <= reorder_level` → Low; `balance = 0` → Out (Out wins).
- Surface: amber banner on Stock Overview with Low/Out counts, plus a full Alerts tab in Reports.
- Freshness: reads the same 60 s React Query cache as the rest of the app. No polling loop of its own.
- Notification channel decision: **in-app only** for v1. There is no email/Teams/SMS credential in the spec, and adding one would be a new external dependency. Owner can revisit after go-live.

## 4. Audit viewer
- `GET /api/audit?action=&entity_type=&from=&to=&limit=` — owner and auditor only.
- Rows are append-only (DB trigger blocks UPDATE/DELETE). Viewer is read-only with filters and a 500-row cap.
- Retention: **12 months** default (spec risk register). No purge job is created now — deletion of audit rows would require an owner-approved migration.

## 5. Acceptance gate
- Adjustment +/− changes balance by the exact amount and writes one ledger row.
- Negative adjustment below zero returns 409 and changes nothing.
- `reconcile_stock()` difference = 0 for every item after receipts, releases and adjustments.
- Low/Out precedence verified by unit tests.
- Reports and audit screens render for permitted roles and 403 for others (API-level check).
