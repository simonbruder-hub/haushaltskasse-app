import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type FormEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import { db, useQuery } from "../db/client";
import type { Queryable } from "../db/types";
import { abhaken, EINTRAG_LAENGE, eintragen, entfernen, erledigteEntfernen, LISTE_SQL, umbenennen, ZEILEN_HOECHSTENS, zeilen, ZETTEL, zettelLesen, type Eintrag } from "../lib/einkauf";
import { heute } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { listeAbgleichen, useSync } from "../lib/sync";
import { Abschnitt, Feld, Leer, LoeschKnopf, LoeschSymbol, Seite, Sheet, Skelett, useAktion, useToast } from "../ui/kit";
import { Icon } from "../ui/Icon";

const RUHE_MS = 1200;      // so lange bleibt nach dem letzten Antippen alles an seinem Platz
const HOLEN_MS = 20_000;   // so oft schaut die offene Liste nach, was das andere Handy geändert hat

/** Die Einkaufsliste: oben eintippen, darunter abhaken. Abgehaktes wandert in den Wagen. */
export function Einkauf() {
  const { household, personen, ich } = useHaushalt();
  const { modus, fehler } = useSync();
  const aktion = useAktion();
  const eintraege = useQuery<Eintrag>(LISTE_SQL, [household]);
  const laeden = useLaeden(!!eintraege?.some((e) => e.produkt && !e.erledigt));
  const { platz, istAn, tippen } = useAbhaken(eintraege);
  const { zettel, uebernehmen, weg } = useZettel();
  const [bearbeitet, setBearbeitet] = useState<Eintrag | null>(null);
  const seite = useRef<HTMLDivElement>(null);
  useGleiten(seite);
  useEffect(() => {
    const holen = () => { if (document.visibilityState === "visible") listeAbgleichen(); };
    const t = setInterval(holen, HOLEN_MS);
    holen();
    return () => clearInterval(t);
  }, []);

  const andere = personen.filter((p) => p.role === "adult" && !p.archived_at && p.id !== ich).map((p) => p.display_name).join(" und ");
  const text = modus === "lokal" || modus === "abgemeldet" ? "Nur auf diesem Gerät, bis der Abgleich eingerichtet ist."
    : fehler ? "Der Abgleich ist gestört, Änderungen bleiben vorerst auf diesem Gerät." : andere && `Gemeinsam mit ${andere}`;
  if (!eintraege) return <Seite titel="Einkaufsliste" text={text}><Skelett zeilen={5} /></Seite>;
  const offen = eintraege.filter((e) => platz(e) === null);
  const erledigt = eintraege.filter((e) => platz(e) !== null).sort((a, b) => platz(b)! - platz(a)!);
  const zeile = (e: Eintrag) => ({ e, an: istAn(e), onTippen: () => tippen(e) });
  return (
    <Seite titel="Einkaufsliste" text={text}>
      <div ref={seite} className="spalten">
        <div className="spalte">
          {zettel && (
            <section className="card p-6 grid gap-4" aria-label="Zettel aus einer anderen App">
              <div className="grid gap-1">
                <h2 className="text-name">{zettel.von === "Kochbuch" ? "Aus dem Kochbuch" : `Von ${zettel.von || "einer anderen App"}`}</h2>
                <p className="text-fein text-ink2">{zettel.zeilen.slice(0, 4).join(", ")}{zettel.zeilen.length > 4 && ` und ${zettel.zeilen.length - 4} mehr`}</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <button type="button" className="btn btn-primary" onClick={uebernehmen}><Icon name="plus" />{zettel.zeilen.length === 1 ? "1 Eintrag" : `${zettel.zeilen.length} Einträge`} übernehmen</button>
                <button type="button" className="textlink" onClick={weg}>Verwerfen</button>
              </div>
            </section>
          )}
          <Neu ruhig={!!zettel} />
          {offen.length ? (
            <div className="grid gap-2 justify-items-start">
              <ul className="list w-full" aria-label="Offen">{offen.map((e) => <Zeile key={e.id} {...zeile(e)} laden={laeden.get(e.produkt ?? "")} onAendern={() => setBearbeitet(e)} />)}</ul>
              <Teilen eintraege={offen} />
            </div>
          ) : erledigt.length ? (
            <Leer icon="haken" titel="Alles im Wagen" text="Nach der Kasse gleich den Beleg erfassen, dann stimmt auch der Ausgleich."><a href="#/scan" className="btn"><Icon name="kamera" />Beleg scannen</a></Leer>
          ) : (
            <Leer icon="einkauf" titel="Nichts auf der Liste" text="Tipp oben ein, was fehlt. Einen kopierten Einkaufszettel kannst du als Ganzes einfügen." />
          )}
        </div>
        {erledigt.length > 0 && (
          <div className="spalte klebt">
            <Abschnitt titel="Im Wagen" aktion={<LoeschSymbol label="Erledigte entfernen" onJa={() => aktion(async () => erledigteEntfernen(await db(), household), "Erledigte entfernt")} />}>
              <ul className="list" aria-label="Im Wagen">{erledigt.map((e) => <Zeile key={e.id} {...zeile(e)} />)}</ul>
            </Abschnitt>
          </div>
        )}
      </div>
      <Sheet offen={!!bearbeitet} onClose={() => setBearbeitet(null)} titel="Eintrag ändern">{bearbeitet && <Aendern e={bearbeitet} fertig={() => setBearbeitet(null)} />}</Sheet>
    </Seite>
  );
}

