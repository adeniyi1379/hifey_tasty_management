import type { Role } from "./roles";

export type Permission =
  | "view_sales_full"
  | "view_sales_limited"
  | "view_inventory_full"
  | "view_inventory_limited"
  | "create_item"
  | "receive_stock"
  | "create_release"
  | "authorize_release"
  | "view_ledger"
  | "manage_users"
  | "configure_supabase";

/** v1.2 §4.2 permission matrix, encoded for UI rendering. API still enforces independently. */
export const permissionsByRole: Record<Role, Permission[]> = {
  owner: [
    "view_sales_full",
    "view_inventory_full",
    "create_item",
    "receive_stock",
    "create_release",
    "view_ledger",
    "manage_users",
    "configure_supabase",
  ],
  manager: [
    "view_inventory_full",
    "create_item",
    "receive_stock",
    "create_release",
    "authorize_release",
    "view_ledger",
  ],
  storekeeper: [
    "view_inventory_full",
    "receive_stock",
    "create_release",
    "view_ledger",
  ],
  kitchen_staff: ["view_inventory_limited"],
  auditor: ["view_inventory_full", "view_ledger"],
};

export function can(role: Role, permission: Permission): boolean {
  return permissionsByRole[role].includes(permission);
}
