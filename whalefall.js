// Tidewright: the whale fall off Whalebone (Phase 7, agent living). An old whale dies of age (a natural death: whales are
// never caught or harmed by the player), floats for a few days with gulls on the downwind side and tiger sharks under her,
// then sinks into the deep water beyond the Whalebone Wall and becomes a reef of her own over the next weeks, in the stages
// of docs/drafts/phase7-dives-nests-whalefall.md section 3 (scavengers, then bone-eating life, then a bone reef).
// The bottom lies about 240 m down, far below any dive: you watch it with a camera lowered on a line from the boat.
//
//   const fall = createWhaleFall({ scene, world, state, player, boat, ocean, camera, cam, net, journal });   (window.__tw.whalefall)
//   fall.update(dt, t, focus)      once per frame (index.html, with the other Phase 7 living hooks)
//   fall.age()                     days since she died (null before it starts); fall.stage() -> STAGES entry or null
//   fall.lowered                   true while the camera is down; fall.lower() / fall.raise()
//   fall.photo()                   the camera's photograph (F while it is down): Dr Quayle's rib and fish records
//   fall.start(day, hour)          tests: start the fall now (normally it starts the first time you come near Whalebone)
//   fall.notes()                   the found-story style notebook text (section 3e) once the bone reef has been seen
//
// Pure part (node-safe, tests/living/node.mjs): FALL, STAGES, stageOf(dayNumber), dayNumber(age), life(age, out),
// curve(spec, age), cleanFallSave(o), TAM_LINES, JORY_LINES, townLineFor(who, age, said).
// Save: state.g.whalefall = { v: 1, d0, h0, jobs: { gulls, rib0, ribA, rib, fish }, seen: { stageId: day }, said: [] }.
// Co-op: the host's fall is the shared one. The host publishes w.wf = [d0, h0 x100, host day, host hour x100]; a guest
// reads its age from that and draws the host's fall. Each player's research jobs are their own.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import * as P from './poi-props.js';
import { coopHub } from './coophome.js';
import { hookInteract } from './critters.js';
import { isAction, held, tokensFor, kbd } from './controls-settings.js';   // the player's chosen keys
import { homeHooks } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

// ═════════════════════════════ THE TABLE (every number in one place) ═════════════════════════════
export const FALL = {
  whalebone: { x: 700, z: 5700 },
  // Where she floats and settles: south of Whalebone, past the foot of the Whalebone Wall (seafloor.js, R0 585 m), where the
  // trench floor lies about 240 m down. Real whale falls studied with these stages lie hundreds of metres deep.
  site: { x: 760, z: 6760 },
  earliestDay: 2,          // she can die from this day on ...
  noticeR: 3200,           // ... and does on the first day you come within this many metres of Whalebone
  sinkDays: [3, 3.3],      // ages (days) over which she loses her buoyancy and settles
  drift: 45,               // m: how far she drifts downwind while she floats
  slickR: 70,              // m: the slick of scraps downwind of her (keep out of it)
  countR: [90, 450],       // m: Dr Quayle's gull count is made from the boat, outside the slick and within this range
  camReach: 55,            // m from the point above the fall: close enough to lower the camera
  camR: [6, 26],           // m: the lowered camera's distance from the bones
  camH: [1.5, 14],         // m: its height above the bones
  lampReach: 22,           // m: the camera's lamp (SHARED lamp slot 4, held while the camera is down)
  lampSlot: 4,
  ribDays: 5,              // days between the two rib photographs
  ribGrow: 0.3,            // the pale mat must have spread this much (life().mats) between them
  pay: { gulls: 60, rib: 140, fish: 90 },   // coins from Dr Quayle for each research job (docs/PROGRESSION.md research pay range)
  gulls: 26, tigers: 3,    // animals at the floating whale
  bodyLen: 14,             // m: an old whale of a middling kind
  view: { surface: 2600, bottom: 160 },   // m: drawn within (surface group from the camera; the bottom only near the bones)
};
// The stages, from the draft: day numbers (day 1 is the day she died). The floating phase comes first; the stages on the
// bottom overlap (life() below), and the bone reef remains after day 56.
export const STAGES = [
  { id: 'drift', name: 'Surface drift', from: 1, to: 3,
    seen: 'The old whale floats on her side off Whalebone. Gulls gather on the downwind side.',
    arrivals: 'Laughing gulls pick at floating scraps, and tiger sharks scavenge at the carcass.',
    fact: 'Gas from decay can keep a carcass afloat until it escapes or the body loses buoyancy.' },
  { id: 'mobile', name: 'Mobile scavengers', from: 4, to: 10,
    seen: 'The carcass has settled on the deep slope below Whalebone. Big animals arrive and leave, and the ribs begin to show.',
    arrivals: 'Sleeper sharks, hagfish and scavenging crabs feed on soft tissue.',
    fact: 'Large scavengers remove most of the whale’s soft tissue before the bones lie bare.' },
  { id: 'enrich', name: 'Enrichment opportunists', from: 11, to: 20,
    seen: 'The large scavengers thin out. Small animals crowd the scraps and darkened sand around the exposed bones.',
    arrivals: 'Bristle worms and amphipods feed in the enriched sediment, with small crabs working along its edge.',
    fact: 'Scraps from the carcass enrich the nearby sediment and support dense patches of small animals.' },
  { id: 'sulphide', name: 'Sulphide stage', from: 21, to: 35,
    seen: 'Pale bacterial mats spread over parts of the bones and into the sediment beneath them. Small snails gather near the edges of the mats.',
    arrivals: 'Sulphur-oxidising bacteria, small grazing snails and bone-eating Osedax worms occupy different parts of the fall.',
    fact: 'Microbes breaking down fats in buried bone can produce sulphide, which other bacteria use for energy.' },
  { id: 'reef', name: 'Bone reef', from: 36, to: 56,
    seen: 'The exposed ribs stand clear of the sand. Small fish hold in their lee, and young corals appear on firm bone on the current-facing side.',
    arrivals: 'Encrusting sponges, small deep-water corals and bottom fish such as conger eels.',
    fact: 'Once the rich food supply dwindles, exposed bone can still provide a hard surface for animals to settle on.' },
];
// What lives there at an age (days since she died): trapezoids [rise from, full at, full until, gone at, what is left after].
// They overlap on purpose: the draft says the stages on the bottom overlap.
export const CURVES = {
  float:   [-1, 0, 3, 3.3, 0],       // afloat (the sink: FALL.sinkDays)
  gulls:   [0, 0.15, 3, 3.3, 0],
  tigers:  [0.2, 0.6, 2.8, 3.3, 0],
  slick:   [0.1, 0.5, 3, 3.6, 0],
  tissue:  [-1, 0, 3.3, 12, 0],      // soft tissue left on the carcass
  bigScav: [3.3, 4.2, 9, 15, 0],     // sleeper sharks and hagfish
  crabs:   [3.6, 5.5, 18, 26, 0.15],
  small:   [8.5, 11.5, 22, 36, 0.2], // bristle worms and amphipods
  dark:    [8, 13, 38, 56, 0.35],    // the darkened, enriched sand
  mats:    [19, 24, 33, 46, 0.25],   // pale bacterial mats
  snails:  [20, 25, 34, 46, 0.15],
  osedax:  [18, 24, 40, 56, 0.3],
  sponges: [33, 42, 1e9, 1e9, 1],
  fish:    [34, 40, 1e9, 1e9, 1],
  conger:  [36, 44, 1e9, 1e9, 1],
  corals:  [40, 56, 1e9, 1e9, 1],    // young corals: they only start on the bare bone
};
// Old Tam (the retired whaler) and Jory, from the draft (3b, 3c): what they say at the Gull and Anchor and the quay while the
// fall is on. [line, from age, to age]
export const TAM_LINES = [
  ['I used to watch for gulls to find a whale we’d struck, and you can read much the same sign from well back.', 0, 3.3],
  ['Keep out of the slick when you pass her, for the sharks come up where the scraps drift.', 0, 3.3],
  ['Lower the camera beside the bones, where you can see what comes in from the sand.', 3.3, 35],
  ['Go back when the ribs have stood bare for a while, and you’ll see the small fish holding out of the current.', 20, 60],
];
export const JORY_LINES = [
  ['Watch the gulls landing downwind, where the loose scraps have drifted.', 0, 3.3],
  ['If the terns keep plunging well clear of the gulls, look for a separate school of baitfish.', 0, 3.3],
];
// Dr Quayle's research jobs (3d) and the notebook (3e), from the draft.
export const JOBS = {
  gulls: 'Count the gulls resting downwind of the whale from well outside the slick.',
  rib: 'Photograph the same exposed rib on two visits to record the spread of the pale bacterial mat.',
  fish: 'Record which fish shelter between the ribs once the large scavengers have gone.',
};
export const NOTEBOOK = { title: 'The whale fall off Whalebone', text: 'I first saw the whale from the boat. The gulls were landing downwind of her and picking at scraps. By my next visit she had sunk. I lowered the camera over the shelf and saw a hagfish draw back under a rib. Later there were small worms in the sand round the bones. A pale patch spread along the rib I had photographed. When I went back after the mats had thinned, little fish were holding in the lee of the bones. I nearly missed the new coral. It was no bigger than the knot at the end of the camera line.' };

