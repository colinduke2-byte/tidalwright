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
import { FORMS, craftMaterial, litMaterial, setLit, craftProfile } from './npcboats.js';
import { ketchHullSteps, ketchSailSteps, ketchLights, KETCH_MASTS, tugSteps } from './tradeboats.js';

const V3 = THREE.Vector3, C = (h) => new THREE.Color(h);
/** The hull each has in the water (ocean.hulls.add({ profile })): solid, foam along her sides, no sea inside her. */
export const traderProfile = () => craftProfile('ketch'), tugProfile = () => craftProfile('tug');

/** Concatenate vertex-coloured geometries (indexed or not) into one, so a ship costs few draw calls. */
function mergeGeos(list) {
  let n = 0, ni = 0; const D = list.every((g) => g.attributes.aDeck);   // (aDeck: the ship builder's flags for planks, rope and cloth, kept where every part has them)
  for (const g of list) { if (!g.attributes.normal) g.computeVertexNormals(); const c = g.attributes.position.count; n += c; ni += g.index ? g.index.count : c; }
  const A = { position: new Float32Array(n * 3), color: new Float32Array(n * 3), normal: new Float32Array(n * 3) }, dk = D && new Float32Array(n), idx = new Uint32Array(ni); let o = 0, k = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    for (const q in A) A[q].set(g.attributes[q].array.subarray(0, c * 3), o * 3);
    if (D) dk.set(g.attributes.aDeck.array.subarray(0, c), o);
    if (g.index) { const I = g.index.array; for (let i = 0; i < g.index.count; i++) idx[k++] = I[i] + o; } else for (let i = 0; i < c; i++) idx[k++] = o + i;
    o += c; g.dispose();
  }
  const m = new THREE.BufferGeometry(); for (const q in A) m.setAttribute(q, new THREE.BufferAttribute(A[q], 3));
  if (D) m.setAttribute('aDeck', new THREE.BufferAttribute(dk, 1)); m.setIndex(new THREE.BufferAttribute(idx, 1));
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
const drain = (it) => { let r; while (!(r = it.next()).done); return r.value; };
function* swingBatch(fixed, parts, material, name) {
  const counts = [fixed, ...parts.map((p) => p.geo)].map((g) => [g.attributes.position.count, g.index ? g.index.count : g.attributes.position.count]);
  yield; const geo = mergeGeos([fixed, ...parts.map((p) => p.geo)]);
  yield; const P = geo.attributes.position.array, N = geo.attributes.normal.array, I = geo.index.array;
  geo.attributes.position.setUsage(THREE.DynamicDrawUsage); geo.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  let v0 = counts[0][0], i0 = counts[0][1];
  const B = parts.map((p, k) => {
    const [n, ni] = counts[k + 1], q = { g: p.g, v0, n, i0, ni, pos: P.slice(v0 * 3, (v0 + n) * 3), nor: N.slice(v0 * 3, (v0 + n) * 3), idx: I.slice(i0, i0 + ni), key: new Float64Array(16).fill(NaN), on: null, flip: false };
    v0 += n; i0 += ni; return q;
  });
  yield;
  // a bounding sphere that holds every part however its pivot turns about the vertical or flips across it
  geo.boundingSphere = new THREE.Sphere(); const c = geo.boundingSphere.center; let r = 0;
  { const box = new THREE.Box3().setFromBufferAttribute(new THREE.BufferAttribute(P.subarray(0, counts[0][0] * 3), 3)); box.getCenter(c);
    r = 0; for (let i = 0; i < counts[0][0] * 3; i += 3) r = Math.max(r, Math.sqrt((P[i] - c.x) ** 2 + (P[i + 1] - c.y) ** 2 + (P[i + 2] - c.z) ** 2));
    for (const q of B) { const g = q.g.position, hz = Math.hypot(g.x - c.x, g.z - c.z);
      for (let i = 0; i < q.pos.length; i += 3) r = Math.max(r, Math.sqrt((hz + Math.sqrt(q.pos[i] ** 2 + q.pos[i + 2] ** 2)) ** 2 + (g.y + q.pos[i + 1] - c.y) ** 2)); } }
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
      const nx = m[0] * u + m[3] * v + m[6] * w, ny = m[1] * u + m[4] * v + m[7] * w, nz = m[2] * u + m[5] * v + m[8] * w, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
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

const sheer = (u) => FORMS.ketch.sheer(u) - 0.2;   // the ketch's deck
const lerp = (a, b, t) => a + (b - a) * t;
/** Build one ketch: { root, pivots: [{ g, z }], hull, lamps } in the colours of the ship (canvas and hull as hex strings).
 * hull is the one mesh of her hull and sails: after changing a pivot outside trimTrader, call swingSync(hull). */
export function buildTrader(canvasHex, hullHex, seed = 1, lod = 0) { const it = traderSteps(canvasHex, hullHex, seed, lod); let s; do { s = it.next(); } while (!s.done); return s.value; }
/** buildTrader a part at a time: the same boat. lod 1: as she is drawn far off. */
export function* traderSteps(canvasHex, hullHex, seed = 1, lod = 0) {
  const root = new THREE.Group(); root.name = 'trader';
  const hullGeo = yield* ketchHullSteps(hullHex, lod); yield;
  const masts = KETCH_MASTS, pivots = [], parts = [];
  for (const [m, camb, aft] of [[masts[0], 0.5, -3.7], [masts[1], 0.42, -2.9]]) {   // gaff sails: a boom and a gaff in one with the cloth, so they swing as one
    const g = new THREE.Group(); g.position.set(0, sheer(0.5), m.z);
    parts.push({ g, geo: yield* ketchSailSteps('gaff', { h: m.h, aft, camb }, 0, canvasHex, lod) }); root.add(g); pivots.push({ g, z: m.z }); yield;
  }
  { const g = new THREE.Group(); g.position.set(0, sheer(0.5), 5.3);   // jib: its own pivot at the stem end of the forestay
    parts.push({ g, geo: yield* ketchSailSteps('jib', null, 0, canvasHex, lod) }); root.add(g); pivots.push({ g, z: 5.3, jib: true }); }
  yield;
  // the hull, her fittings and masts, and the three sails with their booms: one mesh (swingBatch). The pivots stay as empty
  // Groups that trimTrader swings (and a rescue hides, then calls swingSync); swingSync copies them in.
  const hull = yield* swingBatch(hullGeo, parts, craftMaterial(), 'trader-boat'); root.add(hull); yield; swingSync(hull); yield;
  // lanterns: masthead and stern, dark by day and warm at night
  yield; const lampMat = new THREE.MeshBasicMaterial({ color: 0x120d08, toneMapped: false, vertexColors: true });
  const lb = [];
  for (const [x, y, z] of [[0, sheer(0.5) + masts[0].h + 0.2, masts[0].z], [0.5, FORMS.ketch.sheer(0) + 0.6, -5.55], [FORMS.ketch.half(0.63) * 0.86, sheer(0.5) + 1.25, 1.72], [-FORMS.ketch.half(0.63) * 0.86, sheer(0.5) + 1.25, 1.72]]) lb.push(new THREE.SphereGeometry(0.11, 6, 5).translate(x, y, z));
  const lg = new THREE.BufferGeometry(); { const pp = [], ii = []; let o = 0; for (const g of lb) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) pp.push(p.getX(i), p.getY(i), p.getZ(i)); for (let i = 0; i < g.index.count; i++) ii.push(g.index.getX(i) + o); o += p.count; g.dispose(); } lg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); lg.setIndex(ii); }
  // and the lamplight in her deckhouse's windows: in the same mesh, after the lamps, and drawn only while they burn (lampK)
  yield; let bare = 0;
  { const P = lg.attributes.position.array, I = [...lg.index.array], n = P.length / 3, c = new Array(P.length).fill(1), pos = [...P]; bare = I.length;
    for (const q of ketchLights()) { const o = pos.length / 3, ax = q.nx ? 0 : 1, az = q.nx ? 1 : 0;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(q.x + ax * a * q.w, q.y + b * q.h, q.z + az * a * q.w); const k = b < 0 ? 0.62 : 0.46; c.push(k, k * 0.92, k * 0.8); }
      I.push(...(q.nx > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((e) => o + e)); }
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); lg.setIndex(I); lg.setDrawRange(0, bare); }
  const lamps = new THREE.Mesh(lg, lampMat); lamps.castShadow = false; root.add(lamps);
  return { root, pivots, lampMat, hull, lights: (night) => lg.setDrawRange(0, night > 0.05 ? Infinity : bare) };
}

