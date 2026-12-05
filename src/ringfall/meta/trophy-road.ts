/*
 * トロフィーの道（docs/ringfall/daily-stars.md）: トロフィーが節目に初めて届くたび、一度きりの報酬が出る。
 * 節目は最高のトロフィー（`Road.best`）で数えるので、攻められて減っても取り直しにはならず、
 * 取り上げられることもない。受け取りはトロフィーが動く精算のとき（`settle()`）。
 */
import { LEAGUE, TROPHY } from "./trophies";
import type { Reward } from "./reward";

/** The milestone step and the last milestone (伝説's floor). */
const STEP = 100;
const TOP = 3400;

/** A league's floor is a bigger milestone: it pays a core as well. */
const floors = new Set(LEAGUE.map((l) => l.min));

/**
 * The milestones, every `STEP` trophies from the start to `TOP`: credits growing with the trophies,
 * two parts each, a circuit every second one, a core at each league's floor.
 */
export const TROPHY_ROAD: readonly { at: number; reward: Reward }[] = Array.from({ length: (TOP - TROPHY.start) / STEP }, (_, i) => {
  const at = TROPHY.start + STEP * (i + 1);
  const res: Reward["res"] = { parts: 2 };
  if (at % 200 === 0) res.circuit = 1;
  if (floors.has(at)) res.core = 1;
  return { at, reward: { cash: 200 + 50 * (i + 1), res } };
});

/** The highest trophies held, and how many milestones (from the first) have been paid. */
export interface Road {
  best: number;
  claimed: number;
}

/** A road whose milestones up to `trophies` are counted paid: a new profile, or a save from before the road (nothing paid back). */
export const roadAt = (trophies: number): Road => ({ best: trophies, claimed: TROPHY_ROAD.filter((m) => m.at <= trophies).length });

/** The road once the trophies stand at `trophies`: the milestones reached for the first time, paid in order. */
export function climbRoad(road: Road, trophies: number): { road: Road; paid: { at: number; reward: Reward }[] } {
  const best = Math.max(road.best, Math.round(trophies));
  const reach = TROPHY_ROAD.filter((m) => m.at <= best).length;
  const paid = TROPHY_ROAD.slice(road.claimed, Math.max(road.claimed, reach));
  return { road: { best, claimed: Math.max(road.claimed, reach) }, paid };
}

/**
 * The road with the trophies' peak kept, where trophies move outside a settle (a defence won, a sync):
 * nothing is paid here, but a milestone reached and lost again before the next settle still pays then.
 */
export const markBest = <R extends Road | undefined>(road: R, trophies: number): R =>
  road && Math.round(trophies) > road.best ? ({ ...road, best: Math.round(trophies) } as R) : road;

/** The next milestone not yet reached, or null past the last. */
export const nextMilestone = (road: Road) => TROPHY_ROAD[road.claimed] ?? null;

/** A saved road: well-formed, or the one a save from before the road starts with. */
export function parseRoad(raw: unknown, trophies: number): Road {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Number.isInteger(r.best) || !Number.isInteger(r.claimed)) return roadAt(trophies);
  return { best: Math.max(trophies, r.best as number), claimed: Math.max(0, Math.min(TROPHY_ROAD.length, r.claimed as number)) };
}
