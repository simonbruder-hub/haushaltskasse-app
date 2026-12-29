import { useEffect, useState } from "react";
import { sichern, useLiveQuery, useQuery, db } from "./db/client";
import { KONTEN_SQL, type Konto, type Person } from "./lib/data";
import { HaushaltCtx } from "./lib/haushalt";
import { useRoute } from "./lib/router";
import { abgleichNeu, ausstehendMelden, jetztAbgleichen, listeAbgleichen, syncPruefen, TODO_TABELLEN } from "./lib/sync";
import { Icon } from "./ui/Icon";
import { Shell, Zeichen } from "./ui/Shell";
import { ToastProvider } from "./ui/kit";
import { Start } from "./pages/Start";
import { Uebersicht } from "./pages/Uebersicht";
import { Preise } from "./pages/Preise";
import { Produkt } from "./pages/Produkt";
import { PreisPruefen } from "./pages/PreisPruefen";
import { Budget } from "./pages/Budget";
import { faelligesBuchen } from "./lib/budget";
import { heute } from "./lib/format";
import { Konten } from "./pages/Konten";
import { KontoDetail } from "./pages/KontoDetail";
import { Kategorien } from "./pages/Kategorien";
import { Personen } from "./pages/Personen";
import { Einstellungen } from "./pages/Einstellungen";
import { Erfassen } from "./pages/Erfassen";
import { Belege } from "./pages/Belege";
import { BelegDetail } from "./pages/BelegDetail";
import { Ausgleich } from "./pages/Ausgleich";
import { Einkauf } from "./pages/Einkauf";
import { ToDo } from "./pages/ToDo";
import { Mehr } from "./pages/Mehr";
import { Scannen } from "./pages/Scannen";

export function App() {
  const st = useLiveQuery<{ key: string; value: string }>(`select key, value from _sync_state where key in ('household_id', 'person_id')`);
  const household = st?.find((r) => r.key === "household_id")?.value ?? null;
  const ich = st?.find((r) => r.key === "person_id")?.value ?? null;
  return (
    <ToastProvider>
      <SyncAgent />
      <NeueVersion />
      {st === null ? <Laden /> : household ? <MitHaushalt household={household} ich={ich} /> : <Start />}
    </ToastProvider>
  );
}

/** Nach einem Update übernimmt der neue Service Worker; die offene Seite läuft noch mit der alten Version.
 *  Statt ungefragt neu zu laden (eine angefangene Erfassung ginge verloren) bietet die App das Neuladen an. */
function NeueVersion() {
  const [neu, setNeu] = useState(false);
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw?.controller) return;   // erster Start: keine alte Version
    const on = () => setNeu(true);
    sw.addEventListener("controllerchange", on);
    return () => sw.removeEventListener("controllerchange", on);
  }, []);
  if (!neu) return null;
  return <button className="btn neue-version auftritt" onClick={() => location.reload()}><Icon name="aktualisieren" />Neue Version bereit: neu laden</button>;
}

function Laden() {
  const [lange, setLange] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLange(true), 2500); return () => clearTimeout(t); }, []);
  return (
    <div className="mitte">
      <div className="grid gap-4 justify-items-center max-w-sm">
        <Zeichen className="laden-zeichen" />
        <p className="text-ink2">Daten werden geladen</p>
        {lange && <p className="hinweis auftritt">Beim ersten Start richtet die App ihre Datenbank auf dem Gerät ein. Das dauert einmalig ein paar Sekunden.</p>}
      </div>
    </div>
  );
}

