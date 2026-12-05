import { unstable_cache } from "next/cache";
import { staleMinutes } from "./env";
import { freshnessOf } from "./format";
import { koboToNaira, POS } from "./pos-mapping";
import { posPeriodRange, posTextToIso, type SalesPeriodRange } from "./pos-time";
import type { Role } from "./roles";
import type { SalesPeriod } from "./sales-periods";
import { createAdminSupabase } from "./supabase/admin";

/** Payload shared by the dashboard API route and the server-side prefetch. */
export type DashboardPayload = {
  restricted: boolean;
  viewer: { role: Role; full_view: boolean };
  period: SalesPeriodRange;
  sales: {
    total: number;
    paid_orders: number;
    average_order: number | null;
    items_sold: number;
  };
  payments: Array<{ method: string; total: number }>;
  top_items: Array<{ name: string; quantity: number }>;
  categories: Array<{ name: string; total: number }>;
  cashiers: Array<{ name: string; total: number }>;
  sync: {
    last_synced_at: string | null;
    freshness: ReturnType<typeof freshnessOf>;
    stale_threshold_minutes: number;
    source: string;
  };
  generated_at: string;
};

type MoneyRow = { name: string; total_kobo: number | string };
type QuantityRow = { name: string; quantity: number | string };
type PaymentRow = { method: string; total_kobo: number | string };

type RawSummary = {
  total_kobo?: number | string;
  paid_orders?: number | string;
  items_sold?: number | string;
  payments?: PaymentRow[] | null;
  cashiers?: MoneyRow[] | null;
  top_items?: QuantityRow[] | null;
  categories?: MoneyRow[] | null;
  last_synced_at?: string | null;
};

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

type OrderRow = {
  total_kobo?: number;
  payment_method?: string;
  user_id?: string;
  cashier?: { name?: string } | { name?: string }[] | null;
};

type LineRow = {
  name_snapshot?: string;
  quantity?: number;
  line_total_kobo?: number;
  item?: { category?: { name?: string } | { name?: string }[] | null } | { category?: { name?: string } | { name?: string }[] | null }[] | null;
};

/** Aggregation in Postgres: one RPC round trip instead of paged row reads. */
async function rpcSummary(range: SalesPeriodRange): Promise<RawSummary> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc("dashboard_summary", {
    p_start: range.startText,
    p_end: range.endText,
  });
  if (error) throw error;
  return (data ?? {}) as RawSummary;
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
    fetchAllRows<OrderRow>((from, to) => ordersQuery.range(from, to)),
    fetchAllRows<LineRow>((from, to) => linesQuery.range(from, to)),
    syncQuery,
  ]);
  if (syncResult.error) throw syncResult.error;

  let totalKobo = 0;
  const koboByMethod = new Map<string, number>();
  const koboByCashier = new Map<string, { name: string; kobo: number }>();

  for (const order of orders) {
    const kobo = Number(order[POS.orders.totalKobo] ?? 0);
    totalKobo += kobo;

    const method = String(order[POS.orders.method] ?? "unknown");
    koboByMethod.set(method, (koboByMethod.get(method) ?? 0) + kobo);

    const cashierId = String(order[POS.orders.cashierId] ?? "unknown");
    const linked = Array.isArray(order.cashier) ? order.cashier[0] : order.cashier;
    const entry = koboByCashier.get(cashierId) ?? {
      name: String(linked?.name ?? cashierId),
      kobo: 0,
    };
    entry.kobo += kobo;
    koboByCashier.set(cashierId, entry);
  }

  const itemTotals = new Map<string, number>();
  const categoryTotals = new Map<string, number>();
  let itemsSold = 0;
  for (const line of lines) {
    const name = String(line[POS.orderLines.nameSnapshot] ?? "Unknown");
    const quantity = Number(line[POS.orderLines.quantity] ?? 0);
    itemsSold += quantity;
    itemTotals.set(name, (itemTotals.get(name) ?? 0) + quantity);

    const linkedItem = Array.isArray(line.item) ? line.item[0] : line.item;
    const linkedCategory = Array.isArray(linkedItem?.category)
      ? linkedItem.category[0]
      : linkedItem?.category;
    const category = String(linkedCategory?.name ?? "Uncategorised");
    categoryTotals.set(
      category,
      (categoryTotals.get(category) ?? 0) + Number(line[POS.orderLines.totalKobo] ?? 0),
    );
  }

  const syncRow = (syncResult.data?.[0] ?? {}) as Record<string, unknown>;

  return {
    total_kobo: totalKobo,
    paid_orders: orders.length,
    items_sold: itemsSold,
    payments: Array.from(koboByMethod, ([method, kobo]) => ({ method, total_kobo: kobo })).sort(
      (a, b) => b.total_kobo - a.total_kobo,
    ),
    cashiers: Array.from(koboByCashier.values(), (entry) => ({
      name: entry.name,
      total_kobo: entry.kobo,
    })).sort((a, b) => b.total_kobo - a.total_kobo),
    top_items: Array.from(itemTotals, ([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10),
    categories: Array.from(categoryTotals, ([name, kobo]) => ({ name, total_kobo: kobo })).sort(
      (a, b) => b.total_kobo - a.total_kobo,
    ),
    last_synced_at: (syncRow[POS.orders.updatedAt] as string | null) ?? null,
  };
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

function toPayload(
  raw: RawSummary,
  role: Role,
  range: SalesPeriodRange,
): DashboardPayload {
  const totalKobo = Number(raw.total_kobo ?? 0);
  const paidOrders = Number(raw.paid_orders ?? 0);
  const lastSyncedAt = posTextToIso(raw.last_synced_at ?? null);
  const stale = staleMinutes();

  return {
    restricted: false,
    viewer: { role, full_view: true },
    period: range,
    sales: {
      total: koboToNaira(totalKobo),
      paid_orders: paidOrders,
      average_order: paidOrders > 0 ? koboToNaira(totalKobo) / paidOrders : null,
      items_sold: Number(raw.items_sold ?? 0),
    },
    payments: (raw.payments ?? []).map((row) => ({
      method: String(row.method),
      total: koboToNaira(row.total_kobo),
    })),
    top_items: (raw.top_items ?? []).map((row) => ({
      name: String(row.name),
      quantity: Number(row.quantity),
    })),
    categories: (raw.categories ?? []).map((row) => ({
      name: String(row.name),
      total: koboToNaira(row.total_kobo),
    })),
    cashiers: (raw.cashiers ?? []).map((row) => ({
      name: String(row.name),
      total: koboToNaira(row.total_kobo),
    })),
    sync: {
      last_synced_at: lastSyncedAt,
      freshness: freshnessOf(lastSyncedAt, new Date(), stale),
      stale_threshold_minutes: stale,
      source: "orders.updated_at",
    },
    generated_at: new Date().toISOString(),
  };
}

/** Server-only dashboard loader used by the API route and the page prefetch. */
export async function loadDashboard(
  period: SalesPeriod,
  role: Role = "owner",
): Promise<DashboardPayload> {
  const range = posPeriodRange(period);
  const raw = await summaryFor(period, range);
  return toPayload(raw, role, range);
}
