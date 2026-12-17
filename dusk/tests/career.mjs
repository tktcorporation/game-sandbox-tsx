import assert from "node:assert/strict";
import { settle, load, save } from "../base.js";
import { rank, recommend, available, beaten } from "../league.js";
import { districts } from "../districts.js";
import { raid } from "../raid.js";
import { train, equip } from "../training.js";

let saved;
globalThis.localStorage = {
  getItem() {
    return saved;
  },
  setItem(_, data) {
    saved = data;
  },
};
let db = load();
const complete = (target, win = true) => {
  const game = raid(target.specs);
  game.end = win ? "win" : "時間切れ";
  game.core = win ? 1 : 0.45;
  game.reached = true;
  game.t = 80;
  const old = db.credits;
  const r = settle(db, game, target);
  assert.equal(r, settle(db, game, target));
  assert.equal(db.credits, old + r.reward);
  db = load();
  return r;
};
const first = districts[0];
assert.equal(rank(db).total, 0);
assert(!available(db, districts[3]));
assert.equal(complete(first, false).journey.gain, 0);
assert.equal(complete({ ...first, test: true }).reward, 0);
assert(!beaten(db, first));
const initial = complete(first);
assert.equal(initial.journey.total, 10);
const repeated = complete(first);
assert.equal(repeated.journey.gain, 0);
assert.equal(repeated.reward, Math.round(initial.reward * 0.35));
assert(complete(first, false).reward < repeated.reward);
for (let i = 0; i < 21; i++) complete({ ...first, test: true });
assert.equal(db.records.length, 20);
assert.equal(complete(first).journey.gain, 0);
assert.equal(db.rating, 1000);
assert.equal(db.queue.length, 0);
assert(train(db, "dash"));
save(db);
db = load();
const p = {};
equip(p, db.training);
assert.equal(p.dashCooldown, 4.75);
for (const i of [1, 3, 4, 6, 7, 9, 10, 11, 2, 5, 8]) {
  const next = recommend(db, districts);
  assert.equal(next.key, districts[i].key);
  assert(available(db, next));
  assert(!beaten(db, next));
  const r = complete(next);
  if ([1, 4, 7].includes(i)) assert(r.journey.unlocked);
}
assert.equal(rank(db).total, 210);
assert.equal(rank(db).nextLeague, null);
assert(recommend(db, districts));
const player = { id: "abc", version: 1, specs: first.specs, name: "区画 abc" };
assert.equal(recommend(db, [...districts, player]), player);
assert.equal(complete(player).journey.gain, 10);
assert.equal(complete({ ...player, version: 2 }).journey.gain, 0);
assert.equal(db.rating, 1024);
assert.equal(db.queue.length, 2);
assert(!db.queue[0].record.journey);
saved = JSON.stringify({
  specs: first.specs,
  credits: 412,
  records: [
    { ...first, win: true },
    { ...first, win: true },
    { ...districts[3], test: true, win: true },
  ],
});
db = load();
assert.equal(rank(db).total, 10);
assert.equal(db.credits, 412);
assert(!beaten(db, districts[3]));
console.log(
  "12 first wins, 210 trophies, unlocks, no repeated payouts, online, practice, old saves and training passed",
);
