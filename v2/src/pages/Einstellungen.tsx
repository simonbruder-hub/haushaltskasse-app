import { useEffect, useState } from "react";
import { db, openDb, useQuery } from "../db/client";
import { datum, monatName } from "../lib/format";
import { sicherung } from "../lib/data";
import { useHaushalt } from "../lib/haushalt";
import { eigeneVerbindung, standardVerbindung, verbindung, verbindungSpeichern } from "../lib/supabase";
import { abgleichNeu, abmelden, einladen, haushaltVerbinden, ichBin, syncPruefen, useSync } from "../lib/sync";
import { Abschnitt, Avatar, farbe, Feld, LoeschKnopf, Seite, Sheet, useAktion, useToast } from "../ui/kit";
import { kiEinstellung, kiSpeichern } from "../scan/einstellung";
import { kostenText, MODELLE, STANDARD_MODELL } from "../scan/ki";
import { Icon, type IconName } from "../ui/Icon";
import { CodeLogin, VerbindungFormular } from "../ui/Anmeldung";

declare const __BUILD__: string;

export function Einstellungen() {
  const { household, ich, personen } = useHaushalt();
  const aktion = useAktion();
  return (
    <Seite titel="Einstellungen" zurueck="mehr">
      <div className="spalten gleich">
        <div className="spalte gap-12">
          <Abschnitt titel="Dieses Gerät gehört">
            <div className="wahl-gruppe" data-gleiten="" role="group" aria-label="Dieses Gerät gehört">
              {personen.filter((p) => p.role === "adult").map((p) => (
                <button key={p.id} className="wahl" aria-pressed={p.id === ich} onClick={() => aktion(() => ichBin(p.id), `Dieses Gerät gehört ${p.display_name}`)}><Avatar name={p.display_name} color={farbe(p)} size={24} />{p.display_name}</button>
              ))}
            </div>
          </Abschnitt>
          <Abgleich household={household} />
        </div>
        <div className="spalte gap-12">
          <KiErkennung />
          <PreisalarmEinstellung />
          <Daten household={household} />
          <Gefahr />
          <Abschnitt titel="Über die App">
            <p className="hinweis">Stand {typeof __BUILD__ === "string" ? __BUILD__ : "Entwicklung"}. Eure Daten liegen in einer Datenbank auf diesem Gerät. Mit dem Abgleich liegen sie zusätzlich in Supabase, geschützt durch die Anmeldung.</p>
          </Abschnitt>
        </div>
      </div>
    </Seite>
  );
}

const Stand = ({ icon, art = "privat", titel, children }: { icon: IconName; art?: string; titel: string; children: React.ReactNode }) => (
  <div className="flex gap-4 items-start"><span className={`k-ico k-${art}`}><Icon name={icon} /></span><div className="zt"><b>{titel}</b>{children}</div></div>
);

