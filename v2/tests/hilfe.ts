import { expect, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

// Gemeinsames der Browser-Tests: Haushalt einrichten, Kassenzettel zeichnen, Claude nachstellen, alte Fassungen ausliefern.
// Alle Namen, Beträge und Belege sind erfunden.
export const REPO = fileURLToPath(new URL("../../", import.meta.url));

/** Haushalt von Noah und Lea; bis M5 hiessen die Felder «Person 1» und «Person 2» */
export async function einrichten(page: Page, url = "./") {
  await page.goto(url);
  await page.getByText("Neuen Haushalt einrichten").click({ timeout: 60_000 });
  await page.getByLabel("Dein Vorname").or(page.getByLabel("Person 1")).fill("Noah");
  await page.getByLabel("Zweite Person").or(page.getByLabel("Person 2")).fill("Lea");
  await page.getByRole("button", { name: "Haushalt einrichten" }).click();
  await expect(page.getByRole("heading", { name: "Hallo Noah" })).toBeVisible({ timeout: 30_000 });
}

/** Sammelt Fehler der Seite; «ErrnoError» meldet PGlite einmalig, wenn der Datenordner beim ersten Start noch fehlt */
export function fehlerSammeln(page: Page) {
  const fehler: string[] = [];
  page.on("pageerror", (e) => fehler.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") fehler.push(m.text()); });
  return () => fehler.filter((f) => !/favicon|Failed to load resource|ErrnoError/.test(f));
}

export const erfassen = async (page: Page) => {
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await expect(page.getByLabel("Betrag", { exact: true })).toBeVisible();
};
export const gruppe = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
export const speichern = (page: Page) => page.getByRole("button", { name: /^(Speichern|Änderung speichern)/ }).click();
/** Konten, Kategorien, Personen und Einstellungen liegen unter «Mehr» */
export const mehr = async (page: Page, eintrag: RegExp) => {
  await page.getByRole("link", { name: "Mehr", exact: true }).click();
  await page.getByRole("link", { name: eintrag }).click();
};
/** Löschen: das erste Drücken macht den Knopf scharf, das zweite bestätigt */
export const loeschen = async (page: Page, name: string) => {
  const knopf = page.getByRole("button", { name });
  await knopf.click();
  await page.locator("[data-halten-zustand=scharf]").click();
};

/** Datum vor so vielen Tagen, damit Tests nicht mit der Zeit veralten */
export const vorTagen = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return new Intl.DateTimeFormat("sv-SE").format(d); };

/** Ein Kassenzettel als Bild. Ohne Handy-Emulation gezeichnet, sonst hängt die Schriftgrösse von der Chromium-Version ab. */
export async function belegBild(page: Page, zeilen: string[]): Promise<Buffer> {
  const ctx = await page.context().browser()!.newContext({ viewport: { width: 560, height: 120 + zeilen.length * 44 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false });
  const p = await ctx.newPage();
  await p.setContent(`<body style="margin:0;background:#fff"><pre style="font:600 30px/44px 'DejaVu Sans Mono',monospace;margin:30px;color:#111">${zeilen.join("\n")}</pre></body>`);
  const b = await p.screenshot({ type: "png" });
  await ctx.close();
  return b;
}

export const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "request-id" };
export interface Anfrage { body: Record<string, unknown>; headers: Record<string, string> }
/** Stellt die Claude-API nach (ohne Schlüssel und Kosten): die Antworten der Reihe nach, die letzte bleibt */
export async function claudeNachstellen(page: Page, antworten: object[], usage = { input_tokens: 3000, output_tokens: 900 }): Promise<Anfrage[]> {
  const anfragen: Anfrage[] = [];
  await page.route("https://api.anthropic.com/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const antwort = antworten[Math.min(anfragen.length, antworten.length - 1)];
    anfragen.push({ body: req.postDataJSON(), headers: req.headers() });
    await route.fulfill({ status: 200, contentType: "application/json", headers: { ...CORS, "request-id": "req_test" }, body: JSON.stringify({
      id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", stop_sequence: null,
      content: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: JSON.stringify(antwort) }],
      usage: { ...usage, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    }) });
  });
  return anfragen;
}
export async function schluesselEintragen(page: Page) {
  await page.goto(new URL("#/einstellungen", page.url()).href);
  await page.getByLabel("API-Schlüssel").fill("sk-ant-api03-test0000000000000000000000");
  await page.getByRole("button", { name: "Speichern", exact: true }).first().click();
  await expect(page.getByText("Schlüssel …0000")).toBeVisible();
}
/** Ein Beleg, wie ihn die KI liefert: Coop, eine Packung Kaffeebohnen zu 500 g */
export function kaffeeBeleg(datum: string, preis: number) {
  return {
    document: { document_type: "receipt", language: "de", legibility: "good", is_complete: true, warnings: [] },
    merchant: { name: "Coop", chain_key: "coop", branch_name: null, street: null, postal_code: null, city: null, country: "CH", vat_number: null },
    transaction: { date: datum, time: "10:15", currency: "CHF", receipt_number: null, register_id: null, receipt_barcode_text: null, is_refund: false },
    line_items: [{ position: 1, raw_text: `QUALITE&PRIX CAFE CREME BOHNEN 500G ${preis.toFixed(2)}`, item_type: "product", quantity: 1, quantity_unit: "piece", unit_price: null,
      regular_price: preis, item_discount: 0, discount_label: null, final_price: preis, is_promo: false, pack_size_hint: { value: 500, unit: "g" },
      multipack_count: null, vat_code: null, ean: null, confidence: "high", product_name: "Kaffeebohnen", category: "Lebensmittel" }],
    basket_discounts: [], payments: [{ kind: "debit_card", label: "Karte", amount: preis, card_last4: null }],
    loyalty: { program: "none", card_masked: null, points_earned: null, points_redeemed: null },
    totals: { subtotal: preis, total: preis, rounding: 0, vat_lines: [] },
  };
}

