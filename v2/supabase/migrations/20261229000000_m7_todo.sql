-- Haushalt · Supabase-Migration M7 (To-do-Liste)
-- Erzeugt aus db/m7.sql, db/server_m7.sql, nicht von Hand ändern.
-- Einspielen: Supabase → SQL Editor → diesen Inhalt einfügen → Run (oder: supabase db push)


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


-- =====================================================================
--  M7 · nur auf dem Server: Stempel, Löschprotokoll und Zugriffsschutz für die To-do-Liste
-- =====================================================================
do $$
declare t record;
begin
  for t in select s.name, s.pk from sync_tables() s
            where not exists (select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid
                               where c.relname = s.name and g.tgname = 't_stamp') loop
    execute format('create trigger t_stamp before insert on %I for each row execute function sync_stamp()', t.name);
    execute format('create trigger t_tombstone after delete on %I for each row execute function sync_record_delete(%L)', t.name, t.pk);
  end loop;
end $$;

-- Neue Tabelle: nur der eigene Haushalt (wie in server.sql für alle Tabellen von M1)
alter table todo_item enable row level security;
create policy hh_all on todo_item for all to authenticated
  using (household_id in (select auth_households())) with check (household_id in (select auth_households()));
grant select, insert, update, delete on todo_item to authenticated;

-- Stand der Server-Datenbank (siehe server_m2.sql)
create or replace function app_schema_version() returns int language sql stable as $$ select 7 $$;
grant execute on function app_schema_version() to authenticated;
