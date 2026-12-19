// Tidewright: the Lantern Cays lighthouse (Phase 4, agent X). Find the missing parts, relight it; the beam then guides boats.
//
//   import { createLighthouse } from './lighthouse.js'
//     Importing this module sets islands/cays.js `hooks.tower`, so the island keeps only its rubble and the keeper's
//     cottage (now with a doorway) and this module draws the tower. Import it before createWorld builds the cays.
//   createLighthouse({ scene, world, state, player, camera, ocean?, weather?, compass?, map?, journal?, market?, net?, w?,
//                      town?, missions? }) -> api
//     api.update(dt, t, focus)        once per frame (the tower's LOD, pickups, prompts, the beam, the reef lights)
//     api.solidAt(x, y, z) -> bool    the tower walls, lamp-room floor, gallery and roof, for the camera boom (chain it)
//     api.snapshot() / api.apply(s)   co-op: the host's progress (index.html need not call these: given `net` and `w`
//                                     (the host's shared world block) it publishes w.lh and guests read the host's)
//     api.parts                       [{ id, name, where, x, y, z, state: 0 missing | 1 found | 2 fitted, hinted }]
//     api.isLit, api.isOn             relit (saved); the lamp is burning now (lit and night or fog)
//     api.rumours() / api.hear(id)    for town.js (agent V): tavern rumours about parts still missing, and marking one
//                                     heard (its hint goes on the map). api.missions() the restoration as a mission chain.
//     api.onChange(fn)                fn() whenever progress changes (a part found or fitted, the door, the relight)
//     api.debug                       numbers for tests: flash, beam bearing, visibility, distance, scale, compass marker
//
// The tower: a white stone tower 15 m high with a red band, a spiral stair of 64 steps round a central column, the lamp
// room in a glazed lantern on top and a gallery you can walk out on. It starts dark: broken lens, no lamp, no clockwork,
// a rusted door. The keeper's log (in the cottage) holds the key and the clues; the parts lie in places other modules
// built (a wreck, the kelp forest, Seren's drowned harbour, the Mareth bell buoy) and lamp oil is bought or rendered.
// Saved in state.g.light: { p: { part: 1 found | 2 fitted }, door, lit (day), heard: { part: 1 }, seen, paid }.
// Walking: world.walkHeight, world.obstaclesNear and world.boxesNear are wrapped so the stair, floors and walls work for
// the walker; which walls apply depends on how high the player is (the ground floor or the lamp-room level).
import * as THREE from 'three';
import { ISLANDS, ZONES } from './atlas.js';
import { SHARED, makeToonMaterial, LAYER } from './shared.js';
import * as CAYS from './islands/cays.js';
import { WRECKS } from './zones.js';
import { kbd } from './controls-settings.js';   // hints show the player's chosen key
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside
import { REQ_FULL } from './net.js';   // the line when the host has not answered a guest's last requests
import { lightsLayer, lightPoint, LIGHTS } from './town-kit.js';   // the soft light points (the lamp and the stair windows at night, near and far)

CAYS.hooks.tower = true;   // this module draws the tower (see the header)

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => ((a % TAU) + TAU) % TAU;
const C = (h) => new THREE.Color(h);

// ---------------------------------------------------------------------------------------------------------------------
// Layout (pure, from the atlas and islands/cays.js)
// ---------------------------------------------------------------------------------------------------------------------
const ISLE = ISLANDS.find((i) => i.id === 'cays');
const SITE = CAYS.lighthouseSite(ISLE);
export const TOWER = (() => {
  const X = SITE.x, Z = SITE.z, FLOOR = SITE.y + 0.3, H = 15, SEG = 24, STEP = TAU / SEG;
  const DOOR_A = Math.round(Math.atan2(SITE.cottage.x - X, SITE.cottage.z - Z) / STEP) * STEP;   // the door faces the cottage
  const GAL_A = Math.round(Math.atan2(-X, -Z) / STEP) * STEP;                                     // the gallery door faces home
  const N_ST = 64, TURNS = 2.25, DTH = TURNS * TAU / N_ST, RISE = H / N_ST, TH0 = DOOR_A + 0.45;
  return { X, Z, G0: SITE.y, FLOOR, H, TOP: FLOOR + H, RI: 2.05, RO0: 3.25, RO1: 2.65, RC: 3.0, RG: 3.75, RAIL: 3.55, PLINTH: 3.95, APRON: 4.9,
    SEG, STEP, DOOR_A, GAL_A, N_ST, DTH, RISE, TH0, HOLE0: 55, NEWEL: 0.3, PED: 0.55, LANT_H: 2.6,
    cottage: SITE.cottage };
})();
const T = TOWER;
T.focal = { x: T.X, y: T.TOP + 1.55, z: T.Z };
const roAt = (y) => T.RO0 + (T.RO1 - T.RO0) * clamp((y - T.FLOOR) / T.H, 0, 1);
const inHole = (a) => { const s = wrap(a - (T.TH0 + T.HOLE0 * T.DTH)), w = (T.N_ST - T.HOLE0) * T.DTH; return s < w; };

// The parts. `fit`: fitted in the lamp room. The rumour lines are for town.js (agent V); the log line is the clue page.
export const PARTS = [
  { id: 'log', name: 'The keeper\'s log', short: 'log', fit: false,
    log: 'Kept by Ada Marrow, keeper of the Lantern Cays light. The door key hangs inside the front cover.',
    rumour: 'Old Ada kept the Lantern Cays light for thirty years. Her cottage still stands under the tower. They say her log is still in there, if the gulls have left it.',
    hint: 'Keeper\'s cottage' },
  { id: 'lens', name: 'Lens prisms', short: 'lens prisms', fit: true,
    log: 'The new prisms for the lens came out on the schooner from the mainland. She never made the cays. She lies with the other wrecks north-east of Palm Ring, and the crate went over her side.',
    rumour: 'The schooner that brought the new lamp glass for the cays went down in the wreck field. Her crate of prisms is still out there on the sand.',
    hint: 'Lamp glass?' },
  { id: 'weights', name: 'Clockwork weights', short: 'clockwork weights', fit: true,
    log: 'The clockwork weights went to Stillwater to be recast. The boat that carried them back cut her nets free in the kelp and lost them. The fishermen say they lie in the big clearing where the light comes down.',
    rumour: 'A fisherman cut his nets loose in the Stillwater kelp and swore he saw iron down there: clock weights, big as a man\'s leg, in the clearing where the sunlight falls.',
    hint: 'Clock weights?' },
  { id: 'lamp', name: 'Brass lamp', short: 'brass lamp', fit: true,
    log: 'When the company men came to take the good brass lamp, I hid it where nobody would look: in the drowned stone tower at the end of the old mole in Palm Ring lagoon. There was a light there long before ours.',
    rumour: 'There was a light at Palm Ring long before ours, at the end of a stone mole that is under the lagoon now. Old Ada went down there more than once, and came back without whatever she took.',
    hint: 'Brass lamp?' },
  { id: 'bell', name: 'Fog bell', short: 'fog bell', fit: true,
    log: 'They took my fog bell for the Mareth buoy while the light was dark. A gale broke the frame in the second winter and the bell went down onto the bank. You can hear the new one from a long way off.',
    rumour: 'The Mareth bell buoy rang with the old lighthouse bell for a time, until a gale snapped the frame. The old bell lies on the bank right under the buoy, if you can dive to it.',
    hint: 'Fog bell?' },
  { id: 'oil', name: 'Lamp oil', short: 'lamp oil', fit: true,
    log: 'The lamp drinks oil. The market at Driftwood Key sells it by the can, or render your own: the iron try-pot behind the cottage and a few kilos of fish.',
    rumour: 'Any lamp wants oil. The market sells it by the can, or you can render your own from fish in a try-pot.',
    hint: null },
];
export const FIT_PARTS = PARTS.filter((p) => p.fit).map((p) => p.id);
const PART = Object.fromEntries(PARTS.map((p) => [p.id, p]));
export const CHARACTERISTIC = 'Two white flashes every ten seconds';
const PERIOD = 10, GROUP_GAP = 0.9;                       // Fl(2) 10 s: two flashes 0.9 s apart, once a revolution
export const RUMOURS = PARTS.map((p) => ({ id: 'lh-' + p.id, part: p.id, text: p.rumour }));

const KEEPER_NOTE = 'If you are reading this, you have done what I could not. Keep her turning: two flashes every ten seconds, and every boat on this sea will know where she is. The night she went dark the lens was still turning and nobody was in the tower. I heard the bell. I never found out why. Ada Marrow.';
const LAST_ENTRY = 'Eleventh night. The light went out on its own. The lens was still turning, there was oil in the lamp, and nobody was in the tower but me, on the stair. Then the fog bell rang once. The bell has no rope.';

// Phase 7 (agent story): where Ada's two notes lie, for tavaren.js. BELL_NOTE: on the bell bracket's post on the gallery;
// OIL_JUG: the oil jug on the cottage floor, across the room from her sea chest (the stoppered flask is beside it).
export const BELL_NOTE = (() => { const a = T.GAL_A + 0.55, r = T.RAIL - 0.05; return { x: T.X + Math.sin(a) * r, y: T.TOP + 1.05, z: T.Z + Math.cos(a) * r }; })();
export const OIL_JUG = { x: T.cottage.x - 1.5, z: T.cottage.z - 0.9 };

