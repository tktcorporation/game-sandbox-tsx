// The run with gates: whether a part shows as soon as it is picked, in every fight, and whether the two
// gates lead to fights that go differently.
import assert from "node:assert/strict";
import { fit, forms } from "../forms.js";
import { fights, journey } from "../journey.js";
import { tick } from "../sim.js";
import { hand } from "./hand.mjs";

const seeds = [0, 1, 2, 3, 4, 5];
const standing = (g) => g.enemies.some((e) => e.hp > 0);
// One fight of the run with one part or none, the player's hull endless so that its cost can be read.
function stage(form, at) {
  const g = journey(0);
  while (g.wave < at) {
    while (!g.gates) {
      for (const e of g.enemies) e.hp = 0;
      tick(g, {});
    }
    Object.assign(g.p, { x: g.gates[0].x, z: g.gates[0].z, y: 0, vx: 0, vz: 0 });
    tick(g, {});
    Object.assign(g.p, { forms: [], crew: undefined });
  }
  if (form) fit(g.p, form);
  g.p.hp = 1e5;
  return g;
}
// The moment a part is seen to do its own thing, past the look of the shot itself.
const own = { split: ["ray"], lance: ["through"], arc: ["arc"], blast: ["stick", "blast"], frost: ["chill", "freeze"], thief: ["crew", "steal"] };
const extra = ["ray", "lance", "arc", "blast", "crew"];
export function look(form, at) {
  const sum = { 発動: 0, 出た戦い: 0, 最初: 0, 狙わない敵にも: 0, 秒: 0, 被害: 0 };
  let part = 0,
    all = 0;
  for (const seed of seeds) {
    const g = stage(form, at),
      from = g.t;
    let first = null;
    const others = new Set();
    let aimed;
    hand(g, {
      seed,
      limit: g.t + 60,
      until: (g) => !standing(g),
      on(kind, data) {
        if (kind === "hit") (all += data.damage), (aimed = data.enemy);
        if (extra.includes(kind)) (part += data.damage), (all += data.damage);
        if (own[form]?.includes(kind)) {
          sum.発動++;
          first ??= g.t - from;
          if (data.enemy !== aimed || data.to?.length) others.add(data.enemy);
        }
      },
    });
    assert(!standing(g), "the fight can be won");
    if (first != null) (sum.出た戦い++, (sum.最初 += first));
    sum.狙わない敵にも += +(others.size > 0);
    sum.秒 += g.log[at].time;
    sum.被害 += g.log[at].taken;
  }
  const n = seeds.length;
  return { 発動: Math.round(sum.発動 / n), 出た戦い: sum.出た戦い, "最初 秒": +(sum.最初 / Math.max(1, sum.出た戦い)).toFixed(1), 狙わない敵にも: sum.狙わない敵にも, "部品の分 %": Math.round((100 * part) / all), 秒: +(sum.秒 / n).toFixed(1), 被害: Math.round(sum.被害 / n) };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  // The rules of the gates: two each time, seen together, every part once a run, the same fights for all.
  let seen = 0,
    opened = 0;
  for (let seed = 0; seed < 40; seed++) {
    const g = journey(seed);
    const met = new Set();
    let gates = null;
    for (let n = 0; n < 60000 && !g.end; n++) {
      if (g.log[g.wave].time > 0.5) for (const e of g.enemies) e.hp = 0;
      if (g.gates && gates !== g.gates) {
        gates = g.gates;
        assert.equal(gates.length, 2);
        for (const q of gates) assert(!met.has(q.form)), met.add(q.form);
        assert(Math.hypot(gates[0].x - gates[1].x, gates[0].z - gates[1].z) >= 2.8, "gates apart");
        opened++;
        seen += +gates.every((q) => {
          const a = Math.atan2(g.p.x - q.x, g.p.z - q.z) - g.p.yaw;
          return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.75;
        });
      }
      const to = g.gates?.[seed % 2];
      if (to) g.p.yaw = Math.atan2(g.p.x - to.x, g.p.z - to.z);
      tick(g, { KeyW: !!to });
    }
    assert(g.end === "win" && g.p.forms.length === 3 && met.size === 6, "every gate can be walked to");
    assert.deepEqual(g.log.map((l) => l.types), fights.map((f) => f.types));
  }
  assert(seen >= 0.9 * opened, "both gates are on the screen as they open");

  const t = {};
  for (const at of [1, 2])
    for (const k of [null, ...Object.keys(forms)]) {
      const row = (t[`${at + 1}戦目 ${k ? forms[k].name : "部品なし"}`] = look(k, at));
      if (!k) continue;
      assert.equal(row.出た戦い, seeds.length, k + " shows in every fight");
      assert(row["最初 秒"] < 4, k + " shows from the start of it");
    }
  console.table(t);

  const rows = Array.from({ length: 30 }, (_, seed) => {
    const g = journey(seed);
    hand(g, { seed, limit: 240, pick: (g) => g.gates[Math.floor(g.t * 10) % 2] });
    return { won: g.end === "win", time: g.t, gap: g.log.reduce((s, l) => s + (l.gap || 0), 0) };
  });
  const time = rows.reduce((s, r) => s + r.time, 0),
    walk = rows.reduce((s, r) => s + r.gap, 0);
  console.log(`通し: ${rows.filter((r) => r.won).length}/${rows.length} 勝, ${Math.round(time / rows.length)} 秒, 門まで ${Math.round((100 * walk) / time)} %`);
  assert(walk / time <= 0.15, "little of a run is walking");
  console.log("journey: every part shows in the fight after its gate");
}
