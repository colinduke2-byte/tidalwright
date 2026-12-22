// Tidewright: Wayfinder mode (Phase 7, agent modes). Chosen on the title screen (modes.js MODES.wayfinder). No compass strip, no
// position, boat or waypoint on the map, no compass course for the vane, no bearing in the telescope: you find your way by the sun,
// the stars, the swell, the birds and the islands you know.
//
//   const wf = createWayfinder({ state, modes, compass, map, boat, player, weather, journal, menu, uiOpen });   // after modes, compass, map
//   nothing else to call: a 0.5 s timer on its own (like starvoyage.js). wf.read() returns the signs now (U at sea shows them).
//   readSigns(ctx) (pure, node-tested) turns a place, a heading, an hour and the weather into plain sentences that never name a
//   compass point: every direction is said against the bow ("off your port beam"), as a navigator without a compass would say it.
//
// How it is wired (no edits to the instruments' own code beyond two small hooks):
//   compass.setBlind / map.setBlind are wrapped: the strip and your marker stay hidden while the mode is Wayfinder, whatever a night
//     voyage (starvoyage.js) asks when it ends. Everything that already reads compass.blind follows: the telescope gives no bearing
//     (town.js), the lookout says only where a thing lies from the bow (shipyard.js), and the course keeper will not hold a compass
//     course (shipyard.js, a one-line hook). map.setBlind(on, text) takes the line under the map (map.js, a small hook).
//   journal: a Wayfinding page that teaches the signs, worked out from the game's own sky and climate, and counts your landfalls.
//   pause menu: "Show the compass again" turns the game into a Normal one (modes.setMode), for good.
// Save: state.g.wayfind = { land: { islandId: day } } (landfalls made in Wayfinder mode), default {} for old saves.
//   Phase 9 star paths: paths { carvingId: day sailed }, voyage { id, name, from, to, t0, out, dark } (the path you are on, from
//   reading its stone), dark: day of the first path sailed through the night ("A line through dark"). Absent until used.
//   carvings.js says when a stone is read (state.emit('carving', { id, name, from, to, star })), a one-line hook.
//   Phase 9 milestones: miles { sun, swell, notch, agree: day earned } (MILESTONES: Home by the sun, Swell under cloud, Stack in
//   the notch, Two signs agree). Absent until one is earned; the tries under way are kept in memory only.
import { atHome } from './regiongate.js';
import { islands as regionIslands, climate as regionClimate, isHome, home as homeRegion } from './region.js';   // Phase 11 (2.5)
// The signs read the current region's islands and climate; the star paths, the milestones and the landfalls are the home sea's
// (stones on the Key, paths between home islands, saved by home island id): they run only at home.
const ISLANDS = homeRegion().atlas.islands;
import { keyDirAt, nightAt, SUNRISE, SUNSET } from './sky.js';
import { LATITUDE_DEG } from './stars.js';
import { getStarVoyage } from './starvoyage.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { LEAD, leadOffset } from './leadmarks.js';   // Phase 9: Gullhaven's leading marks (the white stack and the notch)

// ───────────────────────────── the numbers (one table, for tuning) ─────────────────────────────
export const WAYFINDER = {
  sight: { volcano: 9000, cliffs: 7000, whalebone: 5000, home: 4000, atoll: 3000, mangrove: 2600, cays: 2400, kelprock: 2400 },   // m from the shore a clear day shows the island
  fogSight: 0.85,        // thick fog (1) takes this share off every sight range
  nightSight: 0.3,       // at night an island shows at this share of its day range (a dark shape against the stars)
  birdRange: 3500,       // m from the nearest shore that land birds still fly
  dawn: [SUNRISE, 8.5],  // hours birds fly out to sea
  dusk: [17, SUNSET + 0.5],   // hours they fly home
  starCloud: 0.55,       // cloud over this hides the stars
  swellMin: 0.35,        // weather wave under this: the sea is too flat to read
  overhead: 62,          // degrees: a sun higher than this gives no direction
  low: 22,               // degrees: under this the sun is "low"
  maxIslands: 3,         // islands named in one reading
  readEvery: 2,          // s between two readings (U)
  landfallPad: 40,       // m outside an island's radius that counts as landfall
  // star paths (Phase 9): read a carved stone, sail its leg, make landfall at the island cut under the star
  pathDays: 2,           // game days a star path stays open after you read its stone
  pathClear: 300,        // m clear of the departure island's shore before the leg counts as sailed
  // the four other milestones (Phase 9, docs/drafts/phase7-wayfinder.md section 4); see MILESTONES below
  sunAway: 2000,         // m off Driftwood Key's shore before a trip home counts ("Home by the sun")
  swellTol: 30,          // degrees the swell may move on the hull and still be the line you read
  swellRun: 1000,        // m sailed on that line while the cloud hides the sky ("Swell under cloud")
  swellLose: 20,         // s off the line before it is lost
  hopJump: 60,           // m moved in one half-second step that is a jump (a load, a fast travel), not sailing
  lead: { near: 250, far: 1500, wide: 300, inDeg: 0.3, outDeg: 0.8, inM: 5, outM: 15 },   // "Stack in the notch": the approach (m out from the stack); in line, slid out (degrees apart, or metres off close in)
  light: { x: 4310.4, z: -299.9, range: 9000 },   // the Lantern Cays light once relit (lighthouse.js TOWER), seen this far on a clear night
  agreeDays: 0.5,        // game days the returning birds stay a sign before the cays must confirm them ("Two signs agree")
};

