import { BUILD, FACTORY, HIDEOUT, type ModuleId } from "../sim/config";
import type { Hideout } from "./hideout";

/*
 * Building takes time (docs/ringfall/build-time.md): a level of a hideout module or of the factory
 * is paid at once and stands when its minutes (`BUILD`) have passed by the clock. One builds at a
 * time. Nothing runs on a timer: `finishBuild()` stands a build that is done whenever the camp
 * looks (its first camp, a raid coming home, a panel open), and the effects read the levels built.
 */

/** What is building: a module or the factory, the level it reaches, and when it started and stands (ms). */
export interface Building {
  what: ModuleId | "factory";
  level: number;
  at: number;
  done: number;
}

/** The factory's level `level` standing at `at` (ms): one entry a level, kept for the fights reckoned for the hours away (`factoryAt()`). */
export interface FactoryRise {
  level: number;
  at: number;
}

type Built = { hideout: Hideout; factory: number; building: Building | null; factoryRose?: readonly FactoryRise[] };

/** The milliseconds level `level` of `what` takes to build. */
export function buildSpan(what: Building["what"], level: number): number {
  const list: readonly number[] = what === "factory" ? BUILD.factory : BUILD.hideout;
  return (list[level - 1] ?? list[list.length - 1]) * 60_000;
}

/** A build of `what`'s level `level` started at `now`. */
export const startBuild = (what: Building["what"], level: number, now: number): Building => ({ what, level, at: now, done: now + buildSpan(what, level) });

/** The levels with the one building counted as built: what the costs still ahead are read from. */
export function plannedHideout(p: Pick<Built, "hideout" | "building">): Hideout {
  const b = p.building;
  return b && b.what !== "factory" ? { ...p.hideout, [b.what]: Math.max(p.hideout[b.what], b.level) } : p.hideout;
}

/** The factory's level with one building counted as built. */
export const plannedFactory = (p: Pick<Built, "factory" | "building">): number => (p.building?.what === "factory" ? Math.max(p.factory, p.building.level) : p.factory);

/** The milliseconds before the build stands at `now`; 0 with none building or one done. */
export const buildLeft = (p: Pick<Built, "building">, now: number): number => (p.building ? Math.max(0, p.building.done - now) : 0);

/** The share of its time the build has run at `now` (0 to 1). */
export function buildShare(p: Pick<Built, "building">, now: number): number {
  const b = p.building;
  if (!b) return 1;
  const span = b.done - b.at;
  return span > 0 ? Math.max(0, Math.min(1, (now - b.at) / span)) : 1;
}

/** The profile with a build that is done at `now` standing (its level raised, nothing building); the same object when nothing changes. */
export function finishBuild<P extends Built>(p: P, now: number): P {
  const b = p.building;
  if (!b || now < b.done) return p;
  if (b.what === "factory") {
    const rose = [...(p.factoryRose ?? []).filter((r) => r.level !== b.level), { level: b.level, at: b.done }];
    return { ...p, factory: Math.max(p.factory, b.level), building: null, factoryRose: rose };
  }
  return { ...p, hideout: { ...p.hideout, [b.what]: Math.max(p.hideout[b.what], b.level) }, building: null };
}

/**
 * The factory's level as it stood at `at` (ms): a level building counts from when it stands, and each
 * level that stood (`factoryRose`, every one kept, whatever stood after it) not before. What fights
 * reckoned for the hours the player was away read (`awayAttackSteps()`), so a level that stood while
 * they were away defends only after it stood, whether or not the camp has looked or built since.
 */
export function factoryAt(p: Pick<Built, "factory" | "building" | "factoryRose">, at: number): number {
  const b = p.building;
  let level = b?.what === "factory" && at >= b.done ? Math.max(p.factory, b.level) : p.factory;
  for (const r of p.factoryRose ?? []) if (at < r.at) level = Math.min(level, r.level - 1);
  return level;
}

/** A saved `factoryRose`: the factory's levels with finite times, one entry a level; anything else dropped. */
export function parseFactoryRose(raw: unknown): FactoryRise[] {
  if (!Array.isArray(raw)) return [];
  const out: FactoryRise[] = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const { level, at } = e as Record<string, unknown>;
    if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > FACTORY.levels.length - 1 || typeof at !== "number" || !Number.isFinite(at)) continue;
    if (!out.some((r) => r.level === level)) out.push({ level: level as number, at });
  }
  return out;
}

/** A saved `building`: a known module or the factory at a level it has, with finite times; anything else is none. */
export function parseBuilding(raw: unknown): Building | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const what = o.what;
  const top = what === "factory" ? FACTORY.levels.length - 1 : typeof what === "string" && what in HIDEOUT ? HIDEOUT[what as ModuleId].levels.length : -1;
  if (top < 1 || !Number.isInteger(o.level) || (o.level as number) < 1 || (o.level as number) > top) return null;
  const at = o.at, done = o.done;
  if (typeof at !== "number" || typeof done !== "number" || !Number.isFinite(at) || !Number.isFinite(done) || done < at) return null;
  return { what: what as Building["what"], level: o.level as number, at, done };
}
