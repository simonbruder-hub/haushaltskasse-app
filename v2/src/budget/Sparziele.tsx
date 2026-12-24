import { useState } from "react";
import { db, useQuery } from "../db/client";
import { datum, geld, heute, zahl } from "../lib/format";
import { fondsEintrag, fondsEintragLoeschen, sparzielAbschliessen, sparzielLoeschen, sparzielSpeichern } from "../lib/budget";
import { useHaushalt } from "../lib/haushalt";
import { KategorieWahl, TopfChips } from "../ui/Auswahl";
import { Feld, Leer, LoeschKnopf, LoeschSymbol, Seg, Sheet, Skelett, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { Fortschritt, KontoSelect, Neu } from "./bausteine";

/** Sparziele (Sinking Funds): ein Konto, auf dem das Geld liegt, und ein Topf mit Kategorie, dessen Ausgaben den Fonds belasten (Blueprint §2.6) */
interface Ziel {
  id: string; name: string; holding_account_id: string; cost_account_id: string; category_id: string; kategorie: string; sparkonto: string; topf: string;
  target_amount: string; target_date: string | null; monthly_contribution: string; start_date: string;
  balance: string; contributed: string; spent: string; months_left: number; required_monthly: string; on_track: boolean; progress_pct: string | null;
}
interface Eintrag { id: string; entry_date: string; kind: "contribution" | "adjustment"; amount: string; note: string | null }

export function Sparziele() {
  const { household } = useHaushalt();
  const [offen, setOffen] = useState<Ziel | "neu" | null>(null);
  const ziele = useQuery<Ziel>(
    `select s.fund_id as id, s.name, f.holding_account_id, f.cost_account_id, f.category_id, c.name as kategorie, a.name as sparkonto, t.name as topf,
            f.target_amount::text, f.target_date::text, f.monthly_contribution::text, f.start_date::text, s.balance::text, s.contributed::text, s.spent::text,
            s.months_left, round(s.required_monthly, 2)::text as required_monthly, s.on_track, s.progress_pct::text
       from sparziele($1, $2) s join sinking_fund f on f.id = s.fund_id join category c on c.id = f.category_id
       join account a on a.id = f.holding_account_id join account t on t.id = f.cost_account_id order by s.name`, [household, heute()]);
  const abgeschlossen = useQuery<{ id: string; name: string }>(`select id, name from sinking_fund where household_id = $1 and closed_at is not null order by name`, [household]) ?? [];
  const aktion = useAktion();
  const neu = <Neu text="Sparziel" onClick={() => setOffen("neu")} />;
  const erklaerung = "Ein Sparziel legt Geld für etwas Grösseres zur Seite, zum Beispiel für den Zahnarzt oder die Ferien. Ausgaben dieser Kategorie belasten das Sparziel statt das Budget.";
  return (
    <>
      {!ziele ? <Skelett zeilen={4} />
        : !ziele.length ? <Leer icon="sparen" titel="Noch kein Sparziel" text={erklaerung}>{neu}</Leer>
        : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4"><p className="text-fein text-ink2 max-w-[60ch] flex-[1_1_280px]">{erklaerung}</p>{neu}</div>
            <ul className="list" aria-label="Sparziele">
              {ziele.map((z) => (
                <li key={z.id} aria-label={z.name}>
                  <button type="button" className="row" onClick={() => setOffen(z)}>
                    <span className="flex-1 min-w-0 grid gap-3">
                      <span className="flex items-start gap-4">
                        <span className="zt">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b>{z.name}</b><span className={`schild ${z.on_track ? "schild-ok" : "schild-warn"}`}>{z.on_track ? "Auf Kurs" : "Rate zu tief"}</span></span>
                          <small>{z.kategorie} · {z.topf} · liegt auf {z.sparkonto}</small>
                        </span>
                        <span className="zahl"><span className="betrag text-t4">{geld(z.balance)}</span><small>von {geld(z.target_amount)}</small></span>
                      </span>
                      <Fortschritt anteil={Number(z.progress_pct ?? 0) / 100} art={z.on_track ? "gut" : "warn"} label={`${z.name}: Fortschritt`} />
                      <span className="flex flex-wrap justify-between gap-x-4 text-klein text-muted">
                        <span>{geld(z.monthly_contribution)} pro Monat eingeplant</span>
                        {z.target_date && <span>nötig {geld(z.required_monthly)} bis {datum(z.target_date)}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      {abgeschlossen.length > 0 && (
        <details><summary className="cursor-pointer font-bold min-h-11 content-center">Abgeschlossen ({abgeschlossen.length})</summary>
          <ul className="list">
            {abgeschlossen.map((a) => (
              <li key={a.id} className="row"><span className="zt"><b>{a.name}</b></span>
                <button className="btn" onClick={() => aktion(async () => sparzielAbschliessen(await db(), a.id, null), "Wieder geöffnet")}>Wieder öffnen</button></li>
            ))}
          </ul>
        </details>
      )}
      <Sheet offen={offen !== null} onClose={() => setOffen(null)} titel={offen === "neu" ? "Neues Sparziel" : offen?.name ?? ""}>
        <ZielFormular z={offen === "neu" ? null : offen} schliessen={() => setOffen(null)} />
      </Sheet>
    </>
  );
}

function ZielFormular({ z, schliessen }: { z: Ziel | null; schliessen: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const [name, setName] = useState(z?.name ?? "");
  const [sparkonto, setSparkonto] = useState<string | null>(z?.holding_account_id ?? null);
  const [topf, setTopf] = useState<string | null>(z?.cost_account_id ?? null);
  const [kategorie, setKategorie] = useState<string | null>(z?.category_id ?? null);
  const [ziel, setZiel] = useState(z ? String(Number(z.target_amount)) : "");
  const [zielDatum, setZielDatum] = useState(z?.target_date ?? "");
  const [rate, setRate] = useState(z ? String(Number(z.monthly_contribution)) : "");
  const [start, setStart] = useState(z?.start_date ?? heute().slice(0, 8) + "01");
  const [busy, setBusy] = useState(false);
  const eintraege = useQuery<Eintrag>(`select id, entry_date::text, kind::text, amount::text, note from sinking_fund_entry where fund_id = $1 order by entry_date desc, kind`, [z?.id ?? null]) ?? [];
  const [betrag, setBetrag] = useState(""); const [art, setArt] = useState<"contribution" | "adjustment">("contribution");

  const speichern = async () => {
    setBusy(true);
    const ok = await aktion(async () => sparzielSpeichern(await db(), {
      id: z?.id, household, name, sparkonto: sparkonto ?? "", topf: topf ?? "", kategorie: kategorie ?? "", ziel: zahl(ziel), zielDatum: zielDatum || null, rate: zahl(rate), start }), "Sparziel gespeichert");
    setBusy(false);
    if (ok) schliessen();
  };
  return (
    <div className="grid gap-6">
      <Feld label="Name"><input className="input" value={name} placeholder="Ferien im Sommer" onChange={(e) => setName(e.target.value)} /></Feld>
      <Feld gruppe label="Wo liegt das Geld" hinweis="Das Konto oder der Topf, auf den die Raten gehen"><KontoSelect label="Wo liegt das Geld" wert={sparkonto} onChange={setSparkonto} /></Feld>
      <Feld gruppe label="Wessen Ausgaben" hinweis="Ausgaben dieses Topfs in der Kategorie unten belasten das Sparziel."><TopfChips wert={topf} onChange={setTopf} /></Feld>
      <Feld gruppe label="Welche Kategorie"><KategorieWahl wert={kategorie} onChange={setKategorie} /></Feld>
      <div className="paar">
        <Feld label="Ziel (CHF)"><input className="input mono" inputMode="decimal" value={ziel} onChange={(e) => setZiel(e.target.value)} /></Feld>
        <Feld label="Bis, freiwillig"><input className="input" type="date" value={zielDatum} onChange={(e) => setZielDatum(e.target.value)} /></Feld>
        <Feld label="Monatsrate (CHF)" hinweis="Die App schreibt sie am Monatsanfang selbst gut."><input className="input mono" inputMode="decimal" value={rate} placeholder="0" onChange={(e) => setRate(e.target.value)} /></Feld>
        <Feld label="Start"><input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Feld>
      </div>
      <button className="btn btn-primary btn-big" disabled={busy || !name.trim() || !ziel.trim() || !sparkonto || !topf || !kategorie} onClick={speichern}>Speichern</button>

      {z && (
        <div className="grid gap-6 pt-6 border-t border-line">
          <div className="grid gap-4">
            <h3 className="text-name">Einzahlungen</h3>
            <Seg label="Art" wert={art} onChange={setArt} optionen={[["contribution", "Einzahlung"], ["adjustment", "Korrektur"]]} />
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-[1_1_160px]"><Feld label="Betrag (CHF)"><input className="input mono" inputMode={art === "adjustment" ? "text" : "decimal"} value={betrag} placeholder={art === "adjustment" ? "-50" : "200"} onChange={(e) => setBetrag(e.target.value)} /></Feld></div>
              <button className="btn min-h-12" disabled={!betrag.trim()} onClick={async () => {
                if (await aktion(async () => fondsEintrag(await db(), { household, fund: z.id, datum: heute(), art, betrag: zahl(betrag) }), "Eingetragen")) setBetrag("");
              }}><Icon name="plus" />Eintragen</button>
            </div>
            {art === "adjustment" && <p className="hinweis">Mit einem Minus davor nimmst du Geld weg.</p>}
            {eintraege.length ? (
              <ul className="list" aria-label="Einträge">
                {eintraege.map((e) => (
                  <li key={e.id} className="row eng">
                    <span className="zt"><b>{e.kind === "contribution" ? (e.note ?? "Einzahlung") : "Korrektur"}</b><small>{datum(e.entry_date)}</small></span>
                    <span className="num">{geld(e.amount)}</span>
                    <LoeschSymbol label={`Eintrag vom ${datum(e.entry_date)} löschen`} onJa={() => aktion(async () => fondsEintragLoeschen(await db(), e.id), "Gelöscht")} />
                  </li>
                ))}
              </ul>
            ) : <p className="hinweis">Noch nichts eingezahlt.</p>}
          </div>
          <button className="btn justify-self-start" onClick={async () => { if (await aktion(async () => sparzielAbschliessen(await db(), z.id, heute()), "Sparziel abgeschlossen")) schliessen(); }}><Icon name="haken" />Sparziel abschliessen</button>
          <LoeschKnopf text="Sparziel löschen" folge="Die Einträge gehen mit, Belege bleiben." onJa={async () => { if (await aktion(async () => sparzielLoeschen(await db(), z.id), "Sparziel gelöscht")) schliessen(); }} />
        </div>
      )}
    </div>
  );
}
