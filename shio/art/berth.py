"""At the end of the plant the fixed stair and the crane face different approaches.
These steel plates name the same berth. They fit the solid silhouette underneath.
No new obstacle, lamp, actor or audio cue is introduced."""
group('09 Hoist and crane rails')
plate(7.57,27.06,.946,2.46,.58,'桟 橋　→',1,1)
plate(-6.081,35.6,1.282,2.216,.47,'桟 橋　→',1,1)
for y in (26.11,28.01):
    for z in (.746,1.15):
        pipe((7.604,y,z),(7.612,y,z),.023,ea,6)
for y in (34.67,36.53):
    for z in (1.107,1.448):
        pipe((-6.046,y,z),(-6.034,y,z),.016,steel,6)
