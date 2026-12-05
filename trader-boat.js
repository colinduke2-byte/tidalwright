// A small two-masted trading ketch for the sails you meet between the islands (town.js).
// One lofted hull (sheer, tumblehome-free topsides, stripe, antifouling, wet line, planked deck, deckhouse), two cambered
// sails and a jib, each sail on its own pivot so it can swing to leeward, and a lantern pair that glows at night.
// Local frame: +z is forward, +y up, the waterline is y = 0, the boat is about 11.6 m long.
import * as THREE from 'three';
import * as S from './shore.js';

const V3 = THREE.Vector3, C = (h) => new THREE.Color(h);
export const TRADER = { len: 11.6, zBow: 6.0, zStern: -5.6, beam: 2.1 };

/** Concatenate vertex-coloured geometries (indexed or not) into one, so a ship costs few draw calls. */
function mergeGeos(list) {
  const pos = [], col = [], nor = [], idx = []; let off = 0;
  for (const g of list) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) { for (const [arr, name] of [[pos, 'position'], [col, 'color'], [nor, 'normal']]) { const a = g.attributes[name]; arr.push(a.getX(i), a.getY(i), a.getZ(i)); } }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < n; i++) idx.push(off + i);
    off += n; g.dispose();
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); m.setIndex(idx);
  return m;
}

// Half-beam, sheer height and depth at u = 0 (transom) .. 1 (stem).
const half = (u) => TRADER.beam * (u < 0.4 ? 0.8 + 0.2 * Math.sin(Math.PI / 2 * u / 0.4) : Math.pow(Math.max(0.0, Math.cos(Math.PI / 2 * (u - 0.4) / 0.6)), 0.75)) + 0.02;
const sheer = (u) => 0.92 + 0.62 * u * u * u + 0.2 * (1 - u) * (1 - u);
const depth = (u) => 0.62 * Math.sin(Math.PI * (0.06 + 0.9 * u)) ** 0.7 + 0.12;

