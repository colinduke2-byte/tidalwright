// Tidewright: the ship's model and gear. ocean.js (createBoat) owns the sailing; this file builds what you see and hear:
// hull, deck, cabin, rails, rig, sails, telltales, running rigging, anchor and chain, lights, and the chain sound.
// Boat space: +z bow, +x port, y up, waterline y = 0. Nothing here changes how she sails.
import * as THREE from 'three';
import { PALETTE, makeToonMaterial } from './shared.js';
import { buildCharacter, poseSeated } from './character.js';

const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const SHIP_NAME = 'Tidewright', SHIP_PORT = 'Driftwood Key';
export const C = { hull: '#fbf3e4', stripe: '#e8553d', bottom: '#1f5568', boot: '#ffffff', deck: '#d9ad7a', margin: '#b5855a',
  trim: PALETTE.wood, cabin: '#fff9ee', jib: '#f0705a', spar: '#e9dcc4', main: '#fffaf0', pennant: '#ffd23e', metal: '#cfd6da',
  wire: '#5d5348', rope: '#f1e6c8', brass: '#d0a548', dark: '#3b3631', glassOff: '#5a4a32', glassOn: '#ffd98a' };
export const MAST_Z = 1.75, BOOM_Y = 2.0, BOOM_LEN = 3.5, MAST_TOP = 9.0, BOW_Z = 3.7, STERN_Z = -3.3;
// Where things are, for ocean.js: the bow roller the chain runs over, the mainsheet block on the cabin top.
export const ROLLER = { x: 0.13, y: 0.93, z: 3.88 }, SHEET_BLOCK = { x: 0, y: 1.3, z: -0.3 }, SHEET_BOOM = 1.75;
export const REEF_LUFF = [0, 0.16, 0.3, 0.44];   // how far up the luff each reef band sits (fraction of the luff)

