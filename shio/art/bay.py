"""Beyond the playable quayside. Real geometry mirrored in the sea."""
group('13 Harbour')
def vessel(x,y,s,col):
    # waterline -1.12. Bow to the left. Loft the hull in cross sections.
    def pt(a,b,h):return (x+s*a,y+s*b,-1.16+s*h)
    def cabin(a,b,h,w,d,t,color,kind='steel'):box(*pt(a,b,h),w*s,d*s,t*s,color,kind)
    sections=[(-10.2,.07,2.9),(-8,1.44,2.43),(-4.1,2.39,1.96),(.6,2.64,1.71),(6.94,2.4,1.57),(9.6,2.12,1.66)]
    for a,b in zip(sections,sections[1:]):
        for side in [-1,1]:
            def at(t,f,dz):
                return pt(t[0],t[1]*side*f,t[2]+dz)
            def keel(t):
                return pt(t[0],t[1]*side*.77,-.4)
            for i,j,m,n,c in [(0,-.14,1,.99,ox),(-.14,-.32,.99,.985,cream),(-.32,-.5,.985,.933,col)]:
                rect(at(a,m,i),at(b,m,i),at(b,n,j),at(a,n,j),c)
            rect(at(a,.933,-.5),at(b,.933,-.5),keel(b),keel(a),cream)
            beam(at(a,1,0),at(b,1,0),.09*s,col)
            beam(at(a,1,.53),at(b,1,.53),.043*s,ea)
            beam(at(a,1,0),at(a,1,.53),.05*s,ea)
        rect(at(a,-1,0),at(b,-1,0),at(b,1,0),at(a,1,0),steel)
    cabin(9.6,0,-.2,.15,4.3,1.82,cream)
    cabin(3.68,0,1.69,6.2,3.9,1.7,cream)
    cabin(2.88,0,3.32,4.11,3.57,1.54,cream)
    for j in range(5):
        cabin(1.24+.82*j,0,3.87,.71,3.65,.81,deck,'glass')
        cabin(1.6+j,0,2.35,.74,3.96,.68,cool,'glass')
    cabin(2.9,0,4.88,4.81,3.99,.119,ox)
    for j in [-2.85,5.24]:
        top=10.9 if j<0 else 9.5
        pipe(pt(j,0,1.55),pt(j,0,top),.085*s,cream,8)
        beam(pt(j-2,0,top-1.41),pt(j+2,0,top-1.41),.12*s,red)
        for i in [-1,1]:
            wires(pt(j+i*3.15,0,1.65),pt(j,0,top),.37*s,ox,.023*s)
            wires(pt(j+1,1.83*i,1.85),pt(j,0,top),.23*s,steel,.03*s)
        if j<0:
            beam(pt(j,0,2.22),pt(-8.1,0,8.78),.181*s,gold)
            wires(pt(-8.1,0,8.78),pt(j,0,top),.35*s,ox,.04*s)
            wires(pt(-8.1,0,8.78),pt(-8.1,0,3.26),.05*s,ox,.028*s)
    for i in range(5):
        X=-3.41+i*2.36
        pipe(pt(X,-2.48,1.32),pt(X,-2.72,1.32),.41*s,ox,15)
        pipe(pt(X,-2.73,1.32),pt(X,-2.76,1.32),.192*s,cool,12)
        beam(pt(X,-2.52,1.56),pt(X,-2.52,2.12),.048*s,wood)
    wires(pt(-2.86,0,10.26),pt(5.25,0,9.21),.39*s,steel,.032*s)
    for i in range(7):
        u=-1.83+i*1.09
        v=9.92-.126*i-.39*sin(i*pi/7)
        mesh([pt(u,0,v),pt(u+.58,0,v-.08),pt(u+.29,0,v-.82)],[(0,1,2)],pick([cream,red,blue,gold]))
vessel(-10.16,60,.897,ocean)
vessel(21.1,56.8,.74,red)
vessel(-38.43,50.1,.93,red)
vessel(45,71,.81,ocean)
for u in [-1,1]:
    wires((20.4+u*1.66,51.74,.56),(21.1+u*3.9,54.87,.21),.3,rust,.062)
# Navigation pier with a working beacon on the far side of the basin.
box(61,115,-2,78,4.8,2.8,'58585a','stone')
post(25,115,.64,1.78,3.28,base,18,'stone')
post(25,115,2.41,5.2,2.3,red,18,'steel',1.89)
post(25,115,7.57,2.8,1.9,cream,18,'steel',1.69)
post(25,115,10.37,2.42,1.69,red,18,'steel',1.55)
post(25,115,12.72,.41,2.24,ox,18)
post(25,115,13.13,2.08,1.17,deck,16,'glass')
post(25,115,15.17,1.25,1.76,red,18,'steel',.26)
post(25,115,16.38,1.55,.087,ox,6)
for i in range(12):
    t=i*pi/6;b=(i+1)*pi/6
    post(25+cos(t)*2,115+sin(t)*2,13.15,.82,.05,ox)
    beam((25+cos(t)*2,115+sin(t)*2,14),(25+cos(b)*2,115+sin(b)*2,14),.055,ox)
for i in range(10):
    a=i*2*pi/10
    post(25+3.69*sin(a),115+3.12*cos(a),-1,rand(1,2.5),1.16,'575657',6,'stone',.78)
# Rock silhouettes recede into atmospheric perspective beyond the boats.
for k in range(3):
    rr=147+k*52
    pts=[]
    for i in range(264):
        a=i*pi/132;dist=rr+3*cos(i*.32)+rand(-2,2)
        h=((6.8+4*k)+5*sin(a*11+2.16*k)+6*sin(a*5-2*k)+1.71*cos(a*34+.5*k)+rand(-1.51,.77))
        h*=.29+.71*min(1,abs(math.atan2(sin(a-.13),cos(a-.13)))*4)
        pts.append((cos(a-pi/2)*dist,20-sin(a-pi/2)*dist,max(1,h)*(1+k*.44)))
    for a,b in zip(pts,pts[1:]+[pts[0]]):
        rect((a[0],a[1],-2),(b[0],b[1],-2),b,a,['334257','536177','687386'][k],'island')
