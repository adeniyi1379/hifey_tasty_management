import type { NextRequest } from "next/server";
import { apiFailure, ok, pageWindow } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { parseOrThrow, receiveSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    await requireRole("owner", "manager", "storekeeper", "auditor");
    const { limit, offset } = pageWindow(request.nextUrl.searchParams);
    const admin = createAdminSupabase();
    const { data, error } = await admin
      .from("raw_receipts")
      .select("*, lines:raw_receipt_lines(*)")
      .order("received_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (error) throw error;
    return ok(data);
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { user, role, appUser } = await requireRole("owner", "manager", "storekeeper");
    const body = parseOrThrow(receiveSchema, await request.json());
    const admin = createAdminSupabase();
    const { data, error } = await admin.rpc("receive_stock", {
      p_items: body.lines,
      p_supplier_id: body.supplier_id ?? null,
      // The receiver is the signed-in user, never a client-supplied name.
      p_received_by: appUser.full_name,
      p_received_at: body.received_at,
      p_notes: body.notes ?? null,
      p_actor_id: user.id,
      p_actor_role: role,
    });
    if (error) throw error;
    return ok({ reference_no: data }, 201);
  } catch (error) {
    return apiFailure(error);
  }
}
