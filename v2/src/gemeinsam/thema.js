/* ViaTempo: hell oder dunkel, eine Einstellung für alle Seiten und Apps.
   Speicher: localStorage «viatempo.theme» mit «light» oder «dark», sonst gilt das Gerät. Setzt data-theme auf <html>;
   tokens.css, basis.css und die Stile der Apps richten sich danach.
   Einbinden: im <head> vor den Stilen und ohne defer, dann erscheint die Seite gleich in der gewählten Farbe.
   Bausteine, die dieses Skript nachführt:
   - <button type="button" class="thema-schalter" role="switch" aria-checked="false" aria-label="Dunkles Design"
     data-thema-umschalten> mit .thema-bahn und den Symbolen sun und moon: wechselt hell und dunkel, aria-checked folgt.
     Wer zurück auf die Farbe des Geräts wechselt, löscht die Wahl: dann gilt wieder das Gerät (auch nachts).
   - <button type="button" class="thema-knopf" data-thema-schalter> mit drei Symbolen (.t-auto, .t-light, .t-dark):
     wechselt Gerät, hell, dunkel; Name und Tooltip setzt das Skript. Älter, die Apps ziehen auf den Schalter um.
   - Knöpfe mit data-thema="", "light" oder "dark" setzen einen Wert (Stilseite), aria-pressed folgt.
   - <source data-dunkel media="(prefers-color-scheme: dark)"> in einem <picture> und
     <meta name="theme-color" data-thema-farbe="light|dark"> folgen der Wahl statt nur dem Gerät.
   Setzt dazu data-skript auf <html>: was ohne Skript nichts täte (Schalter, Suche), zeigen die Stile erst dann. */
(() => {
  const SCHLUESSEL = 'viatempo.theme';
  const NAME = { '': 'wie das Gerät', light: 'hell', dark: 'dunkel' };
  const FOLGE = { '': 'light', light: 'dark', dark: '' };
  const root = document.documentElement;
  root.dataset.skript = '';
  const geraet = matchMedia('(prefers-color-scheme: dark)');
  const lesen = () => {
    try {
      const t = localStorage.getItem(SCHLUESSEL);
      return t === 'light' || t === 'dark' ? t : '';
    } catch {
      return '';
    }
  };
  let wahl = lesen();
  const vomGeraet = () => (geraet.matches ? 'dark' : 'light');

  const anwenden = () => {
    if (wahl) root.dataset.theme = wahl;
    else delete root.dataset.theme;
    for (const m of document.querySelectorAll('meta[name=theme-color][data-thema-farbe]')) {
      const f = m.dataset.themaFarbe;
      m.media = wahl ? (wahl === f ? 'all' : 'not all') : `(prefers-color-scheme: ${f})`;
    }
    for (const s of document.querySelectorAll('source[data-dunkel]')) {
      s.media = wahl ? (wahl === 'dark' ? 'all' : 'not all') : '(prefers-color-scheme: dark)';
    }
    for (const k of document.querySelectorAll('[data-thema-umschalten]')) {
      k.setAttribute('aria-checked', String((wahl || vomGeraet()) === 'dark'));
    }
    for (const k of document.querySelectorAll('[data-thema-schalter]')) {
      k.setAttribute('aria-label', `Farbschema: ${NAME[wahl]}`);
      k.title = `Farbschema: ${NAME[wahl]}`;
    }
    for (const k of document.querySelectorAll('button[data-thema]')) {
      k.setAttribute('aria-pressed', String(k.dataset.thema === wahl));
    }
  };

  const setzen = (t) => {
    wahl = t;
    try {
      if (t) localStorage.setItem(SCHLUESSEL, t);
      else localStorage.removeItem(SCHLUESSEL);
    } catch {
      /* privater Modus: gilt dann nur, bis die Seite neu lädt */
    }
    anwenden();
  };

  anwenden();
  // Nach dem Aufbau noch einmal: Bilder und Knöpfe stehen erst dann im Dokument (auch in Apps, die beim Start zeichnen)
  if (document.readyState !== 'complete') document.addEventListener('DOMContentLoaded', anwenden, { once: true });
  document.addEventListener('click', (e) => {
    const k = e.target instanceof Element ? e.target.closest('[data-thema-umschalten], [data-thema-schalter], button[data-thema]') : null;
    if (!k) return;
    if (k.hasAttribute('data-thema-umschalten')) {
      const neu = (wahl || vomGeraet()) === 'dark' ? 'light' : 'dark';
      setzen(neu === vomGeraet() ? '' : neu);
    } else setzen(k.hasAttribute('data-thema-schalter') ? FOLGE[wahl] : k.dataset.thema);
  });
  geraet.addEventListener('change', anwenden);
  // Andere offene Seiten von ViaTempo ziehen nach
  addEventListener('storage', (e) => {
    if (e.key === SCHLUESSEL || e.key === null) {
      wahl = lesen();
      anwenden();
    }
  });
})();
