import { FACTORY_TOP } from "../src/ringfall/sim/config";
import { newIslandCode, parseIslandCode } from "../src/ringfall/meta/island-code";
import { LEAGUE, TROPHY, leagueIndex } from "../src/ringfall/meta/trophies";
import { LEAGUE_PERIOD, isLeague, periodOf, type LeagueBoard, type StandingRow } from "../src/ringfall/meta/leagues";
import { parseReplay } from "../src/ringfall/sim/replay-data";
import { NODE_IDS, parseHolds, parseLayoutsBody, parseParcels, parseRetaken, parseTakenParcels, type IslandOp } from "./island";
import type { ApiError } from "../src/ringfall/meta/island-errors";
import { ensureSchema, type Migration } from "./schema";
import { planMutualPicks, type PairCandidate, type PairPick } from "./neighbour-pair";
import { handleKeep } from "./keep";
import type { Bot } from "../src/keep/meta/bots";

/*
 * RINGFALL's API under /api/ (docs/ringfall/multiplayer.md, サーバー). A plain handler of a request
 * and the Worker's bindings, so that scripts/ringfall-server.ts and scripts/ringfall-island-server.ts
 * can run it on stand-ins.
 *
 * The bindings are optional: until a database is connected (the steps are in the doc), a valid
 * request to /api/island answers 202 `no-database` (a success, so the browser logs nothing) and the
 * game plays as ever; a write the database refuses answers 503 `db-error`. Likewise a request to
 * /api/islands/ answers 202 `no-island-server` without the `ISLAND` Durable Object binding.
 */

/** The part of D1's statement the API uses. */
export interface DbStatement {
  bind(...values: unknown[]): DbStatement;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

/** The part of a D1 database the API uses: `D1Database` satisfies it. */
export interface Db {
  prepare(sql: string): DbStatement;
  batch(statements: DbStatement[]): Promise<unknown[]>;
}

/** The part of a Durable Object stub the API uses. */
export interface IslandStub {
  fetch(request: Request): Promise<Response>;
}

/** The part of a Durable Object namespace the API uses: `DurableObjectNamespace` satisfies it. */
export interface IslandNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): IslandStub;
}

export interface ApiEnv {
  DB?: Db;
  /** The migrations the Worker brings the database up to before it is used (worker/schema.ts); absent, the schema is left as it is. */
  MIGRATIONS?: readonly Migration[];
  /** KEEP's AI players (src/keep/meta/bots.ts); `BOTS` when absent, as in production. */
  KEEP_BOTS?: readonly Bot[];
  /** The islands: one IslandDO (worker/island-do.ts) for each, by its code; absent until bound. */
  ISLAND?: IslandNamespace;
}

/** The largest body /api/island reads, in bytes: a summary is a few hundred. */
export const MAX_BODY = 4096;

const OUTCOMES = ["extracted", "dead"] as const;

/** What /api/island records: the player, their island after a settled raid, and the raid. */
export interface IslandPost {
  player: { id: string; name: string };
  island: { day: number; held: number; enemy: number; rival: number; factory: number; strength: number; trophies: number };
  raid?: { day: number; outcome: (typeof OUTCOMES)[number]; captured: number };
}

const json = (status: number, body: unknown) => Response.json(body, { status });
const fail = (status: number, error: ApiError) => json(status, { ok: false, error });

/**
 * 202 Accepted response for optional Worker bindings (D1 DB or ISLAND DO) that are not yet bound.
 * Returns `{ ok: false, error }` with HTTP 202 so clients can skip gracefully without error logging.
 */
const unbound = (error: "no-database" | "no-island-server") => json(202, { ok: false, error });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Node counts are bounded well above the island's node count, so a map that grows is still taken. */
const NODES_MAX = 64;
const DAY_MAX = 100000;
const LEVEL_MAX = 10;

