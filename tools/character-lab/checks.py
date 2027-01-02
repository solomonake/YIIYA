"""Measured checks that need no reference model. Limits come from clean models and the tuning defects only."""
import sys,json,numpy as np,trimesh
from scipy.spatial import cKDTree
def measure(p):
    R=json.load(open(p+'.json')); M={n:trimesh.load(f'{p}_{n}.ply',process=False) for n in R}; o={}; rng=np.random.default_rng(0)
    for n,m in M.items():
        v=m.vertices; k=np.ones(len(v),bool)
        if n=='skin': k=(v[:,1]>1.2)|(v[:,2]>.05)            # the tail is meant to curl to one side
        idx=np.flatnonzero(k); idx=rng.choice(idx,min(5000,len(idx)),replace=False); q=v[idx]*[-1,1,1]; d,j=cKDTree(v).query(q)
        if n!='buttons':
            o[n+'.mirror_gap']=float(np.percentile(d,98)); c=np.array(m.visual.vertex_colors)[:,:3].astype(float); o[n+'.mirror_colour']=float((np.abs(c[idx]-c[j]).mean(1)[d<.03]>40).mean()) if (d<.03).any() else 1.
        N=m.vertex_normals; t=cKDTree(v); s=rng.choice(len(v),min(1500,len(v)),replace=False); o[n+'.ripple']=float(np.median([np.degrees(np.arccos(np.clip(N[t.query_ball_point(v[i],.035)]@N[i],-1,1))).mean() for i in s]))
        o[n+'.facet']=float(np.degrees(np.percentile(m.face_adjacency_angles,90)))
    if 'buttons' not in M: return o
    b=[x.centroid[1] for x in M['buttons'].split(only_watertight=False)]; g=np.diff(sorted(b)); o['buttons.spacing']=float(g.max()/g.min()) if len(g)>1 else 9.; o['buttons.count']=len(b)
    return o
if __name__=='__main__':
    import multiprocessing as mp
    P=sys.argv[1:]
    with mp.get_context('fork').Pool(4) as pool: R=dict(zip([p.split('/')[-1] for p in P],pool.map(measure,P)))
    ks=sorted({k for r in R.values() for k in r}); print(f"{'':22s}"+''.join(f'{n[-10:]:>11s}' for n in R)); [print(f'{k:22s}'+''.join(f'{r.get(k,0):11.3f}' for r in R.values())) for k in ks]
