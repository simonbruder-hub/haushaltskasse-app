// Icons zum Installieren aus dem Zeichen der App (src/gemeinsam/zeichen.ts): ein SVG mit runder Fläche und PNGs in 192 und
// 512 Pixel, für Android zusätzlich mit voller Fläche (maskable, das Zeichen in der sicheren Mitte), fürs iPhone ein volles
// Quadrat (iOS rundet selbst). Nach einer Änderung am Zeichen: npm run icons (CHROMIUM=/pfad für ein vorinstalliertes Chromium).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const lesen = (pfad) => readFileSync(new URL(pfad, import.meta.url), "utf8");
const ziel = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));
const tokens = lesen("../src/gemeinsam/tokens.css"), FLAECHE = "#FBFAF7";
const farbe = (stufe) => tokens.match(new RegExp(`--app-haushalt-${stufe}: (#[0-9A-F]{6})`))[1];
const zeichen = JSON.parse(lesen("../src/gemeinsam/zeichen.ts").match(/^export const haushalt = (".*");$/m)[1])
  .replace(/var\(--([dml])\)/g, (_, stufe) => farbe(stufe)).replaceAll("var(--gap)", FLAECHE);
const svg = (rund, massstab) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="${rund}" fill="${FLAECHE}"/>`
  + `<g transform="translate(60 61) scale(${massstab}) translate(-60 -62)">${zeichen}</g></svg>\n`;
const icon = svg(26, 0.86);
writeFileSync(ziel("icon.svg"), icon);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage();
for (const [bild, name, px] of [[icon, "icon-192.png", 192], [icon, "icon-512.png", 512], [svg(0, 0.66), "icon-maskable-512.png", 512], [svg(0, 0.8), "apple-touch-icon.png", 180]]) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<body style="margin:0">${bild.replace("<svg ", `<svg width="${px}" height="${px}" style="display:block" `)}</body>`);
  await page.screenshot({ path: ziel(name), omitBackground: true });
}
await browser.close();
