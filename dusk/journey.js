// The run with gates (/dusk/?run). The same four fights every time, on the same grounds, so that what
// differs from one run to the next is what the player chose. A fight won opens two gates side by side;
// each gives one gun part (dusk/forms.js) and nothing else, and the same fight is behind both.
// Nothing here saves, pays or reaches the server, and losing ends the run and its parts.
import { fieldUnit, standable } from "./ai.js";
import { field, land, pace } from "./bout.js";
import { lineClear } from "./combat.js";
import { fit, forms, tend } from "./forms.js";
import { calm, patience, places, random, shuffle, threshold } from "./run.js";
import { init } from "./sim.js";

// Each fight has one robot more than the waves': the parts show on whoever stands near the one shot at.
export const fights = [
  { place: "town", types: ["Sentinel", "Hound"] },
  { place: "castle", types: ["Bastion", "Sentinel", "Hound"] },
  { place: "works", types: ["Sentinel", "Sentinel", "Wisp", "Hound"] },
  { place: "town", types: ["Bastion", "Sentinel", "Sentinel", "Hound", "Hound", "Wisp"] },
];
export const climb = { hull: 0.4, patch: 25 };
const body = fieldUnit({ type: "Sentinel", x: 0, z: 0 });
// Two points the player sees at once, as near to where they look as the ground allows.
function pair({ p, boxes, place }) {
  const eye = { x: p.x, y: p.y + 1.6, z: p.z };
  const open = (q) => {
    if (!standable(body, q, boxes) || !lineClear(eye, { x: q.x, y: 1.3, z: q.z }, boxes)) return false;
    // On the street a gate is one straight walk away; from the upper walk it is seen, then dropped to.
    if (p.y > 0.5) return true;
    for (let f = 0.2; f < 1; f += 0.2)
      if (!standable(body, { x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f }, boxes)) return false;
    return true;
  };
  for (let turn = 0; turn <= Math.PI; turn += 0.2)
    for (const way of turn ? [1, -1] : [1])
      for (const r of [7, 6, 8.5, 5])
        for (const wide of [0.36, 0.3]) {
          const both = [-1, 1].map((side) => {
            const yaw = p.yaw + way * turn - side * wide;
            return { side, x: p.x - Math.sin(yaw) * r, z: p.z - Math.cos(yaw) * r };
          });
          if (both.every(open)) return both;
        }
  // Boxed in: they stand where the place is entered.
  const { x, z } = places[place].start;
  return [-1, 1].map((side) => ({ side, x: x + side * 1.7, z: z - 1 }));
}

export function journey(seed = 0) {
  const roll = random(seed + 1);
  const deck = shuffle(Object.keys(forms), roll);
  const g = init({
    ...field({ ...places.town.start }, [], (g, dt, emit) => {
      const now = g.log[g.wave];
      tend(g, dt, emit);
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
        if (g.after >= calm && g.p.ground) open(emit);
        return;
      }
      now.gap = g.after;
      const taken = g.p.y < 2 && g.gates.find((q) => Math.hypot(q.x - g.p.x, q.z - g.p.z) <= threshold);
      if (taken) enter(taken, emit);
    }),
    place: "town",
    wave: -1,
    turns: pace.turns,
    log: [],
    fights: fights.length,
    after: 0,
    gates: null,
    tally: () => (g.log[g.wave].taken = Math.round((g.p.taken || 0) - g.before)),
  });
  g.p.forms = [];

  function open(emit) {
    g.gates = pair(g).map((at) => ({ ...at, yaw: Math.atan2(g.p.x - at.x, g.p.z - at.z), form: deck.pop() }));
    g.opened = g.t;
    emit("gates", { gates: g.gates });
  }
  function enter(gate, emit) {
    const { p } = g;
    fit(p, gate.form);
    p.fitted = g.t;
    g.log[g.wave].form = gate.form;
    g.gates = null;
    g.place = fights[g.wave + 1].place;
    const to = places[g.place];
    g.boxes = to.boxes;
    g.spots = to.spots;
    g.spot = null;
    g.enemies.length = 0;
    Object.assign(p, to.start, { y: 0, vx: 0, vy: 0, vz: 0, pitch: 0, dash: 0, slide: 0, ground: true });
    p.hp = Math.min(100, p.hp + climb.patch);
    p.shield = 75;
    fight(emit);
    g.entered = g.t;
    emit("enter", { gate });
  }
  function fight(emit) {
    g.wave++;
    g.after = 0;
    g.before = g.p.taken || 0;
    g.tough = 1 + climb.hull * g.wave;
    const { types } = fights[g.wave];
    g.log.push({ time: 0, taken: 0, gap: 0, place: g.place, types });
    land(g, types, false);
    emit?.("wave", { index: g.wave });
  }
  fight();
  return g;
}
