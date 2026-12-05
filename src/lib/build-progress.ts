export type TaskStatus = "done" | "in-progress" | "pending" | "blocked";
export type PhaseStatus = "done" | "in-progress" | "blocked" | "planned";

export type BuildTask = { label: string; status: TaskStatus };
export type BuildPhase = {
  id: number;
  title: string;
  status: PhaseStatus;
  summary: string;
  tasks: BuildTask[];
};

/**
 * Internal development tracker (not business data). Kept at /progress for the
 * delivery team; it is no longer surfaced in the app navigation.
 */
export const buildPhases: BuildPhase[] = [
  {
    id: 0,
    title: "Clarification & foundation design",
    status: "done",
    summary: "v1.3 addendum, stack decision, repo scaffold, migrations drafted.",
    tasks: [
      { label: "v1.3 clarification addendum", status: "done" },
      { label: "Next.js + Tailwind + Supabase scaffold", status: "done" },
      { label: "Raw inventory schema + transaction functions", status: "done" },
      { label: "Typecheck, unit tests, production build", status: "done" },
    ],
  },
  {
    id: 1,
    title: "Foundation, PIN auth & roles",
    status: "in-progress",
    summary: "POS PIN-only login, Argon2id verification, internal session bridge and role mapping.",
    tasks: [
      { label: "Session refresh middleware", status: "done" },
      { label: "Server-rendered shell (no identity waterfall)", status: "done" },
      { label: "Request-cached auth + route-group layout", status: "done" },
      { label: "Client router cache (staleTimes) for instant nav", status: "done" },
      { label: "PIN-only login screen", status: "done" },
      { label: "Argon2id verification against POS pin_hash", status: "done" },
      { label: "Internal Supabase Auth session bridge", status: "done" },
      { label: "POS → web role mapping (cashier = storekeeper)", status: "done" },
      { label: "Failed PIN rate limiting + audit", status: "done" },
      { label: "/api/me identity + permissions", status: "done" },
      { label: "Login-only entry page + sign out", status: "done" },
      { label: "Role-aware sidebar and server page guards", status: "done" },
      { label: "Users auto-provisioned from POS", status: "done" },
      { label: "0005_pin_auth.sql applied in Supabase", status: "done" },
      { label: "POS PIN uniqueness cleanup (duplicate PINs refused)", status: "blocked" },
      { label: "Vercel env vars configured", status: "pending" },
    ],
  },
  {
    id: 2,
    title: "Sales dashboard",
    status: "done",
    summary: "Owner-only POS dashboard: real schema, kobo→NGN, WAT text timestamps, combo exclusion, period filters and one consolidated read.",
    tasks: [
      { label: "Dashboard restricted to owner (page + API)", status: "done" },
      { label: "Real POS mirror migration (owner DDL)", status: "done" },
      { label: "Central POS field-mapping module", status: "done" },
      { label: "Consolidated /api/dashboard endpoint", status: "done" },
      { label: "Sales period filters (today/week/month/all)", status: "done" },
      { label: "Dashboard UI: KPIs, charts, refresh, freshness", status: "done" },
      { label: "Dashboard load + navigation caching", status: "done" },
      { label: "Freshness derived from orders.updated_at", status: "done" },
      { label: "Validate against live Supabase POS rows", status: "done" },
      { label: "Confirm POS writer connection is not anon/authenticated", status: "blocked" },
    ],
  },
  {
    id: 3,
    title: "Raw inventory master",
    status: "done",
    summary: "Item/supplier CRUD APIs, functional stock overview and role-aware UI.",
    tasks: [
      { label: "Item PATCH + deactivate endpoints", status: "done" },
      { label: "Supplier CRUD endpoints", status: "done" },
      { label: "Functional stock overview + item manager", status: "done" },
      { label: "Role-aware rendering (limited kitchen view)", status: "done" },
    ],
  },
  {
    id: 4,
    title: "Receipts",
    status: "done",
    summary: "Functional receive form, receipt history with lines, toasts and atomic writes.",
    tasks: [
      { label: "GET /api/receipts/{id} detail endpoint", status: "done" },
      { label: "Multi-line receive form with auto unit", status: "done" },
      { label: "Receipt history with line items", status: "done" },
      { label: "Stock + ledger invalidation on save", status: "done" },
    ],
  },
  {
    id: 5,
    title: "Releases & approvals",
    status: "done",
    summary: "Multi-item releases with live projections, a manager queue for releases and adjustments, and clear messaging when stock is short.",
    tasks: [
      { label: "GET /api/releases/{id} with projections", status: "done" },
      { label: "POST /api/releases/{id}/reject endpoint", status: "done" },
      { label: "Multi-item release form with projections", status: "done" },
      { label: "Manager approval queue (releases + adjustments)", status: "done" },
      { label: "Fresh manager PIN re-verification on authorize/reject", status: "done" },
      { label: "Adjustment request form + history", status: "done" },
      { label: "Functional ledger viewer with item filter", status: "done" },
    ],
  },
  {
    id: 6,
    title: "Adjustments, reports & alerts",
    status: "done",
    summary: "Adjustment flow, stock/release reports, low-stock alerts, audit viewer and reconciliation gate.",
    tasks: [
      { label: "Phase 6 design note", status: "done" },
      { label: "Adjustment request + approval flow", status: "done" },
      { label: "GET /api/stock snapshot (status + alerts)", status: "done" },
      { label: "GET /api/reports/releases with WAT filters", status: "done" },
      { label: "Audit viewer with action/entity filters", status: "done" },
      { label: "Low-stock alert banner + Alerts tab", status: "done" },
      { label: "Reconciliation screen (difference = 0 gate)", status: "done" },
      { label: "Report helper unit tests", status: "done" },
    ],
  },
  { id: 7, title: "Go live", status: "planned", summary: "Opening stock, training, monitoring, Vercel domain.", tasks: [] },
];

export function phaseProgress(phase: BuildPhase) {
  const total = phase.tasks.length || 1;
  const done = phase.tasks.filter((task) => task.status === "done").length;
  return { done, total, percent: Math.round((done / total) * 100) };
}

export function overallProgress() {
  const all = buildPhases.flatMap((phase) => phase.tasks);
  const done = all.filter((task) => task.status === "done").length;
  return { done, total: all.length, percent: Math.round((done / (all.length || 1)) * 100) };
}
