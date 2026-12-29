import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import type { Db } from "../../src/db/types";
import { abhaken, aendern, eintragen, entfernen, erledigteEntfernen, stufe, TITEL_LAENGE, TODO_SQL, wann, type Aufgabe } from "../../src/lib/todo";
import { SyncEngine } from "../../src/sync/engine";
import { PGliteRemote } from "../../src/sync/remote-pglite";
import { abbild, handy, server } from "./hilfe";

const liste = async (db: Db, h: string) => (await db.query<Aufgabe>(TODO_SQL, [h])).rows;
const text = async (db: Db, h: string) => (await liste(db, h)).map((a) => `${a.erledigt ? `(${a.titel})` : a.titel}${a.bis ? ` ${a.bis}` : ""}`);
const warten = () => new Promise((ok) => setTimeout(ok, 10));

describe("Wann eine Aufgabe dran ist", () => {
  test("Stufen um heute herum, ohne Datum keine", () => {
    expect(stufe(null, "2027-01-04")).toBeNull();
    expect(stufe("Montag", "2027-01-04")).toBeNull();
    expect(stufe("2027-01-03", "2027-01-04")).toBe("vorbei");
    expect(stufe("2027-01-04", "2027-01-04")).toBe("heute");
    expect(stufe("2027-01-05", "2027-01-04")).toBe("morgen");
    expect(stufe("2027-01-06", "2027-01-04")).toBe("spaeter");
    expect(stufe("2027-01-01", "2026-12-31")).toBe("morgen");          // über den Jahreswechsel
    expect(stufe("2027-03-29", "2027-03-28")).toBe("morgen");          // Sommerzeit: der Tag hat 23 Stunden
  });
  test("Text dazu", () => {
    expect(wann("2027-01-04", "2027-01-04")).toBe("heute");
    expect(wann("2027-01-05", "2027-01-04")).toBe("morgen");
    expect(wann("2027-01-02", "2027-01-04")).toMatch(/^fällig seit Sa\.?, 2\. Jan/);
    expect(wann("2027-01-08", "2027-01-04")).toMatch(/^bis Fr\.?, 8\. Jan/);
    expect(wann(null, "2027-01-04")).toBe("");
  });
});

describe("To-do-Liste auf einem Gerät", () => {
  const H = randomUUID();
  let d: Db;
  beforeAll(async () => { d = await handy(); await d.query(`select seed_household($1, 'Altstetten', 'Noah', 'Lea')`, [H]); });

  test("mit Datum zuerst (das früheste oben), dann ohne Datum, die neueste oben", async () => {
    expect(await eintragen(d, H, "Velo flicken")).toBe(true);
    await warten();
    expect(await eintragen(d, H, "  Steuererklärung   abgeben ", "2027-03-31")).toBe(true);
    await warten();
    expect(await eintragen(d, H, "Altpapier bündeln", "2027-01-05")).toBe(true);
    await warten();
    expect(await eintragen(d, H, "Pflanzen giessen", "kein Datum")).toBe(true);
    expect(await text(d, H)).toEqual(["Altpapier bündeln 2027-01-05", "Steuererklärung abgeben 2027-03-31", "Pflanzen giessen", "Velo flicken"]);
  });
  test("nichts doppelt: offen bleibt es eine Aufgabe, ein neues Datum gilt; abgehakt ist sie wieder offen", async () => {
    expect(await eintragen(d, H, "velo FLICKEN")).toBe(false);
    expect(await eintragen(d, H, "Velo flicken", "2027-01-10")).toBe(false);
    expect(await text(d, H)).toContain("Velo flicken 2027-01-10");
    const papier = (await liste(d, H)).find((a) => a.titel === "Altpapier bündeln")!;
    await abhaken(d, papier.id, true);
    expect((await liste(d, H)).find((a) => a.id === papier.id)!.erledigt).toBeGreaterThan(0);
    expect(await eintragen(d, H, "altpapier bündeln")).toBe(true);
    const wieder = (await liste(d, H)).find((a) => a.id === papier.id)!;
    expect([wieder.erledigt, wieder.bis]).toEqual([null, null]);
    expect((await liste(d, H)).length).toBe(4);
  });
  test("ändern, Datum weg, leerer Text abgewiesen, Länge begrenzt", async () => {
    const steuer = (await liste(d, H)).find((a) => a.titel.startsWith("Steuer"))!;
    await aendern(d, H, steuer.id, " Steuern ", null);
    expect((await liste(d, H)).find((a) => a.id === steuer.id)).toMatchObject({ titel: "Steuern", bis: null });
    await expect(aendern(d, H, steuer.id, "   ", null)).rejects.toThrow(/Text eingeben/);
    await expect(eintragen(d, H, " \n ")).rejects.toThrow(/Text eingeben/);
    await eintragen(d, H, "x".repeat(500));
    expect((await liste(d, H)).some((a) => a.titel.length === TITEL_LAENGE)).toBe(true);
    await expect(d.query(`insert into todo_item (household_id, title) values ($1, ' ')`, [H])).rejects.toThrow(/check/);
  });
  test("entfernen und Erledigte aufräumen", async () => {
    const [erste, zweite] = await liste(d, H);
    await entfernen(d, erste.id);
    await abhaken(d, zweite.id, true);
    await erledigteEntfernen(d, H);
    expect((await liste(d, H)).map((a) => a.id)).not.toContain(zweite.id);
    expect((await liste(d, H)).every((a) => !a.erledigt)).toBe(true);
  });
});

