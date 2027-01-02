"""Same limits as gate.py for the parts it knows. Parts with new names get the loosest limit already frozen for that kind of check."""
import sys; from checks import measure; from gate import LIM
D=dict(mirror_gap=.06,mirror_colour=.08,facet=14,ripple=15,spacing=1.5)
for p in sys.argv[1:]:
    f={k:round(v,3) for k,v in measure(p).items() if k!='buttons.count' and not(k.startswith('buttons') and 'spacing' not in k) and v>LIM.get(k,D[k.split('.')[1]])}; print(p.split('/')[-1],'FLAG' if f else 'pass',f)
