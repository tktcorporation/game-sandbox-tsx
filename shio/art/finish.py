"""The non-solid layer. The body of each interactable is defined in layout.py."""
import itertools
ox='252c32'
ea='a9b0a7'
copper='ae6339'
gold='e0a137'
pale='b5b4a9'
wine='7a3736'
deck='315a68'
ink='122430'
light='ffcc79'
cool='384950'

def face(x,y,z,w,h,word,axis=0,style=0):
    sign(x,y,z,w,h,word,axis,style)

def plate(x,y,z,w,h,word,axis=0,style=0):
    box(x,y,z-h/2,.055 if axis%2 else w+.065,w+.065 if axis%2 else .055,h+.06,ink)
    face(x+[0,.033,0,-.033][axis],y+[-.033,0,.033,0][axis],z,w,h,word,axis,style)
def caged(x,y,z,r=.2):
    post(x,y,z,.15,r,light,10,'lit')
    post(x,y,z+.15,.15,r*1.35,dk,12,'steel',r*.68)
    for i in [0,pi/2,pi,pi*1.5]:
        post(x+cos(i)*r,y+sin(i)*r,z,.17,.014,ox,4)
    post(x,y,z-.025,.028,r*1.03,black,10)
    meta['lights'].append([x,y,z-.1])
def cable(ctrl,r=.029,col=black):
    for a,b in zip(ctrl,ctrl[1:]):pipe(a,b,r,col,6)
def bolt(x,y,z,c=ea):
    pipe((x,y,z),(x,y-.045,z),.032,c,6)
def bands(x,y,z,w,h):
    box(x,y,z,w,.024,h,ox)
    n=round(w/.34)
    for j in range(n):
        a=x-w/2+j*w/n
        rect((a,y-.021,z),(a+.18,y-.021,z),(a+.18+h*.46,y-.021,z+h),(a+h*.46,y-.021,z+h),gold)
def clock(x,y,z):
    pipe((x,y,z),(x,y-.23,z),.418,ox,24)
    pipe((x,y-.23,z),(x,y-.253,z),.367,cream,24)
    for j in range(12):
        a=j*pi/6
        beam((x+sin(a)*.258,y-.272,z+cos(a)*.258),(x+sin(a)*.334,y-.272,z+cos(a)*.334),.027,ink)
    for j,l in [(4.8,.19),(9.5,.291)]:
        a=j*pi/6
        beam((x,y-.27,z),(x+sin(a)*l,y-.27,z+cos(a)*l),.033,ink)
def net_on_side(x,y,z,w,h):
    for i in range(4):box(x,y-w*.5+w*(i+.5)/4,z,.07,.065,h,'9da59d')
    for i in range(7):box(x,y,z+h*(i+.5)/7,.073,w,.046,steel)
def fan(x,y,z,r,side=-1):
    def disk(rad,d,col,m='steel'):
        pipe((x,y,z),(x+side*d,y,z),rad,col,18,m)
    disk(r,.077,steel);disk(r*.90,.081,ox)
    for i in range(6):
        a=i*pi/3
        beam((x+side*.084,y,z),(x+side*.084,y+.75*r*cos(a),z+.75*r*sin(a)),.142,cool,.032)
    disk(r*.22,.11,'788689')
    for j in range(9):
        t=(j-4)*r*.19
        w=2*sqrt(r*r*.89-t*t)
        box(x+side*.115,y,z+t,.018,w,.012,ea)
        box(x+side*.116,y+t,z,.018,.012,w,ea)
