// The run's gun parts (/dusk/?run), picked one at a gate. A part changes what a shot looks like and
// does, never only a number: each one shows from the first shots after the gate, and again on every
// robot it touches. Only a player given `forms` uses this file, so a raid, its recorded tape and the
// run before this one (dusk/mods.js, /dusk/?run=old) shoot as they did.
import { contact, lineClear, wall } from "./combat.js";
import { lost, part as loosen, shapes, twin, wound } from "./parts.js";

// `colour` is the part's own: its shots, its piece on the gun and its gate share it.
export const forms = {
  // Two more shots fan out beside the first.
  split: { name: "3つに割れる", colour: 0xffc94d, spread: 0.075, share: 0.8 },
  // The shot goes on through the limb, the hull behind it, the slab and every robot after.
  lance: { name: "突き抜ける", colour: 0xf3ecff, share: 1.4 },
  // It jumps from the robot hit to the ones near it, or to another limb of a lone one.
  arc: { name: "飛び移る", colour: 0x4a86ff, reach: 13, share: 0.4, hops: 2 },
  // Shots stick to the robot and go off together.
  blast: { name: "貼りつく爆弾", colour: 0xff7a2a, full: 7, reach: 4.6, damage: 70, near: 40 },
  // Shots slow the robot down until it stands frozen, and a frozen limb breaks at half the shots.
  frost: { name: "凍らせる", colour: 0xa9efff, shots: 7, hold: 1.7, linger: 0.9, thaw: 0.5, brittle: 2 },
  // A limb that comes off flies to the player and shoots where they shoot.
  thief: { name: "奪って撃たせる", colour: 0xff6ad0, crew: 5, every: 0.45, damage: 8, range: 30 },
};
const has = (p, k) => p.forms.includes(k);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const frozen = (e) => e.frozen > (e.clock || 0);
// The gun gets its part. The thief's first arm comes with it, so that it too shows at once.
export function fit(p, k) {
  p.forms.push(k);
  if (k === "thief") p.crew = [{ type: "Sentinel", part: "gun", cool: 0.3 }];
}
// Where a stolen limb floats: beside the player's view, the first on the left, the next on the right.
const perches = [[-1.05, 0.38], [1.2, 0.5], [-1.5, 0.08], [1.45, 0.12], [-1.3, 0.72]];
export function perch(p, i) {
  const [side, up] = perches[i % perches.length],
    ahead = 2.1;
  const s = Math.sin(p.yaw),
    c = Math.cos(p.yaw);
  return { x: p.x + side * c - ahead * s, y: p.y + p.eye + up, z: p.z - side * s - ahead * c };
}

// What the first robot on the line takes from the shot itself.
export function worth(p, e, damage) {
  return Math.round(damage * (has(p, "split") ? forms.split.share : 1) * (frozen(e) ? forms.frost.brittle : 1));
}
// Every limb and hull on a line, nearest first, each part once.
function along(a, d, enemies, limit) {
  const found = [];
  for (const e of enemies) {
    if (e.hp <= 0 || !e.parts) continue;
    const met = {};
    for (const v of shapes(e)) {
      const t = contact(a, d.x, d.y, d.z, v);
      if (t < limit && !(met[v.part]?.t <= t)) met[v.part] = { e, part: v.part, t };
    }
    found.push(...Object.values(met));
  }
  for (const f of found) Object.assign(f, { x: a.x + f.t * d.x, y: a.y + f.t * d.y, z: a.z + f.t * d.z });
  return found.sort((p, q) => p.t - q.t);
}
const middle = (e) => ({ x: e.x, y: e.y + e.h * 0.55, z: e.z });
// A limb still on, so that what the player did not aim at visibly comes off. The slab only when shot at.
const loose = (e, not) => ["gun", "legs", "head"].find((k) => e.parts[k] && !lost(e, k) && k !== not) ?? "body";

