/* ViaTempo: Bewegung, das Verhalten der Bausteine aus bewegung.css (Beispiele: /apps/stil/#animationen).
   Einbinden mit defer, nach thema.js. Alles läuft über Ereignisse am Dokument, darum auch für Inhalte, die Preact oder
   Vue erst später zeichnen. Zustände stehen in eigenen data-Attributen, die ein Framework nicht anfasst.
   - data-umschalten: Knopf mit aria-pressed oder aria-checked wechselt beim Klick selbst (nur Seiten ohne Framework,
     sonst führt die App den Zustand); Ereignis «umgeschaltet» mit detail.an.
   - data-halten: gedrückt halten (Zeiger, Leertaste oder Enter) bestätigt; kurz drücken macht den Knopf scharf, ein
     zweites Drücken bestätigt. Ereignis «bestaetigt»; den Klick selbst nicht für die Aktion nutzen.
   - data-magnet: der Knopf folgt der Maus ein paar Pixel.
   - data-gleiten: die Pille gleitet zum gewählten Reiter (aria-selected, aria-pressed, aria-checked oder aria-current);
     data-gleiten="rand" ist ein Rahmen für Kacheln. Mit einer id
     gleitet sie auch dann, wenn die Seite die Gruppe neu zeichnet (innerHTML): von der Lage der alten Gruppe aus.
   - data-wischen: die Karte folgt dem Zeiger und neigt sich mit der Geschwindigkeit; weit oder schnell genug fliegt sie
     weg. Beim Loslassen kommt «wegflug», nach dem Flug «gewischt», beide mit detail.richtung («links» oder «rechts»):
     Zählen und Speichern bei «wegflug», die nächste Karte zeichnen bei «gewischt». Die Pfeiltasten gehen auch.
     ViaBewegung.wischen(karte, richtung) lässt sie auch auf Knopfdruck wegfliegen. In .stapel (bewegung.css) liegen die
     nächsten Karten sichtbar dahinter und rücken dabei nach vorn.
   - .ursprung an einem Popover oder Dialog: es öffnet sich aus dem Knopf, der es geöffnet hat, sonst aus der Mitte.
     ViaBewegung.ursprung(panel, knopf) nennt den Knopf selbst, etwa wenn eine Suche das Panel öffnet. Nimmt die App
     beim Schliessen den Inhalt aus dem Dialog, bleibt er stehen, bis der Dialog ausgeblendet ist.
   - data-fliessen an einem Behälter (meist main): Kommt durch eine Bedienung etwas dazu, fällt weg oder wird grösser,
     rückt der Rest weich nach, statt zu springen; Neues blendet ein. Was oben im Bild steht (oder das Textfeld mit dem
     Fokus), bleibt an seinem Platz. Ändert sich data-ansicht am Behälter, tritt der ganze Inhalt als neue Ansicht auf,
     ebenso die ganze Seite, wenn die App den Behälter gegen einen anderen tauscht (Kochmodus).
     data-in-sicht an einem neuen Knopf: Liegt er unter dem Rand, rückt die Seite nach. Auch an einem Dialog, dessen
     Inhalt wechselt. Voraussetzung: Die Seite zeichnet nur neu, was sich ändert (Preact, Vue, abgleich.js).
   - .suche.klappbar: data-offen hält die Suche offen, bis ein Tipp daneben fertig ist.
   - ViaBewegung.fortschritt(knopf) für Knöpfe mit Fortschritt, ViaBewegung.ansage(text) für Screenreader.
   - data-walze an einem Bildfeld: ViaBewegung.walze(feld, bilder, { verzoegerung, richtung }) rollt die Bilder (vom alten
     zum neuen) wie eine Walze durch und bleibt auf dem letzten stehen, das die App schon gezeichnet hat. Antwort: ein
     Promise, wenn das Band weg ist (false ohne Bewegung oder ohne Bilder).
   - data-umdrehen an einem Feld mit zwei Seiten: data-umgedreht zeigt die Rückseite (setzt die App); ohne Framework
     dreht ein Knopf mit data-umdrehen-knopf="id des Felds" und trägt den Zustand in aria-pressed.
   Ohne Bewegung (Einstellung des Geräts): kein Magnet, keine Neigung, Bestätigen nur mit zweimal drücken. */
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const maus = matchMedia('(hover: hover) and (pointer: fine)');
  const HALTEN_MS = 1000;
  const SCHARF_MS = 4000;
  const innen = (e, wahl) => (e.target instanceof Element ? e.target.closest(wahl) : null);
  const zahl = (x, min, max) => Math.max(min, Math.min(max, x));

  /* Ansage für Screenreader: eine unsichtbare Live-Region für alle Bausteine */
  let region = null;
  function ansage(text) {
    if (!region) {
      region = document.createElement('div');
      region.setAttribute('aria-live', 'polite');
      region.dataset.bewegungAnsage = '';
      region.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
      document.body.append(region);
    }
    region.textContent = '';
    setTimeout(() => { region.textContent = text; }, 50);
  }

  /* Umschalten ohne Framework */
  document.addEventListener('click', (e) => {
    const k = innen(e, '[data-umschalten]');
    if (!k || k.disabled) return;
    const name = k.hasAttribute('aria-checked') ? 'aria-checked' : 'aria-pressed';
    const an = k.getAttribute(name) !== 'true';
    k.setAttribute(name, String(an));
    k.dispatchEvent(new CustomEvent('umgeschaltet', { bubbles: true, detail: { an } }));
  });

  /* Halten zum Bestätigen */
  const halten = new WeakMap();
  const lage = (k) => {
    if (!halten.has(k)) halten.set(k, { timer: 0, scharf: 0, eben: false });
    return halten.get(k);
  };
  const zeige = (k, wert) => (wert ? k.setAttribute('data-halten-zustand', wert) : k.removeAttribute('data-halten-zustand'));
  function entschaerfen(k) {
    const z = lage(k);
    clearTimeout(z.scharf);
    z.scharf = 0;
    if (k.getAttribute('data-halten-zustand') === 'scharf') zeige(k, '');
  }
  function bestaetigen(k) {
    const z = lage(k);
    clearTimeout(z.timer);
    z.timer = 0;
    entschaerfen(k);
    zeige(k, '');
    z.eben = true;
    k.dispatchEvent(new CustomEvent('bestaetigt', { bubbles: true }));
  }
  function haltenStart(k) {
    const z = lage(k);
    z.eben = false;
    if (still.matches || k.disabled || z.timer || z.scharf) return;
    const ms = Number(k.dataset.halten) || HALTEN_MS;
    k.style.setProperty('--halten-dauer', `${ms}ms`);
    zeige(k, 'haelt');
    z.timer = setTimeout(() => bestaetigen(k), ms);
  }
  function haltenStopp(k) {
    const z = lage(k);
    if (!z.timer) return;
    clearTimeout(z.timer);
    z.timer = 0;
    zeige(k, '');
  }
  function druecken(k) {
    const z = lage(k);
    if (z.scharf) return bestaetigen(k);
    zeige(k, 'scharf');
    ansage(k.querySelector('.halten-frage')?.textContent.trim() || 'Nochmal drücken zum Bestätigen');
    z.scharf = setTimeout(() => entschaerfen(k), SCHARF_MS);
  }
  let gehalten = null;
  document.addEventListener('pointerdown', (e) => {
    const k = innen(e, '[data-halten]');
    if (!k || e.button !== 0 || !e.isPrimary) return;
    gehalten = k;
    haltenStart(k);
  });
  const loslassen = () => {
    if (gehalten) haltenStopp(gehalten);
    gehalten = null;
  };
  document.addEventListener('pointerup', loslassen);
  document.addEventListener('pointercancel', loslassen);
  document.addEventListener('pointerout', (e) => {
    if (gehalten && e.target instanceof Node && gehalten.contains(e.target) && !gehalten.contains(e.relatedTarget)) loslassen();
  });
  document.addEventListener('contextmenu', (e) => { if (innen(e, '[data-halten]')) e.preventDefault(); });
  document.addEventListener('click', (e) => {
    const k = innen(e, '[data-halten]');
    if (!k || k.disabled) return;
    const z = lage(k);
    if (z.eben) {
      z.eben = false;
      return;
    }
    druecken(k);
  });
  const taste = (e) => e.key === 'Enter' || e.key === ' ';
  document.addEventListener('keydown', (e) => {
    const k = innen(e, '[data-halten]');
    if (!k || !taste(e)) return;
    e.preventDefault();
    if (!e.repeat) haltenStart(k);
  });
  document.addEventListener('keyup', (e) => {
    const k = innen(e, '[data-halten]');
    if (!k || !taste(e)) return;
    e.preventDefault();
    const z = lage(k);
    if (z.eben) {
      z.eben = false;
      return;
    }
    haltenStopp(k);
    druecken(k);
  });

  /* Magnet */
  let magnete = [];
  let zeiger = null;
  let rahmen = 0;
  const versatz = new WeakMap();
  function magnetSetzen(k, x, y) {
    const alt = versatz.get(k) || [0, 0];
    if (alt[0] === x && alt[1] === y) return;
    versatz.set(k, [x, y]);
    k.style.setProperty('--magnet-x', `${x.toFixed(1)}px`);
    k.style.setProperty('--magnet-y', `${y.toFixed(1)}px`);
    if (x || y) k.setAttribute('data-magnet-zieht', '');
    else k.removeAttribute('data-magnet-zieht');
  }
  function magnetZiehen() {
    rahmen = 0;
    for (const k of magnete) {
      if (!zeiger) {
        magnetSetzen(k, 0, 0);
        continue;
      }
      const r = k.getBoundingClientRect();
      const [vx, vy] = versatz.get(k) || [0, 0];
      const dx = zeiger[0] - (r.left - vx + r.width / 2);
      const dy = zeiger[1] - (r.top - vy + r.height / 2);
      const rx = r.width / 2 + 40;
      const ry = r.height / 2 + 40;
      if (Math.abs(dx) < rx && Math.abs(dy) < ry) magnetSetzen(k, (dx / rx) * 8, (dy / ry) * 6);
      else magnetSetzen(k, 0, 0);
    }
  }
  const magnetPlanen = () => { if (!rahmen) rahmen = requestAnimationFrame(magnetZiehen); };
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || still.matches || !maus.matches || !magnete.length) return;
    zeiger = [e.clientX, e.clientY];
    magnetPlanen();
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => {
    zeiger = null;
    magnetPlanen();
  });

  /* Gleitende Pille. Eine neu gezeichnete Gruppe mit id beginnt an der letzten Lage der alten Gruppe und gleitet
     zwei Bilder später zum gewählten Reiter. */
  const AKTIV = ':scope > :is([aria-selected=true], [aria-pressed=true], [aria-checked=true], [aria-current]:not([aria-current=false]))';
  const lagen = new Map();
  const wartet = new WeakSet();
  function pille(g, [x, y, b, h]) {
    g.style.setProperty('--gleiter-x', `${x}px`);
    g.style.setProperty('--gleiter-y', `${y}px`);
    g.style.setProperty('--gleiter-b', `${b}px`);
    g.style.setProperty('--gleiter-h', `${h}px`);
  }
  function gleiten(g) {
    if (!g.isConnected) return; // eine entfernte Gruppe meldet Grösse null; ihre Lage gilt nicht als letzte
    const a = g.querySelector(AKTIV);
    // ohne Wahl oder mit verstecktem Reiter (etwa ein Bereich ohne eigenen Platz in der Leiste) ruht die Pille unsichtbar
    if (!a || (g.offsetWidth && !a.offsetWidth)) {
      g.setAttribute('data-gleiter', 'leer');
      return;
    }
    const neu = !['bereit', 'start'].includes(g.getAttribute('data-gleiter'));
    if (neu) g.setAttribute('data-gleiter', 'start'); // vor dem Messen: macht die Gruppe zum Bezug der Lage
    const lage = [a.offsetLeft, a.offsetTop, a.offsetWidth, a.offsetHeight];
    const alt = neu && g.id ? lagen.get(g.id) : null;
    if (g.id) lagen.set(g.id, lage);
    if (wartet.has(g)) return;
    if (!neu) {
      pille(g, lage);
      return;
    }
    pille(g, alt || lage);
    if (alt) wartet.add(g);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      wartet.delete(g);
      if (!g.isConnected) return;
      g.setAttribute('data-gleiter', 'bereit');
      if (alt) gleiten(g);
    }));
  }
  /* Andere Fensterbreite (Handy gedreht): Die Pille steht sofort richtig. Gleitet sie von ihrem alten Platz ausserhalb
     des Fensters herein, behält Chromium diesen Platz als Breite der Seite. */
  let fensterBreite = innerWidth;
  function sofort(g) {
    g.setAttribute('data-gleiter', 'start');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (g.getAttribute('data-gleiter') === 'start' && !wartet.has(g)) g.setAttribute('data-gleiter', 'bereit');
    }));
  }
  const groesse = new ResizeObserver((liste) => {
    const gedreht = innerWidth !== fensterBreite;
    fensterBreite = innerWidth;
    const gruppen = new Set();
    for (const e of liste) {
      const g = e.target.matches('[data-gleiten]') ? e.target : e.target.parentElement;
      if (g?.matches('[data-gleiten]')) gruppen.add(g);
    }
    for (const g of gruppen) {
      if (gedreht && g.getAttribute('data-gleiter') === 'bereit') sofort(g);
      gleiten(g);
    }
  });

  /* Wischen mit Neigung */
  let wisch = null;
  let geschoben = null;
  // Ab hier gilt der Zug als weit genug: ein Drittel der Karte, auf breiten Karten (Laptop) höchstens 140 px
  const weitGenug = (w) => Math.min(w.breite * 0.35, 140);
  function tempo(w, jetzt) {
    const p = w.proben.filter((s) => jetzt - s.t < 100);
    if (p.length < 2) return 0;
    return (p[p.length - 1].x - p[0].x) / Math.max(16, p[p.length - 1].t - p[0].t);
  }
  function wischZeichnen() {
    if (!wisch) return;
    const w = wisch;
    const ziel = still.matches ? 0 : zahl(tempo(w, performance.now()) * 12, -14, 14);
    w.r += (ziel - w.r) * 0.25;
    w.k.style.setProperty('--wisch-x', `${w.dx}px`);
    w.k.style.setProperty('--wisch-r', `${w.r.toFixed(2)}deg`);
    w.k.style.setProperty('--wisch-anteil', zahl(w.dx / weitGenug(w), -1, 1).toFixed(3));
    w.rahmen = requestAnimationFrame(wischZeichnen);
  }
  function wischRuhe(k) {
    k.removeAttribute('data-wisch');
    for (const n of ['--wisch-x', '--wisch-r', '--wisch-anteil']) k.style.removeProperty(n);
  }
  function wegfliegen(k, richtung) {
    const zeichen = richtung === 'rechts' ? 1 : -1;
    k.setAttribute('data-wisch', 'fliegt');
    k.style.setProperty('--wisch-x', `${zeichen * (k.offsetWidth + 160) * 1.2}px`);
    k.style.setProperty('--wisch-r', still.matches ? '0deg' : `${zeichen * 18}deg`);
    k.style.setProperty('--wisch-anteil', String(zeichen));
    k.dispatchEvent(new CustomEvent('wegflug', { bubbles: true, detail: { richtung } }));
    setTimeout(() => {
      k.dispatchEvent(new CustomEvent('gewischt', { bubbles: true, detail: { richtung } }));
      wischRuhe(k);
      if (still.matches) return;
      k.setAttribute('data-wisch', 'kommt');
      setTimeout(() => { if (k.getAttribute('data-wisch') === 'kommt') k.removeAttribute('data-wisch'); }, 340);
    }, still.matches ? 0 : 320);
  }
  function zurueck(k) {
    k.setAttribute('data-wisch', 'zurueck');
    k.style.setProperty('--wisch-x', '0px');
    k.style.setProperty('--wisch-r', '0deg');
    k.style.setProperty('--wisch-anteil', '0');
    setTimeout(() => { if (k.getAttribute('data-wisch') === 'zurueck') wischRuhe(k); }, 420);
  }
  document.addEventListener('pointerdown', (e) => {
    const k = innen(e, '[data-wischen]');
    if (!k || !e.isPrimary || e.button !== 0 || ['fliegt', 'kommt'].includes(k.getAttribute('data-wisch'))) return;
    const bedienen = innen(e, 'button, a, input, select, textarea, label, summary');
    if (bedienen && bedienen !== k && k.contains(bedienen)) return;
    wisch = { k, id: e.pointerId, x0: e.clientX, dx: 0, r: 0, breite: k.offsetWidth, proben: [{ x: e.clientX, t: e.timeStamp }], rahmen: 0 };
    k.setPointerCapture?.(e.pointerId);
    k.setAttribute('data-wisch', 'zieht');
    wisch.rahmen = requestAnimationFrame(wischZeichnen);
  });
  document.addEventListener('pointermove', (e) => {
    if (!wisch || e.pointerId !== wisch.id) return;
    wisch.dx = e.clientX - wisch.x0;
    wisch.proben.push({ x: e.clientX, t: e.timeStamp });
    if (wisch.proben.length > 30) wisch.proben.shift();
  });
  function wischEnde(e, abbruch) {
    if (!wisch || e.pointerId !== wisch.id) return;
    const w = wisch;
    wisch = null;
    cancelAnimationFrame(w.rahmen);
    const v = tempo(w, e.timeStamp);
    if (Math.abs(w.dx) > 6) geschoben = w.k;
    const weit = Math.abs(w.dx) > weitGenug(w);
    const schnell = Math.abs(v) > 0.5 && Math.sign(v) === Math.sign(w.dx) && Math.abs(w.dx) > 24;
    if (!abbruch && (weit || schnell)) wegfliegen(w.k, w.dx > 0 ? 'rechts' : 'links');
    else zurueck(w.k);
  }
  document.addEventListener('pointerup', (e) => wischEnde(e, false));
  document.addEventListener('pointercancel', (e) => wischEnde(e, true));
  document.addEventListener('click', (e) => {
    if (!geschoben) return;
    const k = geschoben;
    geschoben = null;
    if (e.target instanceof Node && k.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  document.addEventListener('dragstart', (e) => { if (innen(e, '[data-wischen]')) e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    const k = e.target instanceof Element && e.target.matches('[data-wischen]') ? e.target : null;
    if (!k || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || k.hasAttribute('data-wisch')) return;
    e.preventDefault();
    wegfliegen(k, e.key === 'ArrowRight' ? 'rechts' : 'links');
  });

  /* Menü aus dem Ursprung: Mitte des auslösenden Knopfs relativ zum Panel, vor dem ersten Bild gesetzt */
  let ausloeser = null;
  const merken = (e) => { ausloeser = innen(e, 'button, a, [role=button], [tabindex]'); };
  document.addEventListener('pointerdown', merken, true);
  document.addEventListener('keydown', (e) => { if (taste(e)) merken(e); }, true);
  /* Nachbild: Preact und Vue nehmen beim Schliessen zuerst den Inhalt aus dem Dialog, der Rahmen fiele vor den Augen
     zusammen. Darum kommt der Inhalt unbedienbar zurück, bis der Dialog weg ist, samt der Stelle, an der er gerollt war. */
  const nachbilder = new Map();
  let gerollt = [];
  const merkeRollen = () => {
    gerollt = [...document.querySelectorAll('dialog.ursprung[open] *')].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollTop, e.scrollLeft]);
  };
  for (const art of ['pointerup', 'keydown']) document.addEventListener(art, merkeRollen, true);
  function raeume(d) {
    const n = nachbilder.get(d);
    if (!n) return;
    clearTimeout(n.timer);
    nachbilder.delete(d);
    for (const k of n.knoten) k.remove();
  }
  function nachbild(d, entfernt) {
    const knoten = [...entfernt].filter((k) => k.nodeType === 1 && !k.isConnected && !k.inert); // inert: eben weggeräumt
    if (still.matches || !knoten.length || d.firstElementChild || !d.isConnected || nachbilder.has(d)) return;
    for (const k of knoten) k.inert = true;
    d.append(...knoten);
    for (const [e, oben, links] of gerollt) if (d.contains(e)) { e.scrollTop = oben; e.scrollLeft = links; }
    nachbilder.set(d, { knoten, timer: setTimeout(raeume, 400, d) });
  }
  const ursprungPlan = new Map(); // Panel und Knopf für das nächste Bild; ein ausdrücklich genannter Knopf gewinnt
  function ursprung(panel, quelle) {
    const schon = ursprungPlan.has(panel);
    ursprungPlan.set(panel, quelle || (schon ? ursprungPlan.get(panel) : ausloeser));
    if (schon) return;
    requestAnimationFrame(() => {
      const knopf = ursprungPlan.get(panel);
      ursprungPlan.delete(panel);
      if (!knopf?.isConnected || knopf === panel || panel.contains(knopf)) {
        panel.style.removeProperty('--ursprung-x');
        panel.style.removeProperty('--ursprung-y');
        return;
      }
      const q = knopf.getBoundingClientRect();
      // Lage ohne Skalierung: Popover und Dialoge stehen fest im Fenster (offsetParent null), sonst über ihren offsetParent
      const eltern = panel.offsetParent;
      const basis = eltern ? eltern.getBoundingClientRect() : { left: 0, top: 0 };
      const links = basis.left + (eltern ? eltern.clientLeft : 0) + panel.offsetLeft;
      const oben = basis.top + (eltern ? eltern.clientTop : 0) + panel.offsetTop;
      panel.style.setProperty('--ursprung-x', `${(q.left + q.width / 2 - links).toFixed(1)}px`);
      panel.style.setProperty('--ursprung-y', `${(q.top + q.height / 2 - oben).toFixed(1)}px`);
    });
  }
  document.addEventListener('beforetoggle', (e) => {
    if (e.newState === 'open' && e.target instanceof Element && e.target.matches('.ursprung')) ursprung(e.target);
  }, true);

  /* Fliessen: vor jeder Bedienung die Lage der sichtbaren Blöcke merken; ändert sich danach der Inhalt, noch vor dem
     nächsten Bild jeden Block an seine alte Stelle setzen und von dort zur neuen gleiten lassen */
  const FLIESSEN = { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' }; // wie --dauer-mittel und --kurve-sanft
  const AUFTRITT = 240; // so lange tritt eine neue Ansicht auf
  const FRISCH_MS = 700; // so lange gilt die gemerkte Lage, auch für Inhalte, die erst nach dem Klick geladen werden
  const GANZ = 'svg, canvas, img, video, button, a, input, select, textarea, tr, p, h1, h2, h3, h4, h5, h6, [data-wischen], .stapel';
  const DIALOG = 'dialog, [popover]';
  const amStueck = (e) => e.matches(GANZ) || !e.firstElementChild || [...e.childNodes].some((k) => k.nodeType === 3 && k.data.trim());
  const laufend = new Set(); // Wege von einer Stelle zur anderen
  const auftritte = new Map(); // was gerade neu auftritt, mit seiner Animation
  let gemerkt = null;
  /** Verkleinerte Vorschau (zoom): Lagen misst man im Fenster, Wege und Höhen gelten vor dem Verkleinern */
  const zoomVon = (k) => k.currentCSSZoom || 1;
  /** So weit unter seinem Platz steht ein Element, das gerade auftritt */
  const nochTiefer = (k) => (auftritte.has(k) ? (parseFloat(getComputedStyle(k).translate.split(' ')[1]) || 0) * zoomVon(k) : 0);
  /** Dasselbe samt allem, worin es steht */
  function tiefer(k) {
    let v = 0;
    if (auftritte.size) for (; k; k = k.parentElement) v += nochTiefer(k);
    return v;
  }
  /** Lage aller Blöcke im Behälter; was auftritt, zählt an seinem Platz */
  function bloecke(behaelter, liste) {
    const h = innerHeight;
    const gehe = (el, tiefe, versatz) => {
      for (const k of el.children) {
        if (k.matches(DIALOG) || k.classList.contains('walze-band')) continue; // das Band der Walze läuft für sich
        const r = k.getBoundingClientRect();
        if (!r.width && !r.height) {
          if (k.firstElementChild && getComputedStyle(k).display === 'contents') gehe(k, tiefe, versatz);
          continue;
        }
        if (r.bottom < -h || r.top > 2 * h) continue;
        const v = versatz + nochTiefer(k);
        liste.set(k, v ? new DOMRect(r.x, r.y - v, r.width, r.height) : r);
        if (tiefe < 6 && liste.size < 400 && !amStueck(k)) gehe(k, tiefe + 1, v);
      }
    };
    gehe(behaelter, 0, tiefer(behaelter));
    return liste;
  }
  const alleBloecke = (behaelter) => behaelter.reduce((liste, b) => bloecke(b, liste), new Map());
  const momentan = (behaelter) => ({
    y: scrollY, hoehe: document.documentElement.scrollHeight, uhr: document.timeline.currentTime, lagen: alleBloecke(behaelter),
    dialoge: new Map(behaelter.filter((b) => b.matches(DIALOG)).map((b) => [b, b.getBoundingClientRect()])),
  });
  const frisch = () => gemerkt && performance.now() - gemerkt.zeit < FRISCH_MS;
  /* Rollt die Seite gerade, weich oder unter dem Finger? Das eigene Nachrücken (nachruecken) zählt nicht */
  let gerolltUm = -Infinity, eigeneStelle = NaN;
  const rollt = () => performance.now() - gerolltUm < 150;
  function nachruecken(weg) {
    scrollBy({ top: weg, behavior: 'instant' });
    eigeneStelle = scrollY;
  }
  let cssWartet = 0;
  function merkeLage() {
    if (cssWartet) return; // der Tipp hat eben ein Feld geöffnet: Es gilt die Lage davor, nicht die beim Loslassen
    gemerkt = null;
    if (still.matches) return;
    const behaelter = [...document.querySelectorAll('[data-fliessen]')].filter((b) => b.getClientRects().length);
    if (behaelter.length) gemerkt = { zeit: performance.now(), ansicht: new Map(behaelter.map((b) => [b, b.dataset.ansicht || ''])), ...momentan(behaelter) };
  }
  /** Solange sich etwas bewegt, gilt als «vorher», was zuletzt im Bild stand. Zeichnet die App nochmals, geht es von
      dort weiter und nicht nochmals von vorne */
  const merkeBild = () => Object.assign(gemerkt, momentan([...gemerkt.ansicht.keys()].filter((b) => b.isConnected)));
  let folgt = 0;
  function folge() {
    folgt = 0;
    if (!gemerkt) return;
    merkeBild();
    if (laufend.size || auftritte.size) folgt = requestAnimationFrame(folge);
  }
  let ab = null; // Zeit der gemerkten Lage, wenn ein laufender Weg weitergeht
  function bewege(el, bilder) {
    const a = el.animate(bilder, FLIESSEN);
    if (ab !== null) a.startTime = ab;
    laufend.add(a);
    a.onfinish = a.oncancel = () => laufend.delete(a);
  }
  function dialogHoehe(b, v) {
    const n = b.getBoundingClientRect();
    if (Math.abs(v.height - n.height) < 1) return;
    const rand = getComputedStyle(b).boxSizing === 'border-box' ? 0 : n.height - parseFloat(getComputedStyle(b).height);
    bewege(b, [{ height: `${v.height - rand}px` }, { height: `${n.height - rand}px` }]);
  }
  /** Sieht man, wo das Element aufhört? Zeilen und Text ohne Fläche und Rand dürfen in der Höhe wechseln */
  const hatFlaeche = (s) => s.display.startsWith('table') === false && (s.boxShadow !== 'none' || s.borderBottomWidth !== '0px'
    || !['rgba(0, 0, 0, 0)', 'transparent'].includes(s.backgroundColor));
  /** Unterkante des klebenden Kopfs, darüber sieht man vom Inhalt nichts */
  function kopfkante() {
    const k = document.querySelector('header');
    return k && ['sticky', 'fixed'].includes(getComputedStyle(k).position) ? Math.max(0, k.getBoundingClientRect().bottom) : 0;
  }
  /** Tritt als Ganzes auf. Was darin am Fenster klebt (Leiste unten), hinge während eines translate am Block statt am
      Fenster und spränge am Schluss: dann blendet er nur ein */
  function auftritt(k, optionen) {
    const klebt = !optionen && [k, ...k.querySelectorAll('*')].slice(0, 1500).some((e) => getComputedStyle(e).position === 'fixed');
    auftritte.get(k)?.cancel();
    const a = k.animate(klebt ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { ...FLIESSEN, duration: AUFTRITT, ...optionen });
    auftritte.set(k, a); // nicht zu den laufenden Wegen: Zeichnet die App nochmals, tritt es trotzdem fertig auf
    a.onfinish = a.oncancel = () => { if (auftritte.get(k) === a) auftritte.delete(k); };
  }
  /** Eine neue Ansicht. Bei einem Dialog bleibt der Rahmen stehen, nur sein Inhalt blendet auf */
  function neueAnsicht(b) {
    for (const k of b.matches(DIALOG) ? b.children : [b]) auftritt(k);
  }
  function fliessen() {
    cancelAnimationFrame(cssWartet);
    cssWartet = 0;
    const vor = gemerkt, neue = [], schon = new Set(auftritte.values());
    // Zeichnet die App unterwegs neu, geht der Weg von der gemerkten Lage aus weiter, und zwar ab ihrer Zeit. Sonst
    // begänne er bei jedem Bild von vorne und käme nie an, zum Beispiel wenn die App unter der ruhenden Maus nachmisst
    ab = laufend.size ? vor.uhr : null;
    for (const a of laufend) a.cancel();
    laufend.clear(); // das Ereignis zum Abbruch käme erst im nächsten Bild
    const alle = [...vor.ansicht.keys()].filter((b) => b.isConnected && !(b.matches(DIALOG) && !b.firstElementChild)); // ein Dialog, der eben schliesst, ist leer
    const behaelter = alle.filter((b) => {
      const ansicht = b.dataset.ansicht || '';
      if (ansicht === vor.ansicht.get(b)) return true;
      vor.ansicht.set(b, ansicht);
      if (vor.dialoge.has(b)) dialogHoehe(b, vor.dialoge.get(b));
      neue.push(b);
      return false;
    });
    if (behaelter.length) gleite(vor, behaelter, neue);
    ab = null;
    gemerkt = { ...vor, ...momentan(alle) };
    for (const b of neue) neueAnsicht(b);
    // Kommt gleich noch etwas nach (die App zeichnet in Schritten, der Computer spielt seine Karte), zählt es dazu
    if (laufend.size || [...auftritte.values()].some((a) => !schon.has(a))) gemerkt.zeit = performance.now();
    if (!folgt && (laufend.size || auftritte.size)) folgt = requestAnimationFrame(folge);
  }
  /** Alles in den Behältern von seiner alten Stelle (vor) zur neuen; was eine neue Ansicht zeigt (neue), tritt als Ganzes auf */
  function gleite(vor, behaelter, neue) {
    // Dialog, Kopf und Navigation stehen über der Seite und rollen nicht mit: Der Anker liegt im Inhalt
    const seite = behaelter.filter((b) => !b.closest(`${DIALOG}, header, nav`));
    const oben = seite.length ? kopfkante() : 0;
    const drin = (k) => k.isConnected && seite.some((b) => b.contains(k));

    // Anker: das Textfeld mit dem Fokus, sonst der oberste sichtbare Block, der noch da ist. Rollt die Seite selbst
    // (scrollTo, scrollIntoView), gilt das: Nachrücken bräche ein weiches Rollen ab. Wird die Seite kürzer und steht man
    // am Seitenende, rollt der Browser zurück: das zählt nicht als Rollen. Rollt er dagegen zu einem Element mit Fokus
    // (Tab) ans Seitenende, muss das stehen bleiben.
    const hoehe = document.documentElement.scrollHeight, ende = hoehe - innerHeight;
    if ((scrollY >= ende - 1 && hoehe < vor.hoehe) || (!rollt() && Math.abs(scrollY - vor.y) < 1)) {
      let anker = document.activeElement?.matches('input, textarea, select') ? document.activeElement : null;
      while (anker && !vor.lagen.has(anker)) anker = anker.parentElement;
      if (!anker || !drin(anker) || vor.lagen.get(anker).bottom < oben || vor.lagen.get(anker).top > innerHeight) {
        anker = [...vor.lagen].find(([k, r]) => r.top >= oben - 1 && r.top < innerHeight && drin(k) && k.offsetParent)?.[0];
      }
      // Nur wenn sich etwas verschoben hat: Auch null bräche ein weiches Rollen ab, das die Seite eben begonnen hat
      const weg = anker ? anker.getBoundingClientRect().top - tiefer(anker) - vor.lagen.get(anker).top : 0;
      if (Math.abs(weg) >= 1) nachruecken(weg);
    }
    // Neuer Knopf unter dem Rand (oder hinter der Tastatur des Handys): nachrücken, bis man ihn sieht
    const fenster = window.visualViewport;
    const unten = fenster ? fenster.offsetTop + fenster.height : innerHeight;
    for (const b of seite) {
      for (const k of b.querySelectorAll('[data-in-sicht]')) {
        const r = k.getBoundingClientRect(), kante = r.bottom - tiefer(k);
        if (!vor.lagen.has(k) && r.height && kante > unten - 16) nachruecken(kante - unten + 24);
      }
    }

    // Blöcke direkt im Behälter und alles mit eigener Fläche (Karten, Felder) wachsen und schrumpfen; was darunter
    // steht, folgt von selbst
    const sichtbar = (r) => r.bottom > 0 && r.top < innerHeight;
    const nach = alleBloecke(behaelter);
    for (const [b, v] of vor.dialoge) if (behaelter.includes(b)) dialogHoehe(b, v);
    for (const [k, n] of nach) {
      const v = vor.lagen.get(k);
      if (!v || !(sichtbar(v) || sichtbar(n))) continue;
      const start = n.top >= oben - 1 ? v.height : n.height + v.bottom - n.bottom;
      if (Math.abs(start - n.height) < 1 || start <= 0 || Math.abs(start - n.height) > 1.5 * innerHeight) continue;
      const s = getComputedStyle(k);
      if (!k.parentElement.matches('[data-fliessen]') && !hatFlaeche(s)) continue;
      const z = zoomVon(k), rand = s.boxSizing === 'border-box' ? 0 : n.height / z - parseFloat(s.height);
      bewege(k, [{ height: `${start / z - rand}px`, overflow: 'clip' }, { height: `${n.height / z - rand}px`, overflow: 'clip' }]);
    }

    // Wege: jeder Block von seiner alten Stelle, abzüglich dessen, was seine Eltern schon mitbringen
    const wege = new Map();
    const start = alleBloecke(behaelter);
    for (const [k, n] of start) {
      const eltern = wege.get(k.parentElement) || { x: 0, y: 0, neu: false };
      const v = vor.lagen.get(k);
      wege.set(k, neue.includes(k) ? { ...eltern, neu: true } : eltern);
      if (wege.get(k).neu) continue;
      const x = v ? v.left - n.left - eltern.x : 0;
      const y = v ? v.top - n.top - eltern.y : 0;
      if (!v || Math.abs(y) > 1.2 * innerHeight || Math.abs(x) > innerWidth) {
        if (sichtbar(n)) auftritt(k, { duration: FLIESSEN.duration, delay: 40, fill: 'backwards' });
        wege.set(k, { ...eltern, neu: true });
      } else if (Math.abs(x) >= 1 || Math.abs(y) >= 1) {
        const z = zoomVon(k);
        if (sichtbar(v) || sichtbar(n)) bewege(k, [{ translate: `${x / z}px ${y / z}px` }, { translate: '0 0' }]);
        wege.set(k, { x: eltern.x + x, y: eltern.y + y, neu: false });
      }
    }
  }
  /** Wechselt die ganze Seite samt Behälter (Kochmodus und zurück), tritt sie als Ganzes auf */
  function neueSeite(liste) {
    if (!frisch() || !gemerkt.ansicht.size || [...gemerkt.ansicht.keys()].some((b) => b.isConnected)) return;
    const neue = liste.flatMap((m) => [...m.addedNodes]).filter((k) => k.nodeType === 1 && k.isConnected && !k.matches(DIALOG) && k.getClientRects().length);
    if (!neue.length) return;
    gemerkt = null;
    for (const k of neue) if (!neue.some((x) => x !== k && x.contains(k))) auftritt(k);
  }
  /** Änderung innerhalb einer Zeichnung: Sie verschiebt rundherum nichts */
  const inZeichnung = (m) => (m.type === 'childList' ? m.target : m.target.parentElement)?.closest('svg');
  const fliesser = new MutationObserver((liste) => {
    if (liste.every(inZeichnung)) return;
    // Was beim Rollen nur seine Klasse wechselt (verdeckte Karte, aktiver Abschnitt), gehört zum Rollen, nicht zum Tipp
    if (rollt() && liste.every((m) => m.attributeName === 'class')) return;
    if (frisch()) return fliessen();
    gemerkt = null;
    if (still.matches) return;
    // Lädt eine Ansicht länger (langsames Netz, 3D), tritt sie trotzdem weich auf
    for (const m of liste) if (m.attributeName === 'data-ansicht' && m.oldValue !== m.target.dataset.ansicht) neueAnsicht(m.target);
  });
  for (const art of ['mousedown', 'click', 'change', 'submit', 'pointerup', 'keydown', 'beforeinput', 'gewischt', 'bestaetigt']) document.addEventListener(art, merkeLage, true);
  // Rollt die Seite oder ein Bereich darin nach der Bedienung weiter, hat man diese Wege schon gesehen: Es zählt die neue
  // Lage. Zuerst am Fenster, vor den Apps: Ändern sie beim Rollen etwas (Seitenzahl der Folien), gilt sie schon
  addEventListener('scroll', (e) => {
    if (e.target === document) {
      if (Math.abs(scrollY - eigeneStelle) >= 1 || Number.isNaN(eigeneStelle)) gerolltUm = performance.now();
      eigeneStelle = NaN;
    }
    if (!cssWartet && frisch()) merkeBild();
  }, { passive: true, capture: true });
  // Die Suche zum Aufklappen und Felder, die mit dem ersten Buchstaben erscheinen, ändern sich nur über CSS
  // (:focus-within, :placeholder-shown): Das sieht der Beobachter nicht, darum im nächsten Bild nachsehen
  for (const art of ['focusin', 'focusout', 'input', 'change']) {
    document.addEventListener(art, (e) => {
      if (cssWartet || !innen(e, '[data-fliessen]') || !frisch()) return;
      cssWartet = requestAnimationFrame(() => { cssWartet = 0; if (gemerkt) fliessen(); });
    });
  }

  // Mitten in einer Bewegung drucken: Auf dem Papier steht alles an seinem Platz
  addEventListener('beforeprint', () => { for (const a of [...laufend, ...auftritte.values()]) a.finish(); });

  /* Suche zum Aufklappen: zu geht sie erst, wenn der Tipp daneben fertig ist. Mit der Maus verliert das Feld den Fokus
     schon beim Drücken, der Knopf rückte dann unter dem Zeiger weg und der Klick träfe nichts */
  let gedrueckt = false, sucheOffen = null, sucheZu = 0;
  function sucheSchliessen() {
    clearTimeout(sucheZu);
    sucheZu = setTimeout(() => { sucheOffen?.removeAttribute('data-offen'); sucheOffen = null; }, 120);
  }
  document.addEventListener('pointerdown', () => { gedrueckt = true; }, true);
  for (const art of ['pointerup', 'pointercancel']) {
    document.addEventListener(art, () => { gedrueckt = false; if (sucheOffen) sucheSchliessen(); }, true);
  }
  document.addEventListener('focusout', (e) => {
    const s = innen(e, '.suche.klappbar');
    if (!s) return;
    if (sucheOffen !== s) sucheOffen?.removeAttribute('data-offen');
    sucheOffen = s;
    s.setAttribute('data-offen', '');
    if (!gedrueckt) sucheSchliessen();
  }, true);

  /* Knopf mit Fortschritt */
  function fortschritt(k) {
    let timer = 0;
    k.setAttribute('data-fortschritt', 'laeuft');
    k.removeAttribute('data-bestimmt');
    k.style.removeProperty('--fortschritt');
    k.setAttribute('aria-busy', 'true');
    k.setAttribute('aria-disabled', 'true');
    const ende = (zustand, text, ms) => {
      clearTimeout(timer);
      k.setAttribute('data-fortschritt', zustand);
      k.removeAttribute('aria-busy');
      if (text) ansage(text);
      timer = setTimeout(() => {
        k.removeAttribute('data-fortschritt');
        k.removeAttribute('data-bestimmt');
        k.removeAttribute('aria-disabled');
        k.style.removeProperty('--fortschritt');
      }, ms);
    };
    return {
      setze(anteil) {
        k.setAttribute('data-bestimmt', '');
        k.style.setProperty('--fortschritt', String(zahl(Number(anteil) || 0, 0, 1)));
      },
      fertig(text = 'Fertig') { ende('fertig', text, 1400); },
      fehler(text = 'Fehlgeschlagen') { ende('fehler', text, 1800); },
    };
  }

  /* Einrichten und neue Inhalte beobachten (Preact und Vue zeichnen nach dem Laden) */
  const beobachtet = new WeakSet();
  function einrichten() {
    magnete = [...document.querySelectorAll('[data-magnet]')];
    for (const g of document.querySelectorAll('[data-gleiten]')) {
      if (!beobachtet.has(g)) {
        beobachtet.add(g);
        groesse.observe(g);
      }
      for (const c of g.children) groesse.observe(c);
    }
    for (const b of document.querySelectorAll('[data-fliessen]')) {
      if (beobachtet.has(b)) continue;
      beobachtet.add(b);
      fliesser.observe(b, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'hidden', 'open', 'data-ansicht', 'data-offen'] });
    }
  }
  let geplant = 0;
  new MutationObserver((liste) => {
    neueSeite(liste);
    for (const m of liste) {
      const ziel = m.target;
      if (m.type !== 'attributes') {
        if (m.removedNodes.length && ziel.localName === 'dialog' && ziel.matches('.ursprung')) nachbild(ziel, m.removedNodes);
        continue;
      }
      if (m.attributeName === 'open') {
        if (ziel.matches('dialog.ursprung') && ziel.open) { raeume(ziel); ursprung(ziel); }
      } else if (ziel.parentElement?.matches('[data-gleiten]')) {
        gleiten(ziel.parentElement);
      }
    }
    if (!geplant) geplant = requestAnimationFrame(() => { geplant = 0; einrichten(); });
  }).observe(document.documentElement, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['aria-selected', 'aria-pressed', 'aria-checked', 'aria-current', 'data-gleiten', 'data-magnet', 'open'],
  });
  einrichten();
  document.fonts?.ready.then(() => { for (const g of document.querySelectorAll('[data-gleiten]')) gleiten(g); });

  /* Walze: ein Band aus Bildern rollt über einem Feld durch, wie die Walze eines Automaten, und bleibt auf dem letzten
     Bild stehen. Die App hat das letzte Bild schon gezeichnet, das Band zeigt nur, woher es kommt. bilder vom alten zum
     neuen; richtung «ab» (Standard): das Neue kommt von oben, «auf»: von unten. Dauer --dauer-mittel, ab dem vierten
     Bild je 60 ms mehr. Ohne Bewegung passiert nichts. */
  function walze(feld, bilder, optionen = {}) {
    const { verzoegerung = 0, richtung = 'ab' } = optionen;
    return new Promise((fertig) => {
      if (still.matches || !(feld instanceof Element) || !feld.isConnected || !Array.isArray(bilder) || bilder.length < 2) { fertig(false); return; }
      for (const alt of feld.querySelectorAll(':scope > .walze-band')) alt.remove();
      const reihe = richtung === 'auf' ? bilder : [...bilder].reverse();
      const band = document.createElement('div');
      band.className = 'walze-band';
      band.setAttribute('aria-hidden', 'true');
      for (const adresse of reihe) {
        const bild = new Image();
        bild.src = adresse;
        bild.alt = '';
        bild.draggable = false;
        band.append(bild);
      }
      const weg = `0 -${(reihe.length - 1) * 100}%`;
      const [von, nach] = richtung === 'auf' ? ['0 0', weg] : [weg, '0 0'];
      band.style.translate = von;
      feld.setAttribute('data-walze-laeuft', '');
      feld.append(band);
      const mittel = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dauer-mittel')) || 300;
      const a = band.animate([{ translate: von }, { translate: nach }],
        { duration: mittel + Math.max(0, reihe.length - 3) * 60, delay: verzoegerung, easing: 'cubic-bezier(.25, 1.1, .35, 1)', fill: 'both' });
      const ende = () => {
        band.remove();
        if (!feld.querySelector(':scope > .walze-band')) feld.removeAttribute('data-walze-laeuft');
        fertig(true);
      };
      a.finished.then(ende, ende);
    });
  }

  /* Umdrehen ohne Framework: ein Knopf mit data-umdrehen-knopf="id" dreht das Feld um und zeigt es in aria-pressed */
  document.addEventListener('click', (e) => {
    const k = innen(e, '[data-umdrehen-knopf]');
    if (!k || k.disabled) return;
    const feld = document.getElementById(k.getAttribute('data-umdrehen-knopf'));
    if (!feld) return;
    const um = !feld.hasAttribute('data-umgedreht');
    feld.toggleAttribute('data-umgedreht', um);
    k.setAttribute('aria-pressed', String(um));
  });

  window.ViaBewegung = { ansage, fortschritt, ursprung, wischen: wegfliegen, walze };
})();
