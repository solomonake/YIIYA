"""Hands and legs built from anatomy: bones first, then joints, pads, creases, tendons, nails. Each comes from its own traits.
limbs_lab.py <out dir> writes hand_*.npz and leg_*.npz and prints measured checks for each one."""
import sys,json,numpy as np,multiprocessing as mp; from kit import *
V=lambda *p:np.array(p,float)
def dot(s,p,n): return (s.X-p[0])*n[0]+(s.Y-p[1])*n[1]+(s.Z-p[2])*n[2]
def oell(s,p,A,r):
    """Ellipsoid with its own axes A (rows) and radii r."""
    q=[dot(s,p,a) for a in A]; k0=np.sqrt(sum((a/b)**2 for a,b in zip(q,r))); k1=np.sqrt(sum((a/b**2)**2 for a,b in zip(q,r)))+1e-6; return k0*(k0-1)/k1
def both(a,b): return np.maximum(a,b)
def bumps(s,f,seed=0):
    g=np.random.default_rng(seed); o=0
    for k in(1,1.9,3.3):
        for _ in range(4): w=n_(g.normal(size=3))*f*k; o=o+np.sin(s.X*w[0]+s.Y*w[1]+s.Z*w[2]+g.uniform(0,6.3))/k
    return o/4
def digit(s,n,base,d0,pn,L,r,curl,c,tip='round',frac=(.46,.30,.24),pad=None,groove=True,seg=False,tipc=None):
    """One finger or toe. pn is the side the pads are on. Returns its joints."""
    d=n_(d0); pn=n_(pn-np.dot(pn,d)*d); sd=np.cross(d,pn); J=[V(*base)]; D=[]; PN=[]
    for f,a in zip(frac,curl): d,pn=n_(d*np.cos(a)+pn*np.sin(a)),n_(pn*np.cos(a)-d*np.sin(a)); J.append(J[-1]+d*L*f); D.append(d); PN.append(pn)
    R=[r*(1-.085*i) for i in range(len(J))]
    for i,(d,p) in enumerate(zip(D,PN)):
        a,b=J[i],J[i+1]; ln=np.linalg.norm(b-a)
        if seg: s.add(s.cone(a+d*ln*.20,b-d*ln*.16,R[i]*.98,R[i+1]*.94),c,.004); s.add(s.ell(a,(R[i]*.80,)*3),'#3b4350',.004); continue
        s.add(s.cone(a,b,R[i]*.95,R[i+1]*.91),c,.022); s.add(s.cone(a+d*ln*.34+p*R[i]*.26,b-d*ln*.30+p*R[i]*.26,R[i]*.80,R[i]*.76),c,.018)
        if i: s.add(oell(s,a-p*R[i]*.16,(d,p,sd),(R[i]*.95,R[i]*.95,R[i]*1.05)),c,.02)
    d,p=D[-1],PN[-1]; T=J[-1]; rt=R[-1]
    if tip=='disc': s.add(oell(s,T+p*rt*.1,(d,p,sd),(rt*1.55,rt*.72,rt*1.55)),tipc or c,.025)
    if groove and not seg:
        for i in range(1,len(J)-1):
            a,q,dd=J[i],PN[i],n_(D[i]+D[i-1]); cr=ring(s,a+q*R[i]*.12,dd,R[i]*1.02,.0075); s.cut(both(cr,-dot(s,a+q*R[i]*.25,q)),.012)
            for o in(-.30,0,.30): w=ring(s,a+dd*R[i]*o-q*R[i]*.14,dd,R[i]*1.04,.0042); s.cut(both(w,dot(s,a-q*R[i]*.45,q)),.008)
    if tip in('nail','flat'):
        k=1.25 if tip=='flat' else 1.; A=(d,p,sd); o=T-p*rt*.66+d*rt*.28; nd=oell(s,o,A,(rt*.98*k,rt*.30,rt*.70*k)); s.cut(nd-.007,.008); N=n; N.add(both(oell(N,o,A,(rt*.98*k,rt*.30,rt*.70*k)),0*N.X-9),'#ffffff' if False else n.col,.004)
    if tip in('claw','talon'):
        ln=rt*(3.1 if tip=='talon' else 2.1); pts=curve([T-d*rt*.25-p*rt*.15,T+d*ln*.50-p*rt*.10,T+d*ln*.92+p*ln*.34],10); rs=np.linspace(rt*.66,rt*.07,10); s.cut(s.tube(pts[:4],rs[:4])-.006,.008); n.add(n.tube(pts,rs),n.col,.004)
    if pad: s.tint(soft(oell(s,J[-2]+(T-J[-2])*.72+p*rt*.72,(d,p,sd),(rt*.95,rt*.55,rt*.78)),.012),pad)
    return J,D,PN
