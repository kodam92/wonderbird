// 땅 그림(위성사진 + 도로 + 차선 + 물 + 운동장)을 1024 m 칸마다 그려 주는 작업자
const W = 14336, H = 18432, CH = 1024, NX = 14, NZ = 18, PAD = 24;
const ROAD_W = [15, 12, 14, 12, 9, 6.5, 4.5, 2.2, 1.6, 3, 5, 3.5];
let sat, roads, polys, bld, cross, park, crossIdx, parkIdx, roadIdx, polyIdx;

function index(items, coordsOf, scale) {
  const idx = Array.from({ length: NX * NZ }, () => []);
  items.forEach((it, n) => {
    const c = coordsOf(it); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < c.length; i += 2) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); z0 = Math.min(z0, c[i + 1]); z1 = Math.max(z1, c[i + 1]); }
    const f = (v, h) => Math.floor((v / scale + h) / CH);
    const i0 = Math.max(0, f(x0 - PAD * scale, W / 2)), i1 = Math.min(NX - 1, f(x1 + PAD * scale, W / 2));
    const j0 = Math.max(0, f(z0 - PAD * scale, H / 2)), j1 = Math.min(NZ - 1, f(z1 + PAD * scale, H / 2));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) idx[j * NX + i].push(n);
  });
  return idx;
}

async function init(base) {
  const [img, map, b, props, pk] = await Promise.all([
    fetch(base + 'ground.jpg').then(r => r.blob()).then(createImageBitmap),
    fetch(base + 'map.json').then(r => r.json()),
    fetch(base + 'buildings.bin').then(r => r.arrayBuffer()), fetch(base + 'props.json').then(r => r.json()), fetch(base + 'parked.bin').then(r => r.arrayBuffer())]);
  sat = neutral(img); cross = props.cross; park = new Int16Array(pk); crossIdx = index(cross, c => c, 5); parkIdx = Array.from({ length: NX * NZ }, () => []); for (let i = 0; i < park.length; i += 3) { const a = Math.floor((park[i] / 2 + W / 2) / CH), c = Math.floor((park[i + 1] / 2 + H / 2) / CH); if (a >= 0 && c >= 0 && a < NX && c < NZ) parkIdx[c * NX + a].push(i); } roads = map.roads; polys = map.polys; bld = new DataView(b);
  roads.sort((a, b) => order(a[0]) - order(b[0]));
  roadIdx = index(roads, r => r[2], 5); polyIdx = index(polys, p => p[1], 5);
}
// 10 m 해상도 위성사진의 하얀 지붕 얼룩을 눌러 포장면·흙·풀 색으로 정리한다
function neutral(img) {
  const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const r = p[i], G = p[i + 1], b = p[i + 2], l = (r + G + b) / 3, green = Math.min(1, Math.max(0, (G - Math.max(r, b)) / 14)), soil = Math.min(1, Math.max(0, (r - b - 28) / 40)), k = (1 - green) * (1 - soil * .6) * .8, t = 118 + (l - 130) * .16; p[i] += (t * 1.0 - r) * k; p[i + 1] += (t - G) * k; p[i + 2] += (t * .97 - b) * k; }
  g.putImageData(d, 0, 0); return c;
}
const order = c => c === 11 ? -1 : 20 - c;

function trace(g, c) { g.moveTo(c[0] / 5, c[1] / 5); for (let i = 2; i < c.length; i += 2) g.lineTo(c[i] / 5, c[i + 1] / 5); }

function noise(g, px) { // 가까이서 봤을 때 매끈해 보이지 않게 하는 잔무늬
  const n = new OffscreenCanvas(512, 512), q = n.getContext('2d'), d = q.createImageData(512, 512);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 22; }
  q.putImageData(d, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, px, px); g.globalCompositeOperation = 'source-over';
}