/** A valid post, or null. Names are trimmed and counted in characters (1 to 24). */
export function parseIslandPost(raw: unknown): IslandPost | null {
  if (!isObj(raw) || !isObj(raw.player) || !isObj(raw.island)) return null;
  const { id, name } = raw.player;
  if (typeof id !== "string" || !UUID.test(id) || typeof name !== "string") return null;
  const trimmed = name.trim();
  const chars = [...trimmed].length;
  if (chars < 1 || chars > 24) return null;
  const i = raw.island;
  if (!int(i.day, 0, DAY_MAX) || !int(i.held, 0, NODES_MAX) || !int(i.enemy, 0, NODES_MAX) || !int(i.rival, 0, NODES_MAX)) return null;
  if (!int(i.factory, 0, LEVEL_MAX) || !int(i.strength, 0, LEVEL_MAX)) return null;
  // trophies optional for older clients; missing → TROPHY.start.
  const trophies = i.trophies === undefined ? TROPHY.start : int(i.trophies, TROPHY.min, TROPHY.max) ? (i.trophies as number) : null;
  if (trophies === null) return null;
  const post: IslandPost = {
    player: { id, name: trimmed },
    island: { day: i.day, held: i.held, enemy: i.enemy, rival: i.rival, factory: i.factory, strength: i.strength, trophies },
  };
  if (raw.raid !== undefined) {
    const r = raw.raid;
    if (!isObj(r) || !int(r.day, 0, DAY_MAX) || !(OUTCOMES as readonly unknown[]).includes(r.outcome) || !int(r.captured, 0, NODES_MAX)) return null;
    post.raid = { day: r.day, outcome: r.outcome as (typeof OUTCOMES)[number], captured: r.captured };
  }
  return post;
}

/**
 * The body as text, or null when it is longer than `MAX_BODY` bytes. A declared length over the cap
 * is refused before reading; otherwise the body is read chunk by chunk and dropped as soon as it
 * passes the cap, so a body with no or a false length is never held whole.
 */
