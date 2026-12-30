import { randomUUID } from "node:crypto";
import { verify } from "@node-rs/argon2";
import { createClient, type User } from "@supabase/supabase-js";
import { ApiError } from "./api";
import { supabaseAnonKey, supabaseUrl } from "./env";
import { argon2idHash, isAuthorizerPosRole, mapPosRole, normalizePin, posUserEmail } from "./pin";
import { POS } from "./pos-mapping";
import type { Role } from "./roles";
import { createAdminSupabase } from "./supabase/admin";
import { createServerSupabase } from "./supabase/server";

export type PosIdentity = {
  id: string;
  name: string;
  role: string;
  pin_hash: string;
  active: number | boolean;
};

type PinEvent = {
  action:
    | "pos_login_success"
    | "pos_login_failed"
    | "pos_login_duplicate_pin"
    | "manager_pin_verified"
    | "manager_pin_failed";
  actorUserId?: string | null;
  actorRole?: string | null;
  posUserId?: string | null;
  details?: Record<string, unknown>;
};

export async function auditPinEvent(event: PinEvent) {
  const admin = createAdminSupabase();
  const { error } = await admin.from("app_audit_log").insert({
    actor_user_id: event.actorUserId ?? null,
    actor_role: event.actorRole ?? "system",
    action: event.action,
    entity_type: "pos_user",
    entity_id: null,
    details: { ...(event.details ?? {}), pos_user_id: event.posUserId ?? null },
  });
  if (error) throw error;
}

async function activePosUsers(): Promise<PosIdentity[]> {
  const admin = createAdminSupabase();
  const { data, error } = await admin
    .from(POS.users.table)
    .select("id, name, role, pin_hash, active")
    .eq("active", 1);
  if (error) throw error;
  return (data ?? []) as PosIdentity[];
}

/**
 * PIN-only login: the only credential is the POS PIN. Because the POS stores
 * salted Argon2id hashes, identity is resolved by verifying against every
 * active POS user. Ambiguous PINs are refused rather than guessed.
 */
export async function resolvePosUserByPin(rawPin: unknown): Promise<PosIdentity> {
  const pin = normalizePin(rawPin);
  const users = await activePosUsers();
  if (users.length === 0) throw new ApiError(503, "No active POS users available");

  // Argon2id is CPU-bound and runs on the libuv thread pool; verifying all
  // active users in parallel keeps sign-in responsive as POS staff grow.
  const matches = (
    await Promise.all(
      users.map(async (user) => {
        const hash = argon2idHash(user.pin_hash);
        if (!hash) return null;
        try {
          return (await verify(hash, pin)) ? user : null;
        } catch {
          // A corrupt hash must not break login for other users.
          return null;
        }
      }),
    )
  ).filter((user): user is PosIdentity => user !== null);

  if (matches.length === 0) throw new ApiError(401, "Invalid PIN");
  if (matches.length > 1) {
    await auditPinEvent({
      action: "pos_login_duplicate_pin",
      details: { matches: matches.map((user) => user.id) },
    });
    throw new ApiError(409, "Duplicate PIN in POS — ask the owner to make POS PINs unique");
  }
  return matches[0];
}

async function posUserById(id: string, activeOnly: boolean): Promise<PosIdentity | null> {
  const admin = createAdminSupabase();
  let query = admin
    .from(POS.users.table)
    .select("id, name, role, pin_hash, active")
    .eq("id", id);
  if (activeOnly) query = query.eq("active", 1);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return (data as PosIdentity | null) ?? null;
}

