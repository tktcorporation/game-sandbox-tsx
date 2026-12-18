import assert from "node:assert/strict";
import { districts } from "../districts.js";
import { problem, total } from "../base.js";
import { lineClear } from "../combat.js";
import { presets, raid } from "../raid.js";
import { tick } from "../sim.js";
import { paths } from "./map.mjs";

// Isolate layout effects. Same known paths, 20 Hz all-around target selection,
// 250 ms reaction and deterministic aim error. No deliberate heals, counters, links,
// dodge or tactical retreat. This measures pressure, not human win rates.
function run(specs, entry, relay) {
  const g = raid(specs, entry);
  const p = g.p;
  const path = paths[entry];
  let point = 0,
    target,
    delay = 0;
  for (let step = 0; !g.end; step++) {
    assert(step < 19000, "simulation time limit");
    const keys = {};
    if (step % 6 === 0) {
      const from = { x: p.x, y: p.y + p.eye, z: p.z };
      let next = null,
        limit = 19;
      for (const e of g.enemies) {
        if (e.hp <= 0 || e.state === "disabled") continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d < limit && lineClear(from, { x: e.x, y: e.y + e.h * 0.62, z: e.z }, g.boxes)) {
          next = e;
          limit = d;
        }
      }
      if (next !== target) delay = g.t + 0.25;
      target = next;
    }
    if (target) {
      const dx = p.x - target.x,
        dz = p.z - target.z;
      p.yaw = Math.atan2(dx, dz) + 0.033 * Math.sin(17 * g.t);
      p.pitch =
        Math.atan2(target.y + target.h * 0.62 - p.y - p.eye, Math.hypot(dx, dz)) + 0.021 * Math.cos(9 * g.t);
      keys.Aim = true;
      keys.Fire = g.t >= delay;
    } else if (point < path.length) {
      const [x, z] = path[point];
      if (Math.hypot(p.x - x, p.z - z) < 0.7) {
        if (!relay || z !== 0 || (entry === 1 ? g.a : g.b)) point++;
      } else {
        p.yaw = Math.atan2(p.x - x, p.z - z);
        p.pitch = 0;
        keys.KeyW = keys.ShiftLeft = true;
      }
    }
    tick(g, keys);
  }
  return { win: g.end === "win", damage: Math.round(p.taken), time: Math.round(g.t) };
}

assert.equal(districts.length, 12);
for (const field of ["name", "key", "specs"]) {
  assert.equal(new Set(districts.map((d) => JSON.stringify(d[field]))).size, districts.length);
}
presets.forEach((p, i) => assert.deepEqual(districts[3 * i].specs, p));

const routes = [
  [0, false],
  [1, false],
  [2, false],
  [1, true],
  [2, true],
];
const tiers = Array.from({ length: 4 }, () => []);
console.log("District · cost · centre / west / east / west+A / east+B (result:damage:seconds)");
for (const [i, d] of districts.entries()) {
  assert.equal(d.tier, Math.floor(i / 3));
  assert.equal(d.key, "ai-" + i);
  assert(d.hint.length > 0 && d.hint.length < 19);
  assert.equal(problem(d.specs), "", d.name);
  for (const entry of [0, 1, 2]) {
    const g = raid(d.specs, entry);
    for (let frame = 0; frame < 240; frame++) tick(g, {});
    assert.equal(g.p.taken, 0, d.name);
  }
  const trials = routes.map(([entry, relay]) => run(d.specs, entry, relay));
  assert(
    trials.some((r) => r.win),
    d.name + " has no winning policy",
  );
  tiers[d.tier].push(...trials);
  console.log(
    d.name,
    total(d.specs),
    trials.map((r) => (r.win ? "W" : "L") + ":" + r.damage + ":" + r.time).join(" / "),
  );
}

const pressure = tiers.map((trials, tier) => {
  const damage = trials.reduce((sum, r) => sum + r.damage, 0) / trials.length;
  console.log(
    "Tier",
    tier,
    "wins",
    trials.filter((r) => r.win).length,
    "/",
    trials.length,
    "mean damage",
    damage.toFixed(1),
  );
  return damage;
});
for (let i = 1; i < pressure.length; i++) assert(pressure[i] > pressure[i - 1], "Recheck tier pressure");

// The same route should not solve every top-tier defense.
for (let i = 0; i < routes.length; i++) {
  const wins = tiers[3].filter((r, n) => n % routes.length === i && r.win);
  assert(wins.length < 3, "Dominant route in the final league " + routes[i]);
}
