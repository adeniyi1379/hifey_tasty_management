import { describe, expect, it } from "vitest";
import {
  applyPinFailure,
  clientIp,
  lockRemainingMs,
  PIN_GLOBAL_MAX,
  PIN_IP_MAX,
  PIN_LOCK_MINUTES,
  type AttemptState,
} from "@/lib/pin-attempts";

const NOW = Date.parse("2026-12-05T10:00:00.000Z");
const LOCK_MS = PIN_LOCK_MINUTES * 60_000;

function failTimes(
  count: number,
  max: number,
  start: AttemptState | null = null,
  at = NOW,
): AttemptState {
  let state = start;
  for (let i = 0; i < count; i += 1) state = applyPinFailure(state, max, at);
  return state as AttemptState;
}

describe("PIN rate limiting", () => {
  it("locks the IP on the fifth failure and reports the remaining time", () => {
    const state = failTimes(PIN_IP_MAX, PIN_IP_MAX);
    expect(state.failures).toBe(PIN_IP_MAX);
    expect(lockRemainingMs(state, NOW)).toBe(LOCK_MS);
    expect(lockRemainingMs(state, NOW + LOCK_MS - 1)).toBe(1);
    expect(lockRemainingMs(state, NOW + LOCK_MS)).toBe(0);
  });

  it("does not lock before the threshold", () => {
    const state = failTimes(PIN_IP_MAX - 1, PIN_IP_MAX);
    expect(state.failures).toBe(PIN_IP_MAX - 1);
    expect(lockRemainingMs(state, NOW)).toBe(0);
    expect(state.locked_until).toBeNull();
  });

  it("uses a higher global threshold than the per-IP one", () => {
    const state = failTimes(PIN_GLOBAL_MAX, PIN_GLOBAL_MAX);
    expect(PIN_GLOBAL_MAX).toBeGreaterThan(PIN_IP_MAX);
    expect(state.failures).toBe(PIN_GLOBAL_MAX);
    expect(lockRemainingMs(state, NOW)).toBe(LOCK_MS);
  });

  it("starts a fresh window once the lock has expired", () => {
    const locked = failTimes(PIN_IP_MAX, PIN_IP_MAX);
    const after = applyPinFailure(locked, PIN_IP_MAX, NOW + LOCK_MS + 1);
    expect(after.failures).toBe(1);
    expect(after.locked_until).toBeNull();
    expect(lockRemainingMs(after, NOW + LOCK_MS + 1)).toBe(0);
  });

  it("never reports remaining time for a missing or malformed lock", () => {
    expect(lockRemainingMs(null, NOW)).toBe(0);
    expect(lockRemainingMs({ locked_until: null }, NOW)).toBe(0);
    expect(lockRemainingMs({ locked_until: "not-a-date" }, NOW)).toBe(0);
  });

  it("reads the first forwarded IP and falls back safely", () => {
    const forwarded = new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" });
    expect(clientIp(forwarded)).toBe("203.0.113.7");
    const real = new Headers({ "x-real-ip": "198.51.100.9" });
    expect(clientIp(real)).toBe("198.51.100.9");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
