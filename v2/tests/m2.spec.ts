import { expect, test } from "@playwright/test";
import { einrichten, erfassen, fehlerSammeln, gruppe, loeschen, speichern } from "./hilfe";

// Ein Gerät ohne Server: erfassen, aufteilen, Gutschein, Rabatt, Gutschrift, bearbeiten, löschen, ausgleichen, offline
test("Belege erfassen, aufteilen, Gutschrift, bearbeiten, ausgleichen", async ({ page, context }) => {
  const fehler = fehlerSammeln(page);
  await einrichten(page);

  // 1) Schnell erfassen: Migros, Lebensmittel, gemeinsam, bezahlt von Noah
  await erfassen(page);
  await page.getByLabel("Betrag", { exact: true }).fill("86.40");
  await gruppe(page, "Wo").getByRole("button", { name: "Migros" }).click();
  await gruppe(page, "Was").getByRole("button", { name: "Lebensmittel" }).click();
  await expect(gruppe(page, "Für wen").getByRole("button", { name: "Gemeinsam Leben" })).toHaveAttribute("aria-pressed", "true");
  await expect(gruppe(page, "Bezahlt von").getByRole("button", { name: "Noah Privat" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Aus diesem Beleg schuldet Lea Noah CHF 43.20")).toBeVisible();
  await speichern(page);
  await expect(page.getByRole("heading", { name: "Belege", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Migros/ })).toContainText("86.40");
  // «Gespeichert» heisst dauerhaft gespeichert: danach sofort neu laden (wie App wegwischen), der Beleg ist noch da
  await expect(page.getByRole("status")).toHaveText("Gespeichert");
  await page.reload();
  await expect(page.getByRole("link", { name: /Migros/ })).toContainText("86.40", { timeout: 20_000 });

  // 2) Coop mit Positionen: Shampoo für Noah (mit Rabatt), Rest gemeinsam, 5 Franken Superpunkte, bezahlt von Lea
  await erfassen(page);
  await page.getByLabel("Betrag", { exact: true }).fill("52.30");
  await gruppe(page, "Wo").getByRole("button", { name: "Coop", exact: true }).click();
  await gruppe(page, "Was").getByRole("button", { name: "Lebensmittel" }).click();
  await gruppe(page, "Bezahlt von").getByRole("button", { name: "Lea Privat" }).click();
  await page.getByRole("button", { name: "Weitere Angaben" }).click();
  await page.getByRole("button", { name: "Gutschein hinzufügen" }).click();
  await page.getByLabel("Betrag des Gutscheins").fill("5");
  await expect(page.getByText("Vom Konto: CHF 47.30")).toBeVisible();
  await page.getByRole("switch", { name: "In Positionen aufteilen" }).click();
  await page.getByLabel("Position 1", { exact: true }).fill("Shampoo");
  await page.getByLabel("Betrag Position 1").fill("7.90");
  await page.getByLabel("Rabatt Position 1").fill("1");
  await gruppe(page, "Topf Position 1").getByRole("button", { name: "Noah", exact: true }).click();
  await expect(page.getByText("Rest 44.40")).toBeVisible();
  await expect(page.getByText("Aus diesem Beleg schuldet Noah Lea CHF 27.22")).toBeVisible();
  await speichern(page);
  await expect(page.getByRole("link", { name: /Coop/ })).toContainText("52.30");

  // Detail: Anteile und Positionen
  await page.getByRole("link", { name: /Coop/ }).click();
  await expect(page.getByText("Aus diesem Beleg schuldet Noah Lea CHF 27.22")).toBeVisible();
  await expect(page.getByText("Rabatt 1.00")).toBeVisible();
  await expect(page.getByText("Übriges")).toBeVisible();

  // 3) Gutschrift: Shampoo zurückgebracht, Geld zurück auf Leas Karte, gehört Noah
  await erfassen(page);
  await gruppe(page, "Art").getByRole("button", { name: "Gutschrift" }).click();
  await page.getByLabel("Betrag", { exact: true }).fill("7.90");
  await gruppe(page, "Wo").getByRole("button", { name: "Coop", exact: true }).click();
  await gruppe(page, "Für wen").getByRole("button", { name: "Noah", exact: true }).click();
  await gruppe(page, "Zurück auf").getByRole("button", { name: "Lea Privat" }).click();
  await expect(page.getByText("Aus dieser Gutschrift schuldet Lea Noah CHF 7.90")).toBeVisible();
  await speichern(page);
  await expect(page.getByRole("link", { name: /Gutschrift/ })).toContainText("7.90");

  // Saldo: 43.20 − 27.22 + 7.90 = 23.88
  await page.getByRole("link", { name: "Ausgleich", exact: true }).click();
  await expect(page.getByTestId("saldo-text")).toHaveText("Lea schuldet Noah");
  await expect(page.getByTestId("saldo-betrag")).toHaveText("CHF 23.88");

  // 4) Bearbeiten: Migros war 90 Franken
  await page.getByRole("link", { name: "Belege", exact: true }).click();
  await page.getByRole("link", { name: /Migros/ }).click();
  await page.getByRole("link", { name: "Bearbeiten" }).click();
  await expect(page.getByLabel("Betrag", { exact: true })).toHaveValue("86.40");
  await page.getByLabel("Betrag", { exact: true }).fill("90");
  await speichern(page);
  await expect(page.getByRole("link", { name: "Bearbeiten" })).toBeVisible();
  await expect(page.getByText("CHF 90.00", { exact: true })).toBeVisible();
  await expect(page.getByText("Aus diesem Beleg schuldet Lea Noah CHF 45.00")).toBeVisible();

  // 5) Ausgleich buchen: danach quitt
  await page.getByRole("link", { name: "Ausgleich", exact: true }).click();
  await expect(page.getByTestId("saldo-betrag")).toHaveText("CHF 25.68");
  await page.getByRole("button", { name: "Ausgleich erfassen" }).click();
  await expect(page.getByLabel("Betrag (CHF)")).toHaveValue("25.68");
  await page.getByRole("button", { name: "Ausgleich buchen" }).click();
  await expect(page.getByTestId("saldo-text")).toHaveText("Ihr seid quitt");
  await expect(page.getByRole("button", { name: /Ausgleichszahlung/ })).toBeVisible();

  // 6) Gutschrift löschen: jetzt schuldet Noah Lea 7.90
  await page.getByRole("link", { name: "Belege", exact: true }).click();
  await page.getByRole("link", { name: /Gutschrift/ }).click();
  await loeschen(page, "Beleg löschen");
  await expect(page.getByRole("heading", { name: "Belege", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Gutschrift/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Ausgleich", exact: true }).click();
  await expect(page.getByTestId("saldo-text")).toHaveText("Noah schuldet Lea");
  await expect(page.getByTestId("saldo-betrag")).toHaveText("CHF 7.90");

  // Filter und Suche in der Liste
  const belege = page.getByRole("main").getByRole("link", { name: /Migros|Coop/ });
  await page.getByRole("link", { name: "Belege", exact: true }).click();
  await gruppe(page, "Filter").getByRole("button", { name: "Noah" }).click();
  await expect(belege).toHaveCount(1);
  await gruppe(page, "Filter").getByRole("button", { name: "Gemeinsam" }).click();
  await expect(belege).toHaveCount(2);
  await page.getByLabel("Belege suchen").fill("migros");
  await expect(belege).toHaveCount(1);

  // Übersicht: Ausgleich, dieser Monat, zuletzt erfasst
  await page.getByRole("link", { name: "Übersicht", exact: true }).click();
  await expect(page.getByText("Noah schuldet Lea")).toBeVisible();
  await expect(page.getByText("CHF 142.30")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Zuletzt erfasst" })).toBeVisible();

  // Neu laden und offline: alles noch da
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto("./#/belege");
  await page.reload();
  await expect(page.getByRole("link", { name: /Coop/ })).toContainText("52.30", { timeout: 20_000 });
  await context.setOffline(false);
  expect(fehler()).toEqual([]);
});
