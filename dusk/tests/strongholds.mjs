import assert from "node:assert/strict";
import { districts } from "../districts.js";
import { industrial } from "../districts-geometry.js";
import { expedition } from "./expedition.mjs";
import { ridgeRoute,stationRoute } from "./lanes.mjs";
for (const [i,{specs}] of districts.entries()) {
 const site = industrial(specs);
 for(const side of ["E","W"]) {
  {
    const {g}=expedition(specs,0.25,site ? stationRoute(side) : ridgeRoute(side));
    console.log(i,site?"works":"castle",side,g.end,g.t.toFixed(1),g.p.taken,g.p.kills,!!g.key);
   if(i<11) assert.equal(g.end,"win");
  }
 }
}
