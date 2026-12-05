import type { NextRequest } from "next/server";
import { ApiError, apiFailure, ok } from "@/lib/api";
import { createAdminSupabase } from "@/lib/supabase/admin";

function bounded(value: string | null, fallback: number, min: number, max: number): number {
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.trunc(parsed), min), max);
}

/**
 * Daily Vercel Cron target. Deletes stale PIN attempts and audit rows and
 * archives old ledger movements. Vercel sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
      throw new ApiError(401, "Unauthorized");
    }

    const params = request.nextUrl.searchParams;
    const admin = createAdminSupabase();
    const { data, error } = await admin.rpc("run_retention", {
      p_pin_days: bounded(params.get("pin_days"), 2, 1, 365),
      p_audit_days: bounded(params.get("audit_days"), 365, 30, 3650),
      p_ledger_days: bounded(params.get("ledger_days"), 730, 365, 3650),
    });
    if (error) throw error;

    return ok({ ...(data ?? {}), ran_at: new Date().toISOString() });
  } catch (error) {
    return apiFailure(error);
  }
}
