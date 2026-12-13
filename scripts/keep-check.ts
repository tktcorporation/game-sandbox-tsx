/**
 * KEEP's rules played headless (docs/keep/design.md, 兵士・攻め):
 *
 *   npx tsx scripts/keep-check.ts
 *
 * 1. Every soldier of every layout stands on a floor at its y, inside the world, in no box.
 * 2. A rifle in the open shoots a player standing in its sight; one behind a wall does not.
 * 3. A hit from behind does more than one from the front; an unaware soldier takes more.
 * 4. The sniper cannot fire inside its blind spot; the turret cannot fire behind its arc.
 * 5. The charger waits until the player comes near, then strikes.
 * 6. A drone that sees the player calls the soldiers round it.
 * 7. Standing on the core takes it in CAPTURE.time; a defender on it stops that.
 * 8. A shot up or down into a body meets it through its top or bottom too.
 * 9. The feel (Ringfall's): a near miss lands on the soldier it nearly met, a wide one does not;
 *    enough damage at once reels a soldier back and loses its wind-up; the rifle's climb settles
 *    back where the player aimed; forward held turns into a sprint, crouch at a run slides, and a
 *    jump out of the slide carries more speed.
 * 10. The soldiers (Ringfall's SHOT, COVER, PURSUE): rifles that start a fight together wind up one
 *    after another; a rifle squats behind low cover through its pause, hidden, and steps out to fire
 *    again; a player standing still takes far more than one strafing; two rifles do more than one
 *    but not twice as much; a rifle that loses a running player goes where they were heading.
 * 11. The barracks (meta/profile.ts): a raid pays for each soldier downed by its slots and level and
 *    for the core; a level is paid when it starts, one at a time, and stands only once its time has
 *    passed; a broken save reads back as a sound profile.
 * 12. The player's own defence: a new profile holds the light layout on its posts; a soldier is
 *    refused past the barracks' room; the defence attacked stands each soldier at its kind's level
 *    and pays nothing; a save's posts no longer known and room past the barracks' are dropped; no
 *    kind a post allows sees a player at any way in for 3 s, and each kind it refuses would.
 * 13. The camp (sim/camp.ts): its tables stand clear of the fort's boxes in the hall; walked from
 *    where the camp starts, each station comes within reach and opens its tab, the gate round the
 *    hall's baffle; a table stops the body; the barracks' row stands one of each kind at its level,
 *    still, and nothing hurts the player.
 * 14. The rock (sim/map.ts, 岩の形): a jump's rise and the mantle's reach together fall short of
 *    `MANTLE_TOP`, and no rock stands within a jump of a low block of rock at a height between a
 *    step and that.
 * 15. The dunes (sim/terrain.ts): none comes near a box on the ground or a way in, onto the
 *    dry wash or past the world's edge (the ground out to the haze is drawn flat); a body walks up and over one; a shot over a crest at a body lying behind it is
 *    stopped, and one over its head is not.
 *
 * Exits 1 on a failure.
 */
import { BOXES, CORE, ENTRIES, MANTLE_TOP, WORLD } from "../src/keep/sim/map";
import { groundAt, rayHit, STEP_UP } from "../src/keep/sim/geom";
import { DRONE, KINDS } from "../src/keep/sim/kinds";
import { LAYOUTS, type Layout, type Placed } from "../src/keep/sim/layouts";
import { alive, CAPTURE, hitSoldier, newRaid, stepRaid, type Raid, type RaidInput } from "../src/keep/sim/raid";
import { newPlayer, stepPlayer, TICK, type Input } from "../src/keep/sim/player";
import { BARRACKS, cannotPlace, cannotUpgrade, finishUpgrade, newProfile, ownLayout, parseProfile, PAY, place, raidPay, settle, slotsUsed, startUpgrade, upgradeCost, upgradeMs } from "../src/keep/meta/profile";
import { ORBIT_HITS, SEES_IN, SPOTS } from "../src/keep/sim/spots";
import type { Kind } from "../src/keep/sim/kinds";
import { defenceSlots, putOn, takes } from "../src/keep/view/defence";
import { CAMP_START, GATE, inHall, newCamp, stationNear, stepCamp, TABLES, type Station } from "../src/keep/sim/camp";
import { MOVE } from "../src/keep/sim/player";
import { CLEAR, DUNES, duneAt, duneOver, ENTRY_CLEAR, WASH } from "../src/keep/sim/terrain";

