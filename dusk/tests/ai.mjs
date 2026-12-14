import { combat } from "../combat.js";
import { unit, think } from "../ai.js";
import assert from "node:assert/strict";
function sim(...types) {
  const g = {
    p: { x: 0, y: 0, z: 10, hp: 100, shield: 75, eye: 1.64, taken: 0 },
    boxes: [],
    t: 0,
    enemies: types.map((type, i) => unit({ x: i * 2, z: 0, type, patrol: 0 })),
  };
  g.run = (seconds) => {
    for (let i = 0; i < seconds * 120 && g.p.hp > 0; i++) {
      g.t += 1 / 120;
      think(g, 1 / 120, (kind, { enemy }) => {
        if (kind === "warn") enemy.started = g.t;
        if (kind === "hurt") assert.ok(g.t - enemy.started >= 0.64);
      });
    }
  };
  return g;
}
for (const types of [
  ["Sentinel"],
  ["Bastion"],
  ["Wisp"],
  ["Anchor"],
  ["Hound"],
  ["Bastion", "Wisp", "Anchor", "Sentinel", "Hound"],
]) {
  const g = sim(...types);
  g.run(60);
  console.log(types, g.t, g.p.hp);
  assert.equal(g.p.hp, 0);
  assert.ok(g.t > 3);
  if (types[0] === "Sentinel") assert.ok(g.t > 10 && g.t < 15);
}
const blind = sim("Sentinel");
blind.p.z = -10;
blind.run(3);
assert.equal(blind.p.taken, 0);
const wall = { x: 0, z: 5, h: 4, d: 1, w: 4 };
const g = sim("Hound");
g.boxes.push(wall);
g.run(3);
assert.equal(g.p.taken, 0);
g.p.noise = 0.3;
g.run(0.3);
g.p.noise = 0;
g.run(5);
assert.ok(g.p.taken > 0, "pursued around wall");
const dodge = sim("Sentinel");
dodge.run(0.5);
dodge.p.x = 3;
dodge.run(0.5);
assert.equal(dodge.p.taken, 0);
const block = sim("Anchor");
block.run(0.9);
block.boxes = [wall];
block.run(0.3);
assert.equal(block.p.taken, 0);
block.boxes = [];
block.b = true;
block.run(8);
assert.equal(block.p.taken, 0);

// Track a stationary target, release after the warning, hit on contact only.
const rush = sim("Hound");
rush.p.z = 4;
rush.run(0.71);
assert.equal(rush.enemies[0].state, "lunge");
assert(rush.enemies[0].z > 0.5);
assert.equal(rush.p.taken, 0);
rush.run(0.22);
assert.equal(rush.p.taken, 25);
assert.equal(rush.enemies[0].state, "recover");
const stop = rush.enemies[0].z;
rush.run(0.5);
assert.equal(rush.enemies[0].z, stop);
assert.equal(rush.p.taken, 25);

// A lateral dash after target lock must slip past, even as the Hound
// continues through the last known position. A jump also clears the rush.
for (const mode of ["strafe", "jump", "wall"]) {
  const g = sim("Hound");
  const e = g.enemies[0];
  g.p.z = 4;
  g.run(0.5);
  if (mode === "strafe") {
    g.p.x = 2.5;
    g.p.lastEvasive = 0.62;
    g.p.cool = 4;
  } else if (mode === "jump") g.p.y = 1;
  else g.boxes = [{ ...wall, z: 2 }];
  g.run(0.55);
  assert.equal(g.p.taken, 0);
  assert.equal(e.state, "recover");
  assert.equal(e.aim.x, 0);
  if (mode === "wall") assert(e.z <= 1.03);
  else assert(e.z > 4);
  if (mode === "strafe") {
    assert.equal(g.p.evades, 1);
    assert.equal(g.p.cool, 2);
  }
}

// A pressured Sentinel hides behind the offset wall, then returns to peek.
// It must not track the hidden player during the break in sight.
const peek = sim("Sentinel");
peek.boxes = [{ ...wall, z: 2, x: 1.8, w: 2 }];
const s = peek.enemies[0];
s.flash = 0.1;
peek.run(0.55);
assert.equal(s.state, "cover");
assert.equal(s.visible, false);
s.flash = 0;
peek.p.x = 2;
peek.run(0.42);
assert.equal(s.last.x, 0);
assert.equal(s.state, "peek");
peek.run(1);
assert(s.visible);
assert.equal(s.last.x, 2);

// The protector moves into the line before a shot is fired. No ally buff.
const team = sim("Bastion", "Anchor");
const [b, a] = team.enemies;
b.z = b.home.z = 1.85;
b.x = b.home.x = 1.5;
a.x = a.home.x = 0;
team.nextWarning = 2;
team.run(1.1);
assert.equal(b.state, "guard");
assert.equal(b.protecting, 1);
assert(Math.abs(b.x) < 0.25);
combat({ ...team.p, yaw: 0, pitch: 0, ads: 1 }, { Fire: true }, 1 / 120, team.boxes, team.enemies);
assert(b.shield < 50);
assert.equal(a.shield, 20);
team.boxes = [wall];
team.run(0.15);
assert.equal(b.protecting, -1);
console.log("Committed rush, recovery, evasions, cover, peek and physical interception passed");
