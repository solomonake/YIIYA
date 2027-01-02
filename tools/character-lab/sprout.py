"""Sprout: a small tree spirit. Carved wood body, mossy scarf, a crown of separate leaves."""
import sys,multiprocessing as mp; from kit import *
out=sys.argv[1]; st=float(sys.argv[2]) if len(sys.argv)>2 else .010
LO,HI=(-1.05,-.05,-.62),(1.05,1.75,.72); BK,BD,FC='#9a663c','#5d3a20','#d6a06a'
A0=[(-.24,.86,.02),(-.45,.74,.06),(-.60,.60,.14)]; D0,N0=n_((-.45,-.80,.32)),n_((-.5,.1,.85))
A1,D1,N1=(mirror(A0),D0*[-1,1,1],N0*[-1,1,1]) if REST else ([(.24,.88,.02),(.50,.84,.08),(.68,1.03,.16)],n_((.42,.90,.08)),n_((-.1,0,1)))
def wood():
    s=Sculpt(LO,HI,st); th=np.arctan2(s.X,s.Z)
    s.add(s.cone((0,.40,0),(0,.86,0),.345,.255),BK,.01); s.add(s.ell((0,1.20,0),(.45,.385,.40)),BK,.16)
    for x in(-1,1):
        s.add(s.cone((x*.19,.34,0),(x*.22,.13,.02),.150,.125),BK,.08)
        for dx,dz,L in((.0,1,.24),(.75,.65,.20),(-.60,.80,.17)): d=n_((x*dx,0,dz)); b=np.array([x*.20,.075,.03]); s.add(s.tube(curve([b,b+d*L*.6+[0,.012,0],b+d*L+[0,-.025,0]],6),np.linspace(.078,.036,6)),BK,.05)
        s.add(s.cone((x*.20,.07,0),(x*.20,.06,-.13),.07,.035),BK,.05)
    for P in(A0,A1): s.add(s.tube(curve(P,10),np.linspace(.092,.066,10)),BK,.05)
    for x in(-1,1): k=np.array([x*.43,.77 if x<0 or REST else .85,.06]); s.add(s.tube([k,k+[x*.05,.10,-.05],k+[x*.10,.15,-.05]],[.034,.026,.018]),BK,.025)
    face=np.sqrt((s.X/.335)**2+((s.Y-1.185)/.265)**2)-1; fm=soft(np.maximum(face+.10,0)*.30,.10)*(s.Z>.05); w=np.cos(th*13)                                    # bark grooves follow the trunk and fade out at the face
    g=np.clip(1-np.abs(np.sin(s.X*19+1.5*np.sin(s.Y*7)+.5*np.sin(s.Y*17)+2.2*np.sin(s.Z*6)))*3.2,0,1)*(1-fm)*np.clip((s.Y-.13)/.1,0,1)
    s.d=s.d+.016*g.astype(np.float32); s.tint(.75*g,BD); s.tint(fm,FC);
    for r in(.35,.62,.85): s.tint(.28*soft(np.abs(face+1-r),.035)*(s.Z>.1)*(face<0),'#c99a5f')                                                          # faint growth rings
    hand(s,A0[-1],D0,N0,BK,'#c48a52',.92); hand(s,A1[-1],D1,N1,BK,'#c48a52',.92)
    s.add(s.ell((0,1.155,.405),(.050,.042,.045)),'#b87c48',.03)
    def zs(x,y): c=s.d[int(round((x-LO[0])/st)),int(round((y-LO[1])/st))]; return float(LO[2]+st*np.where(c<0)[0].max())                                # depth of the wood surface at (x, y)
    sm=curve([(x,y,zs(x,y)+.004) for x,y in((-.150,1.095),(-.080,1.050),(0,1.034),(.080,1.050),(.150,1.095))],16); s.cut(s.tube(sm,np.r_[np.linspace(.010,.024,8),np.linspace(.024,.010,8)]),.010,'#6b2f2c')
    for x in(-1,1):
        s.tint(.85*soft(np.sqrt((s.X-x*.245)**2+(s.Y-1.105)**2+(s.Z-.33)**2)-.02,.065),'#e58f6c'); s.cut(s.ell((x*.155,1.235,.365),(.090,.108,.08)),.012)
        lid=np.maximum(s.ell((x*.155,1.235,.335),(.104,.122,.094)),1.336-s.Y); s.add(lid,'#b98352',.012); low=np.maximum(s.ell((x*.155,1.235,.335),(.100,.117,.090)),s.Y-1.152-1.6*(s.X-x*.155)**2); s.add(low,'#c9925d',.012)
    s.d=np.maximum(s.d,.0-s.Y); return s.mesh('wood')
def eyes():
    e=Sculpt((-.32,1.05,.15),(.32,1.42,.5),.005)
    for x in(-1,1): e.add(e.ell((x*.155,1.235,.335),(.088,.106,.076)),'#fbf7ee',.001)
    for x in(-1,1):
        cx,cy=x*.148,1.232; r=np.sqrt((e.X-cx)**2+((e.Y-cy)/1.12)**2); f=(e.Z>.33)
        e.tint(f*soft(r-.066,.006),'#2f5a2c'); e.tint(f*soft(r-.058,.016)*np.clip((1.262-e.Y)/.08,0,1),'#86b94a'); e.tint(f*soft(r-.041,.005),'#14150f')
        for dx,dy,R in((.022,.026,.017),(-.018,-.026,.008)): e.tint(f*soft(np.sqrt((e.X-cx-dx)**2+(e.Y-cy-dy)**2)-R,.004),'#ffffff')
    return e.mesh('eyes')
