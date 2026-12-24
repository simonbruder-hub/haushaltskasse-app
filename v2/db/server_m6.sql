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
