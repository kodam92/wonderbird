import pyarrow.parquet as pq,numpy as np,shapely,json,struct,re,collections
from shapely import affinity
from shapely.ops import transform,substring
from pyproj import CRS,Transformer
from PIL import Image,ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from rasterio.features import rasterize
from rasterio.transform import from_origin
from sat import L,W,H
OUT='/home/user/wonderbird/data/'
T=Transformer.from_crs('EPSG:4326',L,always_xy=True)
def loc(g):  # local metres, z south-positive
    return shapely.transform(shapely.from_wkb(g),lambda a:np.column_stack((lambda x,y:(x,-np.array(y)))(*T.transform(a[:,0],a[:,1]))))
box=shapely.box(-W/2,-H/2,W/2,H/2)
def rd(n):
    r=pq.read_table(f'raw/{n}.parquet').to_pylist()
    for x in r:x['g']=loc(x.pop('geometry'));x['n']=(x['names'] or {}).get('primary') or ''
    return r
def polys(g):
    g=shapely.make_valid(g) if not g.is_valid else g
    return [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type=='Polygon' and p.area>1]
bl,wt,lu,sg,ld=[rd(n) for n in('building','water','landuse','segment','land')]
def ras(gs,res,dt='uint8'):
    gs=[g for g in gs if not g.is_empty]
    if not gs:return np.zeros((int(H/res),int(W/res)),dt)
    return rasterize([(affinity.scale(g,1,-1,origin=(0,0)),1) for g in gs],out_shape=(int(H/res),int(W/res)),transform=from_origin(-W/2,H/2,res,res),dtype=dt)
# ---------- terrain
Z=13;X0,Y0=6986,3176
dem=np.vstack([np.hstack([(lambda p:p[...,0]*256+p[...,1]+p[...,2]/256-32768)(np.asarray(Image.open(f'dem/{x}_{y}.png').convert('RGB')).astype(float)) for x in range(X0,6991)]) for y in range(Y0,3182)])
G=32;gx=np.arange(-W/2,W/2+1,G);gz=np.arange(-H/2,H/2+1,G)
inv=Transformer.from_crs(L,'EPSG:4326',always_xy=True)
def sample(step):
    xs=np.arange(-W/2,W/2+1,step);zs=np.arange(-H/2,H/2+1,step);a,b=np.meshgrid(xs,zs)
    lo,la=inv.transform(a,-b);n=2**Z
    px=((lo+180)/360*n-X0)*256-.5;py=((1-np.arcsinh(np.tan(np.radians(la)))/np.pi)/2*n-Y0)*256-.5
    return nd.map_coordinates(dem,[py,px],order=1,mode='nearest')
h=sample(16)
wpoly=[p for x in wt for p in polys(x['g']) if x['class'] not in('swimming_pool','wastewater') and p.area>250]
bm=ras([p for x in bl for p in polys(x['g'])],16);bm=np.pad(bm,((0,1),(0,1)),mode='edge').astype(float)
urb=np.clip(nd.gaussian_filter(bm,8)*5,0,1)
# urban DEM includes roofs: lean towards low percentile then smooth
low=nd.gaussian_filter(nd.percentile_filter(h,30,size=9),4)
h=h*(1-urb)+low*urb;h=nd.gaussian_filter(h,1.0)
xs=np.arange(-W/2,W/2+1,16);zs=np.arange(-H/2,H/2+1,16)
for x in wt:   # flatten lakes, sink rivers slightly
    for p in polys(x['g']):
        if p.area<3000:continue
        still=x['class'] not in('river','stream','canal')
        x0,z0,x1,z1=p.bounds;i0,i1=np.searchsorted(xs,[x0-20,x1+20]);j0,j1=np.searchsorted(zs,[z0-20,z1+20])
        a,b=np.meshgrid(xs[i0:i1],zs[j0:j1]);m=shapely.contains_xy(p.buffer(14 if still else 4),a,b)
        s=h[j0:j1,i0:i1]
        if m.any():
            if still:s[m]=np.percentile(s[m],20)-.5
            else:s[m]=nd.minimum_filter(s,5)[m]-1.5
