import type { Uebertrag } from "./budget";

/** Abfragen für Budget und Auswertung (Ausbau von M5). Sie lesen nur; die Zahlen prüft db/tests/auswertung.test.ts.
 *  Ein Monat steht überall als sein erster Tag: «2026-12-01». */

/** Trifft das Budget b diese Kosten v? Dieselbe Regel wie budget_spent() in db/schema.sql; Kosten mit einem Sparziel
 *  belasten das Sparziel. */
const PASST = `(case when b.scope = 'person' then v.person_id = b.person_id else v.cost_account_id = b.account_id end)
     and (b.life_area_id is null or v.life_area_id = b.life_area_id)
     and (b.category_id is null or v.category_id = b.category_id or v.category_parent_id = b.category_id)`;
const OHNE_SPARZIEL = `not exists (select 1 from sinking_fund f where f.closed_at is null and f.household_id = v.household_id
                      and f.category_id = v.category_id and f.cost_account_id = v.cost_account_id)`;
/** Gebuchte Fixkosten erkennt man an der Rechnung mit ihrem Namen (fixkostBuchen in budget.ts) */
const OHNE_FIXKOSTEN = `not exists (select 1 from transaction_header h join line_item l on l.id = v.line_item_id join fixed_cost f on f.household_id = h.household_id and f.name = l.raw_text
                       where h.id = v.transaction_id and h.kind = 'bill')`;

// ---------- Budgets eines Monats: Soll, Ist, Rest ----------
export interface BudgetZeile {
  id: string; name: string; scope: "person" | "account"; person_id: string | null; person: string | null; account_id: string | null; konto: string | null;
  life_area_id: string | null; bereich: string | null; category_id: string | null; kategorie: string | null; monthly_amount: string; rollover_mode: Uebertrag;
  valid_from: string; valid_to: string | null;
  /** null: in diesem Monat gibt es das Budget (noch) nicht */
  soll: string | null; uebertrag: string | null; ist: string | null;
  /** nur im laufenden Monat */
  remaining_days: number | null; safe_per_day: string | null; left_today: string | null;
}
/** $1 Haushalt, $2 heute, $3 Monat */
export const BUDGETS_SQL = `
  select b.id, b.name, b.scope::text, b.person_id, p.display_name as person, b.account_id, a.name as konto, b.life_area_id, la.name as bereich,
         b.category_id, c.name as kategorie, b.monthly_amount::text, b.rollover_mode::text, b.valid_from::text, b.valid_to::text,
         m.available::text as soll, m.rollover_in::text as uebertrag, m.spent::text as ist, s.remaining_days, s.safe_per_day::text, s.left_today::text
    from variable_budget b
    left join person p on p.id = b.person_id left join account a on a.id = b.account_id
    left join life_area la on la.id = b.life_area_id left join category c on c.id = b.category_id
    left join lateral (select * from budget_months(b.id, ($3::date + interval '1 month - 1 day')::date) x where x.month = $3::date) m on true
    left join budget_status($1, $2::date) s on s.budget_id = b.id and date_trunc('month', $2::date) = $3::date
   where b.household_id = $1 order by m.month is null, p.sort nulls last, b.name`;

/** Die letzten Monate eines Budgets, der neuste zuerst. $1 Budget, $2 bis zu diesem Monat, $3 Anzahl */
export const VERLAUF_SQL = `
  select to_char(month, 'YYYY-MM') as monat, available::float8 as soll, spent::float8 as ist
    from budget_months($1, ($2::date + interval '1 month - 1 day')::date) order by month desc limit $3`;

/** Die grössten Ausgaben, die ein Budget in einem Monat belasten. $1 Budget, $2 Monat */
export const GROESSTE_SQL = `
  select v.transaction_id as id, v.budget_date::text as tag, coalesce(l.name, min(li.raw_text)) as wo, sum(v.amount_base)::text as betrag
    from variable_budget b join v_allocation v on v.household_id = b.household_id
    join transaction_header h on h.id = v.transaction_id left join merchant l on l.id = h.merchant_id join line_item li on li.id = v.line_item_id
   where b.id = $1 and v.budget_date >= $2::date and v.budget_date < $2::date + interval '1 month' and ${PASST} and ${OHNE_SPARZIEL}
   group by v.transaction_id, v.budget_date, l.name order by sum(v.amount_base) desc, v.budget_date desc limit 5`;

