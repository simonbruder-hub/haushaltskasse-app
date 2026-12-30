import { useEffect, useState, type ReactNode } from "react";
import { db, useQuery } from "../db/client";
import { zahl } from "../lib/format";
import { useHaushalt } from "../lib/haushalt";
import { go } from "../lib/router";
import { ALARM_SQL, artikelLaden, artikelZurEan, eanSpeichern, packungText, produktVorschlaege, type Alarm, type Artikel } from "../lib/preise";
import { istLadenCode } from "../produkte/ean";
import { EanScanner } from "../produkte/EanScanner";
import { offSuchen, type OffErgebnis } from "../produkte/off";
import { KategorieWahl, PackungEingabe, type PackungText } from "../ui/Auswahl";
import { AlarmListe, PreisVergleich, RegalpreisFormular, Verbrauch } from "../ui/Preise";
import { Abschnitt, Feld, Hinweis, Seite, Skelett, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { AufDieListe } from "./Einkauf";

/**
 * Preis prüfen im Laden (Blueprint §3.2): Strichcode scannen → bekannter Artikel sofort, sonst OpenFoodFacts →
 * einem Produkt zuordnen → Preise pro Laden, Alarme, Verbrauch und «Regalpreis erfassen».
 */
type Phase =
  | { art: "scan" }
  | { art: "suche"; ean: string }
  | { art: "zuordnen"; ean: string; off: OffErgebnis | null }
  | { art: "karte"; artikel: Artikel };

export function PreisPruefen({ artikelId }: { artikelId?: string }) {
  const { household } = useHaushalt();
  const [phase, setPhase] = useState<Phase>(artikelId ? { art: "suche", ean: "" } : { art: "scan" });

  useEffect(() => {
    if (!artikelId) return;
    (async () => { const a = await artikelLaden(await db(), artikelId); setPhase(a ? { art: "karte", artikel: a } : { art: "scan" }); })();
  }, [artikelId]);

  async function nachschlagen(ean: string) {
    setPhase({ art: "suche", ean });
    const d = await db();
    const a = await artikelZurEan(d, household, ean);
    if (a) { setPhase({ art: "karte", artikel: a }); return; }
    const off = istLadenCode(ean) ? null : await offSuchen(d, ean);
    setPhase({ art: "zuordnen", ean, off });
  }

  if (phase.art === "scan") {
    return <Seite titel="Preis prüfen"><EanScanner titel="Preis prüfen" onCode={nachschlagen} onAbbrechen={() => go("preise")} /></Seite>;
  }
  if (phase.art === "suche") {
    return <Seite titel="Preis prüfen" text={<span role="status">{phase.ean ? `Die Nummer ${phase.ean} wird nachgeschlagen` : "Wird geladen"}</span>}><Skelett zeilen={4} /></Seite>;
  }
  if (phase.art === "zuordnen") {
    return <Zuordnen ean={phase.ean} off={phase.off} onFertig={(a) => setPhase({ art: "karte", artikel: a })} onNeu={() => setPhase({ art: "scan" })} />;
  }
  return <Karte artikel={phase.artikel} onWeiter={() => setPhase({ art: "scan" })} />;
}

/** Bild (von OpenFoodFacts, fehlt ohne Netz), Name und Angaben eines Artikels */
function ArtikelKopf({ bild, children }: { bild: string | null | undefined; children: ReactNode }) {
  const [fehlt, setFehlt] = useState(!bild);
  return (
    <div className="flex items-center gap-4">
      {fehlt ? <span className="k-ico k-zweck"><Icon name="strichcode" /></span>
        : <img src={bild!} alt="" referrerPolicy="no-referrer" className="w-16 h-16 flex-none object-contain rounded-lg bg-white" onError={() => setFehlt(true)} />}
      <div className="zt">{children}</div>
    </div>
  );
}

/** Neuer Artikel: Angaben von OpenFoodFacts übernehmen oder kurz von Hand, dann einem Produkt zuordnen */
function Zuordnen({ ean, off, onFertig, onNeu }: { ean: string; off: OffErgebnis | null; onFertig: (a: Artikel) => void; onNeu: () => void }) {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const p = off?.status === "found" ? off.produkt : null;
  const [name, setName] = useState(p?.name ?? "");
  const [marke, setMarke] = useState(p?.marke ?? "");
  const [text, setText] = useState<PackungText>({ groesse: p?.packung ? String(p.packung.groesse) : "", einheit: p?.packung?.einheit ?? "g", anzahl: String(p?.packung?.anzahl ?? 1) });
  const [produktId, setProduktId] = useState<string | null>(null);
  const [produktName, setProduktName] = useState(p?.gattung ?? "");
  const [kategorie, setKategorie] = useState<string | null>(null);
  const [vorschlaege, setVorschlaege] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const alle = useQuery<{ id: string; name: string }>(`select id, name from master_product where household_id = $1 and deleted_at is null order by name`, [household]) ?? [];

  useEffect(() => {
    (async () => {
      const d = await db();
      const v = [...await produktVorschlaege(d, household, p?.gattung ?? ""), ...await produktVorschlaege(d, household, p?.name ?? "")];
      setVorschlaege(v.filter((x, i) => v.findIndex((y) => y.id === x.id) === i).slice(0, 6));
    })();
  }, [household, p?.gattung, p?.name]);

  const meldung = istLadenCode(ean) ? "Dieser Code gilt nur im Laden, er enthält das Gewicht oder den Preis. Bitte kurz von Hand erfassen."
    : !off ? null
    : off.status === "found" ? `Gefunden bei ${off.produkt.quelle === "off" ? "OpenFoodFacts" : off.produkt.quelle === "obf" ? "Open Beauty Facts" : "Open Products Facts"}. Bitte prüfen und einem Produkt zuordnen.`
    : off.status === "not_found" ? "Nicht bei OpenFoodFacts. Bitte einmal erfassen, danach kennt die App den Artikel."
    : off.text;
  const packung = zahl(text.groesse) > 0 ? { groesse: zahl(text.groesse), einheit: text.einheit, anzahl: Math.max(1, Math.round(zahl(text.anzahl)) || 1) } : null;
  const produktOk = !!produktId || produktName.trim() !== "";

  const speichern = async () => {
    setBusy(true);
    let a: Artikel | null = null;
    const ok = await aktion(async () => {
      a = await eanSpeichern(await db(), { household, ean, produktId, produktName, kategorie, name: name || produktName, marke, packung, bild: p?.bild ?? null });
    }, "Artikel gespeichert");
    setBusy(false);
    if (ok && a && location.hash.startsWith("#/preis-pruefen")) onFertig(a);
  };

  return (
    <Seite eyebrow="Neuer Artikel" titel={p?.name ?? "Artikel erfassen"} zurueck="preise">
      <div className="spalten formular">
        <div className="spalte">
          <ArtikelKopf bild={p?.bild}><b className="num">EAN {ean}</b>{p?.menge && <small>Packung laut OpenFoodFacts: {p.menge}</small>}</ArtikelKopf>
          {meldung && <Hinweis art={off?.status === "found" ? "info" : "warn"}><p>{meldung}</p></Hinweis>}
          <Feld label="Bezeichnung auf der Packung"><input className="input" value={name} placeholder="Caffè Crema Bohnen" onChange={(e) => setName(e.target.value)} /></Feld>
          <Feld label="Marke"><input className="input" value={marke} onChange={(e) => setMarke(e.target.value)} /></Feld>
          <Feld gruppe label="Packung" hinweis="Für den Preis pro kg, l oder Stück"><PackungEingabe wert={text} onChange={setText} /></Feld>
        </div>
        <div className="spalte klebt">
          <Abschnitt titel="Zu welchem Produkt gehört das?" text="Ein Produkt fasst gleichwertige Artikel verschiedener Marken zusammen, zum Beispiel «Kaffeebohnen». So vergleicht die App die Preise.">
            {vorschlaege.length > 0 && (
              <div className="wahl-gruppe" data-gleiten="" role="group" aria-label="Vorschläge">
                {vorschlaege.map((v) => <button type="button" key={v.id} className="wahl" aria-pressed={produktId === v.id} onClick={() => setProduktId(produktId === v.id ? null : v.id)}>{v.name}</button>)}
              </div>
            )}
            {!produktId && <>
              <Feld label="Produkt" hinweis="Ein bestehendes wählen oder einen neuen Namen eingeben">
                <input className="input" list="produkte" aria-label="Produkt" value={produktName} placeholder="Kaffeebohnen" onChange={(e) => {
                  setProduktName(e.target.value);
                  const treffer = alle.find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase());
                  if (treffer) { setProduktId(treffer.id); setProduktName(""); }
                }} />
                <datalist id="produkte">{alle.map((x) => <option key={x.id} value={x.name} />)}</datalist>
              </Feld>
              <Feld gruppe label="Kategorie"><KategorieWahl wert={kategorie} onChange={setKategorie} /></Feld>
            </>}
            {produktId && !vorschlaege.some((v) => v.id === produktId) && (
              <p className="flex items-center justify-between gap-4"><b>{alle.find((x) => x.id === produktId)?.name}</b><button type="button" className="btn" onClick={() => setProduktId(null)}>Anderes wählen</button></p>
            )}
          </Abschnitt>
          <button className="btn justify-self-start self-start" onClick={onNeu}><Icon name="strichcode" />Anderen Strichcode scannen</button>
          <div className="speichern"><button className="btn btn-primary btn-big" disabled={busy || !produktOk} onClick={speichern}>Speichern</button></div>
        </div>
      </div>
    </Seite>
  );
}

