// Drive the real input handlers through the known approach. No simulation writes.
import assert from "node:assert/strict";
import { stationRoute, ridgeRoute, gantry, gallery } from "./lanes.mjs";
import { industrialBoxes, castleBoxes } from "../front.js";
import { lineClear } from "../combat.js";
import { currentLink } from "../link.js";
import { paths } from "./map.mjs";

const finish = [[3, 13], [-23, 13], ...paths[1].slice(4, 8), [22, -11], ...paths[2]];

export async function runApproach(
  page,
  step,
  {
    reaction = Number(process.env.REACTION ?? 0.25),
    full = false,
    links = process.env.LINKS === "1",
    shots,
    id,
    target = "raid",
    mx = 0,
    my = 0,
  } = {},
) {
  await page.waitForFunction(() => window.game?.rules === 9 && document.pointerLockElement !== null);
  const hill = await page.evaluate(() => game.boxes.some(b => b.kind === "sanctum"));
  const geometry = hill ? castleBoxes : industrialBoxes;
  const street = (hill ? ridgeRoute : stationRoute)(process.env.LANE ?? "E");
  assert.deepEqual(street.at(-1), [0,35]);
  const high = full && process.env.DIRECT && process.env.HIGH;
  const vault = high && process.env.VAULT;
  const upper = hill ? gallery : gantry;
  const launchPath = hill ? [[0,10],[0,4],[-9,4],...gallery.slice(5)] : [[6,11],[12,11],...gantry.slice(5)];
  const route = (high ? street.slice(0,-1).concat(vault ? [...(hill ? [] : [[3,16]]),...launchPath] : upper) : street.concat(full ? process.env.DIRECT ? paths[0] : finish : [])).map(([x,z]) => ({x,z}));
  console.log("start", target, await page.evaluate(() => [game.p.x, game.p.z]));
  const keys = new Set();
  async function set(key, down) {
    if (keys.has(key) === down) return;
    if (down) keys.add(key);
    else keys.delete(key);
    const fn = down ? "down" : "up";
    if (key === "left" || key === "right") await page.mouse[fn]({ button: key });
    else await page.keyboard[fn](key);
  }
  const spent = { fight: 0, move: 0, heal: 0, hold: 0 };
  const captured = new Set();
  let i = 0,
    last = -1,
    ready = 0,
    previous,
    stuck = 0,
    prevFront = 0,
    pending;
  let phase = "hold",
    priorTime = 0;
  for (let frame = 0; frame < 3600; frame++) {
    if (pending)
      await page.evaluate(() => {
        window.raidTestDraw = true;
      });
    await step(page, 100);
    if (pending) {
      await page.screenshot({ path: shots + "/" + id + "-" + pending + ".jpg", quality: 92 });
      await page.evaluate(() => {
        window.raidTestDraw = false;
      });
      pending = null;
    }
    const { p, t, front, a, b, core, enemies, end, lock, ring } = await page.evaluate((links) => {
      const { p, t, front, a, b, core, enemies, end } = game;
      return {
        p,
        t,
        front,
        a,
        b,
        core,
        end,
        lock: !!document.pointerLockElement,
        ring: links ? { link: game.link, zone: game.zone, blockers: { length: game.blockers.length } } : null,
        enemies: enemies.map(({ x, y, z, h, hp, state }) => ({ x, y, z, h, hp, state })),
      };
    }, links);
    spent[phase] += t - priorTime;
    priorTime = t;
    if (high && !vault && p.z > 14 && p.z < 16) assert(p.y >= 3.95,"left upper level");
    if (front !== prevFront) {
      console.log("checkpoint", target, front, t.toFixed(1), p.hp, p.kills);
      prevFront = front;
    }
    if (end) {
      for (const key of [...keys]) await set(key, false);
      const stats = Object.fromEntries(Object.entries(spent).map(([k, v]) => [k, +v.toFixed(2)]));
      return {
        target,
        end,
        time: t,
        reaction,
        spent: stats,
        links,
        front,
        a,
        b,
        core,
        kills: p.kills,
        damage: p.taken,
        shots: p.shots,
        hits: p.hits,
        waypoint: i,
        mx,
        my,
      };
    }
    if (!full && i === route.length - 1 && Math.hypot(p.x, p.z - 35) < 0.7) {
      for (const key of [...keys]) await set(key, false);
      assert.equal(front, 1);
      return { mx, my, front, time: t };
    }
    assert(lock, "lost pointer lock");
    const d = (o) => Math.hypot(p.x - o.x, p.z - o.z);
    const eye = { x: p.x, y: p.y + p.eye, z: p.z };
    let range = 22,
      index = -1;
    for (const [j, e] of enemies.entries()) {
      if (e.hp <= 0 || e.state === "disabled" || d(e) >= range) continue;
      if (lineClear(eye, { x: e.x, y: e.y + e.h * 0.62, z: e.z }, geometry)) {
        index = j;
        range = d(e);
      }
    }
    if (index !== last) ready = t + reaction;
    last = index;
    // The visible ring uses the same sight and timing test as the HUD.
    const node = ring && !enemies[index] && currentLink({ ...ring, p, t, boxes: geometry });
    const enemy = enemies[index] || (node && { ...node, h: 0 });
    if (node) range = d(node);
    let wp = route[i];
    const near = d(wp) < (full && i === route.length - 1 ? 2 : 0.68);
    const holding = (wp.z === 0 && !(wp.x < 0 ? a : b)) || i === route.length - 1;
    if (near && !holding) {
      wp = route[++i];
      stuck = 0;
    }
    const heal = !enemy && p.med > 0 && (p.hp < 70 || p.heal > 0);
    const move = !enemy && !heal && !(near && holding);
    if (move && previous && d(previous) < 0.08) stuck++;
    else stuck = 0;
    previous = move ? p : null;
    if (stuck > 45) assert.fail("blocked at " + JSON.stringify({ i, wp, x: p.x, z: p.z, t }));
    const escape = stuck > 7 ? (stuck % 16 < 8 ? -1 : 1) * 0.74 : 0;
    const aim = enemy || wp;
    const yaw = Math.atan2(p.x - aim.x, p.z - aim.z) + escape;
    const turn = Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw));
    const pitch = enemy ? Math.atan2(enemy.y + enemy.h * 0.62 - eye.y, range) : 0;
    const sens = 0.002 * (1 - p.ads * 0.35);
    if (enemy || move)
      await page.mouse.move((mx += Math.round(turn / sens)), (my += Math.round((p.pitch - pitch) / sens)));
    await set("w", move);
    await set("Shift", move);
    const roof = !hill && process.env.LANE === "R";
    const launch = move && roof && ((p.z < 76.7 && p.z > 75.5) || (p.z < 56.3 && p.z > 55));
    const spring = vault && move && p.y < .1 && Math.hypot(p.x-launchPath[0][0],p.z-launchPath[0][1]) < .8;
    await set("Space", spring || launch || stuck === 6);
    if(vault && p.z < -2 && p.z > -5) assert(p.y>3.95,"missed gallery");
    if (roof && p.z < 49 && p.z > 46) assert(p.y > 3.8, "missed depot landing");
    await set("e", heal);
    await set("r", !enemy && !p.reload && p.ammo < 18);
    await set("right", !!enemy);
    await set("left", !!enemy && t >= ready);
    phase = enemy ? "fight" : heal ? "heal" : move ? "move" : "hold";
    if (shots) {
      const name =
        p.z > 47 && p.z < 50 ? "depot" : p.z > 76 && p.z < 83 ? "rail" : p.z > 97 && p.z < 100 ? "market" : p.z > 59 && p.z < 63 ? "garden" :
        p.z<14 && p.z>12 ? "pad" : p.y > 4.4 && p.z<10 ? "air" : p.z<2 && p.z>0 ? "gallery" : p.z < 35 && p.z > 30 ? "base" : p.z < 12 && p.z > 8 ? "inside" : p.z < -20 && p.z > -24 ? "siege" : core > 0
          ? "core"
          : enemy && p.ads > 0.9
            ? "fight-" + front
            : near && holding
              ? "capture-" + i
              : t < 0.5
                ? "spawn"
                : null;
      if (name && !captured.has(name)) {
        pending = name;
        captured.add(name);
      }
    }
    if (process.env.TRACE && frame % 10 === 0) console.error(t, i, p.x, p.z, p.hp, index, p.shots, core);
  }
  assert.fail("raid did not end");
}
