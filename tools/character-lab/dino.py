"""Dino: a young stegosaurus on four legs. Leathery skin, two rows of back plates, tail spikes."""
import sys,multiprocessing as mp; from kit import *
out=sys.argv[1]; st=float(sys.argv[2]) if len(sys.argv)>2 else .010
LO,HI=(-.72,-.05,-1.62),(.72,1.62,1.22); SK,DK,BE,HN='#8a6fd1','#6a4fb3','#f4e3c6','#fbf0d8'
TL=curve([(0,.72,-.52),(0,.60,-.86),(0,.60,-1.16),(0,.76,-1.42)],36); TR=np.linspace(.290,.058,36)
LEG=[(.245,.50,.20,.265,.24),(.265,.52,-.36,.285,-.34)]                                  # hip x,y,z and foot x,z for front and back
def skin():
    s=Sculpt(LO,HI,st); s.add(s.ell((0,.74,-.10),(.395,.395,.56)),SK,.01); s.add(s.tube(TL,TR),SK,.12)
    s.add(s.cone((0,.86,.26),(0,1.10,.62),.285,.235),SK,.12); s.add(s.ell((0,1.20,.70),(.345,.310,.335)),SK,.08); s.add(s.ell((0,1.085,.93),(.245,.175,.190)),SK,.11)
    for x in(-1,1):
        s.add(s.ell((x*.195,1.305,.845),(.135,.135,.125)),SK,.07)
        for hx,hy,hz,fx,fz in LEG:
            s.add(s.cone((x*hx,hy,hz),(x*fx,.14,fz),.175,.140),SK,.07); s.add(s.ell((x*fx,.085,fz+.045),(.165,.100,.195)),SK,.05)
            for a in(-.62,0,.62): s.add(s.ell((x*fx+.150*np.sin(a),.055,fz+.050+.185*np.cos(a)),(.046,.050,.040)),HN,.010)                                      # toenails
    off=np.ones_like(s.X)                                                                  # cream stays on the belly and chest, off the legs
    for hx,hy,hz,fx,fz in LEG: q=np.clip((np.hypot(np.abs(s.X)-(hx+fx)/2,s.Z-(hz+fz)/2)-.165)/.07,0,1); off=np.minimum(off,np.maximum(q,np.clip((s.Y-.50)/.12,0,1)))
    und=off*np.clip((.60-s.Y)/.12,0,1)*np.clip((.26-np.abs(s.X))/.07,0,1)*np.clip((s.Z+1.05)/.35,0,1)*(s.Z<.45)*np.clip((s.Y-.31)/.05,0,1); s.tint(und,BE); s.tint(np.clip((1.095-s.Y)/.06,0,1)*np.clip((s.Z-.62)/.16,0,1)*(s.Y>.72),BE)
    s.tint(off*np.clip((.93-s.Y)/.1,0,1)*np.clip((s.Z-.34)/.10,0,1)*np.clip((.20-np.abs(s.X))/.07,0,1)*(s.Y>.45),BE)
    rng=np.random.default_rng(11)                                                          # spots, the same on both sides
    for i in range(15):
        z=.34-1.28*(i+.5)/15; y=(.985,.845,.915)[i%3]+rng.uniform(-.02,.02)-.16*max(0,-.45-z)/.5; r=rng.uniform(.026,.056)*(1 if z>-.6 else .7); x0=.33 if z>-.5 else .17
        d=np.sqrt(((np.abs(s.X)-x0)*.6)**2+(s.Y-y)**2+(s.Z-z)**2)-r; s.tint(.85*soft(d,.016),DK)
    for x in(-1,1):
        s.cut(s.ell((x*.075,1.150,1.108),(.018,.014,.03)),.014,'#4b3690'); s.tint(.85*soft(np.sqrt((s.X-x*.275)**2+(s.Y-1.125)**2+(s.Z-.90)**2)-.03,.075),'#f08fa0')
    def zs(x,y): c=s.d[int(round((x-LO[0])/st)),int(round((y-LO[1])/st))]; return float(LO[2]+st*np.where(c<0)[0].max())
    sm=curve([(x,y,zs(x,y)+.003) for x,y in((-.195,1.075),(-.105,1.030),(0,1.012),(.105,1.030),(.195,1.075))],16); s.cut(s.tube(sm,np.r_[np.linspace(.009,.021,8),np.linspace(.021,.009,8)]),.010,'#6b2f45')
    for x in(-1,1):
        s.cut(s.ell((x*.198,1.310,.945),(.098,.112,.09)),.012); E=(x*.198,1.310,.900)
        lid=np.maximum(s.ell(E,(.116,.130,.108)),1.411-s.Y); s.add(lid,'#7a5fc4',.012); low=np.maximum(s.ell(E,(.112,.126,.105)),s.Y-1.232-1.6*(s.X-x*.198)**2); s.add(low,SK,.012)
        side=np.maximum(s.ell(E,(.114,.128,.106)),.268+.9*np.maximum(s.Z-.92,0)-x*s.X); s.add(side,SK,.014)
    s.d=np.maximum(s.d,.0-s.Y); return s.mesh('skin')
