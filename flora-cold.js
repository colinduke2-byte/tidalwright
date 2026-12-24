// Tidewright flora of the cold north (Phase 14, islands review I-02): the plants of Longfjord and the Skerries, as flora.js's are the
// home sea's. Every plant here is one that grows on a northern Atlantic coast, where it grows there:
//   downy birch scrub on the fjord's lower slopes and round the town shelf, heather and crowberry on the drier ground above and on the
//   rocks' turf caps, bog cotton on the wet flats behind the shore, thrift (sea pink) in cushions on the salt-sprayed rock, and lichen
//   crust (grey-green and orange) on the bare rock of the skerries and the plateau rim.
// Registered in shore.js's prop library (addProp) like flora.js's plants; flora.js's LAYERS place them (only on the north's islands).
// Each plant has a far look-alike (about a third of the triangles), because a fjord island's sets are drawn whole: every instance on 37
// square km is in one set, near ones with the full plant and the rest with the look-alike (lod.js lodSplit).
import * as THREE from 'three';
import * as S from './shore.js';
import { leafBlob, cluster } from './foliage.js';
import { TAU } from './islands/common.js';

const V3 = THREE.Vector3, C = S.C, lerpC = S.lerpC;
const OCT = new THREE.OctahedronGeometry(1, 0);
/** A head of small petals (heather sprigs, thrift, the cotton of bog cotton): n little cards of fine leaves in the flower's colour, turned every way. */
const head = (b, x, y, z, r, n, c0, c1, sway = 0.02) => { const t = new THREE.Color(); cluster(b, { c: new V3(x, y, z), rx: r * 0.35, ry: r * 0.3, rz: r * 0.35, n, size: [r * 2.3, r * 2.9], cells: ['bushy'], belly: 0, hole: 0, sway: () => sway, col: (p, k) => lerpC(c0, c1, (p.y - y) / r * 0.5 + 0.45 + (k - 0.5) * 0.3, t) }); };
/** A thin stem or blade: one bent strip of three triangles run out to a point, or one triangle when straight. */
function blade(b, x, z, a, h, w, lean, c0, c1, seg = 2) {
  const dx = Math.sin(a) * lean, dz = Math.cos(a) * lean, side = new V3(Math.cos(a), 0, -Math.sin(a)), cen = seg > 1 ? [new V3(x, -0.03, z), new V3(x + dx * 0.3, h * 0.55, z + dz * 0.3), new V3(x + dx, h, z + dz)] : [new V3(x, -0.03, z), new V3(x + dx, h, z + dz)], t = new THREE.Color();
  b.add(S.tipGeo(cen, [side], seg > 1 ? [w, w * 0.8, 0] : [w, 0]), null, (v) => lerpC(c0, c1, v.y / h, t), { sway: (v) => Math.max(0, v.y) * 0.1 }); return [x + dx, h, z + dz];
}
const swayUp = (h0, k) => (v) => Math.max(0, v.y - h0) * k;

