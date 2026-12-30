import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { einrichten, erfassen, gruppe, speichern } from "./hilfe";

// Jede Seite mit erfundenen Daten, hell und dunkel, am schmalen Handy und am Laptop: Barrierefreiheit (axe), nichts ragt
// über den Rand, jeder Knopf ist gross genug für den Daumen (44 Pixel), keine Schrift unter 14 Pixel.
test.describe.configure({ mode: "parallel" });
const SEITEN = ["", "belege", "erfassen", "scan", "einkauf", "todo", "todo/wand", "ausgleich", "mehr", "budget", "budget/fixkosten", "budget/abos", "budget/sparziele", "budget/dauerauftraege", "budget/analyse",
  "preise", "konten", "kategorien", "personen", "einstellungen"];

/** Was an der offenen Ansicht nicht stimmt, als lesbare Liste */
async function maengel(page: Page, wo: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  const masse = await page.evaluate((breite) => {
    const sichtbar = (e: Element) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest(".unsichtbar, .sprung");
    const name = (e: Element) => (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 40);
    const ansicht = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
    const r: string[] = [];
    // Am Handy wächst innerWidth mit, wenn etwas herausragt: darum zählt die Breite des Geräts
    const zuBreit = Math.max(document.documentElement.scrollWidth, innerWidth) - breite;
    if (zuBreit > 0) r.push(`${zuBreit} Pixel über dem Rand`);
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
  }, page.viewportSize()!.width);
  // axe rechnet das Menü «Alle Apps» (Shadow DOM, über allem) unter die Fussleiste und meldet die untersten Apps als
  // verdeckt. elementFromPoint trifft dort die App, darum zählt target-size nicht, wenn nur Knöpfe der Fussleiste
  // daneben stehen sollen.
  const unterFuss = (n: (typeof violations)[number]["nodes"][number]) => String(n.target[0]).startsWith("div[data-via-menue")
    && [...n.any, ...n.all, ...n.none].flatMap((c) => c.relatedNodes).every((r) => r !== undefined && /^(#fussleiste|\.plus|div\[data-via-menue)/.test(String(r.target[0])));
  const echte = violations.map((v) => ({ ...v, nodes: v.id === "target-size" ? v.nodes.filter((n) => !unterFuss(n)) : v.nodes })).filter((v) => v.nodes.length);
  return [...echte.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), ...masse].map((m) => `${wo}: ${m}`);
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
    await page.evaluate(() => localStorage.setItem("viatempo.einkauf", JSON.stringify({ v: 1, von: "Kochbuch", zeit: "", zeilen: ["Champignons (400 g)", "Salz", "Lasagneblätter (250 g)", "Milch (5 dl)", "Butter (50 g)"] })));
    await page.goto("./#/");
    await page.goto("./#/einkauf");
    alle.push(...await maengel(page, "Zettel aus dem Kochbuch"));
    await page.getByRole("button", { name: "Verwerfen" }).click();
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
    const zeile = page.getByRole("listitem", { name: "Alles Noah" });
    await expect(zeile).toBeVisible({ timeout: 15_000 });
    await zeile.getByRole("button").click();
    await expect(dialog.getByRole("heading", { name: "Am meisten gekostet" })).toBeVisible();
    alle.push(...await maengel(page, "Budget im Einzelnen"));
    await page.keyboard.press("Escape");
    await page.goto("./#/budget/abos");
    alle.push(...await maengel(page, "leere Abos"));
    await page.getByRole("button", { name: "Abo", exact: true }).click();
    await dialog.getByLabel("Name", { exact: true }).fill("Streaming");
    await dialog.getByLabel("Betrag (CHF)").fill("18.90");
    await dialog.getByRole("button", { name: "Gemeinsam Leben" }).click();
    await dialog.getByLabel("Lebensbereich").selectOption({ label: "Freizeit" });
    alle.push(...await maengel(page, "Neues Abo"));
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(page.getByRole("listitem", { name: "Streaming" })).toBeVisible({ timeout: 15_000 });

    for (const seite of SEITEN) {
      await page.goto(`./#/${seite}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".skelett-gruppe")).toHaveCount(0);
      alle.push(...await maengel(page, `#/${seite}`));
      if (seite === "budget/analyse") {
        // Mit eigenen Werten kommen die Vergleichslinie, die Legende und der Knopf zurück dazu
        await page.getByLabel("Geld heute (CHF)", { exact: true }).fill("1200");
        await expect(page.getByText("mit deinen Werten")).toBeVisible();
        alle.push(...await maengel(page, "Wie lange reicht das Geld"));
      }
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
