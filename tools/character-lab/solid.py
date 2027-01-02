"""Fuse every part into one printable solid, write an STL in millimetres, and measure it."""
import bpy,bmesh,sys,json,math,random
from mathutils import Vector; from mathutils.bvhtree import BVHTree
a=sys.argv[sys.argv.index('--')+1:]; src,out,mm=a[0],a[1],float(a[2]); bpy.ops.wm.read_factory_settings(use_empty=True)
for n in json.load(open(src+'.json')): bpy.ops.wm.ply_import(filepath=f'{src}_{n}.ply',forward_axis='NEGATIVE_Z',up_axis='Y')
for o in bpy.data.objects: o.select_set(True)
bpy.context.view_layer.objects.active=bpy.data.objects[0]; bpy.ops.object.join(); bpy.ops.object.transform_apply(); o=bpy.context.object
m=o.modifiers.new('r','REMESH'); m.mode='VOXEL'; m.voxel_size=.011; bpy.ops.object.modifier_apply(modifier='r')
z=[v.co.z for v in o.data.vertices]; k=mm/(max(z)-min(z)); lo=min(z)
for v in o.data.vertices: v.co=Vector((v.co.x*k,v.co.y*k,(v.co.z-lo)*k))
b=bmesh.new(); b.from_mesh(o.data)
# trim a hair off the bottom so the soles are truly flat on the print bed
r=bmesh.ops.bisect_plane(b,geom=b.verts[:]+b.edges[:]+b.faces[:],plane_co=(0,0,.35),plane_no=(0,0,1),clear_inner=True); bmesh.ops.holes_fill(b,edges=[e for e in b.edges if e.is_boundary],sides=0); bmesh.ops.triangulate(b,faces=b.faces[:]); bmesh.ops.recalc_face_normals(b,faces=b.faces[:])
seen=set(); isl=[]; specks=[]
for v in b.verts:
    if v in seen: continue
    st=[v]; seen.add(v); n=0; mem=[]
    while st:
        x=st.pop(); n+=1; mem.append(x)
        for e in x.link_edges:
            y=e.other_vert(x)
            if y not in seen: seen.add(y); st.append(y)
    isl.append(n) if n>=200 else specks.extend(mem)
bmesh.ops.delete(b,geom=specks,context='VERTS')
bad=sum(not e.is_manifold for e in b.edges); b.faces.ensure_lookup_table(); t=BVHTree.FromBMesh(b); random.seed(1); A=[f.calc_area() for f in b.faces]; T=[]
for f in random.choices(b.faces[:],weights=A,k=20000):
    c=f.calc_center_median(); h=t.ray_cast(c-f.normal*.02,-f.normal)
    if h[0]: T.append(h[3]+.02)
T.sort(); tot=sum(A); base=sum(x for x,f in zip(A,b.faces) if f.normal.z<-.99 and f.calc_center_median().z<.5); over=sum(x for x,f in zip(A,b.faces) if f.normal.z<-math.cos(math.radians(45)) and f.calc_center_median().z>.5)
b.to_mesh(o.data); bpy.ops.wm.stl_export(filepath=out+'.stl',export_selected_objects=True); d=o.dimensions
print('SOLID',json.dumps(dict(size_mm=[round(x,1) for x in d],open_or_bad_edges=bad,separate_pieces=len(isl),speck_points_removed=len(specks),volume_cm3=round(b.calc_volume()/1000,1),thinner_than_1mm_pct=round(100*sum(x<1 for x in T)/len(T),2),thickness_1st_percentile_mm=round(T[len(T)//100],2),flat_base_cm2=round(base/100,2),needs_support_pct=round(100*over/tot,1),triangles=len(b.faces))))
