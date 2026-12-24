import { useMemo, useState } from "react";
import { useQuery } from "../db/client";
import { KLASSE_TEXT, kategorieAnlegen, kategorieSpeichern, lebensbereichAnlegen, lebensbereichSpeichern, type Klasse } from "../lib/data";
import { useHaushalt } from "../lib/haushalt";
import { Feld, KontoIcon, Seg, Seite, Sheet, Skelett, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";

interface Bereich { id: string; name: string; spending_class: Klasse; sort: number; archived_at: string | null }
interface Kat { id: string; life_area_id: string; name: string; spending_class: Klasse | null; default_cost_account_id: string | null; archived_at: string | null }
const KLASSEN: [Klasse, string][] = [["need", "Bedarf"], ["want", "Wunsch"], ["saving", "Sparen"]];

export function Kategorien() {
  const { household, konten } = useHaushalt();
  const bereiche = useQuery<Bereich>(`select id, name, spending_class, sort, archived_at::text from life_area where household_id = $1 order by sort, name`, [household]);
  const kats = useQuery<Kat>(`select id, life_area_id, name, spending_class, default_cost_account_id, archived_at::text from category where household_id = $1 order by sort, name`, [household]);
  const [filter, setFilter] = useState<"alle" | "gemeinsam" | "persoenlich">("alle");
  const [archiv, setArchiv] = useState(false);
  const [kat, setKat] = useState<Kat | null>(null);
  const [bereich, setBereich] = useState<Bereich | null>(null);
  const [neuIn, setNeuIn] = useState<Bereich | null>(null);
  const [neuerBereich, setNeuerBereich] = useState(false);
  const topf = useMemo(() => new Map(konten.map((k) => [k.id, k])), [konten]);
  const kopf = { titel: "Kategorien", zurueck: "mehr", text: "Jede Kategorie hat einen Standard-Topf. Beim Erfassen schlägt die App ihn vor, ändern geht dort jederzeit." };
  if (!bereiche || !kats) return <Seite {...kopf}><Skelett zeilen={8} /></Seite>;
  const sichtbar = (c: Kat) => (archiv || !c.archived_at) && (filter === "alle" || (filter === "gemeinsam") === !!c.default_cost_account_id);
  const archiviert = kats.filter((c) => c.archived_at).length + bereiche.filter((b) => b.archived_at).length;
  return (
    <Seite {...kopf} aktion={<button className="btn" onClick={() => setNeuerBereich(true)}><Icon name="plus" />Lebensbereich</button>}>
      <div className="justify-self-start max-w-full"><Seg label="Filter" wert={filter} onChange={setFilter} optionen={[["alle", "Alle"], ["gemeinsam", "Gemeinsam"], ["persoenlich", "Persönlich"]]} /></div>
      <div className="gruppen dicht">
        {bereiche.filter((b) => archiv || !b.archived_at).map((b) => {
          const liste = kats.filter((c) => c.life_area_id === b.id && sichtbar(c));
          if (!liste.length && filter !== "alle") return null;
          return (
            <section key={b.id} className="grid gap-1">
              <div className="flex items-center gap-2">
                <h2 className="text-name flex-1">{b.name}</h2>
                {b.archived_at && <span className="schild">archiviert</span>}
                <span className="schild">{KLASSE_TEXT[b.spending_class]}</span>
                <button className="icon-btn" aria-label={`${b.name} bearbeiten`} title="Bearbeiten" onClick={() => setBereich(b)}><Icon name="stift" /></button>
              </div>
              <ul className="list">
                {liste.map((c) => {
                  const k = c.default_cost_account_id ? topf.get(c.default_cost_account_id) : null;
                  return (
                    <li key={c.id}>
                      <button className="row eng" onClick={() => setKat(c)}>
                        <span className="zt"><span className="text-fein">{c.name}</span>{c.spending_class && <small>{KLASSE_TEXT[c.spending_class]} (abweichend)</small>}</span>
                        {c.archived_at && <span className="schild">archiviert</span>}
                        <span className="text-klein text-muted text-right">{k ? k.name : "persönlich"}</span>
                      </button>
                    </li>
                  );
                })}
                {filter === "alle" && !b.archived_at && <li><button className="row eng text-akzent text-fein font-bold" onClick={() => setNeuIn(b)}><Icon name="plus" />Kategorie hinzufügen</button></li>}
              </ul>
            </section>
          );
        })}
      </div>
      {archiviert > 0 && <button className="btn btn-ghost justify-self-start" onClick={() => setArchiv(!archiv)}>{archiv ? "Archivierte ausblenden" : `${archiviert} archivierte zeigen`}</button>}
      {kat && <KategorieSheet kat={kat} bereiche={bereiche} schliessen={() => setKat(null)} />}
      {bereich && <BereichSheet b={bereich} schliessen={() => setBereich(null)} />}
      {neuIn && <NeueKategorie b={neuIn} schliessen={() => setNeuIn(null)} />}
      <Sheet offen={neuerBereich} onClose={() => setNeuerBereich(false)} titel="Neuer Lebensbereich"><NeuerBereich fertig={() => setNeuerBereich(false)} /></Sheet>
    </Seite>
  );
}

function TopfWahl({ wert, setWert }: { wert: string; setWert: (v: string) => void }) {
  const { konten } = useHaushalt();
  const offen = konten.filter((k) => k.status !== "closed" && (k.owners.length > 1 || k.kind === "kind"));
  return (
    <div className="grid gap-2">
      <button type="button" className="kachel" aria-pressed={wert === ""} onClick={() => setWert("")}>
        <span className="k-ico small k-privat"><Icon name="person" /></span><span className="zt"><b>Persönlich</b><small>Topf der Person, die einkauft</small></span>
      </button>
      {offen.map((k) => (
        <button type="button" key={k.id} className="kachel" aria-pressed={wert === k.id} onClick={() => setWert(k.id)}>
          <KontoIcon kind={k.kind} small /><span className="zt"><b>{k.name}</b><small>{k.owners.map((o) => o.name).join(" und ")} je 50 %</small></span>
        </button>
      ))}
    </div>
  );
}

function KategorieSheet({ kat, bereiche, schliessen }: { kat: Kat; bereiche: Bereich[]; schliessen: () => void }) {
  const [name, setName] = useState(kat.name);
  const [pot, setPot] = useState(kat.default_cost_account_id ?? "");
  const [klasse, setKlasse] = useState<string>(kat.spending_class ?? "");
  const [bereich, setBereich] = useState(kat.life_area_id);
  const aktion = useAktion();
  const speichern = async () => {
    if (await aktion(() => kategorieSpeichern(kat.id, { name: name.trim(), default_cost_account_id: pot || null, spending_class: (klasse || null) as Klasse | null, life_area_id: bereich }), "Gespeichert")) schliessen();
  };
  return (
    <Sheet offen onClose={schliessen} titel={kat.name}>
      <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); speichern(); }}>
        <Feld label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Feld>
        <Feld gruppe label="Standard-Topf"><TopfWahl wert={pot} setWert={setPot} /></Feld>
        <Feld label="Lebensbereich"><select className="input" value={bereich} onChange={(e) => setBereich(e.target.value)}>{bereiche.filter((b) => !b.archived_at || b.id === bereich).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Feld>
        <Feld gruppe label="Für die Auswertung nach 50/30/20" hinweis="Normalerweise wie der Lebensbereich.">
          <Seg label="Klasse" wert={klasse} onChange={setKlasse} optionen={[["", "Wie Bereich"], ...KLASSEN]} />
        </Feld>
        <Fuss ok={!!name.trim()} text="Speichern" archiviert={!!kat.archived_at}
          archivieren={async () => { if (await aktion(() => kategorieSpeichern(kat.id, { archived_at: kat.archived_at ? null : new Date().toISOString() }), kat.archived_at ? "Wiederhergestellt" : "Archiviert")) schliessen(); }} />
      </form>
    </Sheet>
  );
}

