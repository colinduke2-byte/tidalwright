// Tidewright cliff diving (Phase 7, agent nights): the draft's marked jumps from cliffs and platforms (all eight built), with style points.
// Text (the spots, the styles, Demelza's advice, the messages) is from docs/drafts/phase7-dives-nests-whalefall.md.
//
//   const cd = createCliffDive({ scene, state, player, ocean, world, weather, boat })
//   cd.update(dt, t)        once per frame after player.update
//   cd.spots                the eight marks with where they are (DIVE.spots) and the water below now
//   cd.data()               the saved record (state.g.cliffdive)
//   cd.hint(K)              the hint bar's line while choosing a dive or in the air
//   (at import)             the landing pool below each mark goes into the ground (terrain.js addGroundMod)
// How it plays:
//   1. Each mark is a railed timber deck on a real cliff top or a platform at the water's edge, with a board that says its
//      name and height. At the foot of its way up, E climbs the steps; on the deck, E at the front edge picks a dive.
//   2. The mark closes when the water below is too shallow at this tide (the depth is checked every time), when the wind or
//      the swell is up, when your boat is in the landing, or (Root Bridge) after rain, when timber drifts through.
//   3. Six dives: pencil, tuck, pike, twist, backward entry and the swan. The high marks take only feet-first entries; the
//      swan's hands-first finish is for the lowest marks (6 m and lower).
//   4. In the air: hold Space to tuck, pike, twist or hold the line; let go to open out. Go in straight: the angle you enter at
//      sets the execution (0 to 10), the dive and the height set the difficulty, and points are the two multiplied.
// Wiring: player.js puppet hook (the body in the air), world.walkHeight (the decks), player.onInteract / onNear (E),
// index.html (create, update, hint). Saved under state.g.cliffdive.
import * as THREE from 'three';
import { makeToonMaterial, tideOn } from './shared.js';
import { tideHeight, seaHours } from './tides.js';
import { SEA } from './sealevel.js';   // the tide: how far the sea itself rises with it
import { hookInteract } from './nightfish.js';
import { addGroundMod } from './terrain.js';
import { CLEARINGS } from './mangroves.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { homeHooks } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

