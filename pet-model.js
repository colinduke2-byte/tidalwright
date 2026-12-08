// Tidewright ship's pet: the models and their animation (the behaviour is in pet.js).
// A stylised low-poly cat and parrot, built in code as ONE skinned mesh each (one draw call, one more in the shadow pass),
// vertex coloured, toon shaded like the sailors. No imported assets.
//
//   buildPet(type, coat) -> rig   type 'cat' | 'parrot'; coat 0..2 (cat) or 0..1 (parrot)
//   rig = { root (Group, origin at the feet, facing +z), mesh, bones, tris, type, coat, anim (PetAnim), treat (a small fish Mesh) }
//   rig.anim.update(dt, want)     poses the bones. want = { post, walk, lookY, lookX, wag, purr, eat, flap, ruffle, squawk, hop, ... }
//   COATS, COAT_NAMES             the looks on offer
//
// Cost: the cat is about 1,700 triangles and the parrot about 900, each one skinned draw call (plus the shadow pass).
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
  { fur: '#dc8a3c', stripe: '#a95d21', light: '#f6e8d0', nose: '#e8908e', ear: '#e9a29a', iris: '#9fd860' },
  { fur: '#8f969f', stripe: '#5c636d', light: '#ebe7df', nose: '#d99aa0', ear: '#d9a4a8', iris: '#e0c24a' },
  { fur: '#24262c', stripe: '#24262c', light: '#f6f3ec', nose: '#d99aa0', ear: '#c98e94', iris: '#a6d86a' },
];
const PARROT_COATS = [
  { body: '#4aa84a', belly: '#8fd06a', wing: '#2f8a3f', tip: '#2b63b8', crown: '#e8503a', cheek: '#f2d24a', beak: '#f0e6d0', beakDark: '#6b6b70', tail: '#3b7fd0', feet: '#9a9aa0', eye: '#1c1c20' },
  { body: '#e0432f', belly: '#f26a3a', wing: '#2b63b8', tip: '#f2c230', crown: '#e0432f', cheek: '#f4efe6', beak: '#f2ece0', beakDark: '#3a3a40', tail: '#2b63b8', feet: '#55555c', eye: '#1c1c20' },
];

// ---------------------------------------------------------------------------------------------
// Geometry: pieces in model space, each welded to one bone (rigid skinning; the pieces overlap at the joints).
// ---------------------------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();

