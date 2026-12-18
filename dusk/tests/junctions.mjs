import { raid, objectives } from "../raid.js";
import { fieldUnit } from "../ai.js";
import { lineClear } from "../combat.js";
import { tick } from "../sim.js";
import assert from "node:assert/strict";
import { junctions, sentryLine } from "../junctions.js";
import { forkBoxes, streetStart } from "../front.js";
import { move } from "../move.js";
import { lane } from "./lanes.mjs";
for (const p of [...junctions,streetStart,...sentryLine([]),...sentryLine([{x:-10,type:"Wisp"}]),...sentryLine([{x:10,type:"Hound"}])]) {
  const r = p.type ? 0.81 : 4;
  assert(!forkBoxes.some(b=>Math.hypot(Math.max(0,Math.abs(p.x-b.x)-b.w/2),
    Math.max(0,Math.abs(p.z-b.z)-b.d/2))<r),JSON.stringify(p));
}
for(const code of ["EE","EW","WE","WW"]) {
  const p={...streetStart};
  let peak=0,frames=0;
  for(const [x,z] of lane(code)) {
    while(Math.hypot(p.x-x,p.z-z)>0.5) {
      assert(frames++<9600,JSON.stringify([code,x,z,p.x,p.z]));
      p.yaw=Math.atan2(p.x-x,p.z-z);
      move(p,{KeyW:true,ShiftLeft:true},1/120,forkBoxes);
      peak=Math.max(peak,p.y);
    }
  }
  console.log(code,frames/120,peak);
}

// Test an actual low lane alongside each high firing position. The extra
// sightline cuts both ways. No target depends on seeing through a facade.
for (const [x,z,h,low,tx,tz] of [
  [18,170,2.5,12,17,149], [13,101,2.5,8,25,89],
  [2,133,3,-3,8,124], [-8,70,2,-12,0,56],
]) {
  const target={x:tx,z:tz,y:1.5};
  assert(lineClear({x,z,y:1.6+h},target,forkBoxes));
  assert(!lineClear({x:low,z,y:1.6},target,forkBoxes));
}
const west = [{type:"Sentinel",x:-22,z:12}];
const east = [{...west[0],x:22}];
const guns = specs=>sentryLine(specs).find(e=>e.type==="Anchor");
assert.equal(guns(west).x,-26);
assert.equal(guns(east).x,26);
assert.equal(sentryLine(west).length,sentryLine(east).length);
for (const specs of [east,west]) {
  const g=raid(specs,0,false,6);
  for(let i=0;i<240;i++) tick(g,{});
  assert.equal(g.p.taken,0);
  assert(!g.enemies.some(e=>e.visible));
}
const visit = (g,id,dt) => {
  g.p.x=junctions[id].x;
  g.p.z=junctions[id].z;
  g.t+=dt;
  objectives(g,dt,()=>{});
};
for(const [choice,other] of [[1,5],[5,1]]) {
  const g=raid([],0,false,6);
  g.enemies=[];
  visit(g,4,12);
  assert.equal(g.front,0);
  visit(g,0,7);
  visit(g,other,3);
  assert.equal(g.link.site,junctions[other]);
  visit(g,choice,1);
  assert.equal(g.link.site,junctions[choice]);
  assert.equal(g.progress[3+choice],1/9);
  visit(g,choice,8);
  assert.equal(g.front,2);
  const kits=choice===5 ? 2 : 1;
  assert.equal(g.p.med,kits);
  visit(g,other,9);
  assert.equal(g.p.med,kits);
  assert.equal(g.front,2);
  const reserve = fieldUnit({type:"Hound",reserve:true,post:2,x:9,z:137});
  g.enemies.push(reserve);
  visit(g,2,7);
  assert.equal(!!reserve.dispatchUntil,choice===5);
  assert.equal(g.front,choice===1 ? 3 : 2);
  assert(g.events.some(([,s])=>s===junctions[choice].name+" 制圧"));
}
console.log("Fork geometry, crossfire, garrison bias, switching, supply and dispatch verified");
