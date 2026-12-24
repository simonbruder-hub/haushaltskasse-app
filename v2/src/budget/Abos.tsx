import { useState } from "react";
import { HAEUFIGKEIT_TEXT } from "../lib/budget";
import { datum, geld, kurzDatum } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { Rang } from "../ui/Diagramme";
import { Abschnitt, Avatar, farbe, Leer, Sheet, Skelett } from "../ui/kit";
import { Neu } from "./bausteine";
import { FixFormular, FRIST, useFixkosten, type Fix, type Vertrag } from "./Fixkosten";

/** Abos: Fixkosten mit «Ist ein Abo». Hier zählt, was sie im Jahr kosten und bis wann man kündigen kann. */
export function Abos() {
  const { konten, personen } = useHaushalt();
  const { kosten, vertraege } = useFixkosten();
  const [offen, setOffen] = useState<Fix | "neu" | null>(null);
  const abos = kosten?.filter((f) => f.is_subscription).sort((a, b) => Number(b.is_active) - Number(a.is_active) || Number(b.jaehrlich) - Number(a.jaehrlich));
  const laufend = abos?.filter((a) => a.is_active) ?? [];
  const summe = (feld: "monatlich" | "jaehrlich", person?: string) => laufend.reduce((s, a) =>
    s + Number(a[feld]) * (person ? konten.find((k) => k.id === a.cost_account_id)?.owners.find((o) => o.person_id === person)?.share ?? 0 : 1), 0);
  const max = Math.max(1, ...laufend.map((a) => Number(a.jaehrlich)));
  const neu = <Neu text="Abo" onClick={() => setOffen("neu")} />;
  return (
    <>
      {!abos || !vertraege ? <Skelett zeilen={5} />
        : !abos.length ? (
          <Leer icon="wiederkehrend" titel="Noch keine Abos" text="Streaming, Zeitung, Fitness: Die App zeigt, was alle zusammen im Jahr kosten und bis wann du kündigen kannst.">
            {neu}
            {!!kosten?.length && <p className="hinweis">Steht es schon unter «Fixkosten»? Öffne es dort und schalte «Ist ein Abo» ein.</p>}
          </Leer>
        ) : (
          <div className="spalten">
            <Abschnitt titel="Abos" text="Das Teuerste zuerst, gerechnet auf ein Jahr." aktion={neu}>
              <ul className="list">
                {abos.map((a) => <AboZeile key={a.id} a={a} max={max} vertrag={vertraege.find((v) => v.id === a.contract_id)} onClick={() => setOffen(a)} />)}
              </ul>
            </Abschnitt>
            <div className="card p-6 grid gap-4 rechts" data-testid="abo-summe">
              <div className="grid gap-1"><span className="text-fein text-muted">Alle Abos im Jahr</span><span className="betrag text-t3">CHF {geld(summe("jaehrlich"))}</span></div>
              <p className="text-fein text-ink2">Das sind <b className="num">{geld(summe("monatlich"))}</b> pro Monat.</p>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {personen.filter((x) => x.role === "adult" && !x.archived_at).map((x) => (
                  <span key={x.id} className="flex items-center gap-2 text-fein"><Avatar name={x.display_name} color={farbe(x)} size={24} />{x.display_name} <b className="num">{geld(summe("jaehrlich", x.id))}</b></span>
                ))}
              </div>
            </div>
          </div>
        )}
      <Sheet offen={offen !== null} onClose={() => setOffen(null)} titel={offen === "neu" ? "Neues Abo" : "Abo bearbeiten"}>
        <FixFormular abo f={offen === "neu" ? null : offen} vertraege={vertraege ?? []} schliessen={() => setOffen(null)} />
      </Sheet>
    </>
  );
}

function AboZeile({ a, max, vertrag, onClick }: { a: Fix; max: number; vertrag?: Vertrag; onClick: () => void }) {
  const [frist, schild] = vertrag && !vertrag.cancelled_on ? FRIST[vertrag.status ?? "ok"] ?? FRIST.ok : ["", ""];
  return (
    <li aria-label={a.name}>
      <button type="button" className="row abo-zeile" onClick={onClick}>
        {a.is_active
          ? <Rang name={<b>{a.name}</b>} wert={Number(a.jaehrlich)} text={<><b>{geld(a.jaehrlich)}</b> im Jahr</>} max={max} />
          : <span className="rang-kopf"><span className="flex items-center gap-2"><b>{a.name}</b><span className="schild">pausiert</span></span><span className="num text-muted">{geld(a.jaehrlich)} im Jahr</span></span>}
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-klein text-muted">
          <span>{a.topf} · {geld(a.amount)} {HAEUFIGKEIT_TEXT[a.frequency]}{a.is_active && ` · nächste ${kurzDatum(a.naechste)}`}</span>
          {vertrag?.cancelled_on ? <span className="schild schild-ok">gekündigt</span>
            : vertrag?.cancellation_deadline && <span className="flex flex-wrap items-center gap-2">{schild && <span className={`schild ${schild}`}>{frist}</span>}kündigen bis {datum(vertrag.cancellation_deadline)}</span>}
        </span>
      </button>
    </li>
  );
}
