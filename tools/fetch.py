import sys,re,io,requests,pyarrow.parquet as pq,pyarrow as pa,pyarrow.compute as pc,threading
from concurrent.futures import ThreadPoolExecutor
H='https://overturemaps-us-west-2.s3.amazonaws.com/'
B=(127.015,37.262,127.178,37.428)
tl=threading.local()
def S():
    if not hasattr(tl,'s'): tl.s=requests.Session()
    return tl.s
def get(url,h):
    for i in range(5):
        try:
            r=S().get(url,headers=h,timeout=90); r.raise_for_status(); return r.content
        except Exception as e: err=e
    raise err
class F(io.RawIOBase):
    def __init__(s,k,n):
        s.u=H+k;s.n=n;s.p=0;s.t0=max(0,n-600000);s.t=get(s.u,{'Range':f'bytes={s.t0}-{n-1}'})
    def readable(s):return True
    def seekable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):
        s.p=o if w==0 else s.p+o if w==1 else s.n+o;return s.p
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        a=s.p;b=min(s.n,a+n);s.p=b
        if a>=b:return b''
        if a>=s.t0:return s.t[a-s.t0:b-s.t0]
        return get(s.u,{'Range':f'bytes={a}-{b-1}'})
def files(p):
    out=[];tok=''
    while 1:
        x=S().get(H,params={'list-type':'2','prefix':p,**({'continuation-token':tok} if tok else {})}).text
        out+=[(k,int(z)) for k,z in re.findall(r'<Key>([^<]*)</Key>.*?<Size>(\d+)',x)]
        m=re.search('<NextContinuationToken>([^<]*)',x)
        if not m:return out
        tok=m[1]
def one(a):
    f=pq.ParquetFile(F(*a));md=f.metadata;ix={md.schema.column(i).path:i for i in range(md.num_columns)}
    rg=[]
    for g in range(md.num_row_groups):
        st=lambda c:md.row_group(g).column(ix['bbox.'+c]).statistics
        if st('xmin').min<=B[2] and st('xmax').max>=B[0] and st('ymin').min<=B[3] and st('ymax').max>=B[1]: rg.append(g)
    if not rg:return None
    t=f.read_row_groups(rg,columns=[c for c in COL if c in f.schema_arrow.names])
    b=t['bbox'].combine_chunks()
    m=pc.and_(pc.and_(pc.less(b.field('xmin'),B[2]),pc.greater(b.field('xmax'),B[0])),pc.and_(pc.less(b.field('ymin'),B[3]),pc.greater(b.field('ymax'),B[1])))
    return t.filter(m)
name,path=sys.argv[1:3];COL=['id','geometry','bbox']+sys.argv[3].split(',')
fs=files('release/2026-12-16.0/'+path)
with ThreadPoolExecutor(24) as ex: ts=[t for t in ex.map(one,fs) if t is not None and len(t)]
t=pa.concat_tables(ts,promote_options='permissive');pq.write_table(t,f'raw/{name}.parquet');print(name,len(fs),t.num_rows)
