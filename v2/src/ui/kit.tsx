import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, KONTO_ICON, type IconName } from "./Icon";
import { back } from "../lib/router";
import { sichern } from "../db/client";

/** «reiter»: am Laptop ein Reiter im Kopf, der Pfeil zurück steht dann nur am Handy */
export function Seite({ eyebrow, titel, text, zurueck, reiter, aktion, children }: {
  eyebrow?: string; titel: string; text?: ReactNode; zurueck?: string; reiter?: boolean; aktion?: ReactNode; children?: ReactNode;
}) {
  return (
    <section className="seite auftritt">
      <header className="seite-kopf">
        <div className={`seite-titel ${zurueck ? "mit-pfeil" : ""} ${reiter ? "reiter-seite" : ""}`}>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          {zurueck && <button className="icon-btn" onClick={() => back(zurueck)} aria-label="Zurück" title="Zurück"><Icon name="links" size={24} /></button>}
          <h1>{titel}</h1>
          {text && <p>{text}</p>}
        </div>
        {aktion}
      </header>
      {children}
    </section>
  );
}

export function Abschnitt({ titel, text, aktion, children }: { titel: string; text?: ReactNode; aktion?: ReactNode; children: ReactNode }) {
  return (
    <section className="abschnitt">
      <div className="abschnitt-kopf">
        <div><h2>{titel}</h2>{text && <p>{text}</p>}</div>
        {aktion}
      </div>
      {children}
    </section>
  );
}

/** Eingabefeld mit Beschriftung. «gruppe» für mehrere Knöpfe (Auswahl), damit jeder Knopf seinen eigenen Namen behält. */
export function Feld({ label, hinweis, children, gruppe }: { label: string; hinweis?: ReactNode; children: ReactNode; gruppe?: boolean }) {
  if (gruppe) return <div className="field" role="group" aria-label={label}><span>{label}</span>{children}{hinweis && <small>{hinweis}</small>}</div>;
  return <label className="field"><span>{label}</span>{children}{hinweis && <small>{hinweis}</small>}</label>;
}

/** Wahl aus wenigen Möglichkeiten, die Pille gleitet zur gewählten */
export function Seg<T extends string>({ wert, optionen, onChange, label }: { wert: T; optionen: [T, string][]; onChange: (v: T) => void; label: string }) {
  const id = useId();
  return (
    <div className="seg" role="group" aria-label={label} id={id} data-gleiten="">
      {optionen.map(([v, t]) => <button type="button" key={v} aria-pressed={v === wert} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  );
}

/** Schalter mit Erklärung für Ein und Aus */
export function Schalter({ an, onChange, titel, text, disabled }: { an: boolean; onChange: (an: boolean) => void; titel: string; text?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <button type="button" role="switch" aria-checked={an} aria-labelledby={`${id}t`} aria-describedby={text ? `${id}x` : undefined} disabled={disabled}
      className="schalter schalter-zeile" onClick={() => onChange(!an)}>
      <span><b id={`${id}t`}>{titel}</b>{text && <small id={`${id}x`}>{text}</small>}</span>
      <span className="schalter-bahn" />
    </button>
  );
}

/**
 * Fenster als natives <dialog>: der Browser hält den Fokus darin fest, Escape schliesst, danach steht der Fokus wieder
 * auf dem Knopf. Es wächst aus diesem Knopf (gemeinsam/bewegung.js, .ursprung).
 */
export function Sheet({ offen, onClose, titel, children }: { offen: boolean; onClose: () => void; titel: string; children: ReactNode }) {
  return offen ? <Fenster onClose={onClose} titel={titel}>{children}</Fenster> : null;
}
function Fenster({ onClose, titel, children }: { onClose: () => void; titel: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const druck = useRef(false);   // nur schliessen, wenn auch das Drücken daneben begann (nicht beim Markieren von Text)
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    // Am Handy nicht: dort ginge gleich die Tastatur auf und verdeckte das halbe Fenster
    if (matchMedia("(pointer: fine)").matches) d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    document.documentElement.style.overflow = "hidden";
    return () => { d.close(); document.documentElement.style.overflow = ""; };
  }, []);
  const daneben = (e: { target: EventTarget; clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return e.target === ref.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  };
  return createPortal(
    <dialog ref={ref} className="sheet ursprung" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { druck.current = daneben(e); }} onClick={(e) => { if (druck.current && daneben(e)) onClose(); }}>
      <div className="sheet-kopf">
        <h2 id={id}>{titel}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Schliessen"><Icon name="x" /></button>
      </div>
      <div className="sheet-inhalt">{children}</div>
    </dialog>,
    document.body,
  );
}

/** Vollbild für Kamera, Zuschneiden und Strichcode: auch ein natives <dialog>, Escape bricht ab (styles/scanner.css) */
export function Vollbild({ label, onClose, className = "", children }: { label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => { d.close(); document.documentElement.style.overflow = ""; };
  }, []);
  return createPortal(<dialog ref={ref} className={`vollbild ursprung ${className}`} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }}>{children}</dialog>, document.body);
}

