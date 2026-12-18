// node --import tsx tests/settlement.mjs
// Local SQLite stands in for the D1 binding. Yield between operations so
// simultaneous requests can interleave reads before their guarded updates.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";
import { handleDusk } from "../../worker/dusk.ts";
import { lineClear } from "../combat.js";
import { raid } from "../raid.js";
import { capture, checkpoint } from "../replay.js";
import { tick } from "../sim.js";

const migrations = ["0007_dusk.sql", "0008_dusk_raids.sql", "0009_dusk_deploys.sql"].map((name) => ({
  name,
  sql: readFileSync(new URL("../../migrations/" + name, import.meta.url), "utf8"),
}));
const sqlite = new DatabaseSync(":memory:");
const db = {
  prepare(query) {
    let params = [];
    const stmt = () => sqlite.prepare(query.replace(/\?\d+/g, "?"));
    return {
      bind(...values) {
        params = values;
        return this;
      },
      async run() {
        await setImmediate();
        return stmt().run(...params);
      },
      async all() {
        await setImmediate();
        return { results: stmt().all(...params) };
      },
    };
  },
  async batch(statements) {
    for (const s of statements) await s.run();
  },
};
const uuid = () => crypto.randomUUID();
async function send(guest, action, body) {
  const match = action === "match";
  if (match) action = "opponents";
  const req = new Request("https://dusk.test/api/dusk/" + action, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-Dusk-Guest": guest,
      ...(match ? { "X-Dusk-Match": "1" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const res = await handleDusk(req, db, migrations);
  return { status: res.status, data: await res.json() };
}
async function request(guest, action, body, status = 200) {
  const result = await send(guest, action, body);
  assert.equal(result.status, status, action + ": " + JSON.stringify(result.data));
  return result.data;
}
const day = 86400000;
let now = Date.UTC(2026, 0, 1, 9);
const realNow = Date.now;
Date.now = () => now;

const owner = uuid(),
  guest = uuid();
const account = (who) => request(who, "account");
const course = (skill, level = 1) => ({ raid: uuid(), skill, level });
const retreat = (raid) => ({ raid, tape: { v: 1, ticks: 0, frames: [] }, retreat: true });
const deploy = (who, raid, status) => request(who, "deploy", { raid }, status);
const blank = {
  credits: 300,
  attack: 1000,
  defense: 1000,
  trophies: 0,
  battles: 0,
  defenses: 0,
  training: {},
};

// Capture both relays before approaching the core from the west.
function winningTape(specs, fight = false) {
  const g = raid(specs, 0, false, 3);
  const step = (keys) => {
    if (fight) {
      const p = g.p;
      const eye = { x: p.x, y: p.y + p.eye, z: p.z };
      p.pitch = 0;
      for (const e of g.enemies) {
        if (e.hp <= 0) continue;
        const y = e.y + e.h * 0.63;
        const distance = Math.hypot(p.x - e.x, p.z - e.z);
        if (distance > 24 || !lineClear(eye, { x: e.x, y, z: e.z }, g.boxes)) continue;
        p.yaw = Math.atan2(p.x - e.x, p.z - e.z);
        p.pitch = Math.atan2(y - eye.y, distance);
        keys = { Aim: true, Fire: true };
        break;
      }
    }
    capture(g, keys);
    tick(g, keys);
    checkpoint(g);
  };
  for (const [x, z, relay] of [
    [0, 28.3],
    [22, 28.3],
    [22, 0, "b"],
    [22, -11],
    [-22, -11],
    [-22, 0, "a"],
    [-22, -11],
    [-19, -15],
    [-19, -23],
    [-21, -29],
    [-13, -27],
    [-6, -26],
    [0, -30],
  ]) {
    while (Math.hypot(g.p.x - x, g.p.z - z) > 0.35) {
      assert(!g.end && g.t < 60, `route blocked at ${g.p.x}, ${g.p.z} toward ${x}, ${z}`);
      g.p.yaw = Math.atan2(g.p.x - x, g.p.z - z);
      step({ KeyW: true, ShiftLeft: true });
    }
    if (relay) {
      for (let i = 0; i < 3 * 120 && !g.end; i++) step({});
      assert(g[relay], `relay ${relay} not captured`);
    }
  }
  while (!g.end) step({});
  assert.equal(g.end, "win");
  return g.tape;
}

try {
  assert.deepEqual(await account(guest), blank);
  const solo = uuid();
  const reserves = await request(solo, "match");
  assert.equal(reserves.length, 3);
  assert(reserves.every((t) => t.cpu && !t.practice));
  const cpu = { raid: uuid(), id: reserves[0].id, version: 1, entry: 0 };
  await request(solo, "begin", { ...cpu, id: "cpu:ai-999" }, 409);
  await request(solo, "begin", { ...cpu, version: 2 }, 409);
  const openedCpu = await request(solo, "begin", cpu);
  assert.deepEqual(await request(solo, "begin", cpu), openedCpu);
  await deploy(solo, cpu.raid);
  const settledCpu = await request(solo, "verify", retreat(cpu.raid));
  assert.deepEqual(await request(solo, "verify", retreat(cpu.raid)), settledCpu);
  assert.deepEqual(settledCpu.record.specs, reserves[0].specs);
  assert.equal(settledCpu.delta, -12);
  assert.deepEqual(await account(solo), { ...blank, attack: 988, battles: 1 });
  const withRating = (await request(uuid(), "match")).find((t) => t.id === cpu.id);
  assert.equal(withRating.rating, 1012);
  assert.deepEqual(await request(solo, "opponents"), []);
  assert(!(await request(solo, "match")).some((t) => t.id === cpu.id));
  await request(solo, "begin", { ...cpu, raid: uuid() }, 409);
  const raider = uuid();
  const street = (await request(raider, "match")).find((t) => t.id === "cpu:ai-0");
  const attack = { raid: uuid(), id: street.id, version: street.version, entry: 0 };
  await request(raider, "begin", attack);
  await deploy(raider, attack.raid);
  const victory = await request(raider, "verify", {
    raid: attack.raid,
    tape: winningTape(street.specs, true),
    retreat: false,
  });
  assert(victory.record.win && victory.reward > 0);
  assert.equal(victory.delta, 12);
  assert.deepEqual(await account(raider), {
    ...blank,
    attack: 1012,
    battles: 1,
    trophies: 10,
    credits: 300 + victory.reward,
  });
  assert.equal((await request(uuid(), "match")).find((t) => t.id === street.id).rating, street.rating - 12);
  console.log("Empty pool, reserve replay, cooldown, duplicate and shared rating passed");
  const specs = [{ type: "Anchor", x: -22, z: 12, level: 1, yaw: Math.PI, patrol: 0 }];
  const { id } = await request(owner, "publish", { version: 7, specs });
  const sparse = await request(guest, "match");
  assert.equal(sparse.filter((t) => t.cpu).length, 2);
  assert.equal(sparse.filter((t) => !t.cpu)[0].id, id);
  const additions = [uuid(), uuid()];
  for (const [index, who] of additions.entries()) {
    await request(who, "publish", { version: 1, specs });
    assert.equal((await request(guest, "match")).filter((t) => t.cpu).length, 1 - index);
  }
  const staleCpu = sparse.find((t) => t.cpu);
  await request(guest, "begin", { raid: uuid(), id: staleCpu.id, version: 1, entry: 0 }, 409);
  for (const who of additions) await request(who, "hide", { version: 1 });
  assert.equal((await request(guest, "match")).filter((t) => t.cpu).length, 2);
  console.log("Live pool 0/1/2/3, stale reserve rejection and refill after hide passed");
  const pairing = (version) => ({ raid: uuid(), id, version, entry: 0 });
  const first = pairing(7);
  const opened = await request(guest, "begin", first);
  assert.equal(opened.rules, 3);
  assert.deepEqual(opened.training, {});
  await request(guest, "begin", pairing(7), 409);
  await request(owner, "publish", { version: 8, specs: [{ ...specs[0], x: 22 }] });

  const purchase = course("dash");
  const purchases = await Promise.all([request(guest, "train", purchase), request(guest, "train", purchase)]);
  assert.deepEqual(purchases[0], purchases[1]);
  assert.deepEqual(await account(guest), { ...blank, credits: 150, training: { dash: 1 } });
  assert.deepEqual(await request(guest, "begin", first), opened);
  await request(guest, "train", course("dash"), 409);
  await request(guest, "train", course("dash", 2), 409);

  const tape = winningTape(specs);
  const submission = { raid: first.raid, tape, retreat: false };
  // No unit deployed, no battle: a report is refused.
  assert.deepEqual(await request(guest, "verify", submission, 409), { error: "deploy" });
  const { deployed } = await deploy(guest, first.raid);
  assert.equal(deployed, now);
  now += 1000;
  assert.deepEqual(await deploy(guest, first.raid), { deployed });
  now += 6 * 60000;
  await request(uuid(), "begin", pairing(7), 409);
  const [win, duplicate] = await Promise.all([
    request(guest, "verify", submission),
    request(guest, "verify", submission),
  ]);
  assert.deepEqual(duplicate, win);
  assert.deepEqual(await request(guest, "verify", submission), win);
  assert.equal(win.record.win, true);
  assert(win.record.a && win.record.b);
  assert.deepEqual(win.record.specs, specs);
  assert.equal(win.trophy, 10);
  assert.equal(win.trophies, 10);
  assert.equal(win.record.bonus, 50);
  assert.equal(win.delta, 12);
  assert(win.reward > 100);
  assert.deepEqual(await account(guest), {
    ...blank,
    battles: 1,
    credits: 150 + win.reward,
    attack: 1012,
    trophies: 10,
    training: { dash: 1 },
  });
  assert.deepEqual(await account(owner), { ...blank, defenses: 1, defense: 988 });
  assert.deepEqual(await request(owner, "inbox"), [
    { ...win.record, version: 7, received: now, verified: true },
  ]);
  assert.deepEqual(await request(guest, "inbox"), []);
  const [latest] = await request(guest, "opponents");
  assert.equal(latest.version, 8);
  assert.equal(latest.practice, true);
  assert.equal(latest.won, true);

  now += day - 1;
  await request(guest, "begin", pairing(8), 409);
  now += 2;
  assert.equal((await request(guest, "opponents"))[0].practice, false);
  const rematch = pairing(8);
  assert.deepEqual((await request(guest, "begin", rematch)).training, { dash: 1 });
  await deploy(guest, rematch.raid);
  const again = await request(guest, "verify", { ...submission, raid: rematch.raid });
  assert(again.record.win);
  assert.equal(again.trophy, 3);
  assert.equal(again.trophies, 13);
  assert.deepEqual(await request(guest, "verify", { ...submission, raid: rematch.raid }), again);
  assert.equal((await account(guest)).trophies, 13);
  const upgraded = await request(guest, "train", course("dash", 2));
  assert.equal(upgraded.training.dash, 2);
  assert.equal(upgraded.credits, 150 + win.reward + again.reward - 350);

  const trainee = uuid();
  assert.deepEqual(await account(trainee), blank);
  await request(trainee, "train", course("med"));
  const concurrent = await Promise.all(
    ["dash", "shield"].map((skill) => send(trainee, "train", course(skill))),
  );
  assert.deepEqual(concurrent.map((x) => x.status).sort(), [200, 409]);
  assert.equal((await account(trainee)).credits, 0);
  assert.equal(Object.keys((await account(trainee)).training).length, 2);

  const abandoned = pairing(8);
  await request(trainee, "begin", abandoned);
  now += day + 1;
  await request(trainee, "verify", retreat(abandoned.raid), 409);
  assert.equal((await account(trainee)).battles, 0);
  const changed = pairing(8);
  await request(trainee, "begin", changed);
  await request(trainee, "cancel", { raid: changed.raid });
  await request(trainee, "verify", retreat(changed.raid), 409);

  for (let i = 0; i < 4; i++) {
    const player = uuid(),
      attempt = pairing(8);
    await request(player, "begin", attempt);
    await deploy(player, attempt.raid);
    const loss = await request(player, "verify", retreat(attempt.raid));
    assert.equal(loss.record.win, false);
    assert.equal(loss.reward, 0);
    assert.equal((await account(player)).battles, 1);
    assert.equal((await account(owner)).credits, 300 + Math.min(90, (i + 1) * 30));
  }
  assert.equal((await request(owner, "inbox")).length, 6);
  const lastGuest = uuid(),
    open = pairing(8);
  await request(lastGuest, "begin", open);
  assert.equal((await request(lastGuest, "active")).raid, open.raid);
  await request(owner, "hide", { version: 8 });
  assert.deepEqual(await request(lastGuest, "opponents"), []);
  await request(uuid(), "begin", pairing(8), 409);
  await deploy(lastGuest, open.raid);
  await request(lastGuest, "verify", retreat(open.raid));
  await request(owner, "publish", { version: 9, specs });
  assert.equal((await request(lastGuest, "opponents"))[0].version, 9);
  const stronger = await request(owner, "train", course("Anchor"));
  assert.equal(stronger.training.Anchor, 1);
  const official = async () => (await request(guest, "opponents"))[0].specs[0].level;
  assert.equal(await official(), 1);
  await request(owner, "publish", { version: 10, specs });
  assert.equal(await official(), 2);

  // Clash of Clans: leaving before the first deployment is free, a cancel after it is a surrender.
  const fort = uuid();
  const { id: fortId } = await request(fort, "publish", { version: 1, specs });
  const siege = () => ({ raid: uuid(), id: fortId, version: 1, entry: 0 });
  const quitter = uuid();
  const scouted = siege();
  await request(quitter, "begin", scouted);
  assert.deepEqual(await request(quitter, "cancel", { raid: scouted.raid }), { cancelled: true });
  await deploy(quitter, scouted.raid, 409);
  assert.deepEqual(await account(quitter), blank);
  assert.deepEqual(await account(fort), blank);

  const fled = siege();
  await request(quitter, "begin", fled);
  await deploy(quitter, fled.raid);
  now += 20000;
  const surrender = await request(quitter, "cancel", { raid: fled.raid });
  assert.equal(surrender.record.win, false);
  assert.equal(surrender.record.cause, "撤退");
  assert.equal(surrender.reward, 0);
  assert.equal(surrender.trophy, 0);
  assert.equal(surrender.delta, -12);
  assert.deepEqual(await request(quitter, "cancel", { raid: fled.raid }), surrender);
  assert.deepEqual(await request(quitter, "verify", { ...submission, raid: fled.raid }), surrender);
  assert.deepEqual(await account(quitter), { ...blank, battles: 1, attack: 988 });
  assert.deepEqual(await account(fort), { ...blank, credits: 330, defenses: 1, defense: 1012 });
  assert.deepEqual(
    (await request(fort, "inbox")).map((r) => [r.id, r.win, r.cause]),
    [[fled.raid, false, "撤退"]],
  );
  // The surrender is the day's rated battle against this base: only practice until tomorrow.
  assert.equal((await request(quitter, "opponents")).find((o) => o.id === fortId).practice, true);
  await request(quitter, "begin", siege(), 409);

  // A deployed battle left open past a day does not lapse: the next begin settles it as a loss.
  const vanisher = uuid();
  const gone = siege();
  await request(vanisher, "begin", gone);
  await deploy(vanisher, gone.raid);
  now += day + 1;
  assert.equal(await request(vanisher, "active"), null);
  await request(vanisher, "begin", siege(), 409);
  const left = await account(vanisher);
  assert.equal(left.battles, 1);
  assert(left.attack < 1000);
  assert.equal((await request(vanisher, "cancel", { raid: gone.raid })).record.win, false);

  // And the same raid touched directly after a day is settled as a surrender, not expired.
  const sleeper = uuid();
  const dozed = siege();
  await request(sleeper, "begin", dozed);
  await deploy(sleeper, dozed.raid);
  now += day + 1;
  const late = await request(sleeper, "verify", { ...submission, raid: dozed.raid });
  assert.equal(late.record.win, false);
  assert.equal((await account(sleeper)).battles, 1);

  // Public search spans the whole population, with an attack rating other
  // than 1000. Newer publications outnumber the response limit.
  const hunter = uuid();
  const { id: me } = await request(hunter, "publish", { version: 1, specs });
  const seed = sqlite.prepare(
    `INSERT INTO dusk_raids (raid,attacker,defender,version,entry,training,started,rules,state,received,delta)
      VALUES (?,?,?,1,0,'{}',?,2,'done',?,?)`,
  );
  seed.run(uuid(), me, uuid(), now, now, 100);
  async function publishAt(rating) {
    now++;
    const author = uuid();
    const { id } = await request(author, "publish", { version: 1, specs });
    seed.run(uuid(), uuid(), id, now, now, 1000 - rating);
    return { author, id };
  }
  const peer = await publishAt(1100);
  await request(peer.author, "publish", { version: 2, specs: [{ ...specs[0], x: 22 }] });
  const stretch = await publishAt(1350);
  const recovery = await publishAt(1050);
  const hidden = await publishAt(1100);
  await request(hidden.author, "hide", { version: 1 });
  const recent = await publishAt(1100);
  seed.run(uuid(), me, recent.id, now, now, 0);
  for (let i = 0; i < 16; i++) await publishAt(1101);
  for (let i = 0; i < 13; i++) await publishAt(1351);

  // Force both tie orders rather than making rotation a probabilistic test.
  let direction = 1,
    sequence = 0;
  sqlite.function("random", () => direction * ++sequence);
  assert(!(await request(hunter, "match")).some((t) => t.cpu));
  await request(hunter, "begin", { ...cpu, raid: uuid() }, 409);
  const firstPool = await request(hunter, "opponents");
  direction = -1;
  const secondPool = await request(hunter, "opponents");
  for (const pool of [firstPool, secondPool]) {
    const ids = pool.map((r) => r.id);
    assert.equal(pool.length, 12);
    assert.equal(new Set(ids).size, 12);
    assert.equal(ids[0], peer.id);
    assert.equal(pool[0].version, 2);
    assert.equal(pool[0].specs[0].x, 22);
    assert(ids.includes(stretch.id) && ids.includes(recovery.id));
    assert(!ids.includes(me) && !ids.includes(hidden.id) && !ids.includes(recent.id));
    assert(pool.every((r) => !r.practice && r.rating <= 1350));
  }
  assert(secondPool.some((r) => !firstPool.some((p) => p.id === r.id)));
  console.log("Global search, rating bands, older bases, exclusions and peer rotation passed");

  console.log(
    "Verified 7→8 snapshot, duplicate settlement, training, 24h pairing, expiry, daily cap, guest accounts, free cancel before deployment and surrender after it",
  );
} finally {
  Date.now = realNow;
  sqlite.close();
}
