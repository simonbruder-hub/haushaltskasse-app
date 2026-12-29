import { expect, test, type Browser, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import type http from "node:http";
import { fileURLToPath } from "node:url";
import { claudeNachstellen, einrichten, fassung, fehlerSammeln, gruppe, imVerlauf, kaffeeBeleg, mehr, ordnerServer, schluesselEintragen, vorTagen } from "./hilfe";

// Update von veröffentlichten Fassungen auf den aktuellen Build: gleiche Adresse, gleiche Datenbank im Browser. Die alten
// Fassungen kommen aus dem Git-Verlauf. Ohne Service Worker, damit der Wechsel sofort greift.
const M1 = "d4beb45", M2 = "e62e009", M3 = "2a7031a", M5 = "cccc01c", M6 = "96bc6ae";
const AKTUELL = fileURLToPath(new URL("../../neu", import.meta.url));
const PORT = 4181, URL_APP = `http://localhost:${PORT}/`;
let ordner = "";
let server: http.Server | undefined;
test.beforeAll(async () => { server = await ordnerServer(PORT, () => ordner); });
test.afterAll(() => { server?.close(); });

async function alteFassung(browser: Browser, commit: string): Promise<Page> {
  test.skip(!imVerlauf(commit), "Alte Fassung nicht im Git-Verlauf");
  ordner = fassung(commit);
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true, locale: "de-CH" });
  return ctx.newPage();
}

/** Ab jetzt liefert der Server den aktuellen Build. Fehler zählen erst ab hier: Alte Fassungen meldeten beim ersten Start noch «ErrnoError». */
function aktuelleFassung(page: Page) { ordner = AKTUELL; return fehlerSammeln(page); }

