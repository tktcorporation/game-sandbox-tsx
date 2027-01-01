import assert from "node:assert/strict";
import { districts } from "../districts.js";
import { chosen, picks, rotation } from "../match.js";
import { prize } from "../league.js";

const db = { records: [], recent: [], victories: {} };
const people = Array.from({ length: 12 }, (_, i) => ({
  id: "author" + i,
  name: "区画 " + i,
  version: 1,
  specs: districts[i].specs,
}));
const cleared = { ...db, victories: Object.fromEntries(districts.map((d) => [d.key, prize(d)])) };
const ids = (rows) => rows.map(({ target }) => target.id || target.key);

for (const n of [0, 1, 2, 3, 12]) {
  const targets = [...districts, ...people.slice(0, n)];
  const snapshot = structuredClone(targets);
  const rows = picks(db, targets);
  assert.equal(rows.length, 3);
  assert.equal(new Set(ids(rows)).size, 3);
  assert.equal(rows.filter((r) => r.target.id).length, Math.min(n, 3));
  if (n) assert(rows[0].target.id);
  assert(rows.every((r) => targets.includes(r.target) && r.hint && r.label));
  assert(rows.every((r) => r.target.id || r.target.tier === 0));
  assert.deepEqual(targets, snapshot);
}
assert.equal(picks(db, districts)[0].target, districts[0]);
assert.equal(picks(cleared, districts).length, 3);
assert.equal(picks(cleared, [...districts, people[0]])[0].target, people[0]);
assert.equal(picks(db, [people[0]]).length, 1);
assert.equal(picks(db, []).length, 0);

const current = { ...people[0], version: 4 };
const hidden = { ...current, published: false, version: 5 };
assert.deepEqual(
  picks(db, [current, people[0]]).map((r) => r.target),
  [current],
);
assert.deepEqual(picks(db, [people[0], current, hidden]), []);
assert.deepEqual(picks({ ...db, publicId: current.id }, [current]), []);
for (const bad of [
  { version: 0 },
  { private: true },
  { self: true },
  { test: true },
  { mapVersion: 2 },
  { specs: null },
  { specs: [] },
  { specs: [null] },
  { specs: [{ type: "?" }] },
  { specs: [{ ...current.specs[0], x: 1000 }] },
]) {
  assert.deepEqual(picks(db, [{ ...current, ...bad }]), []);
}
const recent = { ...db, recent: people.slice(0, 3).map((t) => t.id) };
const replacements = picks(recent, [...districts, ...people.slice(0, 3), current]);
assert(replacements.every((r) => !r.target.id));
assert(
  picks(db, [...people.slice(0, 2), { ...current, id: "practice", practice: true }, ...districts]).every(
    (r) => !r.target.practice,
  ),
);

const seen = [];
for (let round = 0; round < 3; round++) {
  const next = ids(picks(db, [...districts, ...people], seen));
  assert(next.every((id) => !seen.includes(id)));
  seen.push(...next);
}
assert(ids(picks(db, people, seen)).every((id) => !seen.slice(-6).includes(id)));
const aisle = picks(db, [...districts, ...people.slice(0, 3)]);
assert(picks(db, [...districts, ...people.slice(0, 3)], ids(aisle)).every((r) => !r.target.id));

// Same cost and formation, mirrored side. Only the fleet distribution differs.
// A larger roster with identical *proportions* should not outrank the mirror.
const patrol = (id, x, n = 1) => ({
  ...current,
  id,
  specs: Array.from({ length: n }, (_, i) => ({
    type: "Sentinel",
    x,
    z: -9 - 2 * i,
    patrol: 1,
    level: 1,
    yaw: Math.PI,
  })),
});
const west = patrol("west", -22);
const layouts = [west, patrol("east", 22), patrol("double", -22, 2), patrol("triple", -22, 3)];
const prior = { win: false, entry: 2, specs: west.specs };
const record = { ...db, records: [prior] };
const [match, challenge, alternate] = picks(record, layouts);
assert.equal(match.target, west);
assert.equal(challenge.target.id, "triple");
assert.equal(alternate.target.id, "east");
assert.match(alternate.hint, /東/);
// A full change of core share outranks moving the same cost from centre
// to west (mean absolute lane difference 2/3) or changing type (2/5).
const middle = patrol("middle", 0);
const core = patrol("core", 0);
core.specs[0].z = -30;
const flight = patrol("flight", 0);
flight.specs[0].type = "Wisp";
const central = { ...db, records: [{ ...prior, specs: middle.specs }] };
const coreSlot = picks(central, [west, core, flight])[2];
assert.equal(coreSlot.target, core);
assert.match(coreSlot.hint, /コア周辺/);
const flightSlot = picks(central, [middle, patrol("pair", 0, 2), flight])[2];
assert.equal(flightSlot.target, flight);
assert.match(flightSlot.hint, /偵察機/);
const streak = { ...record, records: [prior, { win: true, test: true }, prior, prior] };
const restart = picks(streak, [...districts, ...people]);
assert.equal(restart[0].label, "立て直し");
assert.equal(restart[0].target.tier, 0);
assert(restart.slice(1).every((r) => r.target.id));
assert.deepEqual(db, { records: [], recent: [], victories: {} });
console.log(
  "Match slots, player rotation, recent authors, duplicate revisions, eligibility and recovery passed",
);

