import { useEffect, useRef, useState, type FormEvent } from "react";
import { db, useQuery } from "../db/client";
import { heute } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { listeAbgleichen, TODO_TABELLEN, useSync } from "../lib/sync";
import { abhaken, aendern, eintragen, entfernen, erledigteEntfernen, stufe, TITEL_LAENGE, TODO_SQL, wann, type Aufgabe } from "../lib/todo";
import { Abschnitt, Feld, Leer, LoeschKnopf, LoeschSymbol, Seite, Sheet, Skelett, useAktion, useToast } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { useAbhaken, useGleiten } from "./Einkauf";

const HOLEN_MS = 20_000;   // so oft schaut die offene Liste nach, was das andere Gerät geändert hat

/** Die Wand-Ansicht der Garderobe (Raspberry Pi am Schrank) öffnet diese Liste unter #/todo/wand: dann führt ein Knopf zurück */
export const WAND_ADRESSE = "https://simonbruder-hub.github.io/apps/garderobe/app/#/wand";

/** Die To-do-Liste des Haushalts: oben eintippen, auf Wunsch mit Datum, darunter abhaken. Feste Adresse #/todo. */
export function ToDo({ wand = false }: { wand?: boolean }) {
  const { household, personen, ich } = useHaushalt();
  const { modus, fehler } = useSync();
  const aktion = useAktion();
  const aufgaben = useQuery<Aufgabe>(TODO_SQL, [household]);
  const { platz, istAn, tippen } = useAbhaken(aufgaben, abhaken);
  const [bearbeitet, setBearbeitet] = useState<Aufgabe | null>(null);
  const seite = useRef<HTMLDivElement>(null);
  useGleiten(seite);
  useEffect(() => {
    const holen = () => { if (document.visibilityState === "visible") listeAbgleichen(TODO_TABELLEN); };
    const t = setInterval(holen, HOLEN_MS);
    holen();
    return () => clearInterval(t);
  }, []);

  const andere = personen.filter((p) => p.role === "adult" && !p.archived_at && p.id !== ich).map((p) => p.display_name).join(" und ");
  const serverAlt = !!useQuery<{ value: string }>(`select value from _sync_state where key = 'server_stand' and value <> ''`, [])?.length;
  const text = modus === "lokal" || modus === "abgemeldet" ? "Nur auf diesem Gerät, bis der Abgleich eingerichtet ist."
    : serverAlt ? "Nur auf diesem Gerät, bis in Supabase die Datei 20261229000000_m7_todo.sql eingespielt ist. Alles andere gleicht weiter ab."
    : fehler ? "Der Abgleich ist gestört, Änderungen bleiben vorerst auf diesem Gerät." : andere && `Gemeinsam mit ${andere}`;
  const zurWand = wand ? <a className="btn" href={WAND_ADRESSE}><Icon name="links" />Zurück zur Wand</a> : undefined;
  if (!aufgaben) return <Seite titel="To-do" text={text} aktion={zurWand}><Skelett zeilen={5} /></Seite>;
  const tag = heute();
  const offen = aufgaben.filter((a) => platz(a) === null);
  const erledigt = aufgaben.filter((a) => platz(a) !== null).sort((a, b) => platz(b)! - platz(a)!);
  const zeile = (a: Aufgabe) => ({ a, tag, an: istAn(a), onTippen: () => tippen(a) });
  return (
    <Seite titel="To-do" text={text} aktion={zurWand}>
      <div ref={seite} className="spalten">
        <div className="spalte">
          <Neu kompakt={wand} />
          {offen.length ? (
            <ul className="list w-full" aria-label="Offen">{offen.map((a) => <Zeile key={a.id} {...zeile(a)} onAendern={() => setBearbeitet(a)} />)}</ul>
          ) : erledigt.length ? (
            <Leer icon="haken" titel="Alles erledigt" text="Was als Nächstes ansteht, tippst du oben ein." />
          ) : (
            <Leer icon="haken" titel="Nichts zu tun" text="Tipp oben ein, was ansteht. Ein Datum ist freiwillig, dann steht die Aufgabe weiter oben, sobald sie fällig ist." />
          )}
        </div>
        {erledigt.length > 0 && (
          <div className="spalte klebt">
            <Abschnitt titel="Erledigt" aktion={<LoeschSymbol label="Erledigte entfernen" onJa={() => aktion(async () => erledigteEntfernen(await db(), household), "Erledigte entfernt")} />}>
              <ul className="list" aria-label="Erledigt">{erledigt.map((a) => <Zeile key={a.id} {...zeile(a)} />)}</ul>
            </Abschnitt>
          </div>
        )}
      </div>
      <Sheet offen={!!bearbeitet} onClose={() => setBearbeitet(null)} titel="Aufgabe ändern">{bearbeitet && <Aendern a={bearbeitet} fertig={() => setBearbeitet(null)} />}</Sheet>
    </Seite>
  );
}

