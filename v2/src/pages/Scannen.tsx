import { useEffect, useRef, useState } from "react";
import { db } from "../db/client";
import { geld, heute, zahl } from "../lib/format";
import { aufteilung } from "../lib/aufteilung";
import { topfOptionen, zahlKonten } from "../lib/auswahl";
import { useHaushalt } from "../lib/haushalt";
import { go } from "../lib/router";
import { bildVorbereiten, sha256, zuBase64 } from "../scan/bild";
import { entwurfBauen, entwurfSpeichern, zeilenSumme, zuordnen, type ScanEntwurf, type ScanZeile } from "../scan/entwurf";
import { kiEinstellung, scanDateiNehmen } from "../scan/einstellung";
import { KiFehler, kiLesen, MODELLE, type Teil } from "../scan/ki";
import { ocrLesen } from "../scan/ocr";
import { Kamera } from "../scan/dokument/Kamera";
import { zusammensetzen } from "../scan/dokument/seite";
import { packungText, vergleichFuer } from "../produkte/menge";
import { KategorieWahl, KontoWahl, LadenVorschlaege, PackungEingabe, TopfChips, useKategorien, useLaeden, type PackungText } from "../ui/Auswahl";
import { Abschnitt, DateiKnopf, Feld, Hinweis, Seg, Seite, Sheet, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { WerTraegt } from "../ui/WerTraegt";
import { ZAHLART_TEXT } from "./BelegDetail";
import type { Abweichung } from "../scan/pruefen";

type Phase = { art: "waehlen" } | { art: "kamera" } | { art: "lesen"; text: string; anteil: number | null } | { art: "fehler"; text: string; offlineMoeglich: boolean } | { art: "pruefen" };

/** Wie sicher die Zuordnung einer Position ist: Farbe des Punkts und Text. Was die App schon gelernt hat, braucht keinen. */
const STATUS: Record<ScanZeile["status"], [string, string] | null> = {
  sicher: null, bekannt: ["var(--warn)", "Vorschlag"], ki: ["var(--k-zweck)", "Vorschlag der KI"], neu: ["var(--line2)", "neu"], pruefen: ["var(--rot)", "bitte prüfen"],
};
const DATEIEN = "image/*,application/pdf";

/** Was gelesen wird: eine gewählte Datei (Foto oder PDF) oder die Seiten aus dem Dokumentscanner (von oben nach unten) */
type Quelle = { datei: File } | { seiten: Blob[] };

export function Scannen({ kamera: mitKamera = false }: { kamera?: boolean }) {
  const { household, konten, ich } = useHaushalt();
  const kats = useKategorien();
  const aktion = useAktion();
  const ki = kiEinstellung();
  const [phase, setPhase] = useState<Phase>(mitKamera ? { art: "kamera" } : { art: "waehlen" });
  const [entwurf, setEntwurf] = useState<ScanEntwurf | null>(null);
  const [vorschauBild, setVorschauBild] = useState<string | null>(null);
  const [konto, setKonto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const letzte = useRef<Quelle | null>(null);
  const ohneKamera = useRef<HTMLInputElement>(null);

  useEffect(() => { const f = scanDateiNehmen(); if (f) lesen({ datei: f }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (vorschauBild) URL.revokeObjectURL(vorschauBild); }, [vorschauBild]);

  const eigenesKonto = zahlKonten(konten).find((k) => k.kind === "privat" && k.owners.length === 1 && k.owners[0].person_id === ich)?.id ?? zahlKonten(konten)[0]?.id ?? null;

  async function lesen(q: Quelle, erzwingeOffline = false) {
    letzte.current = q;
    const f = "datei" in q ? q.datei : null;
    const pdf = !!f && (f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    setEntwurf(null);
    setPhase({ art: "lesen", text: "Bild wird vorbereitet", anteil: null });
    try {
      // Mehrere Seiten: jede einzeln an die Erkennung, für die Ablage untereinander zu einem Bild
      const seiten = "seiten" in q ? await Promise.all(q.seiten.map((b) => bildVorbereiten(b))) : null;
      const vorb = pdf ? null : seiten
        ? { ablage: seiten.length === 1 ? seiten[0].ablage : await zusammensetzen(seiten.map((x) => x.ablage)), abschnitte: seiten.flatMap((x) => x.abschnitte) }
        : await bildVorbereiten(f!);
      const sha = await sha256(pdf ? f! : vorb!.ablage);
      if (vorb) setVorschauBild(URL.createObjectURL(vorb.ablage));
      const d = await db();
      // direkt aus der Datenbank: beim Öffnen der Seite sind die Kategorien im Hook evtl. noch nicht geladen
      const katNamen = (await d.query<{ name: string }>(`select c.name from category c join life_area la on la.id = c.life_area_id
         where c.household_id = $1 and c.archived_at is null and la.archived_at is null order by la.sort, c.sort`, [household])).rows.map((k) => k.name);
      // Bekannte Produkte (die häufigsten zuerst): die KI übernimmt deren Namen, so entstehen keine Doppelten
      const produkte = (await d.query<{ name: string }>(`select p.name from master_product p left join line_item l on l.master_product_id = p.id
         where p.household_id = $1 and p.deleted_at is null group by p.id, p.name order by count(l.id) desc, p.name limit 200`, [household])).rows.map((p) => p.name);
      let extraktion, abweichungen: Abweichung[] = [], quelle: "ki" | "ocr" = "ki", protokoll: ScanEntwurf["protokoll"] = null;
      const kiMoeglich = ki && navigator.onLine && !erzwingeOffline;
      if (kiMoeglich) {
        try {
          const teile: Teil[] = pdf ? [{ art: "pdf", daten: await zuBase64(f!) }] : await Promise.all(vorb!.abschnitte.map(async (b) => ({ art: "bild" as const, daten: await zuBase64(b) })));
          const r = await kiLesen({ teile, kategorien: katNamen, produkte, heute: heute(), schluessel: ki.schluessel, modell: ki.modell, status: (t) => setPhase({ art: "lesen", text: t, anteil: null }) });
          extraktion = r.extraktion; abweichungen = r.abweichungen;
          protokoll = { modell: r.modell, requestId: r.requestId, tokensIn: r.tokensIn, tokensOut: r.tokensOut, kostenUsd: r.kostenUsd, roh: r.roh, parsed: r.extraktion };
        } catch (e) {
          if (pdf || !(e instanceof KiFehler && e.offline)) throw e;
          quelle = "ocr";   // kein Netz: offline weiterlesen
        }
      }
      if (!extraktion) {
        if (pdf) throw new KiFehler("PDF-Belege liest nur die KI-Erkennung. Bitte in den Einstellungen einrichten oder ein Foto aufnehmen.");
        quelle = "ocr";
        setPhase({ art: "lesen", text: "Texterkennung auf dem Gerät", anteil: 0 });
        extraktion = await ocrLesen(seiten ? seiten.map((x) => x.ablage) : [vorb!.ablage], (a) => setPhase({ art: "lesen", text: "Texterkennung auf dem Gerät", anteil: a }));
      }
      const e = await entwurfBauen(d, {
        household, extraktion, quelle, kanal: pdf ? "receipt_pdf" : "receipt_image", abweichungen, heute: heute(),
        datei: { blob: pdf ? f! : vorb!.ablage, sha, mime: pdf ? "application/pdf" : "image/jpeg" }, protokoll,
      });
      if (quelle === "ocr" && ki && !erzwingeOffline) e.hinweise.unshift("Ohne Internet auf dem Gerät gelesen. Bitte die Positionen prüfen.");
      setEntwurf(e);
      setKonto(e.zahlungen.find((z) => z.konto)?.konto ?? eigenesKonto);
      setPhase({ art: "pruefen" });
    } catch (e) {
      console.error(e);
      setPhase({ art: "fehler", text: e instanceof Error ? e.message : String(e), offlineMoeglich: !pdf && !erzwingeOffline });
    }
  }

  const waehlen = (f: File) => { lesen({ datei: f }); };
  if (phase.art === "kamera") {
    return (
      <Seite eyebrow="Beleg scannen" titel="Kamera">
        <input ref={ohneKamera} type="file" accept="image/*" capture="environment" hidden aria-label="Foto aufnehmen" onChange={(e) => { const f = e.target.files?.[0]; if (f) waehlen(f); }} />
        <Kamera onAbbrechen={() => (mitKamera ? go("erfassen") : setPhase({ art: "waehlen" }))}
          onOhneKamera={() => ohneKamera.current?.click()}
          onFertig={(seiten) => { lesen({ seiten: seiten.map((x) => x.blob) }); seiten.forEach((x) => URL.revokeObjectURL(x.url)); }} />
      </Seite>
    );
  }
  if (phase.art === "waehlen") {
    return (
      <Seite titel="Beleg scannen" text={<KiHinweis />} zurueck="erfassen">
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-primary" onClick={() => setPhase({ art: "kamera" })}><Icon name="kamera" />Beleg fotografieren</button>
          <DateiKnopf icon="datei" text="Foto oder PDF wählen" accept={DATEIEN} onDatei={waehlen} />
        </div>
      </Seite>
    );
  }
  if (phase.art === "lesen") {
    return (
      <Seite eyebrow="Beleg scannen" titel="Wird gelesen">
        <div className="card p-6 grid gap-6 justify-items-center text-center">
          {vorschauBild ? <span className="lese-bild"><img src={vorschauBild} alt="Foto des Belegs" /></span> : <Icon name="beleg" size={48} className="text-muted" />}
          <p className="font-bold" role="status">{phase.text}</p>
          {phase.anteil != null && <span className="balken w-full max-w-md" aria-hidden="true"><i style={{ "--anteil": phase.anteil } as React.CSSProperties} /></span>}
        </div>
      </Seite>
    );
  }
  if (phase.art === "fehler") {
    return (
      <Seite eyebrow="Beleg scannen" titel="Nicht gelesen" zurueck="erfassen">
        <Hinweis art="rot"><p>{phase.text}</p></Hinweis>
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-primary" onClick={() => letzte.current && lesen(letzte.current)}><Icon name="aktualisieren" />Nochmals versuchen</button>
          {phase.offlineMoeglich && <button className="btn" onClick={() => letzte.current && lesen(letzte.current, true)}><Icon name="wolke_aus" />Ohne KI auf dem Gerät lesen</button>}
          <DateiKnopf icon="datei" text="Anderes Foto wählen" accept={DATEIEN} onDatei={waehlen} />
          <a className="btn btn-ghost" href="#/erfassen">Von Hand erfassen</a>
        </div>
      </Seite>
    );
  }
  if (!entwurf) return null;
  return <Pruefen e={entwurf} setE={setEntwurf} konto={konto} setKonto={setKonto} bild={vorschauBild} busy={busy} kats={kats}
    speichern={async () => {
      setBusy(true);
      let id = "";
      const ok = await aktion(async () => { id = await entwurfSpeichern(await db(), entwurf, { household, konto: konto ?? eigenesKonto!, konten, ich, kategorien: kats }); }, "Beleg gespeichert");
      setBusy(false);
      if (ok && location.hash.startsWith("#/scan")) go(`belege/${id}`);   // nur, wenn man noch hier ist
    }} />;
}

function KiHinweis() {
  const ki = kiEinstellung();
  const m = MODELLE.find((x) => x.id === ki?.modell);
  return ki
    ? <>Die KI liest den Beleg ({m?.name ?? ki.modell}). Ohne Internet liest ihn das Gerät selbst.</>
    : <>Das Gerät liest den Beleg selbst. Genauer und mit Kategorien liest ihn eine KI, die du in den <a href="#/einstellungen" className="underline">Einstellungen</a> einrichtest.</>;
}

const NEUE_ZEILE: Omit<ScanZeile, "key" | "kategorie"> = { raw: "Position", name: "Position", typ: "product", betrag: 0, rabatt: 0, rabattText: null, korbRabatt: 0, korbText: null,
  menge: null, einheit: null, einzelpreis: null, packung: null, vergleich: "per_piece", topf: null, status: "neu", vorschlag: null, hinweis: null };

/** Gelesenen Beleg prüfen: Positionen links, rechts wer bezahlt und wer was trägt */
function Pruefen({ e, setE, konto, setKonto, bild, busy, speichern, kats }: {
  e: ScanEntwurf; setE: (e: ScanEntwurf) => void; konto: string | null; setKonto: (k: string) => void; bild: string | null;
  busy: boolean; speichern: () => void; kats: ReturnType<typeof useKategorien>;
}) {
  const { konten, personen, ich } = useHaushalt();
  const laeden = useLaeden();
  const [gross, setGross] = useState(false);
  const [bearbeiten, setBearbeiten] = useState<number | null>(null);
  const opts = topfOptionen(konten, personen);
  const { toepfe, belegTopf, hauptKategorie, zahlungen } = zuordnen(e, { konto, konten, ich, kategorien: kats });
  const topfName = (id: string | null) => opts.find((o) => o.id === id)?.label ?? konten.find((k) => k.id === id)?.name ?? "ohne Topf";
  const summe = zeilenSumme(e);
  const diff = Math.round((e.total - summe) * 100) / 100;
  const aendern = (i: number, z: Partial<ScanZeile>) => setE({ ...e, zeilen: e.zeilen.map((x, j) => (j === i ? { ...x, ...z } : x)) });
  const gutscheine = e.zahlungen.filter((z) => !z.konto && ["voucher", "gift_card", "loyalty_points", "reka", "lunch_check"].includes(z.art));
  const anteile = aufteilung({ art: e.art, total: e.total, kurs: e.kurs, topf: belegTopf ?? "", zahlungen, positionen: e.zeilen.map((z, i) => ({ ...z, topf: toepfe[i] })) }, konten);
  const z = bearbeiten != null ? e.zeilen[bearbeiten] : null;

  return (
    <Seite eyebrow={`Beleg prüfen · ${e.quelle === "ki" ? "mit KI gelesen" : "auf dem Gerät gelesen"}`} titel={e.ladenName || "Beleg"} zurueck="erfassen">
      <div className="spalten formular">
        <div className="spalte">
          <section className="card p-6 grid gap-6">
            <div className="flex items-center gap-4">
              {bild
                ? <button className="flex-none rounded-lg cursor-pointer" onClick={() => setGross(true)} aria-label="Foto gross anzeigen"><img src={bild} alt="" className="w-16 h-20 object-cover object-top rounded-lg" /></button>
                : <span className="k-ico k-zweck"><Icon name="beleg" /></span>}
              <div className="grid gap-1">
                <span className="text-fein text-muted">{e.art === "refund" ? "Gutschrift" : "Total"}{e.zeit ? `, ${e.zeit} Uhr` : ""}</span>
                <span className="betrag text-t3">{e.waehrung} {geld(e.total)}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-4">
              <div className="flex-[2_1_200px]"><Feld label="Laden"><input className="input" list="laeden" value={e.ladenName} onChange={(x) => setE({ ...e, ladenName: x.target.value, laden: null })} /></Feld></div>
              <div className="flex-[1_1_160px]"><Feld label="Datum"><input type="date" className="input" value={e.datum} onChange={(x) => x.target.value && setE({ ...e, datum: x.target.value })} /></Feld></div>
              <LadenVorschlaege laeden={laeden} />
            </div>
          </section>

          {(e.hinweise.length > 0 || e.abweichungen.length > 0) && <Hinweis art="warn">{[...e.hinweise, ...e.abweichungen].map((h, i) => <p key={i}>{h}</p>)}</Hinweis>}

          <Abschnitt titel="Positionen">
            <div data-testid="summe" className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-fein ${diff === 0 ? "text-gut" : "text-rot"}`}>
              {diff === 0
                ? <span className="flex items-center gap-2"><Icon name="haken" />{e.zeilen.length} Positionen · Summe stimmt</span>
                : <>
                    <span>Positionen <b className="num">{geld(summe)}</b>, Total <b className="num">{geld(e.total)}</b>. {diff > 0 ? `Der Rest von ${geld(diff)} zählt als «Übriges».` : `Die Positionen sind ${geld(-diff)} zu hoch.`}</span>
                    <button className="btn" onClick={() => setE({ ...e, total: summe })}>Total auf {geld(summe)} setzen</button>
                  </>}
            </div>
            <ul className="list" aria-label="Positionen">
              {e.zeilen.map((x, i) => {
                const t = toepfe[i], stand = STATUS[x.status];
                return (
                  <li key={x.key} className="row" aria-label={x.name}>
                    <span className="zt">
                      <b>{x.name}</b>
                      <small className="break-words">{[x.raw, x.menge && `${x.menge} ${x.einheit === "piece" ? "×" : x.einheit}${x.einzelpreis ? ` à ${geld(x.einzelpreis)}` : ""}`, x.packung && packungText(x.packung)].filter(Boolean).join(" · ")}</small>
                      {x.hinweis && <small className={x.status === "pruefen" ? "!text-rot" : "!text-warn"}>{x.hinweis}</small>}
                      <span className="flex flex-wrap items-center gap-2 mt-1">
                        {x.typ !== "product" ? <span className="schild">{x.typ === "deposit_or_fee" ? "Depot oder Gebühr" : "Retoure"}</span>
                          : <span className={`schild ${x.kategorie ? "" : "schild-warn"}`}>{kats.find((k) => k.id === x.kategorie)?.name ?? "Kategorie fehlt"}</span>}
                        <span className={`schild k-tag k-${opts.find((o) => o.id === t)?.kind ?? "zweck"}`}>{topfName(t)}</span>
                        {stand && <span className="flex items-center gap-2 text-klein text-muted"><i className="punkt" style={{ background: stand[0] }} />{stand[1]}</span>}
                      </span>
                    </span>
                    <span className="zahl"><b>{geld(x.betrag)}</b>{x.rabatt + x.korbRabatt > 0 && <small className="!text-gut">− {geld(x.rabatt + x.korbRabatt)}</small>}</span>
                    <button className="icon-btn -mx-3 strecke" onClick={() => setBearbeiten(i)} aria-label={`${x.name} bearbeiten`}><Icon name="rechts" /></button>
                  </li>
                );
              })}
            </ul>
            <button className="btn justify-self-start" onClick={() => { setE({ ...e, zeilen: [...e.zeilen, { ...NEUE_ZEILE, key: `neu-${Date.now()}`, kategorie: hauptKategorie }] }); setBearbeiten(e.zeilen.length); }}><Icon name="plus" />Position hinzufügen</button>
          </Abschnitt>
        </div>

        <div className="spalte klebt">
          <Feld gruppe label={e.art === "refund" ? "Zurück auf" : "Bezahlt von"}>
            <KontoWahl wert={konto} onChange={setKonto} />
            {e.zahlungen.map((p, i) => (
              <p key={i} className="flex justify-between gap-4 text-fein text-ink2">
                <span>{p.label || ZAHLART_TEXT[p.art] || p.art}{p.last4 ? ` ··${p.last4}` : ""}{gutscheine.includes(p) ? " · zählt für beide nach Anteil" : ""}</span>
                <span className="num">{geld(p.betrag)}</span>
              </p>
            ))}
          </Feld>
          <section className="card p-6 grid gap-4">
            <h2 className="text-t4">Wer trägt was</h2>
            <WerTraegt anteile={anteile} gutschrift={e.art === "refund"} />
          </section>
          <div className="speichern">
            <button className="btn btn-primary btn-big" disabled={busy || diff < 0 || !konto} onClick={speichern}>Bestätigen · {e.waehrung} {geld(e.total)}</button>
          </div>
        </div>
      </div>

      <Sheet offen={gross} onClose={() => setGross(false)} titel="Beleg">
        {bild && <img src={bild} alt="Foto des Belegs, gross" className="w-full rounded-xl" />}
      </Sheet>
      <Sheet offen={z != null} onClose={() => setBearbeiten(null)} titel="Position">
        {z && bearbeiten != null && (
          <div className="grid gap-6" key={z.key}>
            <p className="hinweis">Auf dem Beleg: {z.raw}</p>
            <div className="flex flex-wrap gap-4">
              <div className="flex-[2_1_180px]"><Feld label="Produkt"><input className="input" value={z.name} onChange={(x) => aendern(bearbeiten, { name: x.target.value })} /></Feld></div>
              <div className="flex-[1_1_100px]"><Feld label="Betrag"><input className="input mono" inputMode="decimal" defaultValue={z.betrag ? z.betrag.toFixed(2) : ""} placeholder="0.00" onChange={(x) => aendern(bearbeiten, { betrag: zahl(x.target.value) })} /></Feld></div>
            </div>
            <Seg label="Art der Position" wert={z.typ} onChange={(v) => aendern(bearbeiten, { typ: v })} optionen={[["product", "Ware"], ["deposit_or_fee", "Depot, Gebühr"], ["refund_or_return", "Retoure"]]} />
            {z.typ === "product" && !(z.menge && z.einheit !== "piece") && <PackungFeld z={z} aendern={(v) => aendern(bearbeiten, v)} />}
            {z.typ === "product" && <Feld gruppe label="Kategorie"><KategorieWahl wert={z.kategorie} onChange={(v) => aendern(bearbeiten, { kategorie: v, topf: null })} /></Feld>}
            <Feld gruppe label="Für wen"><TopfChips wert={toepfe[bearbeiten]} onChange={(v) => aendern(bearbeiten, { topf: v })} /></Feld>
            <div className="flex flex-wrap justify-between gap-3">
              <button className="btn btn-danger" onClick={() => { setE({ ...e, zeilen: e.zeilen.filter((_, j) => j !== bearbeiten) }); setBearbeiten(null); }}><Icon name="muell" />Position entfernen</button>
              <button className="btn btn-primary" onClick={() => setBearbeiten(null)}>Fertig</button>
            </div>
          </div>
        )}
      </Sheet>
    </Seite>
  );
}

/** Packungsgrösse einer Position: Grundlage für den Preis pro kg, l oder Stück */
function PackungFeld({ z, aendern }: { z: ScanZeile; aendern: (v: Partial<ScanZeile>) => void }) {
  const [text, setText] = useState<PackungText>({ groesse: z.packung ? String(z.packung.groesse) : "", einheit: z.packung?.einheit ?? "g", anzahl: String(z.packung?.anzahl ?? 1) });
  return (
    <Feld gruppe label="Packung" hinweis="Für den Preisvergleich pro kg, l oder Stück. Leer lassen, wenn unbekannt.">
      <PackungEingabe wert={text} onChange={(p) => {
        setText(p);
        const groesse = zahl(p.groesse);
        aendern(groesse > 0 ? { packung: { groesse, einheit: p.einheit, anzahl: Math.max(1, Math.round(zahl(p.anzahl)) || 1) }, vergleich: vergleichFuer(p.einheit) } : { packung: null });
      }} />
    </Feld>
  );
}
