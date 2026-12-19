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
import { leafBlob } from './foliage.js';
import { TAU } from './islands/common.js';

const V3 = THREE.Vector3, C = S.C, lerpC = S.lerpC;
const OCT = new THREE.OctahedronGeometry(1, 0);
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
  if (!lod) for (let k = 0; k < 9; k++) { const a = rng() * TAU, d = rng() * 0.6; b.add(OCT, S.mat(Math.sin(a) * d, 0.5 + rng() * 0.12, Math.cos(a) * d, 0, 0, 0, 0.035, 0.07, 0.035), C('#a45fa8'), { sway: () => 0.02 }); }
  return b.geometry(true);
}
/** Crowberry (Empetrum nigrum): a dark needle-leaved mat hugging the ground, with shiny black berries. */
function crowberryGeo(lod) {
  const b = new S.Builder(903), rng = b.rng, g = C('#2f4a2c'), hi = C('#6e8a4c');
  for (let i = 0; i < (lod ? 2 : 4); i++) {
    const a = rng() * TAU, d = 0.2 + rng() * 0.5, r = 0.4 + rng() * 0.2;
    leafBlob(b, new V3(Math.sin(a) * d, r * 0.25, Math.cos(a) * d), r * 1.3, r * 0.3, r * 1.3, lod ? 4 : 8, g, hi, { size: lod ? [0.4, 0.55] : [0.25, 0.38], cells: ['bushy'], belly: 1, sway: () => 0.004, coreK: 0.7 });
  }
  if (!lod) for (let k = 0; k < 8; k++) { const a = rng() * TAU, d = rng() * 0.8; b.add(OCT, S.mat(Math.sin(a) * d, 0.16, Math.cos(a) * d, 0, 0, 0, 0.025), C('#15121a')); }
  return b.geometry(true);
}
/** Thrift, sea pink (Armeria maritima): a tight grass-green cushion with pink pompom heads on bare stalks. */
function thriftGeo(lod) {
  const b = new S.Builder(904), rng = b.rng, g = C('#4f7a46'), hi = C('#9cbf6e');
  leafBlob(b, new V3(0, 0.1, 0), 0.32, 0.14, 0.32, lod ? 3 : 10, g, hi, { size: lod ? [0.26, 0.34] : [0.16, 0.24], cells: ['bushy'], belly: 1, sway: () => 0.003, coreK: 0.8 });
  const n = lod ? 3 : 9, stalk = new THREE.CylinderGeometry(0.006, 0.008, 1, 3, 1, true).translate(0, 0.5, 0);
  for (let k = 0; k < n; k++) {
    const a = rng() * TAU, d = rng() * 0.22, x = Math.sin(a) * d, z = Math.cos(a) * d, h = 0.18 + rng() * 0.14, pink = rng() < 0.7 ? C('#e58ab4') : C('#f4b6cf');
    if (!lod) b.add(stalk, S.mat(x, 0.05, z, (rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3, 1, h, 1), C('#7a8f58'), { sway: (v) => Math.max(0, v.y) * 0.08 });
    b.add(OCT, S.mat(x, 0.05 + h, z, 0, rng() * 3, 0, lod ? 0.05 : 0.035), pink, { sway: () => 0.02 });
  }
  return b.geometry(true);
}
/** Bog cotton (Eriophorum angustifolium): a sedge tuft with white cotton heads nodding on thin stems, on the wet flats. */
function bogcottonGeo(lod) {
  const b = new S.Builder(905), rng = b.rng, tc = new THREE.Color(), g0 = C('#5d6b3a'), g1 = C('#a5a65c');
  const blade = new THREE.ConeGeometry(0.012, 1, 3, 1, true).translate(0, 0.5, 0);
  for (let k = 0; k < (lod ? 3 : 12); k++) {
    const a = rng() * TAU, d = rng() * 0.25, h = 0.25 + rng() * 0.2;
    b.add(blade, S.mat(Math.sin(a) * d, -0.02, Math.cos(a) * d, (rng() - 0.5) * 0.6, 0, (rng() - 0.5) * 0.6, lod ? 2 : 1, h, lod ? 2 : 1), (v) => lerpC(g0, g1, v.y / h, tc), { sway: (v) => Math.max(0, v.y) * 0.1 });
  }
  for (let k = 0; k < (lod ? 2 : 6); k++) {
    const a = rng() * TAU, d = rng() * 0.25, h = 0.38 + rng() * 0.18, x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (!lod) b.add(blade, S.mat(x, -0.02, z, (rng() - 0.5) * 0.2, 0, (rng() - 0.5) * 0.2, 0.5, h, 0.5), C('#7d7a4a'), { sway: (v) => Math.max(0, v.y) * 0.12 });
    b.add(OCT, S.mat(x, h, z, 0, rng() * 3, 0, 0.045, 0.06, 0.045), C('#f7f6f0'), { sway: () => 0.05 });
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
  bogcotton: [() => bogcottonGeo(false), 'sway', false, () => bogcottonGeo(true), 'cover', 350],
  lichen: [() => lichenGeo(false), 'solid', false, () => lichenGeo(true), 'flat', 300],
};
for (const [k, [make, m, cast, lod, kind, farD]] of Object.entries(COLD_PLANTS)) S.addProp(k, make, m, cast, lod, kind, farD);
S.setKind('lichen', 'flat', { tiltK: 1, dy: 0 });   // a crust lies in the plane of the rock under it, not level
