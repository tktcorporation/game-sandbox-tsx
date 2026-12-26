"""Service panels of the loading vehicle and the quayside bogies.

The sight line between these two props carries the traveller from the plant
to the boat. All the new detail sits on the solid hulls. The side facing the
decision point gets real glass seals, rails, a step and a handhold.
"""
group('06 Landing equipment')


def hub(x, y, z, side, radius):
    def axle(u, v, r, color, n=12, a=0, b=0):
        pipe((x+u*side, y+a, z+b), (x+v*side, y+a, z+b), r, color, n)
    axle(0, .014, radius, steel, 16)
    axle(.011, .021, radius*.79, '959379', 16)
    axle(.019, .057, radius*.43, '404443', 12)
    axle(.056, .072, radius*.28, '806e5a')
    for k in range(6):
        a=k*pi/3
        axle(.019, .039, .019, char, 6, radius*.61*sin(a), radius*.61*cos(a))


def service_lift(x, y, width, depth):
    for s in [-1, 1]:
        a=x+s*width/2
        def panel(offset, along, z, thickness, length, height, color):
            box(a+s*offset, y+along, z, thickness, length, height, color)

        # Sliding cab window. A rubber lip separates the two panes.
        panel(.031, 0, 1.17, .098, 2.33, .498, '454d47')
        panel(.065, 0, 1.50, .061, 2.34, .059, 'a99b72')
        panel(.077, .25, 1.547, .037, .044, .602, '222928')
        panel(.09, -.13, 1.49, .04, .31, .05, '353639')
        panel(.111, -.13, 1.50, .015, .212, .029, cream)
        panel(.025, -.04, .51, .084, 1.53, .612, 'b27624')
        panel(.071, -.04, .58, .042, 1.39, .524, 'd5952c')
        panel(.11, -.04, .631, .064, 1.42, .097, 'e5cd93')
        panel(.058, 0, .32, .193, 1.58, .085, ox)
        panel(.114, 0, .385, .132, 1.57, .039, steel)
        for j in range(5):
            panel(.092, .291, .797+j*.046, .02, .437, .021, dk)
        for j in [-1, 1]:
            panel(.049, j*1.33, 1.011, .188, 1.21, .125, '373739')
            panel(.042, j*1.33, 1.125, .18, 1.27, .045, 'e9ae4a')
            panel(.026, j*2.032, .385, .108, .185, .515, '7a5220')
            panel(.062, j*2.032, .679, .055, .151, .117, cream)
            hub(a+.134*s, y+1.32*j, .511, s, .229)
        panel(.037, .967, 1.17, .064, .23, 1.086, '353e40')
        cable([(a+s*t, y+.805, z) for t, z in
               [(.04,1.235),(.16,1.274),(.16,1.873),(.04,1.932)]], .021, edge)
        # Front carriage, piston and hose. Keep the two guide posts open.
        b=x+s*.83
        post(b,y-2.43,.274,1.37,.068,dk)
        post(b,y-2.43,1.643,.998,.034,'a6a499')
        cable([(b,y-2.42,2.64),(b-s*.218,y-2.428,2.38),
               (b-s*.286,y-2.34,1.63),(b-s*.483,y-2.35,.385)],.021,black)
        box(x+s*.982,y-2.301,.746,.249,.083,.208,steel)
        box(x+s*.982,y-2.35,.783,.214,.042,.125,'f6dcaa')
        # Rear lamp and bumper.
        box(x+s*.994,y+depth/2+.013,.82,.398,.083,.293,dk)
        box(x+s*.994,y+depth/2+.049,.866,.31,.056,.184,wine)
        box(x+s*.868,y+depth/2+.048,1.65,.744,.036,.081,cream)
    for z in [.24, .479]:
        box(x,y-2.36,z,1.96,.153,.14,ox)
    box(x,y-2.463,.27,1.421,.059,.417,'ad7724')
    bands(x,y-2.501,.31,1.326,.31)
    beam((x-.117,y-2.345,1.367),(x-.39,y-2.355,1.925),.03,black)
    beam((x-.86,y-2.365,1.785),(x+.35,y-2.365,2.041),.032,black)
    box(x,y+depth/2+.014,.178,width-.045,.135,.234,ox)
    box(x,y+depth/2+.029,1.21,1.21,.131,.785,dk)
    for j in range(8):
        box(x,y+depth/2+.097,1.29+j*.084,1.11,.045,.048,'7d7a66')


for x0,x1,y0,y1,z0,z1,kind in meta['colliders']:
    if kind=='lift':
        service_lift((x0+x1)/2, (y0+y1)/2, x1-x0, y1-y0)
    if kind=='crane' and z0==0:
        x=(x0+x1)/2
        y=(y0+y1)/2
        for side in [-1,1]:
            a=x+side*.59
            for j in [-1,1]:
                hub(x+side*.69, y+j*1.28, .505, side, .185)
                box(a+side*.026, y+j*1.525, 1.041, .065, .527, .476, '68503a')
                for t in [-1,1]:
                    box(a+side*.066, y+j*1.525+t*.1, 1.194, .026, .109, .171, 'ded3ae')
            box(a+side*.027, y, .173, .072, 1.48, .69, ink)
            for j in range(6):
                box(a+side*.073, y, .239+.1*j, .049, 1.317, .049, '655e51')
            box(a+side*.044, y, .948, .113, 3.774, .087, '9d432e')
        for j in [-1,1]:
            box(x, y+j*2.031,.783,1.17,.04,.161,cream)
            box(x, y+j*2.041,.248,.957,.086,.417,ox)
            for s in [-1,1]:
                pipe((x+s*.334,y+j*2.091,.457),(x+s*.334,y+j*2.145,.457),.134,'565b57',10)