def rack(x,y,w,d,z,h):
    # Brims and handles of stacked, coloured moulded fish totes.
    n=max(1,round(h/.48))
    for i in range(n):
        ht=h/n;lo=z+i*ht
        c=pick(['216387','17526a','296b93','216d8b','517b90'])
        for end in [-1,1]:
            b=y+end*(d/2+.02)
            box(x,b,lo+.025,w+.018,.05,ht-.054,c)
            box(x,b,lo+ht-.058,w+.084,.11,.063,'437e98')
            for j in range(max(1,round(w/1.2))):
                u=x-w/2+w*(j+.5)/max(1,round(w/1.2))
                box(u,b+end*.037,lo+ht-.144,.263,.024,.082,'102532')
                box(u-.335,b+end*.039,lo+.085,.116,.023,.144,cream)
            b=x+end*(w/2+.02)
            box(b,y,lo+.018,.05,d+.017,ht-.037,c)
            box(b,y,lo+ht-.058,.109,d+.08,.063,'407e99')
            for j in range(max(1,round(d/1.2))):
                u=y-d/2+d*(j+.5)/max(1,round(d/1.2))
                box(b+end*.037,u,lo+ht-.146,.023,.29,.087,ink)
    for dim,edge,nx in [(w,d,True),(d,w,False)]:
        n=max(1,round(dim/1.2))
        for j in range(n+1):
            a=-dim/2+j*dim/n
            for e in [-1,1]:
                X=x+(a if nx else e*(edge/2+.071));Y=y+(e*(edge/2+.071) if nx else a)
                box(X,Y,z,.045,.045,h,'1c4f67')
    box(x,y,z+h+.002,w-.02,d-.02,.008,'153a51')
    for i in [-1,1]:
        box(x+w*.31*i,y,z+h+.01,.043,d+.023,.012,'937537')
def fish(x,y,z,l):
    p=[-.49,-.28,.17,.41,.5];r=[.009,.13,.125,.056,.068]
    for i in range(4):
        pipe((x+p[i]*l,y,z),(x+p[i+1]*l,y,z),l*r[i],pick(['647b8c','b0b9ba','7b8785']),6,'steel',r[i+1]*l)
    for d in [-1,1]:
        beam((x+.43*l,y,z),(x+.60*l,y+d*l*.1,z),.056,steel,.027)
    post(x-.31*l,y,z+.112*l,.019,.021,ox,6)
def stall(x,y,w,d,z,h):
    t=z+h
    for edge in [-1,1]:
        v=y+edge*d*.5
        box(x,v,t-.19,w+.122,.104,.23,'5b6c71')
        box(x,v,t+.015,w+.152,.13,.046,'b8bbb4')
        box(x,v,z+.045,w+.04,.107,.142,'3c494b')
        box(x+edge*w*.5,y,t-.18,.12,d,.244,pale)
        box(x+edge*w*.5,y,t-.06,.155,d,.065,'777c75')
        for i in range(5):
            u=x+(i*.25-.5)*w
            box(u,v,z+.09,.1,.14,h-.123,'637276')
            bolt(u,v-.063,t-.13)
    box(x,y,z+.17,w+.058,d+.061,h*.45,'3d5156')
    # baths of crushed ice with a few remaining fish
    for j in range(26):
        u=rand(-.39,.39)*w;v=rand(-.39,.39)*d
        if (x==-10.5 and u>1.24) or (x>20 and v>.19):continue
        box(x+u,y+v,t+.004,rand(.082,.185),.093,rand(.035,.133),pick(['b6cfcd','f0f4e9','96b3c4']),'stone',ang=rand(-1,1))
    for i in range(4):fish(x-w*.17,y+(i-1.5)*d*.22,t+.076,rand(.57,.82))
def container(x,y,w,d,z,h,col):
    for s in [-1,1]:
        for j in range(round(w/.28)):
            box(x-w/2+.12+j*.28,y+s*d/2,z+.07,.105,.079,h-.14,col)
        for j in range(round(d/.26)):
            box(x+s*w/2,y-d/2+.08+j*.26,z+.07,.083,.114,h-.14,col)
        for u in [-1,1]:box(x+u*w/2,y+s*d/2,z,.14,.17,h,steel)
        for t in [z+.019,z+h-.116]:
            box(x,y+s*d/2,t,w+.16,.132,.1,cool)
            box(x+s*w/2,y,t,.163,d,.1,cool)
    for j in [-1,1]:
        post(x+j*.3*w,y-d/2-.076,z+.04,h-.07,.035,pale)
        box(x+j*.3*w,y-d/2-.105,z+h*.45,.41,.06,.06,pale)
