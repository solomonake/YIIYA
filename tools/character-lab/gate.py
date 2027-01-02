"""Limits frozen on tobi1, tobi2 and the four tuning defects, before the held-out defects were measured."""
import sys,multiprocessing as mp
from checks import measure
LIM={'skin.mirror_gap':.02,'eyes.mirror_gap':.02,'boots.mirror_gap':.02,'coat.mirror_gap':.06,'skin.mirror_colour':.03,'eyes.mirror_colour':.08,'boots.mirror_colour':.08,'coat.mirror_colour':.08,
 'skin.facet':14,'eyes.facet':14,'boots.facet':14,'coat.facet':14,'skin.ripple':15,'boots.ripple':15,'coat.ripple':15,'buttons.spacing':1.5}
def faults(p): r=measure(p); return {k:round(r[k],3) for k,l in LIM.items() if r[k]>l}
if __name__=='__main__':
    with mp.get_context('fork').Pool(4) as pool:
        for p,f in zip(sys.argv[1:],pool.map(faults,sys.argv[1:])): print(f"{p.split('/')[-1]:14s}",'FLAG' if f else 'pass',f)
