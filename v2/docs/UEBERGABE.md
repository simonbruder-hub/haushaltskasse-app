# Übergabe · Stand 2. Januar 2027

Dieses Dokument ist für einen neuen Chat gedacht. Es beschreibt den Stand der neuen App «Haushalt», wie wir arbeiten, was beim Bauen schon schiefging und was als Nächstes ansteht.

## 1. Stand

- **Veröffentlicht:** https://simonbruder-hub.github.io/haushaltskasse-app/neu/ (Branch `main`, GitHub Pages).
- **Fertig:** M1 Fundament, M2 Belege und Ausgleich, M3 Beleg-Scanner (mit Live-Dokumentscanner, ähnlichen Kürzeln, Kosten pro Scan), M4 Produkte und Preise, M5 Budget und Konten, Einkaufsliste (Datenbank-Version 6), To-do-Liste (Datenbank-Version 7, 29.12.2026, für das Wand-Display der Garderobe). Was die Module können, steht in `v2/README.md`.
- **Ausbau in drei Schritten (OK von Simon am 24.12.2026):** 1. Fehler und Aussehen wie ViaTempo (gemacht), 2. Einkaufsliste von Hand, für beide gemeinsam (gemacht), 3. Budget mit Soll, Ist, Rest, Ampel, Diagrammen und Abo-Tracker (gemacht, Pull Request 4, gemergt am 26.12.2026).
- **Bewusst nicht gebaut:** der Rest von M6 (QR-Rechnungen, Garantien) und M7 (Übernahme alter Daten). Simon will zuerst eine laufende App; beides ist optional (siehe §6). Nur auf Wunsch angehen.
- **Nutzung:** Zurzeit nur Simon, auf seinem Handy. Die zweite Person ist angelegt; er erfasst auch Belege, die sie bezahlt hat. Alles ist für zwei Geräte und später ein gemeinsames Konto vorbereitet.
- **Offen bei Simon:**
  - Supabase (Entscheid 05.11.2026): gemeinsames Projekt mit Taktwerk, eine Anmeldung für beide Apps. Auf der Website verbindet sich die App von selbst damit (`src/lib/supabase.ts`, `GEMEINSAM`); lokal und in den Tests bleibt sie ohne Verbindung. Einrichtung (nur eure Adressen, Migrationen bis `…_m7_todo.sql`) im Repo `apps`, `konten/README.md`. Das bisherige Haushalt-Projekt hatte keine echten Daten und wird danach gelöscht.
  - Ob er einen Anthropic-API-Schlüssel für die KI-Erkennung eingetragen hat, wissen wir auch nicht.
- **Bewegung (Auftrag 62, 30.12.2026):** gemeinsames Aussehen am 02.01.2027 neu geholt (Stand ViaTempo main c471373): Wechsel dauern höchstens 0.4 statt 0.6 Sekunden, Farbwechsel beim Darüberfahren nur noch mit der Maus; `main` hat `data-fliessen`, jede `.wahl-gruppe` `data-gleiten`, der Scanner `.ursprung` (nur Einblenden, `styles/scanner.css`). Gemessen mit `apps/scripts/bewegung.mjs` aus ViaTempo, Übersicht, Erfassen, Belege, Budget, Einkauf, To-do, Ausgleich: keine Meldung mehr ausser einem Sprung beim Wechsel Budget zu Erfassen.
- **Alte App «Kasse unterwegs»:** liegt im Wurzelordner des Repositorys und bleibt in Gebrauch. Die neue App lädt von dort `ocr/` (Tesseract) und `bon.js` für die Offline-Texterkennung.

## 2. Wichtige Dateien (`v2/`)

