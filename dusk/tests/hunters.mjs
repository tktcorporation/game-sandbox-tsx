import assert from "node:assert/strict";
import { unit, fieldUnit, think } from "../ai.js";
import { raid } from "../raid.js";
const dt = 1 / 120;
function trial(type, legacy = false, z = 15, x = 0, boxes = []) {
  const e = (legacy ? unit : fieldUnit)({ type, x:0, z:0, patrol:0 });
  const p = { x, z, y:0, hp:1000, eye:1.64, shield:75 };
  const g = { p, boxes, enemies:[e], t:0 };
  const events = [];
  let moving = 0;
  function run(seconds, input) {
    for (let i=0;i<Math.round(seconds/dt);i++) {
      g.t += dt;
      input?.(p);
      const before = e.walk;
      think(g,dt,(kind,data)=>events.push({kind,at:g.t,type:data.enemy?.type}));
      if (e.walk > before) moving++;
    }
    return { time:events.find(a=>a.kind==="attack")?.at, moving: moving*dt, travel:e.walk };
  }
  return {e,p,g,events,run};
}
for (const type of ["Sentinel","Bastion","Wisp","Hound","Anchor"]) {
  const before = trial(type,true).run(5);
  const now = trial(type);
  const after = now.run(5);
  console.log(type, "moving s, first attack s", ...[before,after].map(r=>[r.moving.toFixed(2),r.time?.toFixed(2)]));
  assert(after.time>=0.45);
  if (type==="Anchor" || type==="Sentinel") assert(after.time<before.time);
  if (type==="Anchor") assert.equal(after.travel,0);
  else if (type==="Hound") assert(after.time<before.time);
  else assert(after.moving>before.moving);
  if (type==="Bastion") assert(now.e.z>3);
  if (type==="Wisp") assert(Math.abs(now.e.x)>5);
}
const flank = trial("Wisp",false,-7,10);
flank.run(dt);
assert(flank.e.visible);
const blind = trial("Wisp",false,-10);
blind.run(dt);
assert(!blind.e.visible);
const wall = [{x:0,z:5,w:8,d:1,h:5}];
const blocked = trial("Anchor",false,15,0,wall);
assert(!blocked.run(3).time);
const anchor = trial("Anchor");
anchor.run(0.2);
anchor.p.x=3;
anchor.run(0.3);
assert.equal(anchor.p.shield,75);
const chase = trial("Hound",false,10);
chase.run(3,p=>{p.z+=7.65*dt; p.sprint=true});
assert(chase.e.z>23);
const corner = trial("Hound",false,12,0,wall);
corner.p.sprint=true;
corner.run(0.1);
corner.p.sprint=false;
corner.p.z=32;
corner.run(0.5);
assert(!corner.e.visible);
assert.equal(corner.e.last.z,12);
assert(Math.abs(corner.e.x)>2);
const alert = trial("Wisp");
const dog=fieldUnit({type:"Hound",x:4,z:0,yaw:0,patrol:0});
alert.g.enemies.push(dog);
alert.run(1);
assert(!dog.last && alert.e.walk>3);
alert.run(0.5);
assert(dog.last && alert.e.shared===1);
const specs=[{type:"Anchor",x:0,z:0}];
assert.equal(raid(specs,0,false,4).enemies[0].windup,1.04);
assert.equal(raid(specs,0,false,5).enemies[0].windup,0.46);
assert.equal(raid(specs,0,false,3,true).enemies[0].windup,0.46);
// A blocked initial sidestep must reverse even before the switch timer fires.
const edge = trial("Sentinel",false,8,0,[{x:1.2,z:0,w:1,d:6,h:3}]);
edge.run(0.95);
assert(edge.e.x < -0.6);
const cut = trial("Wisp");
const ally = fieldUnit({type:"Hound",x:4,z:0,yaw:0,patrol:0});
cut.g.enemies.push(ally);
cut.run(0.8);
cut.e.hp=0;
cut.run(0.8);
assert(!ally.last && !cut.e.callAt);
const crowd=trial("Sentinel");
crowd.g.enemies.push(fieldUnit({type:"Anchor",x:2,z:0}));
crowd.run(4);
const alarms=crowd.events.filter(e=>e.kind==="warn");
assert(alarms.length>=3);
for(let i=1;i<alarms.length;i++) assert(alarms[i].at-alarms[i-1].at >= 0.42);
