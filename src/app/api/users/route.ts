import { ApiError, apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function GET() {
  try {
    await requireRole("owner", "manager");
    const admin = createAdminSupabase();
    const { data, error } = await admin
      .from("app_users")
      .select("id, pos_user_id, full_name, role, active, created_at")
      .order("full_name");
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}

/** Email invitations are gone: a POS user is provisioned on first PIN login. */
export async function POST() {
  return apiFailure(
    new ApiError(410, "Users are provisioned automatically when they sign in with their POS PIN"),
  );
}
