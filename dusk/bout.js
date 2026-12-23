import { fieldUnit, think } from "./ai.js";
import { boxes } from "./map.js";
import { dismantle } from "./parts.js";
import { init } from "./sim.js";

// One robot in the plaza: no objective, clock, reward or save. `plain` stands the
// robot of the raids there instead, to compare the two in the same place.
export function bout(plain = false, x = 1) {
  const e = fieldUnit({ type: "Sentinel", x, z: -31, yaw: Math.PI, level: 1, patrol: 2 });
  if (!plain) dismantle(e);
  e.tactics = { ...e.tactics, leash: 60 };
  return init({
    drill: true,
    limit: Infinity,
    p: { x: 3, z: -12, yaw: 0.08 },
    boxes,
    enemies: [e],
    think,
    front: 0,
    zone: -1,
    blockers: [],
    progress: [1, 1, 1],
    // Leave the wreck on screen for a moment before the round ends.
    objectives(g, dt) {
      if (e.hp > 0) return;
      g.after = (g.after || 0) + dt;
      if (g.after >= 1.1) g.end = "win";
    },
  });
}
