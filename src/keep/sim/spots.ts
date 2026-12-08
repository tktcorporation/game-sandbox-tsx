import type { Kind } from "./kinds";
import { LAYOUTS } from "./layouts";

/*
 * The posts a player's own defence is placed on (docs/keep/design.md, 自分の守り): every post the
 * AI's layouts use, once each, so each stands on a floor `scripts/keep-check.ts` has checked, and
 * faces the way the AI faced it. Clash of Clans lets a defence stand anywhere on its grid; KEEP's
 * fort has floors at many heights, so it offers these posts instead, and the layouts' authoring
 * decides where a soldier may stand. A post is named by where it is, so a save outlives a post
 * added or one moved elsewhere.
 *
 * As with the AI's layouts, nobody may see a player at a way in for the first seconds: a kind that
 * would from a post is not placed there (`Spot.not`, from `SEES_IN`). Nor is a drone whose loop
 * would pass through the fort's masonry (`ORBIT_HITS`: its flight takes no notice of walls).
 * `scripts/keep-check.ts` plays every post and kind against both, at every phase a soldier's idle
 * glance and loop may start at, and keeps them exact.
 */

/** The kinds that would see a way in at once from each post: the snipers' sight reaches past the gate. */
export const SEES_IN: Record<string, Kind[]> = {
  "2:0:24": ["sniper"],
  "0:0:20": ["sniper"],
  "30:5:38.4": ["sniper"],
  "-60:0:2": ["sniper"],
  "-40:5:38.4": ["sniper"],
};

/** The posts where a drone's loop would cross a solid box. */
export const ORBIT_HITS: string[] = ["10:0:-36", "-24:0:-84", "0:0:-41", "24:0:-52", "12:0:-24", "-8:0:-78"];

export interface Spot {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Kinds that may not stand here. */
  not: Kind[];
}

export const SPOTS: Spot[] = (() => {
  const out: Spot[] = [];
  for (const l of LAYOUTS) {
    for (const p of l.soldiers) {
      if (out.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 1.5 && Math.abs(s.y - p.y) < 1)) continue;
      const id = `${p.x}:${p.y}:${p.z}`;
      out.push({ id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, not: [...(SEES_IN[id] ?? []), ...(ORBIT_HITS.includes(id) ? (["drone"] as Kind[]) : [])] });
    }
  }
  return out;
})();

export const spotById = (id: string) => SPOTS.find((s) => s.id === id);
