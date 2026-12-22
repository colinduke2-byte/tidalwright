// Tidewright ship's pet: the models and their animation (the behaviour is in pet.js).
// A stylised low-poly cat and parrot, built in code as ONE skinned mesh each (one draw call, one more in the shadow pass),
// vertex coloured, toon shaded like the sailors. No imported assets.
//
//   buildPet(type, coat) -> rig   type 'cat' | 'parrot'; coat 0..2 (cat) or 0..1 (parrot)
//   rig = { root (Group, origin at the feet, facing +z), mesh, bones, tris, type, coat, anim (PetAnim), treat (a small fish Mesh) }
//   rig.anim.update(dt, want)     poses the bones. want = { post, walk, lookY, lookX, wag, purr, eat, flap, ruffle, squawk, hop, ... }
//   COATS, COAT_NAMES             the looks on offer
//
// Cost: the cat is about 3,400 triangles and the parrot about 2,300, each one skinned draw call (plus the shadow pass).
// Nothing allocates per frame.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export const COAT_NAMES = {
  cat: ['ginger', 'grey tabby', 'black and white'],
  parrot: ['green', 'red and blue'],
};

const CAT_COATS = [
  { fur: '#dc8a3c', stripe: '#a95d21', light: '#f6e8d0', nose: '#e8908e', ear: '#e9a29a', iris: '#9fd860', line: '#5a3018', collar: '#2f7f9a' },
  { fur: '#8f969f', stripe: '#5c636d', light: '#ebe7df', nose: '#d99aa0', ear: '#d9a4a8', iris: '#e0c24a', line: '#33363c', collar: '#b8463a' },
  { fur: '#24262c', stripe: '#24262c', light: '#f6f3ec', nose: '#d99aa0', ear: '#c98e94', iris: '#a6d86a', line: '#101114', collar: '#c0392f' },
];
const PARROT_COATS = [
  { body: '#4aa84a', belly: '#8fd06a', wing: '#2f8a3f', tip: '#2b63b8', crown: '#e8503a', cheek: '#f2d24a', beak: '#f0e6d0', beakDark: '#6b6b70', tail: '#3b7fd0', feet: '#8a8a92', eye: '#1c1c20', breast: '#86ca62', mid: '#46a04e', tip2: '#3f7fd6', ring: '#fdfaf0' },
  { body: '#e0432f', belly: '#f26a3a', wing: '#2b63b8', tip: '#f2c230', crown: '#e0432f', cheek: '#f4efe6', beak: '#f2ece0', beakDark: '#3a3a40', tail: '#c23222', feet: '#55555c', eye: '#1c1c20', breast: '#ef6236', mid: '#f2c230', tip2: '#3f86dc', ring: '#f2c230' },
];

// ---------------------------------------------------------------------------------------------
// Geometry: pieces in model space, each welded to one bone (rigid skinning; the pieces overlap at the joints).
// ---------------------------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();

class Parts {
  constructor(boneIndex) { this.bi = boneIndex; this.P = []; this.N = []; this.C = []; this.S = []; this.W = []; this.I = []; this.nv = 0; this.tris = 0; }
  _add(geo, hex, bone) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index, b = this.bi[bone];
    if (b === undefined) throw new Error('pet-model: no bone ' + bone);
    _c.set(hex);
    for (let i = 0; i < pos.count; i++) {
      this.P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); this.N.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      this.C.push(_c.r, _c.g, _c.b); this.S.push(b, b); this.W.push(0);
    }
    for (let i = 0; i < idx.count; i++) this.I.push(idx.getX(i) + this.nv);
    this.nv += pos.count; this.tris += idx.count / 3; geo.dispose();
  }
  /** An ellipsoid at (x, y, z) with radii (rx, ry, rz), turned by (ax, ay, az). */
  blob(bone, x, y, z, rx, ry, rz, hex, ax = 0, ay = 0, az = 0, w = 8, h = 6) {
    const g = new THREE.SphereGeometry(1, w, h);
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(ax, ay, az, 'YXZ')), _s.set(rx, ry, rz)); g.applyMatrix4(_m);
    this._add(g, hex, bone);
  }
  /** A tapered tube from p0 to p1 (radius r0 at p0, r1 at p1), open ends hidden inside the joints. */
  limb(bone, p0, p1, r0, r1, hex, seg = 6) {
    _d.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = _d.length(); if (len < 1e-5) return;
    const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false);
    _q.setFromUnitVectors(_up, _d.normalize());
    _m.compose(_v.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), _q, _s.set(1, 1, 1)); g.applyMatrix4(_m);
    this._add(g, hex, bone);
  }
  /** A cone from its base centre p0 to its tip p1. */
  cone(bone, p0, p1, r, hex, seg = 5, flat = 1) {
    _d.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]); const len = _d.length();
    const g = new THREE.ConeGeometry(r, len, seg, 1, false);
    _q.setFromUnitVectors(_up, _d.normalize());
    _m.compose(_v.set((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2), _q, _s.set(1, 1, 1));
    if (flat !== 1) _m.multiply(new THREE.Matrix4().makeScale(flat, 1, 1 / flat));
    g.applyMatrix4(_m); this._add(g, hex, bone);
  }
  box(bone, x, y, z, w, h, d, hex, ax = 0, ay = 0, az = 0) {
    const g = new THREE.BoxGeometry(1, 1, 1);
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(ax, ay, az, 'YXZ')), _s.set(w, h, d)); g.applyMatrix4(_m);
    this._add(g, hex, bone);
  }
  /** One smooth skin over rings: rings [{ c: [x, y, z], u: [x, y, z] (half-axis toward angle 90), s: half-width in x, a, b (bones), w (share of b) }],
   *  n round, col(i, k) the colour of the patch between ring i and i + 1 at step k. dent(i, angle) scales a point's distance from its ring's centre. */
  skin(rings, n, col, dent = null) {
    const G = rings.map((r, i) => Array.from({ length: n }, (_, k) => { const t = k / n * TAU, q = dent ? dent(i, t) : 1, cs = Math.cos(t) * q, sn = Math.sin(t) * q; return [r.c[0] + r.s * cs, r.c[1] + r.u[1] * sn, r.c[2] + r.u[2] * sn]; }));
    const N = G.map((g) => g.map(() => [0, 0, 0])), last = rings.length - 1, A = new THREE.Vector3(), B = new THREE.Vector3();
    for (let i = 0; i <= last; i++) for (let k = 0; k < n; k++) {
      const p = G[Math.min(last, i + 1)][k], q = G[Math.max(0, i - 1)][k], r = G[i][(k + 1) % n], o = G[i][(k + n - 1) % n], c = rings[i].c;
      A.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); B.set(r[0] - o[0], r[1] - o[1], r[2] - o[2]); A.cross(B).normalize();
      if (i === 0 || i === last) { const m = rings[i === 0 ? 1 : last - 1].c; B.set(c[0] - m[0], c[1] - m[1], c[2] - m[2]).normalize(); A.lerp(B, 0.8).normalize(); }
      else if (A.x * (G[i][k][0] - c[0]) + A.y * (G[i][k][1] - c[1]) + A.z * (G[i][k][2] - c[2]) < 0) A.negate();
      N[i][k] = [A.x, A.y, A.z];
    }
    const put = (i, k) => { const p = G[i][k], m = N[i][k], r = rings[i]; this.P.push(...p); this.N.push(...m); this.C.push(_c.r, _c.g, _c.b); this.S.push(this.bi[r.a], this.bi[r.b ?? r.a]); this.W.push(r.b ? r.w : 0); return this.nv++; };
    for (let i = 0; i < last; i++) for (let k = 0; k < n; k++) {
      _c.set(col(i, k, (k + 0.5) / n * TAU)); const k2 = (k + 1) % n, a = put(i, k), b = put(i + 1, k), c = put(i, k2), d = put(i + 1, k2), g = G[i][k], h = G[i + 1][k], j = G[i][k2], q = G[i + 1][k2], m = N[i][k];
      A.set(q[0] - g[0], q[1] - g[1], q[2] - g[2]); B.set(j[0] - h[0], j[1] - h[1], j[2] - h[2]); A.cross(B);
      if (A.x * m[0] + A.y * m[1] + A.z * m[2] >= 0) this.I.push(a, b, d, a, d, c); else this.I.push(a, d, b, a, c, d); this.tris += 2;
      // (which way round is outward is measured, so a mirrored or a turned run needs no care)
    }
  }
  /** A flat piece seen from both sides (a whisker, a feather): corners in order. */
  leaf(bone, pts, hex, nx = 0, ny = 0, nz = 1) {
    _c.set(hex); const o = this.nv, b = this.bi[bone];
    for (const sd of [1, -1]) for (const p of pts) { this.P.push(...p); this.N.push(nx * sd, ny * sd, nz * sd); this.C.push(_c.r, _c.g, _c.b); this.S.push(b, b); this.W.push(0); this.nv++; }
    const n = pts.length; for (let i = 1; i < n - 1; i++) { this.I.push(o, o + i, o + i + 1, o + n, o + n + i + 1, o + n + i); this.tris += 2; }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.nv, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.S[i * 2]; si[i * 4 + 1] = this.S[i * 2 + 1]; sw[i * 4] = 1 - this.W[i]; sw[i * 4 + 1] = this.W[i]; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(this.I);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.25, 0), 1.2);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -0.2, -1), new THREE.Vector3(1, 1.2, 1));
    return g;
  }
}