// ═════════════════════════════ rules (pure) ═════════════════════════════
/** A trapezoid [a, b, c, d, rest] at age t: 0 before a, rising to 1 at b, 1 until c, falling to rest at d, rest after. */
export function curve(S, t) {
  const [a, b, c, d, rest] = S;
  if (t < a) return 0;
  if (t < b) return b > a ? (t - a) / (b - a) : 1;
  if (t <= c) return 1;
  if (t < d) return 1 + (rest - 1) * (t - c) / (d - c);
  return rest;
}
/** Day number (1 on the day she died) from the age in days. */
export const dayNumber = (age) => Math.floor(age) + 1;
/** The stage on a day number (after the last stage: the bone reef remains). null before day 1. */
export function stageOf(n) {
  if (!(n >= 1)) return null;
  for (const S of STAGES) if (n >= S.from && n <= S.to) return S;
  return STAGES[STAGES.length - 1];
}
/** Everything alive at the fall at an age, 0..1 each (CURVES), into out. */
export function life(age, out = {}) { for (const k in CURVES) out[k] = age == null ? 0 : curve(CURVES[k], age); return out; }
/** How far she has sunk at an age: 0 afloat, 1 on the bottom. */
export function sunk(age) { const [a, b] = FALL.sinkDays; return age <= a ? 0 : age >= b ? 1 : (age - a) / (b - a); }
/** The line Old Tam ('tam') or Jory ('jory') says about the fall at this age, or null; said: keys already said (one each). */
export function townLineFor(who, age, said = []) {
  if (age == null) return null;
  const L = who === 'tam' ? TAM_LINES : who === 'jory' ? JORY_LINES : null; if (!L) return null;
  for (let i = 0; i < L.length; i++) { const [line, a, b] = L[i], key = who + i; if (age >= a && age < b && !said.includes(key)) return { line, key }; }
  return null;
}
export function cleanFallSave(o) {
  const ok = o && typeof o === 'object' && !Array.isArray(o) ? o : {}, num = (v) => (Number.isFinite(v) ? v : null);
  const j = ok.jobs && typeof ok.jobs === 'object' ? ok.jobs : {};
  const seen = {}; if (ok.seen && typeof ok.seen === 'object') for (const S of STAGES) if (Number.isFinite(ok.seen[S.id])) seen[S.id] = ok.seen[S.id];
  return { v: 1, d0: Number.isInteger(ok.d0) && ok.d0 >= 1 ? ok.d0 : null, h0: Math.max(0, Math.min(24, num(ok.h0) ?? 0)),
    jobs: { gulls: num(j.gulls) ?? 0, rib0: num(j.rib0), ribA: num(j.ribA), rib: num(j.rib) ?? 0, fish: num(j.fish) ?? 0 },
    seen, said: Array.isArray(ok.said) ? ok.said.filter((s) => typeof s === 'string').slice(0, 16) : [], note: !!ok.note };
}

