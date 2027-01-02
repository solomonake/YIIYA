"""Open a finished GLB in Blender, measure its walk, and render frames of each clip."""
import bpy,sys,math,json,numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; f,out,body,speed=a[0],a[1],a[2],float(a[3]); res=int(a[4]) if len(a)>4 else 300
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; sc.render.fps=30; bpy.ops.import_scene.gltf(filepath=f); arm=[o for o in sc.objects if o.type=='ARMATURE'][0]; ME=[o for o in sc.objects if o.type=='MESH' and o.parent==arm or o.type=='MESH' and any(m.type=='ARMATURE' for m in o.modifiers)]
fps=sc.render.fps=30; AC={x.name.split('_')[0]:x for x in bpy.data.actions}
def use(n):
    A=arm.animation_data_create(); [setattr(t,'mute',True) for t in A.nla_tracks]; A.action=AC[n]
    if hasattr(A,'action_slot') and AC[n].slots: A.action_slot=AC[n].slots[0]
    [(setattr(b,'location',(0,0,0)),setattr(b,'rotation_quaternion',(1,0,0,0))) for b in arm.pose.bones]   # forget the previous clip
    return AC[n].frame_range
def verts(o):
    e=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m=e.to_mesh(); v=np.empty(len(m.vertices)*3,np.float32); m.vertices.foreach_get('co',v); e.to_mesh_clear(); v=v.reshape(-1,3); M=np.array(o.matrix_world); return v@M[:3,:3].T+M[:3,3]
B=[o for o in ME if o.name.split('.')[0]==body][0]; arm.data.pose_position='REST'; bpy.context.view_layer.update(); R=verts(B); ed=np.array([e.vertices[:] for e in B.data.edges]); L0=np.linalg.norm(R[ed[:,0]]-R[ed[:,1]],axis=1); arm.data.pose_position='POSE'; rep={}
for n in('Idle','Walk','Wave'):
    lo,hi=use(n); F=np.arange(int(lo),int(hi)+1); V=[]
    for q in F: sc.frame_set(int(q)); V.append(verts(B))
    V=np.stack(V); k=L0>.004; S=np.stack([np.linalg.norm(v[ed[k,0]]-v[ed[k,1]],axis=1)/L0[k] for v in V]); r=dict(lowest_point=round(float(V[...,2].min()),4),stretch_99=round(float(np.percentile(S,99)),2),stretch_max=round(float(S.max()),2),loop_gap=round(float(np.abs(V[0]-V[-1]).max()),4))
    if n=='Walk':
        sl=[]; con=[]
        for i in range(len(F)-1):                                        # every sole point that is on the floor in two frames running
            t=(V[i][:,2]<.004)&(V[i+1][:,2]<.004); con.append(int(t.sum())); 
            if t.sum()>5: sl.append(float(np.median(np.abs((V[i+1][t,1]-V[i][t,1])*fps-speed))))
        r['frames_with_contact']=f'{len(sl)}/{len(F)-1}'; r['foot_slide_median_percent']=round(100*float(np.median(sl))/speed,1) if sl else None; r['foot_slide_worst_percent']=round(100*max(sl)/speed,1) if sl else None
    rep[n]=r
allp={}
for o in ME:                                                            # worst stretch on every part, in every clip
    arm.data.pose_position='REST'; bpy.context.view_layer.update(); R0=verts(o); e=np.array([x.vertices[:] for x in o.data.edges]); l=np.linalg.norm(R0[e[:,0]]-R0[e[:,1]],axis=1); k=l>.004; arm.data.pose_position='POSE'; w=0; bad=0
    for n in('Idle','Walk','Wave'):
        lo,hi=use(n)
        for q in np.linspace(lo,hi,9)[:-1]: sc.frame_set(int(q)); v=verts(o); z=np.linalg.norm(v[e[k,0]]-v[e[k,1]],axis=1)/l[k]; w=max(w,float(z.max())); bad=max(bad,float((z>2.5).mean()*100))
    allp[o.name]=[round(w,2),round(bad,3)]
rep['parts: worst stretch, % of edges over 2.5x']=allp
print('REPORT',json.dumps(rep,default=float))
p=bpy.context.preferences; import addon_utils; addon_utils.enable('cycles'); pr=p.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices()
for d in pr.devices: d.use=(d.type=='METAL')
sc.render.engine='CYCLES'; sc.cycles.device='GPU'; sc.cycles.samples=16; sc.cycles.use_denoising=True; sc.view_settings.view_transform='Khronos PBR Neutral'; sc.render.use_persistent_data=True
def area(loc,e,s):
    l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=s; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector((0,0,1))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
area((-3,-4,4.5),300,2.5); area((4,-2.5,2),80,3); area((1.5,4,3.5),300,2); w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.95,.8,.5,1); w.node_tree.nodes['Background'].inputs[1].default_value=.5
bpy.ops.mesh.primitive_plane_add(size=60); g=bpy.data.materials.new('g'); g.use_nodes=True; g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.90,.66,.20,1); bpy.context.object.data.materials.append(g)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co; cam.lens=70; sc.render.resolution_x=sc.render.resolution_y=res
def shot(n,clip,u,ang):
    lo,hi=use(clip); sc.frame_set(int(round(lo+u*(hi-lo)))); r=math.radians(ang); co.location=(5.9*math.sin(r),-5.9*math.cos(r),1.5); co.rotation_euler=(Vector((0,0,1.0))-co.location).to_track_quat('-Z','Y').to_euler(); sc.render.filepath=f'{out}_{n}.png'; bpy.ops.render.render(write_still=True)
for i in range(6): shot(f'w{i}','Walk',i/6,55)
for i in range(3): shot(f'f{i}','Walk',(i+.5)/6,0)
shot('i0','Idle',.3,-20); shot('h0','Wave',.35,0); shot('h1','Wave',.5,0)
