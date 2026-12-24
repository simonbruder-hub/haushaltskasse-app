import { useState } from "react";
import { db, useQuery } from "../db/client";
import { datum, geld, heute, zahl } from "../lib/format";
import { DAUERAUFTRAG_ART, dauerauftragBeenden, dauerauftragLoeschen, dauerauftragSpeichern, ueberweisungSpeichern } from "../lib/budget";
import { useHaushalt } from "../lib/haushalt";
import { Abschnitt, Feld, Leer, LoeschKnopf, Seg, Sheet, Skelett, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { KontoSelect, Neu } from "./bausteine";

/** Daueraufträge (Kontenplan: wohin das Geld jeden Monat fliesst) und einmalige Überweisungen */
interface Auftrag {
  id: string; from_account_id: string | null; von: string | null; to_account_id: string; nach: string; amount: string; day_of_month: number; kind: string;
  valid_from: string; valid_to: string | null; note: string | null; gebucht: number; laeuft: boolean;
}
const ARTEN: [string, string][] = [["deposit", "Einzahlung"], ["saving", "Sparen"], ["income", "Einnahme"]];

export function Dauerauftraege() {
  const { household } = useHaushalt();
  const [offen, setOffen] = useState<Auftrag | "neu" | null>(null);
  const [einmalig, setEinmalig] = useState(false);
  const liste = useQuery<Auftrag>(
    `select s.id, s.from_account_id, fa.name as von, s.to_account_id, ta.name as nach, s.amount::text, s.day_of_month, s.kind::text, s.valid_from::text, s.valid_to::text, s.note,
            (select count(*)::int from transfer t where t.standing_order_id = s.id) as gebucht,
            (s.valid_to is null or s.valid_to >= $2::date) as laeuft
       from standing_order s left join account fa on fa.id = s.from_account_id join account ta on ta.id = s.to_account_id
      where s.household_id = $1 order by (s.valid_to is null or s.valid_to >= $2::date) desc, s.day_of_month, ta.name`, [household, heute()]);
  const monat = (liste ?? []).filter((a) => a.laeuft).reduce((s, a) => s + Number(a.amount), 0);
  const neu = <Neu text="Dauerauftrag" onClick={() => setOffen("neu")} />;
  return (
    <div className="spalten">
      {!liste ? <Skelett zeilen={4} />
        : !liste.length ? <Abschnitt titel="Daueraufträge"><Leer icon="ausgleich" titel="Noch kein Dauerauftrag" text="Trage ein, was jeden Monat von einem Konto auf ein anderes geht, zum Beispiel 500 aufs Sparkonto. Die App bucht es selbst und weiss so, wie viel ihr spart.">{neu}</Leer></Abschnitt>
        : (
          <Abschnitt titel="Daueraufträge" text="Die App bucht jeden selbst, sobald er fällig ist, auch auf zwei Geräten nur einmal." aktion={neu}>
            <ul className="list" aria-label="Daueraufträge">
              {liste.map((a) => (
                <li key={a.id} aria-label={`${a.von ?? "Von aussen"} nach ${a.nach}`}>
                  <button type="button" className="row" onClick={() => setOffen(a)}>
                    <span className="zt">
                      <b><VonNach von={a.von} nach={a.nach} /></b>
                      <small>am {a.day_of_month}. · {DAUERAUFTRAG_ART[a.kind] ?? a.kind}{a.laeuft ? "" : ` · beendet ${datum(a.valid_to!)}`}{a.gebucht ? ` · ${a.gebucht}-mal gebucht` : ""}</small>
                    </span>
                    <b className="num">{geld(a.amount)}</b>
                  </button>
                </li>
              ))}
            </ul>
            <p className="flex justify-between gap-4 text-fein text-ink2" data-testid="dauer-summe"><span>Zusammen pro Monat</span><b className="num">CHF {geld(monat)}</b></p>
          </Abschnitt>
        )}
      <Abschnitt titel="Letzte Überweisungen" aktion={<Neu ruhig text="Überweisung" onClick={() => setEinmalig(true)} />}><Letzte /></Abschnitt>
      <Sheet offen={offen !== null} onClose={() => setOffen(null)} titel={offen === "neu" ? "Neuer Dauerauftrag" : "Dauerauftrag bearbeiten"}>
        <AuftragFormular a={offen === "neu" ? null : offen} schliessen={() => setOffen(null)} />
      </Sheet>
      <Sheet offen={einmalig} onClose={() => setEinmalig(false)} titel="Überweisung erfassen"><UeberweisungFormular schliessen={() => setEinmalig(false)} /></Sheet>
    </div>
  );
}

const VonNach = ({ von, nach }: { von: string | null; nach: string }) =>
  <>{von ?? "Von aussen"} <Icon name="pfeil" size={16} className="inline -mt-0.5 text-muted" /><span className="unsichtbar">nach</span> {nach}</>;

function Letzte() {
  const { household } = useHaushalt();
  const t = useQuery<{ id: string; transfer_date: string; amount: string; von: string | null; nach: string; kind: string; auto: boolean }>(
    `select t.id, t.transfer_date::text, t.amount::text, fa.name as von, ta.name as nach, t.kind::text, t.standing_order_id is not null as auto
       from transfer t left join account fa on fa.id = t.from_account_id join account ta on ta.id = t.to_account_id
      where t.household_id = $1 and t.kind <> 'settlement' order by t.transfer_date desc, t.created_at desc limit 8`, [household]);
  if (!t?.length) return <p className="hinweis">Noch keine. Mit «Überweisung» hältst du fest, was einmalig von einem Konto aufs andere ging.</p>;
  return (
    <ul className="list" aria-label="Letzte Überweisungen">
      {t.map((x) => (
        <li key={x.id} className="row eng">
          <span className="zt"><b><VonNach von={x.von} nach={x.nach} /></b><small>{datum(x.transfer_date)} · {x.auto ? "Dauerauftrag" : DAUERAUFTRAG_ART[x.kind] ?? x.kind}</small></span>
          <span className="num">{geld(x.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

function AuftragFormular({ a, schliessen }: { a: Auftrag | null; schliessen: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [von, setVon] = useState<string | null>(a?.from_account_id ?? null);
  const [nach, setNach] = useState<string | null>(a?.to_account_id ?? null);
  const [betrag, setBetrag] = useState(a ? String(Number(a.amount)) : "");
  const [tag, setTag] = useState(String(a?.day_of_month ?? 25));
  const [art, setArt] = useState(a?.kind ?? "deposit");
  const [ab, setAb] = useState(a?.valid_from ?? heute().slice(0, 8) + "01");
  const [bis, setBis] = useState(a?.valid_to ?? "");
  const [notiz, setNotiz] = useState(a?.note ?? "");
  const [busy, setBusy] = useState(false);
  const speichern = async () => {
    setBusy(true);
    const ok = await aktion(async () => dauerauftragSpeichern(await db(), { id: a?.id, household, von, nach: nach ?? "", betrag: zahl(betrag), tag: zahl(tag), art, ab, bis: bis || null, notiz }), "Dauerauftrag gespeichert");
    setBusy(false);
    if (ok) schliessen();
  };
  return (
    <div className="grid gap-6">
      <Feld gruppe label="Von" hinweis="«Von aussen» gilt für Geld, das neu dazukommt, zum Beispiel den Lohn."><KontoSelect label="Von" wert={von} onChange={setVon} leer="Von aussen (Lohn, Zulage)" /></Feld>
      <Feld gruppe label="Nach"><KontoSelect label="Nach" wert={nach} onChange={setNach} /></Feld>
      <div className="paar">
        <Feld label="Betrag (CHF)"><input className="input mono" inputMode="decimal" value={betrag} placeholder="500" onChange={(e) => setBetrag(e.target.value)} /></Feld>
        <Feld label="Tag im Monat (1 bis 28)"><input className="input mono" inputMode="numeric" value={tag} onChange={(e) => setTag(e.target.value)} /></Feld>
      </div>
      <Feld gruppe label="Art"><Seg label="Art" wert={art} onChange={setArt} optionen={ARTEN} /></Feld>
      <div className="paar">
        <Feld label="Ab" hinweis="Frühere Monate bucht die App nach."><input className="input" type="date" value={ab} onChange={(e) => setAb(e.target.value)} /></Feld>
        <Feld label="Bis, freiwillig"><input className="input" type="date" value={bis} onChange={(e) => setBis(e.target.value)} /></Feld>
      </div>
      <Feld label="Notiz, freiwillig"><input className="input" value={notiz} onChange={(e) => setNotiz(e.target.value)} /></Feld>
      <button className="btn btn-primary btn-big" disabled={busy || !nach || !betrag.trim()} onClick={speichern}>Speichern</button>
      {a && a.laeuft && a.gebucht > 0 && (
        <button className="btn justify-self-start" onClick={async () => { if (await aktion(async () => dauerauftragBeenden(await db(), a.id, heute()), "Dauerauftrag beendet")) schliessen(); }}>
          <Icon name="haken" />Dauerauftrag beenden</button>
      )}
      {a && a.gebucht === 0 && <LoeschKnopf text="Dauerauftrag löschen" onJa={async () => { if (await aktion(async () => dauerauftragLoeschen(await db(), a.id), "Dauerauftrag gelöscht")) schliessen(); }} />}
      {a && a.gebucht > 0 && <p className="hinweis">Schon Gebuchtes bleibt bestehen. Ein Dauerauftrag mit Buchungen lässt sich nur beenden, nicht löschen.</p>}
    </div>
  );
}

function UeberweisungFormular({ schliessen }: { schliessen: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [von, setVon] = useState<string | null>(null);
  const [nach, setNach] = useState<string | null>(null);
  const [betrag, setBetrag] = useState("");
  const [tag, setTag] = useState(heute());
  const [art, setArt] = useState("saving");
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-6">
      <Feld gruppe label="Von"><KontoSelect label="Von" wert={von} onChange={setVon} leer="Von aussen (Lohn, Zulage)" /></Feld>
      <Feld gruppe label="Nach"><KontoSelect label="Nach" wert={nach} onChange={setNach} /></Feld>
      <div className="paar">
        <Feld label="Betrag (CHF)"><input className="input mono" inputMode="decimal" value={betrag} onChange={(e) => setBetrag(e.target.value)} /></Feld>
        <Feld label="Datum"><input className="input" type="date" value={tag} onChange={(e) => setTag(e.target.value)} /></Feld>
      </div>
      <Feld gruppe label="Art"><Seg label="Art" wert={art} onChange={setArt} optionen={ARTEN} /></Feld>
      <button className="btn btn-primary btn-big" disabled={busy || !nach || !betrag.trim()} onClick={async () => {
        setBusy(true);
        const ok = await aktion(async () => ueberweisungSpeichern(await db(), { household, von, nach: nach ?? "", betrag: zahl(betrag), datum: tag, art }), "Überweisung gespeichert");
        setBusy(false);
        if (ok) schliessen();
      }}>Speichern</button>
    </div>
  );
}
