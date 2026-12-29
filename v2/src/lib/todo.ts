import type { Db, Queryable } from "../db/types";
import { kurzDatum, lokal } from "./format";
import { uuid7 } from "./ids";

/** To-do-Liste: eine pro Haushalt, gemeinsam für alle. Ein Eintrag hat einen Text und auf Wunsch ein Datum (bis wann).
 *  Offen zuerst, was ein Datum hat (das früheste zuoberst), dann der Rest, der neueste zuoberst. */
export interface Aufgabe { id: string; titel: string; bis: string | null; erledigt: number | null }   // erledigt: wann abgehakt
export const TODO_SQL = `select id, title as titel, due_on::text as bis, extract(epoch from done_at)::float8 as erledigt
  from todo_item where household_id = $1 order by due_on nulls last, added_at desc, id`;

export const TITEL_LAENGE = 160;

const schluessel = (t: string) => t.replace(/\s+/g, " ").trim().toLocaleLowerCase("de-CH");
const sauber = (t: string) => t.replace(/\s+/g, " ").trim().slice(0, TITEL_LAENGE);
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const tag = (bis: string | null | undefined) => (bis && DATUM.test(bis) ? bis : null);

/** Neue Aufgabe zuoberst. Steht derselbe Text schon offen auf der Liste, bleibt es eine Aufgabe (ein neues Datum gilt);
 *  war er abgehakt, ist er wieder offen. Liefert, ob etwas dazugekommen ist. */
export async function eintragen(d: Db, household: string, titel: string, bis?: string | null): Promise<boolean> {
  const text = sauber(titel);
  if (!text) throw new Error("Bitte einen Text eingeben.");
  return d.transaction(async (tx) => {
    const { rows } = await tx.query<Aufgabe>(TODO_SQL, [household]);
    const alt = rows.find((a) => schluessel(a.titel) === schluessel(text));
    if (alt && !alt.erledigt) {
      if (tag(bis)) await tx.query(`update todo_item set due_on = $2::date where id = $1`, [alt.id, tag(bis)]);
      return false;
    }
    if (alt) await tx.query(`update todo_item set done_at = null, added_at = now(), due_on = $2::date where id = $1`, [alt.id, tag(bis)]);
    else await tx.query(`insert into todo_item (id, household_id, title, due_on) values ($1, $2::uuid, $3::text, $4::date)`, [uuid7(), household, text, tag(bis)]);
    return true;
  });
}

export const abhaken = (d: Queryable, id: string, an: boolean) =>
  d.query(`update todo_item set done_at = case when $2 then now() end where id = $1`, [id, an]);

export async function aendern(d: Queryable, household: string, id: string, titel: string, bis: string | null) {
  const text = sauber(titel);
  if (!text) throw new Error("Bitte einen Text eingeben.");
  await d.query(`update todo_item set title = $3::text, due_on = $4::date where id = $2 and household_id = $1::uuid`, [household, id, text, tag(bis)]);
}

export const entfernen = (d: Queryable, id: string) => d.query(`delete from todo_item where id = $1`, [id]);
export const erledigteEntfernen = (d: Queryable, household: string) =>
  d.query(`delete from todo_item where household_id = $1 and done_at is not null`, [household]);

/** Wie dringend: vorbei, heute, morgen oder später (ohne Datum: null). heute als «JJJJ-MM-TT». */
export type Stufe = "vorbei" | "heute" | "morgen" | "spaeter";
export function stufe(bis: string | null, heute: string): Stufe | null {
  if (!tag(bis)) return null;
  const tage = Math.round((lokal(bis!).getTime() - lokal(heute).getTime()) / 86_400_000);
  return tage < 0 ? "vorbei" : tage === 0 ? "heute" : tage === 1 ? "morgen" : "spaeter";
}

/** Text zum Datum: «heute», «morgen», «fällig seit Mo., 28. Dez.» oder «bis Fr., 1. Jan.» */
export function wann(bis: string | null, heute: string): string {
  const s = stufe(bis, heute);
  if (!s) return "";
  return s === "heute" ? "heute" : s === "morgen" ? "morgen" : `${s === "vorbei" ? "fällig seit" : "bis"} ${kurzDatum(bis!)}`;
}
