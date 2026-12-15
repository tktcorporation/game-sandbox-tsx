import assert from "node:assert/strict";
import { courses, train, equip } from "../training.js";
import { raid } from "../raid.js";
import { tick, tuning } from "../sim.js";

const db = { credits: 1500 };
assert(!train(db, "unknown"));
assert(!train({ credits: 149 }, "med"));
assert(!train({ credits: NaN }, "shield"));
assert.deepEqual(db, { credits: 1500 });

function trial(training) {
  const g = raid([]);
  const p = g.p;
  if (training) equip(p, training);
  Object.assign(p, { hp: 20, shield: 0, hurt: 4 });
  const stamps = {};
  for (let frame = 0; frame < 720; frame++) {
    tick(g, { KeyQ: frame === 0, KeyE: true });
    const elapsed = (frame + 1) * tuning.step;
    if (p.hp > 20) stamps.med ??= elapsed;
    if (p.shield > 0) stamps.shield ??= elapsed;
    if (!p.cool) stamps.dash ??= frame * tuning.step;
  }
  assert.equal(p.hp, 65);
  assert.equal(p.med, 0);
  return stamps;
}

const baseline = trial();
assert.deepEqual(trial({}), baseline);
assert.deepEqual(trial({ med: 7, dash: -1, shield: "2" }), baseline);
const pinned = raid([]).p;
equip(pinned, db.training);
const results = [baseline];
for (let lvl = 1; lvl <= 2; lvl++) {
  for (const { key, prices } of courses) {
    const before = db.credits;
    assert(train(db, key));
    assert.equal(db.credits, before - prices[lvl - 1]);
    assert.equal(db.training[key], lvl);
  }
  results.push(trial(db.training));
}
assert.equal(db.credits, 0);
assert.equal(pinned.dashCooldown, 5);
assert.equal(pinned.treatmentRate, 1);
assert.equal(pinned.shieldLead, 0);
for (const { key, effects } of courses) {
  const maxed = { ...db, credits: 9999 };
  assert(!train(maxed, key));
  assert.equal(maxed.credits, 9999);
  results.forEach((stamps, i) => {
    assert(Math.abs(stamps[key] - parseFloat(effects[i])) <= tuning.step + 1e-8);
    if (i) assert(stamps[key] < results[i - 1][key]);
  });
  const single = trial({ [key]: 2 });
  assert.deepEqual(single, { ...baseline, [key]: results[2][key] });
}
const g = raid([]);
equip(g.p, db.training);
Object.assign(g.p, { hp: 20, shield: 0, hurt: 4 });
for (let i = 0; i < 120; i++) tick(g, { KeyE: true });
assert.equal(g.p.hp, 20);
tick(g, {});
assert.equal(g.p.heal, 0);
for (let i = 0; i < 240; i++) tick(g, {});
assert.equal(g.p.shield, 0);
g.p.hurt = 4;
for (let i = 0; i < 120; i++) tick(g, {});
assert.equal(g.p.shield, 0);
console.table(results);