def moss():
    s=Sculpt((-.5,.55,-.5),(.5,1.05,.55),min(st,.009)); bump=.011*np.sin(s.X*47+np.sin(s.Z*31))*np.sin(s.Y*53+s.X*9)*np.sin(s.Z*44+1)+.006*np.sin(s.X*91)*np.sin(s.Y*87)*np.sin(s.Z*95)
    s.add(s.torus((0,.855,0),.275,.072,1,1,-.06)+bump,'#6f9a3c',.01); s.add(s.cone((.13,.84,.30),(.17,.66,.35),.062,.050)+bump,'#6f9a3c',.05); s.add(s.cone((.10,.84,.31),(.06,.69,.36),.055,.045)+bump,'#5f8a33',.04)
    s.tint(np.clip(bump/.012,0,1)*.7,'#a3c95c'); return s.mesh('moss')
def leaf(base,d,up,L,W,droop,c0,c1):
    m=trimesh.creation.uv_sphere(1,count=[14,22]); m.apply_transform([[0,0,1,0],[0,1,0,0],[-1,0,0,0],[0,0,0,1]]); v=m.vertices; u=(v[:,0]+1)/2; ph=np.sqrt(np.maximum(1-v[:,0]**2,1e-9)); a=v[:,1]
    wid=W*(1.25*(1-u)**.55)*(.35+.65*np.minimum(u*3,1)); y=a*wid; cup=.22*np.abs(y); h=v[:,2]*.016+cup-droop*L*u**2
    d=n_(d); sd=n_(np.cross(up,d)); nn=np.cross(d,sd); p=np.array(base)+np.outer(u*L,d)+np.outer(y,sd)+np.outer(h,nn)
    rib=np.exp(-(a/np.maximum(ph,.05)/.14)**2)*(u>.03)*(u<.96); vein=np.clip(np.sin((u*9-np.abs(a/np.maximum(ph,.05))*1.6)*2*np.pi)*2-1,0,1)*.18
    c=H(c0)+(H(c1)-H(c0))*u[:,None]; c=c*(1-vein[:,None])+H('#3f6f2f')*vein[:,None]; c=c*(1-.6*rib[:,None])+H('#dbeb9c')*.6*rib[:,None]
    return trimesh.Trimesh(p,m.faces,vertex_colors=(np.clip(c,0,1)*255).astype(np.uint8),process=False)
def leaves():
    L=[]; rng=np.random.default_rng(7); C=[('#3f7f35','#6fb04a'),('#4f9440','#8cc755'),('#5fa548','#a9d867')]; c0=np.array([0,1.30,-.02]); R=np.array([.40,.34,.37])
    c0=np.array([0,1.27,-.02]); R=np.array([.445,.375,.400])
    for row,(po0,n,ln,w) in enumerate([(112,17,.27,.125),(94,19,.29,.135),(76,18,.30,.14),(58,15,.30,.14),(40,11,.28,.13),(21,7,.25,.115)]):     # shingled rows, lowest first, like thatch
        for i in range(n):
            az=2*np.pi*(i+.5*(row%2))/n+rng.uniform(-.07,.07); z=np.cos(az); po=po0+rng.uniform(-4,4)
            if z>.30 and po>50: continue                                                                     # open the crown over the face
            a=np.radians(po); o=np.array([np.sin(az)*np.sin(a),np.cos(a),np.cos(az)*np.sin(a)]); t=np.array([np.sin(az)*np.cos(a),-np.sin(a),np.cos(az)*np.cos(a)]); nr=n_(o/R)
            k=ln*rng.uniform(.9,1.12)*(.80 if z>.30 else 1); L.append(leaf(c0+o*R-t*.07,t+nr*(.20+.10*rng.random()),nr,k,w*rng.uniform(.92,1.08),.10,*C[min(2,(row+int(rng.integers(0,3)))//3)]))
    top=np.array([.03,1.90,0]); L+=[leaf(top,(-.75,.62,.2),(0,1,0),.33,.12,.30,*C[2]),leaf(top,(.8,.55,.1),(0,1,0),.37,.13,.34,*C[2])]
    s=Sculpt((-.15,1.5,-.15),(.15,2.08,.15),.007); s.add(s.tube(curve([(0,1.54,0),(-.015,1.72,0),(.03,1.91,0)],10),np.linspace(.030,.018,10)),'#8cc755',.01); return trimesh.util.concatenate(L+[s.mesh('stem')])
F=dict(wood=(wood,.72),eyes=(eyes,.08),moss=(moss,.9),leaves=(leaves,.5))
def go(n): return F[n][0]()
if __name__=='__main__':
    with mp.get_context('fork').Pool(4) as p: R=p.map(go,list(F),chunksize=1)
    save(out,{n:(m,F[n][1]) for n,m in zip(F,R)})
