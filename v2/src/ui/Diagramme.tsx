import { useId, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { ganz, geld, heute, monatName, zahl } from "../lib/format";
import { monatPlus, stufen } from "../lib/planung";
import { Icon } from "./Icon";

/** Diagramme aus einfachem HTML (styles/diagramme.css). Was ausgegeben ist, ist dunkel, das Soll hell: Farbe tragen nur die
 *  Ampel und die Kurve. Jede Zahl steht auch als Text oder in einer Tabelle, nichts gibt es nur beim Zeigen. */
const stil = (x: Record<string, number | string | undefined>) => x as CSSProperties;

/** Balken: Ist vom Soll. Ist mehr ausgegeben, geht der dunkle Balken über das Soll hinaus, eine Lücke zeigt, wo es lag.
 *  «strich» (0 bis 1): so weit ist der Monat. */
export function SollIst({ soll, ist, strich }: { soll: number; ist: number; strich?: number }) {
  const alles = Math.max(soll, ist, 0.01);
  return (
    <span className="soll-ist" aria-hidden="true" style={stil({ "--soll": soll / alles, "--ist": Math.max(0, ist) / alles, "--strich": strich })}>
      <i className="soll" /><i className="ist" />{ist > soll && soll > 0 && <i className="grenze" />}{strich !== undefined && <i className="strich" />}
    </span>
  );
}

/** Zeile einer Rangliste: Name und Betrag, darunter der Balken im Verhältnis zum grössten; der Strich zeigt den Vergleich */
export function Rang({ name, wert, text, max, vergleich }: { name: ReactNode; wert: number; text: ReactNode; max: number; vergleich?: number | null }) {
  const anteil = (x: number) => Math.max(0, Math.min(1, x / max));
  return (
    <>
      <span className="rang-kopf"><span>{name}</span><span className="num">{text}</span></span>
      <span className="soll-ist" aria-hidden="true" style={stil({ "--soll": 1, "--ist": wert > 0 ? Math.max(0.01, anteil(wert)) : 0, "--strich": vergleich == null ? undefined : anteil(vergleich) })}>
        <i className="soll" /><i className="ist" />{vergleich != null && <i className="strich" />}
      </span>
    </>
  );
}

const kurz = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("de-CH", { month: "short" }).replace(".", "").slice(0, 3);

/** Soll und Ist der letzten Monate als Säulen. Jede Säule ist ein Knopf: Ihre Zahlen stehen darüber. */
export function Saeulen({ werte, label }: { werte: { monat: string; soll: number; ist: number }[]; label: string }) {
  const [monat, setMonat] = useState(werte.at(-1)?.monat);
  const max = Math.max(1, ...werte.flatMap((w) => [w.soll, w.ist])), w = werte.find((x) => x.monat === monat) ?? werte.at(-1);
  if (!w) return null;
  return (
    <figure className="saeulen-bild">
      <figcaption aria-live="polite"><b>{monatName(w.monat)}</b><span className="num">Ist {geld(w.ist)} von {geld(w.soll)}</span></figcaption>
      <div className="saeulen" role="group" aria-label={label}>
        {werte.map((x) => (
          <button type="button" key={x.monat} aria-pressed={x === w} aria-label={`${monatName(x.monat)}: Ist ${geld(x.ist)} von ${geld(x.soll)}`} onClick={() => setMonat(x.monat)}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setMonat(x.monat); }}>
            <span className="saeule" style={stil({ "--ist": Math.max(0, x.ist) / max, "--soll": x.soll / max })}><i /><u /></span>
            <small>{kurz(x.monat)}</small>
          </button>
        ))}
      </div>
      <p className="hinweis">Säule: ausgegeben, Strich: Soll.</p>
    </figure>
  );
}

