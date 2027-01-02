"""Skeleton, skin weights and three clips (Idle, Walk, Wave) for a character sculpted in its neutral pose."""
import sys,json,numpy as np
from scipy.spatial.transform import Rotation as Q
mir=lambda p:[-p[0],p[1],p[2]]; n_=lambda v:np.array(v,float)/np.linalg.norm(v)
CH={
 'sprout':dict(arm=[(-.24,.86,.02),(-.45,.74,.06),(-.60,.60,.14)],hand=((-.45,-.80,.32),(-.5,.1,.85)),wave=([(.24,.88,.02),(.50,.84,.08),(.68,1.03,.16)],(.42,.90,.08),(-.1,0,1)),hip=(.19,.34,0),ank=(.22,.10,.02),legr=.135,body=.30,neck=(.90,1.02),off=(.41,1.01),head=(0,.95,0),rigid=dict(eyes='head',leaves='head',moss='spine'),piece=[],nohead=[],S=.105,T=.92),
 'tobi':dict(arm=[(-.20,1.07,0),(-.43,.90,.05),(-.555,.755,.13)],hand=((-.42,-.82,.30),(-.55,0,.80)),wave=([(.20,1.06,0),(.47,.865,.08),(.665,.955,.20)],(.50,.86,.10),(-.10,-.05,1)),hip=(.19,.44,0),ank=(.20,.15,.015),legr=.14,body=.33,neck=(1.04,1.20),head=(0,1.12,0),rigid=dict(eyes='head'),piece=['buttons'],nohead=['coat'],shell=dict(coat=([.34,.60,1.10],[.53,.43,.25])),tail=[(0,.50,-.22),(.02,.27,-.50),(.16,.17,-.78),(.58,.52,-.88)],S=.115,T=.96),
 'nova':dict(arm=[(-.25,1.02,0),(-.46,.85,.05),(-.58,.67,.14)],hand=((-.38,-.84,.34),(-.55,0,.8)),wave=([(.25,1.02,0),(.50,.86,.08),(.70,1.00,.20)],(.45,.88,.10),(-.1,0,1)),hip=(.17,.58,0),ank=(.195,.20,.015),legr=.15,body=.29,neck=(1.08,1.16),head=(0,1.14,0),rigid=dict(helmet='head',visor='head'),piece=['gear'],nohead=['suit'],S=.15,T=1.0),
 'dino':dict(quad=True,bones=[('hips',None,(0,.72,-.36)),('spine','hips',(0,.76,-.02)),('neck','spine',(0,.90,.32)),('head','neck',(0,1.10,.58)),('legFL','spine',(-.245,.50,.20)),('footFL','legFL',(-.265,.14,.24)),('legFR','spine',(.245,.50,.20)),('footFR','legFR',(.265,.14,.24)),('legBL','hips',(-.265,.52,-.36)),('footBL','legBL',(-.285,.14,-.34)),('legBR','hips',(.265,.52,-.36)),('footBR','legBR',(.285,.14,-.34)),('tail0','hips',(0,.70,-.60)),('tail1','tail0',(0,.60,-.90)),('tail2','tail1',(0,.60,-1.16))],rigid=dict(eyes='head'),piece=['plates','spikes'],S=.115,T=1.2,duty=.62)}
def joints(c):
    if c.get('quad'): return c['bones']
    hy=c['hip'][1]; J=[('hips',None,(0,hy+.06,0)),('spine','hips',(0,hy+.22,0)),('head','spine',c['head'])]
    for s,f in(('L',lambda p:list(p)),('R',mir)):                                           # L is on -x, R on +x
        a=[f(p) for p in c['arm']]; J+=[('arm'+s,'spine',a[0]),('fore'+s,'arm'+s,a[1]),('hand'+s,'fore'+s,a[2])]
    for s,k in(('L',-1),('R',1)): h,a=c['hip'],c['ank']; J+=[('leg'+s,'hips',(k*h[0],h[1],h[2])),('foot'+s,'leg'+s,(k*a[0],a[1],a[2]))]
    for i,p in enumerate(c.get('tail',[])[:-1]): J.append((f'tail{i}','hips' if i==0 else f'tail{i-1}',p))
    return J
