// 실제 지도 데이터로 만든 수지·분당·광교. 단위는 미터, x=동쪽, z=남쪽, y=해발고도.
import * as T from '../vendor/three.module.min.js';
import { Props } from './props.js';
import { Interior, PODIUM, ROOF } from './interior.js';
import { Rooms } from './rooms.js';
export const W = 14336, H = 18432, CH = 1024, NX = 14, NZ = 18;
const G = 32, GX = W / G + 1, GZ = H / G + 1, TC = 8, TX = W / TC, TZ = H / TC;
const DATA = new URL('../data/', import.meta.url).href;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hash = (a, b) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const mirror = (v, n) => { v = Math.abs(v); const p = 2 * n; v %= p; return v > n ? p - v : v; };

async function pixels(url) {
  const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
  return { d: g.getImageData(0, 0, c.width, c.height).data, canvas: c };
}

export class World {
  constructor(scene, renderer, quality) {
    this.scene = scene; this.renderer = renderer; this.setQuality(quality);
    this.uni = { uNight: { value: 0 }, uTime: { value: 0 }, uSky: { value: new T.Color(0x9cc4e4) }, uSun: { value: new T.Vector3(0, 1, 0) } };
    this.holeTex = { value: null }; this.chunks = new Map(); this.groves = new Map(); this.pending = 0; this.workerReady = false;
  }
  setQuality(q) { this.q = { low: { prop: .6, far: 4200, tex: [512, 256], tree: 200, treeFar: 700, hi: 700 }, mid: { prop: 1, far: 5600, tex: [2048, 512], tree: 300, treeFar: 1100, hi: 330 }, high: { prop: 1.35, far: 7200, tex: [2048, 1024], tree: 400, treeFar: 1500, hi: 1000 } }[q]; }

  async load(progress) {
    let done = 0; const tick = p => p.then(v => { progress(++done / 7); return v; });
    const buf = u => fetch(DATA + u).then(r => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); });
    const st = await buf('streettrees.bin');
    const [ter, bld, map, sat, tm, wm, places] = await Promise.all([tick(buf('terrain.bin')), tick(buf('buildings.bin')),
      tick(fetch(DATA + 'map.json').then(r => r.json())), tick(pixels(DATA + 'ground.jpg')), tick(pixels(DATA + 'trees.png')), tick(pixels(DATA + 'water.png')), tick(fetch(DATA + 'places.json').then(r => r.json()))]);
    this.h = Float32Array.from(new Int16Array(ter), v => v / 20); this.bld = new DataView(bld); this.places = places; this.sat = sat.d; this.satCanvas = sat.canvas;
    this.mask = new Uint8Array(TX * TZ); const water = new Uint8Array(wm.d.length / 4);
    for (let i = 0; i < this.mask.length; i++) { this.mask[i] = Math.round(tm.d[i * 4] / 80); }
    for (let i = 0; i < water.length; i++) water[i] = wm.d[i * 4];
    this.waterTex = new T.DataTexture(water, W / 4, H / 4, T.RedFormat); this.waterTex.magFilter = this.waterTex.minFilter = T.LinearFilter; this.waterTex.needsUpdate = true;
    this.satTex = new T.CanvasTexture(sat.canvas); this.satTex.flipY = false; this.satTex.colorSpace = T.SRGBColorSpace; this.satTex.wrapS = this.satTex.wrapT = T.MirroredRepeatWrapping; this.satTex.anisotropy = 8;
    this.makeMaterials(); this.makeOuter(); this.makeBridges(map.roads); this.makeCars(map.roads); this.makeTreeKit();
    this.street = new Map(); const sa = new Int16Array(st); for (let i = 0; i < sa.length; i += 2) this.street.set(this.cellIndex(sa[i] / 2, sa[i + 1] / 2), [sa[i] / 2, sa[i + 1] / 2]);
    this.rooms = new Rooms(this, this.scene, await buf('rooms.bin'), await fetch(DATA + 'rooms.json').then(r => r.json()));
    const R = this.rooms, I0 = () => this.interior; // 실내 전체를 한 창구로 묶는다
    this.inside = { zoneAt: (x, y, z) => I0().zoneAt(x, y, z) || R.zoneAt(x, y, z), solidAt: (x, y, z) => I0().solidAt(x, y, z) || R.solidAt(x, y, z), air(x, y, z) { return !!this.zoneAt(x, y, z) && !this.solidAt(x, y, z); } };
    this.map0 = map.roads; this.interior = new Interior(this, this.scene); this.holeTex.value = this.interior.hole;
    this.props = new Props(this, this.scene); await this.props.load();
    this.worker = new Worker(new URL('./ground-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = e => this.onGround(e.data); this.worker.postMessage({ init: DATA });
  }

  // ---- 땅 높이
  gh(i, j) { return this.h[mirror(j, GZ - 1) * GX + mirror(i, GX - 1)]; }
  ground(x, z) {
    const u = (x + W / 2) / G, v = (z + H / 2) / G, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const h00 = this.gh(i, j), h11 = this.gh(i + 1, j + 1);
    if (a + b <= 1) return h00 + a * (this.gh(i + 1, j) - h00) + b * (this.gh(i, j + 1) - h00);
    return h11 + (1 - a) * (this.gh(i, j + 1) - h11) + (1 - b) * (this.gh(i + 1, j) - h11);
  }
  cell(x, z) { const i = Math.floor((x + W / 2) / TC), j = Math.floor((z + H / 2) / TC); return i < 0 || j < 0 || i >= TX || j >= TZ ? 0 : this.mask[j * TX + i]; }
  cellIndex(x, z) { return Math.floor((z + H / 2) / TC) * TX + Math.floor((x + W / 2) / TC); }
  isWater(x, z) { return this.cell(x, z) === 3; }

  // ---- 재질
  makeMaterials() {
    const U = this.uni, water = this.waterTex;
    this.terrainMat = (map, near) => {
      const m = new T.MeshLambertMaterial({ map });
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, U, { uWater: { value: water }, uHole: this.holeTex });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; uniform sampler2D uWater,uHole; uniform float uTime,uNight; uniform vec3 uSky,uSun;
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}`)
          .replace('#include <map_fragment>', `#include <map_fragment>
vec2 hq=(vW.xz-vec2(-1520.,3400.))/320.; if(hq.x>0.&&hq.y>0.&&hq.x<1.&&hq.y<1.&&texture2D(uHole,hq).r>.5)discard;
float dist=distance(cameraPosition,vW); float nearF=1.-smoothstep(120.,700.,dist);
diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),diffuseColor.rgb,1.12)*.74;
diffuseColor.rgb*=1.+nearF*((vn(vW.xz*.45)-.5)*.22+(vn(vW.xz*2.3)-.5)*.2);
float nr2=1.-smoothstep(25.,110.,dist),grn=smoothstep(.0,.06,diffuseColor.g-max(diffuseColor.r,diffuseColor.b)); diffuseColor.rgb*=1.+nr2*((vn(vW.xz*9.)-.5)*mix(.1,.5,grn)+(vn(vW.xz*vec2(31.,27.))-.5)*mix(.1,.45,grn));`)
          .replace('#include <opaque_fragment>', `float wm=smoothstep(.35,.65,texture2D(uWater,vec2(vW.x/${W}.+.5,vW.z/${H}.+.5)).r)*step(abs(vW.x),${W / 2}.)*step(abs(vW.z),${H / 2}.);
