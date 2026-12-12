import { BARRACKS, KINDS, LEVEL_MAX } from "../sim/kinds";
import { LAYOUTS } from "../sim/layouts";
import { SPOTS } from "../sim/spots";
import { parseDefence, type Posted, type Rival } from "./versus";

/*
 * The AI players (docs/keep/design.md, 人が少ないうちの相手): while too few people play, the
 * server stands defences of its own among theirs, so that 相手を探す finds someone and a defence
 * is attacked while its owner is away. Shared by the browser and the Worker (worker/keep.ts):
 * plain data in and out, no clock and no randomness of its own.
 *
 * After the practice of games that start with few players:
 * - bots fill only the slots people leave empty, and step back as people come (Stargrid's saved
 *   fleets: four bots seed the pool until players fill it; Battlefield and Rainbow Six fill empty
 *   slots with bots): 相手を探す draws from the nearest `VERSUS.near` people and tops the list up
 *   with bots, and bots attack a defence only while fewer than that many people are about;
 * - a bot is named as one (Boom Beach names the Blackguard's bases apart from players'; hiding bots
 *   among players is what players resent, PC Gamer): the card and the record mark it AI, as
 *   RINGFALL marks its AI islands;
 * - a bot's attack while the owner is away is reckoned when the owner next looks (`GET /api/keep/me`),
 *   never by a clock (RINGFALL's away attacks, `meta/away-attacks.ts`): an hour away is a draw.
 *
 * The bots are this list. The Worker puts them in the database on its first request and keeps them
 * as written here (`worker/keep.ts` ensureBots()); a bot taken off the list is taken out of the
 * database with its matches and attacks, so `BOTS = []` takes every bot out.
 */

export interface Bot {
  /** Its id: the server's public id for it, `botId(n)`. */
  n: number;
  name: string;
  /** Trophies it starts with; they move with its attacks as anyone's. */
  trophies: number;
  /** The AI layout its defence is taken from, cut to the barracks' room. */
  layout: "light" | "middle" | "heavy";
  /** The level its soldiers stand at. */
  level: number;
}

export const BOT = {
  /** The chance, each hour the owner was away, that a bot attacks their defence. */
  perHour: 0.35,
  /** Attacks by bots reckoned at one look, at most. */
  max: 3,
  /** Hours away reckoned at one look, at most: a week away is a day. */
  hours: 24,
  /** The bots an attacker is drawn from: the nearest this many by trophies. */
  near: 3,
};

/** A bot's public id: a fixed UUID beginning 00000000-b07, so a bot is told apart at a glance in the tables. */
export const botId = (n: number) => `00000000-b070-4000-8000-${n.toString(16).padStart(12, "0")}`;

export const BOTS: readonly Bot[] = [
  { n: 1, name: "砂の番兵", trophies: 0, layout: "light", level: 1 },
  { n: 2, name: "涸れ川の見張り", trophies: 15, layout: "light", level: 1 },
  { n: 3, name: "崩れ壁の隊", trophies: 35, layout: "light", level: 2 },
  { n: 4, name: "錆びた門番", trophies: 60, layout: "middle", level: 1 },
  { n: 5, name: "灰の哨戒隊", trophies: 90, layout: "middle", level: 2 },
  { n: 6, name: "古い給水塔", trophies: 130, layout: "light", level: 3 },
  { n: 7, name: "北の砲台", trophies: 170, layout: "heavy", level: 1 },
  { n: 8, name: "赤い塔の守り", trophies: 220, layout: "middle", level: 3 },
  { n: 9, name: "黒い盾", trophies: 280, layout: "heavy", level: 2 },
  { n: 10, name: "夜明けの砦", trophies: 350, layout: "heavy", level: 3 },
  { n: 11, name: "鉄の核", trophies: 430, layout: "middle", level: 4 },
  { n: 12, name: "静かな砦", trophies: 520, layout: "heavy", level: 4 },
];

/**
 * A bot's defence: its layout's soldiers on the posts they stand at, in the layout's order, while
 * the barracks has room and the post takes the kind; every one at the bot's level.
 */
