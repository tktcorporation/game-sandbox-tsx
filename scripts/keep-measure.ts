/*
 * KEEP's map measured against its rules (docs/keep/design.md, 測る):
 *   1. no line of sight to the core from anywhere outside the keep (the ground and every box top);
 *   2. each way in walks to the core in at least 140 m;
 *   3. each layer (the outer wall, the keep, the core hall) is entered by at least 3 openings.
 * Walking is a search over a 0.5 m grid of standing places (the ground and box tops): a step up
 * of at most STEP_UP, any drop down; with --mantle also a climb of up to the mantle's reach.
 * Prints a table and exits 1 when a rule fails.  npx tsx scripts/keep-measure.ts [--mantle]
 */
import { BOXES, CORE, ENTRIES, KEEP, LAYERS, WORLD, type Box } from "../src/keep/sim/map";
import { clear, near, STEP_UP } from "../src/keep/sim/geom";
import { MOVE } from "../src/keep/sim/player";
import { duneAt } from "../src/keep/sim/terrain";

const MANTLE = process.argv.includes("--mantle");
const UP = MANTLE ? MOVE.mantleReach : STEP_UP;
const G = 0.5;
const R = MOVE.radius;
const NX = Math.round((WORLD.x1 - WORLD.x0) / G);
const NZ = Math.round((WORLD.z1 - WORLD.z0) / G);
const cx = (i: number) => WORLD.x0 + (i + 0.5) * G;
const cz = (k: number) => WORLD.z0 + (k + 0.5) * G;

const isCore = (b: Box) => b.kind === "core";
let fails = 0;
const fail = (s: string) => {
  fails++;
  console.log(`  ✗ ${s}`);
};

// --- 1. Line of sight ---------------------------------------------------------------------------

