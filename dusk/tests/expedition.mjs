import { industrial } from "../districts-geometry.js";
import { locations, stageOf } from "../junctions.js";
import { stationRoute, ridgeRoute } from "./lanes.mjs";
import { paths } from "./map.mjs";
import { districts } from "../districts.js";
import { raid } from "../raid.js";
import { lineClear } from "../combat.js";
import { capture, checkpoint, replay, restore } from "../replay.js";
import { tick } from "../sim.js";
import assert from "node:assert/strict";

// Known lanes and 360-degree vision. Steering and fire decisions every 100ms.
// A clear shot is tracked without aim error after a reaction delay.
export function expedition(specs, reaction = 0.25, route = industrial(specs) ? stationRoute() : ridgeRoute(), rules = 9, finishRoute = null) {
  const g = raid(specs,0,false,rules);
  const {p} = g;
  const finish = finishRoute ?? [[3,13],[-23,13],...paths[1].slice(4,8),[22,-11],...paths[2]];
  let last,ready=0;
  const spent = { move:0, hold:0, fight:0, heal:0 };
  for (const [x,z] of route.concat(finish)) {
    const post = stageOf(locations(g).findIndex(s=>s.x===x && s.z===z));
    const start = g.t;
    while (!g.end) {
      const d = e => Math.hypot(p.x-e.x,p.z-e.z);
      const near = d({x,z}) < 0.68;
      if (near && (rules >= 7 || post < g.front) && z !== -30 && (z !== 0 || (x<0 ? g.a : g.b))) break;
      assert(g.t-start < 38, JSON.stringify([x,z,p.x,p.z,g.front,g.t]));
      const eye = {x:p.x,y:p.y+p.eye,z:p.z};
      let enemy,range=22;
      for (const e of g.enemies) {
        if (e.hp<=0 || e.state==="disabled" || d(e)>=range) continue;
        if (lineClear(eye,{x:e.x,y:e.y+e.h*0.62,z:e.z},g.boxes)) {
          enemy=e;
          range=d(e);
        }
      }
      if (last!==enemy && (!last || !enemy || ready <= g.t)) ready=g.t+reaction;
      last=enemy;
      const heal = !enemy && p.med && (p.hp<70 || p.heal>0);
      const move = !enemy && !near && !heal;
      if (enemy || move) {
        p.yaw = Math.atan2(p.x-(enemy?.x??x),p.z-(enemy?.z??z));
        p.pitch = enemy ? Math.atan2(enemy.y+enemy.h*0.62-eye.y,range) : 0;
      }
      const keys = {KeyW:move,ShiftLeft:move,Aim:!!enemy,Fire:!!enemy&&g.t>=ready,
        KeyE:!!heal,KeyR:!enemy && !p.reload && p.ammo<18};
      for(let i=0;i<12 && !g.end;i++) {
        capture(g,keys);
        tick(g,keys);
        checkpoint(g);
        spent[enemy?"fight":heal?"heal":move?"move":"hold"]++;
      }
    }
    if (g.end) break;
  }
  return {g,spent:Object.fromEntries(Object.entries(spent).map(([k,n])=>[k,+(n/120).toFixed(1)]))};
}
if (process.argv[1]?.endsWith("/expedition.mjs")) {
  for (const n of [0,6,11]) {
    const specs = districts[n].specs;
    const {g,spent}=expedition(specs);
    console.log(n,g.end,g.front,g.t.toFixed(2),spent,g.p.kills,g.p.taken);
    if(n===0) {
      assert.equal(g.end,"win");
      assert.equal(g.front,1);
      console.time("verify");
      const copy=replay(specs,0,g.tape,{},false,9);
      console.timeEnd("verify");
      assert.deepEqual(copy.events,g.events);
      assert.deepEqual(copy.path,g.path);
      const tape = { ...g.tape, ticks:2400, frames:g.tape.frames.filter(([at])=>at<2400) };
      const resumed=restore(specs,0,tape,{},9);
      assert(resumed.t >= 19.99);
      assert.deepEqual(resumed.path,g.path.slice(0,resumed.path.length));
      assert.throws(()=>replay(specs,0,g.tape,{},false,3));
    }
  }
}
