import type { Anteile } from "../lib/aufteilung";
import { geld } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { Avatar, farbe } from "./kit";

/** Schon vor dem Speichern: wer welchen Teil trägt und wer danach wem etwas schuldet */
export function WerTraegt({ anteile, gutschrift }: { anteile: Anteile; gutschrift: boolean }) {
  const erwachsene = useHaushalt().personen.filter((p) => p.role === "adult");
  const wirkung = erwachsene.map((p) => ({ name: p.display_name, w: (anteile[p.id]?.bezahlt ?? 0) - (anteile[p.id]?.anteil ?? 0) }));
  const plus = wirkung.find((x) => x.w > 0.005), minus = wirkung.find((x) => x.w < -0.005);
  return (
    <div className="grid gap-4">
      <ul className="list">
        {erwachsene.map((p) => (
          <li key={p.id} className="row eng">
            <Avatar name={p.display_name} color={farbe(p)} />
            <span className="zt"><span><b>{p.display_name}</b> {gutschrift ? "bekommt" : "trägt"}</span></span>
            <b className="num">{geld(Math.abs(anteile[p.id]?.anteil ?? 0))}</b>
          </li>
        ))}
      </ul>
      <p className="text-fein">
        {plus && minus
          ? <>Aus {gutschrift ? "dieser Gutschrift" : "diesem Beleg"} schuldet <b>{minus.name}</b> {plus.name} <b className="num">CHF {geld(plus.w)}</b>.</>
          : "Kein Ausgleich nötig."}
      </p>
    </div>
  );
}
