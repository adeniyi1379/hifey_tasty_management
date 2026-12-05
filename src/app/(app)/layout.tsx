import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { IdentityProvider } from "@/components/identity-provider";
import { authorizerAllowed, requireAnyRole } from "@/lib/auth";
import { permissionsByRole } from "@/lib/permissions";

// Every page in this group depends on the session cookie, so it can never be
// prerendered. This also keeps Next 16 from attempting a static render.
export const dynamic = "force-dynamic";

/**
 * Authenticated shell. Identity is resolved once on the server and shared with
 * the page guard and client components through a request-scoped cache.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const identity = await requireAnyRole().catch(() => redirect("/login"));
  const canAuthorizeReleases = await authorizerAllowed(identity.role);

  return (
    <IdentityProvider
      value={{
        role: identity.role,
        fullName: identity.appUser.full_name ?? null,
        permissions: permissionsByRole[identity.role],
        canAuthorizeReleases,
      }}
    >
      <AppShell>{children}</AppShell>
    </IdentityProvider>
  );
}
