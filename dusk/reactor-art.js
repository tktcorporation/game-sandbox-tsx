// Yūnagi storm works. Reuse the local town's material batches across halls.
// Do not retain canvas textures or their vertex arrays between town builds.
const libraries = new WeakMap();
function labels(sign) {
  if (!libraries.has(sign)) {
    libraries.set(sign, {
      glow: sign("", "#4ffffb", "#4ffffb", 2.8),
      amber: sign("", "#ff741c", "#ff741c", 2.5),
      plant: sign("潮見排水機場", "#123241", "#bcfff5", 1.25),
      west: sign("０１　西排水棟", "#c84b14", "#fff4ca", 1.1),
      east: sign("０２　東排水棟", "#075866", "#d7fff9", 1.1),
      tank: sign("高 圧　注 意", "#f3a020", "#161824", 0.65),
      gate: sign("放 流 口", "#092c3b", "#bafffa", 1.35),
    });
  }
  return libraries.get(sign);
}

export function reactorArt(b, {face, box, panel, sign, solid, lights, dark, iron, trim, lantern, white, quad, block}) {
  const {w, h, d, kind, b: bottom = 0} = b;
  const top = bottom + h, mid = bottom + h/2;
  const ink = 0x142330, steel = 0x46617a, zinc = 0xbac3bf;
  const orange = 0xf16618, yellow = 0xffbe37, teal = 0x078899;
  const color = b.x > 0 ? teal : orange;
  const tag = labels(sign);
  const led = b.x > 0 ? tag.glow : tag.amber;
  const sides = [-1,1];
  face(b,0);

  // Squared bulkheads let the rendered silhouette follow the collider even
  // when the cladding steps back at corners.
  function walls(draw) {
    for (let n = 0; n < 4; n++) {
      face(b, n*Math.PI/2);
      draw(n % 2 ? d : w, (n % 2 ? w : d)/2, n);
    }
    face(b,0);
  }
  function louvers(x,y,z,width,height,count) {
    panel(solid,x,y,z,width,height,ink);
    const pitch = height/count;
    for (let j=0;j<count;j++) {
      const cy = y-height/2+(j+0.5)*pitch;
      panel(solid,x,cy,z+0.008,width-0.08,pitch*0.48,steel);
      panel(solid,x,cy+pitch*0.21,z+0.012,width-0.08,0.018,iron);
    }
    for (const s of sides) box(x+s*width*0.43,y,z+0.023,0.046,height,0.055,trim);
  }
  function caution(width,y,z,height) {
    panel(solid,0,y,z,width,height,ink);
    const pitch = width/Math.max(2, Math.floor(width/0.53));
    for(let x=-width/2; x+pitch*0.96<width/2; x+=pitch) {
      const u=y-height/2,v=y+height/2,f=z+0.008;
      quad(solid,yellow,[x,u,f],[x+pitch*0.48,u,f],[x+pitch*0.91,v,f],[x+pitch*0.43,v,f]);
    }
  }

  if (kind === "girder" || kind === "shield") {
    const pillar = kind === "girder";
    box(0,mid,0,w,h,d,pillar ? steel : 0xa29c91, pillar ? solid : block,w/3,h/2);
    box(0,top-0.085,0,w+0.026,0.17,d+0.026,ink);
    box(0,bottom+0.09,0,w+0.025,0.18,d+0.025,dark);
    walls((width,z)=>{
      if (!pillar && width<Math.max(w,d)) return;
      const y = pillar ? bottom+1.4 : top-0.34;
      caution(width-0.12,y,z+0.016,0.22);
      for (const s of sides) {
        box(s*(width/2-0.12),mid,z+0.018,0.09,h-0.1,0.052,ink);
        panel(led,s*(width/2-0.12),top-0.27,z+0.047,0.058,0.34);
      }
      if (!pillar) panel(solid,0,mid-0.12,z+0.01,width*0.52,0.084,orange);
    });
    return;
  }

  if (kind === "gantry") {
    box(0,mid,0,w,h,d,ink);
    walls((width,z)=>{
      panel(solid,0,top-0.095,z+0.016,width,0.145,yellow);
      panel(solid,0,bottom+0.051,z+0.016,width,0.08,steel);
      for (let x=-width/2+0.45;x<width/2;x+=1.5)
        box(x,mid,z+0.017,0.067,h-0.05,0.05,iron);
      if (h>1) {
        louvers(0,mid,z+0.045,width*0.76,h*0.54,9);
        panel(tag.glow,0,top-0.43,z+0.019,width*0.55,0.062);
      }
    });
    for(let x=-w/2+0.21;x<w/2;x+=0.42)
      box(x,top,0,0.32,0.015,d-0.36,steel);
    for (const s of sides) {
      box(s*(w/2-0.091),top,0,0.16,0.024,d,yellow);
      box(0,top,s*(d/2-0.091),w-0.19,0.024,0.16,yellow);
      if (bottom>0) box(0,bottom,s*(d/2-0.31),w*0.67,0.018,0.061,white,lantern);
    }
    return;
  }

  if (kind === "tank") {
    const cut=0.31;
    box(0,mid,0,w-cut*2,h,d,ink);
    box(0,mid,0,w,h-0.03,d-cut*2,ink);
    for (const k of [-1,1]) for(const s of sides) {
      const x=k*w/2, z=s*d/2;
      quad(solid,steel,[x-k*cut,bottom,z],[x,bottom,z-s*cut],
        [x,top,z-s*cut],[x-k*cut,top,z]);
    }
    for (const y of [bottom+0.22, bottom+1.42, top-1.4, top-0.22])
      box(0,y,0,w+0.065,0.35,d+0.065,iron);
    walls((width,z)=>{
      const panelHeight = h-3.48;
      for (const s of sides) {
        box(s*width*0.37,mid,z+0.021,width*0.15,panelHeight,0.11,color);
        panel(led,s*width*0.37,mid,z+0.08,0.14,panelHeight-0.42);
        box(s*width*0.267,mid,z+0.025,0.13,panelHeight,0.07,zinc);
      }
      louvers(0,mid,z+0.021,width*0.45,panelHeight,16);
      caution(width*0.86,top-1.38,z+0.041,0.27);
      panel(tag.tank,0,bottom+0.82,z+0.035,3.22,0.63);
      panel(led,0,top-0.72,z+0.016,width-0.77,0.185);
    });
    return;
  }

  if (kind === "pump") {
    box(0,mid,0,w,h,d,0xb2b3aa,block,w/4,h/3);
    box(0,top-0.36,0,w+0.14,0.71,d+0.14,steel);
    box(0,bottom+0.36,0,w+0.07,0.72,d+0.07,ink);
    walls((width,z,n)=>{
      const k=width/2;
      panel(solid,0,top-1.08,z+0.023,width,0.73,color);
      for(const s of sides) {
        box(s*(k-0.22),mid,z+0.035,0.39,h,0.11,ink);
        box(s*(k-0.64),mid,z+0.048,0.18,h,0.14,iron);
        panel(led,s*(k-0.22),top-1.62,z+0.095,0.124,2.53);
        panel(solid,s*(k-0.22),bottom+1.26,z+0.096,0.285,1.51,color);
      }
      const span=width-1.69;
      louvers(0,bottom+1.85,z+0.05,span,2.74,14);
      if (n===0 || n===2) panel(b.x>0?tag.east:tag.west,0,bottom+3.86,z+0.05,Math.min(span,4.6),0.91);
      else panel(tag.tank,0,bottom+3.86,z+0.05,Math.min(span,3.1),0.64);
      if(h>6.4) {
        const panes=Math.floor(span/1.05);
        for (let j=0;j<panes;j++) {
          const x=span*((j+0.5)/panes-0.5);
          panel(solid,x,top-2.25,z+0.044,span/panes,1.39,ink);
          panel(j%4===0 ? solid : lantern,x,top-2.25,z+0.05,span/panes-0.085,1.22,0x8f9994);
          panel(solid,x,top-2.09,z+0.055,span/panes,0.054,trim);
        }
      }
    });
    return;
  }

  // Northern spillway. Fan blades bend from the gearbox into the shroud.
  // Narrow gaps between segments break the glowing dial into timing marks.
  const z=d/2, y=bottom+h*0.535, r=Math.min(h*0.374,w*0.33);
  box(0,mid,0,w,h,d,steel);
  box(0,mid,z,2*r+1.2,h-0.32,0.085,ink);
  const pt=(radius,angle,f)=>[r*radius*Math.cos(angle),y+r*radius*Math.sin(angle),z+f];
  function rim(inner,outer,f,m,col,count=64,gap=0) {
    for(let j=0;j<count;j++) {
      const a=j*2*Math.PI/count,t=(j+1-gap)*2*Math.PI/count;
      quad(m,col,pt(inner,a,f),pt(outer,a,f),pt(outer,t,f),pt(inner,t,f));
    }
  }
  rim(0,1.05,0.05,solid,0x0c1522);
  rim(0.979,1.064,0.07,solid,zinc);
  rim(0.93,0.978,0.08,tag.glow,white,36,0.065);
  rim(0.865,0.92,0.07,solid,steel);
  rim(0.833,0.847,0.075,tag.amber,white);
  for(let i=0;i<16;i++) {
    const a=i*Math.PI/8;
    quad(solid,iron,pt(0.14,a,0.115),pt(0.83,a+0.28,0.115),
      pt(0.81,a+0.54,0.115),pt(0.15,a+0.32,0.115));
    quad(solid,steel,pt(0.16,a,0.12),pt(0.84,a+0.28,0.12),
      pt(0.81,a+0.39,0.12),pt(0.16,a+0.17,0.12));
  }
  rim(0,0.24,0.14,solid,dark);
  rim(0.173,0.213,0.152,solid,orange);
  rim(0,0.137,0.16,tag.glow,white);
  for(const s of sides) {
    const x=s*w*0.415;
    box(x,mid,z,2.8,h,0.19,ink);
    box(x+s*1.12,mid,z+0.08,0.34,h,0.16,orange);
    box(x-s*1.12,mid,z+0.08,0.14,h,0.16,zinc);
    for(let i=0;i<3;i++) {
      louvers(x,bottom+h*(0.21+i*0.276),z+0.11,1.66,h*0.18,11);
      panel(tag.amber,x,bottom+h*(0.32+i*0.276),z+0.125,1.43,0.142);
    }
    panel(lights,x,top-0.31,z+0.13,1.55,0.18);
  }
  panel(tag.plant,0,top-0.66,z+0.17,6.25,1.07);
  panel(tag.gate,0,bottom+1.07,z+0.11,4.19,0.82);
}
