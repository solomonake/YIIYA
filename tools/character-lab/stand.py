"""Exact tipping angle from first principles, and the smallest round base that fixes a wobbly print.
A rigid body tipping without slipping raises its balance point until it passes the top of an energy hill; past that it falls.
Height of the balance point at tilt direction n = max over hull points of -(p - com).n, so the hill top can be found directly."""
import numpy as np,trimesh,json,sys
def critical(hull,com,step=.25,dirs=72):
    a=np.radians(np.arange(0,60+step,step)); P=hull-com; best=[]
    for f in np.linspace(0,2*np.pi,dirs,endpoint=False):
        n=np.stack([np.sin(a)*np.cos(f),np.sin(a)*np.sin(f),np.cos(a)],1); H=(-(P@n.T)).max(0); d=np.diff(H)
        # A dip that ends nearly upright is a rock on rounded feet, not a fall. Fallen = still dropping past 10 degrees.
        k=len(d); top=None
        for q,x in enumerate(d):
            if x<-1e-9:
                top=q if top is None else top
                if np.degrees(a[q+1])>10: k=top; break
            else: top=None
        best.append(np.degrees(a[k]))
    i=int(np.argmin(best)); return float(best[i]),round(360*i/dirs)
def base_for(m,target,thick=3.,gap=.0):
    """Disc under the feet, centred under the balance point, sunk 0.6 mm into the soles so it prints as one piece."""
    v=m.vertices; lo=v[:,2].min(); com=m.center_mass; V=m.volume
    for r in np.arange(14,60.5,.5):
        vol=np.pi*r*r*thick; c=(com*V+np.array([com[0],com[1],lo-thick/2+.6])*vol)/(V+vol); t=np.linspace(0,2*np.pi,96,endpoint=False); ring=np.stack([com[0]+r*np.cos(t),com[1]+r*np.sin(t),np.full(96,lo-thick+.6)],1)
        foot=v[v[:,2]<lo+2]; need=np.linalg.norm(foot[:,:2]-com[:2],axis=1).max()
        hull=trimesh.convex.convex_hull(np.vstack([v,ring])).vertices; ang,_=critical(hull,c)
        if ang>=target and r>=need: return r,ang,vol*1.24e-3
    return None
if __name__=='__main__':
    sim=json.load(open('../drop.json')); cube=trimesh.creation.box((10,10,10)); print('control cube (theory 45.0):',critical(cube.vertices,cube.center_mass)[0]); tall=trimesh.creation.box((10,10,40)); print('control tall block (theory 14.0):',critical(tall.vertices,tall.center_mass)[0]); out={}
    for c in ('tobi','sprout','nova','dino'):
        m=trimesh.load(f'../styles/{c}_print.stl'); a,d=critical(m.convex_hull.vertices,m.center_mass); b=None if a>=12 else base_for(m,12); out[c]=dict(tips_at_deg=round(a,1),base=None if b is None else dict(radius_mm=float(b[0]),tips_at_deg=round(b[1],1),extra_g=round(b[2],1))); print(c,out[c],'| simulated, stayed up of 12 leans:',{k:v for k,v in sim[c].items() if k.startswith('lean')})
    json.dump(out,open('../stand.json','w'),indent=1)
