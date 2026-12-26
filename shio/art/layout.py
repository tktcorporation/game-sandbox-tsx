"""Solids, routing and use points. Identical in study and shipping builds."""
ocean='235367'
railgold='df9226'
red='bd4223'
chalk='d9d8c8'
base='4d5659'
seafoam='55baa7'
blue='247c9d'
hull='364a50'
roof='273b46'

def cover(x,y,w,d,h,kind,col=blue,z=0):
    box(x,y,z,w,d,h,col,'steel',kind)

def barrier(x1,y1,x2,y2,z,h=1.02):
    rail((x1,y1,z),(x2,y2,z),h,railgold)
    hit((x1+x2)*.5,(y1+y2)*.5,z,max(.075,abs(x2-x1)),max(.075,abs(y2-y1)),h,'rail')

def stairs(x,y,dir):
    # Closed risers are physical and stop shots. A sloped floor smooths the steps.
    for i in range(18):
        t=(i+.5)/18
        top=3.2*(i+1)/18
        box(x,y+dir*6*t,0,2.32,.335,top-.06,'4e4b41')
        box(x,y+dir*6*t,top-.06,2.38,.335,.06,'b9914a')
    y0,y1=sorted([y,y+dir*6])
    meta['ramps'].append([x-1.16,x+1.16,y0,y1,0 if dir>0 else 3.2,3.2 if dir>0 else 0])
    for side in [-1,1]:
        xs=x+1.16*side
        a=(xs,y,0);b=(xs,y+dir*6,3.2)
        rail(a,b,1,railgold)
        beam(a,b,.14,railgold,.26)
        for i in range(10):
            hit(xs,y+dir*(i+.5)*.6,0,.091,.605,1+(i+.52)*.32,'rail')

group('01 Quay')
box(0,22,-1.81,54.4,60.15,1.81,'757780','road')
# Perimeter. Gate and berth are usable from the dry side.
for s in [-1,1]:
    box(s*27,22,0,.32,60,.8,base,'stone',True)
box(0,-7.99,0,54,.25,2.65,base,'stone',True)
box(0,51.92,0,54,.3,.39,steel,'stone',True)
for x1,x2 in [(-27,-21),(-12,-5),(3,8),(15,20)]:
    box((x1+x2)/2,51.28,0,x2-x1,.58,.68,con,'stone',True)
# Booth and cold storage wall shelter the approach
cube(-24,-7.94,0,-6.7,-5.2,4.2,roof,'panel')
cube(5.6,-7.9,0,25,-3.8,4.6,'638184','panel')
cover(-5.8,-1.6,1.65,3.4,1.65,'basket')
cover(7,-.7,2.4,2.2,1.12,'basket')
# Truck to leave by land
cover(-24,-1.65,3.05,6.0,3,'truck','e3d8bd')
cover(-18.3,3.5,2.4,1.36,1.64,'basket')
cover(-11.9,1.4,3.2,1.46,1.2,'basket')

group('02 Auction shed')
box(-14.5,16,6.3,21.3,29,.26,'4d5358','steel',True)
# Dark fascia on the open sides
box(-4.2,16,4.57,.22,28.85,1.78,ocean,'panel',True)
box(-14.5,1.63,4.56,20.5,.24,1.82,ocean,'panel',True)
for x in [-5.1,-14.6,-24]:
    for y in [3,10.8,19.1,28.7]:
        box(x,y,0,.64,.64,1.07,'8b8981','stone')
        box(x,y,1,.31,.31,5.3,'38515c')
        hit(x,y,0,.54,.54,6.32,'pillar')
cube(-24.22,3,0,-23.85,15,5.3,ocean,'panel')
cube(-24.22,20.8,0,-23.85,29,5.3,ocean,'panel')
cube(-24,28.6,0,-16.4,29,5.7,roof,'panel')
# Four islands mark different edges, not parallel waist-high corridors.
cover(-10.5,10.2,5.2,1.9,1,'stall','92a1a5')
cover(-18.5,9.1,2.5,4,1.43,'basket')
cover(-20,19.2,5.2,1.75,1.05,'stall','889da0')
cover(-11.2,17.2,2.67,3.8,2.18,'basket')
cover(-6.9,21.3,3,1.3,.94,'stall','909ba1')
cover(-16.7,24.7,3.6,1.86,1.62,'basket')
cover(-8.4,27.1,2.23,3.26,1.32,'basket')
cover(-3.7,15,2.05,3.15,1.69,'basket')
cover(-3.15,25.1,1.6,1.9,1.13,'basket')

group('03 Ice plant')
# Right-hand ice plant, ground level crossed by a broad service aisle
stairs(6.35,3,1)
stairs(6.35,31,-1)
cube(5.15,9,2.93,8.3,25,3.2,'6d7775','steel')
for y1,y2 in [(9,13.45),(16.5,25)]:
    barrier(5.21,y1,5.21,y2,3.2)
if compare:barrier(5.21,13.45,5.21,16.5,3.2)
# Alternate drop, machine banks and the wall form a pocket below the rail gap.
for y in [10.1,19.5,23.3]:
    box(5.35,y,0,.28,.28,3,'b47622','steel',True)
