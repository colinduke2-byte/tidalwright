// Tidewright regattas (Phase 8, agent regatta): buoy courses at Gullhaven, ghost boats to beat, best times saved, prizes,
// and races sailed together in co-op. Text (courses, start signals, rules, ratings, skippers, the day's programme, prizes,
// townsfolk lines) is from docs/drafts/phase8-regatta.md.
//
//   const regatta = createRegatta({ scene, state, boat, player, ocean, world, net, crew, town, yard, compass, sharedW })
//   regatta.update(dt, t)    once per frame while playing (after crew.update, so the boat has moved this step)
//   regatta.open()           the race board (E at the board beside the Gullhaven harbour office)
//   regatta.enter(id, opts)  pick a course: opts.practice (default on any day but regatta day)
//   regatta.retire()         stop the race you are in
//   regatta.status()         { course, phase, next, elapsed, ... } for tests and the HUD
//   regatta.isOpen           the board is up (it pauses the game)
//
// How a race runs. Pick a course at the board; sail to the start line off the harbour mouth (the orange flag on the committee
// boat and the outer starting buoy). Within REGATTA.approach metres of the line the start sequence runs on the committee's
// watch: 5:00 class flag up (one short), 4:00 P flag up (one short), 1:00 P flag down (one long), 0:00 class flag down
// (one short) on regatta day; a practice start begins at 1:00. Over the line at the gun: the X flag and one sound, go back
// behind the line and start again. Round each mark on its side in order (a mark is rounded when you cross the line that
// runs out from it on the outside of the turn, going the right way round), then cross the finish line. Touching a mark costs
// one turn that includes a tack and a gybe; finish without it and the committee adds REGATTA.penaltyAdd seconds.
// Times are race time (the committee's watch, in seconds of play), not the time of day: a day of the game passes in 20 minutes.
//
// Handicaps: corrected time = elapsed time x rating, the lowest corrected time wins. Each boat's rating is derived from her
// measured speed (POLARS, made by tests/regatta/polars-all.mjs with the real boat) over the course's legs in the prevailing
// wind, divided by the sloop's; her fitted speed parts (keel, rudder, sheathing, winches) move it toward her rating with all
// of them. The rowing race uses elapsed time only.
//
// Ghost boats replay recorded runs, drawn pale and see-through: the draft's six skippers, each sailing the real boat
// (tests/regatta/record-ghosts.mjs, regatta-ghosts.js) with the autopilot rule plus their one habit (skipperHelm below),
// and your own best run on each course. They start at your gun. They never touch the sailing: this module only reads the boat.
//
// Co-op: the host runs the race (start, marks, watch) and shares it in w.rg; guests on the boat see the same flags, marks,
// ghosts and sheet, and keep the result in their own save. A guest's pick at the board goes to the host as a request.
// Everyone's best times go out in their own presence (rgb) so the board shows friends' bests; a time is credited to
// whoever held the helm.
//
// Save: state.g.regatta = { v: 1, best: { [course]: { t, corr, tier, rat, day, helm, track } }, won: { [course]: n },
// prizes: [{ id, name, course, day }], days: { [day]: [course] } }. A save without it starts empty.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { CLIMATE } from './atlas.js';
import { TIERS, tierOf, UPGRADES } from './shipyard.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { craftSteps, craftMaterial, litMaterial, setLit, craftSize, craftProfile } from './npcboats.js';   // the committee launch
import { audio } from './audio.js';
import { createRide, leanOf, floatOn } from './boatride.js';   // how the past boats and the committee boat ride the sea
import { cleanCook } from './cooking.js';
import { UI_SCALE_CSS, scalePx } from './ui-style.js';
import { GHOSTS } from './regatta-ghosts.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ───────────────────────── Data (the economy agent tunes these) ─────────────────────────
export const REGATTA = {
  windDir: CLIMATE.prevailingDir,    // rad (ocean.js wind.dir convention): the wind the ratings and the ghosts' runs assume
  recordWind: 7,                     // m/s: the wind the ghosts were recorded in
  seq: { full: [300, 240, 60, 0], practiceFrom: 60 },   // s before the gun: class flag up, P up, P down, gun; a practice start begins at 1:00
  approach: 400,                     // m from the start line: the sequence begins (and the board can be left) within this
  lineExt: 300,                      // m: over the line within this far beyond either end at the gun counts as a false start
  gateLen: 700,                      // m: a mark is rounded by crossing this long a line from it on the outside of the turn
  touchR: 3.2,                       // m from a mark's centre: the hull touches it
  penaltyAdd: 120,                   // s added at the finish for a touch with no penalty turn taken
  retire: { offBoat: 120, far: 5000 },   // s off the boat (not on the landing course), m from every leg: the race is abandoned
  lateH: 3,                          // regatta day: you may still start this many hours of the day after a race's programme hour
  sample: { maxN: 900, minDt: 0.5 }, // your run's track: at most this many points, at least this far apart (s)
  board: { r: 3.2, side: 3.0 },      // the race board beside the harbour office: reach (m) and how far beside the door
  landR: 4,                          // m from the steward: E takes the coconut
  hudHz: 5,
  draw: { near: 3500, far: 4200 },   // m from the course: build the marks within near, take them down beyond far
  ghostOpacity: 0.42,
  prize: {                           // coins and the draft's prize for the regatta-day winner on corrected time (elapsed in the rowing race)
    triangle: { coins: 400, item: 'burgee', name: 'a stitched burgee' },
    driftwood: { coins: 700, item: 'sailpatch', name: 'a hand-sewn sail patch' },
    passage: { coins: 1500, item: 'mahogany', name: 'a carved mahogany boat' },
    pull: { coins: 250, item: 'oarblade', name: 'a painted oar blade' },
    coconut: { coins: 300, item: null, name: 'fish stew and bread at the Gull and Anchor' },
  },
  practiceFirstBeat: 60,             // coins the first time you beat a skipper's ghost on a course on a practice day
};

// Polar table layout: speed (m/s) at these true wind angles (degrees) in these winds (m/s); `up` with SPEED_UP fitted.
export const POLAR_ANGLES = [45, 60, 90, 120, 150, 175];
export const POLAR_WINDS = [4, 7, 11];
export const SPEED_UP = { keel: 2, rudder: 2, copper: 2, winch: 2 };

// The courses. Points are world metres (x, z). Gullhaven's harbour faces Driftwood Key; the start line lies across the
// harbour mouth (committee boat a: orange flag, outer buoy b). marks[i].side: 'port' or 'starboard' (left out: the side
// of the turn). kind 'land': a landing (the coconut steward). via: points the ghost skippers steer through before mark i
// (key 'f' before the finish), round islands the straight legs cross; the course itself does not need them.
const LINE_HARBOUR = { a: [-1428, -2783], b: [-1302, -2845] };
export const COURSES = [
  { id: 'triangle', name: 'Quay triangle', kind: 'sail', cls: '#ffd23c',
    about: 'Start off the quay, round the headland buoy and the outer harbour buoy, finish off the quay.',
    wind: 'Light to moderate breeze: a beat out and a reach back.', favours: 'Dinghies, skiffs and sloops: little speed lost in the close turns.',
    start: LINE_HARBOUR, finish: LINE_HARBOUR,
    marks: [{ id: 'headland', name: 'Headland buoy', x: -944, z: -2818 }, { id: 'outer', name: 'Outer harbour buoy', x: -1177, z: -2060 }],
    skippers: ['denzil', 'jenefer', 'bevan'], before: ['demelza', 'kitto'], hour: 10 },
  { id: 'driftwood', name: 'Round Driftwood Key', kind: 'sail', cls: '#e8584a',
    about: 'Start off the Gullhaven headland, cross to Driftwood Key, leave it to port outside the reef marks, return.',
    wind: 'Steady breeze: exposed sailing plus lighter air in the lee.', favours: 'Cutters, smacks and luggers: they carry way through chop.',
    start: LINE_HARBOUR, finish: LINE_HARBOUR,
    marks: [{ id: 'dk-sw', name: 'Driftwood Key south-west reef mark', x: -468, z: 227, side: 'port' }, { id: 'dk-s', name: 'Driftwood Key south reef mark', x: 227, z: 468, side: 'port' },
      { id: 'dk-e', name: 'Driftwood Key east reef mark', x: 468, z: -227, side: 'port' }],
    skippers: ['jenefer', 'bevan', 'celia', 'kojo'], before: ['morwenna'], hour: 11.5 },
  { id: 'passage', name: 'Whalebone passage', kind: 'sail', cls: '#4a8de8',
    about: 'Start off the headland, pass the outer Lantern Cays mark, round the seaward mark off Whalebone, finish at Gullhaven.',
    wind: 'Moderate trades, good visibility, no breaking swell on the course.', favours: 'Schooner, ketch and three-master settle to a steady pace; yacht and catamaran gain on the long reaches.',
    start: LINE_HARBOUR, finish: LINE_HARBOUR,
    marks: [{ id: 'lantern', name: 'Outer Lantern Cays mark', x: 4300, z: 250 }, { id: 'whalebone', name: 'Seaward mark off Whalebone', x: 700, z: 6320 }],
    via: { 0: [[1448, -464]], 1: [[3300, 2600], [1500, 5600]], f: [[-120, 5950], [-700, 4600]] },
    skippers: ['celia', 'kojo', 'rosamund'], before: ['tam'], hour: 9.25 },
  { id: 'pull', name: 'Inner harbour pull', kind: 'row', cls: '#f2f2ea',
    about: 'Rowing only, sails stowed. Start at the inner quay, round a float in sheltered water, back to the quay line.',
    wind: 'Calm or light air along the quay.', favours: 'Dinghies and skiffs: the skiff runs between strokes, the dinghy turns tight.',
    start: { a: [-1510, -3021], b: [-1438, -3056] }, finish: { a: [-1510, -3021], b: [-1438, -3056] },
    marks: [{ id: 'float', name: 'Harbour float', x: -1413, z: -2913, side: 'port' }],
    skippers: [], before: ['morwenna'], hour: 8.5 },
  { id: 'coconut', name: 'Coconut landing', kind: 'sail', fun: true, cls: '#5fbf6a',
    about: 'Start off Gullhaven, round the inner Lantern Cays buoy, land at the marked beach for a coconut from the steward, return.',
    wind: 'Light breeze, little swell at the landing.', favours: 'Shallow skiffs and dinghies land quickly; bigger boats anchor off and go in, clock running.',
    start: LINE_HARBOUR, finish: LINE_HARBOUR,
    marks: [{ id: 'inner', name: 'Inner Lantern Cays buoy', x: 3700, z: -420, side: 'port' }, { id: 'beach', name: 'The marked beach', x: 4049, z: -392, kind: 'land' }],
    skippers: [], before: ['demelza'], hour: 13.5 },
];
export const COURSE_BY = Object.fromEntries(COURSES.map((c) => [c.id, c]));

