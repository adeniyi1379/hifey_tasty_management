import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function GET() {
  try {
    await requireRole("owner", "auditor");
    const admin = createAdminSupabase();
    const { data, error } = await admin.rpc("reconcile_stock");
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}
