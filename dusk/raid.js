import { industrial, districtOf, mount, watch } from "./districts-geometry.js";
import { industrialBoxes, castleBoxes } from "./front.js";
import { arrival, detail } from "./station.js";
import { junctions, sentryLine, nextPost } from "./junctions.js";
import { stationBoxes, forkBoxes, battleBoxes, streetStart, patrols, advancing, advance } from "./front.js";
import { posts } from "./approach.js";
import { openLink, commitLink } from "./link.js";
import { fieldUnit, unit, think, respond, dispatch } from "./ai.js";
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
    ["Hound", -14, -30],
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
// The server stores this version on begin. Old tapes keep direct capture.
const baseKills = g => (g.p.kills || 0) - (g.p.streetKills || 0);
// One rolling encounter. The side with more defense gets the key and its escort.
function convoy(specs) {
  const west = specs.reduce((sum, u) => sum + Math.sign(u.x), 0) < 0;
  return sentryLine(specs).filter(u => {
    if (u.reserve) {
      if (u.post !== 4) return false;
      Object.assign(u, { type: "Sentinel", yaw: Math.PI, reserve: false });
      return true;
    }
    if (u.post === 2) return u.type !== "Bastion";
    if (u.post === 4 && u.type === "Sentinel") {
      Object.assign(u, { type: "Hound", x: -4, z: 65, patrol: 0, intercept: true });
      return true;
    }
    if (u.post !== 3 && u.post !== 6) return false;
    u.carrier = west ? u.type === "Bastion" : u.post === 3 && u.type === "Sentinel";
    return u.carrier || u.type === "Sentinel" || (!west && u.type === "Anchor");
  });
}
export function locked(g) {
  if (g.rules >= 7) return !(g.key || g.a || g.b);
  if (advancing(g)) return true;
  return g.rules >= 3 && !(g.a && g.b) && (!(g.a || g.b) || baseKills(g) < 3);
}
export function hunt(g) {
  if (!locked(g) || g.p.z <= (g.boxes === castleBoxes ? 60 : g.rules >= 8 ? 84 : 86)) return false;
  // Once committed to the opposite alley, keep guidance pointing forward.
  const side = Math.sign(g.enemies.find(e => e.carrier).home.x);
  return g.p.z > (g.boxes === castleBoxes ? 88 : g.rules >= 8 ? 108 : 114) || g.p.x * side > -9;
}
export function objectiveText(g) {
  if (g.rules >= 7) {
    if (!locked(g)) return "最終目標　コアを奪取";
    return hunt(g) ? "鍵の敵を撃破　または奥の中継を1つ制圧" : "中継 A か B を制圧して解錠";
  }
  if (advancing(g)) {
    if (g.rules >= 6 && g.front % 2) return "西：治療＋1　東：次の応援を遮断・制圧7秒";
    return nextPost(g) + " を制圧" + (g.silentStage === g.front ? "　応援なし" : "");
  }
  if (!locked(g)) return "コアを奪取";
  const left = Math.max(0, 3 - baseKills(g));
  if (!g.a && !g.b) {
    if (g.rules >= 4) return g.enemies.filter(e => e.post == null).length < 3
      ? "本拠地　A と B を制圧" : "中継1つ＋本拠地3機撃破 または 両中継";
    return "A か B を制圧";
  }
  const other = (g.a ? "B" : "A") + " を制圧";
  return g.enemies.filter(e => e.post == null && e.hp > 0 && e.state !== "disabled").length >= left
    ? other + " または あと " + left + " 機撃破" : other;
}
// The rules whose ground a record was fought on. An editor drill keeps the short
// fight of rules 3 but stands on the same castle or works as a rules 9 raid.
export const groundRules = (r) => (r.drill ? 9 : (r.rules ?? 2));
export function raid(specs, entry = 0, district = false, rules = 2, drill = false) {
  const hill = rules >= 9 && !industrial(specs);
  const long = rules >= 4, fork = rules >= 6;
  const count = long ? 3 + (fork ? junctions : posts).length : 3;
  return init({
    ...(long ? { front: 0, limit: rules >= 7 ? tuning.time : tuning.campaignTime } : {}),
    district,
    rules,
    ...(drill && !long ? { drill } : {}),
    p: { ...(hill ? mount : rules >= 8 ? arrival(specs) : rules >= 7 ? { x: 2, z: 153 } : long ? streetStart : entries[entry]) },
    entry,
    boxes: drill && !long ? districtOf(specs) : hill ? castleBoxes : rules >= 9 ? industrialBoxes : rules >= 8 ? stationBoxes : fork ? forkBoxes : long ? battleBoxes : boxes,
    think,
    objectives,
    enemies: (long ? specs.concat(hill ? watch(specs) : rules >= 8 ? detail(specs) : rules >= 7 ? convoy(specs) : fork ? sentryLine(specs) : patrols(specs)) : specs).map(rules >= 5 || drill ? fieldUnit : unit),
    a: false,
    b: false,
    core: 0,
    reached: false,
    progress: Array(count).fill(0),
    last: Array(count).fill(-10),
  });
}
export function objectives(g, dt, emit) {
  if (advancing(g)) return advance(g,dt,emit);
  const { p, progress, last, t } = g;
  if (g.rules >= 7) {
    if (!g.front && p.z <= 40) {
      g.front = 1;
      g.events.push([Math.floor(t), "本拠地突入"]);
    }
    const carrier = !g.key && g.enemies.find(e => e.carrier);
    if (carrier && carrier.hp <= 0) {
      g.key = true;
      p.shield = 75;
      g.events.push([Math.floor(t), "鍵を奪取"]);
      const guard = g.enemies.find(e => e.intercept && e.hp > 0 && !e.visible && !e.warn);
      if (guard) {
        // Investigate the last signal only. The attacker may already be elsewhere.
        dispatch(guard, carrier, t);
        g.events.push([Math.floor(t), "Hound 出動"]);
      }
      emit("capture", { x: carrier.x, z: carrier.z, name: "鍵", alarm: !!guard });
    }
  }
  // A single ground pulse per raid. Leaving the ring is also a safe option.
  if (g.pulseAt && t >= g.pulseAt) {
    g.pulseAt = 0;
    const site = sites[2],
      inside = dist(p, site) < 4;
    const jumped = inside && p.y >= tuning.pulseJump;
    const damage =
      inside && !jumped && t >= (g.safeUntil || 0)
        ? Math.min(tuning.pulseDamage, Math.floor(p.shield) + p.hp)
        : 0;
    if (damage) {
      p.hp -= Math.max(0, damage - Math.floor(p.shield));
      p.shield = Math.max(0, p.shield - damage);
      p.cause = "コア波動";
      p.taken += damage;
      p.hurt = 4;
      g.safeUntil = t + 0.42;
    }
    const bonus =
      jumped &&
      !g.enemies.some((e) => e.hp > 0 && e.type !== "Anchor" && e.type !== "Wisp" && dist(e, site) <= 4);
    if (bonus) progress[2] = Math.min(0.99, progress[2] + tuning.pulseBonus);
    g.events.push([Math.floor(t), damage ? "コア波動 被弾" : bonus ? "波動回避 加速" : "波動回避"]);
    emit("pulse", { ...site, y: 0, damage, bonus, jumped });
    if (p.hp <= 0) {
      g.end = p.cause;
      return;
    }
  }
  const hit = g.pendingLink;
  g.pendingLink = null;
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
    if (i === 2 && locked(g)) continue;
    if (g.rules >= 3 && i < 2 && last[i] < 0) {
      const count = respond(g, site);
      if (count) {
        g.events.push([Math.floor(t), site.name + " 警報 " + count + "機出動"]);
        emit("dispatch", { count });
      }
    }
    g.zone = i;
    last[i] = t;
    if (i === 2) {
      if (!g.reached) {
        g.reached = true;
        emit("breach", { ...site, alarm: !g.b });
        g.events.push([Math.floor(t), "コア到達"]);
      }
      g.blockers = g.enemies.filter(
        (e) => e.hp > 0 && e.type !== "Wisp" && e.type !== "Anchor" && dist(e, site) <= 4,
      );
      if (g.blockers.length) continue;
      openLink(g, site);
    }
    progress[i] = Math.min(
      1,
      progress[i] +
        (dt + (i === 2 && hit ? commitLink(g, hit, emit) : 0)) /
          (i === 2 ? tuning.capture[+g.a + +g.b] : tuning.relay),
    );
    if (i === 2 && !g.b && !g.pulseUsed && progress[2] >= tuning.pulseThreshold) {
      g.pulseUsed = true;
      g.pulseAt = t + tuning.pulseDelay;
      emit("chargePulse", { ...site, y: 0 });
    }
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
