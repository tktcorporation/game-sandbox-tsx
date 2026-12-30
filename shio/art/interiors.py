"""Visible destinations. Stay within the footprints or above player clearance."""
# Cold storage. Three transfer doors with hanging guides, and an older control
# wall over the relay. Cold fittings above as a cue for the passage underneath.
group('14 Cold room')
steelblue='48727f'
for y1,y2 in [(3.42,18.14),(22.17,25.63)]:
    for z,h,c in [(.12,.43,'305764'),(.57,.16,'6295a3'),(2.59,.156,deck),(5.68,.14,steelblue)]:
        box(23.296,(y1+y2)*.5,z,.091,y2-y1,h,c)
for j,y in enumerate([5.84,10.82,15.76]):
    x=23.26
    box(x,y,.02,.11,4.34,3.73,'25404f')
    for s in [-1,1]:
        box(x-.07,y+s*1.014,.05,.09,1.966,3.46,'a3bcc4')
        for h in [.17,2.77]:
            box(x-.14,y+s*1.05,h,.09,1.952,.157,'528196')
        box(x-.13,y+s*.27,1.03,.065,.15,.51,ink)
        box(x-.18,y+s*.27,1.07,.071,.05,.46,steel)
        for k in range(3):box(x-.136,y+s*1.928,.42+1.11*k,.095,.158,.18,steel)
    box(x-.064,y,3.62,.235,4.5,.185,ox)
    plate(23.021,y,3.874,1.73,.446,'保冷　0'+str(j+1),3)
    face(23.109,y-.975,2.087,1.54,1.,'0'+str(j+1),3,3)
    for s in [-1,1]:
        box(x-.17,y+1.683*s,3.493,.14,.326,.13,ea)
    for z in [4.75,5.29]:beam((x-.11,y-2.19,z),(x-.11,y+2.19,z),.145,cool)
for j in range(4):
    x=16.41+1.84*j
    box(x,3.389,.1,1.796,.094,4.77,deck)
    for k in range(8):box(x,3.459,.39+.427*k,1.72,.092,.27,'4f707b')
    box(x,3.456,4.018,1.57,.13,.23,ea)
for y in [5.05,10.01,15,20.02,25.18]:
    for x in [16.98,22.31]:
        post(x,y,6.09,1.23,.068,ox,6)
        box(x,y,6.14,1.41,.17,.125,edge)
    beam((16.48,y,6.27),(23.25,y,6.27),.092,steel)
for i in range(3):
    for a in [17.13,22.18]:
        x=a+(i-1)*.38
        pipe((x,3.2,6.46),(x,25.7,6.46),.157,pale if i!=2 else steelblue,10)
        for y in [5.3,10.45,15.46,20.55,25.2]:pipe((x,y,6.46),(x,y+.14,6.46),.206,steel,9)
for u,v in [(20.14,11.13),(9.76,15.52),(18.08,21.2),(21.1,18.5)]:
    for s in [-1,1]:
        for k in range(5):
            box(u+s*.48,v+.48*(k-2),.014,.069,.276,.008,'ccae47','paint')
for x in [9.1,11.07,13.08,15.1]:
    box(x,3.48,3.36,1.93,.17,2.41,'4a656d')
    box(x,3.604,3.44,1.81,.08,2.22,'879790')
    box(x-.695,3.681,4.29,.095,.08,.36,cool)
    for j in range(9):box(x+.28,3.682,3.62+j*.051,1,.08,.023,'314450')
    for j in range(4):
        box(x+.384-j*.265,3.684,5.18,.164,.051,.102,deck)
        post(x+.33-j*.25,3.724,5.031,.042,.06,red if j<2 else seafoam,7)
    for s in [-1,1]:post(x+s*.32,3.489,5.77,1.62,.084,steel)
for z in [3.45,5.92]:
    pipe((8.63,3.44,z),(8.63,11.53,z),.077,copper)
for y in [4.95,8.24]:
    box(8.577,y,4.16,.184,2.87,1.48,ea)
    for j in range(3):
        fan(8.665,y+.915*(j-1),4.91,.41,1)
plate(12.1,3.629,6.381,4.24,.71,'動 力 制 御 盤',2)
# Desk top sits above the flat collision hull. The usable case is on the right.
def terminal(x,y,z,axis=0):
    side=1 if axis==0 else -1
    box(x,y,z,.831,.529,.061,ox)
    box(x,y,z+.02,.197,.136,.243,steel)
    box(x,y-.144*side,z+.219,1.019,.027,.577,deck,'glass')
    for j in range(13):
        a=(j-6)*.066
        h=.08+.27*(sin(j*34.21)*.5+.5)
        box(x+a,y-.167*side,z+.333,.031,.017,h,'5cb4ac' if j<9 else gold)
    for s in [-1,1]:
        box(x+.41*s,y-.148*side,z+.172,.032,.018,.028,light,'lit')
    box(x,y-.359*side,z+.02,.676,.2,.052,'273034')
    for j in range(4):
        box(x,y-(.30+.04*j)*side,z+.068,.61,.024,.008,pale)
