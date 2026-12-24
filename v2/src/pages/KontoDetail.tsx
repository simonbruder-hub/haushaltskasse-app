import { useEffect, useState } from "react";
import { useQuery } from "../db/client";
import { ibanGueltig, iban as ibanFormat, isoDatum, heute } from "../lib/format";
import { KONTO_ART, kontoSpeichern, persoenlicherTopf, STATUS_TEXT, zahlungsmittelAnlegen, zahlungsmittelLoeschen, type Konto } from "../lib/data";
import { besitzText } from "../lib/gruppen";
import { useHaushalt } from "../lib/haushalt";
import { Abschnitt, Avatar, farbe, Feld, KontoIcon, Leer, LoeschSymbol, Schalter, Seite, Sheet, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";

const ZAHLART: [string, string][] = [["debit_card", "Debitkarte"], ["credit_card", "Kreditkarte"], ["twint", "Twint"], ["bank_transfer", "Überweisung"], ["ebill", "eBill"], ["cash", "Bargeld"], ["other", "Andere"]];
const IBAN_FEHLER = <span className="text-rot">Die IBAN stimmt nicht (Prüfziffer).</span>;

export function KontoDetail({ id }: { id: string }) {
  const { konten, personen, household } = useHaushalt();
  const k = konten.find((x) => x.id === id);
  const zm = useQuery<{ id: string; kind: string; label: string; card_last4: string | null; holder_person_id: string | null }>(
    `select id, kind, label, card_last4, holder_person_id from payment_method where account_id = $1 order by label`, [id]);
  const kat = useQuery<{ name: string }>(`select name from category where default_cost_account_id = $1 and archived_at is null order by name`, [id]);
  const aktion = useAktion();
  const [aktivieren, setAktivieren] = useState(false);
  const [neuZm, setNeuZm] = useState(false);
  if (!k) return <Seite titel="Nicht gefunden" zurueck="konten"><Leer icon="konten" titel="Diesen Topf gibt es nicht mehr" /></Seite>;
  return (
    <Seite eyebrow={KONTO_ART[k.kind].name} titel={k.name} zurueck="konten">
      <div className="spalten">
        <div className="spalte">
          <section className="card p-6 grid gap-4">
            <div className="flex items-center gap-4">
              <KontoIcon kind={k.kind} />
              <span className="zt"><b>{STATUS_TEXT[k.status]}</b><small>{besitzText(k, personen)}</small></span>
              <span className="avatars">{k.owners.map((o) => <Avatar key={o.person_id} name={o.name} color={farbe(o)} />)}</span>
            </div>
            {k.status === "virtual" && (
              <>
                <p className="text-fein text-ink2">Hinter diesem Topf steht noch kein Bankkonto. Bezahlt wird über ein anderes Konto, {k.owners.length > 1 ? "die App rechnet aus, wer wem etwas schuldet." : "die Ausgaben zählen trotzdem zu diesem Topf."}</p>
                <button className="btn justify-self-start" onClick={() => setAktivieren(true)}><Icon name="konten" />Als echtes Konto führen</button>
              </>
            )}
            {k.status === "active" && k.iban && <p className="num text-fein">{ibanFormat(k.iban)}{k.bank_name ? ` · ${k.bank_name}` : ""}</p>}
          </section>

          <Abschnitt titel="Angaben"><Angaben key={k.id} k={k} /></Abschnitt>
        </div>

        <div className="spalte">
          {k.owners.length === 1 && (k.kind === "privat" || k.kind === "freizeit") && (
            <Schalter an={k.is_personal_default} disabled={k.is_personal_default} titel={`Persönlicher Topf von ${k.owners[0].name}`}
              text="Hierhin gehen persönliche Ausgaben, wenn nichts anderes gewählt ist. Umstellen: beim anderen Topf einschalten."
              onChange={() => aktion(() => persoenlicherTopf(k.owners[0].person_id, k.id), "Persönlicher Topf umgestellt")} />
          )}

          <Abschnitt titel="Zahlungsmittel" text="Karten und Twint, die von diesem Konto abbuchen. Daran erkennt die App, woher eine Zahlung kam."
            aktion={<button className="btn btn-soft" onClick={() => setNeuZm(true)}><Icon name="plus" />Neu</button>}>
            {zm && zm.length ? (
              <ul className="list">
                {zm.map((z) => (
                  <li key={z.id} className="row">
                    <span className="k-ico small k-privat"><Icon name="karte" /></span>
                    <span className="zt"><b>{z.label}</b><small>{[ZAHLART.find(([v]) => v === z.kind)?.[1], z.card_last4 && `•••• ${z.card_last4}`, personen.find((p) => p.id === z.holder_person_id)?.display_name].filter(Boolean).join(" · ")}</small></span>
                    <LoeschSymbol label={`${z.label} löschen`} onJa={() => aktion(() => zahlungsmittelLoeschen(z.id), "Zahlungsmittel gelöscht")} />
                  </li>
                ))}
              </ul>
            ) : <p className="hinweis">{k.status === "virtual" ? "Kommt dazu, sobald es ein echtes Konto gibt." : "Noch keine erfasst."}</p>}
          </Abschnitt>

          {kat && kat.length > 0 && (
            <Abschnitt titel="Standard für diese Kategorien" aktion={<a href="#/kategorien" className="textlink">Kategorien<Icon name="rechts" /></a>}>
              <p className="text-fein text-ink2">{kat.map((c) => c.name).join(", ")}</p>
            </Abschnitt>
          )}

          <div className="grid gap-2 justify-items-start">
            {k.status !== "closed"
              ? <button className="btn" onClick={() => aktion(() => kontoSpeichern(k.id, { status: "closed", is_personal_default: false }), "Topf geschlossen")}>Topf schliessen</button>
              : <button className="btn" onClick={() => aktion(() => kontoSpeichern(k.id, { status: k.opening_date ? "active" : "virtual" }), "Topf wieder geöffnet")}>Wieder öffnen</button>}
            <p className="hinweis">Ein geschlossener Topf steht beim Erfassen nicht mehr zur Wahl, seine Belege bleiben. Die Aufteilung ({besitzText(k, personen)}) ist fest, damit alte Belege stimmen. Für eine andere legst du einen neuen Topf an.</p>
          </div>
        </div>
      </div>

      <Sheet offen={aktivieren} onClose={() => setAktivieren(false)} titel={`«${k.name}» wird ein echtes Konto`}><Aktivieren id={k.id} fertig={() => setAktivieren(false)} /></Sheet>
      <Sheet offen={neuZm} onClose={() => setNeuZm(false)} titel="Neues Zahlungsmittel">
        <NeuesZahlungsmittel fertig={() => setNeuZm(false)} household={household} accountId={k.id} owners={k.owners.map((o) => ({ id: o.person_id, name: o.name }))} />
      </Sheet>
    </Seite>
  );
}

function Angaben({ k }: { k: Konto }) {
  const [form, setForm] = useState({ name: "", iban: "", bank_name: "", opening_date: "", opening_balance: "", note: "" });
  const aktion = useAktion();
  // Kommt eine Änderung vom anderen Gerät, zeigt das Formular die neuen Werte
  useEffect(() => {
    setForm({ name: k.name, iban: k.iban ?? "", bank_name: k.bank_name ?? "", opening_date: isoDatum(k.opening_date), opening_balance: k.opening_balance === "0.00" ? "" : k.opening_balance, note: k.note ?? "" });
  }, [k.name, k.iban, k.bank_name, k.opening_date, k.opening_balance, k.note]);
  const geaendert = form.name !== k.name || form.iban !== (k.iban ?? "") || form.bank_name !== (k.bank_name ?? "") || form.note !== (k.note ?? "")
    || form.opening_date !== isoDatum(k.opening_date) || (form.opening_balance || "0.00") !== k.opening_balance;
  const ibanFehler = form.iban && !ibanGueltig(form.iban);
  const speichern = () => aktion(() => kontoSpeichern(k.id, {
    name: form.name.trim(), iban: form.iban.replace(/\s+/g, "").toUpperCase() || null, bank_name: form.bank_name.trim() || null,
    opening_date: form.opening_date || null, opening_balance: form.opening_balance || "0", note: form.note.trim() || null,
  }), "Gespeichert");
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); speichern(); }}>
      <Feld label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Feld>
      {k.status !== "virtual" && (
        <>
          <Feld label="IBAN" hinweis={ibanFehler ? IBAN_FEHLER : undefined}>
            <input className="input mono" autoCapitalize="characters" value={ibanFormat(form.iban)} onChange={(e) => setForm({ ...form, iban: e.target.value })} />
          </Feld>
          <div className="grid gap-4 sm:grid-cols-2">
            <Feld label="Bank"><input className="input" value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} /></Feld>
            <Feld label="Geführt seit"><input className="input" type="date" value={form.opening_date} onChange={(e) => setForm({ ...form, opening_date: e.target.value })} /></Feld>
          </div>
          <Feld label="Kontostand am Startdatum (CHF)" hinweis="Für den Kontostand in der App. Leer lassen, wenn unbekannt.">
            <input className="input mono" inputMode="decimal" value={form.opening_balance} onChange={(e) => setForm({ ...form, opening_balance: e.target.value.replace(",", ".") })} />
          </Feld>
        </>
      )}
      <Feld label="Notiz"><input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Feld>
      <button className="btn btn-primary justify-self-start" disabled={!geaendert || !form.name.trim() || !!ibanFehler}>Speichern</button>
    </form>
  );
}