cover(3.93,11.9,1.96,3.62,2.02,'cooler','a0a7a5')
cover(4.08,18.62,1.72,2.75,2.13,'cooler','838f92')
cube(8.16,3,0,23.6,3.32,7.4,chalk,'panel')
cube(8.16,3,0,8.5,11.6,7.4,'babeb5','panel')
cube(8.16,11.6,0,8.5,13.55,3.17,chalk,'panel')
cube(8.16,11.6,5.9,8.5,16.63,7.4,chalk,'panel')
cube(8.16,16.63,3.18,8.5,21,7.4,chalk,'panel')
cube(8.16,16.63,0,8.5,26,3.17,chalk,'panel')
cube(8.16,21,5.9,8.5,23.8,7.4,chalk,'panel')
cube(8.16,23.8,3.16,8.5,26,7.4,chalk,'panel')
cube(8.44,3.3,2.93,16.55,25.8,3.2,steel,'steel')
cube(23.35,3,0,23.65,18.3,7.4,chalk,'panel')
cube(23.35,22,0,23.65,26,7.4,chalk,'panel')
cube(23.35,18.3,3.08,23.65,22,7.4,chalk,'panel')
cube(8.23,25.7,0,17.7,26,7.4,'94acb1','panel')
cube(17.7,25.7,3.16,23.4,26,7.4,'94acb1','panel')
cube(21.6,25.7,0,23.4,26,3.2,'94acb1','panel')
cube(7.6,2.4,7.39,24,26.4,7.62,roof,'steel')
barrier(16.5,3.4,16.5,18.3,3.2)
barrier(16.5,21.7,16.5,25.7,3.2)
cover(12.65,9,4.6,1.5,1.16,'console','2e5c63',3.2)
cover(12,18.6,1.9,2.6,1.55,'basket',blue,3.2)
cover(13.7,20.8,4.1,2.31,1.66,'ice','b4cdd1')
cover(12.7,7.9,2.8,4,1.6,'ice','b4cdd1')
cover(18.5,13.4,2.3,4.85,2.2,'ice','b4cdd1')
cover(21.2,6.9,1.44,2.6,.96,'stall',edge)
# Closed backup chiller
cover(24.94,12.3,2.4,2.85,2,'cooler','95a6aa')

group('04 Crane and shipping lane')
for x in [-6.73,6.73]:
    box(x,35.6,0,1.18,3.85,1.6,'37383b','steel','crane')
    box(x,35.6,1.45,.94,1.13,8.2,red,'steel','crane')
box(0,35.6,9.47,15.8,1.43,1.51,red,'steel',True)
cover(-2.9,39.2,3.72,1.75,1.52,'basket')
cover(2,30.35,2.34,1.65,1.02,'basket')
cover(2.5,44.1,2.6,1.85,1.1,'basket')
cover(10.7,34.8,2.66,4.31,2.24,'lift','d7952b')
cover(18.2,29.64,4.5,2.88,2.62,'cargo','2a6778')
cover(23.87,35.62,3.25,3.05,1.62,'basket')
cover(14,41,4.2,2.55,1.84,'cargo','934236')
cover(22.3,43,2.73,2.68,1.05,'basket')
cover(8.95,46.2,1.8,1.92,1.62,'basket')

group('05 Radio shed')
# A sheltered way in through the back and a more exposed loading gate facing the crane.
cube(-25,33,0,-20.4,33.33,5.1,'326371','panel')
cube(-17.3,33,0,-11.3,33.33,5.1,'326371','panel')
cube(-20.4,33,3.01,-17.3,33.33,5.1,'326371','panel')
cube(-25,33,0,-24.68,46.7,5.1,cream,'panel')
cube(-11.67,33,0,-11.3,37.3,5.1,'316578','panel')
cube(-11.67,42,0,-11.3,46.7,5.1,'316578','panel')
cube(-11.67,37.3,3.3,-11.3,42,5.1,'316578','panel')
cube(-25,46.4,0,-17,46.7,5.1,cream,'panel')
cube(-14.4,46.4,0,-11.3,46.7,5.1,cream,'panel')
cube(-17,46.4,2.8,-14.4,46.7,5.1,cream,'panel')
cube(-25.64,32.22,5.04,-10.4,47.16,5.29,roof,'steel')
cover(-16,38.55,2.4,3.85,1.7,'cargo',ocean)
cover(-21.7,42.5,3.66,1.46,1,'console','296470')
cover(-9.3,44,3,1.5,1.62,'basket')
cover(-21,30.6,2.9,1.85,1.69,'basket')
# One editable stack. Its location drives the hull, visible edges and nav.
if desk:group('16 Radio stack')
stack_index=len(meta['colliders'])
cover(stack_x,31.5,1.76,1.83,1.68,'basket')
if desk:group('05 Radio shed')
meta['cases']=[
 ['manifest','水揚げ台帳',-8.28,9.66,1.01,1,'競り場'],
 ['relay','起動リレー',13.2,9.35,4.37,2,'製氷所 2F'],
 ['pack','冷却セル',21.2,7.48,.973,2,'保冷庫 1F'],
 ['radio','無線基板',-21.1,42.18,1.01,4,'無線室'],
 ['flare','信号弾',-2.56,38.73,1.53,1,'クレーン奥']]
meta['exits']=[['van','搬出車',-22.12,-.56,0],['boat','桟橋',20.42,49.67,0]]
# The furniture below these screens already stops a moving body. A ray above
# the work surface can still hit a monitor. Kept in the greybox as well.
meta['sight']=[]
for x,y,z in [(11.379,8.887,4.374),(-22.966,42.827,1.015)]:
    box(x,y,z+.148,1.143,.281,.72,'122430')
    meta['sight'].append([round(k,4) for k in (x-.5715,x+.5715,y-.1405,y+.1405,z+.148,z+.868)]+['screen'])
