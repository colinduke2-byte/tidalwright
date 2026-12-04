// Tidewright character: a toon islander with a face that reads from far away, five hair styles, a camp shirt and
// shorts with folds and colour blocks, hands that close around a rod or a spear, and a swim mask and fins.
// One skinned mesh per character (one draw call, plus one in the shadow pass), smooth elbows, knees and waist.
//
// buildCharacter(opts?) -> rig
//   opts.palette: a name from PALETTES ('islander' | 'coral' | 'moss' | 'dusk') or an object of colour overrides.
//   opts.hair:    'tousle' | 'pony' | 'bob' | 'curls' | 'crop'   (default: the palette's own style)
//   opts.hat:     true | false                                   (default: the palette's own choice)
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
//   Blinking, hat sway and ribbon, ponytail, neckerchief ends and the creel, all with a little inertia.
//
// createAnimator(rig) -> the blended animation state machine shared by player.js (local player and the helm sailor)
//   and remote-players.js (other players). See the block comment above createAnimator.
import * as THREE from 'three';
import { makeToonMaterial } from '../../shared.js';

const TAU = Math.PI * 2, PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export const PALETTES = {
  islander: {
    skin: '#f0b888', skinShade: '#d9946a', hair: '#3a2a22', eye: '#1c2430', eyeLight: '#ffffff',
    shirt: '#2e6fa8', stripe: '#f6efe0', trim: '#f6efe0', shorts: '#e3a23c', shortsTrim: '#f3c96a', belt: '#5b4033', buckle: '#ffd27a',
    accent: '#e8553d', hat: '#f2c14e', hatLight: '#f9d977', hatEdge: '#b87f2e',
    bag: '#a8743f', bagLight: '#cf9a5a', strap: '#6b4a32', fish: '#9fd3e6',
    sandal: '#5b4033', fin: '#ff9d2e', finTrim: '#fff4d6', mask: '#ffd23c', glass: '#1d4a66', glint: '#bfe9ff', snorkel: '#ff5a3d', gear: '#26333c',
    hairStyle: 'tousle', wearsHat: true,
  },
  coral: {
    skin: '#b97a50', skinShade: '#9c6040', hair: '#17161a',
    shirt: '#f0705a', stripe: '#ffe9d6', trim: '#ffe9d6', shorts: '#2c4f73', shortsTrim: '#3f6c98', belt: '#3a2a22',
    accent: '#27b3a6', hat: '#f1dca0', hatLight: '#fff1c4', hatEdge: '#b98d4a',
    fin: '#3fd6c4', mask: '#ff8f6b', snorkel: '#3fd6c4',
    hairStyle: 'pony', wearsHat: false,
  },
  moss: {
    skin: '#f6cfae', skinShade: '#e2a987', hair: '#b5562a',
    shirt: '#4f9a58', stripe: '#e9f3c9', trim: '#e9f3c9', shorts: '#efe3c2', shortsTrim: '#fff6da', belt: '#6b4a32',
    accent: '#ffc233', hat: '#e3c27a', hatLight: '#f3dca0', hatEdge: '#a57f3c',
    fin: '#d7f24a', mask: '#4f9a58', snorkel: '#ffc233',
    hairStyle: 'bob', wearsHat: true,
  },
  dusk: {
    skin: '#8a563a', skinShade: '#70422c', hair: '#e9e4dc',
    shirt: '#7a55b0', stripe: '#f2d9ff', trim: '#f2d9ff', shorts: '#3b3f52', shortsTrim: '#565c78', belt: '#22242e',
    accent: '#ff7ab8', hat: '#f7ecd0', hatLight: '#ffffff', hatEdge: '#b9a57c',
    fin: '#ff7ab8', mask: '#f2d9ff', snorkel: '#7a55b0',
    hairStyle: 'curls', wearsHat: 'bandana',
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
  constructor() { this.p = []; this.c = []; this.si = []; this.sw = []; this.grp = []; this.m = null; this.flip = false; this.skin = null; this.g = 0; this.crease = []; this._o = [0, 0, 0]; this.lo = false; }
  // low detail (the far LOD): tubes and balls get about half the segments, and det(fn) parts are left out
  det(fn) { if (!this.lo) fn(); return this; }
  at(m) { this.m = m; this.flip = m ? m.determinant() < 0 : false; return this; }
  // What follows is weighted by fn(x, y, z, out) with out = [bone, otherBone, weightOfOther]; a new smoothing group starts.
  part(fn, creaseDeg = 52) { this.skin = fn; this.g++; this.crease[this.g] = Math.cos(creaseDeg * PI / 180); return this; }
  _push(x, y, z, c) {
    if (this.m) { _v.set(x, y, z).applyMatrix4(this.m); x = _v.x; y = _v.y; z = _v.z; }
    const o = this._o; this.skin(x, y, z, o);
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

// ---------------------------------------------------------------------------------------------
export function buildCharacter(opts = {}) {
  const C0 = resolvePalette(opts.palette);
  const C = { ...C0,
    blush: mixHex(C0.skin, '#ff6a5a', 0.3), mouth: mixHex(C0.skinShade, '#5a1f1a', 0.55), shirtShade: mixHex(C0.shirt, '#10131c', 0.22),
    shortsShade: mixHex(C0.shorts, '#10131c', 0.25), hairLight: mixHex(C0.hair, '#ffffff', 0.16), sole: mixHex(C0.sandal, '#000000', 0.25) };
  const hairStyle = HAIR_STYLES.includes(opts.hair) ? opts.hair : (HAIR_STYLES.includes(C.hairStyle) ? C.hairStyle : 'tousle');
  const hatOpt = opts.hat ?? C.wearsHat ?? true, hasHat = !!hatOpt, hatKind = !hasHat ? 'none' : hatOpt === 'bandana' ? 'bandana' : 'hat';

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
  const eyes = bone('eyes', head, 0, 0.152, 0.13);
  const brows = bone('brows', head, 0, 0.212, 0.14);
  const hat = gear(bone('hat', head, 0, 0.235, -0.012));
  const hatPivot = bone('hat-pivot', hat);
  const ribbon = bone('hat-ribbon', hatPivot, 0, 0.03, -0.19);
  const mask = gear(bone('mask', head, 0, 0.15, 0));
  const pony1 = bone('pony-1', head, 0, 0.215, -0.15), pony2 = bone('pony-2', pony1, 0, -0.12, -0.035);
  const hairB = bone('hair', head, 0, 0.2, 0);          // fringe, tufts and curls sway on this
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
  root.updateMatrixWorld(true);
  const W = (b) => b.getWorldPosition(new THREE.Vector3());
  const rigid = (b) => { const i = b.userData.i; return (x, y, z, o) => { o[0] = i; o[1] = i; o[2] = 0; }; };
  // top bone above y0, bottom bone below, blended over +-band
  const hinge = (top, bot, y0, band) => { const a = top.userData.i, b = bot.userData.i; return (x, y, z, o) => { o[0] = a; o[1] = b; o[2] = sstep((y0 + band - y) / (2 * band)); }; };

  const makeGeo = (lo) => {
  const g = new Geo(); g.lo = lo;
  const N = 12;   // radial segments of the body tubes

  // ---- hips: the seat of the shorts ----
  g.part(rigid(pelvis));
  g.loft([[0.772, 0.07, 0.065], [0.8, 0.14, 0.108], [0.86, 0.166, 0.122], [0.94, 0.162, 0.118, 0.002], [1.02, 0.15, 0.108, 0.004]], N, C.shorts, { e: 0.88, capT: false });
  g.loft([[1.0, 0.157, 0.115, 0.004], [1.04, 0.153, 0.111, 0.004]], N, C.belt, { e: 0.88, capB: false });
  g.box(0.05, 0.036, 0.02, C.buckle, 0, 1.02, 0.116);
  // a dive knife in its sheath on the right hip, hung from the belt
  g.box(0.03, 0.15, 0.046, C.strap, -0.168, 0.925, 0.012, 0.12, 0, 0.06);
  g.box(0.026, 0.07, 0.03, C.accent, -0.163, 1.03, 0.026, 0.12, 0, 0.06);
  g.det(() => {
    g.box(0.034, 0.014, 0.038, C.buckle, -0.161, 1.068, 0.03, 0.12, 0, 0.06);          // pommel
    g.box(0.036, 0.016, 0.05, C.bagLight, -0.166, 0.985, 0.019, 0.12, 0, 0.06);         // the sheath's keeper strap
    for (const bx of [-0.085, 0.085]) g.box(0.02, 0.05, 0.012, C.shortsShade, bx, 1.02, 0.112 - Math.abs(bx) * 0.08);   // belt loops
  });

  // ---- legs ----
  for (const lg of [LL, RL]) {
    const s = lg.side, hx = s * DIM.hipX;
    g.part(rigid(lg.hip));      // shorts leg: a ball at the hip so it stays sealed when the thigh swings, baggy at the hem
    g.loft([[0.535, 0.108, 0.118, 0.002, hx + s * 0.012], [0.56, 0.108, 0.118, 0.002, hx + s * 0.012], [0.64, 0.102, 0.112, 0, hx + s * 0.008], [0.8, 0.099, 0.108, 0, hx + s * 0.003], [0.88, 0.094, 0.103, 0, hx],
      [0.925, 0.07, 0.08, 0, hx], [0.95, 0.03, 0.035, 0, hx]], N, [C.shortsTrim, C.shorts, C.shorts, C.shorts, C.shorts, C.shorts],
    { capBCol: C.shortsShade, f: (i, a) => (i <= 2 ? [1 + (i === 2 ? 0.012 : 0.03) * Math.sin(5 * a + s), 0] : [1, 0]) });
    g.det(() => {       // a cargo pocket with a buttoned flap on the outside of each leg, and a turned-up hem
      const px = hx + s * 0.104;
      g.box(0.014, 0.105, 0.098, C.shortsShade, px, 0.705, 0.004, 0, 0, s * 0.03);
      g.box(0.02, 0.034, 0.106, C.shortsTrim, px + s * 0.002, 0.762, 0.004, 0, 0, s * 0.03);
      g.box(0.012, 0.014, 0.014, C.buckle, px + s * 0.012, 0.752, 0.004);
    });
    g.part(hinge(lg.hip, lg.knee, 0.46, 0.05), 60);
    g.loft([[0.06, 0.037, 0.041, -0.004, hx], [0.1, 0.037, 0.042, -0.004, hx], [0.24, 0.05, 0.055, -0.01, hx], [0.35, 0.059, 0.066, -0.014, hx], [0.43, 0.054, 0.06, -0.002, hx],
      [0.47, 0.058, 0.062, 0.006, hx], [0.52, 0.063, 0.068, 0.002, hx], [0.6, 0.072, 0.078, 0, hx]], 10, C.skin);
    // foot: a rounded wedge, on a sandal
    g.part(rigid(lg.foot), 60);
    g.at(TRS(hx, 0.06, 0, PI / 2, 0, 0));          // loft axis (y) -> forward (z); loft z -> down
    g.loft([[-0.062, 0.024, 0.016, 0.03], [-0.045, 0.038, 0.03, 0.026], [0.0, 0.043, 0.036, 0.02], [0.05, 0.047, 0.027, 0.03], [0.1, 0.051, 0.019, 0.036], [0.145, 0.047, 0.014, 0.04], [0.172, 0.03, 0.009, 0.043]], 10, C.skin);
    g.at(TRS(hx, 0, 0));
    g.prism([[-0.044, -0.07], [0.044, -0.07], [0.058, 0.06], [0.054, 0.15], [0.03, 0.185], [-0.03, 0.185], [-0.054, 0.15], [-0.058, 0.06]], 0.0, 0.018, C.sole, C.sandal);
    g.box(0.112, 0.014, 0.03, C.accent, 0, 0.047, 0.075, -0.18);          // strap over the forefoot
    g.det(() => {
      g.box(0.014, 0.012, 0.11, C.accent, 0, 0.04, 0.125, 0.22);          // toe post
      g.box(0.012, 0.05, 0.012, C.accent, 0.05, 0.04, -0.03, 0.5); g.box(0.012, 0.05, 0.012, C.accent, -0.05, 0.04, -0.03, 0.5);   // heel straps
      g.box(0.105, 0.012, 0.012, C.accent, 0, 0.075, -0.066);
      for (let k = 0; k < 4; k++) g.box(0.017, 0.012, 0.02, C.skinShade, -0.03 + k * 0.02, 0.03, 0.176 - Math.abs(k - 1.5) * 0.008);   // toes
    });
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

  // ---- shirt: loose camp shirt worn out, a wavy hem, a chest band, collar, placket and pocket ----
  g.part(hinge(chest, pelvis, 1.06, 0.075), 58);
  const shirtF = (i, a) => (i === 0 ? [1 + 0.04 * Math.sin(6 * a + 0.6), 0.006 * Math.sin(3 * a)] : i === 1 ? [1 + 0.022 * Math.sin(6 * a + 0.6), 0] : i === 2 ? [1 + 0.008 * Math.sin(6 * a + 0.6), 0] : [1, 0]);
  g.loft([[0.958, 0.19, 0.143, 0.004], [1.0, 0.181, 0.135, 0.004], [1.08, 0.164, 0.121, 0.004], [1.17, 0.171, 0.125, 0.008], [1.2, 0.176, 0.128, 0.009], [1.275, 0.186, 0.131, 0.01],
    [1.305, 0.188, 0.128, 0.008], [1.35, 0.184, 0.115, 0.004], [1.385, 0.155, 0.098, 0], [1.41, 0.105, 0.082, -0.004], [1.428, 0.07, 0.068, -0.006]], 14,
  [C.shirt, C.shirt, C.shirt, C.shirt, C.stripe, C.shirt, C.shirt, C.shirt, C.shirt, C.shirt], { e: 0.9, capBCol: C.shirtShade, capT: false, f: shirtF });
  g.part(rigid(chest), 40);
  g.box(0.024, 0.2, 0.012, C.trim, 0, 1.275, 0.137, -0.03);                                   // placket, chest
  g.det(() => {
    g.box(0.062, 0.058, 0.012, C.shirtShade, 0.098, 1.305, 0.128, -0.04, 0.3, 0);               // pocket
    g.box(0.066, 0.012, 0.016, C.trim, 0.098, 1.335, 0.13, -0.04, 0.3, 0);
    g.box(0.012, 0.012, 0.008, C.buckle, 0.098, 1.322, 0.137, -0.04, 0.3, 0);
    for (const y of [1.2, 1.275, 1.34]) g.box(0.016, 0.016, 0.008, C.buckle, 0, y, 0.146 - (y - 1.2) * 0.04);   // buttons
    g.box(0.012, 0.11, 0.008, C.shirtShade, -0.105, 1.13, 0.122, 0, -0.25, 0.1); g.box(0.012, 0.09, 0.008, C.shirtShade, 0.11, 1.1, 0.12, 0, 0.25, -0.12);   // folds
    g.box(0.012, 0.12, 0.008, C.shirtShade, 0.02, 1.15, -0.125, 0, 0, 0.05);
  });
  // open neck and collar
  g.tri([-0.047, 1.414, 0.086], [0, 1.33, 0.137], [0.047, 1.414, 0.086], C.skin);
  for (const s of [1, -1]) {
    g.at(TRS(s * 0.058, 1.408, 0.07, -1.05, s * 0.5, s * -0.25));
    g.prism([[-0.045, -0.035], [0.05, -0.02], [0.03, 0.045], [-0.045, 0.02]], -0.007, 0.007, C.trim);
  }
  g.at(null);
  // neckerchief: a roll round the neck, a knot, and two ends that flutter
  g.loft([[1.4, 0.09, 0.082, -0.002], [1.425, 0.082, 0.078, -0.004], [1.45, 0.066, 0.066, -0.006]], 10, C.accent, { capB: false, capT: false });
  g.box(0.045, 0.036, 0.03, C.accent, 0, 1.4, 0.086);
  g.part(rigid(scarf), 40);
  g.box(0.034, 0.085, 0.012, C.accent, -0.024, 1.352, 0.1, 0.1, 0, -0.32);
  g.box(0.034, 0.075, 0.012, C.accent, 0.026, 1.357, 0.099, 0.1, 0, 0.36);

  // ---- neck ----
  g.part(rigid(neck), 60);
  g.loft([[1.39, 0.058, 0.06, -0.008], [1.47, 0.052, 0.056, -0.004], [1.53, 0.054, 0.058, 0.0]], 10, C.skin, { capB: false, capT: false });

  // ---- arms ----
  for (const ar of [L, R]) {
    const s = ar.side, ax = s * DIM.shX;
    g.part(rigid(ar.sh));       // sleeve: a dome on the shoulder, wide at the cuff
    g.loft([[1.192, 0.074, 0.079, 0, ax + s * 0.006], [1.215, 0.074, 0.079, 0, ax + s * 0.006], [1.3, 0.068, 0.073, 0, ax + s * 0.002], [1.37, 0.063, 0.068, 0, ax], [1.403, 0.046, 0.05, 0, ax - s * 0.004], [1.418, 0.02, 0.022, 0, ax - s * 0.006]], 10,
      [C.trim, C.shirt, C.shirt, C.shirt, C.shirt], { capBCol: C.shirtShade, f: (i, a) => (i <= 1 ? [1 + 0.03 * Math.sin(4 * a + s), 0] : [1, 0]) });
    g.part(hinge(ar.sh, ar.el, 1.08, 0.04), 60);
    g.loft([[0.835, 0.03, 0.034, 0, ax], [0.9, 0.035, 0.039, 0, ax], [1.0, 0.046, 0.048, 0.002, ax], [1.05, 0.044, 0.046, 0, ax], [1.08, 0.042, 0.044, -0.002, ax], [1.13, 0.045, 0.047, 0, ax], [1.25, 0.047, 0.05, 0, ax]], 10, C.skin, { capT: false });
    g.det(() => {
      g.part(rigid(ar.sh), 40);     // the sleeve is rolled: a fat turn of cloth at the cuff
      g.loft([[1.186, 0.078, 0.083, 0, ax + s * 0.006], [1.2, 0.083, 0.088, 0, ax + s * 0.006], [1.222, 0.083, 0.088, 0, ax + s * 0.006], [1.234, 0.076, 0.081, 0, ax + s * 0.005]], 10, C.trim, { capT: false, capBCol: C.shirtShade });
      g.part(rigid(ar.el), 40);
      if (s > 0) g.loft([[0.848, 0.036, 0.04, 0, ax], [0.866, 0.037, 0.041, 0, ax]], 8, C.accent, { capB: false, capT: false });   // cord bracelet
      else { g.loft([[0.85, 0.036, 0.04, 0, ax], [0.874, 0.037, 0.041, 0, ax]], 8, C.gear, { capB: false, capT: false }); g.box(0.012, 0.036, 0.036, C.gear, ax - 0.04, 0.862, 0); g.box(0.008, 0.026, 0.026, C.glint, ax - 0.046, 0.862, 0); }   // dive watch
    });
    // hand, built for the right hand and mirrored for the left: palm faces the body (+x here), fingers down, thumb forward
    const HM = () => g.at(new THREE.Matrix4().makeTranslation(ax, 0.835, 0).multiply(new THREE.Matrix4().makeScale(-s, 1, 1)));
    g.part(rigid(ar.hand), 50); HM();
    g.loft([[-0.094, 0.017, 0.04, 0.002], [-0.07, 0.02, 0.044, 0.002], [-0.03, 0.02, 0.041, 0], [0.004, 0.017, 0.033, 0]], 8, C.skin, { e: 0.8 });
    const fz = [-0.031, -0.01, 0.011, 0.032], fl = [0.036, 0.042, 0.044, 0.04];
    g.part(rigid(ar.f1), 40); HM();
    if (lo) g.box(0.026, 0.05, 0.084, C.skin, 0, -0.108, 0); else for (let k = 0; k < 4; k++) g.box(0.026, 0.05, 0.0195, C.skin, 0, -0.088 - 0.02, fz[k]);
    g.part(rigid(ar.f2), 40); HM();
    if (lo) g.box(0.023, 0.042, 0.082, C.skin, 0, -0.149, 0); else for (let k = 0; k < 4; k++) g.box(0.023, fl[k], 0.018, C.skin, 0, -0.132 - fl[k] / 2 + 0.004, fz[k]);
    g.part(rigid(ar.th), 40); HM();
    g.box(0.024, 0.062, 0.024, C.skin, 0.014, -0.05, 0.05, 0.75, 0, 0.25);
    g.at(null);
  }

  // ---- head ----
  const HC = 1.63;   // centre of the head
  g.part(rigid(head), 62);
  g.ball(0, HC, 0.004, 0.153, 0.168, 0.16, 14, 10, C.skin, { shape: (u, r) => { if (u < 0) { const t = u * u; r[1] *= 1 - 0.2 * t; r[2] *= 1 - 0.1 * t; r[3] += 0.012 * t; } } });
  for (const s of [1, -1]) {
    g.blob(s * 0.152, HC - 0.012, -0.012, 0.02, 0.038, 0.028, C.skin, 0, 0, s * -0.12);                      // ear
    g.det(() => { g.blob(s * 0.094, HC - 0.046, 0.118, 0.026, 0.017, 0.007, C.blush, 0, s * 0.72, 0, 8, 4); g.blob(s * 0.158, HC - 0.014, -0.006, 0.008, 0.022, 0.015, C.skinShade, 0, 0, s * -0.12, 6, 4); });   // cheek, the hollow of the ear
  }
  g.blob(0, HC - 0.03, 0.158, 0.02, 0.017, 0.022, C.skinShade, 0, 0, 0, 8, 5);                               // nose
  g.box(0.04, 0.011, 0.01, C.mouth, 0, HC - 0.076, 0.15, 0.2);                                               // a small smile
  g.det(() => { g.box(0.02, 0.011, 0.01, C.mouth, 0.027, HC - 0.071, 0.146, 0.2, 0.3, 0.45); g.box(0.02, 0.011, 0.01, C.mouth, -0.027, HC - 0.071, 0.146, 0.2, -0.3, -0.45); });
  // eyes (their own bone: a blink is one scale) and brows (their own bone: they lift and knit)
  g.part(rigid(eyes), 62);
  for (const s of [1, -1]) {
    g.blob(s * 0.061, HC + 0.012, 0.142, 0.027, 0.038, 0.012, C.eye, 0, s * 0.36, 0, 10, 6);
    g.det(() => { g.blob(s * 0.061 + 0.009, HC + 0.026, 0.153, 0.009, 0.011, 0.005, C.eyeLight, 0, s * 0.36, 0, 6, 4); g.box(0.05, 0.008, 0.008, C.hair, s * 0.064, HC + 0.05, 0.146, -0.2, s * 0.38, s * -0.1); });   // a glint, and the lash line
  }
  g.part(rigid(brows), 40);
  for (const s of [1, -1]) g.box(0.056, 0.016, 0.014, C.hair, s * 0.062, HC + 0.074, 0.143, -0.1, s * 0.38, s * -0.13);

  // ---- hair ----
  g.part(rigid(head), 66);
  const cap = (k, p0, back = 0.02, up = 0.014) => g.ball(0, HC + up, -back, 0.153 * k, 0.168 * k, 0.16 * k, 14, 7, C.hair, { p0, capB: false });
  if (hairStyle === 'tousle') {
    cap(1.075, -0.28);
    g.part(rigid(hairB), 66);
    const tuft = (x, y, z, r, h, rx, rz) => g.add(new THREE.ConeGeometry(r, h, 5), TRS(x, y, z, rx, 0, rz), C.hair);
    tuft(0.03, HC + 0.142, 0.118, 0.06, 0.13, 1.25, -0.5); tuft(-0.055, HC + 0.14, 0.112, 0.055, 0.12, 1.2, 0.55); tuft(0.1, HC + 0.12, 0.08, 0.05, 0.11, 1.0, -1.0);
    tuft(-0.115, HC + 0.105, 0.07, 0.045, 0.1, 0.9, 1.15); tuft(0.0, HC + 0.19, -0.02, 0.07, 0.11, -0.3, 0.2); tuft(0.07, HC + 0.17, -0.08, 0.06, 0.11, -0.8, -0.6);
    tuft(-0.08, HC + 0.16, -0.09, 0.06, 0.11, -0.9, 0.7); tuft(0.0, HC + 0.06, -0.17, 0.07, 0.12, -2.0, 0);
  } else if (hairStyle === 'pony') {
    cap(1.06, -0.2);
    g.blob(0.045, HC + 0.118, 0.105, 0.105, 0.04, 0.07, C.hair, -0.5, 0, -0.35, 8, 5);        // swept fringe
    g.blob(-0.075, HC + 0.105, 0.1, 0.06, 0.035, 0.06, C.hair, -0.5, 0, 0.5, 8, 5);
    g.loft([[HC + 0.065, 0.166, 0.173, -0.02], [HC + 0.1, 0.16, 0.167, -0.02]], 14, C.accent, { capB: false, capT: false });   // headband
    g.blob(0, HC + 0.075, -0.168, 0.036, 0.036, 0.03, C.accent);                               // hair tie
    g.part(rigid(pony1), 66);
    g.at(TRS(0, HC + 0.075, -0.172, 0.28));
    g.loft([[-0.13, 0.05, 0.046], [-0.07, 0.058, 0.052], [-0.01, 0.04, 0.038]], 8, C.hair);
    g.part(rigid(pony2), 66);
    g.at(TRS(0, HC - 0.04, -0.207, 0.16));
    g.loft([[-0.17, 0.012, 0.012], [-0.1, 0.036, 0.032], [-0.0, 0.048, 0.044]], 8, [C.hairLight, C.hair], { capT: false });
    g.at(null);
  } else if (hairStyle === 'bob') {
    cap(1.07, -0.12);
    // a curtain round the back and sides down to the jaw; at the front it tucks inside the head
    const cur = (i, a) => { const front = Math.sin(a); return [front > 0.42 ? 0.78 : 1 + (i === 0 ? 0.05 : 0.02) * Math.sin(7 * a), 0]; };
    g.loft([[HC - 0.135, 0.156, 0.16, -0.03], [HC - 0.1, 0.171, 0.176, -0.026], [HC - 0.02, 0.169, 0.176, -0.022], [HC + 0.03, 0.165, 0.172, -0.02]], 14, [C.hairLight, C.hair, C.hair], { capT: false, capBCol: C.hair, f: cur });
    g.part(rigid(hairB), 66);
    g.blob(0, HC + 0.105, 0.118, 0.125, 0.045, 0.05, C.hair, -0.35, 0, 0, 10, 5);             // straight fringe
  } else if (hairStyle === 'curls') {
    cap(1.05, -0.2);
    g.part(rigid(hairB), 66);
    const puff = (x, y, z, r) => g.add(new THREE.IcosahedronGeometry(r, lo ? 0 : 1), TRS(x, HC + y, z), C.hair);
    puff(0, 0.16, 0.02, 0.1); puff(0.1, 0.13, 0.05, 0.08); puff(-0.1, 0.13, 0.05, 0.08); puff(0.13, 0.08, -0.05, 0.085); puff(-0.13, 0.08, -0.05, 0.085);
    puff(0.07, 0.15, -0.09, 0.09); puff(-0.07, 0.15, -0.09, 0.09); puff(0, 0.07, -0.15, 0.095); puff(0.1, 0.0, -0.12, 0.075); puff(-0.1, 0.0, -0.12, 0.075);
    puff(0.045, 0.125, 0.12, 0.062); puff(-0.05, 0.12, 0.118, 0.06); puff(0.155, 0.02, 0.0, 0.055); puff(-0.155, 0.02, 0.0, 0.055);
  } else {
    cap(1.04, -0.12, 0.016, 0.01);
    for (const s of [1, -1]) g.box(0.02, 0.07, 0.05, C.hair, s * 0.15, HC + 0.01, 0.02);
  }

  // ---- straw hat: wide floppy brim, band, ribbon ends off the back ----
  if (hatKind === 'bandana') {
    // a bandana tied round the brow: the knot and two tails at the back
    const rp = W(ribbon);
    g.part(rigid(hatPivot), 50);
    g.loft([[HC + 0.052, 0.163, 0.171, -0.004], [HC + 0.075, 0.166, 0.174, -0.004], [HC + 0.118, 0.158, 0.166, -0.006]], 14, [C.accent, mixHex(C.accent, '#ffffff', 0.18)], { capB: false, capT: false });
    g.blob(0, HC + 0.08, -0.178, 0.04, 0.034, 0.03, C.accent);
    g.det(() => { for (const a of [0.5, 1.2, 1.9, 2.6]) g.box(0.016, 0.016, 0.008, C.stripe, Math.cos(a) * 0.164, HC + 0.085, Math.sin(a) * 0.172 - 0.004, 0, PI / 2 - a, 0); });   // a few dots of pattern
    g.part(rigid(ribbon), 40);
    g.at(TRS(rp.x, rp.y, rp.z, -0.5));
    g.box(0.05, 0.012, 0.17, C.accent, -0.04, -0.03, -0.07, 0.5, 0.3, 0);
    g.box(0.05, 0.012, 0.15, C.accent, 0.036, -0.02, -0.06, 0.4, -0.3, 0);
    g.at(null);
  } else if (hasHat) {
    const hp = W(hat), rp = W(ribbon);
    g.part(rigid(hatPivot), 50);
    g.at(TRS(0, hp.y + 0.012, hp.z - 0.01, -0.12));
    const brim = (i, a) => (i <= 3 ? [1 + 0.04 * Math.sin(3 * a + 0.7) + 0.025 * Math.sin(5 * a + 2), (i <= 2 ? 0.024 : 0.01) * Math.sin(2 * a + 0.4) - (i <= 2 ? 0.01 : 0)] : [1, 0]);
    g.loft([[-0.03, 0.34, 0.355], [-0.01, 0.385, 0.4], [0.004, 0.37, 0.385], [0.022, 0.265, 0.275], [0.036, 0.186, 0.192],
      [0.085, 0.178, 0.184], [0.14, 0.16, 0.166], [0.172, 0.1, 0.105]], 14,
    [C.hatEdge, C.hatEdge, C.hatLight, C.hat, C.accent, C.hat, C.hatLight], { f: brim, capBCol: C.hatEdge, capTCol: C.hatLight });
    g.box(0.06, 0.042, 0.034, C.accent, 0, 0.06, -0.186);
    g.part(rigid(ribbon), 40);
    g.at(TRS(rp.x, rp.y, rp.z, -0.12));
    g.box(0.042, 0.01, 0.25, C.accent, -0.038, -0.03, -0.13, 0.16, 0.22, 0);
    g.box(0.042, 0.01, 0.22, C.accent, 0.034, -0.026, -0.115, 0.14, -0.2, 0);
    g.at(null);
  }

  // ---- swim mask and snorkel ----
  g.part(rigid(mask), 50);
  g.ball(0, HC + 0.012, 0.118, 0.128, 0.064, 0.05, 12, 4, C.mask, { e: 0.7 });
  g.at(TRS(0, HC + 0.012, 0.146, PI / 2));
  g.loft([[0, 0.108, 0.046], [0.026, 0.1, 0.04]], 12, C.glass, { e: 0.7, capB: false });
  g.at(null);
  g.det(() => { g.box(0.05, 0.016, 0.01, C.glint, 0.05, HC + 0.03, 0.176, 0, 0, 0.5); g.box(0.02, 0.012, 0.01, C.glint, 0.082, HC + 0.012, 0.172, 0, 0.3, 0.5); g.box(0.03, 0.03, 0.02, C.gear, -0.17, HC + 0.012, 0.03); });   // glints, the snorkel keeper
  g.box(0.05, 0.044, 0.05, C.mask, 0, HC - 0.034, 0.148);                                   // nose pocket
  g.loft([[HC - 0.006, 0.166, 0.172, -0.012], [HC + 0.03, 0.166, 0.172, -0.012]], 14, C.gear, { capB: false, capT: false, f: (i, a) => [Math.sin(a) > 0.55 ? 0.8 : 1, 0] });   // strap
  g.add(new THREE.CylinderGeometry(0.019, 0.019, 0.12, 6), TRS(-0.12, HC - 0.085, 0.095, PI / 2, 0, 1.0), C.gear);          // mouthpiece
  g.at(TRS(-0.176, HC - 0.1, 0.03, -0.3));
  g.loft([[0, 0.022, 0.022], [0.3, 0.022, 0.022]], 6, C.snorkel);
  g.loft([[0.3, 0.027, 0.027], [0.37, 0.027, 0.027]], 6, C.finTrim);
  g.at(null);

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
  const geometry = makeGeo(false), geometryFar = makeGeo(true);
  const mesh = new THREE.SkinnedMesh(geometry, material());
  mesh.name = 'character'; mesh.castShadow = true; mesh.receiveShadow = false;   // shadow-map texels are bigger than a face
  mesh.boundingSphere = geometry.boundingSphere.clone(); mesh.boundingBox = geometry.boundingBox.clone();
  mesh.computeBoundingSphere = () => {}; mesh.computeBoundingBox = () => {};    // keep the fixed bounds (the default re-skins every vertex)
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones), new THREE.Matrix4());
  // LOD: the far model beyond about 24 m from the camera that draws the main view (rig.autoLOD = false to drive it by hand)
  let far = false;
  function setLOD(wantFar) { wantFar = !!wantFar; if (wantFar === far) return; far = wantFar; mesh.geometry = far ? geometryFar : geometry; }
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
      const sk = [col(C.skin), col(C.skinShade), col(C.blush)];
      wetState.sets = [geometry, geometryFar].map((gm) => {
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
    t: 0, ph: 0, lastSpeed: 0, blinkAt: 2.6, blinkT: -1, seed: (opts.seed ?? 7) * 2654435761 >>> 0, back: 0,
    hatX: { x: 0, v: 0 }, hatZ: { x: 0, v: 0 }, hrX: { x: 0, v: 0 }, hrZ: { x: 0, v: 0 }, ribX: { x: 0, v: 0 }, ribY: { x: 0, v: 0 },
    t1x: { x: 0, v: 0 }, t1z: { x: 0, v: 0 }, t2x: { x: 0, v: 0 }, t2z: { x: 0, v: 0 }, bagX: { x: 0, v: 0 }, bagZ: { x: 0, v: 0 },
    scX: { x: 0, v: 0 }, scZ: { x: 0, v: 0 },
  };
  const rand = () => { S.seed = (Math.imul(S.seed, 1664525) + 1013904223) >>> 0; return S.seed / 4294967296; };
  const face = { blink: 1, brow: 0, gazeX: 0, gazeY: 0 };   // gaze -1..1: the eyes glance left (+x) / up before the head follows       // the animator may narrow the eyes and move the brows (effort, surprise)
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
    eyes.scale.y = Math.max(0.08, lid * face.blink);
    brows.position.y = 0.212 + face.brow * 0.014; brows.rotation.x = -face.brow * 0.1;
    eyes.position.x = clamp(face.gazeX, -1, 1) * 0.011; eyes.position.y = 0.152 + clamp(face.gazeY, -1, 1) * 0.006;
    // hair: the fringe and tufts lag a little behind the head, lift at a run, drift under water
    spring(S.hrX, clamp(-accel * 0.006 - run * 0.1 + step * 0.03 + (water ? Math.sin(t * 1.3) * 0.07 - 0.06 : 0), -0.22, 0.2), 85, 9, dt);
    spring(S.hrZ, clamp(-yawRate * 0.03, -0.16, 0.16) + (water ? Math.sin(t * 0.9 + 1) * 0.05 : 0), 70, 8, dt);
    hairB.rotation.set(S.hrX.x, 0, S.hrZ.x);

    // hat: leans back when you speed up, into a turn, nods with each step; pushed back on the head while the mask is on
    const flut = Math.sin(t * 9.3) * 0.5 + Math.sin(t * 14.1 + 1) * 0.3;
    if (hasHat) {
      const wantBack = mask.visible && hatKind === 'hat' ? 1 : 0;
      S.back += (wantBack - S.back) * (1 - Math.exp(-7 * dt));
      if (Math.abs(wantBack - S.back) < 0.002) S.back = wantBack;
      spring(S.hatX, -accel * 0.012 - run * 0.07 + step * 0.03, 90, 9, dt);
      spring(S.hatZ, -yawRate * 0.035, 70, 8, dt);
      const b = S.back, e = b * b * (3 - 2 * b);
      hatPivot.position.set(0, -0.02 * e, -0.075 * e);
      hatPivot.rotation.set(clamp(S.hatX.x, -0.35, 0.35) - 0.5 * e + (water ? Math.sin(t * 1.7) * 0.04 * e : 0), 0, clamp(S.hatZ.x, -0.3, 0.3));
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
    // creel: bounces with each step, swings out in a turn, floats a little in the water
    spring(S.bagX, (water ? 0.18 + Math.sin(t * 1.2) * 0.06 : step * 0.16 * (0.5 + run)) + accel * 0.006, 80, 8, dt);
    spring(S.bagZ, clamp(yawRate * 0.05, -0.3, 0.3) + (water ? 0 : Math.cos(S.ph) * 0.05 * Math.min(1, speed)), 60, 8, dt);
    creel.rotation.set(clamp(S.bagX.x, -0.2, 0.6), 0, clamp(S.bagZ.x, -0.4, 0.4));
  }

  const rig = { root, mesh, pelvis, chest, neck, head, hat, mask, L, R, LL, RL, hand: handTool, handL, mats: { body: material() }, bones,
    updateSecondary, setGrip, setLOD, setWet, autoLOD: true, get lod() { return far ? 1 : 0; }, get wet() { return wetState.w; }, face, dims: DIM, hairStyle, hasHat, hatKind, palette: C,
    stats: { triangles: geometry.attributes.position.count / 3, trianglesFar: geometryFar.attributes.position.count / 3, meshes: 1, bones: bones.length },
    parts: { eyes, brows, hatPivot, ribbon, pony1, pony2, scarf, creel, hair: hairB }, geometries: [geometry, geometryFar] };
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
//   anim.state   name of the clip that is playing ('idle', 'walk', 'run', 'air', 'wade', 'tread', 'crawl', 'dive', 'hop',
//                'climb', 'tumble', 'helm', 'sails') plus the action after a '+' ('charge', 'throw', 'cast', 'reel', ...).
//   anim.snap()  the next update jumps straight to its pose (after a teleport or a mode set from outside).
//   anim.cur     the blended pose (channel -> value), for tests.
// Blending: each clip writes a target pose; the output chases it per channel (angles wrap), slower for a moment after
// the clip changes so walk, wade, swim, dive, seat and the scripted moves flow into each other. One-shot moves (hop,
// climb, cast, throw, landing) are keyframe tracks. Hands reach real targets (rod, tiller, dock edge) with two-bone IK.
// ---------------------------------------------------------------------------------------------
const KEYS = ['pelvisY', 'pelvisX', 'pitch', 'twist', 'roll', 'chX', 'chY', 'chZ', 'nkX', 'nkY', 'nkZ',
  'aLx', 'aLy', 'aLz', 'eL', 'aRx', 'aRy', 'aRz', 'eR', 'lLx', 'lLz', 'kL', 'fL', 'lRx', 'lRz', 'kR', 'fR', 'gL', 'gR'];
const WRAPS = { aLx: true, aRx: true, pitch: true };
const REST = { pelvisY: 0.86, pelvisX: 0, pitch: 0.02, twist: 0, roll: 0, chX: 0.03, chY: 0, chZ: 0, nkX: -0.03, nkY: 0, nkZ: 0,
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
  dive: mk({ pitch: 2.0, chX: -0.05, lLx: 0.1, lRx: 0.1, kL: 0.08, kR: 0.08, fL: 0.9, fR: 0.9, aLx: -3.0, aRx: -3.0, aLz: 0.08, aRz: -0.08, eL: -0.1, eR: -0.1, nkX: 0.2 }),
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
const T_HOP = [0, 0.14, 0.46, 0.76, 0.9, 1], T_DIVE = [0, 0.16, 0.42, 1], T_CLIMB = [0, 0.16, 0.36, 0.58, 0.8, 1];
const ROD_PITCH = [0.95, 0.95, 0.5, 0.62, 0.62, 0.6, 0.6, 1.3, 0.9];

export function createAnimator(rig) {
  const P = mk({}), cur = mk({}), CR = mk({}), D = rig.dims;
  const st = { ph: 0, mb: 0, air: 0, wade: 0, accF: 0, lastHs: 0, landT: 9, landAmp: 0, wasGround: true, lastVy: 0, shift: 0, shiftT: 0,
    lookY: 0, lookX: 0, lookTY: 0, lookTX: 0, lookAt: 1.5, world: 0, shiftGoal: 0.7, seed: 0x9e3779b9, clip: '', blendT: 0, snap: true, whipT: 9, lastRod: 0, haul: 0, breath: 0,
    wL: 0, wR: 0, eLik: 0, eRik: 0, aimR: 0, aimL: 0, rodPitch: 0.95, knock: 0, wet: 0 };
  const tL = new THREE.Vector3(0.16, 0, 0.28), tR = new THREE.Vector3(-0.16, 0, 0.28), gL = new THREE.Vector3(), gR = new THREE.Vector3();
  const qFK = new THREE.Quaternion(), qIK = new THREE.Quaternion(), qP = new THREE.Quaternion(), mB = new THREE.Matrix4();
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), vx = new THREE.Vector3(), dirL = new THREE.Vector3();
  const ZAX = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(0, 0, 0, 'ZXY'), secCtx = { t: 0, speed: 0, mode: 'walk', water: false, yawRate: 0 };
  const rnd = () => { st.seed = (Math.imul(st.seed, 1664525) + 1013904223) >>> 0; return st.seed / 4294967296; };
  const anim = { state: 'idle', cur, target: P, st, update, snap() { st.snap = true; } };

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
    const stride = lerp(1.45, 2.7, A) * (1 - 0.3 * wd);     // the stride follows the distance covered, so feet never skate
    st.ph += hs * dt * TAU / stride;
    const mb = st.mb, idle = 1 - mb, sw = Math.sin(st.ph), cw = Math.cos(st.ph), br = Math.sin(st.breath), br2 = Math.sin(st.breath - 0.9);
    setP(REST);
    const amp = (0.4 + 0.5 * A) * mb, fwd = (0.22 * wd + 0.08 * run) * mb;
    P.lLx = -sw * amp - fwd; P.lRx = sw * amp - fwd;
    const lift = 0.6 + 0.75 * A + 0.75 * wd, kl = Math.max(0, cw), kr = Math.max(0, -cw);
    P.kL = 0.07 + mb * (kl * lift + 0.1 * (1 - kl) + run * 0.55 * Math.max(0, -sw));     // lift in the swing, heel kicks up behind in a run
    P.kR = 0.07 + mb * (kr * lift + 0.1 * (1 - kr) + run * 0.55 * Math.max(0, sw));
    P.fL = -P.kL * 0.42 + mb * (0.4 * Math.max(0, -sw) - 0.22 * Math.max(0, sw) * (1 - kl));   // push off the toes, land on the heel
    P.fR = -P.kR * 0.42 + mb * (0.4 * Math.max(0, sw) - 0.22 * Math.max(0, -sw) * (1 - kr));
    // hips: up over the standing leg in a walk, a bounce in a run; weight moves over the standing foot
    P.pelvisY = 0.86 - mb * lerp(0.032 * sw * sw, 0.05 * cw * cw * (1 + A), run) - 0.015 * A * mb - 0.006 * idle * (0.5 + 0.5 * br);
    P.pelvisX = -cw * 0.024 * mb * (1 - 0.6 * run);
    P.roll = -cw * 0.04 * mb * (1 - 0.4 * run);
    P.chZ = cw * 0.035 * mb;
    P.twist = -sw * (0.1 + 0.06 * A) * mb; P.chY = sw * (0.26 + 0.2 * A) * mb;           // shoulders counter the hips
    const armA = amp * lerp(0.95, 1.2, run) * (1 - 0.35 * wd);
    P.aLx = sw * armA - 0.3 * wd * mb; P.aRx = -sw * armA - 0.3 * wd * mb;
    P.eL = -(0.2 + mb * (0.3 * Math.max(0, -sw) + run * 1.25) + 0.65 * wd); P.eR = -(0.2 + mb * (0.3 * Math.max(0, sw) + run * 1.25) + 0.65 * wd);
    P.aLz = 0.15 + 0.5 * wd + 0.012 * br * idle + 0.05 * run * mb; P.aRz = -P.aLz;      // arms out for balance in the water
    P.pitch = 0.02 + (0.05 + 0.17 * A) * mb + clamp(st.accF * 0.012, -0.16, 0.14) + (S.slope ?? 0) * 0.12 * mb + 0.08 * wd * mb;
    P.chX = 0.03 + 0.07 * A * mb + 0.02 * br * (idle + 0.6 * run);
    const lean = clamp(-(S.yawRate ?? 0) * 0.042 * (0.25 + A), -0.26, 0.26);            // bank into turns, the head stays level and looks in
    P.roll += lean; P.chZ += lean * 0.5; P.nkZ = -lean * 0.9; P.nkY = clamp((S.yawRate ?? 0) * 0.06, -0.4, 0.4) * mb;
    P.nkX = -P.pitch * 0.6 - 0.03;
    // standing still: weight on one leg, breathing, looking around
    const s = st.shift;
    P.pelvisX += 0.03 * s * idle; P.roll += 0.04 * s * idle; P.chZ += -0.055 * s * idle; P.nkZ += 0.02 * s * idle;
    P.kR += 0.24 * Math.max(0, s) * idle; P.lRx -= 0.1 * Math.max(0, s) * idle; P.fR += 0.12 * Math.max(0, s) * idle;
    P.kL += 0.24 * Math.max(0, -s) * idle; P.lLx -= 0.1 * Math.max(0, -s) * idle; P.fL += 0.12 * Math.max(0, -s) * idle;
    P.nkY += st.lookY * idle; P.nkX += st.lookX * idle; P.chY += st.lookY * 0.22 * idle;
    P.aLx += 0.02 * br2 * idle; P.aRx += 0.02 * br2 * idle;
    // in the air: reach up on the way up, arms out and legs feeling for the ground on the way down
    if (st.air > 0.01) {
      const a = st.air, up = clamp((S.vy ?? 0) / 3, -1, 1) * 0.5 + 0.5, L = (k, v) => towardK(k, v, a);
      L('aLx', lerp(-0.25, -2.5, up)); L('aRx', lerp(-0.35, -2.3, up)); L('aLz', lerp(1.25, 0.55, up)); L('aRz', -lerp(1.2, 0.5, up)); L('eL', lerp(-0.35, -0.6, up)); L('eR', lerp(-0.35, -0.6, up));
      L('lLx', lerp(-0.3, -0.85, up)); L('kL', lerp(0.4, 1.2, up)); L('lRx', lerp(0.08, -0.1, up)); L('kR', lerp(0.25, 0.75, up)); L('fL', 0.3); L('fR', 0.45);
      L('pitch', lerp(0.02, 0.1, up)); L('pelvisY', 0.86); L('nkX', lerp(0.15, -0.15, up));
    }
    // landing: the knees take it
    if (st.landT < 0.6) {
      const u = st.landT, e = (u < 0.05 ? u / 0.05 : Math.exp(-(u - 0.05) * 6)) * st.landAmp, k = 1.15 * e;
      P.kL += k; P.kR += k; P.lLx -= k / 2; P.lRx -= k / 2; P.fL -= k / 2; P.fR -= k / 2; P.pelvisY -= 0.8 * (1 - Math.cos(k / 2)) + 0.02 * e;
      P.pitch += 0.2 * e; P.chX += 0.12 * e; P.aLx -= 0.35 * e; P.aRx -= 0.35 * e; P.aLz += 0.25 * e; P.aRz -= 0.25 * e; P.nkX -= 0.15 * e;
    }
    return st.air > 0.5 ? 'air' : mb < 0.5 ? 'idle' : wd > 0.45 ? 'wade' : run > 0.5 ? 'run' : 'walk';
  }

  function swim(dt, t, S, hs) {
    const dive = S.mode === 'dive', vy = S.vy ?? 0;
    const moving = clamp(hs / 1.2 + (dive ? Math.abs(vy) * 0.6 : 0), 0, 1);
    st.mb += (moving - st.mb) * damp(4, dt);
    const has = hs > 0.3, hz = has ? 0.42 + 0.3 * hs : (dive ? 0.18 : 0.42);       // the stroke clock follows the speed
    if (S.strokePh != null) st.ph = S.strokePh; else st.ph += dt * TAU * hz;     // player.js owns the stroke clock (its surge follows it)
    const mb = st.mb, ph = st.ph, bank = clamp(-(S.yawRate ?? 0) * 0.22, -0.5, 0.5) * mb;
    setP(REST);
    if (!dive) {
      // treading water when still: upright, sculling arms, an eggbeater kick, bobbing, looking around
      const s2 = Math.sin(ph * 2), c2 = Math.cos(ph * 2), br = Math.sin(st.breath);
      P.pitch = 0.2; P.pelvisY = -0.62 + 0.02 * s2; P.chX = 0.05 + 0.02 * br; P.nkX = -0.12 + st.lookX; P.nkY = st.lookY * 0.8;
      P.aLx = -0.55 + 0.3 * Math.sin(ph); P.aRx = -0.55 - 0.3 * Math.sin(ph); P.aLz = 1.0 + 0.28 * s2; P.aRz = -(1.0 - 0.28 * s2);
      P.eL = -0.75 - 0.2 * c2; P.eR = -0.75 + 0.2 * c2; P.aLy = 0.5; P.aRy = -0.5;
      P.lLx = -0.6 + 0.28 * s2; P.lRx = -0.6 - 0.28 * s2; P.lLz = 0.38; P.lRz = -0.38; P.kL = 1.05 + 0.4 * c2; P.kR = 1.05 - 0.4 * c2; P.fL = 0.5; P.fR = 0.5;
      if (st.knock > 0.01) {     // just thrown in: spluttering, arms slapping the water
        const k = st.knock, f = Math.sin(t * 15);
        P.aLx += (-2.3 + 0.5 * f - P.aLx) * k; P.aRx += (-2.3 - 0.5 * f - P.aRx) * k; P.eL += (-0.5 - P.eL) * k; P.eR += (-0.5 - P.eR) * k;
        P.nkZ = Math.sin(t * 19) * 0.22 * k; P.nkX -= 0.25 * k; P.pelvisY -= 0.1 * k; P.pitch += 0.1 * k * f;
      }
      if (mb > 0.01) {
        // front crawl: the hand enters ahead, pulls down and back through the water, and recovers over it with a high elbow
        const cr = CR; for (let i = 0; i < KEYS.length; i++) cr[KEYS[i]] = REST[KEYS[i]];
        const a = wrapPi(ph), b = wrapPi(ph + PI);                 // -PI..0 = the pull (under water), 0..PI = the recovery (over it)
        cr.pitch = PI / 2 - 0.14; cr.pelvisY = -0.05; cr.chX = -0.1; cr.roll = Math.sin(ph) * 0.42 + bank;
        cr.aLx = a; cr.aRx = b; cr.aLz = 0.16 + 0.2 * Math.max(0, Math.sin(a)); cr.aRz = -(0.16 + 0.2 * Math.max(0, Math.sin(b)));
        cr.eL = -(0.25 + 1.15 * Math.max(0, Math.sin(a)) + 0.45 * Math.max(0, -Math.sin(a))); cr.eR = -(0.25 + 1.15 * Math.max(0, Math.sin(b)) + 0.45 * Math.max(0, -Math.sin(b)));
        cr.lLx = Math.sin(ph * 3) * 0.3; cr.lRx = -cr.lLx; cr.kL = 0.14 + 0.22 * Math.max(0, Math.sin(ph * 3 + 1)); cr.kR = 0.14 + 0.22 * Math.max(0, -Math.sin(ph * 3 + 1));
        cr.fL = 0.9; cr.fR = 0.9; cr.lLz = 0.04; cr.lRz = -0.04;
        const breathe = Math.max(0, Math.sin(ph * 0.5)) ** 6;         // every other stroke the face turns out of the water
        cr.nkX = -0.5 + 0.2 * breathe; cr.nkY = 0.95 * breathe; cr.chY = Math.sin(ph) * 0.12;
        const w = sstep(mb);
        for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; if (!WRAPS[k] || k === 'pitch') P[k] += (cr[k] - P[k]) * w; }
        if (w > 0.5) { P.aLx = cr.aLx; P.aRx = cr.aRx; }           // full circles do not mix: switch, the output blend eases it
      }
      return mb > 0.5 ? 'crawl' : 'tread';
    }
    // dive: streamlined, long fin kicks, the body pitched along the path; hovering = arms out, slow kicks
    const climb = Math.atan2(vy, Math.max(0.6, hs)), kick = lerp(0.14, 0.52, mb), s2 = Math.sin(ph * 2);
    P.pitch = PI / 2 - clamp(climb, -1.2, 1.2) * lerp(0.4, 1, mb);
    P.pelvisY = -0.1; P.chX = -0.06 - s2 * 0.07 * mb; P.twist = s2 * 0.06 * mb;
    P.lLx = s2 * kick; P.lRx = -P.lLx; P.lLz = 0.05; P.lRz = -0.05;
    P.kL = 0.18 + 0.34 * kick * (1 + Math.sin(ph * 2 + 1.2)); P.kR = 0.18 + 0.34 * kick * (1 - Math.sin(ph * 2 + 1.2));
    P.fL = 0.9 + 0.25 * Math.sin(ph * 2 + 2.2) * mb; P.fR = 0.9 - 0.25 * Math.sin(ph * 2 + 2.2) * mb;
    P.aLx = lerp(-0.7 + Math.sin(ph) * 0.3, 0.06, mb); P.aRx = lerp(-0.7 - Math.sin(ph) * 0.3, 0.06, mb);
    P.aLz = lerp(0.95 + 0.15 * s2, 0.14, mb); P.aRz = -lerp(0.95 - 0.15 * s2, 0.14, mb);
    P.eL = lerp(-0.6, -0.12, mb); P.eR = P.eL; P.aLy = 0.4 * (1 - mb); P.aRy = -0.4 * (1 - mb);
    P.nkX = -0.7 + st.lookX * (1 - mb); P.nkY = st.lookY * (1 - mb);
    P.roll = Math.sin(t * 0.9) * 0.06 + bank; P.chZ = bank * 0.3;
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
        if ((S.reload ?? 0) > 0) { gR.set(-0.2, 0.5, 0.2); act = 'reload'; }
      } else {                                // carried at the hip, point up and forward; the arm swings a little with the walk
        gR.set(-0.255, 0.02 + 0.015 * Math.sin(st.ph * 2) * st.mb, 0.2 - 0.07 * Math.sin(st.ph) * st.mb); wantR = base === 'air' ? 0.3 : 1;
      }
    } else if (tool === 'rod' && !water) {
      const rs = S.rod ?? 0, pw = S.rodPower ?? 0, T = clamp(S.rodT ?? 0, 0, 1.2), run = S.rodRun ?? 0;
      if (rs !== st.lastRod) { if (rs === 2) st.whipT = 0; st.lastRod = rs; }
      st.whipT += dt;
      P.gR = 1; wantR = 1;
      let two = 0, reel = 0;
      gR.set(-0.15, 0.03, 0.27);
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
      } else if (rs === 3 || rs === 4) { gR.set(-0.15, 0.06, 0.29); two = 0.0; act = rs === 3 ? 'cast' : 'wait'; }
      else if (rs === 5) { gR.set(-0.15, 0.1 + Math.sin(t * 38) * 0.008, 0.3); two = 1; P.chX += -0.06; act = 'bite'; brow = 1; }
      else if (rs === 6) {       // the fight: braced, leaning back against the line; a run drags the arms out; the other hand reels
        const drag = run === 2 ? 1 : run === 1 ? 0.4 : 0;
        gR.set(-0.14, 0.12 - 0.04 * drag, 0.3 + 0.1 * drag + Math.sin(t * 17) * 0.006 * T); reel = 1; two = 1;
        const k = 0.45 + 0.25 * T;
        P.kL += k; P.kR += k * 0.8; P.lLx -= k / 2 + 0.12; P.lRx -= k * 0.4 - 0.14; P.fL -= k / 2 - 0.1; P.fR -= k * 0.4; P.pelvisY -= 0.8 * (1 - Math.cos(k / 2));
        P.lLz += 0.08; P.lRz -= 0.1;
        P.chX += -0.12 - 0.14 * T + 0.22 * drag; P.pitch += -0.08 * T + 0.08 * drag; P.chY += -0.15; P.nkX += 0.08;
        act = 'reel'; brow = -0.5 - 0.4 * T; lid = 0.85;
      } else if (rs === 7) { gR.set(-0.17, 0.36, 0.2); two = 0; P.aLx = -2.6; P.aLz = 0.5; P.eL = -0.5; P.chX += -0.08; P.nkX -= 0.15; act = 'landed'; brow = 1; }   // rod up, a fist in the air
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
    rig.face.brow += (brow - rig.face.brow) * damp(10, dt); rig.face.blink += (lid - rig.face.blink) * damp(10, dt);
    st.wL += (wantL - st.wL) * damp(wantL > st.wL ? 14 : 9, dt); st.wR += (wantR - st.wR) * damp(wantR > st.wR ? 14 : 9, dt);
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

  function update(dt, t, S = {}) {
    dt = clamp(dt || 0, 0, 0.1);
    const mode = S.mode === 'crew' ? 'walk' : (S.mode ?? 'walk'), hs = S.speed ?? 0, water = mode === 'swim' || mode === 'dive';
    const grounded = S.grounded ?? true;
    // shared clocks: breathing (faster after a run), idle weight shifts, where the eyes wander
    st.breath += dt * (1.7 + 2.2 * clamp(hs / 6, 0, 1));
    if (dt > 0) { st.accF += (clamp((hs - st.lastHs) / dt, -30, 30) - st.accF) * damp(10, dt); st.lastHs = hs; }
    st.wade += (clamp(S.wade ?? 0, 0, 1) - st.wade) * damp(6, dt);
    st.air += ((!grounded && !water && !S.transit ? 1 : 0) - st.air) * damp(grounded ? 22 : 14, dt);
    st.knock += (clamp(S.knocked ?? 0, 0, 1) - st.knock) * damp(12, dt);
    if (grounded && !st.wasGround && !water) { st.landT = 0; st.landAmp = clamp(-st.lastVy / 6, 0.12, 1); }
    st.wasGround = grounded; st.lastVy = S.vy ?? 0; st.landT += dt;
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
    st.wet = water || (S.transit && S.transit.kind === 'climb') ? Math.min(1, st.wet + dt * 3) : Math.max(st.wet - dt / 40, Math.min(st.wet, 0) );
    rig.setWet(st.wet);

    let base;
    if (S.transit) base = transit(dt, t, S);
    else if (mode === 'helm' || mode === 'sails') base = seat(dt, t, S);
    else if (water) base = swim(dt, t, S, hs);
    else base = ground(dt, t, S, hs);
    const act = actions(dt, t, S, base);
    anim.state = act ? base + '+' + act : base;

    // output: chase the target, slower for a moment after the clip changes
    const group = base === 'idle' || base === 'walk' || base === 'run' || base === 'wade' ? 'ground' : base === 'tread' || base === 'crawl' ? 'swim' : base;
    if (group !== st.clip) { st.blendT = st.clip === '' ? 0 : (group === 'hop' || group === 'climb' || group === 'tumble' || st.clip === 'hop' || st.clip === 'climb' ? 0.18 : 0.42); st.clip = group; }
    if (st.blendT > 0) st.blendT -= dt;
    const kk = st.snap ? 1 : damp(st.blendT > 0 ? 8 : water ? 14 : S.transit ? 26 : 22, dt);
    for (let i = 0; i < KEYS.length; i++) {
      const k = KEYS[i], tv = P[k];
      if (WRAPS[k]) cur[k] += wrapPi(tv - cur[k]) * kk; else cur[k] += (tv - cur[k]) * kk;
    }
    const C = cur;
    rig.pelvis.position.set(C.pelvisX, C.pelvisY, 0); rig.pelvis.rotation.set(C.pitch, C.twist, C.roll);
    rig.chest.rotation.set(C.chX, C.chY, C.chZ);
    rig.neck.rotation.set(C.nkX * 0.4, C.nkY * 0.4, C.nkZ * 0.4); rig.head.rotation.set(C.nkX * 0.6, C.nkY * 0.6, C.nkZ * 0.6);
    rig.L.sh.rotation.set(C.aLx, C.aLy, C.aLz); rig.R.sh.rotation.set(C.aRx, C.aRy, C.aRz);
    rig.L.el.rotation.x = C.eL; rig.R.el.rotation.x = C.eR;
    rig.LL.hip.rotation.set(C.lLx, 0, C.lLz); rig.RL.hip.rotation.set(C.lRx, 0, C.lRz);
    rig.LL.knee.rotation.x = C.kL; rig.RL.knee.rotation.x = C.kR;
    rig.LL.foot.rotation.x = C.fL; rig.RL.foot.rotation.x = C.fR;
    rig.setGrip('L', C.gL); rig.setGrip('R', C.gR);
    const gearOn = water || (S.transit && (S.transit.kind === 'climb' && S.transit.u < 0.75));
    if (rig.LL.fin.visible !== !!gearOn) { rig.LL.fin.visible = rig.RL.fin.visible = !!gearOn; rig.mask.visible = !!gearOn; }
    const hatOn = rig.hasHat && (mode !== 'dive' || rig.hatKind === 'bandana');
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
