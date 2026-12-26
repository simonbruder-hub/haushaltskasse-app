import { useState } from "react";
import { db, useQuery } from "../db/client";
import { BUDGETS_SQL, GROESSTE_SQL, OHNE_BUDGET_SQL, VERLAUF_SQL, type BudgetZeile, type OhneBudget } from "../lib/auswertung";
import { datum, geld, heute, kurzDatum, monatName, zahl } from "../lib/format";
import { budgetLoeschen, budgetSpeichern, UEBERTRAG_TEXT, type Uebertrag } from "../lib/budget";
import { useHaushalt } from "../lib/haushalt";
import { ampel, imMonat } from "../lib/planung";
import { KategorieWahl, TopfChips, useKategorien } from "../ui/Auswahl";
import { MonatWahl, Saeulen, SollIst } from "../ui/Diagramme";
import { Icon } from "../ui/Icon";
import { Feld, Leer, LoeschKnopf, Seg, Sheet, Skelett, useAktion } from "../ui/kit";
import { BereichSelect, Neu, PersonWahl, Rest, useBereiche } from "./bausteine";

/** Budgets: Soll, Ist und Rest pro Monat, für eine Person (was sie trägt) oder einen Topf. Farbe trägt nur die Ampel am
 *  Rest; im laufenden Monat steht dazu, was heute noch drinliegt (Safe-to-Spend, Blueprint §2.6). */
type Vorlage = Pick<OhneBudget, "person_id" | "category_id" | "betrag">;
type Fenster = { b: BudgetZeile; bearbeiten: boolean } | { neu: Vorlage | null };

