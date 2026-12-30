import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {game,tick,heading} from './sim.mjs';
const district=JSON.parse(readFileSync(new URL('./level.json',import.meta.url)));
// Same pickup and run input throughout, without shooting or using coordinates to skip a section.
const getTools=[[2.7,3.2],[-5,4],[-11,4.36],[-20.33,4.36],[-20.33,10],[-26.3,10.82,true]];
const loadingDoor=[[-20.44,10],[-20.42,3.48],[-24.42,1.62],[-34,0.93],[-44,8]];
const sideDoor=[[-27,15.5],[-33.85,15.8],[-40,12]];
const van=[[-44.25,57],[-45.58,62],[-45.46,65.65],[-47.72,66.12],[-48.63,71.88]];
const straight=[[-44,64]];
function run(level,door,path,delay=0){
 const g=game(),p=g.p;
 for(let n=0;n<delay*120;n++)tick(level,g,{forward:0,side:0},1/120);
 for(const [x,y,task] of [...getTools,...door,[-45,14],[-45,36],...path,[-44,87,true]]){
  for(let i=0;i<120*7;i++){
   if(g.end)break;
   let range=Math.hypot(p.x-x,p.y-y);
   if(range<.22)break;
   p.yaw=heading(x-p.x,y-p.y);
   tick(level,g,{forward:Math.min(1,range*1.81),side:0,sprint:true},1/120);
   if(i===120*7-1)throw Error('stuck '+JSON.stringify({x,y,p}));
  }
  if(task)for(let n=0;n<100;n++)tick(level,g,{forward:0,side:0,use:true},1/120)
 }
 assert(!g.events.includes('fire'));
 assert(g.cases[1].got);
 if(delay===0)console.log(door===loadingDoor?'loading':'side',path===van?'dogleg':'road',level===district?'with van':'no van',g.end,g.health,g.loot,g.t.toFixed(1));
 return g;
}
const before={...district,colliders:district.colliders.filter(([x0,x1,y0,y1])=>!(x0>-48.3&&x1<-45.9&&y0>60.1&&y1<65.1))};
assert.equal(district.colliders.length-before.colliders.length,2);
assert.equal(run(district,sideDoor,straight).end,'lost');
assert.equal(run(district,loadingDoor,straight).end,'西門');
assert.equal(run(before,sideDoor,van).end,'lost');
assert.equal(run(district,sideDoor,van).end,'西門');
assert.equal(run(district,loadingDoor,van).end,'西門');

// Sweep every integer departure delay used in the later design note.
// Rebuild the game for each trip. Keep both versions of the exact same detour.
const order = [
  [district,sideDoor,straight,0],
  [district,sideDoor,van,5],
  [district,loadingDoor,van,8],
  [before,sideDoor,van,0],
]
for(const [level,door,path,expected] of order) {
  const trips=Array.from({length:8},(_,delay)=>run(level,door,path,delay))
  const count=trips.filter(g=>g.end==='西門').length
  console.log('escapes',count,'of 8',trips.map(g=>g.end==='西門'?g.health:'-').join(' '))
  assert.equal(count,expected)
}
