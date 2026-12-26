import { useQuery } from "../db/client";
import { useHaushalt } from "../lib/haushalt";
import { useSync } from "../lib/sync";
import { Abschnitt, Seite } from "../ui/kit";
import { Icon, type IconName } from "../ui/Icon";

/** Was als Nächstes kommt: steht schon hier, damit klar ist, was noch fehlt */
const IN_BEARBEITUNG: [icon: IconName, titel: string, text: string][] = [
  ["trend_hoch", "Diagramme und Abos", "Soll und Ist pro Kategorie als Bild, alle Abos auf einen Blick"],
];

const viele = (n: number, eins: string, mehrere: string) => `${n} ${n === 1 ? eins : mehrere}`;

/** Alles, was unten in der Leiste keinen Platz hat, in Gruppen */
export function Mehr() {
  const { household, konten, personen } = useHaushalt();
  const s = useSync();
  const kat = useQuery<{ n: number; b: number }>(`select count(*)::int as n, count(distinct life_area_id)::int as b from category where household_id = $1 and archived_at is null`, [household])?.[0];
  const preise = useQuery<{ n: number; alarme: number }>(`select (select count(*) from master_product where household_id = $1 and deleted_at is null)::int as n,
      (select count(*) from v_price_alert where household_id = $1 and seen_at is null)::int as alarme`, [household])?.[0];
  const abgleich = { lokal: "nur auf diesem Gerät", abgemeldet: "nicht angemeldet", fehler: "Abgleich gestört", bereit: "Abgleich läuft", laeuft: "Abgleich läuft" }[s.modus];
  const offene = konten.filter((k) => k.status !== "closed");
  return (
    <Seite titel="Mehr">
      <nav className="gruppen" aria-label="Weitere Seiten">
        <Gruppe titel="Auswerten und planen" eintraege={[
          ["ausgleich", "ausgleich", "Ausgleich", "Wer wem wie viel schuldet"],
          ["budget", "budget", "Budget und Planung", "Budgets, Fixkosten, Abos, Sparziele, Daueraufträge, Auswertung"],
          ["preise", "preis", "Produkte und Preise", preise ? [viele(preise.n, "Produkt", "Produkte"), preise.alarme > 0 && viele(preise.alarme, "Preisalarm", "Preisalarme")].filter(Boolean).join(" · ") : ""],
        ]} />
        <Gruppe titel="Einrichten" eintraege={[
          ["konten", "konten", "Konten und Töpfe", `${viele(offene.length, "Topf", "Töpfe")}, davon ${viele(offene.filter((k) => k.status === "active").length, "mit Konto", "mit Konto")}`],
          ["kategorien", "kategorien", "Kategorien", kat ? `${kat.n} Kategorien in ${kat.b} Lebensbereichen` : ""],
          ["personen", "personen", "Personen", personen.filter((p) => !p.archived_at).map((p) => p.display_name).join(", ")],
          ["einstellungen", "einstellungen", "Einstellungen", `Scanner, Sicherung, ${abgleich}`],
        ]} />
        <Abschnitt titel="In Bearbeitung">
          <ul className="list">
            {IN_BEARBEITUNG.map(([icon, name, text]) => (
              <li key={name} className="row"><span className="k-ico k-privat"><Icon name={icon} /></span><span className="zt"><b>{name}</b><small>{text}</small></span></li>
            ))}
          </ul>
        </Abschnitt>
        <Abschnitt titel="Frühere App">
          <ul className="list">
            <li><a href="../" className="row"><span className="k-ico k-privat"><Icon name="link" /></span><span className="zt"><b>Kasse unterwegs</b><small>Bleibt erreichbar, bis alles übernommen ist.</small></span><Icon name="rechts" className="text-muted" /></a></li>
          </ul>
        </Abschnitt>
      </nav>
    </Seite>
  );
}

function Gruppe({ titel, eintraege }: { titel: string; eintraege: [pfad: string, icon: IconName, titel: string, text: string][] }) {
  return (
    <Abschnitt titel={titel}>
      <ul className="list">
        {eintraege.map(([pfad, icon, name, text]) => (
          <li key={pfad}>
            <a href={`#/${pfad}`} className="row"><span className="k-ico k-privat"><Icon name={icon} /></span><span className="zt"><b>{name}</b><small>{text}</small></span><Icon name="rechts" className="text-muted" /></a>
          </li>
        ))}
      </ul>
    </Abschnitt>
  );
}
