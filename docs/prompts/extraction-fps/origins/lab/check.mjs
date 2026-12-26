// node check.mjs /path/to/game-sandbox-tsx [models]
// Requires the project's installed Three.js and DUSK modules. No writes to that project.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const repo=resolve(process.argv[2]), dir=resolve(process.argv[3] || 'models');
const src=name=>pathToFileURL(join(repo,name)).href;
const req=createRequire(src("package.json"));
const { GLTFLoader }=await import(pathToFileURL(req.resolve("three/addons/loaders/GLTFLoader.js")).href);
const { Box3, Raycaster, Vector3 }=await import(pathToFileURL(
    join(req.resolve("three"), "..", "three.module.js")).href);
const { move }=await import(src("dusk/move.js"));
const { lineClear }=await import(src("dusk/combat.js"));
const results={};
const bodies={};
for(const version of ["A","B"]){
  const base=join(dir,version);
  const data=JSON.parse(await readFile(base+".json","utf8"));
  const { scene }=await new GLTFLoader().parseAsync(Uint8Array.from(await readFile(base+".glb")).buffer,"");
  scene.updateMatrixWorld(true);
  const solids=[];
  scene.traverse(m=>{if(m.isMesh&&m.userData.role==="solid")solids.push(m)});
  assert.equal(solids.length,data.boxes.length);
  for(const b of data.boxes) {
    const o=solids.find(m=>m.userData.map_id===b.id);
    assert(o,b.id);
    const bounds=new Box3().setFromObject(o);
    assert(bounds.min.distanceTo(new Vector3(b.x-b.w/2,b.b,b.z-b.d/2))<.0001,b.id);
    assert(bounds.max.distanceTo(new Vector3(b.x+b.w/2,b.b+b.h,b.z+b.d/2))<.0001,b.id);
  }
  bodies[version]=data.boxes;
  const views={};
  for(const v of data.views){
    const from=new Vector3(...v.at);
    const visible=[];
    for(const t of data.targets){
      const to=new Vector3(...t.at);
      const delta=to.clone().sub(from);
      const ray=new Raycaster(from,delta.clone().normalize(),0,delta.length()-.001);
      const clear=lineClear(from,to,data.boxes);
      assert.equal(clear,ray.intersectObjects(solids,false).length===0);
      if(clear)visible.push(t.id);
    }
    views[v.id]=visible.sort();
  }
  assert.deepEqual(views["01_Entry"],version==="A"?["Far","Near"]:["Near"]);
  assert.deepEqual(views["02_Upper"],["Far"]);
  assert.deepEqual(views["03_Right"],["Far","Near"]);
  // Straight traversal and a left turn to the stairs. Turn toward the exit after landing.
  const trips=[];
  for (const hz of [30,60,120]) for(const upper of [false,true]){
    const p={x:0,y:0,z:-2,yaw:0,shake:0};
    const points=upper?[[-6.5,-2],[-6.5,-10],[-6.5,-21],[0,-24]]:[[0,-24]];
    let peak=0,frames=0;
    for(const [x,z] of points) {
      while(Math.hypot(p.x-x,p.z-z)>.31){
        p.yaw=Math.atan2(p.x-x,p.z-z);
        move(p,{KeyW:true,ShiftLeft:true},1/hz,data.boxes);
        peak=Math.max(peak,p.y);
        assert(++frames<10*hz,"stuck");
      }
      if(z===-10)assert(Math.abs(p.y-3)<.01);
    }
    assert.equal(peak,upper?3:0);
    assert.equal(p.y,0);
    trips.push({hz,upper,peak,seconds:+(frames/hz).toFixed(3)});
  }
  results[version]={solids:solids.length,views,trips};
}
const moved = bodies.B.map(b=>b.id==="PIER_move" ? {...b,x:5.6} : b);
assert.deepEqual(bodies.A,moved,"More than just the pillar changed");
console.log(JSON.stringify(results,null,2));
