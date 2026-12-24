import { go } from "../lib/router";
import { Abos } from "../budget/Abos";
import { Auswertung } from "../budget/Auswertung";
import { Budgets } from "../budget/Budgets";
import { Dauerauftraege } from "../budget/Dauerauftraege";
import { Fixkosten } from "../budget/Fixkosten";
import { Sparziele } from "../budget/Sparziele";
import { Seg, Seite } from "../ui/kit";

/** Budget und Planung (M5): Budgets · Fixkosten und Verträge · Abos · Sparziele · Daueraufträge · Auswertung */
const REITER = [["", "Budgets"], ["fixkosten", "Fixkosten"], ["abos", "Abos"], ["sparziele", "Sparziele"], ["dauerauftraege", "Daueraufträge"], ["analyse", "Auswertung"]] as const;
type Reiter = (typeof REITER)[number][0];

export function Budget({ reiter = "" }: { reiter?: string }) {
  const aktuell: Reiter = REITER.some(([k]) => k === reiter) ? (reiter as Reiter) : "";
  return (
    <Seite titel="Budget und Planung" zurueck="mehr" reiter>
      <div className="justify-self-start max-w-full"><Seg label="Bereich" wert={aktuell} onChange={(k) => go(k ? `budget/${k}` : "budget")} optionen={REITER.map(([k, t]) => [k, t] as [Reiter, string])} /></div>
      {aktuell === "" && <Budgets />}
      {aktuell === "fixkosten" && <Fixkosten />}
      {aktuell === "abos" && <Abos />}
      {aktuell === "sparziele" && <Sparziele />}
      {aktuell === "dauerauftraege" && <Dauerauftraege />}
      {aktuell === "analyse" && <Auswertung />}
    </Seite>
  );
}
