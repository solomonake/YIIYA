"""Fit detailed hands and one-of-a-kind eyes onto a character: fit.py <name> <web file stem>
Each hand is built from its own traits, seated in the wrist and mirrored. Each eye is drawn until it is unlike every eye ever issued."""
import sys,os,json,numpy as np,trimesh,fast_simplification as fs; from PIL import Image
import limbs_lab as L,eyes_lab as E; from kit import n_
CAST=dict(
 tobi=dict(hand=dict(c='#3f9c97',nail='#ffffff',n=3,L=.33,r=.098,w=.52,tip='disc',spread=.95,palm='#a5dccb',web=1,webc='#ef9a82',tipc='#ef7d6a'),at=(-.568,.735,.148),d=(-.42,-.82,.30),back=(-.55,0,.80),k=.40,
  eye=dict(c=(.245,1.603,.305),r=(.113,.117,.105),yaw=.10,size=.76,p=(.36,.44),hue=(.045,.10),white=[1.,.975,.93],friendly=['round','flower','star','drop','twin','square'])),
 sprout=dict(hand=dict(c='#9a663c',nail='#7bc043',n=3,L=.42,r=.088,w=.50,tip='none',spread=1.0,palm='#c48a52',bark=1,groove=.5,wrist=.14),at=(-.612,.580,.148),d=(-.45,-.80,.32),back=(-.5,.1,.85),k=.40,cuff=('#6f9a3c','#a3c95c',.083,.030),
  eye=dict(c=(.155,1.235,.335),r=(.088,.106,.076),yaw=.08,size=.80,p=(.36,.44),hue=(.20,.30),white=[1.,.98,.93],friendly=['round','flower','star','drop','twin','square'])),
 nova=dict(hand=dict(c='#2f5fc4',nail='#f6c453',n=3,L=.34,r=.108,w=.58,tip='none',spread=.62,palm='#5f8fe8',wrist=.06),at=(-.600,.645,.150),d=(-.38,-.84,.34),back=(-.55,0,.8),k=.40,screen=True),
 dino=dict(eye=dict(c=(.198,1.310,.900),r=(.098,.112,.092),yaw=.09,size=.82,p=(.38,.46),hue=(.44,.52),white=[1.,.98,.95],friendly=['round','flower','star','twin','square','diamond'])))
lin=lambda c: np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4); R=np.random.default_rng
def hands(t):
    L.HAND['fit']=t['hand']; s,n,_=L.hand_('fit'); d=n_(t['d']); z=-np.array(t['back'],float); z=n_(z-np.dot(z,d)*d); M=np.stack([np.cross(d,z),d,z],1); out={}
    for nm,q,cap in(('hands',s,9000),('tips',n,1400)):
        if not (q.d<0).any(): continue
        m=q.mesh('a'); P=m.split(only_watertight=False); m=max(P,key=lambda x:len(x.faces)) if nm=='hands' else m; v=np.asarray(m.vertices,np.float32); f=m.faces; C=np.asarray(m.visual.vertex_colors)[:,:3]/255; N=m.vertex_normals
        a,g=fs.simplify(v,f,target_count=min(cap,len(f)),agg=4) if len(f)>cap else (v,f); u,i=np.unique(g,return_inverse=True); a=a[u]; g=i.reshape(-1,3); from scipy.spatial import cKDTree; dd,j=cKDTree(v).query(a,k=3); w=1/(dd+1e-5); w/=w.sum(1,keepdims=True); nn=(N[j]*w[...,None]).sum(1); nn/=np.linalg.norm(nn,axis=1,keepdims=True); cc=(C[j]*w[...,None]).sum(1)
        b=trimesh.Trimesh(a,g,process=False); p=np.array(t['at'])+a*t['k']@M.T; nn=nn@M.T; fl=np.array([-1,1,1]); out[nm]=(np.vstack([p,p*fl]),np.vstack([nn,nn*fl]),np.vstack([cc,cc]),np.vstack([g,g[:,::-1]+len(p)])); print(f'{nm:6s} sealed {b.is_watertight} triangles each {len(g)}')
    if 'cuff' in t:                                                                            # a ring of moss covers the join
        c0,c1,RR,r=t['cuff']; m=trimesh.creation.torus(RR,r,major_sections=56,minor_sections=18); v=np.array(m.vertices); an=np.arctan2(v[:,1],v[:,0]); b=np.sin(an*17+np.sin(v[:,2]*190))*np.sin(v[:,2]*230+an*6); v=v+m.vertex_normals*(.0065*b)[:,None]; w=np.clip(b,0,1)[:,None]; h=lambda x:np.array([int(x[i:i+2],16)/255 for i in(1,3,5)]); v=v[:,[0,2,1]]*[1,1,-1]; m=trimesh.Trimesh(v,m.faces,process=False); p=np.array(t['at'])+(v+[0,.012,0])@M.T; nn=m.vertex_normals@M.T; cc=h(c0)*(1-w)+h(c1)*w; out['cuffs']=(np.vstack([p,p*[-1,1,1]]),np.vstack([nn,nn*[-1,1,1]]),np.vstack([cc,cc]),np.vstack([m.faces,m.faces[:,::-1]+len(p)]))
    return out
