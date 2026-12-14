import { move } from "../move.js";
import assert from "node:assert/strict";
const start = () => ({ x: 0, y: 0, z: 0, yaw: 0, ads: 0 });
const run = (p, keys, t, boxes = [], fps = 120) => {
  for (let i = 0; i < Math.round(t * fps); i++) move(p, keys, 1 / fps, boxes);
  return p;
};
const w = { KeyW: true },
  s = { ...w, ShiftLeft: true };
const trace = (fps) => {
  const p = start();
  run(p, s, 1, [], fps);
  assert(p.sprint);
  run(p, { ...s, KeyC: true }, 0.1, [], fps);
  assert(p.slide && p.vz < -8);
  run(p, { ...s, Space: true }, 0.3, [], fps);
  assert(!p.ground && p.y > 1 && p.y < 1.25 && !p.slide);
  run(p, {}, 1, [], fps);
  assert(p.ground && !p.y);
  return p;
};
assert.deepEqual(trace(30), trace(120));
assert.deepEqual(trace(60), trace(120));
const diagonal = run(start(), { ...w, KeyA: true }, 1);
assert(Math.abs(Math.hypot(diagonal.x, diagonal.z) + run(start(), w, 1).z) < 0.001);
const wall = { x: 0, z: -2, w: 10, h: 3, d: 0.02 };
const p = run(start(), { ...w, KeyQ: true }, 0.3, [wall]);
assert(p.z >= -1.661 && p.cool);
run(p, { ...w, KeyD: true }, 1, [wall]);
assert(p.x > 3 && p.z >= -1.661);
const tunnel = { ...wall, b: 1.2, d: 2 };
const q = run(start(), { ...w, ControlLeft: true }, 0.7, [tunnel]);
run(q, {}, 0.5, [tunnel]);
assert(q.crouch && q.z < -1 && q.eye < 1.2);
run(q, w, 1, [tunnel]);
assert(!q.crouch);
const steps = Array.from({ length: 10 }, (_, i) => ({
  x: 0,
  z: -1 - i * 0.55,
  w: 3,
  d: 0.55,
  h: 0.3 * (i + 1),
}));
const a = run(start(), w, 1.2, steps);
assert(a.y === 3);
const box = { ...wall, d: 1, h: 1 };
const b = run(start(), w, 0.5, [box]);
run(b, { ...w, Space: true }, 0.46, [box]);
assert(b.y === 1 && b.ground);
const ledge = { ...box, h: 1.35 };
const v = run(start(), w, 0.5, [ledge]);
run(v, { ...w, Space: true }, 0.46, [ledge]);
assert(v.y === 1.35 && v.ground);
console.log("motion tests passed", trace(120).z);