// Bones: [name, parent, pivot x, y, z] in model space. Order is the skeleton's order.
function makeSkeleton(list) {
  const bones = {}, order = [], index = {}, pivot = {};
  for (const [name, parent, x, y, z] of list) {
    const b = new THREE.Bone(); b.name = name; b.rotation.order = 'YXZ'; pivot[name] = [x, y, z]; index[name] = order.length;
    const pp = parent ? pivot[parent] : [0, 0, 0];
    b.position.set(x - pp[0], y - pp[1], z - pp[2]);
    if (parent) bones[parent].add(b);
    bones[name] = b; order.push(b);
  }
  return { bones, order, index };
}

let _mat = null;
const petMaterial = () => _mat || (_mat = makeToonMaterial({ vertexColors: true, key: 'pet' }));

function finish(root, sk, parts, type, coat) {
  const geo = parts.geometry();
  const mesh = new THREE.SkinnedMesh(geo, petMaterial());
  mesh.name = 'ships-pet'; mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
  root.add(sk.bones.root); root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(sk.order), new THREE.Matrix4());
  const rig = { root, mesh, bones: sk.bones, tris: parts.tris, type, coat, treat: makeTreat() };
  root.add(rig.treat);
  return rig;
}

// A small fish for feeding (one tiny merged mesh, drawn only while the pet eats it).
let _treatGeo = null;
function makeTreat() {
  if (!_treatGeo) {
    const P = [], N = [], C = [], I = []; let nv = 0;
    const add = (g, hex) => { const p = g.attributes.position, n = g.attributes.normal; _c.set(hex); for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(_c.r, _c.g, _c.b); } for (let i = 0; i < g.index.count; i++) I.push(g.index.getX(i) + nv); nv += p.count; g.dispose(); };
    let g = new THREE.SphereGeometry(1, 7, 5); g.applyMatrix4(_m.compose(_v.set(0, 0, 0), _q.identity(), _s.set(0.03, 0.022, 0.085))); add(g, '#8fb4cc');
    g = new THREE.SphereGeometry(1, 7, 4); g.applyMatrix4(_m.compose(_v.set(0, -0.008, 0.005), _q.identity(), _s.set(0.027, 0.014, 0.078))); add(g, '#e8f1f4');
    g = new THREE.ConeGeometry(0.03, 0.05, 4); g.applyMatrix4(_m.compose(_v.set(0, 0, -0.1), _q.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI / 2), _s.set(1, 1, 1))); add(g, '#7a9ab4');
    _treatGeo = new THREE.BufferGeometry();
    _treatGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); _treatGeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    _treatGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); _treatGeo.setIndex(I);
  }
  const m = new THREE.Mesh(_treatGeo, petMaterial()); m.name = 'pet-treat'; m.visible = false; m.castShadow = false; m.frustumCulled = false;
  return m;
}

