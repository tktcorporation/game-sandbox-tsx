import { FACTORY, FACTORY_TOP, type EnemyKind } from "../sim/config";

/*
 * How a holding's defence is laid out (docs/ringfall/defence-layout.md): each holding that can be
 * attacked has `DEFENCE_SPOTS` places round its core (`defenceSpots()` in sim/defence.ts), and the
 * owner puts one of the factory's pieces on each. Light: no world is built here, so the profile, the
 * Worker and the screens read it without the map.
 */

/** How many places a holding's defence has. */
export const DEFENCE_SPOTS = 6;

/** What each place is, in order: by the core, on the way in, up high, at cover (twice), behind the core. */
export type SpotRole = "core" | "gate" | "high" | "cover" | "back";
export const SPOT_ROLES: readonly SpotRole[] = ["core", "gate", "high", "cover", "cover", "back"];

/** A piece of the factory's defence: one of its robots, or one of its turrets (a heavy that never leaves its place). */
export type DefencePiece = "grunt" | "heavy" | "drone" | "charger" | "turret";
export const DEFENCE_PIECES: readonly DefencePiece[] = ["grunt", "heavy", "drone", "charger", "turret"];

/** What stands on each place, in the order of `SPOT_ROLES`; null for nothing. */
export type DefenceLayout = (DefencePiece | null)[];

/** The layouts of the player's holdings, by node id. */
export type Layouts = Partial<Record<string, DefenceLayout>>;

/** A layout with nothing placed. */
export const emptyLayout = (): DefenceLayout => Array<DefencePiece | null>(DEFENCE_SPOTS).fill(null);

/**
 * The pieces a holding's defence has at factory level `factory` with `aid` grunts of 島の守り:
 * the factory's kinds, then its turrets, then the 島の守り grunts. Every holding has the same.
 */
export function defencePieces(factory: number, aid: number, aidCap: number): DefencePiece[] {
  const lv = FACTORY.levels[Math.max(0, Math.min(FACTORY_TOP, Math.round(factory) || 0))];
  const grunts = Math.max(0, Math.min(aidCap, Math.floor(aid) || 0));
  return [...(lv.kinds as DefencePiece[]), ...Array<DefencePiece>(lv.turrets).fill("turret"), ...Array<DefencePiece>(grunts).fill("grunt")];
}

/**
 * Which of the layout's places stand a piece out of `pieces`: a place keeps its piece while the
 * pieces have one left of that kind, in the order of the places; the rest of the pieces are left
 * over. A layout naming more of a kind than the factory has (the factory changed) places what there is.
 */
export function placePieces(layout: readonly (DefencePiece | null)[] | undefined, pieces: readonly DefencePiece[]): { placed: (DefencePiece | null)[]; rest: DefencePiece[] } {
  const rest = [...pieces];
  const placed = emptyLayout();
  for (let i = 0; i < DEFENCE_SPOTS; i++) {
    const want = layout?.[i] ?? null;
    if (!want) continue;
    const k = rest.indexOf(want);
    if (k < 0) continue;
    rest.splice(k, 1);
    placed[i] = want;
  }
  return { placed, rest };
}

/** Whether a layout places nothing. */
export const isEmptyLayout = (l: readonly (DefencePiece | null)[] | undefined) => !l || l.every((p) => !p);

/** A saved layout: `DEFENCE_SPOTS` entries of known pieces or null; anything unreadable, nothing placed. */
export function parseLayout(raw: unknown): DefenceLayout {
  const out = emptyLayout();
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < DEFENCE_SPOTS; i++) {
    const p = raw[i];
    if (typeof p === "string" && (DEFENCE_PIECES as readonly string[]).includes(p)) out[i] = p as DefencePiece;
  }
  return out;
}

/** Saved layouts, kept only for the node ids `ids` and only where something is placed. */
export function parseLayouts(raw: unknown, ids: readonly string[]): Layouts {
  const out: Layouts = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  for (const id of ids) {
    if (!Object.prototype.hasOwnProperty.call(r, id)) continue;
    const l = parseLayout(r[id]);
    if (!isEmptyLayout(l)) out[id] = l;
  }
  return out;
}

/** The kind of robot a piece stands as: a turret is a heavy that never leaves its place. */
export const pieceKind = (p: DefencePiece): EnemyKind => (p === "turret" ? "heavy" : p);
