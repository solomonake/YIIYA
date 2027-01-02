"""Tobi round 3. Skin, coat and boots are sculpted at the same time in three processes."""
import os
import sys,json,numpy as np,trimesh,multiprocessing as mp
from sculpt import *
out=sys.argv[1]; st=float(sys.argv[2]) if len(sys.argv)>2 else .009
LO,HI=(-1.08,-.05,-1.15),(1.12,2.15,.75)
SK,LT,BEL,COR,DK='#3f9c97','#5cb5ad','#f3dfbd','#ef7d6a','#24464a'
n_=lambda v: np.array(v,float)/np.linalg.norm(v)
# arm paths: resting arm on -x, waving arm on +x. (shoulder, elbow, wrist), then hand direction and palm normal
ARM={-1:([(-.20,1.07,0),(-.43,.90,.05),(-.555,.755,.13)],n_((-.42,-.82,.30)),n_((-.55,.0,.80))),
      1:([(.20,1.06,0),(.47,.865,.08),(.665,.955,.20)],n_((.50,.86,.10)),n_((-.10,-.05,1)))}
import os; REST=os.environ.get('POSE')=='rest'
if REST: ARM[1]=([(-x,y,z) for x,y,z in ARM[-1][0]],ARM[-1][1]*[-1,1,1],ARM[-1][2]*[-1,1,1])   # neutral pose, used only for checking
def ring(s,p,n,R,r):
    q=[s.X-p[0],s.Y-p[1],s.Z-p[2]]; h=sum(a*b for a,b in zip(q,n)); rad=np.sqrt(np.maximum(sum(a*a for a in q)-h*h,0)); return np.sqrt((rad-R)**2+h*h)-r
def rect(u,v,hu,hv,r):
    a,b=np.abs(u)-hu+r,np.abs(v)-hv+r; return np.sqrt(np.maximum(a,0)**2+np.maximum(b,0)**2)+np.minimum(np.maximum(a,b),0)-r
def smax(a,b,k=.012): h=np.clip(.5+.5*(a-b)/k,0,1); return b*(1-h)+a*h+k*h*(1-h)
def skin():
    s=Sculpt(LO,HI,st)
    s.add(s.ell((0,1.46,.0),(.50,.37,.41)),SK,.01); s.add(s.ell((0,1.36,.20),(.37,.235,.26)),SK,.14); s.add(s.cone((0,1.0,0),(0,1.25,0),.2,.22),SK,.1)
    for x in(-1,1): s.add(s.ell((x*.235,1.615,.235),(.155,.155,.14)),SK,.08)
    tl=curve([(0,.52,-.20),(.02,.27,-.50),(.16,.17,-.78),(.42,.30,-.93),(.58,.52,-.88)],44); s.add(s.tube(tl,np.linspace(.22,.035,44)),SK,.08)
    fr=np.linspace(.22,.035,44); fin=tl+np.c_[np.zeros(44),fr+.035,np.zeros(44)]; s.add(s.tube(fin[12:],np.r_[np.linspace(.012,.05,16),np.linspace(.05,.02,16)]),COR,.045)
    for x in(-1,1):                                             # gills: a smooth stalk with soft tapered filaments
        for dy,dz,L in((.24,-.10,.34),(.05,-.14,.40),(-.13,-.10,.30)):
            g=curve([(x*.40,1.50+dy*.35,-.06),(x*(.44+L*.5),1.50+dy*.8,-.06+dz*.6),(x*(.44+L*.95),1.53+dy*1.6,-.06+dz*1.1)],16)
            s.add(s.tube(g,np.linspace(.072,.030,16)),COR,.06)
            for i in range(4,16,2):
                t=n_(g[min(i+1,15)]-g[i-1]); nrm=n_(np.cross(t,(0,0,1))); L2=.105*(1-.35*abs(i-9)/7)
                for u in(-1,1):
                    a=g[i]; b=a+nrm*u*L2*.6+t*L2*.35; c=a+nrm*u*L2+t*L2*.95+np.array([0,0,-.02]); s.add(s.tube([a,b,c],[.030,.025,.015]),'#f9a58d',.022)
    for x in(() if os.environ.get("FIT") else (-1,1)):                                             # wrist, palm, three fingers and a thumb in the hand's own frame
        P,d,nm=ARM[x]; w=np.array(P[2]); side=n_(np.cross(d,nm)); nm=n_(np.cross(side,d)); h=w+d*.175
        s.add(s.cone(w-d*.02,h,.062,.070),SK,.01); s.add(s.cone(h-side*.032,h+side*.032,.078,.078),SK,.04)
        inner=np.sign(np.dot(side,(-x,0,0))) or 1
        for a,b,r in((-.085,.150,.036),(0,.182,.038),(.085,.150,.036)): q=h+side*a+d*b+nm*.012; s.add(s.cone(h+side*a*.6+d*.03,q,.038,.030),SK,.022); s.add(s.cone(q,q+d*.002,.043,.043),LT,.02)
        q=h+side*inner*.150+d*.045+nm*.03; s.add(s.cone(h+side*inner*.04-d*.01,q,.038,.030),SK,.025); s.add(s.cone(q,q+d*.002,.041,.041),LT,.02)
    cr=curve([(0,1.83,.12),(0,1.86,-.10),(0,1.74,-.32),(0,1.50,-.42),(0,1.30,-.36)],30); s.add(s.tube(cr,np.r_[np.linspace(.015,.05,15),np.linspace(.05,.015,15)]),COR,.05)
    for yy in(1.68,1.53,1.39): s.tint((1-np.clip((np.abs(s.Y-yy-.10*np.abs(s.X))-.018)/.014,0,1))*np.clip((-.16-s.Z)/.06,0,1)*np.clip((.36-np.abs(s.X))/.05,0,1)*(np.abs(s.X)>.07),'#2f7f80')
    s.tint(np.clip((1.40-s.Y)/.10,0,1)*np.clip((s.Z-.16)/.14,0,1)*(s.Y>1.0)*(np.abs(s.X)<.5),BEL)
    rng=np.random.default_rng(4)
    for _ in range(20):
        a,b=rng.uniform(0,2*np.pi),rng.uniform(.25,1.2); p=(.5*np.cos(a)*np.sin(b),1.46+.37*np.cos(b),.41*np.sin(a)*np.sin(b)); r=rng.uniform(.03,.065)
        if p[2]<=.2: s.tint(1-np.clip((np.sqrt((s.X-p[0])**2+(s.Y-p[1])**2+(s.Z-p[2])**2)-r)/.018,0,1),'#2f7f80')
    sm=curve([(-.215,1.395,.395),(-.12,1.325,.453),(0,1.300,.47),(.12,1.325,.453),(.215,1.395,.395)],14); s.cut(s.tube(sm,np.r_[np.linspace(.009,.019,7),np.linspace(.019,.009,7)]),.014,'#7d3a3c')
    for x in(-1,1):
        s.cut(s.ell((x*.055,1.445,.463),(.013,.010,.03)),.012,DK); s.tint(1-np.clip((np.sqrt((s.X-x*.31)**2+(s.Y-1.405)**2+(s.Z-.33)**2)-.025)/.085,0,1),'#e99a80')
        s.cut(s.ell((x*.245,1.615,.335),(.124,.132,.10)),.014)
        lid=np.maximum(s.ell((x*.245,1.613,.300),(.140,.148,.126)),1.716-s.Y); s.add(lid,'#37908c',.014)      # open, level upper lid
        low=np.maximum(s.ell((x*.245,1.613,.300),(.136,.143,.122)),s.Y-1.522-1.6*(s.X-x*.245)**2); s.add(low,SK,.014)           # lower lid pushed up by a smile
        side=np.maximum(s.ell((x*.245,1.613,.300),(.138,.146,.124)),.322+.9*np.maximum(s.Z-.33,0)-x*s.X); s.add(side,SK,.016)                 # outer corner wraps the eyeball
    m=s.mesh('skin'); return m
