// Tidewright hidden lagoons (Phase 8, agent caves): Pale basin (Palm Ring, through Shell passage), Root basin (Tangle Isles,
// behind a narrow cut in the mangroves) and Stick lagoon (Lantern Cays, behind the inner sandbar). Text and species are from
// docs/drafts/phase8-caves-bays-storms.md section 2.
//
//   const lagoons = createLagoons({ scene, world, state, player, boat, yard, ui, caves });   // after seacaves.js
//   lagoons.update(dt, t, focus)    streams each lagoon's seagrass, coral heads and animals, finds a lagoon, the cut's rule
//   lagoons.boatGround(x, z)        chained into the boat's groundAt: the mouth of a cut is shut to a boat too wide for it
//   lagoons.places                  [{ id, name, kind, x, z, found }] for the map and the journal
//   cutFit(L, tier)                 pure: can this boat be rowed through the lagoon's cut? { ok, text }
//   lagoonGround(L, x, z, h)        the basin, its rim and the cut, put into the ground at import (terrain.js addGroundMod)
//
// Each lagoon is a round basin of pale sand (`floor`: from `edge` m at the rim to `deep` m in the middle) inside a low rim of
// sand (or limestone at Pale basin) `rimH` m high and `rim` m wide, with one way in: a narrow cut through the rim, or, at Pale
// basin, Shell passage (seacaves.js). The rim keeps the island's own ground wherever that is higher. Root basin and Stick lagoon
// are fringed with red mangroves (mangroves.js EXTRA stands on the rim's waterline, with their roots solid for the boat); the
// birds of Stick lagoon nest in them (birds.js ISLAND_HOOKS). Fish, rays, turtles and conch are the game's own species models;
// the mangrove upside-down jellyfish is drawn here (no other module has it). Save: the places found go in state.g.found
// ('place:lagoon-<id>').
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { addGroundMod } from './terrain.js';
import * as PP from './poi-props.js';
import { CAVE_BY, worldOf, needOf, speciesFor, CAVES_TUNING } from './seacaves.js';
import { buildSpeciesMesh } from './sealife.js';
import { EXTRA as MANGROVE_STANDS } from './mangroves.js';
import { ISLAND_HOOKS } from './birds.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// =============================================================================================
// Every number in one table
// =============================================================================================
export const LAGOON_TUNING = {
  show: 520, drop: 680,       // m: a lagoon's dressing is built this close and dropped past `drop`
  side: 0.35,                 // m kept clear each side of a boat's room in a cut (as seacaves.js)
  grass: { pale: 260, root: 90, stick: 90 },   // seagrass clumps
  reward: { 'pale-basin': 0, 'root-basin': 0, 'stick-lagoon': 0 },   // coins for finding one (none: the find is the place itself)
};

