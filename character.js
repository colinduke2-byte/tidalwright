// Tidewright character: a toon sailor with a calm, neutral face (eyes with lids, lashes and an iris that glances, brows,
// a nose, a closed mouth), five hair styles, three tops, shorts or rolled trousers, sandals, boots or bare feet, a belt
// with a knife and a coil of line, a creel on a strap, hands with fingers and a thumb, and a swim mask and fins.
// One skinned mesh per character (one draw call, plus one in the shadow pass), smooth elbows, knees and waist.
// Budget: at most 8,500 triangles near and 3,800 for the far model (beyond about 24 m); 38 bones.
//
// buildCharacter(opts?) -> rig
//   opts.palette: a name from PALETTES ('islander' | 'coral' | 'moss' | 'dusk' | 'amber' | 'storm') or an object of
//                 overrides. A palette is the colours and the look: hair, hat, outfit and face (see the islander entry).
//   opts.hair:    'tousle' | 'pony' | 'bob' | 'curls' | 'crop'   (default: the palette's own style)
//   opts.hat:     true (straw hat) | 'bandana' | 'cap' | false   (default: the palette's own choice)
//   opts.top, sleeve, tuck, legs, feet, scarf, face: override the palette's outfit and face the same way.
// rig = { root, mesh, pelvis, chest, neck, head, hat, mask, L:{sh,el,hand,f1,f2,th}, R:{...}, LL:{hip,knee,foot,fin},
//         RL:{...}, hand (grip point, right hand), handL (grip point, left hand), dims, palette, stats,
//         updateSecondary(dt, ctx), setGrip(side, amount), face, bones }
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
import { makeToonMaterial, SHARED } from './shared.js';
import { createFootPlant } from './footplant.js';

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
export const HAIR_STYLES = ['tousle', 'pony', 'bob', 'curls', 'crop'];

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