h=h[::2,::2];assert h.shape==(len(gz),len(gx));print('terrain',h.min(),h.max())
np.round(h*20).astype('<i2').tofile(OUT+'terrain.bin')   # 5 cm units
def hz(x,z):return nd.map_coordinates(h,[(np.asarray(z)+H/2)/G,(np.asarray(x)+W/2)/G],order=1,mode='nearest')
# ---------- satellite base
sat=np.load('raw/tci.npy').transpose(1,2,0).astype(float)/255
sat=np.clip(sat,0,1)**.72
g=sat.mean(2,keepdims=True);sat=np.clip(g+(sat-g)*1.12,0,1)
Image.fromarray((sat*255).astype('uint8')).save(OUT+'ground.jpg',quality=88)
# ---------- buildings
res=[p for x in lu if x['class']=='residential' for p in polys(x['g'])];rt=shapely.STRtree(res)
OV={'경기도서관':(24,2),'갤러리아백화점':(75,2),'분당 서울대학교병원':(62,2),'성남아트센터 오페라하우스':(30,2),'롯데백화점':(58,2),'AK& 기흥':(40,2),'판교도서관':(18,2)}
B=[]
for x in bl:
    ps=polys(x['g'])
    for p in ps:
        if p.area<14 or not box.contains(p.centroid):continue
        q=p.simplify(.35);q=q if q.geom_type=='Polygon' and q.area>10 else p
        B.append(dict(x=x,p=q,a=p.area,c=(p.centroid.x,p.centroid.y)))
for b in B:
    x=b['x'];n=x['n'];cl=x['class'] or '';st=x['subtype'] or ''
    m=re.fullmatch(r'(?:제)?(\d{3,4})\s*동?',n);b['num']=int(m[1]) if m else 0
    if not m:
        m=re.search(r'(\d{3,4})동$',n);b['num']=int(m[1]) if m else 0
    h0=x['height'] or 0;f=x['num_floors'] or 0
    b['h']=h0 if h0>2 else f*(2.9 if cl=='apartments' or b['num'] else 3.6)+1.5 if f else 0
    r=shapely.minimum_rotated_rectangle(b['p']);c=np.array(r.exterior.coords);e=sorted((np.hypot(*(c[1]-c[0])),np.hypot(*(c[2]-c[1]))));b['w'],b['l']=e
    hit=rt.query(shapely.Point(b['c']),predicate='within');b['cx']=min(hit,key=lambda i:res[i].area) if len(hit) else -1
    if cl=='greenhouse' or st=='agricultural':t=5
    elif cl in('industrial','warehouse','factory','hangar'):t=4
    elif cl=='apartments' or b['num'] or(b['cx']>=0 and b['a']>330 and b['w']>9 and res[b['cx']].area>9000):t=1
    elif cl in('commercial','office','retail','hotel') or st in('commercial','civic','medical','education','religious','service','transportation','entertainment'):t=2 if cl not in('school',) else 3
    elif b['a']>700:t=2
    else:t=0
    if cl in('school','kindergarten'):t=3
    if n in OV:b['h'],t=OV[n]
    b['t']=t
