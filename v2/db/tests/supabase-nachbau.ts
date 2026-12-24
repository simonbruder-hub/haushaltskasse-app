/**
 * Nachbau von Supabase für Tests: echter PostgreSQL 16 + PostgREST + JWT, davor ein Mini-Proxy für /rest/v1.
 * Die Migration wird genau so eingespielt wie im Supabase-SQL-Editor (Rolle postgres, Supabase-Standardrechte).
 * Läuft nur, wenn PostgreSQL (PG_BIN) und PostgREST (POSTGREST_BIN) vorhanden sind.
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";

export const PG_BIN = process.env.PG_BIN ?? "/usr/lib/postgresql/16/bin";
export const POSTGREST_BIN = process.env.POSTGREST_BIN ?? "";
export const verfuegbar = () => existsSync(`${PG_BIN}/postgres`) && !!POSTGREST_BIN && existsSync(POSTGREST_BIN);

const DIR = "/tmp/haushalt-pgtest";
// Unter 32768: Darüber vergibt Linux selbst Ports für ausgehende Verbindungen, ab und zu wäre einer schon besetzt
const PG_PORT = 25432, REST_PORT = 25433, PROXY_PORT = 25434;
const SECRET = "test-secret-nur-fuer-den-nachbau-mindestens-32-zeichen";
let rest: ChildProcess | null = null;
let proxy: http.Server | null = null;

// PostgreSQL startet nicht als root: im Container darum als Benutzer «postgres», sonst als man selbst
const root = process.getuid?.() === 0;
const alsPostgres = (cmd: string, args: string[]) => {
  const [programm, ...rest] = root ? ["runuser", "-u", "postgres", "--", cmd, ...args] : [cmd, ...args];
  return execFileSync(programm, rest, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
};
const psql = (db: string, sql: string) => alsPostgres(`${PG_BIN}/psql`, ["-h", DIR, "-p", String(PG_PORT), "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-q", "-c", sql]);
const psqlDatei = (db: string, datei: string) => alsPostgres(`${PG_BIN}/psql`, ["-h", DIR, "-p", String(PG_PORT), "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-q", "-f", datei]);

export function jwt(sub: string | null, role = "authenticated"): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ ...(sub ? { sub } : {}), role, aud: role, exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${body}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;
}
export const URL_SUPABASE = `http://localhost:${PROXY_PORT}`;

/** Startet den Nachbau und spielt alle Migrationen aus dem Ordner (sortiert) ein – wie «supabase db push». */
export async function starten(migrationsOrdner: string) {
  stoppen();
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  if (root) execFileSync("chown", ["postgres:postgres", DIR]);
  alsPostgres(`${PG_BIN}/initdb`, ["-D", `${DIR}/data`, "-A", "trust", "-U", "postgres", "--no-sync", "-E", "UTF8", "--locale=C.UTF-8"]);
  alsPostgres(`${PG_BIN}/pg_ctl`, ["-D", `${DIR}/data`, "-o", `-p ${PG_PORT} -k ${DIR} -c listen_addresses=localhost -c fsync=off`, "-l", `${DIR}/log`, "-w", "start"]);
  psql("postgres", "create database haushalt");
  // Supabase-Grundausstattung: Rollen, auth.uid(), Standardrechte im Schema public
  psql("haushalt", `
    create role anon nologin noinherit; create role authenticated nologin noinherit; create role service_role nologin noinherit bypassrls;
    create role authenticator login password 'geheim' noinherit; grant anon, authenticated, service_role to authenticator;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  for (const name of readdirSync(migrationsOrdner).filter((f) => f.endsWith(".sql")).sort()) {
    const kopie = `${DIR}/${name}`;
    execFileSync("cp", [`${migrationsOrdner}/${name}`, kopie]);
    chmodSync(kopie, 0o644);
    if (root) execFileSync("chown", ["postgres:postgres", kopie]);
    psqlDatei("haushalt", kopie);
  }

  writeFileSync(`${DIR}/postgrest.conf`, [
    `db-uri = "postgres://authenticator:geheim@localhost:${PG_PORT}/haushalt"`, `db-schemas = "public"`, `db-anon-role = "anon"`,
    `jwt-secret = "${SECRET}"`, `server-port = ${REST_PORT}`, `db-pool = 4`, `log-level = "warn"`].join("\n"));
  const protokoll = `${DIR}/postgrest.log`, ausgabe = openSync(protokoll, "w");
  const server = rest = spawn(POSTGREST_BIN, [`${DIR}/postgrest.conf`], { stdio: ["ignore", ausgabe, ausgabe] });
  let grund = "keine Antwort nach 30 Sekunden";
  let laeuft = true;
  server.on("error", (e) => { laeuft = false; grund = e.message; });
  server.on("exit", (code) => { laeuft = false; grund = `beendet mit Code ${code}`; });
  proxy = http.createServer((req, res) => {
    const pfad = (req.url ?? "").replace(/^\/rest\/v1/, "");
    const p = http.request({ host: "localhost", port: REST_PORT, path: pfad, method: req.method, headers: { ...req.headers, host: `localhost:${REST_PORT}` } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res);
    });
    p.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(p);
  }).listen(PROXY_PORT);
  for (const ende = Date.now() + 30_000; laeuft && Date.now() < ende;) {
    const ok = await fetch(`http://localhost:${REST_PORT}/`).then((r) => r.ok).catch(() => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`PostgREST startet nicht: ${grund}\n${readFileSync(protokoll, "utf8").slice(-2000)}`);
}

export function sql(q: string) { return psql("haushalt", q); }

export function stoppen() {
  rest?.kill(); rest = null;
  proxy?.close(); proxy = null;
  if (existsSync(`${DIR}/data/postmaster.pid`)) { try { alsPostgres(`${PG_BIN}/pg_ctl`, ["-D", `${DIR}/data`, "-m", "fast", "-w", "stop"]); } catch { /* schon gestoppt */ } }
}
