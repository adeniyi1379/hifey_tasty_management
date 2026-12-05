-- Hifeh Tasty Kitchen — v1.3 transaction functions
-- Every stock mutation runs here as ONE atomic transaction. This is what makes
-- "negative inventory is impossible" true even under concurrent managers.
-- Executable only by the service_role used by Vercel Route Handlers.

-- Reference numbers use the WAT business date (v1.3 D11 + D3).
create or replace function next_reference(p_prefix text) returns text
language plpgsql as $$
declare
  d date := (current_timestamp at time zone 'Africa/Lagos')::date;
  n bigint;
begin
  insert into reference_counters (prefix, day, last_value)
  values (p_prefix, d, 1)
  on conflict (prefix, day) do update set last_value = reference_counters.last_value + 1
  returning last_value into n;
  return p_prefix || '-' || to_char(d, 'YYYYMMDD') || '-' || lpad(n::text, 4, '0');
end $$;

-- ---------------------------------------------------------------- receipts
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

  insert into raw_receipts (reference_no, received_at, supplier_id, received_by, notes)
  values (v_ref, p_received_at, p_supplier_id, p_received_by, p_notes)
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
      balance_before, balance_after, reference_no, actor, reason
    ) values (
      p_received_at, 'receipt', v_item.item_id, v_item.qty,
      (select unit from raw_items where id = v_item.item_id),
      v_balance, v_after, v_ref, p_received_by, coalesce(v_item.notes, '')
    );
  end loop;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'receipt_saved', 'raw_receipt', v_receipt_id,
          jsonb_build_object('reference_no', v_ref));
  return v_ref;
end $$;

-- ---------------------------------------------------------------- releases
-- D1: multi-item, all-or-nothing. Locks every item in deterministic id order.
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
      balance_before, balance_after, reference_no, actor, authorizer, reason
    ) values (
      now(), 'release', v_line.item_id, -v_line.quantity, v_line.unit,
      v_balance, v_after, v_release.reference_no, v_release.issued_by,
      p_manager, v_release.reason
    );
  end loop;

  update raw_releases
  set status = 'authorized', authorized_by_manager = p_manager, authorized_at = now()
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
  set status = 'rejected', rejected_by_manager = p_manager, rejected_at = now(),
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
  set status = 'cancelled', cancelled_by = p_actor, cancelled_at = now()
  where id = p_release_id and status = 'pending';
  if not found then raise exception 'Release already decided' using errcode = 'P0002'; end if;
  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'release_cancelled', 'raw_release', p_release_id,
          jsonb_build_object('reference_no', v_ref));
end $$;

-- ---------------------------------------------------------------- adjustments (D4)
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
      authorized_by_manager = p_manager, authorized_at = now()
  where id = p_adjustment_id;

  insert into raw_stock_ledger (
    occurred_at, movement_type, item_id, quantity_change, unit,
    balance_before, balance_after, reference_no, actor, authorizer, reason
  ) values (
    now(), 'adjustment', v_adj.item_id, v_adj.quantity_change, v_adj.unit,
    v_balance, v_after, v_adj.reference_no, p_manager, p_manager, v_adj.reason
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
  set status = 'rejected', rejected_by_manager = p_manager, rejected_at = now(),
      rejection_reason = p_reason
  where id = p_adjustment_id and status = 'pending';
  if not found then raise exception 'Adjustment already decided' using errcode = 'P0002'; end if;
  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'stock_adjustment_rejected', 'raw_adjustment', p_adjustment_id,
          jsonb_build_object('reference_no', v_ref, 'reason', p_reason));
end $$;

-- ---------------------------------------------------------------- creation (D1, D4)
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
    reference_no, requested_at, status, requested_by, issued_by, collected_by, reason
  ) values (v_ref, now(), 'pending', p_requested_by, p_issued_by, p_collected_by, p_reason)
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
    reference_no, item_id, quantity_change, unit, reason, status, requested_by, balance_before
  )
  select v_ref, p_item_id, p_quantity_change, i.unit, p_reason, 'pending', p_requested_by,
         coalesce(b.quantity_on_hand, 0)
  from raw_items i
  left join raw_stock_balances b on b.item_id = i.id
  where i.id = p_item_id
  returning id into v_id;

  insert into app_audit_log (actor_user_id, actor_role, action, entity_type, entity_id, details)
  values (p_actor_id, p_actor_role, 'stock_adjustment_requested', 'raw_adjustment', v_id,
          jsonb_build_object('reference_no', v_ref, 'change', p_quantity_change));
  return v_ref;
end $$;

-- ---------------------------------------------------------------- reconciliation (D5)
create or replace function reconcile_stock()
returns table (item_id uuid, item_name text, ledger_balance numeric, recorded_balance numeric, difference numeric)
language sql stable as $$
  select
    i.id,
    i.name,
    coalesce((select sum(l.quantity_change) from raw_stock_ledger l where l.item_id = i.id), 0),
    coalesce(b.quantity_on_hand, 0),
    coalesce((select sum(l.quantity_change) from raw_stock_ledger l where l.item_id = i.id), 0)
      - coalesce(b.quantity_on_hand, 0)
  from raw_items i
  left join raw_stock_balances b on b.item_id = i.id
  order by i.name
$$;

-- Only the server-side service role may invoke mutating functions.
revoke all on function next_reference(text) from public;
revoke all on function receive_stock(jsonb, uuid, text, timestamptz, text, uuid, text) from public;
revoke all on function authorize_release(uuid, text, uuid, text) from public;
revoke all on function reject_release(uuid, text, text, uuid, text) from public;
revoke all on function cancel_release(uuid, text, uuid, text) from public;
revoke all on function authorize_adjustment(uuid, text, uuid, text) from public;
revoke all on function reject_adjustment(uuid, text, text, uuid, text) from public;

grant execute on function next_reference(text) to service_role;
grant execute on function receive_stock(jsonb, uuid, text, timestamptz, text, uuid, text) to service_role;
grant execute on function authorize_release(uuid, text, uuid, text) to service_role;
grant execute on function reject_release(uuid, text, text, uuid, text) to service_role;
grant execute on function cancel_release(uuid, text, uuid, text) to service_role;
grant execute on function authorize_adjustment(uuid, text, uuid, text) to service_role;
grant execute on function reject_adjustment(uuid, text, text, uuid, text) to service_role;

revoke all on function create_release(jsonb, text, text, text, text, uuid, text) from public;
revoke all on function create_adjustment(uuid, numeric, text, text, uuid, text) from public;
grant execute on function create_release(jsonb, text, text, text, text, uuid, text) to service_role;
grant execute on function create_adjustment(uuid, numeric, text, text, uuid, text) to service_role;

grant execute on function reconcile_stock() to authenticated;
