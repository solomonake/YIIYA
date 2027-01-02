import os,json,numpy as np,trimesh
from sculpt import *
REST=os.environ.get('POSE')=='rest'
n_=lambda v: np.array(v,float)/np.linalg.norm(v)
def ring(s,p,n,R,r):
    q=[s.X-p[0],s.Y-p[1],s.Z-p[2]]; h=sum(a*b for a,b in zip(q,n)); rad=np.sqrt(np.maximum(sum(a*a for a in q)-h*h,0)); return np.sqrt((rad-R)**2+h*h)-r
def disc(s,p,n,R,hh,r=.02):
    q=[s.X-p[0],s.Y-p[1],s.Z-p[2]]; h=sum(a*b for a,b in zip(q,n)); rad=np.sqrt(np.maximum(sum(a*a for a in q)-h*h,0)); return rect(rad,h,R,hh,r)
def rect(u,v,hu,hv,r):
    a,b=np.abs(u)-hu+r,np.abs(v)-hv+r; return np.sqrt(np.maximum(a,0)**2+np.maximum(b,0)**2)+np.minimum(np.maximum(a,b),0)-r
def box(s,p,h,r):
    q=[np.abs(c-a)-b+r for c,a,b in zip((s.X,s.Y,s.Z),p,h)]; return np.sqrt(sum(np.maximum(a,0)**2 for a in q))+np.minimum(np.maximum.reduce(q),0)-r
def smax(a,b,k=.012): h=np.clip(.5+.5*(a-b)/k,0,1); return b*(1-h)+a*h+k*h*(1-h)
def patch(s,base,reg,lift,col,k=.006,front=None): s.add(smax(np.maximum(base-lift,(-s.Z+.05) if front is None else front),reg,.014),col,k)
def soft(d,w): return 1-np.clip(d/w,0,1)
def mirror(a): return [(-x,y,z) for x,y,z in a]
def save(out,parts):
    for n,(m,r) in parts.items(): print(f"{n:8s} tris {len(m.faces):7d} closed {m.is_watertight} pieces {len(m.split(only_watertight=False))}",flush=True); m.export(f'{out}_{n}.ply')
    json.dump({n:r for n,(m,r) in parts.items()},open(out+'.json','w'))
def hand(s,w,d,nm,col,tip,k=1.):
    """Wrist, palm, three fingers and a thumb. Thumb points to the middle of the body."""
    if os.environ.get("FIT"): return                                                       # fit.py adds detailed hands instead
    side=n_(np.cross(d,nm)); nm=n_(np.cross(side,d)); w=np.array(w); h=w+d*.17*k; i=np.sign(np.dot(side,(-w[0],0,0))) or 1
    s.add(s.cone(w-d*.03,h,.062*k,.07*k),col,.012); s.add(s.cone(h-side*.03*k,h+side*.03*k,.078*k,.078*k),col,.04)
    for a,b in((-.085,.145),(0,.178),(.085,.145)): q=h+(side*a+d*b+nm*.012)*k; s.add(s.cone(h+(side*a*.6+d*.03)*k,q,.040*k,.033*k),col,.022); s.add(s.cone(q,q+d*.002,.044*k,.044*k),tip,.02)
    q=h+(side*i*.150+d*.045+nm*.03)*k; s.add(s.cone(h+(side*i*.04-d*.01)*k,q,.040*k,.033*k),col,.025); s.add(s.cone(q,q+d*.002,.043*k,.043*k),tip,.02)
