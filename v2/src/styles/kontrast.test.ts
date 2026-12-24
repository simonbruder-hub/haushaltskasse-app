import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

/** Rechnet die Kontraste aller Farbpaare nach (WCAG 2.2): Text 4.5:1, grosse Schrift, Symbole und Ränder 3:1 */
const lesen = (datei: string) => readFileSync(new URL(datei, import.meta.url), "utf8");
const css = ["../gemeinsam/tokens.css", "./farben.css"].map(lesen).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
const werte = Object.fromEntries([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

type Design = "hell" | "dunkel";
function farbe(name: string, d: Design): string {
  if (name.startsWith("#")) return name.toUpperCase();
  const w = werte[name];
  if (!w) throw new Error(`Die Farbe ${name} fehlt.`);
  const paar = w.match(/^light-dark\((#\w{6}), (#\w{6})\)$/), verweis = w.match(/^var\((--[\w-]+)\)$/);
  return paar ? paar[d === "hell" ? 1 : 2] : verweis ? farbe(verweis[1], d) : w;
}
function helligkeit(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function kontrast(a: string, b: string) {
  const [x, y] = [helligkeit(a), helligkeit(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Alle Paare, die unter der Grenze liegen, mit ihrem Wert */
const zuTief = (paare: [string, string][], grenze: number) => (["hell", "dunkel"] as const).flatMap((d) => paare
  .map(([a, b]) => ({ a, b, k: kontrast(farbe(a, d), farbe(b, d)) }))
  .filter((p) => p.k < grenze).map((p) => `${d}: ${p.a} auf ${p.b} ${p.k.toFixed(2)}`));

const FLAECHEN = ["--bg", "--zone", "--tint"], KONTEN = ["leben", "privat", "sparen", "freizeit", "kind", "zweck"];
const mal = (vorne: string[], hinten: string[]) => vorne.flatMap((v) => hinten.map((h) => [v, h] as [string, string]));

test("Schrift hat mindestens 4.5:1", () => {
  expect(zuTief([
    ...mal(["--ink", "--ink2", "--muted", "--akzent", "--rot"], FLAECHEN), ...mal(["--gut", "--warn"], ["--bg", "--zone"]),
    ["--btn-ink", "--btn"], ["--akzent-ink", "--akzent"], ["--gut", "--gut-bg"], ["--warn", "--warn-bg"], ["--rot", "--rot-bg"],
    ...KONTEN.map((k) => [`--k-${k}`, `--k-${k}-bg`] as [string, string]),
  ], 4.5)).toEqual([]);
});

test("Ränder, Symbole, Punkte und Balken haben mindestens 3:1", () => {
  expect(zuTief([...mal(["--line2", "--gut", "--warn", "--rot", "--akzent", ...KONTEN.map((k) => `--k-${k}`)], ["--bg", "--zone"]),
    ...mal(["--gut", "--warn", "--rot", "--akzent", ...KONTEN.map((k) => `--k-${k}`)], ["--line"])], 3)).toEqual([]);
});

test("Weisse Buchstaben auf den Farben der Personen und Läden haben mindestens 4.5:1", () => {
  const personen = lesen("../ui/kit.tsx").match(/const FARBEN[^=]*= (\[.*\]);/)![1], laeden = lesen("../lib/auswahl.ts").match(/LADEN_FARBE[^=]*= \{([\s\S]*?)\};/)![1];
  const farben = [...(personen + laeden).matchAll(/#[0-9a-f]{6}/gi)].map((m) => m[0]);
  expect(farben.length).toBeGreaterThan(12);
  expect(farben.filter((f) => kontrast("#FFFFFF", f.toUpperCase()) < 4.5)).toEqual([]);
});