// ---------------------------------------------------------------------------------------------
// The cat. Metres, nose toward +z, feet on y = 0, the right side is -x.
// ---------------------------------------------------------------------------------------------
const CAT_BONES = [
  ['root', null, 0, 0, 0],
  ['hips', 'root', 0, 0.21, -0.13],
  ['chest', 'hips', 0, 0.215, 0.07],
  ['head', 'chest', 0, 0.27, 0.19],
  ['earL', 'head', 0.05, 0.37, 0.19], ['earR', 'head', -0.05, 0.37, 0.19],
  ['eyeL', 'head', 0.037, 0.305, 0.262], ['eyeR', 'head', -0.037, 0.305, 0.262],
  ['tail1', 'hips', 0, 0.235, -0.235], ['tail2', 'tail1', 0, 0.29, -0.31], ['tail3', 'tail2', 0, 0.38, -0.335],
  ['fl1', 'chest', 0.058, 0.2, 0.1], ['fl2', 'fl1', 0.058, 0.115, 0.115],
  ['fr1', 'chest', -0.058, 0.2, 0.1], ['fr2', 'fr1', -0.058, 0.115, 0.115],
  ['bl1', 'hips', 0.066, 0.19, -0.16], ['bl2', 'bl1', 0.066, 0.105, -0.115],
  ['br1', 'hips', -0.066, 0.19, -0.16], ['br2', 'br1', -0.066, 0.105, -0.115],
];

