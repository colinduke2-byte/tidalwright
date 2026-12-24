// Tidewright sea landmarks (Phase 4, agent J): hand-made places out on the open sea between the islands, so that on any
// voyage there is something in sight or close by within a few minutes.
//
//   withLandmarks()                      call BEFORE createWorld: adds the banks, shoals, the blue hole and the whirlpool
//                                        funnel to the seabed through terrain.addGroundMod (groundAt and the tiles include them)
//   createLandmarks({ scene, world, state, player, ocean, camera, boat }) -> api
//     api.update(dt, t, focus)           streams places near the focus (built over frames, disposed when far) and keeps the
//                                        cheap far versions of the surface landmarks visible a few km off
//     api.places                         [{ id, name, x, z, kind, surface, note, found, rumoured, hint }] for the journal and map
//     api.mapPlaces()                    places for map.js: found ones by name, rumoured ones as "Rumoured: ..."
//     api.lifeSpots()                    where animals gather (pelagic.js reads it): [{ id, x, y, z, r, life: {...} }]
//     api.collide(p, r) -> bool          push a sphere out of landmark rock and props (chain into player.collide)
//     api.solidAt(x, y, z) -> bool       for the camera (chain into cam.solidAt)
//     api.boatGround(x, z) -> number|null  rock and floating things the boat must not sail through (chain into the boat's groundAt)
//     api.onFind(fn), api.isFound(id), api.buildNow(x, z, r), api.stats, api.darkness
//
// Story: each place has a short plain story shown when found and kept in the journal. Some underwater places are only
// rumoured: on charts bought at the market (charts.js `rumours`) or in notes found at other landmarks. Found places and
// pickups are saved in state.g.found ('lm:<id>' and the pickup ids), like discoveries.js.
// Cost: one or two draw calls per built place (P.Batch merges every prop), one per far version; nothing per frame allocates.
import { cutFlat, cutMesh } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import { audio } from './audio.js';
import { SHARED, makeToonMaterial } from './shared.js';
import * as TERRAIN from './terrain.js';
import { CHARTS } from './charts.js';
import { meshSDF, pushOut, noise3, fbm3, sdSphere, sdCapsule, sdBox, sdEllipsoid, smin, ssub, rockMaterial } from './poi-sdf.js';
import * as P from './poi-props.js';
import { seaPlaces, seaShapes } from './opensea-places.js';   // what stands in the open water between the islands: streamed here, but quiet
import { SEA } from './sealevel.js';   // the tide
import { traceLines, swashMesh, runToEnd } from './shore.js';
import { resample } from './islands/common.js';
import { kbd } from './controls-settings.js';   // hints show the player's chosen key
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const fbm2 = (x, z) => (TERRAIN.fbm ? TERRAIN.fbm(x, z, 2) : 0);

// Treasure (bag items; prices in catch.js LOOT_PRICES as 'loot-<key>').
export const LOOT = {
  ventore:    { name: 'Chimney ore', weight: 1.4, length: 0.22 },
  ambergris:  { name: 'Ambergris', weight: 0.9, length: 0.2 },
  seaglass:   { name: 'Sea glass', weight: 0.05, length: 0.04 },
  blackpearl: { name: 'Black pearl', weight: 0.01, length: 0.012 },
  giantpearl: { name: 'Giant pearl', weight: 0.08, length: 0.04 },
  compass:    { name: 'Brass compass', weight: 0.5, length: 0.12 },
  goblet:     { name: 'Silver goblet', weight: 0.4, length: 0.18 },
  obsidian:   { name: 'Ember glass', weight: 0.6, length: 0.15 },
};

export const NOTES = {
  'lm-log': { title: 'The keeper\'s log', text: 'Kestrel Light, last page. The bank is going and the second landing is under water at high tide. Two kilometres west of Driftwood Key the sea is pale green in a ring with a black eye in the middle. The fishermen call it the Blue Hole and will not anchor near it. I rowed over once and could not see the bottom.' },
  'lm-bottle': { title: 'A note in the Drifter\'s net', text: 'If anyone finds this: the giant clams are on a sandbank a little over a kilometre north of the Mareth bell, bearing a touch east. Some are bigger than a man. I took one pearl and left the rest. Do the same. R.' },
};

// The places. x, z: centre; findR: how close to count as found (surface places from the boat, underwater ones in the water);
// life: what gathers there (pelagic.js); rumour: { chart } or { note } that marks it on the map before it is found.
export const LANDMARKS = [
  { id: 'needle', name: 'The Needle', kind: 'stack', surface: true, x: -2700, z: -1150, findR: 220,
    note: 'A lone pillar of rock 50 m out of deep water, white with the droppings of thousands of boobies. There is nowhere to land.',
    life: { colony: 34, bait: 1, birds: 4 } },
  { id: 'lighthouse', name: 'Kestrel Light', kind: 'lighthouse', surface: true, x: -150, z: 3300, findR: 240,
    note: 'A lighthouse built on a sandbank the sea took back. It leans now, and the water comes up inside to the second landing.',
    life: { bait: 1, turtles: 1, birds: 3 } },
  { id: 'buoy', name: 'Mareth bell buoy', kind: 'buoy', surface: true, x: 900, z: 2050, findR: 140,
    note: 'A rusty bell buoy over the Mareth Bank, where the sea floor rises from 55 m to 13. You hear the bell before you see it. Plankton gathers on the bank, and so does a whale shark.',
    life: { whaleshark: 1, bait: 1, jelly: 6 } },
  { id: 'raft', name: 'The Drifter', kind: 'raft', surface: true, x: 2900, z: 900, findR: 90,
    note: 'Logs and old net bound together by the sea, carried round in a slow circle by the currents. Fish shelter under anything that floats, and the big fish follow them.',
    life: { mahi: 6, bait: 1, perched: 5 } },
  { id: 'breaker', name: 'White Horses', kind: 'reef', surface: true, x: 300, z: -2300, findR: 260,
    note: 'A reef that breaks the surface in open water. A brig ran onto it at night long ago and threw her guns over the side to float free. They are still down there.',
    life: { bait: 1, birds: 6, turtles: 1 }, rumour: { chart: 'wrecks', text: 'Surf in open water, west of the wreck field' } },
  { id: 'steam', name: 'Smoke Water', kind: 'steam', surface: true, x: -3800, z: 200, findR: 280,
    note: 'Steam rises off the sea here. Hot springs bubble up through a shallow bank: the same fire that built Emberpeak. Fish like the warm water.',
    life: { bait: 2, birds: 4 }, rumour: { chart: 'kelp', text: 'Steam on the sea between the kelp and Emberpeak' } },
  { id: 'whirlpool', name: 'The Turning', kind: 'whirlpool', surface: true, x: -1700, z: 700, findR: 160,
    note: 'Where the tide pours over a bank it drains into a hole, and the sea turns in a slow circle. It pulls at boats and swimmers. Lost things end up at the bottom.',
    life: { birds: 3 }, rumour: { chart: 'volcano', text: 'A place east of Emberpeak where the sea turns' } },
  { id: 'crown', name: 'The Crown', kind: 'seamount', surface: false, x: 1600, z: 4100, findR: 90,
    note: 'A sea mountain that rises from 60 m to within a few metres of the surface. Currents bring food up its sides: mantas queue at a cleaning station on top, and reef sharks patrol the crown.',
    life: { sharks: 4, mantas: 3, jacks: 14, bait: 2, birds: 8, station: 1 }, rumour: { chart: 'mangrove', text: 'A sea mountain south of the mangroves, where birds dive' } },
  { id: 'bluehole', name: 'The Blue Hole', kind: 'bluehole', surface: false, x: -1900, z: -500, findR: 45,
    note: 'A round hole in a shallow bank, so deep the water turns from turquoise to black. The rim glows faintly, the bottom is cold and dark. There is a ledge at 38 m; below it, nothing anyone has seen.',
    life: { bait: 1, jelly: 8, turtles: 1 }, rumour: { note: 'lm-log', text: 'A pale ring with a black eye, two kilometres west of Driftwood Key' } },
  { id: 'fall', name: 'The Whale Fall', kind: 'whalefall', surface: false, x: 3800, z: 1700, findR: 40,
    note: 'A whale died and sank onto this sandbank. Its bones feed a whole town of small things that live on nothing else: worms, crabs, hagfish. Birds rest on the water above.',
    life: { bait: 1, resting: 9, grouper: 1 }, rumour: { chart: 'cays', text: 'Bones on a sandbank south of the cays' } },
  { id: 'fans', name: 'The Fan Garden', kind: 'fans', surface: false, x: -3300, z: -2900, findR: 45,
    note: 'Sea fans as tall as a person grow on this ledge, all turned the same way to catch the current. Turtles sleep among them.',
    life: { turtles: 2, bait: 1, jelly: 4 }, rumour: { chart: 'cliffs', text: 'A garden of sea fans south-west of Gullhaven' } },
  { id: 'vents', name: 'The Chimneys', kind: 'vents', surface: false, x: -1600, z: 5750, findR: 45, findDepth: 22,
    note: 'On the lip of the trench, black water pours out of stone chimneys the vents built themselves. The water shimmers with heat, and white crabs and red-plumed tube worms crowd the chimney feet.',
    life: { jelly: 5 }, rumour: { chart: 'trench', text: 'Smoke under the sea at the edge of the trench, west of Whalebone' } },
  { id: 'clams', name: 'The Clam Bank', kind: 'clams', surface: false, x: 1500, z: 1000, findR: 40,
    note: 'A sandbank of giant clams, some older than any town on the islands. Look, but leave them be.',
    life: { bait: 1, turtles: 1 }, rumour: { note: 'lm-bottle', text: 'Giant clams north of the Mareth bell' } },
];
const BY_ID = Object.fromEntries(LANDMARKS.map((L) => [L.id, L]));

// ---------------------------------------------------------------------------------------------------------------------
// Seabed: banks and holes, pure functions of position (terrain.addGroundMod)
// ---------------------------------------------------------------------------------------------------------------------
// blob: an elliptical patch that raises (or with cut: lowers) the floor toward `top`, flat inside `inner` of its radius.
function blob(o) {
  const rz = o.rz ?? o.rx, c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0), inner = o.inner ?? 0.3, ns = o.ns ?? 0.03, rough = o.rough || 0;
  return { x: o.x, z: o.z, reach: Math.max(o.rx, rz), f(x, z, h) {
    const dx = x - o.x, dz = z - o.z, u = (dx * c + dz * s) / o.rx, v = (-dx * s + dz * c) / rz, q = u * u + v * v;
    if (q >= 1) return h;
    const w = sstep(1, inner, Math.sqrt(q)), t = o.top + (rough ? rough * fbm2(x * ns + 11.3, z * ns - 4.7) : 0);
    if (o.cut) return t < h ? h + (t - h) * w : h;
    return t > h ? h + (t - h) * w : h;
  } };
}
const at = (L, ox, oz) => ({ x: L.x + ox, z: L.z + oz });
// the blue hole: the rim at r0 cut down to the ledge by r1, then the shaft from r2 to the floor by r3
const HOLE = { r0: 34, r1: 29, ledge: -38, r2: 22, r3: 18.5, floor: -96 };
const STEAM_VENTS = [[0, 0], [22, -14], [-18, 20], [9, 31]];
const CROWN_PINS = [[20, -10, -4.5], [-26, 18, -5.5], [8, 34, -6], [-12, -30, -5]];
const SHAPES = [];
{
  const B = BY_ID;
  SHAPES.push(blob({ ...B.needle, rx: 240, top: -20, inner: 0.1, rough: 3 }));
  SHAPES.push(blob({ ...B.lighthouse, rx: 260, top: -4.6, inner: 0.16, rough: 1.2, ns: 0.02 }));
  SHAPES.push(blob({ ...B.buoy, rx: 210, top: -13, inner: 0.12, rough: 1.5 }));
  SHAPES.push(blob({ ...B.breaker, rx: 250, rz: 140, rot: 0.5, top: -9, inner: 0.25, rough: 2 }));
  SHAPES.push(blob({ ...B.breaker, rx: 80, rz: 10, rot: 0.5, top: 0.9, inner: 0.35, rough: 1.3, ns: 0.07 }));
  SHAPES.push(blob({ ...B.steam, rx: 280, top: -6, inner: 0.18, rough: 1.5 }));
  for (const [ox, oz] of STEAM_VENTS) SHAPES.push(blob({ ...at(B.steam, ox, oz), rx: 7, top: -8.5, inner: 0.2, cut: true }));
  SHAPES.push(blob({ ...B.whirlpool, rx: 300, top: -14, inner: 0.3, rough: 1.5 }));
  SHAPES.push(blob({ ...B.whirlpool, rx: 48, top: -36, inner: 0.15, cut: true }));
  SHAPES.push(blob({ ...B.crown, rx: 520, top: -10, inner: 0.12, rough: 2.5, ns: 0.015 }));
  for (const [ox, oz, t] of CROWN_PINS) SHAPES.push(blob({ ...at(B.crown, ox, oz), rx: 16, top: t, inner: 0.2, rough: 0.8, ns: 0.2 }));
  SHAPES.push(blob({ ...B.bluehole, rx: 260, top: -6, inner: 0.25, rough: 1 }));
  SHAPES.push(blob({ ...B.bluehole, rx: HOLE.r0, top: HOLE.ledge, inner: HOLE.r1 / HOLE.r0, cut: true }));
  SHAPES.push(blob({ ...B.bluehole, rx: HOLE.r2, top: HOLE.floor, inner: HOLE.r3 / HOLE.r2, cut: true }));
  SHAPES.push(blob({ ...B.fall, rx: 280, top: -27, inner: 0.15, rough: 1 }));
  SHAPES.push(blob({ ...B.fans, rx: 260, rz: 180, rot: 1.1, top: -13, inner: 0.25, rough: 2 }));
  SHAPES.push(blob({ ...B.vents, rx: 110, top: -40, inner: 0.3, rough: 2 }));
  SHAPES.push(blob({ ...B.clams, rx: 220, top: -9, inner: 0.2, rough: 0.8 }));
}
SHAPES.push(...seaShapes(blob));
function groundMod(x, z, h) {
  for (let i = 0; i < SHAPES.length; i++) { const S = SHAPES[i]; if (Math.abs(x - S.x) < S.reach && Math.abs(z - S.z) < S.reach) h = S.f(x, z, h); }
  return h;
}
// charts sold at the market mark the rumoured landmarks (charts.js chartBlurb mentions it)
for (const L of LANDMARKS) if (L.rumour && L.rumour.chart) { const c = CHARTS.find((q) => q.id === L.rumour.chart); if (c) c.rumours = (c.rumours || 0) + 1; }
let installed = false;
/** Add the landmark banks to the seabed. Call once before createWorld (idempotent). */
export function withLandmarks() {
  if (installed) return true;
  if (typeof TERRAIN.addGroundMod !== 'function') { console.info('Landmarks: terrain.addGroundMod is missing; the banks under the landmarks are skipped.'); return false; }
  for (const S of SHAPES) TERRAIN.addGroundMod(S.f, { box: [S.x - S.reach, S.z - S.reach, S.x + S.reach, S.z + S.reach] });   // one mod per bank, so terrain.js can box-reject
  installed = true; return true;
}
export { groundMod as landmarkGround };

// ---------------------------------------------------------------------------------------------------------------------
// Shared bits: colours, rods, perched birds, soft particles, sea fans
// ---------------------------------------------------------------------------------------------------------------------
const _c1 = new THREE.Color();
function setMix(out, a, b, t) { _c1.copy(P.C(a)).lerp(P.C(b), clamp(t, 0, 1)); out[0] = _c1.r; out[1] = _c1.g; out[2] = _c1.b; }
function floorBelow(solid, x, y, z, fallback, step = 0.15) {
  for (let k = 0; k < 400; k++) { if (solid(x, y - k * step, z) < 0.02) return y - k * step; }
  return fallback;
}
/** A cylinder (or any unit template) from point a to point b. */
function rod(b, ax, ay, az, bx, by, bz, r, color, geo = P.cylG(), jitter = 0.08) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz);
  b.add(geo, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, { ry: Math.atan2(dx, dz), rx: Math.atan2(Math.hypot(dx, dz), dy), order: 'YXZ', sx: r * 2, sy: L, sz: r * 2, color, jitter });
}
const ICO = new THREE.IcosahedronGeometry(0.5, 0), OCT = new THREE.OctahedronGeometry(0.5, 0), CONE5 = new THREE.ConeGeometry(0.5, 1, 5), CONE3 = new THREE.ConeGeometry(0.5, 1, 3, 1, true);
/** A sitting seabird (booby or tern): white body, dark folded wings and tail, yellow bill. 41 triangles. */
function perchedBird(b, x, y, z, ry, s = 1, back = '#4a4a4c') {
  const fx = Math.sin(ry), fz = Math.cos(ry);
  b.add(ICO, x, y + 0.16 * s, z, { ry, sx: 0.26 * s, sy: 0.24 * s, sz: 0.46 * s, color: '#f1efe8', jitter: 0.04 });
  b.add(OCT, x - fx * 0.1 * s, y + 0.23 * s, z - fz * 0.1 * s, { ry, rx: -0.12, order: 'YXZ', sx: 0.28 * s, sy: 0.13 * s, sz: 0.56 * s, color: back, jitter: 0.05 });
  b.add(OCT, x + fx * 0.2 * s, y + 0.34 * s, z + fz * 0.2 * s, { ry, sx: 0.16 * s, sy: 0.2 * s, sz: 0.18 * s, color: '#f4f2ec', jitter: 0.03 });
  b.add(CONE3, x + fx * 0.32 * s, y + 0.34 * s, z + fz * 0.32 * s, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.06 * s, sy: 0.15 * s, sz: 0.06 * s, color: '#d9b24a', jitter: 0 });
}
// Broken stone: boxes knocked out of true, flat shaded (12 triangles). One shape is a slab, one a cube, one a wedge.
const BLOCKS = [[0.16, 7], [0.2, 19], [0.3, 43]].map(([k, seed]) => {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), p = g.attributes.position, rng = mulberry(seed), off = new Map();
  for (let i = 0; i < p.count; i++) { const q = [p.getX(i), p.getY(i), p.getZ(i)], key = q.join(); let o = off.get(key); if (!o) off.set(key, (o = [0, 1, 2].map(() => -k * rng()))); p.setXYZ(i, q[0] * (1 + 2 * o[0] * 0.8), q[1] * (1 + 2 * o[1] * 0.8), q[2] * (1 + 2 * o[2] * 0.8)); }
  g.computeVertexNormals(); return g;
});
/** One block of bedded rock lying at (x, y, z): the block and, on the bigger ones, the paler bed still fixed to its top. */
function bedBlock(b, x, y, z, sx, sy, sz, ry, rx, rng, color, bed = null) {
  b.add(BLOCKS[(rng() * 3) | 0], x, y, z, { ry, rx, order: 'YXZ', sx, sy, sz, color, jitter: 0.1 });
  if (bed) b.add(BLOCKS[0], x + Math.sin(ry) * Math.sin(rx) * sy * 0.55, y + Math.cos(rx) * sy * 0.55, z + Math.cos(ry) * Math.sin(rx) * sy * 0.55, { ry: ry + 0.12, rx, order: 'YXZ', sx: sx * 0.86, sy: sy * 0.34, sz: sz * 0.8, color: bed, jitter: 0.08 });
}
/** A tuft of salt-hardy green (purslane, rush) that holds on in a crack. */
function tuft(b, x, y, z, s, rng, color = '#7f9648') {
  for (let k = 0; k < 4; k++) { const a = rng() * TAU, l = 0.25 + rng() * 0.45; b.add(CONE3, x + Math.sin(a) * 0.16 * s, y + 0.2 * s, z + Math.cos(a) * 0.16 * s, { rx: Math.cos(a) * l, rz: -Math.sin(a) * l, sx: 0.2 * s, sy: (0.45 + rng() * 0.4) * s, sz: 0.2 * s, color, jitter: 0.2 }); }
}
function setGlow(mesh, k) { const a = mesh.geometry.getAttribute('aGlow'); if (a) { a.array.fill(k); a.needsUpdate = true; } return mesh; }

// Soft camera-facing particles (steam, smoke, spray, bubbles, swirling sand), animated entirely in the shader.
// emit: flat [x, y, z, ...] origins; each particle loops: rise `rise` m over `life` s, spreading `spread`, drifting `drift`.
const PART_VS = `
attribute vec3 aOrigin; attribute vec2 aSeed;
uniform float uTime, uLife, uRise, uS0, uS1, uSpread, uSwirl, uAlpha; uniform vec2 uDrift, uFade;
varying vec2 vUv; varying float vA;
void main() {
  float life = fract(uTime / uLife + aSeed.x);
  float ang = aSeed.y * 6.2832 + uSwirl * (uTime / uLife + aSeed.x);
  float rad = uSpread * (0.25 + life) * (0.45 + 0.55 * fract(aSeed.y * 7.13));
  vec3 p = aOrigin + vec3(cos(ang) * rad, uRise * life, sin(ang) * rad) + vec3(uDrift.x, 0.0, uDrift.y) * life * life;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * mix(uS0, uS1, life) * (0.75 + 0.5 * fract(aSeed.y * 3.7));
  vA = uAlpha * smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.55, 1.0, life)) * (1.0 - smoothstep(uFade.x, uFade.y, -mv.z));
  vUv = position.xy + 0.5;
  gl_Position = projectionMatrix * mv;
}`;
const PART_FS = `
uniform vec3 uCol; uniform float uAdd; varying vec2 vUv; varying float vA;
void main() { float d = length(vUv - 0.5) * 2.0; float a = (1.0 - smoothstep(0.25, 1.0, d)) * vA; if (a < 0.003) discard;
  gl_FragColor = uAdd > 0.5 ? vec4(uCol * a, 1.0) : vec4(uCol, a); }`;
function particles(emit, perEmit, o) {
  const n = (emit.length / 3) * perEmit, base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.getAttribute('position'));
  const org = new Float32Array(n * 3), seed = new Float32Array(n * 2), rng = mulberry(o.seed ?? 7);
  for (let i = 0; i < n; i++) { const e = (i % (emit.length / 3)) * 3; org[i * 3] = emit[e]; org[i * 3 + 1] = emit[e + 1]; org[i * 3 + 2] = emit[e + 2]; seed[i * 2] = rng(); seed[i * 2 + 1] = rng(); }
  g.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(org, 3)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 2));
  g.instanceCount = n;
  const add = !!o.additive;
  const m = new THREE.ShaderMaterial({ vertexShader: PART_VS, fragmentShader: PART_FS, transparent: true, depthWrite: false, fog: false,
    blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uTime: { value: 0 }, uLife: { value: o.life ?? 8 }, uRise: { value: o.rise ?? 10 }, uS0: { value: o.size?.[0] ?? 1 }, uS1: { value: o.size?.[1] ?? 3 },
      uSpread: { value: o.spread ?? 2 }, uSwirl: { value: o.swirl ?? 0 }, uAlpha: { value: o.alpha ?? 0.5 }, uDrift: { value: new THREE.Vector2(o.drift?.[0] ?? 0, o.drift?.[1] ?? 0) },
      uFade: { value: new THREE.Vector2(o.fade?.[0] ?? 200, o.fade?.[1] ?? 400) }, uCol: { value: new THREE.Color(o.color ?? '#ffffff') }, uAdd: { value: add ? 1 : 0 } } });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = o.order ?? 7; mesh.name = o.name || 'lm-particles';
  const col0 = new THREE.Color(o.color ?? '#ffffff');
  mesh.userData.tick = (t) => { m.uniforms.uTime.value = t; if (o.nightDim) m.uniforms.uCol.value.copy(col0).multiplyScalar(1 - o.nightDim * SHARED.night.value); };
  mesh.userData.tris = n * 2;
  return mesh;
}