// ═════════════════════════════ shapes ═════════════════════════════
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const TAU = Math.PI * 2;
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A Batch as a plain BufferGeometry with vertex colours (for a toon material or an InstancedMesh). */
function batchGeo(b) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
  g.computeBoundingSphere();
  return g;
}
const rod = (b, ax, ay, az, bx, by, bz, r, color) => {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz); if (L < 1e-4) return;
  _v.set(dx / L, dy / L, dz / L); _q.setFromUnitVectors(_w.set(0, 1, 0), _v); _e.setFromQuaternion(_q, 'XYZ');
  b.add(P.cylG(), (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, { rx: _e.x, ry: _e.y, rz: _e.z, sx: r * 2, sy: L, sz: r * 2, color, jitter: 0.1 });
};
// The body (along +z, head forward, lying on her left side: the pale belly faces +x). Length FALL.bodyLen.
function whaleBody(bloat = 1) {
  const L = FALL.bodyLen, prof = [[0, -0.5], [0.06, -0.47], [0.1, -0.4], [0.13, -0.25], [0.15, -0.05], [0.14, 0.15], [0.12, 0.3], [0.08, 0.4], [0.05, 0.46], [0.03, 0.5]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * L * (y < 0.3 ? bloat : 1), y * L)), 14);
  g.rotateX(Math.PI / 2); g.scale(1, 0.86, 1);   // lathe y -> z (tail at -z, head at +z), a little flattened
  const b = new P.Batch(), pos = g.attributes.position, col = [], back = new THREE.Color('#4a5157'), belly = new THREE.Color('#b9b2a4');
  b.add(g, 0, 0, 0, { color: '#ffffff', jitter: 0 });
  for (let i = 0; i < pos.count; i++) { const k = THREE.MathUtils.smoothstep(pos.getX(i) / (0.12 * L), -0.2, 0.8); const c = back.clone().lerp(belly, k); col.push(c.r, c.g, c.b); }
  for (let i = 0; i < pos.count; i++) { const j = 0.94 + 0.12 * (((i * 2654435761) >>> 0) / 4294967296); b.col[i * 3] = col[i * 3] * j; b.col[i * 3 + 1] = col[i * 3 + 1] * j; b.col[i * 3 + 2] = col[i * 3 + 2] * j; }
  for (const sd of [-1, 1]) b.add(P.sphG(), sd * 0.9, sd > 0 ? -0.6 : 0.5, L * 0.22, { ry: sd * 0.5, rx: 0.3, sx: 0.35, sy: 2.4, sz: 0.9, color: '#585f64' });   // flippers
  b.add(P.boxG(), 0, 0, -L * 0.5, { sx: 0.25, sy: 3.4, sz: 1.2, color: '#40474c' });   // the flukes (she lies on her side: they stand up)
  b.add(P.sphG(), 0.3, 0, L * 0.45, { sx: 1.2, sy: 1.1, sz: 0.8, color: '#4f565c' });   // the blunt head
  const geo = batchGeo(b); g.dispose(); return geo;
}
// The skeleton on the bottom, along +z: spine, skull, jaws, ribs arched clear of the sand, flipper bones. Also returns the
// points where things settle: [{ x, y, z, up }] (local).
function skeleton() {
  const b = new P.Batch(), L = FALL.bodyLen, BONE = '#ddd5c2', BONE2 = '#c4b99f', pts = [], rng = mulberry(7041);
  const spine = (t) => ({ x: 0.25 * Math.sin(t * 4.1), y: 0.35 + 0.25 * Math.sin(t * Math.PI), z: (t - 0.5) * L * 0.92 });
  for (let k = 0; k < 40; k++) {
    const t = k / 39, p = spine(t), q = spine(Math.min(1, t + 0.026)), r = 0.12 + 0.24 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5);
    rod(b, p.x, p.y, p.z, q.x, q.y, q.z, r, k % 2 ? BONE : BONE2);
    b.add(P.boxG(), p.x, p.y + r + 0.12, p.z, { sx: 0.06, sy: 0.3 * r / 0.25, sz: 0.18, color: BONE2 });
    if (k % 3 === 0) pts.push({ x: p.x, y: p.y + r, z: p.z, up: 1 });
  }
  const sk = spine(1);
  b.add(P.sphG(), sk.x, 0.55, sk.z + 1.5, { sx: 2.0, sy: 1.0, sz: 3.0, color: BONE });
  pts.push({ x: sk.x, y: 1.0, z: sk.z + 1.5, up: 1 }, { x: sk.x + 0.7, y: 0.9, z: sk.z + 0.6, up: 1 });
  for (const sd of [-1, 1]) rod(b, sk.x + sd * 0.55, 0.25, sk.z + 0.3, sk.x + sd * 1.0, 0.12, sk.z + 4.6, 0.14, BONE2);
  // ribs: arched over the chest, a few fallen outward
  for (let k = 0; k < 13; k++) for (const sd of [-1, 1]) {
    const t = 0.5 + k * 0.028, p = spine(t), fallen = rng() < 0.25, R = 2.2 - Math.abs(k - 5) * 0.11;
    let prev = { x: p.x, y: p.y, z: p.z };
    for (let j = 1; j <= 5; j++) {
      const ph = j / 5 * 1.55, out = Math.sin(ph) * R, up = fallen ? 0.1 * (1 - j / 5) : Math.cos(ph) * R * 0.75;
      const n = { x: p.x + sd * out, y: Math.max(0.08, (fallen ? p.y * (1 - j / 5) : p.y) + up - (fallen ? 0 : 0.35 * j / 5)), z: p.z + (fallen ? 0.2 * j : 0) };
      rod(b, prev.x, prev.y, prev.z, n.x, n.y, n.z, 0.075, BONE); prev = n;
      if (j === 2 || j === 4) pts.push({ x: n.x, y: n.y + 0.06, z: n.z, up: 0.5 + 0.5 * Math.cos(ph) });
    }
  }
  for (const sd of [-1, 1]) { const a = spine(0.72); rod(b, a.x + sd * 0.5, 0.2, a.z, a.x + sd * 2.6, 0.1, a.z - 0.6, 0.11, BONE2); }   // flipper bones
  return { geo: batchGeo(b), pts };
}
// Small animals and growths: one small geometry each (an InstancedMesh per kind).
function smallGeos() {
  const G = {}, mk = (fn) => { const b = new P.Batch(); fn(b); return batchGeo(b); };
  G.gull = mk((b) => { b.add(P.sphG(), 0, 0, 0, { sx: 0.16, sy: 0.15, sz: 0.42, color: '#f4f2ec' }); b.add(P.sphG(), 0, 0.08, 0.2, { sx: 0.12, sy: 0.12, sz: 0.13, color: '#2a2a2c' });
    b.add(P.coneG(), 0, 0.06, 0.32, { rx: Math.PI / 2, sx: 0.04, sy: 0.12, sz: 0.04, color: '#9b2a22' });
    for (const sd of [-1, 1]) b.add(P.boxG(), sd * 0.42, 0.04, -0.02, { rz: sd * 0.08, sx: 0.72, sy: 0.025, sz: 0.2, color: '#5f646a' }); });
  G.tiger = mk((b) => { b.add(P.sphG(), 0, 0, 0, { sx: 0.7, sy: 0.6, sz: 3.6, color: '#6c6a5e' }); b.add(P.sphG(), 0, -0.12, 0.05, { sx: 0.6, sy: 0.35, sz: 3.2, color: '#d6d0c0' });
    b.add(P.coneG(), 0, 0.5, 0.2, { rx: -0.35, sx: 0.12, sy: 0.75, sz: 0.55, color: '#5d5b50' }); b.add(P.coneG(), 0, 0.3, -1.95, { rx: -0.9, sx: 0.08, sy: 0.9, sz: 0.4, color: '#5d5b50' });
    b.add(P.coneG(), 0, -0.25, -1.85, { rx: -2.3, sx: 0.08, sy: 0.55, sz: 0.3, color: '#5d5b50' });
    for (const sd of [-1, 1]) b.add(P.boxG(), sd * 0.5, -0.2, 0.5, { rz: sd * 0.5, sx: 0.7, sy: 0.05, sz: 0.35, color: '#5d5b50' }); });
  G.sleeper = mk((b) => { b.add(P.sphG(), 0, 0, 0, { sx: 0.8, sy: 0.75, sz: 4.2, color: '#3b3d3f' }); b.add(P.coneG(), 0, 0.35, -0.9, { rx: -0.5, sx: 0.08, sy: 0.35, sz: 0.3, color: '#33352f' });
    b.add(P.coneG(), 0, 0.15, -2.2, { rx: -1.2, sx: 0.08, sy: 0.8, sz: 0.35, color: '#33352f' }); });
  G.hag = mk((b) => { for (let k = 0; k < 6; k++) b.add(P.sphG(), 0, 0, -k * 0.11, { sx: 0.05, sy: 0.055, sz: 0.14, color: k ? '#b48f8a' : '#c7a39c' }); });
  G.crab = mk((b) => { b.add(P.sphG(), 0, 0.04, 0, { sx: 0.16, sy: 0.07, sz: 0.12, color: '#c9673d' }); for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) b.add(P.boxG(), sd * 0.11, 0.02, -0.05 + k * 0.05, { ry: sd * 0.3, sx: 0.12, sy: 0.015, sz: 0.015, color: '#b9572f' }); });
  G.speck = mk((b) => { b.add(P.cylG(), 0, 0.04, 0, { rz: 1.2, sx: 0.025, sy: 0.12, sz: 0.025, color: '#e7b9a9' }); });
  G.mat = mk((b) => { b.add(P.cylG(), 0, 0.01, 0, { sx: 1, sy: 0.02, sz: 1, color: '#eeeadf', jitter: 0.15 }); });
  G.snail = mk((b) => { b.add(P.coneG(), 0, 0.03, 0, { sx: 0.05, sy: 0.07, sz: 0.05, color: '#d8cfbf' }); });
  G.osedax = mk((b) => { for (let k = 0; k < 3; k++) b.add(P.coneG(), (k - 1) * 0.03, 0.06, (k % 2) * 0.02, { rx: (k - 1) * 0.3, sx: 0.025, sy: 0.12, sz: 0.025, color: '#c8322c' }); });
  G.sponge = mk((b) => { b.add(P.sphG(), 0, 0.06, 0, { sx: 0.3, sy: 0.12, sz: 0.24, color: '#d9a23a', jitter: 0.2 }); b.add(P.sphG(), 0.12, 0.08, 0.06, { sx: 0.14, sy: 0.1, sz: 0.12, color: '#e0b04a' }); });
  G.coral = mk((b) => { for (let k = 0; k < 4; k++) { const a = k * 1.7; b.add(P.coneG(), Math.sin(a) * 0.04, 0.07, Math.cos(a) * 0.04, { rx: Math.cos(a) * 0.4, rz: -Math.sin(a) * 0.4, sx: 0.025, sy: 0.15, sz: 0.025, color: '#e6a3b2' }); } });
  G.fish = mk((b) => { b.add(P.sphG(), 0, 0, 0, { sx: 0.08, sy: 0.12, sz: 0.3, color: '#b8c4cc' }); b.add(P.boxG(), 0, 0, -0.18, { sx: 0.015, sy: 0.12, sz: 0.08, color: '#9aa8b2' }); });
  G.conger = mk((b) => { for (let k = 0; k < 9; k++) b.add(P.sphG(), 0, 0, -k * 0.22, { sx: 0.13, sy: 0.15, sz: 0.3, color: k ? '#5a5c57' : '#6a6c66' }); });
  return G;
}

