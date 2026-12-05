import type { NextRequest } from "next/server";
import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { itemSchema, parseOrThrow } from "@/lib/validation";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const { id } = await params;
    const admin = createAdminSupabase();
    const { data, error } = await admin.from("raw_items").select("*").eq("id", id).single();
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, role } = await requireRole("owner", "manager");
    const body = parseOrThrow(itemSchema.partial(), await request.json());
    const { id } = await params;
    const admin = createAdminSupabase();
    const { data, error } = await admin.rpc("save_raw_item", {
      p_id: id,
      p_patch: body,
      p_actor_id: user.id,
      p_actor_role: role,
    });
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}
