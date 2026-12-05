import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseOrThrow } from "@/lib/validation";

const patchSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Name is too long").optional(),
  phone: z.string().trim().max(40, "Phone is too long").optional(),
  email: z.email("Enter a valid email").max(200, "Email is too long").optional().or(z.literal("")),
  address: z.string().trim().max(300, "Address is too long").optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, role } = await requireRole("owner", "manager");
    const body = parseOrThrow(patchSchema, await request.json());
    const { id } = await params;
    const admin = createAdminSupabase();
    const { data, error } = await admin.rpc("save_raw_supplier", {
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