async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** Records a post in one batch: the player (keeping when they were first seen), the island, and the raid. */
async function record(db: Db, post: IslandPost, now: number) {
  const { player, island, raid } = post;
  const before = await priorTrophies(db, player.id);
  const statements = [
    db
      .prepare("INSERT INTO players (id, name, created_at, seen_at) VALUES (?1, ?2, ?3, ?3) ON CONFLICT(id) DO UPDATE SET name = excluded.name, seen_at = excluded.seen_at")
      .bind(player.id, player.name, now),
    db
      .prepare(
        "INSERT INTO island_summaries (player_id, day, held, enemy, rival, factory, strength, updated_at, trophies) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) " +
          "ON CONFLICT(player_id) DO UPDATE SET day = excluded.day, held = excluded.held, enemy = excluded.enemy, rival = excluded.rival, factory = excluded.factory, strength = excluded.strength, updated_at = excluded.updated_at, trophies = excluded.trophies",
      )
      .bind(player.id, island.day, island.held, island.enemy, island.rival, island.factory, island.strength, now, island.trophies),
  ];
  if (raid) statements.push(db.prepare("INSERT INTO raids (player_id, day, outcome, captured, at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(player.id, raid.day, raid.outcome, raid.captured, now));
  await db.batch(statements);
  await joinLeague(db, player.id, before ?? island.trophies, island.trophies, now);
}

/** The trophies the player last reported, or null for a player not seen before. */
async function priorTrophies(db: Db, player: string): Promise<number | null> {
  const row = (await db.prepare("SELECT trophies FROM island_summaries WHERE player_id = ?1").bind(player).all<{ trophies: number }>()).results[0];
  return row ? row.trophies : null;
}

/**
 * The player's standing in this period's league (docs/ringfall/leagues.md): on their first report of
 * the period they join the league of `from` (the trophies they had before it), which holds to the
 * period's end; each report keeps the trophies they now have. Ties go to who reported first, then to the lower id, the same in a rank and in the board. Before the league migration ran nothing
 * is kept and nothing fails.
 */
async function joinLeague(db: Db, player: string, from: number, trophies: number, now: number) {
  try {
    await db
      .prepare(
        "INSERT INTO league_members (period, player_id, league, trophies, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) " +
          "ON CONFLICT(period, player_id) DO UPDATE SET trophies = excluded.trophies, updated_at = excluded.updated_at",
      )
      .bind(periodOf(now).n, player, leagueIndex(from), trophies, now)
      .run();
  } catch {
    // The table is not there yet: the league shows nobody until it is.
  }
}

/**
 * The player's name and trophies as they stand now (`POST /api/standing`), sent when the signal
 * station opens and when the name is changed, so the league is not a raid behind. Only a player the
 * server has seen (a summary of theirs) is kept.
 */
async function standing(env: ApiEnv, request: Request, now: number): Promise<Response> {
  const db = env.DB;
  if (!db) return unbound("no-database");
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const raw = body.raw;
  const player = isObj(raw) ? parsePlayer(raw.player) : null;
  if (!player || !isObj(raw) || !int(raw.trophies, TROPHY.min, TROPHY.max)) return fail(400, "bad-request");
  const trophies = raw.trophies as number;
  try {
    const before = await priorTrophies(db, player.id);
    if (before === null) return json(200, { ok: true });
    await db.batch([
      db.prepare("UPDATE players SET name = ?2, seen_at = ?3 WHERE id = ?1").bind(player.id, player.name, now),
      db.prepare("UPDATE island_summaries SET trophies = ?2 WHERE player_id = ?1").bind(player.id, trophies),
    ]);
    await joinLeague(db, player.id, before, trophies, now);
  } catch {
    return fail(503, "db-error");
  }
  // The island's own record takes the name too (its log and attacks name the owner by it), and nothing else.
  if (env.ISLAND) {
    const own = (await db.prepare("SELECT code FROM islands WHERE player_id = ?1").bind(player.id).all<{ code: string }>().catch(() => ({ results: [] as { code: string }[] }))).results;
    for (const { code } of own) await ask(env.ISLAND, code, { t: "rename", player }, now);
  }
  return json(200, { ok: true });
}

/** Where `player` stands in `league` of `period`: their rank and the league's size, or null when they are not in it. */
async function rankIn(db: Db, period: number, player: string): Promise<{ league: number; rank: number; trophies: number; size: number } | null> {
  const me = (
    await db.prepare("SELECT league, trophies, updated_at AS at FROM league_members WHERE period = ?1 AND player_id = ?2").bind(period, player).all<{ league: number; trophies: number; at: number }>()
  ).results[0];
  if (!me) return null;
  const r = (
    await db
      .prepare(
        "SELECT (SELECT COUNT(*) FROM league_members WHERE period = ?1 AND league = ?2 AND (trophies > ?3 OR (trophies = ?3 AND (updated_at < ?4 OR (updated_at = ?4 AND player_id < ?5))))) AS above, " +
          "(SELECT COUNT(*) FROM league_members WHERE period = ?1 AND league = ?2) AS size",
      )
      .bind(period, me.league, me.trophies, me.at, player)
      .all<{ above: number; size: number }>()
  ).results[0]!;
  return { league: me.league, rank: r.above + 1, trophies: me.trophies, size: r.size };
}

/**
 * A league's board (`GET /api/league?league=k`, the player's id in the header if they have one):
 * the period, how many are in each league, the league's top, and the player's own rank with those
 * round it; their last period's rank too. No player's id leaves the server, only names.
 */
async function board(env: ApiEnv, url: URL, player: string | null, now: number): Promise<Response> {
  const db = env.DB;
  if (!db) return unbound("no-database");
  // `league`: the league to show; else the player's own, else `band` (the league their trophies point to).
  const num = (k: string) => {
    const v = url.searchParams.get(k);
    return v === null ? null : Number(v);
  };
  const want = num("league");
  const band = num("band");
  if ((want !== null && !isLeague(want)) || (band !== null && !isLeague(band))) return fail(400, "bad-request");
  const period = periodOf(now);
  try {
    const mine = player ? await rankIn(db, period.n, player) : null;
    const last = player ? await rankIn(db, period.n - 1, player) : null;
    const league = want ?? mine?.league ?? band ?? 0;
    const counts = LEAGUE.map(() => 0);
    for (const c of (await db.prepare("SELECT league, COUNT(*) AS n FROM league_members WHERE period = ?1 GROUP BY league").bind(period.n).all<{ league: number; n: number }>()).results)
      if (isLeague(c.league)) counts[c.league] = c.n;
    const page = async (offset: number, limit: number): Promise<StandingRow[]> =>
      (
        await db
          .prepare(
            "SELECT p.name AS name, m.trophies AS trophies, m.player_id = ?3 AS me FROM league_members m JOIN players p ON p.id = m.player_id " +
              "WHERE m.period = ?1 AND m.league = ?2 ORDER BY m.trophies DESC, m.updated_at ASC, m.player_id ASC LIMIT ?4 OFFSET ?5",
          )
          .bind(period.n, league, player ?? "", limit, offset)
          .all<{ name: string; trophies: number; me: number }>()
      ).results.map((r, k) => ({ rank: offset + k + 1, name: r.name, trophies: r.trophies, ...(r.me ? { me: true } : {}) }));
    const top = await page(0, LEAGUE_PERIOD.top);
    const around =
      mine && mine.league === league && mine.rank > LEAGUE_PERIOD.top
        ? await page(Math.max(LEAGUE_PERIOD.top, mine.rank - 1 - LEAGUE_PERIOD.around), LEAGUE_PERIOD.around * 2 + 1)
        : [];
    const out: LeagueBoard = {
      period,
      league,
      counts,
      top,
      around,
      mine,
      last: last ? { league: last.league, rank: last.rank, size: last.size } : null,
    };
    return json(200, { ok: true, ...out });
  } catch {
    return unbound("no-database");
  }
}

const notAllowed = (allow: string) => new Response(JSON.stringify({ ok: false, error: "method-not-allowed" satisfies ApiError }), { status: 405, headers: { "content-type": "application/json", allow } });

/** The body as JSON; a Response for a body over the cap (413) or not JSON (400). */
async function readJson(request: Request): Promise<{ raw: unknown } | Response> {
  const text = await readBody(request);
  if (text === null) return fail(413, "too-large");
  try {
    return { raw: JSON.parse(text) };
  } catch {
    return fail(400, "bad-request");
  }
}

/** A player as a request names them: their secret id and a name of 1 to 24 characters, trimmed. */
function parsePlayer(raw: unknown): { id: string; name: string } | null {
  if (!isObj(raw)) return null;
  const { id, name } = raw;
  if (typeof id !== "string" || !UUID.test(id) || typeof name !== "string") return null;
  const trimmed = name.trim();
  const chars = [...trimmed].length;
  return chars >= 1 && chars <= 24 ? { id, name: trimmed } : null;
}

/** Op `op` of island `code`, answered by its Durable Object at `now`. */
async function ask(ns: IslandNamespace, code: string, op: IslandOp, now: number): Promise<Response> {
  try {
    return await ns.get(ns.idFromName(code)).fetch(new Request("https://island/op", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op, now }) }));
  } catch {
    return fail(503, "island-error");
  }
}

