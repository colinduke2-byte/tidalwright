// Tidewright character model: a low-poly toon islander with a wide straw hat, striped shirt, shorts, sandals,
// a fish creel on the back and bright diving gear. Model and secondary motion only; player.js owns the poses.
//
// buildCharacter(opts?) -> rig
//   opts.palette: a name from PALETTES ('islander' | 'coral' | 'moss' | 'dusk') or an object of colour overrides.
// rig = { root, pelvis, torso, neck, head, hat, mask, L:{sh,el,hand}, R:{sh,el,hand}, LL:{hip,knee,foot,fin},
//         RL:{hip,knee,foot,fin}, hand, mats, updateSecondary(dt, ctx), stats:{triangles, meshes} }
//
// RIG CONTRACT (same as the first character in player.js, so the same animation drives it):
//   Origin at the feet, facing +z, right side is -x, about 1.78 m to the top of the head (1.9 m with the hat).
//   root (order YXZ) > pelvis (0, 0.86, 0; order YXZ) > neck (0, 0.6, 0)
//   shoulders at (+-0.31, 0.5, 0) order ZXY > elbow (0, -0.3, 0) > hand (0, -0.3, 0)
//   hips at (+-0.12, 0, 0) order ZXY > knee (0, -0.4, 0) > foot (0, -0.41, 0)
//   rig.hand: grip point in the RIGHT hand at hand-local (0, -0.02, 0.02), axes unrotated (tools attach here).
//   player.js toggles rig.mask.visible, rig.LL.fin.visible, rig.RL.fin.visible and rig.hat.visible.
//   This file never writes to those four nodes or to any bone above; secondary motion moves only its own
//   inner nodes (hat mesh, hat ribbon, bandana tails, eyes, creel).
//
// updateSecondary(dt, ctx): ctx = { t, speed, mode: 'walk'|'swim'|'dive'|'helm', water, yawRate }. All fields optional.
//   Hat sway, hat ribbon and bandana tails with inertia, blinking, creel bounce. While the mask is on, the hat
//   is pushed back on the head so the mask and the face stay clear.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const PALETTES = {
  islander: {
    skin: '#f0b888', skinShade: '#d9946a', hair: '#3a2a22', eye: '#1c2430', eyeLight: '#ffffff',
    shirt: '#2e6fa8', stripe: '#f6efe0', trim: '#f6efe0', shorts: '#e3a23c', shortsTrim: '#f3c96a', belt: '#5b4033', buckle: '#ffd27a',
    accent: '#e8553d', hat: '#f2c14e', hatLight: '#f9d977', hatEdge: '#b87f2e',
    bag: '#a8743f', bagLight: '#cf9a5a', strap: '#6b4a32', fish: '#9fd3e6',
    sandal: '#5b4033', fin: '#ff9d2e', finTrim: '#fff4d6', mask: '#ffd23c', glass: '#1d4a66', glint: '#bfe9ff', snorkel: '#ff5a3d', gear: '#26333c',
  },
  coral: {
    skin: '#b97a50', skinShade: '#9c6040', hair: '#17161a',
    shirt: '#f0705a', stripe: '#ffe9d6', trim: '#ffe9d6', shorts: '#2c4f73', shortsTrim: '#3f6c98', belt: '#3a2a22',
    accent: '#27b3a6', hat: '#f1dca0', hatLight: '#fff1c4', hatEdge: '#b98d4a',
    fin: '#3fd6c4', mask: '#ff8f6b', snorkel: '#3fd6c4',
  },
  moss: {
    skin: '#f6cfae', skinShade: '#e2a987', hair: '#b5562a',
    shirt: '#4f9a58', stripe: '#e9f3c9', trim: '#e9f3c9', shorts: '#efe3c2', shortsTrim: '#fff6da', belt: '#6b4a32',
    accent: '#ffc233', hat: '#e3c27a', hatLight: '#f3dca0', hatEdge: '#a57f3c',
    fin: '#d7f24a', mask: '#4f9a58', snorkel: '#ffc233',
  },
  dusk: {
    skin: '#8a563a', skinShade: '#70422c', hair: '#e9e4dc',
    shirt: '#7a55b0', stripe: '#7a55b0', trim: '#f2d9ff', shorts: '#3b3f52', shortsTrim: '#565c78', belt: '#22242e',
    accent: '#ff7ab8', hat: '#f7ecd0', hatLight: '#ffffff', hatEdge: '#b9a57c',
    fin: '#ff7ab8', mask: '#f2d9ff', snorkel: '#7a55b0',
  },
};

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
// A tiny flat-shaded geometry builder: everything for one bone goes into one non-indexed mesh with vertex
// colours (one draw call per bone, one material for the whole character).
// ---------------------------------------------------------------------------------------------
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const colorCache = new Map();
const col = (hex) => { let c = colorCache.get(hex); if (!c) colorCache.set(hex, c = new THREE.Color(hex)); return c; };
// position, euler rotation (XYZ), scale -> a fresh Matrix4
function TRS(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}