function Abgleich({ household }: { household: string }) {
  const s = useSync();
  const aktion = useAktion();
  const [verbindungZeigen, setVerbindungZeigen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const v = verbindung();
  return (
    <Abschnitt titel="Abgleich zwischen euren Geräten" text={standardVerbindung() ? "Über das gemeinsame Konto der Apps (auch Taktwerk). Ohne Anmeldung bleibt alles nur auf diesem Gerät." : "Über euer eigenes Supabase-Projekt (kostenlos). Ohne Abgleich bleibt alles nur auf diesem Gerät."}>
      <div className="card p-6 grid gap-6">
        {s.modus === "lokal" && (
          <>
            <Stand icon="wolke_aus" titel="Nur auf diesem Gerät"><small>Änderungen werden gesammelt ({s.ausstehend}) und beim ersten Abgleich hochgeladen.</small></Stand>
            <VerbindungFormular fertig={() => undefined} />
          </>
        )}
        {s.modus === "abgemeldet" && (
          <>
            <Stand icon="schluessel" art="sparen" titel="Anmelden"><small>Verbunden mit {v?.url.replace("https://", "")}. Melde dich mit deiner E-Mail an.</small></Stand>
            <CodeLogin fertig={() => aktion(haushaltVerbinden, "Verbunden und abgeglichen")} />
          </>
        )}
        {(s.modus === "bereit" || s.modus === "laeuft" || s.modus === "fehler") && (
          <>
            <Stand icon={s.modus === "fehler" ? "wolke_aus" : "wolke"} art={s.modus === "fehler" ? "kind" : "leben"} titel={s.modus === "laeuft" ? "Gleicht ab" : s.modus === "fehler" ? "Abgleich gestört" : "Verbunden"}>
              <small className="break-all">{s.email}</small>
              <small>Letzter Abgleich: {s.letzter ? `${datum(s.letzter)}, ${new Date(s.letzter).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })}` : "noch nie"} · {s.ausstehend} ausstehend</small>
              {s.fehler && <p className="text-klein text-rot">{s.fehler}</p>}
            </Stand>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-primary" disabled={s.modus === "laeuft"} onClick={() => aktion(async () => { if (!(await abgleichNeu())) throw new Error(navigator.onLine ? "Abgleich fehlgeschlagen, Details stehen oben." : "Kein Netz. Die App versucht es später nochmals."); }, "Abgeglichen")}><Icon name="aktualisieren" />Jetzt abgleichen</button>
              <button className="btn" onClick={() => aktion(async () => setCode(await einladen(household)))}><Icon name="link" />Partner einladen</button>
              <button className="btn btn-ghost" onClick={() => aktion(abmelden, "Dieses Gerät ist abgemeldet")}>Abmelden</button>
            </div>
          </>
        )}
        {v && <button className="btn btn-ghost justify-self-start -ml-5" onClick={() => setVerbindungZeigen(true)}>Verbindung ändern</button>}
      </div>
      <Sheet offen={verbindungZeigen} onClose={() => setVerbindungZeigen(false)} titel="Verbindung">
        <div className="grid gap-6">
          <VerbindungFormular fertig={() => setVerbindungZeigen(false)} />
          {eigeneVerbindung() && (
            <LoeschKnopf icon="link" text={standardVerbindung() ? "Zurück zum gemeinsamen Konto" : "Verbindung entfernen"} frage="Nochmal drücken zum Trennen" folge="Die Daten auf diesem Gerät bleiben."
              onJa={async () => { await abmelden().catch(() => undefined); verbindungSpeichern(null); await syncPruefen(); setVerbindungZeigen(false); }} />
          )}
        </div>
      </Sheet>
      <Sheet offen={!!code} onClose={() => setCode(null)} titel="Partner einladen">
        <div className="grid gap-6">
          <ol className="grid gap-2 pl-5 list-decimal text-fein text-ink2">
            <li>Auf dem anderen Gerät die App öffnen.</li>
            <li>«Einem Haushalt beitreten» wählen und anmelden.</li>
            <li>Diesen Code eingeben:</li>
          </ol>
          <p className="num select-all einladung">{code}</p>
          <p className="hinweis">Der Code ist 7 Tage gültig und funktioniert einmal.</p>
          {"share" in navigator && <button className="btn btn-primary justify-self-start" onClick={() => navigator.share({ text: `Einladung in unseren Haushalt: ${code}\nApp: ${location.href.split("#")[0]}` }).catch(() => undefined)}>Code teilen</button>}
        </div>
      </Sheet>
    </Abschnitt>
  );
}

function Daten({ household }: { household: string }) {
  const [speicher, setSpeicher] = useState<{ dauerhaft: boolean; mb: number } | null>(null);
  useEffect(() => {
    (async () => {
      const dauerhaft = (await navigator.storage?.persisted?.()) ?? false;
      const est = await navigator.storage?.estimate?.();
      setSpeicher({ dauerhaft, mb: Math.round(((est?.usage ?? 0) / 1048576) * 10) / 10 });
    })();
  }, []);
  const aktion = useAktion();
  return (
    <Abschnitt titel="Daten" text={speicher ? `${speicher.mb} MB auf diesem Gerät, ${speicher.dauerhaft ? "dauerhaft gespeichert." : "bei Platzmangel darf der Browser sie löschen. Installiert als App sind sie sicherer."}` : undefined}>
      <button className="btn justify-self-start" onClick={() => aktion(async () => {
        const blob = await sicherung(household);
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `haushalt-sicherung-${new Date().toISOString().slice(0, 10)}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }, "Sicherung erstellt")}><Icon name="download" />Sicherung herunterladen</button>
    </Abschnitt>
  );
}

function Gefahr() {
  const s = useSync();
  const offen = s.modus === "lokal" || s.modus === "abgemeldet" ? "Es gibt keinen Abgleich: Danach ist alles weg." : s.ausstehend ? `${s.ausstehend} Änderungen sind noch nicht abgeglichen und gehen verloren.` : "Was abgeglichen ist, bleibt auf dem Server.";
  return (
    <Abschnitt titel="Neu beginnen">
      <LoeschKnopf text="Alle Daten auf diesem Gerät löschen" folge={offen} onJa={async () => {
        const d = await openDb(); await d.close().catch(() => undefined);
        await new Promise((r) => { const q = indexedDB.deleteDatabase("/pglite/haushalt"); q.onsuccess = q.onerror = q.onblocked = r; });
        localStorage.removeItem("haushalt-supabase");
        location.hash = ""; location.reload();
      }} />
    </Abschnitt>
  );
}

/** Belege lesen mit Claude: Schlüssel und Modell bleiben auf diesem Gerät */
function KiErkennung() {
  const toast = useToast();
  const [ki, setKi] = useState(kiEinstellung());
  const [schluessel, setSchluessel] = useState("");
  const [modell, setModell] = useState(ki?.modell ?? STANDARD_MODELL);
  const neu = schluessel.trim();
  const ungueltig = neu !== "" && !/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(neu);
  const speichern = () => {
    const v = { schluessel: neu || ki!.schluessel, modell };
    kiSpeichern(v); setKi(v); setSchluessel("");
    toast("KI-Erkennung gespeichert");
  };
  return (
    <Abschnitt titel="Belege lesen mit KI" text="Claude von Anthropic liest Fotos und PDFs: Positionen, Rabatte, Zahlungen und passende Kategorien. Ohne KI liest das Gerät selbst, aber weniger genau.">
      <div className="grid gap-6">
        <p className="flex items-center gap-2 text-fein">
          {ki ? <><Icon name="haken" className="text-gut" /><b>Aktiv</b><span className="text-muted">Schlüssel …{ki.schluessel.slice(-4)}</span></> : <><Icon name="info" className="text-muted" />Noch nicht eingerichtet</>}
        </p>
        <div className="grid gap-2" role="radiogroup" aria-label="Genauigkeit">
          {MODELLE.map((m) => (
            <label key={m.id} className="kachel">
              <input type="radio" name="ki-modell" checked={modell === m.id} onChange={() => setModell(m.id)} />
              <span className="zt"><b>{m.name}</b><small>{m.text}</small></span>
            </label>
          ))}
        </div>
        <Feld label={ki ? "Neuer API-Schlüssel, freiwillig" : "API-Schlüssel"} hinweis="Unter console.anthropic.com bei «API Keys» erstellen und Guthaben laden. Der Schlüssel bleibt auf diesem Gerät und wird nicht abgeglichen.">
          <input className="input" type="password" autoComplete="off" placeholder="sk-ant-…" value={schluessel} onChange={(e) => setSchluessel(e.target.value)} />
        </Feld>
        {ungueltig && <p className="text-rot text-klein">Das sieht nicht wie ein Schlüssel von Anthropic aus (er beginnt mit «sk-ant-»).</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={(!ki && !neu) || ungueltig || (!!ki && !neu && modell === ki.modell)} onClick={speichern}>Speichern</button>
          {ki && <button className="btn btn-ghost" onClick={() => { kiSpeichern(null); setKi(null); toast("KI-Erkennung ausgeschaltet"); }}>KI-Erkennung ausschalten</button>}
        </div>
        <KiKosten />
        <p className="hinweis">Datenschutz: Das Belegfoto geht zur Erkennung an Anthropic und wird über dein Konto dort abgerechnet. Belegfotos bleiben sonst nur auf diesem Gerät.</p>
      </div>
    </Abschnitt>
  );
}

/** Was die KI-Erkennung auf diesem Gerät bisher gekostet hat (aus den Token-Zahlen der Antworten) */
function KiKosten() {
  const { household } = useHaushalt();
  const r = useQuery<{ monat: string; n: number; usd: string | null }>(
    `select to_char(created_at at time zone 'Europe/Zurich', 'YYYY-MM') as monat, count(*)::int as n, sum(cost_usd)::text as usd
       from scan_job where household_id = $1 and model like 'claude%' group by 1 order by 1 desc limit 3`, [household]);
  if (!r?.length) return null;
  return (
    <div className="grid gap-2" data-testid="ki-kosten">
      <b className="text-fein">Gelesene Belege</b>
      {r.map((m) => (
        <span key={m.monat} className="flex justify-between gap-4 text-fein">
          <span>{monatName(m.monat)} · {m.n} {m.n === 1 ? "Beleg" : "Belege"}</span>
          <span className="num">{kostenText(m.usd) ?? "unbekannt"}</span>
        </span>
      ))}
      <span className="hinweis">Geschätzt aus den Tokens zum Listenpreis (1 USD ≈ 0.80 CHF). Massgebend ist die Abrechnung bei Anthropic.</span>
    </div>
  );
}

/** Ab welcher Preisänderung die App warnt (gilt für den ganzen Haushalt, wird abgeglichen) */
function PreisalarmEinstellung() {
  const { household } = useHaushalt();
  const aktion = useAktion();
  const s = useQuery<{ sprung: string; packung: string }>(
    `select price_jump_threshold_pct::text as sprung, shrinkflation_min_size_drop_pct::text as packung from household_setting where household_id = $1`, [household])?.[0];
  const [sprung, setSprung] = useState<string | null>(null);
  if (!s) return null;
  const wert = sprung ?? String(Number(s.sprung));
  const n = Number(wert.replace(",", "."));
  return (
    <Abschnitt titel="Preisalarme" text="Die App warnt, wenn derselbe Artikel im gleichen Laden teurer oder günstiger wird und wenn weniger in der Packung ist.">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); aktion(async () => {
        const d = await db();
        await d.transaction(async (tx) => {
          await tx.query(`update household_setting set price_jump_threshold_pct = $2 where household_id = $1`, [household, n]);
          await tx.query(`select alle_preisalarme_rechnen($1)`, [household]);
        });
        setSprung(null);
      }, "Preisalarme angepasst"); }}>
        <Feld label="Alarm ab einer Preisänderung von (%)" hinweis={`Weniger in der Packung meldet die App ab ${Number(s.packung)} % kleinerer Packung zum gleichen Preis.`}>
          <input className="input" inputMode="decimal" value={wert} onChange={(e) => setSprung(e.target.value)} />
        </Feld>
        <button className="btn justify-self-start" disabled={!(n >= 1 && n <= 100) || n === Number(s.sprung)}>Schwelle speichern</button>
      </form>
    </Abschnitt>
  );
}