// Where each part lies: resolved at start from the live seabed (and from kelpforest.js / landmarks.js when they are there).
function siteDefs(world) {
  const G = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -30; };
  const out = {};
  // the log: on a sea chest inside the cottage
  { const c = T.cottage, x = c.x + 1.6, z = c.z + 0.9; out.log = { x, z, y: G(x, z) + 0.55, where: 'in the keeper\'s cottage on Lantern Cays', reach: 2.2 }; }
  // lens prisms: a split crate on the sand beside the schooner in the wreck field
  { const W = WRECKS.find((w) => w.id === 'schooner') || WRECKS[0], hx = Math.sin(W.heading), hz = Math.cos(W.heading), d = W.r + 4;
    const x = W.x + hz * d + hx * 3, z = W.z - hx * d + hz * 3; out.lens = { x, z, y: G(x, z) + 0.1, where: 'beside the sunken schooner in the wreck field', reach: 2.3 }; }
  // clockwork weights: the kelp cathedral, else the middle of the kelp zone
  { const KZ = ZONES.find((z) => z.kind === 'kelp'); out.weights = { x: KZ.x + 420, z: KZ.z + 160, where: 'in the Stillwater kelp forest', reach: 2.3 }; out.weights.y = G(out.weights.x, out.weights.z) + 0.1; }
  // brass lamp: inside the drowned lighthouse base at the end of Seren's harbour mole (ruins.js), Palm Ring lagoon
  { const A = ISLANDS.find((i) => i.id === 'atoll'), x = A.x - 27 + 0.9, z = A.z + 32 - 0.6; out.lamp = { x, z, y: G(x, z) + 0.1, where: 'in the drowned stone tower at the end of the old mole in Palm Ring lagoon', reach: 2.3 }; }
  // fog bell: on the Mareth Bank under the bell buoy (landmarks.js raises the bank to 13 m); without the bank, the cays drop-off
  { const x = 900 + 6, z = 2050 + 4; out.bell = { x, z, y: G(x, z) + 0.1, where: 'on the bank under the Mareth bell buoy', reach: 2.6 }; }
  return out;
}
function bellFallback(world) {   // the bank is not there (landmarks.js not loaded): put the bell on the cays drop-off, 8 to 12 m down
  const rot = 0.3, c = Math.cos(rot), s = Math.sin(rot);
  for (let v = 60; v < 200; v += 2) { const x = ISLE.x + 150 * c - v * s, z = ISLE.z + 150 * s + v * c, g = world.groundAt(x, z); if (g < -9) return { x, z, y: g + 0.1, where: 'on the drop-off south of Lantern Cays, where the old bracket broke', reach: 2.6 }; }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Mesh builder: non-indexed, vertex-coloured, explicit normals (smooth radial walls, flat everything else)
// ---------------------------------------------------------------------------------------------------------------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s3 = new THREE.Vector3(), _p3 = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
class MB {
  constructor() { this.p = []; this.n = []; this.c = []; }
  v(x, y, z, nx, ny, nz, col, j = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); const k = 1 + j; this.c.push(col.r * k, col.g * k, col.b * k); }
  /** Quad a-b-c-d with one colour; normals per corner (na..nd as [x,y,z]) or flat from the winding. Faces toward `face` ([x,y,z]). */
  quad(a, b, c, d, col, face = null, ns = null, jit = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) { [b, d] = [d, b]; nx = -nx; ny = -ny; nz = -nz; if (ns) ns = [ns[0], ns[3], ns[2], ns[1]]; }
    const P = [a, b, c, a, c, d], NI = [0, 1, 2, 0, 2, 3];
    for (let i = 0; i < 6; i++) { const q = P[i], nn = ns ? ns[NI[i]] : null; this.v(q[0], q[1], q[2], nn ? nn[0] : nx, nn ? nn[1] : ny, nn ? nn[2] : nz, col, jit * (((i * 7 + this.p.length) % 5) / 4 - 0.5)); }
  }
  geo(g, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, color = C('#888888'), jitter = 0.05 } = {}) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _s3.set(sx, sy, sz); _p3.set(x, y, z); _m4.compose(_p3, _q, _s3); _nm.getNormalMatrix(_m4);
    const P = g.attributes.position, N = g.attributes.normal, idx = g.index, n = idx ? idx.count : P.count;
    for (let k = 0; k < n; k++) {
      const i = idx ? idx.getX(k) : k;
      _v.fromBufferAttribute(P, i).applyMatrix4(_m4); _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
      const j = jitter * ((((i * 2654435761) >>> 0) / 4294967296) - 0.5) * 2;
      this.v(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, color, j);
    }
  }
  get tris() { return this.p.length / 9; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere(); return g;
  }
}
const GEO = {};
const geoOf = (k, make) => GEO[k] || (GEO[k] = make());
const BOX = () => geoOf('box', () => new THREE.BoxGeometry(1, 1, 1));
const CYL = (s = 12) => geoOf('cyl' + s, () => new THREE.CylinderGeometry(0.5, 0.5, 1, s));
const CONE = (s = 12) => geoOf('cone' + s, () => new THREE.ConeGeometry(0.5, 1, s));
const SPH = (s = 10) => geoOf('sph' + s, () => new THREE.SphereGeometry(0.5, s, Math.max(4, (s * 0.7) | 0)));
const BELL = () => geoOf('bell', () => new THREE.LatheGeometry([[0.36, 0], [0.38, 0.03], [0.33, 0.14], [0.27, 0.36], [0.22, 0.5], [0.12, 0.56], [0, 0.57]].map(([x, y]) => new THREE.Vector2(x, y)), 14));
const TORUS = () => geoOf('torus', () => new THREE.TorusGeometry(0.5, 0.08, 4, 14));

const COL = { stone: C('#ece6d6'), stoneD: C('#cfc6b2'), stoneW: C('#bdb5a3'), stoneT: C('#e3dccb'), red: C('#b5523f'), redD: C('#923f31'), iron: C('#3b3b3d'), rust: C('#8a4a2a'),
  wood: C('#7a5233'), woodD: C('#5c3d26'), brass: C('#c9a04a'), brassD: C('#8e6d2c'), bronze: C('#9a7b3c'), glassFrame: C('#2e3a3c'), roof: C('#2f3d3b'),
  green: C('#3f6f55'), chest: C('#6e4a2e'), paper: C('#efe4c8'), oil: C('#a8442e'), sand: C('#d8c49a') };

