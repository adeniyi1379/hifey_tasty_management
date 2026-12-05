import { afterEach, describe, expect, it } from "vitest";
import { koboToNaira, POS } from "@/lib/pos-mapping";
import { posDayRange, posPeriodRange, posTextToIso } from "@/lib/pos-time";
import { isSalesPeriod } from "@/lib/sales-periods";

afterEach(() => {
  delete process.env.POS_TIMESTAMP_TIMEZONE;
});

describe("real POS field mapping", () => {
  it("uses the supplied table and column names", () => {
    expect(POS.orders.table).toBe("orders");
    expect(POS.orders.status).toBe("status");
    expect(POS.orders.paidStatus).toBe("paid");
    expect(POS.orders.totalKobo).toBe("total_kobo");
    expect(POS.orderLines.componentFlag).toBe("is_component");
    expect(POS.users.table).toBe("users");
  });

  it("converts kobo to naira", () => {
    expect(koboToNaira(12_345)).toBe(123.45);
    expect(koboToNaira("750")).toBe(7.5);
    expect(koboToNaira(null)).toBe(0);
  });
});

describe("POS TEXT timestamps", () => {
  it("reads WAT wall-clock text as an instant", () => {
    expect(posTextToIso("2026-12-01 23:30:00")).toBe("2026-12-01T22:30:00.000Z");
  });

  it("honours UTC mode", () => {
    process.env.POS_TIMESTAMP_TIMEZONE = "UTC";
    expect(posTextToIso("2026-12-01 12:00:00")).toBe("2026-12-01T12:00:00.000Z");
  });

  it("keeps an explicit offset", () => {
    expect(posTextToIso("2026-12-01T12:00:00+01:00")).toBe("2026-12-01T11:00:00.000Z");
  });

  it("returns null for missing or invalid values", () => {
    expect(posTextToIso(null)).toBeNull();
    expect(posTextToIso("not-a-date")).toBeNull();
  });

  it("builds WAT day bounds for SQL TEXT comparison", () => {
    const range = posDayRange(new Date("2026-12-01T23:30:00Z"));
    expect(range).toEqual({
      day: "2026-12-02",
      startText: "2026-12-02 00:00:00",
      endText: "2026-12-03 00:00:00",
    });
  });
});

describe("sales period filters", () => {
  // 2026-12-02T23:30Z is 2026-12-03 00:30 WAT — a Wednesday.
  const now = new Date("2026-12-02T23:30:00Z");

  it("validates only the four supported periods", () => {
    expect(["today", "week", "month", "all"].every(isSalesPeriod)).toBe(true);
    expect(isSalesPeriod("yesterday")).toBe(false);
    expect(isSalesPeriod(null)).toBe(false);
  });

  it("filters today from midnight WAT through tomorrow", () => {
    expect(posPeriodRange("today", now)).toMatchObject({
      day: "2026-12-03",
      rangeLabel: "3 Dec 2026",
      startText: "2026-12-03 00:00:00",
      endText: "2026-12-04 00:00:00",
    });
  });

  it("starts the week on Monday", () => {
    expect(posPeriodRange("week", now)).toMatchObject({
      startText: "2026-11-30 00:00:00",
      endText: "2026-12-04 00:00:00",
      rangeLabel: "30 Nov 2026 – 3 Dec 2026",
    });
  });

  it("starts the month on the 1st", () => {
    expect(posPeriodRange("month", now)).toMatchObject({
      startText: "2026-12-01 00:00:00",
      endText: "2026-12-04 00:00:00",
    });
  });

  it("leaves all time unbounded", () => {
    expect(posPeriodRange("all", now)).toMatchObject({
      startText: null,
      endText: null,
      rangeLabel: "All paid orders",
    });
  });
});
