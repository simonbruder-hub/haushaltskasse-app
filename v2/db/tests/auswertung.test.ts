import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import type { Db } from "../../src/db/types";
import { BEREICHE_SQL, BUDGETS_SQL, FIX_ANTEIL_SQL, GROESSTE_SQL, GRUNDLAGE_SQL, OHNE_BUDGET_SQL, VERLAUF_SQL, type BereichZeile, type BudgetZeile, type Grundlage, type OhneBudget } from "../../src/lib/auswertung";
import { belegSpeichern } from "../../src/lib/belege";
import { budgetSpeichern, fixkostBuchen, fixkostSpeichern } from "../../src/lib/budget";
import { reichweite, type FixZahlung } from "../../src/lib/planung";
import { handy } from "./hilfe";

// Budget und Auswertung: Soll, Ist, Rest, Verlauf, Bereiche, Reichweite. Alles erfunden und von Hand nachgerechnet.
const MIGROS = "00000000-0000-4000-8000-000000000001", HEUTE = "2026-12-24", H = randomUUID();
let d: Db;
const alle = async <T>(sql: string, p: unknown[]) => (await d.query<T>(sql, p)).rows;
const id = async (tabelle: string, spalte: string, name: string) => (await alle<{ id: string }>(`select id from ${tabelle} where household_id = $1 and ${spalte} = $2`, [H, name]))[0].id;
let noah = "", lea = "", leben = "", privat = "", lebensmittel = "", restaurant = "", budget = "", zeitung = "";

async function kauf(datum: string, betrag: number, kategorie: string, topf: string) {
  await belegSpeichern(d, { household: H, art: "purchase", datum, laden: MIGROS, total: betrag, topf, kaeufer: noah, kategorie,
    positionen: [{ text: "Einkauf", betrag, kategorie, topf: null }], zahlungen: [{ art: "debit_card", betrag, konto: privat }] });
}

beforeAll(async () => {
  d = await handy();
  await d.query(`select seed_household($1, 'Test', 'Noah', 'Lea', '2026-10-01')`, [H]);
  [noah, lea] = [await id("person", "display_name", "Noah"), await id("person", "display_name", "Lea")];
  [leben, privat] = [await id("account", "name", "Gemeinsam Leben"), await id("account", "name", "Noah Privat")];
  [lebensmittel, restaurant] = [await id("category", "name", "Lebensmittel"), await id("category", "name", "Restaurant")];
  await d.query(`update account set opening_balance = 5000 where id = $1`, [privat]);
  await d.query(`insert into person_income (household_id, person_id, net_monthly, valid_from) values ($1, $2, 4000, '2026-01-01'), ($1, $2, 4200, '2026-12-01'), ($1, $3, 3500, '2026-01-01')`, [H, noah, lea]);
  budget = await budgetSpeichern(d, { household: H, name: "Lebensmittel Noah", scope: "person", person: noah, account: null, bereich: null, kategorie: lebensmittel, betrag: 300, uebertrag: "surplus_only", von: "2026-10-01", bis: null });
  // Gemeinsam: die Hälfte trägt Noah
  await kauf("2026-10-10", 200, lebensmittel, leben);
  await kauf("2026-11-12", 700, lebensmittel, leben);
  await kauf("2026-12-05", 240, lebensmittel, leben);
  await kauf("2026-12-10", 80, restaurant, privat);
  await kauf("2026-12-12", 60, restaurant, leben);
  const wohnen = await id("life_area", "name", "Wohnen"), freizeit = await id("life_area", "name", "Freizeit");
  const fix = { household: H, kategorie: null, zahltVon: privat, klasse: "need" as const, vertrag: null, aktiv: true, abo: false };
  const miete = await fixkostSpeichern(d, { ...fix, name: "Miete", bereich: wohnen, topf: leben, betrag: 1600, haeufigkeit: "monthly", faellig: "2026-12-01" });
  await fixkostSpeichern(d, { ...fix, name: "Streaming", bereich: freizeit, topf: leben, betrag: 15.9, haeufigkeit: "monthly", faellig: "2027-01-03", klasse: "want", abo: true });
  zeitung = await fixkostSpeichern(d, { ...fix, name: "Zeitung", bereich: freizeit, topf: privat, betrag: 240, haeufigkeit: "annual", faellig: "2027-06-01", klasse: "want", abo: true });
  await fixkostSpeichern(d, { ...fix, name: "Pausiert", bereich: freizeit, topf: privat, betrag: 99, haeufigkeit: "monthly", faellig: "2027-01-01", aktiv: false });
  await fixkostBuchen(d, { fixkost: miete, datum: "2026-12-01", betrag: 1600, kaeufer: noah });
});

