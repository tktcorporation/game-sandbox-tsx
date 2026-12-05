/*
 * 留守の AI の攻めを戦わせる（docs/ringfall/defence-layout.md ③）: an AI player's attack on a holding
 * is a sortie played headless by the bot (sim/bot.ts) against the owner's defence as it is laid out
 * (`Start.sortie.layout`), its factory and its 島の守り. Undrawn, to its end (`SORTIE.time` at most).
 * The stars and the track (`State.replay`) go into 攻められた記録 as a real sortie's do. The same
 * attack plays the same: the run, the bot and the fields they read are seeded (`newRun()` empties
 * the fields' cache).
 */
import { Bot, SKILLS } from "../sim/bot";
import { FACTORY_TOP, SORTIE } from "../sim/config";
import { poiRegion, type NodeId } from "../sim/map";
import type { Replay } from "../sim/replay";
import { newRun, starterKit } from "../sim/state";
import { step } from "../sim/step";
import type { DefenceLayout } from "./defence-layout";
import { starsForRaid } from "./trophies";

/** What one attack is: the holding, the attacker's factory level, the holding's defence and the attack's seed. */
export interface AwayFightIn {
  node: NodeId;
  /** The attacker's factory level (`AWAY.perLevel` holdings of the owner's make one). */
  attack: number;
  factory: number;
  aid: number;
  layout?: DefenceLayout;
  seed: number;
}

/** How it ended: the core taken or not, the stars, and the track. */
export interface AwayFightOut {
  captured: boolean;
  stars: 0 | 1 | 2 | 3;
  replay?: Replay;
}

/** Plays an attack and tells how it ended. */
export type AwayFight = (o: AwayFightIn) => AwayFightOut;

/**
 * The bot's skill for an attacker of factory `attack`: beginner below a third of the factory's top,
 * casual below two thirds, good above. (docs/ringfall/defence-layout.md: the AI's strength as a skill.)
 */
export const attackerSkill = (attack: number): number => (attack < FACTORY_TOP / 3 ? 0 : attack < (FACTORY_TOP * 2) / 3 ? 1 : 2);

/** The ticks an attack plays at most: its time and a little over, so a stuck run still ends. */
const LIMIT = (SORTIE.time + 30) * 60;

/**
 * Where a fight stands while it plays: a share that grows toward 1 as it goes on (half at `HALF` seconds,
 * since most end well before `SORTIE.time`), and the track so far (`State.replay`).
 */
export interface AwayFightNow {
  share: number;
  replay?: Replay;
}

/** Ticks played between two looks at a fight (`awayFightSteps()`): about a second of the sortie. */
const SLICE = 60;
/** Seconds into a fight at which its share reads a half. */
const HALF = 60;

/**
 * The bot's sortie on the holding, played `SLICE` ticks at a time: each `yield` tells how far it has gone,
 * so a caller can let the page draw between slices or tell the player. It ends as `awayFight()` does.
 */
export function* awayFightSteps(o: AwayFightIn): Generator<AwayFightNow, AwayFightOut, void> {
  const s = newRun(o.seed, starterKit(), poiRegion(o.node).id, {
    sortie: { id: o.node, owner: "me", factory: o.factory, aid: o.aid, N: 1, M: 1, ...(o.layout ? { layout: o.layout } : {}) },
  });
  const bot = new Bot(SKILLS[attackerSkill(o.attack)]!, o.seed ^ 0x5bd1);
  let prev = false;
  for (let n = 0; s.phase !== "done" && n < LIMIT; n++) {
    if (n && n % SLICE === 0) yield { share: n / (n + HALF * 60), ...(s.replay ? { replay: s.replay } : {}) };
    const inp = bot.input(s);
    step(s, inp, prev);
    prev = inp.crouch;
  }
  const a = s.attack;
  const captured = !!a && s.stats.captured.includes(a.id);
  const stars = a ? starsForRaid({ halfDefence: a.defenceDealt >= a.defenceMax / 2, captured, extracted: s.outcome === "extracted" }) : 0;
  return { captured, stars, ...(s.replay ? { replay: s.replay } : {}) };
}

/** The bot's sortie on the holding: `newRun()` with the owner's defence, stepped undrawn to its end. */
export const awayFight: AwayFight = (o) => {
  const g = awayFightSteps(o);
  for (;;) {
    const n = g.next();
    if (n.done) return n.value;
  }
};
