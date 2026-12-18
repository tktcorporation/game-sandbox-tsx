import assert from "node:assert/strict";
import { move } from "../move.js";
import { castleBoxes, industrialBoxes } from "../front.js";
for (const terrain of [castleBoxes,industrialBoxes]) for(const [i,pad] of terrain.springs.entries()) {
  for(const hz of [30,60,120]) for (const jump of [true,false]) {
    const p={...pad,yaw:terrain===industrialBoxes?-Math.PI/2:i?Math.PI/2:0};
    let high=0;
    for(let t=0;t<2*hz;t++) {
      move(p,{Space:jump&&t===0,KeyW:t<1.22*hz},1/hz,terrain);
      high=Math.max(high,p.y);
    }
    console.log(pad,hz,jump,high,p.x,p.z,p.y);
    assert.equal(p.y,jump?4:0);
  }
}
// A running takeoff must have room for the same landing as a standing one.
for (const terrain of [castleBoxes,industrialBoxes]) for (const [i,pad] of terrain.springs.entries()) {
  for(const hz of [30,60,120]){
    const yaw=terrain===industrialBoxes?-Math.PI/2:i?Math.PI/2:0;
    const p={x:pad.x+3*Math.sin(yaw),z:pad.z+3*Math.cos(yaw),yaw};
    let fired=false, landed=false;
    for(let t=0;t<3*hz;t++){
      const takeoff=!fired && Math.hypot(p.x-pad.x,p.z-pad.z)<0.16;
      move(p,{KeyW:true,ShiftLeft:true,Space:takeoff},1/hz,terrain);
      if(takeoff) fired=true;
      if(fired && p.ground) {landed=p.y===4;break;}
    }
    assert(landed,JSON.stringify([pad,hz,p.x,p.z,p.y]));
  }
}