// =============================================================================================
// Every number in one table (the economy agent tunes these)
// =============================================================================================
export const DIVE = {
  // The marks. x, z: the cliff top or shore point the deck stands on; a: the way you dive (radians, 0 = +z); o: how far the deck
  // reaches out beyond that point (m); h: the deck's height above mean sea level (the draft's height); foot: where the way up starts.
  // Found on the islands' real ground with tests/nights/marks-probe.mjs (tests/nights/play.mjs checks the ground under each deck, the clear
  // fall, the water below and the foot). A cliff deck sits on the rock, never more than 2.5 m over it; a platform stands on posts from the
  // shore. cut: the landing pool the sea has worn below a mark (cutGround, through terrain.js addGroundMod: the draft's depth, r m wide either side, len m
  // out to the open water). placed: false leaves a mark out; drafted: the draft's height where the island cannot give it.
  spots: [
    { id: 'ladder', name: 'The Ladder', isle: 'home', h: 5, draft: 6, kind: 'platform',
      way: 'Take the shore steps to the platform above the outer dock.', tricky: 'A side current catches you as soon as you surface.', tide: 'Near high water, when the current eases.',
      x: 36, z: -39, a: 2.88, o: 9, foot: { x: 32.4, z: -33.8 } },
    { id: 'chalk', name: 'Chalk Lip', isle: 'cliffs', h: 12, draft: 10, kind: 'cliff',
      way: 'Follow the fenced cliff path down to a shelf beneath the white stacks.', tricky: 'A submerged shelf runs along the cliff outside the marked landing.', tide: 'High water in calm conditions.',
      x: -1564.4, z: -3710.5, a: 3.055, o: 1.5, foot: { x: -1564.7, z: -3707.5 }, cut: { depth: 10, r: 5, len: 12 } },
    { id: 'bowl', name: 'Blue Bowl', isle: 'atoll', h: 8, draft: 8, kind: 'platform',
      way: 'Climb the old stone steps on the lagoon side of the wall.', tricky: 'Clear water makes the steep edge of the pool hard to judge.', tide: 'Near high water, when the flow through the pass slackens.',
      x: 1756, z: -1093, a: 4.189, o: 5, foot: { x: 1757.2, z: -1090.3 } },
    { id: 'black', name: 'Black Step', isle: 'volcano', h: 10, drafted: 22, draft: 16, kind: 'cliff',   // Emberpeak's lava coast stands at most 9 m over the sea: the deck sits on the rock there (the draft's 22 m would need a 13 m tower)
      way: 'Follow the ravine path to the railed platform on the black rock.', tricky: 'Gusts come down the ravine and strike the platform from the side.', tide: 'High water, with no swell or gusts.',
      x: -2741.5, z: 1809.7, a: 6.15, o: 1.5, foot: { x: -2741.1, z: 1806.7 }, cut: { depth: 16, r: 5.5, len: 14 } },
    { id: 'root', name: 'Root Bridge', isle: 'mangrove', h: 6, draft: 7, kind: 'platform',   // on the outer bank of the eastern channel's bend, over the hole the ebb has scoured there
      way: 'Take the stair up to the timber platform above the channel bend.', tricky: 'After rain, branches drift through the landing area just below the surface.', tide: 'Near high water at local slack, once the channel is clear.',
      x: 2470, z: 2549, a: 3.1416, o: 2.5, foot: { x: 2471.5, z: 2552.5 }, cut: { depth: 7, r: 6, len: 9 } },
    { id: 'notch', name: 'Sand Notch', isle: 'cays', h: 5, draft: 7, kind: 'platform',
      way: 'Climb the platform steps from the inner landing.', tricky: 'The shifting sandbar sometimes leaves less room than the marker showed the day before.', tide: 'High water, after the bottom has been checked.',
      x: 4039, z: -387, a: 5.76, o: 28, foot: { x: 4041.7, z: -388.2 } },
    { id: 'lee', name: 'Lee Shelf', isle: 'kelprock', h: 10, draft: 11, kind: 'cliff',
      way: 'Climb the cut steps on the side away from the seabird ledges.', tricky: 'A passing swell can wash over the exit shelf after the landing water looks calm.', tide: 'Near high water in calm seas.',
      x: -4339.3, z: -1945.4, a: 3.855, o: 1.5, foot: { x: -4337.3, z: -1943.1 }, cut: { depth: 11, r: 5, len: 17 } },
    { id: 'long', name: 'Long Face', isle: 'whalebone', h: 18, draft: 14, kind: 'cliff',
      way: 'Follow the inland track to the fenced shelf at the end of the headland.', tricky: 'Reflected swell crosses the incoming swell below the cliff.', tide: 'Near high water, when there is no reflected swell.',
      x: 997.6, z: 5810.6, a: 1.215, o: 1.5, foot: { x: 994.8, z: 5809.6 }, cut: { depth: 14, r: 5.5, len: 18 } },
  ],
  styles: [   // dd: difficulty; spin: turns a second while Space is held; goal: turns at entry (0 feet first, 0.5 hands first); per: dd for each turn beyond the first
    { id: 'pencil', name: 'Pencil', key: 'Digit1', dd: 1.0, spin: 0, goal: 0, axis: 'line', text: 'The diver holds a straight line with legs together and enters feet first with little splash.' },   // key-ok: the picker's own keys
    { id: 'tuck', name: 'Tuck', key: 'Digit2', dd: 1.6, spin: 1.5, goal: 1, per: 0.6, axis: 'roll', text: 'The diver draws the knees in, then opens to a straight feet-first entry before touching the water.' },   // key-ok: the picker's own keys
    { id: 'pike', name: 'Pike', key: 'Digit3', dd: 1.8, spin: 1.1, goal: 1, per: 0.7, axis: 'roll', text: 'The diver folds at the hips with straight legs, then unfolds to enter feet first without a bend at the waist.' },   // key-ok: the picker's own keys
    { id: 'twist', name: 'Twist', key: 'Digit4', dd: 1.7, spin: 2, goal: 1, per: 0.5, axis: 'twist', text: 'The diver turns around the long axis of the body and finishes the turn before a straight feet-first entry.' },   // key-ok: the picker's own keys
    { id: 'back', name: 'Backward entry', key: 'Digit5', dd: 1.3, spin: 0, goal: 0, axis: 'line', back: true, text: 'The diver starts facing the platform, travels away from it and enters upright with feet together.' },   // key-ok: the picker's own keys
    { id: 'swan', name: 'Swan', key: 'Digit6', dd: 1.5, spin: 0.6, goal: 0.5, axis: 'roll', swan: true, text: 'The diver spreads the arms in flight, then brings the hands together overhead for a narrow hands-first entry.' },   // key-ok: the picker's own keys
  ],
  swanMax: 6,                 // m: the swan only from marks this high or lower (the draft's safety rule)
  run: { vx: 2.4, vy: 1.2 },  // m/s: the push off the edge, out and up
  g: 9.81,
  drift: [0.15, 0.4],         // rad/s: the lean a straight jump picks up off the edge (holding Space pulls it straight)
  openK: 0.12,                // share of the spin left once you open out
  clean: 12, slap: 55,        // degrees off straight: in at less is a clean entry, more is a slap
  tuckedLoss: 3,              // execution lost for going in still tucked
  heightK: 25,                // difficulty x (1 + height / heightK)
  needDepth: { min: 3.5, perM: 0.3, base: 2.5 },   // water needed below a mark: max(min, base + perM x height) metres
  closeWind: 11, closeWave: 1.4, closeRain: 0.3,   // m/s of wind, metres of sea, rain share that close the marks
  boatClear: 8,               // m: your boat inside this of the landing closes it
  footR: 2.2, deckR: 1.1,     // m: how close to the foot of the steps and the front of the deck E works
  pay: { first: 25, all: 400, clean: 10 },   // coins: Demelza's purse for a first clean dive at a mark, for all the built marks, and for each later clean dive at a new best
};

