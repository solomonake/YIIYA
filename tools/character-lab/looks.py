"""Render the style list. Blender -b -P looks.py -- <geo dir> <out dir> <px> <samples> [names,comma | i/n]"""
import bpy,sys,os,time,math,numpy as np; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from looks_list import L as ALL
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; GD,OD,PX,SP=a[0],a[1],int(a[2]),int(a[3]); sel=a[4] if len(a)>4 else '0/1'
TODO=[(i,x) for i,x in enumerate(ALL)]
if sel.replace('/','').isdigit(): k,n=map(int,sel.split('/')); TODO=sorted(TODO,key=lambda t:t[1]['geo'])[k::n]
else: q=sel.split(','); TODO=[t for t in TODO if t[1]['name'] in q]
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; import addon_utils; addon_utils.enable('cycles'); pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='METAL'; pr.get_devices()
for d in pr.devices: d.use=(d.type=='METAL')
sc.render.engine='CYCLES'; sc.cycles.device='GPU'; sc.cycles.use_denoising=True; sc.cycles.max_bounces=12; sc.cycles.transmission_bounces=12; sc.view_settings.view_transform='Khronos PBR Neutral'; sc.render.resolution_x=sc.render.resolution_y=PX; sc.render.image_settings.color_mode='RGBA'
lin=lambda c:np.where(np.asarray(c)<=.04045,np.asarray(c)/12.92,((np.maximum(np.asarray(c),0)+.055)/1.055)**2.4); H=lambda h:np.array([int(h[i:i+2],16)/255 for i in(1,3,5)]); HL=lambda h:(*lin(H(h)),1.)
SRC=np.array([H(x) for x in('#8a6fd1','#6a4fb3','#f8ead0','#e2c79a','#f08fa0','#6b2f45','#4b3690','#e8663d','#ffc857')])
def target(p,mark,mono): m,d,l,x=[H(h) for h in p]; return np.array([m,m+(d-m)*mark,l,l*.88,m*.6+l*.4 if mono else m*.5+H('#f58ea0')*.5,d*.45,d*.45,x,x*.55+l*.45])
def recolour(c,p,mark=1.,mono=False):
    c3,m=c[:,:3].astype(float),c[:,3:].astype(float); fix=c3[:,0]<-.5
    if p:
        d=((c3[:,None]-SRC[None])**2).sum(2); w=np.exp(-(d-d.min(1,keepdims=True))/(2*.085**2)); w/=w.sum(1,keepdims=True); o=w@target(p,mark,mono)
    else: o=c3.copy()
    o[fix]=c3[fix]+2; return np.clip(o*m,0,1)
def eyetone(c,p,ink=None): 
    l=(c[:,:3]@[.3,.59,.11])[:,None]; dk=(H(ink) if ink else H(p[1])*.22); lt=H(p[2]); md=H(p[0])*.55+H(p[1])*.45; return np.where(l<.5,dk+(md-dk)*(l/.5),md+(lt-md)*((l-.5)/.5))
GEO={}
def mesh(name):
    if name not in GEO:
        z=np.load(f'{GD}/{name}.npz'); v=z['v'][:,[0,2,1]].copy(); v[:,1]*=-1; f=z['f']; m=bpy.data.meshes.new(name); m.vertices.add(len(v)); m.vertices.foreach_set('co',v.ravel()); m.loops.add(len(f)*3); m.loops.foreach_set('vertex_index',f.ravel()); m.polygons.add(len(f)); m.polygons.foreach_set('loop_start',np.arange(len(f))*3); m.polygons.foreach_set('use_smooth',np.full(len(f),bool(z['smooth']))); m.update(); m.attributes.new('Col','FLOAT_COLOR','POINT'); GEO[name]=(m,z['c'])
    return GEO[name]
