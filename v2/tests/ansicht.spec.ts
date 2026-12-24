import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { einrichten, erfassen, gruppe, speichern } from "./hilfe";

// Jede Seite mit erfundenen Daten, hell und dunkel, am schmalen Handy und am Laptop: Barrierefreiheit (axe), nichts ragt
// über den Rand, jeder Knopf ist gross genug für den Daumen (44 Pixel), keine Schrift unter 14 Pixel.
test.describe.configure({ mode: "parallel" });
const SEITEN = ["", "belege", "erfassen", "scan", "einkauf", "ausgleich", "mehr", "budget", "budget/fixkosten", "budget/sparziele", "budget/dauerauftraege", "budget/analyse",
  "preise", "konten", "kategorien", "personen", "einstellungen"];

/** Was an der offenen Ansicht nicht stimmt, als lesbare Liste */
async function maengel(page: Page, wo: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  const masse = await page.evaluate(() => {
    const sichtbar = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest(".unsichtbar, .sprung");
    const name = (e: Element) => (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 40);
    const ansicht = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
    const r: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) r.push(`${document.documentElement.scrollWidth - innerWidth} Pixel über dem Rand`);
    for (const e of ansicht.querySelectorAll("a[href], button, input, select, textarea")) {
      if (!sichtbar(e) || e.matches("p a, small a")) continue;   // Links mitten im Text dürfen so hoch wie die Zeile sein
      const k = (e.closest("label") ?? e).getBoundingClientRect();
      if (Math.min(k.width, k.height) < 43.5) r.push(`zu klein: ${name(e)} (${Math.round(k.width)} × ${Math.round(k.height)})`);
    }
    const text = document.createTreeWalker(ansicht, NodeFilter.SHOW_TEXT);
    while (text.nextNode()) {
      const e = text.currentNode.parentElement!;
      if (text.currentNode.textContent!.trim() && !e.closest("svg, script, style") && sichtbar(e) && parseFloat(getComputedStyle(e).fontSize) < 14) r.push(`Schrift unter 14: ${name(e)}`);
    }
    return [...new Set(r)];
  });
  return [...violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), ...masse].map((m) => `${wo}: ${m}`);
}

for (const [name, schema, breite, hoehe] of [["hell am schmalen Handy", "light", 320, 640], ["dunkel am Handy", "dark", 412, 839], ["hell am Laptop", "light", 1280, 800]] as const) {
  test(`Alle Seiten ${name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: schema, reducedMotion: "reduce" });
    await page.setViewportSize({ width: breite, height: hoehe });
    await einrichten(page);
    const alle = await maengel(page, "leere Übersicht");

    // Ein Beleg und ein Budget, damit die Seiten etwas zeigen
    await erfassen(page);
    await page.getByLabel("Betrag", { exact: true }).fill("48.65");
    await gruppe(page, "Wo").getByRole("button", { name: "Migros", exact: true }).click();
    await gruppe(page, "Was").getByRole("button", { name: "Lebensmittel" }).click();
    await speichern(page);
    await expect(page.getByRole("heading", { name: "Belege", exact: true })).toBeVisible();
    const dialog = page.getByRole("dialog"), feld = page.getByLabel("Was fehlt?");
    await page.goto("./#/einkauf");
    alle.push(...await maengel(page, "leere Einkaufsliste"));
    for (const was of ["Brot", "Butter für die Spitzbuben, falls die Aktion noch läuft, sonst Margarine"]) { await feld.fill(was); await feld.press("Enter"); await expect(page.getByRole("checkbox", { name: was })).toBeVisible(); }
    await page.getByRole("button", { name: "Brot ändern" }).click();
    alle.push(...await maengel(page, "Eintrag ändern"));
    await page.keyboard.press("Escape");
    await page.getByRole("checkbox", { name: "Brot" }).check();
    await expect(page.getByRole("heading", { name: "Im Wagen" })).toBeVisible();
    await page.goto("./#/budget");
    await page.getByRole("button", { name: "Budget", exact: true }).click();
    await dialog.getByLabel("Pro Monat (CHF)").fill("900");
    alle.push(...await maengel(page, "Neues Budget"));
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("listitem", { name: "Alles Noah" })).toBeVisible({ timeout: 15_000 });

    for (const seite of SEITEN) {
      await page.goto(`./#/${seite}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".skelett-gruppe")).toHaveCount(0);
      alle.push(...await maengel(page, `#/${seite}`));
    }
    await page.goto("./#/belege");
    await page.getByRole("list").getByRole("link", { name: /Migros/ }).first().click();
    await expect(page.getByRole("heading", { name: "Migros" })).toBeVisible();
    alle.push(...await maengel(page, "Beleg"));
    await page.goto("./#/konten");
    await page.getByRole("button", { name: "Neuer Topf" }).click();
    alle.push(...await maengel(page, "Neuer Topf"));
    await page.keyboard.press("Escape");
    await page.locator("[data-alle-apps]").click();
    alle.push(...await maengel(page, "Alle Apps"));
    expect(alle).toEqual([]);
  });
}