def weights(c,J,name,v,lab):
    N=[j[0] for j in J]; P={j[0]:np.array(j[2],float) for j in J}; d={}
    seg=lambda a,b,r:(lambda t:np.linalg.norm(v-(a+t[:,None]*(b-a)),axis=1)-r)(np.clip((v-a)@(b-a)/((b-a)@(b-a)),0,1))
    if name in('eyes','iris','shine'): w=np.zeros((len(v),len(N))); w[:,N.index('head')]=1; return w
    if name in('hands','tips','cuffs'):                                                       # fitted parts follow the nearest hand and never bend
        w=np.zeros((len(v),len(N))); w[v[:,0]<0,N.index('handL')]=1; w[v[:,0]>=0,N.index('handR')]=1; return w
    if name in c['rigid']: w=np.zeros((len(v),len(N))); w[:,N.index(c['rigid'][name])]=1; return w
    if c.get('quad'):
        A=lambda *p:np.array(p,float); d['hips']=seg(A(0,.72,-.52),A(0,.72,-.28),.38); d['spine']=seg(A(0,.74,-.06),A(0,.77,.18),.38); d['neck']=seg(A(0,.92,.36),A(0,1.04,.52),.25); d['head']=seg(A(0,1.20,.72),A(0,1.10,.92),.30)
        for l in('FL','FR','BL','BR'): d['leg'+l]=seg(P['leg'+l]-[0,.05,0],P['foot'+l]+[0,.07,0],.15); d['foot'+l]=seg(P['foot'+l]-[0,.07,0],P['foot'+l]+[0,-.07,.10],.14)
        d['tail0']=seg(P['tail0']-[0,.02,.06],P['tail1'],.24); d['tail1']=seg(P['tail1'],P['tail2'],.16); d['tail2']=seg(P['tail2'],A(0,.76,-1.42),.10); D=np.stack([d[k] for k in N],1); w=np.exp(-(D-D.min(1,keepdims=True))/.045)
        if name in c['piece']:
            for l in np.unique(lab): k=lab==l; m=w[k].mean(0).argmax(); w[k]=0; w[k,m]=1
        o=np.argsort(-w,1)[:,4:]; np.put_along_axis(w,o,0,1); return w/w.sum(1,keepdims=True)
    hy=c['hip'][1]; d['hips']=seg(np.array([0,hy,0.]),np.array([0,hy+.12,0.]),c['body']); d['spine']=seg(np.array([0,hy+.28,0.]),np.array([0,c['neck'][0]-.06,0.]),c['body']-.03)
    for s,k in(('L',1),('R',-1)):
        hd=n_(c['hand'][0])*[k,1,1]; d['arm'+s]=seg(P['arm'+s]+(P['fore'+s]-P['arm'+s])*.25,P['fore'+s],.11); d['fore'+s]=seg(P['fore'+s],P['hand'+s],.10); d['hand'+s]=seg(P['hand'+s]+hd*.05,P['hand'+s]+hd*.34,.09)
        d['leg'+s]=seg(P['leg'+s]-[0,.03,0],P['foot'+s]+[0,.05,0],c['legr']); d['foot'+s]=seg(P['foot'+s]-[0,.05,0],P['foot'+s]+[0,-.05,.16],.12)
    if c.get('tail') and name=='skin':
        t=[np.array(p,float) for p in c['tail']]
        for i in range(3): d[f'tail{i}']=seg(t[i],t[i+1],[.20,.14,.07][i])
    if name in c.get('shell',{}):                                                              # wide clothes: what lies on the coat body follows the body, not the nearby sleeve
        ys,rs=c['shell'][name]; t=np.abs(np.hypot(v[:,0],v[:,2])-np.interp(v[:,1],ys,rs)); k=np.clip((v[:,1]-.50)/.30,0,1); k=k*k*(3-2*k); inside=np.hypot(v[:,0],v[:,2])<np.interp(v[:,1],ys,rs)+.02; t[inside]=-.04
        d['hips']=t-.030*np.log(np.maximum(1-k,1e-6)); d['spine']=t-.030*np.log(np.maximum(k,1e-6))
        for s in'LR': d.pop('hand'+s); d.pop('leg'+s); d.pop('foot'+s); d['fore'+s]=d['fore'+s]-.03
    D=np.full((len(v),len(N)),9.); 
    for k,x in d.items(): D[:,N.index(k)]=x
    w=np.exp(-(D-D.min(1,keepdims=True))/.030)
    if name not in c['nohead']:
        a,b=c['neck']; h=np.clip((v[:,1]-a)/(b-a),0,1); ox,oy=c.get('off',(.40,b)); h=h*h*(3-2*h)*((np.abs(v[:,0])<ox)|(v[:,1]>oy)); w/=w.sum(1,keepdims=True); w*=(1-h)[:,None]; w[:,N.index('head')]=h
    if name in c['piece']:
        for l in np.unique(lab): k=lab==l; m=w[k].mean(0).argmax(); w[k]=0; w[k,m]=1       # hard parts never bend
    o=np.argsort(-w,1)[:,4:]; np.put_along_axis(w,o,0,1); return w/w.sum(1,keepdims=True)