// Demelza's advice and the on-screen messages (the draft, 1c and 1d)
export const ADVICE = [
  'Check the depth below the mark each time you come back.',
  'If you can\'t see what\'s under the landing, leave the jump for another day.',
  'Watch the water through a full set of swells before you go up.',
  'Pick your way out before you get in.',
  'Wait until the last diver is clear of the landing.',
  'Keep someone on watch who can see both the jump and the exit.',
  'Use a feet-first finish from the high marks.',
  'Come down by the steps if the wind starts pushing you sideways.',
  'Check the exit again if the tide has turned.',
  'Look for floating timber after rain, especially where the channel bends.',
];
export const MESSAGES = {
  clean: ['Clean entry', 'You went in straight and left a small splash.'],
  slap: ['Slap on entry', 'You struck the surface flat.'],
  height: ['New height', 'You\'ve cleared a higher mark.'],
  all: ['All spots', 'You\'ve dived all eight marked spots.'],
  shallow: ['Shallow water', 'The water below the mark is too shallow at this tide.'],
};

// =============================================================================================
// Pure rules (node-tested: tests/nights/rules.mjs)
// =============================================================================================
const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const DEG = 180 / Math.PI;
export const STYLE_BY = Object.fromEntries(DIVE.styles.map((s) => [s.id, s]));
export const SPOT_BY = Object.fromEntries(DIVE.spots.map((s) => [s.id, s]));
/** Water needed below a mark of height h (m). */
export const needDepth = (h) => Math.max(DIVE.needDepth.min, DIVE.needDepth.base + DIVE.needDepth.perM * h);
/** Seconds in the air from a deck h metres up (pushing off at DIVE.run). */
export function flightTime(h) { const { vy } = DIVE.run, G = DIVE.g; return (vy + Math.sqrt(vy * vy + 2 * G * h)) / G; }
/** How far out from the deck's edge you go in. */
export const reachOut = (h) => DIVE.run.vx * flightTime(h);
/** The dives you may make from a mark h metres high (the swan only from the lowest). */
export const stylesFor = (h) => DIVE.styles.filter((s) => !s.swan || h <= DIVE.swanMax);
/** Why a mark is closed now, or ''. c = { depth (m now), wind (m/s), wave (m), rain (0..1), boat (m from the landing) }. */
export function closedWhy(spot, c) {
  if (c.depth < needDepth(spot.h)) return 'shallow';
  if (c.wind > DIVE.closeWind) return 'wind';
  if (c.wave > DIVE.closeWave) return 'swell';
  if (spot.id === 'root' && c.rain > DIVE.closeRain) return 'timber';
  if (c.boat != null && c.boat < DIVE.boatClear) return 'boat';
  return '';
}
export const CLOSED_TEXT = {
  shallow: MESSAGES.shallow,
  wind: ['The mark is closed', ADVICE[7]],
  swell: ['The mark is closed', ADVICE[2]],
  timber: ['The mark is closed', ADVICE[9]],
  boat: ['The landing is not clear', 'Move your boat out of the landing first. ' + ADVICE[4]],
};
/** Score a dive. d = { style, h, roll (rad of somersault at entry), twist (rad), tucked }. Returns { turns, err (deg), exec, dd, points, entry }.
 *  The goal is the nearest whole number of turns (at least the style's goal) for a feet-first dive, half a turn for the swan. */
export function scoreDive(d) {
  const S = STYLE_BY[d.style] || STYLE_BY.pencil;
  let turns = 0, err;
  if (S.swan) err = Math.abs(d.roll - Math.PI);
  else if (S.axis === 'twist') { turns = Math.max(S.goal, Math.round(d.twist / TAU)); err = Math.abs(d.twist - turns * TAU) * 0.6 + Math.abs(d.roll); }
  else if (S.axis === 'roll') { turns = Math.max(S.goal, Math.round(d.roll / TAU)); err = Math.abs(d.roll - turns * TAU); }
  else err = Math.abs(d.roll);
  const deg = err * DEG;
  let exec = 10 * clamp(1 - deg / 90, 0, 1);
  if (d.tucked) exec = Math.max(0, exec - DIVE.tuckedLoss);
  exec = Math.round(exec * 10) / 10;
  const dd = Math.round((S.dd + Math.max(0, turns - Math.max(1, S.goal)) * (S.per || 0)) * (1 + d.h / DIVE.heightK) * 100) / 100;
  const entry = deg < DIVE.clean && !d.tucked ? 'clean' : deg > DIVE.slap ? 'slap' : 'fair';
  return { turns, err: Math.round(deg), exec, dd, points: Math.round(exec * dd * 10) / 10, entry };
}
/** Depth below a landing at a tide: the seabed (ground height, negative) and the tide height (m). */
export const depthAt = (ground, tide) => tide - ground;
/** A valid state.g.cliffdive (an old save has none). Changes and returns it. */
export function diveData(g) {
  let D = g.cliffdive; if (!D || typeof D !== 'object' || Array.isArray(D)) D = g.cliffdive = {};
  if (!D.best || typeof D.best !== 'object') D.best = {};
  if (!Array.isArray(D.done)) D.done = [];
  D.done = D.done.filter((id) => SPOT_BY[id]);
  for (const k of ['high', 'dives', 'clean', 'paid']) if (!Number.isFinite(D[k])) D[k] = 0;
  if (typeof D.all !== 'boolean') D.all = false;
  return D;
}
/** The deck of a mark: back B and front F points, the unit direction and its length. */
export function deckOf(s) {
  const dx = Math.sin(s.a), dz = Math.cos(s.a), o = Math.max(1, s.o);
  return { dx, dz, bx: s.x - dx * 1.4, bz: s.z - dz * 1.4, fx: s.x + dx * o, fz: s.z + dz * o, len: o + 1.4, y: s.h };
}
/** Where you go in from a mark: out along the dive from the deck's front edge. */
export function landingOf(s) { const D = deckOf(s), r = reachOut(s.h); return { x: D.fx + D.dx * r, z: D.fz + D.dz * r }; }
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** The ground at (x, z) once a mark's landing is cut (s.cut: { depth, r, len }): the sea has worn a pool `depth` metres deep below
 *  the deck's front edge, `r` metres either side of the line of the dive and running `len` metres out to the open water. Its back wall
 *  stands at the deck's front edge (the face you dive from); behind that the ground is the island's own. h: the island's ground there. */