if(wm>0.){vec3 V=normalize(cameraPosition-vW);float fl=1./(1.+dist*.004);
vec2 p=vW.xz*.35;vec2 r=vec2(vn(p+uTime*.9)-vn(p.yx*1.3-uTime*.7),vn(p*1.2-uTime*.8)-vn(p.yx+uTime*.6))*.16*fl;
vec3 N=normalize(vec3(r.x,1.,r.y));float fr=.06+.94*pow(1.-max(dot(N,V),0.),4.);
vec3 wc=mix(vec3(.035,.10,.10)*(1.-uNight*.8),uSky,clamp(fr,0.,.85));
wc+=vec3(1.,.9,.7)*pow(max(dot(reflect(-V,N),normalize(uSun)),0.),220.)*1.5*(1.-uNight);
outgoingLight=mix(outgoingLight,wc,wm);}
#include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => 'terrain'; return m;
    };
    const dc = document.createElement('canvas'); dc.width = 640; dc.height = 64; const g = dc.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, 640, 64); g.fillStyle = '#fff'; g.font = 'bold 60px Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 10; i++) g.fillText(i, i * 64 + 32, 35);
    const digits = new T.CanvasTexture(dc); digits.anisotropy = 4;
    const m = this.buildMat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, { uDigits: { value: digits } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aUv;attribute vec4 aInf;attribute float aSeed;varying vec2 vU;varying vec4 vI;varying float vS;varying float vRoof;varying vec3 vWp;varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=aUv;vI=aInf;vS=aSeed;vRoof=step(.5,abs(normal.y));vWp=(modelMatrix*vec4(position,1.)).xyz;vWn=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vU;varying vec4 vI;varying float vS;varying float vRoof;uniform float uNight;uniform vec3 uSky;uniform sampler2D uDigits;vec3 glow=vec3(0.);
float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float bx(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
varying vec3 vWp;varying vec3 vWn;
vec3 hue(float h){return clamp(abs(fract(h+vec3(0.,.667,.333))*6.-3.)-1.,0.,1.);}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{ float ty=floor(vI.x+.5),num=vI.y,wid=vI.z,hei=vI.w; vec2 fw=max(fwidth(vU),vec2(1e-4)); vec3 c=diffuseColor.rgb;
float dirt=.94+.06*sin(vU.x*.7+vS*40.);
if(vRoof<.5){
 float fh=ty==1.?2.9:ty==2.?3.8:3.2, bay=ty==1.?3.6:ty==2.?2.2:ty==0.?3.4:3.;
 float nb=max(1.,floor(wid/bay+.3)); float bw=wid/nb; vec2 q=vec2(vU.x/bw,vU.y/fh),id=floor(q),f=fract(q); vec2 aw=vec2(fw.x/bw,fw.y/fh);
 float lod=clamp(1.2-max(aw.x,aw.y)*2.2,0.,1.); float r=hh(id+floor(vS*977.)); float topm=step(vU.y,hei-1.2);
 vec3 Vd=normalize(vWp-cameraPosition),Rf=reflect(Vd,normalize(vWn)); float fz=pow(1.-abs(dot(Vd,normalize(vWn))),3.); // 유리에 비친 하늘과 맞은편 건물
 vec3 refl=mix(vec3(.10,.12,.13),uSky*mix(1.,.72,clamp(Rf.y*1.6,0.,1.)),smoothstep(-.08,.16,Rf.y+(hh(floor(vec2(Rf.x*9.+vS*7.,1.)))-.5)*.16));
 vec3 cur=mix(vec3(.05,.065,.08),mix(vec3(.52,.49,.43),vec3(.3,.33,.36),fract(r*31.)),step(.62,fract(r*17.))*step(fract(r*5.)*.8+.1,f.y)*(ty==2.||ty==7.?.16:.5)); // 커튼
 vec3 glass=(mix(cur,refl,clamp(.24+fz*.75,0.,.95)))*(1.-uNight*.8); vec3 lit=mix(vec3(1.,.78,.45),vec3(.95,.95,1.),step(.6,fract(r*7.)))*(.5+.5*fract(r*13.));
 float win=0.,avg=.4,on=step(.52,r);
 if(ty==1.){
  if(wid<17.&&hei>18.){ // 측벽: 도색 띠와 동 번호
   float st=bx(vU.x/wid,.0,.2,fw.x/wid); c=mix(c,mix(c,hue(vS*3.7)*.55+.2,.55),st*step(vU.y,hei*.96));
   c=mix(c,hue(vS*3.7)*.4+.25,bx(vU.y,hei-1.,hei+2.,fw.y)*.6);
   c*=1.-.05*step(.9,fract(vU.y/2.9))*lod; if(num>0.&&wid>6.){ float n=num>=1000.?4.:3.; float dh=min(4.6,wid/n*1.15),dw=dh*.62; vec2 d=vec2((vU.x-wid*.5)/dw+n*.5,(vU.y-(hei-3.-dh))/dh);
    if(d.x>0.&&d.x<n&&d.y>0.&&d.y<1.){ float k=n-1.-floor(d.x); float dg=mod(floor(num/pow(10.,k)+.001),10.); float a=textureGrad(uDigits,vec2((dg+.19+fract(d.x)*.62)/10.,d.y),dFdx(d)*.06,dFdy(d)*.06).r; c=mix(c,vec3(.16,.2,.28),a); } }
   win=bx(f.x,.35,.65,aw.x)*bx(f.y,.35,.75,aw.y)*step(.5,fract(id.x*.5))*step(9.,wid); avg=.04;
  } else { win=bx(f.x,.07,.93,aw.x)*bx(f.y,.30,.92,aw.y); avg=.53; float mull=bx(f.x,.48,.52,aw.x)*lod; win*=1.-mull*.7; c*=mix(1.,.86+.14*step(.27,f.y),lod); // 발코니 난간과 층 슬래브 그림자
   float rail=bx(f.y,.30,.52,aw.y)*bx(f.x,.07,.93,aw.x)*step(.5,fract(vS*13.)); win*=1.-rail*.45*lod; c*=1.-.28*bx(f.y,.2,.27,aw.y)*lod;
   float ac=step(.72,hh(id*1.7+vS))*bx(f.x,.62,.9,aw.x)*bx(f.y,.02,.2,aw.y)*lod; c=mix(c,vec3(.62,.63,.63),ac*.8); }
 } else if(ty==2.){
  if(hei>34.){ win=bx(f.x,.04,.96,aw.x)*bx(f.y,.16,.97,aw.y); avg=.78; glass=mix(glass,glass*(.6+hue(vS)*.6),.35); on=step(.4,r); }
  else { win=bx(f.x,.1,.9,aw.x)*bx(f.y,.34,.9,aw.y); avg=.45; }
 } else if(ty==3.){ win=bx(f.x,.08,.92,aw.x)*bx(f.y,.3,.82,aw.y); avg=.42; on=step(.93,r); }
 else if(ty==4.){ win=bx(f.x,.2,.8,aw.x)*bx(f.y,.5,.75,aw.y)*step(.6,r); avg=.06; c*=mix(1.,.93+.07*step(.5,fract(vU.x*1.6)),lod); on=step(.85,r); }
 else if(ty==5.){ c=vec3(.78,.83,.82)*(.9+.1*step(.12,fract(vU.x/2.5))); avg=0.; }
 else if(ty==6.){ // 갤러리아: 돌 모자이크 외벽을 감아 도는 유리 띠
  vec2 g=vec2(vU.x/2.4+vU.y/4.8,vU.y/2.2),gi=floor(g),gf=fract(g); float tr=step(gf.x+gf.y,1.),h1=hh(gi+tr*37.); c=mix(vec3(.30,.24,.18),vec3(.62,.54,.42),h1)*mix(1.,.8,step(.93,max(gf.x,gf.y))); float band=abs(vU.y-(hei*.5+sin(vWp.x*.045+vWp.z*.05)*hei*.34)); win=1.-smoothstep(4.2,4.6,band); avg=win; on=1.; glass=mix(glass,vec3(.35,.45,.5)*(1.-uNight),.3); }
 else if(ty==7.){ win=bx(f.y,.1,.95,aw.y); avg=.8; glass=mix(glass,vec3(.10,.30,.17),.45*step(.45,fract(vU.x/.9))+.2); on=step(.4,r); }
 else if(ty==8.){ avg=0.; float gr=step(.4,fract(vU.y*6.)); c*=mix(1.,.8+.2*gr,step(hei,1.7)*step(1.4,wid)*lod); }
 else { win=bx(f.x,.25,.75,aw.x)*bx(f.y,.32,.78,aw.y)*step(.18,r); avg=.2; float br=step(.55,vS); vec2 bk=vec2(vU.x*4.+step(.5,fract(vU.y*7.))*.5,vU.y*14.); // 벽돌 줄눈
  c*=1.-br*.22*(1.-min(1.,bx(fract(bk.x),.06,.94,fw.x*4.)*bx(fract(bk.y),.1,.9,fw.y*14.)))*clamp(1.-fw.y*18.,0.,1.); c*=1.-.35*(bx(f.x,.2,.8,aw.x)*bx(f.y,.25,.32,aw.y))*lod*step(.18,r); }
 float rec=bx(f.y,.70,.93,aw.y)*lod*step(ty,3.); glass*=1.-rec*.45; // 창 위쪽 그늘
 float frm=1.-bx(f.x,.12,.88,aw.x)*bx(f.y,.36,.86,aw.y); if(ty==1.)glass=mix(glass,vec3(.55),frm*.25*lod*step(17.,wid));
 float streak=hh(vec2(floor(vU.x*1.4),vS*91.)); c*=1.-.13*streak*smoothstep(hei*.35,hei,vU.y)*step(8.,hei);
 win=ty==6.?win:mix(avg,win,lod)*topm; c=mix(c*dirt,glass,win*(ty==5.?0.:1.)); glow+=lit*win*mix(.26,on,lod)*uNight*.85;
 if(ty==2.||ty==1.) { float gf=bx(vU.y,.4,3.2,fw.y)*step(ty,2.)*step(1.5,ty); c=mix(c,glass*1.1,gf*.7); glow+=vec3(1.,.85,.6)*gf*uNight*.6; }
 if(!gl_FrontFacing){ win=0.; glow=vec3(0.); c=diffuseColor.rgb*.8; }
 c*=.8+.2*smoothstep(0.,9.,vU.y);
} else { vec2 e=vU; float k1=hh(floor(e*.25)+vS*9.),k2=hh(floor(e*1.7)+3.),far=clamp(1.-fw.x*1.2,0.,1.); vec2 pj=fract(e/3.2); c*=.86+.12*k1+(.1*k2-.05)*far; c*=1.-.16*(1.-bx(pj.x,.02,.98,fw.x/3.2)*bx(pj.y,.02,.98,fw.y/3.2))*far; }
diffuseColor.rgb=c; }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;');
    };
  }

  // ---- 지도 바깥쪽: 거울처럼 이어 붙여 끝이 안 보이게
  makeOuter() {
    const S = 256, R = 7168, nx = (W + 2 * R) / S, nz = (H + 2 * R) / S, pos = [], uv = [], nor = [], ix = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = -W / 2 - R + i * S, z = -H / 2 - R + j * S; pos.push(x, this.ground(x, z) - .5, z); uv.push(x / W + .5, z / H + .5);
      const dx = this.ground(x + 128, z) - this.ground(x - 128, z), dz = this.ground(x, z + 128) - this.ground(x, z - 128), l = Math.hypot(dx, 256, dz); nor.push(-dx / l, 256 / l, -dz / l);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = -W / 2 - R + i * S, z = -H / 2 - R + j * S; if (x >= -W / 2 && x < W / 2 && z >= -H / 2 && z < H / 2) continue;
      const a = j * (nx + 1) + i; ix.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(ix);
    this.baseMat = this.terrainMat(this.satTex); this.scene.add(new T.Mesh(g, this.baseMat));
  }

  makeTerrain(i, j) {
    const N = CH / G, pos = new Float32Array((N + 1) ** 2 * 3), nor = new Float32Array(pos.length), uv = new Float32Array((N + 1) ** 2 * 2), ix = [];
    for (let b = 0, k = 0; b <= N; b++) for (let a = 0; a <= N; a++, k++) {
      const gi = i * N + a, gj = j * N + b; pos.set([a * G - CH / 2, this.gh(gi, gj), b * G - CH / 2], k * 3); uv.set([a / N, b / N], k * 2);
      const dx = this.gh(gi + 1, gj) - this.gh(gi - 1, gj), dz = this.gh(gi, gj + 1) - this.gh(gi, gj - 1), l = Math.hypot(dx, 2 * G, dz); nor.set([-dx / l, 2 * G / l, -dz / l], k * 3);
      if (a < N && b < N) ix.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(ix);
    const map = this.satTex.clone(); map.repeat.set(1 / NX, 1 / NZ); map.offset.set(i / NX, j / NZ);
    return new T.Mesh(g, this.terrainMat(map));
  }

  // ---- 건물
  makeBuildings(i, j) {
    const D = this.bld, k = j * NX + i; let o = NX * NZ * 8 + D.getUint32(k * 8, true); const n = D.getUint32(k * 8 + 4, true);
    let P = [], N = [], U = [], I = [], S = [], C = [], X = [], air = 0, cutR = null; const list = [], cut = { 9: 0, 20: 0, 45: 0 };
    const col = new T.Color(), roof = new T.Color(), det = [], grid = new Map(), cx = (i + .5) * CH - W / 2, cz = (j + .5) * CH - H / 2;
    const vert = (x, y, z, nx, ny, nz, u, v, t, num, w, h, s, c) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v); I.push(t, num, w, h); S.push(s); C.push(c.r, c.g, c.b); return P.length / 3 - 1; };
    const prism = (pts, y0, y1, t, num, s, dn = 2, lip = 0) => {
      const m = pts.length;
      for (let a = 0; a < m; a++) {
        const p = pts[a], q = pts[(a + 1) % m], dx = q.x - p.x, dz = q.y - p.y, l = Math.hypot(dx, dz); if (l < .05) continue;
        const nx = -dz / l, nz = dx / l, h = y1 - y0;
        if (cutR) { // 드나드는 문이 있는 벽: 문 둘레만 남기고 뚫는다
          const D2 = [0, cutR.d].map(s => cutR.f.w(s, 0, 0)).find(c => { const ex = c[0] - cx - p.x, ez = c[2] - cz - p.y, al = (ex * dx + ez * dz) / l; return Math.abs((ex * dz - ez * dx) / l) < .3 && al > cutR.w / 2 && al < l - cutR.w / 2; });
          if (D2) { const m0 = ((D2[0] - cx - p.x) * dx + (D2[2] - cz - p.y) * dz) / l, a0 = m0 - cutR.w / 2, a1 = m0 + cutR.w / 2, F = cutR.y - .02, G = cutR.y + cutR.dh; for (const [e0, e1, b0, b1] of [[0, a0, y0 - dn, y1], [a1, l, y0 - dn, y1], [a0, a1, y0 - dn, F], [a0, a1, G, y1]]) { if (e1 - e0 < .02 || b1 - b0 < .02) continue; const V = (e, y) => vert(p.x + dx * e / l, y, p.y + dz * e / l, nx, 0, nz, e, y - y0, t, num, l, h, s, col), q0 = V(e0, b0); V(e1, b0); V(e1, b1); V(e0, b1); X.push(q0, q0 + 1, q0 + 2, q0, q0 + 2, q0 + 3); } continue; }
        }
        const v0 = vert(p.x, y0 - dn, p.y, nx, 0, nz, 0, -dn, t, num, l, h, s, col); vert(q.x, y0 - dn, q.y, nx, 0, nz, l, -dn, t, num, l, h, s, col);
        vert(q.x, y1, q.y, nx, 0, nz, l, h, t, num, l, h, s, col); vert(p.x, y1, p.y, nx, 0, nz, 0, h, t, num, l, h, s, col);
        X.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
      }
      const v0 = P.length / 3; for (const p of pts) vert(p.x, y1 - lip, p.y, 0, 1, 0, p.x, p.y, t, 0, 0, 0, s, roof);
      for (const f of T.ShapeUtils.triangulateShape(pts, [])) {
        const [a, b, c] = f, up = (pts[b].x - pts[a].x) * (pts[c].y - pts[a].y) - (pts[b].y - pts[a].y) * (pts[c].x - pts[a].x) < 0; X.push(v0 + a, v0 + (up ? b : c), v0 + (up ? c : b));
        if (air) { const w = P.length / 3; for (const q of f) vert(pts[q].x, y0, pts[q].y, 0, -1, 0, 0, 0, t, 0, 0, 0, s, roof); X.push(w, w + (up ? 2 : 1), w + (up ? 1 : 2)); }
      }
    };
    for (let b = 0; b < n; b++) {
      air = 0; const t = D.getUint8(o), nv = D.getUint8(o + 1), num = D.getUint16(o + 2, true), y0 = D.getInt16(o + 4, true) / 20, y1 = D.getInt16(o + 6, true) / 20, sr = D.getUint8(o + 8), sg = D.getUint8(o + 9), sb = D.getUint8(o + 10); air = D.getUint8(o + 11);
      let pts = []; for (let v = 0; v < nv; v++) pts.push(new T.Vector2(D.getInt16(o + 12 + v * 4, true) / 20, D.getInt16(o + 14 + v * 4, true) / 20)); o += 12 + nv * 4;
      if (T.ShapeUtils.area(pts) > 0) pts.reverse(); // 바깥쪽 벽이 보이는 방향으로 통일
      const s = hash(Math.round(pts[0].x * 20) + k * 7919, Math.round(pts[0].y * 20)), s2 = hash(k + b, b * 31 + 5), h = y1 - y0;
      if (t === 1) col.setHSL(.09 + s * .04, .1 + s2 * .14, .74 + s2 * .12); else if (t === 2) h > 34 ? col.setHSL(.58, .08, .45 + s * .3) : col.setHSL(.07 + s * .05, .1 + s2 * .15, .55 + s * .27);
      else if (t === 0) s > .55 ? col.setHSL(.03 + s2 * .03, .32 + s2 * .15, .34 + s2 * .14) : col.setHSL(.1, .12, .6 + s2 * .24); else if (t === 3) col.setHSL(.09, .3, .72); else if (t === 4) col.setHSL(.58, .06, .7 + s * .12); else col.setRGB(.8, .85, .84);
      const satc = roof.setRGB(sr / 255, sg / 255, sb / 255, T.SRGBColorSpace), lum = (satc.r + satc.g + satc.b) / 3;
      if (t === 0 && s2 < .36) roof.setHSL(.41, .34, .2 + s * .07); else if (t === 4 && sb > sr + 8 || t === 4 && s2 < .3) roof.setHSL(.6, .5, .42); else if (t === 5) roof.setRGB(.8, .85, .84); else { const g = clamp(lum * .62, .1, .3) * (.8 + s * .4); roof.multiplyScalar(.62).lerp(new T.Color(g, g, g * .96), .75); }
      cutR = this.rooms.byChunk.get(k)?.get(b) || null;
      const flat = h > 6 && t !== 5 && !air, cn = pts.map(p => p.clone()), rc = roof.clone();
      if (t === 0 && nv === 4 && h < 12 && s2 > .62 && !air) { // 박공지붕 집
        const L = [0, 1].map(a => pts[a].distanceTo(pts[a + 1])), a = L[0] > L[1] ? 0 : 1, A = pts[a], B2 = pts[a + 1], C2 = pts[(a + 2) % 4], D2 = pts[(a + 3) % 4], e = y1 - 1.6, m1 = A.clone().add(D2).multiplyScalar(.5), m2 = B2.clone().add(C2).multiplyScalar(.5), rs = [[.02, .5, .3], [.6, .35, .3], [.06, .2, .25], [.37, .3, .22]][Math.floor(s * 4)];
        prism(pts, y0, e, t, num, s); roof.setHSL(...rs); const top = y1 + Math.min(L[0], L[1]) * .16, face = q => { const n = new T.Vector3().crossVectors(new T.Vector3().subVectors(q[1], q[0]), new T.Vector3().subVectors(q[2], q[0])).normalize(); if (n.y < 0) n.negate(); if (n.y < .1) n.y = .51; const v = q.map(p => vert(p.x, p.y, p.z, n.x, Math.max(n.y, .52), n.z, p.x, p.z, t, 0, 0, 0, s, n.y < .515 ? col : roof)); X.push(v[0], v[1], v[2]); if (v[3] !== undefined) X.push(v[0], v[2], v[3]); }, V3 = (p, y, o, u) => new T.Vector3(p.x + (p.x - o.x) * u, y, p.y + (p.y - o.y) * u);
        const c0 = m1.clone().add(m2).multiplyScalar(.5), r1 = V3(m1, top, c0, .06), r2 = V3(m2, top, c0, .06); face([V3(A, e - .1, c0, .08), V3(B2, e - .1, c0, .08), r2, r1]); face([V3(D2, e - .1, c0, .08), V3(C2, e - .1, c0, .08), r2, r1]); face([V3(A, e, c0, 0), V3(D2, e, c0, 0), new T.Vector3(m1.x, top, m1.y)]); face([V3(B2, e, c0, 0), V3(C2, e, c0, 0), new T.Vector3(m2.x, top, m2.y)]);
      } else prism(pts, y0, y1, t, num, s, air ? 0 : 2, flat ? 1.05 : 0);
      cutR = null; if (flat) det.push([cn, y1 - 1.05, t, s, s2, h, rc]);
      if ((t === 1 || t === 2) && h > 14) { // 옥탑
        let mx = 0, mz = 0; for (const p of pts) { mx += p.x / nv; mz += p.y / nv; }
        if (inside(pts, mx, mz)) { let e = 0; for (let a = 0; a < nv; a++) { const q = pts[(a + 1) % nv], l = Math.hypot(q.x - pts[a].x, q.y - pts[a].y); if (l > e) { e = l; pts.dx = (q.x - pts[a].x) / l; pts.dz = (q.y - pts[a].y) / l; } }
          const a = Math.min(4.5, e * .2), d = 2.6, ux = pts.dx * a, uz = pts.dz * a, vx = -pts.dz * d, vz = pts.dx * d;
          const box = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([p, q]) => new T.Vector2(mx + ux * p + vx * q, mz + uz * p + vz * q)); if (T.ShapeUtils.area(box) > 0) box.reverse(); prism(box, y1 + 2, y1 + 4.2, 4, 0, .1); }
      }
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { p.x += cx; p.y += cz; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
      const rec = { pts, y0: air ? y0 : -1e9, y1, x0, x1, z0, z1 }; list.push(rec);
      for (let gz = Math.floor((z0 - 14) / 32); gz <= Math.floor((z1 + 14) / 32); gz++) for (let gx = Math.floor((x0 - 14) / 32); gx <= Math.floor((x1 + 14) / 32); gx++) { const key = gx * 4096 + gz; let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(rec); }
      for (const c of [9, 20, 45]) if (h >= c) cut[c] = X.length;
    }
    if (i === 5 && j === 12) { const pp = PODIUM.map(p => new T.Vector2(...p)), all = [{ pts: pp, y0: -1e9, y1: ROOF, x0: -1405, x1: -1219, z0: 3462, z1: 3700 }, ...this.interior.recs]; for (const rec of all) for (let gz = Math.floor((rec.z0 - 14) / 32); gz <= Math.floor((rec.z1 + 14) / 32); gz++) for (let gx = Math.floor((rec.x0 - 14) / 32); gx <= Math.floor((rec.x1 + 14) / 32); gx++) { const key = gx * 4096 + gz; let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(rec); } }
    if (!n) return { grid };
    const pack = () => { const g = new T.BufferGeometry(), A = (a, m, norm) => new T.BufferAttribute(a, m, norm);
      g.setAttribute('position', A(new Float32Array(P), 3)); g.setAttribute('normal', A(Int8Array.from(N, v => Math.round(v * 127)), 3, true)); g.setAttribute('aUv', A(new Float32Array(U), 2)); g.setAttribute('aInf', A(new Float32Array(I), 4));
      g.setAttribute('aSeed', A(new Float32Array(S), 1)); g.setAttribute('color', A(Uint8Array.from(C, v => clamp(v, 0, 1) * 255), 3, true)); g.setIndex(P.length / 3 > 65535 ? new T.BufferAttribute(new Uint32Array(X), 1) : new T.BufferAttribute(new Uint16Array(X), 1));
      const mesh = new T.Mesh(g, this.buildMat); mesh.receiveShadow = true; return mesh; };
    // 옥상 설비: 물탱크, 실외기, 환기구, 옥상 계단실 (가까울 때만 만든다)
    const details = () => { P = []; N = []; U = []; I = []; S = []; C = []; X = []; air = 0;
      for (const [pts, y, t, s, s2, h, rc] of det) { let k = 0; const nv = pts.length, L = pts[0].distanceTo(pts[1]) || 1, ux = (pts[1].x - pts[0].x) / L, uz = (pts[1].y - pts[0].y) / L; let ar = Math.abs(T.ShapeUtils.area(pts)); const want = Math.min(t === 0 ? 3 : 9, 1 + Math.floor(ar / (t === 0 ? 70 : 110)));
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
        for (let q = 0; q < want * 3 && k < want; q++) { const r = v => hash(Math.floor(s * 1e6) + q * 13, v), x = x0 + (x1 - x0) * r(1), z = z0 + (z1 - z0) * r(2); if (!inside(pts, x, z)) continue; const kind = r(3); let a = .6 + r(4) * .9, d = .5 + r(5) * .6, hh = .7 + r(6) * .9, sides = 4;
          if (k === 0 && t !== 4 && t !== 1) { a = 1.7; d = 1.5; hh = 2.6; roof.setRGB(.42, .41, .39); col.setRGB(.6, .57, .52); } else if (t === 0 && kind < .55) { sides = 8; a = d = .85; hh = 1.7; kind < .28 ? col.setRGB(.86, .62, .07) : col.setRGB(.07, .25, .6); roof.copy(col); } else { col.setRGB(.66, .67, .67); roof.setRGB(.34, .35, .36); }
          const box = []; for (let e = 0; e < sides; e++) { const w = (e + .5) / sides * 6.2832, b = sides === 4 ? [Math.sign(Math.cos(w)), Math.sign(Math.sin(w))] : [Math.cos(w), Math.sin(w)]; box.push(new T.Vector2(x + ux * a * b[0] - uz * d * b[1], z + uz * a * b[0] + ux * d * b[1])); } if (!box.every(p => inside(pts, p.x, p.y))) continue; if (T.ShapeUtils.area(box) > 0) box.reverse(); prism(box, y, y + hh, 8, 0, s, 0); k++; } }
      return X.length ? pack() : null; };
    const mesh = pack(), full = X.length; return { mesh, grid, cut, full, details };
  }

  chunk(i, j) {
    const key = j * NX + i; let c = this.chunks.get(key); if (c) return c;
    const cx = (i + .5) * CH - W / 2, cz = (j + .5) * CH - H / 2;
    c = { i, j, cx, cz, group: new T.Group(), px: 0, want: 0 }; c.group.position.set(cx, 0, cz);
    c.terrain = this.makeTerrain(i, j); c.terrain.receiveShadow = true; c.group.add(c.terrain); c.b = this.makeBuildings(i, j); if (c.b.mesh) c.group.add(c.b.mesh);
    c.group.updateMatrixWorld(true); this.scene.add(c.group); this.chunks.set(key, c); return c;
  }
  onGround(m) {
    if (m.ready) { this.workerReady = true; return; }
    this.pending--; const c = this.chunks.get(m.j * NX + m.i); if (!c || c.want !== m.px) { m.bmp.close(); if (c) c.busy = false; return; }
    const t = new T.Texture(m.bmp); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; t.onUpdate = () => { m.bmp.close(); t.onUpdate = null; };
    const mat = c.terrain.material; if (c.px) mat.map.dispose(); mat.map = t; c.px = m.px; c.busy = false;
  }

  // ---- 다리(고가도로)
  makeBridges(roads) {
    const WD = [15, 12, 14, 12, 9, 6.5, 4.5, 2.5], nodes = new Map(), key = (a, b) => a + ',' + b, land = new Set(), br = [];
    for (const r of roads) { const c = r[2], e = [key(c[0], c[1]), key(c[c.length - 2], c[c.length - 1])]; if (r[1]) br.push([r, e]); else if (r[0] < 8) { land.add(e[0]); land.add(e[1]); } }
    for (const [r, e] of br) { let len = 0; const c = r[2]; for (let i = 2; i < c.length; i += 2) len += Math.hypot(c[i] - c[i - 2], c[i + 1] - c[i - 1]) / 5; r.len = len;
      e.forEach((k, q) => { let n = nodes.get(k); if (!n) { const x = (q ? c[c.length - 2] : c[0]) / 5, z = (q ? c[c.length - 1] : c[1]) / 5; nodes.set(k, n = { y: this.ground(x, z) + .35, fix: land.has(k), nb: [] }); } n.nb.push([e[1 - q], Math.max(len, 4)]); }); }
    for (const n of nodes.values()) if (n.nb.length < 2) n.fix = true;
    for (let it = 0; it < 80; it++) for (const n of nodes.values()) if (!n.fix) { let s = 0, w = 0; for (const [k, l] of n.nb) { s += nodes.get(k).y / l; w += 1 / l; } n.y = s / w; }
    const P = [], N = [], C = [], X = []; this.bridgeGrid = new Map(); this.decks = new Map();
    const quad = (a, b, c, d, n, col) => { const v = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { N.push(...n); C.push(...col); } X.push(v, v + 1, v + 2, v, v + 2, v + 3); };
    for (const [r, e] of br) {
      const c = r[2], ya = nodes.get(e[0]).y, yb = nodes.get(e[1]).y, w = WD[r[0]] / 2 + .6, pts = []; let run = 0;
      for (let i = 0; i < c.length; i += 2) {
        const x = c[i] / 5, z = c[i + 1] / 5; if (i) { const px = c[i - 2] / 5, pz = c[i - 1] / 5, l = Math.hypot(x - px, z - pz), m = Math.max(1, Math.ceil(l / 24)); for (let q = 1; q <= m; q++) pts.push([px + (x - px) * q / m, pz + (z - pz) * q / m, run + l * q / m]); run += l; } else pts.push([x, z, 0]);
      }
      const y = pts.map(p => Math.max(ya + (yb - ya) * p[2] / (run || 1), this.ground(p[0], p[1]) + .3)); r.deck = [pts, y];
      const side = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w]; });
      for (let i = 0; i + 1 < pts.length; i++) {
        const p = pts[i], q = pts[i + 1], s = side[i], t = side[i + 1], u = (h, k) => k ? [q[0] + t[0] * h, 0, q[1] + t[1] * h] : [p[0] + s[0] * h, 0, p[1] + s[1] * h], at = (h, k, dy) => { const v = u(h, k); v[1] = y[i + k] + dy; return v; };
        const road = r[0] === 7 ? [.55, .5, .45] : [.052, .053, .056], con = [.5, .49, .46], ns = [s[0] / w, 0, s[1] / w], nn = [-ns[0], 0, -ns[2]], in_ = 1 - .4 / w;
        quad(at(1, 0, 0), at(1, 1, 0), at(-1, 1, 0), at(-1, 0, 0), [0, 1, 0], road);
        if (r[0] < 5) { const e1 = .3 / w; quad(at(e1 / 2, 0, .04), at(e1 / 2, 1, .04), at(-e1 / 2, 1, .04), at(-e1 / 2, 0, .04), [0, 1, 0], [.7, .7, .66]); }
        for (const h of [1, -1]) { const n1 = h > 0 ? ns : nn, n2 = h > 0 ? nn : ns, o = [at(h, 0, -1.3), at(h, 1, -1.3), at(h, 1, .9), at(h, 0, .9)], v = [at(h * in_, 0, 0), at(h * in_, 1, 0), at(h * in_, 1, .9), at(h * in_, 0, .9)], top = [at(h, 0, .9), at(h, 1, .9), at(h * in_, 1, .9), at(h * in_, 0, .9)];
          if (h > 0) { quad(o[1], o[0], o[3], o[2], n1, con); quad(v[0], v[1], v[2], v[3], n2, con); quad(top[0], top[1], top[2], top[3], [0, 1, 0], con); } else { quad(o[0], o[1], o[2], o[3], n1, con); quad(v[1], v[0], v[3], v[2], n2, con); quad(top[1], top[0], top[3], top[2], [0, 1, 0], con); } }
        quad(at(-1, 0, -1.3), at(-1, 1, -1.3), at(1, 1, -1.3), at(1, 0, -1.3), [0, -1, 0], con);
        const g0 = this.ground(p[0], p[1]); if (y[i] - g0 > 4 && i % 2 === 1) { const a = 1.1, yy = y[i] - 1.3; for (const [dx, dz] of [[a, 0], [-a, 0], [0, a], [0, -a]]) { const ex = dz ? a : 0, ez = dx ? a : 0, sg = dx + dz > 0 ? 1 : -1, k = dx ? -sg : sg; quad([p[0] + dx - ex * k, g0 - 2, p[1] + dz - ez * k], [p[0] + dx + ex * k, g0 - 2, p[1] + dz + ez * k], [p[0] + dx + ex * k, yy, p[1] + dz + ez * k], [p[0] + dx - ex * k, yy, p[1] + dz - ez * k], [Math.sign(dx), 0, Math.sign(dz)], con); } }
        const seg = { ax: p[0], az: p[1], bx: q[0], bz: q[1], ya: y[i], yb: y[i + 1], w }; const g = 64;
        for (let gx = Math.floor((Math.min(p[0], q[0]) - w) / g); gx <= Math.floor((Math.max(p[0], q[0]) + w) / g); gx++) for (let gz = Math.floor((Math.min(p[1], q[1]) - w) / g); gz <= Math.floor((Math.max(p[1], q[1]) + w) / g); gz++) { const k = gx * 4096 + gz; let l = this.bridgeGrid.get(k); if (!l) this.bridgeGrid.set(k, l = []); l.push(seg); }
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(X);
    const m = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true })); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m);
  }

  // ---- 자동차
  makeCars(roads) {
    this.rd = roads.filter(r => r[0] <= 4 && r[2].length >= 4); this.rgrid = new Map();
    this.rd.forEach(r => { const c = r[2]; if (!r.deck) { const pts = []; let run = 0; for (let i = 0; i < c.length; i += 2) { if (i) run += Math.hypot(c[i] - c[i - 2], c[i + 1] - c[i - 1]) / 5; pts.push([c[i] / 5, c[i + 1] / 5, run]); } r.pts = pts; } else r.pts = r.deck[0]; r.run = r.pts[r.pts.length - 1][2]; if (r.run < 15) return;
      const m = r.pts[r.pts.length >> 1], k = Math.floor(m[0] / 512) * 4096 + Math.floor(m[1] / 512); let l = this.rgrid.get(k); if (!l) this.rgrid.set(k, l = []); l.push(r); });
    const n = 170, P = [], N = [], C = [], X = [], box = (x0, x1, y0, y1, z0, z1, col) => { for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [2, 1], [2, -1]]) { const v = P.length / 3, lo = [x0, y0, z0], hi = [x1, y1, z1], u = (ax + 1) % 3, w = (ax + 2) % 3; for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const p = [0, 0, 0]; p[ax] = s > 0 ? hi[ax] : lo[ax]; p[u] = a ? hi[u] : lo[u]; p[w] = b ? hi[w] : lo[w]; P.push(...p); const q = [0, 0, 0]; q[ax] = s; N.push(...q); C.push(...col); } s > 0 ? X.push(v, v + 1, v + 2, v, v + 2, v + 3) : X.push(v, v + 2, v + 1, v, v + 3, v + 2); } };
    box(-.95, .95, .3, .95, -2.3, 2.3, [1, 1, 1]); box(-.82, .82, .95, 1.5, -1.5, 1.1, [.07, .09, .11]); box(-.95, .95, .55, .75, 2.3, 2.34, [3, 3, 2.4]); box(-.95, .95, .55, .75, -2.34, -2.3, [2.4, .1, .1]);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(X);
    this.cars = new T.InstancedMesh(g, new T.MeshLambertMaterial({ vertexColors: true }), n); this.cars.frustumCulled = false; this.cars.castShadow = true;
    const cols = [0xffffff, 0xf2f2f0, 0xe8e8e8, 0x15171a, 0x1c1e22, 0x60656b, 0x8d9298, 0x9a1f1f, 0x1d3d6e, 0xe07c1e]; for (let i = 0; i < n; i++) this.cars.setColorAt(i, new T.Color(cols[Math.floor(Math.random() * cols.length)]));
    this.carS = Array.from({ length: n }, () => ({ r: null })); this.scene.add(this.cars);
  }
  updateCars(dt, p) {
    const M = new T.Matrix4(), X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(); let tries = 0;
    this.carS.forEach((c, i) => {
      if (!c.r || Math.hypot(c.x - p.x, c.z - p.z) > 1100 || c.s > c.r.run) {
        c.r = null; if (tries++ < 14) { const l = this.rgrid.get((Math.floor(p.x / 512) + Math.floor(Math.random() * 3) - 1) * 4096 + Math.floor(p.z / 512) + Math.floor(Math.random() * 3) - 1); if (l) { c.r = l[Math.floor(Math.random() * l.length)]; c.s = Math.random() * c.r.run; c.k = 0; c.v = [25, 19, 13, 12, 9][c.r[0]] * (.8 + .4 * Math.random()); const w = [15, 12, 14, 12, 9][c.r[0]]; c.off = c.r[0] === 4 ? 2.1 : (Math.floor(Math.random() * 3) - 1) * w * .27; c.x = p.x; c.z = p.z; } }
        if (!c.r) { M.makeScale(0, 0, 0); this.cars.setMatrixAt(i, M); return; }
      }
      c.s += c.v * dt; const q = c.r.pts; while (c.k < q.length - 2 && c.s > q[c.k + 1][2]) c.k++; const a = q[c.k], b = q[c.k + 1], l = b[2] - a[2] || 1, f = clamp((c.s - a[2]) / l, 0, 1), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
      c.x = a[0] + (b[0] - a[0]) * f - dz * c.off; c.z = a[1] + (b[1] - a[1]) * f + dx * c.off; const yy = (x, z, g) => c.r.deck ? c.r.deck[1][c.k] + (c.r.deck[1][c.k + 1] - c.r.deck[1][c.k]) * g : this.ground(x, z);
      const y = yy(c.x, c.z, f), y2 = yy(c.x + dx * 2, c.z + dz * 2, Math.min(1, f + 2 / l)); Z.set(dx, clamp((y2 - y) / 2, -.2, .2), dz).normalize(); X.crossVectors(Y.set(0, 1, 0), Z).normalize(); Y.crossVectors(Z, X); M.makeBasis(X, Y, Z); M.setPosition(c.x, y + .05, c.z); this.cars.setMatrixAt(i, M);
    }); this.cars.instanceMatrix.needsUpdate = true;
  }

  // ---- 나무: 위성사진에서 숲으로 보이는 곳에 한 그루씩
  treeAt(i, j) {
    if (i < 0 || j < 0 || i >= TX || j >= TZ) return null; const n = j * TX + i, m = this.mask[n], a = hash(i, j), b = hash(j + 9001, i), s = this.street.get(n); if (this.interior && this.blocks(s ? s[0] : (i + .5) * TC - W / 2, s ? s[1] : (j + .5) * TC - H / 2)) return null; if (s) return { x: s[0], z: s[1], h: 7 + 3.5 * b, r: 2.1 + .8 * a, k: 0 };
    if (Math.abs(i - 233) < 13 && Math.abs(j - 1964) < 16) return null; if (m !== 1 && m !== 2 || m === 1 && this.parkCells?.has(n)) return null; const pine = hash(i >> 2, j >> 2) * .6 + a * .4;
    return { x: (i + .2 + a * .6) * TC - W / 2, z: (j + .2 + b * .6) * TC - H / 2, h: m === 2 ? 9 + 7 * hash(i * 3, j * 5) : 5.5 + 5 * b, r: m === 2 ? 4.4 + 1.5 * a : 2.3 + 1.4 * a, k: pine > .66 ? 1 : 0 };
  }
  makeTreeKit() {
    const make = (d, trunk, lobes) => { // 기둥 + 울퉁불퉁한 잎뭉치
      const P = [], N = [], C = [], ico = new T.IcosahedronGeometry(1, d).attributes.position;
      if (trunk) { const cy = new T.CylinderGeometry(.05, .09, .5, 5, 1, true).toNonIndexed(), p = cy.attributes.position, n = cy.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i) + .15, p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(.35, .24, .16); } }
      for (let i = 0; i < ico.count; i++) { const x = ico.getX(i), y = ico.getY(i), z = ico.getZ(i), k = (lobes ? .8 : 1) + .32 * (hash(Math.round(x * 91) + 400, Math.round(y * 57) + Math.round(z * 113) + 900) - .5), l = Math.hypot(x, y, z), py = y * k * .4 + .62; P.push(x * k, py, z * k); N.push(x / l, y / l + .35, z / l); const s = .62 + .5 * clamp((y + 1) / 2, 0, 1); C.push(s, s, s); }
      if (lobes) { const b = new T.IcosahedronGeometry(1, 1).attributes.position; for (const [ox, oy, oz, r] of [[.5, .5, .3, .55], [-.5, .58, .25, .52], [.05, .52, -.58, .55], [-.1, .86, .05, .5]]) for (let i = 0; i < b.count; i++) { const x = b.getX(i), y = b.getY(i), z = b.getZ(i); P.push(ox + x * r, oy + y * r * .42, oz + z * r); N.push(x, y + .3, z); const s = .55 + .55 * clamp((y + 1) / 2, 0, 1); C.push(s, s, s); } }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); return g;
    };
