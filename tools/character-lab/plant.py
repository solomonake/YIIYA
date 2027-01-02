"""Eight small planted defects. First four tune the judge, last four are held back until its design is frozen."""
import trimesh,json,sys,numpy as np,fast_simplification as fs
from scipy.spatial import cKDTree
src,dst=sys.argv[1:3]; R=json.load(open(src+'.json')); P={n:trimesh.load(f'{src}_{n}.ply',process=False) for n in R}
def lab(m): return trimesh.graph.connected_component_labels(m.face_adjacency,node_count=len(m.faces))
def mk(m,v,f=None,c=None): return trimesh.Trimesh(v,m.faces if f is None else f,vertex_colors=m.visual.vertex_colors if c is None else c,process=False)
def drop(m,pick):
    l=lab(m); ids=np.unique(l); cen={i:m.triangles_center[l==i].mean(0) for i in ids}; i=pick(cen); k=l!=i; q=mk(m,m.vertices.copy(),m.faces[k]); q.remove_unreferenced_vertices(); return q
D={}; v=P['eyes'].vertices.copy(); v[v[:,0]>0]+=[.035,.055,.01]; D['eyeup']=('eyes',mk(P['eyes'],v))
D['lostbutton']=('buttons',drop(P['buttons'],lambda c:sorted(c,key=lambda i:c[i][1])[len(c)//2]))
m=P['skin']; v=m.vertices+m.vertex_normals*(.009*np.sin(m.vertices[:,1:2]*95)); D['ridges']=('skin',mk(m,v))
v=P['boots'].vertices.copy(); v[v[:,0]>0]+=[.10,.0,.16]; D['bootgap']=('boots',mk(P['boots'],v))
D['losthand']=('skin',drop(P['skin'],lambda c:max((i for i in c if c[i][1]<1.2),key=lambda i:c[i][0])))
m=P['coat']; a,f=fs.simplify(m.vertices.astype(np.float32),m.faces,target_count=420); D['lowpoly']=('coat',trimesh.Trimesh(a,f,vertex_colors=m.visual.vertex_colors[cKDTree(m.vertices).query(a)[1]],process=False))
m=P['skin']; c=np.array(m.visual.vertex_colors); k=np.linalg.norm(m.vertices-[.30,1.35,.35],axis=1)<.15; c[k,:3]=(120,112,105); D['patch']=('skin',mk(m,m.vertices,c=c))
v=P['skin'].vertices.copy(); k=(v[:,0]>.50)&(v[:,1]>1.25); v[k,0]=.50+(v[k,0]-.50)*.15; D['halfgill']=('skin',mk(P['skin'],v))
for n,(part,m) in D.items():
    json.dump(R,open(f'{dst}_{n}.json','w'))
    for q in R: (m if q==part else P[q]).export(f'{dst}_{n}_{q}.ply')
print(list(D))
