import type { NextRequest } from "next/server";
import { ApiError, apiFailure, ok, pageWindow } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { watRange } from "@/lib/reports";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  try {
    await requireRole("owner", "auditor");
    const params = request.nextUrl.searchParams;
    const action = params.get("action");
    const entityType = params.get("entity_type");
    const from = params.get("from");
    const to = params.get("to");
    const { limit, offset } = pageWindow(params);
    if ((from && !to) || (!from && to)) {
      throw new ApiError(400, "from and to must be supplied together");
    }
    const range = from && to ? watRange(from, to) : null;

    const admin = createAdminSupabase();
    let query = admin
      .from("app_audit_log")
      .select("*")
      .order("created_at", { ascending: false });
    if (action) query = query.eq("action", action);
    if (entityType) query = query.eq("entity_type", entityType);
    if (range) query = query.gte("created_at", range.start).lt("created_at", range.end);
    const { data, error } = await query.range(offset, offset + limit - 1);
    if (error) throw error;

    return ok({
      generated_at: new Date().toISOString(),
      timezone: "Africa/Lagos",
      filters: { action, entity_type: entityType, from, to, limit, offset },
      rows: data ?? [],
    });
  } catch (error) {
    return apiFailure(error);
  }
}