export function buildCat(coat = 0) {
  const C = CAT_COATS[coat % CAT_COATS.length], sk = makeSkeleton(CAT_BONES), P = new Parts(sk.index);
  const tux = coat === 2;
  // one coat of fur from the rump to the neck, bending between the hips, the chest and the head; a pale belly and bib, stripes over the back
  const R = (z, y, sx, sy, a, b, w, tilt = 0) => ({ c: [0, y, z], u: [0, sy * Math.cos(tilt), -sy * Math.sin(tilt)], s: sx, a, b, w });
  P.skin([R(-0.268, 0.222, 0.012, 0.012, 'hips'), R(-0.252, 0.215, 0.055, 0.056, 'hips'), R(-0.215, 0.203, 0.081, 0.083, 'hips'), R(-0.17, 0.197, 0.09, 0.093, 'hips'), R(-0.13, 0.196, 0.09, 0.094, 'hips'), R(-0.09, 0.196, 0.085, 0.089, 'hips', 'chest', 0.2),
    R(-0.05, 0.197, 0.081, 0.085, 'hips', 'chest', 0.45), R(-0.01, 0.2, 0.08, 0.085, 'hips', 'chest', 0.75), R(0.03, 0.205, 0.083, 0.089, 'chest'), R(0.07, 0.21, 0.084, 0.092, 'chest', 'head', 0.03), R(0.108, 0.218, 0.077, 0.088, 'chest', 'head', 0.12, 0.25),
    R(0.137, 0.237, 0.065, 0.074, 'chest', 'head', 0.4, 0.5), R(0.16, 0.262, 0.058, 0.062, 'chest', 'head', 0.75, 0.7), R(0.172, 0.286, 0.05, 0.05, 'head', null, 0, 0.8)], 14,
    (i, k, t) => { const up = Math.sin(t); if (up < -0.55 || (tux && i >= 8 && up < 0.35 && i < 12)) return C.light; return !tux && up > (i % 4 === 1 ? 0.75 : 0.2) && (i % 2 === 1) && i > 0 && i < 11 ? C.stripe : C.fur; });
  // a collar with a small brass bell
  P.skin([R(0.125, 0.246, 0.078, 0.084, 'chest', 'head', 0.42, 0.55), R(0.141, 0.256, 0.0745, 0.079, 'chest', 'head', 0.6, 0.6)], 14, () => C.collar);
  P.blob('head', 0, 0.193, 0.18, 0.013, 0.013, 0.013, '#e0b84a', 0, 0, 0, 7, 5);
  // head: skull, cheeks, a short muzzle in two pads, chin, nose, mouth, whiskers, ears, eyes
  P.blob('head', 0, 0.304, 0.2, 0.08, 0.066, 0.072, C.fur, 0, 0, 0, 14, 10);
  for (const s of [1, -1]) P.blob('head', 0.042 * s, 0.285, 0.212, 0.046, 0.041, 0.05, C.fur, 0, 0.3 * s, 0, 10, 7);
  for (const s of [1, -1]) P.blob('head', 0.017 * s, 0.28, 0.263, 0.025, 0.021, 0.026, C.light, 0, 0, 0, 9, 6);
  P.blob('head', 0, 0.264, 0.254, 0.022, 0.014, 0.022, C.light, 0, 0, 0, 8, 5);
  P.blob('head', 0, 0.303, 0.262, 0.015, 0.016, 0.026, tux ? C.light : C.fur, 0.35, 0, 0, 8, 5);      // the bridge of the nose
  P.leaf('head', [[-0.011, 0.299, 0.2885], [0.011, 0.299, 0.2885], [0.003, 0.289, 0.292], [-0.003, 0.289, 0.292]], C.nose, 0, 0.35, 0.94);
  P.leaf('head', [[-0.0009, 0.289, 0.2915], [0.0009, 0.289, 0.2915], [0.0009, 0.275, 0.2912], [-0.0009, 0.275, 0.2912]], C.line, 0, 0, 1);
  for (const s of [1, -1]) P.leaf('head', [[0, 0.2768, 0.2912], [0, 0.2748, 0.2912], [0.0135 * s, 0.2692, 0.2872], [0.0143 * s, 0.2706, 0.2872]], C.line, 0, 0, 1);
  for (const s of [1, -1]) for (const [dy, l] of [[0.012, 0.075], [0, 0.082], [-0.011, 0.07]]) P.leaf('head', [[0.03 * s, 0.28 + dy * 0.4, 0.274], [0.03 * s, 0.2822 + dy * 0.4, 0.274], [(0.03 + l) * s, 0.281 + dy * 1.6, 0.25]], '#f4efe6', 0, 0.3, 0.95);
  if (tux) P.blob('head', 0, 0.335, 0.243, 0.013, 0.034, 0.022, C.light, -0.6, 0, 0, 8, 5);   // the white blaze
  else for (const s of [-1, 0, 1]) P.leaf('head', [[0.019 * s - 0.006, 0.3725 - Math.abs(s) * 0.004, 0.216], [0.019 * s + 0.006, 0.3725 - Math.abs(s) * 0.004, 0.216], [0.015 * s + 0.0045, 0.349, 0.2555], [0.015 * s - 0.0045, 0.349, 0.2555]], C.stripe, 0, 0.75, 0.66);
  if (!tux) for (const s of [1, -1]) for (const dy of [0, -0.017]) P.leaf('head', [[0.0835 * s, 0.299 + dy, 0.228], [0.0835 * s, 0.291 + dy, 0.228], [0.0875 * s, 0.293 + dy, 0.198], [0.0875 * s, 0.301 + dy, 0.198]], C.stripe, s * 0.96, 0, 0.28);
  for (const s of [1, -1]) {
    const eb = s > 0 ? 'earL' : 'earR', ft = [0.078 * s, 0.425, 0.186], ib = [0.022 * s, 0.357, 0.205], ob = [0.081 * s, 0.327, 0.19], bk = [0.055 * s, 0.35, 0.165], md = [0.06 * s, 0.362, 0.196];
    // each ear a hollow, turned a little outward: the back in fur, the inside pink with a pale tuft
    P.leaf(eb, [ib, bk, ft], C.fur, -0.5 * s, 0.3, -0.8); P.leaf(eb, [bk, ob, ft], C.fur, 0.75 * s, 0.1, -0.65);
    P.leaf(eb, [ib, md, ft], C.fur, 0.25 * s, 0.1, 0.96); P.leaf(eb, [md, ob, ft], C.fur, 0.25 * s, 0.1, 0.96);
    const L = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t), front = (p) => [p[0], p[1], p[2] + 0.003], gc = [0.0605 * s, 0.37, 0.194];
    P.leaf(eb, [ib, ft, ob].map((p) => front(L(p, gc, 0.3))), C.ear, 0.25 * s, 0.1, 0.96);
    P.leaf(eb, [[0.034 * s, 0.356, 0.21], [0.05 * s, 0.348, 0.212], [0.055 * s, 0.383, 0.2]], C.light, 0, 0.3, 0.95);
    const ey = s > 0 ? 'eyeL' : 'eyeR';
    P.blob(ey, 0.037 * s, 0.305, 0.2565, 0.0225, 0.0205, 0.0115, C.line, 0, 0.42 * s, 0.22 * s, 10, 6);          // the dark rim
    P.blob(ey, 0.0372 * s, 0.305, 0.2595, 0.0193, 0.0172, 0.0115, C.iris, 0, 0.42 * s, 0.22 * s, 10, 6);
    P.blob(ey, 0.0375 * s, 0.305, 0.2665, 0.0062, 0.0148, 0.0055, '#17181c', 0, 0.42 * s, 0, 8, 5);
    P.blob(ey, 0.0425 * s - 0.001, 0.3115, 0.2705, 0.0034, 0.0036, 0.0026, '#ffffff', 0, 0, 0, 5, 4);              // the light in it
  }
  // tail: one tapering brush over its three bones, ringed on the striped cats, with a tip of its own colour
  const tl = (y, z, r, a, b, w, dy, dz) => ({ c: [0, y, z], u: [0, r * -dz, r * dy], s: r, a, b, w });
  P.skin([tl(0.222, -0.215, 0.032, 'tail1', null, 0, 0.55, -0.83), tl(0.252, -0.262, 0.03, 'tail1', null, 0, 0.6, -0.8), tl(0.278, -0.297, 0.03, 'tail1', 'tail2', 0.35, 0.7, -0.7), tl(0.305, -0.317, 0.03, 'tail1', 'tail2', 0.75, 0.88, -0.45), tl(0.335, -0.327, 0.031, 'tail2', null, 0, 0.96, -0.26),
    tl(0.366, -0.334, 0.031, 'tail2', 'tail3', 0.4, 1, -0.05), tl(0.396, -0.334, 0.031, 'tail2', 'tail3', 0.8, 1, 0.1), tl(0.428, -0.329, 0.03, 'tail3', null, 0, 0.98, 0.18), tl(0.46, -0.322, 0.026, 'tail3', null, 0, 0.96, 0.26), tl(0.482, -0.316, 0.016, 'tail3', null, 0, 0.95, 0.3), tl(0.492, -0.312, 0.003, 'tail3', null, 0, 0.95, 0.3)], 9,
    (i) => (i >= 7 ? (coat === 1 ? C.stripe : C.light) : !tux && i % 2 === 1 ? C.stripe : C.fur));
  // legs: upper (shoulder or thigh) and lower (shin and paw); paws and the front of the chest are light on the tuxedo and ginger
  for (const s of [1, -1]) {
    const f1 = s > 0 ? 'fl1' : 'fr1', f2 = s > 0 ? 'fl2' : 'fr2', b1 = s > 0 ? 'bl1' : 'br1', b2 = s > 0 ? 'bl2' : 'br2';
    const x = 0.058 * s, xb = 0.066 * s;
    const sock = tux || coat === 0 ? C.light : C.fur, pale = tux || coat === 0 ? C.light : C.fur;
    const lg = (px, y, z, r, a, b, w, k = 1) => ({ c: [px, y, z], u: [0, 0, r * k], s: r, a, b, w });
    P.skin([lg(x * 0.9, 0.225, 0.092, 0.03, f1, null, 0, 1.3), lg(x, 0.19, 0.1, 0.037, f1, null, 0, 1.25), lg(x, 0.15, 0.109, 0.033, f1, null, 0, 1.1), lg(x, 0.118, 0.115, 0.0285, f1, f2, 0.5), lg(x, 0.085, 0.12, 0.026, f2), lg(x, 0.045, 0.127, 0.0235, f2), lg(x, 0.015, 0.131, 0.025, f2)], 9,
      (i) => (i >= 4 ? sock : !tux && i === 2 ? C.stripe : C.fur));
    P.blob(f2, x, 0.0185, 0.143, 0.029, 0.0195, 0.036, pale, 0, 0, 0, 9, 6);
    P.blob(b1, xb * 1.02, 0.16, -0.146, 0.05, 0.074, 0.08, C.fur, 0.25, 0, 0, 11, 8);                // the thigh
    if (!tux) for (const dz of [-0.03, 0.012]) P.blob(b1, xb * 1.02 + 0.0085 * s, 0.168 - dz * 0.3, -0.146 + dz, 0.0445, 0.05, 0.0095, C.stripe, 0.25, 0, 0, 7, 5);
    P.skin([lg(xb, 0.135, -0.125, 0.036, b1, null, 0, 1.2), lg(xb, 0.105, -0.115, 0.031, b1, b2, 0.5, 1.1), lg(xb, 0.078, -0.142, 0.0255, b2), lg(xb, 0.05, -0.164, 0.021, b2), lg(xb, 0.03, -0.158, 0.0215, b2), lg(xb, 0.012, -0.145, 0.023, b2)], 9, (i) => (i >= 3 ? sock : C.fur));
    P.blob(b2, xb, 0.017, -0.124, 0.029, 0.019, 0.042, pale, 0, 0, 0, 9, 6);
    for (const [bb, px, pz] of [[f2, x, 0.176], [b2, xb, -0.0845]]) for (const q of [-0.0095, 0.0095]) P.leaf(bb, [[px + q - 0.0012, 0.026, pz - 0.003], [px + q + 0.0012, 0.026, pz - 0.003], [px + q + 0.0012, 0.008, pz + 0.0015], [px + q - 0.0012, 0.008, pz + 0.0015]], C.line, 0, 0.3, 0.95);      // the toes
  }
  const rig = finish(new THREE.Group(), sk, P, 'cat', coat);
  rig.root.name = 'ships-cat';
  rig.pivots = Object.fromEntries(CAT_BONES.map(([n, , x, y, z]) => [n, [x, y, z]]));
  rig.anim = new CatAnim(rig);
  return rig;
}

