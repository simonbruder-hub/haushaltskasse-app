import { useQuery } from "../db/client";
import { ichBin } from "../lib/sync";
import { useHaushalt } from "../lib/haushalt";
import { geld, heute, kurzDatum, monatName, monatsGrenzen } from "../lib/format";
import { topfOptionen } from "../lib/auswahl";
import { useBelege } from "../lib/belegliste";
import { Abschnitt, Avatar, farbe } from "../ui/kit";
import { Icon } from "../ui/Icon";
import { BelegEintrag } from "./Belege";
import { EinkaufKarte } from "./Einkauf";
import { ToDoKarte } from "./ToDo";
import { SALDO_SQL, schuld } from "./Ausgleich";
import { ALARM_SQL, alarmText, type Alarm } from "../lib/preise";
import { AMPEL, Heute } from "../budget/bausteine";
import { ampel, imMonat } from "../lib/planung";
import { FRIST } from "../budget/Fixkosten";

/** Übersicht: links der Stand (wer schuldet wem, was ist heute noch da), rechts was zuletzt geschah.
 *  Am Handy in derselben Reihenfolge untereinander. Was nichts zu sagen hat, fehlt. */
export function Uebersicht() {
  const { ich, personen, household } = useHaushalt();
  const me = personen.find((p) => p.id === ich);
  const n = useQuery<{ n: number }>(`select count(*)::int as n from transaction_header where household_id = $1 and deleted_at is null`, [household])?.[0]?.n;
  return (
    <section className="seite auftritt">
      <header className="seite-titel">
        <p className="eyebrow">{new Date().toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1>{me ? `Hallo ${me.display_name}` : "Willkommen"}</h1>
      </header>
      <div className="spalten uebersicht">
        <div className="spalte">
          {!me && <WerBinIch />}
          {n === 0 ? <ErsterBeleg /> : <AusgleichKarte />}
          <ToDoKarte />
          <EinkaufKarte />
          <PlanungKarte />
          <PreisKarte />
        </div>
        <div className="spalte">
          <DieserMonat />
          <LetzteBelege />
        </div>
      </div>
    </section>
  );
}

function ErsterBeleg() {
  return (
    <section className="card stand">
      <h2 className="text-t4">Erfasst euren ersten Einkauf</h2>
      <p className="text-ink2 text-fein max-w-[44ch]">Betrag, Laden, wer bezahlt hat und für wen. Die App rechnet aus, wer wem etwas schuldet.</p>
      <a href="#/erfassen" className="btn btn-primary justify-self-start"><Icon name="plus" />Beleg erfassen</a>
    </section>
  );
}

/** Wer schuldet wem: das Wichtigste zuerst */
function AusgleichKarte() {
  const { household, personen } = useHaushalt();
  const stand = useQuery<{ person_id: string; display_name: string; paid_total: number; my_share: number; transfers_net: number; balance: number }>(SALDO_SQL, [household]);
  if (!stand) return null;
  const s = schuld(stand);
  const p = (id: string) => personen.find((x) => x.id === id) ?? {};
  return (
    <section className="card stand">
      <div className="flex items-center gap-3">
        {s && <span className="avatars"><Avatar name={s.von.display_name} color={farbe(p(s.von.person_id))} /><Avatar name={s.an.display_name} color={farbe(p(s.an.person_id))} /></span>}
        <h2 className="titel-klein">{s ? <><b>{s.von.display_name}</b> schuldet <b>{s.an.display_name}</b></> : "Ausgleich"}</h2>
      </div>
      <p className="betrag stand-zahl">{s ? <><span>CHF</span> {geld(s.betrag)}</> : "Ihr seid quitt"}</p>
      <a href="#/ausgleich" className="textlink justify-self-start">Ausgleich ansehen<Icon name="rechts" /></a>
    </section>
  );
}

/** Budget heute und Kündigungsfristen: nur sichtbar, wenn es etwas zu sagen gibt (eine Abfrage) */
function PlanungKarte() {
  const { household, ich } = useHaushalt();
  const z = useQuery<{ typ: "budget" | "vertrag"; titel: string; wert: string | null; soll: string | null; ist: string | null; status: string | null; datum: string | null; tage: number | null }>(
    `select 'budget' as typ, b.name as titel, s.left_today::text as wert, s.available::text as soll, s.month_spent::text as ist, null as status, null::text as datum, s.remaining_days as tage
       from budget_status($1, $2) s join variable_budget b on b.id = s.budget_id where b.scope = 'person' and b.person_id = $3
     union all
     select 'vertrag', d.name, null, null, null, d.status, d.cancellation_deadline::text, d.days_left from vertrags_fristen($1, $2) d where d.status in ('remind', 'last_chance', 'missed')
      order by 1, 6, 2`, [household, heute(), ich]);
  if (!z?.length) return null;
  const budgets = z.filter((x) => x.typ === "budget"), vertraege = z.filter((x) => x.typ === "vertrag");
  return (
    <div className="contents" data-testid="planung-karte">
      {budgets.length > 0 && (
        <Abschnitt titel="Budget heute" aktion={<a href="#/budget" className="textlink">Budget<Icon name="rechts" /></a>}>
          <ul className="list">
            {budgets.map((b) => (
              <li key={b.titel} className="row">
                <span className="zt"><b>{b.titel}</b><small>{AMPEL[ampel(Number(b.soll), Number(b.ist), b.tage ?? 0, imMonat(heute()).tage)][0]}</small></span>
                <Heute wert={Number(b.wert)} />
              </li>
            ))}
          </ul>
        </Abschnitt>
      )}
      {vertraege.length > 0 && (
        <Abschnitt titel="Fristen">
          <ul className="list">
            {vertraege.map((v) => (
              <li key={v.titel}>
                <a href="#/budget/fixkosten" className="row">
                  <span className="zt"><b>{v.titel}</b><small>{v.status === "missed" ? "Kündigungsfrist verpasst" : `kündigen bis ${v.datum ? kurzDatum(v.datum) : ""}`}</small></span>
                  <span className={`schild ${FRIST[v.status ?? ""]?.[1] ?? ""}`}>{FRIST[v.status ?? ""]?.[0]}</span>
                </a>
              </li>
            ))}
          </ul>
        </Abschnitt>
      )}
    </div>
  );
}

/** Preise: neue Preisalarme und der schnelle Weg zum Preis im Laden */
function PreisKarte() {
  const { household } = useHaushalt();
  // eine Abfrage: die drei neuesten Alarme und ihre Gesamtzahl
  const alarme = useQuery<Alarm & { gesamt: number }>(`select x.*, (count(*) over ())::int as gesamt from (${ALARM_SQL} and seen_at is null) x
     order by x.observed_on desc limit 3`, [household]);
  if (!alarme) return null;
  const n = alarme[0]?.gesamt ?? 0;
  return (
    <section className="abschnitt" data-testid="preis-karte">
      <div className="abschnitt-kopf">
        <div><h2>Preise</h2><p>{n ? `${n} ${n === 1 ? "neuer Preisalarm" : "neue Preisalarme"}` : "Keine neuen Preisalarme"}</p></div>
        <a href="#/preis-pruefen" className="btn btn-soft"><Icon name="strichcode" />Preis prüfen</a>
      </div>
      {n > 0 && (
        <ul className="list">
          {alarme.map((a) => {
            const t = alarmText(a);
            return (
              <li key={a.id}>
                <a href={`#/preise/${a.master_product_id}`} className="row">
                  <Icon name={a.kind === "shrinkflation" ? "waage" : a.kind === "price_jump" ? "trend_hoch" : "trend_runter"} className={a.kind === "price_drop" ? "text-gut" : "text-rot"} />
                  <span className="zt"><b>{t.titel}: {a.produkt}{a.laden ? ` · ${a.laden}` : ""}</b><small>{t.text}</small></span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function DieserMonat() {
  const { household, konten, personen } = useHaushalt();
  const t = heute();
  const { von, bis } = monatsGrenzen(t);
  const toepfe = useQuery<{ topf: string; betrag: number }>(`
    select coalesce(l.cost_account_id, h.default_cost_account_id) as topf, sum(a.amount_base)::float8 as betrag
      from line_item_allocation a join line_item l on l.id = a.line_item_id join transaction_header h on h.id = l.transaction_id
     where h.household_id = $1 and h.status = 'confirmed' and h.deleted_at is null and h.booking_date >= $2 and h.booking_date < $3
     group by 1 order by 2 desc`, [household, von, bis]);
  const anzahl = useQuery<{ n: number }>(`select count(*)::int as n from transaction_header where household_id = $1 and status = 'confirmed'
     and deleted_at is null and booking_date >= $2 and booking_date < $3`, [household, von, bis])?.[0]?.n ?? 0;
  if (!toepfe || !anzahl) return null;
  const opts = topfOptionen(konten, personen);
  const summe = toepfe.reduce((s, x) => s + x.betrag, 0);
  const max = Math.max(...toepfe.map((x) => x.betrag), 1);
  return (
    <Abschnitt titel={monatName(t.slice(0, 7))} text={`${anzahl} ${anzahl === 1 ? "Beleg" : "Belege"}`} aktion={<span className="betrag text-t4">CHF {geld(summe)}</span>}>
      <ul className="grid gap-4 m-0 p-0 list-none">
        {toepfe.map((x) => {
          const o = opts.find((y) => y.id === x.topf) ?? konten.filter((k) => k.id === x.topf).map((k) => ({ label: k.name, kind: k.kind }))[0];
          return (
            <li key={x.topf} className={`grid gap-2 k-${o?.kind ?? "zweck"}`}>
              <span className="flex justify-between gap-4 text-fein"><span>{o?.label ?? "Topf"}</span><b className="num">{geld(x.betrag)}</b></span>
              <span className="balken" aria-hidden="true" style={{ "--anteil": Math.max(0.02, x.betrag / max), "--balken": "var(--k)" } as React.CSSProperties}><i /></span>
            </li>
          );
        })}
      </ul>
    </Abschnitt>
  );
}

function LetzteBelege() {
  const { household } = useHaushalt();
  const belege = useBelege(household, "order by h.booking_date desc, h.created_at desc limit 4");
  if (!belege?.length) return null;
  return (
    <Abschnitt titel="Zuletzt erfasst" aktion={<a href="#/belege" className="textlink">Alle Belege<Icon name="rechts" /></a>}>
      <ul className="list">{belege.map((b) => <li key={b.id}><BelegEintrag b={b} /></li>)}</ul>
    </Abschnitt>
  );
}

function WerBinIch() {
  const { personen } = useHaushalt();
  return (
    <section className="card stand">
      <h2 className="text-t4">Wer benutzt dieses Gerät?</h2>
      <p className="text-ink2 text-fein">Damit Vorschläge wie der persönliche Topf zu dir passen.</p>
      <div className="wahl-gruppe" data-gleiten="">
        {personen.filter((p) => p.role === "adult").map((p) => (
          <button key={p.id} className="wahl" onClick={() => ichBin(p.id)}><Avatar name={p.display_name} color={farbe(p)} size={24} />{p.display_name}</button>
        ))}
      </div>
    </section>
  );
}