def paint(m,rgb): m.attributes['Col'].data.foreach_set('color',np.c_[lin(rgb),np.ones(len(rgb))].astype(np.float32).ravel())
class T:
    """Small helper for building shader graphs."""
    def __init__(t,name): t.m=bpy.data.materials.new(name); t.m.use_nodes=True; t.N=t.m.node_tree.nodes; t.L=t.m.node_tree.links; t.N.clear(); t.out=t.N.new('ShaderNodeOutputMaterial'); t.tc=t.N.new('ShaderNodeTexCoord'); t.obj=t.tc.outputs['Object']
    def n(t,ty,**k):
        x=t.N.new('ShaderNode'+ty)
        for a,b in k.items(): setattr(x,a,b)
        return x
    def s(t,sock,v):
        if isinstance(v,bpy.types.NodeSocket): t.L.new(v,sock)
        elif v is not None: sock.default_value=v
    def math(t,op,a,b=None,c=None,clamp=False):
        x=t.n('Math',operation=op,use_clamp=clamp)
        for i,v in enumerate((a,b,c)):
            if v is not None: t.s(x.inputs[i],v)
        return x.outputs[0]
    def vm(t,op,a,b=None,out=0):
        x=t.n('VectorMath',operation=op); t.s(x.inputs[0],a)
        if b is not None: t.s(x.inputs[3] if op=='SCALE' else x.inputs[1],b)
        return x.outputs[out]
    def step(t,x,lo,hi): q=t.n('MapRange',interpolation_type='SMOOTHSTEP'); t.s(q.inputs[0],x); q.inputs[1].default_value=lo; q.inputs[2].default_value=hi; return q.outputs[0]
    def noise(t,s,d=4,r=.55,dist=0.,v=None): q=t.n('TexNoise'); t.s(q.inputs['Vector'],v or t.obj); q.inputs['Scale'].default_value=s; q.inputs['Detail'].default_value=d; q.inputs['Roughness'].default_value=r; q.inputs['Distortion'].default_value=dist; return q.outputs[0]
    def warp(t,s,amt,v=None): q=t.n('TexNoise'); t.s(q.inputs['Vector'],v or t.obj); q.inputs['Scale'].default_value=s; q.inputs['Detail'].default_value=3; return t.vm('ADD',v or t.obj,t.vm('SCALE',t.vm('SUBTRACT',q.outputs[1],(.5,.5,.5)),amt))
    def vor(t,s,feat='F1',rand=1.,v=None): q=t.n('TexVoronoi',feature=feat); t.s(q.inputs['Vector'],v or t.obj); q.inputs['Scale'].default_value=s; q.inputs['Randomness'].default_value=rand; return q
    def edge(t,s,rand=1.,v=None): return t.vor(s,'DISTANCE_TO_EDGE',rand,v).outputs['Distance']
    def wave(t,s,dr='Z',dist=0.,det=2.,ty='BANDS',v=None):
        q=t.n('TexWave',wave_type=ty); setattr(q,'bands_direction' if ty=='BANDS' else 'rings_direction',dr); t.s(q.inputs['Vector'],v or t.obj); q.inputs['Scale'].default_value=s; q.inputs['Distortion'].default_value=dist; q.inputs['Detail'].default_value=det; return q.outputs[1]
    def mix(t,f,a,b,mode='MIX'): q=t.n('Mix',data_type='RGBA',blend_type=mode); t.s(q.inputs[0],f); t.s(q.inputs[6],a); t.s(q.inputs[7],b); return q.outputs[2]
    def ramp(t,x,stops,const=True):
        q=t.n('ValToRGB'); r=q.color_ramp; r.interpolation='CONSTANT' if const else 'LINEAR'
        while len(r.elements)<len(stops): r.elements.new(.5)
        for e,(p,c) in zip(r.elements,stops): e.position=p
        for e,(p,c) in zip(r.elements,stops): e.color=c
        t.s(q.inputs[0],x); return q.outputs[0]
    def rand(t,v): q=t.n('TexWhiteNoise',noise_dimensions='3D'); t.s(q.inputs['Vector'],v); return q.outputs['Value']
    def sep(t,v): q=t.n('SeparateXYZ'); t.s(q.inputs[0],v); return q.outputs
    def rv(t,sock): return t.sep(sock)[0]
