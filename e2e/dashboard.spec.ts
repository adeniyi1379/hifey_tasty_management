import { expect, test } from "@playwright/test";

test("login uses POS PIN only", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in with PIN" })).toBeVisible();
  await expect(page.getByLabel("POS PIN")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await expect(page.getByLabel("Password")).toHaveCount(0);
});

test("sales dashboard loads with KPI cards", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Sales Dashboard" })).toBeVisible();
  await expect(page.getByText("Today's sales")).toBeVisible();
});

test("navigation exposes all raw inventory screens", async ({ page }) => {
  await page.goto("/dashboard");
  for (const label of [
    "Stock Overview",
    "Receive Stock",
    "Release Stock",
    "Approvals",
    "Adjustments",
    "Stock Ledger",
    "Reports & Alerts",
  ]) {
    await expect(page.getByRole("link", { name: label })).toBeVisible();
  }
  // The build tracker is no longer advertised in navigation, but /progress stays reachable.
  await expect(page.getByRole("navigation").getByRole("link", { name: "Build Progress" })).toHaveCount(0);
});

test("build progress page shows phase tracker", async ({ page }) => {
  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "Build Progress" })).toBeVisible();
  await expect(page.getByText("Phase 5 — Releases & approvals")).toBeVisible();
});

test("receive stock screen exposes working form and history", async ({ page }) => {
  await page.goto("/inventory/receive");
  await expect(page.getByRole("heading", { name: "Receive Stock" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save Receipt" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add line" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Receipt History" })).toBeVisible();
});

test("release screen shows multi-line projections", async ({ page }) => {
  await page.goto("/inventory/release");
  await expect(page.getByRole("heading", { name: "Release Stock" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit for Manager Approval" })).toBeVisible();
  await expect(page.getByText("Available", { exact: true })).toBeVisible();
  await expect(page.getByText("Projected", { exact: true })).toBeVisible();
});

test("approvals screen has release and adjustment tabs", async ({ page }) => {
  await page.goto("/inventory/approvals");
  await expect(page.getByRole("heading", { name: "Pending Approvals" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Releases/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Adjustments/ })).toBeVisible();
});

test("adjustments and ledger screens render", async ({ page }) => {
  await page.goto("/inventory/adjustments");
  await expect(page.getByRole("heading", { name: "Stock Adjustment" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Request Adjustment" })).toBeVisible();
  await page.goto("/inventory/ledger");
  await expect(page.getByRole("heading", { name: "Stock Ledger" })).toBeVisible();
});

test("reports screen exposes all Phase 6 tabs", async ({ page }) => {
  await page.goto("/inventory/reports");
  await expect(page.getByRole("heading", { name: "Reports & Alerts" })).toBeVisible();
  for (const tab of ["Stock status", "Alerts", "Releases", "Reconciliation", "Audit log"]) {
    await expect(page.getByRole("button", { name: tab })).toBeVisible();
  }
  await page.getByRole("button", { name: "Reconciliation" }).click();
  await expect(page.getByText(/items checked/)).toBeVisible();
});
