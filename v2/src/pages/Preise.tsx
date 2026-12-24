import { useMemo, useState } from "react";
import { useQuery } from "../db/client";
import { heute, kurzDatum } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { ALARM_SQL, proEinheit, type Alarm } from "../lib/preise";
import { AlarmListe } from "../ui/Preise";
import { Abschnitt, Leer, Seite, Skelett } from "../ui/kit";
import { Icon } from "../ui/Icon";

/** Produkte und Preise: bester Preis pro Einheit, offene Preisalarme, «Preis prüfen» im Laden */
interface Zeile {
  id: string; name: string; kategorie: string | null; comparison_unit: string; laeden: number; zuletzt: string | null; bester_preis: string | null; bester_laden: string | null; alarme: number;
  alter_preis: string | null; alter_laden: string | null; alter_tag: string | null;   // nur, wenn kein Preis der letzten 60 Tage da ist
}

export function Preise() {
  const { household } = useHaushalt();
  const [suche, setSuche] = useState("");
  const produkte = useQuery<Zeile>(
    `select u.id, u.name, c.name as kategorie, u.comparison_unit::text, u.laeden, u.zuletzt::text, u.bester_preis::text, u.bester_laden, u.alarme,
            l.preis::text as alter_preis, l.laden as alter_laden, l.tag::text as alter_tag
       from produkt_uebersicht($1, $2) u left join category c on c.id = u.category_id
       left join lateral (select o.normalized_paid_base as preis, m.name as laden, o.observed_on as tag
                            from price_observation o join merchant m on m.id = o.merchant_id
                           where u.bester_preis is null and o.master_product_id = u.id and o.normalized_paid_base is not null
                           order by o.observed_on desc, o.normalized_paid_base limit 1) l on true`, [household, heute()]);
  const alarme = useQuery<Alarm>(`${ALARM_SQL} and seen_at is null order by observed_on desc limit 20`, [household]) ?? [];
  const liste = useMemo(() => {
    const q = suche.trim().toLowerCase();
    return (produkte ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || (p.kategorie ?? "").toLowerCase().includes(q));
  }, [produkte, suche]);
  const pruefen = <a href="#/preis-pruefen" className="btn btn-primary"><Icon name="strichcode" />Preis prüfen</a>;
  if (!produkte) return <Seite titel="Produkte und Preise" zurueck="mehr" reiter><Skelett zeilen={6} /></Seite>;
  if (!produkte.length) return (
    <Seite titel="Produkte und Preise" zurueck="mehr" reiter>
      <Leer icon="preis" titel="Noch keine Produkte" text="Produkte entstehen, wenn du Belege scannst oder im Laden einen Strichcode prüfst. Danach vergleicht die App die Preise der Läden.">{pruefen}</Leer>
    </Seite>
  );
  return (
    <Seite titel="Produkte und Preise" zurueck="mehr" reiter aktion={pruefen}>
      <div className={alarme.length ? "spalten" : "grid gap-8"}>
        {alarme.length > 0 && <div className="rechts"><Abschnitt titel="Preisalarme"><AlarmListe alarme={alarme} /></Abschnitt></div>}
        <div className="grid gap-4">
          <label className="suchfeld"><Icon name="suche" />
            <input className="input" type="search" aria-label="Produkt suchen" placeholder="Produkt oder Kategorie" value={suche} onChange={(e) => setSuche(e.target.value)} />
          </label>
          <ul className="list" aria-label="Produkte">
            {liste.map((p) => (
              <li key={p.id} aria-label={p.name}>
                <a href={`#/preise/${p.id}`} className="row">
                  <span className="zt">
                    <span className="flex flex-wrap items-center gap-x-2"><b>{p.name}</b>{p.alarme > 0 && <span className="schild schild-crit">{p.alarme} {p.alarme === 1 ? "Alarm" : "Alarme"}</span>}</span>
                    <small>{[p.kategorie, p.laeden ? `${p.laeden} ${p.laeden === 1 ? "Laden" : "Läden"}` : null, p.zuletzt ? `zuletzt ${kurzDatum(p.zuletzt)}` : null].filter(Boolean).join(" · ")}</small>
                  </span>
                  {p.bester_preis ? <span className="zahl"><b>{proEinheit(p.bester_preis, p.comparison_unit)}</b><small>{p.bester_laden}</small></span>
                    : p.alter_preis ? <span className="zahl text-ink2"><span>{proEinheit(p.alter_preis, p.comparison_unit)}</span><small>{p.alter_laden}, {kurzDatum(p.alter_tag!)}</small></span>
                    : <span className="text-klein text-muted">kein Preis</span>}
                </a>
              </li>
            ))}
          </ul>
          {!liste.length && <p className="text-muted">Kein Produkt passt zu «{suche.trim()}».</p>}
        </div>
      </div>
    </Seite>
  );
}