// ---------------------------------------------------------------------------------------------
// The parrot. A small green or macaw-coloured bird on a perch, origin between the feet, facing +z.
// ---------------------------------------------------------------------------------------------
const PARROT_BONES = [
  ['root', null, 0, 0, 0],
  ['body', 'root', 0, 0.13, 0],
  ['head', 'body', 0, 0.235, 0.04],
  ['jaw', 'head', 0, 0.255, 0.1],
  ['eyeL', 'head', 0.036, 0.262, 0.07], ['eyeR', 'head', -0.036, 0.262, 0.07],
  ['wingL', 'body', 0.075, 0.2, 0.0], ['wingR', 'body', -0.075, 0.2, 0.0],
  ['tail', 'body', 0, 0.115, -0.07],
  ['feet', 'root', 0, 0.045, 0.0],
];

export function buildParrot(coat = 0) {
  const C = PARROT_COATS[coat % PARROT_COATS.length], sk = makeSkeleton(PARROT_BONES), P = new Parts(sk.index);
  const green = coat === 0;
  // one plumage from the vent to the crown, bending at the neck: a paler breast, a bright crown and nape
  const R = (y, z, sx, sz, w = 0) => ({ c: [0, y, z], u: [0, 0, sz], s: sx, a: 'body', b: 'head', w });
  P.skin([R(0.038, -0.038, 0.012, 0.014), R(0.055, -0.03, 0.041, 0.042), R(0.085, -0.018, 0.06, 0.057), R(0.115, -0.008, 0.069, 0.066), R(0.145, 0, 0.0695, 0.068), R(0.175, 0.008, 0.063, 0.063), R(0.2, 0.016, 0.054, 0.055, 0.25), R(0.222, 0.026, 0.051, 0.052, 0.65),
    R(0.246, 0.035, 0.0545, 0.0555, 1), R(0.27, 0.039, 0.0555, 0.0565, 1), R(0.291, 0.038, 0.047, 0.049, 1), R(0.306, 0.034, 0.032, 0.035, 1), R(0.3135, 0.031, 0.012, 0.014, 1), R(0.315, 0.03, 0.0004, 0.0004, 1)], 14,
    (i, k, t) => { const fr = Math.sin(t); if (i >= 9 && (i >= 10 || fr > 0.55)) return C.crown; if (i < 6 && fr > 0.45) return (i + k) % 2 ? C.belly : C.breast; return C.body; });
  // a bare cheek with fine lines, a big hooked beak with its nostrils, a lower beak that opens
  for (const s of [1, -1]) {
    P.blob('head', 0.036 * s, 0.249, 0.068, 0.0185, 0.025, 0.026, C.cheek, 0, 0.5 * s, 0, 10, 7);
    for (const dy of [-0.004, -0.0115]) P.leaf('head', [[0.0535 * s, 0.251 + dy, 0.078], [0.0535 * s, 0.253 + dy, 0.078], [0.0578 * s, 0.2525 + dy, 0.059], [0.0578 * s, 0.2505 + dy, 0.059]], C.feet, s * 0.95, 0, 0.3);
    P.blob('head', 0.011 * s, 0.273, 0.115, 0.0035, 0.003, 0.003, C.beakDark, 0, 0, 0, 5, 4);
  }
  const bk = (y, z, sx, r, dy, dz) => ({ c: [0, y, z], u: [0, r * dz, -r * dy], s: sx, a: 'head' });
  P.skin([bk(0.262, 0.08, 0.029, 0.031, 0.1, 1), bk(0.261, 0.1, 0.0275, 0.0285, -0.15, 1), bk(0.254, 0.12, 0.0225, 0.0235, -0.5, 0.86), bk(0.241, 0.134, 0.016, 0.017, -0.85, 0.52), bk(0.226, 0.14, 0.009, 0.0095, -1, 0.1), bk(0.212, 0.138, 0.0015, 0.002, -1, -0.2)], 10, (i) => (i >= 3 ? C.beakDark : C.beak));
  P.blob('jaw', 0, 0.231, 0.103, 0.0185, 0.0125, 0.027, C.beakDark, 0.1, 0, 0, 9, 6);
  for (const s of [1, -1]) {
    const ey = s > 0 ? 'eyeL' : 'eyeR';
    P.blob(ey, 0.0445 * s, 0.265, 0.074, 0.0125, 0.013, 0.0125, C.ring, 0, 0, 0, 9, 6);
    P.blob(ey, 0.0495 * s, 0.265, 0.0775, 0.0088, 0.0095, 0.009, C.eye, 0, 0, 0, 8, 6);
    P.blob(ey, 0.0568 * s, 0.269, 0.0815, 0.0024, 0.0026, 0.0024, '#ffffff', 0, 0, 0, 5, 4);
  }
  // wings, folded against the sides: a rounded shoulder, two rows of coverts and four long flight feathers
  for (const s of [1, -1]) {
    const wb = s > 0 ? 'wingL' : 'wingR', fe = (y, z, l, w, ang, x, hex) => { const dy = -Math.cos(ang), dz = -Math.sin(ang), at = (u, v) => [x * s + (u > 0.6 ? 0.002 * s : 0), y + dy * l * u + -dz * w * v, z + dz * l * u + dy * w * v]; P.leaf(wb, [at(0, -0.8), at(0.35, -1), at(0.8, -0.75), at(1, 0), at(0.8, 0.75), at(0.35, 1), at(0, 0.8)], hex, s, 0.12, 0); };
    P.blob(wb, 0.062 * s, 0.176, -0.014, 0.02, 0.05, 0.05, C.wing, 0.35, 0, 0.1 * s, 10, 7);
    P.blob(wb, 0.066 * s, 0.135, -0.035, 0.016, 0.052, 0.046, C.wing, 0.5, 0, 0, 10, 7);
    for (let i = 0; i < 4; i++) fe(0.125 - i * 0.004, -0.02 - i * 0.014, 0.125 + i * 0.012, 0.0125, 0.62 + i * 0.09, 0.0785 - i * 0.002, i % 2 ? C.tip : C.tip2);
    for (let i = 0; i < 4; i++) fe(0.152 - i * 0.003, -0.002 - i * 0.017, 0.062, 0.0125, 0.42 + i * 0.12, 0.0835, i % 2 ? C.mid : C.wing);
    for (let i = 0; i < 3; i++) fe(0.187 - i * 0.004, 0.004 - i * 0.018, 0.05, 0.0125, 0.32 + i * 0.14, 0.0855, i % 2 ? C.wing : C.mid);
  }
  // tail: five long feathers, the middle ones longest, and a few short coverts over their roots
  for (const [i, x] of [[2, -0.026], [2, 0.026], [1, -0.014], [1, 0.014], [0, 0]]) { const l = 1 - i * 0.16, w = 0.0125, z1 = -0.05 - 0.115 * l, y1 = 0.105 - 0.125 * l, c = i % 2 ? C.wing : C.tail, up = (2 - i) * 0.003;
    P.leaf('tail', [[x * 0.5 - w * 0.7, 0.11 + up, -0.055], [x * 0.5 + w * 0.7, 0.11 + up, -0.055], [x + w, (0.11 + y1) / 2 + up, (-0.055 + z1) / 2], [x * 1.3 + w * 0.6, y1 + 0.012 + up, z1 + 0.01], [x * 1.35, y1 + up, z1], [x * 1.3 - w * 0.6, y1 + 0.012 + up, z1 + 0.01], [x - w, (0.11 + y1) / 2 + up, (-0.055 + z1) / 2]], c, 0, 0.68, -0.73); }
  P.blob('tail', 0, 0.098, -0.06, 0.028, 0.018, 0.034, C.body, -0.75, 0, 0, 9, 6);
  // feet: two short legs and toes
  for (const s of [1, -1]) {
    P.limb('feet', [0.03 * s, 0.1, 0], [0.03 * s, 0.02, 0.005], 0.014, 0.012, C.feet, 5);
    for (const [q, l, dz] of [[-0.35, 0.034, 1], [0.35, 0.034, 1], [0.2, 0.024, -1]]) P.limb('feet', [0.03 * s, 0.012, 0.004], [0.03 * s + Math.sin(q) * l, 0.007, 0.004 + dz * Math.cos(q) * l], 0.0085, 0.005, C.feet, 5);      // two toes ahead, one behind
    P.limb('feet', [0.03 * s, 0.115, -0.004], [0.03 * s, 0.06, 0], 0.026, 0.014, C.body, 7);      // the feathered thigh
  }
  const rig = finish(new THREE.Group(), sk, P, 'parrot', coat);
  rig.root.name = 'ships-parrot';
  rig.pivots = Object.fromEntries(PARROT_BONES.map(([n, , x, y, z]) => [n, [x, y, z]]));
  rig.anim = new ParrotAnim(rig);
  return rig;
}

