"""Open a work file, move the selected basket in Object mode and save a copy."""
from pathlib import Path
import sys
import bpy

dest, amount = sys.argv[sys.argv.index('--')+1:]
path = Path(dest).resolve()
if path.exists() or not bpy.app.background:
    raise RuntimeError("Choose a new destination in background mode")
ob = bpy.data.objects['MOVE_X']
assert ob.type == 'MESH' and ob.get('placement') == 'radio_stack_x'
assert tuple(ob.lock_location) == (False, True, True)
assert ob.select_get() and ob == bpy.context.view_layer.objects.active
assert all(item.hide_select for item in bpy.context.scene.objects if item != ob)
assert len(ob.data.vertices) > 8
ob.location.x += float(amount)
bpy.context.view_layer.update()
print('MOVE_X changed to', round(ob.matrix_world.translation.x,4))
bpy.ops.wm.save_as_mainfile(filepath=str(path),copy=True)
