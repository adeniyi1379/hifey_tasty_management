import { describe, expect, it } from "vitest";
import { canAccessPath, defaultRouteForRole, ruleForPath } from "@/lib/navigation";

describe("role-aware page access", () => {
  it("uses the most specific inventory rule", () => {
    expect(ruleForPath("/inventory/receive")?.path).toBe("/inventory/receive");
    expect(canAccessPath("storekeeper", "/inventory/receive")).toBe(true);
    expect(canAccessPath("auditor", "/inventory/receive")).toBe(false);
  });

  it("lets owners use admin, the dashboard and inventory writes", () => {
    expect(canAccessPath("owner", "/admin")).toBe(true);
    expect(canAccessPath("owner", "/dashboard")).toBe(true);
    expect(canAccessPath("owner", "/inventory/release")).toBe(true);
  });

  it("keeps the sales dashboard owner-only", () => {
    expect(canAccessPath("manager", "/dashboard")).toBe(false);
    expect(canAccessPath("storekeeper", "/dashboard")).toBe(false);
    expect(canAccessPath("auditor", "/dashboard")).toBe(false);
    expect(canAccessPath("kitchen_staff", "/dashboard")).toBe(false);
  });

  it("lets managers approve but not open admin or the dashboard", () => {
    expect(canAccessPath("manager", "/inventory/approvals")).toBe(true);
    expect(canAccessPath("manager", "/admin")).toBe(false);
    expect(canAccessPath("manager", "/dashboard")).toBe(false);
  });

  it("gives storekeepers stock work without approvals or admin", () => {
    expect(canAccessPath("storekeeper", "/inventory/receive")).toBe(true);
    expect(canAccessPath("storekeeper", "/inventory/release")).toBe(true);
    expect(canAccessPath("storekeeper", "/inventory/approvals")).toBe(false);
    expect(canAccessPath("storekeeper", "/admin")).toBe(false);
  });

  it("keeps auditors read-only", () => {
    expect(canAccessPath("auditor", "/inventory/ledger")).toBe(true);
    expect(canAccessPath("auditor", "/inventory/reports")).toBe(true);
    expect(canAccessPath("auditor", "/inventory/adjustments")).toBe(true);
    expect(canAccessPath("auditor", "/inventory/release")).toBe(false);
    expect(canAccessPath("auditor", "/inventory/approvals")).toBe(false);
  });

  it("limits kitchen staff to stock visibility", () => {
    expect(canAccessPath("kitchen_staff", "/inventory")).toBe(true);
    expect(canAccessPath("kitchen_staff", "/dashboard")).toBe(false);
    expect(canAccessPath("kitchen_staff", "/inventory/ledger")).toBe(false);
  });

  it("chooses a landing page each role can open", () => {
    expect(defaultRouteForRole("owner")).toBe("/dashboard");
    expect(defaultRouteForRole("manager")).toBe("/inventory");
    expect(defaultRouteForRole("storekeeper")).toBe("/inventory");
    expect(defaultRouteForRole("auditor")).toBe("/inventory");
    expect(defaultRouteForRole("kitchen_staff")).toBe("/inventory");
  });
});
