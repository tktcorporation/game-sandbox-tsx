// A robot that comes apart. Only an enemy given `parts` uses this file, so every
// raid and every recorded tape keeps its single hull and its old numbers.
//
// The chest is plated: shots on it do half until any limb is gone. Losing a limb
// staggers the robot, opens the chest and changes how it fights from then on.
export const plan = {
  // Offsets are right, up and forward of the feet, in the robot's own frame.
  head: { right: 0.02, up: 1.5, forward: 0.07, r: 0.2, h: 0.42, hp: 60 },
  gun: { right: 0.41, up: 0.72, forward: 0.13, r: 0.17, h: 0.74, hp: 90 },
  legs: { right: 0, up: 0, forward: 0, r: 0.29, h: 0.8, hp: 90 },
  body: { right: 0, up: 0.8, forward: 0, r: 0.29, h: 0.7 },
};
export const limbs = ["head", "gun", "legs"];
export const rules = { hull: 330, shield: 30, plated: 0.5, through: 0.35, stagger: 0.8, crawl: 0.3 };

export function dismantle(e) {
  e.parts = Object.fromEntries(limbs.map((k) => [k, plan[k].hp]));
  e.lost = [];
  e.hp = e.full = rules.hull;
  e.shield = e.shieldFull = rules.shield;
  e.volley = { shots: 3, gap: 0.45 };
  e.damage = 16;
  return e;
}
export const lost = (e, part) => !!e.lost?.includes(part);

// Hit volumes keep their identity between ticks, so aim assist can hold one.
export function shapes(e) {
  e.volumes ??= Object.keys(plan).map((part) => ({ part, host: e, r: plan[part].r, h: plan[part].h }));
  const s = Math.sin(e.yaw),
    c = Math.cos(e.yaw);
  for (const v of e.volumes) {
    const { right, up, forward } = plan[v.part];
    v.x = e.x + right * c - forward * s;
    v.y = e.y + up;
    v.z = e.z - right * s - forward * c;
  }
  // Broken legs still carry the robot, and still stop a shot.
  return e.volumes.filter((v) => v.part === "legs" || !lost(e, v.part));
}

// What each loss does to the fight.
const effects = {
  // No gun: it runs at the player and swings from an arm away, so it stays in full view.
  gun(e) {
    Object.assign(e, { charge: true, reach: 5.5, contact: 1.9, rushSpeed: 11, windup: 0.6, recovery: 1, damage: 30 });
    e.speed = lost(e, "legs") ? e.speed : 5.4;
    e.tactics = { ...e.tactics, leash: 80 };
  },
  // No legs: it drags itself and can be walked round.
  legs(e) {
    e.speed *= rules.crawl;
    e.tactics = { ...e.tactics, turn: 1.3 };
  },
  // No head: it shoots at the last place it heard.
  head(e) {
    e.blind = true;
  },
};

// Apply one shot. Returns what the shot did for the marker, the sound and the art.
export function wound(e, part, damage, behind) {
  const shield = e.shield || 0;
  const soaked = Math.min(shield, damage);
  e.shield = shield - soaked;
  let left = damage - soaked,
    plated = false,
    severed = null;
  if (left && part !== "body" && !lost(e, part)) {
    e.parts[part] = Math.max(0, e.parts[part] - left);
    if (!e.parts[part]) severed = part;
    left = Math.round(left * rules.through);
  } else if (left && !e.lost.length && !behind) {
    plated = true;
    left = Math.round(left * rules.plated);
  }
  const taken = Math.min(e.hp, left);
  e.hp -= taken;
  if (severed && e.hp) {
    e.lost.push(severed);
    effects[severed](e);
    e.warn = 0;
    e.aim = null;
    e.state = "interrupted";
    e.ready = (e.clock || 0) + rules.stagger;
  }
  return { damage: soaked + taken, plated, severed: e.hp ? severed : null };
}
