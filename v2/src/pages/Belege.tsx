import { useMemo, useState } from "react";
import { geld, kurzDatum, monatName } from "../lib/format";
import { LADEN_FARBE, topfOptionen } from "../lib/auswahl";
import { topfZuordnung, useBelege, type BelegZeile } from "../lib/belegliste";
import { useHaushalt } from "../lib/haushalt";
import { Leer, Seg, Seite, Skelett } from "../ui/kit";
import { Icon } from "../ui/Icon";

export function Belege() {
  const { household, personen, konten } = useHaushalt();
  const [filter, setFilter] = useState("alle");
  const [suche, setSuche] = useState("");
  const [anzahl, setAnzahl] = useState(300);
  const belege = useBelege(household, "order by h.booking_date desc, h.created_at desc limit $2", [anzahl]);
  const erwachsene = personen.filter((p) => p.role === "adult" && !p.archived_at);
  const zu = useMemo(() => topfZuordnung(konten), [konten]);

  const sichtbar = useMemo(() => {
    if (!belege) return [];
    const s = suche.trim().toLowerCase();
    const eigene = filter !== "alle" && filter !== "gemeinsam" ? zu.vonPerson(filter) : null;
    return belege.filter((b) =>
      (filter === "alle" || (filter === "gemeinsam" ? b.toepfe.some((t) => zu.gemeinsam.has(t)) : b.toepfe.some((t) => eigene!.has(t))))
      && (!s || [b.titel, b.kategorie, b.notes, b.konto].some((x) => x?.toLowerCase().includes(s))));
  }, [belege, filter, suche, zu]);

  const monate = useMemo(() => {
    const m = new Map<string, BelegZeile[]>();
    for (const b of sichtbar) { const k = b.datum.slice(0, 7); m.set(k, [...(m.get(k) ?? []), b]); }
    return [...m.entries()];
  }, [sichtbar]);

  if (!belege) return <Seite titel="Belege"><Skelett zeilen={8} /></Seite>;
  if (!belege.length) return (
    <Seite titel="Belege">
      <Leer icon="beleg" titel="Noch keine Belege" text="Erfasse den ersten Einkauf. Die App rechnet aus, wer was trägt und wer wem etwas schuldet.">
        <a href="#/erfassen" className="btn btn-primary"><Icon name="plus" />Ersten Beleg erfassen</a>
      </Leer>
    </Seite>
  );
  return (
    <Seite titel="Belege">
      <div className="flex flex-wrap gap-4">
        <label className="suchfeld flex-[1_1_260px]"><Icon name="suche" />
          <input className="input" type="search" placeholder="Laden, Kategorie oder Notiz" aria-label="Belege suchen" value={suche} onChange={(e) => setSuche(e.target.value)} />
        </label>
        <Seg label="Filter" wert={filter} onChange={setFilter} optionen={[["alle", "Alle"], ["gemeinsam", "Gemeinsam"], ...erwachsene.map((p) => [p.id, p.display_name] as [string, string])]} />
      </div>
      {!sichtbar.length && <p className="text-muted">Keine Belege für diese Auswahl.</p>}
      {monate.map(([monat, liste]) => (
        <section key={monat} className="monat">
          <div className="monat-kopf">
            <h2>{monatName(monat)}</h2>
            <p className="betrag text-t4">CHF {geld(liste.reduce((s, b) => s + b.total_chf, 0))}</p>
            <p className="hinweis">{erwachsene.map((p) => `${p.display_name} trägt ${geld(liste.reduce((s, b) => s + (b.anteil[p.id] ?? 0), 0))}`).join(" · ")}</p>
          </div>
          <ul className="list">{liste.map((b) => <li key={b.id}><BelegEintrag b={b} /></li>)}</ul>
        </section>
      ))}
      {belege.length >= anzahl && <button className="btn justify-self-start" onClick={() => setAnzahl(anzahl + 300)}>Ältere Belege laden</button>}
    </Seite>
  );
}

export function BelegEintrag({ b }: { b: BelegZeile }) {
  const { konten, personen } = useHaushalt();
  const opts = topfOptionen(konten, personen);
  const toepfe = b.toepfe.map((t) => opts.find((o) => o.id === t)?.label ?? konten.find((k) => k.id === t)?.name).filter(Boolean);
  const plus = Object.entries(b.wirkung).find(([, v]) => v > 0.005);
  const vorschuss = plus && personen.find((x) => x.id === plus[0]);
  return (
    <a href={`#/belege/${b.id}`} className="row">
      <LadenMarke name={b.titel} chain={b.chain_key} />
      <span className="zt">
        <span className="flex items-center flex-wrap gap-x-2"><b className="break-words min-w-0">{b.titel}</b>{b.kind === "refund" && <span className="schild schild-ok">Gutschrift</span>}</span>
        <small>{[kurzDatum(b.datum), b.kategorie, toepfe.join(", ")].filter(Boolean).join(" · ")}</small>
      </span>
      <span className="zahl">
        <b>{b.currency !== "CHF" ? `${b.currency} ` : ""}{geld(b.total)}</b>
        {vorschuss && (
          <small title={`${vorschuss.display_name} hat ${geld(plus[1])} für andere bezahlt`}>{vorschuss.display_name} +{geld(plus[1])}</small>
        )}
      </span>
    </a>
  );
}

/** Anfangsbuchstabe in der Farbe der Kette, sonst ein Beleg. Der Name steht immer daneben. */
export function LadenMarke({ name, chain, gross }: { name: string; chain: string | null; gross?: boolean }) {
  const f = chain ? LADEN_FARBE[chain] : undefined;
  return <span className={`laden-marke ${gross ? "gross" : ""}`} aria-hidden="true" style={f ? { background: f, color: "#FFFFFF" } : undefined}>{chain ? name.slice(0, 1).toUpperCase() : <Icon name="beleg" />}</span>;
}
