import assert from "node:assert/strict";
import { districts } from "../districts.js";
import { problem, total } from "../base.js";
import { run } from "./route-pilot.mjs";
import { presets, raid } from "../raid.js";
import { tick } from "../sim.js";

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
    const g = raid(d.specs, entry, true);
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
