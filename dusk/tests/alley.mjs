import assert from "node:assert/strict";
import { paths } from "./map.mjs";
import { boxes } from "../map.js";
import { raid, presets } from "../raid.js";
import { alley, alleyRaid } from "../alley.js";
import { lineClear } from "../combat.js";
import { unit, think } from "../ai.js";
import { tick } from "../sim.js";

const original = structuredClone(boxes);
const alternate = alleyRaid();
assert.equal(alternate.boxes.length, boxes.length + 1);
assert.equal(alternate.boxes.filter((b) => b.wing).length, 2);
assert.deepEqual(alternate.enemies, raid(presets[1]).enemies);
const north = { x: alley.x, y: 1.62, z: -25 },
  south = { x: alley.x, y: 1.62, z: -11 };
assert.equal(lineClear(south, north, boxes), false);
assert(lineClear(south, north, alternate.boxes));
assert(!lineClear({ ...south, x: 11 }, { ...north, x: 11 }, alternate.boxes));

function sprint(g, path) {
  const p = g.p;
  for (const [x, z] of path) {
    for (let n = 0; Math.hypot(p.x - x, p.z - z) > 0.45; n++) {
      assert(n < 900 && !g.end, "Route blocked " + [p.x, p.z, x, z, g.end]);
      p.yaw = Math.atan2(p.x - x, p.z - z);
      tick(g, { KeyW: true, ShiftLeft: true });
    }
  }
  return [g.t, p.taken];
}

// Geometry only. Keep all three core approaches and both original crossings.
for (const [i, path] of paths.entries()) {
  const g = alleyRaid(i);
  g.enemies = [];
  sprint(g, path);
  assert(g.reached);
}
for (const z of [13, -11]) {
  const g = alleyRaid();
  g.enemies = [];
  Object.assign(g.p, { x: -22, z });
  sprint(g, [
    [22, z],
    [-22, z],
  ]);
}

// Identical eastern spawn and defenders, no shots. Compare time and damage
// up to the same plaza doorway; neither time represents a completed raid.
const outer = paths[2].slice(0, -1);
const cut = [
  [22, 0],
  [22, -11],
  [alley.x, -11],
  [alley.x, -29],
];
const before = sprint(raid(presets[1], 2), outer);
const after = sprint(alleyRaid(2), cut);
console.log("East to plaza, seconds and damage", { before, after });
assert.deepEqual(sprint(alleyRaid(2), outer), before);
assert(after[0] < before[0] && after[1] < before[1]);

// Face a fixed defender down the new lane: the outer path now costs less.
const guarded = [outer, cut].map((path) => {
  const g = alleyRaid(2);
  g.enemies = [unit({ type: "Anchor", x: alley.x, z: -25, patrol: 0 })];
  return sprint(g, path)[1];
});
console.log("Anchor watching exit, outer vs cut damage", guarded);
assert(guarded[0] < guarded[1]);

// The opening also exposes a new attack lane for a pursuing defender.
for (const g of [raid([]), alleyRaid()]) {
  const h = unit({ type: "Hound", x: alley.x, z: north.z, patrol: 0 });
  g.enemies = [h];
  Object.assign(g.p, { x: alley.x, z: south.z });
  for (let i = 0; i < 360; i++) {
    g.t += 1 / 120;
    think(g, 1 / 120);
  }
  assert.equal(g.p.taken > 0, g.terrain === alley);
}
assert.deepEqual(boxes, original);
console.log("All entries, both cross streets, cover, pursuit and original terrain passed");
