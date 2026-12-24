import { useEffect, useState } from "react";
import { db, useQuery } from "../db/client";
import { dateiLaden } from "../scan/dateien";
import { kostenText, modellName } from "../scan/ki";
import { datum, ganz, geld } from "../lib/format";
import { BELEG_ART, belegLoeschen } from "../lib/belege";
import { topfOptionen } from "../lib/auswahl";
import { useHaushalt } from "../lib/haushalt";
import { go } from "../lib/router";
import { Abschnitt, Avatar, farbe, Leer, LoeschKnopf, Seite, Sheet, Skelett, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { LadenMarke } from "./Belege";

export const ZAHLART_TEXT: Record<string, string> = {
  cash: "Bar", debit_card: "Debitkarte", credit_card: "Kreditkarte", twint: "Twint", bank_transfer: "Überweisung", ebill: "eBill",
  voucher: "Gutschein", gift_card: "Geschenkkarte", loyalty_points: "Punkte", reka: "Reka", lunch_check: "Lunch-Check", other: "Andere",
};

interface Kopf { id: string; kind: "purchase" | "bill" | "refund"; datum: string; total: number; total_chf: number; currency: string; kurs: number;
  notes: string | null; topf: string; laden: string | null; chain_key: string | null; erfasst: string; geaendert: string;
  quelle: string; sha: string | null; mime: string | null }
interface Pos { id: string; raw_text: string; betrag: number; rabatt: number; topf: string; kategorie: string | null }
interface Zahl { id: string; kind: string; betrag: number; label: string | null; konto: string | null; mittel: string | null }
interface Eff { person_id: string; paid: number; share: number; effect: number }

export function BelegDetail({ id }: { id: string }) {
  const { konten, personen } = useHaushalt();
  const aktion = useAktion();
  const kopf = useQuery<Kopf>(`select h.id, h.kind, h.booking_date::text as datum, h.total_amount::float8 as total, h.total_amount_base::float8 as total_chf,
      h.currency, h.fx_rate::float8 as kurs, h.notes, h.default_cost_account_id as topf, m.name as laden, m.chain_key,
      h.created_at::text as erfasst, h.updated_at::text as geaendert, h.source_channel::text as quelle, a.sha256 as sha, a.mime_type as mime
    from transaction_header h left join merchant m on m.id = h.merchant_id left join attachment a on a.id = h.receipt_attachment_id
   where h.id = $1 and h.deleted_at is null`, [id]);
  const pos = useQuery<Pos>(`select l.id, l.raw_text, l.final_price::float8 as betrag, l.item_discount::float8 as rabatt,
      coalesce(l.cost_account_id, h.default_cost_account_id) as topf, c.name as kategorie
    from line_item l join transaction_header h on h.id = l.transaction_id left join category c on c.id = l.category_id
    where l.transaction_id = $1 order by l.position`, [id]);
  const zahlungen = useQuery<Zahl>(`select tp.id, tp.kind, tp.amount::float8 as betrag, tp.label, a.name as konto, pm.label as mittel
    from transaction_payment tp left join account a on a.id = tp.account_id left join payment_method pm on pm.id = tp.payment_method_id
    where tp.transaction_id = $1 order by tp.position`, [id]);
  const eff = useQuery<Eff>(`select person_id, paid::float8 as paid, share::float8 as share, effect::float8 as effect from v_txn_effect where transaction_id = $1`, [id]);

  if (!kopf || !pos || !zahlungen || !eff) return <Seite titel="Beleg" zurueck="belege"><Skelett zeilen={6} /></Seite>;
  const h = kopf[0];
  if (!h) return <Seite titel="Nicht gefunden" zurueck="belege"><Leer icon="beleg" titel="Diesen Beleg gibt es nicht mehr" /></Seite>;

  const opts = topfOptionen(konten, personen);
  const topf = (tid: string) => opts.find((o) => o.id === tid)?.label ?? konten.find((k) => k.id === tid)?.name;
  const erwachsene = personen.filter((p) => p.role === "adult");
  const plus = eff.find((e) => e.effect > 0.005), minus = eff.find((e) => e.effect < -0.005);
  const name = (pid?: string) => personen.find((p) => p.id === pid)?.display_name ?? "jemand";
  const titel = h.laden ?? pos[0]?.raw_text ?? BELEG_ART[h.kind];
  const zurueck = h.kind === "refund";
  const zeit = (v: string) => new Date(v).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" });

  return (
    <Seite eyebrow={`${BELEG_ART[h.kind]} · ${datum(h.datum)}`} titel={titel} zurueck="belege"
      aktion={<a href={`#/erfassen/${h.id}`} className="btn"><Icon name="stift" />Bearbeiten</a>}>
      <div className="spalten gleich">
        <div className="spalte">
          <section className="card p-6 grid gap-6">
            <div className="flex items-center gap-4">
              <LadenMarke name={titel} chain={h.chain_key} gross />
              <div className="grid gap-1 min-w-0">
                <span className="text-fein text-muted">{zurueck ? "Geld zurück" : "Total"}</span>
                <span className="betrag text-t3">{h.currency} {geld(Math.abs(h.total))}</span>
                {h.currency !== "CHF" && <span className="hinweis">≈ CHF {geld(Math.abs(h.total_chf))}, Kurs {h.kurs.toLocaleString("de-CH", { maximumFractionDigits: 4 })}</span>}
              </div>
            </div>
            <ul className="list">
              {erwachsene.map((p) => {
                const e = eff.find((x) => x.person_id === p.id);
                return (
                  <li key={p.id} className="row">
                    <Avatar name={p.display_name} color={farbe(p)} />
                    <span className="zt"><b>{p.display_name}</b><small>{zurueck ? "erhalten" : "bezahlt"} {geld(Math.abs(e?.paid ?? 0))}</small></span>
                    <span className="zahl"><small>trägt</small><b>{geld(Math.abs(e?.share ?? 0))}</b></span>
                  </li>
                );
              })}
            </ul>
            <p className="text-fein">
              {plus && minus
                ? <>Aus diesem Beleg schuldet <b>{name(minus.person_id)}</b> {name(plus.person_id)} <b className="num">CHF {geld(plus.effect)}</b>.</>
                : "Dieser Beleg verändert den Ausgleich nicht."}
            </p>
          </section>

          <Abschnitt titel={zurueck ? "Zurück auf" : "Bezahlt mit"}>
            <ul className="list">
              {zahlungen.map((z) => (
                <li key={z.id} className="row">
                  <span className="k-ico small k-privat"><Icon name={z.konto ? "karte" : "geschenk"} /></span>
                  <span className="zt"><b>{z.konto ?? z.label ?? ZAHLART_TEXT[z.kind]}</b><small>{z.mittel ?? ZAHLART_TEXT[z.kind] ?? z.kind}{!z.konto ? ", zählt für beide nach Anteil" : ""}</small></span>
                  <span className="num">{geld(Math.abs(z.betrag))}</span>
                </li>
              ))}
            </ul>
          </Abschnitt>
          {h.notes && <Abschnitt titel="Notiz"><p className="whitespace-pre-line">{h.notes}</p></Abschnitt>}
        </div>

        <div className="spalte">
          <Abschnitt titel={pos.length === 1 ? "Position" : `${pos.length} Positionen`}>
            <ul className="list">
              {pos.map((l) => (
                <li key={l.id} className="row">
                  <span className="zt"><b>{l.raw_text}</b><small>{[l.kategorie, topf(l.topf)].filter(Boolean).join(" · ")}{l.rabatt > 0 && <> · <span className="text-gut">Rabatt {geld(l.rabatt)}</span></>}</small></span>
                  <span className="num">{geld(l.betrag)}</span>
                </li>
              ))}
            </ul>
          </Abschnitt>
          {h.sha && <BelegFoto sha={h.sha} mime={h.mime ?? "image/jpeg"} />}
          <div className="grid gap-4">
            <p className="hinweis"><ScanInfo id={h.id} />{h.quelle === "receipt_image" ? "Gescannt" : h.quelle === "receipt_pdf" ? "Aus PDF gelesen" : "Erfasst"} am {zeit(h.erfasst)}{h.geaendert !== h.erfasst ? `, geändert am ${zeit(h.geaendert)}` : ""}.</p>
            <LoeschKnopf text="Beleg löschen" folge="Der Ausgleich wird danach neu berechnet."
              onJa={async () => { if (await aktion(async () => belegLoeschen(await db(), h.id), "Beleg gelöscht")) go("belege"); }} />
          </div>
        </div>
      </div>
    </Seite>
  );
}

/** Foto oder PDF des Belegs: liegt nur auf dem Gerät, das ihn gescannt hat */
function BelegFoto({ sha, mime }: { sha: string; mime: string }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const [gross, setGross] = useState(false);
  useEffect(() => {
    let weg: string | null = null;
    dateiLaden(sha).then((b) => { if (b) { weg = URL.createObjectURL(b); setUrl(weg); } else setUrl(null); }).catch(() => setUrl(null));
    return () => { if (weg) URL.revokeObjectURL(weg); };
  }, [sha]);
  if (url === undefined) return null;
  if (url === null) return <p className="flex items-center gap-3 text-fein text-muted"><Icon name="kamera" className="flex-none" />Das Belegfoto liegt auf dem Gerät, das ihn gescannt hat.</p>;
  if (mime === "application/pdf") return <a href={url} target="_blank" rel="noreferrer" className="btn justify-self-start"><Icon name="datei" />PDF des Belegs öffnen</a>;
  return (
    <>
      <button className="kachel" onClick={() => setGross(true)}>
        <img src={url} alt="" className="w-14 h-18 object-cover object-top rounded-lg" />
        <span className="zt"><b>Belegfoto</b><small>Gross anzeigen</small></span>
      </button>
      <Sheet offen={gross} onClose={() => setGross(false)} titel="Belegfoto"><img src={url} alt="Belegfoto gross" className="w-full rounded-xl" /></Sheet>
    </>
  );
}

/** Wie der Beleg gelesen wurde: Modell, Tokens, Kosten (nur auf dem Gerät, das gescannt hat) */
function ScanInfo({ id }: { id: string }) {
  const j = useQuery<{ model: string | null; tokens_in: number | null; tokens_out: number | null; cost_usd: string | null; fehler: number }>(
    `select model, tokens_in, tokens_out, cost_usd::text, cardinality(validation_errors) as fehler from scan_job where transaction_id = $1 order by created_at desc limit 1`, [id])?.[0];
  if (!j?.model) return null;
  const kosten = kostenText(j.cost_usd);
  const zahl = (n: number | null) => (n == null ? "?" : ganz(n));
  return (
    <span data-testid="scan-info">Gelesen mit {modellName(j.model)}{j.tokens_in != null && <>, {zahl(j.tokens_in)} Tokens rein, {zahl(j.tokens_out)} raus</>}{kosten && <>, {kosten}</>}
      {j.fehler > 0 && <>, {j.fehler} {j.fehler === 1 ? "Abweichung" : "Abweichungen"} beim Prüfen</>}. </span>
  );
}
