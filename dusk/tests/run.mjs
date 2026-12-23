// The run with gates: whether the ground a fight is on and the part picked before it change what the
// fight costs, and whether a run can be finished.
import assert from "node:assert/strict";
import { places, expedition } from "../run.js";
import { mods } from "../mods.js";
import { tick } from "../sim.js";
import { hand } from "./hand.mjs";

const seeds = [0, 1, 2, 3, 4, 5];
const mean = (rows, k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
const pads = { castle: { x: -4, z: -10, yaw: Math.PI / 2 }, works: { x: 6, z: -6, yaw: -Math.PI / 2 } };
// One fight on one ground with the parts given, the hull endless so that its cost can be read.
export function stage(place, types, parts, up) {
  const g = expedition(0);
  while (!g.gates) {
    for (const e of g.enemies) e.hp = 0;
    tick(g, {});
  }
  Object.assign(g.gates[0], { place, types });
  Object.assign(g.p, { x: g.gates[0].x, z: g.gates[0].z, vx: 0, vz: 0 });
  tick(g, {});
  g.p.mods = [...parts];
  g.p.hp = 1e5;
  if (up) {
    // The pad's own flight, as a player takes it.
    Object.assign(g.p, pads[place]);
    const t = g.t;
    while (g.t < t + 1.22) tick(g, { Space: g.t < t + 0.02, KeyW: true });
  }
  return g;
}
export function cost(place, types, parts = [], { up = false, ...how } = {}) {
  const rows = seeds.map((seed) => {
    const g = stage(place, types, parts, up);
    hand(g, { seed, ...how, until: (g) => !g.enemies.some((e) => e.hp > 0), limit: g.t + 60 });
    return { time: g.log[1].time, taken: g.log[1].taken, won: +!g.enemies.some((e) => e.hp > 0) };
  });
  return { 秒: +mean(rows, "time").toFixed(1), 被害: Math.round(mean(rows, "taken")), 倒した: rows.filter((r) => r.won).length };
}
// A whole run, by how the gates are chosen.
const wish = (list) => (g) => [...g.gates].sort((a, b) => list.indexOf(a.mod) - list.indexOf(b.mod))[0];
export function runs(name, { bare = false, ...how } = {}, count = 24) {
  const rows = Array.from({ length: count }, (_, seed) => {
    const g = expedition(seed);
    // Gates without their parts, to read what the parts are worth.
    if (bare) g.p.mods = Object.assign([], { push() {} });
    hand(g, { seed, limit: 240, ...how });
    return { won: g.end === "win", time: g.t, gap: g.log.reduce((sum, l) => sum + (l.gap || 0), 0), wave: g.wave };
  });
  const time = mean(rows, "time");
  const row = { 勝: rows.filter((r) => r.won).length, 秒: Math.round(time), "門まで %": Math.round((100 * mean(rows, "gap")) / time), 負けた戦い: rows.filter((r) => !r.won).map((r) => r.wave + 1).join(" ") };
  return [name, row];
}
if (import.meta.url === `file://${process.argv[1]}`) {
  // The rules of the gates: two each time, never the same part or place twice, all of it from the seed.
  for (let seed = 0; seed < 40; seed++) {
    const g = expedition(seed);
    const seen = [];
    for (let n = 0; n < 60000 && !g.end; n++) {
      if (g.log[g.wave].time > 0.5) for (const e of g.enemies) e.hp = 0;
      if (g.gates && seen.at(-1) !== g.gates) {
        seen.push(g.gates);
        const [a, b] = g.gates;
        assert.equal(g.gates.length, 2);
        assert(a.mod !== b.mod && a.place !== b.place && a.place !== g.place && b.place !== g.place);
        assert(!g.p.mods.includes(a.mod) && !g.p.mods.includes(b.mod));
        assert(Math.hypot(a.x - b.x, a.z - b.z) >= 3.5, "gates apart");
      }
      const to = g.gates?.[seed % 2];
      if (to) g.p.yaw = Math.atan2(g.p.x - to.x, g.p.z - to.z);
      tick(g, { KeyW: !!to });
    }
    assert(g.end === "win" && seen.length === 3 && g.p.mods.length === 3, "every gate can be walked to");
  }

  // The same mix costs another price on another ground, and the ground decides what a part is worth.
  const pair = ["Bastion", "Sentinel"],
    menders = ["Sentinel", "Sentinel", "Wisp"];
  const t = {};
  for (const [name, types] of [["盾役+撃ち手", pair], ["撃ち手2+修理機", menders]]) {
    for (const place of Object.keys(places)) t[name + " " + places[place].name] = cost(place, types);
    t[name + " 山城の上"] = cost("castle", types, [], { up: true });
    t[name + " 山城の上+" + mods.high.name] = cost("castle", types, ["high"], { up: true });
    t[name + " 夕凪町 近く"] = cost("town", types, [], { close: true });
    t[name + " 夕凪町 近く+" + mods.near.name] = cost("town", types, ["near"], { close: true });
    for (const k of ["pierce", "shock", "burst"]) t[name + " 夕凪町+" + mods[k].name] = cost("town", types, [k]);
  }
  console.table(t);
  assert(t["盾役+撃ち手 山城の上"].被害 > t["盾役+撃ち手 山城"].被害, "the upper walk alone is no gift");
  assert(t["盾役+撃ち手 山城の上+" + mods.high.name].秒 < 0.8 * t["盾役+撃ち手 山城の上"].秒, "with its part it is quick");

  const whole = Object.fromEntries([
    runs("部品なし", { bare: true }),
    runs("くじ", { pick: (g) => g.gates[Math.floor(g.t * 10) % 2] }),
    runs("戦い方に合う部品", { pick: wish(["burst", "drain", "shock", "pierce", "near", "high"]) }),
    runs("合わない部品", { pick: wish(["high", "near", "pierce", "shock", "drain", "burst"]) }),
  ]);
  console.table(whole);
  assert(whole["戦い方に合う部品"].勝 >= whole["合わない部品"].勝 + 3, "the choice at the gates decides runs");
  assert(whole["部品なし"].勝 < whole["くじ"].勝);
  assert(whole["くじ"]["門まで %"] <= 15, "little of a run is walking");
  console.log("run: the place, the mix and the part change what a fight costs");
}
