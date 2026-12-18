import { strict as assert } from "node:assert";
import { districts } from "../districts.js";
import { replay, restore } from "../replay.js";
import { expedition } from "./expedition.mjs";
import { lane } from "./lanes.mjs";
import { path } from "../approach.js";

for (const [rules, route, silentStage] of [[5,path,undefined],[6,lane("EW"),2],[6,lane("WE"),undefined]]) {
  const specs = districts[0].specs;
  const {g}=expedition(specs,0.25,route,rules);
  assert.equal(g.end,"win");
  const verified=replay(specs,0,g.tape,{},false,rules);
  assert.deepEqual(verified.events,g.events);
  assert.deepEqual(verified.path,g.path);
  const at = g.events.filter(([,label])=>label.endsWith(" 制圧"))[1][0]+2;
  const ticks=at*120;
  const partial = {...g.tape,ticks,frames:g.tape.frames.filter(([t])=>t<ticks)};
  const resumed=restore(specs,0,partial,{},rules);
  assert.deepEqual(resumed.path,g.path.slice(0,resumed.path.length));
  assert.equal(resumed.front,2);
  assert.equal(resumed.silentStage,silentStage);
  console.log("Verified rules",rules,g.events.filter(([,s])=>s.endsWith(" 制圧")).map(([,s])=>s).join(" → "));
}
