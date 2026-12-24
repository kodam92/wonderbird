// 새 모델: 몸통은 단면을 이어 만들고, 날개는 깃털을 한 장씩 붙인다. 앞쪽은 -z.
import * as T from '../vendor/three.module.min.js';
const C = h => new T.Color(h);
// speed 순항(m/s), turn 선회력, climb 상승력, stam 체력, r 충돌 반지름, lives 목숨
export const BIRDS = [
  { id: 'magpie', name: '까치', tag: '동네 터줏대감', perk: '목숨이 하나 더 많아요', stat: [3, 4, 4], speed: 27, turn: 1.25, climb: 13, stam: 100, r: 1, lives: 4,
    len: 1.5, fat: .27, span: 2.5, chord: .62, tail: [1.5, .42, 'wedge'], neck: 0, beak: [.24, .055, 0x17181c], c: { back: 0x10131a, belly: 0xf4f4ef, head: 0x0b0d12, wing: 0x1a3f70, tip: 0x0c1320, tail: 0x12505a, shoulder: 0xf4f4ef } },
  { id: 'swallow', name: '제비', tag: '가장 빠른 곡예비행', perk: '몸이 작아 좁은 틈도 통과해요', stat: [5, 5, 2], speed: 33, turn: 1.6, climb: 15, stam: 75, r: .6, lives: 3,
    len: 1.05, fat: .19, span: 2.5, chord: .4, tail: [1.15, .16, 'fork'], neck: 0, beak: [.1, .05, 0x111111], sweep: .5, c: { back: 0x1b2f5e, belly: 0xf3ead9, head: 0x1b2f5e, wing: 0x1a2440, tip: 0x10141f, tail: 0x141c33, throat: 0xa8412a } },
  { id: 'kestrel', name: '황조롱이', tag: '도심 빌딩의 사냥꾼', perk: '급강하가 빠르고 먹이를 끌어당겨요', stat: [4, 4, 3], speed: 30, turn: 1.35, climb: 14, stam: 90, r: .85, lives: 3, magnet: 26, dive: 1.3,
    len: 1.35, fat: .25, span: 2.9, chord: .56, tail: [1.15, .3, 'fan'], neck: 0, beak: [.13, .075, 0x3a3f46], hook: 1, c: { back: 0x94562f, belly: 0xe6cfa6, head: 0x7e8a96, wing: 0x8c4f2b, tip: 0x2a211d, tail: 0x8d979f, spots: 0x3a2417, band: 0x1c1a1a } },
  { id: 'egret', name: '백로', tag: '탄천의 우아한 활공가', perk: '물 위를 스쳐도 안전하고 지치지 않아요', stat: [2, 3, 5], speed: 25, turn: 1.1, climb: 12, stam: 150, r: 1.15, lives: 3, water: 1,
    len: 1.7, fat: .24, span: 3.9, chord: .78, tail: [.5, .3, 'fan'], neck: .8, beak: [.55, .055, 0xe2b13a], legs: 0x1b1b1b, c: { back: 0xfafaf7, belly: 0xffffff, head: 0xfbfbf8, wing: 0xf7f7f4, tip: 0xffffff, tail: 0xf6f6f2 } },
  { id: 'mandarin', name: '원앙', tag: '광교호수의 화려한 멋쟁이', perk: '물 위에 안전하고 체력이 빨리 차요', stat: [4, 3, 4], speed: 29, turn: 1.15, climb: 13, stam: 110, regen: 1.6, r: 1, lives: 3, water: 1,
    len: 1.4, fat: .33, span: 2.4, chord: .56, tail: [.55, .3, 'fan'], neck: .15, beak: [.22, .08, 0xd8453a], crest: 0xc8642a, c: { back: 0x5d4a35, belly: 0xf6f0e4, head: 0xe9dcc0, wing: 0x35546b, tip: 0x2a3440, tail: 0x43382c, throat: 0xd9772c, shoulder: 0xe08a35, chest: 0x5a2b55 } },
  { id: 'owl', name: '수리부엉이', tag: '광교산 숲의 밤 사냥꾼', perk: '소리 없는 비행으로 천적이 빨리 포기해요', stat: [3, 3, 4], speed: 27, turn: 1.15, climb: 14, stam: 120, r: 1.2, lives: 3, stealth: 1,
    len: 1.45, fat: .36, span: 3.7, chord: .86, tail: [.75, .4, 'fan'], neck: 0, beak: [.12, .07, 0x2b2b2b], hook: 1, ears: 1, eye: 0xf08a1c, c: { back: 0x7d5a35, belly: 0xc89c64, head: 0x8d683e, wing: 0x75542f, tip: 0x3b2a19, tail: 0x6e4f2e, spots: 0x32220f } }];
