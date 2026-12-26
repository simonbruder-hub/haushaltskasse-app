import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, test } from "vitest";
import type { Db } from "../../src/db/types";
import { abhaken, EINTRAG_LAENGE, eintragen, entfernen, erledigteEntfernen, LISTE_SQL, umbenennen, ZEILEN_HOECHSTENS, zeilen, zettelLesen, type Eintrag } from "../../src/lib/einkauf";
import { SyncEngine } from "../../src/sync/engine";
import { PGliteRemote } from "../../src/sync/remote-pglite";
import { abbild, handy, server } from "./hilfe";

const zahl = async (db: Db, sql: string, p: unknown[] = []) => Number((await db.query<{ n: number }>(sql, p)).rows[0].n);
const liste = async (db: Db, h: string) => (await db.query<Eintrag>(LISTE_SQL, [h])).rows;
const text = async (db: Db, h: string) => (await liste(db, h)).map((e) => (e.erledigt ? `(${e.name})` : e.name));

describe("Text zu Einträgen", () => {
  test("Zettel aus einer anderen App: nur das vereinbarte Format, nie mehr als die Liste nimmt", () => {
    const zettel = (x: unknown) => zettelLesen(JSON.stringify(x));
    expect(zettel({ v: 1, von: "Kochbuch", zeit: "2026-12-24T10:00:00Z", zeilen: [" Salz ", "Mehl  (200 g)", "", 7] })).toEqual({ von: "Kochbuch", zeilen: ["Salz", "Mehl (200 g)"] });
    expect(zettel({ v: 1, zeilen: Array(500).fill("x".repeat(500)) })).toEqual({ von: "", zeilen: Array(ZEILEN_HOECHSTENS).fill("x".repeat(EINTRAG_LAENGE)) });
    for (const x of [{ v: 2, zeilen: ["Salz"] }, { v: 1, zeilen: [] }, { v: 1, zeilen: "Salz" }, { zeilen: ["Salz"] }, [], 7, null]) expect(zettel(x)).toBeNull();
    for (const roh of [null, "", "{"]) expect(zettelLesen(roh)).toBeNull();
  });
  test("eine Zeile pro Eintrag, ohne Zeichen am Anfang", () => {
    expect(zeilen("Milch 2 l\r\n\n  Brot  \n1.5 l Cola\n2 kg Mehl")).toEqual(["Milch 2 l", "Brot", "1.5 l Cola", "2 kg Mehl"]);
    expect(zeilen("- Milch\n* Brot\n\u2022 Eier\n- [ ] Butter\n[x] Salz\n\u2610 Reis\n1. Tee\n2) Zimt")).toEqual(["Milch", "Brot", "Eier", "Butter", "Salz", "Reis", "Tee", "Zimt"]);
    expect(zeilen("  \n\n")).toEqual([]);
    expect(zeilen("x".repeat(500))[0]).toHaveLength(EINTRAG_LAENGE);
  });
  test("Einkaufszettel aus dem Kochbuch: Überschriften fallen weg", () => {
    expect(zeilen("Einkaufszettel\nFür: Lasagne (2 Personen)\n\n- Champignons (400 g)\n- Salz (1 TL + etwas)")).toEqual(["Champignons (400 g)", "Salz (1 TL + etwas)"]);
  });
});

