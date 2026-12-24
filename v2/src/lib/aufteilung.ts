import { zeilenVon, type Beleg, type Position, type Zahlung } from "./belege";
import type { Konto } from "./data";

/** Wer trägt und wer bezahlt wie viel (in CHF), schon vor dem Speichern: rechnet auf den Rappen gleich wie
 *  recompute_allocations() in der Datenbank (db/m2.sql). db/tests/aufteilung.test.ts vergleicht beide. */
export type Anteile = Record<string, { anteil: number; bezahlt: number }>;
type Eingabe = Pick<Beleg, "art" | "total" | "kurs" | "topf"> & {
  positionen: Pick<Position, "betrag" | "rabatt" | "korbRabatt" | "topf">[]; zahlungen: Pick<Zahlung, "betrag" | "konto">[];
};

export function aufteilung(b: Eingabe, konten: Konto[]): Anteile {
  const vorzeichen = b.art === "refund" ? -1 : 1;   // Gutschrift: Geld fliesst zurück
  const r: Anteile = {};
  const dazu = (feld: "anteil" | "bezahlt", rp: number, nr: number, wer: Person[]) => {
    for (const [id, v] of verteilen(rp, nr, wer)) (r[id] ??= { anteil: 0, bezahlt: 0 })[feld] += v;
  };
  const besitzer = (konto: string | null) => (konten.find((k) => k.id === konto)?.owners ?? []).map((o) => ({ id: o.person_id, sort: o.sort ?? 0, gewicht: o.share }));

  const zeilen = zeilenVon(b);
  inFranken(zeilen.map((z) => z.betrag), b.kurs ?? 1).forEach((rp, i) => dazu("anteil", rp, i + 1, besitzer(zeilen[i].topf ?? b.topf)));
  // Gutscheine und Punkte haben kein Konto: sie zählen für beide nach ihrem Anteil am Beleg
  const nachAnteil = Object.entries(r).map(([id, v]) => ({ id, sort: sortVon(konten, id), gewicht: v.anteil }));
  const zahlungen = b.zahlungen.filter((z) => rappen(z.betrag) !== 0);
  inFranken(zahlungen.map((z) => z.betrag), b.kurs ?? 1).forEach((rp, i) => dazu("bezahlt", rp, i + 1, zahlungen[i].konto ? besitzer(zahlungen[i].konto) : nachAnteil));

  for (const v of Object.values(r)) { v.anteil = (vorzeichen * v.anteil) / 100; v.bezahlt = (vorzeichen * v.bezahlt) / 100; }
  return r;
}

interface Person { id: string; sort: number; gewicht: number }
const rappen = (x: number) => Math.sign(x) * Math.round(Math.abs(x) * 100 + 1e-7);
const sortVon = (konten: Konto[], id: string) => konten.flatMap((k) => k.owners).find((o) => o.person_id === id)?.sort ?? 0;

/** Beträge in Rappen: jeder für sich umgerechnet, was am Total fehlt, kommt zum grössten */
function inFranken(betraege: number[], kurs: number) {
  const einzeln = betraege.map((x) => rappen(x * kurs));
  const fehlt = rappen(betraege.reduce((s, x) => s + x, 0) * kurs) - einzeln.reduce((s, x) => s + x, 0);
  if (fehlt) einzeln[betraege.reduce((g, x, i) => (Math.abs(x) > Math.abs(betraege[g]) + 1e-9 ? i : g), 0)] += fehlt;
  return einzeln;
}

/** Ganze Rappen verteilen: alle bekommen den abgerundeten Teil, die restlichen Rappen die mit dem grössten Rest, bei
 *  Gleichstand abwechselnd nach der Nummer der Zeile */
function verteilen(rp: number, nr: number, wer: Person[]): [string, number][] {
  const summe = wer.reduce((s, w) => s + w.gewicht, 0), betrag = Math.abs(rp);
  if (!summe) return [];
  const teile = wer.map((w) => { const genau = (betrag * w.gewicht) / summe, ganz = Math.floor(genau + 1e-7); return { ...w, ganz, rest: Math.round((genau - ganz) * 1e6) }; });
  const fehlt = betrag - teile.reduce((s, t) => s + t.ganz, 0);
  teile.sort((a, b) => b.rest - a.rest || ((nr + a.sort) % 2) - ((nr + b.sort) % 2) || a.sort - b.sort || (a.id < b.id ? -1 : 1));
  return teile.map((t, i) => [t.id, Math.sign(rp) * (t.ganz + (i < fehlt ? 1 : 0))]);
}
