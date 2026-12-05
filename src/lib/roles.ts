/** Shared role definitions — safe to import from Client Components. */
export const ROLES = [
  "owner",
  "manager",
  "storekeeper",
  "kitchen_staff",
  "auditor",
] as const;

export type Role = (typeof ROLES)[number];
