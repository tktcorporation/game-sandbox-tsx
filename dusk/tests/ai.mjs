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
