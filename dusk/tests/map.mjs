import assert from "node:assert/strict";
import { boxes, entries, valid } from "../map.js";
import { move } from "../move.js";

export const paths = [
  [
    [3, 14],
    [3, 6],
    [-0.5, 3],
    [-0.5, -12],
    [3, -15],
    [3, -22],
    [0, -30],
  ],
  [
    [-19, 28],
    [-19, 23],
    [-23, 20],
    [-23, 13],
    [-19, 10],
    [-19, 4],
    [-22, 0],
    [-22, -11],
    [-19, -15],
    [-19, -23],
    [-21, -29],
    [-13, -27],
    [-6, -26],
    [0, -30],
  ],
  [
    [22, 0],
    [22, -11],
    [25, -14],
    [25, -22],
    [19, -25],
    [9, -25],
    [9, -29],
    [0, -30],
  ],
];
for (const [i, path] of paths.entries()) {
  const p = { ...entries[i] };
  assert(valid(p.x, p.z));
  let peak = 0,
    time = 0;
  for (const [x, z] of path) {
    for (let n = 0; Math.hypot(p.x - x, p.z - z) > 0.35; n++) {
      assert(n < 1200, "Stuck " + JSON.stringify([i, x, z, p.x, p.z]));
      p.yaw = Math.atan2(p.x - x, p.z - z);
      move(p, { KeyW: true, ShiftLeft: true }, 1 / 120, boxes);
      time += 1 / 120;
      peak = Math.max(peak, p.y);
    }
  }
  assert.equal(peak, i === 2 ? 3 : 0);
  console.log("Route", i, "sprint (seconds)", time.toFixed(2), "peak", peak);
}
const p = { ...entries[0] };
for (let i = 0; i < 1200; i++) move(p, { KeyW: true }, 1 / 120, boxes);
assert(p.z > 10 && p.z < 12);
for (const [x, z] of [
  [0, -30],
  [22, 0],
  [-22, 0],
])
  assert(valid(x, z, 3));
for (const b of boxes) assert(!valid(b.x, b.z));
for (const z of [-11, 13]) {
  for (let x = -22; x <= 22; x += 0.2) assert(valid(x, z, 0.65));
}
for (const x of [-22, 22]) {
  for (let z = -11; z <= 0; z += 0.2) assert(valid(x, z, 0.65));
}
