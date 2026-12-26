import { expect, test, type Page } from "@playwright/test";
import { einrichten, fehlerSammeln, loeschen } from "./hilfe";

test.describe.configure({ mode: "parallel" });
const zeilen = (page: Page, liste: string) => page.getByRole("list", { name: liste, exact: true }).getByRole("listitem");
const haken = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });
async function eintippen(page: Page, ...namen: string[]) {
  const feld = page.getByLabel("Was fehlt?");
  for (const name of namen) { await feld.fill(name); await feld.press("Enter"); await expect(haken(page, name)).toBeVisible(); }
}

test("Einkaufsliste: eintippen, einfügen, abhaken, ändern, aufräumen, auch ohne Netz", async ({ page, context }) => {
  const fehler = fehlerSammeln(page), feld = page.getByLabel("Was fehlt?"), meldung = page.getByRole("status");
  await einrichten(page);
  await page.getByRole("link", { name: "Einkauf", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nichts auf der Liste" })).toBeVisible();

  // Eintippen: das Neuste steht oben, das Feld ist gleich bereit für das Nächste; nichts steht doppelt darauf
  await eintippen(page, "Milch", "Brot");
  await expect(feld).toHaveValue("");
  await expect(feld).toBeFocused();
  await feld.fill("milch");
  await page.getByRole("button", { name: "Auf die Liste", exact: true }).click();
  await expect(meldung).toHaveText("«milch» steht schon auf der Liste");
  await expect(zeilen(page, "Offen")).toHaveText(["Brot", "Milch"]);

  // Ein Einkaufszettel aus dem Kochbuch wird als Ganzes eingefügt
  await feld.evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "Einkaufszettel\nFür: Lasagne (2 Personen)\n\n- Champignons (400 g)\n- Salz");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(meldung).toHaveText("2 neue Einträge auf der Liste");
  await expect(zeilen(page, "Offen")).toHaveText(["Champignons (400 g)", "Salz", "Brot", "Milch"]);

  // Abhaken gilt sofort, die Zeile bleibt aber noch kurz an ihrem Platz und wandert dann in den Wagen
  await haken(page, "Brot").check();
  await expect(zeilen(page, "Offen")).toHaveCount(4);
  await expect(zeilen(page, "Im Wagen")).toHaveText(["Brot"]);
  await expect(zeilen(page, "Offen")).toHaveText(["Champignons (400 g)", "Salz", "Milch"]);
  await haken(page, "Salz").check();
  await expect(zeilen(page, "Im Wagen")).toHaveText(["Salz", "Brot"]);   // das Letzte zuoberst
  await haken(page, "Brot").uncheck();                                   // doch nicht: zurück an die alte Stelle
  await expect(zeilen(page, "Offen")).toHaveText(["Champignons (400 g)", "Brot", "Milch"]);

  // Ändern und von der Liste nehmen
  await page.getByRole("button", { name: "Brot ändern" }).click();
  await page.getByLabel("Eintrag", { exact: true }).fill("Ruchbrot");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(zeilen(page, "Offen")).toHaveText(["Champignons (400 g)", "Ruchbrot", "Milch"]);
  await page.getByRole("button", { name: "Champignons (400 g) ändern" }).click();
  await loeschen(page, "Von der Liste nehmen");
  await expect(zeilen(page, "Offen")).toHaveText(["Ruchbrot", "Milch"]);

  // Alles im Wagen: der nächste Schritt ist der Beleg
  await haken(page, "Ruchbrot").check();
  await haken(page, "Milch").check();
  await expect(page.getByRole("heading", { name: "Alles im Wagen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Beleg scannen" })).toHaveAttribute("href", "#/scan");
  await haken(page, "Milch").uncheck();
  await expect(zeilen(page, "Offen")).toHaveText(["Milch"]);
  await loeschen(page, "Erledigte entfernen");
  await expect(meldung).toHaveText("Erledigte entfernt", { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Im Wagen" })).toHaveCount(0);

  // Im Laden ohne Netz: die Seite startet, neue Einträge bleiben
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(zeilen(page, "Offen")).toHaveText(["Milch"], { timeout: 30_000 });
  await context.setOffline(true);
  await eintippen(page, "Eier");
  await page.waitForTimeout(500);
  await page.reload();
  await expect(zeilen(page, "Offen")).toHaveText(["Eier", "Milch"], { timeout: 30_000 });
  await context.setOffline(false);

  await page.getByRole("link", { name: "Übersicht", exact: true }).click();
  await page.getByRole("link", { name: "2 offen Eier, Milch" }).click();
  await expect(page.getByRole("heading", { name: "Einkaufsliste" })).toBeVisible();
  expect(fehler()).toEqual([]);
});

test("Am Laptop: Wagen in der rechten Spalte, der Fokus bleibt beim Abhaken in der Liste, der Kopf hat Platz", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "de-CH" })).newPage();
  await einrichten(page);
  // Neben den Reitern bleibt überall etwas Luft, Schriften laufen nicht auf jedem System gleich breit
  for (const width of [900, 1119, 1120, 1199, 1200, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect((await page.locator(".kopf-luft").boundingBox())!.width, `Luft im Kopf bei ${width} Pixel`).toBeGreaterThan(4);
  }
  await page.getByRole("link", { name: "Einkauf", exact: true }).click();
  await eintippen(page, "Milch", "Brot", "Eier");
  await haken(page, "Brot").focus();
  await page.keyboard.press("Space");
  await expect(zeilen(page, "Im Wagen")).toHaveText(["Brot"]);
  await expect(haken(page, "Milch")).toBeFocused();
  const [links, rechts] = [await zeilen(page, "Offen").first().boundingBox(), await zeilen(page, "Im Wagen").first().boundingBox()];
  expect(rechts!.x).toBeGreaterThan(links!.x + links!.width);
  await page.context().close();
});

