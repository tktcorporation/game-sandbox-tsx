// Robots that come apart. Only an enemy given `parts` uses this file, so every
// raid and every recorded tape keeps its single hull and its old numbers.
//
// Losing a limb staggers the robot and changes how it fights from then on. Each
// type is a different question: which part first, and which robot first.
// Offsets are right, up and forward of the feet, in the robot's own frame.
const plans = {
  // The shooter. Its chest is plated: shots on it do half until any limb is gone.
  Sentinel: {
    head: { right: 0.02, up: 1.5, forward: 0.07, r: 0.2, h: 0.42, hp: 60 },
    gun: { right: 0.41, up: 0.72, forward: 0.13, r: 0.17, h: 0.74, hp: 90 },
    legs: { right: 0, up: 0, forward: 0, r: 0.29, h: 0.8, hp: 90 },
    body: { right: 0, up: 0.8, forward: 0, r: 0.29, h: 0.7 },
  },
  // The wall. Its slab stops every shot at it and at whoever stands behind: break
  // it, shoot the feet or the head that show past it, or walk round.
  Bastion: {
    guard: [-0.5, 0, 0.5].map((right) => ({ right, up: 0.52, forward: 0.8, r: 0.28, h: 1.3, hp: 200 })),
    head: { right: 0.03, up: 1.86, forward: 0.12, r: 0.27, h: 0.48, hp: 80 },
    legs: { right: 0, up: 0, forward: 0, r: 0.42, h: 0.95, hp: 100 },
    body: { right: 0, up: 0.95, forward: 0, r: 0.45, h: 0.91 },
  },
  // The runner. Its forelegs are low and small, and all of its threat.
  Hound: {
    legs: { right: 0, up: 0, forward: 0.3, r: 0.32, h: 0.46, hp: 40 },
    body: { right: 0, up: 0.46, forward: 0.1, r: 0.42, h: 0.62 },
  },
  // The mender. Nothing to break: while it flies, what was broken comes back.
  Wisp: { body: { right: 0, up: 0, forward: 0, r: 0.49, h: 0.83 } },
};
export const plan = plans.Sentinel;
const kits = {
  Sentinel: { hp: 330, shield: 30, plated: true, volley: { shots: 3, gap: 0.45 }, damage: 16 },
  Bastion: { hp: 240, shield: 0, damage: 18 },
  Hound: { hp: 120, shield: 0, damage: 18 },
  Wisp: { hp: 45, shield: 0, mends: true },
};
export const limbs = ["guard", "head", "gun", "legs"];
export const rules = { plated: 0.5, through: 0.35, stagger: 0.8, crawl: 0.3, mend: 2.2, regrown: 0.6, patched: 0.25 };
const first = (part) => (Array.isArray(part) ? part[0] : part);

const fitted = ["speed", "tactics", "reach", "windup", "recovery", "damage", "volley"];
export function dismantle(e, share = 1) {
  const whole = plans[e.type],
    kit = kits[e.type];
  e.wholes = Object.fromEntries(limbs.filter((k) => whole[k]).map((k) => [k, first(whole[k]).hp]));
  e.parts = { ...e.wholes };
  e.lost = [];
  Object.assign(e, kit);
  e.hp = e.full = Math.round(kit.hp * share);
  e.shieldFull = kit.shield;
  e.base = Object.fromEntries(fitted.map((k) => [k, e[k]]));
  return e;
}
export const lost = (e, part) => !!e.lost?.includes(part);

// Hit volumes keep their identity between ticks, so aim assist can hold one.
export function shapes(e) {
  e.volumes ??= Object.entries(plans[e.type]).flatMap(([part, at]) =>
    [at].flat().map((at) => ({ part, at, host: e, r: at.r, h: at.h })),
  );
  const s = Math.sin(e.yaw),
    c = Math.cos(e.yaw);
  for (const v of e.volumes) {
    const { right, up, forward } = v.at;
    v.x = e.x + right * c - forward * s;
    v.y = e.y + up;
    v.z = e.z - right * s - forward * c;
  }
  // Broken legs still carry the robot, and still stop a shot.
  return e.volumes.filter((v) => v.part === "legs" || !lost(e, v.part));
}