/** Datei wählen: sieht aus wie ein Knopf und ist mit Tab erreichbar, weil das Eingabefeld des Browsers darin steckt */
export function DateiKnopf({ icon, text, label = text, accept, onDatei }: { icon: IconName; text: string; label?: string; accept: string; onDatei: (f: File) => void }) {
  return (
    <label className="btn datei"><Icon name={icon} />{text}
      <input type="file" className="unsichtbar" accept={accept} aria-label={label} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onDatei(f); }} />
    </label>
  );
}

export function KontoIcon({ kind, small }: { kind: string; small?: boolean }) {
  return <span className={`k-ico k-${kind} ${small ? "small" : ""}`}><Icon name={KONTO_ICON[kind] ?? "zweck"} /></span>;
}

/** Farben der Personen: weisse Schrift darauf hat mindestens 4.5:1 (styles/kontrast.test.ts) */
const FARBEN: [string, string][] = [["#2670CA", "Blau"], ["#C24460", "Rosa"], ["#9A6300", "Ocker"], ["#6250D6", "Violett"], ["#1F7082", "Petrol"], ["#3D7A2A", "Grün"]];
export const PERSON_FARBEN = FARBEN.map(([f]) => f);
/** Farben der ersten Fassung stehen noch in der Datenbank: hier auf die heutigen umgesetzt */
const FRUEHER: Record<string, string> = { "#2a78d6": "#2670CA", "#d9576f": "#C24460", "#b07408": "#9A6300", "#6250d6": "#6250D6", "#237c8f": "#1F7082", "#3d7a2a": "#3D7A2A" };
export function farbe(p: { color?: string | null; sort?: number | null }) {
  if (p.color) return FRUEHER[p.color.toLowerCase()] ?? p.color;
  return PERSON_FARBEN[((p.sort ?? 1) - 1 + PERSON_FARBEN.length) % PERSON_FARBEN.length];
}
export function Avatar({ name, color, size = 32 }: { name: string; color: string; size?: number }) {
  return <span className="avatar" aria-hidden="true" style={{ background: color, width: size, height: size, fontSize: Math.max(14, size * 0.43) }}>{name.slice(0, 1).toUpperCase()}</span>;
}

export function FarbWahl({ wert, onChange }: { wert: string; onChange: (farbe: string) => void }) {
  return (
    <div className="farbwahl">
      {FARBEN.map(([f, name]) => <button type="button" key={f} aria-label={name} title={name} aria-pressed={wert === f} onClick={() => onChange(f)} style={{ background: f }}>{wert === f && <Icon name="haken" />}</button>)}
    </div>
  );
}

/** Meldung im Text: ruhig, Warnung oder Fehler (Fehler liest der Screenreader sofort vor) */
export function Hinweis({ art = "info", children }: { art?: "info" | "warn" | "rot"; children: ReactNode }) {
  return <div className={`meldung ${art}`} role={art === "rot" ? "alert" : undefined}><Icon name={art === "info" ? "info" : "alarm"} /><div>{children}</div></div>;
}

