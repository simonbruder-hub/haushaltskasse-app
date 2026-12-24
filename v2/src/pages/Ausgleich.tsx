import { useState } from "react";
import { db, useQuery } from "../db/client";
import { geld, heute, kurzDatum, zahl } from "../lib/format";
import { ausgleichBuchen, ueberweisungLoeschen } from "../lib/belege";
import { useHaushalt } from "../lib/haushalt";
import { go } from "../lib/router";
import { Abschnitt, Avatar, farbe, Feld, Leer, LoeschKnopf, Seg, Seite, Sheet, Skelett, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { LadenMarke } from "./Belege";

interface Stand { person_id: string; display_name: string; paid_total: number; my_share: number; transfers_net: number; balance: number }
interface Eintrag { art: "beleg" | "transfer"; id: string; datum: string; wirkung: number; titel: string; chain_key: string | null; notiz: string | null;
  betrag: number; von: string | null; an: string | null; stand: number }

export const SALDO_SQL = `select person_id, display_name, paid_total::float8 as paid_total, my_share::float8 as my_share,
  transfers_net::float8 as transfers_net, balance::float8 as balance from v_settlement_balance where household_id = $1 order by display_name`;

/** Wer schuldet wem? (bei zwei Personen genau eine Zahlung) */
export function schuld(stand: Stand[]) {
  const schuldner = [...stand].filter((s) => s.balance < -0.004).sort((a, b) => a.balance - b.balance)[0];
  const glaeubiger = [...stand].filter((s) => s.balance > 0.004).sort((a, b) => b.balance - a.balance)[0];
  if (!schuldner || !glaeubiger) return null;
  return { von: schuldner, an: glaeubiger, betrag: Math.min(-schuldner.balance, glaeubiger.balance) };
}

const mitZeichen = (v: number) => (v > 0.004 ? "+" : "") + geld(v);
const art = (titel?: string) => (titel === "settlement" ? "Ausgleichszahlung" : "Überweisung");

export function Ausgleich() {
  const { household, personen, ich } = useHaushalt();
  const aktion = useAktion();
  const stand = useQuery<Stand>(SALDO_SQL, [household]);
  const erwachsene = personen.filter((p) => p.role === "adult" && !p.archived_at);
  const sicht = erwachsene.find((p) => p.id === ich) ?? erwachsene[0];
  const verlauf = useQuery<Eintrag>(`
    with ein as (
      select 'beleg'::text as art, h.id, h.booking_date as datum, h.created_at, e.effect::float8 as wirkung,
             coalesce(m.name, (select l.raw_text from line_item l where l.transaction_id = h.id order by l.position limit 1), 'Beleg') as titel,
             m.chain_key, h.notes as notiz, h.total_amount::float8 as betrag, null::text as von, null::text as an
        from v_txn_effect e join transaction_header h on h.id = e.transaction_id left join merchant m on m.id = h.merchant_id
       where e.household_id = $1 and e.person_id = $2
      union all
      select 'transfer', t.id, t.transfer_date, t.created_at,
             ((select coalesce(sum(o.share), 0) from account_owner o where o.account_id = t.from_account_id and o.person_id = $2)
            - (select coalesce(sum(o.share), 0) from account_owner o where o.account_id = t.to_account_id and o.person_id = $2))::float8 * t.amount::float8,
             t.kind::text, null, t.note, t.amount::float8, fa.name, ta.name
        from transfer t join account fa on fa.id = t.from_account_id join account ta on ta.id = t.to_account_id
       where t.household_id = $1)
    select art, id, datum::text, wirkung, titel, chain_key, notiz, betrag, von, an,
           sum(wirkung) over (order by datum, created_at, id rows unbounded preceding) as stand
      from ein where abs(wirkung) >= 0.005 order by datum desc, created_at desc, id desc`, [household, sicht?.id]);
  const [erfassen, setErfassen] = useState(false);
  const [anzahl, setAnzahl] = useState(30);
  const [gewaehlt, setGewaehlt] = useState<Eintrag | null>(null);
  const person = (id: string) => personen.find((p) => p.id === id) ?? {};

  if (!stand) return <Seite titel="Ausgleich" zurueck="mehr" reiter><Skelett zeilen={6} /></Seite>;
  const s = schuld(stand);
  return (
    <Seite titel="Ausgleich" zurueck="mehr" reiter>
      <div className="spalten gleich">
        <div className="spalte">
          <section className="card stand">
            {s ? (
              <>
                <div className="flex items-center gap-3">
                  <span className="avatars"><Avatar name={s.von.display_name} color={farbe(person(s.von.person_id))} size={40} /><Avatar name={s.an.display_name} color={farbe(person(s.an.person_id))} size={40} /></span>
                  <p data-testid="saldo-text"><b>{s.von.display_name}</b> schuldet <b>{s.an.display_name}</b></p>
                </div>
                <p className="betrag stand-zahl" data-testid="saldo-betrag"><span>CHF</span> {geld(s.betrag)}</p>
                <button className="btn btn-primary justify-self-start" onClick={() => setErfassen(true)}>Ausgleich erfassen</button>
              </>
            ) : (
              <>
                <p className="betrag stand-zahl" data-testid="saldo-text">Ihr seid quitt</p>
                <p className="text-fein text-ink2 max-w-[44ch]">Bezahlt jemand privat für Gemeinsames, steht hier, wer wem wie viel schuldet.</p>
              </>
            )}
          </section>

          <Abschnitt titel="So setzt sich das zusammen">
            <table className="tafel">
              <thead><tr><th scope="col"><span className="unsichtbar">Person</span></th><th scope="col">bezahlt</th><th scope="col">getragen</th><th scope="col">Saldo</th></tr></thead>
              <tbody>
                {stand.map((r) => (
                  <tr key={r.person_id}>
                    <th scope="row"><span className="flex items-center gap-2"><Avatar name={r.display_name} color={farbe(person(r.person_id))} size={28} />{r.display_name}</span></th>
                    <td>{geld(r.paid_total + r.transfers_net)}</td>
                    <td>{geld(r.my_share)}</td>
                    <td><b>{mitZeichen(r.balance)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hinweis">Gemeinsames tragt ihr je zur Hälfte, Persönliches trägt jede Person selbst. Gutscheine und Punkte zählen für beide nach Anteil.{stand.some((r) => Math.abs(r.transfers_net) > 0.004) && " «bezahlt» enthält auch Ausgleichszahlungen und Einzahlungen auf gemeinsame Konten."}</p>
          </Abschnitt>
        </div>

        <Abschnitt titel="Verlauf" text={sicht && verlauf?.length ? `Aus Sicht von ${sicht.display_name}` : undefined}>
          {!verlauf ? <Skelett /> : !verlauf.length ? <Leer icon="ausgleich" titel="Noch nichts auszugleichen" text="Belege, die jemand privat für Gemeinsames bezahlt, erscheinen hier." /> : (
            <ul className="list">
              {verlauf.slice(0, anzahl).map((e) => (
                <li key={e.art + e.id}>
                  <button className="row" onClick={() => e.art === "beleg" ? go(`belege/${e.id}`) : setGewaehlt(e)}>
                    {e.art === "beleg" ? <LadenMarke name={e.titel} chain={e.chain_key} /> : <span className="k-ico k-leben"><Icon name="ausgleich" /></span>}
                    <span className="zt">
                      <b>{e.art === "beleg" ? e.titel : art(e.titel)}</b>
                      <small>{[kurzDatum(e.datum), e.art === "transfer" && `von ${e.von} an ${e.an}`, e.art === "transfer" && e.notiz].filter(Boolean).join(" · ")}</small>
                    </span>
                    <span className="zahl"><b>{mitZeichen(e.wirkung)}</b><small>Stand {geld(e.stand)}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {verlauf && verlauf.length > anzahl && <button className="btn justify-self-start" onClick={() => setAnzahl(anzahl + 50)}>Mehr anzeigen</button>}
        </Abschnitt>
      </div>

      <Sheet offen={erfassen} onClose={() => setErfassen(false)} titel="Ausgleich erfassen"><AusgleichErfassen fertig={() => setErfassen(false)} vorschlag={s} /></Sheet>
      {gewaehlt && (
        <Sheet offen onClose={() => setGewaehlt(null)} titel={art(gewaehlt.titel)}>
          <div className="grid gap-6">
            <div className="grid gap-2">
              <p className="betrag text-t3">CHF {geld(gewaehlt.betrag)}</p>
              <p>von {gewaehlt.von} an {gewaehlt.an}</p>
              <p className="hinweis">{kurzDatum(gewaehlt.datum)}{gewaehlt.notiz ? ` · ${gewaehlt.notiz}` : ""}</p>
            </div>
            <LoeschKnopf text="Zahlung löschen" folge="Der Saldo wird danach neu berechnet."
              onJa={async () => { if (await aktion(async () => ueberweisungLoeschen(await db(), gewaehlt.id), "Zahlung gelöscht")) setGewaehlt(null); }} />
          </div>
        </Sheet>
      )}
    </Seite>
  );
}

function AusgleichErfassen({ fertig, vorschlag }: { fertig: () => void; vorschlag: ReturnType<typeof schuld> }) {
  const { household, personen } = useHaushalt();
  const aktion = useAktion();
  const erwachsene = personen.filter((p) => p.role === "adult" && !p.archived_at);
  const optionen = erwachsene.map((p) => [p.id, p.display_name] as [string, string]);
  const [von, setVon] = useState(vorschlag?.von.person_id ?? erwachsene[0]?.id ?? "");
  const [an, setAn] = useState(vorschlag?.an.person_id ?? erwachsene[1]?.id ?? "");
  const [betrag, setBetrag] = useState(vorschlag ? vorschlag.betrag.toFixed(2) : "");
  const [datum, setDatum] = useState(heute());
  const [mittel, setMittel] = useState("Twint");
  const buchen = async () => {
    if (await aktion(async () => {
      if (von === an) throw new Error("Bitte zwei verschiedene Personen wählen.");
      await ausgleichBuchen(await db(), { household, von, an, betrag: zahl(betrag), datum, mittel });
    }, "Ausgleich gebucht")) fertig();
  };
  return (
    <form className="grid gap-6" onSubmit={(e) => { e.preventDefault(); buchen(); }}>
      <Feld gruppe label="Wer zahlt" hinweis={erwachsene.length <= 2 ? `an ${erwachsene.find((p) => p.id === an)?.display_name}` : undefined}>
        <Seg label="Wer zahlt" wert={von} optionen={optionen} onChange={(v) => { setVon(v); if (v === an) setAn(erwachsene.find((p) => p.id !== v)?.id ?? ""); }} />
      </Feld>
      {erwachsene.length > 2 && <Feld gruppe label="An wen"><Seg label="An wen" wert={an} optionen={optionen.filter(([v]) => v !== von)} onChange={setAn} /></Feld>}
      <Feld label="Betrag (CHF)"><input className="input mono" inputMode="decimal" value={betrag} onChange={(e) => setBetrag(e.target.value)} /></Feld>
      <div className="grid grid-cols-2 gap-4">
        <Feld label="Datum"><input className="input" type="date" value={datum} onChange={(e) => setDatum(e.target.value || heute())} /></Feld>
        <Feld label="Wie"><select className="input" value={mittel} onChange={(e) => setMittel(e.target.value)}>{["Twint", "Überweisung", "Bar"].map((t) => <option key={t}>{t}</option>)}</select></Feld>
      </div>
      <p className="hinweis">Die App bucht nur die Zahlung zwischen euren Privatkonten. Das Geld überweist du wie gewohnt mit Twint oder E-Banking.</p>
      <button className="btn btn-primary btn-big justify-self-start" disabled={zahl(betrag) <= 0 || !von || !an}>Ausgleich buchen</button>
    </form>
  );
}