export function cutGround(s, x, z, h) {
  const C = s.cut; if (!C || h == null) return h;
  const k = deckOf(s), u = (x - k.fx) * k.dx + (z - k.fz) * k.dz; if (u < -1.2 || u > C.len + C.r) return h;
  const uc = clamp(u, 0, C.len), d = Math.hypot(x - (k.fx + k.dx * uc), z - (k.fz + k.dz * uc)); if (d >= C.r) return h;
  const w = (1 - sstep(C.r * 0.55, C.r, d)) * sstep(-0.8, 0.4, u);
  return w > 0 ? h + (Math.min(h, -C.depth) - h) * w : h;
}
/** Each mark's landing pool goes into the ground through terrain.js's seam (addGroundMod), at import, before the world is built: the
 *  terrain tiles, the far islands, the boat's keel and the swimmer all see the same water. */
for (const s of DIVE.spots) {
  if (s.placed === false || !s.cut) continue;
  const k = deckOf(s), ex = k.fx + k.dx * s.cut.len, ez = k.fz + k.dz * s.cut.len, R = s.cut.r + 1.5;
  addGroundMod((x, z, h) => cutGround(s, x, z, h), { box: [Math.min(k.fx, ex) - R, Math.min(k.fz, ez) - R, Math.max(k.fx, ex) + R, Math.max(k.fz, ez) + R] });
  if (s.isle === 'mangrove') { const L = landingOf(s); CLEARINGS.push({ ax: s.foot.x, az: s.foot.z, bx: L.x, bz: L.z, r: 7 }); }   // (the forest keeps clear of the deck and the fall)
}

// =============================================================================================
// The game side
// =============================================================================================
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `
.twcd { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(92vw, 430px); background: rgba(8, 30, 46, 0.92); color: #eaf7ff;
  border-radius: 12px; padding: 14px 16px 12px; font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; z-index: 40; box-shadow: 0 6px 24px rgba(0,0,0,0.35); }
.twcd h3 { margin: 0 0 2px; font-size: 16px; font-weight: 600; } .twcd .q { color: #a9cbe0; margin: 0 0 8px; font-size: 13px; }
.twcd button { display: block; width: 100%; text-align: left; margin: 4px 0; padding: 6px 9px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.18);
  background: rgba(255,255,255,0.06); color: #eaf7ff; font: inherit; cursor: pointer; }
.twcd button:hover:not([disabled]) { background: rgba(255,210,122,0.18); } .twcd button[disabled] { opacity: 0.45; cursor: default; }
.twcd button b { color: #ffd27a; font-weight: 600; margin-right: 6px; } .twcd button span { color: #a9cbe0; font-size: 12px; display: block; }
.twcd .foot { color: #a9cbe0; font-size: 12px; margin-top: 6px; }
.twcd-score { position: fixed; left: 50%; top: 18%; transform: translateX(-50%); background: rgba(8, 30, 46, 0.86); color: #eaf7ff; padding: 10px 16px;
  border-radius: 10px; font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; z-index: 39; pointer-events: none; min-width: 240px; }
.twcd-score b { display: block; font-size: 16px; } .twcd-score .pts { color: #ffd27a; font-size: 20px; font-weight: 700; } .twcd-score span { display: block; color: #a9cbe0; font-size: 13px; }
`;

