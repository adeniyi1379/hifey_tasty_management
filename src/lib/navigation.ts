import type { Role } from "./roles";

export type RouteRule = { path: string; roles: Role[] };

/**
 * Page access rules. Ordered most-specific first so /inventory/receive does not
 * inherit the broader /inventory rule. APIs still enforce their own checks.
 */
export const ROUTE_RULES: RouteRule[] = [
  { path: "/inventory/approvals", roles: ["owner", "manager"] },
  { path: "/inventory/adjustments", roles: ["owner", "manager", "storekeeper", "auditor"] },
  { path: "/inventory/receive", roles: ["owner", "manager", "storekeeper"] },
  { path: "/inventory/release", roles: ["owner", "manager", "storekeeper"] },
  { path: "/inventory/ledger", roles: ["owner", "manager", "storekeeper", "auditor"] },
  { path: "/inventory/reports", roles: ["owner", "manager", "storekeeper", "auditor"] },
  { path: "/inventory", roles: ["owner", "manager", "storekeeper", "auditor", "kitchen_staff"] },
  // Sales figures are owner-only. Every other role lands on stock instead.
  { path: "/dashboard", roles: ["owner"] },
  { path: "/admin", roles: ["owner"] },
  { path: "/progress", roles: ["owner", "manager", "storekeeper", "kitchen_staff", "auditor"] },
];

export function ruleForPath(pathname: string): RouteRule | null {
  return (
    ROUTE_RULES.find(
      (rule) => pathname === rule.path || pathname.startsWith(`${rule.path}/`),
    ) ?? null
  );
}

/** Unknown paths are left to the page; protected prefixes have explicit rules. */
export function canAccessPath(role: Role, pathname: string): boolean {
  const rule = ruleForPath(pathname);
  return rule ? rule.roles.includes(role) : true;
}

/** The landing page must always be one the role can actually open. */
export function defaultRouteForRole(role: Role): string {
  return role === "owner" ? "/dashboard" : "/inventory";
}
