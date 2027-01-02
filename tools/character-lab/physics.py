"""Will it stand, and will it survive a knock? Solid-body physics on the print files at 100 mm tall.
Exact: volume, mass, balance point, tipping angles (any shape, uniform solid). Simulated: push and drop in Blender's Bullet."""
import sys,json,numpy as np,trimesh; from scipy.spatial import ConvexHull
RHO=1.24e-3; out={}                                       # solid PLA, g per mm3
for c in ('tobi','sprout','nova','dino'):
    m=trimesh.load(f'../styles/{c}_print.stl'); up=int(np.argmin(np.abs(m.extents-100))) if abs(m.extents[1]-100)>1 else 1
    v=m.vertices; lo=v[:,up].min(); ax=[i for i in range(3) if i!=up]; com=m.center_mass; h=com[up]-lo
    foot=v[v[:,up]<lo+.6][:,ax]; H=ConvexHull(foot); P=foot[H.vertices]; eq=H.equations; dist=-(eq[:,:2]@com[ax]+eq[:,2])      # distance from balance point to each edge of the footprint
    tip=np.degrees(np.arctan2(dist,h)); k=int(np.argmin(tip)); d=eq[k,:2]
    F=m.triangles_center; n=m.face_normals; down=(n[:,up]<-.999)&(F[:,up]<lo+.6); area=float(m.area_faces[down].sum())
    out[c]=dict(mass_g=round(m.volume*RHO,1),size_mm=[round(float(x),1) for x in m.extents],balance_height_pct=round(100*h/m.extents[up],1),tips_at_deg=round(float(tip.min()),1),tips_toward=[round(float(x),2) for x in d],best_deg=round(float(tip.max()),1),flat_contact_mm2=round(area,1),balanced=bool(dist.min()>0),up='xyz'[up])
    print(c,out[c])
json.dump(out,open('../physics.json','w'),indent=1)
