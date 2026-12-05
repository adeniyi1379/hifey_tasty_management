import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { ROLES } from "@/lib/roles";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseOrThrow } from "@/lib/validation";

const patchSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(120, "Name is too long").optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { user, role } = await requireRole("owner");
    const body = parseOrThrow(patchSchema, await request.json());
    const { id } = await params;
    const admin = createAdminSupabase();
    const { data, error } = await admin.rpc("update_app_user", {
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
