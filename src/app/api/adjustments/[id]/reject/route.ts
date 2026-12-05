import type { NextRequest } from "next/server";
import { apiFailure, ok } from "@/lib/api";
import { requireAuthorizer } from "@/lib/auth";
import { verifyAuthorizerPin } from "@/lib/pin-auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseOrThrow, rejectSchema } from "@/lib/validation";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireAuthorizer();
    const { id } = await params;
    const body = parseOrThrow(rejectSchema, await request.json().catch(() => ({})));
    const { posUser, role } = await verifyAuthorizerPin({ id: user.id }, body.pin);
    const admin = createAdminSupabase();
    const { error } = await admin.rpc("reject_adjustment", {
      p_adjustment_id: id,
      p_manager: posUser.name,
      p_reason: body.reason || "Rejected by manager",
      p_actor_id: user.id,
      p_actor_role: role,
    });
    if (error) throw error;
    return ok({ status: "rejected" });
  } catch (error) {
    return apiFailure(error);
  }
}
