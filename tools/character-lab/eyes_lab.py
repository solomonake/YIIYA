"""Eyes grown from traits, never copied. Each eye: white ball, sunken iris with real relief, clear dome, rolled lids, lashes.
make(traits) -> parts. new(seed, registry) draws traits until the eye is measurably unlike every eye already made."""
import numpy as np,json,colorsys
H=lambda h:np.array([int(h[i:i+2],16)/255 for i in(1,3,5)]); sm=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def grid(nu,nv,wrap=True):
    i,j=np.meshgrid(np.arange(nu-1),np.arange(nv if wrap else nv-1),indexing='ij'); a=i*nv+j; b=i*nv+(j+1)%nv; return np.stack([np.stack([a,a+nv,b],-1),np.stack([b,a+nv,b+nv],-1)],2).reshape(-1,3)
def hashn(x,y,s): return np.modf(np.sin(x*127.1+y*311.7+s*74.7)*43758.5453)[0]%1
def noise(u,v,s):
    iu,iv=np.floor(u),np.floor(v); fu,fv=u-iu,v-iv; fu,fv=fu*fu*(3-2*fu),fv*fv*(3-2*fv); h=lambda a,b:hashn(a,b,s); return (h(iu,iv)*(1-fu)+h(iu+1,iv)*fu)*(1-fv)+(h(iu,iv+1)*(1-fu)+h(iu+1,iv+1)*fu)*fv
def pn(ph,r,n,f,s): k=ph/(2*np.pi)*n; a=noise(k,r*f,s); b=noise(k-n,r*f,s); w=sm(ph/(2*np.pi),.85,1.); return a*(1-w)+b*w      # noise that closes around the circle
PUP=dict(round=lambda x,y,r,a,p:r/p-1,slit=lambda x,y,r,a,p:np.abs(x)/(p*.42*np.maximum(1-(y/(p*2.1))**2,.02))-1,bar=lambda x,y,r,a,p:((np.abs(x)/(p*1.75))**4+(np.abs(y)/(p*.52))**4)**.25-1,
 star=lambda x,y,r,a,p:r/(p*(1.0+.34*np.cos(5*(a-np.pi/2))))-1,heart=lambda x,y,r,a,p:(lambda X,Y:np.sqrt(X*X+(Y-.62*np.sqrt(np.abs(X)+1e-4))**2)-1)(x/(p*1.25),y/(p*1.25)+.12),cross=lambda x,y,r,a,p:np.minimum(np.maximum(np.abs(x)/(p*.42),np.abs(y)/(p*1.35)),np.maximum(np.abs(y)/(p*.42),np.abs(x)/(p*1.35)))-1,
 wave=lambda x,y,r,a,p:np.maximum(np.abs(y+.34*p*np.cos(x/p*2.6))/(p*.46),np.abs(x)/(p*1.8))-1,crescent=lambda x,y,r,a,p:np.maximum(r/(p*1.2)-1,1-np.hypot(x-p*.55,y-p*.45)/(p*.95)),flower=lambda x,y,r,a,p:r/(p*(1.02+.26*np.cos(6*a)))-1,square=lambda x,y,r,a,p:((np.abs(x)/p)**5+(np.abs(y)/p)**5)**.2-1,
 drop=lambda x,y,r,a,p:np.hypot(x/(p*.85*np.clip(1-.55*y/p,.12,2)),y/(p*1.35))-1,key=lambda x,y,r,a,p:np.minimum(np.hypot(x,y-p*.35)/(p*.72)-1,np.maximum(np.abs(x)/(p*(.30-.22*y/p))-1,np.maximum(y/(p*.3),-y/(p*1.25))-1)),twin=lambda x,y,r,a,p:np.hypot(np.abs(x)-p*.62,y)/(p*.50)-1,diamond=lambda x,y,r,a,p:np.abs(x)/(p*.95)+np.abs(y)/(p*1.45)-1)
