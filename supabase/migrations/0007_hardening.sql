-- Hifeh Tasty Kitchen — hardening pass (0007)
-- 1. Actor identity is stored as the authenticated app user, not free text.
-- 2. Master-data writes (items, suppliers, users) audit inside the same
--    transaction as the row change.
-- 3. Retention helpers for PIN attempts, the audit log and the hot ledger.
-- Apply once: supabase db push  (or paste into the Supabase SQL editor).

-- ---------------------------------------------------------------- actor identity
-- Display names are kept for the UI, but every decision records the authenticated
-- app user id that made it. These columns are populated by the transaction
-- functions below; clients can never set them.
alter table raw_receipts
  add column if not exists received_by_user_id uuid references app_users(id) on delete set null;
alter table raw_releases
  add column if not exists requested_by_user_id uuid references app_users(id) on delete set null,
  add column if not exists authorized_by_user_id uuid references app_users(id) on delete set null,
  add column if not exists rejected_by_user_id uuid references app_users(id) on delete set null,
  add column if not exists cancelled_by_user_id uuid references app_users(id) on delete set null;
alter table raw_adjustments
  add column if not exists requested_by_user_id uuid references app_users(id) on delete set null,
  add column if not exists authorized_by_user_id uuid references app_users(id) on delete set null,
  add column if not exists rejected_by_user_id uuid references app_users(id) on delete set null;
alter table raw_stock_ledger
  add column if not exists actor_user_id uuid references app_users(id) on delete set null,
  add column if not exists authorizer_user_id uuid references app_users(id) on delete set null;

-- ---------------------------------------------------------------- stock functions
-- Recreated in full so the actor ids are written in the same transaction as the
-- balance, ledger and audit rows. Signatures are unchanged.

create or replace function receive_stock(
  p_items jsonb,
  p_supplier_id uuid,
  p_received_by text,
  p_received_at timestamptz,
  p_notes text,
  p_actor_id uuid,
  p_actor_role text
) returns text
language plpgsql as $$
declare
  v_ref text := next_reference('REC');
  v_receipt_id uuid;
  v_item record;
  v_balance numeric;
  v_after numeric;
begin
  if jsonb_array_length(p_items) = 0 then
    raise exception 'At least one line is required';
  end if;

  insert into raw_receipts (
    reference_no, received_at, supplier_id, received_by, received_by_user_id, notes
  ) values (
    v_ref, p_received_at, p_supplier_id, p_received_by, p_actor_id, p_notes
  )
  returning id into v_receipt_id;

  for v_item in
    select
      (elem->>'item_id')::uuid as item_id,
      (elem->>'quantity')::numeric as qty,
      elem->>'notes' as notes
    from jsonb_array_elements(p_items) as elem
  loop
    if v_item.qty is null or v_item.qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;
    if not exists (select 1 from raw_items where id = v_item.item_id and active) then
      raise exception 'Item not found or inactive';
    end if;

    insert into raw_receipt_lines (receipt_id, item_id, quantity, unit, notes)
    select v_receipt_id, v_item.item_id, v_item.qty, i.unit, v_item.notes
    from raw_items i where i.id = v_item.item_id;

    insert into raw_stock_balances (item_id, quantity_on_hand)
    values (v_item.item_id, 0)
    on conflict (item_id) do nothing;

    select quantity_on_hand into v_balance
    from raw_stock_balances where item_id = v_item.item_id for update;

    v_after := v_balance + v_item.qty;

    update raw_stock_balances
    set quantity_on_hand = v_after, updated_at = now(), last_movement_at = now()
    where item_id = v_item.item_id;

    insert into raw_stock_ledger (
      occurred_at, movement_type, item_id, quantity_change, unit,
      balance_before, balance_after, reference_no, actor, actor_user_id, reason
    ) values (
      p_received_at, 'receipt', v_item.item_id, v_item.qty,
      (select unit from raw_items where id = v_item.item_id),
      v_balance, v_after, v_ref, p_received_by, p_actor_id, coalesce(v_item.notes, '')
    );
  end loop;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'receipt_saved', 'raw_receipt', v_receipt_id,
          jsonb_build_object('reference_no', v_ref));
  return v_ref;
