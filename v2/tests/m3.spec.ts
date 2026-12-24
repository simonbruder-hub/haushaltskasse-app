import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { belegBild, claudeNachstellen, einrichten, fehlerSammeln, schluesselEintragen, texterkennung } from "./hilfe";

// Beleg-Scanner: die Claude-API ist nachgestellt, die Erkennung auf dem Gerät läuft echt (Tesseract)
const beispiel = JSON.parse(readFileSync(new URL("../docs/scanner/beispiele/migros_beispiel_A.json", import.meta.url), "utf8"));
const ZUORDNUNG = [["Vollmilch", "Lebensmittel"], ["Bohnen", "Lebensmittel"], ["Bananen", "Lebensmittel"], ["Shampoo", "Drogerie"], ["Gesichtscreme", "Kosmetik und Coiffeur"]];
const extraktion = { ...beispiel, line_items: beispiel.line_items.map((z: object, i: number) => ({ ...z, product_name: ZUORDNUNG[i][0], category: ZUORDNUNG[i][1] })) };

test("Beleg mit KI scannen, prüfen, Topf ändern, lernen", async ({ page }) => {
  const fehler = fehlerSammeln(page);
  const anfragen = await claudeNachstellen(page, [extraktion], { input_tokens: 5200, output_tokens: 1800 });
  await einrichten(page);
  await schluesselEintragen(page);

  // Foto wählen, prüfen
  const bild = await belegBild(page, ["MIGROS", "M-CL VOLLMI UHT 1L   3.30", "TOTAL  37.18"]);
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "beleg.png", mimeType: "image/png", buffer: bild });
  await expect(page.getByRole("heading", { name: "Migros" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Beleg prüfen · mit KI gelesen")).toBeVisible();
  await expect(page.getByTestId("summe")).toContainText("5 Positionen · Summe stimmt");
  const liste = page.getByRole("list", { name: "Positionen" });
  await expect(liste.getByRole("listitem")).toHaveCount(5);
  await expect(liste.getByRole("listitem", { name: "Bananen" })).toContainText("0.734 kg à 2.90");
  await expect(liste.getByRole("listitem", { name: "Bohnen" })).toContainText("− 3.90");
  await expect(liste.getByRole("listitem", { name: "Shampoo" })).toContainText("Drogerie");
  await expect(page.getByText("Cumulus-Bon · zählt für beide nach Anteil")).toBeVisible();

  // Die Gesichtscreme gehört Lea
  await page.getByRole("button", { name: "Gesichtscreme bearbeiten" }).click();
  await page.getByRole("dialog").getByRole("group", { name: "Für wen" }).getByRole("button", { name: "Lea", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fertig" }).click();
  await expect(liste.getByRole("listitem", { name: "Gesichtscreme" })).toContainText("Lea");
  await page.getByRole("button", { name: /^Bestätigen/ }).click();
  await expect(page.getByRole("heading", { name: "5 Positionen" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Belegfoto/ })).toBeVisible();
  await expect(page.getByText(/Gescannt am/)).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Beleg gespeichert");
  // Kosten: 5200 Tokens × 4 $ + 1800 × 20 $ pro Million = 0.0568 $ ≈ CHF 0.05
  await expect(page.getByTestId("scan-info")).toHaveText("Gelesen mit Claude Opus 5.5, 5’200 Tokens rein, 1’800 raus, ca. CHF 0.05.");

  // Anfrage an Claude: Modell, Schema, Cache, Fallback, Bild
  const a = anfragen[0];
  expect(a.headers["x-api-key"]).toBe("sk-ant-api03-test0000000000000000000000");
  expect(a.headers["anthropic-beta"]).toContain("server-side-fallback-2026-07-01");
  expect(a.body).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", output_config: { effort: "medium", format: { type: "json_schema" } } });
  expect((a.body.system as { cache_control: unknown }[])[0].cache_control).toEqual({ type: "ephemeral" });
  const inhalt = (a.body.messages as { content: { type: string; source?: { media_type: string } }[] }[])[0].content;
  expect(inhalt[0]).toMatchObject({ type: "image", source: { media_type: "image/jpeg" } });
  expect(JSON.stringify(a.body.output_config)).toContain("Kosmetik und Coiffeur");

  // Zweiter Scan desselben Fotos: Hinweis und gelernte Vorschläge
  await page.getByRole("link", { name: "Erfassen", exact: true }).click();
  await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "beleg.png", mimeType: "image/png", buffer: bild });
  await expect(page.getByText(/Dieses Foto wurde schon erfasst/)).toBeVisible({ timeout: 20_000 });
  await expect(liste.getByRole("listitem", { name: "Gesichtscreme" })).toContainText("Vorschlag");
  await expect(liste.getByRole("listitem", { name: "Gesichtscreme" })).toContainText("Kosmetik und Coiffeur");
  // Die KI bekommt die bekannten Produkte mit, damit sie keine Doppelten anlegt
  const text2 = JSON.stringify((anfragen[1].body.messages as { content: unknown[] }[])[0].content.at(-1));
  expect(text2).toMatch(/Bekannte Produkte: .*Vollmilch/);
  expect(text2).toContain("Gesichtscreme");

  // Einstellungen: Kosten dieses Monats
  await page.goto("./#/einstellungen");
  await expect(page.getByTestId("ki-kosten")).toContainText("1 Beleg");
  await expect(page.getByTestId("ki-kosten")).toContainText("ca. CHF 0.05");

  // Ausgleich: Lea trägt die Hälfte der Lebensmittel und die Creme
  await page.getByRole("link", { name: "Ausgleich", exact: true }).click();
  await expect(page.getByTestId("saldo-text")).toHaveText("Lea schuldet Noah");
  expect(fehler()).toEqual([]);
});

// Die Texterkennung wird hier über page.route aus dem Repository geliefert; das geht nur ohne Service Worker
test.describe(() => {
  test.use({ serviceWorkers: "block" });
  test("Ohne KI liest das Gerät selbst (Tesseract)", async ({ page }) => {
    test.setTimeout(150_000);
    await texterkennung(page);
    await einrichten(page);
    const bild = await belegBild(page, ["MIGROS", "", "VOLLMILCH UHT 1L        1.65", "BANANEN                 2.13", "ZWEIFEL CHIPS NATURE    4.95", "", "TOTAL CHF               8.73", "", "14.10.2026"]);
    await page.getByRole("link", { name: "Erfassen", exact: true }).click();
    await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "kassenzettel.png", mimeType: "image/png", buffer: bild });
    await expect(page.getByRole("heading", { name: "Migros" })).toBeVisible({ timeout: 120_000 });
    await expect(page.getByText("Beleg prüfen · auf dem Gerät gelesen")).toBeVisible();
    await expect(page.getByTestId("summe")).toContainText("Summe stimmt");
    const liste = page.getByRole("list", { name: "Positionen" });
    await expect(liste.getByRole("listitem")).toHaveCount(3);
    // Supermarkt ohne KI: Kategorie «Lebensmittel» vorbelegt, also der gemeinsame Topf
    await expect(liste.getByRole("listitem").first()).toContainText("Lebensmittel");
    await expect(liste.getByRole("listitem").first()).toContainText("Gemeinsam Leben");
    await page.getByRole("button", { name: /^Bestätigen/ }).click();
    await expect(page.getByRole("heading", { name: "3 Positionen" })).toBeVisible();

    // PDF ohne KI: klare Meldung und der Weg von Hand
    await page.getByRole("link", { name: "Erfassen", exact: true }).click();
    await page.getByLabel("Beleg aus Datei").setInputFiles({ name: "e-beleg.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
    await expect(page.getByText(/PDF-Belege liest nur die KI-Erkennung/)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("link", { name: "Von Hand erfassen" })).toBeVisible();
  });
});
