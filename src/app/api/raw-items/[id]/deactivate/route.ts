import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, role } = await requireRole("owner", "manager");
    const { id } = await params;
    const admin = createAdminSupabase();
    const { error } = await admin.rpc("deactivate_raw_item", {
      p_id: id,
      p_actor_id: user.id,
      p_actor_role: role,
    });
    if (error) throw error;
    return ok({ active: false });
  } catch (error) {
    return apiFailure(error);
  }
}
