import { expect, test, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { jwt, starten, stoppen, URL_SUPABASE, verfuegbar } from "../db/tests/supabase-nachbau";
import { einrichten } from "./hilfe";

// Zwei Geräte (getrennte Browser-Profile) gleichen über den Supabase-Nachbau ab: echter PostgreSQL + PostgREST.
// Anmeldung per E-Mail-Code ersetzt hier eine vorbereitete Sitzung (GoTrue gibt es im Nachbau nicht).
test.skip(!verfuegbar(), "PostgreSQL oder PostgREST fehlt");
test.beforeAll(async () => { await starten(fileURLToPath(new URL("../supabase/migrations", import.meta.url))); });
test.afterAll(() => stoppen());

async function geraet(browser: Browser, email: string) {
  const uid = randomUUID();
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  const token = jwt(uid);
  await context.addInitScript(([url, key, token, uid, email]) => {
    localStorage.setItem("haushalt-debug", "1");
    if (localStorage.getItem("haushalt-supabase")) return;
    localStorage.setItem("haushalt-supabase", JSON.stringify({ url, key }));
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem("sb-localhost-auth-token", JSON.stringify({
      access_token: token, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "nachbau",
      user: { id: uid, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
    }));
  }, [URL_SUPABASE, jwt(null, "anon"), token, uid, email]);
  const page = await context.newPage();
  const fehler: string[] = [];
  page.on("pageerror", (e) => fehler.push(e.message));
  page.on("console", (m) => { if (m.type() !== "log" || m.text().startsWith("Abgleich")) console.log(email.slice(0, 6), m.type(), m.text().slice(0, 300)); });
  return { page, fehler };
}
const abgleichen = async (page: Page) => {
  await page.goto("./#/einstellungen");
  await page.getByRole("button", { name: "Jetzt abgleichen" }).click();
  await expect(page.getByText(/Abgeglichen/).first()).toBeVisible({ timeout: 15_000 });
};

test("Zwei Geräte: einrichten, einladen, beitreten, Änderungen hin und her", async ({ browser }) => {
  test.setTimeout(180_000);
  const noah = await geraet(browser, "noah@example.ch");
  await einrichten(noah.page);
  // Der Abgleich startet von selbst, sobald es Änderungen gibt
  await expect(noah.page.getByTitle("Abgleich")).toContainText("Abgeglichen", { timeout: 20_000 });

  await noah.page.goto("./#/einstellungen");
  await expect(noah.page.getByText("noah@example.ch")).toBeVisible();
  await noah.page.getByRole("button", { name: "Partner einladen" }).click();
  const code = (await noah.page.locator(".num.select-all").textContent())!.trim();
  expect(code).toMatch(/^[A-Z0-9]{8}$/);
  await noah.page.getByRole("button", { name: "Schliessen" }).click();

  const lea = await geraet(browser, "lea@example.ch");
  await lea.page.goto("./");
  await lea.page.getByText("Einem Haushalt beitreten").click({ timeout: 30_000 });
  await expect(lea.page.getByRole("heading", { name: "Einladungscode eingeben" })).toBeVisible();
  await lea.page.getByLabel("Einladungscode").fill(code);
  await lea.page.getByRole("button", { name: "Beitreten" }).click();
  await expect(lea.page.getByText("Wer benutzt dieses Gerät?")).toBeVisible({ timeout: 30_000 });
  await lea.page.getByRole("button", { name: "Lea" }).click();
  await expect(lea.page.getByRole("heading", { name: "Hallo Lea" })).toBeVisible();

  // Lea hängt «Velo» in den gemeinsamen Topf, Noah sieht es nach dem Abgleich
  await lea.page.goto("./#/kategorien");
  await lea.page.getByRole("button", { name: /^Velo/ }).click();
  await lea.page.getByRole("dialog").getByRole("button", { name: /Gemeinsam Leben/ }).click();
  await lea.page.getByRole("button", { name: "Speichern" }).click();
  await expect(lea.page.getByRole("button", { name: /^Velo/ })).toContainText("Gemeinsam Leben");
  await abgleichen(lea.page);
  await abgleichen(noah.page);
  await noah.page.goto("./#/kategorien");
  await expect(noah.page.getByRole("button", { name: /^Velo/ })).toContainText("Gemeinsam Leben", { timeout: 10_000 });

  // Noah erfasst ein Kind mit Topf → erscheint bei Lea
  await noah.page.goto("./#/personen");
  await noah.page.getByRole("button", { name: "Kind", exact: true }).click();
  await noah.page.getByLabel("Name").fill("Mia");
  await noah.page.getByRole("dialog").getByRole("button", { name: "Kind erfassen" }).click();
  await expect(noah.page.getByText("Topf «Mia»")).toBeVisible();
  await abgleichen(noah.page);
  await abgleichen(lea.page);
  await lea.page.goto("./#/konten");
  await expect(lea.page.getByRole("link", { name: /Mia/ })).toBeVisible({ timeout: 10_000 });

  // M2: Noah erfasst einen Einkauf, den er bezahlt hat → Lea sieht den Beleg und denselben Saldo
  await noah.page.goto("./#/erfassen");
  await noah.page.getByLabel("Betrag", { exact: true }).fill("86.40");
  await noah.page.getByRole("group", { name: "Wo", exact: true }).getByRole("button", { name: "Migros" }).click();
  await noah.page.getByRole("group", { name: "Was", exact: true }).getByRole("button", { name: "Lebensmittel" }).click();
  await noah.page.getByRole("button", { name: /^Speichern/ }).click();
  await expect(noah.page.getByRole("heading", { name: "Belege", exact: true })).toBeVisible();
  await abgleichen(noah.page);
  await abgleichen(lea.page);
  await lea.page.goto("./#/ausgleich");
  await expect(lea.page.getByTestId("saldo-text")).toHaveText("Lea schuldet Noah", { timeout: 10_000 });
  await expect(lea.page.getByTestId("saldo-betrag")).toHaveText("CHF 43.20");

  // Lea bucht den Ausgleich → Noah sieht «quitt»
  await lea.page.getByRole("button", { name: "Ausgleich erfassen" }).click();
  await lea.page.getByRole("button", { name: "Ausgleich buchen" }).click();
  await expect(lea.page.getByTestId("saldo-text")).toHaveText("Ihr seid quitt");
  await abgleichen(lea.page);
  await abgleichen(noah.page);
  await noah.page.goto("./#/ausgleich");
  await expect(noah.page.getByTestId("saldo-text")).toHaveText("Ihr seid quitt", { timeout: 10_000 });

  // Lea korrigiert den Betrag → Noah sieht den neuen Saldo (Anteile rechnet jedes Gerät nach dem Abgleich selbst)
  await lea.page.goto("./#/belege");
  await lea.page.getByRole("link", { name: /Migros/ }).click();
  await lea.page.getByRole("link", { name: "Bearbeiten" }).click();
  await expect(lea.page.getByLabel("Betrag", { exact: true })).toHaveValue("86.40");
  await lea.page.getByLabel("Betrag", { exact: true }).fill("90");
  await lea.page.getByRole("button", { name: /^Änderung speichern/ }).click();
  await expect(lea.page.getByRole("link", { name: "Bearbeiten" })).toBeVisible();
  await abgleichen(lea.page);
  await abgleichen(noah.page);
  await noah.page.goto("./#/ausgleich");
  await expect(noah.page.getByTestId("saldo-text")).toHaveText("Lea schuldet Noah", { timeout: 10_000 });
  await expect(noah.page.getByTestId("saldo-betrag")).toHaveText("CHF 1.80");
  await noah.page.goto("./#/belege");
  await expect(noah.page.getByRole("link", { name: /Migros/ })).toContainText("90.00");

  // Einkaufsliste: beide haben sie offen; was der eine einträgt oder abhakt, erscheint beim anderen von selbst
  for (const { page } of [noah, lea]) await page.goto("./#/einkauf");
  await expect(lea.page.getByText("Gemeinsam mit Noah")).toBeVisible();
  await noah.page.getByLabel("Was fehlt?").fill("Milch");
  await noah.page.getByLabel("Was fehlt?").press("Enter");
  await lea.page.getByRole("checkbox", { name: "Milch" }).check({ timeout: 40_000 });
  await expect(noah.page.getByRole("list", { name: "Im Wagen" }).getByRole("checkbox", { name: "Milch" })).toBeChecked({ timeout: 40_000 });

  expect([...noah.fehler, ...lea.fehler].filter((f) => !/ErrnoError/.test(f))).toEqual([]);
});