describe("Einkaufsliste auf einem Handy", () => {
  const H = randomUUID();
  let d: Db;
  beforeAll(async () => { d = await handy(); await d.query(`select seed_household($1, 'Altstetten', 'Noah', 'Lea')`, [H]); });

  test("neue Einträge stehen oben, eingefügte in ihrer Reihenfolge", async () => {
    expect(await eintragen(d, H, ["Milch"])).toBe(1);
    await new Promise((ok) => setTimeout(ok, 10));
    expect(await eintragen(d, H, ["Brot", "Eier", "Butter"])).toBe(3);
    expect(await text(d, H)).toEqual(["Brot", "Eier", "Butter", "Milch"]);
  });
  test("nichts doppelt: offen bleibt es ein Eintrag, abgehakt ist es wieder offen und oben", async () => {
    await new Promise((ok) => setTimeout(ok, 10));
    expect(await eintragen(d, H, ["milch ", "  ", "MILCH"])).toBe(0);
    const eier = (await liste(d, H)).find((e) => e.name === "Eier")!;
    await abhaken(d, eier.id, true);
    expect(await text(d, H)).toEqual(["Brot", "(Eier)", "Butter", "Milch"]);
    expect(await eintragen(d, H, ["eier"])).toBe(1);
    expect(await text(d, H)).toEqual(["Eier", "Brot", "Butter", "Milch"]);
    expect(await zahl(d, `select count(*) n from shopping_list`)).toBe(1);
  });
  test("umbenennen und entfernen", async () => {
    const [eier, brot] = await liste(d, H);
    await umbenennen(d, H, brot.id, "  Ruchbrot ");
    await expect(umbenennen(d, H, brot.id, "  ")).rejects.toThrow(/Text eingeben/);
    await entfernen(d, eier.id);
    expect(await text(d, H)).toEqual(["Ruchbrot", "Butter", "Milch"]);
    await abhaken(d, brot.id, true);
    await erledigteEntfernen(d, H);
    expect(await text(d, H)).toEqual(["Butter", "Milch"]);
  });
  test("bekannte Produkte gehören dazu und wandern beim Zusammenführen mit", async () => {
    const produkt = async (name: string) => { const id = randomUUID(); await d.query(`insert into master_product (id, household_id, name, comparison_unit) values ($1, $2, $3, 'per_1kg')`, [id, H, name]); return id; };
    const kaffee = await produkt("Kaffeebohnen"), espresso = await produkt("Espressobohnen");
    await eintragen(d, H, ["kaffeebohnen"]);
    const e = (await liste(d, H))[0];
    expect(e.produkt).toBe(kaffee);
    await d.query(`select produkte_zusammenfuehren($1, $2, $3)`, [H, kaffee, espresso]);
    expect((await liste(d, H))[0].produkt).toBe(espresso);
    await umbenennen(d, H, e.id, "Kaffee von der Rösterei");
    expect((await liste(d, H))[0].produkt).toBeNull();
  });
});