// =============================================================================================
// The lagoons (the draft, section 2)
// =============================================================================================
// x, z: the middle of the basin. R: the basin's radius at the rim's foot; rim: the rim's width; rimH: its crest (m above mean
// sea). edge, deep: the sand floor at the rim and in the middle. cut: { a, half, depth } the way in, a = its bearing from the
// middle out to the sea, half its half width; via: the cave that leads in instead. beach: [a0, a1] the bearings of the inner
// beach (the rim's foot is sand there, up to the crest).
const SHELL = CAVE_BY['shell-passage'];
const PALE_R = 26, PALE_AT = worldOf(SHELL, SHELL.len + PALE_R + 0.5, 0, { x: 0, z: 0 });
export const LAGOONS = [
  { id: 'pale-basin', name: 'Pale basin', isle: 'atoll', via: 'shell-passage',
    x: PALE_AT.x, z: PALE_AT.z, R: PALE_R, rim: 12, rimH: 2.4, edge: -0.6, deep: -2.6, lime: true,
    cut: { a: SHELL.a + Math.PI, half: SHELL.W + 0.6, depth: SHELL.floor, len: 40 }, beach: [SHELL.a + 0.9, SHELL.a + 2.6], grass: 'pale',
    text: 'Row through Shell passage into a basin where white carbonate sand makes the shallows turquoise. Dark patches mark seagrass along the deeper edge.',
    species: 'Green sea turtle (over the grass), bonefish, yellow stingray and queen conch (along the sand).',
    life: [{ ids: ['turtle'], n: 1, kind: 'cruise', r: 0.62, y: -1.3 }, { ids: ['bonefish'], n: 7, kind: 'school', r: 0.35, y: -0.9 },
      { ids: ['Yellow stingray', 'reef-stingray'], n: 2, kind: 'glide', r: 0.5, y: 0.12 }, { ids: ['queenconch'], n: 6, kind: 'sand', r: 0.55, y: 0.05 }],
    coral: 6 },
  { id: 'root-basin', name: 'Root basin', isle: 'mangrove',
    x: 2540, z: 2300, R: 22, rim: 13, rimH: 0.8, edge: -0.95, deep: -2.2, mangroves: true,
    cut: { a: Math.atan2(-240, 200), half: 3.0, depth: -1.45, len: 26 }, beach: null, grass: 'root',
    text: 'Follow the narrow cut behind a screen of red mangroves. Small fish gather among the roots, where larger predators have less room to follow.',
    species: 'Young schoolmaster snapper and great barracuda in the root fringe, checkered puffers on the sand, mangrove upside-down jellyfish resting bell-down in quiet shallows.',
    life: [{ ids: ['Schoolmaster'], n: 8, kind: 'school', r: 0.8, y: -0.6, sc: 0.6 }, { ids: ['barracuda'], n: 1, kind: 'hover', r: 0.78, y: -0.7, sc: 0.7 },
      { ids: ['checkeredpuffer'], n: 3, kind: 'sand', r: 0.4, y: 0.25 }],
    jellies: 14, coral: 0 },
  { id: 'stick-lagoon', name: 'Stick lagoon', isle: 'cays',
    x: 4505, z: -215, R: 24, rim: 13, rimH: 0.8, edge: -0.95, deep: -2.0, mangroves: true,
    cut: { a: Math.atan2(-205, -85), half: 3.0, depth: -1.45, len: 26 }, beach: null, grass: 'stick',
    text: 'A narrow cut behind the inner sandbar leads to a mangrove-fringed lagoon. From the opposite bank you can watch adults bring sticks or food to nests above the water.',
    species: 'Brown pelicans nesting in the outer branches, magnificent frigatebirds displaying above the canopy, yellow-crowned night herons hunting the mud edge, white-crowned pigeons coming and going over the trees.',
    life: [], birds: { pelican: 7, frigate: 4, nightheron: 3, wcpigeon: 8 }, coral: 0 },
];
export const LAGOON_BY = Object.fromEntries(LAGOONS.map((L) => [L.id, L]));

