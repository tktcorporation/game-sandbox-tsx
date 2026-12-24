// The run of mixed fights: whether the robots cover for each other, whether the robot to take
// first changes from fight to fight, and whether the mender and the wall do their work.
// The hand below plays an order it is given. It compares orders, not players.
import assert from "node:assert/strict";
import { gauntlet, waves } from "../bout.js";
import { lineClear } from "../combat.js";
import { restore, shapes, wound } from "../parts.js";
import { tick } from "../sim.js";

const focus = { Sentinel: "head", Bastion: "legs", Hound: "legs", Wisp: "body" };
// Play one fight, or the whole run when `only` is null, taking robots in the given order.
export function play({ order, parts = focus, only = null, plain = false, seed = 0, types = null, tough = true, sloppy = true }) {
  const g = gauntlet(plain),
    { p } = g;
  Object.assign(p, { assist: 2, aspect: 16 / 9, fov: 104 });
  if (only != null) {
    // Stand the fight alone, with the hull made endless so its cost can be read.
    g.enemies.length = 0;
    g.wave = only - 1;
    g.log = Array(only).fill({ time: 0, taken: 0 });
    g.after = 100;
  }
  let target,
    since = 0,
    attacks = 0,
    mends = 0,
    switched = 0;
  const run = only == null ? 200 : 60;
  for (let n = 0; !g.end && g.t < run; n++) {
    if (only != null && g.log.length > only && types && !g.cut) {
      g.cut = true;
      const keep = g.enemies.filter((e) => types.includes(e.type));
      g.enemies.splice(0, g.enemies.length, ...keep);
    }
    if (only != null && tough) p.hp = 1e5;
    const alive = g.enemies.filter((e) => e.hp > 0);
    if (only != null && g.log.length > only && !alive.length) break;
    const far = (e) => Math.hypot(e.x - p.x, e.z - p.z);
    const eye = { x: p.x, y: p.y + p.eye, z: p.z };
    const sees = (e) => lineClear(eye, { x: e.x, y: e.y + e.h * 0.6, z: e.z }, g.boxes);
    if (n % 12 === 0) {
      const rank = (e) => (order ? order.indexOf(e.type) * 100 : 0) + (sees(e) ? 0 : 30) + far(e) - (e === target ? 3 : 0);
      const best = [...alive].sort((a, b) => rank(a) - rank(b))[0];
      if (best !== target) {
        target = best;
        since = g.t;
        switched++;
      }
    }
    if (!target) {
      tick(g, { KeyR: p.ammo < 30 }, (k) => k === "restore" && mends++);
      continue;
    }
    const see = sees(target);
    if (n % 12 === 0) {
      const volumes = target.parts ? shapes(target) : [{ ...target, part: "body", y: target.y + target.h * 0.4, h: target.h * 0.4 }];
      const want = target.lost?.includes(parts[target.type]) ? "body" : parts[target.type];
      const v = volumes.find((v) => v.part === want) || volumes.find((v) => v.part === "body");
      p.yaw = Math.atan2(p.x - v.x, p.z - v.z) + (sloppy ? 0.04 : 0.02) * Math.sin(5.3 * g.t + seed);
      p.pitch = Math.atan2(v.y + v.h / 2 - eye.y, Math.hypot(v.x - p.x, v.z - p.z)) + (sloppy ? 0.02 : 0.012) * Math.cos(3.7 * g.t + seed);
    }
    const left = Math.floor((g.t + seed) / 0.7) % 2 === 0;
    const near = Math.min(...alive.map(far));
    // An ordinary hand: slow to turn to the next robot, and it does not hold the trigger all the time.
    const settled = see && g.t > since + (sloppy ? 0.45 : 0.3);
    const pull = !sloppy || (g.t + seed * 0.3) % 1 < 0.65;
    tick(
      g,
      {
        Aim: settled,
        Fire: settled && pull,
        KeyW: !see || far(target) > 20,
        KeyS: see && near < 5,
        KeyA: see && left,
        KeyD: see && !left,
        KeyE: only == null && p.hp < 55 && near > 9,
      },
      (kind) => {
        if (kind === "attack") attacks++;
        if (kind === "restore") mends++;
      },
    );
  }
  const now = only == null ? null : g.log[only];
  return { time: now ? now.time : g.t, taken: now ? now.taken : p.taken || 0, attacks, mends, wave: g.wave, won: only == null ? g.end === "win" : !g.enemies.some((e) => e.hp > 0), hp: p.hp, g };
}
const seeds = [0, 1, 2, 3, 4, 5];
const mean = (rows, k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
export const orders = {
  近い順: null,
  歩哨から: ["Sentinel", "Hound", "Wisp", "Bastion"],
  猟犬から: ["Hound", "Sentinel", "Wisp", "Bastion"],
  重装から: ["Bastion", "Sentinel", "Hound", "Wisp"],
  修理機から: ["Wisp", "Sentinel", "Hound", "Bastion"],
};
if (import.meta.url === `file://${process.argv[1]}`) {
  const costs = [];
  for (const [i, types] of waves.entries()) {
    const table = {};
    for (const [name, order] of Object.entries(orders)) {
      const rows = seeds.map((seed) => play({ order, only: i, seed }));
      table[name] = { 秒: +mean(rows, "time").toFixed(1), 攻撃: +mean(rows, "attacks").toFixed(1), 被害: Math.round(mean(rows, "taken")), 修理: +mean(rows, "mends").toFixed(1), 倒した: rows.filter((r) => r.won).length };
    }
    const old = seeds.map((seed) => play({ order: null, only: i, seed, plain: true }));
    table["今までの敵"] = { 秒: +mean(old, "time").toFixed(1), 攻撃: +mean(old, "attacks").toFixed(1), 被害: Math.round(mean(old, "taken")), 修理: 0, 倒した: old.filter((r) => r.won).length };
    console.log(`${i + 1}戦目 ${types.join("+")}`);
    console.table(table);
    costs.push(table);
  }
  // The robot to take first is another one each time, and no fixed order serves the whole run.
  const [one, two, three, four] = costs;
  assert(one["猟犬から"].被害 < 0.8 * one["歩哨から"].被害, "the runner first beside a shooter");
  assert(two["重装から"].被害 < 0.9 * two["歩哨から"].被害, "the wall first when it covers the shooter");
  assert(three["修理機から"].被害 < 0.9 * three["歩哨から"].被害, "the mender first beside two shooters");
  assert(four["猟犬から"].被害 < 0.8 * four["歩哨から"].被害 && four["修理機から"].秒 < four["重装から"].秒);
  const wins = {};
  for (const plain of [true, false])
    for (const [name, order] of Object.entries(orders)) {
      const rows = seeds.map((seed) => play({ order, seed, plain }));
      wins[(plain ? "今まで " : "新 ") + name] = rows.filter((r) => r.won).length;
      console.log(plain ? "今まで" : "新", name, "通し", rows.map((r) => (r.won ? "勝" + r.time.toFixed(0) : "負" + (r.wave + 1))).join(" "));
    }
  assert(wins["新 近い順"] >= 4, "a hand that adapts can finish the run");
  assert(wins["新 歩哨から"] <= 2 && wins["今まで 歩哨から"] === 6, "one fixed order no longer does");

  // The wall's slab takes a shot meant for the robot behind it, and stops when it breaks.
  const g = gauntlet();
  while (g.wave < 1) {
    for (const e of g.enemies) e.hp = 0;
    tick(g, {});
  }
  const [wall, shooter] = g.enemies.slice(-2);
  assert.deepEqual([wall.type, shooter.type], ["Bastion", "Sentinel"]);
  assert.deepEqual(wound(wall, "guard", 60, false), { damage: 0, plated: true, severed: null });
  assert.equal(wound(wall, "guard", 140, false).severed, "guard");
  assert(!shapes(wall).some((v) => v.part === "guard") && wall.volley);

  // The mender puts a limb back unless it is hit, and the robot fights as before.
  const h = gauntlet();
  while (h.wave < 2) {
    for (const e of h.enemies) e.hp = 0;
    tick(h, {});
  }
  h.p.hp = 1e6;
  const [a, , mender] = h.enemies.slice(-3);
  const cut = () => {
    a.shield = 0;
    a.hp = a.full;
    assert.equal(wound(a, "gun", 90, false).severed, "gun");
    assert(a.charge);
  };
  for (let i = 0; i < 180; i++) tick(h, {});
  cut();
  for (let i = 0; i < 240; i++) {
    mender.flash = 0.1;
    tick(h, {});
  }
  assert(a.charge && !mender.mending, "a mender under fire gets nothing done");
  for (let i = 0; i < 840 && a.charge; i++) tick(h, {});
  assert(!a.charge && !a.lost.length && a.damage < 20, "left alone it puts the gun back");
  cut();
  restore(a);
  assert.equal(a.speed, a.base.speed);

  // The hit that ends a run counts in its fight.
  const last = gauntlet();
  Object.assign(last.p, { hp: 1, shield: 0 });
  for (let i = 0; i < 6000 && !last.end; i++) tick(last, {});
  assert(last.end && last.end !== "win");
  last.tally();
  assert.equal(last.log[0].taken, Math.round(last.p.taken));
  console.log("waves: the robots cover for each other");
}
