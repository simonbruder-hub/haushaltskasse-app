import { useState, type CSSProperties } from "react";
import { db, useQuery } from "../db/client";
import { geld, heute, kurzDatum, zahl } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { ladenAnlegen, type Einheit } from "../lib/belege";
import { alarmText, packungText, proEinheit, regalpreisSpeichern, type Alarm } from "../lib/preise";
import { LadenMarke } from "../pages/Belege";
import { LadenWahl, type LadenAuswahl } from "./Auswahl";
import { Feld, Schalter, Skelett, useAktion } from "./kit";
import { Icon } from "./Icon";

/** Bausteine für Produkte und Preise (M4) */

interface PreisZeile {
  merchant_id: string; laden: string; chain_key: string | null; merchant_product_id: string | null; artikel: string | null; ean: string | null;
  unit_size: string | null; unit_type: Einheit | null; pack_count: number | null; beobachtet: string; quelle: string;
  packungspreis: string; normalpreis: string; aktion: boolean; pro_einheit: string | null; alt: boolean; guenstigster: boolean;
}

/** Aktueller Preis pro Laden und Packung, der tiefste pro Einheit zuerst */
export function PreisVergleich({ produktId, vergleich }: { produktId: string; vergleich: string }) {
  const { household } = useHaushalt();
  const zeilen = useQuery<PreisZeile>(
    `select p.merchant_id, p.laden, m.chain_key, p.merchant_product_id, p.artikel, p.ean, p.unit_size::text, p.unit_type::text, p.pack_count,
            p.beobachtet::text, p.quelle::text, p.packungspreis::text, p.normalpreis::text, p.aktion, p.pro_einheit::text, p.alt, p.guenstigster
       from produkt_preise($1, $2, $3) p join merchant m on m.id = p.merchant_id`, [household, produktId, heute()]);
  if (!zeilen) return <Skelett zeilen={3} />;
  if (!zeilen.length) return <p className="text-fein text-muted">Noch kein Preis. Preise kommen aus gescannten Belegen oder vom Regal, wenn du im Laden einen Strichcode scannst.</p>;
  return (
    <ul className="list" aria-label="Preise pro Laden">
      {zeilen.map((z) => {
        const packung = z.unit_size != null && z.unit_type ? packungText({ groesse: Number(z.unit_size), einheit: z.unit_type, anzahl: z.pack_count ?? 1 }) : null;
        return (
          <li key={`${z.merchant_id}-${z.merchant_product_id}`} className="row" aria-label={z.laden}>
            <LadenMarke name={z.laden} chain={z.chain_key} />
            <span className="zt">
              <span className="flex flex-wrap items-center gap-x-2"><b>{z.laden}</b>{z.guenstigster && <span className="schild schild-ok">günstigster</span>}</span>
              <small>{[packung, kurzDatum(z.beobachtet), z.quelle === "ean_live_check" ? "Regal" : "Beleg", z.aktion ? `statt ${geld(z.normalpreis)}` : null, z.alt ? "älter als 60 Tage" : null].filter(Boolean).join(" · ")}</small>
            </span>
            <span className="zahl"><b>{proEinheit(z.pro_einheit, vergleich)}</b><small>{z.aktion ? "Aktion " : ""}{geld(z.packungspreis)}</small></span>
          </li>
        );
      })}
    </ul>
  );
}