end $$;

create or replace function authorize_release(
  p_release_id uuid,
  p_manager text,
  p_actor_id uuid,
  p_actor_role text
) returns void
language plpgsql as $$
declare
  v_release raw_releases%rowtype;
  v_item_ids uuid[];
  v_check record;
  v_line record;
  v_balance numeric;
  v_after numeric;
begin
  select * into v_release from raw_releases where id = p_release_id for update;
  if not found then
    raise exception 'Release not found' using errcode = 'P0001';
  end if;
  if v_release.status <> 'pending' then
    raise exception 'Release already decided' using errcode = 'P0002';
  end if;

  select array_agg(distinct item_id order by item_id) into v_item_ids
  from raw_release_lines where release_id = p_release_id;

  if v_item_ids is null or array_length(v_item_ids, 1) is null then
    raise exception 'Release has no lines' using errcode = 'P0001';
  end if;

  perform 1 from raw_items where id = any(v_item_ids) order by id for update;

  -- Aggregate duplicate item lines before checking.
  for v_check in
    select item_id, sum(quantity) as needed
    from raw_release_lines where release_id = p_release_id
    group by item_id
  loop
    select quantity_on_hand into v_balance
    from raw_stock_balances where item_id = v_check.item_id;
    v_balance := coalesce(v_balance, 0);
    if v_balance < v_check.needed then
      raise exception 'Insufficient stock' using errcode = 'P0003';
    end if;
  end loop;

  for v_line in
    select l.id, l.item_id, l.quantity, i.unit
    from raw_release_lines l join raw_items i on i.id = l.item_id
    where l.release_id = p_release_id
    order by l.item_id, l.id
  loop
    select quantity_on_hand into v_balance
    from raw_stock_balances where item_id = v_line.item_id;
    v_after := v_balance - v_line.quantity;

    update raw_stock_balances
    set quantity_on_hand = v_after, updated_at = now(), last_movement_at = now()
    where item_id = v_line.item_id;

    update raw_release_lines
    set balance_before = v_balance, balance_after = v_after
    where id = v_line.id;

    insert into raw_stock_ledger (
      occurred_at, movement_type, item_id, quantity_change, unit,
      balance_before, balance_after, reference_no, actor, actor_user_id,
      authorizer, authorizer_user_id, reason
    ) values (
      now(), 'release', v_line.item_id, -v_line.quantity, v_line.unit,
      v_balance, v_after, v_release.reference_no, v_release.issued_by,
      v_release.requested_by_user_id, p_manager, p_actor_id, v_release.reason
    );
  end loop;

  update raw_releases
  set status = 'authorized', authorized_by_manager = p_manager,
      authorized_by_user_id = p_actor_id, authorized_at = now()
  where id = p_release_id;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'release_authorized', 'raw_release', p_release_id,
          jsonb_build_object('reference_no', v_release.reference_no));
end $$;

create or replace function reject_release(
  p_release_id uuid,
  p_manager text,
  p_reason text,
  p_actor_id uuid,
  p_actor_role text
) returns void
language plpgsql as $$
declare
  v_ref text;
begin
  select reference_no into v_ref from raw_releases where id = p_release_id for update;
  if not found then raise exception 'Release not found' using errcode = 'P0001'; end if;
  update raw_releases
  set status = 'rejected', rejected_by_manager = p_manager,
      rejected_by_user_id = p_actor_id, rejected_at = now(),
      rejection_reason = p_reason
  where id = p_release_id and status = 'pending';
  if not found then raise exception 'Release already decided' using errcode = 'P0002'; end if;
  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'release_rejected', 'raw_release', p_release_id,
          jsonb_build_object('reference_no', v_ref, 'reason', p_reason));
end $$;

create or replace function cancel_release(
  p_release_id uuid,
  p_actor text,
  p_actor_id uuid,
  p_actor_role text
) returns void
language plpgsql as $$
declare
  v_ref text;
