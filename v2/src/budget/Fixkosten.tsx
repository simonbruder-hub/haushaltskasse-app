import { useState } from "react";
import { db, useQuery } from "../db/client";
import { datum, geld, heute, kurzDatum, zahl } from "../lib/format";
import { fixkostBuchen, fixkostLoeschen, fixkostSpeichern, HAEUFIGKEIT_TEXT, vertragKuendigen, vertragLoeschen, vertragSpeichern, type Haeufigkeit } from "../lib/budget";
import { useHaushalt } from "../lib/haushalt";
import { KategorieWahl, TopfChips } from "../ui/Auswahl";
import { Abschnitt, Avatar, farbe, Feld, Hinweis, Leer, LoeschKnopf, Seg, Sheet, Skelett, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { BereichSelect, Haken, KontoSelect, Neu } from "./bausteine";

/** Fixkosten (Monatsäquivalent je Topf und Person) und Verträge mit Kündigungsterminen (Blueprint §2.6) */
export interface Fix {
  id: string; name: string; life_area_id: string; bereich: string; category_id: string | null; contract_id: string | null; cost_account_id: string; topf: string;
  pay_from_account_id: string | null; amount: string; frequency: Haeufigkeit; next_due_date: string; naechste: string; spending_class: "need" | "want" | "saving";
  is_active: boolean; is_subscription: boolean; monatlich: string; jaehrlich: string;
}
export interface Vertrag {
  id: string; name: string; counterparty: string; contract_number: string | null; renewal_date: string; renewal_period_months: number; auto_renews: boolean;
  cancellation_notice_days: number; notice_to_month_end: boolean; cancelled_on: string | null; note: string | null;
  cancellation_deadline: string | null; remind_on: string | null; days_left: number | null; status: string | null;
}
export const FRIST: Record<string, [string, string]> = {
  ok: ["Läuft", ""], remind: ["Bald kündigen", "schild-warn"], last_chance: ["Letzte Chance", "schild-crit"], missed: ["Frist verpasst", "schild-crit"],
};

/** Fixkosten und Verträge: Beide Reiter («Fixkosten» und «Abos») zeigen sie */
export function useFixkosten() {
  const { household } = useHaushalt();
  const kosten = useQuery<Fix>(
    `select f.id, f.name, f.life_area_id, la.name as bereich, f.category_id, f.contract_id, f.cost_account_id, a.name as topf, f.pay_from_account_id, f.amount::text,
            f.frequency::text, f.next_due_date::text, naechste_faelligkeit(f.next_due_date, f.frequency, $2)::text as naechste, f.spending_class::text, f.is_active,
            f.is_subscription,
            round(f.amount * frequency_per_month(f.frequency), 2)::text as monatlich, round(f.amount * frequency_per_month(f.frequency) * 12, 2)::text as jaehrlich
       from fixed_cost f join life_area la on la.id = f.life_area_id join account a on a.id = f.cost_account_id
      where f.household_id = $1 order by f.is_active desc, f.name`, [household, heute()]);
  const vertraege = useQuery<Vertrag>(
    `select k.id, k.name, k.counterparty, k.contract_number, k.renewal_date::text, k.renewal_period_months, k.auto_renews, k.cancellation_notice_days, k.notice_to_month_end,
            k.cancelled_on::text, k.note, d.cancellation_deadline::text, d.remind_on::text, d.days_left, d.status
       from contract k left join vertrags_fristen($1, $2) d on d.contract_id = k.id
      where k.household_id = $1 order by k.cancelled_on is not null, d.cancellation_deadline nulls last, k.name`, [household, heute()]);
  return { kosten, vertraege };
}

export function Fixkosten() {
  const { household, personen } = useHaushalt();
  const [fix, setFix] = useState<Fix | "neu" | null>(null);
  const [vertrag, setVertrag] = useState<Vertrag | "neu" | null>(null);
  const { kosten, vertraege } = useFixkosten();
  const anteile = useQuery<{ person_id: string; monthly_share: string }>(`select person_id, monthly_share::text from v_fixed_cost_person_monthly where household_id = $1`, [household]) ?? [];
  const summe = (kosten ?? []).filter((f) => f.is_active).reduce((s, f) => s + Number(f.monatlich), 0);
  const neueFixkost = <Neu text="Fixkost" onClick={() => setFix("neu")} />;
  const neuerVertrag = <Neu text="Vertrag" ruhig onClick={() => setVertrag("neu")} />;
  return (
    <div className="spalten">
      {!kosten ? <Skelett zeilen={5} />
        : !kosten.length ? <Abschnitt titel="Fixkosten"><Leer icon="wiederkehrend" titel="Noch keine Fixkosten" text="Erfasse Miete, Krankenkasse und Abos. Die App rechnet aus, was pro Monat auf jede Person fällt.">{neueFixkost}</Leer></Abschnitt>
        : (
          <Abschnitt titel="Fixkosten" text="Zur Planung. Eine Ausgabe zählt erst, wenn du sie als bezahlt buchst." aktion={neueFixkost}>
            <div className="card p-6 grid gap-4" data-testid="fix-summe">
              <div className="grid gap-1"><span className="text-fein text-muted">Pro Monat</span><span className="betrag text-t3">CHF {geld(summe)}</span></div>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {personen.filter((x) => x.role === "adult" && !x.archived_at).map((x) => (
                  <span key={x.id} className="flex items-center gap-2 text-fein"><Avatar name={x.display_name} color={farbe(x)} size={24} />{x.display_name}
                    <b className="num">{geld(anteile.find((y) => y.person_id === x.id)?.monthly_share ?? 0)}</b></span>
                ))}
              </div>
            </div>
            <ul className="list" aria-label="Fixkosten">
              {kosten.map((f) => (
                <li key={f.id} aria-label={f.name}>
                  <button type="button" className="row" onClick={() => setFix(f)}>
                    <span className="zt">
                      <span className="flex flex-wrap items-center gap-x-2"><b>{f.name}</b>{f.is_subscription && <span className="schild">Abo</span>}{!f.is_active && <span className="schild">pausiert</span>}</span>
                      <small>{f.topf} · {HAEUFIGKEIT_TEXT[f.frequency]}{f.is_active ? ` · nächste ${kurzDatum(f.naechste)}` : ""}</small>
                    </span>
                    <span className="zahl"><b>{geld(f.amount)}</b>{f.frequency !== "monthly" && <small>{geld(f.monatlich)} pro Monat</small>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Abschnitt>
        )}
      {!vertraege ? <Skelett zeilen={3} />
        : !vertraege.length ? <Abschnitt titel="Verträge"><Leer icon="vertrag" titel="Noch keine Verträge" text="Internet, Mobilabo, Versicherungen: Trage Verlängerung und Kündigungsfrist ein, die App sagt rechtzeitig, bis wann du kündigen musst.">{neuerVertrag}</Leer></Abschnitt>
        : (
          <Abschnitt titel="Verträge" text="Die App sagt rechtzeitig, bis wann du kündigen musst." aktion={neuerVertrag}>
            <ul className="list" aria-label="Verträge">
              {vertraege.map((v) => {
                const [text, schild] = v.cancelled_on ? ["Gekündigt", "schild-ok"] : FRIST[v.status ?? "ok"] ?? FRIST.ok;
                return (
                  <li key={v.id} aria-label={v.name}>
                    <button type="button" className="row" onClick={() => setVertrag(v)}>
                      <span className="zt"><b>{v.name}</b><small>{v.counterparty}{v.cancellation_deadline && !v.cancelled_on ? ` · kündigen bis ${datum(v.cancellation_deadline)}` : ""}</small></span>
                      <span className="zahl gap-1"><span className={`schild ${schild}`}>{text}</span>
                        {v.days_left != null && !v.cancelled_on && v.days_left >= 0 && <small>noch {v.days_left} {v.days_left === 1 ? "Tag" : "Tage"}</small>}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Abschnitt>
        )}
      <Sheet offen={fix !== null} onClose={() => setFix(null)} titel={fix === "neu" ? "Neue Fixkost" : "Fixkost bearbeiten"}>
        <FixFormular f={fix === "neu" ? null : fix} vertraege={vertraege ?? []} schliessen={() => setFix(null)} />
      </Sheet>
      <Sheet offen={vertrag !== null} onClose={() => setVertrag(null)} titel={vertrag === "neu" ? "Neuer Vertrag" : "Vertrag bearbeiten"}>
        <VertragFormular v={vertrag === "neu" ? null : vertrag} schliessen={() => setVertrag(null)} />
      </Sheet>
    </div>
  );
}

/** «abo»: aus dem Reiter «Abos», eine neue Fixkost ist dann schon als Abo eingeschaltet */
export function FixFormular({ f, vertraege, abo = false, schliessen }: { f: Fix | null; vertraege: Vertrag[]; abo?: boolean; schliessen: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [name, setName] = useState(f?.name ?? "");
  const [bereich, setBereich] = useState(f?.life_area_id ?? "");
  const [kategorie, setKategorie] = useState<string | null>(f?.category_id ?? null);
  const [topf, setTopf] = useState<string | null>(f?.cost_account_id ?? null);
  const [zahltVon, setZahltVon] = useState<string | null>(f?.pay_from_account_id ?? null);
  const [betrag, setBetrag] = useState(f ? String(Number(f.amount)) : "");
  const [haeufigkeit, setHaeufigkeit] = useState<Haeufigkeit>(f?.frequency ?? "monthly");
  const [faellig, setFaellig] = useState(f?.next_due_date ?? heute());
  const [klasse, setKlasse] = useState<"need" | "want" | "saving">(f?.spending_class ?? (abo ? "want" : "need"));
  const [vertrag, setVertrag] = useState<string | null>(f?.contract_id ?? null);
  const [aktiv, setAktiv] = useState(f?.is_active ?? true);
  const [istAbo, setIstAbo] = useState(f?.is_subscription ?? abo);
  const [busy, setBusy] = useState(false);
  const speichern = async () => {
    setBusy(true);
    const ok = await aktion(async () => fixkostSpeichern(await db(), {
      id: f?.id, household, name, bereich, kategorie, topf: topf ?? "", zahltVon, betrag: zahl(betrag), haeufigkeit, faellig, klasse, vertrag, aktiv, abo: istAbo }), abo ? "Abo gespeichert" : "Fixkost gespeichert");
    setBusy(false);
    if (ok) schliessen();
  };
  return (
    <div className="grid gap-6">
      <Feld label="Name"><input className="input" value={name} placeholder={abo ? "Streaming" : "Miete"} onChange={(e) => setName(e.target.value)} /></Feld>
      <div className="paar">
        <Feld label="Betrag (CHF)"><input className="input mono" inputMode="decimal" value={betrag} placeholder="0.00" onChange={(e) => setBetrag(e.target.value)} /></Feld>
        <Feld label="Nächste Zahlung"><input className="input" type="date" value={faellig} onChange={(e) => setFaellig(e.target.value)} /></Feld>
      </div>
      <Feld gruppe label="Wie oft">
        <Seg label="Wie oft" wert={haeufigkeit} onChange={setHaeufigkeit} optionen={(Object.keys(HAEUFIGKEIT_TEXT) as Haeufigkeit[]).map((k) => [k, HAEUFIGKEIT_TEXT[k]])} />
      </Feld>
      <Feld gruppe label="Wessen Topf" hinweis="«Gemeinsam» teilt ihr zur Hälfte, ein persönlicher Topf trägt die Person allein."><TopfChips wert={topf} onChange={setTopf} /></Feld>
      <Feld gruppe label="Bezahlt von" hinweis="Von welchem Konto es abgebucht wird"><KontoSelect label="Bezahlt von" wert={zahltVon} onChange={setZahltVon} leer="Noch offen" nur={(k) => k.status === "active"} /></Feld>
      <Feld label="Lebensbereich"><BereichSelect wert={bereich} onChange={setBereich} /></Feld>
      <Feld gruppe label="Kategorie, freiwillig">
        <KategorieWahl wert={kategorie} onChange={setKategorie} />
        {kategorie && <button type="button" className="btn btn-ghost justify-self-start" onClick={() => setKategorie(null)}>Kategorie entfernen</button>}
      </Feld>
      <Feld gruppe label="Art"><Seg label="Art" wert={klasse} onChange={setKlasse} optionen={[["need", "Bedarf"], ["want", "Wunsch"], ["saving", "Sparen"]]} /></Feld>
      {vertraege.length > 0 && (
        <Feld label="Gehört zum Vertrag, freiwillig">
          <select className="input" value={vertrag ?? ""} onChange={(e) => setVertrag(e.target.value || null)}>
            <option value="">Kein Vertrag</option>{vertraege.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Feld>
      )}
      <div className="grid gap-2">
        <Haken label="Ist ein Abo" wert={istAbo} onChange={setIstAbo} hinweis="Steht dann auch unter «Abos», mit den Kosten im Jahr." />
        <Haken label="Aktiv" wert={aktiv} onChange={setAktiv} hinweis="Pausierte Fixkosten zählen nicht in der Monatssumme." />
      </div>
      <button className="btn btn-primary btn-big" disabled={busy || !name.trim() || !betrag.trim()} onClick={speichern}>Speichern</button>
      {f && f.is_active && <FixBuchen f={f} schliessen={schliessen} />}
      {f && <LoeschKnopf text={abo ? "Abo löschen" : "Fixkost löschen"} folge="Schon gebuchte Belege bleiben." onJa={async () => { if (await aktion(async () => fixkostLoeschen(await db(), f.id), abo ? "Abo gelöscht" : "Fixkost gelöscht")) schliessen(); }} />}
    </div>
  );
}

function VertragFormular({ v, schliessen }: { v: Vertrag | null; schliessen: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [name, setName] = useState(v?.name ?? "");
  const [partner, setPartner] = useState(v?.counterparty ?? "");
  const [nummer, setNummer] = useState(v?.contract_number ?? "");
  const [verlaengerung, setVerlaengerung] = useState(v?.renewal_date ?? "");
  const [periode, setPeriode] = useState(String(v?.renewal_period_months ?? 12));
  const [auto, setAuto] = useState(v?.auto_renews ?? true);
  const [frist, setFrist] = useState(String(v?.cancellation_notice_days ?? 90));
  const [monatsende, setMonatsende] = useState(v?.notice_to_month_end ?? false);
  const [notiz, setNotiz] = useState(v?.note ?? "");
  const [busy, setBusy] = useState(false);
  const speichern = async () => {
    setBusy(true);
    const ok = await aktion(async () => vertragSpeichern(await db(), {
      id: v?.id, household, name, partner, nummer, verlaengerung, periodeMonate: zahl(periode), autoVerlaengert: auto, fristTage: zahl(frist), bisMonatsende: monatsende, notiz }), "Vertrag gespeichert");
    setBusy(false);
    if (ok) schliessen();
  };
  return (
    <div className="grid gap-6">
      <div className="paar">
        <Feld label="Name"><input className="input" value={name} placeholder="Internet" onChange={(e) => setName(e.target.value)} /></Feld>
        <Feld label="Vertragspartner"><input className="input" value={partner} placeholder="Name der Firma" onChange={(e) => setPartner(e.target.value)} /></Feld>
      </div>
      <Feld label="Nächste Verlängerung" hinweis="An diesem Tag läuft der Vertrag aus oder verlängert sich."><input className="input" type="date" value={verlaengerung} onChange={(e) => setVerlaengerung(e.target.value)} /></Feld>
      <div className="paar">
        <Feld label="Laufzeit (Monate)"><input className="input mono" inputMode="numeric" value={periode} onChange={(e) => setPeriode(e.target.value)} /></Feld>
        <Feld label="Kündigungsfrist (Tage)"><input className="input mono" inputMode="numeric" value={frist} onChange={(e) => setFrist(e.target.value)} /></Feld>
      </div>
      <Haken label="Verlängert sich automatisch" wert={auto} onChange={setAuto} />
      <Haken label="Kündigung muss bis Ende des Vormonats eintreffen" wert={monatsende} onChange={setMonatsende} hinweis="Typisch bei Krankenkassen" />
      <Feld label="Vertragsnummer, freiwillig"><input className="input mono" value={nummer} onChange={(e) => setNummer(e.target.value)} /></Feld>
      <Feld label="Notiz, freiwillig"><input className="input" value={notiz} onChange={(e) => setNotiz(e.target.value)} /></Feld>
      <button className="btn btn-primary btn-big" disabled={busy || !name.trim() || !partner.trim() || !verlaengerung} onClick={speichern}>Speichern</button>
      {v && !v.cancelled_on && <button className="btn justify-self-start" onClick={async () => { if (await aktion(async () => vertragKuendigen(await db(), v.id, heute()), "Als gekündigt markiert")) schliessen(); }}><Icon name="haken" />Ich habe gekündigt</button>}
      {v?.cancelled_on && <button className="btn justify-self-start" onClick={async () => { if (await aktion(async () => vertragKuendigen(await db(), v.id, null), "Wieder aktiv")) schliessen(); }}>Doch nicht gekündigt</button>}
      {v && <LoeschKnopf text="Vertrag löschen" folge="Fixkosten bleiben bestehen." onJa={async () => { if (await aktion(async () => vertragLoeschen(await db(), v.id), "Vertrag gelöscht")) schliessen(); }} />}
    </div>
  );
}

/** «Bezahlt»: bucht die Fixkost als Beleg (Rechnung) und rückt die Fälligkeit weiter */
function FixBuchen({ f, schliessen }: { f: Fix; schliessen: () => void }) {
  const { konten, ich } = useHaushalt();
  const aktion = useAktion();
  const [betrag, setBetrag] = useState(String(Number(f.amount)));
  const [tag, setTag] = useState(heute());
  const [busy, setBusy] = useState(false);
  const konto = konten.find((k) => k.id === f.pay_from_account_id);
  const kaeufer = konto && konto.owners.length === 1 ? konto.owners[0].person_id : ich ?? konto?.owners[0]?.person_id ?? "";
  return (
    <div className="card p-6 grid gap-4" role="group" aria-label="Bezahlt buchen">
      <div className="grid gap-1"><h3 className="text-name">Bezahlt?</h3><p className="text-fein text-ink2">Die App bucht einen Beleg{konto ? ` von «${konto.name}»` : ""} und rückt die nächste Zahlung weiter.</p></div>
      {!konto && <Hinweis art="warn"><p>Wähle oben bei «Bezahlt von» ein Konto und speichere, dann geht das Buchen.</p></Hinweis>}
      <div className="paar">
        <Feld label="Betrag (CHF)"><input className="input mono" inputMode="decimal" aria-label="Betrag buchen" value={betrag} onChange={(e) => setBetrag(e.target.value)} /></Feld>
        <Feld label="Datum"><input className="input" type="date" aria-label="Datum buchen" value={tag} onChange={(e) => setTag(e.target.value)} /></Feld>
      </div>
      <button className="btn justify-self-start" disabled={busy || !konto || !(zahl(betrag) > 0)} onClick={async () => {
        setBusy(true);
        const ok = await aktion(async () => fixkostBuchen(await db(), { fixkost: f.id, datum: tag, betrag: zahl(betrag), kaeufer }), "Als Beleg gebucht");
        setBusy(false);
        if (ok) schliessen();
      }}><Icon name="haken" />Als bezahlt buchen</button>
    </div>
  );
}
