import { load, save, upgrade, settle, problem } from "../base.js";
import { groundRules, raid, presets } from "../raid.js";
import { districtOf } from "../districts-geometry.js";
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
// An editor drill is fought on the new ground, so its record must name that ground
// for the map that reviews it. Plain records keep theirs.
for (const specs of [db.specs, [...db.specs, { type: "Anchor", x: 0, z: -24, yaw: 0, level: 1 }]]) {
  const drill = raid(specs, 0, false, 3, true);
  assert.equal(drill.boxes, districtOf(specs));
  drill.end = "win";
  settle(db, drill, { test: true, name: "drill", specs });
  assert.equal(groundRules(load().records[0]), 9);
}
assert.equal(groundRules(load().records.at(-1)), 2);
assert.equal(groundRules({ rules: 8 }), 8);
assert.equal(raid(db.specs, 0, false, 9, true).drill, undefined);
localStorage.setItem = () => {
  throw Error();
};
assert(!save(db) && db.unsaved);
console.log("Placement limits, upgrades, save, duplicate settlement and failure OK");