this.treeFar = make(0, false); this.treeMat = new T.MeshLambertMaterial({ vertexColors: true });
    // 가까운 나무: 잎이 그려진 조각을 겹쳐 붙여 실제 잎뭉치처럼 보이게 한다
    const leaf = pine => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); let sd = pine ? 5 : 3; const rnd = () => hash(sd++, 77);
      for (let i = 0; i < (pine ? 620 : 420); i++) { const a = rnd() * 6.2832, r = Math.sqrt(rnd()) * 112 * (.82 + .18 * Math.sin(a * 5 + 1)), l = 118 + rnd() * 120 | 0; g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(pine ? a + (rnd() - .5) * 1.6 : rnd() * 6.28); g.fillStyle = `rgb(${l},${l},${l * .9 | 0})`; g.beginPath(); pine ? g.ellipse(0, 0, 15, 1.9, 0, 0, 7) : g.ellipse(0, 0, 10 + rnd() * 4, 5 + rnd() * 2, 0, 0, 7); g.fill(); g.restore(); }
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
    const cards = pine => { const P = [], N = [], U = [], C = [], v = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler(), up = new T.Vector3(0, 0, 1);
      const cy = new T.CylinderGeometry(.035, .075, .62, 5, 1, true).toNonIndexed(), p = cy.attributes.position, n = cy.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i) + .28, p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); U.push(.5, .5); C.push(.42, .3, .2); }
      const L = []; if (pine) for (let k = 0; k < 18; k++) { const f = k / 17, r = .62 * (1 - f) + .05, a = k * 2.4; L.push([Math.cos(a) * r, .3 + f * .62, Math.sin(a) * r, .62 * (1 - f * .55), -.75]); } else for (let k = 0; k < 20; k++) { const y = 1 - 2 * (k + .5) / 20, r = Math.sqrt(1 - y * y), a = k * 2.4; L.push([Math.cos(a) * r * .62, .64 + y * .25, Math.sin(a) * r * .62, .7 + .16 * hash(k, 4), 0]); }
      L.forEach(([x, y, z, sz, tilt], k) => { v.set(x, (y - .6) * 1.8 + (pine ? .5 : .15), z).normalize(); q.setFromUnitVectors(up, v); q.multiply(new T.Quaternion().setFromEuler(e.set((hash(k, 1) - .5) * .9, (hash(k, 2) - .5) * .9, k)));
        const sh = .62 + .5 * clamp((y - .32) / .6, 0, 1), ry = pine ? .42 : .5; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const w = new T.Vector3(a * sz * .62, b * sz * .62, 0).applyQuaternion(q); P.push(x + w.x, y + w.y * ry, z + w.z); const nn = new T.Vector3(x + w.x * .7, (y - .5) * 1.4 + w.y * .4 + .25, z + w.z * .7).normalize(); N.push(nn.x, nn.y, nn.z); U.push(a / 2 + .5, b / 2 + .5); C.push(sh, sh, sh); } });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); return g; };
    this.kinds = [0, 1].map(k => { const map = leaf(k), mat = new T.MeshLambertMaterial({ vertexColors: true, map, alphaTest: .42, side: T.DoubleSide });
      mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;').replace('#include <alphatest_fragment>', 'diffuseColor.a*=1.+max(0.,length(fwidth(vMapUv))*3.);\n#include <alphatest_fragment>'); }; return { geo: cards(k), mat, dep: new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map, alphaTest: .42 }) }; });
  }
  makeGrove(gi, gj) {
    const N = 32, M = [], C = [], K = [], c = new T.Color();
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      const i = gi * N + a, j = gj * N + b, t = this.treeAt(i, j); if (!t) continue; const y = this.ground(t.x, t.z), q = hash(i + 77, j) * 6.28, cs = Math.cos(q) * t.r, sn = Math.sin(q) * t.r;
      M.push(cs, 0, -sn, 0, 0, t.h, 0, 0, sn, 0, cs, 0, t.x, y, t.z, 1); const o = (j * TX + i) * 4, v = hash(i, j + 555);
      c.setRGB(this.sat[o] / 255, this.sat[o + 1] / 255, this.sat[o + 2] / 255, T.SRGBColorSpace); c.lerp(new T.Color(.05 + v * .06, .115 + v * .06, .03), this.mask[j * TX + i] === 2 ? .5 : .92).multiplyScalar(.8 + v * .5); C.push(c.r, c.g, c.b); K.push(t.k);
    }
    if (!M.length) return { n: 0 }; const n = M.length / 16, far = new T.InstancedMesh(this.treeFar, this.treeMat, n), near = new T.Group();
    far.instanceMatrix = new T.InstancedBufferAttribute(new Float32Array(M), 16); far.instanceColor = new T.InstancedBufferAttribute(new Float32Array(C), 3);
    this.kinds.forEach((kd, k) => { const m = [], c2 = []; K.forEach((q, i) => { if (q === k) { m.push(...M.slice(i * 16, i * 16 + 16)); const f = k ? [.85, 1.02, 1.05] : [1.6, 1.5, 1.2]; for (let a = 0; a < 3; a++) c2.push(C[i * 3 + a] * f[a]); } }); if (!m.length) return; const t = new T.InstancedMesh(kd.geo, kd.mat, m.length / 16); t.instanceMatrix = new T.InstancedBufferAttribute(new Float32Array(m), 16); t.instanceColor = new T.InstancedBufferAttribute(new Float32Array(c2), 3); t.castShadow = true; t.customDepthMaterial = kd.dep; near.add(t); });
    this.scene.add(near, far); return { n, near, far };
  }

  // ---- 매 화면마다: 주변만 만들고 먼 곳은 버린다
  update(p, dt, budget = 1) {
    let dmade = 0; this.uni.uTime.value += dt; const far = this.q.far, need = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const cx = (i + .5) * CH - W / 2, cz = (j + .5) * CH - H / 2, d = Math.hypot(Math.max(0, Math.abs(cx - p.x) - CH / 2), Math.max(0, Math.abs(cz - p.z) - CH / 2)), c = this.chunks.get(j * NX + i);
      if (!c) { if (d < far) need.push([d, i, j]); continue; }
      if (d > far + 900) { this.scene.remove(c.group); c.terrain.geometry.dispose(); c.terrain.material.map.dispose(); c.terrain.material.dispose(); c.b.mesh?.geometry.dispose(); c.b.det?.geometry.dispose(); this.chunks.delete(j * NX + i); continue; }
      c.group.visible = d < far; const m = c.b.mesh; if (m) { m.geometry.setDrawRange(0, d < 1500 ? Infinity : d < 2800 ? c.b.cut[9] : d < 4500 ? c.b.cut[20] : c.b.cut[45]); m.castShadow = d < 500; if (d < 420 && c.b.det === undefined && !dmade && !need.length) { dmade = 1; c.b.det = c.b.details(); if (c.b.det) { c.group.add(c.b.det); c.b.det.updateMatrixWorld(true); } } if (c.b.det) c.b.det.visible = d < 700; }
      const w = d < this.q.hi ? this.q.tex[0] : d < 2600 ? this.q.tex[1] : c.px || 0; c.want = d < 2600 ? (c.px > w && d < this.q.hi + 500 ? c.px : w) : c.px;
      if (this.workerReady && !c.busy && c.want && c.want !== c.px) (this.tq ||= []).push([d, c]);
    }
    need.sort((a, b) => a[0] - b[0]); for (const n of need.slice(0, budget)) this.chunk(n[1], n[2]);
    if (this.tq) { this.tq.sort((a, b) => a[0] - b[0]); for (const [, c] of this.tq) { if (this.pending >= 2) break; this.pending++; c.busy = true; this.worker.postMessage({ i: c.i, j: c.j, px: c.want }); } this.tq = null; }
    const S = 256, R = this.q.treeFar, gx = Math.floor((p.x + W / 2) / S), gz = Math.floor((p.z + H / 2) / S), r = Math.ceil(R / S); let made = 0; const cand = [];
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const i = gx + a, j = gz + b; if (i < 0 || j < 0 || i >= W / S || j >= H / S) continue; const d = Math.hypot((i + .5) * S - W / 2 - p.x, (j + .5) * S - H / 2 - p.z); if (d < R + 100) cand.push([d, i, j]); }
    cand.sort((a, b) => a[0] - b[0]); const live = new Set();
    for (const [d, i, j] of cand) { const k = j * 1000 + i; live.add(k); let g = this.groves.get(k); if (!g) { if (made++ >= 3 * budget) continue; this.groves.set(k, g = this.makeGrove(i, j)); } if (g.n) { g.near.visible = d < this.q.tree; g.far.visible = !g.near.visible; } }
    for (const [k, g] of this.groves) if (!live.has(k)) { if (g.n) { this.scene.remove(g.near, g.far); g.near.children.forEach(m => m.dispose()); g.far.dispose(); } this.groves.delete(k); }
    this.updateCars(dt, p); this.interior.update(p, dt); this.rooms.update(p, dt, this.q.prop); this.props.update(p, this.q.prop, this.uni.uNight.value); return need.length;
  }

  // ---- 부딪힘 검사. 결과: {hit:종류} 또는 {near:가장 가까운 거리}
  blocks(x, z) { return this.interior.blocks(x, z) || this.rooms.blocks(x, z); }
  collide(x, y, z, r) {
    const it = this.interior?.probe(x, y, z, r) || this.rooms.probe(x, y, z, r); if (it) return it;
    let near = 99; const g = this.ground(x, z), w = this.isWater(x, z); if (y - r * .5 < g) return { hit: w ? 'water' : 'ground', g }; near = Math.min(near, 99);
    const c = this.chunk(clamp(Math.floor((x + W / 2) / CH), 0, NX - 1), clamp(Math.floor((z + H / 2) / CH), 0, NZ - 1)), L = [c]; // 칸 경계에 걸친 건물도 검사
    const lx = x - c.cx, lz = z - c.cz; if (Math.abs(lx) > CH / 2 - 60) { const k = this.chunks.get(c.j * NX + c.i + Math.sign(lx)); if (k && k.j === c.j) L.push(k); } if (Math.abs(lz) > CH / 2 - 60) { const k = this.chunks.get((c.j + Math.sign(lz)) * NX + c.i); if (k) L.push(k); }
    const key = Math.floor(x / 32) * 4096 + Math.floor(z / 32);
    for (const q of L) for (const b of q.b.grid.get(key) || []) { if (y + r < b.y0) continue; if (y - r > b.y1) { if (y - b.y1 < 8 && inside(b.pts, x, z)) near = Math.min(near, y - b.y1); continue; } if (x < b.x0 - 12 || x > b.x1 + 12 || z < b.z0 - 12 || z > b.z1 + 12) continue; const d = inside(b.pts, x, z) ? 0 : edge(b.pts, x, z); if (d < r) return { hit: 'building' }; near = Math.min(near, d); }
    const ti = Math.floor((x + W / 2) / TC), tj = Math.floor((z + H / 2) / TC); if (y - g < 20) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const t = this.treeAt(ti + a, tj + b); if (!t) continue; const gy = this.ground(t.x, t.z), dy = (y - gy - t.h * .62) / (t.h * .36), d = Math.hypot(x - t.x, z - t.z) / (t.r * .85 + r * .3); if (d * d + dy * dy < 1) return { hit: 'tree' }; }
    const ph = this.props.hit(x, y, z, r); if (ph) return { hit: ph };
    for (const s of this.bridgeGrid.get(Math.floor(x / 64) * 4096 + Math.floor(z / 64)) || []) { const dx = s.bx - s.ax, dz = s.bz - s.az, f = clamp(((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(x - s.ax - dx * f, z - s.az - dz * f), dy = y - (s.ya + (s.yb - s.ya) * f); if (d < s.w + r * .5) { if (dy < .9 + r * .5 && dy > -1.3 - r * .5) return { hit: 'bridge' }; near = Math.min(near, Math.abs(dy)); } }
    return { near, g };
  }
  // 주변 r 미터 안에서 가장 높은 지붕·땅
  ceiling(x, z, r) {
    let m = -1e9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const px = x + a * r, pz = z + b * r; m = Math.max(m, this.ground(px, pz)); const ci = Math.floor((px + W / 2) / CH), cj = Math.floor((pz + H / 2) / CH); if (ci < 0 || cj < 0 || ci >= NX || cj >= NZ) continue; for (const q of this.chunk(ci, cj).b.grid.get(Math.floor(px / 32) * 4096 + Math.floor(pz / 32)) || []) if (px > q.x0 - 14 && px < q.x1 + 14 && pz > q.z0 - 14 && pz < q.z1 + 14) m = Math.max(m, q.y1); } return m;
  }
  dong(x, z) { let b, m = 1e9; for (const d of this.places.dong) { const q = Math.hypot(d[1] - x, d[2] - z); if (q < m) { m = q; b = d[0]; } } return b; }
}
export function inside(p, x, z) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i].y > z) !== (p[j].y > z) && x < (p[j].x - p[i].x) * (z - p[i].y) / (p[j].y - p[i].y) + p[i].x) c = !c; return c; }
function edge(p, x, z) { let m = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const dx = p[i].x - p[j].x, dz = p[i].y - p[j].y, f = clamp(((x - p[j].x) * dx + (z - p[j].y) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = Math.min(m, Math.hypot(x - p[j].x - dx * f, z - p[j].y - dz * f)); } return m; }
