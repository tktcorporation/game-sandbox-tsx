// The practice robot that comes apart: what each loss changes, and how long a bout lasts
// against the raids' Sentinel in the same plaza. The hand below knows where to look and
// strafes on a beat; it compares the two robots, not players.
import assert from "node:assert/strict";
import { bout } from "../bout.js";
import { lineClear } from "../combat.js";
import { plan, shapes, wound } from "../parts.js";
import { tick } from "../sim.js";

function play({ plain, first = "body", strafe = true, seed = 0, hands = true, open = false }) {
  const g = bout(plain),
    { p } = g,
    e = g.enemies[0];
  Object.assign(p, { assist: 2, aspect: 16 / 9, fov: 104 });
  // Open ground, 12 m apart, takes the cover and the walk out of the comparison.
  if (open) {
    g.boxes = [];
    Object.assign(p, { x: e.x, z: e.z + 12, yaw: 0 });
  }
  let attacks = 0,
    seen;
  for (let n = 0; !g.end && e.hp > 0 && g.t < 40; n++) {
    const eye = { x: p.x, y: p.y + p.eye, z: p.z };
    const see = lineClear(eye, { x: e.x, y: e.y + 1.2, z: e.z }, g.boxes);
    if (see) seen ??= g.t;
    if (n % 12 === 0 && (hands || !n)) {
      const volumes = plain ? [{ ...e, part: "body", y: e.y + 0.8, h: 0.7 }] : shapes(e);
      const want = e.lost?.length ? "body" : first;
      const v = volumes.find((v) => v.part === want);
      p.yaw = Math.atan2(p.x - v.x, p.z - v.z) + 0.02 * Math.sin(17 * g.t + seed);
      p.pitch =
        Math.atan2(v.y + v.h / 2 - eye.y, Math.hypot(v.x - p.x, v.z - p.z)) + 0.012 * Math.cos(9 * g.t + seed);
    }
    const left = Math.floor((g.t + seed) / 0.7) % 2 === 0;
    tick(
      g,
      { Aim: see, Fire: see && g.t > seen + 0.3, KeyW: !see, KeyA: strafe && see && left, KeyD: strafe && see && !left },
      (kind) => kind === "attack" && attacks++,
    );
  }
  return { time: e.hp > 0 ? NaN : g.t - seen, attacks, taken: p.taken, won: e.hp <= 0, lost: e.lost };
}
const mean = (rows, k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
const sample = (o) => [0, 1, 2, 3, 4, 5].map((seed) => play({ ...o, seed }));
for (const open of [true, false]) {
  const table = {};
  for (const [name, o] of [
    ["今までの歩哨", { plain: true }],
    ["胴だけ撃つ", { first: "body" }],
    ["腕から", { first: "gun" }],
    ["脚から", { first: "legs" }],
    ["頭から", { first: "head" }],
  ]) {
    const rows = sample({ ...o, open });
    table[name] = {
      秒: +mean(rows, "time").toFixed(1),
      敵の攻撃: +mean(rows, "attacks").toFixed(1),
      被害: Math.round(mean(rows, "taken")),
    };
    assert(rows.every((r) => r.won), name);
  }
  console.log(open ? "遮蔽なし・12m" : "広場");
  console.table(table);
  for (const k of ["腕から", "脚から", "頭から"]) {
    assert(table[k].秒 > 2 * table["今までの歩哨"].秒, k + " is over too soon");
    assert(table[k].秒 < table["胴だけ撃つ"].秒, k + " should beat the closed chest");
  }
}
// Holding aim and fire with still hands and feet beats the old robot and loses to this one.
assert(play({ plain: true, hands: false, strafe: false, open: true }).won);
assert(!play({ hands: false, strafe: false, open: true }).won);

// What each loss changes, with the player standing still and firing now and then.
function after(cuts, quiet = false) {
  const g = bout(),
    { p } = g,
    e = g.enemies[0];
  Object.assign(p, { hp: 1e6, z: -20, yaw: 3 });
  for (let i = 0; i < 60; i++) tick(g, {});
  e.shield = 0;
  for (const part of cuts) assert.equal(wound(e, part, plan[part].hp, false).severed, part);
  if (cuts.length) assert.equal(e.state, "interrupted");
  const kinds = [],
    from = { x: e.x, z: e.z };
  let walked = 0;
  for (let i = 0; i < 960; i++) {
    const { x, z } = e;
    tick(g, { Fire: !quiet && i % 60 < 6 }, (k, d) => k === "attack" && kinds.push(d.enemy.state));
    walked += Math.hypot(e.x - x, e.z - z);
  }
  return { e, kinds, walked, near: Math.hypot(e.x - p.x, e.z - p.z), from };
}
const whole = after([]);
const gun = after(["gun"]);
assert(gun.near > 1.6 && gun.near < 2.5 && gun.kinds.length && gun.kinds.every((k) => k === "lunge"), "without its gun it runs in");
assert(after(["legs"]).walked < 0.6 * whole.walked, "without its legs it crawls");
assert.equal(after(["head"], true).kinds.length, 0, "without its head it cannot find a silent player");
assert(after(["head"]).kinds.length, "but fires at what it hears");
// A closed chest halves a shot from the front, an open one or the back does not.
{
  const e = bout().enemies[0];
  e.shield = 0;
  assert.equal(wound(e, "body", 20, false).damage, 10);
  assert.equal(wound(e, "body", 20, true).damage, 20);
  wound(e, "gun", 90, false);
  assert.equal(wound(e, "body", 20, false).damage, 20);
}
console.log("bout: parts ok");
