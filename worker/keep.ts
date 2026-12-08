import { parseDefence, parseName, trophyMove, VERSUS, type Attacked, type Posted, type Rival } from "../src/keep/meta/versus";
import type { Db } from "./api";

/*
 * KEEP's API under /api/keep/ (docs/keep/design.md, 他の人の守りを攻める), on the same D1 as
 * RINGFALL's (migrations/0005_keep.sql). The player sends their secret id in the Authorization
 * header; the tables hold only its public id (`publicId()`, a hash the secret cannot be read back
 * from), which is what other players are shown as an opponent's id.
 *
 * - `PUT /api/keep/defence` { name, soldiers }: the defence as now placed, kept as the snapshot an attack plays.
 * - `GET /api/keep/me`: the player's trophies, shield and the attacks on their defence, newest first.
 * - `POST /api/keep/match` { skip? }: an opponent among the nearest by trophies (not the player, not
 *   shielded, not one they attacked lately, not `skip`), with their defence as it stands now.
 * - `POST /api/keep/attacks` { defender, won, downs, total }: how an attack on an opponent found
 *   within `VERSUS.matchMs` ended; trophies move and a taken core shields the defender.
 *
 * Without a database every route answers 202 `no-database`, and the game plays the AI's layouts as ever.
 */

export type KeepError = "no-database" | "db-error" | "bad-request" | "too-large" | "unauthorized" | "not-found" | "method-not-allowed" | "no-rival" | "no-match" | "unknown-player";

export interface KeepEnv {
  DB?: Db;
}

const json = (status: number, body: unknown) => Response.json(body, { status });
const fail = (status: number, error: KeepError) => json(status, { ok: false, error });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** The largest body read: a full defence is about 1.5 kB. */
export const KEEP_MAX_BODY = 8192;

async function body(request: Request): Promise<{ raw: unknown } | Response> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > KEEP_MAX_BODY) return fail(413, "too-large");
  const text = await request.text();
  if (text.length > KEEP_MAX_BODY) return fail(413, "too-large");
  try {
    return { raw: text ? JSON.parse(text) : {} };
  } catch {
    return fail(400, "bad-request");
  }
}

interface PlayerRow {
  id: string;
  name: string;
  trophies: number;
  defence: string;
  shield_until: number;
}

/** A secret id's public id: the first 16 bytes of its SHA-256, written as a UUID. */
export async function publicId(secret: string): Promise<string> {
  const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret))).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

const one = async <T>(db: Db, sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>()).results[0] ?? null;

/** The routes under /api/keep/; `pick(n)` draws an index below n (Math.random by default, fixed in checks). */
export async function handleKeep(request: Request, env: KeepEnv, now: number, pick: (n: number) => number = (n) => Math.floor(Math.random() * n)): Promise<Response> {
  const path = new URL(request.url).pathname.slice("/api/keep/".length);
  const routes: Record<string, string> = { defence: "PUT", me: "GET", match: "POST", attacks: "POST" };
  const method = routes[path];
  if (!method) return fail(404, "not-found");
  if (request.method !== method) return new Response(JSON.stringify({ ok: false, error: "method-not-allowed" }), { status: 405, headers: { allow: method, "content-type": "application/json" } });
  const secret = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!UUID.test(secret)) return fail(401, "unauthorized");
  const db = env.DB;
  if (!db) return json(202, { ok: false, error: "no-database" });
  const player = await publicId(secret);
  const b = method === "GET" ? { raw: {} } : await body(request);
  if (b instanceof Response) return b;
  if (!isObj(b.raw)) return fail(400, "bad-request");
  try {
    if (path === "defence") return await putDefence(db, player, b.raw, now);
    if (path === "me") return await me(db, player, now);
    if (path === "match") return await match(db, player, b.raw, now, pick);
    return await attacks(db, player, b.raw, now);
  } catch {
    return fail(503, "db-error");
  }
}

async function putDefence(db: Db, player: string, raw: Record<string, unknown>, now: number) {
  const name = parseName(raw.name);
  const soldiers = parseDefence(raw.soldiers);
  if (!name || !soldiers) return fail(400, "bad-request");
  await db
    .prepare(
      "INSERT INTO keep_players (id, name, trophies, defence, shield_until, created_at, updated_at) VALUES (?1, ?2, 0, ?3, 0, ?4, ?4) " +
        "ON CONFLICT(id) DO UPDATE SET name = excluded.name, defence = excluded.defence, updated_at = excluded.updated_at",
    )
    .bind(player, name, JSON.stringify(soldiers), now)
    .run();
  const row = await one<{ trophies: number }>(db, "SELECT trophies FROM keep_players WHERE id = ?1", player);
  return json(200, { ok: true, trophies: row?.trophies ?? 0 });
}