def basis(d,n): d=n_(d); s=n_(np.cross(d,n)); return np.stack([s,d,np.cross(s,d)],1)
def clips(c,J,fps=30):
    N=[j[0] for j in J]; par={j[0]:j[1] for j in J}; P={j[0]:np.array(j[2],float) for j in J}; E=lambda x=0,y=0,z=0:Q.from_euler('xyz',[x,y,z]); tau=2*np.pi
    def solve(G,T):
        """G: global rotation per joint. T: global position where given. Returns local rotation and translation."""
        gp={}; out={}
        for n in N:
            p=par[n]; g=G.get(n) or (G[p] if p else E()); G[n]=g; base=gp[p]+G[p].apply(P[n]-P[p]) if p else P[n]; gp[n]=T.get(n,base); q=G[p].inv() if p else E(); out[n]=((q*g).as_quat(),q.apply(gp[n]-(gp[p] if p else 0)))
        return out
    if c.get('quad'): return quad(c,N,P,E,solve,fps)
    def trunk(G,T,roll=0,yaw=0,bob=0,sx=0,lean=0,br=0): G['hips']=E(lean*.4,yaw,roll); T['hips']=P['hips']+[sx,bob,0]; G['spine']=E(lean,-yaw*.8,-roll*.5)
    def tail(G,t,a,f):
        for i in range(3):
            if f'tail{i}' in N: G[f'tail{i}']=G['hips']*E(.03*np.sin(f*t-i*.5),a*(i+1)*np.sin(f*t-i*.8),0)
    def legs_still(G,T):
        for s in'LR': T['foot'+s]=P['foot'+s]; G['foot'+s]=E(); G['leg'+s]=E()
    C={}
    def make(name,dur,fn): n=int(round(dur*fps))+1; C[name]=dict(times=[i/fps for i in range(n)],frames=[fn(i/(n-1)) for i in range(n)])
    def idle(u):
        G,T={},{}; t=u*tau; trunk(G,T,roll=.022*np.sin(t),sx=.008*np.sin(t),bob=.006*np.sin(2*t)-.004); G['head']=E(.03*np.sin(t+1),.07*np.sin(t),.035+.035*np.sin(t+.6))
        for s,k in(('L',1),('R',-1)): G['arm'+s]=G['spine']*E(.05*np.sin(t),0,k*(.03*np.sin(2*t)-.02)); G['fore'+s]=G['arm'+s]*E(-.06+.05*np.sin(t-.7),0,0)
        tail(G,t,.10,1); legs_still(G,T); return solve(G,T)
    S,lift,toe,heel=c['S'],.055,.36-c['ank'][2],.17
    def foot(u):
        u%=1
        if u<.5: return S-4*S*u,0.,0.                                                        # planted: moves back at exactly the walking speed
        w=(u-.5)*2; m=w-np.sin(tau*w)/tau; z0=-S+2*S*m; return z0,lift*np.sin(np.pi*w)**1.3,.42*np.sin(tau*w)*(1-.35*w)
    def walk(u):
        G,T={},{}; t=u*tau; trunk(G,T,roll=-.075*np.sin(t),yaw=.10*np.cos(t),bob=-.020+.016*np.cos(2*t+.3),sx=.030*np.sin(t),lean=.05); G['head']=E(.02*np.cos(2*t),-.02*np.cos(t),.035*np.sin(t-.5))
        for s,o,k in(('L',0,1),('R',.5,-1)):
            z,y,pit=foot(u+o); a=P['foot'+s]; y+=max(toe*np.sin(pit)+a[1]*np.cos(pit),-heel*np.sin(pit)+a[1]*np.cos(pit))-a[1];   # foot roll: the sole never goes under the floor
            lg=P['leg'+s]; f=np.array([a[0]*.92,a[1]+y,a[2]+z]); T['foot'+s]=f; G['foot'+s]=E(pit,0,0); hp=T['hips']+G['hips'].apply(lg-P['hips']); A,B=n_(a-lg),n_(f-hp); ax=np.cross(A,B); G['leg'+s]=Q.from_rotvec(n_(ax)*np.arcsin(np.linalg.norm(ax)) if np.linalg.norm(ax)>1e-6 else [0,0,0])
            sw=.42*np.cos(t+(0 if s=='R' else np.pi)); G['arm'+s]=G['spine']*E(-sw,0,k*.10); G['fore'+s]=G['arm'+s]*E(-.25-.25*max(0,np.cos(t+(0 if s=='R' else np.pi))),0,0)
        tail(G,t,.16,1); return solve(G,T)
    wp,wd,wn=c['wave']; rs=[mir(p) for p in c['arm']]; rd,rn=np.array(c['hand'][0])*[-1,1,1],np.array(c['hand'][1])*[-1,1,1]
    al=lambda a,b:Q.align_vectors([n_(b)],[n_(a)])[0]; A1=al(np.subtract(rs[1],rs[0]),np.subtract(wp[1],wp[0])); F1=al(np.subtract(rs[2],rs[1]),np.subtract(wp[2],wp[1])); H1=Q.from_matrix(basis(wd,wn)@basis(rd,rn).T)
    from scipy.spatial.transform import Slerp
    def wave(u):
        k=np.clip(min(u,1-u)/.17,0,1); k=k*k*(3-2*k); t=u*tau; G,T={},{}; trunk(G,T,roll=-.03*k,sx=-.012*k,bob=.004*np.sin(4*t)); G['head']=E(0,.05*k,-.10*k); wv=E(0,0,.20*k*np.sin(3*2*np.pi*(u-.17)/.66)); sl=lambda q:Slerp([0,1],Q.concatenate([E(),q]))(k)
        G['armR']=G['spine']*sl(A1); G['foreR']=G['spine']*wv*sl(F1); G['handR']=G['spine']*wv*wv*sl(H1); G['armL']=G['spine']*E(0,0,-.04*k); tail(G,t,.14,2); legs_still(G,T); return solve(G,T)
    make('Idle',4.0,idle); make('Walk',c['T'],walk); make('Wave',2.6,wave); return C