/** Preis-Check: Preise pro Laden, Alarme, Verbrauch, Regalpreis erfassen */
function Karte({ artikel, onWeiter }: { artikel: Artikel; onWeiter: () => void }) {
  const { household } = useHaushalt();
  const p = useQuery<{ comparison_unit: string; kategorie: string | null }>(
    `select p.comparison_unit::text, c.name as kategorie from master_product p left join category c on c.id = p.category_id where p.id = $1`, [artikel.produkt_id])?.[0];
  const alarme = useQuery<Alarm>(`${ALARM_SQL} and master_product_id = $2 and seen_at is null order by observed_on desc`, [household, artikel.produkt_id]) ?? [];
  return (
    <Seite eyebrow={p?.kategorie ?? "Preis prüfen"} titel={artikel.produkt} zurueck="preise">
      <div className="spalten">
        <div className="spalte">
          <ArtikelKopf bild={artikel.bild}>
            <b>{artikel.name}</b>
            <span className="text-fein text-ink2">{[artikel.marke, packungText(artikel.packung)].filter(Boolean).join(" · ")}</span>
            {artikel.ean && <small className="num">EAN {artikel.ean}</small>}
          </ArtikelKopf>
          <AlarmListe alarme={alarme} mitProdukt={false} />
          {p && <Abschnitt titel="Preise pro Laden"><PreisVergleich produktId={artikel.produkt_id} vergleich={p.comparison_unit} /></Abschnitt>}
          <Verbrauch produktId={artikel.produkt_id} />
        </div>
        <div className="spalte klebt">
          <RegalpreisFormular artikel={artikel.id} />
          <div className="flex flex-wrap gap-3">
            <button className="btn" onClick={onWeiter}><Icon name="strichcode" />Nächster Artikel</button>
            <AufDieListe name={artikel.produkt} />
            <a className="btn btn-soft" href={`#/preise/${artikel.produkt_id}`}>Zum Produkt</a>
          </div>
        </div>
      </div>
    </Seite>
  );
}