HAND=dict(
 human=dict(c='#e2a07c',nail='#f6d2c4',n=4,L=.50,r=.062,w=.46,tip='nail',spread=.50,palm='#f0bfa2'),
 hero=dict(c='#6b4331',nail='#c99c88',n=4,L=.44,r=.078,w=.56,tip='flat',spread=.44,palm='#b5806a'),
 dino=dict(c='#8a6fd1',nail='#fbf0d8',n=3,L=.36,r=.098,w=.50,tip='claw',spread=.85,palm='#c9b6ee',spots='#6a4fb3'),
 dragon=dict(c='#2f8f6a',nail='#2b2a33',n=4,L=.56,r=.060,w=.46,tip='talon',spread=.80,palm='#e6d690',scale=1),
 cat=dict(c='#f0a04b',nail='#fff3e2',n=4,L=.20,r=.100,w=.50,tip='claw',spread=.62,palm='#f0a04b',pad='#f08497',paw=1),
 frog=dict(c='#59b83a',nail='#ffffff',n=4,L=.60,r=.040,w=.36,tip='disc',spread=1.15,palm='#d9ef9a',web=1,tipc='#ff9a3d'),
 robot=dict(c='#e9ecf1',nail='#37d3ff',n=4,L=.48,r=.064,w=.48,tip='none',spread=.50,palm='#aeb7c4',seg=1),
 tree=dict(c='#8a5a34',nail='#7bc043',n=3,L=.62,r=.058,w=.38,tip='none',spread=1.05,palm='#a87547',bark=1),
 gorilla=dict(c='#3b3a44',nail='#85838f',n=4,L=.40,r=.090,w=.62,tip='flat',spread=.38,palm='#6b6875'),
 alien=dict(c='#6fb7d6',nail='#d8f5ff',n=3,L=.86,r=.042,w=.32,tip='nail',spread=.62,palm='#c2e8f2',frac=(.36,.34,.30)))