function MitHaushalt({ household, ich }: { household: string; ich: string | null }) {
  const hh = useQuery<{ name: string }>(`select name from household where id = $1`, [household]);
  const personen = useQuery<Person>(`select id, display_name, role, birth_date::text, sort, color, archived_at::text from person where household_id = $1 order by sort`, [household]);
  const konten = useQuery<Konto>(KONTEN_SQL, [household]);
  const route = useRoute();
  useFaelligesBuchen(household);
  if (!hh || !personen || !konten) return <Laden />;
  if (!hh.length) return <Warten />;
  const [seite, id] = route;
  let inhalt;
  switch (seite) {
    case "konten": inhalt = id ? <KontoDetail id={id} /> : <Konten />; break;
    case "kategorien": inhalt = <Kategorien />; break;
    case "personen": inhalt = <Personen />; break;
    case "einstellungen": inhalt = <Einstellungen />; break;
    case "erfassen": inhalt = <Erfassen key={id ?? "neu"} id={id} />; break;
    case "belege": inhalt = id ? <BelegDetail id={id} /> : <Belege />; break;
    case "einkauf": inhalt = <Einkauf />; break;
    case "todo": inhalt = <ToDo wand={id === "wand"} />; break;
    case "ausgleich": inhalt = <Ausgleich />; break;
    case "mehr": inhalt = <Mehr />; break;
    case "scan": inhalt = <Scannen key={id ?? "datei"} kamera={id === "kamera"} />; break;
    case "preise": inhalt = id ? <Produkt key={id} id={id} /> : <Preise />; break;
    case "budget": inhalt = <Budget reiter={id} />; break;
    case "preis-pruefen": inhalt = <PreisPruefen key={id ?? "scan"} artikelId={id} />; break;
    default: inhalt = <Uebersicht />;
  }
  return (
    <HaushaltCtx.Provider value={{ household, name: hh[0].name, ich, personen, konten }}>
      <Shell seite={seite ?? ""}>{inhalt}</Shell>
    </HaushaltCtx.Provider>
  );
}

/** Nach dem Beitritt: Daten sind noch unterwegs */
function Warten() {
  return (
    <div className="mitte">
      <div className="grid gap-4 justify-items-center max-w-sm">
        <Zeichen className="laden-zeichen" />
        <h1 className="text-t4">Haushalt wird geladen</h1>
        <p className="text-ink2">Die Daten kommen vom Server. Das dauert beim ersten Mal ein paar Sekunden.</p>
        <button className="btn" onClick={() => abgleichNeu()}>Nochmals versuchen</button>
      </div>
    </div>
  );
}

/** Hält den Abgleich am Laufen: beim Start, wenn das Netz zurückkommt, beim Zurückkehren in die App und nach Änderungen. */
function SyncAgent() {
  const outbox = useLiveQuery<{ n: number }>(`select count(*)::int as n from _outbox`);
  const n = outbox?.[0]?.n ?? 0;
  useEffect(() => {
    syncPruefen().then(() => jetztAbgleichen());
    const los = () => { jetztAbgleichen(); };
    // Geht die App in den Hintergrund, alles Ausstehende sofort in den Browser-Speicher schreiben
    const sichtbar = () => { if (document.visibilityState === "visible") los(); else sichern().catch(() => undefined); };
    addEventListener("online", los);
    document.addEventListener("visibilitychange", sichtbar);
    const t = setInterval(los, 5 * 60 * 1000);
    return () => { removeEventListener("online", los); document.removeEventListener("visibilitychange", sichtbar); clearInterval(t); };
  }, []);
  useEffect(() => {
    ausstehendMelden(n);
    if (!n) return;
    const t = setTimeout(() => { if (location.hash === "#/einkauf") listeAbgleichen(); else if (location.hash.startsWith("#/todo")) listeAbgleichen(TODO_TABELLEN); else jetztAbgleichen(); }, 2500);
    return () => clearTimeout(t);
  }, [n]);
  return null;
}

/** Daueraufträge und Sparraten, die fällig sind, bucht jedes Gerät selbst: beim Start und wenn die App nach Mitternacht wieder sichtbar wird.
 *  Die IDs ergeben sich aus Auftrag und Monat, beide Geräte buchen also dieselben Zeilen (siehe db/m5.sql). */
function useFaelligesBuchen(household: string) {
  useEffect(() => {
    let letzter = "";
    const buchen = async () => {
      const tag = heute();
      if (tag === letzter) return;
      letzter = tag;
      try { await faelligesBuchen(await db(), tag); } catch (e) { letzter = ""; console.warn("Fälliges buchen übersprungen", e); }
    };
    buchen();
    const sichtbar = () => { if (document.visibilityState === "visible") buchen(); };
    document.addEventListener("visibilitychange", sichtbar);
    return () => document.removeEventListener("visibilitychange", sichtbar);
  }, [household]);
}
