import * as T from '../vendor/three.module.min.js';
import * as ranking from './ranking.js';
import { World, W, H } from './world.js';
import { BIRDS, HAWK, CROW, makeBird, makeDrone } from './birds.js';
import { sfx, unlock, setWind, toggleMute, muted } from './audio.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, rand = (a, b) => a + Math.random() * (b - a), V = (x, y, z) => new T.Vector3(x, y, z);
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('wb-' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('wb-' + k, JSON.stringify(v)); } catch { } } };
const isTouch = matchMedia('(pointer:coarse)').matches; if (isTouch) document.body.classList.add('touch');
const steer = isTouch ? '화면을 누르고 끌면 방향이 바뀌어요' : '방향키로 날고, 스페이스로 날갯짓하세요';

// ---------- 화면
const renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(62, 1, 1, 15000); scene.fog = new T.Fog(0xc4d9e8, 600, 7000);
const sun = new T.DirectionalLight(0xffffff, 3), hemi = new T.HemisphereLight(0xffffff, 0x556644, 1.4); scene.add(sun, sun.target, hemi);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 10, far: 1600 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .6;
const skyU = { top: { value: new T.Color() }, hor: { value: new T.Color() }, sun: { value: V(0, 1, 0) }, sunC: { value: new T.Color() }, night: { value: 0 }, t: { value: 0 } };
const sky = new T.Mesh(new T.SphereGeometry(12000, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform vec3 top,hor,sun,sunC;uniform float night,t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=0.,w=.5;for(int i=0;i<5;i++){a+=w*n(p);p=p*2.03+7.;w*=.5;}return a;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(hor,top,pow(y,.55));float s=max(dot(v,normalize(sun)),0.);c+=sunC*(pow(s,900.)*4.+pow(s,24.)*.22+pow(s,5.)*.1);
if(v.y>.02){vec2 p=v.xz/(v.y+.12)*1.3+t*.004;float k=fb(p),m=smoothstep(.5,.78,k)*smoothstep(.02,.22,v.y);vec3 cl=mix(mix(hor,vec3(1.),.7)*(1.-night*.85),sunC,.15);cl*=1.-.25*smoothstep(.6,.95,fb(p+normalize(sun).xz*.12));c=mix(c,cl,m*.8);
if(night>.5){vec2 g=floor(v.xz/(v.y+.3)*170.);c+=step(.9972,h(g))*(1.-m)*h(g+3.);}}
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` })); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
const TIMES = { day: { dir: [.45, .78, .42], sun: 0xfff1da, si: 3.1, hs: 0xcfe4ff, hg: 0x6d7358, hi: 1.5, top: 0x2f72c4, hor: 0xb5d2e8, night: 0, exp: 1.02 }, sunset: { dir: [-.86, .27, .3], sun: 0xffa560, si: 3.7, hs: 0xd6c6cf, hg: 0x7c6a58, hi: 1.9, top: 0x46649f, hor: 0xf3b98d, night: .35, exp: 1.02 }, night: { dir: [.4, .7, -.45], sun: 0x9fb8ff, si: .75, hs: 0x5a6da6, hg: 0x363a48, hi: 1.7, top: 0x070d22, hor: 0x25304f, night: 1, exp: 1.15 } };
const sunDir = V(0, 1, 0);
let world, opt = store.get('opt', { bird: 0, time: 'day', quality: isTouch ? 'low' : 'mid', foes: true, from: 7, v: 2 }); if (opt.v !== 2) { opt.from = 7; opt.v = 2; } // 기본 출발지: 성복역
function setTime(k) {
  const t = TIMES[k] || TIMES.day; sunDir.set(...t.dir).normalize(); sun.color.set(t.sun); sun.intensity = t.si; hemi.color.set(t.hs); hemi.groundColor.set(t.hg); hemi.intensity = t.hi; skyU.top.value.set(t.top); skyU.hor.value.set(t.hor); skyU.sun.value.copy(sunDir); skyU.sunC.value.set(t.sun).multiplyScalar(k === 'night' ? .4 : 1); skyU.night.value = t.night; scene.fog.color.set(t.hor); renderer.toneMappingExposure = t.exp;
  world.uni.uNight.value = t.night; world.uni.uSky.value.set(t.hor).lerp(new T.Color(t.top), .35); world.uni.uSun.value.copy(sunDir);
}
let pr = 1; function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.6 : 2) * pr); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } addEventListener('resize', resize);
function setQuality(q) { world.setQuality(q); scene.fog.far = world.q.far; scene.fog.near = world.q.far * .14; sun.castShadow = q !== 'low'; resize(); }

// ---------- 조작
const keys = new Set(), touch = { on: false, x: 0, y: 0, flap: false, brake: false };
const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'f', ShiftLeft: 'b', ShiftRight: 'b' };
addEventListener('keydown', e => {
  if (e.target.matches?.('select,input')) return; const k = KEY[e.code]; if (k && mode === 'play') { keys.add(k); e.preventDefault(); }
  if (e.repeat) return; if (mode === 'menu') { if (e.code === 'ArrowLeft') pick(-1); if (e.code === 'ArrowRight') pick(1); }
  else if (e.code === 'Escape' || e.code === 'KeyP') mode === 'play' ? pause() : mode === 'pause' && resume(); else if (e.code === 'KeyC') view = (view + 1) % 3; else if (e.code === 'KeyM') toast(toggleMute() ? '소리 끔' : '소리 켬');
});
addEventListener('keyup', e => keys.delete(KEY[e.code])); addEventListener('blur', () => { keys.clear(); if (mode === 'play') pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });
let stickId = null, sx = 0, sy = 0; const cv = $('view');
cv.addEventListener('pointerdown', e => { if (mode !== 'play' || stickId !== null) return; stickId = e.pointerId; sx = e.clientX; sy = e.clientY; touch.on = true; touch.x = touch.y = 0; cv.setPointerCapture(e.pointerId); const s = $('stick'); s.style.display = 'block'; s.style.left = sx + 'px'; s.style.top = sy + 'px'; s.firstChild.style.transform = ''; });
cv.addEventListener('pointermove', e => { if (e.pointerId !== stickId) return; let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy), m = 56; if (l > m) { dx *= m / l; dy *= m / l; } touch.x = dx / m; touch.y = -dy / m; $('stick').firstChild.style.transform = `translate(${dx}px,${dy}px)`; });
const endStick = e => { if (e.pointerId !== stickId) return; stickId = null; touch.on = false; touch.x = touch.y = 0; $('stick').style.display = 'none'; }; cv.addEventListener('pointerup', endStick); cv.addEventListener('pointercancel', endStick);
for (const [id, k] of [['tflap', 'flap'], ['tbrake', 'brake']]) { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); touch[k] = true; b.setPointerCapture(e.pointerId); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => touch[k] = false); }
document.addEventListener('contextmenu', e => e.preventDefault());

// ---------- 이야기
const STORY = [
  { intro: '새끼 세 마리가 율동공원 둥지에서 기다려요.\n성복역에서 출발해 반짝이는 먹이를 모으며 광교호수까지 날아갑시다.', foes: [] },
  { intro: '경기도청을 지나 광교산 시루봉까지 올라갑니다.\n능선에는 참매가 살아요. 쫓아오면 급하게 꺾어 따돌리세요.', foes: [['hawk', .5]] },
  { intro: '신봉동 골짜기로 내려가 성복역과 수지구청을 지납니다.\n아파트 사이로 배달 드론이 다녀요.', foes: [['drone', .3], ['drone', .5], ['drone', .72]] },
  { intro: '죽전에서 탄천을 따라 북쪽으로 갑니다.\n까마귀 떼에 부딪히면 체력을 크게 잃어요.', foes: [['crows', .28], ['crows', .62], ['hawk', .75]] },
  { intro: '네이버와 두산타워가 솟은 정자동을 지나 판교까지 갑니다.\n빌딩 옆으로 바짝 붙으면 참매가 따라오지 못해요.', foes: [['drone', .25], ['hawk', .4], ['drone', .6], ['drone', .8]] },
  { intro: '서현역과 중앙공원을 지나면 율동공원 둥지입니다.\n마지막으로 참매 두 마리가 길목을 지켜요.', foes: [['hawk', .2], ['crows', .45], ['hawk', .6], ['hawk', .66]] }];

// ---------- 상태
let mode = 'load', view = 0, spec = BIRDS[0], bird, B, G, foes = [], rings = [], foods = [], fx = [], next = 0, camPos = V(0, 0, 0), camLook = V(0, 0, 0), menuT = 0;
const stage = new T.Group(); scene.add(stage);
const dirOf = (yaw, pitch) => V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
function setBird(i) { opt.bird = (i + BIRDS.length) % BIRDS.length; spec = BIRDS[opt.bird]; if (bird) scene.remove(bird); bird = makeBird(spec, 1); scene.add(bird); }

function ringY(x, z) { return world.ceiling(x, z, 22) + 24; }
function clearStage() { stage.clear(); foes = []; rings = []; foods = []; next = 0; fx.forEach(f => scene.remove(f.o)); fx = []; }
const ringGeo = new T.TorusGeometry(17, .75, 10, 48), foodGeo = new T.IcosahedronGeometry(1, 1), haloTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.3, '#ffd36a99'); r.addColorStop(1, '#ffb02000'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
function addFood(x, y, z, k = 1) { const g = new T.Group(); g.add(new T.Mesh(foodGeo, new T.MeshStandardMaterial({ color: 0xffb52e, emissive: 0xff8a00, emissiveIntensity: .8, roughness: .3 }))); const s = new T.Sprite(new T.SpriteMaterial({ map: haloTex, depthWrite: false, fog: false, blending: T.AdditiveBlending })); s.scale.setScalar(7); g.add(s); g.scale.setScalar(k); g.position.set(x, y, z); stage.add(g); foods.push(g); }
function buildCourse(pts) {
  const P = []; pts.forEach((p, i) => { if (i) { const q = pts[i - 1], l = Math.hypot(p[0] - q[0], p[1] - q[1]), n = Math.max(1, Math.round(l / 420)); for (let k = 1; k <= n; k++) P.push([lerp(q[0], p[0], k / n), lerp(q[1], p[1], k / n)]); } else P.push(p); });
  const Y = P.map(p => ringY(...p)); for (let i = 1; i < Y.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); Y[i] = Math.max(Y[i], Y[i - 1] - l * .45); } for (let i = Y.length - 2; i >= 0; i--) { const l = Math.hypot(P[i][0] - P[i + 1][0], P[i][1] - P[i + 1][1]); Y[i] = Math.max(Y[i], Y[i + 1] - l * .38); }
  for (let it = 0; it < 3; it++) for (let i = 1; i < P.length; i++) for (let k = 1; k < 10; k++) { // 고리 사이 직선이 산·숲·건물에 걸리지 않게
    const f = k / 10, x = lerp(P[i - 1][0], P[i][0], f), z = lerp(P[i - 1][1], P[i][1], f), line = lerp(Y[i - 1], Y[i], f), up = Math.max(world.ground(x, z) + 27 - line, Math.min(60, world.ceiling(x, z, 6) + 9 - line)); if (up > 0) { Y[i - 1] += up * (f < .6 ? 1 : .3); Y[i] += up * (f > .4 ? 1 : .3); } }
  P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], last = i === P.length - 1, m = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: last ? 0x7ff0c0 : 0xffc53d, transparent: true, opacity: .9 })); m.position.set(p[0], Y[i], p[1]); m.lookAt(p[0] + b[0] - a[0], Y[i], p[1] + b[1] - a[1]); if (last) m.scale.setScalar(1.5); stage.add(m); rings.push({ m, p: m.position, last, yaw: Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])) });
    if (i) { const q = P[i - 1], l = Math.hypot(p[0] - q[0], p[1] - q[1]); for (let k = 1; k <= 3; k++) { const f = k / 4, side = Math.sin(i * 2.4) * 13 * Math.sin(f * 3.14), x = lerp(q[0], p[0], f) - (p[1] - q[1]) / l * side, z = lerp(q[1], p[1], f) + (p[0] - q[0]) / l * side; addFood(x, Math.max(lerp(Y[i - 1], Y[i], f) + Math.sin(i * 1.7 + k) * 7, world.ceiling(x, z, 8) + 9), z); } } });
}
function place(x, y, z, yaw) { B = { p: V(x, y, z), yaw, pitch: 0, roll: 0, v: spec.speed, flap: 0, tuck: 0, safe: 3, spin: 0 }; camPos.copy(B.p).addScaledVector(dirOf(yaw, 0), -14).add(V(0, 5, 0)); camLook.copy(B.p); }

async function warm(x, z) { // 출발 전에 주변을 미리 만든다
  $('loading').hidden = false; $('loadmsg').textContent = '하늘에서 내려다볼 동네를 짓는 중'; const p = V(x, 0, z); let first = 0;
  for (let i = 0; i < 400; i++) { const left = world.update(p, 0, 4); first ||= left || 1; $('loadbar').style.width = (100 - left / first * 100) + '%'; if (!left) break; await new Promise(r => setTimeout(r)); } $('loading').hidden = true;
}
async function startStage(n, keep) {
  mode = 'load'; clearStage(); $('menu').hidden = true; $('panel').hidden = true; const S = world.places.stages[n]; if (!keep) G = { story: true, score: 0, food: 0, lives: spec.lives, evade: 0, t0: 0, found: store.get('found', []), rooms: new Set(store.get('rooms', [])) };
  Object.assign(G, { stage: n, stam: spec.stam, combo: 0, foe: STORY[n].foes.map(f => ({ kind: f[0], at: f[1] })), start: [G.score, G.food] });
  await warm(...S.p[0]); buildCourse(S.p); const r0 = rings[0], d = dirOf(r0.yaw, 0); const x = r0.p.x - d.x * 170, z = r0.p.z - d.z * 170; place(x, Math.max(r0.p.y, world.ceiling(x, z, 30) + 26), z, r0.yaw); G.back = { p: B.p.clone(), yaw: B.yaw };
  if (n === world.places.stages.length - 1) makeNest(rings[rings.length - 1].p);
  mode = 'brief'; bird.visible = true; $('hurt').style.opacity = 0; panel(`${n + 1}장. ${S.t}`, STORY[n].intro + (n ? '' : `\n\n${steer}. 건물·나무·땅에 부딪히면 목숨을 잃어요.`), [['날아오르기', () => play(), 1]]);
}
async function startFree() {
  mode = 'load'; clearStage(); $('menu').hidden = true; G = { story: false, score: 0, food: 0, lives: spec.lives, stam: spec.stam, combo: 0, evade: 0, foe: [], hawkIn: rand(45, 70), found: store.get('found', []), rooms: new Set(store.get('rooms', [])) };
  const door = opt.from === 'mall' || opt.from === 'station';
  const L = door ? ['', -1360, 3560] : world.places.landmarks[opt.from] || world.places.landmarks[0], x = L[1], z = L[2] + 330; await warm(x, z); place(x, Math.max(world.ceiling(x, z, 40) + 45, world.ceiling(x, z - 330, 40) + 20), z, 0); G.back = { p: B.p.clone(), yaw: 0 }; for (const f of world.interior.foods()) addFood(...f, .36); if (door) { const s = world.interior.place(opt.from); place(s.p.x, s.p.y, s.p.z, s.yaw); G.back = { ...s, indoor: 1 }; B.zone = opt.from; B.in = 1; B.v = 12; } play(); toast(`${steer}. 지도 어디든 갈 수 있어요`, 5);
}
function makeNest(p) {
  const y = world.ground(p.x, p.z), g = new T.Group(), wood = new T.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 1 }), h = Math.max(18, p.y - y - 6), tr = new T.Mesh(new T.CylinderGeometry(1, 2.2, h, 9), wood); tr.position.y = h / 2; g.add(tr);
  for (let i = 0; i < 70; i++) { const a = rand(0, 6.28), t = new T.Mesh(new T.CylinderGeometry(.09, .09, rand(3, 5), 4), wood); t.position.set(Math.cos(a) * 3.1, h + rand(0, 1.7), Math.sin(a) * 3.1); t.rotation.set(1.57 + rand(-.25, .25), 0, a + rand(-.4, .4), 'YXZ'); t.rotation.y = -a; g.add(t); }
  for (let i = 0; i < 3; i++) { const c = makeBird({ ...spec, tail: [.3, .15, 'fan'], span: 1.1, chord: .4, legs: 0 }, 1.3), a = i * 2.1; c.position.set(Math.cos(a) * 1.3, h + 1.6, Math.sin(a) * 1.3); c.rotation.set(.7, a, 0); g.add(c); }
  g.position.set(p.x, y, p.z); stage.add(g);
}
const SPOTS = () => world.places.landmarks.length + 3;
const lifeStr = () => '♥'.repeat(Math.max(0, G.lives));
function play() { unlock(); mode = 'play'; $('panel').hidden = true; $('hud').hidden = false; last = performance.now(); }
function pause() { mode = 'pause'; setWind(0, false); panel('잠시 쉬는 중', isTouch ? '화면을 끌면 방향, 날갯짓 단추로 가속해요.' : '방향키 또는 WASD: 방향\n스페이스: 날갯짓(가속) · Shift: 감속\nC: 시점 바꾸기 · M: 소리 · Esc: 계속', [['계속 날기', resume, 1], [muted ? '소리 켜기' : '소리 끄기', () => { toggleMute(); pause(); }], ['그만하기', quit]]); }
function resume() { play(); }
function panel(t, b, btns) { $('panel').hidden = false; $('record').hidden = $('rlist').hidden = true; $('ptitle').textContent = t; $('pbody').textContent = b; const d = $('pbtn'); d.replaceChildren(); for (const [l, f, m] of btns) { const e = document.createElement('button'); e.textContent = l; if (m) e.className = 'main'; e.onclick = f; d.append(e); } d.firstChild.focus({ preventScroll: true }); }
// ---------- 랭킹
const kindOf = () => G.story ? 'story' : 'free', runId = () => G.run ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function drawRank(el, l, me) { el.replaceChildren(...(l.length ? l.map((e, i) => { const li = document.createElement('li'), mk = (t, x) => { const o = document.createElement(t); o.textContent = x; return o; }, n = mk('span', e.name); if (e.bird) n.append(mk('small', e.bird)); li.append(mk('i', i + 1), n, mk('em', e.score.toLocaleString())); if (me && e.run === me) li.className = 'me'; return li; }) : [Object.assign(document.createElement('li'), { className: 'none', textContent: '아직 기록이 없어요. 첫 기록을 남겨 보세요.' })])); }
let rankReq = 0;
async function showRank(k = store.get('ranktab', 'story')) {
  store.set('ranktab', k); const id = ++rankReq; for (const b of $('ranktabs').querySelectorAll('button')) { b.classList.toggle('on', b.dataset.k === k); b.setAttribute('aria-pressed', b.dataset.k === k); b.onclick = () => showRank(b.dataset.k); }
  if (ranking.shared) $('ranklist').innerHTML = '<li class="none">불러오는 중</li>'; const r = await ranking.list(k); if (id !== rankReq) return; drawRank($('ranklist'), r.list); $('ranknote').textContent = !ranking.shared ? '' : r.from === 'all' ? '모두가 함께 보는 랭킹' : '랭킹 서버에 연결하지 못해 이 브라우저의 기록을 보여 줘요';
}
// 5위 안이면 끝나는 창에 이름 적는 칸을 띄운다
async function offerRecord() {
  const g = G, k = kindOf(), run = runId(), score = G.score, bird = spec.name, n = await ranking.place(k, score, run); if (!n || g !== G || mode !== 'over' || $('panel').hidden) return;
  $('rtitle').textContent = `${k === 'story' ? '이야기' : '자유 비행'} 랭킹 ${n}위예요! 이름을 남겨 주세요`; $('record').hidden = false; $('rname').value = store.get('name', ''); if (!isTouch) $('rname').focus({ preventScroll: true });
  $('rnote').textContent = ranking.shared ? '이름과 점수는 이 게임을 하는 모두에게 보여요.' : '';
  $('record').onsubmit = async e => {
    e.preventDefault(); const typed = $('rname').value.trim().slice(0, 10), name = typed || '이름 없음', still = () => g === G && mode === 'over' && !$('panel').hidden; if (typed) store.set('name', name); $('record').hidden = true; store.set('ranktab', k);
    const to = await ranking.add(k, { name, score, bird, run }); if (!still()) return; if (!to) $('pbody').textContent += '\n이 브라우저가 저장을 막고 있어 기록을 남기지 못했어요.'; else if (ranking.shared && to === 'me') $('pbody').textContent += '\n랭킹 서버에 연결하지 못해 이 브라우저에만 저장했어요.';
    const r = await ranking.list(k); if (!still()) return; $('rlist').hidden = false; drawRank($('rlist'), r.list, run); $('pbtn').firstChild?.focus({ preventScroll: true });
  };
}
// 도중에 그만둘 때도 순위에 들면 저장할 기회를 준다
async function quit() { const g = G; mode = 'over'; $('pbtn').replaceChildren(); if (!await ranking.place(kindOf(), G.score, runId())) return g === G && menu(); if (g !== G) return; panel('비행을 마쳤어요', `점수 ${G.score.toLocaleString()} · 모은 먹이 ${G.food}개`, [['처음 화면', menu]]); offerRecord(); }
let toastT = 0; function toast(m, s = 2.4, bad) { const t = $('toast'); t.textContent = m; t.className = bad ? 'on bad' : 'on'; toastT = s; }
function menu() { mode = 'menu'; clearStage(); setWind(0, false); $('panel').hidden = true; $('hud').hidden = true; $('menu').hidden = false; $('hurt').style.opacity = 0; bird.visible = true; const L = [-3180, 6780]; B = { p: V(L[0], world.ground(...L) + 62, L[1]) }; showBird(); showRank(); }
function pick(d) { setBird(opt.bird + d); showBird(); store.set('opt', opt); }
function showBird() { $('btag').textContent = spec.tag; $('bname').textContent = spec.name; $('bperk').textContent = spec.perk; $('bstat').innerHTML = ['속도', '선회', '체력'].map((n, i) => `<div><dt>${n}</dt><dd>${[1, 2, 3, 4, 5].map(k => `<i class="${k <= spec.stat[i] ? 'on' : ''}"></i>`).join('')}</dd></div>`).join(''); $('dots').innerHTML = BIRDS.map((_, i) => `<i class="${i === opt.bird ? 'on' : ''}"></i>`).join(''); }

// ---------- 죽음과 부활
function burst(p, col, n = 26) { const g = new T.PlaneGeometry(.22, .8); for (let i = 0; i < n; i++) { const o = new T.Mesh(g, new T.MeshLambertMaterial({ color: col, side: T.DoubleSide, transparent: true })); o.position.copy(p); o.rotation.set(rand(0, 6), rand(0, 6), 0); scene.add(o); fx.push({ o, v: V(rand(-7, 7), rand(0, 9), rand(-7, 7)), t: rand(1, 2.2) }); } }
const WHY = { building: '건물에 부딪혔어요', tree: '나무에 걸렸어요', ground: '땅에 부딪혔어요', bridge: '다리에 부딪혔어요', water: '물에 빠졌어요', hawk: '참매에게 잡혔어요', drone: '드론과 충돌했어요', lamp: '가로등에 부딪혔어요', tower: '송전탑에 부딪혔어요', inside: '건물 안에서 부딪혔어요' };
function die(k) { if (mode !== 'play' || B.safe > 0) return; mode = 'dead'; G.why = WHY[k]; G.dz = k === 'inside' ? world.inside.zoneAt(B.p.x, B.p.y, B.p.z) : null; G.lives--; G.combo = 0; G.deadT = 1.9; k === 'water' ? sfx.splash() : sfx.crash(); burst(B.p, spec.c.back, 18); burst(B.p, spec.c.belly, 14); toast(G.why, 1.8, true); $('hurt').style.opacity = .9; B.vel = dirOf(B.yaw, B.pitch).multiplyScalar(k === 'hawk' ? 12 : -5); keys.clear(); }
function afterDeath() {
  $('hurt').style.opacity = 0; if (G.lives > 0) { foes.forEach(f => stage.remove(f.o)); foes = foes.filter(f => f.kind === 'drone'); foes.forEach(f => stage.add(f.o)); const { p, yaw, indoor } = G.back; place(p.x, indoor ? p.y : Math.max(p.y, world.ceiling(p.x, p.z, 60) + 18), p.z, yaw); if (indoor) { B.in = 1; B.v = 12; B.zone = 'hall'; }; G.stam = spec.stam; mode = 'play'; toast(`다시 날아요. 남은 목숨 ${G.lives}`); return; }
  mode = 'over'; setWind(0, false); const best = saveBest(); panel('여기까지 날았어요', `${G.why}\n점수 ${G.score.toLocaleString()} · 모은 먹이 ${G.food}개${best}`, G.story ? [['이 장부터 다시', () => { const [s, f] = G.start; G.score = s; G.food = f; G.lives = spec.lives; startStage(G.stage, true); }, 1], ['처음 화면', menu]] : [['다시 날기', startFree, 1], ['처음 화면', menu]]); offerRecord();
}
function saveBest() { const k = G.story ? 'best' : 'bestfree', b = store.get(k, 0); if (G.score > b) { store.set(k, G.score); return b ? '\n최고 기록이에요!' : ''; } return `\n최고 기록 ${b.toLocaleString()}`; }
function stageClear() {
  mode = 'over'; sfx.win(); setWind(0, false); const bonus = 500 + Math.round(G.stam) * 3; G.score += bonus; const n = G.stage + 1; store.set('stage', Math.max(store.get('stage', 0), n));
  if (n < world.places.stages.length) panel(`${n}장을 마쳤어요`, `도착 보너스 +${bonus}\n점수 ${G.score.toLocaleString()} · 모은 먹이 ${G.food}개`, [['다음 장으로', () => { G.lives = Math.min(spec.lives, G.lives + 1); startStage(n, true); }, 1], ['그만하기', quit]]);
  else { const best = saveBest(), r = G.food >= 75 ? '새끼들이 배불리 먹고 잠들었어요.' : G.food >= 35 ? '새끼들이 맛있게 나눠 먹었어요.' : '먹이는 적었지만 무사히 돌아온 것만으로 충분해요.'; panel('둥지에 도착했어요', `${r}\n\n점수 ${G.score.toLocaleString()} · 먹이 ${G.food}개 · 따돌린 참매 ${G.evade}마리${best}`, [['처음 화면', menu, 1]]); offerRecord(); }
}

// ---------- 천적과 방해물
function spawn(kind) {
  const f = { kind, t: 0 }, d = dirOf(B.yaw, 0);
  if (kind === 'hawk') { f.o = makeBird(HAWK, 1.5); f.p = B.p.clone().addScaledVector(d, -130).add(V(rand(-50, 50), 38, rand(-50, 50))); f.p.y = Math.max(f.p.y, world.ceiling(f.p.x, f.p.z, 20) + 15); f.d = B.p.clone().sub(f.p).normalize(); f.life = spec.stealth ? 15 : 22; f.lunge = -4; sfx.hawk(); toast('참매가 나타났어요! 급하게 꺾어 피하세요', 3, true); }
  if (kind === 'crows') { const r = rings[Math.min(next + 1, rings.length - 1)]; f.p = r ? r.p.clone().lerp(rings[Math.max(0, next)].p, .5) : B.p.clone().addScaledVector(d, 420); f.p.y = Math.max(f.p.y, world.ceiling(f.p.x, f.p.z, 30) + 22); f.o = new T.Group(); f.b = Array.from({ length: 9 }, (_, i) => { const c = makeBird(CROW, 1.1); c.userData.k = [rand(8, 26), rand(0, 6.28), rand(-9, 9), rand(.7, 1.2)]; f.o.add(c); return c; }); f.o.position.copy(f.p); sfx.crow(); toast('앞에 까마귀 떼가 있어요', 2.4, true); }
  if (kind === 'drone') { const i = Math.min(next + 1, rings.length - 1), a = rings[Math.max(0, i - 1)].p, b = rings[i].p; f.a = a.clone().lerp(b, .55); f.s = V(-(b.z - a.z), 0, b.x - a.x).normalize(); f.o = makeDrone(); f.o.scale.setScalar(1.7); f.t = rand(0, 6); f.p = f.a.clone(); toast('배달 드론이 길을 가로질러요', 2.2, true); }
  stage.add(f.o); foes.push(f);
}
function updateFoes(dt) {
  for (const f of foes) {
    f.t += dt;
    if (f.kind === 'hawk') {
      const to = B.p.clone().sub(f.p), dist = to.length(); f.dist = dist; to.normalize(); f.lunge += dt; if (f.lunge > 0 && dist < 48) { f.lunge = -4; f.fast = 1.7; sfx.hawk(); } f.fast = Math.max(0, (f.fast || 0) - dt);
      if (f.leave) to.set(f.leave.x, .5, f.leave.z).normalize(); const an = f.d.angleTo(to), mx = (f.fast > 0 ? .75 : 1.15) * dt; if (an > 1e-3) f.d.lerp(to, Math.min(1, mx / an)).normalize();
      const sp = spec.speed * (f.fast > 0 ? 1.55 : dist > 90 ? 1.5 : 1.22); f.p.addScaledVector(f.d, sp * dt); const g = world.ground(f.p.x, f.p.z) + 6; if (f.p.y < g) f.p.y = g; f.o.position.copy(f.p); f.o.lookAt(f.p.clone().sub(f.d)); f.o.userData.animate(dt, f.fast > 0 ? .15 : .75, f.fast > 0 ? .7 : 0);
      const lose = () => { if (f.leave) return; f.leave = V(rand(-1, 1), .5, rand(-1, 1)); f.end = f.t + 6; G.evade++; G.score += 300; toast('참매를 따돌렸어요 +300'); };
      if (!f.leave) { if (B.zone) lose(); else if (dist < 2.6 + spec.r) die('hawk'); if (f.t > f.life || dist > 260 && f.t > 5) lose(); else if (f.t > 3 && world.collide(f.p.x, f.p.y, f.p.z, 1.2).hit === 'building') lose(); } else if (f.t > f.end) f.dead = 1;
    } else if (f.kind === 'crows') {
      for (const c of f.b) { const k = c.userData.k; k[1] += dt * 13 / k[0] * k[3]; c.position.set(Math.cos(k[1]) * k[0], k[2] + Math.sin(f.t + k[0]) * 2, Math.sin(k[1]) * k[0]); c.rotation.y = -k[1] - Math.PI; c.userData.animate(dt, .7); if (B.safe <= 0 && !(f.cool > f.t) && c.position.clone().add(f.p).distanceTo(B.p) < 2.8 + spec.r) { f.cool = f.t + 1.5; G.stam = Math.max(0, G.stam - 35); G.combo = 0; B.roll += 1; B.yaw += rand(-.4, .4); sfx.crow(); burst(B.p, 0x15161b, 8); toast('까마귀와 부딪혀 체력을 잃었어요', 1.8, true); } }
      if (f.p.distanceTo(B.p) > 900) f.dead = 1;
    } else { f.p.copy(f.a).addScaledVector(f.s, Math.sin(f.t * .55) * 46); f.p.y = f.a.y + Math.sin(f.t * 1.3) * 5; f.o.position.copy(f.p); f.o.rotation.set(0, Math.atan2(f.s.x, f.s.z), Math.cos(f.t * .55) * .2); f.o.userData.animate(dt); if (f.p.distanceTo(B.p) < 3.2 + spec.r) die('drone'); if (f.p.distanceTo(B.p) > 1300) f.dead = 1; }
  }
  foes = foes.filter(f => { if (f.dead) stage.remove(f.o); return !f.dead; });
}

// ---------- 비행
let flapSnd = 0, nearCool = 0, autoT = 0;
function fly(dt) {
  let ix = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), iy = (keys.has('u') ? 1 : 0) - (keys.has('d') ? 1 : 0); if (touch.on) { ix = clamp(ix + touch.x, -1, 1); iy = clamp(iy + touch.y, -1, 1); }
  const flap = (keys.has('f') || touch.flap) && G.stam > 1, brake = keys.has('b') || touch.brake;
  const out = Math.abs(B.p.x) > W / 2 - 350 || Math.abs(B.p.z) > H / 2 - 350; if (out) { const want = Math.atan2(B.p.x, B.p.z); let d = want - B.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); ix = -clamp(d * 2, -1, 1); if (toastT <= 0) toast('지도 끝이에요. 바람이 안쪽으로 밀어 줍니다'); }
  B.ix = lerp(B.ix || 0, ix, 1 - Math.exp(-dt * 7)); B.roll = lerp(B.roll, -B.ix * 1.05, 1 - Math.exp(-dt * 6)); B.yaw -= B.ix * spec.turn * (brake ? 1.35 : 1) * dt;
  const tired = G.stam < 3 ? .35 : 1, tp = iy > 0 ? iy * .62 * tired : iy * .95; B.pitch = lerp(B.pitch, tp, 1 - Math.exp(-dt * 3.2));
  const target = (spec.speed + (flap ? 15 : 0)) * (brake ? .55 : 1) - Math.sin(B.pitch) * (B.pitch < 0 ? 26 * (spec.dive || 1) : 11); B.in = lerp(B.in || 0, B.zone ? 1 : 0, 1 - Math.exp(-dt * 3)); B.v = lerp(B.v, Math.max(B.zone ? 7 : 11, target * (1 - B.in * .52)), 1 - Math.exp(-dt * (B.pitch < -.2 ? 1.3 : 1.7)));
  G.stam = clamp(G.stam + dt * ((flap ? -20 : 8 * (spec.regen || 1)) - Math.max(0, B.pitch) * 9), 0, spec.stam);
  const d = dirOf(B.yaw, B.pitch), move = B.v * dt, n = Math.max(1, Math.ceil(move / 1.2)); let near = 99, hit, zone = null; if (B.safe > 0) B.safe -= dt;
  for (let i = 0; i < n && !hit; i++) { B.p.addScaledVector(d, move / n); const c = world.collide(B.p.x, B.p.y, B.p.z, spec.r); zone = c.zone || (c.hit === 'inside' ? B.zone : null); if (c.hit) { if (c.hit === 'water' && spec.water) { B.p.y = c.g + spec.r * .6; B.pitch = Math.max(B.pitch, 0); G.stam = Math.min(spec.stam, G.stam + dt * 25); } else if (B.safe > 0) { if (c.hit === 'ground' || c.hit === 'water') { B.p.y = c.g + 3; B.pitch = Math.max(0, B.pitch); } } else hit = c.hit; } else near = Math.min(near, c.near); }
  B.zone = zone; if (hit === 'inside') B.zone = B.zone || 'hall'; B.p.y = Math.min(B.p.y, 950); if (hit) return die(hit);
  nearCool -= dt; if (near < 4.5 && nearCool <= 0 && B.safe <= 0) { nearCool = 1.6; G.score += 30; sfx.near(); toast('아슬아슬! +30', 1); }
  autoT += dt; const cruiseFlap = B.pitch > .08 || Math.sin(autoT * .9) > .25 ? .42 : 0; B.flap = lerp(B.flap, flap ? 1 : brake ? .9 : B.pitch < -.15 ? 0 : cruiseFlap, 1 - Math.exp(-dt * 6)); B.tuck = lerp(B.tuck, B.pitch < -.3 && !flap ? .85 : 0, 1 - Math.exp(-dt * 5));
  if (flap && (flapSnd -= dt) <= 0) { sfx.flap(); flapSnd = .34; }
}
function poseBird(dt) { bird.position.copy(B.p); bird.rotation.set(B.pitch, B.yaw, B.roll, 'YXZ'); bird.userData.animate(dt, B.flap, B.tuck, B.ix || 0, B.pitch); bird.visible = view !== 2 && !(B.safe > 0 && mode === 'play' && Math.floor(B.safe * 8) % 4 === 0); }

function progress(dt) {
  const t = performance.now() / 1000;
  for (const f of foods) { if (!f.visible) continue; f.children[0].rotation.y += dt * 2; const d = f.position.distanceTo(B.p); if (spec.magnet && d < spec.magnet) f.position.lerp(B.p, 1 - Math.exp(-dt * 6)); if (d < (f.scale.x < 1 ? 4 : 7)) { f.visible = false; G.food++; G.score += 50; G.stam = Math.min(spec.stam, G.stam + 9); sfx.food(); } }
  if (G.story) {
    const r = rings[next]; if (!r) return; r.m.scale.setScalar((r.last ? 1.5 : 1) * (1 + Math.sin(t * 4) * .035)); const d = r.p.distanceTo(B.p), fwd = dirOf(r.yaw, 0), past = B.p.clone().sub(r.p).dot(fwd), side = Math.sqrt(Math.max(0, d * d - past * past));
    if (d < (r.last ? 36 : 22)) { next++; r.m.visible = false; G.combo++; const pt = 100 + Math.min(G.combo, 10) * 10; G.score += pt; sfx.ring(G.combo); G.back = { p: r.p.clone().add(V(0, 14, 0)), yaw: r.yaw }; if (rings[next]) G.back.yaw = Math.atan2(-(rings[next].p.x - r.p.x), -(rings[next].p.z - r.p.z)); if (r.last) return stageClear(); }
    else if (!r.last && past > 25 && side < 260) { next++; r.m.material.opacity = .2; G.combo = 0; }
    for (const f of G.foe) if (!f.done && next / rings.length >= f.at) { f.done = 1; spawn(f.kind); }
  } else {
    if (opt.foes && !B.zone && (G.hawkIn -= dt) <= 0) { G.hawkIn = rand(60, 100); spawn(Math.random() < .7 ? 'hawk' : 'crows'); }
    for (const L of world.places.landmarks) if (!G.found.includes(L[0]) && Math.hypot(L[1] - B.p.x, L[2] - B.p.z) < 240) { G.found.push(L[0]); store.set('found', G.found); G.score += 500; sfx.win(); toast(`${L[0]} 발견! ${G.found.length}/${SPOTS()}`, 3.4); }
    G.backT = (G.backT || 0) + dt; if (B.zone === 'room') { const r = world.inside.zoneAt(B.p.x, B.p.y, B.p.z)?.r; if (r && !G.rooms.has(r.id)) { G.rooms.add(r.id); store.set('rooms', [...G.rooms]); G.score += 100; sfx.food(); toast(`${world.rooms.name(r)}에 들어왔어요 +100 · 지금까지 ${G.rooms.size}곳`, 1.8); } } else if (B.zone) { const tag = B.zone === 'hall' ? 'mall' : B.zone; G.back = { ...world.interior.place(tag), indoor: 1 }; const nm = { mall: '롯데몰 수지 안', rink: '아이스링크', platform: '성복역 승강장' }[tag]; if (nm && !G.found.includes(nm)) { G.found.push(nm); store.set('found', G.found); G.score += 500; sfx.win(); toast(`${nm} 발견! ${G.found.length}/${SPOTS()}`, 3); } G.backT = 5; } else if (G.backT > 6) { G.backT = 0; G.back = { p: V(B.p.x, Math.max(B.p.y, world.ceiling(B.p.x, B.p.z, 30) + 25), B.p.z), yaw: B.yaw }; }
  }
}

// ---------- 카메라와 화면 표시
function camera(dt) {
  const d = dirOf(B.yaw, B.pitch * .75), back = ([11, 6.5, 0][view] + B.v * .05) * (1 - (B.in || 0) * .42), size = 1 + (spec.span - 2.5) * .12;
  if (view === 2) { cam.position.copy(B.p).addScaledVector(d, 1.4); cam.position.y += .5; cam.rotation.set(B.pitch * .9, B.yaw, B.roll * .5, 'YXZ'); camPos.copy(cam.position); }
  else { const want = B.p.clone().addScaledVector(d, -back * size); want.y += 2.6 + (view ? .1 : .9); const I = world.inside, under = B.zone || I.zoneAt(want.x, want.y, want.z); if (!under) want.y = Math.max(want.y, world.ground(want.x, want.z) + 1.5); const k = 1 - Math.exp(-dt * 9); camPos.lerp(want, k);
    if (B.zone) { const zb = I.zoneAt(B.p.x, B.p.y, B.p.z); if (zb) camPos.y = Math.min(camPos.y, Math.max(B.p.y + .2, zb.y1 + zb.k * (zb.f.l(B.p.x, B.p.z)[0] - zb.s0) - .8)); const q = V(0, 0, 0), free = v => I.air(v.x, v.y, v.z) || !world.inside.zoneAt(v.x, v.y, v.z) && v.y > world.ground(v.x, v.z) && world.collide(v.x, v.y, v.z, .3).hit === undefined; let f = 1; for (let i = 1; i <= 10; i++) { q.copy(B.p).lerp(camPos, i / 10); if (!free(q)) { f = Math.max(.12, (i - 1.3) / 10); break; } } if (f < 1) camPos.lerpVectors(B.p, camPos, f); } camLook.copy(B.p).addScaledVector(d, 16); cam.position.copy(camPos); cam.up.set(0, 1, 0); cam.lookAt(camLook); cam.rotateZ(B.roll * .22); }
  const fov = 60 + clamp((B.v - spec.speed) * .55, -5, 22) + (cam.aspect < 1 ? 12 : 0); cam.near = B.zone ? .2 : 1; cam.fov = lerp(cam.fov, fov + (B.in || 0) * 8, 1 - Math.exp(-dt * 4)); cam.updateProjectionMatrix();
}
const proj = V(0, 0, 0); function screen(p) { proj.set(p.x, p.y, p.z).applyMatrix4(cam.matrixWorldInverse); const behind = proj.z > 0; proj.applyMatrix4(cam.projectionMatrix); let x = proj.x, y = proj.y; if (behind) { x = -x; y = -y; } return { x: (x * .5 + .5) * innerWidth, y: (-y * .5 + .5) * innerHeight, off: behind || Math.abs(x) > .94 || Math.abs(y) > .9, behind }; }
function marker(el, p, txt) { const s = screen(p); let { x, y } = s; const cx = innerWidth / 2, cy = innerHeight / 2; el.style.display = 'block'; el.classList.toggle('off', s.off); let a = 0; if (s.off) { const dx = x - cx, dy = y - cy, k = Math.min((cx - 60) / Math.abs(dx || 1), (cy - 84) / Math.abs(dy || 1)); const m = s.behind ? k : Math.min(1, k); x = cx + dx * m; y = cy + dy * m; a = Math.atan2(dx, -dy); } el.style.transform = `translate(${x}px,${y}px)`; el.firstChild.style.transform = `rotate(${a}rad)`; el.lastChild.textContent = txt; }
const mg = $('map').getContext('2d'); let hudT = 0, labelEls = [], gateList, roomTag;
function hud(dt) {
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').className = '';
  const r = rings[next]; if (G.story && r && mode === 'play') marker($('target'), r.p, Math.round(r.p.distanceTo(B.p)) + ' m'); else $('target').style.display = 'none';
  const h = foes.filter(f => f.kind === 'hawk' && !f.leave).sort((a, b) => a.dist - b.dist)[0]; if (h && mode === 'play') { marker($('danger'), V(h.p.x, h.p.y + 7, h.p.z), `참매 ${Math.round(h.dist)} m`); $('danger').classList.add('off'); $('hurt').style.opacity = clamp(1 - h.dist / 70, 0, .7); } else { $('danger').style.display = 'none'; if (mode === 'play') $('hurt').style.opacity = 0; }
  const used = []; world.places.landmarks.map((L, i) => [Math.hypot(L[1] - B.p.x, L[2] - B.p.z), L, i]).sort((a, b) => a[0] - b[0]).forEach(([d, L, i]) => { let e = labelEls[i]; if (!e) { e = labelEls[i] = document.createElement('span'); e.textContent = L[0]; $('labels').append(e); L.y = world.ceiling(L[1], L[2], 30) + 28; } const s = d < 2600 && !B.zone ? screen(V(L[1], L.y, L[2])) : { off: 1 }; if (!s.off) { if (used.some(u => Math.abs(u.x - s.x) < 170 && Math.abs(u.y - s.y) < 30)) s.off = 1; else used.push(s); } e.style.display = s.off ? 'none' : ''; if (!s.off) { e.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%) scale(${clamp(1.1 - d / 5000, .7, 1)})`; e.className = !G.story && !G.found.includes(L[0]) ? 'new' : ''; } });
  gateList ||= world.interior.gates().map(g => { const e = document.createElement('span'); e.className = 'gate'; $('labels').append(e); return { ...g, e }; });
  { // 입구 안내: 가까운 것부터, 서로 겹치면 먼 것은 숨긴다
    const seen = [], hd = dirOf(B.yaw, 0); for (const g of gateList) g.d = g.p.distanceTo(B.p); gateList.sort((a, b) => a.d - b.d);
    for (const g of gateList) { const near = g.d < 220 && !seen.length, s = g.d < 600 && g.d > 55 && !B.zone ? screen(g.p) : { off: 1 }, hide = s.off || seen.some(q => Math.abs(q.x - s.x) < 190 && Math.abs(q.y - s.y) < 34); g.e.style.display = hide ? 'none' : ''; if (hide) continue; seen.push(s); g.e.classList.toggle('near', near); const tx = near ? `${g.n} · 들어갈 수 있습니다` : `${g.n} ${Math.round(g.d / 10) * 10} m`; if (g.tx !== tx) g.e.textContent = g.tx = tx; g.e.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`; }
    // 일반 건물: 앞쪽에서 가장 가까운 문 하나에만 문구를 띄운다
    roomTag ||= (() => { const e = document.createElement('span'); e.className = 'gate near'; $('labels').append(e); return { e, t: 0 }; })();
    if ((roomTag.t -= dt) <= 0) { roomTag.t = .35; let best = null, bs = 1e9; if (!B.zone) for (const r of world.rooms.list || []) { if (r.dist > 170) break; for (const q of world.rooms.doors(r)) { const x = q.p[0] - B.p.x, y = q.p[1] - B.p.y, z = q.p[2] - B.p.z, l = Math.hypot(x, y, z), c = (x * hd.x + z * hd.z) / l, face = -(x * r.f.u[0] + z * r.f.u[1]) / l * q.e; if (c < .8 || face < .25 || l < 18 || l > 160) continue; const sc = l * (2.2 - c) * (roomTag.q?.r === r ? .75 : 1); if (sc < bs) { bs = sc; best = q; } } } roomTag.q = best; if (best) roomTag.e.textContent = `${world.rooms.name(best.r)} · 들어갈 수 있습니다`; }
    { const q = roomTag.q, s = q && !B.zone ? screen({ x: q.p[0], y: q.r.y + q.r.dh + 1.6, z: q.p[2] }) : { off: 1 }, hide = s.off || seen.some(o => Math.abs(o.x - s.x) < 200 && Math.abs(o.y - s.y) < 34); roomTag.e.style.display = hide ? 'none' : ''; if (!hide) roomTag.e.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%)`; }
    const g = gateList[0], ahead = (g.p.x - B.p.x) * hd.x + (g.p.z - B.p.z) * hd.z > g.d * .6; if (B.zone) G.told = g.b; else if (g.d > 450) G.told = null; else if (mode === 'play' && g.d < 170 && ahead && G.told !== g.b && toastT <= 0) { G.told = g.b; toast(`${g.b} 안으로 들어갈 수 있습니다. 초록 불빛을 따라가세요`, 3); }
  }
  if ((hudT -= dt) > 0) return; hudT = .1; const zn = B.zone && world.inside.zoneAt(B.p.x, B.p.y, B.p.z), g = zn ? zn.y0 + zn.k * (zn.f.l(B.p.x, B.p.z)[0] - zn.s0) : world.ground(B.p.x, B.p.z); $('spd').textContent = Math.round(B.v * 3.6) + ' km/h'; $('alt').textContent = Math.max(0, Math.round(B.p.y - g)) + ' m'; $('stam').style.width = G.stam / spec.stam * 100 + '%'; $('stam').className = G.stam < spec.stam * .25 ? 'low' : ''; $('pts').textContent = G.score.toLocaleString(); $('lives').textContent = lifeStr(); $('dong').textContent = zn?.r ? world.rooms.name(zn.r) : zn ? world.interior.label(zn.tag, B.p.y) : world.dong(B.p.x, B.p.z);
  $('mission').textContent = G.story ? `${G.stage + 1}장 ${world.places.stages[G.stage].t} · 고리 ${next}/${rings.length} · 먹이 ${G.food}` : `명소 ${G.found.length}/${SPOTS()} · 들어가 본 건물 ${G.rooms.size}`;
  const S = 300, R = 1150, k = S / (2 * R), px = (B.p.x + W / 2) / 8, pz = (B.p.z + H / 2) / 8, q = R / 8; mg.fillStyle = '#24452f'; mg.fillRect(0, 0, S, S); mg.filter = 'none'; mg.drawImage(world.satCanvas, px - q, pz - q, 2 * q, 2 * q, 0, 0, S, S); const at = p => [(p.x - B.p.x) * k + S / 2, (p.z - B.p.z) * k + S / 2];
  if (G.story) { mg.strokeStyle = '#ffc53d'; mg.lineWidth = 4; mg.beginPath(); rings.slice(Math.max(0, next - 1)).forEach((r, i) => { const a = at(r.p); i ? mg.lineTo(...a) : mg.moveTo(...a); }); mg.stroke(); } else for (const L of world.places.landmarks) { const a = at({ x: L[1], z: L[2] }); mg.fillStyle = G.found.includes(L[0]) ? '#f6f3ea' : '#ffc53d'; mg.beginPath(); mg.arc(...a, 7, 0, 7); mg.fill(); }
  for (const f of foes) { mg.fillStyle = '#ff3b22'; mg.beginPath(); mg.arc(...at(f.p), 8, 0, 7); mg.fill(); } mg.save(); mg.translate(S / 2, S / 2); mg.rotate(-B.yaw); mg.fillStyle = '#fff'; mg.strokeStyle = '#10233a'; mg.lineWidth = 3; mg.beginPath(); mg.moveTo(0, -17); mg.lineTo(12, 13); mg.lineTo(0, 6); mg.lineTo(-12, 13); mg.closePath(); mg.stroke(); mg.fill(); mg.restore();
}

