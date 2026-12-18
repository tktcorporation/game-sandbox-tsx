import { replay, restore } from "../replay.js";
import { paths } from "./map.mjs";
import assert from "node:assert/strict";
import { districts } from "../districts.js";
import { raid, locked } from "../raid.js";
import { tick } from "../sim.js";
import { expedition } from "./expedition.mjs";
import { approach } from "./lanes.mjs";

for (const [index, { specs }] of districts.entries()) {
  const g = raid(specs,0,false,7);
  const carriers = g.enemies.filter(e => e.carrier);
  assert.equal(carriers.length,1);
  for(let i=0;i<240;i++) tick(g,{});
  assert.equal(g.p.taken,0);
  assert(locked(g));
  const side = carriers[0].x < 0 ? "W" : "E";
  const {g:r,spent} = expedition(specs,Number(process.env.LAG ?? 0.25),approach(side),7,paths[0]);
  const {g:b} = expedition(specs,Number(process.env.LAG ?? 0.25),approach(side === "W" ? "E" : "W"),7,[[3,13],[-23,13],...paths[1].slice(4)]);
  console.log("bypass",index,b.end,b.t.toFixed(1),!!b.key,b.a,b.b,b.p.taken);
  console.log(index,side,r.end,r.t.toFixed(1),!!r.key,r.p.kills,spent.hold);
  assert(!r.a && !r.b);
  if(r.end === "win") {
    assert(r.key);
    assert.equal(r.events.filter(e=>e[1]==="鍵を奪取").length,1);
  }
}

for (const [index,side] of [[0,"E"], [11,"W"]]) {
  const specs = districts[index].specs;
  const {g} = expedition(specs,0.25,approach(side),7,paths[0]);
  assert.equal(g.end, "win");
  assert(g.key && g.events.some(([,s]) => s === "Hound 出動"));
  const verified = replay(specs,0,g.tape,{},false,7);
  assert.deepEqual(verified.events,g.events);
  const partial = {...g.tape,ticks:2400,frames:g.tape.frames.filter(([t])=>t<2400)};
  const saved = restore(specs,0,partial,{},7);
  assert(saved.key && !locked(saved));
}
const single = expedition(districts[0].specs,0.25,approach("W"),7,[[3,13],[-23,13],...paths[1].slice(4)]).g;
assert(single.a && !single.b && !single.key && single.end === "win");
assert(!single.events.some(([,s]) => s === "Hound 出動"));