def cooler(x,y,w,d,z,h):
    for side in [-1,1]:
        a=x+side*w*.5
        box(a,y,z+.17,.11,d-.12,h-.33,'7b8b8e')
        for dy in [-.233,.233]:
            fan(a+side*.045,y+dy*d,z+h*.62,min(d*.19,.57),side)
        net_on_side(a+side*.052,y,z+.18,d-.26,.45)
        box(x,y+d*side*.5,z+.18,w-.23,.03,h-.47,cool)
        for j in range(13):box(x,y+side*(d*.5+.056),z+.22+j*(h-.54)/13,w-.24,.082,.037,ea)
        box(x+side*(w/2-.16),y,z,.18,d+.12,.2,ox)
    for j in [-1,1]:
        a=x+j*.23*w
        post(a,y-.21*d,z+h,.76,.172,pale)
        post(a,y-.21*d,z+h+.64,.18,.217,steel)
        pipe((a,y-.21*d,z+h+.81),(a,y-.21*d-.33,z+h+.81),.175,ea)
    box(x,y,z+h-.145,w+.04,d+.061,.142,'c0c0af')
    bands(x,y-d/2-.124,z+h-.203,w-.18,.169)

def cab(x,y,w,d,z,h,kind):
    if kind=='truck':
        # Produce van backed up to the pedestrian gate
        box(x,y-1.84,.94,w+.09,1.79,1.45,'d3d4c6')
        box(x,y-2.33,1.81,w+.14,.8,.76,'253646','glass')
        box(x,y,2.85,w+.17,d+.12,.19,'dce3e0')
        for side in [-1,1]:
            for off in [-1.72,1.46]:
                q=x+w*.49*side
                pipe((q-side*.13,y+off,.54),(q+side*.23,y+off,.54),.548,ox,18)
                pipe((q+side*.23,y+off,.54),(q+side*.25,y+off,.54),.324,edge,14)
                pipe((q+side*.25,y+off,.54),(q+side*.26,y+off,.54),.152,steel,14)
            for j in range(10):box(x+side*(w/2+.025),y+.38,1.15+j*.169,.068,d*.79,.037,'acbaba')
            box(x+side*(w/2+.062),y+.11,.99,.128,d-.24,.112,steel)
            box(x+side*.75,y+d*.5,.91,1.45,.13,1.91,'d6d4c7')
            post(x+side*.63,y+d*.5+.085,.98,1.72,.041,steel)
            box(x+side*1.26,y+d*.5+.11,.7,.29,.13,.151,'e7552f','lit')
        bands(x,y+d*.5+.15,.42,w,.21)
        plate(x+1.66,y+.7,1.95,2.11,.69,'搬 出 車',1,1)
        lamp(x+1.81,y+.7,2.57,1.36,pi/2)
        caged(x+1,y+1.47,3.17)
    else:
        for s in [-1,1]:
            a=x+s*w/2
            for u in [-1,1]:
                pipe((a-.29*s,y+1.32*u,.511),(a+.105*s,y+1.32*u,.511),.523,ox,16)
                pipe((a+.105*s,y+1.32*u,.511),(a+.134*s,y+1.32*u,.511),.28,ea,12)
            box(a,y,1.25,.128,2.53,1,ox)
            box(a,y,1.56,.145,2.11,.55,cool,'glass')
            box(a,y-1,.95,.21,.24,1.49,ox)
            box(x+s*.83,y-2.3,.03,.14,.23,2.96,ox)
            box(x+s*.83,y-2.54,.07,.227,.72,.091,steel)
        box(x,y-2.2,1.04,w,.13,.92,ox)
        box(x,y-2.14,1.39,w-.55,.38,.7,cool,'glass')
        box(x,y,2.26,w+.21,3.19,.161,ink)
        caged(x+.68,y,2.48,.1)

