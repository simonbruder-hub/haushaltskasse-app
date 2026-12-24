import { describe, expect, test } from "vitest";
import { ampel, faelligProMonat, imMonat, monatPlus, reichweite, stufen, type FixZahlung } from "./planung";

// Alle Beträge sind erfunden und von Hand nachgerechnet.
describe("Ampel am Rest", () => {
  test("rot erst, wenn wirklich mehr ausgegeben ist", () => {
    expect(ampel(300, 300, 1, 30)).toBe("knapp");        // nichts mehr da, aber noch nicht darüber
    expect(ampel(300, 300.01, 1, 30)).toBe("drueber");
    expect(ampel(0.3, 0.1 + 0.2, 1, 30)).not.toBe("drueber");   // 0.1 + 0.2 ist im Rechner etwas mehr als 0.3
  });
  test("ein Wocheneinkauf am ersten Tag ist kein Alarm, zu schnelles Tempo schon", () => {
    expect(ampel(300, 75, 30, 30)).toBe("gut");          // 7.50 pro Tag statt 10
    expect(ampel(300, 150, 23, 30)).toBe("gut");         // 6.52 pro Tag
    expect(ampel(300, 225, 16, 30)).toBe("knapp");       // 4.69 pro Tag, die Grenze ist 6
    expect(ampel(300, 280, 2, 30)).toBe("gut");          // 10 pro Tag bis zum Schluss
  });
  test("ein Budget von 0", () => { expect(ampel(0, 0, 10, 30)).toBe("gut"); expect(ampel(0, 5, 10, 30)).toBe("drueber"); });
});

test("Monate über das Jahr hinaus und ihre Länge", () => {
  expect([monatPlus("2026-12", 1), monatPlus("2026-01", -1), monatPlus("2026-06", 18)]).toEqual(["2027-01", "2025-12", "2027-12"]);
  expect(imMonat("2028-02-10")).toEqual({ tag: 10, tage: 29 });
  expect(imMonat("2026-12-31")).toEqual({ tag: 31, tage: 31 });
});

describe("Fälligkeiten", () => {
  const monate = Array.from({ length: 13 }, (_, i) => monatPlus("2026-12", i));
  test("monatlich, vierteljährlich, jährlich", () => {
    expect(faelligProMonat("2027-01-31", "monthly", monate)).toEqual([0, ...Array(12).fill(1)]);
    expect(faelligProMonat("2027-02-28", "quarterly", monate)).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
    expect(faelligProMonat("2026-12-30", "annual", monate)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });
  test("wöchentlich zählt die Tage: der Januar 2027 hat fünf Freitage", () => {
    expect(faelligProMonat("2026-12-25", "weekly", ["2026-12", "2027-01", "2027-02"])).toEqual([1, 5, 4]);
  });
});

describe("Wie lange reicht das Geld?", () => {
  const miete: FixZahlung = { name: "Miete", betrag: 800, naechste: "2027-01-01", haeufigkeit: "monthly", monatlich: 800 };
  const praemie: FixZahlung = { name: "Versicherung", betrag: 600, naechste: "2027-03-15", haeufigkeit: "annual", monatlich: 50 };
  test("jeden Monat fehlt etwas, im März kommt die Jahresrechnung dazu", () => {
    const r = reichweite({ heute: "2026-12-24", start: 3000, einnahmen: 1000, ausgaben: 500, fix: [miete, praemie] });
    // 3000 · Dezember unverändert · Januar 1000 − 500 − 800 = −300 → 2700 · Februar 2400 · März −300 − 600 → 1500 · April 1200 …
    expect(r.punkte.slice(0, 7).map((p) => p.stand)).toEqual([3000, 3000, 2700, 2400, 1500, 1200, 900]);
    // … August 0, September −300: Es reicht genau bis Ende August
    expect(r).toMatchObject({ leer: "2027-09", bis: "2027-08", proMonat: -350 });
    expect(r.punkte).toHaveLength(26);
  });
  test("es reicht über die ganze Zeit", () => {
    const r = reichweite({ heute: "2026-12-24", start: 0, einnahmen: 2000, ausgaben: 1000, fix: [miete] });
    expect(r).toMatchObject({ leer: null, bis: "2028-12", proMonat: 200 });
    expect(r.punkte.at(-1)).toEqual({ monat: "2028-12", stand: 4800 });
  });
  test("im Schnitt bleibt etwas übrig, trotzdem geht es bei der Jahresrechnung nicht auf", () => {
    const r = reichweite({ heute: "2026-12-24", start: 0, einnahmen: 1000, ausgaben: 900, fix: [praemie] });
    expect(r).toMatchObject({ leer: "2027-03", bis: "2027-02", proMonat: 50 });
  });
  test("schon in diesem Monat zu wenig", () => {
    const r = reichweite({ heute: "2026-12-24", start: 100, einnahmen: 5000, ausgaben: 0, fix: [{ ...miete, naechste: "2026-12-30" }] });
    expect(r).toMatchObject({ leer: "2026-12", bis: null });
  });
});

test("Runde Stufen für die Achse", () => {
  expect(stufen(8200)).toEqual([0, 2500, 5000, 7500, 10000]);
  expect(stufen(3000)).toEqual([0, 1000, 2000, 3000]);
  expect(stufen(12)).toEqual([0, 5, 10, 15]);
  expect(stufen(1)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  expect(stufen(0)).toEqual([0, 1]);
  expect(stufen(-5)).toEqual([0, 1]);
});