def pat(k,r,a,s,n):
    f=pn(a,r,n,2.2,s); f2=pn(a,r,n*3,3.5,s+9)
    if k=='fibres': return .55*f+.45*f2
    if k=='spokes': return .5+.5*np.cos(a*n/2)*sm(r,.25,.7)*.9+.15*(f2-.5)
    if k=='rings': return .5+.5*np.cos(r*26+2*np.sin(a*3)+f*1.5)
    if k=='crypts': return 1-sm(np.abs(pn(a,r,n*.6,6,s)-.5),.02,.20)*.9
    if k=='burst': return sm(r+.30*np.abs(np.cos(a*n/4))+.12*f,.62,.92)
    if k=='speckle': return .55*sm(pn(a,r,n*2.2,15,s),.62,.76)+.3*f
    if k=='petals': return sm(np.abs(np.cos(a*round(n/8)/1.)),.15,.95)*(1-.4*r)+.15*f2
    if k=='swirl': return .5+.5*np.cos(a*3+r*9+f*.8)
    if k=='galaxy': return .5+.5*np.cos(a*2-r*7+3*f)*f+.35*(f2>.86)
    if k=='split': return sm(np.sin(a+.5)+.35*(f-.5),-.08,.08)*.85+.15*f2
    if k=='facets': q=np.floor(a/(2*np.pi)*n/2); z=np.floor(r*4); return hashn(q,z,s)*.8+.1
    if k=='ember': return sm(f*1.15-r*.45+.25*f2,.20,.75)
T=dict(pupil=list(PUP),iris=['fibres','spokes','rings','crypts','burst','speckle','petals','swirl','galaxy','split','facets','ember'],lash=['none','none','fine','bold','wing','lower'])
def new(seed,reg=(),thr=1.0,tries=400):
    g=np.random.default_rng(seed); best=None
    for _ in range(tries):
        h=g.uniform(); dh=g.choice([.06,.12,.33,.5,-.1]); sat=g.uniform(.45,.95); q=lambda h,s,v:[round(float(x),3) for x in colorsys.hsv_to_rgb(h%1,s,v)]
        t=dict(pupil=str(g.choice(T['pupil'])),iris=str(g.choice(T['iris'])),n=int(g.integers(14,46))*2,seed=int(g.integers(1e6)),inner=q(h+dh,sat*.9,g.uniform(.85,1)),mid=q(h,sat,g.uniform(.62,.95)),outer=q(h-.04,min(1,sat*1.1),g.uniform(.18,.42)),white=q(g.uniform(),g.choice([.02,.04,.10,.30,.75],p=[.35,.25,.2,.1,.1]),g.choice([1.,.97,.80,.16],p=[.5,.3,.12,.08])),
           size=round(float(g.uniform(.62,.90)),3),p=round(float(g.uniform(.27,.46)),3),depth=round(float(g.uniform(.10,.30)),3),up=round(float(g.uniform(.45,1.05)),3),lo=round(float(g.uniform(.50,1.0)),3),tilt=round(float(g.uniform(-.30,.30)),3),corner=round(float(g.uniform(.25,.75)),3),lid=round(float(g.uniform(.07,.15)),3),lash=str(g.choice(T['lash'])),skin=q(g.uniform(),g.uniform(.25,.75),g.uniform(.55,.98)),crease=round(float(g.uniform(0,1)),2))
        d=min([dist(t,r) for r in reg] or [9.])
        if best is None or d>best[0]: best=(d,t)
        if d>=thr: break
    return best[1],best[0]
def dist(a,b):
    """How unlike two eyes are: different pupil or pattern counts most, then colour, then shape. Under 1.0 is refused."""
    c=sum(np.linalg.norm(np.array(a[k])-b[k]) for k in('mid','inner','white'))/1.2; f=sum(abs(a[k]-b[k])/w for k,w in(('size',.28),('p',.19),('up',.6),('lo',.5),('tilt',.6),('corner',.5)))/3
    return round(float(.75*(a['pupil']!=b['pupil'])+.75*(a['iris']!=b['iris'])+c*.55+f*.45),3)