// The ghost skippers (draft section 4). boat: a shipyard id (tierOf). habit: what skipperHelm does differently.
export const SKIPPERS = [
  { id: 'denzil', name: 'Denzil', boat: 'skiff', about: 'Quiet at the quay, quick to decide afloat.', habit: 'Tacks early for a clear approach to the windward mark.', h: { tackEarly: 14 } },
  { id: 'jenefer', name: 'Jenefer', boat: 'cutter', about: 'Likes a course she can sail the same way twice.', habit: 'Waits for a clear lane before tacking out of another boat\'s wind shadow.', h: { lane: 2.2, tackGap: 40 } },
  { id: 'bevan', name: 'Bevan', boat: 'lugger', about: 'Watches the water while everyone watches the flags.', habit: 'Sails a little farther out to stay in the stronger breeze.', h: { lane: 1.6, out: 60 } },
  { id: 'celia', name: 'Celia Brooks', boat: 'schooner', about: 'Carries her way through a turn, never hurries the crew.', habit: 'Sets up wide at a mark and comes out close.', h: { wide: 70 } },
  { id: 'kojo', name: 'Kojo Grant', boat: 'catamaran', about: 'Will sail extra distance to keep the boat moving.', habit: 'Sails long reaches downwind and gybes between them.', h: { gybeAt: 138, beat: 52 } },
  { id: 'rosamund', name: 'Rosamund Quarless', boat: 'ketch', about: 'Keeps a little in hand for the end of a passage.', habit: 'Reefs at the first sustained rise in wind; shakes out only in a settled spell.', h: { reefAbove: 8.0, reefFor: 20, shakeBelow: 7.2, shakeFor: 90 } },
];
export const SKIPPER_BY = Object.fromEntries(SKIPPERS.map((s) => [s.id, s]));

// Regatta day (draft section 5): every other week, on the sixth day (the fishing contest has the sixth day of the other weeks).
export const PROGRAMME = [
  { h: 7.5, text: 'Morwenna briefs the skippers at the harbour office and posts the marks, rounding sides, start order and ratings.' },
  { h: 8.5, course: 'pull', text: 'The rowing crews race the Inner harbour pull.' },
  { h: 9.25, course: 'passage', text: 'The passage fleet starts from the headland while the harbour course is clear.' },
  { h: 10, course: 'triangle', text: 'The small sailing boats race the Quay triangle in separate starts.' },
  { h: 11.5, course: 'driftwood', text: 'The island fleet sets out around Driftwood Key.' },
  { h: 13.5, course: 'coconut', text: 'The Coconut landing starts if the beach steward reports a clear landing.' },
  { h: 17, text: 'The office posts elapsed and corrected times, takes protests, then confirms the results.' },
  { h: 18, text: 'Prizes on the quay: a stitched burgee (harbour winner), a carved mahogany boat (passage winner), a hand-sewn sail patch (working-boat winner), a painted oar blade (rowing crew).' },
  { h: 18.5, text: 'Fish stew and bread at the Gull and Anchor; the coconut runners bring their cargo to the cook.' },
];
export const RULES = [
  'Port and starboard: with the wind over your port side, keep clear of a boat with the wind over her starboard side.',
  'Windward and leeward: overlapped on the same tack, the boat nearer the wind keeps clear.',
  'Overtaking: clear astern on the same tack, keep clear until you have an overlap.',
  'Room at a mark: overlapped outside when the first boat reaches the three-length zone, give the inside boat room to round.',
  'Touching a mark: get clear of other boats and make one turn that includes a tack and a gybe.',
  'False start: over the line at the signal, the committee raises the X flag with one sound; go fully back behind the line and start again, keeping clear.',
];
// Townsfolk (draft section 6)
export const LINES = {
  before: {
    morwenna: ['Morwenna', 'Check your class flag at the office before you take your boat to the line.'],
    tam: ['Old Tam', 'Off Whalebone, give the seaward mark room if the swell is throwing white water over it.'],
    demelza: ['Demelza', 'Leave yourself enough water to turn after the headland buoy.'],
    kitto: ['Kitto', 'You\'ll pick out the outer buoy sooner if you look below the white face of the headland.'],
  },
  after: [
    ['Morwenna', 'Your elapsed time is on the left of the sheet and the corrected time is beside it.'],
    ['Old Tam', 'Feel along the sheet where it ran through the block, as a hard race can roughen it there.'],
    ['Demelza', 'Hang your wet sail loose while you eat and it\'ll be easier to fold.'],
    ['Kitto', 'Use the steps beneath the lit lamp when you bring the boat in after supper.'],
  ],
};
export const PRIZE_NAMES = { burgee: 'Stitched burgee', mahogany: 'Carved mahogany boat', sailpatch: 'Hand-sewn sail patch', oarblade: 'Painted oar blade' };

// Measured boat speeds (m/s). Generated by tests/regatta/polars-all.mjs --write; do not edit by hand.
// BEGIN POLARS (generated)
export const POLARS = {
  sloop: { bare: [[2.05,2.98,3.59,3.33,2.21,2.06],[3.77,4.29,4.67,4.51,3.95,3.8],[4.61,5.15,5.64,5.5,5.12,4.93]], up: [[2.12,3.07,3.73,3.38,2.21,2.06],[3.98,4.5,4.87,4.68,4.08,3.89],[4.87,5.4,5.87,5.68,5.33,5.06]] },
  cutter: { bare: [[2.79,3.74,4.12,3.58,2.22,2.07],[4.55,4.94,5.2,4.93,4.2,3.97],[5.38,5.83,6.24,5.93,5.52,5.22]], up: [[2.88,3.86,4.29,3.6,2.22,2.07],[4.79,5.19,5.43,5.14,4.3,4.02],[5.67,6.1,6.52,6.13,5.64,5.37]] },
  schooner: { bare: [[2.65,3.65,4.33,3.59,2.22,2.08],[4.88,5.37,5.67,5.39,4.42,4.07],[5.8,6.3,6.7,6.4,5.79,5.58]], up: [[2.73,3.74,4.44,3.6,2.22,2.08],[5.14,5.65,5.94,5.63,4.46,4.08],[6.13,6.59,6.98,6.65,5.95,5.74]] },
  classic: { bare: [[1.97,3.24,4.51,4.29,2.63,2.44],[4.3,5.44,6.18,5.95,5.14,4.53],[5.63,6.49,7.29,7,6.38,6.25]], up: [[2.32,3.33,4.59,4.33,2.63,2.44],[4.99,5.73,6.51,6.22,5.32,4.54],[6.17,6.8,7.6,7.28,6.59,6.43]] },
  dinghy: { bare: [[1.5,1.99,2.27,2.14,1.74,1.77],[2.44,2.87,3.13,3.14,2.79,2.75],[3.19,3.57,3.97,3.91,3.71,3.74]], up: [[1.54,2.06,2.34,2.2,1.76,1.79],[2.55,2.98,3.22,3.2,2.87,2.81],[3.29,3.7,4.08,3.99,3.74,3.81]] },
  skiff: { bare: [[1.58,2.62,3.19,2.98,2.05,1.98],[3.12,3.84,4.22,4.09,3.65,3.51],[4.06,4.64,5.17,5.05,4.59,4.6]], up: [[1.87,2.7,3.31,3.05,2.05,1.98],[3.54,4.04,4.4,4.24,3.74,3.6],[4.4,4.88,5.35,5.21,4.75,4.71]] },
  smack: { bare: [[1.38,3.09,3.63,3.33,2.41,2.38],[3.11,4.32,4.7,4.46,4.1,4.14],[4.14,5.19,5.66,5.45,5.51,5.35]], up: [[2.08,3.18,3.77,3.4,2.41,2.37],[3.96,4.53,4.9,4.63,4.22,4.23],[4.8,5.43,5.88,5.62,5.61,5.48]] },
  lugger: { bare: [[1.51,2.91,3.49,3.27,2.42,2.38],[3.14,4.1,4.54,4.33,4.01,4.07],[4.09,4.95,5.52,5.32,5.38,5.25]], up: [[2.05,3,3.63,3.36,2.42,2.38],[3.78,4.3,4.73,4.49,4.13,4.15],[4.61,5.19,5.7,5.48,5.51,5.37]] },
  catamaran: { bare: [[1.272,3.222,4.607,4.725,2.69,2.123],[2.654,5.83,6.874,6.869,5.781,4.173],[4.573,7.017,8.14,7.973,6.975,6.269]], up: [[1.937,3.344,4.724,4.79,2.69,2.12],[4.054,6.192,7.224,7.206,5.879,4.172],[6.359,7.468,8.564,8.32,7.264,6.413]] },
  ketch: { bare: [[2.07,3.302,4.303,3.78,2.506,2.427],[4.49,5.327,5.822,5.562,4.765,4.5],[5.554,6.292,6.892,6.568,6.145,6.114]], up: [[2.462,3.389,4.387,3.805,2.503,2.422],[5.068,5.607,6.107,5.813,4.895,4.515],[6.079,6.596,7.179,6.826,6.339,6.284]] },
  yacht: { bare: [[3.243,4.385,4.688,2.911,2.03,1.927],[5.651,6.143,6.121,5.458,4.172,3.92],[6.665,7.044,6.764,6.532,5.939,5.737]], up: [[3.298,4.472,4.797,2.915,2.033,1.928],[5.926,6.461,6.442,5.664,4.176,3.924],[6.983,7.216,7.073,6.814,6.126,5.891]] },
  junk: { bare: [[1.039,2.481,3.54,3.108,2.265,2.241],[2.414,4.204,4.78,4.564,4.093,4.084],[3.935,5.096,5.733,5.538,5.443,5.275]], up: [[1.535,2.549,3.621,3.153,2.263,2.236],[3.446,4.417,4.988,4.75,4.206,4.164],[4.628,5.353,5.974,5.727,5.586,5.411]] },
  brig: { bare: [[0.577,1.733,3.158,3.524,2.765,2.61],[1.397,3.783,5.949,6.482,5.738,4.789],[2.625,6.019,7.668,7.913,7.424,7.194]], up: [[0.837,1.768,3.176,3.545,2.763,2.603],[1.944,3.859,6.041,6.659,5.761,4.786],[3.549,6.227,8.005,8.249,7.685,7.39]] },
  barque: { bare: [[0.194,1.292,2.948,3.571,3.134,3.118],[0.514,2.865,5.803,6.934,6.126,5.615],[1.062,5.161,8.756,9.423,8.961,8.67]], up: [[0.369,1.34,3.015,3.642,3.149,3.111],[0.976,2.951,5.863,6.986,6.089,5.603],[2.067,5.294,9.094,9.828,9.248,8.795]] },
  outrigger: { bare: [[1.16,2.736,3.579,3.199,2.109,2.005],[2.537,4.836,5.308,5.127,4.248,3.975],[4.451,5.792,6.278,6.128,5.672,5.433]], up: [[1.751,2.824,3.662,3.222,2.109,2.006],[3.715,5.109,5.569,5.353,4.292,4],[5.375,6.081,6.598,6.372,5.789,5.594]] },
  fjordboat: { bare: [[-0.073,1.397,3.794,3.451,2.26,2.09],[-0.224,3.169,4.973,4.816,4.197,3.977],[-0.207,4.345,5.944,5.819,5.468,5.189]], up: [[-0.073,2.43,3.938,3.485,2.258,2.089],[-0.211,4.417,5.206,5.016,4.31,4.037],[-0.213,5.339,6.273,6.028,5.595,5.331]] },
};
// END POLARS