// The attack rating comes from the server, not the legacy local rating.
// The provisional period affects how the UI displays it, not eligibility.
const account = { ...record, attack: 1234, battles: 8, rating: 900 };
const rated = (t, gap) => ({ ...t, rating: account.attack + gap });
const peer = rated(west, -100);
const hard = rated(layouts[2], 250);
const different = rated(layouts[1], 150);
const near = rated(layouts[3], -145);
const options = [...districts, near, different, peer, hard];
for (const battles of [0, 4, 5, 24]) {
  const rows = picks({ ...account, battles }, options);
  assert.deepEqual(
    rows.map((r) => r.label),
    ["同格", "挑戦", "別の守り方"],
  );
  assert.deepEqual(
    rows.map((r) => r.target),
    [peer, hard, different],
  );
  assert.match(rows[2].hint, /東/);
}
const edgeCases = picks(account, [rated(west, 100), rated(layouts[1], 101), rated(layouts[2], -150)]);
assert.deepEqual(
  edgeCases.map((r) => r.target.rating - account.attack),
  [100, 101, -150],
);
const wide = picks(account, [...districts, rated(west, -200), rated(layouts[1], 190)]);
assert.equal(wide[0].target.id, west.id);
assert.equal(wide[1].label, "挑戦");
assert(!wide[2].target.id);
assert(picks(account, [...districts, rated(west, -201), rated(layouts[1], 251)]).every((r) => !r.target.id));
assert.equal(picks(account, [...options, rated(people[7], 8)])[0].target.id, people[7].id);
const recovery = { ...account, records: streak.records };
const back = picks(recovery, [...options, rated(people[8], 0)]);
assert.equal(back[0].label, "立て直し");
assert.equal(back[0].target, peer);
assert.equal(back[1].target, hard);
assert.equal(picks(recovery, [...districts, rated(west, -49), hard])[0].target.tier, 0);
assert.equal(picks(account, [...districts, west])[0].target, west);
assert.equal(picks(record, options).filter((r) => r.target.id).length, 3);
const next = picks(account, options, ids(picks(account, options)));
assert.deepEqual(
  ids(next).filter((id) => !id.startsWith("ai-")),
  [near.id],
);
console.log("Peer, stretch, variety, provisional ratings, widened range, recovery and cost fallback passed");

// Do not consume a rare challenge as the peer or strand the only contrasting layout.
const overlap = picks(account, [
  ...districts,
  rated(west, -190),
  rated(layouts[1], 120),
  rated(layouts[3], 230),
]);
assert.deepEqual(
  overlap.map((r) => r.target.rating - account.attack),
  [-190, 230, 120],
);
assert.equal(overlap[2].label, "別の守り方");

// A public base chosen in the league opens even far outside the rating band the three are drawn from.
const far = rated(west, 600);
assert.equal(picks(account, [far]).length, 0);
assert.equal(chosen(account, far)?.target, far);
console.log("League choice outside the rating band passed");

const live = people.map((p, i) => ({ ...p, rating: 1000 + i * 10, practice: false }));
const ratedDB = { ...db, attack: 1000 };
for (const n of [0, 1, 2, 3, 7, 12]) {
  const queue = rotation(ratedDB, [...districts, ...live.slice(0, n)]);
  assert.equal(queue.length, Math.max(n, 3));
  assert.equal(new Set(ids(queue)).size, queue.length);
  assert(queue.slice(0, n).every((r) => r.target.id && !r.target.practice));
}
const only = live[0];
assert.equal(rotation({ ...recent, attack: 1000 }, [only])[0].target.id, only.id);
assert.equal(rotation(db, [{ ...only, practice: true }]).length, 0);
// With every reserve on cooldown the server offers them for practice. Having just met
// all three must not empty that offer, and people stay out of it.
const drilled = districts.slice(0, 3).map((d) => ({
  id: "cpu:" + d.key,
  version: 1,
  specs: d.specs,
  cpu: true,
  rating: 1000,
  practice: true,
}));
const tired = { ...db, recent: drilled.map((t) => t.id) };
assert.deepEqual(new Set(ids(rotation(tired, drilled))), new Set(tired.recent));
assert.equal(rotation(tired, drilled, [], drilled[0].id).length, 2);
assert(rotation(tired, [...drilled, { ...only, practice: true }]).every((r) => r.target.cpu));
// A reserve off cooldown is still offered alone, ahead of any practice.
assert.deepEqual(ids(rotation(tired, [...drilled, { ...drilled[0], id: "cpu:fresh", practice: false }])), ["cpu:fresh"]);
assert(!ids(rotation(db, live, [], only.id)).includes(only.id));
assert.deepEqual(ids(rotation(db, [only, { ...only, version: 3, private: true }])), []);
assert(!ids(rotation(ratedDB, [{ ...only, rating: 1251 }])).length);
console.log("Global rotation, fallback, stale versions, repeat cooldown and expiry passed");

const fill = [0, 1].map((i) => ({ ...districts[i], id: "cpu:ai-" + i, version: 1, cpu: true }));
const mixed = [only, ...fill];
const first = (random) => rotation(ratedDB, mixed, [], undefined, random)[0].target;
assert.equal(first(() => 0).id, only.id);
assert(first(() => 0.99).cpu);
assert.equal(Array.from({ length: 600 }, (_, i) => first(() => i / 600)).filter((t) => !t.cpu).length, 400);
assert(rotation(ratedDB, mixed, [only.id], undefined, () => 0)[0].target.cpu);
console.log("Sparse weighted draw and refresh variety passed");
