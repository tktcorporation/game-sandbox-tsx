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

// Compare held crouch, released crouch and strafing after identical takeoffs.
const slide = { ...s, KeyC: true };
const sprint = () => run(start(), s, 1);
const horizontal = (p) => Math.hypot(p.vx, p.vz);
const combo = (keys, fps) => {
  const p = run(sprint(), slide, 0.1, [], fps);
  const takeoff = horizontal(p);
  run(p, { ...keys, Space: true }, 0.6, [], fps);
  assert(!p.ground && horizontal(p) > 8 && horizontal(p) < takeoff);
  return p;
};
for (const keys of [slide, s, {}, { KeyD: true }]) {
  assert.deepEqual(combo(keys, 30), combo(keys, 120));
  assert.deepEqual(combo(keys, 60), combo(keys, 120));
}
const side = combo({ KeyD: true }, 120);
assert(side.vx > 4 && side.vz < -6);
assert.equal(combo(slide, 120).vz, combo({}, 120).vz);
const delayed = run(run(sprint(), slide, 0.1), s, 0.05);
run(delayed, { Space: true }, 0.5);
assert(delayed.glide && delayed.vz < -7.5);

// A crouch press just before landing should survive contact, an old one should not.
for (const [frame, expected] of [
  [70, true],
  [40, false],
]) {
  const p = run(sprint(), { ...s, Space: true }, frame / 120);
  run(p, slide, (82 - frame) / 120);
  assert(p.ground && !!p.slide === expected);
}
const chain = run(run(sprint(), slide, 0.1), { ...s, Space: true }, 70 / 120);
run(chain, slide, 12 / 120);
assert(chain.ground && chain.slide && horizontal(chain) > 9 && horizontal(chain) <= 10.4);
const taps = sprint();
for (let i = 0; i < 60; i++) {
  run(taps, slide, 1 / 120);
  assert(horizontal(taps) <= 10.4);
  run(taps, s, 1 / 120);
}
const boost = run(sprint(), { ...s, KeyQ: true }, 5 / 120);
run(boost, slide, 6 / 120);
assert(!boost.slide && horizontal(boost) === 18);

// Slide jump at a thin wall must shed the normal component permanently.
const stop = { ...wall, z: -10 };
const wallJump = run(run(sprint(), slide, 0.1), { ...slide, Space: true }, 0.4, [stop]);
assert(wallJump.z >= -9.661 && Math.abs(wallJump.vz) < 1e-6);
run(wallJump, { KeyD: true }, 0.2, [stop]);
assert(wallJump.x > 0.1 && wallJump.z >= -9.661);

// Match the simulation's 120 Hz ADS envelope. Follow the same input
// sequence in every case so changes in trajectory are easy to compare.
function drive(p, keys, ticks, boxes = []) {
  for (let i = 0; i < ticks; i++) {
    p.ads += ((keys.Aim ? 1 : 0) - p.ads) * (1 - Math.exp(-17 / 120));
    move(p, keys, 1 / 120, boxes);
  }
  return p;
}
const obstacle = { ...wall, z: -1.2, w: 4, d: 0.25 };
function corner(action, Aim) {
  const walls = action === "wall" ? [obstacle] : [];
  const p = action === "slide" ? drive(sprint(), slide, 12) : drive(start(), { KeyQ: true }, 8, walls);
  const z = p.z;
  drive(p, { KeyD: true, Aim, KeyC: action === "slide" || action === "chain" }, 24, walls);
  return { advance: z - p.z, lateral: p.x, p };
}
const coast = corner("slide", false);
const brake = corner("slide", true);
assert(coast.p.slide && !brake.p.slide && brake.p.crouch);
assert(brake.advance < coast.advance / 2 && brake.lateral > 3 * coast.lateral);
const dodge = corner("dash", false);
const stopShort = corner("dash", true);
assert(stopShort.advance < dodge.advance * 0.55 && stopShort.lateral > 2 * dodge.lateral);
assert(stopShort.p.cool === dodge.p.cool && stopShort.p.cool > 4);
const carry = corner("chain", false).p;
assert(carry.slide && horizontal(carry) <= 10.4 && horizontal(carry) > 9);
assert(!corner("chain", true).p.slide);
assert(corner("wall", false).lateral > 0.65);

// Pre-aimed dodges and launch + aim on the same tick always travel the
// original distance. Briefly tapping crouch does not queue a later slide.
for (const aimTicks of [0, 60]) {
  const p = drive(start(), { Aim: true }, aimTicks);
  drive(p, { Aim: true, KeyQ: true }, 23);
  assert(Math.abs(p.z + 3.45) < 1e-6);
}
const tap = drive(start(), { KeyQ: true }, 12);
drive(tap, { KeyC: true }, 3);
drive(tap, {}, 12);
assert(!tap.slide && !tap.crouch && !tap.pendingSlide);
console.log("motion tests passed", trace(120).z);