def const_ramp(cols): return [(i/len(cols),HL(c)) for i,c in enumerate(cols)]
CANDY=['#e76f51','#f4a261','#e9c46a','#2a9d8f','#5b8fd0','#c77dba','#f7ede2']; GLASS=['#e63946','#f4a300','#ffd84d','#2a9d5c','#2b6fd6','#7b3fd1','#35c0dd']
RAIN=['#e63946','#f3722c','#f8961e','#f9c74f','#a7c957','#43aa8b','#4cc9f0','#4361ee','#7b2cbf','#c9184a','#ff8fa3','#ffc2d1']
def pattern(t,name,s,p):
    """Returns (how much 0..1, colour or None)."""
    v=t.obj; M=t.math
    if name=='fine': return t.noise(s,5,.6),None
    if name=='felt': return t.noise(s,8,.75,1.2),None
    if name=='sand': return t.noise(s,6,.8),None
    if name=='crumb': return t.noise(s,6,.7),None
    if name=='pits': return t.step(t.vor(s).outputs['Distance'],.05,.32),None
    if name=='crinkle': return t.noise(s,2,.5,2.2),None
    if name=='hammer': return t.vor(s,'SMOOTH_F1').outputs['Distance'],None
    if name=='leather': return t.step(t.edge(s,1.,t.warp(8,.03)),.0,.16),None
    if name=='finger': return t.wave(s,'DIAGONAL',5,3),None
    if name=='brushed': return t.noise(s,3,.6,0,t.vm('MULTIPLY',v,(1.,.05,1.))),None
    if name=='throwing': return t.wave(s,'Z',1.2,2),None
    if name=='strata': return t.step(t.wave(s*.45,'Z',3.5,3),.35,.75),None
    if name=='scratch': return t.step(t.noise(s,5,.8,0,t.vm('MULTIPLY',v,(1.,1.,.35))),.60,.68),None
    if name=='twill': return t.wave(s*.32,'DIAGONAL'),None
    if name=='weave':
        x,y,z=t.sep(t.vm('SCALE',v,float(s)))[:3]; u=M('ADD',x,y); return M('MULTIPLY_ADD',M('MULTIPLY',M('SINE',u),M('SINE',z)),.5,.5),None
    if name in('sugar','glitter'): return t.step(t.rv(t.vor(s).outputs['Color']),.55 if name=='sugar' else .80,.95),None
    if name=='speckle': return t.step(t.rv(t.vor(s).outputs['Color']),.70,.74),None
    if name=='cloud': return t.step(t.noise(s,5,.6),.42,.68),None
    if name=='patina':
        g=t.n('NewGeometry').outputs['Pointiness']; return M('MULTIPLY',t.step(M('SUBTRACT',t.noise(s,6,.65),M('MULTIPLY',M('SUBTRACT',g,.5),2.2)),.42,.62),1.),None
    if name=='marble': n=t.noise(s,7,.58,1.4); m=t.noise(s*.7,4,.5); return M('MULTIPLY',M('SUBTRACT',1.,t.step(M('ABSOLUTE',M('SUBTRACT',n,.5)),.0,.055)),t.step(m,.30,.62)),None
    if name=='wood': return t.wave(s,'Y',4.5,3,'RINGS',t.vm('MULTIPLY',v,(1.,.16,1.))),None
    if name=='birch': return t.step(t.noise(s,3,.5,0,t.vm('MULTIPLY',v,(.55,.55,4.5))),.64,.69),None
    if name=='stripes': return t.step(t.wave(s*.40,'DIAGONAL'),.46,.54),None
    if name=='melon': return t.step(t.wave(s*.45,'X',4.,4),.48,.60),None
    if name=='tiger':
        w=t.wave(s*.42,'Y',5.5,2.2,v=t.vm('MULTIPLY',v,(.55,1.,.55))); return t.step(w,.66,.72),None
    if name=='leopard': d=t.vor(s,rand=.85,v=t.warp(6,.05)).outputs['Distance']; ring=M('MULTIPLY',t.step(d,.20,.24),M('SUBTRACT',1.,t.step(d,.40,.44))); return M('MULTIPLY',ring,t.step(t.noise(s*1.3,2),.40,.45)),None
    if name=='giraffe': return M('SUBTRACT',1.,t.step(t.edge(s,.85,t.warp(5,.04)),.055,.085)),None
    if name in('cow','koi'): return t.step(t.noise(s,2,.45,.3),.54,.555),None
    if name=='spots': return M('SUBTRACT',1.,t.step(t.vor(s,rand=.9,v=t.warp(5,.05)).outputs['Distance'],.30,.335)),None
    if name=='dots': return M('SUBTRACT',1.,t.step(t.vor(s,rand=.35).outputs['Distance'],.30,.325)),None
    if name=='seeds': return M('SUBTRACT',1.,t.step(t.vor(s,rand=.35,v=t.vm('MULTIPLY',v,(1.,1.,.62))).outputs['Distance'],.13,.17)),None
    if name in('lava','cracks'): return M('SUBTRACT',1.,t.step(t.edge(s,1.,t.warp(5,.12)),.012,.075)),None
    if name=='kintsugi': return M('SUBTRACT',1.,t.step(t.edge(s,1.,t.warp(4,.16)),.017,.024)),None
    if name=='crackle': return M('SUBTRACT',1.,t.step(t.edge(s,1.,t.warp(7,.05)),.004,.022)),None
    if name=='moss': nz=t.sep(t.n('NewGeometry').outputs['Normal'])[2]; f=t.step(M('ADD',M('MULTIPLY',nz,.42),t.noise(s*1.6,6,.7)),.58,.72); return f,t.mix(t.noise(40,4,.7),HL('#33591a'),HL('#8dbb3e'))
    if name=='drip': x,y,z=t.sep(v)[:3]; n=t.noise(4.5,2,.4,0,t.vm('MULTIPLY',v,(1.,1.,.06))); return M('SUBTRACT',1.,t.step(M('ADD',z,M('MULTIPLY',n,.75)),.93,.955)),None
    if name=='china':
        d=t.vor(s*.72,rand=.75).outputs['Distance']; ring=M('MULTIPLY',t.step(d,.225,.24),M('SUBTRACT',1.,t.step(d,.295,.31))); dot=M('SUBTRACT',1.,t.step(d,.10,.115)); q=t.vor(s*3.4,rand=.5).outputs['Distance']; pet=M('MULTIPLY',M('SUBTRACT',1.,t.step(q,.36,.40)),M('MULTIPLY',t.step(d,.12,.13),M('SUBTRACT',1.,t.step(d,.205,.215)))); vine=M('MULTIPLY',M('SUBTRACT',1.,t.step(M('ABSOLUTE',M('SUBTRACT',t.noise(s*.55,1.,.4),.5)),.009,.016)),t.step(d,.33,.35)); return M('MAXIMUM',M('MAXIMUM',ring,dot),M('MAXIMUM',pet,vine)),None
    if name=='newsprint':
        x,y,z=t.sep(v)[:3]; lines=t.step(M('FRACT',M('MULTIPLY',z,s*4.6)),.48,.54); words=t.step(t.noise(1.,1.,.5,0,t.vm('MULTIPLY',t.vm('ADD',v,t.vm('SCALE',t.vm('FLOOR',t.vm('MULTIPLY',v,(0.,0.,s*4.6))),7.3)),(70.,70.,1.))),.44,.49); return M('MULTIPLY',lines,words),None
    if name=='patches':
        c=t.vm('FLOOR',t.vm('SCALE',t.vm('ADD',v,(.05,.03,.02)),float(s))); f=t.vm('FRACTION',t.vm('SCALE',t.vm('ADD',v,(.05,.03,.02)),float(s))); X=t.sep(f); m=None
        for i in range(3): e=t.step(M('PINGPONG',X[i],.5),.0,.045); m=e if m is None else M('MINIMUM',m,e)
        return m,t.ramp(t.rand(c),const_ramp(CANDY))
    if name=='terrazzo': q=t.vor(s,v=t.warp(9,.03)); r=t.rv(q.outputs['Color']); m=M('MULTIPLY',t.step(t.edge(s,1.,t.warp(9,.03)),.07,.085),t.step(r,.40,.405)); return m,t.ramp(r,[(0,HL('#e07a5f')),(.5,HL('#3d6a72')),(.62,HL('#e9b44c')),(.74,HL('#d1495b')),(.86,HL('#5a5350'))])
    if name=='stained': q=t.vor(s*.75); e=t.step(t.edge(s*.75),.035,.05); return 1.,t.mix(e,HL('#1b1822'),t.ramp(t.rv(q.outputs['Color']),const_ramp(GLASS)))
    if name=='cloisonne': return M('SUBTRACT',1.,t.step(t.edge(s,.8,t.warp(4,.1)),.03,.04)),None
    if name=='rainbow': z=t.sep(v)[2]; return 1.,t.ramp(M('DIVIDE',M('ADD',M('FLOOR',M('DIVIDE',z,.0945)),.5),16.5),const_ramp(RAIN[::-1]+RAIN[:4]))
    if name=='camo': return 1.,t.ramp(t.noise(s*.8,2,.45,.4),[(0,HL('#39452a')),(.44,HL(p[0])),(.53,HL('#c9bd90')),(.60,HL('#6f5236'))])
    if name=='opal': q=t.vor(s,'SMOOTH_F1',v=t.warp(3,.3)); return t.step(t.noise(s*.9,3),.35,.6),t.mix(.45,q.outputs['Color'],(1,1,1,1))
    if name=='galaxy': n=t.noise(s*.8,6,.62,1.1); return 1.,t.ramp(n,[(.0,HL('#0d0630')),(.42,HL('#2a1470')),(.55,HL('#7a35d6')),(.66,HL('#ff6fce')),(.78,HL('#ffe3f4'))],False)
    if name=='circuit':
        w=t.vm('SCALE',t.vm('ADD',v,(.033,.021,.017)),float(s)); c=t.vm('FLOOR',w); X=t.sep(t.vm('FRACTION',w)); o=None
        for i,off in((1,(3.,1.,7.)),(2,(5.,9.,2.))): ln=M('MULTIPLY',M('SUBTRACT',1.,t.step(M('ABSOLUTE',M('SUBTRACT',X[i],.5)),.045,.065)),t.step(t.rand(t.vm('ADD',c,off)),.45,.46)); o=ln if o is None else M('MAXIMUM',o,ln)
        d=t.vm('LENGTH',t.vm('SUBTRACT',t.vm('FRACTION',w),(.5,.5,.5)),out=1); pad=M('MULTIPLY',M('SUBTRACT',1.,t.step(d,.24,.27)),t.step(t.rand(c),.55,.56)); return M('MAXIMUM',o,pad),None
    raise KeyError(name)