/** Codes drawn for one claim before it gives up: with 32^6 codes, a collision is rare and several in a row mean something is wrong. */
export const CLAIM_TRIES = 8;

/**
 * A claim (`POST /api/islands`): the server draws a code and asks that island's object to take
 * the player as its owner, drawing again while the code is someone's. A client never names the code
 * of the island it claims, so nobody can claim another's.
 */
async function claimIsland(request: Request, env: ApiEnv, ns: IslandNamespace, now: number, draw: () => string): Promise<Response> {
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const player = isObj(body.raw) ? parsePlayer(body.raw.player) : null;
  if (!player) return fail(400, "bad-request");
  for (let k = 0; k < CLAIM_TRIES; k++) {
    const code = draw();
    const r = await ask(ns, code, { t: "claim", player, code }, now);
    if (r.status === 201) await ownCode(env, code, player.id, now);
    if (r.status !== 409) return r;
  }
  return fail(503, "no-free-code");
}

/**
 * Records that `player` owns island `code`, for the neighbours' list. Only the server calls it, on
 * a claim it made and on a report the island took from its owner, so no client can name a code as
 * theirs. Without the database, or before its migration ran, nothing is kept and nothing fails.
 */
async function ownCode(env: ApiEnv, code: string, player: string, now: number) {
  try {
    await env.DB?.prepare("INSERT INTO islands (code, player_id, created_at) VALUES (?1, ?2, ?3) ON CONFLICT(code) DO UPDATE SET player_id = excluded.player_id").bind(code, player, now).run();
  } catch {
    // The table is not there yet (docs/ringfall/infrastructure.md): the neighbours' list stays empty.
  }
}

/** How many neighbours an island is offered, and how long a set of them lasts before it is drawn again. */
export const NEIGHBOURS = { count: 4, pool: 24, weekMs: 7 * 24 * 3600 * 1000, activeMs: 14 * 24 * 3600 * 1000 } as const;

