import { useEffect, useState } from "react";

/** Kleiner Hash-Router: funktioniert auf GitHub Pages in jedem Unterordner und offline.
 *  Eine neue Seite beginnt oben. Zurück und Vorwärts führen an die Stelle, an der man war (etwa mitten in die Liste der
 *  Belege): jeder Eintrag im Verlauf trägt dafür eine Nummer, die Lage dazu merkt sich «lagen». */
const lagen = new Map<number, number>();
let nummer = 0, aktuell = 0;
history.scrollRestoration = "manual";
if (typeof history.state?.nr === "number") aktuell = nummer = history.state.nr;
else history.replaceState({ ...history.state, nr: 0 }, "");

/** Die Seite füllt sich erst nach den Abfragen, und ein laufendes Rollen kann die Lage nochmals verschieben: höchstens
 *  eine Sekunde lang bei jedem Bild nachstellen, bis die Lage drei Bilder lang stimmt */
function rollen(ziel: number) {
  const ende = performance.now() + 1000;
  let gut = 0;
  const versuch = () => {
    if (Math.abs(scrollY - ziel) < 1) gut++;
    else { gut = 0; window.scrollTo({ top: ziel, behavior: "instant" }); }
    if (gut < 3 && performance.now() < ende) requestAnimationFrame(versuch);
  };
  versuch();
}

export function useRoute(): string[] {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const on = () => {
      lagen.set(aktuell, scrollY);
      const bekannt = history.state?.nr as number | undefined;
      if (bekannt === undefined) { aktuell = ++nummer; history.replaceState({ ...history.state, nr: aktuell }, ""); }
      else { aktuell = bekannt; nummer = Math.max(nummer, bekannt); }
      setHash(location.hash);
      rollen(bekannt === undefined ? 0 : lagen.get(bekannt) ?? 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
}
export const go = (path: string) => { location.hash = "#/" + path.replace(/^\//, ""); };
/** Zurück im Verlauf; wer direkt auf dieser Seite eingestiegen ist, landet auf der Seite darüber statt ausserhalb der App */
export const back = (fallback: string) => { if (aktuell > 0) history.back(); else go(fallback); };
