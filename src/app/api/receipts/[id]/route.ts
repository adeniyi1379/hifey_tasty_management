import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const { id } = await params;
    const admin = createAdminSupabase();
    const { data, error } = await admin
      .from("raw_receipts")
      .select("*, lines:raw_receipt_lines(*), supplier:raw_suppliers(name)")
      .eq("id", id)
      .single();
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}
