-- Hifeh Tasty Kitchen — v1.3 initial schema
-- Apply with: supabase db push  (or paste into Supabase SQL editor)
-- All stock writes go through server-side transaction functions in 0002_functions.sql.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
do $$ begin
  create type unit as enum ('bag', 'kg', 'litre', 'pack');
exception when duplicate_object then null; end $$;

do $$ begin
  create type app_role as enum ('owner', 'manager', 'storekeeper', 'kitchen_staff', 'auditor');
exception when duplicate_object then null; end $$;

do $$ begin
  create type release_status as enum ('pending', 'authorized', 'rejected', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type adjustment_status as enum ('pending', 'authorized', 'rejected', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type movement_type as enum ('receipt', 'release', 'adjustment');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- identity + config
create table if not exists app_users (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null,
  role app_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into app_settings (key, value) values
  ('owner_can_authorize_releases', 'false'::jsonb),
  ('dashboard_refresh_seconds', '60'::jsonb),
  ('sync_stale_minutes', '15'::jsonb),
  ('business_timezone', '"Africa/Lagos"'::jsonb),
  ('currency', '"NGN"'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- master data
create table if not exists raw_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  email text,
  address text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists raw_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  unit unit not null,
  reorder_level numeric(18,3) not null default 0 check (reorder_level >= 0),
  supplier_id uuid references raw_suppliers(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists raw_items_active_name_uq
  on raw_items (lower(name)) where active;

create table if not exists raw_stock_balances (
  item_id uuid primary key references raw_items(id) on delete restrict,
  quantity_on_hand numeric(18,3) not null default 0 check (quantity_on_hand >= 0),
  updated_at timestamptz not null default now(),
  last_movement_at timestamptz
);

-- ---------------------------------------------------------------- transactions
create table if not exists raw_receipts (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique,
  received_at timestamptz not null,
  supplier_id uuid references raw_suppliers(id),
  received_by text not null,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists raw_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references raw_receipts(id) on delete restrict,
  item_id uuid not null references raw_items(id) on delete restrict,
  quantity numeric(18,3) not null check (quantity > 0),
  unit unit not null,
  notes text
);

create table if not exists raw_releases (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique,
  requested_at timestamptz not null default now(),
  status release_status not null default 'pending',
  requested_by text not null,
  issued_by text not null,
  collected_by text not null,
  reason text not null,
  authorized_by_manager text,
  authorized_at timestamptz,
  rejected_by_manager text,
  rejected_at timestamptz,
  rejection_reason text,
  cancelled_by text,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists raw_release_lines (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references raw_releases(id) on delete restrict,
  item_id uuid not null references raw_items(id) on delete restrict,
  quantity numeric(18,3) not null check (quantity > 0),
  unit unit not null,
  balance_before numeric(18,3),
  balance_after numeric(18,3) check (balance_after is null or balance_after >= 0),
  created_at timestamptz not null default now()
);

create index if not exists raw_release_lines_release_idx on raw_release_lines(release_id);

create table if not exists raw_adjustments (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique,
  item_id uuid not null references raw_items(id) on delete restrict,
  quantity_change numeric(18,3) not null check (quantity_change <> 0),
  unit unit not null,
  reason text not null,
  status adjustment_status not null default 'pending',
  requested_by text not null,
  authorized_by_manager text,
  authorized_at timestamptz,
  rejected_by_manager text,
  rejected_at timestamptz,
  rejection_reason text,
  cancelled_by text,
  cancelled_at timestamptz,
  balance_before numeric(18,3),
  balance_after numeric(18,3) check (balance_after is null or balance_after >= 0),
  created_at timestamptz not null default now()
);

create table if not exists raw_stock_ledger (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  movement_type movement_type not null,
  item_id uuid not null references raw_items(id) on delete restrict,
  quantity_change numeric(18,3) not null,
  unit unit not null,
  balance_before numeric(18,3) not null,
  balance_after numeric(18,3) not null check (balance_after >= 0),
  reference_no text not null,
  actor text not null,
  authorizer text,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists raw_stock_ledger_item_time_idx on raw_stock_ledger(item_id, occurred_at desc);

create table if not exists app_audit_log (
  id bigint generated always as identity primary key,
  actor_user_id uuid,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb,
  created_at timestamptz not null default now()
);

create table if not exists reference_counters (
  prefix text not null,
  day date not null,
  last_value bigint not null default 0,
  primary key (prefix, day)
);

-- ---------------------------------------------------------------- triggers
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_items_updated on raw_items;
create trigger trg_items_updated before update on raw_items
  for each row execute function set_updated_at();

drop trigger if exists trg_balances_updated on raw_stock_balances;
create trigger trg_balances_updated before update on raw_stock_balances
  for each row execute function set_updated_at();

drop trigger if exists trg_settings_updated on app_settings;
create trigger trg_settings_updated before update on app_settings
  for each row execute function set_updated_at();

-- v1.3 D9: unit is immutable once the item has movement history.
create or replace function prevent_unit_change() returns trigger
language plpgsql as $$
begin
  if new.unit is distinct from old.unit
     and exists (select 1 from raw_stock_ledger where item_id = old.id) then
    raise exception 'Item unit cannot be changed after movements exist';
  end if;
  return new;
end $$;

drop trigger if exists trg_items_unit_immutable on raw_items;
create trigger trg_items_unit_immutable before update on raw_items
  for each row execute function prevent_unit_change();

-- Ledger and audit log are append-only from the application's perspective.
create or replace function append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'This table is append-only' using errcode = '42501';
end $$;

drop trigger if exists trg_ledger_append_only on raw_stock_ledger;
create trigger trg_ledger_append_only before update or delete on raw_stock_ledger
  for each row execute function append_only();

drop trigger if exists trg_audit_append_only on app_audit_log;
create trigger trg_audit_append_only before update or delete on app_audit_log
  for each row execute function append_only();

-- ---------------------------------------------------------------- RLS
create or replace function current_app_role() returns text
language sql stable security definer set search_path = public as $$
  select role::text from app_users where id = auth.uid()
$$;

alter table app_users enable row level security;
alter table app_settings enable row level security;
alter table raw_suppliers enable row level security;
alter table raw_items enable row level security;
alter table raw_stock_balances enable row level security;
alter table raw_receipts enable row level security;
alter table raw_receipt_lines enable row level security;
alter table raw_releases enable row level security;
alter table raw_release_lines enable row level security;
alter table raw_adjustments enable row level security;
alter table raw_stock_ledger enable row level security;
alter table app_audit_log enable row level security;

-- No INSERT/UPDATE/DELETE grants for anon/authenticated: every write is a
-- service-role call from a Vercel Route Handler that has passed requireRole().
grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;

do $$
declare
  t text;
begin
  for t in select unnest(array[
    'raw_suppliers','raw_items','raw_stock_balances','raw_receipts',
    'raw_receipt_lines','raw_releases','raw_release_lines','raw_adjustments',
    'raw_stock_ledger','app_audit_log'
  ]) loop
    execute format('drop policy if exists %I on %I', 'role_read', t);
    execute format(
      'create policy role_read on %I for select to authenticated using (current_app_role() in (''owner'',''manager'',''storekeeper'',''auditor''))',
      t
    );
  end loop;
end $$;

drop policy if exists own_or_admin_read on app_users;
create policy own_or_admin_read on app_users for select to authenticated
  using (id = auth.uid() or current_app_role() in ('owner', 'manager'));

drop policy if exists owner_read on app_settings;
create policy owner_read on app_settings for select to authenticated
  using (current_app_role() = 'owner');

-- v1.3 D10: kitchen staff see only name/unit/status, never numeric balances.
create or replace view v_stock_overview_limited as
select
  i.id,
  i.name,
  i.unit,
  case
    when coalesce(b.quantity_on_hand, 0) <= 0 then 'Out'
    when coalesce(b.quantity_on_hand, 0) <= i.reorder_level then 'Low'
    else 'Healthy'
  end as status
from raw_items i
left join raw_stock_balances b on b.item_id = i.id
where i.active;

grant select on v_stock_overview_limited to authenticated;
