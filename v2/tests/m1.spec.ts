import { expect, test } from "@playwright/test";
import { einrichten, fehlerSammeln, mehr } from "./hilfe";

test("Einrichten, Konten, Kategorien, Kind, Neustart, offline", async ({ page, context }) => {
  const fehler = fehlerSammeln(page);
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Euer Haushalt an einem Ort" })).toBeVisible({ timeout: 30_000 });
  // Ohne zwei verschiedene Namen geht es nicht weiter
  await page.getByText("Neuen Haushalt einrichten").click();
  await page.getByLabel("Dein Vorname").fill("Noah");
  await page.getByLabel("Zweite Person").fill("Noah");
  await expect(page.getByText("Bitte zwei verschiedene Namen.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Haushalt einrichten" })).toBeDisabled();
  await einrichten(page);
  await expect(page.getByRole("heading", { name: "Erfasst euren ersten Einkauf" })).toBeVisible();

  // Gemeinsam Leben als echtes Konto führen, Karte erfassen
  await mehr(page, /^Konten und Töpfe/);
  await expect(page.getByRole("heading", { name: "Konten und Töpfe" })).toBeVisible();
  await page.getByRole("link", { name: /Gemeinsam Leben/ }).click();
  await page.getByRole("button", { name: "Als echtes Konto führen" }).click();
  await page.getByLabel("IBAN, freiwillig").fill("CH93 0076 2011 6238 5295 8");
  await expect(page.getByText("Die IBAN stimmt nicht")).toBeVisible();
  await page.getByLabel("IBAN, freiwillig").fill("CH93 0076 2011 6238 5295 7");
  await page.getByLabel("Bank").fill("Musterbank");
  await page.getByRole("dialog").getByRole("button", { name: "Als echtes Konto führen" }).click();
  await expect(page.getByText("Echtes Konto", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Neu" }).click();
  await page.getByLabel("Bezeichnung").fill("Debit Gemeinsam");
  await page.getByLabel("Letzte 4 Ziffern").fill("4711");
  await page.getByRole("button", { name: "Zahlungsmittel erfassen" }).click();
  await expect(page.getByText("•••• 4711")).toBeVisible();

  // Kategorie «Velo» in den gemeinsamen Topf
  await mehr(page, /^Kategorien/);
  await page.getByRole("button", { name: /^Velo/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Gemeinsam Leben/ }).click();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("button", { name: /^Velo/ })).toContainText("Gemeinsam Leben");

  // Kind mit eigenem Topf
  await mehr(page, /^Personen/);
  await page.getByRole("button", { name: "Kind", exact: true }).click();
  await page.getByLabel("Name").fill("Mia");
  await page.getByRole("dialog").getByRole("button", { name: "Kind erfassen" }).click();
  await expect(page.getByText("Topf «Mia»")).toBeVisible();

  // «Kind erfasst» heisst dauerhaft gespeichert: danach sofort neu laden, alles noch da
  await expect(page.getByRole("status")).toHaveText("Kind erfasst", { timeout: 15_000 });
  await page.reload();
  await expect(page.getByText("Topf «Mia»")).toBeVisible({ timeout: 20_000 });
  await mehr(page, /^Konten und Töpfe/);
  await expect(page.getByRole("heading", { name: "Kinder" })).toBeVisible();

  // Einstellungen
  await mehr(page, /^Einstellungen/);
  await expect(page.getByText("Nur auf diesem Gerät").first()).toBeVisible();

  // Offline starten (Service Worker)
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Einstellungen" })).toBeVisible({ timeout: 20_000 });
  await context.setOffline(false);
  expect(fehler()).toEqual([]);
});
