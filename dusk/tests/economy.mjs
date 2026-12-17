// From dusk/ run node --import tsx tests/economy.mjs [--write]
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { raids } from "../../worker/raids.ts";
import { load, settle } from "../base.js";
import { train, courses } from "../training.js";
import { districts } from "../districts.js";
import { recommend } from "../league.js";
import { raid } from "../raid.js";
import { tick } from "../sim.js";
import { capture, checkpoint } from "../replay.js";

globalThis.localStorage = { getItem: () => null, setItem() {} };
const sqlite = new DatabaseSync(":memory:");
for (const name of ["0007_dusk.sql", "0008_dusk_raids.sql", "0009_dusk_deploys.sql"]) {
  sqlite.exec(readFileSync(new URL("../../migrations/" + name, import.meta.url), "utf8"));
}
const db = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    let args = [];
    return {
      bind(...params) { args = params; return this; },
      all() { return { results: stmt.all(...args) }; },
      run() { return stmt.run(...args); },
    };
  },
};
let seq = 0;
const key = () => "00000000-0000-4000-8000-" + String(++seq).padStart(12, "0");
const now = Date.UTC(2026, 0, 1, 12);
const realNow = Date.now;
Date.now = () => now;
const specs = [{ type: "Anchor", x: -22, z: 12, level: 1, yaw: Math.PI, patrol: 0 }];

// A fixed uncontested route isolates prices and scoring. Stop on first
// entry for the loss, or wait out capture for the win.
function record() {
  const g = raid(specs);
  let loss;
  const step = (keys) => {
    capture(g, keys);
    tick(g, keys);
    checkpoint(g);
    if (g.reached && !loss) loss = structuredClone(g.tape);
  };
  for (const [x, z] of [[3, 14], [3, 6], [-0.5, 3], [-0.5, -12], [3, -15], [3, -22], [0, -30]]) {
    while (Math.hypot(g.p.x - x, g.p.z - z) > 0.35) {
      assert(!g.end && g.t < 30);
      g.p.yaw = Math.atan2(g.p.x - x, g.p.z - z);
      step({ KeyW: true, ShiftLeft: true });
    }
  }
  while (!g.end) step({});
  assert.equal(g.end, "win");
  assert(loss);
  return { loss, win: g.tape };
}
const tapes = record();
const empty = { v: 1, ticks: 0, frames: [] };
function outcome(win, time, kills = 0, relays = 0) {
  return {
    p: { kills }, reached: time > 0, t: time, end: win ? "win" : "撤退",
    enemies: [], core: Number(win), a: relays > 0, b: relays > 1,
  };
}
for (const [g, expected] of [
  [outcome(true, 65, 2), 188], [outcome(true, 90, 4, 2), 235],
  [outcome(true, 90, 6, 2), 235], [outcome(false, 60, 2, 1), 65],
  [outcome(false, 0), 0],
]) assert.equal(settle(load(), g, districts[0]).reward, expected);

async function trial(mode, rate) {
  const local = load(), player = key(), same = key();
  const verified = mode === "格上対人" || mode === "同一撤退";
  async function server(action, body = {}, expected = 200) {
    const res = await raids(action, db, player, body);
    const data = await res.json();
    assert.equal(res.status, expected, action + JSON.stringify(data));
    return data;
  }
  const queue = [1, 2].flatMap(level => courses.map(c => ({
    skill: c.key, level, cost: c.prices[level - 1],
  })));
  let count = 0, wallet = verified ? await server("account") : local, gross = 0, spent = 0;
  let wins = 0, firstBuy = null;
  async function buy(round) {
    while (queue[count] && wallet.credits >= queue[count].cost) {
      const { skill, level, cost } = queue[count++];
      if (verified) wallet = await server("train", { raid: key(), skill, level });
      else assert(train(wallet, skill));
      spent += cost;
      if (round && !firstBuy) firstBuy = round;
    }
  }
  await buy(0);
  assert.equal(count, 2);
  for (let i = 1; i <= 30; i++) {
    const win = mode !== "同一撤退" && Math.floor(i * rate / 100) > Math.floor((i - 1) * rate / 100);
    wins += Number(win);
    const tape = mode === "同一撤退" ? empty : win ? tapes.win : tapes.loss;
    if (verified) {
      const id = mode === "同一撤退" ? same : key();
      const pairing = { id, raid: key(), version: 1, entry: 0 };
      if (i > 1 && mode === "同一撤退") {
        await server("begin", pairing, 409);
        assert.equal(settle(local, outcome(false, 0), { id, specs, test: true }).reward, 0);
        continue;
      }
      sqlite.prepare("INSERT INTO dusk_bases VALUES (?,?,?,?)").run(id, 1, JSON.stringify(specs), now);
      if (mode === "格上対人") {
        // Seed only the target's starting rating, exactly 101 above the attacker.
        sqlite.prepare(`INSERT INTO dusk_raids
          (raid,attacker,defender,version,entry,training,started,rules,state,delta)
          VALUES (?,?,?,1,0,'{}',?,1,'done',?)`).run(key(), key(), id, now, 1000 - wallet.attack - 101);
      }
      await server("begin", pairing);
      await server("deploy", pairing);
      const receipt = await server("verify", { raid: pairing.raid, tape, retreat: !win });
      assert.equal(receipt.record.win, win);
      assert.equal(receipt.reward, win ? Math.round(225 - tape.ticks / 240) : tape.ticks ? 25 : 0);
      gross += receipt.reward;
      wallet = await server("account");
    } else {
      const target = mode === "初級周回" ? districts[0] : recommend(local, districts);
      gross += settle(local, outcome(win, tape.ticks / 120), target).reward;
    }
    await buy(i);
    assert.equal(wallet.credits, 300 + gross - spent);
  }
  if (mode === "同一撤退") assert.equal(wallet.battles, 1);
  else assert.equal(wins, 30 * rate / 100);
  const remaining = queue[count];
  const nextLoss = mode === "同一撤退" ? 0 : verified ? 25 :
    settle(structuredClone(local), outcome(false, 9), mode === "初級周回" ? districts[0] : recommend(local, districts)).reward;
  const wait = !remaining ? "完了" : !nextLoss ? "到達不可" : Math.ceil((remaining.cost - wallet.credits) / nextLoss);
  return [mode, rate + "%", wins, gross, count, firstBuy ?? "なし", wallet.credits - 300, wallet.credits, wait];
}

