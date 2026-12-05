export type StockStatus = "healthy" | "low" | "out";

/** v1.3 D8: Out overrides Low, even when reorder level is zero. */
export function stockStatus(balance: number, reorderLevel: number): StockStatus {
  if (balance <= 0) return "out";
  if (balance <= reorderLevel) return "low";
  return "healthy";
}

export const statusMeta: Record<
  StockStatus,
  { label: string; badge: string; dot: string }
> = {
  healthy: {
    label: "Healthy",
    badge: "bg-palm-50 text-palm-800 ring-1 ring-inset ring-palm-200",
    dot: "bg-palm-500",
  },
  low: {
    label: "Low",
    badge: "bg-gold-50 text-gold-800 ring-1 ring-inset ring-gold-200",
    dot: "bg-gold-400",
  },
  out: {
    label: "Out",
    badge: "bg-red-50 text-red-800 ring-1 ring-inset ring-red-200",
    dot: "bg-red-500",
  },
};