export function createCliffDive({ scene, state, player, ocean = null, world = null, weather = null, boat = null } = {}) {
  let Dc = null;
  const D = () => { if (!Dc || state.g.cliffdive !== Dc) Dc = diveData(state.g); return Dc; };
  const dbg = { wind: null, wave: null, rain: null, tide: null, keys: null };
  const say = (s, sub) => { const txt = sub ? `${s}. ${sub}` : s; if (player && player.say) player.say(txt, player._t); else state.emit('message', txt); };
  const tideNow = () => (dbg.tide != null ? dbg.tide : SEA.of(tideHeight(state.hour ? seaHours(state) : ((state.g.day || 1) - 1) * 24 + 12)));   // m the sea stands over its mean
  const G = world ? world.groundAt : () => -10;
  if (typeof document !== 'undefined' && !document.getElementById('twcd-css')) { const st = document.createElement('style'); st.id = 'twcd-css'; st.textContent = CSS; document.head.appendChild(st); }

  // ---- the decks: one merged mesh per mark (timber, rails, posts, the steps' handrail) and a painted board with its name and height
  const root = new THREE.Group(); root.name = 'cliffdive'; scene.add(root);
  const mat = tideOn(makeToonMaterial({ vertexColors: true, key: 'cd-deck' }));
  const marks = DIVE.spots.filter((s) => s.placed !== false).map((s) => {
    const dk = deckOf(s), land = landingOf(s);
    const g = buildDeck(s, dk, G), mesh = new THREE.Mesh(g, mat); mesh.name = 'cd-' + s.id;
    const board = signBoard(s); const sx = dk.bx + dk.dz * 1.0, sz = dk.bz - dk.dx * 1.0;
    board.position.set(sx, s.h + 1.35, sz); board.rotation.y = s.a + Math.PI;
    const grp = new THREE.Group(); grp.add(mesh, board); grp.visible = false; root.add(grp);
    return { s, dk, land, grp, depth: 0, closed: '' };
  });
  // walking on the decks: chained into world.walkHeight (docks, the quay and the lighthouse do the same)
  function deckAt(x, z) {
    for (const M of marks) {
      const k = M.dk, ux = x - k.bx, uz = z - k.bz, u = ux * k.dx + uz * k.dz, v = ux * k.dz - uz * k.dx;
      if (u >= -0.1 && u <= k.len + 0.05 && Math.abs(v) <= 0.85) return k.y;
    }
    return null;
  }
  if (world) {
    if (world.walkHeight) { const o = world.walkHeight.bind(world); world.walkHeight = (x, z) => { const h = deckAt(x, z), q = o(x, z); return h != null && h > q ? h : q; }; }
    else world.walkHeight = (x, z) => { const h = deckAt(x, z), q = G(x, z); return h != null && h > q ? h : q; };
  }

  // ---- conditions at a mark
  function conditions(M) {
    const S = weather && weather.state, ground = G(M.land.x, M.land.z);
    let depth = depthAt(ground, tideNow());
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; depth = Math.min(depth, depthAt(G(M.land.x + Math.sin(a) * 1.2, M.land.z + Math.cos(a) * 1.2), tideNow())); }
    return {
      depth, wind: dbg.wind ?? (S && S.wind ? S.wind.speed : 0), wave: dbg.wave ?? (S ? S.wave || 0 : 0), rain: dbg.rain ?? (S ? S.rain || 0 : 0),
      boat: boat && boat.position ? Math.hypot(boat.position.x - M.land.x, boat.position.z - M.land.z) : null,
    };
  }

  // ---- E: climb the steps, come down, dive
  let claimed = null, nearM = null;
  const SOFT = /^E (gather driftwood for a fire|light a campfire|hang the lamp over the water)$/;   // prompts a marked place may take over (activities.js, nightfish.js)
  const onDeckOf = (M) => { const p = player.position; return player.mode === 'walk' && Math.abs(p.y - M.s.h) < 0.6 && deckAt(p.x, p.z) != null && Math.hypot(p.x - M.dk.bx - M.dk.dx * M.dk.len * 0.5, p.z - M.dk.bz - M.dk.dz * M.dk.len * 0.5) < M.dk.len; };
  function near() {
    claimed = null; nearM = null;
    if (A.phase !== 'idle' || player.mode !== 'walk' || (player.prompt && !SOFT.test(player.prompt))) return;   // a mark's own E before the beach fire and the night lamp
    const p = player.position;
    for (const M of marks) {
      if (Math.abs(p.x - M.s.x) > 140 || Math.abs(p.z - M.s.z) > 140) continue;
      if (onDeckOf(M)) {
        const fd = Math.hypot(p.x - (M.dk.fx - M.dk.dx * 0.5), p.z - (M.dk.fz - M.dk.dz * 0.5)), bd = Math.hypot(p.x - (M.dk.bx + M.dk.dx * 0.5), p.z - (M.dk.bz + M.dk.dz * 0.5));
        if (fd < DIVE.deckR) { player.prompt = `E dive from ${M.s.name} (${M.s.h} m)`; claimed = 'dive'; nearM = M; return; }
        if (bd < DIVE.deckR + 0.4) { player.prompt = 'E climb down the steps'; claimed = 'down'; nearM = M; return; }
      } else if (Math.hypot(p.x - M.s.foot.x, p.z - M.s.foot.z) < DIVE.footR && Math.abs(p.y - G(M.s.foot.x, M.s.foot.z)) < 1.2) {
        player.prompt = `E climb the steps to ${M.s.name}`; claimed = 'up'; nearM = M; return;
      }
    }
  }
  function interact() {
    if (!claimed || !nearM) return false;
    const M = nearM, what = claimed; claimed = null;
    if (what === 'up') { climbTo(M, true); return true; }
    if (what === 'down') { climbTo(M, false); return true; }
    if (what === 'dive') { openPicker(M); return true; }
    return false;
  }
  if (player) hookInteract(player, homeHooks({ interact, near }));
  function climbTo(M, up) {
    const k = M.dk, f = M.s.foot;
    if (up) {
      player.setMode('walk', { x: k.bx + k.dx * 0.6, y: k.y, z: k.bz + k.dz * 0.6, facing: M.s.a });
      const c = conditions(M), why = closedWhy(M.s, c);
      say(`${M.s.name}, ${M.s.h} m`, why ? CLOSED_TEXT[why].join('. ') : `${Math.max(0, c.depth).toFixed(1)} m of water below at this tide. ${M.s.tricky}`);
    } else {
      player.setMode('walk', { x: f.x, z: f.z, facing: M.s.a + Math.PI });
      say('Down the steps', ADVICE[8]);
    }
  }

  // ---- choosing a dive
  let card = null;
  function closePicker() { if (card) { card.remove(); card = null; } }
  function openPicker(M) {
    const c = conditions(M), why = closedWhy(M.s, c);
    if (why) { const T = CLOSED_TEXT[why]; say(T[0], T[1]); return; }
    closePicker();
    card = document.createElement('div'); card.className = 'twcd'; card.setAttribute('role', 'dialog');
    const list = DIVE.styles.map((S, i) => {
      const ok = !S.swan || M.s.h <= DIVE.swanMax;
      return `<button data-dive="${S.id}"${ok ? '' : ' disabled'}><b>${i + 1}</b>${esc(S.name)}<span>${esc(ok ? S.text : 'Not from this height. ' + ADVICE[6])}</span></button>`;
    }).join('');
    card.innerHTML = `<h3>${esc(M.s.name)}, ${M.s.h} m</h3><p class="q">${Math.max(0, c.depth).toFixed(1)} m of water below at this tide. ${esc(M.s.tricky)}</p>${list}`
      + `<div class="foot">In the air, hold Space to tuck, pike, twist or hold your line, and let go to open out before the water. Esc steps back.</div>`;
    card.addEventListener('click', (e) => { const b = e.target.closest('button[data-dive]'); if (b && !b.disabled) startDive(M, b.dataset.dive); });
    document.body.appendChild(card);
    A.picking = M;
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (A.picking && card) {
        if (e.code === 'Escape') { closePicker(); A.picking = null; e.stopImmediatePropagation(); e.preventDefault(); return; }
        const S = DIVE.styles.find((q) => q.key === e.code);
        if (S) { e.stopImmediatePropagation(); e.preventDefault(); if (!S.swan || A.picking.s.h <= DIVE.swanMax) startDive(A.picking, S.id); else say('Not from this height', ADVICE[6]); }
        return;
      }
      if (isAction(e, 'jump') && A.phase === 'air') { A.space = true; e.preventDefault(); }
    }, true);
    window.addEventListener('keyup', (e) => { if (isAction(e, 'jump')) A.space = false; }, true);
  }

  // ---- in the air: player.js's puppet hook flies the body
  const A = { phase: 'idle', M: null, S: null, t: 0, T: 0, x0: 0, y0: 0, z0: 0, roll: 0, twist: 0, w: 0, drift: 0, space: false, picking: null, opened: false, last: null };
  const _qy = new THREE.Quaternion(), _qr = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(0, 1, 0);
  const HIP = 0.95;
  function startDive(M, styleId) {
    closePicker(); A.picking = null;
    const S = STYLE_BY[styleId]; if (!S) return;
    if (S.swan && M.s.h > DIVE.swanMax) { say('Not from this height', ADVICE[6]); return; }
    const k = M.dk;
    A.phase = 'air'; A.M = M; A.S = S; A.t = 0; A.T = flightTime(M.s.h); A.roll = 0; A.twist = 0; A.w = 0; A.opened = false;
    A.x0 = k.fx; A.z0 = k.fz; A.y0 = k.y;
    A.drift = (S.back ? -1 : 1) * (DIVE.drift[0] + Math.random() * (DIVE.drift[1] - DIVE.drift[0]));
    A.space = !!(dbg.keys && dbg.keys.space);
    player.setMode('walk', { x: A.x0, y: A.y0, z: A.z0, facing: S.back ? M.s.a + Math.PI : M.s.a });
    player.puppet = PUP;
    D().dives++;
  }
  const PUP = {
    move(dt, t, st) {
      if (A.phase !== 'air') return false;
      const S = A.S, M = A.M, k = M.dk, held = dbg.keys ? !!dbg.keys.space : A.space;
      A.t += dt;
      // the spin: held, it turns at the style's rate; let go, it opens out and keeps a little of it
      const spin = S.spin * TAU;
      if (S.axis === 'line') A.w = held ? -A.roll * 3 : A.drift;
      else if (S.axis === 'twist') { A.w = held ? 0 : A.drift * 0.4; A.tw = held ? spin : (A.tw || 0) * Math.exp(-dt * 8); A.twist += A.tw * dt; }
      else { if (held) { A.w = spin; A.opened = false; } else { if (!A.opened && A.w > A.drift) { A.opened = true; A.w = spin * DIVE.openK; } else if (!A.opened) A.w = A.drift; } }
      A.roll += A.w * dt;
      const vx = DIVE.run.vx, vy = DIVE.run.vy, x = A.x0 + k.dx * vx * A.t, z = A.z0 + k.dz * vx * A.t, y = A.y0 + vy * A.t - DIVE.g * A.t * A.t / 2;
      const sea = ocean ? ocean.heightAt(x, z, t) : 0;
      st.grounded = false; st.vy = vy - DIVE.g * A.t;
      player.position.set(x, y, z);
      if (y <= sea) { enter(x, z, t, held, st); return false; }
      return true;
    },
    pose(root) {
      if (A.phase !== 'air') return;
      _qy.setFromAxisAngle(_ay, root.rotation.y); _qr.setFromAxisAngle(_ax, A.roll); _qt.setFromAxisAngle(_ay, A.twist);
      root.quaternion.copy(_qy).multiply(_qr).multiply(_qt);
      // turn about the hips, not the feet
      _v.set(0, -HIP, 0).applyQuaternion(root.quaternion);
      root.position.set(player.position.x + _v.x, player.position.y + HIP + _v.y, player.position.z + _v.z);
    },
  };
  let scoreEl = null, scoreT = 0;
  function enter(x, z, t, held, st) {
    const M = A.M, S = A.S;
    A.phase = 'idle'; player.puppet = null;
    const isSpin = S.axis !== 'line';
    const R = scoreDive({ style: S.id, h: M.s.h, roll: A.roll, twist: A.twist, tucked: isSpin && held && !S.swan });
    A.last = R;
    const sea = ocean ? ocean.heightAt(x, z, t) : 0;
    player.setMode('swim', { x, y: sea - 0.15, z });
    if (st) st.vy = -Math.min(6, 2.5 + M.s.h * 0.18);
    // the record
    const d = D(), id = M.s.id, first = !d.done.includes(id), lines = [];
    if (R.entry === 'clean') { d.clean++; lines.push(MESSAGES.clean); }
    else if (R.entry === 'slap') lines.push(MESSAGES.slap);
    else lines.push(['A fair entry', `In at ${R.err} degrees off straight.`]);
    let paid = 0;
    const better = R.points > (d.best[id] || 0);
    if (better) d.best[id] = R.points;
    if (first) d.done.push(id);
    if (M.s.h > d.high) { if (d.high > 0) lines.push(MESSAGES.height); d.high = M.s.h; }
    if (first && R.entry === 'clean') paid += DIVE.pay.first;
    else if (better && R.entry === 'clean' && !first) paid += DIVE.pay.clean;
    if (!d.all && d.done.length >= marks.length) { d.all = true; lines.push(MESSAGES.all); paid += DIVE.pay.all; }
    if (paid > 0) { state.addMoney(paid); d.paid += paid; }
    showScore(M, S, R, lines, paid, better);
    state.emit('change'); if (state.save) state.save();
    state.emit('cliffdive', { id, style: S.id, ...R });
  }
  function showScore(M, S, R, lines, paid, better) {
    if (typeof document === 'undefined') return;
    if (!scoreEl) { scoreEl = document.createElement('div'); scoreEl.className = 'twcd-score'; scoreEl.setAttribute('role', 'status'); }
    const turns = S.axis === 'roll' && !S.swan ? ` ${R.turns === 1 ? 'one turn' : R.turns + ' turns'}` : S.axis === 'twist' ? ` ${R.turns === 1 ? 'one twist' : R.turns + ' twists'}` : '';
    scoreEl.innerHTML = `<b>${esc(lines[0][0])}</b><span>${esc(lines[0][1])}</span><div class="pts">${R.points.toFixed(1)} points</div>`
      + `<span>${esc(S.name)}${esc(turns)} from ${esc(M.s.name)}: execution ${R.exec.toFixed(1)} of 10, difficulty ${R.dd.toFixed(2)}.${better ? ' Your best here.' : ''}</span>`
      + lines.slice(1).map((l) => `<span><b style="display:inline;font-size:14px">${esc(l[0])}.</b> ${esc(l[1])}</span>`).join('')
      + (paid > 0 ? `<span>Demelza's purse: ${paid} coins.</span>` : '');
    document.body.appendChild(scoreEl); scoreT = 7;
  }

  // ---- per frame: show the near marks, keep the picker honest
  let slowT = 0;
  function update(dt) {
    if (scoreT > 0 && (scoreT -= dt) <= 0 && scoreEl) scoreEl.remove();
    if (A.picking && (player.mode !== 'walk' || !onDeckOf(A.picking))) { closePicker(); A.picking = null; }
    if ((slowT -= dt) > 0) return;
    slowT = 0.5;
    const p = player.mode === 'helm' && boat ? boat.position : player.position;
    for (const M of marks) M.grp.visible = Math.hypot(p.x - M.s.x, p.z - M.s.z) < 900;
  }
  // New game or a loaded save: a dive half made, the dive picker and the score card belong to the game that was left.
  state.on?.('load', () => {
    closePicker(); A.picking = null; A.phase = 'idle';
    if (player.puppet === PUP) player.puppet = null;
    scoreT = 0; scoreEl?.remove();
  });
  return {
    update, data: D, marks, conditions, deckAt,
    get spots() { return marks.map((M) => ({ id: M.s.id, name: M.s.name, h: M.s.h, x: M.s.x, z: M.s.z, land: M.land, foot: M.s.foot, ...conditions(M), closed: closedWhy(M.s, conditions(M)) })); },
    get flying() { return A.phase === 'air'; }, get last() { return A.last; }, get picking() { return !!A.picking; },
    hint: (K) => (A.picking ? `${K('1')} to ${K('6')} choose a dive · ${K('Esc')} step back` : A.phase === 'air' ? `${K('Space')} hold to ${A.S.axis === 'line' ? 'hold your line' : A.S.axis === 'twist' ? 'twist' : A.S.swan ? 'turn head first' : 'tuck'}, let go to open out` : ''),
    debug: { A, dbg, startDive: (id, style) => startDive(marks.find((M) => M.s.id === id), style), climbTo: (id, up) => climbTo(marks.find((M) => M.s.id === id), up), openPicker: (id) => openPicker(marks.find((M) => M.s.id === id)), closePicker },
  };
}

