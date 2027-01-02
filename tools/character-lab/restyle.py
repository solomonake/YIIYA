"""One sculpt, several looks. Writes meshes for: vinyl (as is), low-poly, building blocks."""
import sys,json,numpy as np,trimesh,fast_simplification as fs
from scipy.spatial import cKDTree
from scipy.ndimage import binary_fill_holes
src,out=sys.argv[1:3]; R=json.load(open(src+'.json')); M={n:trimesh.load(f'{src}_{n}.ply',process=False) for n in R}
flat=lambda v,f,c:trimesh.Trimesh(v[f].reshape(-1,3),np.arange(len(f)*3).reshape(-1,3),vertex_colors=np.repeat(c,3,0),process=False)
B=dict(skin=820,plates=300,spikes=90,eyes=1100); P=[]
for n,m in M.items():
    v,f=fs.simplify(m.vertices.astype(np.float32),m.faces,target_count=B.get(n,400)); col=np.asarray(m.visual.vertex_colors); c=col[cKDTree(m.vertices).query(v[f].mean(1),k=12)[1]].mean(1).astype(np.uint8); P.append(flat(v,f,c))
trimesh.util.concatenate(P).export(out+'_lowpoly.ply')
h=.058; pts=[];cols=[];w=[]
for n,m in M.items():
    p,fi=trimesh.sample.sample_surface(m,160000,seed=1); col=np.asarray(m.visual.vertex_colors)[:,:3].astype(float); pts.append(p); cols.append(col[m.faces[fi]].mean(1)); w.append(np.full(len(p),{'eyes':6.,'plates':3.}.get(n,1.)))
p=np.vstack(pts);c=np.vstack(cols);w=np.concatenate(w); lo=p.min(0)-h; lo[0]=-h*np.ceil(-lo[0]/h); k=((p-lo)/h).astype(int); dim=k.max(0)+2
W=np.zeros(dim);C=np.zeros((*dim,3)); cnt=np.zeros(dim); np.add.at(W,tuple(k.T),w); np.add.at(C,tuple(k.T),c*w[:,None]); np.add.at(cnt,tuple(k.T),1); on=cnt>14; ful=binary_fill_holes(on); C=C/np.maximum(W,1e-9)[...,None]
idx=np.argwhere(on); bx=[]
unit=trimesh.creation.box((h*.965,)*3); V=(idx[:,None]+.5)*h+lo+unit.vertices[None]; F=unit.faces[None]+8*np.arange(len(idx))[:,None,None]; q=(C[on]/18).round()*18
flat(V.reshape(-1,3),F.reshape(-1,3),np.c_[np.repeat(np.clip(q,0,255),12,0),np.full(len(idx)*12,255)].astype(np.uint8)).export(out+'_blocks.ply'); print('blocks',len(idx),'low-poly triangles',sum(len(x.faces) for x in P))
