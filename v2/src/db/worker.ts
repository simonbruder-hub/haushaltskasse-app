import { PGlite } from "@electric-sql/pglite";
import { live } from "@electric-sql/pglite/live";
import { worker } from "@electric-sql/pglite/worker";
import { migrate } from "./migrations";
import { Speicher } from "./speicher";
import type { Db } from "./types";

/**
 * Die Datenbank läuft in einem Worker (die Oberfläche bleibt flüssig). Mehrere Tabs teilen sich eine Instanz.
 *
 * Schnell und trotzdem sicher:
 * - relaxedDurability: Abfragen warten nicht, bis IndexedDB geschrieben ist.
 * - Nachricht «haushalt-sichern»: schreibt alles und meldet sich erst danach, auch wenn es nicht geht (Speicher voll).
 *   Die Oberfläche schickt sie nach jeder Benutzeraktion (sichern() in client.ts): «Gespeichert» erscheint erst, wenn
 *   nichts mehr verloren gehen kann.
 * - wal-segsize: Postgres führt Protokoll über jede Änderung, und jedes Mal wandert die ganze Protokolldatei in den
 *   Speicher. 1 statt 16 MB macht das Schreiben am Handy leicht. Gilt für neu angelegte Datenbanken.
 */
let speicher: Speicher | null = null;

worker({
  async init() {
    const fs = new Speicher("haushalt");
    const db = await PGlite.create({ fs, relaxedDurability: true, extensions: { live }, initDbStartParams: ["--wal-segsize=1"] });
    await migrate(db as unknown as Db);
    speicher = fs;
    return db;
  },
});

addEventListener("message", (e: MessageEvent) => {
  if (e.data?.type !== "haushalt-sichern") return;
  const melden = (fehler?: string) => postMessage({ type: "haushalt-gesichert", id: e.data.id, fehler });
  // In einem zweiten Tab gibt es hier keine Datenbank: geschrieben wird in dem Tab, der sie führt
  if (!speicher) { melden(); return; }
  speicher.syncToFs().then(() => melden(), (f: Error) => { console.error(f); melden(`${f?.name ?? ""} ${f?.message ?? f}`.trim()); });
});
