import { IdbFs } from "@electric-sql/pglite";

/** Nie zwei Läufe gleichzeitig: Wer während eines Laufs kommt, teilt sich den nächsten, und der nimmt alles bis dahin mit. */
export function nacheinander(lauf: () => Promise<void>): () => Promise<void> {
  let jetzt: Promise<void> | null = null, danach: Promise<void> | null = null;
  const los = () => {
    const p: Promise<void> = lauf().finally(() => { if (jetzt === p) jetzt = null; });
    return (jetzt = p);
  };
  return () => {
    if (danach) return danach;
    if (!jetzt) return los();
    return (danach = jetzt.catch(() => undefined).then(() => { danach = null; return los(); }));
  };
}

/** Räumt Postgres während des Schreibens eine Datei weg, bricht die Bibliothek ab (ErrnoError). Dann gleich nochmals. */
export async function nochmals(lauf: () => Promise<void>, versuche = 3): Promise<void> {
  for (let i = 1; ; i++) {
    try { return await lauf(); }
    catch (e) { if (i >= versuche || (e as Error | null)?.name !== "ErrnoError") throw e; }
  }
}

/** Dateien der Datenbank im Browser-Speicher (IndexedDB). Jedes Schreiben legt ganze Dateien ab, darum nie doppelt. */
export class Speicher extends IdbFs {
  #schreiben = nacheinander(() => nochmals(() => super.syncToFs()));
  override syncToFs(): Promise<void> { return this.#schreiben(); }
}
