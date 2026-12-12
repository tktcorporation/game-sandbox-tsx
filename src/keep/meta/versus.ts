import { BARRACKS, KINDS, LEVEL_MAX, type Kind } from "../sim/kinds";
import type { Layout, Placed } from "../sim/layouts";
import { spotById, SPOTS } from "../sim/spots";

/*
 * Attacking another player's defence (docs/keep/design.md, 他の人の守りを攻める). Shared by the
 * browser and the Worker (worker/keep.ts), so it reads no profile and no raid: plain data in and out.
 *
 * After Clash of Clans' multiplayer battles:
 * - a defence is kept on the server as it was last placed (a snapshot), and an attack plays the
 *   snapshot it was given when it found its opponent: what the defender changes after that does not
 *   reach the attack;
 * - the opponent is found among those whose trophies are nearest, one of them at random, and 次の相手
 *   finds another; no one is found twice within `recentMs` of being attacked by the same player;
 * - a defence whose core was taken has a shield for `shieldMs`, found by no one;
 * - trophies move by the outcome: the attacker wins `win` for the core and loses `lose` without it,
 *   the defender loses `lost` or wins `held`.
 * An attack's result is taken only for an opponent the server found for that attacker within `matchMs`.
 */

export const VERSUS = {
  win: 30,
  lose: 10,
  lost: 20,
  held: 10,
  shieldMs: 60 * 60_000,
  matchMs: 30 * 60_000,
  recentMs: 60 * 60_000,
  /** Opponents drawn from: the nearest this many by trophies. */
  near: 10,
  /** A defence untouched this long is found by no one. */
  staleMs: 30 * 24 * 60 * 60_000,
  /** Attacks on a defence kept for its owner to read. */
  log: 20,
};

/** A soldier of a defence as the server keeps it: its post, kind and level. */
export interface Posted {
  spot: string;
  kind: Kind;
  level: number;
}

/** An opponent as found: who, their trophies, and their defence as it stood when found. */
export interface Rival {
  id: string;
  name: string;
  trophies: number;
  soldiers: Posted[];
  /** One of the server's AI players (meta/bots.ts), marked AI wherever shown. */
  bot?: boolean;
}

/** An attack on the player's own defence, as its owner reads it. */
export interface Attacked {
  by: string;
  /** Whether the attacker took the core. */
  won: boolean;
  downs: number;
  total: number;
  /** The defender's trophies moved by it. */
  delta: number;
  at: number;
  /** By one of the server's AI players (meta/bots.ts). */
  bot?: boolean;
}

const KIND_IDS = Object.keys(KINDS) as Kind[];

/** A defence as sent to the server, or null when any post, kind or level is not one the game has, or it takes more than the barracks' room. */
export function parseDefence(raw: unknown): Posted[] | null {
  if (!Array.isArray(raw) || raw.length > SPOTS.length) return null;
  const seen = new Set<string>();
  let room = 0;
  const out: Posted[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") return null;
    const { spot, kind, level } = r as Record<string, unknown>;
    if (typeof spot !== "string" || typeof kind !== "string" || !KIND_IDS.includes(kind as Kind)) return null;
    const s = spotById(spot);
    if (!s || seen.has(spot) || s.not.includes(kind as Kind)) return null;
    if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > LEVEL_MAX) return null;
    seen.add(spot);
    room += KINDS[kind as Kind].slots;
    out.push({ spot, kind: kind as Kind, level: level as number });
  }
  return room <= BARRACKS.slots ? out : null;
}

/** The player's defence as the server keeps it. */
export function postDefence(defence: Record<string, Kind>, levels: Record<Kind, number>): Posted[] {
  return SPOTS.filter((s) => defence[s.id]).map((s) => ({ spot: s.id, kind: defence[s.id], level: levels[defence[s.id]] ?? 1 }));
}

/** How hard a defence is, 1 to 3, by the room it takes times its levels: a new player's light layout is 1, a full barracks at Lv3 is 3. */
export function rivalStars(soldiers: readonly Posted[]): number {
  const power = soldiers.reduce((n, s) => n + KINDS[s.kind].slots * s.level, 0);
  return power <= BARRACKS.slots ? 1 : power <= 2.5 * BARRACKS.slots ? 2 : 3;
}

export const RIVAL = "rival:";

/** An opponent's defence as a layout to attack, each soldier on its post at its level. */
export function rivalLayout(r: Rival): Layout {
  const soldiers: Placed[] = [];
  for (const p of r.soldiers) {
    const s = spotById(p.spot);
    if (s) soldiers.push({ kind: p.kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw, level: p.level });
  }
  return { id: RIVAL + r.id, name: r.name, stars: rivalStars(r.soldiers), soldiers };
}

/** The trophies an attack moves: the attacker's and the defender's. */
export const trophyMove = (won: boolean) => (won ? { attacker: VERSUS.win, defender: -VERSUS.lost } : { attacker: -VERSUS.lose, defender: VERSUS.held });

/** A name as the server keeps it: trimmed, 1 to 16 characters, or null. */
export function parseName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  const n = [...t].length;
  return n >= 1 && n <= 16 ? t : null;
}

/** A new player's name, from their id: 守り手 and four digits. */
export const defaultName = (id: string) => `守り手${(parseInt(id.replace(/-/g, "").slice(0, 8), 16) % 10000).toString().padStart(4, "0")}`;
