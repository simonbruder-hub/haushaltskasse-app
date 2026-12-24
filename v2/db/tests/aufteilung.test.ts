import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import type { Db } from "../../src/db/types";
import { aufteilung } from "../../src/lib/aufteilung";
import { belegSpeichern, type Beleg } from "../../src/lib/belege";
import { KONTEN_SQL, type Konto } from "../../src/lib/data";
import { handy } from "./hilfe";

/** Die Vorschau («Wer trägt was») muss auf den Rappen zeigen, was die Datenbank danach bucht */
const H = randomUUID();
let d: Db, konten: Konto[], noah: string, lea: string;
const konto = (name: string) => konten.find((k) => k.name === name)!.id;

/** Zufall mit festem Anfang, damit jeder Lauf dieselben Belege prüft */
let saat = 20261224;
const zufall = (n: number) => { saat = (saat * 1103515245 + 12345) % 2147483648; return Math.floor((saat / 2147483648) * n); };
const betrag = (bis: number) => (1 + zufall(bis * 100)) / 100;

async function gebucht(b: Beleg) {
  const id = await belegSpeichern(d, b);
  const { rows } = await d.query<{ person_id: string; paid: string; share: string }>(`select person_id, paid::text, share::text from v_txn_effect where transaction_id = $1`, [id]);
  return Object.fromEntries(rows.map((r) => [r.person_id, { anteil: Number(r.share), bezahlt: Number(r.paid) }]));
}
function vorschau(b: Beleg) {
  const r = aufteilung(b, konten);
  return Object.fromEntries([noah, lea].map((p) => [p, { anteil: (r[p]?.anteil ?? 0) + 0, bezahlt: (r[p]?.bezahlt ?? 0) + 0 }]));
}

describe("Vorschau der Aufteilung", () => {
  beforeAll(async () => {
    d = await handy();
    await d.query(`select seed_household($1, 'Test', 'Noah', 'Lea')`, [H]);
    konten = (await d.query<Konto>(KONTEN_SQL, [H])).rows;
    [noah, lea] = (await d.query<{ id: string }>(`select id from person where household_id = $1 order by sort`, [H])).rows.map((r) => r.id);
    // Ein gemeinsamer Topf mit ungleichen Anteilen
    const id = randomUUID();
    await d.query(`insert into account (id, household_id, name, kind, status) values ($1, $2, 'Auto', 'zweck', 'virtual')`, [id, H]);
    await d.query(`insert into account_owner (id, household_id, account_id, person_id, share) values ($1, $2, $3, $4, 0.65), ($5, $2, $3, $6, 0.35)`, [randomUUID(), H, id, noah, randomUUID(), lea]);
    konten = (await d.query<Konto>(KONTEN_SQL, [H])).rows;
  });

  test("ungerade Beträge ergeben zusammen immer das Total", () => {
    const b: Beleg = { household: H, art: "purchase", datum: "2026-12-21", laden: null, total: 37.18, topf: konto("Gemeinsam Leben"), kaeufer: noah, kategorie: null,
      positionen: [3.3, 9, 2.13].map((x) => ({ text: "Ware", betrag: x, kategorie: null, topf: null })), zahlungen: [{ art: "debit_card", betrag: 37.18, konto: konto("Noah Privat") }] };
    const v = vorschau(b);
    expect(Math.round((v[noah].anteil + v[lea].anteil) * 100)).toBe(3718);
    expect(v[noah].bezahlt).toBe(37.18);
  });

  test("80 zufällige Belege: Vorschau und Buchung sind gleich", async () => {
    for (let i = 0; i < 80; i++) {
      const toepfe = [null, konto("Gemeinsam Leben"), konto("Noah Privat"), konto("Lea Privat"), konto("Auto")];
      const fremd = zufall(3) === 0;
      const positionen = Array.from({ length: zufall(7) }, () => ({ text: "Ware", betrag: betrag(40), rabatt: zufall(3) ? 0 : betrag(5), kategorie: null, topf: toepfe[zufall(5)] }));
      const summe = Math.round(positionen.reduce((s, p) => s + p.betrag, 0) * 100) / 100;
      const total = Math.round((summe + (zufall(2) || !summe ? betrag(60) : 0)) * 100) / 100;
      const gutschein = zufall(2) ? Math.min(total, betrag(15)) : 0;
      const b: Beleg = {
        household: H, art: zufall(4) ? "purchase" : "refund", datum: "2026-12-20", laden: null, total, topf: konto(["Gemeinsam Leben", "Auto"][zufall(2)]), kaeufer: noah, kategorie: null,
        waehrung: fremd ? "EUR" : "CHF", kurs: fremd ? [0.94, 0.9367, 1.0813][zufall(3)] : 1, positionen,
        zahlungen: [...(gutschein ? [{ art: "loyalty_points", betrag: gutschein, konto: null }] : []),
          { art: "debit_card", betrag: Math.round((total - gutschein) * 100) / 100, konto: konto(["Noah Privat", "Lea Privat"][zufall(2)]) }],
      };
      expect(vorschau(b), `Beleg ${i}: ${JSON.stringify(b)}`).toEqual(await gebucht(b));
    }
  });
});
