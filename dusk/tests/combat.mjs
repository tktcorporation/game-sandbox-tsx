import assert from "node:assert/strict";
import { combat, lineClear } from "../combat.js";
const player = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, eye: 1.62, ads: 1 });
const target = (z = -10) => ({
  x: 0,
  y: 0,
  z,
  h: 1.9,
  r: 0.42,
  hp: 90,
  shield: 30,
  type: "Sentinel",
  yaw: Math.PI,
});
const box = { x: 0, z: -5, h: 2, w: 2, d: 1 };
const a = { x: 0, y: 1.62, z: 0 },
  b = { ...a, z: -10 };
assert(!lineClear(a, b, [box]));
assert(!lineClear(b, a, [box]));
assert(lineClear(a, b, [{ ...box, b: 2 }]));
assert(lineClear(a, b, [{ ...box, h: 1 }]));
for (const fps of [30, 60, 120]) {
  const p = player(),
    near = target(),
    far = target(-15),
    events = [];
  const tick = (keys, boxes = []) =>
    combat(p, keys, 1 / fps, boxes, [far, near], (kind) => events.push(kind));
  for (let i = 0; i < fps; i++) tick({ Fire: true }, [box]);
  assert.equal(p.shots, 10);
  assert.equal(p.hits, 0);
  tick({ KeyR: true });
  for (let i = 0; i < 2 * fps; i++) tick({});
  assert.equal(p.ammo, 30);
  for (let i = 0; i < fps * 0.8; i++) tick({ Fire: true });
  assert.equal(p.kills, 1);
  assert.equal(near.hp, 0);
  assert.equal(far.shield, 30);
  assert.deepEqual(events.slice(-2), ["hit", "kill"]);
  assert.equal(events.filter((e) => e === "break").length, 1);
  for (let i = 0; i < fps * 0.4; i++) tick({ Digit2: true, Fire: true });
  assert(p.charge > 0);
  tick({});
  assert.equal(p.charge, 0);
  for (let i = 0; i < fps * 0.6; i++) tick({ Fire: true });
  assert.equal(p.ammo, 3);
  tick({ Digit1: true });
  assert.equal(p.ammo, 22);
}
const p = player(),
  left = { ...target(0), x: -6 };
p.yaw = Math.PI / 2;
combat(p, { Fire: true }, 1 / 120, [], [left]);
assert.equal(left.shield, 15);
console.log(
  "Combat OK: cover, raised surfaces, cadence, shield, nearest target, reload, charge, slot memory, yaw",
);
// A moving target across both edges of the reticle must hit only inside the cylinder.
for (const x of [-0.421, -0.419, 0.419, 0.421]) {
  const unit = { ...target(), x };
  const p = player();
  combat(p, { Fire: true }, 1 / 120, [], [unit]);
  assert.equal(p.hits, Number(Math.abs(x) < unit.r));
}
for (const pitch of [Math.PI / 4, -Math.PI / 4]) {
  const p = { ...player(), pitch };
  const unit = { ...target(), y: Math.sign(pitch) * 10 };
  combat(p, { Fire: true }, 1 / 120, [], [unit]);
  assert.equal(p.hits, Number(pitch > 0));
}
const ttk = (type) => {
  const p = player();
  const unit = { ...target(), type, hp: type === "Bastion" ? 180 : 90 };
  for (let i = 0; i < 300; i++) {
    combat(p, { Fire: true }, 1 / 120, [], [unit]);
    if (!unit.hp) return i / 120;
  }
  throw Error("No kill");
};
assert.equal(ttk("Sentinel"), 0.7);
assert.equal(ttk("Bastion"), 1.9);
console.log(
  "Edge tracking, elevation & occlusion OK. Ideal 10m ADS TTK 0.7s Sentinel (120), 1.9s Bastion (210 front).",
);

for (const ticks of [32, 33, 48, 66]) {
  const p = { ...player(), slot: 2 },
    e = target(-4);
  for (let i = 0; i < ticks; i++) combat(p, { Fire: true }, 1 / 120, [], [e]);
  combat(p, {}, 1 / 120, [], [e]);
  const expected = ticks < 33 ? 0 : Math.round((95 * ticks) / 66);
  assert.equal(120 - e.shield - e.hp, expected);
  assert.equal(p.shots, Number(expected > 0));
  const peak = p.pitch;
  for (let i = 0; i < 60; i++) combat(p, {}, 1 / 120, [], [e]);
  if (expected) assert(p.pitch > 0 && p.pitch < peak * 0.3);
}
