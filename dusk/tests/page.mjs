// The practice page (/dusk/?run, ?run=old, ?waves, ?duel) run whole without a browser: the real scene, overlay,
// cards and loop on a renderer that draws nothing. It says nothing of how the page looks; it catches
// the page that never leaves its loading screen because a frame threw.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  load(url, context, next) {
    if (url.endsWith(".css")) return { format: "module", source: "", shortCircuit: true };
    const loaded = next(url, context);
    if (!url.includes("/dusk/duel.js")) return loaded;
    const source = String(loaded.source);
    const made = source.replace(/new T\.WebGLRenderer\([^)]*\)/, "globalThis.renderer");
    assert.notEqual(made, source, "the page makes its renderer where this test expects it");
    return { ...loaded, source: made };
  },
});

// Anything asked of a 2D context answers: a call gives another of itself, text has a width.
const pen = () =>
  new Proxy(() => {}, {
    get: (held, key) =>
      key in held && key !== "name" && key !== "length"
        ? held[key]
        : key === Symbol.toPrimitive
          ? () => 0
          : key === "measureText"
            ? (text) => ({ width: 8 * String(text).length })
            : key === "getImageData" || key === "createImageData"
              ? (...size) => ({ data: new Uint8ClampedArray(4 * (size.at(-2) || 1) * (size.at(-1) || 1)) })
              : () => pen(),
    set: (held, key, value) => ((held[key] = value), true),
    apply: () => pen(),
  });
function element() {
  const found = new Map();
  const el = {
    style: { setProperty() {} },
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    innerHTML: "",
    hidden: false,
    clientWidth: 1280,
    clientHeight: 720,
    width: 300,
    height: 150,
    getContext: () => (el.pen ??= pen()),
    querySelector: (name) => found.get(name) ?? (found.set(name, element()), found.get(name)),
    querySelectorAll: () => [],
    requestPointerLock: () => Promise.resolve(),
  };
  for (const name of ["append", "prepend", "replaceChildren", "focus", "addEventListener", "removeEventListener", "remove", "setAttribute"]) el[name] = () => {};
  return el;
}
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
let frame;
const canvas = element();
define("renderer", {
  domElement: canvas,
  info: { reset() {}, render: {} },
  capabilities: { getMaxAnisotropy: () => 1 },
  setDrawingBufferSize() {},
  clearDepth() {},
  render(scene, camera) {
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
  },
  setAnimationLoop: (f) => (frame = f),
});
const page = element();
define("window", globalThis);
define("document", {
  body: element(),
  documentElement: element(),
  createElement: element,
  createElementNS: element,
  querySelector: (name) => page.querySelector(name),
  addEventListener() {},
  exitPointerLock() {},
  hidden: false,
});
define("addEventListener", () => {});
define("matchMedia", () => ({ matches: false, addEventListener() {} }));
define("localStorage", { getItem: () => null, setItem() {} });
define("ResizeObserver", class { observe() {} });
define("Path2D", class {});
define("innerWidth", 1280);
define("innerHeight", 720);
define("devicePixelRatio", 1);
define("location", { search: "?" + (process.argv[2] || "run"), href: "" });

await import("../duel.js");
const ui = page.querySelector("#ui"),
  query = process.argv[2] || "run",
  mode = query.split("=")[0];
let now = performance.now();
const roll = (seconds, each = () => {}) => {
  for (let t = 0; t < seconds; t += 1 / 30) {
    each();
    frame((now += 1000 / 30));
  }
};
roll(0.2);
assert(ui.innerHTML.includes("戦う") && !ui.hidden, "the page opens on its card");
ui.querySelector("[data-go]").onclick();
assert(ui.hidden, "and the fight starts from it");
const { shapes, wound } = await import("../parts.js");
const g = game;
roll(1.5);
// Break what can be broken, so that every loss, wreck and mend is drawn, then finish the fight.
for (let fight = 0; fight < 4 && !g.end; fight++) {
  g.p.hp = 100;
  roll(1.2);
  for (const e of g.enemies.filter((e) => e.hp > 0 && e.parts))
    for (const part of Object.keys(e.parts)) if (!e.lost.includes(part)) wound(e, part, 500, true);
  roll(2.6, () => (g.p.hp = 100));
  // The last one falls to the gun, so that a kill and the parts on the gun are drawn.
  for (const e of g.enemies.slice(1)) e.hp = 0;
  const e = g.enemies.find((e) => e.hp > 0);
  if (e) {
    e.hp = Math.min(e.hp, 10);
    const v = shapes(e).at(-1);
    Object.assign(g.p, { x: e.x, y: 0, z: e.z + 3, yaw: 0, pitch: Math.atan2(v.y + v.h / 2 - 1.62, 3) });
    g.keys.Fire = g.keys.Aim = true;
    roll(0.4);
    g.keys.Fire = g.keys.Aim = false;
  }
  for (const e of g.enemies) e.hp = 0;
  if (mode !== "run") roll(3);
  else if (fight < 3) {
    roll(1.4);
    assert.equal(g.gates?.length, 2, "two gates open");
    // Seen ahead, then behind, then walked into.
    g.p.yaw += Math.PI;
    roll(0.3);
    const { place, form } = g.gates[fight % 2];
    // Long enough for what plays inside the gates to go round once.
    if (form) (g.p.yaw -= Math.PI), roll(3.2);
    Object.assign(g.p, { x: g.gates[fight % 2].x, y: 0, z: g.gates[fight % 2].z });
    roll(0.6);
    if (form) assert(!g.gates && g.p.forms.length === fight + 1 && g.p.forms.at(-1) === form, "through a gate with its part");
    else assert(g.place === place && !g.gates && g.p.mods.length === fight + 1, "through a gate to its place");
    // The newest part, shot at whoever is there.
    if (form) {
      g.keys.Fire = g.keys.Aim = true;
      roll(2.5, () => {
        const e = g.enemies.find((e) => e.hp > 0);
        g.p.hp = 100;
        if (e) Object.assign(g.p, { yaw: Math.atan2(g.p.x - e.x, g.p.z - e.z), pitch: Math.atan2(e.y + e.h / 2 - 1.62, Math.hypot(g.p.x - e.x, g.p.z - e.z)) });
      });
      g.keys.Fire = g.keys.Aim = false;
    }
  }
}
roll(2);
assert.equal(g.end, "win");
assert(!ui.hidden && ui.innerHTML.includes("もう一度"), "the card comes back with what happened");
if (query === "run") assert(ui.innerHTML.includes("data-pick") && ui.innerHTML.includes("jc-carry") && ui.innerHTML.includes("new"), "with a part to take on and a pair more");
// A lost one comes back to its card as well.
ui.querySelector("[data-go]").onclick();
roll(1);
game.p.hp = 0;
roll(0.5);
assert(!ui.hidden && game.end !== "win");
console.log("page: " + query + " runs from its card to its card");
process.exit(0);
