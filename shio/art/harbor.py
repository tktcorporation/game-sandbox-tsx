"""SHIO. Build in an empty Blender background process. X right, Y toward sea, Z up. One metre per unit."""
import bpy, sys, json, math, random, time
from pathlib import Path
from mathutils import Vector
from math import cos,sin,pi,sqrt,hypot
start=time.time()
if not bpy.app.background or bpy.data.filepath: raise RuntimeError("Use factory startup in a new background Blender process")
out=Path(sys.argv[sys.argv.index('--')+1]).resolve()
out.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
args=sys.argv[sys.argv.index('--')+2:]
compare='A' in args
study='study' in args
check='shift' in args
desk='desk' in args
source=next((Path(k[10:]) for k in args if k.startswith('placement=')),
            Path(__file__).resolve().parents[1]/'data/placement.json')
placement=json.loads(source.read_text(encoding='utf8'))
if set(placement)!={'radio_stack_x'} or not -11.6<=placement['radio_stack_x']<=-9.6:
    raise ValueError("Expected radio_stack_x between -11.6 and -9.6 metres")
stack_x=round(placement['radio_stack_x']+(1 if check else 0),4)
if check and stack_x != -9.6:
    raise ValueError("The fixed +1 m shift trial starts at -10.6 m. Use placement=PATH for other coordinates.")
if desk and study:
    raise ValueError("The desk needs the detailed basket assembly. Omit study.")
sc=bpy.context.scene
sc.unit_settings.system='METRIC'
sc.unit_settings.scale_length=1
sc.render.resolution_x=1440
sc.render.resolution_y=810
sc.render.resolution_percentage=100
bpy.context.preferences.filepaths.save_version=0
random.seed(224)
rand=random.uniform
pick=random.choice
batches={}
meta={'colliders':[],'ramps':[],'signs':[],'lights':[],'cases':[],'exits':[],
      'variant':'A' if compare else 'B', 'bounds':[-26.75,26.75,-7.65,51.55]}
section='Ground'
def group(name):
    global section
    section=name

steel='434748'
rust='79513e'
con='aba9a0'
dk='373b3a'
char='222627'
black='161a1b'
cream='d4d0bd'
mint='748884'
wood='886a4d'
edge='a3a3a1'
saffron='e2aa4d'
green='5f716c'
white='efebd5'
colors={}
def rgb(col,v=1):
    if col not in colors:colors[col]=tuple((int(col[i:i+2],16)/255)**2.2 for i in (0,2,4))
    return (*[min(1,k*v) for k in colors[col]],1)
def mesh(verts,faces,c,kind='steel',var=.05):
    # Keep gameplay solids intact. Only the small shell parts placed after
    # the walkable layout (catches, louvres, cables) can use the detail LOD.
    bucket=section
    if kind=='steel' and section[:2] in ('06','08','10','11','12','13','14','15'):
        a,b,d=sorted(max(axis)-min(axis) for axis in zip(*verts))
        # Do not strip the clock, crane cables, tote handles or paper tags.
        details=(d<.24 or b*d<.058)
        if section[:2]=='06' and c in ('102532','122430',cream):details=False
        if details:
            bucket+=' trim'
    v,f,t=batches.setdefault((bucket,kind),([],[],[]))
    a=len(v);v.extend(verts)
    for face in faces:
        f.append(tuple(a+i for i in face));t.extend([rgb(c,rand(1-var,1+var))]*len(face))
def rect(a,b,c,d,col,m='steel'):
    mesh([a,b,c,d],[(0,1,2,3)],col,m)
def hit(x,y,z,w,d,h,label=''):
    meta['colliders'].append([round(v,4) for v in [x-w/2,x+w/2,y-d/2,y+d/2,z,z+h]]+[label])
faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def box(x,y,z,w,d,h,col=steel,m='steel',solid=False,ang=0):
    assert min(w,d,h)>0,(x,y,z,w,d,h)
    if solid:hit(x,y,z,w,d,h,solid if isinstance(solid,str) else '')
    c,s=cos(ang),sin(ang)
    verts=[(x+u*c-v*s,y+u*s+v*c,l) for l in [z,z+h] for u,v in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
    mesh(verts,faces,col,m)
def cube(x1,y1,z1,x2,y2,z2,c=con,m='stone',solid=True):box((x1+x2)/2,(y1+y2)/2,z1,x2-x1,y2-y1,z2-z1,c,m,solid)
def beam(a,b,w,c=steel,d=None,m='steel'):
    d=d or w;A,B=Vector(a),Vector(b);direction=(B-A).normalized()
    u=direction.cross(Vector((0,0,1)) if abs(direction.z)<.9 else Vector((0,1,0))).normalized()
    v=direction.cross(u)
    mesh([tuple(p+u*x+v*y) for p in [A,B] for x,y in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]],faces,c,m)
def pipe(a,b,r,c=steel,n=8,m='steel',r2=None):
    A,B=Vector(a),Vector(b);direction=(B-A).normalized()
    u=direction.cross(Vector((0,0,1)) if abs(direction.z)<.9 else Vector((0,1,0))).normalized()
    v=direction.cross(u)
    mesh([tuple(p+(u*cos(i*2*pi/n)+v*sin(i*2*pi/n))*rad) for p,rad in [(A,r),(B,r if r2==None else r2)] for i in range(n)], [tuple(reversed(range(n))), tuple(range(n,n*2))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],c,m,.02)
