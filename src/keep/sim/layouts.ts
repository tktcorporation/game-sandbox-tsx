import type { Kind } from "./kinds";

/*
 * The AI's layouts: the soldiers placed round the fort, three of them from light to heavy. Each
 * soldier names its spot (feet at y), the way it faces at rest (yaw 0 north, π south, π/2 east,
 * -π/2 west) and its level. `scripts/keep-check.ts` checks that every one stands on a floor.
 */

export interface Placed {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  level: number;
}

export interface Layout {
  id: string;
  name: string;
  /** How hard, 1 to 3, for the menu's marks. */
  stars: number;
  soldiers: Placed[];
}

const N = 0, S = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;
/** From the watchtower toward the court inside the gate: whoever comes through it, not the open ground past it (its idle sway, 0.35, kept clear of the south way in). */
const GATE = Math.atan2(20, -5);
const p = (kind: Kind, x: number, y: number, z: number, yaw: number, level = 1): Placed => ({ kind, x, y, z, yaw, level });

/** A few soldiers at each layer, the core held by one heavy. */
const LIGHT: Placed[] = [
  p("rifle", 2, 0, 24, S),
  p("drone", 0, 0, 20, S),
  p("rifle", -60, 0, 2, W),
  p("rifle", 64, 0, -30, E),
  p("rifle", 8, 0, -16, S),
  p("rifle", 10, 0, -36, S),
  p("heavy", 0, 0, -61, S),
  p("charger", -24, 0, -84, E),
];

/** High ground manned, each way in watched, a turret on the lobby's door. */
const MIDDLE: Placed[] = [
  p("sniper", -20, 6.8, 27, GATE, 2),
  p("rifle", 30, 5, 38.4, S),
  p("rifle", 3, 0, 24.5, S, 2),
  p("drone", 0, 0, 20, S),
  p("heavy", -66, 0, 1, E),
  p("rifle", -52, 0, -12, W),
  p("charger", -44, 0, -50, S),
  p("rifle", 57, 4.8, -6, E, 2),
  p("rifle", 64, 0, -30, E),
  p("drone", 50, 0, -50, E),
  p("rifle", -8, 0, -16, S, 2),
  p("turret", 0, 0, -41, S),
  p("charger", 24, 0, -52, W),
  p("heavy", 0, 0, -61, S, 2),
  p("rifle", -8, 5, -56, S),
];

/** Every layer held in depth, higher levels, the hall a killing ground. */
const HEAVY: Placed[] = [
  p("sniper", -50, 9, 62, 1.15, 3),
  p("sniper", -20, 6.8, 27, GATE, 3),
  p("rifle", 30, 5, 38.4, S, 3),
  p("rifle", -40, 5, 38.4, S, 3),
  p("rifle", 3, 0, 24.5, S, 3),
  p("charger", 46, 0, 26, S, 2),
  p("drone", 0, 0, 20, S, 2),
  p("heavy", -66, 0, 1, E, 3),
  p("turret", -48, 0, -6, W, 2),
  p("sniper", -66, 3.6, -60, S, 2),
  p("charger", -44, 0, -50, S, 2),
  p("rifle", 57, 4.8, -6, E, 3),
  p("turret", 64, 0, -34, E, 2),
  p("rifle", 50, 0, -40, E, 2),
  p("drone", 50, 0, -50, E, 2),
  p("rifle", -8, 0, -16, S, 3),
  p("rifle", 12, 0, -24, S, 3),
  p("turret", 0, 0, -41, S, 3),
  p("charger", 24, 0, -52, W, 3),
  p("charger", -24, 0, -84, E, 3),
  p("heavy", 0, 0, -61, S, 3),
  p("heavy", -8, 0, -78, E, 3),
  p("rifle", -8, 5, -56, S, 3),
  p("rifle", 10, 5, -75, W, 3),
];

export const LAYOUTS: Layout[] = [
  { id: "light", name: "見張り", stars: 1, soldiers: LIGHT },
  { id: "middle", name: "固め", stars: 2, soldiers: MIDDLE },
  { id: "heavy", name: "砦", stars: 3, soldiers: HEAVY },
];

export { N, S, E, W };
