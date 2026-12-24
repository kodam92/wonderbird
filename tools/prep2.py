# prep.py 결과 위에 거리 시설·가로수·주차·간판·입체 건물 정보를 더한다
src=open('prep.py').read()
a=src.index('# ---------- terrain');b=src.index('# ---------- buildings');c=src.index('# ---------- roads');d=src.index('PT={');e_=src.index('# ---------- tree + water')
ROADS_SRC=src[c:d];BLD_SRC=src[b:c]
exec(src[:a].replace("x['names'] or {}","x.get('names') or {}"))
G=32;h=np.load('raw/h.npy')
def hz(x,z):return nd.map_coordinates(h,[(np.asarray(z)+H/2)/G,(np.asarray(x)+W/2)/G],order=1,mode='nearest')
sat=np.asarray(Image.open(OUT+'ground.jpg')).astype(float)/255
bs=BLD_SRC.split("CH=1024;NX")
exec(bs[0])
# --- 입체 건물: 부분(part) 자료가 있으면 겉윤곽 대신 사용
pt=rd('part');ptree=shapely.STRtree([b['p'] for b in B]);use=collections.defaultdict(list)
for x in pt:
    hh=x['height'] or (x['num_floors'] or 0)*3.6
    if not hh:continue
    for p in polys(x['g']):
        if p.area<6:continue
        i=ptree.query(p.representative_point(),predicate='within')
        if len(i):use[min(i,key=lambda k:B[k]['a'])].append((p,x['min_height'] or 0,hh))
drop=set();new=[]
for i,ps in use.items():
    b=B[i]
    if shapely.union_all([p for p,_,_ in ps]).area<.6*b['a']:continue
    drop.add(i);g0=float(hz(*np.array(b['p'].exterior.coords).T).min())
    for p,m0,hh in ps:
        q=p.simplify(.3);q=q if q.geom_type=='Polygon' else p
        new.append(dict(b,p=q,a=p.area,c=(p.centroid.x,p.centroid.y),h=max(hh,m0+1),m0=m0,g0=g0))
B=[b for i,b in enumerate(B) if i not in drop]+new;print('parts used',len(new),'outlines replaced',len(drop))
keep=[]
for b in B:   # 수원월드컵경기장: 관중석은 게임에서 따로 만들고 지붕만 띄운다
    if abs(b['c'][0]+5294)<130 and abs(b['c'][1]-6502)<130 and b['a']>5000:
        if b['x']['class']=='stadium':continue
        b.update(m0=27,g0=float(hz([-5305],[6498])[0]),h=30,t=4)
    if b['x']['n']=='롯데몰성복점':   # 저층부는 interior.js가 그린다. 7~22층 오피스텔만 띄운다(평면은 추정)
        c=np.array([-1352,3493]);e=np.array([.936,.352]);f=np.array([-.352,.936]);tw=shapely.Polygon([c-e*33-f*10,c+e*33-f*10,c+e*33+f*10,c-e*33+f*10])
        b.update(p=tw,a=tw.area,c=tuple(c),t=1,num=0,m0=30.05,g0=88.0,h=89)
    keep.append(b)
B=keep
for b in B:
    n=b['x']['n']
    if n=='갤러리아백화점':b['t']=6
    if n=='네이버 그린팩토리':b['t']=7
s2="CH=1024;NX"+bs[1]
s2=s2.replace("base=gy.min();top=gy.max()","base=b['g0']+b['m0'] if 'g0' in b else gy.min();top=gy.max() if not b.get('m0') else -99")
s2=s2.replace("b['y1']=max(base+b['h'],top+2.5)","b['y1']=max((b['g0'] if 'g0' in b else base)+b['h'],top+2.5)").replace("*map(int,col),0)","*map(int,col),int(bool(b.get('m0'))))")
exec(s2)
exec(ROADS_SRC)   # roads, rshape
for r_ in roads:r_[2]=np.array(r_[2]).reshape(-1,2)/5
rl=[(r[0],shapely.LineString(r[2])) for r in roads if r[0]<=6 and not r[1]];rt2=shapely.STRtree([g for _,g in rl])
btree=shapely.STRtree([b['p'] for b in B])
infra=rd('infra');ins=lambda x,z:abs(x)<W/2-5 and abs(z)<H/2-5
def nearroad(x,z,mx=25,cl=6):
    p=shapely.Point(x,z);best=None
    for i in rt2.query(p.buffer(mx)):
        c_,g=rl[i];dd=g.distance(p)
        if c_<=cl and dd<mx and(best is None or dd<best[0]):best=(dd,c_,g)
    if not best:return None
    _,c_,g=best;s=g.project(p);a=np.array(g.interpolate(max(0,s-1)).coords[0]);q=np.array(g.interpolate(min(g.length,s+1)).coords[0]);v=(q-a)/(np.hypot(*(q-a)) or 1);return best[0],c_,np.array(g.interpolate(s).coords[0]),v
