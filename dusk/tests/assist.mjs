import assert from "node:assert/strict";
import { guide } from "../assist.js";
import { init, tick, tuning } from "../sim.js";
import { range } from "../range.js";

const make = (assist = 2) => {
  const g = init(range());
  g.p.assist = assist;
  g.p.yaw = 0.12;
  g.enemies.length = 1;
  return g;
};
const keys = { Aim: true, Fire: true };
for (const state of [
  "idle",
  "wall",
  "dead",
  "behind",
  "manual",
  "range",
  "disabled",
  "edge",
  "ring",
  "off",
  "hip",
]) {
  const g = make(),
    p = g.p,
    e = g.enemies[0];
  if (state === "wall") g.boxes.push({ x: 0, z: 30, w: 3, h: 4, d: 1 });
  if (state === "dead") e.hp = 0;
  if (state === "behind") e.z = 40;
  if (state === "manual") p.manualLook = 0.1;
  if (state === "range") e.z = -7;
  if (state === "disabled") e.state = "disabled";
  if (state === "edge") {
    p.aspect = 0.23;
    p.fov = 80;
    p.ads = 1;
  }
  if (state === "ring")
    Object.assign(g, {
      zone: 2,
      blockers: [],
      link: { site: p, ready: 0, index: 0, points: [{ x: 0, y: 1.62, z: 32 }] },
    });
  if (state === "off") p.assist = 0;
  guide(g, state === "idle" ? {} : state === "hip" ? { Fire: true } : keys, tuning.step);
  assert.equal(p.yaw, 0.12, state);
}
const results = [];
for (const assist of [0, 1, 2]) {
  const g = make(assist),
    e = g.enemies[0];
  e.hp = 1000;
  g.p.yaw = 0.055;
  for (let n = 0; n < 240; n++) {
    e.x = 2 * Math.sin(n / 60);
    tick(g, keys);
  }
  results.push(g.p.hits);
  console.log({ assist, hits: g.p.hits, shots: g.p.shots });
}
assert(results[2] > results[1] && results[1] > results[0]);
const g = make();
for (let i = 0; i < 30; i++) tick(g, { Aim: true });
assert(Math.abs(g.p.yaw) < 0.01);
assert(!g.p.shots);
g.boxes.push({ x: 0, z: 30, w: 3, h: 4, d: 1 });
const yaw = g.p.yaw;
for (let i = 0; i < 30; i++) tick(g, keys);
assert.equal(g.p.yaw, yaw);
assert.equal(g.p.hits, 0);
