import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { claudeNachstellen, CORS, einrichten, fehlerSammeln, kaffeeBeleg, schluesselEintragen, vorTagen } from "./hilfe";

// Produkte und Preise. Chromium spielt einen EAN-13-Strichcode als Kamera ab (7610200337030); gelesen wird er mit ZXing
// (WebAssembly aus dem Build, Chromium unter Linux hat keinen eingebauten BarcodeDetector). OpenFoodFacts und Claude sind nachgestellt.
const video = fileURLToPath(new URL("./fixtures/ean-kamera.mjpeg", import.meta.url));
const foto = readFileSync(new URL("./fixtures/beleg-kamera.mjpeg", import.meta.url));
test.use({
  serviceWorkers: "block",   // sonst sieht page.route die Anfragen an OpenFoodFacts und Claude nicht
  permissions: ["camera"],
  launchOptions: {
    executablePath: process.env.CHROMIUM ?? undefined,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${video}`],
  },
});

async function belegScannen(page: Page) {
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "kaffee.jpg", mimeType: "image/jpeg", buffer: foto });
  await expect(page.getByRole("heading", { name: "Coop" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /^Bestätigen/ }).click();
  await expect(page.getByRole("status")).toHaveText("Beleg gespeichert", { timeout: 15_000 });
}

test("Strichcode scannen, OpenFoodFacts, Regalpreis, Vergleich mit Belegen, Preisalarm", async ({ page }) => {
  test.setTimeout(120_000);
  const fehler = fehlerSammeln(page);
  await claudeNachstellen(page, [kaffeeBeleg(vorTagen(40), 12.9), kaffeeBeleg(vorTagen(5), 14.47)]);
  const offAnfragen: string[] = [];
  await page.route(/https:\/\/world\.open(food|beauty|products)facts\.org\/.*/, async (route) => {
    offAnfragen.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "application/json", headers: CORS, body: JSON.stringify({
      code: "7610200337030", status: 1, product: { product_name: "Caffè Crema Classico", generic_name_de: "Kaffeebohnen", brands: "Lavazza,Ferrero", quantity: "1 kg", categories_tags: ["en:coffees"] },
    }) });
  });
  await einrichten(page);
  await schluesselEintragen(page);

  // Erster Beleg: Kaffeebohnen 500 g bei Coop für 12.90, also 25.80 / kg
  await page.goto("./#/");
  await belegScannen(page);

  // Im Laden: Strichcode scannen
  await page.goto("./#/mehr");
  await page.getByRole("link", { name: /Produkte und Preise/ }).click();
  await expect(page.getByRole("listitem", { name: "Kaffeebohnen" })).toContainText("25.80 / kg");
  await page.getByRole("link", { name: "Preis prüfen" }).click();
  await expect(page.getByRole("heading", { name: "Caffè Crema Classico" })).toBeVisible({ timeout: 30_000 });
  expect(offAnfragen[0]).toContain("/api/v2/product/7610200337030?fields=");
  await expect(page.getByText(/Gefunden bei OpenFoodFacts/)).toBeVisible();
  await expect(page.getByLabel("Packungsgrösse")).toHaveValue("1");
  await expect(page.getByLabel("Einheit der Packung")).toHaveValue("kg");
  await page.getByRole("group", { name: "Vorschläge" }).getByRole("button", { name: "Kaffeebohnen" }).click();
  await page.getByRole("button", { name: "Speichern" }).click();

  // Bisher nur der Belegpreis von Coop
  await expect(page.getByRole("heading", { name: "Kaffeebohnen" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Lavazza · 1 kg")).toBeVisible();
  const preise = page.getByRole("list", { name: "Preise pro Laden" });
  await expect(preise.getByRole("listitem")).toHaveCount(1);
  await expect(preise.getByRole("listitem", { name: "Coop" })).toContainText("25.80 / kg");

  // Regalpreis bei Lidl: Aktion 19.90 statt 22.90
  await page.getByRole("group", { name: "Laden" }).getByRole("button", { name: "Lidl" }).click();
  await page.getByRole("switch", { name: "Aktion" }).click();
  await page.getByLabel("Aktionspreis").fill("19.90");
  await page.getByLabel("Normalpreis, falls angeschrieben").fill("22.90");
  await page.getByRole("button", { name: "Preis speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Preis gespeichert");
  await expect(preise.getByRole("listitem")).toHaveCount(2);
  await expect(preise.getByRole("listitem").first()).toHaveAccessibleName("Lidl");
  const lidl = preise.getByRole("listitem", { name: "Lidl" });
  await expect(lidl).toContainText("günstigster");
  await expect(lidl).toContainText("19.90 / kg");
  await expect(lidl).toContainText("Aktion 19.90");
  await expect(lidl).toContainText("Regal · statt 22.90");

  // Zweiter Beleg: gleicher Artikel bei Coop 14.47, also ein Preissprung von 12.17 %
  await page.goto("./#/");
  await belegScannen(page);
  await page.goto("./#/");
  const karte = page.getByTestId("preis-karte");
  await expect(karte).toContainText("1 neuer Preisalarm");
  await expect(karte).toContainText("Teurer: Kaffeebohnen · Coop");
  await expect(karte).toContainText("12.90 → 14.47 · +12.2 %");

  // Gelesen: verschwindet von der Übersicht
  await page.goto("./#/preise");
  await page.getByRole("button", { name: "Kaffeebohnen gelesen" }).click();
  await expect(page.getByRole("status")).toHaveText("Als gelesen markiert");
  await page.goto("./#/");
  await expect(page.getByTestId("preis-karte")).toContainText("Keine neuen Preisalarme");

  // Produkt: Verlauf, Artikel, Vergleich pro 100 g
  await page.goto("./#/preise");
  await page.getByRole("list", { name: "Produkte" }).getByRole("listitem", { name: "Kaffeebohnen" }).click();
  await expect(page.getByRole("list", { name: "Preisverlauf" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("list", { name: "Artikel" })).toContainText("EAN 7610200337030");
  await expect(page.getByRole("list", { name: "Artikel" })).toContainText("Beleg Coop · 500 g");
  await page.getByRole("button", { name: "Produkt bearbeiten" }).click();
  await page.getByRole("group", { name: "Vergleich" }).getByRole("button", { name: "100 g" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Speichern" }).click();
  await expect(lidl).toContainText("1.99 / 100 g");

  // Auf die Einkaufsliste: dort steht der günstigste Laden
  await page.getByRole("button", { name: "Auf die Einkaufsliste" }).click();
  await expect(page.getByRole("status")).toHaveText("«Kaffeebohnen» steht auf der Liste");
  await page.getByRole("link", { name: "Einkauf", exact: true }).click();
  await expect(page.getByRole("list", { name: "Offen" }).getByRole("listitem")).toHaveText(["Kaffeebohnenam günstigsten bei Lidl"]);
  expect(fehler()).toEqual([]);
});

test("Nummer eintippen, nicht bei OpenFoodFacts: kurz von Hand erfassen", async ({ page }) => {
  test.setTimeout(90_000);
  const gefragt: string[] = [];
  await page.route(/https:\/\/world\.open(food|beauty|products)facts\.org\/.*/, async (route) => {
    gefragt.push(new URL(route.request().url()).hostname);
    await route.fulfill({ status: 404, contentType: "application/json", headers: CORS, body: JSON.stringify({ code: "4006381333931", status: 0, status_verbose: "product not found" }) });
  });
  await einrichten(page);
  await page.goto("./#/preis-pruefen");
  const scanner = page.getByRole("dialog", { name: "Preis prüfen" });
  await scanner.getByRole("button", { name: "Nummer eintippen" }).click();
  await scanner.getByLabel("EAN-Nummer").fill("4006381333932");
  await expect(scanner.getByText(/Prüfziffer stimmt nicht/)).toBeVisible();
  await scanner.getByLabel("EAN-Nummer").fill("4006381333931");
  await scanner.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByText(/Nicht bei OpenFoodFacts/)).toBeVisible({ timeout: 15_000 });
  expect(gefragt).toEqual(["world.openfoodfacts.org", "world.openbeautyfacts.org", "world.openproductsfacts.org"]);
  await page.getByLabel("Bezeichnung auf der Packung").fill("Textmarker gelb");
  await page.getByLabel("Marke").fill("Stabilo");
  await page.getByLabel("Packungsgrösse").fill("4");
  await page.getByLabel("Einheit der Packung").selectOption("piece");
  await page.getByLabel("Produkt", { exact: true }).fill("Textmarker");
  await page.getByRole("group", { name: "Kategorie" }).getByRole("button", { name: "Alle Kategorien" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hobby" }).click();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name: "Textmarker" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Stabilo · 4 Stk.")).toBeVisible();
  // Zweites Mal dieselbe Nummer: sofort bekannt, ohne OpenFoodFacts zu fragen
  await page.getByRole("button", { name: "Nächster Artikel" }).click();
  await page.getByRole("dialog", { name: "Preis prüfen" }).getByRole("button", { name: "Nummer eintippen" }).click();
  await page.getByLabel("EAN-Nummer").fill("4006381333931");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("heading", { name: "Textmarker" })).toBeVisible();
  expect(gefragt).toHaveLength(3);
});