// ---------- 반복
let last = 0, slow = 0, frames = 0;
function step(dt) {
  if (mode === 'play') { fly(dt); if (mode === 'play') { progress(dt); if (mode === 'play') updateFoes(dt); } setWind(B.v, mode === 'play'); }
  if (mode === 'dead') { G.deadT -= dt; B.vel.y -= 14 * dt; B.p.addScaledVector(B.vel, dt); const dz = G.dz, g = (dz ? dz.y0 + dz.k * (dz.f.l(B.p.x, B.p.z)[0] - dz.s0) : world.ground(B.p.x, B.p.z)) + .5; if (B.p.y < g) { B.p.y = g; B.vel.multiplyScalar(.8); } B.roll += dt * 5; B.flap = .3; if (G.deadT <= 0) afterDeath(); }
  fx = fx.filter(f => { f.t -= dt; f.v.y -= 4 * dt; f.v.multiplyScalar(1 - dt * 1.3); f.o.position.addScaledVector(f.v, dt); f.o.rotation.x += dt * 4; f.o.material.opacity = clamp(f.t, 0, 1); if (f.t <= 0) scene.remove(f.o); return f.t > 0; });
  if (mode === 'menu') { menuT += dt; bird.position.copy(B.p); bird.rotation.set(0, menuT * .25, 0); bird.userData.animate(dt, .45 + .25 * Math.sin(menuT * .7)); const a = .75, near = cam.aspect < 1 ? 9.5 : 6.6; cam.position.set(B.p.x + Math.sin(a) * near, B.p.y + 2.1, B.p.z + Math.cos(a) * near); cam.lookAt(B.p.x, B.p.y - .5, B.p.z); cam.fov = 50; cam.updateProjectionMatrix(); }
  else if (mode === 'brief') { B.flap = .4; poseBird(dt); camera(dt); }
  else if (mode === 'play' || mode === 'dead') { poseBird(dt); if (mode === 'play') camera(dt); else cam.lookAt(B.p); }
  const p = B.p; if (mode !== 'pause' && mode !== 'over') world.update(p, dt, 1); skyU.t.value += dt; sky.position.copy(cam.position); const sn = 520 / 2048 * 8; sun.target.position.set(Math.round(p.x / sn) * sn, Math.round(p.y / sn) * sn - 40, Math.round(p.z / sn) * sn); sun.position.copy(sun.target.position).addScaledVector(sunDir, 800); cam.updateMatrixWorld(); if (G && (mode === 'play' || mode === 'dead')) hud(dt);
}
function loop(now) {
  requestAnimationFrame(loop); if (window.__stop) return; const raw = (now - last) / 1000, dt = clamp(raw, .001, .05); last = now; if (mode === 'load') return; step(dt); renderer.render(scene, cam);
  if (mode === 'play') { slow += raw; if (++frames === 90) { const f = slow / 90; if (f > .03 && pr > .55) { pr = Math.max(.55, pr - .15); resize(); } else if (f < .0175 && pr < 1) { pr = Math.min(1, pr + .05); resize(); } frames = slow = 0; } }
}

