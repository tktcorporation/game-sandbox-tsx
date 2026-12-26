"""Read one authoring handle from the selected work file, never run its scripts."""
import json
import math
from pathlib import Path
import sys
import bpy

if not bpy.app.background or not bpy.data.filepath:
    raise RuntimeError("Use Blender background mode with the edited .blend")
assembly = [item for item in bpy.context.scene.objects if item.get("placement") == "radio_stack_x"]
if len(assembly) != 1 or assembly[0].type != 'MESH':
    raise ValueError("Open the editing file with exactly one MOVE_X assembly")
basket = assembly[0]
world = basket.matrix_world
if any(not math.isclose(world[i][j], float(i == j), abs_tol=1e-5)
       for i in range(3) for j in range(3)):
    raise ValueError("Keep the basket at its original scale and orientation")
x, y, z = world.translation
if abs(y-31.5) > .0001 or abs(z) > .0001 or not all(math.isfinite(n) for n in (x,y,z)):
    raise ValueError("Move the assembly only along the X axis")
position = round(x, 4)
if not -11.6 <= position <= -9.6:
    raise ValueError("MOVE_X must be between -11.6 and -9.6 metres")
path = Path(sys.argv[sys.argv.index('--')+1]).resolve()
with path.open('x', encoding='utf-8') as file:
    json.dump(dict(radio_stack_x=position), file, separators=(',',':'))
    file.write('\n')
print("MOVE_X", position, "saved to", path.name)