/** Wofür schon Geld ausgegeben wurde, ohne dass es ein Budget, ein Sparziel oder eine Fixkost dafür gibt. $1 Haushalt, $2 Monat */
export interface OhneBudget { person_id: string; person: string; category_id: string | null; name: string; betrag: string }
export const OHNE_BUDGET_SQL = `
  select v.person_id, p.display_name as person, v.category_id, coalesce(c.name, 'Ohne Kategorie') as name, sum(v.amount_base)::text as betrag
    from v_allocation v join person p on p.id = v.person_id left join category c on c.id = v.category_id
   where v.household_id = $1 and v.budget_date >= $2::date and v.budget_date < $2::date + interval '1 month'
     and not exists (select 1 from variable_budget b where b.household_id = v.household_id and b.valid_from < $2::date + interval '1 month'
                        and coalesce(b.valid_to, 'infinity'::date) >= $2::date and ${PASST})
     and ${OHNE_SPARZIEL} and ${OHNE_FIXKOSTEN}
   group by v.person_id, p.display_name, p.sort, v.category_id, c.name having sum(v.amount_base) > 0
   order by sum(v.amount_base) desc, c.name, p.sort limit 5`;

// ---------- Wohin das Geld geht ----------
export interface BereichZeile { name: string; betrag: number; schnitt: number | null }
/** Ausgaben pro Lebensbereich in einem Monat und im Schnitt der drei Monate davor; Monate vor dem ersten Beleg zählen
 *  nicht mit. $1 Haushalt, $2 Monat, $3 Personen */
export const BEREICHE_SQL = `
  with n as (select count(distinct date_trunc('month', budget_date)) as monate from v_allocation
              where household_id = $1 and budget_date >= $2::date - interval '3 months' and budget_date < $2::date)
  select coalesce(la.name, 'Ohne Bereich') as name, coalesce(sum(v.amount_base) filter (where v.budget_date >= $2::date), 0)::float8 as betrag,
         (coalesce(sum(v.amount_base) filter (where v.budget_date < $2::date), 0) / nullif((select monate from n), 0))::float8 as schnitt
    from v_allocation v left join life_area la on la.id = v.life_area_id
   where v.household_id = $1 and v.person_id = any($3::uuid[]) and v.budget_date >= $2::date - interval '3 months' and v.budget_date < $2::date + interval '1 month'
   group by la.id, la.name order by 2 desc, 1`;

// ---------- Wie lange reicht das Geld? ----------
export interface Grundlage { konten: number; einnahmen: number; schnitt: number | null; monate: number; bisher: number }
/** Startwerte für die Regler: Stand der echten Konten (Anteil der Personen), Nettolöhne, Ausgaben ohne Fixkosten im Schnitt
 *  der letzten drei ganzen Monate. $1 Haushalt, $2 heute, $3 Personen */
export const GRUNDLAGE_SQL = `
  with aus as (
    select date_trunc('month', v.budget_date) as monat, sum(v.amount_base) as betrag from v_allocation v
     where v.household_id = $1 and v.person_id = any($3::uuid[]) and v.budget_date <= $2::date
       and v.budget_date >= date_trunc('month', $2::date) - interval '3 months' and ${OHNE_FIXKOSTEN} group by 1)
  select (select coalesce(sum(round(b.balance * o.share, 2)), 0)::float8 from v_account_balance b join account_owner o on o.account_id = b.account_id
           where b.household_id = $1 and b.status = 'active' and o.person_id = any($3::uuid[])) as konten,
         (select coalesce(sum(x.net_monthly), 0)::float8 from (select distinct on (i.person_id) i.net_monthly from person_income i
           where i.household_id = $1 and i.person_id = any($3::uuid[]) and i.valid_from <= $2::date order by i.person_id, i.valid_from desc) x) as einnahmen,
         (select avg(betrag)::float8 from aus where monat < date_trunc('month', $2::date)) as schnitt,
         (select count(*)::int from aus where monat < date_trunc('month', $2::date)) as monate,
         (select coalesce(sum(betrag), 0)::float8 from aus where monat = date_trunc('month', $2::date)) as bisher`;

/** Laufende Fixkosten mit dem Anteil der Personen. $1 Haushalt, $2 heute, $3 Personen */
export const FIX_ANTEIL_SQL = `
  select f.name, (f.amount * sum(o.share))::float8 as betrag, naechste_faelligkeit(f.next_due_date, f.frequency, $2::date)::text as naechste, f.frequency::text as haeufigkeit,
         (f.amount * frequency_per_month(f.frequency) * sum(o.share))::float8 as monatlich
    from fixed_cost f join account_owner o on o.account_id = f.cost_account_id
   where f.household_id = $1 and f.is_active and o.person_id = any($3::uuid[]) group by f.id order by f.name`;
