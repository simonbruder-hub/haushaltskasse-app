import { useEffect, useMemo, useState } from "react";
import { db, useQuery } from "../db/client";
import { geld, heute, zahl } from "../lib/format";
import { belegLaden, belegSpeichern, ladenAnlegen, type Beleg, type BelegArt, type Position } from "../lib/belege";
import { aufteilung } from "../lib/aufteilung";
import { persoenlich, topfOptionen, zahlKonten } from "../lib/auswahl";
import { useHaushalt } from "../lib/haushalt";
import { go } from "../lib/router";
import { scanDateiSetzen } from "../scan/einstellung";
import { KategorieWahl, KontoWahl, LadenWahl, TopfChips, useKategorien, useLaeden, type LadenAuswahl } from "../ui/Auswahl";
import { DateiKnopf, Feld, Schalter, Seg, Seite, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { WerTraegt } from "../ui/WerTraegt";

// Aus einem gescannten Beleg: Typ, Produkt, Kürzel, Artikel, Packung und Menge laufen beim Bearbeiten unverändert mit
interface PosForm { text: string; betrag: string; rabatt: string; kategorie: string | null; topf: string | null; mit?: Partial<Position> }
const LEER: PosForm = { text: "", betrag: "", rabatt: "", kategorie: null, topf: null };
const ZAHLARTEN: [string, string][] = [["debit_card", "Karte"], ["twint", "Twint"], ["cash", "Bar"], ["bank_transfer", "Überweisung"], ["credit_card", "Kreditkarte"]];
const GUTSCHEINE: [string, string][] = [["loyalty_points", "Punkte"], ["voucher", "Gutschein"], ["gift_card", "Geschenkkarte"], ["reka", "Reka"], ["lunch_check", "Lunch-Check"]];
const betragText = (v: number | null | undefined) => (v ? v.toFixed(2) : "");
const anzahlText = (n: number, einzahl: string, mehrzahl: string) => (n ? `${n} ${n === 1 ? einzahl : mehrzahl}` : null);

/** Beleg von Hand erfassen oder einen gespeicherten bearbeiten */
export function Erfassen({ id }: { id?: string }) {
  const { household, ich, konten, personen } = useHaushalt();
  const aktion = useAktion();
  const kats = useKategorien();
  const laeden = useLaeden();
  const zm = useQuery<{ id: string; account_id: string; kind: string; label: string; card_last4: string | null }>(
    `select id, account_id, kind, label, card_last4 from payment_method where household_id = $1 and archived_at is null order by label`, [household]) ?? [];
  const bezahlKonten = zahlKonten(konten);
  const eigenesKonto = bezahlKonten.find((k) => k.kind === "privat" && k.owners.length === 1 && k.owners[0].person_id === ich)?.id ?? bezahlKonten[0]?.id ?? null;

  const [art, setArt] = useState<BelegArt>("purchase");
  const [betrag, setBetrag] = useState("");
  const [datum, setDatum] = useState(heute());
  const [laden, setLaden] = useState<LadenAuswahl>(null);
  const [kategorie, setKategorie] = useState<string | null>(null);
  const [topfWahl, setTopfWahl] = useState<string | null>(null);
  const [konto, setKonto] = useState<string | null>(null);
  const [zahlart, setZahlart] = useState("debit_card");
  const [zahlungsmittel, setZahlungsmittel] = useState<string | null>(null);
  const [gutscheine, setGutscheine] = useState<{ art: string; betrag: string }[]>([]);
  const [aufteilen, setAufteilen] = useState(false);
  const [positionen, setPositionen] = useState<PosForm[]>([]);
  const [notiz, setNotiz] = useState("");
  const [waehrung, setWaehrung] = useState("CHF");
  const [kurs, setKurs] = useState("1");
  const [details, setDetails] = useState(false);
  const [busy, setBusy] = useState(false);

  // Bearbeiten: gespeicherten Beleg laden
  useEffect(() => {
    if (!id) return;
    (async () => {
      const b = await belegLaden(await db(), id);
      if (!b) return;
      setArt(b.art); setBetrag(betragText(b.total)); setDatum(b.datum); setLaden(b.laden ? { id: b.laden } : null); setKategorie(b.kategorie); setTopfWahl(b.topf);
      setNotiz(b.notiz ?? ""); setWaehrung(b.waehrung ?? "CHF"); setKurs(String(b.kurs ?? 1));
      const haupt = b.zahlungen.find((z) => z.konto) ?? null;
      if (haupt) { setKonto(haupt.konto); setZahlart(haupt.art); setZahlungsmittel(haupt.zahlungsmittel ?? null); }
      const scheine = b.zahlungen.filter((z) => !z.konto);
      setGutscheine(scheine.map((z) => ({ art: z.art, betrag: betragText(z.betrag) })));
      setAufteilen(b.positionen.length > 0);
      setPositionen(b.positionen.map((p) => ({ text: p.text, betrag: betragText(p.betrag), rabatt: betragText(p.rabatt), kategorie: p.kategorie, topf: p.topf,
        mit: { typ: p.typ, produkt: p.produkt, kuerzel: p.kuerzel, artikel: p.artikel, packung: p.packung, menge: p.menge, einheit: p.einheit, einzelpreis: p.einzelpreis } })));
      setDetails(b.positionen.length > 0 || scheine.length > 0 || !!b.notiz || (!!b.waehrung && b.waehrung !== "CHF"));
    })();
  }, [id]);

  // Kurs für Fremdwährung: zuletzt verwendeter, sonst Richtwert
  useEffect(() => {
    if (waehrung === "CHF") { setKurs("1"); return; }
    if (id) return;
    (async () => {
      const d = await db();
      const r = (await d.query<{ k: string }>(`select fx_rate::text k from transaction_header where currency = $1 order by booking_date desc limit 1`, [waehrung])).rows[0];
      setKurs(r?.k ?? (waehrung === "EUR" ? "0.94" : "0.80"));
    })();
  }, [waehrung, id]);

  const kontoAktiv = konto ?? eigenesKonto;
  const zahler = konten.find((k) => k.id === kontoAktiv)?.owners ?? [];
  const zahlerPerson = zahler.length === 1 ? zahler[0].person_id : ich;
  const katObj = kats.find((k) => k.id === kategorie);
  const opts = topfOptionen(konten, personen);
  const topf = topfWahl ?? katObj?.default_cost_account_id ?? persoenlich(konten, zahlerPerson) ?? persoenlich(konten, ich) ?? opts[0]?.id ?? null;
  const topfName = opts.find((o) => o.id === topf)?.label ?? konten.find((o) => o.id === topf)?.name ?? "ohne Topf";

  const total = zahl(betrag);
  const k = waehrung === "CHF" ? 1 : zahl(kurs) || 1;
  const gutscheinSumme = gutscheine.reduce((s, g) => s + zahl(g.betrag), 0);
  const posSumme = positionen.reduce((s, p) => s + zahl(p.betrag), 0);
  const rest = Math.round((total - (aufteilen ? posSumme : 0)) * 100) / 100;

  const anteile = useMemo(() => {
    const zeilen = aufteilen ? positionen.map((p) => ({ betrag: zahl(p.betrag), rabatt: zahl(p.rabatt), topf: p.topf })) : [];
    const zahlungen = [...gutscheine.map((g) => ({ betrag: zahl(g.betrag), konto: null })), { betrag: total - gutscheinSumme, konto: kontoAktiv }];
    return aufteilung({ art, total, kurs: k, topf: topf ?? "", positionen: zeilen, zahlungen }, konten);
  }, [aufteilen, positionen, total, topf, gutscheine, gutscheinSumme, kontoAktiv, konten, k, art]);

  const speichern = async () => {
    setBusy(true);
    let neu = "";
    const ok = await aktion(async () => {
      const rp = (x: number) => Math.round(x * 100);
      if (rp(gutscheinSumme) > rp(total)) throw new Error("Die Gutscheine sind höher als das Total.");
      if (!kontoAktiv && rp(gutscheinSumme) < rp(total)) throw new Error("Bitte wählen, von welchem Konto bezahlt wurde.");
      const d = await db();
      const neuerLaden = laden && "neu" in laden ? laden.neu.trim() : "";
      const ladenId = laden && "id" in laden ? laden.id : neuerLaden ? await ladenAnlegen(d, household, neuerLaden) : null;
      const ladenName = neuerLaden || laeden.find((l) => l.id === ladenId)?.name;
      const b: Beleg = {
        id, household, art, datum, laden: ladenId, bezeichnung: notiz.trim() || ladenName || katObj?.name || null,
        total, waehrung, kurs: k, topf: topf!, kaeufer: zahlerPerson ?? personen.find((p) => p.role === "adult")!.id, kategorie,
        positionen: aufteilen ? positionen.map((p) => ({ ...p.mit, text: p.text, betrag: zahl(p.betrag), rabatt: zahl(p.rabatt) || undefined, kategorie: p.kategorie ?? kategorie, topf: p.topf })) : [],
        zahlungen: [
          ...gutscheine.map((g) => ({ art: g.art, betrag: zahl(g.betrag), konto: null, label: GUTSCHEINE.find(([v]) => v === g.art)?.[1] ?? null })),
          { art: zahlart, betrag: Math.round((total - gutscheinSumme) * 100) / 100, konto: kontoAktiv, zahlungsmittel },
        ],
        notiz: notiz.trim() || null,
      };
      neu = await belegSpeichern(d, b);
    }, id ? "Änderung gespeichert" : "Gespeichert");
    setBusy(false);
    if (ok && location.hash.startsWith("#/erfassen")) go(id ? `belege/${neu}` : "belege");   // nur, wenn man noch hier ist
  };

  const setPos = (i: number, p: Partial<PosForm>) => setPositionen(positionen.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const setSchein = (i: number, g: Partial<{ art: string; betrag: string }>) => setGutscheine(gutscheine.map((x, j) => (j === i ? { ...x, ...g } : x)));
  const gesetzt = [anzahlText(gutscheine.length, "Gutschein", "Gutscheine"), aufteilen && anzahlText(positionen.length, "Position", "Positionen"), notiz.trim() && "Notiz", waehrung !== "CHF" && waehrung].filter(Boolean);

  return (
    <Seite titel={id ? "Beleg bearbeiten" : "Beleg erfassen"} zurueck={id ? `belege/${id}` : undefined}>
      <div className="spalten formular">
        <div className="spalte">
          {!id && (
            <div className="flex flex-wrap gap-2">
              <a href="#/scan/kamera" className="btn btn-soft flex-auto"><Icon name="kamera" />Fotografieren</a>
              <DateiKnopf icon="datei" text="Foto oder PDF" label="Beleg aus Datei" accept="image/*,application/pdf" onDatei={(f) => { scanDateiSetzen(f); go("scan"); }} />
            </div>
          )}
          <section className="card p-6 grid gap-6">
            <Seg label="Art" wert={art} onChange={setArt} optionen={[["purchase", "Einkauf"], ["bill", "Rechnung"], ["refund", "Gutschrift"]]} />
            <div className="flex flex-wrap items-end gap-6">
              <div className="grid gap-2 flex-[2_1_220px]">
                <label className="betrag-feld"><span>{waehrung}</span>
                  <input aria-label="Betrag" inputMode="decimal" placeholder="0.00" value={betrag} onChange={(e) => setBetrag(e.target.value)} autoFocus={!id} />
                </label>
                {waehrung !== "CHF" && total > 0 && <small className="hinweis num">≈ CHF {geld(total * k)}</small>}
                {art === "refund" && <small className="hinweis">Geld, das zurückkommt</small>}
              </div>
              <div className="flex-[1_1_170px]"><Feld label="Datum"><input type="date" className="input" value={datum} onChange={(e) => setDatum(e.target.value || heute())} /></Feld></div>
            </div>
          </section>

          <Feld gruppe label={art === "bill" ? "Von wem" : "Wo"}><LadenWahl wert={laden} onChange={setLaden} /></Feld>
          <Feld gruppe label="Was"><KategorieWahl wert={kategorie} onChange={setKategorie} /></Feld>
          <Feld gruppe label="Für wen" hinweis={topfWahl ? undefined : katObj?.default_cost_account_id ? `Vorschlag aus «${katObj.name}»` : "Vorschlag: der persönliche Topf der Person, die bezahlt"}>
            <TopfChips wert={topf} onChange={setTopfWahl} />
          </Feld>
          <Feld gruppe label={art === "refund" ? "Zurück auf" : "Bezahlt von"}>
            <KontoWahl wert={kontoAktiv} onChange={(a) => { setKonto(a); setZahlungsmittel(null); }} />
          </Feld>

          <button type="button" className="aufklappen" onClick={() => setDetails(!details)} aria-expanded={details}>
            <span className="zt"><b>Weitere Angaben</b><small>{gesetzt.length ? gesetzt.join(", ") : "Karte oder bar, Gutschein, Positionen, Notiz, Währung"}</small></span>
            <Icon name="rechts" />
          </button>

          {details && <>
            <Feld gruppe label="Womit">
              <div className="wahl-gruppe" data-gleiten="">
                {zm.filter((z) => z.account_id === kontoAktiv).map((z) => (
                  <button type="button" key={z.id} className="wahl" aria-pressed={zahlungsmittel === z.id} onClick={() => { setZahlungsmittel(z.id); setZahlart(z.kind); }}>
                    <Icon name="karte" />{z.label}{z.card_last4 ? ` ··${z.card_last4}` : ""}
                  </button>
                ))}
                {ZAHLARTEN.map(([v, t]) => (
                  <button type="button" key={v} className="wahl" aria-pressed={!zahlungsmittel && zahlart === v} onClick={() => { setZahlart(v); setZahlungsmittel(null); }}>{t}</button>
                ))}
              </div>
            </Feld>

            <Feld gruppe label="Gutschein oder Punkte" hinweis={gutscheine.length > 0
              ? `Vom Konto: ${waehrung} ${geld(Math.max(total - gutscheinSumme, 0))}. Ein Gutschein ändert nicht, wer was trägt.` : undefined}>
              {gutscheine.map((g, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <select className="input flex-[1_1_120px]" aria-label="Art des Gutscheins" value={g.art} onChange={(e) => setSchein(i, { art: e.target.value })}>
                    {GUTSCHEINE.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                  <input className="input mono flex-[1_1_96px]" inputMode="decimal" aria-label="Betrag des Gutscheins" placeholder="0.00" value={g.betrag} onChange={(e) => setSchein(i, { betrag: e.target.value })} />
                  <button type="button" className="icon-btn" aria-label="Gutschein entfernen" onClick={() => setGutscheine(gutscheine.filter((_, j) => j !== i))}><Icon name="x" /></button>
                </div>
              ))}
              <button type="button" className="btn justify-self-start" onClick={() => setGutscheine([...gutscheine, { art: "loyalty_points", betrag: "" }])}><Icon name="plus" />Gutschein hinzufügen</button>
            </Feld>

            <div className="grid gap-4">
              <Schalter an={aufteilen} titel="In Positionen aufteilen" text="Wenn ein Teil in einen anderen Topf gehört, zum Beispiel Shampoo nur für dich"
                onChange={(an) => { setAufteilen(an); if (an && !positionen.length) setPositionen([LEER]); }} />
              {aufteilen && <>
                {positionen.map((p, i) => (
                  <div key={i} className="card p-4 grid gap-4" role="group" aria-label={`Angaben Position ${i + 1}`}>
                    <div className="flex gap-2 items-center">
                      <input className="input flex-[2_1_120px]" aria-label={`Position ${i + 1}`} placeholder="Shampoo" value={p.text} onChange={(e) => setPos(i, { text: e.target.value })} />
                      <input className="input mono flex-[1_1_88px]" inputMode="decimal" aria-label={`Betrag Position ${i + 1}`} placeholder="0.00" value={p.betrag} onChange={(e) => setPos(i, { betrag: e.target.value })} />
                      <button type="button" className="icon-btn -mr-2" aria-label={`Position ${i + 1} entfernen`} onClick={() => setPositionen(positionen.filter((_, j) => j !== i))}><Icon name="x" /></button>
                    </div>
                    <TopfChips label={`Topf Position ${i + 1}`} wert={p.topf} erben={topfName} onChange={(t) => setPos(i, { topf: t })} />
                    <div className="flex flex-wrap gap-2">
                      <select className="input flex-[2_1_160px]" aria-label={`Kategorie Position ${i + 1}`} value={p.kategorie ?? ""} onChange={(e) => setPos(i, { kategorie: e.target.value || null })}>
                        <option value="">Kategorie wie Beleg</option>
                        {kats.map((c) => <option key={c.id} value={c.id}>{c.bereich} · {c.name}</option>)}
                      </select>
                      <input className="input mono flex-[1_1_96px]" inputMode="decimal" aria-label={`Rabatt Position ${i + 1}`} placeholder="Rabatt" value={p.rabatt} onChange={(e) => setPos(i, { rabatt: e.target.value })} />
                    </div>
                  </div>
                ))}
                <button type="button" className="btn justify-self-start" onClick={() => setPositionen([...positionen, LEER])}><Icon name="plus" />Position hinzufügen</button>
                <p className={`text-fein ${rest < 0 ? "text-rot font-bold" : "text-ink2"}`} aria-live="polite">
                  {rest < 0 ? `Die Positionen sind ${geld(-rest)} höher als das Total.` : rest > 0 ? `Rest ${geld(rest)}: zählt als «Übriges» zu «${topfName}».` : "Positionen und Total stimmen überein."}
                </p>
              </>}
            </div>

            <Feld label="Notiz"><input className="input" placeholder="Wocheneinkauf" value={notiz} onChange={(e) => setNotiz(e.target.value)} /></Feld>
            <div className="flex flex-wrap gap-4">
              <div className="flex-[1_1_140px]"><Feld label="Währung"><select className="input" value={waehrung} onChange={(e) => setWaehrung(e.target.value)}><option>CHF</option><option>EUR</option><option>USD</option></select></Feld></div>
              {waehrung !== "CHF" && <div className="flex-[1_1_140px]"><Feld label={`Kurs (CHF pro ${waehrung})`}><input className="input mono" inputMode="decimal" value={kurs} onChange={(e) => setKurs(e.target.value)} /></Feld></div>}
            </div>
          </>}
        </div>

        <div className="spalte klebt">
          <section className="card p-6 grid gap-4">
            <h2 className="text-t4">Wer trägt was</h2>
            {total > 0 && topf ? <WerTraegt anteile={anteile} gutschrift={art === "refund"} /> : <p className="hinweis">Sobald der Betrag dasteht, siehst du hier die Anteile.</p>}
          </section>
          <div className="speichern">
            <button className="btn btn-primary btn-big" disabled={busy || total <= 0 || !topf || (aufteilen && rest < 0)} onClick={speichern}>
              {id ? "Änderung speichern" : "Speichern"}{total > 0 ? ` · ${waehrung} ${geld(total)}` : ""}
            </button>
          </div>
        </div>
      </div>
    </Seite>
  );
}
