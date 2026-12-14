import { raid, sites } from "../raid.js";
import { tick } from "../sim.js";
import assert from "node:assert/strict";
function trial(action) {
  const g = raid([]);
  Object.assign(g.p, sites[2]);
  if (action === "relay") g.b = true;
  if (action === "injured") {
    g.p.hp = 11;
    g.p.shield = 0;
    g.p.hurt = 4;
  }
  let pulse,
    charge = 0;
  while (!g.end) {
    const jump = action === "jump" && g.pulseAt > g.t && g.pulseAt - g.t < 0.3;
    if (action === "leave" && g.pulseAt > g.t) g.p.z = -25;
    if (pulse) g.p.z = -30;
    tick(g, { Space: jump }, (kind, data) => {
      if (kind === "chargePulse") charge++;
      if (kind === "pulse") pulse = data;
    });
  }
  assert.equal(charge, action === "relay" ? 0 : 1);
  assert.equal(g.end, action === "injured" ? "コア波動" : "win");
  return { g, pulse };
}
const still = trial("still"),
  jump = trial("jump"),
  relay = trial("relay"),
  leave = trial("leave");
assert.equal(still.pulse.damage, 30);
assert.equal(jump.pulse.damage, 0);
assert(jump.g.t < 6.2 && jump.pulse.bonus);
assert(!relay.pulse && relay.g.t < 5.02);
assert(!leave.pulse.damage && !leave.pulse.bonus);
trial("injured");
const g = raid([{ x: 0, z: 22, type: "Sentinel", patrol: 0 }]);
g.p.shield = 40;
g.p.hurt = 2;
for (let i = 0; i < 100; i++) tick(g, { KeyD: i >= 62, KeyQ: i === 62 });
assert.equal(g.p.evades, 1);
assert.equal(g.p.shield, 50);
assert(g.p.cool > 2 && g.p.cool < 3);
console.log("Core pulse countdown, jump bonus, exit, relay, lethal and dash tested", jump.g.t);