def pick(who,t):
    f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'issued_eyes.json'); reg=json.load(open(f))
    if who in reg: return reg[who],min(E.dist(reg[who],e) for k,e in reg.items() if k!=who)
    import colorsys; hsv=lambda h,s,v:[round(float(x),3) for x in colorsys.hsv_to_rgb(h%1,s,v)]; g=R(sum(map(ord,who)))
    for q in range(4000):
        e,_=E.new(int(g.integers(1e9)),thr=0,tries=1)
        if e['pupil'] not in t['friendly']: continue
        h=g.uniform(*t['hue']); e.update(inner=hsv(h+.045,.72,1.),mid=hsv(h,.82,.86),outer=hsv(h-.03,.9,.28),white=t['white'],size=t['size'],p=round(float(g.uniform(*t['p'])),3),depth=.20); s=min(E.dist(e,x) for x in reg.values())
        if s>=1.35: reg[who]=e; json.dump(reg,open(f,'w')); return e,s
    raise SystemExit('no unused eye found')
def eyes(who,t,stem):
    e,score=pick(who,t); print(f"eye    {e['pupil']} pupil, {e['iris']} pattern, nearest other eye {score:.2f} of {1.35} needed"); hi=E.make(e,nr=300,na=1200)['iris'][2].reshape(300,1200,3); n=512; y,x=np.mgrid[0:n,0:n]; x=(x+.5)/n*2-1; y=1-(y+.5)/n*2; r=np.clip(np.hypot(x,y),0,1)*299; a=(np.arctan2(y,x)%(2*np.pi))/(2*np.pi)*1200; i0=np.floor(r).astype(int); i1=np.minimum(i0+1,299); j0=np.floor(a).astype(int)%1200; j1=(j0+1)%1200; u=(r-i0)[...,None]; w=(a-np.floor(a))[...,None]
    tex=(hi[i0,j0]*(1-u)+hi[i1,j0]*u)*(1-w)+(hi[i0,j1]*(1-u)+hi[i1,j1]*u)*w; Image.fromarray((np.clip(tex,0,1)*255).astype(np.uint8)).quantize(200,dither=Image.Dither.NONE).save(stem+'_iris.png',optimize=True)
    nr,na=18,56; lo=E.make(e,nr=nr,na=na,nw=20); out={}; c=np.array(t['c']); rad=np.array(t['r'])
    def place(v,x,f):
        yaw=-x*t['yaw']; q=np.array([[np.cos(yaw),0,np.sin(yaw)],[0,1,0],[-np.sin(yaw),0,np.cos(yaw)]]); v=v@q.T*rad+c*[x,1,1]; m=trimesh.Trimesh(v,f,process=False); nn=np.array(m.vertex_normals); return v,nn
    def both(v,f,col,uv=None): P=[place(v,x,f) for x in(-1,1)]; return (np.vstack([p[0] for p in P]),np.vstack([p[1] for p in P]),np.vstack([col,col]),np.vstack([f,f+len(v)]))+(() if uv is None else (np.vstack([uv,uv]),))
    v,f,col=lo['white']; v=v.copy(); f=f[:,::-1] if trimesh.Trimesh(v,f,process=False).face_normals[10]@v[f[10,0]]<0 else f; f=f[v[f].mean(1)[:,2]>-.35]; u,i=np.unique(f,return_inverse=True); out['eyes']=both(v[u],i.reshape(-1,3),np.array(col)[u])
    v,f,_=lo['iris']; rr=np.repeat(np.linspace(0,1,nr),na); aa=np.tile(np.linspace(0,2*np.pi,na,endpoint=False),nr); f=f if trimesh.Trimesh(v,f,process=False).face_normals[-10:].mean(0)[2]>0 else f[:,::-1]; A=(rr>.5/nr); out['iris']=both(v,f,np.ones((len(v),3)),np.c_[.5+.5*rr*np.cos(aa),.5-.5*rr*np.sin(aa)]); I=out['iris']; top=np.r_[rr,rr]<1.5/nr; I[1][top]=np.repeat([I[1][:len(v)][(rr>1.5/nr)&(rr<3.5/nr)].mean(0),I[1][len(v):][(rr>1.5/nr)&(rr<3.5/nr)].mean(0)],int(top.sum()//2),0); I[1][:]/=np.linalg.norm(I[1],axis=1,keepdims=True)
    S=[]; G=[]; o=0
    for dx,dy,sz in((.30,.34,.165),(-.26,-.30,.075)):                                          # two window lights on the clear front of the eye
        th=np.linspace(0,2*np.pi,25)[:-1]; p=np.stack([dx+sz*np.cos(th),dy+sz*1.1*np.sin(th)],1); p=np.vstack([[dx,dy],p]); z=np.sqrt(np.maximum(1-(p**2).sum(1),0))*1.012; S.append(np.c_[p,z]); G+=[[o,o+1+i,o+1+(i+1)%24] for i in range(24)]; o+=25
    out['shine']=both(np.vstack(S),np.array(G),np.ones((o,3))); return out
def screen(M,raw,stem):
    """Nova's face is a light, so it needs crisp edges: draw it as a picture instead of colouring corners."""
    p=[q for q in M if q['name']=='visor'][0]; pos=np.frombuffer(raw,np.float32,p['pos'][1],p['pos'][0]).reshape(-1,3); lo,hi=pos.min(0)-.005,pos.max(0)+.005; n=1024; y,x=np.mgrid[0:n,0:n]; X=lo[0]+(x+.5)/n*(hi[0]-lo[0]); Y=hi[1]-(y+.5)/n*(hi[1]-lo[1])
    h=lambda c:np.array([int(c[i:i+2],16)/255 for i in(1,3,5)]); im=np.broadcast_to(h('#14224f'),(n,n,3)).copy(); soft=lambda d,w:1-np.clip(d/w,0,1)
    def tint(w,c): im[:]=im*(1-w[...,None])+h(c)*w[...,None]
    tint(np.clip((Y-1.45)/.4,0,1)*.55,'#3a55a8'); G='#9ff0ff'
    for s in(-1,1): e=np.hypot((X-s*.145)/.052,(Y-1.525)/.082)-1; tint(.45*soft(e*.06,.045),'#3f86d8'); tint(soft(e*.06,.003),G); tint(.8*soft(np.hypot(X-s*.25,Y-1.415)-.022,.03),'#f58b8b')
    a=np.hypot(X,Y-1.455); th=np.arctan2(X,-(Y-1.455)); t=np.clip(th,-1.15,1.15); arc=np.hypot(X-.085*np.sin(t),Y-1.455+.085*np.cos(t)); tint(soft(arc-.011,.003),G); Image.fromarray((np.clip(im,0,1)*255).astype(np.uint8)).quantize(160).save(stem+'_visor.png',optimize=True)
    uv=np.c_[(pos[:,0]-lo[0])/(hi[0]-lo[0]),(hi[1]-pos[:,1])/(hi[1]-lo[1])]; return p,uv
if __name__=='__main__':
    who,stem=sys.argv[1:3]; t=CAST[who]; M=json.load(open(stem+'.parts.json')); blob=bytearray(open(stem+'.bin','rb').read()); new=hands(t) if 'hand' in t else {}
    if 'eye' in t: new.update(eyes(who,t['eye'],stem)); M=[p for p in M if p['name']!='eyes']
    def put(a): o=len(blob); blob.extend(a.tobytes()); return [o,a.size]
    rough=dict(hands=.45 if who=='tobi' else .72 if who=='sprout' else .42,tips=.35,cuffs=.9,eyes=.10,iris=.16,shine=.05)
    for n,x in new.items():
        p,nn,c,f=x[:4]; q=dict(name=n,rough=rough[n],pos=put(p.astype(np.float32)),nor=put(nn.astype(np.float32)),col=put(np.c_[lin(c),np.ones(len(c))].astype(np.float32)),idx=put(f.astype(np.uint32)))
        if len(x)>4: q.update(uv=put(x[4].astype(np.float32)),tex=stem+'_iris.png')
        M.append(q)
    if t.get('screen'): p,uv=screen(M,bytes(blob),stem); p.update(uv=put(uv.astype(np.float32)),tex=stem+'_visor.png',col=put(np.ones((len(uv),4),np.float32)))
    open(stem+'F.bin','wb').write(blob); json.dump(M,open(stem+'F.parts.json','w')); print(who,'total triangles',sum(p['idx'][1]//3 for p in M))
