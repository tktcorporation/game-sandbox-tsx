// What happens when a power cell (dusk/parts.js) goes off, whoever or whatever set it off: its owner
// loses a limb and part of its hull, everyone near is caught, and each cell among them follows.
import { loose, strike } from "./forms.js";
import { blow, cell } from "./parts.js";

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function erupt(g, emit) {
  for (const e of g.enemies) {
    if (!e.cell || e.cell.blown == null || e.cell.done || g.t < e.cell.blown) continue;
    e.cell.done = true;
    const w = { p: g.p, enemies: g.enemies, emit },
      at = { x: e.x, y: e.y + e.h + 0.3, z: e.z };
    const near = g.enemies.filter((o) => o !== e && o.hp > 0 && flat(o, e) <= cell.reach);
    const next = near.filter((o) => o.cell && o.cell.state !== "gone");
    // Before the blow lands: the limbs it takes are chosen with the next cells already going.
    for (const o of next) blow(o, g.t + cell.fuse);
    let damage = strike(w, e, loose(e), cell.own, at);
    damage += strike(w, e, "body", cell.own, at);
    for (const o of near) damage += strike(w, o, loose(o), cell.near, at);
    emit("erupt", { ...at, enemy: e, to: near, next, damage });
  }
}