async function boot() {
  world = new World(scene, renderer, opt.quality); await world.load(f => $('loadbar').style.width = f * 100 + '%'); setTime(opt.time); setQuality(opt.quality);
  $('time').value = opt.time; $('quality').value = opt.quality; $('foes').checked = opt.foes; $('from').replaceChildren(...world.places.landmarks.map((l, i) => new Option(l[0], i))); $('from').prepend(new Option('롯데몰 수지 안', 'mall'), new Option('성복역 안', 'station')); $('from').value = opt.from;
  const on = (id, k, f) => $(id).addEventListener('change', e => { opt[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; store.set('opt', opt); f?.(opt[k]); }); on('time', 'time', setTime); on('quality', 'quality', setQuality); on('foes', 'foes'); on('from', 'from');
  $('prev').onclick = () => pick(-1); $('next').onclick = () => pick(1); $('free').onclick = () => { unlock(); startFree(); }; $('pausebtn').onclick = () => pause();
  $('story').onclick = () => { unlock(); const s = store.get('stage', 0), n = STORY.length; if (s > 0) { panel('어디서부터 날까요?', '마친 장은 언제든 다시 날 수 있어요.', [...Array(Math.min(s + 1, n)).keys()].map(i => [`${i + 1}장 ${world.places.stages[i].t}`, () => startStage(i), i === Math.min(s, n - 1)]).concat([['닫기', () => $('panel').hidden = true]])); } else startStage(0); };
  setBird(opt.bird); await warm(-3180, 6780); menu(); last = performance.now(); requestAnimationFrame(loop);
}
window.__wb = { step, render: () => renderer.render(scene, cam), get mode() { return mode; }, get B() { return B; }, get G() { return G; }, get world() { return world; }, get rings() { return rings; }, get next() { return next; }, get foes() { return foes; }, startStage, startFree, play, place, spawn, setTime, setQuality, setBird, menu, keys, touch, cam, renderer, set view(v) { view = v; } };
boot().catch(e => { console.error(e); $('loading').hidden = false; $('loadmsg').textContent = '지도를 불러오지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'; });
