import { KINDS, type Kind } from "./kinds";
import { HALL } from "./map";
import { MOVE, stepPlayer, TICK, type Input } from "./player";
import { newRaid, type Raid } from "./raid";

/*
 * The camp: the keep's core hall, walked between raids (docs/keep/design.md, 自陣). After
 * Ringfall's camp (src/ringfall/sim/camp.ts): the player walks with the rifle lowered, nothing
 * fights, and a station opens a panel by the use key. Three stations stand in the hall: the plan
 * table (配置の台, the defence tab), the barracks table (兵舎の台, the soldiers' tab) with one of
 * each kind standing behind it at its level, and the sortie gate (出撃の門, the attack tab) at the
 * hall's door to the lobby. The tables stop the body here only: a raid's fort has none.
 */

export type Station = "defence" | "troops" | "attack";

/** A table's top, in the hall, and where it is used from (any side, within `REACH`). */
export interface Table {
  id: Station;
  name: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
}

/** The plan table's top keeps the fort's proportions (240 by 200 m), so the plan drawn on it is not stretched. */
export const TABLES: readonly Table[] = [
  { id: "defence", name: "配置の台", x0: -11.5, x1: -8.5, z0: -71.25, z1: -68.75, h: 0.95 },
  { id: "troops", name: "兵舎の台", x0: 9, x1: 11, z0: -73, z1: -67, h: 0.95 },
];

/**
 * The sortie gate: the hall's door to the lobby (x 8..11 in the wall at z -44), its frame on the
 * wall's hall face, used from the passage between that wall and the hall's baffle.
 */
export const GATE = { id: "attack" as Station, name: "出撃の門", x: 9.5, z: -45.4, w: 3, face: -44.35 };

/** How near a station's edge the player must stand to use it. */
export const REACH = 1.6;

/** Where the camp starts: in the hall, south of the core, looking at it between the two tables. */
// Not on z -56 itself: a wall's door edge stands there, and a vertex level with the eye at yaw 0 lies on the
// camera's own plane, which a software renderer draws as a slab across the view.
export const CAMP_START = { x: 0, z: -55.5, yaw: 0 };
/** Where the player stands back in the hall after a raid: just inside the gate, facing in. */
export const CAMP_BACK = { x: 6, z: -46, yaw: -Math.PI / 2 };

/** The kinds behind the barracks table, in a row along its east side, facing the hall. */
export const ROW_X = 12.6;
export const ROW_Y_DRONE = 2.4;

/** The camp as a raid of the hall: the barracks' row of soldiers, each at its kind's level, standing still. */
export function newCamp(levels: Record<Kind, number>, back = false): Raid {
  const kinds = Object.keys(KINDS) as Kind[];
  const tb = TABLES[1];
  const step = (tb.z1 - tb.z0 + 2) / (kinds.length - 1);
  const soldiers = kinds.map((kind, i) => ({ kind, x: ROW_X, y: 0, z: tb.z0 - 1 + i * step, yaw: -Math.PI / 2, level: levels[kind] ?? 1 }));
  const r = newRaid({ id: "camp", name: "広間", stars: 0, soldiers }, 0, 1);
  // A drone hovers by its place in the row, under the hall's ceiling, not out on its loop.
  for (const s of r.soldiers) {
    if (s.kind !== "drone") continue;
    s.x = s.post.x;
    s.y = ROW_Y_DRONE;
  }
  const at = back ? CAMP_BACK : CAMP_START;
  const p = r.player;
  p.x = at.x;
  p.z = at.z;
  p.yaw = at.yaw;
  return r;
}

/** One tick of the camp: walking only, the rifle lowered; the tables stop the body. */
export function stepCamp(r: Raid, input: Input) {
  r.events = [];
  r.time += TICK;
  const p = r.player;
  stepPlayer(p, { ...input, fire: false, aim: false });
  r.events.push(...p.moves);
  for (const t of TABLES) {
    if (p.y >= t.h) continue;
    const cx = Math.max(t.x0, Math.min(p.x, t.x1));
    const cz = Math.max(t.z0, Math.min(p.z, t.z1));
    const dx = p.x - cx, dz = p.z - cz;
    const d = Math.hypot(dx, dz);
    const rr = MOVE.radius;
    if (d >= rr) continue;
    if (d > 1e-6) {
      p.x = cx + (dx / d) * rr;
      p.z = cz + (dz / d) * rr;
    } else {
      // Inside: out by the nearest side.
      const o = [p.x - t.x0, t.x1 - p.x, p.z - t.z0, t.z1 - p.z];
      const m = Math.min(...o);
      if (m === o[0]) p.x = t.x0 - rr;
      else if (m === o[1]) p.x = t.x1 + rr;
      else if (m === o[2]) p.z = t.z0 - rr;
      else p.z = t.z1 + rr;
    }
  }
}

/** How far a point is from a table's top, on the floor. */
const toTable = (t: Table, x: number, z: number) => Math.hypot(x - Math.max(t.x0, Math.min(x, t.x1)), z - Math.max(t.z0, Math.min(z, t.z1)));

/** The station within reach of the player, the nearest, or null. */
export function stationNear(r: Raid): { id: Station; name: string } | null {
  const p = r.player;
  if (p.y > 1) return null;
  let best: { id: Station; name: string } | null = null, bd = REACH;
  for (const t of TABLES) {
    const d = toTable(t, p.x, p.z);
    if (d < bd) [best, bd] = [t, d];
  }
  const g = Math.hypot(Math.max(0, Math.abs(p.x - GATE.x) - GATE.w / 2), p.z - GATE.z);
  if (g < bd) best = GATE;
  return best && { id: best.id, name: best.name };
}

/** Whether a point is in the hall, for the checks. */
export const inHall = (x: number, z: number) => x > HALL.x0 && x < HALL.x1 && z > HALL.z0 && z < HALL.z1;