| Bereich | Dateien |
|---|---|
| Datenbank | `db/schema.sql` (M1, nie ändern), `db/m2.sql` … `db/m7.sql` (gemeinsam), `db/client*.sql` (nur Browser), `db/server*.sql` (nur Supabase), `src/db/migrations.ts` |
| Supabase | `supabase/migrations/*.sql`, erzeugt mit `npm run migration` aus `scripts/migration.mjs` |
| Abgleich | `src/sync/engine.ts`, `src/sync/remote-supabase.ts`, `src/lib/sync.ts` |
| Abfragen und Speichern | `src/db/client.ts` (`useQuery`, `useLiveQuery`, `sichern`), `src/db/worker.ts`, `src/db/speicher.ts` |
| Belege und Ausgleich | `src/lib/belege.ts`, `src/lib/belegliste.ts`, `src/lib/auswahl.ts`, `src/lib/aufteilung.ts` (Vorschau «Wer trägt was», rechnet wie `recompute_allocations()`) |
| Scanner | `src/scan/` (`ki.ts`, `schema.ts`, `pruefen.ts`, `entwurf.ts`, `ocr.ts`, `bild.ts`, `dateien.ts`, `einstellung.ts`), Prompt und Schema in `docs/scanner/` |
| Dokumentscanner | `src/scan/dokument/` (`bild.js` aus der alten App, `kanten.worker.ts`, `Kamera.tsx`, `Zuschneiden.tsx`, `seite.ts`) |
| Einkaufsliste | `db/m6.sql`, `src/lib/einkauf.ts`, `src/pages/Einkauf.tsx` (auch Karte der Übersicht und Knopf beim Produkt), kleiner Abgleich `listeAbgleichen()` in `src/lib/sync.ts` |
| To-do-Liste | `db/m7.sql` (Tabelle `todo_item`), `src/lib/todo.ts`, `src/pages/ToDo.tsx` (Seite `#/todo`, Karte der Übersicht, Eintrag unter «Mehr»). Feste Adresse für die Wand der Garderobe: `#/todo/wand` zeigt zusätzlich «Zurück zur Wand» (`WAND_ADRESSE`). Abhaken und Gleiten teilt sie mit der Einkaufsliste (`useAbhaken`, `useGleiten` aus `Einkauf.tsx`) |
| Budget und Planung | `db/m5.sql`, `src/lib/budget.ts` (speichern), `src/lib/auswertung.ts` (Abfragen, nur lesend), `src/lib/planung.ts` (Ampel und «wie lange reicht das Geld», ohne Datenbank), `src/budget/` (Budgets, Fixkosten, Abos, Sparziele, Dauerauftraege, Auswertung mit Analyse und Reichweite, bausteine), Seite `src/pages/Budget.tsx` (Route `#/budget/<reiter>`) |
| Diagramme | `src/ui/Diagramme.tsx` (Soll gegen Ist, Rangliste, Säulen, Kurve, Regler, Monat wählen), `src/styles/diagramme.css`. Keine Bibliothek, alles auch mit der Tastatur |
| Produkte und Preise | `db/m4.sql`, `src/produkte/` (`strichcode.ts`, `EanScanner.tsx`, `off.ts`, `menge.ts`, `ean.ts`), `src/lib/preise.ts`, `src/ui/Preise.tsx` |
| Seiten | `src/pages/` (Uebersicht, Erfassen, Scannen, Belege, BelegDetail, Ausgleich, Einkauf, Mehr, Konten, Kategorien, Personen, Einstellungen, Preise, Produkt, PreisPruefen, Budget) |
| Gestaltung | `src/gemeinsam/` (Kopien aus ViaTempo, nie von Hand ändern: `npm run gemeinsam`), `src/styles/` (`app.css` lädt alles, `farben.css`, `grundlage.css` Bausteine, `rahmen.css` Kopf, Leiste und Spalten, `scanner.css`), `src/ui/kit.tsx`, `src/ui/Shell.tsx`, `src/ui/symbole.ts` (Zeichen aus Lucide, erzeugt) |
| Tests | `db/tests/*.test.ts` und `src/**/*.test.ts` (Vitest), `tests/*.spec.ts` (Playwright, Gemeinsames in `tests/hilfe.ts`), Testvideos für die künstliche Kamera in `tests/fixtures/`. Namen und Beträge sind erfunden (Noah und Lea) |

## 3. Befehle

In einem frischen Container:

```bash
cd v2 && npm ci
# PostgREST für die Supabase-Nachbau-Tests (PostgreSQL 16 liegt in /usr/lib/postgresql/16/bin)
mkdir -p /tmp/pgrst && curl -sSL https://github.com/PostgREST/postgrest/releases/download/v12.2.12/postgrest-v12.2.12-linux-static-x86-64.tar.xz | tar -xJ -C /tmp/pgrst
export POSTGREST_BIN=/tmp/pgrst/postgrest
export CHROMIUM=$(ls -d /opt/pw-browsers/chromium-*/chrome-linux/chrome | head -1)

npx tsc --noEmit          # Typen
npx vite build            # Build nach ../neu (inkl. sw.js mit Syntaxprüfung)
npx vitest run            # Datenbank, Scanner, Preise, Budget, Abgleich, Kontrast der Farben, Schreibweise
npx playwright test       # Browser-Tests (brauchen den Build), schneller mit --workers 3 --trace off
npm run migration         # Supabase-Migrationen aus db/*.sql neu erzeugen
npm run gemeinsam         # Aussehen und Menü aus ViaTempo: VIATEMPO=<Ordner apps des gemeinsamen Repos>, LUCIDE=<lucide-static>
npm run icons             # App-Icons (braucht CHROMIUM)
```

**Veröffentlichen:**
1. Auf einem Branch arbeiten (in Claude-Code-Sitzungen gibt die Sitzung den Branch vor) und einen Pull Request öffnen.
2. `.github/workflows/haushalt.yml` prüft ihn: Typen, alle Tests samt Abgleich gegen ein nachgebautes Supabase, und ob der Build in `neu/` zum Quelltext passt. In der Cloud-Umgebung selbst darf PostgREST nicht laufen, diese Tests sind dort übersprungen.
3. Mergen erst nach Simons OK: `main` ist sofort die Website. Den Deploy prüfen: GitHub Actions, Workflow «pages build and deployment».

Der Build in `neu/` wird mit eingecheckt: vor dem letzten Commit `npx vite build`.

## 4. Neue Datenbank-Version (Checkliste)

1. `db/mN.sql` (Browser und Server), `db/client_mN.sql` (Outbox-Trigger für neue Abgleichstabellen) und `db/server_mN.sql` (Stempel- und Löschprotokoll-Trigger) anlegen.
2. In `server_mN.sql` `app_schema_version()` auf N setzen.
3. Abgleich: `sync_tables()` vollständig neu definieren, Eltern vor Kindern. Neue Tabellen brauchen `household_id`, `updated_at` und einen `t_touch`-Trigger.
4. Werden Zeilen evtl. auf zwei Handys offline angelegt und haben einen Eindeutigkeitsschlüssel, dann feste IDs verwenden: `stabile_id('art', …)`.
5. In `src/db/migrations.ts` eintragen, ausserdem in `scripts/migration.mjs` (dann `npm run migration`) und in `db/tests/hilfe.ts` (`server()`).
6. Tests ergänzen. Den Update-Test (`tests/update.spec.ts`) um die vorherige veröffentlichte Version erweitern.
7. Im gemeinsamen Repo `konten/README.md` die neue Datei nennen: Simon führt sie im SQL-Editor von Supabase aus.

## 5. Stolpersteine, die schon passiert sind