/** Re-verifies the current manager/owner PIN against the POS hash. */
export async function verifyAuthorizerPin(
  identity: { id: string },
  rawPin: unknown,
): Promise<{ posUser: PosIdentity; role: Role }> {
  const pin = normalizePin(rawPin);
  const admin = createAdminSupabase();
  const { data: appUser, error: appError } = await admin
    .from("app_users")
    .select("pos_user_id, active")
    .eq("id", identity.id)
    .single();
  if (appError || !appUser) throw new ApiError(403, "No linked web account");
  if (!appUser.pos_user_id) throw new ApiError(403, "This account has no linked POS PIN");
  if (!appUser.active) throw new ApiError(403, "Account inactive");

  const posUser = await posUserById(appUser.pos_user_id as string, true);
  if (!posUser) throw new ApiError(403, "POS user inactive or missing");
  if (!isAuthorizerPosRole(posUser.role)) throw new ApiError(403, "Forbidden");

  const hash = argon2idHash(posUser.pin_hash);
  if (!hash || !(await verify(hash, pin))) {
    await auditPinEvent({
      action: "manager_pin_failed",
      actorUserId: identity.id,
      actorRole: mapPosRole(posUser.role),
      posUserId: posUser.id,
    });
    throw new ApiError(401, "Invalid manager PIN");
  }

  const role = mapPosRole(posUser.role);
  await auditPinEvent({
    action: "manager_pin_verified",
    actorUserId: identity.id,
    actorRole: role,
    posUserId: posUser.id,
    details: { verified_for: "authorization" },
  });
  return { posUser, role };
}

async function findAuthUserByEmail(email: string): Promise<User | null> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  return data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase()) ?? null;
}

async function createOrRefreshAuthUser(
  email: string,
  password: string,
  posUserId: string,
  existingId: string | null,
): Promise<string> {
  const admin = createAdminSupabase();
  const metadata = { pos_user_id: posUserId, source: "pos_pin" };

  if (existingId) {
    const { error } = await admin.auth.admin.updateUserById(existingId, {
      password,
      email_confirm: true,
      app_metadata: metadata,
    });
    if (!error) return existingId;
    if (!/not found|no user/i.test(error.message)) throw error;
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: metadata,
  });
  if (!error && data.user) return data.user.id;

  if (error && /already|exist|registered/i.test(error.message)) {
    const found = await findAuthUserByEmail(email);
    if (found) {
      const { error: updateError } = await admin.auth.admin.updateUserById(found.id, {
        password,
        email_confirm: true,
        app_metadata: metadata,
      });
      if (updateError) throw updateError;
      return found.id;
    }
  }
  throw error ?? new Error("Could not create the internal auth user");
}

/**
 * Creates/updates the internal Supabase Auth identity and app_users row.
 * The email/password are machine-generated; the user only ever sees the PIN.
 */
export async function provisionWebIdentity(posUser: PosIdentity) {
  const admin = createAdminSupabase();
  const role = mapPosRole(posUser.role);
  const email = posUserEmail(posUser.id);
  const password = randomUUID();

  const { data: existing, error: lookupError } = await admin
    .from("app_users")
    .select("id")
    .eq("pos_user_id", posUser.id)
    .maybeSingle();
  if (lookupError) throw lookupError;

  const authUserId = await createOrRefreshAuthUser(
    email,
    password,
    posUser.id,
    (existing?.id as string | undefined) ?? null,
  );

  if (existing) {
    const { error } = await admin
      .from("app_users")
      .update({ id: authUserId, full_name: posUser.name, role, active: true })
      .eq("pos_user_id", posUser.id);
    if (error) throw error;
    return { authUserId, email, password, role };
  }

  const { error: insertError } = await admin.from("app_users").insert({
    id: authUserId,
    pos_user_id: posUser.id,
    full_name: posUser.name,
    role,
    active: true,
  });
  if (!insertError) return { authUserId, email, password, role };

  if (insertError.code !== "23505") throw insertError;
  const { data: raced, error: racedError } = await admin
    .from("app_users")
    .select("id")
    .eq("pos_user_id", posUser.id)
    .single();
  if (racedError) throw racedError;
  const existingId = raced.id as string;
  if (existingId !== authUserId) {
    const { error: pwError } = await admin.auth.admin.updateUserById(existingId, {
      password,
      email_confirm: true,
      app_metadata: { pos_user_id: posUser.id, source: "pos_pin" },
    });
    if (pwError) throw pwError;
  }
  const { error: roleError } = await admin
    .from("app_users")
    .update({ full_name: posUser.name, role, active: true })
    .eq("id", existingId);
  if (roleError) throw roleError;
  return { authUserId: existingId, email, password, role };
}

/** Signs in with the machine-generated credentials and writes SSR cookies. */
export async function startSupabaseSession(email: string, password: string) {
  const anon = createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.session) throw new ApiError(500, "Session could not be created");

  const server = await createServerSupabase();
  const { error: sessionError } = await server.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (sessionError) throw sessionError;
}