// ───────────────────────── the harbour tug (tow.js) ─────────────────────────
/** The harbour tug (tradeboats.js): { g, lampMat }. 13 m, bow +z. One draw call, and one for her lit windows and lamps after dark. */
export function buildTug() { const T = tugShell(); while (!T.step(1e9)); return T; }
/** The same in slices: step(ms) builds for about so long and returns true once she is whole; until then g is empty. */
export function tugShell() {
  const g = new THREE.Group(), T = { g, lights: null, lampMat: litMaterial(), step }; g.name = 'harbour-tug'; let it = tugSteps();
  function step(ms) {
    if (!it) return true; const t0 = performance.now(); let r; do r = it.next(); while (!r.done && performance.now() - t0 < ms); if (!r.done) return false; it = null;
    const hull = new THREE.Mesh(r.value.geo, craftMaterial()); hull.name = 'harbour-tug-hull'; hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
    const lights = T.lights = new THREE.Mesh(r.value.lit, litMaterial()); lights.name = 'harbour-tug-lights'; lights.visible = false; g.add(lights); return true;
  }
  return T;
}
/** night 0 .. 1: her windows and lamps are lit after dark. */
export function tugLights(T, night) { if (T.lights) T.lights.visible = setLit(night); }

/** Her lanterns and the lamplight in her windows, night 0 .. 1. */
function lampK(T, night) { T.lampMat.color.setRGB(0.07 + 1.9 * night, 0.05 + 1.35 * night, 0.03 + 0.55 * night); T.lights?.(night); }
/** Swing the sails for a wind off the bow (twa, rad, + = from port) and heel; returns nothing. */
export function trimTrader(T, twa, wind, night) {
  const A = Math.abs(twa), side = twa >= 0 ? 1 : -1;
  const ang = A < 0.7 ? 0.04 : Math.min(1.3, 0.12 + (A - 0.7) * 0.5);   // close-hauled: sheeted in; running: swung right out
  for (const p of T.pivots) {
    const a = p.jib ? Math.min(1.1, ang * 1.3) : ang;
    p.g.rotation.y = side * a; p.g.scale.x = side;
  }
  swingSync(T.hull);
  lampK(T, night);
}