const fails: string[] = [];
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${what}`);
  if (!cond) fails.push(what);
};

// 1. Placements.
for (const l of LAYOUTS) {
  let bad = 0;
  for (const s of l.soldiers) {
    const spec = KINDS[s.kind];
    const why: string[] = [];
    if (s.x < WORLD.x0 || s.x > WORLD.x1 || s.z < WORLD.z0 || s.z > WORLD.z1) why.push("outside");
    const floor = groundAt(s.x, s.z, s.y + 0.01, spec.r, 0.05);
    if (Math.abs(floor - s.y) > 0.02) why.push(`floor ${floor} not ${s.y}`);
    const h = s.kind === "drone" ? 0.5 : spec.h;
    const y0 = s.kind === "drone" ? s.y + 7.5 : s.y + 0.46;
    for (const b of BOXES) {
      if (s.x + spec.r <= b.x0 || s.x - spec.r >= b.x1 || s.z + spec.r <= b.z0 || s.z - spec.r >= b.z1) continue;
      if (b.h <= y0 || b.y0 >= s.y + (s.kind === "drone" ? 8.5 : h)) continue;
      why.push(`in a ${b.kind} ${b.x0},${b.z0}..${b.x1},${b.z1} y${b.y0}..${b.h}`);
    }
    if (why.length) {
      bad++;
      console.log(`  ${l.name} ${spec.name} (${s.x},${s.y},${s.z}): ${why.join("; ")}`);
    }
  }
  const slots = l.soldiers.reduce((n, s) => n + KINDS[s.kind].slots, 0);
  ok(bad === 0, `${l.name}: ${l.soldiers.length} soldiers (${slots} slots) stand on floors`);
}

// A layout of one soldier, and a raid on it with the player stood somewhere.
const one = (s: Placed): Layout => ({ id: "t", name: "t", stars: 1, soldiers: [s] });
const still = (over: Partial<RaidInput> = {}): RaidInput => ({ mx: 0, mz: 0, yaw: 0, pitch: 0, jump: false, sprint: false, crouch: false, fire: false, aim: false, reload: false, ...over });
function standAt(r: Raid, x: number, z: number, y = 0) {
  r.player.x = x;
  r.player.z = z;
  r.player.y = y;
}
function run(r: Raid, sec: number, input: (r: Raid) => RaidInput = () => still()) {
  for (let t = 0; t < sec && !r.end; t += TICK) {
    const inp = input(r);
    r.player.yaw = inp.yaw;
    stepRaid(r, inp);
    // Keep the player where the test put them (no regen into the numbers).
  }
}
const yawTo = (r: Raid, x: number, z: number) => Math.atan2(x - r.player.x, -(z - r.player.z));

// 2. Sight: open ground south of the fort (y 0 at z 80, nothing between x -10..10, z 62..90).
{
  const r = newRaid(one({ kind: "rifle", x: 0, y: 0, z: 84, yaw: Math.PI, level: 1 }), 0);
  standAt(r, 0, 104 - 10 - 0); // 10 m behind? no: in front, the rifle faces south (+z)
  standAt(r, 0, 94);
  run(r, 6);
  ok(r.hp < 100, `a rifle in the open hits a player 10 m in front of it (hp ${r.hp.toFixed(0)})`);
}
{
  // Behind the south outer wall (z 40), the rifle inside the front court facing it.
  const r = newRaid(one({ kind: "rifle", x: 20, y: 0, z: 34, yaw: Math.PI, level: 1 }), 0);
  standAt(r, 20, 46);
  run(r, 6);
  ok(r.hp >= 100 && r.soldiers[0].mode !== "fight", `a rifle does not see or hit a player behind a wall (hp ${r.hp.toFixed(0)}, ${r.soldiers[0].mode})`);
}

// 3. Flanks: one shot into a rifle's back against its front, and into an unaware one.
function oneShot(soldierYaw: number, wake: boolean) {
  const r = newRaid(one({ kind: "rifle", x: 0, y: 0, z: 84, yaw: soldierYaw, level: 1 }), 0);
  standAt(r, 0, 92);
  const s = r.soldiers[0];
  if (wake) {
    s.mode = "fight";
    s.aware = 1;
  }
  const yaw = yawTo(r, s.x, s.z);
  // Aim at the chest, from the player's eye.
  const pitch = Math.atan2(s.y + 1.2 - (r.player.y + 1.6), Math.hypot(s.x - r.player.x, s.z - r.player.z));
  r.player.yaw = yaw;
  r.player.pitch = pitch;
  r.rng = () => 0.5; // no spread
  stepRaid(r, still({ yaw, pitch, fire: true }));
  return s.maxHp - s.hp;
}
const front = oneShot(Math.PI, true), back = oneShot(0, true), unaware = oneShot(0, false);
ok(back > front, `a shot in the back (${back.toFixed(1)}) does more than one in the front (${front.toFixed(1)})`);
ok(unaware > back, `an unaware soldier (${unaware.toFixed(1)}) takes more than an aware one (${back.toFixed(1)})`);

// 4. Blind spots.
{
  const r = newRaid(one({ kind: "sniper", x: 0, y: 0, z: 84, yaw: Math.PI, level: 1 }), 0);
  standAt(r, 0, 90);
  run(r, 8);
  ok(r.hp >= 100, `the sniper does not fire inside its blind spot (hp ${r.hp.toFixed(0)})`);
  standAt(r, 0, 84 - 0.01);
  const r2 = newRaid(one({ kind: "sniper", x: 0, y: 0, z: 62, yaw: Math.PI, level: 1 }), 0);
  standAt(r2, 0, 96);
  run(r2, 8);
  ok(r2.hp < 100, `the sniper hits a player 34 m off (hp ${r2.hp.toFixed(0)})`);
}
{
  const r = newRaid(one({ kind: "turret", x: 0, y: 0, z: 84, yaw: Math.PI, level: 1 }), 0);
  standAt(r, 0, 76); // behind it
  run(r, 6);
  ok(r.hp >= 100, `the turret does not fire behind its arc (hp ${r.hp.toFixed(0)})`);
  standAt(r, 0, 94);
  run(r, 6);
  ok(r.hp < 100, `the turret fires across its arc (hp ${r.hp.toFixed(0)})`);
}

// 5. The charger.
{
  const r = newRaid(one({ kind: "charger", x: 0, y: 0, z: 70, yaw: Math.PI, level: 1 }), 0);
  standAt(r, 0, 88);
  run(r, 4);
  ok(r.soldiers[0].mode === "idle" && Math.hypot(r.soldiers[0].x, r.soldiers[0].z - 70) < 0.1, `the charger waits while the player is 18 m off`);
  standAt(r, 0, 79);
  run(r, 4);
  ok(r.hp < 100, `the charger rushes and strikes a player who comes within ${9} m (hp ${r.hp.toFixed(0)})`);
}

// 6. The drone's call: a rifle facing away 30 m from the player learns where they are.
{
  const l: Layout = { id: "t", name: "t", stars: 1, soldiers: [
    { kind: "drone", x: 0, y: 0, z: 80, yaw: 0, level: 1 },
    { kind: "rifle", x: 30, y: 0, z: 66, yaw: 0, level: 1 },
  ] };
  const r = newRaid(l, 0);
  standAt(r, 0, 86);
  run(r, 3);
  ok(r.soldiers[0].mode === "fight" && r.soldiers[1].mode !== "idle", `a drone that sees the player calls a rifle 30 m away (${r.soldiers[0].mode}, ${r.soldiers[1].mode})`);
}

// 7. The core.
{
  const r = newRaid({ id: "t", name: "t", stars: 1, soldiers: [] }, 0);
  standAt(r, CORE.x + 2, CORE.z);
  run(r, CAPTURE.time + 0.5);
  ok(!!r.end?.won, `standing on the core takes it in ${CAPTURE.time} s`);
  const g = newRaid(one({ kind: "heavy", x: CORE.x, y: 0, z: CORE.z + 3, yaw: 0, level: 1 }), 0);
  g.soldiers[0].hp = 1e9;
  g.hp = 1e9;
  standAt(g, CORE.x - 2, CORE.z);
  run(g, CAPTURE.time + 0.5, () => still());
  ok(!g.end?.won, `a defender on the core's ground stops it being taken`);
}

