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
// The lines in use. LINES0 is the sloop; refitBoatModel swaps in a larger tier's lines while it builds (see makeLines).
const LINES0 = { Z: HZ, B: HB, S: HS, K: HK, stern: STERN_Z, bow: BOW_Z, bul: 0.07, map: null };
let HL = LINES0;
function fair(arr, z) {
  const HZ = HL.Z, n = HZ.length;
  let i = 0; while (i < n - 2 && z > HZ[i + 1]) i++;
  const h = HZ[i + 1] - HZ[i], u = clamp((z - HZ[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
  const m = (k) => (k <= 0 ? (arr[1] - arr[0]) / (HZ[1] - HZ[0]) : k >= n - 1 ? (arr[n - 1] - arr[n - 2]) / (HZ[n - 1] - HZ[n - 2])
    : (arr[k + 1] - arr[k - 1]) / (HZ[k + 1] - HZ[k - 1]));
  return (2 * u3 - 3 * u2 + 1) * arr[i] + (u3 - 2 * u2 + u) * h * m(i) + (-2 * u3 + 3 * u2) * arr[i + 1] + (u3 - u2) * h * m(i + 1);
}
const beamAt = (z) => Math.max(0.02, fair(HL.B, z)), sheerAt = (z) => fair(HL.S, z), keelAt = (z) => fair(HL.K, z);
// Section shape: half breadth at height y. Round bilge and gentle flare amidships, a flared V at the bow.
const sectionPow = (z0) => { const z = HL.map ? HL.map(z0) : z0; return lerp(0.36, 0.95, sstep(1.0, 3.7, z)) + 0.07 * sstep(-1.4, -3.3, z); };
function halfBreadth(z, y) {
  const k = keelAt(z), s = sheerAt(z);
  return beamAt(z) * Math.pow(clamp((y - k) / (s - k), 0, 1), sectionPow(z));
}
export const deckHeight = (z) => sheerAt(clamp(z, HL.stern, HL.bow)) - HL.bul;
const deckEdge = (z) => halfBreadth(z, sheerAt(z) - HL.bul);

// ───────────────────────────── Geometry batching ─────────────────────────────
// Everything static that shares a material goes into one mesh (position, normal, colour, and a flag for planked deck).
function makeBatch() {
  const P = [], N = [], K = [], D = [];
  const col = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), m3 = new THREE.Matrix3(), mt = new THREE.Matrix4();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const d = new THREE.Vector3(), mid = new THREE.Vector3(), g1 = new THREE.Vector3(), g2 = new THREE.Vector3();
  let xf = null; const xn = new THREE.Matrix3(), xp = new THREE.Vector3(), xv = new THREE.Vector3();
  const put = (p, nn, deck) => {
    if (xf) { p = xp.copy(p).applyMatrix4(xf); nn = xv.copy(nn).applyMatrix3(xn).normalize(); }   // a part built in another frame (a scaled mast)
    P.push(p.x, p.y, p.z); N.push(nn.x, nn.y, nn.z); K.push(col.r, col.g, col.b); D.push(deck);
  };
  const B = {
    // Everything added after xform(m) is placed through the matrix m (null = back to the boat frame).
    xform(m) { xf = m; if (m) xn.getNormalMatrix(m); return B; },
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
  { const HZ = HL.Z; for (let i = 0; i < HZ.length - 1; i++) for (let k = 0; k < 3; k++) zs.push(lerp(HZ[i], HZ[i + 1], k / 3));
    zs.push(HZ[HZ.length - 1]); }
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
    const col = (z) => { const e = deckEdge(z), m = Math.min(0.1, e * 0.5), y = sheerAt(z) - HL.bul; return [V(e, y, z), V(e - m, y, z), V(0, y, z), V(m - e, y, z), V(-e, y, z)]; };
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
  if (HL !== LINES0) return;   // the larger hulls carry a long keel of their own (buildBigHullExtras)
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
export function makeSail(color, band, LOOK, reefMarks = false, pattern = 0) {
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
  const uBand = { value: new THREE.Color(band) }, uReef = { value: reefMarks ? 1 : 0 }, uPat = { value: pattern };   // pattern: 0 two bands (the sloop's), 1 plain, 2 sunburst panels, 3 a deep coloured foot
  const mesh = new THREE.Mesh(g, makeToonMaterial({ color, side: THREE.DoubleSide, key: 'ship-sail', onShader(sh) {
    sh.uniforms.uBand = uBand; sh.uniforms.uReefMarks = uReef; sh.uniforms.uSailPat = uPat;
    sh.uniforms.uSailGlow = LOOK.sailGlow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSail;\nvarying vec2 vSail;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSail = aSail;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uBand;\nuniform float uSailGlow, uReefMarks, uSailPat;\nvarying vec2 vSail;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float twBand = max(step(0.50, vSail.x) * step(vSail.x, 0.63), step(0.70, vSail.x) * step(vSail.x, 0.745));
        if (uSailPat > 0.5) twBand = uSailPat < 1.5 ? 0.0 : uSailPat < 2.5 ? step(0.5, fract(vSail.y * 3.5)) : step(vSail.x, 0.3);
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
  if (!mesh.userData.deferNormals) sailNormals(mesh);   // ocean.js defers the main's: it is fitted round the rig first
}
// Normals of a sail grid from its neighbours (cheaper than computeVertexNormals: no index walk, no allocation).
// The head row has no width: it takes the row below's normal.
export function sailNormals(mesh) {
  const g = mesh.geometry, P = g.attributes.position.array, W = SAIL_COLS + 1;
  let na = g.attributes.normal;
  if (!na) { na = new THREE.BufferAttribute(new Float32Array(P.length), 3); g.setAttribute('normal', na); }
  const N = na.array;
  for (let i = 0; i <= SAIL_ROWS; i++) {
    const i0 = Math.max(0, i - 1) * W, i1 = Math.min(SAIL_ROWS, i + 1) * W;
    for (let j = 0; j <= SAIL_COLS; j++) {
      const o = (i * W + j) * 3, l = (i * W + Math.max(0, j - 1)) * 3, r = (i * W + Math.min(SAIL_COLS, j + 1)) * 3;
      const d = (i0 + j) * 3, u = (i1 + j) * 3;
      const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[u] - P[d], by = P[u + 1] - P[d + 1], bz = P[u + 2] - P[d + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-9) { N[o] = nx / nl; N[o + 1] = ny / nl; N[o + 2] = nz / nl; }
      else if (i > 0) { N[o] = N[o - W * 3]; N[o + 1] = N[o + 1 - W * 3]; N[o + 2] = N[o + 2 - W * 3]; }
      else { N[o] = 1; N[o + 1] = 0; N[o + 2] = 0; }
    }
  }
  na.needsUpdate = true;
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
  sailNormals(mesh);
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

// ───────────────────────────── Larger hulls, refits and upgrade parts (shipyard.js) ─────────────────────────────
// Every tier keeps the stern, the cockpit and the helm seat where the sloop has them (player.js, crew.js and the camera
// know those places) and grows forward: a longer, beamier hull with a bulwark, and more masts. A mast is always the
// sloop's mast unit (mast, spreaders, shrouds, boom, sail) scaled about its gooseneck: s fore-and-aft and athwartships,
// sy in height. ocean.js's own sail code keeps drawing masts[0] (the aftermost, model.main in model.boomPivot), and its
// rig clearance works unchanged in every unit's own frame; drawExtraRig below draws the other masts and the headsails.
//   L hull length, beamK/keelK times the sloop's beam and draught, bul bulwark height, rise extra sheer at the bow,
//   masts [{ z, y (gooseneck height), s, sy, name }] from aft, sprit bowsprit length, heads headsail names from aft,
//   houses [{ z0, z1, w (half width), h (above the deck), door, ports: [z...] , low }] deck houses and hatches from aft.
export const RIG = [
  { tier: 0, L: 7.0, beamK: 1, masts: [{ z: MAST_Z, y: BOOM_Y, s: 1, sy: 1, name: 'Mainsail' }], heads: ['Jib'], sprit: 0.5, houses: [{ z0: -0.45, z1: 1.5, w: 0.63, h: 0.57 }] },
  { tier: 1, L: 9.4, beamK: 1.25, bul: 0.14, rise: 0.2, keelK: 1.25, sprit: 1.9,
    masts: [{ z: 2.6, y: 2.15, s: 1.28, sy: 1.28, name: 'Mainsail' }], heads: ['Staysail', 'Jib'],
    houses: [{ z0: -0.45, z1: 2.15, w: 0.8, h: 0.6, door: true, ports: [0.1, 0.95, 1.7] }, { z0: 3.7, z1: 4.4, w: 0.34, h: 0.1, low: true }] },
  { tier: 2, L: 13.0, beamK: 1.5, bul: 0.28, rise: 0.38, keelK: 1.5, sprit: 2.6,
    masts: [{ z: 2.0, y: 2.4, s: 1.45, sy: 1.6, name: 'Mainsail' }, { z: 6.3, y: 2.5, s: 1.12, sy: 1.42, name: 'Foresail' }], heads: ['Staysail', 'Jib'],
    houses: [{ z0: -0.45, z1: 1.55, w: 0.95, h: 0.62, door: true, ports: [0.0, 0.75] }, { z0: 3.1, z1: 5.3, w: 0.8, h: 0.28, low: true }, { z0: 7.4, z1: 8.1, w: 0.36, h: 0.1, low: true }] },
  { tier: 3, L: 17.0, beamK: 1.85, bul: 0.38, rise: 0.55, keelK: 1.8, sprit: 3.3,
    masts: [{ z: 1.4, y: 2.6, s: 1.3, sy: 1.5, name: 'Mizzen' }, { z: 6.0, y: 2.75, s: 1.22, sy: 1.8, name: 'Mainsail' }, { z: 10.6, y: 2.85, s: 1.22, sy: 1.65, name: 'Foresail' }],
    heads: ['Staysail', 'Jib', 'Flying jib'],
    houses: [{ z0: -0.45, z1: 0.95, w: 1.1, h: 0.62, door: true, ports: [0.25] }, { z0: 2.4, z1: 4.9, w: 1.0, h: 0.95, ports: [3.0, 3.65, 4.3], roofDark: true },
      { z0: 7.0, z1: 9.4, w: 0.95, h: 0.3, low: true }, { z0: 11.6, z1: 12.3, w: 0.4, h: 0.1, low: true }] },
];
const COPPER = '#b8683a', LEAD = '#6d7780', CRANE = '#e8b23a';
export const SAIL_CLOTH = ['#fffaf0', '#fffdf8', '#f4f9fd', '#e9f0f5'];   // the mainsail's colour at each sail-cloth level
function makeLines(G) {
  const k = G.L / 7, n = HZ.length, Z = HZ.map((z) => STERN_Z + (z - STERN_Z) * k);
  const up = (i) => (G.bul - 0.07) + G.rise * Math.pow(sstep(0.2, 1, i / (n - 1)), 1.3);
  return { Z, B: HB.map((b) => b * G.beamK), S: HS.map((s, i) => s + up(i)), K: HK.map((v, i) => (v < 0 ? v * G.keelK : v + up(i))),
    stern: STERN_Z, bow: Z[n - 1], bul: G.bul, map: (z) => STERN_Z + (z - STERN_Z) / k };
}
for (const G of RIG) {
  G.lines = G.tier ? makeLines(G) : LINES0; G.bow = G.lines.bow; G.cz = G.tier ? (G.bow + STERN_Z) / 2 : 0;
  for (const m of G.masts) m.top = m.y + (MAST_TOP - BOOM_Y) * m.sy;
  // The deck for crew.js: stations, deck height, half width inside the rail; deck houses to walk round.
  HL = G.lines;
  G.deck = { Z: G.lines.Z.slice(), Y: G.lines.Z.map((z) => +deckHeight(z).toFixed(3)), W: G.lines.Z.map((z) => +deckEdge(z).toFixed(3)),
    zmin: -2.6, zmax: +(G.bow - 0.9).toFixed(2), boxes: G.houses.map((h) => ({ x: h.w + 0.1, z0: h.z0 - 0.05, z1: h.z1 + 0.25 })).concat(G.masts.slice(G.tier ? 0 : 1).map((m) => ({ x: 0.22, z0: m.z - 0.22, z1: m.z + 0.22 }))) };
  HL = LINES0;
}
const unitMatrix = (m) => new THREE.Matrix4().makeTranslation(0, m.y, m.z).multiply(new THREE.Matrix4().makeScale(m.s, m.sy, m.s)).multiply(new THREE.Matrix4().makeTranslation(0, -BOOM_Y, -MAST_Z));
const houseTop = (G, z) => { let y = deckHeight(z); for (const h of G.houses) if (z > h.z0 && z < h.z1) y = Math.max(y, deckHeight((h.z0 + h.z1) / 2) + h.h + 0.06); return y; };

// Where the headsails live: each on its own stay from the stem or the bowsprit to the foremast. Returns
// [{ name, foot: V, top: V (the stay), A tack, B head, R foot length, cy clew above the tack }] from aft.
function headPlan(G) {
  const f = G.masts[G.masts.length - 1], M = unitMatrix(f), n = G.heads.length;
  const hounds = V(0, 7.6, MAST_Z).applyMatrix4(M), top = V(0, MAST_TOP - 0.05, MAST_Z).applyMatrix4(M);
  const stem = V(0, sheerAt(G.bow - 0.12) + 0.1, G.bow - 0.12), end = V(0, stem.y + 0.3 + 0.07 * G.sprit, G.bow + G.sprit - 0.08);
  const out = [];
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : k / (n - 1), foot = stem.clone().lerp(end, u);
    const head = n === 3 ? [V(0, lerp(f.y, hounds.y, 0.82), f.z), hounds, top][k] : k === 0 ? hounds.clone() : hounds.clone().lerp(top, 0.7);
    head.z = f.z + 0.1;
    const A = foot.clone().lerp(head, 0.035), B = foot.clone().lerp(head, 0.93);
    const R = k === 0 ? A.z - f.z - 0.45 : Math.min(A.z - f.z - 0.6, (A.z - out[k - 1].A.z) + 0.6 * out[k - 1].R);
    out.push({ name: G.heads[k], foot, top: head, A, B, R, cy: 0.45 + 0.3 * k });
  }
  return out;
}

// One mast unit in the sloop's frame (use under B.xform(unitMatrix(m))): mast, masthead, gooseneck band, spreaders, shrouds.
function buildMastUnit(B, staff) {
  B.rod(V(0, 0.62, MAST_Z), V(0, MAST_TOP, MAST_Z), 0.088, 0.048, C.spar, 8, true);
  B.geo(new THREE.CylinderGeometry(0.07, 0.055, 0.1, 8), C.metal, B.at(0, MAST_TOP + 0.04, MAST_Z));
  if (staff) B.rod(V(0, MAST_TOP + 0.05, MAST_Z), V(0, MAST_TOP + 0.62, MAST_Z), 0.014, 0.01, C.metal, 4);
  B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8), C.metal, B.at(0, BOOM_Y, MAST_Z));
  const { hounds, sides } = rigPoints();
  for (const { root, tip, chain, lowerTop, chainAft } of sides) {
    B.rod(root, tip, 0.03, 0.018, C.spar, 5, true);
    B.rod(hounds, tip, 0.011, 0.011, C.wire, 4); B.rod(tip, chain, 0.011, 0.011, C.wire, 4);
    B.rod(lowerTop, chainAft, 0.01, 0.01, C.wire, 4);
  }
}

// A deck house or hatch: sides that lean in, a crowned roof with a wooden edge; portholes go to the glass list.
function buildHouse(B, h, glass) {
  const dy = deckHeight, { z0, z1, w: wb } = h, wt = h.low ? wb * 0.97 : wb * 0.89, top = dy((z0 + z1) / 2) + h.h, rake = h.low ? 0 : 0.12;
  const wall = h.low ? C.trim : C.cabin, roof = h.low ? C.cabin : h.roofDark ? C.margin : C.stripe;
  for (const sx of [1, -1]) { const n = V(sx, 0.12, 0); B.quad(V(sx * wb, dy(z0) - 0.02, z0), V(sx * wb, dy(z1) - 0.02, z1), V(sx * wt, top, z1 - rake), V(sx * wt, top, z0), wall, n, n, n, n); }
  const fN = V(0, 0.25, 1).normalize(), aN = V(0, 0, -1);
  B.quad(V(wb, dy(z1) - 0.02, z1), V(-wb, dy(z1) - 0.02, z1), V(-wt, top, z1 - rake), V(wt, top, z1 - rake), wall, fN, fN, fN, fN);
  B.quad(V(wb, dy(z0) - 0.02, z0), V(-wb, dy(z0) - 0.02, z0), V(-wt, top, z0), V(wt, top, z0), wall, aN, aN, aN, aN);
  const rz0 = z0 - 0.07, rz1 = z1 - rake + 0.08, rw = wt + 0.07, crown = h.low ? 0.03 : 0.065;
  const rx = [rw, rw * 0.45, -rw * 0.45, -rw], ry = [top + 0.02, top + 0.02 + crown, top + 0.02 + crown, top + 0.02];
  for (let k = 0; k < 3; k++) { const n = V(ry[k] - ry[k + 1], rx[k] - rx[k + 1], 0).normalize(); B.quad(V(rx[k], ry[k], rz0), V(rx[k], ry[k], rz1), V(rx[k + 1], ry[k + 1], rz1), V(rx[k + 1], ry[k + 1], rz0), roof, n, n, n, n); }
  for (const sx of [1, -1]) B.box(0.035, 0.05, rz1 - rz0, C.trim, sx * rw, top, (rz0 + rz1) / 2);
  B.box(rw * 2, 0.05, 0.035, C.trim, 0, top, rz0); B.box(rw * 2, 0.05, 0.035, C.trim, 0, top, rz1);
  if (h.door) {   // companionway: a door in the aft face, a sliding hatch on the roof
    B.box(0.5, 0.44, 0.03, C.trim, 0, top - 0.27, z0 - 0.012);
    B.box(0.2, 0.34, 0.012, C.margin, -0.12, top - 0.27, z0 - 0.032); B.box(0.2, 0.34, 0.012, C.margin, 0.12, top - 0.27, z0 - 0.032);
    B.box(0.56, 0.045, 0.62, C.trim, 0, top + 0.115, z0 + 0.3);
  }
  for (const z of h.ports || []) for (const sx of [1, -1]) {
    const x = sx * (lerp(wb, wt, 0.62) + 0.006), y = top - 0.21;
    B.geo(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 10), C.brass, B.at(x, y, z, 0, 0, Math.PI / 2 + sx * 0.12));
    glass.push([x + sx * 0.002, y, z, sx]);
  }
}

// Deck, cockpit and ground tackle of the larger hulls. The cockpit is the sloop's, in the sloop's place.
function buildBigFittings(B, G, glass) {
  const dy = deckHeight, bow = G.bow;
  for (const h of G.houses) buildHouse(B, h, glass);
  for (const sx of [1, -1]) {
    B.box(0.07, 0.2, 2.2, C.trim, sx * 0.72, 0.74, -1.6);
    B.geo(new THREE.CylinderGeometry(0.055, 0.07, 0.12, 8), C.metal, B.at(sx * 0.72, 0.9, -0.95));
    B.box(0.16, 0.035, 0.05, C.dark, sx * 0.72, 0.975, -0.95);
  }
  B.box(1.38, 0.2, 0.07, C.trim, 0, 0.74, -2.92);
  B.box(1.3, 0.12, 0.3, C.trim, 0, 0.72, -2.55);                                   // the helm seat
  // Sheet horses: a bar for each boom's sheet (on a house roof, or across the cockpit).
  for (const m of G.masts) {
    const z = m.z - 2.05 * m.s, y = Math.max(houseTop(G, z), z < -0.45 ? 0.82 : 0) + 0.1, w = z < -0.45 ? 0.72 : 0.3;
    B.box(w * 2, 0.04, 0.06, C.metal, 0, y, z);
    if (z >= -0.45 && houseTop(G, z) < dy(z) + 0.05) for (const sx of [1, -1]) B.box(0.04, 0.12, 0.05, C.metal, sx * w, y - 0.06, z);
    m.sheet = { y: y + 0.04, z };
  }
  // Mast partners: a collar where each mast comes through the deck or the house.
  for (const m of G.masts) B.geo(new THREE.CylinderGeometry(0.2 * m.s, 0.24 * m.s, 0.1, 8), C.trim, B.at(0, houseTop(G, m.z) + 0.04, m.z));
  // Foredeck: samson post, windlass barrel, bowsprit with its bobstay and whisker stays, the anchor roller.
  const pz = bow - 1.25, sy = dy(pz);
  B.box(0.12, 0.42, 0.12, C.trim, 0, sy + 0.2, pz); B.box(0.36, 0.05, 0.05, C.trim, 0, sy + 0.3, pz);
  B.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 8), C.metal, B.at(0, sy + 0.14, pz + 0.42, 0, 0, Math.PI / 2));
  const tipY = sheerAt(bow - 0.12) + 0.4 + 0.07 * G.sprit;
  B.rod(V(0, dy(pz) + 0.24, pz + 0.05), V(0, tipY, bow + G.sprit), 0.1, 0.055, C.spar, 6, true);
  B.rod(V(0, tipY - 0.03, bow + G.sprit - 0.06), V(0, 0.3, bow - 0.34), 0.016, 0.016, C.wire, 4);
  for (const sx of [1, -1]) B.rod(V(0, tipY - 0.02, bow + G.sprit - 0.1), V(sx * (beamAt(bow - 1.6) - 0.02), sheerAt(bow - 1.6) - 0.1, bow - 1.6), 0.012, 0.012, C.wire, 4);
  B.box(0.1, 0.08, 0.36, C.metal, ROLLER.x, ROLLER.y - 0.06, ROLLER.z - 0.12);
  // Cleats on the rail, and a taffrail across the stern on two posts.
  for (const z of [-2.4, bow * 0.3, bow - 2.2]) for (const sx of [1, -1]) { const x = sx * (deckEdge(z) - 0.12); B.box(0.05, 0.05, 0.05, C.dark, x, dy(z) + 0.03, z); B.box(0.04, 0.03, 0.22, C.dark, x, dy(z) + 0.065, z); }
  { const z = -3.05, y = sheerAt(z), bx = beamAt(z) * 0.985 - 0.03;
    B.rod(V(bx, y + 0.56, z), V(-bx, y + 0.56, z), 0.014, 0.014, C.metal, 4);
    for (const sx of [1, -1]) B.rod(V(sx * bx, y, z), V(sx * bx, y + 0.56, z), 0.018, 0.016, C.metal, 5, true); }
  if (G.tier === 1) {   // the cutter still has lifelines on stanchions; the schooners have their bulwarks
    const n = 8;
    for (const sx of [1, -1]) {
      let pt = null, pm = null;
      for (let i = 0; i <= n; i++) {
        const z = lerp(-3.05, bow - 0.7, i / n), x = sx * (beamAt(z) - 0.03), y = sheerAt(z);
        const topP = V(x * 0.985, y + 0.5, z), midP = V(x * 0.992, y + 0.26, z);
        if (i > 0) B.rod(V(x, y, z), topP, 0.016, 0.014, C.metal, 5, true);
        if (pt) { B.rod(pt, topP, 0.009, 0.009, C.metal, 3); B.rod(pm, midP, 0.007, 0.007, C.metal, 3); }
        pt = topP; pm = midP;
      }
      B.rod(pt, V(0, sheerAt(bow - 0.1) + 0.16, bow - 0.1), 0.009, 0.009, C.metal, 3);
    }
  }
  // Stern lantern pole (the lantern group sits at its head) and a life ring on the after house.
  B.rod(V(-0.62, 0.66, STERN_Z + 0.45), V(-0.62, 1.68, STERN_Z + 0.45), 0.035, 0.03, C.trim, 5);
  B.geo(new THREE.CylinderGeometry(0.03, 0.15, 0.1, 6), C.dark, B.at(-0.62, 2.02, STERN_Z + 0.45));
  B.geo(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 6), C.dark, B.at(-0.62, 1.65, STERN_Z + 0.45));
  for (let k = 0; k < 4; k++) B.geo(new THREE.TorusGeometry(0.17, 0.05, 6, 5, Math.PI / 2), k % 2 ? '#ffffff' : C.stripe, B.at(0.36, dy(-0.45) + 0.36, -0.51, 0, 0, k * Math.PI / 2));
  // Long keel under the larger hulls.
  const kz0 = -2.4, kz1 = bow * 0.62, kd = 0.3 * G.keelK;
  B.box(0.16, kd, kz1 - kz0, C.bottom, 0, keelAt((kz0 + kz1) / 2) - kd / 2 + 0.06, (kz0 + kz1) / 2);
}
// Small gear of the larger hulls (hidden beyond about 60 m).
function buildBigDetails(B, G) {
  const dy = deckHeight, WHITE = '#f4f1ea', BLUE = '#2f5d8a', bow = G.bow;
  for (const sx of [1, -1]) for (const z of [-1.25, bow * 0.28, bow * 0.6]) {   // fenders
    const y = sheerAt(z) - 0.5, x = sx * (halfBreadth(z, y) + 0.1);
    B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8), WHITE, B.at(x, y, z));
    B.geo(new THREE.CylinderGeometry(0.06, 0.1, 0.07, 8), BLUE, B.at(x, y + 0.245, z)); B.geo(new THREE.CylinderGeometry(0.1, 0.06, 0.07, 8), BLUE, B.at(x, y - 0.245, z));
    B.rod(V(x, y + 0.28, z), V(sx * (beamAt(z) - 0.03), sheerAt(z) + 0.02, z), 0.008, 0.008, C.rope, 3);
  }
  for (const m of G.masts) {   // halyard coils and cleats at each mast, the sheet block on its horse
    const y = houseTop(G, m.z) + 0.55;
    B.box(0.03, 0.035, 0.14, C.dark, 0.11 * m.s, y + 0.1, m.z); B.box(0.03, 0.035, 0.14, C.dark, -0.11 * m.s, y - 0.05, m.z);
    B.geo(new THREE.TorusGeometry(0.08, 0.024, 4, 8), C.rope, B.at(0.14 * m.s, y, m.z, 0, Math.PI / 2, 0));
    if (m.sheet) { B.box(0.07, 0.09, 0.06, C.dark, 0, m.sheet.y, m.sheet.z); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.075, 8), C.brass, B.at(0, m.sheet.y, m.sheet.z, 0, 0, Math.PI / 2)); }
  }
  for (const h of G.houses) if (h.low) {   // hatch battens and a ring
    const y = dy((h.z0 + h.z1) / 2) + h.h + 0.09;
    for (let k = 1; k < 4; k++) B.box(h.w * 1.9, 0.025, 0.05, C.margin, 0, y, lerp(h.z0, h.z1, k / 4));
    B.box(0.1, 0.025, 0.03, C.brass, 0, y + 0.02, h.z0 + 0.12);
  }
  const cz = bow - 2.3;   // rope coils and a bucket forward, the chain to the roller
  B.geo(new THREE.TorusGeometry(0.18, 0.04, 5, 12), C.rope, B.at(-0.5, dy(cz) + 0.04, cz, Math.PI / 2, 0, 0)); B.geo(new THREE.TorusGeometry(0.12, 0.035, 5, 10), C.rope, B.at(-0.5, dy(cz) + 0.1, cz, Math.PI / 2, 0, 0));
  B.geo(new THREE.CylinderGeometry(0.1, 0.075, 0.18, 8, 1, true), C.stripe, B.at(0.55, dy(cz) + 0.09, cz + 0.3));
  for (let k = 0; k < 8; k++) { const u = k / 7; B.box(k % 2 ? 0.024 : 0.05, k % 2 ? 0.05 : 0.024, 0.08, '#77828c', ROLLER.x, lerp(dy(bow - 0.8) + 0.2, ROLLER.y - 0.02, u), lerp(bow - 0.8, ROLLER.z - 0.1, u)); }
  B.geo(new THREE.CylinderGeometry(0.03, 0.05, 0.07, 6), C.brass, B.at(-0.33, dy(-0.45) + 0.5, -0.49));   // the bell by the door
  if (G.tier === 3) {   // deck cargo of a trading schooner: barrels and crates lashed by the main hatch
    for (const [x, z] of [[1.25, 6.9], [1.25, 7.45], [-1.3, 5.2]]) { B.geo(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 9), C.trim, B.at(x, dy(z) + 0.25, z)); B.geo(new THREE.CylinderGeometry(0.228, 0.228, 0.04, 9), C.dark, B.at(x, dy(z) + 0.38, z)); B.geo(new THREE.CylinderGeometry(0.228, 0.228, 0.04, 9), C.dark, B.at(x, dy(z) + 0.12, z)); }
    for (const [x, z, s] of [[-1.25, 7.2, 0.5], [-1.2, 7.85, 0.4], [1.3, 5.3, 0.45]]) B.box(s, s, s, C.margin, x, dy(z) + s / 2, z, 0, 0.2, 0);
  }
}

