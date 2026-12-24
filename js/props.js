// 길가 시설: 가로등, 신호등, 버스정류장, 주차된 차, 송전탑, 상호 간판. 플레이어 주변만 채운다.
import * as T from '../vendor/three.module.min.js';
const DATA = new URL('../data/', import.meta.url).href, S = 128, key = (x, z) => Math.floor(x / S) * 4096 + Math.floor(z / S);
const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), E = new T.Vector3(1, 1, 1), UP = new T.Vector3(0, 1, 0);

export class Kit { // 색 상자와 기둥을 한 덩어리로 합친다
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(g, col, x = 0, y = 0, z = 0, ry = 0, rz = 0) { const q = (g.index ? g.toNonIndexed() : g).clone(); if (rz) q.rotateZ(rz); if (ry) q.rotateY(ry); q.translate(x, y, z); this.p.push(...q.attributes.position.array); this.n.push(...q.attributes.normal.array); const c = new T.Color(col); for (let i = 0; i < q.attributes.position.count; i++) this.c.push(c.r, c.g, c.b); return this; }
  box(w, h, d, col, x, y, z, ry, rz) { return this.add(new T.BoxGeometry(w, h, d), col, x, y, z, ry, rz); }
  beam(a, b, w, col) { const d = new T.Vector3().subVectors(b, a), g = new T.BoxGeometry(w, d.length(), w); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.clone().normalize())); return this.add(g, col, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); }
  geo() { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); return g; }
}
const lampGeo = () => new Kit().add(new T.CylinderGeometry(.07, .12, 8.6, 6), 0x8b9094, 0, 4.3, 0).box(.09, .09, 2.3, 0x8b9094, 0, 8.6, 1.1).box(.32, .12, .8, 0xe9e6d8, 0, 8.55, 2.3).geo();
const signalGeo = () => new Kit().add(new T.CylinderGeometry(.12, .16, 6.4, 7), 0xd8c23a, 0, 3.2, 0).box(5.6, .14, .14, 0xd8c23a, -2.8, 6.2, 0).box(1.5, .42, .3, 0x202326, -4.6, 6.2, 0).box(.28, .28, .32, 0xd8301f, -5.1, 6.2, .01).box(.28, .28, .32, 0x6b4a12, -4.75, 6.2, .01).box(.28, .28, .32, 0x1f8a4a, -4.1, 6.2, .01).geo();
const busGeo = () => new Kit().box(4.6, .14, 1.7, 0x3c4a55, 0, 2.6, 0).box(4.4, 1.7, .05, 0x9fc0cc, 0, 1.5, -.75).box(.09, 2.6, .09, 0x4a5259, -2.2, 1.3, -.7).box(.09, 2.6, .09, 0x4a5259, 2.2, 1.3, -.7).box(.09, 2.6, .09, 0x4a5259, -2.2, 1.3, .7).box(.09, 2.6, .09, 0x4a5259, 2.2, 1.3, .7).box(3, .1, .5, 0x8a5e3a, 0, .5, -.4).box(.1, 1.9, 1.2, 0xe9eef0, 2.2, 1.4, 0).box(.5, .7, .06, 0x1c62b0, 3, 2.7, .4).box(.06, 2.7, .06, 0x777d82, 3, 1.35, .4).geo();
const towerGeo = () => { const k = new Kit(), c = 0xa3aaad, V = (x, y, z) => new T.Vector3(x, y, z), w = y => 3.4 * (1 - y / 46) + .35, L = [0, 7, 13, 18.5, 23.5, 28, 32, 36, 40]; for (let i = 0; i + 1 < L.length; i++) { const a = w(L[i]), b = w(L[i + 1]); for (const [x, z] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { k.beam(V(x * a, L[i], z * a), V(x * b, L[i + 1], z * b), .22, c); const [u, v] = [z, -x]; k.beam(V(x * a, L[i], z * a), V(u * b, L[i + 1], v * b), .12, c); k.beam(V(x * b, L[i + 1], z * b), V(u * b, L[i + 1], v * b), .12, c); } } for (const [y, l] of [[27, 6.5], [32, 7.5], [37, 6]]) for (const s of [1, -1]) { k.beam(V(0, y + 1, 0), V(s * l, y, 0), .2, c); k.beam(V(0, y - .4, 0), V(s * l, y, 0), .16, c); k.beam(V(s * l, y, 0), V(s * l, y - 1.8, 0), .16, 0x6b4a3a); } return k.geo(); };

export class Props {
  constructor(world, scene) { this.w = world; this.scene = scene; this.mat = new T.MeshLambertMaterial({ vertexColors: true }); this.signs = new Map(); this.last = null; }
  async load() {
    const b = u => fetch(DATA + u).then(r => r.arrayBuffer()).then(a => new Int16Array(a)), j = u => fetch(DATA + u).then(r => r.json());
    const [lamp, park, props, signs] = await Promise.all([b('lamps.bin'), b('parked.bin'), j('props.json'), j('signs.json')]), w = this.w;
    const grid = (n, get) => { const g = new Map(); for (let i = 0; i < n; i++) { const e = get(i); if (w.blocks(e[0], e[1])) continue; const k = key(e[0], e[1]); let l = g.get(k); if (!l) g.set(k, l = []); l.push(e); } return g; };
    this.lamps = grid(lamp.length / 3, i => [lamp[i * 3] / 2, lamp[i * 3 + 1] / 2, lamp[i * 3 + 2] === 32767 ? (i * 2.4) % 6.28 : lamp[i * 3 + 2] / 1000]);
    this.parked = grid(park.length / 3, i => [park[i * 3] / 2, park[i * 3 + 1] / 2, (park[i * 3 + 2] >> 1) / 1000, park[i * 3 + 2] & 1, i]); w.parkCells = new Set(); for (let i = 0; i < park.length; i += 3) w.parkCells.add(w.cellIndex(park[i] / 2, park[i + 1] / 2));
    const g5 = l => grid(l.length, i => [l[i][0] / 5, l[i][1] / 5, l[i][2]]); this.signal = g5(props.signal); this.bus = g5(props.bus);
    const mk = (geo, n, sh) => { const m = new T.InstancedMesh(geo, this.mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = !!sh; this.scene.add(m); return m; };
    this.sets = [[mk(lampGeo(), 1400), this.lamps, 380], [mk(w.cars.geometry, 5200, 1), this.parked, 270], [mk(signalGeo(), 80), this.signal, 450], [mk(busGeo(), 200, 1), this.bus, 420]];
    // 송전탑과 전선
    const tw = props.tower.map(t => { const x = t[0] / 5, z = t[1] / 5; return { x, z, y: w.ground(x, z), a: 0 }; }), wire = []; this.towers = tw;
    for (const l of props.line) { const pts = []; for (let i = 0; i < l.length; i += 2) { const x = l[i] / 5, z = l[i + 1] / 5, t = tw.find(t => Math.hypot(t.x - x, t.z - z) < 12); if (t) pts.push(t); }
      pts.forEach((t, i) => { const a = pts[Math.max(0, i - 1)], b2 = pts[Math.min(pts.length - 1, i + 1)]; t.a = Math.atan2(b2.x - a.x, b2.z - a.z); });
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], c = pts[i], len = Math.hypot(a.x - c.x, a.z - c.z); if (len > 900 || len < 5) continue; for (const [h, o] of [[25.2, 6.5], [30.2, 7.5], [35.2, 6]]) for (const s of [1, -1]) { let prev; for (let q = 0; q <= 10; q++) { const f = q / 10, at = [a.x + (c.x - a.x) * f + Math.cos(a.a + (c.a - a.a) * 0) * o * s * (1 - f) + Math.cos(c.a) * o * s * f, a.y + (c.y - a.y) * f + h - len * .1 * f * (1 - f), a.z + (c.z - a.z) * f - Math.sin(a.a) * o * s * (1 - f) - Math.sin(c.a) * o * s * f]; if (prev) wire.push(...prev, ...at); prev = at; } } } }
    const tm = new T.InstancedMesh(towerGeo(), this.mat, tw.length); tw.forEach((t, i) => { Q.setFromAxisAngle(UP, t.a); tm.setMatrixAt(i, M.compose(P.set(t.x, t.y, t.z), Q, E)); }); tm.frustumCulled = false; this.scene.add(tm);
    const wg = new T.BufferGeometry(); wg.setAttribute('position', new T.Float32BufferAttribute(wire, 3)); const wl = new T.LineSegments(wg, new T.LineBasicMaterial({ color: 0x2b2f33, transparent: true, opacity: .6 })); wl.frustumCulled = false; this.scene.add(wl);
    // 밤: 가로등 불빛
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 1, 32, 32, 32); r.addColorStop(0, 'rgba(255,214,150,1)'); r.addColorStop(.25, 'rgba(255,190,110,.42)'); r.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const glow = new T.CanvasTexture(c);
    this.pts = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ map: glow, size: 5, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); this.pts.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(9000 * 3), 3)); this.pts.frustumCulled = false;
    const dg = new T.PlaneGeometry(22, 22); dg.rotateX(-Math.PI / 2); this.pool = new T.InstancedMesh(dg, new T.MeshBasicMaterial({ map: glow, transparent: true, opacity: .5, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 }), 1400); this.pool.frustumCulled = false; this.scene.add(this.pts, this.pool);
    this.signCells = new Map(); for (const s of signs) { const k = Math.floor(s[0] / 5 / 256) * 4096 + Math.floor(s[1] / 5 / 256); let l = this.signCells.get(k); if (!l) this.signCells.set(k, l = []); l.push(s); }
    this.stadium();
  }
  near(grid, p, R, f) { const r = Math.ceil(R / S), a = Math.floor(p.x / S), b = Math.floor(p.z / S); for (let i = a - r; i <= a + r; i++) for (let j = b - r; j <= b + r; j++) for (const e of grid.get(i * 4096 + j) || []) if ((e[0] - p.x) ** 2 + (e[1] - p.z) ** 2 < R * R) f(e); }
  update(p, scale, night) {
    if (!this.sets) return; this.signUpdate(p, scale, night);
    if (this.last && Math.hypot(p.x - this.last.x, p.z - this.last.z) < 45 && this.ln === night && this.ls === scale) return; this.last = { x: p.x, z: p.z }; this.ln = night; this.ls = scale; const w = this.w, col = new T.Color();
    this.sets.forEach(([m, grid, R], si) => { let n = 0; const cap = m.instanceMatrix.count; this.near(grid, p, R * scale, e => { if (n >= cap) return; if (si === 1 && !e[3] && (e[4] * 7) % 3) return; const y = e.y ??= w.ground(e[0], e[1]); Q.setFromAxisAngle(UP, e[2]); m.setMatrixAt(n, M.compose(P.set(e[0], y, e[1]), Q, E)); if (si === 1) m.setColorAt(n, col.set(CARC[(e[4] * 31 >> 2) % CARC.length])); n++; }); m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    const on = night > .3; this.pts.visible = this.pool.visible = on; if (!on) return; const a = this.pts.geometry.attributes.position; let n = 0, k = 0;
    this.near(this.lamps, p, 1500 * scale, e => { const y = e.y ??= w.ground(e[0], e[1]), x = e[0] + Math.sin(e[2]) * 2.3, z = e[1] + Math.cos(e[2]) * 2.3; if (n < 9000) a.setXYZ(n++, x, y + 8.4, z); if (k < 1400 && (e[0] - p.x) ** 2 + (e[1] - p.z) ** 2 < 144400) this.pool.setMatrixAt(k++, M.makeTranslation(x, w.ground(x, z) + .35, z)); });
    this.pts.geometry.setDrawRange(0, n); a.needsUpdate = true; this.pool.count = k; this.pool.instanceMatrix.needsUpdate = true;
  }
  // ---- 간판
  signUpdate(p, scale, night) {
    const R = 420 * scale, live = new Set(); let made = 0;
    for (let i = Math.floor((p.x - R) / 256); i <= Math.floor((p.x + R) / 256); i++) for (let j = Math.floor((p.z - R) / 256); j <= Math.floor((p.z + R) / 256); j++) { const k = i * 4096 + j, l = this.signCells.get(k); if (!l) continue; live.add(k); if (!this.signs.has(k) && !made++) this.signs.set(k, this.makeSigns(l)); }
    for (const [k, ms] of this.signs) if (!live.has(k)) { for (const m of ms) { this.scene.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); } this.signs.delete(k); } else for (const m of ms) m.material.emissiveIntensity = night * .8;
  }
  makeSigns(list) { list = list.filter(s => !this.w.rooms.onDoor(s[0] / 5, s[2] / 5, s[1] / 5));
    const out = [], N = 64; for (let o = 0; o < list.length; o += N) {
      const part = list.slice(o, o + N), rows = Math.ceil(part.length / 4), hgt = Math.max(64, 2 ** Math.ceil(Math.log2(rows * 64))), c = document.createElement('canvas'); c.width = 1024; c.height = hgt; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; const pos = [], nor = [], uv = [], ix = [];
      part.forEach((s, i) => {
        const cx = i % 4 * 256, cy = (i >> 2) * 64, h = [...s[5]].reduce((a, q) => a * 31 + q.charCodeAt(0) | 0, 7) >>> 0, [bg, fg] = SIGNC[h % SIGNC.length]; g.fillStyle = bg; g.fillRect(cx, cy, 256, 64); g.fillStyle = fg; g.font = `800 40px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif`; const wd = g.measureText(s[5]).width; g.save(); g.translate(cx + 128, cy + 34); g.scale(Math.min(1, 236 / wd), 1); g.fillText(s[5], 0, 0); g.restore();
        const x = s[0] / 5, z = s[1] / 5, y = s[2] / 5, a = s[3] / 100, w = Math.min(s[4] / 10, Math.max(2.6, wd / 40 * 1.05)) / 2, q = w > 2.2 ? .62 : .5, dx = Math.cos(a) * w, dz = -Math.sin(a) * w, nx = Math.sin(a), nz = Math.cos(a), v = pos.length / 3;
        pos.push(x - dx, y - q, z - dz, x + dx, y - q, z + dz, x + dx, y + q, z + dz, x - dx, y + q, z - dz); for (let k = 0; k < 4; k++) nor.push(nx, 0, nz); const u0 = cx / 1024 + .001, u1 = (cx + 256) / 1024 - .001, v1 = 1 - cy / hgt, v0 = 1 - (cy + 64) / hgt; uv.push(u0, v0, u1, v0, u1, v1, u0, v1); ix.push(v, v + 1, v + 2, v, v + 2, v + 3);
      });
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; const b = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); b.setIndex(ix);
      const m = new T.Mesh(b, new T.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0, side: T.DoubleSide })); this.scene.add(m); out.push(m);
    } return out;
  }
  // ---- 수원월드컵경기장 관중석과 잔디
  stadium() {
    const X = -5305, Z = 6498, y = this.w.ground(X, Z), k = new Kit(), p = [], c = [], ix = [], N = 144, prof = [[50, 70, .6], [53, 73, 2], [68, 92, 13], [70, 94, 13.5], [82, 108, 24], [85, 111, 24], [87, 113, 0]], cols = [0xcfd2d2, 0x2a62b8, 0x2a62b8, 0xd0d3d3, 0x3f86c9, 0xd9dcdc, 0xb9bdbd];
    for (let i = 0; i < prof.length; i++) for (let a = 0; a < N; a++) { const t = a / N * 6.2832, s = Math.sin(t), q = Math.cos(t), e = .72, x = Math.sign(q) * Math.abs(q) ** e * prof[i][0], z = Math.sign(s) * Math.abs(s) ** e * prof[i][1]; p.push(x, prof[i][2], z); const o = new T.Color(a % 12 === 0 && i < 5 ? 0xd9dcdc : cols[i]); c.push(o.r, o.g, o.b); }
    for (let i = 0; i + 1 < prof.length; i++) for (let a = 0; a < N; a++) { const b = (a + 1) % N, q = i * N; ix.push(q + a, q + a + N, q + b, q + b, q + a + N, q + b + N); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); const bowl = new T.Mesh(g, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })); bowl.castShadow = bowl.receiveShadow = true;
    const cv = document.createElement('canvas'); cv.width = 272; cv.height = 420; const d = cv.getContext('2d'); for (let i = 0; i < 14; i++) { d.fillStyle = i % 2 ? '#4f8f3a' : '#5a9b42'; d.fillRect(0, i * 30, 272, 30); } d.strokeStyle = '#fff'; d.lineWidth = 2; d.strokeRect(6, 6, 260, 408); d.beginPath(); d.moveTo(6, 210); d.lineTo(266, 210); d.stroke(); d.beginPath(); d.arc(136, 210, 36, 0, 7); d.stroke(); d.strokeRect(56, 6, 160, 64); d.strokeRect(56, 350, 160, 64);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; const pg = new T.PlaneGeometry(76, 118); pg.rotateX(-Math.PI / 2); const pitch = new T.Mesh(pg, new T.MeshLambertMaterial({ map: t })); pitch.position.y = .9; const bg = new T.CircleGeometry(1, 48); bg.rotateX(-Math.PI / 2); bg.scale(56, 1, 77); const base = new T.Mesh(bg, new T.MeshLambertMaterial({ color: 0x8c4a3c })); base.position.y = .7;
    const G = new T.Group(); G.add(bowl, pitch, base); G.position.set(X, y, Z); this.scene.add(G); this.st = { X, Z, y };
  }
  hit(x, y, z, r) {
    for (const e of this.lamps?.get(key(x, z)) || []) { if (Math.abs(e[0] - x) < .35 + r * .6 && Math.abs(e[1] - z) < .35 + r * .6 && y - (e.y ??= this.w.ground(e[0], e[1])) < 8.7) return 'lamp'; }
    for (const t of this.towers || []) if (Math.abs(t.x - x) < 9 && Math.abs(t.z - z) < 9) { const h = y - t.y; if (h < 40 && Math.hypot(t.x - x, t.z - z) < 3.6 * (1 - h / 46) + r * .6 || h > 26 && h < 38 && Math.abs((x - t.x) * Math.cos(t.a) - (z - t.z) * Math.sin(t.a)) < 7 && Math.abs((x - t.x) * Math.sin(t.a) + (z - t.z) * Math.cos(t.a)) < .8 + r * .5) return 'tower'; }
    const s = this.st; if (s) { const q = (Math.abs(x - s.X) / 87) ** 2.8 + (Math.abs(z - s.Z) / 113) ** 2.8; if (q < 1) { const i = (Math.abs(x - s.X) / 53) ** 2.8 + (Math.abs(z - s.Z) / 73) ** 2.8; if (i > 1) { const f = (q ** .357 - .63) / .37; if (y - s.y < Math.max(2, f * 25)) return 'building'; } } } return null;
  }
}
const CARC = [0xf4f4f2, 0xffffff, 0xe9e9e6, 0x17191c, 0x22252a, 0x5d6268, 0x8f959b, 0xb8bcc0, 0x8f2020, 0x23406f, 0xf0efe9, 0x2c2f34];
const SIGNC = [['#fff', '#c2241c'], ['#c2241c', '#fff'], ['#fff', '#1c3f8f'], ['#1d4fa3', '#fff'], ['#f6f3ea', '#23262b'], ['#23262b', '#f6f3ea'], ['#0c7a4b', '#fff'], ['#ffd12e', '#26211a'], ['#fff', '#0c6b43'], ['#5a3a22', '#f8ecd8'], ['#fff', '#e06a12'], ['#e06a12', '#fff']];