export function buildPet(type, coat = 0) { return type === 'parrot' ? buildParrot(coat) : buildCat(coat); }

// ---------------------------------------------------------------------------------------------
// Poses. A pose is an object of channel values (radians, metres); missing channels are 0.
// ---------------------------------------------------------------------------------------------
const CAT_POSES = {
  stand: { t1x: -0.45, t2x: -0.15, t3x: 0.15, earL: 0, earR: 0, eye: 1 },
  // sitting upright on the haunches, front legs straight, tail curled round the feet
  sit: { y: -0.047, hipsx: -1.1, chestx: 0.82, headx: 0.12, fl1: 0.32, fl2: -0.15, fr1: 0.32, fr2: -0.15, bl1: 1.15, bl2: -1.6, br1: 1.15, br2: -1.6,
    t1x: 0.8, t1y: 0.9, t2y: 0.7, t3y: 0.6, t2x: 0.1, eye: 1 },
  // curled up asleep: low, legs tucked, tail round the nose
  sleep: { y: -0.115, hipsx: 0.0, hipsy: -0.75, chestx: 0.0, chesty: 0.35, headx: 0.55, heady: 0.95, headz: -0.25, fl1: 1.1, fl2: -1.7, fr1: 1.1, fr2: -1.7, bl1: 1.5, bl2: -2.0, br1: 1.5, br2: -2.0,
    t1x: -0.75, t1y: -1.1, t2y: -0.9, t3y: -0.8, t2x: -1.1, t3x: -0.8, earL: 0.3, earR: 0.3, eye: 0.06 },
  // low to the deck, ears back: hiding from a storm, or at a bowl
  crouch: { y: -0.085, hipsx: 0.25, chestx: 0.1, headx: -0.12, fl1: 0.9, fl2: -1.5, fr1: 0.9, fr2: -1.5, bl1: 1.3, bl2: -1.7, br1: 1.3, br2: -1.7,
    t1x: 0.1, t2x: 0.2, t3x: 0.2, earL: 0.55, earR: 0.55, eye: 0.75 },
  // front down, rump up
  stretch: { y: -0.01, hipsx: -0.28, chestx: 0.55, headx: 0.35, fl1: -0.2, fl2: -0.9, fr1: -0.2, fr2: -0.9, bl1: -0.1, bl2: 0.3, br1: -0.1, br2: 0.3, t1x: -0.9, t2x: -0.3, t3x: 0.2, eye: 0.3 },
  // head down to the deck, feet planted
  eat: { y: -0.03, hipsx: 0.12, chestx: 0.35, headx: 0.75, fl1: 0.1, fl2: -0.25, fr1: 0.1, fr2: -0.25, bl1: 0.35, bl2: -0.5, br1: 0.35, br2: -0.5, t1x: -0.1, t2x: -0.1, eye: 0.8 },
};
// Begging is sitting, looking up, with one front paw raised.
const CAT_BEG = { headx: -0.5, fl1: -0.9, fl2: 0.9 };

const CAT_KEYS = ['y', 'pitch', 'roll', 'hipsx', 'hipsy', 'hipsz', 'chestx', 'chesty', 'chestz', 'headx', 'heady', 'headz',
  't1x', 't1y', 't2x', 't2y', 't3x', 't3y', 'fl1', 'fl2', 'fr1', 'fr2', 'bl1', 'bl2', 'br1', 'br2', 'earL', 'earR', 'eye'];