// ───────────────────────────── Hull lines ─────────────────────────────
// Control stations (the Phase 1 hull, so the deck that crew.js walks on is where it always was), faired with a spline.
const HZ = [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7], HB = [0.8, 0.98, 1.14, 1.2, 1.02, 0.64, 0.3, 0.02];
const HS = [0.74, 0.71, 0.68, 0.7, 0.77, 0.87, 0.95, 1.02], HK = [-0.22, -0.4, -0.5, -0.55, -0.5, -0.36, -0.15, 0.35];
function fair(arr, z) {
  const n = HZ.length;
  let i = 0; while (i < n - 2 && z > HZ[i + 1]) i++;
  const h = HZ[i + 1] - HZ[i], u = clamp((z - HZ[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
  const m = (k) => (k <= 0 ? (arr[1] - arr[0]) / (HZ[1] - HZ[0]) : k >= n - 1 ? (arr[n - 1] - arr[n - 2]) / (HZ[n - 1] - HZ[n - 2])
    : (arr[k + 1] - arr[k - 1]) / (HZ[k + 1] - HZ[k - 1]));
  return (2 * u3 - 3 * u2 + 1) * arr[i] + (u3 - 2 * u2 + u) * h * m(i) + (-2 * u3 + 3 * u2) * arr[i + 1] + (u3 - u2) * h * m(i + 1);
}
const beamAt = (z) => Math.max(0.02, fair(HB, z)), sheerAt = (z) => fair(HS, z), keelAt = (z) => fair(HK, z);
// Section shape: half breadth at height y. Round bilge and gentle flare amidships, a flared V at the bow.
const sectionPow = (z) => lerp(0.36, 0.95, sstep(1.0, 3.7, z)) + 0.07 * sstep(-1.4, -3.3, z);
function halfBreadth(z, y) {
  const k = keelAt(z), s = sheerAt(z);
  return beamAt(z) * Math.pow(clamp((y - k) / (s - k), 0, 1), sectionPow(z));
}
export const deckHeight = (z) => sheerAt(clamp(z, STERN_Z, BOW_Z)) - 0.07;
const deckEdge = (z) => halfBreadth(z, sheerAt(z) - 0.07);

// ───────────────────────────── Geometry batching ─────────────────────────────
// Everything static that shares a material goes into one mesh (position, normal, colour, and a flag for planked deck).
function makeBatch() {
  const P = [], N = [], K = [], D = [];
  const col = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), m3 = new THREE.Matrix3(), mt = new THREE.Matrix4();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const d = new THREE.Vector3(), mid = new THREE.Vector3(), g1 = new THREE.Vector3(), g2 = new THREE.Vector3();
  const put = (p, nn, deck) => { P.push(p.x, p.y, p.z); N.push(nn.x, nn.y, nn.z); K.push(col.r, col.g, col.b); D.push(deck); };
  const B = {
    geo(g, color, matrix, deck = 0) {
      const src = g.index ? g.toNonIndexed() : g, p = src.attributes.position, nn = src.attributes.normal;
      col.set(color); m3.getNormalMatrix(matrix);
      for (let i = 0; i < p.count; i++) put(v.fromBufferAttribute(p, i).applyMatrix4(matrix), n.fromBufferAttribute(nn, i).applyMatrix3(m3).normalize(), deck);
      if (src !== g) src.dispose();
      g.dispose();
      return B;
    },
    at(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { return mt.compose(mid.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), d.set(sx, sy, sz)).clone(); },
    box(w, h, dp, color, x, y, z, rx = 0, ry = 0, rz = 0) { return B.geo(new THREE.BoxGeometry(w, h, dp), color, B.at(x, y, z, rx, ry, rz)); },
    // A round bar from a (radius r0) to b (radius r1).
    rod(a, b, r0, r1, color, seg = 5, caps = false) {
      d.subVectors(b, a); const len = d.length();
      mt.compose(mid.addVectors(a, b).multiplyScalar(0.5), q.setFromUnitVectors(up, d.normalize()), one);
      return B.geo(new THREE.CylinderGeometry(r1, r0, len, seg, 1, !caps), color, mt);
    },
    // A flat or smooth quad. Normals default to the face normal; `out` (a point the face looks away from... toward) fixes the winding.
    quad(a, b, c, dd, color, na = null, nb = null, nc = null, nd = null, deck = 0) {
      g1.subVectors(b, a); g2.subVectors(c, a); n.crossVectors(g1, g2);
      if (n.lengthSq() < 1e-12) { g1.subVectors(c, a); g2.subVectors(dd, a); n.crossVectors(g1, g2); }
      n.normalize();
      col.set(color);
      if (na && n.dot(na) < 0) { const t = b; b = dd; dd = t; const tn = nb; nb = nd; nd = tn; }   // keep the winding and the normals agreeing
      const fa = na || n, fb = nb || n, fc = nc || n, fd = nd || n;
      put(a, fa, deck); put(b, fb, deck); put(c, fc, deck); put(a, fa, deck); put(c, fc, deck); put(dd, fd, deck);
      return B;
    },
    get triangles() { return P.length / 9; },
    mesh(material) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
      g.setAttribute('aDeck', new THREE.Float32BufferAttribute(D, 1));
      const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true;
      return m;
    },
  };
  return B;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ───────────────────────────── Hull, deck, cabin, fittings ─────────────────────────────
function buildHull(B) {
  // Stations: the control stations and two more between each pair.
  const zs = [];
  for (let i = 0; i < HZ.length - 1; i++) for (let k = 0; k < 3; k++) zs.push(lerp(HZ[i], HZ[i + 1], k / 3));
  zs.push(HZ[HZ.length - 1]);
  const NR = 10;
  const rowY = (z, r) => {
    const k = keelAt(z), s = sheerAt(z), wl = Math.max(0.06, k + 0.1), boot = wl + 0.06;
    return [k, lerp(k, wl, 0.4), lerp(k, wl, 0.8), wl, boot, lerp(boot, s - 0.33, 0.5), s - 0.33, s - 0.2, s - 0.09, s][r];
  };
  const band = [C.bottom, C.bottom, C.bottom, C.boot, C.hull, C.hull, C.stripe, C.hull, C.trim];
  const pt = zs.map((z) => Array.from({ length: NR }, (_, r) => { const y = rowY(z, r); return V(halfBreadth(z, y), y, z); }));
  // Smooth normals from the grid (port side; the starboard side mirrors them).
  const nor = pt.map((row, i) => row.map((p, r) => {
    const a = pt[Math.max(0, i - 1)][r], b = pt[Math.min(zs.length - 1, i + 1)][r];
    const c = row[Math.max(0, r - 1)], dd = row[Math.min(NR - 1, r + 1)];
    const n = new THREE.Vector3().subVectors(dd, c).cross(new THREE.Vector3().subVectors(b, a));
    if (n.lengthSq() < 1e-10) n.set(1, -0.3, 0.2);
    return n.normalize();
  }));
  const mir = (p) => V(-p.x, p.y, p.z);
  for (let i = 0; i < zs.length - 1; i++) for (let r = 0; r < NR - 1; r++) {
    const a = pt[i][r], b = pt[i][r + 1], c = pt[i + 1][r + 1], d = pt[i + 1][r];
    const na = nor[i][r], nb = nor[i][r + 1], nc = nor[i + 1][r + 1], nd = nor[i + 1][r];
    B.quad(a, b, c, d, band[r], na, nb, nc, nd);
    B.quad(mir(a), mir(b), mir(c), mir(d), band[r], mir(na), mir(nb), mir(nc), mir(nd));
  }
  // Transom, with the same bands.
  const back = V(0, 0, -1);
  for (let r = 0; r < NR - 1; r++) B.quad(pt[0][r], pt[0][r + 1], mir(pt[0][r + 1]), mir(pt[0][r]), r < 4 ? band[r] : r === NR - 2 ? C.margin : C.trim, back, back, back, back);   // varnished above the waterline
  // Deck (planked), with a darker covering board along the side, and the cap rail on top of the bulwark.
  const upN = V(0, 1, 0);
  for (let i = 0; i < zs.length - 1; i++) {
    const col = (z) => { const e = deckEdge(z), m = Math.min(0.1, e * 0.5), y = sheerAt(z) - 0.07; return [V(e, y, z), V(e - m, y, z), V(0, y, z), V(m - e, y, z), V(-e, y, z)]; };
    const a = col(zs[i]), b = col(zs[i + 1]);
    for (let k = 0; k < 4; k++) B.quad(a[k], b[k], b[k + 1], a[k + 1], k === 0 || k === 3 ? C.margin : C.deck, upN, upN, upN, upN, 1);
    for (const sx of [1, -1]) {
      const cap = (z) => { const bm = beamAt(z), s = sheerAt(z) + 0.012; return [V(sx * (bm + 0.022), s - 0.035, z), V(sx * (bm + 0.022), s, z), V(sx * Math.max(0, bm - 0.055), s, z), V(sx * Math.max(0, bm - 0.055), s - 0.03, z)]; };
      const p = cap(zs[i]), n = cap(zs[i + 1]), outN = V(sx, 0, 0), inN = V(-sx, 0, 0);
      B.quad(p[0], n[0], n[1], p[1], C.trim, outN, outN, outN, outN);
      B.quad(p[1], n[1], n[2], p[2], C.trim, upN, upN, upN, upN);
      B.quad(p[2], n[2], n[3], p[3], C.trim, inN, inN, inN, inN);
    }
  }
  // Keel fin (tapered) and a stem band of wood at the bow.
  B.geo(new THREE.BoxGeometry(0.12, 0.95, 1.5), C.bottom, B.at(0, -0.95, 0.2));
  B.box(0.16, 0.1, 0.5, C.bottom, 0, -1.42, 0.2);   // a little bulb, so the fin reads from the side under water
}

function buildFittings(B) {
  const dy = deckHeight;
  // Cabin trunk: sides lean in, the front is raked, the roof is crowned and overhangs.
  const z0 = -0.45, z1 = 1.5, wb = 0.63, wt = 0.56, top = 1.2;
  const cab = (x, y, z) => V(x, y, z);
  for (const sx of [1, -1]) {
    B.quad(cab(sx * wb, dy(z0) - 0.02, z0), cab(sx * wb, dy(z1) - 0.02, z1), cab(sx * wt, top, z1 - 0.12), cab(sx * wt, top, z0), C.cabin, V(sx, 0.12, 0), V(sx, 0.12, 0), V(sx, 0.12, 0), V(sx, 0.12, 0));
  }
  const fN = V(0, 0.25, 1).normalize(), aN = V(0, 0, -1);
  B.quad(cab(wb, dy(z1) - 0.02, z1), cab(-wb, dy(z1) - 0.02, z1), cab(-wt, top, z1 - 0.12), cab(wt, top, z1 - 0.12), C.cabin, fN, fN, fN, fN);
  B.quad(cab(wb, dy(z0) - 0.02, z0), cab(-wb, dy(z0) - 0.02, z0), cab(-wt, top, z0), cab(wt, top, z0), C.cabin, aN, aN, aN, aN);
  // Roof: three crowned strips with an overhang, red like the sheer stripe, and a wooden edge.
  const rz0 = z0 - 0.07, rz1 = z1 - 0.04, rw = wt + 0.07;
  const roofX = [rw, rw * 0.45, -rw * 0.45, -rw], roofY = [top + 0.02, top + 0.085, top + 0.085, top + 0.02];
  for (let k = 0; k < 3; k++) {
    const n = V((roofY[k] - roofY[k + 1]) * 1.0, roofX[k] - roofX[k + 1], 0).normalize();
    B.quad(V(roofX[k], roofY[k], rz0), V(roofX[k], roofY[k], rz1), V(roofX[k + 1], roofY[k + 1], rz1), V(roofX[k + 1], roofY[k + 1], rz0), C.stripe, n, n, n, n);
  }
  for (const sx of [1, -1]) B.box(0.035, 0.05, rz1 - rz0, C.trim, sx * rw, top + 0.0, (rz0 + rz1) / 2);
  B.box(rw * 2, 0.05, 0.035, C.trim, 0, top + 0.0, rz0); B.box(rw * 2, 0.05, 0.035, C.trim, 0, top + 0.0, rz1);
  B.box(rw * 0.9, 0.07, 0.02, C.stripe, 0, top + 0.045, rz0 + 0.01); B.box(rw * 0.9, 0.07, 0.02, C.stripe, 0, top + 0.045, rz1 - 0.01);
  // Companionway: door in the aft face, sliding hatch on the roof.
  B.box(0.5, 0.44, 0.03, C.trim, 0, 0.93, z0 - 0.012);
  B.box(0.2, 0.34, 0.012, C.margin, -0.12, 0.93, z0 - 0.032); B.box(0.2, 0.34, 0.012, C.margin, 0.12, 0.93, z0 - 0.032);
  B.box(0.56, 0.045, 0.62, C.trim, 0, top + 0.115, z0 + 0.3);
  // Portholes: brass rims (the glass is in the lights mesh).
  for (const sx of [1, -1]) for (const z of [0.05, 0.9]) {
    const x = sx * (lerp(wb, wt, 0.62) + 0.006);
    B.geo(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 10), C.brass, B.at(x, 0.99, z, 0, 0, Math.PI / 2 + sx * 0.12));
  }
  // Grab rails along the roof.
  for (const sx of [1, -1]) {
    B.rod(V(sx * 0.4, top + 0.17, z0 + 0.75), V(sx * 0.4, top + 0.17, z1 - 0.3), 0.02, 0.02, C.trim, 5, true);
    for (const z of [z0 + 0.8, (z0 + z1) / 2 + 0.2, z1 - 0.35]) B.box(0.03, 0.1, 0.05, C.trim, sx * 0.4, top + 0.12, z);
  }
  // Cockpit: coamings, the helm thwart, a mainsheet horse on the cabin top, sheet winches.
  for (const sx of [1, -1]) {
    B.box(0.07, 0.2, 2.2, C.trim, sx * 0.72, 0.74, -1.6);
    B.geo(new THREE.CylinderGeometry(0.055, 0.07, 0.12, 8), C.metal, B.at(sx * 0.72, 0.9, -0.95));
    B.box(0.16, 0.035, 0.05, C.dark, sx * 0.72, 0.975, -0.95);
  }
  B.box(1.38, 0.2, 0.07, C.trim, 0, 0.74, -2.92);                       // aft coaming
  B.box(1.3, 0.12, 0.3, C.trim, 0, 0.72, -2.55);                        // stern thwart (the helm seat)
  B.box(0.5, 0.04, 0.06, C.metal, 0, SHEET_BLOCK.y - 0.06, SHEET_BLOCK.z);   // mainsheet horse
  // Foredeck: samson post, cleats, a coil of rope, the bowsprit and its bobstay, the anchor roller.
  B.box(0.09, 0.3, 0.09, C.trim, 0, dy(3.0) + 0.15, 3.0); B.box(0.26, 0.04, 0.04, C.trim, 0, dy(3.0) + 0.22, 3.0);
  for (const [x, z] of [[0.42, 2.55], [-0.42, 2.55], [0.86, -2.4], [-0.86, -2.4]]) {
    B.box(0.05, 0.05, 0.05, C.dark, x, dy(z) + 0.03, z); B.box(0.04, 0.03, 0.2, C.dark, x, dy(z) + 0.065, z);
  }
  B.geo(new THREE.TorusGeometry(0.15, 0.035, 5, 12), C.rope, B.at(-0.38, dy(2.1) + 0.035, 2.1, Math.PI / 2, 0, 0));
  B.geo(new THREE.TorusGeometry(0.1, 0.03, 5, 10), C.rope, B.at(-0.38, dy(2.1) + 0.085, 2.1, Math.PI / 2, 0, 0));
  B.rod(V(0, 0.99, 3.05), V(0, 1.1, 4.2), 0.07, 0.04, C.spar, 6, true);
  B.rod(V(0, 1.08, 4.14), V(0, 0.22, 3.56), 0.012, 0.012, C.wire, 4);
  B.box(0.08, 0.07, 0.3, C.metal, ROLLER.x, ROLLER.y - 0.06, ROLLER.z - 0.1);
  // Rails: stanchions and two lifelines each side, run to the stem head.
  const SZ = [-3.05, -2.05, -1.0, 0.15, 1.3, 2.3, 3.05];
  for (const sx of [1, -1]) {
    let pt = null, pm = null;
    for (const z of SZ) {
      const x = sx * (beamAt(z) - 0.03), y = sheerAt(z);
      const foot = V(x, y, z), topP = V(x * 0.985, y + 0.56, z), midP = V(x * 0.992, y + 0.3, z);
      B.rod(foot, topP, 0.016, 0.014, C.metal, 5, true);
      if (pt) { B.rod(pt, topP, 0.009, 0.009, C.metal, 3); B.rod(pm, midP, 0.007, 0.007, C.metal, 3); }
      pt = topP; pm = midP;
    }
    B.rod(pt, V(0, sheerAt(3.62) + 0.14, 3.62), 0.009, 0.009, C.metal, 3);
  }
  // Stern rail across the transom, the lantern pole, and a life ring on the cabin.
  { const z = SZ[0], y = sheerAt(z); B.rod(V(beamAt(z) * 0.985 - 0.03, y + 0.56, z), V(-(beamAt(z) * 0.985 - 0.03), y + 0.56, z), 0.012, 0.012, C.metal, 4); }
  B.rod(V(-0.62, 0.66, STERN_Z + 0.45), V(-0.62, 1.68, STERN_Z + 0.45), 0.035, 0.03, C.trim, 5);
  B.geo(new THREE.CylinderGeometry(0.03, 0.15, 0.1, 6), C.dark, B.at(-0.62, 2.02, STERN_Z + 0.45));
  B.geo(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 6), C.dark, B.at(-0.62, 1.65, STERN_Z + 0.45));
  for (let k = 0; k < 4; k++) B.geo(new THREE.TorusGeometry(0.17, 0.05, 6, 5, Math.PI / 2), k % 2 ? '#ffffff' : C.stripe, B.at(0.33, 0.96, z0 - 0.06, 0, 0, k * Math.PI / 2));
}