def post(x,y,z,h,r,col,n=8,m='steel',r2=None):pipe((x,y,z),(x,y,z+h),r,col,n,m,r2)
def sign(x,y,z,w,h,word,axis=0,style=0):meta['signs'].append([x,y,z,w,h,word,axis,style])
def lamp(x,y,z,w=1.2,angle=0):
    box(x,y,z,w+.12,.28,.08,dk,ang=angle)
    box(x,y,z-.08,w,.14,.09,'ffd68b','lit',ang=angle)
    meta['lights'].append([x,y,z-.2])
def rail(a,b,h=1.04,c=rust):
    a,b=Vector(a),Vector(b);up=Vector((0,0,h));n=max(1,round((b-a).length/1.75))
    for i in range(n+1):
        p=a.lerp(b,i/n)
        beam(p,p+up,.052,c)
    for k in [.5,1]:beam(a+up*k,b+up*k,.053,c)
def wires(a,b,sag,c='2c2928',r=.018):
    A,B=Vector(a),Vector(b)
    for i in range(10):
        def p(j):
            t=j/10;v=A.lerp(B,t);v.z-=sag*4*t*(1-t);return v
        pipe(p(i),p(i+1),r,c,4)
def window(x,y,z,w,h,axis=False,n=4,lit=False,clear=False):
    def b(o,a,l,d,t,col,m='steel'):
        if axis:box(x,y+o,z+a,d,l,t,col,m)
        else:box(x+o,y,z+a,l,d,t,col,m)
    if not clear:b(0,0,w,.07,h,'e9ae60' if lit else '42525a','glow' if lit else 'glass')
    for r in [0,h,h*.74]:b(0,r-.037,w+.1,.13,.074,steel)
    for i in range(n+1):b(w*(i/n-.5),0,.061,.142,h,'777872')
    b(0,-.13,w+.33,.3,.11,edge)

def assemble(filename):
    file=Path(__file__).resolve().parent/filename
    exec(compile(file.read_text(),str(file),'exec'),globals())

assemble('layout.py')
if not study:
    layout=json.dumps([meta['colliders'],meta['ramps']])
    assemble('finish.py')
    if 'raw' not in args:assemble('irradiance.py')
    assert layout == json.dumps([meta['colliders'],meta['ramps']]), 'Only layout.py can change gameplay geometry.'
for i,b in enumerate(meta['colliders']): b[6]=b[6] or 'wall'

# Export the district in batches. Custom split colours keep the glTF light.
materials={}
collections={}
for (groupname,kind),(verts,faces_,shades) in batches.items():
    if groupname not in collections:
        c=bpy.data.collections.new(groupname)
        sc.collection.children.link(c);collections[groupname]=c
    if kind not in materials:
        mat=bpy.data.materials.new(kind)
        mat.use_nodes=True
        nodes=mat.node_tree.nodes
        shader=nodes.get('Principled BSDF')
        shader.inputs['Roughness'].default_value=.73
        col=nodes.new('ShaderNodeVertexColor')
        col.layer_name="Col"
        mat.node_tree.links.new(col.outputs['Color'],shader.inputs['Base Color'])
        materials[kind]=mat
    model=bpy.data.meshes.new(groupname+'_'+kind)
    model.from_pydata(verts,[],faces_)
    model.update()
    layer=model.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
    layer.data.foreach_set("color",[c for col in shades for c in col])
    obj=bpy.data.objects.new(groupname+'_'+kind,model)
    obj['surface']=kind
    if groupname.endswith(' trim'):obj['trim']=True
    obj['daylight']=not study and 'raw' not in args
    collections[groupname].objects.link(obj)
    obj.data.materials.append(materials[kind])
    obj.active_material_index=0
def cam(name,pos,at):
    data=bpy.data.cameras.new(name);data.angle=1.51
    obj=bpy.data.objects.new(name,data)
    sc.collection.objects.link(obj)
    obj.location=pos;obj.rotation_euler=(Vector(at)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    return obj
sc.camera=cam('01 Street',(0,-5,1.635),(.7,32,3.45))
cam('02 Mezzanine',(6.1,13,4.835),(-9,28,1.4))
cam('03 Bay',(5,47,1.635),(-8,17,2.1))
plan=cam('04 Plan',(0,22,70),(0,22.001,0))
plan.data.type='ORTHO'
plan.data.ortho_scale=116
sun=bpy.data.lights.new('Dawn','SUN');sun.energy=2.1;sun.angle=.13;sun.color=(1,.7,.4)
ob=bpy.data.objects.new('Dawn',sun);sc.collection.objects.link(ob)
ob.rotation_euler=Vector((-.27,-1,-.32)).to_track_quat('-Z','Y').to_euler()
sc.world=bpy.data.worlds.new("Harbour");sc.world.color=(.32,.43,.58)
for area in bpy.context.screen.areas if bpy.context.screen else []:
    if area.type=='VIEW_3D':
        s=area.spaces.active;s.shading.color_type='VERTEX';s.overlay.show_overlays=False
        s.region_3d.view_perspective='CAMERA'
result=bpy.ops.export_scene.gltf(filepath=str(out/'harbor.glb'),export_format='GLB',export_yup=True,export_extras=True,export_cameras=False,export_lights=False,export_animations=False,export_all_vertex_colors=True)
assert 'FINISHED' in result
(out/'level.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':'))+'\n')
# Inspection geometry belongs to the authoring file only. Runtime topology,
# simulation and route metadata come from the same inputs as these guides.
assemble('guides.py')
if desk:assemble('desk.py')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Shio.blend'))
print('OK',meta['variant'],len(batches),'meshes',len(meta['colliders']),'colliders',round(time.time()-start,1),'s')