class Geo {
  constructor() { this.p = []; this.c = []; this.m = null; }
  at(m) { this.m = m; return this; }          // transform for what follows (null = none)
  _push(x, y, z, c) {
    if (this.m) { _v.set(x, y, z).applyMatrix4(this.m); x = _v.x; y = _v.y; z = _v.z; }
    this.p.push(x, y, z); this.c.push(c.r, c.g, c.b);
  }
  tri(a, b, c, hex) { const k = col(hex); this._push(a[0], a[1], a[2], k); this._push(b[0], b[1], b[2], k); this._push(c[0], c[1], c[2], k); }
  // A stack of elliptical rings joined into a tube. secs: [y, rx, rz, z = 0, x = 0], y ascending.
  // cols: one colour or one per band. opt: { capB, capT, capBCol, capTCol, f(i, a) -> [radiusMul, dy] }
  loft(secs, n, cols, opt = {}) {
    const ring = (i, k, out) => {
      const s = secs[i], a = (k % n) / n * TAU;
      let rm = 1, dy = 0;
      if (opt.f) { const r = opt.f(i, a); rm = r[0]; dy = r[1]; }
      out[0] = (s[4] ?? 0) + s[1] * rm * Math.cos(a); out[1] = s[0] + dy; out[2] = (s[3] ?? 0) + s[2] * rm * Math.sin(a);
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
    const g = geometry.index ? geometry.toNonIndexed() : geometry, pos = g.attributes.position, k = col(hex);
    const flip = matrix ? matrix.determinant() < 0 : false;
    const pt = (i) => { _v.fromBufferAttribute(pos, i); if (matrix) _v.applyMatrix4(matrix); return [_v.x, _v.y, _v.z]; };
    for (let i = 0; i < pos.count; i += 3) {
      const a = pt(i), b = pt(i + 1), c = pt(i + 2);
      if (flip) { this._push(a[0], a[1], a[2], k); this._push(c[0], c[1], c[2], k); this._push(b[0], b[1], b[2], k); }
      else { this._push(a[0], a[1], a[2], k); this._push(b[0], b[1], b[2], k); this._push(c[0], c[1], c[2], k); }
    }
    if (g !== geometry) g.dispose();
    geometry.dispose();
    return this;
  }
  box(w, h, d, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), TRS(x, y, z, rx, ry, rz), hex); }
  build(parent, name, shadow = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();          // non-indexed, so every face is flat
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material());
    mesh.name = name; mesh.castShadow = shadow; mesh.receiveShadow = shadow;
    if (parent) parent.add(mesh);
    return mesh;
  }
}

// Sample a profile (sections [y, rx, rz, z]) at height y by linear interpolation.
function sample(profile, y) {
  let i = 0;
  while (i < profile.length - 2 && profile[i + 1][0] < y) i++;
  const a = profile[i], b = profile[i + 1], u = clamp((y - a[0]) / (b[0] - a[0] || 1), 0, 1);
  return [y, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * u];
}