/** Kurve über Monate: «werte» endet, wo sie die Null trifft. Ablesen mit der Maus, dem Finger oder den Pfeiltasten. */
export function Kurve({ punkte, vergleich, namen, label }: { punkte: { name: string; kurz?: string; wert: number }[]; vergleich?: number[]; namen: [string, string]; label: string }) {
  const [stelle, setStelle] = useState<number | null>(null);
  const n = punkte.length - 1, werte = punkte.map((p) => p.wert);
  const linien = stufen(Math.max(...werte, ...(vergleich ?? []), 1)), oben = linien.at(-1)!;
  const x = (i: number) => (i / n) * 100, y = (w: number) => 100 - (w / oben) * 100;
  const ende = werte.findIndex((w) => w < 0);
  /** Punkte bis zur Null, der letzte genau dort, wo die Linie sie schneidet */
  const zug = (w: number[]) => {
    const e = w.findIndex((v) => v < 0), bis = e < 0 ? w.length : e;
    const p = w.slice(0, bis).map((v, i) => [x(i), y(v)]);
    if (e > 0) p.push([x(e - 1 + w[e - 1] / (w[e - 1] - w[e])), 100]);
    return p;
  };
  const haupt = zug(werte), schluss = haupt.at(-1), linie = (p: number[][]) => p.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(2)} ${b.toFixed(2)}`).join("");
  const zeigen = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setStelle(Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n)))); };
  const wertText = (i: number) => (ende >= 0 && i >= ende ? "nichts mehr da" : `CHF ${ganz(werte[i])}`);
  return (
    <figure className="kurve-bild">
      {vergleich && <figcaption className="legende"><span><i className="haupt" />{namen[0]}</span><span><i className="neben" />{namen[1]}</span></figcaption>}
      <div className="kurve" onPointerMove={(e) => { if (e.pointerType === "mouse") zeigen(e); }} onPointerDown={zeigen} onPointerLeave={(e) => { if (e.pointerType === "mouse") setStelle(null); }}>
        {linien.map((w) => <span key={w} className="gitter" style={{ top: `${y(w)}%` }}><small>{ganz(w)}</small></span>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {vergleich && <path className="neben" d={linie(zug(vergleich))} />}
          {haupt.length > 1 && <><path className="flaeche" d={`${linie(haupt)}L${haupt.at(-1)![0].toFixed(2)} 100L0 100Z`} /><path className="haupt" d={linie(haupt)} /></>}
        </svg>
        {schluss && <i className={`messpunkt ${ende >= 0 ? "null" : ""}`} style={{ left: `${schluss[0]}%`, top: `${schluss[1]}%` }} />}
        {stelle !== null && (
          <span className={`ablesen ${stelle > n / 2 ? "links" : ""}`} style={{ left: `${x(stelle)}%` }}>
            {(ende < 0 || stelle < ende) && <i className="messpunkt" style={{ top: `${y(werte[stelle])}%` }} />}
            <span className="blase"><small>{punkte[stelle].name}</small><b className="num">{wertText(stelle)}</b>{vergleich && <small className="num">{namen[1]}: {vergleich[stelle] < 0 ? "nichts mehr da" : ganz(vergleich[stelle])}</small>}</span>
          </span>
        )}
        <input type="range" className="ablesen-tasten" min={0} max={n} value={stelle ?? 0} aria-label={label} aria-valuetext={`${punkte[stelle ?? 0].name}: ${wertText(stelle ?? 0)}`}
          onChange={(e) => setStelle(Number(e.target.value))} onFocus={(e) => { if (e.target.matches(":focus-visible")) setStelle(stelle ?? 0); }} onBlur={() => setStelle(null)} />
      </div>
      <div className="kurve-achse" aria-hidden="true">{punkte.map((p, i) => p.kurz && <small key={i} style={{ left: `${x(i)}%` }}>{p.kurz}</small>)}</div>
    </figure>
  );
}

/** Regler mit Zahlenfeld: grob mit dem Schieber, genau mit der Zahl. Werte über dem Schieber gehen nur im Feld. */
export function Regler({ label, hinweis, wert, max, schritt = 50, onChange }: { label: string; hinweis?: ReactNode; wert: number; max: number; schritt?: number; onChange: (w: number) => void }) {
  const id = useId();
  const [text, setText] = useState<string | null>(null);   // nur solange jemand tippt
  return (
    <div className="regler">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="input mono" inputMode="decimal" value={text ?? ganz(wert)} aria-describedby={hinweis ? `${id}h` : undefined}
        onFocus={(e) => e.target.select()} onBlur={() => setText(null)}
        onChange={(e) => { setText(e.target.value); onChange(Math.max(0, zahl(e.target.value))); }} />
      <input type="range" min={0} max={max} step={schritt} value={Math.min(wert, max)} aria-label={`${label}, Schieber`} aria-valuetext={`CHF ${ganz(wert)}`} style={stil({ "--anteil": Math.min(1, wert / max) })}
        onChange={(e) => onChange(Number(e.target.value))} />
      {hinweis && <small id={`${id}h`}>{hinweis}</small>}
    </div>
  );
}

/** Monat wählen, nie in der Zukunft */
export function MonatWahl({ wert, onChange }: { wert: string; onChange: (ym: string) => void }) {
  return (
    <div className="monat-wahl" role="group" aria-label="Monat">
      <button type="button" className="icon-btn" aria-label="Vorheriger Monat" title="Vorheriger Monat" onClick={() => onChange(monatPlus(wert, -1))}><Icon name="links" /></button>
      <b aria-live="polite">{monatName(wert)}</b>
      <button type="button" className="icon-btn" aria-label="Nächster Monat" title="Nächster Monat" disabled={wert >= heute().slice(0, 7)} onClick={() => onChange(monatPlus(wert, 1))}><Icon name="rechts" /></button>
    </div>
  );
}
