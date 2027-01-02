"""Real drop and push tests on the print files in Blender's Bullet solver. Scale: 1 unit = 10 mm, gravity scaled to match, so the fall is true to life."""
import bpy,sys,json,math,numpy as np; from mathutils import Matrix,Vector,Euler
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; bpy.ops.rigidbody.world_add(); W=sc.rigidbody_world; W.substeps_per_frame=40; W.solver_iterations=60; sc.gravity=(0,0,-981.); sc.render.fps=60; sc.frame_end=180; W.point_cache.frame_end=180
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,-2.5)); g=bpy.context.object; g.scale=(200,200,5); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); bpy.ops.rigidbody.object_add(type='PASSIVE'); g.rigid_body.friction=.45; g.rigid_body.restitution=.25; g.rigid_body.collision_shape='BOX'
out={}
for c in ('tobi','sprout','nova','dino'):
    bpy.ops.wm.stl_import(filepath=f'../styles/{c}_print.stl'); o=bpy.context.object; z=min(v.co.z for v in o.data.vertices); o.data.transform(Matrix.Scale(.1,4)@Matrix.Translation((0,0,-z))); m=json.load(open('../physics.json'))[c]
    bpy.ops.object.modifier_add(type='DECIMATE'); o.modifiers[0].ratio=min(1,6000/len(o.data.polygons)); bpy.ops.object.modifier_apply(modifier=o.modifiers[0].name)
    import bmesh; b=bmesh.new(); b.from_mesh(o.data); vol=0; com=Vector()
    bmesh.ops.triangulate(b,faces=b.faces)
    for f in b.faces: p,q,r=[v.co for v in f.verts]; t=p.dot(q.cross(r))/6; vol+=t; com+=t*(p+q+r)/4
    b.free(); com/=vol; o.data.transform(Matrix.Translation(-com)); h=com.z
    bpy.ops.rigidbody.object_add(type='ACTIVE'); B=o.rigid_body; B.collision_shape='CONVEX_HULL'; B.mass=m['mass_g']/1000; B.friction=.45; B.restitution=.25; B.use_margin=True; B.collision_margin=.002; B.linear_damping=.02; B.angular_damping=.05
    def run(rot,lift):
        o.rotation_mode='QUATERNION'; M=rot.to_matrix(); low=min((M@v.co).z for v in o.data.vertices); o.location=(0,0,-low+lift); o.rotation_quaternion=rot.to_quaternion(); W.point_cache.frame_start=1; sc.frame_set(1); bpy.ops.ptcache.free_bake_all()
        for f in range(1,181): sc.frame_set(f)
        up=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).matrix_world.to_3x3()@Vector((0,0,1)); return math.degrees(math.acos(max(-1,min(1,up.z))))
    r={'still':round(run(Euler((0,0,0)),.02),1)}; n=12
    for a in (3,6,10,15): r[f'lean_{a}deg']=sum(run(Euler((math.radians(a)*math.cos(k*2*math.pi/n),math.radians(a)*math.sin(k*2*math.pi/n),0)),.0)<8 for k in range(n))
    r['drop_20mm_upright']=round(run(Euler((0,0,0)),2.),1); out[c]=r; print('RESULT',c,r,flush=True); bpy.data.objects.remove(o)
json.dump(out,open('../drop.json','w'),indent=1)
