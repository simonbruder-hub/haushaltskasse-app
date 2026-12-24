import type { Konto, Person } from "./data";

/** Töpfe, die beim Erfassen zur Wahl stehen: gemeinsame, persönliche (mit Personenname), Kinder */
export interface TopfOption { id: string; label: string; kind: string; owners: { person_id: string; share: number }[] }
export function topfOptionen(konten: Konto[], personen: Person[]): TopfOption[] {
  const offen = konten.filter((k) => k.status !== "closed");
  const out: TopfOption[] = [];
  for (const k of offen.filter((k) => k.owners.length > 1 && k.kind !== "kind")) out.push({ id: k.id, label: k.name, kind: k.kind, owners: k.owners });
  for (const p of personen.filter((p) => p.role === "adult" && !p.archived_at)) {
    const k = offen.find((x) => x.is_personal_default && x.owners.length === 1 && x.owners[0].person_id === p.id);
    if (k) out.push({ id: k.id, label: p.display_name, kind: k.kind, owners: k.owners });
  }
  for (const k of offen.filter((k) => k.kind === "kind")) out.push({ id: k.id, label: k.name, kind: k.kind, owners: k.owners });
  return out;
}

/** Persönlicher Topf einer Person */
export function persoenlich(konten: Konto[], personId: string | null | undefined): string | null {
  if (!personId) return null;
  return konten.find((k) => k.status !== "closed" && k.is_personal_default && k.owners.length === 1 && k.owners[0].person_id === personId)?.id ?? null;
}

/** Konten, von denen bezahlt werden kann: echte Konten (aktiv) */
export function zahlKonten(konten: Konto[]): Konto[] {
  return konten.filter((k) => k.status === "active").sort((a, b) => (a.owners.length > 1 ? -1 : 0) - (b.owners.length > 1 ? -1 : 0) || a.sort - b.sort);
}

/** Farbe hinter dem Anfangsbuchstaben; Weiss darauf hat mindestens 4.5:1 (styles/kontrast.test.ts) */
export const LADEN_FARBE: Record<string, string> = {
  migros: "#BF4A14", migrolino: "#BF4A14", coop: "#2A6FC4", coop_pronto: "#2A6FC4", lidl: "#0F7A55", denner: "#8F6300", aldi: "#1F3D7A",
  volg: "#B93030", spar: "#2A7F45", manor: "#A93D6C", ikea: "#1F5FAE", landi: "#3D7A2A",
};
