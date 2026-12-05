import { cache } from "react";
import { ApiError } from "./api";
import { mapPosRole } from "./pin";
import { createAdminSupabase } from "./supabase/admin";
import { createServerSupabase } from "./supabase/server";
import type { Role } from "./roles";

export { ROLES } from "./roles";
export type { Role } from "./roles";

export type SessionUser = { id: string; email: string | null };

/** Local JWT verification when the project uses asymmetric signing keys. */
async function resolveUser(): Promise<SessionUser> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const id = typeof claims?.sub === "string" ? claims.sub : null;
  if (error || !id) throw new ApiError(401, "Session missing");
  const claimEmail = (claims as { email?: unknown }).email;
  return { id, email: typeof claimEmail === "string" ? claimEmail : null };
}

/** Deduped per request: a layout and its page share one session check. */
export const requireUser = cache(resolveUser);

async function resolveAnyRole() {
  const user = await requireUser();
  const admin = createAdminSupabase();
  // One request: the web role plus its linked POS user (FK app_users.pos_user_id).
  const { data, error } = await admin
    .from("app_users")
    .select("role, active, full_name, pos_user_id, pos_user:users(role, active)")
    .eq("id", user.id)
    .single();
  if (error || !data || !data.active) throw new ApiError(403, "No role assigned to this user");

  let role = data.role as Role;
  const linked = (Array.isArray(data.pos_user) ? data.pos_user[0] : data.pos_user) as
    | { role?: string; active?: number | boolean }
    | null
    | undefined;

  if (data.pos_user_id) {
    if (!linked) throw new ApiError(403, "Linked POS user is missing");
    if (Number(linked.active) !== 1) throw new ApiError(403, "POS user is inactive");
    const mapped = mapPosRole(linked.role as string);
    if (mapped !== role) {
      const { error: updateError } = await admin
        .from("app_users")
        .update({ role: mapped })
        .eq("id", user.id);
      if (updateError) throw updateError;
      role = mapped;
    }
  }

  return {
    user,
    role,
    appUser: {
      full_name: data.full_name as string,
      pos_user_id: (data.pos_user_id as string | null) ?? null,
    },
  };
}

/** Deduped per request across the shell layout, page guard and API handler. */
export const requireAnyRole = cache(resolveAnyRole);

/** Server-side role enforcement — never rely on UI visibility (v1.2 §4.2). */
export async function requireRole(...allowed: Role[]) {
  const identity = await requireAnyRole();
  if (!allowed.includes(identity.role)) throw new ApiError(403, "Forbidden");
  return identity;
}

/**
 * Managers always authorize. Owners only if the configurable setting is true.
 * v1.2 §4.1: "Owner ... Does not authorize releases unless separately changed."
 */
export const authorizerAllowed = cache(async (role: Role): Promise<boolean> => {
  if (role === "manager") return true;
  if (role !== "owner") return false;
  const admin = createAdminSupabase();
  const { data } = await admin
    .from("app_settings")
    .select("value")
    .eq("key", "owner_can_authorize_releases")
    .single();
  return data?.value === true;
});

export async function requireAuthorizer() {
  const identity = await requireAnyRole();
  if (await authorizerAllowed(identity.role)) return identity;
  throw new ApiError(403, "Forbidden");
}
