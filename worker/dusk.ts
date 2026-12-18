import { raids, training } from "./raids";
import type { Db } from "./api";
import { ensureSchema, type Migration } from "./schema";

const prices = { Sentinel: 2, Bastion: 5, Wisp: 2, Hound: 3, Anchor: 4 };
type Kind = keyof typeof prices;
type Spec = { type: Kind; x: number; z: number; level: number; yaw: number; patrol: number };
type Base = { guest: string; version: number; specs: string };
type Row = Record<string, unknown>;

function object(x: unknown): x is Row {
  return !!x && typeof x === "object" && !Array.isArray(x);
}
function between(n: unknown, lo: number, hi: number): n is number {
  return typeof n === "number" && n >= lo && n <= hi;
}
function integer(n: unknown, lo: number, hi: number): n is number {
  return between(n, lo, hi) && Number.isInteger(n);
}
function uuid(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(v);
}
function specs(list: unknown) {
  if (!Array.isArray(list) || !list.length || list.length > 10) return;
  let cost = 0,
    near = 0;
  const clean: Spec[] = [];
  for (const item of list) {
    if (!object(item)) return;
    const { type, x, z, level, yaw, patrol } = item;
    if (
      typeof type !== "string" ||
      !Object.hasOwn(prices, type) ||
      !between(x, -38, 38) ||
      !between(z, -38, 21) ||
      !integer(level, 1, 3) ||
      !between(yaw, -10000, 10000) ||
      !between(patrol, 0, 6)
    )
      return;
    if (clean.some((s) => Math.hypot(s.x - x, s.z - z) < 2)) return;
    if (clean.filter((s) => s.type === type).length >= (type === "Anchor" ? 2 : 3)) return;
    cost += prices[type as Kind];
    if (Math.hypot(x, z + 30) <= 8) near += prices[type as Kind];
    if (cost > 20 || near > 8) return;
    clean.push({ type: type as Kind, x, z, level, yaw, patrol });
  }
  return clean;
}

// Only return allowlisted timeline labels and snapshots retrieved from storage.
function validateReport(r: Row, base: Spec[]) {
  const { id, entry, win, time, kills, accuracy, reward, path, events, units, a, b, core } = r;
  if (
    !uuid(id) ||
    !integer(entry, 0, 2) ||
    ![win, a, b].every((v) => typeof v === "boolean") ||
    !between(time, 0, 151) ||
    !integer(kills, 0, base.length) ||
    !between(accuracy, 0, 100) ||
    !between(reward, 0, 10000) ||
    !between(core, 0, 1)
  )
    return;
  if (
    !Array.isArray(path) ||
    path.length > 305 ||
    !path.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => between(v, -40, 40)))
  )
    return;
  if (
    !Array.isArray(events) ||
    events.length > 32 ||
    !events.every(
      (e) =>
        Array.isArray(e) &&
        between(e[0], 0, 151) &&
        ((e.length === 2 &&
          [
            "初回迎撃",
            "リンク点火",
            "連続リンク",
            "コア到達",
            "コア波動 被弾",
            "波動回避",
            "波動回避 加速",
            "A 制圧",
            "B 制圧",
            "CORE 制圧",
          ].includes(e[1])) ||
          (e.length === 3 &&
            integer(e[2], 0, base.length - 1) &&
            (e[1] === "接触" || [" 撃破", " 被弾"].some((suffix) => e[1] === base[e[2]].type + suffix)))),
    )
  )
    return;
  if (
    !Array.isArray(units) ||
    units.length !== base.length ||
    !units.every(
      (u, i) =>
        object(u) && u.type === base[i].type && between(u.dealt, 0, 10000) && typeof u.dead === "boolean",
    )
  )
    return;
  return {
    id,
    entry,
    win,
    time,
    kills,
    accuracy,
    reward,
    path,
    events,
    a,
    b,
    core,
    specs: base,
    units: units.map(({ type, dealt, dead }) => ({ type, dealt, dead })),
  };
}

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}
const invalid = () => json({ error: "invalid" }, 400);
async function read(request: Request, limit = 32768) {
  if (!request.body || !request.headers.get("Content-Type")?.startsWith("application/json")) return;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0,
    body = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      return;
    }
    body += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    return;
  }
}