try {
  const rows = [];
  for (const mode of ["同一撤退", "初級周回", "未攻略優先", "格上対人"]) {
    for (const rate of mode === "同一撤退" ? [0] : [20, 50, 80]) rows.push(await trial(mode, rate));
  }
  const report = `# 30戦の収支試算

再現は dusk ディレクトリで \`node --import tsx tests/economy.mjs\`。表を更新する場合は \`--write\` を付ける。

|行動|仮定勝率|勝数|獲得CR|購入回数|初の追加購入（戦目）|純増CR|残高CR|次の購入までの敗北数|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
${rows.map(r => "|" + r.join("|") + "|").join("\n")}

勝率20%では初級周回の訓練購入は初期分込みで ${rows[1][4]} 回に留まる。同じ勝数で未攻略を優先すると獲得額が ${rows[4][3]-rows[1][3]} CR増え、訓練を ${rows[4][4]} 回購入できる。格上対人では勝利6回の追加報酬が計150 CRになる。勝率80%では未攻略拠点を使い切るため、後半のAI戦では突破済みの減額が効く。

## 条件と読み方

- 全行で別の新規アカウントを使い、初期300 CRで機動・治療を1段階ずつ購入。以後、シールドの1段階、機動・治療・シールドの2段階を順番に即時購入する。購入回数は初期2回を含み、初の追加購入（戦目）は3回目を購入した試合番号。純増は獲得額から初期購入を含む全支出を引いた額。最後の列は現在の敗北単価で残りの不足分を割り、切り上げた値。
- 勝数は各試合終了時の試合数×仮定勝率を切り捨てて配分。同一撤退だけは20・50・80%のいずれの仮定でも自ら撤退するため実効勝率0%となり、1行に集約した。24時間内の同じ相手への即時撤退を想定し、正式な敗北1戦と練習29戦に分かれる。練習は無報酬。ほかの敗北はコア到達直後の撤退で、通常25 CR。
- 対人はローカルSQLiteと実際のWorker精算関数を使い、固定経路の入力を再生して判定。毎回別の相手を用意し、過去のレート差分だけを与えて格上の境界となる自分より101点高い状態を作る。勝利に25 CRを追加。防衛側収入は含めない。
- AIは同じ成果と経過時間を仮定し、実際の推薦・精算・訓練処理を使用。未攻略優先は12拠点を突破した後は再戦になる。突破済みは敗北も含めて獲得額35%。AIと対人の残高は合算しない。
- 固定経路は中央を走り、中継・撃破なしで ${(tapes.win.ticks / 120).toFixed(2)} 秒で勝利。比較を揃えるため、防衛機が経路を妨害しない配置にしている。実際の人間の勝率や攻略速度、購入による上達、対戦相手の供給量を推定する試験ではない。

## 確認点

通常報酬で65秒・撃破2・直行成功は188 CR、90秒・撃破4・両中継成功は235 CR。前者は毎分約174 CR、後者は約157 CR。撃破6でも後者は235 CRのまま。中継1・撃破2・コア到達後の敗北は65 CR。これらを実行時にも検査する。価格と報酬は未変更。
`;
  if (process.argv.includes("--write")) writeFileSync(new URL("economy.md", import.meta.url), report);
  else assert.equal(readFileSync(new URL("economy.md", import.meta.url), "utf8"), report);
  console.table(rows);
} finally {
  Date.now = realNow;
  sqlite.close();
}
