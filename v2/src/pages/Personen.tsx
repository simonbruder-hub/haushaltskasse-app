import { useState } from "react";
import { useQuery } from "../db/client";
import { datum, geld, heute } from "../lib/format";
import { einkommenLoeschen, einkommenSpeichern, kindAnlegen, persoenlicherTopf, personSpeichern, type Person } from "../lib/data";
import { useHaushalt } from "../lib/haushalt";
import { Abschnitt, Avatar, farbe, FarbWahl, Feld, KontoIcon, Leer, LoeschSymbol, Schalter, Seite, Sheet, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";

interface Einkommen { id: string; person_id: string; valid_from: string; net_monthly: string }

export function Personen() {
  const { household, personen, ich, konten } = useHaushalt();
  const einkommen = useQuery<Einkommen>(`select id, person_id, valid_from::text, net_monthly::text from person_income where household_id = $1 order by valid_from desc`, [household]);
  const [offen, setOffen] = useState<string | null>(null);
  const [neuesKind, setNeuesKind] = useState(false);
  const erwachsene = personen.filter((p) => p.role === "adult");
  const kinder = personen.filter((p) => p.role === "child");
  const gewaehlt = personen.find((p) => p.id === offen);
  return (
    <Seite titel="Personen" zurueck="mehr" text="Gemeinsames teilt ihr immer 50/50. Kinder bezahlen nichts, ihre Kosten tragt ihr zu zweit.">
      <div className="gruppen">
        <Abschnitt titel="Erwachsene">
          <ul className="list">
            {erwachsene.map((p) => {
              const topf = konten.find((k) => k.is_personal_default && k.owners.length === 1 && k.owners[0].person_id === p.id);
              const lohn = einkommen?.find((e) => e.person_id === p.id && e.valid_from <= heute());
              return (
                <li key={p.id}>
                  <button className="row" onClick={() => setOffen(p.id)}>
                    <Avatar name={p.display_name} color={farbe(p)} size={48} />
                    <span className="zt">
                      <span className="flex items-center gap-2 flex-wrap"><b>{p.display_name}</b>{p.id === ich && <span className="schild">dieses Gerät</span>}</span>
                      <small>Persönlicher Topf: {topf?.name ?? "offen"}</small>
                      <small>Nettolohn: {lohn ? `CHF ${geld(lohn.net_monthly)} pro Monat` : "nicht erfasst"}</small>
                    </span>
                    <Icon name="rechts" className="text-muted" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Abschnitt>
        <Abschnitt titel="Kinder" aktion={<button className="btn btn-soft" onClick={() => setNeuesKind(true)}><Icon name="plus" />Kind</button>}>
          {kinder.length ? (
            <ul className="list">
              {kinder.map((k) => {
                const topf = konten.find((a) => a.kind === "kind" && a.beneficiary_person_id === k.id);
                return (
                  <li key={k.id}>
                    <button className="row" onClick={() => setOffen(k.id)}>
                      <Avatar name={k.display_name} color={farbe(k)} size={48} />
                      <span className="zt"><b>{k.display_name}</b><small>{k.birth_date ? `geboren ${datum(k.birth_date)}` : "Geburtsdatum offen"}{topf ? ` · Topf «${topf.name}»` : ""}</small></span>
                      <Icon name="rechts" className="text-muted" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : <Leer icon="kind" titel="Noch keine Kinder erfasst" text="Kommt ein Kind dazu, erfasst du es hier, auf Wunsch gleich mit eigenem Topf." />}
        </Abschnitt>
      </div>
      {gewaehlt && <PersonSheet p={gewaehlt} einkommen={(einkommen ?? []).filter((e) => e.person_id === offen)} schliessen={() => setOffen(null)} />}
      <Sheet offen={neuesKind} onClose={() => setNeuesKind(false)} titel="Kind erfassen"><KindFormular fertig={() => setNeuesKind(false)} household={household} /></Sheet>
    </Seite>
  );
}

function PersonSheet({ p, einkommen, schliessen }: { p: Person; einkommen: Einkommen[]; schliessen: () => void }) {
  const { household, konten } = useHaushalt();
  const [name, setName] = useState(p.display_name);
  const [color, setColor] = useState(farbe(p));
  const [geburt, setGeburt] = useState(p.birth_date ?? "");
  const [betrag, setBetrag] = useState(""); const [ab, setAb] = useState(heute().slice(0, 8) + "01");
  const aktion = useAktion();
  const eigene = konten.filter((k) => k.status !== "closed" && k.owners.length === 1 && k.owners[0].person_id === p.id && (k.kind === "privat" || k.kind === "freizeit"));
  return (
    <Sheet offen onClose={schliessen} titel={p.display_name}>
      <div className="grid gap-8">
        <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => personSpeichern(p.id, { display_name: name.trim(), color, ...(p.role === "child" ? { birth_date: geburt || null } : {}) }), "Gespeichert")) schliessen(); }}>
          <Feld label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Feld>
          {p.role === "child" && <Feld label="Geburtsdatum"><input className="input" type="date" value={geburt} onChange={(e) => setGeburt(e.target.value)} /></Feld>}
          <Feld gruppe label="Farbe"><FarbWahl wert={color} onChange={setColor} /></Feld>
          <button className="btn btn-primary justify-self-start" disabled={!name.trim()}>Speichern</button>
        </form>

        {p.role === "adult" && eigene.length > 0 && (
          <Feld gruppe label="Persönlicher Topf" hinweis="Dorthin gehen persönliche Ausgaben, wenn nichts anderes gewählt ist.">
            <div className="grid gap-2">{eigene.map((k) => (
              <button type="button" key={k.id} className="kachel" aria-pressed={k.is_personal_default} onClick={() => aktion(() => persoenlicherTopf(p.id, k.id), "Umgestellt")}>
                <KontoIcon kind={k.kind} small /><b className="flex-1">{k.name}</b>{k.is_personal_default && <Icon name="haken" className="text-akzent" />}
              </button>
            ))}</div>
          </Feld>
        )}

        {p.role === "adult" && (
          <section className="grid gap-4">
            <div className="grid gap-1"><h3 className="text-name">Nettolohn pro Monat</h3><p className="hinweis">Für die Auswertung nach 50/30/20 und den Kontenplan. Die Angabe bleibt bei euch.</p></div>
            {einkommen.length > 0 && (
              <ul className="list">
                {einkommen.map((e) => (
                  <li key={e.id} className="row !min-h-14 !py-1">
                    <span className="zt"><span className="num">CHF {geld(e.net_monthly)}</span><small>ab {datum(e.valid_from)}</small></span>
                    <LoeschSymbol label={`Lohn ab ${datum(e.valid_from)} löschen`} onJa={() => aktion(() => einkommenLoeschen(e.id), "Lohn gelöscht")} />
                  </li>
                ))}
              </ul>
            )}
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => einkommenSpeichern(household, p.id, Number(betrag), ab), "Lohn erfasst")) setBetrag(""); }}>
              <Feld label="Betrag (CHF)"><input className="input" inputMode="decimal" value={betrag} onChange={(e) => setBetrag(e.target.value.replace(",", "."))} /></Feld>
              <Feld label="Gültig ab"><input className="input" type="date" value={ab} onChange={(e) => setAb(e.target.value)} /></Feld>
              <button className="btn justify-self-start" disabled={!(Number(betrag) > 0) || !ab}><Icon name="plus" />Lohn erfassen</button>
            </form>
          </section>
        )}
      </div>
    </Sheet>
  );
}

function KindFormular({ fertig, household }: { fertig: () => void; household: string }) {
  const [name, setName] = useState(""); const [geburt, setGeburt] = useState(""); const [topf, setTopf] = useState(true);
  const aktion = useAktion();
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => kindAnlegen(household, { name, geburt: geburt || null, topf }), "Kind erfasst")) fertig(); }}>
      <Feld label="Name"><input className="input" data-autofocus="" value={name} onChange={(e) => setName(e.target.value)} /></Feld>
      <Feld label="Geburtsdatum, freiwillig"><input className="input" type="date" value={geburt} onChange={(e) => setGeburt(e.target.value)} /></Feld>
      <Schalter an={topf} onChange={setTopf} titel="Eigenen Topf anlegen" text="Für Kinderkosten oder ein Sparkonto, ihr tragt ihn je zur Hälfte." />
      <button className="btn btn-primary btn-big justify-self-start" disabled={!name.trim()}>Kind erfassen</button>
    </form>
  );
}