// ---------------------------------------------------------------------------------------------------------------------
// The tower
// ---------------------------------------------------------------------------------------------------------------------
const ROWS = 12, RH = T.H / ROWS;
/** The stair windows: five openings that climb with the stair (one wall segment each): { j, r, a (the middle), y0, y1 }. */
export function towerWindows() {
  const out = [];
  for (let k = 0; k < 5; k++) {
    const a = T.TH0 + (8 + k * 12) * T.DTH + 0.35, r = Math.floor(((8 + k * 12) * T.RISE + 1.4) / RH), j = Math.round(wrap(a) / T.STEP) % T.SEG;
    out.push({ j, r, a: (j + 0.5) * T.STEP, y0: T.FLOOR + r * RH, y1: T.FLOOR + (r + 1) * RH });
  }
  return out;
}
function buildTower() {
  const b = new MB(), X = T.X, Z = T.Z, F = T.FLOOR, STEP = T.STEP;
  const door = (j, r) => r < 2 && (j === Math.round(T.DOOR_A / STEP + T.SEG) % T.SEG || j === (Math.round(T.DOOR_A / STEP + T.SEG) - 1) % T.SEG);
  // windows climb with the stair; they light the steps
  const WINS = towerWindows(), WIN = new Set(WINS.map((w) => w.j + w.r * 100));
  const hole = (j, r) => door(j, r) || WIN.has(j + r * 100);
  const P = (a, r, y) => [X + Math.sin(a) * r, y, Z + Math.cos(a) * r];
  for (let r = 0; r < ROWS; r++) {
    const y0 = F + r * RH, y1 = y0 + RH, ro0 = roAt(y0), ro1 = roAt(y1), band = r === 9 || r === 10;
    for (let j = 0; j < T.SEG; j++) {
      const a0 = j * STEP, a1 = a0 + STEP;
      // (Phase 14, S-13: whole wall panels in a darker stone read as dark stickers on the tower; the weathering is now a faint
      //  tone from course to course and the per-corner jitter below)
      const col = band ? ((j + r) % 5 === 0 ? COL.redD : COL.red) : (r < 1 ? COL.stoneD : (j * 7 + r * 3) % 11 === 0 ? COL.stoneT : COL.stone);
      if (hole(j, r)) {   // jambs, sill and lintel of the opening
        if (!hole((j + T.SEG - 1) % T.SEG, r)) b.quad(P(a0, T.RI, y0), P(a0, ro0, y0), P(a0, ro1, y1), P(a0, T.RI, y1), COL.stoneD, [Math.cos(a0), 0, -Math.sin(a0)]);
        if (!hole((j + 1) % T.SEG, r)) b.quad(P(a1, T.RI, y0), P(a1, ro0, y0), P(a1, ro1, y1), P(a1, T.RI, y1), COL.stoneD, [-Math.cos(a1), 0, Math.sin(a1)]);
        if (r + 1 < ROWS && !hole(j, r + 1)) b.quad(P(a0, T.RI, y1), P(a1, T.RI, y1), P(a1, ro1, y1), P(a0, ro1, y1), COL.stoneD, [0, -1, 0]);
        if (r > 0 && !hole(j, r - 1)) b.quad(P(a0, T.RI, y0), P(a1, T.RI, y0), P(a1, ro0, y0), P(a0, ro0, y0), COL.stoneD, [0, 1, 0]);
        continue;
      }
      const n0 = [Math.sin(a0), 0.04, Math.cos(a0)], n1 = [Math.sin(a1), 0.04, Math.cos(a1)];
      b.quad(P(a0, ro0, y0), P(a1, ro0, y0), P(a1, ro1, y1), P(a0, ro1, y1), col, [Math.sin(a0 + STEP / 2), 0, Math.cos(a0 + STEP / 2)], [n0, n1, n1, n0], 0.05);
      const i0 = [-n0[0], 0, -n0[2]], i1 = [-n1[0], 0, -n1[2]], ic = r < 1 ? COL.stoneW : C('#d9d2c2');
      b.quad(P(a0, T.RI, y0), P(a1, T.RI, y0), P(a1, T.RI, y1), P(a0, T.RI, y1), ic, [-Math.sin(a0 + STEP / 2), 0, -Math.cos(a0 + STEP / 2)], [i0, i1, i1, i0], 0.06);
    }
  }
  // each window: a projecting stone sill under it and a lintel over it, so it reads as an opening in a thick wall
  for (const w of WINS) {
    const ro0 = roAt(w.y0), ro1 = roAt(w.y1), ch = 2 * ro0 * Math.sin(STEP / 2);
    b.geo(BOX(), X + Math.sin(w.a) * (ro0 + 0.02), w.y0 - 0.06, Z + Math.cos(w.a) * (ro0 + 0.02), { ry: w.a, sx: ch + 0.28, sy: 0.12, sz: 0.38, color: COL.stoneD, jitter: 0.05 });
    b.geo(BOX(), X + Math.sin(w.a) * (ro1 - 0.04), w.y1 + 0.09, Z + Math.cos(w.a) * (ro1 - 0.04), { ry: w.a, sx: ch + 0.2, sy: 0.18, sz: 0.24, color: COL.stoneW, jitter: 0.05 });
  }
  // plinth (a stone drum the tower stands on; its top is the ground floor inside)
  b.geo(CYL(24), X, (F + T.G0 - 1.2) / 2, Z, { sx: T.PLINTH * 2, sy: F - T.G0 + 1.2, sz: T.PLINTH * 2, color: COL.stoneW, jitter: 0.08 });
  b.geo(CYL(24), X, (F - 0.25 + T.G0 - 1.4) / 2, Z, { sx: T.APRON * 2, sy: F - 0.25 - T.G0 + 1.4, sz: T.APRON * 2, color: C('#b9b09c'), jitter: 0.1 });   // the step round it
  b.geo(CYL(24), X, F - 0.02, Z, { sx: T.RI * 2 - 0.02, sy: 0.02, sz: T.RI * 2 - 0.02, color: C('#a89f8c') });   // flagstones
  // newel and the stair
  b.geo(CYL(10), X, F + T.H / 2, Z, { sx: T.NEWEL * 2, sy: T.H, sz: T.NEWEL * 2, color: COL.stoneD });
  for (let i = 0; i < T.N_ST; i++) {
    const a = T.TH0 + (i + 0.5) * T.DTH, rm = (T.NEWEL + T.RI) / 2, top = F + (i + 1) * T.RISE;
    b.geo(BOX(), X + Math.sin(a) * rm, top - 0.09, Z + Math.cos(a) * rm, { ry: a, sx: 0.47, sy: 0.18, sz: T.RI - T.NEWEL + 0.05, color: i % 2 ? COL.stoneD : COL.stoneW, jitter: 0.06 });
  }
  // the lamp-room floor (with the stairwell hole) and its underside
  const TOP = T.TOP, h0 = T.TH0 + T.N_ST * T.DTH, span = TAU - (T.N_ST - T.HOLE0) * T.DTH, NF = 18;
  for (let k = 0; k < NF; k++) {
    const a0 = h0 + span * k / NF, a1 = h0 + span * (k + 1) / NF;
    b.quad([X, TOP, Z], P(a0, T.RI, TOP), P(a1, T.RI, TOP), [X, TOP, Z], C('#8f8676'), [0, 1, 0]);
    b.quad([X, TOP - 0.22, Z], P(a0, T.RI, TOP - 0.22), P(a1, T.RI, TOP - 0.22), [X, TOP - 0.22, Z], COL.stoneW, [0, -1, 0]);
  }
  { const a0 = h0, a1 = h0 + span; b.quad(P(a0, 0, TOP - 0.22), P(a0, T.RI, TOP - 0.22), P(a0, T.RI, TOP), P(a0, 0, TOP), COL.stoneW, [Math.cos(a0), 0, -Math.sin(a0)]);
    b.quad(P(a1, 0, TOP - 0.22), P(a1, T.RI, TOP - 0.22), P(a1, T.RI, TOP), P(a1, 0, TOP), COL.stoneW, [-Math.cos(a1), 0, Math.sin(a1)]); }
  // gallery deck, corbels and railing
  for (let j = 0; j < T.SEG; j++) {
    const a0 = j * STEP, a1 = a0 + STEP, am = a0 + STEP / 2;
    b.quad(P(a0, T.RI, TOP), P(a1, T.RI, TOP), P(a1, T.RG, TOP), P(a0, T.RG, TOP), C('#9b9282'), [0, 1, 0]);
    b.quad(P(a0, T.RO1 - 0.05, TOP - 0.3), P(a1, T.RO1 - 0.05, TOP - 0.3), P(a1, T.RG, TOP - 0.3), P(a0, T.RG, TOP - 0.3), COL.stoneD, [0, -1, 0]);
    b.quad(P(a0, T.RG, TOP - 0.3), P(a1, T.RG, TOP - 0.3), P(a1, T.RG, TOP), P(a0, T.RG, TOP), COL.stone, [Math.sin(am), 0, Math.cos(am)]);
    if (j % 2 === 0) b.geo(BOX(), X + Math.sin(am) * (T.RO1 + 0.45), TOP - 0.75, Z + Math.cos(am) * (T.RO1 + 0.45), { ry: am, sx: 0.32, sy: 0.9, sz: 0.9, rx: 0.5, color: COL.stoneD });
    b.geo(BOX(), X + Math.sin(a0) * T.RAIL, TOP + 0.5, Z + Math.cos(a0) * T.RAIL, { ry: a0, sx: 0.07, sy: 1.0, sz: 0.07, color: COL.iron });
    const ch = 2 * T.RAIL * Math.sin(STEP / 2);
    for (const yy of [0.98, 0.55]) b.geo(BOX(), X + Math.sin(am) * T.RAIL * Math.cos(STEP / 2), TOP + yy, Z + Math.cos(am) * T.RAIL * Math.cos(STEP / 2), { ry: am, sx: ch + 0.04, sy: 0.05, sz: 0.05, color: COL.iron });
  }
  // lantern: a low iron wall, mullions, roof, ventilator ball
  const LH = T.LANT_H, RL = T.RI + 0.05;
  for (let j = 0; j < T.SEG; j++) {
    const a0 = j * STEP, a1 = a0 + STEP, am = a0 + STEP / 2;
    if (Math.abs(((am - T.GAL_A + Math.PI * 3) % TAU) - Math.PI) < STEP * 0.99) continue;   // the door to the gallery
    b.quad(P(a0, RL, TOP), P(a1, RL, TOP), P(a1, RL, TOP + 0.6), P(a0, RL, TOP + 0.6), COL.glassFrame, [Math.sin(am), 0, Math.cos(am)]);
    b.quad(P(a0, RL - 0.06, TOP), P(a1, RL - 0.06, TOP), P(a1, RL - 0.06, TOP + 0.6), P(a0, RL - 0.06, TOP + 0.6), C('#4a5452'), [-Math.sin(am), 0, -Math.cos(am)]);
  }
  for (let j = 0; j < 12; j++) { const a = T.GAL_A - STEP + j * 2 * STEP; b.geo(BOX(), X + Math.sin(a) * RL, TOP + 0.6 + (LH - 0.6) / 2, Z + Math.cos(a) * RL, { ry: a, sx: 0.07, sy: LH - 0.6, sz: 0.09, color: COL.glassFrame }); }
  b.geo(CYL(T.SEG), X, TOP + LH + 0.05, Z, { sx: RL * 2 + 0.2, sy: 0.12, sz: RL * 2 + 0.2, color: COL.glassFrame });
  b.geo(CONE(T.SEG), X, TOP + LH + 0.11 + 0.65, Z, { sx: RL * 2 + 0.3, sy: 1.3, sz: RL * 2 + 0.3, color: COL.roof, jitter: 0.08 });
  b.geo(SPH(10), X, TOP + LH + 1.55, Z, { sx: 0.42, sy: 0.42, sz: 0.42, color: COL.roof });
  b.geo(CYL(6), X, TOP + LH + 1.95, Z, { sx: 0.05, sy: 0.6, sz: 0.05, color: COL.iron });
  // the lamp room: pedestal, the empty clockwork casing, shards of the broken lens on the floor (the restored parts are separate)
  b.geo(CYL(12), X, TOP + 0.45, Z, { sx: T.PED * 2, sy: 0.9, sz: T.PED * 2, color: C('#5a5f5c') });
  b.geo(BOX(), X + 0.0, TOP + 0.35, Z - 0.75, { sx: 0.7, sy: 0.7, sz: 0.4, color: C('#4a4f4c') });
  b.geo(CYL(8), X, TOP + 0.95, Z, { sx: 0.95, sy: 0.08, sz: 0.95, color: COL.brassD });   // the lens table
  // cottage things: try-pot by the cottage wall, a bench
  { const c = T.cottage, px = c.x + 4.1, pz = c.z - 1.2, g = SITE.y; b.geo(SPH(10), px, g + 0.35, pz, { sx: 1.0, sy: 0.7, sz: 1.0, color: COL.iron });
    b.geo(TORUS(), px, g + 0.68, pz, { rx: Math.PI / 2, sx: 1.0, sy: 1.0, sz: 1.0, color: C('#2a2a2c') });
    for (let k = 0; k < 3; k++) { const a = k * TAU / 3; b.geo(BOX(), px + Math.sin(a) * 0.45, g + 0.12, pz + Math.cos(a) * 0.45, { ry: a, sx: 0.4, sy: 0.24, sz: 0.25, color: C('#8a8578') }); } }
  return b;
}
function buildFarTower() {
  const b = new MB(), X = T.X, Z = T.Z, F = T.FLOOR;
  b.geo(new THREE.CylinderGeometry(T.RO1, T.RO0, T.H * 0.6, 12, 1, true), X, F + T.H * 0.3, Z, { color: COL.stone, jitter: 0.03 });
  b.geo(new THREE.CylinderGeometry(T.RO1 + 0.01, T.RO0 - (T.RO0 - T.RO1) * 0.6, T.H * 0.2, 12, 1, true), X, F + T.H * 0.7, Z, { color: COL.red, jitter: 0.03 });
  b.geo(new THREE.CylinderGeometry(T.RO1, T.RO1 + 0.08, T.H * 0.2, 12, 1, true), X, F + T.H * 0.9, Z, { color: COL.stone, jitter: 0.03 });
  b.geo(CYL(12), X, T.TOP - 0.15, Z, { sx: T.RG * 2, sy: 0.3, sz: T.RG * 2, color: COL.stoneD });
  b.geo(CYL(12), X, T.TOP + T.LANT_H / 2, Z, { sx: T.RI * 2, sy: T.LANT_H, sz: T.RI * 2, color: C('#5d6a68') });
  b.geo(CONE(12), X, T.TOP + T.LANT_H + 0.65, Z, { sx: T.RI * 2 + 0.3, sy: 1.3, sz: T.RI * 2 + 0.3, color: COL.roof });
  b.geo(CYL(12), X, (F + T.G0 - 1.2) / 2, Z, { sx: T.PLINTH * 2, sy: F - T.G0 + 1.2, sz: T.PLINTH * 2, color: COL.stoneW });
  return b;
}
/** Glass panes of the lantern: whole, or with some panes smashed. */
function buildGlass(broken) {
  const b = new MB(), X = T.X, Z = T.Z, TOP = T.TOP, RL = T.RI + 0.05, P = (a, r, y) => [X + Math.sin(a) * r, y, Z + Math.cos(a) * r];
  const gone = broken ? new Set([1, 4, 5, 9]) : new Set();
  for (let j = 0; j < 12; j++) {
    const a0 = T.GAL_A - T.STEP + j * 2 * T.STEP, a1 = a0 + 2 * T.STEP, am = (a0 + a1) / 2;
    if (j === 0) continue;   // the gallery door
    if (gone.has(j)) { if (broken) b.quad(P(a0, RL, TOP + 0.6), P(a1, RL, TOP + 0.6), P(a1 - 0.12, RL, TOP + 1.0), P(a0 + 0.2, RL, TOP + 0.9), C('#cfe6ea'), [Math.sin(am), 0, Math.cos(am)]); continue; }
    b.quad(P(a0, RL, TOP + 0.6), P(a1, RL, TOP + 0.6), P(a1, RL, TOP + T.LANT_H), P(a0, RL, TOP + T.LANT_H), C('#cfe6ea'), [Math.sin(am), 0, Math.cos(am)]);
  }
  return b;
}
/** The lens: a beehive of glass rings (whole), or a cracked half of it. */
function buildLens(broken) {
  const b = new MB(), X = T.X, Z = T.Z, y0 = T.TOP + 1.0, H = 1.25, N = 9;
  for (let k = 0; k < N; k++) {
    const yy = y0 + (k + 0.5) * H / N, f = (k + 0.5) / N - 0.5, r = 0.62 * Math.sqrt(1 - (f * 1.55) ** 2), mid = Math.abs(f) < 0.18;
    if (broken && k > 4) continue;
    const g = new THREE.CylinderGeometry(r * (mid ? 1.04 : 0.98), r * (mid ? 1.04 : 1.02), H / N * 0.92, 16, 1, true, broken ? 0.4 : 0, broken ? TAU * 0.62 - k * 0.2 : TAU);
    b.geo(g, X, yy, Z, { color: mid ? C('#ffffff') : C('#d6f0f4'), jitter: 0.02 });
  }
  if (!broken) { b.geo(CYL(16), X, y0 + H + 0.05, Z, { sx: 0.5, sy: 0.1, sz: 0.5, color: C('#a9c9cc') }); b.geo(CYL(16), X, y0 - 0.02, Z, { sx: 0.9, sy: 0.06, sz: 0.9, color: C('#a9c9cc') }); }
  else for (let i = 0; i < 9; i++) { const a = i * 2.3, d = 0.7 + (i % 3) * 0.35; b.geo(BOX(), X + Math.sin(a) * d, T.TOP + 0.03, Z + Math.cos(a) * d, { ry: a, rx: 0.3, sx: 0.16, sy: 0.03, sz: 0.1, color: C('#d6f0f4') }); }
  return b;
}
/** The fitted parts (each its own small mesh so it can appear when fitted). */
function buildFitted() {
  const X = T.X, Z = T.Z, TOP = T.TOP, out = {};
  { const b = new MB(); b.geo(CYL(10), X, TOP + 1.35, Z, { sx: 0.26, sy: 0.3, sz: 0.26, color: COL.brass }); b.geo(CYL(10), X, TOP + 1.65, Z, { sx: 0.12, sy: 0.35, sz: 0.12, color: COL.brassD });
    b.geo(SPH(8), X, TOP + 1.2, Z, { sx: 0.34, sy: 0.14, sz: 0.34, color: COL.brass }); out.lamp = b; }
  { const b = new MB(); b.geo(BOX(), X, TOP + 0.35, Z - 0.75, { sx: 0.72, sy: 0.72, sz: 0.42, color: COL.brassD });
    for (let k = 0; k < 3; k++) b.geo(CYL(12), X - 0.2 + k * 0.2, TOP + 0.45 - k * 0.05, Z - 0.98, { rx: Math.PI / 2, sx: 0.3 - k * 0.06, sy: 0.04, sz: 0.3 - k * 0.06, color: COL.brass });
    for (const s of [-1, 1]) { b.geo(CYL(6), X + s * 0.22, TOP - 1.4, Z - 0.75, { sx: 0.02, sy: 2.8, sz: 0.02, color: COL.iron }); b.geo(CYL(10), X + s * 0.22, TOP - 3.1, Z - 0.75, { sx: 0.26, sy: 0.6, sz: 0.26, color: COL.iron }); }
    out.weights = b; }
  { const b = new MB(), a = T.GAL_A + 0.55, bx = X + Math.sin(a) * (T.RAIL - 0.05), bz = Z + Math.cos(a) * (T.RAIL - 0.05);
    b.geo(BOX(), bx, TOP + 1.55, bz, { ry: a, sx: 0.08, sy: 0.08, sz: 0.7, color: COL.iron }); b.geo(BOX(), bx, TOP + 1.05, bz, { ry: a, sx: 0.08, sy: 1.0, sz: 0.08, color: COL.iron });
    out.bellAt = { x: bx + Math.sin(a) * 0.3, y: TOP + 1.5, z: bz + Math.cos(a) * 0.3 }; out.bracket = b; }
  { const b = new MB(); b.geo(BELL(), 0, -0.58, 0, { color: COL.bronze, jitter: 0.04 }); b.geo(SPH(6), 0, -0.55, 0, { sx: 0.12, sy: 0.12, sz: 0.12, color: COL.iron }); out.bell = b; }
  { const b = new MB(); const a = T.GAL_A + Math.PI * 0.7, x = X + Math.sin(a) * 1.4, z = Z + Math.cos(a) * 1.4;
    b.geo(CYL(10), x, TOP + 0.4, z, { sx: 0.5, sy: 0.8, sz: 0.5, color: COL.oil }); b.geo(CYL(8), x, TOP + 0.85, z, { sx: 0.12, sy: 0.12, sz: 0.12, color: COL.iron }); out.oil = b; }
  return out;
}
/** The pickups, built where they lie. */
function buildPickup(id, s) {
  const b = new MB(), x = s.x, y = s.y, z = s.z;
  if (id === 'log') {
    b.geo(BOX(), x, y - 0.3, z, { sx: 0.9, sy: 0.5, sz: 0.55, color: COL.chest }); b.geo(BOX(), x, y - 0.03, z, { sx: 0.95, sy: 0.06, sz: 0.6, color: COL.woodD });
    b.geo(BOX(), x + 0.05, y + 0.04, z, { ry: 0.3, sx: 0.32, sy: 0.07, sz: 0.24, color: C('#4f3b2a') }); b.geo(BOX(), x + 0.05, y + 0.08, z, { ry: 0.3, sx: 0.3, sy: 0.01, sz: 0.22, color: COL.paper });
  } else if (id === 'lens') {
    b.geo(BOX(), x, y + 0.25, z, { ry: 0.4, rz: 0.2, sx: 0.9, sy: 0.5, sz: 0.6, color: C('#6b6a52') });
    for (let k = 0; k < 4; k++) b.geo(CONE(4), x + 0.1 * k - 0.15, y + 0.55, z + 0.05 * k, { ry: k, rz: 0.6, sx: 0.2, sy: 0.35, sz: 0.2, color: C('#d6f0f4'), jitter: 0 });
  } else if (id === 'weights') {
    for (const s2 of [-1, 1]) { b.geo(CYL(10), x + s2 * 0.35, y + 0.15, z, { rz: Math.PI / 2, ry: s2 * 0.3, sx: 0.3, sy: 0.75, sz: 0.3, color: C('#46423d') }); }
    b.geo(TORUS(), x, y + 0.08, z + 0.4, { rx: Math.PI / 2, sx: 0.4, sy: 0.4, sz: 0.4, color: COL.rust });
  } else if (id === 'lamp') {
    b.geo(CYL(10), x, y + 0.18, z, { sx: 0.4, sy: 0.36, sz: 0.4, color: COL.brass }); b.geo(CYL(8), x, y + 0.5, z, { sx: 0.16, sy: 0.4, sz: 0.16, color: COL.brassD });
    b.geo(SPH(8), x, y + 0.05, z, { sx: 0.5, sy: 0.12, sz: 0.5, color: COL.green });
  } else if (id === 'bell') {
    b.geo(BELL(), x, y + 0.35, z, { rz: 1.4, rx: 0.2, sx: 1.3, sy: 1.3, sz: 1.3, color: C('#5f7f60'), jitter: 0.12 });
    b.geo(SPH(8), x - 0.4, y + 0.1, z + 0.3, { sx: 0.5, sy: 0.15, sz: 0.4, color: C('#8a6a9a') });
  }
  return b;
}