export const HAWK = { id: 'hawk', len: 1.6, fat: .3, span: 3.5, chord: .78, tail: [1.2, .36, 'fan'], neck: 0, beak: [.16, .085, 0x2a2d31], hook: 1, eye: 0xf5b21e, c: { back: 0x4b525b, belly: 0xe4e2dc, head: 0x3c434c, wing: 0x505861, tip: 0x2a2e34, tail: 0x5b636c, spots: 0x3f444b, band: 0x24272c } };
export const CROW = { id: 'crow', len: 1.3, fat: .24, span: 2.6, chord: .6, tail: [.8, .3, 'fan'], neck: 0, beak: [.24, .065, 0x0c0c0e], c: { back: 0x111217, belly: 0x15161b, head: 0x0c0d11, wing: 0x15161d, tip: 0x0a0a0d, tail: 0x101116 } };

class Geo {
  constructor() { this.p = []; this.c = []; this.i = []; }
  v(x, y, z, c) { this.p.push(x, y, z); this.c.push(c.r, c.g, c.b); return this.p.length / 3 - 1; }
  tri(a, b, c) { this.i.push(a, b, c); }
  mesh(mat) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeVertexNormals(); const m = new T.Mesh(g, mat); m.castShadow = true; return m; }
  // 깃털 한 장: 뿌리 a → 끝 b, 폭 w, 살짝 볼록
  feather(a, b, w, c0, c1, lift = 0) {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, prof = [[0, .55], [.3, .95], [.65, 1], [.88, .72], [1, .12]], rows = [];
    for (const [t, k] of prof) { const x = a[0] + dx * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + dz * t, h = w * k / 2, c = c0.clone().lerp(c1, Math.max(0, t - .25) / .75); rows.push([this.v(x - nx * h, y - .012 - lift, z - nz * h, c.clone().multiplyScalar(.86)), this.v(x, y + .014, z, c), this.v(x + nx * h, y - .012, z + nz * h, c.clone().multiplyScalar(.93))]); }
    for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k < 2; k++) { const A = rows[r], B = rows[r + 1]; this.tri(A[k], B[k], A[k + 1]); this.tri(A[k + 1], B[k], B[k + 1]); }
  }
}
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

