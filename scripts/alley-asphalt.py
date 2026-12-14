"""Generate packed, seamless wet asphalt maps. Optional rebuild with numpy, scipy and Pillow."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image, ImageDraw

rng = np.random.default_rng(6141)
out = Path(__file__).resolve().parent.parent / 'public/alley'
out.mkdir(exist_ok=True)


def noise(n, m, u, v):
    samples = rng.standard_normal((n,m), dtype=np.float32)
    return map_coordinates(samples, [u*n,v*m], order=1, mode='grid-wrap')


def save(name, *fields):
    rgb = np.clip(np.stack(fields,axis=-1)*255,0,255).astype('uint8')
    Image.fromarray(rgb).save(out / name, quality=94, method=6)


# Aggregate and chipped asphalt. One tile spans 1.66 m, resolution ~1.62 mm.
n = 1024
u,v = np.mgrid[:n,:n].astype('float32') / n
uneven = sum(noise(k,k,u,v)*a for k,a in [(6,.15),(19,.23),(70,.34)])
coarse = noise(237,237,u,v)
sand = rng.standard_normal((n,n), dtype=np.float32)
aggregate = np.tanh(1.52*coarse + .27*sand + .16*uneven)
surface = aggregate + .37*sand + .5*uneven
height = gaussian_filter(surface,.52, mode='wrap')
dx,dz = [(np.roll(height,1,axis)-np.roll(height,-1,axis))*.24 for axis in (1,0)]
save("chip.webp", .51 + .164*surface + .07*uneven + .23*np.maximum(coarse-1.2,0), .5+dx, .5+dz)

# Long laid surface, with ruts, patches and branching frost fractures.
h,w = 4096,512
u,v = np.mgrid[:h,:w].astype('float32')
u/=h
v/=w
x = (v-.5)*4.16
y = u*33.28
wander = x + .055*noise(8,1,u,v)
rut = np.exp(-((abs(wander)-.71)/.28)**2)
edge = np.exp(-((abs(x)-1.94)/.16)**2)
base = sum(noise(k*8,k,u,v)*a for k,a in [(2,.48),(4,.32),(9,.23),(19,.16),(44,.1),(106,.067),(215,.04)])
water = .47 + .28*base + .086*rut + .09*edge
dirt = .61 - .1*rut - .16*edge + .13*noise(40,7,u,v) + .05*base
cracks = Image.new("L",(w*2,h*2))
pen = ImageDraw.Draw(cracks)


def crack(pos,theta,length,width):
    # Meander with a mean bearing; the finer fractures start at a primary crack.
    direction = theta
    for i in range(length):
        direction += .16*(theta-direction) + rng.normal()*.42
        to = pos + rng.uniform(2,10)*np.array([np.cos(direction),np.sin(direction)])
        for wrap in [-h*2,0,h*2]:
            pen.line((pos[0],pos[1]+wrap,to[0],to[1]+wrap),fill=255,width=width)
        if width>=3 and rng.random()<.058:
            crack(to,direction+rng.choice([-1,1])*rng.uniform(.68,1.46),rng.integers(9,68),width-2)
        pos = to


for i in range(37):
    crack(rng.uniform(size=2)*[w*2,h*2],rng.uniform(0,6.28),rng.integers(42,205),rng.integers(2,5))
fissures = np.array(cracks.resize((w,h),Image.Resampling.LANCZOS),dtype=np.float32)/255
dirt -= .38*fissures+.33*gaussian_filter(fissures,1.3)
# subtle repair seams, cut longitudinally
seam = abs(wander+1.29+.012*noise(152,1,u,v))
dirt -= .073*(seam<.17)+.22*(abs(seam-.17)<.013)
save("wear.webp",water,dirt,fissures)