/** Was fehlt? Enter setzt es auf die Liste, der Fokus bleibt für das Nächste; mehrere eingefügte Zeilen werden mehrere Einträge */
function Neu({ ruhig }: { ruhig?: boolean }) {
  const { household } = useHaushalt();
  const hinzu = useHinzufuegen();
  const [text, setText] = useState("");
  const feld = useRef<HTMLInputElement>(null);
  const produkte = useQuery<{ name: string }>(`select name from master_product where household_id = $1 and deleted_at is null order by name`, [household]) ?? [];
  const absenden = async (e: FormEvent) => {
    e.preventDefault();
    feld.current?.focus();
    const name = text.replace(/\s+/g, " ").trim();
    if (!name) return;
    setText("");
    if (!(await hinzu([name], true))) setText(name);
  };
  const einfuegen = (e: ClipboardEvent) => {
    const namen = zeilen(e.clipboardData.getData("text")).slice(0, ZEILEN_HOECHSTENS);
    if (namen.length < 2) return;   // eine Zeile kommt wie gewohnt ins Feld
    e.preventDefault();
    hinzu(namen);
  };
  return (
    <form className="zufuegen" onSubmit={absenden}>
      <input ref={feld} className="input" aria-label="Was fehlt?" placeholder="Was fehlt?" value={text} maxLength={EINTRAG_LAENGE} list="einkauf-produkte" autoComplete="off" enterKeyHint="enter"
        onChange={(e) => setText(e.target.value)} onPaste={einfuegen} />
      <datalist id="einkauf-produkte">{produkte.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      {/* Der Fokus bleibt im Feld, sonst klappt am Handy die Tastatur zu */}
      <button className={`btn ${ruhig ? "" : "btn-primary"}`} aria-label="Auf die Liste" title="Auf die Liste" onPointerDown={(e) => e.preventDefault()}><Icon name="plus" /></button>
    </form>
  );
}

function Zeile({ e, an, laden, onTippen, onAendern }: { e: Eintrag; an: boolean; laden?: string; onTippen: () => void; onAendern?: () => void }) {
  return (
    <li className="eintrag" data-zeile={e.id}>
      <label>
        <input type="checkbox" className="haeuschen" checked={an} onChange={onTippen} />
        <span className="zt"><span><span className="durch">{e.name}</span></span>{laden && <small>am günstigsten bei {laden}</small>}</span>
      </label>
      {onAendern && <button type="button" className="icon-btn" aria-label={`${e.name} ändern`} title="Ändern" onClick={onAendern}><Icon name="stift" /></button>}
    </li>
  );
}

function Aendern({ e, fertig }: { e: Eintrag; fertig: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [name, setName] = useState(e.name);
  const speichern = async (ereignis: FormEvent) => {
    ereignis.preventDefault();
    if (await aktion(async () => umbenennen(await db(), household, e.id, name))) fertig();
  };
  return (
    <form className="grid gap-6" onSubmit={speichern}>
      <Feld label="Eintrag"><input className="input" value={name} maxLength={EINTRAG_LAENGE} data-autofocus="" onChange={(x) => setName(x.target.value)} /></Feld>
      <button className="btn btn-primary">Speichern</button>
      {e.produkt && <a className="textlink justify-self-start" href={`#/preise/${e.produkt}`}>Preise ansehen<Icon name="rechts" /></a>}
      <LoeschKnopf text="Von der Liste nehmen" onJa={async () => { if (await aktion(async () => entfernen(await db(), e.id))) fertig(); }} />
    </form>
  );
}

/** Die offenen Einträge als Text schicken: wer ihn in seine Liste einfügt, hat dieselben Einträge */
function Teilen({ eintraege }: { eintraege: Eintrag[] }) {
  const toast = useToast();
  const teilen = async () => {
    const text = eintraege.map((e) => `- ${e.name}`).join("\n");
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast("Liste kopiert"); }
    } catch (e) { if (!(e instanceof Error && e.name === "AbortError")) toast("Das Teilen hat nicht geklappt."); }
  };
  return <button type="button" className="textlink" onClick={teilen}><Icon name="teilen" />Als Text teilen</button>;
}