// A damped spring on one angle. s = { x, v }
function spring(s, target, k, c, dt) {
  s.v += ((target - s.x) * k - s.v * c) * dt;
  s.x += s.v * dt;
  if (!(Math.abs(s.x) < 8)) { s.x = target; s.v = 0; }   // never let a bad dt explode it
}

// ---------------------------------------------------------------------------------------------
export function buildCharacter(opts = {}) {
  const C = resolvePalette(opts.palette);
  const grp = (parent, x = 0, y = 0, z = 0, name = '') => { const g = new THREE.Group(); g.position.set(x, y, z); g.name = name; parent.add(g); return g; };

  const root = new THREE.Group(); root.name = 'player'; root.rotation.order = 'YXZ';
  const pelvis = grp(root, 0, 0.86, 0, 'pelvis'); pelvis.rotation.order = 'YXZ';

  // ---- torso: shorts seat, belt, striped shirt with a solid yoke, neck, neckerchief, creel strap ----
  let g = new Geo();
  g.loft([[-0.12, 0.215, 0.15], [-0.06, 0.25, 0.19], [0.05, 0.25, 0.185]], 10, C.shorts, { capT: false });
  g.loft([[0.05, 0.258, 0.194], [0.1, 0.254, 0.19]], 10, C.belt);
  g.box(0.07, 0.06, 0.03, C.buckle, 0, 0.075, 0.185);
  const shirt = [[0.1, 0.238, 0.176, 0.004], [0.18, 0.232, 0.17, 0.006], [0.34, 0.27, 0.196, 0.012], [0.44, 0.288, 0.188, 0.004]];
  const secs = [], cols = [];
  const bands = [0.1, 0.16, 0.19, 0.25, 0.28, 0.34, 0.37, 0.44];       // wide shirt bands, narrow stripes
  for (let i = 0; i < bands.length; i++) { secs.push(sample(shirt, bands[i])); if (i < bands.length - 1) cols.push(i % 2 ? C.stripe : C.shirt); }
  secs.push([0.5, 0.285, 0.18, 0], [0.555, 0.19, 0.14, -0.004], [0.59, 0.1, 0.1, -0.006]); cols.push(C.shirt, C.shirt, C.shirt);
  g.loft(secs, 10, cols, { capB: false });
  g.loft([[0.57, 0.078, 0.078, -0.006], [0.69, 0.072, 0.072, -0.004]], 8, C.skin, { capB: false, capT: false });
  // neckerchief with a knot and two short ends on the chest
  g.loft([[0.548, 0.14, 0.122, 0], [0.585, 0.128, 0.115, 0], [0.625, 0.092, 0.09, -0.004]], 8, C.accent, { capB: false, capT: false });
  g.box(0.055, 0.045, 0.04, C.accent, 0, 0.56, 0.128);
  g.box(0.04, 0.09, 0.016, C.accent, -0.03, 0.5, 0.168, 0.12, 0, -0.35);
  g.box(0.04, 0.08, 0.016, C.accent, 0.032, 0.505, 0.166, 0.12, 0, 0.4);
  // strap of the creel: over the right shoulder, down to the left hip
  g.at(TRS(0.03, 0.3, -0.005, 0, 0, -Math.PI / 4));
  g.loft([[-0.022, 0.335, 0.214], [0.022, 0.335, 0.214]], 12, C.strap, { capB: false, capT: false });
  g.at(null);
  const torso = g.build(pelvis, 'torso');

  // ---- creel (fish basket) on the back of the left hip; swings from its top edge ----
  const bag = grp(pelvis, 0.1, 0.13, -0.185, 'creel');
  g = new Geo();
  g.at(TRS(0, 0, -0.07));
  g.loft([[-0.25, 0.115, 0.06], [-0.2, 0.14, 0.078], [-0.02, 0.13, 0.072]], 8, C.bag, { capTCol: C.gear });
  g.loft([[-0.2, 0.146, 0.083], [-0.16, 0.145, 0.082]], 8, C.bagLight, { capB: false, capT: false });   // woven band
  g.loft([[-0.035, 0.136, 0.077], [-0.012, 0.136, 0.077]], 8, C.bagLight, { capB: false, capT: false });  // rim
  g.at(TRS(0.03, 0.0, -0.07, Math.PI / 2, 0.3, 0));                                                        // a tail sticking out
  g.prism([[-0.03, 0.05], [0.03, 0.05], [0.07, -0.1], [0, -0.06], [-0.07, -0.1]], -0.009, 0.009, C.fish);
  g.at(null);
  g.build(bag, 'creel-mesh');

  // ---- head ----
  const neck = grp(pelvis, 0, 0.6, 0, 'neck');
  const HY = 0.14, HZ = 0.012, HS = 1.08;           // head centre in neck space, head scale
  const headM = TRS(0, HY, HZ, 0, 0, 0, HS, HS, HS);
  g = new Geo();
  g.at(headM);
  g.loft([[-0.178, 0.11, 0.105, 0.016], [-0.15, 0.176, 0.172, 0.012], [-0.07, 0.19, 0.188, 0.008], [0.02, 0.2, 0.2, 0],
    [0.1, 0.186, 0.19, -0.004], [0.155, 0.13, 0.14, -0.008], [0.18, 0.06, 0.07, -0.01]], 10, C.skin);
  // hair: a cap set back so the face stays clear, with a fringe
  g.loft([[-0.075, 0.17, 0.15, -0.075], [-0.01, 0.213, 0.19, -0.062], [0.1, 0.2, 0.2, -0.04], [0.16, 0.152, 0.17, -0.022], [0.2, 0.07, 0.08, -0.02]], 10, C.hair);
  g.box(0.1, 0.05, 0.03, C.hair, -0.07, 0.135, 0.155, -0.35, 0, 0.3);
  g.box(0.12, 0.055, 0.03, C.hair, 0.055, 0.135, 0.157, -0.35, 0, -0.22);
  // ears, brows, nose, mouth
  for (const s of [1, -1]) {
    g.box(0.035, 0.065, 0.045, C.skinShade, s * 0.205, -0.015, 0.0);
    g.box(0.075, 0.02, 0.02, C.hair, s * 0.078, 0.07, 0.178, 0, 0, s * -0.16);
  }
  g.add(new THREE.ConeGeometry(0.034, 0.075, 4), TRS(0, -0.04, 0.2, Math.PI / 2 - 0.25, 0, 0), C.skinShade);
  g.box(0.07, 0.014, 0.012, C.skinShade, 0, -0.108, 0.184);
  g.box(0.022, 0.014, 0.012, C.skinShade, 0.04, -0.1, 0.183, 0, 0, 0.6);
  g.box(0.022, 0.014, 0.012, C.skinShade, -0.04, -0.1, 0.183, 0, 0, -0.6);
  // bandana under the hat, knotted at the back
  g.loft([[0.062, 0.218, 0.214, -0.022], [0.125, 0.207, 0.21, -0.022]], 10, C.accent, { capB: false });
  g.box(0.07, 0.055, 0.045, C.accent, 0, 0.09, -0.25);
  g.at(null);
  const head = g.build(neck, 'head');
  head.receiveShadow = false;                      // the brim's shadow on the face reads as a beard at this size

  // eyes: their own small mesh so a blink is one scale
  g = new Geo();
  g.at(TRS(0, 0, 0, 0, 0, 0, HS, HS, HS));
  for (const s of [1, -1]) {
    g.add(new THREE.CylinderGeometry(0.031, 0.031, 0.02, 6), TRS(s * 0.08, 0, 0.187, Math.PI / 2, 0, 0, 1, 1, 1.5), C.eye);
    g.box(0.016, 0.018, 0.01, C.eyeLight, s * 0.08 + 0.01, 0.018, 0.195);
  }
  g.at(null);
  const eyes = g.build(neck, 'eyes', false); eyes.position.set(0, HY + 0.004, HZ);

  // bandana tails: two links that trail behind
  const tail1 = grp(neck, 0, HY + 0.095, HZ - 0.285, 'bandana-tail-1');
  g = new Geo();
  g.box(0.05, 0.13, 0.014, C.accent, -0.035, -0.06, -0.006, 0.1, 0, -0.3);
  g.box(0.05, 0.13, 0.014, C.accent, 0.035, -0.06, -0.006, 0.1, 0, 0.3);
  g.build(tail1, 'bandana-tail-1-mesh');
  const tail2 = grp(tail1, 0, -0.118, -0.012, 'bandana-tail-2');
  g = new Geo();
  g.prism([[-0.085, -0.007], [-0.03, -0.007], [-0.03, 0.007], [-0.085, 0.007]], -0.13, 0, C.accent);
  g.prism([[0.03, -0.007], [0.085, -0.007], [0.085, 0.007], [0.03, 0.007]], -0.12, 0, C.accent);
  g.build(tail2, 'bandana-tail-2-mesh');

  // ---- straw hat: wide floppy brim, band, ribbon ends off the back ----
  const hat = grp(neck, 0, 0.25, 0, 'hat');
  const hatPivot = grp(hat, 0, 0, 0, 'hat-pivot');           // secondary motion moves this, never `hat`
  g = new Geo();
  const brim = (i, a) => (i <= 3 ? [1 + 0.04 * Math.sin(3 * a + 0.7) + 0.025 * Math.sin(5 * a + 2), (i <= 2 ? 0.028 : 0.012) * Math.sin(2 * a + 0.4) - (i <= 2 ? 0.012 : 0)] : [1, 0]);
  g.loft([[-0.03, 0.4, 0.42], [-0.008, 0.45, 0.47], [0.006, 0.435, 0.455], [0.03, 0.31, 0.325], [0.05, 0.205, 0.21],
    [0.105, 0.195, 0.2], [0.175, 0.172, 0.178], [0.212, 0.105, 0.11]], 12,
  [C.hatEdge, C.hatEdge, C.hatLight, C.hat, C.accent, C.hat, C.hatLight], { f: brim, capBCol: C.hatEdge, capTCol: C.hatLight });
  const hatMesh = g.build(hatPivot, 'hat-mesh');
  hatMesh.position.set(0, 0.022, -0.025); hatMesh.rotation.x = -0.13;
  const ribbon = grp(hatMesh, 0, 0.07, -0.2, 'hat-ribbon');
  g = new Geo();
  g.box(0.05, 0.012, 0.3, C.accent, -0.045, -0.035, -0.16, 0.16, 0.22, 0);
  g.box(0.05, 0.012, 0.26, C.accent, 0.04, -0.03, -0.14, 0.14, -0.2, 0);
  g.box(0.07, 0.05, 0.04, C.accent, 0, 0, 0);
  g.build(ribbon, 'hat-ribbon-mesh');

  // ---- diving mask and snorkel (player.js shows it in the water) ----
  const mask = grp(neck, 0, 0, 0, 'mask');
  g = new Geo();
  g.at(headM);
  g.box(0.31, 0.135, 0.075, C.mask, 0, 0.012, 0.168);
  g.box(0.26, 0.09, 0.02, C.glass, 0, 0.012, 0.208);
  g.box(0.05, 0.02, 0.012, C.glint, 0.07, 0.035, 0.216, 0, 0, 0.5);
  g.box(0.075, 0.06, 0.085, C.mask, 0, -0.06, 0.2);
  g.loft([[-0.02, 0.224, 0.226, -0.03], [0.035, 0.224, 0.226, -0.03]], 10, C.gear, { capB: false, capT: false });
  // snorkel on the right (-x): mouthpiece, tube leaning back, bright tip
  g.add(new THREE.CylinderGeometry(0.024, 0.024, 0.17, 6), TRS(-0.165, -0.115, 0.1, Math.PI / 2, 0, 0.95), C.gear);
  g.at(TRS(-0.238, HY - 0.12, HZ + 0.03, -0.32));
  g.loft([[0, 0.03, 0.03], [0.36, 0.03, 0.03]], 6, C.snorkel);
  g.loft([[0.36, 0.036, 0.036], [0.45, 0.036, 0.036]], 6, C.finTrim);
  g.at(null);
  g.build(mask, 'mask-mesh');

  // ---- arms: rolled sleeves, bare forearms, mitten hands ----
  const arm = (side) => {
    const sh = grp(pelvis, side * 0.31, 0.5, 0, 'shoulder'); sh.rotation.order = 'ZXY';
    let a = new Geo();
    a.loft([[-0.31, 0.066, 0.07], [-0.23, 0.076, 0.08]], 8, C.skin, { capT: false });
    a.loft([[-0.25, 0.1, 0.103], [-0.232, 0.111, 0.114], [-0.196, 0.111, 0.114], [-0.185, 0.1, 0.103]], 8, C.trim);   // rolled cuff
    a.loft([[-0.19, 0.094, 0.097], [-0.05, 0.103, 0.107], [0.005, 0.1, 0.1], [0.055, 0.06, 0.065]], 8, C.shirt, { capB: false });
    a.build(sh, 'upper-arm');
    const el = grp(sh, 0, -0.3, 0, 'elbow');
    a = new Geo();
    a.loft([[-0.27, 0.064, 0.066], [-0.1, 0.083, 0.087], [0.0, 0.076, 0.08], [0.035, 0.05, 0.054]], 8, C.skin);
    if (side > 0) a.loft([[-0.262, 0.075, 0.077], [-0.232, 0.078, 0.08]], 8, C.accent, { capB: false, capT: false });   // cord bracelet
    // hand: a chunky fist, thumb forward
    a.loft([[-0.415, 0.04, 0.05, 0.005], [-0.385, 0.072, 0.086, 0.008], [-0.31, 0.08, 0.094, 0.008], [-0.255, 0.056, 0.062, 0]], 8, C.skin);
    a.box(0.05, 0.075, 0.05, C.skin, -side * 0.02, -0.32, 0.095, 0.5);
    a.build(el, 'forearm');
    const hand = grp(el, 0, -0.3, 0, 'hand');
    return { sh, el, hand };
  };

  // ---- legs: baggy shorts, bare shins, sandals; fins for the water ----
  const leg = (side) => {
    const hip = grp(pelvis, side * 0.12, 0, 0, 'hip'); hip.rotation.order = 'ZXY';
    let l = new Geo();
    l.loft([[-0.43, 0.085, 0.09], [-0.3, 0.095, 0.1]], 8, C.skin, { capT: false });
    l.loft([[-0.335, 0.143, 0.15, 0, side * 0.012], [-0.3, 0.143, 0.15, 0, side * 0.012], [-0.06, 0.128, 0.142, 0, side * 0.004], [0.04, 0.11, 0.125]], 8,
      [C.shortsTrim, C.shorts, C.shorts], { capBCol: C.belt });
    l.build(hip, 'thigh');
    const knee = grp(hip, 0, -0.4, 0, 'knee');
    l = new Geo();
    l.loft([[-0.41, 0.066, 0.07], [-0.33, 0.072, 0.078], [-0.16, 0.098, 0.104, -0.012], [0.0, 0.09, 0.096], [0.04, 0.06, 0.064]], 8, C.skin);
    l.build(knee, 'shin');
    const foot = grp(knee, 0, -0.41, 0, 'foot');
    l = new Geo();
    const sole = [[-0.058, -0.085], [0.058, -0.085], [0.08, 0.09], [0.064, 0.2], [0, 0.225], [-0.064, 0.2], [-0.08, 0.09]];
    const top = sole.map(([x, z]) => [x * 0.86, z * 0.93 + 0.004]);
    l.prism(sole, -0.05, -0.028, C.sandal);
    l.prism(top, -0.028, 0.022, C.skin);
    l.box(0.165, 0.03, 0.045, C.accent, 0, 0.022, 0.085);              // sandal strap
    l.box(0.15, 0.028, 0.03, C.sandal, 0, 0.02, -0.07);                // heel strap
    l.build(foot, 'foot-mesh');
    l = new Geo();
    l.prism([[-0.085, -0.1], [0.085, -0.1], [0.09, 0.215], [-0.09, 0.215]], -0.056, 0.04, C.gear);                                     // foot pocket
    l.prism([[-0.075, 0.16], [0.075, 0.16], [0.125, 0.42], [0.185, 0.76], [0.06, 0.7], [0, 0.66], [-0.06, 0.7], [-0.185, 0.76], [-0.125, 0.42]], -0.05, -0.022, C.fin);
    l.box(0.035, 0.016, 0.42, C.finTrim, 0, -0.016, 0.42);
    l.box(0.03, 0.014, 0.3, C.finTrim, 0.085, -0.017, 0.5, 0, 0.16, 0);
    l.box(0.03, 0.014, 0.3, C.finTrim, -0.085, -0.017, 0.5, 0, -0.16, 0);
    const fin = l.build(foot, 'fin');
    return { hip, knee, foot, fin };
  };
  const L = arm(1), R = arm(-1), LL = leg(1), RL = leg(-1);
  // Grip point in the right hand. Tools attach here; same place and axes as the first character.
  const handTool = grp(R.hand, 0, -0.02, 0.02, 'player-hand');

  // ---- stats ----
  let triangles = 0, meshes = 0;
  root.traverse((o) => { if (o.isMesh) { meshes++; triangles += o.geometry.attributes.position.count / 3; } });

  // ---- secondary motion (no allocations) ----
  const S = {
    t: 0, ph: 0, lastSpeed: 0, blinkAt: 2.6, blinkT: -1, seed: (opts.seed ?? 7) * 2654435761 >>> 0, back: 0,
    hatX: { x: 0, v: 0 }, hatZ: { x: 0, v: 0 }, ribX: { x: 0, v: 0 }, ribY: { x: 0, v: 0 },
    t1x: { x: 0, v: 0 }, t1z: { x: 0, v: 0 }, t2x: { x: 0, v: 0 }, t2z: { x: 0, v: 0 }, bagX: { x: 0, v: 0 }, bagZ: { x: 0, v: 0 },
  };
  const rand = () => { S.seed = (Math.imul(S.seed, 1664525) + 1013904223) >>> 0; return S.seed / 4294967296; };
  function updateSecondary(dt, ctx) {
    dt = clamp(dt || 0, 0, 0.05);
    const speed = ctx?.speed ?? 0, yawRate = clamp(ctx?.yawRate ?? 0, -8, 8);
    const water = ctx?.water ?? mask.visible, mode = ctx?.mode ?? (water ? 'swim' : 'walk');
    const t = ctx?.t ?? (S.t += dt);
    const accel = dt > 0 ? clamp((speed - S.lastSpeed) / dt, -30, 30) : 0; S.lastSpeed = speed;
    const run = clamp(speed / 6, 0, 1);
    S.ph += speed * dt * (TAU / (speed > 3.5 ? 2.3 : 1.55));
    const step = water ? 0 : Math.sin(S.ph * 2) * Math.min(1, speed * 0.5);     // twice per stride

    // blink (and a double blink now and then)
    if (S.blinkT < 0 && t >= S.blinkAt) S.blinkT = 0;
    if (S.blinkT >= 0) {
      S.blinkT += dt;
      const u = S.blinkT / 0.13;
      eyes.scale.y = u >= 1 ? 1 : Math.max(0.08, Math.abs(1 - 2 * u));
      if (u >= 1) { S.blinkT = -1; S.blinkAt = t + (rand() < 0.2 ? 0.18 : 2.2 + rand() * 3.2); }
    } else if (S.blinkAt - t > 8) S.blinkAt = t + 1;      // the clock jumped (load, test hook)

    // hat: leans back when you speed up, into a turn, nods with each step; pushed back on the head while the mask is on
    const wantBack = mask.visible ? 1 : 0;
    S.back += (wantBack - S.back) * (1 - Math.exp(-7 * dt));
    if (Math.abs(wantBack - S.back) < 0.002) S.back = wantBack;
    spring(S.hatX, -accel * 0.012 - run * 0.07 + step * 0.03, 90, 9, dt);
    spring(S.hatZ, -yawRate * 0.035, 70, 8, dt);
    const b = S.back, e = b * b * (3 - 2 * b);
    hatPivot.position.set(0, -0.035 * e, -0.085 * e);
    hatPivot.rotation.set(clamp(S.hatX.x, -0.35, 0.35) - 0.42 * e + (water ? Math.sin(t * 1.7) * 0.04 * e : 0), 0, clamp(S.hatZ.x, -0.3, 0.3));

    // ribbon ends on the hat and the bandana tails: stream back with speed, swing out in a turn, flutter
    const flut = Math.sin(t * 9.3) * 0.5 + Math.sin(t * 14.1 + 1) * 0.3;
    const drift = water ? 0.25 + Math.sin(t * 1.3) * 0.18 : 0;
    spring(S.ribX, clamp(speed * 0.06 + flut * run * 0.12 + accel * 0.008, -0.3, 0.6), 60, 7, dt);
    spring(S.ribY, clamp(yawRate * 0.12 + flut * 0.05 * run + Math.sin(t * 1.1) * 0.04, -0.7, 0.7), 40, 6, dt);
    ribbon.rotation.set(-S.ribX.x, S.ribY.x, 0);
    const lift = water ? drift : clamp(speed * 0.2, 0, 1.25) + flut * run * 0.18;
    spring(S.t1x, lift + accel * 0.01 - step * 0.05, 55, 6.5, dt);
    spring(S.t1z, clamp(-yawRate * 0.16, -0.8, 0.8) + (water ? Math.sin(t * 0.9) * 0.15 : Math.sin(t * 1.4) * 0.03), 40, 6, dt);
    spring(S.t2x, S.t1x.x * 0.45 + flut * run * 0.25 + (water ? Math.sin(t * 1.6 + 1) * 0.2 : 0), 38, 5, dt);
    spring(S.t2z, S.t1z.x * 0.7, 30, 5, dt);
    tail1.rotation.set(clamp(S.t1x.x, -0.3, 1.5), 0, clamp(S.t1z.x, -1, 1));
    tail2.rotation.set(clamp(S.t2x.x, -0.8, 1.0), 0, clamp(S.t2z.x, -1, 1));

    // creel: bounces on its strap with each step, swings out in a turn, floats a little in the water
    spring(S.bagX, (water ? 0.18 + Math.sin(t * 1.2) * 0.06 : step * 0.16 * (0.5 + run)) + accel * 0.006, 80, 8, dt);
    spring(S.bagZ, clamp(yawRate * 0.05, -0.3, 0.3) + (water ? 0 : Math.cos(S.ph) * 0.05 * Math.min(1, speed)), 60, 8, dt);
    bag.rotation.set(clamp(S.bagX.x, -0.2, 0.6), 0, clamp(S.bagZ.x, -0.4, 0.4));
    void mode;
  }

  return { root, pelvis, torso, neck, head, hat, mask, L, R, LL, RL, hand: handTool, mats: { body: material() },
    updateSecondary, stats: { triangles, meshes }, palette: C,
    parts: { bag, eyes, tail1, tail2, hatPivot, hatMesh, ribbon } };
}

// A seated pose for the helm (the boat's stand-in sailor could use it): sitting, right hand back on the tiller.
// Lower the root by about 0.42 m so the seat of the shorts rests on the thwart.
export function poseSeated(rig) {
  rig.pelvis.position.y = 0.86; rig.pelvis.rotation.set(-0.08, 0, 0);
  rig.neck.rotation.x = 0.05;
  rig.LL.hip.rotation.set(-1.45, 0, 0.16); rig.RL.hip.rotation.set(-1.45, 0, -0.16);
  rig.LL.knee.rotation.x = 1.5; rig.RL.knee.rotation.x = 1.5;
  rig.LL.foot.rotation.x = 0; rig.RL.foot.rotation.x = 0;
  rig.L.sh.rotation.set(-0.5, 0, 0.12); rig.L.el.rotation.x = -0.9;
  rig.R.sh.rotation.set(0.75, 0, -0.3); rig.R.el.rotation.x = -0.35;
  rig.mask.visible = false; rig.LL.fin.visible = rig.RL.fin.visible = false; rig.hat.visible = true;
  return rig;
}