function Aktivieren({ id, fertig }: { id: string; fertig: () => void }) {
  const [iban, setIban] = useState(""); const [bank, setBank] = useState(""); const [ab, setAb] = useState(heute());
  const aktion = useAktion();
  const fehler = iban && !ibanGueltig(iban);
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => kontoSpeichern(id, { status: "active", iban: iban.replace(/\s+/g, "").toUpperCase() || null, bank_name: bank || null, opening_date: ab }), "Als Konto geführt")) fertig(); }}>
      <p className="text-fein text-ink2">Alte Belege bleiben, wie sie sind. Danach könnt ihr die Karten dieses Kontos erfassen und Daueraufträge einrichten.</p>
      <Feld label="IBAN, freiwillig" hinweis={fehler ? IBAN_FEHLER : undefined}><input className="input mono" value={ibanFormat(iban)} onChange={(e) => setIban(e.target.value)} /></Feld>
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Bank"><input className="input" value={bank} onChange={(e) => setBank(e.target.value)} /></Feld>
        <Feld label="Geführt ab"><input className="input" type="date" value={ab} onChange={(e) => setAb(e.target.value)} /></Feld>
      </div>
      <button className="btn btn-primary btn-big justify-self-start" disabled={!!fehler || !ab}>Als echtes Konto führen</button>
    </form>
  );
}