export function makeBird(s, scale = 1) {
  const root = new T.Group(), body = new T.Group(); root.add(body); body.scale.setScalar(scale);
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: s.id === 'magpie' || s.id === 'swallow' || s.id === 'crow' ? .42 : .72, metalness: s.id === 'magpie' || s.id === 'swallow' ? .25 : 0, side: T.DoubleSide });
  const c = Object.fromEntries(Object.entries(s.c).map(([k, v]) => [k, C(v)])), L = s.len, F = s.fat, nk = s.neck;
  // 몸통: [z, y, 반지름x, 반지름y]
  const hz = -L * .5 - nk, hr = F * (s.id === 'owl' ? .92 : s.id === 'egret' ? .42 : .7), prof = [[L * .5, .05, .03, .02], [L * .4, .035, F * .42, F * .3], [L * .22, 0, F * .82, F * .72], [0, -.02, F, F * .98], [-L * .2, -.01, F * .97, F * .95], [-L * .34, .02, F * .74, F * .76]];
  if (nk) prof.push([-L * .42, .02, F * .42, F * .46], [-L * .44 - nk * .35, -.04, F * .27, F * .3], [-L * .46 - nk * .7, .06, F * .25, F * .28]); else prof.push([-L * .41, .05, F * .68, F * .7]);
  prof.push([hz + hr * .75, .08, hr * .86, hr * .88], [hz, .09, hr, hr * .98], [hz - hr * .6, .08, hr * .82, hr * .8], [hz - hr * 1.02, .055, hr * .42, hr * .4], [hz - hr * 1.2, .045, .02, .02]);
  const curve = new T.CatmullRomCurve3(prof.map(p => new T.Vector3(p[0], p[1], 0))), rad = new T.CatmullRomCurve3(prof.map(p => new T.Vector3(p[2], p[3], 0))), g = new Geo(), R = 34, S = 18, q = new T.Color();
  for (let r = 0; r <= R; r++) {
    const t = r / R, a = curve.getPoint(t), b = rad.getPoint(t), z = a.x;
    for (let k = 0; k < S; k++) {
      const th = k / S * 6.2832, up = Math.cos(th), x = Math.sin(th); q.copy(c.belly).lerp(c.back, smooth(-.15, .3, up)); const hd = smooth(-L * .30, -L * .40, z);
      if (c.chest) q.lerp(c.chest, smooth(-L * .1, -L * .2, z) * (1 - smooth(-.1, .5, up)));
      q.lerp(c.head, hd * (c.throat || s.id === 'hawk' || s.id === 'kestrel' ? smooth(-.55, -.1, up) : 1)); if (c.throat) q.lerp(c.throat, hd * smooth(-.05, -.5, up));
      if (s.id === 'mandarin') { q.lerp(C(0x2f7a5b), smooth(.8, .95, up) * hd); if (Math.abs(up - .2) < .25 && z < hz + hr * .8) q.lerp(C(0xffffff), .8); if (z > hz + hr * .3 && z < -L * .3 && up < .35) q.lerp(C(0xc7632a), .7); }
      if (s.id === 'hawk' && up > .3 && up < .62 && z < hz + hr) q.lerp(C(0xf2f2ee), .85);
      if (c.spots && (r * 7 + k * 5) % 6 < 2 && (up < .3 || s.id !== 'hawk') && z > -L * .38) q.lerp(c.spots, .55);
      g.v(x * Math.max(.004, b.x), a.y + up * Math.max(.004, b.y), z, q);
    }
  }
  for (let r = 0; r < R; r++) for (let k = 0; k < S; k++) { const a = r * S + k, b = r * S + (k + 1) % S; g.tri(a, a + S, b); g.tri(b, a + S, b + S); } body.add(g.mesh(mat));
  // 부리, 눈
  const bk = new T.ConeGeometry(s.beak[1], s.beak[0], 8); bk.rotateX(-Math.PI / 2); bk.scale(s.id === 'mandarin' ? 1.4 : .85, s.id === 'mandarin' ? .6 : 1, 1); const bm = new T.MeshStandardMaterial({ color: s.beak[2], roughness: .4 });
  const beak = new T.Mesh(bk, bm); beak.position.set(0, .03, hz - hr * 1.08 - s.beak[0] * .38); if (s.hook) beak.rotation.x = -.5; body.add(beak);
  for (const e of [-1, 1]) {
    const er = Math.max(.03, hr * (s.id === 'owl' ? .27 : .17)), eg = new T.Group(); eg.position.set(e * hr * .72, .09 + hr * .25, hz - hr * .5);
    if (s.eye) eg.add(new T.Mesh(new T.SphereGeometry(er, 12, 8), new T.MeshStandardMaterial({ color: s.eye, roughness: .2 })));
    const pu = new T.Mesh(new T.SphereGeometry(er * (s.eye ? .68 : 1), 12, 8), new T.MeshStandardMaterial({ color: 0x050505, roughness: .1 })); pu.position.set(e * er * (s.eye ? .5 : 0), 0, s.eye ? -er * .3 : 0); eg.add(pu);
    const gl = new T.Mesh(new T.SphereGeometry(er * .25, 6, 5), new T.MeshBasicMaterial({ color: 0xffffff })); gl.position.set(e * er * .8, er * .5, -er * .4); eg.add(gl); body.add(eg);
    if (s.ears) { const f = new Geo(); f.feather([e * hr * .4, .09 + hr * .75, hz], [e * hr * .7, .1 + hr * 1.32, hz + .12], .1, c.head, c.spots); body.add(f.mesh(mat)); }
    if (s.legs) { const lg = new T.Mesh(new T.CylinderGeometry(.018, .018, 1.1, 5), new T.MeshStandardMaterial({ color: s.legs })); lg.rotation.x = Math.PI / 2; lg.position.set(e * .06, -.04, L * .5 + .35); body.add(lg); }
  }
  if (s.crest) { const f = new Geo(); for (let i = -2; i <= 2; i++) f.feather([i * .02, .2, hz + .02], [i * .07, .19, hz + hr * 2.3], .12, C(0x2f7a5b), C(s.crest)); body.add(f.mesh(mat)); }
  // 꼬리
  const tail = new T.Group(); tail.position.set(0, .04, L * .4);
  { const [tl, tw, kind] = s.tail, f = new Geo(), n = 9; for (let i = 0; i < n; i++) { const k = i / (n - 1) * 2 - 1, a = Math.abs(k), l = tl * (kind === 'wedge' ? 1 - a * .5 : kind === 'fork' ? .42 + a ** 3 * .75 : 1 - a * a * .1); f.feather([k * F * .3, -a * .02, 0], [k * tw * (.5 + .5 * a), -a * .04, l], Math.max(.07, tw * .42) * (kind === 'fork' ? .7 : 1), c.tail, c.band || c.tail.clone().multiplyScalar(.8)); } tail.add(f.mesh(mat)); }
  body.add(tail);
  // 날개
  const half = s.span / 2, inL = half * .44, outL = half * .56, ch = s.chord, wings = [];
  for (const e of [-1, 1]) {
    const sh = new T.Group(); sh.position.set(e * F * .62, F * .42, -L * .16); body.add(sh); const f = new Geo(), sc = c.shoulder || c.wing.clone().lerp(c.back, .5);
    for (let i = 0; i < 8; i++) { const t = i / 7; f.feather([e * inL * t * .98, .03, -ch * .05], [e * (inL * t + .05), -.01, ch * (.86 - .08 * t)], inL / 5.2, c.wing, c.wing.clone().lerp(c.tip, .45), .004 * i); }
    for (let i = 0; i < 8; i++) { const t = i / 7; f.feather([e * inL * t * .98, .055, -ch * .2], [e * (inL * t + .03), .035, ch * .42], inL / 5, sc, c.wing); }
    lead(f, e, inL, ch, 0, sc); sh.add(f.mesh(mat));
    const wr = new T.Group(); wr.position.set(e * inL, .015, 0); sh.add(wr); const o = new Geo(), sw = s.sweep || 0;
    for (let i = 0; i < 9; i++) { const t = i / 8, ang = .12 + t * (1.22 - sw * .35), l = ch * .82 + (outL * 1.02 - ch * .82) * Math.pow(t, .75); o.feather([e * outL * .34 * t, .03 + .004 * i, -ch * .1 + ch * .02 * t], [e * (outL * .34 * t + Math.sin(ang) * l), .03, -ch * .1 + Math.cos(ang) * l + sw * t * .3], ch * .27 - t * ch * .07, c.wing, c.tip, .002); }
    for (let i = 0; i < 5; i++) { const t = i / 4; o.feather([e * outL * .4 * t, .06, -ch * .18], [e * (outL * .4 * t + .1 + t * .22), .045, ch * (.4 - t * .28)], ch * .27, sc, c.wing); }
    lead(o, e, outL * .5, ch, .12, c.wing); wr.add(o.mesh(mat)); wings.push({ e, sh, wr });
  }
  function lead(f, e, l, w, back, col) { const n = 6, a = []; for (let i = 0; i <= n; i++) { const t = i / n, r = .055 * (1 - t * .45), z = -w * .2 + back * t * t; a.push([f.v(e * l * t, .045 + r * .6, z + .05, col), f.v(e * l * t, .035, z - r, col), f.v(e * l * t, .02 - r * .6, z + .05, col)]); } for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { f.tri(a[i][k], a[i + 1][k], a[i][k + 1]); f.tri(a[i][k + 1], a[i + 1][k], a[i + 1][k + 1]); } }
  let ph = Math.random() * 6; const small = s.span < 2.7;
  // flap 0~1 날갯짓 세기, tuck 0~1 접기, bank 기울기
  root.userData = { spec: s, body, animate(dt, flap, tuck = 0, bank = 0, pitch = 0) {
    ph += dt * (4 + flap * (small ? 15 : 9)); const A = .1 + flap * .75, up = Math.sin(ph), lag = Math.sin(ph - .95); body.position.y = -up * .1 * flap * scale;
    for (const w of wings) { const roll = (.1 + up * A) * (1 - tuck * .7) + bank * w.e * .12; w.sh.rotation.set(-lag * .2 * flap, -w.e * tuck * .75, w.e * roll); w.wr.rotation.set(0, -w.e * (tuck * 1.35 + Math.max(0, lag) * .35 * flap), w.e * (lag * A * .75 - .08) * (1 - tuck)); }
    tail.rotation.x = -pitch * .4 + up * .04 * flap; tail.rotation.z = bank * .35; tail.scale.x = 1.25 - tuck * .5;
  } }; root.userData.animate(0, 0); return root;
}
export function makeDrone() {
  const g = new T.Group(), dark = new T.MeshStandardMaterial({ color: 0x22262b, roughness: .5 }), red = new T.MeshBasicMaterial({ color: 0xff3a2a }); const add = (geo, m, x, y, z, ry = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  add(new T.BoxGeometry(1.1, .45, 1.5), new T.MeshStandardMaterial({ color: 0xe9ecef, roughness: .4 }), 0, 0, 0); add(new T.SphereGeometry(.26, 12, 8), dark, 0, -.3, -.5); add(new T.BoxGeometry(4, .12, .16), dark, 0, .1, 0, .785); add(new T.BoxGeometry(4, .12, .16), dark, 0, .1, 0, -.785);
  const rot = []; for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { add(new T.CylinderGeometry(.13, .13, .3, 8), dark, x * 1.41, .2, z * 1.41); rot.push(add(new T.BoxGeometry(2, .03, .14), dark, x * 1.41, .38, z * 1.41)); const l = add(new T.SphereGeometry(.12, 8, 6), red, x * 1.41, 0, z * 1.41); }
  add(new T.BoxGeometry(.9, .7, .9), new T.MeshStandardMaterial({ color: 0xb98a55 }), 0, -.75, .15); g.userData.animate = dt => rot.forEach(r => r.rotation.y += dt * 40); return g;
}