const D2R = Math.PI / 180;
const deg360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => ((d + 540) % 360) - 180;
/** Compass bearing (0 north = -z, 90 east = +x) of a direction vector on the water. */
export const bearingOf = (vx, vz) => deg360(Math.atan2(vx, -vz) / D2R);
/** The bearing the bow points at, for boat.heading (its forward vector is sin, cos of the heading, as ocean.js and shipyard.js use it). */
export const bowBearing = (heading) => bearingOf(Math.sin(heading), Math.cos(heading));
/** Where a bearing lies against the bow, in words: "right ahead", "off your port bow", "on your starboard beam", "astern". */
export function relWords(bearing, bow) {
  const rel = wrap180(bearing - bow), a = Math.abs(rel), side = rel >= 0 ? 'starboard' : 'port';
  if (a < 12) return 'right ahead';
  if (a > 168) return 'astern';
  if (a < 67.5) return `off your ${side} bow`;
  if (a < 112.5) return `on your ${side} beam`;
  return `off your ${side} quarter`;
}
/** How the swell meets the boat, from the bearing it comes from. */
export function swellWords(from, bow) {
  const rel = wrap180(from - bow), a = Math.abs(rel), side = rel >= 0 ? 'starboard' : 'port';
  if (a < 12) return 'comes from right ahead';
  if (a > 168) return 'comes from dead astern';
  if (a < 67.5) return `meets your ${side} bow`;
  if (a < 112.5) return `rolls in on your ${side} beam`;
  return `lifts your ${side} quarter`;
}
const kmWords = (m) => (m < 800 ? 'close by' : m < 1500 ? 'about a kilometre away' : `about ${Math.round(m / 1000)} km away`);
const CARD16 = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east',
  'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
export const pointOf = (b) => CARD16[Math.round(deg360(b) / 22.5) % 16];

/** The signs a navigator without a compass can read here and now. Pure (node-tested).
 *  ctx: { x, z, heading (rad), hour, windDir (rad, blowing toward, as ocean.wind.dir), wave (weather.state.wave, 1 = fair swell),
 *         cloud 0..1, fog 0..1, light: { x, y, z } toward the sun or moon (sky.js keyDirAt), known(id) -> bool, islands (atlas ISLANDS) }
 *  Returns [{ kind: 'sun' | 'moon' | 'stars' | 'swell' | 'birds' | 'land', text }]. No sentence names a compass point except the
 *  star line, which says where north is because Polaris shows it. */