function NeuesZahlungsmittel({ fertig, household, accountId, owners }: { fertig: () => void; household: string; accountId: string; owners: { id: string; name: string }[] }) {
  const [art, setArt] = useState("debit_card"); const [label, setLabel] = useState(""); const [last4, setLast4] = useState("");
  const [holder, setHolder] = useState(owners[0]?.id ?? "");
  const aktion = useAktion();
  const karte = art === "debit_card" || art === "credit_card";
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await aktion(() => zahlungsmittelAnlegen(household, { account_id: accountId, kind: art, label: label || ZAHLART.find(([v]) => v === art)![1], card_last4: karte ? last4 : null, holder: holder || null }), "Zahlungsmittel erfasst")) fertig(); }}>
      <Feld label="Art"><select className="input" value={art} onChange={(e) => setArt(e.target.value)}>{ZAHLART.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Feld>
      <Feld label="Bezeichnung"><input className="input" placeholder={ZAHLART.find(([v]) => v === art)![1]} value={label} onChange={(e) => setLabel(e.target.value)} /></Feld>
      {karte && <Feld label="Letzte 4 Ziffern" hinweis="Damit erkennt der Scanner die Karte auf dem Beleg."><input className="input mono" inputMode="numeric" maxLength={4} value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} /></Feld>}
      {owners.length > 1 && <Feld label="Karteninhaber"><select className="input" value={holder} onChange={(e) => setHolder(e.target.value)}>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Feld>}
      <button className="btn btn-primary justify-self-start" disabled={karte && last4.length > 0 && last4.length !== 4}>Zahlungsmittel erfassen</button>
    </form>
  );
}