describe("To-do-Liste für beide", () => {
  const H = randomUUID(), NOAH = randomUUID(), LEA = randomUUID();
  let srv: Db, a: Db, b: Db, syncA: SyncEngine, syncB: SyncEngine;
  const alle = async (...reihe: SyncEngine[]) => { for (const s of reihe) expect((await s.sync()).error).toBeUndefined(); };
  const aufgabe = async (db: Db, titel: string) => (await liste(db, H)).find((x) => x.titel === titel)!;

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

  test("beide tragen ohne Netz ein: danach haben beide alles", async () => {
    await eintragen(a, H, "Wäsche aufhängen", "2027-01-04");
    await eintragen(b, H, "Zahnarzt anrufen");
    await alle(syncA, syncB, syncA);
    expect((await text(a, H)).sort()).toEqual(["Wäsche aufhängen 2027-01-04", "Zahnarzt anrufen"]);
    expect(await abbild(b, H)).toEqual(await abbild(a, H));
  });
  test("abhaken an der Wand, aufräumen auf dem Handy: der kleine Abgleich holt nur die Liste", async () => {
    await abhaken(b, (await aufgabe(b, "Wäsche aufhängen")).id, true);
    await alle(syncB);
    expect((await syncA.sync(["todo_item"])).error).toBeUndefined();
    expect(await text(a, H)).toContain("(Wäsche aufhängen) 2027-01-04");
    await erledigteEntfernen(a, H);
    await alle(syncA, syncB);
    expect(await text(b, H)).toEqual(["Zahnarzt anrufen"]);
  });
  test("Fremde sehen die Liste nicht und schreiben nichts hinein", async () => {
    const fremd = new PGliteRemote(srv, randomUUID());
    expect(await fremd.pull("todo_item", "id", null, 100)).toHaveLength(0);
    const { rows: [r] } = await a.query<{ r: Record<string, unknown> }>(`select to_jsonb(t) as r from todo_item t limit 1`);
    await expect(fremd.upsert("todo_item", "id", [{ ...r.r, id: randomUUID() }])).rejects.toThrow(/row-level security/);
  });
});

describe("Server noch ohne die To-do-Liste (Datei m7 nicht eingespielt)", () => {
  test("alles andere gleicht weiter ab, das To-do bleibt auf dem Gerät und geht nach dem Einspielen mit", async () => {
    const H = randomUUID(), NOAH = randomUUID(), LEA = randomUUID();
    const srv = await server({ bisM6: true }), a = await handy(), b = await handy();
    await a.query(`select seed_household($1, 'Altstetten', 'Noah', 'Lea')`, [H]);
    const person = (await a.query<{ id: string }>(`select id from person where display_name = 'Noah'`)).rows[0].id;
    await a.query(`insert into household_member (household_id, user_id, role, person_id) values ($1, $2, 'owner', $3)`, [H, NOAH, person]);
    await eintragen(a, H, "Velo flicken");
    await a.query(`update category set name = 'Getränke und Kaffee' where household_id = $1 and name = 'Getränke'`, [H]);
    const syncA = new SyncEngine(a, new PGliteRemote(srv, NOAH));
    const r = await syncA.sync();
    expect(r.error).toBeUndefined();
    expect(r.pushed).toBeGreaterThan(0);
    expect(await syncA.getState("server_stand")).toBe("6/7");
    expect((await a.query(`select count(*)::int n from _outbox where table_name = 'todo_item'`)).rows[0]).toEqual({ n: 1 });
    expect((await a.query(`select count(*)::int n from _outbox where table_name <> 'todo_item'`)).rows[0]).toEqual({ n: 0 });
    expect((await syncA.sync(["todo_item"])).error).toBeUndefined();   // kleiner Abgleich der offenen Liste: kein Fehler

    // Lea tritt bei: sie bekommt den Haushalt, aber noch kein To-do
    const code = await new PGliteRemote(srv, NOAH).rpc<string>("create_invite", { p_household: H });
    await new PGliteRemote(srv, LEA).rpc("join_household", { p_code: code });
    const syncB = new SyncEngine(b, new PGliteRemote(srv, LEA));
    expect((await syncB.sync()).error).toBeUndefined();
    expect((await b.query(`select count(*)::int n from category where name = 'Getränke und Kaffee'`)).rows[0]).toEqual({ n: 1 });
    expect(await text(b, H)).toEqual([]);

    // Simon spielt die Datei ein: der nächste Abgleich bringt das To-do auf den Server und zu Lea
    await srv.exec(readFileSync(new URL("../m7.sql", import.meta.url), "utf8"));
    await srv.exec(readFileSync(new URL("../server_m7.sql", import.meta.url), "utf8"));
    await srv.exec(`grant all on all tables in schema public to authenticated;`);
    expect((await syncA.sync()).error).toBeUndefined();
    expect(await syncA.getState("server_stand")).toBe("");
    expect((await syncB.sync()).error).toBeUndefined();
    expect(await text(b, H)).toEqual(["Velo flicken"]);
  });
});