// Upgrade parts (shipyard.js UPGRADES): each is on the boat where it does its work. up: { key: level }.
// B: the hull batch (always drawn), D: the detail batch (near only), glass: [x, y, z, kind] lit with the lantern.
function buildUpgradeParts(B, D, G, up, glass) {
  const dy = deckHeight, bq = beamAt(-3.05), ry = sheerAt(-3.05) + 0.56, M0 = unitMatrix(G.masts[0]);
  if (up.keel) {   // ballast: a lead shoe under the keel
    if (G.tier === 0) { B.box(0.3, 0.2, 1.0, LEAD, 0, -1.45, 0.2); B.geo(new THREE.SphereGeometry(0.16, 8, 6), LEAD, B.at(0, -1.45, 0.72, 0, 0, 0, 1, 1, 1.6)); }
    else { const z0 = -1.2, z1 = G.bow * 0.5, kd = 0.3 * G.keelK; B.box(0.3, 0.16, z1 - z0, LEAD, 0, keelAt((z0 + z1) / 2) - kd + 0.02, (z0 + z1) / 2); }
  }
  if (up.winch) for (const sx of [1, -1]) {   // two-speed winches on the coamings
    B.geo(new THREE.CylinderGeometry(0.085, 0.1, 0.17, 10), '#e6ecef', B.at(sx * 0.72, 0.925, -0.95)); B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 10), C.brass, B.at(sx * 0.72, 1.02, -0.95));
    D.box(0.03, 0.03, 0.26, C.stripe, sx * 0.72, 1.05, -0.84); D.geo(new THREE.SphereGeometry(0.035, 6, 4), C.dark, D.at(sx * 0.72, 1.07, -0.72));
  }
  if (up.vane) {   // wind vane self-steering on the transom: the plywood vane, its tower, the servo oar in the water
    const x = -Math.min(0.5, bq - 0.25), z = STERN_Z - 0.16, y0 = sheerAt(STERN_Z) - 0.1;
    B.rod(V(x, y0 - 0.2, z), V(x, y0 + 0.75, z), 0.03, 0.025, C.metal, 5, true); B.rod(V(x, y0 + 0.1, STERN_Z), V(x, y0 + 0.1, z), 0.02, 0.02, C.metal, 4); B.rod(V(x, y0 - 0.15, STERN_Z), V(x, y0 - 0.15, z), 0.02, 0.02, C.metal, 4);
    B.box(0.02, 0.62, 0.3, '#f08a3c', x, y0 + 1.1, z - 0.05, 0.12, 0, 0); B.box(0.09, 0.07, 0.09, C.dark, x, y0 + 0.78, z);
    B.box(0.035, 1.0, 0.16, C.bottom, x, y0 - 0.75, z + 0.02);
  }
  if (up.platform) {   // dive platform across the transom on two brackets, with a ladder into the water
    const w = Math.min(bq * 1.7, 2.2), y = 0.16, z = STERN_Z - 0.34;
    B.box(w, 0.05, 0.62, C.deck, 0, y, z); B.box(w + 0.04, 0.035, 0.05, C.trim, 0, y + 0.01, z - 0.31);
    for (const sx of [1, -1]) { B.rod(V(sx * w * 0.36, y - 0.02, z - 0.2), V(sx * w * 0.36, y - 0.38, STERN_Z + 0.02), 0.022, 0.022, C.metal, 4); B.box(0.05, 0.035, 0.6, C.trim, sx * w * 0.36, y - 0.03, z); }
    for (const sx of [1, -1]) B.rod(V(-0.35 + sx * 0.17, y + 0.5, z - 0.3), V(-0.35 + sx * 0.17, -0.95, z - 0.33), 0.02, 0.02, C.metal, 5, true);
    for (let k = 0; k < 5; k++) B.box(0.34, 0.03, 0.06, C.trim, -0.35, -0.85 + k * 0.26, z - 0.32);
  }
  for (let k = 0; k < (up.rods | 0) * 2; k++) {   // rod holders with rods fanned out over the quarters
    const sx = k % 2 ? -1 : 1, i = k >> 1, x = sx * (bq - 0.12 - 0.3 * i), z = -3.02 + 0.5 * i * 0;
    B.rod(V(x, ry - 0.22, z), V(x + sx * 0.05, ry + 0.1, z - 0.07), 0.032, 0.032, C.dark, 6);
    B.rod(V(x + sx * 0.02, ry - 0.1, z - 0.02), V(x + sx * (0.9 + 0.5 * i), ry + 1.5 - 0.35 * i, z - 0.75), 0.016, 0.006, '#b98a4a', 4);
    D.geo(new THREE.CylinderGeometry(0.04, 0.04, 0.035, 8), C.brass, D.at(x + sx * 0.1, ry + 0.2, z - 0.1, 0, 0, Math.PI / 2));
  }
  { const z = -0.95, xo = beamAt(z) - 0.36;   // on the side decks abreast the cockpit: livewell to port, ice chest to starboard
    if (up.livewell) { const y = dy(z); B.box(0.44, 0.34, 0.62, '#2a7fa6', xo, y + 0.17, z - 0.75); B.box(0.47, 0.04, 0.65, '#f4f1ea', xo, y + 0.36, z - 0.75); D.box(0.2, 0.012, 0.3, '#7fd3e8', xo, y + 0.385, z - 0.75); D.rod(V(xo, y + 0.3, z - 0.42), V(xo + 0.2, y + 0.02, z - 0.3), 0.014, 0.014, C.dark, 4); }
    if (up.icebox) { const y = dy(z); B.box(0.46, 0.36, 0.72, '#f4f1ea', -xo, y + 0.18, z - 0.75); B.box(0.49, 0.06, 0.75, '#2f5d8a', -xo, y + 0.39, z - 0.75); D.box(0.2, 0.03, 0.04, C.metal, -xo, y + 0.435, z - 0.75); }
  }
  if (up.sonar) {   // a sounder on a bracket by the helm, its transducer under the counter
    B.rod(V(-0.42, 0.78, -1.72), V(-0.42, 1.12, -1.72), 0.018, 0.018, C.metal, 4); B.box(0.27, 0.19, 0.06, C.dark, -0.42, 1.2, -1.72, -0.35, 0, 0);
    glass.push([-0.42, 1.2, -1.756, 9]);
    B.geo(new THREE.CylinderGeometry(0.06, 0.04, 0.05, 8), C.dark, B.at(0.25, keelAt(-2.4) + 0.05, -2.4));
  }
  if (up.crane) {   // a davit on the starboard rail: post, jib, tackle and hook
    const z = -0.2 + (G.tier ? 0.0 : -0.1), x = -(beamAt(z) - 0.08), y = sheerAt(z);
    B.rod(V(x, y - 0.05, z), V(x, y + 1.75, z), 0.05, 0.042, CRANE, 6, true); B.rod(V(x, y + 1.7, z), V(x - 1.25, y + 2.25, z), 0.042, 0.03, CRANE, 6, true);
    B.rod(V(x, y + 0.9, z), V(x - 0.7, y + 1.98, z), 0.02, 0.02, CRANE, 4); B.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 8), C.dark, B.at(x + 0.12, y + 0.7, z, Math.PI / 2, 0, 0));
    D.rod(V(x - 1.2, y + 2.2, z), V(x - 1.2, y + 0.9, z), 0.01, 0.01, C.rope, 3); D.geo(new THREE.TorusGeometry(0.06, 0.018, 4, 8, Math.PI * 1.4), C.metal, D.at(x - 1.2, y + 0.82, z));
    B.box(0.14, 0.06, 0.14, C.dark, x, y, z);
  }
  if (up.lights) {   // deck lanterns under the spreaders and one at the bow; glass shares the stern lantern's light
    for (const sx of [1, -1]) { const p = V(sx * 0.5, 4.6, MAST_Z - 0.05).applyMatrix4(M0); B.geo(new THREE.CylinderGeometry(0.03, 0.11, 0.08, 6), C.dark, B.at(p.x, p.y + 0.16, p.z)); B.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 6), C.dark, B.at(p.x, p.y - 0.14, p.z)); glass.push([p.x, p.y, p.z, 2]); }
    const bz = G.bow - 0.5, by = sheerAt(bz) + 0.5;
    B.rod(V(0, sheerAt(bz), bz), V(0, by - 0.12, bz), 0.02, 0.02, C.metal, 4); B.geo(new THREE.CylinderGeometry(0.03, 0.1, 0.07, 6), C.dark, B.at(0, by + 0.15, bz)); glass.push([0, by, bz, 2]);
    for (const m of G.masts) glass.push([0, m.top + 0.16, m.z, 3]);   // a bright masthead light on every mast
  }
  if (up.bunk) {   // the cabin made a home: a skylight over the bunk and a stove pipe with a cowl
    const h = G.houses[0], z = lerp(h.z0, h.z1, 0.62), y = dy((h.z0 + h.z1) / 2) + h.h + 0.09;
    B.box(0.5, 0.09, 0.5, C.trim, 0.0, y + 0.02, z); glass.push([0, y + 0.07, z, 4]);
    B.geo(new THREE.CylinderGeometry(0.04, 0.04, 0.36, 6), C.dark, B.at(-h.w * 0.55, y + 0.16, h.z1 - 0.4)); B.geo(new THREE.CylinderGeometry(0.03, 0.09, 0.07, 6), C.dark, B.at(-h.w * 0.55, y + 0.37, h.z1 - 0.4));
  }
  if (up.signal) {   // a brass signal gun on a swivel on the port quarter
    const x = bq - 0.03, z = -2.75, y = sheerAt(z);
    B.rod(V(x, y, z), V(x, y + 0.5, z), 0.03, 0.025, C.metal, 5, true);
    B.rod(V(x - 0.05, y + 0.52, z + 0.2), V(x + 0.22, y + 0.7, z - 0.42), 0.06, 0.042, C.brass, 8, true); B.geo(new THREE.SphereGeometry(0.065, 7, 5), C.brass, B.at(x - 0.06, y + 0.515, z + 0.22));
    B.geo(new THREE.TorusGeometry(0.05, 0.016, 5, 8), C.brass, B.at(x + 0.215, y + 0.697, z - 0.41, 1.15, 0, 0.4));
  }
  if (up.nest) {   // a crow's nest on the tallest mast, open aft where the sail runs
    let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q;
    const y = m.top - 1.0 * m.sy, r = 0.36;
    B.geo(new THREE.CylinderGeometry(r, r * 0.8, 0.5, 10, 1, true, Math.PI * 0.25, Math.PI * 1.5), C.trim, B.at(0, y, m.z, 0, Math.PI, 0));
    B.geo(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.04, 10, 1, false, Math.PI * 0.25, Math.PI * 1.5), C.margin, B.at(0, y - 0.25, m.z, 0, Math.PI, 0));
    B.geo(new THREE.TorusGeometry(r, 0.022, 4, 10, Math.PI * 1.5), C.dark, B.at(0, y + 0.25, m.z, Math.PI / 2, 0, Math.PI * 0.25));
    for (const sx of [1, -1]) D.rod(V(sx * 0.16, houseTop(G, m.z) + 0.3, m.z + 0.1), V(sx * 0.2, y - 0.25, m.z + 0.12), 0.012, 0.012, C.rope, 3);   // the ladder's side ropes
    for (let k = 1; k < 9; k++) D.box(0.36, 0.02, 0.03, C.rope, 0, lerp(houseTop(G, m.z) + 0.3, y - 0.25, k / 9), m.z + 0.11);
  }
}
// A figurehead under the bowsprit (kind 1 dolphin, 2 mermaid, 3 sea horse): a few carved, gilded shapes.
function buildFigurehead(B, G, kind) {
  if (!kind) return;
  const z = G.bow + 0.08, y = sheerAt(G.bow - 0.1) - 0.02, k = 0.75 + 0.25 * G.beamK, gold = '#e2b84a';
  const col = [null, '#5b8fb0', '#f0c9a0', '#d98a3c'][kind] || gold;
  B.rod(V(0, y - 0.55 * k, z - 0.22 * k), V(0, y - 0.05 * k, z + 0.32 * k), 0.13 * k, 0.1 * k, col, 7, true);
  B.geo(new THREE.SphereGeometry(0.13 * k, 8, 6), col, B.at(0, y + 0.04 * k, z + 0.42 * k, -0.4, 0, 0, 1, 1, kind === 1 ? 1.5 : 1.1));
  if (kind === 1) { B.rod(V(0, y + 0.02 * k, z + 0.5 * k), V(0, y - 0.02 * k, z + 0.72 * k), 0.06 * k, 0.03 * k, col, 6, true); B.box(0.02, 0.2 * k, 0.16 * k, col, 0, y - 0.1 * k, z + 0.02 * k, -0.9, 0, 0); }
  if (kind === 2) { B.geo(new THREE.SphereGeometry(0.15 * k, 7, 5), gold, B.at(0, y + 0.07 * k, z + 0.36 * k, 0, 0, 0, 1.05, 1, 0.9)); for (const sx of [1, -1]) B.rod(V(sx * 0.1 * k, y - 0.15 * k, z + 0.18 * k), V(sx * 0.2 * k, y - 0.42 * k, z + 0.02 * k), 0.04 * k, 0.03 * k, col, 5, true); B.rod(V(0, y - 0.55 * k, z - 0.22 * k), V(0, y - 0.8 * k, z - 0.42 * k), 0.12 * k, 0.04 * k, '#3f9c8a', 6, true); }
  if (kind === 3) { B.rod(V(0, y + 0.02 * k, z + 0.46 * k), V(0, y - 0.14 * k, z + 0.66 * k), 0.07 * k, 0.045 * k, col, 6, true); for (let i = 0; i < 4; i++) B.box(0.02, 0.1 * k, 0.07 * k, gold, 0, y + (0.12 - 0.13 * i) * k, z + (0.3 - 0.12 * i) * k, -0.8, 0, 0); }
  B.geo(new THREE.TorusGeometry(0.15 * k, 0.03 * k, 5, 10), gold, B.at(0, y - 0.36 * k, z - 0.08 * k, 0.95, 0, 0));
}

