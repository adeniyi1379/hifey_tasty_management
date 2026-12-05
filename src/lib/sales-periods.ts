export type SalesPeriod = "today" | "week" | "month" | "all";

export const SALES_PERIODS: { key: SalesPeriod; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "all", label: "All time" },
];

export function isSalesPeriod(value: unknown): value is SalesPeriod {
  return value === "today" || value === "week" || value === "month" || value === "all";
}
