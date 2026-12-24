import struct,numpy as np,shapely,collections as C
D='/home/user/wonderbird/data/';b=open(D+'buildings.bin','rb').read();NX,NZ,CH,W,H=14,18,1024,14336,18432
B=[]
for k in range(NX*NZ):
    off,n=struct.unpack_from('<II',b,k*8);o=NX*NZ*8+off;i,j=k%NX,k//NX;cx,cz=(i+.5)*CH-W/2,(j+.5)*CH-H/2
    for q in range(n):
        t,nv,num,y0,y1,r,g,bb,air=struct.unpack_from('<BBHhhBBBB',b,o);p=np.frombuffer(b,'<i2',nv*2,o+12).reshape(-1,2)/20;o+=12+nv*4
        B.append((k,q,t,y0/20,y1/20,air,p,p+[cx,cz]))
print(len(B),C.Counter(x[2] for x in B))
if __name__=='__main__':
    for t in range(6):
        a=[shapely.Polygon(x[7]).area for x in B if x[2]==t and not x[5]];h=[x[4]-x[3] for x in B if x[2]==t]
        if a:print(t,len(a),np.percentile(a,[10,25,50,75,90,99]).round(),np.percentile(h,[10,50,90]).round(1))