// What each loss does to the fight, on top of the whole robot's numbers.
const effects = {
  // No slab: it stops covering the others and fires twice instead.
  guard(e) {
    e.volley = { shots: 2, gap: 0.55 };
    e.windup *= 0.8;
  },
  // No gun: it runs at the player and swings from an arm away, so it stays in full view.
  gun(e) {
    Object.assign(e, { charge: true, reach: 5.5, contact: 1.9, rushSpeed: 11, windup: 0.6, recovery: 1, damage: 30 });
    e.speed = 5.4;
    e.tactics = { ...e.tactics, leash: 80 };
  },
  // No legs: it drags itself and can be walked round.
  legs(e) {
    e.speed = e.base.speed * rules.crawl;
    e.tactics = { ...e.tactics, turn: Math.min(1.3, e.tactics.turn * 0.6) };
    if (e.type === "Hound") Object.assign(e, { reach: 2.4, rushSpeed: 5, damage: 12 });
  },
  // No head: it shoots at the last place it heard.
  head(e) {
    e.blind = true;
  },
};
function refit(e) {
  Object.assign(e, e.base, { charge: false, blind: false, contact: undefined, rushSpeed: undefined });
  for (const part of ["guard", "gun", "legs", "head"]) if (lost(e, part)) effects[part](e);
}

// Two robots of the run held together by a line: while it holds, each takes a part of a shot only.
// Hitting both within the window parts it for a while, and so does freezing one; felling one ends it.
// Not a thicker hull: any gun can switch from one to the other, and a gun that reaches both does it
// with one shot.
export const tie = { window: 1.6, share: 0.25, open: 4 };
export function bind(a, b) {
  return (a.bond = b.bond = { pair: [a, b], hit: [-9, -9], open: -9 });
}
export const twin = (e) => e.bond?.pair[e.bond.pair[0] === e ? 1 : 0];
export const tight = (bond, t) => bond.open <= t && bond.pair.every((e) => e.hp > 0);
export function part(e) {
  if (e.bond) e.bond.open = (e.clock || 0) + tie.open;
}
// True while the line still holds after this hit.
function holds(e) {
  const { bond } = e,
    now = e.clock || 0;
  if (!bond || !tight(bond, now)) return false;
  const i = bond.pair[0] === e ? 0 : 1;
  bond.hit[i] = now;
  if (now - bond.hit[1 - i] > tie.window) return true;
  part(e);
  return false;
}

// Apply one shot. Returns what the shot did for the marker, the sound and the art.
export function wound(e, part, damage, behind) {
  const bound = holds(e);
  if (bound) damage = Math.max(1, Math.round(damage * tie.share));
  const shield = e.shield || 0;
  const soaked = Math.min(shield, damage);
  e.shield = shield - soaked;
  let left = damage - soaked,
    plated = false,
    severed = null;
  if (left && part !== "body" && !lost(e, part)) {
    e.parts[part] = Math.max(0, e.parts[part] - left);
    if (!e.parts[part]) severed = part;
    // The slab is held in front of the hull, so nothing gets through to it.
    plated = part === "guard";
    left = plated ? 0 : Math.round(left * rules.through);
  } else if (left && e.plated && !e.lost.length && !behind) {
    plated = true;
    left = Math.round(left * rules.plated);
  }
  const taken = Math.min(e.hp, left);
  e.hp -= taken;
  if (severed && e.hp) {
    e.lost.push(severed);
    refit(e);
    e.warn = 0;
    e.aim = null;
    e.state = "interrupted";
    e.ready = (e.clock || 0) + rules.stagger;
  }
  return { damage: soaked + taken, plated: plated || bound, severed: e.hp ? severed : null };
}
// Put the limb lost last back on, weaker than it was, and patch some of the hull.
export function restore(e) {
  const part = e.lost.pop();
  e.parts[part] = Math.round(e.wholes[part] * rules.regrown);
  e.hp = Math.min(e.full, e.hp + Math.round(e.full * rules.patched));
  refit(e);
  return part;
}
