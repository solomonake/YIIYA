"""Render part files as tiles. -- <out dir> <px> <files...>"""
import bpy,sys,os,math,numpy as np; from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; OD,PX,FS=a[0],int(a[1]),a[2:]; bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; import addon_utils; addon_utils.enable('cycles'); pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices()
for d in pr.devices: d.use=(d.type=='METAL')
sc.render.engine='CYCLES'; sc.cycles.device='GPU'; sc.cycles.samples=80; sc.cycles.use_denoising=True; sc.view_settings.view_transform='Khronos PBR Neutral'; sc.render.resolution_x=sc.render.resolution_y=PX; lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def mat(n,rough=.5,coat=0.,sss=0.,metal=0.,dome=False,bump=0):
    m=bpy.data.materials.new(n); m.use_nodes=True; N,L=m.node_tree.nodes,m.node_tree.links
    if dome:
        N.clear(); o=N.new('ShaderNodeOutputMaterial'); x=N.new('ShaderNodeMixShader'); t=N.new('ShaderNodeBsdfTransparent'); g=N.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value=.02; f=N.new('ShaderNodeFresnel'); f.inputs[0].default_value=1.5; L.new(f.outputs[0],x.inputs[0]); L.new(t.outputs[0],x.inputs[1]); L.new(g.outputs[0],x.inputs[2]); L.new(x.outputs[0],o.inputs[0]); return m
    B=N['Principled BSDF']; A=N.new('ShaderNodeVertexColor'); A.layer_name='Col'; L.new(A.outputs[0],B.inputs['Base Color']); B.inputs['Roughness'].default_value=rough; B.inputs['Coat Weight'].default_value=coat; B.inputs['Coat Roughness'].default_value=.06; B.inputs['Metallic'].default_value=metal; B.inputs['Subsurface Weight'].default_value=sss; B.inputs['Subsurface Scale'].default_value=.05
    if bump: q=N.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value=70; q.inputs['Detail'].default_value=5; b=N.new('ShaderNodeBump'); b.inputs['Strength'].default_value=bump; b.inputs['Distance'].default_value=.01; tc=N.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'],q.inputs['Vector']); L.new(q.outputs[0],b.inputs['Height']); L.new(b.outputs[0],B.inputs['Normal'])
    return m
MT=dict(iris=mat('iris',.42),white=mat('white',.16,.7,.15),dome=mat('dome',dome=True),up=mat('lid',.5,.12,.2,bump=.12),lash=mat('lash',.5),skin=mat('skin',.46,.12,.15,bump=.10),nail=mat('nail',.22,.5),metal=mat('metal',.28,.2,0,.75)); MT['lo']=MT['up']
fl=bpy.data.materials.new('f'); fl.use_nodes=True; FB=fl.node_tree.nodes['Principled BSDF']; FB.inputs['Roughness'].default_value=.95; bpy.ops.mesh.primitive_plane_add(size=80,location=(0,6,0),rotation=(math.pi/2,0,0)); wall=bpy.context.object; wall.data.materials.append(fl); w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[1].default_value=.55
def light(p,e,s,at=(0,0,0)): l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=s; q=bpy.data.objects.new('l',l); sc.collection.objects.link(q); q.location=p; q.rotation_euler=(Vector(at)-Vector(p)).to_track_quat('-Z','Y').to_euler()
light((-3,-4.2,3.6),330,1.7); light((3.6,-3.6,-.6),70,3.); light((1.5,1.,4.5),160,2.)
cam=bpy.data.cameras.new('c'); cam.lens=85; q=bpy.data.objects.new('c',cam); sc.collection.objects.link(q); sc.camera=q
BG=['#ffcf8f','#b9a5ee','#a9e0d1','#ff9d9d','#8fdcf2','#f7c6d0','#c9e49a','#ffd54f','#f4b9a0','#9ad1d4']; 
for fi,f in enumerate(FS):
    z=np.load(f); O=[]; h=BG[(fi*3+fi//10)%10]; c=lin(np.array([int(h[i:i+2],16)/255 for i in(1,3,5)])); FB.inputs['Base Color'].default_value=(*c,1); w.node_tree.nodes['Background'].inputs[0].default_value=(*[.45+.55*x for x in c],1); lo,hi=np.full(3,9.),np.full(3,-9.)
    for k in {n.rsplit('_',1)[0] for n in z.files if n.endswith('_v')}:
        v=z[k+'_v'][:,[0,2,1]].copy(); v[:,1]*=-1; fc=z[k+'_f']; lo,hi=np.minimum(lo,v.min(0)),np.maximum(hi,v.max(0)); m=bpy.data.meshes.new(k); m.vertices.add(len(v)); m.vertices.foreach_set('co',v.ravel()); m.loops.add(len(fc)*3); m.loops.foreach_set('vertex_index',fc.ravel()); m.polygons.add(len(fc)); m.polygons.foreach_set('loop_start',np.arange(len(fc))*3); m.polygons.foreach_set('use_smooth',np.ones(len(fc),bool)); m.update(); m.attributes.new('Col','FLOAT_COLOR','POINT').data.foreach_set('color',np.c_[lin(z[k+'_c']),np.ones(len(v))].astype(np.float32).ravel()); m.materials.append(MT[k.split('_')[0]]); o=bpy.data.objects.new(k,m); sc.collection.objects.link(o); O.append(o)
    eye=os.path.basename(f).startswith('eye'); ce=(lo+hi)/2; R=float(np.linalg.norm((hi-lo)[[0,2]]))/2; at=Vector((0,-.3,0)) if eye else Vector(ce); 
    for vi,d in enumerate([(-.28,-1,.16)] if eye else [(-.55,-1,.30)] if 'leg' in f else [(-.42,-1,.18),(.45,1,.18)]):
        wall.location=(0,at.y+4,0) if d[1]<0 else (0,at.y-4,0); D=Vector(d).normalized()
        if d[1]>0: 
            for o in O: o.rotation_euler=(0,0,math.pi); o.location=(2*at.x,2*at.y,0)
            D=Vector((-d[0],-d[1],d[2])).normalized(); wall.location=(0,at.y+4,0)
        q.location=at+D*(6.4 if eye else R*5.4); q.rotation_euler=(-D).to_track_quat('-Z','Y').to_euler(); sc.render.filepath=f"{OD}/{os.path.basename(f)[:-4]}{'_b' if vi else ''}.png"; bpy.ops.render.render(write_still=True)
    for o in O: m=o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(m)