- **CSS:** Eigene Regeln müssen in `@layer base` bzw. `@layer components` stehen, auch die geholten aus ViaTempo (`app.css` lädt sie mit `layer(base)`). Sonst übersteuern sie Tailwind-Klassen, etwa die Textfarbe auf Knöpfen.
- **Klebende Knöpfe:** `position: sticky` in einem Grid bewegt sich nur in der eigenen Zelle. Formulare mit «Speichern» am unteren Rand brauchen darum die Klasse `formular` (Reihe untereinander am Handy).
- **Zurück:** `src/lib/router.ts` merkt sich die Lage jeder Seite im Verlauf. Eine neue Seite beginnt oben; nachgestellt wird höchstens eine Sekunde lang, weil sich die Seiten erst nach den Abfragen füllen.
- **Live-Abfragen von PGlite sind langsam,** etwa 0,2 s pro Abfrage, nacheinander ausgeführt. Seiten verwenden `useQuery`, das bei jeder Änderung über ein gemeinsames Signal neu lädt. `useLiveQuery` nur für `_sync_state` und `_outbox` verwenden.
- **Speichern:**
  - `relaxedDurability` hält die Abfragen schnell.
  - `Speicher` (`src/db/speicher.ts`) schreibt nie doppelt und versucht es nochmals, wenn Postgres dabei eine Datei wegräumt (`ErrnoError`). Protokolldateien von 1 statt 16 MB: Ein Häkchen kostet 1 MB und wenige Millisekunden, vorher zweimal 16 MB. Datenbanken von vor dem 24.12.2026 behalten 16 MB, bis man auf dem Gerät neu beginnt.
  - Geht das Schreiben nicht (Speicher voll), lehnt `sichern()` mit verständlichem Text ab, und `useAktion` zeigt ihn statt «Gespeichert». Die Änderung wird beim nächsten Mal mitgeschrieben.
  - Nach jeder Benutzeraktion wartet `sichern()`, bis IndexedDB geschrieben ist (`useAktion` macht das). Erst dann erscheint die Bestätigung (Toast).
  - Tests müssen vor einem Neuladen auf den Toast warten.
  - `syncToFs()` der Datenbank nie überschreiben: PGliteWorker ruft es nach jeder Abfrage auf. `Speicher` überschreibt nur das Schreiben der Dateien.
- **Service Worker:**
  - `sw.js` wird in `vite.config.ts` als Text erzeugt. Darin keine Regex-Literale mit Backslash verwenden.
  - Der Build prüft die Syntax. Ein kaputter Service Worker hätte die alte Version für immer installiert gelassen.
- **Playwright:**
  - `page.route` sieht keine Anfragen des Service Workers. In solchen Tests `serviceWorkers: "block"` setzen.
  - Text-Locators matchen Teiltexte: lieber Überschriften oder Rollen prüfen.
