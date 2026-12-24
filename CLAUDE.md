# Haushaltskasse-App · Hinweise für Claude

Zwei Apps in einem Repository. GitHub Pages veröffentlicht den Branch `main`.

- **Alte App «Kasse unterwegs»** im Wurzelordner (Vanilla-JS: `index.html`, `bon.js`, `ocr/` …).
  - Nicht kaputt machen: Die neue App lädt `../ocr/` und `../bon.js` für die Offline-Texterkennung.
  - Ihr `sw.js` ignoriert `/neu/` und `/v2/`.
- **Neue App «Haushalt»** in `v2/` (Vite, React, TypeScript, Tailwind 4, PGlite, eigener Abgleich mit Supabase), Teil von ViaTempo (https://simonbruder-hub.github.io/apps/).
  - Aussehen, Bewegungen und das Menü «Alle Apps» kommen von dort: `src/gemeinsam/` nie von Hand ändern, `npm run gemeinsam` holt den neuen Stand.
  - Der Build landet in `neu/` und wird mit eingecheckt.
  - Veröffentlicht unter https://simonbruder-hub.github.io/haushaltskasse-app/neu/

Zuerst lesen: `v2/docs/UEBERGABE.md` (Stand, Befehle, Stolpersteine, offene Punkte), dann `v2/README.md` (Architektur) und `v2/docs/BLUEPRINT.md` (Entscheidungen, Formeln).

## Arbeitsweise

- **Sprache:** Deutsch, kein scharfes S (immer «ss»), keine Gedankenstriche, auch in Code, Commits und PRs (`src/schreibregeln.test.ts` prüft das). Beträge in CHF.
- **Öffentliches Repo:** keine echten Beträge, Löhne oder Namen, auch nicht in Tests, Bildern, Commits und PRs. Die Tests nutzen Noah und Lea.
- **Ablauf pro Modul:** zuerst den Plan zeigen, auf ein kurzes OK warten, dann umsetzen.
- **Tokens sparen:** Simon will eine laufende App, alles andere ist Zusatz. Kurz antworten, keine Agenten ohne Bedarf, Tests nur am Modulende. QR-Rechnungen, Garantien und M7 sind optional und nur auf Wunsch.
- **Stand:** steht in `v2/docs/UEBERGABE.md` §1, wo es weitergeht in §6.
- **Ablauf:** eigener Branch und Pull Request, die Prüfung auf GitHub (`haushalt.yml`) grün machen. Mergen erst nach Simons OK: `main` ist sofort die Website.
- **Deploy prüfen:** über GitHub Actions, Workflow «pages build and deployment».
- **Vor jedem Push in `v2/`:**
  - `npx tsc --noEmit`
  - `npx vite build` (der Build in `neu/` gehört in den Commit)
  - `npx vitest run`
  - `npx playwright test`

  Umgebungsvariablen und PostgREST stehen in `v2/docs/UEBERGABE.md`.
- **Datenbank:** Änderungen nur als neue Migration (Checkliste in der Übergabe). `v2/db/schema.sql` bleibt unverändert.