// Small gear that only reads up close: its own mesh, hidden when the camera is far away (ocean.js, boat.viewFade).
function buildDetails(B) {
  const dy = deckHeight, WHITE = '#f4f1ea', BLUE = '#2f5d8a';
  // Fenders hung over the side on lanyards.
  for (const sx of [1, -1]) for (const z of [-1.25, 0.95]) {
    const y = sheerAt(z) - 0.42, x = sx * (halfBreadth(z, y) + 0.1);
    B.geo(new THREE.CylinderGeometry(0.085, 0.085, 0.36, 8), WHITE, B.at(x, y, z));
    B.geo(new THREE.CylinderGeometry(0.05, 0.085, 0.07, 8), BLUE, B.at(x, y + 0.215, z)); B.geo(new THREE.CylinderGeometry(0.085, 0.05, 0.07, 8), BLUE, B.at(x, y - 0.215, z));
    B.rod(V(x, y + 0.25, z), V(sx * (beamAt(z) - 0.03), sheerAt(z) + 0.3, z), 0.008, 0.008, C.rope, 3);
  }
  // Blocks: the mainsheet tackle, the jib sheet leads on their tracks, turning blocks at the mast foot.
  B.box(0.07, 0.09, 0.06, C.dark, 0, SHEET_BLOCK.y - 0.01, SHEET_BLOCK.z); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.075, 8), C.brass, B.at(0, SHEET_BLOCK.y - 0.01, SHEET_BLOCK.z, 0, 0, Math.PI / 2));
  for (const sx of [1, -1]) {
    B.box(0.035, 0.02, 0.7, C.metal, sx * 0.84, dy(0.35) + 0.012, 0.35);
    B.box(0.03, 0.15, 0.03, C.metal, sx * 0.84, dy(0.35) + 0.085, 0.35);
    B.box(0.05, 0.07, 0.07, C.dark, sx * 0.84, 0.82, 0.35); B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), C.brass, B.at(sx * 0.84, 0.82, 0.35, 0, 0, Math.PI / 2));
    B.box(0.05, 0.05, 0.06, C.dark, sx * 0.14, dy(MAST_Z) + 0.04, MAST_Z + 0.14);
    B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 6), C.metal, B.at(sx * 0.72, 1.02, -0.95));           // winch handles' sockets
    B.box(0.035, 0.11, 0.035, C.trim, sx * 0.4, 1.31, -0.28); B.geo(new THREE.SphereGeometry(0.055, 6, 4), C.stripe, B.at(sx * 0.4, 1.39, -0.28));   // cowl vents
  }
  B.box(0.03, 0.035, 0.14, C.dark, 0.09, 1.35, MAST_Z); B.box(0.03, 0.035, 0.14, C.dark, -0.09, 1.2, MAST_Z);   // halyard cleats on the mast
  B.geo(new THREE.TorusGeometry(0.07, 0.022, 4, 8), C.rope, B.at(0.115, 1.27, MAST_Z, 0, Math.PI / 2, 0));       // halyard coil hung on its cleat
  // Coiled ropes: on the cabin top, and hung on the port coaming.
  B.geo(new THREE.TorusGeometry(0.12, 0.03, 5, 11), C.rope, B.at(0.3, 1.3, 1.05, Math.PI / 2, 0, 0)); B.geo(new THREE.TorusGeometry(0.075, 0.026, 5, 9), C.rope, B.at(0.3, 1.345, 1.05, Math.PI / 2, 0, 0));
  B.geo(new THREE.TorusGeometry(0.1, 0.025, 5, 10), C.rope, B.at(0.675, 0.74, -1.75, 0, Math.PI / 2, 0));
  // Stove pipe, boat hook along the cabin top.
  B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 6), C.dark, B.at(-0.3, 1.39, 1.12)); B.geo(new THREE.CylinderGeometry(0.02, 0.07, 0.05, 6), C.dark, B.at(-0.3, 1.535, 1.12));
  B.rod(V(-0.53, 1.265, 0.05), V(-0.53, 1.265, 1.3), 0.015, 0.015, C.trim, 5, true); B.box(0.03, 0.03, 0.09, C.brass, -0.53, 1.265, 1.34); B.box(0.07, 0.025, 0.025, C.brass, -0.505, 1.265, 1.375);
  // Foredeck hatch with a wooden frame.
  B.box(0.48, 0.07, 0.44, C.trim, 0, dy(2.1) + 0.035, 2.1); B.box(0.38, 0.03, 0.34, C.cabin, 0, dy(2.1) + 0.08, 2.1); B.box(0.1, 0.025, 0.03, C.brass, 0, dy(2.1) + 0.105, 1.97);
  // Ground tackle: a windlass, and the chain from the anchor on its roller to the chain pipe.
  B.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), C.metal, B.at(ROLLER.x, dy(3.3) + 0.09, 3.3, 0, 0, Math.PI / 2));
  B.box(0.26, 0.04, 0.12, C.dark, ROLLER.x, dy(3.3) + 0.02, 3.3); B.box(0.03, 0.2, 0.03, C.dark, ROLLER.x + 0.14, dy(3.3) + 0.14, 3.3, 0.5, 0, 0);
  for (let k = 0; k < 7; k++) { const z = 3.38 + k * 0.062; B.box(k % 2 ? 0.02 : 0.045, k % 2 ? 0.045 : 0.02, 0.07, '#77828c', ROLLER.x, lerp(dy(3.3) + 0.14, ROLLER.y - 0.02, k / 6), z); }
  // Fishing gear at the stern: two rod holders on the rail (a spare rod in one), a bait box, and a cooler by the cabin door.
  const ry = sheerAt(-3.05) + 0.5;
  for (const x of [0.02, -0.28]) B.rod(V(x, ry - 0.2, -3.02), V(x, ry + 0.08, -3.1), 0.03, 0.03, C.dark, 6);
  B.rod(V(-0.28, ry - 0.12, -3.04), V(-0.28, ry + 1.5, -3.52), 0.014, 0.006, '#b98a4a', 4); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8), C.dark, B.at(-0.31, ry + 0.24, -3.14, 0, 0, Math.PI / 2));
  B.box(0.26, 0.14, 0.17, '#3f7f6a', 0.32, dy(-3.11) + 0.07, -3.11); B.box(0.28, 0.035, 0.19, '#56a188', 0.32, dy(-3.11) + 0.155, -3.11); B.box(0.1, 0.02, 0.02, C.dark, 0.32, dy(-3.11) + 0.185, -3.11);
  B.box(0.4, 0.26, 0.28, WHITE, -0.45, dy(-0.72) + 0.13, -0.72); B.box(0.42, 0.06, 0.3, BLUE, -0.45, dy(-0.72) + 0.29, -0.72); B.box(0.16, 0.02, 0.03, WHITE, -0.45, dy(-0.72) + 0.33, -0.72);
  // A bucket on the starboard side deck.
  B.geo(new THREE.CylinderGeometry(0.1, 0.075, 0.18, 8, 1, true), C.stripe, B.at(-0.9, dy(-1.9) + 0.09, -1.9)); B.geo(new THREE.CylinderGeometry(0.073, 0.073, 0.01, 8), '#8a3526', B.at(-0.9, dy(-1.9) + 0.02, -1.9));
  B.geo(new THREE.TorusGeometry(0.095, 0.008, 3, 8, Math.PI), C.metal, B.at(-0.9, dy(-1.9) + 0.18, -1.9));
  // Door furniture and hinges, a brass bell by the door, trim strips along the cabin foot.
  B.box(0.03, 0.03, 0.02, C.brass, 0.03, 0.93, -0.495); B.box(0.03, 0.03, 0.02, C.brass, -0.03, 0.93, -0.495);
  B.geo(new THREE.CylinderGeometry(0.03, 0.05, 0.07, 6), C.brass, B.at(-0.33, 1.08, -0.49)); B.box(0.03, 0.02, 0.05, C.dark, -0.33, 1.13, -0.475);
  for (const sx of [1, -1]) B.box(0.025, 0.04, 1.95, C.trim, sx * 0.64, dy(0.5) + 0.0, 0.525);
}

