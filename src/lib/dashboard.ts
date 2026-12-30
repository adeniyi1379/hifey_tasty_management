import { unstable_cache } from "next/cache";
import {
  aggregateOrdersAndLines,
  toDashboardPayload,
  type DashboardPayload,
  type LineAggregateRow,
  type OrderAggregateRow,
  type RawSummary,
} from "./dashboard-aggregate";
import { POS } from "./pos-mapping";
import { posPeriodRange, type SalesPeriodRange } from "./pos-time";
import type { Role } from "./roles";
import type { SalesPeriod } from "./sales-periods";
import { createAdminSupabase } from "./supabase/admin";

export type { CashierTotal, DashboardPayload } from "./dashboard-aggregate";

/** Refresh cadence mirrors the client: today live, wider periods gentler. */
const SUMMARY_TTL: Record<SalesPeriod, number> = {
  today: 60,
  week: 300,
  month: 300,
  all: 600,
};

const PAGE_SIZE = 1_000;

type Page<T> = { data: T[] | null; error: { message: string } | null };

async function fetchAllRows<T>(runPage: (from: number, to: number) => PromiseLike<Page<T>>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await runPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** Aggregation in Postgres: one RPC round trip instead of paged row reads. */
async function rpcSummary(range: SalesPeriodRange): Promise<RawSummary> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc("dashboard_summary", {
    p_start: range.startText,
    p_end: range.endText,
  });
  if (error) throw error;
  const raw = (data ?? {}) as RawSummary;
  // Version 1 of the RPC has no cashier-by-method columns; use the JS aggregator.
  if (raw.version !== 2) throw new Error("dashboard_summary version 2 not deployed");
  return raw;
}

/**
 * Fallback for projects that have not applied 0006_performance.sql yet. Keeps
 * the dashboard working during rollout, then the RPC takes over automatically.
 */
async function fallbackSummary(range: SalesPeriodRange): Promise<RawSummary> {
  const admin = createAdminSupabase();

  let ordersQuery = admin
    .from(POS.orders.table)
    .select(
      `${POS.orders.totalKobo}, ${POS.orders.method}, ${POS.orders.cashierId}, cashier:${POS.users.table}(${POS.users.name})`,
    )
    .eq(POS.orders.status, POS.orders.paidStatus)
    .order(POS.orders.createdAt, { ascending: true })
    .order(POS.orders.id, { ascending: true });

  let linesQuery = admin
    .from(POS.orderLines.table)
    .select(
      `${POS.orderLines.nameSnapshot}, ${POS.orderLines.quantity}, ${POS.orderLines.totalKobo}, item:${POS.items.table}(${POS.items.name}, category:${POS.categories.table}(${POS.categories.name})), ${POS.orders.table}!inner(${POS.orders.status}, ${POS.orders.createdAt})`,
    )
    .eq(POS.orderLines.componentFlag, 0)
    .eq(`${POS.orders.table}.${POS.orders.status}`, POS.orders.paidStatus)
    .order(POS.orderLines.id, { ascending: true });

  if (range.startText && range.endText) {
    ordersQuery = ordersQuery
      .gte(POS.orders.createdAt, range.startText)
      .lt(POS.orders.createdAt, range.endText);
    linesQuery = linesQuery
      .gte(`${POS.orders.table}.${POS.orders.createdAt}`, range.startText)
      .lt(`${POS.orders.table}.${POS.orders.createdAt}`, range.endText);
  }

  const syncQuery = admin
    .from(POS.orders.table)
    .select(POS.orders.updatedAt)
    .order(POS.orders.updatedAt, { ascending: false })
    .limit(1);

  const [orders, lines, syncResult] = await Promise.all([
    fetchAllRows<OrderAggregateRow>((from, to) => ordersQuery.range(from, to)),
    fetchAllRows<LineAggregateRow>((from, to) => linesQuery.range(from, to)),
    syncQuery,
  ]);
  if (syncResult.error) throw syncResult.error;
  const syncRow = (syncResult.data?.[0] ?? {}) as Record<string, unknown>;
  const lastSyncedAt = (syncRow[POS.orders.updatedAt] as string | null) ?? null;

  return aggregateOrdersAndLines(orders, lines, lastSyncedAt);
}

async function fetchSummary(range: SalesPeriodRange): Promise<RawSummary> {
  try {
    return await rpcSummary(range);
  } catch {
    return fallbackSummary(range);
  }
}

/** Cached per period and business day, for the interval the client refreshes at. */
function summaryFor(period: SalesPeriod, range: SalesPeriodRange): Promise<RawSummary> {
  return unstable_cache(
    () => fetchSummary(range),
    ["dashboard-summary", period, range.day],
    { revalidate: SUMMARY_TTL[period] },
  )();
}

/** Server-only dashboard loader used by the API route and the page prefetch. */
export async function loadDashboard(
  period: SalesPeriod,
  role: Role = "owner",
): Promise<DashboardPayload> {
  const range = posPeriodRange(period);
  const raw = await summaryFor(period, range);
  return toDashboardPayload(raw, role, range);
}