begin
  select reference_no into v_ref from raw_releases where id = p_release_id for update;
  if not found then raise exception 'Release not found' using errcode = 'P0001'; end if;
  update raw_releases
  set status = 'cancelled', cancelled_by = p_actor,
      cancelled_by_user_id = p_actor_id, cancelled_at = now()
  where id = p_release_id and status = 'pending';
  if not found then raise exception 'Release already decided' using errcode = 'P0002'; end if;
  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'release_cancelled', 'raw_release', p_release_id,
          jsonb_build_object('reference_no', v_ref));
end $$;

create or replace function authorize_adjustment(
  p_adjustment_id uuid,
  p_manager text,
  p_actor_id uuid,
  p_actor_role text
) returns void
language plpgsql as $$
declare
  v_adj raw_adjustments%rowtype;
  v_balance numeric;
  v_after numeric;
begin
  select * into v_adj from raw_adjustments where id = p_adjustment_id for update;
  if not found then raise exception 'Adjustment not found' using errcode = 'P0001'; end if;
  if v_adj.status <> 'pending' then
    raise exception 'Adjustment already decided' using errcode = 'P0002';
  end if;

  select quantity_on_hand into v_balance
  from raw_stock_balances where item_id = v_adj.item_id for update;
  v_balance := coalesce(v_balance, 0);
  v_after := v_balance + v_adj.quantity_change;
  if v_after < 0 then
    raise exception 'Insufficient stock' using errcode = 'P0003';
  end if;

  insert into raw_stock_balances (item_id, quantity_on_hand)
  values (v_adj.item_id, 0)
  on conflict (item_id) do nothing;

  update raw_stock_balances
  set quantity_on_hand = v_after, updated_at = now(), last_movement_at = now()
  where item_id = v_adj.item_id;

  update raw_adjustments
  set status = 'authorized', balance_before = v_balance, balance_after = v_after,
      authorized_by_manager = p_manager, authorized_by_user_id = p_actor_id,
      authorized_at = now()
  where id = p_adjustment_id;

  insert into raw_stock_ledger (
    occurred_at, movement_type, item_id, quantity_change, unit,
    balance_before, balance_after, reference_no, actor, actor_user_id,
    authorizer, authorizer_user_id, reason
  ) values (
    now(), 'adjustment', v_adj.item_id, v_adj.quantity_change, v_adj.unit,
    v_balance, v_after, v_adj.reference_no, v_adj.requested_by,
    v_adj.requested_by_user_id, p_manager, p_actor_id, v_adj.reason
  );

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'stock_adjustment_authorized', 'raw_adjustment', p_adjustment_id,
          jsonb_build_object('reference_no', v_adj.reference_no, 'change', v_adj.quantity_change));
end $$;

create or replace function reject_adjustment(
  p_adjustment_id uuid,
  p_manager text,
  p_reason text,
  p_actor_id uuid,
  p_actor_role text
) returns void
language plpgsql as $$
declare
  v_ref text;
begin
  select reference_no into v_ref from raw_adjustments where id = p_adjustment_id for update;
  if not found then raise exception 'Adjustment not found' using errcode = 'P0001'; end if;
  update raw_adjustments
  set status = 'rejected', rejected_by_manager = p_manager,
      rejected_by_user_id = p_actor_id, rejected_at = now(),
      rejection_reason = p_reason
  where id = p_adjustment_id and status = 'pending';
  if not found then raise exception 'Adjustment already decided' using errcode = 'P0002'; end if;
  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'stock_adjustment_rejected', 'raw_adjustment', p_adjustment_id,
          jsonb_build_object('reference_no', v_ref, 'reason', p_reason));
end $$;

create or replace function create_release(
  p_lines jsonb,
  p_requested_by text,
  p_issued_by text,
  p_collected_by text,
  p_reason text,
  p_actor_id uuid,
  p_actor_role text
) returns text
language plpgsql as $$
declare
  v_ref text := next_reference('REL');
  v_release_id uuid;
  v_line record;