export function readSigns(ctx) {
  const { x, z, heading, hour, windDir = 0, wave = 1, cloud = 0, fog = 0, light = null, known = () => false, islands = regionIslands() } = ctx;
  const W = WAYFINDER, bow = bowBearing(heading), out = [];
  const night = nightAt(hour) > 0.5, h = deg360(hour * 15) / 15;
  // the sun (or the moon) through the cloud
  if (light && cloud < 0.85) {
    const alt = Math.asin(Math.max(-1, Math.min(1, light.y))) / D2R, b = bearingOf(light.x, light.z), what = night ? 'moon' : 'sun';
    if (alt > W.overhead) out.push({ kind: what, text: `The ${what} is nearly overhead. It gives no direction until it drops.` });
    else if (alt > 0) out.push({ kind: what, dir: true, text: `The ${what} is ${alt < W.low ? 'low ' : ''}${relWords(b, bow)}${!night && h < 12 ? ' and still climbing' : !night && h > 13 ? ' and going down' : ''}.` });
  } else if (!night) out.push({ kind: 'sun', hidden: true, text: 'The cloud hides the sun.' });
  // the stars: Polaris stands over the north all night
  if (night && cloud < W.starCloud && fog < 0.5) out.push({ kind: 'stars', text: `Polaris stands ${relWords(0, bow)}, about ${Math.round(LATITUDE_DEG)} degrees up. North is that way.` });
  else if (night) out.push({ kind: 'stars', hidden: cloud >= W.starCloud, text: 'Cloud hides the stars tonight.' });
  // the swell runs with the wind of the last hours: it comes from where the wind blows from
  const from = bearingOf(-Math.sin(windDir), -Math.cos(windDir));
  if (wave >= W.swellMin) out.push({ kind: 'swell', from, rel: wrap180(from - bow), text: `The long swell ${swellWords(from, bow)}${wave > 1.6 ? ', big and steep' : ''}.` });
  else out.push({ kind: 'swell', text: 'The sea is too flat to read a swell.' });
  // birds: they fly out at dawn and home at dusk; by day they work the water near land
  let near = null, nd = Infinity;
  for (const I of islands) { const d = Math.hypot(I.x - x, I.z - z) - I.r; if (d < nd) { nd = d; near = I; } }
  if (!night && near && nd < W.birdRange) {
    const rel = relWords(bearingOf(near.x - x, near.z - z), bow);
    if (h >= W.dawn[0] && h < W.dawn[1]) out.push({ kind: 'birds', id: near.id, text: `Seabirds fly past you, out to sea. They come from ${rel.replace(/^on /, '')}, where land lies.` });
    else if (h >= W.dusk[0] && h < W.dusk[1]) out.push({ kind: 'birds', id: near.id, home: true, text: `A string of seabirds flies low ${rel}, going home to land.` });
    else out.push({ kind: 'birds', text: 'Terns and boobies are fishing around you. Land is within a few miles.' });
  } else if (!night) out.push({ kind: 'birds', text: 'No land birds about. You are well out to sea.' });
  // land you can see, nearest first; one you have not found is "an island you do not know"
  const vis = (1 - W.fogSight * Math.max(0, Math.min(1, fog))) * (night ? W.nightSight : 1);
  const seen = [];
  for (const I of islands) {
    const d = Math.hypot(I.x - x, I.z - z) - I.r, range = (W.sight[I.kind] ?? 2500) * vis;
    if (d < range) seen.push({ I, d: Math.max(0, d) });
  }
  seen.sort((a, b) => a.d - b.d);
  for (const { I, d } of seen.slice(0, W.maxIslands)) {
    const name = known(I.id) ? I.name : 'An island you do not know', rel = relWords(bearingOf(I.x - x, I.z - z), bow);
    out.push({ kind: 'land', id: I.id, text: d < 50 ? `${name} is right here.` : `${name} lies ${rel}, ${kmWords(d)}.` });
  }
  if (!seen.length) out.push({ kind: 'land', text: fog > 0.5 ? 'Fog hides any land.' : 'No land in sight.' });
  // the Lantern Cays light, once it is relit (ctx.lit), after dark: it names itself by its two flashes
  const L = W.light, ld = Math.hypot(L.x - x, L.z - z);
  if (ctx.lit && night && ld < L.range * (1 - W.fogSight * Math.max(0, Math.min(1, fog))))
    out.push({ kind: 'light', id: 'cays', text: `A light shows ${relWords(bearingOf(L.x - x, L.z - z), bow)}, two white flashes every ten seconds: the Lantern Cays light.` });
  return out;
}

/** The journal page's facts, worked out from the game's own sky and climate so they are true of what is drawn. */
export function wayfindingFacts() {
  const v = { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } };
  keyDirAt(SUNRISE + 0.25, v); const rise = bearingOf(v.x, v.z);
  keyDirAt(SUNSET - 0.25, v); const set = bearingOf(v.x, v.z);
  keyDirAt(13, v); const noon = bearingOf(v.x, v.z);
  const d = regionClimate().prevailingDir + Math.PI;   // weather.js: the prevailing wind blows toward this (ocean.wind.dir convention)
  const swellFrom = bearingOf(-Math.sin(d), -Math.cos(d));
  return { rise: pointOf(rise), set: pointOf(set), noon: pointOf(noon), swell: pointOf(swellFrom), polaris: Math.round(LATITUDE_DEG) };
}
const ISLE = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
export const migrateWayfind = (w) => {
  const out = { land: {} };
  if (w && typeof w === 'object' && w.land && typeof w.land === 'object') for (const I of ISLANDS) if (Number.isFinite(w.land[I.id])) out.land[I.id] = w.land[I.id] | 0;
  if (w && typeof w === 'object') {
    if (w.paths && typeof w.paths === 'object') for (const [k, d] of Object.entries(w.paths)) if (/^[a-z]{2,16}$/.test(k) && Number.isFinite(d)) (out.paths || (out.paths = {}))[k] = d | 0;
    const v = w.voyage;
    if (v && typeof v === 'object' && /^[a-z]{2,16}$/.test(v.id) && ISLE[v.from] && ISLE[v.to] && Number.isFinite(v.t0))
      out.voyage = { id: v.id, name: String(v.name || '').slice(0, 60), from: v.from, to: v.to, t0: +v.t0, out: v.out ? 1 : 0, dark: v.dark ? 1 : 0 };
    if (Number.isFinite(w.dark)) out.dark = w.dark | 0;
    if (w.miles && typeof w.miles === 'object') for (const M of MILESTONES) if (Number.isFinite(w.miles[M.id]) && w.miles[M.id] >= 0 && w.miles[M.id] < 1e6) (out.miles || (out.miles = {}))[M.id] = Math.floor(w.miles[M.id]);
  }
  return out;
};