// ---------------------------------------------------------------------------------------------------------------------
// Beam, flare and the reef lights
// ---------------------------------------------------------------------------------------------------------------------
const BEAM_LEN = 1500, BEAM_R = 55;
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uI: { value: 0 }, uCol: { value: new THREE.Color('#fff2c4') }, uLen: { value: BEAM_LEN } },
    vertexShader: `uniform float uLen; varying float vA; varying vec3 vN; varying vec3 vV;
      void main() { vA = clamp(position.z / uLen, 0.0, 1.0); vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uI; uniform vec3 uCol; varying float vA; varying vec3 vN; varying vec3 vV;
      void main() { float edge = abs(dot(normalize(vN), normalize(vV))); float a = uI * pow(1.0 - vA, 2.2) * pow(edge, 1.4) * smoothstep(0.0, 0.01, vA + 0.002);
        gl_FragColor = vec4(uCol * a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
  });
}
function beamGeometry() {
  const g = new THREE.CylinderGeometry(BEAM_R, 0.35, BEAM_LEN, 18, 1, true);
  g.rotateX(Math.PI / 2); g.translate(0, 0, BEAM_LEN / 2); return g;   // apex at the origin, opening along +z
}
function flareTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.26, 'rgba(255,244,214,0.95)'); g.addColorStop(0.5, 'rgba(255,214,140,0.32)'); g.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function pointsMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uOn: { value: 0 }, uScale: { value: 600 }, uRange: { value: 6000 } },
    vertexShader: `attribute vec3 aCol; attribute float aPh; attribute float aKind; uniform float uT; uniform float uOn; uniform float uScale; uniform float uRange;
      varying vec3 vC; varying float vA;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
        float ph = fract(uT / (aKind > 1.5 ? 1.2 : aKind > 0.5 ? 4.0 : 3.0) + aPh);
        float blink = aKind > 1.5 ? step(ph, 0.35) : aKind > 0.5 ? step(ph, 0.25) : 0.35 + 0.65 * step(ph, 0.5);
        vA = uOn * blink * exp(-d / uRange); vC = aCol;
        gl_PointSize = max(3.0, uScale * 3.2 / max(d, 1.0)); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main() { vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; float a = vA * max(0.0, 1.0 - r) * (0.5 + 1.5 * exp(-r * 5.0)); if (a < 0.003) discard; gl_FragColor = vec4(vC * a * 1.6, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  });
}
/** Reef-edge lights along the sandbar's drop-off and a lit passage across it (pure: from the cays shape). */
export function reefMarks() {
  const shp = CAYS.shape(ISLE), H = shp.height, out = { edge: [], gate: [], lane: [] };
  const edgeV = (u, s) => { for (let v = 0; v < 140; v += 1.5) { const p = shp.toWorld(u, s * v), h = H(p[0], p[1]); if (h != null && h < -3.2) return v; } return null; };
  for (let u = -330; u <= 330; u += 40) for (const s of [-1, 1]) { const v = edgeV(u, s); if (v != null) { const [x, z] = shp.toWorld(u, s * (v + 6)); out.edge.push({ x, z, side: s }); } }
  // the passage: between the first two cays, where the bar is lowest from one drop-off to the other
  let best = null;
  for (let u = -100; u <= -50; u += 2) { let mx = -9; for (let v = -70; v <= 70; v += 4) { const [x, z] = shp.toWorld(u, v), h = H(x, z); if (h != null) mx = Math.max(mx, h); } if (!best || mx < best.mx) best = { u, mx }; }
  const u = best.u, vN = (edgeV(u, 1) ?? 60) + 10, vS = (edgeV(u, -1) ?? 60) + 10;
  for (const [v, s] of [[vN, 1], [-vS, -1]]) for (const k of [-1, 1]) { const [x, z] = shp.toWorld(u + k * 7, v); out.gate.push({ x, z, red: (k * s) > 0 }); }
  for (let v = -vS + 12; v <= vN - 12; v += 14) { const [x, z] = shp.toWorld(u, v); out.lane.push({ x, z }); }
  out.passage = { u, depthMax: best.mx, a: shp.toWorld(u, -vS), b: shp.toWorld(u, vN) };
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// createLighthouse
// ---------------------------------------------------------------------------------------------------------------------
export function createLighthouse({ scene, world, state, player = null, camera = null, ocean = null, weather = null, compass = null, map = null, journal = null,
  market = null, net = null, w = null, town = null, missions = null } = {}) {
  const root = new THREE.Group(); root.name = 'tw-lighthouse'; scene.add(root);
  const mat = makeToonMaterial({ vertexColors: true, key: 'lighthouse' });
  const mk = (b, name, shadow = false) => { const m = new THREE.Mesh(b.geometry(), mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; return m; };
  const L = () => {
    let g = state.g.light; if (!g || typeof g !== 'object') g = state.g.light = {};
    if (!g.p || typeof g.p !== 'object') g.p = {}; if (!g.heard || typeof g.heard !== 'object') g.heard = {};
    return g;
  };
  const stats = { tris: 0, nearTris: 0, farTris: 0 };

  // ---- tower meshes
  const near = new THREE.Group(); near.name = 'lh-near'; root.add(near);
  const towerB = buildTower(); const tower = mk(towerB, 'lh-tower', true); near.add(tower); stats.nearTris += towerB.tris;
  const farB = buildFarTower(); const far = mk(farB, 'lh-far'); root.add(far); stats.farTris = farB.tris;
  tower.layers.enable(LAYER.reflect); far.layers.enable(LAYER.reflect);   // the water mirrors the tower (reflect.js), whichever version is showing
  const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const glassBroken = new THREE.Mesh(buildGlass(true).geometry(), glassMat), glassWhole = new THREE.Mesh(buildGlass(false).geometry(), glassMat);
  glassBroken.name = glassWhole.name = 'lh-glass'; near.add(glassBroken, glassWhole);
  const lensMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false });
  const lensSpin = new THREE.Group(); lensSpin.position.set(T.X, 0, T.Z); near.add(lensSpin);
  const lensWhole = new THREE.Mesh(buildLens(false).geometry().translate(-T.X, 0, -T.Z), lensMat), lensBroken = new THREE.Mesh(buildLens(true).geometry(), lensMat);
  lensWhole.name = lensBroken.name = 'lh-lens'; lensSpin.add(lensWhole); near.add(lensBroken);
  const fitted = buildFitted(), fitMesh = {};
  for (const k of ['lamp', 'weights', 'oil']) { fitMesh[k] = mk(fitted[k], 'lh-' + k); near.add(fitMesh[k]); stats.nearTris += fitted[k].tris; }
  const bellPivot = new THREE.Group(); bellPivot.position.set(fitted.bellAt.x, fitted.bellAt.y, fitted.bellAt.z); bellPivot.add(mk(fitted.bell, 'lh-bell'));
  const bracket = mk(fitted.bracket, 'lh-bracket'); near.add(bellPivot, bracket);
  // the door: a plank door on its hinge, rusted shut
  const doorPivot = new THREE.Group(); { const a = T.DOOR_A - T.STEP, hx = T.X + Math.sin(a) * (T.RO0 - 0.35), hz = T.Z + Math.cos(a) * (T.RO0 - 0.35); doorPivot.position.set(hx, T.FLOOR, hz); doorPivot.rotation.y = T.DOOR_A; }   // local x runs across the doorway, local z outward
  { const b = new MB(), wd = 2 * (T.RO0 - 0.35) * Math.sin(T.STEP); b.geo(BOX(), wd / 2, 1.2, 0, { sx: wd, sy: 2.4, sz: 0.1, color: COL.wood, jitter: 0.12 });
    for (const yy of [0.4, 1.2, 2.0]) b.geo(BOX(), wd / 2, yy, 0.07, { sx: wd * 0.95, sy: 0.12, sz: 0.04, color: COL.rust }); doorPivot.add(mk(b, 'lh-door')); }
  near.add(doorPivot);
  const doorClosedYaw = doorPivot.rotation.y;

  // ---- lamp glow, the beam and its flare
  const flareTex = flareTexture();
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: '#ffe2a0', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, opacity: 0 }));
  core.name = 'lh-core'; core.position.set(T.focal.x, T.focal.y, T.focal.z); core.scale.setScalar(2.2); near.add(core);
  const beamRoot = new THREE.Group(); beamRoot.name = 'lh-beam'; root.add(beamRoot);
  const beamSpin = new THREE.Group(); beamRoot.add(beamSpin);
  const bGeo = beamGeometry(), beams = [0, 1].map((i) => { const m = new THREE.Mesh(bGeo, beamMaterial()); m.frustumCulled = false; m.rotation.y = i ? -GROUP_GAP / PERIOD * TAU : 0; m.name = 'lh-beam'; beamSpin.add(m); return m; });
  const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: '#fff4d6', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false, toneMapped: false, opacity: 0 }));
  flare.name = 'lh-flare'; flare.frustumCulled = false; beamRoot.add(flare);
  beamRoot.visible = false;

  // ---- the lamp and the stair windows as soft points of light (town-kit lightsLayer, the same as the towns' lamps): the lamp
  // shows from any distance once the light burns (S-13: from afar only the flashes showed), the windows glow warm up the stair
  const LP = { pos: [], col: [], lit: [], sway: [], size: [], fade: [], kind: [] }, LK = { spr: LP };
  lightPoint(LK, T.focal.x, T.focal.y, T.focal.z, 1.4, LIGHTS.lamp.map((c) => c * 1.3), { kind: 1 });
  for (const w of towerWindows()) { const rm = (T.RI + roAt(w.y0)) / 2 + 0.4; lightPoint(LK, T.X + Math.sin(w.a) * rm, (w.y0 + w.y1) / 2, T.Z + Math.cos(w.a) * rm, 0.5, LIGHTS.window.map((c) => c * 0.7), { kind: 0, tag: 1 }); }
  const lampPts = lightsLayer(LP, 'lh-lights'); lampPts.mesh.frustumCulled = false; root.add(lampPts.mesh);
  let lampPtsK = -1;

  // ---- reef lights and buoys (shown once the light is back)
  const marks = reefMarks(), pts = [], cols = [], phs = [], kinds = [];
  const addPt = (x, y, z, c, ph, kind) => { pts.push(x, y, z); cols.push(c.r, c.g, c.b); phs.push(ph); kinds.push(kind); };
  const AMBER = C('#ffb347'), RED = C('#ff4a3a'), GREEN = C('#3aff8a'), WHITE = C('#fff6dd');
  marks.edge.forEach((e, i) => addPt(e.x, 1.9, e.z, AMBER, (i * 0.37) % 1, 0));
  marks.gate.forEach((g, i) => addPt(g.x, 2.1, g.z, g.red ? RED : GREEN, i * 0.11, 1));
  marks.lane.forEach((l, i) => addPt(l.x, 0.9, l.z, WHITE, i * 0.08, 2));
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); pg.setAttribute('aCol', new THREE.Float32BufferAttribute(cols, 3));
  pg.setAttribute('aPh', new THREE.Float32BufferAttribute(phs, 1)); pg.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1)); pg.computeBoundingSphere();
  const pMat = pointsMaterial(), reefLights = new THREE.Points(pg, pMat); reefLights.name = 'lh-reef-lights'; reefLights.frustumCulled = false; reefLights.visible = false; root.add(reefLights);
  const nBuoys = marks.edge.length + marks.gate.length;
  const buoyGeo = new THREE.CylinderGeometry(0.1, 0.22, 2.6, 6).translate(0, 0.7, 0);
  const buoys = new THREE.InstancedMesh(buoyGeo, makeToonMaterial({ key: 'lighthouse-buoy' }), nBuoys); buoys.name = 'lh-buoys';
  { const m4 = new THREE.Matrix4(); let i = 0; for (const e of [...marks.edge, ...marks.gate]) { m4.makeTranslation(e.x, -0.6, e.z); buoys.setMatrixAt(i, m4); buoys.setColorAt(i, e.red === true ? C('#b23a2e') : e.red === false ? C('#2f7a4a') : C('#d9a441')); i++; } }
  buoys.visible = false; root.add(buoys);

  // ---- pickups where they lie
  const sites = siteDefs(world);
  if (!(sites.bell.y > -26)) { const fb = bellFallback(world); if (fb) { sites.bell = fb; sites.bell.fallback = true; } }
  const TXT = Object.fromEntries(PARTS.map((p) => [p.id, { log: p.log, rumour: p.rumour }]));
  if (sites.bell.fallback) TXT.bell = { log: 'My fog bell fell from the gallery when its bracket rusted through. It went down the beach and over the drop-off south of the cays, and I could not dive that deep any more.',
    rumour: 'The Lantern Cays fog bell fell off the gallery years back. It lies on the drop-off south of the cays, eight or ten metres down.' };
  const pickGroup = new THREE.Group(); pickGroup.name = 'lh-pickups'; root.add(pickGroup);
  const pickMesh = {};
  function placePick(id) { if (pickMesh[id]) { pickGroup.remove(pickMesh[id]); pickMesh[id].geometry.dispose(); } pickMesh[id] = mk(buildPickup(id, sites[id]), 'lh-pick-' + id); pickGroup.add(pickMesh[id]); }
  for (const id of ['log', 'lens', 'weights', 'lamp', 'bell']) placePick(id);
  // the kelp cathedral (kelpforest.js) and the Mareth bank (landmarks.js) refine two sites when those modules are present
  import('./kelpforest.js').then((K) => {
    if (!K.makeKelpField) return; const f = K.makeKelpField((x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -40; }), c = f.clearings && f.clearings[0];
    if (c) { const x = c.x + 5, z = c.z - 3; sites.weights = { x, z, y: world.groundAt(x, z) + 0.1, where: 'in the kelp cathedral, the big clearing in the Stillwater kelp', reach: 2.3 }; placePick('weights'); mapDirty = true; }
  }).catch(() => {});
  const glintPos = new Float32Array(15);
  const glints = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(glintPos, 3)), new THREE.PointsMaterial({ size: 0.35, color: '#fff6c8', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  glints.name = 'lh-glints'; glints.frustumCulled = false; root.add(glints);

  // ---- state helpers
  const changeFns = [];
  const isGuest = () => !!net && net.mode === 'guest';
  let hostView = null;   // guests: { m, d, l } from the host
  const fitBit = (id) => 1 << FIT_PARTS.indexOf(id);
  const view = () => {
    if (isGuest() && hostView) return hostView;
    const g = L(); let m = 0; for (const id of FIT_PARTS) if (g.p[id] === 2) m |= fitBit(id);
    _view.m = m; _view.d = g.door ? 1 : 0; _view.l = g.lit ? 1 : 0; return _view;
  };
  const _view = { m: 0, d: 0, l: 0 };
  const has = (id) => (L().p[id] || 0) >= 1;
  const fittedNow = (id) => (view().m & fitBit(id)) !== 0;
  const emit = () => { mapDirty = true; jDirty = true; for (const fn of changeFns) { try { fn(); } catch (e) { console.error(e); } } };
  function save() { if (state.emit) state.emit('change'); if (state.save) state.save(); emit(); }
  const hinted = (id) => { const g = L(); return !!(g.heard[id] || has('log') || (id === 'log' && g.seen)); };

  // ---- UI: toast, the floating E prompt, a paper card for the log and the keeper's note
  const ui = makeUI();

  // ---- interactions
  const inters = [];
  const addI = (o) => { inters.push(o); return o; };
  const doorPt = { x: T.X + Math.sin(T.DOOR_A) * (T.RO0 + 0.4), y: T.FLOOR + 1.0, z: T.Z + Math.cos(T.DOOR_A) * (T.RO0 + 0.4) };
  addI({ id: 'door', ...doorPt, reach: 2.4, enabled: () => !view().d, label: () => (has('log') ? 'unlock the rusted door' : 'try the rusted door'), use: useDoor });
  addI({ id: 'log', ...sites.log, reach: 2.2, enabled: () => !has('log'), label: () => 'open the keeper\'s sea chest', use: () => takePart('log') });
  for (const id of ['lens', 'weights', 'lamp', 'bell']) addI({ id, get x() { return sites[id].x; }, get y() { return sites[id].y; }, get z() { return sites[id].z; }, reach: 2.5, enabled: () => !has(id), label: () => 'take the ' + PART[id].short, use: () => takePart(id) });
  const pot = { x: T.cottage.x + 4.1, y: SITE.y + 0.6, z: T.cottage.z - 1.2 };
  addI({ id: 'trypot', ...pot, reach: 2.2, enabled: () => !has('oil'), label: () => 'render fish into lamp oil', use: renderOil });
  addI({ id: 'lamp-room', x: T.X, y: T.TOP + 1.0, z: T.Z, reach: 2.3, enabled: () => true, label: lampLabel, use: useLamp });

  function useDoor() {
    if (isGuest()) { ui.toast('The door is the host\'s to open', 'In a shared game the host keeps the lighthouse.'); return; }
    if (!has('log')) { ui.toast('The door is rusted shut', 'The keeper must have kept a key somewhere. Her cottage is right there.'); return; }
    L().door = 1; doorAnim = 0.001; ui.toast('The keeper\'s key turns, with a fight', 'The door groans open. The stair goes up into the dark.'); save();
  }
  // A guest's find goes to the host first: when the request does not go (net.js gives 0 and says why, the guest's last requests are
  // unanswered), nothing is kept here either, so the part stays where it lies and the fish or the coins stay the guest's.
  const toHost = (id) => !isGuest() || !net.request || !!net.request('lh', { p: id });
  function takePart(id) {
    const g = L(); if (has(id)) return;
    if (id !== 'log' && !toHost(id)) return;
    g.p[id] = id === 'log' ? 2 : 1;
    if (pickMesh[id]) pickMesh[id].visible = false;
    if (id === 'log') {
      ui.card('The keeper\'s log', LAST_ENTRY, 'The key to the tower door is tied inside the cover. The pages name what the light is missing: your map now marks where to look, and your journal keeps the log under The lighthouse.');
      ui.toast('Found: the keeper\'s log', 'It has the door key, and clues to the missing parts.');
    } else {
      const left = FIT_PARTS.filter((p) => !has(p)).length;
      ui.toast(`Found: ${PART[id].name.toLowerCase()}`, left ? `Take it to the lamp room at Lantern Cays. ${left} part${left === 1 ? '' : 's'} still missing.` : 'That is everything. Take it all up to the lamp room at Lantern Cays.');
    }
    save();
  }
  function renderOil() {
    if (has('oil')) return;
    const fish = (state.g.bag || []).filter((f) => !f.loot).sort((a, b) => a.weight - b.weight);
    let kg = 0; const ids = []; for (const f of fish) { if (kg >= 6) break; ids.push(f.id); kg += f.weight; }
    if (kg < 6) { ui.toast('Not enough fish to render', `The try-pot needs about 6 kg of fish from your bag; you have ${Math.round(kg * 10) / 10} kg. The market also sells lamp oil.`, true); return; }
    if (!toHost('oil')) return;
    state.removeFish(ids); L().p.oil = 1;
    ui.toast('You render a can of lamp oil', `${ids.length} fish, about ${Math.round(kg)} kg, went into the try-pot. It smells terrible.`); save();
  }
  function buyOil() {
    if (has('oil')) return { ok: false, reason: 'You already have a can of lamp oil.' };
    if (state.g.money < OIL_PRICE) return { ok: false, reason: `Not enough money: lamp oil costs ${OIL_PRICE} coins and you have ${state.g.money}.` };
    if (!toHost('oil')) return { ok: false, reason: REQ_FULL };
    state.addMoney(-OIL_PRICE); L().p.oil = 1; save();
    return { ok: true };
  }
  function lampLabel() {
    const v = view();
    if (v.l) return 'look at the lamp';
    const carry = FIT_PARTS.find((id) => has(id) && !fittedNow(id));
    if (carry) return 'fit the ' + PART[carry].short;
    if (FIT_PARTS.every(fittedNow)) return 'light the lamp';
    return 'look at the broken lamp';
  }
  function useLamp() {
    const v = view();
    if (v.l) { ui.toast('The lamp burns steady', `${CHARACTERISTIC}. Every boat on this sea knows her now.`); return; }
    if (isGuest()) { ui.toast('The lamp is the host\'s to work', 'Parts you find go to the host\'s lighthouse; they fit them here.'); return; }
    const g = L(), carry = FIT_PARTS.find((id) => has(id) && g.p[id] !== 2);
    if (carry) {
      g.p[carry] = 2; fitAnim[carry] = 0.001;
      const n = FIT_PARTS.filter((id) => g.p[id] === 2).length;
      ui.toast(`Fitted: ${PART[carry].name.toLowerCase()}, ${n} of ${FIT_PARTS.length}`, n === FIT_PARTS.length ? 'Everything is in place. Light the lamp.' : FIT_TEXT[carry]);
      save(); return;
    }
    if (FIT_PARTS.every((id) => g.p[id] === 2)) { lightUp(); return; }
    const miss = FIT_PARTS.filter((id) => !has(id)).map((id) => PART[id].short);
    ui.toast('The lamp is dark and broken', `Still missing: ${miss.join(', ')}.${has('log') ? ' The keeper\'s log says where to look.' : ' The keeper\'s cottage might tell you more.'}`);
  }
  const FIT_TEXT = { lens: 'The prisms click into the cracked frame. The lens is whole again.', weights: 'The weights hang in the tower\'s heart. The clockwork can turn the lens.',
    lamp: 'The brass lamp sits on its table inside the lens.', bell: 'You hang the fog bell on the gallery bracket. It hums when the wind touches it.', oil: 'You fill the lamp\'s tank from the can.' };

  // ---- the celebration: the lamp catches, the lens spins up, the bell, the keeper's note, a toast
  let celebrate = -1, spin = 0, doorAnim = -1; const fitAnim = {};
  function lightUp() {
    const g = L(); if (g.lit) return;
    g.lit = state.g.day || 1; celebrate = 0; spin = 0;
    if (!g.paid) { g.paid = 1; state.addMoney(REWARD); }
    ui.toast('The lamp catches', 'A small flame, then the whole lens fills with light.');
    save();
  }
  function celebrateStep(dt) {
    if (celebrate < 0) return;
    const t0 = celebrate; celebrate += dt;
    if (t0 < 2.5 && celebrate >= 2.5) { bellSwing = 1.6; ui.toast('The lens begins to turn', 'The bell rings once on its own, the way Ada wrote.'); }
    if (t0 < 5 && celebrate >= 5) {
      ui.card('A note under the lamp', KEEPER_NOTE, `You pour a cup from the bottle Ada left on the stair and raise it to the light. The harbour board pays ${REWARD} coins for relighting it. ${SHARED.night.value > 0.3 ? '' : 'Come back after dark to watch her sweep the sea.'}`);
      ui.toast('A toast to the keeper', `${REWARD} coins are in your purse. ${CHARACTERISTIC}.`);
    }
    if (celebrate > 9) celebrate = -1;
  }
  const REWARD = 600, OIL_PRICE = 45, KEY_R = 260;   // KEY_R: within this many metres of the Key's middle you are in the village

  // ---- player hooks: E and the prompt (wrapping whatever is set, like discoveries.js and ruins.js)
  let nearI = null, nearT = 0;
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const ok = () => player.mode !== 'helm' && player.mode !== 'crew';
    const mineI = (t) => { if (ok() && nearI) { nearI.use(); nearI = nearest(); return true; } return otherI ? otherI(t) : false; };
    const mineN = () => { if (otherN) otherN(); if (ok() && nearI && !player.near?.boat) player.prompt = 'E ' + nearI.label(); };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }
  function nearest() {
    if (!player) return null;
    const p = player.position; let best = null, bd = Infinity;
    for (const it of inters) {
      if (!it.enabled()) continue;
      const d = Math.hypot(p.x - it.x, (p.y - it.y) * 0.8, p.z - it.z);
      if (d < it.reach && d < bd) { bd = d; best = it; }
    }
    return best;
  }

  // ---- walking: floors, the stair, walls (by height), the newel and pedestal
  const py = () => (player ? player.position.y : T.FLOOR);
  function walkH(x, z) {
    const dx = x - T.X, dz = z - T.Z, r2 = dx * dx + dz * dz; if (r2 > (T.APRON + 0.1) ** 2) return null;
    const r = Math.sqrt(r2), lim = py() + 0.5, a = Math.atan2(dx, dz);
    let best = -Infinity; const take = (h) => { if (h <= lim && h > best) best = h; };
    if (r < T.PLINTH) take(T.FLOOR); else if (r < T.APRON) take(T.FLOOR - 0.25);
    // the stair: the tread at this angle nearest the walker's height (one turn is 6.7 m). It spans the newel and, below the
    // lamp room, the wall too, so the walker's slope probes (0.6 m either side) read the spiral and not the ground floor.
    if (r < T.RI + 0.05 || (r < T.RO0 && lim < T.TOP + 0.1)) {
      const f = wrap(a - T.TH0) / T.DTH, per = TAU / T.DTH, y = lim - 0.5; let st = null;
      for (let k = 0; k < 3; k++) { const i = Math.floor(f + k * per); if (i >= T.N_ST) break; const hh = T.FLOOR + (i + 1) * T.RISE; if (st == null || Math.abs(hh - y) < Math.abs(st - y)) st = hh; }
      // a tread a little above reads as a step the walker cannot take (player.js ignores surfaces 0.75 m over the feet),
      // so the slope probes a metre along the spiral see a stair, not the ground floor; one far overhead is a ceiling
      if (st != null) { const hh = st <= y + 0.74 ? st : st < y + 1.6 ? y + 0.74 : -Infinity; if (hh > best) best = hh; }
    }
    if (r < T.RI && !inHole(a)) take(T.TOP);
    if (r >= T.RI - 0.05 && r < T.RG) take(T.TOP);
    return best > -Infinity ? best : null;
  }
  const ringBoxes = (r0, r1, skipA, skipN) => {
    const out = [], rc = (r0 + r1) / 2, hd = (r1 - r0) / 2, hw = rc * Math.tan(T.STEP / 2) + 0.02;
    for (let j = 0; j < T.SEG; j++) {
      const a = (j + 0.5) * T.STEP;
      if (skipA != null && Math.abs(((a - skipA + Math.PI * 3) % TAU) - Math.PI) < skipN * T.STEP / 2) continue;
      out.push({ x: T.X + Math.sin(a) * rc, z: T.Z + Math.cos(a) * rc, hw, hd, rot: a, lh: true });
    }
    return out;
  };
  const BX = { closed: ringBoxes(T.RI, T.RC, null, 0), open: ringBoxes(T.RI, T.RC, T.DOOR_A, 2.01), upper: ringBoxes(T.RC - 0.1, T.RC + 0.2, null, 0),
    high: [...ringBoxes(T.RI, T.RI + 0.15, T.GAL_A, 2.01), ...ringBoxes(T.RAIL, T.RAIL + 0.15, null, 0)] };
  const OB = { low: [{ x: T.X, z: T.Z, r: T.NEWEL + 0.02 }], high: [{ x: T.X, z: T.Z, r: T.PED }] };
  const level = () => { const y = py(); return y >= T.TOP - 1.0 ? 'high' : 'low'; };
  if (world.walkHeight) { const o = world.walkHeight.bind(world); world.walkHeight = (x, z) => { const h = walkH(x, z), g = o(x, z); return h != null && h > g ? h : g; }; }
  else world.walkHeight = (x, z) => { const h = walkH(x, z), g = world.groundAt(x, z); return h != null && h > g ? h : g; };
  const nearTower = (x, z, r) => Math.abs(x - T.X) < T.RG + 1 + r && Math.abs(z - T.Z) < T.RG + 1 + r;
  if (world.boxesNear) { const o = world.boxesNear.bind(world); world.boxesNear = (x, z, r) => { const out = o(x, z, r); if (nearTower(x, z, r)) { const lv = level(), y = py(); const list = lv === 'high' ? BX.high : y > T.FLOOR + 2.6 ? BX.closed : view().d ? BX.open : BX.closed; for (let i = 0; i < list.length; i++) out.push(list[i]); } return out; }; }
  if (world.obstaclesNear) { const o = world.obstaclesNear.bind(world); world.obstaclesNear = (x, z, r) => { const out = o(x, z, r); if (nearTower(x, z, r)) { const list = OB[level()]; for (let i = 0; i < list.length; i++) out.push(list[i]); } return out; }; }

  /** Camera boom: walls, lamp-room floor, gallery deck and roof. */
  function solidAt(x, y, z) {
    const dx = x - T.X, dz = z - T.Z; if (dx * dx + dz * dz > 30) return false;
    if (y < T.G0 - 1.5 || y > T.TOP + T.LANT_H + 1.4) return false;
    const r = Math.hypot(dx, dz), a = Math.atan2(dx, dz);
    if (y < T.TOP && r > T.RI && r < roAt(y)) {
      if (y < T.FLOOR + 2.5 && view().d && Math.abs(((a - T.DOOR_A + Math.PI * 3) % TAU) - Math.PI) < T.STEP) return false;
      return true;
    }
    if (y < T.FLOOR && r < T.PLINTH) return true;
    if (y > T.TOP - 0.25 && y < T.TOP && r < T.RI && !inHole(a)) return true;
    if (y > T.TOP - 0.3 && y < T.TOP && r < T.RG) return true;
    if (y > T.TOP + T.LANT_H && r < T.RI + 0.2 + (T.TOP + T.LANT_H + 1.3 - y) * 0.9) return true;
    return false;
  }

  // ---- map places and compass bearing
  if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
  let mapDirty = true, jDirty = true;
  const hintAt = (id) => { const s = sites[id], h = (Math.sin(s.x * 0.013 + s.z * 0.007) * 43758.5453) % 1, a = h * TAU; return { x: s.x + Math.sin(a) * 35, z: s.z + Math.cos(a) * 35 }; };
  function syncMap() {
    mapDirty = false; const Lm = world.mapPlaces, g = L(), v = view();
    for (let i = Lm.length - 1; i >= 0; i--) if (Lm[i] && typeof Lm[i].id === 'string' && Lm[i].id.startsWith('lh-')) Lm.splice(i, 1);
    if (g.seen || v.l || hinted('log')) Lm.push({ id: 'lh-tower', kind: v.l ? 'light-lit' : 'light', name: v.l ? 'Lantern Cays light' : 'Old lighthouse', x: T.X, z: T.Z, always: true });
    for (const id of ['lens', 'weights', 'lamp', 'bell']) if (!has(id) && hinted(id)) { const h = hintAt(id); Lm.push({ id: 'lh-hint-' + id, kind: 'light-hint', name: PART[id].hint, x: h.x, z: h.z, always: true }); }
  }
  const compassList = [], compassMark = { id: 'lh-light', name: 'Lantern light', x: T.X, z: T.Z, color: '#ffe08a', range: 12000 };
  if (compass && compass.addMarkers) compass.addMarkers(() => { compassList.length = 0; if (isOn) compassList.push(compassMark); return compassList; });

  // ---- charts and rumours
  if (state.on) {
    state.on('chart', (id) => {
      const g = L(), add = id === 'cays' ? ['log'] : id === 'wrecks' ? ['lens'] : id === 'kelp' ? ['weights'] : [];
      let n = 0; for (const p of add) if (!has(p) && !g.heard[p]) { g.heard[p] = 1; n++; }
      if (id === 'cays') g.seen = 1;
      if (n) { setTimeout(() => ui.toast('The chart has a note for the lighthouse', add[0] === 'log' ? 'Someone has pencilled in the old keeper\'s cottage on Lantern Cays.' : `Pencilled in the margin: "${PART[add[0]].hint}" Look at your map.`), 2200); save(); }
    });
    state.on('load', () => { mapDirty = true; jDirty = true; celebrate = -1; });
  }
  function hear(id) {
    const pid = String(id).replace(/^lh-/, ''); if (!PART[pid] || has(pid)) return false;
    const g = L(); if (g.heard[pid]) return false; g.heard[pid] = 1; save(); return true;
  }
  function rumours() { return PARTS.filter((p) => !has(p.id)).map((p) => ({ id: 'lh-' + p.id, part: p.id, text: TXT[p.id].rumour, heard: !!L().heard[p.id], where: { x: (sites[p.id] || pot).x, z: (sites[p.id] || pot).z } })); }
  function missionList() {
    const v = view(), out = [{ id: 'lh-log', title: 'The keeper\'s log', text: 'Find the old keeper\'s log in her cottage under the Lantern Cays lighthouse.', state: has('log') ? 'done' : 'active', where: { x: sites.log.x, z: sites.log.z } }];
    for (const id of FIT_PARTS) out.push({ id: 'lh-' + id, title: PART[id].name, text: id === 'oil' ? 'Buy a can of lamp oil at the market, or render fish in the try-pot by the cottage.' : `Find the ${PART[id].short} ${sites[id].where}, and fit them in the lamp room.`,
      state: fittedNow(id) ? 'done' : has('log') || L().heard[id] ? 'active' : 'open', where: sites[id] ? { x: sites[id].x, z: sites[id].z } : { x: pot.x, z: pot.z } });
    out.push({ id: 'lh-relight', title: 'Relight the lamp', text: 'With every part fitted, light the lamp in the lamp room.', state: v.l ? 'done' : FIT_PARTS.every(fittedNow) ? 'active' : 'open', where: { x: T.X, z: T.Z } });
    return out;
  }
  if (town && town.addRumours) town.addRumours({ source: 'lighthouse', list: rumours, hear });
  if (missions && missions.addChain) missions.addChain({ id: 'lighthouse', title: 'The Lantern Cays light', list: missionList, onChange: (fn) => { changeFns.push(fn); } });

  // ---- market: lamp oil
  if (market && market.addTab) market.addTab({ id: 'lamp-oil', label: 'Lamp oil',
    render() {
      const own = has('oil'), can = state.g.money >= OIL_PRICE;
      return `<p class="twm-hint top">Lamp oil for lanterns and lighthouse lamps. One can fills the Lantern Cays lamp.</p><div class="twm-rows"><div class="twm-row"><div class="twm-name"><b>Can of lamp oil</b><span>${own ? 'You have a can.' : 'About ten litres, sealed.'}</span></div>`
        + (own ? '<div class="twm-val dim">Owned</div>' : `<div class="twm-val${can ? '' : ' dim'}">${OIL_PRICE}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="buy-oil" data-key="oil">Buy</button>`) + '</div></div>';
    },
    act(a) { if (a !== 'buy-oil') return undefined; const r = buyOil(); return r.ok ? { note: 'You bought a can of lamp oil. Take it to the lamp room at Lantern Cays.' } : { note: r.reason, bad: true }; } });

  // ---- co-op: the host shares its progress; guests' finds go to the host
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (!req || req.k !== 'lh' || net.mode !== 'host' || typeof req.p !== 'string' || !PART[req.p] || req.p === 'log') return;
    const g = L(); if (!g.p[req.p]) { g.p[req.p] = 1; ui.toast(`A friend found the ${PART[req.p].short}`, 'It is waiting for you in the lamp room.'); save(); }
  });
  const snap = { m: 0, d: 0, l: 0 };
  function snapshot() { const v = view(); snap.m = v.m; snap.d = v.d; snap.l = v.l; return snap; }
  function apply(s) {
    if (!s || typeof s !== 'object') { hostView = null; return; }
    const m = Number.isFinite(s.m) ? s.m | 0 : 0, d = s.d ? 1 : 0, l = s.l ? 1 : 0;
    if (!hostView || hostView.m !== m || hostView.d !== d || hostView.l !== l) { hostView = { m, d, l }; mapDirty = true; jDirty = true; }
  }

  // ---- journal page
  const page = { id: 'lighthouse', label: 'The lighthouse', count: () => [FIT_PARTS.filter(fittedNow).length + (view().l ? 1 : 0), FIT_PARTS.length + 1], html: () => journalHTML() };
  function journalHTML() {
    const g = L(), v = view(), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const st = (id) => (fittedNow(id) ? 'fit' : has(id) ? 'have' : 'miss');
    let h = `<style>.lhj{font-size:14px;line-height:1.5}.lhj-top{display:flex;gap:1.2em;flex-wrap:wrap;align-items:flex-start}.lhj svg{width:min(220px,100%);height:auto;background:#0d2a3c;border-radius:8px;flex:0 0 auto}
.lhj ul{list-style:none;margin:0;padding:0;flex:1 1 220px}.lhj li{margin:0 0 .55em}.lhj li b{color:#ffd27a}.lhj li.fit b{color:#9fe0a8}.lhj li span{display:block;color:#a9cbe0;font-size:.92em}
.lhj-log{margin-top:1em;display:grid;gap:.6em}.lhj-log p{margin:0;background:#efe4c8;color:#3a2e1e;border-radius:6px;padding:.6em .8em;font:13.5px/1.45 Georgia,serif}.lhj-intro{color:#cfe3ef;margin:.2em 0 1em}</style>`;
    h += `<div class="lhj"><p class="lhj-intro">${v.l ? `The Lantern Cays light is burning again. ${CHARACTERISTIC}.` : g.seen || has('log') ? 'The old lighthouse on Lantern Cays has been dark for years. Find what it is missing and relight it.' : 'Somebody once kept a light out on Lantern Cays, east of Driftwood Key.'}</p><div class="lhj-top">${drawing(st, v.l)}<ul>`;
    h += `<li class="${has('log') ? 'fit' : ''}"><b>${has('log') ? 'The keeper\'s log' : 'Something in the keeper\'s cottage'}</b><span>${has('log') ? 'Found, with the door key.' : 'The tower door is rusted shut. Her cottage stands beside it.'}</span></li>`;
    for (const id of FIT_PARTS) {
      const s = st(id), known = hinted(id) || has(id);
      h += `<li class="${s}"><b>${esc(known ? PART[id].name : 'A missing part')}</b><span>${s === 'fit' ? 'Fitted in the lamp room.' : s === 'have' ? 'Found. Take it up to the lamp room.' : known ? esc(id === 'oil' ? 'Buy a can at the market, or render fish in the try-pot by the cottage.' : 'Somewhere ' + sites[id].where + '.') : 'The keeper\'s log would say.'}</span></li>`;
    }
    h += `<li class="${v.l ? 'fit' : ''}"><b>Relight the lamp</b><span>${v.l ? `Lit on day ${g.lit || '?'}.` : 'When everything is fitted.'}</span></li></ul></div>`;
    if (has('log')) { h += '<div class="lhj-log">'; for (const p of PARTS) h += `<p>${esc(TXT[p.id].log)}</p>`; h += `<p>${esc(LAST_ENTRY)}</p>${v.l ? `<p>${esc(KEEPER_NOTE)}</p>` : ''}</div>`; }
    return h + '</div>';
  }
  function drawing(st, lit) {
    const sty = (s, fill) => (s === 'fit' ? `fill="${fill}" stroke="#1b2a33"` : s === 'have' ? `fill="${fill}" fill-opacity="0.35" stroke="#ffd27a" stroke-dasharray="3 2"` : 'fill="none" stroke="#6f8ea0" stroke-dasharray="3 3"');
    let s = '<svg viewBox="0 0 200 260" role="img" aria-label="Drawing of the lighthouse; parts fill in as you fit them">';
    if (lit) s += '<path d="M100 58 L-20 30 L-20 70 Z M100 58 L220 40 L220 80 Z" fill="#ffe08a" fill-opacity="0.25"/>';
    s += '<path d="M70 250 L78 80 L122 80 L130 250 Z" fill="#ece6d6" stroke="#1b2a33"/><path d="M76 120 L124 120 L123 100 L77 100 Z" fill="#b5523f"/>';
    s += `<path d="M90 250 L90 222 Q100 212 110 222 L110 250 Z" fill="${st('log') === 'fit' ? '#5c3d26' : '#8a4a2a'}" stroke="#1b2a33"/>`;
    s += '<rect x="66" y="74" width="68" height="7" fill="#9b9282" stroke="#1b2a33"/><path d="M64 74 L64 64 M136 74 L136 64 M64 64 L136 64" stroke="#3b3b3d" stroke-width="2" fill="none"/>';
    s += `<rect x="80" y="44" width="40" height="30" fill="${lit ? '#fff3c4' : '#2e3a3c'}" fill-opacity="${lit ? 0.9 : 0.6}" stroke="#1b2a33"/><path d="M76 44 L100 26 L124 44 Z" fill="#2f3d3b" stroke="#1b2a33"/><circle cx="100" cy="23" r="3" fill="#2f3d3b"/>`;
    s += `<ellipse cx="100" cy="58" rx="10" ry="12" ${sty(st('lens'), '#d6f0f4')}/>`;
    s += `<rect x="96" y="54" width="8" height="10" rx="2" ${sty(st('lamp'), '#c9a04a')}/>`;
    s += `<g ${sty(st('weights'), '#46423d')}><rect x="86" y="140" width="7" height="16"/><rect x="107" y="150" width="7" height="16"/></g><path d="M89.5 82 L89.5 140 M110.5 82 L110.5 150" stroke="${st('weights') === 'fit' ? '#3b3b3d' : '#6f8ea0'}" stroke-dasharray="${st('weights') === 'fit' ? '0' : '3 3'}"/>`;
    s += `<path d="M140 62 Q140 52 147 52 Q154 52 154 62 L156 66 L138 66 Z" ${sty(st('bell'), '#9a7b3c')}/><path d="M136 66 L136 58 L147 52" stroke="#3b3b3d" fill="none"/>`;
    s += `<rect x="56" y="232" width="12" height="16" rx="2" ${sty(st('oil'), '#a8442e')}/>`;
    if (lit) s += '<circle cx="100" cy="58" r="5" fill="#fff"/>';
    return s + '</svg>';
  }
  if (journal && journal.addPage) journal.addPage(page);

  // ---- per frame
  const _cam = new THREE.Vector3(), _f = new THREE.Vector3();
  let psi = 0, isOn = false, onK = 0, bellSwing = 0, bellPh = 0, seenT = 0, keyT = 0;
  const BAR_A = Math.atan2(Math.cos(0.3), Math.sin(0.3));   // bearing of the sandbar's axis (sector light: red along the reef)
  const sectorRed = (a) => { const d = Math.abs(((a - BAR_A) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2); return sstep(0.32, 0.22, d); };
  const WHITE_B = new THREE.Color('#fff2c4'), RED_B = new THREE.Color('#ff6a52');
  const debug = { flash: 0, psi: 0, bearingToCam: 0, visibility: 0, dist: 0, scale: 1, on: false, onK: 0, level: 'low', nearest: null, beamScreen: null };
  const glPos = glints.geometry.attributes.position;

  const api = {
    root, parts: null, sites, marks, stats, debug, TOWER: T, PARTS, RUMOURS, CHARACTERISTIC,
    get isLit() { return !!view().l; }, get isOn() { return isOn; },
    /** The bell rings once on its own (story.js: a tremor). True when the bell is there to ring. */
    ringBell() { if (!fittedNow('bell')) return false; bellSwing = Math.max(bellSwing, 1.6); return true; },
    /** The light seen from the Driftwood Key village at night (the first time a toast says so; saved in state.g.light.key). */
    get seenFromKey() { return !!L().key; },
    solidAt, snapshot, apply, rumours, hear, missions: missionList, buyOil,
    onChange(fn) { changeFns.push(fn); return () => { const i = changeFns.indexOf(fn); if (i >= 0) changeFns.splice(i, 1); }; },
    walkHeightAt: walkH, journalPage: page,
    /** Tests: run an interaction by id as if E were pressed next to it. */
    use(id) { const it = inters.find((q) => q.id === id); if (it && it.enabled()) { it.use(); return true; } return false; },
    get nearest() { return nearI ? nearI.id : null; },
    update(dt, t, focus) {
      const v = view(), g = L();
      // co-op
      if (net && net.mode === 'host' && w) w.lh = snapshot();
      else if (isGuest()) apply(net.hostPresence && net.hostPresence()?.w?.lh);
      else if (hostView) hostView = null;
      // LOD by camera distance
      const cp = camera ? camera.position : (focus || _cam); const dc = Math.hypot(cp.x - T.X, cp.z - T.Z);
      near.visible = dc < 420; far.visible = !near.visible;
      pickGroup.visible = true;
      // state visuals
      lensWhole.visible = fittedNow('lens'); lensBroken.visible = !lensWhole.visible;
      glassWhole.visible = !!v.l; glassBroken.visible = !v.l;
      for (const k of ['lamp', 'weights', 'oil']) fitMesh[k].visible = fittedNow(k);
      bellPivot.visible = fittedNow('bell'); bracket.visible = true;
      if (doorAnim >= 0) { doorAnim = Math.min(1, doorAnim + dt * 0.7); if (doorAnim >= 1) doorAnim = -1; }
      doorPivot.rotation.y = doorClosedYaw + (v.d ? (doorAnim >= 0 ? sstep(0, 1, doorAnim) : 1) * 1.7 : 0);
      for (const id of ['log', 'lens', 'weights', 'lamp', 'bell']) if (pickMesh[id]) { const s = sites[id]; pickMesh[id].visible = !has(id) && Math.hypot(cp.x - s.x, cp.z - s.z) < 260; }
      // glints over pickups still lying there and close
      let gi = 0; for (const id of ['log', 'lens', 'weights', 'lamp', 'bell']) { const s = sites[id], show = pickMesh[id] && pickMesh[id].visible && Math.hypot(cp.x - s.x, cp.z - s.z) < 60; glPos.setXYZ(gi++, s.x + (show ? 0.15 * Math.sin(t * 2 + gi) : 0), show ? s.y + 0.7 + 0.1 * Math.sin(t * 3 + gi) : -999, s.z); }
      glPos.needsUpdate = true; glints.material.opacity = 0.55 + 0.35 * Math.sin(t * 4);
      // the lamp: lit, and burning at night or in fog
      const night = SHARED.night.value, wx = weather && weather.state ? weather.state : null, fog = wx ? wx.fog || 0 : 0, rain = wx ? wx.rain || 0 : 0;
      isOn = !!v.l && (night > 0.3 || fog > 0.35);
      // a village landmark: the first night the relit light is seen from Driftwood Key (on land or at the dock), say so once
      if (isOn && !g.key && !isGuest() && player && (keyT -= dt) <= 0) {
        keyT = 1; const pp = player.position;
        if (Math.hypot(pp.x, pp.z) < KEY_R && (player.mode === 'walk' || pp.y > -0.5)) { g.key = state.g.day || 1; ui.toast('The Lantern Cays light from the Key', `${CHARACTERISTIC}, low over the water to the east. The village can see her every night now.`); save(); }
      }
      const cel = celebrate >= 0 ? sstep(0, 3, celebrate) : 1;
      onK += ((isOn ? 1 : v.l && celebrate >= 0 ? 0.6 : 0) - onK) * Math.min(1, dt * 1.5);
      if (v.l) spin = Math.min(1, spin + dt / 8); else spin = 0;
      if (v.l && fittedNow('weights')) psi = wrap(psi + TAU / PERIOD * dt * (celebrate >= 0 ? sstep(0, 1, spin) : 1));
      lensSpin.rotation.y = psi;
      celebrateStep(dt);
      for (const id in fitAnim) { fitAnim[id] += dt; if (fitAnim[id] > 1.5) delete fitAnim[id]; }
      // the bell swings when struck (relight, and now and then in fog)
      if (fittedNow('bell')) { if (isOn && fog > 0.4 && Math.floor((t - dt) / 20) !== Math.floor(t / 20)) bellSwing = 1; bellSwing *= Math.exp(-dt * 0.6); bellPh += dt * 4.2; bellPivot.rotation.z = Math.sin(bellPh) * 0.35 * bellSwing; }
      // lens and lantern glow
      const glow = onK * cel;
      lensMat.color.setRGB(1 + 2.2 * glow, 1 + 1.9 * glow, 1 + 1.2 * glow); lensMat.opacity = 0.62 + 0.3 * glow;
      core.material.opacity = Math.min(1, glow * 1.1); core.scale.setScalar(2.2 + 1.2 * glow);
      { const k = Math.round(glow * 50) / 50; if (k !== lampPtsK) { lampPtsK = k; const a = lampPts.attr.array; for (let i = 0; i < a.length; i++) a[i] = lampPts.lit[i] * k; lampPts.attr.needsUpdate = true; } lampPts.mesh.visible = k > 0; }
      // the beam: a sweeping pair of cones and a flare toward the viewer; drawn closer and smaller when far (same on screen)
      beamRoot.visible = onK > 0.01;
      if (beamRoot.visible && camera) {
        camera.getWorldPosition(_cam);
        _f.set(T.focal.x - _cam.x, T.focal.y - _cam.y, T.focal.z - _cam.z);
        const d = _f.length(), dmax = Math.min(1600, camera.far * 0.45), k = d > dmax ? dmax / d : 1;
        beamRoot.position.set(_cam.x + _f.x * k, _cam.y + _f.y * k, _cam.z + _f.z * k); beamRoot.scale.setScalar(k);
        beamSpin.rotation.y = psi;
        const range = (14000 - 12500 * fog) * (1 - 0.4 * rain), vis = Math.exp(-d / range);
        const toCam = Math.atan2(_cam.x - T.X, _cam.z - T.Z);
        let flash = 0; for (let i = 0; i < 2; i++) { const c = Math.cos(toCam - (psi - i * GROUP_GAP / PERIOD * TAU)); if (c > 0) flash += Math.pow(c, 160); }
        const red = sectorRed(toCam);
        const coneI = onK * (0.16 + 0.55 * fog + 0.25 * rain) * Math.min(1, vis * 1.6) * (d < 900 ? 1 : 0.6 + 0.4 * Math.exp(-(d - 900) / 3000));
        for (let i = 0; i < 2; i++) { const pa = psi - i * GROUP_GAP / PERIOD * TAU; beams[i].material.uniforms.uI.value = coneI; beams[i].material.uniforms.uCol.value.copy(WHITE_B).lerp(RED_B, sectorRed(pa)); }
        const fl = Math.min(1.6, flash) * onK * vis;
        flare.material.color.copy(WHITE_B).lerp(RED_B, red);
        flare.material.opacity = Math.min(1, 0.08 * onK * vis + fl);
        const size = Math.max(6 + 26 * fl, d * (0.0035 + 0.02 * Math.min(1, fl)));   // world metres at the true distance; never smaller than a few pixels
        flare.scale.setScalar(size);
        debug.flash = flash; debug.psi = psi; debug.bearingToCam = toCam; debug.visibility = vis; debug.dist = d; debug.scale = k; debug.flareOpacity = flare.material.opacity; debug.red = red;
      }
      debug.on = isOn; debug.onK = onK;
      // reef lights and buoys
      const showMarks = !!v.l && (night > 0.25 || fog > 0.3);
      reefLights.visible = showMarks; buoys.visible = !!v.l && dc < 1500;
      if (showMarks) { pMat.uniforms.uT.value = t; pMat.uniforms.uOn.value = Math.min(1, onK + 0.2); pMat.uniforms.uRange.value = (7000 - 6000 * fog); if (camera) pMat.uniforms.uScale.value = (window.innerHeight / 2) / Math.tan((camera.fov * Math.PI / 180) / 2); }
      // first sight
      if (!g.seen && player) { seenT -= dt; if (seenT <= 0) { seenT = 0.5; const fp = player.position; if (Math.hypot(fp.x - T.X, fp.z - T.Z) < 650) { g.seen = 1; ui.toast('The old Lantern Cays light', v.l ? CHARACTERISTIC + '.' : 'Dark for years. The keeper\'s cottage still stands beside it.'); save(); } } }
      // prompt
      nearT -= dt; if (nearT <= 0) { nearT = 0.1; nearI = player && player.mode !== 'helm' && player.mode !== 'crew' ? nearest() : null; }
      if (nearI && camera) { _cam.set(nearI.x, nearI.y + 0.7, nearI.z).project(camera); ui.prompt(_cam.z < 1 ? nearI.label() : null, (_cam.x + 1) / 2 * innerWidth, (1 - _cam.y) / 2 * innerHeight); }
      else ui.prompt(null);
      debug.level = level(); debug.nearest = nearI ? nearI.id : null;
      if (mapDirty) syncMap();
      if (jDirty && journal && journal.isOpen && journal.render) { jDirty = false; }
    },
  };
  Object.defineProperty(api, 'parts', { get: () => PARTS.map((p) => ({ id: p.id, name: p.name, where: p.id === 'oil' ? 'at the market or the try-pot' : sites[p.id].where,
    x: (sites[p.id] || pot).x, y: (sites[p.id] || pot).y, z: (sites[p.id] || pot).z, state: p.id === 'log' ? (has('log') ? 2 : 0) : fittedNow(p.id) ? 2 : has(p.id) ? 1 : 0, hinted: hinted(p.id), fallback: !!(sites[p.id] && sites[p.id].fallback) })) });
  stats.tris = stats.nearTris; syncMap();
  return api;
}