def eyes():
    e=Sculpt((-.45,1.4,.1),(.45,1.82,.55),.005)
    for x in(-1,1): e.add(e.ell((x*.245,1.613,.298),(.121,.129,.105)),'#fbf7ee',.001)
    for x in(-1,1):
        cx,cy=x*.228,1.612; r=np.sqrt((e.X-cx)**2+(e.Y-cy)**2); f=(e.Z>.30)
        e.tint(f*np.clip((.096-r)/.006,0,1),'#7a3f1a'); e.tint(f*np.clip((.090-r)/.02,0,1)*np.clip((1.645-e.Y)/.10,0,1),'#e09a3c'); e.tint(f*np.clip((.062-r)/.005,0,1),'#15120f')
        for dx,dy,R in((.030,.030,.023),(-.026,-.034,.011)): e.tint(f*np.clip((R-np.sqrt((e.X-cx-dx)**2+(e.Y-cy-dy)**2))/.004,0,1),'#ffffff')
    return e.mesh('eyes')
def coat():
    Y1,Y2,Y3='#e3a11f','#b97a12','#efb43a'; c=Sculpt(LO,HI,st); th=np.arctan2(c.Z,c.X)
    fold=(.019*np.sin(th*7+1.2+c.Y*1.5)+.009*np.sin(th*13+2.0-c.Y*3))*np.clip((.80-c.Y)/.50,0,1)
    c.add(c.cone((0,.60,0),(0,1.10,0),.415,.245)+fold,Y1,.01); c.add(c.cone((0,.44,0),(0,.46,0),.45,.45)+fold,Y1,.16); c.cut(c.Y-.335-.5*fold,.03,Y2)
    c.cut(c.ell((0,.30,0),(.40,.20,.38)),.03,Y2)
    for x in(-1,1):
        P,d,nm=ARM[x]; P=[np.array(p) for p in P]; ax=n_(P[2]-P[1]); ak=P[1]; wr=.006*np.sin(((c.X-ak[0])*ax[0]+(c.Y-ak[1])*ax[1]+(c.Z-ak[2])*ax[2])*52+3*np.sin(c.Z*9))*np.clip(1-np.sqrt((c.X-ak[0])**2+(c.Y-ak[1])**2+(c.Z-ak[2])**2)/.20,0,1)
        c.add(c.tube(P,[.155,.132,.118])+wr,Y1,.05); E=P[2]+ax*.015
        c.add(ring(c,E,ax,.098,.036),Y3,.006); c.add(ring(c,E-ax*.050,ax,.104,.030),Y3,.012)                               # rolled cuff
        c.cut(c.cone(E-ax*.01,E+ax*.25,.082,.10),.012,Y2)                                                                # open sleeve end
    c.add(c.torus((0,1.135,.0),.255,.062,1.05,1.0,-.10),Y3,.02)
    c.add(c.tube([(0,1.13,-.24),(0,1.02,-.35),(0,.86,-.385)],[.19,.155,.055]),Y1,.05); c.cut(c.ell((0,1.235,-.25),(.20,.13,.10)),.03,Y2)                            # hood hanging to a soft point
    c.add(ring(c,(0,1.165,-.265),n_((0,1,-.35)),.175,.028),Y3,.02)
    base=c.d.copy(); front=-c.Z+.05
    patch=lambda reg,lift,col,k=.006: c.add(smax(np.maximum(base-lift,front),reg,.014),col,k)
    patch(rect(c.X+.01,c.Y-.72,.062,.36,.02),.016,Y3)                                                                 # placket
    for x in(-1,1):
        u=c.X-x*.235; patch(rect(u,c.Y-.575,.098,.088,.03),.018,Y1); patch(rect(u,c.Y-.650,.108,.030,.018),.032,Y3)      # patch pocket and flap
    c.cut(np.maximum(np.abs(base)-.012,np.abs(c.Y-.405)-.005),.008,Y2)                                                 # hem stitch line
    return c.mesh('coat'),c.d
