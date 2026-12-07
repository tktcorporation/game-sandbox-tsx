import "./style.css";
import { UI } from "../ringfall/view/palette";
import { BOXES, CORE, ENTRIES, WORLD } from "./sim/map";
import { eyeOf, newPlayer, stepPlayer, TICK, type Input, type Player } from "./sim/player";
import { World } from "./view/world";

/*
 * KEEP (a working title): the one area, walked in first person (docs/keep/design.md). This first
 * stage is the greybox: no robots yet, only the fort and its core, and the top-down map (M).
 */

for (const [k, v] of Object.entries(UI)) document.documentElement.style.setProperty(`--${k}`, v);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const world = new World($("stage"));
const fit = () => world.resize(window.innerWidth, window.innerHeight);
window.addEventListener("resize", fit);
fit();

let entry = 0;
let player: Player = spawn(entry);
const input: Input = { mx: 0, mz: 0, yaw: player.yaw, pitch: 0, jump: false, sprint: false, crouch: false };
let prevJump = false;

function spawn(i: number): Player {
  const e = ENTRIES[i];
  return newPlayer(e.x, e.z, e.yaw);
}

// --- Keys and mouse ---------------------------------------------------------------------------

const held = new Set<string>();
const canvas = world.renderer.domElement;
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyM") toggleMap();
  else if (e.code === "Tab") {
    e.preventDefault();
    entry = (entry + 1) % ENTRIES.length;
    player = spawn(entry);
    input.yaw = player.yaw;
    input.pitch = 0;
  }
  held.add(e.code);
});
window.addEventListener("keyup", (e) => held.delete(e.code));
window.addEventListener("blur", () => held.clear());
$("start").addEventListener("click", () => canvas.requestPointerLock());
canvas.addEventListener("click", () => canvas.requestPointerLock());
document.addEventListener("pointerlockchange", () => {
  $("start").hidden = document.pointerLockElement === canvas;
});
document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas) return;
  input.yaw += e.movementX * 0.0022;
  input.pitch = Math.max(-1.5, Math.min(1.5, input.pitch - e.movementY * 0.0022));
});

function readKeys() {
  input.mz = (held.has("KeyW") ? 1 : 0) - (held.has("KeyS") ? 1 : 0);
  input.mx = (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0);
  input.jump = held.has("Space");
  input.sprint = held.has("ShiftLeft") || held.has("ShiftRight");
  input.crouch = held.has("KeyC") || held.has("ControlLeft");
}

// --- The top-down map ------------------------------------------------------------------------

const mapEl = $<HTMLCanvasElement>("map");
function toggleMap() {
  mapEl.hidden = !mapEl.hidden;
  if (!mapEl.hidden) drawMap();
}
/** The fort from above: each box shaded by its height, the core, the ways in and the player. */
function drawMap() {
  const scale = Math.min(window.innerWidth / (WORLD.x1 - WORLD.x0), window.innerHeight / (WORLD.z1 - WORLD.z0)) * 0.92;
  mapEl.width = (WORLD.x1 - WORLD.x0) * scale;
  mapEl.height = (WORLD.z1 - WORLD.z0) * scale;
  const c = mapEl.getContext("2d")!;
  const px = (x: number) => (x - WORLD.x0) * scale;
  const pz = (z: number) => (z - WORLD.z0) * scale;
  c.fillStyle = UI.board;
  c.fillRect(0, 0, mapEl.width, mapEl.height);
  for (const b of [...BOXES].sort((p, q) => p.h - q.h)) {
    // rock is the edge of the world; built things grow lighter with height up to two storeys
    const t = Math.min(1, b.h / 10);
    c.fillStyle = b.kind === "core" ? UI.ring : b.kind === "rock" ? UI.parchDim : `rgb(${80 + 140 * t} ${84 + 140 * t} ${96 + 130 * t})`;
    c.fillRect(px(b.x0), pz(b.z0), Math.max(1, (b.x1 - b.x0) * scale), Math.max(1, (b.z1 - b.z0) * scale));
  }
  c.fillStyle = UI.hot;
  for (const e of ENTRIES) {
    c.beginPath();
    c.arc(px(e.x), pz(e.z), 6, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = UI.ownBright;
  c.beginPath();
  c.arc(px(player.x), pz(player.z), 5, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = UI.ownBright;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(px(player.x), pz(player.z));
  c.lineTo(px(player.x + Math.sin(player.yaw) * 8), pz(player.z - Math.cos(player.yaw) * 8));
  c.stroke();
  c.strokeStyle = UI.ring;
  c.beginPath();
  c.arc(px(CORE.x), pz(CORE.z), 8, 0, Math.PI * 2);
  c.stroke();
}

// --- The loop --------------------------------------------------------------------------------

let acc = 0;
let last = performance.now();
let manual = false;

function tick() {
  stepPlayer(player, input, prevJump);
  prevJump = input.jump;
}

function draw(dt: number) {
  world.look(player.x, eyeOf(player), player.z, player.yaw, player.pitch);
  world.draw(dt);
  if (!mapEl.hidden) drawMap();
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (manual || document.hidden) return;
  readKeys();
  acc += dt;
  while (acc >= TICK) {
    tick();
    acc -= TICK;
  }
  draw(dt);
}
requestAnimationFrame(frame);

// --- For scripts: stand somewhere, step without the clock, draw ---------------------------------

declare global {
  interface Window {
    keep: {
      stand(x: number, y: number, z: number, yaw: number, pitch: number): void;
      entry(i: number): void;
      walk(input: Partial<Input>, ms: number): { x: number; y: number; z: number };
      draw(): void;
      map(on: boolean): void;
      player(): Player;
    };
  }
}
window.keep = {
  stand(x, y, z, yaw, pitch) {
    manual = true;
    player = newPlayer(x, z, yaw);
    player.y = y;
    player.pitch = pitch;
    input.yaw = yaw;
    input.pitch = pitch;
  },
  entry(i) {
    manual = true;
    entry = i;
    player = spawn(i);
    input.yaw = player.yaw;
    input.pitch = 0;
  },
  walk(inp, ms) {
    manual = true;
    Object.assign(input, { mx: 0, mz: 0, jump: false, sprint: false, crouch: false }, inp);
    for (let t = 0; t < ms; t += TICK * 1000) tick();
    return { x: player.x, y: player.y, z: player.z };
  },
  draw() {
    draw(TICK);
  },
  map(on) {
    mapEl.hidden = !on;
    if (on) drawMap();
  },
  player: () => player,
};