/** Downy birch (Betula pubescens) as the fjords grow it: a few white, black-scarred stems from one root, bent by snow, a light open crown. */
function birchGeo(lod) {
  const b = new S.Builder(901), rng = b.rng, white = C('#e4e0d6'), grey = C('#a7a297'), scar = C('#2e2b28');
  const g = C('#5c7a36'), hi = C('#b8cc6a'), stems = lod ? 2 : 3;
  for (let k = 0; k < stems; k++) {
    const a = k / stems * TAU + rng() * 0.8, lean = 0.25 + rng() * 0.35, H = 3.2 + rng() * 1.8, dx = Math.sin(a), dz = Math.cos(a);
    const pts = [new V3(dx * 0.08, -0.25, dz * 0.08), new V3(dx * lean * 0.6, H * 0.4, dz * lean * 0.6), new V3(dx * lean * 1.1, H * 0.75, dz * lean * 1.1), new V3(dx * lean * 1.3, H, dz * lean * 1.3)];
    if (!lod || k === 0) b.add(S.tubeGeo(lod ? [pts[0], pts[3]] : pts, lod ? [0.09, 0.04] : [0.09, 0.07, 0.05, 0.03], lod ? 3 : 5, false), null, (v) => (!lod && Math.sin(v.y * 7.3 + k) > 0.82 ? scar : lerpC(grey, white, Math.min(1, 0.4 + v.y * 0.25))), { sway: swayUp(1, 0.015) });
    const top = pts[3], r = 0.9 + rng() * 0.4;
    leafBlob(b, new V3(top.x, top.y - 0.2, top.z), r * 1.1, r * 0.95, r * 1.1, lod ? 4 : 13, g, hi, { size: lod ? [0.75, 1.05] : [0.45, 0.75], cells: ['twig'], belly: 0.5, sway: swayUp(1.5, 0.035), coreK: lod ? 0.55 : 0.35 });
    if (!lod) leafBlob(b, new V3(pts[2].x * 0.9, pts[2].y, pts[2].z * 0.9), r * 0.75, r * 0.6, r * 0.75, 7, g, hi, { size: [0.4, 0.65], cells: ['twig'], belly: 0.5, sway: swayUp(1.5, 0.035), coreK: 0.3 });
  }
  return b.geometry(true);
}
/** Ling heather (Calluna vulgaris): a low wiry mound, dark green going brown, its tips purple with flower. */
function heatherGeo(lod) {
  const b = new S.Builder(902), rng = b.rng, g = C('#4c5a34'), hi = C('#8d6a8e'), brown = C('#6b5a40');
  for (let i = 0; i < (lod ? 2 : 3); i++) {
    const a = rng() * TAU, d = i ? 0.35 + rng() * 0.2 : 0, r = 0.42 + rng() * 0.12;
    leafBlob(b, new V3(Math.sin(a) * d, r * 0.55, Math.cos(a) * d), r * 1.25, r * 0.6, r * 1.25, lod ? 5 : 11, i === 2 ? brown : g, hi, { size: lod ? [0.45, 0.6] : [0.28, 0.42], cells: ['bushy'], belly: 0.95, sway: (v) => Math.max(0, v.y) * 0.03, coreK: 0.6 });
  }
  for (let k = 0; k < (lod ? 2 : 9); k++) { const a = k * 2.4 + rng(), d = 0.12 + 0.5 * Math.sqrt((k + 0.5) / 9); head(b, Math.sin(a) * d, 0.52 - d * d * 0.55 + rng() * 0.05, Math.cos(a) * d, lod ? 0.16 : 0.1, 1 + (k & 1), C('#7d4a86'), C('#c98fce')); }   // sprigs in flower, thickest over the top
  return b.geometry(true);
}
/** Crowberry (Empetrum nigrum): a dark needle-leaved mat hugging the ground, with shiny black berries. */
function crowberryGeo(lod) {
  const b = new S.Builder(903), rng = b.rng, g = C('#2f4a2c'), hi = C('#6e8a4c');
  for (let i = 0; i < (lod ? 2 : 4); i++) {
    const a = rng() * TAU, d = 0.2 + rng() * 0.5, r = 0.4 + rng() * 0.2;
    leafBlob(b, new V3(Math.sin(a) * d, r * 0.25, Math.cos(a) * d), r * 1.3, r * 0.3, r * 1.3, lod ? 4 : 8, g, hi, { size: lod ? [0.4, 0.55] : [0.25, 0.38], cells: ['bushy'], belly: 1, sway: () => 0.004, coreK: 0.7 });
  }
  if (!lod) for (let k = 0; k < 8; k++) { const a = rng() * TAU, d = rng() * 0.8; b.add(OCT, S.mat(Math.sin(a) * d, 0.17, Math.cos(a) * d, 0, 0, 0, 0.017), C('#1d1826')); }
  return b.geometry(true);
}
/** Thrift, sea pink (Armeria maritima): a tight grass-green cushion with pink pompom heads on bare stalks. */
function thriftGeo(lod) {
  const b = new S.Builder(904), rng = b.rng, g = C('#4f7a46'), hi = C('#9cbf6e');
  leafBlob(b, new V3(0, 0.1, 0), 0.32, 0.14, 0.32, lod ? 3 : 10, g, hi, { size: lod ? [0.26, 0.34] : [0.16, 0.24], cells: ['bushy'], belly: 1, sway: () => 0.003, coreK: 0.8 });
  const n = lod ? 4 : 13;
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + rng() * 0.7, d = 0.27 * Math.sqrt((k + 0.4) / n), h = 0.2 + rng() * 0.13, pink = k % 4 === 3 ? C('#f6cadb') : C('#e88cb4');
    const t = lod ? [Math.sin(a) * d, h, Math.cos(a) * d] : blade(b, Math.sin(a) * d, Math.cos(a) * d, a, h, 0.007, 0.03 + rng() * 0.07, C('#5f7a48'), C('#8a8a5c'), 1);
    head(b, t[0], t[1], t[2], lod ? 0.055 : 0.036, lod ? 2 : 3, pink.clone().multiplyScalar(0.72), pink.clone().lerp(C('#ffffff'), 0.2), h * 0.08);
  }
  return b.geometry(true);
}
/** Bog cotton (Eriophorum angustifolium): a sedge tuft with white cotton heads nodding on thin stems, on the wet flats. */
function bogcottonGeo(lod) {
  const b = new S.Builder(905), rng = b.rng, g0 = C('#5d6b3a'), g1 = C('#a5a65c');
  for (let k = 0; k < (lod ? 5 : 16); k++) {
    const a = rng() * TAU, d = rng() * 0.25, h = 0.25 + rng() * 0.2;
    blade(b, Math.sin(a) * d, Math.cos(a) * d, rng() * TAU, h, lod ? 0.028 : 0.013, h * (0.25 + rng() * 0.5), g0, g1);
  }
  for (let k = 0; k < (lod ? 4 : 8); k++) {
    const a = rng() * TAU, d = rng() * 0.25, h = 0.38 + rng() * 0.18, x = Math.sin(a) * d, z = Math.cos(a) * d;
    const t = lod ? [x, h, z] : blade(b, x, z, 1.2 + rng(), h, 0.006, 0.06 + rng() * 0.08, C('#7d7a4a'), C('#8f8a5a'), 1);
    head(b, t[0], t[1] - 0.015, t[2], lod ? 0.05 : 0.042, lod ? 1 : 2, C('#cfcdc0'), C('#ffffff'), h * 0.1);   // the cotton, blown all one way
  }
  return b.geometry(true);
}
/** Lichen crust on rock or thin turf: a few flat round blotches, map-lichen grey-green with an orange one (Xanthoria) by the sea. */
function lichenGeo(lod) {
  const b = new S.Builder(906), rng = b.rng, disc = new THREE.CircleGeometry(1, lod ? 5 : 7).rotateX(-Math.PI / 2);
  const cols = [C('#a9b48a'), C('#c3c9a8'), C('#8f9a76'), C('#d59a3c')];
  for (let k = 0; k < (lod ? 3 : 7); k++) {
    const a = rng() * TAU, d = k ? 0.25 + rng() * 0.6 : 0, r = 0.12 + rng() * 0.22;
    b.add(disc, S.mat(Math.sin(a) * d, 0.03 + k * 0.003, Math.cos(a) * d, 0, rng() * 6, 0, r, 1, r * (0.7 + rng() * 0.5)), cols[k === 3 ? 3 : (rng() * 3) | 0]);
  }
  return b.geometry();
}

