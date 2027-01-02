"""Sculpt -> light web mesh. Fewer triangles, but normals and colours are read back from the full sculpt."""
import sys,json,numpy as np,trimesh,fast_simplification as fs
from scipy.spatial import cKDTree
src,out=sys.argv[1:3]; B=dict(a.split('=') for a in sys.argv[3:]); R=json.load(open(src+'.json')); M=[]; lin=lambda c: np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
blob=bytearray()
def put(a): o=len(blob); blob.extend(a.tobytes()); return [o,a.size]
for n,r in R.items():
    m=trimesh.load(f'{src}_{n}.ply',process=False); v=m.vertices.astype(np.float32); f=m.faces; N=m.vertex_normals; C=np.array(m.visual.vertex_colors)[:,:3]/255
    if n in('eyes','visor'): k=m.triangles_center[:,2]>(.27 if n=='eyes' else .08); f=f[k]                                # the back is hidden inside the head
    a,g=fs.simplify(v,f,target_count=min(int(B[n]),len(f)),agg=4) if int(B[n])<len(f) else (v,f)
    u,inv=np.unique(g,return_inverse=True); a=a[u]; g=inv.reshape(-1,3); d,i=cKDTree(v).query(a,k=3); w=1/(d+1e-5); w/=w.sum(1,keepdims=True)
    nn=(N[i]*w[...,None]).sum(1); nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9; cc=(lin(C[i])*w[...,None]).sum(1)
    e=np.r_[0]; M.append(dict(name=n,rough=r,pos=put(a.astype(np.float32)),nor=put(nn.astype(np.float32)),col=put(np.c_[cc,np.ones(len(cc))].astype(np.float32)),idx=put(g.astype(np.uint32)))); err=cKDTree(a).query(v[::37])[0].max() if n not in('eyes','visor') else 0
    print(f'{n:8s} {len(m.faces):7d} -> {len(g):6d} tris, {len(a):6d} points')
open(out+'.bin','wb').write(blob); json.dump(M,open(out+'.parts.json','w'))