const out = (x: number, z: number) => x < KEEP.x0 - 1 || x > KEEP.x1 + 1 || z < KEEP.z0 - 1 || z > KEEP.z1 + 1;
const eyes: [number, number, number][] = [];
for (let x = WORLD.x0 + 1; x < WORLD.x1; x += 2)
  for (let z = WORLD.z0 + 1; z < WORLD.z1; z += 2) {
    if (!out(x, z)) continue;
    const tops = [duneAt(x, z), ...near(x, z, 0).filter((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1).map((b) => b.h)];
    for (const y of new Set(tops)) eyes.push([x, y + 1.6, z]);
  }
const aims: [number, number, number][] = [];
for (const y of [0.3, 1.1, 1.8, CORE.h - 0.1])
  for (const [dx, dz] of [[0, 0], [CORE.r, 0], [-CORE.r, 0], [0, CORE.r], [0, -CORE.r]]) aims.push([CORE.x + dx, y, CORE.z + dz]);
let seen = 0;
let firstSeen = "";
for (const [ex, ey, ez] of eyes)
  for (const [ax, ay, az] of aims)
    if (clear(ex, ey, ez, ax, ay, az, isCore)) {
      seen++;
      if (!firstSeen) firstSeen = `(${ex}, ${ey.toFixed(1)}, ${ez})`;
      break;
    }
console.log(`見通し: 砦の外の目 ${eyes.length} 点のうち核が見える点 ${seen}`);
if (seen) fail(`核が外から見える（例 ${firstSeen}）`);

// --- 2. Standing places and walking --------------------------------------------------------------

interface Node { i: number; k: number; y: number }
const nodes: Node[] = [];
const at: number[][] = []; // per cell, the node ids standing there
/** Whether the body fits at (x, z) standing at y, or falling from `from` down to y. */
function fits(x: number, z: number, y: number, from = y) {
  for (const b of near(x, z, R)) {
    // what the feet step onto is no wall, as in the player's own collision
    if (b.h <= y + STEP_UP || b.y0 >= from + MOVE.height) continue;
    if (x + R > b.x0 && x - R < b.x1 && z + R > b.z0 && z - R < b.z1) return false;
  }
  return true;
}
for (let k = 0; k < NZ; k++)
  for (let i = 0; i < NX; i++) {
    const x = cx(i), z = cz(k);
    const ys = new Set([duneAt(x, z)]);
    // the top of anything under the body's footprint
    for (const b of near(x, z, R)) if (x + R > b.x0 && x - R < b.x1 && z + R > b.z0 && z - R < b.z1 && b.kind !== "rail") ys.add(b.h);
    const ids: number[] = [];
    for (const y of ys) {
      // the ground only where nothing stands on it
      if (fits(x, z, y)) {
        ids.push(nodes.length);
        nodes.push({ i, k, y });
      }
    }
    at.push(ids);
  }
const cell = (i: number, k: number) => (i < 0 || k < 0 || i >= NX || k >= NZ ? [] : at[k * NX + i]);

/** The places one step from a place, with the step's length. */
function* steps(id: number): Generator<[number, number]> {
  const n = nodes[id];
  for (let dk = -1; dk <= 1; dk++)
    for (let di = -1; di <= 1; di++) {
      if (!di && !dk) continue;
      const step = di && dk ? G * Math.SQRT2 : G;
      for (const j of cell(n.i + di, n.k + dk)) {
        const m = nodes[j];
        if (m.y - n.y > UP) continue;
        // a diagonal must also clear both sides
        if (di && dk && !(cell(n.i + di, n.k).length && cell(n.i, n.k + dk).length)) continue;
        // the midpoint must fit at the higher of the two
        if (!fits((cx(n.i) + cx(m.i)) / 2, (cz(n.k) + cz(m.k)) / 2, Math.max(n.y, m.y))) continue;
        // a drop needs the column it falls down to be open all the way
        if (m.y < n.y && !fits(cx(m.i), cz(m.k), m.y, n.y)) continue;
        yield [j, step + Math.abs(m.y - n.y)];
      }
    }
}

function walk(from: number[], extra = new Set<number>()) {
  const dist = new Float64Array(nodes.length).fill(Infinity);
  const prev = new Int32Array(nodes.length).fill(-1);
  // a binary heap of [dist, id]
  const heap: [number, number][] = [];
  const push = (d: number, id: number) => {
    heap.push([d, id]);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1;
        let m = c;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };
  for (const id of from) {
    dist[id] = 0;
    push(0, id);
  }
  while (heap.length) {
    const [d, id] = pop();
    if (d > dist[id]) continue;
    const n = nodes[id];
    for (const [j, step] of steps(id)) {
      if (extra.has(j)) continue;
      const nd = d + step;
      if (nd < dist[j]) {
        dist[j] = nd;
        prev[j] = id;
        push(nd, j);
      }
    }
  }
  return { dist, prev };
}

const near1 = (x: number, z: number, r: number) =>
  nodes.flatMap((n, id) => (Math.hypot(cx(n.i) - x, cz(n.k) - z) <= r && n.y < 0.5 ? [id] : []));
const coreNodes = [...new Set(near1(CORE.x, CORE.z, CORE.r + 1.2))];
console.log(`\n歩く距離（${MANTLE ? "よじ登りあり" : "段差 " + STEP_UP + " m まで"}）`);
for (const e of ENTRIES) {
  // the steps go one way (a drop is taken, a climb only up to the step), so walk from the entry
  const fromEntry = walk(near1(e.x, e.z, 1.5));
  const d = Math.min(...coreNodes.map((id) => fromEntry.dist[id]));
  const ok = d >= 140 && d < Infinity;
  console.log(`  ${e.name}: ${d === Infinity ? "届かない" : d.toFixed(0) + " m"}${ok ? "" : "  ✗"}`);
  if (!ok) fail(`${e.name} から核まで ${d === Infinity ? "届かない" : d.toFixed(0) + " m"}（140 m 以上）`);
}

// High ground: the share of the ground outside the keep where one can stand 3 m or more up
// (no rule, a number to compare against Apex's places; docs/keep/design.md).
{
  const reached = walk(ENTRIES.flatMap((e) => near1(e.x, e.z, 1.5))).dist;
  let cells = 0, high = 0, top = 0;
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      const x = cx(i), z = cz(k);
      if (!out(x, z) || x < -100 || x > 100 || z < -88 || z > 96) continue;
      const ys = at[k * NX + i].filter((id) => reached[id] < Infinity).map((id) => nodes[id].y);
      if (!ys.length) continue;
      cells++;
      const y = Math.max(...ys);
      if (y >= 3) high++;
      top = Math.max(top, y);
    }
  console.log(`\n高所: 砦の外の歩いて行ける所のうち 3 m 以上 ${((100 * high) / cells).toFixed(1)}%、いちばん高い所 ${top.toFixed(1)} m`);
}