class CatAnim {
  constructor(rig) {
    this.rig = rig; this.t = Math.random() * 10; this.ph = 0;
    this.w = { stand: 1, sit: 0, sleep: 0, crouch: 0, stretch: 0, eat: 0 };   // posture weights, damped
    this.beg = 0; this.walk = 0; this.look = { y: 0, x: 0 }; this.blinkT = 2 + Math.random() * 3; this.blink = 0; this.earFlick = 0; this.earT = 3;
    this.P = Object.fromEntries(CAT_KEYS.map((k) => [k, 0]));
    this.tailLift = 0; this.purrAmp = 0; this.lean = 0; this.stretchT = 0; this.earBack = 0; this.tailPuff = 0;
  }
  /** want: { post: 'stand'|'sit'|'sleep'|'crouch'|'stretch'|'eat', beg 0..1, walk 0..1.3 (stride speed), lookY, lookX (radians, relative to the body),
   *          wag 0..1 (tail energy), purr 0..1, ears 0..1 (back), brace (heel 0..1), tailUp 0..1 } */
  update(dt, want) {
    dt = clamp(dt, 0, 0.1); const A = this, P = A.P, W = A.w, B = A.rig.bones; A.t += dt;
    const post = want.post || 'stand';
    // posture weights glide to the target
    const rate = post === 'sleep' ? 2.4 : 5.5;
    let sum = 0;
    for (const k in W) { W[k] += ((k === post ? 1 : 0) - W[k]) * damp(rate, dt); sum += W[k]; }
    for (const k of CAT_KEYS) P[k] = 0;
    for (const k in W) { const w = W[k] / (sum || 1), pose = CAT_POSES[k]; if (w < 1e-3) continue; for (const c in pose) if (c in P) P[c] += pose[c] * w; }
    A.beg += ((want.beg || 0) - A.beg) * damp(5, dt);
    if (A.beg > 0.001) for (const c in CAT_BEG) P[c] += CAT_BEG[c] * A.beg * (W.sit / (sum || 1));
    // gait
    const wk = A.walk += ((want.walk || 0) - A.walk) * damp(8, dt), standing = W.stand / (sum || 1), moving = wk * standing;
    A.ph += dt * (4.5 + wk * 6.5) * (moving > 0.02 ? 1 : 0);
    const ph = A.ph;
    if (moving > 0.01) {
      const a = 0.55 * moving, bend = 0.7 * moving;
      const s1 = Math.sin(ph), s2 = Math.sin(ph + Math.PI), c1 = Math.cos(ph), c2 = Math.cos(ph + Math.PI);
      P.fl1 += a * s1; P.fl2 += -bend * Math.max(0, c1) - 0.1 * moving; P.br1 += a * s1; P.br2 += -bend * Math.max(0, c1) * 0.8;
      P.fr1 += a * s2; P.fr2 += -bend * Math.max(0, c2) - 0.1 * moving; P.bl1 += a * s2; P.bl2 += -bend * Math.max(0, c2) * 0.8;
      P.hipsy += 0.09 * moving * Math.sin(ph); P.chesty += -0.1 * moving * Math.sin(ph); P.y += 0.008 * moving * Math.abs(Math.cos(ph) * 2 - 0.5);
      P.headx += 0.05 * moving * Math.sin(ph * 2); P.t1x += 0.1 * moving * Math.sin(ph * 2);
    }
    // bracing against a heel: feet apart (the root leans the other way, in pet.js)
    // breathing and a slow body sway
    const br = Math.sin(A.t * 2.1) * 0.012 * (1 + 0.6 * W.sleep);
    P.chestx += br * 1.2; P.hipsx -= br * 0.4;
    // looking about: the head follows the target within the neck's reach, the body helps a little
    const look = A.look; look.y += (clamp(want.lookY || 0, -1.15, 1.15) - look.y) * damp(7, dt); look.x += (clamp(want.lookX || 0, -0.6, 0.6) - look.x) * damp(7, dt);
    const awake = 1 - W.sleep / (sum || 1);
    P.heady += look.y * awake; P.headx += look.x * awake; P.chesty += look.y * 0.15 * awake;
    // the tail: a slow sway; raised and curling when happy; low and still when worried; twitching when watching
    const wag = want.wag ?? 0.3, up = want.tailUp ?? 0.5;
    A.tailLift += (up - A.tailLift) * damp(3, dt);
    const sway = Math.sin(A.t * (1.4 + wag * 2.2)) * (0.1 + wag * 0.5);
    const tailFree = standing + 0.35 * (W.crouch / (sum || 1));
    P.t1x += A.tailLift * 0.5 * tailFree; P.t2x += A.tailLift * 0.35 * tailFree; P.t3x += A.tailLift * 0.35 * tailFree;
    P.t1y += sway * 0.7 * (1 - W.sleep / (sum || 1)); P.t2y += sway * 0.9 * (1 - W.sleep / (sum || 1)); P.t3y += sway * 1.2 * (1 - W.sleep / (sum || 1));
    if (post === 'sit') { P.t2y += Math.sin(A.t * 1.7) * 0.12; P.t3y += Math.sin(A.t * 2.4) * 0.2; }
    // ears: a flick now and again, back when worried or hiding
    A.earT -= dt; if (A.earT <= 0) { A.earT = 2.5 + Math.random() * 5; A.earFlick = 1; }
    A.earFlick *= Math.exp(-dt * 7);
    A.earBack += ((want.ears || 0) - A.earBack) * damp(6, dt);
    P.earL += A.earBack * 0.7 + A.earFlick * 0.35; P.earR += A.earBack * 0.7 - A.earFlick * 0.1;
    // eyes: blink, and shut for sleep and the purr
    A.blinkT -= dt; if (A.blinkT <= 0) { A.blinkT = 2.5 + Math.random() * 4.5; A.blink = 1; }
    A.blink = Math.max(0, A.blink - dt * 7);
    const closed = Math.max(want.purr > 0.3 ? want.purr * 0.85 : 0, A.blink > 0.5 ? 1 : A.blink * 2);
    const eyeOpen = clamp(P.eye * (1 - closed * 0.95), 0.05, 1);
    // purring: a tremble through the body
    A.purrAmp += ((want.purr || 0) - A.purrAmp) * damp(4, dt);
    const tr = Math.sin(A.t * 55) * 0.006 * A.purrAmp;
    // write the bones
    const R = A.rig.root;
    B.root.position.y = P.y + tr * 0.5; B.root.rotation.set(P.pitch, 0, P.roll);
    B.hips.rotation.set(P.hipsx, P.hipsy, P.hipsz); B.chest.rotation.set(P.chestx + tr * 2, P.chesty, P.chestz);
    B.head.rotation.set(P.headx, P.heady, P.headz);
    B.earL.rotation.set(0, 0, -P.earL); B.earR.rotation.set(0, 0, P.earR);
    B.eyeL.scale.set(1, eyeOpen, 1); B.eyeR.scale.set(1, eyeOpen, 1);
    B.tail1.rotation.set(P.t1x, P.t1y, 0); B.tail2.rotation.set(P.t2x, P.t2y, 0); B.tail3.rotation.set(P.t3x, P.t3y, 0);
    B.fl1.rotation.x = P.fl1; B.fl2.rotation.x = P.fl2; B.fr1.rotation.x = P.fr1; B.fr2.rotation.x = P.fr2;
    B.bl1.rotation.x = P.bl1; B.bl2.rotation.x = P.bl2; B.br1.rotation.x = P.br1; B.br2.rotation.x = P.br2;
    const sp = want.brace || 0; if (sp > 0) { B.fl1.rotation.z = -0.25 * sp; B.fr1.rotation.z = 0.25 * sp; B.bl1.rotation.z = -0.25 * sp; B.br1.rotation.z = 0.25 * sp; } else { B.fl1.rotation.z = B.fr1.rotation.z = B.bl1.rotation.z = B.br1.rotation.z = 0; }
    void R;
  }
}