group('06 Landing equipment')
for n,(x0,x1,y0,y1,z0,z1,kind) in enumerate(meta['colliders']):
    x=(x0+x1)/2;y=(y0+y1)/2;w=x1-x0;d=y1-y0;h=z1-z0
    if kind=='basket':
        if desk and n==stack_index:group('16 Radio stack')
        rack(x,y,w,d,z0,h)
        if desk and n==stack_index:group('06 Landing equipment')
    if kind=='cargo':container(x,y,w,d,z0,h,pick([ocean,copper,red]))
    if kind=='stall':stall(x,y,w,d,z0,h)
    if kind=='cooler':cooler(x,y,w,d,z0,h)
    if kind in ['lift','truck']:cab(x,y,w,d,z0,h,kind)
    if kind=='ice':
        for f in range(1,int(h/.41)+1):box(x,y,z0+.394*f,w+.042,d+.05,.044,'697c86')
        for s in [-1,1]:box(x+s*w*.323,y,z0,.09,d+.081,h+.037,blue)
    if kind=='console':
        for j in range(5):
            u=x+w*((j+.5)/5-.5)
            box(u,y-d/2,z0+.16,w/5-.06,.065,h-.27,'587376')
            box(u,y-d/2-.05,z0+h-.32,.223,.071,.051,ox)
            box(u,y+d/2+.03,z0+.16,w/5-.06,.077,h-.27,'749293')
        box(x,y,z1-.084,w+.086,d+.08,.09,ea)
        for s in [-1,1]:post(x+s*(w/2-.09),y+.48,z1,.35,.05,ox)
# Market structure. Note the edge of the canopy repeats in the overhead and the ground.
group('07 Auction roof')
for x in [-24.89,-21.6,-18.2,-14.6,-12,-9,-6,-4.08]:
    box(x,16,6.065,.22,29,.244,'354047')
    box(x,16,6.053,.32,29,.05,'77817e')
for x in [-24,-14.6,-5.1]:
    for y in [3,10.8,19.1,28.7]:
        box(x,y,1.061,.64,.64,.105,'b2ab96')
        for s in [-1,1]:
            box(x+s*.165,y,1.16,.049,.425,4.935,'47505a')
            for j in range(2):bolt(x+s*.221,y-.33,.22+j*.53)
            beam((x,y,4.11),(x,y+s*1.4,6.14),.105,rust,.13)
        box(x,y,3.72,.495,.481,.115,ox)
        if x==-5.1:
            box(x+.3,y,1.73,.061,.459,1.08,'d49a31')
            box(x+.31,y,2.08,.08,.46,.14,ox)
            box(x+.31,y,1.73,.08,.46,.14,ox)
            box(x,y-.22,2.47,.14,.096,.81,pale)
            if y!=3:
                plate(x+.22,y,3.04,.47,.65,str(int(y/8)+1),1)
            caged(x-.12,y-.34,4.15,.135)
for y in [2.1,6.6,11,15,19.2,24.5,29.1]:
    box(-14.6,y,5.72,20,.17,.322,'545657')
    for i in range(7):
        l=-24.33+2.83*i
        beam((l,y,5.75),(l+1.45,y,6.24),.082,copper)
        beam((l+1.45,y,6.24),(l+2.83,y,5.75),.082,copper)
    for x in [-19.2,-10.8,-5.45]:
        post(x,y,4.53,1.29,.024,ox,5)
        lamp(x,y,4.45,1.8 if x<-6 else 1.26,0 if x<-6 else pi/2)
    wires((-24,y,5.18),(-5,y,5.18),.5,ink,.021)
for x in [-24,-14.6,-4.22]:
    pipe((x,1.59,6.27),(x,30.3,6.27),.122,'63665f')
for y in [2.3,9.8,17.6,25.2]:
    pipe((-4.83,y,6.3),(-4.83,y,.31),.069,'595b58')
    for k in [1.16,2.56,4.6,5.63]:post(-4.83,y,k,.073,.087,ea)
