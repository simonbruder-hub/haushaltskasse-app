import { describe, expect, it } from "vitest";
import { nacheinander, nochmals } from "./speicher";

/** Ein Lauf, den der Test von Hand beendet */
function gesteuert() {
  const offen: { fertig: () => void; gescheitert: (e: Error) => void }[] = [];
  const lauf = () => new Promise<void>((fertig, gescheitert) => { offen.push({ fertig, gescheitert }); });
  return { lauf, offen };
}
const ruhe = () => new Promise((r) => setTimeout(r));

describe("Schreiben in den Browser-Speicher", () => {
  it("läuft nie doppelt: Wer während eines Laufs kommt, teilt sich den nächsten", async () => {
    const { lauf, offen } = gesteuert(), schreiben = nacheinander(lauf), fertig: string[] = [];
    void schreiben().then(() => fertig.push("a"));
    void schreiben().then(() => fertig.push("b"));
    void schreiben().then(() => fertig.push("c"));
    expect(offen.length).toBe(1);
    offen[0].fertig(); await ruhe();
    expect([fertig, offen.length]).toEqual([["a"], 2]);   // b und c warten auf einen Lauf, der nach ihnen begann
    offen[1].fertig(); await ruhe();
    expect(fertig).toEqual(["a", "b", "c"]);
    void schreiben();
    expect(offen.length).toBe(3);
  });

  it("macht nach einem Fehler weiter und meldet ihn nur dem, der darauf wartet", async () => {
    const { lauf, offen } = gesteuert(), schreiben = nacheinander(lauf), a = schreiben(), b = schreiben();
    offen[0].gescheitert(new Error("voll"));
    await expect(a).rejects.toThrow("voll");
    await ruhe(); offen[1].fertig();
    await expect(b).resolves.toBeUndefined();
  });

  it("versucht es nochmals, wenn Postgres gerade eine Datei wegräumt, aber nicht endlos und nicht bei vollem Speicher", async () => {
    const weg = Object.assign(new Error("weg"), { name: "ErrnoError" }), voll = Object.assign(new Error("voll"), { name: "QuotaExceededError" });
    let n = 0;
    await nochmals(async () => { if (++n < 3) throw weg; });
    expect(n).toBe(3);
    n = 0; await expect(nochmals(async () => { n++; throw weg; })).rejects.toBe(weg);
    expect(n).toBe(3);
    n = 0; await expect(nochmals(async () => { n++; throw voll; })).rejects.toBe(voll);
    expect(n).toBe(1);
  });
});