def body(st,eye=False):
    t=T(st['name']+('_e' if eye else '')); p=st['pal'] or ('#8a6fd1','#6a4fb3','#f8ead0','#e8663d'); col=t.n('VertexColor',layer_name='Col').outputs[0]; M=t.math
    if st.get('kind')=='toon':
        N=t.n('NewGeometry').outputs['Normal']; li=t.vm('DOT_PRODUCT',N,tuple(Vector((-.62,-.52,.70)).normalized()),1); w=t.tc.outputs['Window']; sr=st.get('screen'); ink=HL(st['ink']) if st.get('ink') else None; base=col
        if sr is None: c=t.mix(1.,base,t.ramp(M('MULTIPLY_ADD',li,.5,.5),[(0,(.36,.33,.48,1)),(.40,(.70,.68,.80,1)),(.62,(1,1,1,1))]),'MULTIPLY')
        elif sr=='halftone': q=t.n('VectorRotate',rotation_type='Z_AXIS'); t.s(q.inputs[0],w); q.inputs['Angle'].default_value=.5; d=t.vm('LENGTH',t.vm('MULTIPLY',t.vm('SUBTRACT',t.vm('FRACTION',t.vm('SCALE',q.outputs[0],62.)),(.5,.5,.5)),(1.,1.,0.)),out=1); rad=M('MULTIPLY_ADD',li,-.55,.40); c=t.mix(M('MULTIPLY',t.step(M('SUBTRACT',rad,d),-.03,.03),0. if eye else 1.),base,t.mix(1.,base,(.42,.22,.42,1),'MULTIPLY'))
        elif sr in('hatch','woodcut'):
            X=t.sep(t.warp(9,.012,w)); dk=None
            if sr=='hatch':
                for k,(ax,ay,th,f) in enumerate(((1,1,.80,84.),(1,-1,.45,84.),(1,.2,.12,96.))): u=M('FRACT',M('MULTIPLY',M('ADD',M('MULTIPLY',X[0],float(ax)),M('MULTIPLY',X[1],float(ay))),f)); l=M('MULTIPLY',M('SUBTRACT',1.,t.step(M('ABSOLUTE',M('SUBTRACT',u,.5)),.14,.27)),M('SUBTRACT',1.,t.step(li,th-.10,th+.06))); dk=l if dk is None else M('MAXIMUM',dk,l)
                dk=M('MULTIPLY',dk,t.step(t.noise(120,3,.7),.25,.5))
            else: o=t.sep(t.warp(5,.05)); u=M('FRACT',M('MULTIPLY',M('ADD',o[2],M('MULTIPLY',o[1],.35)),27.)); th=M('MULTIPLY_ADD',li,-.55,.43,True); dk=t.step(M('SUBTRACT',th,M('ABSOLUTE',M('SUBTRACT',u,.5))),-.03,.03)
            c=t.mix(M('MULTIPLY',dk,0. if eye else 1.),base,ink)
        elif sr=='grain': g=t.rand(t.vm('FLOOR',t.vm('SCALE',w,300.))); c=base if eye else t.mix(t.step(M('SUBTRACT',M('MULTIPLY_ADD',li,-.62,.52),g),-.05,.05),base,ink)
        else: e=t.n('LayerWeight').outputs['Facing']; n=t.noise(4,5,.65,.6); c=t.mix(M('MULTIPLY',t.step(n,.40,.70),.55),base,(1,1,1,1)); c=t.mix(M('MULTIPLY',t.step(e,.55,.95),.45),c,t.mix(1.,base,(.45,.5,.75,1),'MULTIPLY')); c=t.mix(M('MULTIPLY',M('SUBTRACT',1.,t.step(li,-.3,.5)),.50),c,t.mix(1.,base,(.5,.52,.8,1),'MULTIPLY')); c=base if eye else c
        if st.get('edges') and not eye: q=t.n('Wireframe'); q.inputs[0].default_value=.0055; c=t.mix(q.outputs[0],c,HL(st['edges']))
        em=t.n('Emission'); t.s(em.inputs[0],c); t.L.new(em.outputs[0],t.out.inputs[0]); return t.m
    B=t.n('BsdfPrincipled'); I=B.inputs; t.L.new(B.outputs[0],t.out.inputs[0])
    if eye: t.s(I['Base Color'],col); I['Roughness'].default_value=.07; I['Coat Weight'].default_value=1.; return t.m
    g=st.get; c=col; rough=g('rough',.5); metal=g('metal',0.)
    if g('pat'):
        nm,s,amt,hx=g('pat'); f,cc=pattern(t,nm,s,p)
        if nm=='patches': c=t.mix(.93,col,cc); c=t.mix(M('SUBTRACT',1.,f),c,HL('#fff7ea'))
        else:
            f=M('MULTIPLY',f,amt); own=t.step(t.rv(t.n('VertexColor',layer_name='Col').outputs[0]),0,1)
            if nm in('tiger','leopard','zebra','giraffe','cow','spots','dots','koi','china','melon','seeds','cloisonne','circuit','stripes'): f=M('MULTIPLY',f,t.face)if hasattr(t,'face') else f
            c=t.mix(f,col,cc if cc is not None else HL(hx))
        if nm in('kintsugi','cloisonne','circuit'): metal=M('MULTIPLY',f,1.); rough=M('MULTIPLY_ADD',f,.22-rough,rough)
        if nm=='lava': I['Emission Strength'].default_value=0.; t.s(I['Emission Color'],HL('#ff4a08')); t.s(I['Emission Strength'],M('MULTIPLY',f,5.))
        if nm=='galaxy': q=t.vor(34); star=M('MULTIPLY',M('SUBTRACT',1.,t.step(q.outputs['Distance'],.05,.11)),t.step(t.rv(q.outputs['Color']),.55,.6)); t.s(I['Emission Color'],(1,1,1,1)); t.s(I['Emission Strength'],M('MULTIPLY',star,2.5)); c=t.mix(star,c,(1,1,1,1))
    t.s(I['Base Color'],c); t.s(I['Roughness'],rough); t.s(I['Metallic'],metal)
    for k,n in(('coat','Coat Weight'),('sheen','Sheen Weight'),('trans','Transmission Weight'),('ior','IOR'),('film','Thin Film Thickness')):
        if g(k): I[n].default_value=float(g(k))
    if g('coat'): I['Coat Roughness'].default_value=.05
    if g('sheen'): I['Sheen Roughness'].default_value=.45; t.s(I['Sheen Tint'],t.mix(.5,col,(1,1,1,1)))
    if g('film'): I['Thin Film IOR'].default_value=1.9
    if g('sss'): I['Subsurface Weight'].default_value=g('sss'); I['Subsurface Scale'].default_value=.07; I['Subsurface Radius'].default_value=(1.,.6,.45)
    if g('emit'): t.s(I['Emission Color'],c); I['Emission Strength'].default_value=g('emit')
    if g('bump'): nm,s,amt=g('bump')[:3]; b=t.n('Bump'); b.inputs['Strength'].default_value=min(1,abs(amt)); b.invert=amt<0; b.inputs['Distance'].default_value={'finger':.018,'crinkle':.07,'leather':.012,'pits':.02,'cracks':.03,'patches':.018,'seeds':.02}.get(nm,.008); t.s(b.inputs['Height'],pattern(t,nm,s,p)[0]); t.L.new(b.outputs[0],I['Normal'])
    return t.m