for y in [1.64,4.17,9.45,14.65,20,24.88,30.18]:
    box(-4.069,y,4.55,.044,.094,1.87,steel)
for z in [4.5,6.27]:box(-4.097,15.92,z,.23,28.9,.089,ea)
face(-4.069,6.62,5.42,5.3,1.37,'競 り 場',1,2)
face(-4.069,18.57,5.46,5.35,1.17,'汐 見 漁 協',1,2)
face(-11.89,1.486,5.35,6.42,1.31,'汐見魚市場',0,2)
clock(-5.21,2.69,3.26)
plate(-9.77,9.11,.72,1.43,.31,'A 04　活 魚')
for y in [6,11.3,23.1,26.9]:
    window(-23.72,y,1.82,3.9,1.66,True,5,lit=(y==6))
for j in range(4):
    x=-23.21+1.81*j
    box(x,28.29,2.1,1.77,.076,2.22,pick([ocean,ox,'b78848']))
    face(x,28.21,3.22,1.63,1.57,['汐','見','水','産'][j],0,2)
# Hoses on the columns
for x,y in [(-5.1,3),(-14.6,19.1),(-24,10.8)]:
    for j in range(3):
        cable([(x+.302*sin(i*pi/7),y-.352-.054*j,1.39+.48*cos(i*pi/7)) for i in range(15)],.035,'2a635a')
    cable([(x+.17,y-.389,1.63),(x+.32,y-.46,.72),(x+.36,y-.381,.047),(x+.92,y-.33,.044)],.041,'31746a')
group('08 Ice plant mechanics')
for x,y,axis in [(11.2,2.92,False),(17.9,2.92,False),(23.72,8,True),(23.72,18,True),(11.91,26.05,False)]:
    window(x,y,4.21,4.8,1.92,axis,n=5,lit=x in [17.9,11.91])
for y in [3.12,5.04,11.44,16.94,21,25.86]:
    box(8.097,y,3.11,.12,.1,4.28,steel)
    if y<11.5 or y>17:
        box(8.097,y,.09,.11,.106,2.96,'6f7475')
for y in [4.5,7.46,10.12]:
    window(8,y,6.35,2.57,.82,True,3,y==7.46)
plates=[(8.01,7.57,5.05,5.05,1.33,'製 氷 所',3,3),
        (14.32,2.92,2.69,5.67,1.09,'汐 見 冷 蔵',0,3),
        (13.32,26.061,2.22,5.18,1,'製 氷 所',2,3)]
for marks in plates:face(*marks)
for z,c in [(6.95,steel),(3.12,pale),(.5,blue)]:
    for y1,y2 in ([(3,12.97),(17.1,26)] if z<1 else [(3,26)]):
        box(8.02,(y1+y2)/2,z,.16,y2-y1,.139,c)
    box(15.75,2.94,z,15.6,.13,.115,c)
for y in [3.23,10.78,25.53]:
    pipe((7.887,y,.16),(7.887,y,7.53),.115,pale)
    for z in [.43,1.88,3.44,4.38]:post(7.887,y,z,.096,.157,'565a53')
    cable([(7.88,y,.22),(7.94,y,.15),(8.11,y,.15)],.121,steel)
for y in [4,10.94,19,24.66]:
    box(7.841,y,4,.68,.196,.13,steel)
    caged(7.52,y,3.72,.178)
for x in [10,14,18,22]:
    beam((x,3.3,7.13),(x,25.69,7.13),.17,steel,.28)
    for y in [6.4,14,22.6]:
        lamp(x,y,6.96,2.2)
        if x<15:lamp(x,y,2.81,1.9)
for y in [4.44,14,21]:
    pipe((8.4,y,6.91),(23.5,y,6.91),.073,red)
    box(23.33,y,2.92,.12,.36,4.39,steel)
for x in [9.22,14.91]:
    pipe((x,3.25,2.68),(x,25.69,2.68),.126,steel)
    for y in range(5,24,3):box(x,y,2.6,.4,.22,.32,ox)