/** Auf den Seiten eines Produkts */
export function AufDieListe({ name }: { name: string }) {
  const hinzu = useHinzufuegen();
  return <button type="button" className="btn" onClick={() => hinzu([name])}><Icon name="einkauf" />Auf die Einkaufsliste</button>;
}

/** Auf der Übersicht, solange etwas fehlt */
export function EinkaufKarte() {
  const { household } = useHaushalt();
  const offen = useQuery<{ name: string; n: number }>(`select name, (count(*) over ())::int as n from shopping_list_item
      where household_id = $1 and checked_at is null order by added_at desc, id limit 3`, [household]);
  if (!offen?.length) return null;
  const mehr = offen[0].n - offen.length;
  return (
    <Abschnitt titel="Einkaufsliste">
      <ul className="list">
        <li>
          <a href="#/einkauf" className="row">
            <span className="k-ico k-privat"><Icon name="einkauf" /></span>
            <span className="zt"><b>{offen[0].n} offen</b><small>{offen.map((e) => e.name).join(", ")}{mehr > 0 && ` und ${mehr} mehr`}</small></span>
            <Icon name="rechts" className="text-muted" />
          </a>
        </li>
      </ul>
    </Abschnitt>
  );
}

/** Der Zettel, den das Kochbuch hier abgelegt hat. Er bleibt liegen, bis man ihn übernimmt oder verwirft. */
function useZettel() {
  const hinzu = useHinzufuegen();
  const lesen = () => { try { return zettelLesen(localStorage.getItem(ZETTEL)); } catch { return null; } };
  const [zettel, setZettel] = useState(lesen);
  useEffect(() => {
    const neu = () => setZettel(lesen());
    addEventListener("storage", neu);
    document.addEventListener("visibilitychange", neu);
    return () => { removeEventListener("storage", neu); document.removeEventListener("visibilitychange", neu); };
  }, []);
  const weg = () => { try { localStorage.removeItem(ZETTEL); } catch { /* egal */ } setZettel(null); };
  const uebernehmen = async () => { if (zettel && await hinzu(zettel.zeilen)) weg(); };
  return { zettel, uebernehmen, weg };
}

/** Einträge auf die Liste setzen und sagen, was geschah; «leise», wenn die neue Zeile gleich zu sehen ist */
function useHinzufuegen() {
  const { household } = useHaushalt();
  const aktion = useAktion(), toast = useToast();
  return async (namen: string[], leise = false) => {
    let n = 0;
    if (!(await aktion(async () => { n = await eintragen(await db(), household, namen); }))) return false;
    const text = namen.length === 1 ? `«${namen[0]}» steht ${n ? "" : "schon "}auf der Liste` : n ? `${n} neue Einträge auf der Liste` : "Alles steht schon auf der Liste";
    if (n && leise) window.ViaBewegung?.ansage(text); else toast(text);
    return true;
  };
}