def eyes():
    e=Sculpt((-.36,1.12,.74),(.36,1.50,1.06),.005)
    for x in(-1,1): e.add(e.ell((x*.198,1.310,.900),(.098,.112,.092)),'#fbf7ee',.001)
    for x in(-1,1):
        cx,cy=x*.190,1.308; r=np.sqrt((e.X-cx)**2+((e.Y-cy)/1.10)**2); f=(e.Z>.90)
        e.tint(f*soft(r-.076,.006),'#1f5f63'); e.tint(f*soft(r-.067,.016)*np.clip((1.338-e.Y)/.09,0,1),'#45c0b4'); e.tint(f*soft(r-.048,.005),'#12131a')
        for dx,dy,R in((.025,.027,.019),(-.021,-.029,.009)): e.tint(f*soft(np.sqrt((e.X-cx-dx)**2+(e.Y-cy-dy)**2)-R,.004),'#ffffff')
    return e.mesh('eyes')
def plate(base,d,fwd,L,W):
    """One kite-shaped back plate: thick at the root, thin at the rim, ridged like horn."""
    m=trimesh.creation.uv_sphere(1,count=[26,40]); m.apply_transform([[0,0,1,0],[0,1,0,0],[-1,0,0,0],[0,0,0,1]]); v=m.vertices; u=(v[:,0]+1)/2; ph=np.sqrt(np.maximum(1-v[:,0]**2,1e-9)); a=v[:,1]/np.maximum(ph,.05)
    prof=np.interp(u,[0,.12,.38,.62,.85,1],[.50,.72,1,.80,.36,0]); prof=prof*np.minimum(1,ph*2.2); y=np.clip(a,-1,1)*W*prof; t=np.sign(v[:,2])*np.sqrt(np.maximum(1-np.clip(a,-1,1)**2,0))*.044*(1-.55*u)*np.minimum(1,ph*2)*(1+.10*np.sin(a*9))
    d=n_(d); f=n_(np.array(fwd)-np.dot(fwd,d)*d); nn=np.cross(d,f); p=np.array(base)+np.outer(u*L,d)+np.outer(y,f)+np.outer(t,nn)
    edge=np.clip((np.maximum(np.abs(a),u*1.02)-.55)/.45,0,1); c=H('#e8663d')+(H('#ffc857')-H('#e8663d'))*edge[:,None]; c=c*(1-.16*np.clip(np.sin(a*9)*-1,0,1)[:,None])
    return trimesh.Trimesh(p,m.faces,vertex_colors=(np.clip(c,0,1)*255).astype(np.uint8),process=False)
def plates():
    P=[]
    for z,y,L,W,w in((.50,1.235,.20,.085,.085),(.33,1.120,.28,.120,.115),(.11,1.095,.38,.160,.135),(-.14,1.115,.44,.185,.145),(-.40,1.065,.38,.165,.135),(-.63,.945,.29,.130,.110),(-.84,.820,.21,.095,.085)):
        for x in(-1,1): P.append(plate((x*w,y-.055,z),(x*.34,1,-.10),(0,0,1),L,W))
    return trimesh.util.concatenate(P)
def spikes():
    s=Sculpt((-.5,.45,-1.62),(.5,1.25,-1.0),.007)
    for z,y in((-1.20,.66),(-1.35,.76)):
        for x in(-1,1): a=np.array([x*.035,y,z]); s.add(s.tube(curve([a,a+[x*.15,.11,-.03],a+[x*.24,.26,-.07]],9),np.linspace(.050,.010,9)),HN,.004)
    for x in(-1,1): s.tint(np.clip((.16-np.abs(s.X))/.10,0,1),'#e2c79a')
    return s.mesh('spikes')
F=dict(skin=(skin,.5),eyes=(eyes,.08),plates=(plates,.42),spikes=(spikes,.35))
def go(n): return F[n][0]()
if __name__=='__main__':
    with mp.get_context('fork').Pool(4) as p: R=p.map(go,list(F),chunksize=1)
    save(out,{n:(m,F[n][1]) for n,m in zip(F,R)})