I=lambda *v:[int(round(k*5)) for k in v]
cross=[];sig=[];bus=[];tow=[];lampr=[]
for x in infra:
    k=x['class'];g=x['g']
    if g.is_empty:continue
    p=g.representative_point()
    if not ins(p.x,p.y):continue
    if k in('crossing','traffic_signals'):
        n=nearroad(p.x,p.y,12,5)
        if not n:continue
        dd,c_,q,v=n;w=WD[c_]/2+.5;nn=np.array([-v[1],v[0]])
        if k=='crossing':cross.append(I(*(q-nn*w),*(q+nn*w)))
        else:
            sig.append([*I(*(q+nn*(w+1.2))),round(float(np.arctan2(v[0],v[1])),2)])
            if c_<=4:q2=q-v*9;cross.append(I(*(q2-nn*w),*(q2+nn*w)))
    elif k=='bus_stop':
        n=nearroad(p.x,p.y,25,5)
        if n:
            dd,c_,q,v=n;o=np.array([p.x,p.y])-q;nn=np.array([-v[1],v[0]]);s=1 if o@nn>=0 else -1;pos=q+nn*s*(WD[c_]/2+2.6)
            if not any(abs(pos[0]*5-t[0])+abs(pos[1]*5-t[1])<60 for t in bus):bus.append([*I(*pos),round(float(np.arctan2(nn[0]*-s,nn[1]*-s)),2)])
    elif k=='power_tower':tow.append(I(p.x,p.y))
    elif k=='street_lamp':lampr.append((p.x,p.y))
for x in pq.read_table('raw/seg2.parquet').to_pylist():
    if x['subclass']=='crosswalk':
        g=loc(x['geometry'])
        if g.geom_type=='LineString' and g.length<60 and ins(*g.centroid.coords[0]):cross.append(np.round(shapely.get_coordinates(g)*5).astype(int).ravel().tolist())
lines=[]
for x in infra:
    if x['class']=='power_line' and x['g'].geom_type=='LineString':
        g=x['g'].intersection(box)
        for s in shapely.get_parts(g):
            if s.geom_type=='LineString' and s.length>50:lines.append(enc(s.coords))