export function botDefence(b: Bot): Posted[] {
  const layout = LAYOUTS.find((l) => l.id === b.layout) ?? LAYOUTS[0];
  const out: Posted[] = [];
  let room = 0;
  for (const p of layout.soldiers) {
    const s = SPOTS.find((s) => Math.hypot(s.x - p.x, s.z - p.z) < 1.5 && Math.abs(s.y - p.y) < 1);
    if (!s || s.not.includes(p.kind) || out.some((o) => o.spot === s.id)) continue;
    if (room + KINDS[p.kind].slots > BARRACKS.slots) continue;
    room += KINDS[p.kind].slots;
    out.push({ spot: s.id, kind: p.kind, level: Math.min(LEVEL_MAX, Math.max(1, b.level)) });
  }
  return parseDefence(out) ?? [];
}

/** How strong a defence or an attacker is: the room its soldiers take times their levels, as `rivalStars()` reads it. */
export const power = (soldiers: readonly Posted[]) => soldiers.reduce((n, s) => n + KINDS[s.kind].slots * s.level, 0);

/** The chance a bot of `attacker` power takes the core of a defence of `defence` power: even when they match, 15% to 85%. */
export function botWins(attacker: number, defence: number): number {
  const p = 0.5 + (attacker - defence) / (BARRACKS.slots * LEVEL_MAX);
  return Math.min(0.85, Math.max(0.15, p));
}

/** A bot's attack while the owner was away, as reckoned. */
export interface BotAttack {
  bot: string;
  at: number;
  won: boolean;
  downs: number;
  total: number;
}

/** A bot as the reckoning reads it: its id, trophies, shield and power. */
export interface BotNow {
  id: string;
  trophies: number;
  shield: number;
  power: number;
}

/**
 * The bots' attacks on a defence over the hours from `from` (each hour a draw of `BOT.perHour`, at
 * most `BOT.max`): by one of the `BOT.near` bots nearest the owner's trophies at that moment and
 * not shielded, none while the owner's shield lasts, which a core taken renews. `rand()` draws in
 * [0, 1). The owner's trophies and shield move as each attack lands, the bots' as well.
 */
export function botAttacks(
  owner: { trophies: number; shield: number; soldiers: readonly Posted[] },
  bots: readonly BotNow[],
  from: number,
  hours: number,
  rand: () => number,
  move: (won: boolean) => { attacker: number; defender: number },
  shieldMs: number,
): BotAttack[] {
  const out: BotAttack[] = [];
  const total = owner.soldiers.length;
  if (!total || !bots.length) return out;
  const def = power(owner.soldiers);
  const state = bots.map((b) => ({ ...b }));
  let trophies = owner.trophies;
  let shield = owner.shield;
  for (let h = 0; h < Math.min(hours, BOT.hours) && out.length < BOT.max; h++) {
    if (rand() >= BOT.perHour) continue;
    const at = Math.round(from + (h + rand()) * 3_600_000);
    if (at < shield) continue;
    const free = state.filter((b) => b.shield <= at).sort((a, b) => Math.abs(a.trophies - trophies) - Math.abs(b.trophies - trophies));
    if (!free.length) continue;
    const near = free.slice(0, BOT.near);
    const bot = near[Math.min(near.length - 1, Math.floor(rand() * near.length))];
    const won = rand() < botWins(bot.power, def);
    // A core taken: most of the defence went down on the way. Held: some of it.
    const share = won ? 0.5 + 0.5 * rand() : 0.6 * rand();
    const downs = Math.min(total, Math.max(0, Math.round(total * share)));
    const m = move(won);
    trophies = Math.max(0, trophies + m.defender);
    bot.trophies = Math.max(0, bot.trophies + m.attacker);
    if (won) shield = at + shieldMs;
    out.push({ bot: bot.id, at, won, downs, total });
  }
  return out;
}

/**
 * An opponent for a browser with no server (no database, offline, `npm run dev` unbound): the AI
 * player after `skip` in the list, the first at first, its defence as the server would stand it.
 * Nothing keeps its result. `none` when there are no bots.
 */
export function localRival(skip?: string): Rival | "none" {
  if (!BOTS.length) return "none";
  const b = BOTS[(BOTS.findIndex((b) => botId(b.n) === skip) + 1) % BOTS.length];
  return { id: botId(b.n), name: b.name, trophies: b.trophies, soldiers: botDefence(b), bot: true };
}