def boots():
    t=Sculpt(LO,HI,st)
    for x in(-1,1):
        t.add(t.cone((x*.19,.50,0),(x*.20,.22,.01),.14,.125),SK,.01); t.add(t.cone((x*.20,.30,.0),(x*.205,.12,.015),.148,.145),COR,.006); t.add(t.ell((x*.215,.10,.12),(.155,.115,.235)),COR,.07)
        t.add(t.torus((x*.20,.31,0),.132,.03),'#ffb09b',.008); t.add(t.ell((x*.215,.035,.11),(.168,.045,.25)),'#b04e46',.008); t.add(t.torus((x*.203,.20,.005),.146,.012),'#ffb09b',.006)
    t.d=np.maximum(t.d,.0-t.Y); return t.mesh('boots')
def tilt(m,only_head=False,deg=6):
    """Lean the head. Only the connected piece that holds the head moves."""
    v=m.vertices.copy(); k=np.ones(len(v),bool)
    if only_head: lab=trimesh.graph.connected_component_labels(m.face_adjacency,node_count=len(m.faces)); big=lab[m.triangles_center[:,1].argmax()]; k[:]=False; k[np.unique(m.faces[lab==big])]=True
    w=np.clip((v[:,1]-1.0)/.22,0,1); w=w*w*(3-2*w)*k*np.radians(deg); y=v[:,1]-1.10; x=v[:,0].copy(); v[:,0]=x*np.cos(w)-y*np.sin(w); v[:,1]=1.10+x*np.sin(w)+y*np.cos(w)
    return trimesh.Trimesh(v,m.faces,vertex_colors=m.visual.vertex_colors,process=False)
def go(n): return n,{'skin':skin,'eyes':eyes,'coat':coat,'boots':boots}[n]()
if __name__=='__main__':
    with mp.get_context('fork').Pool(4) as p: R=dict(p.map(go,['skin','coat','eyes','boots'],chunksize=1))
    R['coat'],cd=R['coat']; R['skin']=tilt(R['skin'],True,0 if REST else 6); R['eyes']=tilt(R['eyes'],False,0 if REST else 6)
    b=Sculpt((-.3,.3,.15),(.3,1.2,.65),.005); j0=int(round((-.01-LO[0])/st))
    for y in(.965,.79,.615,.44): z=float(LO[2]+st*np.where(cd[j0,int(round((y-LO[1])/st))]<0)[0].max())+.004; b.add(b.ell((-.01,y,z),(.040,.040,.019)),'#7a4a2a',.001); b.cut(b.ell((-.01,y,z+.024),(.022,.022,.012)),.006,'#5b351c')
    R['buttons']=b.mesh('buttons'); rough=dict(skin=.45,eyes=.08,coat=.52,boots=.3,buttons=.45)
    for n,m in R.items(): print(f"{n:8s} tris {len(m.faces):7d} closed {m.is_watertight} pieces {len(m.split(only_watertight=False))}"); m.export(f'{out}_{n}.ply')
    json.dump({n:rough[n] for n in R},open(out+'.json','w'))
