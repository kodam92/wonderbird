import rasterio,numpy as np
from rasterio.warp import reproject,Resampling
from rasterio.transform import from_origin
from rasterio.windows import from_bounds
from PIL import Image
from pyproj import CRS,Transformer
L=CRS.from_proj4('+proj=tmerc +lat_0=37.345 +lon_0=127.0965 +k=1 +x_0=0 +y_0=0 +ellps=WGS84')
W,H=14336,18432
B='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/52/S/CG/2026/5/S2B_52SCG_20260531_0_L2A/'
def grab(n,res,cnt):
    out=np.zeros((cnt,int(H/res),int(W/res)),'float32')
    with rasterio.open(B+n+'.tif') as s:
        t=Transformer.from_crs(L,s.crs,always_xy=True);p=[t.transform(x,y) for x in(-W/2-200,W/2+200) for y in(-H/2-200,H/2+200)]
        w=from_bounds(min(a[0] for a in p),min(a[1] for a in p),max(a[0] for a in p),max(a[1] for a in p),s.transform).round_offsets().round_lengths()
        d=s.read(window=w).astype('float32');print(n,s.shape,d.shape,d.max())
        reproject(d,out,src_transform=s.window_transform(w),src_crs=s.crs,dst_transform=from_origin(-W/2,H/2,res,res),dst_crs=L,resampling=Resampling.cubic)
    return out
if __name__=="__main__":
  rgb=grab('TCI',8,3);np.save('raw/tci.npy',np.clip(rgb,0,255).astype('uint8'))
  r=grab('B04',8,1)[0];n=grab('B08',8,1)[0]
  nd=(n-r)/(n+r+1);np.save('raw/ndvi.npy',nd.astype('float32'));print(np.percentile(nd,[5,25,50,75,95]))
  Image.fromarray(np.clip(rgb,0,255).astype('uint8').transpose(1,2,0)).save('sat.png')
