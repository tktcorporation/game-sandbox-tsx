import assert from "node:assert/strict";
import { districts } from "../districts.js";
import { raid } from "../raid.js";
import { tick } from "../sim.js";
import { expedition } from "./expedition.mjs";
import { stationRoute } from "./lanes.mjs";
for (const id of [0,1,11]) {
  const specs=districts[id].specs;
  const initial=raid(specs,0,false,8);
  for(let n=0;n<360;n++) tick(initial,{});
  assert.equal(initial.p.taken,0);
  console.log(id, initial.p.x,initial.p.taken,initial.enemies.filter(e=>e.visible).map(e=>e.type));
  for(const side of ["C","W","E"]) {
    {
      const {g,spent}=expedition(specs,0.25,stationRoute(side),8);
      console.log(id,side,g.end,g.t.toFixed(1),g.p.taken,g.key,g.p.kills,spent.move);
      if(side !== "C" || id === 0) assert.equal(g.end,"win");
      if(side === "W" && id===0) assert(!g.key && g.a);
    }
  }
}
