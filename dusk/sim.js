import { guide } from "./assist.js";
import { traceLink } from "./link.js";
import { move } from "./move.js";
import { combat } from "./combat.js";
export const tuning = {
  time: 150,
  campaignTime: 240,
  regen: 18,
  med: 45,
  healTime: 1.35,
  capture: [7, 5, 3.5],
  relay: 3,
  pulseDelay: 1.6,
  pulseDamage: 30,
  pulseThreshold: 0.28,
  pulseJump: 0.48,
  pulseBonus: 0.12,
  step: 1 / 120,
};
export function init(data) {
  const p = Object.assign(
    {
      vx: 0,
      vy: 0,
      vz: 0,
      bob: 0,
      land: 0,
      yaw: 0,
      pitch: 0,
      eye: 1.62,
      ads: 0,
      y: 0,
      hp: 100,
      shield: 75,
      hurt: 0,
      taken: 0,
      med: 1,
      heal: 0,
    },
    data.p,
  );
  return { ...data, p, t: 0, nextWarning: 0, safeUntil: 0, path: [], events: [], end: null };
}
export function tick(g, keys, emit = () => {}) {
  if (g.end) return;
  const { p, boxes, enemies } = g,
    dt = tuning.step;
  g.t += dt;
  if (g.path.length <= g.t * 2) g.path.push([+p.x.toFixed(1), +p.z.toFixed(1)]);
  p.ads += ((keys.Aim ? 1 : 0) - p.ads) * (1 - Math.exp(-17 * dt));
  const dash = p.cool, vertical = p.vy;
  move(p, keys, dt, boxes);
  if ((!dash && p.cool) || (vertical <= 8 && p.vy > 8)) emit("dash", p);
  p.hurt = Math.max(0, p.hurt - dt);
  if (p.hurt <= (p.shieldLead ?? 0) && p.shield < 75) {
    p.shield = Math.min(75, p.shield + dt * tuning.regen);
    if (p.shield === 75) emit("regen", p);
  }
  if (keys.KeyE && p.med && p.hp < 100 && !keys.Fire && !p.sprint) {
    // Keep the HUD progress scale constant as treatment time decreases.
    p.heal += dt * (p.treatmentRate ?? 1);
    if (p.heal >= tuning.healTime) {
      p.hp = Math.min(100, p.hp + tuning.med);
      p.med--;
      p.heal = 0;
      emit("regen", p);
    }
  } else p.heal = 0;
  if (g.range) enemies[2].x = 3 + Math.sin(g.t * 1.8) * 3;
  guide(g, keys, dt);
  const actor = e => e.post == null ? [enemies.indexOf(e)] : [];
  combat(p, keys, dt, boxes, enemies, (kind, data) => {
    if (kind === "shot" && g.link) traceLink(g, data);
    if (kind === "counter" && p.counters === 1) g.events.push([Math.floor(g.t), "初回迎撃"]);
    if (kind === "kill") {
      if (data.enemy.post != null) g.p.streetKills = (p.streetKills || 0) + 1;
      g.events.push([Math.floor(g.t), data.enemy.type + " 撃破", ...actor(data.enemy)]);
    }
    emit(kind, data);
  });
  if (p.dash || p.slide) p.lastEvasive = g.t;
  g.think?.(g, dt, (kind, data) => {
    if (kind === "hurt" && !g.firstHurt) {
      g.firstHurt = true;
      g.events.push([Math.floor(g.t), data.enemy.type + " 被弾", ...actor(data.enemy)]);
    }
    emit(kind, data);
  });
  // Only sense() sets visible from the unit's own sightline. Both hearing
  // and a Wisp report can update seen/last without direct contact.
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.visible || e.spotted) continue;
    e.spotted = true;
    if (e.post == null) g.events.push([Math.floor(g.t), "接触", i]);
  }
  if (p.hp <= 0) g.end = p.cause || "機能停止";
  else if (!g.range && g.t >= (g.limit ?? tuning.time)) g.end = "時間切れ";
  else if (g.objectives) {
    g.objectives(g, dt, emit);
    // The objective alone decides which units contest the occupied core.
    // Simultaneous blockers each earn the interval, never idle guard time.
    if (!g.end && g.zone === 2) for (const e of g.blockers) e.blocked += dt;
  }
  // Aim assist reads the player's own look as the change from here.
  p.viewYaw = p.yaw;
  p.viewPitch = p.pitch;
}