def hand_(k,seed=0):
    t=HAND[k]; c=t['c']; st=.0092; s=Sculpt((-.72,-.42,-.30),(.80,1.42,.46),st); n=Sculpt((-.72,-.42,-.30),(.80,1.42,.46),st); n.col=t['nail']; W=t['w']; F=V(0,0,1); seg=bool(t.get('seg'))
    s.add(box(s,(0,.235,0),(W/2,.245,.100),.092),c,.01); s.add(s.cone((0,-.60,0),(0,.02,0),.150*W/.46,.165*W/.46),c,.11)
    if not seg:
        s.add(s.ell((W*.34,.15,.070),(.115,.185,.085)),c,.05); s.add(s.ell((-W*.33,.14,.055),(.095,.190,.080)),c,.05); s.cut(s.ell((0,.22,.190),(.120,.170,.105)),.06)
    m=t['n']; xs=np.linspace(-1,1,m)*W*.40; LN={4:(.78,.96,1.,.93),3:(.88,1.,.92)}[m]; cu=[.20,.26,.20]; K=[]
    for i,x in enumerate(xs):
        u=x/(W*.40); b=V(x,.445+.045*(1-u*u)-.035*(u<0)*abs(u),.0); f=u*t['spread']/2; J=digit(s,n,b,(np.sin(f),np.cos(f),0),F,t['L']*LN[i],t['r']*(1-.07*(u<-.5)),[a*(1+.25*((i*37+seed*13)%5-2)/2) for a in cu],c,t['tip'],t.get('frac',(.46,.30,.24)),t.get('pad'),True,seg,t.get('tipc')); K.append(J[0])
        if not seg: s.add(s.ell(b+V(0,-.005,-.045),(t['r']*.98,t['r']*1.05,t['r']*.75)),c,.035); s.add(s.ell(b+V(0,-.03,.050),(t['r']*.95,t['r']*.85,t['r']*.60)),c,.03); s.add(s.cone(b+V(0,-.03,-.078),(x*.35,.06,-.085),.016,.012),c,.05)
    tb=V(W*.37,.09,.045); J=digit(s,n,tb,(.80,.60,.16),n_(V(-.55,.15,.85)),t['L']*.98,t['r']*1.16,[.0,.34,.16],c,t['tip'],(.42,.32,.26),t.get('pad'),True,seg,t.get('tipc'))[0]
    if not seg: s.add(s.cone(tb+V(-.03,.02,0),J[1],.095,t['r']*1.12),c,.07)
    for a,b in zip(K[:-1],K[1:]):
        if t.get('web'):
            for q in np.linspace(.0,.80,16): 
                P=lambda J:J[0]+(J[1]-J[0])*min(q/.46,1) if q<.46 else J[1]+(J[2]-J[1])*min((q-.46)/.30,1) if q<.76 else J[2]+(J[3]-J[2])*(q-.76)/.24
                A_,B_=P(a),P(b); mid=(A_+B_)/2+V(0,-.05*q,-.02); s.add(both(np.minimum(s.cone(A_,mid,.017,.011),s.cone(mid,B_,.011,.017)),0*s.X-9),t.get('webc','#a8dc6a'),.02)
        elif not seg: s.add(s.cone(a[0]+(a[1]-a[0])*.16,b[0]+(b[1]-b[0])*.16,.040,.040),c,.045)
    if not seg and not t.get('paw') and not t.get('bark'):
        def zs(x,y): i=int(round((x-s.lo[0])/st)); j=int(round((y-s.lo[1])/st)); return float(s.lo[2]+st*np.where(s.d[i,j]<0)[0].max())
        for P in([(W*.44,.36),(.06,.335),(-.10,.27)],[(W*.42,.33),(.05,.24),(-.02,.06)],[(-W*.44,.33),(-.05,.365),(W*.16,.43)]): pts=curve([(x,y,zs(x,y)) for x,y in P],22); pts[:,2]=[zs(x,y)+.002 for x,y in pts[:,:2]]; s.cut(s.tube(pts,np.r_[np.linspace(.003,.0085,11),np.linspace(.0085,.003,11)]),.012)
    s.tint(.75*np.clip((s.Z+.005)/.05,0,1)*np.clip((s.Y+.1)/.2,0,1),t['palm'])
    if t.get('paw'):
        s.add(s.ell((0,.25,.085),(.150,.115,.055)),t['pad'],.012); [s.add(s.ell((x,.17,.085),(.075,.075,.050)),t['pad'],.03) for x in(-.08,.08)]
    if t.get('spots'): s.tint(.9*np.clip((bumps(s,13,3)-.34)/.05,0,1)*np.clip(-s.Z/.04,0,1),t['spots'])
    if t.get('scale'):
        q=np.abs(np.sin(s.X*46+np.floor(s.Y*30)%2*1.57))*np.abs(np.sin(s.Y*94)); z=np.clip(-s.Z/.05,0,1); s.d=s.d-.0065*q*z; s.tint(.45*(1-q)*z,'#154a38')
    if t.get('bark'): b=np.sin((s.X+.25*s.Z)*70+4*np.sin(s.Y*9)+2*np.sin(s.Y*23)); q=t.get('groove',1.); s.d=s.d+(.0060*b+.012*bumps(s,16,5))*q; s.tint(.55*q*np.clip(-b,0,1),'#5d3a1e')
    if seg:
        for y in(.06,.13): s.cut(both(np.abs(s.Y-y)-.006,-s.d-.02),.004,'#3b4350')
        s.add(disc(s,(0,.27,-.10),(0,0,1),.085,.022),'#aeb7c4',.004); n.add(disc(n,(0,.27,-.112),(0,0,1),.055,.022),t['nail'],.004)
        for J in K: n.add(n.ell(J[-1],(t['r']*.80,)*3),t['nail'],.004)
    if t.get('bark'):
        for J in K[1:]: p=J[2]; n.add(oell(n,p+V(.03,.05,-.06),(n_(V(.5,.8,-.3)),n_(V(-.8,.5,0)),n_(V(.15,.24,.95))),(.085,.040,.010)),t['nail'],.003)
    s.d=np.maximum(s.d,-t.get('wrist',.37)-s.Y); return s,n,'metal' if seg else 'skin'                     # cap the wrist
