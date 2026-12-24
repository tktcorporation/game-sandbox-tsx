import { fieldUnit, standable, think } from "./ai.js";
import { lineClear } from "./combat.js";
import { boxes } from "./map.js";
import { dismantle } from "./parts.js";
import { init } from "./sim.js";

export const field = (p, enemies, objectives) => ({
  drill: true,
  limit: Infinity,
  p,
  boxes,
  enemies,
  think,
  front: 0,
  zone: -1,
  blockers: [],
  progress: [1, 1, 1],
  objectives,
});
// One robot in the plaza: no objective, clock, reward or save. `plain` stands the
// robot of the raids there instead, to compare the two in the same place.
export function bout(plain = false, x = 1) {
  const e = fieldUnit({ type: "Sentinel", x, z: -31, yaw: Math.PI, level: 1, patrol: 2 });
  if (!plain) dismantle(e);
  e.tactics = { ...e.tactics, leash: 60 };
  return init(
    field({ x: 3, z: -12, yaw: 0.08 }, [e], (g, dt) => {
      if (e.hp > 0) return;
      // Leave the wreck on screen for a moment before the round ends.
      g.after = (g.after || 0) + dt;
      if (g.after >= 1.1) g.end = "win";
    }),
  );
}

// A short run of fights whose robots cover each other's weakness, so the robot to
// take first is a different one each time.
export const waves = [
  // A runner forces the player off cover while the shooter fires.
  ["Sentinel", "Hound"],
  // A wall walks in front of the shooter.
  ["Bastion", "Sentinel"],
  // A mender puts back whatever comes off.
  ["Sentinel", "Sentinel", "Wisp"],
  // All of it at once.
  ["Bastion", "Sentinel", "Hound", "Wisp"],
];
// Robots share a wave, so each is lighter than the lone one of the bout.
export const share = { Sentinel: 0.55, Bastion: 1, Hound: 1, Wisp: 1 };
const sting = 0.8;
export const pace = { landing: 0.9, rest: 2.4, patch: 40, turns: 1.15 };
export const spots = [
  { x: 1, z: -30 },
  { x: -12, z: -28 },
  { x: 13, z: -30 },
  { x: 0, z: -24 },
  { x: -11, z: -11 },
  { x: 12, z: -10 },
];
// Forward, sideways: the wall stands ahead of the rest, the mender behind.
const ranks = { Bastion: [2.6, 0], Sentinel: [0, 0], Hound: [1, 4], Wisp: [-3, -2] };
export function land(g, types, plain) {
  const { p, boxes } = g;
  const from = (s) => Math.hypot(s.x - p.x, s.z - p.z);
  const eye = { x: p.x, y: 1.6, z: p.z };
  const score = (s) => Math.abs(from(s) - 17) + (lineClear(eye, { ...s, y: 1.6 }, boxes) ? 0 : 8) + (s === g.spot ? 4 : 0);
  const at = (g.spot = [...(g.spots ?? spots)].sort((a, b) => score(a) - score(b))[0]);
  const yaw = Math.atan2(at.x - p.x, at.z - p.z),
    s = Math.sin(yaw),
    c = Math.cos(yaw);
  const seen = {};
  for (const type of types) {
    const twin = (seen[type] = (seen[type] || 0) + 1) - 1;
    const e = fieldUnit({ type, x: at.x, z: at.z, yaw, level: 1, patrol: 2 });
    if (!plain) dismantle(e, share[type] * (g.tough ?? 1));
    const [ahead, aside] = ranks[type];
    const side = aside + (types.filter((k) => k === type).length > 1 ? 5 * twin - 2.5 : 0);
    // Step back toward the spot until the ground is open.
    for (let f = 1; f >= 0; f -= 0.25) {
      const q = { x: at.x + f * (c * side - s * ahead), z: at.z + f * (-s * side - c * ahead) };
      if (!standable(e, q, boxes)) continue;
      Object.assign(e, q);
      break;
    }
    e.home = { ...e.home, x: e.x, z: e.z };
    e.tactics = { ...e.tactics, leash: 60 };
    if (e.base) {
      e.damage = e.base.damage = Math.round(e.damage * sting * (g.sting ?? 1));
      e.base.tactics = e.tactics;
    }
    // They know where the player is: a wave is a fight, never a search.
    Object.assign(e, { state: "landing", ready: g.t + pace.landing, last: { x: p.x, z: p.z }, seen: g.t + pace.landing });
    g.enemies.push(e);
  }
}
export function gauntlet(plain = false) {
  const g = init({
    ...field({ x: 3, z: -12, yaw: 0.08 }, [], (g, dt, emit) => {
      const now = g.log[g.wave];
      if (g.enemies.some((e) => e.hp > 0)) {
        now.time += dt;
        g.tally();
        return;
      }
      g.after += dt;
      if (g.wave === waves.length - 1) {
        if (g.after >= 1.1) g.end = "win";
      } else if (g.after >= pace.rest) {
        g.p.hp = Math.min(100, g.p.hp + pace.patch);
        next(g, emit);
      }
    }),
    wave: -1,
    turns: plain ? undefined : pace.turns,
    log: [],
    fights: waves.length,
    after: 0,
    // Also called once a run is over: the hit that ends it lands after the last objectives step.
    tally: () => (g.log[g.wave].taken = Math.round((g.p.taken || 0) - g.before)),
  });
  function next(g, emit) {
    g.wave++;
    g.after = 0;
    g.before = g.p.taken || 0;
    g.log.push({ time: 0, taken: 0 });
    land(g, waves[g.wave], plain);
    emit?.("wave", { index: g.wave });
  }
  next(g);
  return g;
}