/** A neighbour as the owner's camp shows it: whose island, its code, how far its owner has come, and what they did last. */
export interface Neighbour {
  code: string;
  name: string;
  held: number;
  total: number;
  day: number;
  /** Factory level last reported (守備隊 = 工場の部隊). */
  factory: number;
  /** Ranking trophies last reported (地図・信号所で名前の横に出す). */
  trophies: number;
  /** When its owner last settled a raid (epoch ms). */
  seen: number;
  /** That raid's cores captured and how it ended; null with no raid recorded. */
  captured: number | null;
  outcome: string | null;
  /** The slot at sea it stands in for the week (NEIGHBOUR_SLOTS), which sets the sea route to it. */
  slot?: number;
}

/**
 * The owner's neighbours (`GET /api/neighbours`, the owner's id in the header): islands whose owners
 * played in the last two weeks, nearest in trophies to the owner's (方向 A / TKT-195), drawn as a
 * **mutual** set for the week (TKT-201: if A lists B, B lists A). Kept in `neighbour_picks` so
 * trophies moving mid-week neither swap a neighbour nor move one onto another sea route; what is
 * shown of each (nodes held, its last raid) is read live.
 */
async function neighbours(env: ApiEnv, player: string, now: number): Promise<Response> {
  const db = env.DB;
  if (!db) return unbound("no-database");
  try {
    const mine = (
      await db
        .prepare("SELECT i.code AS code, s.trophies AS trophies FROM islands i LEFT JOIN island_summaries s ON s.player_id = i.player_id WHERE i.player_id = ?1")
        .bind(player)
        .all<{ code: string; trophies: number | null }>()
    ).results[0];
    if (!mine) return json(200, { ok: true, neighbours: [] });
    const week = Math.floor(now / NEIGHBOURS.weekMs);
    const kept = async () => (await db.prepare("SELECT slot, code FROM neighbour_picks WHERE player_id = ?1 AND week = ?2 ORDER BY slot").bind(player, week).all<{ slot: number; code: string }>()).results;
    let picks = await kept();
    if (!picks.length) {
      const trop = mine.trophies ?? TROPHY.start;
      const rows = (
        await db
          .prepare(
            "SELECT i.code AS code, i.player_id AS playerId, COALESCE(s.trophies, ?5) AS trophies FROM islands i JOIN players p ON p.id = i.player_id JOIN island_summaries s ON s.player_id = i.player_id " +
              "WHERE i.player_id != ?1 AND s.updated_at > ?2 ORDER BY abs(COALESCE(s.trophies, ?5) - ?3), s.updated_at DESC LIMIT ?4",
          )
          .bind(player, now - NEIGHBOURS.activeMs, trop, NEIGHBOURS.pool, TROPHY.start)
          .all<{ code: string; playerId: string; trophies: number }>()
      ).results;
      const pool: PairCandidate[] = rows.map((r) => ({ code: r.code, playerId: r.playerId, trophies: r.trophies }));
      // Existing picks of candidates this week (so we prefer already-mutual and skip full weeks).
      const existingByPlayer = new Map<string, PairPick[]>();
      if (pool.length) {
        const ids = pool.map((c) => c.playerId);
        const existing = (
          await db
            .prepare(
              `SELECT player_id AS playerId, slot, code FROM neighbour_picks WHERE week = ?1 AND player_id IN (${ids.map((_, k) => `?${k + 2}`).join(", ")})`,
            )
            .bind(week, ...ids)
            .all<{ playerId: string; slot: number; code: string }>()
        ).results;
        for (const e of existing) {
          const list = existingByPlayer.get(e.playerId) ?? [];
          list.push({ slot: e.slot, code: e.code });
          existingByPlayer.set(e.playerId, list);
        }
      }
      const planned = planMutualPicks({ code: mine.code, trophies: trop }, pool, week, existingByPlayer, NEIGHBOURS.count);
      // Kept for the week (a draw that raced another keeps the first), reciprocal INSERT OR IGNORE, old weeks let go.
      await db.batch([
        db.prepare("DELETE FROM neighbour_picks WHERE player_id = ?1 AND week < ?2").bind(player, week),
        ...planned.self.map((p) => db.prepare("INSERT OR IGNORE INTO neighbour_picks (player_id, week, slot, code) VALUES (?1, ?2, ?3, ?4)").bind(player, week, p.slot, p.code)),
        ...planned.reciprocal.map((r) =>
          db.prepare("INSERT OR IGNORE INTO neighbour_picks (player_id, week, slot, code) VALUES (?1, ?2, ?3, ?4)").bind(r.playerId, week, r.slot, r.code),
        ),
      ]);
      picks = await kept();
    }
    if (!picks.length) return json(200, { ok: true, neighbours: [] });
    // Each pick as it stands now: whose island, how much of it they hold, what they did last.
    const live = (
      await db
        .prepare(
          "SELECT i.code AS code, p.name AS name, s.held AS held, s.held + s.enemy + s.rival AS total, s.day AS day, s.factory AS factory, COALESCE(s.trophies, ?1) AS trophies, s.updated_at AS seen, " +
            "(SELECT r.captured FROM raids r WHERE r.player_id = i.player_id ORDER BY r.at DESC LIMIT 1) AS captured, " +
            "(SELECT r.outcome FROM raids r WHERE r.player_id = i.player_id ORDER BY r.at DESC LIMIT 1) AS outcome " +
            `FROM islands i JOIN players p ON p.id = i.player_id JOIN island_summaries s ON s.player_id = i.player_id WHERE i.code IN (${picks.map((_, k) => `?${k + 2}`).join(", ")})`,
        )
        .bind(TROPHY.start, ...picks.map((q) => q.code))
        .all<Neighbour>()
    ).results;
    const byCode = new Map(live.map((r) => [r.code, r]));
    const out = picks.flatMap((q) => {
      const r = byCode.get(q.code);
      return r ? [{ ...r, slot: q.slot }] : [];
    });
    return json(200, { ok: true, neighbours: out });
  } catch {
    return json(200, { ok: true, neighbours: [] });
  }
}

