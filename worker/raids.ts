import { challenge, bounty } from "../dusk/challenge.js";
import { pool, reserves } from "./dusk-match";
import type { Db } from "./api";
import { replay } from "../dusk/replay.js";
type Row = Record<string, unknown>;
type Session = {
  raid: string;
  defender: string;
  version: number;
  entry: number;
  training: string;
  started: number;
  record: string | null;
  rules: number;
  state: string;
  gap: number;
  delta: number;
  trophy: number;
  reward: number;
  deployed: number | null;
};
const day = 86400000;
// Clash of Clans: before the first unit is deployed the attacker may leave for free; once the
// battle has begun, ending it is a surrender and a loss
// (https://clashofclans.fandom.com/wiki/Multiplayer_Battles, "Prior to Battle").
// Raids begun under rules 1 (before deployment was recorded) keep their old free cancel.
const RULES = 7;
const surrender = { v: 1, ticks: 0, frames: [] };
const response = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const invalid = (reason: string, code = 409) => response({ error: reason }, code);
const funds = `300+COALESCE((SELECT SUM(reward) FROM dusk_raids WHERE attacker=?),0)
 +COALESCE((SELECT SUM(defense) FROM dusk_raids WHERE defender=?),0)
 -COALESCE((SELECT SUM(price) FROM dusk_training WHERE owner=?),0)`;
export const training = async (db: Db, id: string) =>
  Object.fromEntries(
    (
      await db
        .prepare("SELECT skill,MAX(level) AS level FROM dusk_training WHERE owner=? GROUP BY skill")
        .bind(id)
        .all<{ skill: string; level: number }>()
    ).results.map((r) => [r.skill, r.level]),
  );
async function account(db: Db, id: string) {
  const summary = (
    await db
      .prepare(
        `SELECT ${funds} AS credits,
 1000+COALESCE((SELECT SUM(delta) FROM dusk_raids WHERE attacker=?),0) AS attack,
 1000-COALESCE((SELECT SUM(delta) FROM dusk_raids WHERE defender=?),0) AS defense,
 COALESCE((SELECT SUM(trophy) FROM dusk_raids WHERE attacker=?),0) AS trophies,
 (SELECT COUNT(*) FROM dusk_raids WHERE attacker=? AND state='done') AS battles,
 (SELECT COUNT(*) FROM dusk_raids WHERE defender=? AND state='done') AS defenses`,
      )
      .bind(id, id, id, id, id, id, id, id)
      .all()
  ).results[0];
  return response({ ...summary, training: await training(db, id) });
}
// One read gives the same snapshot for the top ten and a guest outside it.
// Rank ties by score alone. The public ID only breaks ties for display order.
async function standings(db: Db, id: string) {
  type Standing = {
    attacker: string | null;
    place: number;
    score: number;
    rank: number | null;
    total: number;
    trophies: number;
    above: number | null;
  };
  const { results } = await db
    .prepare(
      `WITH scores AS (
         SELECT attacker, SUM(trophy) AS score FROM dusk_raids
         WHERE state='done' AND trophy>0 GROUP BY attacker
       ), ranked AS (
         SELECT attacker, score, RANK() OVER (ORDER BY score DESC) AS place FROM scores
       ), mine AS (
         SELECT MAX(place) AS rank, COALESCE(MAX(score),0) AS trophies FROM ranked WHERE attacker=?
       ), leaders AS (
         SELECT * FROM ranked ORDER BY score DESC, attacker LIMIT 10
       )
       SELECT mine.*, (SELECT COUNT(*) FROM scores) AS total,
         (SELECT MIN(score) FROM scores WHERE score>mine.trophies) AS above, leaders.*
       FROM mine LEFT JOIN leaders ON 1 ORDER BY leaders.score DESC, leaders.attacker`,
    )
    .bind(id)
    .all<Standing>();
  const { rank, total, trophies, above } = results[0];
  const top = results.flatMap(({ attacker, place, score }) =>
    attacker ? [{ rank: place, id: attacker, trophies: score, me: attacker === id }] : [],
  );
  return response({ rank, total, trophies, above, top });
}

