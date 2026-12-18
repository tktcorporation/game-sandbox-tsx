import type { Db } from "./api";
import { districts } from "../dusk/districts.js";

type Base = { guest: string; version: number; specs: string };
const day = 86400000;
// CPU snapshots use a reserved namespace. They can never become public authors.
export async function pool(db: Db, id: string, now: number) {
  // Rank authors before loading layouts. A recent publishing burst must not
  // bury old defenses. Keep a stretch and a recovery pick for match.js,
  // reshuffling ties on refresh without changing any opponent's rating.
  const result = await db
    .prepare(
      `WITH latest AS (
        SELECT guest, MAX(version) AS version FROM dusk_bases WHERE guest != ? AND guest NOT LIKE 'cpu:%' GROUP BY guest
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
      SELECT p.guest, p.version, b.specs, p.practice, p.rating, p.gap
      FROM pool p JOIN dusk_bases b ON b.guest=p.guest AND b.version=p.version
      ORDER BY p.practice, ABS(p.gap), p.pos`,
    )
    .bind(id, id, now - 86400000, id)
    .all<Base & { practice: number; rating: number; gap: number }>();
  return result.results;
}

type Pool = Awaited<ReturnType<typeof pool>>;
export async function reserves(db: Db, id: string, now: number, rows: Pool) {
  const needed = 3 - rows.filter((r) => !r.practice && r.gap >= -200 && r.gap <= 250).length;
  if (needed <= 0) return [];
  // Rank system defenses from the same ledger as other defenses. Only the
  // server can publish these IDs, and no player receives their defense income.
  const scores = (
    await db
      .prepare(
        `SELECT defender, 1000-SUM(delta) AS rating FROM dusk_raids
     WHERE defender >= 'cpu:' AND defender < 'cpu;' GROUP BY defender`,
      )
      .all<{ defender: string; rating: number }>()
  ).results;
  const ratings = new Map(scores.map((r) => [r.defender, r.rating]));
  const history = (
    await db
      .prepare(
        `SELECT defender, MAX(received) AS last, SUM(trophy) AS trophies FROM dusk_raids
     WHERE attacker=? AND state='done' GROUP BY defender`,
      )
      .bind(id)
      .all<{ defender: string; last: number; trophies: number }>()
  ).results;
  const recent = new Set(history.filter((r) => r.last > now - day).map((r) => r.defender));
  const cleared = new Set(history.filter((r) => r.trophies > 0).map((r) => r.defender));
  const score = history.reduce((sum, r) => sum + r.trophies, 0);
  const tier = [20, 50, 90].filter((t) => score >= t).length;
  // Prefer a new district near the attacker's progress, then widen after cooldowns.
  const choices = districts
    .map((d, i) => ({
      id: "cpu:" + d.key,
      version: 1,
      specs: d.specs,
      name: d.name.split("　").at(-1),
      cpu: true,
      rating: ratings.get("cpu:" + d.key) ?? 1000,
      practice: recent.has("cpu:" + d.key),
      tier: d.tier,
      tie: parseInt(id.slice(i * 4, i * 4 + 4), 16),
    }))
    .sort(
      (a, b) =>
        Math.abs(a.tier - tier) - Math.abs(b.tier - tier) ||
        Number(cleared.has(a.id)) - Number(cleared.has(b.id)) ||
        a.tie - b.tie,
    );
  const available = choices.filter((d) => !d.practice);
  // With the entire pool on cooldown, allow explicitly unranked practice.
  return (needed === 3 && !available.length ? choices : available)
    .slice(0, needed)
    .map(({ tie, ...base }) => base);
}
