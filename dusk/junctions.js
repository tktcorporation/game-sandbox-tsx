// North is -Z. A stage advances on the first completed objective in its row.
// IDs 0..4 retain their stage number. 5 and 6 are the western alternatives.
import { additions, posts } from "./approach.js";

export const junctions = [
  posts[0], { ...posts[1], effect: "通信遮断" },
  { x: 0, z: 124, name: "坂上" }, { ...posts[3], effect: "通信遮断" },
  { x: 0, z: 56, name: "路地口" },
  { x: -22, z: 158, name: "薬局", effect: "治療＋1" },
  { x: -22, z: 90, name: "診療所", effect: "治療＋1" },
];
const stages = [[0], [5,1], [2], [6,3], [4]];
const linear = posts.map((_,i) => [i]);
export const options = g => (g.rules >= 6 ? stages : linear)[g.front] ?? [];
export const locations = g => g.rules >= 6 ? junctions : posts;
export const stageOf = id => id === 5 ? 1 : id === 6 ? 3 : id;
export const nextPost = g => options(g).map(i=>locations(g)[i].name).join(" または ");
export const nearestPost = g => {
  const [a,b] = options(g);
  if (b == null) return a;
  const d = i => Math.hypot(g.p.x-junctions[i].x,g.p.z-junctions[i].z);
  return d(a) < d(b) ? a : b;
};

// Reuse the skyline and first market. Give both back streets a sequence of
// short retreats; no gate is a collision wall, including the inactive branch.
export const streets = additions.filter(b => Math.abs(b.x) >= 33 || (b.z >= 180 && b.kind !== "step"));
function put(kind,x,z,w,d,h) { streets.push({kind,x,z,w,d,h}); }
function lot(x,z,w,d,h=6.2,kind="house") { put(kind,x,z,w,d,h); }
function car(x,z,across=false) { put("car",x,z,across?4.3:2,across?2:4.3,1.5); }
function wall(x,z,w,h=1.12,along=false) { put("wall",x,z,along?0.45:w,along?w:0.45,h); }
function rise(x,foot,north,w,n) {
  for(let j=0;j<n;j++) put("step",x,foot-j/2-0.25,3.6,0.5,(j+1)/4);
  const top=foot-n/2;
  put("deck",x,(north+top)/2,w,top-north,n/4);
}

// First fork. A short, blind delivery court vs a long exposed overlook.
lot(-12,165,9,16,6,"shop");
lot(-1,168,7,10);
lot(12,158,6,10,5.6);
wall(-19,174,9,2.1);
car(-26,167);
wall(-25.5,163,4);
car(-18,152,true);
wall(-6,156,7,2);
rise(18,179.5,169,9,10);
car(8,170);
wall(17,165,4);
wall(24,166,4,2.15);
car(26,164);
car(20,153,true);
wall(26,176,6,2,true);

// Summit. A protected low lane on each side of the loading ramp. The high
// approach reveals the square first but has no head-height cover at its lip.
lot(14,138,8,13);
lot(-14,140,9,14);
rise(2,147,132,8,12);
wall(-5,144,4);
car(-21,140,true);
wall(-24,133,7,2);
car(22,137);
wall(24,145,6);
car(-11,128,true);
wall(9,130,4,1.95);
wall(-6,122,4,1.1,true);
lot(-21,121,9,9,6,"shop");
lot(20,121,10,9,7,"shop");
lot(0,114,10,9,6,"shop");

// Second fork. Low passage under overlapping sightlines or the stepped
// loading dock with a lateral drop into the lit arcade.
lot(-12,100,10,12,6,"shop");
wall(-21,110,7,1.95);
car(-26,102);
wall(-19,96,6);
car(-15,89,true);
lot(1,91,9,8,6);
rise(13,113,100,8,10);
wall(22,111,7,2.1);
car(21,104);
wall(7,98,4);
wall(26,96,4);
lot(12,90,7,6,5,"shop");

// Final convergence. Offset houses block shots from the previous row.
// Three exits line up with the existing, user-authored defensive district.
lot(18,73,10,11);
lot(-19,74,9,11);
lot(4,71,8,11,7);
rise(-8,82,69,7,8);
wall(0,81,6);
car(11,81,true);
wall(-25,66,4,1.1);
wall(-14,66,7,2.1);
car(-16,61,true);
lot(-18,53,8,9);
lot(14,57,9,10,6,"shop");
wall(0,62,5,1.95);
wall(-12,46,5);
car(23,56,true);
car(7,47,true);
wall(-1,44,5,2);

// Opposing entrances to the same junction face different defenders.
// Reserves are real pieces on the board even if their dispatch is cut.
const S=Math.PI, W=S/2, E=1.5*S;
const guards = [
  [0,"Sentinel",-24,181,S,2],[0,"Hound",-12,180,W,1],[0,"Wisp",-26,194,S,1],
  [1,"Sentinel",8,166,W,2],[1,"Anchor",26,156,2.25,0],[1,"Wisp",18,160,S,2],
  [5,"Sentinel",-19,163,S,1],[5,"Hound",-24,155,S,1],
  [2,"Bastion",0,123,S,0],[2,"Sentinel",-9,125,E,1],[2,"Wisp",8,124,W,2],
  [3,"Anchor",25,89,2.3,0],[3,"Sentinel",18,93,W,1],[3,"Hound",25,101,W,2],
  [6,"Bastion",-22,90,S,0],[6,"Sentinel",-25,99,S,1],
  [4,"Bastion",0,56,S,0],[4,"Wisp",-9,59,E,1],[4,"Sentinel",7,63,W,2],
];
const reserves = [[1,17,149],[5,-25,148],[2,9,137],[3,7,83],[6,-26,83],[4,-7,46]];
export function sentryLine(specs) {
  const mobile = specs.filter(s=>["Hound","Wisp","Sentinel"].includes(s.type));
  const crew = guards.map(([post,type,x,z,yaw,patrol])=>({
    post,type,x,z,yaw,patrol,level:1+Math.floor(stageOf(post)/2)
  }));
  // A garrison concentrated in one half commits its available flank guards
  // to that street. Move existing sentries, never duplicate or spawn them.
  const bias = specs.reduce((sum,u) => sum + Math.sign(u.x), 0);
  if (bias <= 0) {
    Object.assign(crew.find(u=>u.post===1 && u.type==="Anchor"),{post:5,x:-26,z:155,yaw:4.0});
  }
  if (bias < 0) {
    Object.assign(crew.find(u=>u.post===1 && u.type==="Wisp"),{post:5,x:-24,z:165});
    Object.assign(crew.find(u=>u.post===1 && u.type==="Sentinel"),{post:5,x:-25,z:172,yaw:3.1});
    Object.assign(crew.find(u=>u.post===3 && u.type==="Hound"),{post:6,x:-18,z:93});
  }
  for (const [i,[post,x,z]] of reserves.entries()) {
    const site=junctions[post];
    const local=mobile.filter(u=>Math.sign(u.x)===Math.sign(x));
    const pool=local.length ? local : mobile;
    const s=pool.length ? pool[i%pool.length] : undefined;
    crew.push({post,x,z,type:s?.type ?? "Hound",level:s?.level ?? 1,patrol:0,
      reserve:true,yaw:Math.atan2(x-site.x,z-site.z)});
  }
  return crew;
}
