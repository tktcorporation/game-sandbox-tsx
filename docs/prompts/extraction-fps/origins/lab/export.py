"""For this lab only. Export an edited copy of A.blend or B.blend in a fresh process.
blender -b --disable-autoexec My.blend --python-exit-code 1 --python export.py -- ./my/Study
"""
import sys, json
from pathlib import Path
import bpy
from mathutils import Vector
if 'base' not in globals():
    base = Path(sys.argv[sys.argv.index('--')+1]).resolve()
base.parent.mkdir(parents=True,exist_ok=True)
if any(base.with_suffix('.'+ext).exists() for ext in ('glb','json')):
    raise RuntimeError('Output exists. Choose a fresh output stem.')
data={'unit':'m','axes':'Y up, -Z forward','boxes':[],'targets':[],'views':[]}
def runtime(p):
    return [round(float(n),5) for n in (p.x, p.z, -p.y)]
bpy.context.view_layer.update()
seen=set()
for o in sorted(bpy.context.scene.objects,key=lambda o:o.name):
    if o.type=='CAMERA':
        data['views'].append(dict(id=o.name,at=runtime(o.matrix_world.translation),direction=runtime(o.matrix_world.to_3x3() @ Vector((0,0,-1)))))
        continue
    if o.type!='MESH':
        continue
    uid=o['map_id']
    if uid in seen: raise ValueError('Duplicate id: '+uid)
    seen.add(uid)
    role=o['role']
    if role=='solid':
        if o.modifiers or o.parent or any(abs(o.matrix_world[i][j]-(1 if i==j else 0))>1e-6 for i in range(3) for j in range(3)):
            raise ValueError('Only unrotated axis-aligned boxes with applied scale supported: '+uid)
        pts=[runtime(o.matrix_world @ p.co) for p in o.data.vertices]
        xs, ys, zs=[sorted(set(col)) for col in zip(*pts)]
        if len(set(tuple(p) for p in pts))!=8 or len(xs)!=2 or len(ys)!=2 or len(zs)!=2 or len(o.data.polygons)!=6:
            raise ValueError('Expected box: '+uid)
        data['boxes'].append(dict(id=uid,x=sum(xs)/2,z=sum(zs)/2,b=ys[0],w=xs[1]-xs[0],h=ys[1]-ys[0],d=zs[1]-zs[0]))
    elif uid in ('Near','Far'):
        data['targets'].append(dict(id=uid,at=runtime(o.matrix_world @ Vector((0,-.11,.425)))))
if len(data['targets'])!=2 or 'PIER_move' not in seen: raise ValueError('Missing lab anchors')
ret=bpy.ops.export_scene.gltf(filepath=str(base.with_suffix('.glb')),export_format='GLB',
    export_yup=True,export_extras=True,export_cameras=False,export_animations=False)
if 'FINISHED' not in ret: raise RuntimeError('Export failed')
base.with_suffix('.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf-8')
