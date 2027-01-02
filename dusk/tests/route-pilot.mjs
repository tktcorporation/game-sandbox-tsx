import assert from "node:assert/strict";
import { lineClear } from "../combat.js";
import { raid } from "../raid.js";
import { tick } from "../sim.js";
import { paths } from "./map.mjs";

// Isolate layout effects. Same known paths, 20 Hz all-around target selection,
// 250 ms reaction and deterministic aim error. No deliberate heals, counters, links,
// dodge or tactical retreat. This measures pressure, not human win rates.
export function run(specs, entry, relay, path = paths[entry], phase = 0) {
  const g = raid(specs, entry, true);
  const p = g.p;
  let first;
  let point = 0,
    target,
    delay = 0;
  for (let step = 0; !g.end; step++) {
    assert(step < 19000, "simulation time limit");
    const keys = {};
    if (step % 6 === 0) {
      const from = { x: p.x, y: p.y + p.eye, z: p.z };
      let next = null,
        limit = 19;
      for (const e of g.enemies) {
        if (e.hp <= 0 || e.state === "disabled") continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (d < limit && lineClear(from, { x: e.x, y: e.y + e.h * 0.62, z: e.z }, g.boxes)) {
          next = e;
          limit = d;
        }
      }
      if (next !== target) delay = g.t + 0.25;
      target = next;
    }
    if (target) {
      const dx = p.x - target.x,
        dz = p.z - target.z;
      p.yaw = Math.atan2(dx, dz) + 0.033 * Math.sin(17 * g.t + phase);
      p.pitch =
        Math.atan2(target.y + target.h * 0.62 - p.y - p.eye, Math.hypot(dx, dz)) +
        0.021 * Math.cos(9 * g.t + phase);
      keys.Aim = true;
      keys.Fire = g.t >= delay;
    } else if (point < path.length) {
      const [x, z] = path[point];
      if (Math.hypot(p.x - x, p.z - z) < 0.7) {
        if (!relay || z !== 0 || (x < 0 ? g.a : g.b)) point++;
      } else {
        p.yaw = Math.atan2(p.x - x, p.z - z);
        p.pitch = 0;
        keys.KeyW = keys.ShiftLeft = true;
      }
    }
    tick(g, keys, (kind, data) => {
      if (kind === "warn") first ??= data.enemy.type + "@" + g.t.toFixed(1);
    });
  }
  return {
    first,
    shared: g.enemies.reduce((n, e) => n + e.shared, 0),
    hits: p.hits,
    shots: p.shots,
    reached: g.reached,
    kills: p.kills,
    end: g.end,
    A: !!g.a,
    B: !!g.b,
    win: g.end === "win",
    damage: Math.round(p.taken),
    time: +g.t.toFixed(2),
  };
}
