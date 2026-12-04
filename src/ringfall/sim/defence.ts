import { DEFENCE_SPOTS, SPOT_ROLES, type SpotRole } from "../meta/defence-layout";
import { coversNear } from "./cover";
import { floorKind, groundAt, inWorld, los, solidAt, wrapAngle } from "./geom";
import { forgetFields, walkLine } from "./hunt";
import { DEPOTS, depotIndex, NODES, nodeIndex, type NodeId } from "./map";
import { offshore, terrainHeight } from "./terrain";

/*
 * The places of a holding's defence (docs/ringfall/defence-layout.md): `DEFENCE_SPOTS` of them
 * round its core, chosen from the ground and what is built there by one fixed procedure, so the
 * same node always has the same places. The game reads them from the frozen table
 * (meta/defence-spots-table.ts), which scripts/ringfall-defence-layout.ts writes from this and
 * checks against it.
 */

export interface DefenceSpot {
  role: SpotRole;
  x: number;
  y: number;
  z: number;
  /** The direction a piece there watches (yaw, 0 = north / -z): toward the way in. */
  face: number;
}

/** How far from the core the places are looked for. */
const REACH = 40;
/** A high place looked for this far out when none is within `REACH`. */
const HIGH_FAR = 60;
/** The way in's place: on the walk from the depot, this far from the core. */
const GATE = { near: 20, far: 30, want: 25 };
/** A high place stands at least this far over the core's floor. */
const RISE = 3;
/** The core's ground, where an attacker stands to take it: four points round the pillar. */
const ROUND = [
  [3.5, 0],
  [-3.5, 0],
  [0, 3.5],
  [0, -3.5],
] as const;
/** Two places stand at least this far apart. */
const APART = 6;

const yawTo = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, -(b.z - a.z));
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Whether a robot stands free at (x, y, z): nothing solid in its body, not on a fence, on land. */
function free(x: number, y: number, z: number): boolean {
  if (!inWorld(x, z, 2) || offshore(x, z) > -2) return false;
  if (solidAt(x, y + 0.5, z) || solidAt(x, y + 1.5, z)) return false;
  return floorKind(x, z, y) !== "fence";
}

/** The floor a walker stands on at (x, z) near the height `near` (within a storey), or NaN. */
function floorNear(x: number, z: number, near: number): number {
  const g = groundAt(x, z, 0.4, near + 0.3);
  return Number.isFinite(g) && Math.abs(g - near) < 2 && free(x, g, z) ? g : NaN;
}