export function Budgets() {
  const { household } = useHaushalt();
  const jetzt = heute().slice(0, 7);
  const [monat, setMonat] = useState(jetzt);
  const [fenster, setFenster] = useState<Fenster | null>(null);
  const alle = useQuery<BudgetZeile>(BUDGETS_SQL, [household, heute(), `${monat}-01`]);
  const ohne = useQuery<OhneBudget>(OHNE_BUDGET_SQL, [household, `${monat}-01`]);
  // Budgets, die noch nicht oder nicht mehr gelten, stehen nur im laufenden Monat: dort lassen sie sich ändern
  const zeilen = alle?.filter((b) => b.soll !== null || monat === jetzt);
  const neu = <Neu text="Budget" onClick={() => setFenster({ neu: null })} />;
  const schliessen = () => setFenster(null);
  return (
    <>
      {!zeilen ? <Skelett zeilen={4} />
        : !alle!.length ? <Leer icon="budget" titel="Noch kein Budget" text="Lege zum Beispiel «Lebensmittel» für jede Person an. Die App rechnet aus, wie viel du heute noch ausgeben kannst.">{neu}</Leer>
        : (
          <section className="abschnitt" aria-label="Budgets">
            <div className="werkzeile"><MonatWahl wert={monat} onChange={setMonat} />{neu}</div>
            {zeilen.length ? <ul className="list">{zeilen.map((b) => <Zeile key={b.id} b={b} laufend={monat === jetzt} onClick={() => setFenster({ b, bearbeiten: false })} />)}</ul>
              : <p className="hinweis">Im {monatName(monat)} gab es noch kein Budget.</p>}
            <p className="hinweis max-w-[70ch]">Der Balken zeigt, wie viel vom Soll ausgegeben ist.{monat === jetzt && " Der Strich zeigt, wie weit der Monat ist."} Für eine Person zählt ihre Hälfte vom Gemeinsamen und alles Eigene, für einen Topf zählen alle seine Kosten.</p>
          </section>
        )}
      {!!alle?.length && !!ohne?.length && (
        <section className="abschnitt">
          <div className="abschnitt-kopf"><div><h2>Noch ohne Budget</h2><p>Das Grösste, wofür im {monatName(monat)} Geld ausgegeben wurde. Gebuchte Fixkosten und Sparziele zählen hier nicht.</p></div></div>
          <ul className="list">
            {ohne.map((o) => (
              <li key={`${o.person_id}${o.category_id}`} className="row">
                <span className="zt"><b>{o.name}</b><small>{o.person}</small></span>
                <b className="num">{geld(o.betrag)}</b>
                {o.category_id && <button type="button" className="icon-btn" aria-label={`Budget für ${o.name} von ${o.person} anlegen`} title="Budget anlegen" onClick={() => setFenster({ neu: o })}><Icon name="plus" /></button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Sheet offen={fenster !== null} onClose={schliessen} titel={!fenster ? "" : "neu" in fenster ? "Neues Budget" : fenster.bearbeiten ? "Budget bearbeiten" : fenster.b.name}>
        {fenster && ("neu" in fenster ? <BudgetFormular b={null} vorlage={fenster.neu} schliessen={schliessen} />
          : fenster.bearbeiten ? <BudgetFormular b={fenster.b} schliessen={schliessen} />
          : <Einzelheiten b={fenster.b} monat={monat} bearbeiten={() => setFenster({ b: fenster.b, bearbeiten: true })} />)}
      </Sheet>
    </>
  );
}

const wofuer = (b: BudgetZeile) => `${b.scope === "person" ? b.person : b.konto} · ${b.kategorie ?? b.bereich ?? "alle Ausgaben"}`;

/** Zahlen eines Budgets mit der Ampel; nach dem Monat zählt nur noch, ob es gereicht hat */
function stand(b: BudgetZeile) {
  const soll = Number(b.soll), ist = Number(b.ist);
  return { soll, ist, rest: soll - ist, stand: ampel(soll, ist, b.remaining_days ?? 0, imMonat(heute()).tage) };
}

function Zeile({ b, laufend, onClick }: { b: BudgetZeile; laufend: boolean; onClick: () => void }) {
  if (b.soll === null) return (
    <li aria-label={b.name}>
      <button type="button" className="row" onClick={onClick}>
        <span className="zt"><b>{b.name}</b><small>{wofuer(b)} · {b.valid_to && b.valid_to < heute() ? `bis ${datum(b.valid_to)}` : `ab ${datum(b.valid_from)}`}</small></span>
        <span className="zahl"><b>{geld(b.monthly_amount)}</b><small>pro Monat</small></span>
      </button>
    </li>
  );
  const { soll, ist, rest, stand: farbe } = stand(b), { tag, tage } = imMonat(heute()), uebertrag = Number(b.uebertrag), tagesrest = Number(b.left_today);
  return (
    <li aria-label={b.name}>
      <button type="button" className="row budget-zeile" onClick={onClick}>
        <span className="zt"><b>{b.name}</b><small>{wofuer(b)}</small></span>
        <Rest rest={rest} stand={farbe} vorbei={!laufend} />
        <span className="budget-balken">
          <SollIst soll={soll} ist={ist} strich={laufend ? (tag / tage) * (soll / Math.max(soll, ist, 0.01)) : undefined} />
          <span className="budget-fuss">
            <span className="num">Ist {geld(ist)} von {geld(soll)}{uebertrag !== 0 && <span className="text-muted">, {uebertrag > 0 ? "mit" : "ohne"} {geld(Math.abs(uebertrag))} vom Vormonat</span>}</span>
            {b.left_today !== null && farbe !== "drueber" && <span className="num" data-testid="heute-noch">{tagesrest < -0.004 ? <>heute zu viel <b>{geld(-tagesrest)}</b></> : <>heute noch <b>{geld(tagesrest)}</b></>}</span>}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Ein Budget im Einzelnen: Soll, Ist, Rest, die letzten Monate und was am meisten kostete */
function Einzelheiten({ b, monat, bearbeiten }: { b: BudgetZeile; monat: string; bearbeiten: () => void }) {
  const verlauf = useQuery<{ monat: string; soll: number; ist: number }>(VERLAUF_SQL, [b.id, `${monat}-01`, 6]);
  const groesste = useQuery<{ id: string; tag: string; wo: string; betrag: string }>(GROESSTE_SQL, [b.id, `${monat}-01`]);
  const { soll, ist, rest, stand: farbe } = stand(b), laufend = b.remaining_days !== null;
  return (
    <div className="grid gap-6">
      <p className="text-fein text-ink2">{wofuer(b)}</p>
      {b.soll === null ? <p className="text-fein">{geld(b.monthly_amount)} pro Monat, {b.valid_to && b.valid_to < heute() ? `galt bis ${datum(b.valid_to)}` : `gilt ab ${datum(b.valid_from)}`}.</p> : <>
        <div className="budget-stand">
          <Rest rest={rest} stand={farbe} vorbei={!laufend} />
          <span className="zahl"><b className="num">{geld(soll)}</b><small>Soll</small></span>
          <span className="zahl"><b className="num">{geld(ist)}</b><small>Ist</small></span>
        </div>
        {laufend && <p className="text-fein text-ink2">{rest > 0 ? `Bis Ende Monat liegen pro Tag ${geld(b.safe_per_day)} drin, noch ${b.remaining_days} ${b.remaining_days === 1 ? "Tag" : "Tage"}.` : "Für diesen Monat ist nichts mehr übrig."}</p>}
        {!!verlauf && verlauf.length > 1 && <div className="grid gap-3"><h3 className="text-name">Letzte Monate</h3><Saeulen werte={[...verlauf].reverse()} label="Ist und Soll pro Monat" /></div>}
        {!!groesste?.length && (
          <div className="grid gap-1">
            <h3 className="text-name">Am meisten gekostet</h3>
            <ul className="list">
              {groesste.map((g) => <li key={g.id}><a className="row eng" href={`#/belege/${g.id}`}><span className="zt"><b>{g.wo}</b><small>{kurzDatum(g.tag)}</small></span><b className="num">{geld(g.betrag)}</b></a></li>)}
            </ul>
          </div>
        )}
      </>}
      <button type="button" className="btn justify-self-start" onClick={bearbeiten}><Icon name="stift" />Budget bearbeiten</button>
    </div>
  );
}

/** «vorlage»: aus «Noch ohne Budget», Person und Kategorie sind dann schon gewählt */
function BudgetFormular({ b, vorlage, schliessen }: { b: BudgetZeile | null; vorlage?: Vorlage | null; schliessen: () => void }) {
  const { household, ich } = useHaushalt();
  const aktion = useAktion();
  const kats = useKategorien();
  const bereiche = useBereiche();
  const [name, setName] = useState(b?.name ?? "");
  const [scope, setScope] = useState<"person" | "account">(b?.scope ?? "person");
  const [person, setPerson] = useState<string | null>(b?.person_id ?? vorlage?.person_id ?? ich);
  const [topf, setTopf] = useState<string | null>(b?.account_id ?? null);
  const [umfang, setUmfang] = useState<"alles" | "bereich" | "kategorie">((b ?? vorlage)?.category_id ? "kategorie" : b?.life_area_id ? "bereich" : "alles");
  const [bereich, setBereich] = useState<string | null>(b?.life_area_id ?? null);
  const [kategorie, setKategorie] = useState<string | null>((b ?? vorlage)?.category_id ?? null);
  const [betrag, setBetrag] = useState(b ? String(Number(b.monthly_amount)) : "");
  const [uebertrag, setUebertrag] = useState<Uebertrag>(b?.rollover_mode ?? "none");
  const [von, setVon] = useState(b?.valid_from ?? heute().slice(0, 8) + "01");
  const [bis, setBis] = useState(b?.valid_to ?? "");
  const [busy, setBusy] = useState(false);
  const vorschlag = (umfang === "kategorie" ? kats.find((k) => k.id === kategorie)?.name : umfang === "bereich" ? bereiche.find((x) => x.id === bereich)?.name : "Alles") ?? "";

  const speichern = async () => {
    setBusy(true);
    const ok = await aktion(async () => {
      if (umfang === "kategorie" && !kategorie) throw new Error("Bitte eine Kategorie wählen.");
      if (umfang === "bereich" && !bereich) throw new Error("Bitte einen Lebensbereich wählen.");
      const wer = scope === "person" ? (await (await db()).query<{ n: string }>(`select display_name n from person where id = $1`, [person])).rows[0]?.n : null;
      await budgetSpeichern(await db(), {
        id: b?.id, household, name: name.trim() || [vorschlag, wer].filter(Boolean).join(" "), scope, person, account: topf,
        bereich: umfang === "bereich" ? bereich : null, kategorie: umfang === "kategorie" ? kategorie : null,
        betrag: zahl(betrag), uebertrag, von, bis: bis || null,
      });
    }, "Budget gespeichert");
    setBusy(false);
    if (ok) schliessen();
  };
  return (
    <div className="grid gap-6">
      <Feld gruppe label="Gilt für">
        <Seg label="Gilt für" wert={scope} onChange={setScope} optionen={[["person", "Eine Person"], ["account", "Einen Topf"]]} />
      </Feld>
      {scope === "person"
        ? <Feld gruppe label="Person" hinweis="Zählt, was diese Person trägt: ihre Hälfte vom Gemeinsamen und alles Eigene."><PersonWahl wert={person} onChange={setPerson} /></Feld>
        : <Feld gruppe label="Topf" hinweis="Zählt alle Kosten des Topfs, zum Beispiel «Gemeinsam Leben»."><TopfChips wert={topf} onChange={setTopf} /></Feld>}
      <Feld gruppe label="Wofür">
        <Seg label="Wofür" wert={umfang} onChange={setUmfang} optionen={[["alles", "Alles"], ["bereich", "Lebensbereich"], ["kategorie", "Kategorie"]]} />
      </Feld>
      {umfang === "bereich" && (
        <BereichSelect label="Lebensbereich" wert={bereich ?? ""} onChange={(v) => setBereich(v || null)} />
      )}
      {umfang === "kategorie" && <KategorieWahl label="Welche Kategorie" wert={kategorie} onChange={setKategorie} />}
      <div className="paar">
        <Feld label="Pro Monat (CHF)"><input className="input mono" inputMode="decimal" value={betrag} placeholder={vorlage ? geld(vorlage.betrag) : "300"} onChange={(e) => setBetrag(e.target.value)} /></Feld>
        <Feld label="Name"><input className="input" value={name} placeholder={vorschlag || "Lebensmittel"} onChange={(e) => setName(e.target.value)} /></Feld>
      </div>
      <Feld gruppe label="Was übrig bleibt" hinweis={UEBERTRAG_TEXT[uebertrag][1]}>
        <Seg label="Übertrag" wert={uebertrag} onChange={setUebertrag} optionen={(Object.keys(UEBERTRAG_TEXT) as Uebertrag[]).map((k) => [k, UEBERTRAG_TEXT[k][0]])} />
      </Feld>
      <div className="paar">
        <Feld label="Gültig ab"><input className="input" type="date" value={von} onChange={(e) => setVon(e.target.value)} /></Feld>
        <Feld label="Bis, freiwillig"><input className="input" type="date" value={bis} onChange={(e) => setBis(e.target.value)} /></Feld>
      </div>
      <button className="btn btn-primary btn-big" disabled={busy || !(zahl(betrag) >= 0) || betrag.trim() === ""} onClick={speichern}>Speichern</button>
      {b && <LoeschKnopf text="Budget löschen" folge="Belege bleiben unverändert." onJa={async () => { if (await aktion(async () => budgetLoeschen(await db(), b.id), "Budget gelöscht")) schliessen(); }} />}
    </div>
  );
}