def make(t,nr=150,na=420,nw=70):
    th=t['size']; A=np.sin(th); Z=np.cos(th); ph=np.linspace(0,2*np.pi,na,endpoint=False); out={}
    r=np.linspace(0,1,nr)[:,None]; a=ph[None]; x,y=r*np.cos(a),r*np.sin(a); R=np.broadcast_to(r,x.shape); AA=np.broadcast_to(a,x.shape)
    v=pat(t['iris'],R,AA,t['seed']%97,t['n']); P=PUP[t['pupil']](x,y,R,AA,t['p']); pm=1-sm(P,-.05,.05)
    c=H_(t['inner'])*(1-sm(R,t['p']*.9,.72))[...,None]+H_(t['mid'])*sm(R,t['p']*.9,.72)[...,None]; c=c*(.42+.80*v)[...,None]; c=c+(1-c)*(.30*sm(v,.75,1.)*sm(R,.2,.5)*(1-sm(R,.7,.95)))[...,None]
    rim=sm(R,.80,.97)[...,None]; c=c*(1-rim)+H_(t['outer'])*.55*rim; halo=((1-sm(np.abs(P-.16),.0,.22))*.45)[...,None]; c=c*(1-halo)+np.clip(H_(t['inner'])*1.15,0,1)*halo
    lower=(.72+.40*sm(-y,-.6,.7))[...,None]; c=c*lower; c=c*(1-pm[...,None])+np.array([.012,.010,.018])*pm[...,None]
    z=Z-.035-t['depth']*(1-R**2)*.55+.030*(v-.5)*(1-pm)*sm(1-R,0,.12)-.10*pm; out['iris']=(np.stack([x*A,y*A,z],-1).reshape(-1,3),grid(nr,na),np.clip(c,0,1).reshape(-1,3))
    k=np.linspace(0,1,nw)[:,None]; an=th+(np.pi-th)*k; n=noise(AA[:1]*9,an*6,t['seed']%31); w=np.array(t['white']); q=np.stack([np.sin(an)*np.cos(a),np.sin(an)*np.sin(a),np.broadcast_to(np.cos(an),(nw,na))],-1); tint=sm(an,th,th+.16); cw=w*(1-(1-tint)*.35)[...,None]; cw=cw*np.array([1.,.97,.95])**(sm(an,.9,1.6))[...,None]; out['white']=(q.reshape(-1,3),grid(nw,na),np.clip(np.broadcast_to(cw,q.shape),0,1).reshape(-1,3))
    d=np.linspace(0,1,40)[:,None]; zc=Z+(1-Z)*1.28*np.sqrt(np.maximum(1-(d*.985)**2.15,0)); out['dome']=(np.stack([d*A*1.01*np.cos(a),d*A*1.01*np.sin(a),np.broadcast_to(zc,(40,na))+.004],-1).reshape(-1,3),grid(40,na),np.ones((40*na,3)))
    U=np.linspace(-1,1,90)[:,None]*1.50; cs=np.cos(U)**t['corner']; S=H_(t['skin'])
    for nm,sg,am in(('up',1,t['up']),('lo',-1,t['lo'])):
        e=sg*am*cs*.98+t['tilt']*np.sin(U); lid=t['lid']; prof=[(0,1.012),(-.012,1.03),(-.018,1.03+lid*.45),(.0,1.02+lid*.85),(.05,1.02+lid*1.08),(.13,1.02+lid*1.05),(.24,1.02+lid*(1.02-.55*t['crease']*(sg>0))),(.30,1.02+lid*(1.0-.75*t['crease']*(sg>0))),(.36,1.02+lid*(1.02-.25*t['crease']*(sg>0))),(.5,1.02+lid*1.12),(.8,1.02+lid*1.15),(1.3,1.02+lid*1.1),(1.9,1.0)]
        s=np.array([p[0] for p in prof]); rr=np.array([p[1] for p in prof]); tt=np.linspace(0,1,60); ix=np.interp(tt,np.linspace(0,1,len(s)),s); rx=np.interp(tt,np.linspace(0,1,len(s)),rr); k=np.array([.2,.6,.2]); 
        for _ in range(5): rx[1:-1]=np.convolve(rx,k,'valid')
        al=e+sg*ix[None]; rad=rx[None]*(1-.10*(1-np.cos(U)**.4)); q=np.stack([rad*np.sin(U)*np.ones_like(al),rad*np.cos(U)*np.sin(al),rad*np.cos(U)*np.cos(al)],-1); col=S*(1-.30*np.exp(-(ix/.03)**2)-.22*t['crease']*(sg>0)*np.exp(-((ix-.30)/.05)**2))[None,:,None]; f=grid(90,60,False); out[nm]=(q.reshape(-1,3),f if sg<0 else f[:,::-1],np.clip(np.broadcast_to(col,q.shape),0,1).reshape(-1,3))
        L=t['lash']; on=(sg>0 and L in('fine','bold','wing')) or L=='lower'
        if on:
            m={'fine':34,'bold':13,'wing':18,'lower':15}[L]; V=[];F=[];o=0
            for i,u in enumerate(np.linspace(-1.02,1.12,m)):
                if L=='wing' and u<-.1: continue
                e0=sg*am*np.cos(u)**t['corner']*.98+t['tilt']*np.sin(u); ln={'fine':.26,'bold':.34,'wing':.20+.34*max(u,0),'lower':.17}[L]*(1-.25*abs(u)); wd={'fine':.011,'bold':.030,'wing':.019,'lower':.013}[L]; pts=[]
                for j in range(6): w=j/5; rr=1.03+lid*.7+ln*w*.95; aa=e0+sg*(ln*.95*w**1.7); uu=u+ln*.55*w*np.sign(u)*abs(u)**.6; pts.append([rr*np.sin(uu),rr*np.cos(uu)*np.sin(aa),rr*np.cos(uu)*np.cos(aa)])
                pts=np.array(pts); tg=np.gradient(pts,axis=0); tg/=np.linalg.norm(tg,axis=1,keepdims=True); n1=np.cross(tg,[0,0,1.]); n1/=np.linalg.norm(n1,axis=1,keepdims=True)+1e-9; n2=np.cross(tg,n1); b=np.linspace(0,2*np.pi,7)[:-1]; wv=wd*(1-np.linspace(0,1,6)**1.4*.96); ringv=pts[:,None]+(n1[:,None]*np.cos(b)[None,:,None]+n2[:,None]*np.sin(b)[None,:,None])*wv[:,None,None]; V.append(ringv.reshape(-1,3)); F.append(grid(6,6)+o); o+=36
            out['lash_'+nm]=(np.vstack(V),np.vstack(F),np.full((o,3),.03))
    return out
H_=lambda c:np.array(c,float)
def save(p,out): np.savez(p,**{f'{k}_{x}':np.asarray(v,np.float32 if x!='f' else np.int32) for k,t in out.items() for x,v in zip('vfc',t)})
if __name__=='__main__':
    reg=[];ds=[]
    for i in range(30): t,d=new(1000+i,reg,1.35); reg.append(t); ds.append(d); save(f'../parts/eye{i:02d}.npz',make(t))
    json.dump(reg,open('../parts/eyes.json','w')); print('30 eyes. closest pair scores',min(ds[1:]),'(refusal line 1.35)')
    # does the registry matter? draw the same number without it
    g=[new(5000+i)[0] for i in range(300)]; near=[min(dist(a,b) for j,b in enumerate(g) if j!=i) for i,a in enumerate(g)]; reg=[]; nr=[]
    for i in range(300): t,d=new(5000+i,reg,1.0); nr.append(d); reg.append(t)
    print('300 eyes without registry:',round(100*np.mean(np.array(near)<1.0)),'% have a near twin. With registry:',round(100*np.mean(np.array(nr[1:])<1.0)),'%')
