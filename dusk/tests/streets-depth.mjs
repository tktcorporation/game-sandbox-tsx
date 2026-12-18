import assert from "node:assert/strict";
import { expedition } from "./expedition.mjs";
import { districts } from "../districts.js";
import { raid, locked, objectives } from "../raid.js";
import { path, posts, sentries } from "../approach.js";
import { battleBoxes, streetStart, patrols } from "../front.js";
import { move, motion } from "../move.js";
import { tick } from "../sim.js";
import { replay, capture, checkpoint } from "../replay.js";
import { challenge } from "../challenge.js";

const flank = [
  [-4,206],[-1,197],[-1,180],[-20,180],[-22,191],
  [-20,181],[-8,178],[5,178],[8,184],[18,184],[18,168],[22,158],
  [23,150],[-3,150],[-3,126],[-21,124],
  [-19,111],[-7,109],[10,109],[10,115],[13,115],[13,96],[22,96],[22,90],
  [20,84],[-26,84],[-26,68],[-18,67],[-18,56],[-18,45],[0,45],[0,35]
];
function clear(p,r) {
  assert(!battleBoxes.some(b=>Math.hypot(Math.max(0,Math.abs(p.x-b.x)-b.w/2),
    Math.max(0,Math.abs(p.z-b.z)-b.d/2))<r),JSON.stringify(p));
}
for(const p of [...posts,streetStart]) clear(p,4);
for(const p of sentries.concat(patrols([]))) clear(p,0.81);
for (const route of [path,flank]) {
  const p = {...streetStart};
  let t = 0, peak = 0;
  for (const [x,z] of route) {
    while (Math.hypot(p.x-x,p.z-z) > 0.5) {
      assert(t<80);
      p.yaw = Math.atan2(p.x-x,p.z-z);
      move(p,{KeyW:true,ShiftLeft:true},1/120,battleBoxes);
      peak=Math.max(peak,p.y);
      t+=1/120;
    }
  }
  assert(peak>2);
  console.log("Approach sprint", t.toFixed(2), "peak", peak);
}
const g = raid([],0,false,4);
g.p.z=-30;
objectives(g,1,()=>{});
assert(!g.core && !g.reached && locked(g));
g.front=5;
g.p.kills=g.p.streetKills=12;
g.a=true;
assert(locked(g));
const sweep = challenge([{type:"Sentinel"}, {type:"Wisp"}, {type:"Hound"}],4);
assert(!sweep.met({...g,b:true}));
g.p.kills+=3;
assert(sweep.met({...g,b:true}));
assert(!locked(g));
const idle=raid([],0,false,4);
while(!idle.end){
  capture(idle,{});
  tick(idle,{});
  checkpoint(idle);
}
assert.equal(idle.end,"時間切れ");
assert(Math.abs(idle.t-240)<1/120);
assert.equal(replay([],0,idle.tape,{},false,4).end,"時間切れ");
assert.equal(raid([]).p.z,35);
assert.equal(motion.run,7.65);
for (const i of [0,6,11]) {
  const {g,spent}=expedition(districts[i].specs,0.45,flank,5);
  console.log("Flank",i,g.end,g.t.toFixed(1),g.front,spent,g.p.taken);
}