// 8. Steep shots: up at a drone's hull from 5 m off, down into a rifle's shoulders from above.
{
  const r = newRaid({ id: "t", name: "t", stars: 1, soldiers: [
    { kind: "drone", x: 0, y: 0, z: 80, yaw: 0, level: 1 },
    { kind: "rifle", x: 10, y: 0, z: 80, yaw: 0, level: 1 },
  ] }, 0);
  const [d, f] = r.soldiers;
  const ray = (s: typeof d, ox: number, oy: number, oz: number, ty: number) => {
    const dx = s.x - ox, dy = ty - oy, dz = s.z - oz, l = Math.hypot(dx, dy, dz);
    return hitSoldier(s, ox, oy, oz, dx / l, dy / l, dz / l, 100);
  };
  ok(!!ray(d, d.x - 5, 1.5, d.z, d.y), `a shot up at a drone's middle from 5 m off hits it (${d.y.toFixed(1)} m up)`);
  const sh = f.y + 1.2;
  const down = ray(f, f.x - 0.05, f.y + 6, f.z, sh);
  ok(!!down, `a shot straight down onto a rifle hits it`);
}

// 9. The feel.
{
  // A shot at a rifle 20 m off, `off` degrees to its side, from the hip with no spread.
  const shotOff = (off: number) => {
    const r = newRaid(one({ kind: "rifle", x: 0, y: 0, z: 84, yaw: 0, level: 1 }), 0);
    standAt(r, 0, 104);
    const s = r.soldiers[0];
    const yaw = yawTo(r, s.x, s.z) + off * (Math.PI / 180);
    const pitch = Math.atan2(s.y + 1.1 - (r.player.y + 1.6), 20);
    r.player.yaw = yaw;
    r.player.pitch = pitch;
    r.rng = () => 0;
    stepRaid(r, still({ yaw, pitch, fire: true }));
    return s.hp < s.maxHp;
  };
  ok(shotOff(2.5) && !shotOff(6), `a near miss 2.5° off a rifle 20 m away hits it, one 6° off does not`);

  // Headshots into a rifle winding up: it reels and loses the wind-up.
  const r = newRaid(one({ kind: "rifle", x: 0, y: 0, z: 84, yaw: Math.PI, level: 1 }), 0);
  standAt(r, 0, 94);
  const s = r.soldiers[0];
  s.mode = "fight";
  s.aware = 1;
  r.rng = () => 0;
  let staggered = false, lostWindup = false;
  for (let i = 0; i < 60 && !staggered; i++) {
    s.tele = 0.5;
    r.recoil = r.recoilYaw = 0;
    const yaw = yawTo(r, s.x, s.z);
    const pitch = Math.atan2(s.y + s.spec.head - (r.player.y + 1.6), Math.hypot(s.x - r.player.x, s.z - r.player.z));
    r.player.yaw = yaw;
    r.player.pitch = pitch;
    standAt(r, 0, 94);
    stepRaid(r, still({ yaw, pitch, fire: true }));
    if (r.events.some((e) => e.type === "stagger")) {
      staggered = true;
      lostWindup = s.tele === 0 && s.reel > 0;
    }
  }
  ok(staggered && lostWindup && alive(s), `headshots reel a rifle back and lose its wind-up (${(s.maxHp - s.hp).toFixed(0)} damage)`);

  // A spray climbs, then settles back on its own; the aim itself stays where it was.
  const q = newRaid(one({ kind: "rifle", x: 0, y: 0, z: -40, yaw: 0, level: 1 }), 0);
  standAt(q, 0, 94);
  q.player.yaw = Math.PI;
  let peak = 0;
  for (let i = 0; i < 10 * 6; i++) {
    stepRaid(q, still({ yaw: Math.PI, fire: true }));
    peak = Math.max(peak, q.recoil);
  }
  for (let i = 0; i < 60; i++) stepRaid(q, still({ yaw: Math.PI }));
  ok(peak > 0.4 && q.recoil < peak * 0.05 && q.player.pitch === 0, `a spray climbs ${peak.toFixed(1)}° and settles back to ${q.recoil.toFixed(2)}° in a second`);

  // Forward held runs; crouch at a run slides faster; a jump out of the slide carries on faster.
  const p = newPlayer(0, 64, Math.PI);
  const go = (over: Partial<Input>): Input => ({ mx: 0, mz: 1, yaw: Math.PI, pitch: 0, jump: false, sprint: false, crouch: false, ...over });
  for (let i = 0; i < 60; i++) stepPlayer(p, go({}));
  const run = Math.hypot(p.vx, p.vz);
  stepPlayer(p, go({ crouch: true }));
  const slid = p.sliding, slide = Math.hypot(p.vx, p.vz);
  for (let i = 0; i < 6; i++) stepPlayer(p, go({ crouch: true }));
  stepPlayer(p, go({ crouch: true, jump: true }));
  const jumped = Math.hypot(p.vx, p.vz);
  ok(p.sprinting || run > 7, `forward held for a second runs (${run.toFixed(1)} m/s)`);
  ok(slid && slide > run, `crouch at a run slides (${slide.toFixed(1)} m/s)`);
  ok(!p.ground && jumped > slide - 0.5, `a jump out of the slide carries on (${jumped.toFixed(1)} m/s)`);
}

