import type { Db, Queryable } from "../db/types";
import { uuid7 } from "./ids";

/** Einkaufsliste: eine pro Haushalt, jede Zeile ein Eintrag. Heisst ein Eintrag wie ein bekanntes Produkt, gehört er dazu
 *  und die Liste zeigt, wo es am günstigsten ist. */
export interface Eintrag { id: string; name: string; produkt: string | null; erledigt: number | null }   // erledigt: wann abgehakt
export const LISTE_SQL = `select id, name, master_product_id as produkt, extract(epoch from checked_at)::float8 as erledigt
  from shopping_list_item where household_id = $1 order by added_at desc, id`;

export const EINTRAG_LAENGE = 120;
/** So viele Zeilen nimmt die Liste auf einmal: schützt vor einem versehentlich eingefügten Dokument */
export const ZEILEN_HOECHSTENS = 80;

/** Aufzählungszeichen, Nummern und Häuschen am Anfang einer Zeile */
const ZEICHEN = /^(?:[-*+\u2022\u00B7\u25E6\u25AA\u2013\u2014\u2610\u2611\u2705\u2713\u2714]|\[[ xX]?\]|\d{1,2}[.)])\s+/;

/** Eingefügter Text als Einträge, einer pro Zeile. Stehen vor einem Teil der Zeilen Aufzählungszeichen, sind die übrigen
 *  Überschriften und fallen weg (so teilt das Kochbuch seinen Einkaufszettel). */
export function zeilen(text: string): string[] {
  const alle = text.split(/\r?\n/).map((z) => z.trim()).filter(Boolean);
  const mitZeichen = alle.filter((z) => ZEICHEN.test(z));
  return (mitZeichen.length ? mitZeichen : alle)
    .map((z) => z.replace(ZEICHEN, "").replace(ZEICHEN, "").replace(/\s+/g, " ").trim().slice(0, EINTRAG_LAENGE)).filter(Boolean);
}

/** Zettel aus einer anderen App von ViaTempo, zurzeit dem Kochbuch: Beide liegen unter derselben Adresse. Das Kochbuch legt
 *  { v: 1, von: "Kochbuch", zeit, zeilen: [...] } in den localStorage und öffnet diese Liste; hier wird übernommen und geleert. */
export const ZETTEL = "viatempo.einkauf";
export interface Zettel { von: string; zeilen: string[] }
export function zettelLesen(roh: string | null): Zettel | null {
  try {
    const z = JSON.parse(roh ?? "null") as { v?: unknown; von?: unknown; zeilen?: unknown } | null;
    if (z?.v !== 1 || !Array.isArray(z.zeilen)) return null;
    const namen = z.zeilen.filter((x) => typeof x === "string").map((x: string) => x.replace(/\s+/g, " ").trim().slice(0, EINTRAG_LAENGE)).filter(Boolean);
    return namen.length ? { von: typeof z.von === "string" ? z.von.slice(0, 40) : "", zeilen: namen.slice(0, ZEILEN_HOECHSTENS) } : null;
  } catch { return null; }
}

const schluessel = (name: string) => name.trim().toLocaleLowerCase("de-CH");
const PRODUKT = `(select p.id from master_product p where p.household_id = $1::uuid and p.deleted_at is null and lower(p.name) = lower($3::text) limit 1)`;

/** Einträge auf die Liste setzen, die erste Zeile zuoberst. Was schon offen darauf steht, bleibt ein Eintrag; was abgehakt
 *  war, ist wieder offen. Liefert, wie viele dazugekommen sind. */
export async function eintragen(d: Db, household: string, namen: string[]): Promise<number> {
  return d.transaction(async (tx) => {
    const { rows: [{ liste }] } = await tx.query<{ liste: string }>(`select einkaufsliste($1::uuid) as liste`, [household]);
    await tx.query(`insert into shopping_list (id, household_id) values ($1, $2) on conflict (id) do nothing`, [liste, household]);
    const { rows } = await tx.query<Eintrag>(LISTE_SQL, [household]);
    const da = new Map(rows.map((e) => [schluessel(e.name), e]));
    const jetzt = Date.now();
    let n = 0;
    for (const roh of namen) {
      const name = roh.trim(), alt = da.get(schluessel(name));
      if (!name || (alt && !alt.erledigt)) continue;
      const zeit = new Date(jetzt - n++).toISOString();
      const id = alt?.id ?? uuid7();
      if (alt) await tx.query(`update shopping_list_item set checked_at = null, added_at = $2 where id = $1`, [id, zeit]);
      else await tx.query(`insert into shopping_list_item (household_id, id, name, list_id, added_at, master_product_id) values ($1::uuid, $2, $3::text, $4, $5, ${PRODUKT})`, [household, id, name, liste, zeit]);
      da.set(schluessel(name), { id, name, produkt: null, erledigt: null });
    }
    return n;
  });
}

export const abhaken = (d: Queryable, id: string, an: boolean) =>
  d.query(`update shopping_list_item set checked_at = case when $2 then now() end where id = $1`, [id, an]);

export async function umbenennen(d: Queryable, household: string, id: string, name: string) {
  if (!name.trim()) throw new Error("Bitte einen Text eingeben.");
  await d.query(`update shopping_list_item set name = $3::text, master_product_id = ${PRODUKT} where id = $2 and household_id = $1::uuid`, [household, id, name.trim().slice(0, EINTRAG_LAENGE)]);
}

export const entfernen = (d: Queryable, id: string) => d.query(`delete from shopping_list_item where id = $1`, [id]);
export const erledigteEntfernen = (d: Queryable, household: string) =>
  d.query(`delete from shopping_list_item where household_id = $1 and checked_at is not null`, [household]);
