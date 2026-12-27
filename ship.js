// Tidewright: the ship's model and gear. ocean.js (createBoat) owns the sailing; this file builds what you see and hear:
// hull, deck, cabin, rails, rig, sails, telltales, running rigging, anchor and chain, lights, and the chain sound.
// Boat space: +z bow, +x port, y up, waterline y = 0. Nothing here changes how she sails.
import * as THREE from 'three';
import { PALETTE, makeToonMaterial, LAYER } from './shared.js';
import { HAZE } from './horizon.js';
import { buildCharacter, buildCharacterSteps, poseSeated, poseAtWheel } from './character.js';
import { audio } from './audio.js';
import { HY, hypot3In } from './hypot.js';
import * as GEAR from './boatgear.js';   // rods, outriggers, the davit, the gun, the chests
import { buildDeckFittings } from './galley.js';   // the grill and the smoker (docs/BOATS.md section 3)
import * as JUNKS from './junk.js';              // the junk-rigged trader's own builders and her battened sails (docs/BOATS.md, fleet wave 2)
import * as FLEET from './fleet.js';               // the pearl lugger's and the catamaran's own builders (docs/BOATS.md, Phase 6)
import * as YACHT from './yacht.js';               // the racing yacht's hull, keel, rudder and deck gear (fleet wave 2)
import * as SPIN from './spinnaker.js';            // her spinnaker: the cloth, the pole and the bag (the player's only)
import { buildParts2, buildParts2Steps } from './parts2.js';          // the second set of parts: fighting chair, pot hauler, storm sails, chart table, bait tank, water casks
import * as KETCH from './ketch.js';
import * as BRIGS from './brig.js';   // (and buildSquareRigs: the barque's three square masts)
import { SURF, SURF_GLSL, surfCode, surfShader, surfWarm } from './surface.js';   // what her wood, canvas and rope look like up close
import { buildKeepsakes } from './keepsakes.js';
import * as OUTRIG from './outrigger.js';   // the reef outrigger: her hull, float, booms, sprit sail and steering paddle (Phase 12 task 1.6)
import * as FJORD from './fjordboat.js';   // the fjord boat: her lapstrake hull, cuddy, square sail on a yard and side rudder (Phase 13 task 1.5)
import * as BHOUSE from './barquehouse.js';   // the barque's joinery: her houses, hatches and breaks
import * as BARQUES from './barque.js';   // the four-masted barque: her numbers and her gear (boat 14, docs/LINEUP.md section 4)   // the brigantine: her numbers, bowsprit, gear and square sails (boat 13, docs/LINEUP.md section 4)
import { buildCockpit, buildCockpitDetail, cockpitBench } from './cockpits.js';
import { buildDeckhouse, buildWindlass, buildDeckFurniture } from './deckhouse.js';   // deck houses that look built (Phase 8 boat rebuild)   // the cockpit well, seats and coamings per boat (Phase 8 boat rebuild)
import * as RIGS from './rigging.js';            // running rigging: halyards, lifts, hoops, coils, blocks, the ensign's halyard (Phase 8)
import { buildHelmSeat, buildCompass, compassCard, compassCardInto, fitHelm, buildWheel, WHEEL, wheelGrips } from './helmseats.js';   // the helmsman's seat and foot grating (Phase 8 fix)               // the expedition ketch's numbers and her own gear (Phase 6, fleet wave 2)
import { hang, stowOf, STOW } from './stow.js';   // fenders, swim ladder and boarding platform: taken in under way
import * as HULLS from './hulls.js';               // each keelboat's hull character: bow, stern, wales, keel, rudder, paint (Phase 8 boat wave)
import { PATINA_GLSL, patinaUniform, setHullAge } from './patina.js';   // wear on the hull by shader: seams, grime, weed, rust, scuffs

const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const SHIP_NAME = 'Tidewright', SHIP_PORT = 'Driftwood Key';
export const C = { hull: '#fbf3e4', stripe: '#e8553d', bottom: '#1f5568', boot: '#ffffff', deck: '#d9ad7a', margin: '#b5855a',
  trim: PALETTE.wood, cabin: '#fff9ee', jib: '#f0705a', spar: '#e9dcc4', main: '#fffaf0', pennant: '#ffd23e', metal: '#cfd6da',
  wire: '#5d5348', rope: '#f1e6c8', brass: '#d0a548', dark: '#3b3631', glassOff: '#5a4a32', glassOn: '#ffd98a' };
export const MAST_Z = 1.75, BOOM_Y = 2.0, BOOM_LEN = 3.5, MAST_TOP = 9.0, BOW_Z = 3.7, STERN_Z = -3.3;
// Where things are, for ocean.js: the bow roller the chain runs over, the mainsheet block on the cabin top.
export const ROLLER = { x: 0.13, y: 0.93, z: 3.88 }, SHEET_BLOCK = { x: 0, y: 1.475, z: -0.06 }, SHEET_BOOM = 1.75;
export const REEF_LUFF = [0, 0.16, 0.3, 0.44];   // how far up the luff each reef band sits (fraction of the luff)

// ───────────────────────────── Hull lines ─────────────────────────────
// Control stations (the Phase 1 hull, so the deck that crew.js walks on is where it always was), faired with a spline.
const HZ = [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7], HB = [0.8, 0.98, 1.14, 1.2, 1.02, 0.64, 0.3, 0.02];
const HS = [0.74, 0.71, 0.68, 0.7, 0.77, 0.87, 0.95, 1.02], HK = [-0.22, -0.4, -0.5, -0.55, -0.5, -0.36, -0.15, 0.35];
// The lines in use. LINES0 is the sloop; refitBoatModel swaps in a larger tier's lines while it builds (see makeLines).
const LINES0 = { Z: HZ, B: HB, S: HS, K: HK, stern: STERN_Z, bow: BOW_Z, bul: 0.07, map: null, k: 1, dk: 1 };
let HL = LINES0;
function fair(arr, z) {
  const HZ = HL.Z, n = HZ.length;
  let i = 0; while (i < n - 2 && z > HZ[i + 1]) i++;
  const h = HZ[i + 1] - HZ[i], u = clamp((z - HZ[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
  const m = (k) => (k <= 0 ? (arr[1] - arr[0]) / (HZ[1] - HZ[0]) : k >= n - 1 ? (arr[n - 1] - arr[n - 2]) / (HZ[n - 1] - HZ[n - 2])
    : (arr[k + 1] - arr[k - 1]) / (HZ[k + 1] - HZ[k - 1]));
  return (2 * u3 - 3 * u2 + 1) * arr[i] + (u3 - 2 * u2 + u) * h * m(i) + (-2 * u3 + 3 * u2) * arr[i + 1] + (u3 - u2) * h * m(i + 1);
}
// A hull's lines may carry a drawn shape on top of the lines the sailing reads (hulls.js SHAPES, see makeLines): HL.dS(z)
// raises the drawn sheer and HL.dD(z) the deck. The sea and the ride read the lines without them (hullMaskProfile), so the
// section below the old sheer is the same curve and the topsides are carried up past it.
// HL.ctr: a counter or lute carried aft of the transom the sailing knows (z < STERN_Z, above the water): its underside sweeps
// up from the keel line at the old transom to the knuckle under the new one, its half beam narrows by `taper`.
const ctrU = (z) => (HL.ctr && z < STERN_Z ? Math.min(1, (STERN_Z - z) / HL.ctr.len) : -1);
const keelAt = (z) => { const u = ctrU(z); if (u < 0) return fair(HL.K, z); const k0 = fair(HL.K, STERN_Z); return k0 + (HL.ctr.knuckle - k0) * (1 - Math.pow(1 - u, HL.ctr.sweep)); };
const beam0 = (z) => { const u = ctrU(z); return u < 0 ? Math.max(0.02, fair(HL.B, z)) : Math.max(0.02, fair(HL.B, STERN_Z)) * (1 - HL.ctr.taper * Math.pow(u, 1.5)); };
const sheer0 = (z) => fair(HL.S, z);
const sheerAt = (z) => (HL.dS ? fair(HL.S, z) + HL.dS(z) : fair(HL.S, z));
// Section shape: half breadth at height y. Round bilge and gentle flare amidships, a flared V at the bow.
const sectionPow = (z0) => { if (HL.P) return fair(HL.P, z0); const z = HL.map ? HL.map(z0) : z0; return lerp(0.36, 0.95, sstep(1.0, 3.7, z)) + 0.07 * sstep(-1.4, -3.3, z); };
const TOPS = 0.1;
// The cutter's top lifeline: 0.5 m over her sheer, but raised at most 12 cm over where it was (her staysail's foot sweeps over it).
const wireTop = (z) => Math.min(sheerAt(z) + 0.5, sheer0(z) + 0.62);   // m: above the old sheer the flare fades over about this height into upright topsides
function halfBreadth(z, y) {
  const k = keelAt(z), s = sheer0(z), b = beam0(z), p = sectionPow(z);
  if (!HL.dS || y <= s) return b * Math.pow(clamp((y - k) / (s - k), 0, 1), p);
  const m = b * p / Math.max(s - k, 1e-3);   // the slope of the side where the old lines stopped: carried on, easing to upright
  return b + m * TOPS * (1 - Math.exp(-(y - s) / TOPS));
}
const beamAt = (z) => (HL.dS ? halfBreadth(z, sheerAt(z)) : beam0(z));
export const deckHeight = (z) => { const c = clamp(z, HL.stern, HL.bow); return HL.dD ? sheer0(c) - HL.bul + HL.dD(c) : sheerAt(c) - HL.bul; };
const deckEdge = (z) => halfBreadth(z, deckHeight(z));
// The transom of the lines in use: how far aft of STERN_Z it stands at the sheer (0 without a counter), its face's z at
// height y (a counter's transom is raked: its foot lies forward of its head), and the matching rake for the hull's points.
const sternD = () => HL.stern - STERN_Z;
const transomZ = (y) => (HL.ctr ? HL.stern + HL.ctr.rake * Math.max(0, sheerAt(HL.stern) - y) : HL.stern);
function rakePoint(p) {   // (makeBatch warp: the counter's stations lean forward below the sheer, the more the further aft)
  const u = ctrU(p.z); if (u > 0) p.z += HL.ctr.rake * u * (sheerAt(p.z) - p.y);
  return p;
}

// Hull mask (ocean.js): the hull's shape at HULL_MASK_N even stations from the transom to the stem, so the sea, foam and
// glow are never drawn inside her and the waterline foam knows where the hull is. out: Float32Array(HULL_MASK_N * 4) of
// (half beam, sheer, keel, section power) per station; returns { z0, z1 } (stern and bow, boat frame).
// The half breadth at height y is beam * clamp((y - keel) / (sheer - keel), 0, 1) ^ power, as halfBreadth above.
export const HULL_MASK_N = 24;
// The wet line (ocean.js fills it every frame): where the water stands on her sides at HULL_WET_N even stations, boat
// frame. uWet[i] = (port now, starboard now, port high mark, starboard high mark); the high marks fall back slowly, so
// the band a wave has just wetted stays dark and dries from the top down. uWetZ = (stern z, bow z, on 0 / 1, band height).
export const HULL_WET_N = 8;
export const HULL_WET = {
  uWet: { value: Array.from({ length: HULL_WET_N }, () => new THREE.Vector4(-9, -9, -9, -9)) },
  uWetZ: { value: new THREE.Vector4(0, 1, 0, 0.25) },
};
export function hullMaskProfile(tier, out) {
  const G = RIG[clamp(tier | 0, 0, RIG.length - 1)], save = HL;
  HL = G.lines0 || G.lines;   // (the lines the sailing was tuned on, without the drawn shape)
  try {
    const z0 = HL.stern, z1 = HL.bow;
    for (let i = 0; i < HULL_MASK_N; i++) {
      const z = z0 + (z1 - z0) * i / (HULL_MASK_N - 1);
      out[i * 4] = beamAt(z); out[i * 4 + 1] = sheerAt(z); out[i * 4 + 2] = keelAt(z); out[i * 4 + 3] = sectionPow(z);
    }
    return { z0, z1, moor: G.cat ? FLEET.FLEET.cat.moor : null };
  } finally { HL = save; }
}

// ───────────────────────────── Hull finishes (first customising, docs/BOATS.md 1b) ─────────────────────────────
// Besides paint, the topsides can be varnished wood and the bottom can be sheathed in metal. Both are drawn by the hull
// material from a code in the aDeck flag of the hull's own quads, so a finish works on any hull whose builder passes its
// quads through hullFlag: band 'top' for the topsides between the boot top and the sheer stripe, 'bottom' below the boot top.
//   aDeck  > 0.5        deck planks (the plank scale)
//          0            plain paint                      -1 .. -30   painted topsides of a larger hull: -(1 + strake)
//          -101 .. -130 varnished topsides: -(100 + 1 + strake)          -201 .. -203   metal sheathing, level 1 to 3
// refitBoatModel sets FIN for the boat it builds and clears it again; with both at 0 every flag is what it always was.
const FIN = { wood: 0, metal: 0 };
export const WOODS = [null, '#8f4a2b', '#b8804a', '#d6ad74'];          // look.finish: 1 varnished mahogany, 2 teak, 3 pine
export const SHEATHING = [null, '#b8683a', '#cdb060', '#a8763a'];      // up.copper: 1 copper, 2 yellow metal, 3 bronze
/** The aDeck flag of a hull quad. q: the flag it has when painted (0, or its four strake numbers); strakes: () => the four
 *  strake numbers, for a hull that does not carry them when painted (the sloop). */
export function hullFlag(band, q = 0, strakes = null) {
  if (band === 'bottom') return FIN.metal ? -(200 + FIN.metal) : q;
  if (band === 'top' && FIN.wood) { const a = Array.isArray(q) ? q : strakes ? strakes() : null; return a ? a.map((v) => v - 100) : q; }
  return q;
}
// The hull material's part for these two finishes (hullMaterial splices them in). Varnish: each plank has its own tone,
// butts are staggered along the strakes, the grain runs fore and aft, the seams are dark, and the coat shines a little.
// Sheathing: rows of metal plates with staggered seams; copper weathers green at the waterline, the better metals stay clean.
const FINISH_GLSL = {
  wood: `{
          float tpid = floor(sy - 0.5 + 0.001), tbz = vDeck.z / 2.3 + shipHash(vec2(tpid, 5.0)) * 7.0, tab = fwidth(tbz);
          float ttone = 0.86 + 0.26 * shipHash(vec2(tpid, floor(tbz)));
          float tbutt = 1.0 - smoothstep(0.003, 0.003 + tab, abs(fract(tbz) - 0.5));
          vec2 tgp = vec2(vDeck.z * 1.7 + tpid * 3.1, sy * 7.0), tgi = floor(tgp), tgf = fract(tgp); tgf = tgf * tgf * (3.0 - 2.0 * tgf);
          float tgrain = mix(mix(shipHash(tgi), shipHash(tgi + vec2(1.0, 0.0)), tgf.x), mix(shipHash(tgi + vec2(0.0, 1.0)), shipHash(tgi + vec2(1.0, 1.0)), tgf.x), tgf.y);
          float tnear = clamp(1.0 - ay * 2.5, 0.0, 1.0);
          diffuseColor.rgb *= mix(1.0, ttone * (0.95 + 0.1 * tgrain), tnear) * (1.0 - tnear * max(strake * 0.34, tbutt * 0.26));
          diffuseColor.rgb += vec3(0.16, 0.13, 0.09) * pow(max(dot(normalize(vNormal), normalize(vec3(0.0, 0.8, 0.6))), 0.0), 9.0);
        }`,
  metal: `{
          float mlv = -vDeck.w - 200.0;                        // 1 copper, 2 yellow metal, 3 bronze
          float mgy = vDeck.y / 0.27, mrow = floor(mgy), mgz = vDeck.z / 0.85 + 0.5 * mod(mrow, 2.0);
          float may = fwidth(mgy), maz = fwidth(mgz), mnear = clamp(1.0 - max(may, maz) * 2.5, 0.0, 1.0);
          float mseam = max(1.0 - smoothstep(0.03, 0.03 + may, min(fract(mgy), 1.0 - fract(mgy))), 1.0 - smoothstep(0.01, 0.01 + maz, min(fract(mgz), 1.0 - fract(mgz))));
          float mtone = 1.0 + (mlv > 2.5 ? 0.06 : 0.14) * (shipHash(vec2(mrow, floor(mgz))) - 0.5);
          diffuseColor.rgb *= mix(1.0, mtone * (1.0 - 0.3 * mseam), mnear);
          if (mlv < 1.5) {                                      // verdigris where copper meets the air
            vec2 mp = vec2(vDeck.z * 1.9, vDeck.y * 5.0), mi = floor(mp), mf = fract(mp); mf = mf * mf * (3.0 - 2.0 * mf);
            float mn = mix(mix(shipHash(mi), shipHash(mi + vec2(1.0, 0.0)), mf.x), mix(shipHash(mi + vec2(0.0, 1.0)), shipHash(mi + vec2(1.0, 1.0)), mf.x), mf.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.37, 0.66, 0.56), 0.5 * smoothstep(-0.32, 0.04, vDeck.y) * smoothstep(0.35, 0.75, mn));
          } else diffuseColor.rgb += vec3(0.14, 0.12, 0.07) * (mlv - 1.0) * pow(max(dot(normalize(vNormal), normalize(vec3(0.0, 0.5, 0.85))), 0.0), 7.0);
        }`,
};

// ───────────────────────────── Geometry batching ─────────────────────────────
// Everything static that shares a material goes into one mesh (position, normal, colour, and a flag for planked deck).
// The vertices go straight into typed arrays that grow by half (they were four plain lists, copied at the end: a third of a ship's
// build and most of its garbage); mesh() copies out what is filled. A box is one unit box scaled: the same corners, in the same order.
let _box = null;
function boxTemplate() {
  const g = new THREE.BoxGeometry(2, 2, 2).toNonIndexed(), t = { p: g.attributes.position.array, n: g.attributes.normal.array, c: g.attributes.position.count };
  return (_box = t);
}
export function makeBatch() {
  let cap = 1536, len = 0, P = new Float32Array(cap * 3), N = new Float32Array(cap * 3), K = new Float32Array(cap * 3), D = new Float32Array(cap);
  const parts = [];   // parts: [name, first vertex] (tests/ship/clip.mjs reads them)
  const col = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), m3 = new THREE.Matrix3(), mt = new THREE.Matrix4();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const d = new THREE.Vector3(), mid = new THREE.Vector3(), g1 = new THREE.Vector3(), g2 = new THREE.Vector3();
  let xf = null, wf = null; const xn = new THREE.Matrix3(), xp = new THREE.Vector3(), xv = new THREE.Vector3(), xw = new THREE.Vector3();
  const grow = () => {
    cap = Math.ceil(cap * 1.5); const w = (a, k) => { const b = new Float32Array(cap * k); b.set(a); return b; };
    P = w(P, 3); N = w(N, 3); K = w(K, 3); D = w(D, 1);
  };
  const put = (p, nn, deck) => {
    if (xf) { p = xp.copy(p).applyMatrix4(xf); nn = xv.copy(nn).applyMatrix3(xn).normalize(); }   // a part built in another frame (a scaled mast)
    if (wf) p = wf(xw.copy(p));   // a warp of the boat frame (the raked counter: ship.js rakePoint)
    if (len === cap) grow();
    const i = len * 3; D[len++] = deck;
    P[i] = p.x; P[i + 1] = p.y; P[i + 2] = p.z; N[i] = nn.x; N[i + 1] = nn.y; N[i + 2] = nn.z; K[i] = col.r; K[i + 1] = col.g; K[i + 2] = col.b;
  };
  // The surface code (surface.js) of a piece of wood, canvas or rope that has no flag of its own: its colour, and the way it runs (before xform).
  const surf = (deck, x, y, z) => { if (deck !== 0 && deck !== 0.3) return deck; if (xf) { const E = xf.elements; const a = E[0] * x + E[4] * y + E[8] * z, b = E[1] * x + E[5] * y + E[9] * z; z = E[2] * x + E[6] * y + E[10] * z; x = a; y = b; } const c = surfCode(col.getHex(), x, y, z); return deck && c > SURF.grainZ ? deck : deck + c; };
  const B = {
    // Everything added after xform(m) is placed through the matrix m (null = back to the boat frame).
    xform(m) { xf = m; if (m) xn.getNormalMatrix(m); return B; },
    // Everything added after warp(f) has its position passed through f(p) -> p (null: none). Normals are kept.
    warp(f) { wf = f; return B; },
    geo(g, color, matrix, deck = 0) {
      const p = g.attributes.position, nn = g.attributes.normal, ix = g.index, c = ix ? ix.count : p.count;
      col.set(color); m3.getNormalMatrix(matrix); { const k = g.type === 'CylinderGeometry' ? 4 : 8, M = matrix.elements; deck = surf(deck, M[k], M[k + 1], M[k + 2]); }   // (a cylinder's grain runs along it)
      for (let k = 0; k < c; k++) { const i = ix ? ix.getX(k) : k; put(v.fromBufferAttribute(p, i).applyMatrix4(matrix), n.fromBufferAttribute(nn, i).applyMatrix3(m3).normalize(), deck); }
      g.dispose();
      return B;
    },
    at(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { return mt.compose(mid.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), d.set(sx, sy, sz)).clone(); },
    box(w, h, dp, color, x, y, z, rx = 0, ry = 0, rz = 0) {
      if (!(w > 0 && h > 0 && dp > 0)) return B.geo(new THREE.BoxGeometry(w, h, dp), color, B.at(x, y, z, rx, ry, rz));   // (a box turned inside out: three's own normals)
      const T = _box || boxTemplate(), hx = Math.fround(w / 2), hy = Math.fround(h / 2), hz = Math.fround(dp / 2);
      mt.compose(mid.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one); col.set(color); m3.getNormalMatrix(mt);
      const M = mt.elements, k = w > h && w > dp ? 0 : h > dp ? 4 : 8, dk = surf(0, M[k], M[k + 1], M[k + 2]);   // the grain runs along its longest side
      for (let i = 0; i < T.c * 3; i += 3) put(v.set(T.p[i] * hx, T.p[i + 1] * hy, T.p[i + 2] * hz).applyMatrix4(mt), n.set(T.n[i], T.n[i + 1], T.n[i + 2]).applyMatrix3(m3).normalize(), dk);
      return B;
    },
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
      if (!Array.isArray(deck)) { g2.subVectors(c, b); const g = g1.subVectors(b, a).lengthSq() > g2.lengthSq() ? g1 : g2; deck = surf(deck, g.x, g.y, g.z); }
      let sw = false;
      if (na && n.dot(na) < 0) { const t = b; b = dd; dd = t; const tn = nb; nb = nd; nd = tn; sw = true; }   // keep the winding and the normals agreeing
      const fa = na || n, fb = nb || n, fc = nc || n, fd = nd || n;
      if (Array.isArray(deck)) {   // a flag per corner (the strake coordinate of the larger hulls), in a, b, c, dd order
        let [qa, qb, qc, qd] = deck; if (sw) { const t = qb; qb = qd; qd = t; }
        put(a, fa, qa); put(b, fb, qb); put(c, fc, qc); put(a, fa, qa); put(c, fc, qc); put(dd, fd, qd);
        return B;
      }
      put(a, fa, deck); put(b, fb, deck); put(c, fc, deck); put(a, fa, deck); put(c, fc, deck); put(dd, fd, deck);
      return B;
    },
    // A triangle; with normals given, the winding is made to agree with them.
    tri(a, b, c, color, na = null, nb = null, nc = null, deck = 0) {
      g1.subVectors(b, a); g2.subVectors(c, a); n.crossVectors(g1, g2).normalize(); col.set(color);
      if (na && n.dot(na) < 0) { const t = b; b = c; c = t; const tn = nb; nb = nc; nc = tn; }
      put(a, na || n, deck); put(b, nb || n, deck); put(c, nc || n, deck);
      return B;
    },
    // A convex polygon of [{ p, n }] as a fan.
    poly(pts, color, deck = 0) {
      for (let i = 1; i < pts.length - 1; i++) B.tri(pts[0].p, pts[i].p, pts[i + 1].p, color, pts[0].n, pts[i].n, pts[i + 1].n, deck);
      return B;
    },
    // Names what is added from here on (no effect on the geometry): tests/ship/clip.mjs checks named parts against each other.
    tag(name) { if (parts.length && parts[parts.length - 1][1] === len) parts.pop(); parts.push([name, len]); return B; },
    get triangles() { return len / 3; },
    mesh(material) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P.subarray(0, len * 3), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N.subarray(0, len * 3), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(K.subarray(0, len * 3), 3));
      g.setAttribute('aDeck', new THREE.Float32BufferAttribute(D.subarray(0, len), 1));
      const m = new THREE.Mesh(g, material); m.castShadow = m.receiveShadow = true;
      m.userData.parts = parts.slice();
      return m;
    },
  };
  return B;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ───────────────────────────── Hull, deck, cabin, fittings ─────────────────────────────
function buildHull(B) { return drain(buildHullSteps(B)); }
function* buildHullSteps(B) {
  if (HL !== LINES0) return yield* buildBigHullSteps(B);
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
  // The strake a point of the topsides lies on, for a finish that shows the planks (hullFlag): 0 at the boot top, 6 at the sheer.
  const sk = (i, r) => { const boot = rowY(zs[i], 4), s = rowY(zs[i], NR - 1); return -(1 + 6 * clamp((pt[i][r].y - boot) / (s - boot), 0, 1)); };
  if (DUE()) yield;
  B.tag('hull');
  if (DUE()) yield;
  for (let i = 0; i < zs.length - 1; i++) for (let r = 0; r < NR - 1; r++) {
    if (DUE()) yield;
    const a = pt[i][r], b = pt[i][r + 1], c = pt[i + 1][r + 1], d = pt[i + 1][r];
    const na = nor[i][r], nb = nor[i][r + 1], nc = nor[i + 1][r + 1], nd = nor[i + 1][r];
    const q = hullFlag(r < 3 ? 'bottom' : r === 4 || r === 5 || r === 7 ? 'top' : '', 0, () => [sk(i, r), sk(i, r + 1), sk(i + 1, r + 1), sk(i + 1, r)]);
    B.quad(a, b, c, d, band[r], na, nb, nc, nd, q);
    B.quad(mir(a), mir(b), mir(c), mir(d), band[r], mir(na), mir(nb), mir(nc), mir(nd), q);
  }
  // Transom, with the same bands.
  const back = V(0, 0, -1);
  if (DUE()) yield;
  for (let r = 0; r < NR - 1; r++) B.quad(pt[0][r], pt[0][r + 1], mir(pt[0][r + 1]), mir(pt[0][r]), r < 4 ? band[r] : r === NR - 2 ? C.margin : C.trim, back, back, back, back);   // varnished above the waterline
  // Deck (planked), with a darker covering board along the side, and the cap rail on top of the bulwark.
  const upN = V(0, 1, 0);
  if (DUE()) yield;
  for (let i = 0; i < zs.length - 1; i++) {
    if (DUE()) yield;
    const col = (z) => { const e = deckEdge(z), m = Math.min(0.1, e * 0.5), y = deckHeight(z); return [V(e, y, z), V(e - m, y, z), V(0, y, z), V(m - e, y, z), V(-e, y, z)]; };
    const a = col(zs[i]), b = col(zs[i + 1]);
    B.tag('deck');
    for (let k = 0; k < 4; k++) B.quad(a[k], b[k], b[k + 1], a[k + 1], k === 0 || k === 3 ? C.margin : C.deck, upN, upN, upN, upN, 1);
    B.tag('cap');
    for (const sx of [1, -1]) {
      const cap = (z) => { const bm = beamAt(z), s = sheerAt(z) + 0.012; return [V(sx * (bm + 0.022), s - 0.035, z), V(sx * (bm + 0.022), s, z), V(sx * Math.max(0, bm - 0.055), s, z), V(sx * Math.max(0, bm - 0.055), s - 0.03, z)]; };
      const p = cap(zs[i]), n = cap(zs[i + 1]), outN = V(sx, 0, 0), inN = V(-sx, 0, 0);
      B.quad(p[0], n[0], n[1], p[1], C.trim, outN, outN, outN, outN);
      B.quad(p[1], n[1], n[2], p[2], C.trim, upN, upN, upN, upN);
      B.quad(p[2], n[2], n[3], p[3], C.trim, inN, inN, inN, inN);
    }
  }
  // Keel fin (tapered) and a stem band of wood at the bow.
  if (DUE()) yield;
  B.tag('keel');
  HULLS.buildSloopFin(B, C.bottom, C.bottom, hullFlag('bottom'));   // a foil fin with a faired bulb (hulls.js)
}

// The hull of the larger tiers: the sloop's lines stretched (makeLines), drawn as finely as the sloop's (the same station
// spacing, more rows round the bilge), with the paint bands, the cap rail and the deck planks in proportion to her size
// (HL.dk), the sheer stripe as a raised wale, planked topsides that follow the sheer, and the inside of the bulwark.
// A hull quad painted in bands by a level at each corner (its height over a paint line): the pieces between the cuts (levels in
// cuts, rising) get paints[k] ([colour, flag]); each piece goes in as triangles with the normals blended along the cut edges, on both
// sides (mir: the mirror of a point or a normal).
function paintBands(B, P, Nm, lv, cuts, paints, mir) {
  let poly = P.map((p, k) => ({ p, n: Nm[k], l: lv[k] }));
  const cut = (pts, t, keepBelow) => {   // the part of a polygon below (or above) level t
    const out = [];
    for (let k = 0; k < pts.length; k++) {
      const A = pts[k], Bq = pts[(k + 1) % pts.length], ina = keepBelow ? A.l <= t : A.l >= t, inb = keepBelow ? Bq.l <= t : Bq.l >= t;
      if (ina) out.push(A);
      if (ina !== inb) { const f = (t - A.l) / (Bq.l - A.l); out.push({ p: A.p.clone().lerp(Bq.p, f), n: A.n.clone().lerp(Bq.n, f).normalize(), l: t }); }
    }
    return out;
  };
  for (let k = 0; k <= cuts.length; k++) {
    let piece = poly;
    if (k < cuts.length) piece = cut(piece, cuts[k], true);
    if (k > 0) piece = cut(piece, cuts[k - 1], false);
    if (piece.length < 3) continue;
    const [col, q] = paints[k];
    for (let j = 1; j < piece.length - 1; j++) {
      const A = piece[0], Bq = piece[j], Cq = piece[j + 1];
      if (Bq.p.distanceToSquared(A.p) < 1e-12 || Cq.p.distanceToSquared(A.p) < 1e-12 || Cq.p.distanceToSquared(Bq.p) < 1e-12) continue;
      B.tri(A.p, Bq.p, Cq.p, col, A.n, Bq.n, Cq.n, q);
      B.tri(mir(A.p), mir(Bq.p), mir(Cq.p), col, mir(A.n), mir(Bq.n), mir(Cq.n), q);
    }
  }
}
function buildBigHull(B) { return drain(buildBigHullSteps(B)); }
function* buildBigHullSteps(B) {
  const dk = HL.dk, sub = HL.sub || Math.max(3, Math.round(3 * HL.k)), zs = [];   // (HL.sub: a ship's own count between stations, G.hullSub: the barque's 55 m would otherwise have one every 0.3 m)
  if (DUE()) yield;
  if (HL.stern < HL.Z[0]) { const n = Math.max(3, Math.round((HL.Z[0] - HL.stern) / 0.2)); for (let k = 0; k < n; k++) zs.push(lerp(HL.stern, HL.Z[0], k / n)); }   // the counter
  { const HZ = HL.Z; for (let i = 0; i < HZ.length - 1; i++) for (let k = 0, m = HL.subs ? HL.subs[i] : sub; k < m; k++) zs.push(lerp(HZ[i], HZ[i + 1], k / m));   // (HL.subs: a hull's own count for each run between stations, more where she bends)
    zs.push(HZ[HZ.length - 1]); }
  if (DUE()) yield;
  if (HL.raised) { for (const z of raisedBreaks(HL.raised)) if (!zs.some((q) => Math.abs(q - z) < 0.02)) zs.push(z); zs.sort((a, b) => a - b); }   // (a raised deck's breaks: a station at each end of the ramp, so the step is square)
  if (DUE()) yield;
  if (HL.ctr) B.warp(HL.stem ? (p) => HL.stem(rakePoint(p)) : rakePoint); else if (HL.stem) B.warp(HL.stem);   // (HL.stem: a drawn curve for the stem, p -> p in the hull's own frame)
  // Rows from the keel up: the bottom (5), the waterline, the boot top, the topsides (3), the sheer stripe, a white band, the
  // varnished top strake up to the sheer.
  const HG = RIG.find((g) => g.lines === HL), sBand = HG && HULLS.hullOf(HG.tier)?.band;   // (band: a hull's own sheer stripe, m below the sheer [top, bottom]: the barque's white band)
  const rowY = (z) => {
    const k = keelAt(z), s = sheerAt(z), fine = HL.stem && (!HL.ctr || z > 0), wl = fine ? Math.max(0.06, k + 0.006) : Math.max(0.06, k + 0.1), boot = fine ? Math.max(0.13, k + 0.012) : wl + 0.07 * dk, st0 = s - (sBand ? sBand[1] : 0.36 * dk), st1 = s - (sBand ? sBand[0] : 0.22 * dk);
    return [k, lerp(k, wl, 0.22), lerp(k, wl, 0.45), lerp(k, wl, 0.66), lerp(k, wl, 0.85), wl, boot, lerp(boot, st0, 0.34), lerp(boot, st0, 0.68), st0, st1, s - 0.1 * dk, s];
  };
  const NR = 13, STRIPE = 9;
  const band = [C.bottom, C.bottom, C.bottom, C.bottom, C.bottom, C.boot, C.hull, C.hull, C.hull, C.wale || C.stripe, C.hull, C.trim];   // (C.wale: her own sheer stripe, hulls.js)
  const pt = zs.map((z) => rowY(z).map((y) => V(halfBreadth(z, y), y, z)));
  const wp = HL.stem ? pt.map((row) => row.map((p) => HL.stem(p.clone()))) : pt;   // (the normals are the drawn shape's)
  const nor = wp.map((row, i) => row.map((p, r) => {
    const a = wp[Math.max(0, i - 1)][r], b = wp[Math.min(zs.length - 1, i + 1)][r];
    const c = row[Math.max(0, r - 1)], dd = row[Math.min(NR - 1, r + 1)];
    const n = new THREE.Vector3().subVectors(dd, c).cross(new THREE.Vector3().subVectors(b, a));
    if (n.lengthSq() < 1e-10) n.set(1, -0.3, 0.2);
    return n.normalize();
  }));
  if (DUE()) yield;
  if (HL.stem) for (let r = 1, e = nor.length - 1; r < NR; r++) for (let i = e; i >= e - 2; i--) if (nor[i][r].x < nor[i - 1][r].x * 0.8) nor[i][r].copy(nor[i - 1][r]);   // (at the stem's own edge the side's normal carries on: no dark crease)
  // Strake coordinate for the plank lines (hull material): -(1 + planks above the boot top), the same count at every station.
  const midS = sheerAt(0.5 * (HL.stern + HL.bow)), nPl = Math.max(4, Math.round((midS - 0.2) / (0.15 * dk)));
  const strake = (i, r) => { const ys = rowY(zs[i]), boot = ys[6], s = ys[NR - 1]; return r < 6 ? 0 : -(1 + nPl * clamp((pt[i][r].y - boot) / (s - boot), 0, 1)); };
  const mir = (p) => V(-p.x, p.y, p.z);
  if (DUE()) yield;
  B.tag('hull');
  if (DUE()) yield;
  for (let i = 0; i < zs.length - 1; i++) for (let r = 0; r < NR - 1; r++) {
    if (DUE()) yield;
    const a = pt[i][r], b = pt[i][r + 1], c = pt[i + 1][r + 1], d = pt[i + 1][r];
    const na = nor[i][r], nb = nor[i][r + 1], nc = nor[i + 1][r + 1], nd = nor[i + 1][r];
    const q = hullFlag(r < 5 ? 'bottom' : r > 5 && r !== STRIPE && r < NR - 2 ? 'top' : '', r < 6 ? 0 : [strake(i, r), strake(i, r + 1), strake(i + 1, r + 1), strake(i + 1, r)]), col = band[r];
    if (r < 6 && zs[i] < STERN_Z) {   // under a counter the bottom paint and the boot top keep to the water's edge: above it, her topsides' colour
      // The quad is cut along those two lines (by the height of each corner over the water's edge at its station), so the line runs
      // straight along the counter instead of stepping from quad to quad.
      const wc = (j) => 0.06 + 0.1 * Math.max(0, ctrU(zs[j])), lv = [a.y - wc(i), b.y - wc(i), c.y - wc(i + 1), d.y - wc(i + 1)];
      paintBands(B, [a, b, c, d], [na, nb, nc, nd], lv, [0, 0.07 * dk], [[col, q], [C.boot, hullFlag('')], [C.hull, hullFlag('')]], mir);
      continue;
    }
    B.quad(a, b, c, d, col, na, nb, nc, nd, q);
    B.quad(mir(a), mir(b), mir(c), mir(d), col, mir(na), mir(nb), mir(nc), mir(nd), q);
  }
  // The sheer stripe stands proud as a wale: an outer face 3 cm out, with its top and bottom edges.
  if (DUE()) yield;
  B.tag('hull');
  const wo = 0.028 * dk;
  if (DUE()) yield;
  for (let i = 0; i < zs.length - 1; i++) for (const sx of [1, -1]) {
    if (DUE()) yield;
    const o = (j, r) => { const p = pt[j][r], n = nor[j][r], w = HL.stem ? wo * (1 - 0.8 * sstep(HL.bow - 0.7 * dk, HL.bow, zs[j])) : wo; return V(sx * (p.x + n.x * w), p.y + n.y * w, p.z + n.z * w); }, f = (j, r) => V(sx * pt[j][r].x, pt[j][r].y, pt[j][r].z);
    const nA = V(sx * nor[i][STRIPE].x, nor[i][STRIPE].y, nor[i][STRIPE].z), nB = V(sx * nor[i + 1][STRIPE].x, nor[i + 1][STRIPE].y, nor[i + 1][STRIPE].z);
    B.quad(o(i, STRIPE), o(i, STRIPE + 1), o(i + 1, STRIPE + 1), o(i + 1, STRIPE), band[STRIPE], nA, nA, nB, nB);
    const upN = V(0, 1, 0), dnN = V(0, -1, 0);
    B.quad(f(i, STRIPE + 1), o(i, STRIPE + 1), o(i + 1, STRIPE + 1), f(i + 1, STRIPE + 1), band[STRIPE], upN, upN, upN, upN);
    B.quad(f(i, STRIPE), o(i, STRIPE), o(i + 1, STRIPE), f(i + 1, STRIPE), band[STRIPE], dnN, dnN, dnN, dnN);
  }
  // Transom: the same bands, varnished above the boot top, with a moulding round its edge.
  const back = V(0, 0, -1);
  if (DUE()) yield;
  if (HL.ctr) back.set(0, -HL.ctr.rake, -1).normalize();   // (a counter's transom looks aft and down)
  const tPaint = HL.paintedStern || HG && HULLS.hullOf(HG.tier)?.transom === 'hull';   // (a steel ship's counter is in her topsides' paint, hulls.js)
  if (DUE()) yield;
  for (let r = 0; r < NR - 1; r++) B.quad(pt[0][r], pt[0][r + 1], mir(pt[0][r + 1]), mir(pt[0][r]), r < 6 && !HL.ctr ? band[r] : r === NR - 2 ? C.margin : tPaint ? C.hull : C.trim, back, back, back, back);
  if (DUE()) yield;
  for (let r = HL.ctr ? 0 : 6; r < NR - 1; r++) for (const sx of [1, -1]) { const a = pt[0][r], b = pt[0][r + 1]; B.rod(V(sx * a.x, a.y, a.z - 0.01), V(sx * b.x, b.y, b.z - 0.01), 0.025 * dk, 0.025 * dk, C.margin, 4); }
  if (tPaint && !HL.paintedStern) {   // seen from her deck a painted transom was the back of its black topsides, a hole across her stern: planked inside like the bulwark it joins, with its timbers
    B.tag('bulwark'); const z = zs[0] + 0.03 * dk, y0 = deckHeight(zs[0]), y1 = sheerAt(zs[0]) - 0.03 * dk, x0 = Math.max(0, deckEdge(zs[0]) - 0.02 * dk), x1 = Math.max(0, beamAt(zs[0]) - 0.075 * dk), fwd = V(0, 0.15, 1).normalize();
    B.quad(V(-x0, y0, z), V(-x1, y1, z), V(x1, y1, z), V(x0, y0, z), C.bul || C.cabin, fwd, fwd, fwd, fwd, SURF.boards);
    for (const q of [-0.62, 0, 0.62]) B.box(0.09 * dk, y1 - y0, 0.05 * dk, C.margin, q * Math.min(x0, x1), (y0 + y1) / 2, z + 0.025 * dk);
  }
  // Deck, its covering board, and the cap rail (planks in proportion: the flag is the plank scale).
  const upN = V(0, 1, 0);
  if (DUE()) yield;
  for (let i = 0; i < zs.length - 1; i++) {
    if (DUE()) yield;
    const col = (z) => { const e = Math.max(0, deckEdge(z) - 0.02 * dk), m = Math.min(0.13 * dk, e * 0.5), y = deckHeight(z); return [V(e, y, z), V(e - m, y, z), V(0, y, z), V(m - e, y, z), V(-e, y, z)]; };
    const a = col(zs[i]), b = col(zs[i + 1]);
    B.tag('deck');
    for (let k = 0; k < 4; k++) B.quad(a[k], b[k], b[k + 1], a[k + 1], k === 0 || k === 3 ? C.margin : C.deck, upN, upN, upN, upN, HL.plank || dk);
    B.tag('cap');
    for (const sx of [1, -1]) {
      const cap = (z) => { const bm = beamAt(z), s = sheerAt(z) + 0.015 * dk; return [V(sx * (bm + 0.03 * dk), s - 0.05 * dk, z), V(sx * (bm + 0.03 * dk), s, z), V(sx * Math.max(0, bm - 0.075 * dk), s, z), V(sx * Math.max(0, bm - 0.075 * dk), s - 0.045 * dk, z)]; };
      const p = cap(zs[i]), n = cap(zs[i + 1]), outN = V(sx, 0, 0), inN = V(-sx, 0, 0);
      B.quad(p[0], n[0], n[1], p[1], C.trim, outN, outN, outN, outN);
      B.quad(p[1], n[1], n[2], p[2], C.trim, upN, upN, upN, upN);
      B.quad(p[2], n[2], n[3], p[3], C.trim, inN, inN, inN, inN);
    }
    // The inside of the bulwark, from the deck up under the cap rail, in the cabin's white.
    B.tag('bulwark');
    for (const sx of [1, -1]) {
      const iw = (z) => { const bm = beamAt(z), s = sheerAt(z); return [V(sx * Math.max(0, deckEdge(z) - 0.02 * dk), deckHeight(z), z), V(sx * Math.max(0, bm - 0.075 * dk), s - 0.03 * dk, z)]; };
      const p = iw(zs[i]), n = iw(zs[i + 1]), inN = V(-sx, 0.15, 0).normalize();
      B.quad(p[0], n[0], n[1], p[1], C.bul || C.cabin, inN, inN, inN, inN, SURF.boards);
    }
  }
  // Bulwark stanchions inside the rail, about a metre apart.
  const nSt = Math.round((HL.bow - 1.2 - HL.stern) / 1.05);
  if (DUE()) yield;
  for (let k = 0; k <= nSt; k++) {
    if (DUE()) yield;
    const z = lerp(HL.stern + 0.35, HL.bow - 1.2, k / nSt), y0 = deckHeight(z), y1 = sheerAt(z) - 0.03 * dk;
    for (const sx of [1, -1]) { const x0 = deckEdge(z) - 0.035 * dk, x1 = Math.max(0, beamAt(z) - 0.075 * dk) - 0.03 * dk; B.quad(V(sx * x0, y0, z - 0.03 * dk), V(sx * x0, y0, z + 0.03 * dk), V(sx * x1, y1, z + 0.03 * dk), V(sx * x1, y1, z - 0.03 * dk), C.margin, V(-sx, 0, 0), V(-sx, 0, 0), V(-sx, 0, 0), V(-sx, 0, 0)); }
  }  // Her own character (hulls.js): rubbing strakes, the stem or the clipper's knee, the transom's crown.
  { const G = RIG.find((g) => g.lines === HL); if (G) { HULLS.buildHullDress(B, G, KIT); B.tag('bulwark'); } }   // (what is added next keeps the tag it had)
  B.warp(null);
}

function buildFittings(B, glass = null) { return drain(buildFittingsSteps(B, glass)); }
function* buildFittingsSteps(B, glass = null) {
  const dy = deckHeight;
  // Cabin trunk (deckhouse.js): sides lean in, the front is raked, the roof is cambered and overhangs, a companionway with
  // washboards and a sliding hatch, front windows. Her portholes' glass is the lights mesh's own (refitBoatModel, tier 0).
  const z0 = -0.45, z1 = 1.5, top = 1.2;
  buildHouse(B, { ...RIG[0].houses[0], top, door: true, ports: [0.05, 0.9], portY: 0.99, noPortGlass: true }, glass || [], 0, false, [MAST_Z, -0.3, 1.05, 1.12, -0.28]);
  // Grab rails along the roof.
  if (DUE()) yield;
  for (const sx of [1, -1]) {
    if (DUE()) yield;
    B.rod(V(sx * 0.4, top + 0.17, z0 + 0.75), V(sx * 0.4, top + 0.17, z1 - 0.3), 0.02, 0.02, C.trim, 5, true);
    for (const z of [z0 + 0.8, (z0 + z1) / 2 + 0.2, z1 - 0.35]) B.box(0.03, 0.1, 0.05, C.trim, sx * 0.4, top + 0.12, z);
  }
  // Cockpit: the well and its coamings, winches (cockpits.js), and a mainsheet horse on the cabin top.
  buildCockpit(B, RIG[0], KIT);
  if (DUE()) yield;
  B.tag('horse'); horseBridge(B, SHEET_BLOCK.y - 0.06, SHEET_BLOCK.z, top + 0.05);   // mainsheet horse: a bridge over the sliding hatch
  // Foredeck: samson post, cleats, a coil of rope, the bowsprit and its bobstay, the anchor roller.
  if (DUE()) yield;
  B.tag('samson'); B.box(0.09, 0.3, 0.09, C.trim, 0, dy(3.0) + 0.15, 3.0); B.box(0.2, 0.04, 0.04, C.trim, 0, dy(3.0) + 0.22, 3.0);
  if (DUE()) yield;
  B.tag('cleats');
  if (DUE()) yield;
  for (const [x, z] of [[0.42, 2.55], [-0.42, 2.55], [0.86, -2.4], [-0.86, -2.4]]) {
    if (DUE()) yield;
    B.box(0.05, 0.05, 0.05, C.dark, x, dy(z) + 0.03, z); B.box(0.04, 0.03, 0.2, C.dark, x, dy(z) + 0.065, z);
  }
  if (DUE()) yield;
  B.tag('coils'); B.geo(new THREE.TorusGeometry(0.15, 0.035, 5, 12), C.rope, B.at(-0.5, dy(2.1) + 0.035, 2.1, Math.PI / 2, 0, 0));
  B.geo(new THREE.TorusGeometry(0.1, 0.03, 5, 10), C.rope, B.at(-0.5, dy(2.1) + 0.085, 2.1, Math.PI / 2, 0, 0));
  if (DUE()) yield;
  B.tag('sprit'); B.rod(V(0, 0.99, 3.05), V(0, 1.1, 4.2), 0.07, 0.04, C.spar, 6, true);
  if (DUE()) yield;
  B.tag('bobstay'); B.rod(V(0, 1.08, 4.14), V(0, 0.24, stemZ(RIG[0], 0.24) - 0.01), 0.012, 0.012, C.wire, 4);
  if (DUE()) yield;
  B.tag('roller'); B.box(0.08, 0.07, 0.3, C.metal, ROLLER.x, ROLLER.y - 0.06, ROLLER.z - 0.1);
  // Rails: stanchions and two lifelines each side, run to the stem head.
  const SZ = [-3.05 + sternD(), -2.05, -1.0, 0.15, 1.3, 2.3, 3.05];
  if (DUE()) yield;
  B.tag('rails');
  if (DUE()) yield;
  for (const sx of [1, -1]) {
    if (DUE()) yield;
    let pt = null, pm = null;
    for (const z of SZ) {
      const x = sx * (beamAt(z) - 0.03), y = sheerAt(z);
      const hgt = z > 3 ? 0.44 : 0.56, foot = V(x, y, z), topP = V(x * 0.985, y + hgt, z), midP = V(x * 0.992, y + hgt * 0.54, z);   // the forward stanchion stands lower: the eased jib sweeps over it
      B.rod(foot, topP, 0.016, 0.014, C.metal, 5, true);
      if (pt) { B.rod(pt, topP, 0.009, 0.009, C.metal, 3); B.rod(pm, midP, 0.007, 0.007, C.metal, 3); }
      pt = topP; pm = midP;
    }
    B.rod(pt, V(sx * (beamAt(3.45) - 0.03), sheerAt(3.45) + 0.02, 3.45), 0.009, 0.009, C.metal, 3);   // down to the rail, clear of the jib's foot
  }
  // Stern rail across the transom, the lantern pole, and a life ring on the cabin.
  { const z = SZ[0], y = sheerAt(z); B.rod(V(beamAt(z) * 0.985 - 0.03, y + 0.56, z), V(-(beamAt(z) * 0.985 - 0.03), y + 0.56, z), 0.012, 0.012, C.metal, 4); }
  if (DUE()) yield;
  B.tag('lanternpole'); B.rod(V(-0.62, 0.66, STERN_Z + 0.45), V(-0.62, 1.68, STERN_Z + 0.45), 0.035, 0.03, C.trim, 5);
  { const z = STERN_Z + 0.45; B.geo(new THREE.CylinderGeometry(0.022, 0.092, 0.075, 8), C.brass, B.at(-0.62, 1.95, z)); B.geo(new THREE.SphereGeometry(0.022, 6, 4), C.brass, B.at(-0.62, 1.995, z));   // a copper lantern, eight-sided
    B.geo(new THREE.CylinderGeometry(0.082, 0.07, 0.035, 8), C.brass, B.at(-0.62, 1.695, z)); }
  if (DUE()) yield;
  B.tag('lifering'); for (let k = 0; k < 4; k++) B.geo(new THREE.TorusGeometry(0.17, 0.05, 6, 5, Math.PI / 2), k % 2 ? '#ffffff' : C.stripe, B.at(0.33, 0.96, z0 - 0.06, 0, 0, k * Math.PI / 2));
}


// Small gear that only reads up close: its own mesh, hidden when the camera is far away (ocean.js, boat.viewFade).
function buildDetails(B, up = {}) { return drain(buildDetailsSteps(B, up)); }
function* buildDetailsSteps(B, up = {}) {
  const dy = deckHeight, WHITE = '#f4f1ea', BLUE = '#2f5d8a';
  // Fenders hung over the side on lanyards.
  if (DUE()) yield;
  B.tag('fenders');
  if (DUE()) yield;
  for (const sx of [1, -1]) for (const z of [-1.25, 0.95]) {
    if (DUE()) yield;
    const y = sheerAt(z) - 0.42, x = sx * (halfBreadth(z, y) + 0.115);
    hang(B, 'fender', [sx * (beamAt(z) - 0.03), sheerAt(z) + 0.02, z], () => {
    B.geo(new THREE.CylinderGeometry(0.085, 0.085, 0.36, 8, 1, true), WHITE, B.at(x, y, z));
    B.geo(new THREE.CylinderGeometry(0.05, 0.085, 0.07, 8), BLUE, B.at(x, y + 0.215, z)); B.geo(new THREE.CylinderGeometry(0.085, 0.05, 0.07, 8), BLUE, B.at(x, y - 0.215, z));
    { const o = V(sx * (beamAt(z) + 0.055), sheerAt(z) + 0.03, z); B.rod(V(x, y + 0.25, z), o, 0.008, 0.008, C.rope, 3); B.rod(o, V(sx * (beamAt(z) - 0.03), sheerAt(z) + 0.3, z), 0.008, 0.008, C.rope, 3); }   // (over the cap rail to the lifeline)
    });
  }
  // Blocks: the mainsheet tackle, the jib sheet leads on their tracks, turning blocks at the mast foot.
  if (DUE()) yield;
  B.tag('blocks'); B.box(0.07, 0.09, 0.06, C.dark, 0, SHEET_BLOCK.y - 0.01, SHEET_BLOCK.z); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.075, 8), C.brass, B.at(0, SHEET_BLOCK.y - 0.01, SHEET_BLOCK.z, 0, 0, Math.PI / 2));
  if (DUE()) yield;
  for (const sx of [1, -1]) {
    if (DUE()) yield;
    B.box(0.035, 0.02, 0.7, C.metal, sx * 0.84, dy(0.35) + 0.012, 0.35);
    B.box(0.03, 0.15, 0.03, C.metal, sx * 0.84, dy(0.35) + 0.085, 0.35);
    B.box(0.05, 0.07, 0.07, C.dark, sx * 0.84, 0.82, 0.35); B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), C.brass, B.at(sx * 0.84, 0.82, 0.35, 0, 0, Math.PI / 2));
    B.box(0.05, 0.05, 0.06, C.dark, sx * 0.14, dy(MAST_Z) + 0.04, MAST_Z + 0.14);
    B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 6), C.metal, B.at(sx * 0.72, 1.02, -0.95));           // winch handles' sockets
    if (sx < 0) { B.tag('vents'); B.box(0.035, 0.11, 0.035, C.trim, sx * 0.4, 1.31, -0.28); B.geo(new THREE.SphereGeometry(0.055, 6, 4), C.stripe, B.at(sx * 0.4, 1.39, -0.28)); B.tag('blocks'); }   // a cowl vent (the compass stands to port)
  }
  if (DUE()) yield;
  B.tag('mastcleats'); B.box(0.03, 0.035, 0.14, C.dark, 0.09, 1.35, MAST_Z); B.box(0.03, 0.035, 0.14, C.dark, -0.09, 1.2, MAST_Z);   // halyard cleats on the mast
  B.geo(new THREE.TorusGeometry(0.07, 0.022, 4, 8), C.rope, B.at(0.115, 1.27, MAST_Z, 0, Math.PI / 2, 0));       // halyard coil hung on its cleat
  // Coiled ropes: on the cabin top, and hung on the port coaming.
  if (DUE()) yield;
  B.tag('coils'); B.geo(new THREE.TorusGeometry(0.12, 0.03, 5, 11), C.rope, B.at(0.3, 1.3, 1.05, Math.PI / 2, 0, 0)); B.geo(new THREE.TorusGeometry(0.075, 0.026, 5, 9), C.rope, B.at(0.3, 1.345, 1.05, Math.PI / 2, 0, 0));
  B.geo(new THREE.TorusGeometry(0.1, 0.025, 5, 10), C.rope, B.at(0.663, 0.74, -1.75, 0, Math.PI / 2, 0));   // (hung inside the well's port side)
  buildCockpitDetail(B, RIG[0], KIT);
  // Stove pipe, boat hook along the cabin top.
  if (DUE()) yield;
  B.tag('stove'); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 6), C.dark, B.at(-0.3, 1.39, 1.12)); B.geo(new THREE.CylinderGeometry(0.02, 0.07, 0.05, 6), C.dark, B.at(-0.3, 1.535, 1.12));
  if (DUE()) yield;
  B.tag('boathook'); B.rod(V(-0.53, 1.265, 0.05), V(-0.53, 1.265, 1.3), 0.015, 0.015, C.trim, 5, true); B.box(0.03, 0.03, 0.09, C.brass, -0.53, 1.265, 1.34); B.box(0.07, 0.025, 0.025, C.brass, -0.505, 1.265, 1.375);
  // Foredeck hatch with a wooden frame.
  const hz = 2.18;
  if (DUE()) yield;
  B.tag('hatch'); B.box(0.48, 0.07, 0.44, C.trim, 0, dy(hz) + 0.035, hz); B.box(0.38, 0.03, 0.34, C.cabin, 0, dy(hz) + 0.08, hz); B.box(0.1, 0.025, 0.03, C.brass, 0, dy(hz) + 0.105, hz - 0.13);
  // Ground tackle: a windlass, and the chain from the anchor on its roller to the chain pipe.
  const wz = 2.75;   // aft of the samson post, clear under the heel of the bowsprit
  if (DUE()) yield;
  B.tag('windlass'); B.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), C.metal, B.at(ROLLER.x, dy(wz) + 0.09, wz, 0, 0, Math.PI / 2));
  B.box(0.26, 0.04, 0.12, C.dark, ROLLER.x, dy(wz) + 0.02, wz); B.box(0.03, 0.2, 0.03, C.dark, ROLLER.x + 0.14, dy(wz) + 0.14, wz, 0.5, 0, 0);
  if (DUE()) yield;
  B.tag('chain');
  { const a = V(ROLLER.x, dy(wz) + 0.14, wz + 0.05), b = V(ROLLER.x, ROLLER.y - 0.02, ROLLER.z - 0.16), n = Math.ceil(a.distanceTo(b) / 0.058), d = b.clone().sub(a), rx = -Math.atan2(d.y, Math.hypot(d.x, d.z));
    for (let k = 0; k <= n; k++) { const p = a.clone().lerp(b, k / n); B.box(k % 2 ? 0.02 : 0.045, k % 2 ? 0.045 : 0.02, 0.075, '#77828c', p.x, p.y, p.z, rx, 0, 0); } }
  // Fishing gear at the stern: two rod holders on the rail (a spare rod in one), and a cooler by the cabin door. Each gives way
  // to the part that does its work: the rod holders bought for the quarters, the ice chest.
  const rz = -3.05 + sternD(), ry = sheerAt(rz) + 0.5;
  if (DUE()) yield;
  if (!up.rods) { B.tag('sternrods');
    for (const x of [-0.12, -0.36]) B.rod(V(x, ry - 0.2, rz + 0.04), V(x, ry + 0.08, rz - 0.04), 0.024, 0.024, C.dark, 7);
    B.rod(V(-0.36, ry - 0.12, rz + 0.01), V(-0.36, ry + 1.5, rz - 0.47), 0.012, 0.005, '#b98a4a', 5); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), C.brass, B.at(-0.39, ry + 0.24, rz - 0.09, 0, 0, Math.PI / 2)); }
  if (DUE()) yield;
  if (!up.icebox) { B.tag('cooler'); GEAR.roundBox(B, 0.38, 0.25, 0.27, WHITE, -0.45, dy(-0.72) + 0.14, -0.72, 0.05); GEAR.roundBox(B, 0.4, 0.055, 0.29, BLUE, -0.45, dy(-0.72) + 0.295, -0.72, 0.055, 0.02); B.box(0.15, 0.02, 0.03, WHITE, -0.45, dy(-0.72) + 0.33, -0.72); }   // (on the cockpit sole)
  // A bucket on the starboard side deck.
  if (DUE()) yield;
  B.tag('bucket'); B.geo(new THREE.CylinderGeometry(0.1, 0.075, 0.18, 8, 1, true), C.stripe, B.at(-0.9, dy(-1.9) + 0.09, -1.9)); B.geo(new THREE.CylinderGeometry(0.073, 0.073, 0.01, 8), '#8a3526', B.at(-0.9, dy(-1.9) + 0.02, -1.9));
  B.geo(new THREE.TorusGeometry(0.095, 0.008, 3, 8, Math.PI), C.metal, B.at(-0.9, dy(-1.9) + 0.18, -1.9));
  // Door furniture and hinges, a brass bell by the door, trim strips along the cabin foot.
  if (DUE()) yield;
  B.tag('door'); B.box(0.03, 0.03, 0.02, C.brass, 0.03, 0.93, -0.495); B.box(0.03, 0.03, 0.02, C.brass, -0.03, 0.93, -0.495);
  B.geo(new THREE.CylinderGeometry(0.03, 0.05, 0.07, 6), C.brass, B.at(-0.33, 1.08, -0.49)); B.box(0.03, 0.02, 0.05, C.dark, -0.33, 1.13, -0.475);
  if (DUE()) yield;
  B.tag('house0'); for (const sx of [1, -1]) B.box(0.025, 0.04, 1.95, C.trim, sx * 0.64, dy(0.5) + 0.0, 0.525);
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
function buildRig(B, D = null) { return drain(buildRigSteps(B, D)); }
function* buildRigSteps(B, D = null) {
  if (DUE()) yield;
  B.tag('mast0'); B.rod(V(0, 0.62, MAST_Z), V(0, MAST_TOP, MAST_Z), 0.088, 0.048, C.spar, 8, true);
  B.geo(new THREE.CylinderGeometry(0.07, 0.055, 0.1, 8), C.metal, B.at(0, MAST_TOP + 0.04, MAST_Z));          // masthead fitting
  B.rod(V(0, MAST_TOP + 0.05, MAST_Z), V(0, MAST_TOP + 0.88, MAST_Z), 0.014, 0.01, C.metal, 4);              // pennant staff
  B.box(0.2, 0.1, 0.2, C.metal, 0, 0.72, MAST_Z);                                                            // mast step
  B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8), C.metal, B.at(0, BOOM_Y, MAST_Z));                     // gooseneck band
  const { hounds, sides } = rigPoints();
  if (DUE()) yield;
  B.tag('shrouds0');
  if (DUE()) yield;
  for (const { root, tip, chain, lowerTop, chainAft } of sides) {
    if (DUE()) yield;
    B.rod(root, tip, 0.03, 0.018, C.spar, 5, true);                                                           // spreader
    B.rod(hounds, tip, 0.011, 0.011, C.wire, 4); B.rod(tip, chain, 0.011, 0.011, C.wire, 4);                 // cap shroud
    B.rod(lowerTop, chainAft, 0.01, 0.01, C.wire, 4);                                                         // lower shroud
    B.box(0.03, 0.14, 0.05, C.metal, chain.x, chain.y + 0.05, chain.z); B.box(0.03, 0.14, 0.05, C.metal, chainAft.x, chainAft.y + 0.05, chainAft.z);
  }
  if (DUE()) yield;
  B.tag('mast0'); bermudaFittings(B, sides);
  if (DUE()) yield;
  if (D) { D.tag('mast0'); RIGS.bermudaRunning(D, KIT, deckHeight(MAST_Z) + RIGS.RIGGING.cleatUp); }   // halyard falls, cleats and coils (near only)
  if (DUE()) yield;
  B.tag('stays'); B.rod(V(0, 1.0, BOW_Z - 0.05), hounds, 0.012, 0.012, C.wire, 4);                                            // forestay
  B.rod(V(0, 1.1, 4.17), V(0, MAST_TOP - 0.05, MAST_Z), 0.01, 0.01, C.wire, 4);                               // outer stay to the bowsprit
  const split = V(0, 2.75, -2.62);
  if (DUE()) yield;
  B.tag('backstay'); B.rod(V(0, MAST_TOP - 0.02, MAST_Z), split, 0.011, 0.011, C.wire, 4);                                       // backstay, split to the quarters
  if (DUE()) yield;
  for (const sx of [1, -1]) B.rod(split, V(sx * 0.66, sheerAt(-3.2), -3.2), 0.01, 0.01, C.wire, 4);
  RIGS.ensignHalyard(B, KIT, V(0, MAST_TOP - 0.02, MAST_Z), split, V(0.66, sheerAt(-3.2), -3.2), V(0, 3.25, -2.25), 0.2);   // the ensign's flag halyard on the backstay
}

// Masthead and spreader fittings of the Bermudan mast (the sloop's unit frame): a sheave box through the head of the mast
// (the halyards' sheaves showing either side), a bracket at each spreader's root and an end cup at its tip.
function bermudaFittings(B, sides) {
  B.box(0.036, 0.2, 0.13, C.metal, 0, MAST_TOP - 0.13, MAST_Z);
  for (const sx of [1, -1]) for (const dz of [0.035, -0.035]) B.geo(new THREE.CylinderGeometry(0.028, 0.028, 0.008, 8), C.dark, B.at(sx * 0.019, MAST_TOP - 0.13, MAST_Z + dz, 0, 0, Math.PI / 2));
  for (const { root, tip } of sides) {
    const d = tip.clone().sub(root).normalize();
    B.rod(root.clone().addScaledVector(d, -0.01), root.clone().addScaledVector(d, 0.07), 0.04, 0.036, C.metal, 6);
    B.rod(tip.clone().addScaledVector(d, -0.05), tip.clone().addScaledVector(d, 0.012), 0.024, 0.02, C.metal, 6);
  }
}
// The boom and what swings with it (in the boom pivot's frame: mast at the origin, boom along -z).
function buildBoom(B) {
  B.tag('boom'); B.rod(V(0, 0, 0.02), V(0, 0, -BOOM_LEN), 0.058, 0.045, C.spar, 7, true);
  B.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 7), C.metal, B.at(0, 0, -BOOM_LEN + 0.05, Math.PI / 2, 0, 0));
  B.rod(V(0, -0.04, -1.15), V(0, -0.62, -0.09), 0.012, 0.012, C.rope, 4);                                     // vang
  B.box(0.05, 0.09, 0.07, C.dark, 0, -0.085, -SHEET_BOOM);                                                    // mainsheet block
  B.box(0.04, 0.07, 0.06, C.dark, 0, -0.07, -1.15);
}

// ───────────────────────────── Sails ─────────────────────────────
// A triangular sail (tack A, head B, clew C) as a grid that is re-shaped every frame. The cloth is self-lit so the shaded
// side stays bright against the water. It carries a hard-edged colour band, panel seams, and (mainsail) reef points, all
// painted in the shader on the one surface (nothing to z-fight) and antialiased; seams and ties fade out once they would be
// closer together on screen than a few pixels. seams, ties: how many across the cloth (8 and 11 on the sloop's sails; a
// bigger sail gets more, so the panels keep their real size).
// cloth (look.cloth): 0 canvas as built, 1 tanbark (bark-dyed canvas: the dye takes unevenly, heavy seams), 2 modern
// white sailcloth (crisp narrow panels, a luff tape, reinforcing patches at the three corners). See SAIL_CLOTH_GLSL.
export const SAIL_ROWS = 18, SAIL_COLS = 12;   // (was 12 by 8: the cloth curves smoothly at the helm camera now, 432 triangles a sail)
export const CLOTHS = [null, '#a24c35', '#f9fcff'];   // the cloth's own colour (canvas takes SAIL_CLOTH by its level)
const SAIL_CLOTH_GLSL = `
        if (uCloth > 1.5) {
          float tcx = vSail.x, tcy = vSail.y, tca = max(twAa, twAaY);
          float tpatch = max(max(1.0 - smoothstep(0.085, 0.085 + tca, length(vec2(tcx * 1.5, tcy))), 1.0 - smoothstep(0.085, 0.085 + tca, length(vec2(tcx * 1.5, 1.0 - tcy)))),
            1.0 - smoothstep(0.1, 0.1 + twAa, 1.0 - tcx));
          float ttape = 1.0 - smoothstep(0.022, 0.022 + twAaY, tcy * (1.0 - tcx));
          diffuseColor.rgb *= 1.0 - 0.1 * max(tpatch, ttape * 0.7) * twNear;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.955, 0.975, 1.0), smoothstep(0.0, 1.0, tcy));   // a cool cast toward the leech
        } else if (uCloth > 0.5) {
          vec2 tq = vec2(vSail.x * uSeamN * 0.8, vSail.y * 2.6), ti = floor(tq), tf = fract(tq); tf = tf * tf * (3.0 - 2.0 * tf);
          float tn = mix(mix(twHash(ti), twHash(ti + vec2(1.0, 0.0)), tf.x), mix(twHash(ti + vec2(0.0, 1.0)), twHash(ti + vec2(1.0, 1.0)), tf.x), tf.y);
          float tpan = twHash(vec2(floor(vSail.x * uSeamN + 0.5), 3.0));                          // each panel dyed a little differently
          diffuseColor.rgb *= 0.86 + 0.16 * tn + 0.1 * tpan;
        } else {   // canvas that has been to sea: weathered along the foot and up the luff, more in some panels than others, and here and there a sewn patch
          vec2 wq = vec2(vSail.x * uSeamN, vSail.y * 3.0), wi = floor(wq), wf = fract(wq); float wh = twHash(wi + 7.0);
          float wgr = (1.0 - smoothstep(0.02, 0.3, vSail.x + 0.05 * sin(vSail.y * 17.0 + wi.x))) * 0.7 + (1.0 - smoothstep(0.0, 0.12, vSail.y)) * 0.45;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.9, 0.85, 0.765), clamp(wgr, 0.0, 1.0) * (0.55 + 0.45 * twHash(vec2(wi.x, 5.0))));
          vec2 wd = abs(wf - 0.5) - vec2(0.33, 0.3), ww = fwidth(wq); float wo = max(wd.x / max(ww.x, 1e-4), wd.y / max(ww.y, 1e-4));   // pixels outside the patch
          float wp = step(0.955, wh) * step(vSail.x, 0.65) * twNear;
          diffuseColor.rgb *= 1.0 - wp * (0.045 * (1.0 - smoothstep(-0.5, 0.5, wo)) + 0.13 * (1.0 - smoothstep(0.5, 1.5, abs(wo + 1.0))));
        }`;
// The cloth's colour in the fragment shader (after <color_fragment>): bands, seams, reef points, the cloth's own look and its
// self-light. It reads uBand, uReefMarks, uSailPat, uSeamN, uTieN, uCloth and uSailGlow: uniforms on one sail (makeSail), varyings
// on all of a boat's sails drawn together (makeSailBatch).
const TW_HASH_GLSL = 'float twHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }';
const SAIL_FRAG_GLSL = `
        vec3 twCloth = diffuseColor.rgb;
        float twAa = fwidth(vSail.x) * 1.2, twAaY = fwidth(vSail.y) * 1.2;
        // Bands with edges a pixel soft, so they hold still on a moving sail instead of crawling.
        float twIn = smoothstep(-0.5 * twAa, 0.5 * twAa, vSail.x - 0.5) * smoothstep(-0.5 * twAa, 0.5 * twAa, 0.63 - vSail.x)
          + smoothstep(-0.5 * twAa, 0.5 * twAa, vSail.x - 0.7) * smoothstep(-0.5 * twAa, 0.5 * twAa, 0.745 - vSail.x);
        float twBand = twIn;
        if (uSailPat > 0.5) { float fy = fract(vSail.y * 3.5), wy = fwidth(vSail.y * 3.5);
          twBand = uSailPat < 1.5 ? 0.0 : uSailPat < 2.5 ? smoothstep(0.5 - wy * 0.5, 0.5 + wy * 0.5, fy) * smoothstep(-wy * 0.5, wy * 0.5, 1.0 - fy) : smoothstep(-0.5 * twAa, 0.5 * twAa, 0.3 - vSail.x); }
        diffuseColor.rgb = mix(diffuseColor.rgb, uBand, twBand);
        // Panel seams across the cloth, tabling along the edges, reef points in three rows: they fade out once the seams
        // are under about ten pixels apart.
        float twNear = smoothstep(5.0, 12.0, 1.0 / max(uSeamN * fwidth(vSail.x), 1e-5));
        float twSeam = 1.0 - smoothstep(0.004 * 8.0 / uSeamN, 0.004 * 8.0 / uSeamN + twAa, abs(fract(vSail.x * uSeamN + 0.5) - 0.5) / uSeamN);
        float twEdge = 1.0 - smoothstep(0.012, 0.012 + twAaY, min(vSail.y, 1.0 - vSail.y) * (1.0 - vSail.x));
        float twLine = max(twSeam * (uCloth < 0.5 ? 0.13 : uCloth < 1.5 ? 0.26 : 0.09), twEdge * 0.2);
        // Every other panel of canvas a shade darker (cloth cut from different bolts takes the light differently; the other
        // cloths have their own panel look), and the leech line: a cord in the leech tabling, a thin darker line inside the leech.
        float twPanel = uCloth < 0.5 ? mod(floor(vSail.x * uSeamN), 2.0) * 0.035 : 0.0;
        float twLd = (1.0 - vSail.y) * mix(1.0, 0.4, vSail.x), twLw = fwidth(twLd);
        float twLeech = (1.0 - smoothstep(0.003, 0.003 + twLw, abs(twLd - 0.022))) * step(0.04, vSail.x) * step(vSail.x, 0.96);
        twLine = max(max(twLine, twPanel), twLeech * 0.28);
        if (uReefMarks > 0.5) {
          float rd = min(abs(vSail.x - ${REEF_LUFF[1].toFixed(2)}), min(abs(vSail.x - ${REEF_LUFF[2].toFixed(2)}), abs(vSail.x - ${REEF_LUFF[3].toFixed(2)})));
          float tu = vSail.y * (1.0 - vSail.x) * uTieN, tw = fwidth(tu);
          float tie = 1.0 - smoothstep(0.07, 0.07 + tw, abs(fract(tu) - 0.5));
          twLine = max(twLine, max((1.0 - smoothstep(0.009, 0.009 + twAa, rd)) * tie * 0.5, (1.0 - smoothstep(0.0015, 0.0015 + twAa, rd)) * 0.16));
        }
        diffuseColor.rgb *= 1.0 - twLine * twNear;${SAIL_CLOTH_GLSL}
        if (uSailPat > 3.5) {   // the racing yacht's spinnaker (spinnaker.js): panels fanning from the head and from both clews, a belt between them, taped edges
          vec3 spG = vec3(uTieN, uReefMarks / 0.49, (uSailPat - 4.0) / 0.9); float spu = abs(vSail.y - 0.5) * 2.0, spv = vSail.x;
          float sph = vSail.y * 7.0, spc = (atan(spv * 1.9, 1.0 - spu + 1e-4) / 1.5708) * 5.0, spk = spv > 0.42 ? sph : spc, spw = max(fwidth(sph), 1e-4), spx = max(fwidth(spc), 1e-4);
          if (spv <= 0.42) spw = spx;
          float sps = sin(3.14159 * spk), spa = smoothstep(-1.6 * spw, 1.6 * spw, sps), spd = abs(fract(spk + 0.5) - 0.5);
          diffuseColor.rgb = mix(twCloth, uBand, spv > 0.42 ? spa : 1.0 - spa) * (1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.02 + spw, spd)) * twNear);
          float spb = smoothstep(-twAa, twAa, spv - 0.385) * smoothstep(-twAa, twAa, 0.42 - spv);
          float spe = min(1.0 - spu, spv * 1.5);
          spb = max(spb, 1.0 - smoothstep(0.03, 0.03 + twAaY * 2.0, spe));
          diffuseColor.rgb = mix(diffuseColor.rgb, spG, spb);
        }
        if (vSail.x < -0.5) diffuseColor.rgb = twCloth * 0.82;   // a reef point: a ribbon of the cloth, a shade darker
        totalEmissiveRadiance = diffuseColor.rgb * uSailGlow;
        diffuseColor.rgb *= 0.55;
        #if NUM_DIR_LIGHTS > 0
        if (uSailPat > 3.5) {   // light nylon: seen from the shaded side, the sun comes through it
          float spt = -dot(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), directionalLights[0].direction);
          totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * 0.3 * smoothstep(-0.1, 0.75, spt);
        }
        #endif`;
export function makeSail(color, band, LOOK, reefMarks = false, pattern = 0, seams = 8, ties = 11, cloth = 0) {
  // Reef points (a sail with reef bands): a short ribbon each side of the cloth at every point the shader paints, kept in
  // this mesh after the cloth grid so they cost no draw call of their own (reefPoints places them).
  const pts = reefMarks ? reefPointSpots(ties) : [], nG = (SAIL_ROWS + 1) * (SAIL_COLS + 1);
  const n = nG + pts.length * 2 * RP_V, idx = [], sr = new Float32Array(n * 2).fill(-1);
  for (let i = 0, o = 0; i <= SAIL_ROWS; i++) for (let j = 0; j <= SAIL_COLS; j++, o += 2) { sr[o] = i / SAIL_ROWS; sr[o + 1] = j / SAIL_COLS; }
  for (let i = 0; i < SAIL_ROWS; i++) for (let j = 0; j < SAIL_COLS; j++) {
    const a = i * (SAIL_COLS + 1) + j, b = a + 1, c = a + SAIL_COLS + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  for (let r = 0; r < pts.length * 2; r++) for (let k = 0; k + 1 < RP_V / 2; k++) { const a = nG + r * RP_V + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSail', new THREE.BufferAttribute(sr, 2));   // height up the cloth (0 foot, 1 head), luff → leech
  g.setIndex(idx); g.userData.clothIdx = SAIL_ROWS * SAIL_COLS * 6; g.userData.reefPts = pts; g.userData.gridV = nG;
  if (pts.length) g.setDrawRange(0, g.userData.clothIdx);   // the ribbons are drawn only near (reefPoints)
  const uBand = { value: new THREE.Color(band) }, uReef = { value: reefMarks ? 1 : 0 }, uPat = { value: pattern }, uSeamN = { value: cloth === 2 ? Math.round(seams * 1.75) : seams }, uTieN = { value: ties }, uCloth = { value: cloth };   // pattern: 0 two bands (the sloop's), 1 plain, 2 sunburst panels, 3 a deep coloured foot
  const mesh = new THREE.Mesh(g, makeToonMaterial({ color, side: THREE.DoubleSide, key: 'ship-sail', onShader(sh) {
    sh.uniforms.uBand = uBand; sh.uniforms.uReefMarks = uReef; sh.uniforms.uSailPat = uPat; sh.uniforms.uSeamN = uSeamN; sh.uniforms.uTieN = uTieN;
    sh.uniforms.uSailGlow = LOOK.sailGlow; sh.uniforms.uCloth = uCloth;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSail;\nvarying vec2 vSail;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSail = aSail;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uBand;\nuniform float uSailGlow, uReefMarks, uSailPat, uSeamN, uTieN, uCloth;\nvarying vec2 vSail;\n' + TW_HASH_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>' + SAIL_FRAG_GLSL);
  } }));
  mesh.castShadow = true; mesh.frustumCulled = false; mesh.userData.band = uBand.value; mesh.userData.ties = ties;   // for its bundle (footBundle)
  mesh.userData.sailK = [uSeamN.value, uTieN.value, uReef.value, uCloth.value, uPat.value];   // its uniforms, for makeSailBatch
  // One pass: three draws a transparent double-sided material twice (back faces, then front), and the sails are transparent
  // only so the rig can fade off the player. A sail is an open sheet: one pass looks the same and halves its draw calls.
  mesh.material.forceSinglePass = true;
  mesh.layers.enable(LAYER.reflect);   // the water mirrors the sails (reflect.js)
  return mesh;
}
// All of a boat's sails in one draw call in each pass (the main pass, the shadow map and the water's mirror), where each sail
// was a draw call of its own in all three: nine on the fully rigged three-master. Each sail stays its own mesh and is shaped,
// reefed, furled and hidden exactly as before (shapeSail, footBundle, stayFurl, reefPoints), but it is taken off every layer
// so it is never drawn itself. syncSailBatch copies each sail's cloth into the batch's buffers, in the boat's frame; a hidden
// sail's points all go to one spot, so it draws nothing. Whoever shapes the sails calls it once a frame after them:
// drawExtraRig does (every driver of a refitted model calls it last: shipyard.js, traders.js, shipsboat.js), and so does
// refitBoatModel. (It is not done in onBeforeRender: three uploads a mesh's buffers before that hook runs, so the copy would
// reach the screen a frame late.) makeSail's uniforms (cloth colour, band colour, seams, ties, reef marks, cloth, pattern)
// ride along as vertex attributes, and the fragment shader is the same (SAIL_FRAG_GLSL, reading them as varyings).
// sails: makeSail meshes with the standard grid, in the order they are drawn (with the rig faded, the later ones blend over
// the earlier: refitBoatModel puts the headsails last). aSailMain (varying vSailMain) is 1 on one sail (markSailBatchMain:
// flags.js draws the sail emblem there). The batch is never hit by a raycaster (the sails are, as before).
export function makeSailBatch(sails, LOOK) {
  let nv = 0, ni = 0;
  for (const s of sails) { nv += s.geometry.attributes.position.count; ni += s.geometry.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), tint = new Float32Array(nv * 3), band = new Float32Array(nv * 3);
  const K = new Float32Array(nv * 4), pat = new Float32Array(nv), main = new Float32Array(nv), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), parts = [];
  let v0 = 0, i0 = 0;
  for (const s of sails) {
    const sg = s.geometry, n = sg.attributes.position.count, I = sg.index.array, c = s.material.color, b = s.userData.band || c, k = s.userData.sailK;
    uv.set(sg.attributes.aSail.array, v0 * 2);
    for (let q = 0; q < I.length; q++) idx[i0 + q] = I[q] + v0;
    for (let q = v0; q < v0 + n; q++) {
      tint[q * 3] = c.r; tint[q * 3 + 1] = c.g; tint[q * 3 + 2] = c.b; band[q * 3] = b.r; band[q * 3 + 1] = b.g; band[q * 3 + 2] = b.b;
      K[q * 4] = k[0]; K[q * 4 + 1] = k[1]; K[q * 4 + 2] = k[2]; K[q * 4 + 3] = k[3]; pat[q] = k[4];
    }
    parts.push({ s, geo: sg, v0, n, shown: null, i0 }); v0 += n; i0 += I.length;
    s.layers.disableAll();   // drawn by the batch from now on
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aSail', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aSailTint', new THREE.BufferAttribute(tint, 3)); g.setAttribute('aSailBand', new THREE.BufferAttribute(band, 3));
  g.setAttribute('aSailK', new THREE.BufferAttribute(K, 4)); g.setAttribute('aSailPat', new THREE.BufferAttribute(pat, 1)); g.setAttribute('aSailMain', new THREE.BufferAttribute(main, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(g, makeToonMaterial({ side: THREE.DoubleSide, key: 'ship-sails', onShader(sh) {
    sh.uniforms.uSailGlow = LOOK.sailGlow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSail;\nattribute vec3 aSailTint, aSailBand;\nattribute vec4 aSailK;\nattribute float aSailPat, aSailMain;\n'
      + 'varying vec2 vSail;\nvarying vec3 vSailTint, uBand;\nvarying float uReefMarks, uSailPat, uSeamN, uTieN, uCloth, vSailMain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSail = aSail; vSailTint = aSailTint; uBand = aSailBand; uSeamN = aSailK.x; uTieN = aSailK.y; uReefMarks = aSailK.z; uCloth = aSailK.w; uSailPat = aSailPat; vSailMain = aSailMain;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSailTint, uBand;\nvarying float uReefMarks, uSailPat, uSeamN, uTieN, uCloth, vSailMain;\nuniform float uSailGlow;\nvarying vec2 vSail;\n' + TW_HASH_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vSailTint;' + SAIL_FRAG_GLSL);
  } }));
  mesh.name = 'ship-sails'; mesh.castShadow = true; mesh.frustumCulled = false; mesh.material.forceSinglePass = true;   // (one pass, as each sail: makeSail)
  mesh.layers.enable(LAYER.reflect);
  mesh.raycast = () => {};   // (a copy of the sails: rays hit the sails themselves, or nothing, as before)
  const tail = parts[parts.length - 1].s.tail ? parts.pop() : null;   // (the racing yacht's spinnaker, spinnaker.js: always last, and not in the scene itself)
  mesh.userData.sailParts = parts; mesh.userData.sailTail = tail; mesh.userData.mainSail = null;
  return mesh;
}
/** Mark which sail of a batch is the one its aSailMain is 1 on (flags.js: the sail emblem); null for none. */
export function markSailBatchMain(mesh, sail) {
  if (mesh.userData.mainSail === sail) return;
  const a = mesh.geometry.attributes.aSailMain; a.array.fill(0);
  for (const p of mesh.userData.sailParts) if (p.s === sail) a.array.fill(1, p.v0, p.v0 + p.n);
  mesh.userData.mainSail = sail; a.needsUpdate = true;
}
const _sbM = new THREE.Matrix4(), _sbN = new THREE.Matrix3(), f32 = Math.fround;
/**
 * Copy every sail of a batch (makeSailBatch) into it, in its parent's frame (the boat's): once a frame, after the sails are
 * shaped. The batch is hidden while every sail is (furled or stowed), and nothing is uploaded when nothing moved.
 * Returns true when the batch changed.
 */
export function syncSailBatch(mesh) {
  const root = mesh.parent, pa = mesh.geometry.attributes.position, na = mesh.geometry.attributes.normal, P = pa.array, N = na.array;
  let any = false, changed = false;
  const list = mesh.userData.sailParts, tail = mesh.userData.sailTail;
  for (let w = 0, all = list.length + (tail ? 1 : 0); w < all; w++) {
    const p = list[w] || tail, s = p.s, sg = s.geometry; let o = s, shown = sg === p.geo;
    if (s.tail) { if (p.shown !== s.visible) mesh.geometry.setDrawRange(0, s.visible ? Infinity : p.i0); shown = shown && s.visible; o = root; }   // (the last in the mesh, already in the boat's frame: stowed, its triangles are not drawn at all)
    _sbM.identity();
    for (; shown && o && o !== root; o = o.parent) { if (!o.visible) shown = false; else { if (o.matrixAutoUpdate) o.updateMatrix(); _sbM.premultiply(o.matrix); } }
    const a = p.v0 * 3;
    if (!shown || o !== root) {   // hidden (or no longer on the boat): a point, nothing drawn
      if (p.shown !== false) { P.fill(0, a, a + p.n * 3); p.shown = false; changed = true; }
      continue;
    }
    any = true; if (!p.shown) { p.shown = true; changed = true; }
    const sp = sg.attributes.position.array, sn = sg.attributes.normal ? sg.attributes.normal.array : null, e = _sbM.elements;
    _sbN.getNormalMatrix(_sbM); const m = _sbN.elements;
    // the reef points' ribbons (after the grid) are drawn only when the sail's draw range takes them in (reefPoints)
    const nShow = sg.index && sg.drawRange.count < sg.index.count && sg.userData.gridV ? sg.userData.gridV : p.n;
    for (let q = 0; q < p.n; q++) {
      const i = q * 3, j = a + i, r = q < nShow ? i : 0, x = sp[r], y = sp[r + 1], z = sp[r + 2];
      const X = f32(e[0] * x + e[4] * y + e[8] * z + e[12]), Y = f32(e[1] * x + e[5] * y + e[9] * z + e[13]), Z = f32(e[2] * x + e[6] * y + e[10] * z + e[14]);
      if (P[j] !== X || P[j + 1] !== Y || P[j + 2] !== Z) { P[j] = X; P[j + 1] = Y; P[j + 2] = Z; changed = true; }
      let nx = 0, ny = 1, nz = 0;
      if (sn) { const u = sn[r], v = sn[r + 1], w = sn[r + 2]; nx = m[0] * u + m[3] * v + m[6] * w; ny = m[1] * u + m[4] * v + m[7] * w; nz = m[2] * u + m[5] * v + m[8] * w;
        const l = Math.hypot(nx, ny, nz) || 1; nx = f32(nx / l); ny = f32(ny / l); nz = f32(nz / l); }
      if (N[j] !== nx || N[j + 1] !== ny || N[j + 2] !== nz) { N[j] = nx; N[j + 1] = ny; N[j + 2] = nz; changed = true; }
    }
  }
  mesh.visible = any;
  if (changed) { pa.needsUpdate = true; na.needsUpdate = true; }
  return changed;
}
// How much of the leech's flogging a row of cloth shows: none at the foot, whose clew is lashed to the boom end (or sheeted
// to its spar), full from a quarter of the way up. The foot flogged past the boom's end and fetched the next mast aft,
// a nest's ladder or the backstay with the sheet eased close-hauled.
const lashed = (sl) => { const u = Math.min(1, sl / 0.25); return u * u * (3 - 2 * u); };
// Shapes the cloth between its three corners.
//   belly: signed camber as a fraction of the chord, along the sail's own normal (B-A) × (C-A).
//   luff 0..1: how hard the cloth is flapping.  twist: radians the head falls off about the vertical, relative to the foot.
//   reef 0..0.5: this much of the luff is tied down along the foot (A, B, C are the corners of the FULL sail: the head
//   comes down by that much and the cloth below the reef band lies flat along the foot, inside its roll: footBundle).  roach: leech curve, fraction of chord.
//   peak: the fourth corner of a four-sided sail (gaff or lug; B is then the throat), see shapeFour. null: three corners.
export function shapeSail(mesh, A, B, Cw, belly, luff, t, phase, twist = 0, reef = 0, roach = 0, peak = null) {
  if (mesh.userData.jibRig) return shapeJib(mesh, A, B, Cw, belly, luff, t, phase);   // the headsail keeps clear of the main and the rig
  if (mesh.userData.quad) return shapeQuadSail(mesh, B, belly, luff, t, phase, twist, reef);   // the dinghy's lug: its own four corners
  if (peak) return shapeFour(mesh, A, B, Cw, peak, belly, luff, t, phase, twist, reef, roach);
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
    // The flapping needs some cloth to show: near the head it keeps the amplitude of a 1 m chord. Not on a big boat's headsail
    // (onStay): it flogs 0.7 as wide as its own cloth, its luff held on the stay. Wider, it reached the shrouds, the mast's
    // nest, the next headsail and the lugger's yard with the sheet eased close-hauled.
    const flapAmp = luff * gustiness * (mesh.userData.onStay ? 0.7 * chord : Math.max(chord, Math.min(1, (1 - sl) * 6)));
    const flog = 1 + luff * lashed(sl) * (0.1 * Math.sin(sl * 9 - t * 17 + phase) + 0.05 * Math.sin(sl * 15 + t * 11 + phase));   // the leech snakes in and out (not at the clew: lashed(sl))
    const round = 1 + roach * Math.sin(Math.PI * Math.min(1, sl * 0.92 + 0.04));
    for (let j = 0; j <= SAIL_COLS; j++, o += 3) {
      const r = j / SAIL_COLS;
      if (bundle > 0) { arr[o] = A.x + vx * r; arr[o + 1] = A.y + vy * r; arr[o + 2] = A.z + vz * r; continue; }   // flat along the foot, inside its roll (makeBundles)
      const fill = Math.sin(Math.PI * Math.pow(r, 0.8)) * rowFill;
      const flap = flapAmp * Math.pow(r, 0.7) * (Math.sin(r * 7 - t * 14 + sl * 5 + phase) * 0.26 + Math.sin(r * 4 + t * 22 + sl * 9 + phase) * 0.1);
      const d = chord * belly * fill + flap;
      const rr = r * (1 + (flog - 1) * r) * (1 + (round - 1) * r * r);
      arr[o] = px + cx * rr + nx * d;
      arr[o + 1] = py + cy * rr + ny * d - chord * sag * fill + (flog - 1) * r * 0.6;
      arr[o + 2] = pz + cz * rr + nz * d;
    }
  }
  pos.needsUpdate = true;
  if (!mesh.userData.deferNormals) sailNormals(mesh);   // ocean.js defers the main's: it is fitted round the rig first
}
// A four-sided sail (shapeSail with a peak): a gaff sail (tack A and throat B on the mast, clew Cw at the boom end, peak D
// at the end of the gaff) or a lug sail (throat B and peak D at the ends of the yard). The cloth is the same grid as a
// three-cornered sail (rows foot to head, columns luff to leech); the lower rows lie parallel to the foot, so the reef
// bands (REEF_LUFF, all below 0.45) run true and a reefed sail sits on its boom with the head lowered square; above them
// the rows fan round to the head. The head has no belly: it is laced to its spar.
// free (0..1): how much belly the head keeps where no spar holds it (the outrigger's sprit holds the peak alone).
function shapeFour(mesh, A, B, Cw, D, belly, luff, t, phase, twist, reef, roach, free = 0) {
  const pos = mesh.geometry.attributes.position, arr = pos.array;
  const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, fx = Cw.x - A.x, fy = Cw.y - A.y, fz = Cw.z - A.z, ex = D.x - Cw.x, ey = D.y - Cw.y, ez = D.z - Cw.z;
  let nx = uy * fz - uz * fy, ny = uz * fx - ux * fz, nz = ux * fy - uy * fx;
  const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  const ef = (ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz;   // (e × f) · n
  const kf = ef > 1e-3 * nl ? clamp(nl / ef, 0.15, 1) : 1;                                      // leech run per luff run that keeps a row parallel to the foot
  const gustiness = 0.65 + 0.35 * Math.sin(t * 3.1 + phase * 2.0), sag = Math.abs(belly) * 0.1, span = 1 - reef;
  for (let i = 0, o = 0; i <= SAIL_ROWS; i++) {
    const s0 = i / SAIL_ROWS, s = Math.max(s0, reef), sl = span > 1e-3 ? (s - reef) / span : 0;
    const bundle = reef > 0 && s0 < reef ? (reef - s0) / reef : 0;
    const w = s > 0.45 ? (s - 0.45) * (s - 0.45) / 0.3025 : 0, sc = kf * s + (1 - kf) * w;
    const px = A.x + ux * (s - reef), py = A.y + uy * (s - reef), pz = A.z + uz * (s - reef);
    const c0x = fx + ex * sc - ux * s, cy = fy + ey * sc - uy * s, c0z = fz + ez * sc - uz * s;
    const a = twist * sl, ca = Math.cos(a), sa = Math.sin(a), cx = c0x * ca + c0z * sa, cz = -c0x * sa + c0z * ca;
    const chord = Math.hypot(cx, cy, cz), hq = Math.max(0, sl - 0.68) / 0.32, head = 1 - (1 - free) * hq * hq;      // 1 below, 0 on the gaff
    const rowFill = (0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, sl * 0.9 + 0.1))) * head;
    const flapAmp = luff * gustiness * Math.max(chord, 1) * head;
    const flog = 1 + luff * head * lashed(sl) * (0.1 * Math.sin(sl * 9 - t * 17 + phase) + 0.05 * Math.sin(sl * 15 + t * 11 + phase));
    const round = 1 + roach * Math.sin(Math.PI * sl);
    for (let j = 0; j <= SAIL_COLS; j++, o += 3) {
      const r = j / SAIL_COLS;
      if (bundle > 0) { arr[o] = A.x + fx * r; arr[o + 1] = A.y + fy * r; arr[o + 2] = A.z + fz * r; continue; }   // flat along the foot, inside its roll (makeBundles)
      const fill = Math.sin(Math.PI * Math.pow(r, 0.8)) * rowFill;
      const flap = flapAmp * Math.pow(r, 0.7) * (Math.sin(r * 7 - t * 14 + sl * 5 + phase) * 0.26 + Math.sin(r * 4 + t * 22 + sl * 9 + phase) * 0.1);
      const d = chord * belly * fill + flap;
      const rr = r * (1 + (flog - 1) * r) * (1 + (round - 1) * r * r);
      arr[o] = px + cx * rr + nx * d;
      arr[o + 1] = py + cy * rr + ny * d - chord * sag * fill + (flog - 1) * r * 0.6;
      arr[o + 2] = pz + cz * rr + nz * d;
    }
  }
  pos.needsUpdate = true;
  if (!mesh.userData.deferNormals) sailNormals(mesh);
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
      HY[0] = nx; HY[1] = ny; HY[2] = nz; hypot3In(); const nl = HY[0];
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
// How lit the flags are, from the sails' glow (sky.js: about 0.62 by day, 0.2 at night): their colour lit up by day so they
// read against the sky, nothing at night (a flag is not a lamp: by night it is seen only as the lanterns light it).
export function flagGlow(sailGlow) { const k = clamp((sailGlow - 0.24) / 0.36, 0, 1); return k * k * (3 - 2 * k); }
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
// spots: [row, column, side] on a 12 by 8 grid over the cloth, whatever SAIL_ROWS and SAIL_COLS are (side ±1 = which face,
// 0 = off the leech).
const TELL_LEN = 0.27;
export function makeTelltales(spots, material) {
  const n = spots.length, g = new THREE.BufferGeometry(), idx = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 18), 3));
  for (let k = 0; k < n; k++) { const b = k * 6; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4); }
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false;
  mesh.userData.spots = spots.map(([r, c, sd]) => [Math.round(r * SAIL_ROWS / 12), Math.round(c * SAIL_COLS / 8), sd]);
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
    minR: 0,   // the thinnest a rope is drawn (m): set from the camera distance so a far rope stays about a pixel wide
    begin() { n = 0; },
    seg(ax, ay, az, bx, by, bz, r = 0.012) {
      if (n >= maxSeg) return;
      if (r < this.minR) r = this.minR;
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

// ───────────────────────────── Sail bundles ─────────────────────────────
// Cloth that is not drawing: a reef tied down along the boom, a sail lowered and flaked on its boom, a headsail rolled round
// its stay. Each is a lumpy roll of cloth, pinched where a tie holds it: BUNDLE_SIDES round and BUNDLE_RINGS along. All of a
// boat's rolls are one mesh (one draw call, coloured per vertex from each sail's cloth and band) and all the ties round them
// are one instanced ring (one more call). Both are hidden while nothing is bundled, so a boat under full sail draws nothing
// more, and a sail lowered all the way is hidden itself, so a boat at anchor draws fewer calls than one under sail.
// Rolls are given in the frame of the mesh's parent (the boat's root): from (A) and to (B), up: which way is up across it.
const BUNDLE_SIDES = 8, BUNDLE_RINGS = 34, TIE_SEG = 8;
const _bT = new THREE.Vector3(), _bU = new THREE.Vector3(), _bW = new THREE.Vector3(), _bM = new THREE.Matrix4();
export function makeBundles(maxRolls, maxTies, LOOK, tieMaterial) {
  const S = BUNDLE_SIDES, NR = BUNDLE_RINGS, NV = S * NR, g = new THREE.BufferGeometry(), idx = [];
  const pos = new Float32Array(maxRolls * NV * 3), nor = new Float32Array(maxRolls * NV * 3), col = new Float32Array(maxRolls * NV * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (let r = 0; r < maxRolls; r++) for (let i = 0; i + 1 < NR; i++) for (let k = 0; k < S; k++) {
    const a = r * NV + i * S + k, b = r * NV + i * S + (k + 1) % S;
    idx.push(a, b, a + S, b, b + S, a + S);
  }
  g.setIndex(idx); g.setDrawRange(0, 0);
  // Lit as the sails are (self-lit, so the shaded side of a furl stays as bright as the cloth above it).
  const mat = makeToonMaterial({ vertexColors: true, key: 'ship-bundle', onShader(sh) {
    sh.uniforms.uSailGlow = LOOK.sailGlow;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSailGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n totalEmissiveRadiance = diffuseColor.rgb * uSailGlow;\n diffuseColor.rgb *= 0.55;');
  } });
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'ship-bundles'; mesh.frustumCulled = false; mesh.castShadow = true; mesh.visible = false;
  mesh.layers.enable(LAYER.reflect);
  const ring = new THREE.TorusGeometry(1, 0.09, 3, TIE_SEG);   // in the xy plane, round z
  const ties = new THREE.InstancedMesh(ring, tieMaterial, maxTies); ties.name = 'ship-ties'; ties.frustumCulled = false; ties.castShadow = false;
  ties.count = 0; ties.visible = false;
  let n = 0, nt = 0, wantTies = true;
  // Each roll's exact inputs (and where its ties start) as last written into its slot: when a roll is called again with the
  // same numbers its slot already holds the same bytes, so it is neither rebuilt nor uploaded again.
  const KN = 25, keys = new Float64Array(maxRolls * KN).fill(NaN), tieN = new Int32Array(maxRolls), key = new Float64Array(KN);
  const B = {
    mesh, ties, maxRolls, maxTies,
    fine: false,   // reef points hang from the sails (reefPoints, via footBundle): only near
    begin(showTies = true, fine = false) { B.fine = fine; n = 0; nt = 0; wantTies = showTies; mesh.visible = false; ties.visible = false; ties.count = 0; g.setDrawRange(0, 0); },
    // A roll of cloth from A to B, radius rA at A and rB at B (ends rounded off), pinched by nTie ties along it (0: none);
    // flat squashes it to lie on a boom (0 round .. 1); cloth and band colours; stripe: turns of a band-coloured strip
    // spiralling round it (a furled headsail's cover), 0 for none; seed varies the lumps.
    roll(A, Bp, up, rA, rB, nTie, flat, cloth, band, stripe, seed) {
      if (n >= maxRolls) return;
      key[0] = A.x; key[1] = A.y; key[2] = A.z; key[3] = Bp.x; key[4] = Bp.y; key[5] = Bp.z; key[6] = up.x; key[7] = up.y; key[8] = up.z;
      key[9] = rA; key[10] = rB; key[11] = nTie; key[12] = flat; key[13] = cloth.r; key[14] = cloth.g; key[15] = cloth.b;
      key[16] = band.r; key[17] = band.g; key[18] = band.b; key[19] = stripe; key[20] = seed; key[21] = nt; key[22] = wantTies ? 1 : 0; key[23] = maxTies; key[24] = 0;
      const ko = n * KN; let same = true;
      for (let i = 0; i < KN; i++) if (!Object.is(keys[ko + i], key[i])) { same = false; break; }
      if (same) {
        n++; g.setDrawRange(0, n * (NR - 1) * S * 6); mesh.visible = true;
        if (!wantTies) return;
        nt += tieN[n - 1]; ties.count = nt; ties.visible = nt > 0;
        return;
      }
      // the colours read only the cloth, the band and the stripe (13 to 19): with those as the slot last had them its colours are the
      // same bytes, so they are written again but not sent again (perf review 2, P2-12: 25.5 KB a frame while a furled sail settled)
      let colSame = true; for (let i = 13; i <= 19; i++) if (!Object.is(keys[ko + i], key[i])) { colSame = false; break; }
      _bT.subVectors(Bp, A); const len = _bT.length(); if (len < 1e-3) return; _bT.multiplyScalar(1 / len);
      _bU.copy(up).addScaledVector(_bT, -up.dot(_bT)); if (_bU.lengthSq() < 1e-8) _bU.set(0, 1, 0).addScaledVector(_bT, -_bT.y);
      _bU.normalize(); _bW.crossVectors(_bU, _bT);   // u x t: outward at θ = 0, so the triangles face out
      const ax = 1 + 0.14 * flat, ay = 1 - 0.22 * flat, lift = 0.6 * flat;   // a flaked sail spreads on its boom and sits on it
      const end = Math.min(0.12, 0.35 * Math.max(rA, rB) / len + 0.02);
      for (let i = 0, o = n * NV * 3; i < NR; i++) {
        const u = i / (NR - 1), tq = Math.min(u, 1 - u) / end, taper = tq >= 1 ? 1 : Math.sqrt(Math.max(0, tq));
        const pin = nTie > 0 ? 1 - 0.2 * Math.pow(Math.sin(Math.PI * (u * nTie)), 2) : 1;   // bulges between ties, pinched at them
        const r = lerp(rA, rB, u) * (1 + 0.4 * flat * Math.sin(Math.PI * u)) * taper * pin;   // a flaked sail is fullest mid-boom
        const cx = A.x + _bT.x * len * u, cy = A.y + _bT.y * len * u, cz = A.z + _bT.z * len * u;
        for (let k = 0; k < S; k++, o += 3) {
          const th = k / S * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
          const lump = 1 + (0.08 * Math.sin(u * 19 + seed + 2 * th) + 0.05 * Math.sin(u * 37 + 1.7 * seed - 3 * th)) * (nTie > 0 ? (pin - 0.8) / 0.2 : 1);
          const ox = c * ax * r * lump, oy = (s * ay + lift) * r * lump;
          pos[o] = cx + _bW.x * ox + _bU.x * oy; pos[o + 1] = cy + _bW.y * ox + _bU.y * oy; pos[o + 2] = cz + _bW.z * ox + _bU.z * oy;
          const nx = c / ax, ny = s / ay, nl = Math.hypot(nx, ny);
          nor[o] = (_bW.x * nx + _bU.x * ny) / nl; nor[o + 1] = (_bW.y * nx + _bU.y * ny) / nl; nor[o + 2] = (_bW.z * nx + _bU.z * ny) / nl;
          const sp = stripe > 0 ? ((u * stripe + k / S) % 1 < 0.34 ? 1 : 0) : 0, shade = 0.9 + 0.1 * c;
          col[o] = (cloth.r + (band.r - cloth.r) * sp) * shade; col[o + 1] = (cloth.g + (band.g - cloth.g) * sp) * shade; col[o + 2] = (cloth.b + (band.b - cloth.b) * sp) * shade;
        }
      }
      n++;
      g.setDrawRange(0, n * (NR - 1) * S * 6);
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; if (!colSame) g.attributes.color.needsUpdate = true;
      mesh.visible = true;
      keys.set(key, ko); tieN[n - 1] = 0;
      // The ties, where the roll is pinched: rings a little bigger than the cloth there.
      if (!wantTies) return;
      const nt0 = nt;
      for (let k = 0; k < nTie && nt < maxTies; k++) {
        const u = (k + 0.5) / nTie, tq = Math.min(u, 1 - u) / end, r = lerp(rA, rB, u) * (1 + 0.4 * flat * Math.sin(Math.PI * u)) * 0.8 * 1.06 * (tq >= 1 ? 1 : Math.sqrt(Math.max(0, tq))), cx = A.x + _bT.x * len * u, cy = A.y + _bT.y * len * u, cz = A.z + _bT.z * len * u;
        const sx = ax * r, sy = ay * r, oy = lift * r;
        _bM.set(_bW.x * sx, _bU.x * sy, _bT.x * r, cx + _bU.x * oy,
          _bW.y * sx, _bU.y * sy, _bT.y * r, cy + _bU.y * oy,
          _bW.z * sx, _bU.z * sy, _bT.z * r, cz + _bU.z * oy,
          0, 0, 0, 1);
        ties.setMatrixAt(nt++, _bM);
      }
      tieN[n - 1] = nt - nt0; ties.count = nt; ties.visible = nt > 0; ties.instanceMatrix.needsUpdate = true;
    },
  };
  return B;
}

// Where a sail's bundle goes and how fat it is. footBundle: the cloth along the sail's foot (row 0 of its grid, tack to
// clew, in the frame of root, which holds the bundles), a reef tied down or the whole sail lowered onto its boom; gather 0..1
// is how much of the luff is down (a reef's band, or 1 - hoist). Its ties: the reef points (as many as the cloth shows in that
// row) or, lowered, sail ties about 0.75 m apart. The roll's radius with all of the cloth in it is the sail's userData.bundleR.
// stayFurl: a headsail rolled round its stay from tack A to head H; out 0..1 is how much of it is still set; two ties hold
// it when it is all rolled up. Both return whether the sail's own cloth should still be drawn.
const _fA = new THREE.Vector3(), _fB = new THREE.Vector3(), _fU = new THREE.Vector3(0, 1, 0), _fM = new THREE.Matrix4();
const _cloth = new THREE.Color(), _band = new THREE.Color();
// Reef points: where the shader paints them (rows at REEF_LUFF[1..3], ties evenly along each row), as [row, k, x, y].
const RP_V = 6;   // vertices per ribbon: three pairs down its length
function reefPointSpots(ties) {
  const out = [];
  for (let k = 1; k < REEF_LUFF.length; k++) {
    const x = REEF_LUFF[k], per = ties * (1 - x);
    for (let m = 0; ; m++) { const y = (m + 0.5) / per; if (y > 0.97) break; out.push([k, x, y]); }
  }
  return out;
}
// Hangs the reef points of a sail (its cloth already shaped this frame): the rows above the cloth that is down (gather, as a
// fraction of the luff) hang from both sides of the cloth, the rows tied into the bundle are folded away. Only near (show):
// further off the ribbons are left out of the draw range. Ribbons hang under gravity, lie on the cloth on the side the sail
// leans over, and trail a little aft.
const _rM = new THREE.Matrix4(), _rD = new THREE.Vector3(), _rP = new THREE.Vector3(), _rX = new THREE.Vector3(), _rY = new THREE.Vector3(),
  _rN = new THREE.Vector3(), _rS = new THREE.Vector3(), _rQ = new THREE.Vector3();
export function reefPoints(sail, gather, show) {
  const g = sail.geometry, pts = g.userData.reefPts;
  if (!pts || !pts.length) return;
  if (!show) { g.setDrawRange(0, g.userData.clothIdx); return; }
  g.setDrawRange(0, Infinity);
  sail.updateWorldMatrix(true, false);
  const e = sail.matrixWorld.elements, sc = Math.hypot(e[0], e[1], e[2]) || 1;
  _rD.set(0, -1, 0).transformDirection(_rM.copy(sail.matrixWorld).invert());   // down, in the sail's frame
  const P = g.attributes.position.array, A = g.attributes.normal ? g.attributes.normal.array : null, W = SAIL_COLS + 1;
  const L = 0.15 / sc, w = 0.008 / sc, off = 0.004 / sc;
  const at = (i, j, v) => v.set(P[(i * W + j) * 3], P[(i * W + j) * 3 + 1], P[(i * W + j) * 3 + 2]);
  let o = g.userData.gridV * 3;
  for (const [, x, y] of pts) {
    const fi = x * SAIL_ROWS, i0 = Math.min(SAIL_ROWS - 1, Math.floor(fi)), fr = fi - i0, fj = y * SAIL_COLS, j0 = Math.min(SAIL_COLS - 1, Math.floor(fj)), fc = fj - j0;
    // The point on the cloth (bilinear in the grid) and the cloth's directions there.
    at(i0, j0, _rP).multiplyScalar((1 - fr) * (1 - fc)).addScaledVector(at(i0, j0 + 1, _rQ), (1 - fr) * fc)
      .addScaledVector(at(i0 + 1, j0, _rQ), fr * (1 - fc)).addScaledVector(at(i0 + 1, j0 + 1, _rQ), fr * fc);
    at(i0, j0 + 1, _rY).sub(at(i0, j0, _rQ)).add(at(i0 + 1, j0 + 1, _rQ)).sub(at(i0 + 1, j0, _rQ));     // luff to leech
    at(i0 + 1, j0, _rX).sub(at(i0, j0, _rQ)).add(at(i0 + 1, j0 + 1, _rQ)).sub(at(i0, j0 + 1, _rQ));     // foot to head
    _rN.crossVectors(_rY, _rX); const nl = _rN.length(), yl = _rY.length();
    const hide = x <= gather + 0.01 || nl < 1e-9 || yl < 1e-9;
    if (!hide) { _rN.multiplyScalar(1 / nl); _rY.multiplyScalar(1 / yl); }
    for (const side of [1, -1]) {
      if (hide) { for (let v = 0; v < RP_V; v++, o += 3) { P[o] = _rP.x; P[o + 1] = _rP.y; P[o + 2] = _rP.z; } continue; }
      _rS.copy(_rN).multiplyScalar(side);
      const dn = _rD.dot(_rS);   // > 0: the ribbon falls away from the cloth on this side; < 0 it lies on it
      _rQ.copy(_rD).addScaledVector(_rS, -Math.min(0, dn) + 0.12).addScaledVector(_rY, 0.3).normalize();
      for (let k = 0; k < RP_V / 2; k++) {
        const t = k / (RP_V / 2 - 1), bx = _rP.x + _rS.x * off + _rQ.x * L * t, by = _rP.y + _rS.y * off + _rQ.y * L * t, bz = _rP.z + _rS.z * off + _rQ.z * L * t;
        const ww = w * (1 - 0.35 * t);
        P[o] = bx - _rY.x * ww; P[o + 1] = by - _rY.y * ww; P[o + 2] = bz - _rY.z * ww;
        P[o + 3] = bx + _rY.x * ww; P[o + 4] = by + _rY.y * ww; P[o + 5] = bz + _rY.z * ww;
        if (A) for (let q = 0; q < 2; q++) { A[o + q * 3] = _rS.x; A[o + q * 3 + 1] = _rS.y; A[o + q * 3 + 2] = _rS.z; }
        o += 6;
      }
    }
  }
  g.attributes.position.needsUpdate = true; if (A) g.attributes.normal.needsUpdate = true;
}
export function footBundle(Bn, sail, root, gather, lowered, seed) {
  reefPoints(sail, gather, !!(Bn && Bn.fine) && gather < 0.97);
  if (!Bn || gather < 0.015) return true;
  const rFull = sail.userData.bundleR || 0.14;
  _fM.identity(); for (let o = sail; o && o !== root; o = o.parent) { o.updateMatrix(); _fM.premultiply(o.matrix); }
  const P = sail.geometry.attributes.position.array, c = SAIL_COLS * 3;
  const g = Math.min(1, gather), r = rFull * Math.sqrt(1 - (1 - g) * (1 - g));   // the cloth below the band: a trapezoid of the sail
  // It starts where the foot is clear of the mast by its own radius: the sail's frame stands on the mast's axis (its y axis),
  // and a lug's foot runs on forward of the mast.
  const ax = P[0], az = P[2], dx = P[c] - ax, dz = P[c + 2] - az, dd = dx * dx + dz * dz, sc = Math.hypot(_fM.elements[0], _fM.elements[1], _fM.elements[2]) || 1;
  const need = (0.12 + 1.15 * r) / sc, ad = ax * dx + az * dz, disc = ad * ad - dd * (ax * ax + az * az - need * need);
  const t0 = sail.userData.quad && sail.userData.quad.square ? 0 : dd > 1e-9 && disc > 0 ? clamp((-ad + Math.sqrt(disc)) / dd, 0, 0.45) : 0;
  _fA.set(lerp(P[0], P[c], t0), lerp(P[1], P[c + 1], t0), lerp(P[2], P[c + 2], t0)).applyMatrix4(_fM); _fB.set(P[c], P[c + 1], P[c + 2]).applyMatrix4(_fM);
  if (_fA.distanceTo(_fB) < 0.2) return true;
  const sink = (sail.userData.sink || 0) * g * g; _fA.y -= sink; _fB.y -= sink * 1.1;   // the foot stands clear of the boom for its shape while it is set; stowed, the cloth lies on the spar
  const len = _fA.distanceTo(_fB), nTie = lowered ? Math.max(3, Math.round(len / 0.75)) : Math.max(3, Math.round((sail.userData.ties || 11) * (1 - g)));
  _cloth.copy(sail.material.color); _band.copy(sail.userData.band || sail.material.color);
  if (lowered && Bn.cover) { _cloth.copy(Bn.cover); _band.copy(Bn.cover); }   // a sail cover (boatlooks.js) over the furled sail
  Bn.roll(_fA, _fB, _fU, r * 0.8, r * 0.65, nTie, 1, _cloth, _band, 0, seed);   // (flat: fullest in the middle, see roll)
  return gather < 0.97;
}
export function stayFurl(Bn, sail, A, H, out, rFoot, nTie, seed) {
  if (!Bn || out > 0.985) return true;
  const k = Math.sqrt(1 - Math.max(0, out));
  // A plain roll of cloth (the sail's decorative bands are rolled inside it): the leech's sun strip, a shade darker, winds
  // round it a few long turns; a sail cover (boatlooks.js) dresses it all in the cover's colour.
  _cloth.copy(sail.material.color); _band.copy(_cloth).multiplyScalar(0.78);
  if (out < 0.04 && Bn.cover) { _cloth.copy(Bn.cover); _band.copy(Bn.cover).multiplyScalar(0.9); }
  _fB.subVectors(H, A); const len = _fB.length();
  _fB.copy(A).lerp(H, Math.max(0, 1 - 0.12 / len));   // up to the swivel, under the head of the stay
  Bn.roll(A, _fB, _fU.set(0, 0, 1), rFoot * k, rFoot * k * 0.4, out < 0.04 ? nTie : 0, 0, _cloth, _band, Math.max(1, len / 3.5), seed);
  _fU.set(0, 1, 0);
  return out > 0.04;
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
  chain.frustumCulled = false; chain.count = 0; chain.castShadow = false; chain.visible = false; scene.add(chain);   // hidden while stowed: an empty instanced mesh is still a draw call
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
    stow(pos, quat) { anchor.position.copy(pos); anchor.quaternion.copy(quat); chain.count = 0; chain.visible = false; },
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
      chain.count = n; chain.visible = true; chain.instanceMatrix.needsUpdate = true;
    },
  };
}

// Chain and windlass sounds, synthesised (the game has no sound files). Quietly does nothing without Web Audio.
export function makeChainSound() {
  let ctx = null, noise = null, master = null, failed = false;
  function ensure() {
    if (ctx || failed) return ctx;
    const c = audio.ensure();   // the shared context and master bus (audio.js): the player's volume, mute and ?mute=1 apply
    if (!c || !audio.out) return null;
    try {
      ctx = c;
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0); let s = 1234567;
      for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
      master = ctx.createGain(); master.gain.value = 0.5; master.connect(audio.out);
    } catch (e) { ctx = null; failed = true; }
    return ctx;
  }
  function hit(at, freq, q, gain, len) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.value = 0; g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0008, at + len);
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
// Openings while you are below (cabins.js): the hull, the deck houses and the lit glass are not drawn inside these
// volumes, so from the cabin you look out through the portholes, up the open companionway and through the skylight.
// Also the running rigging (cutToon). Boat space. uCutOn 0 / 1 / 2. uCutP[i] = (x, y, z, r): a porthole, a cylinder across the side from |x| = x to x + 0.16
// (r 0 = unused; r < 0: a window 0.25 m high, -r half its length; r < 0 and x < 0: a pair in the front at |x| = -x, -r half the width). uCutB[2i], uCutB[2i + 1] = (half width, y0, y1, -), (z0, z1, -, -): a box about the centre line.
// Nothing changes on deck: the openings are only on while the camera is inside, and no other player sees them.
export const SHIP_CUT = {
  uCutOn: { value: 0 },
  uCutP: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
  uCutB: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  uCutR: { value: new THREE.Vector4() },   // the room under the deck (hull and deck gear only): z0, z1, the deckhead's height at z0, its slope: a locker bedded in the deck does not come through the deckhead
};
const CUT_GLSL = `uniform float uCutOn; uniform vec4 uCutP[6]; uniform vec4 uCutB[8];
  bool shipCut(vec3 p) {
    if (uCutOn < 0.5) return false;
    for (int i = 0; i < 6; i++) { vec4 c = uCutP[i]; if (c.w > 0.0 && abs(p.x) > c.x && abs(p.x) < c.x + 0.16 && length(p.yz - c.yz) < c.w) return true;
      if (c.w < 0.0 && c.x < 0.0 && abs(abs(p.x) + c.x) < -c.w && abs(p.y - c.y) < 0.129 && abs(p.z - c.z) < 0.12) return true;
      if (c.w < 0.0 && c.x > 0.0 && abs(p.x) > c.x && abs(p.x) < c.x + 0.16 && abs(p.y - c.y) < 0.129 && abs(p.z - c.z) < -c.w) return true; }
    for (int i = 0; i < 4; i++) { vec4 a = uCutB[2 * i], b = uCutB[2 * i + 1]; if (a.x > 0.0 && abs(p.x) < a.x && p.y > a.y && p.y < a.z && p.z > b.x && p.z < b.y) return true; }
    return false;
  }`;
function cutUniforms(sh) { sh.uniforms.uCutOn = SHIP_CUT.uCutOn; sh.uniforms.uCutP = SHIP_CUT.uCutP; sh.uniforms.uCutB = SHIP_CUT.uCutB; }
// A pane by day: the dark room behind it, darkest low down and to the far side, and over it the sky it mirrors, faint face on and strong at a
// slant, with two soft slanting streaks of light that slide across as you walk past. Flat panes: the normal comes from the pixels themselves.
const GLASS_GLSL = `
  varying vec3 vGlW; uniform vec3 uGlHz, uGlZen;
  vec3 glassDay() {
    vec3 v = normalize(vGlW), n = normalize(cross(dFdx(vGlW), dFdy(vGlW))); if (dot(n, v) > 0.0) n = -n;   // (as the camera has it: far out at sea the world's own numbers are too coarse to tell a pane's slope by)
    vec3 r = (vec4(reflect(v, n), 0.0) * viewMatrix).xyz; float up = r.y + 0.34, c = 1.0 - clamp(-dot(n, v), 0.0, 1.0);
    vec3 sky = mix(uPane * 1.5, mix(uGlHz, uGlZen, smoothstep(0.05, 0.75, up)), smoothstep(-0.12, 0.1, up));
    float s = dot(r.xz, vec2(2.3, 1.9)) + r.y * 3.0 + dot(vCutP, vec3(5.0, 8.0, 5.0)), k = clamp(1.4 - fwidth(s) * 1.5, 0.0, 1.0);
    float band = (smoothstep(0.35, 0.6, sin(s)) * 0.65 + smoothstep(0.86, 0.95, sin(s + 1.45)) * 0.5) * k + 0.25 * (1.0 - k);
    return mix(uPane * (0.42 + 0.3 * smoothstep(-0.5, 0.5, up)), sky, min(0.1 + 0.5 * c * c * c + 0.36 * band, 0.85));
  }
`;
// The lit glass (MeshBasicMaterial): the same openings.
function cutBasic(mat) {
  mat.onBeforeCompile = (sh) => {
    cutUniforms(sh);
    // Unlit glass (panes, portholes, lanterns, screens) is dark sea-blue by day, on every boat, with the sky in it (GLASS_GLSL: the sky's own colours of
    // the hour, HAZE); lit, it takes the lanterns' colour, as before.
    sh.uniforms.uGlHz = HAZE.hz; sh.uniforms.uGlZen = HAZE.zen;
    sh.uniforms.uPane = { value: new THREE.Color('#27475a') }; sh.uniforms.uLampR = { value: new THREE.Vector2(new THREE.Color(C.glassOff).r, new THREE.Color(C.glassOn).r) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutP; varying vec3 vGlW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCutP = position; vGlW = (modelViewMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(glassDay(), diffuse, clamp((diffuse.r - uLampR.x) / (uLampR.y - uLampR.x), 0.0, 1.0));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutP; uniform vec3 uPane; uniform vec2 uLampR;\n' + GLASS_GLSL + CUT_GLSL).replace('void main() {', 'void main() {\n  if (shipCut(vCutP)) discard;');
  };
  return mat;
}
// The side lights (MeshBasicMaterial, vertex colours) and, in the same mesh so it costs no draw call, the card of the steering compass
// (helmseats.js compassCardInto: its colours are 2 higher). The card turns about uCard.xyz by uCard.w; it is cream by day and lit warm by the lamp level.
function navMaterial() {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true }), card = { value: new THREE.Vector4(0, 0, 0, 0) };
  mat.userData.card = card.value;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCard = card;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uCard; varying float vCard;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCard = step(1.5, color.r);\nif (vCard > 0.5) { vec3 q = position - uCard.xyz; float c = cos(uCard.w), s = sin(uCard.w); transformed = uCard.xyz + vec3(q.x * c + q.z * s, q.y, q.z * c - q.x * s); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCard;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vCard > 0.5) diffuseColor.rgb = (vColor - 2.0) * mix(vec3(0.8), vec3(0.62, 0.36, 0.17), clamp((diffuse.r - 0.22) / 0.78, 0.0, 1.0));');
  };
  return mat;
}
// The running rigging (toon, rebuilt each frame in the boat's frame): a sheet led along the deckhouse side passes
// inside the cabin's lining, so it gets the same openings.
function cutToon(sh) {
  cutUniforms(sh);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCutP = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutP;\n' + CUT_GLSL + SURF_GLSL).replace('void main() {', 'void main() {\n  if (shipCut(vCutP)) discard;')
    .replace('#include <color_fragment>', '#include <color_fragment>\n#ifndef USE_INSTANCING\nsurfPaint(diffuseColor.rgb, vCutP, 5.0);\n#endif');   // (the lay of the rope)
}
// Where the sun only grazes a side (a hull's topsides under her rail, a trunk's side) the shadow map's texels are longer than the overhang that throws
// the shadow, and it drew her side in faint slanting stripes. The place a side looks its shadow up is moved out along its normal, the more the lower the
// sun stands to it; a deck keeps the light's own bias, so what stands on it keeps its contact shadow. Every boat's hull has it.
const GRAZE = 6;   // times the light's normal bias, at right angles to the sun
const SHADOW_VERT = () => THREE.ShaderChunk.shadowmap_vertex.replace('directionalLightShadows[ i ].shadowNormalBias', `directionalLightShadows[ i ].shadowNormalBias * grazeBias(shadowWorldNormal, directionalShadowMatrix[ i ])`);
const GRAZE_GLSL = `
        float grazeBias(vec3 n, mat4 m) { float k = 1.0 - smoothstep(0.3, 0.85, abs(dot(n, normalize(vec3(m[0][2], m[1][2], m[2][2]))))); return 1.0 + ${GRAZE.toFixed(1)} * k * (1.0 - smoothstep(0.45, 0.8, n.y)); }`;
/** Where her deck is worn pale: at the helmsman's feet and before the companionway. */
function footWear(mat, G) {
  const f = mat.userData.foot, h = (G.houses || [])[G.cabin || 0]; if (!f) return;
  f[0].set(-1.55, 0.75, 0.5, G.small ? 0.35 : 0.6);
  if (h && h.door !== undefined || G.tier === 0) f[1].set((h ? h.z0 : -0.45) - 0.35, 0.4, 0.42, 0.75); else f[1].w = 0;
}
/** The hull material for a small boat that is not one of the yard's (npcboats.js): the same program, no wet line, and no openings while you are below. */
export function smallHullMaterial() { const m = hullMaterial(makeHullWet()), f = m.onBeforeCompile; m.onBeforeCompile = function (sh, r) { f.call(this, sh, r); sh.uniforms.uCutOn = { value: 0 }; }; return m; }
function hullMaterial(wet = HULL_WET) {   // wet: the wet line's uniforms (the player's boat's own; another boat brings hers, ocean.hulls fills them)
  const foot = { value: [new THREE.Vector4(0, 1, 1, 0), new THREE.Vector4(0, 1, 1, 0)] };   // where her deck is worn (surface.js)
  const patina = patinaUniform();   // this hull's own wear and age (patina.js)
  const mat = makeToonMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, key: 'ship-hull', onShader(sh) {
    sh.uniforms.uWet = wet.uWet; sh.uniforms.uWetZ = wet.uWetZ; sh.uniforms.uPatina = patina; sh.uniforms.uFoot = foot; sh.uniforms.uCutR = SHIP_CUT.uCutR; cutUniforms(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDeck;\nvarying vec4 vDeck;' + GRAZE_GLSL).replace('#include <shadowmap_vertex>', SHADOW_VERT())
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeck = vec4(position, aDeck);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec4 vDeck;
        uniform vec4 uWet[${HULL_WET_N}]; uniform vec4 uWetZ; uniform vec4 uPatina; uniform vec4 uCutR;
        float shipHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        uniform vec4 uFoot[2];
        ${SURF_GLSL}
        ${CUT_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (shipCut(vDeck.xyz) || (uCutOn > 0.5 && vDeck.z > uCutR.x && vDeck.z < uCutR.y && vDeck.y < uCutR.z + uCutR.w * (vDeck.z - uCutR.x)) || (uCutOn > 1.5 && (vDeck.y < 0.05 || (vDeck.y < 0.55 && !gl_FrontFacing)))) discard;   // (2: a cabin drawn lower or fuller than her own bottom (cabins.js deep): her planking is not drawn through it)
        if (vDeck.w > 0.5) {   // w: the plank scale (1 on the sloop)
          float px = vDeck.x / (0.118 * vDeck.w), id = floor(px + 0.5), fx = abs(fract(px + 0.5) - 0.5);
          float aa = fwidth(px), near = clamp(1.0 - aa * 2.2, 0.0, 1.0);
          float seam = smoothstep(0.5 - 0.055 - aa, 0.5 - 0.055, fx);
          float bz = vDeck.z / (1.7 * vDeck.w) + shipHash(vec2(id, 3.0)) * 5.0, ab = fwidth(bz);
          float butt = 1.0 - smoothstep(0.006, 0.006 + ab, abs(fract(bz) - 0.5));
          float tone = 0.93 + 0.12 * shipHash(vec2(id, floor(bz)));
          float worn = max(surfWorn(vDeck.xyz, uFoot[0]), surfWorn(vDeck.xyz, uFoot[1]));
          if (near > 0.3) tone += (sfNoise(vec2(vDeck.z * 1.9 + id * 5.0, vDeck.x * 21.0 / vDeck.w)) - 0.5) * 0.1 * near;   // the planks' grain
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.13, 1.16) + 0.02, worn);
          diffuseColor.rgb *= mix(1.0, tone * (1.0 - 0.5 * max(seam, butt)), near);
        } else if ((vDeck.w > 0.005 && vDeck.w < 0.065) || (vDeck.w > 0.305 && vDeck.w < 0.335)) surfPaint(diffuseColor.rgb, vDeck.xyz, floor(vDeck.w * 100.0 + 0.5) - (vDeck.w > 0.2 ? 30.0 : 0.0));
        else if (vDeck.w > 0.065 && vDeck.w < 0.075) surfMetal(diffuseColor.rgb, normalize(vNormal), normalize(vViewPosition), viewMatrix[1].xyz);
        else if (vDeck.w > 0.295 && vDeck.w < 0.305) surfInside(diffuseColor.rgb, vDeck.xyz);
        else if (vDeck.w > 0.075 && vDeck.w < 0.085) surfBoards(diffuseColor.rgb, vDeck.xyz);
        else if (vDeck.w < -150.0) ${FINISH_GLSL.metal} else {
          // Up close the paint shows its age: plank lines along the topsides, and flat patches of scuffed, sun-faded colour.
          // The larger hulls carry their strake number in w (-(1 + planks above the boot top)), so the planks follow the sheer.
          float wood = step(vDeck.w, -99.5), dw = vDeck.w + 100.0 * wood;   // varnished topsides carry the strake number 100 lower (hullFlag)
          float big = step(dw, -0.5);
          float sy = mix(vDeck.y / 0.14, -dw - 1.0 + 0.5, big), ay = fwidth(sy);
          float nearH = clamp(1.0 - ay * 2.5, 0.0, 1.0) * mix(step(abs(vDeck.x), 1.3) * step(0.1, vDeck.y) * step(vDeck.y, 1.06) * step(dw, 0.05), 1.0, big);   // (w 0.1: a small boat's own planking; 0.3: wood inside her)
          float strake = 1.0 - smoothstep(0.03, 0.03 + ay, abs(fract(sy) - 0.5));
          vec2 sp = vec2(vDeck.z * 1.3 + vDeck.x * 0.7, vDeck.y * 4.5);
          vec2 si = floor(sp), sf = fract(sp); sf = sf * sf * (3.0 - 2.0 * sf);
          float sn = mix(mix(shipHash(si), shipHash(si + vec2(1.0, 0.0)), sf.x), mix(shipHash(si + vec2(0.0, 1.0)), shipHash(si + vec2(1.0, 1.0)), sf.x), sf.y);
          float scuff = step(0.66, sn) * 0.05 + step(0.84, sn) * 0.05;
          if (wood > 0.5) ${FINISH_GLSL.wood} else
          diffuseColor.rgb *= 1.0 - nearH * max(strake * 0.1, scuff);
        }
        if (uWetZ.z > 0.5 && vDeck.w < 0.2) {
          // The wet line: just above the water her sides are dark and damp; where a wave has just been, the paint stays
          // dark and dries from the top down; the very edge of the water leaves a thin glossy line.
          float wu = clamp((vDeck.z - uWetZ.x) / (uWetZ.y - uWetZ.x), 0.0, 1.0) * ${(HULL_WET_N - 1).toFixed(1)};
          int wi = int(min(floor(wu), ${(HULL_WET_N - 2).toFixed(1)}));
          vec4 wv = mix(uWet[wi], uWet[wi + 1], wu - float(wi));
          vec2 wl = vDeck.x > 0.0 ? wv.xz : wv.yw;                        // (water now, high mark) on this side
          float above = vDeck.y - wl.x, band = uWetZ.w;
          float damp = (1.0 - smoothstep(0.0, band, above)) * step(-0.02, above);
          float mark = (1.0 - smoothstep(wl.y - 0.02, wl.y + 0.6 * band, vDeck.y)) * step(wl.x, vDeck.y);
          float wet = max(damp * 0.85, mark * 0.6);
          diffuseColor.rgb *= 1.0 - 0.4 * wet;
          diffuseColor.rgb += vec3(0.05) * (1.0 - smoothstep(0.0, 0.025, abs(above - 0.015)));   // the glossy edge
        }
        if (vDeck.w > 0.5 || (vDeck.w > 0.005 && vDeck.w < 0.035) || (vDeck.w > 0.065 && vDeck.w < 0.075) || (vDeck.w > 0.305 && vDeck.w < 0.335) || (vDeck.w < -99.5 && vDeck.w > -150.0)) {${surfWarm('1.0')}
        }
        if (vDeck.w > 0.075 && vDeck.w < 0.085) {${surfWarm('0.55')}
        }
        if (abs(vDeck.w) < 0.005 || (vDeck.w > 0.035 && vDeck.w < 0.045)) {${surfWarm('0.45')}
        }   // (cushions, white tops, roofs)
        ${PATINA_GLSL}`);
  } });
  mat.userData.patina = patina; mat.userData.foot = foot.value; footWear(mat, RIG[0]);
  return mat;
}

export function makeHullWet() {   // a wet line for one more boat: pass it to buildBoatModel(LOOK, { wet }) and to ocean.hulls.add({ wet })
  return { uWet: { value: Array.from({ length: HULL_WET_N }, () => new THREE.Vector4(-9, -9, -9, -9)) }, uWetZ: { value: new THREE.Vector4(0, 1, 0, 0.25) } };
}
export function buildBoatModel(LOOK, { wet = HULL_WET } = {}) {
  const job = buildBoatModelSteps(LOOK, { wet }, false);
  let model = null; while (!(model = job.step()));
  return model;
}
// The same model in steps (job.steps of them; Phase 13 task 3.6: a fjord boat's hull model cost 30 to 120 ms in one frame on arrival in the
// north): step() does one part and returns null, the last returns the model. The parts run in the order buildBoatModel runs them,
// with the same module state between them (nothing a step reads is left changed by another boat's build: refitBoatModel puts C, HL
// and FIN back; the bow roller is the caller's to keep, as boatkit.js does), so the model comes out the same, byte for byte
// (tests/perf/build-steps-node.mjs). fine: the sailor in two steps too (character.js buildCharacterSteps, the same rig);
// buildBoatModel builds him in one call, as it always has.
export const BOAT_MODEL_STEPS = 4;   // the steps of buildBoatModelSteps (job.steps)
export function buildBoatModelSteps(LOOK, { wet = HULL_WET } = {}, fine = true) {
  const root = new THREE.Group();
  const toon = (color, extra = {}) => makeToonMaterial({ color, key: 'boat', ...extra });
  let HB_, mHull, hull, DB, detail, fadeMats, RB, rig, boomPivot, BB, main, jib, tellMain, tellJibP, tellJibS, ropes, bundles,
    pennant, ensign, burgee, tiller, TB, captain, sailorJob = null, model = null, n = 0;
  const parts = [function* () {
  HB_ = makeBatch(); yield* buildHullSteps(HB_); yield* buildFittingsSteps(HB_); buildHelmSeat(HB_, RIG[0], KIT); if (DUE()) yield;
  mHull = hullMaterial(wet);
  hull = HB_.mesh(mHull); hull.name = 'ship-hull'; hull.layers.enable(LAYER.reflect); root.add(hull);   // the water mirrors the hull and the rig (reflect.js), not the small deck detail
  }, function* () {
  DB = makeBatch(); yield* buildDetailsSteps(DB); if (DUE()) yield;
  detail = DB.mesh(mHull); detail.name = 'ship-detail'; detail.castShadow = false; root.add(detail);

  // Standing rig and everything else that fades when it hides a swimmer from the camera.
  fadeMats = [];
  const fading = (m) => { m.transparent = true; m.forceSinglePass = true; fadeMats.push(m); return m; };   // one pass, as the sails (makeSail)
  const mRig = fading(makeToonMaterial({ vertexColors: true, key: 'ship-rig', onShader: surfShader }));
  RB = makeBatch(); yield* buildRigSteps(RB); if (DUE()) yield;
  rig = RB.mesh(mRig); rig.name = 'ship-rig'; rig.layers.enable(LAYER.reflect); root.add(rig);

  // Boom and mainsail swing together about the mast.
  boomPivot = new THREE.Group(); boomPivot.position.set(0, BOOM_Y, MAST_Z); root.add(boomPivot);
  BB = makeBatch(); buildBoom(BB);
  boomPivot.add(BB.mesh(mRig));
  if (DUE()) yield;
  main = makeSail(C.main, C.stripe, LOOK, true); boomPivot.add(main);
  jib = makeSail(C.jib, C.main, LOOK, false); root.add(jib);
  fading(main.material); fading(jib.material);
  jib.userData.jibRig = { main, boomPivot };   // shapeSail keeps the jib clear of this mainsail

  // Telltales: three off the mainsail leech, three pairs on the jib luff (red to port, green to starboard).
  const mTellR = fading(new THREE.MeshBasicMaterial({ color: '#d8362a', side: THREE.DoubleSide })), mTellG = fading(new THREE.MeshBasicMaterial({ color: '#27a05a', side: THREE.DoubleSide }));
  tellMain = makeTelltales([[4, 8, 0], [7, 8, 0], [10, 8, 0]], mTellR); boomPivot.add(tellMain);
  tellJibP = makeTelltales([[3, 2, 1], [6, 2, 1], [9, 2, 1]], mTellR); tellJibS = makeTelltales([[3, 2, -1], [6, 2, -1], [9, 2, -1]], mTellG);
  root.add(tellJibP, tellJibS);

  // Sheets and the topping lift.
  ropes = makeRopes(28, fading(toon(C.rope, { key: 'ship-rope', onShader: cutToon })));
  root.add(ropes.mesh);
  // Sails that are furled, lowered or reefed: rolls of cloth and the ties round them (every tier: refits keep them).
  bundles = makeBundles(8, 48, LOOK, fading(toon(C.rope, { key: 'ship-rope', onShader: cutToon })));
  fading(bundles.mesh.material); root.add(bundles.mesh, bundles.ties);   // (the ties have their own copy of the rope material: they are instanced, the ropes are not)
  main.userData.sink = 0.05; main.userData.bundleR = 0.142; jib.userData.furlR = 0.066;   // with all the cloth rolled up (m): the mainsail's 11 m², the jib's 8 m²

  // Wind streamer at the masthead and an ensign on the backstay: both trail downwind (apparent wind).
  if (DUE()) yield;
  pennant = makeStreamer(fading(toon(C.pennant, { side: THREE.DoubleSide })));
  pennant.material.emissive.set(C.pennant).multiplyScalar(0.45);
  pennant.position.set(0, MAST_TOP + 0.59, MAST_Z); root.add(pennant);   // hoisted to the staff's head, clear of the masthead light
  ensign = makeStreamer(fading(toon(C.stripe, { side: THREE.DoubleSide })), 0.75, 0.2, 0.15);
  ensign.material.emissive.set(C.stripe).multiplyScalar(0.4);
  ensign.position.set(0, 3.25, -2.25); root.add(ensign);
  // A burgee on a flag halyard under the starboard spreader.
  burgee = makeStreamer(fading(toon('#2a8fa8', { side: THREE.DoubleSide })), 0.42, 0.12, 1.0);   // short enough to fly clear of the mast
  burgee.material.emissive.set('#2a8fa8').multiplyScalar(0.4); burgee.castShadow = false;
  burgee.position.set(-0.52, 4.75, MAST_Z - 0.06); root.add(burgee);

  // Tiller + rudder blade share one pivot at the transom.
  tiller = new THREE.Group(); tiller.position.set(0, 0.9, STERN_Z + 0.1); root.add(tiller);
  if (DUE()) yield;
  TB = makeBatch();
  TB.rod(V(0, 0.02, 0.0), V(0, 0.103, 1.265), 0.04, 0.026, C.trim, 5, true);
  TB.box(0.08, 0.3, 0.1, C.trim, 0, -0.08, -0.02);
  HULLS.buildRudderBlade(TB, C.bottom, 0.3, -1.68, 0.95, 0.4);   // rudder blade, under the counter (its post comes up through the deck)
  tiller.add(TB.mesh(makeToonMaterial({ vertexColors: true, key: 'ship-rig', onShader: surfShader })));   // (the wood and brass under your hands: surface.js)

  }, function* () {
  // The sailor at the helm is the same character as on foot, in a seated pose with a hand on the tiller.
  // player.js finds this group by its place (0, 0.78, -2.15): do not move it.
  captain = new THREE.Group(); captain.position.set(0, 0.78, -2.15); root.add(captain);
  if (fine) sailorJob = buildCharacterSteps();   // (his full model; finished in the next step)
  }, function* () {
  if (sailorJob) while (!sailorJob.step(DUE === NEVER ? Infinity : 0.5)) yield;   // (in slices, when there is a clock)
  const sailor = poseSeated(sailorJob ? sailorJob.finish() : buildCharacter()); sailorJob = null;
  sailor.root.position.y = -0.42;
  sailor.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  captain.add(sailor.root);

  if (DUE()) yield;
  // Lights. sky.js lights the stern lantern's glass at night; the masthead light and the portholes share that material.
  const lanternMat = cutBasic(new THREE.MeshBasicMaterial({ color: C.glassOff }));
  const lantern = new THREE.Group(); lantern.position.set(-0.62, 1.82, STERN_Z + 0.45); root.add(lantern);
  const LB = makeBatch();
  LB.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 6), '#ffffff', LB.at(-0.62, 1.82, STERN_Z + 0.45));
  LB.geo(new THREE.SphereGeometry(0.055, 6, 5), '#ffffff', LB.at(0, MAST_TOP + 0.13, MAST_Z));
  for (const sx of [1, -1]) for (const z of [0.05, 0.9]) LB.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.036, 10), '#ffffff', LB.at(sx * (lerp(0.63, 0.56, 0.62) + 0.008), 0.99, z, 0, 0, Math.PI / 2 + sx * 0.12));
  const glass = LB.mesh(lanternMat); glass.castShadow = glass.receiveShadow = false; root.add(glass);
  // Side lights on the cabin: red to port, green to starboard. Dull lenses by day, lit with the lantern.
  const navMat = navMaterial();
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
  model = fitHelm({ root, hull, detail, burgee, rig, boomPivot, main, jib, pennant, ensign, tiller, captain, lantern, lanternMat, navMat, ropes,
    tellMain, tellJibP, tellJibS, fadeMats, triangles, bundles }, RIG[0]);
  }];
  let at = null;
  const next = () => { if (!at) at = parts[n++](); if (at.next().done) { at = null; return true; } return false; };   // to the end of a part, or its next yield
  /** step(): one part. step(ms): on through the parts for about ms (one slice at least). Returns the model once it is whole, else null. */
  return { steps: parts.length, step(ms) {
    if (model) return model;
    if (ms == null) { while (!next()); return model; }
    slice(ms, () => { next(); return !!model; }); return model;
  } };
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
// ───────────────────────────── The small boats: dinghy and flats skiff ─────────────────────────────
// Two open boats smaller than the sloop, each with her own lines (not the sloop's stretched). They keep the stern at
// STERN_Z and the helm at z = -2.15 like every tier, so player.js, crew.js, rowing.js and the camera find the helm where it
// always is. The seated sailor (character.js poseSeated, 0.42 below the captain group) has the soles of the feet 0.07 m
// under the group, the seat 0.30 m above it and the top of the head 1.45 m above it: the seat is SEAT_UP above the sole,
// and a boom over the helm has to clear HEAD_UP above the sole.
//   dinghy  3.5 m, clinker built and open: thwarts, floorboards, a daggerboard, a standing lug sail on an unstayed mast.
//   skiff   6 m flats skiff: a flat, shallow hull, casting decks, a cockpit well, a poling platform over the stern, a
//           leg-of-mutton sail on an unstayed mast.
const FOOT_DOWN = 0.07, SEAT_UP = 0.37, HEAD_UP = 1.52;
const SMALL = {
  dinghy: {
    lines: { Z: [-3.3, -2.9, -2.3, -1.6, -0.9, -0.35, 0.0, 0.2], B: [0.5, 0.6, 0.69, 0.72, 0.64, 0.43, 0.2, 0.02], S: [0.47, 0.44, 0.41, 0.4, 0.43, 0.49, 0.55, 0.6],
      K: [-0.03, -0.09, -0.14, -0.15, -0.13, -0.07, 0.06, 0.44], P: [0.42, 0.4, 0.38, 0.38, 0.44, 0.58, 0.8, 0.95], bul: 0 },
    floor: -0.04, seat: -0.04 + SEAT_UP, mastZ: -0.4, mastTop: 3.5, boomY: 1.5,
    // the lug sail, in the boom pivot's frame (metres; the pivot stands on the mast's axis at the boom's height)
    // (the boom is cocked up aft, so it and the reefed cloth pass over the helm's head)
    // a standing lug: the tack is made fast at the mast, the yard is slung a third of its length from its fore end and peaked up
    lug: { x: 0.068, tack: [0.03, 0.04], throat: [1.5, 0.42], peak: [3.0, -1.22], clew: [0.5, -2.2] },   // [y, z]
    locks: { x: 0.72, y: 0.475, z: -1.3, len: 2.3, stow: { x: 0.3, y: 0.498, z: -2.95, dip: 0.081 } },   // z: the looms at the catch stay clear of the stern sheets (tests/row/clear.mjs);
    // stow: shipped, the oars lie fore and aft over the stern sheets, blades forward, outboard of the painter coil there; they rest
    // on the helm's cushion (helmseats.js, its top 0.418 m, forward edge z -2.09) and the centre thwart's forward edge (0.33 m at
    // z -0.98), so they slope down forward by dip (m per m); y: the underside of the loom at the handle end
  },
  skiff: {
    lines: { Z: [-3.3, -2.6, -1.5, -0.3, 0.9, 1.8, 2.4, 2.7], B: [0.8, 0.9, 0.95, 0.93, 0.8, 0.55, 0.26, 0.02], S: [0.4, 0.39, 0.39, 0.41, 0.45, 0.5, 0.54, 0.57],
      K: [-0.06, -0.1, -0.12, -0.12, -0.11, -0.07, 0.03, 0.42], P: [0.2, 0.2, 0.22, 0.24, 0.3, 0.45, 0.7, 0.95], bul: 0.02 },
    sole: 0.07, wellAft: -1.95, wellFwd: 1.0, wellW: 0.7, plat: { z0: -3.2, z1: -2.62, w: 0.4, y: 1.4 },
    motorWell: { z1: -2.98, w: 0.3, y: 0.2 },   // the outboard well under the poling platform: its forward face (z), half width, floor (m); drawn only (no motor)
    locks: { x: 0.955, y: 0.53, rise: 0.06, z: -1.25, len: 2.9, stow: { x: 0.24, y: 0.48, z: -1.82 } },   // z: the looms at the catch stay forward of the well's aft end (wellAft; tests/row/clear.mjs);
    // y, rise: the rowlocks stand on 6 cm risers so the looms pass over the push pole on the side deck; stow: shipped, the oars
    // lie on the well's thwart and the foredeck, blades forward, their blades ending aft of the foredeck's rope coil
  },
};
SMALL.outrigger = OUTRIG.SMALL_ENTRY;   // the reef outrigger (outrigger.js): a small open boat with her own lines
SMALL.fjordboat = FJORD.SMALL_ENTRY;   // the fjord boat (fjordboat.js): the same, double-ended and clinker built
const smallLines = (L) => ({ Z: L.Z, B: L.B, S: L.S, K: L.K, P: L.P, stern: L.Z[0], bow: L.Z[L.Z.length - 1], bul: L.bul, map: null, k: 1, dk: 1 });

// The deck crew.js walks on. Dinghy: the floorboards between the stern sheets and the centre thwart. Skiff: the after deck,
// down into the well, up onto the foredeck; right aft, the top of the poling platform.
function smallDeck(G) {
  if (G.small === 'outrigger') return OUTRIG.deck(G);
  if (G.small === 'fjordboat') return FJORD.deck(G, { sheerAt, beamAt, halfBreadth });   // (her lines are in use: her tholes and rudder are placed from them)
  if (G.small === 'dinghy') { const S = SMALL.dinghy; return { Z: [-3.3, 0.2], Y: [S.floor, S.floor], W: [0.3, 0.3], zmin: -1.85, zmax: -1.55, boxes: [], bench: false }; }
  const S = SMALL.skiff, P = S.plat, a = +deckHeight(-2.5).toFixed(3), f = +deckHeight(1.6).toFixed(3);
  return { Z: [-3.3, P.z1 - 0.1, P.z1 + 0.02, S.wellAft - 0.02, S.wellAft + 0.1, S.wellFwd - 0.1, S.wellFwd + 0.02, 1.8, 2.4, 2.7], Y: [P.y, P.y, a, a, S.sole, S.sole, f, f, f + 0.03, f + 0.05],
    W: [P.w, P.w, 0.8, 0.84, S.wellW, S.wellW, 0.7, 0.5, 0.24, 0.05], zmin: P.z0 + 0.12, zmax: 2.0, boxes: [{ x: 0.16, z0: G.masts[0].z - 0.16, z1: G.masts[0].z + 0.16 }], bench: false };
}
export const RIG = [
  { tier: 0, L: 7.0, beamK: 1, partK: 0.8, masts: [{ z: MAST_Z, y: BOOM_Y, s: 1, sy: 1, name: 'Mainsail' }], heads: ['Jib'], sprit: 0.5, houses: [{ z0: -0.45, z1: 1.5, w: 0.63, h: 0.57 }] },
  { tier: 1, gearK: 0.88, L: 9.4, beamK: 1.25, bul: 0.14, rise: 0.2, keelK: 1.25, sprit: 1.9,
    fenderAft: -0.85,   // (her raised sheer, hulls.js SHAPES, hangs the fenders higher: the one at -1.25 met the helm pair's looms, tests/row/clear.mjs)
    masts: [{ z: 2.6, y: 2.18, s: 1.28, sy: 1.28, name: 'Mainsail' }], craneDrop: 0.03, heads: ['Staysail', 'Jib'],   // (the boom was at 2.15: 3 cm higher clears the seated helmsman's head at reef 3; the crane stays where it was)
    houses: [{ z0: -0.45, z1: 2.15, w: 0.8, h: 0.6, door: true, ports: [0.1, 0.95, 1.7] }, { z0: 3.55, z1: 4.15, w: 0.34, h: 0.1, low: true }] },
  { tier: 2, L: 13.0, beamK: 1.5, bul: 0.28, rise: 0.38, keelK: 1.5, sprit: 2.6,
    masts: [{ z: 2.0, y: 2.4, s: 1.45, sy: 1.6, name: 'Mainsail' }, { z: 6.3, y: 2.5, s: 1.12, sy: 1.42, name: 'Foresail' }], heads: ['Staysail', 'Jib'],
    houses: [{ z0: -0.45, z1: 1.55, w: 0.95, h: 0.62, door: true, ports: [0.0, 0.75] }, { z0: 3.1, z1: 5.3, w: 0.8, h: 0.28, low: true }, { z0: 7.0, z1: 7.65, w: 0.36, h: 0.1, low: true }] },
  // The classic three-master, 14.6 m (48 ft) on deck: a gaff rig on raked masts with fidded topmasts, a long bowsprit,
  // a doghouse over the companionway and a deckhouse with brass portholes. gaff: true selects the gaff rig below (see
  // "Gaff rig"): a mast is then { z, y gooseneck, boom, luff, gaff (lengths, m), gam (the gaff's angle from the mast, rad),
  // hounds, h (heights of the hounds and the truck above the gooseneck, m), rake (rad, aft), r (radius at the deck) }.
  // shape: per hull station, B multiplies the half beam, K is added to the keel line (a finer, longer bow).
  { tier: 3, L: 14.6, beamK: 1.66, bul: 0.34, rise: 0.52, keelK: 1.7, sprit: 3.5, gaff: true,
    shape: { B: [0.9, 0.97, 1, 1, 0.985, 0.94, 0.86, 1], K: [0.1, 0.04, 0, 0, 0, 0.1, 0.3, 0.05] },
    // draw: each sail cut fuller than the numbers she was tuned on (a longer gaff peaked lower, so the leech comes near the next
    // mast) and a topsail over every topmast; drawn only, the sail plan reads the area of the cut above (see "draw" below)
    masts: [{ z: 1.35, y: 2.5, boom: 4.1, luff: 5.2, gaff: 2.7, gam: 0.7, hounds: 6.5, h: 10.4, rake: 0.115, r: 0.1, name: 'Mizzen', draw: { gaff: 3.25, gam: 0.92, topsail: { tack: 0.1 } } },
      { z: 5.0, y: 2.55, boom: 3.25, luff: 5.6, gaff: 2.35, gam: 0.84, hounds: 7.0, h: 11.6, rake: 0.09, r: 0.115, name: 'Mainsail', draw: { gaff: 3.0, gam: 1.02, topsail: { tack: 0.1, drop: 0.6, off: 0.05 } } },
      { z: 8.5, y: 2.6, boom: 3.0, luff: 5.3, gaff: 2.15, gam: 0.84, hounds: 6.6, h: 10.8, rake: 0.065, r: 0.105, name: 'Foresail', draw: { gaff: 2.8, gam: 1.0, topsail: { tack: 0.1, drop: 0.6, off: 0.05, clew: 0.85 } } }],
    heads: ['Staysail', 'Jib', 'Flying jib'], hullPorts: [0.2, 2.4, 3.8, 5.9, 7.6],
    // cabin: the house the walk-in cabin is under (cabins.js): the saloon under the deckhouse, down its own companionway
    // (the doghouse aft is the shelter by the helm: no door, a pane in its aft face). flueZ: where the cabin stove's pipe comes up through its roof.
    cabin: 1, houses: [{ z0: -0.45, z1: 1.0, w: 1.0, h: 0.9, dog: true }, { z0: 2.3, z1: 4.6, w: 0.95, h: 0.6, ports: [2.75, 3.45, 4.15], roofDark: true, sky: 3.95, door: true, flueZ: 4.36 },
      { z0: 7.15, z1: 7.85, w: 0.5, h: 0.12, low: true }] },
  // The small boats (see "The small boats" below): their own lines, open hulls, unstayed masts. `parts`: the upgrades that fit.
  { tier: 4, small: 'dinghy', L: 3.5, beamK: 0.6, sprit: 0, heads: [], houses: [], clear: 'free', lantern: [-0.38, 0.93, -3.12], compass: [0.34, 0.33, -1.12, 0.03, 0.7],
    masts: [{ z: -0.4, y: 1.5, s: 0.62, sy: 0.42, top: 3.5, name: 'Lug sail' }], locks: SMALL.dinghy.locks, parts: ['keel', 'rudder', 'copper', 'winch', 'rods', 'lights'] },
  { tier: 5, small: 'skiff', L: 6.0, beamK: 0.8, sprit: 0, heads: [], houses: [], clear: 'free', lantern: [-0.74, 1.02, -3.0], compass: [0.53, 0.43, 1.1, 0.04, 0.85],
    masts: [{ z: 0.8, y: 1.7, s: 0.64, sy: 0.62, name: 'Mainsail' }], locks: SMALL.skiff.locks, parts: ['keel', 'rudder', 'copper', 'winch', 'rods', 'lights', 'signal', 'sonar', 'livewell', 'icebox'] },
  // The fishing smack, 12.2 m (40 ft) on deck: a gaff cutter built to work. One tall raked mast with a topmast, a gaff mainsail with a
  // jackyard topsail over it (topsail: how far above the iron cap its tack sits, see topsailPts), a staysail and a jib on a long bowsprit, a deep
  // beamy hull with a straight stem and a high bulwark, a fish hold under the big hatch amidships. like: the tier whose size tables
  // (name plate, ensign, grill and smoker, rod holders) her fittings follow: the classic three-master's, the nearest hull.
  { tier: 6, L: 12.2, beamK: 1.6, bul: 0.38, rise: 0.5, keelK: 1.62, sprit: 3.4, gaff: true, smack: true, like: 3, headFoot: [0, 1], bowLamp: 0.24, noBurgee: true,
    shape: { B: [0.92, 0.98, 1, 1, 1, 0.98, 0.97, 1.0], K: [0.08, 0.02, 0, 0, 0, 0, -0.2, 0.02] },
    masts: [{ z: 4.2, y: 2.5, boom: 5.3, luff: 5.5, gaff: 3.4, gam: 0.8, hounds: 7.0, h: 11.4, rake: 0.05, r: 0.13, name: 'Mainsail',
      topsail: { tack: 0.1 }, draw: { gaff: 3.9, gam: 0.96 } }],   // (draw: a fuller cut, drawn only)
    heads: ['Staysail', 'Jib'], hullPorts: [],
    cabin: 0, houses: [{ z0: -0.45, z1: 1.3, w: 0.95, h: 0.62, dog: true, door: true }, { z0: 1.8, z1: 3.5, w: 0.7, h: 0.34, low: true }, { z0: 5.6, z1: 6.7, w: 0.56, h: 0.26, low: true }] },
  // The pearl lugger, 10 m on deck: a dive boat. A low, wide, shallow hull with little sheer, two stout pole masts (pole: no topmast)
  // each setting a standing lug (lug: the share of the yard that lies ahead of the mast; the sail hangs to port of it), a jib on a short
  // bowsprit, a low cabin trunk between the masts, and her diving gear (fleet.js buildLuggerGear): a platform that folds down to the water
  // on each side, the divers' air pump, a helmet, shell baskets, an anchor catted at the bow ready to let go. Period-correct: no engine.
  { tier: 7, gearK: 0.9, rollerX: 0.24, L: 10.0, beamK: 1.42, bul: 0.16, rise: 0.14, keelK: 0.75, sprit: 1.8, gaff: true, lugger: true, like: 1, headFoot: [1], headTop: 0.84, bowLamp: 0.5, noBurgee: true, deckLooks: { awning: false },   // (her mizzen's lowered yard lies where an awning would spread)
    shape: { B: [0.96, 1.0, 1.02, 1.02, 1.05, 1.14, 1.22, 1.0], K: [0.05, 0.02, 0, 0, 0, 0, -0.1, 0] }, fenders: [-1.25, 0.55, 3.1], boxes: [{ x: 0.78, z0: 0.12, z1: 0.68 }],   // (boxes: the shell baskets abreast of the mizzen, for crew.js)
    masts: [{ z: 0.45, y: 2.45, boom: 2.7, luff: 3.0, gaff: 3.2, gam: 0.42, lug: 0.2, pole: true, pen: 'ensign', hounds: 3.72, h: 4.4, rake: 0.07, r: 0.1, name: 'Mizzen' },
      { z: 4.0, y: 2.4, boom: 3.15, luff: 3.6, gaff: 4.2, gam: 0.42, lug: 0.2, pole: true, pen: 'pennant', hounds: 4.52, h: 5.85, rake: 0.04, r: 0.115, name: 'Mainsail' }],   // (pen: a staff at the yard's peak for a flag: the ensign on the mizzen, the pennant on the main)
    heads: ['Jib'], hullPorts: [],
    cabin: 0, houses: [{ z0: 0.8, z1: 3.3, w: 0.85, h: 0.48, door: true, ports: [1.4, 2.05, 2.7], sky: 2.58, flueZ: 1.92 }],   // (flueZ: between the air pump and the skylight, the flue from her galley stove comes aft to it: cabins.js)
    // (no crow's nest: the yards are hoisted to the mastheads. ring, bell: the life ring and the bell on her low house's aft face. post: her rudder post, m)
    parts: ['keel', 'rudder', 'copper', 'winch', 'vane', 'rods', 'platform', 'crane', 'lights', 'signal', 'bunk', 'sonar', 'livewell', 'icebox'], ring: [0.6, 0.27, 0.805], bell: [-0.45, 0.33, 0.81], post: 0.75 },
  // The catamaran, 12 m: two fine hulls 4.7 m apart under one flat deck, a bridge deck with the cockpit and a low house, a
  // trampoline forward of it to the crossbeam between the bows, one tall mast. cat: true: fleet.js draws her hulls and deck
  // (her lines here are the envelope of both hulls: fleet.js catLines) and hangs a rudder on each hull. beamK: her waterline's
  // half width for the sea's ride (shipyard.js). stem: where the forestay comes down; roller: the anchor's; plateY: her name's height.
  { tier: 8, L: 12.0, beamK: 2.4, bul: 0.02, rise: 0, keelK: 0.8, sprit: 0, cat: true, landOnDeck: true, like: 2, wheel: { r: 0.4 },   // (steered standing at a pedestal wheel: helmseats.js)
    masts: [{ z: 3.0, y: 2.87, s: 1.4, sy: 1.6, name: 'Mainsail', chain: { x: 1.775, y: 1.07 } }], heads: ['Jib'],   // (chain: the shrouds' feet on the hulls' inner rails)
    houses: [{ z0: -0.45, z1: 2.45, w: 1.15, h: 0.9, door: true, doorH: 0.78, varnish: true, sky: 1.55, ports: [0.15, 0.95, 1.75] }],   // (a low pod on the platform the helmsman sees over, windows in its fore face (fleet.js); h: sitting headroom in her saloon, cabins.js; doorH: its door comes down to the deck)
    stem: [0, 1.53, 7.75], roller: [0.16, 1.6, 7.95], plateY: 0.5, backX: 2.02, rods: [0.1, 0.5], lampZ: 7.95, under: 2.23, tankIn: 1.07, headGap: 0.8, grillX: -1.56, lantern: [-1.9, 1.82, -2.92],   // (grillX: her grill on the starboard length of the stern rail, clear of the way down to the platform; backX: the backstay's feet, on the hulls' inner edges; rods: the rod holders on the stern rail, either side of a rudder's tiller; lampZ: the bow lantern, on an iron ahead of the crossbeam; tankIn: her tanks stand on the platform against a hull's inner side; headGap: her jib's clew stays this far ahead of the mast; under: what hangs under a keelboat's hull hangs under her port hull)
    parts: ['rudder', 'copper', 'winch', 'vane', 'rods', 'platform', 'crane', 'lights', 'signal', 'nest', 'bunk', 'sonar', 'livewell', 'icebox'] },
  // The expedition ketch, 15 m on deck: a gaff ketch for long voyages and research (ketch.js has her numbers and her own gear).
  // KETCH.rig: her hull (a deep long keel, a counter stern, a high strong bow), a mizzen stepped through her doghouse forward
  // of the rudder post and a main forward of her deckhouse, gaff sails on both, staysail and jib on a bowsprit.
  { ...KETCH.KETCH.rig },
  // The racing yacht, 12 m (yacht.js): her lines, keel, rudder and deck gear are yacht.js's; the rig and the cockpit are this file's.
  { ...YACHT.RIG_ENTRY },
];
RIG.push({ ...JUNKS.JUNK_RIG, tier: RIG.length }); JUNKS.setJunkTier(RIG.length - 1);   // the junk-rigged trader (junk.js)
// The brigantine, 24 m (brig.js): square sails on her foremast, a gaff main, three headsails on a bowsprit and jib-boom. Her deck
// stands G.lift higher than every other boat's (makeLines); her hull's character is hulls.js's, registered under her tier here.
RIG.push({ ...BRIGS.BRIG.rig, tier: RIG.length }); HULLS.HULLS[RIG.length - 1] = BRIGS.BRIG.hull; HULLS.SHAPES[RIG.length - 1] = BRIGS.BRIG.shape; BRIGS.setBrigTier(RIG.length - 1);
// The four-masted barque, 55 m (barque.js): three square-rigged masts and a gaff spanker on her jigger, built with the brigantine's
// machinery; her deck stands G.lift higher still.
RIG.push({ ...BARQUES.BARQUE.rig, tier: RIG.length }); HULLS.HULLS[RIG.length - 1] = BARQUES.BARQUE.hull; HULLS.SHAPES[RIG.length - 1] = BARQUES.BARQUE.shape; BARQUES.setBarqueTier(RIG.length - 1);
// The reef outrigger, 7.5 m (outrigger.js): a small open boat with a float to port and a sprit sail; her paint is hulls.js's under her tier.
RIG.push({ ...OUTRIG.RIG_ENTRY, tier: RIG.length }); HULLS.HULLS[RIG.length - 1] = OUTRIG.HULL; OUTRIG.setOutriggerTier(RIG.length - 1);
// The fjord boat, 8.5 m (fjordboat.js): a small open boat, double-ended and clinker built, one square sail on a yard, a side rudder.
RIG.push({ ...FJORD.RIG_ENTRY, tier: RIG.length }); HULLS.HULLS[RIG.length - 1] = FJORD.HULL; FJORD.setFjordTier(RIG.length - 1);
RIG.forEach((G, i) => { if (G.tier == null) G.tier = i; });   // (a boat appended without her number: her place in the list is her tier)
const TAFF = [0.56, 0.56, 0.22, 0.22, 0.56, 0.56, 0.22, 0.22, 0.22, 0.22, 0.05];
for (const G of RIG) if (TAFF[G.tier] == null) TAFF[G.tier] = G.taff ?? 0.22;
const GAFF_STEEVE = 0.03, SPRUCE = '#dcae72';   // a gaff boom stands this much above level when amidships (rad); varnished spars
// The axis of mast m (raked aft by m.rake): its z at boat height y, and the point h metres up the mast from the gooseneck.
const mastZAt = (m, y) => (m.rake ? m.z - (y - m.y) * Math.tan(m.rake) : m.z);
const mastPt = (m, h, fwd = 0) => V(0, m.y + h * Math.cos(m.rake) + fwd * Math.sin(m.rake), m.z - h * Math.sin(m.rake) + fwd * Math.cos(m.rake));
// The frame of a gaff mast: origin at the gooseneck, y up the mast, z forward square to it, in metres.
const mastFrame = (m) => new THREE.Matrix4().makeTranslation(0, m.y, m.z).multiply(new THREE.Matrix4().makeRotationX(-m.rake));
// Radius of a gaff mast h metres above its gooseneck: the lower mast tapers to the hounds, the masthead above is a little slimmer.
const gaffMastR = (m, h) => (h <= m.hounds ? lerp(m.r, m.r * 0.8, clamp((h + 1.7) / (m.hounds + 1.7), 0, 1)) : m.r * 0.76);   // taffrail height above the sheer at the stern, per tier
const COPPER = '#b8683a', LEAD = '#6d7780', CRANE = '#e8b23a';
export const SAIL_CLOTH = ['#fffaf0', '#fffdf8', '#f4f9fd', '#e9f0f5'];   // the mainsail's colour at each sail-cloth level
function makeLines(G) {
  const k = G.L / 7, n = HZ.length, Z = HZ.map((z) => STERN_Z + (z - STERN_Z) * k);
  const up = (i) => (G.bul - 0.07) + G.rise * Math.pow(sstep(0.2, 1, i / (n - 1)), 1.3);
  const sh = G.shape || {}, sB = sh.B || [], sK = sh.K || [];
  return { Z, B: HB.map((b, i) => b * G.beamK * (sB[i] ?? 1)), S: HS.map((s, i) => s + up(i) + (G.hullLift ?? G.lift ?? 0)), K: HK.map((v, i) => (v < 0 ? v * G.keelK : v + up(i)) + (sK[i] || 0)),
    stern: STERN_Z, bow: Z[n - 1], bul: G.bul, map: (z) => STERN_Z + (z - STERN_Z) / k, k, dk: Math.sqrt(k), P: sh.P, ...(G.hullSub ? { sub: G.hullSub } : {}), ...(G.plank ? { plank: G.plank } : {}) };   // dk: scale of paint bands, rails, planks (plank: a ship's own deck plank scale, else dk)
}
// The drawn shape over a keelboat's lines (hulls.js SHAPES: freeboard and sheer; the sailing keeps L0, hullMaskProfile):
// dS raises the sheer at each station (faired like the lines), the deck rises with a share of it forward of the
// cockpit (deck.from), all of it in the bows, and not at all abaft the cockpit, so the helm and the cockpit stay where they are.
// Raised decks (hulls.js SHAPES[t].raised, the barque's poop and fo'c'sle head): [{ z0, z1, h, ramp }], the deck h m higher from z0
// to z1 (either end open), each break a straight ramp of `ramp` m inside it (ship.js puts hull stations at both ends of it).
function raisedAt(R, z) {
  let y = 0;
  for (const r of R) y += r.h * Math.min(r.z0 == null ? 1 : clamp((z - r.z0) / r.ramp, 0, 1), r.z1 == null ? 1 : clamp((r.z1 - z) / r.ramp, 0, 1));
  return y;
}
const raisedBreaks = (R) => (R || []).flatMap((r) => [r.z0, r.z0 == null ? null : r.z0 + r.ramp, r.z1 == null ? null : r.z1 - r.ramp, r.z1]).filter((z) => z != null);
function shapeLines(G, L0) {
  const sh = HULLS.shapeOf(G.tier); if (!sh) return L0;
  const dS = sh.dS, d = sh.deck, L = { ...L0 };
  L.dS = (z) => fair(dS, z);   // (fair reads HL.Z: these lines' own stations)
  if (!d) L.dD = () => 0;   // (the sloop: her deck stays as she was, crew.js knows it; her bulwark grows)
  const fwd = (z) => sstep(0.55, 0.95, (z - STERN_Z) / (L0.bow - STERN_Z));   // (in the bows the deck rises with the whole of it: the bowsprit, its gear and the knee keep their places to the rail)
  if (d) L.dD = (z) => { const r = sstep(d.from, d.from + d.ramp, z); return r > 0 ? r * lerp(d.share, 1, fwd(z)) * fair(dS, z) : 0; };
  if (sh.raised) { const dD0 = L.dD; L.raised = sh.raised; L.dD = (z) => dD0(z) + raisedAt(sh.raised, z); }   // a ship's poop and fo'c'sle head (barque.js)
  if (sh.spoon) L.stem = FLEET.stemCurve(sh.spoon, L0.bow);   // (a drawn stem over the same lines)
  if (sh.subs) L.subs = sh.subs;
  if (sh.stem) L.stem = HULLS.stemProfile(sh.stem, L0.bow, L0.k, L0.K[L0.K.length - 1], L0.S[L0.S.length - 1] + dS[dS.length - 1]);
  if (sh.counter) { L.ctr = sh.counter; L.stern = STERN_Z - sh.counter.len; }   // (keelAt, beam0: the counter's lines; the mask keeps STERN_Z)
  return L;
}
// Where a bird can stand on the rail of tier G, port side (mirror x for starboard): rows of [z, x, y] in boat space, from aft to
// forward, the top of what is drawn there. The sloop and the cutter have lifelines on stanchions (the top wire, the same points
// buildBoat and the refit put it through); the keelboats with bulwarks and the small boats have the cap rail, whose top is
// at the sheer. Read by activities-view.js through boat.deck.rail (RIG[0].deck.rail for the sloop). Needs HL = G.lines.
function railTable(G) {
  const wire = !G.small && G.tier < 2, rows = [];
  if (wire && G.tier === 0) for (const z of [-3.05, -2.05, -1.0, 0.15, 1.3, 2.3, 3.05]) rows.push([z, (beamAt(z) - 0.03) * 0.985, sheerAt(z) + (z > 3 ? 0.44 : 0.56)]);
  else if (wire) for (let i = 1; i <= 8; i++) { const z = lerp(-3.05, G.bow - 0.7, i / 8); rows.push([z, (beamAt(z) - 0.03) * 0.985, wireTop(z)]); }
  else { const dk = HL.dk, z0 = G.deck.zmin, z1 = G.deck.zmax; for (let i = 0; i <= 24; i++) { const z = lerp(z0, z1, i / 24); rows.push([z, Math.max(0, beamAt(z) - 0.02 * dk), sheerAt(z) + 0.015 * dk]); } }
  return rows.map((r) => r.map((v) => +v.toFixed(3)));
}
// The top of the cap rail (the drawn sheer) along her side, rows of [z, y] from the transom to the stem: rowing.js stands the
// oarlocks on it, so the thole pins and the looms sit on the rail where a shaped hull's bulwark has grown (hulls.js SHAPES).
// Needs HL = G.lines.
function capTable(G) {
  const z0 = HL.stern, z1 = HL.bow, rows = [];
  for (let i = 0; i <= 32; i++) { const z = lerp(z0, z1, i / 32); rows.push([+z.toFixed(3), +(sheerAt(z) + 0.015 * HL.dk).toFixed(3)]); }
  return rows;
}
for (const G of RIG) {
  G.lines = G.small ? smallLines(SMALL[G.small].lines) : G.cat ? FLEET.catLines(G) : G.yacht ? YACHT.lines(G) : G.tier ? makeLines(G) : LINES0; G.bow = G.lines.bow; G.cz = G.tier ? (G.bow + STERN_Z) / 2 : 0;
  for (const m of G.masts) {
    if (G.gaff && m.square) {   // a square-rigged mast (the brigantine's fore, brig.js): no boom; its yards brace round it
      m.gaff0 = true; m.s = 1; m.sy = m.h / (MAST_TOP - BOOM_Y); m.top = m.y + m.h * Math.cos(m.rake); m.topZ = m.z - m.h * Math.sin(m.rake);
      m.area = BRIGS.squareSails(m).reduce((a, q) => a + q.area, 0) / 11.22;
    } else if (G.gaff) {   // a gaff mast: the old scale numbers are kept for the code that sizes things by them (sheets, horses, seams)
      m.gaff0 = true; m.s = m.boom / BOOM_LEN; m.sy = m.h / (MAST_TOP - BOOM_Y);
      m.top = m.y + m.h * Math.cos(m.rake); m.topZ = m.z - m.h * Math.sin(m.rake);
      // sail area in units of the sloop's mainsail (shipyard.js createSailPlan)
      const bt = m.rake + GAFF_STEEVE, ty = m.luff, pz = -m.gaff * Math.sin(m.gam), py = m.luff + m.gaff * Math.cos(m.gam), cy = m.boom * Math.sin(bt), cz = -m.boom * Math.cos(bt);
      m.area = 0.5 * (Math.abs(ty * cz) + Math.abs((py - ty) * cz - pz * (cy - ty))) / 11.22;
      if (m.junk) m.area = m.sailM2 / 11.22;   // (a battened lug: junk.js measures its cloth)
      if (m.topsail) m.area += 0.5 * (m.h - 0.35 - (m.hounds + 0.7 + 0.18 + m.topsail.tack)) * Math.abs(pz) / 11.22;   // the topsail is set and drops with the mainsail's reef: its cloth counts with the main's
      // draw: numbers that only change what is drawn (a fuller cut: a longer gaff, a lower peak; a topsail set over a bare
      // topmast). They are put in after the sailing numbers above are worked out, so she sails exactly as she was tuned.
      if (m.draw) { m.sailCut = { gaff: m.gaff, gam: m.gam, boom: m.boom }; Object.assign(m, m.draw); if (m.draw.h) { m.top = m.y + m.h * Math.cos(m.rake); m.topZ = m.z - m.h * Math.sin(m.rake); } }
    } else { if (!m.top) m.top = m.y + (MAST_TOP - BOOM_Y) * m.sy; m.topZ = m.z; }
  }
  // The deck for crew.js: stations, deck height, half width inside the rail; deck houses to walk round. top (boat-space y, m):
  // the house's roof with its hatch and trim, the masthead; camera.js keeps the on-deck lens out of them (crew.js ignores it).
  // (W, the half breadth the crew walk in, is the sailing lines' and stays as it was: shipyard.js sizes her beam from it)
  HL = G.lines; const W = G.lines.Z.map((z) => +deckEdge(z).toFixed(3));
  if (!G.small && !G.cat && !G.yacht) { G.lines0 = G.lines; G.lines = shapeLines(G, G.lines0); }
  HL = G.lines;
  const DZs = G.lines.Z.slice(); if (G.lines.raised) { for (const z of raisedBreaks(G.lines.raised)) DZs.push(z); DZs.sort((a, b) => a - b); }   // (a raised deck: its breaks in the walkers' table too)
  if (DZs.length > W.length) { const L0 = HL; HL = G.lines0 || G.lines; W.length = 0; for (const z of DZs) W.push(+deckEdge(z).toFixed(3)); HL = L0; }
  G.deck = { Z: DZs, Y: DZs.map((z) => +deckHeight(z).toFixed(3)), W,
    zmin: -2.6, zmax: +(G.bow - 0.9).toFixed(2), boxes: G.houses.map((h) => ({ x: h.w + 0.1, z0: h.z0 - 0.05, z1: h.z1 + 0.25, top: +((h.top ?? deckHeight((h.z0 + h.z1) / 2) + h.h) + 0.16).toFixed(3) })).concat(G.masts.slice(G.tier ? 0 : 1).map((m) => { const z = mastZAt(m, deckHeight(m.z)); return { x: 0.22, z0: z - 0.22, z1: z + 0.22, top: +m.top.toFixed(3) }; })).concat(G.boxes || []) };
  if (G.small) G.deck = smallDeck(G);
  if (G.cat) catDeck(G, G.deck);
  G.deck.rail = railTable(G);
  if (!G.small) G.deck.cap = capTable(G);   // (the open boats row from their own rowlocks: boat.rowGeom)
  HL = LINES0;
}
// The catamaran's walked deck (Phase 14, B2-03): the table's height is her bridge deck and trampoline; outboard of each hull's
// inner edge (hulls.X, at her sheer) you stand on that hull's own deck (hulls.Y, 0.3 m higher; crew.js deckY(z, x), a short
// ramp up onto it). Each hull's low cabin trunk is stepped up onto (trunks); the forward crossbeam's chocks are boxes (off the middle line), the crossbeam
// itself one across her bows. fleet.js FLEET.cat has the numbers; buildCatDeck draws them.
function catDeck(G, D) {
  const T = FLEET.FLEET.cat, R = T.trunk, b = T.beam;
  if (D.Z.length !== T.hullB.length) return;   // (her stations are the hulls' stations)
  D.zmax = Math.min(D.zmax, b.z - b.r - 0.22);
  D.windlass = { x: G.roller[0], z: b.z - T.windlassInset };
  // Where you sit down when you stand still with nothing in hand (crew.js seatAt). zone: [x0, x1, z0, z1] stood in; at: [x, z] of the seat (null: where
  // you stand, kept `in` from the zone's ends); f: the way you face; top: the seat's height, foot: how far what is under the feet stands over the deck; wait: s
  D.seats = [{ zone: [-0.8, 0.8, -2.65, -1.93], at: [null, -2.51], in: 0.4, f: 0, top: 0.94, foot: 0.037, wait: 2.5 }];   // the cushioned locker behind the wheel (fleet.js)
  for (const sx of [1, -1]) {
    D.seats.push({ zone: sx > 0 ? [1.18, 1.62, 3.95, 5.5] : [-1.62, -1.18, 3.95, 5.5], at: ['hull', null], in: 0.1, f: -sx * Math.PI / 2, wait: 4 });   // on a hull's inner rail with your feet on the net, over the water going by
    D.seats.push({ zone: sx > 0 ? [2.68, 3.1, 1.2, 3.75] : [-3.1, -2.68, 1.2, 3.75], at: [sx * (T.off - 0.06), null], in: 0.2, f: sx * Math.PI / 2, wait: 4 });   // on a trunk's cushions, looking out over the side
  }
  D.trampoline = { start: T.z1 + 0.05, end: b.z - b.r - 0.03, edge: T.spine / 2, sag: T.netSag };
  D.holdHatches = [-1, 1].map(side => ({ x: side * T.off, z: T.holdZ, reach: 0.72 }));
  D.hulls = { X: T.hullB.map((w) => +(T.off - w).toFixed(3)), Y: T.hullS.map((s) => +(s - T.hullBul).toFixed(3)), ramp: 0.15, landing: T.landing };
  D.swim = T.swim;   // her boarding platform, walked onto when it is fitted (partboxes.js fitDeck sets swimOn)
  D.gear = ['smoker', 'crane'];   // solid too (partboxes.js): there is room to walk round them
  D.trunks = { x: T.off, w: R.w, h: R.h, z0: R.z0, z1: R.z1, slope: 0.42 };   // each hull's low cabin trunk: walked over (partboxes.js deckAt)
  for (const sx of [1, -1]) {
    D.boxes.push({ cx: sx * T.off, hx: 0.17 + 0.1, z0: b.z - 0.12 - 0.1, z1: b.z + 0.12 + 0.1, top: +(b.y + b.r + 0.1).toFixed(3) });
  }
  D.boxes.push({ x: T.off, z0: +(b.z - b.r - 0.1).toFixed(3), z1: +(b.z + b.r + 0.1).toFixed(3), top: +(b.y + b.r + 0.1).toFixed(3) });
}
// What fleet.js builds with: this file's own helpers (the hull functions read the lines in use, HL).
const KIT = { hang, movingPart, rudderBlade: HULLS.buildRudderBlade, MAST_Z, MAST_TOP, BOOM_Y, BOOM_LEN, SAIL_ROWS, SAIL_COLS, makeRopes, sailNormals, V, C, makeBatch, hullFlag, deckHeight, deckEdge, beamAt, sheerAt, keelAt, halfBreadth, mastPt, mastZAt, gaffMastR, SPRUCE, ROLLER, TAFF, horseZ, mastR,
  buildHouse: (B, h, glass, i) => buildHouse(B, h, glass, i), lanternAt: (G) => lanternAt(G), boomCeiling: (G, x, z) => boomCeiling(G, x, z), STERN_Z,
  get dk() { return HL.dk; }, get plank() { return HL.plank || HL.dk; }, get bul() { return HL.bul; }, get stern() { return HL.stern; }, transomZ: (y) => transomZ(y), stem: (p) => (HL.stem ? HL.stem(p) : p), spritAt: (G, z) => spritAt(G, z), gaffPlan: (G) => gaffPlan(G), roofTop: (G, z) => roofTop(G, z), houseTop: (G, z) => houseTop(G, z) };
const unitMatrix = (m) => new THREE.Matrix4().makeTranslation(0, m.y, m.z).multiply(new THREE.Matrix4().makeScale(m.s, m.sy, m.s)).multiply(new THREE.Matrix4().makeTranslation(0, -BOOM_Y, -MAST_Z));
// The top of the crown of the roof over z (the deck where there is no house).
const fifeZ = (m) => mastZAt(m, deckHeight(m.z)) + 0.45 * m.s + (m.square ? m.square.fife ?? 0.3 : 0);   // the fife rail before a mast on the open deck (square.fife: the barque's, clear of her masts' wide partners)
const roofTop = (G, z) => { for (const h of G.houses) if (z > h.z0 && z < h.z1) return deckHeight((h.z0 + h.z1) / 2) + h.h + 0.02 + (h.low ? 0.03 : 0.065); return deckHeight(z); };
const houseTop = (G, z) => { let y = deckHeight(z); for (const h of G.houses) if (z > h.z0 && z < h.z1) y = Math.max(y, deckHeight((h.z0 + h.z1) / 2) + h.h + 0.06); return y; };

// Where the headsails live: each on its own stay from the stem or the bowsprit to the foremast. Returns
// [{ name, foot: V, top: V (the stay), A tack, B head, R foot length, cy clew above the tack }] from aft.
function headPlan(G) {
  const f = G.masts[G.masts.length - 1], M = unitMatrix(f), n = G.heads.length;
  const hounds = V(0, 7.6, MAST_Z).applyMatrix4(M), top = V(0, MAST_TOP - 0.05, MAST_Z).applyMatrix4(M);
  const stem = G.stem ? V(...G.stem) : V(0, sheerAt(G.bow - 0.12) + 0.1, G.bow - 0.12), end = V(0, stem.y + 0.3 + 0.07 * G.sprit, G.bow + G.sprit - 0.08);
  const out = [], gp = G.gaff ? gaffPlan(G)[G.masts.length - 1] : null;
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : k / (n - 1), foot = stem.clone().lerp(end, G.gaff ? (G.headFoot || [0, 0.56, 1])[k] : u);
    // gaff rig: to the fore end of the trestle trees under the topmast's heel, to the cap, and to the topmast head (headAt: the
    // barque's own heights up her foremast, each stay clear above a yard)
    const head = G.headAt && gp ? mastPt(f, G.headAt[k], gp.zT) : gp && f.pole ? mastPt(f, f.h - 0.14, gp.zT) : gp ? [mastPt(f, f.hounds - 0.27, gp.zT), mastPt(f, gp.cap + 0.1, gp.zT + f.r * 0.5), mastPt(f, f.h - 0.35, gp.zT + f.r * 0.3)][k]
      : n === 3 ? [V(0, lerp(f.y, hounds.y, 0.82), f.z), hounds, top][k] : k === 0 ? hounds.clone() : hounds.clone().lerp(top, 0.7);
    if (!gp) head.z = f.z + mastR(f, head.y) - 0.005;   // made fast on the fore side of the mast
    const A = foot.clone().lerp(head, 0.035), B = foot.clone().lerp(head, G.headTop ?? 0.93);   // (headTop: the lugger's jib is hoisted short of her masthead, its leech clear of the main yard's fore end)
    const R = G.headR ? G.headR[k] : k === 0 ? A.z - f.z - (gp ? 0.8 : G.headGap ?? 0.45) : Math.min(A.z - f.z - 0.6, (A.z - out[k - 1].A.z) + 0.6 * out[k - 1].R);   // (headR: the brigantine's, short of her braced course)
    out.push({ name: G.heads[k], foot, top: head, A, B, R, cy: 0.45 + 0.3 * k });
  }
  return out;
}
// Where a headsail's sheet comes to the deck on tier `tier`: the lead block, in boat space, on the side the sail is sheeted to
// (x is the magnitude: mirror it for the other side): 0.9 m aft of the clew with the sheet at angle `phi`, at the deck edge. With
// phi 0.5 it is where the lead car stands on its track (sheetLeads), the block the sheet drawExtraRig draws runs through. crew.js puts the hands of a player trimming the headsails there.
const _lead = new Map();
const CAP_MAX_SMALL = { dinghy: 0.12, skiff: 0.16, outrigger: 0.03, fjordboat: 0.03 };   // (the outrigger's narrow hull: he hardly moves off her centre line; the fjord boat: he stays in reach of the tiller on her starboard quarter)
// The depth sounder of the keelboats, on the starboard coaming. It stands forward of the helmsman: aft of the winches he
// sits with a thigh against the coaming and leans out over it to windward as she heels (ocean.js capX and the lean), so a
// screen beside him is in his way. Its place is the gap between the sheet winches (z -0.95) and the best winches' second
// pair (z -1.52), its face turned inboard. Where a mainsheet horse crosses the cockpit in that gap (the cutter and the
// schooner), it stands aft of the horse instead, its face turned aft to the helm, across the coaming's inboard edge
// (the mainsheet comes down to the horse from forward, clear of it).
// sonarAt(G) returns { aft, box(B, w, h, d, col, lx, ly, ln), glass(ly, ln) }: a box in the sounder's own frame, lx across
// the screen, ly up from the coaming top, ln out of its face (w, h, d the same way), and a lit screen there.
// A sheet horse over a sliding hatch: the bar stands on two legs, clear of the hatch as it slides (it was sunk in the hatch, and the sheet ran down into it).
function horseBridge(B, y, z, foot, w = 0.4) {
  B.box(2 * w + 0.04, 0.04, 0.06, C.metal, 0, y, z);
  for (const sx of [1, -1]) { B.box(0.04, y - foot, 0.05, C.metal, sx * w, (y + foot) / 2, z); B.box(0.08, 0.014, 0.1, C.metal, sx * w, foot + 0.004, z); }
}
function horseZ(m) { if (m.horseZ != null) return m.horseZ;   // (a junk sail's sheet comes down from its leech: junk.js)
  const z = m.z - 2.05 * m.s; return z < -0.45 && Math.abs(z + 0.95) < 0.25 ? -1.25 : z; }   // the mainsheet horse under each boom (buildDeck)
function sonarAt(G) {
  const aft = !G.small && G.masts.some((m) => Math.abs(horseZ(m) + 1.265) < 0.3), X = aft ? -0.585 : -0.71, Z = aft ? -1.33 : -1.265, Y = 0.84 + (G.lift || 0);
  return { aft,
    box: (B, w, h, d, col, lx, ly, ln) => (aft ? B.box(w, h, d, col, X + lx, Y + ly, Z - ln) : B.box(d, h, w, col, X + ln, Y + ly, Z + lx)),
    glass: (ly, ln) => (aft ? [X, Y + ly, Z - ln, 13] : [X + ln, Y + ly, Z, 12]),
  };
}
export function headSheetLead(tier, k = 0, phi = 0.5) {
  const key = tier + ':' + k + ':' + phi; let r = _lead.get(key); if (r) return r;
  const G = RIG[tier]; if (!G || !G.heads.length) return null;
  const kk = Math.min(k, G.heads.length - 1), hp = headPlan(G)[kk];
  // On the side deck, where it is still wide (85% of its widest), and an outer sail's lead aft of the one inside it.
  const d = G.deck, wMax = Math.max(...d.W); let zMax = d.Z[0];
  for (let i = 0; i < d.Z.length; i++) if (d.W[i] >= 0.85 * wMax) zMax = d.Z[i];
  for (let i = 1; i < d.Z.length; i++) if (d.Z[i - 1] >= zMax && d.W[i] < 0.85 * wMax) { zMax = lerp(d.Z[i - 1], d.Z[i], (d.W[i - 1] - 0.85 * wMax) / (d.W[i - 1] - d.W[i])); break; }
  let zl = Math.min(hp.A.z - hp.R * Math.cos(phi) - 0.9, zMax);
  if (kk > 0) zl = Math.min(zl, headSheetLead(tier, kk - 1, phi).z - 0.6);
  r = { x: Math.max(0.5, widthAt(G, zl) - 0.2), y: deckAt(G, zl) + 0.12, z: zl }; _lead.set(key, r); return r;
}
// Radius of mast m (a RIG mast) at boat height y.
function mastR(m, y) { if (m.gaff0) return gaffMastR(m, (y - m.y) / Math.cos(m.rake)); const yu = BOOM_Y + (y - m.y) / m.sy; return lerp(0.088, 0.048, clamp((yu - 0.62) / (MAST_TOP - 0.62), 0, 1)) * m.s; }
// Where a mast's shrouds come down, in the mast unit's own (sloop) frame. Each shroud is the sloop's own shroud line in
// that frame, carried on down to where it meets this hull: the deck (an inboard chainplate), the cap rail, or a channel
// outboard of the hull where the line passes outside it. The mainsail clearance that ocean.js works out from the sloop's
// rig (rigLines) in the unit frame is then exactly right for every mast. Returns { chain, chainAft: [V starboard, V port],
// channels: [[z, x]] (boat frame) }.
function unitChains(m) {
  const save = HL; HL = LINES0; const sides = rigPoints().sides; HL = save;
  const dk = HL.dk, out = { chain: [], chainAft: [], channels: [] }, P = V(0, 0, 0);
  for (const sd of sides) for (const [T, S, key] of [[sd.tip, sd.chain, 'chain'], [sd.lowerTop, sd.chainAft, 'chainAft']]) {
    let foot = null;
    for (let u = 0.5; u < 4 && !foot; u += 0.004) {
      P.copy(T).lerp(S, u);
      const wy = m.y + (P.y - BOOM_Y) * m.sy, wz = m.z + (P.z - MAST_Z) * m.s, wx = Math.abs(P.x) * m.s;
      const ground = wx < deckEdge(wz) - 0.02 ? deckHeight(wz) : wx < beamAt(wz) + 0.02 ? sheerAt(wz) + 0.015 * dk : sheerAt(wz) - 0.12 * dk;
      if (wy <= ground) { foot = P.clone(); if (wx >= beamAt(wz) + 0.02) out.channels.push([wz, wx]); }
    }
    if (m.chain) foot = V(Math.sign(P.x) * m.chain.x / m.s, BOOM_Y + (m.chain.y - m.y) / m.sy, S.z);   // (a wide boat's: her shrouds stand on a rail of their own, clear of the way along the deck)
    out[key].push(foot || S.clone());
  }
  return out;
}
// The booms sweep the deck: nothing at (x, z) may stand higher than this (Infinity where no boom reaches).
function boomCeiling(G, x, z) {
  let c = Infinity;
  for (const m of G.masts) if (!m.square && Math.hypot(x, z - m.z) < BOOM_LEN * m.s + 0.6) c = Math.min(c, m.y - 0.06 * m.s - 0.3);   // (a square mast's yards swing high overhead)
  return c;
}

// One mast unit in the sloop's frame (use under B.xform(unitMatrix(m))): mast, masthead, hounds and gooseneck bands,
// spreaders, shrouds with deadeyes at their feet. Wires keep the sloop's look in pixels: radius times HL.dk / m.s.
function buildMastUnit(B, staff, i, m, D = null, G = null) { return drain(buildMastUnitSteps(B, staff, i, m, D, G)); }
function* buildMastUnitSteps(B, staff, i, m, D = null, G = null) {
  const w = Math.min(1, HL.dk / m.s);   // wires: ocean.js's sail clearance allows for the sloop's radius in the unit frame
  if (DUE()) yield;
  B.tag('mast' + i); B.rod(V(0, 0.62, MAST_Z), V(0, MAST_TOP, MAST_Z), 0.088, 0.048, C.spar, 8, true);
  B.geo(new THREE.CylinderGeometry(0.07, 0.055, 0.1, 8), C.metal, B.at(0, MAST_TOP + 0.04, MAST_Z));
  if (DUE()) yield;
  if (staff) B.rod(V(0, MAST_TOP + 0.05, MAST_Z), V(0, MAST_TOP + 0.88, MAST_Z), 0.014, 0.01, C.metal, 4);
  B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 8), C.metal, B.at(0, BOOM_Y, MAST_Z));
  B.geo(new THREE.CylinderGeometry(0.068, 0.068, 0.06, 8), C.metal, B.at(0, 7.6, MAST_Z));   // hounds band, where the stays meet
  const { hounds, sides } = rigPoints(), feet = unitChains(m);
  if (DUE()) yield;
  B.tag('shrouds' + i);
  sides.forEach(({ root, tip, lowerTop }, k) => {
    const chain = feet.chain[k], chainAft = feet.chainAft[k];
    B.rod(root, tip, 0.03, 0.018, C.spar, 5, true);
    B.rod(hounds, tip, 0.011 * w, 0.011 * w, C.wire, 4); B.rod(tip, chain, 0.011 * w, 0.011 * w, C.wire, 4);
    B.rod(lowerTop, chainAft, 0.01 * w, 0.01 * w, C.wire, 4);
    for (const c of [chain, chainAft]) {   // a deadeye and lanyard at each foot, standing on the rail or the channel
      const d = tip.clone().sub(c).normalize(), up = c.clone().addScaledVector(d, 0.26 / m.sy);
      B.rod(c, up, 0.026 * w, 0.026 * w, C.dark, 5, true);
      if (m.chain) B.box(0.012 / m.s, 0.3 / m.sy, 0.05 / m.s, C.metal, c.x - Math.sign(c.x) * 0.02, c.y - 0.12 / m.sy, c.z);   // its chain plate, down the hull's inner side
    }
  });
  if (DUE()) yield;
  B.tag('mast' + i); bermudaFittings(B, sides);
  if (DUE()) yield;
  if (D && G) {   // halyard falls, cleats and coils (near only), the cleats a hand's height over the deck or roof at the mast
    const yu = Math.min(BOOM_Y - 0.4, BOOM_Y + (houseTop(G, m.z) + RIGS.RIGGING.cleatUp - m.y) / m.sy);
    D.xform(unitMatrix(m)); D.tag('mast' + i); RIGS.bermudaRunning(D, KIT, yu, w); D.xform(null);
  }
}

// A deck house or hatch: sides that lean in, a crowned roof with a wooden edge; portholes go to the glass list.
// Every house but the catamaran's and the junk's (legacy: their own agents' boats) is built by deckhouse.js; busy: z
// positions on its roof that other gear uses (deckhouse.js keeps its skylight clear of them).
function buildHouse(B, h, glass, i = 0, legacy = true, busy = [], panes = 2) {
  if (!legacy) return buildDeckhouse(B, h, glass, i, KIT, h.flueZ != null ? busy.concat(h.flueZ) : busy, panes);
  B.tag('house' + i);
  const dy = deckHeight, { z0, z1, w: wb } = h, wt = h.low ? wb * 0.97 : wb * 0.89, top = dy((z0 + z1) / 2) + h.h, rake = h.low ? 0 : 0.12, tw = top + 0.025;
  const wall = h.low || h.varnish ? C.trim : C.cabin, roof = h.low ? C.cabin : h.roofDark ? C.margin : C.roof || C.stripe;
  for (const sx of [1, -1]) { const n = V(sx, 0.12, 0); B.quad(V(sx * wb, dy(z0) - 0.02, z0), V(sx * wb, dy(z1) - 0.02, z1), V(sx * wt, tw, z1 - rake), V(sx * wt, tw, z0), wall, n, n, n, n); }
  const fN = V(0, 0.25, 1).normalize(), aN = V(0, 0, -1);
  B.quad(V(wb, dy(z1) - 0.02, z1), V(-wb, dy(z1) - 0.02, z1), V(-wt, tw, z1 - rake), V(wt, tw, z1 - rake), wall, fN, fN, fN, fN);
  B.quad(V(wb, dy(z0) - 0.02, z0), V(-wb, dy(z0) - 0.02, z0), V(-wt, tw, z0), V(wt, tw, z0), wall, aN, aN, aN, aN);
  const rz0 = z0 - 0.07, rz1 = z1 - rake + 0.08, rw = wt + 0.07, crown = h.low ? 0.03 : 0.065;
  const rx = [rw, rw * 0.45, -rw * 0.45, -rw], ry = [top + 0.02, top + 0.02 + crown, top + 0.02 + crown, top + 0.02];
  for (let k = 0; k < 3; k++) { const n = V(ry[k] - ry[k + 1], rx[k] - rx[k + 1], 0).normalize(); B.quad(V(rx[k], ry[k], rz0), V(rx[k], ry[k], rz1), V(rx[k + 1], ry[k + 1], rz1), V(rx[k + 1], ry[k + 1], rz0), roof, n, n, n, n); }
  for (const sx of [1, -1]) B.box(0.035, 0.05, rz1 - rz0, C.trim, sx * rw, top, (rz0 + rz1) / 2);
  B.box(rw * 2, 0.05, 0.035, C.trim, 0, top, rz0); B.box(rw * 2, 0.05, 0.035, C.trim, 0, top, rz1);
  if (h.door) {   // companionway: a door in the aft face, a sliding hatch on the roof
    const dh = h.doorH ?? (h.dog ? 0.68 : 0.44), yc = top - 0.05 - dh / 2;   // (doorH: a door down to the deck, the catamaran's saloon)
    B.box(0.5, dh, 0.03, C.trim, 0, yc, z0 - 0.012);
    B.box(0.2, dh - 0.1, 0.012, C.margin, -0.12, yc, z0 - 0.032); B.box(0.2, dh - 0.1, 0.012, C.margin, 0.12, yc, z0 - 0.032);
    B.box(0.56, 0.045, 0.62, C.trim, 0, top + 0.115, z0 + 0.3);
  }
  if (h.dog) {   // a doghouse: big panes in the sides and the fore face, in varnished frames, and a rubbing band at the foot
    const yb = dy((z0 + z1) / 2) - 0.02, yw = top - 0.25, f = (yw - yb) / (tw - yb), lean = Math.atan((wb - wt) / (tw - yb)), leanF = Math.atan(rake / (tw - yb));
    for (const sx of [1, -1]) for (const zc of [z0 + 0.4, z1 - 0.5]) {
      const x = sx * lerp(wb, wt, f);
      B.box(0.018, 0.33, 0.5, C.trim, x + sx * 0.003, yw, zc, 0, 0, sx * lean); glass.push([x + sx * 0.014, yw, zc, 6, sx * lean, 0.42, 0.25]);
    }
    for (const sx of [1, -1]) {
      const x = sx * wt * 0.5, zf = z1 - rake * f;
      B.box(wt * 0.72, 0.33, 0.018, C.trim, x, yw, zf + 0.003, -leanF, 0, 0); glass.push([x, yw, zf + 0.014, 7, -leanF, wt * 0.72 - 0.08, 0.25]);
      // no companionway (h.door unset: the three-master's doghouse is a shelter, the way below is in the deckhouse):
      // a pane in the aft face (starboard: the lifebuoy hangs to port), so it plainly reads as a window and not a door
      if (!h.door && sx < 0) { B.box(wt * 0.72, 0.33, 0.018, C.trim, x, yw, z0 - 0.003); glass.push([x, yw, z0 - 0.014, 7, 0, wt * 0.72 - 0.08, 0.25]); }   // (the bell hangs between it and the lifebuoy)
    }
  }
  if (h.sky) {   // a butterfly skylight on the roof: a varnished coaming, two lit panes, brass guard bars
    const y = top + 0.02 + crown;
    B.box(0.66, 0.11, 0.52, C.trim, 0, y + 0.03, h.sky);
    for (const sx of [1, -1]) { glass.push([sx * 0.16, y + 0.092, h.sky, 5]); for (const dz of [-0.1, 0.1]) B.rod(V(sx * 0.02, y + 0.115, h.sky + dz), V(sx * 0.31, y + 0.115, h.sky + dz), 0.006, 0.006, C.brass, 3); }
  }
  for (const z of h.ports || []) for (const sx of [1, -1]) {
    const x = sx * (lerp(wb, wt, 0.62) + 0.006), y = top - 0.21;
    B.geo(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 10), C.brass, B.at(x, y, z, 0, 0, Math.PI / 2 + sx * 0.12));
    glass.push([x + sx * 0.002, y, z, sx]);
  }
}

// Deck, cockpit and ground tackle of the larger hulls. The cockpit is the sloop's, in the sloop's place.
function buildBigFittings(B, G, glass, D) { return drain(buildBigFittingsSteps(B, G, glass, D)); }
function* buildBigFittingsSteps(B, G, glass, D) {
  const dy = deckHeight, bow = G.bow, dk = HL.dk;
  const busy = G.masts.flatMap((m) => [m.z, horseZ(m)]);
  for (let i = 0; i < G.houses.length; i++) { if (i && DUE()) yield; buildHouse(B, G.houses[i], glass, i, !!G.junk, busy, G.lugger ? 1 : 2); }   // (the lugger's chart board hangs on her house front)
  if (G.barque) for (let i = 0; i < G.houses.length; i++) { const h = G.houses[i]; if (h.low) BHOUSE.dressHatch(D, h, i, KIT); else yield* BHOUSE.dressBigHouseSteps(B, D, h, i, glass, G, KIT, () => DUE()); if (DUE()) yield; }   // (her panelling, windows, doors, hatch covers: barquehouse.js)
  const ckp = buildCockpit(B, G, KIT);   // the well and its coamings, winches (cockpits.js); the junk keeps the old tray
  if (DUE()) yield;
  if (!ckp) {
  if (DUE()) yield;
  B.tag('cockpit');
  if (DUE()) yield;
  for (const sx of [1, -1]) {
    if (DUE()) yield;
    B.box(0.07, 0.2, 2.2, C.trim, sx * 0.72, 0.74, -1.6);
    B.geo(new THREE.CylinderGeometry(0.055, 0.07, 0.12, 8), C.metal, B.at(sx * 0.72, 0.9, -0.95));
    B.box(0.16, 0.035, 0.05, C.dark, sx * 0.72, 0.975, -0.95);
  }
  B.box(1.38, 0.2, 0.07, C.trim, 0, 0.74, -2.92);
  B.box(1.37, 0.12, 0.3, C.trim, 0, 0.72, -2.55);                                  // the helm seat, from coaming to coaming
  }
  // Sheet horses: a bar for each boom's sheet, across the cockpit coamings (clear of the winches), on a house roof, or on
  // two posts on deck.
  if (DUE()) yield;
  B.tag('horse');
  if (DUE()) yield;
  for (const m of G.masts) {
    if (DUE()) yield;
    if (m.square) continue;   // (the brigantine's fore: no boom, no sheet horse)
    const z = horseZ(m);   // (clear of the winches)
    const ck = z < -0.45, onHouse = !ck && houseTop(G, z) > dy(z) + 0.05, w = ck ? 0.72 : 0.3;
    const y = ck ? 0.86 + (G.lift || 0) : onHouse ? roofTop(G, z) + 0.02 : dy(z) + 0.16;
    const hh = onHouse && G.houses.find((q) => z > q.z0 && z < q.z1), hatch = hh && hh.door && hh.slide !== false && z < hh.z0 + 0.9;   // (over the hatch or its hood)
    if (hatch) { const yb = roofTop(G, z) + 0.165; horseBridge(B, yb, z, roofTop(G, z) - 0.035); m.sheet = { y: yb + 0.065, z }; continue; }
    B.box(w * 2 + (ck ? 0.07 : 0.04), 0.04, 0.06, C.metal, 0, y, z);
    if (!ck && !onHouse) for (const sx of [1, -1]) B.box(0.04, 0.16, 0.05, C.metal, sx * w, y - 0.08, z);
    m.sheet = { y: y + 0.065, z };
  }
  // Mast partners: a collar where each mast comes through the deck or a house; a fife rail of belaying pins before each
  // mast that stands on the open deck.
  if (DUE()) yield;
  B.tag('partners'); for (const m of G.masts) { const y = houseTop(G, m.z) + 0.04, k = m.gaff0 ? m.r / 0.105 : m.s; B.geo(new THREE.CylinderGeometry(0.2 * k, 0.24 * k, 0.1, 8), C.trim, B.at(0, y, mastZAt(m, y), -(m.rake || 0), 0, 0)); }
  if (DUE()) yield;
  B.tag('fiferail');
  if (DUE()) yield;
  for (const m of G.masts) {
    if (DUE()) yield;
    const z = fifeZ(m), y0 = dy(z), h = 0.42, w = 0.34 * m.s;
    if (G.ownFife || houseTop(G, z) > y0 + 0.05 || houseTop(G, m.z) > dy(m.z) + 0.05) continue;   // (ownFife: a ship's own, barque.js)
    for (const sx of [1, -1]) { B.box(0.07, h, 0.07, C.trim, sx * w, y0 + h / 2, z); B.geo(new THREE.SphereGeometry(0.045, 6, 4), C.trim, B.at(sx * w, y0 + h + 0.05, z)); }   // turned posts
    B.box(0.06, h * 0.55, 0.06, C.trim, 0, y0 + h * 0.275, z); B.box(2 * w - 0.02, 0.04, 0.06, C.trim, 0, y0 + h * 0.55, z);   // a middle leg and a lower rail
    B.box(2 * w + 0.14, 0.05, 0.1, C.trim, 0, y0 + h, z);
    for (let k = -3; k <= 3; k++) B.rod(V(k * w * 0.28, y0 + h - 0.04, z), V(k * w * 0.28, y0 + h + 0.12, z), 0.012, 0.018, C.margin, 4, true);
  }
  // Foredeck: samson post, the windlass aft of it, bowsprit with its gammon iron, bobstay and whisker stays, anchor roller.
  const pz = bow - 1.25, sy = dy(pz), wz = pz - 0.45, wy = dy(wz);
  if (DUE()) yield;
  B.tag('samson'); B.box(0.12, 0.42, 0.12, C.trim, 0, sy + 0.2, pz); B.box(0.2, 0.05, 0.05, C.trim, 0, sy + 0.3, pz);
  if (DUE()) yield;
  if (!buildWindlass(B, G, KIT, wz, wy)) {   // (the bigger boats' barrel windlass: deckhouse.js)
  if (DUE()) yield;
  B.tag('windlass'); B.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.44, 8), C.metal, B.at(0, wy + 0.16, wz, 0, 0, Math.PI / 2));
  if (DUE()) yield;
  for (const sx of [1, -1]) B.box(0.06, 0.24, 0.18, C.trim, sx * 0.25, wy + 0.12, wz);
  }
  const tipY = sheerAt(bow - 0.12) + 0.4 + 0.07 * G.sprit;
  if (DUE()) yield;
  if (G.gaff && !G.sprit) { /* no bowsprit (the junk) */ } else if (G.brig) BRIGS.buildSprit(B, D, G, KIT); else if (G.barque) BARQUES.buildBarqueSprit(B, D, G, KIT); else if (G.gaff) buildClassicSprit(B, D, G);   // (the brigantine's bowsprit and jib-boom: brig.js)
  else if (G.yacht) YACHT.buildDeck(B, D, G, KIT, glass);   // (no bowsprit: the forestay comes to her stem head)
  else {
  if (DUE()) yield;
  B.tag('sprit'); B.rod(V(0, sy + 0.24, pz + 0.05), V(0, tipY, bow + G.sprit), 0.1, 0.055, C.spar, 6, true);
  if (DUE()) yield;
  B.tag('bobstay'); B.rod(V(0, tipY - 0.03, bow + G.sprit - 0.06), V(0, 0.3, HL.stem ? stemZ(G, 0.3) - 0.02 : bow - 0.34), 0.016 * dk, 0.016 * dk, C.wire, 4);
  if (DUE()) yield;
  B.tag('whiskers'); for (const sx of [1, -1]) B.rod(V(0, tipY - 0.02, bow + G.sprit - 0.1), V(sx * (beamAt(bow - 1.6) + 0.005), sheerAt(bow - 1.6) - 0.1, bow - 1.6), 0.012 * dk, 0.012 * dk, C.wire, 4);
  }
  if (DUE()) yield;
  B.tag('roller'); B.box(0.1, 0.08, 0.36, C.metal, ROLLER.x, ROLLER.y - 0.06, ROLLER.z - 0.12);
  // Cleats inside the bulwark, and a taffrail across the stern on two posts.
  // (a cleat is moved aft, clear of a shroud's foot on the deck)
  const shroudFeet = G.masts.filter((m) => !m.gaff0).flatMap((m) => { const f = unitChains(m); return f.chain.concat(f.chainAft).map((P) => [m.z + (P.z - MAST_Z) * m.s, Math.abs(P.x) * m.s]); });
  const cleatZ = (z) => { for (let i = 0; i < 6 && shroudFeet.some(([fz, fx]) => Math.abs(fz - z) < 0.2 && Math.abs(fx - deckEdge(z) + 0.12) < 0.12); i++) z -= 0.1; return z; };
  const cleatX = (z) => (HL.raised ? Math.min(deckEdge(z) - 0.12, Math.max(0, beamAt(z) - 0.075 * dk) - 0.1) : deckEdge(z) - 0.12);   // (a raised deck's low bulwark leans in over it)
  if (DUE()) yield;
  B.tag('cleats'); for (const z of [-2.4, bow * 0.3, bow - 2.2].map(cleatZ)) for (const sx of [1, -1]) { const x = sx * cleatX(z); B.box(0.05, 0.05, 0.05, C.dark, x, dy(z) + 0.03, z); B.box(0.04, 0.03, 0.22, C.dark, x, dy(z) + 0.065, z); }
  if (DUE()) yield;
  B.tag('rails');
  { const z = -3.05 + sternD(), y = sheerAt(z), bx = beamAt(z) * 0.985 - 0.03, th = TAFF[G.tier];   // (sternD: on a counter, at its end)
    if (G.yacht) YACHT.sternRail(B, G, KIT, z, bx);   // (a low varnished rail on her counter, under the tiller)
    else if (G.tier < 2) {   // a pipe rail on two posts
      B.rod(V(bx, y + th, z), V(-bx, y + th, z), 0.014, 0.014, C.metal, 4);
      for (const sx of [1, -1]) B.rod(V(sx * bx, y, z), V(sx * bx, y + th, z), 0.018, 0.016, C.metal, 5, true);
    } else {            // the schooners' low wooden taffrail on turned balusters, over the bulwark
      B.box(2 * bx + 0.08, 0.05 * dk, 0.09 * dk, C.trim, 0, y + th, z);
      for (let k = 0; k <= 7; k++) { const x = lerp(-bx, bx, k / 7); B.rod(V(x, y - 0.01, z), V(x, y + th - 0.02, z), 0.022, 0.03, C.trim, 5, true); }
    } }
  if (DUE()) yield;
  if (G.tier === 1) {   // the cutter still has lifelines on stanchions; the schooners have their bulwarks
    const n = 8;
    for (const sx of [1, -1]) {
      let pt = null, pm = null;
      for (let i = 0; i <= n; i++) {
        const z = i ? lerp(-3.05, bow - 0.7, i / n) : -3.05 + sternD(), x = sx * (beamAt(z) - 0.03), y = sheerAt(z), ht = wireTop(z) - y;
        const topP = V(x * 0.985, y + ht, z), midP = V(x * 0.992, y + 0.52 * ht, z);
        if (i > 0) B.rod(V(x, y, z), topP, 0.016, 0.014, C.metal, 5, true);
        if (pt) { B.rod(pt, topP, 0.009, 0.009, C.metal, 3); B.rod(pm, midP, 0.007, 0.007, C.metal, 3); }
        pt = topP; pm = midP;
      }
      B.rod(pt, V(sx * (beamAt(bow - 0.45) - 0.03), sheerAt(bow - 0.45) + 0.02, bow - 0.45), 0.009, 0.009, C.metal, 3);
    }
  }
  // Grab rails along the roofs of the deck houses, as on the sloop.
  if (DUE()) yield;
  B.tag('grabrails');
  if (DUE()) yield;
  for (const h of G.houses) if (!h.low && !h.dog && !h.ship && h.z1 - h.z0 > 1.2) {
    if (DUE()) yield;
    const top = dy((h.z0 + h.z1) / 2) + h.h, x = h.w * 0.89 * 0.62, za = h.z0 + (h.door ? 0.75 : 0.25), zb = h.z1 - 0.35;
    if (zb - za < 0.5) continue;
    for (const sx of [1, -1]) {
      B.rod(V(sx * x, top + 0.17, za), V(sx * x, top + 0.17, zb), 0.02, 0.02, C.trim, 5, true);
      for (const z of [za + 0.05, (za + zb) / 2, zb - 0.05]) B.box(0.03, 0.12, 0.05, C.trim, sx * x, top + 0.11, z);
    }
  }
  // Stern lantern pole (the lantern group sits at its head) and a life ring on the after house.
  { const [lx, ly, lz] = lanternAt(G);
    B.tag('lanternpole'); B.rod(V(lx, dy(lz) - 0.02, lz), V(lx, ly - 0.17 * lampK(G), lz), 0.035, 0.028, C.trim, 6);
    const lk = lampK(G);   // a copper lantern, eight-sided, cut to the boat
    B.geo(new THREE.CylinderGeometry(0.03 * lk, 0.13 * lk, 0.1 * lk, 8), C.brass, B.at(lx, ly + 0.185 * lk, lz)); B.geo(new THREE.SphereGeometry(0.03 * lk, 6, 4), C.brass, B.at(lx, ly + 0.25 * lk, lz));
    B.geo(new THREE.CylinderGeometry(0.115 * lk, 0.1 * lk, 0.05 * lk, 8), C.brass, B.at(lx, ly - 0.16 * lk, lz)); }
  if (DUE()) yield;
  B.tag('lifering'); for (let k = 0; k < 4; k++) B.geo(new THREE.TorusGeometry(0.17, 0.05, 6, 5, Math.PI / 2), k % 2 ? '#ffffff' : C.stripe, G.ring ? B.at(G.ring[0], dy(G.ring[2]) + G.ring[1], G.ring[2], 0, 0, k * Math.PI / 2) : B.at(G.gaff ? 0.62 : 0.36, dy(-0.45) + (G.gaff ? 0.55 : 0.36), G.gaff ? -0.495 : -0.51, 0, 0, k * Math.PI / 2));
  if (DUE()) yield;
  if (G.gaff) {   // an ensign staff at the taffrail (the ensign flies there with the sails down, at the mizzen peak under sail), portholes
    const z = -3.14 + sternD(), y = sheerAt(z) + TAFF[G.tier];
    B.tag('staff'); B.rod(V(0, y - 0.03, z), V(0, y + 1.3, z - 0.16), 0.022, 0.014, C.trim, 5, true); B.geo(new THREE.SphereGeometry(0.03, 6, 4), C.brass, B.at(0, y + 1.31, z - 0.161));
    B.tag('rails');
    buildHullPorts(B, G, glass);
  }
  buildDeckFurniture(B, D, G, KIT);   // king plank, mooring bitts, scuppers (deckhouse.js)
  // Long keel under the larger hulls.
  const kz0 = -2.4, kz1 = bow * 0.62, kd = 0.3 * G.keelK;
  if (DUE()) yield;
  B.tag('keel');
  if (DUE()) yield;
  if (HULLS.keelOf(G)) HULLS.buildLongKeel(B, G, KIT, C.bottom, hullFlag('bottom'));   // faired into the garboards (hulls.js)
  else if (!G.yacht) B.box(0.16, kd, kz1 - kz0, C.bottom, 0, keelAt((kz0 + kz1) / 2) - kd / 2 + 0.06, (kz0 + kz1) / 2);   // (the yacht's lead keel is yacht.js's)
  // Channels: planks outboard of the hull that carry the shrouds where the hull is narrower than the rig (unitChains).
  if (DUE()) yield;
  B.tag('channels');
  if (DUE()) yield;
  for (const m of G.masts) {
    if (DUE()) yield;
    const ch = unitChains(m).channels; if (!ch.length) continue;
    const zA = Math.min(...ch.map((c) => c[0])) - 0.25, zB = Math.max(...ch.map((c) => c[0])) + 0.25, xo = Math.max(...ch.map((c) => c[1])) + 0.07;
    const y = (z) => sheerAt(z) - 0.12 * dk, xi = (z) => halfBreadth(z, y(z) - 0.03) - 0.03, up = V(0, 1, 0), dn = V(0, -1, 0);
    for (const sx of [1, -1]) for (let k = 0; k < 3; k++) {
      const za = lerp(zA, zB, k / 3), zb = lerp(zA, zB, (k + 1) / 3), o = V(sx, 0, 0);
      B.quad(V(sx * xi(za), y(za), za), V(sx * xo, y(za), za), V(sx * xo, y(zb), zb), V(sx * xi(zb), y(zb), zb), C.trim, up, up, up, up);
      B.quad(V(sx * xi(za), y(za) - 0.06, za), V(sx * xo, y(za) - 0.06, za), V(sx * xo, y(zb) - 0.06, zb), V(sx * xi(zb), y(zb) - 0.06, zb), C.trim, dn, dn, dn, dn);
      B.quad(V(sx * xo, y(za) - 0.06, za), V(sx * xo, y(za), za), V(sx * xo, y(zb), zb), V(sx * xo, y(zb) - 0.06, zb), C.trim, o, o, o, o);
    }
    for (const sx of [1, -1]) for (const z of [zA, zB]) { const f = V(0, 0, z === zA ? -1 : 1); B.quad(V(sx * xi(z), y(z) - 0.06, z), V(sx * xo, y(z) - 0.06, z), V(sx * xo, y(z), z), V(sx * xi(z), y(z), z), C.trim, f, f, f, f); }
  }
}
// Small gear of the larger hulls (hidden beyond about 60 m).
// The headsail sheet leads (tiers 1 up): each headsail's sheet runs from its clew through a lead car on a short track at the
// deck edge (where headSheetLead puts it, the sail sheeted half out), then aft to a cleat. Low on the deck, so the hand who
// trims there (crew.js) stands clear of it. Returns [{ x, y, z, cz }] for drawExtraRig (x mirrored for port).
function sheetLeads(G) {
  if (!G.heads || !G.heads.length) return [];
  const tier = RIG.indexOf(G);
  return headPlan(G).map((hp, k) => {
    const L = headSheetLead(tier, k, 0.5), z = L.z, x = L.x, dAt = G.lines0 ? (q) => drawnDeck(G, q) : (q) => deckAt(G, q), d = dAt(z);   // (a shaped hull: on her drawn deck, which curves between stations)
    return { x, y: d + 0.075, z, d, cz: z - 0.62, cd: dAt(z - 0.62) };
  });
}
function buildSheetLeads(B, G) {
  B.tag('blocks');
  for (const L of sheetLeads(G)) for (const sx of [1, -1]) {
    const x = sx * L.x;
    B.box(0.035, 0.016, 0.62, C.metal, x, L.d + 0.008, L.z);                               // the track
    B.box(0.05, 0.035, 0.09, C.metal, x, L.d + 0.03, L.z);                                 // the car
    B.box(0.045, 0.06, 0.06, C.dark, x, L.y, L.z); B.geo(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 8), C.brass, B.at(x, L.y, L.z, 0, 0, Math.PI / 2));   // its block
    B.box(0.03, 0.025, 0.12, C.dark, x, L.cd + 0.0125, L.cz);                              // the cleat aft of it
  }
}
function buildBigDetails(B, G) { return drain(buildBigDetailsSteps(B, G)); }
function* buildBigDetailsSteps(B, G) {
  const dy = deckHeight, WHITE = '#f4f1ea', BLUE = '#2f5d8a', bow = G.bow;
  buildSheetLeads(B, G);
  buildCockpitDetail(B, G, KIT);
  if (DUE()) yield;
  B.tag('fenders'); for (const sx of [1, -1]) for (const z of G.fenders || [G.fenderAft ?? (G.smack ? -0.45 : -1.25), bow * 0.28, bow * 0.6]) {   // fenders (the smack's and the cutter's first are moved forward, out of the helm sweep's reach: fenderAft)
    const y = sheerAt(z) - 0.5, x = sx * (Math.max(halfBreadth(z, y), beamAt(z)) + 0.1);
    hang(B, 'fender', [sx * (beamAt(z) - 0.05), sheerAt(z) - 0.06, z], () => {
    B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8, 1, true), WHITE, B.at(x, y, z));
    B.geo(new THREE.CylinderGeometry(0.06, 0.1, 0.07, 8), BLUE, B.at(x, y + 0.245, z)); B.geo(new THREE.CylinderGeometry(0.1, 0.06, 0.07, 8), BLUE, B.at(x, y - 0.245, z));
    B.rod(V(x, y + 0.28, z), V(sx * (beamAt(z) + 0.004), sheerAt(z) - 0.02, z), 0.008, 0.008, C.rope, 3);   // made fast outside the cap rail
    });
  }
  if (DUE()) yield;
  B.tag('mastcleats'); for (const m of G.masts) {   // halyard coils and cleats at each mast, the sheet block on its horse
    // (under the foot of the boom's vang, which swings round the mast with the boom, m.y - 0.62 m.sy: buildBoom)
    const ht = houseTop(G, m.z), y = G.gaff ? ht + 0.55 : Math.max(ht + 0.25, Math.min(ht + 0.55, m.y - 0.62 * m.sy - 0.16)), r = (yy) => mastR(m, yy);
    const zc = (yy) => mastZAt(m, yy);
    B.box(0.05, 0.035, 0.14, C.dark, r(y + 0.1) + 0.015, y + 0.1, zc(y + 0.1)); B.box(0.05, 0.035, 0.14, C.dark, -r(y - 0.05) - 0.015, y - 0.05, zc(y - 0.05));
    B.geo(new THREE.TorusGeometry(0.08, 0.024, 4, 8), C.rope, B.at(r(y) + 0.05, y + 0.005, zc(y), 0, Math.PI / 2, 0));
    if (m.sheet) { B.box(0.07, 0.09, 0.06, C.dark, 0, m.sheet.y, m.sheet.z); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.075, 8), C.brass, B.at(0, m.sheet.y, m.sheet.z, 0, 0, Math.PI / 2)); }
  }
  if (DUE()) yield;
  B.tag('battens'); for (const h of G.houses) if (h.low && !h.tarp) {   // hatch battens across the crown of the cover, and a ring
    const y = dy((h.z0 + h.z1) / 2) + h.h + 0.02 + 0.03 + 0.012, rw = h.w * 0.97 + 0.07;
    for (let k = 1; k < 4; k++) B.box(rw * 0.88, 0.024, 0.05, C.margin, 0, y, lerp(h.z0, h.z1, k / 4));
    B.box(0.1, 0.024, 0.03, C.brass, 0, y, h.z0 + 0.12);
  }
  const cz = bow - 1.7, cx = -0.54, bz = bow - 2.6, bx = Math.min(0.7, deckEdge(bz) - 0.2);   // rope coils by the windlass, a bucket, the chain to the roller
  if (DUE()) yield;
  B.tag('coils');   // halyard coils hung on the pins of each fife rail (fiferail in buildBigFittings)
  if (DUE()) yield;
  for (const m of G.masts) { const z = fifeZ(m), y0 = dy(z), w = 0.34 * m.s;
    if (G.ownFife || houseTop(G, z) > y0 + 0.05 || houseTop(G, m.z) > dy(m.z) + 0.05) continue;
    for (const sx of [1, -1]) B.geo(new THREE.TorusGeometry(0.12, 0.028, 4, 10), C.rope, B.at(sx * w * 0.84, y0 + 0.42 - 0.165, z + 0.075)); }
  void cx; void cz;
  if (DUE()) yield;
  B.tag('bucket'); B.geo(new THREE.CylinderGeometry(0.1, 0.075, 0.18, 8, 1, true), C.stripe, B.at(bx, dy(bz) + 0.09, bz));
  if (DUE()) yield;
  B.tag('chain');
  { const wz = bow - 1.7, a = V(ROLLER.x, dy(wz) + 0.2, wz + 0.06), b = V(ROLLER.x, ROLLER.y - 0.03, ROLLER.z - 0.22), n = Math.ceil(a.distanceTo(b) / 0.06);
    const d = b.clone().sub(a), rx = -Math.atan2(d.y, Math.hypot(d.x, d.z));
    for (let k = 0; k <= n; k++) { const p = a.clone().lerp(b, k / n); B.box(k % 2 ? 0.02 : 0.045, k % 2 ? 0.045 : 0.02, 0.085, '#77828c', p.x, p.y, p.z, rx, 0, 0); } }
  if (DUE()) yield;
  B.tag('door'); B.geo(new THREE.CylinderGeometry(0.03, 0.05, 0.07, 6), C.brass, G.bell ? B.at(G.bell[0], dy(G.bell[2]) + G.bell[1], G.bell[2]) : B.at(G.gaff ? 0 : -0.33, dy(-0.45) + 0.5, -0.49));   // the bell by the door (the three-master's doghouse: between its aft panes)
  if (DUE()) yield;
  B.tag('cargo'); if (G.cargo) {   // deck cargo of a trading schooner: barrels and crates lashed by the main hatch
    for (const [x, z] of [[1.4, 6.6], [1.4, 7.15], [-1.4, 5.85]]) { B.geo(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 9), C.trim, B.at(x, dy(z) + 0.25, z)); B.geo(new THREE.CylinderGeometry(0.228, 0.228, 0.04, 9), C.dark, B.at(x, dy(z) + 0.38, z)); B.geo(new THREE.CylinderGeometry(0.228, 0.228, 0.04, 9), C.dark, B.at(x, dy(z) + 0.12, z)); }
    for (const [x, z, s] of [[-1.4, 7.0, 0.5], [-1.4, 7.6, 0.4], [1.45, 8.0, 0.45]]) B.box(s, s, s, C.margin, x, dy(z) + s / 2, z, 0, 0.2, 0);
  }
}

// The fishing smack's working gear (RIG[6].smack): fish pounds either side of the hold hatch, wicker baskets and a net heap on the hatches,
// a hauling davit with a rail roller on the starboard side, and a stack of pots on the port side. One tag, 'smack'. B: always drawn, D: near only.
function buildSmackGear(B, D, G) {
  const dy = deckHeight, BOARD = '#8e6b43', WICKER = '#c09a58', WICKER2 = '#a07d44', NET = '#5a4a36', COR = '#d9c79b', ROPE = C.rope;
  const tag = (n) => { B.tag('smack' + n); D.tag('smack' + n); };
  const hold = G.houses[1], fore = G.houses[2];
  // Fish pounds: boards on edge between stanchion posts, a pen each side of the hold hatch, like the shifting boards of a trawler's deck.
  tag('pounds');
  { const zA = hold.z0 - 0.1, zB = hold.z1 + 0.1, zc = (zA + zB) / 2, y0 = Math.max(dy(zA), dy(zB));
    for (const sx of [1, -1]) {
      const xi = hold.w + 0.2, xo = Math.min(deckEdge(zA), deckEdge(zB)) - 0.38, xm = (xi + xo) / 2;
      for (let r = 0; r < 2; r++) {
        const y = y0 + 0.07 + r * 0.115;
        B.box(0.03, 0.105, zB - zA, BOARD, sx * xi, y, zc); B.box(0.03, 0.105, zB - zA, BOARD, sx * xo, y, zc);
        B.box(xo - xi + 0.03, 0.105, 0.03, BOARD, sx * xm, y, zA); B.box(xo - xi + 0.03, 0.105, 0.03, BOARD, sx * xm, y, zB);
      }
      for (const x of [xi, xo]) for (const z of [zA, zB, zc]) B.box(0.06, 0.28, 0.06, C.trim, sx * x, y0 + 0.14, z);   // posts
      D.box(xo - xi - 0.1, 0.012, zB - zA - 0.1, '#6c4f31', sx * xm, y0 + 0.006, zc);                                    // the wet boards of the pen floor
    } }
  tag('baskets');
  // Baskets on the hold hatch: two stacked pairs of wicker fish baskets with rope handles, a fish tub beside.
  { const z = (hold.z0 + hold.z1) / 2, yt = roofTop(G, z);
    for (const [x, zz, h] of [[0.2, z - 0.32, 0.42], [-0.22, z - 0.28, 0.42], [0.0, z + 0.34, 0.42]]) {
      B.geo(new THREE.CylinderGeometry(0.2, 0.15, h, 9, 1, true), WICKER, B.at(x, yt + h / 2, zz));
      B.geo(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 9), WICKER2, B.at(x, yt + 0.012, zz));
      D.geo(new THREE.TorusGeometry(0.2, 0.014, 4, 12), WICKER2, D.at(x, yt + h, zz, Math.PI / 2, 0, 0));
      D.geo(new THREE.TorusGeometry(0.17, 0.012, 4, 12), WICKER2, D.at(x, yt + h * 0.55, zz, Math.PI / 2, 0, 0, 1.02, 1.02, 1));
      D.rod(V(x - 0.19, yt + h, zz), V(x - 0.04, yt + h + 0.2, zz), 0.01, 0.01, ROPE, 3); D.rod(V(x + 0.19, yt + h, zz), V(x + 0.04, yt + h + 0.2, zz), 0.01, 0.01, ROPE, 3);
      D.rod(V(x - 0.04, yt + h + 0.2, zz), V(x + 0.04, yt + h + 0.2, zz), 0.012, 0.012, ROPE, 3);
    } }
  tag('net');
  // A net heap on the forward hatch with cork floats along its head rope.
  { const z = (fore.z0 + fore.z1) / 2, yt = roofTop(G, z);
    B.geo(new THREE.SphereGeometry(0.5, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), NET, B.at(0, yt - 0.03, z, 0, 0, 0, 1.0, 0.5, 1.0));
    for (let k = 0; k < 7; k++) { const a = k * 0.9; D.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 6), COR, D.at(0.43 * Math.cos(a), yt + 0.07 + 0.02 * (k % 3), z + 0.43 * Math.sin(a), 0, 0, Math.PI / 2 + a)); } }
  tag('davit');
  // The hauling davit to starboard abreast of the forward hatch: a stout post, an arm out over the rail with a snatch block, a brace, a roller on the cap rail.
  { const sx = -1, z = fore.z0 - 0.5, x = sx * (deckEdge(z) - 0.16), y = dy(z), top = y + 1.45, xe = sx * (beamAt(z) + 0.55), ye = top + 0.15;
    B.rod(V(x, y - 0.02, z), V(x, top, z), 0.055, 0.045, C.trim, 6, true);
    B.rod(V(x, top - 0.06, z), V(xe, ye, z), 0.045, 0.034, C.trim, 6, true);
    B.rod(V(x, y + 0.55, z), V(x + sx * 0.5, top - 0.18 + (ye - top) * 0.45, z), 0.026, 0.022, C.trim, 5, true);
    B.box(0.1, 0.07, 0.14, C.metal, x, y + 0.02, z);
    D.box(0.06, 0.12, 0.05, C.dark, xe, ye - 0.1, z); D.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 8), C.brass, D.at(xe, ye - 0.1, z, 0, 0, Math.PI / 2));
    D.rod(V(xe, ye - 0.16, z), V(xe, y + 0.7, z), 0.008, 0.008, ROPE, 3); D.geo(new THREE.TorusGeometry(0.05, 0.014, 4, 8, Math.PI * 1.4), C.metal, D.at(xe, y + 0.66, z));
    const zr = z + 0.55, bs = sheerAt(zr) + 0.015 * HL.dk, bx = beamAt(zr) - 0.04;
    B.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 7), C.margin, B.at(sx * bx, bs + 0.065, zr, Math.PI / 2, 0, 0));
    for (const dz of [-0.2, 0.2]) B.box(0.05, 0.1, 0.04, C.metal, sx * bx, bs + 0.04, zr + dz); }
  tag('pots');
  // Pots: two domed wicker pots stacked on the port deck by the forward hatch, hoops and a funnel mouth.
  { const sx = 1, z = fore.z0 - 0.5, x = sx * (fore.w + 0.38), y = dy(z) - 0.02;
    for (let k = 0; k < 2; k++) {
      const yy = y + 0.27 * k + (k ? 0.02 : 0);
      B.geo(new THREE.SphereGeometry(0.3, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), WICKER2, B.at(x, yy, z, 0, 0, 0, 1, 0.8, 1.15));
      B.geo(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 9), WICKER2, B.at(x, yy, z, 0, 0, 0, 1, 1, 1.15));   // the flat base
      D.geo(new THREE.TorusGeometry(0.299, 0.014, 4, 12), C.dark, D.at(x, yy + 0.01, z, Math.PI / 2, 0, 0, 1, 1.15, 1));
      D.geo(new THREE.TorusGeometry(0.225, 0.012, 4, 12), C.dark, D.at(x, yy + 0.16, z, Math.PI / 2, 0, 0, 1, 1.15, 1));
      D.geo(new THREE.CylinderGeometry(0.07, 0.11, 0.1, 7, 1, true), C.dark, D.at(x + sx * 0.22, yy + 0.07, z, 0, 0, sx * 1.2));
    }
    D.geo(new THREE.TorusGeometry(0.09, 0.025, 4, 8), ROPE, D.at(x, y + 0.05, z + 0.4, Math.PI / 2, 0, 0)); }   // a coil of pot warp against them
}

// Upgrade parts (shipyard.js UPGRADES): each is on the boat where it does its work. up: { key: level }.
// B: the hull batch (always drawn), D: the detail batch (near only), glass: [x, y, z, kind] lit with the lantern.
// Nothing stands where a boom sweeps (boomCeiling), and the transom keeps her name in sight: the ladder hangs to port of
// it, the wind vane to starboard.
// How far forward a ship's (G.partK) livewell or ice chest may reach on her side deck: 4 cm short of the smoker's foot (galley.js
// puts it at z -0.74 on the port side deck, or at G.smoker).
const shipTankFore = (G) => (G.smoker ? G.smoker.z : -0.74) - 0.38;
// Deck gear that moves (the catamaran's windlass drum, winch handles, ice chest lid): all of it in one batch hung on the hull's, each
// part drawn about its own pivot `at` (boat space); movingMesh makes it one skinned mesh, a bone a part: one draw call.
function movingPart(B, name, at) { const M = B.moving || (B.moving = { b: makeBatch(), parts: [] }); M.parts.push({ name, at, n0: M.b.triangles * 3 }); return M.b; }
// A winch handle of hers, about the drum's middle: a chromed arm with an upright grip; it turns while the sheet runs (ocean.js).
function winchCrank(B, sx, x, y, z, grip) {
  const W = movingPart(B, sx > 0 ? 'crankL' : 'crankR', [x, y, z]);
  W.geo(new THREE.CylinderGeometry(0.03, 0.035, 0.05, 10), C.metal, W.at(0, 0, 0)); W.box(0.032, 0.022, 0.22, '#e6ecef', 0, 0.012, 0.1);
  W.geo(new THREE.CylinderGeometry(0.02, 0.023, 0.1, 9), grip, W.at(0, 0.07, 0.2)); W.geo(new THREE.SphereGeometry(0.024, 8, 5), C.dark, W.at(0, 0.125, 0.2));
}
function movingMesh(M, material) {
  const mesh = M.b.mesh(material), g = mesh.geometry, n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), P = M.parts;
  for (let i = 0, k = 0; i < n; i++) { while (k + 1 < P.length && i >= P[k + 1].n0) k++; si[i * 4] = k; sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  const sk = new THREE.SkinnedMesh(g, material), bones = P.map(() => new THREE.Bone()); sk.name = 'ship-moving'; sk.castShadow = false; sk.receiveShadow = true; sk.userData.parts = mesh.userData.parts;
  for (const b of bones) sk.add(b);
  sk.updateMatrixWorld(true); sk.bind(new THREE.Skeleton(bones)); sk.frustumCulled = false;
  const out = {}; P.forEach((p, i) => { bones[i].position.set(...p.at); out[p.name] = bones[i]; });
  return [sk, out];
}
// The catamaran's ice chest opens (E at it, cabins.js): its lid goes in a batch of its own, hinged on the outboard edge, and the ice
// with the catch on it lies under it. Returns [the lid's batch or null, and its hinge in boat space (0, 0, 0 without one)].
function iceLid(B, D, G, x, y, z, ww, dz) {
  if (!G.cat) return [null, 0, 0, 0];
  const hx = x - ww / 2, L = movingPart(B, 'lid', [hx, y, z]);
  D.tag('icebox'); D.box(ww - 0.06, 0.012, dz - 0.06, '#cfe3ea', x, y + 0.006, z);
  for (let k = 0; k < 14; k++) { const u = ((k * 0.618) % 1) - 0.5, v = ((k + 0.5) / 14) - 0.5; D.box(0.07, 0.035, 0.06, k % 3 ? '#eef6f8' : '#bcd9e4', x + u * (ww - 0.15), y + 0.018, z + v * (dz - 0.16), 0.3 * u, k * 1.3, 0.25); }   // crushed ice
  for (const [v, c, s] of [[-0.24, '#5f8aa3', 1], [0.02, '#d98a5a', -1], [0.25, '#8fa66a', 1]]) {   // the catch, laid across it
    const zz = z + v * dz; D.geo(new THREE.SphereGeometry(1, 9, 6).scale(ww * 0.27, 0.022, 0.05), c, D.at(x, y + 0.036, zz, 0, 0.12 * s, 0));
    D.geo(new THREE.ConeGeometry(0.045, 0.07, 4).scale(1, 1, 0.3).rotateX(Math.PI / 2).rotateY(s * Math.PI / 2), c, D.at(x - s * ww * 0.29, y + 0.036, zz + 0.03 * v)); }
  return [L, hx, y, z];
}
// Her livewell opens the same way, hinged outboard: running sea water in a white rim, and the fish kept in it going round (X.fish: ship.js
// shapeExtraRig turns it; drawn only while there are live fish aboard, cabins.js). len: the lid's length, from the after end.
// Returns [the lid's batch or null, its hinge (x, y, z)].
function wellLid(B, D, G, x, y, zc, ww, dz, len) {
  if (!G.cat) return [null, 0, 0, 0];
  const z = zc - dz / 2 + len / 2, F = movingPart(B, 'fish', [x, y + 0.012, z]), r = Math.min(ww, len) / 2 - 0.1;
  for (let k = 0; k < 4; k++) { const a = k * 1.62, q = r * (k % 2 ? 0.95 : 0.6), c = ['#e2a14e', '#c9d6dc', '#d9604a', '#7f9db0'][k], px = Math.cos(a) * q, pz = Math.sin(a) * q;
    F.geo(new THREE.SphereGeometry(1, 8, 5).scale(0.028, 0.009, 0.066), c, F.at(px, 0, pz, 0, -a, 0));
    F.geo(new THREE.ConeGeometry(0.026, 0.045, 4).scale(1, 1, 0.3).rotateX(Math.PI / 2), c, F.at(px + Math.sin(a) * 0.075, 0, pz - Math.cos(a) * 0.075, 0, -a, 0)); }
  const L = movingPart(B, 'well', [x + ww / 2, y + 0.022, z]);
  D.tag('livewell'); D.box(ww - 0.05, 0.01, len - 0.05, '#3fa9c9', x, y + 0.004, z); D.box(ww * 0.5, 0.004, 0.02, '#c9f0f7', x - 0.02, y + 0.01, z + len * 0.2); D.box(ww * 0.3, 0.004, 0.016, '#c9f0f7', x + 0.04, y + 0.01, z - len * 0.24);
  for (const s of [1, -1]) { D.box(0.03, 0.03, len, '#f4f1ea', x + s * (ww / 2 - 0.012), y + 0.012, z); D.box(ww, 0.03, 0.03, '#f4f1ea', x, y + 0.012, z + s * (len / 2 - 0.015)); }
  L.box(ww + 0.03, 0.035, len, '#f4f1ea', -ww / 2, 0.022, 0); L.box(ww * 0.55, 0.01, len * 0.6, '#7fd3e8', -ww / 2, 0.043, 0); L.box(0.03, 0.022, 0.12, C.metal, -ww - 0.008, 0.03, 0);   // the lid, its window, its handle inboard
  return [L, x + ww / 2, y, z];
}
// How her boarding platform goes up under way (stow.js): all of it (all), its struts from their feet on her (foot), and aft along a raked transom.
// up: how high; a boat with a counter hoists hers right up under it, clear of the sea heaped at her stern.
const liftBy = (y, z) => { const a = Math.max(y, keelAt(HL.stern)), up = HL.ctr ? clamp(a - y - 0.06, STOW.lift, 0.6) : STOW.lift, dz = Math.min(0, transomZ(Math.max(a, y + up + 0.05)) - transomZ(a)); return { dz, up, all: Object.assign(() => 1, { dz, up }), foot: Object.assign((x, yy, zz) => clamp((z + 0.45 - zz) / 0.55, 0, 1), { dz, up }) }; };
function buildUpgradeParts(B, D, G, up, glass) { return drain(buildUpgradePartsSteps(B, D, G, up, glass)); }
function* buildUpgradePartsSteps(B, D, G, up, glass) {
  const dy = deckHeight, bq = beamAt(-3.05 + sternD()), ry = sheerAt(-3.05 + sternD()) + TAFF[G.tier], M0 = unitMatrix(G.masts[0]), t = G.like ?? G.tier, dk = HL.dk;
  const pk = G.partK || 1, gk = G.gearK || pk;   // (gearK: the crane's and the signal gun's, where they differ) the deck gear's size on this boat (a ship's livewell, ice chest, crane and signal gun are cut to her: brig.js, barque.js)
  const plateK = G.plateK ?? (t ? 1 + 0.22 * t : 1), plateL = t ? -0.44 * plateK : -0.6, plateR = t ? 0.44 * plateK : 0.28;   // the name plate's ends (x)
  const vx = t >= 2 ? -(halfBreadth(HL.stern, sheerAt(HL.stern) - 0.1) - 0.1) : plateL - (t ? 0.16 : 0.14);   // the wind vane's tower: clear of the name from either quarter (and of the schooners' ensign)
  if (DUE()) yield;
  if (up.keel) { B.tag('keel'); D.tag('keel');   // ballast: a lead shoe under the keel
    if (t === 0) { B.box(0.3, 0.2, 1.0, LEAD, 0, -1.45, 0.2); B.geo(new THREE.SphereGeometry(0.16, 8, 6), LEAD, B.at(0, -1.45, 0.72, 0, 0, 0, 1, 1, 1.6)); }
    else if (G.yacht) YACHT.keelPart(B, D, G, KIT, up.keel, true);
    else { const z0 = -1.2, z1 = G.bow * 0.5, kd = 0.3 * G.keelK; B.box(0.3, 0.16, z1 - z0, LEAD, 0, keelAt((z0 + z1) / 2) - kd + 0.02, (z0 + z1) / 2); }
  }
  if (DUE()) yield;
  B.tag('winch'); D.tag('winch');
  if (DUE()) yield;
  if (up.winch) for (const sx of [1, -1]) {   // two-speed winches on the coamings
    const wl = G.lift || 0;   // a raised deck (the brigantine) lifts her coamings
    B.geo(new THREE.CylinderGeometry(0.085, 0.1, 0.17, 10), '#e6ecef', B.at(sx * 0.72, 0.925 + wl, -0.95)); B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 10), C.brass, B.at(sx * 0.72, 1.02 + wl, -0.95));
    if (G.cat) winchCrank(B, sx, sx * 0.72, 1.05, -0.95, C.stripe);
    else { D.box(0.03, 0.03, 0.26, C.stripe, sx * 0.72, 1.05 + wl, -0.84); D.geo(new THREE.SphereGeometry(0.035, 6, 4), C.dark, D.at(sx * 0.72, 1.07 + wl, -0.72)); }
  }
  // The wind vane's tower top (y0) and its brackets' heights: on a transom at the deck (under a raised sheer's bulwark); on a
  // counter's transom between the deck and its knuckle, below the bulwark (the dive platform's struts stay under them).
  const vy0 = (HL.ctr ? sheerAt(HL.stern) : deckHeight(HL.stern) + HL.bul) - 0.1, vdk = deckHeight(HL.stern);
  const vlo = Math.max(keelAt(HL.stern) + 0.08, vdk - 0.32), vyb = HL.ctr ? (vdk - 0.06 - vlo > 0.12 ? [vdk - 0.06, vlo] : [(vdk - 0.06 + vlo) / 2]) : t >= 2 ? [vy0 - 0.32, vy0 - 0.58] : [vy0 + 0.1, vy0 - 0.1];
  if (DUE()) yield;
  if (up.vane) { B.tag('vane'); D.tag('vane');   // wind vane self-steering on the transom: the plywood vane, its tower, the servo oar in the water
    const x = vx, y0 = vy0, z = transomZ(y0) - 0.16;
    B.rod(V(x, y0 - 0.3, z), V(x, y0 + 0.75, z), 0.03, 0.025, C.metal, 5, true);
    if (t >= 2) B.rod(V(x, Math.min(y0 - 0.65, vyb[vyb.length - 1] - 0.03), z), V(x, y0 - 0.3, z), 0.03, 0.03, C.metal, 5, true);   // down below the bulwark to its brackets
    for (const yb of vyb) { const xt = -Math.min(-x, halfBreadth(HL.stern, yb) - 0.04); B.rod(V(xt, yb, transomZ(yb) + 0.01), V(x, yb, z), 0.02, 0.02, C.metal, 4); }
    const vk = vaneK(G);   // (the blade cut to the sloop)
    B.box(0.02, 0.62 * vk, 0.3 * vk, '#f08a3c', x, y0 + 0.79 + 0.31 * vk, z - 0.05, 0.12, 0, 0); B.box(0.09, 0.07, 0.09, C.dark, x, y0 + 0.78, z);
    B.box(0.035, 1.0, 0.16, C.bottom, x, y0 - 0.75, z + 0.02);
  }
  if (DUE()) yield;
  if (up.platform && !G.cat) { B.tag('platform'); D.tag('platform');   // (the catamaran's is fleet.js catPlatform)  dive platform across the transom on brackets, a swim ladder to port of the name
    const lx = plateR + 0.22, w = Math.max(Math.min(bq * 1.7, 2.2), 2 * (lx + 0.22)), y = 0.16, z = transomZ(Math.max(y, keelAt(HL.stern))) - 0.305;
    const cuts = (up.vane && vx - 0.12 < -w / 2 ? [[Math.max(-w / 2, vx + 0.12), w / 2]] : up.vane ? [[-w / 2, vx - 0.12], [vx + 0.12, w / 2]] : [[-w / 2, w / 2]]).filter(([a, b]) => b - a > (up.vane ? 0.2 : 0.08));   // (a stub beyond the vane narrower than this is left out: its strut to the hull would run through the vane's oar)
    const { all, foot, dz: liftDz, up: liftUp } = liftBy(y, z);
    hang(B, 'lift', all, () => { for (const [a, b] of cuts) { B.box(b - a, 0.05, 0.62, C.deck, (a + b) / 2, y, z); B.box(b - a + (a <= -w / 2 + 1e-6 ? 0.02 : 0) + (b >= w / 2 - 1e-6 ? 0.02 : 0), 0.035, 0.05, C.trim, (a + b) / 2, y + 0.01, z - 0.31); } });
    // Brackets under each piece: a bearer fore and aft, and a strut to the transom where it is wide enough to take it.
    for (const [a, b] of cuts) for (const xb of (b - a < 0.6 ? [(a + b) / 2] : [a + 0.18, b - 0.18])) {
      hang(B, 'lift', all, () => B.box(0.05, 0.035, 0.6, C.trim, xb, y - 0.04, z));
      if (HL.ctr) {   // a counter: the strut runs up and forward to her bottom under the counter, just inside the transom
        const zq = HL.stern + 0.2; let xe = Math.sign(xb) * Math.min(Math.abs(xb), beam0(zq) * 0.8);
        let yq = keelAt(zq); while (halfBreadth(zq, yq) < Math.abs(xe) - 0.01 && yq < sheerAt(zq)) yq += 0.01;
        if (yq > deckHeight(zq) - 0.15) { yq = keelAt(zq) + 0.15; xe = Math.sign(xb) * (halfBreadth(zq, yq) - 0.02); }   // (a counter too narrow for her: in to her bottom, below the deck)
        hang(B, 'lift', foot, () => B.rod(V(xb, y - 0.05, z - 0.18), rakePoint(V(xe, yq, zq)), 0.022, 0.022, C.metal, 4));
        continue;
      }
      let yh = y - 0.32; while (halfBreadth(HL.stern, yh) < Math.abs(xb) + 0.05 && yh < y + 0.4) yh += 0.02;
      hang(B, 'lift', foot, () => B.rod(V(xb, y - 0.05, z - 0.18), V(xb, yh, transomZ(yh) + 0.015), 0.022, 0.022, C.metal, 4));
    }
    B.tag('ladder'); D.tag('ladder');
    hang(B, 'ladder', [0, y + 0.14, z - 0.29, liftUp, liftDz], () => {
    for (const sx of [1, -1]) B.rod(V(lx + sx * 0.15, y + 0.14, z - 0.29), V(lx + sx * 0.15, -0.95, z - 0.33), 0.02, 0.02, C.metal, 5, true);
    for (let k = 0; k < 4; k++) B.box(0.3, 0.03, 0.06, C.trim, lx, -0.85 + k * 0.26, z - 0.32 + 0.0045 * (k - 3)); });
    hang(B, 'lift', all, () => { for (const sx of [1, -1]) B.rod(V(lx + sx * 0.15, y + 0.14, z - 0.29), V(lx + sx * 0.15, y + 0.03, z - 0.2), 0.02, 0.02, C.metal, 5, true); });   // the hand-holds bend down onto the platform
  }
  if (DUE()) yield;
  for (let k = 0; k < (up.rods | 0) * 2; k++) { if (DUE()) yield;   // rod holders clamped to the taffrail, rods fanned out over the quarters, under the booms
    const sx = k % 2 ? -1 : 1, i = k >> 1, x = sx * (bq - ((G.rods ? G.rods[0] : [0.12, 0.56, 0.5, 0.5][t]) + (G.rods ? G.rods[1] : 0.3) * i) * (HL.ctr ? bq / beam0(-3.05) : 1)), z = -3.125 + sternD();   // (a counter's narrower rail: spaced in proportion)   // clear of the backstay's legs (G.rods: a narrow transom's own spacing)
    B.tag('rodholders'); D.tag('rodholders');
    B.rod(V(x, ry - 0.2, z), V(x + sx * 0.04, ry + 0.1, z - 0.06), 0.024, 0.024, C.metal, 7);   // its clamp on the taffrail
    B.box(0.045, 0.045, 0.085, C.metal, x, ry, -3.085 + sternD());
    B.tag('rods');
    const a = V(x + sx * 0.02, ry - 0.08 + (G.rodLift || 0), z - 0.02), tip = V(x + sx * (0.9 + 0.5 * i), 0, z - 0.45);   // (rodLift: the barque's butts sit higher in their holders, over her heavy taffrail)
    tip.y = Math.min(ry + 1.5 - 0.35 * i, boomCeiling(G, tip.x, tip.z) - 0.05);
    noteRod(G, k, a, tip);   // (trollstrike.js: the line to a fish on it, and the rod it bends)
    GEAR.trollingRod(B, D, a, tip, (n) => { B.tag(n); D.tag(n); });
  }
  { const z = -1.7, ze = [z - 0.31, z + 0.31];   // livewell to port, ice chest to starboard: on the side decks inside the bulwark, or in the sloop's cockpit
    const fit = (wd) => { if (!t) return [0.38, dy(z), z + 0.51];   // (the sloop: clear of the helm's feet and the foot grating, whose front edge is at z -1.48)
    const bn = ze.map((q) => cockpitBench(G, KIT, q)); if (bn[0] && bn[1]) { const e = Math.min(bn[0].x1, bn[1].x1) - 0.01, ww = Math.min(wd, e - 0.775); return [e - ww / 2, bn[0].top, z, ww]; }   // (on the cockpit seat, against its backrest)
    const e = Math.min(...ze.map(deckEdge)) - (G.barque ? 0.17 : 0.06) - (G.tankIn || 0), ww = Math.min(wd, e - 0.775); return [e - ww / 2, dy(z), z, ww]; };   // (the barque: her counter's bulwark, drawn station to station, stands inside the curve there)
    // (a ship's longer tank or chest keeps its aft end where buildPartTiers's do and stops short of the smoker forward of it)
    const shipTank = (z0, dz) => { if (pk <= 1) return [z0, dz]; const zf = Math.min(-2.03 + dz, shipTankFore(G)); return [(zf - 2.03) / 2, zf + 2.03]; };
    if (up.livewell) { B.tag('livewell'); D.tag('livewell');
      const [xo, y, z0, ww = 0.36] = fit(0.44 * pk), [zc, dz] = shipTank(z0, (t ? 0.62 : 0.5) * pk);
      GEAR.roundBox(B, ww, 0.34 * pk, dz, '#2a7fa6', xo, y + 0.17 * pk, zc, 0.06); if (!wellLid(B, D, G, xo, y + 0.34, zc, ww, dz, dz)[0]) { GEAR.roundBox(B, ww + 0.03 * pk, 0.04 * pk, dz + 0.03 * pk, '#f4f1ea', xo, y + 0.36 * pk, zc, 0.07); D.box(ww * 0.45, 0.012, dz * 0.48, '#7fd3e8', xo, y + 0.385 * pk, zc); }
      D.rod(V(xo, y + 0.3 * pk, zc + dz / 2), V(xo, y + 0.02, zc + dz / 2 + 0.14 * pk), 0.014 * pk, 0.014 * pk, C.dark, 4); }
    if (DUE()) yield;
    if (up.icebox) { B.tag('icebox'); D.tag('icebox');
      const [xo, y, z0, ww = 0.36] = fit(0.46 * pk), [zc, dz] = shipTank(z0, (t ? 0.72 : 0.5) * pk);
      GEAR.roundBox(B, ww, 0.36 * pk, dz, '#f4f1ea', -xo, y + 0.18 * pk, zc, 0.05); const [L, ox, oy, oz] = iceLid(B, D, G, -xo, y + 0.36 * pk, zc, ww, dz);
      GEAR.roundBox(L || B, ww + 0.03 * pk, 0.06 * pk, dz + 0.03 * pk, '#2f5d8a', -xo - ox, y + 0.39 * pk - oy, zc - oz, 0.06, 0.02); (L || D).box(0.2 * pk, 0.03 * pk, 0.04 * pk, C.metal, -xo - ox, y + 0.435 * pk - oy, zc - oz); }
  }
  if (DUE()) yield;
  if (up.sonar) { B.tag('sonar'); D.tag('sonar');   // a sounder on a bracket by the helm, its transducer under the counter
    // on the starboard coaming top, forward of the helmsman (sonarAt)
    const S = sonarAt(G);
    S.box(B, 0.27, 0.19, 0.06, C.dark, 0, 0.095, 0); S.box(B, 0.12, 0.02, 0.07, C.metal, S.aft ? -0.11 : 0, 0.005, 0);   // (facing aft, its foot stands on the coaming, outboard)
    glass.push(S.glass(0.105, 0.032));
    const SZ = G.sonarZ ?? -2.4; let yb = keelAt(SZ); while (halfBreadth(SZ, yb) < 0.18 && yb < 0.5) yb += 0.01;
    B.geo(new THREE.CylinderGeometry(0.06, 0.04, 0.06, 8), C.dark, B.at(0.12 + (G.under || 0), yb - 0.015, SZ));
  }
  if (DUE()) yield;
  if (up.crane) { B.tag('crane'); D.tag('crane');   // a davit at the starboard rail: post, jib, tackle and hook, below every boom's sweep
    const z = t ? -0.2 : -0.3, inb = t < 2, x = -(beamAt(z) - (inb ? 0.16 : 0.08)), y = inb ? dy(z) : sheerAt(z);
    const cd = G.craneDrop || 0, xe = x - 1.15 * gk, top = Math.min(y + 1.75 * gk, boomCeiling(G, x, z) - 0.05 - cd), ye = Math.min(top + 0.3 * gk, boomCeiling(G, xe, z) - 0.05 - cd);   // (craneDrop: a boom set higher than the crane was cut for, so its brace still clears the rails)
    GEAR.davit(B, D, x, y, z, top, xe, ye, gk);
  }
  if (DUE()) yield;
  if (up.lights) { B.tag('lights'); D.tag('lights');   // deck lanterns: one under the port spreader, one under the bowsprit; glass shares the stern lantern's light
    if (G.gaff) {   // gaff rig: a lantern lashed in the mizzen's forward shrouds on each side
      const P = gaffPlan(G)[0];
      for (let sd = 0; sd < 2; sd++) {
        const a = P.feet[sd][0], b = P.tops[sd][0].clone().applyMatrix4(P.F), q = a.clone().lerp(b, 1.45 / a.distanceTo(b)), p = q.clone(); p.x -= (sd ? -1 : 1) * 0.15; p.y -= 0.2; if (P.m.pole) FLEET.lampIron(P, sd, q, p, G, KIT);
        B.rod(q, V(p.x, q.y, p.z), 0.012, 0.012, C.metal, 4, true); B.rod(V(p.x, q.y + 0.01, p.z), V(p.x, p.y + 0.18, p.z), 0.008, 0.008, C.metal, 3);
        B.geo(new THREE.CylinderGeometry(0.03, 0.11, 0.08, 6), C.dark, B.at(p.x, p.y + 0.16, p.z)); B.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 6), C.dark, B.at(p.x, p.y - 0.14, p.z));
        glass.push([p.x, p.y, p.z, 2]);
      }
    } else for (const sx of [1]) {   // under the port spreader only: the starboard one carries the burgee's flag halyard, which would fly through it
      const p = V(sx * 0.5, 4.6, MAST_Z + (t ? 0.04 : -0.05)).applyMatrix4(M0),   // forward of the shroud line on the bigger rigs, which ease further
         s = V(sx * 0.5, 5.13, MAST_Z - 0.052).applyMatrix4(M0);
      B.geo(new THREE.CylinderGeometry(0.03, 0.11, 0.08, 6), C.dark, B.at(p.x, p.y + 0.16, p.z)); B.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 6), C.dark, B.at(p.x, p.y - 0.14, p.z));
      { const m0 = G.masts[0]; RIGS.lanternBracket(B, KIT, m0.z, mastR(m0, p.y + 0.29), p, p.y + 0.19); }   // on an iron bracket off the mast (it hung from the spreader on a wire)
      glass.push([p.x, p.y, p.z, 2]);
    }
    // The bow lantern hangs from the bowsprit to port of the bobstay, forward of the stem (and of any figurehead).
    const bz = t ? G.lampZ ?? G.bow + (G.bowLamp ?? (G.gaff ? 0.32 : 0.55)) * G.sprit : 3.98, sp = t ? spritAt(G, bz) : 0.99 + 0.11 * (bz - 3.05) / 1.15, by = sp - 0.3, bx = t ? -0.15 : -0.3;
    B.rod(V(bx, by + 0.19, bz), V(bx * 0.15, sp - 0.02, bz), 0.01, 0.01, C.metal, 3);
    B.geo(new THREE.CylinderGeometry(0.03, 0.1, 0.07, 6), C.dark, B.at(bx, by + 0.155, bz)); B.geo(new THREE.CylinderGeometry(0.08, 0.08, 0.035, 6), C.dark, B.at(bx, by - 0.135, bz));
    glass.push([bx, by, bz, 2]);
    if (G.gaff) gaffPlan(G).forEach((P) => { const q = mastPt(P.m, P.m.h + 0.13, P.zT); glass.push([0, q.y, q.z, 3]); });
    else for (const m of G.masts) glass.push([0, m.top + 0.09 * m.sy + 0.07, m.z, 3]);   // a bright masthead light on every mast
  }
  if (DUE()) yield;
  if (up.bunk) { B.tag('bunk'); D.tag('bunk');   // the cabin made a home: a skylight over the bunk (unless her cabin house has one) and, on the cutter and bigger, the cabin stove's pipe with a cowl
    const h = G.houses[G.cabin || 0], z = t ? lerp(h.z0, h.z1, 0.62) : 0.45, sw = t ? 0.5 : 0.4, yR = dy((h.z0 + h.z1) / 2) + h.h + 0.09, fz = h.flueZ ?? h.z1 - 0.4;
    if (h.sky == null && !G.yacht) { B.box(sw, 0.09, sw, C.trim, 0.0, yR + 0.02, z); glass.push([0, yR + 0.07, z, t ? 4 : 5]); }   // (the yacht's skylight is on her deck over the cabin)
    if (t) { const px = -h.w * 0.4, onDeck = fz > h.z1; let ph = 0.36; const y = onDeck ? dy(fz) + 0.02 : yR;   // (onDeck: the yacht's flue comes up through her flush deck forward of the house)
      // under a boom, the cowl stays 10 cm below its vang as that swings round (buildBoom: from 0.62 under the gooseneck
      // and 0.09 aft, up to the boom 1.15 aft, in the mast's unit frame)
      if (!G.gaff) for (const m of G.masts) { const d = Math.hypot(px, fz - m.z) / m.s; if (fz < m.z && d < 1.2) ph = Math.min(ph, Math.max(0.2, m.y + (-0.62 + (d - 0.09) * 0.58 / 1.06) * m.sy - 0.1 - y - 0.045)); }
      B.geo(new THREE.CylinderGeometry(0.04, 0.04, ph, 6), C.dark, B.at(px, y - 0.02 + ph / 2, fz)); B.geo(new THREE.CylinderGeometry(0.03, 0.09, 0.07, 6), C.dark, B.at(px, y + ph + 0.01, fz)); }
  }
  if (DUE()) yield;
  if (up.signal) { B.tag('signal'); D.tag('signal');   // a brass signal gun on a swivel on the port quarter, pointing out over the side
    const z = -2.7, onCap = t >= 2, x = onCap ? beamAt(z) - 0.05 * dk : beamAt(z) - 0.19, y = onCap ? sheerAt(z) : dy(z), hp = onCap ? 0.42 * gk : 0.72 + sheerAt(z) - sheer0(z);   // (over the lifelines, which follow her sheer)
    B.rod(V(x, y - 0.02, z), V(x, y + hp, z), 0.03 * gk, 0.025 * gk, C.metal, 5, true);
    const a = V(x - 0.14 * gk, y + hp + 0.02 * gk, z + 0.07 * gk), b = V(x + 0.36 * gk, y + hp + 0.16 * gk, z - 0.18 * gk);
    GEAR.gunBarrel(B, D, a, b, 0.056 * gk, C.brass, BRONZE);
  }
  if (DUE()) yield;
  if (up.nest) { B.tag('nest'); D.tag('nest');   // a crow's nest on the tallest mast: two curved fronts either side of the stays, open aft where the sail runs
    let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q;
    // gaff rig: the nest stands on the trestle trees at the hounds, round the topmast's heel
    const sq = G.barque && m.square;   // (the barque: at her main topmast crosstrees, between the topsail and topgallant yards; she is climbed by her ratlines)
    const gp = G.gaff ? gaffPlan(G)[G.masts.indexOf(m)] : null, y = gp ? mastPt(m, m.hounds + 0.3).y : sq ? mastPt(m, sq.doubling + 0.45).y : m.top - 1.0 * m.sy, r = gp || sq ? 0.4 : 0.36, mz = (yy) => mastZAt(m, yy) + (gp ? 0.06 : 0);
    const arcs = [[Math.PI * 0.1, Math.PI * 0.32], [-Math.PI * 0.42, Math.PI * 0.32]];
    for (const [a0, len] of arcs) {
      B.geo(new THREE.CylinderGeometry(r, r * 0.8, 0.5, 4, 1, true, a0, len), C.trim, B.at(0, y, mz(y)));
      B.geo(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.04, 4, 1, false, a0, len), C.margin, B.at(0, y - 0.25, mz(y)));
      for (let k = 0; k < 4; k++) { const u0 = a0 + len * k / 4, u1 = a0 + len * (k + 1) / 4; B.rod(V(r * Math.sin(u0), y + 0.25, mz(y) + r * Math.cos(u0)), V(r * Math.sin(u1), y + 0.25, mz(y) + r * Math.cos(u1)), 0.022, 0.022, C.dark, 4); }
    }
    const y0 = houseTop(G, m.z) + 0.3, zl = mastZAt(m, y0) + mastR(m, y0) + 0.07, y1 = gp ? y - 0.38 : y - 0.25, z1 = mastZAt(m, y1) + mastR(m, y1) + 0.07;   // (7 cm off the mast, as the better nest's: the burgee, blown forward on a broad reach, brushed its rungs)
    if (!gp && !sq) for (const sx of [1, -1]) D.rod(V(sx * 0.16, y0, zl), V(sx * 0.18, y1, z1), 0.012, 0.012, C.rope, 3);   // the ladder's side ropes (a gaff rig has ratlines in its shrouds)
    for (let k = 1; k < 9 && !gp && !sq; k++) { const u = k / 9; D.box(0.34, 0.02, 0.03, C.rope, 0, lerp(y0, y1, u), lerp(zl, z1, u)); }
  }
  // The galley's deck fittings (galley.js): a kettle grill on the stern rail of every keelboat, a smoker on the schooners.
  buildDeckFittings(B, D, G.tier, { sheer: sheerAt, deck: deckHeight, beam: beamAt, half: halfBreadth, bul: HL.bul, ceil: (x, z) => boomCeiling(G, x, z), smoker: G.smoker, taff: G.yacht || G.barque ? TAFF[G.tier] : undefined, dz: sternD(), grillX: G.yacht || G.cat ? G.grillX : undefined });
}
// Where the stern lantern hangs: on its pole to port of the helm (the lantern group, which sky.js lights, sits there).
const lampK = (G) => (!G.tier ? 0.7 : G.tier === 1 || G.lugger ? 0.8 : G.smack ? 0.9 : 1);   // how big her stern lantern is
const lanternAt = (G) => (G && G.lantern) || [-0.62, 1.82, STERN_Z + 0.45];
// Height of the bowsprit's centre line at z (larger hulls).
function spritAt(G, z) { if (G.cat) return FLEET.FLEET.cat.beam.y;   // (her bow lantern hangs from an iron on the crossbeam)
  if (G.yacht) return YACHT.lampY(G, KIT, z);   // (on the yacht's stem head)
  const pz = G.bow - 1.25, y0 = deckHeight(pz) + 0.24, y1 = sheerAt(G.bow - 0.12) + 0.4 + 0.07 * G.sprit; return lerp(y0, y1, (z - pz - 0.05) / (G.bow + G.sprit - pz - 0.05)) + (G.spritUp || 0); }   // (spritUp: the brigantine's heavier spar sits higher on her stem)
// A figurehead under the bowsprit (kind 1 dolphin, 2 mermaid, 3 sea horse), carved in the round, painted and gilded, on a scrolled
// bracket against her stem. Drawn in its own frame: k the size, (y up, z forward) from the stem head; the back lies along the stem.
function buildFigurehead(B, G, kind) {
  if (!kind) return;
  const H = G.cat ? null : HULLS.hullOf(G.tier), clip = H && H.bow === 'clipper' ? H.knee * HL.dk : 0, k = (0.75 + 0.25 * G.beamK) * (G.barque ? 1.35 : clip ? 0.8 : 1), gold = '#e2b84a';
  // (on a clipper's bow it sits at the head of her knee; everywhere clear under the bowsprit)
  const z = G.bow + 0.08 + clip * (G.barque ? 1.0 : 0.62), y = Math.min(sheerAt(G.bow - 0.1) - 0.02, G.cat || G.yacht || !G.sprit ? 99 : spritAt(G, z + 0.42 * k) - (G.brig || G.barque ? 0.22 : 0.11) - 0.4 * k);
  const P = (x, py, pz) => V(x * k, y + py * k, z + pz * k);
  B.tag('figurehead');
  // a limb: [y, z, radius] from point to point, tapering, round in section, its joints filled
  const limb = (Q, col, seg = 7, x = 0) => { for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1]; B.rod(P(a[3] ?? x, a[0], a[1]), P(b[3] ?? x, b[0], b[1]), a[2] * k, b[2] * k, col, seg); if (i) ball(a[3] ?? x, a[0], a[1], a[2] * 1.01, col, 1, 1, seg, 4); } };
  const ball = (x, py, pz, r, col, sy = 1, sz = 1, seg = 8, ring = 6, rx = 0) => B.geo(new THREE.SphereGeometry(r * k, seg, ring), col, B.at(x * k, y + py * k, z + pz * k, rx, 0, 0, 1, sy, sz));
  const fin = (a, b, c, col) => { const [p, q, r] = [a, b, c].map((v) => P(...v)); B.tri(p, q, r, col); };
  // the bracket: a scroll under the figure, its curl at the foot, gilded
  limb([[-0.36, -0.1, 0.05], [-0.62, -0.26, 0.06], [-0.76, -0.4, 0.035]], gold, 6);
  B.geo(new THREE.TorusGeometry(0.07 * k, 0.026 * k, 5, 9), gold, B.at(0, y - 0.7 * k, z - 0.24 * k, 0, Math.PI / 2, 0));
  if (kind === 1) {   // a dolphin leaping: back arched, beak out ahead, flukes turned up against the stem
    const c = '#4f86a8', pale = '#cfe0e2';
    limb([[-0.56, -0.2, 0.045], [-0.4, -0.02, 0.085], [-0.2, 0.14, 0.13], [0.0, 0.28, 0.14], [0.08, 0.42, 0.115], [0.05, 0.54, 0.07]], c, 8);
    ball(0, 0.07, 0.46, 0.115, c, 0.95, 1.1); limb([[0.03, 0.54, 0.045], [-0.01, 0.72, 0.02]], c, 6); ball(0, -0.1, 0.27, 0.115, pale, 1.25, 0.95, 7, 5, 0.6);
    fin([0, 0.1, 0.2], [0, 0.02, 0.06], [0, 0.22, 0.06], c);
    for (const s of [1, -1]) { fin([s * 0.1, -0.02, 0.36], [s * 0.1, -0.12, 0.24], [s * 0.21, -0.2, 0.18], c); fin([0, -0.54, -0.18], [s * 0.05, -0.6, -0.24], [s * 0.19, -0.5, -0.3], c); ball(s * 0.095, 0.09, 0.5, 0.016, '#22262a', 1, 1, 5, 4); }
  } else if (kind === 2) {   // a mermaid: her arms at her sides, her hair blown back, her tail round the stem
    const skin = '#eec39a', tail = '#3f9c8a', hair = '#b8702e';
    limb([[-0.2, 0.1, 0.105], [-0.34, -0.02, 0.1], [-0.52, -0.18, 0.07], [-0.7, -0.34, 0.035]], tail, 8);
    limb([[-0.18, 0.12, 0.09], [-0.06, 0.22, 0.085], [0.06, 0.31, 0.11], [0.13, 0.36, 0.045], [0.18, 0.39, 0.04]], skin, 8);
    ball(0, 0.24, 0.43, 0.082, skin, 1.15, 1); ball(0, 0.27, 0.385, 0.095, hair, 1.1, 1.05);
    limb([[0.24, 0.31, 0.075], [0.1, 0.2, 0.065], [-0.06, 0.09, 0.03]], hair, 6);
    B.geo(new THREE.TorusGeometry(0.098 * k, 0.018 * k, 4, 10), gold, B.at(0, y - 0.19 * k, z + 0.11 * k, 0.95, 0, 0));
    for (const s of [1, -1]) { ball(s * 0.05, 0.045, 0.385, 0.05, gold, 1, 1, 6, 5); limb([[0.08, 0.3, 0.036, s * 0.11], [-0.08, 0.2, 0.032, s * 0.155], [-0.22, 0.17, 0.026, s * 0.11]], skin, 5); fin([0, -0.66, -0.3], [s * 0.03, -0.74, -0.38], [s * 0.18, -0.68, -0.44], tail); }
  } else {   // a sea horse: neck arched, muzzle tucked, a gilt crest, the tail curled forward
    const c = '#d98a3c', pale = '#efc98a';
    limb([[-0.56, 0.0, 0.03], [-0.62, -0.08, 0.04], [-0.54, -0.17, 0.055], [-0.36, -0.08, 0.09], [-0.16, 0.08, 0.125], [0.02, 0.22, 0.105], [0.13, 0.34, 0.075]], c, 8);
    ball(0, 0.14, 0.41, 0.095, c, 0.95, 1.15); limb([[0.1, 0.48, 0.05], [-0.02, 0.62, 0.034]], c, 6); ball(0, -0.03, 0.635, 0.042, c, 1, 1, 6, 4);
    ball(0, -0.18, 0.13, 0.1, pale, 1.35, 0.9, 7, 5, 0.65);
    const crest = [[0.27, 0.42], [0.2, 0.28], [0.07, 0.14], [-0.08, 0.01], [-0.24, -0.12]]; for (let i = 0; i < 4; i++) fin([0, crest[i][0] - 0.05, crest[i][1]], [0, crest[i + 1][0] - 0.03, crest[i + 1][1] + 0.03], [0, crest[i][0] + 0.03, crest[i + 1][1] + 0.02], gold);
    for (const s of [1, -1]) { fin([s * 0.1, 0.0, 0.14], [s * 0.1, -0.16, 0.02], [s * 0.21, -0.02, -0.02], gold); ball(s * 0.075, 0.17, 0.47, 0.018, '#22262a', 1, 1, 5, 4); }
  }
}

// ───────────────────────────── Gaff rig (the classic three-master) ─────────────────────────────
// A gaff mast is built in its own frame (mastFrame: origin at the gooseneck, y up the raked mast, metres): a lower mast
// to the hounds, a white masthead with trestle trees, crosstrees and a cap, a fidded topmast before it, three shrouds a
// side to deadeyes on the cap rail with a sheer pole and ratlines. The sail is four-sided (shapeSail with a peak): tack and throat
// on the mast, clew at the boom end, peak at the end of the gaff, which is a spar of its own that follows the head of
// the cloth. Boom, gaff and sail swing about the raked mast, so the boom lifts as it goes out. Each mast has its own
// rig clearance (ocean.js createMainClearance, made in shipyard.js from plan.lines) in the mast's frame.
const CROSS = 0.42, CAP_UP = 0.7;
// Shortest distance between segments p1-q1 and p2-q2 (Ericson, Real-Time Collision Detection 5.1.9).
function segDist(p1, q1, p2, q2) {
  // (in plain numbers: a refit asks it tens of thousands of times)
  const ux = q1.x - p1.x, uy = q1.y - p1.y, uz = q1.z - p1.z, vx = q2.x - p2.x, vy = q2.y - p2.y, vz = q2.z - p2.z, rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * rx + vy * ry + vz * rz;
  let s = 0, t = 0;
  if (a > 1e-9 && e > 1e-9) { const c = ux * rx + uy * ry + uz * rz, b = ux * vx + uy * vy + uz * vz, den = a * e - b * b; s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); } }
  else if (e > 1e-9) t = clamp(f / e, 0, 1);
  const dx = p1.x + ux * s - (p2.x + vx * t), dy = p1.y + uy * s - (p2.y + vy * t), dz = p1.z + uz * s - (p2.z + vz * t); return Math.sqrt(dx * dx + dy * dy + dz * dz);
}   // half length of the crosstrees, the masthead above the hounds (m)
const gaffPlans = new WeakMap();
// Where everything on the gaff masts of G is (call with HL = G.lines). Per mast: F (mast frame to boat), Fi, zT (the
// topmast's axis before the mast's), cap, feet [side][k] (boat frame, on the cap rail), feetM (mast frame), tops (mast
// frame), lines [from, to, r0, r1, name] in the mast frame for the sail clearance.
function gaffPlan(G) { return gaffPlans.get(G) || drain(gaffPlanSteps(G)); }
function* gaffPlanSteps(G) {
  const P = [];
  for (const m of G.masts) {
    const F = mastFrame(m), Fi = F.clone().invert(), rH = gaffMastR(m, m.hounds), zT = m.pole ? rH + 0.02 : rH * 0.76 + m.r * 0.6 + 0.012, cap = m.hounds + CAP_UP, dk = HL.dk;   // (a pole mast has no topmast: zT is its fore face)
    const zr = mastZAt(m, sheerAt(m.z)), feet = [], feetM = [], tops = [], lines = [[V(0, -2, 0), V(0, m.h, 0), m.r, m.r * 0.4, 'mast']];
    for (const sx of [1, -1]) {
      const f = [], fm = [], tp = [];
      for (const [n, k] of [0.5, 0.15, -0.2].entries()) {
        const z = zr + k, p = V(sx * (beamAt(z) - 0.03 * dk), sheerAt(z) + 0.015 * dk, z), q = p.clone().applyMatrix4(Fi), t = V(sx * rH * 0.9, m.hounds - 0.03, 0.07 - 0.025 * n);
        f.push(p); fm.push(q); tp.push(t); if (!m.pole) lines.push([t, q, 0.013, 0.013, 'shroud']);   // (a pole mast stands unstayed: fleet.js)
      }
      feet.push(f); feetM.push(fm); tops.push(tp);
      const tip = V(sx * CROSS, m.hounds + 0.03, zT + 0.13);
      if (!m.pole) lines.push([V(0, m.hounds + 0.03, zT + 0.13), tip, 0.022, 0.018, 'crosstree'], [V(sx * m.r * 0.3, m.h - 0.55, zT), tip, 0.008, 0.008, 'topmast shroud'], [tip, V(sx * rH, m.hounds - 0.6, 0.02), 0.008, 0.008, 'futtock shroud']);
    }
    // How far round the gaff may swing (rad from aft): its spar must clear every wire by 2.5 cm at every reef.
    let stop = 1.5; if (DUE()) yield;
    const wires = lines.filter((l) => l[4] !== 'mast' && l[0].x <= 0 && l[1].x <= 0).map((l) => [l[0], l[1], 0.058 + Math.max(l[2], l[3]) + 0.025]), a = V(0, 0, 0), b = V(0, 0, 0), sg = Math.sin(m.gam), cg = Math.cos(m.gam);
    for (let ph = 0.3; !m.square && ph < stop; ph += 0.01) { if (DUE()) yield; for (let q = 0; q <= 8 && ph < stop; q++) {
      const ty = lerp(m.luff * 0.52, m.luff, q / 8), r0 = gaffMastR(m, ty) + 0.03;
      a.set(-r0 * Math.sin(ph), ty, -r0 * Math.cos(ph)); b.set(-(r0 + m.gaff * sg) * Math.sin(ph), ty + m.gaff * cg, -(r0 + m.gaff * sg) * Math.cos(ph));
      for (const l of wires) if (segDist(a, b, l[0], l[1]) < l[2]) { stop = ph - 0.01; break; }
    } }
    if (m.lug) stop = FLEET.lugStop(m, lines, segDist, gaffMastR);   // a lug yard crosses the mast: both its ends swing
    P.push({ m, F, Fi, zT, cap, rH, feet, feetM, tops, lines, stop });
  }
  gaffPlans.set(G, P); return P;
}
// The standing part of gaff mast i (B: the rig batch, D: the detail batch, both in the boat frame).
function buildGaffMast(B, D, G, i, staff) { return drain(buildGaffMastSteps(B, D, G, i, staff)); }
function* buildGaffMastSteps(B, D, G, i, staff) {
  const P = gaffPlan(G)[i], m = P.m, { zT, cap, rH } = P, WHITE = C.cabin, dkY = houseTop(G, m.z), h0 = (dkY - m.y) / Math.cos(m.rake) - 0.12;
  const SP = G.mastPaint || SPRUCE, NS = G.mastSides || 10;   // (a ship's own: the barque's steel masts painted buff, rounder)
  B.xform(P.F); B.tag('mast' + i);
  B.rod(V(0, h0, 0), V(0, m.hounds, 0), gaffMastR(m, h0), rH, SP, NS, true);                         // lower mast
  B.rod(V(0, m.hounds - 0.02, 0), V(0, cap + 0.06, 0), rH * 0.98, rH * 0.9, WHITE, NS, true);               // masthead, painted
  B.geo(new THREE.CylinderGeometry(m.r + 0.016, m.r + 0.016, 0.08, 10), C.metal, B.at(0, 0, 0));           // gooseneck band
  B.geo(new THREE.CylinderGeometry(rH + 0.014, rH + 0.014, 0.07, 10), C.metal, B.at(0, m.hounds - 0.08, 0)); // hounds band, where the shrouds meet
  const rT0 = m.r * 0.6, rT1 = m.r * 0.34;
  B.rod(V(0, m.hounds - 0.3, zT), V(0, m.h, zT), rT0, rT1, SP, 8, true);                               // topmast, fidded before the masthead
  B.geo(new THREE.SphereGeometry(rT1 + 0.022, 8, 6), C.brass, B.at(0, m.h + 0.01, zT, 0, 0, 0, 1, 0.55, 1)); // truck
  if (DUE()) yield;
  if (staff) B.rod(V(0, m.h, zT), V(0, m.h + staff, zT), 0.014, 0.01, C.metal, 4);
  // The iron cap: a ring round the masthead and one round the topmast, joined by a strap.
  { const rTc = lerp(rT0, rT1, clamp((cap - (m.hounds - 0.3)) / (m.h - m.hounds + 0.3), 0, 1));
    B.geo(new THREE.TorusGeometry(rH + 0.02, 0.022, 5, 12), C.dark, B.at(0, cap, 0, Math.PI / 2, 0, 0));
    B.geo(new THREE.TorusGeometry(rTc + 0.02, 0.022, 5, 12), C.dark, B.at(0, cap, zT, Math.PI / 2, 0, 0));
    B.box(0.075, 0.045, Math.max(0.02, zT - rH - rTc - 0.02), C.dark, 0, cap, (rH - rTc + zT) / 2); }
  if (DUE()) yield;
  for (const sx of [1, -1]) B.box(0.05, 0.075, zT + 0.56, C.trim, sx * (rH + 0.012), m.hounds - 0.01, (zT + 0.2 - 0.36) / 2 + 0.05);   // trestle trees
  if (DUE()) yield;
  for (const z of [zT + 0.13, -rH - 0.07]) for (const sx of [1, -1]) {   // crosstrees: deep at the mast, tapering to iron-capped ends
    B.rod(V(0, m.hounds + 0.03, z), V(sx * CROSS, m.hounds + 0.03, z), 0.028, 0.016, C.trim, 6, true);
    B.rod(V(sx * (CROSS - 0.03), m.hounds + 0.03, z), V(sx * (CROSS + 0.008), m.hounds + 0.03, z), 0.02, 0.019, C.metal, 6);
  }
  // a spider band with belaying pins below the gooseneck
  { const y = Math.max(h0 + 0.75, -1.05), r = gaffMastR(m, y);
    B.geo(new THREE.CylinderGeometry(r + 0.05, r + 0.05, 0.035, 10), C.metal, B.at(0, y, 0));
    for (let k = 0; k < 6; k++) { const a = (k + 0.5) * Math.PI / 3; B.rod(V((r + 0.035) * Math.sin(a), y - 0.07, (r + 0.035) * Math.cos(a)), V((r + 0.035) * Math.sin(a), y + 0.1, (r + 0.035) * Math.cos(a)), 0.009, 0.013, C.margin, 4, true); }
    D.xform(P.F); D.tag('mast' + i); if (!m.square) RIGS.gaffRunning(D, KIT, m, P, y, r); }   // the halyards' blocks and falls to these pins, coils on them (near only)
  if (DUE()) yield;
  B.tag('shrouds' + i);
  const w = 0.013;
  if (DUE()) yield;
  for (let sd = 0; sd < 2; sd++) {
    if (DUE()) yield;
    const sx = sd ? -1 : 1, ups = [];
    for (let k = 0; k < 3; k++) {
      const foot = P.feetM[sd][k], top = P.tops[sd][k], d = top.clone().sub(foot).normalize(), lo = foot.clone().addScaledVector(d, 0.07), up = foot.clone().addScaledVector(d, 0.36);
      B.rod(up, top, w, w, C.wire, 4);
      B.rod(foot.clone().addScaledVector(d, -0.01), up, 0.02, 0.02, C.dark, 5, true);                       // the lanyards between the deadeyes
      for (const q of [lo, up]) B.geo(new THREE.CylinderGeometry(0.052, 0.052, 0.034, 8), C.dark, B.at(q.x, q.y, q.z, 0, 0, Math.PI / 2));
      ups.push(up.clone().addScaledVector(d, 0.1));
    }
    B.rod(ups[0].clone().lerp(ups[1], -0.12), ups[2].clone().lerp(ups[1], -0.12), 0.014, 0.014, C.trim, 4, true);   // sheer pole
    D.tag('shrouds' + i); RIGS.poleCoils(D, KIT, ups, sx);   // coils hung on it (near only; D is in the mast frame here)
    const tip = V(sx * CROSS, m.hounds + 0.03, zT + 0.13);
    B.rod(V(sx * m.r * 0.3, m.h - 0.55, zT), tip, 0.008, 0.008, C.wire, 3); B.rod(tip, V(sx * rH, m.hounds - 0.6, 0.02), 0.008, 0.008, C.wire, 3);
  }
  // Ratlines (near only): rungs across the three shrouds, 40 cm apart.
  D.xform(P.F); D.tag('shrouds' + i);
  if (DUE()) yield;
  for (let sd = 0; sd < 2; sd++) {
    if (DUE()) yield;
    const at = (k, y) => { const a = P.feetM[sd][k], b = P.tops[sd][k]; return a.clone().lerp(b, (y - a.y) / (b.y - a.y)); };
    const y0 = Math.max(...P.feetM[sd].map((f) => f.y)) + 0.85;
    for (let y = y0; y < m.hounds - 0.9; y += 0.4) { D.rod(at(0, y), at(1, y), 0.006, 0.006, C.wire, 3); D.rod(at(1, y), at(2, y), 0.006, 0.006, C.wire, 3); }
  }
  D.xform(null); B.xform(null);
  // Chainplates down the topsides under each deadeye.
  if (DUE()) yield;
  B.tag('shrouds' + i);
  if (DUE()) yield;
  for (let sd = 0; sd < 2; sd++) for (const f of P.feet[sd]) {
    if (DUE()) yield;
    const sx = sd ? -1 : 1, y1 = f.y - 0.42 * HL.dk;
    B.rod(V(f.x, f.y - 0.015, f.z), V(sx * (beamAt(f.z) + 0.034 * HL.dk), f.y - 0.05 * HL.dk, f.z), 0.014, 0.014, C.metal, 4);
    B.rod(V(sx * (beamAt(f.z) + 0.034 * HL.dk), f.y - 0.05 * HL.dk, f.z), V(sx * (halfBreadth(f.z, y1) + 0.006), y1, f.z), 0.014, 0.014, C.metal, 4);
  }
}
// The boom of gaff mast m, in its pivot's frame (the mast's axis is the y axis; the boom stands GAFF_STEEVE above level
// when she is upright and the boom amidships).
function buildGaffBoom(B, m) {
  const bt = m.rake + GAFF_STEEVE, sb = Math.sin(bt), cb = Math.cos(bt), at = (l, up = 0) => V(0, l * sb + up * cb, -l * cb + up * sb), L = m.boom;
  B.tag('boom');
  B.rod(at(m.r + 0.05), at(L - 0.3), 0.07, 0.062, SPRUCE, 8, true);
  B.rod(at(L - 0.3), at(L), 0.0625, 0.056, C.cabin, 8, true);                                              // white boom end
  B.geo(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 8), C.metal, B.at(0, (L - 0.33) * sb, -(L - 0.33) * cb, bt + Math.PI / 2, 0, 0));
  for (const sx of [1, -1]) B.box(0.04, 0.1, m.r + 0.3, C.trim, sx * (m.r + 0.026), 0.13 * sb, -0.13 * cb, bt, 0, 0);   // jaws round the mast
  const s = SHEET_BOOM * m.s, p = at(s, -0.1); B.box(0.05, 0.09, 0.07, C.dark, 0, p.y, p.z, bt, 0, 0);     // sheet block
  if (!m.lug) RIGS.gaffLift(B, KIT, m, GAFF_STEEVE);   // the topping lift's shackle (the lift: drawGaffBooms)
  B.geo(new THREE.CylinderGeometry(0.073, 0.073, 0.04, 8), C.metal, B.at(0, s * sb, -s * cb, bt + Math.PI / 2, 0, 0));
}
// The gaff: a spar along +y from its jaws at the origin (drawExtraRig lays it along the head of the sail).
function buildGaffSpar(B, m) {
  const L = m.gaff, rj = gaffMastR(m, m.luff);
  B.tag('gaff');
  B.rod(V(0, -0.02, 0), V(0, L - 0.28, 0), 0.056, 0.046, SPRUCE, 7, true);
  B.rod(V(0, L - 0.28, 0), V(0, L + 0.06, 0), 0.0465, 0.038, C.cabin, 7, true);                            // white peak
  for (const sx of [1, -1]) B.box(0.034, rj + 0.09, 0.08, C.trim, sx * (rj + 0.023), -0.05, 0);              // jaws
  // The parrel: a line of wooden beads round the fore side of the mast between the jaws' ends. Placed for the sail at full
  // hoist (the gaff's frame then is its pivot's turned by the peak angle, about x), 2 cm off the mast.
  { const g = m.gam, sg = Math.sin(g), cg = Math.cos(g), rB = rj + 0.03, O = V(0, m.luff + 0.05 * sg, -rB + 0.05 * cg), r = rj + 0.045;
    for (let k = 0; k <= 6; k++) {
      const ph = Math.PI * (0.08 + 0.84 * k / 6), x = r * Math.cos(ph), y = m.luff - O.y, z = r * Math.sin(ph) - O.z;
      B.geo(new THREE.SphereGeometry(0.022, 6, 4), C.margin, B.at(x, y * cg - z * sg, y * sg + z * cg));
    } }
  for (const u of [0.45, 0.8]) B.geo(new THREE.CylinderGeometry(0.057 - 0.012 * u, 0.057 - 0.012 * u, 0.035, 7), C.metal, B.at(0, L * u, 0));   // the peak halyard's bands
}
// The four corners of gaff mast m's sail in its pivot's frame at this hoist (0..1): out = [A, B, C, D].
const gaffBundle = (m) => 0.042 * Math.sqrt(0.5 * m.luff * (m.boom + m.gaff));   // the furled sail's radius (m)
function gaffCorners(m, hoist, out) {
  if (m.lug) return FLEET.lugCorners(m, hoist, out, GAFF_STEEVE);
  const bt = m.rake + GAFF_STEEVE, sb = Math.sin(bt), cb = Math.cos(bt), rA = m.r + 0.03, rB = gaffMastR(m, m.luff) + 0.03;
  const ty = lerp(0.16 + 1.2 * gaffBundle(m), m.luff, hoist), gam = lerp(Math.PI / 2 - bt, m.gam, hoist);   // (lowered, the gaff lies along the furled sail)
  out[0].set(0, 0.16, -rA); out[1].set(0, ty, -lerp(rA, rB, hoist));
  out[2].set(0, (m.boom - 0.12) * sb + 0.085 * cb, -(m.boom - 0.12) * cb + 0.085 * sb);
  out[3].set(0, ty + m.gaff * Math.cos(gam), out[1].z - m.gaff * Math.sin(gam));
  return out;
}
const TOP_CLEW = 0.45, ENSIGN_TOP = 0.5, TOP_SWING = 1.0, PEN_CLEAR = 0.5, ENSIGN_CLEAR = 0.35;   // TOP_SWING: how far round from aft a topsail's clew may go (rad, from its tack); PEN_CLEAR: the lugger's pennant streams this far (m) clear of her main masthead; ENSIGN_CLEAR: the ensign this far clear of a topsail's clew
// The topsail's tack and head on the topmast (boat frame at rest): the tack just over the iron cap, the head under the topmast's truck,
// both on the aft face of the topmast so the luff is laced to it.
function topsailPts(m, P) {
  const rT = (h) => lerp(m.r * 0.6, m.r * 0.34, clamp((h - (m.hounds - 0.3)) / (m.h - m.hounds + 0.3), 0, 1)) + 0.012;
  const hA = P.cap + 0.18 + m.topsail.tack, hB = m.h - 0.35 - (m.topsail.drop || 0);   // (drop: a head set lower, clear of the topmast stays that come aft to it)
  const off = m.topsail.off || 0;   // (off: the luff stands this much further aft of the topmast, for a sail that swings far round it)
  return { A: mastPt(m, hA, P.zT - rT(hA) - off), B: mastPt(m, hB, P.zT - rT(hB) - off) };
}
// Standing rig of a gaff-rigged boat: every mast, the stays from masthead to masthead and from topmast to topmast, and
// the headstays. Returns nothing; the feet, tops and clearance lines are in gaffPlan(G).
function buildGaffStanding(RB, DB, G) { return drain(buildGaffStandingSteps(RB, DB, G)); }
function* buildGaffStandingSteps(RB, DB, G) {
  const P = gaffPlan(G), wk = HL.dk; let tallest = G.masts[0]; for (const m of G.masts) if (m.top > tallest.top) tallest = m;
  for (let i = 0; i < G.masts.length; i++) {
    const m = G.masts[i], staff = m === tallest ? 1.1 : i === G.masts.length - 1 ? 0.62 : 0; if (DUE()) yield;
    if (m.pole) FLEET.buildPoleMast(RB, DB, G, i, staff, KIT); else yield* buildGaffMastSteps(RB, DB, G, i, staff);
  }
  if (DUE()) yield;
  RB.tag('stays');
  if (DUE()) yield;
  for (let i = 0; i + 1 < P.length; i++) {
    if (DUE()) yield;
    const a = P[i], b = P[i + 1]; if (a.m.lug || b.m.lug) continue;   // (a lug's yard peaks above its masthead: no stay can cross between the masts)
    const sA = mastPt(a.m, a.cap + 0.02, a.rH * 0.6), sB = mastPt(b.m, b.cap + 0.02, -b.rH * 0.6);
    if (!capStayClear(sA, sB, b.m)) continue;   // (the ketch: her mizzen's cap is so low that the stay crossed her main gaff, and the sail under it, as they came over the middle in a tack; the topmast stay above stays)
    RB.rod(sA, sB, 0.011 * wk, 0.011 * wk, C.wire, 4);            // triatic stay, cap to cap
    RB.rod(mastPt(a.m, a.m.h - 0.3, a.zT), mastPt(b.m, b.m.h - 0.3, b.zT), 0.008 * wk, 0.008 * wk, C.wire, 4);                         // topmast stay
  }
  if (DUE()) yield;
  for (const h of headPlan(G)) RB.rod(h.foot, h.top, 0.012 * wk, 0.012 * wk, C.wire, 4);
}
// Whether a stay from cap to cap (sA aft, sB forward, boat frame) passes over the gaff of the forward mast m, as drawn, with it
// fore and aft over the middle (in a tack or a gybe it comes across there): a stay that crossed it would run through the spar
// and the sail under it.
function capStayClear(sA, sB, m) {
  const r0 = gaffMastR(m, m.luff) + 0.03, F = mastFrame(m), t = V(0, m.luff, -r0).applyMatrix4(F), p = V(0, m.luff + m.gaff * Math.cos(m.gam), -(r0 + m.gaff * Math.sin(m.gam))).applyMatrix4(F);
  for (let k = 0; k <= 20; k++) {
    const q = t.clone().lerp(p, k / 20), u = (q.z - sA.z) / (sB.z - sA.z);
    if (u >= 0 && u <= 1 && lerp(sA.y, sB.y, u) - q.y < 0.2) return false;
  }
  return true;
}
// z of the stem (the keel line where it rises through height y at the bow).
function stemZ(G, y) { let a = G.bow - 2.6, b = G.bow; for (let k = 0; k < 30; k++) { const c = (a + b) / 2; if (keelAt(c) < y) a = c; else b = c; } const z = (a + b) / 2; return HL.stem ? HL.stem(V(0, y, z)).z : z; }
// The classic bowsprit: a varnished spar with a white end over the stem, its gammon iron, a dolphin striker with the
// bobstay and martingale stays to the stem, bowsprit shrouds to the bows, and footropes on stirrups (near only).
function buildClassicSprit(B, D, G) {
  const bow = G.bow, dk = HL.dk, z0 = bow - 1.2, tipZ = bow + G.sprit, sp = (z, dy = 0) => V(0, spritAt(G, z) + dy, z), rr = (z) => lerp(0.108, 0.062, (z - z0) / (tipZ - z0));
  const steeve = Math.atan2(spritAt(G, tipZ) - spritAt(G, bow), G.sprit), zs = bow + 0.6 * G.sprit, band = (z, w = 0.06) => B.geo(new THREE.CylinderGeometry(rr(z) + 0.012, rr(z) + 0.012, w, 8), C.metal, B.at(0, spritAt(G, z), z, Math.PI / 2 - steeve, 0, 0));
  B.tag('sprit');
  B.rod(sp(z0), sp(tipZ - 0.5), rr(z0), rr(tipZ - 0.5), SPRUCE, 8, true);
  B.rod(sp(tipZ - 0.5), sp(tipZ), rr(tipZ - 0.5) + 0.002, rr(tipZ), C.cabin, 8, true);
  band(bow - 0.06, 0.09); band(zs); band(tipZ - 0.07);
  B.tag('bobstay');
  const foot = V(0, 0.3, stemZ(G, 0.3) + 0.01), foot2 = V(0, 0.78, stemZ(G, 0.78) + 0.01), end = sp(zs - 0.14, -1.0), tip = sp(tipZ - 0.08, -rr(tipZ) + 0.01);
  B.rod(sp(zs, -rr(zs) + 0.01), foot, 0.017 * dk, 0.017 * dk, C.wire, 4);                                   // bobstay
  B.rod(sp(zs, -rr(zs) + 0.02), end, 0.024, 0.018, C.metal, 5, true);                                      // dolphin striker
  B.rod(tip, end, 0.011 * dk, 0.011 * dk, C.wire, 4); B.rod(end, foot2, 0.011 * dk, 0.011 * dk, C.wire, 4);   // martingale stay and its back rope
  B.tag('whiskers');
  const wz = bow - 1.6;
  for (const sx of [1, -1]) B.rod(V(0, spritAt(G, tipZ - 0.1) - 0.02, tipZ - 0.1), V(sx * (beamAt(wz) + 0.005), sheerAt(wz) - 0.1, wz), 0.012 * dk, 0.012 * dk, C.wire, 4);
  D.tag('whiskers');
  const fz = bow - 0.9, N = 6;
  for (const sx of [1, -1]) {
    const a = V(sx * (beamAt(fz) + 0.012), sheerAt(fz) - 0.06, fz), b = V(sx * 0.07, spritAt(G, tipZ - 0.2) - rr(tipZ) + 0.005, tipZ - 0.2), pts = [];
    for (let k = 0; k <= N; k++) { const u = k / N, p = a.clone().lerp(b, u); p.y -= 0.6 * 4 * u * (1 - u) * (0.55 + 0.45 * u); pts.push(p); }
    for (let k = 0; k < N; k++) D.rod(pts[k], pts[k + 1], 0.011, 0.011, C.rope, 3);
    for (const k of [3, 5]) D.rod(pts[k], V(sx * 0.04, spritAt(G, pts[k].z) - rr(pts[k].z) + 0.012, pts[k].z), 0.007, 0.007, C.rope, 3);   // stirrups
  }
}
// Brass portholes along the topsides (the cabins below); their glass goes to the glass list (kind 8).
function buildHullPorts(B, G, glass) {
  const dk = HL.dk;
  B.tag('hull');
  for (const z of G.hullPorts || []) {
    const y = sheerAt(z) - 0.36 * dk - 0.26, x = halfBreadth(z, y), fl = Math.atan((halfBreadth(z, y + 0.06) - halfBreadth(z, y - 0.06)) / 0.12), tp = Math.atan((halfBreadth(z + 0.06, y) - halfBreadth(z - 0.06, y)) / 0.12);
    for (const sx of [1, -1]) {
      const rz = -sx * (Math.PI / 2 + fl), ry = sx * tp, nx = sx * Math.cos(fl) * Math.cos(tp), ny = -Math.sin(fl), nz = -Math.sin(tp);
      B.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.026, 12), C.brass, B.at(sx * x + nx * 0.004, y + ny * 0.004, z + nz * 0.004, 0, ry, rz));
      glass.push([sx * x + nx * 0.023, y + ny * 0.023, z + nz * 0.023, 8, ry, rz]);
    }
  }
}

// n + 1 points round the port side of the section at z, from the keel to the sheer, the same girth apart (plank edges).
function girthRow(z, n) {
  const k = keelAt(z), s = sheerAt(z), bm = beamAt(z), p = sectionPow(z), M = 48, xs = [], ys = [], cum = [0], out = [];
  for (let i = 0; i <= M; i++) { const g = i / M; xs.push(bm * g); ys.push(k + (s - k) * Math.pow(g, 1 / p)); if (i) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])); }
  for (let j = 0, m = 0; j <= n; j++) {
    const target = cum[M] * j / n; while (m < M - 1 && cum[m + 1] < target) m++;
    const u = clamp((target - cum[m]) / Math.max(1e-9, cum[m + 1] - cum[m]), 0, 1); out.push(V(lerp(xs[m], xs[m + 1], u), lerp(ys[m], ys[m + 1], u), z));
  }
  return out;
}
// A polygon ([{ p, n }]) cut by the level y: [the part below, the part above].
function splitY(poly, y) {
  const lo = [], hi = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = a.p.y - y, db = b.p.y - y;
    (da >= 0 ? hi : lo).push(a);
    if ((da >= 0) !== (db >= 0)) { const u = da / (da - db), m = { p: a.p.clone().lerp(b.p, u), n: a.n.clone().lerp(b.n, u).normalize() }; lo.push(m); hi.push(m); }
  }
  return [lo, hi];
}
const PAINT_WL = 0.03, PAINT_BOOT = 0.07;   // bottom paint ends just above the water; a thin boot top over it
// A piece of topside painted by height: bottom paint, boot top, then `color`.
const _shade = new THREE.Color();
const shadeOf = (c, k) => '#' + _shade.set(c).multiplyScalar(k).getHexString();   // a colour made darker (k < 1) or lighter
function paintPoly(B, poly, color, flag = 0, strake = -1) {
  const [lo, hi] = splitY(poly, PAINT_WL), [boot, top] = splitY(hi, PAINT_BOOT);
  // (hullFlag: a metal bottom replaces the bottom paint; a varnished plank, strake >= 0, shows its wood in place of the paint)
  B.poly(lo, C.bottom, hullFlag('bottom', flag)); B.poly(boot, C.boot, flag); B.poly(top, color, strake >= 0 && FIN.wood ? -(101.5 + strake) : flag);
}
// The skin of a small hull. o: { sub (stations between control stations), strakes, lap (m: clinker planks, each standing
// this proud of the one below; 0 = a smooth skin), sheerN (top strakes in the stripe colour), inner (colour of the inside
// of an open boat, or null), thick, transom (colour above the paint), cap: [out, in, up] of the gunwale, lapShade (optional,
// clinker planks only: { tone: each strake's shade varies by this much, band: the top part of a plank in its upper neighbour's
// shadow, shadow: how dark that is, edge: how dark the lap's own lower edge is }) }.
// Returns { zs, row(i) -> points, nor(i) -> normals } of the fair surface for what is built on it.
function buildSmallSkin(B, o) { return drain(buildSmallSkinSteps(B, o, false)); }
// The same skin in steps (Phase 14: a fjord boat's fit-out was 34 to 48 ms in one frame, most of it this skin): a generator that
// yields, when fine, after every SKIN_ROWS stations of planking and between the parts after it, and returns what buildSmallSkin
// returns. The same code runs either way, so the skin is the same; refitBoatModelSteps keeps the module state across the yields.
const SKIN_ROWS = 8;
function* buildSmallSkinSteps(B, o, fine = true) {
  const zs = [];
  { const Z = HL.Z; for (let i = 0; i < Z.length - 1; i++) for (let k = 0; k < o.sub; k++) zs.push(lerp(Z[i], Z[i + 1], k / o.sub)); zs.push(Z[Z.length - 1]); }
  for (const z of o.cuts || []) if (!zs.some((q) => Math.abs(q - z) < 1e-4)) zs.push(z);
  zs.sort((a, b) => a - b);
  const SH = C.wale || C.stripe;   // her sheer strake's paint (hulls.js)
  const n = o.strakes, pt = [], mir = (p) => V(-p.x, p.y, p.z); for (const z of zs) { if (DUE()) yield; pt.push(girthRow(z, n)); }
  if (DUE()) yield; const nor = pt.map((row, i) => row.map((p, r) => {
    const a = pt[Math.max(0, i - 1)][r], b = pt[Math.min(zs.length - 1, i + 1)][r], c = row[Math.max(0, r - 1)], d = row[Math.min(n, r + 1)];
    const q = new THREE.Vector3().subVectors(d, c).cross(new THREE.Vector3().subVectors(b, a));
    if (q.lengthSq() < 1e-12) q.set(1, -0.3, 0.2);
    return q.normalize();
  }));
  B.tag('hull'); if (o.warp) B.warp(o.warp);   // (a drawn curve for the ends, over the same lines)
  const lap = o.lap || 0, fl = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let i = 0; i < zs.length - 1; i++) { if (fine && i && i % SKIN_ROWS === 0 || DUE()) yield; for (let r = 0; r < n; r++) {
    const col = r >= n - (o.sheerN || 0) ? SH : C.hull;
    for (const sx of [1, -1]) {
      const P = (j, q, out) => { const p = pt[j][q], m = nor[j][q]; return V(sx * (p.x + m.x * out), p.y + m.y * out, p.z + m.z * out); }, N = (j, q) => V(sx * nor[j][q].x, nor[j][q].y, nor[j][q].z);
      const a = P(i, r, lap), b = P(i, r + 1, 0), c = P(i + 1, r + 1, 0), d = P(i + 1, r, lap);
      let na = N(i, r), nb = N(i, r + 1), nc = N(i + 1, r + 1), nd = N(i + 1, r);
      if (lap) {   // a flat plank: one normal, kept pointing outboard
        fl.crossVectors(e1.subVectors(b, a), e2.subVectors(d, a)); if (fl.lengthSq() < 1e-14) fl.crossVectors(e1.subVectors(c, a), e2.subVectors(d, a));
        fl.normalize(); if (fl.dot(na) < 0) fl.negate(); na = nb = nc = nd = fl.clone();
      }
      const sk = col === SH ? -1 : r;   // (the sheer strakes in the stripe colour stay painted)
      const LS = o.lapShade;   // (fjordboat.js: each strake a shade of its own, and the shadow its upper neighbour's lap casts on it)
      if (LS && lap) {
        const pc = shadeOf(col, 1 + LS.tone * Math.sin(r * 2.4 + 0.7)), f = r < n - 1 ? 1 - LS.band : 1;
        const b2 = f < 1 ? a.clone().lerp(b, f) : b, c2 = f < 1 ? d.clone().lerp(c, f) : c;
        paintPoly(B, [{ p: a, n: na }, { p: b2, n: nb }, { p: c2, n: nc }, { p: d, n: nd }], pc, 0, sk);
        if (f < 1) paintPoly(B, [{ p: b2, n: na }, { p: b, n: nb }, { p: c, n: nc }, { p: c2, n: nd }], shadeOf(pc, LS.shadow), 0, sk);   // in the shadow of the lap above
      } else paintPoly(B, [{ p: a, n: na }, { p: b, n: nb }, { p: c, n: nc }, { p: d, n: nd }], col, 0, sk);
      if (lap && r > 0) {   // the plank's lower edge, standing proud of the plank below
        const dn = V(0, -1, 0).addScaledVector(na, 0.3).normalize();
        paintPoly(B, [{ p: P(i, r, 0), n: dn }, { p: a, n: dn }, { p: d, n: dn }, { p: P(i + 1, r, 0), n: dn }], LS ? shadeOf(col, LS.edge) : col, 0, sk);
      }
    }
  } }
  if (fine) yield;
  // Transom, painted like the sides (varnished above the paint on the dinghy).
  { const back = V(0, 0, -1), row = pt[0], mid = { p: V(0, (row[0].y + row[n].y) / 2, zs[0]), n: back };
    for (let r = 0; r < n; r++) for (const sx of [1, -1]) paintPoly(B, [mid, { p: V(sx * row[r].x, row[r].y, zs[0]), n: back }, { p: V(sx * row[r + 1].x, row[r + 1].y, zs[0]), n: back }], o.transom || C.hull);
    paintPoly(B, [mid, { p: row[n].clone(), n: back }, { p: mir(row[n]), n: back }], o.transom || C.hull); }
  // The inside of an open boat: a second skin a plank's thickness in, and the inside of the transom.
  if (o.inner) {
    const th = o.thick || 0.016, I = (i, r, sx) => { const p = pt[i][r], m = nor[i][r]; return V(sx * Math.max(0, p.x - m.x * th), p.y - m.y * th + (r === 0 ? th : 0), p.z - m.z * th * 0.5); };
    for (let i = 0; i < zs.length - 1; i++) { if (DUE()) yield; for (let r = 0; r < n; r++) for (const sx of [1, -1]) {
      const M = (j, q) => V(-sx * nor[j][q].x, -nor[j][q].y, -nor[j][q].z);
      B.quad(I(i, r, sx), I(i, r + 1, sx), I(i + 1, r + 1, sx), I(i + 1, r, sx), o.inner, M(i, r), M(i, r + 1), M(i + 1, r + 1), M(i + 1, r), DRY);
    } }
    const fwd = V(0, 0, 1), z = zs[0] + 0.022, row = pt[0], mid = V(0, (row[0].y + row[n].y) / 2, z);
    for (let r = 0; r < n; r++) for (const sx of [1, -1]) B.tri(mid, V(sx * row[r].x, row[r].y, z), V(sx * row[r + 1].x, row[r + 1].y, z), o.transom || o.inner, fwd, fwd, fwd, DRY);
    B.tri(mid, V(row[n].x, row[n].y, z), V(-row[n].x, row[n].y, z), o.transom || o.inner, fwd, fwd, fwd, DRY);
  }
  if (DUE()) yield;
  // Gunwale: a rubbing strake outside, a capping on top, an inwale inside.
  B.tag('cap');
  { const [co, ci, cu] = o.cap, upN = V(0, 1, 0);
    for (let i = 0; i < zs.length - 1; i++) for (const sx of [1, -1]) {
      const cap = (z) => { const bm = beamAt(z), s = sheerAt(z) + cu; return [V(sx * (bm + co), s - 0.045, z), V(sx * (bm + co), s, z), V(sx * Math.max(0, bm - ci), s, z), V(sx * Math.max(0, bm - ci), s - 0.04, z)]; };
      const p = cap(zs[i]), q = cap(zs[i + 1]), outN = V(sx, 0, 0), inN = V(-sx, 0, 0), dnN = V(0, -1, 0);
      B.quad(p[0], q[0], q[1], p[1], C.trim, outN, outN, outN, outN, DRY); B.quad(p[1], q[1], q[2], p[2], C.trim, upN, upN, upN, upN, DRY);
      B.quad(p[2], q[2], q[3], p[3], C.trim, inN, inN, inN, inN, DRY);
      B.quad(V(sx * beamAt(zs[i]), p[0].y, zs[i]), p[0], q[0], V(sx * beamAt(zs[i + 1]), q[0].y, zs[i + 1]), C.trim, dnN, dnN, dnN, dnN, DRY);
    }
    const z0 = zs[0], bm = beamAt(z0), s = sheerAt(z0) + cu;   // across the top of the transom
    B.box(2 * bm + 2 * co, 0.045, 0.05, C.trim, 0, s - 0.0225, z0 + 0.012); }
  if (DUE()) yield;
  // Stem, keel strip and a skeg aft.
  B.tag('hull');
  { const bow = HL.bow, zk = zs.filter((z) => z > bow - (o.stemL || 0.7));
    for (let i = 0; i < zk.length - 1; i++) B.rod(V(0, keelAt(zk[i]) - 0.004, zk[i] + 0.006), V(0, keelAt(zk[i + 1]) - 0.004, zk[i + 1] + 0.006), 0.022, 0.022, C.trim, 5, true);
    B.rod(V(0, keelAt(bow) - 0.01, bow + 0.006), V(0, sheerAt(bow) + 0.05, bow + 0.012), 0.024, 0.02, C.trim, 5, true);
    const za = zs.filter((z) => z <= bow - (o.stemL || 0.7) + 1e-6), dn = V(0, -1, 0);
    for (let i = 0; i < za.length - 1; i++) for (const sx of [1, -1]) {   // the keel strip: a flat band under the garboards
      const a = za[i], b = za[i + 1], w = 0.028, h = 0.03, ya = keelAt(a), yb = keelAt(b), sN = V(sx, 0, 0);
      B.quad(V(sx * w, ya + 0.004, a), V(sx * w, ya - h, a), V(sx * w, yb - h, b), V(sx * w, yb + 0.004, b), C.bottom, sN, sN, sN, sN);
      if (sx > 0) B.quad(V(w, ya - h, a), V(-w, ya - h, a), V(-w, yb - h, b), V(w, yb - h, b), C.bottom, dn, dn, dn, dn);
    }
    if (o.skeg) {   // a faired skeg: deepest at the sternpost, its foot sweeping up forward in a curve to the keel; thicker at the root, a rounded after edge
      const [sz0, sz1, depth] = o.skeg, NZ = 8, NY = 3, top = (z) => keelAt(z) - 0.01;
      const foot = (u) => lerp(-depth, keelAt(sz1) - 0.03, Math.pow(u, 1.6)), at = (i, j) => { const u = i / NZ, z = lerp(sz0, sz1, u), y = lerp(top(z), foot(u), j / NY); return [z, y, 0.026 - 0.012 * j / NY - 0.006 * u]; };
      for (const sx of [1, -1]) for (let i = 0; i < NZ; i++) for (let j = 0; j < NY; j++) {
        const P = (a, b) => { const [z, y, t] = at(a, b); return V(sx * t, y, z); }, m = V(sx, 0, 0);
        B.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), C.bottom, m, m, m, m, hullFlag('bottom'));
      }
      for (let i = 0; i < NZ; i++) { const [za, ya, ta] = at(i, NY), [zb, yb, tb] = at(i + 1, NY), n = V(0, -1, 0.3 * (yb - ya) / (zb - za)).normalize();
        B.quad(V(ta, ya, za), V(tb, yb, zb), V(-tb, yb, zb), V(-ta, ya, za), C.bottom, n, n, n, n, hullFlag('bottom')); }
      const [z0, y0] = at(0, 0), [, y1] = at(0, NY); B.rod(V(0, y1 + 0.01, z0), V(0, y0, z0), 0.016, 0.02, C.bottom, 6, true);   // the after edge, rounded
    }
  }
  if (o.warp) B.warp(null);
  return { zs, pt, nor, n };
}
const DRY = 0.3;   // aDeck flag: wood or paint inside the boat (the wet line of the topsides is not drawn on it)
// A flat board between two fore-and-aft lines (xe(z): its half width), y thick below top; planked when deck = 1.
function slab(B, z0, z1, top, thick, xe, color, deck = DRY, steps = 4) {
  const up = V(0, 1, 0), dn = V(0, -1, 0);
  for (let k = 0; k < steps; k++) {
    const a = lerp(z0, z1, k / steps), b = lerp(z0, z1, (k + 1) / steps), xa = xe(a), xb = xe(b);
    B.quad(V(xa, top, a), V(xb, top, b), V(-xb, top, b), V(-xa, top, a), color, up, up, up, up, deck);
    B.quad(V(xa, top - thick, a), V(xb, top - thick, b), V(-xb, top - thick, b), V(-xa, top - thick, a), color, dn, dn, dn, dn, DRY);
    for (const sx of [1, -1]) { const m = V(sx, 0, 0); B.quad(V(sx * xa, top, a), V(sx * xb, top, b), V(sx * xb, top - thick, b), V(sx * xa, top - thick, a), color, m, m, m, m, DRY); }
  }
  for (const [z, f] of [[z0, V(0, 0, -1)], [z1, V(0, 0, 1)]]) { const x = xe(z); B.quad(V(x, top, z), V(-x, top, z), V(-x, top - thick, z), V(x, top - thick, z), color, f, f, f, f, DRY); }
}
// A painted non-skid deck: the paint (its colour) and a raised diamond pattern on it, near only (D, tagged `tag`): diamonds
// `step` apart in rows across the deck between -xe(z) and xe(z), z0 to z1, on a deck at y(z); skip(x, z): leave a place clear.
const NONSKID = '#dcd4c2';
function nonSkid(D, tag, xe, z0, z1, y, step, skip = null) {
  D.tag(tag); const up = V(0, 1, 0), r = step * 0.3, col = '#ebe5d6';
  for (let j = 0, z = z0; z <= z1 + 1e-6; j++, z += step * 0.5) {
    const e = xe(z) - r, yy = y(z) + 0.004;
    for (let x = -e + (j % 2) * step * 0.5; x <= e + 1e-6; x += step) { if (skip && skip(x, z)) continue;
      D.quad(V(x, yy, z - r), V(x + r, yy, z), V(x, yy, z + r), V(x - r, yy, z), col, up, up, up, up, DRY); }
  }
}
// A rowlock: a pad on the gunwale, a pin and two horns.
function rowlock(B, x, y, z, rise = 0) {
  if (rise > 0) B.box(0.06, rise, 0.16, C.trim, x, y - 0.053 - rise / 2, z);   // a riser block on the gunwale under the socket
  B.box(0.05, 0.016, 0.13, C.trim, x, y - 0.045, z); B.rod(V(x, y - 0.045, z), V(x, y - 0.01, z), 0.011, 0.011, C.brass, 5, true);
  for (const s of [1, -1]) B.rod(V(x, y - 0.012, z), V(x, y + 0.045, z + s * 0.034), 0.008, 0.007, C.brass, 4, true);
}

// Where rod k stands in its holder (boat space): from a, above the butt, to its tip. trollstrike.js reads it.
function noteRod(G, k, a, tip) { (G.rodTips ??= [])[k] = [tip.x, tip.y, tip.z]; (G.rodButts ??= [])[k] = [a.x, a.y, a.z]; }
function buildDinghy(B, D, R, up, glass) { return drain(buildDinghySteps(B, D, R, up, glass)); }
function* buildDinghySteps(B, D, R, up, glass) {
  const S = SMALL.dinghy, fy = S.floor, seat = S.seat, mz = S.mastZ, inX = (z, y) => Math.max(0.02, halfBreadth(z, y) - 0.02);
  const skin = yield* buildSmallSkinSteps(B, { sub: 4, strakes: 8, lap: 0.011, sheerN: 1, inner: C.cabin, thick: 0.016, transom: C.trim, cap: [0.024, 0.04, 0.012], stemL: 0.62, skeg: [-3.28, -2.2, 0.2] }, false);
  // Steamed ribs inside, a hand apart; floor timbers under the boards.
  if (DUE()) yield;
  D.tag('ribs');
  if (DUE()) yield;
  for (let z = -3.05; z < -0.02; z += 0.25) {
    if (DUE()) yield;
    const rows = [girthRow(z, 10), girthRow(z + 0.03, 10)];
    // each rib point: a finger's width in from the planking, along the section's own normal
    const In = (k, r, sx) => { const row = rows[k], p = row[r], q0 = row[Math.max(0, r - 1)], q1 = row[Math.min(10, r + 1)], tx = q1.x - q0.x, ty = q1.y - q0.y, l = Math.hypot(tx, ty) || 1;
      return V(sx * Math.max(0, p.x - ty / l * 0.026), p.y + tx / l * 0.026, p.z); };
    for (const sx of [1, -1]) for (let r = z > -1.02 && z < -0.58 ? 1 : 0; r < 10; r++) { const m = V(-sx, 0.4, 0).normalize(); D.quad(In(0, r, sx), In(0, r + 1, sx), In(1, r + 1, sx), In(1, r, sx), C.margin, m, m, m, m, DRY); }
  }
  // Floorboards (planked), a little narrower than the bilge.
  if (DUE()) yield;
  B.tag('floor'); slab(B, -2.98, -0.56, fy, 0.014, (z) => Math.max(0.05, halfBreadth(z, fy) - 0.045), C.deck, 1, 8);
  // Stern sheets (the helm's seat), a centre thwart on the daggerboard case, the mast thwart.
  if (DUE()) yield;
  B.tag('cockpit'); slab(B, -3.27, -1.93, seat, 0.028, (z) => inX(z, seat - 0.014), C.trim, 1, 5);
  B.box(0.03, seat - fy - 0.03, 0.03, C.trim, 0, (seat + fy) / 2 - 0.015, -1.96);                               // a post under its forward edge
  if (DUE()) yield;
  B.tag('thwarts'); slab(B, -1.2, -0.98, seat, 0.03, (z) => inX(z, seat - 0.015), C.trim, 1, 1);
  slab(B, mz - 0.13, mz + 0.11, seat + 0.07, 0.03, (z) => inX(z, seat + 0.055), C.trim, 1, 1);
  B.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 10), C.brass, B.at(0, seat + 0.078, mz));                // the mast gate's brass ring
  if (DUE()) yield;
  D.tag('knees');   // hanging knees from each thwart up to the gunwale: grown crooks 3 cm thick, their inner edge hollowed
  if (DUE()) yield;
  for (const [z, y] of [[-1.09, seat], [mz, seat + 0.07]]) for (const sx of [1, -1]) {
    if (DUE()) yield;
    const x0 = inX(z, y), x1 = Math.max(0.03, beamAt(z) - 0.04), ys = sheerAt(z) - 0.03, t = 0.015, N = 4;
    // the outline: along the thwart from its foot inboard, up the planking to the gunwale, and back down the hollow inner edge
    const pts = [[x0 - 0.17, y + 0.002], [x0, y + 0.002], [x1, ys]];
    for (let k = 1; k < N; k++) { const u = k / N, c = Math.sin(Math.PI * u) * 0.035; pts.push([lerp(x1, x0 - 0.17, u) - c, lerp(ys, y + 0.002, u) + c]); }
    const P = (q, dz) => V(sx * q[0], q[1], z + dz), fz = V(0, 0, 1), bz = V(0, 0, -1);
    for (let k = 1; k + 1 < pts.length; k++) { D.tri(P(pts[0], t), P(pts[k], t), P(pts[k + 1], t), C.margin, fz, fz, fz, DRY); D.tri(P(pts[0], -t), P(pts[k], -t), P(pts[k + 1], -t), C.margin, bz, bz, bz, DRY); }
    for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length], o = V(sx * (b[1] - a[1]), -(b[0] - a[0]), 0).normalize(); if (k === 1) continue;
      D.quad(P(a, t), P(b, t), P(b, -t), P(a, -t), C.margin, o, o, o, o, DRY); }
  }
  // Breasthook and bow sheets (the anchor lies here), quarter knees at the transom.
  if (DUE()) yield;
  B.tag('cap');
  { const upN = V(0, 1, 0), za = HL.bow - 0.5, zb = HL.bow - 0.02, st = 5;
    for (let k = 0; k < st; k++) { const a = lerp(za, zb, k / st), b = lerp(za, zb, (k + 1) / st), y = (z) => sheerAt(z) + 0.004, xa = Math.max(0, beamAt(a) - 0.035), xb = Math.max(0, beamAt(b) - 0.035);
      B.quad(V(xa, y(a), a), V(xb, y(b), b), V(-xb, y(b), b), V(-xa, y(a), a), C.trim, upN, upN, upN, upN, 1); }
    const f = V(0, 0, -1), xa = beamAt(za) - 0.035; B.quad(V(xa, sheerAt(za) + 0.004, za), V(-xa, sheerAt(za) + 0.004, za), V(-xa, sheerAt(za) - 0.03, za), V(xa, sheerAt(za) - 0.03, za), C.trim, f, f, f, f, DRY);
    for (const sx of [1, -1]) { const z0 = HL.stern + 0.02, x = beamAt(z0) - 0.03, y = sheerAt(z0) + 0.004; B.tri(V(sx * x, y, z0), V(sx * (x - 0.2), y, z0), V(sx * (beamAt(z0 + 0.22) - 0.03), sheerAt(z0 + 0.22) + 0.004, z0 + 0.22), C.trim, upN, upN, upN, DRY); } }
  // Daggerboard: its case under the centre thwart, the board through it (deeper and shod with lead with the keel upgrade).
  const kl = up.keel | 0, cz0 = -0.98, cz1 = -0.6;
  if (DUE()) yield;
  B.tag('case'); B.box(0.075, seat - fy, cz1 - cz0, C.trim, 0, (seat + fy) / 2, (cz0 + cz1) / 2); B.box(0.11, 0.022, cz1 - cz0 + 0.04, C.margin, 0, seat + 0.011, (cz0 + cz1) / 2);
  if (DUE()) yield;
  if (!up.stowed) B.tag('keel'); if (!up.stowed) { const dep = [0.6, 0.7, 0.8][kl], top = seat + 0.1;   // (stowed: a ship's boat on chocks, her board unshipped)
    // the board: a plank with its leading edge and foot rounded, its trailing edge straight, a handle at its head
    plate(B, [[-0.655, top], [-0.925, top], [-0.925, -dep + 0.06], [-0.9, -dep + 0.015], [-0.86, -dep], [-0.72, -dep + 0.01], [-0.67, -dep + 0.05], [-0.655, -dep + 0.11]], 0.028, kl ? C.bottom : C.trim);
    B.box(0.07, 0.035, 0.2, C.trim, 0, top + 0.015, -0.79);
    if (kl) B.box(0.05, 0.1 + 0.05 * kl, 0.29, LEAD, 0, -dep + 0.04 + 0.02 * kl, -0.79); }
  // Rowlocks where rowing.js ships the oars, and a bow cleat.
  if (DUE()) yield;
  B.tag('locks'); for (const sx of [1, -1]) rowlock(B, sx * S.locks.x, S.locks.y, S.locks.z);
  if (DUE()) yield;
  D.tag('cleats'); { const z = HL.bow - 0.33, y = sheerAt(z) + 0.004; D.box(0.035, 0.03, 0.035, C.dark, 0, y + 0.015, z); D.box(0.03, 0.02, 0.15, C.dark, 0, y + 0.04, z);
    // the painter: an eye on the stem head, the line in over the breasthook to the cleat and its fall coiled on the bow sheets to starboard
    const eye = V(0, sheerAt(HL.bow) - 0.02, HL.bow + 0.035); D.geo(new THREE.TorusGeometry(0.026, 0.007, 4, 8), C.brass, D.at(eye.x, eye.y, eye.z, 0, Math.PI / 2, 0));
    const over = V(0, sheerAt(HL.bow - 0.06) + 0.035, HL.bow - 0.06), cl = V(0, y + 0.056, z + 0.07);
    D.rod(eye.clone().add(V(0, 0.02, 0)), over, 0.009, 0.009, C.rope, 4); D.rod(over, cl, 0.009, 0.009, C.rope, 4);
    D.rod(cl, V(0, y + 0.056, z - 0.07), 0.01, 0.01, C.rope, 4); D.rod(V(0, y + 0.056, z - 0.07), V(-0.1, y + 0.03, z - 0.1), 0.009, 0.009, C.rope, 4);
    D.geo(new THREE.TorusGeometry(0.06, 0.016, 4, 9), C.rope, D.at(-0.15, y + 0.02, z - 0.13, Math.PI / 2, 0, 0)); D.geo(new THREE.TorusGeometry(0.04, 0.014, 4, 8), C.rope, D.at(-0.15, y + 0.045, z - 0.13, Math.PI / 2, 0, 0)); }
  // the sculling notch: a leather-lined score in the transom's top to port of the rudder head, for an oar over the stern
  { const z = HL.stern + 0.012, y = sheerAt(z); D.box(0.06, 0.03, 0.035, '#4a2f1c', 0.2, y + 0.002, z); }
  // Small gear: a bailer bucket, the painter coiled in the bow, the sheet block on the case.
  if (DUE()) yield;
  D.tag('bucket'); D.geo(new THREE.CylinderGeometry(0.085, 0.065, 0.15, 8, 1, true), C.stripe, D.at(-0.21, fy + 0.076, -1.32)); D.geo(new THREE.CylinderGeometry(0.063, 0.063, 0.01, 8), '#8a3526', D.at(-0.21, fy + 0.008, -1.32));
  if (DUE()) yield;
  D.tag('coils'); D.geo(new THREE.TorusGeometry(0.1, 0.026, 5, 10), C.rope, D.at(0.15, seat + 0.026, -2.98, Math.PI / 2, 0, 0)); D.geo(new THREE.TorusGeometry(0.065, 0.022, 5, 9), C.rope, D.at(0.15, seat + 0.066, -2.98, Math.PI / 2, 0, 0));
  if (DUE()) yield;
  D.tag('blocks'); D.box(0.05, 0.07, 0.05, C.dark, 0, seat + 0.035, cz0 - 0.1); D.geo(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 8), C.brass, D.at(0, seat + 0.04, cz0 - 0.1, 0, 0, Math.PI / 2));
  if (DUE()) yield;
  if (up.winch) { D.tag('winch'); B.tag('winch');   // a ratchet block and a cam cleat for the sheet
    B.geo(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 10), '#e6ecef', B.at(0, seat + 0.025, cz0 - 0.19)); D.box(0.07, 0.025, 0.035, C.stripe, 0, seat + 0.062, cz0 - 0.19); }
  // The mast: unstayed, stepped on the keel through the mast thwart; the halyard down its starboard side to a cleat.
  R.tag('mast0'); R.rod(V(0, keelAt(mz) + 0.03, mz), V(0, S.mastTop, mz), 0.045, 0.028, C.spar, 8, true);
  R.geo(new THREE.CylinderGeometry(0.036, 0.03, 0.05, 8), C.metal, R.at(0, S.mastTop + 0.015, mz));
  R.rod(V(-0.034, S.mastTop - 0.06, mz), V(-0.048, 0.72, mz), 0.006, 0.006, C.rope, 3); R.box(0.024, 0.03, 0.11, C.dark, -0.05, 0.7, mz);
  if (DUE()) yield;
  B.tag('floor'); B.box(0.16, 0.05, 0.16, C.trim, 0, keelAt(mz) + 0.05, mz);                                    // the mast step
  // Rod holders on the quarters (the upgrade), a lantern on a short post, the ensign staff.
  if (DUE()) yield;
  for (let k = 0; k < (up.rods | 0) * 2; k++) {
    if (DUE()) yield;
    const sx = k % 2 ? -1 : 1, i = k >> 1, z = -2.75 + 0.42 * i, x = sx * (beamAt(z) - 0.012), y = sheerAt(z) + 0.012;
    B.tag('rodholders'); D.tag('rodholders'); B.rod(V(x, y - 0.14, z), V(x + sx * 0.03, y + 0.1, z - 0.03), 0.026, 0.026, C.dark, 6);
    B.tag('rods'); const a = V(x + sx * 0.024, y + 0.05, z - 0.024), tip = V(x + sx * (0.55 + 0.2 * i), y + 1.0 - 0.2 * i, z - 0.42); noteRod(RIG[4], k, a, tip);
    B.rod(a, tip, 0.012, 0.005, '#b98a4a', 4); const r = a.clone().lerp(tip, 0.2); D.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.028, 8), C.brass, D.at(r.x, r.y - 0.035, r.z, 0, 0, Math.PI / 2));
  }
  if (DUE()) yield;
  if (!up.stowed) { const [lx, ly, lz] = lanternAt(RIG[4]);   // (stowed: the ship carries the lantern and the ensign)
    B.tag('lanternpole'); B.rod(V(lx, seat - 0.01, lz), V(lx, ly - 0.085, lz), 0.02, 0.017, C.trim, 5); B.geo(new THREE.CylinderGeometry(0.02, 0.085, 0.06, 8), C.brass, B.at(lx, ly + 0.11, lz)); B.geo(new THREE.CylinderGeometry(0.07, 0.062, 0.03, 8), C.brass, B.at(lx, ly - 0.095, lz));
    B.tag('staff'); B.rod(V(-lx, seat - 0.01, lz), V(-lx, 1.08, lz), 0.014, 0.01, C.spar, 5, true); B.geo(new THREE.SphereGeometry(0.02, 6, 4), C.brass, B.at(-lx, 1.09, lz)); }
  if (DUE()) yield;
  if (up.lights) { B.tag('lights'); D.tag('lights');   // a hurricane lamp hung from the mast under the yard, a masthead light
    const y = S.boomY - 0.42, z = mz - 0.14; B.rod(V(0, y + 0.2, mz - 0.03), V(0, y + 0.17, z), 0.008, 0.008, C.metal, 3); B.rod(V(0, y + 0.17, z), V(0, y + 0.09, z), 0.006, 0.006, C.metal, 3);
    B.geo(new THREE.CylinderGeometry(0.02, 0.07, 0.05, 6), C.dark, B.at(0, y + 0.09, z)); B.geo(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 6), C.dark, B.at(0, y - 0.085, z));
    // the masthead light stands on a short stalk above the truck: the yard crosses the mast just under the truck in a tack,
    // and with the light sat on the truck the yard brushed it (big-clip-node --turns --fine)
    B.rod(V(0, S.mastTop + 0.03, mz), V(0, S.mastTop + 0.09, mz), 0.008, 0.008, C.metal, 4);
    glass.push([0, y, z, 10]); glass.push([0, S.mastTop + 0.12, mz, 11]); }
  void skin;
}

// A ship's boat (G.shipsBoat, shipsboat.js): the open boat a ship carries, right way up on two chocks on her deck. It is the
// small boat's own model (its lines, its paint as built), without its mast or daggerboard, in a mesh of its own ('ship-boat')
// so that shipsboat.js can hide it while the boat is in the water.
//   G.shipsBoat { small: 'dinghy' (which SMALL boat), z: where her middle sits (boat frame), clear: her keel above the deck,
//                 side: 1 to port (+x) or -1 to starboard, the side she is lowered on, chocks: [dz, dz] the chocks from her middle,
//                 davits: { plan(G, KIT) } instead of chocks: she hangs in davits (barque.js davitPlan: where, the heads, the spar) }
// In davits she also has falls (a mesh of their own, 'ship-boat-falls', made 1 m long and stretched by its scale.y from the
// davit heads down to her slings) and gripes (a child 'ship-boat-gripes' of her mesh); mesh.userData.hang says where, for
// shipsboat.js to lower and hoist her on the falls.
function buildShipsBoat(G, base, mat) { return drain(buildShipsBoatSteps(G, base, mat)); }
function* buildShipsBoatSteps(G, base, mat) {
  const q = G.shipsBoat, ti = RIG.findIndex((g) => g.small === q.small), D = RIG[ti], keepHL = HL, keepCol = { ...C }, keepFin = { ...FIN };
  const dv = q.davits ? q.davits.plan(G, KIT) : null;
  let B = makeBatch(), Db = makeBatch(), probe = null; const R = makeBatch(), yDeck = deckAt(G, q.z), y0 = dv ? dv.keelY : yDeck + q.clear;
  let zc = 0, kz = [], hang = null, at = null;
  try {
    HL = D.lines; Object.assign(C, base); HULLS.paintAsBuilt(C, ti, {}); FIN.wood = FIN.metal = 0;
    zc = (HL.stern + HL.bow) / 2;
    // her lowest point: the skeg's heel at the transom (buildDinghy: skeg 0.2 m down); under each chock, the keel strip or the skeg
    const low = -0.2, under = (z) => { const k = keelAt(z) - 0.036; return z < -2.2 ? Math.min(k, lerp(low, keelAt(-2.2) - 0.034, (z + 3.28) / 1.08)) : k; };
    at = [dv ? dv.x : 0, y0 - low, q.z - zc];
    const m = new THREE.Matrix4().makeTranslation(...at);
    // built twice: once to measure her bottom for the chocks, then for good (the chocks go in her own batch, as one piece with her)
    const build = function* (Bx, Dx, Rx) { Bx.xform(m); Dx.xform(m); Bx.tag('ship-boat'); Dx.tag('ship-boat'); yield* buildDinghySteps(Bx, Dx, Rx, { stowed: 1 }, []); Bx.xform(null); Dx.xform(null); };
    yield* build(B, Db, R); probe = B.mesh(mat);
    B = makeBatch(); Db = makeBatch(); yield* build(B, Db, makeBatch());
    if (!dv) kz = (q.chocks || [-0.8, 0.75]).map((dz) => ({ z: q.z + dz, y: y0 - low + under(zc + dz), w: halfBreadth(zc + dz, under(zc + dz) + 0.1), deck: deckAt(G, q.z + dz) }));
    else {   // in davits: her gunwale under each head, and her sections where the gripes pass round her (her own lines)
      const oy = y0 - low, dz = (z) => z - (q.z - zc);
      hang = { x: dv.x, drop: oy, heads: dv.heads, gun: dv.heads.map((h) => sheerAt(dz(h.z)) + oy), side: dv.side,
        gripes: [q.z - 0.75, q.z + 0.75].map((z) => { const d = dz(z), k = keelAt(d) + oy, g = sheerAt(d) + oy, pts = [];
          for (let i = 0; i <= 6; i++) { const y = lerp(g + 0.03, k + 0.06, i / 6); pts.push([halfBreadth(d, Math.min(y - oy, sheerAt(d))) + 0.08, y]); }
          return { z, k, g, pts }; }) };
    }
  } finally { HL = keepHL; Object.assign(C, keepCol); Object.assign(FIN, keepFin); }
  yield;
  // the chocks: a timber across the deck under each end (q.chocks: where, from her middle), her bottom resting on it. Each one's
  // top is found on the boat as built (her keel strip, skeg or plate there, whatever the small boat's lines make them), 4 mm
  // under her lowest point over the chock's width: no clash.
  { const P = probe.geometry.attributes.position, I = probe.geometry.index, n = I ? I.count : P.count, ix = (i) => (I ? I.getX(i) : i);
    for (const k of kz) {
      yield;
      // centred on the nearest of her own bottom stations (a vertex of hers then sits right over the chock's top), and the top
      // put under her skin wherever it spans the chock's footprint (her bottom sampled through its triangles, not only at corners)
      let best = Infinity, lowV = Infinity;
      for (let i = 0; i < P.count; i++) { const z = P.getZ(i); if (Math.abs(z - k.z) < 0.25 && Math.abs(P.getX(i)) < k.w && P.getY(i) < lowV + 0.03) { if (P.getY(i) < lowV - 0.03 || Math.abs(z - k.z) < Math.abs(best - k.z)) best = z; lowV = Math.min(lowV, P.getY(i)); } }
      if (best < Infinity) k.z = best;
      let lo = k.y;
      for (let t = 0; t < n; t += 3) {
        if (t % 6000 === 0) yield;
        const a = ix(t), b = ix(t + 1), c = ix(t + 2), ax = P.getX(a), az = P.getZ(a), bx = P.getX(b), bz = P.getZ(b), cx = P.getX(c), cz = P.getZ(c);
        if (Math.min(az, bz, cz) > k.z + 0.08 || Math.max(az, bz, cz) < k.z - 0.08 || Math.min(ax, bx, cx) > k.w + 0.06 || Math.max(ax, bx, cx) < -k.w - 0.06) continue;
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-12) continue;
        for (let sx = -1; sx <= 1.001; sx += 0.1) for (let sz = -1; sz <= 1.001; sz += 0.25) {
          const x = sx * (k.w + 0.05), z = k.z + sz * 0.075;
          const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          lo = Math.min(lo, u * P.getY(a) + v * P.getY(b) + w * P.getY(c));
        }
      }
      for (let i = 0; i < P.count; i++) if (Math.abs(P.getZ(i) - k.z) < 0.075 && Math.abs(P.getX(i)) < k.w + 0.05) lo = Math.min(lo, P.getY(i));
      k.top = lo - 0.004; yield;
    } }
  probe.geometry.dispose();
  if (DUE()) yield;
  B.tag('ship-boat');
  if (DUE()) yield;
  const chock0 = B.triangles * 3;
  for (const k of kz) { const h = k.top - k.deck + 0.02; B.box(2 * k.w + 0.1, h, 0.14, C.trim, 0, k.deck + h / 2 - 0.02, k.z); }
  let falls = null, gripes = null, extra = 0;
  if (DUE()) yield;
  if (hang) {
    // the lower blocks on her slings, under each davit head
    B.tag('ship-boat-falls');   // (the blocks and slings go with the falls: they hang from them)
    const yb = Math.max(...hang.gun) + 0.3;
    hang.heads.forEach((h, i) => { B.box(0.1, 0.2, 0.09, '#3a3632', h.x, yb, h.z); B.rod(V(h.x, yb - 0.1, h.z), V(h.x, hang.gun[i] - 0.03, h.z), 0.012, 0.012, C.rope, 4); });   // (each sling hooked into her gunwale)
    // the falls: from under each head block (y 0 of their mesh) 1 m down, stretched to their length by scale.y
    const F = makeBatch(); F.tag('ship-boat-falls');
    for (const h of hang.heads) for (const dx of [-0.035, 0.035]) F.rod(V(h.x + dx, 0, h.z), V(h.x + dx, -1, h.z), 0.011, 0.011, C.rope, 4);
    falls = F.mesh(mat); falls.name = 'ship-boat-falls';
    hang.top = hang.heads[0].y - 0.26; hang.fall0 = hang.top - (Math.max(...hang.gun) + 0.4);
    falls.position.y = hang.top; falls.scale.y = hang.fall0;
    // the gripes: two bands from the spar over her outboard gunwale, round her bottom and back up her inboard side
    const Gr = makeBatch(); Gr.tag('ship-boat');
    const sx = hang.side, xs = (G.shipsBoat.davits.plan(G, KIT)).sparX, ys = (G.shipsBoat.davits.plan(G, KIT)).sparY;
    for (const g of hang.gripes) {
      const out = g.pts.map(([hb, y]) => V(hang.x + sx * hb, y, g.z)), inn = g.pts.slice().reverse().map(([hb, y]) => V(hang.x - sx * hb, y, g.z));
      const path = [V(xs + sx * 0.08, ys + 0.03, g.z), V(hang.x, g.g + 0.12, g.z), ...out, V(hang.x, g.k - 0.14, g.z), ...inn, V(xs + sx * 0.08, ys - 0.03, g.z)];
      for (let i = 1; i < path.length; i++) Gr.rod(path[i - 1], path[i], 0.014, 0.014, '#cbbf9f', 4);
    }
    gripes = Gr.mesh(mat); gripes.name = 'ship-boat-gripes';
    extra = F.triangles + Gr.triangles;
  }
  const mesh = B.mesh(mat); mesh.name = 'ship-boat'; mesh.userData.at = at; if (kz.length) mesh.userData.chocks = [chock0, B.triangles * 3 - chock0];   // (where the small boat's own origin sits in the ship, and which vertices are the chocks: shipsboat.js)
  const det = Db.mesh(mat); det.name = 'ship-boat-detail'; mesh.add(det);
  if (DUE()) yield;
  if (gripes) mesh.add(gripes);
  if (DUE()) yield;
  if (hang) mesh.userData.hang = hang;
  return { mesh, falls, triangles: B.triangles + Db.triangles + extra };
}

function buildSkiff(B, D, R, up, glass, G) { return drain(buildSkiffSteps(B, D, R, up, glass, G)); }
function* buildSkiffSteps(B, D, R, up, glass, G) {
  const S = SMALL.skiff, dy = deckHeight, sole = S.sole, zA = S.wellAft, zF = S.wellFwd, m = G.masts[0], BLUE = '#2f5d8a', WHITE = '#f4f1ea';
  const wellX = (z) => Math.min(S.wellW, halfBreadth(z, sole) - 0.05, deckEdge(z) - 0.16);
  const MW = S.motorWell;
  const skin = yield* buildSmallSkinSteps(B, { sub: 4, strakes: 12, lap: 0, sheerN: 1, inner: null, transom: null, cap: [0.03, 0.05, 0.02], stemL: 0.8, skeg: [-3.28, -1.9, 0.2], cuts: [zA, zF, MW.z1] }, false);
  const zs = skin.zs, upN = V(0, 1, 0);
  // Casting decks fore and aft (planked), side decks along the cockpit well, the well's sides, sole and bulkheads; right aft,
  // the outboard well let into the after deck under the poling platform.
  if (DUE()) yield;
  for (let i = 0; i < zs.length - 1; i++) {
    if (DUE()) yield;
    const a = zs[i], b = zs[i + 1], zc = (a + b) / 2, open = zc > zA && zc < zF, mw = zc < MW.z1;
    const col = (z) => { const e = deckEdge(z), mg = Math.min(0.07, e * 0.5), y = dy(z), w = open ? wellX(z) : mw ? MW.w : 0; return [V(e, y, z), V(e - mg, y, z), V(w, y, z), V(-w, y, z), V(mg - e, y, z), V(-e, y, z)]; };
    const p = col(a), q = col(b);
    B.tag('deck');
    B.quad(p[0], q[0], q[1], p[1], C.margin, upN, upN, upN, upN, 1); B.quad(p[4], q[4], q[5], p[5], C.margin, upN, upN, upN, upN, 1);
    B.quad(p[1], q[1], q[2], p[2], C.deck, upN, upN, upN, upN, 1); B.quad(p[3], q[3], q[4], p[4], C.deck, upN, upN, upN, upN, 1);
    if (mw) {   // the outboard well: its sides and floor (the transom closes it aft)
      for (const sx of [1, -1]) { const n = V(-sx, 0, 0); B.quad(V(sx * MW.w, dy(a), a), V(sx * MW.w, dy(b), b), V(sx * MW.w, MW.y, b), V(sx * MW.w, MW.y, a), C.cabin, n, n, n, n, DRY); }
      B.quad(V(MW.w, MW.y, a), V(MW.w, MW.y, b), V(-MW.w, MW.y, b), V(-MW.w, MW.y, a), C.cabin, upN, upN, upN, upN, DRY);
    } else if (!open) B.quad(p[2], q[2], q[3], p[3], C.deck, upN, upN, upN, upN, 1);
    else { B.tag('cockpit');
      for (const sx of [1, -1]) { const n = V(-sx, 0, 0), wa = wellX(a), wb = wellX(b); B.quad(V(sx * wa, dy(a), a), V(sx * wb, dy(b), b), V(sx * wb, sole, b), V(sx * wa, sole, a), C.cabin, n, n, n, n, DRY); }
      B.quad(V(wellX(a), sole, a), V(wellX(b), sole, b), V(-wellX(b), sole, b), V(-wellX(a), sole, a), C.deck, upN, upN, upN, upN, 1); }
  }
  if (DUE()) yield;
  B.tag('cockpit');
  if (DUE()) yield;
  for (const [z, f] of [[zA, V(0, 0, 1)], [zF, V(0, 0, -1)]]) { const w = wellX(z); B.quad(V(w, dy(z), z), V(-w, dy(z), z), V(-w, sole, z), V(w, sole, z), C.cabin, f, f, f, f, DRY); }
  // The helm's cushion on the edge of the after deck, and a locker door under it.
  { const y = dy(-2.15); B.box(1.16, 0.065, 0.36, BLUE, 0, y + 0.0325, -2.14); D.tag('door'); D.box(0.5, 0.15, 0.012, C.trim, 0, (y + sole) / 2 + 0.01, zA + 0.008); D.box(0.05, 0.02, 0.012, C.brass, 0, (y + sole) / 2 + 0.05, zA + 0.02); }
  // A thwart across the well (the trimmer's seat, the sheet block on it), the centreboard case and the board under her.
  const thY = sole + SEAT_UP, kl = up.keel | 0;
  if (DUE()) yield;
  B.tag('thwarts'); slab(B, -1.17, -0.93, thY, 0.035, (z) => wellX(z) + 0.05, C.trim, 1, 1);
  if (DUE()) yield;
  B.tag('case'); B.box(0.08, 0.3 - 0.0, 0.98, C.trim, 0, sole + 0.15, -0.44); B.box(0.12, 0.022, 1.02, C.margin, 0, sole + 0.311, -0.44);
  if (DUE()) yield;
  B.tag('keel'); { const dep = [0.26, 0.36, 0.46][kl];
    B.box(0.026, dep + 0.2, 0.62, kl ? C.bottom : C.trim, 0, keelAt(-0.45) + 0.1 - dep / 2, -0.45); if (kl) B.box(0.05, 0.07 + 0.03 * kl, 0.64, LEAD, 0, keelAt(-0.45) - dep + 0.04, -0.45); }
  if (DUE()) yield;
  D.tag('blocks'); D.box(0.06, 0.08, 0.05, C.dark, 0, thY + 0.04, -0.96); D.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 8), C.brass, D.at(0, thY + 0.045, -0.96, 0, 0, Math.PI / 2));
  m.sheet = { y: thY + 0.09, z: -0.96 };
  if (DUE()) yield;
  if (up.winch) { B.tag('winch'); D.tag('winch'); for (const sx of [1, -1]) { B.geo(new THREE.CylinderGeometry(0.05, 0.06, 0.09, 10), '#e6ecef', B.at(sx * 0.3, thY + 0.045, -1.05)); D.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), C.brass, D.at(sx * 0.3, thY + 0.1, -1.05)); } }
  // The outboard well's forward face, a varnished lip round it and a drain in its floor.
  { B.tag('deck'); const f = V(0, 0, 1), z = MW.z1, y = dy(z); B.quad(V(MW.w, y, z), V(-MW.w, y, z), V(-MW.w, MW.y, z), V(MW.w, MW.y, z), C.cabin, f, f, f, f, DRY);
    for (const sx of [1, -1]) B.box(0.03, 0.022, z - HL.stern - 0.02, C.trim, sx * (MW.w + 0.015), dy(-3.1) + 0.011, (z + HL.stern) / 2 + 0.01);
    B.box(2 * MW.w + 0.06, 0.022, 0.03, C.trim, 0, y + 0.011, z + 0.015);
    D.tag('deck'); D.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 8), C.dark, D.at(0, MW.y + 0.004, (z + HL.stern) / 2)); }
  // The poling platform over the outboard well: a top of painted non-skid on a welded tube frame, four raked legs on
  // footplates, a brace each side, a cross bar aft and a step forward with its own non-skid tread, a toe rail on each side.
  { const P = S.plat, yd = dy(-3.0), feet = [], heads = [], TUBE = '#d6dde0', yt = P.y - 0.035 - 0.02;
    B.tag('pplat'); slab(B, P.z0, P.z1, P.y, 0.035, () => P.w, NONSKID, DRY, 1);
    for (const [a, b] of [[V(P.w - 0.02, yt, P.z0 + 0.02), V(P.w - 0.02, yt, P.z1 - 0.02)], [V(-P.w + 0.02, yt, P.z0 + 0.02), V(-P.w + 0.02, yt, P.z1 - 0.02)],
      [V(P.w - 0.02, yt, P.z0 + 0.02), V(-P.w + 0.02, yt, P.z0 + 0.02)], [V(P.w - 0.02, yt, P.z1 - 0.02), V(-P.w + 0.02, yt, P.z1 - 0.02)]]) B.rod(a, b, 0.02, 0.02, TUBE, 6, true);   // the frame under the top
    for (const sx of [1, -1]) for (const fwd of [0, 1]) { const f = V(sx * 0.52, yd - 0.01, fwd ? P.z1 + 0.04 : P.z0 + 0.03), h = V(sx * (P.w - 0.03), yt, fwd ? P.z1 - 0.03 : P.z0 + 0.04); feet.push(f); heads.push(h);
      B.rod(f, h, 0.024, 0.022, TUBE, 7, true); B.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 8), C.metal, B.at(f.x, yd + 0.007, f.z));
      D.tag('pplat'); for (const dz of [-0.03, 0.03]) D.geo(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 5), C.dark, D.at(f.x + sx * 0.03, yd + 0.016, f.z + dz)); B.tag('pplat'); }   // (the footplates' bolts)
    for (const sx of [0, 2]) { const a = feet[sx].clone().lerp(heads[sx], 0.5), b = feet[sx + 1].clone().lerp(heads[sx + 1], 0.5); B.rod(a, b, 0.016, 0.016, TUBE, 6); }   // fore-and-aft braces
    { const a = feet[0].clone().lerp(heads[0], 0.7), b = feet[2].clone().lerp(heads[2], 0.7); B.rod(a, b, 0.016, 0.016, TUBE, 6); }   // the cross bar aft
    { const a = feet[1].clone().lerp(heads[1], 0.46), b = feet[3].clone().lerp(heads[3], 0.46), c = a.clone().lerp(b, 0.5);   // the step: a bar with a tread on it
      B.rod(a, b, 0.02, 0.02, TUBE, 6); B.box(Math.abs(a.x - b.x) - 0.08, 0.025, 0.14, NONSKID, c.x, c.y + 0.032, c.z - 0.035); B.box(Math.abs(a.x - b.x) - 0.08, 0.02, 0.02, TUBE, c.x, c.y + 0.012, c.z - 0.035); }
    for (const sx of [1, -1]) B.box(0.03, 0.03, P.z1 - P.z0 - 0.02, C.trim, sx * (P.w - 0.015), P.y + 0.012, (P.z0 + P.z1) / 2);   // toe rails
    nonSkid(D, 'pplat', (z) => P.w - 0.05, P.z0 + 0.05, P.z1 - 0.05, () => P.y, 0.06); }
  // The casting deck forward: a painted panel with a non-skid pattern on the foredeck, clear of the hatch and the coil.
  { B.tag('deck'); const z0 = zF + 0.1, z1 = 2.22, xe = (z) => Math.max(0.05, deckEdge(z) - 0.12), yp = (z) => dy(z) + 0.01, n = 8, f = V(0, 0, -1);
    for (let k = 0; k < n; k++) { const a = lerp(z0, z1, k / n), b = lerp(z0, z1, (k + 1) / n);   // the panel follows the deck's rise to the bow
      B.quad(V(xe(a), yp(a), a), V(xe(b), yp(b), b), V(-xe(b), yp(b), b), V(-xe(a), yp(a), a), NONSKID, upN, upN, upN, upN, DRY);
      for (const sx of [1, -1]) { const m = V(sx, 0, 0); B.quad(V(sx * xe(a), yp(a), a), V(sx * xe(b), yp(b), b), V(sx * xe(b), dy(b) - 0.004, b), V(sx * xe(a), dy(a) - 0.004, a), C.trim, m, m, m, m, DRY); } }
    B.quad(V(xe(z0), yp(z0), z0), V(-xe(z0), yp(z0), z0), V(-xe(z0), dy(z0) - 0.004, z0), V(xe(z0), dy(z0) - 0.004, z0), C.trim, f, f, f, f, DRY);
    nonSkid(D, 'deck', (z) => xe(z) - 0.04, z0 + 0.04, z1 - 0.04, yp, 0.07, (x, z) => (Math.abs(x) < 0.27 && Math.abs(z - 1.72) < 0.24) || Math.hypot(x - 0.3, z - 1.28) < 0.17); }
  // The rub rail: a varnished half-round under the gunwale's outer edge, a brass strip let into its face (near only).
  { const zr = zs.filter((z) => z < HL.bow - 0.12);
    for (let i = 0; i < zr.length - 1; i++) for (const sx of [1, -1]) {
      const at = (z, o) => V(sx * (beamAt(z) + 0.03 + o), sheerAt(z) - 0.035, z);
      B.tag('cap'); B.rod(at(zr[i], 0.004), at(zr[i + 1], 0.004), 0.022, 0.022, C.margin, 6, i === 0);
      D.tag('cap'); D.rod(at(zr[i], 0.024), at(zr[i + 1], 0.024), 0.006, 0.006, C.brass, 4); } }
  // The push pole in clips along the starboard side deck: a fork at its foot over the stern, a point forward.
  if (DUE()) yield;
  D.tag('pole'); { const a = V(-0.86, dy(-2.9) + 0.055, -3.62), b = V(-0.715, dy(1.05) + 0.055, 1.05), d = b.clone().sub(a).normalize();
    D.rod(a, b, 0.019, 0.016, '#d9c9a0', 7, true);
    D.rod(a.clone().addScaledVector(d, -0.01), a.clone().addScaledVector(d, 0.12), 0.024, 0.021, '#3a3a36', 6, true);   // the foot's ferrule
    for (const sx of [1, -1]) D.rod(a, a.clone().addScaledVector(d, -0.16).add(V(sx * 0.07, -0.01, 0)), 0.013, 0.009, '#3a3a36', 5, true);   // its fork
    D.rod(b, b.clone().addScaledVector(d, 0.14), 0.016, 0.004, '#3a3a36', 5, true);   // the point
    for (const u of [0.12, 0.47, 0.82]) { const c = a.clone().lerp(b, u); D.box(0.07, 0.04, 0.05, C.trim, c.x, c.y - 0.035, c.z); D.box(0.012, 0.045, 0.05, C.dark, c.x - 0.03, c.y - 0.005, c.z); D.box(0.012, 0.045, 0.05, C.dark, c.x + 0.03, c.y - 0.005, c.z); } }   // chocks with their rubber jaws
  // Rod tubes under the port side deck: two tubes along the well's side, a rod in each, its reel and butt aft.
  { const x = Math.min(wellX(-1.78), wellX(-0.25)) - 0.05, ROD = '#b98a4a';
    for (const [k, y] of [[0, sole + 0.13], [1, sole + 0.22]]) {
      const za = -1.78 + 0.08 * k, zb = -0.25;
      D.tag('rodholders'); D.rod(V(x, y, za), V(x, y, zb), 0.026, 0.026, C.dark, 7, true);
      for (const z of [za + 0.15, zb - 0.1]) D.box(0.04, 0.05, 0.03, C.metal, x + 0.022, y, z);   // its clips to the well's side
      D.tag('rods'); D.rod(V(x, y, za - 0.1), V(x, y, za + 0.02), 0.018, 0.018, '#2a2a2a', 6, true);   // the butt
      D.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 8), '#9aa3a8', D.at(x - 0.02, y + 0.01, za - 0.05, 0, 0, Math.PI / 2));   // the reel
      const zt = 0.6; D.rod(V(x, y, zb), V(Math.min(x, wellX(zt) - 0.03), y + 0.02 + 0.03 * k, zt), 0.008, 0.004, ROD, 4); } }
  // The trimmer's thwart is a cooler's lid: the cooler under it, a cushion on top, rope handles at its ends.
  { const z0 = -1.13, z1 = -0.95, h = thY - 0.035 - sole - 0.004, x = 0.3;
    B.tag('thwarts'); B.box(2 * x, h, z1 - z0, WHITE, 0, sole + h / 2, (z0 + z1) / 2); B.box(2 * x + 0.01, 0.03, z1 - z0 + 0.01, BLUE, 0, sole + 0.015, (z0 + z1) / 2);
    B.box(0.42, 0.018, 0.14, BLUE, 0, thY + 0.009, -1.09);
    D.tag('thwarts'); for (const sx of [1, -1]) { D.box(0.02, 0.03, 0.09, C.dark, sx * (x + 0.01), sole + h - 0.06, (z0 + z1) / 2); } }
  // Rowlocks, cleats, the anchor locker hatch, a rope coil and a bait bucket.
  if (DUE()) yield;
  B.tag('locks'); for (const sx of [1, -1]) rowlock(B, sx * S.locks.x, S.locks.y, S.locks.z, S.locks.rise);
  if (DUE()) yield;
  D.tag('cleats'); for (const [x, z] of [[0, 2.28], [0.62, -3.12], [-0.62, -3.12]]) { D.box(0.04, 0.035, 0.04, C.dark, x, dy(z) + 0.017, z); D.box(0.035, 0.022, 0.17, C.dark, x, dy(z) + 0.045, z); }
  if (DUE()) yield;
  D.tag('hatch'); D.box(0.46, 0.02, 0.4, C.trim, 0, dy(1.72) + 0.01, 1.72); D.box(0.38, 0.012, 0.32, C.cabin, 0, dy(1.72) + 0.026, 1.72); D.box(0.08, 0.016, 0.025, C.brass, 0, dy(1.72) + 0.04, 1.58);
  if (DUE()) yield;
  D.tag('coils'); D.geo(new THREE.TorusGeometry(0.08, 0.022, 5, 11), C.rope, D.at(0, dy(2.47) + 0.024, 2.47, Math.PI / 2, 0, 0)); D.geo(new THREE.TorusGeometry(0.045, 0.018, 5, 9), C.rope, D.at(0, dy(2.47) + 0.062, 2.47, Math.PI / 2, 0, 0));
  if (DUE()) yield;
  D.tag('bucket'); D.geo(new THREE.CylinderGeometry(0.1, 0.075, 0.18, 8, 1, true), C.stripe, D.at(-0.57, sole + 0.09, -1.55)); D.geo(new THREE.CylinderGeometry(0.073, 0.073, 0.01, 8), '#8a3526', D.at(-0.57, sole + 0.008, -1.55));   // against the well's side, outboard of the helm's foot
  // The mast: unstayed, stepped on the sole against the foredeck, with a partner at deck height; the pennant staff.
  R.tag('mast0');
  { const y0 = sole, n = 6; for (let k = 0; k < n; k++) { const a = lerp(y0, m.top, k / n), b = lerp(y0, m.top, (k + 1) / n); R.rod(V(0, a, m.z), V(0, b, m.z), mastR(m, a), mastR(m, b), C.spar, 8, k === 0 || k === n - 1); }
    R.geo(new THREE.CylinderGeometry(0.045, 0.036, 0.06, 8), C.metal, R.at(0, m.top + 0.03, m.z)); R.rod(V(0, m.top + 0.04, m.z), V(0, m.top + 0.5, m.z), 0.01, 0.007, C.metal, 4);
    R.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 8), C.metal, R.at(0, m.y, m.z)); }
  if (DUE()) yield;
  B.tag('partners'); B.box(0.22, 0.045, zF - m.z + 0.09, C.trim, 0, dy(zF) - 0.03, (zF + m.z) / 2 - 0.045); B.box(0.17, 0.05, 0.17, C.trim, 0, sole + 0.025, m.z);
  // Lantern on a post on the port quarter, the ensign staff raked over the starboard quarter.
  { const [lx, ly, lz] = lanternAt(G), yd = dy(lz);
    B.tag('lanternpole'); B.rod(V(lx, yd - 0.01, lz), V(lx, ly - 0.085, lz), 0.022, 0.018, C.trim, 5); B.geo(new THREE.CylinderGeometry(0.02, 0.085, 0.06, 8), C.brass, B.at(lx, ly + 0.11, lz)); B.geo(new THREE.CylinderGeometry(0.07, 0.062, 0.03, 8), C.brass, B.at(lx, ly - 0.095, lz));
    B.tag('staff'); B.rod(V(0.74, yd - 0.01, -3.22), V(0.8, 1.12, -3.56), 0.015, 0.01, C.spar, 5, true); B.geo(new THREE.SphereGeometry(0.02, 6, 4), C.brass, B.at(0.8, 1.13, -3.563)); }
  // Upgrades. Rod holders on the after deck's edges; a lamp on the mast; a signal gun on the foredeck; the sounder by
  // the helm; livewell and ice chest in the well against the foredeck.
  if (DUE()) yield;
  for (let k = 0; k < (up.rods | 0) * 2; k++) {
    if (DUE()) yield;
    const sx = k % 2 ? -1 : 1, i = k >> 1, z = -2.3 - 0.36 * i, x = sx * (deckEdge(z) - 0.05 - (sx < 0 ? 0.11 : 0)), y = dy(z);
    B.tag('rodholders'); D.tag('rodholders'); B.rod(V(x, y - 0.02, z), V(x + sx * 0.04, y + 0.22, z - 0.03), 0.028, 0.028, C.dark, 6);
    B.tag('rods'); const a = V(x + sx * 0.025, y + 0.12, z - 0.018), tip = V(x + sx * (0.6 + 0.25 * i), y + 1.25 - 0.25 * i, z - 0.4); noteRod(G, k, a, tip);
    B.rod(a, tip, 0.013, 0.005, '#b98a4a', 4); const r = a.clone().lerp(tip, 0.2); D.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 8), C.brass, D.at(r.x, r.y - 0.036, r.z, 0, 0, Math.PI / 2));
  }
  if (DUE()) yield;
  if (up.lights) { B.tag('lights'); D.tag('lights'); const y = m.y - 0.42, z = m.z + mastR(m, y) + 0.12;
    B.rod(V(0, y + 0.2, m.z + mastR(m, y + 0.2) - 0.01), V(0, y + 0.17, z), 0.008, 0.008, C.metal, 3); B.rod(V(0, y + 0.17, z), V(0, y + 0.09, z), 0.006, 0.006, C.metal, 3);
    B.geo(new THREE.CylinderGeometry(0.02, 0.07, 0.05, 6), C.dark, B.at(0, y + 0.09, z)); B.geo(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 6), C.dark, B.at(0, y - 0.085, z));
    glass.push([0, y, z, 10]); glass.push([0, m.top + 0.1, m.z, 11]); }
  if (DUE()) yield;
  if (up.signal) { B.tag('signal'); D.tag('signal'); const z = 1.55, x = deckEdge(z) - 0.1, y = dy(z), hp = 0.4;
    B.rod(V(x, y - 0.01, z), V(x, y + hp, z), 0.024, 0.02, C.metal, 5, true);
    const a = V(x - 0.1, y + hp + 0.015, z - 0.05), b = V(x + 0.3, y + hp + 0.12, z + 0.14);
    B.rod(a, b, 0.048, 0.034, C.brass, 8, true); B.geo(new THREE.SphereGeometry(0.052, 7, 5), C.brass, B.at(a.x - 0.008, a.y, a.z - 0.004)); }
  if (DUE()) yield;
  if (up.sonar) { B.tag('sonar'); D.tag('sonar'); const z = -1.72, x = 0.815, y = dy(z);
    B.rod(V(x, y - 0.01, z), V(x, y + 0.2, z), 0.014, 0.014, C.metal, 4); B.box(0.24, 0.17, 0.05, C.dark, x, y + 0.27, z, -0.35, 0, 0); glass.push([x, y + 0.27, z - 0.032, 9]);
    let yb = keelAt(-2.4); while (halfBreadth(-2.4, yb) < 0.2 && yb < 0.3) yb += 0.005;
    B.geo(new THREE.CylinderGeometry(0.05, 0.035, 0.05, 8), C.dark, B.at(0.14, yb - 0.012, -2.4)); }
  if (DUE()) yield;
  if (up.livewell) { B.tag('livewell'); D.tag('livewell'); const x = 0.3, z = zF - 0.5;
    B.box(0.36, 0.25, 0.44, '#2a7fa6', x, sole + 0.125, z); B.box(0.385, 0.035, 0.465, WHITE, x, sole + 0.2675, z); D.box(0.18, 0.012, 0.22, '#7fd3e8', x, sole + 0.291, z); }
  if (DUE()) yield;
  if (up.icebox) { B.tag('icebox'); D.tag('icebox'); const x = -0.3, z = zF - 0.5;
    B.box(0.36, 0.25, 0.44, WHITE, x, sole + 0.125, z); B.box(0.385, 0.04, 0.465, BLUE, x, sole + 0.27, z); D.box(0.16, 0.025, 0.035, C.metal, x, sole + 0.3025, z); }
}

// The dinghy's balance lug: boom and yard lie to port of the mast and swing round it. Returns what goes in the boom pivot
// (the pivot stands on the mast's axis at the boom's height, unscaled): the boom's mesh, the yard's mesh (shapeQuadSail
// carries it), and the sail's four corners for mesh.userData.quad.
function buildLug(material) {
  const S = SMALL.dinghy, L = S.lug, P = (q) => V(L.x, q[0], q[1]);
  const tack = P(L.tack), throat = P(L.throat), peak = P(L.peak), clew = P(L.clew);
  const BB = makeBatch(), YB = makeBatch();
  const by = (z) => lerp(L.tack[0], L.clew[0], (z - L.tack[1]) / (L.clew[1] - L.tack[1])) - 0.036;   // the boom's axis under the foot
  BB.tag('boom'); BB.rod(V(L.x, by(L.tack[1] + 0.07), L.tack[1] + 0.07), V(L.x, by(L.clew[1] - 0.09), L.clew[1] - 0.09), 0.03, 0.026, C.spar, 7, true);
  BB.geo(new THREE.TorusGeometry(0.06, 0.012, 5, 12), C.rope, BB.at(0, by(0), 0, Math.PI / 2, 0, 0));                         // the parrel that holds the boom to the mast
  BB.rod(V(L.x, by(L.tack[1] + 0.03) - 0.02, L.tack[1] + 0.03), V(0.03, -0.72, 0.02), 0.007, 0.007, C.rope, 3);              // the tack line down to the mast thwart
  for (let k = 0; k < 5; k++) { const z = lerp(L.tack[1] - 0.05, L.clew[1] + 0.05, (k + 0.5) / 5); BB.geo(new THREE.TorusGeometry(0.036, 0.006, 4, 8), C.rope, BB.at(L.x, by(z) + 0.01, z)); }   // the foot laced to the boom
  BB.box(0.012, 0.05, 0.07, C.brass, L.x, by(L.clew[1] - 0.02) + 0.02, L.clew[1] - 0.02);                                  // the clew's outhaul cleat
  BB.box(0.04, 0.06, 0.05, C.dark, L.x, by(-1.25) - 0.055, -1.25);                                                            // sheet block under the boom
  const yl = throat.distanceTo(peak);
  YB.tag('yard'); YB.rod(V(0, 0, 0.08), V(0, 0, -yl - 0.08), 0.026, 0.02, C.spar, 6, true);
  // The pennant's staff at the peak, square to the yard, long enough that the pennant flies from its upper part (it used to
  // stop short of it). Leaning aft with the yard keeps the pennant clear of the yard and the boom on every point of sail.
  const yu = V(0, 1, 0), pk = V(0, 0, -yl - 0.05);
  YB.rod(pk, pk.clone().addScaledVector(yu, 0.47), 0.008, 0.006, C.metal, 4); YB.geo(new THREE.SphereGeometry(0.014, 6, 4), C.brass, YB.at(pk.x, pk.y + 0.47, pk.z));
  YB.geo(new THREE.TorusGeometry(0.05, 0.011, 4, 10), C.rope, YB.at(-L.x * 0.5, 0, -yl * 0.3, 0, 0, 0));                     // the halyard's strop, a third of the way along
  for (let k = 0; k < 6; k++) YB.geo(new THREE.TorusGeometry(0.032, 0.005, 4, 8), C.rope, YB.at(0, -0.01, -yl * (k + 0.5) / 6));   // the head laced to the yard
  const boom = BB.mesh(material), yard = YB.mesh(material);
  const quad = { tack, throat, peak, clew, stowThroat: V(L.x, L.tack[0] + 0.1, L.tack[1] + 0.03), stowPeak: V(L.x, L.clew[0] + 0.1, L.clew[1] + 0.3), yard, yardUp: 0.04, full: MAST_TOP - BOOM_Y - 0.3 - 0.12,
    keep: { side: 1, soft: true, r: L.x - 0.002, z0: 0.38, fall: 0.6, top: S.mastTop - S.boomY } };
  quad.flag = pk.clone().addScaledVector(yu, 0.36);   // the pennant's luff (0.1 m each way at the dinghy's scale) on the staff's upper part
  return { boom, yard, quad, triangles: BB.triangles + YB.triangles, pennantAt: quad.flag.clone(), sheetBoom: V(L.x, by(-1.25) - 0.085, -1.25) };
}

// The dinghy's balance lug, drawn as a four-sided sail. mesh.userData.quad:
//   tack, throat, peak, clew   the corners at full hoist, in the frame the mesh lives in (the boom pivot's)
//   stowThroat, stowPeak       where the head lies with the sail down (on the boom)
//   yard                       an Object3D in the same frame, laid along the head each frame: its -z runs throat to peak (or null)
//   full                       B.y the caller passes at full hoist (ocean.js: MAST_TOP - BOOM_Y - 0.3), so the hoist can be read back
//   keep                       { side, r, z0, fall, top }: a mast on the frame's y axis the cloth lies against, never through
//                              (the cloth stays on `side` of it by r within z0 of the axis, easing off over `fall`), or null
// shapeSail's callers pass the three corners of the sloop's sail: only the height of B is read (how far the sail is up).
// The cloth itself is shaped by shapeFour (above), the four-sided sail of the gaff rig: a lug is a gaff sail whose throat
// is not on the mast. Only what is the lug's own is done here: the hoist (the yard comes down onto the boom), keeping the
// cloth off the mast it hangs to one side of, and laying the yard along the head.
export function shapeQuadSail(mesh, B, belly, luff, t, phase, twist = 0, reef = 0) {
  const Q = mesh.userData.quad, pos = mesh.geometry.attributes.position, arr = pos.array;
  const full = Q.full || MAST_TOP - BOOM_Y - 0.3, h = clamp((B.y - 0.32) / (full - 0.32), 0, 1);
  qT.lerpVectors(Q.stowThroat, Q.throat, h); qP.lerpVectors(Q.stowPeak, Q.peak, h);
  let K = Q.keep || null, qA = Q.tack, qC = Q.clew;
  // A square sail (fjordboat.js): its four corners, and the mast's side, from the yard's frame (mesh.parent) and the hoist.
  // Its flogging is half a lug's: shapeFour flogs a sail as wide as its chord, and a square sail's chord is its whole breadth,
  // held at both lower corners by the tack and the sheet.
  if (Q.square) { const S = Q.square(mesh.parent, h); qA = S.tack; qT.copy(S.throat); qP.copy(S.peak); qC = S.clew; K = S.keep; twist = 0; luff *= 0.5; if (S.flip) belly = -belly; }
  // The yard is slung on its side of the mast (K.side): twisted off the other way (the peak blown across), it bears on the
  // mast there instead of passing through it and the masthead light. The head runs from the throat along the chord turned by
  // the twist; the twist is held where that line passes the mast's axis at K.r out on its side.
  if (K && twist) {
    const cx0 = qP.x - qT.x, cz0 = qP.z - qT.z, side = (a) => { const ca = Math.cos(a), sa = Math.sin(a), cz = -cx0 * sa + cz0 * ca;
      const r0 = cz ? -qT.z / cz : -1; return r0 > 0 && r0 < 1 ? K.side * (qT.x + r0 * (cx0 * ca + cz0 * sa)) - K.r : 1; };
    if (side(twist) < 0 && side(0) >= 0) { let lo = 0, hi = twist; for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (side(mid) >= 0) lo = mid; else hi = mid; } twist = lo; }
  }
  const defer = mesh.userData.deferNormals; mesh.userData.deferNormals = true;
  shapeFour(mesh, qA, qT, qC, qP, belly * (Q.belly || 1), luff, t, phase, twist, reef, Q.roach || 0, Q.free || 0);
  mesh.userData.deferNormals = defer;
  // The head is laced to the yard: the top row runs from the throat to the peak (shapeFour gives the head no belly).
  { const o = SAIL_ROWS * (SAIL_COLS + 1) * 3, e = o + SAIL_COLS * 3;
    if (!Q.headA) { Q.headA = new THREE.Vector3(); Q.headB = new THREE.Vector3(); Q.flagAt = new THREE.Vector3(); }
    Q.headA.set(arr[o], arr[o + 1], arr[o + 2]); Q.headB.set(arr[e], arr[e + 1], arr[e + 2]);
    if (Q.yard) {
      qD.subVectors(Q.headB, Q.headA).normalize();
      Q.yard.quaternion.setFromUnitVectors(qZ, qD); Q.yard.position.copy(Q.headA); Q.yard.position.y += Q.yardUp || 0;
      if (Q.flag) Q.flagAt.copy(Q.flag).applyQuaternion(Q.yard.quaternion).add(Q.yard.position);
    } }
  // The mast stands on the frame's y axis, on one side of the cloth: where the cloth would pass through it, it lies against it.
  // The dinghy's (K.soft) comes back to its own belly in one long soft curve (KEEP_EASE times fall): over a short straight slope the cloth folded
  // so sharply beside the mast that the stripes jumped there and the sail looked torn in a breeze. (Not the outrigger's: her sprit lies along it.)
  if (K) { const soft = !!K.soft, z0 = soft ? Math.min(K.z0, 0.26) : K.z0, F = K.fall * (soft ? KEEP_EASE : 1);
    for (let o = 0; o < arr.length; o += 3) {
      const x = arr[o], y = arr[o + 1], az = Math.abs(arr[o + 2]);
      if (y >= K.top + 0.15 || az >= z0 + F) continue;
      const u = az < z0 ? 0 : (az - z0) / F, lim = soft ? K.r - KEEP_DROP * u * u * (3 - 2 * u) : lerp(K.r, -0.6, u), f = y > K.top ? 1 - (y - K.top) / 0.15 : 1;
      if (!soft) { if (K.side * x < lim) arr[o] = lerp(x, K.side * lim, f); continue; }
      const sx = K.side * x, g = Math.max(0, 1 - Math.abs(sx - lim) / 0.1) * (1 - u), to = Math.max(sx, lim) + (u > 0 ? g * g * 0.025 * Math.min(1, u * 6) : 0);
      arr[o] = K.side * lerp(sx, to, f);
    } }
  pos.needsUpdate = true;
  if (!mesh.userData.deferNormals) sailNormals(mesh);
}
const KEEP_EASE = 2.6, KEEP_DROP = 0.75;
const qT = new THREE.Vector3(), qP = new THREE.Vector3();
const qD = new THREE.Vector3(), qZ = new THREE.Vector3(0, 0, -1), qV = new THREE.Vector3();

/** What buildDinghy and buildSkiff draw of spec.up: their own parts know two levels of the keel and two of the rods. */
function smallBase(up) { return { ...up, keel: Math.min(up.keel | 0, 2), rods: Math.min(up.rods | 0, 2) }; }
/** The good and the best parts on a small open boat, added to what buildDinghy / buildSkiff draw (only the parts that fit her:
 *  RIG[tier].parts). Placed from the same numbers those builders use, so each stands where the basic one does. */
function buildSmallTiers(B, D, G, up) { return drain(buildSmallTiersSteps(B, D, G, up)); }
function* buildSmallTiersSteps(B, D, G, up) {
  if (G.small === 'outrigger' || G.small === 'fjordboat') return;   // (outrigger.js and fjordboat.js draw their parts at every level)
  const lv = (k) => up[k] | 0, dinghy = G.small === 'dinghy', S = SMALL[G.small], m = G.masts[0], dy = deckHeight;
  if (DUE()) yield;
  if (lv('keel') > 2) { B.tag('keel');   // the best keel: the lead in a bulb at the foot of the board
    if (dinghy) B.geo(new THREE.SphereGeometry(1, 9, 6), LEAD, B.at(0, -0.8 - 0.03, -0.79, 0, 0, 0, 0.075, 0.085, 0.22));
    else B.geo(new THREE.SphereGeometry(1, 9, 6), LEAD, B.at(0, keelAt(-0.45) - 0.46 - 0.01, -0.45, 0, 0, 0, 0.07, 0.08, 0.3)); }
  if (DUE()) yield;
  if (lv('winch') > 1) { B.tag('winch'); D.tag('winch'); const best = lv('winch') > 2, col = best ? BRONZE : C.brass;   // a toothed brass jaw on the sheet gear; the best are bronze
    if (dinghy) { const y = S.seat + 0.06, z = -0.98 - 0.19; B.geo(new THREE.CylinderGeometry(0.036, 0.04, 0.03, 10), col, B.at(0, y, z)); if (best) B.geo(new THREE.CylinderGeometry(0.056, 0.056, 0.012, 10), BRONZE, B.at(0, S.seat + 0.05, z)); }
    else { const y = S.sole + SEAT_UP + 0.1; for (const sx of [1, -1]) { B.geo(new THREE.CylinderGeometry(0.034, 0.04, 0.03, 10), col, B.at(sx * 0.3, y, -1.05)); if (best) B.geo(new THREE.CylinderGeometry(0.066, 0.066, 0.016, 10), BRONZE, B.at(sx * 0.3, S.sole + SEAT_UP + 0.02, -1.05)); } } }
  if (DUE()) yield;
  if ((up.rods | 0) > 2) { B.tag('rods'); D.tag('rods');   // outriggers: a bamboo pole swung out from each quarter, a line to its tip
    for (const sx of [1, -1]) {
      const z = dinghy ? -2.75 : -2.3, x = dinghy ? sx * (beamAt(z) - 0.012) : sx * (deckEdge(z) - 0.05 - (sx < 0 ? 0.11 : 0)), y = dinghy ? sheerAt(z) + 0.012 : dy(z);
      const a = dinghy ? V(x + sx * 0.03, y + 0.1, z - 0.03) : V(x + sx * 0.04, y + 0.22, z - 0.03), tip   /* from the head of the basic holder */ = V(x + sx * 1.5, y + (dinghy ? 0.7 : 0.85), z - 0.5); (G.outTips ??= {})[sx] = tip;
      B.rod(a, tip, 0.016, 0.006, BAMBOO, 4);
      { const zf = z + 0.7, r1 = a.clone().lerp(tip, 0.55); D.rod(r1, V(sx * (beamAt(zf) + (dinghy ? 0.03 : 0.064)), sheerAt(zf) - (dinghy ? 0.03 : 0.035), zf), 0.005, 0.005, C.rope, 3); }   // the guy forward, to the hull side below the gunwale (the skiff's: to her rub rail)
      B.geo(new THREE.SphereGeometry(0.02, 5, 4), C.brass, B.at(tip.x, tip.y, tip.z)); } }
  if (DUE()) yield;
  if (lv('lights') > 1) { B.tag('lights'); D.tag('lights'); const best = lv('lights') > 2, col = best ? BRONZE : C.brass;   // brass (then bronze) caps and feet on the hurricane lamp
    const y = dinghy ? S.boomY - 0.42 : m.y - 0.42, z = dinghy ? S.mastZ - 0.14 : m.z + mastR(m, y) + 0.12, k = best ? 1.25 : 1;
    B.geo(new THREE.CylinderGeometry(0.03 * k, 0.03 * k, 0.02, 8), col, B.at(0, y + 0.125, z)); B.geo(new THREE.CylinderGeometry(0.045 * k, 0.025, 0.035, 8), col, B.at(0, y - 0.12, z)); }
  if (dinghy) return;
  if (DUE()) yield;
  if (lv('signal') > 1) { B.tag('signal'); D.tag('signal'); const best = lv('signal') > 2, col = best ? BRONZE : C.brass;   // a longer barrel; the best has reinforcing rings
    const z = 1.55, x = deckEdge(z) - 0.1, y = dy(z), hp = 0.4, a = V(x - 0.1, y + hp + 0.015, z - 0.05), b = V(x + 0.3, y + hp + 0.12, z + 0.14), d = b.clone().sub(a).normalize();
    B.rod(b.clone().addScaledVector(d, -0.02), b.clone().addScaledVector(d, best ? 0.3 : 0.2), best ? 0.054 : 0.04, best ? 0.04 : 0.032, col, 8, true);
    if (best) for (const t of [0.12, 0.3]) B.geo(new THREE.TorusGeometry(0.052, 0.012, 5, 10), C.brass, B.at(b.x + d.x * t, b.y + d.y * t, b.z + d.z * t, 0, 0, 0)); }
  if (DUE()) yield;
  if (lv('sonar') > 1) { B.tag('sonar'); D.tag('sonar'); const z = -1.72, x = 0.815, y = dy(z);   // a second, smaller screen on top of the first; the best has a scanning head under the hull
    B.box(0.2, 0.13, 0.05, C.dark, x, y + 0.27 + 0.15, z - 0.05, -0.35, 0, 0);
    if (lv('sonar') > 2) { let yb = keelAt(-2.4); while (halfBreadth(-2.4, yb) < 0.2 && yb < 0.3) yb += 0.005;
      B.geo(new THREE.CylinderGeometry(0.075, 0.055, 0.07, 10), C.dark, B.at(0.14, yb - 0.06, -2.4)); B.geo(new THREE.TorusGeometry(0.07, 0.012, 5, 12), BRONZE, B.at(0.14, yb - 0.025, -2.4, Math.PI / 2, 0, 0)); } }
  const TEAK = '#b8804a', zF = S.wellFwd - 0.5, sole = S.sole;
  if (DUE()) yield;
  if (lv('livewell') > 1) { B.tag('livewell'); D.tag('livewell'); const x = 0.3, z = zF;   // an aerator pipe; the best is teak-clad in bronze bands
    B.rod(V(x + 0.13, sole + 0.27, z - 0.12), V(x + 0.13, sole + 0.4, z - 0.12), 0.012, 0.012, C.brass, 5); B.rod(V(x + 0.13, sole + 0.4, z - 0.12), V(x + 0.05, sole + 0.4, z - 0.12), 0.012, 0.012, C.brass, 5);
    if (lv('livewell') > 2) { B.box(0.372, 0.1, 0.452, TEAK, x, sole + 0.06, z); for (const y of [0.02, 0.19]) B.box(0.378, 0.014, 0.458, BRONZE, x, sole + y, z);
      B.rod(V(x - 0.12, sole + 0.285, z + 0.14), V(x - 0.12, sole + 0.42, z + 0.14), 0.014, 0.014, BRONZE, 5); B.rod(V(x - 0.12, sole + 0.42, z + 0.14), V(x - 0.04, sole + 0.45, z + 0.14), 0.01, 0.01, BRONZE, 4); } }   // (a hand pump)
  if (DUE()) yield;
  if (lv('icebox') > 1) { B.tag('icebox'); D.tag('icebox'); const x = -0.3, z = zF;   // brass latches; the best is teak-clad with bronze straps
    for (const sx of [1, -1]) B.box(0.035, 0.04, 0.02, C.brass, x + sx * 0.1, sole + 0.2, z + 0.2325);
    if (lv('icebox') > 2) { B.box(0.372, 0.1, 0.452, TEAK, x, sole + 0.06, z); for (const sx of [1, -1]) B.box(0.02, 0.27, 0.47, BRONZE, x + sx * 0.12, sole + 0.135, z);
      B.box(0.386, 0.012, 0.016, C.dark, x, sole + 0.292, z); } }   // (the line between the two lids)
}

// What refitBoatModel does differently for a small boat: the rudder and tiller, the lights, the flags, her name.
function smallTiller(TB, G, up) {
  if (G.small === 'outrigger') return OUTRIG.buildSteering(TB, G, up, OKIT);   // her steering paddle over the starboard quarter
  if (G.small === 'fjordboat') return FJORD.buildSteering(TB, G, up, OKIT);   // her side rudder on the starboard quarter
  const rl = up.rudder | 0, rw = [1, 1.4, 1.5, 1.6][rl], dinghy = G.small === 'dinghy', STRAP = rl > 2 ? BRONZE : C.brass;   // (good: brass straps on the blade; best: a longer blade in bronze)
  TB.rod(V(0, 0.085, -0.1), V(0, 0.097, 1.02), 0.024, 0.018, C.trim, 6, true);                              // the tiller, over the transom
  TB.box(0.05, 0.07, 0.07, C.trim, 0, 0.08, -0.1);
  if (dinghy) {
    TB.box(0.036, 0.78, 0.13, C.trim, 0, -0.22, -0.1);                                                      // rudder stock, hung on the transom
    HULLS.buildRudderBlade(TB, up.rudder ? C.bottom : C.trim, -0.1 - 0.15 * rw + 0.065, -0.71, 0.5, 0.3 * rw, 0.034);   // a shaped blade, its foot rounded aft
    if (up.rudder) TB.box(0.07, 0.03, 0.2 * rw, rl > 2 ? BRONZE : C.metal, 0, -0.965, -0.1 - 0.1 * rw + 0.065);
    if (rl > 1) for (const y of [-0.55, -0.82]) TB.box(0.044, 0.026, 0.2 * rw, STRAP, 0, y, -0.1 - 0.1 * rw + 0.065);
    if (rl > 2) TB.rod(V(0, 0.103, 0.45), V(0, 0.118, 0.98), 0.012, 0.01, C.trim, 5, true);   // a tiller extension
    for (const y of [-0.12, -0.42]) TB.box(0.05, 0.03, 0.05, C.metal, 0, y, -0.03);                         // pintles
  } else {
    TB.box(0.04, 0.72, 0.1, C.trim, 0, -0.2, -0.085);
    HULLS.buildRudderBlade(TB, C.bottom, -0.035 - 0.25 * rw, -0.6, 0.36, 0.5 * rw, 0.04);                    // a broad, shallow blade, shaped
    if (up.rudder) TB.box(0.08, 0.03, 0.3 * rw, rl > 2 ? BRONZE : C.metal, 0, -0.785, -0.035 - 0.15 * rw);
    if (rl > 1) for (const y of [-0.45, -0.68]) TB.box(0.05, 0.026, 0.3 * rw, STRAP, 0, y, -0.035 - 0.15 * rw);
    if (rl > 2) TB.rod(V(0, 0.103, 0.45), V(0, 0.118, 0.98), 0.012, 0.01, C.trim, 5, true);
    for (const y of [-0.1, -0.4]) TB.box(0.055, 0.03, 0.05, C.metal, 0, y, -0.025);
  }
}

// ───────────────────────────── Upgrade tiers: the good and the best parts ─────────────────────────────
// shipyard.js UPGRADES has up to three levels of a part: basic, good, best. buildUpgradeParts above draws the basic one.
// A part at level 2 or 3 is drawn here: whole (tierBase leaves it out of buildUpgradeParts) or as gear added to the basic
// part. Everything is placed from the hull's own lines and rig (G, HL), so a part fits any hull by its shape, and nothing
// stands where a boom sweeps (boomCeiling). The better parts show their metal: iron and brass, then bronze.
const BRONZE = '#b17b3d', STEEL = '#e6ecef', BAMBOO = '#b98a4a';
// What outrigger.js builds with: KIT (its getters stay live) and the small boats' own builders.
const OKIT = Object.assign(Object.create(KIT), { buildSmallSkin, buildSmallSkinSteps, slab, DRY, BRONZE, buildParts2, girthRow });   // (girthRow: fjordboat.js's ribs)
/** What buildUpgradeParts should draw of spec.up when buildPartTiers draws the rest. */
function tierBase(up) {
  const b = { ...up };
  for (const k of ['keel', 'winch', 'livewell', 'icebox', 'lights', 'signal', 'nest']) if ((up[k] | 0) > 1) b[k] = 0;   // drawn whole below
  b.rods = Math.min(up.rods | 0, 2);   // the best holders keep four rods and add outriggers
  return b;
}
// A flat plate standing in the centre plane: the outline pts [[z, y], ...] (convex, in order), w thick.
function plate(B, pts, w, color, x = 0) {
  const n = pts.length, cz = pts.reduce((a, p) => a + p[0], 0) / n, cy = pts.reduce((a, p) => a + p[1], 0) / n;
  for (const sx of [1, -1]) { const o = V(sx, 0, 0), P = (k) => V(x + sx * w / 2, pts[k][1], pts[k][0]);
    for (let k = 1; k + 1 < n; k++) B.quad(P(0), P(k), P(k + 1), P(k + 1), color, o, o, o, o); }
  for (let k = 0; k < n; k++) {
    const a = pts[k], b = pts[(k + 1) % n], o = V(0, (a[1] + b[1]) / 2 - cy, (a[0] + b[0]) / 2 - cz).normalize();
    B.quad(V(x + w / 2, a[1], a[0]), V(x + w / 2, b[1], b[0]), V(x - w / 2, b[1], b[0]), V(x - w / 2, a[1], a[0]), color, o, o, o, o);
  }
}
// The tallest mast (the crow's nest, the pennant).
const tallestMast = (G) => { let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q; return m; };
/** The z (boat frame) of the axis of the spar that stands at boat height y on mast m of G: a gaff mast's topmast is fidded zT
 * before the lower mast's line, and stands alone above the iron cap; elsewhere the mast's own raked line (mastZAt). */
export function sparAxisZ(G, m, y) {
  if (!G.gaff || m.pole) return mastZAt(m, y);
  const P = gaffPlan(G)[G.masts.indexOf(m)], c = Math.cos(m.rake), s = Math.sin(m.rake), h = (y - m.y) / c;
  if (h <= P.cap) return mastZAt(m, y);
  return m.z - ((y - m.y - P.zT * s) / c) * s + P.zT * c;   // (mastPt(m, h, zT) solved for the height y)
}
// The transom as buildUpgradeParts lays it out: the ends of the name plate, the wind vane's tower, the swim ladder.
const vaneK = (G) => (!G.tier ? 0.76 : G.tier === 1 || G.lugger ? 0.85 : 1);   // the wind vane's blade cut to the boat
function transomPlan(G) {
  const t = G.like ?? G.tier, plateK = G.plateK ?? (t ? 1 + 0.22 * t : 1), plateL = t ? -0.44 * plateK : -0.6, plateR = t ? 0.44 * plateK : 0.28;
  const vx = t >= 2 ? -(halfBreadth(HL.stern, sheerAt(HL.stern) - 0.1) - 0.1) : plateL - (t ? 0.16 : 0.14);
  return { plateL, plateR, vx, lx: plateR + 0.22 };
}

function buildPartTiers(B, D, G, up, glass) { return drain(buildPartTiersSteps(B, D, G, up, glass)); }
function* buildPartTiersSteps(B, D, G, up, glass) {
  const dy = deckHeight, dk = HL.dk, lv = (k) => up[k] | 0, flush = !G.bul, pk = G.partK || 1, gk = G.gearK || pk;   // flush: the sloop's deck, with no bulwark (pk: a ship's deck gear is cut to her, as buildUpgradeParts's is)
  const TP = transomPlan(G);

  if (DUE()) yield;
  if (lv('keel') > 1) { B.tag('keel'); D.tag('keel');   // deep keel: a longer and deeper fin; bulb keel: the lead in a faired bulb at its foot
    const best = lv('keel') > 2;
    if (G.yacht) { YACHT.keelPart(B, D, G, KIT, 1, true); YACHT.keelPart(B, D, G, KIT, lv('keel'), false); }   // (her shoe is drawn whole here: buildUpgradeParts leaves it to this)
    else if (flush) {   // the sloop's fin (z -0.55 to 0.95, down to y -1.43) keeps its draught: the deep keel is longer, with a raked leading edge
      plate(B, [[0.93, -0.46], [1.55, -0.46], [0.93, -1.38]], 0.1, C.bottom);
      plate(B, [[-0.53, -0.46], [-0.53, -1.25], [-0.98, -0.46]], 0.09, C.bottom);
      if (best) { B.geo(new THREE.SphereGeometry(1, 10, 7), LEAD, B.at(0, -1.44, 0.24, 0, 0, 0, 0.19, 0.17, 0.92)); B.box(0.95, 0.03, 0.3, LEAD, 0, -1.47, -0.3); }
      else { B.box(0.3, 0.2, 1.0, LEAD, 0, -1.45, 0.2); B.geo(new THREE.SphereGeometry(0.16, 8, 6), LEAD, B.at(0, -1.45, 0.72, 0, 0, 0, 1, 1, 1.6)); }
    } else {
      const kd = 0.3 * G.keelK, kq = Math.sqrt(G.keelK), z0 = -1.2, z1 = G.bow * 0.5, zm = (z0 + z1) / 2;
      const yk = keelAt((-2.4 + G.bow * 0.62) / 2) - kd + 0.06, ex = 0.18 * G.keelK;   // yk: the underside of the long keel
      plate(B, [[z0 + 0.25, yk + 0.05], [z0 + 0.75, yk - ex], [z1 - 0.95, yk - ex], [z1 - 0.15, yk + 0.05]], 0.16, C.bottom);
      if (best) B.geo(new THREE.SphereGeometry(1, 10, 7), LEAD, B.at(0, yk - ex - 0.03, zm - 0.1, 0, 0, 0, 0.17 * kq, 0.15 * kq, (z1 - z0 - 1.5) / 2));
      else B.box(0.3, 0.16, z1 - z0 - 2.0, LEAD, 0, yk - ex - 0.06, zm - 0.1);
    }
  }

  if (DUE()) yield;
  if (lv('winch') > 1) { B.tag('winch'); D.tag('winch');   // self-tailing winches: a taller drum under a toothed jaw; the best are bronze, with a second pair aft for the halyards
    const best = lv('winch') > 2, drum = best ? BRONZE : STEEL, r = best ? 0.112 : 0.1, wl = G.lift || 0;   // (a raised deck lifts her coamings)
    for (const sx of [1, -1]) {
      const x = sx * (best ? 0.734 : 0.72), z = best ? -0.964 : -0.95;   // (the bigger drum stands a little outboard, clear of the cooler)
      B.geo(new THREE.CylinderGeometry(r * 0.84, r, 0.2, 12), drum, B.at(x, 0.94 + wl, z));
      B.geo(new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.026, 12), C.dark, B.at(x, 1.053 + wl, z));
      B.geo(new THREE.CylinderGeometry(r * 0.66, r * 0.88, 0.032, 12), best ? C.brass : STEEL, B.at(x, 1.082 + wl, z));
      if (G.cat) winchCrank(B, sx, x, 1.108, z, best ? C.trim : C.stripe); else { D.box(0.03, 0.03, 0.26, best ? C.brass : C.stripe, x, 1.113 + wl, z + 0.11); D.geo(new THREE.SphereGeometry(0.035, 6, 4), C.dark, D.at(x, 1.133 + wl, z + 0.23)); }
      D.box(0.03, 0.05, 0.05, C.stripe, x - sx * r * 0.9, 1.05 + wl, z - 0.05);   // the stripper arm that feeds the tail off the drum
      if (best) { const x2 = sx * 0.7, z2 = -1.52;
        B.geo(new THREE.CylinderGeometry(0.054, 0.065, 0.14, 10), BRONZE, B.at(x2, 0.91 + wl, z2)); B.geo(new THREE.CylinderGeometry(0.068, 0.068, 0.02, 10), C.dark, B.at(x2, 0.99 + wl, z2));
        B.geo(new THREE.CylinderGeometry(0.042, 0.056, 0.024, 10), C.brass, B.at(x2, 1.012 + wl, z2)); }
    }
  }

  if (DUE()) yield;
  if (lv('vane') > 1) { B.tag('vane'); D.tag('vane');   // the course keeper: a compass drum on the tower, a counterweight, and a white band on the vane
    const x = TP.vx, y0 = (HL.ctr ? sheerAt(HL.stern) : deckHeight(HL.stern) + HL.bul) - 0.1, z = transomZ(y0) - 0.16;   // (as the tower's)
    B.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 10), C.brass, B.at(x, y0 + 0.52, z)); B.geo(new THREE.CylinderGeometry(0.06, 0.075, 0.03, 10), C.dark, B.at(x, y0 + 0.585, z));
    B.rod(V(x, y0 + 0.77, z - 0.02), V(x, y0 + 0.6, z - 0.24), 0.012, 0.012, C.metal, 4); B.geo(new THREE.SphereGeometry(0.05, 7, 5), C.brass, B.at(x, y0 + 0.59, z - 0.25));
    { const vk = vaneK(G), h = 0.12 * vk; B.box(0.028, 0.17 * vk, 0.31 * vk, '#fbf3e4', x, y0 + 0.79 + 0.31 * vk + h * Math.cos(0.12), z - 0.05 + h * Math.sin(0.12), 0.12, 0, 0); }
  }

  if (DUE()) yield;
  if (lv('sonar') > 1) { B.tag('sonar'); D.tag('sonar');   // fish finder: a hooded screen; scanning sonar: two screens in a brass frame, and a scanning head under the forefoot
    // (round the screen in its own frame, sonarAt: across it, up, out of its face)
    const n = lv('sonar') > 2 ? 2 : 1, S = sonarAt(G);
    if (n > 1) { S.box(B, 0.27, 0.19, 0.06, C.dark, 0, 0.285, 0); glass.push(S.glass(0.285, 0.032));
      for (const sx of [1, -1]) S.box(B, 0.014, 0.38, 0.075, C.brass, sx * 0.142, 0.19, 0.005); }
    { const top = 0.19 * (n - 1);   // a hood, shallow: the helmsman sits close inboard of it
      S.box(B, 0.32, 0.018, 0.12, C.dark, 0, top + 0.2, 0.03);
      for (const sx of [1, -1]) S.box(B, 0.016, 0.17, 0.06, C.dark, sx * 0.152, top + 0.115, 0.04); }
    const SZ = G.sonarZ ?? -2.4; let yb = keelAt(SZ); while (halfBreadth(SZ, yb) < 0.18 && yb < 0.5) yb += 0.01;
    B.geo(new THREE.SphereGeometry(1, 8, 5), C.dark, B.at(0.12 + (G.under || 0), yb - 0.02, SZ, 0, 0, 0, 0.075, 0.045, 0.15));   // a faired housing round the transducer
    if (n > 1) { const zf = G.bow * 0.45; let yf = keelAt(zf); while (halfBreadth(zf, yf) < 0.27 && yf < 0.5) yf += 0.01;
      B.geo(new THREE.SphereGeometry(0.075, 8, 6), BRONZE, B.at((G.under ? G.under + 0.12 : -0.2), yf - 0.02, zf)); B.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 8), C.dark, B.at((G.under ? G.under + 0.12 : -0.2), yf + 0.015, zf)); }
  }

  if (DUE()) yield;
  if (lv('rods') > 2) for (const sx of [1, -1]) {   // outriggers: a long pole from each quarter that carries a line wide of the wake, in a bronze socket outside the rail
    B.tag('rodholders'); D.tag('rodholders');
    const z = -2.5, x = sx * (beamAt(z) + (G.yacht ? 0.022 : 0.03 * dk) + 0.03), y = sheerAt(z);   // (the yacht's thin cap: as the sloop's)
    B.rod(V(x, y - 0.2, z), V(x + sx * 0.035, y + 0.14, z - 0.02), 0.034, 0.034, BRONZE, 6, true);
    B.box(0.1, 0.05, 0.09, BRONZE, x - sx * 0.04, y - 0.1, z);
    B.tag('rods'); D.tag('rods');
    const a = V(x + sx * 0.03, y + 0.1, z - 0.017), L = 2.9 * Math.sqrt(dk), dir = V(sx * 0.8, 0.5, -0.33).normalize(), tip = a.clone().addScaledVector(dir, L);
    for (const u of [0.25, 0.5, 0.75, 1]) { const q = a.clone().lerp(tip, u), c = boomCeiling(G, q.x, q.z) - 0.1; if (q.y > c) tip.y = a.y + (c - a.y) / u; }   // under every boom
    const foot = V(sx * (beamAt(z + 0.75) + (G.yacht ? 0.022 : 0.03 * dk) + 0.004), sheerAt(z + 0.75) - 0.03, z + 0.75);
    (G.outTips ??= {})[sx] = GEAR.outrigger(B, D, a, tip, foot, (n) => { B.tag(n); D.tag(n); }, !G.cat && !G.yacht);
  }

  { const z = -1.7;   // livewell to port, ice chest to starboard, where buildUpgradeParts puts the basic ones
    const fit = (wd, dz) => { if (flush) return [0.38, dy(z), z + 0.51 + (dz - 0.5) / 2, 0.36, dz];   // (the aft face stays 0.26 m forward of z, clear of the helm's foot grating: the feet are just behind it)   // the sloop's cockpit: between the sounder, the winches and the cooler
      const za = Math.max(z - dz / 2, -2.03), zf = pk > 1 ? Math.min(z + dz / 2, shipTankFore(G)) : z + dz / 2, zc = (za + zf) / 2, d = zf - za;   // (a long chest keeps its aft end 0.12 m forward of the seated helmsman's group at z -2.15: his hip and elbow reach out over the bench; its forward end stays put)
      const bn = [cockpitBench(G, KIT, za), cockpitBench(G, KIT, zf)]; if (bn[0] && bn[1]) { const e = Math.min(bn[0].x1, bn[1].x1) - 0.01, ww = Math.min(wd, e - 0.775); return [e - ww / 2, bn[0].top, zc, ww, d]; }   // (on the cockpit seat)
      const e = Math.min(deckEdge(za), deckEdge(zf)) - (G.barque ? 0.17 : 0.06) - (G.tankIn || 0), ww = Math.min(wd, e - 0.775); return [e - ww / 2, dy(zc), zc, ww, d]; };   // (the barque: 4 cm more, her bulwark leans out and the lid and rim brushed its inner face)
    if (lv('livewell') > 1) { B.tag('livewell'); D.tag('livewell');   // large livewell: a longer tank with an aerator pipe; circulating livewell: teak-clad, bronze-bound, with a pump
      const best = lv('livewell') > 2, dz0 = flush ? (best ? 0.56 : 0.52) : (best ? 0.95 : 0.8) * pk, h = (best ? 0.42 : 0.38) * pk, [xo, y, zc, ww, dz] = fit(0.48 * pk, dz0);
      GEAR.roundBox(B, ww, h, dz, best ? C.trim : '#2a7fa6', xo, y + h / 2, zc, best ? 0.03 : 0.06);
      if (wellLid(B, D, G, xo, y + h, zc, ww, dz, dz - 0.3)[0]) B.box(ww + 0.03, 0.045, 0.29, best ? C.margin : '#f4f1ea', xo, y + h + 0.0225, zc + dz / 2 - 0.13);   // (the pipe stands on a fixed cover forward of the lid)
      else { GEAR.roundBox(B, ww + 0.035, 0.045, dz + 0.035, best ? C.margin : '#f4f1ea', xo, y + h + 0.02, zc, best ? 0.045 : 0.07); D.box(ww * 0.6, 0.012, dz * 0.62, '#7fd3e8', xo, y + h + 0.046, zc); }
      for (const u of best ? [0.22, 0.78] : []) B.box(ww + 0.016, 0.035, dz + 0.016, BRONZE, xo, y + h * u, zc);                     // bronze bands
      if (!best) for (const sx of [1, -1]) for (const sz of [1, -1]) B.box(0.03 * pk, h, 0.03 * pk, C.brass, xo + sx * (ww / 2 - 0.006), y + h / 2, zc + sz * (dz / 2 - 0.006));   // brass corners
      const px = xo, pz = zc + dz / 2 - 0.09 * pk, col = best ? BRONZE : C.dark;                                                            // the pipe that keeps the water moving
      D.rod(V(px, y + h + 0.03, pz), V(px, y + h + 0.3 * pk, pz), 0.02 * pk, 0.02 * pk, col, 5, true); D.rod(V(px, y + h + 0.29 * pk, pz), V(px, y + h + 0.25 * pk, pz - 0.16 * pk), 0.016 * pk, 0.016 * pk, col, 5, true);
      if (best) { D.box(0.03 * pk, 0.03 * pk, 0.2 * pk, C.brass, px, y + h + 0.312 * pk, pz + 0.07 * pk); D.geo(new THREE.SphereGeometry(0.03 * pk, 6, 4), C.dark, D.at(px, y + h + 0.312 * pk, pz + 0.17 * pk)); }   // pump handle
    }
    if (lv('icebox') > 1) { B.tag('icebox'); D.tag('icebox');   // insulated fish box: a longer chest with brass latches and rope handles; ice room chest: teak-clad, bronze-strapped, with two hatches
      const best = lv('icebox') > 2, dz0 = flush ? (best ? 0.52 : 0.5) : (best ? 0.95 : 0.8) * pk, h = (best ? 0.44 : 0.4) * pk, [xo, y, zc, ww, dz] = fit(0.5 * pk, dz0), x = -xo;
      GEAR.roundBox(B, ww, h, dz, best ? C.trim : '#f4f1ea', x, y + h / 2, zc, best ? 0.03 : 0.05); const [L, ox, oy, oz] = iceLid(B, D, G, x, y + h, zc, ww, dz), LD = L || D; GEAR.roundBox(L || B, ww + 0.035 * pk, 0.07 * pk, dz + 0.035 * pk, best ? '#f4f1ea' : '#2f5d8a', x - ox, y + h + 0.035 * pk - oy, zc - oz, 0.05, 0.02);
      if (best) { for (const sz of [1, -1]) { B.box(ww + 0.016 * pk, h + 0.02 * pk, 0.05 * pk, BRONZE, x, y + h / 2, zc + sz * dz * 0.27); GEAR.roundBox(LD, ww * 0.78, 0.024 * pk, dz * 0.4, '#d9c6a0', x - ox, y + h + 0.078 * pk - oy, zc + sz * dz * 0.235 - oz, 0.05, 0.02); LD.geo(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 6), C.stripe, LD.at(x - ox, y + h + 0.0905 * pk - oy, zc + sz * dz * 0.235 - oz)); } }
      for (const sz of [1, -1]) D.box(0.02 * pk, 0.07 * pk, 0.05 * pk, best ? BRONZE : C.brass, x + ww / 2 + 0.019 * pk, y + h - 0.02 * pk, zc + sz * dz * 0.27);   // latches, toward the cockpit
      for (const sz of [1, -1]) D.geo(new THREE.TorusGeometry(0.06 * pk, 0.012 * pk, 4, 8, Math.PI), C.rope, D.at(x, y + h * 0.62, zc + sz * (dz / 2 + 0.006 * pk), Math.PI, 0, 0));      // rope handles
    }
  }

  if (DUE()) yield;
  if (G.cat && lv('platform')) FLEET.catPlatform(B, D, KIT, FLEET.FLEET.cat.swim, lv('platform'), glass);
  if (DUE()) yield;
  if (lv('platform') > 1 && !G.cat) { B.tag('platform'); D.tag('platform');   // teak platform: a grating and a hand rail by the ladder; diver's platform: a longer ladder and a lamp under the boards
    const bq = beamAt(-3.05 + sternD()), lx = TP.lx, vx = TP.vx, w = Math.max(Math.min(bq * 1.7, 2.2), 2 * (lx + 0.22)), y = 0.16, z = transomZ(Math.max(y, keelAt(HL.stern))) - 0.305;
    const cuts = (up.vane && vx - 0.12 < -w / 2 ? [[Math.max(-w / 2, vx + 0.12), w / 2]] : up.vane ? [[-w / 2, vx - 0.12], [vx + 0.12, w / 2]] : [[-w / 2, w / 2]]).filter(([a, b]) => b - a > (up.vane ? 0.2 : 0.08));   // (a stub beyond the vane narrower than this is left out: its strut to the hull would run through the vane's oar)
    const { all, dz: liftDz, up: liftUp } = liftBy(y, z);
    hang(D, 'lift', all, () => { for (const [a, b] of cuts) for (let k = 0; k < 5; k++) D.box(b - a - 0.05, 0.014, 0.062, C.margin, (a + b) / 2, y + 0.03, z - 0.24 + k * 0.118); });   // the grating
    const rx = Math.min(lx + 0.2, w / 2 - 0.03), yh = Math.min(y + 0.62, (HL.ctr ? sheerAt(HL.stern) : deckHeight(HL.stern) + HL.bul) - (G.tier === 0 ? 0.2 : 0.1)), zt = transomZ(yh) + 0.012;
    if (halfBreadth(HL.stern, yh) > rx + 0.03) {   // a hand rail outboard of the ladder: up from the boards and in to the transom
      hang(B, 'lift', Object.assign((x, yy) => (yy < y + 0.1 ? 1 : 0), { dz: liftDz, up: liftUp }), () => B.rod(V(rx, y + 0.02, z - 0.2), V(rx, yh, z - 0.2), 0.02, 0.02, C.metal, 5, true)); B.rod(V(rx, yh, z - 0.2), V(rx, yh, zt), 0.02, 0.02, C.metal, 5, true);
      B.geo(new THREE.SphereGeometry(0.026, 6, 4), C.metal, B.at(rx, yh, z - 0.2));
    }
    if (lv('platform') > 2) {
      B.tag('ladder'); D.tag('ladder');
      hang(B, 'ladder', [0, y + 0.14, z - 0.29, liftUp, liftDz], () => {
      for (const sx of [1, -1]) B.rod(V(lx + sx * 0.15, -0.93, z - 0.33), V(lx + sx * 0.15, -1.5, z - 0.34), 0.02, 0.02, C.metal, 5, true);
      for (let k = 0; k < 2; k++) B.box(0.3, 0.03, 0.06, C.trim, lx, -1.11 - k * 0.26, z - 0.3335 - 0.0045 * k); });
      B.tag('platform'); D.tag('platform');
      const gx = lx - 0.34, gz = z + 0.135;   // the dive lamp: lit with the lanterns, it shows the way back up at night
      hang(B, 'lift', all, () => B.geo(new THREE.CylinderGeometry(0.05, 0.065, 0.05, 8), C.dark, B.at(gx, y - 0.05, gz))); glass.push([gx, y - 0.155, gz, 3, all]);
    }
  }

  if (DUE()) yield;
  if (lv('lights') > 1) { B.tag('lights'); D.tag('lights');   // brass lanterns under the spreaders of every mast; the best are larger, in bronze
    const best = lv('lights') > 2, cap = best ? BRONZE : C.brass, kk = best ? 1.15 : 1, kind = best ? 6 : 2;
    const lantern = (p, to, k = kk, kd = kind) => {
      B.geo(new THREE.CylinderGeometry(0.03 * k, 0.11 * k, 0.08 * k, 6), cap, B.at(p.x, p.y + 0.16 * k, p.z)); B.geo(new THREE.CylinderGeometry(0.09 * k, 0.09 * k, 0.04 * k, 6), cap, B.at(p.x, p.y - 0.14 * k, p.z));
      for (let q = 0; q < 4; q++) { const an = q * Math.PI / 2 + Math.PI / 4, gx = Math.cos(an) * 0.09 * k, gz = Math.sin(an) * 0.09 * k; D.rod(V(p.x + gx, p.y - 0.13 * k, p.z + gz), V(p.x + gx, p.y + 0.13 * k, p.z + gz), 0.006, 0.006, cap, 3); }
      if (to && to.isVector3) B.rod(V(p.x, p.y + 0.19 * k, p.z), to, 0.008, 0.008, C.metal, 3);
      else if (to) RIGS.lanternBracket(B, KIT, to.m.z, mastR(to.m, p.y + 0.19 * k + 0.1), p, p.y + 0.19 * k);   // on an iron bracket off mast to.m
      glass.push([p.x, p.y, p.z, kd]);
    };
    if (G.gaff) {   // gaff rig: a lantern lashed in the mizzen's forward shrouds on each side (as the basic ones are)
      const P = gaffPlan(G)[0];
      for (let sd = 0; sd < 2; sd++) {
        const a = P.feet[sd][0], b = P.tops[sd][0].clone().applyMatrix4(P.F), q = a.clone().lerp(b, 1.45 / a.distanceTo(b)), p = q.clone(); p.x -= (sd ? -1 : 1) * 0.15; p.y -= 0.2; if (P.m.pole) FLEET.lampIron(P, sd, q, p, G, KIT);
        B.rod(q, V(p.x, q.y, p.z), 0.012, 0.012, C.metal, 4, true); lantern(p, V(p.x, q.y + 0.01, p.z));
      }
    } else for (const m of G.masts) { const M = unitMatrix(m);
      // (not under the starboard spreader of masts[0]: the burgee's flag halyard comes down there and it would fly through it)
      for (const sx of m === G.masts[0] ? [1] : [1, -1]) { const p = V(sx * 0.5, 4.6, MAST_Z + (flush ? -0.05 : 0.04)).applyMatrix4(M); lantern(p, { m }); } }   // (on brackets off the mast, not hung from the spreaders)
    const bz = flush ? 3.98 : G.lampZ ?? G.bow + (G.bowLamp ?? (G.gaff ? 0.32 : 0.4)) * G.sprit, sp = flush ? 0.99 + 0.11 * (bz - 3.05) / 1.15 : spritAt(G, bz), bx = flush ? -0.3 : -0.15;
    lantern(V(bx, sp - 0.3, bz), V(bx * 0.15, sp - 0.02, bz), 0.85, 2);   // (the bow lantern keeps the basic one's size: the bobstay and its whiskers are close)
    if (G.gaff) gaffPlan(G).forEach((P) => { const q = mastPt(P.m, P.m.h + 0.13, P.zT); glass.push([0, q.y, q.z, 3]); });
    else for (const m of G.masts) glass.push([0, m.top + 0.09 * m.sy + 0.07, m.z, 3]);
  }

  if (DUE()) yield;
  if (lv('signal') > 1) { B.tag('signal'); D.tag('signal');   // a longer brass gun for the long-range flares; the best is a heavy bronze gun with reinforcing rings
    const best = lv('signal') > 2, col = best ? BRONZE : C.brass, k = (best ? 1.28 : 1.08) * gk, len = best ? 1.3 : 1.35;
    const z = -2.7, onCap = (G.bul || 0) > 0.2, x = onCap ? beamAt(z) - 0.05 * dk : beamAt(z) - 0.19, y = onCap ? sheerAt(z) : dy(z), hp = onCap ? 0.42 * gk : 0.72 + sheerAt(z) - sheer0(z);   // (over the lifelines, which follow her sheer)
    B.rod(V(x, y - 0.02, z), V(x, y + hp, z), 0.03 * k, 0.026 * k, C.metal, 6, true); B.geo(new THREE.CylinderGeometry(0.05 * k, 0.05 * k, 0.03 * gk, 8), C.metal, B.at(x, y + hp - 0.012 * gk, z));
    const a = V(x - 0.14 * gk, y + hp + 0.02 * k, z + 0.07 * gk), b = a.clone().lerp(V(x + 0.36 * gk, y + hp + 0.16 * gk, z - 0.18 * gk), len), ry = Math.atan2(b.x - a.x, b.z - a.z);
    GEAR.gunBarrel(B, D, a, b, 0.056 * k, col, best ? C.brass : BRONZE);
    D.rod(V(a.x - 0.05 * gk, a.y + 0.02 * gk, a.z + 0.025 * gk), V(x - 0.05 * gk, y + hp * 0.45, z + 0.02 * gk), 0.006 * gk, 0.006 * gk, C.rope, 3);   // the firing lanyard
  }

  if (DUE()) yield;
  if (lv('nest') > 1) { B.tag('nest'); D.tag('nest');   // the lookout's top: a deeper barrel with a guard rail; the best is brass-bound, on braces, with a spyglass on the rail
    const best = lv('nest') > 2, m = tallestMast(G), sq = G.barque && m.square, r = sq ? 0.44 : 0.36, h = best ? 0.64 : 0.58, yf = sq ? mastPt(m, sq.yards[sq.yards.length - 1].h + 0.9).y : m.top - 1.0 * m.sy - 0.25, y = yf + h / 2, yr = yf + h + 0.3;
    // Round the spar that stands there, on its rake (sparAxisZ): a gaff rig's topmast stands before the lower mast's line, and the
    // ketch's nest stood half a metre before hers when it was placed on the mast's foot line (sq: the barque's, at her main royal masthead
    // over the royal yard, a whaler's lookout: at the doubling her topsails hung through it; she is climbed by her ratlines).
    const mz = sparAxisZ(G, m, y);
    const arcs = [[Math.PI * 0.1, Math.PI * 0.32], [-Math.PI * 0.42, Math.PI * 0.32]], P = (u, rr, yy) => V(rr * Math.sin(u), yy, mz + rr * Math.cos(u));
    for (const [a0, len] of arcs) {
      B.geo(new THREE.CylinderGeometry(r, r * 0.8, h, 5, 1, true, a0, len), C.trim, B.at(0, y, mz));
      B.geo(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.04, 5, 1, false, a0, len), C.margin, B.at(0, yf, mz));
      for (let k = 0; k < 5; k++) { const u0 = a0 + len * k / 5, u1 = a0 + len * (k + 1) / 5;
        B.rod(P(u0, r, yf + h), P(u1, r, yf + h), 0.022, 0.022, best ? C.brass : C.dark, 4);
        if (best) B.rod(P(u0, r * 0.9 + 0.006, y), P(u1, r * 0.9 + 0.006, y), 0.014, 0.014, C.brass, 4);       // a brass hoop round the middle
        B.rod(P(u0, r, yr), P(u1, r, yr), 0.014, 0.014, C.metal, 4); }                                          // the guard rail
      for (let k = 0; k <= 2; k++) { const u = a0 + len * k / 2; B.rod(P(u, r, yf + h - 0.01), P(u, r, yr), 0.012, 0.012, C.metal, 4); }
      if (best) { const u = a0 + len / 2, yb = sq ? yf - 0.45 : Math.max(m.top - 1.34 * m.sy, yf - 0.45), f = P(u, mastR(m, yb) * 0.6, yb); f.z += sparAxisZ(G, m, yb) - mz;   // (its foot on the spar at its own height)
        B.rod(f, P(u, r * 0.74, yf - 0.01), 0.018, 0.018, C.trim, 4); }   // a brace under the floor
    }
    if (best) { const u = Math.PI * 0.27, p = P(u, r, yr), q = p.clone().add(V(Math.sin(u) * 0.3, 0.04, Math.cos(u) * 0.3)), e = p.clone().add(V(-Math.sin(u) * 0.14, -0.02, -Math.cos(u) * 0.14));
      D.rod(e, q, 0.026, 0.034, C.brass, 6, true); D.geo(new THREE.SphereGeometry(0.024, 6, 4), C.dark, D.at(p.x, p.y + 0.012, p.z)); }   // the spyglass on its swivel
    // The ladder up the fore face of the mast, on its rake, to the fore face of the spar under the floor (a topmast: m.r * 0.5 thick there).
    const lo = G.gaff ? 0.03 : 0.07, y0 = houseTop(G, m.z) + 0.3, zl = mastZAt(m, y0) + mastR(m, y0) + lo;   // (a bermudan mast's ladder stands 7 cm off it: the burgee, blown aft and inboard, brushed its rungs)
    const zu = sparAxisZ(G, m, yf) + (G.gaff && (yf - m.y) / Math.cos(m.rake) > m.hounds + CAP_UP ? m.r * 0.5 : mastR(m, y)) + lo;
    if (!sq) for (const sx of [1, -1]) D.rod(V(sx * 0.16, y0, zl), V(sx * 0.18, yf, zu), 0.012, 0.012, C.rope, 3);
    for (let k = 1; k < 9 && !sq; k++) { const u = k / 9; if (Math.abs(lerp(y0, yf, u) - m.y) < 0.12) continue;   // (no rung where the boom's jaws swing: the deck rises, the boom does not)
      D.box(0.34, 0.02, 0.03, C.rope, 0, lerp(y0, yf, u), lerp(zl, zu, u)); }
  }
}
// The better rudders (in the tiller's own frame, added to the broad blade and end plate that refitBoatModel builds): the racing
// rudder is bronze-strapped with a brass-bound tiller; the spade rudder has a fuller foil, a wide bronze end plate and a tiller extension.
// The rudder blade's centre (tiller frame) for a blade rw times the plain one's chord: z where it hangs free; a rudder hung on a
// long keel's heel (G.rudderK) keeps its leading edge on the sternpost and grows aft.
function rudderZc(G, kk, rw, z) { return G.rudderK ? z + (rw - 1) * (0.08 - 0.2 * (0.7 + 0.3 * kk)) : z; }
function buildRudderTier(TB, G, lv) {
  if (lv < 2) return;
  const kk = G.rudderK || G.keelK || 1, H = 0.95 * kk, W = 0.4 * 1.45 * (0.7 + 0.3 * kk), yc = -1.205 - 0.475 * kk - (G.lift || 0), zc = rudderZc(G, kk, 1.45, 0.3 - 0.08 * 0.45), yb = yc - H / 2, best = lv > 2;
  for (const u of [0.3, 0, -0.3]) TB.box(0.092, 0.04, W + 0.03, BRONZE, 0, yc + H * u, zc);
  TB.box(0.1, 0.036, 0.13, C.brass, 0, G.wheel ? 0.018 : 0.088, G.wheel ? 0 : -0.02);                        // a cap on the rudder head (a ship's: on her quadrant's boss)
  if (!G.wheel) for (const u of best ? [0.1, 0.36, 0.62] : [0.1, 0.5]) TB.geo(new THREE.CylinderGeometry(0.045 - 0.012 * u, 0.046 - 0.012 * u, 0.045, 8), best ? BRONZE : C.brass, TB.at(0, 0.02 + 0.08 * u, 1.22 * u, Math.PI / 2 - 0.065, 0, 0));
  if (best) {
    if (!G.rudderK) plate(TB, [[zc + W / 2 - 0.01, yb + 0.03], [zc + W / 2 + 0.17, yb + 0.03], [zc + W / 2 - 0.01, yb + 0.55 * kk]], 0.06, C.bottom);   // the balance ahead of the post (none on a rudder hung on a keel)
    plate(TB, [[zc - W / 2 + 0.01, yb + H - 0.06], [zc - W / 2 + 0.01, yb + 0.05], [zc - W / 2 - 0.15, yc - 0.1 * kk]], 0.05, C.bottom);   // a fuller trailing edge
    TB.box(0.16, 0.04, W + (G.rudderK ? 0.03 : 0.36), BRONZE, 0, yb - 0.005, zc + (G.rudderK ? 0 : 0.01));   // (the shoe under the foot; under the balance where there is one)
    if (!G.wheel) { TB.rod(V(0, 0.112, 0.5), V(0, 0.136, 1.16), 0.013, 0.011, C.trim, 5, true); TB.geo(new THREE.SphereGeometry(0.022, 6, 4), C.brass, TB.at(0, 0.112, 0.5)); }   // the tiller extension, stowed along the tiller
  }
}

const _wr = new THREE.Vector3(), _wq = new THREE.Quaternion(), _YAX = new THREE.Vector3(0, 1, 0), _ZAX = new THREE.Vector3(0, 0, 1);
const disposeTree = (o) => o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.skeleton) c.skeleton.dispose(); });   // (the moving parts' bones are a texture on the card)
const _proxy = { rotation: null, scale: null, position: { x: 0, y: BOOM_Y, z: MAST_Z } };
/**
 * Rebuild a boat model in place as another tier, with upgrade parts and paint. model: what buildBoatModel returned (the
 * same object ocean.js holds: its fields are replaced, so the sailing code carries on with the new rig). The captain,
 * tiller and lantern groups and the lantern and side-light materials are kept: player.js, crew.js and sky.js hold them.
 * spec: { tier 0..3, up: { keel, winch, vane, platform, rods, livewell, icebox, sonar, crane, lights, bunk, signal, nest,
 *         copper, rudder, cloth }, look: { hull, stripe, bottom, boot, finish (WOODS), sail, jib, band, cloth (CLOTHS), rope, pattern,
 *         figure, flag, name, port } }. A part's level may be 1 to 3 (buildPartTiers); colours are CSS strings.
 * Returns model, with model.extra = what drawExtraRig needs and model.geom = RIG[tier].
 */
export function refitBoatModel(model, LOOK, spec = {}) { return drain(refitSteps(model, LOOK, spec, false)); }
// The same fit-out over several calls (Phase 14: a town fjord boat's fit-out, and the north's warm of it, took 34 to 48 ms in one
// frame). job.step() does one part and returns null; the last returns the model, the same model refitBoatModel makes, byte for byte
// (tests/perf/build-steps-node.mjs, with other boats built between the steps). The parts: the fjord boat's skin a few stations at a
// time and the rest of her hull (fjordboat.js buildFjordBoatSteps), the meshes, the sails, the rest. Between two calls the module's
// state (the colours C, the lines HL, the finish FIN and the bow roller) is the caller's again, and this job's is put back for the
// next part, so the player's boat or another built in between is not changed and does not change this one. The last call leaves the
// roller where the fit-out puts it, as refitBoatModel does (boatkit.js puts the player's back). Other boats refit in fewer parts.
export const REFIT_STEPS_MAX = 16;   // no fit-out takes more parts than this (tests/perf/build-steps-node.mjs; boatkit.js kitWarm)
// hold: every part is built beside the boat, which stays whole and as she was; then job.ready is true and step does nothing more
// until job.fit() puts the new parts on her, in one go (shipyard.js builds the next boat so while the player looks at the slip).
export function refitBoatModelSteps(model, LOOK, spec = {}, { hold = false } = {}) {
  const gen = refitSteps(model, LOOK, spec, true, hold);
  const grab = () => ({ C: { ...C }, HL, FIN: { ...FIN }, R: { ...ROLLER } });
  const put = (st) => { Object.assign(C, st.C); HL = st.HL; Object.assign(FIN, st.FIN); Object.assign(ROLLER, st.R); };
  let mine = null, done = null, held = false;
  const job = {
    get ready() { return held; },
    /** Put her new parts on: what is still to be built is built first. Returns the boat. */
    fit() { while (!held && !done) job.step(); held = false; while (!done) job.step(); return done; },
    /** ms: about how long to build for (none: one of the parts above). Returns the finished boat, else null. */
    step(ms) {
      if (done || held) return done;
      const outer = grab(); if (mine) put(mine);
      let r = null;
      try { slice(ms, () => { r = gen.next(); return r.done || (held = r.value === READY); }); }
      finally {   // (on a throw the caller's state comes back too)
        if (r && r.done) { done = r.value; mine = null; Object.assign(C, outer.C); HL = outer.HL; Object.assign(FIN, outer.FIN); }   // (the roller as she left it)
        else { mine = grab(); put(outer); }
      }
      return done;
    },
  };
  return job;
}
// Finer still, for a caller with a clock: job.step(ms) runs on until about ms have gone (at least one slice), stopping wherever a
// builder asks DUE(); with no ms the parts are the old ones. DUE answers no outside such a step, so every other caller's generators
// run straight through. (The yields are all between whole parts of a boat, and the module's state goes with her across them.)
const NEVER = () => false; let DUE = NEVER;
function slice(ms, next) {   // next(): one step of a job, true when it is finished
  if (ms == null) return next();
  const end = performance.now() + ms, outer = DUE, due = () => performance.now() > end; DUE = due;
  try { for (;;) if (next() || due()) return; } finally { DUE = outer; }
}
function drain(gen) { let r; do r = gen.next(); while (!r.done); return r.value; }
// She is built beside the boat as she is: `model` in here is a stage that reads through to the boat (its prototype) and takes every
// field written, `root`, `hidden` and `tiller` are groups of its own, and what would show on the boat at once (the paint of a kept
// material, where a streamer flies) waits in `late`. The last lines take the old parts off and put all of it on her together, so
// a fit-out over several frames (hold: refitBoatModelSteps) leaves her whole and as she was until then.
const READY = {};   // yielded once, when hold: all is built and nothing of the boat has changed yet
const stageOf = (boat) => {
  const at = (o) => ({ position: o.position.clone(), rotation: o.rotation.clone(), scale: o.scale.clone(), material: o.material }), sailor = boat.captain.children[0];
  return Object.assign(Object.create(boat), { root: new THREE.Group(), hidden: new THREE.Group(), tiller: new THREE.Group(), captain: { position: boat.captain.position.clone(), children: sailor ? [{ position: sailor.position.clone() }] : [] },
    pennant: at(boat.pennant), ensign: at(boat.ensign), burgee: at(boat.burgee), lantern: at(boat.lantern), fadeMats: [], plateTex: null });
};
const STAGED = ['root', 'hidden', 'tiller', 'captain', 'pennant', 'ensign', 'burgee', 'lantern', 'fadeMats'];   // (not fields to copy over: what is on them is)
/** The boat as she will be once her new parts are on, for whoever measures her before that (hold, a generator function (view, due)): `root` has
 *  what stays on her and the parts to come, each where it will be. */
function viewOf(boat, model, owned) {
  const outer = boat.root, stage = model.root, stand = new Map(), parts = [...owned];
  for (const k of ['pennant', 'ensign', 'burgee', 'lantern']) { const c = boat[k].clone(); c.position.copy(model[k].position); c.rotation.copy(model[k].rotation); c.scale.copy(model[k].scale); stand.set(boat[k], c); stage.add(c); }
  model.tiller.name = boat.tiller.name; model.tiller.visible = boat.tiller.visible; stand.set(boat.tiller, model.tiller); stage.add(model.tiller);
  stage.matrixAutoUpdate = false;
  const old = new Set(boat.owned || []), children = [...outer.children.filter((c) => !old.has(c)).map((c) => stand.get(c) || c), ...parts];
  const root = { children, userData: { stow: model.extra.stow }, matrixWorld: outer.matrixWorld,
    updateMatrixWorld() { outer.updateMatrixWorld(true); stage.matrix.copy(outer.matrixWorld); stage.updateMatrixWorld(true); }, traverse(f) { for (const c of children) c.traverse(f); } };
  return { root, detail: model.detail, rig: model.rig, jib: model.jib, boomPivot: model.boomPivot, extra: model.extra, captain: boat.captain, hidden: boat.hidden, capY: model.captain.position.y };
}
function* refitSteps(boat, LOOK, spec, fine, hold = false) {
  const model = stageOf(boat), late = [];
  const tier = clamp(spec.tier | 0, 0, RIG.length - 1), G = RIG[tier], up = spec.up || {}, look = spec.look || {}, root = model.root;
  const keepC = { ...C };
  HULLS.paintAsBuilt(C, tier, look);   // her own paint as built (hulls.js), where the player has not painted her
  if (look.hull) C.hull = look.hull; if (look.stripe) C.stripe = look.stripe; if (look.bottom) C.bottom = look.bottom;
  if (look.boot) C.boot = look.boot; if (look.rope) C.rope = look.rope;
  // Finishes: varnished topsides show the wood instead of the paint; a sheathed bottom shows its metal instead of the bottom paint.
  const sheath = clamp(up.copper | 0, 0, SHEATHING.length - 1), wood = clamp(look.finish | 0, 0, WOODS.length - 1);
  if (wood) C.hull = WOODS[wood];
  if (sheath) C.bottom = SHEATHING[sheath];
  FIN.wood = wood; FIN.metal = sheath;
  // Sail cloth: canvas as built (red headsails with a white band), or tanbark or modern white on every sail; a sail colour dyes any of them.
  const LV = HULLS.LIVERY[tier] || {}, cloth = clamp((look.cloth | 0) || (!look.sail && LV.cloth) || 0, 0, CLOTHS.length - 1), plainSails = !!look.sail || cloth > 0;
  // (G.canvas: a ship's sails are plain canvas as built, the headsails too: the barque's; a colour the player chooses still dyes them)
  const sailCol = look.sail || CLOTHS[cloth] || SAIL_CLOTH[clamp(up.cloth | 0, 0, 3)], bandCol = look.band || (G.canvas ? sailCol : look.stripe || LV.band || C.stripe), jibCol = look.jib || look.sail || CLOTHS[cloth] || (G.canvas ? sailCol : LV.jib || C.jib);
  const headBand = plainSails || G.canvas || LV.jib ? bandCol : C.main;   // headsails in the sloop's colours: the red jib cloth with a white band
  const pattern = look.pattern | 0;
  // What stays: materials (so nothing recompiles), the three groups other modules hold, the streamers.
  const M = boat.mats || (boat.mats = { hull: boat.hull.material, rig: boat.rig.material, tellR: boat.tellMain.material, tellG: boat.tellJibS.material,
    rope: boat.ropes.mesh.material, tiller: boat.tiller.children[0].material, plate: null });
  const owned = model.owned = [], add = (o) => { root.add(o); owned.push(o); return o; };
  HL = G.lines;
  ROLLER.x = G.gaff ? G.rollerX || 0.2 : 0.13; ROLLER.y = tier ? sheerAt(G.bow - 0.05) + 0.02 : 0.93; ROLLER.z = tier ? G.bow + 0.2 : 3.88;
  if (G.small) { ROLLER.x = 0.05; ROLLER.y = sheerAt(G.bow - 0.05) + 0.03; ROLLER.z = G.bow + 0.1; }
  if (G.roller) [ROLLER.x, ROLLER.y, ROLLER.z] = G.roller;
  model.captain.position.y = G.small ? (G.small === 'dinghy' ? SMALL.dinghy.floor : SMALL[G.small].sole) + FOOT_DOWN : 0.78 + (G.lift || 0);   // (G.lift: the brigantine's higher deck)   // her feet on the sole
  model.capFoot = G.small ? [0.16, FOOT_DOWN, model.captain.position.y] : null;   // (ocean.js: the foot spread and the sole's drop below the group, for the lean's pivot)
  // Whether he ducks as the boom comes across (ocean.js): only where the aftermost boom's end swings over his head. Where it
  // ends ahead of him (the sloop's), bending forward put his head under it.
  { const ma = G.masts[0], bl = ma.gaff0 ? ma.boom : BOOM_LEN * (ma.s || 1); model.capDuck = !G.small && ma.z - bl < model.captain.position.z + 0.3; }
  model.capMax = G.small ? CAP_MAX_SMALL[G.small] : 0.38;   // how far up to windward the sailor slides (ocean.js), clear of the hull's sides
  if (G.gaff && !gaffPlans.has(G)) yield* gaffPlanSteps(G);   // (worked out once for each rig)
  const glass = [], X = { tier, G, booms: [], topsails: [], heads: [], ropes: null, units: [], flagEm: null, pennantEm: null, leads: G.small ? [] : sheetLeads(G) };
  let far = 0, near = 0;
  try {
    const HB_ = makeBatch(), DB = makeBatch(), RB = makeBatch();
    if (G.small === 'outrigger') yield* OUTRIG.buildOutriggerSteps(HB_, DB, RB, up, glass, G, OKIT, fine);   // (outrigger.js)
    else if (G.small === 'fjordboat') yield* FJORD.buildFjordBoatSteps(HB_, DB, RB, up, glass, G, OKIT, fine);   // (fjordboat.js; in parts when fine)
    else if (G.small) { yield* (G.small === 'dinghy' ? buildDinghySteps : buildSkiffSteps)(HB_, DB, RB, smallBase(up), glass, G); yield* buildSmallTiersSteps(HB_, DB, G, up); }
    else if (G.cat) yield* FLEET.buildCatHulls(HB_, G, KIT, function* (L) { const s = HL; HL = L; yield* buildBigHullSteps(HB_); HL = s; });   // (each of her hulls is drawn as a keelboat's)
    else if (G.yacht) yield* YACHT.buildHull(HB_, G, KIT, () => DUE());   // (her overhangs: her paint bands follow the water, not her keel)
    else yield* buildHullSteps(HB_);
    if (DUE()) yield;
    if (G.small) { /* an open boat: everything is built above */ }
    else if (tier === 0) { yield* buildFittingsSteps(HB_, glass); yield* buildDetailsSteps(DB, up); yield* buildRigSteps(RB, DB); }
    else {
      if (G.cat) yield* FLEET.buildCatDeck(HB_, DB, G, KIT, glass, () => DUE()); else { yield* buildBigFittingsSteps(HB_, G, glass, DB); yield* buildBigDetailsSteps(DB, G); } if (DUE()) yield; if (DUE()) yield; if (G.smack) buildSmackGear(HB_, DB, G); if (DUE()) yield; if (G.lugger) FLEET.buildLuggerGear(HB_, DB, G, KIT); if (DUE()) yield; if (G.junk) JUNKS.buildJunkGear(HB_, DB, G, KIT); if (DUE()) yield; if (G.ketch) KETCH.buildKetchGear(HB_, DB, G, KIT, glass); if (DUE()) yield; if (G.brig) BRIGS.buildBrigGear(HB_, DB, RB, G, KIT); if (DUE()) yield; if (G.barque) yield* BARQUES.buildBarqueGear(HB_, DB, RB, G, KIT, () => DUE());
      // Standing rig: each mast unit, then the stays between them, the headstays and the backstay.
      if (G.gaff) yield* buildGaffStandingSteps(RB, DB, G); else {
      let tallest = G.masts[0]; for (const m of G.masts) if (m.top > tallest.top) tallest = m;
      for (let i = 0; i < G.masts.length; i++) { const m = G.masts[i], mx = unitMatrix(m); X.units.push(mx); RB.xform(mx); yield* buildMastUnitSteps(RB, m === tallest, i, m, DB, G); RB.xform(null); }
      const wk = G.lines.dk;   // wires as thick in pixels as the sloop's at the camera distance for this size
      RB.tag('stays');
      for (let i = 0; i + 1 < G.masts.length; i++) RB.rod(V(0, G.masts[i].top - 0.03, G.masts[i].z), V(0, G.masts[i + 1].top - 0.03, G.masts[i + 1].z), 0.012 * wk, 0.012 * wk, C.wire, 4);
      for (const h of headPlan(G)) RB.rod(h.foot, h.top, 0.012 * wk, 0.012 * wk, C.wire, 4);
      const m0 = G.masts[0], head = V(0, m0.top - 0.02, m0.z), split = V(0, 2.75, -2.62).applyMatrix4(X.units[0]);
      if (split.z < STERN_Z + 0.25) split.lerp(head, (STERN_Z + 0.25 - split.z) / (head.z - split.z));   // up the same line, so the legs come down over the boat
      if (G.yacht) split.set(0, sheerAt(-3.2), -3.2).lerp(head, 0.13);   // (her long stay runs in one straight line to her counter, no knee where the legs part)
      RB.tag('backstay');
      RB.rod(head, split, 0.011 * wk, 0.011 * wk, C.wire, 4);
      for (const sx of [1, -1]) RB.rod(split, V(sx * (G.backX ?? beamAt(-3.2) - 0.12), sheerAt(-3.2), -3.2), 0.01 * wk, 0.01 * wk, C.wire, 4);
      X.ensignAt = split.clone().lerp(head, 0.55 / (head.y - split.y));   // the ensign flies on the backstay over the stern, as on the sloop
      { const es = [1, 1.15, 1.3, 1.4][G.like ?? tier], E = tier >= 2 ? X.ensignAt : V(0, 3.25, -2.25).applyMatrix4(X.units[0]);   // (where the streamers below put it)
        RIGS.ensignHalyard(RB, KIT, head, split, V(G.backX ?? beamAt(-3.2) - 0.12, sheerAt(-3.2), -3.2), E, 0.2 * es); }   // its flag halyard, up and down the backstay
      }
    }
    if (DUE()) yield;
    if (!G.small) { yield* buildUpgradePartsSteps(HB_, DB, G, tierBase(up), glass); yield* buildPartTiersSteps(HB_, DB, G, up, glass); if (DUE()) yield; yield* buildParts2Steps(HB_, DB, G, up, glass, KIT, () => DUE()); if (DUE()) yield; if (G.cat) FLEET.catFigureheads(HB_, G, (g) => buildFigurehead(HB_, g, look.figure | 0)); else buildFigurehead(HB_, G, look.figure | 0); }
    if (DUE()) yield;
    buildHelmSeat(HB_, G, KIT); fitHelm(model, G); if (DUE()) yield;
    const cardAt = buildCompass(DB, G, KIT, G.small ? 0 : tier ? roofTop(G, -0.3) : 1.285);   // the steering compass by the helm (helmseats.js; the catamaran's is in her pedestal)
    buildKeepsakes(DB, tier, V);   // what her people have put down (keepsakes.js)
    if (fine) yield;
    late.push(() => { footWear(M.hull, G); setHullAge(M.hull, tier); });   // her age as built, for the wear the shader draws (patina.js)
    const hull = HB_.mesh(M.hull); hull.name = 'ship-hull'; hull.layers.enable(LAYER.reflect); add(hull);
    if (DUE()) yield;
    const detail = DB.mesh(M.hull); detail.name = 'ship-detail'; detail.castShadow = false; add(detail);
    if (DUE()) yield;
    const rig = RB.mesh(M.rig); rig.name = 'ship-rig'; rig.layers.enable(LAYER.reflect); add(rig);
    far += HB_.triangles + RB.triangles; near += DB.triangles;
    if (DUE()) yield;
    X.wind = X.lid = X.well = X.fish = X.crankL = X.crankR = null;   // the catamaran's moving deck gear (movingPart): the bone of each part
    if (G.cat) X.rudders = FLEET.buildCatRudders(HB_, G, KIT, up.rudder | 0);   // her rudders and her wheel belong to the same mesh
    if (G.cat && G.wheel) { const H = model.helmWheel; buildWheel(G, KIT, movingPart(HB_, 'wheel', [H.x, H.y, H.z])); }
    if (HB_.moving) { const [m, bones] = movingMesh(HB_.moving, M.hull); add(m); Object.assign(X, bones); if (G.cat) { m.castShadow = true; X.rudders[0].bind(X); m.userData.steer = X.rudders[0]; } X.movingMesh = m; far += HB_.moving.b.triangles; }
    model.shipsBoat = null; model.shipsBoatFalls = null;
    if (G.shipsBoat) { const sb = yield* buildShipsBoatSteps(G, keepC, M.hull); add(sb.mesh); far += sb.triangles; model.shipsBoat = sb.mesh; if (sb.falls) { add(sb.falls); model.shipsBoatFalls = sb.falls; } }   // (shipsboat.js hides it while she is in the water)
    if (G.lugger) { X.flaps = FLEET.buildFlaps(G, KIT, M.hull, add); far += X.flaps.triangles; }   // her dive platforms (shipyard.js folds them)

    if (fine) yield;
    // Booms and boom sails. masts[0] is ocean.js's (model.boomPivot, model.main); the others are drawn by drawExtraRig.
    const fadeMats = model.fadeMats; fadeMats.length = 0; fadeMats.push(M.rig);
    const mkBoom = (m) => {
      const pivot = new THREE.Group(); pivot.position.set(0, m.y, m.z); pivot.scale.set(m.s, m.sy, m.s); add(pivot);
      const BB = makeBatch(); buildBoom(BB); const bm = BB.mesh(M.rig); bm.scale.y = m.s / m.sy; pivot.add(bm); far += BB.triangles;
      const sail = makeSail(sailCol, bandCol, LOOK, true, pattern, Math.round(8 * m.sy), Math.round(11 * m.s), cloth); sail.material.transparent = true; fadeMats.push(sail.material); pivot.add(sail);
      sail.userData.deferNormals = true; sail.userData.bundleR = 0.142 * Math.sqrt(m.s * m.sy) * (G.bundleK ?? 1); sail.userData.sink = Math.max(0, 0.12 * m.sy - 0.05 * m.s - 0.12 * sail.userData.bundleR); far += SAIL_ROWS * SAIL_COLS * 2;   // (bundleK: a tall, narrow main rolls thinner on its long boom: the yacht's)
      return { pivot, sail, spars: [bm] };
    };
    // A gaff boom: the mast's raked frame, in it the pivot that swings (boom, gaff, sail, telltales), all in metres.
    const mkGaffBoom = (m, i) => {
      const rake = new THREE.Group(); rake.position.set(0, m.y, m.z); rake.rotation.x = -m.rake; rake.updateMatrix(); add(rake);
      const pivot = new THREE.Group(); rake.add(pivot);
      const BB = makeBatch(); if (m.junk) JUNKS.buildJunkBoom(BB, m, KIT); else buildGaffBoom(BB, m); const boomMesh = BB.mesh(M.rig); boomMesh.castShadow = false; pivot.add(boomMesh);   // (a thin spar's shadow is not worth a draw call in the shadow pass)
      const GB = makeBatch(); if (m.lug) FLEET.buildLugYard(GB, m, KIT); else buildGaffSpar(GB, m); const gaff = GB.mesh(M.rig); gaff.castShadow = false; pivot.add(gaff); far += BB.triangles + GB.triangles;
      const sail = makeSail(sailCol, bandCol, LOOK, !m.junk, pattern, m.junk ? m.junk.n : Math.round(8 * m.luff / 6.6), Math.round(11 * m.s)); sail.material.transparent = true; fadeMats.push(sail.material); pivot.add(sail);   // (a junk sail: a seam at every batten, no reef points)
      sail.userData.deferNormals = true; sail.userData.bundleR = gaffBundle(m); far += SAIL_ROWS * SAIL_COLS * 2;
      const tell = makeTelltales([[4, 8, 0], [7, 8, 0], [10, 8, 0]], M.tellR); pivot.add(tell); near += 3 * 4;
      const P = gaffPlan(G)[i];
      // A topsail over the gaff (m.topsail): jib-headed, its luff laced to the topmast, its clew at the gaff's tip. It hangs in the boat's
      // own frame (drawGaffBooms sets its three corners every frame), so it is added to the root like a headsail.
      let top = null;
      if (m.topsail) {
        const tm = makeSail(sailCol, bandCol, LOOK, false, pattern, 6, 8, cloth); tm.material.transparent = true; fadeMats.push(tm.material); add(tm);
        tm.userData.furlR = 0.05; far += SAIL_ROWS * SAIL_COLS * 2;
        top = { mesh: tm, k: 1, fill: 0, phase: 2.9 + i, A: topsailPts(m, P).A, B: topsailPts(m, P).B };
        X.topsails.push(top);
      }
      return { rake, pivot, sail, gaff, spars: null, tell, m, i, top, P, core: i === 0, pi: i - 1, a: 0, luff: 0, fill: 0, reefF: 0, phase: 1.1 * i, lines: P.lines, clear: null, stop: P.stop,
        blocks: [mastPt(m, P.cap - 0.14, -P.rH * 0.95), mastPt(m, m.hounds + 0.22, -P.rH * 0.95)] };
    };
    let core, tellMain;
    if (G.gaff) {   // every sail is drawn by drawExtraRig; ocean.js swings and shapes stand-ins that are never drawn
      const sail = new THREE.Mesh(new THREE.BufferGeometry(), M.tellR); sail.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SAIL_ROWS + 1) * (SAIL_COLS + 1) * 3), 3));
      core = { pivot: new THREE.Group(), sail }; core.pivot.position.set(0, BOOM_Y, MAST_Z);
      tellMain = makeTelltales([], M.tellR); model.hidden.add(core.pivot, sail, tellMain);
      for (let i = 0; i < G.masts.length; i++) { const m = G.masts[i]; if (DUE()) yield; if (!m.square) X.booms.push(mkGaffBoom(m, i)); }   // (a square mast's yards and sails: X.square below)
      X.gaff = true; X.ensignBoom = X.booms[0]; X.ensignOff = G.ensignOff; X.ensignStaff = V(0, sheerAt(-3.14 + sternD()) + TAFF[tier] + 1.3 - 0.2 * 1.4, -3.3 + sternD());
    } else {
      if (G.small === 'dinghy' || G.small === 'outrigger' || G.small === 'fjordboat') {   // the lug: boom, yard and sail swing round the mast together (the outrigger's sprit sail the same way: outrigger.js; the fjord boat's square sail too: fjordboat.js)
        const m = G.masts[0], pivot = new THREE.Group(); pivot.position.set(0, m.y, m.z); add(pivot);
        const lug = G.small === 'dinghy' ? buildLug(M.rig) : G.small === 'fjordboat' ? FJORD.buildYard(M.rig, OKIT) : OUTRIG.buildSprit(M.rig, OKIT); pivot.add(lug.boom, lug.yard); far += lug.triangles;
        const sail = makeSail(sailCol, bandCol, LOOK, true, pattern, 6, 7); sail.material.transparent = true; fadeMats.push(sail.material); pivot.add(sail);
        sail.userData.quad = lug.quad; sail.userData.bundleR = lug.square ? 0.1 : 0.07; if (lug.square) sail.userData.sink = 0.07; far += SAIL_ROWS * SAIL_COLS * 2;
        core = { pivot, sail }; X.lug = lug;
      } else core = mkBoom(G.masts[0]);
      tellMain = makeTelltales([[4, 8, 0], [7, 8, 0], [10, 8, 0]], M.tellR); core.pivot.add(tellMain);
      for (let i = 1; i < G.masts.length; i++) { if (DUE()) yield; const b = mkBoom(G.masts[i]); X.booms.push({ ...b, m: G.masts[i], i, a: 0, luff: 0, fill: 0, reefF: 0, phase: 1.1 * i }); }
    }
    core.sail.userData.deferNormals = !!model.main.userData.deferNormals;
    let jib, tellJibP, tellJibS, ropes;
    if (tier === 0) {
      jib = makeSail(jibCol, headBand, LOOK, false, pattern, 8, 11, cloth); jib.material.transparent = true; fadeMats.push(jib.material); add(jib); jib.userData.furlR = 0.066;
      jib.userData.jibRig = { main: core.sail, boomPivot: core.pivot };
      tellJibP = makeTelltales([[3, 2, 1], [6, 2, 1], [9, 2, 1]], M.tellR); tellJibS = makeTelltales([[3, 2, -1], [6, 2, -1], [9, 2, -1]], M.tellG); add(tellJibP); add(tellJibS);
      ropes = makeRopes(28, M.rope); add(ropes.mesh);
      far += SAIL_ROWS * SAIL_COLS * 2; near += 9 * 4 + 28 * 6;
    } else {
      // ocean.js still shapes "the jib" and "the sheets" every frame: give it stand-ins that are never drawn.
      jib = new THREE.Mesh(new THREE.BufferGeometry(), M.tellR); jib.userData.deferNormals = true; jib.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SAIL_ROWS + 1) * (SAIL_COLS + 1) * 3), 3));
      tellJibP = makeTelltales([], M.tellR); tellJibS = makeTelltales([], M.tellG); model.hidden.add(jib, tellJibP, tellJibS);
      const stub = new THREE.Object3D(); model.hidden.add(stub);
      ropes = { mesh: stub, begin() {}, seg() {}, sag() {}, end() {} };
      for (const h of G.small ? [] : headPlan(G)) {
        if (DUE()) yield;
        const n = Math.max(6, Math.round(8 * h.A.distanceTo(h.B) / 6.4));   // panels the sloop's jib's size
        const mesh = makeSail(jibCol, headBand, LOOK, false, pattern, n, 11, cloth); mesh.material.transparent = true; fadeMats.push(mesh.material); add(mesh);
        mesh.userData.furlR = 0.024 * Math.sqrt(0.45 * h.A.distanceTo(h.B) * h.R);   // rolled up: thickest at the foot, the longest row
        mesh.userData.onStay = true;   // (shapeSail: it flogs less wide than a sail on a boom)
        X.heads.push({ ...h, mesh, fill: 0, phase: 1.7 + X.heads.length }); far += SAIL_ROWS * SAIL_COLS * 2;
      }
      if (DUE()) yield;
      if (G.junk) { if (!M.batten) M.batten = makeToonMaterial({ color: JUNKS.JUNK.bamboo, key: 'ship-batten' }); M.batten.transparent = true; fadeMats.push(M.batten);   // her battens: one mesh of rods, drawn at every distance
        X.battens = makeRopes(JUNKS.junkBattenSegs(G), M.batten); X.battens.mesh.name = 'ship-battens'; X.battens.mesh.castShadow = false; add(X.battens.mesh); far += JUNKS.junkBattenSegs(G) * 6; }
      const sqRopes = G.brig ? 10 : G.barque ? G.masts.reduce((a, m) => a + (m.square ? 2 * m.square.yards.length + 2 : 0), 0) : 0;   // (braces and the courses' sheets)
      X.ropes = makeRopes(8 + 6 * G.masts.length + 6 * X.heads.length + (G.junk ? JUNKS.junkRopes(G) : 0) + (G.gaff ? RIGS.hoopSegs(G) : 0) + sqRopes + (G.yacht && spec.spin ? SPIN.SPIN_ROPES : 0), M.rope); add(X.ropes.mesh); near += (40 + (G.gaff ? RIGS.hoopSegs(G) : 0) + sqRopes) * 6;
      if (DUE()) yield;
      if (G.brig) {   // the brigantine's square sails: one mesh of cloth for all three, one of yards, braced round the foremast (brig.js)
        const sq = makeSail(sailCol, bandCol, LOOK, false, pattern, 6, 11, cloth); sq.material.transparent = true; fadeMats.push(sq.material);
        X.square = BRIGS.buildSquareRig(G, KIT, sq, M.rig, add); far += X.square.triangles; }
      if (DUE()) yield;
      if (G.barque) {   // the barque's three square masts: every square sail in one mesh of cloth, every yard in one mesh of spars (brig.js)
        const sq = makeSail(sailCol, bandCol, LOOK, false, pattern, 6, 11, cloth); sq.material.transparent = true; fadeMats.push(sq.material);
        X.square = yield* BRIGS.buildSquareRigs(G, KIT, sq, M.rig, add, () => DUE()); far += X.square.triangles; near += X.square.nearTris; }
    }
    if (DUE()) yield;
    // Every sail with the standard grid (not the square sails' cloth, already one mesh: brig.js) is drawn by one batch: a draw
    // call in each pass for all of them instead of one each (makeSailBatch).
    { const sails = [], NG = (SAIL_ROWS + 1) * (SAIL_COLS + 1);
      root.traverse((o) => { if (!o.isMesh || !o.userData.sailK || o.geometry.userData.gridV !== NG) return;
        for (let q = o; q; q = q.parent) if (q === model.hidden) return;
        sails.push(o); });
      // drawn in this order (with the rig faded the later blend over the earlier): the sails on the masts' pivots, then those
      // hung in the boat's frame (topsails), the headsails last, as three sorted them one by one from the camera aft of her
      const rank = (o) => (o === jib || X.heads.some((q) => q.mesh === o) ? 2 : o.parent === root ? 1 : 0);
      sails.sort((a, b) => rank(a) - rank(b));
      model.sailBatch = null;
      if (G.yacht && spec.spin) {   // the player's racing yacht: her spinnaker, one more part of the same mesh (spinnaker.js)
        const m = G.masts[0], h = headPlan(G)[0], zb = 1.25;
        X.spin = SPIN.buildSpin({ m, top: m.top, stay: [h.foot, h.top], deckY: deckHeight, colours: SPIN.spinColours(C, look, look.band || look.stripe || LV.paint?.stripe || C.stripe),
          blocks: [V(beamAt(zb) - 0.05, sheerAt(zb) + 0.09, zb), V(0.72, 1.0, -0.95)] }, hull, detail);
        sails.push(X.spin.sail);
      } else X.spin = null;
      if (sails.length > 1) { const B = makeSailBatch(sails, LOOK); B.material.transparent = true; fadeMats.push(B.material); add(B); model.sailBatch = B; } }
    if (fine) yield;
    { const c = C.rope; late.push(() => M.rope.color.set(c)); }   // the sheets and falls in the rope colour (look.rope)
    fadeMats.push(M.tellR, M.tellG, M.rope, model.pennant.material, model.ensign.material, model.burgee.material, model.bundles.mesh.material);

    // Streamers: pennant on the tallest mast, ensign on the backstay, burgee under the starboard spreader of masts[0].
    { let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q;
      const U = unitMatrix(G.masts[0]);
      // Sized to the boat, not to the rig's height: the pennant flies from the head of its staff above the masthead light,
      // the ensign from the backstay (sloop, cutter) or from the head of the ensign staff (schooners).
      const ps = G.small ? (X.lug ? 0.36 : 0.55) : G.pennant ?? 1 + 0.06 * (G.like ?? tier), es = G.small ? (X.lug ? 0.32 : 0.5) : [1, 1.15, 1.3, 1.4][G.like ?? tier];
      model.pennant.rotation.set(0, 0, 0); model.pennant.scale.setScalar(ps); model.ensign.scale.setScalar(es); model.burgee.scale.setScalar(G.small || G.noBurgee ? 1e-4 : 1);   // (rotation: the lug tilts it onto its staff, drawExtraRig)
      if (G.gaff) {   // pennant at the head of the tallest topmast's staff, burgee over the fore truck, ensign at the mizzen peak (drawExtraRig)
        const P = gaffPlan(G), f = P[P.length - 1];
        model.pennant.position.copy(mastPt(m, m.h + 1.08 - 0.27 * ps, P[G.masts.indexOf(m)].zT));
        if (G.lugger || G.junk) { X.pennantBoom = X.booms.find((b) => b.m.pen === 'pennant'); X.pennantStaff = model.pennant.position.clone(); }   // (under sail it flies from the staff at her main yard's peak, clear of the yard: drawGaffBooms)
        model.burgee.position.copy(mastPt(f.m, f.m.h + 0.62 + 0.15, f.zT));   // hoisted just clear of the head of the fore staff
      } else {
      model.pennant.position.set(0, G.small ? m.top + 0.5 - 0.27 * ps : m.top + (0.88 - 0.02) * m.sy - 0.27 * ps, m.z);
      if (G.small) { const [lx, , lz] = lanternAt(G); if (X.lug && X.lug.ensignAt) model.ensign.position.copy(X.lug.ensignAt); else if (X.lug) model.ensign.position.set(-lx, 1.08 - 0.2 * es, lz); else model.ensign.position.set(0.8, 1.12 - 0.2 * es, -3.56); }   // from the head of her ensign staff
      else if (X.ensignAt && tier >= 2) model.ensign.position.copy(X.ensignAt); else model.ensign.position.copy(V(0, 3.25, -2.25).applyMatrix4(U));
      model.burgee.position.copy(V(-0.52, 4.75, MAST_Z - 0.06).applyMatrix4(U));
      }
      const fc = look.flag || keepC.stripe; late.push(() => boat.ensign.material.color.set(fc)); X.flagEm = new THREE.Color(fc).multiplyScalar(0.4);
      far += STREAM_SEG * 4; near += STREAM_SEG * 4; }

    // Tiller and rudder: a longer blade under a deeper hull, a broader one with the rudder upgrade.
    if (DUE()) yield;
    const kk = G.rudderK || G.keelK || 1, rw = up.rudder ? 1.45 : 1;   // (rudderK: a blade that stops at the foot of her long keel)
    model.tiller.position.set(0, 0.9 + (G.lift || 0), STERN_Z + 0.1); model.helmHand = null;
    const TB = makeBatch();
    if (G.small) { model.tiller.position.set(0, G.small === 'dinghy' ? 0.47 : SMALL[G.small].tillerY ?? 0.52, STERN_Z); smallTiller(TB, G, up);
      if (SMALL[G.small].tillerAt) { model.tiller.position.fromArray(SMALL[G.small].tillerAt); model.helmGrip = FJORD.HELM_GRIP; model.helmHand = FJORD.HELM_HAND; } }   // (the fjord boat's side rudder: the tiller's frame stands on its stock)
    else {
    if (G.cat && G.wheel) {   // the catamaran's: nothing stands on deck; her wheel's ropes run under the platform to the bar between her rudders (fleet.js buildCatRudders)
    } else if (G.wheel) {   // a ship steered from the wheel (helmseats.js): a quadrant on the rudder head where the tiller was, for the wheel ropes
      TB.box(0.16, 0.2, 0.16, C.trim, 0, -0.1, 0); TB.geo(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 8, 1, false, -0.6, 1.2), C.trim, TB.at(0, -0.12, 0));
      TB.rod(V(0, -0.095, 0), V(0, -0.095, 0.5), 0.035, 0.03, C.metal, 4); TB.box(0.06, 0.07, 0.06, C.metal, 0, -0.07, 0);
    } else {
    TB.rod(V(0, 0.02, 0.0), V(0, 0.103, 1.265), 0.04, 0.026, C.trim, 5, true);
    TB.box(0.08, 0.3, 0.1, C.trim, 0, -0.08, -0.02); }
    if (G.cat) { model.tiller.position.z += 0.3; }
    else if (G.yacht) { X.rudders = YACHT.buildRudder(G, KIT, M.tiller, add, up.rudder | 0, TB); far += X.rudders.triangles; } else {   // (a rudder on each hull; the helm's tiller is on the after beam)
    if (G.junk) JUNKS.buildJunkRudder(TB, G, KIT, up.rudder | 0); else {   // (her big rudder hangs abaft her transom)
    const ly = G.lift || 0;   // (the brigantine's tiller stands G.lift higher over the same blade: its stock comes down to it)
    HULLS.buildRudderBlade(TB, C.bottom, rudderZc(G, kk, rw, 0.3 - 0.08 * (rw - 1)), -1.205 - 0.475 * kk - ly, 0.95 * kk, 0.4 * rw * (0.7 + 0.3 * kk));   // a shaped blade (hulls.js)
    if (up.rudder) TB.box(0.09, 0.08, 0.44 * rw, C.metal, 0, -1.2 - 0.95 * kk - ly, rudderZc(G, kk, rw, 0.3 - 0.03));   // an end plate on the bigger blade
    if (G.post) TB.box(0.06, G.post, 0.09, C.trim, 0, -1.215 - ly + G.post / 2, 0.3 + 0.14);   // (a shallow counter: the post shows between the blade and the hull)
    if (ly) TB.rod(V(0, -0.2, -0.02), V(0, -1.215 - ly + (G.post || 0), 0.3 + 0.14), 0.07, 0.07, C.trim, 6);   // her rudder stock, down through the counter
    buildRudderTier(TB, G, up.rudder | 0);
    } } }
    if (!G.cat) X.wheel = null; X.card = null;
    if (G.cat && G.wheel) { X.card = compassCard(makeToonMaterial); X.cardA = null; X.cardV = 0; add(X.card); far += 28; }   // the steering compass's card
    if (G.cat && G.wheel) { const H = model.helmWheel; H.obj = X.movingMesh; H.bone = X.wheel; X.wheel = { bone: H.bone, fixed: true }; }   // (on the boat, not on the tiller's frame)
    else if (model.helmWheel) {   // the ships' wheel (helmseats.js) in the rudder's mesh, on a bone of its own that shapeExtraRig turns
      const H = model.helmWheel, tp = model.tiller.position, n0 = TB.triangles * 3;
      TB.xform(new THREE.Matrix4().makeTranslation(H.x - tp.x, H.y - tp.y, H.z - tp.z)); buildWheel(G, KIT, TB); TB.xform(null);
      const mesh = TB.mesh(M.tiller), g = mesh.geometry, n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = i < n0 ? 0 : 1; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      const sk = new THREE.SkinnedMesh(g, M.tiller), bones = [new THREE.Bone(), new THREE.Bone()]; sk.name = 'ship-wheel'; sk.userData.parts = mesh.userData.parts;
      sk.castShadow = mesh.castShadow; sk.receiveShadow = mesh.receiveShadow;
      bones[1].position.set(H.x - tp.x, H.y - tp.y, H.z - tp.z);
      for (const b of bones) sk.add(b);
      sk.updateMatrixWorld(true); sk.bind(new THREE.Skeleton(bones)); sk.frustumCulled = false;   // (the bone moves the wheel off the rudder's bounds)
      model.tiller.add(sk); H.obj = sk; H.bone = bones[1]; X.wheel = { bone: bones[1], rest: bones[1].position.clone() };
    } else if (TB.triangles) model.tiller.add(TB.mesh(M.tiller));
    far += TB.triangles;

    // Lights: lantern glass, masthead lights, portholes, and the lit parts of upgrades, all on the lantern's material.
    const LB = makeBatch();
    { const [lx, ly, lz] = lanternAt(G), k = G.small ? 0.66 : lampK(G); model.lantern.position.set(lx, ly, lz); LB.geo(new THREE.CylinderGeometry(0.1 * k, 0.1 * k, 0.28 * k, 6), '#ffffff', LB.at(lx, ly, lz)); }
    if (!G.small) { let m = G.masts[0]; for (const q of G.masts) if (q.top > m.top) m = q;
      const q = G.gaff ? mastPt(m, m.h + 0.13, gaffPlan(G)[G.masts.indexOf(m)].zT) : V(0, m.top + 0.13, m.z); LB.geo(new THREE.SphereGeometry(0.055, 6, 5), '#ffffff', LB.at(0, q.y, q.z)); }
    if (tier === 0) for (const sx of [1, -1]) for (const z of [0.05, 0.9]) LB.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.036, 10), '#ffffff', LB.at(sx * (lerp(0.63, 0.56, 0.62) + 0.008), 0.99, z, 0, 0, Math.PI / 2 + sx * 0.12));
    for (const g of glass) {
      const [x, y, z, kind] = g;
      if (kind === 1 || kind === -1) LB.geo(new THREE.CylinderGeometry(0.105, 0.105, 0.036, 10), '#ffffff', LB.at(x, y, z, 0, 0, Math.PI / 2 + kind * 0.12));
      else if (kind === 2) LB.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.24, 6), '#ffffff', LB.at(x, y, z));
      else if (kind === 6 && g.length < 5) LB.geo(new THREE.CylinderGeometry(0.086, 0.086, 0.276, 6), '#ffffff', LB.at(x, y, z));   // the larger glass of the best lanterns
      else if (kind === 3 && typeof g[4] === 'function') hang(LB, 'lift', g[4], () => LB.geo(new THREE.SphereGeometry(0.09, 7, 5), '#ffffff', LB.at(x, y, z)));   // the dive lamp goes up with its platform
      else if (kind === 3) LB.geo(new THREE.SphereGeometry(0.09, 7, 5), '#ffffff', LB.at(x, y, z));
      else if (kind === 4) LB.box(0.4, 0.03, 0.4, '#ffffff', x, y, z);
      else if (kind === 5) LB.box(0.31, 0.03, 0.31, '#ffffff', x, y, z);
      else if (kind === 14) LB.box(g[5], 0.012, g[6], '#ffffff', x, y, z, 0, 0, g[4]);         // a pane of a pitched skylight: tilt, width, length
      else if (kind === 9) LB.box(0.22, 0.14, 0.012, '#ffffff', x, y, z, -0.35, 0, 0);
      else if (kind === 6) LB.box(0.012, g[6], g[5], '#ffffff', x, y, z, 0, g[7] || 0, g[4]);        // a pane in a house side: lean, length, height
      else if (kind === 7) LB.box(g[5], g[6], 0.012, '#ffffff', x, y, z, g[4], 0, 0);        // a pane in a house front: lean, width, height
      else if (kind === 8) LB.geo(new THREE.CylinderGeometry(0.08, 0.08, 0.008, 10), '#ffffff', LB.at(x, y, z, 0, g[4], g[5]));   // a hull porthole
      else if (kind === 10) LB.geo(new THREE.CylinderGeometry(0.048, 0.048, 0.15, 6), '#ffffff', LB.at(x, y, z));
      else if (kind === 12) LB.box(0.012, 0.14, 0.22, '#ffffff', x, y, z);                  // a screen facing inboard (+x)
      else if (kind === 13) LB.box(0.22, 0.14, 0.012, '#ffffff', x, y, z);                  // a screen facing aft (-z)
      else if (kind === 11) LB.geo(new THREE.SphereGeometry(0.036, 6, 5), '#ffffff', LB.at(x, y, z));
    }
    const gl = LB.mesh(model.lanternMat); gl.castShadow = gl.receiveShadow = false; gl.name = 'ship-glass'; add(gl); far += LB.triangles;
    X.stow = root.userData.stow = stowOf([[HB_, hull], [DB, detail], [LB, gl]]);
    const NB = makeBatch(), h0 = G.houses[0] || { z0: 0, z1: 0, h: 0, w: 0 }, nz = G.small ? G.bow - (G.small === 'dinghy' ? 0.3 : 0.42) : tier ? h0.z1 - 0.25 : 1.25;
    const ny = G.small ? sheerAt(nz) + 0.035 + (SMALL[G.small].navUp || 0) : tier ? deckHeight((h0.z0 + h0.z1) / 2) + h0.h - 0.08 : 1.12, nx = G.small ? 0.055 : tier ? h0.w * 0.93 + (h0.nav || 0) : 0.62, nr = G.small ? 0.03 : 0.05;
    NB.geo(new THREE.SphereGeometry(nr, 6, 5), '#ff3b30', NB.at(nx, ny, nz)); NB.geo(new THREE.SphereGeometry(nr, 6, 5), '#30e070', NB.at(-nx, ny, nz));
    if (cardAt) { compassCardInto(NB, cardAt, KIT); late.push(() => model.navMat.userData.card.set(cardAt.x, cardAt.y, cardAt.z, 0)); X.navCard = model.navMat.userData.card; X.cardA = null; X.cardV = 0; }
    const nav = NB.mesh(model.navMat); nav.name = 'ship-nav'; nav.castShadow = nav.receiveShadow = false; add(nav); far += NB.triangles;

    // Her name across the transom.
    const tex = nameTexture(look.name || SHIP_NAME, look.port || SHIP_PORT);
    if (tex) {
      if (!M.plate) { M.plate = makeToonMaterial({ color: 0xffffff, key: 'ship-name' }); M.plate.alphaTest = 0.45; M.plate.emissive.set('#555555'); }
      late.push(() => { M.plate.map = tex; M.plate.emissiveMap = tex; M.plate.needsUpdate = true; }); model.plateTex = tex;
      let k = G.small ? (X.lug ? 0.32 : 0.56) : G.plateK ?? (tier ? 1 + 0.22 * (G.like ?? tier) : 1), py = tier ? (G.plateY ?? sheerAt(HL.stern) - 0.36 - 0.05 * (G.like ?? tier)) : 0.47;
      if (HL.ctr) {   // a counter's transom is small and round-bottomed: her name goes high on it, no wider than it is there
        const top = sheerAt(HL.stern) - 0.13 * HL.dk; k = Math.min(k, 0.85 * 2 * halfBreadth(HL.stern, top - 0.22 * k) / 0.88); py = top - 0.11 * k;
      }
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.88 * k, 0.22 * k), M.plate);
      if (G.namePlate) { plate.position.set(G.namePlate[0], G.namePlate[1], G.namePlate[2]); plate.scale.setScalar(G.namePlate[3] / k); }   // (a boat that says where her name goes: the outrigger's little flat end aft)
      else if (G.small) plate.position.set(X.lug ? -0.27 : -0.4, X.lug ? 0.31 : 0.25, STERN_Z - 0.006);   // to starboard of the rudder
      else plate.position.set(tier ? 0 : -0.16, py, transomZ(py) - 0.006);
      plate.rotation.set(HL.ctr ? -Math.atan(HL.ctr.rake) : 0, Math.PI, 0); add(plate); far += 2;   // (on a counter's raked transom it leans with it)
    }
    Object.assign(model, { hull, detail, rig, boomPivot: core.pivot, main: core.sail, jib, ropes, tellMain, tellJibP, tellJibS, extra: X, geom: G });
    model.triangles = { far, near: far + near };
    if (hold) {
      if (DUE()) yield;
      detail.visible = boat.detail.visible; if (X.ropes) X.ropes.mesh.visible = detail.visible;
      for (const o of [hull, detail, rig, gl, X.movingMesh, model.helmWheel && model.helmWheel.obj]) if (o) {   // (what the renderer asks of a new mesh the first time it draws it; a skinned one's as built, its bones at rest)
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.isSkinnedMesh) o.boundingSphere = o.geometry.boundingSphere.clone(); if (DUE()) yield; }
      if (typeof hold === 'function') yield* hold(viewOf(boat, model, owned), () => DUE());
      yield READY;
    }

    // Now the boat herself. Only what this file put on her is taken off again (crew.js hangs its seats on the same group).
    detail.visible = boat.detail.visible; if (X.ropes) X.ropes.mesh.visible = detail.visible; if (tier === 0) ropes.mesh.visible = boat.ropes.mesh.visible !== false;
    if (!boat.owned) boat.owned = boat.root.children.filter((c) => c === boat.hull || c === boat.detail || c === boat.rig || c === boat.boomPivot || c === boat.jib
      || c === boat.tellJibP || c === boat.tellJibS || c === boat.ropes.mesh || (c.isMesh && (c.material === boat.lanternMat || c.material === boat.navMat || (c.material.map && c.geometry.type === 'PlaneGeometry'))));
    if (!boat.hidden) { boat.hidden = new THREE.Group(); boat.hidden.visible = false; boat.hidden.name = 'ship-stowed'; }
    for (const c of boat.owned) { boat.root.remove(c); disposeTree(c); if (c.material && c.material.map && c.geometry.type === 'PlaneGeometry' && c.material !== M.plate) c.material.dispose(); }
    for (const g of [boat.hidden, boat.tiller]) for (const c of [...g.children]) { g.remove(c); disposeTree(c); }
    if (boat.plateTex) boat.plateTex.dispose();
    if (boat.hidden.parent !== boat.root) boat.root.add(boat.hidden);
    for (const c of owned) boat.root.add(c);
    for (const k of ['hidden', 'tiller']) for (const c of [...model[k].children]) boat[k].add(c);
    boat.root.userData.stow = X.stow;
    boat.fadeMats.length = 0; boat.fadeMats.push(...model.fadeMats);
    boat.captain.position.y = model.captain.position.y; if (boat.captain.children[0]) boat.captain.children[0].position.copy(model.captain.children[0].position);
    boat.tiller.position.copy(model.tiller.position); boat.lantern.position.copy(model.lantern.position);
    for (const k of ['pennant', 'ensign', 'burgee']) { boat[k].position.copy(model[k].position); boat[k].rotation.copy(model[k].rotation); boat[k].scale.copy(model[k].scale); }
    for (const k of Object.keys(model)) if (!STAGED.includes(k)) boat[k] = model[k];
    for (const f of late) f();
    { const rig = boat.captain.children[0] && boat.captain.children[0].userData.rig;   // the helmsman as he is until the animator has him: standing at her wheel, or seated again
      if (rig && boat.helmWheel) { boat.root.updateMatrixWorld(true); poseAtWheel(rig, wheelGrips(boat, new THREE.Vector3(), _wr), _wr); rig.atWheel = true; }
      else if (rig && rig.atWheel) { poseSeated(rig); rig.atWheel = false; } }
    if (boat.sailBatch) syncSailBatch(boat.sailBatch);   // (drawExtraRig copies them again once they are shaped)
  } finally { HL = LINES0; Object.assign(C, keepC); FIN.wood = FIN.metal = 0; }
  return boat;
}

/**
 * Draw the masts and headsails ocean.js does not know about (tier 1 and up), after boat.update. Mirrors ocean.js's
 * mainsail code in each mast unit's own frame, through the same shapeSail and the same rig clearance.
 * model: the refitted model; st: boat.debug.st; clear: boat.debug.mainClear (or null); sails: per boom / headsail
 * { sheet (rad), luff 0..1, reef 0..3 } from the sail plan (shipyard.js); glow: LOOK.sailGlow.value.
 */
const xA = new THREE.Vector3(), xB = new THREE.Vector3(), xC = new THREE.Vector3();
const HEAD_ROLL = [1, 1, 0.6, 0];
export const TOPPED = 0.07;   // rad: a boom with its sail lowered is topped up on its topping lift, clear of heads in the cockpit
// The drawn swing of a flogging boom (a: the sailing model's boom angle, shake: its flog): it stays on its own side and
// never comes in nearer the centreline than the hardest sheet holds it (0.13 rad), or than a, if that is less (in a tack).
// Swung inboard of that, a luffing boom came down over the helmsman's head and through the stays between the masts.
export const BOOM_HELD = 0.13;
export function flogBoom(a, shake) { const lim = Math.min(Math.abs(a), BOOM_HELD), b = a + shake; return a >= 0 ? Math.max(b, lim) : Math.min(b, -lim); }
const penX = V(0, 0, 0), penY = V(0, 0, 0), penZ = V(0, 0, 0), penM = new THREE.Matrix4();   // the lug's pennant on its staff
const gC = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)], gM = new THREE.Matrix4(), gT = V(0, 0, 0), gP = V(0, 0, 0), gD = V(0, 0, 0), gN = V(0, 0, 0), gQ = V(0, 0, 0), UP_Y = V(0, 1, 0);
const _proxy0 = { rotation: null, scale: null, position: { x: 0, y: 0, z: 0 } };
// The booms, gaffs and sails of a gaff rig (every mast, the aftermost too: it follows ocean.js's own boom angle).
function drawGaffBooms(model, X, st, plan, dt, t, hoist, gust, kf, wxl, wzl, far, R, mkClear) {
  const awaA = Math.abs(st.awa), windward = st.awa >= 0 ? 1 : -1, W = SAIL_COLS + 1, flutter = Math.max(st.luff, (1 - st.quality) * 0.45);
  for (let n = 0; n < X.booms.length; n++) {
    const b = X.booms[n], m = b.m, p = plan && b.pi >= 0 ? plan.booms[b.pi] : null;
    if (!b.clear && mkClear && !m.lug) b.clear = mkClear(b.lines, 0, 0);   // (a lug's luff stands ahead of its mast: the clearance's fit is for cloth abaft it; its swing is held by b.stop alone)
    if (b.core) { b.luff = st.luff; b.a = st.boom; b.reefF = st.reefF; }
    else {
      const sheet = p ? p.sheet : st.sheet, luffT = p ? p.luff : st.luff, reef = p ? p.reef : st.reef;
      b.luff += (luffT * hoist - b.luff) * kf;
      b.a += (windward * Math.min(sheet, awaA) * hoist - b.a) * kf;
      b.reefF += clamp(REEF_LUFF[reef] - b.reefF, -dt * 0.16 * (m.reefRate || 1), dt * 0.16 * (m.reefRate || 1));   // (m.reefRate: a junk sail drops a panel in one pull)
    }
    const ph = b.phase, shake = b.luff * gust * (0.2 * Math.sin(t * 6.3 + ph) + 0.1 * Math.sin(t * 10.7 + 1.0 + ph) + 0.04 * Math.sin(t * 17.9 + ph));
    // The boom eases into its stop: the shrouds' (the clearance), and the gaff's own a little short of them.
    let ang = b.clear ? b.clear.boom(flogBoom(b.a, shake)) : flogBoom(b.a, shake);
    { const lim = b.stop - 0.05, s0 = lim - 0.16, aa = Math.abs(ang); if (aa > s0) ang = Math.sign(ang) * (s0 + 0.16 * Math.tanh((aa - s0) / 0.16)); }
    b.pivot.rotation.y = ang;
    b.pivot.rotation.x = b.luff * gust * 0.015 * (1 + Math.sin(t * 12.7 + ph));   // lifted by the flogging leech, never dipped below its rest (as ocean.js)
    const twistMax = Math.max(0, b.stop - Math.abs(ang) - 0.01);   // the gaff sags off to leeward of the boom, as far as its own stop
    const ease = Math.abs(b.a) / 1.5, camber = (0.12 + 0.1 * ease) * clamp(st.aws / 5, 0.6, 1.2) * (1 - 0.8 * b.luff) * hoist;
    const cb = Math.cos(b.a), sb = Math.sin(b.a);
    b.fill += (clamp((wxl * cb - wzl * sb) * -6, -1, 1) - b.fill) * kf;
    gaffCorners(m, hoist, gC);
    if (m.junk) { b.down = JUNKS.panelsDown(b.reefF, hoist); JUNKS.shapeJunkSail(b.sail, m, b.down, b.fill * camber, b.luff, t, ph, st.side * Math.min(twistMax, (0.09 + 0.2 * ease) * hoist), KIT); }   // (a battened sail: its panels fold down onto the boom)
    else shapeSail(b.sail, gC[0], gC[1], gC[2], b.fill * camber, b.luff, t, ph, st.side * Math.min(twistMax, (0.09 + 0.2 * ease) * hoist) * (m.lug ? 0.3 : 1), b.reefF * hoist, 0.03 * hoist, gC[3]);   // (a lug's yard is held to its mast at the sling: little twist)
    if (b.clear) { _proxy0.rotation = b.pivot.rotation; _proxy0.scale = b.pivot.scale; b.clear.fit(b.sail, _proxy0); } else sailNormals(b.sail);
    b.sail.visible = footBundle(model.bundles, b.sail, model.root, m.junk ? b.down / m.junk.n : 1 - hoist * (1 - b.reefF), hoist < 0.5, 0.7 + 1.9 * n);   // (the gaff still follows its head)
    // The head of the cloth is laced to the gaff: straight from throat to peak, and the spar lies along it.
    const S = b.sail.geometry.attributes.position.array, o0 = SAIL_ROWS * W * 3, o1 = o0 + SAIL_COLS * 3;
    gT.set(S[o0], S[o0 + 1], S[o0 + 2]); gP.set(S[o1], S[o1 + 1], S[o1 + 2]);
    for (let j = 1; j < SAIL_COLS; j++) { const u = j / SAIL_COLS, o = o0 + j * 3; S[o] = lerp(gT.x, gP.x, u); S[o + 1] = lerp(gT.y, gP.y, u); S[o + 2] = lerp(gT.z, gP.z, u); }
    gD.subVectors(gP, gT); const gl = gD.length() || 1; gD.multiplyScalar(1 / gl);
    gN.copy(UP_Y).addScaledVector(gD, -gD.y).normalize();   // square to the gaff, upward: the spar sits on the head of the sail
    b.gaff.position.copy(gT).addScaledVector(gN, 0.05); b.gaff.quaternion.setFromUnitVectors(UP_Y, gD); b.gaff.scale.y = gl / m.gaff;
    b.tell.visible = hoist > 0.6 && st.fine !== false;
    if (b.tell.visible) shapeTelltales(b.tell, b.sail, flutter, t + 0.9 * n);
    b.pivot.updateMatrix(); gM.multiplyMatrices(b.rake.matrix, b.pivot.matrix);
    if (X.ensignBoom === b) {   // the ensign: at the mizzen peak under sail, on its staff at the taffrail with the sails down
      const up = hoist > 0.5;
      // Under sail it flies from its halyard's block at the gaff's tip, its luff hung a little aft of the block on the
      // halyard: aft of the leech, which runs aft and down from the peak, so the flag streams clear of the cloth.
      const eh = model.ensign.userData.hoist * model.ensign.scale.y;
      if (up) {
        gQ.copy(gP).addScaledVector(gD, 0.06).applyMatrix4(gM); qV.copy(gP).addScaledVector(gD, 1.06).applyMatrix4(gM).sub(gQ); qV.y = 0;
        const hl = Math.hypot(qV.x, qV.z) || 1, ek = clamp((0.2 - (wxl * qV.x + wzl * qV.z) / hl) / 0.7, 0, 1);   // ek: how much the wind streams the flag back at the gaff (a dead run, the sheet hard in)
        const eo = X.ensignOff || 0.25;   // (eo: how far aft of the block its luff hangs; further on the brigantine's big peak)
        const ea = eo * (1 - ek) + (b.top ? ENSIGN_TOP * ek : 0);   // (ea: aft of the block; a topsail's clew rides over the peak, so the flag run up above it stands aft of the clew)
        model.ensign.position.set(gQ.x + qV.x / hl * ea, gQ.y + (-0.05 - eh) * (1 - ek) + (0.05 + eh + 0.25 * ek) * ek, gQ.z + qV.z / hl * ea);   // then it rides above the peak, over the gaff and the sail
        if (m.lug) model.ensign.position.copy(gQ.copy(gP).addScaledVector(gD, 0.14 + eh).applyMatrix4(gM));   // (a lug: on the staff at the yard's peak, above the yard)
      } else model.ensign.position.copy(X.ensignStaff);
      if (up && !far && !m.lug) { const e = model.ensign.position; R.seg(gQ.x, gQ.y - 0.02, gQ.z, e.x, e.y + eh, e.z, 0.006); R.seg(e.x, e.y - eh, e.z, e.x, e.y - eh - 0.35, e.z, 0.006); }   // the halyard: block to the head, on from the foot
    }
    if (X.pennantBoom === b) { if (hoist > 0.5) { gQ.copy(gP).addScaledVector(gD, 0.3).applyMatrix4(gM); model.pennant.position.copy(gQ); } else model.pennant.position.copy(X.pennantStaff); }   // the lugger's pennant: on the peak staff of her main yard
    if (X.pennantBoom === b && hoist > 0.5) {   // streaming forward over the masthead (a run with the yard fore and aft, lowered by the reefs), it is turned aside, clear of the masthead light
      const P = model.pennant, L = P.userData.len * P.scale.x, ty = m.y + m.h * Math.cos(m.rake) + 0.15, tz = m.z - m.h * Math.sin(m.rake);
      const dx = -P.position.x, dz = tz - P.position.z, d = Math.hypot(dx, dz);
      if (d > 0.05 && d < L + 0.3 && Math.abs(P.position.y - ty) < 1) {
        const a = Math.atan2(dx, dz), need = Math.asin(Math.min(1, PEN_CLEAR / d)), off = Math.atan2(Math.sin(P.rotation.y - a), Math.cos(P.rotation.y - a));
        if (Math.abs(off) < need) P.rotation.y = a + (off >= 0 ? need : -need);
      }
    }
    if (b.top) {   // the topsail: set while the main is not reefed, rolled along the topmast when it is, and when the sails are down
      const T = b.top, setK = (b.reefF < 0.04 ? 1 : 0) * hoist;
      T.k += clamp(setK - T.k, -dt * 0.45, dt * 0.45);
      xA.copy(T.A); xB.copy(T.B);
      gQ.copy(gP).addScaledVector(gD, 0.1).addScaledVector(gN, 0.1).applyMatrix4(gM); xC.copy(gQ); xC.y += m.topsail.clew ?? TOP_CLEW;   // (the clew rides TOP_CLEW above the gaff's tip: the foot of a sail sheeted in over the boat's middle clears the stay between the caps)
      { const dx = xC.x - xA.x, dz = xC.z - xA.z, ph = Math.atan2(Math.abs(dx), -dz);   // the clew is held aft of the lee topmast shroud: with the gaff
        if (ph > TOP_SWING) { const r = Math.hypot(dx, dz); xC.x = xA.x + (dx < 0 ? -r : r) * Math.sin(TOP_SWING); xC.z = xA.z - r * Math.cos(TOP_SWING); } }   // squared off to its stop the belly blew forward through the shroud (its sheet still runs to the peak)
      if (T.k < 1) { xC.x = xA.x + (xC.x - xA.x) * T.k; xC.y = xA.y + (xC.y - xA.y) * (0.25 + 0.75 * T.k); xC.z = xA.z + (xC.z - xA.z) * T.k; }
      if (X.ensignBoom === b && hoist > 0.5 && T.k > 0.05) {   // the ensign, run up above the peak, streams clear of this topsail's clew: in a gybe, the gaff
        const E = model.ensign, L = E.userData.len * E.scale.x, eh = E.userData.hoist * E.scale.y;   // fore and aft, it flew from just aft of the clew straight forward into it
        const dx = xC.x - E.position.x, dz = xC.z - E.position.z, d = Math.hypot(dx, dz);
        if (d > 0.02 && d < L + ENSIGN_CLEAR && Math.abs(xC.y - E.position.y) < eh + ENSIGN_CLEAR) {
          const a = Math.atan2(dx, dz), need = Math.asin(Math.min(1, ENSIGN_CLEAR / d)), off = Math.atan2(Math.sin(E.rotation.y - a), Math.cos(E.rotation.y - a));
          if (Math.abs(off) < need) E.rotation.y = a + (off >= 0 ? need : -need);   // turned aside, to whichever side it already leans
        }
      }
      { const d = T.mesh.userData.furlR * Math.sqrt(1 - Math.max(0, T.k)) + 0.05, sr = Math.sin(m.rake), cr = Math.cos(m.rake);   // the roll lies aft of the topmast, not round it
        gQ.set(xA.x, xA.y - d * sr, xA.z - d * cr); gT.set(xB.x, xB.y - d * sr, xB.z - d * cr); }
      T.mesh.visible = stayFurl(model.bundles, T.mesh, gQ, gT, T.k, T.mesh.userData.furlR, 2, 4.1);
      if (T.mesh.visible) {
        const jx = (xB.y - xA.y) * (xC.z - xA.z) - (xB.z - xA.z) * (xC.y - xA.y), jz = -(xB.y - xA.y) * (xC.x - xA.x);
        T.fill += (clamp((jx * wxl + jz * wzl) / (Math.hypot(jx, jz) + 1e-6) * 6, -1, 1) - T.fill) * kf;
        shapeSail(T.mesh, xA, xB, xC, T.fill * (0.12 + 0.1 * ease) * clamp(st.aws / 5, 0.6, 1.2) * (1 - 0.8 * b.luff) * hoist, b.luff, t, T.phase);
        if (!far) {   // the sheet: from the clew down to the gaff's peak band, and the halyard up the topmast
          gQ.copy(gP).addScaledVector(gD, 0.1).applyMatrix4(gM); R.seg(xC.x, xC.y, xC.z, gQ.x, gQ.y - 0.35, gQ.z, 0.008);
        }
      }
    }
    if (m.junk) { JUNKS.drawJunkSail(b, gM, X.battens, far ? null : R, KIT, gQ.set(0, m.sheet ? m.sheet.y : 1, m.sheet ? m.sheet.z : m.z - m.boom)); continue; }   // her battens, sheetlets, halyard and lazy jacks
    if (far) continue;
    RIGS.hoops(R, KIT, m, gC[0], gC[1], gM);   // the mast hoops on the luff
    if (!m.lug) RIGS.gaffLiftRope(R, KIT, m, GAFF_STEEVE, gM);   // and the topping lift
    // Sheet from the boom to its horse; the peak halyard from two bands on the gaff to its blocks on the masthead.
    const bt = m.rake + GAFF_STEEVE, sl = SHEET_BOOM * m.s;
    if (m.sheet) { gQ.set(0, sl * Math.sin(bt) - 0.14 * Math.cos(bt), -sl * Math.cos(bt) - 0.14 * Math.sin(bt)).applyMatrix4(gM);
      R.seg(gQ.x - 0.045, gQ.y, gQ.z, -0.05, m.sheet.y, m.sheet.z, 0.009); R.seg(gQ.x + 0.045, gQ.y, gQ.z, 0.05, m.sheet.y, m.sheet.z, 0.009); }
    for (let k = m.lug ? 1 : 0; k < 2; k++) { gQ.copy(b.gaff.position).addScaledVector(gD, gl * (m.lug ? m.lug : k ? 0.45 : 0.8)).addScaledVector(gN, 0.05).applyMatrix4(gM); const q = b.blocks[k]; R.seg(gQ.x, gQ.y, gQ.z, q.x, q.y, q.z, 0.009); }
  }
}
export function drawExtraRig(model, st, clear, plan, dt, t, glow = 0.62, mkClear = null) {
  shapeExtraRig(model, st, clear, plan, dt, t, glow, mkClear);
  if (model.sailBatch) syncSailBatch(model.sailBatch);   // every sail is shaped by now (ocean.js or traders.js before, here the rest)
}
function shapeExtraRig(model, st, clear, plan, dt, t, glow, mkClear) {
  const X = model.extra; if (!X) return;
  if (X.flagEm) model.ensign.material.emissive.copy(X.flagEm).multiplyScalar(flagGlow(glow));
  if (X.lid) {   // the ice chest's lid: up while X.lidT (s, cabins.js sets it) runs, then down again
    X.lidT = Math.max(0, (X.lidT || 0) - dt); const to = X.lidT > 0 ? 1.45 : 0, a = X.lid.rotation.z;
    if (a !== to) X.lid.rotation.z = Math.abs(to - a) < 0.004 ? to : a + (to - a) * Math.min(1, dt * (to ? 7 : 5));
  }
  if (X.well) {   // the livewell's, the same way; the fish go round under it
    X.wellT = Math.max(0, (X.wellT || 0) - dt); const to = X.wellT > 0 ? -1.45 : 0, a = X.well.rotation.z;
    if (a !== to) X.well.rotation.z = Math.abs(to - a) < 0.004 ? to : a + (to - a) * Math.min(1, dt * (to ? 7 : 5));
    if (a) { X.fish.scale.setScalar(X.wellFish ? 1 : 1e-3); X.fish.rotation.y -= dt * (0.9 + 0.5 * Math.sin(t * 1.3)); }
  }
  if (X.rudders) for (const r of X.rudders) r.rotation.y = model.tiller.rotation.y;   // the catamaran's two rudders and the yacht's turn with the tiller
  if (X.card || X.navCard) {   // the card keeps to the north as she turns, with a little swing in it; lit after dark
    const m = model.root.matrixWorld.elements, want = -Math.atan2(m[8], m[10]); if (X.cardA == null) X.cardA = want;
    const e = Math.atan2(Math.sin(want - X.cardA), Math.cos(want - X.cardA)), h = Math.min(dt, 0.05); X.cardV += (e * 40 - X.cardV * 7) * h; X.cardA += Math.abs(e) > 1.2 ? e : X.cardV * h; if (X.navCard) X.navCard.w = X.cardA; else X.card.rotation.y = X.cardA;
    const n = clamp((0.45 - glow) / 0.2, 0, 1); if (X.card && X.card.material.emissive) X.card.material.emissive.setRGB(0.3 * n, 0.15 * n, 0.06 * n);
  }
  if (X.wheel) {   // a ship's wheel turns with her rudder (helmseats.js): its bone takes the tiller frame's turn back off, then turns about z
    const th = model.tiller.rotation.y, a = th * WHEEL.ratio, b = X.wheel.bone; model.helmWheel.turn = a;
    if (X.wheel.fixed) b.rotation.z = a; else {
    b.position.copy(X.wheel.rest).applyAxisAngle(_YAX, -th); b.quaternion.setFromAxisAngle(_YAX, -th).multiply(_wq.setFromAxisAngle(_ZAX, a)); }
  }
  if (!X.tier) return;   // (the sloop's sails are ocean.js's own)
  const hs = st.hoist, hoist = hs * hs * (3 - 2 * hs), awa = st.awa, aws = st.aws, A = Math.abs(awa), windward = awa >= 0 ? 1 : -1;
  const gust = clamp(aws / 7, 0.4, 1.3), kf = Math.min(1, dt * 5), wxl = -Math.sin(awa), wzl = -Math.cos(awa), far = st.far;
  const R = X.ropes; if (R.mesh.visible !== !far) R.mesh.visible = !far;
  // Beyond 64 m (the helm view and out) ropes and the extra masts' booms and gaffs cast no shadow: a spar's shadow there is
  // a pixel or two, and each one is a draw call in the shadow pass.
  const fine = st.fine !== false;
  if (X.shadowFine !== fine) { X.shadowFine = R.mesh.castShadow = fine; for (const b of X.booms) if (b.spars) for (const s of b.spars) s.castShadow = fine; }
  R.minR = st.ropeMin || 0;
  if (!far) R.begin();
  // The sheet of masts[0], which ocean.js swings: from its boom to its horse.
  const sheetOf = (m, bang, rx) => { if (far || !m.sheet) return; const sx = -SHEET_BOOM * m.s * Math.sin(bang), sz = m.z - SHEET_BOOM * m.s * Math.cos(bang), y = m.y - 0.13 + SHEET_BOOM * m.s * Math.sin(rx);   // (rx: the boom topped up on its lift: its block goes up with it)
    R.seg(sx - 0.045, y, sz, -0.05, m.sheet.y, m.sheet.z, 0.009); R.seg(sx + 0.045, y, sz, 0.05, m.sheet.y, m.sheet.z, 0.009);
    if (!X.G.small) RIGS.liftRope(R, KIT, m, bang, rx); };   // and its topping lift
  if (X.battens) X.battens.begin();
  if (X.gaff) drawGaffBooms(model, X, st, plan, dt, t, hoist, gust, kf, wxl, wzl, far, R, mkClear);
  if (X.square && X.square.masts) BRIGS.drawSquares(X.square, plan, st, dt, t, hoist, wxl, wzl, kf, far ? null : R, KIT);   // the barque's three square masts
  else if (X.square) BRIGS.drawSquare(X.square, plan ? plan.groups.find((g) => g.square) : null, st, dt, t, hoist, wxl, wzl, kf, far ? null : R, KIT);   // the brigantine's yards and square sails
  if (X.battens) X.battens.end();
  else sheetOf(X.G.masts[0], model.boomPivot.rotation.y, model.boomPivot.rotation.x);
  if (X.lug) {   // the dinghy's lug: the pennant flies from the peak of the yard; the sheet runs to the block on the case, the halyard to the masthead
    const pv = model.boomPivot, Q = model.main.userData.quad, m = X.G.masts[0]; pv.updateMatrix();
    // The pennant's luff lies along its staff, which stands square to the yard and so leans with it: hung upright (as ocean.js
    // turns it, to the wind about the vertical) the staff ran through the cloth by the luff. Its luff is turned onto the staff,
    // and it streams downwind square to it (ocean.js's flutter kept), its luff just downwind of the staff.
    if (Q.flag && Q.flagAt && Q.yard) {   // (Q.flag: the dinghy's pennant flies from her yard)
      const P = model.pennant, ry = P.rotation.y;
      penY.set(0, 1, 0).applyQuaternion(Q.yard.quaternion).transformDirection(pv.matrix);
      penZ.set(Math.sin(ry), 0, Math.cos(ry)); penZ.addScaledVector(penY, -penZ.dot(penY)).normalize(); penX.crossVectors(penY, penZ);
      P.quaternion.setFromRotationMatrix(penM.makeBasis(penX, penY, penZ));
      P.position.copy(Q.flagAt).applyMatrix4(pv.matrix).addScaledVector(penZ, 0.016);
    }
    if (X.lug.sprit) OUTRIG.drawSprit(X.lug, Q);   // the outrigger's sprit, from its snotter to the peak
    if (X.lug.ropes) { if (!far && Q.headA) X.lug.ropes(R, pv, Q, model.main, X.G, KIT); }   // the fjord boat's halyard, braces, tack and sheet (fjordboat.js)
    else if (!far && Q.headA) {
      const sT = X.lug.sheetTo; qV.copy(X.lug.sheetBoom).applyMatrix4(pv.matrix); R.seg(qV.x, qV.y, qV.z, sT ? sT.x : 0, sT ? sT.y : SMALL.dinghy.seat + 0.07, sT ? sT.z : -1.08, 0.009);
      qV.copy(Q.headA).lerp(Q.headB, 0.3).applyMatrix4(pv.matrix); qV.y += 0.03; if (qV.y < m.top - 0.1) R.seg(qV.x, qV.y, qV.z, 0, m.top - 0.02, m.z, 0.007);
    }
  }
  for (let i = 0; !X.gaff && i < X.booms.length; i++) {
    const b = X.booms[i], p = plan && plan.booms[i], sheet = p ? p.sheet : st.sheet, luffT = p ? p.luff : st.luff, reef = p ? p.reef : st.reef;
    b.luff += (luffT * hoist - b.luff) * kf;
    b.a += (windward * Math.min(sheet, A) * hoist - b.a) * kf;
    b.reefF += clamp(REEF_LUFF[reef] - b.reefF, -dt * 0.16, dt * 0.16);
    const ph = b.phase, shake = b.luff * gust * (0.2 * Math.sin(t * 6.3 + ph) + 0.1 * Math.sin(t * 10.7 + 1.0 + ph) + 0.04 * Math.sin(t * 17.9 + ph));
    b.pivot.rotation.y = clear ? clear.boom(flogBoom(b.a, shake)) : flogBoom(b.a, shake);
    b.pivot.rotation.x = b.luff * gust * 0.0175 * (1 + Math.sin(t * 12.7 + ph)) + TOPPED * (1 - hoist);   // topped up on its lift with the sail down
    const ease = Math.abs(b.a) / 1.5, camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * (1 - 0.8 * b.luff) * hoist;
    const cb = Math.cos(b.a), sb = Math.sin(b.a);
    b.fill += (clamp((wxl * cb - wzl * sb) * -6, -1, 1) - b.fill) * kf;
    const headY = lerp(0.32, MAST_TOP - BOOM_Y - 0.4, hoist);   // the head stays below the shroud tangs at the masthead
    shapeSail(b.sail, xA.set(0, 0.12, -0.08), xB.set(0, headY, -0.05), xC.set(0, 0.1, -BOOM_LEN + 0.1),
      b.fill * camber, b.luff, t, ph, st.side * (0.07 + 0.16 * ease) * hoist, b.reefF * hoist, 0.1 * hoist);
    if (clear) { _proxy.rotation = b.pivot.rotation; _proxy.scale = b.pivot.scale; clear.fit(b.sail, _proxy); } else sailNormals(b.sail);
    b.sail.visible = footBundle(model.bundles, b.sail, model.root, 1 - hoist * (1 - b.reefF), hoist < 0.5, 1.3 + 2.1 * i);
    sheetOf(b.m, b.pivot.rotation.y, b.pivot.rotation.x);
  }
  // Headsails: each swings about its own stay to leeward, as far as its sheet lets it; reefs roll them up from forward.
  for (let k = 0; k < X.heads.length; k++) {
    const h = X.heads[k], p = plan && plan.heads[k], sheet = p ? p.sheet : st.sheet, luff = (p ? p.luff : st.luff) * hoist, reef = p ? p.reef : st.reef;
    const roll = HEAD_ROLL[Math.min(3, reef + (k > 0 ? 1 : 0))] ?? 0;   // the outer sails come in a reef earlier
    h.roll = h.roll === undefined ? roll : h.roll + clamp(roll - h.roll, -dt * 0.4, dt * 0.4);
    h.side = (h.side || 0) + (-windward - (h.side || 0)) * Math.min(1, dt * 4);
    // Never lowered: it rolls up round its stay, some of it for a reef and all of it with the sails down (stayFurl).
    const out = h.roll * hoist * (X.spin && plan ? SPIN.jibLeft(plan.spin) : 1);   // (rolled up while the spinnaker is set)
    h.mesh.visible = stayFurl(model.bundles, h.mesh, h.A, h.B, out, h.mesh.userData.furlR || 0.06, 2, 2.3 + 1.7 * k);
    if (!h.mesh.visible) { h.phi = 0; continue; }
    const phi = Math.min(1.3, Math.max(clamp(0.1 + 0.8 * Math.min(sheet, A), 0.2, 1.2), k ? (X.heads[k - 1].phi || 0) + 0.14 : 0)), ease = phi / 1.2; h.phi = phi;
    xA.copy(h.A); xB.copy(h.B);
    xC.set(h.side * h.R * Math.sin(phi), h.A.y + h.cy, h.A.z - h.R * Math.cos(phi));
    {   // crossing in a tack or gybe the clew comes forward round what is inside it, as the cloth is dragged across: the outer sail's
      // round the stay inside it, the innermost one's round the foremost mast, far enough that its leech's flog (up to 0.15 of the
      // foot aft) stays off it (the racing yacht's jib, luffing head to wind, was drawn through her mast)
      const I = k ? X.heads[k - 1] : null, fm = X.G.masts[X.G.masts.length - 1];
      const zs = I ? lerp(I.A.z, I.B.z, (xC.y - I.A.y) / (I.B.y - I.A.y)) + 0.35 : X.G.small ? -Infinity : mastZAt(fm, xC.y) + 0.55 + 0.15 * h.R, f = clamp(1 - Math.abs(h.side) / 0.9, 0, 1);
      const w = Math.max(f * f * (3 - 2 * f), I ? 0 : clamp(luff, 0, 1));   // (the innermost also while it luffs: the flogging leech of an overlapping jib swept the mast)
      if (zs > xC.z) xC.z += (zs - xC.z) * w;
    }
    if (out < 1) { xC.x = xA.x + (xC.x - xA.x) * out; xC.y = xA.y + (xC.y - xA.y) * (0.25 + 0.75 * out); xC.z = xA.z + (xC.z - xA.z) * out; }
    const jx = (xB.y - xA.y) * (xC.z - xA.z) - (xB.z - xA.z) * (xC.y - xA.y), jz = -(xB.y - xA.y) * (xC.x - xA.x);
    h.fill += (clamp((jx * wxl + jz * wzl) / (Math.hypot(jx, jz) + 1e-6) * 6, -1, 1) - h.fill) * kf;
    const camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * (1 - 0.8 * luff) * hoist;
    shapeSail(h.mesh, xA, xB, xC, h.fill * camber * 1.15, luff, t, h.phase);
    (h.cA ||= new THREE.Vector3()).copy(xA); (h.cB ||= new THREE.Vector3()).copy(xB); (h.cC ||= new THREE.Vector3()).copy(xC);
    if (k && X.heads[k - 1].mesh.visible) headClear(X.heads[k - 1], h);
    if (!far) {   // the sheet: clew to the lead block on the leeward rail, then aft to its cleat
      const s = xC.x >= 0 ? 1 : -1, Lk = X.leads[k];
      if (!Lk) { const zl = xC.z - 0.9; R.seg(xC.x, xC.y, xC.z, s * Math.max(0.5, widthAt(X.G, zl) - 0.2), deckAt(X.G, zl) + 0.12, zl, 0.009); continue; }
      R.seg(xC.x, xC.y, xC.z, s * Lk.x, Lk.y + 0.01, Lk.z, 0.009);
      R.seg(s * Lk.x, Lk.y - 0.015, Lk.z - 0.02, s * Lk.x, Lk.cd + 0.03, Lk.cz + 0.04, 0.009);
    }
  }
  if (X.spin) SPIN.drawSpin(X.spin, plan && plan.spin, t, far ? null : R);
  if (!far) R.end();
}
// Keeps an outer headsail's cloth to leeward of the one inside it (they overlap: the jib's leech lies outside the staysail).
// Each point of the outer cloth is put in the inner sail's frame (its luff, its foot to the clew, and their normal); where it
// lies over the inner sail, the inner cloth's offset there is read off its grid, and a point less than HEAD_GAP to leeward of it
// is pushed out along the normal. The push holds HEAD_EDGE past the inner sail's corners (its leech flogs beyond them) and
// then fades out over HEAD_FADE, so the cloth does not crease.
const HEAD_GAP = 0.06, HEAD_EDGE = 0.3, HEAD_FADE = 0.5;
function headClear(I, O) {
  const side = I.side || 0; if (Math.abs(side) < 0.05) return;   // mid-tack: the clew coming forward round the stay keeps them apart
  const A = I.cA, ux = I.cB.x - A.x, uy = I.cB.y - A.y, uz = I.cB.z - A.z, vx = I.cC.x - A.x, vy = I.cC.y - A.y, vz = I.cC.z - A.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz); if (nl < 1e-6) return; nx /= nl; ny /= nl; nz /= nl;
  // A sail being lowered draws its clew in to its tack: the foot is short and runs across the boat, so the sail's plane lies over
  // on its side and its normal points down and aft, not to leeward (nx near 0). 'Leeward along n' means nothing then, and the push
  // would shove the outer cloth a metre through the inner one; the lowered sails lie flat on their own stays and need none.
  const sg = nx * side >= 0 ? 1 : -1, w = Math.min(1, Math.abs(side) / 0.3) * clamp((Math.abs(nx) - 0.1) / 0.2, 0, 1);   // leeward along n; eased in as she comes out of a tack
  if (w <= 0) return;
  const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, det = uu * vv - uv * uv;
  if (det < 1e-9) return;
  const lu = Math.sqrt(uu), lv = Math.sqrt(vv), P = I.mesh.geometry.attributes.position.array, pos = O.mesh.geometry.attributes.position, a = pos.array;
  const W = SAIL_COLS + 1, NV = (SAIL_ROWS + 1) * W, Ib = I.hb ||= new Float32Array(NV), Id = I.hd ||= new Float32Array(NV);
  // The inner cloth as it lies: each point's run along the foot (b) and its offset off the plane (the flog stretches a row
  // along its chord and the flapping ripples it, so it is read off the points themselves, not their place in the grid).
  for (let q = 0; q < NV; q++) {
    const px = P[q * 3] - A.x, py = P[q * 3 + 1] - A.y, pz = P[q * 3 + 2] - A.z, wu = px * ux + py * uy + pz * uz, wv = px * vx + py * vy + pz * vz;
    Ib[q] = (uu * wv - uv * wu) / det; Id[q] = px * nx + py * ny + pz * nz;
  }
  // The most leeward the inner cloth comes in row i near run b: the bracketing points and one either side, so that a
  // triangle of the outer cloth spanning a ripple of the inner (they are coarser than the flapping) clears it too.
  const rowAt = (i, b) => { const q = i * W; let j = 0; while (j < SAIL_COLS - 1 && Ib[q + j + 1] < b) j++;
    let m = -1e9; for (let c = Math.max(0, j - 1); c <= Math.min(SAIL_COLS, j + 2); c++) m = Math.max(m, sg * Id[q + c]); return m; };
  let moved = false;
  for (let k = 0; k < NV; k++) {
    const o = k * 3, px = a[o] - A.x, py = a[o + 1] - A.y, pz = a[o + 2] - A.z;
    const wu = px * ux + py * uy + pz * uz, wv = px * vx + py * vy + pz * vz;
    const s = (vv * wu - uv * wv) / det, b = (uu * wv - uv * wu) / det;   // P - A = u s + v b + n d, b = (1 - s) r
    const out = Math.max(0, -s * lu, (s - 1) * lu, -b * lv, (b - (1 - s)) * lv - HEAD_EDGE);   // how far outside the inner sail (its flogging leech), in metres
    if (out >= HEAD_FADE) continue;
    const i0 = Math.min(SAIL_ROWS - 1, clamp(s, 0, 1) * SAIL_ROWS | 0);
    let dIn = -1e9; for (let i = Math.max(0, i0 - 1); i <= Math.min(SAIL_ROWS, i0 + 2); i++) dIn = Math.max(dIn, rowAt(i, b));   // (leeward positive)
    const d = px * nx + py * ny + pz * nz, pen = dIn - sg * d + HEAD_GAP;   // how far the point lies behind the inner cloth's leeward face
    const need = pen * w * (1 - out / HEAD_FADE);
    if (need > 0) { a[o] += sg * nx * need; a[o + 1] += sg * ny * need; a[o + 2] += sg * nz * need; moved = true; }
  }
  if (moved) { pos.needsUpdate = true; sailNormals(O.mesh); }
}
function drawnDeck(G, z) { const s = HL; HL = G.lines; const y = deckHeight(z); HL = s; return y; }
function deckAt(G, z) { const d = G.deck, n = d.Z.length; if (z <= d.Z[0]) return d.Y[0]; for (let i = 1; i < n; i++) if (z <= d.Z[i]) return lerp(d.Y[i - 1], d.Y[i], (z - d.Z[i - 1]) / (d.Z[i] - d.Z[i - 1])); return d.Y[n - 1]; }
function widthAt(G, z) { const d = G.deck, n = d.Z.length; if (z <= d.Z[0]) return d.W[0]; for (let i = 1; i < n; i++) if (z <= d.Z[i]) return lerp(d.W[i - 1], d.W[i], (z - d.Z[i - 1]) / (d.Z[i] - d.Z[i - 1])); return d.W[n - 1]; }
// The brigantine's headsails in the sail plan (shipyard.js createSailPlan): areas from their own geometry, in units of the
// sloop's mainsail (the other rigs size theirs from the foremast, which on her carries the square sails).
// (headArea is figured once, before any refit, on the lines then current, as the brigantine's sailing was measured with; the
// gaff plan it caches on the way is dropped, so her shrouds' feet are planned again on her own rail at her first refit)
for (const G of RIG) if (G.brig || G.barque) { G.headArea = headPlan(G).map((h) => 0.5 * h.R * (h.B.y - h.A.y) / 11.22); gaffPlans.delete(G); }