# --- 금지 구역 지도(1 m)
occ=ras([b['p'].buffer(1.2) for b in B]+[p for x in wt for p in polys(x['g'])],1);rd_=ras([g.buffer(WD[c_]/2+.4,cap_style='flat') for c_,g in rl],1)
bad=occ|rd_|ras([shapely.LineString(r[2]).buffer(WD[r[0]]/2+2.5) for r in roads if r[1]],1)
def free(x,z,m=bad):return ins(x,z) and not m[int(z+H/2),int(x+W/2)]
taken=np.zeros((H//3+1,W//3+1),bool)
def claim(x,z):
    i,j=int((z+H/2)/3),int((x+W/2)/3)
    if taken[i,j]:return False
    taken[i,j]=1;return True
rng=np.random.default_rng(3)
lamps=[];st=[]
for x,z in lampr:
    if ins(x,z) and claim(x,z):lamps.append((x,z,float('nan')))
def along(g,step,off,start):
    s=start
    while s<g.length-3:
        a=np.array(g.interpolate(s).coords[0]);b_=np.array(g.interpolate(min(g.length,s+1)).coords[0]);v=b_-a;l=np.hypot(*v)
        if l>1e-6:
            v/=l
            for sd in(1,-1):yield a+np.array([-v[1],v[0]])*sd*off,v,sd,s
        s+=step
for c_,g in rl:
    if c_ in(1,2,3,4):
        for p,v,sd,s in along(g,34,WD[c_]/2+1.1,9):
            if free(*p) and claim(*p):lamps.append((*p,float(np.arctan2(v[1]*sd,-v[0]*sd))))
cells_=set()
for c_,g in rl:
    if c_ in(2,3,4,5):
        for p,v,sd,s in along(g,9 if c_<5 else 13,WD[c_]/2+2,4):
            if c_==5 and rng.random()<.6:continue
            k=(int((p[0]+W/2)/8),int((p[1]+H/2)/8))
            if k in cells_ or not free(*p) or not claim(*p):continue
            cells_.add(k);st.append(p)
# --- 주차: 주차장 다각형 안 줄지어, 단지 안 길가 직각 주차
park=[]
pk=[p for x in infra if x['class']=='parking' for p in polys(x['g'])]
def addcar(x,z,yaw,pr):
    if free(x,z) and claim(x,z):park.append((x,z,yaw,rng.random()<pr))
for p in pk:
    r=shapely.minimum_rotated_rectangle(p);q=np.array(r.exterior.coords);u=q[1]-q[0];w=q[2]-q[1]
    if np.hypot(*u)<np.hypot(*w):u,w=w,u;q=q[1:]
    lu_,lw=np.hypot(*u),np.hypot(*w)
    if lw<5:continue
    u/=lu_;w/=lw;y=3
    row=0
    while y<lw-2:
        s=1.6
        while s<lu_-1:
            c0=q[0]+u*s+w*y
            if p.contains(shapely.Point(c0)):addcar(*c0,float(np.arctan2(w[0],w[1])),.68)
            s+=2.6
        y+=5.2 if row%2==0 else 11.5
        row+=1
for c_,g in rl:
    if c_==6 and g.length>14:
        hit=rt.query(g.centroid,predicate='within')
        if len(hit)==0:continue
        for p,v,sd,s in along(g,2.7,WD[6]/2+2.7,3):
            if rng.random()<.86:addcar(*p,float(np.arctan2(-v[1]*sd,v[0]*sd)),.62)
print('cross',len(cross),'sig',len(sig),'bus',len(bus),'tower',len(tow),'lamp',len(lamps),'street trees',len(st),'park',len(park),'lines',len(lines))
np.array([[round(p[0]*2),round(p[1]*2)] for p in st],'<i2').tofile(OUT+'streettrees.bin')
np.array([[round(p[0]*2),round(p[1]*2),32767 if p[2]!=p[2] else round(p[2]*1000)] for p in lamps],'<i2').tofile(OUT+'lamps.bin')
np.array([[round(p[0]*2),round(p[1]*2),round(p[2]*1000)*2+int(p[3])] for p in park],'<i2').tofile(OUT+'parked.bin')
# --- 간판: 실제 상호를 도로 쪽 벽에
pl=[x for x in rd('place') if x['n'] and (x['confidence'] or 0)>.45];signs=[];slot=set()
pl.sort(key=lambda x:-(x['confidence'] or 0));emoji=re.compile('[^\uac00-\ud7a3A-Za-z0-9&\'.·\\- ]')
for x in pl:
    p=x['g'];n=re.sub(r'\s*\(.*?\)','',x['n']);n=emoji.sub('',n).strip()
    if not 2<=len(n)<=13 or not ins(p.x,p.y):continue
    i=btree.query(p.buffer(10),predicate='intersects')
    i=[k for k in i if B[k]['t'] in(0,2,3) and not B[k].get('m0') and B[k]['h']>3.4]
    if not i:continue
    k=min(i,key=lambda k:B[k]['p'].distance(p));b=B[k];q=np.array(shapely.geometry.polygon.orient(b['p'],1).exterior.coords);best=[]
    for e in range(len(q)-1):
        v=q[e+1]-q[e];l=np.hypot(*v)
        if l<4.5:continue
        v/=l;out=np.array([v[1],-v[0]]);m=(q[e]+q[e+1])/2;t_=m+out*4
        if occ[min(H-1,max(0,int(t_[1]+H/2))),min(W-1,max(0,int(t_[0]+W/2)))]:continue
        r=nearroad(*(m+out*3),40,5);best.append(((r[0] if r else 60)-min(l,20)*.3,e,l,v,out))
    best.sort(key=lambda t:t[0]);done=False;fl=max(1,min(5,int(b['h']/3.8)))
    for _,e,l,v,out in best[:3]:
        ns=max(1,int(l//6.5));w=min(6,l/ns-.5)
        for f in range(fl):
            for s in range(ns):
                if (k,e,f,s) in slot or done:continue
                slot.add((k,e,f,s));o=q[e]+v*(l*(s+.5)/ns)+out*.22;y=b['y0']+3.05+f*3.8
                if y+.6>b['y1']:continue
                signs.append([*I(o[0],o[1]),int(round(y*5)),int(round(float(np.arctan2(out[0],out[1]))*100)),int(round(w*10)),n]);done=True
print('signs',len(signs))
json.dump(signs,open(OUT+'signs.json','w'),ensure_ascii=False,separators=(',',':'))
json.dump(dict(cross=cross,signal=sig,bus=bus,tower=tow,line=lines),open(OUT+'props.json','w'),separators=(',',':'))
for b in B:
    if abs(b['c'][0]+5294)<130 and abs(b['c'][1]-6502)<130:print('stadium',b['x']['n'],b['a'],b['h'],b['c'],b['x']['class'])
for x in lu:
    if '수원월드컵경기장' in x['n']:print(x['class'],x['g'].bounds, x['g'].area)