begin
  if jsonb_array_length(p_lines) = 0 then
    raise exception 'At least one line is required';
  end if;

  insert into raw_releases (
    reference_no, requested_at, status, requested_by, requested_by_user_id,
    issued_by, collected_by, reason
  ) values (
    v_ref, now(), 'pending', p_requested_by, p_actor_id,
    p_issued_by, p_collected_by, p_reason
  )
  returning id into v_release_id;

  for v_line in
    select
      (elem->>'item_id')::uuid as item_id,
      (elem->>'quantity')::numeric as qty
    from jsonb_array_elements(p_lines) as elem
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'Quantity must be greater than zero';
    end if;
    if not exists (select 1 from raw_items where id = v_line.item_id and active) then
      raise exception 'Item not found or inactive';
    end if;
    insert into raw_release_lines (release_id, item_id, quantity, unit, balance_before)
    select v_release_id, v_line.item_id, v_line.qty, i.unit, coalesce(b.quantity_on_hand, 0)
    from raw_items i
    left join raw_stock_balances b on b.item_id = i.id
    where i.id = v_line.item_id;
  end loop;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'release_created', 'raw_release', v_release_id,
          jsonb_build_object('reference_no', v_ref));
  return v_ref;
end $$;

create or replace function create_adjustment(
  p_item_id uuid,
  p_quantity_change numeric,
  p_reason text,
  p_requested_by text,
  p_actor_id uuid,
  p_actor_role text
) returns text
language plpgsql as $$
declare
  v_ref text := next_reference('ADJ');
  v_id uuid;
begin
  if p_quantity_change is null or p_quantity_change = 0 then
    raise exception 'Adjustment quantity cannot be zero';
  end if;
  if not exists (select 1 from raw_items where id = p_item_id and active) then
    raise exception 'Item not found or inactive';
  end if;

  insert into raw_adjustments (
    reference_no, item_id, quantity_change, unit, reason, status,
    requested_by, requested_by_user_id, balance_before
  )
  select v_ref, p_item_id, p_quantity_change, i.unit, p_reason, 'pending',
         p_requested_by, p_actor_id, coalesce(b.quantity_on_hand, 0)
  from raw_items i
  left join raw_stock_balances b on b.item_id = i.id
  where i.id = p_item_id
  returning id into v_id;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'stock_adjustment_requested', 'raw_adjustment', v_id,
          jsonb_build_object('reference_no', v_ref, 'change', p_quantity_change));
  return v_ref;
end $$;

-- ---------------------------------------------------------------- master data
-- One transaction each: row write + audit entry. p_patch holds only the fields
-- the caller actually supplied; p_id null means create.

create or replace function save_raw_item(
  p_id uuid,
  p_patch jsonb,
  p_actor_id uuid,
  p_actor_role text
) returns raw_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row raw_items;
  v_action text;
begin
  if p_id is null then
    insert into raw_items (name, category, unit, reorder_level, supplier_id, active)
    values (
      p_patch->>'name',
      nullif(p_patch->>'category', ''),
      (p_patch->>'unit')::unit,
      coalesce((p_patch->>'reorder_level')::numeric, 0),
      nullif(p_patch->>'supplier_id', '')::uuid,
      coalesce((p_patch->>'active')::boolean, true)
    )
    returning * into v_row;
    v_action := 'item_created';
  else
    update raw_items i set
      name = coalesce(p_patch->>'name', i.name),
      category = case when p_patch ? 'category' then nullif(p_patch->>'category', '') else i.category end,
      unit = case when p_patch ? 'unit' then (p_patch->>'unit')::unit else i.unit end,
      reorder_level = case when p_patch ? 'reorder_level' then (p_patch->>'reorder_level')::numeric else i.reorder_level end,
      supplier_id = case when p_patch ? 'supplier_id' then nullif(p_patch->>'supplier_id', '')::uuid else i.supplier_id end,
      active = case when p_patch ? 'active' then (p_patch->>'active')::boolean else i.active end
    where i.id = p_id
    returning * into v_row;
    if not found then raise exception 'Item not found' using errcode = 'P0001'; end if;
    v_action := 'item_updated';
  end if;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, v_action, 'raw_item', v_row.id,
          jsonb_build_object('name', v_row.name, 'unit', v_row.unit, 'active', v_row.active));
  return v_row;
