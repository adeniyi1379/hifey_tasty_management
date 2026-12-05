-- Phase 1: server-side user provisioning helper.
-- Invitations are sent by the owner through POST /api/users (service role),
-- which then calls this function-equivalent insert. Kept here for manual repair.

create or replace function provision_user(
  p_user_id uuid,
  p_full_name text,
  p_role app_role
) returns void
language plpgsql as $$
begin
  insert into app_users (id, full_name, role, active)
  values (p_user_id, p_full_name, p_role, true)
  on conflict (id) do update set full_name = excluded.full_name, role = excluded.role;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (null, 'system', 'user_provisioned', 'app_user', p_user_id,
          jsonb_build_object('role', p_role));
end $$;

revoke all on function provision_user(uuid, text, app_role) from public;
grant execute on function provision_user(uuid, text, app_role) to service_role;