test("Update M1 auf aktuell: Daten bleiben, Belege und Ausgleich funktionieren", async ({ browser }) => {
  const page = await alteFassung(browser, M1);

  // Alte Fassung: Haushalt einrichten und ein Kind mit eigenem Topf erfassen
  await einrichten(page, URL_APP);
  await page.goto(URL_APP + "#/personen");
  await page.getByRole("button", { name: "Kind", exact: true }).click();
  await page.getByLabel("Name").fill("Mia");
  await page.getByRole("dialog").getByRole("button", { name: "Erfassen" }).click();
  await expect(page.getByText("Topf «Mia»")).toBeVisible();
  await expect(page.getByRole("link", { name: "Mehr", exact: true })).toHaveCount(0);
  await page.waitForTimeout(2000);   // M1 schreibt nach dem Speichern noch im Hintergrund in IndexedDB

  // Aktueller Build unter derselben Adresse: die Datenbank wird beim Start auf den neuen Stand gebracht
  const fehler = aktuelleFassung(page);
  await page.goto(URL_APP);
  await page.reload();
  await expect(page.getByRole("link", { name: "Mehr", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Hallo Noah" })).toBeVisible();
  await page.goto(URL_APP + "#/konten");
  await expect(page.getByRole("heading", { name: "Kinder" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Mia/ })).toBeVisible();

  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Betrag", { exact: true }).fill("40");
  await gruppe(page, "Wo").getByRole("button", { name: "Coop", exact: true }).click();
  await gruppe(page, "Was").getByRole("button", { name: "Lebensmittel" }).click();
  await page.getByRole("button", { name: /^Speichern/ }).click();
  await expect(page.getByRole("heading", { name: "Belege", exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Gespeichert", { timeout: 15_000 });
  await mehr(page, /^Ausgleich/);
  await expect(page.getByTestId("saldo-text")).toHaveText("Lea schuldet Noah");
  await expect(page.getByTestId("saldo-betrag")).toHaveText("CHF 20.00");

  // Nochmals neu laden: keine doppelte Migration, alles noch da
  await page.reload();
  await expect(page.getByTestId("saldo-betrag")).toHaveText("CHF 20.00", { timeout: 30_000 });
  expect(fehler()).toEqual([]);
  await page.context().close();
});

test("Update M2 auf aktuell: Belege und Saldo bleiben, Scanner geht", async ({ browser }) => {
  const page = await alteFassung(browser, M2);
  await einrichten(page, URL_APP);
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Betrag", { exact: true }).fill("50");
  await gruppe(page, "Wo").getByRole("button", { name: "Migros" }).click();
  await gruppe(page, "Was").getByRole("button", { name: "Lebensmittel" }).click();
  await page.getByRole("button", { name: /^Speichern/ }).click();
  await expect(page.getByRole("status")).toHaveText("Gespeichert", { timeout: 15_000 });
  await expect(page.getByLabel("Beleg aus Datei")).toHaveCount(0);   // M2 hat noch keinen Scanner

  const fehler = aktuelleFassung(page);
  await page.goto(URL_APP + "#/ausgleich");
  await page.reload();
  await expect(page.getByTestId("saldo-betrag")).toHaveText("CHF 25.00", { timeout: 30_000 });
  await page.getByRole("link", { name: "Belege", exact: true }).click();
  await expect(page.getByRole("link", { name: /Migros/ })).toContainText("50.00");
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await expect(page.getByLabel("Beleg aus Datei")).toHaveCount(1);
  expect(fehler()).toEqual([]);
  await page.context().close();
});

// Produkt und Kürzel aus einem KI-Scan bleiben; neue Scans legen Artikel mit Packung an
test("Update M3 auf aktuell: Produkte und Kürzel bleiben, Preise pro kg ab dem nächsten Scan", async ({ browser }) => {
  const page = await alteFassung(browser, M3);
  await claudeNachstellen(page, [kaffeeBeleg(vorTagen(40), 12.9), kaffeeBeleg(vorTagen(5), 14.47)]);
  const bild = readFileSync(new URL("./fixtures/beleg-kamera.mjpeg", import.meta.url));
  const scannen = async () => {
    await page.getByRole("link", { name: "Erfassen", exact: true }).click();
    await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "kaffee.jpg", mimeType: "image/jpeg", buffer: bild });
    await expect(page.getByRole("heading", { name: "Coop" })).toBeVisible({ timeout: 20_000 });
  };
  await einrichten(page, URL_APP);
  await schluesselEintragen(page);
  await scannen();
  await page.getByRole("button", { name: /^Bestätigen/ }).click();
  await expect(page.getByRole("status")).toHaveText("Beleg gespeichert", { timeout: 15_000 });

  const fehler = aktuelleFassung(page);
  await page.goto(URL_APP + "#/preise");
  await page.reload();
  const kaffee = page.getByRole("list", { name: "Produkte" }).getByRole("listitem", { name: "Kaffeebohnen" });
  await expect(kaffee).toContainText("kein Preis", { timeout: 30_000 });   // M3 kannte die Packung noch nicht
  // Zweiter Scan: Kürzel bekannt (Vorschlag), Packung 500 g, Preis pro kg
  await scannen();
  const position = page.getByRole("listitem", { name: "Kaffeebohnen" });
  await expect(position).toContainText("Vorschlag");
  await expect(position).toContainText("500 g");
  await page.getByRole("button", { name: /^Bestätigen/ }).click();
  await expect(page.getByRole("status")).toHaveText("Beleg gespeichert", { timeout: 15_000 });
  await page.goto(URL_APP + "#/preise");
  await expect(kaffee).toContainText("28.94 / kg");
  expect(fehler()).toEqual([]);
  await page.context().close();
});

// Von der Fassung mit Budget und Fixkosten (Oktober 2026): alles bleibt, neu sind das Aussehen und die Einkaufsliste
test("Update M5 auf aktuell: Beleg, Budget und Fixkost bleiben", async ({ browser }) => {
  const page = await alteFassung(browser, M5);
  const dialog = page.getByRole("dialog"), meldung = page.getByRole("status");
  await einrichten(page, URL_APP);
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Betrag", { exact: true }).fill("37.18");
  await gruppe(page, "Wo").getByRole("button", { name: "Migros", exact: true }).click();
  await gruppe(page, "Was").getByRole("button", { name: "Lebensmittel" }).click();
  await page.getByRole("button", { name: /^Speichern/ }).click();
  await expect(meldung).toHaveText("Gespeichert", { timeout: 15_000 });
  await page.goto(URL_APP + "#/budget");
  await page.getByRole("button", { name: "Budget", exact: true }).click();
  await dialog.getByRole("button", { name: "Kategorie", exact: true }).click();
  await dialog.getByRole("button", { name: "Lebensmittel", exact: true }).click();
  await dialog.getByLabel("Pro Monat (CHF)").fill("300");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(meldung).toHaveText("Budget gespeichert", { timeout: 15_000 });
  await page.getByRole("button", { name: "Fixkosten", exact: true }).click();
  await page.getByRole("button", { name: "Fixkost", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("Miete");
  await dialog.getByLabel("Betrag (CHF)").fill("2400");
  await dialog.getByRole("button", { name: "Gemeinsam Leben" }).click();
  await dialog.getByLabel("Lebensbereich").selectOption({ label: "Wohnen" });
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(meldung).toHaveText("Fixkost gespeichert", { timeout: 15_000 });

  const fehler = aktuelleFassung(page);
  await page.goto(URL_APP + "#/ausgleich");
  await page.reload();
  await expect(page.getByTestId("saldo-betrag")).toHaveText("CHF 18.59", { timeout: 30_000 });
  await page.goto(URL_APP + "#/belege");
  await expect(page.getByRole("link", { name: /Migros/ })).toContainText("37.18");
  await page.goto(URL_APP + "#/budget");
  await expect(page.getByRole("listitem", { name: "Lebensmittel Noah" })).toContainText("18.59 von 300.00");
  await page.goto(URL_APP + "#/budget/fixkosten");
  await expect(page.getByRole("listitem", { name: "Miete" })).toContainText("2’400.00");
  await page.getByRole("link", { name: "Einkauf", exact: true }).click();
  await page.getByLabel("Was fehlt?").fill("Milch");
  await page.getByLabel("Was fehlt?").press("Enter");
  await expect(page.getByRole("checkbox", { name: "Milch" })).toBeVisible();
  expect(fehler()).toEqual([]);
  await page.context().close();
});

test("Update M6 auf aktuell: Einkaufsliste bleibt, To-do-Liste geht", async ({ browser }) => {
  const page = await alteFassung(browser, M6);
  await einrichten(page, URL_APP);
  await page.getByRole("link", { name: "Einkauf", exact: true }).click();
  await page.getByLabel("Was fehlt?").fill("Milch");
  await page.getByLabel("Was fehlt?").press("Enter");
  await expect(page.getByRole("checkbox", { name: "Milch" })).toBeVisible();
  await page.waitForTimeout(2000);

  const fehler = aktuelleFassung(page);
  await page.goto(URL_APP + "#/einkauf");
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Milch" })).toBeVisible({ timeout: 30_000 });
  await page.goto(URL_APP + "#/todo");
  await page.getByLabel("Was steht an?").fill("Velo flicken");
  await page.getByLabel("Was steht an?").press("Enter");
  await expect(page.getByRole("checkbox", { name: "Velo flicken" })).toBeVisible();
  expect(fehler()).toEqual([]);
  await page.context().close();
});
