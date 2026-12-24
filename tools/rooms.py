import pickle,struct,json,re,numpy as np,shapely,collections as C
from rooms_read import B,W,H,NX,NZ,CH
R=pickle.load(open('ent.pkl','rb'))
src=open('prep.py').read();exec(src[:src.index('# ---------- terrain')].replace("x['names'] or {}","x.get('names') or {}").replace("bl,wt,lu,sg,ld=[rd(n) for n in('building','water','landuse','segment','land')]","bl=rd('building')"))
T=shapely.STRtree([x['g'] for x in bl]);num={}
TH=['필로티 주차장','아파트 로비','상가','사무실 로비','학교','공장 창고','','예배당','도서관','병원 로비','역사','체육관']
import os
skip=set(tuple(v) for v in json.load(open('rooms_skip.json'))) if os.path.exists('rooms_skip.json') else set()   # 게임 안에서 곧장 지나가 본 결과 막힌 곳
out={};names={};cnt=C.Counter()
for r in R:
    b=B[r['i']];k,q=b[0],b[1];A=shapely.Polygon(b[7]);j=T.query(A.representative_point(),predicate='within');x=bl[min(j,key=lambda j:bl[j]['g'].area)] if len(j) else {'class':None,'n':''}
    c,n,ty=x['class'],x['n'] or '',r['ty'];ar=A.area;h=b[4]-b[3];wd=r['t1']-r['t0'];rm=r['d']*wd
    if ty==0 and r['H']<4.1:continue
    if abs(r['c'][0]+1360)<250 and abs(r['c'][1]-3560)<230 and shapely.Point(-1318,3560).distance(A)<60:continue
    if re.search('교회|성당|예배|사찰|법당',n) or c in('church','cathedral','religious','temple'):th=7
    elif '도서관' in n or c=='library':th=8
    elif re.search('병원|의료원|의원|메디',n) or c=='hospital':th=9
    elif c=='train_station' or re.search('역$|역사$',n):th=10
    elif ty==3 or c in('school','university','kindergarten'):th=11 if rm>250 and r['H']>7 and re.search('체육|강당|관$',n) or rm>420 and r['H']>7.5 and h<14 else 4
    elif re.search('체육관|스포츠|수영',n):th=11 if r['H']>6 else 2
    elif ty==4:th=5
    elif ty==1:th=1
    elif ty==2:th=3 if (c=='office' or h>34 or re.search('타워|빌딩|오피스|센터|연구|그린팩토리|본사',n)) and r['H']>5.5 else 2
    else:th=2 if ar>330 and c not in('apartments','residential','house','detached','terrace','dormitory') else 0
    if (k,q) in skip or abs(r['c'][0])>W/2-420 or abs(r['c'][1])>H/2-420:continue   # 지도 끝은 바람이 되밀어 뺀다
    r['th']=th;cnt[TH[th]]+=1
    if n and len(n)<24:names[f'{k},{q}']=n
    out.setdefault(k,[]).append((q,r))
hd=b'';bd=b''
for k in range(NX*NZ):
    L=sorted(out.get(k,[]),key=lambda v:v[0]);hd+=struct.pack('<II',len(bd),len(L));cx,cz=(k%NX+.5)*CH-W/2,(k//NX+.5)*CH-H/2
    for q,r in L:
        an=np.arctan2(r['s'][1],r['s'][0]);side=1 if r['s'][0]*r['u'][1]-r['s'][1]*r['u'][0]>0 else 0   # t축 방향
        I=lambda v:int(round(v*20))
        bd+=struct.pack('<HBBhhhhhhhhh',q,r['th'],side,I(r['c'][0]-cx),I(r['c'][1]-cz),int(round(an*10000)),I(r['d']),I(r['w']),I(r['t0']),I(r['t1']),I(r['fl']),I(min(r['H'],40)))
open('/home/user/wonderbird/data/rooms.bin','wb').write(hd+bd);json.dump(names,open('/home/user/wonderbird/data/rooms.json','w'),ensure_ascii=False,separators=(',',':'))
print(sum(cnt.values()),cnt,len(names),len(hd+bd));print(list(names.items())[:40])
