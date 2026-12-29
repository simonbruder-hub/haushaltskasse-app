import { expect, test, type Page } from "@playwright/test";
import { einrichten, fehlerSammeln, loeschen, mehr, vorTagen } from "./hilfe";

test.describe.configure({ mode: "parallel" });
const zeilen = (page: Page, liste: string) => page.getByRole("list", { name: liste, exact: true }).getByRole("listitem");
/** Der Name des Häuschens ist der Text, bei einem Datum gefolgt von «heute», «morgen» oder «fällig seit …» */
const haken = (page: Page, titel: string) => page.getByRole("checkbox", { name: new RegExp(`^${titel}( |$)`) });
async function eintippen(page: Page, titel: string, bis?: string) {
  if (bis) await page.getByLabel("Bis wann (freiwillig)").fill(bis);
  const feld = page.getByLabel("Was steht an?");
  await feld.fill(titel);
  await feld.press("Enter");
  await expect(haken(page, titel)).toBeVisible();
}

test("To-do: eintippen mit und ohne Datum, Fälliges oben, abhaken, ändern, aufräumen, Karte auf der Übersicht", async ({ page }) => {
  const fehler = fehlerSammeln(page);
  await einrichten(page);
  await mehr(page, /^To-do/);
  await expect(page).toHaveURL(/#\/todo$/);
  await expect(page.getByRole("heading", { name: "Nichts zu tun" })).toBeVisible();

  await eintippen(page, "Velo flicken");
  await expect(page.getByLabel("Was steht an?")).toBeFocused();
  await eintippen(page, "Altpapier bündeln", vorTagen(1));
  await eintippen(page, "Rechnung zahlen", vorTagen(0));
  await expect(page.getByLabel("Bis wann (freiwillig)")).toHaveValue("");
  await expect(zeilen(page, "Offen")).toHaveText([/^Altpapier bündeln\s*fällig seit/, /^Rechnung zahlen\s*heute$/, "Velo flicken"]);

  // Nichts doppelt
  await page.getByLabel("Was steht an?").fill("velo flicken");
  await page.getByRole("button", { name: "Auf die Liste", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("«velo flicken» steht schon auf der Liste");
  await expect(zeilen(page, "Offen")).toHaveCount(3);

  // Abhaken: die Zeile wandert nach kurzer Ruhe zu «Erledigt»
  await haken(page, "Rechnung zahlen").check();
  await expect(zeilen(page, "Erledigt")).toHaveText(["Rechnung zahlen"]);
  await expect(zeilen(page, "Offen")).toHaveCount(2);

  // Ändern: Text und Datum
  await page.getByRole("button", { name: "Velo flicken ändern" }).click();
  await page.getByLabel("Aufgabe", { exact: true }).fill("Velo zum Service");
  await page.getByRole("dialog").getByLabel(/^Bis wann/).fill(vorTagen(-1));
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(zeilen(page, "Offen")).toHaveText([/^Altpapier bündeln/, /^Velo zum Service\s*morgen$/]);

  // Aufräumen bleibt nach dem Neuladen
  await loeschen(page, "Erledigte entfernen");
  await expect(page.getByRole("status")).toHaveText("Erledigte entfernt");
  await page.reload();
  await expect(zeilen(page, "Offen")).toHaveCount(2);
  await expect(page.getByRole("list", { name: "Erledigt", exact: true })).toHaveCount(0);

  // Übersicht: Karte mit Zahl und Fälligem, führt zur Liste
  await page.getByRole("link", { name: "Übersicht", exact: true }).click();
  const karte = page.getByRole("link", { name: /2 offen, 1 fällig/ });
  await expect(karte).toContainText("Altpapier bündeln, Velo zum Service");
  await karte.click();
  await expect(page.getByRole("heading", { name: "To-do", exact: true })).toBeVisible();
  expect(fehler()).toEqual([]);
});

test("To-do an der Wand: feste Adresse, Knopf zurück zur Wand, passt auf 800 x 480", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 800, height: 480 }, isMobile: false, hasTouch: true, locale: "de-CH", timezoneId: "Europe/Zurich" });
  const page = await context.newPage();
  const fehler = fehlerSammeln(page);
  await einrichten(page);
  await page.goto("./#/todo/wand");
  await expect(page.getByRole("heading", { name: "To-do", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Zurück zur Wand" })).toHaveAttribute("href", "https://simonbruder-hub.github.io/apps/garderobe/app/#/wand");
  await eintippen(page, "Pflanzen giessen");
  await haken(page, "Pflanzen giessen").check();
  await expect(zeilen(page, "Erledigt")).toHaveText(["Pflanzen giessen"]);
  // Ziele gross genug für den Finger, nichts ragt über den Rand
  for (const ziel of [page.getByRole("link", { name: "Zurück zur Wand" }), page.getByRole("button", { name: "Auf die Liste", exact: true }), page.getByLabel("Bis wann (freiwillig)")]) {
    expect((await ziel.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
  // Ohne «wand» kein Knopf
  await page.goto("./#/todo");
  await expect(page.getByRole("heading", { name: "To-do", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Zurück zur Wand" })).toHaveCount(0);
  expect(fehler()).toEqual([]);
  await context.close();
});
