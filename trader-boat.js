// A small two-masted trading ketch for the sails you meet between the islands (town.js).
// One lofted hull (sheer, tumblehome-free topsides, stripe, antifouling, wet line, planked deck, deckhouse), two cambered
// sails and a jib, each sail on its own pivot so it can swing to leeward, and a lantern pair that glows at night.
// Local frame: +z is forward, +y up, the waterline is y = 0, the boat is about 11.6 m long.
//
// Phase 7 (traders.js): buildFarTrader below is the cheap far version of a real trading ship. It takes the ship builder's
// own numbers for her kind (ship.js RIG[tier]: hull lines, houses, masts, headsails), so the far shape has the hull
// length, mast count and sail plan of the full model that replaces it up close: one draw call (two with her lights), about 700 triangles.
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

// A boat's hull and her swinging sails in one mesh: one draw call in each pass, where the hull and each sail on its pivot were
// a draw call of their own (five a ketch with her lamps in the main pass and the water's mirror). The same idea as the player's
// sails (ship.js makeSailBatch), for vertex-coloured parts. Each part keeps a pivot (an empty Group beside the batch, in the
// same parent) that is swung, flipped and hidden as before; swingSync copies each part, in its pivot's frame, into the batch.
// It is called from the update path (trimTrader, and by the owner after changing a pivot), and once here after building, never
// from a render hook (three uploads the buffers before those run). A part only moves when its pivot did. A hidden part's
// points all go to its pivot, so it draws nothing. A pivot with a mirror in it (scale.x = -1) gets its triangles' winding
// turned, as three turns the front face of a mirrored mesh, so the double-sided cloth is lit the same side as before.
//   fixed: geometry in the parent's frame; parts: [{ g: pivot Group, geo: geometry in the pivot's frame }].
function swingBatch(fixed, parts, material, name) {
  const counts = [fixed, ...parts.map((p) => p.geo)].map((g) => [g.attributes.position.count, g.index ? g.index.count : g.attributes.position.count]);
  const geo = mergeGeos([fixed, ...parts.map((p) => p.geo)]);
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  geo.attributes.position.setUsage(THREE.DynamicDrawUsage); geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  let v0 = counts[0][0], i0 = counts[0][1];
  const B = parts.map((p, k) => {
    const [n, ni] = counts[k + 1], q = { g: p.g, v0, n, i0, ni, pos: P.slice(v0 * 3, (v0 + n) * 3), nor: N.slice(v0 * 3, (v0 + n) * 3), idx: I.slice(i0, i0 + ni), key: new Float64Array(16).fill(NaN), on: null, flip: false };
    v0 += n; i0 += ni; return q;
  });
  // a bounding sphere that holds every part however its pivot turns about the vertical or flips across it
  geo.computeBoundingSphere(); const c = geo.boundingSphere.center; let r = geo.boundingSphere.radius;
  { const box = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(P.subarray(0, counts[0][0] * 3), 3)); box.getCenter(c);
    r = 0; for (let i = 0; i < counts[0][0] * 3; i += 3) r = Math.max(r, Math.hypot(P[i] - c.x, P[i + 1] - c.y, P[i + 2] - c.z));
    for (const q of B) { const g = q.g.position, hz = Math.hypot(g.x - c.x, g.z - c.z);
      for (let i = 0; i < q.pos.length; i += 3) r = Math.max(r, Math.hypot(hz + Math.hypot(q.pos[i], q.pos[i + 2]), g.y + q.pos[i + 1] - c.y)); } }
  geo.boundingSphere.radius = r + 0.05;
  const mesh = new THREE.Mesh(geo, material); mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.raycast = () => {};   // nothing aims at it (the pivots' parts are drawn, never picked)
  mesh.userData.swing = B;
  return mesh;
}
const _swN = new THREE.Matrix3();
/** Copy each swinging part of a batch (swingBatch) whose pivot moved, flipped or was shown or hidden since the last copy. */
export function swingSync(mesh) {
  const B = mesh.userData.swing; if (!B) return;
  const geo = mesh.geometry, P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  let moved = false, turned = false;
  for (const q of B) {
    const g = q.g; if (g.matrixAutoUpdate) g.updateMatrix();
    const e = g.matrix.elements, on = g.visible;
    let same = on === q.on; for (let k = 0; same && k < 16; k++) same = e[k] === q.key[k];
    if (same) continue;
    q.on = on; q.key.set(e); moved = true;
    const a = q.v0 * 3;
    if (!on) { for (let i = 0; i < q.n * 3; i += 3) { P[a + i] = e[12]; P[a + i + 1] = e[13]; P[a + i + 2] = e[14]; } continue; }
    _swN.getNormalMatrix(g.matrix); const m = _swN.elements, L = q.pos, LN = q.nor;
    for (let i = 0; i < q.n * 3; i += 3) {
      const x = L[i], y = L[i + 1], z = L[i + 2], u = LN[i], v = LN[i + 1], w = LN[i + 2], j = a + i;
      P[j] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const nx = m[0] * u + m[3] * v + m[6] * w, ny = m[1] * u + m[4] * v + m[7] * w, nz = m[2] * u + m[5] * v + m[8] * w, l = Math.hypot(nx, ny, nz) || 1;
      N[j] = nx / l; N[j + 1] = ny / l; N[j + 2] = nz / l;
    }
    const flip = g.matrix.determinant() < 0;
    if (flip !== q.flip) {
      q.flip = flip; turned = true;
      for (let t = 0; t < q.ni; t += 3) { I[q.i0 + t] = q.idx[t]; I[q.i0 + t + 1] = q.idx[t + (flip ? 2 : 1)]; I[q.i0 + t + 2] = q.idx[t + (flip ? 1 : 2)]; }
    }
  }
  if (moved) { geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true; }
  if (turned) geo.index.needsUpdate = true;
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

/** Build one ketch: { root, pivots: [{ g, z }], hull, lamps } in the colours of the ship (canvas and hull as hex strings).
 * hull is the one mesh of her hull and sails: after changing a pivot outside trimTrader, call swingSync(hull). */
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
  const canvas = cv.clone().multiplyScalar(0.97), seam = cv.clone().multiplyScalar(0.88);
  const pivots = [], parts = [];
  const sails = [[masts[0], 0.55, -3.2], [masts[1], 0.5, -2.6]];
  for (const [m, camb, aft] of sails) {
    const g = new THREE.Group(); g.position.set(0, sheer(0.5), m.z);
    const bm = new S.Builder(seed + 5); bm.add(S.unitCyl, S.mat(0, 1.2, 0, -Math.PI / 2, 0, 0, 0.05, Math.abs(aft), 0.05), col.mast);   // the boom (unitCyl runs +y: tipped to run aft)
    parts.push({ g, geo: mergeGeos([sailGeometry([[1.2, 0.0], [m.h - 0.5, 0.0], [1.2, aft]], camb, 7, canvas, seam), bm.geometry(false)]) });
    root.add(g); pivots.push({ g, z: m.z });
  }
  // jib: its own pivot at the stem end of the forestay
  { const g = new THREE.Group(); g.position.set(0, sheer(0.5), 5.3);
    parts.push({ g, geo: sailGeometry([[1.5, 0.0], [7.4, -3.0], [1.5, -2.6]], 0.4, 6, canvas, seam) }); root.add(g); pivots.push({ g, z: 5.3, jib: true }); }
  // the hull, her fittings and masts, and the three sails with their booms: one mesh (swingBatch). The pivots stay as empty
  // Groups that trimTrader swings (and a rescue hides, then calls swingSync); swingSync copies them in.
  const hull = swingBatch(mergeGeos([HG.hull, HG.fit, rig.geometry(false)]), parts, S.mats().solid2, 'trader-boat'); root.add(hull); swingSync(hull);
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
  swingSync(T.hull);
  T.lampMat.color.setRGB(0.07 + 1.9 * night, 0.05 + 1.35 * night, 0.03 + 0.55 * night);
}

