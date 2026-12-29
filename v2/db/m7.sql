-- =====================================================================
--  M7 · To-do-Liste: Aufgaben für den ganzen Haushalt, von Hand eintippen, auf Wunsch mit Datum, abhaken
--  Voraussetzung: M6. Läuft im Browser (v7) und auf dem Server; Unterschiede stehen in client_m7.sql und server_m7.sql.
-- =====================================================================

create table todo_item (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references household on delete cascade,
  title         text not null check (btrim(title) <> ''),
  due_on        date,                                   -- freiwillig: bis wann
  done_at       timestamptz,                            -- wann abgehakt
  added_at      timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index todo_item_household on todo_item (household_id, done_at);
create trigger t_touch before update on todo_item for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- Abgleich: immer die ganze Liste (siehe docs/UEBERGABE.md)
-- ---------------------------------------------------------------------
create or replace function sync_tables() returns table (ord int, name text, pk text)
language sql immutable as $$
  values (1, 'household', 'id'), (2, 'household_member', 'id'), (3, 'household_setting', 'household_id'),
         (4, 'person', 'id'), (5, 'person_income', 'id'), (6, 'account', 'id'), (7, 'account_owner', 'id'),
         (8, 'life_area', 'id'), (9, 'category', 'id'), (10, 'payment_method', 'id'),
         (11, 'merchant', 'id'), (12, 'master_product', 'id'), (13, 'merchant_product', 'id'), (14, 'receipt_alias_mapping', 'id'),
         (15, 'attachment', 'id'), (16, 'transaction_header', 'id'), (17, 'line_item', 'id'),
         (18, 'line_item_discount', 'id'), (19, 'transaction_payment', 'id'),
         (20, 'standing_order', 'id'), (21, 'transfer', 'id'),
         (22, 'shelf_price', 'id'), (23, 'price_alert_seen', 'id'),
         (24, 'contract', 'id'), (25, 'fixed_cost', 'id'), (26, 'variable_budget', 'id'),
         (27, 'sinking_fund', 'id'), (28, 'sinking_fund_entry', 'id'),
         (29, 'shopping_list', 'id'), (30, 'shopping_list_item', 'id'),
         (31, 'todo_item', 'id')
$$;