/** Was steht an? Enter setzt es auf die Liste, der Fokus bleibt für das Nächste. Das Datum gilt nur für diese Aufgabe.
 *  «kompakt» (an der Wand, 800 x 480): das Datum in derselben Zeile, damit mehr von der Liste zu sehen ist. */
function Neu({ kompakt = false }: { kompakt?: boolean }) {
  const { household } = useHaushalt();
  const aktion = useAktion(), toast = useToast();
  const [text, setText] = useState("");
  const [bis, setBis] = useState("");
  const feld = useRef<HTMLInputElement>(null);
  const absenden = async (e: FormEvent) => {
    e.preventDefault();
    feld.current?.focus();
    const titel = text.replace(/\s+/g, " ").trim();
    if (!titel) return;
    setText(""); setBis("");
    let neu = false;
    if (!(await aktion(async () => { neu = await eintragen(await db(), household, titel, bis || null); }))) { setText(titel); setBis(bis); return; }
    if (neu) window.ViaBewegung?.ansage(`«${titel}» steht auf der Liste`); else toast(`«${titel}» steht schon auf der Liste`);
  };
  const datum = <input type="date" className="input todo-datum" aria-label={kompakt ? "Bis wann (freiwillig)" : undefined} title="Bis wann (freiwillig)" value={bis} onChange={(e) => setBis(e.target.value)} />;
  return (
    <form className="grid gap-2" onSubmit={absenden}>
      <div className="zufuegen">
        <input ref={feld} className="input" aria-label="Was steht an?" placeholder="Was steht an?" value={text} maxLength={TITEL_LAENGE} autoComplete="off" enterKeyHint="enter"
          onChange={(e) => setText(e.target.value)} />
        {kompakt && datum}
        {/* Der Fokus bleibt im Feld, sonst klappt am Handy die Tastatur zu */}
        <button className="btn btn-primary" aria-label="Auf die Liste" title="Auf die Liste" onPointerDown={(e) => e.preventDefault()}><Icon name="plus" /></button>
      </div>
      {!kompakt && <label className="todo-bis"><Icon name="kalender" /><span>Bis wann (freiwillig)</span>{datum}</label>}
    </form>
  );
}

function Zeile({ a, tag, an, onTippen, onAendern }: { a: Aufgabe; tag: string; an: boolean; onTippen: () => void; onAendern?: () => void }) {
  const s = an ? null : stufe(a.bis, tag);
  return (
    <li className="eintrag" data-zeile={a.id}>
      <label>
        <input type="checkbox" className="haeuschen" checked={an} onChange={onTippen} />
        <span className="zt"><span><span className="durch">{a.titel}</span></span>{s && <small className={`todo-wann todo-${s}`}>{wann(a.bis, tag)}</small>}</span>
      </label>
      {onAendern && <button type="button" className="icon-btn" aria-label={`${a.titel} ändern`} title="Ändern" onClick={onAendern}><Icon name="stift" /></button>}
    </li>
  );
}

function Aendern({ a, fertig }: { a: Aufgabe; fertig: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [titel, setTitel] = useState(a.titel);
  const [bis, setBis] = useState(a.bis ?? "");
  const speichern = async (e: FormEvent) => {
    e.preventDefault();
    if (await aktion(async () => aendern(await db(), household, a.id, titel, bis || null))) fertig();
  };
  return (
    <form className="grid gap-6" onSubmit={speichern}>
      <Feld label="Aufgabe"><input className="input" value={titel} maxLength={TITEL_LAENGE} data-autofocus="" onChange={(x) => setTitel(x.target.value)} /></Feld>
      <Feld label="Bis wann" hinweis="Leer lassen, wenn es kein Datum gibt."><input type="date" className="input" value={bis} onChange={(x) => setBis(x.target.value)} /></Feld>
      <button className="btn btn-primary">Speichern</button>
      <LoeschKnopf text="Von der Liste nehmen" onJa={async () => { if (await aktion(async () => entfernen(await db(), a.id))) fertig(); }} />
    </form>
  );
}

/** Auf der Übersicht, solange etwas offen ist; Fälliges zuerst */
export function ToDoKarte() {
  const { household } = useHaushalt();
  const tag = heute();
  const offen = useQuery<{ titel: string; n: number; faellig: number }>(`select title as titel, (count(*) over ())::int as n,
      (count(*) filter (where due_on <= $2::date) over ())::int as faellig from todo_item
      where household_id = $1 and done_at is null order by due_on nulls last, added_at desc, id limit 3`, [household, tag]);
  if (!offen?.length) return null;
  const mehr = offen[0].n - offen.length, faellig = offen[0].faellig;
  return (
    <Abschnitt titel="To-do">
      <ul className="list">
        <li>
          <a href="#/todo" className="row">
            <span className="k-ico k-privat"><Icon name="haken" /></span>
            <span className="zt"><b>{offen[0].n} offen{faellig > 0 && `, ${faellig} fällig`}</b><small>{offen.map((a) => a.titel).join(", ")}{mehr > 0 && ` und ${mehr} mehr`}</small></span>
            <Icon name="rechts" className="text-muted" />
          </a>
        </li>
      </ul>
    </Abschnitt>
  );
}
