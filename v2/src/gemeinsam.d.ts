/** Schnittstelle von src/gemeinsam/bewegung.js */
interface Fortschritt { setze(anteil: number): void; fertig(text?: string): void; fehler(text?: string): void }
interface Window {
  ViaBewegung?: {
    ansage(text: string): void;
    fortschritt(knopf: Element): Fortschritt;
    ursprung(panel: Element, quelle?: Element | null): void;
  };
}
declare module "*/gemeinsam/menue.js";
declare module "*/gemeinsam/thema.js";
declare module "*/gemeinsam/bewegung.js";
