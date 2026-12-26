import { expect, test } from "@playwright/test";
import { einrichten, erfassen, fehlerSammeln, gruppe, speichern } from "./hilfe";

// Budgets mit Ampel, Abos und «Wie lange reicht das Geld?». Alle Zahlen sind von Hand gerechnet.
test.describe.configure({ mode: "parallel" });
/** «Februar 2027»: der Monat in so vielen Monaten */
const monat = (plus: number) => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth() + plus, 1).toLocaleDateString("de-CH", { month: "long", year: "numeric" }); };
const gespeichert = { timeout: 15_000 };

test("Budgets: Soll, Ist und Rest mit Ampel, Einzelheiten und Monat davor", async ({ page }) => {
  const fehler = fehlerSammeln(page), dialog = page.getByRole("dialog");
  await einrichten(page);
  // 60.00 gemeinsam: Noah trägt 30.00. Und 30.00 nur für Noah.
  await erfassen(page);
  await page.getByLabel("Betrag", { exact: true }).fill("60");
  await gruppe(page, "Wo").getByRole("button", { name: "Migros", exact: true }).click();
  await gruppe(page, "Was").getByRole("button", { name: "Lebensmittel" }).click();
  await speichern(page);
  await expect(page.getByRole("heading", { name: "Belege", exact: true })).toBeVisible();
  await erfassen(page);
  await page.getByLabel("Betrag", { exact: true }).fill("30");
  await gruppe(page, "Was").getByRole("button", { name: "Restaurant" }).click();
  await gruppe(page, "Für wen").getByRole("button", { name: "Noah", exact: true }).click();
  await speichern(page);
  await expect(page.getByRole("heading", { name: "Belege", exact: true })).toBeVisible();

  await page.goto("./#/budget");
  await page.getByRole("button", { name: "Budget", exact: true }).click();
  await dialog.getByRole("button", { name: "Kategorie", exact: true }).click();
  await dialog.getByRole("button", { name: "Lebensmittel", exact: true }).click();
  await dialog.getByLabel("Pro Monat (CHF)").fill("100");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const essen = page.getByRole("listitem", { name: "Lebensmittel Noah" });
  await expect(essen).toContainText("Ist 30.00 von 100.00", gespeichert);
  await expect(essen).toContainText("70.00Rest, auf Kurs");

  // Wofür es noch kein Budget gibt, steht darunter; von dort sind Person und Kategorie schon gewählt
  await page.getByRole("button", { name: "Budget für Restaurant von Noah anlegen" }).click();
  await expect(dialog.getByRole("button", { name: "Restaurant", exact: true })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByLabel("Pro Monat (CHF)").fill("25");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const restaurant = page.getByRole("listitem", { name: "Restaurant Noah" });
  await expect(restaurant).toContainText("−5.00Rest, überzogen", gespeichert);
  await expect(restaurant).not.toContainText("heute noch");
  await expect(page.getByRole("button", { name: "Budget für Restaurant von Noah anlegen" })).toHaveCount(0);

  await essen.getByRole("button").click();
  await expect(dialog.getByRole("heading", { name: "Lebensmittel Noah" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /Migros/ })).toContainText("30.00");
  await dialog.getByRole("button", { name: "Budget bearbeiten" }).click();
  await expect(dialog.getByLabel("Pro Monat (CHF)")).toHaveValue("100");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Vorheriger Monat" }).click();
  await expect(page.getByText(`Im ${monat(-1)} gab es noch kein Budget.`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Nächster Monat" })).toBeEnabled();
  expect(fehler()).toEqual([]);
});

test("Abos: Kosten im Jahr; Auswertung: wie lange das Geld reicht", async ({ page }) => {
  const fehler = fehlerSammeln(page), dialog = page.getByRole("dialog");
  await einrichten(page);
  await page.goto("./#/budget/abos");
  await expect(page.getByRole("heading", { name: "Noch keine Abos" })).toBeVisible();
  await page.getByRole("button", { name: "Abo", exact: true }).click();
  await dialog.getByLabel("Name", { exact: true }).fill("Streaming");
  await dialog.getByLabel("Betrag (CHF)").fill("18.90");
  const h = new Date(), naechster = new Date(h.getFullYear(), h.getMonth() + 1, 15);
  await dialog.getByLabel("Nächste Zahlung").fill(new Intl.DateTimeFormat("sv-SE").format(naechster));
  await dialog.getByRole("button", { name: "Gemeinsam Leben" }).click();
  await dialog.getByLabel("Lebensbereich").selectOption({ label: "Freizeit" });
  await dialog.getByRole("button", { name: "Speichern" }).click();
  // 12 × 18.90 = 226.80, je die Hälfte 113.40
  await expect(page.getByRole("listitem", { name: "Streaming" })).toContainText("226.80 im Jahr", gespeichert);
  await expect(page.getByTestId("abo-summe")).toContainText("CHF 226.80");
  await expect(page.getByTestId("abo-summe")).toContainText("Noah 113.40");
  await page.getByRole("button", { name: "Fixkosten", exact: true }).click();
  await expect(page.getByRole("listitem", { name: "Streaming" })).toContainText("Abo");

  // 1100 heute, 481.10 Ausgaben und 18.90 Fixkosten im Monat: 1100, 600, 100, dann reicht es nicht mehr
  await page.getByRole("button", { name: "Auswertung", exact: true }).click();
  const reichweite = page.getByTestId("reichweite"), feld = (name: string) => reichweite.getByLabel(name, { exact: true });
  await feld("Geld heute (CHF)").fill("1100");
  await feld("Einnahmen pro Monat (CHF)").fill("0");
  await feld("Ausgaben pro Monat (CHF)").fill("481.10");
  await expect(reichweite).toContainText(`Bis Ende ${monat(2)}`);
  await expect(reichweite).toContainText(`Im ${monat(3)} geht das Geld aus. Im Schnitt fehlen 500.00 pro Monat.`);
  await reichweite.getByText("Als Tabelle").click();
  await expect(reichweite.getByRole("row", { name: new RegExp(`^${monat(2)}`) })).toContainText("100");

  // Mit der Tastatur Monat für Monat ablesen
  const ablesen = reichweite.getByLabel("Stand am Ende eines Monats ablesen");
  await ablesen.focus();
  for (let i = 0; i < 2; i++) await ablesen.press("ArrowRight");
  await expect(ablesen).toHaveAttribute("aria-valuetext", `Ende ${monat(1)}: CHF 600`);

  await reichweite.getByLabel("Einnahmen pro Monat (CHF), Schieber").fill("500");
  await expect(reichweite).toContainText("Mehr als zwei Jahre");
  await reichweite.getByRole("button", { name: "Zurück zu den Zahlen der App" }).click();
  await expect(feld("Geld heute (CHF)")).toHaveValue("0");
  await expect(reichweite.getByRole("button", { name: "Zurück zu den Zahlen der App" })).toHaveCount(0);
  expect(fehler()).toEqual([]);
});