for y in [12.05,22.38]:
    plate(8.03,y,2.32,1.66,.51,'←　保冷庫' if y<16 else '製氷　02',3,4)
for y in [3,31]:
    for s in [-1,1]:
        x=6.35+s*1.16
        post(x,y,.031,.96,.078,railgold,8)
        for z in [.12,.41,.69]:post(x,y,z,.076,.08,ox,8)
        post(x,y,.966,.061,.078,ea)
for y,sgn in [(3,1),(31,-1)]:
    for j in range(18):
        box(6.35,y+sgn*(j+.072)/3,(j+1)*3.2/18-.018,2.29,.064,.024,railgold)
for y in [9,25]:
    box(6.6,y,2.71,3.04,.217,.25,steel)
    post(5.318,y,.014,2.89,.112,steel)
box(5.12,17,2.81,.154,16,.32,railgold)
for y in [13.45,16.5]:
    post(5.21,y,4.19,.12,.072,light,8,'lit')
plate(5.026,15,2.51,2.4,.47,'保冷庫　1F',3,1)
for s in [-1,1]:
    u=12.1+s*1.63
    box(u,7.3,7.6,2.81,5.4,1.5,'8c938d','panel')
    net_on_side(u-1.41,7.32,8.1,4.8,.83)
    for y in [5.97,8.72]:
        post(u,y,9.09,.27,1.14,ox,16)
        post(u,y,9.365,.05,1.01,steel,16)
for i in range(5):
    pipe((16+.244*i,6,7.78),(16+.244*i,22.8,7.78),.108,ea)
for y in [3.37,25.5]:
    box(15,y,7.67,15.3,.115,.153,steel)

group('09 Hoist and crane rails')
cy=35.6
for x in [-6.73,6.73]:
    s=1 if x>0 else -1
    for side in [-1,1]:
        box(x+side*.481,cy,1.66,.084,1.31,7.95,'ba452e')
        beam((x,cy,7.5),(x-s*2.14,cy,9.62),.432,red,.494)
        beam((x,cy,3.34),(x,cy+side*1.73,1.2),.281,'a13d2d',.26)
        box(x,cy+side*.554,1.57,.99,.18,1.3,ox)
        bands(x,cy+side*.67,1.76,.84,.62)
        box(x,cy+side*1.94,.212,1.32,.16,1,red)
        for j in [-1,1]:
            pipe((x-.68,cy+j*1.28,.505),(x+.68,cy+j*1.28,.505),.467,steel,16)
            pipe((x-.69,cy+j*1.28,.505),(x+.69,cy+j*1.28,.505),.24,ox,16)
    for z in [3,7.48,9.4]:
        box(x,cy,z,1.19,1.27,.113,'943826')
    caged(x,cy-1.04,1.62,.129)
    for n in range(5):bolt(x-.37+n*.186,cy-.57,8.25)
    box(x,cy,10.962,1.55,1.96,.216,steel)
box(0,cy,9.47,15.97,1.68,.156,'aa4937')
box(0,cy,10.86,16.13,1.69,.157,'ae4330')
for x in [-7.4,-6.73,-5.8,-2.2,2.2,5.8,6.73,7.4]:box(x,cy,9.55,.126,1.6,1.49,'a5422b')
for j in [-1,1]:
    rail((-7.89,cy+j*.811,11.03),(7.89,cy+j*.811,11.03),.98,'bf6340')
    lamp(j*3.21,cy-.11,9.33,1.27)
    wires((-6.6,cy+j*.85,9.41),(6.6,cy+j*.85,9.41),.53,ox,.034)