const disposeTree = (o) => o.traverse((c) => { if (c.geometry) c.geometry.dispose(); });
const _proxy = { rotation: null, position: { x: 0, y: BOOM_Y, z: MAST_Z } };
/**
 * Rebuild a boat model in place as another tier, with upgrade parts and paint. model: what buildBoatModel returned (the
 * same object ocean.js holds: its fields are replaced, so the sailing code carries on with the new rig). The captain,
 * tiller and lantern groups and the lantern and side-light materials are kept: player.js, crew.js and sky.js hold them.
 * spec: { tier 0..3, up: { keel, winch, vane, platform, rods, livewell, icebox, sonar, crane, lights, bunk, signal, nest,
 *         copper, rudder, cloth }, look: { hull, stripe, bottom, sail, jib, band, pattern, figure, flag, name, port } }.
 * Returns model, with model.extra = what drawExtraRig needs and model.geom = RIG[tier].
 */
export function refitBoatModel(model, LOOK, spec = {}) {
  const tier = clamp(spec.tier | 0, 0, RIG.length - 1), G = RIG[tier], up = spec.up || {}, look = spec.look || {}, root = model.root;
  const keepC = { ...C };
  if (look.hull) C.hull = look.hull; if (look.stripe) C.stripe = look.stripe; if (look.bottom) C.bottom = look.bottom;
  if (up.copper) C.bottom = COPPER;
  const sailCol = look.sail || SAIL_CLOTH[clamp(up.cloth | 0, 0, 3)], bandCol = look.band || C.stripe, jibCol = look.jib || (look.sail ? look.sail : tier ? sailCol : C.jib);
  const pattern = look.pattern | 0;
  // What stays: materials (so nothing recompiles), the three groups other modules hold, the streamers.
  const M = model.mats || (model.mats = { hull: model.hull.material, rig: model.rig.material, tellR: model.tellMain.material, tellG: model.tellJibS.material,
    rope: model.ropes.mesh.material, tiller: model.tiller.children[0].material, plate: null });
  // Only what this file put on the boat is taken off again (crew.js hangs its seats on the same group).
  if (!model.owned) model.owned = root.children.filter((c) => c === model.hull || c === model.detail || c === model.rig || c === model.boomPivot || c === model.jib
    || c === model.tellJibP || c === model.tellJibS || c === model.ropes.mesh || (c.isMesh && (c.material === model.lanternMat || c.material === model.navMat || (c.material.map && c.geometry.type === 'PlaneGeometry'))));
  if (!model.hidden) { model.hidden = new THREE.Group(); model.hidden.visible = false; model.hidden.name = 'ship-stowed'; }
  for (const c of model.owned) { root.remove(c); disposeTree(c); if (c.material && c.material.map && c.geometry.type === 'PlaneGeometry' && c.material !== M.plate) c.material.dispose(); }
  const owned = model.owned = [], add = (o) => { root.add(o); owned.push(o); return o; };
  for (const c of [...model.hidden.children]) { model.hidden.remove(c); disposeTree(c); }
  for (const c of [...model.tiller.children]) { model.tiller.remove(c); disposeTree(c); }
  if (model.plateTex) { model.plateTex.dispose(); model.plateTex = null; }
  if (model.hidden.parent !== root) root.add(model.hidden);
  HL = G.lines;
  ROLLER.x = 0.13; ROLLER.y = tier ? sheerAt(G.bow - 0.05) + 0.02 : 0.93; ROLLER.z = tier ? G.bow + 0.2 : 3.88;
  const glass = [], X = { tier, G, booms: [], heads: [], ropes: null, units: [], flagEm: null, pennantEm: null };
  let far = 0, near = 0;
  try {
    const HB_ = makeBatch(), DB = makeBatch(), RB = makeBatch();
    buildHull(HB_);
    if (tier === 0) { buildFittings(HB_); buildDetails(DB); buildRig(RB); }
    else {
      buildBigFittings(HB_, G, glass); buildBigDetails(DB, G);
      // Standing rig: each mast unit, then the stays between them, the headstays and the backstay.
      let tallest = G.masts[0]; for (const m of G.masts) if (m.top > tallest.top) tallest = m;
      for (const m of G.masts) { const mx = unitMatrix(m); X.units.push(mx); RB.xform(mx); buildMastUnit(RB, m === tallest); RB.xform(null); }
      for (let i = 0; i + 1 < G.masts.length; i++) RB.rod(V(0, G.masts[i].top - 0.03, G.masts[i].z), V(0, G.masts[i + 1].top - 0.03, G.masts[i + 1].z), 0.012, 0.012, C.wire, 4);
      for (const h of headPlan(G)) RB.rod(h.foot, h.top, 0.013, 0.013, C.wire, 4);
      const split = V(0, 2.75, -2.62).applyMatrix4(X.units[0]), m0 = G.masts[0];
      RB.rod(V(0, m0.top - 0.02, m0.z), split, 0.014, 0.014, C.wire, 4);
      for (const sx of [1, -1]) RB.rod(split, V(sx * (beamAt(-3.2) - 0.12), sheerAt(-3.2), -3.2), 0.012, 0.012, C.wire, 4);
    }
    buildUpgradeParts(HB_, DB, G, up, glass); buildFigurehead(HB_, G, look.figure | 0);
    const hull = HB_.mesh(M.hull); hull.name = 'ship-hull'; add(hull);
    const detail = DB.mesh(M.hull); detail.name = 'ship-detail'; detail.castShadow = false; detail.visible = model.detail.visible; add(detail);
    const rig = RB.mesh(M.rig); rig.name = 'ship-rig'; add(rig);
    far += HB_.triangles + RB.triangles; near += DB.triangles;

    // Booms and boom sails. masts[0] is ocean.js's (model.boomPivot, model.main); the others are drawn by drawExtraRig.
    const fadeMats = model.fadeMats; fadeMats.length = 0; fadeMats.push(M.rig);
    const mkBoom = (m) => {
      const pivot = new THREE.Group(); pivot.position.set(0, m.y, m.z); pivot.scale.set(m.s, m.sy, m.s); add(pivot);
      const BB = makeBatch(); buildBoom(BB); const bm = BB.mesh(M.rig); bm.scale.y = m.s / m.sy; pivot.add(bm); far += BB.triangles;
      const sail = makeSail(sailCol, bandCol, LOOK, true, pattern); sail.material.transparent = true; fadeMats.push(sail.material); pivot.add(sail);
      sail.userData.deferNormals = true; far += SAIL_ROWS * SAIL_COLS * 2;
      return { pivot, sail };
    };
    const core = mkBoom(G.masts[0]);
    core.sail.userData.deferNormals = !!model.main.userData.deferNormals;
    const tellMain = makeTelltales([[4, SAIL_COLS, 0], [7, SAIL_COLS, 0], [10, SAIL_COLS, 0]], M.tellR); core.pivot.add(tellMain);
    for (let i = 1; i < G.masts.length; i++) { const b = mkBoom(G.masts[i]); X.booms.push({ ...b, m: G.masts[i], i, a: 0, luff: 0, fill: 0, reefF: 0, phase: 1.1 * i }); }
    let jib, tellJibP, tellJibS, ropes;
    if (tier === 0) {
      jib = makeSail(jibCol, look.sail ? bandCol : C.main, LOOK, false, pattern); jib.material.transparent = true; fadeMats.push(jib.material); add(jib);
      jib.userData.jibRig = { main: core.sail, boomPivot: core.pivot };
      tellJibP = makeTelltales([[3, 2, 1], [6, 2, 1], [9, 2, 1]], M.tellR); tellJibS = makeTelltales([[3, 2, -1], [6, 2, -1], [9, 2, -1]], M.tellG); add(tellJibP); add(tellJibS);
      ropes = makeRopes(28, M.rope); ropes.mesh.visible = model.ropes.mesh.visible !== false; add(ropes.mesh);
      far += SAIL_ROWS * SAIL_COLS * 2; near += 9 * 4 + 28 * 6;
    } else {
      // ocean.js still shapes "the jib" and "the sheets" every frame: give it stand-ins that are never drawn.
      jib = new THREE.Mesh(new THREE.BufferGeometry(), M.tellR); jib.userData.deferNormals = true; jib.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SAIL_ROWS + 1) * (SAIL_COLS + 1) * 3), 3));
      tellJibP = makeTelltales([], M.tellR); tellJibS = makeTelltales([], M.tellG); model.hidden.add(jib, tellJibP, tellJibS);
      const stub = new THREE.Object3D(); model.hidden.add(stub);
      ropes = { mesh: stub, begin() {}, seg() {}, sag() {}, end() {} };
      for (const h of headPlan(G)) {
        const mesh = makeSail(jibCol, bandCol, LOOK, false, pattern === 0 ? 1 : pattern); mesh.material.transparent = true; fadeMats.push(mesh.material); add(mesh);
        X.heads.push({ ...h, mesh, fill: 0, phase: 1.7 + X.heads.length }); far += SAIL_ROWS * SAIL_COLS * 2;
      }
      X.ropes = makeRopes(8 + 6 * G.masts.length + 6 * X.heads.length, M.rope); X.ropes.mesh.visible = detail.visible; add(X.ropes.mesh); near += 40 * 6;
    }
    fadeMats.push(M.tellR, M.tellG, M.rope, model.pennant.material, model.ensign.material, model.burgee.material);

    // Streamers: pennant on the tallest mast, ensign on the backstay, burgee under the starboard spreader of masts[0].
    { let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q;
      const U = unitMatrix(G.masts[0]);
      model.pennant.position.set(0, m.top + 0.3, m.z); model.ensign.position.copy(V(0, 3.25, -2.25).applyMatrix4(U)); model.burgee.position.copy(V(-0.52, 4.75, MAST_Z - 0.06).applyMatrix4(U));
      const fc = look.flag || keepC.stripe; model.ensign.material.color.set(fc); X.flagEm = new THREE.Color(fc).multiplyScalar(0.4);
      const es = tier ? 1 + 0.35 * tier : 1; model.ensign.scale.setScalar(es); model.pennant.scale.setScalar(tier ? 1 + 0.2 * tier : 1);
      far += STREAM_SEG * 4; near += STREAM_SEG * 4; }

    // Tiller and rudder: a longer blade under a deeper hull, a broader one with the rudder upgrade.
    const kk = G.keelK || 1, rw = up.rudder ? 1.45 : 1;
    model.tiller.position.set(0, 0.9, STERN_Z + 0.1);
    const TB = makeBatch();
    TB.rod(V(0, 0.02, 0.0), V(0, 0.1, 1.22), 0.04, 0.026, C.trim, 5, true);
    TB.box(0.08, 0.3, 0.1, C.trim, 0, -0.08, -0.02);
    TB.box(0.07, 0.95 * kk, 0.4 * rw * (0.7 + 0.3 * kk), C.bottom, 0, -1.205 - 0.475 * kk, 0.3 - 0.08 * (rw - 1));
    if (up.rudder) TB.box(0.09, 0.08, 0.44 * rw, C.metal, 0, -1.2 - 0.95 * kk, 0.3 - 0.03);   // an end plate on the bigger blade
    model.tiller.add(TB.mesh(M.tiller)); far += TB.triangles;

    // Lights: lantern glass, masthead lights, portholes, and the lit parts of upgrades, all on the lantern's material.
    const LB = makeBatch();
    LB.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 6), '#ffffff', LB.at(-0.62, 1.82, STERN_Z + 0.45));
    { let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q; LB.geo(new THREE.SphereGeometry(0.055, 6, 5), '#ffffff', LB.at(0, m.top + 0.13, m.z)); }
    if (tier === 0) for (const sx of [1, -1]) for (const z of [0.05, 0.9]) LB.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.036, 10), '#ffffff', LB.at(sx * (lerp(0.63, 0.56, 0.62) + 0.008), 0.99, z, 0, 0, Math.PI / 2 + sx * 0.12));
    for (const [x, y, z, kind] of glass) {
      if (kind === 1 || kind === -1) LB.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.036, 10), '#ffffff', LB.at(x, y, z, 0, 0, Math.PI / 2 + kind * 0.12));
      else if (kind === 2) LB.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 6), '#ffffff', LB.at(x, y, z));
      else if (kind === 3) LB.geo(new THREE.SphereGeometry(0.09, 7, 5), '#ffffff', LB.at(x, y, z));
      else if (kind === 4) LB.box(0.4, 0.03, 0.4, '#ffffff', x, y, z);
      else if (kind === 9) LB.box(0.22, 0.14, 0.012, '#ffffff', x, y, z, -0.35, 0, 0);
    }
    const gl = LB.mesh(model.lanternMat); gl.castShadow = gl.receiveShadow = false; gl.name = 'ship-glass'; add(gl); far += LB.triangles;
    const NB = makeBatch(), h0 = G.houses[0], ny = tier ? deckHeight((h0.z0 + h0.z1) / 2) + h0.h - 0.08 : 1.12, nz = tier ? h0.z1 - 0.25 : 1.25, nx = tier ? h0.w * 0.93 : 0.62;
    NB.geo(new THREE.SphereGeometry(0.05, 6, 5), '#ff3b30', NB.at(nx, ny, nz)); NB.geo(new THREE.SphereGeometry(0.05, 6, 5), '#30e070', NB.at(-nx, ny, nz));
    const nav = NB.mesh(model.navMat); nav.castShadow = nav.receiveShadow = false; add(nav); far += NB.triangles;

    // Her name across the transom.
    const tex = nameTexture(look.name || SHIP_NAME, look.port || SHIP_PORT);
    if (tex) {
      if (!M.plate) { M.plate = makeToonMaterial({ color: 0xffffff, key: 'ship-name' }); M.plate.alphaTest = 0.45; M.plate.emissive.set('#555555'); }
      M.plate.map = tex; M.plate.emissiveMap = tex; M.plate.needsUpdate = true; model.plateTex = tex;
      const k = tier ? 1 + 0.22 * tier : 1, plate = new THREE.Mesh(new THREE.PlaneGeometry(0.88 * k, 0.22 * k), M.plate);
      plate.position.set(tier ? 0 : -0.16, tier ? sheerAt(STERN_Z) - 0.36 - 0.05 * tier : 0.47, STERN_Z - 0.006); plate.rotation.y = Math.PI; add(plate); far += 2;
    }
    Object.assign(model, { hull, detail, rig, boomPivot: core.pivot, main: core.sail, jib, ropes, tellMain, tellJibP, tellJibS, extra: X, geom: G });
    model.triangles = { far, near: far + near };
  } finally { HL = LINES0; Object.assign(C, keepC); }
  return model;
}