class Geo {
  constructor() { this.p = []; this.c = []; this.si = []; this.sw = []; this.grp = []; this.m = null; this.flip = false; this.skin = null; this.g = 0; this.crease = []; this._o = [0, 0, 0]; this.lo = false; this.base = null; this.wid = null; }
  // low detail (the far LOD): tubes and balls get about half the segments, and det(fn) parts are left out
  det(fn) { if (!this.lo) fn(); return this; }
  at(m) { if (this.base) m = m ? this.base.clone().multiply(m) : this.base; this.m = m; this.flip = m ? m.determinant() < 0 : false; return this; }
  // a matrix that every later `at` is applied inside (a mirrored hand, gear fitted to another head size); null to clear it
  setBase(b) { this.base = b; return this.at(null); }
  // What follows is weighted by fn(x, y, z, out) with out = [bone, otherBone, weightOfOther]; a new smoothing group starts.
  part(fn, creaseDeg = 52) { this.skin = fn; this.g++; this.crease[this.g] = Math.cos(creaseDeg * PI / 180); return this; }
  _push(x, y, z, c) {
    if (this.m) { _v.set(x, y, z).applyMatrix4(this.m); x = _v.x; y = _v.y; z = _v.z; }
    const o = this._o; this.skin(x, y, z, o);
    if (this.wid) {   // the body build: widen about each bone's own axis (wid[bone] = [factor, axis x], or null to leave it)
      const A = this.wid[o[0]], B = this.wid[o[1]], t = o[2];
      if (A || B) { const ka = A ? A[0] : 1, kb = B ? B[0] : 1, xa = A ? A[1] : 0, xb = B ? B[1] : 0, k = ka + (kb - ka) * t, ax = xa + (xb - xa) * t; x = ax + (x - ax) * k; z *= k; }
    }
    this.p.push(x, y, z); this.c.push(c.r, c.g, c.b); this.si.push(o[0], o[1]); this.sw.push(1 - o[2], o[2]); this.grp.push(this.g);
  }
  tri(a, b, c, hex) {
    const k = col(hex);
    if (this.flip) { const t = b; b = c; c = t; }
    this._push(a[0], a[1], a[2], k); this._push(b[0], b[1], b[2], k); this._push(c[0], c[1], c[2], k);
  }
  // A stack of rings joined into a tube. secs: [y, rx, rz, z = 0, x = 0], y ascending. cols: one colour or one per band.
  // opt: { capB, capT, capBCol, capTCol, e (superellipse exponent, < 1 is boxier), f(i, a) -> [radiusMul, dy] }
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
      return out;
    };
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], D = [0, 0, 0];
    const bandCol = (i) => Array.isArray(cols) ? cols[Math.min(i, cols.length - 1)] : cols;
    for (let i = 0; i < secs.length - 1; i++) {
      const hex = bandCol(i);
      for (let k = 0; k < n; k++) {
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
  build() {
    const n = this.p.length / 3, P = this.p, nor = new Float32Array(n * 3), fn = new Float32Array(n * 3);
    // face normals (area weighted)
    for (let i = 0; i < n; i += 3) {
      const a = i * 3, ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2], vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (let k = 0; k < 3; k++) { fn[a + k * 3] = nx; fn[a + k * 3 + 1] = ny; fn[a + k * 3 + 2] = nz; }
    }
    // smooth: average the faces around each position (same smoothing group) that are within the crease angle
    const buckets = new Map();
    for (let i = 0; i < n; i++) {
      const key = this.grp[i] + ':' + Math.round(P[i * 3] * 4000) + ':' + Math.round(P[i * 3 + 1] * 4000) + ':' + Math.round(P[i * 3 + 2] * 4000);
      let b = buckets.get(key); if (!b) buckets.set(key, b = []); b.push(i);
    }
    for (const b of buckets.values()) {
      const cr = this.crease[this.grp[b[0]]];
      for (let x = 0; x < b.length; x++) {
        const i = b[x] * 3, li = Math.hypot(fn[i], fn[i + 1], fn[i + 2]) || 1;
        let sx = 0, sy = 0, sz = 0;
        for (let y = 0; y < b.length; y++) {
          const j = b[y] * 3, lj = Math.hypot(fn[j], fn[j + 1], fn[j + 2]) || 1;
          if ((fn[i] * fn[j] + fn[i + 1] * fn[j + 1] + fn[i + 2] * fn[j + 2]) / (li * lj) >= cr) { sx += fn[j]; sy += fn[j + 1]; sz += fn[j + 2]; }
        }
        const l = Math.hypot(sx, sy, sz) || 1;
        nor[i] = sx / l; nor[i + 1] = sy / l; nor[i + 2] = sz / l;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.si[i * 2]; si[i * 4 + 1] = this.si[i * 2 + 1]; sw[i * 4] = this.sw[i * 2]; sw[i * 4 + 1] = this.sw[i * 2 + 1]; }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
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
  gripX: 0.03, gripY: -0.078 };
// The head (model space, bind pose): centre and radii of the skull, the scale that maps gear fitted to the older, bigger
// head onto it, and the lines of the face: eyes (EY, +-EX), brows (BY), mouth (MY).
const HEAD = { C: 1.636, RX: 0.127, RY: 0.147, RZ: 0.14, SX: 0.83, SY: 0.875, SZ: 0.875, EY: 1.632, EX: 0.05, BY: 1.672, MY: 1.549, Y0: 1.49 };
const hmY = (y) => HEAD.C + (y - 1.63) * HEAD.SY - HEAD.Y0, hmZ = (z) => 0.002 + (z - 0.004) * HEAD.SZ;      // old head-space height / depth -> a head-bone offset
const LID_Y = HEAD.EY + 0.018 - HEAD.Y0, LID_DROP = 0.034, BROW_Y = HEAD.BY - HEAD.Y0, MOUTH_Y = HEAD.MY - HEAD.Y0;

// ---------------------------------------------------------------------------------------------
// Body builds (Phase 6 character customisation): how much wider the torso and the limbs are drawn. Only the mesh changes:
// the skeleton, the poses and every contact point stay the same for every build.
export const BUILDS = { slight: { torso: 0.92, limb: 0.9 }, average: { torso: 1, limb: 1 }, sturdy: { torso: 1.09, limb: 1.1 } };
const TOPS = ['camp', 'jersey', 'vest', 'jacket'], SLEEVES = ['short', 'elbow', 'none', 'long'], FEET = ['sandal', 'boot', 'bare', 'shoe'], HATS = ['bandana', 'cap', 'watch', 'souwester'];
// Everything about a look that the mesh is made from: the colours (C), the face (F), the hair and the hat.
function lookOf(opts) {
  const C0 = resolvePalette(opts.palette);
  const F = { eyes: 'almond', brows: 'soft', nose: 'straight', beard: 'none', freckles: false, lashes: false, ...(C0.face ?? {}), ...(opts.face ?? {}) };
  const pale = col(C0.hair).getHSL({}).l > 0.6;        // white or blond hair: the brows and lashes want to be darker than the hair
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const top = pick(opts.top ?? C0.top, TOPS, 'camp');
  const C = { ...C0,
    top, sleeve: top === 'jacket' ? 'long' : pick(opts.sleeve ?? C0.sleeve, SLEEVES, 'short'),
    tuck: top === 'jacket' ? false : opts.tuck ?? C0.tuck ?? true, legs: (opts.legs ?? C0.legs) === 'trousers' ? 'trousers' : 'shorts', feet: pick(opts.feet ?? C0.feet, FEET, 'sandal'), scarf: opts.scarf ?? C0.scarf ?? true,
    roll: opts.roll ?? C0.roll ?? true, collar: opts.collar ?? C0.collar ?? true,
    blush: mixHex(C0.skin, '#ff6a5a', 0.3), cheek: mixHex(C0.skin, '#ff6a5a', 0.13), lip: mixHex(C0.skin, '#b8483f', 0.3), mouth: mixHex(C0.skinShade, '#3d1614', 0.62), skinMid: mixHex(C0.skin, C0.skinShade, 0.55),
    lid: mixHex(C0.skin, C0.skinShade, 0.4), lash: mixHex(pale ? mixHex(C0.hair, '#3a2a22', 0.7) : C0.hair, '#0c0a0c', 0.45), brow: pale ? mixHex(C0.hair, '#4a3a30', 0.62) : mixHex(C0.hair, '#000000', 0.12),
    freckle: mixHex(C0.skinShade, '#8a4a2a', 0.45), stubble: mixHex(C0.skin, C0.hair, 0.3),
    shirtShade: mixHex(C0.shirt, '#10131c', 0.22), shortsShade: mixHex(C0.shorts, '#10131c', 0.25), hairLight: mixHex(C0.hair, '#ffffff', 0.16), hairMid: mixHex(C0.hair, pale ? '#8a7a66' : '#ffffff', pale ? 0.1 : 0.035), sole: mixHex(C0.sandal, '#000000', 0.25),
    beltLight: mixHex(C0.belt, '#ffffff', 0.14), accentLight: mixHex(C0.accent, '#ffffff', 0.18), ropeShade: mixHex(C0.rope, '#5a4630', 0.3), bootLight: mixHex(C0.boot, '#ffffff', 0.2) };
  const hairStyle = HAIR_STYLES.includes(opts.hair) ? opts.hair : (HAIR_STYLES.includes(C.hairStyle) ? C.hairStyle : 'tousle');
  const hatOpt = opts.hat ?? C.wearsHat ?? true, hasHat = !!hatOpt, hatKind = !hasHat ? 'none' : HATS.includes(hatOpt) ? hatOpt : 'hat';
  const build = BUILDS[opts.build ?? C0.build] ? (opts.build ?? C0.build) : 'average';
  return { C, F, hairStyle, hasHat, hatKind, build };
}
export function buildCharacter(opts = {}) {
  let { C, F, hairStyle, hasHat, hatKind, build } = lookOf(opts);
  // ---- skeleton ----
  const root = new THREE.Group(); root.name = 'player'; root.rotation.order = 'YXZ';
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
  const brows = bone('brows', head, 0, BROW_Y, 0.11);
  const hat = gear(bone('hat', head, 0, hmY(1.725), hmZ(-0.012)));
  const hatPivot = bone('hat-pivot', hat);
  const ribbon = bone('hat-ribbon', hatPivot, 0, 0.03 * HEAD.SY, -0.19 * HEAD.SZ);
  const mask = gear(bone('mask', head, 0, hmY(1.64), 0));
  const pony1 = bone('pony-1', head, 0, hmY(1.705), hmZ(-0.15)), pony2 = bone('pony-2', pony1, 0, -0.12 * HEAD.SY, -0.035 * HEAD.SZ);
  const hairB = bone('hair', head, 0, hmY(1.69), 0);          // fringe, tufts and curls sway on this
  const scarf = bone('scarf', chest, 0, 0.335, 0.088);
  const creel = bone('creel', pelvis, 0.13, 0.1, -0.1);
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
  const iris = bone('iris', eyes), lids = bone('lids', head, 0, LID_Y, 0.1), mouth = bone('mouth', head, 0, MOUTH_Y, 0.1);
  root.updateMatrixWorld(true);
  const W = (b) => b.getWorldPosition(new THREE.Vector3());
  const rigid = (b) => { const i = b.userData.i; return (x, y, z, o) => { o[0] = i; o[1] = i; o[2] = 0; }; };
  // top bone above y0, bottom bone below, blended over +-band
  const hinge = (top, bot, y0, band) => { const a = top.userData.i, b = bot.userData.i; return (x, y, z, o) => { o[0] = a; o[1] = b; o[2] = sstep((y0 + band - y) / (2 * band)); }; };

  let suitBare = false;   // set while the bathing costume is made for the maker's picture (opts.suit.bare): no knife and no creel strap over it
  const makeGeo = (lo) => {
  const g = new Geo(); g.lo = lo;
  { const B = BUILDS[build]; if (B.torso !== 1 || B.limb !== 1) {
    g.wid = []; const set = (b, k, x) => { g.wid[b.userData.i] = [k, x]; };
    set(pelvis, B.torso, 0); set(chest, B.torso, 0);
    for (const ar of [L, R]) { set(ar.sh, B.limb, ar.side * DIM.shX); set(ar.el, B.limb, ar.side * DIM.shX); }
    for (const lg of [LL, RL]) { set(lg.hip, B.limb, lg.side * DIM.hipX); set(lg.knee, B.limb, lg.side * DIM.hipX); }
  } }
  const N = 12;   // radial segments of the body tubes
  const tucked = !!C.tuck, top = C.top, legs = C.legs, feet = C.feet;

  // ---- hips: the seat of the shorts, the belt and what hangs from it ----
  g.part(rigid(pelvis));
  g.loft([[0.772, 0.07, 0.065], [0.8, 0.14, 0.108], [0.86, 0.166, 0.122], [0.94, 0.162, 0.118, 0.002], [1.02, 0.15, 0.108, 0.004]], N, C.shorts, { e: 0.88, capT: false });
  g.loft([[0.99, 0.156, 0.114, 0.004], [0.998, 0.164, 0.121, 0.004], [1.036, 0.164, 0.121, 0.004], [1.044, 0.154, 0.112, 0.004]], N, [C.belt, C.belt, C.beltLight], { e: 0.88, capB: false, capT: false });
  if (tucked) g.box(0.052, 0.04, 0.016, C.buckle, 0, 1.017, 0.125);
  g.det(() => { if (!tucked) return; g.box(0.03, 0.02, 0.018, C.belt, 0, 1.017, 0.126); g.box(0.03, 0.03, 0.012, C.belt, 0.05, 1.017, 0.122, 0, 0.2, 0); });   // the buckle's window, the belt's tail in its keeper
  // a dive knife in its sheath on the right hip, hung from the belt (not in the maker's picture of the bathing costume: suit.bare)
  if (!suitBare) {
  g.box(0.03, 0.15, 0.046, C.strap, -0.172, 0.925, 0.012, 0.12, 0, 0.06);
  g.box(0.026, 0.07, 0.03, C.accent, -0.167, 1.03, 0.026, 0.12, 0, 0.06);
  g.det(() => {
    g.box(0.034, 0.014, 0.038, C.buckle, -0.165, 1.068, 0.03, 0.12, 0, 0.06);          // pommel
    g.box(0.036, 0.016, 0.05, C.bagLight, -0.17, 0.985, 0.019, 0.12, 0, 0.06);         // the sheath's keeper strap
    for (const bx of [-0.09, 0.09]) g.box(0.02, 0.058, 0.012, C.shortsShade, bx, 1.017, 0.119 - Math.abs(bx) * 0.08);   // belt loops
  });
  }
  // a coil of line on the back of the belt, right side
  g.at(TRS(-0.088, 0.945, -0.118, 0.1, 0.42, 0.1));
  g.add(new THREE.TorusGeometry(0.05, 0.0135, lo ? 4 : 5, lo ? 7 : 11), null, C.rope);
  g.det(() => {
    g.add(new THREE.TorusGeometry(0.044, 0.0125, 5, 10), TRS(0.004, -0.004, -0.014, 0.12, 0, 0.5), C.ropeShade);
    g.box(0.022, 0.085, 0.02, C.strap, 0, 0.05, -0.004);                                 // the loop it hangs from
    g.box(0.03, 0.022, 0.034, C.rope, 0.004, -0.05, -0.004, 0, 0, 0.2);                  // a turn of whipping
  });
  g.at(null);

  // ---- legs ----
  const cloth = legs === 'trousers';
  for (const lg of [LL, RL]) {
    const s = lg.side, hx = s * DIM.hipX;
    g.part(rigid(lg.hip));      // shorts leg: a ball at the hip so it stays sealed when the thigh swings, baggy at the hem
    g.loft([cloth ? [0.535, 0.09, 0.097, 0.002, hx + s * 0.004] : [0.535, 0.108, 0.118, 0.002, hx + s * 0.012], cloth ? [0.58, 0.096, 0.104, 0.002, hx + s * 0.007] : [0.56, 0.108, 0.118, 0.002, hx + s * 0.012], [0.64, 0.102, 0.112, 0, hx + s * 0.008], [0.8, 0.099, 0.108, 0, hx + s * 0.003], [0.88, 0.094, 0.103, 0, hx],
      [0.925, 0.07, 0.08, 0, hx], [0.95, 0.03, 0.035, 0, hx]], N, [cloth ? C.shorts : C.shortsTrim, C.shorts, C.shorts, C.shorts, C.shorts, C.shorts],
    { capBCol: C.shortsShade, f: (i, a) => (i <= 2 ? [1 + (i === 2 ? 0.012 : 0.03) * Math.sin(5 * a + s), 0] : [1, 0]) });
    g.det(() => {       // a cargo pocket with a buttoned flap on the outside of each leg
      const px = hx + s * 0.104;
      g.box(0.014, 0.105, 0.098, C.shortsShade, px, 0.705, 0.004, 0, 0, s * 0.03);
      g.box(0.02, 0.034, 0.106, C.shortsTrim, px + s * 0.002, 0.762, 0.004, 0, 0, s * 0.03);
      g.box(0.012, 0.014, 0.014, C.buckle, px + s * 0.012, 0.752, 0.004);
      g.box(0.01, 0.2, 0.008, C.shortsShade, hx - s * 0.02, 0.72, 0.113, 0, 0, s * 0.04);    // a crease down the front
    });
    g.part(hinge(lg.hip, lg.knee, 0.46, 0.05), 60);
    // the leg: ankle, calf, knee, thigh. Trousers are the same tube in cloth, rolled above the ankle; boots take the bottom of it.
    const boot = feet === 'boot', shoe = feet === 'shoe', pad = cloth ? 0.017 : 0, shod = shoe ? 0.105 : 0.24;   // shod: the top of the boot or shoe
    const LS = [[0.06, 0.037, 0.041, -0.004], [0.1, 0.037, 0.042, -0.004], [0.245, 0.051, 0.057, -0.011], [0.35, 0.06, 0.068, -0.015], [0.43, 0.055, 0.061, -0.002], [0.47, 0.059, 0.063, 0.007], [0.52, 0.064, 0.069, 0.002], [0.6, 0.073, 0.079, 0]];
    const cuffY = C.roll ? 0.245 : 0.1;     // rolled above the ankle, or down to it (over the boots)
    g.loft(LS.map((r, i) => { const w = ((boot && r[0] <= 0.25) || (shoe && r[0] <= 0.1) ? 0.011 : 0) + (cloth && r[0] > cuffY ? pad : 0); return [r[0], r[1] + w, r[2] + w, r[3], hx]; }), 10,
      LS.map((r) => (cloth && r[0] >= cuffY ? C.shorts : (boot || shoe) && r[0] < shod ? C.boot : C.skin)));
    g.part(rigid(lg.knee), 50);
    if (cloth) g.loft([[cuffY - 0.012, 0.068, 0.074, -0.011, hx], [cuffY - 0.002, 0.075, 0.081, -0.011, hx], [cuffY + 0.034, 0.076, 0.082, -0.012, hx], [cuffY + 0.044, 0.07, 0.076, -0.012, hx]], 10, C.shortsTrim, { capBCol: C.shortsShade, capT: false });   // the rolled cuff
    if (boot && !(cloth && !C.roll)) g.loft([[0.238, 0.066, 0.072, -0.011, hx], [0.262, 0.069, 0.075, -0.011, hx], [0.272, 0.062, 0.068, -0.011, hx]], 10, C.bootLight, { capB: false, capTCol: C.sole });   // the boot's rim
    if (shoe && !(cloth && !C.roll)) g.loft([[0.094, 0.047, 0.051, -0.004, hx], [0.108, 0.05, 0.054, -0.004, hx], [0.116, 0.045, 0.049, -0.004, hx]], 10, C.bootLight, { capB: false, capTCol: C.sole });   // the shoe's collar
    g.det(() => { if (!cloth) g.blob(hx, 0.452, 0.052, 0.034, 0.03, 0.02, C.skin, 0, 0, 0, 7, 4); });      // kneecap
    // foot: a rounded wedge, on a sandal or in a boot
    g.part(rigid(lg.foot), 60);
    if (boot || shoe) {
      g.at(TRS(hx, 0.066, 0, PI / 2, 0, 0));
      g.loft([[-0.072, 0.03, 0.022, 0.03], [-0.052, 0.048, 0.04, 0.024], [0.0, 0.054, 0.046, 0.016], [0.06, 0.056, 0.036, 0.026], [0.12, 0.058, 0.03, 0.032], [0.165, 0.052, 0.026, 0.036], [0.19, 0.032, 0.016, 0.042]], 10, C.boot);
      g.at(TRS(hx, 0, 0));
      g.prism([[-0.05, -0.08], [0.05, -0.08], [0.064, 0.06], [0.06, 0.16], [0.034, 0.2], [-0.034, 0.2], [-0.06, 0.16], [-0.064, 0.06]], 0.0, 0.022, C.sole, C.sole);
      if (boot) g.det(() => { g.box(0.1, 0.012, 0.05, C.bootLight, 0, 0.03, 0.17, 0.25); g.box(0.012, 0.11, 0.012, C.bootLight, 0, 0.14, -0.078); });   // toe cap, pull tab
      else g.det(() => { for (let k = 0; k < 3; k++) g.box(0.07, 0.008, 0.012, C.bootLight, 0, 0.075 - k * 0.006, 0.07 + k * 0.03, -0.5); });   // laces
    } else {
      g.at(TRS(hx, 0.06, 0, PI / 2, 0, 0));          // loft axis (y) -> forward (z); loft z -> down
      g.loft([[-0.062, 0.024, 0.016, 0.03], [-0.045, 0.038, 0.03, 0.026], [0.0, 0.043, 0.036, 0.02], [0.05, 0.047, 0.027, 0.03], [0.1, 0.051, 0.019, 0.036], [0.145, 0.047, 0.014, 0.04], [0.172, 0.03, 0.009, 0.043]], 10, C.skin);
      g.at(TRS(hx, 0, 0));
      g.det(() => { for (let k = 0; k < 4; k++) g.box(0.017, 0.012, 0.02, C.skinShade, -0.03 + k * 0.02, 0.03, 0.176 - Math.abs(k - 1.5) * 0.008); });   // toes
      if (feet === 'sandal') {
        g.prism([[-0.044, -0.07], [0.044, -0.07], [0.058, 0.06], [0.054, 0.15], [0.03, 0.185], [-0.03, 0.185], [-0.054, 0.15], [-0.058, 0.06]], 0.0, 0.018, C.sole, C.sandal);
        g.box(0.112, 0.014, 0.03, C.accent, 0, 0.047, 0.075, -0.18);          // strap over the forefoot
        g.det(() => {
          g.box(0.014, 0.012, 0.11, C.accent, 0, 0.04, 0.125, 0.22);          // toe post
          g.box(0.012, 0.05, 0.012, C.accent, 0.05, 0.04, -0.03, 0.5); g.box(0.012, 0.05, 0.012, C.accent, -0.05, 0.04, -0.03, 0.5);   // heel straps
          g.box(0.105, 0.012, 0.012, C.accent, 0, 0.075, -0.066);
        });
      }
    }
    g.at(null);
    // fin: a foot pocket and a long blade
    g.part(rigid(lg.fin), 40);
    g.at(TRS(hx, 0.06, 0));
    g.prism([[-0.062, -0.075], [0.062, -0.075], [0.068, 0.17], [-0.068, 0.17]], -0.064, 0.012, C.gear);
    g.prism([[-0.06, 0.13], [0.06, 0.13], [0.1, 0.36], [0.15, 0.66], [0.05, 0.615], [0, 0.585], [-0.05, 0.615], [-0.15, 0.66], [-0.1, 0.36]], -0.058, -0.036, C.fin);
    g.box(0.028, 0.014, 0.38, C.finTrim, 0, -0.03, 0.37);
    g.det(() => { g.box(0.024, 0.012, 0.27, C.finTrim, 0.07, -0.031, 0.44, 0, 0.15, 0); g.box(0.024, 0.012, 0.27, C.finTrim, -0.07, -0.031, 0.44, 0, -0.15, 0); g.box(0.15, 0.03, 0.02, C.gear, 0, 0.0, -0.08); });
    g.at(null);
  }

  // ---- torso: a camp shirt, a striped jersey or a work vest; tucked into the belt or worn loose ----
  g.part(hinge(chest, pelvis, 1.06, 0.075), 58);
  const TP = tucked
    ? [[1.038, 0.15, 0.11, 0.004], [1.056, 0.178, 0.132, 0.005], [1.085, 0.177, 0.131, 0.005], [1.15, 0.166, 0.121, 0.006], [1.2, 0.172, 0.123, 0.007], [1.245, 0.182, 0.128, 0.009]]
    : [[0.965, 0.19, 0.143, 0.004], [1.0, 0.183, 0.137, 0.004], [1.08, 0.168, 0.124, 0.005], [1.15, 0.166, 0.121, 0.006], [1.2, 0.172, 0.123, 0.007], [1.245, 0.182, 0.128, 0.009]];
  TP.push([1.275, 0.19, 0.131, 0.01], [1.31, 0.196, 0.13, 0.009], [1.35, 0.196, 0.12, 0.005], [1.385, 0.17, 0.102, 0], [1.415, 0.125, 0.089, -0.004], [1.442, 0.08, 0.074, -0.006]);
  if (top === 'jacket') { TP[0] = [0.93, 0.198, 0.152, 0.004]; for (let i = 0; i < TP.length - 2; i++) TP[i] = [TP[i][0], TP[i][1] + 0.014, TP[i][2] + 0.014, TP[i][3]]; }   // a coat: looser and down over the hips
  const torsoAt = (y) => { let i = 0; while (i < TP.length - 2 && TP[i + 1][0] < y) i++; const a = TP[i], b = TP[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)]; };
  const hemF = (i, a) => (tucked ? (i === 1 || i === 2 ? [1 + 0.016 * Math.sin(7 * a + 0.6), i === 1 ? 0.004 * Math.sin(5 * a) : 0] : [1, 0])
    : (i === 0 ? [1 + 0.04 * Math.sin(6 * a + 0.6), 0.006 * Math.sin(3 * a)] : i === 1 ? [1 + 0.022 * Math.sin(6 * a + 0.6), 0] : i === 2 ? [1 + 0.008 * Math.sin(6 * a + 0.6), 0] : [1, 0]));
  let TS = TP, TC;
  if (top === 'jersey') {         // hoops all the way up: more rings, alternating colours
    const y0 = TP[0][0]; TS = [];
    const ys = lo ? [y0, 1.06, 1.15, 1.245, 1.31] : [y0, y0 + 0.02, 1.06, 1.105, 1.15, 1.195, 1.24, 1.285, 1.33];
    for (const y of ys) TS.push(torsoAt(y));
    TS.push(TP[TP.length - 4], TP[TP.length - 3], TP[TP.length - 2], TP[TP.length - 1]);
    TC = TS.map((r, i) => (i < ys.length - 1 ? (i % 2 ? C.stripe : C.shirt) : C.shirt));
  } else if (top === 'vest') {    // a sleeveless work vest: bare shoulders
    TC = TP.map((r) => (r[0] >= 1.385 ? C.skin : C.shirt));
  } else if (top === 'jacket') TC = TP.map((r, i) => (i === 0 ? C.shirtShade : C.shirt));   // a coat in one cloth, its hem a shade darker
  else TC = TP.map((r) => (r[0] === 1.2 ? C.stripe : C.shirt));      // camp shirt with one chest band
  g.loft(TS, 14, TC, { e: 0.9, capBCol: C.shirtShade, capT: false, f: hemF });
  g.part(rigid(chest), 40);
  if (top === 'camp') {
    g.box(0.026, 0.21, 0.012, C.trim, 0, 1.262, 0.139, -0.03);                                   // placket
    g.det(() => {
      g.box(0.062, 0.058, 0.012, C.shirtShade, 0.1, 1.305, 0.13, -0.04, 0.3, 0);                // pocket
      g.box(0.066, 0.014, 0.016, C.trim, 0.1, 1.335, 0.132, -0.04, 0.3, 0);
      g.box(0.012, 0.012, 0.008, C.buckle, 0.1, 1.322, 0.139, -0.04, 0.3, 0);
      for (const y of [1.19, 1.262, 1.33]) g.box(0.016, 0.016, 0.008, C.buckle, 0, y, 0.148 - (y - 1.19) * 0.04);   // buttons
    });
    if (C.collar) for (const s of [1, -1]) {                                                     // collar wings
      g.at(TRS(s * 0.064, 1.42, 0.072, -1.05, s * 0.5, s * -0.25));
      g.prism([[-0.048, -0.038], [0.054, -0.022], [0.032, 0.05], [-0.048, 0.022]], -0.007, 0.007, C.trim);
    }
    g.at(null);
  } else if (top === 'jacket') {
    const high = C.collar === 'high';
    g.loft([[1.395, 0.142, 0.105, -0.004], [1.43, 0.106, 0.09, -0.006], [high ? 1.5 : 1.462, high ? 0.078 : 0.088, high ? 0.074 : 0.082, -0.008]], 12, C.trim, { capB: false, capT: false });   // a turned-up collar
    g.box(0.03, 0.4, 0.012, C.trim, 0.012, 1.17, 0.162, -0.03);                                    // the front edge (or the flap over the buttons)
    g.det(() => {
      for (const y of [1.06, 1.16, 1.26, 1.35]) g.box(0.018, 0.018, 0.01, C.buckle, 0.012, y, 0.17 - (y - 1.06) * 0.03);   // buttons
      for (const s of [1, -1]) g.box(0.085, 0.07, 0.014, C.shirtShade, s * 0.1, 1.02, 0.15, 0, s * 0.32, 0);               // pockets
    });
    g.det(() => g.box(0.05, 0.03, 0.01, C.accent, 0.105, 1.3, 0.127, -0.04, 0.3, 0));           // a little stitched patch
  } else {
    g.loft([[1.378, 0.172, 0.105, 0], [1.392, 0.166, 0.102, 0]], 12, C.trim, { capB: false, capT: false, e: 0.9 });        // the vest's top edge
    g.box(0.018, 0.3, 0.012, C.trim, 0, 1.225, 0.134, -0.03);                                    // zip
    g.det(() => { for (const s of [1, -1]) { g.box(0.07, 0.06, 0.014, C.shirtShade, s * 0.092, 1.14, 0.118, 0, s * 0.3, 0); g.box(0.074, 0.016, 0.018, C.trim, s * 0.092, 1.172, 0.12, 0, s * 0.3, 0); } });   // two flapped pockets
  }
  g.det(() => {       // folds: creases where the cloth pulls at the waist and under the arms
    g.box(0.012, 0.1, 0.008, C.shirtShade, -0.108, 1.135, 0.119, 0, -0.25, 0.1); g.box(0.012, 0.085, 0.008, C.shirtShade, 0.112, 1.12, 0.117, 0, 0.25, -0.12);
    g.box(0.012, 0.12, 0.008, C.shirtShade, 0.02, 1.16, -0.123, 0, 0, 0.05); g.box(0.012, 0.09, 0.008, C.shirtShade, -0.06, 1.25, -0.122, 0, 0, -0.2);
    g.box(0.008, 0.07, 0.012, C.shirtShade, 0.176, 1.2, 0.02, 0, 0, 0.12); g.box(0.008, 0.07, 0.012, C.shirtShade, -0.176, 1.2, 0.02, 0, 0, -0.12);
  });
  // open neck
  if (top !== 'jersey' && top !== 'jacket') g.tri([-0.054, 1.424, 0.086], [0, top === 'vest' ? 1.35 : 1.325, 0.138], [0.054, 1.424, 0.086], C.skin);
  // neckerchief: a roll round the neck, a knot, and two ends that flutter
  if (C.scarf) {
    g.loft([[1.412, 0.098, 0.086, -0.002], [1.44, 0.088, 0.082, -0.004], [1.468, 0.07, 0.07, -0.006]], 10, C.accent, { capB: false, capT: false });
    g.box(0.045, 0.036, 0.03, C.accent, 0, 1.408, 0.088);
    g.part(rigid(scarf), 40);
    g.box(0.034, 0.085, 0.012, C.accent, -0.024, 1.352, 0.1, 0.1, 0, -0.32);
    g.box(0.034, 0.075, 0.012, C.accent, 0.026, 1.357, 0.099, 0.1, 0, 0.36);
  }
  // the creel's strap: over the right shoulder, across the chest and back, down to the left hip
  g.part(hinge(chest, pelvis, 1.06, 0.075), 50);
  if (!suitBare) {
    g.at(TRS(-0.012, 1.218, 0.004, 0, 0, -0.86));
    { const jw = top === 'jacket' ? 0.016 : 0; g.loft([[-0.02, 0.262 + jw, 0.146 + jw, 0.002], [0.02, 0.262 + jw, 0.146 + jw, 0.002]], 14, C.strap, { e: 0.62, capB: false, capT: false }); }
    g.det(() => { g.box(0.03, 0.052, 0.014, C.buckle, 0.05, 0, 0.147); g.box(0.016, 0.03, 0.016, C.strap, 0.05, 0, 0.149); });   // its buckle on the chest
  }
  g.at(null);

  // ---- neck ----
  g.part(rigid(neck), 60);
  g.loft([[1.39, 0.062, 0.064, -0.008], [1.47, 0.056, 0.059, -0.004], [1.53, 0.056, 0.06, 0.004]], 10, [C.skin, C.skinMid], { capB: false, capT: false });

  // ---- arms ----
  const sleeve = C.sleeve;      // 'short' | 'elbow' | 'none'
  for (const ar of [L, R]) {
    const s = ar.side, ax = s * DIM.shX;
    g.part(rigid(ar.sh));
    const dome = [[1.3, 0.068, 0.073, 0, ax + s * 0.002], [1.37, 0.063, 0.068, 0, ax], [1.403, 0.046, 0.05, 0, ax - s * 0.004], [1.418, 0.02, 0.022, 0, ax - s * 0.006]];
    const rollF = (i, a) => (i <= 1 ? [1 + 0.03 * Math.sin(4 * a + s), 0] : [1, 0]);
    if (sleeve === 'none') {      // bare shoulder
      g.loft([[1.24, 0.05, 0.053, 0, ax], [1.3, 0.057, 0.061, 0, ax + s * 0.002], [1.365, 0.056, 0.06, 0, ax], [1.4, 0.04, 0.044, 0, ax - s * 0.004], [1.414, 0.018, 0.02, 0, ax - s * 0.006]], 10, C.skin, { capB: false });
    } else if (sleeve === 'elbow' || sleeve === 'long') {   // pushed up to just above the elbow, or (long) on down to the wrist
      const band = top === 'jersey';
      g.loft([[1.092, 0.064, 0.068, 0, ax + s * 0.003], [1.13, 0.063, 0.067, 0, ax + s * 0.003], [1.19, 0.066, 0.071, 0, ax + s * 0.004], [1.245, 0.069, 0.074, 0, ax + s * 0.004], ...dome], 10,
        [C.shirt, band ? C.stripe : C.shirt, C.shirt, band ? C.stripe : C.shirt, C.shirt, C.shirt, C.shirt], { capBCol: C.shirtShade, f: rollF });
      if (sleeve === 'elbow') g.det(() => g.loft([[1.082, 0.066, 0.07, 0, ax + s * 0.003], [1.094, 0.072, 0.076, 0, ax + s * 0.003], [1.122, 0.072, 0.076, 0, ax + s * 0.003], [1.134, 0.066, 0.07, 0, ax + s * 0.003]], 10, C.trim, { capT: false, capBCol: C.shirtShade }));
    } else {                       // short and rolled
      g.loft([[1.192, 0.074, 0.079, 0, ax + s * 0.006], [1.215, 0.074, 0.079, 0, ax + s * 0.006], ...dome], 10, [C.trim, C.shirt, C.shirt, C.shirt, C.shirt], { capBCol: C.shirtShade, f: rollF });
      g.det(() => g.loft([[1.186, 0.078, 0.083, 0, ax + s * 0.006], [1.2, 0.083, 0.088, 0, ax + s * 0.006], [1.222, 0.083, 0.088, 0, ax + s * 0.006], [1.234, 0.076, 0.081, 0, ax + s * 0.005]], 10, C.trim, { capT: false, capBCol: C.shirtShade }));
    }
    g.part(hinge(ar.sh, ar.el, 1.08, 0.04), 60);
    const FA = [[0.835, 0.03, 0.034, 0, ax], [0.9, 0.036, 0.04, 0, ax], [1.0, 0.048, 0.05, 0.002, ax], [1.05, 0.045, 0.047, 0, ax], [1.08, 0.043, 0.045, -0.002, ax], [1.13, 0.047, 0.049, 0, ax], [1.25, 0.049, 0.052, 0, ax]];
    if (sleeve === 'long') {        // the sleeve down to a cuff at the wrist (a coat's is a little fuller)
      const sw = top === 'jacket' ? 0.018 : 0.011;
      g.loft(FA.map((r, i) => (i === 0 ? r : [r[0], r[1] + sw, r[2] + sw, r[3], r[4]])), 10, [C.skin, C.shirt], { capT: false });
      g.loft([[0.875, 0.04 + sw, 0.044 + sw, 0, ax], [0.885, 0.045 + sw, 0.049 + sw, 0, ax], [0.905, 0.045 + sw, 0.049 + sw, 0, ax]], 10, C.trim, { capT: false, capBCol: C.shirtShade });
    } else g.loft(FA, 10, C.skin, { capT: false });
    g.det(() => {
      g.part(rigid(ar.el), 40);
      if (s > 0) g.loft([[0.848, 0.036, 0.04, 0, ax], [0.866, 0.037, 0.041, 0, ax]], 8, C.accent, { capB: false, capT: false });   // cord bracelet
      else { g.loft([[0.85, 0.036, 0.04, 0, ax], [0.874, 0.037, 0.041, 0, ax]], 8, C.gear, { capB: false, capT: false }); g.box(0.012, 0.036, 0.036, C.gear, ax - 0.04, 0.862, 0); g.box(0.008, 0.026, 0.026, C.glint, ax - 0.046, 0.862, 0); }   // dive watch
    });
    // hand, built for the right hand and mirrored for the left: palm faces the body (+x here), fingers down, thumb forward
    g.setBase(new THREE.Matrix4().makeTranslation(ax, 0.835, 0).multiply(new THREE.Matrix4().makeScale(-s, 1, 1)));
    g.part(rigid(ar.hand), 50);
    g.loft([[-0.094, 0.0165, 0.04, 0.002], [-0.072, 0.02, 0.0435, 0.002], [-0.03, 0.02, 0.04, 0], [0.004, 0.017, 0.033, 0]], 8, C.skin, { e: 0.8 });
    g.det(() => g.blob(0.012, -0.045, 0.026, 0.014, 0.026, 0.016, C.skin, 0, 0, 0, 6, 4));     // the ball of the thumb
    const fz = [-0.031, -0.0105, 0.0105, 0.031], fl = [0.034, 0.042, 0.045, 0.039], fw = [0.0088, 0.0098, 0.01, 0.0096];
    g.part(rigid(ar.f1), 50);
    if (lo) g.box(0.026, 0.05, 0.084, C.skin, 0, -0.108, 0);
    else for (let k = 0; k < 4; k++) g.loft([[-0.136, 0.0105, fw[k] * 0.95, fz[k] * 1.02], [-0.11, 0.0112, fw[k], fz[k] * 1.01], [-0.084, 0.012, fw[k] * 1.04, fz[k]]], 6, C.skin);
    g.part(rigid(ar.f2), 50);
    if (lo) g.box(0.023, 0.042, 0.082, C.skin, 0, -0.149, 0);
    else for (let k = 0; k < 4; k++) g.loft([[-0.132 - fl[k], 0.0062, fw[k] * 0.62, fz[k] * 1.04], [-0.132 - fl[k] + 0.009, 0.0092, fw[k] * 0.88, fz[k] * 1.04], [-0.132 - fl[k] * 0.45, 0.0102, fw[k] * 0.93, fz[k] * 1.03], [-0.129, 0.0108, fw[k] * 0.97, fz[k] * 1.02]], 6, C.skin);
    g.part(rigid(ar.th), 50);
    if (lo) g.box(0.024, 0.062, 0.024, C.skin, 0.014, -0.05, 0.05, 0.75, 0, 0.25);
    else { g.at(TRS(0.013, -0.034, 0.04, -0.62, 0, 0.14)); g.loft([[-0.058, 0.0065, 0.007], [-0.047, 0.0098, 0.0105], [-0.024, 0.0112, 0.012], [0.0, 0.0125, 0.0135], [0.012, 0.01, 0.011]], 6, C.skin); }
    g.setBase(null);
  }

  // ---- head: a skull with a jaw and a chin, a calm face ----
  const HC = HEAD.C, EY = HEAD.EY, EX = HEAD.EX;
  const headRing = (u, k = 1) => {         // u = sin(latitude): [y, rx, rz, z]
    const c = Math.max(0.02, Math.sqrt(1 - u * u));
    let rx = HEAD.RX * c, rz = HEAD.RZ * c, cz = 0.002;
    if (u < 0) { const t = u * u; rx *= 1 - 0.2 * t * t - 0.06 * t; rz *= 1 - 0.1 * t; cz += 0.022 * t; }      // the jaw narrows, the chin comes forward
    else { rz *= 1 + 0.035 * u; cz -= 0.005 * u; }
    return [HC + HEAD.RY * u * k, rx * k, rz * k, cz];
  };
  const faceZ = (x, y) => { const r = headRing(clamp((y - HC) / HEAD.RY, -0.97, 0.97)); return r[3] + r[2] * Math.sqrt(Math.max(0.04, 1 - (x / r[1]) ** 2)); };
  const faceYaw = (x, y) => { const r = headRing(clamp((y - HC) / HEAD.RY, -0.97, 0.97)); return Math.atan2(x / r[1] * r[2], Math.sqrt(Math.max(0.04, 1 - (x / r[1]) ** 2)) * r[1]); };   // how far the surface has turned away at x
  g.part(rigid(head), 62);
  g.ball(0, HC, 0, 1, 1, 1, 16, 12, C.skin, { shape: (u, r) => { const h = headRing(u); r[0] = h[0]; r[1] = h[1]; r[2] = h[2]; r[3] = h[3]; } });
  for (const s of [1, -1]) {
    g.blob(s * (HEAD.RX - 0.001), EY - 0.012, -0.012, 0.014, 0.031, 0.021, C.skin, 0, s * -0.35, s * -0.1);                          // ear
    g.det(() => {
      g.blob(s * (HEAD.RX + 0.006), EY - 0.012, -0.003, 0.006, 0.02, 0.012, C.skinShade, 0, s * -0.35, s * -0.1, 6, 4);              // the hollow of the ear
    });
  }
  // nose: a bridge, a tip and the shaded plane under it
  {
    g.part(rigid(head), 80);
    const broad = F.nose === 'broad', button = F.nose === 'button';
    const ww = broad ? 0.021 : button ? 0.015 : 0.017, out = broad ? 0.028 : button ? 0.025 : 0.032, y1 = button ? EY - 0.014 : EY + 0.004, yt = EY - 0.043;
    const T = [0, y1, faceZ(0, y1) + 0.001], P = [0, yt, faceZ(0, yt) + out], B = [0, yt - 0.013, faceZ(0, yt - 0.013) + 0.002];
    const WL = [ww, yt - 0.006, faceZ(ww, yt - 0.006) + 0.004], WR = [-ww, WL[1], WL[2]];
    const SL = [ww * 0.55, y1 - 0.004, faceZ(ww * 0.55, y1 - 0.004) + 0.0005], SR = [-SL[0], SL[1], SL[2]];
    g.tri(T, P, SL, C.skin); g.tri(SL, P, WL, C.skin); g.tri(T, SR, P, C.skin); g.tri(SR, WR, P, C.skin);
    g.part(rigid(head), 30);
    g.tri(P, WR, B, C.skinShade); g.tri(P, B, WL, C.skinShade);
    g.det(() => { g.blob(0, yt + 0.001, P[2] - 0.011, ww * 0.62, 0.0095, 0.012, C.skin, 0, 0, 0, 6, 4); });     // a soft tip
  }
  g.part(rigid(head), 62);
  if (F.freckles) g.det(() => { for (const [fx, fy] of [[0.03, -0.03], [0.045, -0.022], [0.058, -0.034], [0.04, -0.042], [-0.03, -0.03], [-0.045, -0.022], [-0.058, -0.034], [-0.04, -0.042], [0.012, -0.02], [-0.012, -0.02]]) g.box(0.0055, 0.0055, 0.004, C.freckle, fx, EY + fy, faceZ(fx, EY + fy), 0, faceYaw(fx, EY + fy), 0.6); });
  if (F.beard !== 'none') {        // a short full beard round the jaw with a moustache, or just a shadow of stubble
    g.part(rigid(head), 70);
    const full = F.beard === 'full', k = full ? 1.085 : 1.016, uTop = full ? -0.2 : -0.36, uLip = full ? -0.7 : -0.74;
    const us = lo ? [-0.995, -0.7, uTop] : [-0.995, -0.88, -0.7, -0.5, uTop];
    const lim = (a) => { const fr = Math.sin(a); return fr > 0.2 ? lerp(uTop, uLip, sstep((fr - 0.2) / 0.4)) : uTop; };      // under the mouth at the front, up to the ears at the sides
    g.loft(us.map((u) => { const h = headRing(u, 1); return [h[0] - (u < -0.9 && full ? 0.012 : 0), h[1] * k, h[2] * k, h[3] + (full ? 0.004 : 0.001)]; }), 16, full ? [C.hair, C.hair, C.hair, C.hairLight] : C.stubble,
      { capT: false, f: (i, a) => { const u = us[i], ul = lim(a), fr = Math.sin(a); if (fr < -0.3) return [0.72, 0]; if (u <= ul) return [1 + (full ? 0.02 * Math.sin(9 * a) : 0), 0]; const A = headRing(u), B = headRing(ul); return [(B[1] / A[1] + B[2] / A[2]) / 2, B[0] - A[0]]; } });
    if (full) for (const s of [1, -1]) g.box(0.032, 0.012, 0.01, C.hair, s * 0.018, EY - 0.0715, faceZ(s * 0.018, EY - 0.0715) + 0.002, 0, s * 0.3, s * -0.3);
  }
  // mouth (its own bone): a relaxed closed line with soft corners, and a hint of the lower lip
  {
    const my = HEAD.MY;
    g.part(rigid(mouth), 40);
    g.box(0.038, 0.0052, 0.006, C.mouth, 0, my, faceZ(0, my) + 0.0005);
    for (const s of [1, -1]) g.box(0.013, 0.0046, 0.006, C.mouth, s * 0.0238, my + 0.001, faceZ(s * 0.0238, my) - 0.0002, 0, s * 0.42, s * 0.17);
    g.det(() => {
      g.blob(0, my - 0.0092, faceZ(0, my - 0.0092) - 0.0025, 0.0165, 0.0058, 0.005, C.lip, -0.25, 0, 0, 8, 4);
      g.box(0.017, 0.0032, 0.004, C.skinShade, 0, my - 0.0195, faceZ(0, my - 0.0195) + 0.0002, -0.3);
    });
  }
  // eyes (their own bone, at the lower lid: closing them is one scale), the iris (a bone inside it: the glance), the upper lid and lash line
  for (const s of [1, -1]) {
    const round = F.eyes === 'round', narrow = F.eyes === 'narrow';
    const ew = round ? 0.0235 : 0.026, eh = round ? 0.0215 : narrow ? 0.0165 : 0.0195, z = faceZ(s * EX, EY), yw = faceYaw(s * EX, EY) * 0.9;
    const fx = Math.sin(yw), fz2 = Math.cos(yw);       // outward direction of the lens
    const P3 = (dx, dy, d) => [s * EX + dx * fz2 + d * fx, EY + dy, z - dx * fx + d * fz2];
    g.part(rigid(eyes), 62);
    let p = P3(0, 0, -0.0045); g.blob(p[0], p[1], p[2], ew, eh, 0.008, C.eyeWhite, 0, yw, 0, 10, 6);
    g.part(rigid(iris), 62);
    p = P3(s * -0.0015, -0.0005, -0.0015); g.blob(p[0], p[1], p[2], 0.015, Math.min(0.0172, eh * 0.98), 0.0062, C.iris, 0, yw, 0, 10, 6);
    g.det(() => {
      p = P3(s * -0.0015, -0.0005, 0.0018); g.blob(p[0], p[1], p[2], 0.0082, 0.009, 0.0042, C.eye, 0, yw, 0, 8, 4);
      p = P3(0.0052 - s * 0.0015, 0.0066, 0.0048); g.blob(p[0], p[1], p[2], 0.0042, 0.0046, 0.0025, C.eyeLight, 0, yw, 0, 6, 4);
    });
    g.part(rigid(lids), 50);
    p = P3(0, eh * 1.2, -0.003); g.blob(p[0], p[1], p[2], ew * 1.1, 0.0075, 0.0095, C.lid, 0, yw, s * -0.04, 8, 4);            // the upper lid
    p = P3(s * 0.001, eh * 0.93, 0.0046); g.box(ew * 2.04, F.lashes ? 0.0058 : 0.0046, 0.005, C.lash, p[0], p[1], p[2], -0.15, yw, s * -0.05);   // the lash line
    g.det(() => { if (F.lashes) { p = P3(s * (ew + 0.002), eh * 0.93 + 0.003, 0.003); g.box(0.011, 0.005, 0.005, C.lash, p[0], p[1], p[2], 0, yw, s * 0.5); } });
    g.part(rigid(head), 50);
    g.det(() => { p = P3(0, -eh * 0.99, 0.001); g.box(ew * 1.3, 0.0026, 0.004, C.skinMid, p[0], p[1], p[2], 0.2, yw, 0); });     // the lower lid
  }
  g.part(rigid(brows), 40);
  for (const s of [1, -1]) {
    const thick = F.brows === 'thick' ? 1.35 : F.brows === 'fine' ? 0.75 : 1, arch = F.brows === 'arched' ? 1 : 0, by = HEAD.BY;
    const seg = (x, y, w, h, rz) => g.box(w, h * thick, 0.008, C.brow, s * x, y, faceZ(s * x, y) + 0.0025, -0.12, faceYaw(s * x, y), s * rz);
    seg(0.033, by + arch * 0.001, 0.027, 0.0098, 0.12 + arch * 0.14); seg(0.057, by + 0.0022 + arch * 0.003, 0.027, 0.0086, -0.05 - arch * 0.1);
    g.det(() => seg(0.076, by - 0.0015 - arch * 0.002, 0.014, 0.0064, -0.34));
  }

  // ---- hair ----
  // The scalp: a shell over the skull whose lower edge is the hairline. line(a) = hairline height (u) at angle a (PI/2 = front).
  const hairline = (uFront, uSide, uBack, peak = 0) => (a) => { const fr = Math.sin(a); return fr > 0 ? lerp(uSide, uFront, sstep((fr - 0.18) / 0.62)) - peak * Math.max(0, fr - 0.93) * 3 : lerp(uSide, uBack, sstep(-fr / 0.7)); };
  const scalp = (k, line, colTop = C.hair) => {
    const us = lo ? [-0.6, -0.2, 0.2, 0.6, 0.9, 0.998] : [-0.62, -0.38, -0.14, 0.1, 0.32, 0.52, 0.7, 0.85, 0.95, 0.998];
    g.loft(us.map((u) => headRing(u, k)), 16, us.map((u) => (u > 0.8 ? colTop : C.hair)), { capB: false,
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
  g.part(rigid(head), 66);
  if (hairStyle === 'tousle') {
    // short and tousled: a full scalp, a ring of thick locks round the sides and back, a side-swept fringe, a messy crown
    scalp(1.085, hairline(0.62, 0.02, -0.5, 0.05));
    for (let i = 0; i < 7; i++) { const az = PI * 1.5 + (i - 3) * 0.44; lock(az, 0.22 - 0.1 * Math.cos((i - 3) * 0.44), 0.25 * (i % 2 ? 1 : -1), 0.085, 0.05, 0.22, i % 2 ? C.hairMid : C.hair, 1.07); }   // the back and round to the ears
    g.part(rigid(hairB), 66);
    for (let i = 0; i < 8; i++) { const az = 0.2 + i * TAU / 8; lock(az, 0.62, 0.3 + 0.25 * Math.sin(i * 2.4), Math.sin(az) > 0.3 ? 0.062 : 0.09, 0.056, 0.3 * flat, i % 2 ? C.hair : C.hairMid, 1.08); }
    if (hatKind !== 'cap' && hatKind !== 'watch') {
    lock(PI / 2 - 0.42, 0.74, 0.75, 0.085, 0.058, 0.35 * flat, C.hairMid, 1.09); lock(PI / 2 + 0.3, 0.78, 0.85, 0.08, 0.055, 0.3 * flat, C.hair, 1.09);      // the fringe, swept to one side
    for (let i = 0; i < 5; i++) { const az = 0.9 + i * TAU / 5; lock(az, 0.9, 0.5, 0.085, 0.06, (0.35 + 0.3 * (i % 2)) * flat, i % 2 ? C.hairMid : C.hair, 1.09); }           // the crown
    lock(PI * 1.5, 0.985, 0, 0.07, 0.055, 0.75 * flat, C.hair, 1.08);
    }
  } else if (hairStyle === 'pony') {
    scalp(1.065, hairline(0.56, -0.05, -0.4), C.hairLight);
    g.setBase(OLD);
    g.blob(0.045, OC + 0.118, 0.105, 0.105, 0.04, 0.07, C.hair, -0.5, 0, -0.35, 8, 5);        // swept fringe
    g.blob(-0.075, OC + 0.105, 0.1, 0.06, 0.035, 0.06, C.hair, -0.5, 0, 0.5, 8, 5);
    if (hatKind === 'none') g.loft([[OC + 0.065, 0.168, 0.175, -0.02], [OC + 0.1, 0.162, 0.169, -0.02]], 14, C.accent, { capB: false, capT: false });   // headband
    g.blob(0, OC + 0.075, -0.168, 0.036, 0.036, 0.03, C.accent);                               // hair tie
    g.part(rigid(pony1), 66);
    g.at(TRS(0, OC + 0.075, -0.172, 0.28));
    g.loft([[-0.13, 0.05, 0.046], [-0.07, 0.058, 0.052], [-0.01, 0.04, 0.038]], 8, C.hair);
    g.part(rigid(pony2), 66);
    g.at(TRS(0, OC - 0.04, -0.207, 0.16));
    g.loft([[-0.2, 0.012, 0.012], [-0.1, 0.036, 0.032], [-0.0, 0.048, 0.044]], 8, [C.hairMid, C.hair], { capT: false });
    g.setBase(null);
  } else if (hairStyle === 'bob') {
    scalp(1.075, hairline(0.5, 0.2, 0.2), C.hairLight);
    g.setBase(OLD);
    // a curtain round the back and sides down to the jaw; at the front it tucks inside the head
    const cur = (i, a) => { const front = Math.sin(a); return [front > 0.42 ? 0.78 : 1 + (i === 0 ? 0.05 : 0.02) * Math.sin(7 * a), 0]; };
    g.loft([[OC - 0.135, 0.156, 0.16, -0.03], [OC - 0.1, 0.173, 0.178, -0.026], [OC - 0.02, 0.172, 0.178, -0.022], [OC + 0.06, 0.168, 0.174, -0.02]], 14, [C.hairLight, C.hair, C.hair], { capT: false, capBCol: C.hair, f: cur });
    g.part(rigid(hairB), 66);
    g.blob(0.02, OC + 0.1, 0.116, 0.13, 0.05, 0.05, C.hair, -0.35, 0, -0.12, 10, 5);             // a side-swept fringe
    g.setBase(null);
  } else if (hairStyle === 'curls') {
    scalp(1.05, hairline(0.5, -0.05, -0.45));
    g.setBase(OLD);
    g.part(rigid(hairB), 66);
    const puff = (x, y, z, r, c = C.hair) => g.add(new THREE.IcosahedronGeometry(r, lo ? 0 : 1), TRS(x, OC + y * (y > 0.1 ? flat : 1), z), c);
    puff(0, 0.16, 0.02, 0.1, C.hairLight); puff(0.1, 0.13, 0.05, 0.08); puff(-0.1, 0.13, 0.05, 0.08, C.hairLight); puff(0.13, 0.08, -0.05, 0.085); puff(-0.13, 0.08, -0.05, 0.085);
    puff(0.07, 0.15, -0.09, 0.09); puff(-0.07, 0.15, -0.09, 0.09); puff(0, 0.07, -0.15, 0.095); puff(0.1, 0.0, -0.12, 0.075); puff(-0.1, 0.0, -0.12, 0.075);
    puff(0.045, 0.125, 0.12, 0.062); puff(-0.05, 0.12, 0.118, 0.06); puff(0.155, 0.02, 0.0, 0.055); puff(-0.155, 0.02, 0.0, 0.055);
    g.setBase(null);
  } else {
    scalp(1.045, hairline(0.62, 0.0, -0.4, 0.05), C.hairLight);
    g.part(rigid(hairB), 66);
    for (let i = 0; i < 3; i++) lock(PI / 2 + (i - 1) * 0.5, 0.66, PI - 0.3 * (i - 1), 0.05, 0.05, 0.5 * flat, i === 1 ? C.hairMid : C.hair, 1.045);     // a short brushed-up front
  }

  // ---- headwear (fitted to the old head, mapped onto this one) ----
  g.setBase(OLD);
  const hpY = 1.725, hpZ = -0.012, rpY = hpY + 0.03, rpZ = hpZ - 0.19;      // where the hat and ribbon bones were on the old head
  if (hatKind === 'bandana') {
    // a bandana tied round the brow: the knot and two tails at the back
    g.part(rigid(hatPivot), 50);
    g.loft([[OC + 0.056, 0.164, 0.172, -0.004], [OC + 0.078, 0.167, 0.175, -0.004], [OC + 0.126, 0.158, 0.166, -0.006], [OC + 0.16, 0.12, 0.128, -0.01]], 14, [C.accent, C.accentLight, C.accent], { capB: false, capT: false });
    g.blob(0, OC + 0.08, -0.178, 0.04, 0.034, 0.03, C.accent);
    g.det(() => { for (const a of [0.5, 1.2, 1.9, 2.6]) g.box(0.016, 0.016, 0.008, C.stripe, Math.cos(a) * 0.166, OC + 0.09, Math.sin(a) * 0.174 - 0.004, 0, PI / 2 - a, 0); });   // a few dots of pattern
    g.part(rigid(ribbon), 40);
    g.at(TRS(0, rpY, rpZ, -0.5));
    g.box(0.05, 0.012, 0.17, C.accent, -0.04, -0.03, -0.07, 0.5, 0.3, 0);
    g.box(0.05, 0.012, 0.15, C.accent, 0.036, -0.02, -0.06, 0.4, -0.3, 0);
    g.at(null);
  } else if (hatKind === 'cap') {
    // a soft sailor's cap: a low crown, a band and a short peak
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hpY + 0.004, hpZ - 0.004, -0.1));
    g.loft([[-0.012, 0.166, 0.174], [0.03, 0.168, 0.176], [0.05, 0.19, 0.196], [0.085, 0.186, 0.19], [0.118, 0.13, 0.136]], 14, [C.accent, C.hat, C.hat, C.hatLight], { capB: false, capTCol: C.hatLight, f: (i, a) => (i >= 2 ? [1 + 0.03 * Math.sin(3 * a + 1), i === 2 ? 0.008 * Math.sin(2 * a) : 0] : [1, 0]) });
    g.at(TRS(0, hpY + 0.004, hpZ - 0.004, 0.16));
    g.prism([[-0.13, 0.118], [-0.075, 0.2], [0, 0.225], [0.075, 0.2], [0.13, 0.118], [0.07, 0.15], [-0.07, 0.15]].reverse(), -0.016, -0.004, C.hatEdge, C.hatEdge);
    g.det(() => g.box(0.03, 0.03, 0.012, C.buckle, 0, 0.012, 0.176));
    g.at(null);
  } else if (hatKind === 'watch') {
    // a knitted watch cap: a round crown pulled well down, the rim folded up thick
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hpY - 0.004, hpZ - 0.006, -0.12));
    g.loft([[-0.04, 0.172, 0.18], [-0.032, 0.18, 0.188], [0.022, 0.182, 0.19], [0.03, 0.172, 0.18]], 14, [C.hatEdge, C.hatEdge, C.hatEdge], { capB: false, capT: false });
    g.loft([[0.026, 0.17, 0.178], [0.07, 0.168, 0.176], [0.11, 0.14, 0.148], [0.14, 0.085, 0.09], [0.152, 0.02, 0.022]], 14, [C.hat, C.hat, C.hatLight, C.hat], { capB: false, f: (i, a) => (i >= 1 && i <= 2 ? [1 + 0.012 * Math.sin(16 * a), 0] : [1, 0]) });   // ribs
    g.at(null);
  } else if (hatKind === 'souwester') {
    // a rain hat: a low round crown and a brim that runs long and low over the back of the neck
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
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hpY + 0.014, hpZ - 0.012, -0.16));
    const brim = (i, a) => (i <= 3 ? [1 + 0.04 * Math.sin(3 * a + 0.7) + 0.025 * Math.sin(5 * a + 2), (i <= 2 ? 0.024 : 0.01) * Math.sin(2 * a + 0.4) - (i <= 2 ? 0.01 : 0)] : [1, 0]);
    g.loft([[-0.026, 0.33, 0.33], [-0.008, 0.372, 0.37], [0.004, 0.358, 0.356], [0.022, 0.262, 0.262], [0.036, 0.19, 0.192],
      [0.085, 0.182, 0.184], [0.14, 0.164, 0.166], [0.172, 0.1, 0.105]], 14,
    [C.hatEdge, C.hatEdge, C.hatLight, C.hat, C.accent, C.hat, C.hatLight], { f: brim, capBCol: C.hatEdge, capTCol: C.hatLight });
    g.box(0.06, 0.042, 0.034, C.accent, 0, 0.06, -0.186);
    g.part(rigid(ribbon), 40);
    g.at(TRS(0, rpY, rpZ, -0.12));
    g.box(0.042, 0.01, 0.25, C.accent, -0.038, -0.03, -0.13, 0.16, 0.22, 0);
    g.box(0.042, 0.01, 0.22, C.accent, 0.034, -0.026, -0.115, 0.14, -0.2, 0);
    g.at(null);
  }

  // ---- swim mask and snorkel ----
  g.setBase(null);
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

  // ---- creel (fish basket) on the left hip ----
  g.part(rigid(creel), 50);
  {
    const p = W(creel);
    g.at(TRS(p.x + 0.035, p.y, p.z - 0.055, 0, 0.5, 0));
    g.loft([[-0.2, 0.078, 0.046], [-0.16, 0.096, 0.058], [-0.02, 0.09, 0.054]], 8, C.bag, { capTCol: C.gear });
    g.det(() => { g.loft([[-0.16, 0.1, 0.062], [-0.128, 0.099, 0.061]], 8, C.bagLight, { capB: false, capT: false }); g.loft([[-0.03, 0.094, 0.058], [-0.012, 0.094, 0.058]], 8, C.bagLight, { capB: false, capT: false }); g.box(0.03, 0.04, 0.012, C.buckle, 0, -0.07, 0.06); });
    g.at(TRS(p.x + 0.05, p.y, p.z - 0.06, PI / 2, 0.3, 0));
    g.prism([[-0.022, 0.04], [0.022, 0.04], [0.05, -0.075], [0, -0.045], [-0.05, -0.075]], -0.007, 0.007, C.fish);
    g.at(null);
  }

  // ---- the mesh ----
  const geo = g.build();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.6);     // covers every pose (prone, arms out, fins)
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-2.6, -1.7, -2.6), new THREE.Vector3(2.6, 3.5, 2.6));
  return geo;
  };
  // Two levels of detail on the same skeleton: the full model, and a far one (half the segments, no small parts).
  // opts.suit: the clothes worn in the water (a bathing costume), as outfit and colour overrides of this look. Its two
  // meshes are made now, so going in the water never waits for them; setSuit(on) swaps them in (the animator does it).
  const suitPair = (o) => {
    if (!o || !o.suit) return null;
    const keep = { C, F, hairStyle, hasHat, hatKind, build };
    ({ C, F, hairStyle, hasHat, hatKind, build } = lookOf({ ...o, ...o.suit, palette: { ...(typeof o.palette === 'object' ? o.palette : PALETTES[o.palette] ?? {}), ...(o.suit.palette ?? {}) } }));
    suitBare = !!o.suit.bare;
    const pair = [makeGeo(false), makeGeo(true)];
    suitBare = false;
    ({ C, F, hairStyle, hasHat, hatKind, build } = keep);
    return pair;
  };
  let geometry = makeGeo(false), geometryFar = makeGeo(true), suitGeo = suitPair(opts), suitOn = false, far = false;
  const pickGeo = () => (suitOn && suitGeo ? suitGeo[far ? 1 : 0] : far ? geometryFar : geometry);
  const mesh = new THREE.SkinnedMesh(geometry, material());
  mesh.name = 'character'; mesh.castShadow = true; mesh.receiveShadow = false;   // shadow-map texels are bigger than a face
  mesh.boundingSphere = geometry.boundingSphere.clone(); mesh.boundingBox = geometry.boundingBox.clone();
  mesh.computeBoundingSphere = () => {}; mesh.computeBoundingBox = () => {};    // keep the fixed bounds (the default re-skins every vertex)
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  // LOD: the far model beyond about 24 m from the camera that draws the main view (rig.autoLOD = false to drive it by hand)
  function setLOD(wantFar) { wantFar = !!wantFar; if (wantFar === far) return; far = wantFar; mesh.geometry = pickGeo(); }
  function setSuit(on) { on = !!on; if (on === suitOn) return; suitOn = on; mesh.geometry = pickGeo(); }
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (!rig.autoLOD || !camera.isPerspectiveCamera || renderer.getRenderTarget()) return;
    const e = mesh.matrixWorld.elements, c = camera.matrixWorld.elements, dx = e[12] - c[12], dy = e[13] - c[13], dz = e[14] - c[14], d2 = dx * dx + dy * dy + dz * dz;
    if (!far && d2 > 26 * 26) setLOD(true); else if (far && d2 < 22 * 22) setLOD(false);
  };
  // Wet look: cloth and hair go darker and a little bluer, skin just a touch. 0 = dry, 1 = just out of the water.
  const wetState = { w: 0, sets: null };
  function setWet(w) {
    w = Math.round(clamp(w, 0, 1) * 24) / 24;
    if (w === wetState.w) return;
    wetState.w = w;
    if (!wetState.sets) {
      const sk = [C.skin, C.skinShade, C.blush, C.cheek, C.lip, C.skinMid, C.lid, C.freckle, C.stubble, C.eyeWhite, C.eyeLight, C.iris, C.eye, C.mouth].map(col);
      wetState.sets = [geometry, geometryFar, ...(suitGeo ?? [])].map((gm) => {
        const at = gm.attributes.color, base = at.array.slice(), k = new Float32Array(at.count);
        for (let i = 0; i < at.count; i++) { const r = base[i * 3], g2 = base[i * 3 + 1], b = base[i * 3 + 2]; k[i] = sk.some((c) => Math.abs(c.r - r) + Math.abs(c.g - g2) + Math.abs(c.b - b) < 0.004) ? 0.3 : 1; }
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

  // fingers: 0 = relaxed, 1 = closed round a shaft
  const gripAmt = { L: -1, R: -1 };
  function setGrip(side, amount) {
    const ar = side === 'L' ? L : R, a = clamp(amount, 0, 1);
    if (Math.abs(gripAmt[side] - a) < 1e-3) return;
    gripAmt[side] = a;
    const s = -ar.side;      // curl toward the palm
    ar.f1.rotation.z = s * lerp(0.28, 1.25, a); ar.f2.rotation.z = s * lerp(0.32, 1.45, a);
    ar.th.rotation.set(lerp(0, -0.5, a), s * lerp(0.1, 0.95, a), s * lerp(0, 0.5, a));
  }
  setGrip('L', 0); setGrip('R', 0);

  // ---- secondary motion (no allocations) ----
  const S = {
    t: 0, ph: 0, lastSpeed: 0, blinkAt: 2.6, blinkT: -1, seed: (opts.seed ?? 7) * 2654435761 >>> 0, back: 0, hang: 0, hangHold: 0,
    hatX: { x: 0, v: 0 }, hatZ: { x: 0, v: 0 }, hrX: { x: 0, v: 0 }, hrZ: { x: 0, v: 0 }, ribX: { x: 0, v: 0 }, ribY: { x: 0, v: 0 },
    t1x: { x: 0, v: 0 }, t1z: { x: 0, v: 0 }, t2x: { x: 0, v: 0 }, t2z: { x: 0, v: 0 }, bagX: { x: 0, v: 0 }, bagZ: { x: 0, v: 0 },
    scX: { x: 0, v: 0 }, scZ: { x: 0, v: 0 }, cordX: { x: 0, v: 0 }, cordZ: { x: 0, v: 0 },
    talkT: 0, talkOpen: 0, talkGoal: 0, sylT: 0, sylDur: 1,
  };
  const rand = () => { S.seed = (Math.imul(S.seed, 1664525) + 1013904223) >>> 0; return S.seed / 4294967296; };
  // squint 0..1 is for the game to set (glare, rain in the face); the rest of the expression follows the state by itself.
  // mood: a mouth and brow shape for the game to set ('' = none, else a name in MOODS); autoMood is the animator's own
  // (a gasp on surfacing, a grin with a catch, a grimace in a hard fight). talk 0..1: the mouth moves by syllables while a
  // line is on screen (townsfolk, crew, the player's own barks); tip 0..1 tips the hat back off the brow.
  const face = { blink: 1, brow: 0, gazeX: 0, gazeY: 0, squint: 0, mood: '', autoMood: '', talk: 0, talkAct: 0, breathe: 0, tip: 0 };
  const X = { sq: 0, press: 0, effort: 0, joy: 0, wet: 0, wetT: 0, wetSet: 0, sx: 1, sy: 1, dy: 0, br: 0, kn: 0 };   // gaze -1..1: the eyes glance left (+x) / up before the head follows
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
    X.sx += (M[0] - X.sx) * km; X.sy += (M[1] - X.sy) * km; X.dy += (M[2] - X.dy) * km; X.br += (M[3] - X.br) * km; X.kn += (M[4] - X.kn) * km;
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
    iris.position.x = clamp(face.gazeX, -1, 1) * 0.0055; iris.position.y = clamp(face.gazeY, -1, 1) * 0.003;
    const ov = Math.max(S.talkOpen * 2.2, brth * 1.8) * (1 - X.press);
    mouth.scale.set((1 - 0.16 * X.press + 0.1 * X.effort + 0.14 * X.joy) * X.sx * (1 - 0.12 * Math.min(1, ov)), (1 + 0.35 * X.press + 0.9 * X.effort) * (X.sy * (1 - X.press * 0.6) + X.press * 0.6) + ov, 1);
    mouth.position.y = MOUTH_Y + 0.0025 * X.joy - 0.0015 * X.effort + X.dy - 0.0012 * ov;
    // wet look: soaked in the water, then drying over about a minute and a half in the air (rig.autoWet = false to drive setWet by hand)
    if (rig.autoWet) {
      const soak = mode === 'swim' || mode === 'dive' || !!ctx?.water;
      if (wetState.w !== X.wetSet) X.wet = wetState.w;        // someone called setWet: carry on from there
      X.wet = soak ? Math.min(1, X.wet + dt * 1.5) : Math.max(0, X.wet - dt / 90);
      if ((X.wetT -= dt) <= 0 || soak) { X.wetT = 0.5; setWet(X.wet); X.wetSet = wetState.w; }
    }
    // hair: the fringe and tufts lag a little behind the head, lift at a run, drift under water
    spring(S.hrX, clamp(-accel * 0.006 - run * 0.1 + step * 0.03 + (water ? Math.sin(t * 1.3) * 0.07 - 0.06 : 0), -0.22, 0.2), 85, 9, dt);
    spring(S.hrZ, clamp(-yawRate * 0.03, -0.16, 0.16) + (water ? Math.sin(t * 0.9 + 1) * 0.05 : 0), 70, 8, dt);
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
      spring(S.ribX, clamp(speed * 0.06 + flut * run * 0.12 + accel * 0.008, -0.3, 0.6), 60, 7, dt);
      spring(S.ribY, clamp(yawRate * 0.12 + flut * 0.05 * run + Math.sin(t * 1.1) * 0.04, -0.7, 0.7), 40, 6, dt);
      ribbon.rotation.set(-S.ribX.x, S.ribY.x, 0);
    }
    // ponytail: two links that trail behind and swing out in a turn
    if (hairStyle === 'pony') {
      const lift = water ? 0.3 + Math.sin(t * 1.3) * 0.18 : clamp(speed * 0.14, 0, 0.95) + flut * run * 0.1;
      spring(S.t1x, lift + accel * 0.012 - step * 0.07, 55, 6.5, dt);
      spring(S.t1z, clamp(-yawRate * 0.16, -0.8, 0.8) + (water ? Math.sin(t * 0.9) * 0.15 : Math.sin(t * 1.4) * 0.03), 40, 6, dt);
      spring(S.t2x, S.t1x.x * 0.6 + flut * run * 0.2 + (water ? Math.sin(t * 1.6 + 1) * 0.2 : 0), 38, 5, dt);
      spring(S.t2z, S.t1z.x * 0.7, 30, 5, dt);
      pony1.rotation.set(clamp(S.t1x.x, -0.3, 1.3), 0, clamp(S.t1z.x, -1, 1));
      pony2.rotation.set(clamp(S.t2x.x, -0.6, 1.0), 0, clamp(S.t2z.x, -1, 1));
    }
    // neckerchief ends
    spring(S.scX, clamp(-speed * 0.05 - flut * run * 0.15 - accel * 0.006 - (water ? 0.3 + Math.sin(t * 1.5) * 0.15 : 0), -0.9, 0.3), 70, 8, dt);
    spring(S.scZ, clamp(yawRate * 0.08, -0.5, 0.5) + flut * run * 0.08, 50, 7, dt);
    scarf.rotation.set(S.scX.x, 0, S.scZ.x);
    // creel: bounces with each step, swings out in a turn; in the water it lies back along the body and sways with the swell
    spring(S.bagX, (water ? 0.02 + Math.sin(t * 1.2) * 0.05 : step * 0.16 * (0.5 + run)) + accel * 0.006, water ? 30 : 80, water ? 5 : 8, dt);
    spring(S.bagZ, clamp(yawRate * 0.05, -0.3, 0.3) + (water ? Math.sin(t * 0.9 + 0.6) * 0.12 : Math.cos(S.ph) * 0.05 * Math.min(1, speed)), water ? 24 : 60, water ? 4 : 8, dt);
    creel.rotation.set(clamp(S.bagX.x, -0.2, 0.6), 0, clamp(S.bagZ.x, -0.4, 0.4));
  }
  // restyle(opts): the same rig in another look (the same options as buildCharacter). Only the mesh is remade: the skeleton,
  // the pose, the animator and anything held in the hands stay as they are. About 70 ms (twice that with a suit).
  function restyle(o = {}) {
    ({ C, F, hairStyle, hasHat, hatKind, build } = lookOf(o));
    const old = [geometry, geometryFar, ...(suitGeo ?? [])];
    geometry = makeGeo(false); geometryFar = makeGeo(true); suitGeo = suitPair(o);
    mesh.geometry = pickGeo();
    for (const gm of old) gm.dispose();
    const w = wetState.w; wetState.sets = null; wetState.w = -1; setWet(w);
    Object.assign(rig, lookFields());
    hat.visible = hasHat && (!rig.inDive || hatKind === 'bandana') && !rig.hatOff;   // the animator's rule (below), so a restyle while diving does not show a hat for one frame
    return rig;
  }
  const lookFields = () => ({ outfit: { top: C.top, sleeve: C.sleeve, tuck: C.tuck, legs: C.legs, feet: C.feet, scarf: C.scarf, face: F }, hairStyle, hasHat, hatKind, palette: C, build,
    stats: { triangles: geometry.attributes.position.count / 3, trianglesFar: geometryFar.attributes.position.count / 3, meshes: 1, bones: bones.length }, geometries: [geometry, geometryFar, ...(suitGeo ?? [])] });
  const rig = { root, mesh, pelvis, chest, neck, head, hat, mask, L, R, LL, RL, hand: handTool, handL, mats: { body: material() }, bones,
    updateSecondary, setGrip, setLOD, setWet, setSuit, restyle, autoLOD: true, autoWet: true, get lod() { return far ? 1 : 0; }, get wet() { return wetState.w; }, get suit() { return suitOn && !!suitGeo; }, face, dims: DIM,
    parts: { eyes, iris, lids, mouth, brows, hatPivot, ribbon, pony1, pony2, scarf, creel, hair: hairB }, ...lookFields() };
  root.userData.rig = rig;
  return rig;
}

// A seated pose for the helm: sitting, right hand back on the tiller, left hand on the knee.
// Lower the root by about 0.42 m so the seat of the shorts rests on the thwart.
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

// ---------------------------------------------------------------------------------------------
// Animation. createAnimator(rig) -> anim
//   anim.update(dt, t, S)  poses the rig from the state S and runs rig.updateSecondary. Call it once per frame, then
//                          root.updateMatrixWorld(true) before reading rig.hand. Every field of S is optional:
//     mode      'walk' | 'crew' (same as walk) | 'swim' | 'dive' | 'helm' (seated at the tiller) | 'sails' (seated at the sheet)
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
const KEYS = ['pelvisY', 'pelvisX', 'pitch', 'twist', 'roll', 'spin', 'chX', 'chY', 'chZ', 'nkX', 'nkY', 'nkZ',
  'aLx', 'aLy', 'aLz', 'eL', 'aRx', 'aRy', 'aRz', 'eR', 'lLx', 'lLz', 'kL', 'fL', 'lRx', 'lRz', 'kR', 'fR', 'gL', 'gR'];
const WRAPS = { aLx: true, aRx: true, pitch: true };
const REST = { pelvisY: 0.86, pelvisX: 0, pitch: 0.02, twist: 0, roll: 0, spin: 0, chX: 0.03, chY: 0, chZ: 0, nkX: -0.03, nkY: 0, nkZ: 0,
  aLx: 0.02, aLy: 0, aLz: 0.15, eL: -0.2, aRx: 0.02, aRy: 0, aRz: -0.15, eR: -0.2, lLx: 0, lLz: 0.03, kL: 0.06, fL: -0.02, lRx: 0, lRz: -0.03, kR: 0.06, fR: -0.02, gL: 0, gR: 0 };
const mk = (o) => Object.assign({}, REST, o);
// feet stay under the hips while the knees bend by k
const crouch = (k, o = {}) => mk({ pelvisY: 0.06 + 0.8 * Math.cos(k / 2), lLx: -k / 2, lRx: -k / 2, kL: k, kR: k, fL: -k / 2, fR: -k / 2, ...o });
const SEAT = mk({ pelvisY: 0.84, pitch: -0.1, chX: 0.14, nkX: -0.04, lLx: -1.42, lRx: -1.42, lLz: 0.14, lRz: -0.14, kL: 1.45, kR: 1.45, fL: 0, fR: 0,
  aLx: -0.3, aLz: 0.1, eL: -0.95, aRx: 0.7, aRz: -0.32, eR: -0.4, gR: 1 });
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
const TREAD_Y = -0.43;      // treading water: the hips this far below the swimmer's root (which rides 0.1 m under the surface), so the chin clears the water
const DUCK_AUTO = 0.55;     // s: the length of a duck-dive (player.js DUCK_TIME), for other players
/** Fin rhythm under water at a cruise: kick, kick, glide. 0 while kicking, up to 1 in the middle of the glide (one glide every two kick cycles). */
export function finRest(ph) { const u = ph / (4 * Math.PI), x = (u - Math.floor(u) - 0.84) / 0.18; return x > -1 && x < 1 ? (1 - x * x) * (1 - x * x) : 0; }
const T_HOP = [0, 0.14, 0.46, 0.76, 0.9, 1], T_DIVE = [0, 0.16, 0.42, 1], T_CLIMB = [0, 0.16, 0.36, 0.58, 0.8, 1];
const ROD_PITCH = [0.95, 0.95, 0.5, 0.62, 0.62, 0.6, 0.6, 1.3, 0.9];
// Mouth and brow shapes (rig.face.mood / autoMood): [mouth width, mouth height, mouth up (m), brows up, brows knit]
export const MOODS = {
  '': [1, 1, 0, 0, 0], smile: [1.12, 1, 0.0018, 0.25, 0], grin: [1.3, 1.9, 0.0015, 0.45, 0], laugh: [1.25, 2.6, 0.0005, 0.6, 0],
  gasp: [0.78, 3.0, -0.002, 0.75, 0], O: [0.7, 2.6, -0.0015, 0.3, 0], shout: [1.15, 2.8, -0.002, -0.3, 0.8],
  frown: [0.9, 0.8, -0.0022, -0.35, 0.7], grimace: [1.35, 0.7, -0.0005, -0.5, 0.9], worry: [0.92, 1, -0.0012, 0.4, 0.6],
};
// The weather the characters feel (rain wets them and hunches them, a storm has them hold their hats). index.html hands the
// weather over once; a caller can also give S.rain / S.storm / S.wind per character (and S.sheltered under a roof).
const ENV = { weather: null };
// the sole's pitch through a walking step (+ = toe down) at s = sin, c = cos of the leg's phase (c > 0: the swing)
const sole = (s, c) => (c > 0 ? -0.05 - 0.2 * Math.max(0, s) + 0.95 * Math.max(0, -s) ** 3 : -0.25 * sstep((s - 0.6) / 0.4) + 0.9 * Math.max(0, (-s - 0.2) / 0.8) ** 1.5);
// the idle bank and the one-shot reactions: seconds each
const FID_DUR = { stretch: 2.8, sky: 2.6, shade: 2.8, look: 2.0, hat: 1.7, knife: 2.0, neck: 2.2, rub: 2.6, wipe: 1.5, cheer: 1.7, shake: 1.3, dust: 1.6 };
const FID_LIST = [];
export function setCharacterWeather(w) { ENV.weather = w ?? null; }

export function createAnimator(rig) {
  const P = mk({}), cur = mk({}), CR = mk({}), BR = mk({}), XF = mk({}), D = rig.dims;
  const st = { ph: 0, mb: 0, air: 0, wade: 0, accF: 0, lastHs: 0, landT: 9, landAmp: 0, wasGround: true, lastVy: 0, shift: 0, shiftT: 0,
    lookY: 0, lookX: 0, lookTY: 0, lookTX: 0, lookAt: 1.5, world: 0, shiftGoal: 0.7, seed: 0x9e3779b9, clip: '', blendT: 0, snap: true, whipT: 9, lastRod: 0, haul: 0, breath: 0,
    wL: 0, wR: 0, eLik: 0, eRik: 0, aimR: 0, aimL: 0, rodPitch: 0.95, knock: 0, wet: 0,
    stroke: 0, cw: 0, spr: 0, kick: 0, airD: 0, xf: 0, xfDur: 0,     // swimming (agent F)
    wvP: 0, wvR: 0, duckK: 0, duckU: 0, duckAuto: 0, wasSwim: false, asc: 0, shal: 0,   // the swimming overhaul (Phase 5)
    turnPh: 0, stopT: 9, stopAmp: 0, peakHs: 0, runT: 0, tired: 0, rain: 0, storm: 0, wind: 0, night: 0, deck: 0, deckRoll: 0, deckTilt: 0,   // Phase 9 (charanim)
    fid: '', fidU: 0, fidDur: 1, fidW: 0, fidReact: false, fidSide: 1, fidL: new THREE.Vector3(), fidLW: 0, fidNext: 6, stillT: 0, mood: '', brim: 0,
    sitting: false, sitW: 0, sitSlump: 0, actRaw: null, actName: '', actKind: '', actT: 0, actOff: 0, gestT: 0, gestL: 0, gestR: 0, gL2: 0, gR2: 0, wasClimb: false, breathe: 0 };
  const AH = { wL: 0, wR: 0 }, fp = createFootPlant(rig);
  const tL = new THREE.Vector3(0.16, 0, 0.28), tR = new THREE.Vector3(-0.16, 0, 0.28), gL = new THREE.Vector3(), gR = new THREE.Vector3();
  const qFK = new THREE.Quaternion(), qIK = new THREE.Quaternion(), qP = new THREE.Quaternion(), mB = new THREE.Matrix4();
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), vx = new THREE.Vector3(), dirL = new THREE.Vector3();
  const ZAX = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(0, 0, 0, 'ZXY'), secCtx = { t: 0, speed: 0, mode: 'walk', water: false, yawRate: 0 };
  const rnd = () => { st.seed = (Math.imul(st.seed, 1664525) + 1013904223) >>> 0; return st.seed / 4294967296; };
  st.seed = (st.seed ^ Math.imul((rig.bones?.length ?? 0) + Math.round((rig.root.id ?? 0) * 7919), 2654435761)) >>> 0;   // each person a little different
  st.sitSlump = rnd(); st.actOff = rnd() * 40; st.fidNext = 5 + rnd() * 6;
  const anim = { state: 'idle', cur, target: P, st, rig, update, snap() { st.snap = true; }, react, feet: fp };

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
    st.mb += ((hs > 0.2 ? 1 : 0) - st.mb) * damp(10, dt);
    // the stride follows the distance covered, so feet never skate; a long, soft walking stride (a walk that reads as about
    // 2 m/s at the game's 3.3), a run's stride at a run
    const stride = lerp(1.6, 2.8, A) * (1 - 0.3 * wd);
    st.ph += hs * dt * TAU / stride;
    const mb = st.mb, idle = 1 - mb, sw = Math.sin(st.ph), cw = Math.cos(st.ph), br = Math.sin(st.breath), br2 = Math.sin(st.breath - 0.9);
    const tired = st.tired, walk = 1 - run;
    setP(REST);
    const amp = (0.41 + 0.5 * A) * mb, fwd = (0.22 * wd + 0.08 * run) * mb;
    P.lLx = -sw * amp - fwd; P.lRx = sw * amp - fwd;
    const lift = 0.5 + 0.55 * A + 0.75 * wd + 0.3 * run, kl0 = Math.max(0, cw), kr0 = Math.max(0, -cw), kl = kl0 * lerp(kl0, 1, run), kr = kr0 * lerp(kr0, 1, run), load = 0.16 * walk;   // (a walk bends the knee late in the swing, not with the thigh still back)
    // swing: the knee lifts; stance: it gives a little as the weight comes on; a run: the heel kicks up behind
    P.kL = 0.07 + mb * (kl * lift + (0.1 + load * Math.max(0, sw)) * (1 - kl) + run * 0.55 * Math.max(0, -sw));
    P.kR = 0.07 + mb * (kr * lift + (0.1 + load * Math.max(0, -sw)) * (1 - kr) + run * 0.55 * Math.max(0, sw));
    // the sole's pitch through a walking step (+ = toe down): toe up at the heel strike, flat in the stance, rolling off the
    // toe, and about level coming through (never toes-down while passing); a run keeps its push off the toes
    const fWL = sole(sw, cw) - P.lLx - P.kL, fWR = sole(-sw, -cw) - P.lRx - P.kR;
    const fRL = -P.kL * 0.42 + mb * (0.4 * Math.max(0, -sw) - 0.22 * Math.max(0, sw) * (1 - kl));
    const fRR = -P.kR * 0.42 + mb * (0.4 * Math.max(0, sw) - 0.22 * Math.max(0, -sw) * (1 - kr));
    P.fL = idle * -P.kL * 0.42 + mb * lerp(fWL, fRL, run); P.fR = idle * -P.kR * 0.42 + mb * lerp(fWR, fRR, run);
    // for the foot planting: which foot is on the ground by the walk's phase, and how far its heel is up (a run is left alone)
    const plantW = mb * (1 - run);
    fp.stance[0] = idle + plantW * clamp(0.5 - cw * 3, 0, 1); fp.stance[1] = idle + plantW * clamp(0.5 + cw * 3, 0, 1);
    fp.heel[0] = plantW * 0.15 * Math.sin(Math.max(0, sole(sw, cw))); fp.heel[1] = plantW * 0.15 * Math.sin(Math.max(0, sole(-sw, -cw)));
    // hips: up over the standing leg in a walk (and a touch lower overall), a bounce in a run; weight over the standing foot
    P.pelvisY = 0.86 - mb * lerp(0.05 * sw * sw + 0.012, 0.05 * cw * cw * (1 + A), run) - 0.015 * A * mb - 0.006 * idle * (0.5 + 0.5 * br) * (1 + 2 * tired);
    P.pelvisX = -cw * 0.024 * mb * (1 - 0.6 * run);
    P.roll = -cw * 0.04 * mb * (1 - 0.4 * run);
    P.chZ = cw * 0.035 * mb;
    P.twist = -sw * (0.1 + 0.06 * A) * mb; P.chY = sw * (0.26 + 0.2 * A) * mb;           // shoulders counter the hips
    const armA = amp * lerp(0.95, 1.2, run) * (1 - 0.35 * wd);
    P.aLx = sw * armA - 0.3 * wd * mb; P.aRx = -sw * armA - 0.3 * wd * mb;
    P.eL = -(0.2 + mb * (0.3 * Math.max(0, -sw) + run * 1.25) + 0.65 * wd); P.eR = -(0.2 + mb * (0.3 * Math.max(0, sw) + run * 1.25) + 0.65 * wd);
    P.aLz = 0.15 + 0.5 * wd + 0.012 * br * idle + 0.05 * run * mb; P.aRz = -P.aLz;      // arms out for balance in the water
    // a run leans well into it; starting off leans forward, pulling up leans back
    P.pitch = 0.02 + (0.05 + 0.17 * A + 0.12 * run) * mb + clamp(st.accF * 0.012, -0.16, 0.14) + (S.slope ?? 0) * 0.12 * mb + 0.08 * wd * mb;
    P.chX = 0.03 + 0.07 * A * mb + (0.02 + 0.05 * tired) * br * (idle + 0.6 * run);
    const yr = S.yawRate ?? 0, lean = clamp(-yr * 0.042 * (0.25 + A), -0.26, 0.26);            // bank into turns, the head stays level and looks in
    P.roll += lean; P.chZ += lean * 0.5; P.nkZ = -lean * 0.9; P.nkY = clamp(yr * 0.06, -0.4, 0.4) * mb;
    P.twist += clamp(yr * 0.05, -0.3, 0.3) * mb * (1 - 0.5 * run);                        // the hips lead into a turn
    P.nkX = -P.pitch * 0.6 - 0.03;
    // turning on the spot: small steps round instead of spinning on the soles
    const spot = idle * sstep((Math.abs(yr) - 1.2) / 1.5);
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
    // in the air: reach up on the way up, arms out and legs feeling for the ground on the way down
    if (st.air > 0.01) {
      const a = st.air, up = clamp((S.vy ?? 0) / 3, -1, 1) * 0.5 + 0.5, L = (k, v) => towardK(k, v, a);
      L('aLx', lerp(-0.25, -2.5, up)); L('aRx', lerp(-0.35, -2.3, up)); L('aLz', lerp(1.25, 0.55, up)); L('aRz', -lerp(1.2, 0.5, up)); L('eL', lerp(-0.35, -0.6, up)); L('eR', lerp(-0.35, -0.6, up));
      L('lLx', lerp(-0.3, -0.85, up)); L('kL', lerp(0.4, 1.2, up)); L('lRx', lerp(0.08, -0.1, up)); L('kR', lerp(0.25, 0.75, up)); L('fL', 0.3); L('fR', 0.45);
      L('pitch', lerp(0.02, 0.1, up)); L('pelvisY', 0.86); L('nkX', lerp(0.15, -0.15, up));
    }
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
    if (st.rain > 0.3) list.push('wipe', 'wipe', rig.hasHat ? 'hat' : 'look', 'sky');
    else if (st.night > 0.6) list.push('rub', 'sky', 'look', 'neck', 'stretch');
    else { list.push('stretch', 'sky', 'look', 'neck', 'knife'); if (day) list.push('shade'); if (rig.hasHat) list.push('hat'); }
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
      if (k === 'shade') { st.fidLW = e; st.fidL.set(0.04, 0.6, 0.16); P.nkY += 0.45 * side * e; P.nkX -= 0.1 * e; P.chY += 0.15 * side * e; }
      else { P.nkY += 1.0 * side * e; P.chY += 0.4 * side * e; P.twist += 0.1 * side * e; }
    } else if (k === 'hat') {                       // the hand to the brim, setting the hat straight
      st.fidLW = e; st.fidL.set(0.11, 0.62 + 0.015 * Math.sin(u * 14), 0.15); P.nkX += 0.08 * e; rig.face.tip = Math.max(rig.face.tip, 0.35 * Math.sin(u * PI) * e);
    } else if (k === 'knife') { st.fidLW = e; st.fidL.set(0.12, -0.2, 0.13); P.nkX += 0.5 * e; P.nkY += 0.25 * e; P.chX += 0.08 * e; }
    else if (k === 'neck') { st.fidLW = e; st.fidL.set(0.02, 0.38, -0.04); P.nkZ += 0.3 * Math.sin(u * TAU * 1.5) * e; P.nkX -= 0.12 * e; }
    else if (k === 'rub') {                         // cold: arms across, rubbing the upper arms
      const r = Math.sin(t * 9) * 0.15;
      tw('aLx', -0.75 + r); tw('aRx', -0.75 - r); tw('aLz', -0.05); tw('aRz', 0.05); tw('eL', -2.05); tw('eR', -2.05); tw('aLy', 0.6); tw('aRy', -0.6);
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
    return 'sit';
  }

  // ---- swimming (agent F, Phase 4) ----
  // S.stroke (player.js): 0 none, 1 breaststroke, 2 crawl or fin kick, 3 sprint; without it (other players) the stroke
  // follows the speed. S.glide 0..1: moving without stroking (streamlined). S.duck 0..1: how far through a duck-dive.
  // S.gasp 1..0: just surfaced. S.plunge 0..1: under for a moment after a jump in, S.header: it was head first.
  // Every pull and kick here lines up with the thrust pulses in player.js (strokePulse): crawl pushes as each arm passes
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
    const climb = Math.atan2(vy, Math.max(0.6, hs)), kk = st.kick * (1 - glide) * (stroke === 2 ? 1 - 0.85 * finRest(ph) : 1), kick = lerp(0.12, 0.62, kk), sK = Math.sin(ph), spr = st.spr;
    P.pitch = PI / 2 - clamp(climb, -1.2, 1.2) * lerp(0.4, 1, mb);
    P.pelvisY = -0.1; P.chX = -0.06 - sK * 0.08 * kk; P.twist = sK * 0.07 * kk;
    // the spine flexes with the kick: the hips rise and fall a little behind the legs, the chest and head stay on the line
    const flex = Math.sin(ph + 0.7) * kk;
    P.pitch += 0.07 * flex; P.chX -= 0.05 * flex;
    P.lLx = sK * kick; P.lRx = -P.lLx; P.lLz = 0.05; P.lRz = -0.05;
    P.kL = 0.12 + 0.36 * kick * (1 + Math.sin(ph + 1.2)); P.kR = 0.12 + 0.36 * kick * (1 - Math.sin(ph + 1.2));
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
    } else if (pull > 0.01) {   // one hand for the tiller, the other trims the sheet
      P.aLx = -1.05 + 0.3 * h; P.aLz = 0.05; P.eL = -1.0 - 0.45 * h; P.gL = 1;
    }
    if (!sails && S.tiller) {     // the tiller is low beside the hip: lean over it so the straight arm reaches
      const sd = (S.tillerSide ?? -1) > 0 ? 1 : -1, ln = S.tillerLean ?? 0.26;
      P.chZ += -sd * ln; P.chX += 0.1; P.nkZ = sd * ln * 0.85; P.roll += -sd * 0.05;
    }
    if (!sails && (S.tillerSide ?? -1) > 0) {    // the tiller is on the left: mirror the arms
      let a = P.aLx; P.aLx = P.aRx; P.aRx = a; a = P.eL; P.eL = P.eR; P.eR = a; a = P.aLz; P.aLz = -P.aRz; P.aRz = -a; a = P.gL; P.gL = P.gR; P.gR = a;
    }
    return sails ? 'sails' : 'helm';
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
      else if (kd === 'saw') { gR.set(-0.12, -0.12, 0.3 + 0.17 * s(tt * 5)); gL.set(0.2, -0.24, 0.42); P.gR = 1; P.gL = 0.5; legs(0.35, 0.3, 0.2, 0.2, 0.28, 0.05); P.chX += 0.1; P.nkX += 0.35; P.chY += 0.06 * s(tt * 5); }
      else if (kd === 'sweep') { const sx = 0.18 * s(tt * 2.6); gR.set(-0.04 + sx, -0.22, 0.27); gL.set(0.02 + sx * 0.6, 0.12, 0.21); P.gL = P.gR = 1; P.chY += 0.25 * s(tt * 2.6); legs(0.12, 0.15, 0.05, 0.15, 0.18, 0.03); P.nkX += 0.2; }
      else if (kd === 'roll') { const p = 0.05 * s(tt * 3); gL.set(0.16, -0.24, 0.44 + p); gR.set(-0.16, -0.24, 0.44 + p); P.gL = P.gR = 0.3; legs(0.45, 0.55, 0.05, 0.6, 0.45, 0.1); P.nkX -= 0.2; }
      else if (kd === 'hammer') { const h = Math.pow(Math.max(0, s(tt * 3.4)), 0.6); gR.set(-0.1, -0.04 + 0.32 * h, 0.36 - 0.06 * h); gL.set(0.12, -0.13, 0.4); P.gR = 1; P.gL = 0.6; legs(0.15, 0.15, 0.05, 0.12, 0.2, 0.02); P.nkX += 0.35; }
      else if (kd === 'lamp') { const w2 = 0.02 * s(tt * 1.4); gR.set(-0.04, 0.62 + w2, 0.32); gL.set(0.02, 0.38 + w2, 0.32); P.gL = P.gR = 1; P.nkX -= 0.45; P.chX -= 0.08; }
      else if (kd === 'scrub') { const q = tt * 4; gL.set(0.12 + 0.06 * c(q), -0.42, 0.42 + 0.06 * s(q)); gR.set(-0.12 + 0.06 * c(q + 2), -0.42, 0.42 + 0.06 * s(q + 2)); P.gL = P.gR = 0.8; legs(0.5, 0.95, 0.2, 1.1, 0.55, 0.2); P.nkX += 0.1; }
      else if (kd === 'dig') { const h = Math.max(0, s(tt * 2.2)); gR.set(-0.05, 0.02 + 0.26 * h, 0.3 - 0.05 * h); gL.set(0.04, 0.24 + 0.18 * h, 0.3); P.gL = P.gR = 1; legs(0.3, 0.3, 0.1, 0.25, 0.25 + 0.1 * (1 - h), 0.05); P.nkX += 0.3; }
      else { gL.set(0.13, -0.16, 0.36); gR.set(-0.04, -0.12 + 0.03 * s(tt * 6), 0.38 + 0.05 * c(tt * 6)); P.gL = 0.9; P.gR = 1; P.pitch += 0.14 * (standing ? 1 : 0); P.nkX += 0.4; }   // 'gut' and any other bench work
      AH.wL = AH.wR = 1;
      return 'work';
    }
    return '';
  }

  // ---- actions: the spear and the rod take the arms (and some of the body) over ----
  // Hand targets are in chest space: x to the character's left, y up the spine, z out of the chest.
  function actions(dt, t, S, base) {
    const tool = S.tool, water = S.mode === 'swim' || S.mode === 'dive', seated = S.mode === 'helm' || S.mode === 'sails';
    let wantL = 0, wantR = 0, act = '', brow = 0, lid = 1, world = 0;   // world: bit 1 = gL, bit 2 = gR are world points
    const c = S.charge ?? 0, thr = S.throwT ?? 0;
    if (S.transit) {
      if (S.transit.kind === 'climb' && S.transit.edge) {     // hands on the edge while the body comes up past them
        const u = S.transit.u, w = sstep((u - 0.04) / 0.14) * (1 - sstep((u - 0.6) / 0.16));
        if (w > 0) {
          gL.copy(S.transit.edge); gR.copy(S.transit.edge); wantL = wantR = w; world = 3;
        }
      }
    } else if (seated) {
      if (S.mode === 'helm' && S.tiller) { if ((S.tillerSide ?? -1) > 0) { gL.copy(S.tiller); wantL = 1; world = 1; } else { gR.copy(S.tiller); wantR = 1; world = 2; } }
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
      else gR.set(-0.24, 0.03 + 0.015 * Math.sin(st.ph * 2) * st.mb, 0.24 - 0.05 * Math.sin(st.ph) * st.mb);   // in one hand, forward and down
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
          gR.set(lerp(-0.2, -0.31, c), lerp(0.3, 0.54, c), lerp(0.22, -0.24, c) + (c >= 1 ? Math.sin(t * 40) * 0.006 : 0));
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
        gR.set(-0.255, 0.02 + 0.015 * Math.sin(st.ph * 2) * st.mb, 0.2 - 0.07 * Math.sin(st.ph) * st.mb); wantR = base === 'air' ? 0.3 * (1 - st.airD) : 1;   // (a header: both arms go ahead, the reach lets go)
      }
    } else if (tool === 'rod' && !water) {
      const rs = S.rod ?? 0, pw = S.rodPower ?? 0, T = clamp(S.rodT ?? 0, 0, 1.2), run = S.rodRun ?? 0;
      if (rs !== st.lastRod) { if (rs === 2) st.whipT = 0; st.lastRod = rs; }
      st.whipT += dt;
      P.gR = 1; wantR = 1;
      let two = 0, reel = 0;
      gR.set(-0.17, 0.01, 0.31);     // at rest: the reel hand out in front of the shirt, not in it
      if (rs === 1) {            // wind-up: the rod goes back over the shoulder, the weight onto the back foot
        gR.set(lerp(-0.15, -0.2, pw), lerp(0.03, 0.47, pw), lerp(0.27, 0.02, pw)); two = pw;
        P.chX += -0.2 * pw; P.chY += -0.3 * pw; P.pitch += -0.06 * pw; P.lLx -= 0.14 * pw; P.lRx += 0.12 * pw; P.kR += 0.22 * pw; P.nkX += 0.1 * pw;
        act = 'cast'; brow = -0.4 * pw;
      } else if (rs === 2) {     // the release: both arms snap the rod forward, then follow through
        const u = clamp(st.whipT / 0.3, 0, 1), e = sstep(u / 0.4), back = sstep((u - 0.5) / 0.5);
        gR.set(-0.16, lerp(0.47, 0.2, e) - 0.06 * back, lerp(0.02, 0.5, e) - 0.14 * back); two = 1 - back;
        P.chX += lerp(-0.2, 0.32, e) * (1 - 0.6 * back); P.chY += lerp(-0.3, 0.2, e) * (1 - back); P.pitch += 0.1 * e * (1 - back);
        P.lLx -= 0.2 * e * (1 - back); P.kL += 0.25 * e * (1 - back); P.lRx += 0.18 * e * (1 - back);
        act = 'cast'; brow = -0.5;
      } else if (rs === 3 || rs === 4) { gR.set(-0.17, 0.05, 0.32); two = 0.0; act = rs === 3 ? 'cast' : 'wait'; }
      else if (rs === 5) { gR.set(-0.15, 0.1 + Math.sin(t * 38) * 0.008, 0.3); two = 1; P.chX += -0.06; act = 'bite'; brow = 1; }
      else if (rs === 6) {       // the fight: braced, leaning back against the line; a run drags the arms out; the other hand reels
        const drag = run === 2 ? 1 : run === 1 ? 0.4 : 0;
        gR.set(-0.14, 0.12 - 0.04 * drag, 0.3 + 0.1 * drag + Math.sin(t * 17) * 0.006 * T); reel = 1; two = 1;
        const k = 0.45 + 0.25 * T;
        P.kL += k; P.kR += k * 0.8; P.lLx -= k / 2 + 0.12; P.lRx -= k * 0.4 - 0.14; P.fL -= k / 2 - 0.1; P.fR -= k * 0.4; P.pelvisY -= 0.8 * (1 - Math.cos(k / 2));
        P.lLz += 0.08; P.lRz -= 0.1;
        P.chX += -0.12 - 0.14 * T + 0.22 * drag; P.pitch += -0.08 * T + 0.08 * drag; P.chY += -0.15; P.nkX += 0.08;
        act = 'reel'; brow = -0.5 - 0.4 * T; lid = 0.85;
      } else if (rs === 7) {     // the catch held up at arm's length beside the head in the left hand, the rod low in the right; a look at it, a grin
        gR.set(-0.24, -0.02, 0.24); two = 0; gL.set(0.4, 0.5 + 0.012 * Math.sin(t * 9), 0.3); wantL = 1; P.gL = 1;
        P.chX -= 0.08; P.chY += 0.12; P.nkY += 0.55; P.nkX -= 0.12; P.nkZ += 0.08; act = 'landed'; brow = 1; rig.face.tip = 1; st.mood = 'grin';
      }
      else if (rs === 8) { gR.set(-0.15, 0.08, 0.29); reel = 1; two = 1; act = 'reel'; }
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
    // the free left hand: an idle from the bank (to the brim, the knife, the brow), or holding the hat on in a blow
    if (wantL === 0 && !water && !seated && !S.transit) {
      if (st.fidLW > 0.01) { gL.copy(st.fidL); wantL = st.fidLW; P.gL = 0.3; }
      else if (st.brim > 0.01) { gL.set(0.11, 0.62, 0.15); wantL = st.brim; P.gL = 0.6; }
    }
    rig.face.brow += (brow - rig.face.brow) * damp(10, dt); rig.face.blink += (lid - rig.face.blink) * damp(10, dt);
    st.wL += (wantL - st.wL) * damp(wantL > st.wL ? 14 : 9, dt); st.wR += (wantR - st.wR) * damp(wantR > st.wR ? 14 : st.airD > 0.01 ? 30 : 9, dt);   // (a header: the reach lets go at once, before the arms are overhead)
    if (st.snap) { st.wL = wantL; st.wR = wantR; }
    st.world = world;
    if (wantL > 0 && !(world & 1)) { if (st.wL < 0.05 || st.snap) tL.copy(gL); else tL.lerp(gL, damp(22, dt)); }
    if (wantR > 0 && !(world & 2)) { if (st.wR < 0.05 || st.snap) tR.copy(gR); else tR.lerp(gR, damp(22, dt)); }
    return act;
  }

  // two-bone reach: the shoulder (child of the chest) and the elbow put the wrist on target T (chest space), blended by w
  function reach(ar, T, w) {
    if (w < 0.004) return;
    const s = ar.side, l1 = D.upper, l2 = D.fore + 0.07;      // to the grip in the palm
    v0.set(T.x - s * D.shX, T.y - D.shY, T.z);
    let d = v0.length(); if (d < 1e-4) return;
    v0.divideScalar(d); d = clamp(d, 0.1, l1 + l2 - 0.004);
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const bend = PI - Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    v1.set(s * 0.55, -0.8, -0.3);                           // the elbow points down, out and a little back
    v1.addScaledVector(v0, -v1.dot(v0)); if (v1.lengthSq() < 1e-6) v1.set(s, 0, 0); v1.normalize();
    v2.copy(v0).multiplyScalar(cosA).addScaledVector(v1, sinA);          // along the upper arm
    v3.copy(v1).multiplyScalar(-cosA).addScaledVector(v0, sinA);         // the way the elbow folds (bone z)
    vx.crossVectors(v2, v3).negate();                                    // bone x = y cross z with y = -upper
    mB.makeBasis(vx, v2.negate(), v3); qIK.setFromRotationMatrix(mB);
    ar.sh.quaternion.slerp(qIK, w);
    ar.el.rotation.x += (-bend - ar.el.rotation.x) * w;
  }
  // turn the wrist so a shaft along `dir` (world) lies along the hand's z axis
  function aimWrist(ar, dir, w) {
    if (w < 0.004) { ar.hand.quaternion.identity(); return; }
    ar.el.updateWorldMatrix(true, false);
    ar.el.getWorldQuaternion(qP).invert(); v0.copy(dir).applyQuaternion(qP).normalize();
    if (v0.z < 0) v0.negate();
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
    const climbing = !!S.transit && S.transit.kind === 'climb';
    if (st.wasClimb && !S.transit && !water) react('shake');
    st.wasClimb = climbing;
    // the idle bank: standing still for a while, something from the bank (see context and pickFidget)
    const still = !water && !S.transit && mode !== 'helm' && mode !== 'sails' && hs < 0.25 && grounded && !S.act && !(S.seat > 0) && (S.charge ?? 0) < 0.02 &&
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
    const blow = rig.hasHat && rig.hat.visible && rig.hatKind !== 'bandana' && !water && !S.transit && mode !== 'helm' && mode !== 'sails' && (st.storm > 0.45 || st.wind > 12);
    st.brim += ((blow ? 1 : 0) - st.brim) * damp(4, dt);
    st.mood = ''; st.breathe = 0; st.fidLW = 0; rig.face.tip = 0; rig.face.talkAct = 0;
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
    if (water || (S.transit && S.transit.kind === 'climb')) st.wet = Math.min(1, st.wet + dt * 3);
    else if (st.rain > 0.05 && st.wet < rainCap) st.wet = Math.min(rainCap, st.wet + dt * st.rain / 45);
    else st.wet = Math.max(st.wet - dt / (st.rain > 0.05 ? 90 : 40), Math.min(st.wet, 0));
    rig.setWet(st.wet);

    let base;
    st.sitting = !S.transit && !water && mode !== 'helm' && mode !== 'sails' && S.seat > 0;
    if (S.transit) base = transit(dt, t, S);
    else if (mode === 'helm' || mode === 'sails') base = seat(dt, t, S);
    else if (water) base = swim(dt, t, S, hs);
    else if (st.sitting) base = sit(dt, t, S);
    else base = ground(dt, t, S, hs);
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
    if (st.blendT > 0) st.blendT -= dt;
    const kk = st.snap ? 1 : damp(st.blendT > 0 ? 8 : water ? 14 : S.transit ? 26 : 22, dt);
    const xs = st.xfDur > 0 && !st.snap ? sstep((st.xf += dt) / st.xfDur) : -1;
    if (xs >= 1 || st.snap) st.xfDur = 0;
    for (let i = 0; i < KEYS.length; i++) {
      const k = KEYS[i], tv = P[k];
      if (xs >= 0 && k === 'pitch') { const d = wrapPi(XF[k] + wrapPi(tv - XF[k]) * xs - cur[k]), lim = water ? 6.5 * dt : 9; cur[k] += d > lim ? lim : d < -lim ? -lim : d; }
      else if (WRAPS[k]) { const d = wrapPi(tv - cur[k]) * kk, lim = st.snap ? 9 : water && !act ? (k === 'pitch' ? 6.5 : 13) * dt : k === 'pitch' && st.airD > 0.01 ? 8 * dt : 9; cur[k] += d > lim ? lim : d < -lim ? -lim : d; }   // (in the water nothing whips round: arms and body turn at a human rate)
      else if (xs >= 0) cur[k] = XF[k] + (tv - XF[k]) * xs; else cur[k] += (tv - cur[k]) * kk;
    }
    const C = cur;
    rig.pelvis.position.set(C.pelvisX, C.pelvisY, 0); rig.pelvis.rotation.set(C.pitch, C.twist, C.roll);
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
    const gearOn = water || (S.transit && (S.transit.kind === 'climb' && S.transit.u < 0.75));
    if (rig.LL.fin.visible !== !!gearOn) { rig.LL.fin.visible = rig.RL.fin.visible = !!gearOn; rig.mask.visible = !!gearOn; if (rig.setSuit) rig.setSuit(!!gearOn); }   // the bathing costume, if the look has one
    rig.inDive = mode === 'dive';
    const hatOn = rig.hasHat && (mode !== 'dive' || rig.hatKind === 'bandana') && !rig.hatOff;   // hatOff: below decks (cabins.js)
    if (rig.hat.visible !== hatOn) rig.hat.visible = hatOn;

    // reach for real things, then line the wrists up with what they hold
    if (st.wL > 0.004 || st.wR > 0.004) {
      rig.chest.updateWorldMatrix(true, false);
      if (st.world === 3) { rig.chest.worldToLocal(v3.copy(gL)); tL.set(v3.x + 0.19, v3.y, v3.z); tR.set(v3.x - 0.19, v3.y, v3.z); }   // both hands on an edge
      else { if (st.world & 2) rig.chest.worldToLocal(tR.copy(gR)); if (st.world & 1) rig.chest.worldToLocal(tL.copy(gL)); }
      reach(rig.L, tL, st.wL); reach(rig.R, tR, st.wR);
    }
    let dir = S.toolDir ?? null;
    if (!dir && S.tool === 'rod' && !water && !S.transit && mode !== 'helm' && mode !== 'sails') { rig.chest.getWorldQuaternion(qP); dir = v3.copy(dirL).applyQuaternion(qP); }
    const aimR = dir && C.gR > 0.5 && !S.transit ? 1 : 0, aimL = dir && st.wL > 0.5 && S.tool === 'rod' && !S.transit ? 1 : 0;
    st.aimR += (aimR - st.aimR) * damp(12, dt); st.aimL += (aimL - st.aimL) * damp(12, dt);
    if (dir) { v2.copy(dir); aimWrist(rig.R, v2, st.aimR); aimWrist(rig.L, v2, st.aimL); }
    else { if (st.aimR > 0.004 || rig.R.hand.quaternion.w < 0.9999) rig.R.hand.quaternion.slerp(qFK.identity(), 1 - st.aimR * 0.9); rig.L.hand.quaternion.slerp(qFK.identity(), 1 - st.aimL * 0.9); }
    st.snap = false;

    secCtx.t = t; secCtx.speed = hs; secCtx.mode = mode; secCtx.water = water; secCtx.yawRate = S.yawRate ?? 0;
    rig.updateSecondary(dt, secCtx);
  }
  return anim;
}
