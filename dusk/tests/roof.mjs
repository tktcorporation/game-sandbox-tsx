import assert from "node:assert/strict";
import { stationBoxes } from "../front.js";
import { move } from "../move.js";
import { lineClear } from "../combat.js";

for (const hz of [30,60,120]) {
  for(const jump of [true,false]) {
    const p={x:16,z:96,yaw:0};
    let first = false, second = false, rail = false;
    for(let i=0;i<10*hz && p.z>40;i++) {
      const space = jump && (p.z<76.3 && p.z>75.5 || p.z<56 && p.z>55);
      const right = jump && p.x>13 && p.z<71 && p.z>61;
      move(p,{KeyW:true,ShiftLeft:true,Space:space,KeyA:right},1/hz,stationBoxes);
      if(p.z<81 && p.z>79 && p.y>4.1) rail=true;
      if(p.z<66 && p.z>62 && p.y>3.7) first=true;
      if(p.z<48 && p.z>44 && p.y>3.8) second=true;
    }
    console.log(hz,jump,p.x,p.z,rail,first,second);
    assert(rail && first===jump && second===jump && p.z<40);
  }
}
const ray=(x,y,z,Y,Z)=>lineClear({x,y,z},{x,y:Y,z:Z},stationBoxes);
assert(ray(2,1.6,86,1.6,74));
assert(!ray(2,1.6,86,6,74));
assert(!ray(6,1.6,86,1.6,74));