// ───────────────────────────── star paths (Phase 9: the Wayfinder milestones of the carved stones) ─────────────────────────────
// The old fisher at Gullhaven (an existing townsperson, docs/drafts/phase7-wayfinder.md section 2) has a word for each path sailed.
export const PATH_LINES = {
  pointers: 'Keep the stack in the notch when you come in. If it slides out, you have moved off the line.',
  scorpion: 'You held her on the rising star and the cays came up where the stone said. That is the whole of it.',
  twins: 'The twins come up together, and the ring comes up after them. You waited for the right one.',
  cross: 'The Cross stands up only a little while. You took your line from it and kept it after it went.',
  sickle: 'You let the lion\'s heart go down ahead of you and found the mountain behind it. Good.',
  crane: 'The crane rises over the broken cliff. Not many sail that leg without a compass.',
};
// The stones' own names (carvings.js CARVINGS), kept here so the journal can name a path without importing the stones' meshes.
export const PATH_NAMES = { pointers: 'The Pointers stone', scorpion: 'The Scorpion stone', twins: 'The Twins stone', cross: 'The Cross stone', sickle: 'The Sickle stone', crane: 'The Crane stone' };
export const DARK_LINE = 'You went out after dark and came to the right shore. Now you know the stars will take you.';
/** One step of the star path you are on (pure; wayfinder.update calls it every half second in Wayfinder mode).
 *  g: state.g.wayfind. at: { x, z, hour, now } with now in game days. Returns null, { kind: 'lapsed', id } when the path ran out
 *  of days, or { kind: 'sailed', id, name, to, dark, firstDark, all } when you made landfall at the island cut on the stone. */
export function pathStep(g, { x, z, hour, now }, islands = ISLE, total = 6) {
  const v = g && g.voyage; if (!v) return null;
  if (!(now - v.t0 <= WAYFINDER.pathDays)) { g.voyage = null; return { kind: 'lapsed', id: v.id }; }
  const F = islands[v.from], T = islands[v.to]; if (!F || !T) { g.voyage = null; return null; }
  if (Math.hypot(F.x - x, F.z - z) - F.r > WAYFINDER.landfallPad + WAYFINDER.pathClear) { v.out = 1; if (nightAt(hour) > 0.5) v.dark = 1; }
  if (!v.out || Math.hypot(T.x - x, T.z - z) - T.r > WAYFINDER.landfallPad) return null;
  const day = Math.floor(now);
  const paths = g.paths || (g.paths = {}), again = paths[v.id] != null;
  if (!again) paths[v.id] = day;
  const firstDark = !!v.dark && !Number.isFinite(g.dark);
  if (firstDark) g.dark = day;
  g.voyage = null;
  return { kind: 'sailed', id: v.id, name: v.name, to: v.to, dark: !!v.dark, firstDark, again, all: !again && Object.keys(paths).length >= total };
}
/** Start the path of a stone you have just read (Wayfinder mode only; reading it again starts it again from now). */
export function beginPath(g, c, now) {
  if (!g || !c || !ISLE[c.from] || !ISLE[c.to]) return null;
  g.voyage = { id: c.id, name: String(c.name || ''), from: c.from, to: c.to, t0: now, out: 0, dark: 0 };
  return g.voyage;
}

