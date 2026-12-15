import { paths } from "./map.mjs";
// Deterministic policy comparison, not an estimate of human win probability.
import { problem } from "../base.js";
import { raid, presets } from "../raid.js";
import { tick } from "../sim.js";
import { lineClear } from "../combat.js";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const distance = (p, [x, z]) => Math.hypot(x - p.x, z - p.z);
const point = (p) => [p.x, p.z];
const bearing = (p, [x, z]) => Math.atan2(p.x - x, p.z - z);
function aimAt(g, range) {
  const { p, enemies, boxes } = g;
  const from = { x: p.x, y: p.y + p.eye, z: p.z };
  let found;
  for (const e of enemies) {
    if (e.hp <= 0 || e.state === "disabled") continue;
    const d = distance(p, point(e));
    if (d >= range) continue;
    const y = e.y + e.h * 0.63;
    if (lineClear(from, { x: e.x, y, z: e.z }, boxes)) {
      range = d;
      found = { e, y, d };
    }
  }
  return found;
}
function play(style, layout, entry, path, skill) {
  const g = raid(layout, entry),
    p = g.p;
  let i = 0,
    n = 0,
    withdraw = 0,
    recovered = false,
    lastTarget,
    react = 0,
    target;
  let backup = [];
  const route = path.map((a) => a.slice());
  const phase = skill * 2;
  while (!g.end) {
    assert.ok(n < 20000);
    n++;
    if (style === "A" || style === "B" || style === "C") {
      tick(g, { KeyW: style !== "C", Fire: style === "B" });
      continue;
    }
    // H follows its own previous footsteps for 1.6 s, then waits for regeneration.
    if (style === "H" && !withdraw && !recovered && p.taken >= 20) {
      withdraw = g.t + 10;
      backup = g.path.slice(-5).reverse();
    }
    if (withdraw && g.t >= withdraw) {
      route.splice(i, 0, ...g.path.slice(-25, -20));
      withdraw = 0;
      recovered = true;
    }
    if (withdraw) {
      if (backup.length && distance(p, backup[0]) < 0.7) backup.shift();
      if (backup.length) p.yaw = bearing(p, backup[0]);
      tick(g, { KeyW: !!backup.length, KeyE: true });
      continue;
    }
    let goal = route[i];
    if (goal && distance(p, goal) < 0.8 && (!goal[2] || g[goal[2]])) goal = route[++i];
    if (style !== "D" && n % 6 === 1) target = aimAt(g, style === "F" ? 34 : style === "G" ? 15 : 22);
    if (target?.e !== lastTarget) {
      lastTarget = target?.e;
      react = g.t + 0.16 + 0.11 * skill;
    }
    const keys = {};
    if (target) {
      const { e, y, d } = target;
      keys.Aim = true;
      keys.Fire = g.t > react;
      const err = 0.021 + skill * 0.014;
      p.yaw = bearing(p, point(e)) + Math.sin(16 * g.t + phase) * err;
      p.pitch = Math.atan2(y - p.y - p.eye, d) + Math.cos(10 * g.t + phase) * err * 0.58;
    } else if (goal && distance(p, goal) > 0.6) {
      p.yaw = bearing(p, goal);
      p.pitch = 0;
      keys.KeyW = true;
      keys.ShiftLeft = style === "D" || style === "G";
      keys.KeyQ = style === "D" && !p.cool && distance(p, goal) > 5;
    } else if (!goal && distance(p, [0, -30]) > 3.5) {
      p.yaw = bearing(p, [0, -30]);
      keys.KeyW = true;
    }
    tick(g, keys);
  }
  if (process.env.TRACE)
    console.log(style, entry, g.end, g.t.toFixed(1), g.p.taken, g.p.kills, i, point(p), route[i]);
  return {
    win: +(g.end === "win"),
    time: g.t,
    taken: p.taken,
    accuracy: p.shots ? p.hits / p.shots : 0,
    kills: p.kills,
    reach: +!!g.reached,
    a: +!!g.a,
    b: +!!g.b,
    recovered: +recovered,
  };
}

