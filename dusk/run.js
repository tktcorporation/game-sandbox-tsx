// The first run with gates (/dusk/?run=old, kept to compare; dusk/journey.js is the one now): the four fights of the waves, but each fight won opens two gates. A gate says
// where the next fight is, who stands in it and which gun part it gives; walking through it takes all
// three. So the place, the mix and the gun are one choice, and no two runs ask it the same way.
// Nothing here saves, pays or reaches the server, and losing ends the run and its parts.
import { fieldUnit, standable } from "./ai.js";
import { field, land, pace, waves } from "./bout.js";
import { lineClear } from "./combat.js";
import { castle, works } from "./districts-geometry.js";
import { boxes as town } from "./map.js";
import { mods } from "./mods.js";
import { init } from "./sim.js";

// Three grounds already built for the raids. The town is low cover and side streets; the castle and
// the works have an upper walk a jump pad reaches, where runners cannot follow and a slab does not cover.
export const places = {
  town: { name: "夕凪町", boxes: town, start: { x: 3, z: -12, yaw: 0.08 } },
  castle: {
    name: "山城",
    boxes: castle,
    start: { x: 2, z: -5, yaw: 0.1 },
    spots: [{ x: 0, z: -28 }, { x: 5, z: -27 }, { x: -3, z: -26 }],
  },
  works: {
    name: "機場",
    boxes: works,
    start: { x: 1, z: -2, yaw: 0.05 },
    spots: [{ x: -1, z: -27 }, { x: 3, z: -28 }, { x: -4, z: -26 }],
  },
};
export const threshold = 1.25;
export const calm = 0.7;
// Robots that lost the player come for them: ground with more walls must not turn into a search.
export const patience = 2.5;
// Each fight won makes the gun stronger, so the hulls grow with it and the rest between gives less.
export const climb = { hull: 0.2, patch: 25 };
const last = ["Bastion", "Sentinel", "Sentinel", "Hound", "Wisp"];

export function random(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let v = Math.imul(s ^ (s >>> 15), 1 | s);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
export const shuffle = (list, roll) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// Two points in front of the player, on open ground, in sight and apart from each other.
const body = fieldUnit({ type: "Sentinel", x: 0, z: 0 });
function stand(g) {
  const { p, boxes } = g;
  const eye = { x: p.x, y: p.y + 1.6, z: p.z };
  const found = [];
  // On the street a gate is one straight walk away; from the upper walk it is seen, then dropped to.
  const walk = (q) => {
    if (p.y > 0.5) return true;
    for (let f = 0.2; f < 1; f += 0.2)
      if (!standable(body, { x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f }, boxes)) return false;
    return true;
  };
  for (const wide of [0.42, 0.7, 1.1, 1.7, 2.4, 3.1])
    for (const r of [8, 6.5, 5, 10, 12])
      for (const side of [-1, 1]) {
        if (found.some((f) => f.side === side)) continue;
        const yaw = p.yaw - side * wide;
        const q = { side, x: p.x - Math.sin(yaw) * r, z: p.z - Math.cos(yaw) * r };
        if (!standable(body, q, boxes) || !lineClear(eye, { x: q.x, y: 1.3, z: q.z }, boxes) || !walk(q)) continue;
        if (found.some((f) => Math.hypot(f.x - q.x, f.z - q.z) < 4)) continue;
        found.push(q);
      }
  // Boxed in: the two stand where the place is entered.
  const { x, z } = places[g.place].start;
  for (const side of [-1, 1]) if (!found.some((f) => f.side === side)) found.push({ side, x: x + side * 2.6, z: z - 1 });
  return found.sort((a, b) => a.side - b.side);
}

export function expedition(seed = 0) {
  const roll = random(seed + 1);
  const middle = shuffle([waves[1], waves[2]], roll);
  const deck = shuffle(Object.keys(mods), roll);
  const g = init({
    ...field({ ...places.town.start }, [], (g, dt, emit) => {
      const now = g.log[g.wave];
      if (g.enemies.some((e) => e.hp > 0)) {
        now.time += dt;
        g.tally();
        for (const e of g.enemies)
          if (e.hp > 0 && g.t - e.seen > patience) Object.assign(e, { last: { x: g.p.x, z: g.p.z }, seen: g.t });
        return;
      }
      g.after += dt;
      if (g.wave === g.fights - 1) {
        if (g.after >= 1.1) g.end = "win";
        return;
      }
      if (!g.gates) {
        if (g.after >= calm && g.p.ground) open(g, emit);
        return;
      }
      now.gap = g.after;
      const taken = g.p.y < 2 && g.gates.find((q) => Math.hypot(q.x - g.p.x, q.z - g.p.z) <= threshold);
      if (taken) enter(g, taken, emit);
    }),
    place: "town",
    wave: -1,
    turns: pace.turns,
    log: [],
    fights: waves.length,
    after: 0,
    gates: null,
    tally: () => (g.log[g.wave].taken = Math.round((g.p.taken || 0) - g.before)),
  });
  g.p.mods = [];

  function open(g, emit) {
    const away = shuffle(Object.keys(places).filter((k) => k !== g.place), roll);
    const parts = [deck.pop(), deck.pop()];
    g.gates = stand(g).map((at, i) => ({
      ...at,
      yaw: Math.atan2(g.p.x - at.x, g.p.z - at.z),
      place: away[i],
      mod: parts[i],
      types: g.wave === 0 ? middle[i] : g.wave === 1 ? middle[1 - middle.indexOf(g.met)] : last,
    }));
    g.opened = g.t;
    emit("gates", { gates: g.gates });
  }
  function enter(g, gate, emit) {
    const { p } = g,
      to = places[gate.place];
    p.mods.push(gate.mod);
    // The part left behind goes back under the pile.
    deck.unshift(g.gates.find((q) => q !== gate)?.mod ?? deck.pop());
    g.log[g.wave].mod = gate.mod;
    g.gates = null;
    g.place = gate.place;
    g.boxes = to.boxes;
    g.spots = to.spots;
    g.spot = null;
    g.enemies.length = 0;
    Object.assign(p, to.start, { y: 0, vx: 0, vy: 0, vz: 0, pitch: 0, dash: 0, slide: 0, ground: true });
    p.hp = Math.min(100, p.hp + climb.patch);
    p.shield = 75;
    fight(g, gate.types, emit);
    g.entered = g.t;
    emit("enter", { gate });
  }
  function fight(g, types, emit) {
    g.wave++;
    g.after = 0;
    g.met = types;
    g.before = g.p.taken || 0;
    g.tough = 1 + climb.hull * g.wave;
    g.log.push({ time: 0, taken: 0, gap: 0, place: g.place, types });
    land(g, types, false);
    emit?.("wave", { index: g.wave });
  }
  fight(g, waves[0]);
  return g;
}
