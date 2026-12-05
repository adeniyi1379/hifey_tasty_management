import { describe, expect, it } from "vitest";
import { stockStatus } from "@/lib/status";

describe("stockStatus (v1.2 §8.5 + v1.3 D8)", () => {
  it("marks healthy above reorder level", () => {
    expect(stockStatus(48, 10)).toBe("healthy");
  });

  it("marks low at or below reorder level", () => {
    expect(stockStatus(10, 10)).toBe("low");
    expect(stockStatus(8, 10)).toBe("low");
  });

  it("marks out at zero and overrides low when reorder level is zero", () => {
    expect(stockStatus(0, 10)).toBe("out");
    expect(stockStatus(0, 0)).toBe("out");
  });
});