class Parts {
  constructor(boneIndex) { this.bi = boneIndex; this.P = []; this.N = []; this.C = []; this.S = []; this.I = []; this.nv = 0; this.tris = 0; }
  _add(geo, hex, bone) {
    const pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index, b = this.bi[bone];
    if (b === undefined) throw new Error('pet-model: no bone ' + bone);
    _c.set(hex);
    for (let i = 0; i < pos.count; i++) {
      this.P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); this.N.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      this.C.push(_c.r, _c.g, _c.b); this.S.push(b);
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
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.nv, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = this.S[i]; sw[i * 4] = 1; }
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
  // body: rump and haunches on the hips, chest and shoulders on the chest, a belly between them
  P.blob('hips', 0, 0.2, -0.14, 0.092, 0.095, 0.125, C.fur, 0, 0, 0, 9, 7);
  P.blob('hips', 0, 0.165, -0.1, 0.082, 0.07, 0.1, C.light, 0, 0, 0, 8, 5);
  P.blob('chest', 0, 0.215, 0.08, 0.088, 0.095, 0.115, tux ? C.light : C.fur, 0, 0, 0, 9, 7);
  P.blob('chest', 0, 0.175, 0.1, 0.07, 0.07, 0.1, C.light, 0, 0, 0, 8, 5);
  P.blob('chest', 0, 0.205, -0.02, 0.083, 0.088, 0.1, C.fur, 0, 0, 0, 8, 6);
  if (coat !== 2) for (const z of [-0.2, -0.12, -0.04, 0.04]) P.blob(z < -0.05 ? 'hips' : 'chest', 0, 0.272 - Math.abs(z + 0.05) * 0.05, z, 0.05, 0.016, 0.014, C.stripe, 0, 0, 0, 7, 4);
  // head: skull, muzzle, chin, cheeks, nose, ears, eyes
  P.blob('head', 0, 0.3, 0.2, 0.078, 0.068, 0.07, C.fur, 0, 0, 0, 9, 7);
  P.blob('head', 0, 0.28, 0.255, 0.04, 0.032, 0.036, C.light, 0, 0, 0, 7, 5);
  P.blob('head', 0, 0.262, 0.245, 0.03, 0.02, 0.03, C.light, 0, 0, 0, 6, 4);
  for (const s of [1, -1]) P.blob('head', 0.058 * s, 0.283, 0.215, 0.03, 0.036, 0.04, tux ? C.light : C.fur, 0, 0, 0, 6, 5);
  P.blob('head', 0, 0.293, 0.288, 0.012, 0.009, 0.008, C.nose, 0, 0, 0, 6, 4);
  if (tux) P.blob('head', 0, 0.322, 0.236, 0.016, 0.03, 0.02, C.light, 0.5, 0, 0, 6, 4);   // the white blaze
  else for (const s of [-1, 0, 1]) P.blob('head', 0.016 * s, 0.357, 0.213, 0.006, 0.012, 0.006, C.stripe, 0.4, 0, 0, 4, 3);
  for (const s of [1, -1]) {
    const eb = s > 0 ? 'earL' : 'earR';
    P.cone(eb, [0.052 * s, 0.345, 0.195], [0.07 * s, 0.415, 0.18], 0.032, C.fur, 4, 1);
    P.cone(eb, [0.052 * s, 0.348, 0.2], [0.066 * s, 0.403, 0.19], 0.02, C.ear, 4, 1);
    const ey = s > 0 ? 'eyeL' : 'eyeR';
    P.blob(ey, 0.037 * s, 0.305, 0.262, 0.018, 0.02, 0.008, C.iris, 0, 0, 0, 7, 5);
    P.blob(ey, 0.037 * s, 0.305, 0.269, 0.007, 0.016, 0.004, '#17181c', 0, 0, 0, 5, 4);
  }
  // tail: three tapering pieces, a darker tip
  P.limb('tail1', [0, 0.232, -0.225], [0, 0.285, -0.31], 0.03, 0.026, C.fur, 6);
  P.limb('tail2', [0, 0.285, -0.31], [0, 0.375, -0.335], 0.026, 0.024, tux ? C.fur : C.stripe, 6);
  P.limb('tail3', [0, 0.375, -0.335], [0, 0.46, -0.32], 0.024, 0.02, C.fur, 6);
  P.blob('tail3', 0, 0.465, -0.318, 0.021, 0.024, 0.021, coat === 0 ? C.light : C.stripe, 0, 0, 0, 6, 4);
  P.blob('tail1', 0, 0.285, -0.31, 0.027, 0.027, 0.027, C.fur, 0, 0, 0, 6, 4);   // round the joints so the tail bends smoothly
  P.blob('tail2', 0, 0.375, -0.335, 0.025, 0.025, 0.025, C.fur, 0, 0, 0, 6, 4);
  // legs: upper (shoulder or thigh) and lower (shin and paw); paws and the front of the chest are light on the tuxedo and ginger
  for (const s of [1, -1]) {
    const f1 = s > 0 ? 'fl1' : 'fr1', f2 = s > 0 ? 'fl2' : 'fr2', b1 = s > 0 ? 'bl1' : 'br1', b2 = s > 0 ? 'bl2' : 'br2';
    const x = 0.058 * s, xb = 0.066 * s;
    P.limb(f1, [x, 0.2, 0.1], [x, 0.12, 0.115], 0.036, 0.03, C.fur, 6);
    P.limb(f2, [x, 0.12, 0.115], [x, 0.022, 0.13], 0.028, 0.022, tux || coat === 0 ? C.light : C.fur, 6);
    P.blob(f2, x, 0.018, 0.14, 0.03, 0.02, 0.04, C.light, 0, 0, 0, 6, 4);
    P.blob(b1, xb, 0.165, -0.145, 0.05, 0.07, 0.075, C.fur, 0, 0, 0, 7, 5);
    P.limb(b1, [xb, 0.17, -0.15], [xb, 0.105, -0.115], 0.04, 0.03, C.fur, 6);
    P.limb(b2, [xb, 0.105, -0.115], [xb, 0.05, -0.17], 0.03, 0.022, C.fur, 6);
    P.limb(b2, [xb, 0.05, -0.17], [xb, 0.018, -0.14], 0.022, 0.021, tux || coat === 0 ? C.light : C.fur, 6);
    P.blob(b2, xb, 0.016, -0.125, 0.03, 0.02, 0.042, C.light, 0, 0, 0, 6, 4);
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
  // body: an upright egg, a lighter belly and breast
  P.blob('body', 0, 0.14, -0.005, 0.07, 0.1, 0.07, C.body, 0.15, 0, 0, 9, 7);
  P.blob('body', 0, 0.125, 0.03, 0.055, 0.082, 0.05, C.belly, 0.15, 0, 0, 8, 6);
  // head: round, a bright crown, pale cheek patches, a big hooked beak, a lower beak that opens
  P.blob('head', 0, 0.255, 0.04, 0.056, 0.056, 0.056, C.body, 0, 0, 0, 9, 7);
  P.blob('head', 0, 0.295, 0.035, 0.04, 0.02, 0.04, C.crown, 0, 0, 0, 7, 4);
  for (const s of [1, -1]) P.blob('head', 0.04 * s, 0.245, 0.065, 0.016, 0.026, 0.028, C.cheek, 0, 0, 0, 6, 4);
  P.blob('head', 0, 0.255, 0.092, 0.03, 0.036, 0.04, C.beak, 0.2, 0, 0, 7, 5);
  P.cone('head', [0, 0.268, 0.098], [0, 0.222, 0.135], 0.026, C.beak, 6, 1);
  P.blob('head', 0, 0.226, 0.128, 0.012, 0.012, 0.014, C.beakDark, 0, 0, 0, 5, 3);
  P.blob('jaw', 0, 0.232, 0.1, 0.02, 0.014, 0.03, C.beakDark, 0, 0, 0, 6, 4);
  for (const s of [1, -1]) {
    const ey = s > 0 ? 'eyeL' : 'eyeR';
    P.blob(ey, 0.04 * s, 0.264, 0.07, 0.011, 0.012, 0.011, '#f4efe6', 0, 0, 0, 6, 4);
    P.blob(ey, 0.045 * s, 0.264, 0.074, 0.007, 0.008, 0.006, C.eye, 0, 0, 0, 5, 4);
  }
  // wings, folded against the sides and pointing aft
  for (const s of [1, -1]) {
    const wb = s > 0 ? 'wingL' : 'wingR';
    P.blob(wb, 0.083 * s, 0.17, -0.035, 0.016, 0.07, 0.085, C.wing, 0.3, 0, 0, 7, 5);
    P.blob(wb, 0.09 * s, 0.1, -0.075, 0.012, 0.04, 0.07, C.tip, 0.5, 0, 0, 6, 4);
    P.cone(wb, [0.088 * s, 0.12, -0.075], [0.092 * s, 0.03, -0.17], 0.02, C.tip, 4, 1);
  }
  // tail: three long feathers
  for (const [x, c] of [[0, C.tail], [0.012, C.wing], [-0.012, C.wing]]) P.cone('tail', [x, 0.115, -0.065], [x * 1.6, 0.0, -0.17], 0.026, c, 4, 1);
  // feet: two short legs and toes
  for (const s of [1, -1]) {
    P.limb('feet', [0.03 * s, 0.1, 0], [0.03 * s, 0.02, 0.005], 0.014, 0.012, C.feet, 5);
    P.blob('feet', 0.03 * s, 0.014, 0.02, 0.016, 0.01, 0.028, C.feet, 0, 0, 0, 5, 3);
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
