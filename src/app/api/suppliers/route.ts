import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseOrThrow } from "@/lib/validation";

const supplierSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Name is too long"),
  phone: z.string().trim().max(40, "Phone is too long").optional(),
  email: z.email("Enter a valid email").max(200, "Email is too long").optional().or(z.literal("")),
  address: z.string().trim().max(300, "Address is too long").optional(),
});

export async function GET() {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const admin = createAdminSupabase();
    const { data, error } = await admin.from("raw_suppliers").select("*").order("name");
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, role } = await requireRole("owner", "manager");
    const body = parseOrThrow(supplierSchema, await request.json());
    const admin = createAdminSupabase();
    // Row write and audit entry commit together inside the function.
    const { data, error } = await admin.rpc("save_raw_supplier", {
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
