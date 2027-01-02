"""Pass limits for every style, fixed before the full set was rendered (2027-01-02). Usage: looks_check.py <dir>"""
import sys,os,json,numpy as np; from PIL import Image; from skimage.color import rgb2lab; from scipy.ndimage import binary_dilation as D,binary_erosion as E; from looks_list import L
LIM=dict(shape=.78,separation=12.,face=12.,blown=.08,black=.25,different=10.); d=sys.argv[1]; S=160
im=lambda p:np.asarray(Image.open(p).convert('RGB').resize((S*2,S*2),Image.LANCZOS))/255.; al=lambda p:np.asarray(Image.open(p).split()[-1].resize((S*2,S*2)))>127
ref=al(f'{d}/m/smooth.png'); eref=al(f'{d}/m/smooth_eye.png'); R=[];F=[]
for i,x in enumerate(L):
    p=f'{d}/r/{i:03d}.png'
    if not os.path.exists(p): R.append(dict(i=i,name=x['name'],fail=['not rendered'])); F.append(None); continue
    a=im(p); lab=rgb2lab(a); m=al(f"{d}/m/{x['geo']}.png"); e=eref
    ins=m&~E(m,iterations=5); outs=D(m,iterations=9)&~D(m,iterations=3); q=dict(shape=(m&ref).sum()/(m|ref).sum(),separation=float(np.median([np.linalg.norm(lab[y,z]-np.median(lab[max(0,y-12):y+13,max(0,z-12):z+13][outs[max(0,y-12):y+13,max(0,z-12):z+13]],0)) for y,z in np.argwhere(ins)[::9] if outs[max(0,y-12):y+13,max(0,z-12):z+13].any()])),face=float(lab[...,0][e].std()),blown=float((a[m].min(1)>=.98).mean()),black=float((lab[...,0][m]<6).mean()))
    f=[k for k in q if (q[k]>LIM[k] if k in('blown','black') else q[k]<LIM[k])]; R.append(dict(i=i,name=x['name'],**{k:round(float(v),3) for k,v in q.items()},fail=f)); F.append(lab[::2,::2])
ok=[i for i,f in enumerate(F) if f is not None]; M=ref[::2,::2]
for i in ok:
    z=sorted((float(np.linalg.norm(F[i][M]-F[j][M],axis=1).mean()),j) for j in ok if j!=i)
    if z: R[i]['nearest']=[round(z[0][0],1),L[z[0][1]]['name']]
    if z and z[0][0]<LIM['different']: R[i]['fail'].append('too like '+L[z[0][1]]['name'])
json.dump(dict(limits=LIM,styles=R),open(f'{d}/check.json','w'),indent=1); b=[r for r in R if r['fail']]; print(f'{len(R)-len(b)} of {len(R)} pass')
for r in b: print(' ',r['name'],'|',', '.join(f"{k} {r.get(k,'')}" for k in r['fail']))
