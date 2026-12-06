import { ROOT } from "../sim/config";
import { NODES, TIER, type NodeId, type PoiId } from "../sim/map";
import type { PoiHold } from "../sim/island";

/*
 * 根づく (docs/ringfall/rooting.md): a node the player takes holds at once, but it takes root
 * only after its tier's hours (`ROOT`) by the clock. Until then no front grows from it
 * (`groundNodes()` in sim/front.ts) and no raid starts from its depot (`departDepots()`). The
 * profile keeps when each node of the player's was taken (`Profile.roots`); a node with none
 * (held before roots were kept, or since the island started) is rooted. Nothing runs on a timer:
 * whoever reads it compares with the clock.
 */

/** When each node still taking root was taken (ms), by id. A node left out is rooted. */
export type Roots = Partial<Record<NodeId, number>>;

type Held = { roots?: Roots; poiState: Record<PoiId, { state: PoiHold }> };

/** The milliseconds node `id` takes to take root, by its tier. */
export const rootSpan = (id: NodeId): number => (ROOT.hours[TIER[id]] ?? ROOT.hours[ROOT.hours.length - 1]) * 3_600_000;

/** The milliseconds before node `id` of the player's takes root at `now`; 0 for one rooted or not the player's. */
export function rootLeft(p: Held, id: NodeId, now: number): number {
  const at = p.roots?.[id];
  if (at === undefined || p.poiState[id]?.state !== "own") return 0;
  return Math.max(0, at + rootSpan(id) - now);
}

/** The share of its time node `id` has spent taking root at `now` (0 to 1); 1 for one rooted. */
export function rootShare(p: Held, id: NodeId, now: number): number {
  const span = rootSpan(id);
  const left = rootLeft(p, id, now);
  return span > 0 ? 1 - left / span : 1;
}

/** The milliseconds each node of the player's still taking root at `now` has left, by id: a raid's `Start.rooting`. */
export const rootingLeft = (p: Held, now: number): Partial<Record<NodeId, number>> =>
  Object.fromEntries(NODES.flatMap((n) => {
    const left = rootLeft(p, n.id, now);
    return left > 0 ? [[n.id, left]] : [];
  }));

/** The milliseconds each node (`NODES` order) has left to take root at `now`, 0 for rooted: what `frontNodes()` reads between raids. */
export const rootsLeft = (p: Held, now: number): number[] => NODES.map((n) => rootLeft(p, n.id, now));

/**
 * The roots after a settle: a node that turned the player's (not theirs in `before`, theirs in
 * `after`) starts at `now`, one still theirs keeps its time, and one no longer theirs drops. A
 * node the raid took (`taken`, the raid's `State.rooting`, Infinity for each node taken in it, in
 * `NODES` order) starts at `now` too, though it was theirs before: lost and taken back in one raid.
 */
export function settleRoots(roots: Roots | undefined, before: Held["poiState"], after: Held["poiState"], now: number, taken?: readonly number[] | null): Roots {
  const out: Roots = {};
  for (const [i, n] of NODES.entries()) {
    if (after[n.id]?.state !== "own") continue;
    const was = before[n.id]?.state === "own" && taken?.[i] !== Infinity;
    const at = was ? roots?.[n.id] : now;
    // A node that roots at once needs no entry.
    if (at !== undefined && rootSpan(n.id) > 0 && at + rootSpan(n.id) > now - 1) out[n.id] = at;
  }
  return out;
}

/** A saved `roots`: node ids with finite times; anything else is dropped (rooted). */
export function parseRoots(raw: unknown): Roots {
  const out: Roots = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const n of NODES) {
    const t = (raw as Record<string, unknown>)[n.id];
    if (typeof t === "number" && Number.isFinite(t) && t > 0) out[n.id] = t;
  }
  return out;
}

/** Hours and minutes left, as the screens write it: 「2:05」, or 「0:01」 for under a minute. */
export function rootClock(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
