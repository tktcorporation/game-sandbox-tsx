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
 * would from a post is not placed there (`Spot.not`, from `SEES_IN`, which `scripts/keep-check.ts`
 * plays every post and kind against and keeps exact).
 */

/** The kinds that would see a way in at once from each post: the snipers' sight reaches past the gate. */
export const SEES_IN: Record<string, Kind[]> = {
  "2:0:24": ["sniper"],
  "0:0:20": ["sniper"],
  "30:5:38.4": ["sniper"],
  "-60:0:2": ["sniper"],
};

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
      out.push({ id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, not: SEES_IN[id] ?? [] });
    }
  }
  return out;
})();

export const spotById = (id: string) => SPOTS.find((s) => s.id === id);
