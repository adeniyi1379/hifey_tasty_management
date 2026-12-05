import { describe, expect, it } from "vitest";
import { reconciliationResult, statusCounts, totalsByItem, watRange } from "@/lib/reports";

describe("release report helpers", () => {
  it("aggregates duplicate item lines", () => {
    const totals = totalsByItem([
      { item_id: "a", quantity: 2, unit: "bag" },
      { item_id: "a", quantity: 3, unit: "bag" },
      { item_id: "b", quantity: 1, unit: "kg" },
    ]);
    expect(totals.find((row) => row.item_id === "a")?.quantity).toBe(5);
    expect(totals.find((row) => row.item_id === "b")?.quantity).toBe(1);
  });

  it("counts each status bucket", () => {
    expect(
      statusCounts([
        { status: "pending" },
        { status: "pending" },
        { status: "authorized" },
        { status: "rejected" },
      ]),
    ).toEqual({ pending: 2, authorized: 1, rejected: 1, cancelled: 0 });
  });
});

describe("reconciliation (Phase 6 gate)", () => {
  it("passes only when every difference is zero", () => {
    const rows = [
      { item_id: "a", item_name: "Rice", ledger_balance: 50, recorded_balance: 50, difference: 0 },
      { item_id: "b", item_name: "Oil", ledger_balance: 3, recorded_balance: 3, difference: 0 },
    ];
    expect(reconciliationResult(rows)).toEqual({ passed: true, checked: 2, failures: [] });
    rows[1].difference = -1;
    expect(reconciliationResult(rows).passed).toBe(false);
    expect(reconciliationResult(rows).failures[0].item_name).toBe("Oil");
  });
});

describe("WAT report date range", () => {
  it("converts an inclusive WAT day range to UTC instants", () => {
    expect(watRange("2026-12-01", "2026-12-01")).toEqual({
      start: "2026-11-30T23:00:00.000Z",
      end: "2026-12-01T23:00:00.000Z",
    });
  });

  it("rejects invalid ranges", () => {
    expect(() => watRange("2026-12-02", "2026-12-01")).toThrow("from must not be after to");
  });
});
