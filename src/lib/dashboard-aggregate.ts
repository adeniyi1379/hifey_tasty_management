import { staleMinutes } from "./env";
import { freshnessOf } from "./format";
import {
  emptyMethodKobo,
  koboToNaira,
  normalizePaymentMethod,
  POS,
  type PaymentMethodKey,
} from "./pos-mapping";
import { posTextToIso, type SalesPeriodRange } from "./pos-time";
import type { Role } from "./roles";

export type MoneyRow = { name: string; total_kobo: number | string };
export type QuantityRow = { name: string; quantity: number | string };
export type PaymentRow = { method: string; total_kobo: number | string };
export type RawCashierRow = MoneyRow & Partial<Record<`${PaymentMethodKey}_kobo`, number | string>>;

export type RawSummary = {
  version?: number;
  total_kobo?: number | string;
  paid_orders?: number | string;
  items_sold?: number | string;
  payments?: PaymentRow[] | null;
  cashiers?: RawCashierRow[] | null;
  top_items?: QuantityRow[] | null;
  categories?: MoneyRow[] | null;
  last_synced_at?: string | null;
};

/** Per-cashier revenue split by canonical POS payment method (NGN). */
export type CashierTotal = {
  name: string;
  total: number;
} & Record<PaymentMethodKey, number>;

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
  cashiers: CashierTotal[];
  sync: {
    last_synced_at: string | null;
    freshness: ReturnType<typeof freshnessOf>;
    stale_threshold_minutes: number;
    source: string;
  };
  generated_at: string;
};

export type OrderAggregateRow = {
  [POS.orders.totalKobo]?: number;
  [POS.orders.method]?: string;
  [POS.orders.cashierId]?: string;
  cashier?: { name?: string } | { name?: string }[] | null;
};

export type LineAggregateRow = {
  [POS.orderLines.nameSnapshot]?: string;
  [POS.orderLines.quantity]?: number;
  [POS.orderLines.totalKobo]?: number;
  item?:
    | { category?: { name?: string } | { name?: string }[] | null }
    | { category?: { name?: string } | { name?: string }[] | null }[]
    | null;
};

/** Pure JS aggregation matching dashboard_summary (0006_performance.sql). */
export function aggregateOrdersAndLines(
  orders: OrderAggregateRow[],
  lines: LineAggregateRow[],
  lastSyncedAt: string | null,
): RawSummary {
  let totalKobo = 0;
  const koboByMethod = new Map<PaymentMethodKey, number>();
  const koboByCashier = new Map<
    string,
    { name: string; kobo: number; methods: Record<PaymentMethodKey, number> }
  >();

  for (const order of orders) {
    const kobo = Number(order[POS.orders.totalKobo] ?? 0);
    totalKobo += kobo;

    const method = normalizePaymentMethod(String(order[POS.orders.method] ?? ""));
    koboByMethod.set(method, (koboByMethod.get(method) ?? 0) + kobo);

    const cashierId = String(order[POS.orders.cashierId] ?? "unknown");
    const linked = Array.isArray(order.cashier) ? order.cashier[0] : order.cashier;
    const entry = koboByCashier.get(cashierId) ?? {
      name: String(linked?.name ?? cashierId),
      kobo: 0,
      methods: emptyMethodKobo(),
    };
    entry.kobo += kobo;
    entry.methods[method] += kobo;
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

  return {
    version: 2,
    total_kobo: totalKobo,
    paid_orders: orders.length,
    items_sold: itemsSold,
    payments: Array.from(koboByMethod, ([method, kobo]) => ({ method, total_kobo: kobo })).sort(
      (a, b) => b.total_kobo - a.total_kobo,
    ),
    cashiers: Array.from(koboByCashier.values(), (entry) => ({
      name: entry.name,
      total_kobo: entry.kobo,
      cash_kobo: entry.methods.cash,
      transfer_kobo: entry.methods.transfer,
      card_kobo: entry.methods.card,
      other_kobo: entry.methods.other,
    })).sort((a, b) => b.total_kobo - a.total_kobo),
    top_items: Array.from(itemTotals, ([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 10),
    categories: Array.from(categoryTotals, ([name, kobo]) => ({ name, total_kobo: kobo })).sort(
      (a, b) => b.total_kobo - a.total_kobo,
    ),
    last_synced_at: lastSyncedAt,
  };
}

export function toDashboardPayload(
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
      cash: koboToNaira(row.cash_kobo),
      transfer: koboToNaira(row.transfer_kobo),
      card: koboToNaira(row.card_kobo),
      other: koboToNaira(row.other_kobo),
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
