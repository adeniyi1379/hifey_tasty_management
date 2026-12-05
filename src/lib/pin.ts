import { createHash } from "node:crypto";
import { ApiError } from "./api";
import type { Role } from "./roles";

export type PosRole = "cashier" | "manager" | "owner";

/** v1.3 D13: POS has three roles; cashier becomes the web storekeeper. */
export function mapPosRole(role: string): Role {
  switch (role) {
    case "owner":
      return "owner";
    case "manager":
      return "manager";
    case "cashier":
      return "storekeeper";
    default:
      throw new ApiError(403, `POS role '${role}' has no web mapping`);
  }
}

export function isAuthorizerPosRole(role: string): boolean {
  return role === "manager" || role === "owner";
}

/** Keep PINs as strings so leading zeroes survive. */
export function normalizePin(value: unknown): string {
  if (typeof value !== "string") throw new ApiError(400, "PIN is required");
  const pin = value.trim();
  if (!/^\d{1,12}$/.test(pin)) throw new ApiError(400, "PIN must contain digits only");
  return pin;
}

const ARGON2ID_PHC =
  /^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[^$]+\$[^$]+$/;

/**
 * POS stores the hash without the leading `$`; @node-rs/argon2 requires the
 * standard PHC form. Normalise it before verification. Parameters stay in the
 * hash, so the POS Argon2 settings are honoured exactly.
 */
export function argon2idHash(hash: string | null | undefined): string | null {
  if (typeof hash !== "string") return null;
  const trimmed = hash.trim();
  const normalised = trimmed.startsWith("$") ? trimmed : `$${trimmed}`;
  return ARGON2ID_PHC.test(normalised) ? normalised : null;
}

/** POS hashes are PHC Argon2id v=19 strings; parameters are read from the hash. */
export function isArgon2idPhc(hash: string | null | undefined): hash is string {
  return argon2idHash(hash) !== null;
}

/** Deterministic internal Supabase Auth email — never shown to the user. */
export function posUserEmail(posUserId: string): string {
  const digest = createHash("sha256").update(posUserId).digest("hex").slice(0, 20);
  return `pos-${digest}@hifeh.example`;
}
