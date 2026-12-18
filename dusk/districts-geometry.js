// Footprints below 3.55m remain inside the old no-deployment lots.
// A revision owns a stable landscape even if the player reorders its units.
export const industrial = specs => specs.some(u => u.type === "Anchor");
export const placeName = specs => industrial(specs) ? "潮見排水機場" : "夕凪山城";

function district(steel) {
  const a = [];
  const add = (kind,x,z,w,d,h,b=0) => a.push({kind,x,z,w,d,h,b});
  const hall = steel ? "pump" : "shrine", spire = steel ? "tank" : "pagoda";
  const platform = steel ? "gantry" : "walk", post = steel ? "girder" : "post";
  const cover = steel ? "shield" : "screen";
  const bridge = (x,z,w,d) => add(platform,x,z,w,d,0.45,3.55);
  const stairs = (x,foot) => {
    for(let i=0;i<16;i++) add("step",x,foot-i/2-0.25,3.8,0.5,0.25*(i+1));
  };
  for(const s of [-1,1]) {
    for(const [i,z] of [34,22,3,-19,-32].entries())
      add(!steel && i!==1 ? "rampart" : i%2?hall:spire,s*33,z,10,9,!steel ? 5+i : i%2?7:10+i);
    add(hall,s*19,-36,9,6,7);
    add(post,s*6,-38,1.4,2,4);
    if(s>0) add(cover,6,-26,3,0.38,1.1);
  }
  add(steel?"turbine":"sanctum",0,-38,20,4,steel?16:13,3.55);
  if (steel) {
    // Two banks of machinery. Cross above the exposed centre twice,
    // or cut between the vertical tanks at ground level.
    stairs(22,30);
    add(platform,21,19,7,6.5,4);
    bridge(8,19,19,4);
    bridge(0,9,3,16);
    add(post,0,10,1.2,1.2,3.55);
    add(cover,-1,1.6,1,0.5,1.2,4);
    bridge(13,7,6,20);
    bridge(13,-9,6,12);
    bridge(5,-13,10,4);
    add(spire,-11,22,9,9,13);
    add(spire,10,34,8,8,9);
    add(hall,-12,34,8,8,6);
    add(hall,-11,1,11,8,8);
    add(spire,-11,-19,8,8,11);
    add(platform,10,-19,10,8,4);
    for(const [x,z] of [[6,22],[15,22],[6,0],[15,0]]) add(post,x,z,1.25,1.25,4);
    for(const [x,z,w,d,h] of [[-23,25,4,.4,2],[-24,6,4,.4,1.3],[-19,-5,1.9,3,2],[-1,10,4,1.8,1.7],[3,0,3,.4,2.4],[-1,-18,4,.4,1.5],[19,-5,3,.4,1.1],[21,-18,4,1.8,2]]) add(cover,x,z,w,d,h);
    add(cover,12,0,2,0.55,1.24,4);
  } else {
    // Approach along the upper western gallery and drop either side of
    // the courtyards. The two shrines screen a separate eastern lane.
    stairs(-10,38);
    bridge(-10,21,5,18);
    bridge(-10,3,5,18);
    bridge(-10,-10,7,8);
    bridge(1,2,17,8);
    add(platform,-10,-19,9,9,4);
    add(platform,11,1,10,10,4);
    add(spire,11,23,9,9,15);
    add(hall,11,-19,10,8,7);
    add(hall,10,34,8,7,5);
    add(hall,-11,22,9,8,3.54);
    for(const x of [-14,-6]) for(const z of [5,-4]) add(post,x,z,1.2,1.2,4);
    for(const [x,z,w,d,h] of [[-24,6,4,.38,2.3],[-24,-18,4,.36,1.3],[-3,-7,1.7,4,2.5],[-1,-18,4,.4,2.2],[19,-5,4,.4,1.2],[25,5,1.6,4,1.45],[15,-27,4,.4,1.8]]) add(cover,x,z,w,d,h);
    add(cover,-11,8,2,0.55,1.25,4);
  }
  return a;
}
export const castle = district(false), works = district(true);
export const districtOf = specs => industrial(specs) ? works : castle;

// A staggered descent, not a second station. High start with three drop
// points. The west gallery extends almost to the gatehouse stair.
export const ridge = [];
function put(kind,x,z,w,d,h,b=0) {ridge.push({kind,x,z,w,d,h,b});}
for(const s of [-1,1]){
  for(const z of [50,67,86,104,119]) put(z===67 ? "pagoda":"rampart",32*s,z,10,10,z===67?15:7);
  put(s<0?"pagoda":"shrine",18*s,104,9,9,s<0?14:7);
  put("shrine",s<0?-16:12,78,7,6,6.5);
  put("screen",19*s,61,5,0.5,2.4);
  put("post",5*s,54,1.3,1.3,4);
}
put("sanctum",0,116,20,4,13);
put("walk",0,105,22,14,6);
put("walk",-9,90,4,16,0.45,5.55);
put("walk",-10,70,4,12,0.45,3.55);
for(const z of [48,64,74]) put("post",-11,z,1,1,3.55);
put("post",-10,85,1,1,5.55);
put("walk",-10,79,4,6,0.45,3.55);
put("walk",-10,55,4,18,0.45,3.55);
put("walk",0,54,16,4,0.45,3.55);
put("screen",0,99,5,0.65,1.12,6);
put("shrine",0,90,8,7,5);
put("pagoda",0,66,8,8,14);
put("screen",9,88,5,0.5,1.4);
put("screen",-19,82,4,0.5,1.6);
put("screen",0,122,80,1,3);
export const mount = {x:0,z:108,y:6};
export function watch(specs) {
  const left = specs.reduce((v,s)=>v+Math.sign(s.x),0)<0;
  const at=(type,x,z,extra={})=>({type,x,z,yaw:Math.PI,level:1,patrol:1,post:2,...extra});
  return [
    at("Wisp",8,84), at("Sentinel",-16,92),
    at("Bastion",left?-20:20,73,{carrier:true}),
    at("Hound",left?20:-20,70), at("Hound",1,50,{intercept:true}),
    at("Sentinel",left?10:-10,47),
  ];
}

// Surface markings only. Walking across a pad never steals control.
castle.springs = [{x:0,z:10},{x:-4,z:-10}];
works.springs = [{x:6,z:11},{x:6,z:-6}];