/** Speichern und daneben Archivieren: ausgeblendet, aber jederzeit zurückzuholen, darum ohne Rückfrage */
const Fuss = ({ ok, text, archiviert, archivieren }: { ok: boolean; text: string; archiviert: boolean; archivieren: () => void }) => (
  <div className="flex flex-wrap gap-2">
    <button className="btn btn-primary" disabled={!ok}>{text}</button>
    <button type="button" className="btn btn-ghost" onClick={archivieren}>{archiviert ? "Wiederherstellen" : "Archivieren"}</button>
  </div>
);

function NeueKategorie({ b, schliessen }: { b: Bereich; schliessen: () => void }) {
  const { household } = useHaushalt();
  const [name, setName] = useState(""); const [pot, setPot] = useState("");
  const aktion = useAktion();
  return (
    <Sheet offen onClose={schliessen} titel={`Neu in «${b.name}»`}>
      <form className="grid gap-6" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => kategorieAnlegen(household, b.id, name, pot || null), "Kategorie hinzugefügt")) schliessen(); }}>
        <Feld label="Name"><input className="input" data-autofocus="" value={name} onChange={(e) => setName(e.target.value)} /></Feld>
        <Feld gruppe label="Standard-Topf"><TopfWahl wert={pot} setWert={setPot} /></Feld>
        <button className="btn btn-primary btn-big justify-self-start" disabled={!name.trim()}>Hinzufügen</button>
      </form>
    </Sheet>
  );
}

function BereichSheet({ b, schliessen }: { b: Bereich; schliessen: () => void }) {
  const [name, setName] = useState(b.name); const [klasse, setKlasse] = useState<Klasse>(b.spending_class);
  const aktion = useAktion();
  return (
    <Sheet offen onClose={schliessen} titel={b.name}>
      <form className="grid gap-6" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => lebensbereichSpeichern(b.id, { name: name.trim(), spending_class: klasse }), "Gespeichert")) schliessen(); }}>
        <Feld label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Feld>
        <Feld gruppe label="Klasse nach 50/30/20"><Seg label="Klasse" wert={klasse} onChange={setKlasse} optionen={KLASSEN} /></Feld>
        <Fuss ok={!!name.trim()} text="Speichern" archiviert={!!b.archived_at}
          archivieren={async () => { if (await aktion(() => lebensbereichSpeichern(b.id, { archived_at: b.archived_at ? null : new Date().toISOString() }), b.archived_at ? "Wiederhergestellt" : "Archiviert")) schliessen(); }} />
      </form>
    </Sheet>
  );
}

function NeuerBereich({ fertig }: { fertig: () => void }) {
  const { household } = useHaushalt();
  const [name, setName] = useState(""); const [klasse, setKlasse] = useState<Klasse>("need");
  const aktion = useAktion();
  return (
    <form className="grid gap-6" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => lebensbereichAnlegen(household, name, klasse), "Lebensbereich hinzugefügt")) fertig(); }}>
      <Feld label="Name"><input className="input" data-autofocus="" value={name} onChange={(e) => setName(e.target.value)} /></Feld>
      <Feld gruppe label="Klasse nach 50/30/20"><Seg label="Klasse" wert={klasse} onChange={setKlasse} optionen={KLASSEN} /></Feld>
      <button className="btn btn-primary btn-big justify-self-start" disabled={!name.trim()}>Hinzufügen</button>
    </form>
  );
}
