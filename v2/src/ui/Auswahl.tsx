import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "../db/client";
import { useHaushalt } from "../lib/haushalt";
import { topfOptionen, zahlKonten } from "../lib/auswahl";
import type { Einheit } from "../lib/belege";
import { Avatar, farbe, Sheet } from "./kit";
import { Icon, KONTO_ICON } from "./Icon";

/** Wahlfelder, die in mehreren Formularen vorkommen. Sie stehen in <Feld gruppe>, das den Namen der Gruppe trägt;
 *  «label» braucht es nur ohne ein solches Feld. */
const Gruppe = ({ label, children }: { label?: string; children: ReactNode }) => <div className="wahl-gruppe" data-gleiten="" role={label ? "group" : undefined} aria-label={label}>{children}</div>;

export interface KategorieZeile { id: string; name: string; bereich: string; default_cost_account_id: string | null; n: number }

export function useKategorien(): KategorieZeile[] {
  const { household } = useHaushalt();
  return useQuery<KategorieZeile>(
    `select c.id, c.name, la.name as bereich, c.default_cost_account_id,
            (select count(*)::int from line_item l where l.category_id = c.id) as n
       from category c join life_area la on la.id = c.life_area_id
      where c.household_id = $1 and c.archived_at is null and la.archived_at is null
      order by la.sort, c.sort, c.name`, [household]) ?? [];
}

/** Solange noch wenig erfasst ist, stehen diese Kategorien vorne */
const START = ["Lebensmittel", "Haushaltsartikel", "Restaurant", "Drogerie", "Kleider und Schuhe", "Hobby"];

/** Kategorie wählen: häufige direkt, alle im Fenster mit Suche */
export function KategorieWahl({ wert, onChange, label }: { wert: string | null; onChange: (id: string) => void; label?: string }) {
  const kats = useKategorien();
  const [offen, setOffen] = useState(false);
  const aktuell = kats.find((k) => k.id === wert);
  const haeufig = useMemo(() => kats.filter((k) => k.n > 0).sort((a, b) => b.n - a.n).slice(0, 6), [kats]);
  const vorschlaege = haeufig.length >= 3 ? haeufig : kats.filter((k) => START.includes(k.name));
  const andere = aktuell && !vorschlaege.some((k) => k.id === aktuell.id);
  return (
    <Gruppe label={label}>
      {vorschlaege.map((k) => <button type="button" key={k.id} className="wahl" aria-pressed={k.id === wert} onClick={() => onChange(k.id)}>{k.name}</button>)}
      {andere && <button type="button" className="wahl" aria-pressed="true" onClick={() => setOffen(true)}>{aktuell.name}</button>}
      <button type="button" className="wahl mehr" aria-haspopup="dialog" onClick={() => setOffen(true)}>Alle Kategorien</button>
      <Sheet offen={offen} onClose={() => setOffen(false)} titel="Kategorie">
        <KategorieListe kats={kats} wert={wert} waehlen={(id) => { onChange(id); setOffen(false); }} />
      </Sheet>
    </Gruppe>
  );
}

function KategorieListe({ kats, wert, waehlen }: { kats: KategorieZeile[]; wert: string | null; waehlen: (id: string) => void }) {
  const [suche, setSuche] = useState("");
  const treffer = kats.filter((k) => (k.name + " " + k.bereich).toLowerCase().includes(suche.trim().toLowerCase()));
  const bereiche = [...new Set(treffer.map((k) => k.bereich))];
  return (
    <div className="grid gap-6">
      <label className="suchfeld"><Icon name="suche" />
        <input className="input" type="search" aria-label="Kategorie suchen" placeholder="Suchen" data-autofocus="" value={suche} onChange={(e) => setSuche(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (suche.trim() && treffer[0]) waehlen(treffer[0].id); } }} />
      </label>
      {bereiche.map((b) => (
        <div key={b} className="grid gap-2" role="group" aria-label={b}>
          <h3 className="text-fein font-bold">{b}</h3>
          <div className="wahl-gruppe" data-gleiten="">
            {treffer.filter((k) => k.bereich === b).map((k) => <button type="button" key={k.id} className="wahl" aria-pressed={k.id === wert} onClick={() => waehlen(k.id)}>{k.name}</button>)}
          </div>
        </div>
      ))}
      {!treffer.length && <p className="hinweis">Keine Kategorie passt zu «{suche.trim()}». Neue legst du unter «Mehr», «Kategorien» an.</p>}
    </div>
  );
}

/** Topf wählen: Gemeinsam, Personen, Kinder */
export function TopfChips({ wert, onChange, erben, label }: { wert: string | null; onChange: (id: string | null) => void; erben?: string; label?: string }) {
  const { konten, personen } = useHaushalt();
  return (
    <Gruppe label={label}>
      {erben && <button type="button" className="wahl" aria-pressed={wert === null} onClick={() => onChange(null)}>wie Beleg ({erben})</button>}
      {topfOptionen(konten, personen).map((o) => (
        <button type="button" key={o.id} className="wahl" aria-pressed={o.id === wert} onClick={() => onChange(o.id)}>
          <Icon name={o.kind === "kind" ? "kind" : o.owners.length > 1 ? "leben" : "person"} />{o.label}
        </button>
      ))}
    </Gruppe>
  );
}