const [center, west, east] = paths;
const both = [...west.slice(0, 6), [-22, 0, "a"], [-22, -11], [22, -11], [22, 0, "b"], ...east.slice(1)];
const south = [
  ...west.slice(0, 6),
  [-22, 0, "a"],
  [-19, 4],
  [-19, 13],
  [22, 13],
  [22, 0, "b"],
  ...east.slice(1),
];
const justB = [[22, 0, "b"], ...east.slice(1)];
const plans = [
  ["A", "直進"],
  ["B", "直進＋連射"],
  ["C", "静止"],
  ["D", "Q直行"],
  ["E", "両中継", 1, both],
  ["F", "視認敵優先", 0, center],
  ["G", "裏道", 1, west],
  ["G", "屋上", 2, east],
  ["H", "被弾後離脱", 0, center],
  ["E", "南を迂回し両中継", 1, south],
  ["G", "屋上＋B", 2, justB],
];
const rows = [];
function sample(name, layout, [style, label, start, path]) {
  assert.equal(problem(layout), "");
  const group = [0, 1, 2].map((i) => play(style, layout, start ?? i, path ?? paths[i], i));
  const mean = (k) => group.reduce((s, row) => s + row[k], 0) / group.length;
  const pct = (k) => Math.round(mean(k) * 100) + "%";
  const values = [
    pct("win"),
    mean("time").toFixed(1),
    mean("taken").toFixed(1),
    mean("kills").toFixed(1),
    pct("reach"),
    pct("a"),
    pct("b"),
  ];
  values.splice(3, 0, style === "B" || !["A", "C", "D"].includes(style) ? pct("accuracy") : "—");
  rows.push("|" + [style, name, label, ["中央", "西", "東"][start] ?? "各入口", ...values].join("|") + "|");
  console.log(rows.at(-1));
  if (["A", "B", "C"].includes(style)) assert.equal(mean("win"), 0);
}
for (const [i, preset] of presets.entries()) {
  for (const plan of plans) sample(["初級", "標準", "上級"][i], preset, plan);
}
const cluster = presets[1].map((e, i) => {
  const [x, z] = [
    [-3, -31],
    [3, -22],
    [-9, -26],
    [8, -28],
    [0, -30],
    [10, -30],
  ][i];
  return { ...e, x, z, yaw: e.type === "Anchor" ? 2.2 : Math.PI, patrol: 0 };
});
const mono = presets[1]
  .filter((e) => ["Sentinel", "Bastion"].includes(e.type))
  .map((e) => ({ ...e, type: "Sentinel" }));
for (const [label, layout, style] of [
  ["集中", cluster, "I"],
  ["同型", mono, "J"],
  ...[1, 3].map((level) => ["標準Lv" + level, presets[1].map((e) => ({ ...e, level })), "K"]),
]) {
  for (const [, label2, start, path] of [plans[9], plans[5], plans[6], plans[7]])
    sample(label, layout, [style, label2, start, path]);
}
writeFileSync(
  new URL("balance.md", import.meta.url),
  `# 配置と攻略方針の比較

再現は dusk で node tests/balance.mjs を実行。固定120Hzで各行3試行。A〜Dは各入口1回。E以降は同じ経路で反応時間（160、270、380ms）と角度誤差の異なる3条件。時間、被害、撃破数は敗北込みの平均。命中率は試行別の平均。無射撃方針は — 。到達はコア範囲に入った割合。AとBは各中継の制圧率。

移動は既知の経路点、攻撃は遮蔽のない最寄り機を全方向から選び即時に振り向く。予測回避や弾数管理、近距離装備の判断はしない。Eの通常経路は北側の交差点（z=−11）を横断、南迂回は z=13 を横断。Fは34m、Gは15m以内の敵を狙う。Gは走って敵を避ける。Hは20点以上の被害で一度だけ足跡を戻って治療を試みる。Iは標準と同じ編成を広場に集約、JはSentinel 3機、Kは標準の配置で全機のレベルだけ変更。I〜Kは同条件の射程22mで比較。プレイヤーの勝率や楽しさを表すものではない。

|方針|防衛|行動|経路|勝率|秒|被害|命中|撃破|到達|A|B|
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
${rows.join("\n")}

## 再調整
最初は両側のGが初級・標準・上級すべてに18戦18勝。標準は東の駐車場からの出口、上級は西の広場と東の中継に戦力を移し、設備の向きを変更。初期の北横断に加え、南から両中継に回る経路を比較した。編集時と同じ配置制限を全試行で検査。

再試行で標準のGは西3勝、東1勝。上級では突進と遮蔽を再調整すると西経路も3勝できたため、Houndを西の角（−14, −30）へ移動。四巡目の迎撃追加後は、上級で西2勝、東3勝、東B経由3勝。被害平均は西176.3、東179.7、東B経由125.7。照準がセンサーに合った場合は偶然の迎撃が起こるが、リンクを狙う方針は含まない。全3配置のA〜Dで勝利なし。上級でも中央Fの全方向索敵で3勝できる。高速な経路暗記と照準を仮定すると勝利まで約20〜50秒と目標より短く、人間の初見所要時間は別途検証が必要。
`,
);