// 10. The soldiers.
{
  const rifle = (x: number, z: number): Placed => ({ kind: "rifle", x, y: 0, z, yaw: Math.PI, level: 1 });
  const many = (ss: Placed[]): Layout => ({ id: "t", name: "t", stars: 1, soldiers: ss });
  // Held in place, never worn down, the damage it took and the wind-ups at it counted.
  const play = (r: Raid, sec: number, mx: (t: number) => number = () => 0) => {
    const at = { x: r.player.x, z: r.player.z };
    let dmg = 0;
    const first = new Map<number, number>();
    for (let t = 0; t < sec; t += TICK) {
      r.hp = 100;
      const m = mx(t);
      if (m === 0) standAt(r, at.x, at.z);
      stepRaid(r, still({ yaw: Math.PI, mx: m }));
      for (const e of r.events) {
        if (e.type === "hurt") dmg += e.dmg;
        if (e.type === "fire" && !first.has(e.id)) first.set(e.id, r.time);
      }
    }
    return { dmg, first };
  };

  const three = newRaid(many([rifle(-4, 84), rifle(0, 84), rifle(4, 84)]), 0);
  standAt(three, 0, 98);
  const times = [...play(three, 6).first.values()].sort((a, b) => a - b);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  ok(times.length === 3 && gaps.every((g) => g >= 0.3), `three rifles wind up one after another (${times.map((t) => t.toFixed(2)).join(", ")} s)`);

  // Low cover (1.2 m) 2 m in front of a rifle at (25, 48), the player 18 m beyond it.
  const c = newRaid(one(rifle(25, 48)), 0);
  standAt(c, 25, 66);
  const s = c.soldiers[0];
  let hidden = 0, out = 0;
  const at = { x: 25, z: 66 };
  for (let t = 0; t < 12; t += TICK) {
    c.hp = 100;
    standAt(c, at.x, at.z);
    stepRaid(c, still({ yaw: Math.PI }));
    if (s.mode === "fight" && s.duck > 0.9 && !s.sees) hidden += TICK;
    for (const e of c.events) if (e.type === "fire") out++;
  }
  ok(hidden > 4 && out >= 3, `a rifle squats out of sight behind low cover (${hidden.toFixed(1)} s of 12) and steps out to fire (${out} wind-ups)`);

  const solo = (() => { const r = newRaid(one(rifle(0, 84)), 0); standAt(r, 0, 98); return play(r, 20).dmg; })();
  const strafing = (() => { const r = newRaid(one(rifle(0, 84)), 0); standAt(r, 0, 98); return play(r, 20, (t) => (Math.floor(t / 0.9) % 2 ? 1 : -1)).dmg; })();
  const pair = (() => { const r = newRaid(many([rifle(0, 84), rifle(-6, 84)]), 0); standAt(r, 0, 98); return play(r, 20).dmg; })();
  ok(solo > strafing * 2.5, `a rifle does ${solo.toFixed(0)} to a player standing in 20 s, ${strafing.toFixed(0)} to one strafing`);
  ok(pair > solo * 1.1 && pair < solo * 1.8, `two rifles do ${pair.toFixed(0)} to a player standing, ${(pair / solo).toFixed(2)} times one`);

  // Seen running east for a second, then gone: it goes after where they were heading.
  const q = newRaid(one(rifle(0, 84)), 0);
  for (let t = 0; t < 1.5; t += TICK) {
    q.hp = 100;
    standAt(q, 0, 98);
    q.player.vx = 5;
    q.player.vz = 0;
    stepRaid(q, still({ yaw: Math.PI }));
  }
  const g = q.soldiers[0];
  standAt(q, 0, -60);
  q.player.vx = 0;
  stepRaid(q, still({ yaw: Math.PI }));
  ok(g.mode === "fight" && !g.sees && !!g.known && g.known.x > 5, `a rifle that loses a running player looks ahead of them (${g.known?.x.toFixed(1)} m east of where it last saw them)`);
}

