// node --import tsx dusk/tests/standings.mjs
// Seed ledger rows in memory to test ranking and offer read models. Settlement
// and input replay are exercised separately in settlement.mjs.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleDusk } from "../../worker/dusk.ts";

const sqlite = new DatabaseSync(":memory:");
const migrations = ["0007_dusk.sql", "0008_dusk_raids.sql", "0009_dusk_deploys.sql"].map((name) => ({
  name,
  sql: readFileSync(new URL("../../migrations/" + name, import.meta.url), "utf8"),
}));
const db = {
  prepare(sql) {
    let params = [];
    const stmt = () => sqlite.prepare(sql.replace(/\?\d+/g, "?"));
    return {
      bind(...values) {
        params = values;
        return this;
      },
      run: () => stmt().run(...params),
      all: () => ({ results: stmt().all(...params) }),
    };
  },
  batch: (statements) => statements.map((s) => s.run()),
};
const guests = Array.from({ length: 14 }, () => randomUUID());
const ids = guests.map((key) => createHash("sha256").update("dusk/" + key).digest("hex"));
async function get(i, path = "standings") {
  const request = new Request("https://dusk.test/api/dusk/" + path, {
    headers: { "X-Dusk-Guest": guests[i], "X-Dusk-Match": "1" },
  });
  const response = await handleDusk(request, db, migrations);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  return response.json();
}

try {
  assert.deepEqual(await get(0), { rank: null, total: 0, trophies: 0, above: null, top: [] });
  const insert = sqlite.prepare(
    `INSERT INTO dusk_raids(raid,attacker,defender,version,entry,training,started,rules,state,received,trophy)
     VALUES(?,?,?,1,0,'{}',1,2,?,2,?)`,
  );
  function add(i, amount, defender = ids[13], state = "done") {
    insert.run(randomUUID(), ids[i], defender, state, amount);
  }
  add(0, 10, "cpu:ai-0");
  const offers = await get(0, "opponents");
  assert.equal(offers.filter((o) => o.won).length, 1);
  assert.equal(offers.find((o) => o.won).id, "cpu:ai-0");
  add(0, 3, "cpu:ai-0");
  add(1, 10);
  add(1, 3);
  add(2, 10);
  add(3, 0);
  add(4, 10, ids[13], "cancelled");
  sqlite.prepare("INSERT INTO dusk_bases(guest,version,specs,published) VALUES(?,2,'[]',2)").run(ids[13]);
  assert.equal((await get(1, "opponents")).find((o) => o.id === ids[13]).won, true);
  assert.equal((await get(3, "opponents")).find((o) => o.id === ids[13]).won, false);
  const leader = await get(0);
  assert.equal(leader.rank, 1);
  assert.equal(leader.trophies, 13);
  assert.equal(leader.total, 3);
  assert.equal(leader.above, null);
  assert.deepEqual(leader.top.map((t) => t.rank), [1, 1, 3]);
  assert.deepEqual(leader.top.filter((t) => t.me), [{ rank: 1, id: ids[0], trophies: 13, me: true }]);
  assert.equal((await get(2)).above, 13);
  const newcomer = await get(3);
  assert.equal(newcomer.rank, null);
  assert.equal(newcomer.above, 10);

  for (let i = 3; i < 13; i++) {
    add(i, 10);
    add(i, 3);
  }
  const outside = await get(2);
  assert.equal(outside.rank, 13);
  assert.equal(outside.total, 13);
  assert.equal(outside.above, 13);
  assert.equal(outside.top.length, 10);
  assert(!outside.top.some((t) => t.me));
  console.log("Standings: empty, ties, cutoff, personal rank, next score and previous victories OK");
} finally {
  sqlite.close();
}
