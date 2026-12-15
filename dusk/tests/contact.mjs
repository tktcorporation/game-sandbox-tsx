import assert from "node:assert/strict";
import { unit, think } from "../ai.js";
import { raid } from "../raid.js";
import { init, tick } from "../sim.js";

const make = (...types) =>
  init({
    p: { x: 0, z: 10 },
    boxes: [],
    enemies: types.map((type, i) => unit({ x: 4 * i, z: 0, type, patrol: 0 })),
    think,
  });
const run = (g, n) => {
  for (let i = 0; i < n; i++) tick(g, {});
};
const contacts = (g) => g.events.filter(([, label]) => label === "接触");
const wall = { x: 0, z: 5, w: 2, d: 0.25, h: 4 };

// Hearing through cover can set the last known position without visual contact.
const hidden = make("Sentinel");
hidden.boxes = [wall];
hidden.p.noise = 0.5;
run(hidden, 1);
assert(hidden.enemies[0].last);
assert.deepEqual(contacts(hidden), []);
assert.equal(hidden.enemies[0].spotted, false);

// A Wisp sees around the wall and relays the position. The covered Anchor
// must not claim contact until its own sightline clears.
const g = make("Anchor", "Wisp");
g.boxes = [wall];
run(g, 1);
assert(g.enemies[0].last);
assert(!g.enemies[0].visible && g.enemies[1].visible);
assert.deepEqual(contacts(g), [[0, "接触", 1]]);
assert.deepEqual(g.enemies.map(e => e.spotted), [false, true]);
run(g, 130);
assert.equal(g.enemies[1].shared, 1);
g.boxes = [];
run(g, 12);
assert(g.enemies[0].visible);
assert.deepEqual(contacts(g), [[0, "接触", 1], [1, "接触", 0]]);
g.boxes = [wall];
run(g, 12);
assert(!g.enemies[0].visible);
assert(g.enemies[0].spotted);
g.boxes = [];
run(g, 24);
assert(g.enemies[0].visible);
assert.equal(contacts(g).length, 2);

const blind = make("Anchor", "Sentinel");
blind.enemies[0].yaw = 0;
blind.enemies[1].hp = 0;
run(blind, 10);
assert.deepEqual(contacts(blind), []);
const pair = make("Sentinel", "Sentinel");
run(pair, 120);
assert.deepEqual(contacts(pair), [[0, "接触", 0], [0, "接触", 1]]);
// No contribution for sending updates to units that cannot respond.
const offline = make("Anchor", "Wisp", "Sentinel");
offline.b = true;
offline.enemies[2].hp = 0;
run(offline, 30);
assert.equal(offline.enemies[1].shared, 0);

const chase = make("Hound");
run(chase, 30);
const hound = chase.enemies[0];
assert.equal(hound.state, "pursue");
assert(Math.abs(hound.chased - 0.25) < 1e-9);
hound.hp = 0;
run(chase, 30);
assert(Math.abs(hound.chased - 0.25) < 1e-9);

const core = raid(["Sentinel", "Bastion", "Wisp", "Anchor"].map((type, i) => ({
  type, x: i % 2 ? 2 : -2, z: i < 2 ? -30 : -32, patrol: 0,
})));
run(core, 30);
assert(core.enemies.every(e => e.blocked === 0));
Object.assign(core.p, {x: 0, z: -30});
run(core, 30);
assert.equal(core.core, 0);
core.enemies[0].hp = 0;
run(core, 30);
core.p.z = -24;
run(core, 30);
assert.deepEqual(core.enemies.map(e => Math.round(e.blocked * 120)), [30, 60, 0, 0]);
console.log("Direct contact, Wisp alerts, pursuit and occupied core denial verified");
