import assert from "node:assert/strict";
import { raid, sites } from "../raid.js";
import { tick } from "../sim.js";
import { currentLink } from "../link.js";
import { unit } from "../ai.js";

function setup() {
  const g = raid([]);
  g.p.z = -26.6;
  g.boxes = [];
  g.think = null;
  for (let i = 0; i < 60; i++) tick(g, {});
  return g;
}
function aim(g) {
  const { p } = g,
    target = g.link.points[g.link.index];
  p.yaw = Math.atan2(p.x - target.x, p.z - target.z);
  p.pitch = Math.atan2(target.y - p.eye - p.y, Math.hypot(p.x - target.x, p.z - target.z));
}
for (const fps of [30, 60, 120]) {
  for (const n of [0, 1, 2]) {
    const g = setup();
    const step = (k = {}) => {
      for (let i = 0; i < 120 / fps; i++) tick(g, k);
    };
    for (let i = 0; i < n; i++) {
      aim(g);
      step({ Fire: true });
      for (let k = 0; k < fps * 0.5; k++) step();
    }
    while (!g.end) step();
    const expected = [7, 6.5, 5.65][n];
    assert.equal(g.p.hits, n);
    assert.equal(g.p.shield, 45);
    assert.equal(g.link.index, n);
    assert.ok(Math.abs(g.t - expected) < 0.01);
  }
}
for (const kind of ["exit", "wall", "obstructed", "block", "late", "timeout", "finish", "hold"]) {
  const g = setup(),
    p = g.p,
    target = currentLink(g);
  aim(g);
  if (kind === "exit") p.z = -25;
  if (kind === "wall") g.boxes = [{ x: 0, z: -28, w: 7, h: 4, d: 0.4 }];
  if (kind === "obstructed") g.enemies = [unit({ x: target.x, z: target.z, type: "Sentinel", yaw: 0 })];
  if (kind === "block") g.enemies = [unit({ ...sites[2], type: "Sentinel", yaw: 0 })];
  if (kind === "finish") g.progress[2] = 0.99;
  if (kind === "late") g.t = 150;
  const before = g.core;
  tick(g, { Fire: true });
  if (kind === "exit" || kind === "late" || kind === "block") {
    assert.equal(g.core, before);
    assert.equal(g.link.index, 0);
  } else if (kind === "wall" || kind === "obstructed") {
    assert.equal(g.link.index, 0);
    assert.equal(p.hits, kind === "wall" ? 0 : 1);
  } else if (kind === "finish") {
    assert.equal(g.end, "win");
  } else {
    if (kind === "timeout") p.z = -25;
    for (let i = 0; i < 210; i++) tick(g, { Fire: kind === "hold" });
    p.z = -26.6;
    tick(g, {});
    assert.equal(currentLink(g), null);
    assert.equal(g.link.index, 1);
  }
}
console.log(
  "Core link 7/6.5/5.65s, 30/60/120 Hz, occlusion, contest, expiry, release and terminal state passed",
);

// Keep the same south approach and a guard looking away from the plaza.
// The link is faster, but gives away the player's location.
for (const shoot of [false, true]) {
  const g = raid([{ type: "Sentinel", x: 7, z: -30, yaw: -Math.PI / 2, patrol: 0 }]);
  g.p.z = -26.6;
  for (let i = 0; i < 60; i++) tick(g, {});
  const guard = g.enemies[0];
  assert(!guard.visible);
  aim(g);
  tick(g, { Fire: shoot });
  for (let i = 0; i < 20; i++) tick(g, {});
  assert.equal(g.link.index, Number(shoot));
  assert.equal(guard.state === "alert", shoot);
  console.log(shoot ? "Link" : "Silent", guard.state, g.core.toFixed(3));
}
