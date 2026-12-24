// Gun parts of the first run (/dusk/?run=old), picked one at a gate. Only a player given `mods` uses this
// file, so a raid and its recorded tape shoot as before. Each part answers one kind of fight:
// some a mix of robots, some a kind of place.
import { wound } from "./parts.js";

export const mods = {
  // The wall's slab, and whoever lines up behind it.
  pierce: { name: "撃ち抜く", share: 0.6 },
  // Any break stops the others for a moment, the mender's work with them.
  shock: { name: "壊すと感電", reach: 7, stun: 1.4 },
  // Any break hurts those who stand close to it.
  burst: { name: "壊すと爆発", reach: 5, damage: 55 },
  // Any break gives back what trading shots cost.
  drain: { name: "壊すと回復", shield: 28 },
  // Narrow ground, and robots that run in.
  near: { name: "近くで強い", times: 1.35, within: 8 },
  // A place with high ground.
  high: { name: "上から強い", times: 1.5, above: 2.5 },
};
const has = (p, k) => p.mods.includes(k);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// What a hit is worth from where the player stands.
export function worth(p, e, damage) {
  let times = 1;
  if (has(p, "near") && flat(p, e) <= mods.near.within) times *= mods.near.times;
  if (has(p, "high") && p.y >= mods.high.above) times *= mods.high.times;
  return Math.round(damage * times);
}
// After a shot: carry it through, then whatever a break sets off.
export function follow(p, shot, enemies, reach, emit) {
  const { data } = shot;
  let broke = data.enemy && (data.severed || !data.enemy.hp) ? data.enemy : null;
  if (has(p, "pierce") && data.enemy) {
    const next = reach(data.enemy, data.part);
    if (next) {
      const hit = { ...data, ...next, severed: null };
      Object.assign(hit, wound(next.enemy, next.part, Math.round(shot.damage * mods.pierce.share), shot.behind));
      next.enemy.flash = 0.1;
      emit("hit", hit);
      if (!next.enemy.hp) {
        p.kills++;
        emit("kill", hit);
      } else if (hit.severed) emit("sever", hit);
      if (hit.severed || !next.enemy.hp) broke = next.enemy;
    }
  }
  if (!broke) return;
  const near = (r) => enemies.filter((e) => e !== broke && e.hp > 0 && flat(e, broke) <= r);
  if (has(p, "drain")) {
    const over = p.shield + mods.drain.shield - 75;
    p.shield = Math.min(75, p.shield + mods.drain.shield);
    if (over > 0) p.hp = Math.min(100, p.hp + over / 2);
    emit("spark", { mod: "drain", from: broke, to: [] });
  }
  if (has(p, "shock")) {
    const hit = near(mods.shock.reach);
    for (const e of hit) {
      e.warn = 0;
      e.aim = null;
      e.mending = 0;
      e.state = "interrupted";
      e.ready = (e.clock || 0) + mods.shock.stun;
    }
    if (hit.length) emit("spark", { mod: "shock", from: broke, to: hit });
  }
  if (has(p, "burst")) {
    const hit = near(mods.burst.reach);
    for (const e of hit) {
      wound(e, "body", mods.burst.damage, true);
      e.flash = 0.1;
      if (e.hp) continue;
      p.kills++;
      emit("kill", { x: e.x, y: e.y + e.h / 2, z: e.z, enemy: e, damage: mods.burst.damage, origin: broke });
    }
    emit("spark", { mod: "burst", from: broke, to: hit });
  }
}