async function me(db: Db, player: string, now: number) {
  const row = await one<PlayerRow>(db, "SELECT trophies, shield_until FROM keep_players WHERE id = ?1", player);
  if (!row) return fail(404, "unknown-player");
  const rows = (
    await db
      .prepare("SELECT a.won, a.downs, a.total, a.defender_delta AS delta, a.at, COALESCE(p.name, '?') AS by FROM keep_attacks a LEFT JOIN keep_players p ON p.id = a.attacker WHERE a.defender = ?1 ORDER BY a.at DESC, a.id DESC LIMIT ?2")
      .bind(player, VERSUS.log)
      .all<{ won: number; downs: number; total: number; delta: number; at: number; by: string }>()
  ).results;
  const attacked: Attacked[] = rows.map((r) => ({ by: r.by, won: !!r.won, downs: r.downs, total: r.total, delta: r.delta, at: r.at }));
  return json(200, { ok: true, trophies: row.trophies, shield: row.shield_until > now ? row.shield_until : 0, attacked });
}

async function match(db: Db, player: string, raw: Record<string, unknown>, now: number, pick: (n: number) => number) {
  const skip = typeof raw.skip === "string" && UUID.test(raw.skip) ? raw.skip : "";
  const self = await one<PlayerRow>(db, "SELECT trophies FROM keep_players WHERE id = ?1", player);
  if (!self) return fail(404, "unknown-player");
  const near = (
    await db
      .prepare(
        "SELECT id, name, trophies, defence FROM keep_players WHERE id != ?1 AND id != ?2 AND defence != '[]' AND shield_until <= ?3 AND updated_at >= ?4 " +
          "AND id NOT IN (SELECT defender FROM keep_attacks WHERE attacker = ?1 AND at >= ?5) ORDER BY ABS(trophies - ?6), updated_at DESC LIMIT ?7",
      )
      .bind(player, skip, now, now - VERSUS.staleMs, now - VERSUS.recentMs, self.trophies, VERSUS.near)
      .all<PlayerRow>()
  ).results;
  if (!near.length) return json(200, { ok: false, error: "no-rival" });
  const r = near[Math.min(near.length - 1, Math.max(0, pick(near.length)))];
  await db.prepare("INSERT INTO keep_matches (attacker, defender, at) VALUES (?1, ?2, ?3) ON CONFLICT(attacker, defender) DO UPDATE SET at = excluded.at").bind(player, r.id, now).run();
  const rival: Rival = { id: r.id, name: r.name, trophies: r.trophies, soldiers: (parseDefence(JSON.parse(r.defence)) ?? []) as Posted[] };
  return json(200, { ok: true, rival });
}

/** Whether a batch's statement changed a row (D1's result: `meta.changes`). */
const changed = (r: unknown) => isObj(r) && isObj(r.meta) && Number(r.meta.changes) > 0;

const count = (v: unknown, hi: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= hi;

async function attacks(db: Db, player: string, raw: Record<string, unknown>, now: number) {
  const { defender, won, downs, total } = raw;
  if (typeof defender !== "string" || !UUID.test(defender) || typeof won !== "boolean" || !count(total, 64) || !count(downs, total as number)) return fail(400, "bad-request");
  const move = trophyMove(won);
  // One transaction: every change waits on the match still standing, and the match is taken last, so
  // of two reports of one match the second finds it gone and changes nothing.
  const fresh = "EXISTS (SELECT 1 FROM keep_matches WHERE attacker = ?1 AND defender = ?2 AND at >= ?3)";
  const cut = now - VERSUS.matchMs;
  const done = await db.batch([
    db.prepare(`UPDATE keep_players SET trophies = MAX(0, trophies + ?4) WHERE id = ?1 AND ${fresh}`).bind(player, defender, cut, move.attacker),
    db.prepare(`UPDATE keep_players SET trophies = MAX(0, trophies + ?4), shield_until = CASE WHEN ?5 THEN ?6 ELSE shield_until END WHERE id = ?2 AND ${fresh}`).bind(player, defender, cut, move.defender, won ? 1 : 0, now + VERSUS.shieldMs),
    db
      .prepare(`INSERT INTO keep_attacks (attacker, defender, won, downs, total, attacker_delta, defender_delta, at) SELECT ?1, ?2, ?4, ?5, ?6, ?7, ?8, ?9 WHERE ${fresh}`)
      .bind(player, defender, cut, won ? 1 : 0, downs, total, move.attacker, move.defender, now),
    db.prepare("DELETE FROM keep_matches WHERE attacker = ?1 AND defender = ?2 AND at >= ?3").bind(player, defender, cut),
  ]);
  if (!changed(done[3])) return fail(409, "no-match");
  const row = await one<{ trophies: number }>(db, "SELECT trophies FROM keep_players WHERE id = ?1", player);
  return json(200, { ok: true, trophies: row?.trophies ?? 0, delta: move.attacker });
}
