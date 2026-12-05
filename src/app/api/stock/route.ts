import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { businessTimezone } from "@/lib/env";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { stockStatus, type StockStatus } from "@/lib/status";

/**
 * One stock snapshot for every screen that needs balances: the overview, low
 * alerts, release/approval projections and the stock-status report. Rows carry
 * both the balance and its last movement so callers need no second read.
 */
export async function GET() {
  try {
    // Kitchen staff get the read-only stock view, so they must load it too.
    await requireRole("owner", "manager", "storekeeper", "auditor", "kitchen_staff");
    const admin = createAdminSupabase();
    const [itemsResult, balancesResult] = await Promise.all([
      admin.from("raw_items").select("*").order("name"),
      admin.from("raw_stock_balances").select("item_id, quantity_on_hand, last_movement_at"),
    ]);
    if (itemsResult.error) throw itemsResult.error;
    if (balancesResult.error) throw balancesResult.error;

    const balances = new Map((balancesResult.data ?? []).map((row) => [row.item_id, row]));
    const items = (itemsResult.data ?? []).map((item) => {
      const balance = balances.get(item.id);
      const quantity = Number(balance?.quantity_on_hand ?? 0);
      const reorderLevel = Number(item.reorder_level);
      return {
        ...item,
        quantity_on_hand: quantity,
        reorder_level: reorderLevel,
        status: stockStatus(quantity, reorderLevel),
        last_movement_at: balance?.last_movement_at ?? null,
      };
    });

    const counts: Record<StockStatus, number> = { healthy: 0, low: 0, out: 0 };
    for (const item of items) counts[item.status as StockStatus] += 1;

    return ok({
      generated_at: new Date().toISOString(),
      timezone: businessTimezone(),
      counts: { ...counts, total: items.length },
      items,
      low: items.filter((item) => item.status !== "healthy"),
    });
  } catch (error) {
    return apiFailure(error);
  }
}