export async function handleDusk(request: Request, db: Db | undefined, migrations: readonly Migration[]) {
  const action = new URL(request.url).pathname.slice("/api/dusk/".length);
  if (!db) return json({ error: "offline" }, 503);
  const guest = request.headers.get("X-Dusk-Guest");
  if (!uuid(guest)) return invalid();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("dusk/" + guest));
  const id = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
  try {
    await ensureSchema(db, migrations);
    if (request.method === "GET" && ["account", "active"].includes(action))
      return await raids(action, db, id, {});
    if (request.method === "GET" && action === "opponents") {
      // Rank authors before loading layouts. A recent publishing burst must not
      // bury old defenses. Keep a stretch and a recovery pick for match.js,
      // reshuffling ties on refresh without changing any opponent's rating.
      const result = await db
        .prepare(
          `WITH latest AS (
            SELECT guest, MAX(version) AS version FROM dusk_bases WHERE guest != ? GROUP BY guest
          ), scores AS MATERIALIZED (
            SELECT b.guest, b.version,
              EXISTS(SELECT 1 FROM dusk_raids WHERE attacker=? AND defender=b.guest AND received>?) AS practice,
              1000-COALESCE((SELECT SUM(delta) FROM dusk_raids WHERE defender=b.guest),0) AS rating,
              1000+COALESCE((SELECT SUM(delta) FROM dusk_raids WHERE attacker=?),0) AS attack
            FROM latest b
            WHERE NOT EXISTS (SELECT 1 FROM dusk_hidden WHERE guest=b.guest AND through_version>=b.version)
          ), bands AS (
            SELECT *, rating-attack AS gap, CASE
              WHEN practice THEN 'practice'
              WHEN rating-attack BETWEEN 101 AND 250 THEN 'stretch'
              WHEN rating-attack BETWEEN -150 AND -50 THEN 'recovery'
              WHEN rating-attack BETWEEN -200 AND 100 THEN 'peer'
              ELSE 'outside' END AS band
            FROM scores
          ), ranked AS (
            SELECT *, ROW_NUMBER() OVER (PARTITION BY band ORDER BY ABS(gap), random()) AS pos FROM bands
          ), pool AS (
            SELECT * FROM ranked
            ORDER BY CASE
              WHEN band='outside' THEN 3
              WHEN band='practice' THEN 2
              WHEN pos=1 THEN 0 ELSE 1 END, ABS(gap), pos
            LIMIT 12
          )
          SELECT p.guest, p.version, b.specs, p.practice, p.rating
          FROM pool p JOIN dusk_bases b ON b.guest=p.guest AND b.version=p.version
          ORDER BY p.practice, ABS(p.gap), p.pos`,
        )
        .bind(id, id, Date.now() - 86400000, id)
        .all<Base & { practice: number; rating: number }>();
      return json(
        result.results.map((row) => ({
          id: row.guest,
          practice: !!row.practice,
          rating: row.rating,
          version: row.version,
          specs: JSON.parse(row.specs),
        })),
      );
    }
    if (request.method === "GET" && action === "inbox") {
      const result = await db
        .prepare(
          `SELECT record,version,received,1 AS verified FROM dusk_raids WHERE defender=? AND state='done'
        UNION ALL SELECT record,version,received,0 AS verified FROM dusk_reports WHERE defender = ?
        ORDER BY received DESC LIMIT 20`,
        )
        .bind(id, id)
        .all<{ record: string; version: number; received: number; verified: number }>();
      return json(
        result.results.map((r) => ({
          ...JSON.parse(r.record),
          version: r.version,
          received: r.received,
          verified: !!r.verified,
        })),
      );
    }
    if (request.method !== "POST") return invalid();
    const body = await read(request, action === "verify" ? 2097152 : 32768);
    if (object(body) && ["begin", "deploy", "verify", "cancel", "train"].includes(action))
      return await raids(action, db, id, body);
    if (!object(body) || !integer(body.version, 1, Number.MAX_SAFE_INTEGER)) return invalid();
    const version = body.version;
    if (action === "hide") {
      await db
        .prepare(
          "INSERT INTO dusk_hidden(guest,through_version) SELECT guest,version FROM dusk_bases WHERE guest=? AND version=? ON CONFLICT(guest) DO UPDATE SET through_version=MAX(through_version,excluded.through_version)",
        )
        .bind(id, version)
        .run();
      return json({ version });
    }
    if (action === "publish") {
      const list = specs(body.specs);
      if (!list) return invalid();
      // A public revision uses the levels purchased with online credits.
      // Offline progress stays available for local tests.
      const levels = await training(db, id);
      for (const e of list) e.level = 1 + (levels[e.type] || 0);
      const serialized = JSON.stringify(list);
      await db
        .prepare("INSERT OR IGNORE INTO dusk_bases(guest,version,specs,published) VALUES(?,?,?,?)")
        .bind(id, version, serialized, Date.now())
        .run();
      const rows = await db
        .prepare("SELECT version,specs FROM dusk_bases WHERE guest=? ORDER BY version DESC LIMIT 1")
        .bind(id)
        .all<Base>();
      const head = rows.results[0];
      return head.version === version && head.specs === serialized
        ? json({ id, version })
        : json({ error: "stale" }, 409);
    }
    if (
      action === "report" &&
      typeof body.id === "string" &&
      /^[0-9a-f]{64}$/.test(body.id) &&
      body.id !== id &&
      object(body.record)
    ) {
      const rows = await db
        .prepare("SELECT specs FROM dusk_bases WHERE guest=? AND version=?")
        .bind(body.id, version)
        .all<Base>();
      if (!rows.results.length) return json({ error: "unknown-version" }, 404);
      const record = validateReport(body.record, JSON.parse(rows.results[0].specs));
      if (!record) return invalid();
      await db
        .prepare(
          `INSERT OR IGNORE INTO dusk_reports(attacker,raid,defender,version,record,received)
          VALUES(?,?,?,?,?,?)`,
        )
        .bind(id, record.id, body.id, version, JSON.stringify(record), Date.now())
        .run();
      return json({ id: record.id });
    }
    return invalid();
  } catch {
    return json({ error: "storage-unavailable" }, 503);
  }
}
