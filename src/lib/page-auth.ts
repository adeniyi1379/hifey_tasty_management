import { redirect } from "next/navigation";
import { authorizerAllowed, requireAnyRole } from "./auth";
import { canAccessPath, defaultRouteForRole } from "./navigation";

/**
 * Server Component page guard. The sidebar uses the same rules, so a hidden
 * link cannot be reached by typing its URL directly.
 */
export async function requirePageAccess(pathname: string) {
  const identity = await requireAnyRole().catch(() => redirect("/login"));

  if (!canAccessPath(identity.role, pathname)) {
    redirect(defaultRouteForRole(identity.role));
  }

  if (pathname.startsWith("/inventory/approvals") && !(await authorizerAllowed(identity.role))) {
    redirect(defaultRouteForRole(identity.role));
  }

  return identity;
}
