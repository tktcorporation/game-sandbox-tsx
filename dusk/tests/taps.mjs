import assert from "node:assert/strict";
import { input } from "../input.js";
const listeners = {};
globalThis.addEventListener = (name, cb) => (listeners[name] = cb);
globalThis.document = { addEventListener: () => {}, pointerLockElement: true };
const element = {};
const c = input(
  element,
  () => ({}),
  () => {},
  { bind: { KeyF: "KeyQ" } },
);
const e = { code: "KeyF", button: 0, preventDefault() {} };
listeners.keydown(e);
listeners.keyup(e);
element.onmousedown(e);
listeners.mouseup(e);
assert(c.keys.Fire && c.keys.KeyQ);
c.consumed();
assert(!c.keys.Fire && !c.keys.KeyQ);
element.onmousedown(e);
c.consumed();
assert(c.keys.Fire);
listeners.mouseup(e);
assert(!c.keys.Fire);
console.log("Sub-frame click and remapped tap delivered once, hold preserved");
