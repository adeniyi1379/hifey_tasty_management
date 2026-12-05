import type { NextRequest } from "next/server";
import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { itemSchema, parseOrThrow } from "@/lib/validation";

export async function GET() {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const admin = createAdminSupabase();
    const { data, error } = await admin
      .from("raw_items")
      .select("*, supplier:raw_suppliers(name)")
      .order("name");
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, role } = await requireRole("owner", "manager");
    const body = parseOrThrow(itemSchema, await request.json());
    const admin = createAdminSupabase();
    // Row write and audit entry commit together inside the function.
    const { data, error } = await admin.rpc("save_raw_item", {
      p_id: null,
      p_patch: body,
      p_actor_id: user.id,
      p_actor_role: role,
    });
    if (error) throw error;
    return ok(data, 201);
  } catch (error) {
    return apiFailure(error);
  }
}
