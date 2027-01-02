"""Method 2: walk outwards from the wrist and count separate peaks in walking distance (how far a fingertip sticks out before its path joins a neighbour's).
Fixed before running: a peak counts if it stands out by 6% of the longest walk. Method 1 (peeling the palm) got 2 of 10 clean hands right and was dropped.
Caught = the count drops below the clean design count. Only hands counted correctly when clean are usable."""
import numpy as np,trimesh,json; from scipy.ndimage import distance_transform_edt as edt; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import dijkstra; from limbs_lab import HAND
H=.012
def peaks(g,share=.06):
    idx=-np.ones(g.shape,int); P=np.argwhere(g); idx[g]=np.arange(len(P)); I=[];J=[];W=[]
    for d in [(a,b,c) for a in(-1,0,1) for b in(-1,0,1) for c in(-1,0,1) if (a,b,c)>(0,0,0)]:
        q=idx[tuple((P+d).T)]; k=q>=0; I.append(np.nonzero(k)[0]); J.append(q[k]); W.append(np.full(k.sum(),np.linalg.norm(d)*H))
    I,J,W=map(np.concatenate,(I,J,W)); G=coo_matrix((W,(I,J)),shape=(len(P),)*2).tocsr(); y=P[:,1]; D=dijkstra(G,directed=False,indices=np.nonzero(y<=y.min()+1)[0],min_only=True); D[~np.isfinite(D)]=0
    nb=[[] for _ in P]; [ (nb[a].append(b),nb[b].append(a)) for a,b in zip(I.tolist(),J.tolist())]; par={}; birth={}; out=[]
    def find(x):
        while par[x]!=x: par[x]=par[par[x]]; x=par[x]
        return x
    for v in np.argsort(-D).tolist():
        roots={find(u) for u in nb[v] if u in par}
        if not roots: par[v]=v; birth[v]=D[v]; continue
        r=max(roots,key=lambda x:birth[x]); par[v]=r
        for o in roots-{r}: out.append(birth[o]-D[v]); par[o]=r
    return 1+int((np.array(out)>share*D.max()).sum())
R=[]
for k,t in HAND.items():
    z=np.load(f'../parts/hand_{k}.npz'); nm='metal' if 'metal_v' in z else 'skin'; m=trimesh.Trimesh(z[nm+'_v'],z[nm+'_f'],process=False); g=np.pad(trimesh.voxel.creation.voxelize(m,H).fill().matrix,14); row=dict(hand=k,want=t['n']+1,clean=peaks(g))
    for r in(3,6,9): f=(edt(~(edt(~g)<=r)==False)*0>1)|g if False else ((edt(edt(~g)<=r)>r)|g); row[f'fused_{r*2*H*100/1.7:.0f}pct']=peaks(f)
    R.append(row); print(row,flush=True)
ok=[r for r in R if r['clean']==r['want']]; ks=[k for k in R[0] if k.startswith('fused')]; S=dict(clean_right=f'{len(ok)}/{len(R)}',**{k:f"{sum(r[k]<r['want'] for r in ok)}/{len(ok)} caught" for k in ks}); print(S); json.dump(dict(summary=S,rows=R),open('../finger_probe.json','w'),indent=1)
