import { useState } from "react";
import { useQuery } from "../db/client";
import { BEREICHE_SQL, type BereichZeile } from "../lib/auswertung";
import { geld, heute, monatName } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { MonatWahl, Rang } from "../ui/Diagramme";
import { Abschnitt, Seg, Skelett } from "../ui/kit";
import { Analyse } from "./Analyse";
import { Reichweite } from "./Reichweite";

/** Auswertung: wohin das Geld geht, die Faustregel 50/30/20 und wie lange das Geld reicht. Die Person gilt für alles, der
 *  Monat für die ersten zwei. */
export function Auswertung() {
  const { household, personen } = useHaushalt();
  const erwachsene = personen.filter((p) => p.role === "adult" && !p.archived_at);
  const [wer, setWer] = useState("alle");
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const gewaehlt = erwachsene.filter((p) => wer === "alle" || p.id === wer).map((p) => p.id);
  return (
    <>
      <div className="werkzeile">
        {erwachsene.length > 1 && <Seg label="Für wen" wert={wer} onChange={setWer} optionen={[["alle", erwachsene.length === 2 ? "Beide" : "Alle"], ...erwachsene.map((p) => [p.id, p.display_name] as [string, string])]} />}
        <MonatWahl wert={monat} onChange={setMonat} />
      </div>
      <Bereiche household={household} monat={monat} personen={gewaehlt} />
      <Abschnitt titel="50/30/20" text={"Die Faustregel: höchstens 50\u00a0% fürs Nötige, höchstens 30\u00a0% für Wünsche, mindestens 20\u00a0% sparen."}><Analyse monat={monat} personen={gewaehlt} /></Abschnitt>
      <Abschnitt titel="Wie lange reicht das Geld?" text="Ab heute, zwei Jahre voraus. Schiebe an den Reglern und schau, was sich ändert."><Reichweite household={household} personen={gewaehlt} /></Abschnitt>
    </>
  );
}

/** Ausgaben nach Lebensbereich: die grössten acht, der Rest zusammen */
function Bereiche({ household, monat, personen }: { household: string; monat: string; personen: string[] }) {
  const alle = useQuery<BereichZeile>(BEREICHE_SQL, [household, `${monat}-01`, personen])?.filter((b) => b.betrag > 0);
  if (!alle) return <Skelett zeilen={4} />;
  const summe = alle.reduce((s, b) => s + b.betrag, 0), vergleich = alle.some((b) => b.schnitt !== null);
  const rest = alle.slice(8), zeilen = rest.length > 1 ? [...alle.slice(0, 8), { name: `Übrige ${rest.length} Bereiche`, betrag: rest.reduce((s, b) => s + b.betrag, 0), schnitt: null }] : alle;
  const max = Math.max(1, ...zeilen.map((b) => Math.max(b.betrag, b.schnitt ?? 0)));
  return (
    <Abschnitt titel="Wohin das Geld geht" text={vergleich && alle.length ? "Der Strich zeigt den Schnitt der drei Monate davor." : undefined} aktion={summe > 0 ? <span className="betrag text-t4">CHF {geld(summe)}</span> : undefined}>
      {alle.length ? (
        <ul className="rangliste" aria-label="Ausgaben nach Bereich">
          {zeilen.map((b) => <li key={b.name}><Rang name={b.name} wert={b.betrag} text={<><b>{geld(b.betrag)}</b> <span className="text-muted">{Math.round((b.betrag / summe) * 100)} %</span></>} max={max} vergleich={b.schnitt || null} />
            {b.schnitt !== null && <span className="unsichtbar">im Schnitt {geld(b.schnitt)}</span>}</li>)}
        </ul>
      ) : <p className="hinweis">Im {monatName(monat)} ist noch nichts erfasst.</p>}
    </Abschnitt>
  );
}