// ---------------------------------------------------------------------------------------------
// The parrot's animation: perched (breathing, looking, preening, ruffling, sleeping with its head tucked) and a short flight.
// ---------------------------------------------------------------------------------------------
class ParrotAnim {
  constructor(rig) {
    this.rig = rig; this.t = Math.random() * 10; this.flap = 0; this.fly = 0; this.ruffle = 0; this.sleep = 0; this.squawk = 0; this.look = { y: 0, x: 0 };
    this.blinkT = 3; this.blink = 0; this.bob = 0; this.walk = 0; this.ph = 0; this.puff = 0; this.preen = 0; this.lean = 0;
  }
  /** want: { post: 'perch'|'sleep'|'fly'|'walk', flap (wing beat rate 0..1), lookY, lookX, ruffle (0..1 trigger), squawk 0..1 (beak open, head up), bob 0..1, preen 0..1, walk 0..1 } */
  update(dt, want) {
    dt = clamp(dt, 0, 0.1); const A = this, B = A.rig.bones; A.t += dt;
    const post = want.post || 'perch';
    A.fly += ((post === 'fly' ? 1 : 0) - A.fly) * damp(14, dt);
    A.sleep += ((post === 'sleep' ? 1 : 0) - A.sleep) * damp(2.5, dt);
    A.walk += ((want.walk || 0) - A.walk) * damp(8, dt);
    if (A.walk > 0.02) A.ph += dt * 9 * A.walk;
    A.squawk += ((want.squawk || 0) - A.squawk) * damp(14, dt);
    A.preen += ((want.preen || 0) - A.preen) * damp(5, dt);
    if (want.ruffle > 0.5 && A.ruffle < 0.01) A.ruffle = 1;
    A.ruffle = Math.max(0, A.ruffle - dt * 1.6);
    const awake = 1 - A.sleep;
    const look = A.look; look.y += (clamp(want.lookY || 0, -1.4, 1.4) - look.y) * damp(8, dt); look.x += (clamp(want.lookX || 0, -0.7, 0.7) - look.x) * damp(8, dt);
    const breathe = Math.sin(A.t * 2.4) * 0.012;
    const shake = A.ruffle > 0 ? Math.sin(A.t * 48) * 0.07 * A.ruffle * (A.ruffle > 0.3 ? 1 : A.ruffle / 0.3) : 0;
    const puff = clamp(0.55 * A.sleep + A.ruffle * 0.7 + (want.puff || 0) * 0.5, 0, 1);
    B.body.rotation.set(0.06 * awake - 0.25 * A.fly + breathe * 0.7 - A.squawk * 0.15 + 0.1 * A.preen, 0, shake + Math.sin(A.ph) * 0.1 * A.walk);
    B.body.scale.set(1 + 0.1 * puff, 1 + 0.06 * puff + breathe, 1 + 0.12 * puff);
    B.body.position.y = 0.13 - 0.02 * A.sleep + Math.abs(Math.sin(A.ph)) * 0.01 * A.walk;
    // the head: looks about, bobs when interested, tucks back in sleep, reaches under the wing to preen
    const bob = (want.bob || 0) * Math.sin(A.t * 9) * 0.22;
    const tuck = A.sleep;
    B.head.rotation.set(look.x * awake + bob + A.squawk * -0.45 + 0.2 * tuck + 0.1 * A.preen + 0.3 * A.preen, look.y * awake * (1 - A.preen) + A.preen * 1.9 + tuck * 2.4, tuck * 0.5 - A.preen * 0.5 + (A.ruffle > 0 ? shake : 0));
    B.jaw.rotation.set(A.squawk * 0.7, 0, 0);
    const lids = A.sleep > 0.4 ? 0.08 : (A.blink > 0.5 ? 0.1 : 1);
    A.blinkT -= dt; if (A.blinkT <= 0) { A.blinkT = 2.5 + Math.random() * 4; A.blink = 1; } A.blink = Math.max(0, A.blink - dt * 8);
    B.eyeL.scale.set(1, lids, 1); B.eyeR.scale.set(1, lids, 1);
    // wings: folded; lifted a little when it squawks; spread and beating in flight
    const f = A.fly, beat = Math.sin(A.t * (14 + 6 * (want.flap || 0))) * f;
    const lift = A.squawk * 0.5 + A.ruffle * 0.35 * Math.abs(Math.sin(A.t * 30)) + f * 0.9;
    B.wingL.rotation.set(0.05 * f, -(0.1 + 1.25 * f), -0.12 - lift * 0.2 - beat * 0.95);
    B.wingR.rotation.set(0.05 * f, 0.1 + 1.25 * f, 0.12 + lift * 0.2 + beat * 0.95);
    B.tail.rotation.set(0.25 + 0.35 * f + 0.1 * Math.sin(A.t * 1.3) * awake + 0.2 * A.squawk, Math.sin(A.t * 0.8) * 0.06 * awake, 0);
    B.tail.scale.set(1 + 0.5 * f, 1, 1);
    // feet tuck in flight
    B.feet.scale.set(1, 1 - 0.55 * f, 1); B.feet.position.y = 0.045 + 0.04 * f;
  }
}

export const CAT_POSE_NAMES = Object.keys(CAT_POSES);
void TAU; void lerp;
