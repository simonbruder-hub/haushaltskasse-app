import { expect, test } from "@playwright/test";
import type http from "node:http";
import { belegBild, einrichten, ordnerServer, REPO } from "./hilfe";

// Wie auf GitHub Pages: das ganze Repository als Website, die neue App unter /neu/, die alte App (mit Texterkennung) darüber.
// Prüft mit echtem Service Worker: Texterkennung einmal online laden, danach geht sie auch ohne Netz.
const PORT = 4182;
let server: http.Server | undefined;
test.beforeAll(async () => { server = await ordnerServer(PORT, () => REPO); });
test.afterAll(() => { server?.close(); });

test("GitHub-Pages-Aufbau: Texterkennung kommt von der alten App und geht danach offline", async ({ page, context }) => {
  test.setTimeout(240_000);
  await einrichten(page, `http://localhost:${PORT}/neu/`);
  await expect(page.getByRole("status")).toHaveText("Haushalt eingerichtet", { timeout: 15_000 });   // erst jetzt fest gespeichert
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();   // ab jetzt steuert der Service Worker die Seite
  await expect(page.getByRole("heading", { name: "Hallo Noah" })).toBeVisible({ timeout: 30_000 });

  const bild = await belegBild(page, ["COOP", "", "BROT HALBWEISS           3.20", "BUTTER 250G              4.10", "", "TOTAL CHF                7.30"]);
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "coop.png", mimeType: "image/png", buffer: bild });
  await expect(page.getByText("Beleg prüfen · auf dem Gerät gelesen")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("summe")).toContainText("Summe stimmt");

  // Ohne Netz: App neu starten und nochmals lesen
  await context.setOffline(true);
  await page.goto(`http://localhost:${PORT}/neu/#/`);
  await expect(page.getByRole("heading", { name: "Hallo Noah" })).toBeVisible({ timeout: 30_000 });
  const bild2 = await belegBild(page, ["COOP", "", "MILCH 1L                 1.95", "", "TOTAL CHF                1.95"]);
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "coop2.png", mimeType: "image/png", buffer: bild2 });
  await expect(page.getByText("Beleg prüfen · auf dem Gerät gelesen")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("summe")).toContainText("Summe stimmt");
  await context.setOffline(false);
});
