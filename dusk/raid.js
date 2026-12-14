import { unit, think } from "./ai.js";
import { boxes, entries, valid } from "./map.js";
import { init, tuning } from "./sim.js";
export const sites = [
  { x: -22, z: 0, name: "A" },
  { x: 22, z: 0, name: "B" },
  { x: 0, z: -30, name: "CORE" },
];
export const cost = { Sentinel: 2, Bastion: 5, Wisp: 2, Hound: 3, Anchor: 4 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const presets = [
  [
    ["Sentinel", 2, 4],
    ["Hound", -20, -9],
    ["Sentinel", 0, -30],
    ["Wisp", 8, -25],
  ],
  [
    ["Sentinel", 22, -15],
    ["Wisp", 2, -6],
    ["Anchor", 9, -26, 4.15],
    ["Hound", 11, -28],
    ["Bastion", 0, -30],
    ["Sentinel", 19, -12],
  ],
  [
    ["Anchor", 9, -26, 4.15],
    ["Anchor", -9, -26, 1.72],
    ["Bastion", 0, -30],
    ["Sentinel", 22, -16],
    ["Hound", -12, -29],
    ["Wisp", 8, -30],
  ],
].map((list, i) =>
  list.map(([type, x, z, yaw = Math.PI]) => {
    for (let r = 0; r < 12; r++)
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++) {
          if (valid(x + a, z + b, 0.81))
            return { type, x: x + a, z: z + b, level: i + 1, yaw, patrol: z < -26 ? 0 : 2 };
        }
    throw Error("blocked " + type);
  }),
);
export function raid(specs, entry = 0) {
  return init({
    p: { ...entries[entry] },
    entry,
    boxes,
    think,
    objectives,
    enemies: specs.map(unit),
    a: false,
    b: false,
    core: 0,
    reached: false,
    progress: [0, 0, 0],
    last: [-10, -10, -10],
  });
}
export function objectives(g, dt, emit) {
  const { p, progress, last, t } = g;
  g.zone = -1;
  g.blockers = [];
  for (let i = 0; i < 3; i++) {
    if (progress[i] >= 1) continue;
    const site = sites[i],
      inside = dist(p, site) < (i === 2 ? 4 : 3) && p.y < 2;
    if (!inside) {
      if (t - last[i] > 2) progress[i] = Math.max(0, progress[i] - dt * 0.09);
      continue;
    }
    g.zone = i;
    last[i] = t;
    if (i === 2) {
      if (!g.reached) {
        g.reached = true;
        g.events.push([Math.floor(t), "コア到達"]);
      }
      g.blockers = g.enemies.filter(
        (e) => e.hp > 0 && e.type !== "Wisp" && e.type !== "Anchor" && dist(e, site) <= 4,
      );
      if (g.blockers.length) continue;
    }
    progress[i] = Math.min(1, progress[i] + dt / (i === 2 ? tuning.capture[+g.a + +g.b] : tuning.relay));
    if (progress[i] >= 1) {
      g.events.push([Math.floor(t), site.name + " 制圧"]);
      if (!i) {
        g.a = true;
        p.med++;
        p.hp = 100;
        p.shield = 75;
        p.ammo = p.reserve[1] = 30;
        p.reserve[2] = 4;
        if (p.slot === 2) p.ammo = 4;
        p.reload = 0;
      }
      if (i === 1) g.b = true;
      if (i === 2) g.end = "win";
      emit("capture", site);
    }
  }
  g.core = progress[2];
}
