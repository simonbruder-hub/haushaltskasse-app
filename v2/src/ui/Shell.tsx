import { useRef, type ReactNode } from "react";
import { haushalt as ZEICHEN } from "../gemeinsam/zeichen";
import { useSync } from "../lib/sync";
import { Icon, type IconName } from "./Icon";

type Reiter = [pfad: string, text: string, icon: IconName];
// Am Handy unten fünf Plätze in Reichweite des Daumens, die Hauptaktion in der Mitte; am Laptop hat der Kopf Platz für mehr
const UNTEN: Reiter[] = [["", "Übersicht", "uebersicht"], ["belege", "Belege", "beleg"], ["erfassen", "Erfassen", "plus"], ["einkauf", "Einkauf", "einkauf"], ["mehr", "Mehr", "mehr"]];
const OBEN: Reiter[] = [["", "Übersicht", "uebersicht"], ["belege", "Belege", "beleg"], ["einkauf", "Einkauf", "einkauf"], ["ausgleich", "Ausgleich", "ausgleich"], ["budget", "Budget", "budget"], ["preise", "Preise", "preis"], ["mehr", "Mehr", "mehr"]];
const UNTER_MEHR = ["mehr", "ausgleich", "konten", "kategorien", "personen", "einstellungen", "preise", "budget", "todo"];
const NAMEN: Record<string, string> = { scan: "erfassen", "preis-pruefen": "preise" };

/** Zeichen der App aus der Familie von ViaTempo */
export const Zeichen = ({ className = "" }: { className?: string }) => (
  <svg className={`vt-zeichen ${className}`} viewBox="0 0 120 120" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ZEICHEN }} />
);

/** Welcher Reiter gehört zur offenen Seite? Eigene Reiter gehen vor, alles andere liegt unter «Mehr». */
function aktiv(seite: string, reiter: Reiter[]) {
  const s = NAMEN[seite] ?? seite;
  return reiter.some(([p]) => p === s) ? s : UNTER_MEHR.includes(s) ? "mehr" : "";
}

/** Kopf wie in allen Apps von ViaTempo: Zeichen und Name, Reiter, Aktionen, Hell und Dunkel, Menü «Alle Apps» */
export function Kopf({ reiter, aktionen }: { reiter?: ReactNode; aktionen?: ReactNode }) {
  return (
    <header className="leiste kopf">
      <a href="#/" className="marke" aria-label="Haushalt, zur Übersicht"><Zeichen /><span>Haushalt</span></a>
      {reiter}
      <span className="kopf-luft" />
      {aktionen}
      <ThemaSchalter />
      <a href="../../apps/" className="leiste-knopf alle-apps" title="Alle Apps" data-alle-apps="" aria-haspopup="dialog"><Icon name="alle_apps" /><span>Alle Apps</span></a>
    </header>
  );
}

export function Shell({ seite, children }: { seite: string; children: ReactNode }) {
  const inhalt = useRef<HTMLElement>(null);
  const unten = aktiv(seite, UNTEN), oben = aktiv(seite, OBEN), erfasst = unten === "erfassen";
  return (
    <div className="app">
      {/* Ein gewöhnlicher Sprunglink (#inhalt) würde die Seite wechseln: der Hash gehört dem Router */}
      <button type="button" className="sprung" onClick={() => inhalt.current?.focus()}>Zum Inhalt</button>
      <Kopf
        reiter={<nav className="kopf-reiter" id="kopf-reiter" aria-label="Hauptnavigation" data-gleiten="">
          {OBEN.map(([pfad, text]) => <a key={pfad} href={`#/${pfad}`} className="reiter" aria-current={oben === pfad && !erfasst ? "page" : undefined}>{text}</a>)}
        </nav>}
        aktionen={<>
          <a href="#/erfassen" className="btn btn-primary" aria-current={erfasst ? "page" : undefined}><Icon name="plus" />Erfassen</a>
          <SyncKnopf />
        </>} />
      <main ref={inhalt} className="main wrap" tabIndex={-1} data-fliessen="">{children}</main>
      <nav className="fussleiste" id="fussleiste" aria-label="Hauptnavigation" data-gleiten="">
        {UNTEN.map(([pfad, text, icon]) => (
          <a key={pfad} href={`#/${pfad}`} className={pfad === "erfassen" ? "plus" : "reiter"} aria-label={pfad === "erfassen" ? text : undefined} aria-current={unten === pfad ? "page" : undefined}>
            <Icon name={icon} />{pfad !== "erfassen" && <span>{text}</span>}
          </a>
        ))}
      </nav>
    </div>
  );
}

/** Hell oder dunkel, gemeinsam mit allen Apps von ViaTempo (gemeinsam/thema.js führt den Zustand nach) */
export function ThemaSchalter() {
  return (
    <button type="button" className="thema-schalter" role="switch" aria-checked="false" aria-label="Dunkles Design" title="Dunkles Design" data-thema-umschalten="" suppressHydrationWarning>
      <span className="thema-bahn"><Icon name="sonne" className="t-hell" /><Icon name="mond" className="t-dunkel" /></span>
    </button>
  );
}

function SyncKnopf() {
  const s = useSync();
  const [text, stand, icon]: [string, string, IconName] =
    s.modus === "lokal" ? ["Nur auf diesem Gerät", "aus", "wolke_aus"] :
    s.modus === "abgemeldet" ? ["Nicht angemeldet", "wartet", "wolke_aus"] :
    s.modus === "laeuft" ? ["Gleicht ab", "laeuft", "aktualisieren"] :
    s.modus === "fehler" ? ["Abgleich gestört", "fehler", "wolke_aus"] :
    s.ausstehend ? [`${s.ausstehend} ausstehend`, "wartet", "wolke"] : ["Abgeglichen", "bereit", "wolke"];
  return (
    <a href="#/einstellungen" className="leiste-knopf sync" data-stand={stand} title="Abgleich">
      <Icon name={icon} /><span className="unsichtbar">Abgleich: {text}</span>
      {s.modus === "bereit" && s.ausstehend > 0 && <b aria-hidden="true">{s.ausstehend > 99 ? "99+" : s.ausstehend}</b>}
    </a>
  );
}