// 11. The barracks.
{
  const light = LAYOUTS.find((l) => l.id === "light")!;
  const r = newRaid(light, 0);
  const slots = r.soldiers.reduce((n, s) => n + s.spec.slots * s.level, 0);
  for (const s of r.soldiers) s.mode = "down";
  r.end = { won: true, time: 60, downs: 0 };
  const pay = raidPay(r, light);
  ok(pay.downed === PAY.perSlot * slots && pay.core === PAY.core[light.stars], `a cleared ${light.name} pays ${pay.downed} for its soldiers and ${pay.core} for the core`);
  const lost = newRaid(light, 0);
  lost.soldiers[0].mode = "down";
  lost.end = { won: false, time: 30, downs: 0 };
  const lp = raidPay(lost, light);
  ok(lp.core === 0 && lp.downed === PAY.perSlot * lost.soldiers[0].spec.slots * lost.soldiers[0].level, `a lost raid still pays for the soldiers downed (${lp.total})`);

  const t0 = 1_000_000;
  let p = settle(newProfile(), { downed: 0, core: 0, total: upgradeCost("heavy", 2) - 1 });
  ok(cannotUpgrade(p, "heavy") === "short" && startUpgrade(p, "heavy", t0) === p, "a heavy's level is refused one 資材 short");
  p = settle(p, { downed: 0, core: 0, total: upgradeCost("rifle", 2) });
  const before = p.res;
  p = startUpgrade(p, "rifle", t0);
  ok(p.res === before - upgradeCost("rifle", 2) && p.up?.to === 2 && p.levels.rifle === 1, "a rifle's level 2 is paid when it starts");
  ok(cannotUpgrade(p, "heavy") === "busy", "a second kind waits while one is rising");
  ok(finishUpgrade(p, t0 + upgradeMs(2) - 1) === p, "a level does not stand a moment early");
  const done = finishUpgrade(p, t0 + upgradeMs(2));
  ok(done.levels.rifle === 2 && done.up === null, "a level stands once its time has passed");
  const back = parseProfile(JSON.parse(JSON.stringify(p)));
  ok(back.res === p.res && back.up?.done === p.up?.done, "a profile with a level rising reads back the same");
  const broken = parseProfile({ res: -5, levels: { rifle: 9, heavy: "x" }, up: { kind: "rifle", to: 7, from: 0, done: 1 } });
  ok(broken.res === 0 && broken.levels.rifle === 5 && broken.levels.heavy === 1 && broken.up === null, "a broken save reads back as a sound profile");
}