export async function raids(action: string, db: Db, id: string, b: Row) {
  const now = Date.now();
  if (action === "active") {
    const current = (
      await db
        .prepare("SELECT raid FROM dusk_raids WHERE attacker=? AND state='active' AND started>=?")
        .bind(id, now - day)
        .all()
    ).results[0];
    return response(current || null);
  }
  if (action === "account") return account(db, id);
  if (action === "standings") return standings(db, id);
  const key = b.raid;
  if (typeof key !== "string" || !/^([a-f0-9-]{36})$/.test(key)) return invalid("id", 400);
  if (action === "train") {
    const { skill, level } = b;
    const machine =
      typeof skill === "string" && ["Wisp", "Anchor", "Sentinel", "Bastion", "Hound"].includes(skill);
    if (
      typeof skill !== "string" ||
      (!machine && !["med", "dash", "shield"].includes(skill)) ||
      (level !== 1 && level !== 2)
    )
      return invalid("course", 400);
    const price = machine ? level * 100 : level === 1 ? 150 : 350;
    await db
      .prepare(
        `INSERT OR IGNORE INTO dusk_training(purchase,owner,skill,level,price)
 SELECT ?,?,?,?,? WHERE (${funds})>=? AND (SELECT COUNT(*) FROM dusk_training WHERE owner=? AND skill=?)=?`,
      )
      .bind(key, id, skill, level, price, id, id, id, price, id, skill, level - 1)
      .run();
    const bought = await db
      .prepare("SELECT purchase FROM dusk_training WHERE purchase=? AND owner=? AND skill=? AND level=?")
      .bind(key, id, skill, level)
      .all();
    return bought.results.length ? account(db, id) : invalid("balance-or-level");
  }
  const select = `SELECT r.*,d.deployed FROM dusk_raids r LEFT JOIN dusk_deploys d ON d.raid=r.raid`;
  const load = async () =>
    (
      await db
        .prepare(select + " WHERE r.attacker=? AND r.raid=?")
        .bind(id, key)
        .all<Session>()
    ).results[0];
  const receipt = async (r: Session) => {
    const { results } = await db.prepare("SELECT COALESCE(SUM(trophy),0) AS trophies FROM dusk_raids WHERE attacker=? AND state='done'").bind(id).all<{ trophies: number }>();
    return response({ trophies: results[0].trophies, record: JSON.parse(r.record!), delta: r.delta, trophy: r.trophy, reward: r.reward });
  };
  // Settles an open raid from its tape, once: a duplicate finds the record the first one wrote.
  async function settle(row: Session, tape: unknown, retreated: boolean) {
    const specs = JSON.parse(
      (
        await db
          .prepare("SELECT specs FROM dusk_bases WHERE guest=? AND version=?")
          .bind(row.defender, row.version)
          .all<{ specs: string }>()
      ).results[0].specs,
    );
    let g;
    try {
      g = replay(specs, row.entry, tape, JSON.parse(row.training), retreated, row.rules);
    } catch {
      return invalid("replay", 422);
    }
    if (!g.end) return invalid("incomplete", 422);
    const p = g.p,
      win = g.end === "win";
    const diff = row.gap;
    const cpu = row.defender.startsWith("cpu:");
    const delta = Math.round(24 * (Number(win) - 1 / (1 + 10 ** (diff / 400))));
    const bonus = win && row.rules >= 3 && challenge(specs, row.rules).met(g) ? bounty : 0;
    const reward = Math.round(
      bonus +
      (win ? 100 + Math.max(0, (g.limit ?? 150) - g.t) * 0.5 + (diff >= 101 ? 25 : 0) : 0) +
        20 * (Number(g.a) + Number(g.b)) +
        10 * Math.min(4, p.kills || 0) +
        25 * Number(!!g.reached),
    );
    const record = {
      id: row.raid,
      entry: row.entry,
      win,
      time: Math.round(g.t),
      ...(row.rules >= 4 ? { rules: row.rules, front: g.front, limit: g.limit } : {}),
      kills: p.kills || 0,
      accuracy: Math.round((100 * (p.hits || 0)) / (p.shots || 1)),
      reward,
      bonus,
      path: g.path,
      events: g.events,
      units: g.enemies.slice(0, specs.length).map((e) => ({
        type: e.type,
        dead: e.hp <= 0,
        dealt: e.dealt,
        spotted: !!e.spotted,
        shared: e.shared || 0,
        chased: Math.round(e.chased || 0),
        blocked: Math.round(e.blocked || 0),
      })),
      specs,
      a: g.a,
      b: g.b,
      core: g.core,
      cause: g.end,
    };
    await db
      .prepare(
        `UPDATE dusk_raids SET state='done',record=?,received=?,reward=?,delta=?,
 trophy=CASE WHEN NOT EXISTS(SELECT 1 FROM dusk_raids WHERE attacker=? AND defender=? AND state='done' AND trophy>0) THEN ? ELSE ? END,
 defense=CASE WHEN (SELECT COALESCE(SUM(defense),0) FROM dusk_raids WHERE defender=? AND received>=?)<90 THEN ? ELSE 0 END
 WHERE raid=? AND attacker=? AND state='active'`,
      )
      .bind(
        JSON.stringify(record),
        now,
        reward,
        delta,
        id,
        row.defender,
        win ? 10 : 0,
        win ? 3 : 0,
        row.defender,
        now - (now % day),
        win || cpu ? 0 : 30,
        row.raid,
        id,
      )
      .run();
    const settled = (
      await db
        .prepare(select + " WHERE r.attacker=? AND r.raid=?")
        .bind(id, row.raid)
        .all<Session>()
    ).results[0];
    return settled.record ? receipt(settled) : invalid("inactive");
  }
  if (action === "begin") {
    const { id: other, version, entry } = b;
    if (
      typeof other !== "string" ||
      other === id ||
      typeof version !== "number" ||
      ![0, 1, 2].includes(Number(entry)) ||
      typeof entry !== "number"
    )
      return invalid("pair", 400);
    const levels = JSON.stringify(
      Object.fromEntries(
        Object.entries(await training(db, id)).filter(([k]) => ["med", "dash", "shield"].includes(k)),
      ),
    );
    // A battle left open past a day is not let lapse once a unit was deployed: it is a surrender.
    const stale = (
      await db
        .prepare(
          select + " WHERE r.attacker=? AND r.state='active' AND r.started<? AND d.deployed IS NOT NULL",
        )
        .bind(id, now - day)
        .all<Session>()
    ).results;
    for (const old of stale) await settle(old, surrender, true);
    await db
      .prepare("UPDATE dusk_raids SET state='expired' WHERE attacker=? AND state='active' AND started<?")
      .bind(id, now - day)
      .run();
    // Only an actual shortage may create a system pairing. Recompute the
    // offer server-side and pin its immutable layout for replay and recovery.
    if (other.startsWith("cpu:") && !(await load())) {
      const fill = await reserves(db, id, now, await pool(db, id, now));
      const base = fill.find((r) => !r.practice && r.id === other && r.version === version);
      if (!base) return invalid("refresh");
      const layout = JSON.stringify(base.specs);
      await db
        .prepare("INSERT OR IGNORE INTO dusk_bases(guest,version,specs,published) VALUES(?,?,?,?)")
        .bind(other, version, layout, now)
        .run();
      const saved = (
        await db
          .prepare("SELECT specs FROM dusk_bases WHERE guest=? AND version=?")
          .bind(other, version)
          .all<{ specs: string }>()
      ).results[0];
      if (saved?.specs !== layout) return invalid("refresh");
    }
    // A superseded base remains available for the five-minute scouting window.
    await db
      .prepare(
        `INSERT OR IGNORE INTO dusk_raids(raid,attacker,defender,version,entry,training,started,rules,state,gap)
 SELECT ?,?,?,?,?,?,?,${RULES},'active',
 -COALESCE((SELECT SUM(delta) FROM dusk_raids WHERE defender=?),0)-COALESCE((SELECT SUM(delta) FROM dusk_raids WHERE attacker=?),0) FROM dusk_bases b WHERE guest=? AND version=?
 AND NOT EXISTS(SELECT 1 FROM dusk_hidden WHERE guest=b.guest AND through_version>=b.version)
 AND NOT EXISTS(SELECT 1 FROM dusk_bases WHERE guest=b.guest AND version>b.version AND published<?)
 AND NOT EXISTS(SELECT 1 FROM dusk_raids WHERE attacker=? AND defender=? AND received>?)`,
      )
      .bind(
        key,
        id,
        other,
        version,
        entry,
        levels,
        now,
        other,
        id,
        other,
        version,
        now - 300000,
        id,
        other,
        now - day,
      )
      .run();
    const row = await load();
    if (
      !row ||
      row.state !== "active" ||
      row.defender !== other ||
      row.version !== version ||
      row.entry !== entry
    )
      return invalid("refresh");
    return response({ raid: key, training: JSON.parse(row.training), started: row.started, rules: row.rules });
  }
  const row = await load();
  if (!row) return invalid("missing", 404);
  if (row.record) return receipt(row);
  if (row.state !== "active" || row.rules < 1 || row.rules > RULES) return invalid("expired");
  const deployed = row.rules >= 2 && row.deployed != null;
  if (row.started < now - day) return deployed ? settle(row, surrender, true) : invalid("expired");
  if (action === "deploy") {
    // Raids begun before deployments were recorded keep their old rules: nothing to record.
    if (row.rules < 2) return response({ deployed: now });
    await db
      .prepare(
        `INSERT OR IGNORE INTO dusk_deploys(raid,deployed) SELECT ?,? WHERE EXISTS(
 SELECT 1 FROM dusk_raids WHERE raid=? AND attacker=? AND state='active')`,
      )
      .bind(key, now, key, id)
      .run();
    const opened = await load();
    if (opened.record) return receipt(opened);
    return opened.deployed != null ? response({ deployed: opened.deployed }) : invalid("inactive");
  }
  if (action === "cancel") {
    if (deployed) return settle(row, surrender, true);
    await db
      .prepare(
        `UPDATE dusk_raids SET state='cancelled' WHERE attacker=? AND raid=? AND state='active'
 AND NOT EXISTS(SELECT 1 FROM dusk_deploys WHERE raid=?)`,
      )
      .bind(id, key, key)
      .run();
    const left = await load();
    if (left.record) return receipt(left);
    // A deployment that landed between the two reads makes this a surrender after all.
    if (left.state === "active") return settle(left, surrender, true);
    return response({ cancelled: true });
  }
  // Only a battle can be won: a report needs a deployment, which makes a later cancel a loss.
  if (row.rules >= 2 && !deployed) return invalid("deploy");
  return settle(row, b.tape, b.retreat === true);
}