// =============================================================================================
// Pure rules
// =============================================================================================
/** Can this boat be rowed through the lagoon's cut (her room, mangroves.js BOATS, against the cut's width)? */
export function cutFit(L, tier) {
  const N = needOf(tier); if (!N) return { ok: false, text: 'No boat.' };
  if (L.via) return { ok: true, text: '' };   // the cave's own rules (seacaves.js fitOf) decide
  const w = 2 * L.cut.half;
  if (N.room + 2 * LAGOON_TUNING.side > w) return { ok: false, text: `The cut into ${L.name} is ${w.toFixed(1)} m wide and the ${N.name} needs ${N.room.toFixed(1)} m with her oars out. Take the dinghy or the skiff.` };
  if (N.ground > -L.cut.depth - CAVES_TUNING.keel) return { ok: false, text: `The cut into ${L.name} is too shallow for the ${N.name}.` };
  return { ok: true, text: '' };
}
/** Along the cut (from the middle out) and across it. */
function cutLocal(L, x, z) { const dx = x - L.x, dz = z - L.z, sa = Math.sin(L.cut.a), ca = Math.cos(L.cut.a); return [dx * sa + dz * ca, dx * ca - dz * sa]; }
const inBeach = (L, a) => { if (!L.beach) return 0; const d = ((a - (L.beach[0] + L.beach[1]) / 2) % TAU + TAU * 1.5) % TAU - Math.PI, half = (L.beach[1] - L.beach[0]) / 2; return 1 - sm(half * 0.75, half, Math.abs(d)); };
export function lagoonGround(L, x, z, h) {
  if (h == null) return h;
  const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz), outer = L.R + L.rim;
  if (d > outer + L.cut.len + 6) return h;
  const t = (d - L.R) / L.rim, a = Math.atan2(dx, dz), bch = inBeach(L, a);
  const floor = mix(L.deep, L.edge, sm(0.15, 1, d / L.R)) + 0.12 * Math.sin(x * 0.37) * Math.sin(z * 0.41);
  let out;
  if (d > outer + 8) out = h;
  else if (d <= L.R) out = mix(floor, mix(floor, 0.35, sm(0.72, 1, d / L.R)), bch);   // the sand, rising to a beach on its sunny side
  else {
    // the rim: up from the basin's floor to the crest, then down to the sea outside; the island's own land is kept where higher
    const inner = t < 0.3 ? mix(mix(L.edge, 0.35, bch), L.rimH, sm(0, 0.3, t)) : L.rimH;
    const target = t < 0.6 ? inner : mix(L.rimH, -0.7, sm(0.6, 1.0, t));
    out = t < 0.6 ? Math.max(target, Math.min(h, L.rimH + 6)) : mix(Math.max(h, target), h, sm(1.0, 1.0 + 8 / L.rim, t));
  }
  // the way in: a narrow channel cut through the rim
  const [al, ac] = cutLocal(L, x, z);
  if (al > L.R - 6 && al < outer + L.cut.len) {
    const w = (1 - sm(L.cut.half - 0.4, L.cut.half + 1.6, Math.abs(ac))) * sm(L.R - 6, L.R - 2, al) * (1 - sm(outer + L.cut.len - 6, outer + L.cut.len, al));
    if (w > 0) out = mix(out, Math.min(out, L.cut.depth), w);
  }
  return out;
}
const SAND = new THREE.Color('#e9e2c8'), MUD = new THREE.Color('#6f6450'), LIME_C = new THREE.Color('#d9d2bd');
for (const L of LAGOONS) {
  const E = L.R + L.rim + 10, B = [L.x - E, L.z - E, L.x + E, L.z + E];
  // the cut reaches further out than the rim
  const cx = L.x + Math.sin(L.cut.a) * (L.R + L.rim + L.cut.len), cz = L.z + Math.cos(L.cut.a) * (L.R + L.rim + L.cut.len);
  B[0] = Math.min(B[0], cx - 6); B[1] = Math.min(B[1], cz - 6); B[2] = Math.max(B[2], cx + 6); B[3] = Math.max(B[3], cz + 6);
  addGroundMod((x, z, h) => lagoonGround(L, x, z, h), {
    box: B,
    paint: (x, z, h, ny, out) => {
      const d = Math.hypot(x - L.x, z - L.z);
      if (d < L.R + 1) out.lerp(SAND, 0.8);                                    // white carbonate sand
      else if (d < L.R + L.rim * 0.7) out.lerp(L.lime ? LIME_C : L.mangroves ? MUD : SAND, L.lime && h > 1.2 ? 0.55 : 0.7);
    },
  });
  if (L.mangroves) MANGROVE_STANDS.push({ id: 'lagoon-' + L.id, x: L.x, z: L.z, r: L.R + L.rim + 3, n: 70 });
}

// ---- the birds of Stick lagoon: nests in the outer branches, frigatebirds over the canopy, herons on the mud, pigeons over the trees
ISLAND_HOOKS.push((Bc, I) => {
  for (const L of LAGOONS) {
    if (!L.birds || L.isle !== I.id) continue;
    const g = (x, z) => Bc.world.groundAt(x, z), ring = (k, n, r, dy) => { const a = L.cut.a + 0.6 + k / n * (TAU - 1.2), x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; return { x, y: Math.max(0.3, g(x, z)) + dy, z, yaw: a + Math.PI }; };
    const B = L.birds, rOut = L.R + L.rim * 0.55;
    if (B.pelican) Bc.colony('pelican', Array.from({ length: B.pelican }, (_, k) => ring(k, B.pelican, rOut, 4.3)), { chick: 0.5, shy: 14, restless: 1 / 150, orbit: { x: L.x, z: L.z, r: L.R + 20, y: 16, dy: 4 } });
    if (B.frigate) Bc.airFlock('frigate', B.frigate, { orbit: { x: L.x, z: L.z, r: L.R + 8, y: 22, dy: 5 }, speed: 7, spread: 9, shy: 0 });
    if (B.nightheron) Bc.perchers('nightheron', Array.from({ length: B.nightheron * 3 }, (_, k) => ring(k, B.nightheron * 3, L.R + 1.2, 0.02)), B.nightheron, { shy: 10, call: 'quok', callEvery: 40, orbit: { x: L.x, z: L.z, r: L.R, y: 6, dy: 2 } });
    if (B.wcpigeon) Bc.airFlock('wcpigeon', B.wcpigeon, { orbit: { x: L.x, z: L.z, r: L.R + 30, y: 12, dy: 3 }, perches: Array.from({ length: 12 }, (_, k) => ring(k, 12, rOut, 4.8)), speed: 13, spread: 5, shy: 12, call: 'coo', callEvery: 20, perchT: [40, 90], flyT: [10, 20] });
  }
});

