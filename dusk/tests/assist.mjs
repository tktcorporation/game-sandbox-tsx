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

// The player's own look wins. Drive the view as a hand would, by changing it
// between ticks, and count the ticks the pull has let go.
const deg = Math.PI / 180;
const still = (assist = 2, z = 23) => {
  const g = make(assist),
    e = g.enemies[0];
  Object.assign(e, { hp: 1e6, z });
  g.p.yaw = 0;
  return g;
};
function play(g, held, seconds, hand = () => 0, every = 1) {
  let loose = 0,
    owed = 0;
  for (let n = 0; n < Math.round(seconds / tuning.step); n++) {
    owed += hand(n * tuning.step) * deg * tuning.step;
    if (n % every === 0) {
      g.p.yaw += owed;
      owed = 0;
    }
    tick(g, held);
    if (g.p.loose) loose++;
  }
  return loose;
}
const bearing = (g) => {
  const e = g.enemies[0];
  return Math.atan2(-(e.x - g.p.x), -(e.z - g.p.z));
};

// Moving off a still target lets go however slowly it is done, with Aim or
// Fire alone, in either strength, and whether the look arrives every tick, as
// a mouse's does, or in steps a touch screen's frames apart.
for (const assist of [1, 2])
  for (const held of [{ Aim: true }, { Fire: true }])
    for (const rate of [2, 3, 6, 12])
      for (const every of [1, 2, 8]) {
        const g = still(assist),
          label = `${assist} ${Object.keys(held)} ${rate}°/s every ${every}`;
        play(g, held, 0.5);
        assert(play(g, held, 1.5, () => rate, every), label);
        // Once it has let go the view is the hand's alone.
        const yaw = g.p.yaw;
        play(g, held, 1.5, () => rate);
        assert(Math.abs(g.p.yaw - yaw - rate * 1.5 * deg) < 1e-9, label);
      }
// A resting hand does not: a creep, a tremor and a thumb's wobble stay held.
for (const assist of [1, 2])
  for (const [label, hand, every] of [
    ["creep", () => 1, 1],
    ["tremor", (t) => 15 * Math.cos(2 * Math.PI * 8 * t), 1],
    ["wobble", (t) => 8 * Math.sign(Math.sin(2 * Math.PI * 3 * t)), 8],
  ]) {
    const g = still(assist);
    play(g, { Aim: true }, 0.5);
    assert.equal(play(g, { Aim: true }, 4, hand, every), 0, label);
    assert(Math.abs(g.p.yaw) < 1.2 * deg, label);
  }
// Looking up off the target lets go as well.
{
  const g = still();
  play(g, { Aim: true }, 0.5);
  for (let n = 0; n < 360; n++) {
    g.p.pitch += 4 * deg * tuning.step;
    tick(g, { Aim: true });
  }
  assert(g.p.loose);
  assert(g.p.pitch > 9 * deg);
}
// Stopping beside the target does not pull the view back. Coming back toward
// it does, and so does letting go of Aim and pressing it again.
{
  const g = still();
  play(g, { Aim: true }, 0.5);
  play(g, { Aim: true }, 1, () => 4);
  const yaw = g.p.yaw;
  assert(yaw > 2 * deg && yaw < 9 * deg);
  assert.equal(play(g, { Aim: true }, 2), 240);
  assert.equal(g.p.yaw, yaw);
  play(g, { Aim: true }, 0.25, () => -4);
  assert(g.p.loose);
  play(g, { Aim: true }, 0.25, () => -4);
  assert(!g.p.loose);
  play(g, { Aim: true }, 0.5);
  assert(Math.abs(g.p.yaw) < 0.2 * deg);
  play(g, { Aim: true }, 1, () => 4);
  assert(g.p.loose);
  play(g, {}, 0.1);
  play(g, { Aim: true }, 0.5);
  assert(Math.abs(g.p.yaw) < 0.2 * deg);
}
// A fast look across a target is not caught on the way past.
{
  const g = still();
  g.p.yaw = -20 * deg;
  play(g, { Aim: true }, 0.4, () => 100);
  assert(g.p.yaw > 18 * deg);
}
// A hand that follows a moving target keeps all of the pull. It sees the miss
// a reaction time late and corrects in proportion, so it trails the target and
// overshoots where it turns; none of that may read as leaving.
function follow({ assist, z, speed, delay, gain, strafe }) {
  const g = still(assist, z),
    e = g.enemies[0],
    seen = [];
  let loose = 0;
  g.p.yaw = 0.03;
  for (let n = 0; n < 120 * 8; n++) {
    e.x = 2 * Math.sin((n / 60) * speed);
    seen.push(Math.atan2(Math.sin(bearing(g) - g.p.yaw), Math.cos(bearing(g) - g.p.yaw)));
    g.p.yaw += seen[Math.max(0, n - delay)] * gain * tuning.step;
    const held = { Aim: true, Fire: true };
    if (strafe) held[Math.floor(n / 90) % 2 ? "KeyA" : "KeyD"] = true;
    tick(g, held);
    if (g.p.loose) loose++;
  }
  return [g.p.hits, loose];
}
const hands = [];
for (const z of [23, 29])
  for (const speed of [1, 2])
    for (const strafe of [false, true])
      for (const [delay, gain] of [
        [18, 6],
        [30, 6],
        [36, 3],
      ]) {
        const [off] = follow({ assist: 0, z, speed, delay, gain, strafe }),
          [hits, loose] = follow({ assist: 2, z, speed, delay, gain, strafe }),
          label = `${35 - z} m, speed ${speed}, ${delay} ticks late${strafe ? ", strafing" : ""}`;
        assert.equal(loose, 0, label);
        assert(hits >= off, label);
        hands.push(hits - off);
      }
console.log({ hands: hands.length, gained: hands.reduce((a, b) => a + b) });
// A target tracked earlier leaves nothing behind: after a rest, a still target
// is let go as soon as one never tracked.
{
  const leave = (g) => {
    g.enemies[0].x = 0;
    g.p.yaw = bearing(g);
    play(g, { Aim: true }, 0.5);
    return play(g, { Aim: true }, 1.5, () => 2);
  };
  const g = still(),
    e = g.enemies[0];
  for (let n = 0; n < 240; n++) {
    e.x = 2 * Math.sin(n / 30);
    tick(g, { Aim: true });
  }
  assert(g.pace > 10 * deg);
  play(g, {}, 20);
  const fresh = leave(still());
  assert(fresh > 0);
  assert(Math.abs(leave(g) - fresh) <= 1);
}
// A plain look away from a moving target still wins, the same way or against it.
for (const rate of [45, -45]) {
  const g = still(),
    e = g.enemies[0];
  for (let n = 0; n < 480; n++) {
    e.x = 2 * Math.sin(n / 60);
    if (n >= 240) g.p.yaw += rate * deg * tuning.step;
    tick(g, { Aim: true });
  }
  assert(Math.abs(g.p.yaw - bearing(g)) > 60 * deg, rate);
}