/** Die Texterkennung liegt bei der alten App, eine Ebene über neu/; die Vorschau liefert nur neu/ aus (geht nur ohne Service Worker) */
export async function texterkennung(page: Page) {
  await page.route(/\/(ocr\/[^?]+|bon\.js)(\?.*)?$/, async (route) => {
    const pfad = new URL(route.request().url()).pathname.replace(/^\//, "");
    const typ = pfad.endsWith(".js") ? "text/javascript" : pfad.endsWith(".gz") ? "application/gzip" : "application/octet-stream";
    await route.fulfill({ status: 200, contentType: typ, body: readFileSync(REPO + pfad) });
  });
}

const TYPEN: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".data": "application/octet-stream", ".png": "image/png", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".json": "application/json", ".gz": "application/gzip",
};
/** Kleiner Server für einen Ordner, der sich im Betrieb wechseln lässt (Update von einer alten Fassung) */
export async function ordnerServer(port: number, wurzel: () => string): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    let datei = normalize(join(wurzel(), decodeURIComponent((req.url ?? "/").split("?")[0])));
    if (!datei.startsWith(normalize(wurzel()))) { res.writeHead(403).end(); return; }
    if (existsSync(datei) && statSync(datei).isDirectory()) datei = join(datei, "index.html");
    if (!existsSync(datei)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "content-type": TYPEN[extname(datei)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(datei));
  });
  await new Promise<void>((ok) => server.listen(port, ok));
  return server;
}
/** Liegt der Commit im Verlauf? In einem flachen Klon fehlen alte Fassungen. */
export const imVerlauf = (commit: string) => { try { execFileSync("git", ["cat-file", "-e", commit], { cwd: REPO, stdio: "ignore" }); return true; } catch { return false; } };
/** Holt den Ordner neu/ einer veröffentlichten Fassung aus dem Verlauf in einen eigenen Ordner */
export function fassung(commit: string): string {
  const ordner = mkdtempSync(join(tmpdir(), "haushalt-fassung-"));
  execFileSync("sh", ["-c", `git archive ${commit} neu | tar -x -C "${ordner}"`], { cwd: REPO });
  return join(ordner, "neu");
}