- **Nach asynchronem Speichern** nur weiterleiten, wenn man noch auf der Seite ist (`location.hash` prüfen).
- **Supabase-Upsert** prüft immer auch die Insert-Policy (RLS).
- **Neue Tabelle, Server noch alt:** Versionen, die nur neue, eigenständige Tabellen bringen, stehen in `NUR_NEUE_TABELLEN` (`src/sync/engine.ts`). Fehlt so eine Datei auf Supabase, gleicht die App alles andere weiter ab; die neuen Tabellen bleiben auf dem Gerät (`_sync_state.server_stand`, Hinweis auf der Seite). Bringt eine Version neue Spalten in bestehenden Tabellen, gehört sie nicht hinein: dann stoppt der Abgleich mit `SERVER_VERALTET`.
- **Server-Trigger** dürfen den Abgleich nie blockieren, denn Kopf, Positionen und Zahlungen kommen nacheinander an.
- **Fremdschlüssel aus lokalen Tabellen** auf `transaction_header` brauchen `on delete set null`, sonst kann man Belege nicht mehr löschen.
- **SQL-Parameter in PGlite:** Ein Parameter hat genau einen Typ. Wird `$1` als Text und als UUID gebraucht, an beiden Stellen ausdrücklich casten.
- **Klassennamen:** Eigene Klassen dürfen nicht wie Tailwind-Hilfsklassen heissen. `ring` zeichnete einen 1-px-Rahmen um den Auslöser (heute `sc-ring`). Auch nicht wie Bausteine von ViaTempo: `filter`, `leer`, `punkt` und `aufklappen` gibt es schon.
- **`min-width: 0` gilt überall.** Was absolut in einem Feld ohne Breite steht (Ablesefeld der Kurve), braucht darum `width: max-content`, sonst fällt es auf null zusammen.
- **Ragt etwas über den Rand?** Am Handy (`isMobile`) wächst `innerWidth` mit. `tests/ansicht.spec.ts` vergleicht darum mit der Breite des Geräts.
- **Testbilder:** Mit `isMobile` (Pixel 7) baut Chromium eine Seite 980 px breit auf und verkleinert sie. Testbilder deshalb in einem eigenen Kontext mit `isMobile: false` zeichnen. `browser.newContext()` übernimmt sonst die `use`-Einstellungen aus der Konfiguration.
- **Künstliche Kamera:** `--use-file-for-fake-video-capture=…mjpeg` (eine JPEG-Datei genügt) plus `--use-fake-ui-for-media-stream`, siehe `tests/kamera.spec.ts` und `tests/m4.spec.ts`. Chromium unter Linux hat keinen `BarcodeDetector`, dort testet man ZXing.
- **Abgeleitete Daten nach dem Abgleich:** Die Reihenfolge, in der ein Handy Belege nachrechnet, ist beliebig. Alles, was vom Vorgänger abhängt (Preisalarme), pro Produkt in fester Reihenfolge neu aufbauen. Löschweitergaben (`on delete cascade`) laufen beim Übernehmen nicht (`replica`), Reste räumt `sync_after_pull` auf.
- **Views auf Supabase** brauchen `security_invoker = true`, sonst umgehen sie über die REST-Schnittstelle die RLS. Seit M4 gesetzt (`server_m4.sql`), neue Views ebenso.
- **`sync_tables()` immer komplett neu definieren** (jede Migration ersetzt die ganze Liste, Eltern vor Kindern). M5 hat `standing_order` vor `transfer` und `contract` vor `fixed_cost` eingeordnet; die aktuelle Liste steht in `db/m7.sql`.
- **Automatisch gebuchte Zeilen brauchen feste IDs** (`stabile_id`), sonst bucht jedes Handy dieselbe Zeile mit eigener ID und der Eindeutigkeitsschlüssel blockiert den Abgleich. Daueraufträge und Sparraten buchen beim App-Start (`faelligesBuchen`, `src/App.tsx`), nur Fälliges, höchstens 36 Monate zurück. Ein Dauerauftrag mit Buchungen lässt sich nur beenden, nicht löschen.
- **Tests mit `getByLabel`:** `Feld gruppe` und das Steuerelement darin tragen oft denselben Namen (z. B. «Nach»). Dann mit `locator("select[aria-label=…]")` oder über Rolle und Namen eindeutig machen.
- **Löschprotokoll:** Ein Stein im Protokoll löscht eine Zeile nur, wenn derselbe Lauf sie nicht jünger geholt hat (`geholt` in `src/sync/engine.ts`). Der kleine Abgleich der Einkaufsliste verschiebt darum keinen Cursor, sonst löscht ein Gerät, was ein anderes wieder angelegt hat.
- **Liste ordnen:** Wechselt eine Zeile die Gruppe, baut React sie neu und der Fokus geht verloren. `useAbhaken` setzt ihn auf die nächste Zeile, `useGleiten` bewegt die Zeilen an ihren Platz (mit `offsetTop`, das laufende Bewegungen nicht mitzählt).
- **Tests zur Zeit im Abgleich:** nie Zeilen in die Zukunft setzen, das gibt es auf dem Server nicht. `vergehen()` in `db/tests/einkauf.test.ts` rückt alles Bisherige in die Vergangenheit, auf Server und Geräten.
- **Exit-Code bei Pipes:** `npx vitest run | tail` meldet immer Erfolg. Vor einem Commit den Exit-Code des Tests selbst prüfen.

## 6. Nächste Schritte

**Simons Haltung:** Er braucht eine laufende App, alles andere ist Zusatz. Wenig Tokens verbrauchen, keine Agenten ohne Bedarf, kurz antworten. Vor jedem Modul den Plan zeigen und auf OK warten (CLAUDE.md).

**Später gewünscht** (Simon, 23.12.2026): Wassertrink-Tracker, Hobby- und Sport-Tracker, erweiterter Terminplaner, Designs nach Jahreszeit. Erst nach den drei Schritten.