LEG=dict(
 toon=dict(c='#e2a07c',nail='#f6d2c4',hip=(.0,1.52,0),knee=(0,.84,.05),ank=(0,.20,-.05),ball=(0,.085,.25),r=(.235,.145,.088),toe=5,tl=.15,tr=.048,tip='nail',w=.30,calf=.105,heel=.095),
 trex=dict(c='#5f9e4a',nail='#f4e7c8',hip=(0,1.52,-.02),knee=(0,.92,.24),ank=(0,.42,-.18),ball=(0,.10,.14),r=(.330,.180,.105),toe=3,tl=.33,tr=.080,tip='claw',w=.30,calf=.15,heel=.0,spots='#3f7030',belly='#d9e5a5',spur=1),
 raptor=dict(c='#d9793b',nail='#26222b',hip=(0,1.50,-.05),knee=(0,1.02,.27),ank=(0,.55,-.26),ball=(0,.10,.05),r=(.235,.120,.060),toe=3,tl=.36,tr=.050,tip='talon',w=.24,calf=.10,heel=0,stripe='#7e3a17',belly='#f6d8ae',spur=1),
 elephant=dict(c='#98a0ad',nail='#e9dfd0',hip=(0,1.55,0),knee=(0,.86,.04),ank=(0,.26,0),ball=(0,.10,.07),r=(.300,.215,.190),toe=5,tl=.06,tr=.070,tip='flat',w=.36,calf=.0,heel=.16,wrinkle=1),
 horse=dict(c='#7a4a2c',nail='#3a322e',hip=(0,1.55,-.05),knee=(0,1.05,.16),ank=(0,.66,-.16),ball=(0,.20,.0),r=(.260,.125,.070),toe=0,w=.1,calf=.07,heel=0,hoof=1,sock='#f7efe3'),
 cat=dict(c='#f0a04b',nail='#fff3e2',hip=(0,1.42,-.04),knee=(0,.96,.22),ank=(0,.50,-.20),ball=(0,.11,.06),r=(.245,.135,.085),toe=4,tl=.13,tr=.078,tip='claw',w=.26,calf=.07,heel=0,stripe='#b5621c',sock='#fff3e2'),
 bird=dict(c='#f2b134',nail='#3a322e',hip=(0,1.50,-.05),knee=(0,1.22,.13),ank=(0,.72,-.14),ball=(0,.06,.0),r=(.240,.085,.040),toe=3,tl=.44,tr=.036,tip='talon',w=.12,calf=.0,heel=0,rings=1,fluff='#4f8fd0',back=1),
 duck=dict(c='#ff9838',nail='#ff9838',hip=(0,1.30,-.05),knee=(0,1.06,.08),ank=(0,.60,-.08),ball=(0,.06,.0),r=(.240,.090,.046),toe=3,tl=.50,tr=.032,tip='round',w=.14,calf=0,heel=0,web=1,rings=1,fluff='#fff6df'),
 gorilla=dict(c='#3b3a44',nail='#85838f',hip=(0,1.40,0),knee=(0,.80,.10),ank=(0,.24,-.06),ball=(0,.10,.22),r=(.300,.190,.125),toe=4,tl=.20,tr=.066,tip='flat',w=.32,calf=.10,heel=.12,grip=1),
 robot=dict(c='#f4f1ea',nail='#ff5b4a',hip=(0,1.50,0),knee=(0,.86,.05),ank=(0,.24,-.02),ball=(0,.08,.22),r=(.190,.140,.095),toe=0,w=.3,calf=0,heel=.09,seg=1),
 tree=dict(c='#8a5a34',nail='#7bc043',hip=(0,1.52,0),knee=(.03,.86,.03),ank=(-.02,.24,0),ball=(0,.10,.05),r=(.240,.170,.150),toe=5,tl=.42,tr=.052,tip='round',w=.34,calf=0,heel=.08,bark=1),
 dragon=dict(c='#2f6fb0',nail='#f3d48a',hip=(0,1.52,-.02),knee=(0,.96,.25),ank=(0,.48,-.22),ball=(0,.10,.08),r=(.300,.165,.095),toe=4,tl=.28,tr=.064,tip='talon',w=.32,calf=.13,heel=0,scale=1,belly='#f0d9a8',spur=1))
