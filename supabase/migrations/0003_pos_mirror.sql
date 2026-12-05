-- Hifeh Tasty Kitchen — REAL POS mirror (supplied by owner, 2026-12-01).
-- Owner-supplied POS schema (supersedes the earlier provisional mirror).
-- Tables are created exactly as the POS backup DDL so the POS migration can
-- run unchanged.
-- The web app only READS these tables; every write stays in the POS.

-- ---------------------------------------------------------------- schema
CREATE TABLE IF NOT EXISTS users (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    role        TEXT NOT NULL CHECK (role IN ('cashier','manager','owner')),
    pin_hash    TEXT NOT NULL,
    active      BIGINT NOT NULL DEFAULT 1,
    terminal_id TEXT NOT NULL DEFAULT 'T1',
    created_at  TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS'),
    updated_at  TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS categories (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL UNIQUE,
    sort_order BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS items (
    id                  TEXT PRIMARY KEY,
    category_id         TEXT NOT NULL REFERENCES categories(id),
    name                TEXT NOT NULL,
    unit_type           TEXT NOT NULL CHECK (unit_type IN ('spoon','count')),
    unit_label          TEXT NOT NULL DEFAULT 'spoon',
    price_per_unit_kobo BIGINT NOT NULL,
    active              BIGINT NOT NULL DEFAULT 1,
    created_at          TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS'),
    updated_at          TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS'),
    track_inventory     BIGINT NOT NULL DEFAULT 1,
    stock_quantity      BIGINT NOT NULL DEFAULT 50,
    is_combo            BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
    id                 BIGINT PRIMARY KEY CHECK (id = 1),
    business_name      TEXT NOT NULL DEFAULT 'Tatsy Kitchen',
    receipt_footer     TEXT NOT NULL DEFAULT 'Thank you for dining with us!',
    vat_enabled        BIGINT NOT NULL DEFAULT 0,
    vat_rate_bp        BIGINT NOT NULL DEFAULT 750,
    vat_mode           TEXT NOT NULL DEFAULT 'inclusive' CHECK (vat_mode IN ('inclusive','added_on_top')),
    packaging_fee_kobo BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sequences (
    name  TEXT PRIMARY KEY,
    value BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
    id             TEXT PRIMARY KEY,
    order_no       TEXT NOT NULL UNIQUE,
    type           TEXT NOT NULL DEFAULT 'dine_in' CHECK (type IN ('dine_in','takeaway')),
    table_no       TEXT,
    status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','displayed','paid','void')),
    subtotal_kobo  BIGINT NOT NULL DEFAULT 0,
    vat_kobo       BIGINT NOT NULL DEFAULT 0,
    total_kobo     BIGINT NOT NULL DEFAULT 0,
    user_id        TEXT REFERENCES users(id),
    terminal_id    TEXT NOT NULL DEFAULT 'T1',
    created_at     TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS'),
    updated_at     TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS'),
    is_edit        BIGINT NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    held           BIGINT NOT NULL DEFAULT 0,
    held_at        TEXT,
    hold_reason    TEXT
);

CREATE TABLE IF NOT EXISTS order_lines (
    id              TEXT PRIMARY KEY,
    order_id        TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    item_id         TEXT NOT NULL REFERENCES items(id),
    name_snapshot   TEXT NOT NULL,
    unit_label      TEXT NOT NULL,
    quantity        BIGINT NOT NULL,
    unit_price_kobo BIGINT NOT NULL,
    line_total_kobo BIGINT NOT NULL,
    is_component    BIGINT NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS audit_log (
    id          TEXT PRIMARY KEY,
    user_id     TEXT,
    user_name   TEXT,
    terminal_id TEXT NOT NULL DEFAULT 'T1',
    action      TEXT NOT NULL,
    entity      TEXT NOT NULL DEFAULT '',
    entity_id   TEXT NOT NULL DEFAULT '',
    details     TEXT NOT NULL DEFAULT '{}',
    at          TEXT NOT NULL DEFAULT to_char(now(), 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS combo_components (
    combo_id   TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    item_id    TEXT NOT NULL REFERENCES items(id),
    quantity   BIGINT NOT NULL DEFAULT 1,
    sort_order BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (combo_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at DESC);
CREATE INDEX IF NOT EXISTS idx_items_stock ON items (track_inventory, stock_quantity);
CREATE INDEX IF NOT EXISTS idx_combo_components_item ON combo_components (item_id);
CREATE INDEX IF NOT EXISTS idx_order_lines_component ON order_lines (order_id, is_component);
CREATE INDEX IF NOT EXISTS idx_orders_held ON orders (held, user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders (status, created_at DESC);

-- ---------------------------------------------------------------- RLS
-- Web app reads through the service role in Route Handlers. Direct client
-- reads are restricted; users.pin_hash and POS audit_log are never exposed.
alter table users enable row level security;
alter table categories enable row level security;
alter table items enable row level security;
alter table settings enable row level security;
alter table sequences enable row level security;
alter table orders enable row level security;
alter table order_lines enable row level security;
alter table audit_log enable row level security;
alter table combo_components enable row level security;

do $$
declare
  t text;
begin
  for t in select unnest(array['orders','order_lines','items','categories','combo_components']) loop
    execute format('drop policy if exists pos_web_read on %I', t);
    execute format(
      'create policy pos_web_read on %I for select to authenticated using (current_app_role() in (''owner'',''manager'',''storekeeper'',''auditor''))',
      t
    );
    execute format('grant select on %I to authenticated', t);
  end loop;
end $$;

-- Deliberately NOT granted to anon/authenticated: users (pin_hash), settings,
-- sequences, audit_log. The service role reads users.name for cashier reports.
-- Assumption: the POS writes through a direct Postgres/service connection.
-- If the POS instead writes with the Supabase anon/authenticated key, replace
-- these revokes with a dedicated pos_writer role + RLS policy before go-live.
revoke select on users, settings, sequences, audit_log from anon, authenticated;
revoke insert, update, delete on orders, order_lines, items, categories,
  combo_components, users, settings, sequences, audit_log from anon, authenticated;
