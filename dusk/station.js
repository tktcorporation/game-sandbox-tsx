// North is -Z. Railway crosses the entire block. The base north of z=40
// stays identical to the defender's editor, including the three side exits.
export const station = [];
const add = (kind,x,z,w,d,h,b=0) => station.push({kind,x,z,w,d,h,b});
const car = (x,z) => add("car",x,z,4.4,1.9,1.5);
const wall = (x,z,w,d,h) => add("wall",x,z,w,d,h);
for (const side of [-1,1]) {
  for (const z of [50,65,94,109,124,139])
    add(z===94 || z===109 ? "shop":"house",side*35,z,10,13,5+(z%4));
  add("house",side*21,128,13,10,8);
  add("shop",side*10,137,19,11,7);
  if (side < 0) add("house",side*9,47,9,10,6);
  else add("depot",10,47,10,10,3.9);
  add("house",side*26,58,7,12,8);
}
wall(0,145,80,1,4);
for(const x of [-31,31]) wall(x,80,1,24,4);
// Offset waiting shelters frame a view of the station without a spawn shot.
add("shop",0,120,10,6,4);
car(-11,112);
wall(12,114,6,0.5,1.13);
add("house",23,110,9,11,8);
car(24,99);
wall(21,92,0.5,9,1.1);
wall(7,105,0.5,8,2.3);
add("kiosk",0,100,6,4,3.6);
car(-6,91);
wall(4,89,5,0.5,1.1);

// Fish hall. Staggered counters, entrance shutters and side loading doors.
add("roof",-20,99,19,23,0.48,4);
for(const s of [-1,1]) {
  add("shutter",-20+6*s,110,6,0.5,4);
  add("shutter",-20+6*s,88,6,0.5,4);
  for(const z of [106,92]) add("shutter",-20+9*s,z,0.45,8,4);
}
for(const [x,z,w,h] of [[-23,104,7,1.24],[-15,97,6,1.22],[-24,93,5,1.1]])
  add("counter",x,z,w,2,h);
add("shutter",-22,99,1.3,2,4);
add("shutter",-15,103,1.3,2,4);

// The bridge is a ceiling and a floor. Nothing solid fills the underpass.
add("viaduct",0,80,80,9,0.7,3.5);
add("bellows",-20,80,1,2.14,2.7,4.5);
for (const x of [-10,-30]) add("train",x,80,19,3,3.5,4.4);
for (const x of [-36,-17,-6,6,22,36]) add("pier",x,80,1.6,3,3.5);
for (let i=0;i<16;i++) add("step",16,92.25-i/2,4,0.5,4.2*(i+1)/16);
add("kiosk",12,80,3,2,2.5,4.2);
add("kiosk",-12,79,3,2.6,2.8);
wall(17,77,3,0.5,1.25);
car(1,72);
wall(-9,69,7,0.5,1.25);
// A courtyard after the drop. Side lanes stay open to the relay streets.
for (const side of [-1,1]) {
  add("garden",side*9,60,7,7,1.15);
  wall(side*19,53,0.5,9,1.95);
  car(side*22,69);
  add("gate",side*3,57,0.55,0.55,4.8);
}
add("lintel",0,57,9,0.7,0.65,4.35);
// 4.5m gap. Sprint-jump or dash onto the covered walk. Missing it puts
// you on the sheltered street instead of sending you back up the stairs.
add("canopy",14,63,7,16,0.42,3.35);
for (const x of [11,17]) for (const z of [56,70])
  add("brace",x,z,0.28,0.28,3.35);
wall(-1,45,4.5,0.5,1.3);

// West-heavy defenses protect their key inside, eastern crews on the apron.
export const western = specs => specs.reduce((sum,u)=>sum+Math.sign(u.x),0)<0;
export const arrival = specs => ({ x: western(specs) ? 10 : -10, z: 125 });
export function detail(specs) {
  const west = western(specs);
  const at = (type,x,z,extra={}) => ({type,x,z,post:2,yaw:Math.PI,patrol:1,level:1,...extra});
  return [
    at("Wisp",0,94),
    at("Sentinel",west?23:-26,96),
    at(west?"Bastion":"Sentinel",-19,96,{carrier:west}),
    at(west?"Sentinel":"Bastion",11,94,{carrier:!west}),
    at("Anchor",-3,78,{yaw:Math.PI+0.1}),
    at("Hound",-4,66,{intercept:true,patrol:0}),
    at("Sentinel",west?-16:16,56,{level:2}),
  ];
}