// Sea fans: flat lace fans that sway in the current (holes cut in the shader), double sided.
let FAN_MAT = null;
function fanMaterial() {
  if (FAN_MAT) return FAN_MAT;
  FAN_MAT = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'lm-fan', onShader(sh) {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFan;\nvarying vec2 vFan;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFan = aFan.xy;\ntransformed.z += sin(uTwT * 1.1 + aFan.z * 2.7 + transformed.x * 0.6) * 0.12 * aFan.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFan;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        {   // the lace: branches that fork as they spread from the foot, tied by finer cross threads, and a ragged edge
          float k = floor(vFan.y * 3.2), n = 5.0 * exp2(k), u = vFan.x + 0.012 * sin(vFan.y * 21.0) + 0.006 * sin(vFan.y * 47.0 + vFan.x * 9.0), f = abs(fract(u * n) - 0.5), c = abs(fract(vFan.y * 15.0 + 0.35 * sin(vFan.x * 60.0)) - 0.5);
          if (vFan.y > 0.07 && f < 0.5 - 0.2 - 0.07 * (1.0 - vFan.y) && c < 0.33 || vFan.y > 0.9 + 0.1 * sin(vFan.x * 39.0) * sin(vFan.x * 23.0 + 1.0)) discard;
        }`);
  } });
  return FAN_MAT;
}
class FanBatch {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.fan = []; this.idx = []; }
  /** A fan of radius r standing at (x, y, z), its face toward yaw ry: a stem, then lobes of different heights, the whole blade cupped a little. 63 triangles. */
  add(x, y, z, ry, r, color, rng) {
    const c = P.C(color), cs = Math.cos(ry), sn = Math.sin(ry), base = this.pos.length / 3, SEG = 13, RINGS = 3, ph = rng() * 6, lob = 2 + (rng() * 2 | 0), wide = 0.8 + rng() * 0.3;
    this.pos.push(x, y, z); this.nor.push(sn, 0.2, cs); this.col.push(c.r * 0.5, c.g * 0.5, c.b * 0.5); this.fan.push(0.5, 0, ph);
    for (let k = 1; k <= RINGS; k++) for (let i = 0; i <= SEG; i++) {
      const f = i / SEG, a = (f - 0.5) * Math.PI * 0.86, q = k / RINGS, rr = r * (0.12 + 0.88 * q) * (1 - 0.3 * q * Math.abs(Math.sin(a * lob + ph)) + 0.05 * Math.sin(i * 2.4 + ph));
      const lx = Math.sin(a) * rr * wide, ly = Math.cos(a) * rr * 1.12 + 0.1 * r * (1 - q), cup = 0.16 * r * Math.sin(lx / r * 2.6 + ph) * q, tx = -0.42 * Math.cos(lx / r * 2.6 + ph);
      this.pos.push(x + lx * cs + cup * sn, y + ly, z - lx * sn + cup * cs); this.nor.push(sn + tx * cs, 0.25, cs - tx * sn);
      const j = (0.72 + 0.34 * q) * (0.94 + 0.12 * rng()); this.col.push(c.r * j, c.g * j, c.b * j); this.fan.push(f, q, ph);
    }
    for (let i = 0; i < SEG; i++) this.idx.push(base, base + 1 + i, base + 2 + i);
    for (let k = 1; k < RINGS; k++) for (let i = 0; i < SEG; i++) { const a0 = base + 1 + (k - 1) * (SEG + 1) + i, b0 = a0 + SEG + 1; this.idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('aFan', new THREE.Float32BufferAttribute(this.fan, 3));
    g.setIndex(this.idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, fanMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.name = 'lm-fans';
    return m;
  }
  get tris() { return this.idx.length / 3; }
}
const FAN_COLS = ['#a875d8', '#e08268', '#e8a24e', '#d878a8', '#e8d468'];   // light enough that the blue of the depth leaves them a colour

/** Solid from simple shapes (capsules, spheres, boxes). */
function shapesSolid(caps, sph, boxes) {
  if (!caps.length && !sph.length && !boxes.length) return null;
  return (x, y, z) => {
    let d = 1e9;
    for (const c of caps) d = Math.min(d, sdCapsule(x, y, z, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.r));
    for (const s of sph) d = Math.min(d, sdSphere(x, y, z, s.x, s.y, s.z, s.r));
    for (const q of boxes) d = Math.min(d, sdBox(x, y, z, q.x, q.y, q.z, q.hx, q.hy, q.hz, q.ry || 0));
    return d;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The builders. Each returns { L, R, yMin, yMax, build*(ctx) -> res, far?(ctx) -> Object3D, boatGround?(x, z) }.
// res: { group, solid, lightAt, pickups, tris, tick?(dt, t), moving? }
// Pickups: { id, x, y, z, label, kind: 'money'|'loot'|'chest'|'note', amount, loot, note, draw(batch) }
// ---------------------------------------------------------------------------------------------------------------------
function rockMesh(res) { const m = new THREE.Mesh(res.geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; return m; }

// ---- The Needle: a lone sea stack with a booby colony on its ledges
// The stack is written as tilted beds: every bed is a prism cut by the same eight joint planes, each face standing a little proud or back
// from bed to bed, so ledges, overhangs and the broken shoulder all come from the bedding. `solid` is those prisms, and the skin is laid
// on the same faces by root finding, near and far alike: what is drawn is what is hit, and the far version keeps the near one's outline.
const NEEDLE_DIP = [0.085, -0.05];                                       // the beds rise toward +x and fall toward +z
// each face: its bearing, how far out it stands at the waterline, then [height, distance] wherever it steps back or out. The east side is sheer
// to the summit; the west side has lost its upper half, which left the broad shoulder at 17 m, so the spire stands off centre.
const NEEDLE_JOINTS = [
  [0.12, 7.6, [14.2, 6.8], [22.6, 5.0], [30.4, 3.1], [32.8, 1.9]], [0.98, 8.0, [22.6, 7.2], [30.4, 5.2], [32.8, 3.8]], [1.6, 7.5, [6.2, 7.8], [27.2, 7.0], [30.4, 5.7], [32.8, 4.4]],
  [2.2, 7.1, [6.2, 7.6], [17.7, 7.1], [27.2, 5.8], [32.8, 3.9]], [3.02, 7.9, [11.4, 7.2], [17.7, 6.0], [27.2, 4.0], [32.8, 2.2]], [3.84, 7.4, [6.2, 7.0], [17.7, 3.6], [27.2, 1.9], [32.8, 0.6]],
  [4.62, 8.0, [6.2, 7.5], [11.4, 6.4], [17.7, 1.5], [22.6, 0.9], [30.4, -0.6], [32.8, -1.6]], [5.5, 7.7, [11.4, 7.3], [17.7, 2.7], [22.6, 2.0], [30.4, 0.6], [32.8, -0.6]]];
// each bed: its foot (metres over the sea along the dip; the next bed's foot is its top), how far it stands back from the faces, its rock
const NEEDLE_BEDS = [[-30, -2.4, 0], [-14, -1.9, 1], [-8, -1.0, 0], [-4.4, -1.5, 2], [-2.9, 0, 0], [2.3, 0, 1], [5.5, 0.75, 3], [6.2, 0, 0], [11.4, 0.1, 2], [14.2, 0, 1], [17.1, 0.6, 3], [17.7, 0, 0], [22.6, 0.05, 1], [26.6, 0.5, 3], [27.2, 0, 0], [30.4, 0, 2], [32.8, 0, 1], [34.4, 0, 1]];
const NEEDLE_ROCK = [['#857764', '#6d6153'], ['#9a8b74', '#7d705f'], ['#766c62', '#5c544d'], ['#5e554c', '#4b443e']];   // buff, pale, grey, and the soft dark beds that weather back
function needle(L, env) {
  const gy = env.G(L.x, L.z), topY = 33, lee = 2.2, NB = NEEDLE_BEDS.length - 1, NJ = NEEDLE_JOINTS.length;
  const rad = (y) => { const t = clamp((y - gy) / (topY - gy), 0, 1); let r = mix(10.5, 5.6, Math.pow(t, 0.7)); if (y > 1) { const f = (y / 4.3) % 1; r += 0.95 * f * f; } return r; };   // the boat's keep-off ring
  const ledge = { x: L.x + Math.sin(lee) * rad(0) * 0.92, z: L.z + Math.cos(lee) * rad(0) * 0.92 };
  const JN = NEEDLE_JOINTS.map(([a]) => [Math.sin(a), Math.cos(a)]), rj = mulberry(1101);
  const OFF = NEEDLE_BEDS.slice(0, NB).map(([w, back]) => NEEDLE_JOINTS.map(([, r0, ...steps]) => { let r = r0; for (const [h, q] of steps) if (w >= h - 0.01) r = q; return r - back + (rj() - 0.5) * 0.5; }));
  const CX = NEEDLE_BEDS.map(([w]) => (w < 17.6 ? 0 : w < 30 ? 2.9 : 2.6));   // where the columns of the skin radiate from in each bed: inside the spire
  const tilt = (px, pz) => px * NEEDLE_DIP[0] + pz * NEEDLE_DIP[1];
  // metres out from the faces of bed k (negative inside): the joints, a rough skin, the notch the sea has cut at the tide line and one open crack
  const face = (k, px, y, pz) => {
    const o = OFF[k]; let d = -1e9; for (let i = 0; i < NJ; i++) { const q = px * JN[i][0] + pz * JN[i][1] - o[i]; if (q > d) d = q; }
    d += 0.4 * noise3(px * 0.3 + 5, y * 0.13, pz * 0.3) + 0.42 * Math.abs(noise3(px * 0.75, y * 0.07, pz * 0.75 + 9)) - 0.1;   // broad swells, and joints that run down through the beds
    if (y > -1.6 && y < 2.6) d += 0.85 * sstep(-1.5, 0.1, y) * sstep(2.5, 1.2, y);
    const u = px * 0.35 + pz * 0.937, v = px * 0.937 - pz * 0.35;   // the crack: down the south-east face, from the shoulder to the notch
    if (u > 0 && y > 1 && y < 22) d = Math.max(d, 1.15 * (1 - Math.abs(v - 1.6 - 0.04 * y) / 0.8) * sstep(1, 3, y) * sstep(22, 18, y) + d);
    return d;
  };
  const stack = (x, y, z) => {
    const px = x - L.x, pz = z - L.z, w = y - tilt(px, pz); let d = 1e9;
    for (let k = 0; k < NB; k++) { const lo = NEEDLE_BEDS[k][0], hi = NEEDLE_BEDS[k + 1][0]; if (w < lo - 3 && k || w > hi + 3 && k < NB - 1) continue; d = Math.min(d, Math.max(face(k, px, y, pz), lo - w, w - hi)); }
    return d;
  };
  // fallen blocks wedged on the bench at the foot, inside the boat's keep-off ring: [bearing, metres out, y, half sizes, turn]
  const FALLEN = [[lee, rad(0) * 0.9, -1.75, 2.0, 1.25, 1.4, lee], [2.95, 7.6, -1.3, 1.3, 1.5, 1.1, 0.5], [1.35, 7.7, -1.5, 1.0, 1.35, 1.2, 1.1], [3.5, 7.9, -1.9, 0.9, 1.0, 0.9, 0.2], [5.2, 7.6, -1.6, 1.4, 1.2, 1.0, 2.0]].map(([a, r, y, hx, hy, hz, ry]) => ({ x: L.x + Math.sin(a) * r, y, z: L.z + Math.cos(a) * r, hx, hy, hz, ry }));
  const solid = (x, y, z) => {
    let d = Math.min(stack(x, y, z), sdBox(x, y, z, ledge.x, -0.1, ledge.z, 2.4, 0.55, 1.6, lee));
    if (y < 2) for (const q of FALLEN) d = Math.min(d, sdBox(x, y, z, q.x, q.y, q.z, q.hx * 0.88, q.hy * 0.88, q.hz * 0.88, q.ry));
    return d;
  };
  const def = { L, R: 18, yMin: gy - 2, yMax: topY + 5, solid };
  const reachOut = (k, a) => { const s = Math.sin(a), c = Math.cos(a); let r = 14; for (let i = 0; i < NJ; i++) { const q = s * JN[i][0] + c * JN[i][1]; if (q > 0.05) r = Math.min(r, (OFF[k][i] - CX[k] * JN[i][0]) / q); } return r; };
  const shelf = (k, a) => (k + 1 < NB ? reachOut(k, a) - reachOut(k + 1, a) + (CX[k] - CX[k + 1]) * Math.sin(a) : 2);   // about how wide a ledge bed k leaves at bearing a
  // colour of the rock at a point: k its bed, w its height along the dip, a its bearing, up: 1 on a ledge, 0 on a face, -1 under an overhang
  const tint = (k, px, y, pz, w, a, up, out) => {
    const n = noise3(px * 0.45, y * 0.45, pz * 0.45), n2 = noise3(a * 9, y * 0.12, 3.3), [A, B] = NEEDLE_ROCK[NEEDLE_BEDS[k][2]];
    if (y < -1.1) { setMix(out, '#7b7a6c', '#565c58', n * 0.6 + 0.4 + sstep(-2, -14, y) * 0.5); if (n > 0.28) setMix(out, n > 0.45 ? '#b2557a' : '#cf8a46', '#6d5a66', 0.3); else if (n < -0.35) setMix(out, '#6c7a45', '#4c5a3c', n2 + 0.5); return; }   // under water: sponge, coralline crust, weed
    setMix(out, A, B, 0.45 + n * 0.5 + 0.25 * noise3(px * 0.2, w * 2.1, pz * 0.2));
    if (y < 0.35) { setMix(out, '#3a422c', '#262f25', n + 0.5); return; }                                       // weed at the waterline
    if (y < 1.0) { setMix(out, '#4d473d', '#3b372f', n + 0.5); return; }                                        // black wet rock over it
    if (y < 1.7) { out[0] = mix(out[0], 0.56, 0.45); out[1] = mix(out[1], 0.54, 0.45); out[2] = mix(out[2], 0.47, 0.45); return; }   // the barnacle line
    if (up < 0) { out[0] *= 0.72; out[1] *= 0.72; out[2] *= 0.74; return; }
    // guano: thick on the ledges, thicker toward the top, and running down the faces from the ledge above
    let g = 0;
    if (up > 0) g = 0.7 + 0.3 * sstep(3, 14, y) + 0.25 * n;
    else { const below = NEEDLE_BEDS[k + 1][0] - w, reach = clamp(shelf(k, a) * 1.5 + 2, 0.5, 6) * (0.55 + 0.9 * (n2 + 0.5)); g = n2 > -0.3 ? sstep(reach, reach * 0.35, below) * (0.55 + 0.45 * sstep(3, 16, y)) : 0; g = Math.max(g, sstep(15, 27, y) * (0.85 + 0.6 * n2)); }
    g = clamp(g, 0, 0.95) * sstep(1.7, 3.4, y); _c1.copy(P.C('#efece2')).lerp(P.C('#d3cbb6'), clamp(0.5 + n, 0, 1)); out[0] = mix(out[0], _c1.r, g); out[1] = mix(out[1], _c1.g, g); out[2] = mix(out[2], _c1.b, g);
  };
  // the skin: cols columns round, each bed's faces in rows, a flat step from bed to bed, one point on top. Returns ledge spots for the birds.
  const skin = function* (cols, kFrom, rowM, clock) {
    const pos = [], col = [], grp = [], lit = [], spots = [], out = [0, 0, 0]; let prev = null;
    const pt = (k, a, w) => {   // where the ray at bearing a in the bed plane at height w meets bed k's face
      const s = Math.sin(a), c = Math.cos(a), x0 = CX[k], t = s * NEEDLE_DIP[0] + c * NEEDLE_DIP[1], w0 = w + x0 * NEEDLE_DIP[0]; let lo = 0.05, hi = 14;
      for (let q = Math.min(14, reachOut(k, a) + 1.3); q > 0.4; q -= 0.8) if (face(k, x0 + s * q, w0 + t * q, c * q) < 0) { lo = q; hi = q + 0.8; break; }
      for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (face(k, x0 + s * m, w0 + t * m, c * m) < 0) lo = m; else hi = m; }
      return [x0 + s * lo, w0 + t * lo, c * lo, w, a];
    };
    let ids = 0;
    const V = (k, p, up, g) => {   // six corners share a point: its colour and light are worked out once for each kind of face it belongs to
      if (!p.of) { p.of = new Map(); p.id = ids++; } let q = p.of.get(g);
      if (!q) { tint(k, p[0], p[1], p[2], p[3], p[4], up, out); const s = Math.sin(p[4]), c = Math.cos(p[4]), h = up > 0 ? 0.5 : up < 0 ? 0.5 : 1.1, v = up > 0 ? 1.1 : up < 0 ? -0.9 : 0.7; p.of.set(g, q = [out[0], out[1], out[2], 0.58 + 0.42 * clamp(stack(L.x + p[0] + s * h, p[1] + v, L.z + p[2] + c * h) / 0.9, 0, 1)]); }
      pos.push(L.x + p[0], p[1], L.z + p[2]); col.push(q[0], q[1], q[2]); grp.push(p.id * 1024 + g); lit.push(q[3]); };
    for (let k = kFrom; k < NB; k++) {
      const lo = Math.max(NEEDLE_BEDS[k][0], gy - 3), hi = NEEDLE_BEDS[k + 1][0], n = Math.max(1, Math.round((hi - lo) / (hi < -3 ? rowM * 3 : lo < 0 ? rowM * 0.62 : rowM))), A = [], o = OFF[k];
      for (let i = 0; i < cols; i++) A.push(i / cols * TAU);
      for (let i = 0; i < NJ; i++) {   // the nearest column moves onto each corner of the bed, so its edges run true
        const j = (i + 1) % NJ, [s1, c1] = JN[i], [s2, c2] = JN[j], D = s1 * c2 - s2 * c1; if (Math.abs(D) < 1e-6) continue;
        const cx = (o[i] * c2 - o[j] * c1) / D, cz = (s1 * o[j] - s2 * o[i]) / D, a = (Math.atan2(cx - CX[k], cz) + TAU) % TAU, q = Math.round(a / TAU * cols) % cols; if (Math.hypot(cx, cz) < 14 && cx * s1 + cz * c1 <= 14 && JN.every(([s3, c3], m) => cx * s3 + cz * c3 < o[m] + 0.05)) A[q] = q === 0 && a > Math.PI ? a - TAU : a;
      }
      let row = []; for (let i = 0; i < cols; i++) { row.push(pt(k, A[i], lo)); if ((i & 15) === 15 && clock && clock.over()) yield; }
      if (prev) for (let i = 0; i < cols; i++) {   // the step between two beds: a ledge where the upper one stands back, an overhang where it stands out
        const j = (i + 1) % cols, a = prev[i], b2 = prev[j], c = row[j], d = row[i], w = (a[0] - d[0]) * Math.sin(a[4]) + (a[2] - d[2]) * Math.cos(a[4]), up = w > 0 ? 1 : -1, kk = up > 0 ? k - 1 : k, g = up > 0 ? 1 : 2;
        for (const p of [a, b2, c, a, c, d]) V(kk, p, up, g + k * 4);
        if (w > 0.55 && a[1] > 3) spots.push([(a[0] * 0.55 + d[0] * 0.45), (a[1] + d[1]) / 2, a[2] * 0.55 + d[2] * 0.45, a[4], w]);
      }
      for (let r = 1; r <= n; r++) {
        const next = [], wr = r === n ? hi - 1e-3 : mix(lo, hi, r / n); for (let i = 0; i < cols; i++) { next.push(pt(k, A[i], wr)); if ((i & 15) === 15 && clock && clock.over()) yield; }
        for (let i = 0; i < cols; i++) { const j = (i + 1) % cols; for (const p of (i + r) & 1 ? [row[i], row[j], next[j], row[i], next[j], next[i]] : [row[i], row[j], next[i], row[j], next[j], next[i]]) V(k, p, 0, k * 4); }
        row = next; if (clock && clock.over()) yield;
      }
      prev = row;
    }
    { const c = [CX[NB - 1], NEEDLE_BEDS[NB][0] + 0.75, 0, 34, 0]; for (let i = 0; i < cols; i++) for (const p of [prev[i], prev[(i + 1) % cols], c]) V(NB - 1, p, 1, 999); }
    // normals: flat, eased toward the mean of the same bed's faces at each point, so a face is one surface and the bed edges stay sharp
    const n = pos.length / 3, nor = new Float32Array(n * 3), acc = new Map(), key = (i) => grp[i];
    for (let i = 0; i < n; i += 3) {
      const a = i * 3, ux = pos[a + 3] - pos[a], uy = pos[a + 4] - pos[a + 1], uz = pos[a + 5] - pos[a + 2], vx = pos[a + 6] - pos[a], vy = pos[a + 7] - pos[a + 1], vz = pos[a + 8] - pos[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let j = 0; j < 3; j++) { const o = (i + j) * 3; nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz; const q = key(i + j), e = acc.get(q); if (e) { e[0] += nx; e[1] += ny; e[2] += nz; } else acc.set(q, [nx, ny, nz]); }
      if (i % 3072 === 0 && clock && clock.over()) yield;
    }
    for (let i = 0; i < n; i++) { const e = acc.get(key(i)), l = Math.hypot(e[0], e[1], e[2]) || 1; for (let j = 0; j < 3; j++) nor[i * 3 + j] = nor[i * 3 + j] * 0.45 + e[j] / l * 0.55; }
    if (clock && clock.over()) yield;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aLight', new THREE.Float32BufferAttribute(lit, 1)); g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1)); g.computeBoundingSphere();
    return { geometry: g, spots, tris: n / 3 };
  };
  // the landing slab and the blocks at the foot, near and far
  const foot = (b) => {
    const rng = mulberry(102);
    b.add(BLOCKS[0], ledge.x, -0.1, ledge.z, { ry: lee, sx: 5.3, sy: 1.12, sz: 3.6, color: '#5b5747', jitter: 0.2 });
    for (const q of FALLEN) { bedBlock(b, q.x, q.y, q.z, q.hx * 2, q.hy * 2, q.hz * 2, q.ry, 0, rng, '#4e4a3c'); }
  };
  def.build = function* (ctx) {
    const res = yield* skin(64, 0, 1.25, ctx.clock);
    const group = new THREE.Group(); group.add(rockMesh(res));
    const b = new P.Batch(), rng = mulberry(101); if (ctx.clock.over()) yield; foot(b); if (ctx.clock.over()) yield;
    // the colony: birds in rows along the ledges, more of them higher up, looking out to sea; a few plants where the droppings are thin
    let birds = 0, plants = 0;
    for (let i = res.spots.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0, q = res.spots[i]; res.spots[i] = res.spots[j]; res.spots[j] = q; }
    let sn = 0; for (const [x, y, z, a, w] of res.spots) {
      if (++sn % 12 === 0 && ctx.clock.over()) yield;
      if (birds < 90 && rng() < 0.2 + 0.55 * sstep(5, 20, y)) { const o = w > 1.2 ? (rng() - 0.5) * 0.7 : 0; perchedBird(b, L.x + x + Math.sin(a) * o, y - 0.02, L.z + z + Math.cos(a) * o, a + (rng() - 0.5) * 2.2, 0.95 + rng() * 0.3); birds++; }
      else if (plants < 14 && y < 19 && w > 0.6 && rng() < 0.4) { tuft(b, L.x + x * 0.96, y, L.z + z * 0.96, 0.9 + rng() * 0.7, rng, rng() < 0.6 ? '#7f9648' : '#98a05a'); plants++; }
    }
    if (ctx.clock.over()) yield;
    // the talus: blocks off the beds above, biggest close in, on the sea floor all round
    for (let k = 0; k < 28; k++) { const a = rng() * TAU, r = 10.5 + rng() * rng() * 13, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, s = 3.4 - (r - 10) * 0.12 + rng() * 0.9; bedBlock(b, x, env.G(x, z) + s * 0.16, z, s, s * 0.55, s * 0.8, rng() * TAU, (rng() - 0.5) * 0.7, rng, k % 3 ? '#77766a' : '#8a8472', s > 2.6 ? '#8f8a78' : null);
      if (rng() < 0.3) P.coral(b, x + 1.6, env.G(x + 1.6, z) - 0.1, z, 0.8, rng); }
    if (ctx.clock.over()) yield;
    group.add(b.mesh());
    const ly = floorBelow(solid, ledge.x, 1.5, ledge.z, 0.45);   // from under the overhang
    const pickups = [{ id: 'nd-tin', x: ledge.x, y: ly, z: ledge.z, kind: 'money', amount: 40, label: 'pick up the old tin',
      draw: (q) => { q.add(P.boxG(), ledge.x, ly + 0.09, ledge.z, { ry: 0.4, sx: 0.3, sy: 0.16, sz: 0.22, color: '#7b5a3a' }); q.add(P.boxG(), ledge.x, ly + 0.18, ledge.z, { ry: 0.4, sx: 0.32, sy: 0.03, sz: 0.24, color: '#5d4a36' }); } }];
    return { group, solid, lightAt: null, pickups, tris: res.tris + b.tris };
  };
  def.farGen = function* (ctx) {   // the same stack in fewer columns, from the bench up, with its blocks: one mesh
    const res = yield* skin(22, 4, 4, ctx.clock), b = new P.Batch(), g = res.geometry; foot(b); if (ctx.clock.over()) yield;
    const n = b.pos.length / 3; for (let i = 0; i < g.attributes.position.count; i++) { for (const [to, from] of [[b.pos, g.attributes.position], [b.nor, g.attributes.normal], [b.col, g.attributes.color]]) to.push(from.getX(i), from.getY(i), from.getZ(i)); b.idx.push(n + i); }
    const Lt = new Float32Array(b.pos.length / 3).fill(1); Lt.set(g.attributes.aLight.array, n); g.dispose();
    if (ctx.clock.over()) yield;
    return b.mesh(null, Lt);
  };
  def.far = () => runToEnd(def.farGen({ clock: { over: () => false } }));
  def.boatGround = (x, z) => (Math.abs(x - L.x) < 14 && Math.abs(z - L.z) < 14 && Math.hypot(x - L.x, z - L.z) < rad(0) + 1.4 ? 3 : null);
  return def;
}

// ---- Kestrel Light: a leaning, half-drowned lighthouse; swim in at the door and up to the landing
function lighthouse(L, env) {
  const tb = 0.9, tilt = 0.12, H = 24, B = { x: L.x, y: -7, z: L.z };
  const ax = { x: Math.sin(tb) * Math.sin(tilt), y: Math.cos(tilt), z: Math.cos(tb) * Math.sin(tilt) };
  const Rout = (s) => 3.7 - 0.04 * s, WALL = 0.95;
  const AP = (s) => ({ x: B.x + ax.x * s, y: B.y + ax.y * s, z: B.z + ax.z * s });
  const doorDir = 0.4, dd = { x: Math.sin(doorDir), z: Math.cos(doorDir) }, door = AP(3.4);
  const sLand = (0.3 - B.y) / ax.y, side = { x: -dd.x, z: -dd.z };
  const local = (x, y, z) => { const dx = x - B.x, dy = y - B.y, dz = z - B.z, s = dx * ax.x + dy * ax.y + dz * ax.z; const rx = dx - ax.x * s, ry = dy - ax.y * s, rz = dz - ax.z * s; return { s, rr: Math.hypot(rx, ry, rz), rx, rz }; };
  const wins = [[9, 2.2], [13.5, 4.0], [17, 0.9], [11, 5.3]];
  const solid = (x, y, z) => {
    const q = local(x, y, z), Ro = Rout(q.s);
    let d = Math.max(q.rr - Ro, Ro - WALL - q.rr, -q.s, q.s - H);
    d += 0.12 * noise3(x * 0.8, y * 0.8, z * 0.8) * sstep(4, 0, Math.abs(q.s - 12));
    // the landing: half a floor just above the water inside (0.74 m thick, so that the 0.42 m grid never misses it and leaves a hole)
    const land = Math.max(q.rr - (Ro - 0.6), Math.abs(q.s - sLand + 0.15) - 0.37, -(q.rx * side.x + q.rz * side.z) - 0.6);
    d = Math.min(d, land);
    let cut = sdCapsule(x, y, z, door.x - dd.x * 1.5, door.y, door.z - dd.z * 1.5, door.x + dd.x * 5, door.y, door.z + dd.z * 5, 1.05);
    cut = Math.min(cut, sdBox(x, y, z, door.x + dd.x * 3, door.y - 0.9, door.z + dd.z * 3, 0.95, 0.9, 2.2, doorDir));
    for (const [s, a] of wins) { const c = AP(s); cut = Math.min(cut, sdCapsule(x, y, z, c.x, c.y - 0.35, c.z, c.x + Math.sin(a) * 5, c.y - 0.35, c.z + Math.cos(a) * 5, 0.45)); }
    return ssub(d, cut, 0.3);
  };
  const T = AP(H);
  const def = { L, R: 9 + H * Math.sin(tilt), yMin: B.y - 1, yMax: T.y + 6, solid };
  // round the leaning axis: the point r metres out at height s along it, at bearing a in the tower's own frame; and a part standing there, its z outward
  const e1 = { x: Math.cos(tb), y: 0, z: -Math.sin(tb) }, e2 = { x: Math.sin(tb) * Math.cos(tilt), y: -Math.sin(tilt), z: Math.cos(tb) * Math.cos(tilt) };
  const around = (s, a, r) => { const p = AP(s), u = Math.sin(a) * r, v = Math.cos(a) * r; return { x: p.x + e1.x * u + e2.x * v, y: p.y + e2.y * v, z: p.z + e1.z * u + e2.z * v }; };
  const bearing = (q) => Math.atan2(q.rx * e1.x + q.rz * e1.z, (q.rx * e2.x + q.rz * e2.z) / (Math.cos(tilt) || 1));
  const _qt = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, tb, 0, 'YXZ')), _qa = new THREE.Quaternion(), _qe = new THREE.Euler();
  const stand = (b, g, s, a, r, sx, sy, sz, color, jitter = 0.08, roll = 0) => { const p = around(s, a, r); _qa.setFromEuler(_qe.set(0, a, roll, 'YXZ')).premultiply(_qt); _qe.setFromQuaternion(_qa, 'XYZ'); b.add(g, p.x, p.y, p.z, { rx: _qe.x, ry: _qe.y, rz: _qe.z, sx, sy, sz, color, jitter }); };
  const CYL14 = new THREE.CylinderGeometry(0.5, 0.5, 1, 14), CONE12 = new THREE.ConeGeometry(0.5, 1, 12), CYL4 = new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, true);
  // The outside: old limewash and the one red band, rubbed through to the stone in places, rust running down from the gallery and the windows,
  // green on the shaded side, then a barnacle line, black weed at the tide and crust under water. Near and far use the same function.
  const wash = (x, y, z, s, a, out) => {
    const n = noise3(x * 0.5, y * 0.5, z * 0.5), nf = noise3(x * 1.3 + 9, y * 1.1, z * 1.3), st = noise3(Math.sin(a) * 6.5, s * 0.07, Math.cos(a) * 6.5);
    if (y < -0.7) { setMix(out, '#74806a', '#4f5c4c', n + 0.5); if (n > 0.3) setMix(out, '#c58a5a', '#9b6b88', n); else if (nf < -0.4) setMix(out, '#8f8d7c', '#6a6d60', n + 0.5); return; }
    if (y < 0.35) { setMix(out, '#38422c', '#262f22', n + 0.5); return; }
    if (y < 0.85) { setMix(out, '#8b8878', '#6d6b5e', nf + 0.5); return; }
    const band = s > 15.2 && s < 18.6;
    setMix(out, band ? '#ab4a3c' : '#ece7da', band ? '#93453a' : '#d3cbb9', n + 0.5);
    if (nf + 0.35 * sstep(9, 1, y) - 0.12 * sstep(12, 20, s) > 0.5) setMix(out, '#a59a86', '#857b69', noise3(x * 1.7, y * 3.2, z * 1.7) + 0.5);   // the render has fallen: bare stone, in courses
    const green = sstep(5.5, 1, y) * sstep(0.35, -0.7, Math.sin(a + 0.6)); if (green > 0.05) { _c1.copy(P.C('#7d8a5c')); const g = green * (0.55 + 0.4 * n); for (let i = 0; i < 3; i++) out[i] = mix(out[i], i ? (i > 1 ? _c1.b : _c1.g) : _c1.r, g); }
    let rust = st > 0.12 ? sstep(H - 1.5 - 9 * (st + 0.2), H, s) * 0.75 : 0;
    for (const [ws, wa] of wins) { const da = Math.abs(((a - wa + tb + 9 * Math.PI) % TAU) - Math.PI); if (da < 0.13 && s < ws - 0.6) rust = Math.max(rust, 0.65 * sstep(ws - 4.5, ws - 0.6, s)); }
    if (rust > 0) { _c1.copy(P.C('#9a5f38')); out[0] = mix(out[0], _c1.r, rust); out[1] = mix(out[1], _c1.g, rust); out[2] = mix(out[2], _c1.b, rust); }
  };
  // The head: string courses round the red band, a stepped cornice on brackets, the gallery and its rails, the lamp room, the roof
  const head = (b, far) => {
    const put = (s, g, sx, sy, sz, color, j = 0.06) => stand(b, g, s, 0, 0, sx, sy, sz, color, j);
    const ring = far ? P.cylG() : CYL14, iron = '#3f4142', rusty = '#6b4634';
    if (!far) for (const s of [15.2, 18.6]) put(s, ring, Rout(s) * 2 + 0.24, 0.2, Rout(s) * 2 + 0.24, '#d6cebd', 0.1);
    put(H - 0.62, ring, 6.0, 0.28, 6.0, '#ddd5c4', 0.08); put(H - 0.3, ring, 6.7, 0.36, 6.7, '#cfc6b4', 0.08);
    put(H + 0.02, ring, 9.1, 0.24, 9.1, '#4c4a47', 0.12);                                                        // the gallery floor
    if (!far) for (let k = 0; k < 12; k++) { const a = (k + 0.5) / 12 * TAU, p = around(H - 1.35, a, 2.85), q = around(H - 0.12, a, 4.15); rod(b, p.x, p.y, p.z, q.x, q.y, q.z, 0.09, k % 4 ? iron : rusty, CYL4); }
    const post = (a, r, h, lean = 0) => { const p = around(H + 0.1, a, r), q = around(H + 0.1 + h, a + lean, r + Math.abs(lean) * 2); if (!far) rod(b, p.x, p.y, p.z, q.x, q.y, q.z, 0.045, iron, CYL4); return q; };
    let last = null, first = null; const nPost = 14;
    for (let k = 0; k < nPost; k++) {   // the rails: gone on the seaward side, where one post has been bent flat out
      const a = k / nPost * TAU, gone = k === 4 || k === 5, bent = k === 6, q = gone ? null : post(a, 4.4, bent ? 0.75 : 1.12, bent ? -0.22 : 0);
      if (q && last) { rod(b, last.x, last.y, last.z, q.x, q.y, q.z, far ? 0.06 : 0.045, iron, CYL4); if (!far && !bent) { const d = ax, m = 0.52; rod(b, last.x - d.x * m, last.y - d.y * m, last.z - d.z * m, q.x - d.x * m, q.y - d.y * m, q.z - d.z * m, 0.03, rusty, CYL4); } }
      if (!first) first = q; last = q;
    }
    if (last && first) rod(b, last.x, last.y, last.z, first.x, first.y, first.z, 0.045, iron, CYL4);
    put(H + 0.5, ring, 4.5, 0.8, 4.5, '#d8d1c1', 0.1);                                                           // the low wall under the glass
    if (far) put(H + 1.85, ring, 4.1, 1.9, 4.1, '#2f4a55', 0.05);
    else {
      put(H + 0.93, ring, 3.6, 0.06, 3.6, '#33302c'); put(H + 1.35, P.cylG(), 0.5, 0.9, 0.5, '#5d4a33'); put(H + 2.0, P.sphG(), 1.0, 1.15, 1.0, '#c8a45a', 0.05);   // the dead lamp on its stand
      for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU, p = around(H + 0.9, k / 8 * TAU, 2.12), q = around(H + 2.82, k / 8 * TAU, 2.12); rod(b, p.x, p.y, p.z, q.x, q.y, q.z, 0.06, iron, CYL4);
        if (k !== 2 && k !== 5) stand(b, P.boxG(), H + (k === 4 ? 1.35 : 1.85), a, 1.96, 1.6, k === 4 ? 0.9 : 1.88, 0.04, k % 3 ? '#3a5964' : '#4a6a72', 0.1); }   // eight panes: two gone, one broken
    }
    put(H + 2.85, ring, 5.3, 0.14, 5.3, '#5a3a30', 0.15); put(H + 3.7, far ? P.coneG() : CONE12, 5.3, 1.65, 5.3, '#8f3f31', 0.2); put(H + 4.55, P.sphG(), 0.62, 0.62, 0.62, '#5b5a55');
    if (!far) for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, p = around(H + 2.95, a, 2.6), q = around(H + 4.5, a, 0.1); rod(b, p.x, p.y, p.z, q.x, q.y, q.z, 0.05, k % 3 ? '#74382c' : rusty, CYL4); }
    { const p = around(H + 4.6, 0, 0), q = around(H + 5.9, 0, 0); rod(b, p.x, p.y, p.z, q.x, q.y, q.z, far ? 0.05 : 0.03, iron, CYL4); }
  };
  def.build = function* (ctx) {
    const color = (x, y, z, nx, ny, nz, Lt, out) => {
      const q = local(x, y, z), n = noise3(x * 0.5, y * 0.5, z * 0.5), inner = q.rr < Rout(q.s) - WALL * 0.5;
      if (inner) { setMix(out, '#99948a', '#6f6c64', noise3(x * 0.9, y * 2.6, z * 0.9) + 0.5); if (y < 1.6 && n > 0.1) setMix(out, '#6d7558', '#5b6450', n); if (y < 0.2) setMix(out, '#4f5a50', '#3c463e', n + 0.5); return; }
      wash(x, y, z, q.s, bearing(q), out);
    };
    const x0 = Math.min(B.x, T.x) - 5.5, x1 = Math.max(B.x, T.x) + 5.5, z0 = Math.min(B.z, T.z) - 5.5, z1 = Math.max(B.z, T.z) + 5.5;
    // the grid is fine up to the first landing, where the door, the floor and the tide are, and taller above it, where the wall runs straight
    const yF = 2.3, up = 0.5, W2Y = (v) => (v > yF ? yF + (v - yF) / up : v), Y2W = (y) => (y > yF ? yF + (y - yF) * up : y), ny0 = (v) => (v > yF ? up : 1);
    const raw = yield* meshSDF({ sdf: (x, v, z) => solid(x, W2Y(v), z), x0, y0: -6.2, z0, x1, y1: Y2W(T.y + 0.6), z1, h: 0.42, color: (x, v, z, a, b2, c, l, out) => color(x, W2Y(v), z, a, b2, c, l, out), clock: ctx.clock, decay: 0.86 });
    { const p = raw.geometry.attributes.position, n = raw.geometry.attributes.normal; for (let i = 0; i < p.count; i++) { const v = p.getY(i), f = ny0(v), nx = n.getX(i), ny = n.getY(i) * f, nz = n.getZ(i), l = Math.hypot(nx, ny, nz) || 1; n.setXYZ(i, nx / l, ny / l, nz / l); p.setY(i, W2Y(v)); } raw.geometry.computeBoundingSphere(); }
    const res = { geometry: raw.geometry, tris: raw.tris, lightAt: (x, y, z) => raw.lightAt(x, Y2W(y), z) };
    const group = new THREE.Group(); group.add(rockMesh(res));
    const b = new P.Batch(), rng = mulberry(202); if (ctx.clock.over()) yield; head(b, false); if (ctx.clock.over()) yield;
    // dressed stone round the door and the windows: the arch, its jambs, a lintel and a sill each
    const wallAt = (x, y, z) => { const q = local(x, y, z); return [q.s, bearing(q)]; };
    { const sx = dd.z, sz = -dd.x, rr = Rout(3.4) + 0.02; for (let k = 0; k < 13; k++) { const t = k < 3 ? -1 : k > 9 ? 1 : 0, an = t ? 0 : (k - 6) / 3.6 * Math.PI / 2, u = t ? t * 1.24 : Math.sin(an) * 1.26, v = t ? -0.1 - (t < 0 ? 2 - k : k - 10) * 0.6 : Math.cos(an) * 1.26, r = Math.sqrt(Math.max(1, rr * rr - u * u));
        const [s, a] = wallAt(door.x + sx * u + dd.x * r, door.y + v, door.z + sz * u + dd.z * r); if (door.y + v > -5.4) stand(b, BLOCKS[k & 1], s, a, Rout(s) - 0.02, 0.62, 0.58, 0.42, k % 4 ? '#8d917c' : '#7a7f6c', 0.12, t ? 0 : -an); } }
    for (const [ws, wa] of wins) { const c = AP(ws), r = Rout(ws), x = c.x + Math.sin(wa) * r, z = c.z + Math.cos(wa) * r, [s, a] = wallAt(x, c.y - 0.35, z); stand(b, P.boxG(), s + 0.66, a, r - 0.02, 1.5, 0.3, 0.42, '#b9b09c', 0.12); stand(b, P.boxG(), s - 0.62, a, r + 0.04, 1.3, 0.2, 0.5, '#a89f8b', 0.12); for (const e of [-1, 1]) stand(b, P.boxG(), s, a + e * 0.6 / r, r - 0.04, 0.24, 1.1, 0.36, '#c4bba7', 0.12);
      if (ws > 13 && ws < 14) stand(b, P.boxG(), s - 0.35, a + 0.95 / r, r + 0.08, 0.62, 1.15, 0.07, '#5d6b62', 0.2, 0.42); }   // one shutter still hangs by a hinge
    // stairs that broke off inside, above the landing
    for (let k = 0; k < 7; k++) { const s = sLand + 1.2 + k * 0.9, a = k * 0.9, p = AP(s), r = Rout(s) - 1.3; b.add(BLOCKS[0], p.x + Math.sin(a) * r, p.y, p.z + Math.cos(a) * r, { ry: a, sx: 1.25, sy: 0.26, sz: 0.8, color: '#8d897e', jitter: 0.12 }); }
    if (ctx.clock.over()) yield;
    // the sea has scoured the bank round the foot: heavy footing stones close in, then the fallen masonry, some with the red paint on it, and coral
    for (let k = 0; k < 12; k++) { const a = (k + rng() * 0.6) / 12 * TAU, r = 4.5 + rng() * 1.3; if (Math.cos(a - doorDir) > 0.86) continue; const x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, sz = 1.2 + rng() * 0.7; bedBlock(b, x, env.G(x, z) + 0.25, z, sz, 0.9 + rng() * 0.4, sz * 0.85, a, (rng() - 0.5) * 0.5, rng, k % 3 ? '#7c8270' : '#8f907e'); }
    for (let k = 0; k < 20; k++) { const a = rng() * TAU, r = 6 + rng() * 13, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, gy = env.G(x, z), big = rng() < 0.25;
      b.add(BLOCKS[(rng() * 2) | 0], x, gy + (big ? 0.3 : 0.16), z, { ry: rng() * 3, rx: (rng() - 0.5) * 0.7, sx: (big ? 1.7 : 0.85) + rng() * 0.6, sy: (big ? 0.9 : 0.45) + rng() * 0.3, sz: (big ? 1.2 : 0.55) + rng() * 0.4, color: rng() < 0.25 ? '#a35a4a' : rng() < 0.5 ? '#c2bcab' : '#9c9c88', jitter: 0.12 });
      if (rng() < 0.4) P.coral(b, x + 0.6, gy, z, 0.6, rng); }
    { const x = L.x - 7, z = L.z + 9; P.anchor(b, x, env.G(x, z), z, 1.3, 0.9); }
    if (ctx.clock.over()) yield;
    group.add(yield* b.meshGen(res.lightAt, ctx.clock));
    const pl = AP(sLand), lx = pl.x + side.x * 1.6, lz = pl.z + side.z * 1.6, lyy = floorBelow(solid, lx, 1.2, lz, 0.5);
    const gx = L.x + 6.5, gz = L.z - 3, gyy = env.G(gx, gz);
    const pickups = [
      { id: 'lm-log', x: lx, y: lyy, z: lz, kind: 'note', note: 'lm-log', label: 'read the keeper\'s log', draw: (q) => { q.add(P.boxG(), lx, lyy + 0.05, lz, { ry: 0.7, sx: 0.32, sy: 0.08, sz: 0.24, color: '#5a3b26' }); q.add(P.boxG(), lx, lyy + 0.1, lz, { ry: 0.7, sx: 0.28, sy: 0.02, sz: 0.2, color: '#e6dcc2' }); } },
      { id: 'lh-glass', x: gx, y: gyy, z: gz, kind: 'loot', loot: 'seaglass', label: 'take the sea glass', draw: (q) => { for (let k = 0; k < 4; k++) q.add(ICO, gx + k * 0.07, gyy + 0.03, gz - k * 0.05, { sx: 0.07, sy: 0.03, sz: 0.06, color: ['#7fc7a8', '#9ad0e0', '#d0e6c8', '#6aa88a'][k], jitter: 0 }); } },
    ];
    return { group, solid, lightAt: res.lightAt, pickups, tris: res.tris + b.tris };
  };
  def.far = () => {   // the same tower in the same colours: a plain tube with the near version's gallery and lamp room
    const b = new P.Batch(), out = [0, 0, 0], cols = 20, rows = [6, 6.9, 7.35, 7.7, 8.4, 9.2, 10.1, 11, 11.9, 12.8, 13.7, 14.5, 15.15, 15.25, 16.3, 17.5, 18.55, 18.65, 19.6, 20.6, 21.6, 22.7, H], n = rows.length * cols;
    for (const sv of rows) for (let i = 0; i < cols; i++) { const a = i / cols * TAU, p = around(sv, a, Rout(sv)), u = around(sv, a, 1), c = AP(sv); wash(p.x, p.y, p.z, sv, a, out); b.pos.push(p.x, p.y, p.z); b.nor.push(u.x - c.x, u.y - c.y, u.z - c.z); b.col.push(out[0], out[1], out[2]); }
    for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < cols; i++) { const j = (i + 1) % cols, A = r * cols + i, B2 = r * cols + j; b.idx.push(A, B2, B2 + cols, A, B2 + cols, A + cols); }
    head(b, true);
    return b.mesh();
  };
  def.boatGround = (x, z) => { if (Math.abs(x - L.x) > 9 || Math.abs(z - L.z) > 9) return null; const sy = (0 - B.y) / ax.y, c = AP(sy); return Math.hypot(x - c.x, z - c.z) < Rout(sy) + 1.4 ? 3 : null; };
  return def;
}

// ---- Mareth bell buoy: bobs on the swell, its bell swings and tolls; the chain runs down to a sinker on the bank
function bellBuoy(L, env) {
  const gy = env.G(L.x, L.z), pos = { x: L.x, y: 0, z: L.z }, sink = { x: L.x + 4, z: L.z - 3 };
  const def = { L, R: 8, yMin: gy - 1, yMax: 6, solid: null };
  const DRUM = new THREE.CylinderGeometry(0.5, 0.5, 1, 14), ROD4 = new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, true);
  const leg = (k, y) => { const a = k * TAU / 4 + 0.785, r = mix(0.92, 0.3, (y - 0.5) / 2.9); return [Math.sin(a) * r, y, Math.cos(a) * r]; };
  function buoyBatch(b, far) {   // near and far share the drum, the deck, the four legs and the topmark, so the shape does not change at the swap
    const drum = far ? P.cylG() : DRUM, bar = (p, q, r, c) => rod(b, ...p, ...q, r, c, ROD4, 0.12), red = '#a8392c', dark = '#6e2a22', rust = '#8a5030';
    const cross = (w) => { for (const r of [Math.PI / 4, -Math.PI / 4]) for (const ry of [0.785, 2.356]) b.add(P.boxG(), 0, 3.88, 0, { ry, rz: r, order: 'YXZ', sx: 0.84, sy: w, sz: w * 0.5, color: ry > 1 ? '#8c3328' : red, jitter: 0.12 }); };   // the topmark: a cross of plates
    b.add(drum, 0, -0.62, 0, { sx: 2.3, sy: 0.96, sz: 2.3, color: '#3f4636', jitter: 0.25 });               // weed and slime below the waterline
    b.add(drum, 0, -0.04, 0, { sx: 2.3, sy: 0.22, sz: 2.3, color: '#6d4a34', jitter: 0.25 });               // the rusted wet band
    b.add(drum, 0, 0.23, 0, { sx: 2.3, sy: 0.34, sz: 2.3, color: red, jitter: 0.16 });
    b.add(drum, 0, 0.42, 0, { sx: 2.5, sy: 0.14, sz: 2.5, color: '#4a3c34', jitter: 0.15 });
    for (let k = 0; k < 4; k++) bar(leg(k, 0.5), leg(k, 3.4), far ? 0.08 : 0.065, k % 2 ? '#8c3328' : dark);
    if (far) { b.add(P.coneG(), 0, 2.55, 0, { sx: 0.75, sy: 0.9, sz: 0.75, color: '#7d6a3a' }); for (let k = 0; k < 4; k++) bar(leg(k, 1.7), leg(k + 1, 1.7), 0.06, dark); cross(0.12); return; }
    b.add(drum, 0, -1.25, 0, { sx: 1.5, sy: 0.4, sz: 1.5, color: '#4a4438', jitter: 0.2 });
    for (const y of [1.35, 2.35]) for (let k = 0; k < 4; k++) bar(leg(k, y), leg(k + 1, y), 0.045, dark);
    for (let k = 0; k < 4; k++) { bar(leg(k, 0.52), leg(k + 1, 1.35), 0.03, k % 2 ? rust : dark); bar(leg(k + 1, 0.52), leg(k, 1.35), 0.03, dark); }   // cross bracing under the bell
    b.add(DRUM, 0, 3.42, 0, { sx: 0.78, sy: 0.08, sz: 0.78, color: '#4a3c34' });
    b.add(P.boxG(), 0, 3.52, 0, { sx: 0.2, sy: 0.18, sz: 0.2, color: '#3c3a38' }); cross(0.1);
    for (let k = 0; k < 2; k++) { const a = k * Math.PI + 0.3, x = Math.sin(a) * 1.02, z = Math.cos(a) * 1.02; b.add(P.boxG(), x, 0.56, z, { ry: a, sx: 0.34, sy: 0.2, sz: 0.1, color: '#5a4438' }); b.add(P.boxG(), x, 0.68, z, { ry: a, sx: 0.44, sy: 0.07, sz: 0.1, color: rust }); }   // lifting eyes
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + 0.2, h = 0.14 + (k * 7 % 5) * 0.05; b.add(P.boxG(), Math.sin(a) * 1.135, 0.33 - h / 2, Math.cos(a) * 1.135, { ry: a, sx: 0.1 + (k % 3) * 0.06, sy: h, sz: 0.05, color: rust, jitter: 0.2 }); }   // rust weeping from the deck bolts
    for (let k = 0; k < 16; k++) { const a = k * 2.4; b.add(OCT, Math.sin(a) * 1.13, -0.16 - (k % 5) * 0.16, Math.cos(a) * 1.13, { ry: a, sx: 0.3, sy: 0.16 + (k % 3) * 0.05, sz: 0.16, color: k % 4 ? '#2c3a40' : '#c9c2ae' }); }   // mussels and barnacles
    for (let k = 0; k < 14; k++) { const a = k * 1.93; b.add(CONE3, Math.sin(a) * 1.02, -1.2 - (k % 4) * 0.1, Math.cos(a) * 1.02, { ry: a, rx: Math.PI + 0.12, order: 'YXZ', sx: 0.22, sy: 0.7 + (k % 3) * 0.35, sz: 0.08, color: k % 2 ? '#59662f' : '#70702f', jitter: 0.15 }); }   // weed streaming off the bilge
    perchedBird(b, 0.72, 0.49, -0.62, 2.2, 0.8, '#8a8c90');
  }
  def.build = function* (ctx) {
    const group = new THREE.Group();
    const b = new P.Batch(); buoyBatch(b, false); P.chain(b, 0, -1.4, 0, 0.6, -3.2, -0.4, 0.3);
    const buoy = new THREE.Group(); buoy.add(b.mesh()); group.add(buoy);
    const bb = new P.Batch();   // the bell, swinging about its hanger
    bb.add(P.coneG(), 0, -0.35, 0, { sx: 0.7, sy: 0.6, sz: 0.7, color: '#7d6a3a', jitter: 0.03 }); bb.add(P.cylG(), 0, -0.68, 0, { sx: 0.82, sy: 0.1, sz: 0.82, color: '#6b5a33' });
    bb.add(P.sphG(), 0, -0.75, 0, { sx: 0.16, sy: 0.16, sz: 0.16, color: '#3c3a38' });
    const bell = new THREE.Group(); bell.position.set(0, 2.95, 0); bell.add(bb.mesh()); buoy.add(bell);
    // the bridle under the buoy, then the long chain down to the sinker
    const s = new P.Batch(), sg = env.G(sink.x, sink.z);
    s.add(BLOCKS[0], sink.x, sg + 0.4, sink.z, { ry: 0.3, rx: 0.06, sx: 2.4, sy: 1.25, sz: 2.4, color: '#85846f', jitter: 0.16 }); for (let k = 0; k < 7; k++) P.rocks(s, sink.x + Math.sin(k * 0.9) * 1.7, sg - 0.15, sink.z + Math.cos(k * 0.9) * 1.7, 0.9, () => ((k * 0.37 + 0.2) % 1), '#6f7060');   // the sinker, sunk a little into the bank with stones washed against it
    for (let k = 0; k < 18; k++) s.add(ICO, sink.x + Math.sin(k * 2.3) * 1.0, sg + 0.95 + (k % 3) * 0.1, sink.z + Math.cos(k * 2.3) * 1.0, { sx: 0.3, sy: 0.18, sz: 0.3, color: k % 4 ? '#2c3a40' : '#b56a4a' });
    const mid = { x: mix(sink.x, L.x, 0.55) + 2, y: mix(sg + 1.1, -3, 0.45), z: mix(sink.z, L.z, 0.55) };
    P.chain(s, sink.x, sg + 1.1, sink.z, mid.x, mid.y, mid.z, 0.34); P.chain(s, mid.x, mid.y, mid.z, L.x + 0.6, -3.2, L.z - 0.4, 0.34);
    const rng = mulberry(303);
    { const px = L.x - 6, pz = L.z + 4, py = env.G(px, pz); s.add(P.boxG(), px, py + 0.35, pz, { ry: 0.5, rz: 0.3, sx: 1.2, sy: 0.7, sz: 0.8, color: '#5a5040' }); s.add(P.boxG(), px, py + 0.36, pz, { ry: 0.5, rz: 0.3, sx: 1.1, sy: 0.6, sz: 0.7, color: '#7a6d58' }); }   // a lost lobster pot
    for (let k = 0; k < 12; k++) { const a = rng() * TAU, r = 4 + rng() * 16, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; P.rocks(s, x, env.G(x, z) - 0.2, z, 1 + rng() * 1.5, rng, '#77756e'); if (rng() < 0.5) P.coral(s, x, env.G(x, z) - 0.1, z, 0.6, rng, ['#c9b56a', '#b07a58', '#8f6aa8']); }
    if (ctx.clock.over()) yield;
    group.add(s.mesh());
    const tx = sink.x - 1.3, tz = sink.z + 0.6, ty = env.G(tx, tz);
    const pickups = [{ id: 'by-tin', x: tx, y: ty, z: tz, kind: 'money', amount: 35, label: 'pick up the tin box', draw: (q) => { q.add(P.boxG(), tx, ty + 0.08, tz, { ry: 1.1, sx: 0.34, sy: 0.14, sz: 0.24, color: '#6b6a5e' }); P.coins(q, tx + 0.3, ty, tz, 4, 0.15, mulberry(4)); } }];
    let swing = 0, sv = 0, lastSide = 0, tollT = 0;
    const tick = (dt, t) => {
      const ocean = env.ocean, cx = L.x + Math.sin(t * 0.05) * 1.2, cz = L.z + Math.cos(t * 0.05) * 1.2;
      const h = ocean ? ocean.heightAt(cx, cz, t) : 0, hx = ocean ? ocean.heightAt(cx + 1.4, cz, t) - ocean.heightAt(cx - 1.4, cz, t) : 0, hz = ocean ? ocean.heightAt(cx, cz + 1.4, t) - ocean.heightAt(cx, cz - 1.4, t) : 0;
      buoy.position.set(cx, h + 0.05, cz); buoy.rotation.set(Math.atan(hz / 2.8) * 1.4, 0, -Math.atan(hx / 2.8) * 1.4);
      pos.x = cx; pos.y = h; pos.z = cz;
      // the bell is a pendulum driven by the buoy's roll
      const drive = -buoy.rotation.z * 6 + Math.sin(t * 0.9) * 0.4;
      sv += (drive - swing * 9 - sv * 0.9) * Math.min(dt, 0.05); swing += sv * Math.min(dt, 0.05);
      bell.rotation.z = clamp(swing, -0.6, 0.6);
      const sideNow = swing > 0.12 ? 1 : swing < -0.12 ? -1 : 0;
      tollT -= dt;
      if (sideNow && sideNow !== lastSide && tollT <= 0) { tollT = 1.2; env.bell(cx, cz, Math.min(1, Math.abs(sv) * 0.6 + 0.4)); }
      if (sideNow) lastSide = sideNow;
    };
    return { group, solid: null, lightAt: null, pickups, tris: b.tris + bb.tris + s.tris, tick };
  };
  def.far = () => { const b = new P.Batch(); buoyBatch(b, true); const m = b.mesh(); const g = new THREE.Group(); g.add(m); g.position.set(L.x, 0.1, L.z); g.userData.farR = 1700; return g; };
  def.boatGround = (x, z) => (Math.abs(x - pos.x) < 2 && Math.abs(z - pos.z) < 2 && Math.hypot(x - pos.x, z - pos.z) < 1.8 ? 1.5 : null);
  return def;
}

// ---- The Drifter: a raft of logs and net going round in a slow circle; fish under it, terns on it
const RAFT_PERIOD = 9000;   // game seconds for one lap
function raftPose(L, T, out) {
  const a = T / RAFT_PERIOD * TAU;
  out.x = L.x + Math.cos(a) * 320 + 40 * Math.sin(a * 3.1); out.z = L.z + Math.sin(a) * 240; out.yaw = a * 0.5 + 0.3 * Math.sin(a * 5);
  return out;
}
function raft(L, env) {
  const pose = { x: L.x, z: L.z, yaw: 0 };
  const def = { L, R: 6, yMin: -3, yMax: 3, moving: true, loadR: 900 };
  def.solid = (x, y, z) => sdBox(x, y, z, pose.x, 0, pose.z, 3.4, 0.55, 2.3, pose.yaw);
  def.pose = () => raftPose(L, env.gameTime(), pose);
  def.build = function* (ctx) {
    const b = new P.Batch(), rng = mulberry(404);
    const LOG = new THREE.CylinderGeometry(0.42, 0.5, 1, 9, 2, true), END = new THREE.CylinderGeometry(0.5, 0.42, 1, 7), stub = (x, y, z, dx, dy, dz, r, c) => rod(b, x, y, z, x + dx, y + dy, z + dz, r, c, CONE5, 0.1);
    // drift logs: tapered, bleached on the sunny side, dark and slimy at the water, pale broken ends, a stub of a branch here and there
    const log = (ax2, ay, az, bx, by, bz, r, c) => { rod(b, ax2, ay, az, bx, by, bz, r, c, LOG, 0.16); const l = Math.hypot(bx - ax2, by - ay, bz - az), u = [(bx - ax2) / l, (by - ay) / l, (bz - az) / l];
      rod(b, bx - u[0] * 0.05, by - u[1] * 0.05, bz - u[2] * 0.05, bx + u[0] * 0.02, by + u[1] * 0.02, bz + u[2] * 0.02, r * 0.84, '#c2ab84', END); rod(b, ax2 + u[0] * 0.05, ay + u[1] * 0.05, az + u[2] * 0.05, ax2 - u[0] * 0.02, ay - u[1] * 0.02, az - u[2] * 0.02, r, '#b79c74', END); return u; };
    for (let k = 0; k < 9; k++) { const z = (k - 4) * 0.48 + (rng() - 0.5) * 0.15, len = 4 + rng() * 2.8, r = 0.19 + rng() * 0.13, a = (rng() - 0.5) * 0.4, ox = (rng() - 0.5) * 1.2, ca = Math.cos(a), sa = Math.sin(a), y = 0.16 - r * 0.45;
      log(ox - ca * len / 2, y, z + sa * len / 2, ox + ca * len / 2, y + 0.05, z - sa * len / 2, r, ['#7b664c', '#988364', '#a8977a', '#6e5b45'][k % 4]);
      if (k === 0) for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; rod(b, ox - ca * len / 2 + 0.1, y, z + sa * len / 2, ox - ca * len / 2 - 0.3, y + Math.sin(t) * 0.5 + 0.08, z + sa * len / 2 + Math.cos(t) * 0.5, 0.1, '#6a5743', CONE5); }   // one tree still has its root plate
      if (k % 2) stub(ox + ca * len * 0.3, y + r * 0.6, z - sa * len * 0.3, 0.12, 0.3, (rng() - 0.5) * 0.4, 0.07, '#7a664e'); }
    log(-1.6, 0.42, -2.2, -0.8, 0.46, 2.1, 0.2, '#6f5a43'); log(1.4, 0.4, -2, 1.9, 0.38, 2.2, 0.18, '#8f7a5c');               // cross logs
    for (const [x0, x1] of [[-1.6, -0.8], [1.4, 1.9]]) for (let k = 0; k < 6; k++) { const t = (k + 0.6) / 6.4, x = mix(x0, x1, t), z = mix(-2.1, 2.1, t); b.add(P.boxG(), x, 0.38, z, { ry: 0.12 - (k & 1) * 0.3, rz: 0.785, sx: 0.4, sy: 0.4, sz: 0.09, color: k % 3 ? '#b7a478' : '#4f8a86', jitter: 0.15 }); }   // lashings of old rope
    log(0.5, 0.3, 0.2, 0.9, 2.6, -0.4, 0.09, '#6e5a44'); rod(b, 0.62, 1.55, 0.02, 1.7, 0.42, -1.2, 0.018, '#b7a478', CONE3);   // a broken spar with a tail of its rigging
    for (let k = 0; k < 14; k++) b.add(ICO, (rng() - 0.5) * 4, 0.24, (rng() - 0.5) * 3, { ry: rng() * 3, sx: 0.9 + rng() * 0.8, sy: 0.14, sz: 0.6 + rng() * 0.6, color: k % 4 ? (k % 2 ? '#3b6f73' : '#4f8580') : '#b98446', jitter: 0.2 });   // old net in heaps
    for (let k = 0; k < 7; k++) { const x = -1.9 + k * 0.62; rod(b, x, 0.34, 1.7, x + 0.35, -0.75 - (k % 3) * 0.2, 2.35, 0.02, '#4f8580', CONE3); rod(b, x + 0.62, 0.34, 1.7, x + 0.1, -0.7, 2.35, 0.02, '#3b6f73', CONE3); }   // and hanging over the side
    for (const [x, z] of [[-1.7, 2.1], [0.2, 2.2], [1.6, 2.0]]) b.add(OCT, x, 0.12, z, { sx: 0.24, sy: 0.24, sz: 0.24, color: '#c98a4a' });   // cork floats
    b.add(P.boxG(), -1.3, 0.45, 0.6, { ry: 0.4, rz: 0.1, sx: 0.7, sy: 0.45, sz: 0.5, color: '#9c8462' });                     // fish crate
    b.add(P.sphG(), 1.6, 0.38, -0.8, { sx: 0.32, sy: 0.3, sz: 0.3, color: '#6b4a2e' });                                       // a sprouting coconut
    for (let k = 0; k < 4; k++) b.add(CONE5, 1.6 + Math.sin(k * 1.6) * 0.25, 0.75, -0.8 + Math.cos(k * 1.6) * 0.25, { rx: Math.sin(k * 1.6) * 0.7, rz: -Math.cos(k * 1.6) * 0.7, sx: 0.12, sy: 0.8, sz: 0.05, color: '#6f9a4a' });
    for (let k = 0; k < 20; k++) b.add(CONE3, (rng() - 0.5) * 3.8, -0.45 - rng() * 0.6, (rng() - 0.5) * 3.4, { rx: Math.PI + (rng() - 0.5) * 0.4, sx: 0.16, sy: 0.9 + rng() * 1.2, sz: 0.05, color: k % 2 ? '#8a7a2e' : '#a8913a' });   // weed hanging under it
    for (let k = 0; k < 16; k++) b.add(ICO, (rng() - 0.5) * 4.2, -0.2, (rng() - 0.5) * 3, { sx: 0.12, sy: 0.25, sz: 0.12, color: '#d8d2c2' });   // goose barnacles
    const perch = [[-2, 0.35, -1.6], [-0.6, 0.42, 1.8], [0.9, 2.6, -0.4], [2.2, 0.36, 1.2], [-2.6, 0.3, 0.5]];
    for (const [x, y, z] of perch) perchedBird(b, x, y, z, rng() * TAU, 0.75, '#8a8c90');
    if (ctx.clock.over()) yield;
    const lp = { x: 1.2, y: 0.32, z: -0.6 };
    const pk = { id: 'lm-bottle', x: 0, y: 0.3, z: 0, kind: 'note', note: 'lm-bottle', label: 'take the bottle from the net', local: lp, draw: (q) => P.bottle(q, lp.x, lp.y, lp.z, 0.8) };
    const group = new THREE.Group(); group.add(b.mesh()); group.matrixAutoUpdate = true;
    const tick = (dt, t) => {
      def.pose(); const oc = env.ocean, h = oc ? oc.heightAt(pose.x, pose.z, t) : 0;
      const hx = oc ? oc.heightAt(pose.x + 2, pose.z, t) - oc.heightAt(pose.x - 2, pose.z, t) : 0;
      group.position.set(pose.x, h - 0.08, pose.z); group.rotation.set(0, pose.yaw, -Math.atan(hx / 4) * 0.8);
      const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
      pk.x = pose.x + lp.x * c + lp.z * s; pk.z = pose.z - lp.x * s + lp.z * c; pk.y = h + lp.y;
    };
    tick(0, env.time());
    return { group, solid: def.solid, lightAt: null, pickups: [pk], tris: b.tris, tick };
  };
  def.boatGround = (x, z) => (Math.abs(x - pose.x) < 4 && Math.abs(z - pose.z) < 4 && Math.hypot(x - pose.x, z - pose.z) < 3.4 ? 1.2 : null);
  return def;
}

// ---- White Horses: a reef crest breaking the surface; surf on it, the brig's jettisoned guns at its foot
function foamRibbon(lines, w, y, opacity) {
  const pos = [], idx = [];
  for (const Ln of lines) {
    const pts = resample(Ln.pts, 2.5, Ln.closed); if (!pts || pts.length < 2) continue;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i], [x2, z2] = pts[Math.min(pts.length - 1, i + 1)], [x0, z0] = pts[Math.max(0, i - 1)];
      let nx = -(z2 - z0), nz = x2 - x0; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const base = pos.length / 3; pos.push(x - nx * w, y, z - nz * w, x + nx * w, y, z + nz * w);
      if (i > 0) idx.push(base - 2, base, base - 1, base - 1, base, base + 1);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeBoundingSphere();
  const m = new THREE.MeshBasicMaterial({ color: '#f4fbff', transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); cutMesh(m);   // (one pass: it lies flat and all one colour, so nothing of it is behind anything of it)
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.name = 'lm-foam';
  const day = m.color.clone();   // (unlit: at night foam is grey by the moon, not white: it shone round the arches and the cave mouths)
  // (one plain sheet, meant for above: from under the water it was a pale window hung in the sea)
  mesh.userData.tick = (t) => { if (mesh.userData.sea) mesh.position.y = SEA.y; m.visible = SHARED.uw.value.x < 0.5; const n = SHARED.night.value; m.color.copy(day).multiplyScalar(1 - 0.72 * n); m.opacity = opacity * (0.75 + 0.25 * Math.sin(t * 0.9)) * (1 - 0.2 * n); };
  return mesh;
}
let LINES_CACHE = {};
function breaker(L, env) {
  const rot = 0.5, c = Math.cos(rot), s = Math.sin(rot);
  const W = (u, v) => ({ x: L.x + u * c - v * s, z: L.z + u * s + v * c });   // u along the crest, v across (+v the lee side)
  const def = { L, R: 90, yMin: -26, yMax: 3, solid: null };
  def.build = function* (ctx) {
    const pace = { due: () => ctx.clock.over(), resume() {} };
    let lines = LINES_CACHE[L.id]; if (!lines) { lines = (yield* traceLines((x, z) => env.G(x, z), { x: L.x, z: L.z }, 95, 2, pace, 0)).lines; LINES_CACHE[L.id] = lines; }
    const group = new THREE.Group();
    const sw = yield* swashMesh(lines, (x, z) => env.G(x, z), { pace, maxReach: 3.6 }); if (sw) group.add(sw);
    const foam = foamRibbon(lines, 2.2, 0.12, 0.55); if (foam) { foam.userData.sea = true; group.add(foam); }
    const b = new P.Batch(), rng = mulberry(505), caps = [];
    // the crest: heads of old reef rock, undercut at the tide and dark where they stay wet, broken plates between them; live coral down the flanks
    const head = (x, g, z, r) => { const top = Math.max(0.35, g) + r * 0.42, ry = rng() * 6, k = 0.7 + rng() * 0.4, c = rng() < 0.5 ? '#a0967f' : '#8a826f', a = rng() * TAU;
      b.add(ICO, x, g + 0.05, z, { ry, sx: r * 1.3, sy: Math.max(0.6, (top - g) * 1.7), sz: r * 1.3 * k, color: '#47463a', jitter: 0.2 });                     // the wet foot, eaten back
      b.add(ICO, x, top, z, { ry, rx: (rng() - 0.5) * 0.3, order: 'YXZ', sx: r * 2, sy: r * 0.72, sz: r * 2 * k, color: c, jitter: 0.2 });                     // the overhanging cap
      b.add(ICO, x + Math.sin(a) * r * 0.55, top + r * 0.06, z + Math.cos(a) * r * 0.5, { ry: ry + 1, sx: r * 1.2, sy: r * 0.7, sz: r * 1.05, color: '#beb59f', jitter: 0.16 }); };
    for (let k = 0; k < 90; k++) { const p = W((rng() - 0.5) * 146, (rng() - 0.5) * 15), g = env.G(p.x, p.z); if (g < -0.7) continue;
      if (k % 3 === 0) head(p.x, g, p.z, 0.5 + rng() * 0.5); else for (let i = 0; i < 3; i++) b.add(BLOCKS[0], p.x + (rng() - 0.5) * 2.4, g + 0.08, p.z + (rng() - 0.5) * 2.4, { ry: rng() * 6, rx: (rng() - 0.5) * 0.4, sx: 0.5 + rng() * 0.8, sy: 0.16 + rng() * 0.2, sz: 0.4 + rng() * 0.6, color: ['#e0d9c6', '#c9bfa8', '#a69d88'][i], jitter: 0.1 }); }
    if (ctx.clock.over()) yield;
    // table corals and stubby branches where the surf breaks, boulder corals lower down (drawn from simpler shapes: there are a lot of them)
    const DOME = new THREE.SphereGeometry(0.5, 8, 4, 0, TAU, 0, 1.9), RC = ['#c9707a', '#d99a58', '#8f72b4', '#6aa48e', '#d8c878', '#b98a5e'];
    for (let k = 0; k < 170; k++) {
      const p = W((rng() - 0.5) * 170, (rng() - 0.5) * 90), g = env.G(p.x, p.z), sz = 0.7 + rng() * 1.0, c = RC[(rng() * 6) | 0]; if (g > -1.3 || g < -16) continue;
      if (g > -6 && rng() < 0.45) { b.add(CONE5, p.x, g + 0.2 * sz, p.z, { rx: Math.PI, sx: 0.5 * sz, sy: 0.6 * sz, sz: 0.5 * sz, color: '#6d6a55' }); b.add(P.coneG(), p.x, g + 0.52 * sz, p.z, { rx: Math.PI + (rng() - 0.5) * 0.25, ry: rng() * 6, sx: 1.7 * sz, sy: 0.3 * sz, sz: 1.5 * sz, color: c, jitter: 0.16 }); }
      else if (rng() < 0.5) for (let i = 0; i < 6; i++) { const a = i * 1.05 + rng() * 0.6; b.add(CONE3, p.x + Math.sin(a) * 0.25 * sz, g + 0.35 * sz, p.z + Math.cos(a) * 0.25 * sz, { rx: Math.cos(a) * 0.5, rz: -Math.sin(a) * 0.5, sx: 0.3 * sz, sy: 0.75 * sz, sz: 0.3 * sz, color: c, jitter: 0.12 }); }
      else { b.add(DOME, p.x, g + 0.1 * sz, p.z, { ry: rng() * 6, sx: 1.3 * sz, sy: 0.95 * sz, sz: 1.15 * sz, color: c, jitter: 0.22 }); }
      if ((k & 15) === 15 && ctx.clock.over()) yield;
    }
    // the guns: six cannons and a pile of ballast stones on the lee slope
    const gun = (u, v, a) => {
      const p = W(u, v), g = env.G(p.x, p.z), fx = Math.sin(a), fz = Math.cos(a);
      b.add(P.cylG(), p.x, g + 0.32, p.z, { ry: a, rx: Math.PI / 2, rz: 0.08, order: 'YXZ', sx: 0.55, sy: 2.6, sz: 0.55, color: '#4a3f38', jitter: 0.15 });
      b.add(P.sphG(), p.x - fx * 1.35, g + 0.32, p.z - fz * 1.35, { sx: 0.5, sy: 0.5, sz: 0.5, color: '#4a3f38' });
      b.add(P.cylG(), p.x + fx * 1.3, g + 0.32, p.z + fz * 1.3, { ry: a, rx: Math.PI / 2, order: 'YXZ', sx: 0.62, sy: 0.18, sz: 0.62, color: '#3f3530' });
      if (rng() < 0.7) P.coral(b, p.x, g + 0.4, p.z, 0.45, rng);
      caps.push({ ax: p.x - fx * 1.3, ay: g + 0.32, az: p.z - fz * 1.3, bx: p.x + fx * 1.3, by: g + 0.32, bz: p.z + fz * 1.3, r: 0.32 });
    };
    const guns = [[-8, 34, 0.3], [-3, 37, 1.9], [3, 35, 0.9], [8, 39, 2.6], [-12, 41, 1.2], [14, 36, 0.1]];
    for (const [u, v, a] of guns) gun(u, v, a);
    const bp = W(2, 44), bg = env.G(bp.x, bp.z);
    for (let k = 0; k < 40; k++) { const a = rng() * TAU, r = rng() * 3.2; b.add(ICO, bp.x + Math.sin(a) * r, bg + 0.2 + rng() * 0.3, bp.z + Math.cos(a) * r, { ry: rng() * 3, sx: 0.5 + rng() * 0.4, sy: 0.35, sz: 0.4 + rng() * 0.3, color: '#6d6c66' }); }
    if (ctx.clock.over()) yield;
    group.add(b.mesh());
    // spray thrown up where the swell breaks on the windward edge
    const em = []; for (let k = 0; k < 14; k++) { const p = W((k / 13 - 0.5) * 120, -5); em.push(p.x, 0.2, p.z); }
    const spray = particles(em, 3, { life: 3.2, rise: 2.4, size: [1.2, 4.5], spread: 2.5, alpha: 0.55, color: '#f4fbff', fade: [400, 900], drift: [0, 0], nightDim: 0.6, seed: 9 });
    group.add(spray);
    const gp = { x: bp.x + 1.2, z: bp.z - 0.8 }, gpy = env.G(gp.x, gp.z) + 0.35;
    const pickups = [{ id: 'wh-goblet', x: gp.x, y: gpy, z: gp.z, kind: 'loot', loot: 'goblet', label: 'take the silver goblet', draw: (q) => P.goblet(q, gp.x, gpy - 0.05, gp.z) }];
    return { group, solid: shapesSolid(caps, [], []), lightAt: null, pickups, tris: b.tris + (sw ? 2000 : 0) + spray.userData.tris, ticks: [foam, spray].filter(Boolean) };
  };
  def.farGen = function* (ctx) {
    const lines = LINES_CACHE[L.id] || (yield* traceLines((x, z) => env.G(x, z), { x: L.x, z: L.z }, 95, 4, { due: () => ctx.clock.over(), resume() {} }, 0)).lines;
    LINES_CACHE[L.id] = LINES_CACHE[L.id] || lines;
    const m = foamRibbon(lines, 3.2, 0.25, 0.85); if (m) { m.userData.farR = 2600; m.userData.sea = true; } return m;
  };
  def.far = () => runToEnd(def.farGen({ clock: { over: () => false } }));
  return def;
}

// ---- Smoke Water: steam over hot springs on a shallow bank (the plume is the far version too)
function steam(L, env) {
  const def = { L, R: 45, yMin: -10, yMax: 2, solid: null };
  const vents = STEAM_VENTS.map(([ox, oz]) => ({ x: L.x + ox, z: L.z + oz }));
  def.build = function* (ctx) {
    const b = new P.Batch(), rng = mulberry(606);
    for (const v of vents) {
      const g = env.G(v.x, v.z);
      for (let k = 0; k < 22; k++) { const a = rng() * TAU, r = 3 + rng() * 6, x = v.x + Math.sin(a) * r, z = v.z + Math.cos(a) * r, gg = env.G(x, z);
        b.add(ICO, x, gg + 0.1, z, { ry: rng() * 3, sx: 0.8 + rng() * 1.4, sy: 0.3 + rng() * 0.4, sz: 0.8 + rng() * 1.2, color: ['#e9e4d6', '#e0d08a', '#cfa648', '#b06a34', '#6e4a34', '#4d443c'][clamp(Math.floor((r - 3) + rng() * 1.4 - 0.2), 0, 5)], jitter: 0.12 }); }   // sinter, coloured in rings by the heat: white at the vent, yellow, orange, then plain dark rock
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, x = v.x + Math.sin(a) * 2.4, z = v.z + Math.cos(a) * 2.4; P.rocks(b, x, env.G(x, z) - 0.2, z, 1.4, rng, '#5a4e44'); }
      for (let k = 0; k < 4; k++) { const a = k * 1.7 + v.x, r = 0.7 + k * 0.45, h = 1.7 - k * 0.3, x = v.x + Math.sin(a) * r, z = v.z + Math.cos(a) * r; b.add(CONE5, x, env.G(x, z) + h * 0.42, z, { ry: a, rx: 0.08, sx: 1.0, sy: h, sz: 0.9, color: k % 2 ? '#d8cfae' : '#c2a868', jitter: 0.2 }); }   // small spires over the vent
      b.add(P.cylG(), v.x, g + 0.05, v.z, { sx: 5.5, sy: 0.08, sz: 5.5, color: '#f0ead2', jitter: 0.2 });   // white bacterial mat
      if (ctx.clock.over()) yield;
    }
    const group = new THREE.Group(); group.add(b.mesh());
    const em = []; for (const v of vents) em.push(v.x, env.G(v.x, v.z) + 0.3, v.z);
    const bubbles = particles(em, 30, { life: 5, rise: -em[1] + 0.2, size: [0.12, 0.3], spread: 0.9, alpha: 0.9, color: '#e8fbff', fade: [25, 60], swirl: 2, seed: 21, order: 0 });
    group.add(bubbles);
    const v0 = vents[0], pg = env.G(v0.x + 2.5, v0.z + 1);
    const pickups = [{ id: 'sw-glass', x: v0.x + 2.5, y: pg, z: v0.z + 1, kind: 'loot', loot: 'obsidian', label: 'take the lump of ember glass', draw: (q) => P.obsidian(q, v0.x + 2.5, pg, v0.z + 1, 0.4) }];
    return { group, solid: null, lightAt: null, pickups, tris: b.tris + bubbles.userData.tris, ticks: [bubbles] };
  };
  def.far = () => {
    const em = []; for (const v of vents) em.push(v.x, 0.2, v.z);
    const p = particles(em, 22, { life: 14, rise: 34, size: [4, 16], spread: 5, alpha: 0.22, color: '#eef2f2', fade: [3200, 4200], drift: [10, -6], nightDim: 0.7, seed: 3, order: 9, name: 'lm-steam' });
    p.userData.farR = 4200; p.userData.always = true;
    return p;
  };
  return def;
}

// ---- The Turning: a slow whirlpool over a funnel in a bank; it pulls at boats and swimmers; lost things at the bottom
const WHIRL_R = 52;
function whirlMaterial() {
  return cutFlat(new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNight: SHARED.night },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform float uNight; varying vec2 vP;
      void main(){ float r = length(vP) / ${WHIRL_R.toFixed(1)}; float a = atan(vP.y, vP.x);
        float spin = a * 3.0 + log(max(r, 0.02)) * 7.0 + uTime * 0.9;
        float streak = smoothstep(0.55, 0.95, sin(spin) * 0.5 + 0.5 + 0.25 * sin(a * 11.0 + r * 30.0 - uTime * 2.0));
        float ring = smoothstep(1.0, 0.75, r) * smoothstep(0.03, 0.2, r);
        float eye = 1.0 - smoothstep(0.0, 0.16, r);
        vec3 col = mix(mix(vec3(0.05, 0.22, 0.28), vec3(0.92, 0.98, 1.0), streak), vec3(0.02, 0.1, 0.13), eye);   // dark turning water, foam streaks, a black eye
        float alpha = (ring * (0.28 + 0.6 * streak) + eye * 0.7) * (1.0 - 0.4 * uNight);
        if (alpha < 0.01) discard; gl_FragColor = vec4(col, alpha); }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  }), '(modelMatrix * vec4(position, 1.0)).xyz');
}
function whirlpool(L, env) {
  const def = { L, R: 55, yMin: -38, yMax: 2, solid: null };
  def.build = function* (ctx) {
    const b = new P.Batch(), rng = mulberry(707), gb = env.G(L.x, L.z);
    for (let k = 0; k < 30; k++) { const a = rng() * TAU, r = rng() * 7, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, g = env.G(x, z);
      if (k % 3 === 0) { const t = a * 3.7 + k, l = 0.9 + rng() * 0.7, dx = Math.sin(t) * l, dz = Math.cos(t) * l, c = ['#6a5642', '#7d6c55', '#53483a'][(k / 3) % 3]; rod(b, x - dx, env.G(x - dx, z - dz) + 0.12, z - dz, x + dx, env.G(x + dx, z + dz) + 0.1, z + dz, 0.09 + rng() * 0.08, c); if (k % 2) rod(b, x, g + 0.15, z, x + dz * 0.5, g + 0.75, z - dx * 0.5, 0.06, c, CONE5); }   // drowned timber, lying as it fell
      else if (k % 3 === 1) P.bottle(b, x, g, z, rng() * 6);
      else P.rocks(b, x, g - 0.1, z, 0.8, rng, '#6f6c66'); }
    P.anchor(b, L.x + 4, env.G(L.x + 4, L.z - 2), L.z - 2, 2.1, 0.8);
    rod(b, L.x - 3, gb + 0.2, L.z + 3, L.x - 0.5, gb + 0.1, L.z + 5.5, 0.06, '#9a7a54'); b.add(P.boxG(), L.x - 0.2, gb + 0.1, L.z + 5.8, { ry: 0.8, sx: 0.4, sy: 0.05, sz: 0.9, color: '#9a7a54' });   // an oar
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); group.add(b.mesh());
    const em = []; for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; em.push(L.x + Math.sin(a) * 30, -14, L.z + Math.cos(a) * 30); }
    const sand = particles(em, 10, { life: 9, rise: -14, size: [0.4, 1.4], spread: 16, swirl: 3.5, alpha: 0.35, color: '#d8ccb0', fade: [30, 70], seed: 31, order: 0 });
    group.add(sand);
    const cp = { x: L.x + 1.5, z: L.z - 1 }, cy = env.G(cp.x, cp.z);
    const pickups = [{ id: 'tn-compass', x: cp.x, y: cy, z: cp.z, kind: 'loot', loot: 'compass', label: 'take the brass compass', draw: (q) => P.compassProp(q, cp.x, cy, cp.z, 0.6) }];
    return { group, solid: null, lightAt: null, pickups, tris: b.tris + sand.userData.tris, ticks: [sand] };
  };
  def.far = () => {
    const grp = new THREE.Group(); grp.name = 'lm-whirl';
    const g2 = new THREE.CircleGeometry(WHIRL_R, 64);   // xy plane: the shader reads position.xy; the mesh lays it flat
    const mat = whirlMaterial(), disc = new THREE.Mesh(g2, mat); disc.rotation.x = -Math.PI / 2; disc.renderOrder = 4; grp.add(disc);
    // driftwood going round
    const pb = new P.Batch(); pb.add(P.boxG(), 0, 0, 0, { sx: 0.35, sy: 0.12, sz: 2.2, color: '#8a7356' });
    const plank = pb.mesh(), planks = new THREE.InstancedMesh(plank.geometry, rockMaterial(), 7); planks.frustumCulled = false; grp.add(planks);
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
    grp.userData.farR = 1500; grp.userData.always = true;   // the turning water is the place itself: shown near and far
    grp.userData.tick = (t) => {
      mat.uniforms.uTime.value = t;
      const oc = env.ocean, h = oc ? oc.heightAt(L.x, L.z, t) : 0;
      disc.position.set(L.x, h + 0.3, L.z);
      for (let i = 0; i < 7; i++) { const r = 8 + i * 6, a = t * (2.2 / r) + i * 2.1, x = L.x + Math.cos(a) * r, z = L.z + Math.sin(a) * r;
        _e.set(0, -a, 0.1 * Math.sin(t + i)); _q.setFromEuler(_e); _m.compose(_p.set(x, (oc ? oc.heightAt(x, z, t) : 0) + 0.05, z), _q, _s); planks.setMatrixAt(i, _m); }
      planks.instanceMatrix.needsUpdate = true;
    };
    return grp;
  };
  return def;
}

// ---------------------------------------------------------------------------------------------------------------------
// What the places under the sea are built from: skins over a grid of points, so that rock, bone and shell have a shape of their own and
// share one vertex a corner (cheap), and a list of what is hard, so the collider is the very shape that is drawn.
// ---------------------------------------------------------------------------------------------------------------------
const lerpCol = (out, a, b, t, k = 1) => { setMix(out, a, b, t); out[0] *= k; out[1] *= k; out[2] *= k; return out; };
/** A skin over rows x cols points, closed round each row. at(i, j) -> [x, y, z]; the columns go round with x = sin, z = cos seen from the
 *  end the rows start at. top / bot: a point that closes the last / first row. col(i, j, ny, out) colours a vertex. */
function skin(b, rows, cols, at, col, top = null, bot = null) {
  const base = b.pos.length / 3, P2 = [], out = [0, 0, 0]; for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) P2.push(at(i, j));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const p = P2[i * cols + j], l = P2[i * cols + (j + cols - 1) % cols], r = P2[i * cols + (j + 1) % cols], u = i + 1 < rows ? P2[(i + 1) * cols + j] : top || p, d = i ? P2[(i - 1) * cols + j] : bot || p;
    const ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = u[0] - d[0], by = u[1] - d[1], bz = u[2] - d[2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const q = Math.hypot(nx, ny, nz) || 1; nx /= q; ny /= q; nz /= q;
    col(i, j, ny, out); b.pos.push(p[0], p[1], p[2]); b.nor.push(nx, ny, nz); b.col.push(out[0], out[1], out[2]);
    if (i + 1 < rows) { const a = base + i * cols + j, c = base + i * cols + (j + 1) % cols; b.idx.push(a, c, c + cols, a, c + cols, a + cols); }
  }
  for (const [e, i, s] of [[top, rows - 1, 1], [bot, 0, -1]]) if (e) {
    const k = b.pos.length / 3, a = P2[i * cols], c = P2[i * cols + (cols / 3 | 0)], d = P2[i * cols + (2 * cols / 3 | 0)], u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; const q = (Math.hypot(nx, ny, nz) || 1) * s;
    col(s > 0 ? rows : -1, 0, ny / q, out); b.pos.push(e[0], e[1], e[2]); b.nor.push(nx / q, ny / q, nz / q); b.col.push(out[0], out[1], out[2]);
    for (let j = 0; j < cols; j++) { const p = base + i * cols + j, r = base + i * cols + (j + 1) % cols; if (s > 0) b.idx.push(p, r, k); else b.idx.push(p, k, r); }
  }
}
/** What is hard at a place: forms (upright solids given by a radius at every bearing and height), capsules and plain functions. */
class Hard {
  constructor() { this.list = []; this.drawn = []; }
  /** note that what has been added to batch b since `from` (b.idx.length) is drawn by a hard thing: the look script's check mode reads it */
  mark(b, from) { this.drawn.push([from, b.idx.length]); }
  fn(x, y, z, r, d) { this.list.push({ x, y, z, r, d }); }
  cap(ax, ay, az, bx, by, bz, r) { this.fn((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, Math.hypot(bx - ax, by - ay, bz - az) / 2 + r, (x, y, z) => sdCapsule(x, y, z, ax, ay, az, bx, by, bz, r)); }
  /** An upright solid and its skin. F: { x, z, y0 (its foot), h, R(a, t) radius at bearing a and height t (0..1), off(t) -> [ox, oz] where its middle has
   *  leant to, rows (heights t, rising to 1), cols, angles (else even), color(a, t, ny, x, y, z, out) }. */
  form(b, F) {
    const { x, z, y0, h, R, rows, cols } = F, from = b.idx.length, O = [0, 0], off = F.off || (() => O), A = F.angles || Array.from({ length: cols }, (_, j) => j / cols * TAU);
    const o1 = off(1), top = [x + o1[0], y0 + h, z + o1[1]]; let far = 0;
    skin(b, rows.length, cols, (i, j) => { const t = rows[i], r = R(A[j], t), o = off(t); far = Math.max(far, r + Math.hypot(o[0], o[1])); return [x + o[0] + Math.sin(A[j]) * r, y0 + t * h, z + o[1] + Math.cos(A[j]) * r]; },
      (i, j, ny, out) => { const t = i < rows.length ? rows[i] : 1, r = i < rows.length ? R(A[j], t) : 0; F.color(A[j], t, ny, x + Math.sin(A[j]) * r, y0 + t * h, z + Math.cos(A[j]) * r, out); }, top);
    this.mark(b, from);
    this.fn(x, y0 + h / 2, z, Math.hypot(far, h / 2), (px, py, pz) => {
      const t = clamp((py - y0) / h, 0, 1), o = off(t), dx = px - x - o[0], dz = pz - z - o[1], a = Math.atan2(dx, dz), r = R(a, t), q = Math.hypot(dx, dz) - r, s = (R(a, Math.min(1, t + 0.04)) - R(a, Math.max(0, t - 0.04))) / (0.08 * h), k = 1 / Math.sqrt(1 + s * s), over = py - y0 - h;
      return over > 0 ? Math.hypot(Math.max(q, 0), over) : Math.max(q * k, over);
    });
  }
  get solid() {
    const L = this.list; if (!L.length) return null;
    return (x, y, z) => { let d = 1e9; for (let i = 0; i < L.length; i++) { const e = L[i], far = Math.hypot(x - e.x, y - e.y, z - e.z) - e.r; if (far > 1.5) { if (far < d) d = far; continue; } const q = e.d(x, y, z); if (q < d) d = q; } return d; };
  }
}
/** A bent, tapering tube along pts; w(t) -> [half width across, half width along the other way]; ref: a direction never along it. */
function tube(b, pts, w, seg, col, ref = [0, 1, 0]) {
  const n = pts.length, F = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)]; let tx = c[0] - a[0], ty = c[1] - a[1], tz = c[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
    let sx = ty * ref[2] - tz * ref[1], sy = tz * ref[0] - tx * ref[2], sz = tx * ref[1] - ty * ref[0]; const m = Math.hypot(sx, sy, sz) || 1; sx /= m; sy /= m; sz /= m; return [sx, sy, sz, sy * tz - sz * ty, sz * tx - sx * tz, sx * ty - sy * tx]; });
  skin(b, n, seg, (i, j) => { const a = -j / seg * TAU, c = Math.cos(a), s = Math.sin(a), [u, v] = w(i / (n - 1)), f = F[i], p = pts[i]; return [p[0] + f[0] * c * u + f[3] * s * v, p[1] + f[1] * c * u + f[4] * s * v, p[2] + f[2] * c * u + f[5] * s * v]; },
    typeof col === 'function' ? (i, j, ny, out) => col(clamp(i / (n - 1), 0, 1), ny, out, j) : (i, j, ny, out) => lerpCol(out, col, col, 0, 0.94 + 0.05 * ((i * 7 + j * 3) % 4)), pts[n - 1], pts[0]);
}
/** A three-sided spike from its foot to its tip (3 triangles), each end its own colour: blades, branches, small worms. flat: thinner one way. */
function spike(b, ax, ay, az, bx, by, bz, r, c0, c1, flat = 1) {
  const base = b.pos.length / 3, A = P.C(c0), B2 = P.C(c1), t = ax * 3.1 + az * 1.7; b.pos.push(bx, by, bz); b.nor.push(0, 1, 0); b.col.push(B2.r, B2.g, B2.b);
  for (let k = 0; k < 3; k++) { const a = t + k / 3 * TAU, s = Math.sin(a), c = Math.cos(a) * flat; b.pos.push(ax + s * r, ay, az + c * r); b.nor.push(s * 0.8, 0.6, c * 0.8); b.col.push(A.r, A.g, A.b); }
  b.idx.push(base + 1, base + 2, base, base + 2, base + 3, base, base + 3, base + 1, base);
}
/** An uneven patch lying on the sea bed: drifted silt (h high in the middle, its edge going under the sand), a mat, a stain. c0 middle, c1 edge
 *  (null: the colour of the sea bed right there). */
function patch(b, env, x, z, r, h, c0, c1, rng, seg = 9, sq = 1, turn = 0) {
  const base = b.pos.length / 3, out = [0, 0, 0], ph = rng() * 6, cs = Math.cos(turn), sn = Math.sin(turn);
  const gx = env.G(x + r, z) - env.G(x - r, z), gz = env.G(x, z + r) - env.G(x, z - r), l = Math.hypot(gx, 2 * r, gz), bed = [0, 0, 0]; if (!c0 || !c1) env.sand(x, z, bed);   // one slope and one sand for the whole patch: they change slowly
  const put = (px, pz, up, c) => { b.pos.push(px, env.G(px, pz) + up, pz); b.nor.push(-gx / l, 2 * r / l, -gz / l); if (c) lerpCol(out, c, c, 0, 0.93 + 0.14 * rng()); b.col.push(...(c ? out : bed)); };
  put(x, z, h, c0);
  for (const [q, up] of [[0.55, h * 0.72 + 0.01], [1, -0.05]]) for (let j = 0; j < seg; j++) { const a = j / seg * TAU, rr = r * q * (0.8 + 0.22 * Math.sin(a * 2 + ph) + 0.16 * Math.sin(a * 5 + ph * 2)), u = Math.sin(a) * rr, v = Math.cos(a) * rr * sq; put(x + u * cs + v * sn, z - u * sn + v * cs, up, q < 1 ? c0 : c1); }
  for (let j = 0; j < seg; j++) { const k = (j + 1) % seg, a = base + 1 + j, c = base + 1 + k; b.idx.push(base, a, c, a, a + seg, c + seg, a, c + seg, c); }
}
/** Broken stone lying about: n blocks round (x, z) within r, sunk a little into the bed. */
function rubble(b, env, x, z, r, n, s, rng, cols, inner = 0) {
  for (let k = 0; k < n; k++) { const a = rng() * TAU, q = r * (inner + (1 - inner) * Math.sqrt(rng())), px = x + Math.sin(a) * q, pz = z + Math.cos(a) * q, m = s * (0.35 + rng() * rng() * 0.9); b.add(BLOCKS[(rng() * 3) | 0], px, env.G(px, pz) + m * 0.12, pz, { ry: rng() * 6, rx: (rng() - 0.5) * 0.7, rz: (rng() - 0.5) * 0.5, sx: m * (1 + rng() * 0.6), sy: m * (0.45 + rng() * 0.3), sz: m, color: cols[(rng() * cols.length) | 0], jitter: 0.1 }); }
}
// Corals and sponges, each with its own way of growing. Paler where it grows and catches the light, dark at the foot.
/** A boulder coral: a domed head, a little lumpy. 40 triangles. The big ones are hard where a list is given. */
function boulderCoral(b, x, y, z, s, rng, c, dark, hard = null) { const from = b.idx.length, ph = rng() * 6, k = 0.8 + rng() * 0.35, R = [[-0.1, 0.78], [0.22, 1], [0.6, 0.72]]; skin(b, 3, 8, (i, j) => { const a = j / 8 * TAU, r = R[i][1] * s * (1 + 0.1 * Math.sin(a * 3 + ph)); return [x + Math.sin(a) * r, y + R[i][0] * s * k, z + Math.cos(a) * r * 0.9]; }, (i, j, ny, out) => lerpCol(out, dark, c, [0, 0.6, 0.95, 1][i], 0.94 + 0.12 * ((i * 5 + j * 3) % 4) / 3), [x, y + s * 0.8 * k, z]); if (hard && s > 0.75) { hard.mark(b, from); hard.fn(x, y + 0.2 * s, z, s * 1.1, (px, py, pz) => sdEllipsoid(px, py, pz, x, y + 0.15 * s * k, z, s, s * 0.7 * k, s * 0.9)); } }
/** A thicket of forking branches with pale tips. 9 triangles a stem. */
function branchCoral(b, x, y, z, s, rng, c, dark, tip, n = 6) {
  for (let k = 0; k < n; k++) { const a = k * 2.4 + rng() * 0.5, l = 0.2 + 0.8 * Math.sqrt(k / n), q = s * l * 0.62, h = s * (1 - 0.5 * l * l + rng() * 0.15), at = (t, da, w) => [x + Math.sin(a + da) * q * (0.2 + 0.8 * t) * w, y - 0.06 + h * t, z + Math.cos(a + da) * q * (0.2 + 0.8 * t) * w], f = at(0, 0, 1), m = at(0.42, 0, 1);
    spike(b, ...f, ...at(1, 0, 1), s * 0.085, k % 3 ? c : dark, tip); spike(b, ...m, ...at(0.9, 0.55, 1.15), s * 0.06, c, tip); spike(b, ...m, ...at(0.8, -0.5, 1.3), s * 0.06, c, tip); }
}
const PADDLE = (() => { const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position; g.deleteAttribute('uv'); for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5; p.setXYZ(i, p.getX(i) * (y ? 1 : 0.24), y * (p.getX(i) > 0 ? 1 : 0.82), p.getZ(i) * (y ? 0.5 : 1)); } g.computeVertexNormals(); return g; })();
// one flat branch of elkhorn: narrow at the foot, spreading, its end parted into blunt fingers, cupped a little; both faces (14 triangles)
const ELK = (() => { const o = [[-0.13, 0], [0.13, 0], [0.33, 0.45], [0.52, 0.76], [0.36, 0.98], [0.1, 0.8], [-0.16, 1], [-0.5, 0.7]], pos = [], nor = [], idx = []; for (const f of [1, -1]) { const base = pos.length / 3; for (const [x, y] of [[0, 0.42], ...o]) { pos.push(x, y, x * x * 0.55 + (f < 0 ? -0.05 : 0)); const l = Math.hypot(x * 1.1, 1); nor.push(-x * 1.1 / l * f, 0.15 * f, f / l); } for (let i = 1; i <= 8; i++) { const j = i % 8 + 1; if (i === 1) continue; if (f > 0) idx.push(base, base + i, base + j); else idx.push(base, base + j, base + i); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g; })();
/** Broad flattened branches held up to the light, the way elkhorn grows. */
function elkCoral(b, x, y, z, s, rng, c, dark) { const n = 4 + (rng() * 3 | 0); b.add(CONE5, x, y + 0.14 * s, z, { sx: 0.6 * s, sy: 0.6 * s, sz: 0.6 * s, color: dark, jitter: 0.1 }); for (let k = 0; k < n; k++) { const a = k / n * TAU + rng() * 0.7, l = 0.7 + rng() * 0.45; b.add(ELK, x + Math.sin(a) * 0.08 * s, y + 0.12 * s, z + Math.cos(a) * 0.08 * s, { ry: a, rx: 0.65 + rng() * 0.45, order: 'YXZ', sx: 0.85 * s, sy: s * l, sz: 0.8 * s, color: c, jitter: 0.12 }); } }
/** Thin plates one above the other, for the walls and the deeper reef. 16 triangles a plate. */
const DRUMLET = new THREE.CylinderGeometry(0.46, 0.5, 1, 9);   // a length of something round
const PLATE = (() => { const g = new THREE.CylinderGeometry(0.5, 0.12, 1, 8, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.13 * Math.sin(a * 3 + 1); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.setIndex(Array.from(g.index.array).slice(0, 72)); return g; })();
function plateCoral(b, x, y, z, s, rng, c, dark, n = 3) { for (let k = 0; k < n; k++) { const a = rng() * TAU, q = 0.25 * s * (k ? 1 : 0.2); b.add(PLATE, x + Math.sin(a) * q, y + (0.12 + k * 0.24) * s, z + Math.cos(a) * q, { ry: rng() * 6, rx: (rng() - 0.5) * 0.3, sx: s * (1.35 - k * 0.3), sy: 0.22 * s, sz: s * (1.15 - k * 0.25), color: k % 2 ? dark : c, jitter: 0.16 }); } }
/** A cluster of tube sponges. 15 triangles a tube. */
function tubeSponge(b, x, y, z, s, rng, c, dark, n = 4) { for (let k = 0; k < n; k++) { const a = k / n * TAU + rng(), h = s * (0.6 + rng() * 0.7), q = 0.16 * s + rng() * 0.1 * s; tube5(b, x + Math.sin(a) * q, y, z + Math.cos(a) * q, x + Math.sin(a) * q * 2.1, y + h, z + Math.cos(a) * q * 2.1, 0.11 * s, c, dark); } }
function tube5(b, ax, ay, az, bx, by, bz, r, c, dark) { const base = b.pos.length / 3, A = P.C(dark), B2 = P.C(c); for (const [px, py, pz, q, C] of [[ax, ay, az, r * 0.75, A], [bx, by, bz, r, B2], [bx, by - r * 0.6, bz, r * 0.7, A]]) for (let k = 0; k < 5; k++) { const a = k / 5 * TAU, s = Math.sin(a), c2 = Math.cos(a); b.pos.push(px + s * q, py, pz + c2 * q); b.nor.push(s, 0.2, c2); b.col.push(C.r * (0.94 + 0.03 * k), C.g * (0.94 + 0.03 * k), C.b * (0.94 + 0.03 * k)); }
  for (const o of [0, 5]) for (let k = 0; k < 5; k++) { const i = base + o + k, j = base + o + (k + 1) % 5; b.idx.push(i, j, j + 5, i, j + 5, i + 5); } b.idx.push(base + 10, base + 11, base + 12, base + 10, base + 12, base + 13, base + 10, base + 13, base + 14); }
/** A crab: body, two claws, two pairs of legs. 20 triangles. */
function crab(b, x, y, z, h, k, c) {
  b.add(OCT, x, y, z, { ry: h, sx: 0.28 * k, sy: 0.12 * k, sz: 0.2 * k, color: c });
  for (const s of [-1, 1]) { const u = Math.cos(h) * s * 0.15 * k, v = -Math.sin(h) * s * 0.15 * k, m = Math.sin(h) * 0.13 * k, n = Math.cos(h) * 0.13 * k; spike(b, x + u, y, z + v, x + u * 1.2 + m, y + 0.05 * k, z + v * 1.2 + n, 0.05 * k, c, c); spike(b, x + u * 0.6, y, z + v * 0.6, x + u * 2 - m * 0.4, y - 0.07 * k, z + v * 2 - n * 0.4, 0.04 * k, c, c); }
}
/** A barrel sponge: ribbed, open at the top and dark inside. The barrel is hard. About 150 triangles. */
function barrel(b, hard, x, y, z, r, h, rng, c = '#b4705a', dark = '#5e3830') {
  const ph = rng() * 6, C2 = 12, wob = (a) => 1 + 0.05 * Math.sin(a * 2 + ph), R = (a, t) => r * (0.7 + 0.4 * Math.sin(Math.min(1, t * 1.25) * 1.75)) * wob(a), rows = [0, 0.3, 0.68, 1], from = b.idx.length;
  skin(b, 7, C2, (i, j) => { const a = j / C2 * TAU, rib = j & 1 ? 0.93 : 1.05; if (i < 4) { const q = R(a, rows[i]) * rib; return [x + Math.sin(a) * q, y - 0.25 + rows[i] * (h + 0.25), z + Math.cos(a) * q]; } const q = R(a, 1) * [0.8, 0.62, 0.42][i - 4]; return [x + Math.sin(a) * q, y + h - [0.02, 0.3, 0.55][i - 4] * h, z + Math.cos(a) * q]; },
    (i, j, ny, out) => (i > 4 ? lerpCol(out, dark, '#241613', (i - 4) / 2) : lerpCol(out, dark, c, 0.25 + 0.75 * Math.min(1, i / 3), j & 1 ? 0.82 : 1.06)), [x, y + h * 0.42, z]);
  if (hard) { hard.drawn.push([from, from + 3 * C2 * 6]); hard.fn(x, y + h / 2, z, Math.hypot(r * 1.2, h / 2), (px, py, pz) => { const t = clamp((py - y) / h, 0, 1), q = Math.hypot(px - x, pz - z) - R(Math.atan2(px - x, pz - z), t), over = py - y - h; return over > 0 ? Math.hypot(Math.max(q, 0), over) : Math.max(q, over); }); }
}
/** Sea whips: a few thin bent stems from one foot. 12 triangles a stem. */
function whips(b, x, y, z, s, rng, c, n = 5, lean = 0, la = 0) { for (let k = 0; k < n; k++) { const a = rng() * TAU, q = s * (0.1 + 0.3 * rng()), h = s * (0.7 + rng() * 0.6), ex = Math.sin(a) * q + Math.sin(la) * lean * h, ez = Math.cos(a) * q + Math.cos(la) * lean * h; tube(b, [[x, y - 0.05, z], [x + ex * 0.7, y + h * 0.45, z + ez * 0.7], [x + ex, y + h, z + ez]], (t) => { const w = 0.035 * s * (1.15 - 0.5 * t); return [w, w]; }, 3, c, [Math.cos(a), 0, -Math.sin(a)]); } }
/** A rock with beds: a wide low solid, its beds standing in and out, worn hollow at the foot. Elongated along `turn` by `long`. */
function bedRock(b, hard, x, y, z, r, h, { long = 1, turn = 0, seed = 1, foot = 0.86, beds = 3, cols = 18, col, lean = 0.2, sink = 0.35, flat = 0.72 }) {
  const rows = []; for (let k = 0; k < beds; k++) { const lo = k / beds, hi = (k + 1) / beds; rows.push(lo + 0.03, lo + 0.62 / beds, hi - 0.02); } rows[0] = 0; rows[rows.length - 1] = 1;
  const step = (t) => { const f = (t * beds) % 1, k = Math.min(beds - 1, Math.floor(t * beds)); return (1 - 0.13 * sstep(0.35, 0.02, f) * (k ? 1 : 1.5)) * (1 - 0.17 * ((k * 2654435 + seed * 7919) % 5) / 5); };
  const R = (a, t) => { const u = Math.cos(a - turn), v = Math.sin(a - turn), el = 1 / Math.sqrt(u * u / (long * long) + v * v), n = noise3(Math.sin(a) * 1.7 + seed * 3.1, t * 1.1 + seed, Math.cos(a) * 1.7) * 0.2 + noise3(Math.sin(a) * 4 + seed, t * 0.5, Math.cos(a) * 4 - seed) * 0.11; return r * el * (mix(foot, 1, sstep(0, 0.35, t)) * step(Math.min(t, 0.999)) * (1 - (1 - flat) * t * t) + n); };
  hard.form(b, { x, z, y0: y - sink, h: h + sink, R, off: (t) => [Math.sin(turn + 1.4) * lean * t * h, Math.cos(turn + 1.4) * lean * t * h], rows, cols, color: col,
    angles: Array.from({ length: cols }, (_, j) => { const q = j / cols * TAU; return turn + Math.atan2(Math.sin(q), long * Math.cos(q)); }) });   // closer together where a long rock turns its ends
  return R;
}

// ---- The Crown: a seamount top grown over with coral; a cleaning station where mantas queue
function crown(L, env) {
  const st = { x: L.x - 6, z: L.z + 10 }, def = { L, R: 80, yMin: -16, yMax: -2, solid: null };
  def.station = st;
  def.build = function* (ctx) {
    const b = new P.Batch(), fb = new FanBatch(), rng = mulberry(808), hard = new Hard(), _o = [0, 0, 0];
    const TINTS = ['#ff9482', '#ffc46a', '#bc90f0', '#7ce0b4', '#f4e878', '#f0a85c'], DARKS = ['#7a4650', '#7a5836', '#5a4678', '#3e6a5c', '#77703e', '#5e4434'];
    // old reef rock: grey-buff where it is bare, rosy crusts over the top, green-brown turf low down
    const reef = (seed) => (a, t, ny, x, y, z, out) => { const n = noise3(x * 0.7 + seed, y * 0.9, z * 0.7), m = noise3(x * 1.6, y * 1.3 + seed, z * 1.6); lerpCol(out, '#5f6455', '#a79c84', 0.25 + 0.6 * t + 0.25 * n, 0.74 + 0.3 * Math.max(0, ny));
      if (m > 0.05) { lerpCol(_o, n > 0 ? '#c47a96' : '#b99a58', '#8a6a9a', m); const q = clamp((m - 0.05) * 2.2, 0, 0.6) * (0.3 + 0.7 * t); for (let i = 0; i < 3; i++) out[i] = mix(out[i], _o[i], q); } };
    // one colony, of a kind that suits the depth: elkhorn and thickets in the light, boulders everywhere, plates and fans lower down
    const grow = (x, y, z, s, kind = rng()) => { const c = (rng() * 6) | 0, d = -y;
      if (d < 7.6 ? kind < 0.34 : kind < 0.08) elkCoral(b, x, y, z, s * 1.05, rng, c & 1 ? '#f2c070' : '#e8a050', '#7a5836'); else if (kind < 0.56) branchCoral(b, x, y, z, s * 0.8, rng, TINTS[c], DARKS[c], '#fff6da'); else if (kind < 0.86) boulderCoral(b, x, y, z, s * 0.62, rng, TINTS[c], DARKS[c], hard); else if (d > 8.5) plateCoral(b, x, y, z, s * 0.8, rng, '#c89a70', '#8f6a56'); else tubeSponge(b, x, y, z, s * 0.7, rng, c & 1 ? '#e8d060' : '#c890d8', '#6a5040', 4); };
    // the points of the crown: a broken tooth of bedded rock on each of the four high places, its flanks crowded with coral
    const pins = CROWN_PINS.map(([ox, oz, t], k) => { const x = L.x + ox, z = L.z + oz, g = env.G(x, z), h = Math.min(2.1, -3.3 - g), r = [3.1, 3.4, 3.2, 2.9][k], turn = [0.4, 1.9, 1.1, 2.7][k], R = bedRock(b, hard, x, g, z, r, h, { long: 1.45, turn, seed: k + 11, beds: 3, cols: 18, col: reef(k * 3.3), lean: 0.35, flat: 0.52, sink: 0.7 });
      const [x2, z2] = [x + Math.sin(turn + 1.8) * r * 1.5, z + Math.cos(turn + 1.8) * r * 1.5], g2 = env.G(x2, z2); bedRock(b, hard, x2, g2, z2, r * 0.6, h * 0.55, { long: 1.3, turn: turn + 0.5, seed: k + 21, beds: 2, cols: 14, col: reef(k * 1.7 + 9), flat: 0.6, sink: 0.8 }); return { x, z, g, h, r, R }; });
    if (ctx.clock.over()) yield;
    for (const T of pins) {
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + rng() * 0.5, q = T.R(a, 1) * (0.35 + 0.45 * rng()); grow(T.x + Math.sin(a) * q, T.g + T.h - 0.08, T.z + Math.cos(a) * q, 0.95 + rng() * 0.4); }
      for (let k = 0; k < 19; k++) { const a = k * 2.4 + rng() * 0.4, q = T.R(a, 0.1) + 0.7 + (k / 19) * 6.5 + rng(), x = T.x + Math.sin(a) * q, z = T.z + Math.cos(a) * q; if (hard.solid(x, env.G(x, z) + 0.3, z) < 0.4) continue; grow(x, env.G(x, z) - 0.08, z, 1.35 + rng() * rng() * 1.6); }
      for (let k = 0; k < 3; k++) { const a = rng() * TAU, q = T.R(a, 0.1) + 1.5 + rng() * 5, x = T.x + Math.sin(a) * q, z = T.z + Math.cos(a) * q; fb.add(x, env.G(x, z) - 0.1, z, 0.6 + rng() * 0.3, 0.9 + rng() * 0.8, FAN_COLS[(rng() * 5) | 0], rng); }
      if (ctx.clock.over()) yield;
    }
    // the cleaning station: an old coral head shaped like a mushroom, eaten back at the foot, its flat top bare where the mantas hang over it
    const sg = env.G(st.x, st.z), SR = (a, t) => (mix(2.05, 2.9, sstep(0.12, 0.62, t)) - 0.55 * sstep(0.8, 1, t)) * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5 + t * 3)) + 0.12 * noise3(Math.sin(a) * 5, t * 3, Math.cos(a) * 5);
    hard.form(b, { x: st.x, z: st.z, y0: sg - 0.4, h: 2.75, R: SR, rows: [0, 0.16, 0.3, 0.46, 0.64, 0.82, 0.93, 1], cols: 18, color: (a, t, ny, x, y, z, out) => { reef(4.4)(a, t, ny, x, y, z, out); if (t > 0.9) { const o2 = [0, 0, 0]; lerpCol(o2, '#e8dca0', '#c8b878', noise3(x * 1.3, 2, z * 1.3) * 0.5 + 0.5); for (let i = 0; i < 3; i++) out[i] = mix(out[i], o2[i], 0.65); } } });
    for (let k = 0; k < 13; k++) { const a = k / 13 * TAU + 0.1 * Math.sin(k * 3), t = k % 3 ? 0.74 : 0.9, q = SR(a, t) - 0.1, x = st.x + Math.sin(a) * q, z = st.z + Math.cos(a) * q, y = sg - 0.4 + 2.75 * t; if (k % 3) plateCoral(b, x, y - 0.1, z, 1.0 + 0.35 * rng(), rng, ['#f0a85c', '#f4e878', '#7ce0b4'][k % 4 % 3], '#8f6a56', 2); else boulderCoral(b, x, y, z, 0.5, rng, TINTS[k % 6], DARKS[k % 6]); }
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + 0.3, q = 3.6 + rng() * 2.2, x = st.x + Math.sin(a) * q, z = st.z + Math.cos(a) * q; grow(x, env.G(x, z) - 0.05, z, 1.2 + rng() * 0.8); }
    patch(b, env, st.x + 1.5, st.z + 2.6, 3, 0.16, null, null, rng, 11, 0.6);
    if (ctx.clock.over()) yield;
    // between the points: strings of coral along low ridges of old reef, sand and coral rubble in the channels
    for (let k = 0; k < 9; k++) { const a = k * 2.4 + 0.7, r = 18 + (k * 11.7) % 40, x0 = L.x + Math.sin(a) * r, z0 = L.z + Math.cos(a) * r, d = rng() * 3, g = env.G(x0, z0); if (g < -13.5 || pins.some((T) => Math.hypot(T.x - x0, T.z - z0) < 9) || Math.hypot(st.x - x0, st.z - z0) < 9 || Math.hypot(L.x + 14 - x0, L.z - 4 - z0) < 6) continue;
      if (k < 6) bedRock(b, hard, x0, g, z0, 1.5 + rng() * 0.6, 0.8 + rng() * 0.5, { long: 1.9, turn: d, seed: k + 31, beds: 2, cols: 14, col: reef(k), flat: 0.7, sink: 0.4 });
      for (let j = 0; j < 6; j++) { const u = (j - 2.5) * 1.2 + rng() * 0.6, v = (j & 1 ? 1 : -1) * (1.3 + rng() * 1.6), x = x0 + Math.sin(d) * u + Math.cos(d) * v, z = z0 + Math.cos(d) * u - Math.sin(d) * v, y = env.G(x, z); if ((hard.solid(x, y + 0.3, z)) < 0.25) continue; grow(x, y - 0.08, z, 1.2 + rng() * 0.9); }
      if (k % 2 === 0) fb.add(x0 + Math.sin(d) * 4.4, env.G(x0 + Math.sin(d) * 4.4, z0 + Math.cos(d) * 4.4) - 0.1, z0 + Math.cos(d) * 4.4, 0.6 + rng() * 0.3, 1 + rng() * 0.7, FAN_COLS[(rng() * 5) | 0], rng);
      if ((k & 3) === 3 && ctx.clock.over()) yield; }
    rubble(b, env, L.x, L.z, 34, 24, 0.45, rng, ['#d8ceb8', '#b8ac94', '#8f8a76'], 0.1);
    // oysters crowded on broken rock, one with a black pearl
    const op = { x: L.x + 14, z: L.z - 4 }, og = env.G(op.x, op.z);
    for (let k = 0; k < 9; k++) { const a = -1.5 + k * 0.5 + rng() * 0.6, q = 0.8 + ((k * 0.37) % 1) * 2.1, x = op.x + Math.sin(a) * q, z = op.z + Math.cos(a) * q, m = 0.4 + rng() * 0.6, g = env.G(x, z); b.add(BLOCKS[k % 3], x, g + 0.08, z, { ry: a, rx: 0.2, sx: m * 1.3, sy: m * 0.6, sz: m, color: k & 1 ? '#7d7b6a' : '#948c78', jitter: 0.1 });
      for (let j = 0; j < 2; j++) { const u = x + (rng() - 0.5) * 0.5, v = z + (rng() - 0.5) * 0.5, y = g + 0.1 + m * 0.26; b.add(OCT, u, y, v, { ry: rng() * 6, rx: 0.3, sx: 0.3, sy: 0.12, sz: 0.24, color: j ? '#8a8270' : '#6f6a5c', jitter: 0.12 }); } }
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); group.add(b.mesh()); if (ctx.clock.over()) yield; if (fb.tris) group.add(fb.mesh());
    const pickups = [{ id: 'cr-pearl', x: op.x, y: og, z: op.z, kind: 'loot', loot: 'blackpearl', label: 'take the black pearl', draw: (q) => P.pearlShell(q, op.x, og, op.z, 0.4, '#2b2d3a', 1.2) }];
    return { group, solid: hard.solid, hard, lightAt: null, pickups, tris: b.tris + fb.tris };
  };
  return def;
}

// ---- The Blue Hole: a turquoise ring with a black eye; glowing rim, a ledge at 38 m, a cold dark shaft below
function blueHole(L, env) {
  const def = { L, R: 45, yMin: HOLE.floor - 2, yMax: 0, solid: null };
  const lightAt = (x, y, z) => { const r = Math.hypot(x - L.x, z - L.z); if (r > HOLE.r0 + 2 || y > -12) return 1; return 1 - 0.88 * sstep(-14, -70, y); };
  def.lightAt = lightAt;
  // how far out the wall of the hole stands at bearing a and height y (above the ledge, or in the shaft below it)
  const wallR = (a, y) => { let lo = y > HOLE.ledge ? HOLE.r1 - 0.5 : HOLE.r3 - 0.5, hi = y > HOLE.ledge ? HOLE.r0 + 1 : HOLE.r2 + 0.5; const s = Math.sin(a), c = Math.cos(a); for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; if (env.G(L.x + s * m, L.z + c * m) < y) lo = m; else hi = m; } return hi; };
  def.build = function* (ctx) {
    const b = new P.Batch(), rim = new P.Batch(), fb = new FanBatch(), rng = mulberry(909), hard = new Hard(), _o = [0, 0, 0], ca = 2.2, inAt = ca + 0.9;
    const on = (a, r) => [L.x + Math.sin(a) * r, L.z + Math.cos(a) * r];
    // limestone: pale beds with grey partings, algae and rust where water has run down it
    const lime = (seed) => (a, t, ny, x, y, z, out) => { const n = noise3(x * 0.5 + seed, y * 1.9, z * 0.5), m = noise3(x * 1.4, y * 0.4, z * 1.4 + seed); lerpCol(out, '#8f8b7c', '#d8d0b8', 0.5 + 0.5 * n, 0.8 + 0.25 * Math.max(0, ny)); if (m > 0.15) { lerpCol(_o, '#6f7f66', '#a8784e', n * 0.5 + 0.5); for (let i = 0; i < 3; i++) out[i] = mix(out[i], _o[i], clamp((m - 0.15) * 2, 0, 0.55)); } };
    // the lip: beds of the bank broken off round the edge, jutting out over the drop; one gap in them, where the sand pours down, is the way in
    { let a = 0; for (let k = 0; a < TAU - 0.03; k++) { const w = 1.5 + rng() * rng() * 5.5, a0 = a + w / 2 / HOLE.r0, gap = Math.abs(Math.atan2(Math.sin(a0 - inAt), Math.cos(a0 - inAt))); a += (w * 0.86 + (rng() < 0.25 ? 1.8 * rng() : 0)) / HOLE.r0; if (gap < 0.13 + w / 2 / HOLE.r0) continue;
      const jut = rng(), r = HOLE.r0 + 0.5 - jut * 1.3, [x, z] = on(a0, r), g = env.G(...on(a0, HOLE.r0 + 1.6)), d = 1.7 + rng() * 2.2, th = 0.5 + rng() * 0.6, yaw = a0 + (rng() - 0.5) * 0.5, tip = 0.02 + jut * 0.1;
      b.add(BLOCKS[k % 3], x, g - 0.2 + rng() * 0.2, z, { ry: yaw, rx: tip, rz: (rng() - 0.5) * 0.12, order: 'YXZ', sx: w * 1.25, sy: th, sz: d, color: ['#cfc6ac', '#b4ab93', '#c4b896'][k % 3], jitter: 0.12 });
      if (rng() < 0.55) { const [u, v] = on(a0 + (rng() - 0.5) * w / HOLE.r0 * 0.5, r + 0.5); b.add(BLOCKS[(k + 1) % 3], u, g + th * 0.42, v, { ry: yaw + (rng() - 0.5) * 0.7, rx: tip, order: 'YXZ', sx: w * (0.4 + rng() * 0.4), sy: 0.3 + rng() * 0.35, sz: d * 0.65, color: k & 1 ? '#a39a82' : '#d8cfb6', jitter: 0.12 }); }
      if (jut > 0.35) { const [u, v] = on(a0, r + 0.7); b.add(BLOCKS[0], u, g - 0.2 - th * 0.85, v, { ry: yaw + 0.1, order: 'YXZ', sx: w * 1.1, sy: 0.7, sz: d, color: '#857f6d', jitter: 0.1 }); } } }
    if (ctx.clock.over()) yield;
    // the wall: bedding ledges that run round it in broken lengths, each lit on top and dark beneath
    for (let k = 0; k < 27; k++) { const y = -9.5 - (k * 1.27) % 26.5, n = 3 + (rng() * 5 | 0); let a = k * 2.4; if (Math.abs(Math.atan2(Math.sin(a + 0.2 - inAt), Math.cos(a + 0.2 - inAt))) < 0.35) continue;
      for (let i = 0; i < n; i++) { const w = 1.2 + rng() * 2.2, yy = y + 0.35 * Math.sin(a * 4) + (rng() - 0.5) * 0.3, [x, z] = on(a + w / 2 / HOLE.r1, wallR(a, yy) + 0.25 - rng() * 0.5), th = 0.35 + rng() * 0.5; a += w * 0.9 / HOLE.r1; if (rng() < 0.12) continue; b.add(BLOCKS[(k + i) % 3], x, yy, z, { ry: a + (rng() - 0.5) * 0.35, rx: 0.08, order: 'YXZ', sx: w * 1.25, sy: th, sz: 1.4 + rng() * 0.8, color: ['#c9c0a8', '#a59d87', '#8f8b7c', '#bcae8e'][(k + i * 3) % 4], jitter: 0.14 }); } }
    if (ctx.clock.over()) yield;
    // two brows of the wall overhang the ledge, hung with old dripstone from when the hole was a dry cave; the chest lies between them
    for (const [da, w, d, y] of [[-0.42, 5.2, 3.3, -30], [0.4, 4.6, 3.0, -31.2], [2.9, 5.6, 3.4, -29.5]]) {
      const a = ca + da, [x, z] = on(a, HOLE.r1 - 0.1), turn = a + Math.PI / 2, S = ((da * 10) | 0) + 40;
      bedRock(b, hard, x, y - 0.9, z, d, 2.6, { long: w / d, turn, seed: S, beds: 3, cols: 16, col: lime(S), lean: 0.1, foot: 0.7, flat: 0.8, sink: 0 });
      for (let j = 0; j < 9; j++) { const e = (j / 8 - 0.5) * 2 + (rng() - 0.5) * 0.1, q = rng(), u = e * w * 0.72, v = d * (0.25 + 0.5 * q) * (1 - 0.6 * e * e), px = x + Math.sin(turn) * u - Math.sin(a) * v, pz = z + Math.cos(turn) * u - Math.cos(a) * v, len = (1.2 + rng() * 2.4) * (1 - 0.35 * Math.abs(e)), rad = 0.16 + 0.07 * len, yy = y - 0.8; if (Math.hypot(px - L.x, pz - L.z) > HOLE.r1 + 0.4) continue;
        const from = b.idx.length, k1 = rng() * 0.12, ph = rng() * 6; skin(b, 4, 6, (i, jj) => { const t = [0, 0.3, 0.62, 0.9][i], aq = -jj / 6 * TAU, r2 = rad * [1.25, 0.8, 0.55, 0.22][i]; return [px + Math.sin(aq) * r2 + k1 * t, yy + 0.15 - t * len, pz + Math.cos(aq) * r2]; }, (i, jj, ny, out) => lerpCol(out, '#7d7a6c', '#e2dbc6', [0.2, 0.75, 0.6, 1, 1][i] + 0.12 * Math.sin(jj * 2 + ph)), [px + k1, yy + 0.15 - len, pz]);
        hard.mark(b, from); hard.cap(px, yy, pz, px + k1 * 0.7, yy + 0.15 - len * 0.75, pz, rad * 0.62);
        const g = env.G(px, pz); if (g > HOLE.ledge - 1 && j % 2) b.add(CONE5, px, g + 0.25 + 0.1 * len, pz, { ry: j, sx: rad * 3.4, sy: 0.7 + 0.35 * len, sz: rad * 3.2, color: '#b9b29c', jitter: 0.12 }); } }   // and the stump that grew up under it
    if (ctx.clock.over()) yield;
    // the ledge: what has come down from above lies in heaps at the foot of the wall, broken dripstone among it, and silt in the hollows
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + 0.35 + rng() * 0.2, near = Math.abs(Math.atan2(Math.sin(a - ca), Math.cos(a - ca))), r = near < 0.25 ? HOLE.r1 - 0.6 : HOLE.r1 - 1.6 - rng() * 1.4, [x, z] = on(a, r); if (near < 0.12) continue;
      patch(b, env, x, z, 2.2, 0.3, null, null, rng, 8, 0.6, a + Math.PI / 2); rubble(b, env, x, z, near < 0.4 ? 0.9 : 2.2, 6, 1.15, rng, ['#aaa28c', '#8f8b7c', '#c6bea6']);
      if (k % 2) { const t = rng() * 6, [u, v] = on(a + 0.14, HOLE.r2 + 2.2 + rng() * 2); b.add(CONE5, u, env.G(u, v) + 0.18, v, { ry: t, rx: Math.PI / 2, order: 'YXZ', sx: 0.42, sy: 1.7, sz: 0.4, color: '#d6cfba', jitter: 0.12 }); } }
    // sponges, whips and fans on the wall, fewer the deeper you go: they hang out of it into the open water
    for (let k = 0; k < 44; k++) { const a = k * 2.4 + rng() * 0.5, y = mix(-8, -58, Math.pow(rng(), 1.7)), [x, z] = on(a, wallR(a, y) - 0.05), nx = -Math.sin(a), nz = -Math.cos(a); if (y < HOLE.ledge + 1.5 && y > HOLE.ledge - 2.5) continue;
      if (k % 2) fb.add(x + nx * 0.1, y, z + nz * 0.1, a + Math.PI / 2 + (rng() - 0.5) * 0.7, 0.75 + rng() * 0.75, FAN_COLS[(rng() * 5) | 0], rng);
      else if (k % 4) for (let j = 0; j < 4; j++) { const u = (j - 1.5) * 0.16, l = 1 + rng() * 0.9; tube(b, [[x - nz * u, y, z + nx * u], [x + nx * l * 0.55 - nz * u * 2, y - 0.05, z + nz * l * 0.55 + nx * u * 2], [x + nx * l - nz * u * 3, y + 0.55 * l, z + nz * l + nx * u * 3]], (t) => { const w = 0.045 - 0.02 * t; return [w, w]; }, 3, k % 8 < 4 ? '#ecd062' : '#e8896a'); }
      else for (let j = 0; j < 3; j++) { const v = y + (j - 1) * 0.42, u = (rng() - 0.5) * 0.9; b.add(PLATE, x + nx * 0.25 - nz * u, v, z + nz * 0.25 + nx * u, { ry: rng() * 6, rx: nz * 0.2, rz: -nx * 0.2, sx: 0.9 + rng() * 0.5, sy: 0.2, sz: 0.9 + rng() * 0.4, color: ['#c98ad0', '#e0a05c', '#7ec8b0'][(k / 4 + j) % 3 | 0], jitter: 0.14 }); } }
    if (ctx.clock.over()) yield;
    // the garden round the rim, thickest right at the edge: this is what glows
    const RC = [['#5fe0cc', '#2c6e68'], ['#7ad8f0', '#2f6680'], ['#a8ecb8', '#4a7a58'], ['#ff8e9a', '#7e4452'], ['#c8a4f4', '#54457e']];
    for (let k = 0; k < 92; k++) { const a = k * 2.39996 + rng() * 0.08, r = HOLE.r0 + 0.9 + rng() * rng() * 8.5, [x, z] = on(a, r), y = env.G(x, z) - 0.05, s = 0.75 + rng() * 0.8, [c, d] = RC[(rng() * 5) | 0], kind = rng(); if (Math.abs(Math.atan2(Math.sin(a - inAt), Math.cos(a - inAt))) < 0.13) continue;
      const up = r < HOLE.r0 + 1.6 ? 0.25 : 0; if (kind < 0.42) branchCoral(rim, x, y + up, z, s * 0.8, rng, c, d, '#e8fff4', 5); else if (kind < 0.74) boulderCoral(rim, x, y, z, s * 0.55, rng, c, d); else if (kind < 0.9) tubeSponge(rim, x, y + up, z, s * 0.75, rng, c, d, 3); else elkCoral(rim, x, y + up, z, s * 0.8, rng, '#f0c878', '#7a5c38');
      if ((k & 31) === 31 && ctx.clock.over()) yield; }
    // the sand that runs down through the gap
    { const [x, z] = on(inAt, HOLE.r0 + 2.6); patch(b, env, x, z, 3.4, 0.2, null, null, rng, 12, 0.7, inAt + Math.PI / 2); rubble(b, env, ...on(inAt, HOLE.r0 + 3), 4, 9, 0.4, rng, ['#e0d8c0', '#c9c0a8']); }
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); group.add(yield* b.meshGen(lightAt, ctx.clock)); if (ctx.clock.over()) yield; group.add(setGlow(rim.mesh(), 0.35)); if (ctx.clock.over()) yield; if (fb.tris) group.add(fb.mesh());
    const pts = []; for (let k = 0; k < 90; k++) { const a = rng() * TAU, r = rng() * HOLE.r0; pts.push(L.x + Math.sin(a) * r, -2 - rng() * 30, L.z + Math.cos(a) * r); }
    const glow = P.glowPoints(pts, '#7dffe0', 0.22, 1);
    const gm = glow.material, base = new THREE.Color('#7dffe0'); const t0 = glow.userData.tick;
    glow.userData.tick = (t) => { t0(t); gm.uniforms.uCol.value.copy(base).multiplyScalar(0.15 + 0.85 * SHARED.night.value); };
    group.add(glow);
    const cp = { x: L.x + Math.sin(ca) * (HOLE.r2 + 3.5), z: L.z + Math.cos(ca) * (HOLE.r2 + 3.5) }, cy = env.G(cp.x, cp.z);
    const pickups = [{ id: 'bh-ledgechest', x: cp.x, y: cy, z: cp.z, kind: 'chest', amount: 150, loot: 'giantpearl', label: 'open the chest', draw: (q) => P.chest(q, cp.x, cy, cp.z, ca + Math.PI, 0.9) }];
    return { group, solid: hard.solid, hard, lightAt, pickups, tris: b.tris + rim.tris + fb.tris, ticks: [glow] };
  };
  return def;
}

// ---- The Whale Fall: a skeleton on a sandbank, crowded with bone worms, crabs and hagfish
// She came to rest on her back: the back bone lies half sunk in silt and the ribs stand up out of it in two rows, like the frames of a boat.
function whaleFall(L, env) {
  const ry = 0.7, fx = Math.sin(ry), fz = Math.cos(ry), sx = Math.cos(ry), sz = -Math.sin(ry);
  const def = { L, R: 14, yMin: -30, yMax: -20, solid: null };
  def.build = function* (ctx) {
    const b = new P.Batch(), rng = mulberry(1010), hard = new Hard(), BONE = '#f0eadb', BONE2 = '#cfc6af', OLD = '#a39b86';
    const spine = (t) => { const u = (t - 0.5) * 15, v = 1.1 * Math.sin(t * 3.2); const x = L.x + fx * u + sx * v, z = L.z + fz * u + sz * v; return { x, z, y: env.G(x, z) + 0.45 + 0.25 * Math.sin(t * Math.PI) }; };
    const V = (p, f, s, u) => [p.x + fx * f + sx * s, p.y + u, p.z + fz * f + sz * s];
    const worms = [], crust = (t, ny, out) => lerpCol(out, OLD, BONE, 0.5 + 0.5 * ny);
    // silt drifted against her on the side the current comes from, deepest over the tail, and pale mats where the bone oil seeps out
    for (const [t, s, r, h, q] of [[0.02, 0.2, 1.7, 0.5, 0.7], [0.14, 0.5, 2, 0.42, 0.6], [0.3, 0.7, 2.3, 0.34, 0.6], [0.48, 0.1, 2.2, 0.42, 0.45], [0.68, -0.1, 2.2, 0.4, 0.42], [0.88, 0.1, 2.1, 0.42, 0.5], [1.13, 0.4, 2.6, 0.32, 0.7]]) { const p = spine(t); patch(b, env, p.x + sx * s, p.z + sz * s, r, h, null, null, rng, 10, q, ry); }
    for (let k = 0; k < 15; k++) { const p = spine(0.2 + rng() * 0.85), s = (rng() < 0.5 ? -1 : 1) * (0.9 + rng() * 2.6), f = (rng() - 0.5) * 1.5; patch(b, env, p.x + fx * f + sx * s, p.z + fz * f + sz * s, 0.35 + rng() * 0.65, 0.05, k % 3 ? '#e4dfcc' : '#d8cfa4', '#a8a48e', rng, 8, 0.7, rng() * 3); }
    if (ctx.clock.over()) yield;
    // the back bone, tail first: waisted drums a little apart, with a blade and two wings each, smaller toward the tail; two have rolled out of line
    const N = 34, DRUM = [[-0.5, 0.92], [-0.36, 1], [0, 0.78], [0.36, 1], [0.5, 0.92]];
    for (let k = 0; k < N; k++) {
      const t = k / (N - 1), out = k === 3 || k === 9, p = spine(t), q = spine(Math.min(1, t + 0.02)), r = 0.13 + 0.3 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.5), yaw = Math.atan2(q.x - p.x, q.z - p.z) || ry, tw = (rng() - 0.5) * 0.24, len = 0.27 + r * 0.22;
      if (t === 1) continue; if (out) { p.x += sx * (k === 3 ? -0.8 : 1.1); p.z += sz * (k === 3 ? -0.8 : 1.1); p.y = env.G(p.x, p.z) + r * 0.7; }
      const a = yaw + (out ? 1.1 : tw), dx = Math.sin(a), dz = Math.cos(a), ex = Math.cos(a), ez = -Math.sin(a), roll = out ? 1.2 : tw * 1.5, cr = Math.cos(roll), sr = Math.sin(roll);
      skin(b, 5, 8, (i, j) => { const th = j / 8 * TAU, [f, m] = DRUM[i], u = Math.cos(th) * r * m, v = Math.sin(th) * r * m * 0.92; return [p.x + dx * f * len + ex * u, p.y + v, p.z + dz * f * len + ez * u]; }, (i, j, ny, o) => lerpCol(o, OLD, i === 2 ? BONE2 : BONE, 0.55 + 0.45 * ny), [p.x + dx * 0.44 * len, p.y, p.z + dz * 0.44 * len], [p.x - dx * 0.44 * len, p.y, p.z - dz * 0.44 * len]);
      // blade (she lies on her back, so most lean out to one side) and wings
      const side = k % 2 ? 1 : -1; b.add(PADDLE, p.x, p.y + r * 0.5, p.z, { ry: a, rz: roll + side * 0.12, rx: -0.5, order: 'YXZ', sx: 0.09, sy: 0.24 + r * 1.05, sz: 0.3 * r / 0.3 + 0.1, color: BONE2, jitter: 0.08 });
      if (k > 6) for (const s of [-1, 1]) b.add(PADDLE, p.x + ex * s * r * 0.6 * cr, p.y - r * 0.1 + s * sr * r, p.z + ez * s * r * 0.6 * cr, { ry: a, rz: -s * 1.45 + roll, order: 'YXZ', sx: 0.2 + r * 0.35, sy: 0.3 + r * 0.9, sz: 0.1, color: k % 3 ? BONE2 : BONE, jitter: 0.08 });
      if (rng() < 0.45) worms.push([p.x, p.y + r * 0.8, p.z]);
      if ((k & 7) === 7 && ctx.clock.over()) yield;
    }
    const sp0 = spine(0), spm = spine(0.5), sp1 = spine(1); hard.cap(sp0.x, sp0.y, sp0.z, spm.x, spm.y, spm.z, 0.36); hard.cap(spm.x, spm.y, spm.z, sp1.x, sp1.y, sp1.z, 0.44);
    // the ribs: tall in the middle, some still standing, some snapped short, some gone over into the silt
    const RIBS = 10, gone = { '4,1': 1, '7,-1': 1 }, down = { '0,1': 1, '2,-1': 1, '8,1': 1, '9,-1': 1 }, stub = { '5,-1': 0.55, '1,1': 0.7 };
    for (let k = 0; k < RIBS; k++) for (const sd of [-1, 1]) {
      const t = 0.44 + k * 0.051, p = spine(t), key = k + ',' + sd, big = Math.sin((k + 1.6) / (RIBS + 1.6) * Math.PI), H = 1.5 + 1.75 * big, W = 1.25 + 0.75 * big, lean = (rng() - 0.5) * 0.7 - 0.25, cut = stub[key] || 1; if (gone[key]) continue;
      const pts = []; for (let j = 0; j <= 8; j++) { const q = j / 8 * cut, ph = q * 2.3; if (down[key]) { const s = sd * (0.35 + q * (H + 0.5)), f = lean * 1.6 * q + 0.5 * Math.sin(q * 3), x = p.x + fx * f + sx * s, z = p.z + fz * f + sz * s; pts.push([x, env.G(x, z) + 0.12 + 0.35 * Math.sin(q * 3.1) * (1 - q), z]); }
        else { const s = sd * (0.3 + W * Math.sin(ph) ), u = -0.05 + H * (1 - Math.cos(ph)) / 1.67; pts.push(V(p, lean * q * q, s, u)); } }
      tube(b, pts, (q) => { const w = (0.115 - 0.05 * q * q) * (0.8 + 0.3 * big); return [w * 1.45, w]; }, 5, (q, ny, out) => lerpCol(out, OLD, q > 0.9 ? BONE2 : BONE, 0.6 + 0.4 * ny + 0.2 * q), [fx, 0, fz]);
      if (!down[key]) for (const [i, j] of [[1, 3], [3, 5], [5, 7], [7, 8]]) hard.cap(...pts[i], ...pts[j], 0.09);
      if (rng() < 0.6) worms.push(pts[1 + (rng() * 2 | 0)]);
      if ((k & 3) === 3 && ctx.clock.over()) yield;
    }
    // the skull: a broad brain case, then the long upper jaw arching down to the sand; the two great jaw bones bow out on either side of it
    const H0 = env.G(sp1.x + fx * 2, sp1.z + fz * 2), S0 = { x: sp1.x, y: H0, z: sp1.z }, SK = [[0.35, 0.42, 0.36, 0.62], [0.7, 0.98, 0.6, 0.7], [1.15, 1.18, 0.74, 0.78], [1.7, 0.96, 0.62, 0.86], [2.4, 0.52, 0.36, 0.92], [3.2, 0.36, 0.23, 0.82], [4.1, 0.24, 0.15, 0.55], [4.9, 0.12, 0.08, 0.2]];
    let from = b.idx.length; skin(b, SK.length, 12, (i, j) => { const a = j / 12 * TAU, [f, w, h, y] = SK[i], c = Math.cos(a), s = Math.sin(a), ridge = s > 0.8 ? 1.12 : s < 0 ? 0.8 : 1; return V(S0, f, c * w * (i === 2 && Math.abs(c) > 0.8 ? 1.12 : 1), y + s * h * ridge); },
      (i, j, ny, out) => lerpCol(out, OLD, BONE, 0.55 + 0.45 * ny, i === 3 && (j === 0 || j === 6) ? 0.45 : 1), V(S0, 5.0, 0, 0.14), V(S0, 0.3, 0, 0.6));
    { const m = V(S0, 1.15, 0, 0.72), n = V(S0, 2.2, 0, 0.88), e = V(S0, 4.7, 0, 0.3); hard.cap(...V(S0, 0.95, -0.5, 0.72), ...V(S0, 0.95, 0.5, 0.72), 0.66); hard.cap(...m, ...n, 0.6); hard.cap(...n, ...e, 0.26); } hard.mark(b, from);
    for (const s of [-1, 1]) for (const [f, w, h] of [[1.75, 0.86, 0.74], [0.42, 0.42, 0.66]]) b.add(OCT, ...V(S0, f, s * w, h), { ry, sx: 0.24, sy: 0.3, sz: 0.46, color: '#4a4438', jitter: 0.05 });   // the eye hollows and the hollows behind them
    for (const sd of [-1, 1]) { const pts = [[0.75, 1.25, 0.42], [1.5, 1.62, 0.4], [2.6, 1.86, 0.32], [3.8, 1.72, 0.24], [4.9, 1.2, 0.17], [5.7, sd > 0 ? 0.5 : 0.75, 0.1]].map(([f, s, h]) => { const q = V(S0, f, s * sd, 0); q[1] = env.G(q[0], q[2]) + h; return q; });
      from = b.idx.length; tube(b, pts, (q) => { const w = 0.2 - 0.09 * q; return [w * 0.85, w * 1.3]; }, 6, crust); for (let i = 0; i < 5; i++) hard.cap(...pts[i], ...pts[i + 1], 0.2 - 0.018 * i); hard.mark(b, from); worms.push(pts[1 + (sd > 0 ? 1 : 2)]); }
    if (ctx.clock.over()) yield;
    // what came loose: broken ribs and small bones half under the silt, black combs of baleen by the jaw, stones the current has bared
    for (let k = 0; k < 9; k++) { const a = rng() * TAU, r = 3.4 + rng() * 6, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, d = rng() * 6, l = 0.4 + rng() * 0.8, x2 = x + Math.sin(d) * l, z2 = z + Math.cos(d) * l; tube(b, [[x, env.G(x, z) - 0.05, z], [(x + x2) / 2 + 0.1, env.G(x, z) + 0.16, (z + z2) / 2], [x2, env.G(x2, z2) + 0.05, z2]], () => [0.07, 0.06], 4, BONE2); }
    for (let k = 0; k < 7; k++) { const q = V(S0, 1.9 + k * 0.36, (k & 1 ? 0.95 : 1.05) + 0.12 * Math.sin(k * 2), 0); b.add(P.boxG(), q[0], env.G(q[0], q[2]) + 0.07 + 0.03 * (k % 3), q[2], { ry: ry + 1.3 + 0.3 * Math.sin(k * 3), rx: 0.16, rz: 0.1 * Math.sin(k), order: 'YXZ', sx: 0.2, sy: 0.035, sz: 0.95 - (k % 3) * 0.16, color: k % 2 ? '#3a372f' : '#57503f', jitter: 0.2 }); }
    rubble(b, env, L.x, L.z, 12, 22, 0.42, rng, ['#7d7a6c', '#8f8b7a', '#696759'], 0.35);
    // life on the bones: tufts of red bone worms, crabs, hagfish
    for (const w of worms) for (let j = 0; j < 8; j++) { const a = rng() * TAU, r = 0.05 + rng() * 0.16, x = w[0] + Math.sin(a) * r, z = w[2] + Math.cos(a) * r; spike(b, x, w[1] - 0.02, z, x + Math.sin(a) * 0.1, w[1] + 0.14 + rng() * 0.16, z + Math.cos(a) * 0.1, 0.035, '#f0b4a4', '#e2503c'); }
    for (let k = 0; k < 22; k++) { const a = rng() * TAU, r = 1.2 + rng() * 7.5, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, y = env.G(x, z) + 0.07, h = rng() * 6, c = k % 3 ? '#d8764a' : '#efe6d6'; crab(b, x, y, z, h, 1, c); }
    for (let k = 0; k < 8; k++) { const p = spine(0.35 + rng() * 0.7), s = (k & 1 ? 1 : -1) * (0.6 + rng() * 1.2), x = p.x + sx * s, z = p.z + sz * s, a = rng() * 6; tube(b, [0, 1, 2, 3, 4].map((i) => { const u = (i - 2) * 0.2, v = 0.13 * Math.sin(i * 1.7 + k), px = x + Math.sin(a) * u + Math.cos(a) * v, pz = z + Math.cos(a) * u - Math.sin(a) * v; return [px, env.G(px, pz) + 0.09 + 0.03 * i, pz]; }), (q) => { const w = 0.055 * (1 - 0.7 * Math.abs(q - 0.4)); return [w, w]; }, 4, '#d9aaa8'); }
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); group.add(b.mesh());
    const ap = spine(0.62), ax = ap.x + sx * 1.4, az = ap.z + sz * 1.4, ay = env.G(ax, az);
    const pickups = [{ id: 'wf-ambergris', x: ax, y: ay, z: az, kind: 'loot', loot: 'ambergris', label: 'pick up the grey waxy lump', draw: (q) => q.add(ICO, ax, ay + 0.12, az, { sx: 0.4, sy: 0.25, sz: 0.32, color: '#8d8a7a', jitter: 0.2 }) }];
    return { group, solid: hard.solid, hard, lightAt: null, pickups, tris: b.tris };
  };
  return def;
}

// ---- The Fan Garden: a ledge of tall sea fans, barrel sponges and whips, all facing the current
// Low ledges of bedded rock lie across the current with sand between them; the tall fans stand side by side along their crests, broadside to the
// flow, like hedges. The middle ledge is broken: a gateway between two hedges, with the oldest of the barrel sponges at it.
function fanGarden(L, env) {
  const def = { L, R: 40, yMin: -18, yMax: -6, solid: null }, face = 1.1 + Math.PI / 2;
  // the ledges, in metres along (u) and with (v) the current's way across them: middle, half length, half width, height
  const lie = face + Math.PI / 2, c = Math.sin(lie), s = Math.cos(lie), SPURS = [[-8.3, 0, 6.6, 2.1, 1.7], [8.4, -0.6, 6.7, 2.2, 1.6], [0.5, 11.5, 7.2, 2.1, 1.3], [-14, -11, 6, 2.1, 1.25], [9, -12, 5.6, 1.9, 1.3], [-3, -21.5, 6, 2, 1.1], [-15, 19, 5.4, 2.1, 1.15], [14, 20, 5.2, 1.9, 1.05]];
  const W = (u, v) => [L.x + u * c + v * s, L.z + u * s - v * c];
  def.build = function* (ctx) {
    const b = new P.Batch(), fb = new FanBatch(), rng = mulberry(1111), hard = new Hard(), _o = [0, 0, 0], tops = [];
    const rock = (seed) => (a, t, ny, x, y, z, out) => { const n = noise3(x * 0.8 + seed, y * 1.6, z * 0.8), m = noise3(x * 1.7, y * 1.2, z * 1.7 + seed); lerpCol(out, '#6d6a5e', '#98917e', n * 0.5 + 0.5, 0.72 + 0.28 * Math.max(0, ny) + 0.12 * t);
      if (m > 0.12 && t > 0.1) { lerpCol(_o, '#a8648c', '#8a5a86', n + 0.5); const q = clamp((m - 0.12) * 2.6, 0, 0.6) * (0.4 + 0.6 * t); for (let i = 0; i < 3; i++) out[i] = mix(out[i], _o[i], q); } };   // rosy crusts and purple sponge spread over the beds
    for (let k = 0; k < SPURS.length; k++) {
      const [u, v, len, wid, h] = SPURS[k], [x, z] = W(u, v), g = env.G(x, z), R = bedRock(b, hard, x, g, z, wid, h, { long: len / wid, turn: lie, seed: k + 3, beds: h > 1.2 ? 3 : 2, cols: 18, col: rock(k * 2.7), lean: 0.1, flat: 0.66 });
      tops.push({ x, z, u, v, len, wid, h, g, R });
      patch(b, env, ...W(u - len * 0.75, v + wid * 0.9), 2.4, 0.3, null, null, rng, 10, 0.5, lie); patch(b, env, ...W(u + len * 0.5, v - wid * 1.05), 2.8, 0.26, null, null, rng, 10, 0.45, lie);
      for (let j = 0; j < 5; j++) { const a = rng() * TAU, q = R(a, 0.1) + 0.3 + rng() * 0.8, px = x + Math.sin(a) * q, pz = z + Math.cos(a) * q, m = 0.3 + rng() * 0.5; b.add(BLOCKS[(rng() * 3) | 0], px, env.G(px, pz) + m * 0.12, pz, { ry: rng() * 6, rx: (rng() - 0.5) * 0.6, sx: m * 1.4, sy: m * 0.55, sz: m, color: j % 3 ? '#7e7a6b' : '#9a8f7a', jitter: 0.1 }); }
      if (ctx.clock.over()) yield;
    }
    // where a bearing and a share of the way out from its middle come down on a spur: on the crest, or on the bed beside it
    const on = (T, a, q) => { const r = T.R(a, 1) * q, x = T.x + Math.sin(a) * r, z = T.z + Math.cos(a) * r; return [x, q < 0.97 ? T.g + T.h - 0.04 : env.G(x, z), z]; };
    // the tall fans, in rows along the crests, the tallest at the gateway
    for (const T of tops) {
      const n = Math.round(T.len * 0.82); for (let j = 0; j < n; j++) { const e = (j + 0.5) / n * 2 - 1, mid = Math.hypot(T.u + e * T.len, T.v) < 9.5, [x, y, z] = on(T, e < 0 ? lie + Math.PI : lie, Math.abs(e) * 0.9), w = (rng() - 0.5) * T.wid * 0.7; if (rng() < 0.12) continue;
        const px = x + s * w, pz = z - c * w; fb.add(px, y - 0.06, pz, face + (rng() - 0.5) * 0.3, (mid ? 1.5 : 1.0) + rng() * 0.75, FAN_COLS[(T.u * 7 + j * 3 + (rng() * 2 | 0) + 700) % 5 | 0], rng);
        b.add(CONE5, px, y + 0.02, pz, { sx: 0.26, sy: 0.24, sz: 0.26, color: '#6a4a58' }); }
      for (let j = 0; j < 4; j++) { const a = rng() * TAU, [x, y, z] = on(T, a, 0.55 + rng() * 0.35), k = rng(); if (k < 0.35) tubeSponge(b, x, y - 0.05, z, 0.8, rng, '#e8c860', '#8a6a30', 5); else if (k < 0.7) plateCoral(b, x, y - 0.05, z, 0.6 + rng() * 0.4, rng, '#c08a62', '#8f6a56', 3); else boulderCoral(b, x, y - 0.05, z, 0.4 + rng() * 0.3, rng, '#c9b56a', '#6e6444'); }
      if (ctx.clock.over()) yield;
    }
    // smaller fans, whips and tube sponges out on the sand between
    for (let k = 0; k < 28; k++) { const a = rng() * TAU, r = 4 + Math.sqrt(rng()) * 32, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, g = env.G(x, z), kind = k % 4, near = hard.solid(x, g + 0.4, z); if (near < 0.5) continue;
      if (kind === 0) fb.add(x, g - 0.05, z, face + (rng() - 0.5) * 0.35, 0.6 + rng() * 0.6, FAN_COLS[(rng() * 5) | 0], rng);
      else if (kind === 1) whips(b, x, g, z, 1.2 + rng() * 0.5, rng, k % 8 < 4 ? '#e8cc58' : '#e0825e', 5, 0.3, face);
      else if (kind === 2) tubeSponge(b, x, g - 0.05, z, 0.8 + rng() * 0.4, rng, k % 8 < 4 ? '#c98ad0' : '#e8c860', '#6e4a70', 4);
      else rubble(b, env, x, z, 1.3, 4, 0.55, rng, ['#7e7a6b', '#8e8674']);
      if ((k & 15) === 15 && ctx.clock.over()) yield; }
    // barrel sponges: a family of them at the gateway, the grandfather first, and a few by themselves
    for (const [u, v, r, h] of [[2.9, 3.1, 0.95, 1.75], [4.8, 3.6, 0.62, 1.05], [1.9, 4.6, 0.48, 0.75], [-3.4, 3.2, 0.72, 1.25], [-9, -6.5, 0.8, 1.35], [11, 6, 0.7, 1.2], [15, -5, 0.55, 0.9], [-20, 4, 0.7, 1.25], [21, 8, 0.65, 1.1], [-4, 25, 0.75, 1.3], [3, -28, 0.7, 1.15]]) { const [x, z] = W(u, v); barrel(b, hard, x, env.G(x, z), z, r, h, rng, h > 1.25 ? '#b8735c' : '#a8647a', '#5e3830'); patch(b, env, x + 0.5, z + 0.3, r * 1.9, 0.2, null, null, rng, 8); }
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); group.add(b.mesh()); if (ctx.clock.over()) yield; group.add(fb.mesh());
    return { group, solid: hard.solid, hard, lightAt: null, pickups: [], tris: b.tris + fb.tris };
  };
  return def;
}

// ---- The Chimneys: black smokers on a terrace at the trench lip; tube worms, white crabs, warm shimmering water
function vents(L, env) {
  const rng0 = mulberry(1212), CH = [];
  for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + rng0(), r = 4 + rng0() * 14; CH.push({ x: L.x + Math.sin(a) * r, z: L.z + Math.cos(a) * r, h: 3 + rng0() * 5.5, r: 0.8 + rng0() * 0.5 }); }
  const def = { L, R: 28, yMin: -48, yMax: -28, solid: null };
  const WTUBE = new THREE.CylinderGeometry(0.5, 0.36, 1, 3, 1, true);
  def.build = function* (ctx) {
    const b = new P.Batch(), rng = mulberry(1213), hard = new Hard(), tops = [], glowPts = [];
    // the stone they build: dark sulphide, ochre and rust where the iron weeps out, a pale crust round the mouths and in the seams
    const stone = (c, seed, tall) => (a, t, ny, x, y, z, out) => {
      const n = noise3(x * 1.1 + seed, y * 0.55, z * 1.1), m = noise3(x * 2.6, y * 0.35 + seed, z * 2.6);   // streaks run down it
      lerpCol(out, '#454046', '#6d656b', 0.5 + 0.5 * m, 0.82 + 0.3 * Math.max(0, ny));
      if (n > 0.05) { const q = clamp((n - 0.05) * 2.4, 0, 0.85) * (1 - 0.5 * t); lerpCol(_o, '#8a4f2e', '#c08f45', m * 0.5 + 0.5); for (let i = 0; i < 3; i++) out[i] = mix(out[i], _o[i], q); }
      const pale = Math.max(sstep(0.8, 0.97, t) * (tall ? 0.9 : 0.6), sstep(0.35, 0.6, m) * 0.5); if (pale > 0) { lerpCol(_o, '#e6dfce', '#cfc4a6', n * 0.5 + 0.5); for (let i = 0; i < 3; i++) out[i] = mix(out[i], _o[i], pale); }
    }, _o = [0, 0, 0];
    for (let ci = 0; ci < CH.length; ci++) {
      const c = CH[ci], g = env.G(c.x, c.z), seed = ci * 5.3, ln = rng() * TAU, lm = c.h * (0.03 + 0.05 * rng()), S1 = Math.sin(ln), C1 = Math.cos(ln), H = c.h + 0.6, kn = 2 + (rng() * 2 | 0), ph = rng() * 6;
      // the main stack: it swells where an old mouth sealed itself and the stone grew round it, and thins to a pipe at the top
      const off = (t) => [S1 * lm * t * t + 0.12 * Math.sin(t * 7 + ph) * t, C1 * lm * t * t + 0.12 * Math.cos(t * 6 + ph) * t];
      const R = (a, t) => c.r * (mix(1.08, 0.36, Math.pow(t, 0.75)) + 0.13 * Math.max(0, Math.sin(t * kn * 6.2 + ph)) * (1 - 0.5 * t)) * (1 + 0.14 * Math.sin(a * 3 + t * 5 + ph) + 0.09 * Math.sin(a * 5 - t * 9)) + 0.05 * noise3(a * 2, t * 9, seed);
      hard.form(b, { x: c.x, z: c.z, y0: g - 0.3, h: H, R, off, rows: [0, 0.07, 0.15, 0.24, 0.33, 0.42, 0.51, 0.6, 0.69, 0.78, 0.87, 0.95, 1], cols: 11, color: stone(c, seed, true) });
      const o = off(1), top = g + c.h + 0.3, tx = c.x + o[0], tz = c.z + o[1]; tops.push(tx, top, tz); glowPts.push(tx, top - 0.1, tz);
      b.add(CONE5, tx, top + 0.02, tz, { rx: Math.PI, sx: c.r * 0.5, sy: 0.12, sz: c.r * 0.5, color: '#121114' });
      // younger spires at its side, and shelves of crust where hot water has pooled under a lip
      const clear = ci === 0 || ci === 3;   // the ore lies on the east side of these two
      for (let k = 0; k < 3; k++) { const a = (clear ? Math.PI * 0.95 : 0) + (k + 0.2 + rng() * 0.5) * (clear ? Math.PI * 1.1 / 3 : TAU / 3), q = c.r * (0.95 + 0.25 * rng()), x = c.x + Math.sin(a) * q, z = c.z + Math.cos(a) * q, h = c.h * (0.24 + 0.34 * rng()), r = c.r * (0.4 + 0.15 * rng()), gg = env.G(x, z), p2 = rng() * 6;
        hard.form(b, { x, z, y0: gg - 0.3, h: h + 0.3, R: (aa, t) => r * (1 - 0.68 * t) * (1 + 0.16 * Math.sin(aa * 3 + t * 6 + p2)) + 0.03, off: (t) => [Math.sin(a) * 0.35 * t, Math.cos(a) * 0.35 * t], rows: [0, 0.2, 0.42, 0.64, 0.84, 1], cols: 7, color: stone(c, seed + k, false) }); }
      for (let k = 0; k < 4; k++) { const t = 0.28 + k * 0.17 + rng() * 0.06, a = ph + k * 2.3, q = R(a, t) + 0.05, of = off(t), x = c.x + of[0] + Math.sin(a) * q, z = c.z + of[1] + Math.cos(a) * q, w = c.r * (0.95 - 0.5 * t); b.add(PLATE, x, g - 0.3 + t * H, z, { ry: a, sx: w, sy: 0.16, sz: w, color: k % 2 ? '#d9d0ba' : '#a7834e', jitter: 0.15 }); }
      // the foot: blocks fallen from the stack, pale and rusty mats where warm water creeps out
      rubble(b, env, c.x, c.z, c.r + 2, 11, 0.7, rng, ['#454046', '#5b4a42', '#6e5138', '#38343a'], 0.55);
      for (let k = 0; k < 3; k++) { const a = rng() * TAU, q = c.r + 0.8 + rng() * 1.8; patch(b, env, c.x + Math.sin(a) * q, c.z + Math.cos(a) * q, 0.7 + rng() * 1.1, 0.06, k ? '#ece6d2' : '#d9b872', k ? '#b9a46c' : '#8f5a34', rng, 9, 0.75, rng() * 3); }
      if (ctx.clock.over()) yield;
      // tube worms in thickets, leaning out from the warmth
      for (let q = 0; q < 3; q++) { const a0 = (clear ? Math.PI : 0) + (q + rng() * 0.6) / 3 * (clear ? Math.PI * 1.1 : TAU), rr = c.r + 0.45 + rng() * 0.5, cx = c.x + Math.sin(a0) * rr, cz = c.z + Math.cos(a0) * rr, n = 8 + (rng() * 5 | 0);
        for (let k = 0; k < n; k++) { const a = rng() * TAU, d = Math.sqrt(rng()) * 0.42, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, gg = env.G(x, z), h = 0.5 + (1 - d) * 0.9 * (0.6 + rng() * 0.6), ex = x + Math.sin(a) * d * 0.7 + Math.sin(a0) * 0.2, ez = z + Math.cos(a) * d * 0.7 + Math.cos(a0) * 0.2;
          rod(b, x, gg - 0.05, z, ex, gg + h, ez, 0.05, k % 4 ? '#f0ece0' : '#d8d0bc', WTUBE); for (let i = 0; i < 3; i++) { const u = k + i * 2.1; spike(b, ex, gg + h - 0.04, ez, ex + Math.sin(u) * 0.12 + (ex - x) * 0.1, gg + h + 0.24 + 0.06 * i, ez + Math.cos(u) * 0.12 + (ez - z) * 0.1, 0.075, '#f2937c', k % 3 ? '#d83c2c' : '#ee6a4c'); } } }
      for (let k = 0; k < 6; k++) { const a = rng() * TAU, q = c.r + 0.3 + rng() * rng() * 2.4, x = c.x + Math.sin(a) * q, z = c.z + Math.cos(a) * q; crab(b, x, env.G(x, z) + 0.08, z, rng() * 6, 0.8 + rng() * 0.5, '#f4f1e8'); }
      if (ctx.clock.over()) yield;
    }
    // the terrace between them: humps of old pillow lava breaking through the silt, a dead stack lying where it fell
    for (let k = 0; k < 11; k++) { const a = k * 2.4 + 0.4, r = 5 + (k * 5.7) % 17, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; if (CH.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 2.6)) continue; for (let j = 0; j < 3; j++) { const u = x + (rng() - 0.5) * 1.8, v = z + (rng() - 0.5) * 1.8, s = 0.5 + rng() * 0.55; boulderCoral(b, u, env.G(u, v) - 0.12 * s, v, s, rng, '#5a5860', '#2f2e34'); } }
    { const a = 2.75, r = 8.5; let x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; const d = 0.9; for (let k = 0; k < 5; k++) { const s = 0.62 - k * 0.075, l = 0.95, gg = env.G(x, z), x2 = x + Math.sin(d + 0.12 * k) * l, z2 = z + Math.cos(d + 0.12 * k) * l; if (CH.every((c) => Math.hypot(c.x - x2, c.z - z2) > c.r + 1.4)) { b.add(DRUMLET, (x + x2) / 2, gg + s * 0.62, (z + z2) / 2, { ry: d + 0.12 * k, rx: Math.PI / 2 + 0.05 * (k % 3 - 1), order: 'YXZ', sx: s * 2, sy: l * 0.9, sz: s * 1.8, color: ['#4d464a', '#6a4d3a', '#575056', '#8c6a3e', '#cfc4a6'][k], jitter: 0.2 }); hard.cap(x, gg + s * 0.62, z, x2, gg + s * 0.62, z2, s * 0.85); } x = x2 + 0.06; z = z2; } }
    for (let k = 0; k < 8; k++) { const a = rng() * TAU, r = 3 + rng() * 17, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; patch(b, env, x, z, 1 + rng() * 1.6, 0.05, k % 2 ? '#e9dfb4' : '#efebdf', '#8e7b56', rng, 11, 0.6, rng() * 3); }
    rubble(b, env, L.x, L.z, 21, 26, 0.55, rng, ['#454046', '#514b50', '#5b4a42'], 0.1);
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); group.add(b.mesh());
    const smoke = particles(tops, 14, { life: 7, rise: 12, size: [0.6, 3.5], spread: 1.6, alpha: 0.7, color: '#16141a', fade: [30, 70], drift: [3, 1], seed: 41, order: 0 });
    const shimmer = particles(tops, 6, { life: 3, rise: 4, size: [0.3, 1.2], spread: 0.6, alpha: 0.25, color: '#ffd9a0', additive: true, fade: [20, 45], seed: 42, order: 0 });
    const glow = P.glowPoints(glowPts, '#ff8a3a', 0.7, 0.8);
    const fizzE = []; for (let k = 0; k < 6; k++) fizzE.push(L.x + (rng() - 0.5) * 30, -0.4, L.z + (rng() - 0.5) * 30);
    const fizz = particles(fizzE, 8, { life: 2.5, rise: 0.4, size: [0.15, 0.5], spread: 3, alpha: 0.8, color: '#f4fbff', fade: [150, 300], seed: 43 });
    group.add(smoke, shimmer, glow, fizz);
    const pk = [0, 3].map((i, n) => { const c = CH[i], x = c.x + c.r + 0.6, z = c.z, y = env.G(x, z);
      return { id: 'vt-ore-' + (n + 1), x, y, z, kind: 'loot', loot: 'ventore', label: 'take the lump of chimney ore', draw: (q) => q.add(ICO, x, y + 0.12, z, { ry: n, sx: 0.4, sy: 0.25, sz: 0.3, color: '#7a5a2a', jitter: 0.25 }) }; });
    return { group, solid: hard.solid, hard, lightAt: null, pickups: pk, tris: b.tris + smoke.userData.tris + shimmer.userData.tris, ticks: [smoke, shimmer, glow, fizz] };
  };
  return def;
}

// ---- The Clam Bank: a sandbank of giant clams, the biggest holding a pearl
/** A giant clam sitting hinge down in the sand: two deep-folded valves gaping at the sky, their lips fitting fold to fold, and between them the
 *  mantle, bright and spotted, rolled out over the lips. s: its size (the lips are about 0.62 s above y). fine: folds per valve drawn fully
 *  (close to 480 triangles, else about 170). hard: gets its shape. */
const MANTLES = [['#2f86f0', '#123a8c', '#8fe0ff'], ['#8a5be8', '#35206e', '#d8b8ff'], ['#1fc8a8', '#0c5a58', '#b8ffe0'], ['#c060d8', '#4a1c5e', '#ffc0ea'], ['#d8a848', '#5e3c1c', '#fff0b0']];
function giantClam(b, hard, x, y, z, ry, s, rng, open, fine) {
  const cs = Math.cos(ry), sn = Math.sin(ry), [mc, md, ml] = MANTLES[(rng() * 5) | 0], LEN = 0.62 * s, HGT = 0.64 * s, FOLD = 5, NC = fine ? 20 : 10, lift = 0.1 * s, ph = rng() * 6;
  const at = (l, u, o) => [x + cs * o + sn * l, y - lift + u, z - sn * o + cs * l];   // l along the hinge, u up, o across
  // a point of a valve: th from one end of the hinge (0) to the other (1), q from the hinge (0) to the lip (1); w: how far out the shell stands there
  const wave = (th) => Math.cos((th - 0.5) * TAU * FOLD * 0.88), wide = (th, q) => s * ((0.08 + open * 0.3) * q * q * Math.sin(Math.PI * clamp(th, 0, 1)) ** 0.45 + 0.3 * Math.sin(Math.min(1, q * 1.05) * 2.75) * Math.sin(Math.PI * clamp(th, 0, 1)) ** 0.6);
  const pt = (sd, th, q, thin = 0) => { const a = (th - 0.5) * 2.7, k = wave(th) * q, r = 1 + 0.07 * k * q; return at(Math.sin(a) * LEN * r * (0.25 + 0.75 * q), Math.max(0, (Math.cos(a) * 0.85 + 0.42) * HGT * q * r), sd * (wide(th, q) - thin) + 0.07 * s * k * Math.sin(Math.PI * clamp(th, 0, 1))); };
  const from = b.idx.length, out = [0, 0, 0], Q = fine ? [0.06, 0.3, 0.55, 0.78, 1] : [0.06, 0.5, 1];
  const grid = (rows, f, col, flip) => { const base = b.pos.length / 3, n = NC + 1, G2 = []; for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) G2.push(f(i, j / NC));
    for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) { const p = G2[i * n + j], l = G2[i * n + Math.max(0, j - 1)], r = G2[i * n + Math.min(NC, j + 1)], u = G2[Math.min(rows - 1, i + 1) * n + j], d = G2[Math.max(0, i - 1) * n + j]; const ax = r[0] - l[0], ay = r[1] - l[1], az = r[2] - l[2], bx = u[0] - d[0], by = u[1] - d[1], bz = u[2] - d[2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const m = (Math.hypot(nx, ny, nz) || 1) * flip; nx /= m; ny /= m; nz /= m;
      col(i, j / NC, ny); b.pos.push(p[0], p[1], p[2]); b.nor.push(nx, ny, nz); b.col.push(out[0], out[1], out[2]);
      if (i + 1 < rows && j < NC) { const a = base + i * n + j; if (flip > 0) b.idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); else b.idx.push(a, a + n + 1, a + 1, a, a + n, a + n + 1); } } };
  for (const sd of [1, -1]) grid(Q.length, (i, th) => pt(sd, th, Q[i]), (i, th) => { const w = wave(th), t = i / (Q.length - 1); lerpCol(out, '#8d8570', '#efe7d2', 0.25 + 0.6 * t + 0.3 * w * t, sd > 0 ? 0.96 : 1); if (t < 0.4 && ((i * 3 + th * 17 + ph) | 0) % 3 === 0) lerpCol(out, '#7f8f6c', '#a4708a', w * 0.5 + 0.5); }, -sd);
  hard.mark(b, from);
  // the mantle: from lip to lip, dipping between, a dark slit down the middle, pale spots along its edge
  const M = fine ? [-1, -0.86, -0.42, 0, 0.42, 0.86, 1] : [-1, -0.7, 0.7, 1];
  grid(M.length, (i, th) => { const m = M[i], t2 = 0.01 + th * 0.98, a = pt(1, t2, 0.97, 0.015 * s), c = pt(-1, t2, 0.97, 0.015 * s), k = m * 0.5 + 0.5, e = Math.abs(m), p = [mix(c[0], a[0], k), mix(c[1], a[1], k), mix(c[2], a[2], k)]; if (e < 1) p[1] += s * (0.045 * Math.sin(e * 3) - 0.1 * (1 - e) ** 2 - 0.01) + 0.012 * s * Math.sin(th * 40 + i * 2); return p; },
    (i, th) => { const e = Math.abs(M[i]); if (e < 0.05) lerpCol(out, '#141c28', md, Math.abs(Math.sin(th * 9 + ph)) * 0.6); else if (e === 1) lerpCol(out, '#efe7d2', '#d9cfb6', wave(th) * 0.5 + 0.5); else lerpCol(out, md, mc, 0.45 + e * 0.6, 0.92 + 0.14 * Math.sin(th * 31 + i * 2.4 + ph)); if (e > 0.6 && e < 1 && Math.sin(th * 47 + ph) > 0.55) lerpCol(out, ml, ml, 0); }, 1);
  hard.fn(x, y - lift + HGT * 0.62, z, s * 0.95, (px, py, pz) => { const dx = px - x, dz = pz - z, o = dx * cs - dz * sn, l = dx * sn + dz * cs, u = py - y + lift, a0 = Math.atan2(l / LEN, u / HGT), a = clamp(a0 * 0.92, -1.35, 1.35), q0 = Math.hypot(l / (LEN * Math.max(0.35, Math.abs(Math.sin(a)) )), 0), rim = Math.max(Math.hypot(Math.sin(a) * LEN, (Math.cos(a) * 0.85 + 0.42) * HGT), 0.2 * s), q = Math.hypot(l, u) / rim, w = wide(a / 2.7 + 0.5, clamp(q, 0, 1)), ho = Math.abs(o) - w, hq = (q - 1) * rim; return Math.max(ho * 0.85, hq) > 0 && ho > 0 && hq > 0 ? Math.hypot(ho, hq) : Math.max(ho * 0.85, hq); });
}
function clamBank(L, env) {
  const def = { L, R: 30, yMin: -14, yMax: -5, solid: null };
  def.build = function* (ctx) {
    const b = new P.Batch(), rng = mulberry(1313), hard = new Hard(), P0 = [[0, 0, 2.6]], py0 = env.G(L.x, L.z);
    // the great one in the middle, tipped a little to the sun, and a clear apron of combed sand and broken shell round it; the others lie in families
    giantClam(b, hard, L.x, py0 - 0.02, L.z, 0.4, 2.6, rng, 0.95, true);
    patch(b, env, L.x, L.z, 2.6, 0.24, null, null, rng, 14, 0.85);
    for (let f = 0; f < 6; f++) { const fa = f / 6 * TAU + 0.5 + rng() * 0.4, fr = 7.5 + (f % 3) * 5.2 + rng() * 2;
      for (let k = 0; k < 6; k++) { const a = fa + rng() * 0.2, q = k ? 1.3 + rng() * 2.6 : 0, t = rng() * TAU, x = Math.sin(a) * fr + Math.sin(t) * q, z = Math.cos(a) * fr + Math.cos(t) * q, s = k === 0 ? 1.7 + rng() * 0.5 : 0.75 + rng() * 0.75; if (Math.hypot(x, z) > 27 || P0.some((p) => Math.hypot(p[0] - x, p[1] - z) < (p[2] + s) * 0.66 + 0.15)) continue; P0.push([x, z, s]);
        const X = L.x + x, Z = L.z + z, g = env.G(X, Z); giantClam(b, hard, X, g - 0.03, Z, rng() * TAU, s, rng, 0.35 + rng() * 0.6, s > 1.15); patch(b, env, X + 0.2 * s, Z + 0.1 * s, s * 0.95, 0.12 * s, null, null, rng, 7, 0.8, rng() * 3); }
      // each family lies about a low coral head
      const x = L.x + Math.sin(fa + 0.22) * (fr + 1.2), z = L.z + Math.cos(fa + 0.22) * (fr + 1.2), g = env.G(x, z); if (P0.every((p) => Math.hypot(p[0] + L.x - x, p[1] + L.z - z) > p[2] * 0.6 + 0.8)) { boulderCoral(b, x, g, z, 0.75 + rng() * 0.3, rng, ['#d8b45c', '#c98a72', '#9fbf7a'][f % 3], '#6e6248'); branchCoral(b, x + 0.9, g, z + 0.4, 0.6, rng, '#c79a62', '#7a5a3e', '#f4ecc8', 5); boulderCoral(b, x - 0.7, g, z - 0.6, 0.4, rng, '#b07aa8', '#5e4660'); }
      if (ctx.clock.over()) yield; }
    // old shells: single valves lying open side up or down, half filled with sand, and chips of them everywhere
    for (let k = 0; k < 8; k++) { const a = k * 2.4 + 1, r = 3.4 + (k * 3.9) % 20, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, g = env.G(x, z), s = 0.35 + rng() * 0.3, t = rng() * 6; if (P0.some((p) => Math.hypot(p[0] + L.x - x, p[1] + L.z - z) < p[2] * 0.7 + 0.3)) continue;
      skin(b, 2, 10, (i, j) => { const q = j / 10 * TAU, w = (i ? 0.62 : 1) * s * (1 + 0.13 * Math.cos(q * 5) * (Math.cos(q) > -0.3 ? 1 : 0.2)), u = Math.sin(q) * w, v = Math.cos(q) * w * 0.66; return [x + u * Math.cos(t) + v * Math.sin(t), g + (i ? 0.17 : -0.03) * s, z - u * Math.sin(t) + v * Math.cos(t)]; }, (i, j, ny, out) => lerpCol(out, '#a49b84', '#eae2ce', i ? 0.8 : j & 1 ? 0.35 : 0.7), [x, g + 0.24 * s, z]); }
    rubble(b, env, L.x, L.z, 24, 60, 0.24, rng, ['#efe8d6', '#d8cfba', '#c2b79e'], 0.1);
    // turtle grass in beds, leaning with the drift of the water
    for (let k = 0; k < 13; k++) { const a = k * 2.4 + 0.3, r = 5 + (k * 7.3) % 22, x0 = L.x + Math.sin(a) * r, z0 = L.z + Math.cos(a) * r; for (let j = 0; j < 46; j++) { const q = rng() * TAU, d = Math.sqrt(rng()) * 1.9, x = x0 + Math.sin(q) * d, z = z0 + Math.cos(q) * d * 0.7, h = (0.95 - 0.25 * d) * (0.6 + rng() * 0.6); if (P0.some((p) => Math.hypot(p[0] + L.x - x, p[1] + L.z - z) < p[2] * 0.55)) continue; const g = env.G(x, z); spike(b, x, g - 0.03, z, x + 0.22 * h + (rng() - 0.5) * 0.2, g + h, z + 0.12 * h + (rng() - 0.5) * 0.2, 0.07, '#44683a', j % 4 ? '#8fb85e' : '#b8c878', 0.35); } if ((k & 3) === 3 && ctx.clock.over()) yield; }
    if (ctx.clock.over()) yield;
    const group = new THREE.Group(); group.add(b.mesh());
    const g = env.G(L.x, L.z), py = g - 0.12 + 0.66 * 2.6;
    const pickups = [{ id: 'cb-pearl', x: L.x, y: py, z: L.z, kind: 'loot', loot: 'giantpearl', label: 'take the giant pearl', reach: 2.8, draw: (q) => q.add(P.sphG(), L.x, py + 0.06, L.z, { sx: 0.22, sy: 0.22, sz: 0.22, color: '#f4efe6', jitter: 0 }) }];
    return { group, solid: hard.solid, hard, lightAt: null, pickups, tris: b.tris };
  };
  return def;
}
const BUILDERS = { needle, lighthouse, buoy: bellBuoy, raft, breaker, steam, whirlpool, crown, bluehole: blueHole, fall: whaleFall, fans: fanGarden, vents, clams: clamBank };

// ---------------------------------------------------------------------------------------------------------------------
// The module
// ---------------------------------------------------------------------------------------------------------------------
const PAPERS = { lighthouse: 'lm-log', raft: 'lm-bottle' };
const NEAR_PAD = 260, UNLOAD_PAD = 460, FAR_R = 3600, REACH = 2.4;

const SEA_KIT = { mulberry, rod, perchedBird, BLOCKS, ICO, OCT, CONE5, CONE3, particles, foamRibbon, shapesSolid, setMix, setGlow, skin, tube, rubble, boulderCoral, branchCoral, plateCoral, tubeSponge, tuft };

export function createLandmarks({ scene, world, state, player = null, ocean = null, camera = null, boat = null } = {}) {
  const root = new THREE.Group(); root.name = 'landmarks'; scene.add(root);
  const G = (x, z) => world.groundAt(x, z);
  const foundMap = () => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const found = (id) => !!foundMap()[id];
  const ui = makeUI(), audio = makeBell();
  let clockT = 0;
  const _sand = new THREE.Color('#b9b196'), field = world.field;
  const env = { G, ocean, camera, time: () => clockT,
    /** the colour of the sea bed at a point, into out: silt drifted against things is the same sand */
    sand(x, z, out) { if (field && field.paint) field.paint(x, z, G(x, z), 1, _sand); out[0] = _sand.r; out[1] = _sand.g; out[2] = _sand.b; },
    gameTime: () => (state.g.day || 1) * 1200 + (state.g.time || 0),
    bell(x, z, k) { if (!player) return; const d = Math.hypot(x - camera.position.x, z - camera.position.z); if (d < 420) audio.ring(k * Math.pow(1 - d / 420, 2), player.mode === 'dive'); } };
  if (!installed) console.info('Landmarks: withLandmarks() was not called before createWorld; the places sit on the plain sea floor.');

  const recs = LANDMARKS.map((L) => { const d = BUILDERS[L.id](L, env); return { L, d, state: 'far', gen: null, res: null, far: null, pickMeshes: new Map(), glints: null, x: L.x, z: L.z, dist: 1e9 }; });
  const named = recs.length;   // the ones after this have no name, no line and no mark on the map: they are only there to be come upon
  for (const q of seaPlaces(env, SEA_KIT)) recs.push({ ...q, state: 'far', gen: null, res: null, far: null, pickMeshes: new Map(), glints: null, x: q.L.x, z: q.L.z, dist: 1e9 });
  const byId = Object.fromEntries(recs.map((r) => [r.L.id, r]));
  const findFns = [];
  const clock = { t0: 0, ms: 2.5, over() { return performance.now() - this.t0 > this.ms; } };
  const stats = { live: 0, far: 0, building: null, maxStepMs: 0, buildMs: {}, tris: {} };
  let building = null, farJob = null;
  const rumoured = (L) => { const R = L.rumour; if (!R) return false; if (R.note) return found(R.note); const ch = state.g.charts; return Array.isArray(ch) && ch.includes(R.chart); };

  // ---- build and dispose
  function startBuild(r) { r.state = 'building'; r.gen = r.d.build({ clock }); r.ms = 0; building = r; }
  function finishBuild(r, res) {
    r.res = res; r.state = 'live'; r.gen = null; building = null; root.add(res.group);
    for (const p of res.pickups) if (!found(p.id)) addPickupMesh(r, p);
    refreshGlints(r); stats.tris[r.L.id] = res.tris; stats.live++;
  }
  function addPickupMesh(r, p) {
    if (!p.draw) return;
    const b = new P.Batch();
    if (p.local) { p.draw(b); const m = b.mesh(); r.res.group.add(m); r.pickMeshes.set(p.id, m); return; }   // moving places draw pickups in their own frame
    p.draw(b); const m = b.mesh(r.res.lightAt); r.res.group.add(m); r.pickMeshes.set(p.id, m);
  }
  function refreshGlints(r) {
    if (r.glints) { r.glints.parent && r.glints.parent.remove(r.glints); r.glints.geometry.dispose(); r.glints.material.dispose(); r.glints = null; }
    const pts = []; for (const p of r.res.pickups) if (!found(p.id)) { const q = p.local || p; pts.push(q.x, q.y + 0.35, q.z); }
    if (pts.length) { r.glints = P.glowPoints(pts, '#fff2c4', 0.35, 1); r.res.group.add(r.glints); }
  }
  function disposeObj(o) {
    o.traverse((c) => {
      if (c.geometry) c.geometry.dispose(); if (c.isInstancedMesh) c.dispose();   // (its places and colours on the card too)
      const m = c.material; if (m && m !== rockMaterial() && m !== FAN_MAT && !m.userData.shared && !(Array.isArray(m))) m.dispose();
    });
  }
  function dispose(r) {
    if (r.state === 'building') { r.gen = null; building = null; r.state = 'far'; return; }
    if (r.state !== 'live') return;
    if (r.res.drop) r.res.drop();   // (corals of the reef's own kit go back first: their shapes are everybody's)
    root.remove(r.res.group); disposeObj(r.res.group);
    r.res = null; r.glints = null; r.pickMeshes.clear(); r.state = 'far'; stats.live--;
  }

  // ---- collisions
  const inBox = (r, x, y, z, pad) => Math.abs(x - r.x) < r.d.R + pad && Math.abs(z - r.z) < r.d.R + pad && y > r.d.yMin - pad && y < r.d.yMax + pad;
  function collide(p, rad) {
    let moved = false;
    for (const r of recs) if (r.state === 'live' && r.res.solid && inBox(r, p.x, p.y, p.z, rad + 1)) { if (pushOut(r.res.solid, p, rad)) moved = true; }
    return moved;
  }
  function solidAt(x, y, z) {
    for (const r of recs) if (r.state === 'live' && r.res.solid && inBox(r, x, y, z, 0.5)) { if (r.res.solid(x, y, z) < 0.3) return true; }
    return false;
  }
  function boatGround(x, z) {
    for (const r of recs) if (r.d.boatGround && Math.abs(x - r.x) < 60 && Math.abs(z - r.z) < 60) { const g = r.d.boatGround(x, z); if (g != null) return g; }
    return null;
  }

  // ---- places: journal and map
  const places = recs.slice(0, named).map((r) => ({ id: r.L.id, name: r.L.name, kind: r.L.kind, surface: r.L.surface, note: r.L.note,
    get x() { return r.x; }, get z() { return r.z; },
    get found() { return found('lm:' + r.L.id); }, get rumoured() { return rumoured(r.L); }, get hint() { return r.L.rumour ? r.L.rumour.text : ''; },
    /** a note found there (the keeper's log, the bottle), for the journal */
    get paper() { const id = PAPERS[r.L.id]; return id && found(id) ? NOTES[id] : null; } }));
  // the places in the open water are in neither list until they have been found: nobody is told that there is something to look for
  const quietRecs = recs.slice(named).filter((q) => q.L.name), quietPlaces = quietRecs.map((q) => ({ id: q.L.id, name: q.L.name, kind: q.L.kind, surface: true, note: q.L.line || '', x: q.x, z: q.z, found: true, rumoured: false, hint: '', paper: null }));
  const shownPlaces = () => { const more = quietPlaces.filter((q) => found('lm:' + q.id)); return more.length ? places.concat(more) : places; };
  const mapList = [];
  function mapPlaces() {
    mapList.length = 0;
    for (let i = 0; i < named; i++) {
      const r = recs[i], L = r.L;
      if (found('lm:' + L.id)) mapList.push({ id: 'lm-' + L.id, kind: 'landmark', name: L.name, x: Math.round(L.x), z: Math.round(L.z), always: true });   // the Drifter: the middle of its loop
      else if (rumoured(L)) { const h = (L.x * 7 + L.z * 13) % 360; mapList.push({ id: 'lm-' + L.id, kind: 'landmark-rumour', name: L.name + '?', x: Math.round(L.x + 140 * Math.sin(h)), z: Math.round(L.z + 140 * Math.cos(h)), always: true }); }
    }
    for (const q of quietPlaces) if (found('lm:' + q.id)) mapList.push({ id: 'lm-' + q.id, kind: 'landmark', name: q.name, x: Math.round(q.x), z: Math.round(q.z), always: true });
    return mapList;
  }
  // where animals gather (pelagic.js); the array and its objects are reused
  const spots = recs.map((r) => ({ id: r.L.id, x: r.L.x, y: 0, z: r.L.z, r: r.d.R, surface: r.L.surface, life: r.L.life || {}, station: r.d.station || null, gy: 0, ready: false }));
  function lifeSpots() {
    for (let i = 0; i < recs.length; i++) { const r = recs[i], s = spots[i]; s.x = r.x; s.z = r.z; if (!s.ready) { s.gy = G(r.L.x, r.L.z); s.ready = true; } }
    return spots;
  }

  // ---- pickups
  let near = null;
  function nearestPickup(pos) {
    let best = null, bd = Infinity;
    for (const r of recs) {
      if (r.state !== 'live' || !r.res.pickups.length) continue;
      if (Math.abs(pos.x - r.x) > r.d.R + 6 || Math.abs(pos.z - r.z) > r.d.R + 6) continue;
      for (const p of r.res.pickups) {
        if (found(p.id)) continue;
        const d = Math.hypot(pos.x - p.x, (pos.y - p.y) * 0.8, pos.z - p.z);
        if (d < (p.reach || REACH) && d < bd) { bd = d; best = { r, p }; }
      }
    }
    return best;
  }
  function take(n) {
    const { r, p } = n, day = state.g.day || 1;
    if (p.kind === 'loot' || p.kind === 'chest') {
      const Lt = LOOT[p.loot];
      const item = { speciesId: 'loot-' + p.loot, name: Lt.name, length: Lt.length, weight: Lt.weight, loot: p.loot };
      const where = state.bagFull && state.bagFull() ? null : state.addLoot ? state.addLoot(item) : null;
      if (!where) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${Lt.name.toLowerCase()}.`, true); return; }
      if (p.kind === 'chest') { state.addMoney(p.amount); ui.toast(`The chest held ${p.amount} coins and a ${Lt.name.toLowerCase()}`, 'The coins are in your purse; the rest is in your bag.'); }
      else ui.toast(`Found: ${Lt.name}`, p.loot === 'ambergris' ? 'Whales make it. Perfumers pay well for it at the market.' : 'It is in your bag. The market buys treasure.');
    } else if (p.kind === 'money') { state.addMoney(p.amount); ui.toast(`Found ${p.amount} old coins`, 'They are in your purse.'); }
    else if (p.kind === 'note') {
      const N = NOTES[p.note]; foundMap()[p.id] = day; ui.note(N.title, N.text);
      const L = LANDMARKS.find((q) => q.rumour && q.rumour.note === p.note); if (L && !found('lm:' + L.id)) setTimeout(() => ui.toast('Marked on your map', `${L.name}: ${L.rumour.text.toLowerCase()}.`), 1800);
    }
    foundMap()[p.id] = day;
    const m = r.pickMeshes.get(p.id); if (m) { m.parent && m.parent.remove(m); m.geometry.dispose(); r.pickMeshes.delete(p.id); }
    refreshGlints(r);
    if (state.emit) state.emit('change');
    state.save && state.save();
    syncMap();
  }
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const mineI = (t) => { const m = player.mode; if (m !== 'helm' && m !== 'crew' && near) { take(near); near = nearestPickup(player.position); return true; } return otherI ? otherI(t) : false; };
    const mineN = () => { if (otherN) otherN(); const m = player.mode; if (m !== 'helm' && m !== 'crew' && near && !player.near?.boat && !player.near?.dock) player.prompt = 'E ' + near.p.label; };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }
  if (state.on) state.on('load', () => { for (const r of recs) dispose(r); near = null; });
  // world.mapPlaces is the shared list map.js draws (guides.js and ruins.js add to it too): keep our entries ('lm-<id>') in step.
  // The journal reads window.__tw.landmarks.places.
  let mapSig = '';
  function syncMap() {
    mapPlaces(); let sig = ''; for (const m of mapList) sig += m.id + m.kind + ';';
    if (sig === mapSig && Array.isArray(world.mapPlaces)) return;
    mapSig = sig;
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const Lm = world.mapPlaces;
    for (let i = Lm.length - 1; i >= 0; i--) if (Lm[i] && typeof Lm[i].id === 'string' && Lm[i].id.startsWith('lm-')) Lm.splice(i, 1);
    for (const m of mapList) Lm.push({ ...m });
  }
  if (state.on) { state.on('change', syncMap); state.on('load', () => { mapSig = '?'; syncMap(); }); }
  findFns.push(syncMap);
  if (state.on) state.on('chart', (id) => {
    for (const L of LANDMARKS) if (L.rumour && L.rumour.chart === id && !found('lm:' + L.id)) setTimeout(() => ui.toast('The chart marks a rumour', `${L.rumour.text}. Look for it on your map.`), 1500);
  });

  // ---- per frame
  let findT = 0, nearT = 0, warnedWhirl = false, warnedCold = false;
  const _pp = new THREE.Vector3();
  function markFound(r) {
    if (r.L.quiet) {   // on the map and in the journal from now on; four of them have a line, the others say nothing
      foundMap()['lm:' + r.L.id] = state.g.day || 1; state.save && state.save(); syncMap();
      if (r.L.line) ui.toast(`You found ${r.L.name.replace(/^The /, 'the ')}`, r.L.line);
      return;
    }
    foundMap()['lm:' + r.L.id] = state.g.day || 1; state.save && state.save();
    const first = r.L.note.split(/(?<=\.)\s/)[0];
    ui.toast(`You found ${r.L.name.replace(/^The /, 'the ')}`, first);
    if (state.emit) state.emit('landmark', r.L.id);
    for (const fn of findFns) { try { fn(places.find((q) => q.id === r.L.id)); } catch (e) { console.error(e); } }
  }
  const api = {
    LANDMARKS, get places() { return shownPlaces(); }, stats, recs, NOTES, LOOT, darkness: 0,
    collide, solidAt, boatGround, mapPlaces, lifeSpots, say: ui.toast,
    onFind(fn) { findFns.push(fn); return () => { const i = findFns.indexOf(fn); if (i >= 0) findFns.splice(i, 1); }; },
    isFound(id) { return found('lm:' + id) || found(id); },
    isRumoured(id) { return byId[id] ? rumoured(byId[id].L) : false; },
    get near() { return near ? { id: near.p.id, label: near.p.label, x: near.p.x, y: near.p.y, z: near.p.z } : null; },
    /** Build every place within radius of (x, z) right now (tests and teleports). */
    buildNow(x, z, radius = 1e9) {
      for (const r of recs) {
        if (Math.hypot(r.x - x, r.z - z) > radius || r.state === 'live') continue;
        if (r.state !== 'building') startBuild(r);
        const saved = clock.ms; clock.ms = 1e9; clock.t0 = performance.now();
        let s; do { s = r.gen.next(); } while (!s.done);
        clock.ms = saved; finishBuild(r, s.value);
      }
    },
    update(dt, t, focus) {
      clockT = t;
      // where things are, stream the near and far versions
      for (const r of recs) {
        if (r.d.pose) { const p = r.d.pose(); r.x = p.x; r.z = p.z; }
        const d = r.dist = Math.hypot(focus.x - r.x, focus.z - r.z), loadR = r.d.loadR ?? r.d.R + NEAR_PAD;
        if (r.state === 'far' && !building && d < loadR) startBuild(r);
        else if (r.state !== 'far' && d > loadR + UNLOAD_PAD) dispose(r);
        if (r.d.far) {
          const farR = r.far ? (r.far.userData.farR ?? FAR_R) : FAR_R;
          if (r.d.farGen) { if (!r.far && r.far !== false && d < FAR_R + 200 && !farJob) farJob = { r, g: r.d.farGen({ clock }) }; }   // (made a little a frame, below)
          else if (!r.far && r.far !== false && d < FAR_R + 200) { try { r.far = r.d.far({ clock }) || false; if (r.far) { root.add(r.far); stats.far++; } } catch (e) { console.error(`Landmarks: far version of ${r.L.id} failed:`, e); r.far = false; } }
          if (r.far) {
            const show = d < farR && (r.far.userData.always || r.state !== 'live');
            r.far.visible = show;
            if (show && r.far.userData.tick) r.far.userData.tick(t);
            if (d > FAR_R + 900) { root.remove(r.far); disposeObj(r.far); r.far = null; stats.far--; }
          }
        }
      }
      if (building) {
        clock.t0 = performance.now();
        let s;
        try { s = building.gen.next(); }
        catch (e) { console.error(`Landmarks: building ${building.L.id} failed:`, e); building.state = 'failed'; building = null; s = null; }
        const ms = performance.now() - clock.t0; stats.maxStepMs = Math.max(stats.maxStepMs, ms);
        if (building) { building.ms += ms; if (s && s.done) { stats.buildMs[building.L.id] = Math.round(building.ms); finishBuild(building, s.value); } }
      }
      if (farJob && !building) {
        const { r, g } = farJob; clock.t0 = performance.now(); let s = null;
        try { s = g.next(); } catch (e) { console.error(`Landmarks: far version of ${r.L.id} failed:`, e); r.far = false; farJob = null; }
        const ms = performance.now() - clock.t0; stats.maxFarStepMs = Math.max(stats.maxFarStepMs || 0, ms);
        if (s && s.done) { farJob = null; r.far = s.value || false; if (r.far) { root.add(r.far); stats.far++; } }
      }
      stats.building = building ? building.L.id : null;
      for (const r of recs) if (r.state === 'live') {
        if (r.res.tick) r.res.tick(dt, t);
        if (r.res.ticks) for (const o of r.res.ticks) o.userData.tick(t);
        if (r.glints) r.glints.userData.tick(t);
      }
      if (!player || state.paused) return;
      const pos = player.position, m = player.mode, inWater = m === 'swim' || m === 'dive';
      // the whirlpool pulls at the boat and at swimmers
      { const W = byId.whirlpool; if (W.dist < 90) {
        const pull = (o, R, k) => { const dx = o.x - W.x, dz = o.z - W.z, d = Math.hypot(dx, dz); if (d > R || d < 0.5) return false; const f = k * (1 - d / R); o.x += (-dz / d * 0.85 - dx / d * 0.3) * f * dt; o.z += (dx / d * 0.85 - dz / d * 0.3) * f * dt; return true; };
        let pulled = false;
        if (boat && (m === 'helm' || m === 'crew')) pulled = pull(boat.position, 75, 1.6);
        else if (inWater && pos.y > -18) pulled = pull(pos, 55, 1.2);
        if (pulled && !warnedWhirl) { warnedWhirl = true; ui.toast('The sea is turning here', m === 'helm' ? 'It pulls the boat round. Keep the sails full to sail clear.' : 'The current pulls you round. Swim hard to get out.', true); }
      } }
      // the cold under the blue hole's ledge
      { const B = byId.bluehole; api.darkness = 0;
        if (inWater && B.dist < HOLE.r0 && pos.y < -14) { api.darkness = 1 - B.d.lightAt(pos.x, pos.y, pos.z);
          if (pos.y < -30 && !warnedCold) { warnedCold = true; ui.toast('The water turns cold and dark', 'Below the ledge the hole goes down further than your air will take you.', true); } } }
      // find places
      findT -= dt;
      if (findT <= 0) {
        findT = 0.25;
        for (const r of recs) {
          const L = r.L; if (found('lm:' + L.id)) continue;
          if (L.surface) { if (r.dist < L.findR) markFound(r); continue; }
          if (!inWater || Math.hypot(pos.x - r.x, pos.z - r.z) > L.findR) continue;
          if (L.findDepth && pos.y > spots[recs.indexOf(r)].gy + L.findDepth) continue;
          markFound(r);
        }
      }
      nearT -= dt;
      if (nearT <= 0) { nearT = 0.1; near = m === 'helm' || m === 'crew' ? null : nearestPickup(pos); }
      if (near && camera) { _pp.set(near.p.x, near.p.y + 0.7, near.p.z).project(camera); ui.prompt(_pp.z < 1 ? near.p.label : null, (_pp.x + 1) / 2 * innerWidth, (1 - _pp.y) / 2 * innerHeight); }
      else ui.prompt(null);
    },
  };
  lifeSpots(); syncMap();
  return api;
}