end $$;

create or replace function deactivate_raw_item(
  p_id uuid,
  p_actor_id uuid,
  p_actor_role text
) returns raw_items
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row raw_items;
begin
  update raw_items set active = false where id = p_id returning * into v_row;
  if not found then raise exception 'Item not found' using errcode = 'P0001'; end if;
  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'item_deactivated', 'raw_item', p_id,
          jsonb_build_object('name', v_row.name));
  return v_row;
end $$;

create or replace function save_raw_supplier(
  p_id uuid,
  p_patch jsonb,
  p_actor_id uuid,
  p_actor_role text
) returns raw_suppliers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row raw_suppliers;
  v_action text;
begin
  if p_id is null then
    insert into raw_suppliers (name, phone, email, address, active)
    values (
      p_patch->>'name',
      nullif(p_patch->>'phone', ''),
      nullif(p_patch->>'email', ''),
      nullif(p_patch->>'address', ''),
      coalesce((p_patch->>'active')::boolean, true)
    )
    returning * into v_row;
    v_action := 'supplier_created';
  else
    update raw_suppliers s set
      name = coalesce(p_patch->>'name', s.name),
      phone = case when p_patch ? 'phone' then nullif(p_patch->>'phone', '') else s.phone end,
      email = case when p_patch ? 'email' then nullif(p_patch->>'email', '') else s.email end,
      address = case when p_patch ? 'address' then nullif(p_patch->>'address', '') else s.address end,
      active = case when p_patch ? 'active' then (p_patch->>'active')::boolean else s.active end
    where s.id = p_id
    returning * into v_row;
    if not found then raise exception 'Supplier not found' using errcode = 'P0001'; end if;
    v_action := 'supplier_updated';
  end if;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, v_action, 'raw_supplier', v_row.id,
          jsonb_build_object('name', v_row.name, 'active', v_row.active));
  return v_row;
end $$;

create or replace function update_app_user(
  p_id uuid,
  p_patch jsonb,
  p_actor_id uuid,
  p_actor_role text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row app_users;
  v_action text := case when p_patch ? 'role' then 'user_role_changed' else 'user_updated' end;
begin
  update app_users u set
    full_name = coalesce(p_patch->>'full_name', u.full_name),
    role = case when p_patch ? 'role' then (p_patch->>'role')::app_role else u.role end,
    active = case when p_patch ? 'active' then (p_patch->>'active')::boolean else u.active end
  where u.id = p_id
  returning * into v_row;
  if not found then raise exception 'User not found' using errcode = 'P0001'; end if;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, v_action, 'app_user', p_id,
          jsonb_build_object('role', v_row.role, 'active', v_row.active));
  return jsonb_build_object(
    'id', v_row.id,
    'full_name', v_row.full_name,
    'role', v_row.role,
    'active', v_row.active
  );
end $$;

-- ---------------------------------------------------------------- retention
-- Archived ledger rows keep reconciliation exact while the hot table stays small.
create table if not exists raw_stock_ledger_archive (
  like raw_stock_ledger including all
);
alter table raw_stock_ledger_archive
  add column if not exists archived_at timestamptz not null default now();

-- Allow the retention routine (and only it) to delete append-only rows.
create or replace function append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and current_setting('app.retention', true) = 'on' then
    return old;
  end if;
  raise exception 'This table is append-only' using errcode = '42501';
end $$;