// Where the spreaders and shrouds run (boat frame), shared by the rig mesh and the sail clearance test.
function rigPoints() {
  const hounds = V(0, 7.6, MAST_Z), SP_Y = 5.1, SP_W = 0.58, sides = [];
  for (const sx of [1, -1]) sides.push({ root: V(0, SP_Y, MAST_Z), tip: V(sx * SP_W, SP_Y + 0.04, MAST_Z - 0.06),
    chain: V(sx * (beamAt(MAST_Z - 0.3) - 0.02), sheerAt(MAST_Z - 0.3), MAST_Z - 0.3), lowerTop: V(0, SP_Y - 0.1, MAST_Z),
    chainAft: V(sx * (beamAt(MAST_Z - 0.75) - 0.02), sheerAt(MAST_Z - 0.75), MAST_Z - 0.75) });
  return { hounds, sides };
}
// The mast, spreaders and shrouds as [from, to, radius at from, radius at to]: what the jib must stay clear of.
export function rigLines() {
  const { hounds, sides } = rigPoints(), L = [[V(0, 0.62, MAST_Z), V(0, MAST_TOP, MAST_Z), 0.088, 0.048, 'mast']];
  for (const s of sides) L.push([s.root, s.tip, 0.03, 0.018, 'spreader'], [hounds, s.tip, 0.011, 0.011, 'cap shroud'], [s.tip, s.chain, 0.011, 0.011, 'cap shroud'], [s.lowerTop, s.chainAft, 0.01, 0.01, 'lower shroud']);
  return L;
}

// The standing rig: mast, spreaders, shrouds, stays. Its own mesh, so it can fade when it is between the camera and a swimmer.
function buildRig(B) {
  B.rod(V(0, 0.62, MAST_Z), V(0, MAST_TOP, MAST_Z), 0.088, 0.048, C.spar, 8, true);
  B.geo(new THREE.CylinderGeometry(0.07, 0.055, 0.1, 8), C.metal, B.at(0, MAST_TOP + 0.04, MAST_Z));          // masthead fitting
  B.rod(V(0, MAST_TOP + 0.05, MAST_Z), V(0, MAST_TOP + 0.62, MAST_Z), 0.014, 0.01, C.metal, 4);              // pennant staff
  B.box(0.2, 0.1, 0.2, C.metal, 0, 0.72, MAST_Z);                                                            // mast step
  B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8), C.metal, B.at(0, BOOM_Y, MAST_Z));                     // gooseneck band
  const { hounds, sides } = rigPoints();
  for (const { root, tip, chain, lowerTop, chainAft } of sides) {
    B.rod(root, tip, 0.03, 0.018, C.spar, 5, true);                                                           // spreader
    B.rod(hounds, tip, 0.011, 0.011, C.wire, 4); B.rod(tip, chain, 0.011, 0.011, C.wire, 4);                 // cap shroud
    B.rod(lowerTop, chainAft, 0.01, 0.01, C.wire, 4);                                                         // lower shroud
    B.box(0.03, 0.14, 0.05, C.metal, chain.x, chain.y + 0.05, chain.z); B.box(0.03, 0.14, 0.05, C.metal, chainAft.x, chainAft.y + 0.05, chainAft.z);
  }
  B.rod(V(0, 1.0, BOW_Z - 0.05), hounds, 0.012, 0.012, C.wire, 4);                                            // forestay
  B.rod(V(0, 1.1, 4.17), V(0, MAST_TOP - 0.05, MAST_Z), 0.01, 0.01, C.wire, 4);                               // outer stay to the bowsprit
  const split = V(0, 2.75, -2.62);
  B.rod(V(0, MAST_TOP - 0.02, MAST_Z), split, 0.011, 0.011, C.wire, 4);                                       // backstay, split to the quarters
  for (const sx of [1, -1]) B.rod(split, V(sx * 0.66, sheerAt(-3.2), -3.2), 0.01, 0.01, C.wire, 4);
}

// The boom and what swings with it (in the boom pivot's frame: mast at the origin, boom along -z).
function buildBoom(B) {
  B.rod(V(0, 0, 0.02), V(0, 0, -BOOM_LEN), 0.058, 0.045, C.spar, 7, true);
  B.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 7), C.metal, B.at(0, 0, -BOOM_LEN + 0.05, Math.PI / 2, 0, 0));
  B.rod(V(0, -0.04, -1.15), V(0, -0.62, -0.09), 0.012, 0.012, C.rope, 4);                                     // vang
  B.box(0.05, 0.09, 0.07, C.dark, 0, -0.085, -SHEET_BOOM);                                                    // mainsheet block
  B.box(0.04, 0.07, 0.06, C.dark, 0, -0.07, -1.15);
}