/**
 * /api/islands (a claim) and /api/islands/:code and below (docs/ringfall/multiplayer.md): the owner's
 * report (PUT), the island as anyone sees it (GET), the owner's log (GET …/log), the owner's layout
 * of their holdings' defence (PUT …/layout) and how another player's sortie on a holding ended (POST …/raids).
 */
async function handleIslands(request: Request, env: ApiEnv, now: number, url: URL, draw: () => string): Promise<Response> {
  if (url.pathname === "/api/islands") {
    if (request.method !== "POST") return notAllowed("POST");
    return env.ISLAND ? claimIsland(request, env, env.ISLAND, now, draw) : unbound("no-island-server");
  }
  const parts = url.pathname.split("/").slice(3);
  const code = parseIslandCode(parts[0]);
  const sub = parts.slice(1).join("/");
  if (!code || (sub !== "" && sub !== "log" && sub !== "raids" && sub !== "layout")) return fail(404, "not-found");
  const method = request.method;
  const allow = sub === "" ? "GET, PUT" : sub === "log" ? "GET" : sub === "layout" ? "PUT" : "POST";
  if (!allow.split(", ").includes(method)) return notAllowed(allow);
  const ns = env.ISLAND;
  if (!ns) return unbound("no-island-server");
  if (sub === "" && method === "GET") return ask(ns, code, { t: "view" }, now);
  if (sub === "log") {
    // The owner's secret id goes in a header, never in the URL, where logs and histories keep it.
    const player = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
    if (!UUID.test(player)) return fail(401, "unauthorized");
    const after = Number(url.searchParams.get("after") ?? 0);
    if (!int(after, 0, Number.MAX_SAFE_INTEGER)) return fail(400, "bad-request");
    return ask(ns, code, { t: "log", player, after }, now);
  }
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const raw = body.raw;
  if (!isObj(raw)) return fail(400, "bad-request");
  if (sub === "") {
    const player = parsePlayer(raw.player);
    const holds = parseHolds(raw.holds);
    const retaken = parseRetaken(raw.retaken);
    const parcels = parseParcels(raw.parcels);
    const takenParcels = parseTakenParcels(raw.takenParcels);
    const layouts = parseLayoutsBody(raw.layouts, undefined);
    if (!player || !holds || !retaken || !parcels || !takenParcels || layouts === null || !int(raw.factory, 0, FACTORY_TOP) || !int(raw.day, 0, DAY_MAX)) return fail(400, "bad-request");
    const r = await ask(ns, code, { t: "report", player, holds, retaken, factory: raw.factory, day: raw.day, parcels, takenParcels, ...(layouts ? { layouts } : {}) }, now);
    if (r.status === 200) await ownCode(env, code, player.id, now);
    return r;
  }
  // The owner laid out their holdings' defence at the camp (docs/ringfall/defence-layout.md): only the layouts move.
  if (sub === "layout") {
    const player = parsePlayer(raw.player);
    const layouts = parseLayoutsBody(raw.layouts, {});
    if (!player || !layouts) return fail(400, "bad-request");
    return ask(ns, code, { t: "layout", player, layouts }, now);
  }
  // A sortie's end: the sender proves their own island with their id.
  const from = parsePlayer(raw.from);
  const fromCode = isObj(raw.from) ? parseIslandCode(raw.from.code) : null;
  if (!from || !fromCode) return fail(400, "bad-request");
  if (fromCode === code) return fail(403, "own-island");
  const who = await ask(ns, fromCode, { t: "whois", player: from.id }, now);
  if (who.status === 404) return fail(403, "no-own-island");
  if (who.status !== 200) return who.status === 403 ? fail(403, "not-owner") : who;
  // The name others see is the one the sender's island keeps, not one the request names.
  const { name } = (await who.json()) as { name: string };
  // A sortie's end on one of this island's holdings (glossary.md 攻め): the attacker reports whether it took the core.
  if (sub === "raids") {
    if (typeof raw.target !== "string" || typeof raw.captured !== "boolean") return fail(400, "bad-request");
    const stars = typeof raw.stars === "number" && Number.isInteger(raw.stars) && raw.stars >= 0 && raw.stars <= 3 ? raw.stars : undefined;
    const won = typeof raw.won === "number" && Number.isInteger(raw.won) && raw.won > 0 ? raw.won : undefined;
    // The sortie's record, only of the holding attacked; one that does not read is left out, the report kept.
    const record = parseReplay(raw.replay, NODE_IDS);
    const replay = record && record.node === raw.target ? record : undefined;
    return ask(ns, code, { t: "raid", from: { code: fromCode, name }, target: raw.target, captured: raw.captured, ...(stars !== undefined ? { stars } : {}), ...(won !== undefined ? { won } : {}), ...(replay ? { replay } : {}) }, now);
  }
  return fail(404, "not-found");
}

