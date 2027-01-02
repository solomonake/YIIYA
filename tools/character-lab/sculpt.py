"""Small SDF sculpting kit: smooth-blended solids -> one closed mesh per material. Y up, front is +Z."""
import numpy as np, trimesh
from skimage.measure import marching_cubes
from scipy.ndimage import map_coordinates
H=lambda h: np.array([int(h[i:i+2],16)/255 for i in (1,3,5)],np.float32)
class Sculpt:
    def __init__(s,lo,hi,step):
        s.lo=np.array(lo,np.float32); s.step=step
        ax=[np.arange(a,b,step,dtype=np.float32) for a,b in zip(lo,hi)]
        s.X,s.Y,s.Z=np.meshgrid(*ax,indexing='ij'); s.d=np.full(s.X.shape,9,np.float32); s.c=np.ones(s.X.shape+(3,),np.float32)
    def ell(s,p,r,rot=None):
        q=[s.X-p[0],s.Y-p[1],s.Z-p[2]]
        if rot is not None:
            R=trimesh.transformations.euler_matrix(*rot)[:3,:3].T; q=[R[i,0]*q[0]+R[i,1]*q[1]+R[i,2]*q[2] for i in range(3)]
        k0=np.sqrt(sum((a/b)**2 for a,b in zip(q,r))); k1=np.sqrt(sum((a/b**2)**2 for a,b in zip(q,r)))+1e-6
        return k0*(k0-1)/k1
    def cone(s,a,b,ra,rb):
        a,b=np.array(a,float),np.array(b,float); v=b-a; L=v@v
        t=np.clip(((s.X-a[0])*v[0]+(s.Y-a[1])*v[1]+(s.Z-a[2])*v[2])/L,0,1)
        return np.sqrt((s.X-a[0]-t*v[0])**2+(s.Y-a[1]-t*v[1])**2+(s.Z-a[2]-t*v[2])**2)-(ra+(rb-ra)*t)
    def tube(s,pts,rs): 
        return np.minimum.reduce([s.cone(pts[i],pts[i+1],rs[i],rs[i+1]) for i in range(len(pts)-1)])
    def torus(s,p,R,r,sx=1,sz=1,tilt=0):
        y=s.Y-p[1]-tilt*(s.Z-p[2]); q=np.sqrt(((s.X-p[0])/sx)**2+((s.Z-p[2])/sz)**2)-R; return np.sqrt(q*q+y*y)-r
    def add(s,d,col,k=.05):
        h=np.clip(.5+.5*(s.d-d)/k,0,1); s.d=s.d*(1-h)+d*h-k*h*(1-h); m=h>0; w=h[m][:,None].astype(np.float32); s.c[m]=s.c[m]*(1-w)+H(col)*w; return s
    def cut(s,d,k=.02,col=None):
        h=np.clip(.5-.5*(s.d+d)/k,0,1); s.d=s.d*(1-h)-d*h+k*h*(1-h)
        if col: m=h>0; w=h[m][:,None].astype(np.float32); s.c[m]=s.c[m]*(1-w)+H(col)*w
        return s
    def tint(s,mask,col): m=np.clip(mask,0,1)[...,None]; s.c=s.c*(1-m)+H(col)*m; return s
    def mesh(s,name,rough=.6):
        v,f,_,_=marching_cubes(s.d,1.7e-5); idx=v.T; col=np.stack([map_coordinates(s.c[...,i],idx,order=1) for i in range(3)],1)
        m=trimesh.Trimesh(v*s.step+s.lo,f[:,::-1],process=False)
        if m.volume<0: m.invert()
        if len(col)==len(m.vertices): m.visual=trimesh.visual.ColorVisuals(m,vertex_colors=(np.clip(col,0,1)*255).astype(np.uint8))
        m.metadata['name']=name; return m
def curve(pts,n=14):
    from scipy.interpolate import CubicSpline
    p=np.array(pts,float); t=np.linspace(0,1,len(p)); return CubicSpline(t,p)(np.linspace(0,1,n))
