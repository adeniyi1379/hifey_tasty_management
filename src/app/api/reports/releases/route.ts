import type { NextRequest } from "next/server";
import { ApiError, apiFailure, ok, pageWindow } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { statusCounts, totalsByItem, watRange, type ReportLine } from "@/lib/reports";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const params = request.nextUrl.searchParams;
    const status = params.get("status");
    const from = params.get("from");
    const to = params.get("to");
    const { limit, offset } = pageWindow(params, { defaultLimit: 200, maxLimit: 500 });
    if ((from && !to) || (!from && to)) throw new ApiError(400, "from and to must be supplied together");

    const range = from && to ? watRange(from, to) : null;
    const admin = createAdminSupabase();
    let query = admin
      .from("raw_releases")
      .select("*, lines:raw_release_lines(*)")
      .order("requested_at", { ascending: false });
    if (status) query = query.eq("status", status);
    if (range) query = query.gte("requested_at", range.start).lt("requested_at", range.end);
    const { data, error } = await query.range(offset, offset + limit - 1);
    if (error) throw error;

    const itemsResult = await admin.from("raw_items").select("id, name, unit");
    if (itemsResult.error) throw itemsResult.error;
    const itemNames = new Map((itemsResult.data ?? []).map((item) => [item.id, item]));

    const releases = (data ?? []) as Array<Record<string, unknown> & { lines?: ReportLine[] }>;
    const allLines = releases.flatMap((release) => release.lines ?? []);
    const totals = totalsByItem(allLines).map((total) => ({
      ...total,
      item_name: itemNames.get(total.item_id)?.name ?? total.item_id,
    }));

    return ok({
      generated_at: new Date().toISOString(),
      timezone: "Africa/Lagos",
      filters: { status, from, to, limit, offset },
      counts: statusCounts(releases as Array<{ status: string }>),
      totals_by_item: totals,
      releases,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
