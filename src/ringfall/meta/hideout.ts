import { BIN_VALUABLES, CORE, HEALS, HIDEOUT, HIDEOUT_EFFECT, META, ROBOT_DROPS, TOP_BINS, VALUABLES, VAULT, type HealKind, type ModuleId, type ModuleLevel, type ValuableKind } from "../sim/config";
import { POIS, poiIndex, poiRegion, type PoiId } from "../sim/map";
import { lootTier } from "../sim/island";

/** Each module's built level (0 is unbuilt). */
export type Hideout = Record<ModuleId, number>;

/** The modules in the order the base lists them. */
export const MODULES = Object.keys(HIDEOUT) as ModuleId[];

export const emptyHideout = (): Hideout => Object.fromEntries(MODULES.map((m) => [m, 0])) as Hideout;

export const maxLevel = (m: ModuleId) => HIDEOUT[m].levels.length;

/** The level a module would build next, or null once it is complete. */
export const nextLevel = (h: Hideout, m: ModuleId): ModuleLevel | null => HIDEOUT[m].levels[h[m]] ?? null;

/** Every module is at its top level. */
export const hideoutDone = (h: Hideout) => MODULES.every((m) => h[m] >= maxLevel(m));

/** Valuables every level not yet built still asks for, by kind. */
export function stillNeeded(h: Hideout): Record<ValuableKind, number> {
  const out = Object.fromEntries(Object.keys(VALUABLES).map((k) => [k, 0])) as Record<ValuableKind, number>;
  for (const m of MODULES) for (const l of HIDEOUT[m].levels.slice(h[m])) for (const [k, n] of l.items) out[k] += n;
  return out;
}

export const stashCap = (h: Hideout) => META.stash + HIDEOUT_EFFECT.storage[h.storage];
export const pouchSlots = (h: Hideout) => META.pouch + HIDEOUT_EFFECT.pouch[h.pouch];
/** Heals the infirmary lends to every raid. */
export function infirmaryHeals(h: Hideout): Record<HealKind, number> {
  const add = HIDEOUT_EFFECT.infirmary[h.infirmary];
  return Object.fromEntries((Object.keys(HEALS) as HealKind[]).map((k) => [k, add[k] ?? 0])) as Record<HealKind, number>;
}

/**
 * Where a valuable is found: a POI's bins, the high-rises' top floors, the vaults (`share` is
 * its chance from one bin or vault), or a robot that drops it (`share` is the chance per kill).
 * `poi` is set for a named POI so the departure map / raid map can mark it.
 */
export interface Source {
  from: "bin" | "top" | "vault" | "robot";
  where: string;
  region: string;
  share: number;
  /** POI id when `where` is that POI's name (bins / titan). */
  poi?: PoiId;
}

/**
 * The places a valuable comes from, likeliest first, read from the loot data: the POIs' bins by
 * their tier, the top floors of the tall buildings, the vaults and the robots that drop it.
 */
export function sources(kind: ValuableKind): Source[] {
  const share = (list: [ValuableKind, number][]) => (list.find(([k]) => k === kind)?.[1] ?? 0) / list.reduce((n, [, w]) => n + w, 0);
  const inSets = (sets: ValuableKind[][]) => sets.filter((set) => set.includes(kind)).length / sets.length;
  const out: Source[] = [];
  POIS.forEach((p, i) => {
    const tier = lootTier(i);
    const deep = tier >= CORE.tier;
    // A deep POI's vault and top bins are where its cores lie: they count for the POI, so the map marks it.
    const s = Math.max(share(BIN_VALUABLES[Math.min(tier, BIN_VALUABLES.length - 1)]), deep && kind === "core" ? inSets(VAULT.valuables.deep) : 0);
    // A source at a POI is a "bin" whichever of its bins holds it: the hunt (`huntSpot()`) and the workshop's list read it so.
    if (s > 0) out.push({ from: "bin", where: p.name, region: poiRegion(p.id).name, share: s, poi: p.id });
  });
  const top = Math.max(share(TOP_BINS.deep), share(TOP_BINS.shallow));
  if (top > 0) out.push({ from: "top", where: "高い建物の最上階", region: "", share: top });
  if (kind !== "core" && inSets(VAULT.valuables.shallow) > 0) out.push({ from: "vault", where: "保管庫", region: "各地", share: inSets(VAULT.valuables.shallow) });
  if (ROBOT_DROPS.titan.includes(kind)) out.push({ from: "robot", where: "タイタン", region: poiRegion("pad").name, share: 1, poi: "pad" });
  if (ROBOT_DROPS.heavy.includes(kind)) out.push({ from: "robot", where: "ヘビー", region: "", share: 1 });
  const scrap = ROBOT_DROPS.scrap.find(([k]) => k === kind);
  if (scrap) out.push({ from: "robot", where: "ロボット", region: "", share: scrap[1] });
  return out.sort((a, b) => b.share - a.share);
}

/**
 * POIs that yield `kind` for the raid map / minimap goal marks: bins and fixed robot drops
 * (タイタン → 発着場). Vaults and unplaced robot drops have no POI and are left out.
 */
export const poisWith = (kind: ValuableKind): PoiId[] => [...new Set(sources(kind).flatMap((s) => (s.poi ? [s.poi] : [])))];

/**
 * Extra name tags for a goal on the map when the source's where-name is not the POI's name
 * (タイタン at 発着場). Drawn beside the goal mark so overlap culling does not drop them.
 */
export function goalTags(kind: ValuableKind): { poi: PoiId; tag: string }[] {
  const out: { poi: PoiId; tag: string }[] = [];
  for (const s of sources(kind)) {
    if (!s.poi) continue;
    const name = POIS[poiIndex(s.poi)]?.name;
    if (!name || s.where === name) continue;
    if (!out.some((t) => t.poi === s.poi && t.tag === s.where)) out.push({ poi: s.poi, tag: s.where });
  }
  return out;
}
