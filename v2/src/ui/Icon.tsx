import { SYMBOLE } from "./symbole";

/** Strichsymbole aus Lucide (src/ui/symbole.ts). Ohne Text daneben braucht der Knopf einen Namen. */
export type IconName = keyof typeof SYMBOLE;
export function Icon({ name, size, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
      style={size ? { width: size, height: size } : undefined} dangerouslySetInnerHTML={{ __html: SYMBOLE[name] }} />
  );
}

export const KONTO_ICON: Record<string, IconName> = { leben: "leben", privat: "privat", sparen: "sparen", freizeit: "freizeit", kind: "kind", zweck: "zweck" };