# Cabin, access rungs, trolley, cables and forged hook.
box(5.51,cy-1.27,8.32,2.01,1.73,2.94,'ae482e')
window(5.51,cy-2.164,9.13,1.94,1.75,False,3,lit=True)
window(4.463,cy-1.28,9.13,1.58,1.75,True,2)
box(5.51,cy-1.3,11.26,2.36,1.95,.14,cool)
for x in [-7.61,-6.99]:post(x,cy-.95,1.62,10.2,.041,rust)
for i in range(31):beam((-7.61,cy-.95,1.7+i*.321),(-6.99,cy-.95,1.7+i*.321),.042,'bf7655')
box(.38,cy,9.12,2.08,2.31,.41,ox)
for x in [.059,.703]:
    for y in [cy-.31,cy+.31]:post(x,y,6.06,3.24,.033,ox,6)
pipe((.38,cy-.45,6.5),(.38,cy+.45,6.5),.551,gold,12)
box(.38,cy,5.82,.663,.741,.621,'c48224')
cable([(.38,cy,5.89),(.38,cy,5.54),(.73,cy,5.16),(.66,cy,4.81),(.39,cy,4.67),(.063,cy,4.8),(-.056,cy,5.14)],.116,steel)
plate(-3.54,cy-.78,10.19,3.43,.74,'汐見港　03')
plate(-1.7,cy+.77,10.19,2.99,.74,'01　荷役',2)

group('10 Radio and pier')
for x,y,d in [(-22,32.91,0),(-14.56,32.91,0),(-20,46.8,2),(-24.61,41.22,1)]:
    window(x,y,1.78,3.25,1.64,d==1,4,x!=-22)
for y in [35.1,44.1]:window(-11.22,y,1.51,3.17,1.58,True,4,True)
plate(-11.12,39.62,4.17,5.71,1.28,'無 線 室',1,4)
plate(-18.92,32.85,3.93,4.13,.88,'無 線 室',0,4)
for x,y in [(-18.9,32.78),(-11.14,37.31),(-11.14,41.93),(-15.82,46.84)]:
    caged(x,y,3.11)
for x in [-23,-18,-13]:
    for y in [36,42,45]:
        box(x,y,4.71,.073,.073,.38,steel)
        lamp(x,y,4.64,1.52)
# Antenna mast
for z in [5.24,8.23,11.2]:
    for x in [-21.4,-20.2]:
        post(x,45.22,z,3.21,.082,red if z!=8.23 else cream)
        for i in range(2):
            beam((x,45.22,z+i*1.46),(-41.6-x,45.22,z+i*1.46+1.46),.067,steel)
post(-20.8,45.22,12.4,4.31,.082,cream)
for z in [13,14.53,16]:beam((-22.12,45.22,z),(-19.48,45.22,z),.06,red)
for yy in [11.4,39]:
    wires((-20.8,45.22,15.75),(-24,yy,5.69),.81)
for x in [-23,-10,-3.2,.1,6,13.2,18.63,22.3,25.7]:
    post(x,51.65,.024,.63,.166,ox,10)
    post(x,51.65,.634,.059,.241,ea,10)
    for j in range(2):post(x,51.65,.29+.08*j,.042,.194,wood,10)
    if x in [18.63,22.3]:
        post(x,51.65,.657,2.78,.074,seafoam,8)
        caged(x,51.65,3.47,.142)
plate(20.46,51.59,3.22,3.66,.592,'桟 橋　02',0,1)
for y in [1.8,34,45]:
    for x in [-26.74,26.74]:
        rail((x,y,.86),(x,min(51.65,y+7.2),.86),.87,steel)
# Road paint, expansion joints, drain grilles, mooring scuffs
group('11 Markings')
for x in [-2.42,2.46]:
    for y0,y1 in [(-7,4),(4.2,8.9),(9.4,13),(17.85,23.4),(24,28.56),(32.5,34.95)]:
        box(x,(y0+y1)/2,.005,.111,y1-y0,.006,'d1cdb7','paint')
    for y in [14,15,16,17,29.2,30.2,31.2]:
        box(x,y,.005,.111,.5,.005,pale,'paint')
for x in [-4.1,4.43]:
    for seg in [[-6,2],[4,8],[21,25],[28.22,31]]:
        y1,y2=seg
        box(x,(y1+y2)/2,.013,.35,y2-y1,.004,'273138','paint')
        for i in range(round((y2-y1)*6)):
            box(x,y1+i*.166,.018,.336,.047,.009,'818688')
