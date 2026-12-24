-- Haushalt · Supabase-Migration M6 (Einkaufsliste)
-- Erzeugt aus db/m6.sql, db/server_m6.sql, nicht von Hand ändern.
-- Einspielen: Supabase → SQL Editor → diesen Inhalt einfügen → Run (oder: supabase db push)


-- =====================================================================
--  M6 · Einkaufsliste: von Hand eintippen und abhaken, eine Liste für den ganzen Haushalt
--  Voraussetzung: M5. Läuft im Browser (v6) und auf dem Server; Unterschiede stehen in client_m6.sql und server_m6.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Einträge mit eigenem Text; das Produkt ist freiwillig (für den Preis)
-- ---------------------------------------------------------------------
alter table shopping_list      add column updated_at timestamptz not null default now();
alter table shopping_list_item add column updated_at timestamptz not null default now(),
                               add column household_id uuid references household on delete cascade,
                               add column name text;
update shopping_list_item i set household_id = l.household_id, name = p.name
  from shopping_list l, master_product p where l.id = i.list_id and p.id = i.master_product_id;
alter table shopping_list_item alter column household_id set not null,
                               alter column name set not null,
                               alter column master_product_id drop not null,
                               add constraint shopping_list_item_name_check check (btrim(name) <> '');

create trigger t_touch before update on shopping_list      for each row execute function touch_updated_at();
create trigger t_touch before update on shopping_list_item for each row execute function touch_updated_at();

-- Die eine Liste des Haushalts. Die ID ergibt sich aus dem Haushalt: legen beide Handys sie ohne Netz an, ist es dieselbe.
create function einkaufsliste(p_household uuid) returns uuid language sql immutable as $$
  select stabile_id('einkaufsliste', p_household::text)
$$;

-- ---------------------------------------------------------------------
-- 2. Fixkosten, die Abos sind (für die Übersicht der Abos)
-- ---------------------------------------------------------------------
alter table fixed_cost add column is_subscription boolean not null default false;

-- ---------------------------------------------------------------------
-- 3. Abgleich: die Liste vor ihren Einträgen (immer die ganze Liste, siehe docs/UEBERGABE.md)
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
         (29, 'shopping_list', 'id'), (30, 'shopping_list_item', 'id')
$$;


-- =====================================================================
--  M6 · nur auf dem Server: Stempel, Löschprotokoll und Zugriffsschutz für die Einkaufsliste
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

-- Einträge haben jetzt household_id: einfache Regel statt Umweg über die Liste
drop policy hh_all on shopping_list_item;
create policy hh_all on shopping_list_item for all to authenticated
  using (household_id in (select auth_households())) with check (household_id in (select auth_households()));

-- Stand der Server-Datenbank (siehe server_m2.sql)
create or replace function app_schema_version() returns int language sql stable as $$ select 6 $$;
grant execute on function app_schema_version() to authenticated;