// ═════════════════════════════ the game side ═════════════════════════════
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KINDS = [   // [kind, geometry, max count, life() key]
  ['hag', 'hag', 14, 'bigScav'], ['sleeper', 'sleeper', 2, 'bigScav'], ['crab', 'crab', 22, 'crabs'], ['speck', 'speck', 90, 'small'],
  ['mat', 'mat', 26, 'mats'], ['snail', 'snail', 40, 'snails'], ['osedax', 'osedax', 90, 'osedax'], ['sponge', 'sponge', 16, 'sponges'],
  ['coral', 'coral', 10, 'corals'], ['fish', 'fish', 26, 'fish'], ['conger', 'conger', 3, 'conger'],
];

export function createWhaleFall({ scene, world, state, player, boat, ocean = null, camera, cam = null, net = null, journal = null, get = (k) => (typeof window !== 'undefined' && window.__tw ? window.__tw[k] ?? null : null) } = {}) {
  const SITE = FALL.site, groundY = () => (world && world.groundAt ? world.groundAt(SITE.x, SITE.z) : -240);
  let F = null, g0 = null;
  const save = () => { if (state.g !== g0 || !F || state.g.whalefall !== F) { g0 = state.g; F = state.g.whalefall = cleanFallSave(state.g.whalefall); } return F; };
  const say = (title, text, secs = 7) => { if (journal && journal.toast) journal.toast(`<b>${esc(title)}</b><br><span>${esc(text)}</span>`, secs); else if (player && player.say) player.say(`${title}. ${text}`, player._t); };
  const isGuest = () => !!(net && net.mode === 'guest');
  const C = () => coopHub.inst;
  // the age of the fall, in days (the host's in co-op)
  function age() {
    if (isGuest()) {
      const w = C() && C().hostW('wf');
      if (!Array.isArray(w) || !Number.isInteger(w[0])) return null;
      return (w[2] - w[0]) + (w[3] - w[1]) / 2400;
    }
    const s = save(); if (s.d0 == null) return null;
    return (state.g.day - s.d0) + (state.hour() - s.h0) / 24;
  }
  function start(day = state.g.day, hour = state.hour()) {
    const s = save(); s.d0 = Math.max(1, day | 0); s.h0 = hour; tick = 0; state.emit && state.emit('change');   // tick 0: the map mark and the host's block now
  }

  // ───────── the scene ─────────
  const root = new THREE.Group(); root.name = 'whalefall'; scene.add(root);
  const surf = new THREE.Group(); surf.name = 'whalefall-surface'; root.add(surf);
  const bottom = new THREE.Group(); bottom.name = 'whalefall-bottom'; root.add(bottom);
  surf.visible = bottom.visible = false;
  const mat = makeToonMaterial({ vertexColors: true });
  let G = null, built = false, bodyF = null, bodyB = null, bones = null, dark = null, gulls = null, tigers = null, slick = null, pts = null;
  const inst = new Map();   // kind -> { mesh, n, base: Float32Array(x,y,z,yaw,phase,scale) }
  function build() {
    if (built) return; built = true;
    G = smallGeos();
    const bodyGeo = whaleBody(1.08);
    bodyF = new THREE.Mesh(bodyGeo, mat); bodyF.name = 'whalefall-carcass'; bodyF.castShadow = false; surf.add(bodyF);
    gulls = new THREE.InstancedMesh(G.gull, mat, FALL.gulls); gulls.name = 'whalefall-gulls'; gulls.frustumCulled = false; surf.add(gulls);
    tigers = new THREE.InstancedMesh(G.tiger, mat, FALL.tigers); tigers.name = 'whalefall-tigers'; tigers.frustumCulled = false; surf.add(tigers);
    const sm = new THREE.MeshBasicMaterial({ color: 0xd9d2b8, transparent: true, opacity: 0.22, depthWrite: false });
    slick = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), sm); slick.name = 'whalefall-slick'; slick.renderOrder = 2; surf.add(slick);
    // the bottom
    const gy = groundY();
    bottom.position.set(SITE.x, gy, SITE.z); bottom.rotation.y = 0.7;   // she lies along the slope, the ribs' lee to the north-west
    bodyB = new THREE.Mesh(bodyGeo, mat); bodyB.name = 'whalefall-body'; bodyB.rotation.z = Math.PI / 2 * 0.9; bodyB.position.y = 0.9; bottom.add(bodyB);
    const S = skeleton(); pts = S.pts;
    bones = new THREE.Mesh(S.geo, mat); bones.name = 'whalefall-bones'; bottom.add(bones);
    const dm = makeToonMaterial({ color: 0x2c2a24 }); dm.transparent = true; dm.depthWrite = false;
    dark = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), dm); dark.name = 'whalefall-sand'; dark.scale.set(9, 1, 13); dark.position.y = 0.04; dark.renderOrder = 1; bottom.add(dark);
    // the small life: placed once (seeded), shown by count
    const rng = mulberry(5150), ground = (lx, lz) => { _v.set(lx, 0, lz).applyAxisAngle(_w.set(0, 1, 0), bottom.rotation.y); return (world.groundAt ? world.groundAt(SITE.x + _v.x, SITE.z + _v.z) : gy) - gy; };
    for (const [kind, geo, max] of KINDS) {
      const mesh = new THREE.InstancedMesh(G[geo], mat, max); mesh.name = 'whalefall-' + kind; mesh.count = 0; mesh.frustumCulled = false; bottom.add(mesh);
      const base = new Float32Array(max * 6);
      for (let i = 0; i < max; i++) {
        let x, y, z;
        const onBone = kind === 'osedax' || kind === 'snail' || kind === 'sponge' || kind === 'coral' || (kind === 'mat' && i % 2 === 0);
        if (onBone) {
          // corals and sponges on firm bone on the current-facing (+x) side; the rest anywhere on the bones
          let p = pts[(rng() * pts.length) | 0];
          if (kind === 'coral' || kind === 'sponge') for (let k = 0; k < 6 && p.x < 0; k++) p = pts[(rng() * pts.length) | 0];
          x = p.x + (rng() - 0.5) * 0.3; y = p.y; z = p.z + (rng() - 0.5) * 0.3;
        } else if (kind === 'fish') { const p = pts[(rng() * pts.length) | 0]; x = -Math.abs(p.x) - 0.6 - rng() * 1.5; y = 0.5 + rng() * 1.8; z = p.z; }   // in the lee (-x) of the ribs
        else if (kind === 'sleeper') { x = 0; y = 2.5 + i; z = 0; }
        else { const a = rng() * TAU, r = (kind === 'speck' || kind === 'mat' ? 2 : 1) + rng() * (kind === 'speck' ? 7 : 5.5); x = Math.cos(a) * r * 0.75; z = Math.sin(a) * r * 1.1; y = ground(x, z) + (kind === 'hag' ? 0.08 : 0.02); }
        base[i * 6] = x; base[i * 6 + 1] = y; base[i * 6 + 2] = z; base[i * 6 + 3] = rng() * TAU; base[i * 6 + 4] = rng() * TAU;
        base[i * 6 + 5] = kind === 'mat' ? 0.4 + rng() * 0.8 : kind === 'conger' ? 0.9 + rng() * 0.4 : 0.75 + rng() * 0.5;
      }
      inst.set(kind, { mesh, n: -1, base, max, key: KINDS.find((k) => k[0] === kind)[3] });
    }
  }

  const L = {};   // life() at the current age
  const _o = new THREE.Object3D();
  function setInst(mesh, i, x, y, z, ry, s, rx = 0, rz = 0) { _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz); _o.scale.setScalar(s); _o.updateMatrix(); mesh.setMatrixAt(i, _o.matrix); }
  // the floating whale: where she drifts (downwind of the site, a little further each day)
  const WIND = 0.8, wdx = Math.sin(WIND), wdz = Math.cos(WIND);
  const floatAt = (a, out) => { const k = Math.min(1, Math.max(0, a / 3)); out.x = SITE.x - wdx * FALL.drift * (1 - k); out.z = SITE.z - wdz * FALL.drift * (1 - k); return out; };
  const _fp = { x: 0, z: 0 };
  function updateSurface(t, a) {
    floatAt(a, _fp);
    const sy = ocean ? ocean.heightAt(_fp.x, _fp.z, t) : 0, sk = sunk(a);
    bodyF.visible = sk < 1;
    bodyF.position.set(_fp.x, sy - 0.9 - sk * 30, _fp.z);
    bodyF.rotation.set(0.05 * Math.sin(t * 0.6), WIND + Math.PI / 2, Math.PI / 2 * 0.92 + 0.04 * Math.sin(t * 0.45));   // on her side, across the wind
    // gulls: most rest on the water downwind of her, picking at the scraps; a few circle
    const ng = Math.round(FALL.gulls * L.gulls); gulls.count = ng;
    for (let i = 0; i < ng; i++) {
      const h = (i * 2654435761 >>> 0) / 4294967296, resting = i % 4 !== 0;
      let x, y, z, ry, rz = 0;
      if (resting) { const d = 8 + h * 32, s = (h * 13 % 1 - 0.5) * 22; x = _fp.x + wdx * d + wdz * s; z = _fp.z + wdz * d - wdx * s; y = (ocean ? ocean.heightAt(x, z, t) : 0) + 0.05; ry = h * TAU + 0.3 * Math.sin(t * 0.3 + i); }
      else { const an = t * (0.25 + h * 0.15) + h * TAU, r = 10 + h * 14; x = _fp.x + Math.cos(an) * r; z = _fp.z + Math.sin(an) * r; y = 7 + h * 9 + Math.sin(t + i) * 0.8; ry = -an; rz = 0.35; }
      setInst(gulls, i, x, y, z, ry, 1, 0, rz);
    }
    gulls.instanceMatrix.needsUpdate = true;
    const nt = Math.round(FALL.tigers * L.tigers); tigers.count = nt;
    for (let i = 0; i < nt; i++) {
      const an = t * (0.11 + i * 0.03) + i * 2.1, r = 9 + i * 4, x = _fp.x + Math.cos(an) * r, z = _fp.z + Math.sin(an) * r;
      const y = (ocean ? ocean.heightAt(x, z, t) : 0) - 1.4 - 0.9 * Math.sin(t * 0.4 + i * 1.7);   // the dorsal fin breaks the surface now and then
      setInst(tigers, i, x, y, z, -an + Math.PI, 1, 0, 0.06 * Math.sin(t * 2 + i));
    }
    tigers.instanceMatrix.needsUpdate = true;
    slick.visible = L.slick > 0.02;
    if (slick.visible) { slick.position.set(_fp.x + wdx * FALL.slickR * 0.5, sy + 0.12, _fp.z + wdz * FALL.slickR * 0.5); slick.rotation.y = WIND; slick.scale.set(FALL.slickR * 0.28, 1, FALL.slickR * 0.62); slick.material.opacity = 0.2 * L.slick; }
  }
  function updateBottom(t, a) {
    const sk = sunk(a);
    bodyB.visible = sk >= 1 && L.tissue > 0.02;
    if (bodyB.visible) { const k = 0.35 + 0.65 * Math.sqrt(L.tissue); bodyB.scale.set(k, k, 0.75 + 0.25 * k); }
    bones.visible = sk >= 1;
    dark.visible = sk >= 1 && L.dark > 0.02; dark.material.opacity = 0.55 * L.dark;
    for (const [kind, I] of inst) {
      const n = sk >= 1 ? Math.round(I.max * L[I.key]) : 0;
      I.mesh.count = n; if (!n) continue;
      const B = I.base, still = kind === 'mat' || kind === 'osedax' || kind === 'snail' || kind === 'sponge' || kind === 'coral';
      if (still && I.n === n && I.k === L[I.key]) continue;
      I.n = n; I.k = L[I.key];
      for (let i = 0; i < n; i++) {
        let x = B[i * 6], y = B[i * 6 + 1], z = B[i * 6 + 2], ry = B[i * 6 + 3], s = B[i * 6 + 5], rx = 0, rz = 0;
        const ph = B[i * 6 + 4];
        if (kind === 'mat') s *= 0.5 + 0.8 * L.mats;
        else if (kind === 'coral') s *= 0.35 + 0.65 * L.corals;   // young corals: small
        else if (kind === 'hag') { const an = t * 0.12 + ph; x += Math.cos(an) * 0.8; z += Math.sin(an) * 0.8; ry = -an; rz = 0.25 * Math.sin(t * 6 + ph); }
        else if (kind === 'crab') { x += Math.sin(t * 0.07 + ph) * 0.5; z += Math.cos(t * 0.05 + ph) * 0.5; }
        else if (kind === 'speck') { ry += t * 0.3; }
        else if (kind === 'sleeper') { const an = t * (0.04 + i * 0.015) + i * 3; x = Math.cos(an) * (5 + i * 3); z = Math.sin(an) * (7 + i * 2); ry = -an + Math.PI; }
        else if (kind === 'fish') { x += 0.25 * Math.sin(t * 0.5 + ph); y += 0.15 * Math.sin(t * 0.7 + ph * 2); ry = Math.PI / 2 + 0.25 * Math.sin(t * 0.3 + ph); }   // holding head to the current (+x)
        else if (kind === 'conger') { ry = ph; y = 0.12; x = -1.2 - i; z = (i - 1) * 3; }
        setInst(I.mesh, i, x, y, z, ry, s, rx, rz);
      }
      I.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ───────── the lowered camera ─────────
  const camUI = typeof document !== 'undefined' ? document.createElement('div') : null;
  if (camUI) {
    camUI.className = 'twwf';
    camUI.innerHTML = '<div class="box"><b class="t"></b><p class="s"></p><p class="a"></p><p class="f"></p><p class="j"></p><p class="n"></p></div><div class="help">' + kbd('A') + '' + kbd('D') + ' round · ' + kbd('W') + '' + kbd('S') + ' up and down · <kbd>Wheel</kbd> nearer · ' + kbd('F') + ' photograph · ' + kbd('E') + ' or ' + kbd('Esc') + ' bring it up</div>';
    const css = document.createElement('style');
    css.textContent = `.twwf{position:fixed;inset:0;pointer-events:none;z-index:24;font:12.5px/1.45 system-ui,sans-serif;color:#eaf7ff;box-shadow:inset 0 0 160px 60px rgba(0,0,0,.7)}
.twwf .box{position:absolute;right:16px;top:170px;max-width:min(26em,calc(100vw - 32px));max-height:calc(100vh - 260px);overflow:auto;background:rgba(8,30,46,.72);border-radius:10px;padding:10px 12px}
.twwf .t{color:#ffd27a;font-size:15px;font-weight:600}.twwf p{margin:5px 0 0}.twwf .f{color:#a9cbe0;font-style:italic}.twwf .j{color:#8fe3b0}.twwf .n{color:#cfe3ef;white-space:pre-wrap}
.twwf .help{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);background:rgba(8,30,46,.72);border-radius:10px;padding:6px 12px;white-space:nowrap}
.twwf kbd{display:inline-block;min-width:1.4em;padding:0 4px;margin:0 2px;border-radius:4px;background:rgba(255,255,255,.12);text-align:center;font:inherit}`;
    document.head.appendChild(css);
  }
  const C2 = { on: false, yaw: 0.9, r: 14, h: 5, keys: new Set(), info: '' };
  const canLower = () => {
    const a = age(); if (a == null || sunk(a) < 1) return false;
    const m = player.mode; if (m !== 'helm' && m !== 'crew') return false;
    return Math.hypot(boat.position.x - SITE.x, boat.position.z - SITE.z) <= FALL.camReach;
  };
  function lower() {
    if (C2.on || !canLower()) return false;
    build();
    C2.on = true; pauseHold(state, 'whalefall-look', () => C2.on); C2.keys.clear(); C2.info = '';
    if (camUI) document.body.appendChild(camUI);
    const s = save(), a = age(), S = stageOf(dayNumber(a));
    if (S && !s.seen[S.id]) { s.seen[S.id] = state.g.day; state.emit && state.emit('whalefall-stage', S.id); }
    renderInfo();
    return true;
  }
  function raise() {
    if (!C2.on) return; C2.on = false; pauseRelease(state, 'whalefall-look');
    if (camUI) camUI.remove();
    const hold = SHARED.lampHold || (SHARED.lampHold = []);
    if (hold[FALL.lampSlot]) { hold[FALL.lampSlot] = false; SHARED.lampPos.vec[FALL.lampSlot].w = 0; SHARED.lampCol.vec[FALL.lampSlot].set(0, 0, 0); }
  }
  function renderInfo() {
    if (!camUI) return;
    const a = age(), S = stageOf(dayNumber(a)), s = save(), q = (sel, v) => { const el = camUI.querySelector(sel); if (el.textContent !== v) el.textContent = v; };
    q('.t', S ? `${S.name}, day ${dayNumber(a)}` : ''); q('.s', S ? S.seen : ''); q('.a', S ? S.arrivals : ''); q('.f', S ? S.fact : '');
    const jobs = [];
    if (!s.jobs.rib) jobs.push(s.jobs.rib0 == null ? 'Dr Quayle: ' + JOBS.rib : `Dr Quayle: photograph the same rib again in ${Math.max(0, Math.ceil(s.jobs.ribA + FALL.ribDays - a))} days or more.`);
    if (!s.jobs.fish && L.fish > 0.5) jobs.push('Dr Quayle: ' + JOBS.fish);
    q('.j', C2.info || jobs.join(' '));
    q('.n', s.note ? `${NOTEBOOK.title}\n${NOTEBOOK.text}` : '');
  }
  function photo() {
    if (!C2.on) return null;
    const s = save(), a = age(); let text = '';
    if (!s.jobs.fish && L.fish > 0.5 && L.bigScav < 0.05) {
      const paid = pay(FALL.pay.fish, 'Fish between the ribs'); s.jobs.fish = state.g.day;
      text = `You record the fish holding in the lee of the ribs, and a conger under the skull. Dr Quayle pays ${paid} coins.`;
    } else if (!s.jobs.rib) {
      if (s.jobs.rib0 == null) { s.jobs.rib0 = L.mats; s.jobs.ribA = a; text = 'You photograph one exposed rib. Come back in a few days to photograph it again.'; }
      else if (a - s.jobs.ribA >= FALL.ribDays && L.mats - s.jobs.rib0 >= FALL.ribGrow) { const paid = pay(FALL.pay.rib, 'The spreading mat'); s.jobs.rib = state.g.day; text = `The second photograph shows the pale mat spread along the same rib. Dr Quayle pays ${paid} coins.`; }
      else if (a - s.jobs.ribA < FALL.ribDays) text = 'It is too soon: the rib looks as it did. Come back in a few days.';
      else text = 'The rib looks much as it did. The pale mat has not spread yet.';
    } else text = 'You photograph the bones.';
    if (L.corals > 0.05 && L.fish > 0.5 && !s.note) { s.note = true; state.emit && state.emit('whalefall-note'); }
    C2.info = text; renderInfo(); state.emit && state.emit('change');
    return text;
  }
  function pay(coins, note) {
    const ck = get('cooking');
    if (ck && typeof ck.payResearch === 'function') return ck.payResearch({ speciesId: 'whalefall', kind: 'research', coins, note });
    state.addMoney(coins); return coins;
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (!C2.on) return;
      if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) raise(); e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (isAction(e, 'gaff')) { if (!e.repeat) photo(); e.preventDefault(); e.stopImmediatePropagation(); return; }
      const mv = tokensFor(e.code, ['forward', 'back', 'left', 'right', 'jump']); if (mv.length) { for (const k of mv) C2.keys.add(k); e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('keyup', (e) => { for (const k of tokensFor(e.code, ['forward', 'back', 'left', 'right', 'jump'])) C2.keys.delete(k); });
    window.addEventListener('wheel', (e) => { if (C2.on) C2.r = Math.min(FALL.camR[1], Math.max(FALL.camR[0], C2.r * (e.deltaY > 0 ? 1.12 : 1 / 1.12))); }, { passive: true });
  }
  const _look = new THREE.Vector3();
  function applyCam(dt) {
    const k = C2.keys;
    if (held(k, 'left')) C2.yaw += dt * 0.6; if (held(k, 'right')) C2.yaw -= dt * 0.6;
    if (held(k, 'forward')) C2.h = Math.min(FALL.camH[1], C2.h + dt * 3); if (held(k, 'back')) C2.h = Math.max(FALL.camH[0], C2.h - dt * 3);
    const t = SHARED.time.value, a = age();
    if (a != null) { life(a, L); updateBottom(t, a); }
    bottom.visible = true;
    const by = bottom.position.y, cx = SITE.x + Math.sin(C2.yaw) * C2.r, cz = SITE.z + Math.cos(C2.yaw) * C2.r;
    const gy = world.groundAt ? world.groundAt(cx, cz) : by;
    camera.position.set(cx, Math.max(gy + 1.2, by + C2.h) + 0.15 * Math.sin(t * 0.7), cz);   // it swings a little on its line
    camera.lookAt(_look.set(SITE.x, by + 0.8, SITE.z));
    SHARED.uw.value.x = 1;   // the lens is under water: dive.js builds the deep look on this
    const hold = SHARED.lampHold || (SHARED.lampHold = []); hold[FALL.lampSlot] = true;
    const lp = SHARED.lampPos.vec[FALL.lampSlot]; camera.getWorldDirection(_v);
    lp.set(camera.position.x + _v.x * 2, camera.position.y + _v.y * 2 + 0.5, camera.position.z + _v.z * 2, FALL.lampReach); SHARED.lampCol.vec[FALL.lampSlot].set(1.5, 1.45, 1.3);
    if ((C2.t = (C2.t || 0) - dt) <= 0) { C2.t = 0.5; renderInfo(); }
  }
  if (cam && typeof cam.update === 'function') { const u = cam.update; cam.update = (dt) => { u(dt); if (C2.on) applyCam(dt); }; }

  // the prompts: at the helm near her (the gull count, the camera)
  const countable = () => {
    const a = age(); if (a == null || L.gulls < 0.5 || save().jobs.gulls) return false;
    const m = player.mode; if (m !== 'helm' && m !== 'crew') return false;
    floatAt(a, _fp); const d = Math.hypot(boat.position.x - _fp.x, boat.position.z - _fp.z);
    return d >= FALL.countR[0] && d <= FALL.countR[1];
  };
  hookInteract(player, homeHooks({
    interact: () => {
      if (C2.on) return false;
      if (canLower()) return lower();
      if (countable()) {
        const n = Math.round(FALL.gulls * L.gulls * 0.75), paid = pay(FALL.pay.gulls, 'Gulls downwind of the whale');
        save().jobs.gulls = state.g.day; say('Gull count', `You count ${n} gulls resting downwind of the whale, from outside the slick. Dr Quayle pays ${paid} coins.`);
        state.emit && state.emit('change'); return true;
      }
      return false;
    },
    near: () => { if (canLower()) player.prompt = 'E lower the camera to the whale fall'; else if (countable()) player.prompt = 'E count the gulls resting downwind of the whale'; },
  }));

  // Old Tam and Jory: a line about her while she is there (people.townLine is wrapped once villagers.js is loaded)
  let wrapped = null;
  function wrapTown() {
    const pp = get('people'); if (!pp || pp === wrapped || typeof pp.townLine !== 'function') return;
    wrapped = pp; const inner = pp.townLine.bind(pp);
    pp.townLine = (id, o) => {
      if (id === 'tam' || id === 'jory') { const s = save(), r = townLineFor(id, age(), s.said); if (r) { s.said.push(r.key); return r.line; } }
      return inner(id, o);
    };
  }

  // map mark
  let markKey = '';
  function syncMap(a) {
    const key = a == null ? '' : sunk(a) < 1 ? 'float' : 'fall';
    if (key === markKey && Array.isArray(world.mapPlaces) && (!key || world.mapPlaces.some((m) => m && m.id === 'wf-fall'))) return;
    markKey = key;
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const M = world.mapPlaces; for (let i = M.length - 1; i >= 0; i--) if (M[i] && M[i].id === 'wf-fall') M.splice(i, 1);
    if (key) M.push({ id: 'wf-fall', kind: 'landmark', name: key === 'float' ? 'Gulls over a dead whale' : 'The whale fall off Whalebone', x: SITE.x, z: SITE.z, always: true });
  }

  // ───────── per frame ─────────
  let tick = 0;
  function update(dt, t, focus) {
    wrapTown();
    const s = save();
    if (!isGuest() && s.d0 == null && state.g.day >= FALL.earliestDay && focus && Math.hypot(focus.x - FALL.whalebone.x, focus.z - FALL.whalebone.z) < FALL.noticeR) {
      start();
      say('Gulls off Whalebone', 'An old whale has died of age and floats south of Whalebone. Gulls are gathering on her downwind side.', 9);
    }
    const a = age();
    if ((tick -= dt) <= 0) {
      tick = 1; syncMap(a);
      const co = C(); if (co && co.mode === 'host') co.publish('wf', s.d0 == null ? null : [s.d0, Math.round(s.h0 * 100), state.g.day, Math.round(state.hour() * 100)]);
    }
    if (a == null) { surf.visible = bottom.visible = false; return; }
    const cp = camera.position, dS = Math.hypot(cp.x - SITE.x, cp.z - SITE.z);
    life(a, L);
    surf.visible = sunk(a) < 1 && dS < FALL.view.surface;
    if (surf.visible) { build(); updateSurface(t, a); }
    if (!C2.on) {
      const near = dS < FALL.view.bottom && cp.y < -40 && sunk(a) >= 1;
      bottom.visible = near; if (near) { build(); updateBottom(t, a); }
    }
  }
  if (state.on) state.on('load', () => { g0 = null; markKey = '?'; if (C2.on) raise(); });

  const api = {
    update, age, stage: () => { const a = age(); return a == null ? null : stageOf(dayNumber(a)); }, life: () => ({ ...L }),
    lower, raise, photo, start, get lowered() { return C2.on; }, canLower, countable,
    notes: () => (save().note ? { ...NOTEBOOK } : null), site: SITE, groups: { root, surf, bottom }, _cam: C2,
  };
  return api;
}
