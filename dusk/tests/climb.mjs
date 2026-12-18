import assert from "node:assert/strict";
import { raid } from "../raid.js";
import { districts } from "../districts.js";
import { lineClear } from "../combat.js";
import { tick } from "../sim.js";
import { paths } from "./map.mjs";

const routes = {
  rush: paths[0],
  A: [[3,13],[-23,13],...paths[1].slice(4)],
  B: [[0,28.3],[22,28.3],...paths[2]],
  AB: [[3,13],[-23,13],...paths[1].slice(4,8),[22,-11],...paths[2]],
};
function run(specs, rules, route) {
  const g = raid(specs,0,false,rules), p = g.p;
  for (const [x,z] of route) {
    const until = g.t + 16;
    while (!g.end && g.t < until) {
      const move = Math.hypot(p.x-x,p.z-z) > 0.45;
      if (!move && z !== -30 && (z !== 0 || (x < 0 ? g.a : g.b))) break;
      p.yaw = Math.atan2(p.x-x,p.z-z);
      p.pitch = 0;
      let keys = move ? { KeyW:true, ShiftLeft:true } : {};
      for (const e of g.enemies) {
        const d = Math.hypot(p.x-e.x,p.z-e.z), y=e.y+e.h*0.63;
        if(e.hp<=0 || e.state==="disabled" || d>21 ||
          !lineClear({x:p.x,y:p.y+p.eye,z:p.z},{x:e.x,y,z:e.z},g.boxes)) continue;
        p.yaw = Math.atan2(p.x-e.x,p.z-e.z);
        p.pitch = Math.atan2(y-p.y-p.eye,d);
        keys = { Aim:true, Fire:true };
        break;
      }
      tick(g,keys);
    }
    if(g.end || g.t>=until) break;
  }
  return g;
}
for(const [method,rule] of [["rush",2], ...Object.keys(routes).map(r=>[r,3])]){
  const results = districts.map(d=>run(d.specs,rule,routes[method]));
  console.log(rule,method,results.map(g=>g.end==="win"?g.t.toFixed(1):g.end || "blocked").join(" "));
  if(rule===3 && method==="rush") assert(results.every(g=>!g.core));
  if(method==="AB") assert(results.some(g=>g.end==="win"));
}

// Require both alternatives to remain achievable with actual movement.
const a = run(districts[0].specs,3,routes.A);
assert.equal(a.end,"win");
assert(a.a && !a.b && a.p.kills >= 3);
const both = run([],3,routes.AB);
assert.equal(both.end,"win");
assert(both.a && both.b && !both.p.kills);
assert(!run([],3,routes.A).core);
assert.equal(run([],2,routes.rush).end,"win");
