/**
 * POS field mapping — REAL schema supplied by the owner (V1.3 D2 resolved).
 * Names come from the POS backup DDL in supabase/migrations/0003_pos_mirror.sql.
 * Change this file only if the POS schema changes; dashboard logic is isolated.
 */
export const POS = {
  users: { table: "users", id: "id", name: "name" },
  categories: { table: "categories", id: "id", name: "name" },
  items: {
    table: "items",
    id: "id",
    name: "name",
    comboFlag: "is_combo",
    unitLabel: "unit_label",
  },
  orders: {
    table: "orders",
    id: "id",
    orderNo: "order_no",
    cashierId: "user_id",
    status: "status",
    paidStatus: "paid",
    subtotalKobo: "subtotal_kobo",
    vatKobo: "vat_kobo",
    totalKobo: "total_kobo",
    method: "payment_method",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  orderLines: {
    table: "order_lines",
    id: "id",
    orderId: "order_id",
    itemId: "item_id",
    nameSnapshot: "name_snapshot",
    quantity: "quantity",
    totalKobo: "line_total_kobo",
    componentFlag: "is_component",
    createdAt: "created_at",
  },
  settings: { table: "settings" },
  sequences: { table: "sequences" },
  posAudit: { table: "audit_log" },
} as const;

/** POS stores money as integer kobo. Dashboard shows NGN major units. */
export function koboToNaira(value: number | string | null | undefined): number {
  return Number(value ?? 0) / 100;
}

/** Canonical cashier/payment breakdown buckets. `other` keeps unknown POS values visible. */
export const PAYMENT_METHODS = ["cash", "transfer", "card"] as const;
export const PAYMENT_METHOD_KEYS = [...PAYMENT_METHODS, "other"] as const;
export type PaymentMethodKey = (typeof PAYMENT_METHOD_KEYS)[number];

const METHOD_ALIASES: Record<string, PaymentMethodKey> = {
  cash: "cash",
  transfer: "transfer",
  "bank transfer": "transfer",
  banktransfer: "transfer",
  card: "card",
  pos: "card",
  debit: "card",
  credit: "card",
};

/** Mirrors the normalisation in 0006_performance.sql (dashboard_summary). */
export function normalizePaymentMethod(value: string | null | undefined): PaymentMethodKey {
  const key = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/-/g, " ");
  return METHOD_ALIASES[key] ?? "other";
}

export function emptyMethodKobo(): Record<PaymentMethodKey, number> {
  return { cash: 0, transfer: 0, card: 0, other: 0 };
}
