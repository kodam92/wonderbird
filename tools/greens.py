# 아파트 단지와 공원의 녹지 바탕을 map.json에 추가
src=open('prep.py').read()
exec(src[:src.index('# ---------- terrain')].replace("bl,wt,lu,sg,ld=[rd(n) for n in('building','water','landuse','segment','land')]","lu=rd('landuse')").replace("x['names'] or {}","x.get('names') or {}"))
def enc(co):return np.round(np.asarray(co)[:,:2]*5).astype(int).ravel().tolist()
m=json.load(open(OUT+'map.json'));m['polys']=[p for p in m['polys'] if p[0]<11];add=[]
for x in lu:
    k={'residential':11,'park':12,'school':11,'university':11}.get(x['class'])
    if k:
        for p in polys(x['g']):
            if p.area>800 and box.intersects(p):add.append([k,enc(p.simplify(1).exterior.coords)])
m['polys']=add+m['polys'];json.dump(m,open(OUT+'map.json','w'),separators=(',',':'));print(len(add))
