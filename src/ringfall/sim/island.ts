import { CONTESTED_OUTER_IDS } from "../meta/contested-outer-table";
import { BIN_VALUABLES, CORE, ENEMIES, FACTORY, FACTORY_TOP, PLATE, STRENGTH, TOP_BINS, VAULT, type EnemyKind, type ValuableKind } from "./config";
import { rivalOf, type PoiHold } from "./holds";
import { NODES, PACKS, POIS, REGIONS, regionHere, TIER, nodeIndex, type Member, type NodeId, type Squad } from "./map";
import { mix } from "./state";

/*
 * What a POI's standing on the island (meta/island.ts) means inside a raid: whether its robots
 * stand there. The rules that move a POI from one standing to another live in the meta.
 *
 * Contested outer hubs (作り順②) held by another player stand a garrison from that owner's
 * 工場の部隊 and 島の守り (extra grunts), not the authored POI squads.
 */

export type { PoiHold, RivalHold } from "./holds";

/**
 * Outer-edge hubs contested with neighbours (must match `CONTESTED_SHORES` / contested-outer-table):
 * map-derived list frozen for the Worker; checked by scripts/ringfall-contested-outer.ts.
 */
export const CONTESTED_POIS: readonly NodeId[] = CONTESTED_OUTER_IDS as readonly NodeId[];

export const isContestedPoi = (poi: number | NodeId | string): boolean =>
  typeof poi === "number"
    ? (CONTESTED_POIS as readonly string[]).includes(POIS[poi]?.id ?? "")
    : (CONTESTED_POIS as readonly string[]).includes(poi);

/** Extra grunts from 島の守り joining a contested defence (a sortie's defence). */
export const DEFENCE_AID = 2;

/** The squad guarding a POI's vault: the one with a member in armour plate. */
export const isVaultGuard = (sq: Squad) => sq.members.some((m) => m.plate !== undefined);

/** Factory kinds for defence at level `factory` (clamped). */
export const defenceKinds = (factory: number): EnemyKind[] =>
  FACTORY.levels[Math.max(0, Math.min(FACTORY_TOP, Math.round(factory) || 0))].kinds;

/**
 * Members of a contested defence squad at POI `poi`: factory kinds, then up to `aid` grunts from
 * 島の守り, standing round the node's core.
 */
export function defenceMembers(poi: number, factory: number, aid = 0): Member[] {
  const kinds: EnemyKind[] = [...defenceKinds(factory), ...Array(Math.max(0, Math.min(DEFENCE_AID, Math.floor(aid)))).fill("grunt" as EnemyKind)];
  const id = POIS[poi]?.id as NodeId | undefined;
  const n = id !== undefined ? NODES[nodeIndex(id)] : undefined;
  const cx = n?.core.x ?? POIS[poi]?.x ?? 0;
  const cz = n?.core.z ?? POIS[poi]?.z ?? 0;
  const cy = n?.core.y;
  return kinds.map((kind, i) => {
    const a = (i / Math.max(1, kinds.length)) * Math.PI * 2;
    const r = 4 + (i % 3);
    return { kind, x: cx + Math.sin(a) * r, z: cz - Math.cos(a) * r, ...(cy !== undefined ? { y: cy } : {}), face: a + Math.PI };
  });
}

/** One squad defending a contested hub from the owner's 工場 + 島の守り. */
export function rivalDefenceSquad(poi: number, factory: number, aid = 0): Squad {
  return { name: `守備·${POIS[poi]?.id ?? poi}`, members: defenceMembers(poi, factory, aid) };
}

/**
 * Total HP+shield pool of a contested defence (★1 = half of this dealt).
 * Kinds only — positions unused.
 */
export function defencePool(factory: number, aid = 0): number {
  const kinds: EnemyKind[] = [...defenceKinds(factory), ...Array(Math.max(0, Math.min(DEFENCE_AID, Math.floor(aid)))).fill("grunt" as EnemyKind)];
  return kinds.reduce((sum, kind) => {
    const k = ENEMIES[kind];
    return sum + k.hp + k.shield;
  }, 0);
}