describe("Budgets eines Monats", () => {
  const monat = async (m: string) => (await alle<BudgetZeile>(BUDGETS_SQL, [H, HEUTE, m]))[0];
  test("Dezember: 300 plus 150 Übertrag, davon 120 ausgegeben", async () => {
    // Oktober 300 − 100 = 200 · November 300 + 200 − 350 = 150 · Dezember 300 + 150 = 450
    expect(await monat("2026-12-01")).toMatchObject({ name: "Lebensmittel Noah", person: "Noah", kategorie: "Lebensmittel", soll: "450.00", uebertrag: "150.00", ist: "120.00", remaining_days: 8, left_today: "41.25" });
  });
  test("ein vergangener Monat hat keinen Tagesbetrag, vor dem Beginn gibt es noch kein Soll", async () => {
    expect(await monat("2026-11-01")).toMatchObject({ soll: "500.00", uebertrag: "200.00", ist: "350.00", remaining_days: null, left_today: null });
    expect(await monat("2026-09-01")).toMatchObject({ soll: null, ist: null });
  });
  test("der Verlauf beginnt mit dem neusten Monat", async () => {
    expect(await alle(VERLAUF_SQL, [budget, "2026-12-01", 6])).toEqual([{ monat: "2026-12", soll: 450, ist: 120 }, { monat: "2026-11", soll: 500, ist: 350 }, { monat: "2026-10", soll: 300, ist: 100 }]);
    expect(await alle(VERLAUF_SQL, [budget, "2026-11-01", 1])).toEqual([{ monat: "2026-11", soll: 500, ist: 350 }]);
  });
  test("die grössten Ausgaben zählen nur Noahs Hälfte und nur diese Kategorie", async () => {
    expect((await alle<{ tag: string; wo: string; betrag: string }>(GROESSTE_SQL, [budget, "2026-12-01"])).map(({ tag, wo, betrag }) => [tag, wo, betrag])).toEqual([["2026-12-05", "Migros", "120.00"]]);
  });
  test("ohne Budget: ohne Lebensmittel von Noah und ohne die Miete, die eine Fixkost ist", async () => {
    expect((await alle<OhneBudget>(OHNE_BUDGET_SQL, [H, "2026-12-01"])).map((x) => [x.person, x.name, x.betrag])).toEqual([["Lea", "Lebensmittel", "120.00"], ["Noah", "Restaurant", "110.00"], ["Lea", "Restaurant", "30.00"]]);
  });
});

test("Wohin das Geld geht: nach Betrag, mit dem Schnitt der Monate, in denen es schon Belege gab", async () => {
  // Ernährung im Schnitt (100 + 350) / 2, der September vor dem ersten Beleg zählt nicht
  expect(await alle<BereichZeile>(BEREICHE_SQL, [H, "2026-12-01", [noah]])).toEqual([{ name: "Wohnen", betrag: 800, schnitt: 0 }, { name: "Ernährung", betrag: 120, schnitt: 225 }, { name: "Ausgehen", betrag: 110, schnitt: 0 }]);
  expect((await alle<BereichZeile>(BEREICHE_SQL, [H, "2026-12-01", [noah, lea]])).map((x) => [x.name, x.betrag])).toEqual([["Wohnen", 1600], ["Ernährung", 240], ["Ausgehen", 140]]);
  expect(await alle<BereichZeile>(BEREICHE_SQL, [H, "2026-10-01", [noah]])).toEqual([{ name: "Ernährung", betrag: 100, schnitt: null }]);
});

describe("Wie lange reicht das Geld?", () => {
  test("Startwerte für Noah: Konto, neuster Lohn, Schnitt der ganzen Monate ohne Miete", async () => {
    // 5000 − (200 + 700 + 240 + 80 + 60 + 1600) = 2120 · Dezember bisher 120 + 110
    expect(await alle<Grundlage>(GRUNDLAGE_SQL, [H, HEUTE, [noah]])).toEqual([{ konten: 2120, einnahmen: 4200, schnitt: 225, monate: 2, bisher: 230 }]);
    expect((await alle<Grundlage>(GRUNDLAGE_SQL, [H, HEUTE, [noah, lea]]))[0]).toMatchObject({ konten: 2120, einnahmen: 7700, schnitt: 450 });
  });
  test("Fixkosten mit Noahs Anteil und nächster Fälligkeit, Pausiertes fehlt", async () => {
    expect(await alle<FixZahlung>(FIX_ANTEIL_SQL, [H, HEUTE, [noah]])).toEqual([
      { name: "Miete", betrag: 800, naechste: "2027-01-01", haeufigkeit: "monthly", monatlich: 800 },
      { name: "Streaming", betrag: 7.95, naechste: "2027-01-03", haeufigkeit: "monthly", monatlich: 7.95 },
      { name: "Zeitung", betrag: 240, naechste: "2027-06-01", haeufigkeit: "annual", monatlich: 20 }]);
  });
  test("zusammen: ohne Lohn reicht es bis Ende Februar", async () => {
    const fix = await alle<FixZahlung>(FIX_ANTEIL_SQL, [H, HEUTE, [noah]]);
    // Januar 2120 − 225 − 807.95 = 1087.05 · Februar 54.10 · März −978.85
    const r = reichweite({ heute: HEUTE, start: 2120, einnahmen: 0, ausgaben: 225, fix });
    expect(r.punkte.slice(0, 5).map((p) => p.stand)).toEqual([2120, 2120, 1087.05, 54.1, -978.85]);
    expect(r.bis).toBe("2027-02");
  });
});

test("«Ist ein Abo» lässt sich ein- und ausschalten", async () => {
  const abos = async () => (await alle<{ name: string }>(`select name from fixed_cost where household_id = $1 and is_subscription order by name`, [H])).map((x) => x.name);
  expect(await abos()).toEqual(["Streaming", "Zeitung"]);
  await fixkostSpeichern(d, { id: zeitung, household: H, name: "Zeitung", bereich: await id("life_area", "name", "Freizeit"), kategorie: null, topf: privat, zahltVon: privat, betrag: 240, haeufigkeit: "annual", faellig: "2027-06-01", klasse: "want", vertrag: null, aktiv: true, abo: false });
  expect(await abos()).toEqual(["Streaming"]);
});
