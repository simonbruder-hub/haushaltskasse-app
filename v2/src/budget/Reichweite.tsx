import { useState } from "react";
import { useQuery } from "../db/client";
import { FIX_ANTEIL_SQL, GRUNDLAGE_SQL, type Grundlage } from "../lib/auswertung";
import { ganz, geld, heute, monatName } from "../lib/format";
import { reichweite, stufen, type FixZahlung } from "../lib/planung";
import { Kurve, Regler } from "../ui/Diagramme";
import { Icon } from "../ui/Icon";
import { Skelett } from "../ui/kit";

/** «Wie lange reicht das Geld?»: Kurve über zwei Jahre mit drei Reglern. Die Startwerte kommen aus der App, was man
 *  schiebt, bleibt ein Gedankenspiel und wird nicht gespeichert. */
interface Werte { start: number; einnahmen: number; ausgaben: number }
const JAHRE = 24;

export function Reichweite({ household, personen }: { household: string; personen: string[] }) {
  const grundlage = useQuery<Grundlage>(GRUNDLAGE_SQL, [household, heute(), personen])?.[0];
  const fix = useQuery<FixZahlung>(FIX_ANTEIL_SQL, [household, heute(), personen]);
  if (!grundlage || !fix) return <Skelett zeilen={5} />;
  // Andere Personen oder neue Daten: die Regler beginnen wieder bei den Zahlen der App
  return <Rechner key={personen.join() + JSON.stringify(grundlage)} g={grundlage} fix={fix} />;
}

function Rechner({ g, fix }: { g: Grundlage; fix: FixZahlung[] }) {
  const rund = (x: number) => Math.max(0, Math.round(x));
  const app: Werte = { start: rund(g.konten), einnahmen: rund(g.einnahmen), ausgaben: rund(g.schnitt ?? g.bisher) };
  const [w, setW] = useState(app);
  const geaendert = (Object.keys(app) as (keyof Werte)[]).some((k) => app[k] !== w[k]);
  const rechne = (x: Werte) => reichweite({ heute: heute(), ...x, fix, monate: JAHRE });
  const r = rechne(w), vorher = rechne(app), fixSchnitt = fix.reduce((s, f) => s + f.monatlich, 0);
  const regler = (k: keyof Werte, mindestens: number) => ({ wert: w[k], max: stufen(Math.max(mindestens, app[k] * 2)).at(-1)!, onChange: (x: number) => setW({ ...w, [k]: x }) });
  const punkte = r.punkte.map((p, i) => {
    const [jahr, m] = p.monat.split("-");
    return { name: i ? `Ende ${monatName(p.monat)}` : "Heute", kurz: i === 0 ? "heute" : (i - 1) % 6 === 0 && i > 1 ? `${m}.${jahr.slice(2)}` : undefined, wert: p.stand };
  });
  return (
    <div className="spalten" data-testid="reichweite">
      <div className="grid gap-6">
        <div className="grid gap-1" aria-live="polite">
          <p className="betrag text-t3 umbrechen">{r.leer === null ? "Mehr als zwei Jahre" : r.bis ? `Bis Ende ${monatName(r.bis)}` : "Nicht bis Ende Monat"}</p>
          <p className="text-fein text-ink2">{satz(r, fix)}</p>
        </div>
        <Kurve punkte={punkte} vergleich={geaendert ? vorher.punkte.map((p) => p.stand) : undefined} namen={["mit deinen Werten", "wie bisher"]} label="Stand am Ende eines Monats ablesen" />
        <details className="als-tabelle">
          <summary>Als Tabelle</summary>
          <table className="tafel">
            <thead><tr><th scope="col">Ende</th><th scope="col">Stand</th></tr></thead>
            <tbody>{r.punkte.slice(1).map((p) => <tr key={p.monat}><th scope="row">{monatName(p.monat)}</th><td className={p.stand < 0 ? "text-rot" : ""}>{ganz(p.stand)}</td></tr>)}</tbody>
          </table>
        </details>
      </div>
      <div className="grid gap-6">
        <Regler label="Geld heute (CHF)" {...regler("start", 1000)} hinweis={<>Stand der Konten laut App: {geld(g.konten)}. Stimmt das nicht, trage den Kontostand unter <a href="#/konten" className="underline">Konten</a> ein.</>} />
        <Regler label="Einnahmen pro Monat (CHF)" {...regler("einnahmen", 1000)} hinweis={g.einnahmen ? "Nettolohn aus «Personen»" : <>Noch kein Nettolohn erfasst. <a href="#/personen" className="underline">Lohn eintragen</a></>} />
        <Regler label="Ausgaben pro Monat (CHF)" {...regler("ausgaben", 1000)}
          hinweis={g.monate ? `Ohne Fixkosten, im Schnitt ${g.monate === 1 ? "des letzten Monats" : `der letzten ${g.monate} Monate`}` : g.bisher ? "Ohne Fixkosten, was in diesem Monat bisher zusammenkam" : "Ohne Fixkosten. Es gibt noch keine Belege, schätze hier."} />
        <p className="regler-fest"><span>Fixkosten im Schnitt</span><b className="num">{geld(fixSchnitt)}</b><small>Jede zählt in dem Monat, in dem sie fällig ist. <a href="#/budget/fixkosten" className="underline">Fixkosten ansehen</a></small></p>
        {geaendert && <button type="button" className="btn justify-self-start" onClick={() => setW(app)}><Icon name="zurueck" />Zurück zu den Zahlen der App</button>}
      </div>
    </div>
  );
}

function satz(r: ReturnType<typeof reichweite>, fix: FixZahlung[]) {
  const monatlich = `${geld(Math.abs(r.proMonat))} pro Monat`;
  if (r.leer === null) return r.proMonat >= 0 ? `Im Schnitt bleiben ${monatlich} übrig. Ende ${monatName(r.punkte.at(-1)!.monat)} sind es CHF ${ganz(r.punkte.at(-1)!.stand)}.`
    : `Im Schnitt fehlen ${monatlich}, Ende ${monatName(r.punkte.at(-1)!.monat)} sind noch CHF ${ganz(r.punkte.at(-1)!.stand)} da.`;
  if (r.proMonat >= 0) return `Im Schnitt bleiben zwar ${monatlich} übrig, aber im ${monatName(r.leer)} kommt mehr zusammen, als da ist${fix.some((f) => f.haeufigkeit === "annual") ? ", zum Beispiel wegen einer Jahresrechnung" : ""}.`;
  return `Im ${monatName(r.leer)} geht das Geld aus. Im Schnitt fehlen ${monatlich}.`;
}
