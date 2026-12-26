"""Build two editable micro-studies. Run this script in a NEW background Blender process.
blender --background --factory-startup --python-exit-code 1 --python build.py -- ./out
Never writes to an existing .blend. The two variants differ only in PIER_move's X.
"""
import bpy
import sys
from pathlib import Path
from mathutils import Vector

root = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
root.mkdir(parents=True, exist_ok=True)
if any((root / f'{v}.{ext}').exists() for v in 'AB' for ext in ('blend', 'glb', 'json')):
    raise RuntimeError('Choose a new empty output folder.')
if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError('Start from --background --factory-startup in a new process.')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new('Overcast')
scene.world.color = (.28, .33, .37)
def group(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c
solid, detail, test, cams = [group(n) for n in ('01_Solid', '02_Finish', '03_Targets', '04_Views')]
def material(name, rgba):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgba,1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = mat.diffuse_color
    shader.inputs['Roughness'].default_value = .82
    return mat
concrete = material('Salt grey',(.42,.49,.54))
dark = material('Deep water',(.045,.10,.14))
mid = material('Silt',(.20,.26,.31))
warm = material('Painted edge',(.98,.45,.055))
white = material('Whitewash',(.83,.87,.81))
green = material('Exit',(.04,.72,.66))
red = material('Target',(.95,.055,.018))
def block(name, x, y, bottom, w, d, h, mat, g=solid):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,bottom+h/2))
    obj = bpy.context.object
    obj.name=name
    obj.dimensions=(w,d,h)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for old in list(obj.users_collection):
        old.objects.unlink(obj)
    g.objects.link(obj)
    obj.data.materials.append(mat)
    obj['map_id']=name
    obj['role']={solid:'solid',detail:'detail',test:'target'}[g]
    return obj
block('Slab',0,11.5,-.4,22,31,.4,mid)
for side in [-1,1]:
    block('Retaining'+str(side),side*11.25,11.5,0,.5,31,9,concrete)
    for index, y in enumerate([1,9,17,25]):
        block(f'Rib{side}_{index}',side*10.35,y,0,1.3,1.6,9,dark)
block('End',0,27.25,0,23,.5,9,concrete)
block('Back',0,-4.25,0,23,.5,9,concrete)
# The central baffle is the only object you need to edit.
pier = block('PIER_move',5.6,13,0,2,6,8.7,concrete)
block('Intake',-4.15,9.6,0,.65,3.2,5.1,mid)
for i in range(12):
    y=3+i*.5+.25
    block(f'Step_{i:02d}',-6.5,y,0,3,.5,.25*(i+1),concrete)
    block(f'Nosing_{i:02d}',-6.5,y-.211,.25*(i+1),3,.07,.006,warm,detail)
block('Gallery',-6.5,13.5,2.65,3,9,.35,concrete)
block('Edge',-5.04,13.5,3,.08,9,.006,warm,detail)
block('Post',-6.5,16,0,.8,.8,2.65,dark)
block('StepExit',-6.5,18,2.65,3,.012,.35,warm,detail)
# A walk-through path beneath the gallery, clear entry and a visible end.
for i,y in enumerate([0,8,18,26]):
    block(f'Tie_{i}',0,y,8.7,22,.64,.65,dark)
block('Spine',0,13,8.7,22,6,.35,mid)
block('Outfall',0,26.6,0,5,.8,5,dark)
block('ExitMark',0,26.19,2.8,3,.015,.24,green,detail)
for i in range(3):
    block(f'Vent_{i}',0,26.18,3.4+.32*i,4,.02,.12,mid,detail)
for s in (-1,1):
    block(f'Path{s}',s*.79,12,0,.062,25,.004,white,detail)
    block(f'Sill{s}',s*2.4,26.18,0,.12,.02,5,green,detail)
    for i in range(6):
        block(f'Drain{s}_{i}',s*9.05,1+i*4.5,0,.35,4.1,.005,dark,detail)
block('Near',-2,10,0,.84,.22,1.84,red,test)
block('Far',5,22,0,.84,.22,1.84,red,test)
for i, x, y in [('N',-2,10),('F',5,22)]:
    block('Aim'+i,x,y-.12,1.24,.55,.025,.21,white,test)
def camera(label,p,focus):
    data=bpy.data.cameras.new(label)
    data.sensor_fit='HORIZONTAL'
    data.angle=1.81514242  # 104 degrees
    obj=bpy.data.objects.new(label,data)
    cams.objects.link(obj)
    obj.location=p
    obj.rotation_euler=(Vector(focus)-Vector(p)).to_track_quat('-Z','Y').to_euler()
    return obj
scene.camera=camera('01_Entry',(0,2,1.64),(0,23,1.64))
camera('02_Upper',(-6.5,10,4.64),(3,18,1.55))
camera('03_Right',(3,2,1.64),(1,23,1.64))
for area in bpy.context.screen.areas if bpy.context.screen else []:
    if area.type=='VIEW_3D':
        a=area.spaces.active
        a.shading.color_type='MATERIAL'
        a.overlay.show_overlays=False
        a.region_3d.view_perspective='CAMERA'
bpy.ops.object.select_all(action='DESELECT')
pier.select_set(True)
bpy.context.view_layer.objects.active=pier
for v, x in [('A',5.6),('B',2.2)]:
    pier.location.x=x
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(root / (v+'.blend')))
    import runpy
    runpy.run_path(str(Path(__file__).with_name('export.py')),init_globals={'base':root/v})