function hullGeometry(col) {
  const N = 14, b = new S.Builder(3), pos = [], clr = [];
  // cross-section rows from the sheer down to the keel; each row pair has one colour (topsides, stripe, topsides, wet line, antifouling)
  const rows = (u) => { const w = half(u), t = sheer(u), d = depth(u); return [[w * 1.0, t], [w * 1.03, t - 0.2], [w * 1.03, t - 0.38], [w * 0.97, 0.04], [w * 0.9, -0.12], [w * 0.66, -d * 0.62], [0.0, -d]]; };
  const cols = [col.top, col.stripe, col.top, col.wet, col.bottom, col.bottom];
  const st = []; for (let i = 0; i <= N; i++) { const u = i / N; st.push({ z: TRADER.zStern + (TRADER.zBow - TRADER.zStern) * u, r: rows(u) }); }
  const quad = (a, c, d, e, k) => { for (const v of [a, d, c, c, d, e]) { pos.push(v.x, v.y, v.z); clr.push(k.r, k.g, k.b); } };
  const P = (s, j, sx) => new V3(sx * s.r[j][0], s.r[j][1], s.z);
  for (let i = 0; i < N; i++) for (let j = 0; j < 6; j++) for (const sx of [1, -1]) {
    const A = st[i], B = st[i + 1], a = P(A, j, sx), c = P(A, j + 1, sx), d = P(B, j, sx), e = P(B, j + 1, sx);
    if (sx > 0) quad(a, c, d, e, cols[j]); else quad(a, d, c, e, cols[j]);
  }
  // transom
  for (let j = 0; j < 6; j++) { const s = st[0], a = P(s, j, 1), c = P(s, j + 1, 1), d = P(s, j, -1), e = P(s, j + 1, -1); quad(a, d, c, e, cols[j]); }
  // deck: planks of two tones, a little inboard of the sheer
  for (let i = 0; i < N; i++) {
    const A = st[i], B = st[i + 1], ya = A.r[0][1] - 0.04, yb = B.r[0][1] - 0.04, wa = A.r[0][0] * 0.94, wb = B.r[0][0] * 0.94;
    for (const [x0, x1, k] of [[-1, -0.12, col.deck], [-0.12, 0.12, col.deck2], [0.12, 1, col.deck]]) {
      quad(new V3(x0 * wa, ya, A.z), new V3(x1 * wa, ya, A.z), new V3(x0 * wb, yb, B.z), new V3(x1 * wb, yb, B.z), (i % 2 ? k : k.clone().multiplyScalar(0.94)));
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); g.computeVertexNormals();
  // bulwark cap rail along the sheer, deckhouse, hatch, tiller, bowsprit
  for (const sx of [1, -1]) for (let i = 0; i < N; i++) {
    const A = st[i], B = st[i + 1], ax = sx * A.r[0][0], bx = sx * B.r[0][0], ya = A.r[0][1], yb = B.r[0][1];
    const dz = B.z - A.z, len = Math.hypot(bx - ax, dz), ang = Math.atan2(bx - ax, dz), pit = -Math.atan2(yb - ya, len);
    b.add(S.unitBox, S.mat((ax + bx) / 2, (ya + yb) / 2 + 0.08, (A.z + B.z) / 2, pit, ang, 0, 0.09, 0.17, len + 0.04), col.rail);
  }
  b.add(S.unitBox, S.mat(0, sheer(0.5) + 0.34, -0.9, 0, 0, 0, 1.5, 0.6, 2.6), col.house);
  b.add(S.unitBox, S.mat(0, sheer(0.5) + 0.68, -0.9, 0, 0, 0, 1.64, 0.07, 2.76), col.rail);
  for (const sx of [1, -1]) for (const z of [-0.2, -1.2, -2.0]) b.add(S.unitBox, S.mat(sx * 0.76, sheer(0.5) + 0.38, z, 0, 0, 0, 0.03, 0.2, 0.45), col.glass);
  b.add(S.unitBox, S.mat(0, sheer(0.62) + 0.1, 2.3, 0, 0, 0, 0.9, 0.2, 1.0), col.rail);
  b.add(S.unitBox, S.mat(0, sheer(0.0) + 0.3, -4.6, 0, 0, 0, 0.1, 0.1, 1.1), col.rail);
  b.add(S.unitCyl, S.mat(0, sheer(1) + 0.02, TRADER.zBow - 0.3, 1.38, 0, 0, 0.09, 2.4, 0.09), col.mast);
  return { hull: g, fit: b.geometry(false) };
}

// A cambered triangular or quadrilateral sail in the plane x = 0 (bulge toward -x), points (y, z) tack, head, peak, clew.
function sailGeometry(pts, camber, rows, colA, colB) {
  const [tack, head, clew] = pts, cols = 6, pos = [], idx = [], colr = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const s = r / rows, t = c / cols;                              // s up the luff, t along the foot toward the clew
    const luffY = tack[0] + (head[0] - tack[0]) * s, luffZ = tack[1] + (head[1] - tack[1]) * s;
    const leechY = clew[0] + (head[0] - clew[0]) * s, leechZ = clew[1] + (head[1] - clew[1]) * s;
    const y = luffY + (leechY - luffY) * t, z = luffZ + (leechZ - luffZ) * t;
    const x = -camber * Math.sin(Math.PI * Math.min(1, s * 0.9 + 0.1)) * Math.sin(Math.PI * t) * (1 - 0.35 * s);
    pos.push(x, y, z); const k = (r % 2 ? colA : colB); colr.push(k.r, k.g, k.b);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b2 = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, b2, d, b2, e, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Build one ketch: { root, pivots: [{ g, z }], hull, lamps } in the colours of the ship (canvas and hull as hex strings). */
export function buildTrader(canvasHex, hullHex, seed = 1) {
  const hullC = C(hullHex), cv = C(canvasHex);
  const col = {
    top: hullC.clone(), stripe: C('#e9dcb8'), wet: hullC.clone().multiplyScalar(0.55).lerp(C('#f4f1e8'), 0.35), bottom: C('#3a2b25'),
    deck: C('#a98657'), deck2: C('#977547'), rail: C('#5a3d27'), house: C('#d9cfb8'), glass: C('#35505a'), mast: C('#6b4c32'),
  };
  const root = new THREE.Group(); root.name = 'trader';
  const HG = hullGeometry(col);
  const rig = new S.Builder(seed);
  const masts = [{ z: 1.7, h: 8.4 }, { z: -2.9, h: 7.2 }];
  for (const m of masts) rig.add(S.unitCyl, S.mat(0, sheer(0.5), m.z, 0, 0, 0, 0.075, m.h, 0.075), col.mast);
  const hull = new THREE.Mesh(mergeGeos([HG.hull, HG.fit, rig.geometry(false)]), S.mats().solid2); hull.castShadow = false; hull.receiveShadow = false; root.add(hull);
  const canvas = cv.clone().multiplyScalar(0.97), seam = cv.clone().multiplyScalar(0.88);
  const pivots = [];
  const sails = [[masts[0], 0.55, -3.2], [masts[1], 0.5, -2.6]];
  for (const [m, camb, aft] of sails) {
    const g = new THREE.Group(); g.position.set(0, sheer(0.5), m.z);
    const bm = new S.Builder(seed + 5); bm.add(S.unitCyl, S.mat(0, 1.2, 0, -Math.PI / 2, 0, 0, 0.05, Math.abs(aft), 0.05), col.mast);   // the boom (unitCyl runs +y: tipped to run aft)
    const sm = new THREE.Mesh(mergeGeos([sailGeometry([[1.2, 0.0], [m.h - 0.5, 0.0], [1.2, aft]], camb, 7, canvas, seam), bm.geometry(false)]), S.mats().solid2); sm.castShadow = false; g.add(sm);
    root.add(g); pivots.push({ g, z: m.z });
  }
  // jib: its own pivot at the stem end of the forestay
  { const g = new THREE.Group(); g.position.set(0, sheer(0.5), 5.3);
    const jm = new THREE.Mesh(sailGeometry([[1.5, 0.0], [7.4, -3.0], [1.5, -2.6]], 0.4, 6, canvas, seam), S.mats().solid2); jm.castShadow = false; g.add(jm); root.add(g); pivots.push({ g, z: 5.3, jib: true }); }
  // lanterns: masthead and stern, dark by day and warm at night
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x120d08, toneMapped: false });
  const lb = [];
  for (const [x, y, z] of [[0, sheer(0.5) + masts[0].h + 0.2, masts[0].z], [0, sheer(0.0) + 0.9, -5.0], [0.9, sheer(0.5) + 0.5, 2.4], [-0.9, sheer(0.5) + 0.5, 2.4]]) lb.push(new THREE.SphereGeometry(0.11, 6, 5).translate(x, y, z));
  const lg = new THREE.BufferGeometry(); { const pp = [], ii = []; let o = 0; for (const g of lb) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) pp.push(p.getX(i), p.getY(i), p.getZ(i)); for (let i = 0; i < g.index.count; i++) ii.push(g.index.getX(i) + o); o += p.count; g.dispose(); } lg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); lg.setIndex(ii); }
  const lamps = new THREE.Mesh(lg, lampMat); lamps.castShadow = false; root.add(lamps);
  return { root, pivots, lampMat, hull };
}

/** Swing the sails for a wind off the bow (twa, rad, + = from port) and heel; returns nothing. */
export function trimTrader(T, twa, wind, night) {
  const A = Math.abs(twa), side = twa >= 0 ? 1 : -1;
  const ang = A < 0.7 ? 0.04 : Math.min(1.3, 0.12 + (A - 0.7) * 0.5);   // close-hauled: sheeted in; running: swung right out
  for (const p of T.pivots) {
    const a = p.jib ? Math.min(1.1, ang * 1.3) : ang;
    p.g.rotation.y = side * a; p.g.scale.x = side;
  }
  T.lampMat.color.setRGB(0.07 + 1.9 * night, 0.05 + 1.35 * night, 0.03 + 0.55 * night);
}