// 12. The player's own defence.
{
  let p = newProfile();
  const light = LAYOUTS.find((l) => l.id === "light")!;
  ok(Object.keys(p.defence).length === light.soldiers.length, `a new defence holds the light layout's ${light.soldiers.length} soldiers on ${SPOTS.length} posts`);
  const empty = SPOTS.filter((s) => !p.defence[s.id]);
  let i = 0;
  while (slotsUsed(p.defence) + 2 <= BARRACKS.slots) p = place(p, empty[i++].id, "heavy");
  const full = p;
  p = place(p, empty[i].id, "heavy");
  ok(p === full && cannotPlace(full, empty[i].id, "heavy") === "room" && slotsUsed(full.defence) <= BARRACKS.slots, `a heavy past the barracks' ${BARRACKS.slots} slots is refused`);
  {
    // The posts lit for a drag are exactly those a drop takes: a swap whose other soldier may not
    // stand where the carried one came from is not lit (P-7).
    const ban = SPOTS.find((s) => s.not.length)!;
    const banned = ban.not[0];
    const other = SPOTS.find((s) => s.id !== ban.id && !s.not.includes(banned))!;
    let q = newProfile();
    q = { ...q, defence: { [ban.id]: "rifle", [other.id]: banned } };
    const lit = takes(q, "rifle", ban.id);
    const k = SPOTS.findIndex((s) => s.id === other.id);
    ok(!lit[k] && putOn(q, "rifle", other.id, ban.id) === q, `a swap that would put a ${banned} on ${ban.id} is neither lit nor taken`);
    ok(SPOTS.every((s, j) => s.id === ban.id || lit[j] === (putOn(q, "rifle", s.id, ban.id) !== q)), "every post lit for a drag is one a drop takes");
    // A full barracks still offers a kind that fits in place of a soldier (CoC: replace, not erase first).
    const fullRifles = { ...q, defence: Object.fromEntries(SPOTS.filter((s) => !s.not.includes("rifle")).slice(0, BARRACKS.slots).map((s) => [s.id, "rifle" as Kind])) };
    const slotOf = (k: Kind) => defenceSlots(fullRifles).find((t) => t.mark === k)!;
    ok(slotsUsed(fullRifles.defence) === BARRACKS.slots && !slotOf("charger").out && slotOf("heavy").out, "a full barracks keeps a kind of the same room on offer and shuts a larger one");
  }
  p = { ...full, levels: { ...full.levels, heavy: 3 } };
  const own = ownLayout(p);
  const r = newRaid(own, 0);
  ok(r.soldiers.length === Object.keys(p.defence).length && r.soldiers.filter((s) => s.spec.name === KINDS.heavy.name).every((s) => s.level === 3), "the defence attacked stands each soldier at its kind's level");
  for (const s of r.soldiers) s.mode = "down";
  r.end = { won: true, time: 60, downs: 0 };
  ok(raidPay(r, own).total === 0, "a test of the player's own defence pays nothing");
  const save = JSON.parse(JSON.stringify(full));
  save.defence["9:9:9"] = "rifle";
  save.defence[empty[i].id] = "turret";
  const back = parseProfile(save);
  ok(!back.defence["9:9:9"] && slotsUsed(back.defence) <= BARRACKS.slots, "a save's unknown post and room past the barracks' are dropped");
  const old = parseProfile({ v: 1, res: 10, levels: {}, up: null });
  ok(Object.keys(old.defence).length === light.soldiers.length && old.res === 10, "a save from before the defence starts with the light layout's");

  // Every post and kind alone, at every way in, the player standing still for 3 s, at each of the
  // idle glances and loop starts a soldier's id gives (a defence holds at most one soldier a slot).
  const kinds: Kind[] = ["rifle", "heavy", "charger", "drone", "sniper", "turret"];
  const sees: Record<string, Kind[]> = {};
  const phase = (t: Raid, id: number) => {
    const q = t.soldiers[0];
    q.id = id;
    q.orbit = (id * 1.7) % (Math.PI * 2);
  };
  for (const s of SPOTS) {
    for (const k of kinds) {
      seen: for (let id = 0; id < BARRACKS.slots; id++) {
        for (let e = 0; e < ENTRIES.length; e++) {
          const t = newRaid({ id: "t", name: "t", stars: 0, soldiers: [{ kind: k, x: s.x, y: s.y, z: s.z, yaw: s.yaw, level: 1 }] }, e);
          phase(t, id);
          run(t, 3);
          if (t.hp < 100 || t.soldiers.some((q) => q.mode === "fight")) {
            (sees[s.id] ??= []).push(k);
            break seen;
          }
        }
      }
    }
  }
  const same = JSON.stringify(Object.entries(sees).sort()) === JSON.stringify(Object.entries(SEES_IN).sort());
  ok(same, `the kinds each post refuses are those that would see a way in at once (${Object.entries(sees).map(([id, k]) => `${id} ${k.join("+")}`).join(", ")})`);

  // A drone flown a whole loop from each post, nobody near: where it would pass through a box.
  const hits: string[] = [];
  const loop = (Math.PI * 2 * DRONE.radius) / KINDS.drone.speed + 2;
  for (const s of SPOTS) {
    const t = newRaid({ id: "t", name: "t", stars: 0, soldiers: [{ kind: "drone", x: s.x, y: s.y, z: s.z, yaw: s.yaw, level: 1 }] }, 0);
    const d = t.soldiers[0];
    const r = KINDS.drone.r;
    let hit = false;
    for (let time = 0; time < loop && !hit; time += TICK) {
      standAt(t, WORLD.x1 + 200, WORLD.z1 + 200);
      stepRaid(t, still());
      hit = BOXES.some((b) => b.kind !== "core" && d.x > b.x0 - r && d.x < b.x1 + r && d.z > b.z0 - r && d.z < b.z1 + r && d.y > b.y0 - r && d.y < b.h + r);
    }
    if (hit) hits.push(s.id);
  }
  ok(JSON.stringify(hits.sort()) === JSON.stringify([...ORBIT_HITS].sort()), `a drone is refused where its loop would pass through the fort (${hits.join(", ")})`);
}