create or replace function run_retention(
  p_pin_days integer default 2,
  p_audit_days integer default 365,
  p_ledger_days integer default 730
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pins integer := 0;
  v_audit integer := 0;
  v_ledger integer := 0;
  v_cutoff timestamptz;
begin
  -- Only this transaction may delete append-only history.
  perform set_config('app.retention', 'on', true);

  delete from auth_pin_attempts
  where updated_at < now() - make_interval(days => greatest(p_pin_days, 1))
    and (locked_until is null or locked_until < now());
  get diagnostics v_pins = row_count;

  delete from app_audit_log
  where created_at < now() - make_interval(days => greatest(p_audit_days, 30));
  get diagnostics v_audit = row_count;

  if p_ledger_days is not null then
    v_cutoff := now() - make_interval(days => greatest(p_ledger_days, 365));
    select count(*) into v_ledger from raw_stock_ledger where occurred_at < v_cutoff;
    insert into raw_stock_ledger_archive
    select l.*, now() from raw_stock_ledger l where l.occurred_at < v_cutoff;
    delete from raw_stock_ledger where occurred_at < v_cutoff;
  end if;

  perform set_config('app.retention', 'off', true);

  return jsonb_build_object(
    'pin_attempts', v_pins,
    'audit_rows', v_audit,
    'ledger_rows', v_ledger
  );
end $$;

-- Reconciliation stays exact because archived movements are included.
create or replace function reconcile_stock()
returns table (item_id uuid, item_name text, ledger_balance numeric, recorded_balance numeric, difference numeric)
language sql
stable
security definer
set search_path = public
as $$
  with movements as (
    select l.item_id, l.quantity_change from raw_stock_ledger l
    union all
    select a.item_id, a.quantity_change from raw_stock_ledger_archive a
  ),
  totals as (
    select m.item_id, sum(m.quantity_change) as total
    from movements m
    group by m.item_id
  )
  select
    i.id,
    i.name,
    coalesce(t.total, 0)::numeric,
    coalesce(b.quantity_on_hand, 0)::numeric,
    (coalesce(t.total, 0) - coalesce(b.quantity_on_hand, 0))::numeric
  from raw_items i
  left join totals t on t.item_id = i.id
  left join raw_stock_balances b on b.item_id = i.id
  order by i.name
$$;

-- Atomic failure counter so concurrent wrong PINs cannot under-count.
create or replace function record_pin_failure(
  p_key text,
  p_max integer,
  p_lock_minutes integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_failures integer;
  v_first timestamptz;
  v_locked timestamptz;
begin
  insert into auth_pin_attempts (key, failures, first_failed_at, updated_at)
  values (p_key, 0, now(), now())
  on conflict (key) do nothing;

  select failures, first_failed_at, locked_until
  into v_failures, v_first, v_locked
  from auth_pin_attempts
  where key = p_key
  for update;

  if v_locked is not null and v_locked <= now() then
    v_failures := 0;
    v_first := now();
    v_locked := null;
  end if;

  v_failures := v_failures + 1;
  if v_failures >= p_max then
    v_locked := now() + make_interval(mins => p_lock_minutes);
  end if;

  update auth_pin_attempts
  set failures = v_failures,
      first_failed_at = v_first,
      locked_until = v_locked,
      updated_at = now()
  where key = p_key;
end $$;

-- ---------------------------------------------------------------- grants
revoke all on function save_raw_item(uuid, jsonb, uuid, text) from public;
revoke all on function deactivate_raw_item(uuid, uuid, text) from public;
revoke all on function save_raw_supplier(uuid, jsonb, uuid, text) from public;
revoke all on function update_app_user(uuid, jsonb, uuid, text) from public;
revoke all on function run_retention(integer, integer, integer) from public, anon, authenticated;
revoke all on function record_pin_failure(text, integer, integer) from public, anon, authenticated;
-- Recreated as SECURITY DEFINER above; only the server may call it.
revoke all on function reconcile_stock() from public, anon, authenticated;

grant execute on function save_raw_item(uuid, jsonb, uuid, text) to service_role;
grant execute on function deactivate_raw_item(uuid, uuid, text) to service_role;
grant execute on function save_raw_supplier(uuid, jsonb, uuid, text) to service_role;
grant execute on function update_app_user(uuid, jsonb, uuid, text) to service_role;
grant execute on function run_retention(integer, integer, integer) to service_role;
grant execute on function record_pin_failure(text, integer, integer) to service_role;
grant execute on function reconcile_stock() to service_role;

comment on function run_retention(integer, integer, integer) is
  'Deletes stale PIN attempts and audit rows and archives old ledger movements; run daily.';
