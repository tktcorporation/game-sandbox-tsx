import { coverage } from "../coverage.js";
import assert from "node:assert/strict";
const path = [
  [0, 30],
  [0, 25],
  [0, 23],
];
const e = { type: "Anchor", x: 0, z: 20, yaw: 0 };
assert.deepEqual(coverage([e], path), { first: null, share: 0 });
assert.deepEqual(coverage([{ ...e, yaw: Math.PI }], path), { first: 0, share: 100 });

const visible = [];
const route = [...path, [0, 39]];
assert.deepEqual(coverage([{ ...e, yaw: Math.PI }], route, visible), { first: 0, share: 100 });
assert.deepEqual(visible, [true, true, true, true]);
coverage([e], route, visible);
assert.deepEqual(visible, [false, false, false, false]);
