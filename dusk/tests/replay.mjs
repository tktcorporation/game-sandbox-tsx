import assert from "node:assert/strict";
import { releaseTrigger } from "../combat.js";
import { presets, raid } from "../raid.js";
import { capture, checkpoint, replay } from "../replay.js";
import { tick } from "../sim.js";
import { equip } from "../training.js";

const training = { dash: 1, shield: 2, med: 2 };
const wire = (x) => JSON.parse(JSON.stringify(x));

function run(specs, entry, limit, input) {
  const g = raid(specs, entry);
  equip(g.p, training);
  Object.assign(g.p, { assist: 2, shake: 0.7, aspect: 16 / 9, fov: 104 });
  for (let i = 0; !g.end && i < limit; i++) {
    const keys = input(g.p, i);
    capture(g, keys);
    tick(g, keys);
    checkpoint(g);
  }
  if (!g.end) {
    releaseTrigger(g.p);
    g.end = "撤退";
  }
  const actual = replay(wire(specs), entry, wire(g.tape), wire(training), g.end === "撤退");
  for (const k of ["p", "enemies", "events", "path", "progress", "a", "b", "core", "t", "end"])
    assert.deepEqual(actual[k], g[k], k);
  console.log(
    g.end,
    g.tape.ticks,
    "ticks,",
    g.tape.frames.length,
    "changes,",
    JSON.stringify(g.tape).length,
    "bytes",
  );
  return g;
}

// Cancel a partially charged shot on pause. Without the release marker, the
// first frame after resuming fires an unwanted shot.
const partial = run(presets[0], 2, 650, (p, i) => {
  if (i === 78) {
    assert(p.charge > 0.5 && p.charge < 1);
    releaseTrigger(p);
    Object.assign(p, { shake: 1, assist: 1, aspect: 390 / 844, fov: 90 });
  }
  if (i === 79) assert.equal(p.shots, 0);
  if (i > 200 && i % 4 === 0) {
    p.yaw += Math.sin(i / 20) * 0.013;
    p.pitch -= 0.002;
    if (i % 32 === 0) p.manualLook = 0.1;
  }
  return {
    Digit2: i === 0,
    Fire: i < 78 || i > 215,
    Digit1: i === 175,
    Aim: i > 180,
    KeyW: i < 545,
    ShiftRight: i < 125,
    KeyQ: i === 79,
    ControlLeft: i >= 94 && i <= 150,
    Space: i === 132,
    KeyR: i === 410,
    KeyA: i >= 500,
    KeyE: i > 560,
  };
});
assert(partial.p.shots > 0);
assert.equal(partial.end, "撤退");

const win = run([], 0, 3000, (p) => {
  const x = p.z > 7 || p.z < -8 ? 2.55 : 0;
  return { KeyW: p.z > -29, ShiftLeft: true, KeyA: p.x > x + 0.25, KeyD: p.x < x - 0.25 };
});
assert.equal(win.end, "win");

const loss = run([{ type: "Sentinel", x: 1, z: 20, yaw: Math.PI, patrol: 0 }], 0, 5000, (p, i) => {
  if (i === 55) p.manualLook = 0.1;
  return { Aim: true, Fire: i === 35 };
});
assert(loss.p.hp <= 0);
assert(loss.p.hits > 0);
// Aim assist lets go of a target the player looks away from and takes hold
// again once they look back. The server must reach both from the tape alone.
const slipped = [];
run([{ type: "Sentinel", x: 1, z: 20, yaw: Math.PI, patrol: 0 }], 0, 480, (p, i) => {
  slipped.push(!!p.loose);
  if (i >= 120 && i < 180) p.yaw += 0.004;
  if (i >= 300 && i < 360) p.yaw -= 0.004;
  return { Aim: true };
});
assert(slipped.slice(180, 300).every(Boolean));
assert(!slipped.slice(360).some(Boolean));
const timeout = run(presets[1], 1, 18001, () => ({}));
assert.equal(timeout.end, "時間切れ");
assert.equal(timeout.tape.frames.length, 1);

const cut = { v: 1, ticks: 0, frames: [] };
assert.equal(replay([], 0, cut, {}, true).end, "撤退");
const tape = partial.tape;
const first = tape.frames[0];
for (const bad of [
  null,
  cut,
  { ...tape, v: 0 },
  { ...tape, ticks: -1 },
  { ...tape, ticks: 18002 },
  { ...tape, ticks: 10.2 },
  ...[
    [],
    [null],
    [[0, 0]],
    [first, first],
    [first, [tape.ticks, 0]],
    [first, [2, -1]],
    [first, [2, 1 << 24]],
    [first, [1, 0, 9]],
    [first.with(2, NaN)],
    [first.with(3, 2)],
    [first.with(4, -1)],
    [first.with(5, 2.5)],
    [first.with(6, Infinity)],
    [first.with(7, "104")],
  ].map((frames) => ({ ...tape, frames })),
])
  assert.throws(() => replay([], 0, bad, {}, bad !== cut), /Invalid raid replay/);
assert.throws(() => replay([], 0, tape, {}, false));
assert.throws(() => replay([], 0, win.tape, {}, true));
assert.throws(() => replay([], 0, { ...win.tape, ticks: win.tape.ticks + 1 }, {}, false));
assert.throws(() => replay([], 3, cut, {}, true));
assert.throws(() => replay([], 1, cut, { dash: 3 }, true));
assert.throws(() => replay([], 1, cut, { invalid: 0 }, true));
assert.throws(() => replay([], 1, cut, {}, "true"));
assert.throws(() => replay(Array(11).fill(presets[0][0]), 0, cut, {}, true));

// Browser reload after a saved pause. The old keys must not leak into the
// resumed frame and the concatenated input must replay identically.
const { restore } = await import("../replay.js");
const resumed = restore(presets[0], 2, wire(partial.tape), training);
for (let n = 0; n < 30; n++) {
  capture(resumed, { KeyD: true });
  tick(resumed, { KeyD: true });
  checkpoint(resumed);
}
const reconstructed = replay(presets[0], 2, wire(resumed.tape), training, true);
releaseTrigger(resumed.p);
assert.deepEqual(reconstructed.p, resumed.p);
assert.deepEqual(reconstructed.events, resumed.events);
