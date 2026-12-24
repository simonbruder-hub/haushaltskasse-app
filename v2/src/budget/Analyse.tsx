import { useState } from "react";
import { useQuery } from "../db/client";
import { geld, heute, monatName } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { Avatar, farbe, Skelett } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { Fortschritt } from "./bausteine";

/** 50/30/20 pro Person: Bedarf, Wünsche, Sparen gegen das Einkommen (Blueprint §2.6, gerechnet mit My Share) */
interface Zeile { id: string; display_name: string; sort: number; color: string | null; income: string; needs: string; wants: string; saved_to_accounts: string; unallocated: string; needs_pct: string | null; wants_pct: string | null; savings_pct: string | null }

const monatVerschieben = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export function Analyse() {
  const { household } = useHaushalt();
  const [monat, setMonat] = useState(heute().slice(0, 7));
  const zeilen = useQuery<Zeile>(
    `select p.id, p.display_name, p.sort, p.color, a.income::text, a.needs::text, a.wants::text, a.saved_to_accounts::text, a.unallocated::text,
            a.needs_pct::text, a.wants_pct::text, a.savings_pct::text
       from person p cross join lateral analysis_50_30_20(p.id, ($2 || '-01')::date) a
      where p.household_id = $1 and p.role = 'adult' and p.archived_at is null order by p.sort`, [household, monat]);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="text-fein text-ink2 max-w-[60ch] flex-[1_1_280px]">Die Faustregel: höchstens 50 % fürs Nötige, höchstens 30 % für Wünsche, mindestens 20 % sparen. Gerechnet mit dem, was jede Person wirklich trägt.</p>
        <div className="flex items-center gap-1 -mx-3">
          <button className="icon-btn" aria-label="Vorheriger Monat" title="Vorheriger Monat" onClick={() => setMonat(monatVerschieben(monat, -1))}><Icon name="links" /></button>
          <b className="min-w-[9.5em] text-center" aria-live="polite">{monatName(monat)}</b>
          <button className="icon-btn" aria-label="Nächster Monat" title="Nächster Monat" disabled={monat >= heute().slice(0, 7)} onClick={() => setMonat(monatVerschieben(monat, 1))}><Icon name="rechts" /></button>
        </div>
      </div>
      {!zeilen && <Skelett zeilen={5} />}
      <div className="spalten gleich">
        {(zeilen ?? []).map((p) => {
          const einkommen = Number(p.income), bedarf = Number(p.needs), wunsch = Number(p.wants), gespart = Number(p.saved_to_accounts);
          const pct = (x: number) => (einkommen > 0 ? x / einkommen : 0);
          const teile: [name: string, betrag: number, grenze: number, text: string, art: "gut" | "warn" | "schlecht"][] = [
            ["Bedarf", bedarf, 0.5, "höchstens 50 %", pct(bedarf) > 0.5 ? "schlecht" : "gut"],
            ["Wünsche", wunsch, 0.3, "höchstens 30 %", pct(wunsch) > 0.3 ? "schlecht" : "gut"],
            ["Gespart", gespart, 0.2, "mindestens 20 %", pct(gespart) >= 0.2 ? "gut" : "warn"],
          ];
          return (
            <section key={p.id} className="abschnitt" aria-label={`50/30/20 ${p.display_name}`}>
              <div className="flex items-center gap-3">
                <Avatar name={p.display_name} color={farbe(p)} size={36} />
                <h2 className="text-t4 flex-1">{p.display_name}</h2>
                {einkommen > 0 && <span className="zahl"><b data-testid={`einkommen-${p.display_name}`}>{geld(einkommen)}</b><small>Einkommen</small></span>}
              </div>
              {einkommen > 0 ? (
                <ul className="grid gap-6 m-0 p-0 list-none">
                  {teile.map(([name, betrag, grenze, text, art]) => (
                    <li key={name} className="grid gap-2">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-4"><b>{name}</b>
                        <span className="text-fein"><b className="num">{geld(betrag)}</b> <span className="text-muted">{(pct(betrag) * 100).toLocaleString("de-CH", { maximumFractionDigits: 1 })} %, {text}</span></span></span>
                      <Fortschritt anteil={pct(betrag) / grenze} art={art} label={`${name} ${p.display_name}`} />
                    </li>
                  ))}
                  <li className="flex items-baseline justify-between gap-4 pt-4 border-t border-line"><span className="text-ink2">Nicht verplant</span><b className="num">{geld(p.unallocated)}</b></li>
                </ul>
              ) : <p className="text-fein text-ink2">Für {p.display_name} ist kein Nettolohn erfasst. <a href="#/personen" className="underline">Lohn eintragen</a></p>}
            </section>
          );
        })}
      </div>
      <p className="hinweis max-w-[60ch]">«Gespart» zählt Überweisungen auf eigene Sparkonten. Fixkosten zählen beim Bedarf, sobald sie als Beleg gebucht sind.</p>
    </>
  );
}