// ───────────────────────── Pure helpers (node tests use these) ─────────────────────────
export const isRegattaDay = (day) => { const w = Math.floor((day - 1) / 7); return w % 2 === 1 && day === w * 7 + 6; };
export function nextRegattaDay(day) { for (let d = Math.max(1, day | 0); d < day + 30; d++) if (isRegattaDay(d)) return d; return null; }
export const fmtTime = (s) => { if (!Number.isFinite(s)) return '-'; s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`; };
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
const mid = (L) => [(L.a[0] + L.b[0]) / 2, (L.a[1] + L.b[1]) / 2];
const norm = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
const cross2 = (ax, az, bx, bz) => ax * bz - az * bx;
/** Heading (rad, forward = (sin h, cos h)) from one point to another. */
export const bearingTo = (x0, z0, x1, z1) => Math.atan2(x1 - x0, z1 - z0);
/** True wind angle (rad, signed) of a heading in a wind (the convention tests/yard/polars.mjs sails by). */
export const twaOf = (windDir, heading) => wrapPi(windDir + Math.PI - heading);
export const headingFor = (windDir, twa) => wrapPi(windDir + Math.PI - twa);

/** The course's points in order: start middle, every mark, finish middle. */
export function coursePoints(C) { return [mid(C.start), ...C.marks.map((m) => [m.x, m.z]), mid(C.finish)]; }

/** Geometry of a course: per mark its rounding side and the gate (a ray out from the mark), the start and finish lines with
 *  the side each must be crossed toward, and the legs. Cached on the course. */
export function courseGeo(C) {
  if (C._geo) return C._geo;
  const P = coursePoints(C), marks = [];
  for (let i = 0; i < C.marks.length; i++) {
    const M = C.marks[i], p = P[i], q = P[i + 2];
    const ui = norm(M.x - p[0], M.z - p[1]), uo = norm(q[0] - M.x, q[1] - M.z);
    const turn = cross2(ui[0], ui[1], uo[0], uo[1]);
    const side = M.side || (turn < 0 ? 'port' : 'starboard');
    let ray = [ui[0] - uo[0], ui[1] - uo[1]];
    const sharp = Math.hypot(ray[0], ray[1]) > 0.5 && (side === 'port') === (turn < 0);
    // A sharp turn: the gate runs out along the corner's outside bisector. Nearly straight on (or a mark left on the outside
    // of the turn): it runs out square to the course on the side the boat passes (mark to port: the boat is on its right).
    // A hairpin (back the way she came): it runs straight on beyond the mark.
    if (Math.hypot(ui[0] + uo[0], ui[1] + uo[1]) < 0.3) ray = [ui[0], ui[1]];
    else if (sharp) ray = norm(ray[0], ray[1]);
    else { const u = norm(ui[0] + uo[0], ui[1] + uo[1]); ray = side === 'port' ? [-u[1], u[0]] : [u[1], -u[0]]; }
    // the way a boat moves when it crosses the gate going the right way round (mark to port: d = (rz, -rx))
    const dir = side === 'port' ? [ray[1], -ray[0]] : [-ray[1], ray[0]];
    marks.push({ ...M, kind: M.kind || 'mark', side, ray, dir, turn, ui, uo });
  }
  const line = (L, toward) => {
    const t = norm(L.b[0] - L.a[0], L.b[1] - L.a[1]); let n = [-t[1], t[0]];
    const m = mid(L); if ((toward[0] - m[0]) * n[0] + (toward[1] - m[1]) * n[1] < 0) n = [-n[0], -n[1]];
    return { a: L.a, b: L.b, t, n, len: Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]), mid: m };
  };
  const start = line(C.start, P[1]);
  const lastP = P[P.length - 2], fin = line(C.finish, lastP);   // n points toward the last mark: a finish is crossed against it
  const legs = []; let total = 0;
  for (let i = 0; i + 1 < P.length; i++) { const L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); legs.push({ from: P[i], to: P[i + 1], len: L, h: bearingTo(P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]) }); total += L; }
  C._geo = { P, marks, start, finish: fin, legs, total };
  return C._geo;
}

/** Where segment p0-p1 crosses segment a-b: the fraction along a-b, or -1. */
export function segHit(p0x, p0z, p1x, p1z, ax, az, bx, bz) {
  const rx = p1x - p0x, rz = p1z - p0z, sx = bx - ax, sz = bz - az, den = cross2(rx, rz, sx, sz);
  if (Math.abs(den) < 1e-9) return -1;
  const qx = ax - p0x, qz = az - p0z, t = cross2(qx, qz, sx, sz) / den, u = cross2(qx, qz, rx, rz) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? u : -1;
}

/** The race tracker: pure rules, no drawing. update() with the boat's last and new position each step; returns an event name
 *  or null: 'start', 'ocs', 'cleared', 'mark', 'touch', 'penaltyDone', 'finish'. */
export function createTracker(C, { practice = false } = {}) {
  const G = courseGeo(C);
  const T = { course: C.id, phase: 'pre', next: 0, clock: -(practice ? REGATTA.seq.practiceFrom : REGATTA.seq.full[0]), gunAt: 0,
    started: false, elapsed: 0, finished: false, ocs: false, touched: false, penTurn: 0, penDue: 0, hdg: NaN, landed: false, rounded: [],
    sideNow: -1 };
  const sideOf = (L, x, z) => (x - L.a[0]) * L.n[0] + (z - L.a[1]) * L.n[1];
  const nearLine = (L, x, z) => { const u = (x - L.a[0]) * L.t[0] + (z - L.a[1]) * L.t[1]; return u > -REGATTA.lineExt && u < L.len + REGATTA.lineExt; };
  T.geo = G;
  /** Run the watch: dt seconds; returns 'gun' at the moment the clock passes 0. */
  T.tick = (dt) => { const was = T.clock; T.clock += dt; if (T.started && !T.finished) T.elapsed += dt; return was < 0 && T.clock >= 0 ? 'gun' : null; };
  /** At the gun: false start if the boat is on the course side of the line (or its extensions). */
  T.gun = (x, z) => {
    T.phase = 'racing';
    const s = sideOf(G.start, x, z);
    if (s > 0 && nearLine(G.start, x, z)) { T.ocs = true; return 'ocs'; }
    T.started = true; T.elapsed = Math.max(0, T.clock); return 'start-wait';
  };
  T.update = (p0x, p0z, p1x, p1z, heading) => {
    if (T.finished) return null;
    // the penalty turn: heading change summed since the touch, one full turn either way clears it
    if (T.touched && Number.isFinite(T.hdg) && Number.isFinite(heading)) { T.penTurn += wrapPi(heading - T.hdg); if (Math.abs(T.penTurn) >= TAU) { T.touched = false; T.penTurn = 0; T.hdg = heading; return 'penaltyDone'; } }
    T.hdg = heading;
    if (T.phase === 'pre') return null;
    const S = G.start;
    if (T.ocs) {
      if (sideOf(S, p1x, p1z) < 0) { T.ocs = false; T.started = true; T.crossed = false; return 'cleared'; }
      return null;
    }
    if (!T.crossed) {   // the start proper: cross the line between its ends, going out toward the course
      const u = segHit(p0x, p0z, p1x, p1z, S.a[0], S.a[1], S.b[0], S.b[1]);
      if (u >= 0 && (p1x - p0x) * S.n[0] + (p1z - p0z) * S.n[1] > 0) { T.crossed = true; return 'start'; }
      return null;
    }
    if (T.next < G.marks.length) {
      const M = G.marks[T.next];
      if (M.kind === 'land') return null;   // the landing is done by land()
      // touching the mark
      if (!T.touched && Math.hypot(p1x - M.x, p1z - M.z) < REGATTA.touchR) { T.touched = true; T.penTurn = 0; T.penDue++; return 'touch'; }
      const ex = M.x + M.ray[0] * REGATTA.gateLen, ez = M.z + M.ray[1] * REGATTA.gateLen;
      if (segHit(p0x, p0z, p1x, p1z, M.x, M.z, ex, ez) >= 0 && (p1x - p0x) * M.dir[0] + (p1z - p0z) * M.dir[1] > 0) { T.rounded.push(T.elapsed); T.next++; return 'mark'; }
      return null;
    }
    const F = G.finish;
    if (segHit(p0x, p0z, p1x, p1z, F.a[0], F.a[1], F.b[0], F.b[1]) >= 0 && (p1x - p0x) * F.n[0] + (p1z - p0z) * F.n[1] < 0) {
      T.finished = true; T.phase = 'done';
      if (T.touched) T.elapsed += REGATTA.penaltyAdd; else T.penDue = 0;
      return 'finish';
    }
    return null;
  };
  /** The landing: the steward hands over a coconut. */
  T.land = () => { const M = G.marks[T.next]; if (!T.crossed || !M || M.kind !== 'land') return false; T.landed = true; T.rounded.push(T.elapsed); T.next++; return true; };
  return T;
}

// ── ratings ──
/** Share of the speed parts fitted (0 bare .. 1 every one at the SPEED_UP level). */
export function upShare(up) { let s = 0, n = 0; for (const k in SPEED_UP) { s += clamp((up && +up[k]) || 0, 0, SPEED_UP[k]) / SPEED_UP[k]; n++; } return n ? s / n : 0; }
/** Measured speed (m/s) of a boat at a true wind angle (degrees, 0..180) in the POLAR_WINDS[wi] wind. */
export function polarSpeed(id, wi, twaDeg, k = 0) {
  const P = POLARS[id]; if (!P) return null;
  const A = POLAR_ANGLES, a = clamp(Math.abs(twaDeg), A[0], A[A.length - 1]);
  let i = 0; while (i < A.length - 2 && a > A[i + 1]) i++;
  const f = (a - A[i]) / (A[i + 1] - A[i]), row = (r) => r[wi][i] + (r[wi][i + 1] - r[wi][i]) * f;
  return row(P.bare) + (row(P.up) - row(P.bare)) * k;
}
/** Average speed (m/s) of a boat round a course in the prevailing wind: upwind legs at her best angle to windward, legs nearly
 *  dead downwind at her best broad reach if that is quicker; averaged over the three measured winds. */
export function courseSpeed(id, C, k = 0) {
  if (!POLARS[id]) return null;
  const G = courseGeo(C); let sum = 0;
  for (let wi = 0; wi < POLAR_WINDS.length; wi++) {
    let time = 0;
    for (const L of G.legs) {
      const th = Math.abs(twaOf(REGATTA.windDir, L.h)) * 180 / Math.PI;
      let v = polarSpeed(id, wi, th, k);
      for (const a of [45, 52, 60]) if (a > th) v = Math.max(v, polarSpeed(id, wi, a, k) * Math.cos(a * Math.PI / 180) / Math.cos(th * Math.PI / 180));
      for (const a of [120, 135, 150]) if (a < th) v = Math.max(v, polarSpeed(id, wi, a, k) * Math.cos((180 - a) * Math.PI / 180) / Math.cos((180 - th) * Math.PI / 180));
      time += L.len / Math.max(0.2, v);
    }
    sum += G.total / time;
  }
  return sum / POLAR_WINDS.length;
}
/** A boat's rating on a course (time on time: corrected = elapsed x rating). The rowing race has none (1). */
export function ratingOf(id, courseId, up = null) {
  const C = COURSE_BY[courseId]; if (!C || C.kind === 'row') return 1;
  const k = upShare(up), v = courseSpeed(id, C, k), v0 = courseSpeed('sloop', C, 0);
  if (v && v0) return Math.round(v / v0 * 100) / 100;
  const T = TIERS[tierOf(id)], S = TIERS[0];   // no measured polar: fall back to the shipyard's speed figure
  return T && T.stats && S.stats ? Math.round(T.stats.speed / S.stats.speed * 100) / 100 : 1;
}

// ── tracks (ghosts) ──
/** A track: { dt, d: [x*2, z*2, heading*100, ...] } (half-metre and centiradian integers). */
export function sampleTrack(tr, t, out) {
  const d = tr.d, n = (d.length / 3) | 0; if (!n) return null;
  let f = t / tr.dt; if (f < 0) f = 0; const end = f >= n - 1;
  const i = end ? n - 2 : Math.floor(f), u = end ? 1 : f - i, j = Math.max(0, i) * 3, k = Math.min(n - 1, i + 1) * 3;
  out.x = (d[j] + (d[k] - d[j]) * u) / 2; out.z = (d[j + 1] + (d[k + 1] - d[j + 1]) * u) / 2;
  out.h = (d[j + 2] + wrapPi((d[k + 2] - d[j + 2]) / 100) * 100 * u) / 100;
  out.done = end;
  return out;
}
export function createRecorder(estS = 600) {
  const R = { dt: Math.max(REGATTA.sample.minDt, Math.ceil(estS / REGATTA.sample.maxN * 2) / 2), d: [], t: 0, next: 0 };
  R.add = (t, x, z, h) => {
    if (t + 1e-6 < R.next) return;
    if (R.d.length / 3 >= REGATTA.sample.maxN * 2) { const d = R.d, o = []; for (let i = 0; i < d.length; i += 6) o.push(d[i], d[i + 1], d[i + 2]); R.d = o; R.dt *= 2; }   // a long run: halve the samples
    R.d.push(Math.round(x * 2), Math.round(z * 2), Math.round(wrapPi(h) * 100)); R.next = (R.d.length / 3) * R.dt;
  };
  /** The finish: one more point at the next sample time, carried on at speed v (m/s) along heading h, so the run crosses the line. */
  R.end = (t, x, z, h, v) => { const k = Math.max(0, R.next - t); R.next = 0; const n = R.d.length / 3; R.add(n * R.dt, x + Math.sin(h) * v * k, z + Math.cos(h) * v * k, h); };
  R.track = () => ({ dt: R.dt, d: R.d.slice() });
  return R;
}

// ── the ghost skippers' helm (used to record their runs; tests/regatta/record-ghosts.mjs) ──
/** The autopilot rule (hold a true wind angle: rudder = 3 e - 1.5 yaw rate, as tests/yard/polars.mjs) plus the skipper's habit.
 *  me: memory object (kept between calls); b: { x, z, heading, twa, yawRate, speed }; tgt: [x, z]; leg: { from: [x, z], len };
 *  wind: { dir, speed }; t: s. Returns { rudder, reef } (reef: null = leave it). */
export function skipperHelm(sk, me, b, tgt, leg, wind, t, dt) {
  const H = sk.h || {}, beat = (H.beat || 46) * Math.PI / 180, gybeAt = (H.gybeAt || 0) * Math.PI / 180;
  if (me.tack == null) { me.tack = Math.sign(b.twa) || 1; me.lastTack = -99; me.irons = 0; me.bear = 0; me.windHi = 0; me.windLo = 0; }
  const hT = bearingTo(b.x, b.z, tgt[0], tgt[1]), twaT = twaOf(wind.dir, hT), A = Math.abs(twaT);
  // cross-track distance from the rhumb line of this leg
  const lx = tgt[0] - leg.from[0], lz = tgt[1] - leg.from[1], ll = Math.hypot(lx, lz) || 1;
  const xt = ((b.x - leg.from[0]) * lz - (b.z - leg.from[1]) * lx) / ll;
  const lane = (H.lane || 1) * Math.max(120, ll * 0.22) + (H.out || 0);
  // would the other tack (or gybe) at this angle take her back toward the rhumb line?
  const back = (ang) => { const h = headingFor(wind.dir, -me.tack * ang); return Math.sign(Math.sin(h) * lz - Math.cos(h) * lx) === -Math.sign(xt); };
  let want;
  if (A < beat + 0.02) {   // to windward: beat on the tack she is on; tack at the layline (Denzil earlier) or at the edge of the lane
    const early = (H.tackEarly || 2) * Math.PI / 180, other = -me.tack;
    const laid = Math.sign(twaT) === other && A >= beat - early;
    const edge = Math.abs(xt) > lane && back(beat);
    if ((laid || edge) && t - me.lastTack > (H.tackGap || 25)) { me.tack = other; me.lastTack = t; }
    want = me.tack * beat;
  } else if (gybeAt && A > gybeAt) {   // Kojo: broad reaches downwind, gybing between them at the edge of the lane
    if (Math.sign(me.tack) !== Math.sign(twaT) && t - me.lastTack < 1) me.tack = Math.sign(twaT) || 1;
    if (Math.abs(xt) > lane && back(gybeAt) && t - me.lastTack > 25) { me.tack = -me.tack; me.lastTack = t; }
    want = me.tack * gybeAt;
  } else { want = twaT; me.tack = Math.sign(twaT) || me.tack; }
  // in irons: bear away for a few seconds
  if (Math.abs(b.twa) < 0.45 && b.speed < 0.8) me.irons += dt; else me.irons = 0;
  if (me.irons > 4) { me.bear = 6; me.irons = 0; }
  if (me.bear > 0) { me.bear -= dt; want = (Math.sign(b.twa) || me.tack) * 1.3; }
  const e = wrapPi(b.twa - want);
  let reef = null;
  if (H.reefAbove) {   // Rosamund: reef at a sustained rise, shake out only in a settled spell
    me.windHi = wind.speed > H.reefAbove ? me.windHi + dt : 0; me.windLo = wind.speed < H.shakeBelow ? me.windLo + dt : 0;
    if (me.windHi > H.reefFor) reef = 1; else if (me.windLo > H.shakeFor) reef = 0;
  }
  return { rudder: clamp(3 * e - 1.5 * b.yawRate, -1, 1), reef };
}
/** The point a ghost skipper steers for at mark M (a gate from courseGeo), from where she is (x, z): first a point out on the
 *  outside of the mark short of its gate (wider for Celia), then a point past the gate the way round, so she crosses it. */
export function markAim(sk, M, x, z) {
  if (M.kind === 'land') return [M.x, M.z];
  const off = 26 + ((sk.h && sk.h.wide) || 0), rc = (x - M.x) * M.ray[0] + (z - M.z) * M.ray[1];
  const k = rc < off * 0.6 ? -30 : 35;
  return [M.x + M.ray[0] * off + M.dir[0] * k, M.z + M.ray[1] * off + M.dir[1] * k];
}

/** Clean co-op race state from a host (untrusted). */
export function cleanWire(w) {
  if (!w || typeof w !== 'object') return null;
  const c = COURSES.findIndex((C) => C.id === w.c); if (c < 0) return null;
  const num = (v, a, b, d = 0) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);
  return { c: COURSES[c].id, k: num(w.k, -400, 1e5), n: num(w.n, 0, 20) | 0, p: ['pre', 'racing', 'done'].includes(w.p) ? w.p : 'pre', o: !!w.o, pr: !!w.pr,
    e: num(w.e, 0, 1e5), f: num(w.f, 0, 1), id: num(w.id, 0, 1e9) | 0, x: !!w.x };
}
export function cleanSave(r) {
  const e = { v: 1, best: {}, won: {}, prizes: [], days: {}, beat: {} };
  if (!r || typeof r !== 'object' || r.v !== 1) return e;
  for (const k of Object.keys(e)) if (typeof r[k] !== typeof e[k] || Array.isArray(r[k]) !== Array.isArray(e[k]) || r[k] === null) r[k] = e[k];
  for (const [k, b] of Object.entries(r.best)) if (!COURSE_BY[k] || !b || !Number.isFinite(b.t)) delete r.best[k];
  r.prizes = r.prizes.filter((p) => p && typeof p.id === 'string');
  return r;
}

// ───────────────────────── The game side ─────────────────────────
const CSS = `
.twr-board{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.35);font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eaf7ff;
  padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.twr-panel{box-sizing:border-box;width:min(720px,100%);max-height:min(720px,100%);display:flex;flex-direction:column;background:rgba(8,30,46,.92);border-radius:10px;overflow:hidden}
.twr-head{display:flex;align-items:baseline;gap:12px;padding:12px 14px 8px;border-bottom:1px solid rgba(255,255,255,.08)}.twr-head b{font-size:17px;color:#ffd27a}.twr-head span{color:#a9cbe0}
.twr-body{padding:8px 14px 12px;overflow-y:auto;flex:1 1 auto;min-height:0}
.twr-c{border-radius:7px;background:rgba(255,255,255,.05);padding:8px 10px;margin:6px 0}.twr-c h3{margin:0 0 2px;font-size:14px;display:flex;gap:8px;align-items:center}
.twr-c h3 i{display:inline-block;width:12px;height:9px;border-radius:2px}.twr-q{color:#a9cbe0}.twr-c p{margin:2px 0}
.twr-row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.twr-btn{appearance:none;border:0;font:inherit;color:#eaf7ff;background:rgba(255,255,255,.09);border-radius:7px;padding:5px 10px;cursor:pointer}
.twr-btn:hover{background:rgba(255,255,255,.17)}.twr-btn.go{background:rgba(255,210,122,.25)}.twr-btn:disabled{opacity:.45;cursor:default}
.twr-foot{padding:8px 14px;border-top:1px solid rgba(255,255,255,.08);color:#a9cbe0;display:flex;gap:10px;align-items:center;justify-content:space-between}
.twr-t{width:100%;border-collapse:collapse;margin:4px 0}.twr-t td,.twr-t th{padding:2px 6px;text-align:left}.twr-t th{color:#a9cbe0;font-weight:500}.twr-t tr.me td{color:#ffd27a}
.twr-hud{position:fixed;right:max(16px,env(safe-area-inset-right));top:calc(120px + env(safe-area-inset-top,0px));z-index:9;pointer-events:none;background:rgba(8,30,46,.72);border-radius:10px;
  padding:8px 12px;font:12.5px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eaf7ff;min-width:220px;max-width:300px;display:none}
.twr-hud b{color:#ffd27a}.twr-hud .q{color:#a9cbe0}.twr-hud .big{font-size:18px;font-weight:600}.twr-flags{display:flex;gap:4px;margin:3px 0}.twr-flags i{width:16px;height:11px;border-radius:2px;display:inline-block;opacity:.18}
.twr-flags i.on{opacity:1}
.twr-sheet{position:fixed;left:50%;top:calc(90px + env(safe-area-inset-top,0px));transform:translateX(-50%);z-index:12;background:rgba(8,30,46,.9);border-radius:10px;padding:10px 14px;
  font:12.5px/1.45 system-ui,sans-serif;color:#eaf7ff;min-width:320px;max-width:min(560px,92vw);display:none}
.twr-sheet b{color:#ffd27a}.twr-sheet .q{color:#a9cbe0}
`;
const FLAG = { cls: null, P: 'linear-gradient(#2251a8,#2251a8) center/40% 40% no-repeat,#fff', X: 'linear-gradient(#2251a8,#2251a8) center/100% 22% no-repeat,linear-gradient(#2251a8,#2251a8) center/22% 100% no-repeat,#fff' };

export function createRegatta({ scene, state, boat, player = null, ocean = null, world = null, net = null, crew = null, town = null, yard = null, compass = null, sharedW = null } = {}) {
  const save = () => (state.g.regatta = cleanSave(state.g.regatta));
  const dayNow = () => state.g.day | 0, hourNow = () => (state.hour ? state.hour() : 12);
  const myTier = () => { const s = yard && yard.spec ? yard.spec() : null; return s ? s.tier | 0 : 0; };
  const myUp = () => { const s = yard && yard.spec ? yard.spec() : null; return (s && s.up) || {}; };
  const tierId = (t) => (TIERS[t] ? TIERS[t].id : 'sloop');
  const isGuest = () => !!net && net.mode === 'guest', isHost = () => !!net && net.mode === 'host';
  const nameOf = (peer) => { if (!net || !peer) return null; if (peer === net.selfPeer) return net.myName || 'You'; const p = (net.peers ? net.peers() : []).find((q) => q.peer === peer); return p ? p.name : null; };

  // ── DOM ──
  const style = document.createElement('style'); style.textContent = UI_SCALE_CSS + scalePx(CSS); document.head.appendChild(style);
  const hud = document.createElement('div'); hud.className = 'twr-hud'; hud.setAttribute('role', 'status'); document.body.appendChild(hud);
  const sheet = document.createElement('div'); sheet.className = 'twr-sheet'; document.body.appendChild(sheet);
  let boardEl = null, boardUp = false;
  const toast = (title, sub = '') => { if (state.emit) state.emit('message', sub ? `${title} ${sub}` : title); };

  // ── sound: the committee boat's horn ──
  function horn(long) {
    const c = audio && audio.ctx; if (!c || c.state !== 'running' || audio.muted || !audio.out) return;
    try {
      const at = c.currentTime + 0.01, dur = long ? 1.6 : 0.45, g = c.createGain(), f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 900; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.09, at + 0.05); g.gain.setValueAtTime(0.09, at + dur - 0.08); g.gain.linearRampToValueAtTime(0.0001, at + dur);
      for (const fr of [233, 236.5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.connect(f); o.start(at); o.stop(at + dur + 0.05); }
      f.connect(g); g.connect(audio.out);
    } catch (e) { /* sound is a nicety */ }
  }

  // ── 3D: marks, committee boat, flags, ghosts, the steward ──
  const group = new THREE.Group(); group.name = 'regatta'; scene.add(group); group.visible = false;
  const buoyGeo = (() => { const a = new THREE.CylinderGeometry(0.75, 0.95, 1.6, 10).translate(0, 0.5, 0), b = new THREE.ConeGeometry(0.75, 1.1, 10).translate(0, 1.85, 0), c = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 4).translate(0, 3.3, 0);
    const g = mergeGeos([a, b, c]); a.dispose(); b.dispose(); c.dispose(); return g; })();
  const buoyMat = makeToonMaterial({ color: 0xffffff });
  const MAXB = 8, buoys = new THREE.InstancedMesh(buoyGeo, buoyMat, MAXB); buoys.name = 'regatta-buoys'; buoys.count = 0; buoys.frustumCulled = false; group.add(buoys);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.55, depthWrite: false });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 26, 6).translate(0, 13, 0), beaconMat); beacon.name = 'regatta-next-mark'; beacon.visible = false; group.add(beacon);
  const committee = buildCommittee(); group.add(committee.group);
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xcfe8ff, transparent: true, opacity: REGATTA.ghostOpacity, depthWrite: false, side: THREE.DoubleSide });
  const MAXG = 4;
  const ghostHull = new THREE.InstancedMesh(ghostHullGeo(), ghostMat, MAXG); ghostHull.name = 'regatta-ghost-hulls'; ghostHull.count = 0; ghostHull.frustumCulled = false; group.add(ghostHull);
  const ghostSail = new THREE.InstancedMesh(ghostSailGeo(), ghostMat, MAXG); ghostSail.name = 'regatta-ghost-sails'; ghostSail.count = 0; ghostSail.frustumCulled = false; group.add(ghostSail);
  let steward = null;   // built when the landing course is picked (character.js, loaded on demand)
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0);
  const _g = { x: 0, z: 0, h: 0, done: false };

  // ── the race ──
  let R = null;            // { C, tr (tracker), practice, regattaDay, rec, ghosts: [{ sk, name, tier, track, t }], lastX, lastZ, offBoat, helm, wireId }
  let wireId = 0, guestWire = null, guestClockAt = 0;
  const S = { hudT: 0, hudKey: '', sheetT: 0, signal: -1, flagK: -1, guestDone: false, lastRaw: undefined };

  function ghostsFor(C, practice) {
    const out = [];
    for (const id of C.skippers) {
      const sk = SKIPPER_BY[id], g = GHOSTS && GHOSTS[C.id] && GHOSTS[C.id][id];
      if (!sk || !g || !g.d || !g.d.length) continue;
      out.push({ id, name: sk.name, boat: sk.boat, tier: tierOf(sk.boat), track: g, t: g.t, rat: ratingOf(sk.boat, C.id, null) });
    }
    const mine = save().best[C.id];
    if (mine && mine.track && mine.track.d && mine.track.d.length) out.push({ id: 'me', name: 'Your best', boat: tierId(mine.tier), tier: mine.tier, track: mine.track, t: mine.t, rat: mine.rat || 1 });
    void practice;
    return out.slice(0, MAXG);
  }

  function enter(id, opts = {}) {
    const C = COURSE_BY[id]; if (!C) return { ok: false, text: 'There is no course by that name.' };
    if (isGuest()) { if (net && net.request) net.request('rg', { c: id }); return { ok: true, text: `You asked the skipper to race the ${C.name}.` }; }
    const rd = isRegattaDay(dayNow());
    let practice = opts.practice != null ? !!opts.practice : !rd;
    if (!practice) {
      const h = hourNow();
      if (!rd) practice = true;
      else if (h > C.hour + REGATTA.lateH) return { ok: false, text: `The ${C.name} started at ${hhmm(C.hour)}. Late starters are taken until ${hhmm(C.hour + REGATTA.lateH)}.` };
      else if ((save().days[dayNow()] || []).includes(C.id)) return { ok: false, text: `You have already raced the ${C.name} today.` };
    }
    if (C.kind === 'row' && !boat.oars) return { ok: false, text: 'This boat has no oars, so she cannot race the pull.' };
    R = { C, tr: createTracker(C, { practice }), practice, regattaDay: !practice, waiting: true, rec: null, ghosts: ghostsFor(C, practice), lastX: boat.position.x, lastZ: boat.position.z,
      offBoat: 0, far: 0, helm: null, helmT: 0, sailUp: 0, dq: null, id: ++wireId, tier: myTier(), up: { ...myUp() }, landT: -1 };
    R.rat = ratingOf(tierId(R.tier), C.id, R.up);
    S.signal = -1;
    const who = C.before[Math.floor(Math.random() * C.before.length)], L = LINES.before[who];
    toast(`${C.name}: sail to the start line off the harbour mouth.`, L ? `${L[0]}: "${L[1]}"` : '');
    build(C);
    return { ok: true, text: `Entered the ${C.name}${practice ? ' (practice)' : ''}.` };
  }
  function retire(text = 'You retired from the race.') { if (!R) return; toast(text); R = null; S.hudKey = ''; teardown(); }

  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (!req || req.k !== 'rg' || !isHost()) return;
    const id = (req.args && req.args.c) || req.c;
    if (R && !R.tr.finished) return;
    const r = enter(String(id || '')); if (r.ok) toast(`${nameOf(peer) || 'A friend'} picked the ${COURSE_BY[id] ? COURSE_BY[id].name : 'race'}.`);
  });

  // ── visuals ──
  function build(C) {
    const G = courseGeo(C); group.visible = true;
    let i = 0;
    const put = (x, z, col, scale = 1) => { if (i >= MAXB) return; _p.set(x, 0, z); _s.setScalar(scale); _m.compose(_p, _q.identity(), _s); buoys.setMatrixAt(i, _m); buoys.setColorAt(i, _c.set(col)); i++; };
    for (const M of G.marks) if (M.kind !== 'land') put(M.x, M.z, C.kind === 'row' ? '#f2f2ea' : '#ff7a1f');
    put(G.start.b[0], G.start.b[1], '#ffd23c', 0.9);
    if (C.finish !== C.start) put(G.finish.b[0], G.finish.b[1], '#ffd23c', 0.9);
    buoys.count = i; buoys.instanceMatrix.needsUpdate = true; if (buoys.instanceColor) buoys.instanceColor.needsUpdate = true;
    committee.place(G.start.a[0], G.start.a[1], bearingTo(G.start.a[0], G.start.a[1], G.start.b[0], G.start.b[1]), C.cls);
    const land = G.marks.find((M) => M.kind === 'land');
    if (land && !steward) import('./character.js').then((m) => {
      if (steward || !R || R.C !== C) return;
      const rig = m.buildCharacter({ palette: 'islander', hat: 'hat' }); rig.root.name = 'regatta-steward'; rig.root.position.set(land.x, 0, land.z);
      rig.root.rotation.y = bearingTo(land.x, land.z, C._geo.marks[0].x, C._geo.marks[0].z);   // facing the boats coming in
      rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      steward = { rig, root: rig.root, anim: m.createAnimator(rig), S: { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 } }; group.add(rig.root);
    }).catch(() => {});
    if (steward) steward.root.visible = !!land;
  }
  function teardown() { group.visible = false; if (cSea) cSea.on = false; buoys.count = 0; ghostHull.count = 0; ghostSail.count = 0; beacon.visible = false; if (steward) { group.remove(steward.root); steward.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); steward = null; } }
  function bob(t) {
    if (!R || !ocean || !ocean.heightAt) return;
    let i = 0;
    for (; i < buoys.count; i++) {   // (marks on the land have no buoy) each lies on the water, a little behind it, and leans with the wind
      buoys.getMatrixAt(i, _m); _p.setFromMatrixPosition(_m); _s.setFromMatrixScale(_m); floatOn(_fl, ocean, t, _p.x, _p.z, 0, MARK_FLOAT); _m.compose(_p, _fl.quaternion, _s); buoys.setMatrixAt(i, _m);
    }
    buoys.instanceMatrix.needsUpdate = true;
    { const g = committee.group, q = cRide.step(rideDt, ocean, t, g.position.x, g.position.z, g.rotation.y, 0); committee.bob(q.y, q.pitch, q.roll); committee.build(); committee.light(SHARED.night.value); if (ocean.hulls && !cSea) { cSea = ocean.hulls.add({ object: g, profile: craftProfile('launch') }); cSea.solid = false; } if (cSea) cSea.on = true; }   // at anchor on the swell (boatride.js)
    if (steward) {
      const p = steward.root.position; if (world) p.y = world.walkHeight ? world.walkHeight(p.x, p.z) : world.groundAt(p.x, p.z);
      if (player && Math.hypot(player.position.x - p.x, player.position.z - p.z) < 120) steward.anim.update(1 / 30, t, steward.S);   // idle, only when someone is near
    }
  }
  const _fl = { position: _p, quaternion: _q }, MARK_FLOAT = { half: 0.9, beam: 0.9, sink: 0.35, share: 0.7, lag: 0.15, wind: 0.09 };
  let cSea = null;   // the sea parts round her (she is solid through cSolid)
  let rideDt = 0; const cRide = createRide('dinghy', 3.5, 1.2), _ge = new THREE.Euler();
  const cSolid = [{ id: 'committee', name: '', x: 0, z: 0, h: 0, z0: -3.5, z1: 3.5, half: craftSize('launch').half }];   // the committee boat is solid while she lies there (damage.js addSolidSource)
  function drawGhosts(rt, t) {
    if (!R) { ghostHull.count = 0; ghostSail.count = 0; return; }
    let n = 0;
    for (const g of R.ghosts) {
      if (!sampleTrack(g.track, Math.max(0, rt), _g)) continue;
      const L = (TIERS[g.tier] && TIERS[g.tier].lengthM) || 7;
      // she sails: up and down the seas at her own pace, leaning to the wind (boatride.js)
      const k = g._ride || (g._ride = createRide((TIERS[g.tier] || TIERS[0]).id, L / 2, L * 0.17)), W = ocean && ocean.wind, far = g._x == null || Math.hypot(_g.x - g._x, _g.z - g._z) > 40;
      const v = far || !(rideDt > 0) ? g._v || 0 : (g._v || 0) + (Math.hypot(_g.x - g._x, _g.z - g._z) / rideDt - (g._v || 0)) * Math.min(1, rideDt * 2); if (far) k.reset(); g._x = _g.x; g._z = _g.z; g._v = v;
      let a = W ? W.dir + Math.PI - _g.h : 0; a -= Math.PI * 2 * Math.round(a / (Math.PI * 2));
      const q = k.step(rideDt, ocean, t, _g.x, _g.z, _g.h, W && R.C.kind !== 'row' ? leanOf(a, W.speed, v) : 0);
      _p.set(_g.x, q.y, _g.z); _q.setFromEuler(_ge.set(-q.pitch, _g.h, q.roll, 'YXZ')); _s.set(L / 7, L / 7, L / 7); _m.compose(_p, _q, _s);
      ghostHull.setMatrixAt(n, _m); ghostSail.setMatrixAt(n, _m); n++;
    }
    ghostHull.count = n; ghostSail.count = n; ghostHull.instanceMatrix.needsUpdate = true; ghostSail.instanceMatrix.needsUpdate = true;
  }

  // ── the race board (E beside the harbour office) ──
  let boardSpot = null, unBoard = null;
  function placeBoard() {
    const L = town && town.layout; if (!L || !L.B || !L.B.office || boardSpot) return;
    const f = L.B.office.front, ry = L.B.office.ry || 0;
    boardSpot = { x: f.x + Math.cos(ry) * REGATTA.board.side, z: f.z - Math.sin(ry) * REGATTA.board.side };
    unBoard = state.addInteractable({ id: 'regatta-board', x: boardSpot.x, z: boardSpot.z, r: REGATTA.board.r, label: 'E race board: buoy courses and best times', use: () => open() });
  }
  let landUn = null;
  function placeLanding() {
    if (landUn || !R) return;
    const M = R.C._geo.marks.find((m) => m.kind === 'land'); if (!M) return;
    landUn = state.addInteractable({ id: 'regatta-steward', x: M.x, z: M.z, r: REGATTA.landR, label: 'E take a coconut from the steward',
      enabled: () => !!R && R.tr.crossed && R.tr.next < R.C._geo.marks.length && R.C._geo.marks[R.tr.next].kind === 'land', use: () => takeCoconut() });
  }
  function dropLanding() { if (landUn) { landUn(); landUn = null; } }
  function takeCoconut() {
    if (!R || !R.tr.land()) return;
    try { const c = cleanCook(state.g.cook); state.g.cook = c; c.pantry.coconut = (c.pantry.coconut | 0) + 1; } catch (e) { /* the coconut is a token */ }
    toast('The steward hands you a coconut.', 'Back to your boat and on to the finish off Gullhaven.');
  }

  function open() {
    if (boardEl) return;
    boardUp = true; pauseHold(state, 'regatta-board', () => boardUp);
    boardEl = document.createElement('div'); boardEl.className = 'twr-board';
    boardEl.innerHTML = boardHtml(); document.body.appendChild(boardEl);
    boardEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) { if (e.target === boardEl) close(); return; }
      const a = b.dataset.a, id = b.dataset.c;
      if (a === 'close') return close();
      if (a === 'retire') { retire(); refresh(); return; }
      if (a === 'enter' || a === 'practice') { const r = enter(id, { practice: a === 'practice' }); toast(r.text); if (r.ok) close(); else refresh(); }
    });
  }
  function refresh() { if (boardEl) boardEl.innerHTML = boardHtml(); }
  function close() { if (!boardEl) return; boardEl.remove(); boardEl = null; boardUp = false; pauseRelease(state, 'regatta-board'); }
  window.addEventListener('keydown', (e) => { if (boardEl && (e.code === 'Escape' || isAction(e, 'interact'))) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);

  function friendsBest(cid) {
    const out = [];
    if (net && net.peers) for (const p of net.peers()) { const b = p.p && p.p.rgb && p.p.rgb[cid]; if (Array.isArray(b) && Number.isFinite(+b[0])) out.push(`${esc(String(p.name || 'A friend').slice(0, 16))} ${fmtTime(+b[0])}${b[1] ? ' at the helm' : ''}`); }
    return out;
  }
  function boardHtml() {
    const d = dayNow(), rd = isRegattaDay(d), nd = nextRegattaDay(d + (rd ? 1 : 0)), h = hourNow(), sv = save(), t = myTier();
    const head = `<div class="twr-head"><b>Gullhaven race board</b><span>${rd ? 'Regatta day today.' : `Next regatta day: day ${nd}. Any other day you can race the courses for practice.`}</span></div>`;
    let body = '';
    if (R) body += `<div class="twr-c"><h3>You are entered in the ${esc(R.C.name)}${R.practice ? ' (practice)' : ''}</h3><div class="twr-row"><button class="twr-btn" data-a="retire">Retire</button></div></div>`;
    for (const C of COURSES) {
      const b = sv.best[C.id], rat = ratingOf(tierId(t), C.id, myUp()), g = courseGeo(C), fr = friendsBest(C.id);
      const ghosts = C.skippers.map((s) => SKIPPER_BY[s]).filter(Boolean).map((s) => `${esc(s.name)} (${esc(TIERS[tierOf(s.boat)] ? TIERS[tierOf(s.boat)].name.toLowerCase() : s.boat)})`).join(', ');
      const late = rd && h > C.hour + REGATTA.lateH, done = rd && (sv.days[d] || []).includes(C.id);
      body += `<div class="twr-c"><h3><i style="background:${C.cls}"></i>${esc(C.name)} <span class="twr-q">${(g.total / 1000).toFixed(1)} km${rd ? `, starts ${hhmm(C.hour)}` : ''}</span></h3>
        <p>${esc(C.about)}</p><p class="twr-q">${esc(C.wind)} ${esc(C.favours)}</p>
        <p class="twr-q">Marks: ${g.marks.map((M) => M.kind === 'land' ? esc(M.name) : `${esc(M.name)} to ${M.side}`).join(', ')}.</p>
        <p class="twr-q">${C.kind === 'row' ? 'Elapsed time only, no handicap.' : `Your boat's rating here: ${rat.toFixed(2)}.`}${ghosts ? ` Ghost boats: ${ghosts}.` : ''}</p>
        <p>${b ? `Your best: ${fmtTime(b.t)} elapsed${C.kind === 'row' ? '' : `, ${fmtTime(b.corr)} corrected`}, in the ${esc((TIERS[b.tier] || TIERS[0]).name.toLowerCase())}${b.helm ? `, ${esc(b.helm)} at the helm` : ''}.` : 'No time set yet.'}${fr.length ? ` <span class="twr-q">Friends: ${fr.join(', ')}.</span>` : ''}</p>
        <div class="twr-row">${rd ? `<button class="twr-btn go" data-a="enter" data-c="${C.id}" ${late || done ? 'disabled' : ''}>${done ? 'Raced today' : late ? 'Started' : 'Enter the race'}</button>` : ''}<button class="twr-btn" data-a="practice" data-c="${C.id}">Practice run</button></div></div>`;
    }
    body += `<div class="twr-c"><h3>The start and the rules</h3><p class="twr-q">5:00 class flag up, one short. 4:00 blue-and-white P flag up, one short. 1:00 P flag down, one long. 0:00 class flag down, one short. A practice start begins at 1:00.</p>${RULES.map((r, i) => `<p>${i + 1}. ${esc(r)}</p>`).join('')}
      <p class="twr-q">Race times are the committee's watch, not the time of day. Corrected time is elapsed time times the boat's rating; the lowest wins.</p></div>`;
    if (rd) body += `<div class="twr-c"><h3>Regatta day</h3>${PROGRAMME.map((p) => `<p><b>${hhmm(p.h)}</b> ${esc(p.text)}</p>`).join('')}</div>`;
    if (sv.prizes.length) body += `<div class="twr-c"><h3>Your prizes</h3>${sv.prizes.map((p) => `<p>${esc(PRIZE_NAMES[p.id] || p.id)}, ${esc((COURSE_BY[p.course] || {}).name || '')}, day ${p.day}</p>`).join('')}</div>`;
    return `<div class="twr-panel">${head}<div class="twr-body">${body}</div><div class="twr-foot"><span>Esc or E closes the board.</span><button class="twr-btn" data-a="close">Close</button></div></div>`;
  }

  // ── results ──
  function results(C, el, corr, tier, rat) {
    const rows = [{ name: 'You', boat: (TIERS[tier] || TIERS[0]).name, el, rat, corr, me: true }];
    if (R) for (const g of R.ghosts) if (g.id !== 'me') rows.push({ name: g.name, boat: (TIERS[g.tier] || TIERS[0]).name, el: g.t, rat: g.rat, corr: C.kind === 'row' ? g.t : g.t * g.rat });
    rows.sort((a, b) => a.corr - b.corr);
    return rows;
  }
  function showSheet(C, rows, lines) {
    const row = (r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.boat)}</td><td>${fmtTime(r.el)}</td>${C.kind === 'row' ? '' : `<td>${r.rat.toFixed(2)}</td><td>${fmtTime(r.corr)}</td>`}</tr>`;
    sheet.innerHTML = `<b>${esc(C.name)}: results</b><table class="twr-t"><tr><th></th><th>Skipper</th><th>Boat</th><th>Elapsed</th>${C.kind === 'row' ? '' : '<th>Rating</th><th>Corrected</th>'}</tr>${rows.map(row).join('')}</table>${lines.map((l) => `<div class="q">${esc(l)}</div>`).join('')}`;
    sheet.style.display = 'block'; S.sheetT = 14;
  }
  function finish() {
    const C = R.C, el = R.tr.elapsed, tier = R.tier, rat = C.kind === 'row' ? 1 : R.rat, corr = el * rat;
    const rows = results(C, el, corr, tier, rat), won = rows[0] && rows[0].me, sv = save(), d = dayNow();
    const helm = net && net.mode !== 'solo' ? nameOf(R.helm) : null;
    const lines = [];
    if (R.dq) lines.push(R.dq);
    else {
      const prev = sv.best[C.id];
      if (!prev || el < prev.t) {
        sv.best[C.id] = { t: Math.round(el * 10) / 10, corr: Math.round(corr * 10) / 10, tier, rat, day: d, helm: helm || null, track: R.rec ? R.rec.track() : null };
        lines.push(prev ? `A new best on this course, ${fmtTime(prev.t - el)} faster than before. Your best run sails as a ghost next time.` : 'Your first time on this course. Your run sails as a ghost next time.');
      }
      if (R.regattaDay) {
        (sv.days[d] = sv.days[d] || []).push(C.id);
        if (won) {
          const P = REGATTA.prize[C.id]; state.addMoney && state.addMoney(P.coins); sv.won[C.id] = (sv.won[C.id] | 0) + 1;
          if (P.item) sv.prizes.push({ id: P.item, course: C.id, day: d });
          lines.push(`You won on ${C.kind === 'row' ? 'elapsed' : 'corrected'} time: ${P.coins} coins and ${P.name}.`);
        } else lines.push(`${rows[0].name} won on ${C.kind === 'row' ? 'elapsed' : 'corrected'} time.`);
      } else {
        for (const g of R.ghosts) if (g.id !== 'me' && corr < (C.kind === 'row' ? g.t : g.t * g.rat)) {
          const k = `${C.id}:${g.id}`; if (!sv.beat[k]) { sv.beat[k] = d; state.addMoney && state.addMoney(REGATTA.practiceFirstBeat); lines.push(`You beat ${g.name}'s ghost for the first time: ${REGATTA.practiceFirstBeat} coins from the harbour office.`); }
        }
      }
      if (net && net.setPresence) publishBests();
    }
    const L = LINES.after[Math.floor(Math.random() * LINES.after.length)];
    lines.push(`${LINES.after[0][0]}: "${LINES.after[0][1]}"`); if (L !== LINES.after[0]) lines.push(`${L[0]}: "${L[1]}"`);
    state.emit && state.emit('regatta-finish', { course: C.id, kind: C.kind, el, won: !!won, dq: !!R.dq, regattaDay: !!R.regattaDay, rows });   // achievements.js
    showSheet(C, rows, lines);
    toast(`Finished the ${C.name} in ${fmtTime(el)}.`, won ? 'First on corrected time.' : '');
    if (state.save) state.save();
    R.done = true;
  }
  function publishBests() {
    const sv = save(), o = {};
    for (const [k, b] of Object.entries(sv.best)) o[k] = [Math.round(b.t), b.helm ? 1 : 0];
    net.setPresence({ rgb: o });
  }

  // ── HUD ──
  function signalState(clock, practice) {
    const F = REGATTA.seq.full;
    if (clock >= 0) return { cls: false, P: false };
    if (practice) return { cls: true, P: false };
    return { cls: clock >= -F[0], P: clock >= -F[1] && clock < -F[2] };
  }
  function drawHud(force) {
    const v = view(); if (!v) { if (hud.style.display !== 'none') hud.style.display = 'none'; S.hudKey = ''; return; }
    const { C, clock, next, elapsed, ocs, touched, phase, practice, dist, waiting } = v;
    const G = C._geo, sig = signalState(clock, practice);
    let main, sub = '';
    if (waiting) { main = `Sail to the start line`; sub = `${Math.round(dist)} m away. The sequence begins within ${REGATTA.approach} m.`; }
    else if (clock < 0) { main = `Gun in ${fmtTime(-clock + 0.999)}`; sub = 'Cross the line between the orange flag and the outer buoy after the gun.'; }
    else if (phase === 'done') { main = `Finished in ${fmtTime(elapsed)}`; }
    else if (ocs) { main = 'Over the line at the gun'; sub = 'X flag: go fully back behind the line and start again.'; }
    else if (!v.crossed) { main = `Start: ${fmtTime(elapsed)}`; sub = 'Cross the start line going out.'; }
    else if (next < G.marks.length) { const M = G.marks[next]; main = `Elapsed ${fmtTime(elapsed)}`; sub = M.kind === 'land' ? `Land at ${M.name.toLowerCase()} and take a coconut from the steward (E), ${Math.round(dist)} m.` : `Next: ${M.name}, leave it to ${M.side}, ${Math.round(dist)} m.`; }
    else { main = `Elapsed ${fmtTime(elapsed)}`; sub = `Finish: cross the line off Gullhaven, ${Math.round(dist)} m.`; }
    const pen = touched ? '<div><b>You touched the mark.</b> Make one turn that includes a tack and a gybe.</div>' : '';
    let gh = '';
    if (R && !waiting && clock >= 0 && R.ghosts.length && phase !== 'done') {
      const bx = boat.position.x, bz = boat.position.z, parts = [];
      for (const g of R.ghosts) { if (!sampleTrack(g.track, clock, _g)) continue; const dd = Math.hypot(_g.x - bx, _g.z - bz); parts.push(`${esc(g.name)} ${_g.done ? 'finished' : `${Math.round(dd)} m off`}`); }
      gh = parts.length ? `<div class="q">${parts.join(' · ')}</div>` : '';
    }
    const key = `${C.id}|${main}|${sub}|${sig.cls}|${sig.P}|${ocs}|${pen}|${gh}`;
    if (!force && key === S.hudKey) return; S.hudKey = key;
    hud.innerHTML = `<div><b>${esc(C.name)}</b> <span class="q">${practice ? 'practice' : 'regatta day'}</span></div>
      <div class="twr-flags"><i style="background:${C.cls}" class="${sig.cls ? 'on' : ''}" title="Class flag"></i><i style="background:${FLAG.P}" class="${sig.P ? 'on' : ''}" title="P flag"></i><i style="background:${FLAG.X}" class="${ocs ? 'on' : ''}" title="X flag"></i></div>
      <div class="big">${esc(main)}</div>${sub ? `<div class="q">${esc(sub)}</div>` : ''}${pen}${gh}`;
    if (hud.style.display !== 'block') hud.style.display = 'block';
  }
  const VW = { C: null, clock: 0, next: 0, elapsed: 0, ocs: false, touched: false, phase: 'pre', practice: true, dist: 0, waiting: false, crossed: false };   // reused: view() runs every frame
  function fillView(C, clock, next, elapsed, ocs, touched, phase, practice, dist, waiting, crossed) {
    VW.C = C; VW.clock = clock; VW.next = next; VW.elapsed = elapsed; VW.ocs = ocs; VW.touched = touched; VW.phase = phase; VW.practice = practice; VW.dist = dist; VW.waiting = waiting; VW.crossed = crossed; return VW;
  }
  /** What the HUD shows: the race here (host or solo) or the host's (guest). */
  function view() {
    if (R) {
      const T = R.tr, G = R.C._geo, bx = boat.position.x, bz = boat.position.z;
      let dist = 0;
      if (R.waiting || !T.crossed) dist = Math.hypot(G.start.mid[0] - bx, G.start.mid[1] - bz);
      else if (T.next < G.marks.length) dist = Math.hypot(G.marks[T.next].x - bx, G.marks[T.next].z - bz);
      else dist = Math.hypot(G.finish.mid[0] - bx, G.finish.mid[1] - bz);
      return fillView(R.C, T.clock, T.next, T.elapsed, T.ocs, T.touched, T.phase, R.practice, dist, R.waiting, !!T.crossed);
    }
    if (guestWire && isGuest()) {
      const C = COURSE_BY[guestWire.c]; courseGeo(C); const G = C._geo, bx = boat.position.x, bz = boat.position.z;
      const n = guestWire.n, M = n < G.marks.length ? G.marks[n] : null, tx = M ? M.x : G.finish.mid[0], tz = M ? M.z : G.finish.mid[1];
      return fillView(C, guestWire.k, n, guestWire.e, guestWire.o, guestWire.x, guestWire.p, guestWire.pr, Math.hypot(tx - bx, tz - bz), guestWire.k <= -400, !!guestWire.f);
    }
    return null;
  }

  // compass: the next mark (or the line)
  const cmpOut = [{ id: 'regatta-next', name: '', x: 0, z: 0, color: '#ffd27a', range: 12000 }], cmpNone = [];
  if (compass && compass.addMarkers) compass.addMarkers(() => {
    const v = view(); if (!v || v.phase === 'done') return cmpNone;
    const G = v.C._geo, o = cmpOut[0];
    if (v.waiting || !v.crossed || v.ocs) { o.name = 'Start line'; o.x = G.start.mid[0]; o.z = G.start.mid[1]; }
    else if (v.next < G.marks.length) { const M = G.marks[v.next]; o.name = M.name; o.x = M.x; o.z = M.z; }
    else { o.name = 'Finish'; o.x = G.finish.mid[0]; o.z = G.finish.mid[1]; }
    return cmpOut;
  });

  // ── per frame ──
  function onBoard() { if (!player) return true; const m = player.mode; return m === 'helm' || m === 'crew'; }
  function signals(clock, practice) {
    const F = REGATTA.seq.full, marks = practice ? [[-F[2], true], [0, false]] : [[-F[0], false], [-F[1], false], [-F[2], true], [0, false]];
    for (let i = 0; i < marks.length; i++) if (clock >= marks[i][0] && S.signal < i) { S.signal = i; horn(marks[i][1]); }
  }
  function update(dt, t) {
    if (ocean && ocean.force) ocean.force.hush = !!(R || guestWire);   // a race is held at slack water: every start, and every ghost, meets the same sea
    rideDt = Math.min(0.1, Math.max(0, dt || 0));
    if (!boardSpot) placeBoard();
    if (S.sheetT > 0) { S.sheetT -= dt; if (S.sheetT <= 0) sheet.style.display = 'none'; }
    if (isGuest()) {
      const raw = net.hostPresence && net.hostPresence()?.w?.rg;   // parsed only when a new presence has come in
      const w = raw === S.lastRaw ? guestWire : cleanWire(raw); S.lastRaw = raw;
      if (w && (!guestWire || w.id !== guestWire.id)) { const C = COURSE_BY[w.c]; build(C); R = null; guestWire = w; guestClockAt = w.k; S.signal = w.k < 0 ? -1 : 99; }
      else if (w) { guestWire = w; }
      else if (guestWire) { guestWire = null; teardown(); }
      if (guestWire) {
        guestClockAt += dt; if (Math.abs(guestClockAt - guestWire.k) > 1.5) guestClockAt = guestWire.k;
        if (guestWire.k > -400) signals(guestWire.k, guestWire.pr);
        if (guestWire.p === 'done' && !S.guestDone) { S.guestDone = true; guestFinish(guestWire); }
        if (guestWire.p !== 'done') S.guestDone = false;
        bob(t); beaconAt(guestWire); flagsNow();
      }
      S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 1 / REGATTA.hudHz; drawHud(false); }
      return;
    }
    if (!R) { if (sharedW && sharedW.rg) sharedW.rg = null; S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 1 / REGATTA.hudHz; drawHud(false); } return; }
    const T = R.tr, G = R.C._geo, x = boat.position.x, z = boat.position.z;
    if (R.done) { // keep the marks up until we sail away, then clear
      if (Math.hypot(x - G.start.mid[0], z - G.start.mid[1]) > REGATTA.approach * 3 || S.sheetT <= 0) { R = null; teardown(); }
      if (sharedW) sharedW.rg = R ? wireOf() : null;
      S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 1 / REGATTA.hudHz; drawHud(false); }
      return;
    }
    if (R.waiting) {
      const d = Math.hypot(x - G.start.mid[0], z - G.start.mid[1]);
      const hourOk = R.practice || hourNow() >= R.C.hour;
      if (d < REGATTA.approach && hourOk) { R.waiting = false; S.signal = -1; toast(R.practice ? 'Practice start: one minute to the gun.' : 'The start sequence has begun: five minutes to the gun.'); }
    } else {
      const was = T.clock, ev0 = T.tick(dt);
      signals(T.clock, R.practice);
      if (ev0 === 'gun') {
        const r = T.gun(x, z);
        if (r === 'ocs') { horn(false); toast('Over the line at the gun.', 'The X flag is up: go fully back behind the line and start again.'); }
        R.rec = createRecorder(R.C._geo.total / 4);
      }
      void was;
      if (T.clock >= 0 && R.rec) R.rec.add(T.clock, x, z, boat.heading);
      const ev = T.update(R.lastX, R.lastZ, x, z, boat.heading);
      if (ev === 'cleared') toast('Back behind the line.', 'Now cross it going out.');
      else if (ev === 'start') toast('Started.', R.C._geo.marks[0] ? `First: ${R.C._geo.marks[0].name}, leave it to ${R.C._geo.marks[0].side}.` : '');
      else if (ev === 'mark') { const M = G.marks[T.next]; toast(`Rounded the ${G.marks[T.next - 1].name.toLowerCase()}.`, M ? (M.kind === 'land' ? 'Now land at the marked beach.' : `Next: ${M.name}, leave it to ${M.side}.`) : 'Now the finish off Gullhaven.'); }
      else if (ev === 'touch') toast('You touched the mark.', `Make one turn that includes a tack and a gybe, or the committee adds ${REGATTA.penaltyAdd / 60} minutes.`);
      else if (ev === 'penaltyDone') toast('Penalty turn done.');
      else if (ev === 'finish') { if (R.rec) R.rec.end(T.clock, x, z, boat.heading, Math.max(1, boat.speed || 0)); horn(false); finish(); }
      // who is at the helm (co-op: the time is theirs)
      R.helmT -= dt;
      if (R.helmT <= 0 && crew && crew.seatOf && net && net.mode === 'host') {   // once a second
        R.helmT = 1;
        if (crew.seatOf(net.selfPeer) === 'helm') R.helm = net.selfPeer; else if (net.peers) for (const q of net.peers()) if (crew.seatOf(q.peer) === 'helm') { R.helm = q.peer; break; }
      }
      // the pull is rowed: sails up for more than a few seconds after the start and the time does not count
      if (R.C.kind === 'row' && T.crossed && !R.dq) { R.sailUp = boat.oars && boat.oars.out ? 0 : R.sailUp + dt; if (R.sailUp > 5) { R.dq = 'You set sail during the pull, so the committee cannot count your time.'; toast(R.dq); } }
      // abandon: off the boat too long (the landing course lets you go ashore) or far from the course
      const landing = R.C._geo.marks.some((M) => M.kind === 'land');
      R.offBoat = onBoard() || landing ? 0 : R.offBoat + dt;
      if (R.offBoat > REGATTA.retire.offBoat) { retire('You left the boat for too long, so the race was abandoned.'); return; }
      R.far += dt; if (R.far > 2) { R.far = 0; if (distToCourse(G, x, z) > REGATTA.retire.far) { retire('You sailed far off the course, so the race was abandoned.'); return; } }
      if (landing) placeLanding();
    }
    R.lastX = x; R.lastZ = z;
    if (sharedW) sharedW.rg = R ? wireOf() : null;
    if (R) { bob(t); drawGhosts(R.waiting ? -1 : T.clock, t); beaconAt(null); }
    S.hudT -= dt; if (S.hudT <= 0) { S.hudT = 1 / REGATTA.hudHz; drawHud(false); }
    flagsNow();
  }
  function flagsNow() {
    const v = view(); if (!v) return;
    const sig = v.waiting ? { cls: false, P: false } : signalState(v.clock, v.practice), X = !!v.ocs, k = (sig.cls ? 1 : 0) + (sig.P ? 2 : 0) + (X ? 4 : 0);
    if (k !== S.flagK) { S.flagK = k; committee.set({ cls: sig.cls, P: sig.P, X }); }
  }
  function beaconAt(w) {
    const v = view(); if (!v || v.phase === 'done') { beacon.visible = false; return; }
    const G = v.C._geo; let px, pz;
    if (v.waiting || !v.crossed || v.ocs) { px = G.start.b[0]; pz = G.start.b[1]; }
    else if (v.next < G.marks.length) { px = G.marks[v.next].x; pz = G.marks[v.next].z; }
    else { px = G.finish.b[0]; pz = G.finish.b[1]; }
    beacon.position.set(px, 0, pz); beacon.visible = true; void w;
  }
  const WIRE = { c: '', k: 0, n: 0, p: 'pre', o: false, pr: true, e: 0, f: 0, id: 0, x: false };   // reused: the host fills it every frame
  function wireOf() {
    const T = R.tr; WIRE.c = R.C.id; WIRE.k = R.waiting ? -400 : Math.round(T.clock * 10) / 10; WIRE.n = T.next; WIRE.p = R.done ? 'done' : T.phase; WIRE.o = T.ocs; WIRE.pr = R.practice;
    WIRE.e = Math.round(T.elapsed * 10) / 10; WIRE.f = T.crossed ? 1 : 0; WIRE.id = R.id; WIRE.x = T.touched; return WIRE;
  }
  function guestFinish(w) {
    const C = COURSE_BY[w.c], sv = save(), el = w.e, tier = myTier(), rat = ratingOf(tierId(tier), C.id, myUp()), corr = el * (C.kind === 'row' ? 1 : rat);
    const prev = sv.best[C.id], lines = [];
    if (!prev || el < prev.t) { sv.best[C.id] = { t: el, corr, tier, rat, day: dayNow(), helm: null, track: null }; lines.push('A new best for you on this course, as crew.'); }
    lines.push(`${LINES.after[0][0]}: "${LINES.after[0][1]}"`);
    const ghostsNow = ghostsFor(C, w.pr), rows = [{ name: 'Your boat', boat: (TIERS[tier] || TIERS[0]).name, el, rat, corr, me: true }];
    for (const g of ghostsNow) if (g.id !== 'me') rows.push({ name: g.name, boat: (TIERS[g.tier] || TIERS[0]).name, el: g.t, rat: g.rat, corr: C.kind === 'row' ? g.t : g.t * g.rat });
    rows.sort((a, b) => a.corr - b.corr);
    if (!w.pr && rows[0].me) { const P = REGATTA.prize[C.id], d = dayNow(); if (!(sv.days[d] || []).includes(C.id)) { (sv.days[d] = sv.days[d] || []).push(C.id); state.addMoney && state.addMoney(P.coins); if (P.item) sv.prizes.push({ id: P.item, course: C.id, day: d }); lines.unshift(`Your crew won: ${P.coins} coins and ${P.name}.`); } }
    state.emit && state.emit('regatta-finish', { course: C.id, kind: C.kind, el, won: !!(rows[0] && rows[0].me), dq: false, regattaDay: !w.pr, rows });   // achievements.js
    showSheet(C, rows, lines); if (net && net.setPresence) publishBests();
  }
  function distToCourse(G, x, z) {
    let best = Infinity;
    for (const L of G.legs) { const ax = L.from[0], az = L.from[1], bx = L.to[0], bz = L.to[1], vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1; const u = clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1); best = Math.min(best, Math.hypot(ax + vx * u - x, az + vz * u - z)); }
    return best;
  }
  if (net && net.setPresence) setTimeout(() => { try { if (net.mode !== 'solo') publishBests(); } catch (e) { /* later */ } }, 2000);
  if (net && net.on) net.on('mode', (m) => { if (m !== 'solo') publishBests(); if (m === 'guest' && R) { R = null; teardown(); } });

  return {
    update, open, close, enter, retire,
    get isOpen() { return !!boardEl; },
    get race() { return R; },
    get solid() { if (!R || !group.visible) return null; const g = committee.group, q = cSolid[0]; q.x = g.position.x; q.z = g.position.z; q.h = g.rotation.y; return cSolid; },
    status() { const v = view(); return v ? { course: v.C.id, phase: v.waiting ? 'waiting' : v.phase, clock: v.clock, next: v.next, elapsed: v.elapsed, ocs: v.ocs, touched: v.touched, crossed: v.crossed, practice: v.practice, ghosts: R ? R.ghosts.map((g) => g.name) : [] } : null; },
    boardSpot: () => boardSpot, data: () => save(), group,
    dispose() { teardown(); scene.remove(group); hud.remove(); sheet.remove(); style.remove(); if (unBoard) unBoard(); dropLanding(); },
  };
}

// ───────────────────────── geometry builders ─────────────────────────
function mergeGeos(list) {
  let n = 0, ni = 0; for (const g of list) { n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = new Uint32Array(ni); let o = 0, oi = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.array[i] + o; else for (let i = 0; i < g.attributes.position.count; i++) idx[oi++] = i + o;
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
/** A 7 m boat's hull as a ghost: a pointed box (scaled per boat). Forward is +z. */
function ghostHullGeo() {
  const L = 3.5, B = 1.25, D = 0.9, s = L * 0.55, v = [
    0, 0.5, L, -B, 0.5, s * 0.2, B, 0.5, s * 0.2, -B * 0.8, 0.5, -L, B * 0.8, 0.5, -L,
    0, -D * 0.4, L * 0.9, -B * 0.85, -D * 0.5, 0, B * 0.85, -D * 0.5, 0, -B * 0.6, -D * 0.3, -L, B * 0.6, -D * 0.3, -L];
  const f = [0, 1, 2, 1, 3, 2, 2, 3, 4, 0, 5, 1, 0, 2, 5, 1, 5, 6, 2, 7, 5, 5, 7, 6, 1, 6, 3, 2, 4, 7, 6, 8, 3, 7, 4, 9, 6, 7, 8, 7, 9, 8, 3, 8, 4, 4, 8, 9];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(f); g.computeVertexNormals(); return g;
}
function ghostSailGeo() {
  const v = [0, 0.8, 0.3, 0, 9.5, 0.1, 0, 0.9, -2.9, 0, 0.8, 0.6, 0, 7.5, 0.5, 0, 0.8, 3.1];   // main and jib
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex([0, 1, 2, 3, 5, 4]); g.computeVertexNormals(); return g;
}
/** The committee boat: a small motorless launch at anchor with a mast, the orange flag, the class flag, P and X. */
function buildCommittee() {
  const group = new THREE.Group(); group.name = 'regatta-committee'; group.rotation.order = 'YXZ';
  const hull = new THREE.Mesh(new THREE.BufferGeometry(), craftMaterial()); hull.name = 'regatta-committee-hull'; hull.receiveShadow = true; group.add(hull);   // (npcboats.js: built the first time she is wanted, a part a frame)
  const lamps = new THREE.Mesh(new THREE.BufferGeometry(), litMaterial()); lamps.name = 'regatta-committee-lamps'; lamps.visible = false; group.add(lamps); let job = null, made = false;
  const flagMat = new THREE.MeshBasicMaterial({ vertexColors: false, side: THREE.DoubleSide });
  const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.7).translate(0.5, 0, 0), flagMat, 6); flags.name = 'regatta-flags'; group.add(flags);
  const col = new THREE.Color(), m = new THREE.Matrix4(), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  // slots: 0 orange (masthead), 1 class, 2 P (blue), 3 P centre (white), 4 X (white), 5 X cross (blue)
  const at = (i, y, z, sx = 1, sy = 1, dz = 0) => { m.makeScale(sx, sy, 1); m.setPosition(0.02, y, z + dz); return m; };
  group.visible = true;
  let clsCol = '#ffd23c';
  const set = (sig) => {
    flags.setMatrixAt(0, at(0, 7.1, 0.8)); flags.setColorAt(0, col.set('#ff7a1f'));
    flags.setMatrixAt(1, sig.cls ? at(1, 6.1, 0.8) : hide); flags.setColorAt(1, col.set(clsCol));
    flags.setMatrixAt(2, sig.P ? at(2, 5.2, 0.8) : hide); flags.setColorAt(2, col.set('#2251a8'));
    flags.setMatrixAt(3, sig.P ? at(3, 5.2, 0.81, 0.4, 0.4, 0) : hide); flags.setColorAt(3, col.set('#ffffff'));
    flags.setMatrixAt(4, sig.X ? at(4, 4.3, 0.8) : hide); flags.setColorAt(4, col.set('#ffffff'));
    flags.setMatrixAt(5, sig.X ? at(5, 4.3, 0.81, 1, 0.22) : hide); flags.setColorAt(5, col.set('#2251a8'));
    flags.instanceMatrix.needsUpdate = true; if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
  };
  set({ cls: false, P: false, X: false });
  return {
    group, set,
    /** Her hull a part at a time; night: her lamp and cabin lights. */
    build(ms = 3) { if (made) return true; if (!job) job = craftSteps('launch', { hull: '#f3efe4', seed: 2 }, 0); const t0 = performance.now(); let r; do r = job.next(); while (!r.done && performance.now() - t0 < ms); if (r.done) { made = true; hull.geometry.dispose(); lamps.geometry.dispose(); hull.geometry = r.value.geo; lamps.geometry = r.value.lit; } return made; },
    light(night) { lamps.visible = made && setLit(night); },
    place(x, z, h, cls) { group.position.set(x, 0, z); group.rotation.y = h; clsCol = cls || clsCol; set({ cls: false, P: false, X: false }); },
    bob(y, pitch = 0, roll = 0) { group.position.y = y; group.rotation.x = -pitch; group.rotation.z = roll; },
  };
}