let pv0; function paver() { // 보도블록 무늬 (50px = 1m)
  if (pv0) return pv0; pv0 = new OffscreenCanvas(100, 100); const g = pv0.getContext('2d'); g.fillStyle = '#8f8a81'; g.fillRect(0, 0, 100, 100);
  for (let j = 0; j < 10; j++) for (let i = -1; i < 5; i++) { const v = 146 + Math.random() * 26; g.fillStyle = `rgb(${v + 6},${v},${v - 8})`; g.fillRect((i + (j % 2) * .5) * 20, j * 10, 19, 9); } return pv0;
}
function draw(i, j, px) {
  const cv = new OffscreenCanvas(px, px), g = cv.getContext('2d'), s = px / CH, x0 = i * CH - W / 2, z0 = j * CH - H / 2, k = j * NX + i;
  g.imageSmoothingQuality = 'high'; g.drawImage(sat, i * 128, j * 128, 128, 128, 0, 0, px, px);
  g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s); g.lineJoin = 'round'; g.lineCap = 'butt';
  const fill = ['', 'rgba(150,120,84,.75)', 'rgba(176,112,84,.7)', 'rgba(104,150,66,.6)', 'rgba(140,184,92,.85)', 'rgba(226,212,170,.9)', 'rgba(98,130,66,.4)', '#2c5358', 'rgba(182,176,166,.7)', 'rgba(140,140,86,.35)', 'rgba(110,140,80,.4)', 'rgba(96,118,66,.5)', 'rgba(98,128,62,.42)'];
  for (const n of polyIdx[k]) {
    const p = polys[n]; g.beginPath(); for (let r = 1; r < p.length; r++) { trace(g, p[r]); g.closePath(); }
    g.fillStyle = fill[p[0]]; g.fill('evenodd');
    if (p[0] === 7) { g.strokeStyle = 'rgba(150,146,120,.55)'; g.lineWidth = 2; g.stroke(); }
    if (p[0] === 1) { g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = .5; g.stroke(); }
  }
  // 건물 둘레 그늘과 마당 포장
  const feet = [];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
    let o = NX * NZ * 8 + bld.getUint32((b * NX + a) * 8, true); const cnt = bld.getUint32((b * NX + a) * 8 + 4, true);
    const cx = (a + .5) * CH - W / 2, cz = (b + .5) * CH - H / 2;
    for (let n = 0; n < cnt; n++) {
      const nv = bld.getUint8(o + 1), pts = [];
      for (let v = 0; v < nv; v++) pts.push(cx + bld.getInt16(o + 12 + v * 4, true) / 20, cz + bld.getInt16(o + 14 + v * 4, true) / 20);
      if (di === 0 && dj === 0 || Math.abs(pts[0] - cx - di * -CH) < CH * 2 && pts[0] > x0 - 40 && pts[0] < x0 + CH + 40 && pts[1] > z0 - 40 && pts[1] < z0 + CH + 40) feet.push(pts);
      o += 12 + nv * 4;
    }
  }
  const fp = new Path2D();
  for (const p of feet) { fp.moveTo(p[0], p[1]); for (let v = 2; v < p.length; v += 2) fp.lineTo(p[v], p[v + 1]); fp.closePath(); }
  g.strokeStyle = 'rgba(150,147,140,.62)'; g.lineWidth = 7; g.stroke(fp);
  g.strokeStyle = 'rgba(20,24,30,.16)'; g.lineWidth = 5; g.stroke(fp); g.lineWidth = 2; g.stroke(fp);
  g.fillStyle = '#6b675f'; g.fill(fp);
  // 도로: 보도 → 아스팔트 → 차선
  const rs = roadIdx[k].map(n => roads[n]).filter(r => !r[1]);
  const path = new Map(); for (const r of rs) { let p = path.get(r[0]); if (!p) path.set(r[0], p = new Path2D()); trace(p, r[2]); }
  g.lineCap = 'round';
  const st = (c, w, col, dash) => { const p = path.get(c); if (!p) return; g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(p); };
  st(11, 3.5, '#48686a');
  const pave = s >= 1.5 ? g.createPattern(paver(), 'repeat') : 'rgba(168,162,152,.75)'; pave.setTransform?.(new DOMMatrix().scale(.02));
  for (const c of [5, 4, 3, 2]) st(c, ROAD_W[c] + 4.5, pave);
  st(1, ROAD_W[1] + 2, 'rgba(150,146,138,.8)'); st(0, ROAD_W[0] + 2, 'rgba(150,146,138,.8)');
  st(8, 1.6, 'rgba(170,146,108,.8)'); st(7, 2.2, 'rgba(178,164,150,.85)'); st(9, 3, 'rgba(150,84,70,.85)');
  const asphalt = { 6: '#77756f', 5: '#6a6966', 4: '#5e5e5e', 3: '#585959', 2: '#545556', 1: '#505253', 0: '#4f5152' };
  for (const c of [6, 5, 4, 3, 2, 1, 0]) st(c, ROAD_W[c], asphalt[c]);
  st(10, 5, '#7d7468'); if (s >= 1) { st(10, 3, '#5c544c', [.6, 1.2]); st(10, .35, '#b9b4ab'); }
  if (s >= .5) {
    g.lineCap = 'butt';
    const lanes = (c, n) => { // 흰 점선 차선: 넓은 선 위에 좁은 아스팔트를 겹쳐 양쪽 줄만 남긴다
      const lw = (ROAD_W[c] - 1) / n;
      for (let q = n; q > 0; q -= 2) {
        const off = q * lw, edge = q === n;
        st(c, off + .3, edge ? 'rgba(232,232,226,.85)' : 'rgba(228,228,222,.8)', edge ? null : [4, 6]); st(c, off - .3, asphalt[c]);
      }
      if (n % 2 === 0) st(c, .3, 'rgba(228,228,222,.8)', [4, 6]);
    };
    lanes(0, 4); lanes(1, 3); lanes(2, 4); lanes(3, 3);
    st(4, .3, '#d9a93c'); st(5, .2, 'rgba(226,190,90,.6)');
    g.setLineDash([]); g.strokeStyle = 'rgba(238,238,232,.92)'; g.lineWidth = 4.2; g.setLineDash([.55, .6]); // 횡단보도
    for (const n of crossIdx[k]) { g.beginPath(); trace(g, cross[n]); g.stroke(); } g.setLineDash([]);
    g.lineWidth = .14; g.strokeStyle = 'rgba(235,235,228,.75)'; // 주차 칸
    const pv = new Path2D(), ps = new Path2D(); for (const n of parkIdx[k]) { const x = park[n] / 2, z = park[n + 1] / 2, a = (park[n + 2] >> 1) / 1000, c = Math.cos(a), q = Math.sin(a), pt = (u, v) => [x + u * c + v * q, z - u * q + v * c]; const P = [pt(-1.28, 2.6), pt(-1.28, -2.6), pt(1.28, -2.6), pt(1.28, 2.6)]; pv.moveTo(...P[0]); for (const t of P.slice(1)) pv.lineTo(...t); pv.closePath(); }
    g.fillStyle = 'rgba(98,97,94,.8)'; g.fill(pv); if (s >= 1) g.stroke(pv);
  }
  if (px >= 1024) noise(g, px);
  return cv.transferToImageBitmap();
}

onmessage = async e => {
  const m = e.data;
  if (m.init) { await init(m.init); postMessage({ ready: 1 }); return; }
  const bmp = draw(m.i, m.j, m.px); postMessage({ i: m.i, j: m.j, px: m.px, bmp }, [bmp]);
};
