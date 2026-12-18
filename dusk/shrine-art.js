// The courtyard is built in the town material batches, in collision-box space.
// Small details stay inset beside traversable edges, especially under galleries.
export function shrineArt(b, {face, box, panel, sign, solid, lights, dark, iron, trim, lantern, white, quad, block, wood}) {
  face(b, 0);
  const {kind, w, d, h} = b;
  const base = b.b ?? 0, top = base + h;
  const vermilion = 0xc7371c, lacquer = 0x852215, brass = 0xe7ab52, stone = 0xc2b9a2;
  const allSides = (width, depth, make) => {
    for (let i=0; i<4; i++) {
      face(b, Math.PI * i / 2);
      make(i%2 ? depth : width, (i%2 ? width : depth)/2, i);
    }
    face(b,0);
  };
  function lamp(x,y,z,scale,red) {
    const s = scale;
    box(x,y,z,.32*s,.54*s,.28*s,white,red ? lights : lantern);
    for (const k of [-1,1]) {
      box(x,y+k*.29*s,z,.36*s,.065*s,.32*s,dark);
      box(x,y+k*.21*s,z,.33*s,.022*s,.29*s,brass);
    }
    box(x,y-.4*s,z,.055*s,.18*s,.055*s,vermilion);
  }
  if (kind === "rampart") {
    box(0,h*.31,0,w,h*.62,d,0x756f79,block,w/2,h/2);
    box(0,h*.78,0,w-.09,h*.32,d-.09,0xe7dfc6);
    box(0,h*.94,0,w,.24,d,trim);
    box(0,h-.15,0,w+.24,.3,d+.24,0x263244);
    allSides(w,d,(span,z)=>{
      for (let x=-span/2+.75;x<span/2;x+=1.5){
        box(x,h*.78,z,.115,h*.32,.085,lacquer);
        if(x+.85<span/2) panel(solid,x+.7,h*.77,z,.21,.45,dark);
      }
    });
    return;
  }
  if (kind === "walk") {
    const deck = Math.min(h,.45);
    if (h>deck) {
      box(0,base+(h-deck)/2,0,w,h-deck,d,stone,block,w/3,h/1.8);
      box(0,base+.22,0,w+.04,.44,d+.04,iron,block,w/3,.5);
    }
    box(0,top-deck/2,0,w,deck,d,0xef9262,wood,w/5,d/4);
    box(0,top-deck+.09,0,w+.04,.16,d+.04,lacquer);
    box(0,top-.1,0,w+.06,.09,d+.06,vermilion);
    allSides(w,d,(width,z)=>{
      const n=Math.ceil(width/2.5);
      for(let i=0;i<=n;i++) {
        const x=(width-.2)*(i/n-.5);
        panel(solid,x,top-.23,z+.04,.17,.38,trim);
        panel(solid,x,top-.23,z+.05,.075,.075,brass);
      }
    });
    return;
  }
  if (kind === "post") {
    box(0,base+h/2,0,w,h,d,vermilion);
    box(0,base+.34,0,w+.09,.68,d+.09,stone,block);
    box(0,base+.78,0,w+.1,.25,d+.1,dark);
    for(const dy of [.93,1.07,h-.49,h-.36])
      box(0,base+dy,0,w+.065,.065,d+.065,brass);
    box(0,top-.13,0,w+.23,.26,d+.23,lacquer);
    allSides(w,d,(width,z)=>{
      for(const s of [-1,1]) panel(solid,s*(width/2-.085),base+2.26,z+.01,.08,2.32,lacquer);
      panel(solid,0,base+2.28,z+.02,.4,.84,dark);
      panel(lantern,0,base+2.28,z+.025,.26,.66);
    });
    return;
  }
  if (kind === "screen") {
    const width = Math.max(w,d), depth = Math.min(w,d);
    face(b,d>w ? Math.PI/2 : 0);
    box(0,base+h/2,0,width,h,depth,0xf99065,wood);
    box(0,base+.16,0,width+.04,.32,depth+.04,stone,block,width/2,.4);
    box(0,top-.09,0,width+.22,.18,depth+.2,dark);
    box(0,top-.23,0,width+.07,.11,depth+.09,vermilion);
    const n = Math.ceil(width/1.7);
    for(let i=0;i<=n;i++) {
      const x = (i/n-.5)*(width-.16);
      box(x,base+h/2,0,.16,h,depth+.11,lacquer);
      box(x,top-.33,0,.17,.07,depth+.13,brass);
    }
    face(b,0);
    return;
  }

  const hall = kind==="sanctum", tower = kind==="pagoda";
  const stories = tower ? (h>=13 ? 4 : 3) : hall ? 2 : 1;
  const plinth = hall ? 1.45 : .72;
  const rise = (h-plinth-(tower ? 1.35 : .25))/stories;
  box(0,base+plinth/2,0,w,plinth,d,stone,block,w/3,plinth/1.5);
  box(0,base+plinth-.1,0,w+.16,.2,d+.16,trim);

  // Each hip has a concave pitch and turns up toward the four corners.
  // Identical corner samples on adjacent faces keep the eaves watertight.
  function roof(width,depth,low,high,last) {
    const ridge = tower ? .35 : width*(hall ? .73 : .48);
    const cap = .32;
    allSides(width,depth,(span,z,i)=>{
      const edge = (i%2 ? cap : ridge)/2;
      const far = (i%2 ? ridge : cap)/2;
      const line = (u,t,drop=0) => [
        u*(span*.5*(1-t)+edge*t),
        low+(high-low)*(.42*t+.58*t*t)+.39*u**4*(1-t)**2-drop,
        z+(far-z)*t,
      ];
      const n = Math.ceil(span/.9);
      for(let j=0;j<n;j++) {
        const a=2*j/n-1, c=2*(j+1)/n-1;
        for(const [s,t] of [[0,.48],[.48,1]]) {
          quad(solid, j%2 ? 0x344152 : 0x3a4656, line(a,s),line(c,s),line(c,t),line(a,t));
          quad(solid,0x586071,line(a,s),line(a+.011,s),line(a+.011,t),line(a,t));
        }
        for(const [s,t,col] of [[0,.1,dark],[.1,.14,brass],[.14,.26,lacquer]])
          quad(solid,col,line(a,0,t),line(c,0,t),line(c,0,s),line(a,0,s));
        quad(solid,trim,line(a,0,.26),line(c,0,.26),[0,low-.26,0],[0,low-.26,0]);
      }
    });
    box(0,high,0,ridge+.16,.2,cap+.14,dark);
    if(last && !tower) for(const x of [-ridge/2,ridge/2])
      box(x,high+.06,0,.19,.36,.53,brass);
  }

  for(let k=0;k<stories;k++) {
    const y=base+plinth+k*rise;
    const width=w*(1-k*(tower ? .105 : .12)), depth=d*(1-k*.1);
    const beam=rise*(hall ? .65 : .7);
    if(k) box(0,y-.18,0,width*.72,.42,depth*.72,trim);
    box(0,y+beam/2,0,width-.2,beam,depth-.2,0xf3a37a,wood,width/4,1);
    box(0,y+.13,0,width,.26,depth,lacquer);
    box(0,y+beam-.22,0,width+.16,.37,depth+.16,vermilion);
    box(0,y+beam-.34,0,width+.18,.06,depth+.18,brass);
    allSides(width,depth,(span,z,i)=>{
      const bays = span>12 ? 7 : span>6 ? 3 : 1;
      const stride=(span-.32)/bays;
      for(let j=0;j<=bays;j++){
        const x=stride*(j-bays/2);
        box(x,y+beam/2,z-.055,.24,beam,.24,vermilion);
        box(x,y+.29,z-.055,.27,.22,.29,dark);
        box(x,y+beam-.4,z-.055,.39,.16,.34,brass);
        if(j===bays) continue;
        const cx=x+stride/2;
        if(!k && j===(bays-1)/2 && !(i%2)){
          panel(solid,cx,y+.46*beam,z-.08,stride-.25,.78*beam,lacquer);
          for(const s of [-1,1]) {
            panel(solid,cx+s*.074,y+.46*beam,z-.06,.13,.78*beam,dark);
            panel(solid,cx+s*.18,y+.41*beam,z-.04,.17,.17,brass);
          }
        } else {
          const cy=y+.54*beam, height=beam*.35;
          panel(solid,cx,cy,z-.08,stride-.37,height+.16,dark);
          panel((k+j+i)%3 ? lantern : lights,cx,cy,z-.07,stride-.55,height);
          for(let m=-2;m<=2;m++) panel(solid,cx+m*(stride-.55)/6,cy,z-.06,.065,height,trim);
          panel(solid,cx,cy,z-.05,stride-.5,.06,trim);
        }
      }
      if(!k && span>=6) {
        for(const s of [-1,1]){
          const x=s*(stride/2+(bays===1 ? -.4 : .4)), scale=hall ? 1.15 : .9;
          const zLamp=z+(hall ? .01 : .05);
          box(x,y+beam-.61,zLamp,.045,.42,.045,trim);
          lamp(x,y+beam-.79-.3*scale,zLamp,scale,!hall);
        }
      }
      if(hall && !i && !k)
        panel(sign("夕　凪　宮","#211922","#ffcd73",1.3),0,y+beam-.24,z+.11,2.7,.58);
    });
    const overhang = y+beam<4.3 ? .32 : tower ? 2.2 : 1.55;
    roof(width+overhang,depth+overhang,y+beam,y+rise,k===stories-1);
  }
  if(tower) {
    box(0,top-.68,0,.14,1.36,.14,brass);
    for(let j=0;j<6;j++) {
      const size=.64-j*.079;
      box(0,top-1.19+j*.17,0,size,.075,size,j%2 ? brass : trim);
    }
  }
  face(b,0);
}
