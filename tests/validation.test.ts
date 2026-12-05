import { describe, expect, it } from "vitest";
import {
  authorizeSchema,
  itemSchema,
  MAX_LINES,
  receiveSchema,
  rejectSchema,
  releaseSchema,
} from "@/lib/validation";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

function lines(count: number) {
  return Array.from({ length: count }, () => ({
    item_id: ITEM_ID,
    quantity: 1,
  }));
}

describe("request bounds", () => {
  it("accepts the WAT offset timestamp the receive form sends", () => {
    const parsed = receiveSchema.safeParse({
      received_at: "2026-12-05T00:00:00+01:00",
      lines: lines(1),
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a receipt with more than the maximum number of lines", () => {
    const parsed = receiveSchema.safeParse({
      received_at: "2026-12-05T00:00:00+01:00",
      lines: lines(MAX_LINES + 1),
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects a release with too many lines", () => {
    const parsed = releaseSchema.safeParse({
      collected_by: "Kitchen",
      reason: "Service",
      lines: lines(MAX_LINES + 1),
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects oversized strings", () => {
    const longName = "x".repeat(121);
    expect(itemSchema.safeParse({ name: longName, unit: "bag", reorder_level: 0 }).success).toBe(
      false,
    );
    expect(
      releaseSchema.safeParse({
        collected_by: "Kitchen",
        reason: "x".repeat(501),
        lines: lines(1),
      }).success,
    ).toBe(false);
  });

  it("accepts a null category from the inventory form", () => {
    const parsed = itemSchema.safeParse({
      name: "Rice",
      category: null,
      unit: "bag",
      reorder_level: 0,
      supplier_id: null,
    });
    expect(parsed.success).toBe(true);
  });

  it("bounds the PIN and rejection reason on authorize/reject requests", () => {
    expect(authorizeSchema.safeParse({ pin: "1234" }).success).toBe(true);
    expect(authorizeSchema.safeParse({ pin: "1".repeat(13) }).success).toBe(false);
    expect(authorizeSchema.safeParse({}).success).toBe(false);
    expect(rejectSchema.safeParse({ pin: "1234", reason: "x".repeat(501) }).success).toBe(
      false,
    );
    expect(rejectSchema.safeParse({ pin: "1234" }).success).toBe(true);
  });
});