// ───────────────────────────── the other four milestones (Phase 9) ─────────────────────────────
// The drafted Wayfinder milestones that are not stone paths (docs/drafts/phase7-wayfinder.md section 4). Each is earned once, in
// Wayfinder mode, and saved as the game day in state.g.wayfind.miles[id]. How far you are along one lives only in memory (run):
// a save in the middle of a try starts that try again, as a star path's leg does not (it is short).
//   noteReading(g, run, lines, at)   after each U reading (lines from readSigns): the signs you have read count
//   mileStep(g, run, at)             every half second: where you are and how you sail
// Both are pure (node-tested) and return [{ kind: 'mile', id, all } | { kind: 'hint', id, text }].
export const MILESTONES = [
  { id: 'sun', name: 'Home by the sun',
    how: 'Sail a couple of kilometres off the Key, read the sun with U, read the signs again once the Key is in sight, and bring her home.',
    line: 'You took your line from the sun and knew the Key when it came up out of the sea. That is how my father came home every night.' },
  { id: 'swell', name: 'Swell under cloud',
    how: 'When cloud hides the sun or the stars, read the swell with U and keep it on the same part of the hull for a kilometre. When the sky opens, read the land.',
    line: 'The sky shut and you kept the swell where it was on the hull. When it opened, there was the land. Good.' },
  { id: 'notch', name: 'Stack in the notch',
    how: 'Come into Gullhaven by day with the white stack on the beach standing under the notch board on the hill. If it slides out, steer to bring it back.',
    line: 'You saw the stack slide out from under the notch and you brought it back. That is the whole of coming into a harbour.' },
  { id: 'agree', name: 'Two signs agree',
    how: 'At dusk off the Lantern Cays, before you can see them, read the birds flying home. Then let the cays themselves, or their light, show you were right.',
    line: 'You watched the birds go home and waited for the cays to prove it. Two signs that agree are worth more than one you are sure of.' },
];
export const MILE_BY_ID = Object.fromEntries(MILESTONES.map((M) => [M.id, M]));
export const STACK_HINT = 'The white stack has slid out from under the notch. Steer to bring them together again.';
export const SWELL_LOST = 'The swell has moved round on the hull. Read the signs again to take a new line.';
export const SWELL_HELD = 'You have held the swell through the cloud. When the sky opens, read the land.';
/** A fresh in-memory record of the tries under way. */
export const newRun = () => ({ sun: { away: 0, sun: 0, home: 0 }, swell: null, notch: { stage: null, said: 0 }, agree: null, px: null, pz: null });
function earn(g, id, now) {
  const miles = g.miles || (g.miles = {});
  if (miles[id] != null) return null;
  miles[id] = Math.floor(now);
  return { kind: 'mile', id, all: MILESTONES.every((M) => miles[M.id] != null) };
}
const has = (g, id) => !!(g.miles && g.miles[id] != null);
/** Is the sky hidden by cloud here and now, as readSigns says it (the sun by day, the stars by night)? */
export const skyHidden = ({ hour, cloud = 0 }) => (nightAt(hour) > 0.5 ? cloud >= WAYFINDER.starCloud : cloud >= 0.85);   // as readSigns: cloud hides the sky; fog only shortens what land shows
/** One U reading's signs count toward the milestones. at: { now } (game days). */
export function noteReading(g, run, lines, { now }) {
  const out = []; if (!g || !run || !Array.isArray(lines)) return out;
  const land = (id) => lines.some((l) => (l.kind === 'land' || l.kind === 'light') && l.id === id);
  // Home by the sun: out past sunAway (mileStep), a sun line with a direction, then the Key in sight
  if (!has(g, 'sun') && run.sun.away) {
    if (run.sun.sun && land('home')) run.sun.home = 1;   // a later reading than the sun's: two readings, as the draft has it
    if (lines.some((l) => l.kind === 'sun' && l.dir)) run.sun.sun = 1;
  }
  // Swell under cloud: the line is taken under a hidden sky; once held, a reading under an open sky that names land earns it
  if (!has(g, 'swell')) {
    const hidden = lines.some((l) => (l.kind === 'sun' || l.kind === 'stars') && l.hidden), sw = lines.find((l) => l.kind === 'swell' && Number.isFinite(l.rel));
    if (run.swell && run.swell.held && !hidden && lines.some((l) => l.kind === 'land' && l.id)) { run.swell = null; const r = earn(g, 'swell', now); if (r) out.push(r); }
    else if (hidden && sw && !(run.swell && run.swell.held)) {
      // reading again to check the swell keeps the way made if it still sits on the same part of the hull
      if (run.swell && Math.abs(wrap180(sw.rel - run.swell.rel)) <= WAYFINDER.swellTol) run.swell.off = 0;
      else run.swell = { rel: sw.rel, d: 0, off: 0, held: false };
    }
  }
  // Two signs agree: birds flying home to the cays while the cays are not in sight, then the cays or their light
  if (!has(g, 'agree')) {
    if (run.agree && now - run.agree.t <= WAYFINDER.agreeDays && land('cays')) { run.agree = null; const r = earn(g, 'agree', now); if (r) out.push(r); }
    else if (lines.some((l) => l.kind === 'birds' && l.home && l.id === 'cays') && !land('cays')) run.agree = { t: now };
  }
  return out;
}
/** Every half second. at: { x, z, heading, hour, now, windDir, wave, cloud, fog, dt }; x, z where the boat is. */
export function mileStep(g, run, at) {
  const out = []; if (!g || !run) return out;
  const W = WAYFINDER, { x, z, heading = 0, hour = 12, now = 0, windDir = 0, wave = 1, fog = 0, dt = 0.5 } = at;
  const moved = run.px == null ? 0 : Math.hypot(x - run.px, z - run.pz), jump = moved > W.hopJump;
  run.px = x; run.pz = z;
  // Home by the sun: away, then a landfall at the Key ends the trip, earned or not
  if (!has(g, 'sun')) {
    const H = ISLE.home, d = Math.hypot(H.x - x, H.z - z) - H.r;
    if (d > W.sunAway) run.sun.away = 1;
    else if (d < W.landfallPad) {
      if (!jump && run.sun.away && run.sun.sun && run.sun.home) { const r = earn(g, 'sun', now); if (r) out.push(r); }   // fast travel home is no landfall
      run.sun = { away: 0, sun: 0, home: 0 };
    }
  }
  // Swell under cloud: hold the line you read, counting the way made while the sky stays hidden
  const sw = run.swell;
  if (sw && !sw.held && !has(g, 'swell')) {
    const from = bearingOf(-Math.sin(windDir), -Math.cos(windDir)), rel = wrap180(from - bowBearing(heading));
    if (wave >= W.swellMin && Math.abs(wrap180(rel - sw.rel)) <= W.swellTol) {
      sw.off = 0;
      if (!jump && skyHidden(at)) sw.d += moved;
      if (sw.d >= W.swellRun) { sw.held = true; out.push({ kind: 'hint', id: 'swell', text: SWELL_HELD }); }
    } else if ((sw.off += dt) > W.swellLose) { run.swell = null; out.push({ kind: 'hint', id: 'swell', text: SWELL_LOST }); }
  }
  // Stack in the notch: in line, slid out, back in line, then on into the harbour without losing it
  if (!has(g, 'notch')) {
    const n = run.notch, L = W.lead, o = leadOffset(x, z), seen = nightAt(hour) < 0.5 && fog < 0.5;
    if (jump || !seen || Math.abs(o.off) > L.wide || o.s > L.far || o.s < 0) { n.stage = null; n.said = 0; }
    else if (o.s < L.near) {
      if (n.stage === 'back' && (o.deg < L.outDeg || Math.abs(o.off) < L.outM)) { const r = earn(g, 'notch', now); if (r) out.push(r); }
      n.stage = null; n.said = 0;
    } else if (o.deg <= L.inDeg || Math.abs(o.off) <= L.inM) n.stage = n.stage === 'drift' || n.stage === 'back' ? 'back' : 'on';
    else if (o.deg >= L.outDeg && Math.abs(o.off) >= L.outM && (n.stage === 'on' || n.stage === 'back')) {
      n.stage = 'drift';
      if (!n.said) { n.said = 1; out.push({ kind: 'hint', id: 'notch', text: STACK_HINT }); }
    }
  }
  // Two signs agree: the birds are a sign only for a while
  if (run.agree && now - run.agree.t > W.agreeDays) run.agree = null;
  return out;
}

