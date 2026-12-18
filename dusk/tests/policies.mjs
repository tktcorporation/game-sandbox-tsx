import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { lineClear } from "../combat.js";
import { districts } from "../districts.js";
import { raid } from "../raid.js";
import { tick } from "../sim.js";
import { equip } from "../training.js";
import { problem, settle } from "../base.js";
import { paths } from "./map.mjs";

const [, west, east] = paths;
const seeds = [17, 42, 83];
const plans = [
  { id: "idle", fixed: {} },
  { id: "forward", fixed: { KeyW: true } },
  { id: "forwardFire", fixed: { KeyW: true, Fire: true } },
  { id: "dash", rush: true },
  { id: "center", entry: 0 },
  { id: "west", entry: 1 },
  { id: "east", entry: 2 },
  { id: "A", entry: 1, relay: "a" },
  { id: "B", entry: 2, relay: "b" },
  { id: "AB", entry: 1, relay: "ab", path: [...west.slice(0, 8), [22, -11], ...east] },
  { id: "sweep", entry: 0, range: 34 },
  { id: "recover", entry: 0, recover: true },
];
const distance = (p, [x, z]) => Math.hypot(p.x - x, p.z - z);
const bearing = (p, [x, z]) => Math.atan2(p.x - x, p.z - z);

function scan(g, range) {
  const p = g.p;
  const eye = { x: p.x, y: p.y + p.eye, z: p.z };
  let target;
  for (const e of g.enemies) {
    if (e.hp <= 0 || e.state === "disabled") continue;
    const d = distance(p, [e.x, e.z]);
    if (d < range && lineClear(eye, { x: e.x, y: e.y + e.h * 0.62, z: e.z }, g.boxes)) {
      target = e;
      range = d;
    }
  }
  return target;
}

function attempt(district, plan, level, index) {
  const seed = seeds[index];
  const entry = plan.entry ?? index;
  const route = [...(plan.path ?? paths[entry])];
  const g = raid(district.specs, entry),
    p = g.p;
  equip(p, { dash: level, med: level, shield: level });
  p.shake = 0.7;
  p.assist = 0;
  let step = 0,
    target,
    react,
    withdraw,
    delay = 0,
    retreated = false;
  const phase = seed * 0.7;
  while (!g.end) {
    assert(++step <= 18001);
    if (plan.fixed) {
      tick(g, plan.fixed);
      continue;
    }
    const keys = {};
    if (plan.recover && !retreated && p.taken >= 20 && !g.reached) {
      // Walk back along the most recent 2.5 s of this run. Follow the same trail back in.
      const trail = g.path.slice(-5);
      withdraw = [...trail].reverse();
      route.unshift(...trail);
      delay = g.t + 9;
      retreated = true;
      target = null;
    }
    if (g.t < delay) {
      while (withdraw.length && distance(p, withdraw[0]) < 0.65) withdraw.shift();
      if (withdraw.length) {
        p.yaw = bearing(p, withdraw[0]);
        keys.KeyW = true;
      }
      keys.KeyE = true;
      tick(g, keys);
      continue;
    }
    if (!plan.rush && step % 6 === 1) {
      const next = scan(g, plan.range ?? 19);
      if (target !== next) react = g.t + 0.25 + 0.045 * Math.cos(phase);
      target = next;
    }
    if (target) {
      const pos = [target.x, target.z];
      p.yaw = bearing(p, pos) + 0.033 * Math.sin(17 * g.t + phase);
      p.pitch =
        Math.atan2(target.y + target.h * 0.62 - p.y - p.eye, distance(p, pos)) +
        0.021 * Math.cos(9 * g.t + phase);
      keys.Fire = g.t >= react;
      keys.Aim = true;
    } else if (route.length) {
      const goal = route[0],
        d = distance(p, goal);
      if (d < 0.7) {
        const site = goal[1] === 0 ? (goal[0] === -22 ? "a" : "b") : null;
        if (!site || !plan.relay?.includes(site) || g[site]) route.shift();
      } else {
        p.yaw = bearing(p, goal);
        p.pitch = 0;
        keys.KeyW = keys.ShiftLeft = true;
        keys.KeyQ = plan.rush && !p.cool && d > 6;
      }
    }
    tick(g, keys);
  }
  const db = { credits: 0, records: [], victories: {} };
  const r = settle(db, g, district);
  assert.equal(db.credits, r.reward);
  if (plan.fixed) assert(!r.win, district.key + " " + plan.id);
  return {
    district: district.key,
    name: district.name,
    policy: plan.id,
    entry,
    level,
    seed,
    win: +r.win,
    seconds: +g.t.toFixed(3),
    damage: +p.taken.toFixed(2),
    shots: p.shots || 0,
    hits: p.hits || 0,
    accuracy_pct: p.shots ? +((100 * p.hits) / p.shots).toFixed(2) : "",
    kills: r.kills,
    reach: +g.reached,
    A: +g.a,
    B: +g.b,
    CR: r.reward,
    retreated: +retreated,
    med_used: +!p.med,
    end: g.end,
  };
}

if (!isMainThread) {
  Object.defineProperty(globalThis, "localStorage", { value: { setItem() {} } });
  const rows = [];
  for (const d of districts) {
    assert.equal(problem(d.specs), "");
    for (const level of [0, 2]) for (const plan of plans) rows.push(attempt(d, plan, level, workerData));
  }
  parentPort.postMessage(rows);
} else {
  assert.equal(districts.length, 12);
  const jobs = seeds.map(
    (_, workerData) =>
      new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData });
        worker.once("message", resolve);
        worker.once("error", reject);
      }),
  );
  const rows = (await Promise.all(jobs)).flat();
  assert.equal(rows.length, districts.length * plans.length * 2 * seeds.length);
  const csv =
    [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((a) => a.join(",")).join("\n") + "\n";
  writeFileSync(new URL("../evidence/policies.csv", import.meta.url), csv);
  const summary = [];
  const sum = (a, k) => a.reduce((n, r) => n + r[k], 0);
  for (const d of districts)
    for (const level of [0, 2]) {
      const set = rows.filter((r) => r.district === d.key && r.level === level);
      const best = plans
        .map(({ id }) => {
          const group = set.filter((r) => r.policy === id);
          return [id, sum(group, "win"), sum(group, "damage"), sum(group, "seconds")];
        })
        .sort((a, b) => b[1] - a[1] || a[2] - b[2] || a[3] - b[3]);
      summary.push(best[0][0]);
      console.log(d.name, level, best[0], "wins", sum(set, "win"));
    }
  assert(new Set(summary).size > 1, "One policy led across all districts");
  for (const { id } of plans)
    for (const level of [0, 2]) {
      const a = rows.filter((r) => r.policy === id && r.level === level);
      const n = a.length;
      const pct = (k) => ((100 * sum(a, k)) / n).toFixed(1);
      const seconds = a.map((r) => r.seconds).sort((a, b) => a - b);
      console.log(
        "|" +
          [
            id,
            level,
            n,
            pct("win"),
            ((seconds[n / 2 - 1] + seconds[n / 2]) / 2).toFixed(1),
            (sum(a, "damage") / n).toFixed(1),
            sum(a, "shots") ? ((100 * sum(a, "hits")) / sum(a, "shots")).toFixed(1) : "—",
            (sum(a, "kills") / n).toFixed(1),
            pct("reach"),
            pct("A"),
            pct("B"),
            (sum(a, "CR") / n).toFixed(1),
          ].join("|") +
          "|",
      );
    }
}