/**
 * Draw the masts and headsails ocean.js does not know about (tier 1 and up), after boat.update. Mirrors ocean.js's
 * mainsail code in each mast unit's own frame, through the same shapeSail and the same rig clearance.
 * model: the refitted model; st: boat.debug.st; clear: boat.debug.mainClear (or null); sails: per boom / headsail
 * { sheet (rad), luff 0..1, reef 0..3 } from the sail plan (shipyard.js); glow: LOOK.sailGlow.value.
 */
const xA = new THREE.Vector3(), xB = new THREE.Vector3(), xC = new THREE.Vector3();
const HEAD_ROLL = [1, 1, 0.6, 0];
export function drawExtraRig(model, st, clear, plan, dt, t, glow = 0.62) {
  const X = model.extra; if (!X) return;
  if (X.flagEm) model.ensign.material.emissive.copy(X.flagEm).multiplyScalar(glow / 0.62);
  if (!X.tier) return;
  const hs = st.hoist, hoist = hs * hs * (3 - 2 * hs), awa = st.awa, aws = st.aws, A = Math.abs(awa), windward = awa >= 0 ? 1 : -1;
  const gust = clamp(aws / 7, 0.4, 1.3), kf = Math.min(1, dt * 5), wxl = -Math.sin(awa), wzl = -Math.cos(awa), far = st.far;
  const R = X.ropes; if (R.mesh.visible !== !far) R.mesh.visible = !far;
  if (!far) R.begin();
  // The sheet of masts[0], which ocean.js swings: from its boom to its horse.
  const sheetOf = (m, bang) => { if (far || !m.sheet) return; const sx = -SHEET_BOOM * m.s * Math.sin(bang), sz = m.z - SHEET_BOOM * m.s * Math.cos(bang), y = m.y - 0.13;
    R.seg(sx - 0.025, y, sz, -0.03, m.sheet.y, m.sheet.z, 0.012); R.seg(sx + 0.025, y, sz, 0.03, m.sheet.y, m.sheet.z, 0.012); };
  sheetOf(X.G.masts[0], model.boomPivot.rotation.y);
  for (let i = 0; i < X.booms.length; i++) {
    const b = X.booms[i], p = plan && plan.booms[i], sheet = p ? p.sheet : st.sheet, luffT = p ? p.luff : st.luff, reef = p ? p.reef : st.reef;
    b.luff += (luffT * hoist - b.luff) * kf;
    b.a += (windward * Math.min(sheet, A) * hoist - b.a) * kf;
    b.reefF += clamp(REEF_LUFF[reef] - b.reefF, -dt * 0.16, dt * 0.16);
    const ph = b.phase, shake = b.luff * gust * (0.2 * Math.sin(t * 6.3 + ph) + 0.1 * Math.sin(t * 10.7 + 1.0 + ph) + 0.04 * Math.sin(t * 17.9 + ph));
    b.pivot.rotation.y = clear ? clear.boom(b.a + shake) : b.a + shake;
    b.pivot.rotation.x = b.luff * gust * 0.035 * Math.sin(t * 12.7 + ph);
    const ease = Math.abs(b.a) / 1.5, camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * (1 - 0.8 * b.luff) * hoist;
    const cb = Math.cos(b.a), sb = Math.sin(b.a);
    b.fill += (clamp((wxl * cb - wzl * sb) * -6, -1, 1) - b.fill) * kf;
    const headY = lerp(0.32, MAST_TOP - BOOM_Y - 0.3, hoist);
    shapeSail(b.sail, xA.set(0, 0.12, -0.08), xB.set(0, headY, -0.05), xC.set(0, 0.1, -BOOM_LEN + 0.1),
      b.fill * camber, b.luff, t, ph, st.side * (0.07 + 0.16 * ease) * hoist, b.reefF * hoist, 0.1 * hoist);
    if (clear) { _proxy.rotation = b.pivot.rotation; clear.fit(b.sail, _proxy); } else sailNormals(b.sail);
    sheetOf(b.m, b.pivot.rotation.y);
  }
  // Headsails: each swings about its own stay to leeward, as far as its sheet lets it; reefs roll them up from forward.
  for (let k = 0; k < X.heads.length; k++) {
    const h = X.heads[k], p = plan && plan.heads[k], sheet = p ? p.sheet : st.sheet, luff = (p ? p.luff : st.luff) * hoist, reef = p ? p.reef : st.reef;
    const roll = HEAD_ROLL[Math.min(3, reef + (k > 0 ? 1 : 0))] ?? 0;   // the outer sails come in a reef earlier
    h.roll = h.roll === undefined ? roll : h.roll + clamp(roll - h.roll, -dt * 0.4, dt * 0.4);
    h.side = (h.side || 0) + (-windward - (h.side || 0)) * Math.min(1, dt * 4);
    h.mesh.visible = hoist > 0.06 && h.roll > 0.04;
    if (!h.mesh.visible) continue;
    const phi = clamp(0.1 + 0.8 * Math.min(sheet, A), 0.2, 1.2), ease = phi / 1.2;
    xA.copy(h.A); xB.copy(h.B).lerp(h.A, 1 - Math.max(hoist, 0.05));
    xC.set(h.side * h.R * Math.sin(phi) * hoist, h.A.y + h.cy - 0.3 * (1 - hoist), h.A.z - h.R * Math.cos(phi));
    if (h.roll < 1) { xC.x = xA.x + (xC.x - xA.x) * h.roll; xC.y = xA.y + (xC.y - xA.y) * (0.25 + 0.75 * h.roll); xC.z = xA.z + (xC.z - xA.z) * h.roll; }
    const jx = (xB.y - xA.y) * (xC.z - xA.z) - (xB.z - xA.z) * (xC.y - xA.y), jz = -(xB.y - xA.y) * (xC.x - xA.x);
    h.fill += (clamp((jx * wxl + jz * wzl) / (Math.hypot(jx, jz) + 1e-6) * 6, -1, 1) - h.fill) * kf;
    const camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * (1 - 0.8 * luff) * hoist;
    shapeSail(h.mesh, xA, xB, xC, h.fill * camber * 1.15, luff, t, h.phase);
    if (!far) { const s = xC.x >= 0 ? 1 : -1, zl = xC.z - 0.9, G = X.G; R.seg(xC.x, xC.y, xC.z, s * Math.max(0.5, widthAt(G, zl) - 0.2), deckAt(G, zl) + 0.12, zl, 0.011); }
  }
  if (!far) R.end();
}
function deckAt(G, z) { const d = G.deck, n = d.Z.length; if (z <= d.Z[0]) return d.Y[0]; for (let i = 1; i < n; i++) if (z <= d.Z[i]) return lerp(d.Y[i - 1], d.Y[i], (z - d.Z[i - 1]) / (d.Z[i] - d.Z[i - 1])); return d.Y[n - 1]; }
function widthAt(G, z) { const d = G.deck, n = d.Z.length; if (z <= d.Z[0]) return d.W[0]; for (let i = 1; i < n; i++) if (z <= d.Z[i]) return lerp(d.W[i - 1], d.W[i], (z - d.Z[i - 1]) / (d.Z[i] - d.Z[i - 1])); return d.W[n - 1]; }
