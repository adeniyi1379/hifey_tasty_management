import { ApiError } from "./api";
import { createAdminSupabase } from "./supabase/admin";

export const PIN_LOCK_MINUTES = 15;
export const PIN_IP_MAX = 5;
export const PIN_GLOBAL_MAX = 30;

export type AttemptState = {
  failures: number;
  first_failed_at: string;
  locked_until: string | null;
};

/** Milliseconds left on a lock; 0 when unlocked or the lock has expired. */
export function lockRemainingMs(
  row: Pick<AttemptState, "locked_until"> | null | undefined,
  now = Date.now(),
): number {
  if (!row?.locked_until) return 0;
  const until = Date.parse(row.locked_until);
  if (!Number.isFinite(until) || until <= now) return 0;
  return until - now;
}

/**
 * Pure failure transition used by the RPC fallback and the unit tests.
 * An expired lock starts a fresh window; reaching `max` starts a new lock.
 */
export function applyPinFailure(
  row: AttemptState | null | undefined,
  max: number,
  now = Date.now(),
  lockMinutes = PIN_LOCK_MINUTES,
): AttemptState {
  const lockExpired = Boolean(row?.locked_until && Date.parse(row.locked_until) <= now);
  const failures = (lockExpired || !row ? 0 : row.failures) + 1;
  return {
    failures,
    first_failed_at:
      lockExpired || !row ? new Date(now).toISOString() : row.first_failed_at,
    locked_until:
      failures >= max ? new Date(now + lockMinutes * 60_000).toISOString() : null,
  };
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

async function read(key: string): Promise<AttemptState | null> {
  const admin = createAdminSupabase();
  const { data, error } = await admin
    .from("auth_pin_attempts")
    .select("failures, first_failed_at, locked_until")
    .eq("key", key)
    .maybeSingle();
  if (error) throw error;
  return data as AttemptState | null;
}

async function assertUnlocked(key: string) {
  const remaining = lockRemainingMs(await read(key));
  if (remaining <= 0) return;
  const minutes = Math.max(1, Math.ceil(remaining / 60_000));
  throw new ApiError(429, `Too many PIN attempts. Try again in ${minutes} minute(s).`);
}

async function bump(key: string, max: number) {
  const admin = createAdminSupabase();
  // Atomic increment when 0007 is applied; races cannot under-count failures.
  const { error } = await admin.rpc("record_pin_failure", {
    p_key: key,
    p_max: max,
    p_lock_minutes: PIN_LOCK_MINUTES,
  });
  if (!error) return;

  // Fallback for projects that have not applied the hardening migration yet.
  const row = await read(key);
  const next = applyPinFailure(row, max);
  const { error: upsertError } = await admin.from("auth_pin_attempts").upsert({
    key,
    failures: next.failures,
    first_failed_at: next.first_failed_at,
    locked_until: next.locked_until,
    updated_at: new Date().toISOString(),
  });
  if (upsertError) throw upsertError;
}

async function clear(key: string) {
  const admin = createAdminSupabase();
  const { error } = await admin.from("auth_pin_attempts").delete().eq("key", key);
  if (error) throw error;
}

/** Checks both per-IP and global counters before any Argon2 work is done. */
export async function assertPinAllowed(ip: string) {
  await assertUnlocked(`ip:${ip}`);
  await assertUnlocked("global");
}

export async function recordPinFailure(ip: string) {
  await bump(`ip:${ip}`, PIN_IP_MAX);
  await bump("global", PIN_GLOBAL_MAX);
}

export async function clearPinAttempts(ip: string) {
  await clear(`ip:${ip}`);
  await clear("global");
}