// The approach in sight (no rule, numbers to compare a change by; docs/keep/look.md, 地面の起伏):
// on the open ground round the outer wall, the share of places two bodies 25 to 80 m apart see
// each other's chest (long open lanes, which Apex's ground breaks up), and the share of it that
// someone on the fort's high places (3 m or more up) sees a chest on.
{
  const reached = walk(ENTRIES.flatMap((e) => near1(e.x, e.z, 1.5))).dist;
  const wall = LAYERS[0];
  const inFort = (x: number, z: number) => x > wall.x0 && x < wall.x1 && z > wall.z0 && z < wall.z1;
  const eyes: [number, number, number][] = [];
  for (let k = 0; k < NZ; k += 8)
    for (let i = 0; i < NX; i += 8) {
      const x = cx(i), z = cz(k);
      if (!inFort(x, z)) continue;
      const tops = at[k * NX + i].map((id) => nodes[id].y).filter((y) => y >= 3);
      if (tops.length) eyes.push([x, Math.max(...tops) + 1.6, z]);
    }
  const pts: [number, number, number][] = [];
  for (let k = 0; k < NZ; k += 8)
    for (let i = 0; i < NX; i += 8) {
      const x = cx(i), z = cz(k);
      if (inFort(x, z) || z < wall.z0) continue;
      const ids = at[k * NX + i].filter((id) => reached[id] < Infinity && nodes[id].y < 3);
      if (ids.length) pts.push([x, nodes[ids[0]].y + 1.1, z]);
    }
  let pairs = 0, open = 0, fromWall = 0;
  for (let a = 0; a < pts.length; a++) {
    const [x, y, z] = pts[a];
    if (eyes.some(([ex, ey, ez]) => Math.hypot(ex - x, ez - z) < 95 && clear(ex, ey, ez, x, y, z))) fromWall++;
    for (let b = a + 1; b < pts.length; b++) {
      const d = Math.hypot(pts[b][0] - x, pts[b][2] - z);
      if (d < 25 || d > 80) continue;
      pairs++;
      if (clear(x, y, z, pts[b][0], pts[b][1], pts[b][2])) open++;
    }
  }
  console.log(`\n外の見通し: 25〜80 m 離れた二人が見える割合 ${((100 * open) / pairs).toFixed(1)}%、砦の高い所から胸が見える外の地面 ${((100 * fromWall) / pts.length).toFixed(1)}%`);
}

// --- 3. Openings per layer ----------------------------------------------------------------------

console.log("\n層の入り口");
const inside = (L: (typeof LAYERS)[number], n: Node) => {
  const x = cx(n.i), z = cz(n.k);
  return x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1 && n.y < (L.y1 ?? Infinity) - 0.5;
};
for (const L of LAYERS) {
  // nodes inside that step to a node outside, reached from outside: grouped by nearness
  const reach = walk(nodes.flatMap((n, id) => (!inside(L, n) && cx(n.i) > WORLD.x0 + 3 && cz(n.k) > WORLD.z1 - 6 ? [id] : [])));
  const doors: Node[] = [];
  nodes.forEach((n, id) => {
    if (inside(L, n) || reach.dist[id] === Infinity) return;
    for (const [j] of steps(id)) if (inside(L, nodes[j])) doors.push(nodes[j]);
  });
  const groups: Node[][] = [];
  for (const d of doors) {
    const g = groups.find((gs) => gs.some((o) => Math.abs(o.i - d.i) <= 4 && Math.abs(o.k - d.k) <= 4 && Math.abs(o.y - d.y) < 2));
    if (g) g.push(d);
    else groups.push([d]);
  }
  const where = groups.map((g) => `(${cx(g[0].i).toFixed(0)},${g[0].y.toFixed(0)},${cz(g[0].k).toFixed(0)})${process.env.DEBUG ? "x" + g.length + "[" + [...new Set(g.map((n) => cx(n.i).toFixed(0) + "/" + cz(n.k).toFixed(0)))].slice(0, 60).join(" ") + "]" : ""}`).join(" ");
  console.log(`  ${L.name}: ${groups.length} か所 ${where}`);
  if (groups.length < 3) fail(`${L.name} の入り口が ${groups.length} か所（3 以上）`);
}

console.log(fails ? `\n${fails} 件が規則に合わない` : "\nすべて規則どおり");
process.exit(fails ? 1 : 0);
