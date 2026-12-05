import type { NextRequest } from "next/server";
import { apiFailure, ok, pageWindow } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const admin = createAdminSupabase();
    const params = request.nextUrl.searchParams;
    const itemId = params.get("item_id");
    const { limit, offset } = pageWindow(params, { defaultLimit: 100, maxLimit: 500 });
    let query = admin
      .from("raw_stock_ledger")
      .select("*")
      .order("occurred_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (itemId) query = query.eq("item_id", itemId);
    const { data, error } = await query;
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}
