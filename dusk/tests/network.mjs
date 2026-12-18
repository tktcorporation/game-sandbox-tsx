import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { handleDusk } from "../../worker/dusk.ts";
import { publish, opponents, report, inbox } from "../net.js";
import { settle, load } from "../base.js";
import { raid, presets } from "../raid.js";
import { tick } from "../sim.js";

const sqlite = new DatabaseSync(":memory:");
const migrations = ["0007_dusk.sql", "0008_dusk_raids.sql", "0009_dusk_deploys.sql"].map((name) => ({
  name,
  sql: readFileSync(new URL(`../../migrations/${name}`, import.meta.url), "utf8"),
}));
const db = {
  prepare(query) {
    const stmt = () => sqlite.prepare(query.replace(/\?\d+/g, "?"));
    let params = [];
    return {
      bind(...values) {
        params = values;
        return this;
      },
      run() {
        return stmt().run(...params);
      },
      all() {
        return { results: stmt().all(...params) };
      },
    };
  },
  batch(q) {
    return q.map((stmt) => stmt.run());
  },
};
globalThis.fetch = (path, init) => handleDusk(new Request("https://dusk.test" + path, init), db, migrations);
const browser = () => ({
  getItem(k) {
    return this[k];
  },
  setItem(k, v) {
    this[k] = v;
  },
});
const defender = browser(),
  attacker = browser();
globalThis.localStorage = defender;
const base = await publish(presets[0], 1);
assert.deepEqual(await publish(presets[0], 1), base);
await assert.rejects(publish(presets[1], 1), /409/);
await assert.rejects(publish([{ ...presets[0][0], type: "<b>" }], 2), /400/);
await assert.rejects(publish([{ ...presets[0][0], z: 22 }], 2), /400/);
const ownPool = await opponents();
assert.equal(ownPool.filter(r => !r.cpu).length, 0);
assert.equal(ownPool.length, 3);
assert(ownPool.every(r => r.cpu && r.id !== base.id));

globalThis.localStorage = attacker;
const sparse = await opponents();
assert.equal(sparse.filter(r => r.cpu).length, 2);
const [target] = sparse;
assert.equal(target.id, base.id);
assert.deepEqual(target.specs, presets[0]);
const match = raid(target.specs);
globalThis.localStorage = defender;
await publish(presets[1], 2);
globalThis.localStorage = attacker;
assert.equal((await opponents())[0].version, 2);
while (!match.end) tick(match, {});
match.events.push(
  [1, "Sentinel 被弾", 0],
  [3, "波動回避 加速"],
  [4, "リンク点火"],
  [5, "連続リンク"],
  [6, "初回迎撃"],
);
const { journey, ...result } = settle(load(), match, target);
assert.equal(journey.gain, 0);
await assert.rejects(report(target, { ...result, events: [[0, "<script>"]] }), /400/);
await assert.rejects(report(target, { ...result, path: [[0, 41]] }), /400/);
await assert.rejects(report({ ...target, version: 999 }, result), /404/);
await report(target, result);
await report(target, result);
assert.deepEqual(await inbox(), []);
globalThis.localStorage = defender;
const [{ version, received, verified, ...stored }] = await inbox();
assert.equal(version, 1);
assert(received && !verified);
assert.deepEqual(stored, result);
await assert.rejects(report(target, result), /400/);
assert.equal(
  (await handleDusk(new Request("https://dusk.test/api/dusk/inbox"), undefined, migrations)).status,
  503,
);
sqlite.close();
console.log(
  "Dusk network: two guests, version changes during raid, typed inputs, duplicate reports and offline handling OK",
);