def link(m): o=bpy.data.objects.new(m.name,m); sc.collection.objects.link(o); return o
# stage: one seamless sweep, so there is no horizon line
n=40; an=np.linspace(0,math.pi/2,16); prof=[(-30,0)]+[(3.2+2.6*math.sin(x),2.6*(1-math.cos(x))) for x in an]+[(5.8,30)]; d=Vector((1,1,0)).normalized(); e=Vector((1,-1,0)).normalized(); SV=[];SF=[]
for a_,z in prof:
    for s_ in(-40,40): SV.append(tuple(d*a_+e*s_+Vector((0,0,z))))
for i in range(len(prof)-1): SF.append((2*i,2*i+1,2*i+3,2*i+2))
sm=bpy.data.meshes.new('stage'); sm.from_pydata(SV,[],SF); sm.polygons.foreach_set('use_smooth',[True]*len(SF)); stage=link(sm); fl=T('floor'); fb=fl.n('BsdfPrincipled'); fl.L.new(fb.outputs[0],fl.out.inputs[0]); fb.inputs['Roughness'].default_value=.9; fb.inputs['Specular IOR Level'].default_value=.1; sm.materials.append(fl.m)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']
for p_,en,sz in(((-3.6,-3.9,4.8),300,2.6),((3.6,-3.4,2.6),110,3.2),((.6,3.6,4.4),230,2.4)):
    l=bpy.data.lights.new('l','AREA'); l.energy=en; l.size=sz; q=link(l); q.location=p_; q.rotation_euler=(Vector((0,0,.7))-Vector(p_)).to_track_quat('-Z','Y').to_euler()