def quad(c,N,P,E,solve,fps):
    """Four legs, four-beat walk: each foot is planted for 62% of the cycle, back foot first, then the front foot on the same side."""
    tau=2*np.pi; C={}; S,duty=c['S'],c['duty']; L=('BL','FL','BR','FR'); ph=dict(zip(L,(0,.25,.5,.75)))
    def make(name,dur,fn): n=int(round(dur*fps))+1; C[name]=dict(times=[i/fps for i in range(n)],frames=[fn(i/(n-1)) for i in range(n)])
    def aim(G,T,l,f,pit,side=0):
        p='hips' if l[0]=='B' else 'spine'; a,lg=P['foot'+l],P['leg'+l]; base=T['hips']+G['hips'].apply(P[p]-P['hips']); hp=base+G[p].apply(lg-P[p]); A,B=n_(a-lg),n_(f-hp); ax=np.cross(A,B); k=np.linalg.norm(ax)
        G['leg'+l]=Q.from_rotvec(ax/k*np.arcsin(min(1,k))) if k>1e-6 else E(); T['foot'+l]=f; G['foot'+l]=E(pit,0,side)
    def body(G,T,x=0,y=0,z=0,roll=0,yaw=0,pitch=0): T['hips']=P['hips']+[x,y,z]; G['hips']=E(pitch,yaw,roll); G['spine']=G['hips']*E(0,-yaw*1.6,-roll*.6)
    def wag(G,t,a,f=1):
        g=G['hips']
        for i in range(3): g=g*E(.03*np.sin(2*f*t-i*.6),a*np.sin(f*t-i*.7),0); G[f'tail{i}']=g
    def foot(u):
        u%=1
        if u<duty: return S-2*S*u/duty,0.,0.
        w=(u-duty)/(1-duty); m=w-np.sin(tau*w)/tau; return -S+2*S*m,.075*np.sin(np.pi*w)**1.3,.34*np.sin(tau*w)*(1-.3*w)
    def idle(u):
        G,T={},{}; t=u*tau; body(G,T,x=.006*np.sin(t),y=.006*np.sin(2*t)-.006,roll=.012*np.sin(t)); G['neck']=G['spine']*E(.03*np.sin(t+.5),.10*np.sin(t),0); G['head']=G['neck']*E(.03*np.sin(t+1),.12*np.sin(t-.3),.05*np.sin(t+.8)); wag(G,t,.16)
        for l in L: aim(G,T,l,P['foot'+l],0)
        return solve(G,T)
    def walk(u):
        G,T={},{}; t=u*tau; body(G,T,x=.018*np.sin(t+.6),y=-.012+.009*np.cos(2*t),roll=.030*np.sin(t+.6),yaw=.05*np.sin(t)); G['neck']=E(.04*np.cos(2*t),.03*np.sin(t),0); G['head']=E(.05*np.cos(2*t+.6),.02*np.sin(t),.02*np.sin(t)); wag(G,t,.20)
        for l in L: z,y,pit=foot(u+ph[l]); a=P['foot'+l]; y+=max(.24*np.sin(pit)+a[1]*np.cos(pit),-.10*np.sin(pit)+a[1]*np.cos(pit))-a[1]; aim(G,T,l,a+[0,y,z],pit)
        return solve(G,T)
    def wave(u):
        k=np.clip(min(u,1-u)/.18,0,1); k=k*k*(3-2*k); t=u*tau; G,T={},{}; body(G,T,x=-.045*k,z=-.03*k,roll=-.035*k,pitch=-.05*k); G['neck']=G['spine']*E(-.05*k,.06*k,0); G['head']=G['neck']*E(-.04*k,.05*k,-.14*k); wag(G,t,.30,3)
        w=np.sin(3*tau*(u-.18)/.64)*k
        for l in L: a=P['foot'+l]; aim(G,T,l,a+np.array([.10+.075*w,.30,.20])*k if l=='FR' else a,-.95*k if l=='FR' else 0,-.30*w if l=='FR' else 0)
        return solve(G,T)
    make('Idle',4.0,idle); make('Walk',c['T'],walk); make('Wave',2.6,wave); return C