function strike(w, e, part, damage, at) {
  if (e.hp <= 0) return 0;
  const { p, emit } = w;
  const cold = frozen(e);
  const done = wound(e, part, Math.round(damage * (cold ? forms.frost.brittle : 1)), true);
  const data = { ...at, enemy: e, part, slot: p.slot, origin: { x: p.x, y: p.y + p.eye, z: p.z }, ...done };
  e.flash = 0.1;
  if (!e.hp) {
    p.kills++;
    emit("kill", data);
  } else if (done.severed) emit("sever", data);
  if (done.severed) steal(w, e, done.severed, at);
  return done.damage;
}
function steal({ p, emit }, e, part, at) {
  if (!has(p, "thief") || p.crew.length >= forms.thief.crew) return;
  p.crew.push({ type: e.type, part, cool: 0.7 });
  emit("steal", { ...at, enemy: e, part, i: p.crew.length - 1 });
}
// What a touched robot carries from then on: a bomb more, a colder hull.
function touch(w, e, at) {
  const { p, emit } = w;
  if (has(p, "blast")) {
    const n = p.slot === 2 ? 4 : 1;
    const s = Math.sin(e.yaw),
      c = Math.cos(e.yaw),
      dx = at.x - e.x,
      dz = at.z - e.z;
    e.stuck ??= [];
    for (let i = 0; i < n; i++) e.stuck.push({ right: dx * c - dz * s, up: at.y - e.y + 0.07 * i, forward: -dx * s - dz * c });
    if (e.hp > 0) emit("stick", { ...at, enemy: e, n: e.stuck.length });
    if (e.stuck.length >= forms.blast.full || e.hp <= 0) burst(w, e);
  }
  if (has(p, "frost") && e.hp > 0 && !frozen(e)) {
    e.chill = Math.min(1, (e.chill || 0) + (p.slot === 2 ? 0.6 : 1 / forms.frost.shots));
    e.chilled = forms.frost.linger;
    if (e.chill > 0.999) e.chill = 1;
    if (e.chill < 1) emit("chill", { ...at, enemy: e, chill: e.chill });
    else {
      loosen(e);
      e.frozenAt = e.clock || 0;
      e.frozen = e.frozenAt + forms.frost.hold;
      e.warn = 0;
      e.aim = null;
      emit("freeze", { ...middle(e), enemy: e });
    }
  }
}
function burst(w, e) {
  const { enemies, emit } = w,
    at = middle(e),
    n = e.stuck.length;
  e.stuck = [];
  const share = Math.min(1, n / forms.blast.full);
  const near = enemies.filter((o) => o !== e && o.hp > 0 && flat(o, e) <= forms.blast.reach);
  let damage = 0;
  const part = e.type === "Bastion" && !lost(e, "guard") ? "guard" : loose(e);
  if (e.hp > 0) damage += strike(w, e, part, forms.blast.damage * share, at);
  for (const o of near) damage += strike(w, o, loose(o), forms.blast.near * share, middle(o));
  emit("blast", { ...at, enemy: e, to: near, damage });
}

