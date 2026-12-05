"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Permission } from "@/lib/permissions";
import type { Role } from "@/lib/roles";

export type Identity = {
  role: Role;
  fullName: string | null;
  permissions: Permission[];
  canAuthorizeReleases: boolean;
};

const IdentityContext = createContext<Identity | null>(null);

/**
 * Identity is resolved once in the server layout, so client pages never need a
 * separate /api/me round trip before they can render role-aware controls.
 */
export function IdentityProvider({ value, children }: { value: Identity; children: ReactNode }) {
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useIdentity(): Identity {
  const identity = useContext(IdentityContext);
  if (!identity) throw new Error("useIdentity must be used inside the app shell");
  return identity;
}
