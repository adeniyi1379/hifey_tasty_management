import type { NextRequest } from "next/server";
import { apiFailure, ok, pageWindow } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseOrThrow, releaseSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const params = request.nextUrl.searchParams;
    const status = params.get("status");
    const { limit, offset } = pageWindow(params);
    const admin = createAdminSupabase();
    let query = admin
      .from("raw_releases")
      .select("*, lines:raw_release_lines(*)")
      .order("requested_at", { ascending: false });
    if (status) query = query.eq("status", status);
    const { data, error } = await query.range(offset, offset + limit - 1);
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, role, appUser } = await requireRole("owner", "manager", "storekeeper");
    const body = parseOrThrow(releaseSchema, await request.json());
    const admin = createAdminSupabase();
    const { data, error } = await admin.rpc("create_release", {
      p_lines: body.lines,
      // Requester/issuer is the signed-in user; only the collector is external.
      p_requested_by: appUser.full_name,
      p_issued_by: appUser.full_name,
      p_collected_by: body.collected_by,
      p_reason: body.reason,
      p_actor_id: user.id,
      p_actor_role: role,
    });
    if (error) throw error;
    return ok({ reference_no: data, status: "pending" }, 201);
  } catch (error) {
    return apiFailure(error);
  }
}