kn=[b for b in B if b['t']==1 and b['h']>20];kt=cKDTree([b['c'] for b in kn])
byc=collections.defaultdict(list)
for b in kn:byc[b['cx']].append(b['h'])
kc=[b for b in B if b['t']==2 and b['h']>5];ct=cKDTree([b['c'] for b in kc])
rng=np.random.default_rng(7);jit={}
for b in B:
    if b['h']:continue
    a=b['a'];t=b['t'];r=rng.random()
    if t==1:
        if a<260 or b['w']<8:b['h']=4+3*int(r*2);continue      # guard posts, annexes
        if b['cx']>=0 and byc.get(b['cx']):v=np.median(byc[b['cx']])
        else:
            d,i=kt.query(b['c'],k=5);v=np.median([kn[k]['h'] for k in i]) if d[0]<900 else 43
            v*=jit.setdefault(b['cx'] if b['cx']>=0 else id(b),.85+.3*rng.random())
        if b['cx']<0 and not b['num'] and b['x']['class']!='apartments':v=min(v,30)
        b['h']=max(11,round(v/2.9+rng.integers(-1,2))*2.9)
    elif t==2:
        d,i=ct.query(b['c'],k=6);v=np.median([kc[k]['h'] for k in i]) if d[0]<250 else 13
        b['h']=max(4,min(v*(.7+.5*r),13+a/45)) if a>250 else 4+3.3*int(r*3)
    elif t==3:b['h']=15 if a>400 else 7
    elif t==4:b['h']=7+5*r
    elif t==5:b['h']=3.5
    else:b['h']=3.5+3*(int(r*2) if a<110 else 1+int(r*2.4) if a<230 else 2+int(r*2.6))
