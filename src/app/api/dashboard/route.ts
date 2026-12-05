import type { NextRequest } from "next/server";
import { apiFailure, ok } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { loadDashboard } from "@/lib/dashboard";
import { isSalesPeriod } from "@/lib/sales-periods";

/**
 * Single dashboard read: auth + one consolidated payload. Aggregation happens
 * in Postgres (dashboard_summary) and is cached for the client refresh window.
 */
export async function GET(request: NextRequest) {
  try {
    // Sales figures are owner-only, enforced here as well as in the page guard.
    const { role } = await requireRole("owner");
    const requested = request.nextUrl.searchParams.get("period");
    const period = isSalesPeriod(requested) ? requested : "today";

    const payload = await loadDashboard(period, role);
    return ok(payload);
  } catch (error) {
    return apiFailure(error);
  }
}