terminal(11.379,8.887,4.374,2)
plate(14.055,9.897,3.902,1.23,.32,'電源　2F',2,4)
# Cut-through at the back of the gallery, hand-painted edges above the short drop.
for y in [18.42,19.11,19.8,20.49,21.18]:
    box(16.42,y,3.202,.17,.408,.018,'eab83c',ang=.24)
for x in [6.21,6.79]:
    for i in range(14):box(x,9.45+1.13*i,3.203,.071,.623,.012,'bf9549')
for i in range(5):box(5.39,13.8+.566*i,3.203,.384,.205,.016,'eab83c',ang=-.32)

group('15 Radio room')
# Faded lower paint, enamel trunking and radio racks along solid wall segments.
for x1,x2 in [(-24.68,-20.4),(-17.3,-11.59)]:
    for z,h,col in [(.016,.22,ox),(.238,1.05,'704633'),(1.288,.095,pale),(3.4,.186,steel)]:
        box((x1+x2)*.5,33.414,z,x2-x1,.097,h,col)
for z in [.138,1.08,2.89,3.1]:
    for y,lo,hi in [(33.54,-20.5,-17.1),(46.23,-17.22,-14.21)]:
        pipe((-24.33,y,z),(lo,y,z),.048,copper,7)
        pipe((hi,y,z),(-11.8,y,z),.048,copper,7)
    pipe((-24.49,34,z),(-24.49,45.94,z),.046,steel)
for y in [33.67,37.01,40.25,43.46,46.02]:
    beam((-24.65,y,4.85),(-11.56,y,4.85),.17,wood,.28)
    wires((-24.59,y,4.71),(-11.69,y,4.71),.45,black)
for row,x in enumerate([-23.68,-22.03,-20.38,-18.73]):
    box(x,46.25,.16,1.527,.29,2.63,ink)
    for i in range(5):
        z=.274+i*.492
        box(x,46.063,z,1.43,.111,.441,pick([dk,'657071','717773',steel]))
        for a in [-1,1]:box(x+.659*a,45.985,z+.068,.038,.081,.297,black)
        for j in range(3):
            u=x-.45+j*.192
            pipe((u,46.01,z+.219),(u,45.914,z+.219),.079,ink,10)
            pipe((u,45.949,z+.219),(u,45.899,z+.219),.053,cool,9)
        box(x+.32,45.993,z+.197,.393,.041,.157,ea if i!=row else gold)
        if i==row:box(x+.32,45.961,z+.239,.257,.028,.036,light,'lit')
    plate(x,46.003,3.487,1.25,.43,['受　信','送　信','電　源','回　線'][row])
    pipe((x,46.181,2.766),(x,46.181,4.964),.074,cool)
for y in [35.12,38.15,43.89]:
    box(-24.565,y,1.4,.147,2.43,1.55,wood)
    box(-24.47,y,1.481,.052,2.281,1.391,'e4d6b8')
    for j in range(6):box(-24.433,y,1.699+j*.165,.014,1.974,.014,pale)
    for j in range(9):box(-24.43,y-.91+j*.222,1.639,.014,.017,1.06,pale)
    for j in range(3):
        a=(j-1)*.62
        box(-24.412,y+a,1.739,.018,.344,rand(.428,.891),pick([cream,saffron,steelblue]))
        box(-24.39,y+a,1.746,.02,.289,.047,red)
terminal(-22.966,42.827,1.015)
box(-20.378,42.79,1.019,.658,.45,.391,steel)
for j in range(7):
    box(-20.6+.068*j,42.557,1.086,.03,.04,.193,ox)
post(-20.187,42.918,1.358,.61,.019,ox)
plate(-21.699,41.665,.683,1.72,.33,'予備回線')
# A line to the roof aerial, and the same cream band on all exterior access frames.
for u,v in [(-20.44,33.1),(-17.24,33.1),(-17.09,46.67),(-14.313,46.67)]:
    box(u,v,.02,.126,.52,2.911,'b28b56')
for y in [37.29,42.03]:box(-11.41,y,.04,.58,.157,3.212,'b28b56')
for j in range(3):
    wires((-20.71+j*.13,45.84,4.43),(-20.71+j*.13,34.01,4.43),.4+j*.18,ox)
