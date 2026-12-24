import re
src=open('prep.py').read()
pre=src.split('# ---------- terrain')[0].replace("bl,wt,lu,sg,ld=[rd(n) for n in('building','water','landuse','segment','land')]","wt=rd('water')")
exec(pre)
m=ras([p for x in wt for p in polys(x['g'])],2,'uint8').astype(float)
m=m.reshape(H//4,2,W//4,2).mean((1,3));m=nd.gaussian_filter(m,.6)
Image.fromarray((m*255).astype('uint8')).save(OUT+'water.png',optimize=True)
