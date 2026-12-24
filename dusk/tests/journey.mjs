// The run with gates: whether a part shows as soon as it is picked, in every fight, and whether the two
// gates lead to fights that go differently.
import assert from "node:assert/strict";
import { fit, forms } from "../forms.js";
import { fieldUnit } from "../ai.js";
import { fights, journey, rungs } from "../journey.js";
import { after, choices, fresh, start } from "../kept.js";
import { erupt } from "../cells.js";
import { cell, dismantle, heart, mount, open, wound } from "../parts.js";
import { tick } from "../sim.js";
import { hand } from "./hand.mjs";

const seeds = [0, 1, 2, 3, 4, 5];
const standing = (g) => g.enemies.some((e) => e.hp > 0);
// One fight of the run with one part or none, the player's hull endless so that its cost can be read.
function stage(form, at, opts) {
  const g = journey(0, opts);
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
export function look(form, at, opts, list = seeds) {
  const sum = { 発動: 0, 出た戦い: 0, 最初: 0, 狙わない敵にも: 0, 秒: 0, 被害: 0 };
  let part = 0,
    all = 0;
  for (const seed of list) {
    const g = stage(form, at, opts),
      from = g.t;
    let first = null;
    const others = new Set();
    let aimed;
    hand(g, {
      seed,
      limit: g.t + 90,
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
    assert(list !== seeds || !standing(g), "the fight can be won");
    if (first != null) (sum.出た戦い++, (sum.最初 += first));
    sum.狙わない敵にも += +(others.size > 0);
    sum.秒 += g.log[at].time;
    sum.被害 += g.log[at].taken;
  }
  const n = list.length;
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

  // A cell cannot be hurt shut; shot open it stops its owner, takes a limb off it, and sets off the next.
  {
    const enemies = [0, 3].map((x) => Object.assign(dismantle(fieldUnit({ type: "Sentinel", x, z: 0 })), { shield: 0, clock: 5 }));
    const [a, b] = enemies;
    for (const e of enemies) mount(e, 1);
    const heard = [];
    const g = { t: 5, enemies, p: { forms: [], kills: 0, x: 0, y: 0, z: 9, eye: 1.6 } };
    assert(!open(a));
    Object.assign(a, { big: true, warn: 1, cell: { ...a.cell, state: "open" } });
    assert(heart(a).y > a.h, "over its head");
    wound(a, "cell", a.cell.hp - 1, false);
    assert(a.warn && a.hp === a.full, "not yet");
    wound(a, "cell", 1, false);
    erupt(g, (kind) => heard.push(kind));
    assert(!a.warn && a.lost.length === 1 && a.hp < a.full && b.hp < b.full);
    assert.equal(b.cell.state, "gone", "and the next one with it");
    g.t += cell.fuse;
    erupt(g, (kind) => heard.push(kind));
    erupt(g, (kind) => heard.push(kind));
    assert.equal(heard.filter((k) => k === "erupt").length, 2, "each once");
  }
  // What a run leaves: one of its parts, whatever its end; a win ties one more pair, and no more than there are.
  {
    const log = [{ form: "arc" }, { form: "blast" }, {}];
    const lost = after({ ...fresh, carry: "frost", rung: 1 }, { end: "機能停止", log, carry: "frost" });
    assert.deepEqual([lost.carry, lost.rung], ["blast", 1]);
    assert.deepEqual(choices({ log, carry: "frost" }), ["blast", "arc"]);
    assert.deepEqual(choices({ log: [{}], carry: "frost" }), ["frost"]);
    assert.equal(after({ ...fresh, rung: rungs.length }, { end: "win", log }).rung, rungs.length);
    assert.equal(after({ ...fresh, carry: "arc" }, { end: "機能停止", log: [{}], carry: "arc" }).carry, "arc", "lost at once: it is not taken away");
    assert.deepEqual(start({ ...lost, keep: false }), { cells: true, carry: null, rung: 0 });
    for (const carry of Object.keys(forms)) {
      const g = journey(3, { cells: true, carry, rung: 4 });
      const got = [];
      while (!g.end) {
        if (g.log[g.wave].time > 0.2) for (const e of g.enemies) e.hp = 0;
        if (g.gates) {
          assert(g.gates[0].form !== g.gates[1].form && g.gates.every((q) => q.form && !g.p.forms.includes(q.form)));
          got.push(g.gates[0].form);
          Object.assign(g.p, { x: g.gates[0].x, z: g.gates[0].z, y: 0 });
        }
        tick(g, {});
      }
      assert.equal(new Set([carry, ...got]).size, 4);
    }
  }

  // The last fight asks for more, and which part was picked matters more in it, not less.
  const costs = (opts) => Object.keys(forms).map((k) => look(k, 3, opts, Array.from({ length: 24 }, (_, i) => i / 4)).被害);
  const free = costs({}),
    held = costs({ cells: true });
  const spread = (list) => Math.max(...list) - Math.min(...list);
  const named = (list) => Object.fromEntries(list.map((v, i) => [Object.values(forms)[i].name, v]));
  console.table({ "4戦目 溜め撃ちなし": named(free), "4戦目 溜め撃ちあり": named(held) });
  assert(spread(held) >= spread(free), "the parts differ as much with cells");

  const runs = (name, opts, how = {}) => {
    const rows = Array.from({ length: 30 }, (_, seed) => {
      const g = journey(seed, opts(seed));
      hand(g, { seed, limit: 240, pick: (g) => g.gates[Math.floor(g.t * 10) % 2], ...how });
      return { won: g.end === "win", time: g.t, gap: g.log.reduce((s, l) => s + (l.gap || 0), 0), wave: g.wave };
    });
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
    return [name, { 勝: sum("won"), 秒: Math.round(sum("time") / rows.length), "門まで %": Math.round((100 * sum("gap")) / sum("time")), 負けた戦い: rows.filter((r) => !r.won).map((r) => r.wave + 1).sort().join(" ") }];
  };
  const kinds = Object.keys(forms);
  const whole = Object.fromEntries([
    runs("前の形", () => ({})),
    runs("溜め撃ち", () => ({ cells: true })),
    runs("溜め撃ちを狙わない", () => ({ cells: true }), { pop: false }),
    runs("溜め撃ち＋持ち越し", (s) => ({ cells: true, carry: kinds[s % 6] })),
    runs("溜め撃ち4段＋持ち越し", (s) => ({ cells: true, carry: kinds[s % 6], rung: 4 })),
    runs("持ち越しだけ", (s) => ({ carry: kinds[s % 6] })),
  ]);
  console.table(whole);
  assert(whole["溜め撃ち"].勝 < whole["前の形"].勝 && whole["溜め撃ち"].勝 < whole["溜め撃ち＋持ち越し"].勝);
  assert(whole["溜め撃ちを狙わない"].勝 < whole["溜め撃ち"].勝 - 6, "seeing the cell is what wins");
  assert(Object.values(whole).every((r) => r["門まで %"] <= 15), "little of a run is walking");
  console.log("journey: every part shows in the fight after its gate, and an open cell is what to shoot");
}