// =============================================================================================
// The game side
// =============================================================================================
let JELLY_GEO = null;
/** The mangrove upside-down jellyfish: a bell lying dome-down on the sand, frilled arms up toward the light. */
function jellyGeo() {
  if (JELLY_GEO) return JELLY_GEO;
  const b = new PP.Batch(), bell = PP.sphG(), lump = new THREE.IcosahedronGeometry(0.5, 0);
  b.add(bell, 0, 0.03, 0, { sx: 0.26, sy: 0.07, sz: 0.26, color: '#c8b98a', jitter: 0.08 });
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; b.add(lump, Math.sin(a) * 0.08, 0.08, Math.cos(a) * 0.08, { sx: 0.07, sy: 0.05, sz: 0.07, color: k % 2 ? '#6f8a5c' : '#8fa6c9', jitter: 0.15 }); }
  b.add(lump, 0, 0.1, 0, { sx: 0.08, sy: 0.05, sz: 0.08, color: '#5f7a4e' });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setIndex(b.idx);
  JELLY_GEO = g; return g;
}
let GRASS_GEO = null;
function grassGeo() {   // eight blades, lying over a little, in the space of the old crossed cards
  if (GRASS_GEO) return GRASS_GEO;
  const pos = [], nor = [], col = [], idx = [];
  for (let k = 0; k < 8; k++) {
    const a = k * 2.4, d = 0.05 + 0.024 * k, h = 0.36 + 0.19 * ((k * 5) % 8) / 7, o = 0.1 + 0.03 * (k % 4), x = Math.sin(a) * d, z = Math.cos(a) * d, f = a * 1.7, sx = Math.cos(f) * 0.034, sz = -Math.sin(f) * 0.034, i = pos.length / 3;
    pos.push(x - sx, -0.02, z - sz, x + sx, -0.02, z + sz, x + Math.sin(a) * o, h, z + Math.cos(a) * o);
    for (let q = 0; q < 3; q++) nor.push(Math.sin(f) * 0.6, 0.8, Math.cos(f) * 0.6);
    col.push(0.2, 0.32, 0.16, 0.2, 0.32, 0.16, 0.44, 0.54, 0.24); idx.push(i, i + 1, i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  GRASS_GEO = g; return g;
}
let MATS = null;
const mats = () => MATS || (MATS = { grass: makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'lagoon-grass' }), jelly: makeToonMaterial({ vertexColors: true, key: 'lagoon-jelly' }) });