// 13. The camp.
{
  for (const t of TABLES) {
    ok(inHall(t.x0, t.z0) && inHall(t.x1, t.z1), `${t.name} stands in the hall`);
    const m = MOVE.radius * 2 + 0.2;
    const hit = BOXES.find((b) => b.h > 0.05 && b.y0 < 2 && b.x1 > t.x0 - m && b.x0 < t.x1 + m && b.z1 > t.z0 - m && b.z0 < t.z1 + m);
    ok(!hit, `${t.name} leaves room round it (${hit ? `${hit.kind} ${hit.x0},${hit.z0}` : ""})`);
  }
  // Walks the camp through waypoints, turning toward each; returns the stations it came within reach of.
  const walk = (pts: [number, number][], sec = 12) => {
    const r = newCamp(newProfile().levels);
    const met = new Set<Station>();
    let i = 0;
    for (let t = 0; t < sec && i < pts.length; t += TICK) {
      const p = r.player;
      const [x, z] = pts[i];
      if (Math.hypot(x - p.x, z - p.z) < 0.6) {
        i++;
        continue;
      }
      stepCamp(r, { mx: 0, mz: 1, yaw: Math.atan2(x - p.x, -(z - p.z)), pitch: 0, jump: false, sprint: false, crouch: false });
      const st = stationNear(r);
      if (st) met.add(st.id);
    }
    return { r, met, done: i >= pts.length };
  };
  const plan = walk([[-7.6, -70]]);
  ok(plan.done && plan.met.has("defence"), "the plan table is walked to from the camp's start and within reach");
  const bar = walk([[8.2, -70]]);
  ok(bar.done && bar.met.has("troops"), "the barracks table is walked to and within reach");
  const gate = walk([[1.8, -50], [1.8, -46], [GATE.x, -45.4]]);
  ok(gate.done && gate.met.has("attack"), "the sortie gate is walked to round the hall's baffle and within reach");
  // Into a table head on: the body stays out of it.
  const into = walk([[-10, -70]], 4);
  const tb = TABLES[0], p = into.r.player;
  const inside = p.x > tb.x0 - MOVE.radius + 0.01 && p.x < tb.x1 + MOVE.radius - 0.01 && p.z > tb.z0 - MOVE.radius + 0.01 && p.z < tb.z1 + MOVE.radius - 0.01;
  ok(!inside, `a table stops the body (stood at ${p.x.toFixed(2)}, ${p.z.toFixed(2)})`);
  // From the start, nothing is within reach.
  ok(stationNear(newCamp(newProfile().levels)) === null, "the camp starts with no station within reach");
  ok(Math.hypot(CAMP_START.x - CORE.x, CAMP_START.z - CORE.z) < 20, "the camp starts in sight of the core");
  // The row: one of each kind at the profile's level, standing still; the player unhurt.
  const levels = { ...newProfile().levels, rifle: 3, sniper: 2 };
  const r = newCamp(levels);
  const kinds = r.soldiers.map((s) => s.kind);
  ok(new Set(kinds).size === Object.keys(KINDS).length && kinds.length === Object.keys(KINDS).length, "the barracks' row stands one of each kind");
  ok(r.soldiers.every((s) => s.level === levels[s.kind]), "each kind in the row stands at its level");
  ok(r.soldiers.every((s) => inHall(s.x, s.z) && s.y < 4), "the row stands in the hall, the drone under its ceiling");
  const before = r.soldiers.map((s) => `${s.x},${s.z}`).join(";");
  for (let t = 0; t < 10; t += TICK) stepCamp(r, { mx: 1, mz: 1, yaw: 0.5, pitch: 0, jump: true, sprint: true, crouch: false, fire: true } as Input);
  ok(r.hp === 100 && !r.end && r.soldiers.map((s) => `${s.x},${s.z}`).join(";") === before, "nothing fights in the camp");
}