for x in [-15.67,-9.4,9.8,18.05]:
    for i in range(12):box(x,32+i*1.42,.018,.096,.811,.005,cream,'paint')
for i in range(4):
    x=-1.91+i*1.28
    box(x,29.39,.018,.72,1.78,.013,'bebdaa','paint')
for x,y in [(-1.1,.7),(.84,19.5),(-14.11,16.44),(15.29,35.31),(-7.59,36.51)]:
    post(x,y,.004,.012,.465,steel,28)
    post(x,y,.018,.011,.42,ox,28)
    for i in range(10):
        t=(i-4.5)*.077
        box(x,y+t,.032,2*sqrt(.153-t*t),.027,.009,'73797c')
for x in [-6.73,6.73]:
    for j in [-1,1]:box(x+j*.146,37.67,.011,.078,23.3,.022,steel)
for i in range(52):
    box(i-25.5,51.33,.014,.64,.331,.026,ox if i%2==0 else gold,'paint',ang=.22)
for i in range(190):
    x=rand(-26.5,26.5);y=rand(-7.8,51.5)
    if abs(x)<2.3 and y>5:continue
    a=rand(.021,.133)
    box(x,y,rand(.012,.026),a,.67*a,rand(.003,.017),pick([wood,cream,ea,'715043',ox]),'stone',ang=rand(-3,3))
# End walls behind the start
group('12 Truck depot')
for x in [8.1,12.2,16.4,20.6]:
    box(x,-3.773,.13,3.74,.05,3.92,'647579')
    for i in range(16):box(x,-3.73,.15+.24*i,3.71,.043,.044,'465969')
    box(x,-3.47,4.18,4,.74,.15,ox)
    lamp(x,-3.52,4.05,1.11)
for x in [-21,-16,-11.5]:window(x,-5.08,1.67,3.64,1.51,False,4,True)
plate(-12.83,-5.02,3.44,7.6,.95,'車 輌 出 口',2,1)
plate(.13,-7.77,1.79,6.8,1.22,'←　製氷所　　　競り場　→',2)
for x in [-25.73,-3.8,5.1,26.3]:
    post(x,-7.4,0,9.68,.163,'7e827d',10)
    for h in [8.2,9.07]:
        box(x,-7.43,h,2.28,.16,.088,ox)
        for offset in [-.88,.88]:post(x+offset,-7.4,h,.237,.084,cream)
    if x>0:box(x,-7.48,6.69,.873,.543,1.1,steel)
for a,b in [(-25.73,-3.8),(-3.8,5.1),(5.1,26.3)]:
    for z in [8.23,9.13]:
        for offset in [-.88,.88]:wires((a+offset,-7.4,z),(b+offset,-7.4,z),.68)
for x in [-29,30]:
    for j in range(6):
        w=rand(8,11);d=rand(6,10);y=rand(-4,30);h=rand(4,12)
        X=x+(w*.5+j//2*6)*(1 if x>0 else -1)
        box(X,y,-1,w,d,h+1,pick([pale,cool,deck,roof,'957363']),'panel')
        box(X,y,h,w+.51,d+.52,.25,steel)
        for z in [h-2.3,h-5.5]:
            if z>0:window(X+(w*.5+.12)*(-1 if x>0 else 1),y,z,d*.7,1.48,True,6,j==2)
for j in range(8):
    x=-33+9.2*j;h=rand(3.2,12)
    box(x,-18,-1,9.11,11,h+1,pick([deck,cream,'81776b',cool]),'panel')
    window(x,-12.42,h-2.6,7.41,1.35,False,5,j%2==0)
    box(x,-18,h,9.6,11.42,.22,steel)

assemble('bay.py')
assemble('interiors.py')

if 'no-yard' not in args:assemble('yard.py')
if 'no-berth' not in args:assemble('berth.py')