export function createLagoons({ scene, world, state, player = null, boat = null, yard = null, ui = null, caves = null } = {}) {
  const root = new THREE.Group(); root.name = 'lagoons'; scene.add(root);
  const K = LAGOON_TUNING, findFns = [];
  const isFound = (L) => !!(state.g.found && state.g.found['place:lagoon-' + L.id]);
  const toast = (title, sub = '', warn = false) => { if (ui && ui.toast) ui.toast(title, sub, warn); else if (player && player.say) player.say(sub ? `${title}. ${sub}` : title, 0); };
  const tierNow = () => { const y = yard && yard.shown ? yard.shown.tier : state.g.yard ? state.g.yard.tier : 0; return Number.isFinite(y) ? y : 0; };
  const E = LAGOONS.map((L) => ({ L, st: 'far', group: null, life: [], jelly: null, said: 0 }));
  const G = (x, z) => world.groundAt(x, z);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

  function build(X) {
    const L = X.L, group = new THREE.Group(); group.name = 'lagoon-' + L.id;
    let seed = L.x * 7 + L.z * 13; const rnd = () => { seed = (seed * 16807 + 11) % 2147483647; return (seed & 0xffff) / 65536; };
    // seagrass: dark patches along the deeper edge
    const nG = K.grass[L.grass] || 0;
    if (nG) {
      const im = new THREE.InstancedMesh(grassGeo(), mats().grass, nG); im.name = 'lagoon-grass-' + L.id; let k = 0;
      for (let tries = 0; tries < nG * 8 && k < nG; tries++) {
        const pa = Math.floor(rnd() * 7) / 7 * TAU + L.cut.a + 0.4, a = pa + (rnd() - 0.5) * 0.5, r = L.R * (0.45 + rnd() * 0.35), x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, y = G(x, z);
        if (y > -0.6) continue;
        _e.set(0, rnd() * TAU, 0); _q.setFromEuler(_e); _m.compose(_p.set(x, y - 0.02, z), _q, _s.setScalar(0.7 + rnd() * 0.7)); im.setMatrixAt(k++, _m);
      }
      im.count = k; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); group.add(im);
    }
    // coral heads in Pale basin
    if (L.coral) {
      const b = new PP.Batch();
      for (let i = 0; i < L.coral; i++) { const a = i / L.coral * TAU + 0.7, r = L.R * (0.25 + 0.4 * ((i * 0.618) % 1)), x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; PP.coral(b, x, G(x, z), z, 0.8 + rnd() * 0.5, rnd); }
      const m = b.mesh(); m.name = 'lagoon-coral-' + L.id; group.add(m);
    }
    // animals
    for (const A of L.life) {
      const sp = speciesFor(A.ids); if (!sp) continue;
      const mesh = buildSpeciesMesh(sp, A.n); mesh.castShadow = false; mesh.name = 'lagoon-life-' + sp.id; group.add(mesh);
      const sw = mesh.geometry.getAttribute('aSwim'), items = [];
      for (let i = 0; i < A.n; i++) { const ph = i / A.n * TAU + rnd() * 0.4, a = ph, r = L.R * A.r * (0.85 + rnd() * 0.3), x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; items.push({ ph, r, x, z, y: A.kind === 'sand' || A.kind === 'glide' ? G(x, z) + A.y : A.y, sc: (A.sc ?? 1) * (0.85 + rnd() * 0.3) }); sw.array[i * 2 + 1] = A.kind === 'sand' ? 0.1 : 1; }
      X.life.push({ A, mesh, items, sw });
    }
    if (L.jellies) {
      const im = new THREE.InstancedMesh(jellyGeo(), mats().jelly, L.jellies); im.name = 'lagoon-jellies-' + L.id; const items = [];
      for (let i = 0; i < L.jellies; i++) { const a = rnd() * TAU, r = L.R * (0.2 + rnd() * 0.6), x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; items.push({ x, y: G(x, z), z, ph: rnd() * TAU, s: 0.8 + rnd() * 0.6 }); }
      group.add(im); X.jelly = { im, items };
    }
    root.add(group); X.group = group; X.st = 'live';
  }
  function dispose(X) {
    if (X.group) { root.remove(X.group); X.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh && o.geometry !== GRASS_GEO && o.geometry !== JELLY_GEO) o.geometry.dispose(); }); }
    X.group = null; X.st = 'far'; X.life = []; X.jelly = null;
  }
  function animate(X, t) {
    const L = X.L;
    for (const Lf of X.life) {
      const { A, mesh, items, sw } = Lf;
      for (let i = 0; i < items.length; i++) {
        const it = items[i]; let x = it.x, y = it.y, z = it.z, yaw = it.ph;
        if (A.kind === 'school' || A.kind === 'cruise') { const w = A.kind === 'cruise' ? 0.05 : 0.12, a = it.ph + t * w; x = L.x + Math.sin(a) * it.r; z = L.z + Math.cos(a) * it.r; yaw = a + Math.PI / 2; y = it.y + Math.sin(t * 0.5 + it.ph) * 0.12; }
        else if (A.kind === 'glide') { const a = it.ph + t * 0.03; x = L.x + Math.sin(a) * it.r; z = L.z + Math.cos(a) * it.r; yaw = a + Math.PI / 2; y = G(x, z) + A.y; }
        else if (A.kind === 'hover') { x += Math.sin(t * 0.2 + it.ph) * 0.5; yaw = it.ph + Math.sin(t * 0.1) * 0.3; }
        _e.set(0, yaw, 0, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.setScalar(it.sc)); mesh.setMatrixAt(i, _m);
        sw.array[i * 2] = it.ph + t * (A.kind === 'sand' ? 0.5 : 2.5);
      }
      mesh.instanceMatrix.needsUpdate = true; sw.needsUpdate = true;
    }
    if (X.jelly) {   // the bell pulses slowly, lying on the sand
      const { im, items } = X.jelly;
      for (let i = 0; i < items.length; i++) { const it = items[i], k = 1 + 0.12 * Math.sin(t * 1.6 + it.ph); _e.set(0, it.ph, 0); _q.setFromEuler(_e); _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.s * k, it.s * (2 - k), it.s * k)); im.setMatrixAt(i, _m); }
      im.instanceMatrix.needsUpdate = true;
    }
  }
  let toldT = -99;
  const api = {
    lagoons: E,
    places: LAGOONS.map((L) => ({ id: 'lagoon-' + L.id, name: L.name, kind: 'lagoon', x: L.x, z: L.z, get found() { return isFound(L); } })),
    onFind(fn) { findFns.push(fn); },
    buildNow(id) { for (const X of E) if ((!id || X.L.id === id) && X.st !== 'live') build(X); },
    boatGround(x, z) {
      for (const X of E) {
        const L = X.L; if (L.via) continue;
        const dx = x - L.x, dz = z - L.z; if (dx * dx + dz * dz > (L.R + L.rim + L.cut.len + 4) ** 2) continue;
        const [al, ac] = cutLocal(L, x, z);
        // the outer mouth of the cut: a boat too wide for it stops here (with the reason, update)
        if (Math.abs(ac) < L.cut.half + 1 && al > L.R + L.rim - 2 && al < L.R + L.rim + L.cut.len && !X.boatIn && !cutFit(L, tierNow()).ok) return 1;
      }
      return null;
    },
    update(dt, t, focus) {
      const atHelm = !player || player.mode === 'helm' || player.mode === 'crew', fp = atHelm && boat ? boat.position : (player ? player.position : focus);
      for (const X of E) {
        const L = X.L, d = Math.hypot(focus.x - L.x, focus.z - L.z);
        if (X.st === 'far' && d < K.show) { try { build(X); } catch (e) { console.error(`${L.name}: the lagoon could not be dressed:`, e); X.st = 'failed'; } }
        else if (X.st === 'live' && d > K.drop) dispose(X);
        if (boat) { const q = Math.hypot(boat.position.x - L.x, boat.position.z - L.z); X.boatIn = q < L.R + L.rim - 1; }
        if (X.st === 'live' && d < 200) animate(X, t);
        // found: the first time you are in the basin
        const q = Math.hypot(fp.x - L.x, fp.z - L.z);
        if (q < L.R - 2) {
          if (!isFound(L)) {
            if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {};
            state.g.found['place:lagoon-' + L.id] = state.g.day || 1; state.save && state.save();
            toast(`You found ${L.name}`, `${L.text} ${L.species}`);
            for (const fn of findFns) { try { fn(api.places.find((p) => p.id === 'lagoon-' + L.id)); } catch (e) { console.error(e); } }
            X.said = t;
          }
        }
        // a boat too wide for the cut, heading into it: say why
        if (!L.via && boat && atHelm && !X.boatIn && t - toldT > 9) {
          const ax = boat.position.x + Math.sin(boat.heading) * 10, az = boat.position.z + Math.cos(boat.heading) * 10, [al, ac] = cutLocal(L, ax, az);
          if (Math.abs(ac) < L.cut.half + 2 && al > L.R + L.rim - 2 && al < L.R + L.rim + L.cut.len) { const f = cutFit(L, tierNow()); if (!f.ok) { toldT = t; toast(f.text.split('. ')[0], f.text.split('. ').slice(1).join('. '), true); } }
        }
      }
    },
  };
  // the journal: rows on the caves page (seacaves.js)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (caves && caves.pageRows) caves.pageRows.push(() => LAGOONS.map((L) => ({ found: isFound(L), html: isFound(L) ? `<h4>${esc(L.name)}</h4><p>${esc(L.text)}</p><p>${esc(L.species)}</p>` : '<h4>A hidden lagoon not yet found</h4>' })));
  return api;
}
