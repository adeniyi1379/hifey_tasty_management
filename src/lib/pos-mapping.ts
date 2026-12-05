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