cam=bpy.data.cameras.new('c'); cam.lens=87; q=link(cam); sc.camera=q; q.location=(-4.7,-4.5,2.2); q.rotation_euler=(Vector((.02,.17,.76))-q.location).to_track_quat('-Z','Y').to_euler()
em,ec=mesh('eyes'); eo=link(em); EV=np.zeros(len(ec)*3,np.float32); em.vertices.foreach_get('co',EV); EV=EV.reshape(-1,3); EN=np.array([v.normal[:] for v in em.vertices]); cur=None; co=None
for i,st in TODO:
    t0=time.time()
    try:
        m,c=mesh(st['geo'])
        if co is None or co.data is not m:
            if co: old=co.data; bpy.data.objects.remove(co); GEO.pop(old.name,None); bpy.data.meshes.remove(old)
            co=link(m)
        p=st['pal']; mono=st['group'] in('Precious','Stone and earth','Wood and paper') and st['name'] not in('Gem encrusted','Opal','Rainbow paper stack','Craft paper collage','Folded paper'); mono|=st['name'] in('Green copper','Blueprint','Pencil sketch','Woodcut','Two-colour print','Milk chocolate','White chocolate','Glazed honey','Carbon fibre')
        paint(m,recolour(c,p,0. if st.get('pat') else .2 if mono or st.get('metal',0)>.5 else 1.,mono or st.get('metal',0)>.5)); push={'layers':.024,'slices':.024,'contour':.026}.get(st['geo'],0.); em.vertices.foreach_set('co',(EV+EN*push).astype(np.float32).ravel()); em.update()
        paint(em,eyetone(ec,p,st.get('ink')) if mono and p else ec[:,:3]); m.materials.clear(); m.materials.append(body(st)); em.materials.clear(); em.materials.append(body(st,True)); hull=None
        b=HL(st['bg']); fb.inputs['Base Color'].default_value=b; bg.inputs[0].default_value=(*[x*.35+.65*np.mean(b[:3])*.5+.33 for x in b[:3]],1); bg.inputs[1].default_value=.55
        if st.get('metal',0)>.5: bg.inputs[0].default_value=(*[.72+.28*x for x in b[:3]],1); bg.inputs[1].default_value=.85
        if st.get('outline'):
            z=np.load(f'{GD}/smooth.npz'); hm=bpy.data.meshes.new('hull'); v=z['v'][:,[0,2,1]].copy(); v[:,1]*=-1; f=z['f']; fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); vn=np.zeros_like(v); [np.add.at(vn,f[:,k],fn) for k in range(3)]; vn/=np.maximum(np.linalg.norm(vn,axis=1,keepdims=True),1e-9); v=v+vn*st['outline']
            hm.vertices.add(len(v)); hm.vertices.foreach_set('co',v.ravel()); hm.loops.add(len(f)*3); hm.loops.foreach_set('vertex_index',f.ravel()); hm.polygons.add(len(f)); hm.polygons.foreach_set('loop_start',np.arange(len(f))*3); hm.update(); hull=link(hm); hull.visible_shadow=False; hull.visible_diffuse=False; hull.visible_glossy=False
            t=T('hull'); x=t.n('MixShader'); tr=t.n('BsdfTransparent'); ek=t.n('Emission'); ek.inputs[0].default_value=HL(st.get('ink') or '#1d1626'); t.L.new(t.n('NewGeometry').outputs['Backfacing'],x.inputs[0]); t.L.new(tr.outputs[0],x.inputs[1]); t.L.new(ek.outputs[0],x.inputs[2]); t.L.new(x.outputs[0],t.out.inputs[0]); hm.materials.append(t.m)
        sc.cycles.samples=SP; sc.render.filepath=f'{OD}/r/{i:03d}.png'; bpy.ops.render.render(write_still=True); mk=f"{OD}/m/{st['geo']}"
        if not os.path.exists(mk+'_eye.png'):
            stage.hide_render=True; sc.render.film_transparent=True; sc.cycles.samples=4; sc.render.filepath=mk+'.png'; bpy.ops.render.render(write_still=True); co.is_holdout=True; sc.render.filepath=mk+'_eye.png'; bpy.ops.render.render(write_still=True); co.is_holdout=False; stage.hide_render=False; sc.render.film_transparent=False
        if hull: bpy.data.objects.remove(hull); bpy.data.meshes.remove(hm)
        for x in list(bpy.data.materials):
            if x.users==0: bpy.data.materials.remove(x)
        print(f"DONE {i:03d} {st['name']} {time.time()-t0:.1f}s",flush=True)
    except Exception as ex: import traceback; print('FAILED',i,st['name'],repr(ex)[:160],traceback.format_exc().splitlines()[-4][:120],flush=True)
