import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, apiFailure, ok } from "@/lib/api";
import { assertPinAllowed, clearPinAttempts, clientIp, recordPinFailure } from "@/lib/pin-attempts";
import { canAccessPath, defaultRouteForRole } from "@/lib/navigation";
import { auditPinEvent, provisionWebIdentity, resolvePosUserByPin, startSupabaseSession } from "@/lib/pin-auth";
import type { Role } from "@/lib/roles";
import { parseOrThrow } from "@/lib/validation";

const loginSchema = z.object({
  pin: z.string().min(1, "PIN is required").max(12, "PIN is too long"),
  next: z.string().max(500, "Path is too long").optional(),
});

/** Only same-origin paths the role can actually open; otherwise its landing page. */
function safeNext(value: unknown, role: Role): string {
  const fallback = defaultRouteForRole(role);
  if (typeof value !== "string") return fallback;
  // Reject protocol-relative and backslash tricks.
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  try {
    const url = new URL(value, "https://app.invalid");
    if (url.origin !== "https://app.invalid") return fallback;
    if (!canAccessPath(role, url.pathname)) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export async function POST(request: NextRequest) {
  const ip = clientIp(request.headers);
  try {
    await assertPinAllowed(ip);
    const body = parseOrThrow(loginSchema, await request.json().catch(() => ({})));
    const posUser = await resolvePosUserByPin(body.pin);
    const identity = await provisionWebIdentity(posUser);
    await startSupabaseSession(identity.email, identity.password);
    await clearPinAttempts(ip).catch(() => undefined);
    await auditPinEvent({
      action: "pos_login_success",
      actorUserId: identity.authUserId,
      actorRole: identity.role,
      posUserId: posUser.id,
      details: { name: posUser.name },
    }).catch(() => undefined);
    return ok({
      role: identity.role,
      name: posUser.name,
      next: safeNext(body.next, identity.role),
    });
  } catch (error) {
    // Only a wrong PIN counts toward lockout; malformed/duplicate requests do not.
    if (error instanceof ApiError && error.status === 401) {
      await recordPinFailure(ip).catch(() => undefined);
      await auditPinEvent({
        action: "pos_login_failed",
        details: { reason: error.message },
      }).catch(() => undefined);
    }
    return apiFailure(error);
  }
}