**Zuerst, braucht Simon (kein Code):**
- **Supabase:** das gemeinsame Projekt nach `konten/README.md` im Repo `apps` einrichten (Zugang, Migrationen bis `…_m7_todo.sql`), dann auf dem Handy anmelden: der Haushalt wird hochgeladen. Bis dahin nennt die App die fehlenden Dateien und speichert nur auf dem Handy.
- **Auf dem Handy ausprobieren** (bisher nur im Browser mit künstlicher Kamera getestet): Kamera-Scanner, EAN-Scan, erster echter KI-Scan (Kosten stehen im Beleg), OpenFoodFacts live (CORS und Namen), Budget-Seiten.
- **Cumulus-/Supercard-Export:** Für einen CSV-Import (Blueprint §3.1) braucht es einen echten Export von Simon.

**In M5 nicht per Browsertest abgedeckt** (Datenbank und Rechenlogik sind getestet): Sparziele-Seite samt Einträgen, «Fixkost bezahlt buchen», Vertrags-Formular, einmalige Überweisung. Das Update von M4 auf M5 prüft nur indirekt `tests/update.spec.ts` (M3 → aktuell migriert v3 bis v5). Wer das absichern will: Test um die Vorversion `a642acf` erweitern.

**Budget, offen nach Schritt 3** (Annahmen, die Simon ändern kann): «wird knapp» ab weniger als 60 % des geplanten Tagesbetrags (`ampel()` in `src/lib/planung.ts`); die Kurve rechnet ohne Teuerung und zieht für den Rest des laufenden Monats nur noch offene Fixkosten ab. Später möglich: Jahreskosten als Monatsrate zurücklegen, geführter Monatsabschluss, Vorlagen für Lebensphasen (Studium, Einstieg in den Beruf).

**Rechnungen und Garantien (nicht begonnen, wäre Datenbank-Version 7).** Schema, Rechenfunktionen und Spezifikation stehen: `qr_bill`, `creditor_mapping`, `warranty`, `smart_basket()`, `v_consumption_cycle`, `v_warranty_status` in `db/schema.sql`; Parser-Spezifikation in `docs/BLUEPRINT.md` §3.4 und `docs/scanner/qr_bill.schema.json`. Zu bauen:
- Datenbank nach Checkliste §4: `updated_at` und `t_touch` für die drei Tabellen (Rechnung, Gläubiger, Garantie), alle in `sync_tables()` (nach `fixed_cost`), feste IDs (`stabile_id` für Rechnung aus Hash, Gläubiger aus IBAN, Garantie), `sync_after_pull` erweitern (Rechnung wieder offen, wenn ihr Beleg gelöscht wurde).
- QR-Parser `src/rechnung/qr.ts`: SPC 0200, Swico S1, IBAN mod 97, QRR-Prüfziffer mod 10, SCOR mod 97; Text vor dem Hash normalisieren (NFC, CRLF → LF), zusätzlich Doppelprüfung über IBAN + Referenz + Betrag, weil Android und ZXing Umlaute nicht immer gleich lesen. Die SIX-Beispiele aus dem Blueprint als Testvektoren.
- Lesen: `src/produkte/strichcode.ts` kann nur EAN-Formate; QR-Code ergänzen, Kamera mit höherer Auflösung (die QR-Rechnung hat bis zu 997 Zeichen), Foto/Screenshot. PDF-Rechnungen brauchen `pdfjs-dist` (mehrere hundert KB, lädt jedes Handy beim Update): erst nach Kamera und Foto entscheiden.
- «Bezahlt» erzeugt einen Beleg `kind = bill` (Vorlage: `fixkostBuchen` in `src/lib/budget.ts`), setzt `qr_bill.transaction_id`; Verknüpfung mit Fixkosten über `creditor_mapping`.
- Garantien: Formular, Liste mit `v_warranty_status`, Einstieg aus `BelegDetail.tsx`, Karte auf der Übersicht. Smart Basket (wo der ganze Einkauf am günstigsten ist) zur Einkaufsliste. `smart_basket()` und `v_consumption_cycle` sind schwer: nicht bei jedem Neuladen der Seite rechnen.
- Geplant oder Impulskauf (`purchase_intent`) braucht feste Reihenfolge beim Neurechnen, sonst hängt das Ergebnis vom Handy ab.

