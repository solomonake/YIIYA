"""Fuse the smallest steady base under a wobbly print, then re-measure the result from the saved file."""
import json,numpy as np,trimesh; from stand import critical,base_for
for c in ('sprout','nova'):
    m=trimesh.load(f'../styles/{c}_print.stl'); r,_,_=base_for(m,12); lo=m.bounds[0][2]; com=m.center_mass; d=trimesh.creation.cylinder(radius=r,height=3,sections=128); d.apply_translation([com[0],com[1],lo-1.5+.6])
    u=trimesh.boolean.union([m,d],engine='manifold'); u.export(f'../styles/{c}_print_base.stl'); k=trimesh.load(f'../styles/{c}_print_base.stl'); a,_=critical(k.convex_hull.vertices,k.center_mass)
    print(c,'base',2*r,'mm wide | closed',k.is_watertight,'| pieces',len(k.split()),'| tips at',round(a,1),'| extra plastic',round((k.volume-m.volume)*1.24e-3,1),'g')