describe("Einkaufsliste für beide", () => {
  const H = randomUUID(), NOAH = randomUUID(), LEA = randomUUID();
  let srv: Db, a: Db, b: Db, syncA: SyncEngine, syncB: SyncEngine;
  const alle = async (...reihe: SyncEngine[]) => { for (const s of reihe) expect((await s.sync()).error).toBeUndefined(); };
  /** Zeit vergehen lassen: alles Bisherige rückt in die Vergangenheit, auf dem Server und auf den Geräten */
  const vergehen = async (minuten: number, ...weitere: Db[]) => {
    const um = `interval '${minuten} minutes'`, zeilen = `update shopping_list_item set updated_at = updated_at - ${um};`;
    await srv.exec(`set session_replication_role = replica; ${zeilen} update sync_tombstone set deleted_at = deleted_at - ${um}; set session_replication_role = origin;`);
    for (const d of [a, b, ...weitere]) await d.exec(`set session_replication_role = replica; ${zeilen} set session_replication_role = origin;
      update _sync_state set value = (value::timestamptz - ${um})::text where key = 'cursor:shopping_list_item' and value <> '';`);
  };
  const eintrag = async (db: Db, name: string) => (await liste(db, H)).find((e) => e.name === name)!;

  beforeAll(async () => {
    srv = await server(); a = await handy(); b = await handy();
    await a.query(`select seed_household($1, 'Altstetten', 'Noah', 'Lea')`, [H]);
    const person = (await a.query<{ id: string }>(`select id from person where display_name = 'Noah'`)).rows[0].id;
    await a.query(`insert into household_member (household_id, user_id, role, person_id) values ($1, $2, 'owner', $3)`, [H, NOAH, person]);
    syncA = new SyncEngine(a, new PGliteRemote(srv, NOAH));
    await alle(syncA);
    const code = await new PGliteRemote(srv, NOAH).rpc<string>("create_invite", { p_household: H });
    await new PGliteRemote(srv, LEA).rpc("join_household", { p_code: code });
    syncB = new SyncEngine(b, new PGliteRemote(srv, LEA));
    await alle(syncB, syncA);
  });

  test("beide fangen ohne Netz an: es bleibt eine Liste mit allem", async () => {
    await eintragen(a, H, ["Milch", "Brot"]);
    await eintragen(b, H, ["Eier"]);
    await alle(syncA, syncB, syncA);
    expect((await text(a, H)).sort()).toEqual(["Brot", "Eier", "Milch"]);
    expect(await abbild(b, H)).toEqual(await abbild(a, H));
    expect(await zahl(srv, `select count(*) n from shopping_list where household_id = $1`, [H])).toBe(1);
  });
  test("beide haken im Laden ab, jeder etwas anderes", async () => {
    await abhaken(a, (await eintrag(a, "Milch")).id, true);
    await abhaken(b, (await eintrag(b, "Eier")).id, true);
    await alle(syncA, syncB, syncA);
    for (const db of [a, b]) expect((await text(db, H)).sort()).toEqual(["(Eier)", "(Milch)", "Brot"]);
  });
  test("der eine räumt auf, der andere ändert denselben Eintrag ohne Netz: danach haben beide dasselbe", async () => {
    await abhaken(b, (await eintrag(b, "Milch")).id, false);     // Lea braucht doch noch Milch …
    await erledigteEntfernen(a, H);                              // … Noah hat sie schon entfernt
    await alle(syncA, syncB, syncA, syncB);
    expect((await text(a, H)).sort()).toEqual(["Brot", "Milch"]);   // die letzte Änderung gilt
    expect((await text(b, H)).sort()).toEqual(["Brot", "Milch"]);
    expect(await zahl(srv, `select count(*) n from shopping_list_item where household_id = $1`, [H])).toBe(2);
  });
  test("ein drittes Gerät war lange offline: Gelöschtes, das ein anderes Handy wieder angelegt hat, bleibt auch dort", async () => {
    const c = await handy(), syncC = new SyncEngine(c, new PGliteRemote(srv, NOAH));
    await alle(syncC);
    await abhaken(b, (await eintrag(b, "Brot")).id, true);
    await entfernen(a, (await eintrag(a, "Brot")).id);
    await alle(syncA, syncB);
    expect(await text(b, H)).toContain("(Brot)");                // gleich nach dem Abgleich, nicht erst beim nächsten
    await vergehen(2, c);
    await eintragen(a, H, ["Honig"]);
    await alle(syncA);
    await alle(syncC, syncC);
    expect((await text(c, H)).sort()).toEqual(["(Brot)", "Honig", "Milch"]);
  });
  test("solange die Liste offen ist, holt ein kleiner Abgleich nur sie; der ganze wartet darauf und holt den Rest", async () => {
    await eintragen(a, H, ["Zimt"]);
    await a.query(`update category set name = 'Getränke und Kaffee' where household_id = $1 and name = 'Getränke'`, [H]);
    await alle(syncA);
    const kategorie = () => zahl(b, `select count(*) n from category where name = 'Getränke und Kaffee'`);
    const vorher = await syncB.getState("last_sync");
    expect((await syncB.sync(["shopping_list", "shopping_list_item"])).error).toBeUndefined();
    expect(await text(b, H)).toContain("Zimt");
    expect(await kategorie()).toBe(0);
    expect(await syncB.getState("last_sync")).toBe(vorher);
    const teil = syncB.sync(["shopping_list", "shopping_list_item"]), ganz = syncB.sync();
    expect(ganz).not.toBe(teil);
    expect(syncB.sync()).toBe(ganz);
    expect((await ganz).error).toBeUndefined();
    expect(await kategorie()).toBe(1);
  });
  test("mehrere kleine Abgleiche hintereinander: Wieder Angelegtes bleibt, andere Tabellen warten auf den ganzen", async () => {
    const klein = async () => expect((await syncA.sync(["shopping_list", "shopping_list_item"])).error).toBeUndefined();
    const stand = async () => [await syncA.getState("cursor:shopping_list_item"), await syncA.getState("cursor:tombstone")];
    const probe = randomUUID(), kategorie = () => zahl(a, `select count(*) n from category where id = $1`, [probe]);
    await b.query(`insert into category (id, household_id, life_area_id, name) select $2, $1, life_area_id, 'Probe' from category where household_id = $1 limit 1`, [H, probe]);
    await alle(syncB, syncA);
    await abhaken(b, (await eintrag(b, "Zimt")).id, true);
    await b.query(`delete from category where id = $1`, [probe]);
    await entfernen(a, (await eintrag(a, "Zimt")).id);
    await alle(syncA, syncB);                                    // auf dem Server: gelöscht, dann von Lea wieder angelegt
    await klein();
    expect(await text(a, H)).toContain("(Zimt)");
    await vergehen(2);
    await eintragen(b, H, ["Safran"]);
    await alle(syncB);
    const vorher = await stand();
    await klein(); await klein();
    expect(await stand()).toEqual(vorher);
    expect(await text(a, H)).toEqual(expect.arrayContaining(["Safran", "(Zimt)"]));
    expect(await kategorie()).toBe(1);
    await alle(syncA);
    expect((await text(a, H)).sort()).toEqual((await text(b, H)).sort());
    expect(await kategorie()).toBe(0);
  });
  test("Fremde sehen die Liste nicht und schreiben nichts hinein", async () => {
    const fremd = new PGliteRemote(srv, randomUUID());
    expect(await fremd.pull("shopping_list_item", "id", null, 100)).toHaveLength(0);
    const { rows: [r] } = await a.query<{ r: Record<string, unknown> }>(`select to_jsonb(i) as r from shopping_list_item i limit 1`);
    await expect(fremd.upsert("shopping_list_item", "id", [{ ...r.r, id: randomUUID() }])).rejects.toThrow(/row-level security/);
  });
});
