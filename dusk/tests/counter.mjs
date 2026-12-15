import assert from "node:assert/strict";
import { unit, think } from "../ai.js";
import { combat, counter, counterTarget } from "../combat.js";
import { init, tick } from "../sim.js";

const dt = 1 / 120;
const create = (type, yaw = Math.PI) => unit({ type, yaw, x: 0, z: 0, patrol: 0 });
const player = () => ({ x: 0, y: 0, z: 10, eye: 1.64, pitch: 0, yaw: 0, shield: 40 });
const target = (e, p, boxes = []) => counterTarget(e, { ...p, y: p.y + p.eye }, boxes);
function aim(p, sensor) {
  const x = p.x - sensor.x;
  const z = p.z - sensor.z;
  p.yaw = Math.atan2(x, z);
  p.pitch = Math.atan2(sensor.y - p.y - p.eye, Math.hypot(x, z));
}

// Different heights, facing directions and sensor sizes use one HUD/shot rule.
for (const type of ["Sentinel", "Bastion", "Anchor", "Wisp"]) {
  for (const yaw of [Math.PI, 0.63]) {
    const p = player(),
      e = create(type, yaw);
    p.x = -Math.sin(yaw) * 10;
    p.z = -Math.cos(yaw) * 10;
    p.shield = 72;
    e.warn = counter.window;
    const sensor = target(e, p);
    assert.ok(sensor);
    aim(p, sensor);
    const events = [];
    combat(p, { Fire: true }, dt, [], [e], (kind, data) => {
      events.push(kind);
      if (kind === "counter") assert.equal(data.restored, 3);
    });
    assert.equal(events.at(-1), "counter");
    assert.equal(p.shield, 75);
    assert.equal(e.warn, 0);
    assert.equal(p.hits, 1);
    assert.equal(p.counters, 1);
  }
}
for (const mode of ["early", "late", "body", "rear", "wall", "nearest", "kill", "Hound"]) {
  const p = player(),
    e = create(mode === "Hound" ? mode : "Sentinel");
  const boxes = [],
    enemies = [e];
  e.warn = 0.2;
  const sensor = target(e, p) || { x: 0, y: 0.7, z: 0 };
  if (mode === "body") sensor.y -= 0.35;
  if (mode === "early") e.warn = counter.window + dt;
  if (mode === "late") e.warn = 0;
  if (mode === "rear") e.yaw = 0;
  if (mode === "kill") Object.assign(e, { hp: 1, shield: 0 });
  if (mode === "wall") boxes.push({ x: 0, z: 3, h: 2, w: 1, d: 0.2 });
  if (mode === "nearest") enemies.push({ ...create("Bastion"), z: 4 });
  aim(p, sensor);
  combat(p, { Fire: true }, dt, boxes, enemies);
  assert.equal(p.hits, mode === "wall" ? 0 : 1);
  assert.equal(p.counters || 0, 0, mode);
  assert.equal(p.shield, 40);
}

// Exercise the complete AI cycle. The second warning ignores the same precise
// hit; only after an actual discharge may a third attack be interrupted.
const e = create("Anchor");
const g = init({ p: { ...player(), hurt: 4 }, enemies: [e], boxes: [], think });
const events = [];
const step = (Fire = false) => tick(g, { Fire }, (kind) => events.push(kind));
const wait = (test) => {
  for (let n = 0; !test(); n++) {
    assert(n < 360, "Expected AI transition within 3 s");
    step();
  }
};
wait(() => target(e, g.p));
const optic = target(e, g.p);
aim(g.p, optic);
step(true);
assert.equal(g.p.shield, 40 + counter.shield);
assert.equal(e.state, "interrupted");
const started = g.t;
wait(() => e.state !== "interrupted");
assert(Math.abs(g.t - started - counter.recovery) <= dt + 1e-8);
assert(!events.includes("attack"));
wait(() => e.warn > 0 && e.warn <= counter.window);
assert.equal(target(e, g.p), null);
aim(g.p, optic);
step(true);
assert.equal(g.p.hits, 2);
assert.equal(g.p.counters, 1);
wait(() => events.includes("hurt"));
wait(() => target(e, g.p));
aim(g.p, optic);
step(true);
assert.equal(g.p.counters, 2);
assert.equal(events.filter((k) => k === "attack").length, 1);

// A separate objective hit shares the round and contributes once to accuracy.
const p = player();
combat(p, { Fire: true }, dt, [], [], (kind, data) => {
  if (kind === "shot") data.linkHit = true;
});
assert.equal(p.hits, p.shots);
assert.equal(p.hits, 1);
console.log("Counter timing, sightlines, sensor geometry, reward cap and immune follow-up passed");
