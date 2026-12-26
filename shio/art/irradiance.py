"""Bake diffuse light into the static GLB, leaving the road reflections,
sky, signals, actors and fog live. Runs inside Blender after modelling.
No external files or platform-specific render backend."""
from mathutils.bvhtree import BVHTree

sun_dir=Vector((.125,1,.178)).normalized()
def visibility_tree():
    v=[];f=[]
    for (_,kind),(verts,faces_,cols) in batches.items():
        if kind in ['lit','paint','glow','island']:continue
        offset=len(v)
        v.extend(verts)
        for face in faces_:f.append(tuple(j+offset for j in face))
    return BVHTree.FromPolygons(v,f)

tree=visibility_tree()
lights=[]
for x,y,z in meta['lights']:
    if x>=8 and 2<y<26:
        color=(.49,.84,1.13)
    elif x<-11 and y>=33:
        color=(1.23,.77,.42)
    else:color=(1.29,.593,.181)
    lights.append((Vector((x,y,z)),color))

# Small regular patches preserve soft shadow detail on the ground and walls.
# Faces for railings and bolts retain their original, inexpensive topology.
samples=[(.31,.38,.85),(-.41,.37,.831),(.37,-.46,.807),(-.4,-.44,.81),
         (.887,0,.46),(-.87,0,.49),(.0,.86,.51),(.0,-.88,.474)]
def irradiance_at(p,n,hemi,lamps):
    # Orthogonal lift keeps a sample outside its source face.
    q=p+n*.016
    occlusion=0
    sky=0
    for ray in hemi:
        dist=tree.ray_cast(q,ray,5.6)[3]
        if dist is not None:
            occlusion+=1/(1+dist*1.62)
            sky+=1/(1+dist*.35)
    occ=max(.166,1.-occlusion*.125)
    ambient=(.26+.74*occ)*(1.-sky*.075)*(.524+.23*n.z)
    facing=max(0,n.dot(sun_dir))
    sun=0
    if facing>0 and tree.ray_cast(q,sun_dir,70)[0] is None:
        sun=facing**.72
    red=ambient*.68+sun*1.41
    green=ambient*.813+sun*.812
    blue=ambient*1.063+sun*.48
    for lamp,col in lamps:
        delta=lamp-q
        d2=delta.length_squared
        if d2>32:continue
        lambert=delta.dot(n)
        if lambert<=0:continue
        d=sqrt(d2)
        f=(lambert/d)**.59*(.57 if delta.z<-.19 else 1)*(1-d2/32)**2*3.27/(.9+d2)
        if f>.003 and tree.ray_cast(q,delta,d-.027)[0] is None:
            red+=col[0]*f
            green+=col[1]*f
            blue+=col[2]*f
    return (red,green,blue)

def split_bake(v,f,t,kind,area):
    vv=[];ff=[];cc=[]
    points=[Vector(r) for r in v]
    i=0
    for face in f:
        shade=t[i];i+=len(face)
        vs=[points[u] for u in face]
        a=vs[0];du=vs[1]-a;dv=vs[-1]-a
        normal=du.cross(dv).normalized()
        center=sum(vs,Vector((0,0,0)))/len(vs)
        if normal.length<.9 or (kind=='road' and normal.z<.99):
            off=len(vv)
            vv.extend(tuple(p) for p in vs);ff.append(tuple(off+j for j in range(len(vs))));cc.extend([shade]*len(vs))
            continue
        tu=du.normalized();tv=normal.cross(tu)
        directions=[tu*x+tv*y+normal*z for x,y,z in samples]
        # Broad-phase light selection for each geometric face.
        lamps=[]
        size=max(du.length,dv.length)
        if center.z<14 and center.y<64:
            lamps=[lit for lit in lights if (lit[0]-center).length<5.7+.75*size and (lit[0]-center).dot(normal)>0]
        def color(p):
            gain=irradiance_at(p,normal,directions,lamps)
            return tuple(min(.98,max(.001,q*mult)) for q,mult in zip(shade,gain))+(1.,)
        if len(vs)==4 and (vs[2]-(a+du+dv)).length<.02 and size>.68 and min(du.length,dv.length)>.23 and -9<center.y<53 and abs(center.x)<27.45:
            scale=.68 if kind=='road' else .78
            mx=max(1,round(du.length/scale));my=max(1,round(dv.length/scale))
            idx=len(vv);colors=[]
            for y in range(my+1):
                for x in range(mx+1):
                    p=a+du*(x/mx)+dv*(y/my)
                    vv.append(tuple(p))
                    colors.append(color(p.lerp(center,.003)))
            for y in range(my):
                for x in range(mx):
                    j=x+y*(mx+1)
                    indices=(j,j+1,j+mx+2,j+mx+1)
                    ff.append(tuple(idx+k for k in indices))
                    cc.extend(colors[k] for k in indices)
        else:
            off=len(vv)
            vv.extend(tuple(p) for p in vs);ff.append(tuple(off+j for j in range(len(vs))))
            if size>.82:
                cc.extend(color(p.lerp(center,.039)) for p in vs)
            else:
                c=color(center)
                cc.extend([c]*len(vs))
    return vv,ff,cc
for key,batch in list(batches.items()):
    area,kind=key
    if kind not in ['island','lit','glow']:
        batches[key]=split_bake(*batch,kind,area)
print('Baked',sum(len(x[1]) for x in batches.values()),'faces in',round(time.time()-start,2),'seconds')