/** Konto, von dem bezahlt wird oder auf das Geld zurückkommt */
export function KontoWahl({ wert, onChange }: { wert: string | null; onChange: (id: string) => void }) {
  const { konten } = useHaushalt();
  return (
    <Gruppe>
      {zahlKonten(konten).map((k) => (
        <button type="button" key={k.id} className="wahl" aria-pressed={k.id === wert} onClick={() => onChange(k.id)}>
          {k.owners.length === 1 ? <Avatar name={k.owners[0].name} color={farbe(k.owners[0])} size={24} /> : <Icon name={KONTO_ICON[k.kind] ?? "konten"} />}{k.name}
        </button>
      ))}
    </Gruppe>
  );
}

// ---------- Laden ----------
export interface Laden { id: string; name: string; chain_key: string; n: number }
/** Bestehender Laden oder der Name eines neuen */
export type LadenAuswahl = { id: string } | { neu: string } | null;
/** Solange noch wenig erfasst ist, stehen diese Ketten vorne */
const STANDARD = ["migros", "coop", "lidl", "denner", "aldi", "volg"];

/** Alle Läden, die häufigsten zuerst (Belege und Preise vom Regal) */
export function useLaeden(): Laden[] {
  const { household } = useHaushalt();
  return useQuery<Laden>(
    `select m.id, m.name, m.chain_key, (coalesce(b.n, 0) + coalesce(r.n, 0))::int as n
       from merchant m
       left join (select merchant_id, count(*) as n from transaction_header where household_id = $1 and deleted_at is null group by 1) b on b.merchant_id = m.id
       left join (select merchant_id, count(*) as n from shelf_price where household_id = $1 group by 1) r on r.merchant_id = m.id
      where m.household_id is null or m.household_id = $1 order by n desc, m.name`, [household]) ?? [];
}

export function LadenWahl({ wert, onChange }: { wert: LadenAuswahl; onChange: (l: LadenAuswahl) => void }) {
  const laeden = useLaeden();
  const genutzt = laeden.filter((l) => l.n > 0).slice(0, 8);
  const vorne = genutzt.length >= 4 ? genutzt : [...genutzt, ...laeden.filter((l) => l.n === 0 && STANDARD.includes(l.chain_key))].slice(0, 8);
  const gewaehlt = wert && "id" in wert ? laeden.find((l) => l.id === wert.id) : undefined;
  const liste = gewaehlt && !vorne.includes(gewaehlt) ? [gewaehlt, ...vorne] : vorne;
  const neu = wert && "neu" in wert ? wert.neu : null;
  return (
    <>
      <Gruppe>
        {liste.map((l) => <button type="button" key={l.id} className="wahl" aria-pressed={l.id === gewaehlt?.id} onClick={() => onChange({ id: l.id })}>{l.name}</button>)}
        <button type="button" className="wahl mehr" aria-pressed={neu !== null} onClick={() => onChange({ neu: "" })}>Anderer Laden</button>
      </Gruppe>
      {neu !== null && (
        <>
          <input className="input" list="laeden" aria-label="Name des Ladens" placeholder="Name des Ladens" autoFocus value={neu} onChange={(e) => onChange({ neu: e.target.value })} />
          <LadenVorschlaege laeden={laeden} />
        </>
      )}
    </>
  );
}
/** Vorschläge beim Tippen, für Eingaben mit list="laeden" */
export const LadenVorschlaege = ({ laeden }: { laeden: Laden[] }) => <datalist id="laeden">{laeden.map((l) => <option key={l.id} value={l.name} />)}</datalist>;

// ---------- Packung ----------
export interface PackungText { groesse: string; einheit: Einheit; anzahl: string }
/** Packung wie «500 g» oder «6 × 1.5 l», Grundlage für den Preis pro kg, l oder Stück */
export function PackungEingabe({ wert, onChange }: { wert: PackungText; onChange: (p: PackungText) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <input className="input mono flex-[1_1_96px]" inputMode="decimal" aria-label="Packungsgrösse" placeholder="500" value={wert.groesse} onChange={(e) => onChange({ ...wert, groesse: e.target.value })} />
      <select className="input flex-[1_1_96px]" aria-label="Einheit der Packung" value={wert.einheit} onChange={(e) => onChange({ ...wert, einheit: e.target.value as Einheit })}>
        <option value="g">g</option><option value="kg">kg</option><option value="ml">ml</option><option value="l">l</option><option value="piece">Stück</option>
      </select>
      <label className="flex items-center gap-2 flex-[1_1_96px]"><span aria-hidden="true">×</span>
        <input className="input mono" inputMode="numeric" aria-label="Anzahl im Pack" value={wert.anzahl} onChange={(e) => onChange({ ...wert, anzahl: e.target.value })} /></label>
    </div>
  );
}
