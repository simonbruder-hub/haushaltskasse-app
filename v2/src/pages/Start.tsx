import { useState, type ReactNode } from "react";
import { Feld, KontoIcon, useAktion } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { Kopf } from "../ui/Shell";
import { CodeLogin, VerbindungFormular } from "../ui/Anmeldung";
import { einrichten } from "../lib/data";
import { verbindung } from "../lib/supabase";
import { beitreten, useSync } from "../lib/sync";

/** Erster Start: neuen Haushalt einrichten oder einem bestehenden beitreten */
export function Start() {
  const [schritt, setSchritt] = useState<"start" | "neu" | "beitreten">("start");
  const zurueck = () => setSchritt("start");
  return (
    <div className="app">
      <Kopf />
      <main className="main wrap" data-fliessen="">
        <div className="start auftritt" key={schritt}>
          {schritt === "start" && <Willkommen weiter={setSchritt} />}
          {schritt === "neu" && <Neu zurueck={zurueck} />}
          {schritt === "beitreten" && <Beitreten zurueck={zurueck} />}
        </div>
      </main>
    </div>
  );
}

function Willkommen({ weiter }: { weiter: (s: "neu" | "beitreten") => void }) {
  return (
    <>
      <div className="grid gap-4">
        <h1 className="text-t2">Euer Haushalt an einem Ort</h1>
        <p className="text-ink2 max-w-[48ch]">Einkäufe, gemeinsame und eigene Töpfe, Budget und Ausgleich für zwei. Läuft auch ohne Netz.</p>
      </div>
      <div className="grid gap-3">
        <button className="kachel gross" onClick={() => weiter("neu")}>
          <span className="k-ico k-kind"><Icon name="leben" /></span>
          <span className="zt"><b>Neuen Haushalt einrichten</b><small>Konten, Töpfe und Kategorien sind sofort vorbereitet.</small></span>
          <Icon name="rechts" className="text-muted" />
        </button>
        <button className="kachel gross" onClick={() => weiter("beitreten")}>
          <span className="k-ico k-privat"><Icon name="link" /></span>
          <span className="zt"><b>Einem Haushalt beitreten</b><small>Mit dem Einladungscode vom anderen Gerät.</small></span>
          <Icon name="rechts" className="text-muted" />
        </button>
      </div>
      <p className="hinweis max-w-[60ch]">Alle Daten liegen zuerst nur auf diesem Gerät. Den Abgleich zwischen euren Geräten schaltest du später in den Einstellungen ein.</p>
    </>
  );
}

const Titel = ({ text, zurueck }: { text: string; zurueck: () => void }) => (
  <div className="seite-titel mit-pfeil">
    <button type="button" className="icon-btn" onClick={zurueck} aria-label="Zurück" title="Zurück"><Icon name="links" size={24} /></button>
    <h1>{text}</h1>
  </div>
);

function Neu({ zurueck }: { zurueck: () => void }) {
  const [name, setName] = useState("Unser Haushalt");
  const [a1, setA1] = useState("");
  const [a2, setA2] = useState("");
  const aktion = useAktion();
  const gleich = !!a1.trim() && a1.trim() === a2.trim();
  const ok = name.trim() && a1.trim() && a2.trim() && !gleich;
  return (
    <form className="grid gap-8" onSubmit={(e) => { e.preventDefault(); aktion(() => einrichten({ name, a1, a2, ich: 1 }), "Haushalt eingerichtet"); }}>
      <Titel text="Neuer Haushalt" zurueck={zurueck} />
      <div className="grid gap-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Feld label="Dein Vorname" hinweis="Du benutzt dieses Gerät."><input className="input" autoComplete="given-name" data-autofocus="" value={a1} onChange={(e) => setA1(e.target.value)} /></Feld>
          <Feld label="Zweite Person" hinweis={gleich ? <span className="text-rot">Bitte zwei verschiedene Namen.</span> : "Mit ihr teilst du 50/50."}><input className="input" autoComplete="off" value={a2} onChange={(e) => setA2(e.target.value)} /></Feld>
        </div>
        <Feld label="Name des Haushalts"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Feld>
      </div>
      <button className="btn btn-primary btn-big justify-self-start" disabled={!ok}>Haushalt einrichten</button>
      <section className="grid gap-2">
        <h2 className="titel-klein !font-bold">Das wird vorbereitet</h2>
        <ul className="list">
          <Punkt kind="leben" titel="Gemeinsam Leben" text="Topf für Essen, Haushalt, Wohnen und Ferien, immer 50/50. Am Anfang ohne eigenes Konto." />
          <Punkt kind="privat" titel="Je ein Privatkonto" text="Eure Lohnkonten, über die heute bezahlt wird." />
          <Punkt kind="sparen" titel="Je ein Topf für Sparen und Freizeit" text="Bereit, falls ihr später eigene Konten eröffnet." />
          <Punkt kind="zweck" titel="17 Lebensbereiche mit 36 Kategorien" text="Jede kennt ihren Topf: gemeinsam oder persönlich. Alles lässt sich anpassen." />
        </ul>
      </section>
    </form>
  );
}
const Punkt = ({ kind, titel, text }: { kind: string; titel: string; text: string }) =>
  <li className="row"><KontoIcon kind={kind} small /><span className="zt"><b>{titel}</b><small>{text}</small></span></li>;

function Beitreten({ zurueck }: { zurueck: () => void }) {
  const sync = useSync();
  const [verbunden, setVerbunden] = useState(!!verbindung());
  const angemeldet = sync.modus === "bereit" || sync.modus === "fehler" || sync.modus === "laeuft";
  const [code, setCode] = useState("");
  const aktion = useAktion();
  const schritt = !verbunden ? 1 : !angemeldet ? 2 : 3;
  return (
    <div className="grid gap-8">
      <Titel text="Haushalt beitreten" zurueck={zurueck} />
      <ol className="list">
        <Schritt nr={1} schritt={schritt} titel="Verbindung zum Server"><VerbindungFormular fertig={() => setVerbunden(true)} /></Schritt>
        <Schritt nr={2} schritt={schritt} titel="Anmelden"><CodeLogin fertig={() => undefined} /></Schritt>
        <Schritt nr={3} schritt={schritt} titel="Einladungscode eingeben">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); aktion(() => beitreten(code), "Willkommen im Haushalt"); }}>
            <Feld label="Einladungscode" hinweis="Er entsteht auf dem anderen Gerät unter «Einstellungen», «Partner einladen».">
              <input className="input code gross" autoCapitalize="characters" autoComplete="off" maxLength={8} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            </Feld>
            <button className="btn btn-primary justify-self-start" disabled={code.length < 8}>Beitreten</button>
          </form>
        </Schritt>
      </ol>
    </div>
  );
}

function Schritt({ nr, schritt, titel, children }: { nr: number; schritt: number; titel: string; children: ReactNode }) {
  const aktiv = schritt === nr, fertig = schritt > nr;
  return (
    <li className="grid gap-4 py-6" aria-current={aktiv ? "step" : undefined}>
      <div className="flex items-center gap-3">
        <span className={`step ${aktiv ? "an" : ""}`}>{fertig ? <Icon name="haken" size={18} /> : nr}</span>
        <h2 className={`text-name ${aktiv ? "" : "text-muted"}`}>{titel}{fertig && <span className="unsichtbar"> (erledigt)</span>}</h2>
      </div>
      {aktiv && children}
    </li>
  );
}
