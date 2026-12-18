import assert from "node:assert/strict";
import { districts } from "../districts.js";
import { industrial } from "../districts-geometry.js";
import { expedition } from "./expedition.mjs";
import { gallery, gantry, ridgeRoute, stationRoute } from "./lanes.mjs";
import { paths } from "./map.mjs";
for(const [i,{specs}] of districts.entries()) {
 const plant=industrial(specs);
 const approach=plant?stationRoute:ridgeRoute;
 const key=specs.reduce((v,e)=>v+Math.sign(e.x),0)<0?"W":"E";
 const climb=plant?gantry:gallery;
 for(const [name,route] of [["high",climb],["low",paths[0]]]) {
   {
    const {g}=expedition(specs,0.25,approach(key).slice(0,-1),9,route);
    console.log(i,name,g.end,g.t.toFixed(1),g.p.taken,g.key,g.p.kills);
    if (name==="low" || i===0 || i===3) assert.equal(g.end,"win");
    assert(g.key);
   }
 }
}