// After each pull of the trigger: the shot is `shot`, along `d` from `a` to a wall `limit` away.
export function fire(p, shot, boxes, enemies, emit) {
  const { a, d, limit, data, damage } = shot;
  const w = { p, enemies, emit };
  const hit = data.enemy;
  const first = hit && { x: data.x, y: data.y, z: data.z };
  if (hit) {
    if (data.severed) steal(w, hit, data.severed, first);
    touch(w, hit, first);
  }
  // On through the rest of the line.
  const pass = (a, d, limit, from, damage, skip) => {
    let done = 0;
    for (const f of along(a, d, enemies, limit).filter((f) => f.t > from + 1e-6 && !(f.e === skip?.enemy && f.part === skip.part))) {
      done += strike(w, f.e, f.part, damage, f);
      touch(w, f.e, f);
      emit("through", { x: f.x, y: f.y, z: f.z, enemy: f.e });
    }
    return done;
  };
  const end = (a, d, t) => ({ x: a.x + d.x * t, y: a.y + d.y * t, z: a.z + d.z * t });
  const lance = has(p, "lance");
  if (lance) {
    const from = hit ? Math.hypot(data.x - a.x, data.y - a.y, data.z - a.z) : Infinity;
    const done = pass(a, d, limit, from, damage * forms.lance.share, data);
    emit("lance", { ...data, to: end(a, d, limit), damage: done });
  }
  if (has(p, "split"))
    for (const side of [-1, 1]) {
      const turn = side * forms.split.spread * (1 - 0.45 * p.ads),
        s = Math.sin(turn),
        c = Math.cos(turn);
      const e = { x: d.x * c + d.z * s, y: d.y, z: d.z * c - d.x * s };
      let far = wall(a, e.x, e.y, e.z, boxes, shot.range);
      if (e.y < 0) far = Math.min(far, -a.y / e.y);
      const got = along(a, e, enemies, far)[0];
      let done = 0;
      if (got) {
        done += strike(w, got.e, got.part, damage, got);
        touch(w, got.e, got);
        if (lance) done += pass(a, e, far, got.t, damage * forms.lance.share, { enemy: got.e, part: got.part });
      }
      emit("ray", { ...data, to: end(a, e, got && !lance ? got.t : far), enemy: got?.e, lance, damage: done });
    }
  if (has(p, "arc") && hit) {
    // Never back to a robot already struck, until there is no other.
    const struck = [hit];
    let at = first;
    for (let i = 0; i < forms.arc.hops; i++) {
      const next = enemies
        .filter((e) => e.hp > 0 && !struck.includes(e) && flat(e, at) <= forms.arc.reach && lineClear(at, middle(e), boxes))
        .sort((p, q) => flat(p, at) - flat(q, at))[0];
      const e = next ?? (i || hit.hp <= 0 ? null : hit);
      if (!e) break;
      const part = loose(e, e === hit ? data.part : null);
      const v = shapes(e).find((v) => v.part === part) ?? middle(e);
      const to = { x: v.x, y: v.y + (v.h || 0) / 2, z: v.z };
      const done = strike(w, e, part, damage * forms.arc.share, to);
      touch(w, e, to);
      emit("arc", { from: at, to, enemy: e, self: e === hit, damage: done });
      struck.push(e);
      at = to;
      if (e === hit) break;
    }
  }
  if (hit?.hp > 0) p.quarry = hit;
}
// Between shots: hulls warm up again, and the stolen limbs shoot while the player does.
export function tend(g, dt, emit) {
  const { p, enemies, boxes } = g;
  if (!p.forms) return;
  for (const e of enemies) {
    if (!e.chill) continue;
    if (e.frozen) {
      if (frozen(e)) continue;
      e.frozen = e.chill = 0;
      continue;
    }
    e.chilled -= dt;
    if (e.chilled <= 0) e.chill = Math.max(0, e.chill - dt * forms.frost.thaw);
  }
  if (!p.crew) return;
  const w = { p, enemies, emit };
  p.crew.forEach((c, i) => {
    c.cool = Math.max(0, c.cool - dt);
    if (c.cool || !(p.noise > 0)) return;
    const from = perch(p, i);
    const seen = (e) => e?.hp > 0 && flat(e, p) < forms.thief.range && lineClear(from, middle(e), boxes);
    // Of two held together, the stolen limbs take the one the player is not on.
    const other = p.quarry && twin(p.quarry);
    const e = seen(other) ? other : seen(p.quarry) ? p.quarry : enemies.filter(seen).sort((a, b) => flat(a, p) - flat(b, p))[0];
    if (!e) return;
    const to = middle(e),
      l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    const d = { x: (to.x - from.x) / l, y: (to.y - from.y) / l, z: (to.z - from.z) / l };
    const got = along(from, d, enemies, l + 1)[0];
    if (!got) return;
    c.cool = forms.thief.every;
    const done = strike(w, got.e, got.part, forms.thief.damage, got);
    touch(w, got.e, got);
    emit("crew", { i, from, to: { x: got.x, y: got.y, z: got.z }, enemy: got.e, damage: done });
  });
}