// ───────────────────────────── the game side ─────────────────────────────
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MAP_LINE = 'Wayfinder: your position is not shown. Read the sun, the stars, the swell and the land.';

export function createWayfinder({ state, modes, compass = null, map = null, boat = null, player = null, weather = null, journal = null, menu = null, lighthouse = null, uiOpen = () => false } = {}) {
  const on = () => !!(modes && modes.isWayfinder);
  const W = () => (state.g.wayfind = state.g.wayfind && state.g.wayfind.land ? state.g.wayfind : migrateWayfind(state.g.wayfind));
  // ---- the instruments: wrapped so a night voyage that ends does not bring them back in this mode
  let wantC = false, wantM = false, wantMText = '';
  const cSet = compass && compass.setBlind ? compass.setBlind.bind(compass) : null;
  const mSet = map && map.setBlind ? map.setBlind.bind(map) : null;
  if (cSet) compass.setBlind = (v) => { wantC = !!v; cSet(wantC || on()); };
  if (mSet) map.setBlind = (v, text = '') => { wantM = !!v; wantMText = wantM ? text : ''; mSet(wantM || on(), wantM ? wantMText : on() ? MAP_LINE : ''); };
  function apply() {
    if (cSet) cSet(wantC || on());
    if (mSet) mSet(wantM || on(), wantM ? wantMText : on() ? MAP_LINE : '');
    if (on() && state.g.waypoint) state.g.waypoint = null;   // a waypoint from before is no use without the strip
  }
  state.on('mode', apply); state.on('load', apply); apply();

  // ---- reading the signs (U at sea, not on a night voyage: that U takes a star fix)
  const v = { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } };
  const known = (id) => id === 'home' || !!(map && map.isFound && map.isFound(id));
  // the signs are read against the boat's bow, so only aboard (at the helm, at a station or standing on deck)
  const aboard = () => !player || player.mode === 'helm' || player.mode === 'crew' || (player.mode === 'walk' && player.position && Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < 6);
  function read() {
    const p = boat.position, ws = weather && weather.state ? weather.state : {};
    const hour = state.hour();
    keyDirAt(hour, v);
    const lit = lighthouse ? !!lighthouse.isLit : !!(state.g.light && state.g.light.lit);   // lighthouse.js: relit (a guest sees the host's)
    return readSigns({ x: p.x, z: p.z, heading: boat.heading, hour, windDir: ws.wind ? ws.wind.dir : 0, wave: Number.isFinite(ws.wave) ? ws.wave : 1, cloud: ws.cloud || 0, fog: ws.fog || 0, light: v, known, lit });
  }
  let lastRead = -1e9;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  function show() {
    if (now() - lastRead < WAYFINDER.readEvery) return null;
    lastRead = now();
    if (!aboard()) { if (journal && journal.toast) journal.toast('Read the signs from the boat: they are told against her bow.', 4); return null; }
    const lines = read();
    if (journal && journal.toast) journal.toast(`<b>The signs</b><br>${lines.map((l) => esc(l.text)).join('<br>')}`, 9);
    if (on()) said(noteReading(W(), run, lines, { now: nowDays() }));   // Phase 9 milestones: the signs read count
    return lines;
  }
  const onKey = (e) => {
    if (!isAction(e, 'starFix') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !on() || state.paused || uiOpen()) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const sv = getStarVoyage();
    if (sv && sv.job && sv.job()) return;   // the night voyage's U (a star fix) wins
    show();
  };

  // ---- landfalls made without a compass
  const nowDays = () => (state.g.day | 0) + ((((state.hour() % 24) + 24) % 24) / 24);
  // ---- the four other milestones (Phase 9): tries under way, in memory; earned ones in state.g.wayfind.miles
  let run = newRun();
  state.on('load', () => { run = newRun(); });
  function said(rs) {
    let changed = false;
    for (const r of rs || []) {
      if (r.kind === 'mile') {
        const M = MILE_BY_ID[r.id]; changed = true;
        if (journal && journal.toast) journal.toast(`<b>Wayfinder: ${esc(M.name)}</b><br>Old fisher, Gullhaven: \u201c${esc(M.line)}\u201d${r.all ? '<br>All four Wayfinder milestones are yours.' : ''}`, 12);
      } else if (r.kind === 'hint' && journal && journal.toast) journal.toast(esc(r.text), 6);
    }
    if (changed) state.emit('change');
  }
  state.on('carving', (c) => { if (on() && c && c.id) beginPath(W(), c, nowDays()); });
  function sailed(r) {
    if (!journal || !journal.toast) return;
    const to = ISLE[r.to] ? ISLE[r.to].name : '';
    if (r.again) { journal.toast(`<b>Star path sailed again</b><br>${esc(r.name)}, to ${esc(to)}.`, 5); return; }
    let h = `<b>Star path sailed: ${esc(r.name)}</b><br>To ${esc(to)} by the stars. Old fisher, Gullhaven: \u201c${esc(PATH_LINES[r.id] || 'You read the stone and sailed it.')}\u201d`;
    if (r.firstDark) h += `<br><b>A line through dark.</b> \u201c${esc(DARK_LINE)}\u201d`;
    if (r.all) h += '<br>All six star paths are sailed.';
    journal.toast(h, 12);
  }
  function update() {
    if (!on() || !boat || state.paused || !atHome()) return;   // (the star paths and milestones are the home sea's, 2.5)
    const p = player && player.mode !== 'helm' && player.mode !== 'crew' ? player.position : boat.position, g = W();
    const r = pathStep(g, { x: p.x, z: p.z, hour: state.hour(), now: nowDays() });
    if (r && r.kind === 'sailed') { sailed(r); state.emit('change'); }
    else if (r && r.kind === 'lapsed') { if (journal && journal.toast) journal.toast(`<b>Star path run out</b><br>${esc(PATH_NAMES[r.id] || 'The star path')} is no longer on: read the stone again to sail it.`, 6); state.emit('change'); }
    if (boat && boat.position) {   // the milestones sail with the boat (the leading line, the swell on her hull)
      const ws = weather && weather.state ? weather.state : {};
      said(mileStep(g, run, { x: boat.position.x, z: boat.position.z, heading: boat.heading, hour: state.hour(), now: nowDays(), windDir: ws.wind ? ws.wind.dir : 0,
        wave: Number.isFinite(ws.wave) ? ws.wave : 1, cloud: ws.cloud || 0, fog: ws.fog || 0, dt: 0.5 }));
    }
    for (const I of ISLANDS) {
      if (I.id === 'home' || g.land[I.id]) continue;
      if (Math.hypot(I.x - p.x, I.z - p.z) < I.r + WAYFINDER.landfallPad) {
        g.land[I.id] = state.g.day | 0;
        if (journal && journal.toast) journal.toast(`<b>Landfall: ${esc(I.name)}</b><br>Found without a compass. It is in your journal, under Wayfinding.`, 6);
        state.emit('change');
      }
    }
  }
  state.on('load', () => { state.g.wayfind = migrateWayfind(state.g.wayfind); });

  // ---- the journal page
  const F = wayfindingFacts();
  const page = { id: 'wayfind', label: 'Wayfinding', count: () => [Object.keys(W().land).length, ISLANDS.length - 1],
    html: () => {
      const g = W(), got = ISLANDS.filter((I) => I.id !== 'home' && g.land[I.id]);
      return `<div class="twj-page"><h3>Wayfinding</h3>
        <p>Here the sun comes up in the ${F.rise} and goes down in the ${F.set}. Around midday it stands in the ${F.noon}. A high sun gives no direction.</p>
        <p>At night Polaris stands due north, about ${F.polaris} degrees above the horizon, all night and all year. The Pole Star chart shows how to find it.</p>
        <p>The long swell runs with the wind. Most days the trade wind and its swell come from the ${F.swell}. A swell holds its direction for hours, so keep it at the same place on the hull.</p>
        <p>Seabirds fly out to sea at dawn and home to land at dusk, and fish near land by day. A high island shows from far off; a low cay only when you are close.</p>
        <p>${on() ? 'Press U at sea to read the signs around you.' : 'In Wayfinder mode, press U at sea to read the signs around you.'}</p>
        <p>Tavari star-path stones read: ${Object.keys((state.g.carvings && typeof state.g.carvings === 'object') ? state.g.carvings : {}).length} of 6. Each stands on the shore you leave from and shows the star to steer by.</p>
        <p>Star paths sailed: ${Object.keys(g.paths || {}).length} of 6${g.paths && Object.keys(g.paths).length ? ` (${Object.entries(g.paths).map(([k, d]) => `${esc(PATH_NAMES[k] || k)}, day ${d}`).join('; ')})` : ''}. Read a stone in Wayfinder mode, then sail its leg within ${WAYFINDER.pathDays} days and make landfall at the island cut on it.${Number.isFinite(g.dark) ? ` A line through dark: sailed by night on day ${g.dark}.` : ''}${g.voyage ? ` On the way now: ${esc(g.voyage.name)}.` : ''}</p>
        <p>Milestones: ${MILESTONES.filter((M) => g.miles && g.miles[M.id] != null).length} of ${MILESTONES.length}.</p>
        ${MILESTONES.map((M) => `<p><b>${esc(M.name)}</b>${g.miles && g.miles[M.id] != null ? `, day ${g.miles[M.id]}.` : `: ${esc(M.how)}`}</p>`).join('')}
        <p>Landfalls made without a compass: ${got.length ? got.map((I) => `${esc(I.name)} (day ${g.land[I.id]})`).join(', ') : 'none yet'}.</p></div>`;
    } };
  if (journal && journal.addPage) journal.addPage(page);
  if (menu && Array.isArray(menu.extras)) menu.extras.push({ label: 'Show the compass again', sub: 'Turns this Wayfinder game into a Normal one, for good.', show: (vw) => vw === 'pause' && on(),
    run: () => { if (modes.setMode('normal')) apply(); if (menu.refresh) menu.refresh(); } });

  let timer = null;
  if (typeof window !== 'undefined') { window.addEventListener('keydown', onKey); timer = setInterval(update, 500); }
  return { read, show, update, apply, get on() { return on(); }, page, facts: F, get run() { return run; },
    dispose() { if (timer) clearInterval(timer); if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey); } };
}
