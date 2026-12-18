import assert from "node:assert/strict";
import {boxes} from "../map.js";
import {castle,works} from "../districts-geometry.js";

// Every ground obstacle in deployment territory must be a subset of
// an existing exclusion, including the radius at the south cut-off.
for(const site of [castle,works]) {
  for(const b of site) {
    if(b.b >= 3.1 || b.z - b.d/2 >= 21.81) continue;
    const contained=boxes.some(a=>Math.abs(b.x-a.x)+(b.w-a.w)/2<=1e-7 && Math.abs(b.z-a.z)+(b.d-a.d)/2<=1e-7);
    assert(contained,JSON.stringify(b));
  }
}

import { districts } from "../districts.js";
import { raid } from "../raid.js";
for (const {specs} of districts) {
  const g = raid(specs,0,false,9);
  for (const e of g.enemies) for(const b of g.boxes) {
    if((b.b??0)>=e.y+e.h || (b.b??0)+b.h<=e.y) continue;
    const d = Math.hypot(Math.max(0,Math.abs(b.x-e.x)-b.w/2),Math.max(0,Math.abs(b.z-e.z)-b.d/2));
    assert(d>=e.r, JSON.stringify([e.type,e.home,b]));
  }
}
