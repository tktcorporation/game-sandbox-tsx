import { raid, presets, sites } from "../raid.js";
import { tick } from "../sim.js";
import assert from "node:assert/strict";
for (const specs of presets)
  for (const entry of [0, 1, 2]) {
    const g = raid(specs, entry);
    for (let i = 0; i < 600; i++) tick(g, {});
    assert.equal(g.p.taken, 0, "unsafe spawn " + entry);
  }
for (const n of [0, 1, 2]) {
  let g = raid([]);
  const run = (s) => {
    for (let i = 0; i < s * 120; i++) tick(g, {});
  };
  for (let i = 0; i < n; i++) {
    Object.assign(g.p, sites[i]);
    run(3.1);
  }
  Object.assign(g.p, sites[2]);
  run(1);
  let c = g.core;
  Object.assign(g.p, { z: -24 });
  run(1);
  assert.equal(g.core, c);
  run(2);
  assert.ok(g.core < c);
  g = raid([]);
  g.a = n > 0;
  g.b = n > 1;
  Object.assign(g.p, sites[2]);
  run(8);
  assert.equal(g.end, "win");
  assert(Math.abs(g.t - [7, 5, 3.5][n]) < 0.01);
}
let g = raid(presets[0]);
Object.assign(g.p, sites[2]);
tick(g, {});
assert(g.blockers.length && g.core === 0);
console.log("All nine spawns safe; contest, grace, decay and 3 capture times OK");
