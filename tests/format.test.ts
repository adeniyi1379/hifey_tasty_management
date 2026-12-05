import { describe, expect, it } from "vitest";
import { freshnessOf, localDayKey } from "@/lib/format";

describe("freshness (v1.2 §6.3)", () => {
  const now = new Date("2026-12-01T12:00:00Z");

  it("reports live within 2 minutes", () => {
    expect(freshnessOf("2026-12-01T11:59:00Z", now)).toBe("live");
  });

  it("reports delayed from 2 to 15 minutes", () => {
    expect(freshnessOf("2026-12-01T11:50:00Z", now)).toBe("delayed");
  });

  it("reports stale beyond 15 minutes and when missing", () => {
    expect(freshnessOf("2026-12-01T11:40:00Z", now)).toBe("stale");
    expect(freshnessOf(null, now)).toBe("stale");
  });
});

describe("Africa/Lagos day boundary (v1.3 D3)", () => {
  it("uses WAT, not UTC, for today", () => {
    // 23:30 UTC is 00:30 the next day in WAT.
    expect(localDayKey(new Date("2026-12-01T23:30:00Z"))).toBe("2026-12-02");
  });
});
