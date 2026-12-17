import { load, save, upgrade, settle, problem } from "../base.js";
import { raid, presets } from "../raid.js";
import assert from "node:assert/strict";
globalThis.localStorage = {
  setItem(k, v) {
    this[k] = v;
  },
  getItem(k) {
    return this[k];
  },
};
let db = load();
for (const specs of presets) assert.equal(problem(specs), "");
const s = db.specs[0];
assert(problem([...db.specs, { ...s }]));
assert(problem([{ ...s, z: 35 }]));
assert(problem([s, { ...s, x: -2, z: -30, type: "Bastion" }, { ...s, x: 2, z: -30, type: "Bastion" }]));
for (let i = 0; i < 2; i++) assert(upgrade(db, s.type));
assert(!upgrade(db, s.type));
assert.equal(load().credits, 0);
let g = raid(db.specs);
g.end = "win";
g.t = 80;
g.p.kills = 3;
g.reached = true;
g.core = 1;
const target = { specs: db.specs, name: "test" };
settle(db, g, target);
settle(db, g, target);
db = load();
assert.equal(db.credits, 190);
assert.equal(db.records.length, 1);
assert.equal(db.specs[0].level, 3);
localStorage.setItem = () => {
  throw Error();
};
assert(!save(db) && db.unsaved);
console.log("Placement limits, upgrades, save, duplicate settlement and failure OK");
