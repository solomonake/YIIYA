"""Render 8 turntable views + close-ups of a sculpt. Same light and camera for every model."""
import bpy,sys,json,math,glob,os
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,out=a[0],a[1]; res=int(a[2]) if len(a)>2 else 420; spp=int(a[3]) if len(a)>3 else 40
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
p=bpy.context.preferences; import addon_utils; addon_utils.enable('cycles'); pr=p.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices()
for d in pr.devices: d.use=(d.type=='METAL')
sc.render.engine='CYCLES'; sc.cycles.device='GPU'; sc.cycles.samples=spp; sc.cycles.use_denoising=True; sc.view_settings.view_transform='Khronos PBR Neutral'; sc.render.use_persistent_data=True
root=bpy.data.objects.new('root',None); sc.collection.objects.link(root)
for n,r in json.load(open(src+'.json')).items():
    bpy.ops.wm.ply_import(filepath=f'{src}_{n}.ply',forward_axis='NEGATIVE_Z',up_axis='Y'); o=bpy.context.object; o.parent=root; o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons))
    m=bpy.data.materials.new(n); m.use_nodes=True; N=m.node_tree.nodes; L=m.node_tree.links; B=N['Principled BSDF']; A=N.new('ShaderNodeVertexColor'); A.layer_name=o.data.color_attributes[0].name
    L.new(A.outputs[0],B.inputs['Base Color']); B.inputs['Roughness'].default_value=r
    if n=='skin': B.inputs['Subsurface Weight'].default_value=.12; B.inputs['Subsurface Scale'].default_value=.05
    o.data.materials.append(m)
def area(loc,e,s,c):
    l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=s; l.color=c; o=bpy.data.objects.new('a',l); o.location=loc; o.rotation_euler=(Vector((0,0,1))-Vector(loc)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
area((-3,-4,4.5),300,2.5,(1,.95,.88)); area((4,-2.5,2),70,3,(.85,.92,1)); area((1.5,4,3.5),300,2,(1,.9,.85))
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.55,.68,.70,1); w.node_tree.nodes['Background'].inputs[1].default_value=.38
bpy.ops.mesh.primitive_plane_add(size=40); g=bpy.data.materials.new('g'); g.use_nodes=True; g.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(.36,.50,.50,1); bpy.context.object.data.materials.append(g)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co; cam.lens=70
sc.render.resolution_x=sc.render.resolution_y=res
def shot(n,ang,dist,h,t):
    root.rotation_euler=(0,0,math.radians(ang)); co.location=(0,-dist,h); co.rotation_euler=(Vector(t)-co.location).to_track_quat('-Z','Y').to_euler(); sc.render.filepath=f'{out}_{n}.png'; bpy.ops.render.render(write_still=True)
views=a[4].split(',') if len(a)>4 else None
for i in range(8):
  if not views or str(i) in views: shot(f'v{i*45:03d}',-i*45,5.9,1.55,(0,0,.98))
if not views or 'face' in views: shot('face',-14,2.9,1.62,(0,0,1.47))
if not views or 'hand' in views: shot('hand',-38,2.6,.95,(.1,0,.62))
