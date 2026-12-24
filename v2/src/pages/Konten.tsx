import { useState } from "react";
import { KONTO_ART, kontoAnlegen, type Kind, type Konto } from "../lib/data";
import { besitzText, gruppieren } from "../lib/gruppen";
import { useHaushalt } from "../lib/haushalt";
import { go } from "../lib/router";
import { Abschnitt, Avatar, farbe, Feld, KontoIcon, Seg, Seite, Sheet, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";

export function Konten() {
  const { konten, personen } = useHaushalt();
  const [neu, setNeu] = useState(false);
  const g = gruppieren(konten, personen);
  return (
    <Seite titel="Konten und Töpfe" zurueck="mehr"
      text="Jede Ausgabe gehört einem Topf: gemeinsam (50/50) oder einer Person. Hinter einem Topf kann ein echtes Konto stehen, er funktioniert aber auch ohne."
      aktion={<button className="btn btn-primary" onClick={() => setNeu(true)}><Icon name="plus" />Neuer Topf</button>}>
      <div className="gruppen">
        <Abschnitt titel="Gemeinsam"><Liste konten={g.gemeinsam} /></Abschnitt>
        {g.proPerson.map(({ person, konten: ks }) => <Abschnitt key={person.id} titel={person.display_name}><Liste konten={ks} /></Abschnitt>)}
        {g.kinder.length > 0 && <Abschnitt titel="Kinder"><Liste konten={g.kinder} /></Abschnitt>}
        {g.geschlossen.length > 0 && <Abschnitt titel="Geschlossen"><Liste konten={g.geschlossen} /></Abschnitt>}
      </div>
      <Sheet offen={neu} onClose={() => setNeu(false)} titel="Neuer Topf"><NeuerTopf /></Sheet>
    </Seite>
  );
}

function Liste({ konten }: { konten: Konto[] }) {
  const { personen } = useHaushalt();
  if (!konten.length) return <p className="hinweis">Noch keine.</p>;
  return (
    <ul className="list">
      {konten.map((k) => (
        <li key={k.id}>
          <a href={`#/konten/${k.id}`} className="row">
            <KontoIcon kind={k.kind} />
            <span className="zt">
              <span className="flex items-center gap-2 flex-wrap"><b>{k.name}</b>{k.status === "active" && <span className="schild schild-ok">Konto</span>}{k.is_personal_default && <span className="schild">persönlicher Topf</span>}</span>
              <small>{KONTO_ART[k.kind].name} · {besitzText(k, personen)}</small>
            </span>
            <Icon name="rechts" className="text-muted" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function NeuerTopf() {
  const { household, personen } = useHaushalt();
  const erwachsene = personen.filter((p) => p.role === "adult" && !p.archived_at);
  const kinder = personen.filter((p) => p.role === "child" && !p.archived_at);
  const [kind, setKind] = useState<Kind>("zweck");
  const [name, setName] = useState("");
  const [gehoert, setGehoert] = useState("gemeinsam");
  const [kindId, setKindId] = useState(kinder[0]?.id ?? "");
  const [aktiv, setAktiv] = useState<"virtual" | "active">("virtual");
  const aktion = useAktion();
  const gemeinsam = kind === "kind" || kind === "leben" || gehoert === "gemeinsam";
  const owners = gemeinsam ? erwachsene.map((p) => ({ person_id: p.id, share: 1 / erwachsene.length })) : [{ person_id: gehoert, share: 1 }];
  const ok = name.trim() && (kind !== "kind" || kindId);
  return (
    <form className="grid gap-6" onSubmit={async (e) => {
      e.preventDefault();
      let id = "";
      if (await aktion(async () => { id = await kontoAnlegen(household, { name, kind, owners, beneficiary: kind === "kind" ? kindId : null, status: aktiv }); }, "Topf angelegt")) go(`konten/${id}`);
    }}>
      <Feld gruppe label="Art" hinweis={KONTO_ART[kind].text}>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(KONTO_ART) as Kind[]).map((k) => (
            <button type="button" key={k} className="kachel" onClick={() => setKind(k)} aria-pressed={kind === k}><KontoIcon kind={k} small /><span className="text-fein leading-tight">{KONTO_ART[k].name}</span></button>
          ))}
        </div>
      </Feld>
      <Feld label="Name"><input className="input" placeholder={kind === "zweck" ? "zum Beispiel Auto" : kind === "kind" ? "Name des Kindes" : ""} value={name} onChange={(e) => setName(e.target.value)} /></Feld>
      {kind === "kind" ? (
        kinder.length ? (
          <Feld label="Für welches Kind?"><select className="input" value={kindId} onChange={(e) => setKindId(e.target.value)}>{kinder.map((k) => <option key={k.id} value={k.id}>{k.display_name}</option>)}</select></Feld>
        ) : <p className="text-fein text-rot">Erfasse zuerst unter «Personen» ein Kind.</p>
      ) : kind !== "leben" && (
        <Feld gruppe label="Gehört" hinweis="Gemeinsame Töpfe sind immer 50/50. Die Aufteilung lässt sich später nicht ändern.">
          <Seg label="Gehört" wert={gehoert} onChange={setGehoert} optionen={[["gemeinsam", "Gemeinsam"], ...erwachsene.map((p) => [p.id, p.display_name] as [string, string])]} />
        </Feld>
      )}
      <p className="flex items-center gap-3 text-fein text-ink2">
        <span className="avatars">{owners.map((o) => { const p = personen.find((x) => x.id === o.person_id)!; return <Avatar key={o.person_id} name={p.display_name} color={farbe(p)} size={28} />; })}</span>
        {owners.map((o) => `${personen.find((x) => x.id === o.person_id)?.display_name} ${Math.round(o.share * 100)} %`).join(" · ")}
      </p>
      <Feld gruppe label="Gibt es dafür schon ein Bankkonto?">
        <Seg label="Status" wert={aktiv} onChange={setAktiv} optionen={[["virtual", "Noch nicht"], ["active", "Ja"]]} />
      </Feld>
      <button className="btn btn-primary btn-big justify-self-start" disabled={!ok}>Topf anlegen</button>
    </form>
  );
}