// Phase 11 (3.4): the ketch met on a voyage (encounters.js, the open-sea table).
/** Becalmed: no wind in her sails, so they hang amidships and slat slowly as she rolls on the swell. t: seconds. */
export function becalmTrader(T, t, night = 0) {
  for (let i = 0; i < T.pivots.length; i++) {
    const p = T.pivots[i], a = 0.07 * Math.sin(t * 0.55 + i * 1.9) + 0.03 * Math.sin(t * 1.3 + i);
    p.g.rotation.y = a; p.g.scale.x = 1;
  }
  swingSync(T.hull);
  lampK(T, night);
}
/** A derelict: her sails and booms gone (each pivot hidden, so the batch draws none of them), lamps dark. */
export function dismastTrader(T) {
  for (const p of T.pivots) p.g.visible = false;
  swingSync(T.hull);
  T.lampMat.color.setRGB(0.03, 0.025, 0.02); T.lights?.(0);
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
  const hull = drain(swingBatch(hullGeo, [{ g: sails, geo: mergeGeos([sg, sb.geometry(false)]) }], S.mats().solid2, 'trader-far-hull')); root.add(hull); swingSync(hull);
  // running lights: masthead and stern (white), port (red) and starboard (green) on the first house, or at the rail
  const h0 = (G.houses || [])[0], lz = h0 ? h0.z1 - 0.2 : 1, lx = h0 ? h0.w + 0.06 : lerpAt(L.Z, L.B, lz), ly = h0 ? deckY(lz) + h0.h + 0.1 : lerpAt(L.Z, L.S, lz) + 0.1;
  lamp(0, (tall.top ?? 9) + 0.2, tall.topZ ?? tall.z, glow); lamp(0, lerpAt(L.Z, L.S, -3.1) + 0.9, -3.05, glow);
  lamp(lx, ly, lz, new THREE.Color(1, 0.16, 0.12)); lamp(-lx, ly, lz, new THREE.Color(0.14, 0.95, 0.4));
  const lg = new THREE.BufferGeometry(); { const pp = [], kk = []; for (const g of lamps) { pp.push(...g.attributes.position.array); kk.push(...g.attributes.color.array); g.dispose(); } lg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(kk, 3)); }
  const lampMesh = new THREE.Mesh(lg, farLampMaterial()); lampMesh.name = 'trader-far-lamps'; lampMesh.castShadow = false; lampMesh.visible = false; root.add(lampMesh);
  const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  return { root, hull, sails, lamps: lampMesh, triangles: tri(hull.geometry) + tri(lg) };
}
