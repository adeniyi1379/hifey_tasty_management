-- Hifeh Tasty Kitchen — performance pass (0006)
-- Adds supporting indexes for the bounded/paged reads and a single SQL RPC
-- that aggregates the sales dashboard in Postgres instead of in Node.
-- Apply once: supabase db push  (or paste into the Supabase SQL editor).

-- ---------------------------------------------------------------- POS indexes
-- Partial indexes keep the paid-order scans and breakdowns cheap as the POS
-- mirror grows. The POS writes TEXT timestamps, so lexicographic order is time.
create index if not exists idx_orders_paid_created
  on orders (created_at desc)
  where status = 'paid';

create index if not exists idx_orders_paid_user
  on orders (user_id)
  where status = 'paid';

create index if not exists idx_order_lines_dish_order
  on order_lines (order_id, item_id)
  where is_component = 0;

create index if not exists idx_order_lines_dish_item
  on order_lines (item_id, order_id)
  where is_component = 0;

-- ---------------------------------------------------------------- app indexes
-- History screens read newest-first with a bounded page, so index the sort
-- column (and the common status filter) on each table.
create index if not exists idx_raw_receipts_received_at
  on raw_receipts (received_at desc);

create index if not exists idx_raw_releases_requested_at
  on raw_releases (requested_at desc);

create index if not exists idx_raw_releases_status_requested
  on raw_releases (status, requested_at desc);

create index if not exists idx_raw_adjustments_created_at
  on raw_adjustments (created_at desc);

create index if not exists idx_raw_adjustments_status_created
  on raw_adjustments (status, created_at desc);

create index if not exists idx_app_audit_created_at
  on app_audit_log (created_at desc);

create index if not exists idx_app_audit_action_created
  on app_audit_log (action, created_at desc);

create index if not exists idx_raw_ledger_occurred_at
  on raw_stock_ledger (occurred_at desc);

create index if not exists idx_raw_ledger_item_occurred
  on raw_stock_ledger (item_id, occurred_at desc);

-- ---------------------------------------------------------------- dashboard RPC
-- One round trip returns every dashboard figure:
--   totals, items sold, payment / cashier / category / top-item breakdowns and
--   the freshest POS write. Cashier totals include cash / transfer / card splits
--   so each cashier's revenue is visible by payment method.
--   Bounds are POS TEXT timestamps or NULL for all time.
-- Security definer because it reads users.name, which is not exposed to clients.
create or replace function dashboard_summary(p_start text default null, p_end text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with scoped_orders as (
    select o.id, o.total_kobo, o.user_id,
           case
             when replace(lower(coalesce(o.payment_method, '')), '-', ' ') = 'cash' then 'cash'
             when replace(lower(coalesce(o.payment_method, '')), '-', ' ') in
               ('transfer', 'bank transfer', 'banktransfer') then 'transfer'
             when replace(lower(coalesce(o.payment_method, '')), '-', ' ') in
               ('card', 'pos', 'debit', 'credit') then 'card'
             else 'other'
           end as method_key
    from orders o
    where o.status = 'paid'
      and (p_start is null or o.created_at >= p_start)
      and (p_end is null or o.created_at < p_end)
  ),
  totals as (
    select
      coalesce(sum(total_kobo), 0)::bigint as total_kobo,
      count(*)::bigint as paid_orders
    from scoped_orders
  ),
  payments as (
    select method_key as method,
           sum(total_kobo)::bigint as total_kobo
    from scoped_orders
    group by method_key
  ),
  cashiers as (
    select coalesce(u.name, 'Unknown') as name,
           sum(so.total_kobo)::bigint as total_kobo,
           coalesce(sum(so.total_kobo) filter (where so.method_key = 'cash'), 0)::bigint as cash_kobo,
           coalesce(sum(so.total_kobo) filter (where so.method_key = 'transfer'), 0)::bigint as transfer_kobo,
           coalesce(sum(so.total_kobo) filter (where so.method_key = 'card'), 0)::bigint as card_kobo,
           coalesce(sum(so.total_kobo) filter (where so.method_key = 'other'), 0)::bigint as other_kobo
    from scoped_orders so
    left join users u on u.id = so.user_id
    group by so.user_id, coalesce(u.name, 'Unknown')
  ),
  dish_lines as (
    select ol.name_snapshot,
           ol.quantity,
           ol.line_total_kobo,
           c.name as category_name
    from order_lines ol
    join scoped_orders so on so.id = ol.order_id
    left join items i on i.id = ol.item_id
    left join categories c on c.id = i.category_id
    where ol.is_component = 0
  ),
  items_sold as (
    select coalesce(sum(quantity), 0)::bigint as quantity from dish_lines
  ),
  top_items as (
    select coalesce(name_snapshot, 'Unknown') as name, sum(quantity)::bigint as quantity
    from dish_lines
    group by coalesce(name_snapshot, 'Unknown')
    order by quantity desc
    limit 10
  ),
  category_totals as (
    select coalesce(category_name, 'Uncategorised') as name,
           sum(line_total_kobo)::bigint as total_kobo
    from dish_lines
    group by coalesce(category_name, 'Uncategorised')
    order by total_kobo desc
  ),
  last_sync as (
    select max(updated_at) as updated_at from orders
  )
  select jsonb_build_object(
    'version', 2,
    'total_kobo', (select total_kobo from totals),
    'paid_orders', (select paid_orders from totals),
    'items_sold', (select quantity from items_sold),
    'payments', coalesce(
      (select jsonb_agg(jsonb_build_object('method', method, 'total_kobo', total_kobo)
                        order by total_kobo desc)
       from payments),
      '[]'::jsonb
    ),
    'cashiers', coalesce(
      (select jsonb_agg(jsonb_build_object(
                          'name', name,
                          'total_kobo', total_kobo,
                          'cash_kobo', cash_kobo,
                          'transfer_kobo', transfer_kobo,
                          'card_kobo', card_kobo,
                          'other_kobo', other_kobo)
                        order by total_kobo desc)
       from cashiers),
      '[]'::jsonb
    ),
    'top_items', coalesce(
      (select jsonb_agg(jsonb_build_object('name', name, 'quantity', quantity)
                        order by quantity desc)
       from top_items),
      '[]'::jsonb
    ),
    'categories', coalesce(
      (select jsonb_agg(jsonb_build_object('name', name, 'total_kobo', total_kobo)
                        order by total_kobo desc)
       from category_totals),
      '[]'::jsonb
    ),
    'last_synced_at', (select updated_at from last_sync)
  );
$$;

revoke all on function dashboard_summary(text, text) from public, anon, authenticated;
grant execute on function dashboard_summary(text, text) to service_role;
