// Tidewright character: a toon sailor with a calm, neutral face (eyes with lids, lashes and an iris that glances, brows,
// a nose, a closed mouth), five hair styles, three tops, shorts or rolled trousers, sandals, boots or bare feet, a belt
// with a knife and a coil of line, a creel on a strap, hands with fingers and a thumb, and a swim mask and fins.
// One skinned mesh per character (one draw call, plus one in the shadow pass), smooth elbows, knees and waist.
// Budget: at most 8,500 triangles near, 3,800 for the far model (beyond about 24 m) and 1,200 for the crowd model (beyond
// about 60 m); 47 bones (the first 38 as they always were, then the index fingers, a third hair link and the cloth).
//
// buildCharacter(opts?) -> rig
//   opts.palette: a name from PALETTES ('islander' | 'coral' | 'moss' | 'dusk' | 'amber' | 'storm') or an object of
//                 overrides. A palette is the colours and the look: hair, hat, outfit and face (see the islander entry).
//   opts.hair:    'tousle' | 'pony' | 'bob' | 'curls' | 'crop' | 'plait' | 'bun' | 'long' | 'queue' | 'headscarf' | 'shaved'
//                 (default: the palette's own style)
//   opts.hat:     true (straw hat) | 'bandana' | 'cap' | false   (default: the palette's own choice)
//   opts.top, sleeve, tuck, legs, feet, scarf, face: override the palette's outfit and face the same way.
//     top 'camp' | 'jersey' | 'vest' | 'jacket' | 'coat' | 'oilskin' | 'smock' | 'waistcoat'; legs 'shorts' | 'trousers' | 'slops';
//     feet 'sandal' | 'boot' | 'bare' | 'shoe' | 'moc'
//   opts.build:   'slight' | 'average' | 'sturdy' | 'broad' | 'stout';  opts.height: 0.92 to 1.06 (the root's scale)
//   opts.sash, apron (true or a colour), pipe, specs: signature pieces; opts.fade [colour, amount], patch 'elbows' | 'cuff',
//     knees, salt 0..1: painted wear (the wardrobe sets these from each item's text)
// rig = { root, mesh, pelvis, chest, neck, head, hat, mask, L:{sh,el,hand,f1,f2,th}, R:{...}, LL:{hip,knee,foot,fin},
//         RL:{...}, hand (grip point, right hand), handL (grip point, left hand), dims, palette, stats,
//         updateSecondary(dt, ctx), setGrip(side, amount), setHandPose(side, 'rest' | 'grip' | 'open' | 'point'),
//         setLOD(0 | 1 | 2), lod, height, face, bones }
//
// RIG CONTRACT (player.js, remote-players.js, crew.js and ocean.js drive these; all are THREE.Bone)
//   Origin at the feet, facing +z, the right side is -x, 1.79 m to the top of the head.
//   root (Group, order YXZ) > pelvis (0, 0.86, 0; YXZ) > chest (0, 0.2, 0; YXZ) > neck (0, 0.36, 0) > head (0, 0.07, 0)
//   chest > shoulders at (+-0.2, 0.27, 0), order ZXY > elbow (0, -0.27, 0) > hand (0, -0.25, 0) > f1 > f2, th (fingers, thumb)
//   pelvis > hips at (+-0.095, 0, 0), order ZXY > knee (0, -0.4, 0) > foot (0, -0.4, 0) > fin
//   Shoulder: rotation.x swings the arm (negative = forward and up), .z spreads it (L positive, R negative), .y twists it.
//   Elbow: rotation.x, negative bends the forearm forward. Knee: rotation.x, positive bends the shin back.
//   rig.hand / rig.handL: grip points in the palms. A held shaft runs along the hand's local z axis.
//   rig.hat, rig.mask, rig.LL.fin, rig.RL.fin: set `.visible` to show or hide that piece of gear (it is part of the one
//   mesh, so the flag scales the bone; nothing else should scale those four bones).
//   root.userData.rig is the rig (ocean.js keeps only the root of its helm sailor; player.js finds the rig there).
//
// updateSecondary(dt, ctx): ctx = { t, speed, mode: 'walk'|'swim'|'dive'|'helm', water, yawRate }. All fields optional.
//   Blinking, hat sway and ribbon, ponytail, neckerchief ends and the creel, all with a little inertia. Also the small
//   expressions (rig.face: blink, brow, gazeX, gazeY from the animator; squint 0..1 for the game to set; eyes narrow
//   facing a low sun, the mouth sets with effort and presses shut under water) and the wet look (darker hair and
//   clothes after a swim, drying over a minute and a half; rig.autoWet = false to drive rig.setWet(0..1) by hand).
//
// createAnimator(rig) -> the blended animation state machine shared by player.js (local player and the helm sailor)
//   and remote-players.js (other players). See the block comment above createAnimator.
import * as THREE from 'three';
import { createHold } from './spearhold.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { createFootPlant } from './footplant.js';

/** The air everybody's hair, ribbons, neckerchief and coat hang in (m/s, world x and z): the wind, and the wind felt aboard
 *  the moving boat. player.js sets it once a frame. */
export const AIR = { x: 0, z: 0, ax: 0, az: 0 };

const TAU = Math.PI * 2, PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export const PALETTES = {
  islander: {
    skin: '#f0b888', skinShade: '#d9946a', hair: '#3a2a22', eye: '#141a22', iris: '#5b3f2b', eyeLight: '#ffffff', eyeWhite: '#f6f1e8',
    shirt: '#2e6fa8', stripe: '#f6efe0', trim: '#f6efe0', shorts: '#e3a23c', shortsTrim: '#f3c96a', belt: '#5b4033', buckle: '#ffd27a',
    accent: '#e8553d', hat: '#f2c14e', hatLight: '#f9d977', hatEdge: '#b87f2e',
    bag: '#a8743f', bagLight: '#cf9a5a', strap: '#6b4a32', fish: '#9fd3e6', rope: '#e2d2a6',
    sandal: '#5b4033', boot: '#3d4a52', fin: '#ff9d2e', finTrim: '#fff4d6', mask: '#ffd23c', glass: '#1d4a66', glint: '#bfe9ff', snorkel: '#ff5a3d', gear: '#26333c',
    hairStyle: 'tousle', wearsHat: true,
    // the outfit: top 'camp' | 'jersey' | 'vest'; sleeve 'short' | 'elbow' | 'none'; tuck: shirt tucked into the belt; legs 'shorts' | 'trousers'; feet 'sandal' | 'boot' | 'bare'
    top: 'camp', sleeve: 'short', tuck: true, legs: 'shorts', feet: 'sandal', scarf: true,
    // the face: eyes 'almond' | 'round' | 'narrow'; brows 'soft' | 'thick' | 'fine' | 'arched'; nose 'straight' | 'button' | 'broad'; beard 'none' | 'stubble' | 'full'
    face: { eyes: 'almond', brows: 'soft', nose: 'straight', beard: 'none', freckles: false, lashes: false },
  },
  coral: {
    skin: '#b97a50', skinShade: '#9c6040', hair: '#17161a', iris: '#3a2618',
    shirt: '#f0705a', stripe: '#ffe9d6', trim: '#ffe9d6', shorts: '#2c4f73', shortsTrim: '#3f6c98', belt: '#3a2a22',
    accent: '#27b3a6', hat: '#f1dca0', hatLight: '#fff1c4', hatEdge: '#b98d4a',
    fin: '#3fd6c4', mask: '#ff8f6b', snorkel: '#3fd6c4',
    hairStyle: 'pony', wearsHat: false,
    top: 'jersey', sleeve: 'elbow', tuck: false, legs: 'shorts', feet: 'sandal', scarf: false,
    face: { eyes: 'almond', brows: 'arched', nose: 'button', lashes: true },
  },
  moss: {
    skin: '#f6cfae', skinShade: '#e2a987', hair: '#b5562a', iris: '#3f7d55',
    shirt: '#4f9a58', stripe: '#e9f3c9', trim: '#e9f3c9', shorts: '#efe3c2', shortsTrim: '#fff6da', belt: '#6b4a32',
    accent: '#ffc233', hat: '#e3c27a', hatLight: '#f3dca0', hatEdge: '#a57f3c', boot: '#7a4f33',
    fin: '#d7f24a', mask: '#4f9a58', snorkel: '#ffc233',
    hairStyle: 'bob', wearsHat: true,
    top: 'camp', sleeve: 'elbow', tuck: true, legs: 'trousers', feet: 'boot', scarf: true,
    face: { eyes: 'round', brows: 'fine', nose: 'button', freckles: true, lashes: true },
  },
  dusk: {
    skin: '#8a563a', skinShade: '#70422c', hair: '#e9e4dc', iris: '#2c1a12',
    shirt: '#7a55b0', stripe: '#f2d9ff', trim: '#f2d9ff', shorts: '#3b3f52', shortsTrim: '#565c78', belt: '#22242e',
    accent: '#ff7ab8', hat: '#f7ecd0', hatLight: '#ffffff', hatEdge: '#b9a57c', boot: '#2a2c36',
    fin: '#ff7ab8', mask: '#f2d9ff', snorkel: '#7a55b0',
    hairStyle: 'curls', wearsHat: 'bandana',
    top: 'vest', sleeve: 'none', tuck: false, legs: 'trousers', feet: 'boot', scarf: true,
    face: { eyes: 'narrow', brows: 'thick', nose: 'broad', beard: 'full' },
  },
  amber: {
    skin: '#d6a06c', skinShade: '#b97f50', hair: '#1c1613', iris: '#4a3320',
    shirt: '#f2b93b', stripe: '#fff6dc', trim: '#fff6dc', shorts: '#1f7a78', shortsTrim: '#2f9c98', belt: '#3a2a22',
    accent: '#2c4f73', hat: '#fff6dc', hatLight: '#ffffff', hatEdge: '#2c4f73',
    fin: '#f2b93b', mask: '#2f9c98', snorkel: '#f2b93b',
    hairStyle: 'crop', wearsHat: false,
    top: 'jersey', sleeve: 'short', tuck: true, legs: 'shorts', feet: 'bare', scarf: false,
    face: { eyes: 'almond', brows: 'thick', nose: 'straight', beard: 'stubble' },
  },
  storm: {
    skin: '#f3cba8', skinShade: '#dba483', hair: '#d9b25f', iris: '#4f86a8',
    shirt: '#465c6e', stripe: '#c3d3dc', trim: '#c3d3dc', shorts: '#2b3440', shortsTrim: '#3e4b5c', belt: '#1f2329',
    accent: '#d8443c', hat: '#d8443c', hatLight: '#ec6a5c', hatEdge: '#8c2a26', boot: '#d8a83a',
    fin: '#d8443c', mask: '#c3d3dc', snorkel: '#d8443c',
    hairStyle: 'tousle', wearsHat: 'cap',
    top: 'camp', sleeve: 'elbow', tuck: false, legs: 'trousers', feet: 'boot', scarf: false,
    face: { eyes: 'almond', brows: 'thick', nose: 'straight' },
  },
};
export const HAIR_STYLES = ['tousle', 'pony', 'bob', 'curls', 'crop', 'plait', 'bun', 'long', 'queue', 'headscarf', 'shaved'];   // B5: the last six are the character wave's
const LONG = { plait: 1, long: 1, queue: 1, headscarf: 1 };     // styles that hang on the three links (pony-1, -2, -3)

function resolvePalette(p) {
  const base = PALETTES.islander;
  if (!p) return base;
  if (typeof p === 'string') return { ...base, ...(PALETTES[p] ?? {}) };
  return { ...base, ...p };
}

let sharedMat = null;
function material() {
  return sharedMat ?? (sharedMat = makeToonMaterial({ vertexColors: true, key: 'character' }));
}

// ---------------------------------------------------------------------------------------------
// Geometry builder. Everything goes into one triangle soup in the bind pose (model space), with a colour and up to
// two bone weights per vertex. Normals are smoothed across faces that share a position unless they meet at a crease.
// ---------------------------------------------------------------------------------------------
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const colorCache = new Map();
const col = (hex) => { let c = colorCache.get(hex); if (!c) colorCache.set(hex, c = new THREE.Color(hex)); return c; };
const mixHex = (a, b, t) => '#' + col(a).clone().lerp(col(b), t).getHexString();
function TRS(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}

const NEVER = () => false;
class Geo {
  constructor() { this.n = 0; this.cap = 0; this._grow(4096); this.m = null; this.flip = false; this.skin = null; this.g = 0; this.crease = []; this._o = [0, 0, 0]; this.lo = false; this.base = null; this.wid = null; this.px = []; this.pxCur = null; this.kindOf = null; this.shade = null; this.dryOf = null; this._k = 0; this._d = 0; this.warp = null; this._w = [0, 0, 0]; }
  // low detail (the far LOD): tubes and balls get about half the segments, and det(fn) parts are left out
  det(fn) { if (!this.lo) fn(); return this; }
  at(m) { if (this.base) m = m ? this.base.clone().multiply(m) : this.base; this.m = m; this.flip = m ? m.determinant() < 0 : false; return this; }
  // a matrix that every later `at` is applied inside (a mirrored hand, gear fitted to another head size); null to clear it
  setBase(b) { this.base = b; return this.at(null); }
  // What follows is weighted by fn(x, y, z, out) with out = [bone, otherBone, weightOfOther]; a new smoothing group starts.
  part(fn, creaseDeg = 52) { this.skin = fn; this.g++; this.crease[this.g] = Math.cos(creaseDeg * PI / 180); this.px[this.g] = this.pxCur; return this; }
  // Normals from a smooth proxy (A2): parts made while pxCur = { c: [x, y, z], r: [rx, ry, rz], w(u) } take the normal of
  // that ellipsoid (in final model space), blended in by w(u) (u = height on the ellipsoid, -1 chin to 1 crown). Under the
  // hard toon step the light then falls across a face or a hair cap as one clean shape instead of breaking on its rings.
  proxy(p) { this.pxCur = p; return this; }
  // The vertex streams (performance package E): typed arrays grown by doubling instead of plain arrays. Positions, colours and
  // weights stay doubles (Float64Array) until build() writes them out, exactly as the plain arrays held them.
  _grow(cap) {
    const n = this.n, f64 = (a, k) => { const b = new Float64Array(cap * k); if (a) b.set(a.subarray(0, n * k)); return b; }, i32 = (a) => { const b = new Int32Array(cap); if (a) b.set(a.subarray(0, n)); return b; };
    this.p = f64(this.p, 3); this.c = f64(this.c, 3); this.si = f64(this.si, 2); this.sw = f64(this.sw, 2); this.grp = i32(this.grp); this.kd = i32(this.kd); this.cap = cap;
    const wk = new Uint8Array(cap); if (this.wk) wk.set(this.wk.subarray(0, n)); this.wk = wk;
  }
  _push(x, y, z, c) {
    if (this.m) { _v.set(x, y, z).applyMatrix4(this.m); x = _v.x; y = _v.y; z = _v.z; }
    if (this.tuck) { _v.set(x, y, z); this.tuck(_v); x = _v.x; y = _v.y; z = _v.z; }     // hair pressed flat under a hat
    const o = this._o; this.skin(x, y, z, o);
    if (this.n === this.cap) this._grow(this.cap * 2);
    const v = this.n++;
    if (this.hk && this.hk[o[0]]) { x *= HK; y = HPY + (y - HPY) * HK; z *= HK; this.kd[v] = this._k > 3 ? this._k : 0; }     // the head and all on it, drawn bigger (A1)
    else this.kd[v] = this._k;
    this.wk[v] = this._d;
    if (this.wid) {   // the body build: widen about each bone's own axis (wid[bone] = [factor, axis x], or null to leave it)
      const A = this.wid[o[0]], B = this.wid[o[1]], t = o[2];
      if (A || B) { const ka = A ? A[0] : 1, kb = B ? B[0] : 1, xa = A ? A[1] : 0, xb = B ? B[1] : 0, k = ka + (kb - ka) * t, ax = xa + (xb - xa) * t; x = ax + (x - ax) * k; z *= k; }
    }
    if (this.warp) { const w = this._w; w[0] = x; w[1] = y; w[2] = z; this.warp(w, o); x = w[0]; y = w[1]; z = w[2]; }   // the build's shape (A1)
    const j = v * 3, k = v * 2, P = this.p, Cc = this.c;
    P[j] = x; P[j + 1] = y; P[j + 2] = z; Cc[j] = c.r; Cc[j + 1] = c.g; Cc[j + 2] = c.b;
    this.si[k] = o[0]; this.si[k + 1] = o[1]; this.sw[k] = 1 - o[2]; this.sw[k + 1] = o[2]; this.grp[v] = this.g;
  }
  tri(a, b, c, hex) {
    const k = col(hex); this._k = this.kindOf ? this.kindOf(hex) : 0; this._d = this.dryOf && this.dryOf.has(hex) ? 1 : 0;
    if (this.flip) { const t = b; b = c; c = t; }
    this._push(a[0], a[1], a[2], k); this._push(b[0], b[1], b[2], k); this._push(c[0], c[1], c[2], k);
  }
  // A stack of rings joined into a tube. secs: [y, rx, rz, z = 0, x = 0], y ascending. cols: one colour or one per band.
  // opt: { capB, capT, capBCol, capTCol, e (superellipse exponent, < 1 is boxier), f(i, a) -> [radiusMul, dy], mv(p) moves a point, colAt(i, a) -> a colour }
  loft(secs, n, cols, opt = {}) {
    if (this.lo) n = Math.max(5, Math.round(n * 0.55));
    const ex = opt.e ?? 1;
    const ring = (i, k, out) => {
      const s = secs[i], a = (k % n) / n * TAU;
      let rm = 1, dy = 0;
      if (opt.f) { const r = opt.f(i, a); rm = r[0]; dy = r[1]; }
      let cx = Math.cos(a), cz = Math.sin(a);
      if (ex !== 1) { cx = Math.sign(cx) * Math.pow(Math.abs(cx), ex); cz = Math.sign(cz) * Math.pow(Math.abs(cz), ex); }
      out[0] = (s[4] ?? 0) + s[1] * rm * cx; out[1] = s[0] + dy; out[2] = (s[3] ?? 0) + s[2] * rm * cz;
      if (opt.mv) opt.mv(out);
      return out;
    };
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], D = [0, 0, 0];
    const bandCol = (i) => Array.isArray(cols) ? cols[Math.min(i, cols.length - 1)] : cols;
    for (let i = 0; i < secs.length - 1; i++) {
      let hex = bandCol(i);
      for (let k = 0; k < n; k++) {
        if (opt.colAt) hex = opt.colAt(i, (k + 0.5) / n * TAU) ?? bandCol(i);
        ring(i, k, A); ring(i + 1, k, B); ring(i, k + 1, C); ring(i + 1, k + 1, D);
        this.tri(A, B, C, hex); this.tri(B, D, C, hex);
      }
    }
    const cap = (i, top, hex) => {
      const s = secs[i]; let cy = 0;
      for (let k = 0; k < n; k++) cy += ring(i, k, A)[1];
      const ctr = [s[4] ?? 0, cy / n, s[3] ?? 0];
      for (let k = 0; k < n; k++) { ring(i, k, A); ring(i, k + 1, B); if (top) this.tri(ctr, B, A, hex); else this.tri(ctr, A, B, hex); }
    };
    if (opt.capB !== false) cap(0, false, opt.capBCol ?? bandCol(0));
    if (opt.capT !== false) cap(secs.length - 1, true, opt.capTCol ?? bandCol(secs.length - 2));
    return this;
  }
  // An ellipsoid as a loft: centre (cx, cy, cz), radii, rings from latitude p0 to p1 (-PI/2 = bottom, PI/2 = top).
  // shape(u, ring) may edit ring = [y, rx, rz, z, x] in place, u = sin(latitude).
  ball(cx, cy, cz, rx, ry, rz, n, rings, hex, opt = {}) {
    const p0 = opt.p0 ?? -PI / 2, p1 = opt.p1 ?? PI / 2, secs = [];
    if (this.lo) rings = Math.max(3, Math.round(rings * 0.6));
    for (let i = 0; i <= rings; i++) {
      const ph = lerp(p0, p1, i / rings), c = Math.max(0.02, Math.cos(ph)), s = Math.sin(ph);
      const r = [cy + ry * s, rx * c, rz * c, cz, cx];
      if (opt.shape) opt.shape(s, r);
      secs.push(r);
    }
    return this.loft(secs, n, hex, opt);
  }
  // A flat outline in x,z (star-shaped around its centroid) extruded from y0 to y1.
  prism(pts, y0, y1, hex, topHex = hex) {
    let area = 0, cx = 0, cz = 0;
    const n = pts.length;
    for (let k = 0; k < n; k++) { const a = pts[k], b = pts[(k + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; cx += a[0]; cz += a[1]; }
    const P = area < 0 ? pts.slice().reverse() : pts;
    cx /= n; cz /= n;
    for (let k = 0; k < n; k++) {
      const a = P[k], b = P[(k + 1) % n];
      this.tri([cx, y1, cz], [b[0], y1, b[1]], [a[0], y1, a[1]], topHex);
      this.tri([cx, y0, cz], [a[0], y0, a[1]], [b[0], y0, b[1]], hex);
      this.tri([a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y0, b[1]], hex);
      this.tri([a[0], y1, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]], hex);
    }
    return this;
  }
  // Any three.js geometry, with its own matrix (applied before the current `at` transform).
  add(geometry, matrix, hex) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, pos = g.attributes.position;
    const flip = matrix ? matrix.determinant() < 0 : false;
    const pt = (i) => { _v.fromBufferAttribute(pos, i); if (matrix) _v.applyMatrix4(matrix); return [_v.x, _v.y, _v.z]; };
    for (let i = 0; i < pos.count; i += 3) {
      const a = pt(i), b = pt(i + 1), c = pt(i + 2);
      if (flip) this.tri(a, c, b, hex); else this.tri(a, b, c, hex);
    }
    if (g !== geometry) g.dispose();
    geometry.dispose();
    return this;
  }
  box(w, h, d, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), TRS(x, y, z, rx, ry, rz), hex); }
  // A squashed sphere (a lens): eyes, cheeks, ears, puffs of hair.
  blob(x, y, z, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0, w = 8, h = 6) { if (this.lo) { w = Math.max(5, w - 3); h = Math.max(3, h - 2); } return this.add(new THREE.SphereGeometry(1, w, h), TRS(x, y, z, rx, ry, rz, sx, sy, sz), hex); }
  // A ribbon through rows of points (each row the same number of points, left to right, bottom row first), one colour or hex(i, j).
  ribbon(rows, hex) {
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < rows[i].length - 1; j++) {
      const h = typeof hex === 'function' ? hex(i, j) : hex, a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j], d = rows[i + 1][j + 1];
      this.tri(a, b, d, h); this.tri(a, d, c, h);
    }
    return this;
  }
  build() { const it = this.buildSteps(NEVER); for (;;) { const r = it.next(); if (r.done) return r.value; } }
  // The same in slices: it yields when due() says its slice is used (asked every 512 vertices), and its result does not depend on where.
  *buildSteps(due) {
    const n = this.n, P = this.p, nor = new Float32Array(n * 3), fn = new Float32Array(n * 3), G = this.grp;
    // face normals (area weighted)
    for (let i = 0; i < n; i += 3) {
      if ((i & 511) === 0 && due()) yield;
      const a = i * 3, ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2], vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) { fn[a + k * 3] = nx; fn[a + k * 3 + 1] = ny; fn[a + k * 3 + 2] = nz; }
    }
    // smooth: average the faces around each position (same smoothing group) that are within the crease angle.
    // Buckets are keyed by (group, position rounded to 1/4000 m) as integers in an open-addressed table (performance package E:
    // it was a string key per vertex); each bucket keeps its vertices in ascending order, so every sum adds in the same order.
    const Q = new Int32Array(n * 3);
    if (due()) yield;
    for (let i = 0; i < n * 3; i++) Q[i] = Math.round(P[i] * 4000);
    let size = 1024; while (size < n * 2) size *= 2;
    const mask = size - 1, slot = new Int32Array(size).fill(-1), bid = new Int32Array(n), first = [];
    for (let i = 0; i < n; i++) {
      if ((i & 511) === 0 && due()) yield;
      const gi = G[i], qx = Q[i * 3], qy = Q[i * 3 + 1], qz = Q[i * 3 + 2];
      let h = (Math.imul(gi, 0x9e3779b1) ^ Math.imul(qx, 0x85ebca6b) ^ Math.imul(qy, 0xc2b2ae35) ^ Math.imul(qz, 0x27d4eb2f)) >>> 0;
      h = (h ^ (h >>> 15)) & mask;
      for (;;) {
        const s = slot[h];
        if (s < 0) { slot[h] = first.length; bid[i] = first.length; first.push(i); break; }
        const f = first[s];
        if (G[f] === gi && Q[f * 3] === qx && Q[f * 3 + 1] === qy && Q[f * 3 + 2] === qz) { bid[i] = s; break; }
        h = (h + 1) & mask;
      }
    }
    if (due()) yield;
    const nb = first.length, start = new Int32Array(nb + 1), fill = new Int32Array(nb), order = new Int32Array(n);
    for (let i = 0; i < n; i++) start[bid[i] + 1]++;
    for (let b = 0; b < nb; b++) start[b + 1] += start[b];
    for (let i = 0; i < n; i++) { const b = bid[i]; order[start[b] + fill[b]++] = i; }
    const len = new Float64Array(n);     // each face normal's length, the same Math.hypot as before, once per vertex
    for (let i = 0; i < n; i++) { const j = i * 3; len[i] = Math.hypot(fn[j], fn[j + 1], fn[j + 2]) || 1; }
    for (let b = 0; b < nb; b++) {
      if ((b & 255) === 0 && due()) yield;
      const b0 = start[b], b1 = start[b + 1], cr = this.crease[G[order[b0]]];
      for (let x = b0; x < b1; x++) {
        const vi = order[x], i = vi * 3, li = len[vi];
        let sx = 0, sy = 0, sz = 0;
        for (let y = b0; y < b1; y++) {
          const vj = order[y], j = vj * 3, lj = len[vj];
          if ((fn[i] * fn[j] + fn[i + 1] * fn[j + 1] + fn[i + 2] * fn[j + 2]) / (li * lj) >= cr) { sx += fn[j]; sy += fn[j + 1]; sz += fn[j + 2]; }
        }
        const l = Math.hypot(sx, sy, sz) || 1;
        nor[i] = sx / l; nor[i + 1] = sy / l; nor[i + 2] = sz / l;
      }
    }
    for (let i = 0; i < n; i++) {
      if ((i & 511) === 0 && due()) yield;
      const X = this.px[G[i]]; if (!X) continue;
      const j = i * 3, dx = (P[j] - X.c[0]) / X.r[0], dy = (P[j + 1] - X.c[1]) / X.r[1], dz = (P[j + 2] - X.c[2]) / X.r[2];
      let ex = dx / X.r[0], ey = dy / X.r[1], ez = dz / X.r[2];
      const el = Math.hypot(ex, ey, ez); if (el < 1e-9) continue;
      const w = X.w(clamp(dy, -1, 1)), k = w / el;
      ex = nor[j] * (1 - w) + ex * k; ey = nor[j + 1] * (1 - w) + ey * k; ez = nor[j + 2] * (1 - w) + ez * k;
      const l = Math.hypot(ex, ey, ez) || 1; nor[j] = ex / l; nor[j + 1] = ey / l; nor[j + 2] = ez / l;
    }
    // colour gradients and painted wear (C3, A6): shadeFn(x, y, z, nx, ny, nz, kind, rgb) edits rgb in place
    if (this.shade) { const rgb = [0, 0, 0], Cc = this.c; for (let i = 0; i < n; i++) { if ((i & 511) === 0 && due()) yield; const k = this.kd[i]; if (!k) continue; const j = i * 3;
      rgb[0] = Cc[j]; rgb[1] = Cc[j + 1]; rgb[2] = Cc[j + 2]; this.shade(P[j], P[j + 1], P[j + 2], nor[j], nor[j + 1], nor[j + 2], k, rgb); Cc[j] = rgb[0]; Cc[j + 1] = rgb[1]; Cc[j + 2] = rgb[2]; } }
    if (due()) yield;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.subarray(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c.subarray(0, n * 3), 3));
    if (due()) yield;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.si[i * 2]; si[i * 4 + 1] = this.si[i * 2 + 1]; sw[i * 4] = this.sw[i * 2]; sw[i * 4 + 1] = this.sw[i * 2 + 1]; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.userData.dry = this.wk.slice(0, n);      // the skin and the eyes: a soaking hardly darkens them (setWet)
    return g;
  }
}

// A damped spring on one value. s = { x, v }
function spring(s, target, k, c, dt) {
  s.v += ((target - s.x) * k - s.v * c) * dt;
  s.x += s.v * dt;
  if (!(Math.abs(s.x) < 8)) { s.x = target; s.v = 0; }   // never let a bad dt explode it
}

// Skeleton sizes (metres). The animator's reach maths reads them from rig.dims.
const DIM = { pelvisY: 0.86, chestY: 0.2, neckY: 0.36, headY: 0.07, shX: 0.2, shY: 0.27, upper: 0.27, fore: 0.25, hipX: 0.095, thigh: 0.4, shin: 0.4,
  ankle: 0.06, gripX: 0.04, gripY: -0.068 };      // the grip point: the hollow of the closed fist, where the arm reach (fore + 0.07) puts it too
// The head (model space, bind pose): centre and radii of the skull, the scale that maps gear fitted to the older, bigger
// head onto it, and the lines of the face: eyes (EY, +-EX), brows (BY), mouth (MY).
const HEAD = { C: 1.636, RX: 0.127, RY: 0.147, RZ: 0.14, SX: 0.83, SY: 0.875, SZ: 0.875, EY: 1.632, EX: 0.05, BY: 1.672, MY: 1.549, Y0: 1.49 };
const hmY = (y) => HEAD.C + (y - 1.63) * HEAD.SY - HEAD.Y0, hmZ = (z) => 0.002 + (z - 0.004) * HEAD.SZ;      // old head-space height / depth -> a head-bone offset
// Proportions (character wave, A1): the head and everything on it is drawn HK times bigger about a point at the eyes
// (HPY), so the figure is about 5.6 heads tall instead of 6.2 and the chin comes down over the top of the neck; the
// hands are drawn bigger about the wrist (length, width across the knuckles, thickness). The skeleton keeps its
// lengths and the head bone keeps its place (the rig contract); the bones on the head move out with the drawing.
const HK = 1.14, HPY = 1.64, HAND = { L: 1.17, W: 1.34, T: 1.34, UP: 0.025 };
const hsY = (y) => HPY - HEAD.Y0 + (y - HPY) * HK;     // a model-space height on the head -> its scaled head-bone offset
const LID_Y = hsY(HEAD.EY + 0.018), LID_DROP = 0.034 * HK, BROW_Y = hsY(HEAD.BY), MOUTH_Y = hsY(HEAD.MY);
const LID_Y0 = HEAD.EY + 0.018 - HEAD.Y0, BROW_Y0 = HEAD.BY - HEAD.Y0, MOUTH_Y0 = HEAD.MY - HEAD.Y0;   // the same, unscaled (the bones are made here, then moved out)

// ---------------------------------------------------------------------------------------------
// Body builds (Phase 6 character customisation): how much wider the torso and the limbs are drawn. Only the mesh changes:
// the skeleton, the poses and every contact point stay the same for every build.
// Character wave (A1): a build also shapes the silhouette: sh = the breadth of the upper chest and shoulders, belly = a
// forward round of the stomach (0..1), hips = the breadth of the seat, neck = the neck's thickness. 'broad' and 'stout'
// are new; old saves and look codes only ever name the first three.
export const BUILDS = {
  slight: { torso: 0.87, limb: 0.83, sh: 0.94, belly: 0, hips: 0.94, neck: 0.88 },
  average: { torso: 1, limb: 1, sh: 1, belly: 0, hips: 1, neck: 1 },
  sturdy: { torso: 1.12, limb: 1.2, sh: 1.07, belly: 0.3, hips: 1.06, neck: 1.16 },
  broad: { torso: 1.07, limb: 1.14, sh: 1.14, belly: 0, hips: 0.97, neck: 1.18 },
  stout: { torso: 1.15, limb: 1.1, sh: 1.0, belly: 1, hips: 1.14, neck: 1.12 },
};
const TOPS = ['camp', 'jersey', 'vest', 'jacket', 'coat', 'oilskin', 'smock', 'waistcoat'], SLEEVES = ['short', 'elbow', 'none', 'long'], FEET = ['sandal', 'boot', 'bare', 'shoe', 'moc'], LEGS = ['shorts', 'trousers', 'slops'], HATS = ['bandana', 'cap', 'watch', 'souwester'];
const COATS = { jacket: 1, coat: 1, oilskin: 1, smock: 1 };      // tops that are coats: long sleeves, worn over the belt
// Everything about a look that the mesh is made from: the colours (C), the face (F), the hair and the hat.
function lookOf(opts) {
  const C0 = { ...resolvePalette(opts.palette) };
  if (opts.kit === false && typeof opts.palette === 'object' && opts.palette.shorts && !opts.palette.shortsTrim) C0.shortsTrim = mixHex(opts.palette.shorts, '#f0e4cc', 0.18);      // (a townsperson's cuffs: of their own cloth, not all in the first palette's gold)
  const F = { eyes: 'almond', brows: 'soft', nose: 'straight', beard: 'none', freckles: false, lashes: false, shape: 'oval', age: opts.age ?? '', ...(C0.face ?? {}), ...(opts.face ?? {}) };
  // everybody but a player (opts.vary: a name; or a townsperson's opts, which carry kit or age): what their look leaves open about the
  // face is drawn from their own colours, so no two people share one. A player's face is what the maker shows.
  if (opts.vary || opts.kit === false || opts.age !== undefined) {
    const own = { ...(C0.face ?? {}), ...(opts.face ?? {}) }, src = String(opts.vary ?? '') + C0.skin + C0.hair + C0.shirt + C0.shorts; let h = 2166136261; for (let i = 0; i < src.length; i++) h = Math.imul(h ^ src.charCodeAt(i), 16777619) >>> 0;
    if (!own.shape) F.shape = ['oval', 'square', 'heart', 'round', 'long'][h % 5];
    if (!own.nose) F.nose = ['straight', 'button', 'long', 'broad', 'straight', 'hook'][(h >>> 5) % 6];
    F.mw = 0.92 + ((h >>> 9) % 17) / 100; F.set = ((h >>> 14) % 9 - 4) / 4;
  }
  const pale = col(C0.hair).getHSL({}).l > 0.6;        // white or blond hair: the brows and lashes want to be darker than the hair
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const top = pick(opts.top ?? C0.top, TOPS, 'camp');
  const C = { ...C0,
    top, sleeve: COATS[top] ? 'long' : pick(opts.sleeve ?? C0.sleeve ?? (top === 'waistcoat' ? 'long' : 'short'), SLEEVES, 'short'),
    tuck: COATS[top] || top === 'waistcoat' ? false : opts.tuck ?? C0.tuck ?? true, legs: pick(opts.legs ?? C0.legs, LEGS, 'shorts'), feet: pick(opts.feet ?? C0.feet, FEET, 'sandal'), scarf: opts.scarf ?? C0.scarf ?? true,
    // pieces a look can add (A6, and for the townsfolk's signature pieces, A5): a sash round the waist and an apron (true
    // or a colour), a pipe in the mouth, spectacles
    sash: opts.sash ?? C0.sash ?? false, apron: opts.apron ?? C0.apron ?? false, pipe: !!(opts.pipe ?? C0.pipe), specs: !!(opts.specs ?? C0.specs),
    roll: opts.roll ?? C0.roll ?? true, collar: opts.collar ?? C0.collar ?? true,
    // painted wear (A6): fade = [colour, amount] the shoulders are bleached toward; patch: 'elbows' | 'cuff' (a top's); knees: the
    // trousers' knees patched; salt: 0..1 on the legs' hems
    fade: Array.isArray(opts.fade ?? C0.fade) ? (opts.fade ?? C0.fade) : null, patch: opts.patch ?? C0.patch ?? null, knees: !!(opts.knees ?? C0.knees), salt: clamp(+(opts.salt ?? C0.salt ?? 0) || 0, 0, 1),
    blush: mixHex(C0.skin, '#ff6a5a', 0.1 + 0.26 * col(C0.skin).getHSL({}).l), cheek: mixHex(C0.skin, '#ff6a5a', 0.13), lip: mixHex(C0.skin, '#b8483f', 0.36), lipUp: mixHex(mixHex(C0.skin, '#b8483f', 0.34), C0.skinShade, 0.45), mouth: mixHex(C0.skinShade, '#3d1614', 0.62), skinMid: mixHex(C0.skin, C0.skinShade, 0.55),
    lid: mixHex(C0.skin, C0.skinShade, 0.4), lidUp: mixHex(C0.skin, C0.skinShade, 0.68), lidLow: mixHex(C0.skin, C0.skinShade, 0.5), lash: mixHex(pale ? mixHex(C0.hair, '#3a2a22', 0.7) : C0.hair, '#0c0a0c', 0.45 + 0.3 * col(C0.hair).getHSL({}).l), brow: pale ? mixHex(C0.hair, '#4a3a30', 0.62) : mixHex(C0.hair, '#000000', 0.12),
    freckle: mixHex(C0.skinShade, '#8a4a2a', 0.45), stubble: mixHex(C0.skin, C0.hair, 0.3),
    shirtShade: mixHex(C0.shirt, '#10131c', 0.22), shortsShade: mixHex(C0.shorts, '#10131c', 0.25), hairLight: mixHex(C0.hair, '#ffffff', 0.03 + 0.2 * col(C0.hair).getHSL({}).l), hairShine: mixHex(C0.hair, pale ? '#ffffff' : '#ffe6cc', pale ? 0.4 : 0.022 + 0.3 * col(C0.hair).getHSL({}).l), hatUnder: mixHex(C0.hatEdge, C0.hat, 0.42), hatUnder2: mixHex(C0.hatEdge, C0.hat, 0.26), hairMid: mixHex(C0.hair, pale ? '#8a7a66' : '#ffffff', pale ? 0.1 : 0.01 + 0.12 * col(C0.hair).getHSL({}).l), sole: mixHex(C0.sandal, '#000000', 0.25),
    irisRim: mixHex(C0.iris ?? '#5b3f2b', '#0c0a10', 0.62), irisLight: mixHex(C0.iris ?? '#5b3f2b', '#ffe2b0', 0.17), eyeShade: mixHex(C0.eyeWhite, '#6a5a66', 0.3),
    beltLight: mixHex(C0.belt, '#ffffff', 0.14), accentLight: mixHex(C0.accent, '#ffffff', 0.18), ropeShade: mixHex(C0.rope, '#5a4630', 0.3), bootLight: mixHex(C0.boot, '#ffe0b0', 0.22), bootEdge: mixHex(C0.boot, '#170f0a', 0.32) };
  const hairStyle = HAIR_STYLES.includes(opts.hair) ? opts.hair : (HAIR_STYLES.includes(C.hairStyle) ? C.hairStyle : 'tousle');
  const hatOpt = opts.hat ?? C.wearsHat ?? true, hasHat = !!hatOpt, hatKind = !hasHat ? 'none' : HATS.includes(hatOpt) ? hatOpt : 'hat';
  const build = BUILDS[opts.build ?? C0.build] ? (opts.build ?? C0.build) : 'average';
  const h = +(opts.height ?? C0.height ?? 1), height = h >= 0.9 && h <= 1.08 ? h : 1;      // the whole figure scaled (A1): 0.92 to 1.06 in the maker
  C.noKit = opts.kit === false;      // townsfolk and crew do not wear the player's fishing kit (creel and strap, knife, coil of line)
  return { C, F, hairStyle, hasHat, hatKind, build, height };
}
// buildCharacter(opts): the rig in one call. buildCharacterSteps(opts) makes the same rig for a caller that spreads builds over
// frames (the frame-build ledger, lod.js), its models in slices of about a millisecond:
//   job.step(ms)   builds for about ms (one slice at least); true once every model is made and finish() is all that is left
//   job.finish()   makes whatever is left, puts the rig together (about a millisecond) and returns it
// The first slice waits for the first step(). Nothing may touch the skeleton in between; the rig is the same, bit for bit,
// wherever the slices fall (performance package E; tests/perf/build-steps-node.mjs).
export const RIG_SLICE_MS = 1;
export function buildCharacter(opts = {}) { return makeCharacter(opts, null); }
export function buildCharacterSteps(opts = {}) {
  let rig = null, geos = null, end = 0;
  const M = makeCharacter(opts, () => performance.now() > end);
  const next = () => { const r = M.geos.next(); if (r.done) geos = r.value; };
  return {
    step(ms = RIG_SLICE_MS) { if (!geos) { end = performance.now() + ms; next(); } return !!geos; },
    finish() { if (!rig) { end = Infinity; while (!geos) next(); rig = M.finish(geos); } return rig; },
  };
}
function makeCharacter(opts, steps) {
  let { C, F, hairStyle, hasHat, hatKind, build, height } = lookOf(opts);
  // ---- skeleton ----
  const root = new THREE.Group(); root.name = 'player'; root.rotation.order = 'YXZ';
  root.scale.setScalar(height);     // height (A1): the root scales; a caller's own scale (a child in town) replaces it
  const bones = [];
  const bone = (name, parent, x = 0, y = 0, z = 0, order = null) => {
    const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); if (order) b.rotation.order = order;
    parent.add(b); b.userData.i = bones.length; bones.push(b); return b;
  };
  // A piece of gear shown or hidden with `.visible`: it is skinned into the one mesh, so hiding it scales its bone away.
  const gear = (b) => {
    let vis = true;
    Object.defineProperty(b, 'visible', { configurable: true, enumerable: true, get: () => vis, set: (v) => { vis = !!v; b.scale.setScalar(vis ? 1 : 1e-5); } });
    return b;
  };
  const pelvis = bone('pelvis', root, 0, DIM.pelvisY, 0, 'YXZ');
  const chest = bone('chest', pelvis, 0, DIM.chestY, 0, 'YXZ');
  const neck = bone('neck', chest, 0, DIM.neckY, 0, 'YXZ');
  const head = bone('head', neck, 0, DIM.headY, 0, 'YXZ');
  const eyes = bone('eyes', head, 0, HEAD.EY - 0.017 - HEAD.Y0, 0.1);      // at the lower lid: scale.y closes the eyes
  const brows = bone('brows', head, 0, BROW_Y0, 0.11);
  const hat = gear(bone('hat', head, 0, hmY(1.725), hmZ(-0.012)));
  const hatPivot = bone('hat-pivot', hat);
  const ribbon = bone('hat-ribbon', hatPivot, 0, 0.03 * HEAD.SY, -0.19 * HEAD.SZ);
  const mask = gear(bone('mask', head, 0, hmY(1.64), 0));
  const pony1 = bone('pony-1', head, 0, hmY(1.705), hmZ(-0.15)), pony2 = bone('pony-2', pony1, 0, -0.12 * HEAD.SY, -0.035 * HEAD.SZ);
  const hairB = bone('hair', head, 0, hmY(1.69), 0);          // fringe, tufts and curls sway on this
  const scarf = bone('scarf', chest, 0, 0.335, 0.088);
  const creel = bone('creel', pelvis, 0.135, 0.1, -0.15);      // behind the left hip, clear of the thigh in a long stride (C2)
  const arm = (side) => {
    const sh = bone('shoulder', chest, side * DIM.shX, DIM.shY, 0, 'ZXY');
    const el = bone('elbow', sh, 0, -DIM.upper, 0);
    const hand = bone('hand', el, 0, -DIM.fore, 0);
    const f1 = bone('fingers-1', hand, 0, -0.088, 0), f2 = bone('fingers-2', f1, 0, -0.044, 0);
    const th = bone('thumb', hand, -side * 0.012, -0.03, 0.036);
    return { sh, el, hand, f1, f2, th, side };
  };
  const leg = (side) => {
    const hip = bone('hip', pelvis, side * DIM.hipX, 0, 0, 'ZXY');
    const knee = bone('knee', hip, 0, -DIM.thigh, 0);
    const foot = bone('foot', knee, 0, -DIM.shin, 0);
    const fin = gear(bone('fin', foot));
    return { hip, knee, foot, fin, side };
  };
  const L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1);
  // face bones (after the limbs, so the older bones keep their places in the skeleton)
  const iris = bone('iris', eyes), lids = bone('lids', head, 0, LID_Y0, 0.1), mouth = bone('mouth', head, 0, MOUTH_Y0, 0.1);
  // the character wave's bones, at the end of the list so every older bone keeps its index: the index finger (B6), a
  // third link for long hair (B5), and the cloth: two coat-skirt flaps and a sash end (A6)
  for (const ar of [L, R]) { ar.i1 = bone('index-1', ar.hand, 0, -0.088, 0.031); ar.i2 = bone('index-2', ar.i1, 0, -0.044, 0); }
  const pony3 = bone('pony-3', pony2, 0, -0.11 * HEAD.SY, -0.01);
  const skirtL = bone('skirt-l', pelvis, 0.085, 0.12, -0.17), skirtR = bone('skirt-r', pelvis, -0.085, 0.12, -0.17), sash = bone('sash', pelvis, 0.15, 0.13, 0.05), apronB = bone('apron', pelvis, 0, 0.13, 0.14);
  // each brow and each corner of the mouth on its own bone (worry, a frown, a smile), and the straw hat's brim in two halves
  const browL = bone('brow-l', brows, 0.05, 0, 0), browR = bone('brow-r', brows, -0.05, 0, 0), mouthL = bone('mouth-l', mouth, 0.024, 0, 0), mouthR = bone('mouth-r', mouth, -0.024, 0, 0);
  const brimF = bone('brim-f', hatPivot, 0, 0.012, 0.15), brimB = bone('brim-b', hatPivot, 0, 0.012, -0.17);
  // the bigger head and hands (A1): move every bone on them out with the drawing
  head.traverse((b) => { if (b === head) return; const p = b.position; if (b.parent === head) p.set(p.x * HK, hsY(HEAD.Y0 + p.y), p.z * HK); else p.multiplyScalar(HK); });
  for (const ar of [L, R]) ar.hand.traverse((b) => { if (b !== ar.hand) b.position.multiply(_v.set(HAND.T, HAND.L, HAND.W)); });
  for (const ar of [L, R]) for (const b of [ar.f1, ar.i1, ar.th]) b.position.y += HAND.UP;     // the hand is drawn from 0.835, its bone sits at 0.81: each finger turns at its own knuckle (a closed fist showed loose fingertips)
  root.updateMatrixWorld(true);
  const W = (b) => b.getWorldPosition(new THREE.Vector3());
  const rigid = (b) => { const i = b.userData.i; return (x, y, z, o) => { o[0] = i; o[1] = i; o[2] = 0; }; };
  // top bone above y0, bottom bone below, blended over +-band
  const hinge = (top, bot, y0, band) => { const a = top.userData.i, b = bot.userData.i; return (x, y, z, o) => { o[0] = a; o[1] = b; o[2] = sstep((y0 + band - y) / (2 * band)); }; };

  let suitBare = false;   // set while the bathing costume is made for the maker's picture (opts.suit.bare): no knife and no creel strap over it
  // (in slices, as Geo.buildSteps: it yields between parts of the body when due() says so)
  const makeGeo = (lo) => { const it = makeGeoSteps(lo, NEVER); for (;;) { const r = it.next(); if (r.done) return r.value; } };
  function* makeGeoSteps(lo, due) {
  const g = new Geo(); g.lo = lo;
  g.hk = []; head.traverse((b) => { if (b.isBone) g.hk[b.userData.i] = true; });
  { const B = BUILDS[build]; if (B.torso !== 1 || B.limb !== 1) {
    g.wid = []; const set = (b, k, x) => { g.wid[b.userData.i] = [k, x]; };
    set(pelvis, B.torso, 0); set(chest, B.torso, 0);
    for (const ar of [L, R]) { set(ar.sh, B.limb, ar.side * DIM.shX); set(ar.el, B.limb, ar.side * DIM.shX); }
    for (const lg of [LL, RL]) { set(lg.hip, B.limb, lg.side * DIM.hipX); set(lg.knee, B.limb, lg.side * DIM.hipX); }
  }
  if (B.sh !== 1 || B.belly || B.hips !== 1 || B.neck !== 1) {
    const TB = []; for (const b of [pelvis, chest, scarf, sash, skirtL, skirtR, apronB]) TB[b.userData.i] = true;
    const ni = neck.userData.i, pi = pelvis.userData.i;
    g.warp = (w, o) => {
      const [x, y, z] = w;
      if (o[0] === ni) { w[0] = x * B.neck; w[2] = z * B.neck; return; }
      if (!TB[o[0]] && !TB[o[1]]) return;
      const shK = lerp(1, B.sh, sstep((y - 1.2) / 0.16) * (1 - sstep((y - 1.4) / 0.06)));
      const hipK = o[0] === pi ? lerp(B.hips, 1, sstep((y - 0.98) / 0.12)) : 1;
      const bump = B.belly * Math.exp(-(((y - 1.1) / 0.12) ** 2));
      w[0] = x * shK * hipK * (1 + 0.1 * bump);
      w[2] = z * (1 + 0.05 * bump) + (z > 0 ? 0.1 * bump * Math.min(1, z / 0.12) * (1 - 0.6 * Math.min(1, Math.abs(x) / 0.2)) : 0);
    };
  } }
  // colour gradients (C3): cloth a shade darker toward the hem and on the inner side of the limbs and under folds, a
  // little lighter where it faces the sky; plus the item's painted wear (A6). Skin, the face and the hair are left as they are.
  { const TOPC = new Set([C.shirt, C.stripe, C.shirtShade, C.trim]), LEGC = new Set([C.shorts, C.shortsTrim, C.shortsShade]), SKINC = new Set([C.skin, C.skinShade, C.skinMid, C.blush, C.cheek, C.freckle, C.stubble]);
    const HAIRC = new Set([C.hair, C.hairMid, C.hairLight, C.hairShine]);
    g.dryOf = new Set([C.skin, C.skinShade, C.blush, C.cheek, C.lip, C.lipUp, C.skinMid, C.lid, C.lidUp, C.lidLow, C.freckle, C.stubble, C.eyeWhite, C.eyeShade, C.eyeLight, C.iris, C.irisRim, C.irisLight, C.eye, C.mouth]);
    g.kindOf = (hex) => (SKINC.has(hex) ? 4 : HAIRC.has(hex) ? 5 : TOPC.has(hex) ? 1 : LEGC.has(hex) ? 2 : 3);
    const bl = col(C.blush), ss = col(C.skinShade), G2 = (x, y, sx, sy) => Math.exp(-(x * x) / (sx * sx) - (y * y) / (sy * sy));
    const fade = C.fade ? col(C.fade[0]) : null, fk = C.fade ? clamp(+C.fade[1] || 0.5, 0, 1) : 0, salt = C.salt, sc = col('#ece6d2');
    g.shade = (x, y, z, nx, ny, nz, kind, c) => {
      if (kind === 4) {      // skin: warm on the cheeks, the nose and the ears, a shade under the brow, the jaw and the hands' undersides
        if (y > 1.44) { const hx = Math.abs(x) / HK, hy = HPY + (y - HPY) / HK, front = z > 0.02 ? 1 : 0;
          const w = front * (0.62 * G2(hx - 0.07, hy - HEAD.EY + 0.04, 0.03, 0.024) + 0.42 * G2(hx, hy - HEAD.EY + 0.044, 0.02, 0.016)) + (hx > HEAD.RX * 1.03 ? 0.35 : 0);
          c[0] += (bl.r - c[0]) * w; c[1] += (bl.g - c[1]) * w; c[2] += (bl.b - c[2]) * w;
          const d = Math.min(0.75, front * 0.5 * G2(hx - 0.046, hy - HEAD.EY - 0.024, 0.026, 0.013) + 0.55 * sstep((HEAD.C - 0.105 - hy) / 0.05) * sstep((-ny - 0.05) / 0.5) + (y < 1.5 ? 0.45 : 0) * (1 - front));
          c[0] += (ss.r - c[0]) * d; c[1] += (ss.g - c[1]) * d; c[2] += (ss.b - c[2]) * d;
        } else if (ny < 0) { const d = -ny * 0.3; c[0] += (ss.r - c[0]) * d; c[1] += (ss.g - c[1]) * d; c[2] += (ss.b - c[2]) * d; }
        return;
      }
      if (kind === 5) { const f = 0.86 + 0.2 * sstep((y - 1.5) / 0.3); c[0] = Math.min(1, c[0] * f); c[1] = Math.min(1, c[1] * f); c[2] = Math.min(1, c[2] * f); return; }
      let f = kind === 1 ? 0.92 + 0.12 * sstep((y - 0.98) / 0.42) : kind === 2 ? 0.9 + 0.1 * sstep((y - 0.12) / 0.85) : 0.95 + 0.05 * sstep(y / 1.4);
      if (ny < 0) f *= 1 + 0.1 * ny;
      else if (ny > 0.6) f *= 1 + 0.12 * (ny - 0.6);
      const ax = Math.abs(x), inner = -nx * Math.sign(x);
      if (inner > 0 && (kind === 2 || (kind === 1 && ax > 0.17 && y < 1.3))) f *= 1 - 0.1 * inner;
      c[0] *= f; c[1] *= f; c[2] *= f;
      if (kind === 1 && fade) { const t = fk * sstep((y - 1.24) / 0.14) * (0.55 + 0.45 * Math.max(0, ny)); c[0] += (fade.r - c[0]) * t; c[1] += (fade.g - c[1]) * t; c[2] += (fade.b - c[2]) * t; }
      if (kind === 2 && salt > 0) { const t = salt * 0.45 * (1 - sstep((y - 0.08) / 0.3)) * (0.55 + 0.45 * Math.sin(x * 97 + z * 61 + y * 40)); c[0] += (sc.r - c[0]) * t; c[1] += (sc.g - c[1]) * t; c[2] += (sc.b - c[2]) * t; }
      c[0] = clamp(c[0], 0, 1); c[1] = clamp(c[1], 0, 1); c[2] = clamp(c[2], 0, 1);
    };
  }
  // Shorts and trousers in one piece, waist to hem: rings round the hips that part at the crotch into the two legs and share
  // their points there, so there is no seat drawn apart from the legs. Each side is made for the left and mirrored, in final
  // space (the builds' factors are put in here, since neither leg may cross the middle). The cloth bends at the hip in one
  // smooth fold: lowest at the outside, and the crotch itself stays with the pelvis.
  // m: points from the outside to the front seam; inn: points on the inside of a leg; lod 0 near, 1 far, 2 crowd.
  const legwear = (lod) => {
    const B = BUILDS[build], T = B.torso, Q = B.limb, m = lod ? 2 : 3, inn = lod === 2 ? 1 : lod ? 3 : 5, n = 2 * m + 1 + inn;
    const cloth = C.legs !== 'shorts', slops = C.legs === 'slops', warp = g.warp, pi = pelvis.userData.i;
    const CX = m === 3 ? [1, 0.87, 0.55, 0] : [1, 0.68, 0], CZ = m === 3 ? [0, 0.56, 0.94, 1] : [0, 0.82, 1], AN = m === 3 ? [0, 45, 88, 128] : [0, 68, 128], put = [0, 0, 0], own = [pi, pi, 0];
    // half a ring round the hips: rx, rz, z, then the depth at the seam and beside it (1 = the plain ellipse), front and back
    const half = (y, rx, rz, z0, fs = 1, fb = 1, bs = 1, bb = 1, drop = 0) => { const R = []; for (let k = -m; k <= m; k++) { const j = Math.abs(k), e = j === m ? (k > 0 ? fs : bs) : j === m - 1 ? (k > 0 ? fb : bb) : 1; R.push([rx * CX[j], y - (j === m ? drop : 0), z0 + Math.sign(k) * rz * CZ[j] * e]); } return R; };
    const wide = (p) => { put[0] = p[0] * T; put[1] = p[1]; put[2] = p[2] * T; if (warp) warp(put, own); return [put[0], put[1], put[2]]; };
    const thigh = DIM.hipX + 0.1 * Q, hip = Math.max(0.168 * T * B.hips, DIM.hipX + 0.09 * Q), fork = Math.max(thigh, lerp(hip, thigh, 0.6));
    const up = [half(1.02, 0.15, 0.108, 0.004).map(wide)];
    if (lod < 2) { const R = half(0.945, 0.162, 0.119, 0.002).map(wide), k = Math.max(1, lerp(up[0][m][0], hip, 0.45) / R[m][0]); for (const p of R) p[0] *= k; up.push(R); }
    up.push(half(0.875, hip, 0.12 * T, 0, 1, 1.03, 0.95, 1));
    up.push(half(0.805, fork, 0.118 * lerp(T, Q, 0.4), 0.001, 1, 1.04, 0.86, 0.94, 0.012));
    // the legs: [y, rx, rz, z, how far out from the hip's own line, fold, colour of the band above it]
    const skin0 = DIM.hipX - 0.071 * Q, gap = cloth ? 0.007 : clamp(skin0 - 0.007, 0.004, 0.017), S = C.shorts, H = C.shortsTrim, LG = [];
    if (!cloth) LG.push([0.72, 0.092, 0.112, 0.003, 0.01, 0.012, S], [0.64, 0.09, 0.115, 0.002, 0.013, 0.026, S], [0.56, 0.09, 0.118, 0.002, 0.017, 0.03, S], [0.535, 0.09, 0.118, 0.002, 0.017, 0.03, H]);
    else {
      const padAt = (y) => (slops ? 0.02 + 0.042 * (1 - clamp((y - 0.1) / 0.5, 0, 1)) : 0.017), cuffY = C.roll ? (slops ? 0.3 : 0.245) : 0.1, wd = padAt(cuffY) - 0.017;
      LG.push([0.715, 0.092, 0.114, 0.002, 0.009, 0.012, S], [0.6, slops ? 0.094 : 0.088, 0.101, 0, 0.006, 0.026, S]);
      for (const [y, rx, rz, z] of [[0.52, 0.07, 0.077, 0.002], [0.47, 0.065, 0.07, 0.007], [0.43, 0.061, 0.067, -0.002], [0.35, 0.068, 0.077, -0.016], [0.245, 0.058, 0.064, -0.011]]) if (y > cuffY + 0.049) LG.push([y, rx + padAt(y), rz + padAt(y), z, 0, y > 0.4 && y < 0.5 ? 0.05 : 0.032, S]);
      LG.push([cuffY + 0.044, 0.076 + wd, 0.082 + wd, -0.012, 0, 0, S], [cuffY + 0.034, 0.084 + wd, 0.09 + wd, -0.012, 0, 0.012, H], [cuffY - 0.002, 0.083 + wd, 0.089 + wd, -0.011, 0, 0.012, H], [cuffY - 0.012, 0.075 + wd, 0.081 + wd, -0.011, 0, 0, H]);      // and the rolled cuff
    }
    if (lod) for (let i = LG.length - 1; i >= 0; i--) if (lod === 2 ? (cloth ? i !== LG.length - 1 && LG[i][0] !== 0.47 : i < 3) : LG[i][0] === 0.47 || LG[i][0] === 0.64) LG.splice(i, 1);
    g.wid = g.warp = null;
    // the light falls over the hips as over one smooth barrel down to the fork, or its folds would shade as a patch of their own
    g.proxy({ c: [0, 0.9, 0], r: [fork, 0.5, 0.12 * T], w: (u) => 0.9 * sstep((u + 0.34) / 0.14) });
    for (const lg of [LL, RL]) {
      const s = lg.side, hi = lg.hip.userData.i, ki = lg.knee.userData.i, F = up[up.length - 1], f0 = F[2 * m], b0 = F[0];
      g.flip = false;
      const quad = (a, b, c, d, hex) => { const v = (p) => [p[0] * s, p[1], p[2]]; if (s > 0) { g.tri(v(a), v(b), v(c), hex); g.tri(v(b), v(d), v(c), hex); } else { g.tri(v(a), v(c), v(b), hex); g.tri(v(b), v(c), v(d), hex); } };
      const top = F.slice(); for (let j = 1; j <= inn; j++) { const t = j / (inn + 1); top.push([0, lerp(f0[1], b0[1], t) - 0.036 * Math.sin(PI * t), lerp(f0[2], b0[2], t)]); }      // under the crotch, front to back
      const rings = [top];
      LG.forEach(([y, rx, rz, z0, off, fold], i) => {
        const R = [], c = DIM.hipX + off * Q, lim = lerp(gap, 0.006, clamp((y - 0.56) / 0.16, 0, 1));
        for (let k = 0; k < n; k++) {
          const a = (k <= 2 * m ? Math.sign(k - m) * AN[Math.abs(k - m)] : lerp(AN[m], 360 - AN[m], (k - 2 * m) / (inn + 1))) * PI / 180, w = Q * (1 + fold * Math.sin((cloth && y < 0.55 ? 3 : 4) * a + s + i * 0.9 + 2.7));
          let x = rx * w * Math.cos(a); if (x < 0 && c - rx * w < lim) x *= (c - lim) / (rx * w);      // each leg keeps to its own side
          R.push([c + x, y, z0 + rz * w * Math.sin(a)]);
        }
        rings.push(R);
      });
      g.part((x, y, z, o) => {
        if (y < 0.6) { o[0] = hi; o[1] = ki; o[2] = sstep((0.51 - y) / 0.1); return; }
        const ax = Math.abs(x), u = sstep(ax / 0.11); o[0] = pi; o[1] = hi; o[2] = ax < 1e-4 ? 0 : sstep((lerp(0.8, 0.955, u) - y) / lerp(0.09, 0.17, u));
      }, 56);
      if (s < 0) g.g--;      // both sides smooth into one another along the seams
      for (let i = 0; i < up.length - 1; i++) for (let k = 0; k < 2 * m; k++) quad(up[i + 1][k], up[i][k], up[i + 1][k + 1], up[i][k + 1], S);
      for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const q = (k + 1) % n; quad(rings[i + 1][k], rings[i][k], rings[i + 1][q], rings[i][q], lod === 2 ? S : LG[i][6]); }
      const L = rings[rings.length - 1], mid = [0, 0, 0]; for (const p of L) for (let j = 0; j < 3; j++) mid[j] += p[j] / n;
      for (let k = 0; k < n; k++) { const a = L[k], b = L[(k + 1) % n], v = (p) => [p[0] * s, p[1], p[2]]; if (s > 0) g.tri(v(mid), v(a), v(b), C.shortsShade); else g.tri(v(mid), v(b), v(a), C.shortsShade); }
    }
    g.proxy(null); g.warp = warp; g.wid = wid0;
  };
  const wid0 = g.wid;
  if (lo === 2) return yield* crowdGeo(g, due, legwear);
  const N = 12;   // radial segments of the body tubes
  const tucked = !!C.tuck, top = C.top, legs = C.legs, feet = C.feet;

  if (due()) yield;
  // ---- hips: the shorts or trousers, the belt and what hangs from it ----
  legwear(lo ? 1 : 0);
  if (due()) yield;
  g.part(rigid(pelvis));
  g.loft([[0.99, 0.156, 0.114, 0.004], [0.998, 0.164, 0.121, 0.004], [1.036, 0.164, 0.121, 0.004], [1.044, 0.154, 0.112, 0.004]], N, [C.belt, C.belt, C.beltLight], { e: 0.88, capB: false, capT: false });
  if (tucked) g.box(0.052, 0.04, 0.016, C.buckle, 0, 1.017, 0.125);
  g.det(() => { if (!tucked) return; g.box(0.03, 0.02, 0.018, C.belt, 0, 1.017, 0.126); g.box(0.03, 0.03, 0.012, C.belt, 0.05, 1.017, 0.122, 0, 0.2, 0); });   // the buckle's window, the belt's tail in its keeper
  // a dive knife in its sheath on the right hip, hung from the belt (not in the maker's picture of the bathing costume: suit.bare)
  if (!suitBare && !C.noKit) {
  g.box(0.03, 0.15, 0.046, C.strap, -0.172, 0.925, 0.012, 0.12, 0, 0.06);
  g.box(0.026, 0.07, 0.03, C.accent, -0.167, 1.03, 0.026, 0.12, 0, 0.06);
  g.det(() => {
    g.box(0.034, 0.014, 0.038, C.buckle, -0.165, 1.068, 0.03, 0.12, 0, 0.06);          // pommel
    g.box(0.036, 0.016, 0.05, C.bagLight, -0.17, 0.985, 0.019, 0.12, 0, 0.06);         // the sheath's keeper strap
    for (const bx of [-0.09, 0.09]) g.box(0.02, 0.058, 0.012, C.shortsShade, bx, 1.017, 0.119 - Math.abs(bx) * 0.08);   // belt loops
  });
  }
  if (!C.noKit) {      // a coil of line on the back of the belt, right side
  g.at(TRS(-0.088, 0.945, -0.118, 0.1, 0.42, 0.1));
  g.add(new THREE.TorusGeometry(0.05, 0.0135, lo ? 4 : 5, lo ? 7 : 11), null, C.rope);
  g.det(() => {
    g.add(new THREE.TorusGeometry(0.044, 0.0125, 5, 10), TRS(0.004, -0.004, -0.014, 0.12, 0, 0.5), C.ropeShade);
    g.box(0.022, 0.085, 0.02, C.strap, 0, 0.05, -0.004);                                 // the loop it hangs from
    g.box(0.03, 0.022, 0.034, C.rope, 0.004, -0.05, -0.004, 0, 0, 0.2);                  // a turn of whipping
  });
  g.at(null);
  }

  if (due()) yield;
  // ---- legs ----
  const cloth = legs !== 'shorts', slops = legs === 'slops';      // slops: the wide-legged trousers of sailors of the period
  for (const lg of [LL, RL]) {
    if (due()) yield;
    const s = lg.side, hx = s * DIM.hipX;
    if (due()) yield;
    g.part(rigid(lg.hip));
    g.det(() => {       // a cargo pocket with a buttoned flap on the outside of each leg
      const px = hx + s * 0.1015;
      g.box(0.014, 0.105, 0.098, C.shortsShade, px, 0.705, 0.004, 0, 0, s * 0.03);
      g.box(0.02, 0.034, 0.106, C.shortsTrim, px + s * 0.002, 0.762, 0.004, 0, 0, s * 0.03);
      g.box(0.012, 0.014, 0.014, C.buckle, px + s * 0.012, 0.752, 0.004);
    });
    if (due()) yield;
    g.part(hinge(lg.hip, lg.knee, 0.46, 0.05), 60);
    // the leg: ankle, calf, knee, and up into the hem, where it narrows out of the cloth's way; boots take the bottom of it.
    const boot = feet === 'boot', shoe = feet === 'shoe' || feet === 'moc', shod = shoe ? 0.105 : 0.24;   // shod: the top of the boot or shoe
    const cuffY = C.roll ? (slops ? 0.3 : 0.245) : 0.1;     // trousers rolled above the ankle, or down to it (over the boots): legwear() draws them
    const LS = [[0.06, 0.042, 0.046, -0.004], [0.1, 0.043, 0.047, -0.004], [0.245, 0.058, 0.064, -0.011], [0.35, 0.068, 0.077, -0.016], [0.43, 0.061, 0.067, -0.002], [0.47, 0.065, 0.069, 0.007], [0.52, 0.07, 0.075, 0.002], [0.575, 0.05, 0.055, 0]].filter((r) => !cloth || r[0] <= cuffY);   // stronger calves and ankles (A1)
    if (cloth) LS.push([cuffY + 0.03, 0.045, 0.05, -0.008]);
    if (due()) yield;
    g.loft(LS.map((r) => { const w = (boot && r[0] <= 0.25) || (shoe && r[0] <= 0.1) ? 0.011 : 0; return [r[0], r[1] + w, r[2] + w, r[3], hx]; }), 10, LS.map((r) => ((boot || shoe) && r[0] < shod ? C.boot : C.skin)));
    if (due()) yield;
    g.part(rigid(lg.knee), 50);
    if (boot && !(cloth && !C.roll)) g.loft([[0.238, 0.073, 0.079, -0.011, hx], [0.262, 0.076, 0.082, -0.011, hx], [0.272, 0.069, 0.075, -0.011, hx]], 10, C.bootEdge, { capB: false, capTCol: C.sole });   // the boot's rim
    if (shoe && !(cloth && !C.roll)) g.loft([[0.094, 0.053, 0.057, -0.004, hx], [0.108, 0.056, 0.06, -0.004, hx], [0.116, 0.051, 0.055, -0.004, hx]], 10, C.bootEdge, { capB: false, capTCol: C.sole });   // the shoe's collar
    if (!cloth) g.part((x, y, z, o) => { o[0] = lg.hip.userData.i; o[1] = lg.knee.userData.i; o[2] = 0.5; }, 60);   // (halfway between thigh and shin, so it stays on the point of a bent knee)
    g.det(() => { if (!cloth) g.blob(hx, 0.452, 0.045, 0.036, 0.034, 0.018, C.skin, 0, 0, 0, 7, 4); });      // kneecap
    if (cloth && C.knees) g.at(TRS(hx, 0.46, slops ? 0.105 : 0.093, -0.05)).add(new THREE.CircleGeometry(0.05, 7), TRS(0, 0, 0, 0, 0, 0, 1, 1.25, 1), C.shortsShade).at(null);   // the knees doubled with a patch (A6)
    // foot: a rounded wedge, on a sandal or in a boot
    if (due()) yield;
    g.part(rigid(lg.foot), 60);
    g.setBase(new THREE.Matrix4().makeTranslation(hx, 0, 0.02).multiply(new THREE.Matrix4().makeScale(1.17, 1, 1.07)).multiply(new THREE.Matrix4().makeTranslation(-hx, 0, -0.02)));   // feet that sit flat and wide (A1)
    if (boot || shoe) {
      g.at(TRS(hx, 0.066, 0, PI / 2, 0, 0));
      g.loft([[-0.072, 0.03, 0.022, 0.03], [-0.052, 0.048, 0.04, 0.024], [0.0, 0.054, 0.046, 0.016], [0.06, 0.056, 0.036, 0.026], [0.12, 0.058, 0.03, 0.032], [0.165, 0.052, 0.026, 0.036], [0.19, 0.032, 0.016, 0.042]], 10, C.boot);
      g.at(TRS(hx, 0, 0));
      g.prism([[-0.05, -0.08], [0.05, -0.08], [0.064, 0.06], [0.06, 0.16], [0.034, 0.2], [-0.034, 0.2], [-0.06, 0.16], [-0.064, 0.06]], 0.0, 0.022, C.sole, C.sole);
      if (boot) g.det(() => g.box(0.105, 0.012, 0.012, C.bootLight, 0, 0.07, 0.055, -0.5));   // the seam over the instep
      else if (feet === 'moc') g.det(() => { g.at(TRS(hx, 0.084, 0.11, -0.32)).add(new THREE.RingGeometry(0.028, 0.034, 8, 1, 0, PI), TRS(0, 0, 0, -PI / 2, 0, PI), C.bootLight).at(TRS(hx, 0, 0)); });   // soft deck shoes: no laces, a stitched seam over the toes
      else g.det(() => { for (let k = 0; k < 3; k++) g.box(0.07, 0.008, 0.012, C.bootLight, 0, 0.075 - k * 0.006, 0.07 + k * 0.03, -0.5); });   // laces
    } else {
      g.at(TRS(hx, 0.06, 0, PI / 2, 0, 0));          // loft axis (y) -> forward (z); loft z -> down
      g.loft([[-0.062, 0.024, 0.016, 0.03], [-0.045, 0.038, 0.03, 0.026], [0.0, 0.043, 0.036, 0.02], [0.05, 0.047, 0.027, 0.03], [0.1, 0.051, 0.019, 0.036], [0.145, 0.047, 0.014, 0.04], [0.172, 0.03, 0.009, 0.043]], 10, C.skin);
      g.at(TRS(hx, 0, 0));
      g.det(() => { for (let k = 0; k < 4; k++) { const q = -lg.side * (k - 1.5), big = k === 0 ? 1.35 : 1 - k * 0.07; g.blob(q * 0.0215, 0.026, 0.168 - k * 0.0065, 0.0105 * big, 0.0095 * big, 0.018, C.skin, 0.15, 0, 0, 5, 3); } });   // toes
      if (feet === 'sandal') {
        g.prism([[-0.044, -0.07], [0.044, -0.07], [0.058, 0.06], [0.054, 0.15], [0.03, 0.185], [-0.03, 0.185], [-0.054, 0.15], [-0.058, 0.06]], 0.0, 0.018, C.sole, C.sandal);
        // two straps crossed over the forefoot and one round the ankle, lying on the skin
        const strap = (za, zb) => { const n = lo ? 2 : 6, r = (dz) => Array.from({ length: n + 1 }, (_, k) => { const x = lerp(-0.056, 0.056, k / n), z = lerp(za, zb, k / n) + dz, m = clamp((z - 0.02) / 0.13, 0, 1), top = lerp(0.062, 0.036, m), c = lerp(0.03, 0.022, m); return [x, Math.max(0.017, c + (top - c) * Math.sqrt(Math.max(0, 1 - (x / 0.0535) ** 2)) + 0.003), z]; }); g.ribbon([r(0.012), r(-0.012)], C.accent); };
        strap(0.045, 0.125); strap(0.125, 0.045);
        g.det(() => { g.loft([[0.074, 0.0392, 0.0462, -0.0025], [0.088, 0.0392, 0.0462, -0.0025]], 10, C.accent, { capB: false, capT: false }); g.ribbon([[[0.013, 0.018, -0.0655], [-0.013, 0.018, -0.0655]], [[0.012, 0.05, -0.0635], [-0.012, 0.05, -0.0635]], [[0.01, 0.082, -0.0495], [-0.01, 0.082, -0.0495]]], C.accent); });
      }
    }
    g.setBase(null);
    // fin: a foot pocket and a long blade
    if (due()) yield;
    g.part(rigid(lg.fin), 40);
    g.at(TRS(hx, 0.06, 0));
    g.prism([[-0.062, -0.075], [0.062, -0.075], [0.068, 0.17], [-0.068, 0.17]], -0.064, 0.012, C.gear);
    g.prism([[-0.06, 0.13], [0.06, 0.13], [0.1, 0.36], [0.15, 0.66], [0.05, 0.615], [0, 0.585], [-0.05, 0.615], [-0.15, 0.66], [-0.1, 0.36]], -0.058, -0.036, C.fin);
    g.box(0.028, 0.014, 0.38, C.finTrim, 0, -0.03, 0.37);
    g.det(() => { g.box(0.024, 0.012, 0.27, C.finTrim, 0.07, -0.031, 0.44, 0, 0.15, 0); g.box(0.024, 0.012, 0.27, C.finTrim, -0.07, -0.031, 0.44, 0, -0.15, 0); g.box(0.15, 0.03, 0.02, C.gear, 0, 0.0, -0.08); });
    g.at(null);
  }

  if (due()) yield;
  // ---- torso: a camp shirt, a striped jersey or a work vest; tucked into the belt or worn loose ----
  if (due()) yield;
  const loose = !tucked && (C.top === 'camp' || C.top === 'jersey' || C.top === 'vest' || C.top === 'waistcoat');
  { const hg = hinge(chest, pelvis, 1.06, 0.075), sl = skirtL.userData.i, sr = skirtR.userData.i, pi = pelvis.userData.i;      // a shirt worn loose: its tail hangs behind on the two bones the coat's skirts use
    if (due()) yield;
    g.part(loose ? (x, y, z, o) => { if (y < 1.0 && z < -0.02) { o[0] = pi; o[1] = x > 0 ? sl : sr; o[2] = sstep((1.0 - y) / 0.05) * sstep((-z - 0.02) / 0.08) * sstep(Math.abs(x) / 0.02); } else hg(x, y, z, o); } : hg, 58); }
  if (due()) yield;
  const TP = tucked
    ? [[1.038, 0.15, 0.11, 0.004], [1.056, 0.178, 0.132, 0.005], [1.085, 0.177, 0.131, 0.005], [1.15, 0.16, 0.119, 0.006], [1.2, 0.172, 0.123, 0.007], [1.245, 0.186, 0.129, 0.009]]
    : [[lo ? 0.965 : 0.938, 0.193, 0.147, 0.003], [1.0, 0.185, 0.139, 0.004], [1.08, 0.176, 0.132, 0.005], [1.15, 0.163, 0.12, 0.006], [1.2, 0.172, 0.123, 0.007], [1.245, 0.186, 0.129, 0.009]];
  TP.push([1.275, 0.197, 0.133, 0.01], [1.31, 0.205, 0.132, 0.009], [1.35, 0.207, 0.123, 0.005], [1.385, 0.184, 0.106, 0], [1.415, 0.132, 0.092, -0.004], [1.442, 0.084, 0.076, -0.006]);   // a broader chest over a narrower waist (A1)
  if (C.top === 'vest') TP.splice(TP.findIndex((r) => r[0] === 1.415), 0, [1.4, 0.158, 0.099, -0.002]);      // (the ring its bound neck starts from)
  // the coats (A6): each its own cut. A short wool jacket ends just over the hips; the pilot's coat a little lower, with two
  // skirts at the back that swing; the oilskin and the smock are cut loose and long, flaring over the hips
  const coat = !!COATS[top], CUT = { jacket: [0.014, 0.93, 0.198, 0.152], coat: [0.018, 0.92, 0.204, 0.158], oilskin: [0.024, 0.865, 0.236, 0.184], smock: [0.022, 0.855, 0.232, 0.18] }[top];
  if (CUT) { TP[0] = [CUT[1], CUT[2], CUT[3], 0.004]; for (let i = 1; i < TP.length - 2; i++) TP[i] = [TP[i][0], TP[i][1] + CUT[0], TP[i][2] + CUT[0], TP[i][3]]; }
  if (top === 'waistcoat') TP[0] = [0.95, 0.186, 0.14, 0.004];
  const torsoAt = (y) => { let i = 0; while (i < TP.length - 2 && TP[i + 1][0] < y) i++; const a = TP[i], b = TP[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
  const hemF = top === 'waistcoat' ? (i, a) => [1, i === 0 ? -0.045 * Math.max(0, Math.sin(a)) ** 6 : 0]      // the waistcoat's front comes down to a point
    : (i, a) => (tucked ? (i === 1 || i === 2 ? [1 + 0.016 * Math.sin(7 * a + 0.6), i === 1 ? 0.004 * Math.sin(5 * a) : 0] : [1, 0])
    : (i === 0 ? [1 + 0.04 * Math.sin(6 * a + 0.6), 0.006 * Math.sin(3 * a)] : i === 1 ? [1 + 0.022 * Math.sin(6 * a + 0.6), 0] : i === 2 ? [1 + 0.008 * Math.sin(6 * a + 0.6), 0] : [1, 0]));
  // the pull of the cloth: long folds that wind up from the belt (or fall from the chest), flat over the ribs
  const fold = (y, a) => 0.021 * Math.exp(-(((y - (tucked ? 1.1 : 1.06)) / (tucked ? 0.055 : 0.1)) ** 2)) * (Math.sin(5 * a + y * 26) + 0.5 * Math.sin(3 * a - y * 17 + 1)) * (0.45 + 0.55 * Math.abs(Math.cos(a)));
  let TS = TP, TC;
  if (top === 'jersey') {         // hoops all the way up: more rings, alternating colours
    const y0 = TP[0][0]; TS = [];
    const ys = lo ? [y0, 1.06, 1.15, 1.245, 1.31] : [y0, y0 + 0.02, 1.06, 1.105, 1.15, 1.195, 1.24, 1.285, 1.33];
    for (const y of ys) TS.push(torsoAt(y));
    TS.push(TP[TP.length - 4], TP[TP.length - 3], TP[TP.length - 2], TP[TP.length - 1]);
    TC = TS.map((r, i) => (i < ys.length - 1 ? (i % 2 ? C.stripe : C.shirt) : C.shirt));
  } else if (top === 'vest') {    // a sleeveless work vest: bare shoulders
    TC = TP.map((r) => (r[0] >= 1.415 ? C.skin : r[0] === 1.4 ? C.trim : C.shirt));
  } else if (top === 'smock') TC = TP.map((r, i) => (i === 0 ? C.shirtShade : r[0] >= 1.31 ? C.trim : C.shirt));   // the yoke across the shoulders in a darker cloth
  else if (top === 'waistcoat') TC = TP.map((r) => (r[0] >= 1.385 ? C.stripe : C.shirt));   // the shirt shows at the shoulders
  else if (coat) TC = TP.map((r, i) => (i === 0 ? C.shirtShade : C.shirt));   // a coat in one cloth, its hem a shade darker
  else TC = TP.map((r) => (r[0] === 1.2 ? C.stripe : C.shirt));      // camp shirt with one chest band
  if (due()) yield;
  g.loft(TS, lo ? 14 : 20, TC, { e: 0.9, capBCol: C.shirtShade, capT: false, f: lo ? hemF : (i, a) => { const h = hemF(i, a); if (TS[i][0] > 1.045 && TS[i][0] < 1.25) h[0] += coat ? 0 : fold(TS[i][0], a); return h; } });
  // the front of the torso at a height and a distance from the middle; a patch of cloth laid on it; a button
  const frontZ = (y, x) => { const r = torsoAt(y), q = clamp(Math.abs(x) / r[1], 0, 0.98); return r[3] + r[2] * Math.pow(1 - Math.pow(q, 2 / 0.9), 0.45) * (y > 1.045 && y < 1.25 ? 1 + fold(y, Math.PI / 2 - x * 4) : 1); };
  const patch = (x0, x1, y0, y1, off, hex, ny = 1, nx = 2) => { const R = []; for (let i = 0; i <= ny; i++) { const y = lerp(y0, y1, i / ny), r = []; for (let j = 0; j <= nx; j++) { const x = lerp(x0, x1, j / nx); r.push([x, y, frontZ(y, x) + off]); } R.push(r); } g.ribbon(R, hex); };
  const stud = (x, y, off, hex = C.buckle, r = 0.0088) => { const z = frontZ(y, x) + off, c = [x, y, z + 0.0045]; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, b = (k + 1) / 6 * TAU; g.tri(c, [x + r * Math.cos(a), y + r * Math.sin(a), z], [x + r * Math.cos(b), y + r * Math.sin(b), z], hex); } };
  if (due()) yield;
  g.part(rigid(chest), 40);
  if (top === 'camp') {
    if (lo) g.box(0.026, 0.21, 0.012, C.trim, 0, 1.262, 0.139, -0.03);                                   // placket
    g.det(() => {
      patch(-0.014, 0.014, tucked ? 1.052 : 0.985, 1.372, 0.0045, C.trim, 7, 1);
      patch(0.066, 0.134, 1.268, 1.332, 0.0035, C.shirtShade, 2, 2); patch(0.063, 0.137, 1.318, 1.337, 0.0065, C.trim, 1, 2);                // pocket
      stud(0.1, 1.325, 0.0065, C.buckle, 0.006);
      for (const y of [...(tucked ? [1.09] : [1.02, 1.09]), 1.165, 1.24, 1.315]) stud(0, y, 0.0045);   // buttons
      g.ribbon([[[-0.13, 1.372, -0.0985], [0, 1.366, -0.107], [0.13, 1.372, -0.0985]], [[-0.13, 1.378, -0.097], [0, 1.372, -0.1055], [0.13, 1.378, -0.097]]].map((r) => r.slice().reverse()), C.shirtShade);     // the yoke's seam across the back
    });
    if (C.collar) {     // a collar stand round the neck, and the two wings folded down on it (they no longer float off the neck)
      g.loft([[1.398, 0.094, 0.086, -0.006], [1.428, 0.086, 0.08, -0.006], [1.446, 0.08, 0.075, -0.007]], 12, C.trim, { capB: false, capT: false, f: (i, a) => [Math.sin(a) > 0.9 ? 0.93 : 1, 0] });
      for (const s of [1, -1]) { g.at(TRS(s * 0.058, 1.418, 0.078, -1.12, s * 0.42, s * -0.3)); g.prism([[-0.046, -0.04], [0.05, -0.022], [0.03, 0.046], [-0.046, 0.022]], -0.006, 0.006, C.trim); }
    }
    g.at(null);
  } else if (top === 'waistcoat') {      // a long waistcoat over a shirt: the shirt's collar and the V of its front, five buttons, two welt pockets
    for (const s of [1, -1]) { g.at(TRS(s * 0.058, 1.418, 0.078, -1.12, s * 0.42, s * -0.3)); g.prism([[-0.046, -0.04], [0.05, -0.022], [0.03, 0.046], [-0.046, 0.022]], -0.006, 0.006, C.stripe); }
    g.at(null);
    if (lo) g.box(0.022, 0.36, 0.012, C.shirtShade, 0, 1.13, 0.135, -0.03);
    g.det(() => { patch(-0.012, 0.012, 0.97, 1.225, 0.004, C.shirtShade, 6, 1); for (const y of [0.99, 1.05, 1.11, 1.17, 1.225]) stud(0, y, 0.004);
      for (const s of [1, -1]) { const x0 = s > 0 ? 0.055 : -0.125, x1 = s > 0 ? 0.125 : -0.055; patch(x0, x1, 1.05, 1.066, 0.005, C.shirtShade, 1, 2); patch(x0 + 0.01, x1 - 0.01, 1.27, 1.284, 0.005, C.shirtShade, 1, 2); } });
  } else if (top === 'oilskin') {      // the oilskin: a stiff high collar, a broad flap over the front, three wooden toggles in loops
    g.loft([[1.392, 0.15, 0.112, -0.004], [1.43, 0.112, 0.098, -0.006], [1.53, 0.092, 0.088, -0.01], [1.545, 0.083, 0.08, -0.01]], 12, C.trim, { capB: false, capT: false });
    g.box(0.06, 0.52, 0.016, C.trim, 0.018, 1.13, 0.19, -0.05);
    g.det(() => { for (const y of [1.0, 1.15, 1.3]) { g.box(0.055, 0.016, 0.016, '#b8945a', 0.02, y, 0.204 - (y - 1.0) * 0.05, 0, 0, 0.12); g.box(0.008, 0.03, 0.01, C.gear, 0.048, y, 0.2 - (y - 1.0) * 0.05); } });
  } else if (top === 'smock') {        // the smock: a high collar, a short placket, the deep front pocket
    g.loft([[1.392, 0.148, 0.11, -0.004], [1.43, 0.108, 0.094, -0.006], [1.5, 0.083, 0.08, -0.008]], 12, C.trim, { capB: false, capT: false });
    g.box(0.024, 0.12, 0.012, C.trim, 0, 1.36, 0.148, -0.2);
    g.box(0.2, 0.13, 0.018, C.shirtShade, 0, 1.03, 0.2, 0.1);
    g.det(() => { g.box(0.21, 0.016, 0.022, C.trim, 0, 1.095, 0.205, 0.1); for (const y of [1.33, 1.38]) g.box(0.016, 0.016, 0.01, C.buckle, 0, y, 0.152 - (y - 1.33) * 0.3); });
  } else if (coat) {
    const high = C.collar === 'high', cw = top === 'coat';
    g.loft([[1.395, 0.142, 0.105, -0.004], [1.43, 0.106, 0.09, -0.006], [high ? 1.5 : 1.462, high ? 0.078 : 0.088, high ? 0.074 : 0.082, -0.008]], 12, C.trim, { capB: false, capT: false });   // a turned-up collar
    g.box(0.03, 0.4, 0.012, C.trim, 0.012, 1.17, 0.162, -0.03);                                    // the front edge (or the flap over the buttons)
    g.det(() => {
      for (const y of [1.06, 1.16, 1.26, 1.35]) for (const bx of cw ? [0.06, -0.04] : [0.012]) g.box(0.018, 0.018, 0.01, C.buckle, bx, y, 0.17 - (y - 1.06) * 0.03 - Math.abs(bx) * 0.12);   // buttons (the coat: two rows)
      for (const s of [1, -1]) g.box(0.085, 0.07, 0.014, C.shirtShade, s * 0.1, 1.02, 0.15, 0, s * 0.32, 0);               // pockets
    });
    g.det(() => { if (!cw) g.box(0.05, 0.03, 0.01, C.accent, 0.105, 1.3, 0.127, -0.04, 0.3, 0); });           // a little stitched patch
    if (cw) for (const [sk, sx] of [[skirtL, 1], [skirtR, -1]]) {     // the coat's skirts: two panels at the back on their own bones, a button at the top of each
      g.part(rigid(sk), 50);
      // (bent round the hips from the vent in the middle to the side, its lower edge flaring out; the lining is the shaded cloth)
      const m = lo ? 2 : 3, row = (y, k, off) => Array.from({ length: m + 1 }, (_, j) => { const a = lerp(0.03, 1.12, j / m); return [sx * (0.205 * k - off) * Math.sin(a), y + 0.012 * (j / m), 0.004 - (0.16 * k - off) * Math.cos(a)]; });
      const out = [row(0.75, 1.17, 0), row(0.86, 1.1, 0), row(0.985, 1.005, 0)], inn = [row(0.75, 1.17, 0.01), row(0.86, 1.1, 0.01), row(0.985, 1.005, 0.01)], turn = (R) => R.map((r) => r.slice().reverse());
      g.ribbon(sx > 0 ? turn(out) : out, C.shirt); g.ribbon(sx > 0 ? inn : turn(inn), C.shirtShade); g.ribbon(sx > 0 ? turn([inn[0], out[0]]) : [inn[0], out[0]], C.shirtShade);
      g.det(() => g.box(0.02, 0.02, 0.01, C.buckle, sx * 0.06, 0.99, -0.188));
      g.part(rigid(chest), 40);
    }
  } else if (top === 'jersey') {      // a knitted jersey goes on over the head: a rolled neck, no buttons
    g.loft([[1.394, 0.173, 0.1075, -0.001], [1.412, 0.147, 0.1045, -0.003], [1.436, 0.109, 0.092, -0.006], [1.45, 0.084, 0.078, -0.006]], lo ? 14 : 20, C.stripe, { e: 0.9, capB: false, capT: false });
  } else {
    if (lo) g.box(0.018, 0.3, 0.012, C.trim, 0, 1.225, 0.134, -0.03);                                    // the button placket (no zips in this century)
    g.det(() => {
      patch(-0.011, 0.011, tucked ? 1.052 : 0.985, 1.36, 0.0045, C.trim, 7, 1);
      for (const y of [1.05, 1.12, 1.19, 1.26, 1.33]) if (y > 1.06 || !tucked) stud(0, y, 0.0045);
      for (const s of [1, -1]) { const x0 = s > 0 ? 0.056 : -0.128, x1 = s > 0 ? 0.128 : -0.056; patch(x0, x1, 1.1, 1.17, 0.0035, C.shirtShade, 2, 2); patch(x0 - 0.002, x1 + 0.002, 1.158, 1.176, 0.0065, C.trim, 1, 2); }   // two flapped pockets
    });
  }
  // open neck
  if (top === 'camp' || top === 'vest' || top === 'waistcoat') g.tri([-0.054, 1.424, 0.086], [0, top === 'vest' ? 1.35 : 1.325, 0.138], [0.054, 1.424, 0.086], C.skin);
  if (top === 'waistcoat') { g.tri([-0.07, 1.4, 0.11], [0, 1.2, 0.142], [0, 1.325, 0.139], C.stripe); g.tri([0.07, 1.4, 0.11], [0, 1.325, 0.139], [0, 1.2, 0.142], C.stripe); }   // the shirt in the V of the waistcoat
  // neckerchief: a roll round the neck, a knot, and two ends that flutter
  if (C.scarf && top !== 'oilskin' && top !== 'smock') {     // (inside the high collar of an oilskin or a smock it is not seen)
    g.loft([[1.412, 0.098, 0.086, -0.002], [1.44, 0.088, 0.082, -0.004], [1.468, 0.07, 0.07, -0.006]], 10, C.accent, { capB: false, capT: false });
    g.box(0.045, 0.036, 0.03, C.accent, 0, 1.408, 0.088);
    if (due()) yield;
    g.part(rigid(scarf), 40);
    g.box(0.034, 0.085, 0.012, C.accent, -0.024, 1.352, 0.1, 0.1, 0, -0.32);
    g.box(0.034, 0.075, 0.012, C.accent, 0.026, 1.357, 0.099, 0.1, 0, 0.36);
  }
  // the creel's strap: over the right shoulder, across the chest and back, down to the left hip
  if (due()) yield;
  g.part(hinge(chest, pelvis, 1.06, 0.075), 50);
  if (!suitBare && !C.noKit) {
    g.at(TRS(-0.012, 1.218, 0.004, 0, 0, -0.86));
    // (laid on the shirt under it: each point is moved in or out, level, to 15 mm off the torso, so it bends with the cloth when he sits, leans or twists)
    const lay = (p) => { const c = Math.cos(0.86), n = Math.sin(0.86), x = -0.012 + p[0] * c + p[1] * n, y = 1.218 - p[0] * n + p[1] * c, z = p[2] + 0.004, r = torsoAt(y), q = z - r[3];
      const k = (Math.pow(Math.abs(x) / (r[1] + 0.015), 2 / 0.9) + Math.pow(Math.abs(q) / (r[2] + 0.015), 2 / 0.9)) ** -0.45, dx = x * (k - 1); p[0] += dx * c; p[1] += dx * n; p[2] += q * (k - 1); };
    { const jw = CUT ? CUT[0] + 0.002 : 0; g.loft([[-0.02, 0.262 + jw, 0.146 + jw, 0.002], [0.02, 0.262 + jw, 0.146 + jw, 0.002]], 28, C.strap, { mv: lay, e: 0.62, capB: false, capT: false, f: (i, a) => [1 - 0.09 * Math.max(0, -Math.cos(a)) ** 6, 0] }); }      // (drawn in where it lies on the slope of the shoulder)
    g.det(() => { const p = [0.05, 0, 0.15]; lay(p); g.box(0.03, 0.052, 0.014, C.buckle, p[0], 0, p[2] + 0.002); g.box(0.016, 0.03, 0.016, C.strap, p[0], 0, p[2] + 0.004); });   // its buckle on the chest
  }
  g.at(null);

  if (due()) yield;
  // ---- a sash round the waist (its knot on the left hip, one end hanging on its own bone) and an apron (A6, A5) ----
  if (C.sash) {
    const sc = typeof C.sash === 'string' ? C.sash : C.accent, sd = mixHex(sc, '#10131c', 0.25), out = coat ? (CUT[0] + 0.01) : top === 'waistcoat' ? 0.012 : 0.006;
    if (due()) yield;
    g.part(rigid(pelvis), 50);
    g.loft([[0.982, 0.162 + out, 0.12 + out, 0.004], [0.992, 0.172 + out, 0.129 + out, 0.004], [1.05, 0.17 + out, 0.127 + out, 0.004], [1.062, 0.16 + out, 0.118 + out, 0.004]], 14, [sd, sc, sd], { e: 0.88, capB: false, capT: false });
    g.blob(0.168 + out, 1.02, 0.05, 0.03, 0.034, 0.036, sc, 0, 0, 0, 7, 5);
    if (due()) yield;
    g.part(rigid(sash), 50);
    g.at(TRS(0.172 + out, 0.99, 0.052, 0, 0, 0.08)); g.prism([[-0.006, -0.028], [0.006, -0.028], [0.006, 0.024], [-0.006, 0.024]], -0.27, 0, sd, sc); g.at(null);
    g.det(() => g.box(0.014, 0.02, 0.06, sd, 0.172 + out, 0.712, 0.052));      // the fringe at its end
  }
  if (C.apron) {
    const ac = typeof C.apron === 'string' ? C.apron : '#d8ccb0', ad = mixHex(ac, '#3a2a1a', 0.22);
    if (due()) yield;
    g.part(rigid(pelvis), 50);
    g.loft([[1.0, 0.168, 0.125, 0.004], [1.016, 0.168, 0.125, 0.004]], 14, ad, { e: 0.88, capB: false, capT: false });   // the ties round the waist
    if (due()) yield;
    { const hg = hinge(pelvis, apronB, 0.985, 0.035), nx = lo ? 3 : 6, ny = lo ? 2 : 3, bs = lo ? 1 : 2, F = [], B = [];      // cloth: round the front of the hips, wider and in soft folds at the hem
      for (let i = 0; i <= ny; i++) { const u = i === ny - 1 && !lo ? 0.86 : i / ny, y = lerp(1.014, 0.63, u), f = [], b = [];
        for (let j = 0; j <= nx; j++) { const q = j / nx * 2 - 1, x = q * lerp(0.132, 0.172, u), z = 0.144 + 0.035 * u - 2.1 * x * x + (lo ? 0 : 0.009 * u * Math.sin(q * 7.4 + 0.6)), yy = y + (lo ? 0 : 0.012 * u * q * q); f.push([x, yy, z]); b.push([x, yy, z - 0.008]); }
        F.push(f); B.push(b); }
      g.part(hg, 60); for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) { const c = i === ny - 1 && !lo ? ad : ac; g.tri(F[i][j], F[i + 1][j], F[i][j + 1], c); g.tri(F[i + 1][j], F[i + 1][j + 1], F[i][j + 1], c); }
      g.part(hg, 60); for (let j = 0; j < nx; j += bs) for (const [i, i2] of lo ? [[0, 2]] : [[0, 1], [1, 3]]) { g.tri(B[i][j], B[i][j + bs], B[i2][j], ad); g.tri(B[i2][j], B[i][j + bs], B[i2][j + bs], ad); }     // (its back, plainer)
      g.part(hg, 50); g.det(() => { const p = (x, y) => [x, y, 0.147 + 0.035 * (1.014 - y) / 0.384 - 2.1 * x * x + 0.004], X = [-0.065, 0, 0.065], P = [0.86, 0.775];      // a pocket across it
        for (let k = 0; k < 2; k++) { g.tri(p(X[k], P[0]), p(X[k], P[1]), p(X[k + 1], P[0]), ad); g.tri(p(X[k], P[1]), p(X[k + 1], P[1]), p(X[k + 1], P[0]), ad); } }); }
    if (due()) yield;
  }

  if (due()) yield;
  // ---- neck ----
  if (due()) yield;
  g.part(rigid(neck), 60);
  g.loft([[1.39, 0.071, 0.072, -0.008], [1.45, 0.066, 0.068, -0.004], [1.53, 0.064, 0.067, 0.004]], 10, [C.skin, C.skinMid], { capB: false, capT: false });   // a stronger neck (A1); the bigger head's jaw comes down over its top

  if (due()) yield;
  // ---- arms ----
  const sleeve = C.sleeve;      // 'short' | 'elbow' | 'none' | 'long'
  const SC = top === 'waistcoat' ? C.stripe : C.shirt;      // the sleeves' cloth: under a waistcoat, the shirt's
  for (const ar of [L, R]) {
    if (due()) yield;
    const s = ar.side, ax = s * DIM.shX;
    if (due()) yield;
    g.part(rigid(ar.sh));
    const dome = [[1.29, 0.066, 0.072, 0, ax + s * 0.001], [1.345, 0.061, 0.067, 0, ax - s * 0.004], [1.378, 0.047, 0.053, 0, ax - s * 0.011], [1.395, 0.022, 0.026, 0, ax - s * 0.02]];   // (the seam lies on the slope of the shoulder: no ball standing up beside the neck)
    const rollF = lo ? (i, a) => (i <= 1 ? [1 + 0.03 * Math.sin(4 * a + s), 0] : [1, 0]) : (i, a) => [1 + (i < 4 ? 0.032 : 0) * Math.sin(3 * a + s + i * 1.4), 0];      // (loose cloth: the folds wind round the arm)
    const hoops = (k) => (k ? [C.shirt, C.stripe, C.shirt, C.stripe, C.shirt, C.stripe, C.shirt, C.shirt] : [C.stripe, C.shirt, C.stripe, C.shirt, C.shirt]);
    if (sleeve === 'none') {      // bare shoulder
      g.loft([[1.24, 0.05, 0.053, 0, ax], [1.3, 0.057, 0.061, 0, ax + s * 0.002], [1.365, 0.056, 0.06, 0, ax], [1.4, 0.04, 0.044, 0, ax - s * 0.004], [1.414, 0.018, 0.02, 0, ax - s * 0.006]], 10, C.skin, { capB: false });
    } else if (sleeve === 'elbow' || sleeve === 'long') {   // pushed up to just above the elbow, or (long) on down to the wrist
      const band = top === 'jersey';
      if (band && !lo) g.loft([[1.092, 0.064, 0.068, 0, ax + s * 0.003], [1.105, 0.064, 0.068, 0, ax + s * 0.003], [1.15, 0.064, 0.068, 0, ax + s * 0.003], [1.195, 0.067, 0.071, 0, ax + s * 0.004], [1.24, 0.069, 0.074, 0, ax + s * 0.004], [1.285, 0.066, 0.072, 0, ax + s * 0.001], ...dome.slice(1)], 12, hoops(1), { capBCol: C.shirtShade, f: rollF });      // the body's hoops, carried on round the arm
      else g.loft([[1.092, 0.064, 0.068, 0, ax + s * 0.003], [1.13, 0.063, 0.067, 0, ax + s * 0.003], [1.19, 0.066, 0.071, 0, ax + s * 0.004], [1.245, 0.069, 0.074, 0, ax + s * 0.004], ...dome], lo ? 10 : 12,
        [SC, band ? C.stripe : SC, SC, band ? C.stripe : SC, SC, SC, SC], { capBCol: C.shirtShade, f: rollF });
      if (C.patch === 'elbows') g.at(TRS(ax + s * 0.008, 1.112, -0.066, 0, PI, 0)).add(new THREE.CircleGeometry(0.034, 7), TRS(0, 0, 0, 0, 0, 0, 1, 1.3, 1), mixHex(C.shirt, '#000000', 0.18)).at(null);   // a neat patch on each elbow
      if (sleeve === 'elbow') g.det(() => g.loft([[1.082, 0.066, 0.07, 0, ax + s * 0.003], [1.094, 0.072, 0.076, 0, ax + s * 0.003], [1.122, 0.072, 0.076, 0, ax + s * 0.003], [1.134, 0.066, 0.07, 0, ax + s * 0.003]], 10, C.trim, { capT: false, capBCol: C.shirtShade }));
    } else {                       // short and rolled
      if (top === 'jersey' && !lo) g.loft([[1.192, 0.074, 0.079, 0, ax + s * 0.006], [1.24, 0.073, 0.078, 0, ax + s * 0.005], [1.285, 0.066, 0.072, 0, ax + s * 0.001], ...dome.slice(1)], 12, hoops(0), { capBCol: C.shirtShade, f: rollF });
      else g.loft([[1.192, 0.074, 0.079, 0, ax + s * 0.006], [1.215, 0.074, 0.079, 0, ax + s * 0.006], ...dome], lo ? 10 : 12, [C.trim, SC, SC, SC, SC], { capBCol: C.shirtShade, f: rollF });
      g.det(() => g.loft([[1.186, 0.078, 0.083, 0, ax + s * 0.006], [1.2, 0.083, 0.088, 0, ax + s * 0.006], [1.222, 0.083, 0.088, 0, ax + s * 0.006], [1.234, 0.076, 0.081, 0, ax + s * 0.005]], 10, C.trim, { capT: false, capBCol: C.shirtShade }));
    }
    if (due()) yield;
    g.part(hinge(ar.sh, ar.el, 1.08, 0.04), 60);
    const FA = [[0.835, 0.035, 0.039, 0, ax], [0.9, 0.043, 0.047, 0, ax], [0.99, 0.056, 0.058, 0.003, ax], [1.05, 0.05, 0.052, 0, ax], [1.08, 0.048, 0.05, -0.002, ax], [1.13, 0.053, 0.055, 0, ax], [1.25, 0.056, 0.059, 0, ax]];   // thicker forearms (A1)
    if (sleeve === 'long') {        // the sleeve down to a cuff at the wrist (a coat's is a little fuller)
      const sw = CUT ? CUT[0] + 0.004 : 0.011, cuff = top === 'coat' ? 0.012 : 0;      // a coat's sleeve is fuller, the pilot's coat has deep turned-back cuffs
      g.loft(FA.map((r, i) => (i === 0 ? r : [r[0], r[1] + sw, r[2] + sw, r[3], r[4]])), 10, [C.skin, SC], { capT: false });
      g.loft([[0.875, 0.04 + sw, 0.044 + sw, 0, ax], [0.885, 0.045 + sw + cuff, 0.049 + sw + cuff, 0, ax], [0.905 + cuff * 4, 0.045 + sw + cuff, 0.049 + sw + cuff, 0, ax]], 10, top === 'waistcoat' ? C.stripe : C.trim, { capT: false, capBCol: C.shirtShade });
      if (C.patch === 'cuff' && s < 0) g.det(() => { for (let k = 0; k < 5; k++) { const a = -0.6 + k * 0.3; g.box(0.004, 0.022, 0.004, '#f2eee2', ax + Math.sin(a) * (0.05 + sw + cuff), 0.9, Math.cos(a) * (0.054 + sw + cuff), 0, a, 0.4); } });   // the cuff mended in white thread
    } else g.loft(FA, 10, C.skin, { capT: false });
    g.det(() => {
      if (sleeve === 'long') return;      // (under a coat's cuff its edge came out through the cloth)
      g.part(rigid(ar.el), 40);
      if (s > 0) g.loft([[0.848, 0.041, 0.045, 0, ax], [0.866, 0.043, 0.047, 0, ax]], 8, C.accent, { capB: false, capT: false });   // cord bracelet
      else g.loft([[0.846, 0.042, 0.046, 0, ax], [0.874, 0.044, 0.048, 0, ax]], 8, C.strap, { capB: false, capT: false });   // a leather wrist strap (it was a modern dive watch)
    });
    // hand (B6), built for the right hand and mirrored for the left: palm faces the body (+x here), fingers down, thumb
    // forward. A chunky, rounded toon hand in three groups: the index finger (its own two bones, so it can point), the
    // other three as one soft mitten (f1, f2) and the thumb. Drawn HAND times bigger about the wrist (A1).
    g.setBase(new THREE.Matrix4().makeTranslation(ax, 0.835, 0).multiply(new THREE.Matrix4().makeScale(-s * HAND.T, HAND.L, HAND.W)));
    if (due()) yield;
    g.part(rigid(ar.hand), 70);
    const LO = (a) => (lo ? [a[0], a[a.length - 1]] : a);     // the far model: one band per finger part
    g.loft(lo ? [[-0.096, 0.0175, 0.039, 0.0], [-0.06, 0.021, 0.043, 0.002], [0.004, 0.017, 0.031, 0]] : [[-0.096, 0.0165, 0.037, 0.0], [-0.088, 0.0195, 0.042, 0.001], [-0.06, 0.021, 0.043, 0.002], [-0.03, 0.02, 0.039, 0], [0.004, 0.017, 0.031, 0]], lo ? 6 : 9, C.skin, { e: 0.92 });
    g.det(() => g.blob(0.012, -0.045, 0.026, 0.015, 0.027, 0.017, C.skin, 0, 0, 0, 7, 4));     // the ball of the thumb
    // the mitten of three fingers: knuckle to the middle joint (f1), then on to the tips (f2)
    const mz = -0.0105;
    if (due()) yield;
    if (lo) {
      g.part(rigid(ar.f1), 70); g.loft([[-0.134, 0.0118, 0.0295, mz], [-0.088, 0.0136, 0.031, mz + 0.0005]], 5, C.skin, { e: 0.9, capT: false });
      g.part(rigid(ar.f2), 70); g.loft([[-0.168, 0.008, 0.02, mz - 0.003], [-0.132, 0.0118, 0.0295, mz]], 5, C.skin, { e: 0.9, capT: false });
    } else for (const [fz, fl, fr] of [[0.0095, 1, 1.02], [-0.011, 0.97, 0.98], [-0.031, 0.84, 0.88]]) {     // middle, ring and little finger, curling together
      const at = (y) => -0.132 + (y + 0.132) * fl, r = 0.0108 * fr;
      g.part(rigid(ar.f1), 70); g.loft([[-0.1405, r * 0.6, r * 0.6, fz], [-0.133, r * 1.1, r * 0.98, fz], [-0.112, r * 1.13, r, fz], [-0.084, r * 1.2, r * 1.04, fz * 0.98]], 6, C.skin, { capB: false, capT: false });
      g.part(rigid(ar.f2), 70); g.loft([[at(-0.17), r * 0.55, r * 0.55, fz * 0.97], [at(-0.158), r * 0.92, r * 0.88, fz * 0.97], [-0.133, r * 1.1, r * 0.98, fz], [-0.1245, r * 0.7, r * 0.7, fz]], 6, C.skin, { capT: false });
    }
    if (due()) yield;
    // the index finger, a little apart, on its own bones
    const iz = 0.031;
    if (due()) yield;
    g.part(rigid(ar.i1), 70);
    g.loft(LO([[-0.13, 0.0112, 0.0102, iz], [-0.11, 0.0122, 0.0108, iz], [-0.088, 0.013, 0.011, iz - 0.001]]), lo ? 4 : 7, C.skin, { capT: false });
    if (due()) yield;
    g.part(rigid(ar.i2), 70);
    g.loft(LO([[-0.162, 0.007, 0.007, iz], [-0.145, 0.0106, 0.0098, iz], [-0.128, 0.0112, 0.0102, iz]]), lo ? 4 : 7, C.skin, { capT: false });
    if (due()) yield;
    g.part(rigid(ar.th), 70);
    g.at(TRS(0.013, -0.034, 0.04, -0.62, 0, 0.14)); g.loft(lo ? [[-0.058, 0.009, 0.0095], [-0.03, 0.0122, 0.0132], [0.012, 0.011, 0.012]] : [[-0.06, 0.007, 0.0075], [-0.052, 0.0105, 0.0112], [-0.03, 0.0122, 0.0132], [0.0, 0.0135, 0.0146], [0.012, 0.011, 0.012]], lo ? 4 : 7, C.skin);
    g.setBase(null);
  }

  if (due()) yield;
  // ---- head: a skull with a jaw and a chin, a calm face ----
  const HC = HEAD.C, EY = HEAD.EY, EX = HEAD.EX;
  // The face's shape (face.shape): jw how much the jaw narrows, len the length below the eyes, ck the cheekbones, ch the chin.
  const FS = { oval: [0.95, 1, 0.0035, 0.004], square: [0.45, 1.02, 0.002, 0.007], heart: [1.3, 0.99, 0.006, 0.003], round: [0.72, 0.95, 0.007, 0.001], long: [1.0, 1.085, 0.003, 0.006] }[F.shape] ?? [0.95, 1, 0.0035, 0.004];
  const headRing = (u, k = 1) => {         // u = sin(latitude): [y, rx, rz, z]
    const c = Math.max(0.02, Math.sqrt(1 - u * u));
    let rx = HEAD.RX * c, rz = HEAD.RZ * c, cz = 0.002;
    if (u < 0) { const t = u * u; rx *= 1 - (0.2 * t * t + 0.06 * t) * FS[0]; rz *= 1 - 0.1 * t; cz += 0.022 * t; }      // the jaw narrows, the chin comes forward
    else { rz *= 1 + 0.035 * u; cz -= 0.005 * u; }
    return [HC + HEAD.RY * (u < 0 ? FS[1] : 1) * u * k, rx * k, rz * k, cz];
  };
  const uOf = (y) => clamp((y - HC) / (HEAD.RY * (y < HC ? FS[1] : 1)), -0.97, 0.97);
  // what is modelled on the front of it: sockets for the eyes, cheekbones, a brow, a chin
  const bump = (x, y) => { const X = Math.abs(x), g2 = (dx, dy, sx, sy) => Math.exp(-(dx * dx) / (sx * sx) - (dy * dy) / (sy * sy));
    return -0.006 * g2(X - EX, y - EY, 0.03, 0.02) + FS[2] * g2(X - 0.066, y - EY + 0.036, 0.03, 0.022) + 0.0025 * g2(X - 0.04, y - HEAD.BY, 0.035, 0.012) + FS[3] * g2(X, y - HC + HEAD.RY * 0.8 * FS[1], 0.024, 0.02); };
  const faceZ = (x, y) => { const r = headRing(uOf(y)); return r[3] + r[2] * Math.sqrt(Math.max(0.04, 1 - (x / r[1]) ** 2)) + (lo ? 0 : bump(x, y)); };
  const faceYaw = (x, y) => { const r = headRing(uOf(y)); return Math.atan2(x / r[1] * r[2], Math.sqrt(Math.max(0.04, 1 - (x / r[1]) ** 2)) * r[1]); };   // how far the surface has turned away at x
  // the smooth proxies (A2), in final model space (after the head is drawn HK bigger about HPY)
  const pxC = (cy, cz) => [0, HPY + (cy - HPY) * HK, cz * HK];
  const FACE = { c: pxC(HC + 0.004, 0.006), r: [HEAD.RX * HK * 1.02, HEAD.RY * HK * 1.05, HEAD.RZ * HK * 1.02], w: (u) => (u > -0.35 ? 0.86 : lerp(0.86, 0.45, clamp((-0.35 - u) / 0.6, 0, 1))) };
  const HAIRP = { c: pxC(HC + 0.012, -0.004), r: [HEAD.RX * HK * 1.12, HEAD.RY * HK * 1.1, HEAD.RZ * HK * 1.12], w: () => 0.72 };
  g.proxy(FACE);
  if (due()) yield;
  g.part(rigid(head), 62);
  g.ball(0, HC, 0, 1, 1, 1, lo ? 16 : 20, lo ? 12 : 14, C.skin, { shape: (u, r) => { const h = headRing(u); r[0] = h[0]; r[1] = h[1]; r[2] = h[2]; r[3] = h[3]; }, mv: lo ? null : (p) => { if (p[2] > 0.03) p[2] += bump(p[0], p[1]) * sstep((p[2] - 0.03) / 0.04); } });
  g.proxy(null);
  if (due()) yield;
  g.part(rigid(head), 70);
  for (const s of [1, -1]) {      // ears that stand out from the head: a rim, and a hollow in it
    if (due()) yield;
    g.blob(s * (HEAD.RX + 0.002), EY - 0.014, -0.014, 0.02, 0.036, 0.025, C.skin, 0.1, s * -0.42, s * -0.12, 8, 5);
    g.det(() => g.blob(s * (HEAD.RX + 0.014), EY - 0.014, -0.008, 0.007, 0.023, 0.014, C.skinShade, 0.1, s * -0.42, s * -0.12, 6, 4));
  }
  // nose: a bridge that grows out of the brow, a rounded tip between two wings, and the shaded plane under it
  {
    if (due()) yield;
    const N = { broad: [0.0225, 0.0265, 0.0095, 0.004], button: [0.0165, 0.0235, 0.0065, -0.012], long: [0.0175, 0.034, 0.0085, 0.004], hook: [0.018, 0.034, 0.0095, 0.006] }[F.nose] ?? [0.0175, 0.029, 0.0078, 0.003];      // width, reach, the bridge's width, its top over the eyes' line
    const [ww, out, bw, ty] = N, yt = EY - (F.nose === 'long' || F.nose === 'hook' ? 0.048 : 0.044), hk = F.nose === 'hook' ? 0.35 : 0;
    const row = (y, w, h, k) => (lo ? [-1, 0, 1] : [-1, -0.62, 0, 0.62, 1]).map((q) => [q * w, y, faceZ(q * w, y) + (Math.abs(q) === 1 ? -0.001 : Math.abs(q) > 0.5 ? h * k : h)]);
    const yb = EY + ty, m = (a) => lerp(yb, yt, a);
    const R = lo ? [row(yt - 0.004, ww, out * 0.8, 0.5), row(yt + 0.004, ww * 0.8, out, 0.5), row(yb, bw, 0.001, 0.5)]
      : [row(yt - 0.0065, ww, out * 0.62, 0.62), row(yt - 0.001, ww * 1.04, out * 0.97, 0.6), row(yt + 0.007, ww * 0.84, out, 0.52), row(m(0.62), bw * 1.3, out * (0.66 + hk), 0.55), row(m(0.3), bw * 1.05, out * (0.3 + hk), 0.6), row(yb, bw * 1.1, 0.0015, 0.6)];
    if (due()) yield;
    g.part(rigid(head), 74); g.ribbon(R, C.skin);
    if (due()) yield;
    g.part(rigid(head), 30);      // the underside
    const B = [0, yt - 0.0115, faceZ(0, yt - 0.0115) + 0.0015], r0 = R[0];
    for (let i = 0; i < r0.length - 1; i++) g.tri(B, r0[i + 1], r0[i], C.skinShade);
    if (due()) yield;
  }
  g.proxy(FACE);
  if (due()) yield;
  g.part(rigid(head), 62);
  if (F.freckles) g.det(() => { for (const [fx, fy] of [[0.03, -0.03], [0.045, -0.022], [0.058, -0.034], [0.04, -0.042], [-0.03, -0.03], [-0.045, -0.022], [-0.058, -0.034], [-0.04, -0.042], [0.012, -0.02], [-0.012, -0.02]]) g.at(TRS(fx, EY + fy, faceZ(fx, EY + fy) + 0.0012, 0, faceYaw(fx, EY + fy), 0)).add(new THREE.CircleGeometry(0.0027, 6), null, C.freckle).at(null); });   // soft round freckles, not square pixels
  if (F.beard !== 'none') {        // a short full beard round the jaw with a moustache, or just a shadow of stubble
    if (due()) yield;
    g.part(rigid(head), 70);
    const full = F.beard === 'full', k = full ? 1.085 : 1.024, uTop = full ? -0.2 : -0.36, uLip = full ? -0.7 : -0.74;
    const us = lo ? [-0.995, -0.7, uTop] : [-0.995, -0.88, -0.7, -0.5, uTop];
    const lim = (a) => { const fr = Math.sin(a); return fr > 0.2 ? lerp(uTop, uLip, sstep((fr - 0.2) / 0.4)) : uTop; };      // under the mouth at the front, up to the ears at the sides
    g.loft(us.map((u) => { const h = headRing(u, 1); return [h[0] - (u < -0.9 && full ? 0.012 : 0), h[1] * k, h[2] * k, h[3] + (full ? 0.004 : 0.001)]; }), lo ? 16 : 20, full ? C.hair : C.stubble,
      { capT: false, mv: lo ? null : (p) => { if (p[2] > 0.03) p[2] += bump(p[0], p[1]) * sstep((p[2] - 0.03) / 0.04); }, f: (i, a) => { const u = us[i], ul = lim(a), fr = Math.sin(a), tuck = lerp(1, 0.9 / k, sstep((-fr - 0.05) / 0.45));   // tucks smoothly under the skin round the nape: no thin sheet at its back edge
        if (u <= ul) return [tuck * (1 + (full && fr > 0 ? 0.02 * Math.sin(9 * a) : 0)), 0]; const A = headRing(u), B = headRing(ul); return [tuck * (B[1] / A[1] + B[2] / A[2]) / 2, B[0] - A[0]]; } });
    if (full) for (const s of [1, -1]) g.box(0.032, 0.012, 0.01, C.hair, s * 0.018, EY - 0.0715, faceZ(s * 0.018, EY - 0.0715) + 0.002, 0, s * 0.3, s * -0.3);
  }
  // mouth (its own bone, its corners on two more): a closed line that dips in the middle and thins to the corners, a shaped upper
  // lip and a fuller lower one. Opened (the bone's height), the line is the dark of the mouth.
  {
    if (due()) yield;
    const my = HEAD.MY, mb = mouth.userData.i, lb = mouthL.userData.i, rb = mouthR.userData.i, mw = 0.0345 * (F.mw ?? 1);
    g.proxy(null);
    g.part((x, y, z, o) => { o[0] = mb; o[1] = x > 0 ? lb : rb; o[2] = sstep((Math.abs(x) - 0.006) / 0.02); }, 60);
    const X = lo ? [-1, 0, 1] : [-1, -0.62, -0.25, 0, 0.25, 0.62, 1], P = (q, dy, off) => [q * mw, my + dy, faceZ(q * mw, my + dy) + off];
    const mid = (q) => 0.0016 * q * q - 0.0008 + 0.0009 * Math.exp(-q * q * 60) * -1, th = (q) => 0.0026 * (1 - 0.72 * q * q);
    g.ribbon([X.map((q) => P(q, mid(q) - th(q), 0.0016)), X.map((q) => P(q, mid(q) + th(q), 0.0018))], C.mouth);
    if (due()) yield;
    g.det(() => {
      const U = [-0.8, -0.35, 0, 0.35, 0.8], up = (q) => 0.0062 * (1 - Math.abs(q)) * (1 - 0.32 * Math.exp(-q * q * 40)) + 0.0012;
      g.ribbon([U.map((q) => P(q, mid(q) + th(q) * 0.7, 0.0024)), U.map((q) => P(q, mid(q) + th(q) + up(q), 0.0004))], C.lipUp);
      const lw = (q) => 0.0078 * Math.sqrt(1 - q * q * 1.35) + 0.0004;
      const V = [-0.78, -0.4, 0, 0.4, 0.78];
      g.ribbon([V.map((q) => P(q, mid(q) - th(q) - lw(q), 0.0002)), V.map((q) => P(q, mid(q) - th(q) - lw(q) * 0.45, 0.0034)), V.map((q) => P(q, mid(q) - th(q) * 0.7, 0.0018))], C.lip);
      g.part(rigid(mouth), 40);
      g.ribbon([[-0.32, 0, 0.32].map((q) => P(q, -0.0165 - 0.001 * (1 - q * q), 0.0006)), [-0.32, 0, 0.32].map((q) => P(q, -0.0135 - 0.001 * (1 - q * q), 0.0007))], C.skinMid);
    });
    g.proxy(FACE);
  }
  // eyes (their own bone, at the lower lid: closing them is one scale): an almond of white, darker under the lid; the iris (a bone
  // inside it: the glance) with a dark rim, a lighter lower half, the pupil and a glint; over it the upper lid and the lash line
  for (const s of [1, -1]) {
    if (due()) yield;
    const round = F.eyes === 'round', narrow = F.eyes === 'narrow', old = F.age === 'old';
    const ew = round ? 0.0255 : 0.0275, eh = (round ? 0.0225 : narrow ? 0.0165 : 0.02) * (old ? 0.9 : 1), z = faceZ(s * EX, EY), yw = faceYaw(s * EX, EY) * 0.86;
    const fx = Math.sin(yw), fz2 = Math.cos(yw), tilt = round ? 0.02 : 0.09;       // outward direction of the lens; how far the outer corner is up
    const P3 = (dx, dy, d) => [s * EX + dx * fz2 + d * fx, EY + dy, z - dx * fx + d * fz2];
    const edge = (a, k) => { const c = Math.cos(a), n = Math.sin(a), h = Math.abs(n) ** 0.88; return [c * ew * k, (n > 0 ? eh * h : -eh * 0.86 * h) * k + c * ew * k * tilt * s]; };
    const lens = (n, rs, at, hex) => {      // rings from the edge in to the middle: rs = [k, depth]
      const pt = (j, i) => { const [x, y] = at(i / n * TAU, rs[j][0]); return P3(x, y, rs[j][1]); };
      for (let j = 0; j < rs.length - 1; j++) for (let i = 0; i < n; i++) { const h = hex(j, (i + 0.5) / n * TAU); const A = pt(j, i), B = pt(j, i + 1), D = pt(j + 1, i);
        g.tri(A, B, D, h); if (rs[j + 1][0] > 0) g.tri(B, pt(j + 1, i + 1), D, h); }
    };
    if (due()) yield;
    g.part(rigid(eyes), 62);
    lens(lo ? 8 : 14, lo ? [[1, 0], [0, 0.004]] : [[1, -0.0008], [0.74, 0.0022], [0, 0.0042]], edge, (j, a) => (Math.sin(a) > 0.35 && j < 1 && !lo ? C.eyeShade : C.eyeWhite));
    if (due()) yield;
    g.part(rigid(iris), 62);
    const ir = 0.0158, ix = s * -0.0012, iy = -0.0002, ih = Math.min(ir * 1.08, eh * 0.97), disc = (r, h, x, y) => (a, k) => [x + Math.cos(a) * r * k, y + Math.sin(a) * h * k];
    lens(lo ? 6 : 12, lo ? [[1, 0.0044], [0, 0.0056]] : [[1, 0.0034], [0.8, 0.0052], [0, 0.0062]], disc(ir, ih, ix, iy), (j, a) => (j === 0 && !lo ? C.irisRim : Math.sin(a) < -0.15 && !lo ? C.irisLight : C.iris));
    g.det(() => {
      lens(9, [[1, 0.0061], [0, 0.0068]], disc(0.0083, 0.0091, ix, iy), () => C.eye);
      lens(7, [[1, 0.0068], [0, 0.0078]], disc(0.0043, 0.0046, ix + 0.0052, iy + 0.0064), () => C.eyeLight);
      lens(5, [[1, 0.0066], [0, 0.0072]], disc(0.0021, 0.0022, ix - 0.0056, iy - 0.0066), () => C.eyeLight);
    });
    if (due()) yield;
    // the upper lid: the lash line along the top of the eye, thicker outward, and the skin over it back to the brow
    if (due()) yield;
    g.part(rigid(lids), 50);
    const A = lo ? [0.04, 0.5, 0.96] : [0.0, 0.14, 0.32, 0.5, 0.68, 0.86, 1.0], lt = (q) => { const u = s > 0 ? 1 - q : q; return (F.lashes ? 0.0062 : 0.0044) * (0.45 + 0.75 * u); };      // q 0..1: from +x to -x; u: outward
    const up = (q, dy, d) => { const [x, y] = edge(q * PI, 1); return P3(x * (1 + dy * 2), y + dy, d); };
    const Q = A.slice().reverse();
    g.ribbon([Q.map((q) => up(q, -0.0012, 0.0042)), Q.map((q) => up(q, lt(q), 0.0056))], C.lash);
    g.ribbon([Q.map((q) => up(q, lt(q), 0.0056)), Q.map((q) => up(q, lt(q) + 0.0075, 0.0012)), ...(lo ? [] : [Q.map((q) => up(q, lt(q) + 0.012, -0.0022))])], (i) => (i ? C.lid : C.lidUp));
    g.det(() => { if (!F.lashes) return; const [x, y] = edge(s > 0 ? 0.03 * PI : 0.97 * PI, 1); g.tri(P3(x - s * 0.006, y + 0.001, 0.0048), P3(x + (s > 0 ? 0.0085 : 0.001), y + (s > 0 ? 0.0085 : 0.0062), 0.0034), P3(x + (s > 0 ? 0.001 : -0.0085), y + (s > 0 ? 0.0062 : 0.0085), 0.0034), C.lash); });      // the outer lashes
    if (due()) yield;
    g.part(rigid(head), 50);
    g.det(() => {      // the lower lid; on an old face the bag under it and the lines at the corner
      const D = [1.08, 1.3, 1.5, 1.7, 1.92], lo2 = (q, dy, d) => { const [x, y] = edge(q * PI, 1); return P3(x, y - dy, d); };
      g.ribbon([D.map((q) => lo2(q, 0.0036, 0.0012)), D.map((q) => lo2(q, -0.0006, 0.0024))], C.lidLow);
      if (old) { g.ribbon([D.map((q) => lo2(q, 0.0112, -0.001)), D.map((q) => lo2(q, 0.0088, 0.0012))], C.skinMid);
        for (const k of [0, 1, 2]) { const x = s * (EX + 0.032), y = EY + 0.004 - k * 0.0055, x2 = x + s * 0.0125, y2 = y + 0.005 - k * 0.0045; g.at(null); const e = [[x, y - 0.0008], [x2, y2 - 0.0002], [x2, y2 + 0.0006], [x, y + 0.0008]].map(([a, b]) => [a, b, faceZ(a, b) + 0.0012]); if (s > 0) { g.tri(e[0], e[1], e[2], C.skinShade); g.tri(e[0], e[2], e[3], C.skinShade); } else { g.tri(e[0], e[2], e[1], C.skinShade); g.tri(e[0], e[3], e[2], C.skinShade); } } }
    });
  }
  if (due()) yield;
  // brows: one tapering stroke each, raised in the middle, on a bone of its own
  for (const s of [1, -1]) {
    const thick = F.brows === 'thick' ? 1.45 : F.brows === 'fine' ? 0.62 : 1, arch = F.brows === 'arched' ? 1 : 0, by = HEAD.BY + (F.eyes === 'round' ? 0.002 : 0) + 0.0022 * (F.set ?? 0);
    if (due()) yield;
    g.part(rigid(s > 0 ? browL : browR), 60);
    const T = lo ? [0, 0.55, 1] : [0, 0.12, 0.35, 0.6, 0.82, 1], X = (t) => s * (0.0195 + 0.064 * t), Y = (t) => by - 0.0048 + (0.0062 + 0.0055 * arch) * Math.sin(PI * Math.min(1, 0.08 + t * 0.74)) - 0.005 * t * t, H = (t) => thick * (0.0024 + 0.0034 * Math.sin(PI * clamp(0.3 + t * 0.55, 0, 1))) * (1 - 0.72 * t ** 3);
    const row = (e, d) => { const r = T.map((t) => { const x = X(t), y = Y(t) + e * H(t); return [x, y, faceZ(x, y) + d]; }); return s > 0 ? r : r.reverse(); };
    g.ribbon(lo ? [row(-1, 0.0022), row(1, 0.0022)] : [row(-1, 0.0008), row(0.1, 0.0042), row(1, 0.0008)], C.brow);
  if (due()) yield;
  }
  // an old face: the lines from the nose to the mouth, two across the forehead
  if (F.age === 'old') g.det(() => {
    g.part(rigid(head), 40);
    const line = (pts, w) => { const r = (e) => pts.map(([x, y], i) => { const k = w * (1 - Math.abs(i / (pts.length - 1) - 0.4)); return [x, y + e * k, faceZ(x, y + e * k) + 0.0012]; }); g.ribbon([r(-1), r(1)], C.skinShade); };
    for (const s of [1, -1]) { const p = [[0.0225, EY - 0.05], [0.032, EY - 0.062], [0.0385, EY - 0.077]], q = p.map(([x, y]) => [x, y]); const w = 0.0016, L2 = q.map(([x, y]) => [s * (x - w), y, faceZ(x - w, y) + 0.0012]), R2 = q.map(([x, y]) => [s * (x + w), y, faceZ(x + w, y) + 0.0012]);
      const a2 = s > 0 ? L2 : R2, b2 = s > 0 ? R2 : L2; for (let i = 0; i < 2; i++) { g.tri(a2[i + 1], b2[i + 1], b2[i], C.skinShade); g.tri(a2[i + 1], b2[i], a2[i], C.skinShade); } }
    line([[-0.04, EY + 0.064], [0, EY + 0.067], [0.04, EY + 0.064]], 0.0014); line([[-0.03, EY + 0.077], [0, EY + 0.0795], [0.03, EY + 0.077]], 0.0012);
  });

  // a pipe in the corner of the mouth and spectacles (A5's signature pieces), on the head bone, outside the face's proxy
  g.proxy(null);
  if (C.pipe && !lo) {     // (too small to see from the far model's distance)
    if (due()) yield;
    g.part(rigid(head), 50);
    const my = HEAD.MY, z0 = faceZ(-0.028, my);
    g.at(TRS(-0.03, my - 0.003, z0 - 0.004, PI / 2 + 0.35, 0, 0.25)); g.loft([[0, 0.0045, 0.0045], [0.075, 0.0055, 0.0055]], 6, '#3a2618'); g.at(null);
    g.at(TRS(-0.047, my - 0.05, z0 + 0.066)); g.loft([[0, 0.012, 0.012], [0.034, 0.014, 0.014]], 7, '#5c3a22', { capTCol: '#241812' }); g.at(null);
  }
  if (C.specs && !lo) {
    if (due()) yield;
    g.part(rigid(head), 50);
    for (const s of [1, -1]) { const x = s * EX, z = faceZ(x, EY) + 0.014; g.at(TRS(x, EY - 0.002, z, 0, faceYaw(x, EY) * 0.6, 0)).add(new THREE.TorusGeometry(0.024, 0.0022, 3, lo ? 8 : 12), null, '#9a8550').at(null);
      g.box(0.004, 0.004, 0.09, '#9a8550', s * (HEAD.RX - 0.004), EY + 0.004, z - 0.06, 0, s * 0.12, 0); }
    g.box(0.03, 0.0035, 0.0035, '#9a8550', 0, EY + 0.004, faceZ(0, EY) + 0.016);
  }

  if (due()) yield;
  // ---- hair ----
  // The scalp: a shell over the skull whose lower edge is the hairline. line(a) = hairline height (u) at angle a (PI/2 = front).
  const hairline = (uFront, uSide, uBack, peak = 0) => (a) => { const fr = Math.sin(a); return fr > 0 ? lerp(uSide, uFront, sstep((fr - 0.18) / 0.62)) - peak * Math.max(0, fr - 0.93) * 3 : lerp(uSide, uBack, sstep(-fr / 0.7)); };
  const scalp = (k, line) => {
    const us = lo ? [-0.6, -0.2, 0.2, 0.6, 0.9, 0.998] : [-0.62, -0.38, -0.14, 0.1, 0.32, 0.52, 0.7, 0.85, 0.95, 0.998];
    const n = lo ? 16 : 18;
    g.loft(us.map((u) => headRing(u, k)), n, C.hair, { capB: false,
      colAt: lo ? null : (i, a) => { const q = Math.floor(a / TAU * n); return us[i] >= 0.5 && us[i] < 0.8 && (us[i] < 0.6 ? q % 3 !== 0 : q % 3 === 1) ? C.hairShine : q % 2 && us[i] < 0.8 ? C.hairMid : C.hair; },
      f: (i, a) => { const u = us[i], ul = line(a); if (u >= ul) return [1, 0]; const A = headRing(u, k), B = headRing(ul, k); return [(B[1] / A[1] + B[2] / A[2]) / 2, B[0] - A[0]]; } });
  };
  // A lock of hair rooted on the scalp at angle az (PI/2 = front) and height u, flowing down the head and round it by
  // `sweep` (radians off straight down), lifting off the head by `lift` at its tip. A blunt tongue, not a spike.
  const _n = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _x = new THREE.Vector3();
  const lock = (az, u, sweep, len, w, lift = 0.2, hex = C.hair, k = 1.05, th = 0.3) => {
    const r = headRing(u, k), ca = Math.cos(az), sa = Math.sin(az), px = r[1] * ca, py = r[0], pz = r[3] + r[2] * sa;
    _n.set(px / (HEAD.RX * HEAD.RX), (py - HC) / (HEAD.RY * HEAD.RY), pz / (HEAD.RZ * HEAD.RZ)).normalize();
    _a.set(-sa, 0, ca); _d.crossVectors(_a, _n).normalize(); if (_d.y > 0) _d.negate();           // round the head, and down it
    _a.crossVectors(_n, _d).normalize();
    _d.multiplyScalar(Math.cos(sweep)).addScaledVector(_a, Math.sin(sweep)).normalize();             // the way it flows
    _x.crossVectors(_d, _n).normalize();
    g.at(new THREE.Matrix4().makeBasis(_x, _d, _n).setPosition(px, py, pz));
    const t = w * th, o = lift * len;
    g.loft([[-len * 0.12, w * 0.8, t * 0.8, -t * 0.5], [len * 0.3, w, t * 1.1, o * 0.1], [len * 0.72, w * 0.78, t * 0.9, o * 0.5], [len, w * 0.3, t * 0.4, o]], lo ? 4 : 6, hex, { capB: false });
    g.at(null);
  };
  const flat = hatKind === 'hat' || hatKind === 'cap' || hatKind === 'watch' || hatKind === 'souwester' ? 0.5 : 1;      // hair lies flatter under a hat
  const OLD = new THREE.Matrix4().makeTranslation(0, HC - 1.63 * HEAD.SY, 0.002 - 0.004 * HEAD.SZ).multiply(new THREE.Matrix4().makeScale(HEAD.SX, HEAD.SY, HEAD.SZ));   // maps parts fitted to the old, bigger head
  const OC = 1.63;
  g.proxy(HAIRP);
  if (due()) yield;
  g.part(rigid(head), 66);
  // under anything worn close to the head the hair lies flat against the skull, so nothing comes through the cloth
  if (hatKind !== 'none' && hatKind !== 'hat' && hairStyle !== 'headscarf' && !(hatKind === 'bandana' && hairStyle === 'curls')) {
    const y0 = hatKind === 'bandana' ? 1.668 : hatKind === 'watch' ? 1.672 : 1.682;
    g.tuck = (p) => { const w = sstep((p.y - y0 - (hatKind === 'cap' || hatKind === 'bandana' ? 0.1 * Math.max(0, p.z - 0.02) : 0)) / 0.035); if (w <= 0) return; const q = Math.hypot(p.x / HEAD.RX, (p.y - HC) / HEAD.RY, (p.z - 0) / HEAD.RZ); if (q > 1.035) p.set(p.x, p.y - HC, p.z - 0).multiplyScalar(lerp(1, 1.035 / q, w)).add(_a.set(0, HC, 0)); };
  }
  if (hairStyle === 'tousle') {
    // short and tousled: a full scalp, a ring of thick locks round the sides and back, a side-swept fringe, a messy crown
    scalp(1.085, hairline(0.62, 0.02, -0.5, 0.05));
    for (let i = 0; i < 7; i++) { const az = PI * 1.5 + (i - 3) * 0.44; lock(az, 0.22 - 0.1 * Math.cos((i - 3) * 0.44), 0.25 * (i % 2 ? 1 : -1), 0.085, 0.05, 0.22, i % 2 ? C.hairMid : C.hair, 1.07); }   // the back and round to the ears
    if (due()) yield;
    g.part(rigid(hairB), 66);
    for (let i = 0; i < 8; i++) { const az = 0.2 + i * TAU / 8; if ((hatKind === 'cap' || hatKind === 'watch') && Math.sin(az) > 0.75) continue; lock(az, hatKind === 'cap' || hatKind === 'watch' ? 0.34 : 0.62, 0.3 + 0.25 * Math.sin(i * 2.4), Math.sin(az) > 0.3 ? 0.062 : 0.09, 0.056, 0.3 * flat, i % 2 ? C.hair : C.hairMid, 1.08); }
    if (hatKind !== 'cap' && hatKind !== 'watch') {
    lock(PI / 2 - 0.42, 0.74, 0.75, 0.085, 0.058, 0.35 * flat, C.hairMid, 1.09); lock(PI / 2 + 0.3, 0.78, 0.85, 0.08, 0.055, 0.3 * flat, C.hair, 1.09);      // the fringe, swept to one side
    for (let i = 0; i < 5; i++) { const az = 0.9 + i * TAU / 5; lock(az, 0.9, 0.5, 0.085, 0.06, (0.35 + 0.3 * (i % 2)) * flat, i % 2 ? C.hairMid : C.hair, 1.09); }           // the crown
    lock(PI * 1.5, 0.985, 0, 0.07, 0.055, 0.75 * flat, C.hair, 1.08);
    }
  } else if (hairStyle === 'pony') {
    scalp(1.065, hairline(0.56, -0.05, -0.4));
    g.setBase(OLD);
    if (hatKind !== 'none') {
    g.blob(0.045, OC + 0.118, 0.105, 0.105, 0.04, 0.07, C.hair, -0.5, 0, -0.35, 8, 5);        // swept fringe
    g.blob(-0.075, OC + 0.105, 0.1, 0.06, 0.035, 0.06, C.hair, -0.5, 0, 0.5, 8, 5);
    } else {      // a headband: it follows the head, higher at the brow than at the nape, with a few strands out under it at the temples
      g.setBase(null); g.det(() => { lock(PI / 2 - 0.62, 0.6, -0.42, 0.085, 0.034, 0.1, C.hair, 1.07); lock(PI / 2 + 0.66, 0.6, 0.42, 0.08, 0.032, 0.1, C.hairMid, 1.07); lock(PI / 2 + 0.34, 0.6, 0.85, 0.075, 0.034, 0.16, C.hair, 1.08); });
      const bu = [0.62, 0.77], at = (i, a) => bu[i] - 0.26 * (0.5 - 0.5 * Math.sin(a));
      g.loft(bu.map((u) => headRing(u, 1.105)), 18, C.accent, { capB: false, capT: false, f: (i, a) => { const A = headRing(bu[i], 1.105), B = headRing(at(i, a), 1.105); return [(B[1] / A[1] + B[2] / A[2]) / 2, B[0] - A[0]]; } });
      g.setBase(OLD);
    }
    g.blob(0, OC + 0.075, -0.168, 0.036, 0.036, 0.03, C.accent);                               // hair tie
    if (due()) yield;
    g.part(rigid(pony1), 66);
    g.at(TRS(0, OC + 0.075, -0.172, 0.28));
    g.loft([[-0.13, 0.05, 0.046], [-0.07, 0.058, 0.052], [-0.01, 0.04, 0.038]], 8, C.hair);
    if (due()) yield;
    g.part(rigid(pony2), 66);
    g.at(TRS(0, OC - 0.04, -0.207, 0.16));
    g.loft([[-0.2, 0.012, 0.012], [-0.1, 0.036, 0.032], [-0.0, 0.048, 0.044]], 8, [C.hairMid, C.hair], { capT: false });
    g.setBase(null);
  } else if (hairStyle === 'bob') {
    scalp(1.075, hairline(0.5, 0.2, 0.2));
    g.setBase(OLD);
    // a curtain round the back and sides down to the jaw; at the front it tucks inside the head
    if (due()) yield;
    const nb = lo ? 14 : 20, cur = (i, a) => { const front = Math.sin(a); return [front > 0.42 ? 0.78 : 1 + (i === 0 ? 0.05 : 0.018) * Math.sin(nb / 2 * a), i === 0 && front <= 0.42 ? 0.012 * Math.sin(nb / 4 * a + 1) + 0.03 * Math.max(0, -front) : 0]; };
    g.loft([[OC - 0.15, 0.146, 0.15, -0.026], [OC - 0.105, 0.172, 0.177, -0.026], [OC - 0.02, 0.174, 0.18, -0.022], [OC + 0.06, 0.168, 0.174, -0.02]], nb, C.hair, { capT: false, capBCol: C.hairMid, f: cur, colAt: lo ? null : (i, a) => (i === 2 && Math.floor(a / TAU * nb) % 3 === 0 ? C.hairShine : Math.floor(a / TAU * nb) % 2 ? C.hairMid : C.hair) });
    if (due()) yield;
    g.part(rigid(hairB), 66);
    g.blob(0.02, OC + 0.1, 0.116, 0.13, 0.05, 0.05, C.hair, -0.35, 0, -0.12, 10, 5);             // a side-swept fringe
    g.setBase(null);
  } else if (hairStyle === 'curls') {
    scalp(1.05, hairline(0.5, -0.05, -0.45));
    g.setBase(OLD);
    if (due()) yield;
    g.part(rigid(hairB), 66);
    const puff = (x, y, z, r, c = C.hair) => g.add(new THREE.IcosahedronGeometry(r, lo ? 0 : 1), TRS(x, OC + y * (y > 0.1 ? flat : 1), z), c);
    puff(0, 0.16, 0.02, 0.1, C.hairLight); puff(0.1, 0.13, 0.05, 0.08); puff(-0.1, 0.13, 0.05, 0.08, C.hairLight); puff(0.13, 0.08, -0.05, 0.085); puff(-0.13, 0.08, -0.05, 0.085);
    if (due()) yield;
    puff(0.07, 0.15, -0.09, 0.09); puff(-0.07, 0.15, -0.09, 0.09); puff(0, 0.07, -0.15, 0.095); puff(0.1, 0.0, -0.12, 0.075); puff(-0.1, 0.0, -0.12, 0.075);
    if (due()) yield;
    { const up = hatKind === 'bandana' ? 0.045 : 0; puff(0.045, 0.125 + up, 0.12 - up * 0.6, 0.062); puff(-0.05, 0.12 + up, 0.118 - up * 0.6, 0.06); } puff(0.155, 0.02, 0.0, 0.055); puff(-0.155, 0.02, 0.0, 0.055);
    g.setBase(null);
  } else if (hairStyle === 'crop') {
    if (due()) yield;
    scalp(1.035, hairline(0.64, 0.05, -0.35, 0.05));       // close to the head: a rounder, smaller silhouette than the tousle
    if (due()) yield;
    g.part(rigid(hairB), 66);
    for (let i = 0; i < 3; i++) lock(PI / 2 + (i - 1) * 0.5, 0.68, PI - 0.3 * (i - 1), 0.04, 0.046, 0.4 * flat, i === 1 ? C.hairMid : C.hair, 1.035);     // a short brushed-up front
  } else {
    // The character wave's styles (B5). Long hair hangs on three links down the back (pony-1, -2, -3: springs that swing
    // in a turn and lift under water). P1..P4: the chain's joints in the head's design space (before HK).
    const P1 = new THREE.Vector3(0, 1.7016, -0.1293), P2 = new THREE.Vector3(0, 1.5966, -0.16), P3 = new THREE.Vector3(0, 1.5004, -0.17), P4 = new THREE.Vector3(0, 1.36, -0.165);
    const _x2 = new THREE.Vector3(), _y2 = new THREE.Vector3(), _z2 = new THREE.Vector3();
    // a tube from A to B (rings [t 0..1, half-width x, half-depth z]), flattened against the back by default
    const strand = (b, A, B, rings, cols, n = 8, f) => {
      g.proxy(null); g.part(rigid(b), 66);
      _y2.subVectors(B, A); const len = _y2.length(); _y2.normalize(); _x2.set(1, 0, 0); _z2.crossVectors(_x2, _y2).normalize(); _x2.crossVectors(_y2, _z2).normalize();
      g.at(new THREE.Matrix4().makeBasis(_x2, _y2, _z2).setPosition(A));
      g.loft(rings.map(([t, w, d, z = 0]) => [t * len, w, d, z]), n, cols, { f });
      g.at(null);
    };
    const braid = (i, a) => [1 + 0.12 * Math.cos(2 * a) * (i % 2 ? 1 : -1), 0];     // plaited: the strands bulge in turn
    if (hairStyle === 'plait') {
      scalp(1.06, hairline(0.56, -0.05, -0.4));
      g.setBase(OLD); g.blob(0.03, OC + 0.118, 0.105, 0.11, 0.038, 0.07, C.hair, -0.5, 0, -0.3, 8, 5); g.setBase(null);    // a parting swept to the side
      const bands = (k) => Array.from({ length: k }, (_, i) => (i % 2 ? C.hairMid : C.hair));
      strand(pony1, P1, P2, [[-0.15, 0.05, 0.035], [0.15, 0.045, 0.034], [0.4, 0.042, 0.032], [0.65, 0.04, 0.03], [1, 0.038, 0.029]], bands(4), 8, braid);
      strand(pony2, P2, P3, [[0, 0.038, 0.029], [0.35, 0.036, 0.028], [0.7, 0.034, 0.027], [1, 0.032, 0.025]], bands(3), 8, braid);
      strand(pony3, P3, P4, [[0, 0.032, 0.025], [0.3, 0.03, 0.024], [0.55, 0.027, 0.022], [0.62, 0.03, 0.026], [0.7, 0.03, 0.026], [0.78, 0.022, 0.018], [1, 0.03, 0.02]], [C.hair, C.hairMid, C.hair, C.accent, C.accent, C.hair], 8);   // a ribbon near the end, and the tuft
    } else if (hairStyle === 'bun') {
      scalp(1.062, hairline(0.56, -0.02, -0.42));
      g.setBase(OLD);
      g.blob(0, OC + 0.115, -0.16, 0.075, 0.07, 0.06, C.hair, -0.3, 0, 0, 10, 7);         // the bun, high at the back
      g.det(() => { g.blob(0.02, OC + 0.135, -0.19, 0.05, 0.02, 0.04, C.hairMid, -0.6, 0.4, 0, 7, 4); g.loft([[OC + 0.075, 0.07, 0.06, -0.15], [OC + 0.09, 0.073, 0.063, -0.15]], 10, C.accent, { capB: false, capT: false }); });   // a twist in it, and its band
      g.part(rigid(hairB), 66);
      g.blob(0.04, OC + 0.115, 0.108, 0.1, 0.036, 0.065, C.hair, -0.5, 0, -0.35, 8, 5);
      g.setBase(null);
    } else if (hairStyle === 'long') {
      scalp(1.07, hairline(0.52, 0.1, 0.1));
      g.setBase(OLD);
      const cur = (i, a) => { const front = Math.sin(a); return [front > (i <= 1 ? 0.05 : 0.42) ? (i === 0 ? 0.4 : 0.78) : 1 + (i === 0 ? 0.05 : 0.02) * Math.sin(7 * a), 0]; };      // below the ears it stays behind them (no beard of hair)
      g.loft([[OC - 0.17, 0.16, 0.165, -0.035], [OC - 0.1, 0.175, 0.18, -0.026], [OC - 0.02, 0.174, 0.18, -0.022], [OC + 0.06, 0.168, 0.174, -0.02]], 14, [C.hairLight, C.hair, C.hair], { capT: false, capBCol: C.hair, f: cur });   // down past the jaw at the sides
      g.part(rigid(hairB), 66);
      g.blob(-0.02, OC + 0.1, 0.112, 0.13, 0.05, 0.05, C.hair, -0.35, 0, 0.12, 10, 5);
      g.setBase(null);
      strand(pony1, P1.clone().add(_v.set(0, -0.02, -0.01)), P2, [[-0.1, 0.12, 0.05], [0.4, 0.13, 0.045], [1, 0.13, 0.04]], C.hair, 10);       // the mass down the back, to the shoulder blades
      strand(pony2, P2, P3, [[0, 0.13, 0.04], [0.5, 0.128, 0.036], [1, 0.12, 0.032]], [C.hair, C.hairMid], 10);
      strand(pony3, P3, P4, [[0, 0.12, 0.032], [0.6, 0.1, 0.026], [1, 0.06, 0.014]], [C.hairMid, C.hair], 10, (i, a) => [1 + (i === 2 ? 0.25 * Math.sin(5 * a) : 0), 0]);
    } else if (hairStyle === 'queue') {
      scalp(1.045, hairline(0.6, -0.02, -0.4, 0.04));       // a sailor's queue: combed back tight, tied with a ribbon at the nape
      g.setBase(OLD); g.blob(0, OC + 0.07, -0.17, 0.034, 0.032, 0.026, C.accent); g.det(() => { g.blob(0.04, OC + 0.07, -0.175, 0.03, 0.016, 0.01, C.accent, 0, 0, 0.5, 6, 4); g.blob(-0.04, OC + 0.07, -0.175, 0.03, 0.016, 0.01, C.accent, 0, 0, -0.5, 6, 4); }); g.setBase(null);
      strand(pony1, P1.clone().add(_v.set(0, -0.04, -0.012)), P2, [[0, 0.026, 0.024], [1, 0.024, 0.022]], C.hair, 7);
      strand(pony2, P2, P3, [[0, 0.024, 0.022], [1, 0.02, 0.018]], C.hair, 7);
      strand(pony3, P3, P4, [[0, 0.02, 0.018], [0.7, 0.016, 0.014], [1, 0.004, 0.004]], [C.hair, C.hairMid], 7);
    } else if (hairStyle === 'headscarf') {
      scalp(1.06, hairline(0.56, -0.02, -0.4));
      g.part(rigid(head), 60); g.proxy(null);
      g.setBase(OLD);     // the scarf over the crown, knotted at the nape; the long hair comes out below the knot
      g.loft([[OC + 0.03, 0.172, 0.18, -0.012], [OC + 0.08, 0.182, 0.19, -0.012], [OC + 0.14, 0.15, 0.158, -0.016], [OC + 0.18, 0.06, 0.066, -0.02]], 14, [C.accent, C.accentLight, C.accent], { capB: false, f: (i, a) => [i === 0 && Math.sin(a) > 0.6 ? 0.98 : 1, i === 0 ? 0.03 * Math.max(0, Math.sin(a)) : 0] });
      g.blob(0, OC + 0.05, -0.185, 0.045, 0.036, 0.03, C.accent);
      g.det(() => { g.box(0.04, 0.09, 0.01, C.accent, 0.03, OC - 0.01, -0.19, 0.2, 0, 0.3); g.box(0.04, 0.08, 0.01, C.accent, -0.028, OC - 0.005, -0.19, 0.2, 0, -0.3); });
      g.setBase(null);
      strand(pony1, P1.clone().add(_v.set(0, -0.07, -0.02)), P2, [[0, 0.06, 0.03], [1, 0.08, 0.032]], C.hair, 8);
      strand(pony2, P2, P3, [[0, 0.08, 0.032], [1, 0.085, 0.03]], [C.hair, C.hairMid], 8);
      strand(pony3, P3, P4, [[0, 0.085, 0.03], [0.6, 0.07, 0.024], [1, 0.03, 0.012]], C.hair, 8);
    } else {      // 'shaved': the sides cut close, a long top swept over to one side
      scalp(1.025, hairline(0.62, 0.3, 0.0, 0.05));                  // the shaved sides and back, a shade of the hair
      g.part(rigid(hairB), 66);
      for (let i = 0; i < 6; i++) lock(PI / 2 - 0.9 + i * 0.36, 0.86 - 0.04 * Math.abs(i - 2.5), 1.25, 0.13, 0.065, 0.55 * flat, i % 2 ? C.hairMid : C.hair, 1.1);
      lock(PI / 2 + 0.55, 0.74, 1.4, 0.12, 0.06, 0.6 * flat, C.hair, 1.1);
    }
    g.proxy(HAIRP);
  }
  g.tuck = null;

  if (due()) yield;
  // ---- headwear (fitted to the old head, mapped onto this one) ----
  g.proxy(null);
  g.setBase(OLD);
  const hpY = 1.725, hpZ = -0.012, rpY = hpY + 0.03, rpZ = hpZ - 0.19;      // where the hat and ribbon bones were on the old head
  if (hatKind === 'bandana') {
    // a bandana tied round the brow: the knot and two tails at the back
    if (due()) yield;
    g.part(rigid(hatPivot), 50);
    g.loft([[OC + 0.056, 0.164, 0.172, -0.004], [OC + 0.078, 0.167, 0.175, -0.004], [OC + 0.126, 0.158, 0.166, -0.006], [OC + 0.16, 0.12, 0.128, -0.01]], 14, [C.accent, C.accentLight, C.accent], { capB: false, capT: false });
    g.blob(0, OC + 0.08, -0.178, 0.04, 0.034, 0.03, C.accent);
    g.det(() => { for (const a of [0.5, 1.2, 1.9, 2.6]) g.box(0.016, 0.016, 0.008, C.stripe, Math.cos(a) * 0.166, OC + 0.09, Math.sin(a) * 0.174 - 0.004, 0, PI / 2 - a, 0); });   // a few dots of pattern
    if (due()) yield;
    g.part(rigid(ribbon), 40);
    g.at(TRS(0, rpY, rpZ, -0.5));
    g.box(0.05, 0.012, 0.17, C.accent, -0.04, -0.03, -0.07, 0.5, 0.3, 0);
    g.box(0.05, 0.012, 0.15, C.accent, 0.036, -0.02, -0.06, 0.4, -0.3, 0);
    g.at(null);
  } else if (hatKind === 'cap') {
    // a soft sailor's cap: a low crown, a band and a short peak
    if (due()) yield;
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hpY - 0.004, hpZ - 0.004, -0.03));
    g.loft([[-0.02, 0.168, 0.176], [0.03, 0.168, 0.176], [0.05, 0.19, 0.196], [0.085, 0.186, 0.19], [0.118, 0.13, 0.136]], 14, [C.accent, C.hat, C.hat, C.hatLight], { capB: false, capTCol: C.hatLight, f: (i, a) => (i >= 2 ? [1 + 0.03 * Math.sin(3 * a + 1), i === 2 ? 0.008 * Math.sin(2 * a) : 0] : [1, 0]) });
    g.at(TRS(0, hpY + 0.006, hpZ - 0.004, 0.1));
    g.prism([[-0.13, 0.118], [-0.075, 0.2], [0, 0.225], [0.075, 0.2], [0.13, 0.118], [0.07, 0.15], [-0.07, 0.15]].reverse(), -0.016, -0.004, C.hatEdge, C.hatEdge);
    g.at(TRS(0, hpY - 0.004, hpZ - 0.004, -0.03)); g.det(() => g.blob(0, 0.008, 0.177, 0.017, 0.017, 0.006, C.buckle, 0, 0, 0, 8, 4));
    g.at(null);
  } else if (hatKind === 'watch') {
    // a knitted watch cap: a round crown pulled well down, the rim folded up thick
    if (due()) yield;
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hpY - 0.004, hpZ - 0.006, -0.12));
    g.loft([[-0.04, 0.172, 0.18], [-0.032, 0.18, 0.188], [0.022, 0.182, 0.19], [0.03, 0.172, 0.18]], 14, [C.hatEdge, C.hatEdge, C.hatEdge], { capB: false, capT: false });
    g.loft([[0.026, 0.17, 0.178], [0.07, 0.168, 0.176], [0.11, 0.14, 0.148], [0.14, 0.085, 0.09], [0.152, 0.02, 0.022]], 14, [C.hat, C.hat, C.hatLight, C.hat], { capB: false, f: (i, a) => (i >= 1 && i <= 2 ? [1 + 0.012 * Math.sin(16 * a), 0] : [1, 0]) });   // ribs
    g.at(null);
  } else if (hatKind === 'souwester') {
    // a rain hat: a low round crown and a brim that runs long and low over the back of the neck
    if (due()) yield;
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hpY + 0.006, hpZ - 0.01, -0.1));
    g.loft([[-0.004, 0.172, 0.18], [0.07, 0.168, 0.176], [0.115, 0.138, 0.145], [0.142, 0.06, 0.064]], 14, [C.hat, C.hatLight, C.hat], { capB: false, capTCol: C.hat });
    const back = (a) => Math.max(0, -Math.sin(a));
    g.loft([[-0.03, 0.27, 0.27], [-0.018, 0.276, 0.276], [-0.004, 0.176, 0.184], [0.006, 0.17, 0.178]], 14, [C.hatEdge, C.hat, C.hat],
      { capBCol: C.hatEdge, capT: false, f: (i, a) => (i <= 1 ? [0.78 + 0.42 * back(a), -0.085 * back(a) + (i === 0 ? -0.004 : 0)] : [1, 0]) });
    g.det(() => g.box(0.008, 0.06, 0.008, C.hatEdge, 0.16, -0.06, 0.02, 0, 0, 0.2));   // the chin tie
    g.at(null);
  } else if (hasHat) {
    // straw hat: a floppy brim, a band, ribbon ends off the back
    if (due()) yield;
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hpY + 0.014, hpZ - 0.012, -0.16));
    const wave = (a) => [1 + 0.03 * Math.sin(3 * a + 0.7) + 0.015 * Math.sin(5 * a + 2), 0.024 * Math.sin(2 * a + 0.4) - 0.01], nh = lo ? 14 : 22;
    { // the brim bends in two halves, front and back, on its own bones: more toward the edge
      const hb = hatPivot.userData.i, fb = brimF.userData.i, bb = brimB.userData.i, cz = hpZ * HEAD.SZ;
      g.part((x, y, z, o) => { const dz = z - cz, r = Math.hypot(x, dz); o[0] = hb; o[1] = dz > 0 ? fb : bb; o[2] = sstep((r - 0.165) / 0.12) * sstep(Math.abs(dz) / 0.2); }, 50);
      // (plaited straw: rings of two shades, above and below)
      const BR = lo ? [[-0.004, 0.17, 0.172, 0], [-0.026, 0.33, 0.33, 1], [-0.008, 0.372, 0.37, 1], [0.004, 0.358, 0.356, 1], [0.024, 0.19, 0.192, 0]]
        : [[-0.004, 0.17, 0.172, 0], [-0.014, 0.225, 0.225, 0.4], [-0.02, 0.28, 0.28, 0.75], [-0.026, 0.335, 0.334, 1], [-0.012, 0.37, 0.368, 1], [0.001, 0.362, 0.36, 1], [0.011, 0.306, 0.305, 0.8], [0.02, 0.25, 0.25, 0.45], [0.028, 0.19, 0.192, 0]];
      g.loft(BR.map((r) => [r[0], r[1], r[2]]), nh, lo ? [C.hatUnder, C.hatEdge, C.hatEdge, C.hatLight] : [C.hatUnder2, C.hatUnder, C.hatUnder2, C.hatEdge, C.hatEdge, C.hatLight, C.hat, C.hatLight], { capBCol: C.hatEdge, capT: false, f: (i, a) => { const w = wave(a), k = BR[i][3]; return [1 + (w[0] - 1) * k, w[1] * k]; } });
    }
    g.part(rigid(hatPivot), 50);
    g.loft([[0.022, 0.19, 0.192], [0.036, 0.188, 0.19], [0.082, 0.183, 0.185], [0.09, 0.176, 0.178], [0.14, 0.164, 0.166], [0.166, 0.128, 0.132], [0.17, 0.06, 0.063]].filter((r, i) => !lo || i % 2 === 0 || i === 5), lo ? 14 : 18, lo ? [C.accent, C.hat, C.hatLight, C.hatLight] : [C.hatUnder, C.accent, C.accent, C.hat, C.hatLight, C.hat], { capB: false, capTCol: C.hatLight, f: (i, a) => [i >= 4 ? 1 - 0.05 * Math.max(0, Math.sin(a)) ** 4 : 1, i === 6 ? -0.012 * Math.max(0, Math.sin(a)) : 0] });
    g.box(0.06, 0.042, 0.034, C.accent, 0, 0.06, -0.186);
    if (due()) yield;
    g.part(rigid(ribbon), 40);
    g.at(TRS(0, rpY, rpZ, -0.12));
    g.box(0.042, 0.01, 0.25, C.accent, -0.038, -0.03, -0.13, 0.16, 0.22, 0);
    g.box(0.042, 0.01, 0.22, C.accent, 0.034, -0.026, -0.115, 0.14, -0.2, 0);
    g.at(null);
  }

  if (due()) yield;
  // ---- swim mask and snorkel ----
  g.setBase(null);
  if (due()) yield;
  g.part(rigid(mask), 50);
  {
    const mz = faceZ(0, EY), my = EY + 0.003;
    g.at(TRS(0, my, 0, PI / 2, 0, 0));        // loft axis -> forward: a soft skirt on the face, the frame, the glass
    g.loft([[mz - 0.05, 0.097, 0.047], [mz - 0.014, 0.103, 0.051], [mz + 0.014, 0.103, 0.051], [mz + 0.028, 0.094, 0.043]], 12, [C.gear, C.mask, C.mask], { e: 0.62, capB: false, capTCol: C.glass });
    g.at(null);
    g.det(() => { g.box(0.04, 0.012, 0.006, C.glint, 0.045, my + 0.016, mz + 0.029, 0, 0, 0.5); g.box(0.016, 0.009, 0.006, C.glint, 0.07, my + 0.002, mz + 0.029, 0, 0, 0.5); });   // glints
    g.box(0.04, 0.044, 0.05, C.mask, 0, my - 0.04, mz + 0.006, 0.25);                                 // nose pocket
    g.loft([[my - 0.014, HEAD.RX * 1.07, HEAD.RZ * 1.09, -0.004], [my + 0.016, HEAD.RX * 1.07, HEAD.RZ * 1.09, -0.004]], 14, C.gear, { capB: false, capT: false, f: (i, a) => [Math.sin(a) > 0.5 ? 0.8 : 1, 0] });   // strap
  }
  g.setBase(OLD);
  g.det(() => g.box(0.03, 0.03, 0.02, C.gear, -0.17, OC + 0.012, 0.03));                              // the snorkel keeper
  g.setBase(null);
  {   // mouthpiece: a bite piece at the lips and the tube round the cheek to the snorkel
    const A = new THREE.Vector3(-0.006, HEAD.MY, faceZ(0, HEAD.MY) + 0.008), B = new THREE.Vector3(-0.146, HEAD.MY + 0.004, 0.03), M = new THREE.Vector3(-0.1, HEAD.MY - 0.002, 0.108);
    const rod = (a, b, r) => { const d = b.clone().sub(a), len = d.length(); d.normalize(); const x = new THREE.Vector3(0, 1, 0).cross(d).normalize(), z = x.clone().cross(d);
      g.at(new THREE.Matrix4().makeBasis(x, d, z).setPosition(a)); g.loft([[0, r, r], [len, r, r]], 6, C.gear); g.at(null); };
    rod(A, M, 0.017); rod(M, B, 0.019);
    g.box(0.046, 0.026, 0.022, C.gear, 0, HEAD.MY, faceZ(0, HEAD.MY) + 0.008);
  }
  g.setBase(OLD);
  g.at(TRS(-0.176, OC - 0.1, 0.03, -0.3));
  g.loft([[0, 0.022, 0.022], [0.3, 0.022, 0.022]], 6, C.snorkel);
  g.loft([[0.3, 0.027, 0.027], [0.37, 0.027, 0.027]], 6, C.finTrim);
  g.setBase(null);

  if (due()) yield;
  // ---- creel (fish basket) on the left hip ----
  if (due()) yield;
  g.part(rigid(creel), 50);
  if (!C.noKit) {
    const p = W(creel);
    g.at(TRS(p.x + 0.025, p.y, p.z - 0.03, 0, 0.78, 0));       // flat against the back of the hip
    g.loft([[-0.2, 0.078, 0.044], [-0.16, 0.094, 0.054], [-0.02, 0.088, 0.05]], 8, C.bag, { capTCol: C.gear });
    g.det(() => { g.loft([[-0.16, 0.1, 0.062], [-0.128, 0.099, 0.061]], 8, C.bagLight, { capB: false, capT: false }); g.loft([[-0.03, 0.094, 0.058], [-0.012, 0.094, 0.058]], 8, C.bagLight, { capB: false, capT: false }); g.box(0.03, 0.04, 0.012, C.buckle, 0, -0.07, 0.06); });
    g.at(TRS(p.x + 0.045, p.y, p.z - 0.035, PI / 2, 0.55, 0));
    g.prism([[-0.022, 0.04], [0.022, 0.04], [0.05, -0.075], [0, -0.045], [-0.05, -0.075]], -0.007, 0.007, C.fish);
    g.at(null);
  }

  if (due()) yield;
  // ---- the mesh ----
  const geo = yield* g.buildSteps(due);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.6);     // covers every pose (prone, arms out, fins)
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-2.6, -1.7, -2.6), new THREE.Vector3(2.6, 3.5, 2.6));
  return geo;
  }
  // The crowd model (a third level of detail, beyond about 60 m): the same skeleton, build, head and colours in a few
  // simple tubes, about 600 triangles. It keeps the silhouette (hat, hair, coat or shirt, trousers or bare legs).
  function* crowdGeo(g, due, legwear) {
    g.lo = false;
    const coatC = !!COATS[C.top], hemY = coatC ? { jacket: 0.93, coat: 0.92, oilskin: 0.865, smock: 0.855 }[C.top] : C.tuck ? 1.0 : 0.965, cw = coatC ? 0.022 : 0;
    const SC = C.top === 'waistcoat' ? C.stripe : C.shirt, cloth = C.legs !== 'shorts', shod = C.feet === 'boot' || C.feet === 'shoe' || C.feet === 'moc';
    g.part(rigid(pelvis), 60);
    legwear(2);
    g.part(hinge(chest, pelvis, 1.06, 0.075), 60);
    g.loft([[hemY, 0.185 + cw, 0.14 + cw], [1.15, 0.163 + cw, 0.12 + cw], [1.31, 0.205 + cw, 0.132 + cw], [1.39, 0.17, 0.1], [1.442, 0.084, 0.076]], 6, C.top === 'vest' ? [C.shirt, C.shirt, C.shirt, C.skin] : C.shirt, { e: 0.85, capT: false });
    if (C.apron) g.box(0.27, 0.4, 0.02, typeof C.apron === 'string' ? C.apron : '#d8ccb0', 0, 0.82, 0.16);
    g.part(rigid(neck), 60);
    g.loft([[1.39, 0.07, 0.07], [1.53, 0.064, 0.066]], 5, C.skin, { capB: false, capT: false });
    g.part(rigid(head), 60);
    g.ball(0, HEAD.C, 0.004, HEAD.RX, HEAD.RY, HEAD.RZ, 7, 4, C.skin);
    const close = hairStyle === 'crop' || hairStyle === 'shaved', hk = close ? 1.04 : 1.08;
    g.ball(0, HEAD.C + 0.016, -0.016, HEAD.RX * hk, HEAD.RY * hk, HEAD.RZ * hk, 7, 3, C.hair, { p0: close ? 0.3 : 0.12, capB: false });
    if (!close) g.box(0.2, 0.12, 0.08, C.hair, 0, HEAD.C - 0.02, -0.09);      // the back of the hair, down to the nape
    if (LONG[hairStyle] || hairStyle === 'bob' || hairStyle === 'pony') g.box(hairStyle === 'long' ? 0.24 : 0.09, hairStyle === 'bob' ? 0.14 : 0.26, 0.06, C.hair, 0, hairStyle === 'bob' ? 1.6 : 1.5, -0.13);
    if (hairStyle === 'curls') g.ball(0, HEAD.C + 0.03, -0.01, HEAD.RX * 1.3, HEAD.RY * 1.2, HEAD.RZ * 1.3, 6, 3, C.hair, { p0: -0.1, capB: false });
    if (F.beard === 'full') g.ball(0, HEAD.C - 0.06, 0.03, HEAD.RX * 0.95, HEAD.RY * 0.5, HEAD.RZ * 0.95, 6, 2, C.hair, { p1: 0, capT: false });
    if (hasHat) {
      g.part(rigid(hatPivot), 60);
      if (hatKind === 'hat') { g.add(new THREE.CylinderGeometry(0.31, 0.31, 0.016, 8, 1), TRS(0, 1.722, -0.012), C.hatEdge); g.add(new THREE.CylinderGeometry(0.135, 0.16, 0.12, 7, 1), TRS(0, 1.785, -0.012), C.hat); }
      else if (hatKind === 'souwester') { g.add(new THREE.CylinderGeometry(0.23, 0.25, 0.016, 8, 1), TRS(0, 1.7, -0.04, 0.12), C.hat); g.ball(0, 1.72, -0.012, 0.15, 0.11, 0.155, 7, 2, C.hat, { p0: 0, capB: false }); }
      else g.ball(0, 1.705, -0.012, 0.155, 0.12, 0.16, 7, 2, hatKind === 'bandana' ? C.accent : C.hat, { p0: 0, capB: false });
    }
    if (due()) yield;
    for (const ar of [L, R]) {
      const s = ar.side, ax = s * DIM.shX;
      g.part(rigid(ar.sh), 60);
      g.loft([[1.1, 0.062, 0.066, 0, ax], [1.42, 0.058, 0.062, 0, ax]], 5, C.sleeve === 'none' ? C.skin : C.sleeve === 'short' ? [SC] : SC);
      g.part(hinge(ar.sh, ar.el, 1.08, 0.04), 60);
      g.loft([[0.84, 0.042 + (C.sleeve === 'long' ? cw + 0.01 : 0), 0.046 + (C.sleeve === 'long' ? cw + 0.01 : 0), 0, ax], [1.1, 0.054, 0.057, 0, ax]], 5, C.sleeve === 'long' ? SC : C.skin, { capT: false, capB: C.sleeve === 'long' });
      g.part(rigid(ar.hand), 60);
      g.blob(ax, 0.775, 0.004, 0.026, 0.068, 0.05, C.skin, 0, 0, 0, 5, 3);
    }
    for (const lg of [LL, RL]) {
      const hx = lg.side * DIM.hipX;
      g.part(hinge(lg.hip, lg.knee, 0.46, 0.05), 60);
      g.loft([[0.06, 0.048, 0.053, 0, hx], cloth ? [0.32, 0.045, 0.05, 0, hx] : [0.55, 0.068, 0.074, 0, hx]], 5, shod && cloth ? C.boot : C.skin, { capT: false });
      g.part(rigid(lg.foot), 60);
      g.box(0.105, 0.075, 0.25, shod ? C.boot : C.skin, hx, 0.04, 0.05);
    }
    const geo = yield* g.buildSteps(due);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.6);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-2.6, -1.7, -2.6), new THREE.Vector3(2.6, 3.5, 2.6));
    return geo;
  }
  // Two levels of detail on the same skeleton: the full model, and a far one (half the segments, no small parts).
  // opts.suit: the clothes worn in the water (a bathing costume), as outfit and colour overrides of this look. Its two
  // meshes are made now, so going in the water never waits for them; setSuit(on) swaps them in (the animator does it).
  const suitPair = (o) => { const it = suitSteps(o, NEVER); for (;;) { const r = it.next(); if (r.done) return r.value; } };
  function* suitSteps(o, due) {
    if (!o || !o.suit) return null;
    const keep = { C, F, hairStyle, hasHat, hatKind, build };
    ({ C, F, hairStyle, hasHat, hatKind, build } = lookOf({ ...o, ...o.suit, palette: { ...(typeof o.palette === 'object' ? o.palette : PALETTES[o.palette] ?? {}), ...(o.suit.palette ?? {}) } }));
    suitBare = !!o.suit.bare;
    const pair = [yield* makeGeoSteps(false, due), yield* makeGeoSteps(true, due)];
    suitCrowd = yield* makeGeoSteps(2, due);
    suitBare = false;
    ({ C, F, hairStyle, hasHat, hatKind, build } = keep);
    return pair;
  }
  let suitCrowd = null;
  // every model, one after the other: the full one, far, crowd, then the suit's
  function* geosSteps(due, opts2 = opts) { return { near: yield* makeGeoSteps(false, due), far: yield* makeGeoSteps(true, due), crowd: yield* makeGeoSteps(2, due), suit: yield* suitSteps(opts2, due) }; }
  if (steps) return { geos: geosSteps(steps), finish: finishRig };
  { const it = geosSteps(NEVER); let r; do r = it.next(); while (!r.done); return finishRig(r.value); }
  function finishRig(geos) {
  let geometry = geos.near, geometryFar = geos.far, geometryCrowd = geos.crowd, suitGeo = geos.suit, suitOn = false, far = 0;   // far: 0 near, 1 far, 2 crowd
  const pickGeo = () => (suitOn && suitGeo ? (far === 2 ? suitCrowd : suitGeo[far]) : far === 2 ? geometryCrowd : far ? geometryFar : geometry);
  const mesh = new THREE.SkinnedMesh(geometry, material());
  // Whoever drops a person frees the model that shows (root.traverse, geometry.dispose); the ones put by for other distances and
  // the bones' texture go with it, or each person who came and went would leave them on the card for good.
  const allGeos = () => [geometry, geometryFar, geometryCrowd, ...(suitGeo ?? []), ...(suitCrowd ? [suitCrowd] : [])];
  const together = () => { const all = allGeos(); let busy = false; const free = (e) => { if (busy) return; busy = true; for (const g of all) if (g !== e.target) g.dispose(); if (mesh.skeleton) mesh.skeleton.dispose(); busy = false; }; for (const g of all) g.addEventListener('dispose', free); };
  together();
  mesh.name = 'character'; mesh.castShadow = true; mesh.receiveShadow = false;   // shadow-map texels are bigger than a face
  mesh.boundingSphere = geometry.boundingSphere.clone(); mesh.boundingBox = geometry.boundingBox.clone();
  mesh.computeBoundingSphere = () => {}; mesh.computeBoundingBox = () => {};    // keep the fixed bounds (the default re-skins every vertex)
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  // LOD: the far model beyond about 24 m from the camera that draws the main view (rig.autoLOD = false to drive it by hand)
  // setLOD(level): false or 0 = near, true or 1 = far, 2 = the crowd model. rig.lod reads it back (0, 1 or 2).
  function setLOD(level) { const L2 = level === 2 ? 2 : level ? 1 : 0; if (L2 === far) return; far = L2; mesh.geometry = pickGeo(); }
  function setSuit(on) { on = !!on; if (on === suitOn) return; suitOn = on; mesh.geometry = pickGeo(); }
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (!rig.autoLOD || !camera.isPerspectiveCamera || renderer.getRenderTarget()) return;
    const e = mesh.matrixWorld.elements, c = camera.matrixWorld.elements, dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14], d2 = dx * dx + dy * dy + dz * dz;
    let want = far;      // near to 26 m, far to 62 m, the crowd model beyond; each step back has a margin, so it never flickers
    if (far === 0) { if (d2 > 26 * 26) want = d2 > 62 * 62 ? 2 : 1; } else if (far === 1) { if (d2 < 22 * 22) want = 0; else if (d2 > 62 * 62) want = 2; } else if (d2 < 58 * 58) want = d2 < 22 * 22 ? 0 : 1;
    if (want !== far) setLOD(want);
  };
  // Wet look: cloth and hair go darker and a little bluer, skin just a touch. 0 = dry, 1 = just out of the water.
  const wetState = { w: 0, sets: null };
  function setWet(w) {
    w = Math.round(clamp(w, 0, 1) * 24) / 24;
    if (w === wetState.w) return;
    wetState.w = w;
    if (!wetState.sets) {
      wetState.sets = [geometry, geometryFar, geometryCrowd, ...(suitGeo ?? []), ...(suitCrowd ? [suitCrowd] : [])].map((gm) => {
        const at = gm.attributes.color, base = at.array.slice(), k = new Float32Array(at.count), dry = gm.userData.dry;
        for (let i = 0; i < at.count; i++) k[i] = dry[i] ? 0.3 : 1;
        return { at, base, k };
      });
    }
    for (const { at, base, k } of wetState.sets) {
      const a = at.array;
      for (let i = 0, n = at.count; i < n; i++) { const d = w * k[i], j = i * 3; a[j] = base[j] * (1 - 0.34 * d); a[j + 1] = base[j + 1] * (1 - 0.28 * d); a[j + 2] = base[j + 2] * (1 - 0.2 * d); }
      at.needsUpdate = true;
    }
  }
  hat.visible = hasHat; mask.visible = false; LL.fin.visible = RL.fin.visible = false;   // after the bind: the bind pose has them at full size

  // grip points: in the hollow of each palm
  const grip = (ar, name) => { const o = new THREE.Object3D(); o.name = name; o.position.set(-ar.side * DIM.gripX, DIM.gripY, 0); ar.hand.add(o); return o; };
  const handTool = grip(R, 'player-hand'), handL = grip(L, 'player-hand-left');

  // fingers: 0 = relaxed, 1 = closed round a shaft. setHandPose(side, 'rest' | 'grip' | 'open' | 'point') sets one of the
  // four hand shapes (B6): 'open' spreads the hand flat, 'point' keeps the index finger out while the rest close; 'rest'
  // and 'grip' hand control back to setGrip (the animator calls setGrip every frame).
  const gripAmt = { L: -1, R: -1 }, handPose = { L: 'rest', R: 'rest' };
  function fingers(ar, a, ai, th) {
    const s = -ar.side;      // curl toward the palm
    ar.f1.rotation.z = s * lerp(0.42, 1.25, a); ar.f2.rotation.z = s * lerp(0.55, 1.45, a);     // (a hand that hangs is half curled, the index finger a little less)
    ar.i1.rotation.z = s * lerp(0.3, 1.2, ai); ar.i2.rotation.z = s * lerp(0.42, 1.4, ai);
    ar.th.rotation.set(lerp(-0.06, -0.5, th), s * lerp(0.3, 0.95, th), s * lerp(0.1, 0.5, th));
  }
  function setGrip(side, amount) {
    const ar = side === 'L' ? L : R, a = clamp(amount, 0, 1);
    if (Math.abs(gripAmt[side] - a) < 1e-3) return;
    gripAmt[side] = a;
    const p = handPose[side];
    if (p === 'open') { fingers(ar, 0, 0, 0); ar.f1.rotation.z *= 0.15; ar.f2.rotation.z *= 0.15; ar.i1.rotation.z *= 0.1; ar.i2.rotation.z *= 0.1; ar.th.rotation.y -= -ar.side * 0.35; }
    else if (p === 'point') { fingers(ar, 1, 0, 0.85); ar.i1.rotation.z *= 0.05; ar.i2.rotation.z *= 0.05; }
    else fingers(ar, a, a, a);
  }
  function setHandPose(side, pose) {
    const p = pose === 'open' || pose === 'point' || pose === 'grip' ? pose : 'rest';
    handPose[side] = p === 'grip' ? 'rest' : p;
    const a = p === 'grip' ? 1 : p === 'rest' ? 0 : gripAmt[side];
    gripAmt[side] = -1; setGrip(side, a < 0 ? 0 : a);
  }
  setGrip('L', 0); setGrip('R', 0);

  // ---- cloth motion (A6) and the third link of long hair (B5): springs on the bones the character wave added. Called at
  // the end of updateSecondary with its own inputs, so it needs no state from there. No allocations.
  const CL = { skX: { x: 0, v: 0 }, skZ: { x: 0, v: 0 }, saX: { x: 0, v: 0 }, saZ: { x: 0, v: 0 }, apX: { x: 0, v: 0 }, p3: { x: 0, v: 0 },
    p1x: { x: 0, v: 0 }, p1z: { x: 0, v: 0 }, p2x: { x: 0, v: 0 }, p2z: { x: 0, v: 0 } };
  function clothMotion(dt, speed, accel, yawRate, water, t, run, flut, wb, ws) {      // wb, ws: the wind (character.js AIR) from ahead and to the left, -1..1
    if (dt <= 0) return;
    const back = Math.max(0, LL.hip.rotation.x, RL.hip.rotation.x), fwd = Math.min(0, LL.hip.rotation.x, RL.hip.rotation.x);
    if (top0() === 'coat' || (!C.tuck && !COATS[C.top])) {      // a coat's skirts, or the tail of a shirt worn loose (lighter: it lifts and flutters sooner)
      const lt = top0() === 'coat' ? 1 : 1.5;
      const most = lt === 1 ? 0.62 + (water ? 0.4 : 0) : 1.3;      // (heavy cloth: it streams, it does not stand straight out)
      spring(CL.skX, clamp(back * 0.8 + speed * 0.05 + Math.max(0, wb) * 0.3 * lt + flut * run * 0.06 * lt * lt + accel * 0.01 + (water ? 0.6 + Math.sin(t * 1.3) * 0.15 : 0), -0.1, most), 70, 8, dt);
      spring(CL.skZ, clamp(yawRate * 0.06, -0.3, 0.3) + ws * 0.12, 50, 7, dt);
      skirtL.rotation.set(CL.skX.x + (LL.hip.rotation.x > 0 ? LL.hip.rotation.x * 0.3 : 0), 0, CL.skZ.x); skirtR.rotation.set(CL.skX.x + (RL.hip.rotation.x > 0 ? RL.hip.rotation.x * 0.3 : 0), 0, CL.skZ.x);
    }
    if (C.sash) {
      spring(CL.saX, clamp(back * 0.5 - fwd * 0.3 + speed * 0.04 + Math.abs(wb) * 0.2 + flut * run * 0.1 + (water ? 0.5 + Math.sin(t * 1.5) * 0.2 : 0), -0.3, 1.2), 60, 7, dt);
      spring(CL.saZ, clamp(yawRate * 0.1 + ws * 0.3 + Math.sin(t * 1.1) * 0.03, -0.6, 0.6), 40, 6, dt);
      sash.rotation.set(CL.saX.x, 0, CL.saZ.x);
    }
    if (C.apron) { spring(CL.apX, clamp(fwd * 1.02 - speed * 0.03, -1.25, 0.2), 130, 14, dt); apronB.rotation.x = CL.apX.x; }
    if (LONG[hairStyle]) {       // long hair on its three links: hangs, trails at speed, swings out in a turn, lifts and drifts under water
      const lift = water ? 0.5 + Math.sin(t * 1.2) * 0.2 : clamp(speed * 0.09 + wb * 0.4, -0.05, 0.75) + flut * run * 0.08;
      spring(CL.p1x, lift * 0.6 + accel * 0.01, 50, 7, dt); spring(CL.p1z, clamp(ws * 0.4 - yawRate * 0.12, -0.6, 0.6) + (water ? Math.sin(t * 0.8) * 0.12 : 0), 38, 6, dt);
      spring(CL.p2x, CL.p1x.x * 0.5 + lift * 0.3 + (water ? Math.sin(t * 1.5 + 1) * 0.15 : 0), 36, 5, dt); spring(CL.p2z, CL.p1z.x * 0.7, 30, 5, dt);
      pony1.rotation.set(clamp(CL.p1x.x, -0.2, 1.1), 0, clamp(CL.p1z.x, -0.8, 0.8)); pony2.rotation.set(clamp(CL.p2x.x, -0.4, 0.9), 0, clamp(CL.p2z.x, -0.8, 0.8));
      spring(CL.p3, clamp(pony2.rotation.x * 0.6 + flut * run * 0.15 + (water ? 0.35 + Math.sin(t * 1.7 + 2) * 0.25 : 0), -0.6, 1.2), 32, 5, dt);
      pony3.rotation.set(CL.p3.x, 0, pony2.rotation.z * 0.6);
    }
  }
  const top0 = () => C.top;

  // ---- secondary motion (no allocations) ----
  const S = { wph: 0,
    t: 0, ph: 0, lastSpeed: 0, blinkAt: 2.6, blinkT: -1, seed: (opts.seed ?? 7) * 2654435761 >>> 0, back: 0, over: 0, hang: 0, hangHold: 0,
    hatX: { x: 0, v: 0 }, hatZ: { x: 0, v: 0 }, hrX: { x: 0, v: 0 }, hrZ: { x: 0, v: 0 }, ribX: { x: 0, v: 0 }, ribY: { x: 0, v: 0 },
    brF: { x: 0, v: 0 }, brB: { x: 0, v: 0 }, t1x: { x: 0, v: 0 }, t1z: { x: 0, v: 0 }, t2x: { x: 0, v: 0 }, t2z: { x: 0, v: 0 }, bagX: { x: 0, v: 0 }, bagZ: { x: 0, v: 0 },
    scX: { x: 0, v: 0 }, scZ: { x: 0, v: 0 }, cordX: { x: 0, v: 0 }, cordZ: { x: 0, v: 0 },
    talkT: 0, talkOpen: 0, talkGoal: 0, sylT: 0, sylDur: 1,
  };
  const rand = () => { S.seed = (Math.imul(S.seed, 1664525) + 1013904223) >>> 0; return S.seed / 4294967296; };
  S.wph = (S.seed % 628) / 100;      // everybody's ends flutter in their own time
  // squint 0..1 is for the game to set (glare, rain in the face); the rest of the expression follows the state by itself.
  // mood: a mouth and brow shape for the game to set ('' = none, else a name in MOODS); autoMood is the animator's own
  // (a gasp on surfacing, a grin with a catch, a grimace in a hard fight). talk 0..1: the mouth moves by syllables while a
  // line is on screen (townsfolk, crew, the player's own barks); tip 0..1 tips the hat back off the brow.
  const face = { blink: 1, brow: 0, gazeX: 0, gazeY: 0, squint: 0, mood: '', autoMood: '', talk: 0, talkAct: 0, breathe: 0, tip: 0, over: 0 };   // over 0..1: the hat tipped down over the face (dozing)
  const X = { sq: 0, press: 0, effort: 0, joy: 0, wet: 0, wetT: 0, wetSet: 0, sx: 1, sy: 1, dy: 0, br: 0, kn: 0, sl: 0, cn: 0.3 };   // gaze -1..1: the eyes glance left (+x) / up before the head follows
  // where a hat hangs on its cord at the surface: against the upper back, crown out (chest space)
  const HANG = { y: 0.13, z: -0.165, rx: -1.32 };
  const mA = new THREE.Matrix4(), mB2 = new THREE.Matrix4(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), pA = new THREE.Vector3(), pB = new THREE.Vector3(), sA = new THREE.Vector3(), eA = new THREE.Euler();
  function updateSecondary(dt, ctx) {
    dt = clamp(dt || 0, 0, 0.05);
    const speed = ctx?.speed ?? 0, yawRate = clamp(ctx?.yawRate ?? 0, -8, 8);
    const water = ctx?.water ?? mask.visible;
    const t = ctx?.t ?? (S.t += dt);
    const accel = dt > 0 ? clamp((speed - S.lastSpeed) / dt, -30, 30) : 0; S.lastSpeed = speed;
    const run = clamp(speed / 6, 0, 1);
    // the wind on him, in his own frame: wb from ahead (what trails lifts back), ws toward his left; airy: how hard the ends flutter
    let wb = 0, ws = 0;
    if (!water && !ctx?.indoors) {
      const m = ctx?.mode, deck = m === 'crew' || m === 'helm', wx = deck ? AIR.ax : AIR.x, wz = deck ? AIR.az : AIR.z, e = root.matrixWorld.elements, k = 1 / (14 * (Math.hypot(e[8], e[10]) || 1));
      wb = clamp(-(wx * e[8] + wz * e[10]) * k, -1, 1); ws = clamp((wx * e[0] + wz * e[2]) * k, -1, 1);
    }
    const airy = Math.max(run, Math.min(1, Math.hypot(wb, ws)) * (0.75 + 0.25 * Math.sin(t * 0.7 + S.wph)));
    S.ph += speed * dt * (TAU / (speed > 3.5 ? 2.3 : 1.55));
    const step = water ? 0 : Math.sin(S.ph * 2) * Math.min(1, speed * 0.5);     // twice per stride

    // blink (and a double blink now and then)
    let lid = 1;
    if (S.blinkT < 0 && t >= S.blinkAt) S.blinkT = 0;
    if (S.blinkT >= 0) {
      S.blinkT += dt;
      const u = S.blinkT / 0.13;
      lid = u >= 1 ? 1 : Math.max(0.08, Math.abs(1 - 2 * u));
      if (u >= 1) { S.blinkT = -1; S.blinkAt = t + (rand() < 0.2 ? 0.18 : 2.2 + rand() * 3.2); }
    } else if (S.blinkAt - t > 8) S.blinkAt = t + 1;      // the clock jumped (load, test hook)
    // expression: eyes narrow in glare, spray or a hard pull; the mouth presses shut under water (holding a breath) and
    // sets with effort (a knitted brow from the animator, a fast swim); a lifted brow brings a slight smile. On top of that
    // a mood (face.mood from the game, else face.autoMood from the animator) and the talk loop.
    const mode = ctx?.mode, under = mode === 'dive' || (water && mask.visible && mode !== 'swim');
    const eff = Math.max(clamp(-face.brow, 0, 1), mode === 'swim' ? clamp((speed - 1.6) / 1.4, 0, 0.8) : 0, mode !== 'helm' && !water ? clamp((speed - 4.2) / 3, 0, 0.5) : 0);
    const kx = damp(6, dt);
    // glare: facing a low sun by day (less under a brim, none under water)
    const hm = head.matrixWorld.elements, sd = SHARED.sunDir.value, fl = Math.hypot(hm[8], hm[9], hm[10]) || 1;
    const glare = under ? 0 : clamp(((hm[8] * sd.x + hm[9] * sd.y + hm[10] * sd.z) / fl - 0.45) / 0.4, 0, 1) * (1 - SHARED.night.value) * clamp(1.25 - sd.y, 0.35, 1) * (hatKind === 'hat' && hat.visible && S.hang < 0.5 ? 0.4 : 0.75);
    X.sq += (clamp(Math.max(face.squint, glare, eff * 0.45, mode === 'swim' ? 0.25 : 0), 0, 1) - X.sq) * kx;
    X.press += ((under ? 1 : 0) - X.press) * kx; X.effort += (eff - X.effort) * kx; X.joy += (clamp(face.brow, 0, 1) - X.joy) * kx;
    const M = MOODS[face.mood] ?? MOODS[face.autoMood] ?? MOODS[''], km = damp(9, dt);
    X.sx += (M[0] - X.sx) * km; X.sy += (M[1] - X.sy) * km; X.dy += (M[2] - X.dy) * km; X.br += (M[3] - X.br) * km; X.kn += (M[4] - X.kn) * km; X.sl += (M[5] - X.sl) * km; X.cn += (M[6] - X.cn) * km;
    // talking: syllables of 0.09 to 0.22 s, the mouth opening by a random amount on each, a short rest between words
    const talk = under ? 0 : clamp(Math.max(face.talk, face.talkAct), 0, 1);
    if (talk > 0.01) {
      if ((S.sylT -= dt) <= 0) { const rest = rand() < 0.16; S.sylT = S.sylDur = rest ? 0.16 + rand() * 0.2 : 0.1 + rand() * 0.12; S.talkGoal = rest ? 0 : 0.4 + rand() * 0.6; }
    } else S.talkGoal = 0;
    S.talkOpen += (S.talkGoal * talk * Math.sin(PI * clamp(1 - S.sylT / S.sylDur, 0, 1)) - S.talkOpen) * damp(30, dt);   // each syllable opens and closes
    const brth = clamp(face.breathe, 0, 1);       // a breath taken: the mouth opens (the crawl's turn to air, panting)
    const open = Math.max(0.07, lid * face.blink * (1 - 0.5 * X.sq));
    eyes.scale.y = open; lids.position.y = LID_Y - (1 - open) * LID_DROP;
    const browUp = face.brow + X.br;
    brows.position.y = BROW_Y + browUp * 0.009 - X.sq * 0.004 - X.kn * 0.0045; brows.rotation.x = -browUp * 0.1; brows.scale.x = 1 - 0.13 * X.kn;
    { const z = 0.24 * clamp(X.sl + 0.7 * X.effort - 0.25 * X.joy, -1, 1); browL.rotation.z = z; browR.rotation.z = -z; }
    iris.position.x = clamp(face.gazeX, -1, 1) * 0.0055; iris.position.y = clamp(face.gazeY, -1, 1) * 0.003;
    const ov = Math.max(S.talkOpen * 2.2, brth * 1.8) * (1 - X.press);
    mouth.scale.set((1 - 0.16 * X.press + 0.1 * X.effort + 0.14 * X.joy) * X.sx * (1 - 0.12 * Math.min(1, ov)), (1 + 0.35 * X.press + 0.9 * X.effort) * (X.sy * (1 - X.press * 0.6) + X.press * 0.6) + ov, 1);
    { const c = clamp(X.cn + 0.55 * X.joy - 0.4 * X.effort, -1, 1.3) * (1 - X.press * 0.8) * 0.0062 * HK / Math.max(0.4, mouth.scale.y); mouthL.position.y = mouthR.position.y = c; }
    mouth.position.y = MOUTH_Y + 0.0025 * X.joy - 0.0015 * X.effort + X.dy - 0.0012 * ov;
    // wet look: soaked in the water, then drying over about a minute and a half in the air (rig.autoWet = false to drive setWet by hand)
    if (rig.autoWet) {
      const soak = mode === 'swim' || mode === 'dive' || !!ctx?.water;
      if (wetState.w !== X.wetSet) X.wet = wetState.w;        // someone called setWet: carry on from there
      X.wet = soak ? Math.min(1, X.wet + dt * 1.5) : Math.max(0, X.wet - dt / 90);
      if ((X.wetT -= dt) <= 0 || soak) { X.wetT = 0.5; setWet(X.wet); X.wetSet = wetState.w; }
    }
    // hair: the fringe and tufts lag a little behind the head, lift at a run, drift under water
    spring(S.hrX, clamp(-accel * 0.006 - run * 0.1 - wb * 0.09 + Math.sin(t * 7.1 + S.wph) * 0.025 * airy + step * 0.03 + (water ? Math.sin(t * 1.3) * 0.07 - 0.06 : 0), -0.22, 0.2), 85, 9, dt);
    spring(S.hrZ, clamp(ws * 0.1 - yawRate * 0.03, -0.16, 0.16) + (water ? Math.sin(t * 0.9 + 1) * 0.05 : 0), 70, 8, dt);
    hairB.rotation.set(S.hrX.x, 0, S.hrZ.x);

    // hat: leans back when you speed up, into a turn, nods with each step; pushed back on the head while the mask is on or
    // face.tip asks; in the water at the surface it hangs on its cord down the back (a bandana stays on), and goes back on a
    // moment after you climb out
    const flut = Math.sin(t * 9.3) * 0.5 + Math.sin(t * 14.1 + 1) * 0.3;
    if (hasHat) {
      const wantBack = Math.max(mask.visible && hatKind === 'hat' ? 1 : 0, clamp(face.tip, 0, 1));
      S.back += (wantBack - S.back) * (1 - Math.exp(-7 * dt));
      if (Math.abs(wantBack - S.back) < 0.002) S.back = wantBack;
      const wantHang = hatKind !== 'bandana' && (mode === 'swim' || mode === 'dive' || (water && mode !== 'helm')) ? 1 : 0;
      if (wantHang) S.hangHold = 0.7; else S.hangHold = Math.max(0, S.hangHold - dt);        // out of the water: a moment, then back on
      S.hang += ((wantHang || S.hangHold > 0 ? 1 : 0) - S.hang) * (1 - Math.exp(-(wantHang ? 9 : 4) * dt));
      if (S.hang < 0.002) S.hang = 0; else if (S.hang > 0.998) S.hang = 1;
      spring(S.hatX, -accel * 0.012 - run * 0.07 + step * 0.03, 90, 9, dt);
      spring(S.hatZ, -yawRate * 0.035, 70, 8, dt);
      const b = S.back, e = b * b * (3 - 2 * b);
      hatPivot.position.set(0, -0.02 * e, -0.075 * e);
      hatPivot.rotation.set(clamp(S.hatX.x, -0.35, 0.35) - 0.5 * e + (water ? Math.sin(t * 1.7) * 0.04 * e : 0), 0, clamp(S.hatZ.x, -0.3, 0.3));
      S.over += (clamp(face.over, 0, 1) - S.over) * damp(3, dt); if (S.over > 0.002 && hatKind !== 'bandana') { const o = S.over * S.over * (3 - 2 * S.over); hatPivot.position.y -= 0.045 * o; hatPivot.position.z += 0.085 * o; hatPivot.rotation.x += 0.95 * o; }
      rig.hatHang = S.hang;   // (how far the hat is down his back: what is slung there goes outside it)
      if (S.hang > 0) {
        // on its cord: the pose against the back, in the hat bone's frame (the hat bone rides the head, so undo the neck)
        const h = S.hang * S.hang * (3 - 2 * S.hang);
        spring(S.cordX, (water ? Math.sin(t * 1.3) * 0.12 : 0) + clamp(-accel * 0.01, -0.3, 0.3), 30, 5, dt);
        spring(S.cordZ, clamp(yawRate * 0.06, -0.3, 0.3) + (water ? Math.sin(t * 0.8 + 2) * 0.1 : 0), 26, 5, dt);
        hat.updateWorldMatrix(true, false);      // (and every bone above it, the chest among them)
        eA.set(HANG.rx + S.cordX.x, 0, S.cordZ.x); qA.setFromEuler(eA);
        mA.compose(pA.set(0, HANG.y, HANG.z), qA, sA.set(1, 1, 1));
        mB2.copy(hat.matrixWorld).invert().multiply(chest.matrixWorld).multiply(mA);       // hat bone <- world <- chest <- hang
        mB2.decompose(pB, qB, sA);
        hatPivot.position.lerp(pB, h); hatPivot.quaternion.slerp(qB, h);
      }
      if (hatKind === 'hat') {      // the brim gives: the front lifts to a head wind and a run, the back to a following one, both dip with each step
        const w = S.hang > 0.5 ? 0 : 1, gust = flut * airy;
        spring(S.brF, clamp(-(Math.max(0, wb) * 0.34 + run * 0.12) * w + gust * 0.05 + step * 0.05 + (water ? Math.sin(t * 1.4) * 0.05 : 0), -0.42, 0.2), 110, 8, dt);
        spring(S.brB, clamp((Math.max(0, -wb) * 0.34 - Math.max(0, wb) * 0.1) * w - gust * 0.06 - step * 0.05 + (water ? Math.sin(t * 1.1 + 1) * 0.05 : 0), -0.2, 0.42), 100, 7, dt);
        brimF.rotation.x = S.brF.x; brimB.rotation.x = S.brB.x; brimF.rotation.z = brimB.rotation.z = clamp(ws * 0.12, -0.12, 0.12) * w;
      }
      spring(S.ribX, clamp(speed * 0.06 + wb * 0.3 + flut * airy * 0.12 + accel * 0.008, -0.3, 0.6), 60, 7, dt);
      spring(S.ribY, clamp(yawRate * 0.12 + ws * 0.45 + flut * 0.05 * airy + Math.sin(t * 1.1) * 0.04, -0.7, 0.7), 40, 6, dt);
      ribbon.rotation.set(-S.ribX.x, S.ribY.x, 0);
    }
    // ponytail: two links that trail behind and swing out in a turn
    if (hairStyle === 'pony') {
      const lift = water ? 0.3 + Math.sin(t * 1.3) * 0.18 : clamp(speed * 0.14 + wb * 0.6, -0.05, 1) + flut * airy * 0.1;
      spring(S.t1x, lift + accel * 0.012 - step * 0.07, 55, 6.5, dt);
      spring(S.t1z, clamp(ws * 0.55 - yawRate * 0.16, -0.8, 0.8) + (water ? Math.sin(t * 0.9) * 0.15 : Math.sin(t * 1.4) * 0.03), 40, 6, dt);
      spring(S.t2x, S.t1x.x * 0.6 + flut * airy * 0.2 + (water ? Math.sin(t * 1.6 + 1) * 0.2 : 0), 38, 5, dt);
      spring(S.t2z, S.t1z.x * 0.7, 30, 5, dt);
      pony1.rotation.set(clamp(S.t1x.x, -0.3, 1.3), 0, clamp(S.t1z.x, -1, 1));
      pony2.rotation.set(clamp(S.t2x.x, -0.6, 1.0), 0, clamp(S.t2z.x, -1, 1));
    }
    // neckerchief ends
    spring(S.scX, clamp(-speed * 0.05 - Math.max(0, -wb) * 0.35 - flut * airy * 0.15 - accel * 0.006 - (water ? 0.3 + Math.sin(t * 1.5) * 0.15 : 0), -0.9, 0.3), 70, 8, dt);
    spring(S.scZ, clamp(yawRate * 0.08 + ws * 0.45, -0.6, 0.6) + flut * airy * 0.08, 50, 7, dt);
    scarf.rotation.set(S.scX.x, 0, S.scZ.x);
    // creel: bounces with each step, swings out in a turn; in the water it lies back along the body and sways with the swell
    spring(S.bagX, (water ? 0.02 + Math.sin(t * 1.2) * 0.05 : step * 0.16 * (0.5 + run)) + accel * 0.006, water ? 30 : 80, water ? 5 : 8, dt);
    spring(S.bagZ, clamp(yawRate * 0.05, -0.3, 0.3) + (water ? Math.sin(t * 0.9 + 0.6) * 0.12 : Math.cos(S.ph) * 0.05 * Math.min(1, speed)), water ? 24 : 60, water ? 4 : 8, dt);
    creel.rotation.set(clamp(S.bagX.x, -0.2, 0.6), 0, clamp(S.bagZ.x, -0.4, 0.4));
    { const k = ctx?.lie ? Math.max(0.001, 1 - ctx.lie) : 1; if (creel.scale.x !== k) creel.scale.setScalar(k); }      // (put down to lie down)
    clothMotion(dt, speed, accel, yawRate, water, t, airy, flut, wb, ws);     // charbody's cloth and hair springs (A6, B5)
  }
  // restyle(opts): the same rig in another look (the same options as buildCharacter). Only the mesh is remade: the skeleton,
  // the pose, the animator and anything held in the hands stay as they are. About 70 ms (twice that with a suit).
  function restyle(o = {}) {
    const h0 = height;
    ({ C, F, hairStyle, hasHat, hatKind, build, height } = lookOf(o));
    if (height !== h0) root.scale.multiplyScalar(height / h0);     // keeps any scale the caller put on top
    const old = allGeos();
    suitCrowd = null;
    geometry = makeGeo(false); geometryFar = makeGeo(true); geometryCrowd = makeGeo(2); suitGeo = suitPair(o); together();
    mesh.geometry = pickGeo();
    old[0].dispose();   // (and the rest of the old look with it)
    const w = wetState.w; wetState.sets = null; wetState.w = -1; setWet(w);
    Object.assign(rig, lookFields());
    hat.visible = hasHat && (!rig.inDive || hatKind === 'bandana') && !rig.hatOff;   // the animator's rule (below), so a restyle while diving does not show a hat for one frame
    return rig;
  }
  // restyleSteps(opts): the same change made in slices for a caller that must not stop the game (clothes put on under way, wardrobe.js):
  // step(ms) until it is true, then finish(). The new look's own colours and choices stand in only while a slice is being made.
  function restyleSteps(o = {}) {
    const read = () => [C, F, hairStyle, hasHat, hatKind, build, suitCrowd, suitBare], put = (a) => { [C, F, hairStyle, hasHat, hatKind, build, suitCrowd, suitBare] = a; };
    const N2 = lookOf(o); let there = [N2.C, N2.F, N2.hairStyle, N2.hasHat, N2.hatKind, N2.build, null, false], end = 0, got = null, spent = false;
    const it = geosSteps(() => performance.now() > end, o);
    const step = (ms = RIG_SLICE_MS) => { if (got) return true; const here = read(); put(there); end = performance.now() + ms; let r; try { r = it.next(); } finally { there = read(); put(here); } if (r.done) got = r.value; return !!got; };
    return { step,
      finish() {
        if (spent) return rig; spent = true; while (!got) step(Infinity);
        const h0 = height, old = allGeos(); put(there); height = N2.height; if (height !== h0) root.scale.multiplyScalar(height / h0);
        geometry = got.near; geometryFar = got.far; geometryCrowd = got.crowd; suitGeo = got.suit; together(); mesh.geometry = pickGeo(); old[0].dispose();
        const w = wetState.w; wetState.sets = null; wetState.w = -1; setWet(w); Object.assign(rig, lookFields());
        hat.visible = hasHat && (!rig.inDive || hatKind === 'bandana') && !rig.hatOff; return rig;
      },
      drop() { if (spent) return; spent = true; if (got) for (const g of [got.near, got.far, got.crowd, ...(got.suit ?? [])]) if (g) g.dispose(); } };
  }
  const lookFields = () => ({ outfit: { top: C.top, sleeve: C.sleeve, tuck: C.tuck, legs: C.legs, feet: C.feet, scarf: C.scarf, face: F }, hairStyle, hasHat, hatKind, palette: C, build, height,
    stats: { triangles: geometry.attributes.position.count / 3, trianglesFar: geometryFar.attributes.position.count / 3, trianglesCrowd: geometryCrowd.attributes.position.count / 3, meshes: 1, bones: bones.length }, geometries: [geometry, geometryFar, ...(suitGeo ?? [])] });
  const rig = { root, mesh, pelvis, chest, neck, head, hat, mask, L, R, LL, RL, hand: handTool, handL, mats: { body: material() }, bones,
    updateSecondary, setGrip, setHandPose, setLOD, setWet, setSuit, restyle, restyleSteps, autoLOD: true, autoWet: true, get lod() { return far; }, get wet() { return wetState.w; }, get suit() { return suitOn && !!suitGeo; }, face, dims: DIM,
    parts: { eyes, iris, lids, mouth, brows, browL, browR, mouthL, mouthR, brimF, brimB, hatPivot, ribbon, pony1, pony2, scarf, creel, hair: hairB }, ...lookFields() };
  root.userData.rig = rig;
  return rig;
  }
}

// A seated pose for the helm: sitting, right hand back on the tiller, left hand on the knee.
// Lower the root by about 0.42 m so the seat of the shorts rests on the thwart.
// The helmsman's duck under a boom coming across (ocean.js boat.duck; seat() below as S.duck): his chest bends forward by chest
// and his neck by neck (rad) at a full duck, from the seated pose's chest0 (poseSeated). His head comes down about 0.2 m.
export const DUCK = { chest0: 0.14, chest: 0.62, neck: 0.3 };
export function poseSeated(rig) {
  rig.pelvis.position.set(0, 0.84, 0); rig.pelvis.rotation.set(-0.1, 0, 0);
  if (rig.chest) rig.chest.rotation.set(0.14, 0, 0);
  rig.neck.rotation.set(0.0, 0, 0); if (rig.head?.isBone) rig.head.rotation.set(-0.04, 0, 0);
  rig.LL.hip.rotation.set(-1.42, 0, 0.14); rig.RL.hip.rotation.set(-1.42, 0, -0.14);
  rig.LL.knee.rotation.x = 1.45; rig.RL.knee.rotation.x = 1.45;
  rig.LL.foot.rotation.x = 0; rig.RL.foot.rotation.x = 0;
  rig.L.sh.rotation.set(-0.3, 0, 0.1); rig.L.el.rotation.x = -0.95;
  rig.R.sh.rotation.set(0.7, 0, -0.32); rig.R.el.rotation.x = -0.4;
  if (rig.setGrip) { rig.setGrip('R', 1); rig.setGrip('L', 0); }
  rig.mask.visible = false; rig.LL.fin.visible = rig.RL.fin.visible = false; rig.hat.visible = true;
  return rig;
}

// Standing at a ship's wheel with both hands on its rim at L and R (world points): the animator's wheel clip, settled. ship.js
// poses the helmsman this way when a ship is fitted, so he stands at her wheel before anyone animates him (helmseats.js).
export function poseAtWheel(rig, L, R) {
  const an = createAnimator(rig), S = { mode: 'wheel', wheelL: L, wheelR: R, rudder: 0, heel: 0 };
  an.snap();
  for (let i = 0; i < 12; i++) { rig.root.updateMatrixWorld(true); an.update(1 / 30, i / 30, S); }
  rig.mask.visible = false; rig.LL.fin.visible = rig.RL.fin.visible = false;
  return rig;
}

// ---------------------------------------------------------------------------------------------
// Animation. createAnimator(rig) -> anim
//   anim.update(dt, t, S)  poses the rig from the state S and runs rig.updateSecondary. Call it once per frame, then
//                          root.updateMatrixWorld(true) before reading rig.hand. Every field of S is optional:
//     lie       null | height (m) of the surface lain on above the root: on the back, hips over the root, feet to its +z, head to its
//               -z; lieProp 0..1 the back propped up; lieHat 0 keeps the hat off the face (see lie())
//     chill     0..1 how cold (coldwater.js): hunched, arms hugged, shivering (see chilled())
//     mode      'walk' | 'crew' (same as walk) | 'swim' | 'dive' | 'helm' (seated at the tiller) | 'sails' (seated at the sheet)
//               | 'wheel' (standing at a ship's wheel: S.wheelL, S.wheelR, world Vector3s, where the hands hold its rim)
//     speed     horizontal speed m/s;  vy vertical speed;  yawRate rad/s;  wade 0..1;  slope;  grounded (default true)
//     tool      'spear' | 'rod' | null;  holding: the spear is in the hand (not flying)
//     charge    0..1 spear draw;  throwT 0..1 (1 at the release, falling to 0);  reload 0..1
//     rod       0 idle 1 charge 2 whip 3 flight 4 wait 5 bite 6 fight 7 landed 8 retract (fishing.js states)
//     rodPower  0..1 cast wind-up;  rodT line tension 0..1.2;  rodRun 0 rest 1 tell 2 run;  reel rad/s of the reel handle
//     toolDir   world direction (Vector3) of the held shaft: the wrist lines up with it and the off hand reaches for it
//     transit   null | { kind: 'hop' | 'dive' | 'climb' | 'tumble', u: 0..1, fromSeat, toSeat, edge: Vector3 (world, climb) }
//     knocked   0..1 just thrown into the water (1 at the splash, falling to 0): spluttering
//     rudder, trim  -1..1 at the helm or the sheet;  tiller: Vector3 (world) where the tiller hand goes, or null;
//     tillerSide +1 = the left hand takes it (default right);  strokePh: swim stroke phase to follow (else its own clock)
//     swimming (see swim() below): stroke 0 none | 1 breaststroke | 2 crawl or fin kick | 3 sprint (else read off the speed);
//     glide 0..1;  duck 0..1 through a duck-dive;  gasp 1..0 after surfacing;  plunge 0..1 after a jump in;  header: it was
//     head first;  airDive: in the air over deep water, going in head first
//   anim.state   name of the clip that is playing ('idle', 'walk', 'run', 'air', 'wade', 'tread', 'crawl', 'breast', 'glide', 'dive', 'hop',
//                'climb', 'tumble', 'helm', 'sails') plus the action after a '+' ('charge', 'throw', 'cast', 'reel', ...).
//   anim.snap()  the next update jumps straight to its pose (after a teleport or a mode set from outside).
//   anim.cur     the blended pose (channel -> value), for tests.
// Blending: each clip writes a target pose; the output chases it per channel (angles wrap), slower for a moment after
// the clip changes so walk, wade, swim, dive, seat and the scripted moves flow into each other. One-shot moves (hop,
// climb, cast, throw, landing) are keyframe tracks. Hands reach real targets (rod, tiller, dock edge) with two-bone IK.
// ---------------------------------------------------------------------------------------------
const KEYS = ['pelvisY', 'pelvisX', 'pelvisZ', 'pitch', 'twist', 'roll', 'spin', 'chX', 'chY', 'chZ', 'nkX', 'nkY', 'nkZ',
  'aLx', 'aLy', 'aLz', 'eL', 'aRx', 'aRy', 'aRz', 'eR', 'lLx', 'lLz', 'kL', 'fL', 'lRx', 'lRz', 'kR', 'fR', 'gL', 'gR'];
const LEGK = { pelvisY: true, pelvisX: true, pitch: true, twist: true, roll: true, lLx: true, lLz: true, kL: true, fL: true, lRx: true, lRz: true, kR: true, fR: true };   // what carries the feet
const WRAPS = { aLx: true, aRx: true, pitch: true };
const REST = { pelvisY: 0.86, pelvisX: 0, pelvisZ: 0, pitch: 0.02, twist: 0, roll: 0, spin: 0, chX: 0.03, chY: 0, chZ: 0, nkX: -0.03, nkY: 0, nkZ: 0,
  aLx: 0.02, aLy: 0, aLz: 0.15, eL: -0.2, aRx: 0.02, aRy: 0, aRz: -0.15, eR: -0.2, lLx: 0, lLz: 0.03, kL: 0.06, fL: -0.02, lRx: 0, lRz: -0.03, kR: 0.06, fR: -0.02, gL: 0, gR: 0 };
const mk = (o) => Object.assign({}, REST, o);
// feet stay under the hips while the knees bend by k
const crouch = (k, o = {}) => mk({ pelvisY: 0.06 + 0.8 * Math.cos(k / 2), lLx: -k / 2, lRx: -k / 2, kL: k, kR: k, fL: -k / 2, fR: -k / 2, ...o });
const SEAT = mk({ pelvisY: 0.84, pitch: -0.1, chX: 0.14, nkX: -0.04, lLx: -1.42, lRx: -1.42, lLz: 0.14, lRz: -0.14, kL: 1.45, kR: 1.45, fL: 0, fR: 0,
  aLx: -0.3, aLz: 0.1, eL: -0.95, aRx: 0.7, aRz: -0.32, eR: -0.4, gR: 1 });
// Standing at a ship's wheel (helmseats.js WHEEL): feet apart and knees a little bent, leaning into it; the hands are on the rim.
const WHEEL_STANCE = crouch(0.22, { pitch: 0.05, chX: 0.1, nkX: -0.08, lLz: 0.11, lRz: -0.11, aLx: -0.9, aRx: -0.9, eL: -0.6, eR: -0.6, gL: 1, gR: 1 });
const SEAT_DROP = 0.44;     // a walker's root is this far above a seated sailor's root (boat seat reference + 0.8 against + 0.36)
const K_HOP = {
  stand: mk({}), crouch: crouch(0.95, { pitch: 0.3, chX: 0.12, aLx: 0.75, aRx: 0.75, eL: -0.3, eR: -0.3, nkX: -0.25 }),
  tuck: mk({ pelvisY: 0.86, pitch: 0.12, lLx: -1.0, kL: 1.35, lRx: -0.25, kR: 1.0, fL: 0.2, fR: 0.5, aLx: -1.7, aRx: -1.5, aLz: 0.3, aRz: -0.3, eL: -0.5, eR: -0.5 }),
  reach: mk({ pitch: 0.02, lLx: -0.45, kL: 0.3, lRx: -0.05, kR: 0.25, fL: -0.2, fR: 0.2, aLx: -0.7, aRx: -0.7, aLz: 0.85, aRz: -0.85, eL: -0.3, eR: -0.3 }),
  absorb: crouch(0.85, { pitch: 0.26, chX: 0.1, aLx: -0.55, aRx: -0.55, aLz: 0.35, aRz: -0.35, eL: -0.6, eR: -0.6, nkX: -0.2 }),
  leap: mk({ pitch: 0.55, chX: 0.1, lLx: 0.35, kL: 0.5, lRx: 0.1, kR: 0.2, fL: 0.6, fR: 0.6, aLx: -2.2, aRx: -2.2, aLz: 0.2, aRz: -0.2, eL: -0.2, eR: -0.2, nkX: -0.3 }),
  dive: mk({ pitch: 2.0, chX: -0.05, lLx: 0.1, lRx: 0.1, kL: 0.08, kR: 0.08, fL: 0.9, fR: 0.9, aLx: -3.0, aRx: -3.0, aRy: 2.07, aLz: 0.08, aRz: -0.08, eL: -0.1, eR: -0.1, nkX: 0.2 }),
  seat: Object.assign({}, SEAT, { pelvisY: SEAT.pelvisY - SEAT_DROP }),
};
const K_CLIMB = {
  reach: mk({ pelvisY: -0.5, pitch: 0.12, aLx: -2.75, aRx: -2.75, aLz: 0.12, aRz: -0.12, eL: -0.35, eR: -0.35, lLx: -0.3, lRx: 0.1, kL: 0.7, kR: 0.5, fL: 0.6, fR: 0.6, nkX: -0.45, gL: 1, gR: 1 }),
  hang: mk({ pelvisY: -0.42, pitch: 0.08, aLx: -3.0, aRx: -3.0, aLz: 0.1, aRz: -0.1, eL: -0.1, eR: -0.1, lLx: -0.15, lRx: -0.05, kL: 0.5, kR: 0.4, fL: 0.7, fR: 0.7, nkX: -0.5, gL: 1, gR: 1 }),
  pull: mk({ pelvisY: -0.05, pitch: 0.32, chX: 0.15, aLx: -1.9, aRx: -1.9, aLz: 0.35, aRz: -0.35, eL: -1.9, eR: -1.9, lLx: -0.9, lRx: -0.2, kL: 1.3, kR: 0.7, fL: 0.4, fR: 0.7, nkX: -0.35, gL: 1, gR: 1 }),
  mantle: mk({ pelvisY: 0.36, pitch: 0.78, chX: 0.2, aLx: -0.5, aRx: -0.5, aLz: 0.45, aRz: -0.45, eL: -0.5, eR: -0.5, lLx: -1.75, lRx: 0.25, lLz: 0.35, kL: 1.95, kR: 0.5, fL: 0, fR: 0.7, nkX: -0.5, gL: 0.4, gR: 0.4 }),
  squat: crouch(1.5, { pitch: 0.42, chX: 0.15, aLx: -0.7, aRx: -0.7, aLz: 0.3, aRz: -0.3, eL: -0.7, eR: -0.7, nkX: -0.3 }),
  stand: mk({}), seat: K_HOP.seat,
};
// Up a boarding ladder (ladders.js, player.js 'ladder'): u 0..0.2 in the water reaching for it, 0.2..0.8 on it, then over
// her rail and onto the deck. On it a foot and a hand at a time: the knees lift in turn, one rung each (ph: the feet's height
// up it in rungs, from player.js; a friend's copy, which knows only u, steps three times on the way up). The root is the
// feet on the rung (in the water: the swimmer's root).
const LADDER_U = [0.2, 0.8], LADDER_STEPS = 3;
const BLEND_RAMP = 0.12;   // s: the pose chase's rate eases up after a clip change's blend (animator, kk)
const LF = { x: 0, y: 0 };
function ladderFoot(ph, odd) {   // where a foot is: z to the rungs, height over the root. The left on the even rungs, the right on the odd ones, each two rungs at a step; both are standing as the body passes a rung
  const k0 = 2 * Math.round((ph - 0.5 - odd) / 2) + 0.5 + odd, w = ph - k0, s = sstep((w + 0.38) / 0.76), up = 4 * s * (1 - s);
  LF.y = (k0 - 0.5 + 2 * s - ph) * 0.3 + 0.08 + 0.05 * up; LF.x = 0.03 - 0.13 * up; return LF;   // (0.3 m: ladders.js BOARD.RUNG)
}
function ladderPose(P, u, ph) {
  if (ph == null) ph = (u - LADDER_U[0]) / (LADDER_U[1] - LADDER_U[0]) * LADDER_STEPS * 2;
  const s = Math.cos(ph * Math.PI + 0.6), hy = 0.79, hz = -0.17, pt = 0.12;   // (the hips swing over the foot that stands; hanging back from the hands, the arms have room)
  Object.assign(P, REST, { pelvisY: hy, pelvisZ: hz, pelvisX: 0.03 * s, roll: 0.05 * s, pitch: pt, chX: 0.06, chY: -0.12 * s, nkX: -0.34, nkY: 0.08 * s,
    aLx: -2.3, aRx: -2.3, aLz: 0.24, aRz: -0.24, eL: -0.6, eR: -0.6, gL: 1, gR: 1 });
  for (let i = 0; i < 2; i++) {
    const q = ladderFoot(ph, i), X = q.x - hz, Y = q.y - hy, L = DIM.thigh + DIM.shin, d = clamp(Math.hypot(X, Y), 0.25, L - 0.004), k = 2 * Math.acos(d / L), lx = -Math.atan2(X, -Y) - k / 2 - pt, f = 0.12 - lx - k - pt;
    if (i) { P.lRx = lx; P.kR = k; P.fR = f; P.lRz = -0.03 - 0.14 * k; } else { P.lLx = lx; P.kL = k; P.fL = f; P.lLz = 0.03 + 0.14 * k; }
  }
  return P;
}
const K_LADDER = mk({});   // (scratch for ladderPose)
const TREAD_Y = -0.41;      // treading water: the hips this far below the swimmer's root (which rides 0.1 m under the surface), so the chin clears the water (2 cm higher for the bigger head)
const JUMP_UP = 3.6;   // m/s up at the start of a jump (player.js JUMP_V)
const DUCK_AUTO = 0.55;     // s: the length of a duck-dive (player.js DUCK_TIME), for other players
/** Fin rhythm under water at a cruise: kick, kick, glide. 0 while kicking, up to 1 in the middle of the glide (one glide every two kick cycles). */
export function finRest(ph) { const u = ph / (4 * Math.PI), x = (u - Math.floor(u) - 0.84) / 0.18; return x > -1 && x < 1 ? (1 - x * x) * (1 - x * x) : 0; }
const T_HOP = [0, 0.14, 0.46, 0.76, 0.9, 1], T_DIVE = [0, 0.16, 0.42, 1], T_CLIMB = [0, 0.16, 0.36, 0.58, 0.8, 1];
const SATK = ['pelvisX', 'pelvisY', 'pelvisZ', 'roll', 'lLx', 'lRx', 'lLz', 'lRz', 'kL', 'kR', 'fL', 'fR'];   // what a man who sits keeps still when he fishes
const ROD_PITCH = [0.95, 0.95, 0.5, 0.62, 0.62, 0.6, 0.6, 1.3, 0.9];
// Mouth and brow shapes (rig.face.mood / autoMood): [mouth width, mouth height, mouth up (m), brows up, brows knit, the brows' slant (+ the
// inner ends down: angry, - up: worried), the corners of the mouth (+ up)]
export const MOODS = {
  '': [1, 1, 0, 0, 0, 0, 0.3], smile: [1.12, 1, 0.0008, 0.25, 0, -0.1, 0.85], grin: [1.28, 1.9, 0.0008, 0.45, 0, 0, 1.15], laugh: [1.22, 2.6, 0, 0.6, 0, -0.1, 1.2],
  gasp: [0.78, 3.0, -0.002, 0.75, 0, -0.5, -0.2], O: [0.7, 2.6, -0.0015, 0.3, 0, -0.2, 0], shout: [1.15, 2.8, -0.002, -0.3, 0.8, 1, -0.3],
  frown: [0.9, 0.8, -0.0016, -0.35, 0.7, 0.8, -0.9], grimace: [1.35, 0.7, 0, -0.5, 0.9, 0.9, -0.7], worry: [0.92, 1, -0.0008, 0.4, 0.6, -1, -0.65],
};
// The weather the characters feel (rain wets them and hunches them, a storm has them hold their hats). index.html hands the
// weather over once; a caller can also give S.rain / S.storm / S.wind per character (and S.sheltered under a roof).
const ENV = { weather: null };
// How a person's stride and the share of it each foot is on the ground go with the speed (m/s; metres, 0..1)
export const gaitStride = (v) => { v = clamp(v, 0.3, 7); return 0.62 + 0.56 * v - 0.03 * v * v; };
export const gaitDuty = (v) => 0.27 + 0.64 * Math.exp(-clamp(v, 0.3, 7) / 2.1);
// One foot through a stride: u 0 = it touches down, u < duty = on the ground (travelling back L in all), then through the air.
// Out: x forward of the hip and y over the ground (the ankle's), th the sole's pitch (+ = toe down), down. Shared, not kept.
const LP = { x: 0, y: 0, th: 0, down: false }, BALL = 0.115;    // BALL: the ball of the foot ahead of the ankle (m), what the heel comes up over
function legPath(u, duty, L, run, jog, wade) {
  const front = L * lerp(0.46, 0.41, jog), strike = -0.26 * (1 - jog * 0.75), off = lerp(0.8, 1.05, run);
  let x, y = 0, th;
  if (u < duty) {
    const s = u / duty, h = clamp(1 - s / 0.2, 0, 1), r = clamp((s - 0.62) / 0.38, 0, 1);
    x = front - L * s; th = strike * h * h + off * r * Math.sqrt(r);
  } else {      // through the air: off with the ground's speed and down with it, so neither end scuffs
    const q = (u - duty) / (1 - duty), q2 = q * q, q3 = q2 * q, T = -L * (1 - duty) / duty * 0.6;
    x = (2 * q3 - 3 * q2 + 1) * (front - L) + (q3 - 2 * q2 + q) * T + (3 * q2 - 2 * q3) * front + (q3 - q2) * T;
    const e = Math.sin(PI * Math.pow(q, 0.8)), up = 0.075 + 0.05 * jog + 0.3 * run + 0.2 * wade;
    y = up * e * (1 - 0.25 * q);
    th = lerp(off, strike, sstep(q / lerp(0.3, 0.85, run))) + 0.7 * run * Math.sin(PI * Math.min(1, q / 0.55));
  }
  // the ankle over the ball as the heel comes up (or behind the heel as the toe comes down)
  const sn = Math.sin(th), cs = Math.cos(th);
  LP.x = x + (th > 0 ? BALL * (1 - cs) : 0) + DIM.ankle * sn; LP.y = y + DIM.ankle * cs + (th > 0 ? BALL * sn : 0.05 * -sn); LP.th = th; LP.down = u < duty;
  return LP;
}
// the idle bank and the one-shot reactions: seconds each
const FID_DUR = { stretch: 2.8, sky: 2.6, shade: 2.8, look: 2.0, hat: 1.7, knife: 2.0, neck: 2.2, rub: 2.6, wipe: 1.5, cheer: 1.7, shake: 1.3, dust: 1.6 };
const FID_LIST = [];
export function setCharacterWeather(w) { ENV.weather = w ?? null; }

export const GRASP = { x: 0.025, y: -0.062 };   // a bar held in the fist: its middle line this far in from the wrist's own (x, plus the bar's half thickness) and past it (y)
const BRIM = { hat: [0.29, 0.03, 0.2], cap: [0.165, 0.03, 0.09], souwester: [0.19, 0.0, 0.1] };   // (a knitted cap and a kerchief sit tight: nobody holds those)
export function createAnimator(rig) {
  const P = mk({}), cur = mk({}), CR = mk({}), BR = mk({}), XF = mk({}), D = rig.dims;
  const st = { ph: 0, mb: 0, air: 0, wade: 0, accF: 0, lastHs: 0, landT: 9, landAmp: 0, wasGround: true, lastVy: 0, shift: 0, shiftT: 0,
    lookY: 0, lookX: 0, lookTY: 0, lookTX: 0, lookAt: 1.5, world: 0, shiftGoal: 0.7, seed: 0x9e3779b9, clip: '', blendT: 0, snap: true, whipT: 9, strikeT: 9, rodWas: 0, drag: 0, lastRod: 0, haul: 0, breath: 0,
    wL: 0, wR: 0, eLik: 0, eRik: 0, aimR: 0, aimL: 0, rodPitch: 0.95, knock: 0, wet: 0,
    stroke: 0, cw: 0, spr: 0, kick: 0, airD: 0, xf: 0, xfDur: 0,     // swimming (agent F)
    wvP: 0, wvR: 0, duckK: 0, duckU: 0, duckAuto: 0, wasSwim: false, asc: 0, shal: 0,   // the swimming overhaul (Phase 5)
    turnPh: 0, gv: 0, airSide: 0, stopT: 9, stopAmp: 0, peakHs: 0, runT: 0, tired: 0, rain: 0, storm: 0, wind: 0, night: 0, deck: 0, deckRoll: 0, deckTilt: 0,   // Phase 9 (charanim)
    fid: '', fidU: 0, fidDur: 1, fidW: 0, fidReact: false, fidSide: 1, fidL: new THREE.Vector3(), fidLW: 0, fidNext: 6, stillT: 0, mood: '', brim: 0,
    sitting: false, sitW: 0, sitSlump: 0, actRaw: null, actName: '', actKind: '', actT: 0, actOff: 0, gestT: 0, gestL: 0, gestR: 0, gL2: 0, gR2: 0, wasClimb: false, breathe: 0, chill: 0, hug: 0, hugR: 0, lieT: 0, lieW: 0, wfx: 0, wfz: 0 };
  const AH = { wL: 0, wR: 0 }, fp = createFootPlant(rig), hold = createHold(rig), HA = { mb: 0, cw: 0, asc: 0, duck: 0, bed: 0, ph: 0, free: true };   // (hold: how a spear or a gun is carried, spearhold.js)
  const tL = new THREE.Vector3(0.16, 0, 0.28), tR = new THREE.Vector3(-0.16, 0, 0.28), gL = new THREE.Vector3(), gR = new THREE.Vector3();
  const qFK = new THREE.Quaternion(), qIK = new THREE.Quaternion(), qP = new THREE.Quaternion(), mB = new THREE.Matrix4(), qH = new THREE.Quaternion(), qI = new THREE.Quaternion(), XAX = new THREE.Vector3(1, 0, 0), YAX = new THREE.Vector3(0, 1, 0), vW = new THREE.Vector3(), vP = new THREE.Vector3();
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), vx = new THREE.Vector3(), dirL = new THREE.Vector3();
  const ZAX = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(0, 0, 0, 'ZXY'), secCtx = { t: 0, speed: 0, mode: 'walk', water: false, indoors: false, yawRate: 0 };
  const rnd = () => { st.seed = (Math.imul(st.seed, 1664525) + 1013904223) >>> 0; return st.seed / 4294967296; };
  st.seed = (st.seed ^ Math.imul((rig.bones?.length ?? 0) + Math.round((rig.root.id ?? 0) * 7919), 2654435761)) >>> 0;   // each person a little different
  st.sitSlump = rnd(); st.actOff = rnd() * 40; st.fidNext = 5 + rnd() * 6;
  const anim = { state: 'idle', cur, target: P, st, rig, update, snap() { st.snap = true; }, react, feet: fp, hold };

  const setP = (K) => { for (let i = 0; i < KEYS.length; i++) P[KEYS[i]] = K[KEYS[i]]; };
  const mixP = (A, B, s) => { for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; P[k] = A[k] + (B[k] - A[k]) * s; } };
  // blend P toward pose K by w
  const towardP = (K, w) => { if (w <= 0) return; for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; P[k] += (K[k] - P[k]) * w; } };
  let towardK = (k, v, a) => { P[k] += (v - P[k]) * a; };
  function track(keys, times, u) {
    let i = 0; while (i < times.length - 2 && u > times[i + 1]) i++;
    mixP(keys[i], keys[i + 1], sstep((u - times[i]) / (times[i + 1] - times[i])));
  }
  const hopKeys = [K_HOP.stand, K_HOP.crouch, K_HOP.tuck, K_HOP.reach, K_HOP.absorb, K_HOP.stand];
  const diveKeys = [K_HOP.stand, K_HOP.crouch, K_HOP.leap, K_HOP.dive];
  const climbKeys = [K_CLIMB.reach, K_CLIMB.hang, K_CLIMB.pull, K_CLIMB.mantle, K_CLIMB.squat, K_CLIMB.stand];

  // ---- clips: each writes the target pose P and returns its name ----
  function ground(dt, t, S, hs) {
    const A = clamp(hs / 6, 0, 1), run = sstep((hs - 3.7) / 1.6), wd = st.wade;
    // off from rest: the foot without the weight goes first, already coming through, so the body never waits for a leg
    if (hs > 0.2 && st.mb < 0.06) { st.gv = 2.4; st.ph = PI / 2 + PI * gaitDuty(2.4) + (st.shift > 0 ? 0 : PI); st.mb = 0.15; }
    st.mb += ((hs > 0.2 ? 1 : 0) - st.mb) * damp(hs > 0.2 ? 24 : 10, dt);
    // The feet's path (legPath): a foot on the ground goes back exactly as fast as the body goes forward, then comes through
    // the air to the next step. The stride and the share of it a foot is down follow the speed as a person's do: a stroll is
    // short steps with a foot always down, the game's 3.3 m/s a brisk, springy stride, 6 m/s a run with both feet off between.
    const hl = hs / (rig.root.scale.y || 1);
    st.gv += (hl - st.gv) * damp(hl > st.gv ? 14 : 5, dt);      // (the shape of the stride follows the speed a little behind, so a foot in the air is not thrown about by a sudden stop)
    const duty = gaitDuty(st.gv), stride = gaitStride(st.gv) * (1 - 0.28 * wd);
    st.ph += hl * dt * TAU / stride;
    const mb = st.mb, idle = 1 - mb, sw = Math.sin(st.ph), cw = Math.cos(st.ph), br = Math.sin(st.breath), br2 = Math.sin(st.breath - 0.9);
    const tired = st.tired, jog = sstep((st.gv - 1.5) / 1.8);
    setP(REST);
    const amp = (0.36 + 0.42 * A) * mb;
    // hips: up over the standing leg in a walk (and a touch lower overall), a bounce in a run; weight over the standing foot
    P.pelvisY = 0.86 - mb * lerp(0.05 * sw * sw + 0.02, 0.066 + (0.012 + 0.028 * run) * Math.cos(2 * st.ph - PI * (2 * duty - 1)), jog) - 0.006 * idle * (0.5 + 0.5 * br) * (1 + 2 * tired);
    P.pelvisX = -cw * 0.024 * mb * (1 - 0.6 * run);
    P.roll = -cw * 0.04 * mb * (1 - 0.4 * run);
    P.chZ = cw * 0.035 * mb;
    P.twist = -sw * (0.1 + 0.06 * A) * mb; P.chY = sw * (0.26 + 0.2 * A) * mb;           // shoulders counter the hips
    const armA = amp * lerp(0.95, 1.2, run) * (1 - 0.35 * wd);
    P.aLx = sw * armA - 0.3 * wd * mb; P.aRx = -sw * armA - 0.3 * wd * mb;
    P.eL = -(0.2 + mb * (0.3 * Math.max(0, -sw) + run * 1.25) + 0.65 * wd); P.eR = -(0.2 + mb * (0.3 * Math.max(0, sw) + run * 1.25) + 0.65 * wd);
    P.aLz = 0.15 + 0.5 * wd + 0.012 * br * idle + 0.05 * run * mb; P.aRz = -P.aLz;      // arms out for balance in the water
    P.gL = P.gR = mb * (0.1 + 0.5 * run) * (1 - wd);      // the hands close loosely as he runs
    // a run leans well into it; starting off leans forward, pulling up leans back
    P.pitch = 0.02 + (0.05 + 0.17 * A + 0.12 * run) * mb + clamp(st.accF * 0.01, -0.14, 0.1) + (S.slope ?? 0) * 0.12 * mb + 0.08 * wd * mb;
    P.chX = 0.03 + 0.07 * A * mb + (0.02 + 0.05 * tired) * br * (idle + 0.6 * run);
    const yr = S.yawRate ?? 0, lean = clamp(-yr * 0.042 * (0.25 + A), -0.26, 0.26);            // bank into turns, the head stays level and looks in
    P.roll += lean; P.chZ += lean * 0.5; P.nkZ = -lean * 0.9; P.nkY = clamp(yr * 0.06, -0.4, 0.4) * mb;
    P.twist += clamp(yr * 0.05, -0.3, 0.3) * mb * (1 - 0.5 * run);                        // the hips lead into a turn
    P.nkX = -P.pitch * 0.6 - 0.03;
    // the legs, from the feet's paths: hip and knee by two-bone reach under the pelvis as it leans now
    { const mf = S.moveF ?? 1, ms = S.moveS ?? 0;
      for (let i = 0; i < 2; i++) {
        const u = st.ph / TAU - 0.25 + (i ? 0.5 : 0), q = legPath(u - Math.floor(u), duty, stride * duty, run, jog, wd);
        const X = q.x * mf, Y = q.y - P.pelvisY, d = clamp(Math.hypot(X, Y), 0.2, D.thigh + D.shin - 0.004), k = 2 * Math.acos(d / (D.thigh + D.shin));
        const lx = -Math.atan2(X, -Y) - k / 2 - P.pitch, th = q.th * (mf < 0 ? 0.35 : 1), f = th - lx - k - P.pitch, sd = Math.atan2(q.x * ms, -Y) - (i ? -1 : 1) * 0.035 * (1 + run);
        if (i) { P.lRx = lx * mb; P.kR = lerp(0.07, k, mb); P.fR = lerp(-0.03, f, mb); P.lRz += (sd - P.lRz - P.roll) * mb; }
        else { P.lLx = lx * mb; P.kL = lerp(0.07, k, mb); P.fL = lerp(-0.03, f, mb); P.lLz += (sd - P.lLz - P.roll) * mb; }
        // for the foot planting: is this foot down, and how high its ankle is over the surface as the heel comes up
        fp.stance[i] = q.down || !(hs > 0.2 || mb > 0.5) ? 1 : 0; fp.heel[i] = q.down ? (q.y - D.ankle) * mb : 0; fp.keep[i] = mb;
      } }
    fp.gait = hs > 0.2 || mb > 0.5; fp.speed = hs;
    // turning on the spot: small steps round instead of spinning on the soles
    const spot = S.ground || S.groundN ? 0 : idle * sstep((Math.abs(yr) - 1.2) / 1.5);   // (with a surface to stand on the feet are planted and step round by themselves: footplant.js)
    st.turnPh += Math.abs(yr) * dt * 2.2 * (spot > 0.01 ? 1 : 0);
    if (spot > 0.01) {
      const a = Math.max(0, Math.sin(st.turnPh)), b = Math.max(0, -Math.sin(st.turnPh));
      P.kL += 0.45 * a * spot; P.lLx -= 0.22 * a * spot; P.fL -= 0.2 * a * spot; P.kR += 0.45 * b * spot; P.lRx -= 0.22 * b * spot; P.fR -= 0.2 * b * spot;
      fp.stance[0] -= sstep(a * 3) * spot; fp.stance[1] -= sstep(b * 3) * spot;
      P.nkY += clamp(yr * 0.08, -0.4, 0.4) * spot;                                       // the head looks round first
    }
    // standing still: weight on one leg, breathing, looking around
    const s = st.shift * (1 - st.deck);
    P.pelvisX += 0.03 * s * idle; P.roll += 0.04 * s * idle; P.chZ += -0.055 * s * idle; P.nkZ += 0.02 * s * idle;
    P.kR += 0.24 * Math.max(0, s) * idle; P.lRx -= 0.1 * Math.max(0, s) * idle; P.fR += 0.12 * Math.max(0, s) * idle;
    P.kL += 0.24 * Math.max(0, -s) * idle; P.lLx -= 0.1 * Math.max(0, -s) * idle; P.fL += 0.12 * Math.max(0, -s) * idle;
    P.nkY += st.lookY * idle; P.nkX += st.lookX * idle; P.chY += st.lookY * 0.22 * idle;
    P.aLx += 0.02 * br2 * idle; P.aRx += 0.02 * br2 * idle;
    context(dt, t, S, idle, mb);
    // stopping from a run: the body carries on a little, the knees take it, the arms swing through, then it settles
    if (st.stopT < 0.75) {
      const u = st.stopT / 0.75, e = Math.sin(u * PI) * (1 - u * 0.5) * st.stopAmp * idle;
      P.pitch += 0.2 * e; P.chX += 0.08 * e; P.kL += 0.32 * e; P.kR += 0.22 * e; P.lLx -= 0.3 * e; P.lRx -= 0.05 * e; P.fL -= 0.0 * e; P.fR -= 0.17 * e;
      P.pelvisY -= 0.05 * e; P.aLx -= 0.55 * e; P.aRx -= 0.45 * e; P.eL -= 0.3 * e; P.eR -= 0.3 * e; P.nkX -= 0.1 * e;
    }
    // in the air. A standing hop: the arms swing up with it, the knees come up under, then the legs reach for the ground with the
    // arms coming down out to the sides. On the move it is a leap in three parts, each clearly its own: off (the leading knee driven
    // up, the other leg long behind it off its push, the arms thrown against the legs), over (gathered: the trailing heel folds up
    // under him, the arms open) and down (the leading leg swings out to the ground, toes up, the other comes through, arms wide).
    if (st.air > 0.01) {
      const vy = S.vy ?? 0, a = st.air, up = clamp(vy / 3, -1, 1) * 0.5 + 0.5, go = sstep((hs - 0.8) / 2.2), mid = 1 - Math.abs(2 * up - 1), L = (k, v) => towardK(k, v, a);
      if (!st.airSide) st.airSide = Math.cos(st.ph) > 0 ? 1 : -1;      // the leg that was coming through leads
      const ld = st.airSide > 0, hi = sstep((up - 0.62) / 0.38), ax = lerp(-0.25, -2.3, hi), az = lerp(1.2, 0.45, hi), kn = 0.25 + 1.1 * mid + 0.2 * up;
      const rise = clamp(vy / JUMP_UP, 0, 1), drop = sstep(clamp(-vy / JUMP_UP, 0, 1)), three = (o, m, d) => m + (o - m) * rise * (2 - rise) + (d - m) * drop;   // (off, over, down)
      const lead = three(-1.2, -1.02, -0.62), leadK = three(1.65, 1.2, 0.18), leadF = three(0.35, 0.2, -0.22), trail = three(0.62, 0.3, -0.16), trailK = three(0.2, 1.5, 0.95), trailF = three(0.85, 0.7, 0.3);
      const armF = three(-1.75, -1.0, -0.55), armB = three(1.05, 0.55, 0.25), out = three(0.2, 0.62, 1.0), elF = three(-1.15, -0.75, -0.4), elB = three(-0.95, -0.6, -0.4);
      L('lLx', lerp(-0.12 - 0.68 * mid - 0.1 * up, ld ? lead : trail, go)); L('lRx', lerp(0.02 - 0.6 * mid, ld ? trail : lead, go));
      L('kL', lerp(kn, ld ? leadK : trailK, go)); L('kR', lerp(kn * 0.92, ld ? trailK : leadK, go));
      L('fL', lerp(0.3, ld ? leadF : trailF, go)); L('fR', lerp(0.4, ld ? trailF : leadF, go));
      L('aLx', lerp(ax, ld ? armB : armF, go)); L('aRx', lerp(ax * 0.94, ld ? armF : armB, go)); L('aLz', lerp(az, out, go)); L('aRz', -lerp(az, out, go));
      L('eL', lerp(-0.5, ld ? elB : elF, go)); L('eR', lerp(-0.5, ld ? elF : elB, go));
      L('pitch', lerp(lerp(0.06, 0.02, up), three(0.02, 0.2, 0.1), go)); L('chX', lerp(P.chX, three(-0.1, 0.16, 0.06), go)); L('pelvisY', 0.86); L('nkX', lerp(0.15, -0.15, up)); L('chY', go * (ld ? 1 : -1) * three(0.42, 0.22, 0.05)); L('twist', go * (ld ? -1 : 1) * three(0.16, 0.08, 0));
      if (go > 0.5) st.ph = ld ? PI / 2 : -PI / 2;   // it lands on the leading foot, and the run goes on from there
    } else st.airSide = 0;
    // a header off an edge into deep water (S.airDive, agent F): reach out on the way up, then hands first, legs together
    st.airD += ((S.airDive ? 1 : 0) - st.airD) * damp(S.airDive ? 12 : 20, dt);
    if (st.airD > 0.01) { towardP((S.vy ?? 0) > 0.8 ? K_HOP.leap : K_HOP.dive, st.airD); if ((S.vy ?? 0) <= 0.8) P.pitch += clamp(-(S.vy ?? 0) * 0.09, 0, 0.5) * st.airD; }
    // landing: the knees take it
    if (st.landT < 0.6) {
      const u = st.landT, e = (u < 0.05 ? u / 0.05 : Math.exp(-(u - 0.05) * 6)) * st.landAmp, k = 1.15 * e;
      P.kL += k; P.kR += k; P.lLx -= k / 2; P.lRx -= k / 2; P.fL -= k / 2; P.fR -= k / 2; P.pelvisY -= 0.8 * (1 - Math.cos(k / 2)) + 0.02 * e;
      P.pitch += 0.2 * e; P.chX += 0.12 * e; P.aLx -= 0.35 * e; P.aRx -= 0.35 * e; P.aLz += 0.25 * e; P.aRz -= 0.25 * e; P.nkX -= 0.15 * e;
    }
    return st.air > 0.5 ? 'air' : mb < 0.5 ? 'idle' : wd > 0.45 ? 'wade' : run > 0.5 ? 'run' : 'walk';
  }

  // ---- context: the weather, the deck, being out of breath; and the idle bank (B1) ----
  // Layers on the standing and walking pose: a hunch in the rain, soft knees and a wide stance on a moving deck, hands on
  // the knees after a long run. Standing still for a while plays a short idle from a bank chosen by the context (a stretch,
  // a look at the sky, the hand to the hat, a check of the knife, rubbing the arms on a cold night, wiping the rain off the
  // face, a look over the shoulder); anim.react(kind) plays a one-shot ('cheer', 'shake', 'dust', 'stretch', ...).
  function context(dt, t, S, idle, mb) {
    const rain = st.rain, tired = st.tired, dk = st.deck;
    if (rain > 0.01) {         // hunched against the rain: shoulders up, head down, arms in
      const r = rain * (0.5 + 0.5 * idle);
      P.chX += 0.1 * r; P.nkX += 0.14 * r; P.aLz -= 0.07 * r * idle; P.aRz += 0.07 * r * idle; P.eL -= 0.4 * r * idle; P.eR -= 0.4 * r * idle; P.pitch += 0.03 * r;
    }
    if (dk > 0.01) {           // a deck that heels and pitches: knees soft, feet wide, arms ready
      const k = dk * (0.6 + 0.4 * idle);
      P.kL += 0.16 * k; P.kR += 0.16 * k; P.lLx -= 0.08 * k; P.lRx -= 0.08 * k; P.fL -= 0.08 * k; P.fR -= 0.08 * k; P.pelvisY -= 0.025 * k;
      P.lLz += 0.07 * k * idle; P.lRz -= 0.07 * k * idle; P.aLz += 0.12 * k; P.aRz -= 0.12 * k;
      P.chZ += clamp(-st.deckRoll * 0.35, -0.12, 0.12) * idle;    // the chest leans uphill a little against the roll
    }
    if (tired > 0.3 && idle > 0.01) {    // out of breath after a long run: bent over, hands on the knees
      const k = sstep((tired - 0.3) / 0.4) * idle * (1 - st.fidW);
      P.pitch += 0.42 * k; P.chX += 0.12 * k + 0.05 * Math.sin(st.breath) * k; P.nkX -= 0.32 * k;
      P.kL += 0.3 * k; P.kR += 0.3 * k; P.lLx -= 0.32 * k; P.lRx -= 0.32 * k; P.pelvisY -= 0.04 * k;
      P.aLx += (-0.62 - P.aLx) * k; P.aRx += (-0.62 - P.aRx) * k; P.eL += (-0.25 - P.eL) * k; P.eR += (-0.25 - P.eR) * k; P.aLz += (0.22 - P.aLz) * k; P.aRz += (-0.22 - P.aRz) * k;
    }
    if (st.fidW > 0.004) fidgetPose(t, st.fidW * Math.max(idle, st.fidReact ? 0.6 : 0));
  }
  // the bank: [name, seconds]; which ones are offered depends on the context (see pickFidget)
  function pickFidget(S) {
    const day = st.night < 0.5, list = FID_LIST; list.length = 0;
    if (st.rain > 0.3) list.push('wipe', 'wipe', rig.hasHat && BRIM[rig.hatKind] ? 'hat' : 'look', 'sky');
    else if (st.night > 0.6) list.push('rub', 'sky', 'look', 'neck', 'stretch');
    else { list.push('stretch', 'sky', 'look', 'neck'); if (!rig.palette?.noKit) list.push('knife'); const brim = rig.hasHat && BRIM[rig.hatKind]; if (day && !brim) list.push('shade'); if (brim) list.push('hat'); }
    return list[Math.floor(rnd() * list.length) % list.length];
  }
  function fidgetPose(t, w) {
    const u = st.fidU / st.fidDur, e = w * sstep(u / 0.22) * (1 - sstep((u - 0.75) / 0.25)), k = st.fid;
    const tw = (key, v) => { P[key] += (v - P[key]) * e; };
    st.fidLW = 0;
    if (k === 'stretch') {
      tw('aLx', -2.85); tw('aRx', -2.85); tw('aLz', 0.4); tw('aRz', -0.4); tw('eL', -0.35); tw('eR', -0.35);
      P.chX -= 0.14 * e; P.nkX -= 0.3 * e; P.pitch -= 0.05 * e; P.pelvisY += 0.01 * e;
      if (u > 0.25 && u < 0.7) st.mood = 'O';
    } else if (k === 'sky') { P.nkX -= 0.62 * e; P.chX -= 0.08 * e; P.nkY += 0.25 * Math.sin(u * 3) * e; }
    else if (k === 'shade' || k === 'look') {      // a hand to the brow, looking out to sea; or a look back over the shoulder
      const side = st.fidSide;
      if (k === 'shade') { st.fidLW = e; st.fidL.set(0.08, 0.63, 0.19); st.shade = e; P.nkY += 0.45 * side * e; P.nkX -= 0.1 * e; P.chY += 0.15 * side * e; }
      else { P.nkY += 1.0 * side * e; P.chY += 0.4 * side * e; P.twist += 0.1 * side * e; }
    } else if (k === 'hat') {                       // the hand to the brim, setting the hat straight
      st.fidLW = e; st.fidL.set(0.11, 0.62 + 0.015 * Math.sin(u * 14), 0.15); P.nkX += 0.08 * e; rig.face.tip = Math.max(rig.face.tip, 0.35 * Math.sin(u * PI) * e);
    } else if (k === 'knife') { st.fidLW = e; st.fidL.set(0.12, -0.2, 0.13); P.nkX += 0.5 * e; P.nkY += 0.25 * e; P.chX += 0.08 * e; }
    else if (k === 'neck') { st.fidLW = e; st.fidL.set(0.02, 0.38, -0.04); P.nkZ += 0.3 * Math.sin(u * TAU * 1.5) * e; P.nkX -= 0.12 * e; }
    else if (k === 'rub') {                         // cold: arms across, rubbing the upper arms
      st.hug = Math.max(st.hug, e); st.hugR = Math.sin(t * 9) * 0.05;
      P.chX += 0.1 * e; P.nkX += 0.12 * e;
    } else if (k === 'wipe') {                      // the forearm across the face
      const sweep = Math.sin(u * PI * 2) * 0.5;
      tw('aLx', -1.75); tw('eL', -2.25); tw('aLz', 0.25 + sweep); tw('aLy', -0.4); P.nkX += 0.12 * e; st.mood = 'grimace';
    } else if (k === 'cheer') {                     // a fist in the air, a laugh
      tw('aLx', -2.75); tw('aLz', 0.35); tw('eL', -0.45 - 0.35 * Math.max(0, Math.sin(t * 14))); tw('gL', 1); P.chX -= 0.1 * e; P.nkX -= 0.2 * e; st.mood = 'laugh';
    } else if (k === 'shake') {                     // the water shaken off: head and hands
      P.nkY += Math.sin(t * 24) * 0.35 * e; P.nkX += 0.12 * e; P.aLz += (0.35 + Math.sin(t * 19) * 0.25) * e; P.aRz -= (0.35 + Math.sin(t * 19 + 1) * 0.25) * e;
      P.eL -= 0.4 * e; P.eR -= 0.4 * e; P.chX += 0.06 * e; st.mood = 'grimace';
    } else if (k === 'dust') {                      // after a hard landing: brushing the shorts down, a shake of the head
      st.fidLW = e; st.fidL.set(0.14, -0.36 + 0.06 * Math.sin(t * 16), 0.1); P.pitch += 0.2 * e; P.chX += 0.1 * e; P.nkX += 0.2 * e; P.nkY += Math.sin(t * 9) * 0.15 * e;
    }
  }

  // ---- sitting (S.seat: the seat's height above the feet, m). The hips sit over the root; the feet are on the ground
  // about 0.4 m ahead (the bench or the step is under the root). Thighs level for a seat of about 0.38 m, sloping down on a
  // higher one, the knees up on a lower one. Hands on the thighs; an S.act on top takes the arms.
  function sit(dt, t, S) {
    const hgt = clamp(S.seat ?? 0.45, 0.2, 0.8), hp = hgt + 0.09, br = Math.sin(st.breath);
    setP(REST);
    const a = Math.acos(clamp((hp - 0.46) / 0.4, -1, 1)), k = a;       // the thigh's angle from straight down; the shin straight down from the knee
    const slump = st.sitSlump;
    P.pelvisY = hp; P.pitch = -0.08 + 0.1 * slump; P.chX = 0.06 + 0.14 * slump + 0.02 * br; P.nkX = -0.05 - 0.1 * slump + st.lookX; P.nkY = st.lookY * 1.1; P.chY = st.lookY * 0.2;
    P.lLx = -a + 0.04; P.lRx = -a - 0.03; P.kL = k; P.kR = k + 0.08; P.lLz = 0.12; P.lRz = -0.1; P.fL = -(P.lLx + P.kL) + 0.04; P.fR = -(P.lRx + P.kR) + 0.04;
    P.aLx = -0.55 - 0.15 * slump; P.aRx = -0.55 - 0.15 * slump; P.eL = -0.75; P.eR = -0.75; P.aLz = 0.16; P.aRz = -0.16;      // hands on the thighs
    if (hgt < 0.3) { P.pitch += 0.1; P.aLx = P.aRx = -0.74; P.eL = P.eR = -0.62; P.aLz = -0.26; P.aRz = 0.26; }   // a low bench: the knees are up, the hands lie over them
    return 'sit';
  }

  // ---- swimming (agent F, Phase 4) ----
  // S.stroke (player.js): 0 none, 1 breaststroke, 2 crawl or fin kick, 3 sprint; without it (other players) the stroke
  // follows the speed. S.glide 0..1: moving without stroking (streamlined). S.duck 0..1: how far through a duck-dive.
  // S.gasp 1..0: just surfaced. S.plunge 0..1: under for a moment after a jump in, S.header: it was head first.
  // Every pull and kick here lines up with the thrust pulses in player.js (strokePulse): crawl pushes as each arm passes
  // ---- lying down (S.lie: the height of what is lain on above the root, m: a net, a bunk). On the back, the hips over the root, the
  // head behind it (the root's -z) and the feet ahead: what sitting down there and leaning back comes to. S.lieProp 0..1: how far
  // the back is propped up (a net's edge, pillows). One knee up, a hand under the head and one on the belly; the legs change over
  // now and then, the chest rises and falls, and after a while the eyes close under the hat.
  function lie(dt, t, S) {
    st.lieT += dt;
    const h = S.lie, pr = clamp(S.lieProp ?? 0, 0, 1), br = Math.sin(st.breath * 0.7), u = (st.lieT / 17) % 2, k = sstep((u < 1 ? u : 2 - u) * 12 - 5.5), a = 1.16 - 0.3 * pr;   // (k: which knee is up)
    setP(REST);
    P.pelvisY = h + 0.13; P.pitch = -PI / 2 + 0.42 * pr; P.chX = 0.05 + 0.16 * pr + 0.018 * br; P.nkX = 0.3 + 0.12 * pr + st.lookX * 0.3; P.nkY = st.lookY * 0.35 - 0.08;
    const up = -0.42 * pr;      // (the legs stay level however far the back is propped)
    P.lLx = lerp(-0.03, -a, k) + up; P.kL = lerp(0.1, 1.92, k); P.fL = lerp(0.35, 0.02, k); P.lRx = lerp(-a, -0.03, k) + up; P.kR = lerp(1.92, 0.1, k); P.fR = lerp(0.02, 0.35, k); P.lLz = 0.09; P.lRz = -0.09;
    P.aLx = -2.2; P.aLz = 0.9; P.eL = -2; P.aRx = -0.2; P.aRz = -0.3; P.eR = -1.3; P.gR = 0.15; P.gL = 0.2;   // (the arms reach: actions)
    rig.face.over = S.lieHat ?? 1;
    return 'lie';
  }

  // ---- cold (S.chill 0..1, player.js from coldwater.js): over whatever the body is doing. Shoulders up and the head drawn in, the arms
  // hugged across when they are free, the elbows held in when they are not, and a shiver that comes in bouts.
  function chilled(dt, t, S, base, mb) {
    st.chill += (clamp(S.chill ?? 0, 0, 1) - st.chill) * damp(1.5, dt);
    const c = sstep((st.chill - 0.22) / 0.55); if (c < 0.004) return;
    const water = S.mode === 'swim' || S.mode === 'dive', still = 1 - clamp(mb, 0, 1), bout = 0.35 + 0.65 * sstep(0.5 + 0.9 * Math.sin(t * 1.9) * Math.sin(t * 0.73 + 1)), q = c * bout * (S.mode === 'dive' ? 0.4 : 1), a = Math.sin(t * 61), b = Math.sin(t * 53 + 1);
    const hug = S.act || S.seat > 0 ? 0 : c * still * (water ? 0.8 : 1), r = Math.sin(t * 8) * 0.035 * bout;
    P.chX += 0.13 * c * (water ? 0.4 : 1); P.nkX += (water ? -0.05 : 0.12) * c;
    const L = (key, v, w) => { P[key] += ((WRAPS[key] ? wrapPi(v - P[key]) : v - P[key])) * w; };
    if (S.mode !== 'dive') {
      if (still > 0.02) {
        st.hug = Math.max(st.hug, hug); st.hugR = r;      // (the hands go to the other arm by their reach: actions)
        if (!water) { P.kL += 0.2 * hug; P.kR += 0.2 * hug; P.lLx -= 0.1 * hug; P.lRx -= 0.1 * hug; P.fL -= 0.1 * hug; P.fR -= 0.1 * hug; P.lLz -= 0.03 * hug; P.lRz += 0.03 * hug; P.pelvisY -= 0.012 * hug; }
      }
      if (!water) { const w = c * (1 - still) * 0.6; L('aLz', 0.06, w); L('aRz', -0.06, w); L('eL', -1.25, w); L('eR', -1.25, w); }
    }
    P.chY += 0.018 * a * q; P.chZ += 0.012 * b * q; P.nkY += 0.022 * b * q; P.nkX += 0.012 * a * q; P.eL += 0.06 * a * q; P.eR -= 0.06 * b * q; P.aLz += 0.02 * b * q; P.aRz += 0.02 * a * q;
    if (!st.mood && c > 0.3) st.mood = 'grimace'; if (c > 0.3) { st.fidLW = 0; }
  }

  // straight down, breaststroke on the arm sweep and then the frog kick, fins as each leg comes through.
  const seg = (u, a, b) => sstep((u - a) / (b - a));
  // breaststroke at u = 0..1 of the cycle, written to B: pull (arms sweep out and back), kick (heels up, then the frog
  // kick), glide (stretched out, arms ahead). u = 0.8 is the glide: also the pose for gliding after any stroke.
  function breastPose(B, u) {
    for (let i = 0; i < KEYS.length; i++) B[KEYS[i]] = REST[KEYS[i]];
    const pull = seg(u, 0.04, 0.26) * (1 - seg(u, 0.3, 0.46)), tuck = seg(u, 0.2, 0.3) * (1 - seg(u, 0.3, 0.44)), draw = seg(u, 0.14, 0.34) * (1 - seg(u, 0.36, 0.5));
    B.pitch = PI / 2 - 0.27 - 0.16 * pull; B.pelvisY = -0.12 + 0.04 * pull; B.chX = -0.14 - 0.2 * pull; B.nkX = -0.62 - 0.3 * pull;   // head up: the chin rides at the waterline and lifts clear on the pull
    B.aLx = -2.95 + 1.35 * pull; B.aRx = B.aLx; B.aLz = 0.08 + 0.95 * pull - 0.5 * tuck; B.aRz = -B.aLz; B.eL = -0.08 - 1.5 * tuck; B.eR = B.eL;
    B.lLx = 0.06 - 0.7 * draw; B.lRx = B.lLx; B.lLz = 0.05 + 0.5 * draw; B.lRz = -B.lLz; B.kL = 0.1 + 1.5 * draw; B.kR = B.kL; B.fL = 0.9 - 1.0 * draw; B.fR = B.fL;
  }
  function swim(dt, t, S, hs) {
    const vy = S.vy ?? 0, plunge = S.plunge ?? 0, dive = S.mode === 'dive' || (plunge > 0.3 && !!S.header), glide = S.glide ?? 0;
    let stroke = S.stroke;
    if (stroke == null) {     // another player: read the stroke off the speed (with a little hysteresis)
      const sp = dive ? Math.hypot(hs, vy) : hs;
      stroke = sp > (st.stroke >= 2 ? 1.25 : 1.5) ? (sp > 2.75 ? 3 : 2) : sp > 0.3 ? (dive ? 2 : 1) : 0;
    }
    st.stroke = stroke;
    const kicking = stroke ? 1 : dive ? clamp(Math.abs(vy) * 0.6, 0, 1) : 0;
    st.mb += (Math.max(stroke ? 1 : 0, glide > 0.3 ? 1 : 0, kicking) - st.mb) * damp(4, dt);
    st.cw += ((stroke >= 2 ? 1 : 0) - st.cw) * damp(5, dt); st.spr += ((stroke === 3 ? 1 : 0) - st.spr) * damp(4, dt); st.kick += (kicking - st.kick) * damp(6, dt);
    // the stroke clock: player.js owns it for the local player (its thrust follows it); else it follows the speed the same way
    if (S.strokePh != null) st.ph = S.strokePh;
    else st.ph += dt * TAU * (dive ? (stroke ? 0.5 + 0.2 * Math.max(hs, stroke === 3 ? 3 : 1.8) : 0.2) : stroke === 1 ? 0.72 : stroke ? 0.45 + 0.25 * Math.max(hs, stroke === 3 ? 2.6 : 1.6) : 0.42);
    const mb = st.mb, ph = st.ph, bank = (dive ? clamp(-(S.yawRate ?? 0) * 0.24, -0.62, 0.62) : clamp(-(S.yawRate ?? 0) * 0.16, -0.45, 0.45)) * mb;
    // the wave face under the swimmer (slopes along and across the body, from player.js or remote-players.js), eased
    st.wvP += (clamp(Math.atan(S.slopeF ?? 0), -0.6, 0.6) - st.wvP) * damp(5, dt); st.wvR += (clamp(Math.atan(S.slopeS ?? 0), -0.6, 0.6) - st.wvR) * damp(5, dt);
    // a duck-dive seen from outside (another player sends no duck): going under from the surface is one
    if (S.duck == null && dive && st.wasSwim && S.mode === 'dive' && vy < -0.2) st.duckAuto = DUCK_AUTO;
    st.wasSwim = S.mode === 'swim';
    let duckIn = S.duck ?? 0;
    if (st.duckAuto > 0) { st.duckAuto = Math.max(0, st.duckAuto - dt); if (S.mode === 'dive') duckIn = 1 - st.duckAuto / DUCK_AUTO; else st.duckAuto = 0; }
    setP(REST);
    if (!dive) {
      st.duckK = 0; st.asc = 0;
      // treading water when still: upright, sculling arms, an eggbeater kick, bobbing, looking around
      const s2 = Math.sin(ph * 2), c2 = Math.cos(ph * 2), br = Math.sin(st.breath);
      P.pitch = 0.2; P.pelvisY = TREAD_Y + 0.02 * s2; P.chX = 0.05 + 0.02 * br; P.nkX = -0.2 + st.lookX; P.nkY = st.lookY * 0.8;
      P.aLx = -0.55 + 0.3 * Math.sin(ph); P.aRx = -0.55 - 0.3 * Math.sin(ph); P.aLz = 1.0 + 0.28 * s2; P.aRz = -(1.0 - 0.28 * s2);
      P.eL = -0.75 - 0.2 * c2; P.eR = -0.75 + 0.2 * c2; P.aLy = 0.5; P.aRy = -0.5;
      P.lLx = -0.6 + 0.28 * s2; P.lRx = -0.6 - 0.28 * s2; P.lLz = 0.38; P.lRz = -0.38; P.kL = 1.05 + 0.4 * c2; P.kR = 1.05 - 0.4 * c2; P.fL = 0.5; P.fR = 0.5;
      if (st.knock > 0.01) {     // just thrown in: spluttering, arms slapping the water
        const k = st.knock, f = Math.sin(t * 15);
        P.aLx += (-2.3 + 0.5 * f - P.aLx) * k; P.aRx += (-2.3 - 0.5 * f - P.aRx) * k; P.eL += (-0.5 - P.eL) * k; P.eR += (-0.5 - P.eR) * k;
        P.nkZ = Math.sin(t * 19) * 0.22 * k; P.nkX -= 0.25 * k; P.pelvisY -= 0.1 * k; P.pitch += 0.1 * k * f;
      }
      if (plunge > 0.01) {       // feet first after a jump in: straight as a pencil, arms floating up
        const k = sstep(plunge);
        P.pitch += (0.06 - P.pitch) * k; P.aLx += (-2.5 - P.aLx) * k; P.aRx += (-2.5 - P.aRx) * k; P.aLz += (0.4 - P.aLz) * k; P.aRz += (-0.4 - P.aRz) * k; P.eL += (-0.4 - P.eL) * k; P.eR += (-0.4 - P.eR) * k;
        P.lLx += (-0.1 - P.lLx) * k; P.lRx += (0.05 - P.lRx) * k; P.kL += (0.3 - P.kL) * k; P.kR += (0.2 - P.kR) * k; P.lLz += (0.08 - P.lLz) * k; P.lRz += (-0.08 - P.lRz) * k;
      }
      if (mb > 0.01) {
        const cr = CR, cw = sstep(st.cw), spr = st.spr;
        // breaststroke, or stretched out in a glide (no stroke)
        breastPose(BR, stroke === 1 ? ph / TAU - Math.floor(ph / TAU) : 0.8);
        BR.spin = bank; BR.chZ = bank * 0.3;
        if (cw > 0.01) {
          // front crawl: the hand enters ahead, pulls down and back through the water, and recovers over it with a high elbow
          for (let i = 0; i < KEYS.length; i++) cr[KEYS[i]] = REST[KEYS[i]];
          const a = wrapPi(ph), b = wrapPi(ph + PI);                 // -PI..0 = the pull (under water), 0..PI = the recovery (over it)
          cr.pitch = PI / 2 - 0.14 + 0.04 * spr; cr.pelvisY = -0.05 + 0.03 * spr; cr.chX = -0.1; cr.spin = Math.sin(ph) * 0.46 + bank;   // the shoulders roll about the spine: the recovering arm's side comes up
          cr.aLx = a; cr.aRx = b; cr.aLz = 0.16 + 0.2 * Math.max(0, Math.sin(a)); cr.aRz = -(0.16 + 0.2 * Math.max(0, Math.sin(b)));
          cr.eL = -(0.25 + 1.15 * Math.max(0, Math.sin(a)) + 0.45 * Math.max(0, -Math.sin(a))); cr.eR = -(0.25 + 1.15 * Math.max(0, Math.sin(b)) + 0.45 * Math.max(0, -Math.sin(b)));
          const ka = 0.3 + 0.14 * spr;                                 // a six-beat flutter kick, harder in a sprint
          cr.lLx = Math.sin(ph * 3) * ka; cr.lRx = -cr.lLx; cr.kL = 0.14 + 0.22 * Math.max(0, Math.sin(ph * 3 + 1)); cr.kR = 0.14 + 0.22 * Math.max(0, -Math.sin(ph * 3 + 1));
          cr.fL = 0.9; cr.fR = 0.9; cr.lLz = 0.04; cr.lRz = -0.04;
          const breathe = Math.max(0, Math.cos((ph - PI / 2) * 0.5)) ** 4;   // every other stroke, as the left shoulder comes up, the face turns out of the water
          cr.nkX = -0.5 + 0.25 * breathe; cr.nkY = 1.2 * breathe; cr.chY = Math.sin(ph) * 0.12; cr.chZ = bank * 0.3; cr.spin += 0.2 * breathe;   // (the body rolls further to let the mouth clear)
          st.breathe = breathe * cw * sstep(mb);
          for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; if (!WRAPS[k] || k === 'pitch') BR[k] += (cr[k] - BR[k]) * cw; }
          if (cw > 0.5) { BR.aLx = cr.aLx; BR.aRx = cr.aRx; }           // full circles do not mix: switch, the output blend eases it
        }
        const w = sstep(mb);
        for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; if (!WRAPS[k] || k === 'pitch') P[k] += (BR[k] - P[k]) * w; }
        if (w > 0.5) { P.aLx = BR.aLx; P.aRx = BR.aRx; }
      }
      // riding the swell: lying flat the body takes the angle of the wave face (head up the face, a shoulder up across it);
      // treading upright it only leans a little
      { const lie = sstep(mb), pl = 1 - sstep(plunge);
        P.pitch -= st.wvP * lerp(0.3, 0.75, lie) * pl; P.spin += st.wvR * 0.7 * lie * pl; P.roll += st.wvR * 0.25 * (1 - lie) * pl; }
      const gasp = S.gasp ?? 0;
      if (gasp > 0.01) { const k = sstep(gasp); P.nkX -= 0.4 * k; P.chX -= 0.12 * k; P.pelvisY += 0.02 * k; P.nkY *= 1 - k; }   // up for air: chin up, chest out of the water
      return mb < 0.5 ? 'tread' : st.cw > 0.5 ? 'crawl' : stroke === 1 ? 'breast' : 'glide';
    }
    // dive: streamlined, long fin kicks from the hip, the body pitched along the path; hovering = arms out, slow sculling;
    // gliding = the same shape held still
    // (a cruise is kick, kick, glide: finBeat is the share of the kick left at this point of the cycle)
    const climb = Math.atan2(vy, Math.max(0.6, hs)), kk = st.kick * (1 - glide) * (stroke === 2 ? 1 - 0.85 * finRest(ph) : 1), kick = lerp(0.1, 0.5, kk), sK = Math.sin(ph), spr = st.spr;
    P.pitch = PI / 2 - clamp(climb, -1.2, 1.2) * lerp(0.4, 1, mb);
    P.pelvisY = -0.1; P.chX = -0.06 - sK * 0.08 * kk; P.twist = sK * 0.07 * kk;
    // the spine flexes with the kick: the hips rise and fall a little behind the legs, the chest and head stay on the line
    const flex = Math.sin(ph + 0.7) * kk;
    P.pitch += 0.07 * flex; P.chX -= 0.05 * flex;
    P.lLx = sK * kick; P.lRx = -P.lLx; P.lLz = 0.05; P.lRz = -0.05;
    P.kL = 0.1 + 0.36 * kick * (1 + Math.sin(ph + 0.4)); P.kR = 0.1 + 0.36 * kick * (1 - Math.sin(ph + 0.4));
    P.fL = 0.9 + 0.3 * Math.sin(ph + 2.2) * kk; P.fR = 0.9 - 0.3 * Math.sin(ph + 2.2) * kk;
    P.aLx = lerp(-0.7 + Math.sin(ph) * 0.3, 0.06, mb); P.aRx = lerp(-0.7 - Math.sin(ph) * 0.3, 0.06, mb);
    P.aLz = lerp(0.95 + 0.15 * Math.sin(ph * 2), 0.14 - 0.06 * spr, mb); P.aRz = -lerp(0.95 - 0.15 * Math.sin(ph * 2), 0.14 - 0.06 * spr, mb);
    P.eL = lerp(-0.6, -0.12, mb); P.eR = P.eL; P.aLy = 0.4 * (1 - mb); P.aRy = -0.4 * (1 - mb);
    P.nkX = -0.7 + st.lookX * (1 - mb) + 0.04 * flex; P.nkY = st.lookY * (1 - mb);
    P.spin = Math.sin(t * 0.9) * 0.06 + bank; P.chZ = bank * 0.25;   // a turn is a bank: the inside shoulder drops
    // going up (Space, or out of breath): upright, one arm reaching for the surface, looking up
    st.asc += (sstep((climb - 0.75) / 0.35) * mb - st.asc) * damp(4, dt);
    if (st.asc > 0.004) { const a = st.asc; P.aLx += wrapPi(-2.95 - P.aLx) * a; P.aLz += (0.1 - P.aLz) * a; P.eL += (-0.08 - P.eL) * a; P.nkX += (-0.95 - P.nkX) * a * 0.6; }
    // lying on the bottom (S.bed 0..1, S.bedSlope: the seabed's rise along the body, radians): the body follows the slope, the legs
    // settle with the knees bent and the fins pointing a little up and out, not down into the sand
    const bed = (S.bed ?? 0) * (1 - mb) * (1 - st.asc);
    if (bed > 0.004) {
      const b = sstep(bed);
      P.pitch -= (S.bedSlope ?? 0) * b;
      P.lLx += (0.06 - P.lLx) * b; P.lRx += (0.06 - P.lRx) * b; P.lLz += (0.1 - P.lLz) * b; P.lRz += (-0.12 - P.lRz) * b;
      // shins a little up, the fin a little further: the blade ends about 15 to 20 degrees above the leg (the legs hang from the hip
      // in the body's frame, fins point along the leg when the foot is at pi/2, and the knee lifts the shin by its angle)
      P.kL += (0.22 + 0.04 * Math.sin(t * 0.6) - P.kL) * b; P.kR += (0.34 + 0.04 * Math.sin(t * 0.6 + 1.3) - P.kR) * b;
      P.fL += (PI / 2 + 0.22 - P.kL - P.fL) * b; P.fR += (PI / 2 + 0.26 - P.kR - P.fR) * b;
      // arms ahead and a little apart, as in a glide, so the hands do not hang down into the sand
      P.aLx += wrapPi(-3.0 - P.aLx) * b; P.aRx += wrapPi(-3.0 - P.aRx) * b; P.aLz += (0.2 - P.aLz) * b; P.aRz += (-0.2 - P.aRz) * b; P.eL += (-0.1 - P.eL) * b; P.eR += (-0.1 - P.eR) * b;
    }
    // the duck-dive pike eases out into the swimming pose (st.duckK), it does not let go in one frame
    if (duckIn > 0.001) { st.duckU = duckIn; st.duckK = sstep(duckIn * 2.6); } else st.duckK += (0 - st.duckK) * damp(4.5, dt);
    const duck = st.duckK > 0.001 ? st.duckU : 0;
    if (duck > 0.001 || plunge > 0.3) {
      // duck-dive: fold at the hips, head down, the legs lift straight out of the water and slide under. A header from the
      // dock or the boat goes in the same way: arms ahead, legs together.
      const k = plunge > 0.3 ? sstep(plunge) : st.duckK;
      if (duck > 0.001) P.pitch += (PI / 2 + 1.2 - P.pitch) * k;
      P.chX += (0.25 * (1 - duck) - P.chX) * k; P.nkX += (-0.15 - P.nkX) * k;
      P.aLx += wrapPi(-2.85 - P.aLx) * k; P.aRx += wrapPi(-2.85 - P.aRx) * k; P.aLz += (0.1 - P.aLz) * k; P.aRz += (-0.1 - P.aRz) * k; P.eL += (-0.1 - P.eL) * k; P.eR += (-0.1 - P.eR) * k;
      P.aRy += (2.07 - P.aRy) * k;   // the spear arm turned the way the reach holds it overhead, so easing the reach in is no detour for the hand
      P.lLx *= 1 - k; P.lRx *= 1 - k; P.kL += (0.06 - P.kL) * k; P.kR += (0.06 - P.kR) * k; P.twist *= 1 - k;
    }
    return 'dive';
  }

  function seat(dt, t, S) {
    const sails = S.mode === 'sails', rud = clamp(S.rudder ?? 0, -1, 1), trim = clamp(S.trim ?? 0, -1, 1), br = Math.sin(st.breath);
    setP(SEAT);
    st.haul += Math.abs(trim) * dt * 7;
    const pull = Math.abs(trim), h = Math.sin(st.haul);
    P.chX = 0.14 + 0.02 * br - 0.1 * pull; P.pitch = -0.1 - 0.06 * pull;
    P.nkY = st.lookY * 1.3 + rud * 0.15; P.nkX = -0.04 + st.lookX - 0.1; P.chY = rud * 0.12 + st.lookY * 0.2;
    P.chZ = clamp((S.heel ?? 0) * 0.5, -0.2, 0.2);
    P.aRz = -0.32 + rud * 0.2; P.aRx = 0.7 - Math.abs(rud) * 0.1;
    if (sails) {     // both hands forward on the sheet, hauling hand over hand
      P.aLx = -0.95 + 0.35 * pull + 0.2 * h * pull; P.aRx = -0.95 + 0.35 * pull - 0.2 * h * pull; P.aLz = 0.1; P.aRz = -0.1;
      P.eL = -0.75 - 0.5 * pull - 0.3 * h * pull; P.eR = -0.75 - 0.5 * pull + 0.3 * h * pull; P.gL = 1; P.gR = 1;
    } else if (pull > 0) {   // Ease the free hand between its resting pose and hauling the sheet.
      const reach = seg(pull, 0, 0.85);
      P.aLx += (-0.62 + 0.3 * h - P.aLx) * reach;
      P.aLz += (0.05 - P.aLz) * reach;
      P.eL += (-0.95 - 0.4 * h - P.eL) * reach;   // (hauling in to his belt, clear of his face)
      P.gL += (1 - P.gL) * reach;
    }
    if (!sails && S.tiller) {     // the tiller is low beside the hip: lean over it so the straight arm reaches
      const sd = (S.tillerSide ?? -1) > 0 ? 1 : -1, ln = S.tillerLean ?? 0.26;
      P.chZ += -sd * ln; P.chX += 0.1; P.nkZ = sd * ln * 0.85; P.roll += -sd * 0.05;
    }
    if (S.duck > 0) { P.chX += S.duck * DUCK.chest; P.nkX += S.duck * DUCK.neck; }   // ducking under the boom as it comes across
    if (!sails && (S.tillerSide ?? -1) > 0) {    // the tiller is on the left: mirror the arms
      let a = P.aLx; P.aLx = P.aRx; P.aRx = a; a = P.eL; P.eL = P.eR; P.eR = a; a = P.aLz; P.aLz = -P.aRz; P.aRz = -a; a = P.gL; P.gL = P.gR; P.gR = a;
    }
    return sails ? 'sails' : 'helm';
  }

  // the helmsman at a ship's wheel: he stands against her heel and looks round; the hands are the wheel's (actions)
  function wheelStand(dt, t, S) {
    const rud = clamp(S.rudder ?? 0, -1, 1), br = Math.sin(st.breath), heel = clamp(S.heel ?? 0, -0.4, 0.4);
    setP(WHEEL_STANCE);
    P.chX = 0.1 + 0.015 * br; P.chY = rud * 0.1 + st.lookY * 0.2; P.nkY = st.lookY * 1.2 + rud * 0.12; P.nkX = -0.08 + st.lookX;
    P.chZ = clamp(heel * 0.5, -0.2, 0.2);                                           // the back upright against the heel
    P.kL += Math.max(0, -heel) * 0.5; P.kR += Math.max(0, heel) * 0.5;               // the downhill knee takes it
    { const sw = Math.sin(t * 0.8) * 0.5 + Math.sin(t * 0.37 + 1) * 0.5;   // at ease the weight goes from foot to foot; into a turn it goes over with the wheel, the outside knee bending
      const k = clamp(rud * 1.1 + 0.22 * sw, -1, 1); P.pelvisX += 0.05 * k; P.roll += 0.05 * k; P.chZ -= 0.06 * k; P.nkZ += 0.04 * rud; P.pelvisY -= 0.012 * Math.abs(rud);
      P.kL += 0.16 * Math.max(0, k); P.lLx -= 0.08 * Math.max(0, k); P.fL -= 0.08 * Math.max(0, k); P.kR += 0.16 * Math.max(0, -k); P.lRx -= 0.08 * Math.max(0, -k); P.fR -= 0.08 * Math.max(0, -k); }
    P.lLx -= Math.max(0, -heel) * 0.25; P.lRx -= Math.max(0, heel) * 0.25; P.fL -= Math.max(0, -heel) * 0.25; P.fR -= Math.max(0, heel) * 0.25;
    return 'wheel';
  }

  function transit(dt, t, S) {
    const T = S.transit, u = clamp(T.u ?? 0, 0, 1);
    if (T.kind === 'tumble') {    // knocked off the boat: heels over head, arms and legs anywhere
      setP(REST);
      const f = Math.sin(u * 17), g = Math.cos(u * 13);
      P.pitch = -u * TAU * 1.1 - 0.3; P.roll = Math.sin(u * 7) * 0.5; P.chX = 0.3; P.pelvisY = 0.5;
      P.aLx = -1.6 + 1.1 * f; P.aRx = -1.4 - 1.1 * g; P.aLz = 1.1; P.aRz = -1.0; P.eL = -0.6 - 0.4 * g; P.eR = -0.6 + 0.4 * f;
      P.lLx = -0.9 + 0.5 * g; P.lRx = -0.3 - 0.5 * f; P.kL = 1.2 + 0.5 * f; P.kR = 0.9 - 0.4 * g; P.lLz = 0.3; P.lRz = -0.3; P.nkX = 0.3;
      return 'tumble';
    }
    if (T.kind === 'climb') {
      climbKeys[5] = T.toSeat ? K_CLIMB.seat : K_CLIMB.stand;
      track(climbKeys, T_CLIMB, u);
      return 'climb';
    }
    if (T.kind === 'ladder') {
      const end = T.toSeat ? K_CLIMB.seat : K_CLIMB.stand;
      if (u < LADDER_U[0]) {   // in the water: reach for it, then onto it
        ladderPose(K_LADDER, LADDER_U[0], T.rungPh);
        if (u < 0.14) track(climbKeys, T_CLIMB, u); else mixP(K_CLIMB.hang, K_LADDER, sstep((u - 0.14) / (LADDER_U[0] - 0.14)));
      } else if (u <= LADDER_U[1]) setP(ladderPose(K_LADDER, u, T.rungPh));
      else {                   // over her rail: a leg over and down onto the deck
        ladderPose(K_LADDER, LADDER_U[1], T.rungPh);
        const f = (u - LADDER_U[1]) / (1 - LADDER_U[1]);
        if (f < 0.4) mixP(K_LADDER, K_CLIMB.mantle, sstep(f / 0.4)); else if (f < 0.75) mixP(K_CLIMB.mantle, K_CLIMB.squat, sstep((f - 0.4) / 0.35)); else mixP(K_CLIMB.squat, end, sstep((f - 0.75) / 0.25));
      }
      return 'climb';
    }
    if (T.kind === 'dive') { diveKeys[0] = T.fromSeat ? K_HOP.seat : K_HOP.stand; track(diveKeys, T_DIVE, u); return 'hop'; }
    hopKeys[0] = T.fromSeat ? K_HOP.seat : K_HOP.stand; hopKeys[5] = T.toSeat ? K_HOP.seat : K_HOP.stand;
    track(hopKeys, T_HOP, u);
    return 'hop';
  }

  // ---- named action clips (S.act), for the townsfolk, crew and settlers (charfolk) ----
  //   'carry' (a box or a barrel in both hands, in front), 'carry:shoulder' (a sack or oars on the right shoulder),
  //   'carry:side' (a bucket or a basket in the right hand), 'haul' (a rope hand over hand), 'talk' (hands and nods, the
  //   mouth by syllables), 'lantern' (held out in the left hand), 'lean' (back to a wall, arms folded, one foot up on it),
  //   'pipe' (leaning, the pipe to the mouth now and then), 'work:<kind>' with kind 'mend' (a net on a frame), 'coil'
  //   (rope), 'saw', 'sweep', 'roll' (a barrel), 'gut' (a fish at a table), 'hammer', 'lamp' (lighting a lamp with a pole),
  //   'scrub', 'dig'; any other kind is busy hands at a bench. Carry, talk and lantern walk; the rest stand (or sit, with
  //   S.seat). Props go in rig.hand (right) and rig.handL (left): the grip points in the palms.
  function actPose(dt, t, S) {
    if (S.act !== st.actRaw) {
      const a = String(S.act), i = a.indexOf(':');
      st.actRaw = S.act; st.actName = i >= 0 ? a.slice(0, i) : a; st.actKind = i >= 0 ? a.slice(i + 1) : ''; st.actT = 0;
    }
    st.actT += dt;
    const n = st.actName, kd = st.actKind, tt = t + st.actOff, mb = st.mb, standing = !st.sitting;
    AH.wL = 0; AH.wR = 0;
    const legs = (lx, kL, rx, kR, pitch, drop) => {      // a working stance (standing only): left foot forward by lx
      if (!standing) return;
      P.lLx -= lx; P.kL += kL; P.fL -= lx * 0.5 + kL * 0.4; P.lRx += rx; P.kR += kR; P.fR -= kR * 0.4; P.pitch += pitch; P.pelvisY -= drop;
    };
    if (n === 'carry') {
      const bob = 0.012 * Math.sin(st.ph * 2) * mb;
      if (kd === 'shoulder') { gR.set(-0.13, 0.37 + bob, 0.1); AH.wR = 1; P.gR = 1; P.chZ -= 0.05; }
      else if (kd === 'side') { gR.set(-0.27, -0.32 + bob, 0.05); AH.wR = 1; P.gR = 1; P.chZ -= 0.07; P.aLz += 0.12; }
      else { gL.set(0.2, -0.02 + bob, 0.34); gR.set(-0.2, -0.02 + bob, 0.34); AH.wL = AH.wR = 1; P.gL = P.gR = 0.7; P.chX -= 0.08; P.pitch -= 0.04; }
      return 'carry';
    }
    if (n === 'haul') {
      for (let j = 0; j < 2; j++) {
        const q = tt * 2.4 + j * PI, g = j ? gR : gL;
        g.set(j ? -0.05 : 0.05, 0.04 + 0.07 * Math.cos(q), 0.32 + 0.17 * Math.sin(q));
      }
      AH.wL = AH.wR = 1; P.gL = P.gR = 1;
      legs(0.38, 0.28, 0.16, 0.24, -0.14, 0.05); P.chX -= 0.05 + 0.04 * Math.sin(tt * 4.8); P.nkX += 0.1;
      return 'haul';
    }
    if (n === 'talk') {
      if ((st.gestT -= dt) <= 0) { st.gestT = 0.7 + rnd() * 1.1; st.gestL = rnd() < 0.55 ? rnd() : 0; st.gestR = rnd() < 0.6 ? rnd() : 0; }
      st.gL2 += (st.gestL - st.gL2) * damp(6, dt); st.gR2 += (st.gestR - st.gR2) * damp(6, dt);
      const a = st.gL2, b = st.gR2, w = 1 - 0.5 * mb;
      P.aLx += (-0.35 - 0.45 * a + 0.08 * Math.sin(tt * 5.1) * a - P.aLx) * w; P.eL += (-0.75 - 0.75 * a - P.eL) * w; P.aLz += (0.18 + 0.18 * a - P.aLz) * w; P.aLy += 0.35 * a * w;
      P.aRx += (-0.35 - 0.45 * b + 0.08 * Math.sin(tt * 4.3 + 1) * b - P.aRx) * w; P.eR += (-0.75 - 0.75 * b - P.eR) * w; P.aRz += (-0.18 - 0.18 * b - P.aRz) * w; P.aRy -= 0.35 * b * w;
      P.nkX += 0.05 * Math.sin(tt * 5.7) + 0.03 * Math.sin(tt * 2.3); P.nkZ += 0.06 * Math.sin(tt * 1.3); P.chY += 0.06 * (a - b);
      rig.face.talkAct = 1;
      return 'talk';
    }
    if (n === 'peer' || n === 'tend') {   // at a fitting aboard: bent over an open chest, a hand on its edge; or at the grill, turning what is on it. The right hand keeps the spear, its butt down beside the foot
      const cook = n === 'tend', q = tt * 2.6;
      if (cook) gL.set(0.1 + 0.07 * Math.sin(q), -0.03 + 0.03 * Math.sin(q * 2), 0.42); else gL.set(0.12, -0.2, 0.4);
      gR.set(-0.3, -0.02, 0.2); AH.wL = AH.wR = 1; P.gL = cook ? 1 : 0.5; P.gR = 1;
      legs(cook ? 0.1 : 0.26, cook ? 0.1 : 0.3, 0.06, cook ? 0.08 : 0.18, cook ? 0.08 : 0.3, cook ? 0.01 : 0.045); P.chX += cook ? 0.05 : 0.14; P.nkX += (cook ? 0.32 : 0.24) + 0.05 * Math.sin(tt * 1.1); P.nkY += cook ? 0 : 0.16 * Math.sin(tt * 0.9);
      if (S.toolDir) S.toolDir.set(0, 1, 0);
      return n;
    }
    if (n === 'lantern') { gL.set(0.25, -0.1, 0.23); AH.wL = 1; P.gL = 1; P.chZ += 0.03; return 'lantern'; }
    if (n === 'lean' || n === 'pipe') {
      if (standing) { P.pitch -= 0.08; P.pelvisX += 0.03; P.lRx += 0.1 - P.lRx; P.kR = 1.35; P.fR = -0.5; P.lRz -= 0.05; P.kL = 0.04; P.lLx = 0.02; P.roll += 0.03; }
      P.chX -= 0.04; P.nkX -= 0.04;
      gL.set(-0.07, 0.07, 0.17); AH.wL = 1; P.gL = 0.4;                // arms folded: the left hand tucked under the right elbow
      if (n === 'pipe') {
        const u = ((tt % 7) + 7) % 7 / 7, up = sstep(u / 0.12) * (1 - sstep((u - 0.38) / 0.12));
        gR.set(-0.07 + 0.04 * up, lerp(0.1, 0.46, up), lerp(0.22, 0.17, up)); AH.wR = 1; P.gR = 0.8; P.nkX -= 0.05 * up;
        if (up > 0.6) rig.face.autoMood = 'O';
      } else { gR.set(0.07, 0.13, 0.2); AH.wR = 1; P.gR = 0.4; }
      return n;
    }
    if (n === 'work') {
      const s = Math.sin, c = Math.cos;
      if (kd === 'mend') { gL.set(0.13, 0.08 + 0.02 * s(tt * 1.3), 0.36); gR.set(-0.05 + 0.04 * c(tt * 7), 0.1 + 0.04 * s(tt * 7), 0.38); P.gL = 0.6; P.gR = 0.9; P.nkX += 0.3; P.pitch += 0.05 * (standing ? 1 : 0); }
      else if (kd === 'coil') { const q = tt * 1.9; gL.set(0.15, 0.0, 0.3); gR.set(-0.03 + 0.12 * c(q), 0.02 + 0.15 * s(q), 0.34); P.gL = 1; P.gR = 1; P.nkX += 0.25; }
      else if (kd === 'saw') { gR.set(-0.12, -0.12, 0.3 + 0.17 * s(tt * 5)); gL.set(0.2, -0.24, 0.42); P.gR = 1; P.gL = 0.5; legs(0.35, 0.3, 0.05, 0.1, 0.28, 0.05); P.chX += 0.1; P.nkX += 0.35; P.chY += 0.06 * s(tt * 5); }
      else if (kd === 'sweep') { const sx = 0.18 * s(tt * 2.6); gR.set(-0.04 + sx, -0.22, 0.27); gL.set(0.02 + sx * 0.6, 0.12, 0.21); P.gL = P.gR = 1; P.chY += 0.25 * s(tt * 2.6); legs(0.12, 0.15, 0.05, 0.15, 0.18, 0.03); P.nkX += 0.2; }
      else if (kd === 'roll') { const p = 0.05 * s(tt * 3); gL.set(0.16, -0.24, 0.44 + p); gR.set(-0.16, -0.24, 0.44 + p); P.gL = P.gR = 0.3; legs(0.45, 0.55, 0.05, 0.6, 0.45, 0.1); P.nkX -= 0.2; }
      else if (kd === 'hammer') { const h = Math.pow(Math.max(0, s(tt * 3.4)), 0.6); gR.set(-0.1, -0.04 + 0.32 * h, 0.36 - 0.06 * h); gL.set(0.12, -0.13, 0.4); P.gR = 1; P.gL = 0.6; legs(0.15, 0.15, 0.05, 0.12, 0.2, 0.02); P.nkX += 0.35; }
      else if (kd === 'lamp') { const w2 = 0.02 * s(tt * 1.4); gR.set(-0.04, 0.62 + w2, 0.32); gL.set(0.02, 0.38 + w2, 0.32); P.gL = P.gR = 1; P.nkX -= 0.45; P.chX -= 0.08; }
      else if (kd === 'scrub') { const q = tt * 4; gL.set(0.12 + 0.06 * c(q), -0.42, 0.42 + 0.06 * s(q)); gR.set(-0.12 + 0.06 * c(q + 2), -0.42, 0.42 + 0.06 * s(q + 2)); P.gL = P.gR = 0.8; legs(0.5, 0.95, 0.2, 1.1, 0.55, 0.2); P.nkX += 0.1; }
      else if (kd === 'dig') { const h = Math.max(0, s(tt * 2.2)); gR.set(-0.05, 0.02 + 0.26 * h, 0.3 - 0.05 * h); gL.set(0.04, 0.24 + 0.18 * h, 0.3); P.gL = P.gR = 1; legs(0.3, 0.3, -0.04, 0.16, 0.25 + 0.1 * (1 - h), 0.05); P.nkX += 0.3; }
      else { gL.set(0.13, -0.16, 0.36); gR.set(-0.04, -0.12 + 0.03 * s(tt * 6), 0.38 + 0.05 * c(tt * 6)); P.gL = 0.9; P.gR = 1; P.pitch += 0.14 * (standing ? 1 : 0); P.nkX += 0.4; }   // 'gut' and any other bench work
      AH.wL = AH.wR = 1;
      return 'work';
    }
    return '';
  }

  // ---- actions: the spear and the rod take the arms (and some of the body) over ----
  // Hand targets are in chest space: x to the character's left, y up the spine, z out of the chest.
  const holdK = (g) => { rig.chest.worldToLocal(v0.copy(g)); return sstep((v0.y + 0.6) / 0.2); };
  function onThigh(g, th, x) { const c1 = Math.cos(th), s1 = Math.sin(th), cx = Math.cos(P.chX), sx = Math.sin(P.chX), y = -0.29 * c1 - 0.115 * s1 - DIM.chestY, z = -0.29 * s1 + 0.115 * c1; g.set(x, y * cx + z * sx, z * cx - y * sx); }
  function actions(dt, t, S, base) {
    const tool = S.tool, water = S.mode === 'swim' || S.mode === 'dive', seated = S.mode === 'helm' || S.mode === 'sails';
    st.knee = 0; st.onHat = 0;
    let wantL = 0, wantR = 0, act = '', brow = 0, lid = 1, world = 0;   // world: bit 1 = gL, bit 2 = gR are world points
    const c = S.charge ?? 0, thr = S.throwT ?? 0;
    if (S.transit) {
      if (S.transit.kind === 'climb' && S.transit.edge) {     // hands on the edge while the body comes up past them
        const u = S.transit.u, w = sstep((u - 0.04) / 0.14) * (1 - sstep((u - 0.6) / 0.16));
        if (w > 0) {
          gL.copy(S.transit.edge); gR.copy(S.transit.edge); wantL = wantR = w; world = 3;
        }
      } else if (S.transit.kind === 'ladder' && S.transit.edge && S.transit.edgeR) {   // hands on the ladder's rungs (player.js: hand over hand, a reach above the feet)
        const u = S.transit.u, w = sstep((u - 0.1) / 0.1) * (1 - sstep((u - 0.84) / 0.08));
        if (w > 0) { gL.copy(S.transit.edge); gR.copy(S.transit.edgeR); const l = holdK(gL), r = holdK(gR); wantL = w * l; wantR = w * r; world = 7; const q = 1 - sstep((u - 0.8) / 0.07); if (q > 0) { P.aLx += (-0.75 - P.aLx) * (1 - l) * q; P.aRx += (-0.75 - P.aRx) * (1 - r) * q;
            // the last holds are down at her rail: he bends to them, over it
            const h = Math.min(S.transit.edge.y, S.transit.edgeR.y) - rig.root.position.y, b = 0.75 * q * (1 - sstep((h - 0.25) / 0.65)); P.pitch += b; P.pelvisZ -= 0.1 * b; P.lLx -= b; P.lRx -= b; P.nkX -= 0.5 * b; } }   // (a hold left behind below the waist lets go)  (7: each hand on its own hold; 3 is both on one edge)
      }
    } else if (S.mode === 'wheel') {           // both hands on the wheel's rim (world points)
      if (S.wheelL && S.wheelR) { gL.copy(S.wheelL); gR.copy(S.wheelR); wantL = wantR = 1; world = 7; }
    } else if (seated) {
      if (S.mode === 'helm' && S.tiller) { if ((S.tillerSide ?? -1) > 0) { gL.copy(S.tiller); wantL = 1; world = 1; } else { gR.copy(S.tiller); wantR = 1; world = 2; } }
      if (S.mode === 'helm') { const lf = (S.tillerSide ?? -1) > 0, k = 1 - seg(Math.abs(clamp(S.trim ?? 0, -1, 1)), 0.02, 0.3); if (lf) { onThigh(gR, P.lRx, -0.13); wantR = k; P.gR *= 1 - k; } else { onThigh(gL, P.lLx, 0.135); wantL = k; P.gL *= 1 - k; } st.knee = lf ? 2 : 1; }   // (the other lies on his thigh till there is a sheet to haul)
    } else if (S.act && !water) {              // a named action clip (folk): the arms, and for some the stance
      act = actPose(dt, t, S); wantL = AH.wL; wantR = AH.wR;
    } else if (tool === 'spear' && S.gun) {    // a speargun: always in the hand, held like a gun (see player.js GS)
      const G = S.gun, rc = G.recoil ?? 0;
      P.gR = 1; wantR = 1;
      if (G.aim) {
        // raised to the eye: the arm out straight along the aim, the grip just under and inside the eye line
        rig.R.sh.getWorldPosition(gR); v2.set(1, 0, 0).applyQuaternion(rig.chest.getWorldQuaternion(qP));   // (chest x: toward the left)
        gR.addScaledVector(v2, 0.09).addScaledVector(G.dir, 0.53 - 0.07 * rc); gR.y += (water ? 0.1 : 0.17) + 0.03 * rc;
        rig.chest.worldToLocal(gR); act = 'aim'; brow = -0.8; lid = 0.8;   // (gR in chest space, so the raise blends in)
        if (!water) { P.lLx -= 0.12; P.lRx += 0.1; P.kR += 0.12; P.kL += 0.08; P.chX -= 0.04; }   // a braced stance
        if (water) {
          const s2 = Math.sin(st.ph * 2), c2 = Math.cos(st.ph * 2);
          // at the surface the free arm treads water: out to the side, elbow bent, the forearm level just under the surface,
          // the hand sculling fore and aft. Under water it lies relaxed along the side, the hand finning a little at the hip.
          if (S.mode === 'dive') { P.aLx += wrapPi(0.15 + 0.08 * s2 - P.aLx); P.aLz = 0.4 + 0.1 * s2; P.aLy = 0; P.eL = -0.55 + 0.12 * c2; }
          else { P.aLx += wrapPi(-0.35 + 0.16 * s2 - P.aLx); P.aLz = 1.1; P.aLy = 0.2 + 0.12 * c2; P.eL = -1.3 + 0.2 * c2; }
        } else { P.aLx = lerp(P.aLx, 0.1, 0.6); P.eL = lerp(P.eL, -0.4, 0.6); }
      } else if ((G.load ?? -1) >= 0) {   // loading: the butt against the belly, the other hand on the band (or pushing the shaft)
        if (water) gR.set(-0.1, 0.36, 0.3 - 0.2 * (S.bed ?? 0)); else gR.set(-0.1, 0.0, 0.3);   // (lying on the bottom the butt stays at the belly's own height: the hand does not dig into the sand)
        act = 'load'; P.chX += water ? 0 : 0.1; P.nkX += 0.25;
      } else if (water) gR.set(-0.19, 0.8, 0.13);   // carried ahead along the body
      else gR.set(-0.24 - 0.11 * (S.tight ?? 0), 0.03 + 0.015 * Math.sin(st.ph * 2) * st.mb, 0.24 + 0.09 * (S.tight ?? 0) - 0.05 * Math.sin(st.ph) * st.mb);   // in one hand, forward and down
      if (G.leftOn) { gL.copy(G.left); world |= 1; wantL = 1; P.gL = 1; }
    } else if (tool === 'spear' && (S.holding ?? true) || thr > 0) {
      P.gR = 1;
      if (thr > 0 && tool === 'spear') {       // the throw: the arm whips through, the body follows
        const u = 1 - thr, e = sstep(u / 0.45), back = sstep((u - 0.55) / 0.45);
        if (water) { gR.set(-0.17, lerp(0.5, 0.86, e) - 0.1 * back, 0.14); P.chY += 0.25 * e * (1 - back); }
        else {
          gR.set(lerp(-0.3, -0.1, e), lerp(0.52, 0.34, e), lerp(-0.2, 0.62, e) - 0.15 * back);
          P.chY += lerp(-0.5, 0.45, e) * (1 - back); P.chX += 0.3 * e * (1 - back); P.pitch += 0.12 * e * (1 - back); P.twist += 0.15 * e * (1 - back);
          P.aLx = lerp(-1.3, 0.5, e); P.aLz = 0.3; P.eL = -0.5; P.lRx += 0.25 * e * (1 - back); P.kR += 0.3 * e * (1 - back);
        }
        wantR = 1; act = 'throw'; brow = -0.6;
      } else if (c > 0.02) {                  // the draw: spear hand back beside the ear, the other arm points at the target
        if (water) {
          gR.set(-0.2, lerp(0.84, 0.44, c), lerp(0.12, 0.2, c)); P.aLx = -2.7; P.aLz = 0.25; P.eL = -0.15; P.chY += -0.2 * c;
        } else {
          gR.set(lerp(-0.2, -0.36, c), lerp(0.3, 0.47, c), lerp(0.22, -0.24, c) + (c >= 1 ? Math.sin(t * 40) * 0.006 : 0));
          P.chY += -0.55 * c; P.twist += -0.2 * c; P.chX += -0.1 * c; P.pitch += -0.05 * c; P.roll += 0.04 * c;
          P.aLx = lerp(P.aLx, -1.35, c); P.aLz = lerp(P.aLz, 0.62, c); P.eL = lerp(P.eL, -0.2, c); P.aLy = 0;
          P.lLx -= 0.18 * c; P.lRx += 0.16 * c; P.kR += 0.2 * c; P.kL += 0.12 * c; P.lLz += 0.06 * c; P.lRz -= 0.1 * c;     // a braced stance
          P.nkY += 0.45 * c;
        }
        wantR = 1; act = 'charge'; brow = -0.9 * c; lid = 1 - 0.25 * c;
      } else if (water) {                     // carried ahead along the body, ready to draw
        gR.set(-0.19, 0.8, 0.13); wantR = 1;
        if ((S.reload ?? 0) > 0) { gR.set(-0.2, 0.5, 0.2 - 0.1 * (S.bed ?? 0)); act = 'reload'; }
      } else {                                // carried at the hip, point up and forward; the arm swings a little with the walk
        { const u = S.tight ?? 0; gR.set(-0.255 - 0.11 * u, 0.02 + 0.015 * Math.sin(st.ph * 2) * st.mb, 0.2 + 0.13 * u - 0.07 * (1 - u) * Math.sin(st.ph) * st.mb); }   // (tight: the shaft is upright, held out clear of the hat's brim)
         wantR = base === 'air' ? 0.3 * (1 - st.airD) : 1;   // (a header: both arms go ahead, the reach lets go)
      }
    } else if (tool === 'rod' && !water) {
      const sat = S.seat > 0, legs = sat ? SATK.map((k) => P[k]) : null, rs = S.rod ?? 0, pw = S.rodPower ?? 0, T = clamp(S.rodT ?? 0, 0, 1.2), run = S.rodRun ?? 0;
      if (rs !== st.lastRod) { if (rs === 2) st.whipT = 0; st.lastRod = rs; }
      st.whipT += dt;
      P.gR = 1; wantR = 1;
      let two = 0, reel = 0;
      if (rs === 6 && st.rodWas === 5) st.strikeT = 0; st.rodWas = rs; st.strikeT += dt;
      const slow = Math.sin(t * 0.55), rp = S.rodPitch ?? null, rside = S.rodSide ?? 0;
      gR.set(-0.27, 0.03 + 0.006 * Math.sin(st.breath ?? 0), 0.29);     // the elbow in, the butt back under the forearm and past the hip, not into it
      if (rs === 1) {            // wind-up: the rod goes back over the shoulder, the weight onto the back foot
        const o = sstep(pw / 0.22); gR.set(lerp(-0.27, -0.47, o), lerp(0.03, 0.45, pw), lerp(0.29, 0.04, pw)); two = 0;      // (out beside the hat before the rod comes up: it went through the brim)
        P.aLx += -0.5 * pw; P.aLz += 0.3 * pw; P.eL += -0.5 * pw;      // the other arm out for balance
        P.chX += -0.2 * pw; P.chY += -0.3 * pw; P.pitch += -0.06 * pw; P.lLx -= 0.14 * pw; P.lRx += 0.12 * pw; P.kR += 0.22 * pw; P.nkX += 0.1 * pw; P.pelvisZ -= 0.05 * pw; P.nkY += 0.3 * pw;      // (the weight goes back, the eyes stay on the water)
        act = 'cast'; brow = -0.4 * pw;
      } else if (rs === 2) {     // the release: both arms snap the rod forward, then follow through
        const u = clamp(st.whipT / 0.38, 0, 1), e = sstep(u / 0.42), back = sstep((u - 0.5) / 0.5);
        gR.set(lerp(-0.47, -0.17, sstep((u - 0.3) / 0.35)), lerp(0.45, 0.2, e) - 0.06 * back, lerp(0.04, 0.5, e) - 0.14 * back); two = sstep((u - 0.45) / 0.2) * (1 - back);
        P.pelvisZ += lerp(-0.05, 0.07, e) * (1 - 0.5 * back); P.fR += 0.35 * e * (1 - back);   // onto the front foot, the back heel up
        P.chX += lerp(-0.2, 0.32, e) * (1 - 0.6 * back); P.chY += lerp(-0.3, 0.2, e) * (1 - back); P.pitch += 0.1 * e * (1 - back);
        P.lLx -= 0.2 * e * (1 - back); P.kL += 0.25 * e * (1 - back); P.lRx += 0.18 * e * (1 - back);
        act = 'cast'; brow = -0.5;
      } else if (rs === 3 || rs === 4) {   // watching it: the weight goes from one leg to the other, a breath, the hand never quite still
        gR.set(-0.21 + 0.006 * slow, 0.05 + 0.008 * Math.sin(t * 1.3), 0.27); two = 0.0; act = rs === 3 ? 'cast' : 'wait';
        P.roll += 0.03 * slow; P.pelvisX += 0.03 * slow; P.chX += 0.05 + 0.012 * Math.sin(t * 1.3); P.chY += -0.3 + 0.04 * Math.sin(t * 0.31); P.nkY += 0.27; P.kL += 0.09 * Math.max(0, -slow); P.kR += 0.09 * Math.max(0, slow); P.nkX += 0.06;
      }
      else if (rs === 5) { gR.set(-0.23, 0.09 + Math.sin(t * 38) * 0.006, 0.31); two = 1; P.chX += 0.1; P.kL += 0.22; P.kR += 0.26; P.lLx -= 0.16; P.lRx -= 0.06; P.chY -= 0.18; P.nkY += 0.16; P.fL -= 0.06; P.fR -= 0.2; P.pelvisY -= 0.012; P.nkX += 0.08; act = 'bite'; brow = 1; }
      else if (rs === 6) {       // the fight: braced, leaning back against the line; a run drags the arms out; the other hand reels
        const drag = st.drag += ((run === 2 ? 1 : run === 1 ? 0.4 : 0) - st.drag) * damp(7, dt);
        // the pump: as the rod comes up he bends back and draws it to him, as it goes down he follows it, winding
        const up = rp === null ? 0 : clamp((rp - 0.75) / 0.5, -1, 1), hit = st.strikeT < 0.7 ? sstep(st.strikeT / 0.2) * (1 - sstep((st.strikeT - 0.24) / 0.46)) : 0;
        gR.set(-0.215 - 0.05 * rside, 0.12 - 0.04 * drag + 0.06 * up + 0.12 * hit, 0.285 + 0.07 * drag - 0.03 * up - 0.03 * hit + Math.sin(t * 17) * 0.006 * T); reel = 1; two = 1;
        P.chX += -0.13 * up - 0.26 * hit; P.pitch += -0.05 * up - 0.1 * hit; P.pelvisZ -= 0.03 * up + 0.05 * hit; P.lRx += 0.16 * hit; P.chY -= 0.28 * rside; P.roll += 0.09 * rside; P.nkY += 0.2 * rside;
        const k = 0.45 + 0.25 * T;
        P.kL += k; P.kR += k * 0.8; P.lLx -= k / 2 + 0.12; P.lRx -= k * 0.4 - 0.14; P.fL -= k / 2 - 0.1; P.fR -= k * 0.4; P.pelvisY -= 0.8 * (1 - Math.cos(k / 2));
        P.lLz += 0.08; P.lRz -= 0.1;
        P.chX += -0.12 - 0.14 * T + 0.22 * drag; P.pitch += -0.08 * T + 0.08 * drag; P.chY += -0.3; P.nkY += 0.25; P.nkX += 0.08;
        act = 'reel'; brow = -0.5 - 0.4 * T; lid = 0.85;
      } else if (rs === 7) {     // the catch held up at arm's length beside the head in the left hand, the rod low in the right; a look at it, a grin
        gR.set(-0.28, -0.06, 0.34); two = 0; gL.set(0.4, 0.5 + 0.012 * Math.sin(t * 9), 0.3); wantL = 1; P.gL = 1;
        P.chX -= 0.08; P.chY += 0.12; P.nkY += 0.55; P.nkX -= 0.12; P.nkZ += 0.08; act = 'landed'; brow = 1; rig.face.tip = 1; st.mood = 'grin';
      }
      else if (rs === 8) { gR.set(-0.215, 0.07, 0.29); P.chY -= 0.2; P.nkY += 0.18; reel = 1; two = 1; act = 'reel'; }
      if (sat) { SATK.forEach((k, i) => { P[k] = legs[i]; }); gR.y += 0.08; }   // (on a bench only his back and arms do it)
      // the direction of the rod in chest space (from the real rod if we are told, else from the state)
      st.rodPitch += ((rs === 1 ? lerp(0.95, 1.95, pw) : ROD_PITCH[rs] ?? 0.95) - st.rodPitch) * damp(10, dt);
      if (S.toolDir) v1.copy(S.toolDir); else { rig.root.getWorldDirection(v1); v1.multiplyScalar(Math.cos(st.rodPitch)); v1.y = Math.sin(st.rodPitch); }
      rig.chest.getWorldQuaternion(qP).invert(); dirL.copy(v1).applyQuaternion(qP).normalize();
      if (two > 0.01 || reel) {
        // the off hand: on the rod above the grip, or winding the reel beside it
        const sp = S.reel ?? (reel ? 9 : 0), ra = t * sp;
        if (reel && Math.abs(sp) > 0.5) gL.copy(gR).addScaledVector(dirL, 0.1).add(v2.set(0.085, Math.cos(ra) * 0.04, Math.sin(ra) * 0.04));
        else gL.copy(gR).addScaledVector(dirL, 0.21);
        wantL = Math.max(two, reel); P.gL = 1;
      }
    }
    // lying down: a hand under the head, the other on the belly. Cold: each free hand on the other arm
    if (base === 'lie' && !S.act) { gL.set(0.05, 0.37, -0.13); gR.set(-0.02, -0.16 + 0.004 * Math.sin(st.breath * 0.7), 0.15); wantL = wantR = 1; world = 0; }
    else if (base === 'sit' && !S.act && wantL + wantR === 0) {      // sitting idle: the palms rest on the thighs, wherever this seat's height puts them
      // (0.29 m along the thigh and 0.115 m off its upper side, turned into the chest's space)
      onThigh(gL, P.lLx, 0.135); onThigh(gR, P.lRx, -0.13); wantL = wantR = 1; P.gL = P.gR = 0.1; st.knee = 3;
    }
    else if (st.hug > 0.01 && !seated && !S.transit) {
      if (wantL === 0) { gL.set(-0.15, 0.17 + st.hugR, 0.16); wantL = st.hug; P.gL = 0.45; }
      if (wantR === 0) { gR.set(0.15, 0.1 - st.hugR, 0.19); wantR = st.hug; P.gR = 0.45; }
    }
    // the free left hand: an idle from the bank (to the brim, the knife, the brow), or holding the hat on in a blow
    if (wantL === 0 && !water && !seated && !S.transit) {
      const hold = BRIM[rig.hatKind];      // where the hand takes the hat, from the hat's own pivot: its brim, or the peak and crown of a cap
      if (st.fidLW > 0.01 && !(st.fid === 'hat' && hold)) { gL.copy(st.fidL); wantL = st.fidLW; P.gL = 0.3; }
      else if (hold && (st.brim > 0.01 || st.fidLW > 0.01)) { rig.hat.updateWorldMatrix(true, false); gL.fromArray(hold).applyMatrix4(rig.hat.matrixWorld); world |= 1; wantL = Math.max(st.brim, st.fidLW); P.gL = 0.75; st.onHat = 1; }
    }
    rig.face.brow += (brow - rig.face.brow) * damp(10, dt); rig.face.blink += (lid - rig.face.blink) * damp(10, dt);
    st.wL += (wantL - st.wL) * damp(wantL > st.wL ? 14 : 9, dt); st.wR += (wantR - st.wR) * damp(wantR > st.wR ? 14 : st.airD > 0.01 ? 30 : 9, dt);   // (a header: the reach lets go at once, before the arms are overhead)
    if (st.snap) { st.wL = wantL; st.wR = wantR; }
    st.world = world;
    if (wantL > 0 && !(world & 1)) { if (st.wL < 0.05 || st.snap) tL.copy(gL); else tL.lerp(gL, damp(22, dt)); }
    if (wantR > 0 && !(world & 2)) { if (st.wR < 0.05 || st.snap) tR.copy(gR); else tR.lerp(gR, damp(22, dt)); }
    return act;
  }

  // (BRIM: see actions, the hat held in a blow)
  // two-bone reach: the shoulder (child of the chest) and the elbow put the wrist on target T (chest space), blended by w
  function reach(ar, T, w, l2 = D.fore + 0.07, wing = 0) {   // (l2: D.fore puts the wrist itself there; wing: the elbow lifted out to the side)
    if (w < 0.004) return;
    const s = ar.side, l1 = D.upper;      // to the grip in the palm
    v0.set(T.x - s * D.shX, T.y - D.shY, T.z);
    let d = v0.length(); if (d < 1e-4) return;
    v0.divideScalar(d); d = clamp(d, 0.1, l1 + l2 - 0.004);
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const bend = PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    v1.set(s * (0.55 + wing), -0.8 * (1 - 0.7 * wing), -0.3 * (1 - wing));                           // the elbow points down, out and a little back
    v1.addScaledVector(v0, -v1.dot(v0)); if (v1.lengthSq() < 1e-6) v1.set(s, 0, 0); v1.normalize();
    v2.copy(v0).multiplyScalar(cosA).addScaledVector(v1, sinA);          // along the upper arm
    v3.copy(v1).multiplyScalar(-cosA).addScaledVector(v0, sinA);         // the way the elbow folds (bone z)
    vx.crossVectors(v2, v3).negate();                                    // bone x = y cross z with y = -upper
    mB.makeBasis(vx, v2.negate(), v3); qIK.setFromRotationMatrix(mB);
    ar.sh.quaternion.slerp(qIK, w);
    ar.el.rotation.x += (-bend - ar.el.rotation.x) * w;
  }
  // A hand closed round a bar (the tiller, a wheel's rim, a ladder's rung): the bar lies in the hollow of the palm, across the
  // fingers, and the arm is set again so that the wrist is where that puts it. p: a point on the bar's middle line, dir: along
  // it (world); r: its half thickness (the fist closes that far, and no further); ext: how far the hand is laid back over the bar (rad); most: the furthest the wrist turns (rad).
  function clasp(ar, p, dir, r, ext, w, wing = 0, most = 1.6 - 0.2 * wing, thumb = false) {   // (thumb: dir is the way the thumb points; else whichever way along the bar is nearer)
    if (w < 0.004) return;
    const k = rig.root.scale.y || 1, L = ar === rig.L, gx = GRASP.x + r, shut = clamp(1 - (r - 0.013) * 27, 0.35, 1), g0 = L ? cur.gL : cur.gR;
    rig.setGrip(L ? 'L' : 'R', g0 + (shut - g0) * w);
    for (let i = 0; i < 3; i++) {
      ar.el.updateWorldMatrix(true, false); ar.el.getWorldQuaternion(qP); qH.copy(qP).invert();
      if (i === 0) ext *= sstep((v0.set(0, 1, 0).applyQuaternion(qP).y - 0.25) / 0.5);   // (laid over it only by a hand that comes down on it)
      v0.copy(dir).applyQuaternion(qH).normalize(); if (v0.z < 0 && !thumb) v0.negate();
      v1.set(0, 1, 0).addScaledVector(v0, -v0.y); if (v1.lengthSq() < 1e-4) v1.set(-ar.side, 0, 0); v1.normalize().applyAxisAngle(v0, ar.side * ext);
      vx.crossVectors(v1, v0); mB.makeBasis(vx, v1, v0); qH.setFromRotationMatrix(mB);
      const ang = 2 * Math.acos(clamp(Math.abs(qH.w), 0, 1)); if (ang > most) qH.slerp(qI, 1 - most / ang);
      qP.multiply(qH);      // the hand in the world
      if (i < 2) { v2.set(-ar.side * gx, GRASP.y, 0).multiplyScalar(k).applyQuaternion(qP); rig.chest.worldToLocal(vW.copy(p).sub(v2)); reach(ar, vW, w, D.fore, wing); }
    }
    place(ar, p, w, wing, gx, GRASP.y);
  }
  // The hand put at a place (world) and turned as qP says (world), the arm behind it: the place lies in the hollow of the fist, or
  // under the flat palm (inX: how far off the palm's middle plane).
  function place(ar, p, w, wing = 0, inX = D.gripX, inY = D.gripY) {
    if (w < 0.004) return;
    v2.set(-ar.side * inX, inY, 0).multiplyScalar(rig.root.scale.y || 1).applyQuaternion(qP); rig.chest.worldToLocal(vW.copy(p).sub(v2)); reach(ar, vW, w, D.fore, wing);
    ar.el.updateWorldMatrix(true, false); ar.el.getWorldQuaternion(qH).invert(); ar.hand.quaternion.slerp(qH.multiply(qP), w);
  }
  // the flat of the hand on his own thigh, the fingers toward the knee and a little in, the thumb on the inside
  function onKnee(ar, lg, w) {
    if (w < 0.004) return;
    lg.hip.updateWorldMatrix(true, false); lg.hip.getWorldQuaternion(qP); const cloth = rig.palette && rig.palette.legs === 'slops' ? 0.012 : 0;
    vP.set(ar.side * 0.004, -0.265, 0.111 + cloth).applyMatrix4(lg.hip.matrixWorld);
    qP.multiply(qH.setFromAxisAngle(YAX, -ar.side * PI / 2)).multiply(qH.setFromAxisAngle(XAX, 0.3)); place(ar, vP, w, 0.25, 0.026);
  }
  // turn the wrist so a shaft along `dir` (world) lies along the hand's z axis
  function aimWrist(ar, dir, w, one = false) {   // one: the thumb is toward the tip and stays there (a rod; a shaft may be held either way round)
    if (w < 0.004) { ar.hand.quaternion.identity(); return; }
    ar.el.updateWorldMatrix(true, false);
    ar.el.getWorldQuaternion(qP).invert(); v0.copy(dir).applyQuaternion(qP).normalize();
    if (v0.z < 0 && !one) v0.negate();
    qIK.setFromUnitVectors(ZAX, v0);
    const ang = 2 * Math.acos(clamp(Math.abs(qIK.w), 0, 1));
    ar.hand.quaternion.identity().slerp(qIK, w * (ang > 1.3 ? 1.3 / ang : 1));
  }

  function startFid(kind, reactive) {
    if (!FID_DUR[kind]) return false;
    st.fid = kind; st.fidU = 0; st.fidDur = FID_DUR[kind]; st.fidReact = reactive; st.fidSide = rnd() < 0.5 ? -1 : 1; st.fidLW = 0;
    if (st.snap) st.fidW = 0;
    return true;
  }
  // a one-shot reaction: 'cheer' | 'shake' | 'dust' | or any idle from the bank ('stretch', 'sky', 'shade', 'look', 'hat',
  // 'knife', 'neck', 'rub', 'wipe'). It plays over standing (and at 60 percent over walking). Returns false for an unknown kind.
  function react(kind) { return startFid(kind, true); }
  function update(dt, t, S = {}) {
    dt = clamp(dt || 0, 0, 0.1);
    const mode = S.mode === 'crew' ? 'walk' : (S.mode ?? 'walk'), hs = S.speed ?? 0, water = mode === 'swim' || mode === 'dive';
    const grounded = S.grounded ?? true;
    // context (B1, B10): the weather felt here, the deck under the feet, how long you have been running
    const wx = ENV.weather && ENV.weather.state, roof = S.sheltered || S.indoors ? 1 : 0;
    st.rain += (clamp((S.rain ?? (wx ? wx.rain : 0) ?? 0) * (1 - roof), 0, 1) - st.rain) * damp(1.2, dt);
    st.storm = clamp((S.storm ?? (wx ? wx.storm : 0) ?? 0) * (1 - roof), 0, 1); st.wind = (S.wind ?? (wx && wx.wind ? wx.wind.speed : 0)) * (1 - roof);
    st.night = SHARED.night.value;
    if (S.groundN && !water && !S.transit) {
      const n = S.groundN, nl = Math.hypot(n.x, n.y, n.z) || 1, tilt = Math.acos(clamp(n.y / nl, -1, 1)), e = rig.root.matrixWorld.elements;
      const rate = dt > 0 ? Math.abs(tilt - st.deckTilt) / dt : 0; st.deckTilt = tilt;
      st.deckRoll = (n.x * e[0] + n.y * e[1] + n.z * e[2]) / nl;
      st.deck += (clamp(tilt * 3 + rate * 2, 0, 1) - st.deck) * damp(2.5, dt);
    } else { st.deck += (0 - st.deck) * damp(3, dt); st.deckTilt = 0; st.deckRoll = 0; }
    if (!water && hs > 4.2) st.runT += dt; else st.runT = Math.max(0, st.runT - dt * (hs > 0.5 ? 0.3 : 0.7));
    st.tired = Math.max(st.tired - dt / 14, clamp((st.runT - 4) / 6, 0, 1));
    if (water || S.transit) st.tired = 0;
    // shared clocks: breathing (faster after a run, deeper still when out of breath), idle weight shifts, where the eyes wander
    st.breath += dt * (1.7 + 2.2 * clamp(hs / 6, 0, 1) + 2.4 * st.tired);
    if (dt > 0) { st.accF += (clamp((hs - st.lastHs) / dt, -30, 30) - st.accF) * damp(10, dt); st.lastHs = hs; }
    st.wade += (clamp(S.wade ?? 0, 0, 1) - st.wade) * damp(6, dt);
    st.air += ((!grounded && !water && !S.transit ? 1 : 0) - st.air) * damp(grounded ? 22 : 14, dt);
    st.knock += (clamp(S.knocked ?? 0, 0, 1) - st.knock) * damp(12, dt);
    if (grounded && !st.wasGround && !water) { st.landT = 0; st.landAmp = clamp(-st.lastVy / 6, 0.12, 1); }
    if (grounded && !st.wasGround && !water && st.landAmp > 0.75 && st.landT === 0) react('dust');      // a hard landing: brush it off
    st.wasGround = grounded; st.lastVy = S.vy ?? 0; st.landT += dt;
    // pulling up from a run or a brisk walk: the stop settles (ground)
    st.peakHs = Math.max(water ? 0 : hs, st.peakHs - dt * 6); st.stopT += dt;
    if (!water && grounded && hs < 0.8 && st.peakHs > 2.4 && st.stopT > 0.75) { st.stopT = 0; st.stopAmp = clamp((st.peakHs - 1.6) / 4, 0.3, 1); st.peakHs = 0; }
    // climbing out of the water: shake it off
    const climbing = !!S.transit && (S.transit.kind === 'climb' || (S.transit.kind === 'ladder' && !S.transit.down));
    if (st.wasClimb && !S.transit && !water) react('shake');
    st.wasClimb = climbing;
    // the idle bank: standing still for a while, something from the bank (see context and pickFidget)
    const still = !water && !S.transit && mode !== 'helm' && mode !== 'sails' && mode !== 'wheel' && hs < 0.25 && grounded && !S.act && !(S.seat > 0) && (S.charge ?? 0) < 0.02 &&
      ((S.rod ?? 0) === 0 || S.rod === 4) && !(S.gun && S.gun.aim) && (S.throwT ?? 0) <= 0;
    if (still) st.stillT += dt; else if (st.stillT > 0) { st.stillT = 0; st.fidNext = 5 + rnd() * 7; }
    if (!st.fid && still && st.stillT > st.fidNext) { startFid(pickFidget(S), false); st.fidNext = st.stillT + FID_DUR[st.fid] + 6 + rnd() * 9; }
    if (st.fid) {
      st.fidU += dt;
      const on = st.fidU < st.fidDur && (still || st.fidReact) && !water && !S.transit;
      st.fidW += ((on ? 1 : 0) - st.fidW) * damp(on ? 8 : 10, dt);
      if (!on && st.fidW < 0.01) { st.fid = ''; st.fidW = 0; st.fidLW = 0; }
    }
    // a blow: a hand on the hat to keep it on (only a free left hand: see actions)
    const blow = rig.hasHat && rig.hat.visible && BRIM[rig.hatKind] && !water && !S.transit && mode !== 'helm' && mode !== 'sails' && mode !== 'wheel' && (st.storm > 0.45 || st.wind > 12);
    st.brim += ((blow ? 1 : 0) - st.brim) * damp(4, dt);
    st.mood = ''; st.breathe = 0; st.fidLW = 0; st.shade = 0; st.hug = 0; rig.face.tip = 0; rig.face.talkAct = 0;
    st.shiftT -= dt; if (st.shiftT <= 0) { st.shiftT = 4 + rnd() * 6; st.shiftGoal = (rnd() < 0.5 ? -1 : 1) * (0.6 + 0.4 * rnd()); }
    st.shift += ((st.shiftGoal ?? 0.7) - st.shift) * damp(1.6, dt);
    st.lookAt -= dt;
    if (st.lookAt <= 0) {
      st.lookAt = 1.6 + rnd() * 3.6;
      const away = rnd() < 0.7; st.lookTY = away ? (rnd() - 0.5) * 1.3 : 0; st.lookTX = away ? (rnd() - 0.6) * 0.3 : 0;
    }
    st.lookY += (st.lookTY - st.lookY) * damp(3.2, dt); st.lookX += (st.lookTX - st.lookX) * damp(3.2, dt);
    // the eyes go first and the head follows; while aiming they stay on the target
    const busy = (S.charge ?? 0) > 0.02 || (S.rod ?? 0) > 0 || !!S.transit;
    rig.face.gazeX += ((busy ? 0 : clamp((st.lookTY - st.lookY) * 2.2, -1, 1)) - rig.face.gazeX) * damp(14, dt);
    rig.face.gazeY += ((busy ? 0 : clamp(-(st.lookTX - st.lookX) * 4, -1, 1)) - rig.face.gazeY) * damp(14, dt);
    // wet: soaked at once in the water (to the chest when wading deep), dry again in about 40 s
    // and wet through in the rain over about a minute (to 0.25 in a shower, 0.9 in a downpour), drying slowly while it rains
    const rainCap = 0.25 + 0.65 * st.rain;
    if (water || (S.transit && (S.transit.kind === 'climb' || S.transit.kind === 'ladder'))) st.wet = Math.min(1, st.wet + dt * 3);
    else if (st.rain > 0.05 && st.wet < rainCap) st.wet = Math.min(rainCap, st.wet + dt * st.rain / 45);
    else st.wet = Math.max(st.wet - dt / (st.rain > 0.05 ? 90 : 40), Math.min(st.wet, 0));
    rig.setWet(st.wet);

    let base;
    st.sitting = !S.transit && !water && mode !== 'helm' && mode !== 'sails' && S.seat > 0;
    const lying = !S.transit && !water && mode === 'walk' && S.lie != null; st.lieW += ((lying ? 1 : 0) - st.lieW) * damp(3, dt); if (!lying) { st.lieT = 0; rig.face.over = 0; }
    if (S.transit) base = transit(dt, t, S);
    else if (mode === 'helm' || mode === 'sails') base = seat(dt, t, S);
    else if (mode === 'wheel') base = wheelStand(dt, t, S);
    else if (water) base = swim(dt, t, S, hs);
    else if (lying) base = lie(dt, t, S);
    else if (st.sitting) base = sit(dt, t, S);
    else base = ground(dt, t, S, hs);
    if ((S.chill || st.chill > 0.004) && !S.transit && mode !== 'helm' && mode !== 'sails' && mode !== 'wheel' && !lying) chilled(dt, t, S, base, st.mb);
    const act = actions(dt, t, S, base);
    anim.state = act ? base + '+' + act : base;

    // output: chase the target, slower for a moment after the clip changes
    const group = base === 'idle' || base === 'walk' || base === 'run' || base === 'wade' ? 'ground' : base === 'tread' || base === 'crawl' || base === 'breast' || base === 'glide' ? 'swim' : base;
    // the face: a mood of the animator's own (a fidget's, the catch's), else a gasp after surfacing, a grimace in a hard fight
    // or a storm; a breath shows in the mouth (the crawl's turn to air, panting after a run)
    rig.face.autoMood = st.mood || ((S.gasp ?? 0) > 0.3 ? 'gasp' : (S.rod === 6 && (S.rodT ?? 0) > 0.85) ? 'grimace' : !water && st.storm > 0.55 ? 'grimace' : '');
    rig.face.breathe = Math.max(st.breathe, base === 'idle' && st.tired > 0.3 ? (0.3 + 0.3 * Math.sin(st.breath)) * st.tired : 0);
    if (group !== st.clip) {   // between land, the surface and under water (agent F): a timed cross-fade that starts and ends gently
      const soft = (g) => g === 'ground' || g === 'swim' || g === 'dive';
      if (soft(group) && soft(st.clip) && !st.snap) { st.xf = 0; st.xfDur = Math.max(group === 'dive' || st.clip === 'dive' ? 0.34 : 0.5, Math.abs(wrapPi(P.pitch - cur.pitch)) / 5.5); for (let i = 0; i < KEYS.length; i++) XF[KEYS[i]] = cur[KEYS[i]]; }
      else st.xfDur = 0;
    }
    if (group !== st.clip) { st.blendT = st.clip === '' ? 0 : (group === 'hop' || group === 'climb' || group === 'tumble' || st.clip === 'hop' || st.clip === 'climb' ? 0.18 : 0.42); st.clip = group; }
    if (st.blendT > 0) { st.blendT -= dt; st.blendEnd = 0; } else st.blendEnd = (st.blendEnd ?? 9) + dt;
    // (after a clip change's slow chase the rate comes up to its own over BLEND_RAMP s: it jumped from 8 to 26 in one frame,
    // a 13 cm drop of the hips just after the crouch going over the rail with Space)
    const rate = water ? 14 : S.transit ? 26 : 22, kk = st.snap ? 1 : damp(st.blendT > 0 ? 8 : st.blendEnd < BLEND_RAMP ? 8 + (rate - 8) * sstep(st.blendEnd / BLEND_RAMP) : rate, dt);
    const xs = st.xfDur > 0 && !st.snap ? sstep((st.xf += dt) / st.xfDur) : -1;
    if (xs >= 1 || st.snap) st.xfDur = 0;
    // (a walking leg keeps up with its path: at the body's rate the foot lagged a quarter of a step and dragged)
    const kl = st.snap || group !== 'ground' || st.air > 0.3 ? kk : Math.max(kk, damp((st.blendT > 0 ? 8 : 22) + 80 * st.mb * (st.blendT > 0 ? 0.3 : 1), dt));
    for (let i = 0; i < KEYS.length; i++) {
      const k = KEYS[i], tv = P[k];
      if (xs < 0 && LEGK[k]) { cur[k] += (k === 'pitch' ? wrapPi(tv - cur[k]) : tv - cur[k]) * kl; continue; }
      if (xs >= 0 && k === 'pitch') { const d = wrapPi(XF[k] + wrapPi(tv - XF[k]) * xs - cur[k]), lim = water ? 6.5 * dt : 9; cur[k] += d > lim ? lim : d < -lim ? -lim : d; }
      else if (WRAPS[k]) { const d = wrapPi(tv - cur[k]) * kk, lim = st.snap ? 9 : water && !act ? (k === 'pitch' ? 6.5 : 13) * dt : k === 'pitch' && st.airD > 0.01 ? 8 * dt : 9; cur[k] += d > lim ? lim : d < -lim ? -lim : d; }   // (in the water nothing whips round: arms and body turn at a human rate)
      else if (xs >= 0) cur[k] = XF[k] + (tv - XF[k]) * xs; else cur[k] += (tv - cur[k]) * kk;
    }
    const C = cur;
    rig.pelvis.position.set(C.pelvisX, C.pelvisY, C.pelvisZ); rig.pelvis.rotation.set(C.pitch, C.twist, C.roll);
    if (C.spin !== 0) rig.pelvis.rotateY(C.spin);   // about the spine, whatever the pitch (a swimmer's roll)
    rig.chest.rotation.set(C.chX, C.chY, C.chZ);
    rig.neck.rotation.set(C.nkX * 0.4, C.nkY * 0.4, C.nkZ * 0.4); rig.head.rotation.set(C.nkX * 0.6, C.nkY * 0.6, C.nkZ * 0.6);
    rig.L.sh.rotation.set(C.aLx, C.aLy, C.aLz); rig.R.sh.rotation.set(C.aRx, C.aRy, C.aRz);
    rig.L.el.rotation.x = C.eL; rig.R.el.rotation.x = C.eR;
    rig.LL.hip.rotation.set(C.lLx, 0, C.lLz); rig.RL.hip.rotation.set(C.lRx, 0, C.lRz);
    rig.LL.knee.rotation.x = C.kL; rig.RL.knee.rotation.x = C.kR;
    rig.LL.foot.rotation.set(C.fL, 0, 0); rig.RL.foot.rotation.set(C.fR, 0, 0);     // (all three: the foot planting tilts them)
    // feet on what is under them (S.ground or S.groundN): hips down to the lower foot, legs by IK, soles to the surface
    fp.update(dt, S, group === 'ground' && base !== 'air' && st.air < 0.3 && !water && !S.transit);
    rig.setGrip('L', C.gL); rig.setGrip('R', C.gR);
    const onIt = S.transit && (S.transit.kind === 'climb' || S.transit.kind === 'ladder'), gearOn = onIt ? S.transit.u < 0.2 : water;   // (fins and mask come off with the hands on the ladder, not on deck)
    if (rig.LL.fin.visible !== !!gearOn) { rig.LL.fin.visible = rig.RL.fin.visible = !!gearOn; rig.mask.visible = !!gearOn; if (rig.setSuit) rig.setSuit(!!gearOn); }   // the bathing costume, if the look has one
    rig.inDive = mode === 'dive';
    const hatOn = rig.hasHat && (mode !== 'dive' || rig.hatKind === 'bandana') && !rig.hatOff;   // hatOff: below decks (cabins.js)
    if (rig.hat.visible !== hatOn) rig.hat.visible = hatOn;

    if (st.lieT > 9) rig.face.blink = Math.min(rig.face.blink, 0.1);      // (asleep, or nearly)
    // reach for real things, then line the wrists up with what they hold
    if (st.wL > 0.004 || st.wR > 0.004) {
      rig.chest.updateWorldMatrix(true, false);
      if (st.world === 3) { rig.chest.worldToLocal(v3.copy(gL)); tL.set(v3.x + 0.19, v3.y, v3.z); tR.set(v3.x - 0.19, v3.y, v3.z); }   // both hands on an edge
      else { if (st.world & 2) rig.chest.worldToLocal(tR.copy(gR)); if (st.world & 1) rig.chest.worldToLocal(tL.copy(gL)); }
      if (S.transit) { tL.z = Math.max(tL.z, 0.1); tR.z = Math.max(tR.z, 0.1); }   // (over her rail the hold passes behind him: the arm hangs, it does not whirl round after it)
      reach(rig.L, tL, st.wL); reach(rig.R, tR, st.wR);
    }
    hold.restore();   // (the wrist as it was posed here, not as the gun turned it)
    let dir = S.toolDir ?? null;
    if (!dir && S.tool === 'rod' && !water && !S.transit && mode !== 'helm' && mode !== 'sails' && mode !== 'wheel') { rig.chest.getWorldQuaternion(qP); dir = v3.copy(dirL).applyQuaternion(qP); }
    const aimR = dir && C.gR > 0.5 && !S.transit ? 1 : 0, aimL = dir && st.wL > 0.5 && S.tool === 'rod' && !S.transit ? 1 : 0;
    st.aimR += (aimR - st.aimR) * damp(12, dt); st.aimL += (aimL - st.aimL) * damp(12, dt);
    if (dir) { v2.copy(dir); const rodIn = S.tool === 'rod'; aimWrist(rig.R, v2, st.aimR, rodIn); aimWrist(rig.L, v2, st.aimL, rodIn); }
    else { if (st.aimR > 0.004 || rig.R.hand.quaternion.w < 0.9999) rig.R.hand.quaternion.slerp(qFK.identity(), 1 - st.aimR * 0.9); rig.L.hand.quaternion.slerp(qFK.identity(), 1 - st.aimL * 0.9); }
    if (st.knee & 1) onKnee(rig.L, rig.LL, st.wL); if (st.knee & 2) onKnee(rig.R, rig.RL, st.wR);
    if (st.onHat && st.wL > 0.004) { v3.set(0.75, 0, -0.66).applyQuaternion(rig.hat.getWorldQuaternion(qP)); vP.copy(gL); clasp(rig.L, vP, v3, 0.013, 0, st.wL, 0.3); }
    if (st.shade > 0.004 && st.wL > 0.004) {      // the flat of the hand over the brow, level, like the peak of a cap
      rig.parts.brows.updateWorldMatrix(true, false); vP.set(0.05, 0.03, 0.055).applyMatrix4(rig.parts.brows.matrixWorld);
      mB.makeBasis(v0.set(0.2, 1, 0).normalize(), v1.set(1, -0.2, 0).normalize(), v2.set(0, 0, -1)); rig.head.getWorldQuaternion(qP).multiply(qH.setFromRotationMatrix(mB)); place(rig.L, vP, st.wL, 0.5, 0);
    }
    if (S.transit && S.transit.kind === 'ladder' && st.world === 7) for (const [ar, g, w, up] of [[rig.L, gL, st.wL, S.transit.upL || 0], [rig.R, gR, st.wR, S.transit.upR || 0]]) { v3.set(-ar.side * (1 - up), up, 0).normalize().applyQuaternion(rig.root.getWorldQuaternion(qP)); vP.copy(g); clasp(ar, vP, v3, 0.016, 0, w, 0, 1.6, true); }
    // the hands close round what they steer with: the bar in the hollow of the palm
    if (mode === 'helm' && S.tiller && S.tillerDir) { const l = (S.tillerSide ?? -1) > 0; vP.copy(S.tiller); vP.y -= 0.0225; { const ar = l ? rig.L : rig.R; rig.chest.worldToLocal(v0.copy(vP)); v0.x -= ar.side * D.shX; v0.y -= D.shY; clasp(ar, vP, S.tillerDir, S.barR ?? 0.025, 0.55, l ? st.wL : st.wR, 1 - sstep((v0.length() / (D.upper + D.fore) - 0.72) / 0.25)); } }   // (a tiller close beside him, on the small boats: the elbow goes out, so the hand still comes down across it)
    else if (mode === 'wheel' && S.wheelDL) { clasp(rig.L, S.wheelL, S.wheelDL, S.barR ?? 0.03, 0.3, st.wL); clasp(rig.R, S.wheelR, S.wheelDR, S.barR ?? 0.03, 0.3, st.wR); }
    if (S.hold) {   // the spear or the gun as he carries it (the look only: the shot is worked out from the hand as posed above)
      HA.mb = st.mb; HA.cw = st.cw; HA.asc = mode === 'dive' ? st.asc : 0; HA.duck = mode === 'dive' ? st.duckK : 0; HA.bed = S.mode === 'dive' ? S.bed ?? 0 : 0; HA.ph = st.ph;
      HA.free = !(S.transit && S.transit.kind !== 'hop') && mode !== 'helm' && mode !== 'sails' && mode !== 'wheel';
      if (st.snap) hold.reset(); hold.update(dt, t, S, HA);
    }
    st.snap = false;

    secCtx.t = t; secCtx.speed = hs; secCtx.mode = mode; secCtx.water = water; secCtx.indoors = !!S.indoors; secCtx.yawRate = S.yawRate ?? 0; secCtx.lie = lying || st.lieW > 0.01 ? st.lieW : 0;
    rig.updateSecondary(dt, secCtx);
  }
  return anim;
}
