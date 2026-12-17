import { releaseTrigger } from "./combat.js";
import * as T from "three";
import { tick, init } from "./sim.js";
import { unit, think } from "./ai.js";
import { range } from "./range.js";
import { input } from "./input.js";
const renderer = new T.WebGLRenderer({ antialias: true });
document.body.prepend(renderer.domElement);
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(70, 1, 0.04, 300);
scene.background = new T.Color(0x7996bb);
scene.add(new T.HemisphereLight(0xffffff, 0x778899, 2));
const sun = new T.DirectionalLight(0xffffff, 2);
sun.position.set(2, 4, 1);
scene.add(sun);
function cube(x, y, z, w, h, d, color) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color }));
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}
import { load } from "./base.js";
const settings = load().settings;
const ui = document.querySelector("#ui"),
  hud = document.querySelector("#hud");
ui.innerHTML = '<button id="play">射撃テストを開始</button><a href="./" style="color:white">ホーム</a>';
let running = false,
  audio,
  t = 0,
  mark = 0;
const controls = input(renderer.domElement, () => running && game.p, pause, settings);
import { raid, presets, sites } from "./raid.js";
const gray = location.search.includes("gray");
const data = gray ? raid(presets[1]) : range();
if (gray) {
  for (const site of sites) cube(site.x, 1, site.z, 1, 2, 1, 0x11ffff);
} else if (location.search.includes("encounter")) {
  data.enemies = [unit({ x: 0, z: 22, yaw: Math.PI, type: "Sentinel", level: 1, patrol: 0 })];
  data.think = think;
} else data.range = true;
const game = (window.game = init({ ...data, keys: controls.keys }));
let { boxes, enemies, p, keys } = game;
cube(0, -0.1, 0, 80, 0.2, 80, 0x465061);
scene.add(new T.GridHelper(80, 80));
boxes.forEach((b) => cube(b.x, b.h / 2, b.z, b.w, b.h, b.d, 0x8593aa));
const targets = enemies.map((e) => cube(e.x, e.h / 2, e.z, e.r * 2, e.h, e.r * 2, 0xff4522));
function play() {
  audio ??= new AudioContext();
  audio.resume();
  running = true;
  controls.clear();
  controls.lock();
  hud.hidden = false;
  ui.style.display = "none";
}
ui.querySelector("#play").onclick = play;
function pause() {
  if (game) releaseTrigger(game.p);
  hud.hidden = true;
  running = false;
  controls.clear();
  document.exitPointerLock();
  ui.style.display = "";
  ui.innerHTML =
    '<button id="resume">再開</button><button onclick="location.reload()">リセット</button><a href="./" style="color:white">ホーム</a>';
  ui.firstChild.onclick = play;
}
function emit(kind) {
  const osc = audio.createOscillator(),
    g = audio.createGain(),
    now = audio.currentTime;
  osc.frequency.value = { shot: 220, hit: 820, break: 1300, kill: 1600 }[kind] || 420;
  osc.frequency.exponentialRampToValueAtTime(60, now + 0.14);
  g.gain.value = 0.12;
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
  osc.connect(g).connect(audio.destination);
  osc.start();
  osc.stop(now + 0.18);
  if (["hit", "kill", "break"].includes(kind)) mark = 0.16;
}
function step(dt) {
  t += dt;
  mark -= dt;
  Object.assign(game.p, {assist:settings.assist, aspect:cam.aspect, fov:settings.fov});
  tick(game, keys, emit);
  controls.consumed();
  if (game.end && !gray) {
    pause();
    ui.innerHTML = '<button id="retry">再挑戦</button>';
    ui.firstChild.onclick = () => {
      Object.assign(
        game,
        init({
          ...range(),
          enemies: [unit({ x: 0, z: 22, type: "Sentinel", yaw: Math.PI, level: 1, patrol: 0 })],
        }),
      );
      ({ p, enemies } = game);
      play();
    };
  }
}
function render() {
  targets.forEach((m, i) => {
    const e = enemies[i];
    m.visible = e.hp > 0;
    m.position.set(e.x, e.y + e.h / 2, e.z);
    m.material.color.setHex(e.warn > 0 ? 0xffff11 : 0xff4522);
    m.material.emissive.setHex(e.flash > 0 ? 0xffffff : 0);
  });
  cam.position.set(p.x, p.y + p.eye, p.z);
  cam.rotation.set(p.pitch, p.yaw, 0, "YXZ");
  cam.fov =
    (360 / Math.PI) *
    Math.atan(Math.tan(((settings.fov - p.ads * 32 + (p.sprint ? 6 : 0)) * Math.PI) / 360) / cam.aspect);
  cam.updateProjectionMatrix();
  hud.innerHTML =
    '<b id="dot">' +
    (mark > 0 ? "✕" : "+") +
    "</b>" +
    Math.ceil(p.shield) +
    " SP " +
    p.hp +
    " HP ／ " +
    p.ammo +
    (p.reload ? " RELOAD" : "") +
    " " +
    (game.end || Math.round(100 * (game.core || 0)) + "%");
  renderer.render(scene, cam);
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
}
resize();
addEventListener("resize", resize);
let prev = performance.now(),
  acc = 0;
renderer.setAnimationLoop((now) => {
  acc += Math.min(0.2, (now - prev) / 1e3);
  prev = now;
  if (!running) {
    acc = 0;
    return;
  }
  while (acc >= 1 / 120) {
    step(1 / 120);
    acc -= 1 / 120;
  }
  render();
});