/** Leerer Zustand: was hier stehen wird und der Knopf für den ersten Schritt */
export function Leer({ icon, titel, text, children }: { icon: IconName; titel: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="leer">
      <span className="k-ico k-zweck"><Icon name={icon} /></span>
      <h2>{titel}</h2>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

/** Platzhalter, solange die Daten vom Gerät geladen werden */
export const Skelett = ({ zeilen = 4 }: { zeilen?: number }) => (
  <div className="skelett-gruppe" aria-busy="true">
    <span className="unsichtbar">Wird geladen</span>
    {Array.from({ length: zeilen }, (_, i) => <i key={i} className="skelett skelett-zeile" aria-hidden="true" />)}
  </div>
);

// ---------- Kurzmeldungen ----------
const ToastCtx = createContext<(t: string) => void>(() => undefined);
interface Meldung { text: string; nr: number; ort: Element }
export function ToastProvider({ children }: { children: ReactNode }) {
  const [m, setM] = useState<Meldung | null>(null);
  const nr = useRef(0);
  // Bei offenem Fenster steht die Meldung darin: alles ausserhalb ist für Screenreader und Zeiger stumm geschaltet
  const zeigen = useCallback((text: string) => setM({ text, nr: ++nr.current, ort: [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body }), []);
  // Kurze Meldungen 3.5 s, längere so lange, dass man sie in Ruhe lesen kann
  useEffect(() => { if (!m) return; const t = setTimeout(() => setM(null), Math.max(3500, m.text.length * 80)); return () => clearTimeout(t); }, [m]);
  return <ToastCtx.Provider value={zeigen}>{children}{m && createPortal(<Toast key={m.nr} text={m.text} />, m.ort)}</ToastCtx.Provider>;
}
function Toast({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { ref.current?.showPopover?.(); }, []);
  return <div ref={ref} popover="manual" className="toast" role="status">{text}</div>;
}
export const useToast = () => useContext(ToastCtx);

/** Führt eine Aktion aus und zeigt Fehler verständlich an. Die Bestätigung («Gespeichert») erscheint erst, wenn die
 *  Änderung dauerhaft im Browser-Speicher liegt; die Oberfläche geht derweil schon weiter. */
export function useAktion() {
  const toast = useToast();
  return useCallback(async (fn: () => Promise<unknown>, erfolg?: string) => {
    try { await fn(); }
    catch (e) { toast(fehlertext(e)); console.error(e); return false; }
    sichern().then(() => { if (erfolg) toast(erfolg); }, (e) => { toast(fehlertext(e)); console.error(e); });
    return true;
  }, [toast]);
}
export function fehlertext(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/duplicate key|unique/i.test(m)) return "Diesen Namen gibt es schon.";
  if (/violates foreign key/i.test(m)) return "Das wird noch verwendet und kann nicht gelöscht werden.";
  if (/check constraint/i.test(m)) return "Ein Wert ist nicht zulässig. Bitte Eingaben prüfen.";
  if (/Failed to fetch|NetworkError/i.test(m)) return "Keine Verbindung. Es wird später erneut versucht.";
  return m.length > 140 ? m.slice(0, 140) + "…" : m;
}

// ---------- Löschen ----------
/** Verbindet einen Knopf mit data-halten: gedrückt halten bestätigt, kurz drücken macht ihn scharf, ein zweites Drücken
 *  bestätigt (gemeinsam/bewegung.js). Der Klick selbst löst nichts aus. */
function useHalten(tun: () => void) {
  const ref = useRef<HTMLButtonElement>(null);
  const jetzt = useRef(tun);
  jetzt.current = tun;
  useEffect(() => {
    const k = ref.current!;
    const on = () => jetzt.current();
    k.addEventListener("bestaetigt", on);
    return () => k.removeEventListener("bestaetigt", on);
  }, []);
  return ref;
}

/** Löschen ohne zweites Fenster; «folge» sagt darunter, was danach anders ist */
export function LoeschKnopf({ text, frage = "Nochmal drücken zum Löschen", folge, onJa, icon = "muell" }: { text: string; frage?: string; folge?: ReactNode; onJa: () => void; icon?: IconName }) {
  const ref = useHalten(onJa);
  return (
    <div className="grid gap-2 justify-items-start">
      <button ref={ref} type="button" className="btn btn-danger halten" data-halten="" title="Gedrückt halten oder zweimal drücken">
        <Icon name={icon} /><span className="halten-text">{text}</span><span className="halten-frage">{frage}</span>
      </button>
      {folge && <p className="hinweis">{folge}</p>}
    </div>
  );
}
/** Dasselbe als Symbol in einer Zeile */
export function LoeschSymbol({ label, onJa }: { label: string; onJa: () => void }) {
  const ref = useHalten(onJa);
  return (
    <button ref={ref} type="button" className="icon-btn halten" data-halten="" aria-label={label} title="Gedrückt halten oder zweimal drücken">
      <Icon name="muell" /><span className="halten-frage">Löschen?</span>
    </button>
  );
}