test("Teilen: die offenen Einträge als Text", async ({ page }) => {
  await page.addInitScript(() => { navigator.share = async (d) => { (window as { geteilt?: string }).geteilt = d?.text; }; });
  await einrichten(page);
  await page.goto("./#/einkauf");
  await eintippen(page, "Milch", "Brot");
  await page.getByRole("button", { name: "Als Text teilen" }).click();
  expect(await page.evaluate(() => (window as { geteilt?: string }).geteilt)).toBe("- Brot\n- Milch");
});

test("Zettel aus dem Kochbuch: übernehmen oder verwerfen", async ({ page }) => {
  const fehler = fehlerSammeln(page), karte = page.getByRole("region", { name: "Zettel aus einer anderen App" });
  // So legt ihn das Kochbuch ab, bevor es die Liste öffnet
  const ablegen = (zettel: string[]) => page.evaluate((zeilen) => localStorage.setItem("viatempo.einkauf", JSON.stringify({ v: 1, von: "Kochbuch", zeit: new Date().toISOString(), zeilen })), zettel);
  await einrichten(page);
  await ablegen(["Champignons (400 g)", "Salz", "Lasagneblätter (250 g)", "Milch (5 dl)", "Butter (50 g)"]);
  await page.goto("./#/einkauf");
  await expect(karte.getByRole("heading", { name: "Aus dem Kochbuch" })).toBeVisible();
  await expect(karte).toContainText("Champignons (400 g), Salz, Lasagneblätter (250 g), Milch (5 dl) und 1 mehr");
  await karte.getByRole("button", { name: "5 Einträge übernehmen" }).click();
  await expect(page.getByRole("status")).toHaveText("5 neue Einträge auf der Liste");
  const alle = ["Champignons (400 g)", "Salz", "Lasagneblätter (250 g)", "Milch (5 dl)", "Butter (50 g)"];
  await expect(zeilen(page, "Offen")).toHaveText(alle);
  await expect(karte).toHaveCount(0);

  await ablegen(["Zimt"]);
  await page.reload();
  await expect(karte.getByRole("button", { name: "1 Eintrag übernehmen" })).toBeVisible({ timeout: 30_000 });
  await karte.getByRole("button", { name: "Verwerfen" }).click();
  await expect(karte).toHaveCount(0);
  await expect(zeilen(page, "Offen")).toHaveText(alle);
  expect(await page.evaluate(() => localStorage.getItem("viatempo.einkauf"))).toBeNull();
  expect(fehler()).toEqual([]);
});
