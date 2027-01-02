import assert from "node:assert/strict";
import { unit, think, callDelay } from "../ai.js";
import { raid } from "../raid.js";
import { init, tick } from "../sim.js";
import { districts, originals } from "../districts.js";
import { restoreCareer, prize } from "../league.js";

for (const [i, d] of originals.entries()) {
  const expected = { [d.key]: prize(d) };
  for (const layout of [d, districts[i]]) {
    assert.deepEqual(restoreCareer({ records: [{ ...layout, win: true }] }), expected);
    assert.deepEqual(layout.specs.map((s) => s.type).sort(), d.specs.map((s) => s.type).sort());
  }
}

function run(interrupt, district = true) {
  const scout = unit({ type: "Wisp", x: 0, z: 0, patrol: 0 });
  const dog = unit({ type: "Hound", x: 5, z: 0, patrol: 0, yaw: 0 });
  const g = init({ p: { x: 0, z: 14 }, district, think, boxes: [], enemies: [scout, dog] });
  const alerts = [];
  const advance = (n) => {
    for (let i = 0; i < n; i++)
      tick(g, {}, (kind) => {
        if (kind === "uplink") alerts.push(g.t);
      });
  };
  if (interrupt === "alone") dog.hp = 0;
  advance(1);
  if (!district) {
    assert(dog.last);
    assert.equal(alerts.length, 0);
    return;
  }
  advance(100);
  assert(!dog.last);
  if (interrupt === "kill") scout.hp = 0;
  if (interrupt === "break") g.boxes = [{ x: 0, z: 7, w: 20, d: 1, h: 6 }];
  advance(100);
  if (interrupt) {
    assert(!dog.last);
    assert.equal(scout.shared, 0);
    assert.equal(alerts.length, interrupt === "alone" ? 0 : 1);
    if (interrupt !== "break") return;
    g.boxes = [];
    advance(100);
    assert(!dog.last);
    advance(100);
  }
  assert.equal(alerts.length, interrupt === "break" ? 2 : 1);
  assert(g.t - alerts.at(-1) >= callDelay);
  assert(dog.last);
  assert.equal(scout.shared, 1);
  assert(dog.walk > 0);
}
run(null, false);
for (const what of [null, "break", "kill", "alone"]) run(what);
console.log("Uplink, cover, reacquisition, kill, isolated scout, legacy relay and district recovery passed");

// Regression: the scout used to drift beyond 14 m while calling its partner.
const g = raid(districts[1].specs, 0, true);
const [scout, dog] = g.enemies;
for (let i = 0; i < 540; i++) {
  g.p.yaw = Math.atan2(g.p.x - 3, g.p.z - 14);
  tick(g, i < 290 ? { KeyW: true, ShiftLeft: true } : {});
}
assert.equal(scout.shared, 1);
assert(!dog.visible && dog.walk > 1);