// 14. The rock.
{
  const rise = MOVE.jump ** 2 / (2 * MOVE.gravity);
  ok(rise + MOVE.mantleReach < MANTLE_TOP, `a jump (${rise.toFixed(2)} m) and a mantle (${MOVE.mantleReach} m) fall short of MANTLE_TOP (${MANTLE_TOP} m)`);
  const rock = BOXES.filter((b) => b.kind === "rock");
  const low = rock.filter((b) => b.y0 < 0.01 && b.h <= 2.5);
  const gap = (a: (typeof BOXES)[number], b: (typeof BOXES)[number]) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
  const climbs = low.flatMap((a) => rock.filter((b) => b !== a && gap(a, b) < 3 && b.h - a.h > STEP_UP && b.h - a.h <= rise + MOVE.mantleReach).map((b) => `${a.x0.toFixed(0)},${a.z0.toFixed(0)} → ${b.h} m`));
  ok(!climbs.length, `no rock is climbed from a low block of rock beside it${climbs.length ? ` (${climbs.slice(0, 3).join(", ")})` : ""}`);
}

// 15. The dunes.
{
  const near = BOXES.filter((b) => b.y0 < 0.01 && duneOver(b.x0 - CLEAR, b.z0 - CLEAR, b.x1 + CLEAR, b.z1 + CLEAR) > 0);
  ok(!near.length, `no dune within ${CLEAR} m of a box on the ground${near.length ? ` (${near.length}, e.g. ${near[0].kind} at ${near[0].x0},${near[0].z0})` : ""}`);
  const out = 400;
  const past = [
    duneOver(WORLD.x0 - out, WORLD.z0 - out, WORLD.x0, WORLD.z1 + out),
    duneOver(WORLD.x1, WORLD.z0 - out, WORLD.x1 + out, WORLD.z1 + out),
    duneOver(WORLD.x0 - out, WORLD.z0 - out, WORLD.x1 + out, WORLD.z0),
    duneOver(WORLD.x0 - out, WORLD.z1, WORLD.x1 + out, WORLD.z1 + out),
  ];
  ok(past.every((h) => h === 0), "no dune past the world's edge, where the ground is drawn flat");
  ok(ENTRIES.every((e) => duneOver(e.x - ENTRY_CLEAR, e.z - ENTRY_CLEAR, e.x + ENTRY_CLEAR, e.z + ENTRY_CLEAR) === 0), `no dune within ${ENTRY_CLEAR} m of a way in`);
  let washHigh = 0;
  for (let i = 0; i + 1 < WASH.points.length; i++)
    for (let t = 0; t <= 1; t += 0.05) {
      const [ax, az] = WASH.points[i], [bx, bz] = WASH.points[i + 1];
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      washHigh = Math.max(washHigh, duneOver(x - WASH.half, z - WASH.half, x + WASH.half, z + WASH.half));
    }
  ok(washHigh === 0, "the dry wash from the south way in to the gate stays flat");
  const d = DUNES[1];
  // Walk from the windward foot over the crest and down the lee side.
  const c = Math.cos(d.a), sn = Math.sin(d.a);
  const at = (v: number) => ({ x: d.x - sn * v, z: d.z + c * v });
  const p = newPlayer(at(-d.rz[0] - 2).x, at(-d.rz[0] - 2).z, 0);
  const goal = at(d.rz[1] + 2);
  let top = 0;
  for (let t = 0; t < 12; t += TICK) {
    p.yaw = Math.atan2(goal.x - p.x, -(goal.z - p.z));
    stepPlayer(p, { mx: 0, mz: 1, yaw: p.yaw, pitch: 0, jump: false, sprint: false, crouch: false });
    top = Math.max(top, p.y);
    if (Math.hypot(goal.x - p.x, goal.z - p.z) < 0.5) break;
  }
  ok(Math.hypot(goal.x - p.x, goal.z - p.z) < 1 && top > d.h - 0.2 && Math.abs(p.y - duneAt(p.x, p.z)) < 0.05, `a body walks over a dune's crest (${top.toFixed(1)} m) and down the far side`);
  const lee = at(d.rz[1] * 0.75), far = at(-d.rz[0] - 20);
  ok(rayHit(far.x, 1.6, far.z, lee.x, duneAt(lee.x, lee.z) + 0.3, lee.z) < 1, "a shot over a crest at a body lying behind it is stopped");
  ok(rayHit(far.x, 1.6, far.z, lee.x, d.h + 2, lee.z) >= 1, "a shot over a dune's crest is not");
}

// Each AI layout against a player who stands still at its entry: nobody fires at the start.
for (const l of LAYOUTS) {
  const r = newRaid(l, 0);
  run(r, 3);
  ok(r.hp >= 100 && r.soldiers.every((s) => s.mode !== "fight"), `${l.name}: nothing sees the player at the south entry`);
  void alive;
}

if (fails.length) {
  console.error(`\n${fails.length} failed`);
  process.exit(1);
}
console.log("\nすべて規則どおり");