// ---------------------------------------------------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------------------------------------------------
function makeUI() {
  const css = document.createElement('style');
  css.textContent = `
.lh-toast { position: fixed; left: 50%; top: calc(104px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font: 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
  pointer-events: none; text-align: center; max-width: calc(100vw - 64px); z-index: 21; }
.lh-toast.show { opacity: 1; transform: translate(-50%, 0); }
.lh-toast b { color: #ffd27a; font-weight: 600; } .lh-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.lh-toast.warn b { color: #ffb4a0; }
.lh-prompt { position: fixed; left: 0; top: 0; background: rgba(8, 30, 46, 0.8); color: #eaf7ff; padding: 4px 9px; border-radius: 7px;
  font: 12.5px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; white-space: nowrap; z-index: 6; display: none; }
.lh-prompt kbd { color: #ffd27a; font: inherit; font-weight: 600; margin-right: 4px; }
.lh-card { position: fixed; left: 50%; bottom: calc(92px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: min(480px, calc(100vw - 32px));
  max-height: calc(100vh - 140px); overflow: auto; background: #efe4c8; color: #3a2e1e; border-radius: 6px; padding: 16px 18px 12px; font: 15px/1.5 Georgia, "Times New Roman", serif;
  box-shadow: 0 8px 28px rgba(0,0,0,.4); z-index: 22; display: none; }
.lh-card h3 { margin: 0 0 6px; font: 600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a5a2e; }
.lh-card p { margin: 0 0 8px; } .lh-card small { display: block; font: 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a6a52; }`;
  document.head.appendChild(css);
  const toast = document.createElement('div'); toast.className = 'lh-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const prompt = document.createElement('div'); prompt.className = 'lh-prompt'; document.body.appendChild(prompt);
  const card = document.createElement('div'); card.className = 'lh-card'; card.setAttribute('role', 'dialog'); document.body.appendChild(card);
  let tt = 0, ct = 0, lastPrompt = '';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  card.addEventListener('pointerdown', (e) => { e.stopPropagation(); card.style.display = 'none'; });
  window.addEventListener('keydown', (e) => { if (card.style.display === 'block' && (e.code === 'Escape' || e.code === 'Enter')) { card.style.display = 'none'; if (e.code === 'Escape') e.stopImmediatePropagation(); } }, true);
  return {
    toast(title, sub = '', warn = false) {
      toast.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; toast.classList.toggle('warn', !!warn); toast.classList.add('show');
      clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 4200);
    },
    card(title, text, foot) {
      card.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p><small>${esc(foot)} Click or press Esc to put it away.</small>`; card.style.display = 'block';
      clearTimeout(ct); ct = setTimeout(() => { card.style.display = 'none'; }, 25000);
    },
    prompt(label, x, y) {
      if (!label) { if (lastPrompt) { prompt.style.display = 'none'; lastPrompt = ''; } return; }
      if (label !== lastPrompt) { prompt.innerHTML = `${kbd('E')}${esc(label)}`; lastPrompt = label; prompt.style.display = 'block'; }
      prompt.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    },
    get cardOpen() { return card.style.display === 'block'; },
  };
}
