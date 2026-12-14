"""Generate seamless lane materials with NumPy, SciPy and Pillow. No downloaded inputs."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates
from PIL import Image

folder = Path(__file__).resolve().parents[1] / "public" / "alley"
folder.mkdir(exist_ok=True, parents=True)
rng = np.random.default_rng(90381)
size = 1024
y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size


def noise(cols, rows=None, u=x, v=y):
    rows = rows or cols
    grid = rng.standard_normal((rows, cols), dtype=np.float32)
    return map_coordinates(grid, [v*rows, u*cols], order=3, mode="grid-wrap")


def limit(f):
    return np.clip(f, 0, 1)


def save(name, color, height, roughness):
    def write(key, rgb, quality):
        pix = (limit(np.dstack(rgb))*255).astype(np.uint8)
        Image.fromarray(pix).save(folder / (key + ".webp"), quality=quality)
    write(name, color, 86)
    # Height goes to red, roughness to green. Average in blue for compression.
    write(name + "-surface", (height, roughness, (height+roughness)*.5), 91)


fine = rng.standard_normal(x.shape, dtype=np.float32)
grit = noise(400)
chips = noise(160)
age = noise(6) + .56*noise(18) + .28*noise(55) + .16*chips
spots = limit((chips*.62 + grit*.35 + fine*.22 + age*.22 - 1.05)*3)
pores = limit((fine*.45 + chips*.31 + grit*.44 - 1.28)*2.8)
dust = noise(77) + .33*chips + .13*fine
sag = x + noise(25)*.001 + grit*.0002
rill = noise(75, 3, sag) + .34*noise(380, 6, sag) + .4*noise(15, 2, sag)
wash = limit((rill + .41*age + .14*dust - .64)*.7)
base = .93 - .043*age - .045*grit - .035*fine - .026*chips
relief = .52 + .063*chips + .07*grit + .067*fine - .31*pores
mortar = base - .085*wash - .32*spots - .22*pores - .037*dust
weather = limit((age + .57*dust + .29*fine - .5)*.58)
save("concrete", (mortar - .046*weather, mortar - .02*weather, mortar - .074*weather),
     relief - .24*spots, .77 + .047*age + .053*dust - .1*wash)

# First course is moist; irregular algae growth rises along mortar joints.
algae = limit((age*.56 + noise(17)*.59 + dust*.29 + chips*.19 + grit*.18 + fine*.12 + wash + y*2.3 - 1.13)*1.4)
damp = mortar*.88 - weather*.08
save("moss", (damp*(1-.52*algae), damp*(1-.39*algae), damp*(1-.71*algae)),
     relief - .15*spots + algae*(.11*chips + .06*fine), .44 + .34*algae + .12*dust)

# Thin rain trails, water marks and patches of failed paint.
trail = limit((noise(172, 4, sag) + .32*dust + .23*age - 1)*.96)
coat = base - .27*wash - .1*trail - .145*weather - .18*pores + .025*fine
save("stucco", (coat + .036*wash, coat, coat - .05*wash - .067*weather),
     relief + .045*grit - .25*weather, .81 - .27*wash + .045*fine)

# Wood fibres deflect around knots. Ring count is integral to match the edges.
u = x + .009*noise(7, 3) + .003*noise(25, 4) + .0008*noise(60, 12)
knots = 0
for cx, cy in rng.random((14, 2)):
    a = (x-cx+.5)%1-.5
    b = (y-cy+.5)%1-.5
    radius = np.hypot(a, b*1.22)
    u -= a*.84*np.exp(-1400*radius**2)
    knots += np.exp(-6800*radius**2) * (.39 + .19*np.sin(radius*1140))
fibres = noise(360, 12, u) + .26*noise(630, 24, u)
growth = np.sin(2*np.pi*(u*105 + .18*noise(24, 4, u)))
grain = limit(.8*(growth + .36*fibres - .35))
splits = limit((noise(530, 7, u) - 1.45)*2.5)
cedar = .865 + .064*noise(36, 4, u) - .15*grain - .037*fibres - .2*splits - knots + .04*fine
bleach = limit(.7*age + .21*dust)
save("wood", (cedar + .07, cedar + .06*bleach, cedar - .057 + .14*bleach),
     .54 - .14*grain - .22*splits - .16*knots + .044*fine + .052*fibres, .59 + .16*bleach + .11*grain + .04*fine)
rust = limit((age*.5 + dust*.34 + grit*.2 + chips*.14 - 1.08)*2.2)
zinc = .91 + .026*grit - .13*wash - .056*age - .022*fine
save("metal", (zinc-.11*rust, zinc-.48*rust, zinc-.68*rust),
     .5 + .022*dust + .095*rust + .028*fine, .41 + .096*age + .39*rust + .041*fine)
glaze = .87 + .04*age + .03*fine - .14*weather - .06*dust
save("tile", (glaze, glaze, glaze+.034), .5 + .058*age + .046*grit + .022*fine, .29 + .15*weather + .044*age + .034*grit)
