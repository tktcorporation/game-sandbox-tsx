import { releaseTrigger } from "./combat.js";
import { cost, raid } from "./raid.js";
import { tick } from "./sim.js";
import { equip } from "./training.js";

// Wire format v1. Each changed row is [step, held keys | flags, ...look, ...settings].
// Preserve JS double precision: even subpixel errors can change a hit or the next AI decision.
const actions = [
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "Space",
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "KeyC",
  "KeyQ",
  "KeyE",
  "KeyR",
  "Digit1",
  "Digit2",
  "Aim",
  "Fire",
];
const look = 1 << actions.length;
const manual = look << 1;
const release = look << 2;
const settings = look << 3;
const previous = new WeakMap();

export function capture(g, keys) {
  const p = g.p;
  let last = previous.get(g);
  if (!last) {
    last = {};
    previous.set(g, last);
    g.tape = { v: 1, ticks: 0, frames: [] };
  }
  let held = 0;
  for (let i = 0; i < actions.length; i++) if (keys[actions[i]]) held |= 1 << i;
  let flags = 0;
  if (last.yaw !== p.yaw || last.pitch !== p.pitch) flags |= look;
  if (p.manualLook && last.manualLook !== p.manualLook) flags |= manual;
  if (last.trigger && !(p.fireHeld || p.charge || p.bufferedFire)) flags |= release;
  if (
    !g.tape.ticks ||
    p.shake !== last.shake ||
    p.assist !== last.assist ||
    p.aspect !== last.aspect ||
    p.fov !== last.fov
  ) {
    flags |= settings;
    last.shake = p.shake;
    last.assist = p.assist;
    last.aspect = p.aspect;
    last.fov = p.fov;
  }
  if (flags || held !== last.held) {
    const row = [g.tape.ticks, held | flags];
    if (flags & look) row.push(p.yaw, p.pitch);
    if (flags & settings) row.push(p.shake ?? 0, p.assist ?? 0, p.aspect ?? 1.78, p.fov ?? 104);
    g.tape.frames.push(row);
    last.held = held;
  }
  g.tape.ticks++;
}

// Recoil, aim assist and charge are simulated. Only external changes between
// this checkpoint and the next tick belong on the tape.
export function checkpoint(g) {
  const last = previous.get(g);
  const p = g.p;
  last.yaw = p.yaw;
  last.pitch = p.pitch;
  last.manualLook = p.manualLook;
  last.trigger = !!(p.fireHeld || p.charge || p.bufferedFire);
}

const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const integer = (n, min, max) => Number.isInteger(n) && between(n, min, max);
function check(ok) {
  if (!ok) throw new Error("Invalid raid replay");
}

function validate(tape, rules) {
  check(tape?.v === 1 && integer(tape.ticks, 0, rules >= 4 ? 28801 : 18001));
  const rows = tape.frames;
  check(Array.isArray(rows) && rows.length <= tape.ticks && (!tape.ticks || rows.length));
  let prev = -1;
  for (const row of rows) {
    check(Array.isArray(row) && row.length >= 2 && row.length <= 8);
    const [at, mask] = row;
    check(integer(at, prev + 1, tape.ticks - 1) && integer(mask, 0, (settings << 1) - 1));
    if (prev < 0) check(at === 0 && mask & settings && mask & look);
    prev = at;
    let j = 2;
    if (mask & look) check(between(row[j++], -10000, 10000) && between(row[j++], -1.53, 1.53));
    if (mask & settings) {
      check(between(row[j++], 0, 1) && integer(row[j++], 0, 2));
      check(between(row[j++], 1e-6, 1e5) && between(row[j++], 80, 120));
    }
    check(j === row.length);
  }
}

export function replay(specs, entry, tape, training = {}, retreated = false, rules = 2) {
  const g = simulate(specs, entry, tape, training, rules);
  check(typeof retreated === "boolean" && retreated === !g.end);
  if (retreated) {
    releaseTrigger(g.p);
    g.end = "撤退";
  }
  return g;
}

// Reconstruct state from input on reload. The next tick starts a fresh row
// (including settings and key releases) in the original continuous recording.
export function restore(specs, entry, tape, training = {}, rules = 2) {
  const g = simulate(specs, entry, tape, training, rules);
  check(!g.end);
  g.tape = tape;
  previous.set(g, { trigger: true });
  releaseTrigger(g.p);
  return g;
}
function simulate(specs, entry, tape, training, rules) {
  check(integer(entry, 0, 2));
  check(Array.isArray(specs) && specs.length <= 10);
  for (const e of specs) {
    check(e && typeof e.type === "string" && Object.hasOwn(cost, e.type));
    check(between(e.x, -40, 40) && between(e.z, -40, 40) && between(e.y ?? 0, 0, 10));
    check(integer(e.level ?? 1, 1, 3) && between(e.yaw ?? 0, -10000, 10000) && between(e.patrol ?? 2, 0, 6));
  }
  check(training && typeof training === "object" && !Array.isArray(training));
  for (const [name, level] of Object.entries(training))
    check(["dash", "med", "shield"].includes(name) && integer(level, 0, 2));
  validate(tape, rules);

  const g = raid(specs, entry, false, rules);
  const p = g.p;
  equip(p, training);
  const keys = {};
  let next = 0;
  for (let i = 0; i < tape.ticks; i++) {
    check(!g.end);
    const row = tape.frames[next];
    if (row && row[0] === i) {
      const mask = row[1];
      for (let k = 0; k < actions.length; k++) keys[actions[k]] = !!(mask & (1 << k));
      if (mask & release) releaseTrigger(p);
      if (mask & manual) p.manualLook = 0.1;
      let j = 2;
      if (mask & look) {
        p.yaw = row[j++];
        p.pitch = row[j++];
      }
      if (mask & settings) {
        p.shake = row[j++];
        p.assist = row[j++];
        p.aspect = row[j++];
        p.fov = row[j++];
      }
      next++;
    }
    tick(g, keys);
  }
  return g;
}
