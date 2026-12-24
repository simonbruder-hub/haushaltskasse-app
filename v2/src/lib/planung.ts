import type { Haeufigkeit } from "./budget";

/** Rechnen für die Auswertung, ohne Datenbank: Ampel am Rest eines Budgets, wann Fixkosten fällig sind und wie lange das
 *  Geld reicht. Alle Fälle stehen in planung.test.ts. */

// ---------- Ampel ----------
export type Ampel = "gut" | "knapp" | "drueber";

/** Rot erst, wenn wirklich mehr ausgegeben ist. Gelb, wenn pro verbleibendem Tag weniger als 60 % des geplanten
 *  Tagesbetrags übrig sind: Ein grosser Einkauf am Monatsanfang gibt so keinen Fehlalarm. */
export function ampel(soll: number, ist: number, tageNoch: number, tageImMonat: number): Ampel {
  const rest = soll - ist;
  if (rest < -0.004) return "drueber";
  return tageNoch > 0 && rest / tageNoch < (0.6 * soll) / tageImMonat ? "knapp" : "gut";
}

// ---------- Monate ----------
const index = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
const monat = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
/** «2026-12» plus 1 ist «2027-01» */
export const monatPlus = (ym: string, n: number) => monat(index(ym) + n);
/** Der Tag des Monats und wie viele Tage der Monat hat */
export function imMonat(tag: string) {
  const [j, m, t] = tag.split("-").map(Number);
  return { tag: t, tage: new Date(j, m, 0).getDate() };
}

// ---------- Fälligkeiten ----------
const PERIODE: Record<Haeufigkeit, number> = { weekly: 0, monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };

/** Wie oft eine Zahlung in jedem dieser Monate fällig ist, ab der nächsten Fälligkeit */
export function faelligProMonat(naechste: string, h: Haeufigkeit, monate: string[]): number[] {
  const p = PERIODE[h];
  if (p) return monate.map((m) => { const d = index(m) - index(naechste); return d >= 0 && d % p === 0 ? 1 : 0; });
  const zahl = new Map<string, number>();
  const [j, m, t] = naechste.split("-").map(Number);
  const letzter = monate.at(-1) ?? "";
  for (let i = 0; ; i++) {
    const d = new Date(j, m - 1, t + 7 * i), ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (ym > letzter) break;
    zahl.set(ym, (zahl.get(ym) ?? 0) + 1);
  }
  return monate.map((ym) => zahl.get(ym) ?? 0);
}

// ---------- Wie lange reicht das Geld? ----------
export interface FixZahlung { name: string; betrag: number; naechste: string; haeufigkeit: Haeufigkeit; monatlich: number }
export interface Annahmen { heute: string; start: number; einnahmen: number; ausgaben: number; fix: FixZahlung[]; monate?: number }
export interface Stand { monat: string; stand: number }
export interface Reichweite {
  /** Zuerst der Stand heute, dann das Ende von diesem und jedem weiteren Monat */
  punkte: Stand[];
  /** Der Monat, in dem das Geld ausgeht; null: es reicht über die ganze Zeit */
  leer: string | null;
  /** Der letzte Monat, bis zu dessen Ende das Geld reicht; null: nicht einmal bis Ende dieses Monats */
  bis: string | null;
  /** So viel bleibt (oder fehlt) in einem durchschnittlichen Monat */
  proMonat: number;
}

/** Vom laufenden Monat zählt nur, was an Fixkosten noch fällig ist: Ob der Lohn schon da ist, weiss die App nicht. Ab
 *  dem nächsten Monat jeden Monat gleich: Einnahmen, minus Ausgaben, minus die Fixkosten, die dann fällig sind. */
export function reichweite({ heute, start, einnahmen, ausgaben, fix, monate = 24 }: Annahmen): Reichweite {
  const erster = heute.slice(0, 7), liste = Array.from({ length: monate + 1 }, (_, i) => monatPlus(erster, i));
  const faellig = liste.map(() => 0);
  for (const f of fix) faelligProMonat(f.naechste, f.haeufigkeit, liste).forEach((n, i) => { faellig[i] += n * f.betrag; });
  const punkte: Stand[] = [{ monat: erster, stand: start }];
  let stand = start;
  liste.forEach((m, i) => {
    stand += (i ? einnahmen - ausgaben : 0) - faellig[i];
    punkte.push({ monat: m, stand: Math.round(stand * 100) / 100 });
  });
  const i = punkte.findIndex((p) => p.stand < 0);
  return {
    punkte, leer: i < 0 ? null : punkte[i].monat, bis: i < 0 ? punkte.at(-1)!.monat : i <= 1 ? null : punkte[i - 1].monat,
    proMonat: einnahmen - ausgaben - fix.reduce((s, f) => s + f.monatlich, 0),
  };
}

// ---------- Achse ----------
/** Runde Stufen von 0 bis zur ersten Stufe, die den grössten Wert deckt; höchstens «hoechstens» Schritte */
export function stufen(max: number, hoechstens = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const roh = max / hoechstens, zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 2.5, 5, 10].map((x) => x * zehner).find((x) => x * hoechstens >= max * (1 - 1e-9))!;
  return Array.from({ length: Math.ceil(max / schritt - 1e-9) + 1 }, (_, i) => Math.round(i * schritt * 100) / 100);
}