CH=1024;NX,NZ=W//CH,H//CH;cells=[[] for _ in range(NX*NZ)]
satu=(sat*255).astype(int);nb=0
for b in B:
    cx,cz=b['c'];i=int((cx+W/2)//CH);j=int((cz+H/2)//CH);b['ij']=j*NX+i
    pts=np.array(shapely.geometry.polygon.orient(b['p'],1).exterior.coords)[:-1]
    if len(pts)>120:pts=np.array(b['p'].simplify(1.5).exterior.coords)[:-1]
    gy=hz(pts[:,0],pts[:,1]);base=gy.min();top=gy.max()
    b['y0']=base;b['y1']=max(base+b['h'],top+2.5)
    col=satu[min(H//8-1,int((cz+H/2)/8)),min(W//8-1,int((cx+W/2)/8))]
    q=np.round((pts-[(i+.5)*CH-W/2,(j+.5)*CH-H/2])*20).astype(int)
    rec=struct.pack('<BBHhhBBBB',b['t'],len(q),b['num'],int(round(b['y0']*20)),int(round(min(b['y1'],1600)*20)),*map(int,col),0)+q.astype('<i2').tobytes()
    cells[b['ij']].append((-(b['y1']-b['y0']),rec))
body=b'';idx=[]
for c in cells:
    c.sort(key=lambda t:t[0]);idx+=[len(body),len(c)];body+=b''.join(r for _,r in c)
open(OUT+'buildings.bin','wb').write(struct.pack(f'<{len(idx)}I',*idx)+body)
print('buildings',len(B),len(body),collections.Counter(b['t'] for b in B),np.percentile([b['h'] for b in B if b['t']==1],[5,50,95]))
# ---------- roads
RC={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4,'unclassified':5,'residential':5,'living_street':6,'service':6,'footway':7,'path':8,'steps':7,'cycleway':9,'pedestrian':7,'track':8,'bridleway':8}
WD=[15,12,14,12,9,6.5,4.5,2.2,1.6,3,5]
roads=[];rshape=[];minor=[]
def enc(co):return np.round(np.asarray(co)[:,:2]*5).astype(int).ravel().tolist()
for x in sg:
    if x['subtype']=='rail':
        if x['class']!='standard_gauge':continue
        cl=10
    else:
        if x['class'] not in RC:continue
        cl=RC[x['class']]
    g=x['g'];g=g if g.geom_type=='LineString' else None
    if g is None or g.length<3:continue
    fl=[(f['values'],f['between'] or [0,1]) for f in(x['road_flags'] or [])]
    cuts=sorted({0,1,*[c for v,bt in fl for c in bt if 'is_tunnel' in v or 'is_bridge' in v]})
    for a,b_ in zip(cuts,cuts[1:]):
        m=(a+b_)/2;fs={v for vs,bt in fl if bt[0]<=m<=bt[1] for v in vs}
        if 'is_tunnel' in fs:continue
        s=substring(g,a,b_,normalized=True).intersection(box)
        for s in shapely.get_parts(s):
            if s.geom_type!='LineString' or s.length<3:continue
            s=s.simplify(.3);br=int('is_bridge' in fs and cl<8)
            roads.append([cl,br,enc(s.coords)])
            if cl<7:rshape.append(s.buffer(WD[cl]/2+1,cap_style='flat'))
            elif cl!=8:minor.append(s.buffer(1.5))
PT={'pitch':1,'playground':2,'fairway':3,'green':4,'bunker':5,'tee':4,'rough':6,'grass':6,'garden':6,'village_green':6,'plaza':8,'pedestrian':8,'farmland':9,'cemetery':10,'golf_course':6}
pol=[]
for x in lu:
    if x['class'] in PT:
        for p in polys(x['g']):
            if p.area>40 and box.intersects(p):pol.append([PT[x['class']],enc(p.simplify(.5).exterior.coords)])
for x in wt:
    for p in polys(x['g']):
        if box.intersects(p):
            pol.append([7,enc(p.simplify(.6).exterior.coords)]+[enc(q.coords) for q in p.interiors if shapely.Polygon(q).area>60])
    if x['g'].geom_type=='LineString' and x['class'] in('stream','river') and not any(w.intersects(x['g'].centroid) for w in wpoly):
        s=x['g'].simplify(.5).intersection(box)
        for s in shapely.get_parts(s):
            if s.geom_type=='LineString' and s.length>3:roads.append([11,0,enc(s.coords)])
pol.sort(key=lambda p:[6,9,10,3,4,5,8,1,2,7].index(p[0]))
json.dump(dict(roads=roads,polys=pol),open(OUT+'map.json','w'),separators=(',',':'))
print('roads',len(roads),sum(r[1] for r in roads),'polys',len(pol))
# ---------- tree + water mask, 8 m cells (0 none,1 town tree,2 forest, 3 water)
nv=np.load('raw/ndvi.npy')
occ=ras([b['p'].buffer(2.5) for b in B]+rshape+minor,4);occ=occ.reshape(H//8,2,W//8,2).max((1,3))
wm=ras([p for x in wt for p in polys(x['g'])],8)
open_=ras([p for x in lu if x['class'] in('pitch','fairway','green','bunker','tee','farmland','grass','cemetery','plaza','playground') for p in polys(x['g'])],8)
wood=ras([p for x in ld if x['subtype']=='forest' for p in polys(x['g'])],8)
tm=np.zeros(nv.shape,'uint8');rr=rng.random(nv.shape)
tm[(nv>.8)]=2;tm[(nv>.7)&(wood>0)]=2
u=(nv>.36)&(tm==0)&(rr<np.clip((nv-.3)*1.3,0,.75));tm[u]=1
tm[(open_>0)&(rr>.04)]=0;tm[occ>0]=0;tm[wm>0]=3
# isolated urban high-NDVI -> town trees
f=nd.uniform_filter((tm==2).astype(float),9);tm[(tm==2)&(f<.35)]=1
Image.fromarray(tm*80).save(OUT+'trees.png',optimize=True);print('trees',[(tm==k).sum() for k in range(4)])
np.save('raw/h.npy',h)
import pickle;pickle.dump([(b['p'],b['y0'],b['y1'],b['x']['n'],b['t']) for b in B],open('raw/B.pkl','wb'))
pts=[(x['names']['primary'],*[round(v) for v in shapely.get_coordinates(loc(x['geometry']))[0]]) for x in pq.read_table('raw/divpt.parquet').to_pylist() if x['names'] and x['names']['primary'].endswith('동') and x['subtype'] in('microhood','macrohood')]
json.dump(pts,open('raw/dong.json','w'),ensure_ascii=False)