if __name__=='__main__':
    import trimesh; who,src=sys.argv[1:3]; c=CH[who]; J=joints(c); N=[j[0] for j in J]; M=json.load(open(src+'.parts.json')); raw=open(src+'.bin','rb').read(); blob=bytearray(raw)
    for p in M:
        g=lambda k,t:np.frombuffer(raw,t,p[k][1],p[k][0]); v=g('pos',np.float32).reshape(-1,3).astype(float); f=g('idx',np.uint32).reshape(-1,3); import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components as cc
        lab=cc(sp.coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(len(v),)*2))[1]; w=weights(c,J,p['name'],v,lab); o=np.argsort(-w,1)[:,:4]; ww=np.take_along_axis(w,o,1); ww/=ww.sum(1,keepdims=True); o[ww==0]=0
        for k,a in(('joi',o.astype(np.uint32)),('wei',ww.astype(np.float32))): p[k]=[len(blob),a.size]; blob.extend(a.tobytes())
    c['T']=round(c['T']*30)/30; K=clips(c,J); P={j[0]:np.array(j[2],float) for j in J}
    rig=dict(joints=[dict(name=n,parent=N.index(p) if p else -1,t=(np.array(x)-(P[p] if p else 0)).tolist(),world=list(map(float,x))) for n,p,x in J],clips={n:dict(times=k['times'],tracks={j:dict(r=[q for f in k['frames'] for q in f[j][0].tolist()],t=[q for f in k['frames'] for q in f[j][1].tolist()]) for j in N}) for n,k in K.items()},speed=2*c['S']/(c.get('duty',.5)*c['T']))
    open(src+'_rig.bin','wb').write(blob); json.dump(M,open(src+'_rig.parts.json','w')); json.dump(rig,open(src+'_rig.rig.json','w')); print(who,len(N),'joints, walking speed',round(rig['speed'],3))
