import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";

type ReleaseLine = {
  id: string;
  item_id: string;
  quantity: number | string;
  [key: string]: unknown;
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const { id } = await params;
    const admin = createAdminSupabase();
    const { data, error } = await admin
      .from("raw_releases")
      .select("*, lines:raw_release_lines(*)")
      .eq("id", id)
      .single();
    if (error) throw error;

    const releaseLines = (data.lines ?? []) as ReleaseLine[];
    const itemIds = releaseLines.map((line) => line.item_id);
    const { data: balances, error: balanceError } = itemIds.length
      ? await admin.from("raw_stock_balances").select("item_id, quantity_on_hand").in("item_id", itemIds)
      : { data: [], error: null };
    if (balanceError) throw balanceError;

    const balanceMap = new Map(
      (balances ?? []).map((balance) => [balance.item_id, Number(balance.quantity_on_hand)]),
    );
    const needed = new Map<string, number>();
    for (const line of releaseLines) {
      needed.set(line.item_id, (needed.get(line.item_id) ?? 0) + Number(line.quantity));
    }

    const lines = releaseLines.map((line) => {
      const available = balanceMap.get(line.item_id) ?? 0;
      return {
        ...line,
        available_now: available,
        projected_now: available - (needed.get(line.item_id) ?? 0),
        sufficient_now: available >= (needed.get(line.item_id) ?? 0),
      };
    });

    return ok({
      ...data,
      lines,
      projected_status: lines.every((line) => line.sufficient_now) ? "sufficient" : "insufficient",
    });
  } catch (error) {
    return apiFailure(error);
  }
}