def leg_(k,seed=0):
    t=LEG[k]; c=t['c']; lo,hi=(-.52,-.04,-.66),(.52,1.72,.88); st=.0105; s=Sculpt(lo,hi,st); n=Sculpt(lo,hi,st); n.col=t['nail']; h,kn,an,ba=[V(*t[x]) for x in('hip','knee','ank','ball')]; a,b,e=t['r']; up=V(0,-1,0); seg=bool(t.get('seg')); stand=an[1]<.34
    if seg:
        s.add(s.cone(h,kn+(h-kn)*.22,a,b*1.02),c,.006); s.add(s.cone(kn-(kn-an)*.20,an+(kn-an)*.20,b*1.02,e*1.25),c,.006)
        for p,r in((kn,b*.92),(an,e*.95)): s.add(disc(s,p,(1,0,0),r,r*1.18,.02),'#3b4350',.004); [n.add(disc(n,p+V(x*r*1.20,0,0),(1,0,0),r*.55,.018),t['nail'],.004) for x in(-1,1)]
        for x in(-.085,.085): s.add(s.cone((x,1.02,-.15),(x,.50,-.13),.026,.026),'#8d97a5',.004); s.add(s.cone((x,.72,-.14),(x,.36,-.10),.038,.038),'#3b4350',.004)
        s.add(box(s,(0,.10,.08),(.165,.085,.250),.07),c,.006); s.add(box(s,(0,.10,.27),(.170,.088,.070),.05),'#3b4350',.004); s.cut(np.abs(s.Y-.052)-.006,.004,'#3b4350')
    else:
        m=(h+kn)/2; s.add(s.cone(h,kn,a,b*1.04),c,.01); s.add(s.ell(m+V(0,.10,-.06),(a*.92,.34,a*.95)),c,.10); s.add(s.cone(kn,an,b,e),c,.08)
        if t['calf']: q=kn+(an-kn)*.34; d=n_(an-kn); s.add(oell(s,q+V(0,0,-b*.55),(d,V(1,0,0),n_(np.cross(d,V(1,0,0)))),(.235,t['calf']*1.12,t['calf'])),c,.07)
        s.add(s.ell(kn+V(0,.01,b*.66),(b*.58,b*.72,b*.44)),c,.05)
        for o,dp in((.60,.010),(-.66,.008)):                       # follows the surface, so it can never break into slits
            q=dot(s,kn+V(0,b*o,0),n_(V(0,1,.22)))+.10*(s.X**2)/b; s.d=s.d+dp*np.exp(-(q/.020)**2)*np.clip((s.Z-kn[2]-b*.15)/(b*.5),0,1)
        s.add(s.cone(an,ba,e*1.02,max(t['w']*.30,e*.95)),c,.05); [s.add(s.ell(an+V(x*e*.88,.0,0),(e*.34,e*.42,e*.42)),c,.03) for x in(-1,1)]
        if stand and t['heel']: s.add(s.ell((an[0],t['heel']*.95,an[2]-.045),(t['heel'],t['heel']*.98,t['heel']*1.10)),c,.06); s.add(s.cone(an+V(0,.16,-e*.72),(0,t['heel'],an[2]-.09),.026,.034),c,.04)
        if not stand: s.add(s.ell(an+V(0,0,-e*.55),(e*.72,e*.85,e*.72)),c,.04); s.add(s.cone(kn+(an-kn)*.45+V(0,0,-b*.72),an+V(0,.02,-e*.95),.026,.030),c,.05)
        if t['w']>.11: s.add(s.ell((0,ba[1]*.92,ba[2]),(t['w']*.52,ba[1]*.98,.13)),c,.06)
    TJ=[]
    for i in range(t['toe']):
        u=np.linspace(-1,1,t['toe'])[i]; f=u*{5:.42,4:.50,3:.62}[t['toe']]*(1.9 if t.get('bark') else 1.); big=1.28 if k in('toon','gorilla') and i==0 else 1.; x=u*t['w']*.42; hh=max(t['tr']*big*.98,.03); cu=[-.42 if t['tl']>.25 else -.10,.52 if t['tl']>.25 else .22,.10]
        y0=min(ba[1],hh*1.35); J,_,_=digit(s,n,(x,y0,ba[2]+.055-.05*abs(u)),(np.sin(f),.0,np.cos(f)),up,t['tl']*(1.1-.16*abs(u)*(k!='toon')-.05*i*(k=='toon')),t['tr']*big*(1-.05*i*(k=='toon')),cu,c,t['tip'],(.40,.34,.26)); TJ.append(J)
    if t.get('grip'): digit(s,n,(-.11,.10,.02),(-.85,.0,.50),up,.26,.078,[.0,.15,.10],c,'flat')
    if t.get('back'): digit(s,n,(0,.055,-.02),(.10,.05,-1),up,.26,t['tr'],[-.2,.35,.2],c,'talon')
    if t.get('spur'): digit(s,n,an+(ba-an)*.55+V(0,0,-.05),(.0,-.25,-1),up,.10,t['tr']*.72,[.0,.25,.2],c,t['tip'],groove=False)
    if t.get('web'):
        for A,B in zip(TJ[:-1],TJ[1:]):
            for q in np.linspace(0,1,26): P=lambda J:J[0]+(J[1]-J[0])*min(q*2.2,1) if q<.45 else J[1]+(J[2]-J[1])*min((q-.45)/.33,1) if q<.78 else J[2]+(J[3]-J[2])*(q-.78)/.22*.8; p,r_=P(A),P(B); m=(p+r_)/2+V(0,-.004,-.05*q); s.add(np.minimum(s.cone(p,m,.019,.014),s.cone(m,r_,.014,.019)),'#ffb562',.018)
    if t.get('hoof'): s.add(s.cone((0,.36,-.02),(0,.19,.05),.088,.105),c,.05); n.add(both(n.cone((0,.20,.045),(0,-.10,.115),.108,.172),n.Y-.185+.25*(n.Z-.05)*-1),t['nail'],.006); n.cut(both(np.abs(n.X)-.007,n.Z-.02),.01)
    s.d=np.maximum(s.d,-s.Y); n.d=np.maximum(n.d,-n.Y)
    if t.get('belly'): s.tint(.8*np.clip((-.05-(s.Z-np.interp(s.Y,[0,an[1],kn[1],h[1]],[0,an[2],kn[2],h[2]])))/.10,0,1)*np.clip((s.Y-.15)/.2,0,1),t['belly'])
    if t.get('sock'): s.tint(np.clip((.40-s.Y+.03*np.sin(np.arctan2(s.X,s.Z)*5))/.025,0,1),t['sock'])
    if t.get('spots'): s.tint(.9*np.clip((bumps(s,11,4)-.32)/.05,0,1)*np.clip((s.Y-.5)/.2,0,1),t['spots'])
    if t.get('stripe'): s.tint(np.clip((np.sin(s.Y*27+3*np.sin(s.X*7)+2*s.Z)-.45)/.14,0,1)*np.clip((s.Y-.45)/.1,0,1)*np.clip((s.Z-np.interp(s.Y,[an[1],kn[1],h[1]],[an[2],kn[2],h[2]])+.06)/.08,0,1),t['stripe'])
    if t.get('rings'): q=np.sin(s.Y*92); z=np.clip((kn[1]-.10-s.Y)/.06,0,1)*np.clip((s.Y-.09)/.05,0,1); s.d=s.d-.0050*np.clip(q,-.2,1)*z; s.tint(.35*np.clip(-q,0,1)*z,'#a8621a')
    if t.get('fluff'): z=np.clip((s.Y-kn[1]+.02)/.07,0,1); an_=np.arctan2(s.X,s.Z-.5*(h[2]+kn[2])); row=s.Y*11+.5*(np.floor(s.Y*11)%2); u_=an_*5+np.floor(s.Y*11)*1.57; fr=1-np.modf(s.Y*11+.45*np.abs(np.sin(u_))+9)[0]; s.d=s.d-(.030+.050*fr)*z; s.tint(.30*np.clip(1-fr*3,0,1)*z,t['fluff']); s.tint(np.clip((s.Y-kn[1]+.045)/.03,0,1),t['fluff'])
    if t.get('wrinkle'): q=np.sin(s.Y*58+2.4*np.sin(s.X*8+s.Z*5)+1.3*np.sin(s.Z*17)); s.d=s.d+.0058*np.clip(q,0,1)**3*np.clip((s.Y-.2)/.1,0,1); s.tint(.30*np.clip(q-.6,0,1)*2.4,'#6b7280')
    if t.get('scale'): q=np.abs(np.sin(s.X*38+np.floor(s.Y*24)%2*1.57))*np.abs(np.sin(s.Y*75.4)); z=np.clip((s.Z-np.interp(s.Y,[0,an[1],kn[1],h[1]],[-.1,an[2],kn[2],h[2]])+.08)/.1,0,1); s.d=s.d-.0080*q*z; s.tint(.5*(1-q)*z,'#163b66')
    if t.get('bark'): b=np.sin((np.arctan2(s.Z,s.X)*9)+3*np.sin(s.Y*7)+1.5*np.sin(s.Y*19)); s.d=s.d+.0085*b+.014*bumps(s,13,6); s.tint(.55*np.clip(-b,0,1),'#5d3a1e'); [n.add(oell(n,V(*p),(n_(V(*d)),n_(np.cross(d,(0,0,1.))),n_(np.cross(d,np.cross(d,(0,0,1.))))),(.10,.046,.012)),t['nail'],.003) for p,d in(((-.23,1.18,.10),(-.8,.55,.3)),((-.27,1.08,.08),(-.9,-.2,.3)),((.22,.72,.10),(.8,.5,.3)))]; s.d=np.maximum(s.d,-s.Y)
    s.d=np.maximum(s.d,s.Y-1.52); n.d=np.maximum(n.d,n.Y-1.6); return s,n,'metal' if seg else 'skin'
