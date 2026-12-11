import { parseDefence, parseName, trophyMove, VERSUS, type Attacked, type Posted, type Rival } from "../src/keep/meta/versus";
import { BOT, botAttacks, botDefence, botId, BOTS, power, type Bot } from "../src/keep/meta/bots";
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
 *
 * The AI players (src/keep/meta/bots.ts) are rows of keep_players listed in keep_bots, put there as
 * `BOTS` is written on the first request a database serves in an isolate (`ensureBots()`). 相手を探す
 * tops the nearest people up with them, and `GET /api/keep/me` reckons their attacks on the player's
 * defence over the hours since the player last looked, both only while fewer than `VERSUS.near`
 * people are about.
 */

export type KeepError = "no-database" | "db-error" | "bad-request" | "too-large" | "unauthorized" | "not-found" | "method-not-allowed" | "no-rival" | "no-match" | "unknown-player";

export interface KeepEnv {
  DB?: Db;
  /** The AI players; `BOTS` when absent. The checks pass their own, or none. */
  KEEP_BOTS?: readonly Bot[];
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

/** The routes under /api/keep/; `pick(n)` draws an index below n and `rand()` a number in [0, 1) (Math.random by default, fixed in checks). */
export async function handleKeep(
  request: Request,
  env: KeepEnv,
  now: number,
  pick: (n: number) => number = (n) => Math.floor(Math.random() * n),
  rand: () => number = Math.random,
): Promise<Response> {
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
    await ensureBots(db, env.KEEP_BOTS ?? BOTS, now);
    if (path === "defence") return await putDefence(db, player, b.raw, now);
    if (path === "me") return await me(db, player, now, rand);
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

async function me(db: Db, player: string, now: number, rand: () => number) {
  const row = await one<PlayerRow>(db, "SELECT trophies, shield_until FROM keep_players WHERE id = ?1", player);
  if (!row) return fail(404, "unknown-player");
  await reckonAway(db, player, now, rand);
  const mine = (await one<PlayerRow>(db, "SELECT trophies, shield_until FROM keep_players WHERE id = ?1", player)) ?? row;
  const rows = (
    await db
      .prepare(
        "SELECT a.won, a.downs, a.total, a.defender_delta AS delta, a.at, COALESCE(p.name, '?') AS by, (b.id IS NOT NULL) AS bot FROM keep_attacks a " +
          "LEFT JOIN keep_players p ON p.id = a.attacker LEFT JOIN keep_bots b ON b.id = a.attacker WHERE a.defender = ?1 ORDER BY a.at DESC, a.id DESC LIMIT ?2",
      )
      .bind(player, VERSUS.log)
      .all<{ won: number; downs: number; total: number; delta: number; at: number; by: string; bot: number }>()
  ).results;
  const attacked: Attacked[] = rows.map((r) => ({ by: r.by, won: !!r.won, downs: r.downs, total: r.total, delta: r.delta, at: r.at, ...(r.bot ? { bot: true } : {}) }));
  return json(200, { ok: true, trophies: mine.trophies, shield: mine.shield_until > now ? mine.shield_until : 0, attacked });
}

// --- The AI players (src/keep/meta/bots.ts) ---------------------------------------------------------

/** Each database's bots put in as written, once an isolate; a failed one is tried again on the next request. */
const botsReady = new WeakMap<Db, Promise<void>>();

/**
 * The bots as `bots` lists them: each one's row in keep_players with its name and defence as written
 * (its trophies and shield as they have moved), listed in keep_bots; a bot no longer listed taken out
 * with its matches and attacks. `BOTS = []` so takes every bot out.
 */
export function ensureBots(db: Db, bots: readonly Bot[], now: number): Promise<void> {
  let p = botsReady.get(db);
  if (!p) {
    p = putBots(db, bots, now).catch((e) => {
      botsReady.delete(db);
      throw e;
    });
    botsReady.set(db, p);
  }
  return p;
}

async function putBots(db: Db, bots: readonly Bot[], now: number) {
  const ids = bots.map((b) => botId(b.n));
  // Numbered, so the list may stand twice in one statement; NOT IN (NULL) takes nothing out, so an empty list is ('').
  const listed = `(${ids.map((_, i) => `?${i + 1}`).join(", ") || "''"})`;
  const gone = (sql: string) => db.prepare(sql.replaceAll("$LISTED", listed)).bind(...ids);
  await db.batch([
    gone("DELETE FROM keep_attacks WHERE (attacker IN (SELECT id FROM keep_bots) AND attacker NOT IN $LISTED) OR (defender IN (SELECT id FROM keep_bots) AND defender NOT IN $LISTED)"),
    gone("DELETE FROM keep_matches WHERE defender IN (SELECT id FROM keep_bots) AND defender NOT IN $LISTED"),
    gone("DELETE FROM keep_players WHERE id IN (SELECT id FROM keep_bots) AND id NOT IN $LISTED"),
    gone("DELETE FROM keep_bots WHERE id NOT IN $LISTED"),
    ...bots.flatMap((b) => [
      db
        .prepare(
          "INSERT INTO keep_players (id, name, trophies, defence, shield_until, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?5) " +
            "ON CONFLICT(id) DO UPDATE SET name = excluded.name, defence = excluded.defence",
        )
        .bind(botId(b.n), b.name, b.trophies, JSON.stringify(botDefence(b)), now),
      db.prepare("INSERT OR IGNORE INTO keep_bots (id, made_at) VALUES (?1, ?2)").bind(botId(b.n), now),
    ]),
  ]);
}

/** People other than the player with a defence touched within `VERSUS.staleMs`: while fewer than `VERSUS.near`, bots fill in. */
async function people(db: Db, player: string, now: number) {
  const r = await one<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM keep_players WHERE id != ?1 AND defence != '[]' AND updated_at >= ?2 AND id NOT IN (SELECT id FROM keep_bots)",
    player,
    now - VERSUS.staleMs,
  );
  return r?.n ?? 0;
}

const HOUR = 3_600_000;

/**
 * The bots' attacks on the player's defence over the whole hours since it was last reckoned (the
 * first look starts the reckoning, so a new player meets none), while fewer than `VERSUS.near`
 * people are about. The attacks and the reckoned time moving on are one transaction: every write
 * waits on the reckoned time still being the one read, and it is moved last, so of two looks at
 * once the second changes nothing, and a batch that fails leaves the hours to the next look.
 */
async function reckonAway(db: Db, player: string, now: number, rand: () => number) {
  const away = await one<{ at: number }>(db, "SELECT at FROM keep_away WHERE player = ?1", player);
  if (!away) {
    await db.prepare("INSERT OR IGNORE INTO keep_away (player, at) VALUES (?1, ?2)").bind(player, now).run();
    return;
  }
  const hours = Math.floor((now - away.at) / HOUR);
  if (hours < 1) return;
  const from = hours > BOT.hours ? now - BOT.hours * HOUR : away.at;
  const to = hours > BOT.hours ? now : away.at + hours * HOUR;
  const move = db.prepare("UPDATE keep_away SET at = ?2 WHERE player = ?1 AND at = ?3").bind(player, to, away.at);
  const done = await botsAway(db, player, now, from, to, rand);
  const still = "EXISTS (SELECT 1 FROM keep_away WHERE player = ?1 AND at = ?2)";
  await db.batch([
    ...done.flatMap((a) => {
      const m = trophyMove(a.won);
      return [
        db.prepare(`UPDATE keep_players SET trophies = MAX(0, trophies + ?4) WHERE id = ?3 AND ${still}`).bind(player, away.at, a.bot, m.attacker),
        db
          .prepare(`UPDATE keep_players SET trophies = MAX(0, trophies + ?3), shield_until = CASE WHEN ?4 THEN MAX(shield_until, ?5) ELSE shield_until END WHERE id = ?1 AND ${still}`)
          .bind(player, away.at, m.defender, a.won ? 1 : 0, a.at + VERSUS.shieldMs),
        db
          .prepare(`INSERT INTO keep_attacks (attacker, defender, won, downs, total, attacker_delta, defender_delta, at) SELECT ?3, ?1, ?4, ?5, ?6, ?7, ?8, ?9 WHERE ${still}`)
          .bind(player, away.at, a.bot, a.won ? 1 : 0, a.downs, a.total, m.attacker, m.defender, a.at),
      ];
    }),
    move,
  ]);
}

/**
 * What the bots would do to the player's defence between `from` and `to`: none with people about or
 * nothing placed. They come after the newest attack already on the player's record, since the page
 * shows only attacks newer than the newest it has shown.
 */
async function botsAway(db: Db, player: string, now: number, from: number, to: number, rand: () => number) {
  if ((await people(db, player, now)) >= VERSUS.near) return [];
  const self = await one<PlayerRow>(db, "SELECT trophies, defence, shield_until FROM keep_players WHERE id = ?1", player);
  const soldiers = self ? (parseDefence(JSON.parse(self.defence)) ?? []) : [];
  if (!self || !soldiers.length) return [];
  const last = (await one<{ at: number | null }>(db, "SELECT MAX(at) AS at FROM keep_attacks WHERE defender = ?1", player))?.at ?? 0;
  const start = Math.max(from, last + 1);
  const hours = Math.min(Math.floor((to - start) / HOUR), BOT.hours);
  if (hours < 1) return [];
  const bots = (
    await db.prepare("SELECT p.id, p.trophies, p.shield_until, p.defence FROM keep_players p JOIN keep_bots b ON b.id = p.id").all<PlayerRow>()
  ).results.map((b) => ({ id: b.id, trophies: b.trophies, shield: b.shield_until, power: power(parseDefence(JSON.parse(b.defence)) ?? []) }));
  return botAttacks({ trophies: self.trophies, shield: self.shield_until, soldiers }, bots, start, hours, rand, trophyMove, VERSUS.shieldMs);
}

async function match(db: Db, player: string, raw: Record<string, unknown>, now: number, pick: (n: number) => number) {
  const skip = typeof raw.skip === "string" && UUID.test(raw.skip) ? raw.skip : "";
  const self = await one<PlayerRow>(db, "SELECT trophies FROM keep_players WHERE id = ?1", player);
  if (!self) return fail(404, "unknown-player");
  const open = "id != ?1 AND id != ?2 AND defence != '[]' AND shield_until <= ?3 AND id NOT IN (SELECT defender FROM keep_attacks WHERE attacker = ?1 AND at >= ?4)";
  const near = (
    await db
      .prepare(`SELECT id, name, trophies, defence FROM keep_players WHERE ${open} AND updated_at >= ?5 AND id NOT IN (SELECT id FROM keep_bots) ORDER BY ABS(trophies - ?6), updated_at DESC LIMIT ?7`)
      .bind(player, skip, now, now - VERSUS.recentMs, now - VERSUS.staleMs, self.trophies, VERSUS.near)
      .all<PlayerRow & { bot?: number }>()
  ).results;
  // Too few people near: bots fill the rest (src/keep/meta/bots.ts).
  if (near.length < VERSUS.near)
    near.push(
      ...(
        await db
          .prepare(`SELECT id, name, trophies, defence, 1 AS bot FROM keep_players WHERE ${open} AND id IN (SELECT id FROM keep_bots) ORDER BY ABS(trophies - ?5) LIMIT ?6`)
          .bind(player, skip, now, now - VERSUS.recentMs, self.trophies, VERSUS.near - near.length)
          .all<PlayerRow & { bot?: number }>()
      ).results,
    );
  if (!near.length) return json(200, { ok: false, error: "no-rival" });
  const r = near[Math.min(near.length - 1, Math.max(0, pick(near.length)))];
  await db.prepare("INSERT INTO keep_matches (attacker, defender, at) VALUES (?1, ?2, ?3) ON CONFLICT(attacker, defender) DO UPDATE SET at = excluded.at").bind(player, r.id, now).run();
  const rival: Rival = { id: r.id, name: r.name, trophies: r.trophies, soldiers: (parseDefence(JSON.parse(r.defence)) ?? []) as Posted[], ...(r.bot ? { bot: true } : {}) };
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
