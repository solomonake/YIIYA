"""Nova: a helmeted space explorer. Padded suit, glossy visor with a light-up face, backpack."""
import sys,multiprocessing as mp; from kit import *
out=sys.argv[1]; st=float(sys.argv[2]) if len(sys.argv)>2 else .010
LO,HI=(-1.05,-.05,-.72),(1.05,2.15,.72); CR,CR2,CB,CB2,CO='#f2e8d5','#d9c9ab','#2f5fc4','#5f8fe8','#f0745a'
A0=[(-.25,1.02,0),(-.46,.85,.05),(-.58,.67,.14)]; D0,N0=n_((-.38,-.84,.34)),n_((-.55,0,.8))
A1,D1,N1=(mirror(A0),D0*[-1,1,1],N0*[-1,1,1]) if REST else ([(.25,1.02,0),(.50,.86,.08),(.70,1.00,.20)],n_((.45,.88,.10)),n_((-.1,0,1)))
def suit():
    s=Sculpt(LO,HI,st); s.add(s.ell((0,.86,0),(.335,.34,.275)),CR,.01); s.add(s.ell((0,.64,0),(.305,.19,.255)),CR,.10)
    for x in(-1,1):
        s.add(s.cone((x*.165,.60,0),(x*.19,.27,.01),.165,.145),CR,.05)
        for y in(.47,.42,.37): s.add(ring(s,(x*(.19-.07*(y-.27)),y,.005),(0,1,0),.118,.040),CR2,.010)                                                 # bellows at the knee
    for P in(A0,A1):
        P=[np.array(p) for p in P]; ax=n_(P[2]-P[1]); up=n_(P[1]-P[0]); s.add(s.tube(P,[.135,.118,.105]),CR,.04); s.add(s.cone(P[0]+up*.02,P[0]+up*.05,.152,.150),CB,.008)
        for t in(-.045,0,.045): s.add(ring(s,P[1]+(ax if t>0 else up)*t,n_(ax+up),.088,.036),CR2,.010)                                                  # bellows at the elbow
        s.add(disc(s,P[2]+ax*.0,ax,.118,.030,.02),CO,.006)
    base=s.d.copy(); patch(s,base,np.maximum(np.abs(s.Y-.655)-.036,np.sqrt(s.X**2+s.Z**2)-.40),.022,CB,front=np.full(s.d.shape,-9,np.float32)); patch(s,base,rect(s.X,s.Y-.655,.060,.050,.018),.046,'#f6c453')
    patch(s,base,rect(s.X,s.Y-.885,.150,.105,.035),.030,CR2); b2=s.d.copy()
    for i,c in enumerate((CO,'#f6c453','#63c7b2')): patch(s,b2,np.sqrt((s.X+.085-i*.060)**2+(s.Y-.850)**2)-.021,.016,c)
    patch(s,b2,rect(s.X+.025,s.Y-.930,.085,.022,.008),-.004,CB); s.tint(.9*soft(np.maximum(rect(s.X+.025,s.Y-.930,.080,.018,.008),-s.Z),.006),'#9fe3ff')
    s.cut(np.maximum(np.abs(base)-.010,np.maximum(np.abs(s.X)-.005,np.maximum(s.Z,np.abs(s.Y-.5)-.1))),.008,CR2); s.add(s.torus((0,1.125,0),.235,.062),CB,.006); s.add(s.torus((0,1.165,0),.225,.030),CR2,.006)
    return s.mesh('suit')
def helmet():
    s=Sculpt(LO,HI,st); s.add(s.ell((0,1.50,-.01),(.50,.445,.455)),CR,.01); s.d=s.d.astype(np.float32); sh=s.d.copy(); reg=np.sqrt((s.X/.385)**2+((s.Y-1.49)/.290)**2)-1; reg*=.30
    s.cut(np.maximum(s.ell((0,1.49,.10),(.45,.36,.44)),np.maximum(reg,.02-s.Z)),.015,CB); s.add(np.sqrt(np.maximum(np.abs(reg)-.008,0)**2+np.where(s.Z>0,sh-.004,9)**2)-.030,CB,.008)   # rounded rim around the opening
    strip=np.maximum(np.maximum(sh-.014,np.abs(s.X)-.055),np.maximum(reg*-1+.05,-9)); s.add(np.maximum(strip,1.5-s.Y),CO,.010)
    for x in(-1,1):
        s.add(disc(s,(x*.495,1.48,-.02),(1,0,0),.135,.050,.025),CB,.012); s.add(disc(s,(x*.545,1.48,-.02),(1,0,0),.080,.030,.02),CO,.006); s.add(s.cone((x*.515,1.58,-.06),(x*.555,1.80,-.10),.020,.014),CR2,.02); s.add(s.cone((x*.557,1.835,-.103),(x*.557,1.84,-.103),.045,.045),'#f6c453',.008)
    return s.mesh('helmet')
def visor():
    v=Sculpt((-.5,1.1,-.42),(.5,1.9,.55),.007); v.add(v.ell((0,1.49,.045),(.425,.345,.400)),'#14224f',.01); v.tint(np.clip((v.Y-1.45)/.4,0,1)*.55,'#3a55a8'); f=(v.Z>.15); G='#9ff0ff'
    for x in(-1,1):
        e=np.sqrt(((v.X-x*.145)/.052)**2+((v.Y-1.525)/.082)**2)-1; v.tint(f*.45*soft(e*.06,.045),'#3f86d8'); v.tint(f*soft(e*.06,.006),G); v.tint(f*.8*soft(np.sqrt((v.X-x*.25)**2+(v.Y-1.415)**2)-.022,.03),'#f58b8b')
    a=np.sqrt(v.X**2+(v.Y-1.455)**2); arc=np.where(v.Y<1.425,np.abs(a-.085),9); v.tint(f*soft(arc-.011,.006),G); return v.mesh('visor')
def gear():
    s=Sculpt(LO,HI,st)
    for x in(-1,1):
        s.add(s.cone((x*.19,.29,.01),(x*.195,.13,.02),.158,.155),CB,.006); s.add(s.ell((x*.205,.115,.125),(.155,.115,.225)),CB,.06); s.add(s.torus((x*.19,.295,.01),.145,.036),CB2,.008); s.add(s.ell((x*.205,.035,.11),(.172,.046,.248)),'#1f3f88',.008)
        toe=np.maximum(s.ell((x*.205,.115,.125),(.163,.123,.233)),.235-s.Z); s.add(toe,CB2,.010)
    s.d=np.maximum(s.d,.0-s.Y); hand(s,A0[-1],D0,N0,CB,CB2,1.02); hand(s,A1[-1],D1,N1,CB,CB2,1.02)
    s.add(box(s,(0,.90,-.345),(.245,.235,.120),.075),CO,.006); s.add(box(s,(0,.965,-.46),(.165,.100,.040),.03),'#ff9a80',.008)
    for x in(-1,1): s.add(s.cone((x*.285,.74,-.35),(x*.285,1.02,-.35),.066,.066),CR2,.008); s.add(disc(s,(x*.285,1.085,-.35),(0,1,0),.040,.022,.012),'#f6c453',.006); s.add(s.cone((x*.285,.665,-.35),(x*.285,.63,-.35),.040,.058),CB,.008)
    return s.mesh('gear')
F=dict(suit=(suit,.6),helmet=(helmet,.28),visor=(visor,.04),gear=(gear,.42))
def go(n): return F[n][0]()
if __name__=='__main__':
    with mp.get_context('fork').Pool(4) as p: R=p.map(go,list(F),chunksize=1)
    save(out,{n:(m,F[n][1]) for n,m in zip(F,R)})