/** The places of node `id`'s defence, computed (slow: it walks the ground from the depot). */
export function computeDefenceSpots(id: NodeId): DefenceSpot[] {
  const node = NODES[nodeIndex(id)];
  if (!node) return [];
  const core = node.core;
  const depot = DEPOTS[depotIndex(id)];
  const taken: { x: number; z: number }[] = [];
  const clear = (p: { x: number; z: number }) => taken.every((q) => flat(p, q) >= APART);
  const out: Partial<Record<number, Omit<DefenceSpot, "face">>> = {};

  // The way in: on the walk from the depot to the core, nearest the wanted distance from the core.
  const line = walkLine(depot, core, 1);
  forgetFields();
  let gate: { x: number; y: number; z: number } | null = null;
  let gateErr = Infinity;
  for (const p of line) {
    const d = flat(p, core);
    if (d < GATE.near || d > GATE.far) continue;
    const y = floorNear(p.x, p.z, terrainHeight(p.x, p.z));
    if (!Number.isFinite(y)) continue;
    const e = Math.abs(d - GATE.want);
    if (e < gateErr) [gate, gateErr] = [{ x: p.x, y, z: p.z }, e];
  }
  // No walk reaches it (a core on a deck): on the straight line toward the depot.
  if (!gate) {
    const a = yawTo(core, depot);
    for (const d of [25, 22, 28, 20, 30]) {
      const x = core.x + Math.sin(a) * d;
      const z = core.z - Math.cos(a) * d;
      const y = floorNear(x, z, core.y);
      if (Number.isFinite(y)) {
        gate = { x, y, z };
        break;
      }
    }
  }
  const gateAt = gate ?? {
    x: core.x + Math.sin(yawTo(core, depot)) * 25,
    y: core.y,
    z: core.z - Math.cos(yawTo(core, depot)) * 25,
  };
  const inward = yawTo(core, gateAt);

  // By the core: beside it, on its floor, the first free side starting toward the way in.
  for (let k = 0; k < 8 && out[0] === undefined; k++) {
    for (const r of [3, 4.5, 6]) {
      const a = inward + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4);
      const x = core.x + Math.sin(a) * r;
      const z = core.z - Math.cos(a) * r;
      const y = floorNear(x, z, core.y);
      if (Number.isFinite(y)) {
        out[0] = { role: "core", x, y, z };
        break;
      }
    }
  }
  if (out[0]) taken.push(out[0]);
  if (gate && clear(gate)) {
    out[1] = { role: "gate", ...gate };
    taken.push(gate);
  }

  // Up high: a floor over the core's within reach that sees the core, the highest and nearest.
  // None within reach (a core in the open): looked for further out once.
  let high: { x: number; y: number; z: number } | null = null;
  let highScore = -Infinity;
  for (const reach of [REACH, HIGH_FAR]) {
    if (high) break;
    for (let i = -reach; i <= reach; i += 3)
      for (let j = -reach; j <= reach; j += 3) {
        const x = core.x + i;
        const z = core.z + j;
        const d = Math.hypot(i, j);
        if (d > reach || d < 6) continue;
        const y = groundAt(x, z, 0.4, core.y + 60);
        if (!Number.isFinite(y) || y - core.y < RISE || !free(x, y, z)) continue;
        // Room to stand: the floor holds a step to each side.
        if (
          [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ].some(([u, v]) => Math.abs(groundAt(x + u, z + v, 0.3, y + 0.3) - y) > 0.3)
        )
          continue;
        // It sees the core's ground (the pillar itself is solid): one side of it at least.
        const eye = { x, y: y + 1.5, z };
        if (!ROUND.some(([u, v]) => los(eye, { x: core.x + u, y: core.y + 1.2, z: core.z + v }))) continue;
        const score = Math.min(y - core.y, 12) - d * 0.15;
        if (score > highScore && clear({ x, z })) [high, highScore] = [{ x, y, z }, score];
      }
  }
  if (high) {
    out[2] = { role: "high", ...high };
    taken.push(high);
  }

  // At cover, off to each side of the way in; behind the core, across it from the way in.
  const covers = coversNear(core.x, core.z, REACH).filter((c) => {
    const d = flat(c, core);
    return d >= 8 && d <= REACH && Math.abs(c.y - core.y) < 6 && free(c.x, c.y, c.z);
  });
  const pickCover = (want: number, spread: number, near: number) => {
    let best: (typeof covers)[number] | null = null;
    let cost = Infinity;
    for (const c of covers) {
      const off = Math.abs(wrapAngle(yawTo(core, c) - want));
      if (off > spread || !clear(c)) continue;
      const k = off * 10 + Math.abs(flat(c, core) - near) * 0.2;
      if (k < cost) [best, cost] = [c, k];
    }
    return best;
  };
  (
    [
      [3, inward + Math.PI / 2],
      [4, inward - Math.PI / 2],
    ] as const
  ).forEach(([slot, want]) => {
    const c = pickCover(want, Math.PI / 2, 20);
    if (!c) return;
    out[slot] = { role: "cover", x: c.x, y: c.y, z: c.z };
    taken.push(c);
  });
  const behind = inward + Math.PI;
  const bc = pickCover(behind, Math.PI / 4, 18);
  if (bc) out[5] = { role: "back", x: bc.x, y: bc.y, z: bc.z };
  else
    for (const d of [18, 14, 22, 12, 26]) {
      const x = core.x + Math.sin(behind) * d;
      const z = core.z - Math.cos(behind) * d;
      const y = floorNear(x, z, core.y);
      if (Number.isFinite(y) && clear({ x, z })) {
        out[5] = { role: "back", x, y, z };
        break;
      }
    }
  if (out[5]) taken.push(out[5]);

  // A place none of these found: a free floor on a ring round the core, as near its role's side as there is.
  for (let slot = 0; slot < DEFENCE_SPOTS; slot++) {
    if (out[slot]) continue;
    const want = slot === 5 ? behind : slot === 4 ? inward - Math.PI / 2 : slot === 3 ? inward + Math.PI / 2 : inward;
    found: for (const r of [12, 16, 9, 20, 24])
      for (let k = 0; k < 16; k++) {
        const a = want + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
        const x = core.x + Math.sin(a) * r;
        const z = core.z - Math.cos(a) * r;
        const y = floorNear(x, z, core.y);
        if (Number.isFinite(y) && clear({ x, z })) {
          out[slot] = { role: SPOT_ROLES[slot], x, y, z };
          taken.push(out[slot]!);
          break found;
        }
      }
  }

  const r1 = (v: number) => Math.round(v * 10) / 10;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return SPOT_ROLES.map((role, slot) => {
    const p = out[slot] ?? { role, x: core.x, y: core.y, z: core.z };
    // Each watches the way in; the way in's own watches the depot.
    const face = slot === 1 ? yawTo(p, depot) : flat(p, gateAt) < 1 ? inward : yawTo(p, gateAt);
    return { role, x: r1(p.x), y: r1(p.y), z: r1(p.z), face: r2(face) };
  });
}