/** Für Einträge, die ein bekanntes Produkt sind: der günstigste Laden, sobald Preise aus mindestens zwei Läden da sind */
function useLaeden(noetig: boolean) {
  const { household } = useHaushalt();
  const rows = useQuery<{ id: string; laden: string }>(noetig
    ? `select id, bester_laden as laden from produkt_uebersicht($1, $2) where laeden > 1 and bester_laden is not null`
    : `select null as id, null as laden where false`, noetig ? [household, heute()] : []);
  return new Map(rows?.map((r) => [r.id, r.laden]));
}

/** Das Häuschen gilt sofort, die Zeile wechselt die Gruppe aber erst, wenn der Daumen kurz ruht: sonst rutscht ihm die
 *  nächste Zeile weg. «platz» ist null für offen, sonst der Zeitpunkt, nach dem der Wagen ordnet. */
export function useAbhaken<T extends { id: string; erledigt: number | null }>(eintraege: T[] | null,
  setzen: (d: Queryable, id: string, an: boolean) => Promise<unknown> = abhaken) {
  const aktion = useAktion();
  const [gewollt, setGewollt] = useState(new Map<string, boolean>());        // angetippt, noch nicht in der Datenbank
  const [bleibt, setBleibt] = useState(new Map<string, number | null>());    // angetippt, noch am alten Platz
  const uhr = useRef(0);
  useEffect(() => () => clearTimeout(uhr.current), []);
  useEffect(() => {
    setGewollt((g) => new Map([...g].filter(([id, an]) => eintraege?.some((e) => e.id === id && !!e.erledigt !== an))));
  }, [eintraege]);

  const istAn = (e: T) => gewollt.get(e.id) ?? !!e.erledigt;
  const platz = (e: T) => (bleibt.has(e.id) ? bleibt.get(e.id)! : istAn(e) ? e.erledigt ?? Infinity : null);
  const tippen = async (e: T) => {
    const an = !istAn(e), bisher = platz(e);
    setGewollt((g) => new Map(g).set(e.id, an));
    setBleibt((b) => (b.has(e.id) ? b : new Map(b).set(e.id, bisher)));
    clearTimeout(uhr.current);
    uhr.current = window.setTimeout(ordnen, RUHE_MS);
    try { navigator.vibrate?.(12); } catch { /* egal */ }
    if (!(await aktion(async () => setzen(await db(), e.id, an)))) setGewollt((g) => { const n = new Map(g); n.delete(e.id); return n; });
  };
  /** Liegt der Fokus auf einer Zeile, die jetzt wechselt, geht er zur nächsten in derselben Liste */
  const ordnen = () => {
    const zeile = document.activeElement?.closest("[data-zeile]"), liste = zeile?.parentElement;
    const nr = zeile && liste ? [...liste.children].indexOf(zeile) : 0;
    flushSync(() => setBleibt(new Map()));
    if (zeile && !zeile.isConnected && liste?.isConnected) liste.children[Math.min(nr, liste.children.length - 1)]?.querySelector("input")?.focus({ preventScroll: true });
  };
  return { istAn, platz, tippen };
}

/** Wechselt eine Zeile ihren Platz, gleitet sie dorthin; neue blenden ein. offsetTop zählt laufende Bewegungen nicht mit. */
export function useGleiten(seite: RefObject<HTMLElement | null>) {
  const vorher = useRef<{ breite: number; orte: Map<string, [number, number]> } | null>(null);
  useLayoutEffect(() => {
    if (!seite.current) return;
    const orte = new Map<string, [number, number]>();
    const alt = vorher.current?.breite === innerWidth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? vorher.current.orte : null;
    for (const z of seite.current.querySelectorAll<HTMLElement>("[data-zeile]")) {
      const x = z.offsetLeft, y = z.offsetTop, von = alt?.get(z.dataset.zeile!);
      orte.set(z.dataset.zeile!, [x, y]);
      if (!alt || (von && von[0] === x && von[1] === y)) continue;
      z.animate(von ? { translate: [`${von[0] - x}px ${von[1] - y}px`, "0 0"] } : { opacity: [0, 1], translate: ["0 -8px", "0 0"] }, { duration: 300, easing: "cubic-bezier(.2, .8, .2, 1)" });
    }
    vorher.current = { breite: innerWidth, orte };
  });
}