/**
 * The squads of POI `poi` that stand in a raid: the enemy's authored squads while it holds it;
 * for a contested hub another player holds, that owner's factory (+ 島の守り grunts) when
 * `defence` names their factory level; otherwise none.
 */
export const garrison = (poi: number, hold: PoiHold, defence?: { factory: number; aid?: number }): Squad[] => {
  if (hold === "foe") return POIS[poi].squads;
  const who = rivalOf(hold);
  if (!who || !isContestedPoi(poi) || defence === undefined) return [];
  return [rivalDefenceSquad(poi, defence.factory, defence.aid ?? 0)];
};

/** Whether a rival-held contested hub has a standing defence this raid. */
export const hasRivalDefence = (poi: number, hold: PoiHold, defenceOf: (owner: string) => number | undefined): boolean => {
  const who = rivalOf(hold);
  return !!who && isContestedPoi(poi) && defenceOf(who) !== undefined;
};

/** A hash of the raid's seed and a salt, for choices that must not draw on the raid's random numbers. */
const seeded = (seed: number, salt: number, k: number) => mix(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b) ^ Math.imul(k + 1, 0xc2b2ae35));

/**
 * The drone packs flying in a raid from `seed` at the enemy's strength `level`: in each region,
 * as many of its packs as the level gives, picked from the seed. All of them at the levels that fly every pack.
 */
export function activePacks(seed: number, level: number): Squad[] {
  const want = STRENGTH.levels[level].packs;
  const keep = new Set<Squad>();
  for (const r of REGIONS) {
    const mine = PACKS.map((sq, i) => ({ sq, i })).filter(({ sq }) => regionHere(sq.patrol?.[0] ?? { x: 0, z: 0 }).id === r.id);
    const n = Math.min(mine.length, want[r.id]);
    if (n >= mine.length) mine.forEach(({ sq }) => keep.add(sq));
    else [...mine].sort((a, b) => seeded(seed, 0x51, a.i) - seeded(seed, 0x51, b.i)).slice(0, n).forEach(({ sq }) => keep.add(sq));
  }
  return PACKS.filter((sq) => keep.has(sq));
}

/** The tier of POI `poi`'s garrison plates: its node's tier (`TIER`), 0 for the titan's pad. */
export const poiTier = (poi: number): number => TIER[POIS[poi]?.id as NodeId] ?? 0;

/** The tier a POI's bins are filled by (`BIN_VALUABLES`): its node's, the boss's pad as the deepest. */
export const lootTier = (poi: number): number => (POIS[poi]?.boss ? 3 : poiTier(poi));

/**
 * The valuables a bin may hold, as lists of weighted kinds or sets: a vault's sets, a top bin's
 * kinds, a plain bin's by its POI's tier. Cores lie only at the deep POIs (`CORE.tier`), in their
 * vaults and top bins (a top bin stands outside its POI's ground, in `EXTRA_BINS`, and is deep by
 * the POI whose table it names).
 */
export function binLoot(b: { poi: number; top: boolean; vault: boolean; outside: boolean }): { sets: ValuableKind[][] } | { kinds: [ValuableKind, number][] } {
  const tier = lootTier(b.poi);
  const deep = tier >= CORE.tier && (b.top || !b.outside);
  if (b.vault) return { sets: deep ? VAULT.valuables.deep : VAULT.valuables.shallow };
  return { kinds: b.top ? (deep ? TOP_BINS.deep : TOP_BINS.shallow) : BIN_VALUABLES[Math.min(tier, BIN_VALUABLES.length - 1)] };
}

/** Whether a bin may hold `kind` (`binLoot()`). */
export function binHolds(b: { poi: number; top: boolean; vault: boolean; outside: boolean }, kind: ValuableKind): boolean {
  const l = binLoot(b);
  return "sets" in l ? l.sets.some((set) => set.includes(kind)) : l.kinds.some(([k]) => k === kind);
}

/** Whether a grunt or heavy numbered `id` of a garrison of tier `tier` in a raid from `seed` wears that tier's plate (`PLATE.garrison`). */
export const tierPlated = (seed: number, id: number, tier: number) => tier > 0 && (seeded(seed, 0x7b, id) % 10_000) / 10_000 < PLATE.garrison[tier];
