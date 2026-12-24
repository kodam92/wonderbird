import numpy as np,shapely,multiprocessing as mp,pickle
from scipy import ndimage as nd
from rooms_read import B,W,H
h=np.load('raw/h.npy');G=32
def hz(x,z):return nd.map_coordinates(h,[(np.asarray(z)+H/2)/G,(np.asarray(x)+W/2)/G],order=1,mode='nearest')
P=[shapely.make_valid(shapely.Polygon(b[7])) for b in B];tree=shapely.STRtree(P);air=np.array([b[5] for b in B])
def quad(c,s,t,s0,s1,t0,t1):return shapely.Polygon([c+s*a+t*b for a,b in((s0,t0),(s1,t0),(s1,t1),(s0,t1))])
def one(i):
    k,q,ty,y0,y1,ar,_,p=B[i];A=P[i]
    if ar or A.geom_type!='Polygon' or A.area<34:return None
    small=ty==0 or A.area<150;dw0,dh0=(4.4,3.5) if small else(5,4)
    gmax=float(hz(*p.T).max())
    if y1-gmax<dh0+.5 and y1-float(hz(*p.T).min())<dh0+1.2:return None
    n=len(p);E=[]
    for a in range(n):
        u=p[(a+1)%n]-p[a];l=float(np.hypot(*u))
        if l>=dw0+1:E.append((l,a,u/l))
    E.sort(key=lambda e:-e[0]);E=E[:8];best=None;cc=A.representative_point();near=[j for j in tree.query(A.buffer(26)) if j!=i and air[j]==0];A2=A.buffer(.05);In=A.buffer(-.35)
    oth=shapely.union_all([P[j] for j in near]) if near else None
    for l,a,u in E:
        nn=np.array([-u[1],u[0]]);m=(p[a]+p[(a+1)%n])/2
        if A.contains(shapely.Point(m+nn*.3)):nn=-nn
        s=-nn
        fr=(.5,.3,.7) if l>14 else(.5,)
        for f in fr:
            c=p[a]+u*l*f;w=min(max(dw0,min(l,2*l*min(f,1-f))*.42),7 if small else 11)
            if l*min(f,1-f)<w/2+.4:w=dw0
            if l*min(f,1-f)<w/2+.4:continue
            # 반대편 벽
            for l2,a2,u2 in E:
                if a2==a or abs(np.dot(u2,s))>.1:continue
                q0=p[a2];d=np.dot(q0+u2*np.dot(c-q0,u2)-c,s)
                if d<5.5 or d>120:continue
                pos=np.dot(c+s*d-q0,u2)
                if pos<dw0/2+.4 or l2-pos<dw0/2+.4:continue
                w2=min(w,2*min(pos,l2-pos)-.8)
                if w2<dw0:continue
                if not A2.contains(quad(c,s,u,.02,d-.02,-w2/2,w2/2)):continue
                t0,t1=-w2/2,w2/2;s0,s1=.45,d-.45
                for st in(8,4,2,1,.5):
                    while t0>-22 and In.contains(quad(c,s,u,s0,s1,t0-st,t1)):t0-=st
                    while t1<22 and In.contains(quad(c,s,u,s0,s1,t0,t1+st)):t1+=st
                R=quad(c,s,u,s0,s1,t0,t1)
                if oth is not None and oth.intersection(R).area>1:continue
                gx=np.array([c+s*a_+u*b_ for a_ in np.linspace(0,d,5) for b_ in np.linspace(t0,t1,4)]);fl=float(hz(*gx.T).max())+.12
                g1=hz(*np.array([c-s*v for v in(.5,5,10,14)]).T);g2=hz(*np.array([c+s*(d+v) for v in(.5,5,10,14)]).T)
                if fl-g1[0]>1.9 or fl-g2[0]>1.9 or g1.max()>fl+1 or g2.max()>fl+1:continue
                HH=y1-1.1-fl
                if HH<dh0+.15:continue
                cl=[]
                for o,dr in((c-s*.6,-s),(c+s*(d+.6),s)):
                    v=0
                    for r in(7,12,18,25):
                        if oth is not None and oth.intersects(quad(o,dr,u,0,r,-w2/2-.6,w2/2+.6)):break
                        v=r
                    cl.append(v)
                if min(cl)<12:continue
                sc=min(d*(t1-t0),900)**.5+min(cl)*.5+max(cl)*.2+w2+(4 if l>12 else 0)-(fl-min(g1[0],g2[0]))*3
                if best is None or sc>best[0]:
                    best=(sc,dict(i=i,c=c,s=s,u=u,d=d,w=w2,t0=t0,t1=t1,fl=fl,H=HH,a=a,a2=a2,cl=cl,ty=ty))
    return best and best[1]
if __name__=='__main__':
    import collections as C
    with mp.Pool() as pool:R=[r for r in pool.imap(one,range(len(B)),chunksize=200) if r]
    pickle.dump(R,open('ent.pkl','wb'));print(len(R),C.Counter(r['ty'] for r in R))
    for t in range(8):
        a=np.array([[r['d'],r['t1']-r['t0'],r['H'],r['w']] for r in R if r['ty']==t])
        if len(a):print(t,len(a),np.percentile(a,[10,50,90],axis=0).round(1).tolist())
