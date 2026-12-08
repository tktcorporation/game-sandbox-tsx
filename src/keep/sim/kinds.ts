/*
 * The soldiers' kinds (docs/keep/design.md, 兵士): each moves and fights its own way, so where it
 * stands decides what it is good for. Metres and seconds; angles in radians.
 *
 * Numbers start from Ringfall's robots (src/ringfall/config.ts: the grunt's 45 m sight and 0.6 s
 * wind-up, the heavy's slow turn, the charger's lunge) and are cut to a fight against one player
 * who goes room by room.
 */

export type Kind = "rifle" | "heavy" | "charger" | "sniper" | "turret" | "drone";

export interface Weapon {
  /** Seconds of wind-up (the glow) before a burst. */
  telegraph: number;
  shots: number;
  /** Seconds between the shots of a burst. */
  gap: number;
  /** Seconds after a burst before the next wind-up. */
  cooldown: number;
  dmg: number;
  /** Bolt speed, m/s. */
  speed: number;
  /** Spread of a shot as an angle (one standard deviation). */
  stray: number;
  /** Fires out to this far. */
  range: number;
  /** Cannot fire closer than this (the sniper's blind spot). */
  minRange: number;
}

export interface KindSpec {
  name: string;
  /** Room it takes in the barracks' slots. */
  slots: number;
  hp: number;
  /**
   * Body: an upright cylinder `r` wide, `h` tall; the head (the weak point, Ringfall's lens) a
   * sphere `headR` across at `head` over the feet and `fwd` ahead of the middle. A head over the
   * body ends the body below it; one ahead of it (the charger's) sits on the body's front.
   */
  r: number;
  h: number;
  head: number;
  headR: number;
  fwd: number;
  /**
   * Being shot (Ringfall's STAGGER): damage within a short window past `share` of its health
   * reels it back for `time` s, losing a wind-up or burst it was in.
   */
  stagger: { share: number; time: number };
  /** How far it sees, and half the angle of its cone. */
  sight: number;
  cone: number;
  /** Turn rate. */
  turn: number;
  /** Walking speed; 0 holds its post. */
  speed: number;
  /** How far from its post it walks after the player. */
  leash: number;
  /** Seconds to notice the player seen up close, and at the edge of its sight. */
  fillNear: number;
  fillFar: number;
  /** How far either side of its post's facing it may turn (π: any way). */
  arc: number;
  weapon: Weapon | null;
}

export const KINDS: Record<Kind, KindSpec> = {
  // Holds its post at cover and shoots; walks after a sound within its leash.
  rifle: {
    name: "歩兵", slots: 1, hp: 180, r: 0.5, h: 1.9, head: 1.68, headR: 0.22, fwd: 0.07, stagger: { share: 0.45, time: 0.6 },
    sight: 42, cone: 1.0, turn: 3.0, speed: 3.2, leash: 12, fillNear: 0.35, fillFar: 1.4, arc: Math.PI,
    weapon: { telegraph: 0.55, shots: 3, gap: 0.14, cooldown: 1.9, dmg: 11, speed: 120, stray: 0.028, range: 46, minRange: 0 },
  },
  // Slow, hard to bring down, never leaves its spot: a door held shut.
  heavy: {
    name: "重装", slots: 2, hp: 460, r: 0.68, h: 2.2, head: 1.95, headR: 0.26, fwd: 0.05, stagger: { share: 0.22, time: 0.5 },
    sight: 38, cone: 0.9, turn: 1.5, speed: 0, leash: 0, fillNear: 0.4, fillFar: 1.6, arc: Math.PI,
    weapon: { telegraph: 0.8, shots: 5, gap: 0.12, cooldown: 2.4, dmg: 9, speed: 110, stray: 0.034, range: 40, minRange: 0 },
  },
  // Hides crouched, then rushes whoever comes close and strikes.
  charger: {
    name: "突撃", slots: 1, hp: 150, r: 0.68, h: 1.45, head: 0.95, headR: 0.3, fwd: 0.62, stagger: { share: 0.3, time: 0.7 },
    sight: 14, cone: 1.25, turn: 5, speed: 8.5, leash: 26, fillNear: 0.15, fillFar: 0.5, arc: Math.PI,
    weapon: null,
  },
  // Sees and hits from far, but nothing inside its blind spot; the wind-up shows as a laser.
  sniper: {
    name: "狙撃", slots: 2, hp: 120, r: 0.5, h: 1.9, head: 1.68, headR: 0.22, fwd: 0.07, stagger: { share: 0.45, time: 0.6 },
    sight: 95, cone: 0.6, turn: 1.8, speed: 0, leash: 0, fillNear: 0.5, fillFar: 2.4, arc: Math.PI,
    weapon: { telegraph: 1.4, shots: 1, gap: 0, cooldown: 3.0, dmg: 52, speed: 400, stray: 0.005, range: 95, minRange: 11 },
  },
  // Fixed to its spot and facing: fast bursts across its arc, blind behind.
  turret: {
    name: "砲台", slots: 2, hp: 320, r: 0.7, h: 1.4, head: 0, headR: 0, fwd: 0, stagger: { share: 99, time: 0 },
    sight: 34, cone: 0.9, turn: 2.2, speed: 0, leash: 0, fillNear: 0.25, fillFar: 0.8, arc: 0.9,
    weapon: { telegraph: 0.35, shots: 8, gap: 0.08, cooldown: 1.6, dmg: 5, speed: 140, stray: 0.04, range: 34, minRange: 0 },
  },
  // Flies a loop over its post, sees all round, and tells every soldier near where the player is.
  drone: {
    name: "見張り", slots: 1, hp: 60, r: 0.55, h: 0.5, head: 0, headR: 0.24, fwd: 0.42, stagger: { share: 0.35, time: 0.45 },
    sight: 30, cone: Math.PI, turn: 3, speed: 4, leash: 0, fillNear: 0.4, fillFar: 0.9, arc: Math.PI,
    weapon: null,
  },
};

/** The drone's loop: its radius, and how high over its post it flies. */
export const DRONE = { radius: 9, height: 8, tell: 50 };
/** The charger's rush: the distance that wakes it, the strike's reach, wind-up, damage and pause. */
export const CHARGE = { wake: 11, reach: 1.7, windup: 0.32, dmg: 28, cooldown: 1.1 };

/** A level's gain: health and damage grow a little each level. */
export const levelHp = (level: number) => 1 + 0.12 * (level - 1);
export const levelDmg = (level: number) => 1 + 0.08 * (level - 1);

/**
 * The player's own defence, after Clash of Clans' army camps: soldiers on the fort's posts (`SPOTS`)
 * up to `slots` of the barracks' room, each kind taking its `KINDS[].slots`, standing at the level
 * the barracks has raised it to. A new profile starts with the AI's light layout, its posts filled.
 */
export const BARRACKS = { slots: 16 };

/** The highest level a kind is raised to (the barracks' `UPGRADE`). */
export const LEVEL_MAX = 5;
