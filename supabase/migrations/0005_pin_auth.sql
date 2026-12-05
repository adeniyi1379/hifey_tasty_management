-- PIN-only authentication bridge.
-- The POS users table remains the credential source; this adds only the web
-- session linkage, rate limiting and audit support. No PIN is stored here.

alter table app_users
  add column if not exists pos_user_id text unique references public.users(id) on delete cascade;

create table if not exists auth_pin_attempts (
  key text primary key,
  failures integer not null default 0,
  first_failed_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_pin_attempts_updated on auth_pin_attempts;
create trigger trg_pin_attempts_updated before update on auth_pin_attempts
  for each row execute function set_updated_at();

alter table auth_pin_attempts enable row level security;
revoke all on auth_pin_attempts from anon, authenticated;
grant all on auth_pin_attempts to service_role;

comment on column app_users.pos_user_id is 'POS public.users.id — web role and PIN source';
comment on table auth_pin_attempts is 'Server-only failed PIN counters for login and manager re-verification';