def go(a):
    kind,k,out=a; s,n,mat=(hand_ if kind=='hand' else leg_)(k); m=s.mesh('a'); o={}; L=m.split(only_watertight=False); m=max(L,key=lambda x:len(x.faces)) if mat!='metal' else m; loose=sum(len(x.faces)>60 for x in L)-1
    def put(nm,x): c=np.asarray(x.visual.vertex_colors)[:,:3]/255.; o[nm+'_v'],o[nm+'_f'],o[nm+'_c']=x.vertices.astype(np.float32),x.faces.astype(np.int32),c.astype(np.float32)
    put(mat,m); q=0
    if (n.d<0).any(): nm=n.mesh('n'); q=len([x for x in nm.split(only_watertight=False) if len(x.faces)>30]); put('nail',nm)
    np.savez(f'{out}/{kind}_{k}.npz',**o); return f'{kind:4s} {k:9s} sealed {m.is_watertight} loose pieces {loose if mat!="metal" else "n/a"} hard tips {q} triangles {len(m.faces)}'
if __name__=='__main__':
    out=sys.argv[1]; J=[('hand',k,out) for k in HAND]+[('leg',k,out) for k in LEG]; J=[j for j in J if len(sys.argv)<3 or f'{j[0]}_{j[1]}' in sys.argv[2].split(',')]
    with mp.get_context('fork').Pool(4) as p:
        for r in p.imap(go,J): print(r,flush=True)