/** Preisalarme, jeder lässt sich als gelesen markieren */
export function AlarmListe({ alarme, mitProdukt = true }: { alarme: Alarm[]; mitProdukt?: boolean }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  if (!alarme.length) return null;
  return (
    <ul className="list" aria-label="Preisalarme">
      {alarme.map((a) => {
        const t = alarmText(a), hoch = a.kind !== "price_drop";
        return (
          <li key={a.id} className="row" aria-label={`${t.titel}: ${a.produkt}`}>
            <span className="k-ico small" style={{ "--k": `var(--${hoch ? "rot" : "gut"})`, "--k-bg": `var(--${hoch ? "rot" : "gut"}-bg)` } as CSSProperties}>
              <Icon name={a.kind === "shrinkflation" ? "waage" : hoch ? "trend_hoch" : "trend_runter"} />
            </span>
            <a href={`#/preise/${a.master_product_id}`} className="zt text-ink no-underline">
              <b>{t.titel}{mitProdukt ? `: ${a.produkt}` : ""}</b>
              <small>{t.text}</small>
              <small>{[a.laden, kurzDatum(a.observed_on), a.seen_at ? "gelesen" : null].filter(Boolean).join(" · ")}</small>
            </a>
            {!a.seen_at && (
              <button className="icon-btn" aria-label={`${a.produkt} gelesen`} title="Als gelesen markieren"
                onClick={() => aktion(async () => { await (await db()).query(`select alarm_gelesen($1, $2, $3)`, [household, a.kind, a.source_id]); }, "Als gelesen markiert")}>
                <Icon name="haken" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Im Laden bleibt der zuletzt gewählte Laden für die nächsten Scans stehen, bis das Fenster zu ist */
const LETZTER = "haushalt-regal-laden";
const letzterLaden = (): LadenAuswahl => { try { const id = sessionStorage.getItem(LETZTER); return id ? { id } : null; } catch { return null; } };

/** Preis am Regal festhalten: Laden, Preis, Aktion (mit Normalpreis, wenn angeschrieben) */
export function RegalpreisFormular({ artikel }: { artikel: string }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [laden, setLaden] = useState<LadenAuswahl>(letzterLaden);
  const [preis, setPreis] = useState("");
  const [istAktion, setIstAktion] = useState(false);
  const [normal, setNormal] = useState("");
  const [busy, setBusy] = useState(false);
  const ladenOk = !!laden && ("id" in laden || laden.neu.trim() !== "");
  const speichern = async () => {
    setBusy(true);
    const ok = await aktion(async () => {
      const d = await db();
      const id = "id" in laden! ? laden.id : await ladenAnlegen(d, household, laden!.neu);
      await regalpreisSpeichern(d, { household, laden: id, artikel, datum: heute(), preis: zahl(preis), aktion: istAktion, normalpreis: normal ? zahl(normal) : null });
      try { sessionStorage.setItem(LETZTER, id); } catch { /* dann eben ohne Vorauswahl */ }
      setLaden({ id });
    }, "Preis gespeichert");
    setBusy(false);
    if (ok) { setPreis(""); setNormal(""); setIstAktion(false); }
  };
  return (
    <section className="card p-6 grid gap-6">
      <h2 className="text-t4">Regalpreis erfassen</h2>
      <Feld gruppe label="Laden"><LadenWahl wert={laden} onChange={setLaden} /></Feld>
      <div className="grid gap-4">
        <div className="paar items-end">
          <Feld label={istAktion ? "Aktionspreis" : "Preis"}><input className="input mono" inputMode="decimal" placeholder="0.00" value={preis} onChange={(e) => setPreis(e.target.value)} /></Feld>
          {istAktion && <Feld label="Normalpreis, falls angeschrieben"><input className="input mono" inputMode="decimal" placeholder="0.00" value={normal} onChange={(e) => setNormal(e.target.value)} /></Feld>}
        </div>
        <Schalter titel="Aktion" an={istAktion} onChange={setIstAktion} />
      </div>
      <button className="btn btn-primary" disabled={busy || !ladenOk || !(zahl(preis) > 0)} onClick={speichern}>Preis speichern</button>
    </section>
  );
}

/** Wann zuletzt gekauft und ab drei Käufen, wie lange es im Schnitt reicht */
export function Verbrauch({ produktId }: { produktId: string }) {
  const v = useQuery<{ median_interval_days: number | null; next_expected: string | null }>(
    `select median_interval_days, next_expected::text from v_consumption_cycle where master_product_id = $1`, [produktId])?.[0];
  const letzter = useQuery<{ d: string | null; n: number }>(
    `select max(h.booking_date)::text d, count(distinct h.id)::int n from line_item l join transaction_header h on h.id = l.transaction_id
      where l.master_product_id = $1 and h.status = 'confirmed' and h.deleted_at is null and l.deleted_at is null`, [produktId])?.[0];
  if (!letzter?.d) return null;
  const tage = Math.round((Date.parse(heute()) - Date.parse(letzter.d)) / 86_400_000);
  const vor = tage <= 0 ? "heute" : tage === 1 ? "gestern" : `vor ${tage} Tagen`;
  return (
    <p className="flex items-start gap-3 text-fein text-ink2" data-testid="verbrauch">
      <Icon name="kalender" className="flex-none mt-0.5" />
      <span>Zuletzt gekauft {vor}. {v?.median_interval_days != null
        ? <>Im Schnitt alle {Math.round(v.median_interval_days)} Tage{v.next_expected && (v.next_expected < heute() ? `, wieder fällig seit ${kurzDatum(v.next_expected)}` : `, wieder fällig etwa ${kurzDatum(v.next_expected)}`)}.</>
        : <>Ab drei Käufen rechnet die App aus, wie lange es reicht.</>}</span>
    </p>
  );
}