// ---------------------------------------------------------------------------------------------------------------------
// The bell's voice: a struck bell from a few inharmonic partials, made with Web Audio after the first click or key
// ---------------------------------------------------------------------------------------------------------------------
function makeBell() {
  let ac = null, out = null;   // the shared context (audio.js), taken on the first ring after the first click or key
  return (globalThis.__twAudio ??= {}).bell = {
    ring(k, under) {
      if (k < 0.01 || audio.muted) return;
      if (!ac) { ac = audio.ctx; if (!ac) return; out = ac.createGain(); out.gain.value = 0.5; out.connect(audio.out); }
      if (ac.state !== 'running') return;
      const now = ac.currentTime, vol = k * 0.22 * 0.5 * (under ? 0.35 : 1);   // (0.5: the level the dive volume default used to give; the player's volume is on the master bus)
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = under ? 700 : 4200; lp.Q.value = 0.5; lp.connect(out);
      // the fundamental is doubled a couple of hertz apart so the ring beats slowly, as a real cast bell does; a 12 ms strike (5 ms clicked)
      for (const [f, a, d, det] of [[1, 0.65, 3.2, 0], [1, 0.45, 3.0, 1.7], [2.76, 0.5, 1.8, 0], [5.4, 0.28, 0.9, 0], [8.93, 0.12, 0.45, 0]]) {
        const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 410 * f + det; o.connect(g); g.connect(lp);
        g.gain.value = 0; g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol * a, now + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, now + d);
        o.start(now); o.stop(now + d + 0.05);
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// UI: the find toast, the floating "E take ..." prompt and the note card (same look as discoveries.js)
// ---------------------------------------------------------------------------------------------------------------------
function makeUI() {
  const css = document.createElement('style');
  css.textContent = `
.lm-toast { position: fixed; left: 50%; top: calc(118px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font: 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
  pointer-events: none; text-align: center; max-width: min(560px, calc(100vw - 64px)); z-index: 21; }
.lm-toast.show { opacity: 1; transform: translate(-50%, 0); }
.lm-toast b { color: #ffd27a; font-weight: 600; } .lm-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.lm-toast.warn b { color: #ffb4a0; }
.lm-prompt { position: fixed; left: 0; top: 0; transform: translate(-50%, -100%); background: rgba(8, 30, 46, 0.8); color: #eaf7ff; padding: 4px 9px; border-radius: 7px;
  font: 12.5px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; white-space: nowrap; z-index: 6; display: none; }
.lm-prompt kbd { color: #ffd27a; font: inherit; font-weight: 600; margin-right: 4px; }
.lm-note { position: fixed; left: 50%; bottom: calc(92px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: min(460px, calc(100vw - 32px));
  background: #efe4c8; color: #3a2e1e; border-radius: 6px; padding: 16px 18px 12px; font: 15px/1.5 Georgia, "Times New Roman", serif; box-shadow: 0 8px 28px rgba(0,0,0,.4);
  z-index: 22; display: none; }
.lm-note h3 { margin: 0 0 6px; font: 600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a5a2e; }
.lm-note p { margin: 0 0 8px; } .lm-note small { font: 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a6a52; }`;
  document.head.appendChild(css);
  const toast = document.createElement('div'); toast.className = 'lm-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const prompt = document.createElement('div'); prompt.className = 'lm-prompt'; document.body.appendChild(prompt);
  const note = document.createElement('div'); note.className = 'lm-note'; note.setAttribute('role', 'dialog'); document.body.appendChild(note);
  let tt = 0, nt = 0, lastPrompt = '';
  const queue = [];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  note.addEventListener('pointerdown', (e) => { e.stopPropagation(); note.style.display = 'none'; });
  addEventListener('keydown', (e) => { if (note.style.display === 'block' && (e.code === 'Escape' || e.code === 'Enter')) { note.style.display = 'none'; if (e.code === 'Escape') e.stopImmediatePropagation(); } }, true);
  function show(title, sub, warn) {
    toast.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; toast.classList.toggle('warn', !!warn); toast.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => { toast.classList.remove('show'); const n = queue.shift(); if (n) setTimeout(() => show(...n), 350); }, 4200);
  }
  return {
    toast(title, sub = '', warn = false) { if (toast.classList.contains('show')) { if (queue.length < 4) queue.push([title, sub, warn]); } else show(title, sub, warn); },
    note(title, text) {
      note.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p><small>Click or press Esc to put it away. Your journal keeps a copy.</small>`; note.style.display = 'block';
      clearTimeout(nt); nt = setTimeout(() => { note.style.display = 'none'; }, 25000);
    },
    prompt(label, x, y) {
      if (!label) { if (lastPrompt) { prompt.style.display = 'none'; lastPrompt = ''; } return; }
      if (label !== lastPrompt) { prompt.innerHTML = `${kbd('E')}${esc(label)}`; lastPrompt = label; prompt.style.display = 'block'; }
      prompt.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    },
  };
}
