// Holt das gemeinsame Aussehen von ViaTempo nach src/gemeinsam/ und die Symbole nach src/ui/symbole.ts. Der Haushalt
// liegt in einem eigenen Repository, darum eine Kopie: Änderungen immer dort machen und hier neu holen.
//   VIATEMPO=<Ordner apps> LUCIDE=<Ordner von lucide-static> npm run gemeinsam
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const quelle = process.env.VIATEMPO && join(process.env.VIATEMPO, "gemeinsam");
if (!quelle) { console.error("VIATEMPO fehlt: der Ordner «apps» aus dem Repository von ViaTempo."); process.exit(1); }
const ziel = fileURLToPath(new URL("../src/gemeinsam/", import.meta.url));
mkdirSync(join(ziel, "schriften"), { recursive: true });

for (const datei of ["tokens.css", "bausteine.css", "bewegung.css", "bewegung.js", "thema.js", "menue.js",
  "schriften/OFL.txt", "schriften/atkinson-hyperlegible-400.woff2", "schriften/atkinson-hyperlegible-400-kursiv.woff2",
  "schriften/atkinson-hyperlegible-700.woff2", "schriften/bricolage-grotesque.woff2", "schriften/martian-mono.woff2"]) {
  copyFileSync(join(quelle, datei), join(ziel, datei));
}

// Nur das Zeichen des Haushalts, nicht die Zeichen aller Apps
const zeichen = readFileSync(join(quelle, "logo/zeichen.js"), "utf8").match(/^export const haushalt = (".*");$/m);
if (!zeichen) throw new Error("In logo/zeichen.js fehlt das Zeichen «haushalt».");
writeFileSync(join(ziel, "zeichen.ts"), `// Kopie aus ViaTempo (gemeinsam/logo/zeichen.js), geholt mit scripts/gemeinsam.mjs. Inhalt eines <svg viewBox="0 0 120 120">.
export const haushalt = ${zeichen[1]};
`);

// Symbole aus Lucide (ISC), Name in der App → Name in Lucide
const SYMBOLE = {
  uebersicht: "layout-dashboard", beleg: "receipt-text", plus: "plus", ausgleich: "arrow-left-right", mehr: "ellipsis", budget: "chart-column",
  leben: "house", privat: "wallet", sparen: "piggy-bank", freizeit: "sparkles", kind: "baby", zweck: "target",
  konten: "landmark", kategorien: "tag", personen: "users", person: "user", einstellungen: "settings",
  wolke: "cloud", wolke_aus: "cloud-off", aktualisieren: "refresh-cw", rechts: "chevron-right", links: "chevron-left", pfeil: "arrow-right",
  haken: "check", x: "x", karte: "credit-card", muell: "trash-2", mail: "mail", link: "link", download: "download", info: "info",
  schluessel: "key-round", stift: "pencil", datei: "file-up", waage: "scale", suche: "search", laden: "store", kalender: "calendar",
  kamera: "camera", geschenk: "gift", bild: "image", licht: "flashlight", blitzauto: "zap", drehen: "rotate-cw", zauber: "wand-sparkles",
  rahmen: "scan", zuschneiden: "crop", strichcode: "barcode", preis: "badge-percent", alarm: "bell",
  einkauf: "shopping-basket", teilen: "share-2", trend_hoch: "trending-up", trend_runter: "trending-down", sonne: "sun", mond: "moon", alle_apps: "layout-grid", wiederkehrend: "repeat", vertrag: "file-text",
  gut: "circle-check", knapp: "triangle-alert", drueber: "octagon-alert", tabelle: "table-2", zurueck: "undo-2",
};
const lucide = process.env.LUCIDE && join(process.env.LUCIDE, "icons");
if (lucide) {
  const zeilen = Object.entries(SYMBOLE).map(([name, datei]) => {
    const svg = readFileSync(join(lucide, `${datei}.svg`), "utf8");
    const inhalt = svg.slice(svg.indexOf(">", svg.indexOf("<svg")) + 1, svg.lastIndexOf("</svg>")).replace(/\s*\n\s*/g, "").replace(/ \/>/g, "/>").trim();
    return `  ${name}: '${inhalt}',`;
  });
  writeFileSync(fileURLToPath(new URL("../src/ui/symbole.ts", import.meta.url)), `// Erzeugt mit scripts/gemeinsam.mjs aus Lucide (https://lucide.dev, Lizenz ISC), nicht von Hand ändern.
export const SYMBOLE = {
${zeilen.join("\n")}
} as const;
`);
}
console.log("Geholt:", ziel);