// key: [make, material, casts a shadow, far look-alike, kind, farD] (as flora.js PLANTS). farD: the small plants are not drawn past this
// many metres from the focus (lod.js lodSplit), where a 30 cm cushion is far under a pixel; the birch to 900 m, where the slope's own paint (fjordland.js) carries the scrub.
export const COLD_PLANTS = {
  birch: [() => birchGeo(false), 'leaf', true, () => birchGeo(true), 'tree', 900],
  heather: [() => heatherGeo(false), 'leaf', false, () => heatherGeo(true), 'bush', 420],
  crowberry: [() => crowberryGeo(false), 'leaf', false, () => crowberryGeo(true), 'cover', 350],
  thrift: [() => thriftGeo(false), 'leaf', false, () => thriftGeo(true), 'cover', 350],
  bogcotton: [() => bogcottonGeo(false), 'leaf', false, () => bogcottonGeo(true), 'cover', 350],
  lichen: [() => lichenGeo(false), 'solid', false, () => lichenGeo(true), 'flat', 300],
};
for (const [k, [make, m, cast, lod, kind, farD]] of Object.entries(COLD_PLANTS)) S.addProp(k, make, m, cast, lod, kind, farD);
S.setKind('lichen', 'flat', { tiltK: 1, dy: 0 });   // a crust lies in the plane of the rock under it, not level
