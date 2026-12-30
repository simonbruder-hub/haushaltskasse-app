import type { CSSProperties, ReactNode } from "react";
import { useQuery } from "../db/client";
import { geld } from "../lib/format";
import type { Ampel } from "../lib/planung";
import type { Konto } from "../lib/data";
import { useHaushalt } from "../lib/haushalt";
import { Avatar, farbe, Schalter } from "../ui/kit";
import { Icon, type IconName } from "../ui/Icon";

/** Kleine Bausteine für die Budget-Seiten */

/** Knopf für den nächsten Eintrag: «Budget», «Fixkost», «Vertrag» … */
export const Neu = ({ text, onClick, ruhig }: { text: string; onClick: () => void; ruhig?: boolean }) =>
  <button type="button" className={`btn ${ruhig ? "" : "btn-primary"}`} onClick={onClick}><Icon name="plus" />{text}</button>;

/** Balken von 0 bis 100 % (Anteil 0..1; darüber voll) */
export function Fortschritt({ anteil, art = "gut", label }: { anteil: number; art?: "gut" | "warn" | "schlecht"; label?: string }) {
  const p = Math.max(0, Math.min(1, Number.isFinite(anteil) ? anteil : 0));
  const farbe = { gut: "var(--gut)", warn: "var(--warn)", schlecht: "var(--rot)" }[art];
  return (
    <div className="balken" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}
      style={{ "--anteil": p, "--balken": farbe } as CSSProperties}><i /></div>
  );
}

/** Tagesbetrag eines Budgets: «heute noch 23.50» oder, wenn heute schon mehr ausgegeben ist, «heute zu viel 4.20» */
export function Heute({ wert }: { wert: number }) {
  const drueber = wert < -0.004;
  return (
    <span className="zahl" data-testid="heute-noch">
      <small>{drueber ? "heute zu viel" : "heute noch"}</small>
      <span className={`betrag text-t4 ${drueber ? "text-rot" : ""}`}>{geld(Math.abs(wert))}</span>
    </span>
  );
}

/** Konto oder Topf aus einer Liste wählen; «leer» ergänzt eine Option ohne Wert (z. B. «von aussen») */
export function KontoSelect({ wert, onChange, label, leer, nur }: { wert: string | null; onChange: (id: string | null) => void; label: string; leer?: string; nur?: (k: Konto) => boolean }) {
  const { konten } = useHaushalt();
  const liste = konten.filter((k) => k.status !== "closed" && (!nur || nur(k)));
  return (
    <select className="input" aria-label={label} value={wert ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      {leer !== undefined && <option value="">{leer}</option>}
      {leer === undefined && !wert && <option value="">Bitte wählen</option>}
      {liste.map((k) => <option key={k.id} value={k.id}>{k.name}{k.status === "virtual" ? " (Topf)" : ""}</option>)}
    </select>
  );
}

/** Eine erwachsene Person wählen (für Budgets «pro Person») */
export function PersonWahl({ wert, onChange, label = "Person" }: { wert: string | null; onChange: (id: string) => void; label?: string }) {
  const { personen } = useHaushalt();
  return (
    <div className="wahl-gruppe" data-gleiten="" role="group" aria-label={label}>
      {personen.filter((p) => p.role === "adult" && !p.archived_at).map((p) => (
        <button type="button" key={p.id} className="wahl" aria-pressed={p.id === wert} onClick={() => onChange(p.id)}><Avatar name={p.display_name} color={farbe(p)} size={24} />{p.display_name}</button>
      ))}
    </div>
  );
}

/** Lebensbereich wählen; ohne «label» steht das Feld in <Feld> */
export function BereichSelect({ wert, onChange, label }: { wert: string; onChange: (id: string) => void; label?: string }) {
  const bereiche = useBereiche();
  return (
    <select className="input" aria-label={label} value={wert} onChange={(e) => onChange(e.target.value)}>
      <option value="">Bitte wählen</option>{bereiche.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select>
  );
}

/** Lebensbereiche des Haushalts */
export function useBereiche() {
  const { household } = useHaushalt();
  return useQuery<{ id: string; name: string }>(`select id, name from life_area where household_id = $1 and archived_at is null order by sort, name`, [household]) ?? [];
}

export const Haken = ({ label, wert, onChange, hinweis }: { label: string; wert: boolean; onChange: (b: boolean) => void; hinweis?: ReactNode }) =>
  <Schalter titel={label} an={wert} onChange={onChange} text={hinweis} />;

/** Ampel am Rest eines Budgets (lib/planung.ts): Wort, Symbol und Farbe; für vergangene Monate «eingehalten» */
export const AMPEL: Record<Ampel, [text: string, vorbei: string, icon: IconName, farbe: string]> = {
  gut: ["auf Kurs", "eingehalten", "gut", "text-gut"],
  knapp: ["wird knapp", "eingehalten", "knapp", "text-warn"],
  drueber: ["überzogen", "überzogen", "drueber", "text-rot"],
};

/** Rest eines Budgets mit der Ampel: der grosse Betrag und darunter in Worten, wie es steht */
export function Rest({ rest, stand, vorbei }: { rest: number; stand: Ampel; vorbei?: boolean }) {
  const [text, danach, icon, farbe] = AMPEL[stand];
  return (
    <span className="zahl">
      <span className={`betrag text-t4 ${stand === "drueber" ? "text-rot" : ""}`}>{geld(rest)}</span>
      <small className="ampel"><span className={farbe}><Icon name={icon} /></span>Rest, {vorbei ? danach : text}</small>
    </span>
  );
}
