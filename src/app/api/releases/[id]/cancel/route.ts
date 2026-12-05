import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, role, appUser } = await requireRole("owner", "manager", "storekeeper");
    const { id } = await params;
    const admin = createAdminSupabase();
    const { error } = await admin.rpc("cancel_release", {
      p_release_id: id,
      p_actor: appUser.full_name,
      p_actor_id: user.id,
      p_actor_role: role,
    });
    if (error) throw error;
    return ok({ status: "cancelled" });
  } catch (error) {
    return apiFailure(error);
  }
}
