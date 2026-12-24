// The practice bouts, drawn, heard and handled as in a raid: /dusk/?duel is one robot in the plaza,
// /dusk/?waves a short run of fights whose robots cover for each other, /dusk/?run the same with a
// choice of gate after each fight.
// Nothing here saves, pays or reaches the server.
import * as T from "three";
import { load } from "./base.js";
import { bout, gauntlet, waves } from "./bout.js";
import { releaseTrigger } from "./combat.js";
import { hud } from "./hud.js";
import { input } from "./input.js";
import { tick, tuning } from "./sim.js";
import { sound } from "./sound.js";
import { boutCard } from "./ui/bout-card.js";
import { wavesCard } from "./ui/waves-card.js";
import { runCard } from "./ui/run-card.js";
import { mods } from "./mods.js";
import { expedition } from "./run.js";
import { forms } from "./forms.js";
import { cellsOf, fights, journey, rungs } from "./journey.js";
import { after, choices, fresh, load as loadKept, save as saveKept, start } from "./kept.js";
import { journeyCard } from "./ui/journey-card.js";
import { view } from "./view.js";
import "./shell.css";
import "./bout.css";

const ui = document.querySelector("#ui"),
  overlay = document.querySelector("#hud");
const settings = load().settings,
  audio = sound(settings);
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
document.body.prepend(renderer.domElement);
const world = view(renderer, settings);
const query = new URLSearchParams(location.search),
  gated = query.has("run"),
  run = gated || query.has("waves");
const names = Object.fromEntries(Object.entries({ ...mods, ...forms }).map(([k, m]) => [k, m.name]));
let plain = [query.get("duel"), query.get("waves"), query.get("run")].includes("old");
// What the last run left. An address may fix the two switches (?run=cells, ?run=keep, ?run=plain); without
// one they stay as they were last set.
const fixed = { cells: { cells: true, keep: false }, keep: { cells: false, keep: true }, plain: { cells: false, keep: false } }[query.get("run")];
const stored = gated ? loadKept(localStorage) : fresh;
let kept = { ...stored, ...fixed };
const keepIt = () => saveKept(localStorage, fixed ? { ...kept, cells: stored.cells, keep: stored.keep } : kept);
let game,
  meter,
  running = false,
  hold = 0,
  round = 0,
  acc = 0,
  prev = performance.now();
const controls = input(renderer.domElement, () => running && game.p, pause, settings);

function resize() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement;
  if (w && h)
    renderer.setDrawingBufferSize(
      w,
      h,
      Math.min(devicePixelRatio, Math.sqrt(2400000 / (w * h)), [0.56, 0.8, 1.3][settings.quality]),
    );
}
new ResizeObserver(resize).observe(renderer.domElement);

const seed = () => Math.floor(Math.random() * 1e6);
function stand() {
  // Step the robot's place from bout to bout, so the opening is not the same every time.
  game = window.game = gated ? (plain ? expedition(seed()) : journey(seed(), start(kept))) : run ? gauntlet(plain) : bout(plain, [1, -2, 5][round % 3]);
  game.keys = controls.keys;
  game.p.shake = settings.shake;
  world.raid(game);
  meter = hud(overlay, game, controls, pause, settings);
}
function play() {
  audio.start();
  running = true;
  acc = 0;
  prev = performance.now();
  ui.hidden = true;
  overlay.hidden = false;
  controls.clear();
  controls.lock();
}
function fight() {
  stand();
  round++;
  play();
}
// The run's own card: its switches and its picks change the next run, which then stands ready behind it.
function runEnd(result, before = kept.rung) {
  const again = () => (keepIt(), stand(), runEnd(result, before));
  const { rung } = start(kept);
  journeyCard(ui, { fights: fights.map((f, i) => ({ ...f, cells: kept.cells ? cellsOf(i, rung) : [], had: cellsOf(i, before) })), names, kept, rungs: rungs.length, before, ...result }, {
    again: fight,
    pick: (k) => ((kept = { ...kept, carry: k }), again()),
    flip: (k) => ((kept = { ...kept, [k]: !kept[k] }), again()),
    home: () => (location.href = "./"),
  });
}
function card(result) {
  if (gated && !plain) return runEnd(result);
  const show = gated ? runCard : run ? wavesCard : boutCard;
  show(ui, { waves, plain, round, fights: game.fights, first: waves[0], names, ...result }, {
    again: fight,
    swap() {
      if (gated) return (location.href = "./?run");
      plain = !plain;
      round = 0;
      stand();
      card();
    },
    home: () => (location.href = "./"),
  });
}
function stop() {
  running = false;
  releaseTrigger(game.p);
  controls.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  ui.hidden = false;
  overlay.hidden = true;
}
// Leaving the bout ends it: a bout lasts seconds, so there is nothing to resume.
function pause() {
  if (!running) return;
  stop();
  stand();
  card();
}
// The rotation guide covers the controls, so the bout must not run on behind it.
addEventListener("duskportrait", pause);
function emit(kind, data) {
  world.emit(kind, data);
  meter.emit(kind, data);
  audio.play(kind, data, game.p, game.boxes);
  // A held breath on the two moments that change the fight.
  if (kind === "sever") hold = 0.07;
  if (kind === "kill" || kind === "erupt") hold = 0.1;
  if (kind === "blast" || kind === "freeze") hold = Math.max(hold, 0.05);
}
stand();
card();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.25, Math.max(0, (now - prev) / 1000));
  prev = now;
  audio.update(game.p, now / 1000, running ? "raid" : "home");
  if (!running) return world.render(game.t, 0, game);
  Object.assign(game.p, { assist: settings.assist, aspect: innerWidth / innerHeight, fov: settings.fov });
  hold = Math.max(0, hold - dt);
  acc = hold ? 0 : acc + dt;
  while (acc >= tuning.step && !game.end) {
    tick(game, controls.keys, emit);
    controls.consumed();
    acc = hold ? 0 : acc - tuning.step;
  }
  world.render(game.t, dt, game);
  meter.update(world.cam);
  if (!game.end) return;
  const e = game.enemies[0],
    win = game.end === "win";
  audio.play(win ? "win" : "loss");
  stop();
  if (run && !win) game.tally();
  if (gated && !plain) {
    const { rung } = kept;
    const picks = kept.keep ? choices(game) : [];
    kept = after(kept, game);
    keepIt();
    return runEnd({ win, log: game.log, wave: game.wave, picks }, rung);
  }
  card(run ? { win, log: game.log, wave: game.wave } : { win, lost: e.lost, time: game.t - (game.after || 0), taken: game.p.taken });
});
