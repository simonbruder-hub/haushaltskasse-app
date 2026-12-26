import { expect, test, type Page } from "@playwright/test";
import { einrichten, fehlerSammeln } from "./hilfe";

// Was wirklich in den Browser-Speicher geht. Dafür bekommt der Worker der Datenbank ein paar Zeilen vorangestellt: Er meldet
// jedes Schreiben und tut auf Wunsch so, als wäre das Gerät voll. Der Service Worker bleibt aus, sonst sieht der Test den Worker nicht.
test.use({ serviceWorkers: "block" });
const EINBAU = `{
  const kanal = new BroadcastChannel("test-speicher"), transaction = IDBDatabase.prototype.transaction, put = IDBObjectStore.prototype.put;
  let voll = false, offen = 0;
  kanal.onmessage = (e) => { if ("voll" in e.data) voll = e.data.voll; };
  IDBDatabase.prototype.transaction = function (...a) {
    const t = transaction.apply(this, a);
    if (a[1] === "readwrite") { t.bytes = 0; t.gleichzeitig = ++offen; const ende = () => { offen--; kanal.postMessage({ bytes: t.bytes, gleichzeitig: t.gleichzeitig }); }; t.addEventListener("complete", ende); t.addEventListener("abort", ende); }
    return t;
  };
  IDBObjectStore.prototype.put = function (...a) {
    if (voll) throw new DOMException("kein Platz", "QuotaExceededError");
    this.transaction.bytes += a[0]?.contents?.length ?? 0;
    return put.apply(this, a);
  };
}\n`;
async function mitMessung(page: Page) {
  await page.route(/assets\/worker-.*\.js/, async (r) => { const antwort = await r.fetch(); await r.fulfill({ response: antwort, body: EINBAU + await antwort.text() }); });
  await page.addInitScript(() => {
    const w = window as unknown as { schreiben: { bytes: number; gleichzeitig: number }[]; kanal: BroadcastChannel };
    w.schreiben = []; w.kanal = new BroadcastChannel("test-speicher");
    w.kanal.onmessage = (e) => { if ("bytes" in e.data) w.schreiben.push(e.data); };
  });
}
const geschrieben = (page: Page) => page.evaluate(() => (window as unknown as { schreiben: { bytes: number; gleichzeitig: number }[] }).schreiben.splice(0));
const geraetVoll = (page: Page, voll: boolean) => page.evaluate((v) => (window as unknown as { kanal: BroadcastChannel }).kanal.postMessage({ voll: v }), voll);
const eintragen = async (page: Page, name: string) => {
  await page.getByLabel("Was fehlt?").fill(name);
  await page.getByLabel("Was fehlt?").press("Enter");
  await expect(page.getByRole("checkbox", { name })).toBeVisible();
};

test("Ein Häkchen schreibt wenig und nie doppelt", async ({ page }) => {
  const fehler = fehlerSammeln(page);
  await mitMessung(page);
  await einrichten(page);
  await page.goto("./#/einkauf");
  await eintragen(page, "Brot");
  await page.waitForTimeout(1000);
  await geschrieben(page);
  await page.getByRole("checkbox", { name: "Brot" }).check();
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { schreiben: unknown[] }).schreiben.length))).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  const s = await geschrieben(page);
  expect(s.reduce((a, x) => a + x.bytes, 0), JSON.stringify(s)).toBeLessThan(4 * 1024 * 1024);
  expect(Math.max(...s.map((x) => x.gleichzeitig))).toBe(1);
  expect(fehler()).toEqual([]);
});

test("Ist das Gerät voll, sagt die App es; danach holt sie das Speichern nach", async ({ page }) => {
  await mitMessung(page);
  await einrichten(page);
  await page.goto("./#/einkauf");
  await eintragen(page, "Brot");
  await page.waitForTimeout(500);
  await geraetVoll(page, true);
  await eintragen(page, "Milch");
  await expect(page.getByRole("status").filter({ hasText: "Auf dem Gerät ist kein Platz mehr" })).toBeVisible();
  await geraetVoll(page, false);
  await geschrieben(page);
  await eintragen(page, "Käse");
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { schreiben: { bytes: number }[] }).schreiben.some((x) => x.bytes > 0)))).toBe(true);
  await page.waitForTimeout(300);
  await page.reload();
  for (const name of ["Brot", "Milch", "Käse"]) await expect(page.getByRole("checkbox", { name })).toBeVisible({ timeout: 20_000 });
});