// ---- the deck model: one geometry with vertex colours (timber, darker posts and rails, a rope handrail on the steps)
function buildDeck(s, k, G) {
  const parts = [], col = new THREE.Color();
  const box = (cx, cy, cz, sx, sy, sz, yaw, c) => {
    const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed(); const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, cy, cz); g.applyMatrix4(m);
    col.set(c); const n = g.attributes.position.count, cs = new Float32Array(n * 3); for (let i = 0; i < n; i++) { cs[i * 3] = col.r; cs[i * 3 + 1] = col.g; cs[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); parts.push(g);
  };
  const y = s.h, yaw = s.a, mx = (k.bx + k.fx) / 2, mz = (k.bz + k.fz) / 2;
  box(mx, y - 0.08, mz, 1.7, 0.16, k.len, yaw, '#8a6a46');   // the deck
  for (const side of [-1, 1]) {   // rails along both sides, open at the front
    const ox = k.dz * 0.8 * side, oz = -k.dx * 0.8 * side;
    box(mx - k.dx * 0.4 + ox, y + 0.95, mz - k.dz * 0.4 + oz, 0.07, 0.07, k.len - 0.8, yaw, '#6b5033');
    for (let u = 0; u <= k.len - 0.8; u += 1.4) box(k.bx + k.dx * u + ox, y + 0.48, k.bz + k.dz * u + oz, 0.08, 0.96, 0.08, yaw, '#6b5033');
  }
  // posts down to the ground or the sea floor under the deck
  for (let u = 0.2; u <= k.len; u += 2.2) for (const side of [-1, 1]) {
    const px = k.bx + k.dx * u + k.dz * 0.7 * side, pz = k.bz + k.dz * u - k.dx * 0.7 * side, gy = Math.max(-12, G(px, pz));
    if (y - 0.16 - gy > 0.15 && (s.kind !== 'cliff' || y - gy < 3)) box(px, (y - 0.16 + gy) / 2, pz, 0.18, y - 0.16 - gy, 0.18, yaw, '#5a4128');   // (a cliff deck is bolted to the rock: its front reaches out over the face)
  }
  // the board at the very front, a lighter plank, and a painted lip
  box(k.fx - k.dx * 0.25, y + 0.005, k.fz - k.dz * 0.25, 1.0, 0.04, 0.5, yaw, '#c9b48a');
  // the steps' rope handrail at the back: a post either side
  for (const side of [-1, 1]) box(k.bx + k.dz * 0.8 * side, y + 0.6, k.bz - k.dx * 0.8 * side, 0.1, 1.2, 0.1, yaw, '#5a4128');
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); cl.set(p.attributes.color.array, o * 3); o += p.attributes.position.count; p.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  g.computeBoundingSphere(); return g;
}
function signBoard(s) {
  let tex = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    if (x) {
      x.fillStyle = '#e9e1cc'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#3c2e20'; x.lineWidth = 8; x.strokeRect(4, 4, 248, 120);
      x.fillStyle = '#2b2218'; x.textAlign = 'center'; x.font = 'bold 30px Georgia, serif'; x.fillText(s.name, 128, 54); x.font = 'bold 40px Georgia, serif'; x.fillText(`${s.h} m`, 128, 102);
      tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const bm = makeToonMaterial({ color: tex ? '#ffffff' : '#e9e1cc', side: THREE.DoubleSide, key: 'cd-board' }); if (tex) bm.map = tex;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), bm);
  m.name = 'cd-board'; return m;
}