/** The answer to a request under /api/, or null for any other path. */
export async function handleApi(request: Request, env: ApiEnv, now = Date.now(), draw: () => string = () => newIslandCode()): Promise<Response | null> {
  const url = new URL(request.url);
  const { pathname } = url;
  if (pathname === "/api/health") return json(200, { ok: true });
  if (pathname !== "/api" && !pathname.startsWith("/api/")) return null;
  // The database brought up to the migrations before anything reads or writes it: a merge that
  // adds one applies it on the deploy's first request. A failure leaves the tables as they were,
  // and the routes below answer as they do without them.
  if (env.DB && env.MIGRATIONS)
    try {
      await ensureSchema(env.DB, env.MIGRATIONS);
    } catch {
      // Tried again on the next request.
    }
  if (pathname.startsWith("/api/keep/")) return handleKeep(request, env, now);
  if (pathname === "/api/islands" || pathname.startsWith("/api/islands/")) return handleIslands(request, env, now, url, draw);
  if (pathname === "/api/neighbours") {
    if (request.method !== "GET") return notAllowed("GET");
    const player = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
    if (!UUID.test(player)) return fail(401, "unauthorized");
    return neighbours(env, player, now);
  }
  if (pathname === "/api/league") {
    if (request.method !== "GET") return notAllowed("GET");
    const bearer = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
    if (bearer !== null && !UUID.test(bearer)) return fail(401, "unauthorized");
    return board(env, url, bearer, now);
  }
  if (pathname === "/api/standing") {
    if (request.method !== "POST") return notAllowed("POST");
    return standing(env, request, now);
  }
  if (pathname !== "/api/island") return fail(404, "not-found");
  if (request.method !== "POST") return notAllowed("POST");
  if (!env.DB) return unbound("no-database");
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const post = parseIslandPost(body.raw);
  if (!post) return fail(400, "bad-request");
  try {
    await record(env.DB, post, now);
  } catch {
    return fail(503, "db-error");
  }
  return json(200, { ok: true });
}