**M7 Übernahme alter Daten (nicht begonnen).** Wichtigste Vorarbeit:
- Die alte App speichert in der IndexedDB `kasse-unterwegs` (Version 2, Stores `kv`, `fotos`, `ablage`; `kern.js`). Beide Apps liegen unter `simonbruder-hub.github.io`, IndexedDB trennt nur nach Ursprung: `/neu/` kann sie direkt und **nur lesend** öffnen. Nie schreiben oder die Version erhöhen, sonst bricht die alte App. Auf iOS hat die installierte App getrennte Daten vom Safari-Tab; dann Datei-Export als Plan B.
- Auf dem Handy liegen nur ungesendete Einträge, notierte Preise, Fotos, Zuordnungen und der letzte Stand. Die Beleg-Historie liegt in der «Haushaltskasse» (gehört nicht zu diesem Repository; die alte App tauscht nur zwei JSON-Dateien aus: `haushaltskasse-stand` rein, `haushaltskasse-handy` raus, `kern.js` und `abgleich.js`). Dafür braucht es von Simon eine Exportdatei mit allen Einträgen; ohne sie ist nur Teil A (Kasse unterwegs) möglich.
- Eintrag der alten App: `{pwaId, typ 'einkauf'|'auswaerts', datum, ort, betrag, bezahlt 'Simon'|'Eliana', teilung 'geteilt'|'allein', notiz, artikel[]}`; 12 Warengruppen (`produkte.js`) müssen auf die neuen Kategorien abgebildet werden; «geteilt» → Topf Gemeinsam Leben, «allein» → Topf der Person.
- Import muss wiederholbar sein (feste IDs auch für Positionen, Zahlungen und Läden), eine Vorschau mit Kategorien- und Saldovergleich zeigen und in Blöcken buchen (PGlite ist langsam). Notierte Preise nicht als künstliche 1-kg-Packung einspielen (sie lösen sonst falsche Alarme aus).
- Offene Fragen an Simon: Was genau ist die «Haushaltskasse» und kann sie alles als Datei ausgeben? Wie weit zurück importieren, mit welchem Anfangsstand beim Ausgleich? Wie lange läuft die alte App parallel?

**Weitere offene Punkte:**
- **OpenFoodFacts:** aus der Cloud-Umgebung nicht erreichbar, in Tests simuliert.
- **Scanner öffnet nur mit Einblenden:** `dialog.vollbild.ursprung { scale: none !important }` in `styles/scanner.css`, weil Playwright die Knöpfe im Scanner mit der Skalierung dauernd als «not stable» meldet (m4.spec.ts). Ursache offen; die anderen Fenster wachsen aus ihrem Knopf.
- **Korb-Modus** (Blueprint §3.2): EANs aus dem Laden mit den Zeilen des späteren Belegs paaren.
- **Kantenerkennung** meldet auf einem leeren Tisch mit starkem Lichtverlauf manchmal eine Fläche (auch in der alten App).
- **Belegfotos** liegen nur auf dem Handy, das sie aufgenommen hat (später Supabase Storage). Die KI-Erkennung könnte über eine Edge Function laufen, dann bliebe der Schlüssel auf dem Server.

## 7. Start-Prompt für einen neuen Chat

Neuen Chat in Claude Code mit dem Repository **simonbruder-hub/haushaltskasse-app** starten und schreiben:

> Wir entwickeln die Haushalts-App weiter (neue App in `v2/`, veröffentlicht unter https://simonbruder-hub.github.io/haushaltskasse-app/neu/). Lies zuerst `CLAUDE.md`, `v2/docs/UEBERGABE.md` und `v2/README.md`. Ich möchte [einen Fehler beheben / etwas Neues]. Zeig mir zuerst kurz den Plan und warte auf mein OK. Verbrauche möglichst wenig Tokens.
