// A hand that knows the ground: it walks to a place it can shoot from (in sight, at a range, on the
// street or on the upper walk, from the side when asked) and aims as an ordinary player does. It
// compares grounds and choices with each other; it says nothing of how a person would fare.
import { lineClear } from "../combat.js";
import { shapes, tie, tight, twin } from "../parts.js";
import { tick } from "../sim.js";

const focus = { Sentinel: "head", Bastion: "legs", Hound: "legs", Wisp: "body" };
const size = 81;
const grids = new WeakMap();
// Cells of a metre a player can stand in, on the street (0) and on the upper walks (4).
function grid(boxes, level) {
  if (!grids.has(boxes)) grids.set(boxes, {});
  const cache = grids.get(boxes);
  if (cache[level]) return cache[level];
  const r = 0.45;
  const over = (b, x, z, r) => Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r;
  const top = (b) => (b.b || 0) + b.h;
  const cells = Uint8Array.from({ length: size * size }, (_, i) => {
    const x = (i % size) - 40,
      z = Math.floor(i / size) - 40;
    if (Math.abs(x) > 39 || Math.abs(z) > 39) return 0;
    if (boxes.some((b) => (b.b || 0) < level + 1.7 && top(b) > level + 0.05 && over(b, x, z, r))) return 0;
    return !level || boxes.some((b) => Math.abs(top(b) - level) < 0.05 && over(b, x, z, -0.3)) ? 1 : 0;
  });
  return (cache[level] = cells);
}
const cell = (x, z) => (Math.round(z) + 40) * size + Math.round(x) + 40;
const spot = (i) => ({ x: (i % size) - 40, z: Math.floor(i / size) - 40 });
// The first step of the shortest way to a cell that satisfies `good`.
function toward(boxes, level, from, good) {
  const cells = grid(boxes, level);
  let start = cell(from.x, from.z);
  if (!cells[start])
    start = [1, -1, size, -size, size + 1, size - 1, -size + 1, -size - 1].map((d) => start + d).find((i) => cells[i]) ?? start;
  const prev = new Int32Array(size * size).fill(-1),
    queue = [start];
  prev[start] = start;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    if (good(spot(i))) {
      let at = i;
      while (prev[at] !== start && prev[at] !== at) at = prev[at];
      return { step: spot(at), here: i === start, goal: spot(i) };
    }
    for (const j of [i + 1, i - 1, i + size, i - size]) if (cells[j] && prev[j] < 0) (prev[j] = i), queue.push(j);
  }
  return null;
}
// Keys that carry the player along a direction of the world, whatever way they look.
function steer(p, x, z) {
  const d = Math.hypot(x, z);
  if (d < 0.15) return {};
  const ahead = (-x * Math.sin(p.yaw) - z * Math.cos(p.yaw)) / d,
    right = (x * Math.cos(p.yaw) - z * Math.sin(p.yaw)) / d;
  return { KeyW: ahead > 0.38, KeyS: ahead < -0.38, KeyD: right > 0.38, KeyA: right < -0.38 };
}
export function hand(g, { order = null, parts = focus, seed = 0, side = false, close = false, pick = null, swap = true, until = () => false, limit = 200, on = () => {} } = {}) {
  const { p } = g;
  Object.assign(p, { assist: 2, aspect: 16 / 9, fov: 104 });
  let target,
    since = 0,
    way = null,
    gate = null;
  for (let n = 0; !g.end && g.t < limit && !until(g); n++) {
    const alive = g.enemies.filter((e) => e.hp > 0);
    const far = (e) => Math.hypot(e.x - p.x, e.z - p.z);
    const level = p.y > 3 ? 4 : 0;
    if (!alive.length) {
      target = null;
      let keys = { KeyR: p.ammo < 30 };
      if (g.gates) {
        if (!g.gates.includes(gate)) gate = pick ? pick(g) : g.gates[0];
        if (n % 12 === 0) way = level ? null : toward(g.boxes, 0, p, (q) => Math.hypot(q.x - gate.x, q.z - gate.z) < 1);
        const to = !way || way.here ? gate : way.step;
        p.yaw = Math.atan2(p.x - to.x, p.z - to.z);
        p.pitch = 0;
        keys = { KeyW: true, ShiftLeft: true };
      }
      tick(g, keys, on);
      continue;
    }
    const eye = { x: p.x, y: p.y + p.eye, z: p.z };
    const sees = (e, from = eye) => lineClear(from, { x: e.x, y: e.y + e.h * 0.6, z: e.z }, g.boxes);
    if (n % 12 === 0 || !target) {
      const rank = (e) => (order ? order.indexOf(e.type) * 100 : 0) + (sees(e) ? 0 : 30) + far(e) - (e === target ? 3 : 0);
      let best = [...alive].sort((a, b) => rank(a) - rank(b))[0];
      // Of two held together: once one is hit, on to the other while the line is weak.
      if (swap) {
        const fresh = alive.filter((e) => e.bond && tight(e.bond, g.t) && g.t - e.bond.hit[e.bond.pair.indexOf(e)] < tie.window - 0.2).sort((a, b) => b.bond.hit[b.bond.pair.indexOf(b)] - a.bond.hit[a.bond.pair.indexOf(a)])[0];
        if (fresh && sees(twin(fresh))) best = twin(fresh);
      }
      if (best !== target) {
        target = best;
        since = g.t;
        way = null;
      }
      const volumes = target.parts ? shapes(target) : [{ ...target, part: "body", y: target.y + target.h * 0.4, h: target.h * 0.4 }];
      // From above the slab hides the feet and leaves the head.
      const aim = level && target.type === "Bastion" ? "head" : parts[target.type];
      const want = target.lost?.includes(aim) ? "body" : aim;
      const v = volumes.find((v) => v.part === want) || volumes.find((v) => v.part === "body");
      p.yaw = Math.atan2(p.x - v.x, p.z - v.z) + 0.04 * Math.sin(5.3 * g.t + seed);
      p.pitch = Math.atan2(v.y + v.h / 2 - eye.y, Math.hypot(v.x - p.x, v.z - p.z)) + 0.02 * Math.cos(3.7 * g.t + seed);
    }
    const see = sees(target);
    const aside = (q) => -Math.sin(target.yaw) * (q.x - target.x) - Math.cos(target.yaw) * (q.z - target.z) < 0.35 * Math.hypot(q.x - target.x, q.z - target.z);
    if (n % 36 === 0) {
      const good = (q) => {
        const d = Math.hypot(q.x - target.x, q.z - target.z);
        return (close ? d > 4 && d < 7.5 : d > 6 && d < 19) && [[0, 0], [0.4, 0.4], [-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4]].every(([a, b]) => sees(target, { x: q.x + a, y: level + 1.6, z: q.z + b })) && (!side || target.type === "Hound" || target.type === "Wisp" || aside(q));
      };
      way = toward(g.boxes, level, p, good);
    }
    const left = Math.floor((g.t + seed) / 0.7) % 2 === 0;
    const settled = see && g.t > since + 0.45;
    const near = Math.min(...alive.map(far));
    // On a spot to shoot from: step from side to side on the street, stand on the walk above.
    let keys = {};
    if (way && !way.here) keys = steer(p, way.step.x - p.x, way.step.z - p.z);
    else if (!level) keys = near < 5 ? { KeyS: true } : { KeyA: left, KeyD: !left };
    tick(
      g,
      { ...keys, Aim: settled, Fire: settled && (g.t + seed * 0.3) % 1 < 0.65, ShiftLeft: !see && keys.KeyW, KeyE: p.hp < 55 && near > 9 },
      on,
    );
  }
  return g;
}