// Phase 11 (3.4): the ketch met on a voyage (encounters.js, the open-sea table).
/** Becalmed: no wind in her sails, so they hang amidships and slat slowly as she rolls on the swell. t: seconds. */
export function becalmTrader(T, t, night = 0) {
  for (let i = 0; i < T.pivots.length; i++) {
    const p = T.pivots[i], a = 0.07 * Math.sin(t * 0.55 + i * 1.9) + 0.03 * Math.sin(t * 1.3 + i);
    p.g.rotation.y = a; p.g.scale.x = 1;
  }
  swingSync(T.hull);
  T.lampMat.color.setRGB(0.07 + 1.9 * night, 0.05 + 1.35 * night, 0.03 + 0.55 * night);
}
/** A derelict: her sails and booms gone (each pivot hidden, so the batch draws none of them), lamps dark. */
export function dismastTrader(T) {
  for (const p of T.pivots) p.g.visible = false;
  swingSync(T.hull);
  T.lampMat.color.setRGB(0.03, 0.025, 0.02);
}

// ───────────────────────── Phase 7: the far version of a trading ship ─────────────────────────
// Numbers of the far model, in one place.
export const FAR = {
  swing: 0.5,          // rad: how far the baked sails are eased to leeward
  boomLen: 3.5,        // m: the ship builder's unit boom (ship.js BOOM_LEN), times a mast's scale
  peak: 0.95,          // rad: a gaff's angle above the horizontal
  lampR: 0.16,         // m: a far running light (larger than life, so it shows at a few hundred metres)
  glow: [1.0, 0.82, 0.5],   // warm white of the oil lamps and the cabin windows
};
const lerpAt = (Z, Y, z) => { const n = Z.length; if (z <= Z[0]) return Y[0]; for (let i = 1; i < n; i++) if (z <= Z[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return Y[n - 1]; };
let farLampMat = null;
/** The one material of every far ship's lights (their vertex colours times its colour: traders.js sets it by the night). */
export function farLampMaterial() { return farLampMat || (farLampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); }

// A sail as a grid between four corners (tack, throat, peak, clew as Vector3; a triangle has throat === peak), bellied toward -x.
function farSail(pos, clr, idx, c, camber, colA, colB, rows = 4, cols = 4, stripes = 0) {
  const [T, H, P, K] = c, o = pos.length / 3;
  for (let r = 0; r <= rows; r++) for (let q = 0; q <= cols; q++) {
    const s = r / rows, t = q / cols;
    const lx = T.x + (H.x - T.x) * s, ly = T.y + (H.y - T.y) * s, lz = T.z + (H.z - T.z) * s;
    const ex = K.x + (P.x - K.x) * s, ey = K.y + (P.y - K.y) * s, ez = K.z + (P.z - K.z) * s;
    const b = camber * Math.sin(Math.PI * t) * Math.sin(Math.PI * Math.min(1, 0.12 + 0.8 * s));
    pos.push(lx + (ex - lx) * t - b, ly + (ey - ly) * t, lz + (ez - lz) * t);
    const k = stripes ? (r % 2 ? colA : colB) : (q % 2 ? colA : colB); clr.push(k.r, k.g, k.b);
  }
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) { const a = o + r * (cols + 1) + q, b = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
}

/**
 * Build the far version of one trading ship. G: her ship.js RIG entry (lines, houses, masts, heads, sprit, bow).
 * look: { hull, stripe, bottom, canvas } as hex strings. Frame: the ship builder's (+z bow, +x port, the stern at z = -3.3).
 * Returns { root, hull, sails, lamps, triangles }. The sails are baked eased to starboard (-x): flip sails.scale.x for the other tack
 * (or hide sails), then call swingSync(hull): hull is the one mesh of her hull and sails.
 */
export function buildFarTrader(G, look = {}, seed = 1) {
  const L = G.lines, n = L.Z.length, bul = L.bul || 0.07;
  const hullC = C(look.hull || '#6a4a36'), cv = C(look.canvas || '#f1e7d2');
  const col = { top: hullC, stripe: C(look.stripe || '#e9dcb8'), wet: hullC.clone().multiplyScalar(0.55).lerp(C('#f4f1e8'), 0.35), bottom: C(look.bottom || '#3a2b25'),
    deck: C('#a98657'), deck2: C('#977547'), rail: C('#5a3d27'), house: C('#d9cfb8'), mast: C('#6b4c32') };
  const root = new THREE.Group(); root.name = 'trader-far';
  // the hull, lofted through the ship builder's stations (two sub-stations between each pair, so the sheer runs fair)
  const st = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < (i === n - 2 ? 3 : 2); k++) {
    const z = L.Z[i] + (L.Z[i + 1] - L.Z[i]) * k / 2, w = Math.max(0.02, lerpAt(L.Z, L.B, z)), t = lerpAt(L.Z, L.S, z), d = Math.min(-0.02, lerpAt(L.Z, L.K, z));
    st.push({ z, w, t, r: [[w, t], [w * 1.01, t - 0.16], [w * 1.01, t - 0.3], [w * 0.97, 0.05], [w * 0.9, -0.1], [w * 0.6, d * 0.62], [0, d]] });
  }
  const pos = [], clr = [], cols = [col.top, col.stripe, col.top, col.wet, col.bottom, col.bottom];
  const quad = (a, c, d, e, k) => { for (const v of [a, d, c, c, d, e]) { pos.push(v.x, v.y, v.z); clr.push(k.r, k.g, k.b); } };
  const P = (s, j, sx) => new V3(sx * s.r[j][0], s.r[j][1], s.z);
  for (let i = 0; i + 1 < st.length; i++) for (let j = 0; j < 6; j++) for (const sx of [1, -1]) {
    const A = st[i], B = st[i + 1], a = P(A, j, sx), c = P(A, j + 1, sx), d = P(B, j, sx), e = P(B, j + 1, sx);
    if (sx > 0) quad(a, c, d, e, cols[j]); else quad(a, d, c, e, cols[j]);
  }
  for (let j = 0; j < 6; j++) { const s = st[0]; quad(P(s, j, 1), P(s, j, -1), P(s, j + 1, 1), P(s, j + 1, -1), cols[j]); }   // the transom
  for (let i = 0; i + 1 < st.length; i++) {   // the deck, a little below the rail
    const A = st[i], B = st[i + 1], ya = A.t - bul - 0.02, yb = B.t - bul - 0.02, wa = A.w * 0.95, wb = B.w * 0.95;
    quad(new V3(-wa, ya, A.z), new V3(wa, ya, A.z), new V3(-wb, yb, B.z), new V3(wb, yb, B.z), i % 2 ? col.deck : col.deck2);
  }
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); hg.computeVertexNormals();
  const deckY = (z) => lerpAt(L.Z, L.S, z) - bul;
  const b = new S.Builder(seed), lamps = [], glow = new THREE.Color(...FAR.glow);
  const lamp = (x, y, z, c, r = FAR.lampR) => { const g = new THREE.OctahedronGeometry(r, 0).translate(x, y, z), k = []; for (let i = 0; i < g.attributes.position.count; i++) k.push(c.r, c.g, c.b); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); lamps.push(g); };
  const pane = (x, y, z, w, h) => { const g = new THREE.PlaneGeometry(w, h).rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2).translate(x, y, z).toNonIndexed(), k = []; for (let i = 0; i < g.attributes.position.count; i++) k.push(glow.r, glow.g, glow.b); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); lamps.push(g); };
  // deckhouses with a darker roof, and their windows (lit at night)
  for (const h of G.houses || []) {
    const zc = (h.z0 + h.z1) / 2, y0 = deckY(zc), len = h.z1 - h.z0;
    b.add(S.unitBox, S.mat(0, y0 + h.h / 2, zc, 0, 0, 0, 2 * h.w, h.h, len), col.house);
    b.add(S.unitBox, S.mat(0, y0 + h.h + 0.03, zc, 0, 0, 0, 2 * h.w + 0.1, 0.06, len + 0.1), col.rail);
    if (h.h >= 0.4) for (const sx of [1, -1]) for (const f of len > 1.6 ? [0.28, 0.72] : [0.5]) pane(sx * (h.w + 0.012), y0 + h.h * 0.62, h.z0 + len * f, Math.min(0.5, len * 0.3), h.h * 0.34);
  }
  // masts (raked as built), the bowsprit
  let fore = G.masts[0], tall = G.masts[0];
  for (const m of G.masts) {
    const y0 = deckY(m.z), top = m.top ?? y0 + 8, tz = m.topZ ?? m.z, r = (m.r ?? 0.09 * Math.sqrt(m.s || 1)) * 1.15;
    b.add(S.unitCyl, S.mat(0, y0, m.z, Math.atan2(tz - m.z, top - y0), 0, 0, r, Math.hypot(top - y0, tz - m.z), r), col.mast);
    if (m.z > fore.z) fore = m; if ((m.top ?? 0) > (tall.top ?? 0)) tall = m;
  }
  const bowY = lerpAt(L.Z, L.S, G.bow - 0.3);
  if (G.sprit > 0.3) b.add(S.unitCyl, S.mat(0, bowY + 0.02, G.bow - 0.5, 1.45, 0, 0, 0.07, G.sprit + 0.5, 0.07), col.mast);
  const hullGeo = mergeGeos([hg, b.geometry(false)]);
  // sails: one mesh, every sail eased to starboard about its own mast or stay
  const sp = [], sc = [], si = [], canvas = cv.clone().multiplyScalar(0.97), seam = cv.clone().multiplyScalar(0.9), batten = cv.clone().multiplyScalar(0.72);
  const sw = Math.sin(FAR.swing), cw = Math.cos(FAR.swing);
  const swing = (y, z, zm) => new V3((z - zm) * sw, y, zm + (z - zm) * cw);   // a point of a sail in the centre plane, swung about the vertical through z = zm
  const sb = new S.Builder(seed + 3);
  for (const m of G.masts) {
    const zm = m.z, y = m.y ?? 2;
    let c, boom;
    if (m.gaff) {   // a gaff, lug or junk sail: four corners
      const f = m.lug ? m.lug * m.boom * 1.4 : 0, up = m.lug ? 0.7 : Math.sin(FAR.peak), aft = m.lug ? 0.72 : Math.cos(FAR.peak);
      boom = m.boom; c = [swing(y, zm + f, zm), swing(y + m.luff, zm + f * 1.2, zm), swing(y + m.luff + m.gaff * up, zm + f - m.gaff * aft, zm), swing(y, zm + f - m.boom, zm)];
    } else {
      boom = FAR.boomLen * (m.s || 1); const head = swing((m.top ?? y + 7) - 0.4, zm - 0.05, zm);
      c = [swing(y + 0.12, zm - 0.08, zm), head, head, swing(y + 0.1, zm - boom + 0.1, zm)];
    }
    farSail(sp, sc, si, c, 0.1 * boom, canvas, m.junk ? batten : seam, m.junk ? 6 : 4, 4, m.junk ? 1 : 0);
    const k0 = swing(y, zm + 0.1, zm), k1 = swing(y, zm - boom, zm);
    sb.add(S.unitBox, S.mat((k0.x + k1.x) / 2, y - 0.02, (k0.z + k1.z) / 2, 0, -FAR.swing, 0, 0.09, 0.09, boom + 0.1), col.mast);
  }
  const nh = (G.heads || []).length;
  for (let k = 0; k < nh; k++) {   // headsails: from the stem or the bowsprit to the foremast, the clew eased to starboard
    const tz = G.bow - 0.25 + (G.sprit || 0) * (k + 1) / nh, ty = bowY + 0.2 + 0.25 * (k + 1) / nh, hy = (fore.top ?? 9) - 0.9 - 1.1 * (nh - 1 - k), hz = (fore.topZ ?? fore.z) + 0.12;
    const R = (tz - fore.z) * 0.92, T = new V3(0, ty, tz), H = new V3(0, hy, hz);
    farSail(sp, sc, si, [T, H, H, new V3(-R * Math.sin(FAR.swing * 1.1), ty + 0.5, tz - R * Math.cos(FAR.swing * 1.1))], 0.09 * R, k % 2 ? seam : canvas, seam, 4, 3);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.setIndex(si); sg.computeVertexNormals();
  // the hull and the sails in one mesh (swingBatch): sails is the sails' pivot, an empty Group the owner flips (scale.x) and
  // hides as before, then calls swingSync(hull)
  const sails = new THREE.Group(); sails.name = 'trader-far-sails'; root.add(sails);
  const hull = swingBatch(hullGeo, [{ g: sails, geo: mergeGeos([sg, sb.geometry(false)]) }], S.mats().solid2, 'trader-far-hull'); root.add(hull); swingSync(hull);
  // running lights: masthead and stern (white), port (red) and starboard (green) on the first house, or at the rail
  const h0 = (G.houses || [])[0], lz = h0 ? h0.z1 - 0.2 : 1, lx = h0 ? h0.w + 0.06 : lerpAt(L.Z, L.B, lz), ly = h0 ? deckY(lz) + h0.h + 0.1 : lerpAt(L.Z, L.S, lz) + 0.1;
  lamp(0, (tall.top ?? 9) + 0.2, tall.topZ ?? tall.z, glow); lamp(0, lerpAt(L.Z, L.S, -3.1) + 0.9, -3.05, glow);
  lamp(lx, ly, lz, new THREE.Color(1, 0.16, 0.12)); lamp(-lx, ly, lz, new THREE.Color(0.14, 0.95, 0.4));
  const lg = new THREE.BufferGeometry(); { const pp = [], kk = []; for (const g of lamps) { pp.push(...g.attributes.position.array); kk.push(...g.attributes.color.array); g.dispose(); } lg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(kk, 3)); }
  const lampMesh = new THREE.Mesh(lg, farLampMaterial()); lampMesh.name = 'trader-far-lamps'; lampMesh.castShadow = false; lampMesh.visible = false; root.add(lampMesh);
  const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  return { root, hull, sails, lamps: lampMesh, triangles: tri(hull.geometry) + tri(lg) };
}