// ───────────────────────────── Sails ─────────────────────────────
// A triangular sail (tack A, head B, clew C) as a grid that is re-shaped every frame. The cloth is self-lit so the shaded
// side stays bright against the water. It carries a hard-edged colour band, panel seams, and (mainsail) reef points.
export const SAIL_ROWS = 12, SAIL_COLS = 8;
export function makeSail(color, band, LOOK, reefMarks = false) {
  const n = (SAIL_ROWS + 1) * (SAIL_COLS + 1), idx = [], sr = new Float32Array(n * 2);
  for (let i = 0, o = 0; i <= SAIL_ROWS; i++) for (let j = 0; j <= SAIL_COLS; j++, o += 2) { sr[o] = i / SAIL_ROWS; sr[o + 1] = j / SAIL_COLS; }
  for (let i = 0; i < SAIL_ROWS; i++) for (let j = 0; j < SAIL_COLS; j++) {
    const a = i * (SAIL_COLS + 1) + j, b = a + 1, c = a + SAIL_COLS + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSail', new THREE.BufferAttribute(sr, 2));   // height up the cloth (0 foot, 1 head), luff → leech
  g.setIndex(idx);
  const uBand = { value: new THREE.Color(band) }, uReef = { value: reefMarks ? 1 : 0 };
  const mesh = new THREE.Mesh(g, makeToonMaterial({ color, side: THREE.DoubleSide, key: 'ship-sail', onShader(sh) {
    sh.uniforms.uBand = uBand; sh.uniforms.uReefMarks = uReef;
    sh.uniforms.uSailGlow = LOOK.sailGlow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSail;\nvarying vec2 vSail;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSail = aSail;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uBand;\nuniform float uSailGlow, uReefMarks;\nvarying vec2 vSail;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float twBand = max(step(0.50, vSail.x) * step(vSail.x, 0.63), step(0.70, vSail.x) * step(vSail.x, 0.745));
        diffuseColor.rgb = mix(diffuseColor.rgb, uBand, twBand);
        // Panel seams across the cloth, tabling along the edges, reef points in three rows: all fade out with distance.
        float twAa = fwidth(vSail.x) * 1.2, twAaY = fwidth(vSail.y) * 1.2;
        float twNear = clamp(1.0 - twAa * 40.0, 0.0, 1.0);
        float twSeam = 1.0 - smoothstep(0.004, 0.004 + twAa, abs(fract(vSail.x * 8.0 + 0.5) - 0.5) / 8.0);
        float twEdge = 1.0 - smoothstep(0.012, 0.012 + twAaY, min(vSail.y, 1.0 - vSail.y) * (1.0 - vSail.x));
        float twLine = max(twSeam * 0.13, twEdge * 0.2);
        if (uReefMarks > 0.5) {
          float rd = min(abs(vSail.x - ${REEF_LUFF[1].toFixed(2)}), min(abs(vSail.x - ${REEF_LUFF[2].toFixed(2)}), abs(vSail.x - ${REEF_LUFF[3].toFixed(2)})));
          float tie = step(abs(fract(vSail.y * (1.0 - vSail.x) * 11.0) - 0.5), 0.07);
          twLine = max(twLine, max((1.0 - smoothstep(0.009, 0.009 + twAa, rd)) * tie * 0.5, (1.0 - smoothstep(0.0015, 0.0015 + twAa, rd)) * 0.16));
        }
        diffuseColor.rgb *= 1.0 - twLine * twNear;
        totalEmissiveRadiance = diffuseColor.rgb * uSailGlow;
        diffuseColor.rgb *= 0.55;`);
  } }));
  mesh.castShadow = true; mesh.frustumCulled = false;
  return mesh;
}
// Shapes the cloth between its three corners.
//   belly: signed camber as a fraction of the chord, along the sail's own normal (B-A) × (C-A).
//   luff 0..1: how hard the cloth is flapping.  twist: radians the head falls off about the vertical, relative to the foot.
//   reef 0..0.5: this much of the luff is tied down along the foot (A, B, C are the corners of the FULL sail: the head
//   comes down by that much and the cloth below the reef band lies bundled on the boom).  roach: leech curve, fraction of chord.
export function shapeSail(mesh, A, B, Cw, belly, luff, t, phase, twist = 0, reef = 0, roach = 0) {
  if (mesh.userData.jibRig) return shapeJib(mesh, A, B, Cw, belly, luff, t, phase);   // the headsail keeps clear of the main and the rig
  const pos = mesh.geometry.attributes.position, arr = pos.array;
  const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = Cw.x - A.x, vy = Cw.y - A.y, vz = Cw.z - A.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  const gustiness = 0.65 + 0.35 * Math.sin(t * 3.1 + phase * 2.0), sag = Math.abs(belly) * 0.12, span = 1 - reef;
  for (let i = 0, o = 0; i <= SAIL_ROWS; i++) {
    const s0 = i / SAIL_ROWS, s = Math.max(s0, reef), sl = span > 1e-3 ? (s - reef) / span : 0;   // sl: 0 at the new foot, 1 at the head
    const bundle = reef > 0 && s0 < reef ? (reef - s0) / reef : 0;                                  // cloth tied along the boom
    const px = lerp(A.x, B.x, s) - ux * reef, py = lerp(A.y, B.y, s) - uy * reef, pz = lerp(A.z, B.z, s) - uz * reef;
    const a = twist * sl, ca = Math.cos(a), sa = Math.sin(a);
    const c0x = lerp(Cw.x, B.x, s) - lerp(A.x, B.x, s), cy = lerp(Cw.y, B.y, s) - lerp(A.y, B.y, s), c0z = lerp(Cw.z, B.z, s) - lerp(A.z, B.z, s);
    const cx = c0x * ca + c0z * sa, cz = -c0x * sa + c0z * ca;
    const chord = Math.hypot(cx, cy, cz), rowFill = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, sl * 1.15 + 0.1));
    // The flapping needs some cloth to show: near the head it keeps the amplitude of a 1 m chord.
    const flapAmp = luff * gustiness * Math.max(chord, Math.min(1, (1 - sl) * 6));
    const flog = 1 + luff * (0.1 * Math.sin(sl * 9 - t * 17 + phase) + 0.05 * Math.sin(sl * 15 + t * 11 + phase));   // the leech snakes in and out
    const round = 1 + roach * Math.sin(Math.PI * Math.min(1, sl * 0.92 + 0.04));
    const roll = bundle > 0 ? Math.sin(bundle * Math.PI) : 0;
    for (let j = 0; j <= SAIL_COLS; j++, o += 3) {
      const r = j / SAIL_COLS;
      const fill = Math.sin(Math.PI * Math.pow(r, 0.8)) * rowFill;
      const flap = flapAmp * Math.pow(r, 0.7) * (Math.sin(r * 7 - t * 14 + sl * 5 + phase) * 0.26 + Math.sin(r * 4 + t * 22 + sl * 9 + phase) * 0.1);
      const d = bundle > 0 ? roll * 0.07 * (i % 2 ? 1 : -1) * Math.sin(Math.PI * r) : chord * belly * fill + flap;
      const rr = r * (1 + (flog - 1) * r) * (1 + (round - 1) * r * r);
      arr[o] = px + cx * rr + nx * d;
      arr[o + 1] = py + cy * rr + ny * d - (bundle > 0 ? 0.035 + 0.1 * roll * Math.sin(Math.PI * Math.min(1, r * 1.1)) : chord * sag * fill) + (flog - 1) * r * 0.6;
      arr[o + 2] = pz + cz * rr + nz * d;
    }
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

// The jib. A working jib that swings about its luff like the real thing: the clew sweeps an arc out and forward as the
// sheet is eased, so the whole sail lives in the foretriangle, ahead of the mast, spreaders and shrouds on every heading.
// The mainsail can still come to it (boom squared off, belly blown forward past the mast), so every frame the cloth is
// checked against the mainsail as it is drawn right now: the jib is sheeted no further out than the gap allows, and where
// there is no room it is flattened and hangs blanketed on the centreline instead of passing through the main.
// ocean.js calls shapeSail(jib, tack, head, clew, belly, luff, t, phase) with the clew of the old overlapping sail. Only
// the side, the sheet angle, the hoist and the roll are read from that; the true clew is written back so the sheets follow.
const JIB = { head: 0.9,             // the head stops this far up the stay: the mainsail's luff pumps fore and aft when it flogs
  clewZ: MAST_Z + 0.26,              // clew of the full sail sheeted flat on the centreline: just ahead of the mast
  gain: 1.6, maxAngle: 1.3,          // sheet angle about the luff = old plan angle × gain (11° close-hauled, 45° reaching, 75° winged)
  twist: 0.18,                       // the head falls off this much more than the foot
  gap: 0.11, ramp: 4,                // metres kept between the two cloths; radians of room given back per metre the main is still away
  fullLuff: 6.25, fullRise: 0.5 };   // ocean.js: luff height at full hoist, clew height above the tack (to read hoist and roll back)
const jibM = new THREE.Vector3();
export function shapeJib(mesh, A, B, Cw, belly, luff, t, phase) {
  const pos = mesh.geometry.attributes.position, arr = pos.array, W = SAIL_COLS + 1;
  // Luff axis u (tack → head) and the aft perpendicular w, both in the centre plane.
  const hoist = clamp((B.y - A.y) / JIB.fullLuff, 0.05, 1);
  const By = A.y + (B.y - A.y) * JIB.head, Bz = A.z + (B.z - A.z) * JIB.head;
  const H = Math.max(1e-3, Math.hypot(By - A.y, Bz - A.z)), uy = (By - A.y) / H, uz = (Bz - A.z) / H, wy = uz, wz = -uy;
  // How much of the sail is unrolled (reefs roll it up round the stay), read back from the clew height.
  const rise0 = JIB.fullRise - 0.3 * (1 - hoist), roll = clamp(((Cw.y - A.y) / Math.max(0.05, rise0) - 0.25) / 0.75, 0.05, 1);
  // The clew with the sail flat on the centreline, as (along the luff, out from the luff).
  const c0y = Cw.y - A.y, c0z = -(A.z - JIB.clewZ) * roll;
  const hc = c0y * uy + c0z * uz, rc = Math.max(1e-3, c0y * wy + c0z * wz), foot = Math.hypot(hc, rc);
  // The sheet angle that is asked for: side and ease from the old clew.
  const want = clamp(Math.atan2(Cw.x - A.x, Math.max(0.2, A.z - Cw.z)) * JIB.gain, -JIB.maxAngle, JIB.maxAngle);
  const fillAt = (r) => Math.sin(Math.PI * Math.pow(r, 0.8));
  const rowFillAt = (s) => 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, s * 1.15 + 0.1));
  const flapK = Math.abs(luff) * 0.37;

  // Where the mainsail is, this frame, ahead of the mast: every such point bounds the sheet angle from its own side.
  // lo1..hi1: the room with full camber and flapping. lo0..hi0: the room for the cloth pulled flat.
  let lo1 = -9, hi1 = 9, lo0 = -9, hi0 = 9, n = 0, luffZ = 0;
  const rig = mesh.userData.jibRig, near = jibNear;
  if (rig && rig.main.visible !== false) {
    const P = rig.main.geometry.attributes.position.array, pivot = rig.boomPivot;
    pivot.updateMatrix();
    for (let i2 = 0; i2 <= 2 * SAIL_ROWS; i2++) for (let j2 = 0; j2 <= 2 * SAIL_COLS; j2++) {
      const ia = (i2 >> 1) * W, ib = ((i2 + 1) >> 1) * W, ja = j2 >> 1, jb = (j2 + 1) >> 1;
      const a = (ia + ja) * 3, b = (ia + jb) * 3, c = (ib + ja) * 3, d = (ib + jb) * 3;
      jibM.set((P[a] + P[b] + P[c] + P[d]) * 0.25, (P[a + 1] + P[b + 1] + P[c + 1] + P[d + 1]) * 0.25, (P[a + 2] + P[b + 2] + P[c + 2] + P[d + 2]) * 0.25).applyMatrix4(pivot.matrix);
      if (j2 === 0) { luffZ = jibM.z; continue; }
      if (jibM.z < MAST_Z + 0.02 || jibM.z < luffZ + 0.04) continue;       // only cloth that has blown forward of its own luff
      const dy = jibM.y - A.y, dz = jibM.z - A.z, h = dy * uy + dz * uz, pw = dy * wy + dz * wz, rho = Math.hypot(jibM.x, pw);
      const q = rho / rc, s = (h - q * hc) / H;
      if (s < -0.06 || s > 1.04) continue;
      const sc = clamp(s, 0, 1), reach = rc * (1 - sc);                     // how far the cloth reaches from the luff at this height
      // Cloth still outside the jib's sweep closes the room gradually as it comes in, so the jib swings clear rather than jumps.
      const out = rho - reach - JIB.gap, ramp = out > 0 ? out * JIB.ramp : 0;
      if (ramp > 3) continue;
      const r = clamp(rho / Math.max(1e-3, reach), 0, 1), chord = foot * (1 - sc), T = 1 + JIB.twist * sc;
      const sg = jibM.x >= 0 ? 1 : -1, al = Math.atan2(jibM.x, pw);
      const bulge = Math.max(0, -sg * belly) * chord * fillAt(r) * rowFillAt(sc), env = flapK * chord * Math.pow(r, 0.7);
      const need0 = Math.asin(Math.min(1, JIB.gap / Math.max(rho, 1e-3))), need1 = Math.asin(Math.min(1, (JIB.gap + bulge + env) / Math.max(rho, 1e-3)));
      if (sg > 0) { hi0 = Math.min(hi0, (al - need0) / T + ramp); hi1 = Math.min(hi1, (al - need1) / T + ramp); }
      else { lo0 = Math.max(lo0, (al + need0) / T - ramp); lo1 = Math.max(lo1, (al + need1) / T - ramp); }
      if (out <= 0 && n * 6 < near.length) { const o = n * 6; near[o] = rho; near[o + 1] = al; near[o + 2] = sg; near[o + 3] = bulge + env; near[o + 4] = T; n++; }
    }
  }
  let ang = want, slack = 1;   // slack: 1 = full camber and flap, 0 = pulled flat
  if (lo1 <= hi1) ang = clamp(want, lo1, hi1);
  else {
    ang = lo0 <= hi0 ? clamp((lo1 + hi1) * 0.5, lo0, hi0) : (lo0 + hi0) * 0.5;
    for (let k = 0; k < n; k++) {
      const o = k * 6, room = near[o + 2] * near[o] * Math.sin(clamp(near[o + 1] - ang * near[o + 4], -1.5, 1.5)) - JIB.gap;
      if (near[o + 3] > 1e-6) slack = Math.min(slack, Math.max(0, room / near[o + 3]));
    }
  }
  const js = mesh.userData.jibState || (mesh.userData.jibState = {});   // for tests and debugging
  js.angle = ang; js.want = want; js.slack = slack; js.blocked = n; js.roll = roll;

  const bel = belly * slack, lf = luff * slack;
  const gustiness = 0.65 + 0.35 * Math.sin(t * 3.1 + phase * 2.0), sag = Math.abs(bel) * 0.12;
  for (let i = 0, o = 0; i <= SAIL_ROWS; i++) {
    const s = i / SAIL_ROWS, a = ang * (1 + JIB.twist * s), ca = Math.cos(a), sa = Math.sin(a);
    const ly = A.y + (By - A.y) * s, lz = A.z + (Bz - A.z) * s;
    const cu = hc * (1 - s), cw = rc * (1 - s), chord = foot * (1 - s), rowFill = rowFillAt(s);
    // Flogging only ever shortens the leech (never past the mast); the flapping scales with the chord, so the head stays put.
    const flog = 1 - lf * (0.09 + 0.07 * Math.sin(s * 9 - t * 17 + phase) + 0.02 * Math.sin(s * 15 + t * 11 + phase));
    const flapAmp = lf * gustiness * chord;
    for (let j = 0; j <= SAIL_COLS; j++, o += 3) {
      const r = j / SAIL_COLS, fill = fillAt(r) * rowFill;
      const flap = flapAmp * Math.pow(r, 0.7) * (Math.sin(r * 7 - t * 14 + s * 5 + phase) * 0.26 + Math.sin(r * 4 + t * 22 + s * 9 + phase) * 0.1);
      const d = -chord * bel * fill + flap;                      // toward +x when sheeted flat (belly > 0 bulges to -x, as shapeSail does)
      const rr = r * (1 + (flog - 1) * r);
      arr[o] = A.x + rr * cw * sa + d * ca;
      arr[o + 1] = ly + rr * (cu * uy + cw * ca * wy) - d * sa * wy - chord * sag * fill + (flog - 1) * r * 0.6;
      arr[o + 2] = lz + rr * (cu * uz + cw * ca * wz) - d * sa * wz;
    }
  }
  const k = SAIL_COLS * 3; Cw.set(arr[k], arr[k + 1], arr[k + 2]);   // the true clew, for the sheets
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}
const jibNear = new Float32Array(6 * 425);

// A ribbon that trails downwind and ripples: the masthead pennant and the ensign.
const STREAM_SEG = 6;
export function makeStreamer(material, len = 2.6, hoist = 0.27, taper = 0.75) {
  const g = new THREE.BufferGeometry(), idx = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((STREAM_SEG + 1) * 6), 3));
  for (let k = 0; k < STREAM_SEG; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.castShadow = true;
  mesh.userData.len = len; mesh.userData.hoist = hoist; mesh.userData.taper = taper;
  return mesh;
}
export function shapeStreamer(mesh, t, strength) {
  const pos = mesh.geometry.attributes.position, arr = pos.array, { len, hoist, taper } = mesh.userData;
  for (let k = 0, o = 0; k <= STREAM_SEG; k++, o += 6) {
    const u = k / STREAM_SEG, x = Math.sin(u * 5.5 - t * 13) * 0.115 * len * u * (0.5 + 0.5 * strength), h = hoist * (1 - taper * u);
    const z = u * len * (0.45 + 0.55 * strength), droop = -u * u * 0.54 * len * (1 - strength);
    arr[o] = x; arr[o + 1] = h + droop; arr[o + 2] = z; arr[o + 3] = x; arr[o + 4] = -h + droop; arr[o + 5] = z;
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

// Telltales: short ribbons on the cloth that stream aft when the sail is drawing and dance when it luffs.
// spots: [row, column, side] on the sail grid (side ±1 = which face, 0 = off the leech).
const TELL_LEN = 0.27;
export function makeTelltales(spots, material) {
  const n = spots.length, g = new THREE.BufferGeometry(), idx = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 18), 3));
  for (let k = 0; k < n; k++) { const b = k * 6; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4); }
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false;
  mesh.userData.spots = spots;
  return mesh;
}
export function shapeTelltales(mesh, sail, luff, t) {
  const spots = mesh.userData.spots, S = sail.geometry.attributes.position.array, arr = mesh.geometry.attributes.position.array, W = SAIL_COLS + 1;
  for (let k = 0, o = 0; k < spots.length; k++) {
    const [i, j, side] = spots[k], a = (i * W + j) * 3, b = (i * W + Math.max(0, j - 1)) * 3, c = ((i + 1) * W + j) * 3;
    let dx = S[a] - S[b], dy = S[a + 1] - S[b + 1], dz = S[a + 2] - S[b + 2];
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    let ux = S[c] - S[a], uy = S[c + 1] - S[a + 1], uz = S[c + 2] - S[a + 2];
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const nx = dy * uz - dz * uy, ny = dz * ux - dx * uz, nz = dx * uy - dy * ux;
    const wild = 0.05 + 0.6 * luff, ph = k * 2.3;
    for (let m = 0; m < 3; m++, o += 6) {
      const u = m / 2, w = Math.sin(t * (15 + k) + ph + u * 2.4) * wild * u, lift = Math.sin(t * 11.3 + ph * 1.7 + u * 1.9) * wild * 0.7 * u - luff * 0.12 * u * u;
      const px = S[a] + dx * TELL_LEN * u * (1 - 0.3 * luff) + nx * (side * 0.025 + w * TELL_LEN) + ux * lift * TELL_LEN;
      const py = S[a + 1] + dy * TELL_LEN * u * (1 - 0.3 * luff) + ny * (side * 0.025 + w * TELL_LEN) + uy * lift * TELL_LEN;
      const pz = S[a + 2] + dz * TELL_LEN * u * (1 - 0.3 * luff) + nz * (side * 0.025 + w * TELL_LEN) + uz * lift * TELL_LEN;
      const h = 0.022 * (1 - 0.35 * u);
      arr[o] = px + ux * h; arr[o + 1] = py + uy * h; arr[o + 2] = pz + uz * h;
      arr[o + 3] = px - ux * h; arr[o + 4] = py - uy * h; arr[o + 5] = pz - uz * h;
    }
  }
  mesh.geometry.attributes.position.needsUpdate = true;
}

// Running rigging that moves (sheets, topping lift): thin three-sided ropes rebuilt each frame.
export function makeRopes(maxSeg, material) {
  const g = new THREE.BufferGeometry(), idx = [];
  const pos = new Float32Array(maxSeg * 18), nor = new Float32Array(maxSeg * 18);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  for (let s = 0; s < maxSeg; s++) { const b = s * 6; for (let k = 0; k < 3; k++) { const a0 = b + k, a1 = b + (k + 1) % 3; idx.push(a0, a1, a0 + 3, a1, a1 + 3, a0 + 3); } }
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.castShadow = true;
  let n = 0;
  const CS = [1, -0.5, -0.5], SN = [0, 0.8660254, -0.8660254];
  return {
    mesh,
    begin() { n = 0; },
    seg(ax, ay, az, bx, by, bz, r = 0.012) {
      if (n >= maxSeg) return;
      let dx = bx - ax, dy = by - ay, dz = bz - az; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      // a perpendicular pair (u, w)
      let ux = Math.abs(dy) < 0.9 ? -dz : 0, uy = Math.abs(dy) < 0.9 ? 0 : dz, uz = Math.abs(dy) < 0.9 ? dx : -dy;
      const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
      for (let k = 0, o = n * 18; k < 3; k++, o += 3) {
        const ox = ux * CS[k] + wx * SN[k], oy = uy * CS[k] + wy * SN[k], oz = uz * CS[k] + wz * SN[k];
        pos[o] = ax + ox * r; pos[o + 1] = ay + oy * r; pos[o + 2] = az + oz * r;
        pos[o + 9] = bx + ox * r; pos[o + 10] = by + oy * r; pos[o + 11] = bz + oz * r;
        nor[o] = nor[o + 9] = ox; nor[o + 1] = nor[o + 10] = oy; nor[o + 2] = nor[o + 11] = oz;
      }
      n++;
    },
    // A rope that sags: a few segments along a drooping curve.
    sag(ax, ay, az, bx, by, bz, droop, r = 0.012, parts = 4) {
      let px = ax, py = ay, pz = az;
      for (let k = 1; k <= parts; k++) {
        const u = k / parts, x = lerp(ax, bx, u), y = lerp(ay, by, u) - droop * 4 * u * (1 - u), z = lerp(az, bz, u);
        this.seg(px, py, pz, x, y, z, r); px = x; py = y; pz = z;
      }
    },
    end() { g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; g.setDrawRange(0, n * 18); },
  };
}

// ───────────────────────────── Anchor and chain ─────────────────────────────
const CHAIN_MAX = 260, LINK = 0.24;
export function makeAnchorGear(scene) {
  const B = makeBatch();
  // A fisherman's anchor, shank along +y (ring at the top), flukes at the bottom.
  B.rod(V(0, -0.02, 0), V(0, 0.62, 0), 0.028, 0.024, C.dark, 5, true);
  B.rod(V(-0.2, 0.56, 0), V(0.2, 0.56, 0), 0.018, 0.018, C.dark, 4, true);        // stock
  B.geo(new THREE.TorusGeometry(0.045, 0.012, 4, 8), C.metal, B.at(0, 0.67, 0));  // ring
  for (const s of [1, -1]) {
    B.rod(V(0, 0, 0), V(0, 0.12, s * 0.26), 0.026, 0.02, C.dark, 4, true);        // arms
    B.box(0.11, 0.11, 0.025, C.dark, 0, 0.15, s * 0.27, s * 0.9, 0, 0);           // flukes
  }
  const anchor = B.mesh(makeToonMaterial({ vertexColors: true, key: 'boat' }));
  anchor.frustumCulled = false; scene.add(anchor);
  const link = new THREE.BoxGeometry(0.04, 0.105, LINK * 0.92);   // every other link is turned a quarter, so the run reads as chain
  const chain = new THREE.InstancedMesh(link, makeToonMaterial({ color: '#77828c', key: 'boat' }), CHAIN_MAX);
  chain.frustumCulled = false; chain.count = 0; chain.castShadow = false; scene.add(chain);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qr = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);
  const p = new THREE.Vector3(), pn = new THREE.Vector3(), ring = new THREE.Vector3(), dir = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const curve = (a, b, slack, floor, u, out) => {   // a: roller, b: anchor ring. Slack chain hangs steeply, then lies along the bottom.
    const k = 1 + 4 * slack;
    out.set(lerp(a.x, b.x, u), Math.max(lerp(a.y, b.y, 1 - Math.pow(1 - u, k)), Math.min(a.y, floor)), lerp(a.z, b.z, u));
    return out;
  };
  return {
    anchor, chain, triangles: B.triangles,
    // Stowed on the bow roller: position and attitude come from the boat.
    stow(pos, quat) { anchor.position.copy(pos); anchor.quaternion.copy(quat); chain.count = 0; },
    // Deployed: anchor at `at` (lying over when on the bottom), chain from the roller.
    deploy(roller, at, lie, slack, floor, yaw) {
      anchor.position.copy(at);
      anchor.rotation.set(lie * 1.35, yaw, 0, 'YXZ');
      const tip = 0.67 * Math.sin(lie * 1.35);
      ring.set(at.x + Math.sin(yaw) * tip, at.y + 0.67 * Math.cos(lie * 1.35), at.z + Math.cos(yaw) * tip); at = ring;   // the chain ends at the ring
      const len = roller.distanceTo(at) * (1 + 0.35 * slack), n = Math.min(CHAIN_MAX, Math.max(2, Math.ceil(len / LINK)));
      curve(roller, at, slack, floor, 0, p);
      for (let k = 0; k < n; k++) {
        curve(roller, at, slack, floor, (k + 1) / n, pn);
        dir.subVectors(pn, p); const dl = dir.length() || 1; dir.multiplyScalar(1 / dl);
        q.setFromUnitVectors(zAxis, dir);
        if (k % 2) q.multiply(qr.setFromAxisAngle(zAxis, Math.PI / 2));
        p.add(pn).multiplyScalar(0.5);
        one.set(1, 1, dl / LINK);
        chain.setMatrixAt(k, m4.compose(p, q, one));
        p.copy(pn);
      }
      chain.count = n; chain.instanceMatrix.needsUpdate = true;
    },
  };
}

// Chain and windlass sounds, synthesised (the game has no sound files). Quietly does nothing without Web Audio.
export function makeChainSound() {
  let ctx = null, noise = null, master = null, failed = false;
  function ensure() {
    if (ctx || failed) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { failed = true; return null; }
    try {
      ctx = new AC();
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0); let s = 1234567;
      for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
      master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    } catch (e) { ctx = null; failed = true; }
    return ctx;
  }
  function hit(at, freq, q, gain, len) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0008, at + len);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(at, (at * 7.31) % 0.8, len + 0.03);
  }
  let seed = 99;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const api = {
    volume: 1, played: 0,
    // Links rattling over the roller for `seconds`, `rate` links a second (fast when dropping, slow clanks when hauling).
    rattle(seconds, rate, gain = 0.5) {
      api.played++;
      if (!ensure() || api.volume <= 0) return;
      try {
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const t0 = ctx.currentTime + 0.02, n = Math.min(400, Math.round(seconds * rate));
        for (let k = 0; k < n; k++) {
          const at = t0 + (k + rnd() * 0.6) / rate;
          hit(at, 1700 + rnd() * 2600, 9, gain * api.volume * (0.5 + 0.5 * rnd()), 0.05 + rnd() * 0.04);
          if (k % 3 === 0) hit(at, 260 + rnd() * 240, 3, gain * api.volume * 0.8, 0.09);
        }
      } catch (e) { /* audio is a nicety */ }
    },
    splash(gain = 0.5) {
      if (!ensure() || api.volume <= 0) return;
      try { const t0 = ctx.currentTime + 0.02; hit(t0, 700, 0.6, gain * api.volume, 0.55); hit(t0 + 0.05, 2400, 0.8, gain * api.volume * 0.5, 0.35); } catch (e) { /* audio is a nicety */ }
    },
    clunk(gain = 0.6) {
      if (!ensure() || api.volume <= 0) return;
      try { const t0 = ctx.currentTime + 0.02; hit(t0, 180, 2.5, gain * api.volume, 0.22); hit(t0, 2100, 8, gain * api.volume * 0.5, 0.08); } catch (e) { /* audio is a nicety */ }
    },
  };
  return api;
}

// ───────────────────────────── The whole boat ─────────────────────────────
function nameTexture(text, port) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
  const g = cv.getContext('2d');
  if (!g) return null;
  g.clearRect(0, 0, 512, 128);
  g.font = 'italic 700 70px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = '#4a2a14'; g.strokeText(text, 256, 46, 490);
  g.fillStyle = '#ffe7ad'; g.fillText(text, 256, 46, 490);
  if (port) {   // home port, small, under the name
    g.font = '600 30px Georgia, "Times New Roman", serif'; g.lineWidth = 6;
    const spaced = port.toUpperCase().split('').join('\u200a');
    g.strokeText(spaced, 256, 106, 440); g.fillText(spaced, 256, 106, 440);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

// Deck planks, drawn in the shader where the aDeck flag is set: seams, staggered butts, a little tone per plank.
function hullMaterial() {
  return makeToonMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, key: 'ship-hull', onShader(sh) {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDeck;\nvarying vec4 vDeck;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeck = vec4(position, aDeck);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vDeck;
        float shipHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vDeck.w > 0.5) {
          float px = vDeck.x / 0.118, id = floor(px + 0.5), fx = abs(fract(px + 0.5) - 0.5);
          float aa = fwidth(px), near = clamp(1.0 - aa * 2.2, 0.0, 1.0);
          float seam = smoothstep(0.5 - 0.055 - aa, 0.5 - 0.055, fx);
          float bz = vDeck.z / 1.7 + shipHash(vec2(id, 3.0)) * 5.0, ab = fwidth(bz);
          float butt = 1.0 - smoothstep(0.006, 0.006 + ab, abs(fract(bz) - 0.5));
          float tone = 0.93 + 0.12 * shipHash(vec2(id, floor(bz)));
          diffuseColor.rgb *= mix(1.0, tone * (1.0 - 0.5 * max(seam, butt)), near);
        } else {
          // Up close the paint shows its age: plank lines along the topsides, and flat patches of scuffed, sun-faded colour.
          float sy = vDeck.y / 0.14, ay = fwidth(sy), nearH = clamp(1.0 - ay * 2.5, 0.0, 1.0) * step(abs(vDeck.x), 1.3) * step(0.1, vDeck.y) * step(vDeck.y, 1.06);
          float strake = 1.0 - smoothstep(0.03, 0.03 + ay, abs(fract(sy) - 0.5));
          vec2 sp = vec2(vDeck.z * 1.3 + vDeck.x * 0.7, vDeck.y * 4.5);
          vec2 si = floor(sp), sf = fract(sp); sf = sf * sf * (3.0 - 2.0 * sf);
          float sn = mix(mix(shipHash(si), shipHash(si + vec2(1.0, 0.0)), sf.x), mix(shipHash(si + vec2(0.0, 1.0)), shipHash(si + vec2(1.0, 1.0)), sf.x), sf.y);
          float scuff = step(0.66, sn) * 0.05 + step(0.84, sn) * 0.05;
          diffuseColor.rgb *= 1.0 - nearH * max(strake * 0.1, scuff);
        }`);
  } });
}

export function buildBoatModel(LOOK) {
  const root = new THREE.Group();
  const toon = (color, extra = {}) => makeToonMaterial({ color, key: 'boat', ...extra });

  const HB_ = makeBatch(); buildHull(HB_); buildFittings(HB_);
  const mHull = hullMaterial();
  const hull = HB_.mesh(mHull); hull.name = 'ship-hull'; root.add(hull);
  const DB = makeBatch(); buildDetails(DB);
  const detail = DB.mesh(mHull); detail.name = 'ship-detail'; detail.castShadow = false; root.add(detail);

  // Standing rig and everything else that fades when it hides a swimmer from the camera.
  const fadeMats = [];
  const fading = (m) => { m.transparent = true; fadeMats.push(m); return m; };
  const mRig = fading(makeToonMaterial({ vertexColors: true, key: 'boat' }));
  const RB = makeBatch(); buildRig(RB);
  const rig = RB.mesh(mRig); rig.name = 'ship-rig'; root.add(rig);

  // Boom and mainsail swing together about the mast.
  const boomPivot = new THREE.Group(); boomPivot.position.set(0, BOOM_Y, MAST_Z); root.add(boomPivot);
  const BB = makeBatch(); buildBoom(BB);
  boomPivot.add(BB.mesh(mRig));
  const main = makeSail(C.main, C.stripe, LOOK, true); boomPivot.add(main);
  const jib = makeSail(C.jib, C.main, LOOK, false); root.add(jib);
  fading(main.material); fading(jib.material);
  jib.userData.jibRig = { main, boomPivot };   // shapeSail keeps the jib clear of this mainsail

  // Telltales: three off the mainsail leech, three pairs on the jib luff (red to port, green to starboard).
  const mTellR = fading(new THREE.MeshBasicMaterial({ color: '#d8362a', side: THREE.DoubleSide })), mTellG = fading(new THREE.MeshBasicMaterial({ color: '#27a05a', side: THREE.DoubleSide }));
  const tellMain = makeTelltales([[4, SAIL_COLS, 0], [7, SAIL_COLS, 0], [10, SAIL_COLS, 0]], mTellR); boomPivot.add(tellMain);
  const tellJibP = makeTelltales([[3, 2, 1], [6, 2, 1], [9, 2, 1]], mTellR), tellJibS = makeTelltales([[3, 2, -1], [6, 2, -1], [9, 2, -1]], mTellG);
  root.add(tellJibP, tellJibS);

  // Sheets and the topping lift.
  const ropes = makeRopes(28, fading(toon(C.rope)));
  root.add(ropes.mesh);

  // Wind streamer at the masthead and an ensign on the backstay: both trail downwind (apparent wind).
  const pennant = makeStreamer(fading(toon(C.pennant, { side: THREE.DoubleSide })));
  pennant.material.emissive.set(C.pennant).multiplyScalar(0.45);
  pennant.position.set(0, MAST_TOP + 0.3, MAST_Z); root.add(pennant);
  const ensign = makeStreamer(fading(toon(C.stripe, { side: THREE.DoubleSide })), 0.75, 0.2, 0.15);
  ensign.material.emissive.set(C.stripe).multiplyScalar(0.4);
  ensign.position.set(0, 3.25, -2.25); root.add(ensign);
  // A burgee on a flag halyard under the starboard spreader.
  const burgee = makeStreamer(fading(toon('#2a8fa8', { side: THREE.DoubleSide })), 0.5, 0.13, 1.0);
  burgee.material.emissive.set('#2a8fa8').multiplyScalar(0.4); burgee.castShadow = false;
  burgee.position.set(-0.52, 4.75, MAST_Z - 0.06); root.add(burgee);

  // Tiller + rudder blade share one pivot at the transom.
  const tiller = new THREE.Group(); tiller.position.set(0, 0.9, STERN_Z + 0.1); root.add(tiller);
  const TB = makeBatch();
  TB.rod(V(0, 0.02, 0.0), V(0, 0.1, 1.22), 0.04, 0.026, C.trim, 5, true);
  TB.box(0.08, 0.3, 0.1, C.trim, 0, -0.08, -0.02);
  TB.box(0.07, 0.95, 0.4, C.bottom, 0, -1.68, 0.3);             // rudder blade, under the counter (its post comes up through the deck)
  tiller.add(TB.mesh(toon(0xffffff, { vertexColors: true })));

  // The sailor at the helm is the same character as on foot, in a seated pose with a hand on the tiller.
  // player.js finds this group by its place (0, 0.78, -2.15): do not move it.
  const captain = new THREE.Group(); captain.position.set(0, 0.78, -2.15); root.add(captain);
  const sailor = poseSeated(buildCharacter());
  sailor.root.position.y = -0.42;
  sailor.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  captain.add(sailor.root);

  // Lights. sky.js lights the stern lantern's glass at night; the masthead light and the portholes share that material.
  const lanternMat = new THREE.MeshBasicMaterial({ color: C.glassOff });
  const lantern = new THREE.Group(); lantern.position.set(-0.62, 1.82, STERN_Z + 0.45); root.add(lantern);
  const LB = makeBatch();
  LB.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 6), '#ffffff', LB.at(-0.62, 1.82, STERN_Z + 0.45));
  LB.geo(new THREE.SphereGeometry(0.055, 6, 5), '#ffffff', LB.at(0, MAST_TOP + 0.13, MAST_Z));
  for (const sx of [1, -1]) for (const z of [0.05, 0.9]) LB.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.036, 10), '#ffffff', LB.at(sx * (lerp(0.63, 0.56, 0.62) + 0.008), 0.99, z, 0, 0, Math.PI / 2 + sx * 0.12));
  const glass = LB.mesh(lanternMat); glass.castShadow = glass.receiveShadow = false; root.add(glass);
  // Side lights on the cabin: red to port, green to starboard. Dull lenses by day, lit with the lantern.
  const navMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const NB = makeBatch();
  NB.geo(new THREE.SphereGeometry(0.05, 6, 5), '#ff3b30', NB.at(0.62, 1.12, 1.25)); NB.geo(new THREE.SphereGeometry(0.05, 6, 5), '#30e070', NB.at(-0.62, 1.12, 1.25));
  const nav = NB.mesh(navMat); nav.castShadow = nav.receiveShadow = false; root.add(nav);

  // Her name across the transom (starboard of the ladder).
  const tex = nameTexture(SHIP_NAME, SHIP_PORT);
  if (tex) {
    const m = makeToonMaterial({ color: 0xffffff, key: 'ship-name' }); m.map = tex; m.alphaTest = 0.45; m.emissiveMap = tex; m.emissive.set('#555555');
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.22), m);
    plate.position.set(-0.16, 0.47, STERN_Z - 0.006); plate.rotation.y = Math.PI; root.add(plate);
  }

  const far = HB_.triangles + RB.triangles + BB.triangles + TB.triangles + LB.triangles + NB.triangles
    + 2 * SAIL_ROWS * SAIL_COLS * 2 + STREAM_SEG * 4 + (tex ? 2 : 0);
  const triangles = { far, near: far + DB.triangles + STREAM_SEG * 4 + 9 * 4 + 28 * 6 };   // near adds the detail mesh, burgee, telltales, sheets
  return { root, hull, detail, burgee, rig, boomPivot, main, jib, pennant, ensign, tiller, captain, lantern, lanternMat, navMat, ropes,
    tellMain, tellJibP, tellJibS, fadeMats, triangles };
}
