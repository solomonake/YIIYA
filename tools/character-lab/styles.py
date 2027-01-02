import bpy,sys,json,math
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; kind,out=a[0],a[1]; bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
import addon_utils; addon_utils.enable('cycles'); pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices()
for d in pr.devices: d.use=(d.type=='METAL')
sc.render.engine='CYCLES'; sc.cycles.device='GPU'; sc.cycles.samples=72; sc.cycles.use_denoising=True; sc.view_settings.view_transform='Khronos PBR Neutral'
def mat(n,rough,metal=0,base=None,ao=False):
    m=bpy.data.materials.new(n); m.use_nodes=True; N,L=m.node_tree.nodes,m.node_tree.links; B=N['Principled BSDF']; B.inputs['Roughness'].default_value=rough; B.inputs['Metallic'].default_value=metal
    if base: B.inputs['Base Color'].default_value=(*base,1)
    else: A=N.new('ShaderNodeVertexColor'); A.layer_name=n; L.new(A.outputs[0],B.inputs['Base Color'])
    return m,N,L,B
def ply(p): bpy.ops.wm.ply_import(filepath=p,forward_axis='NEGATIVE_Z',up_axis='Y'); return bpy.context.object
src='styles/dino'; O=[]
if kind in('lowpoly','blocks'):
    o=ply(f'styles/dino_{kind}.ply'); m=mat(o.data.color_attributes[0].name,.55 if kind=='lowpoly' else .32)[0]; o.data.materials.clear(); o.data.materials.append(m); O=[o]
elif kind=='print':
    bpy.ops.wm.stl_import(filepath='styles/dino_print.stl'); o=bpy.context.object; o.scale=(1/66,)*3; o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons)); m,N,L,B=mat('p',.5,0,(.62,.64,.66))
    w=N.new('ShaderNodeTexWave'); w.bands_direction='Z'; w.inputs['Scale'].default_value=.55; g=N.new('ShaderNodeNewGeometry'); tc=N.new('ShaderNodeTexCoord'); L.new(tc.outputs['Object'],w.inputs['Vector']); b=N.new('ShaderNodeBump'); b.inputs['Strength'].default_value=.25; b.inputs['Distance'].default_value=.02; L.new(w.outputs['Color'],b.inputs['Height']); L.new(b.outputs[0],B.inputs['Normal']); o.data.materials.clear(); o.data.materials.append(m); O=[o]
else:
    for n,r in json.load(open(src+'.json')).items():
        o=ply(f'{src}_{n}.ply'); o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons))
        if kind=='vinyl': m=mat(o.data.color_attributes[0].name,r)[0]
        else:
            m,N,L,B=mat(n,.34,1,(.62,.34,.13)); ge=N.new('ShaderNodeNewGeometry'); rp=N.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position=.46; rp.color_ramp.elements[0].color=(.05,.16,.12,1); rp.color_ramp.elements[1].position=.53; rp.color_ramp.elements[1].color=(.70,.38,.15,1); L.new(ge.outputs['Pointiness'],rp.inputs[0]); L.new(rp.outputs[0],B.inputs['Base Color'])
        o.data.materials.clear(); o.data.materials.append(m); O.append(o)
bpy.context.view_layer.update(); lo=min((o.matrix_world@Vector(c)).z for o in O for c in o.bound_box)
C=dict(vinyl=(.60,.48,.90),lowpoly=(.98,.72,.42),blocks=(.55,.82,.74),bronze=(.93,.84,.68),print=(.97,.60,.55))[kind]
bpy.ops.mesh.primitive_plane_add(size=60,location=(0,0,lo)); g=bpy.context.object; m,_,_,_=mat('g',.9,0,C); g.data.materials.append(m)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(*[c*.5+.5 for c in C],1); w.node_tree.nodes['Background'].inputs[1].default_value=.75
for p,e,s in(((-3.5,-4,5),330,3),((4,-2,3),120,3),((1,4,4),180,2.5)):
    l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=s; q=bpy.data.objects.new('l',l); sc.collection.objects.link(q); q.location=p; q.rotation_euler=(Vector((0,0,.7))-Vector(p)).to_track_quat('-Z','Y').to_euler()
cam=bpy.data.cameras.new('c'); cam.lens=62; q=bpy.data.objects.new('c',cam); sc.collection.objects.link(q); sc.camera=q; q.location=(-4.6,-4.6,2.5); q.rotation_euler=(Vector((0,.14,lo+.72))-q.location).to_track_quat('-Z','Y').to_euler()
sc.render.resolution_x=sc.render.resolution_y=640; sc.render.filepath=out; bpy.ops.render.render(write_still=True)
