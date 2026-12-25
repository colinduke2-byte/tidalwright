// Tidewright rescues (Phase 6, agent people): ships in trouble, and the people you take off them.
//
//   const rescues = createRescues({ scene, world, state, player, boat, ocean, weather, camera, net, journal, getTides, getTown });
//   rescues.update(dt, t)   once per frame while the game runs (index.html, after town.update)
//   rescues.incident        the boat in trouble now, or null: { id, kind 'crew' | 'ship', ref, x, z, h, type, step, ... } (saved)
//   rescues.force(ref)      tests and debugging: put this crew member's or ship's incident out now (ref: a CREW or SHIPS id)
//   rescues.clear()         tests: take the incident away
//   rescues.onSaved(fn)     fn(member) when a rescued crew member comes aboard (villagers.js draws them and runs their story)
//
// What happens. Once an in-game hour the rules (pickIncident, below) may put out one boat in trouble: one of the 12 crew of
// docs/drafts/rescued-crew.md on the boat, at the place and in the weather the draft gives, or one of the 8 ships of
// docs/drafts/phase6-people.md A. The first is always Nell's Brindle on the home reef, on day 1 or 2, close to home. You see
// it by its signs: a red distress flag by day, smoke from a boat on the rocks, and flares (most of all at night). When you
// first see one, a toast gives its bearing and distance and the map marks it. Reach it, then:
//   by boat   come alongside slowly (E take the crew aboard), or for the ships do what the draft's "Help" says: pass a
//             towline and tow her to the place named, pass a pump across, cut the trailing rigging, dive and free the anchor;
//   swimming  swim to the wreck (E help them into the water), then swim back to your boat with them.
// A sinking boat has a time limit from when you first see her (TUNE.sinkSeconds). If she goes down first, a Gullhaven boat
// picks her people up: nobody is lost, and the same crew member can be in trouble again another day.
// The rescued crew go on the roster (roster.js) as crew aboard; villagers.js does the rest.
//
// Saved in state.g.people.r: { v, inc, saved: { crewId: day }, ships: { shipId: day }, fail: { id: day }, lastCheck, n }.
// Co-op (agent coophome): only a solo player or the host puts out rescues. The host publishes the one in progress (sharedW.rs,
// coophome-rules.js encodeRescue); a guest sees her, her signs and the map mark, and joins in: what E does for a guest is asked
// of the host (request 'rsc'), who does it with the shared boat. A guest swimming someone back carries them on the guest's
// screen (gc: people carried by guests). The rescued crew join the host's roster. A ship's skipper pays every player who joined
// (helped, or was within COOP_RULES.rescueJoinR of her, aboard or not) the full reward, each into their own purse.
import { TIDE_SEA } from './sealevel.js';   // the tide moves the sea
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import * as THREE from 'three';
import { CREW, SHIPS } from './people-data.js';
import { getRoster } from './roster.js';
import { floatOn } from './boatride.js';
const ADRIFT_FLOAT = { half: 2.8, beam: 1, share: 0.7, lag: 0.2 }, SUNK_FLOAT = { half: 2.8, beam: 1, share: 0.45, lag: 0.6 }, _xAxis = new THREE.Vector3(1, 0, 0);
import { buildCharacter, buildCharacterSteps, createAnimator } from './character.js';
import { traderSteps, swingSync, traderProfile } from './trader-boat.js';
import { plume } from './shore.js';
import { frameBudget } from './lod.js';   // the frame's one build ledger
import { coopHub } from './coophome.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { encodeRescue, decodeRescue, rescueJoiners } from './coophome-rules.js';
import { QUEST_SITES, QUEST_BOATS, MORE } from './quests-more.js';   // the boats that belong to a side quest (quest-parts.js asks for them)
import { bodyWater } from './bodywater.js';   // the waterline on a person
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

// ───────────────────────── numbers (one table, for the economy agent) ─────────────────────────
export const TUNE = {
  firstDay: 1, firstHours: [8, 17],     // Nell's Brindle on the home reef: the first rescue, close to home, by day
  chancePerCheck: 0.2,                  // each in-game hour with no boat in trouble: the chance one is put out
  crewWeight: 2, shipWeight: 1,         // a crew member in trouble is twice as likely as a ship (while any are left)
  minSpawnDist: 700, maxSpawnDist: 7000, firstMinDist: 60,   // metres from you when it is put out
  shipCooldownDays: 4, crewRetryDays: 2, expireHours: 30,     // a boat nobody reaches is gone after this many game hours
  buildDist: 2600, dropDist: 3000,      // the boat and its signs are drawn within this range
  sightDay: 1800, sightNight: 2500, sightFog: 320, lookoutSight: 1.5,   // first seen within; a crew member at the lookout sees further
  sinkSeconds: 300,                     // real seconds a sinking boat stays afloat once seen
  alongside: 12, alongsideSpeed: 2,     // metres between the hulls' centres plus your hull's half length; m/s at most
  swimReach: 6, swimHome: 7,            // swimming: how close to the wreck, and to your boat with them in tow
  towLength: 16, towArrive: 150, towBreak: 90, pumpSeconds: 8, diveReach: 7, diveDepth: 1.5,
  reward: { crew: 180, tow: 350, pump: 400, cut: 350, dive: 300 },   // coins a ship's skipper pays: a quarter of an hour's detour must not cost the helper money
  scale: 0.62,                          // trader-boat.js hull (11.6 m) scaled to a small working boat (7.2 m)
};

// Where each boat in trouble is, and what it needs. at: a world point, or an island and a bearing (degrees from north, clockwise)
// and distance from its centre. type: 'wreck' (on the rocks or aground: heeled, smoke), 'sinking' (time limit), 'adrift'.
// wx: the weather kinds (weather.js) she can be put out in at her place (null: any). tide: 'ebb' or 'flood' (tides.js phase).
// help: the actions, in order. to: where a tow ends.
const P = (island, deg, r) => ({ island, deg, r });
export const SITES = {
  // the 12 crew (rescued-crew.md "Rescue")
  hedra:  { boat: 'Sprat', at: P('whalebone', 202.5, 306), type: 'wreck', wx: ['squall'], heel: 0.4 },
  agnes:  { boat: 'Tern', canal: ['heron', 2], type: 'wreck', wx: ['squall'], heel: 0.15 },
  bram:   { boat: 'Alder', at: P('volcano', 90, 620), type: 'adrift', wx: null },
  maud:   { boat: 'Little Linnet', at: { x: -30, z: 3360 }, type: 'sinking', wx: ['storm'] },
  ansel:  { boat: 'Dunlin', canal: ['eel', 2], type: 'wreck', wx: null, tide: 'ebb', heel: 1.05 },
  cadan:  { boat: 'Flint', at: P('whalebone', 157.5, 330), type: 'sinking', wx: null },
  hester: { boat: 'Petrel', at: { x: -600, z: 3550 }, type: 'adrift', wx: ['squall'] },
  iwan:   { boat: 'Curlew', at: { x: 330, z: -2260 }, type: 'wreck', wx: ['fog'], heel: 0.5 },
  nell:   { boat: 'Brindle', reef: true, type: 'wreck', wx: null, heel: 0.3 },
  tilda:  { boat: 'Sedge', canal: ['heron', 6], type: 'wreck', wx: ['storm'], heel: 0.2 },
  peter:  { boat: 'Darter', at: P('whalebone', 270, 380), type: 'sinking', wx: ['squall', 'storm'] },
  rosa:   { boat: 'Sandpiper', at: P('volcano', 67.5, 212), type: 'wreck', wx: null, heel: 0.25 },
  // the 8 ships (phase6-people.md A)
  reedbasket:    { at: P('atoll', 180, 470), type: 'wreck', wx: null, tide: 'ebb', heel: 0.3, help: ['crew', 'tow'], to: { at: P('atoll', 180, 720), name: 'clear of the reef' }, flood: true, people: 2 },
  alderspoon:    { at: { x: 150, z: 2950 }, type: 'adrift', wx: ['squall'], help: ['cut', 'tow'], to: { harbour: true, name: 'Gullhaven' }, people: 2 },
  saltfinch:     { at: P('volcano', 135, 420), type: 'sinking', wx: null, help: ['pump', 'tow'], to: { at: P('volcano', 247.5, 380), name: 'the sheltered water west of Emberpeak' }, people: 1 },
  linengull:     { canal: ['lantern', 3], type: 'adrift', wx: null, help: ['dive'], people: 1 },
  greyjar:       { at: P('whalebone', 225, 420), type: 'adrift', wx: ['calm'], help: ['tow'], to: { at: P('whalebone', 0, 470), name: 'round the point to the north side of Whalebone' }, sails: true, people: 1 },
  cormorantsrest:{ at: P('kelprock', 180, 260), type: 'adrift', wx: null, help: ['tow'], to: { harbour: true, name: 'the nearest landing, Gullhaven' }, people: 1 },
  willowcup:     { at: P('cays', 112.5, 400), type: 'sinking', wx: null, help: ['crew'], people: 3 },
  shinglewren:   { at: { x: -1480, z: -2900 }, type: 'adrift', wx: null, help: ['tow'], to: { quay: true, name: 'the Gullhaven quay' }, people: 1 },
};
for (const id in QUEST_SITES) SITES[id] = { wx: null, quest: true, ...QUEST_SITES[id] };   // never put out by chance (pickIncident reads people-data.js)
const CANAL_PTS = {   // islands/mangrove.js CANALS, island-local metres (copied so this file needs no island module)
  heron: [[-282, -104], [-250, -96], [-222, -118], [-192, -112], [-164, -90], [-132, -100], [-104, -124], [-76, -110], [-50, -97], [-34, -96]],
  eel: [[-152, 42], [-122, 44], [-96, 30], [-68, 48], [-42, 38], [-20, 54], [-4, 57]],
  lantern: [[10, 60], [36, 70], [62, 60], [88, 76], [114, 64], [140, 82], [166, 72], [194, 84]],
};
const ISL = {   // atlas.js centres
  home: { x: 0, z: 0 }, atoll: { x: 1900, z: -1300 }, volcano: { x: -2700, z: 1500 }, mangrove: { x: 2300, z: 2500 }, cliffs: { x: -1600, z: -3300 },
  cays: { x: 4300, z: -300 }, kelprock: { x: -4300, z: -1900 }, whalebone: { x: 700, z: 5700 },
};
export const HARBOUR = { x: -1500, z: -3060 };   // the mouth of the Gullhaven inlet (atlas cliffs, bearing 157.5, 260 m)
const HOME_REEF = { x: 60, z: -84, rx: 58 };      // world.js REEF (used if world.reef is missing)

/** A site's world point and heading. reef: the home reef from world.reef. */
export function siteXZ(s, reef = null) {
  if (s.reef) {   // on the far edge of the home reef, seen from the island
    const R = reef || HOME_REEF, d = Math.hypot(R.x, R.z) || 1, e = 0.8 * (R.rx ?? 50);
    return { x: R.x + R.x / d * e, z: R.z + R.z / d * e, h: Math.atan2(R.x, R.z) + Math.PI / 2 };
  }
  if (s.canal) {
    const pts = CANAL_PTS[s.canal[0]], i = Math.min(s.canal[1], pts.length - 2), a = pts[i], b = pts[i + 1], I = ISL.mangrove;
    return { x: I.x + a[0], z: I.z + a[1], h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }
  const at = s.at || s;
  if (at.island) {
    const I = ISL[at.island], a = at.deg * Math.PI / 180;
    return { x: I.x + Math.sin(a) * at.r, z: I.z - Math.cos(a) * at.r, h: a + Math.PI / 2 };   // lying across the bearing
  }
  return { x: at.x, z: at.z, h: at.h ?? 0.6 };
}

const WATCH = new Set(Object.keys(SITES));
function hashInt(a) { a = (a ^ 61) ^ (a >>> 16); a = Math.imul(a, 9); a ^= a >>> 4; a = Math.imul(a, 0x27d4eb2d); return (a ^ (a >>> 15)) >>> 0; }
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const tideOk = (want, ph) => !want || ph == null ? true : want === 'ebb' ? ph >= 0.5 : ph < 0.5;   // tides.js: 0 low, 0.25 flood, 0.5 high, 0.75 ebb

/**
 * The spawn rules (pure). ctx: { day, hour, saved: {crewId: day}, ships: {shipId: day}, fail: {id: day}, px, pz,
 * wxAt(x, z) -> weather kind, tide: phase 0..1 or null, reef?, rng? }. Returns { kind, ref, site } or null.
 * Rules: one at a time (the caller checks); Nell first (by day, from day TUNE.firstDay); otherwise a roll of
 * TUNE.chancePerCheck, then a weighted pick among the boats whose weather and tide hold at their place, that are between
 * TUNE.minSpawnDist and maxSpawnDist from you, whose person is not yet rescued (crew; and not failed in the last
 * crewRetryDays days) or who have not been helped in the last shipCooldownDays days (ships).
 */
export function pickIncident(ctx) {
  const rng = ctx.rng || mulberry(hashInt(ctx.day * 24 + Math.floor(ctx.hour)) ^ 0x5eed);
  const saved = ctx.saved || {}, ships = ctx.ships || {}, fail = ctx.fail || {};
  const recentFail = (id, days) => fail[id] != null && ctx.day - fail[id] < days;
  const dist = (p) => Math.hypot(p.x - (ctx.px ?? 0), p.z - (ctx.pz ?? 0));
  if (!saved.nell && !recentFail('nell', TUNE.crewRetryDays) && ctx.day >= TUNE.firstDay && ctx.hour >= TUNE.firstHours[0] && ctx.hour < TUNE.firstHours[1]) {
    const p = siteXZ(SITES.nell, ctx.reef); if (dist(p) >= TUNE.firstMinDist) return { kind: 'crew', ref: 'nell', site: p };
  }
  if (rng() >= TUNE.chancePerCheck) return null;
  const cands = [];
  const fits = (id, s) => {
    const p = siteXZ(s, ctx.reef), d = dist(p);
    if (d < TUNE.minSpawnDist || d > TUNE.maxSpawnDist) return null;
    if (s.wx && !s.wx.includes(ctx.wxAt ? ctx.wxAt(p.x, p.z) : 'calm')) return null;
    if (!tideOk(s.tide, ctx.tide)) return null;
    return p;
  };
  for (const c of CREW) {
    if (saved[c.id] || recentFail(c.id, TUNE.crewRetryDays)) continue;
    const p = fits(c.id, SITES[c.id]); if (p) cands.push({ kind: 'crew', ref: c.id, site: p, w: TUNE.crewWeight });
  }
  for (const s of SHIPS) {
    if (ships[s.id] != null && ctx.day - ships[s.id] < TUNE.shipCooldownDays) continue;
    if (recentFail(s.id, TUNE.crewRetryDays)) continue;
    const p = fits(s.id, SITES[s.id]); if (p) cands.push({ kind: 'ship', ref: s.id, site: p, w: TUNE.shipWeight });
  }
  if (!cands.length) return null;
  let tot = 0; for (const c of cands) tot += c.w;
  let r = rng() * tot;
  for (const c of cands) { if ((r -= c.w) < 0) { delete c.w; return c; } }
  const c = cands[cands.length - 1]; delete c.w; return c;
}

/** What the side quest says of its boat `ref` once the way to help is chosen (the step's text). */
function questStep(ref) { for (const Q of MORE) for (const S of Q.steps) for (const T of [S.a, S.b]) if (T && T.k === 'rescue' && T.boat === ref) return T.text; return null; }
/** The text of an incident: who, the boat's name, the draft lines. */
export function incidentInfo(kind, ref) {
  if (kind === 'crew') {
    const c = CREW.find((o) => o.id === ref), s = SITES[ref];
    return { name: c.name, boat: 'the ' + s.boat, trouble: c.rescue, call: c.onRescue, people: 1, help: ['crew'] };
  }
  const s = SITES[ref], sh = s.quest ? QUEST_BOATS[ref.slice(0, 3)] : SHIPS.find((o) => o.id === ref);
  const now = s.quest && s.help.length ? questStep(ref) : null;   // once you have chosen, the step's own words stand where the card asked you to choose
  return { name: sh.name, boat: sh.name.replace(/^The /, 'the '), trouble: sh.trouble, arrival: sh.arrival, helpText: now || sh.help, thanks: sh.thanks, people: s.people || 1, help: s.help };
}

export function cleanRescueSave(r) {
  const o = r && typeof r === 'object' ? r : {};
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k, d]) => WATCH.has(k) && Number.isFinite(d))) : {});
  let inc = o.inc && typeof o.inc === 'object' && WATCH.has(o.inc.ref) && Number.isFinite(o.inc.x) && Number.isFinite(o.inc.z) ? { ...o.inc } : null;
  if (inc) { inc.step = Math.max(0, Math.min(3, inc.step | 0)); if (!Number.isFinite(inc.sink)) inc.sink = TUNE.sinkSeconds; if (inc.towing) inc.towing = false; }
  const out = { v: 1, inc, saved: obj(o.saved), ships: obj(o.ships), fail: obj(o.fail), lastCheck: Number.isFinite(o.lastCheck) ? o.lastCheck : -1, n: Number.isFinite(o.n) ? o.n : 0 };
  const cast = castOf(o.cast); if (Object.keys(cast).length) out.cast = cast;   // Phase 11 (3.4): castaways taken aboard on a voyage (absent until one is)
  return out;
}

// ───────────────────────── Phase 11 (3.4): castaways on the open sea ─────────────────────────
// encounters.js puts out a raft on a voyage, far from any home rescue site; these are who may be on it. Taking one aboard is
// recorded in state.g.people.r.cast { id: day } (cleanRescueSave keeps it) and pays their thanks into your purse. They do not
// join the roster: they are set ashore at your next landfall. Pure functions, no rescues instance needed (and none runs away
// from home: this module is home-bound).
export const CASTAWAYS = [
  { id: 'orrin', name: 'Orrin Vale', days: 6, reward: 90,
    look: { palette: { skin: '#e0a882', skinShade: '#c28a64', hair: '#6a4a2e', shirt: '#9a8a6a', stripe: '#e9e2d0', trim: '#e9e2d0', shorts: '#4a4038', accent: '#c96f4a' }, hair: 'tousle', hat: false, top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'bare', face: { eyes: 'narrow', brows: 'thick', beard: 'full' } },
    story: 'My cutter opened her seams in a cross sea six days ago. I lashed her hatch covers together and waited.',
    thanks: 'He presses his last coins into your hand and asks to be set ashore wherever you make land.' },
  { id: 'wenna', name: 'Wenna Tull', days: 3, reward: 70,
    look: { palette: { skin: '#f0c4a0', skinShade: '#d8a07c', hair: '#c4572e', shirt: '#2f6f8c', stripe: '#f6efe0', trim: '#f6efe0', shorts: '#3b4a5c', accent: '#f2c14e' }, hair: 'pony', hat: 'bandana', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'almond', brows: 'fine', freckles: true, lashes: true } },
    story: 'A squall knocked our schooner flat and I went over with the dinghy grating. The others were picked up. I was not.',
    thanks: 'She pays you from a purse sewn into her jacket and says she will stand a watch if you need one.' },
  { id: 'jory', name: 'Jory Penhale', days: 9, reward: 120,
    look: { palette: { skin: '#b97a50', skinShade: '#9c6040', hair: '#17161a', shirt: '#e6dcc4', stripe: '#8a6a4a', trim: '#8a6a4a', shorts: '#2e3a4a', accent: '#2e6fa8' }, hair: 'crop', hat: 'cap', top: 'vest', sleeve: 'none', legs: 'shorts', feet: 'bare', face: { eyes: 'round', brows: 'soft', beard: 'stubble' } },
    story: 'Nine days on this raft. I caught rain in my shirt and a fish every second day. I counted the days on the mast.',
    thanks: 'He gives you the coins he was saving for a new boat. He says the sea can keep the old one.' },
  { id: 'mairi', name: 'Mairi Lusk', days: 2, reward: 60,
    look: { palette: { skin: '#f6cfae', skinShade: '#e2a987', hair: '#d9b25f', shirt: '#b8433a', stripe: '#fff6dc', trim: '#fff6dc', shorts: '#6b4a32', accent: '#27b3a6' }, hair: 'bob', hat: true, top: 'camp', sleeve: 'short', legs: 'trousers', feet: 'sandal', face: { eyes: 'almond', brows: 'arched', lashes: true } },
    story: 'Our mast came down in the night and the hull went with it by morning. I only had time to cut the raft free.',
    thanks: 'She pays you for the passage and promises a hot meal at her sister\'s house if you ever put in there.' },
  { id: 'teague', name: 'Teague Morrow', days: 5, reward: 80,
    look: { palette: { skin: '#c98d62', skinShade: '#a8704a', hair: '#ece8e0', shirt: '#465c6e', stripe: '#c3d3dc', trim: '#c3d3dc', shorts: '#3a3028', accent: '#d8a83a' }, hair: 'crop', hat: 'cap', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'thick', nose: 'broad', beard: 'full' } },
    story: 'I was fishing alone when fire took the cabin. I put out what I could and floated off on what would not burn.',
    thanks: 'He pays you what he has and says the next fish you sell him at any market is at double the price.' },
];
const CAST_IDS = new Set(CASTAWAYS.map((c) => c.id));
const castOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k, d]) => CAST_IDS.has(k) && Number.isFinite(d))) : {});
/** The castaway on a raft: one not yet taken aboard (saved state g), chosen with rand(); all taken, any of them. */
export function pickCastaway(rand, g = null) {
  const taken = castOf(g && g.people && g.people.r && g.people.r.cast);
  const left = CASTAWAYS.filter((c) => !taken[c.id]), from = left.length ? left : CASTAWAYS;
  return from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
}
/** Take the castaway `id` aboard: recorded in g.people.r.cast (the rescues save, mutated in place so a running rescues
 *  instance keeps its object), and their thanks paid. Returns { name, story, thanks, reward } or null for an unknown id. */
export function takeCastaway(state, id) {
  const c = CASTAWAYS.find((o) => o.id === id); if (!c || !state || !state.g) return null;
  const g = state.g;
  if (!g.people || typeof g.people !== 'object') g.people = {};
  if (!g.people.r || typeof g.people.r !== 'object') g.people.r = cleanRescueSave(null);
  const r = g.people.r; r.cast = castOf(r.cast); r.cast[c.id] = g.day | 0 || 1;
  if (c.reward > 0) { if (typeof state.addMoney === 'function') state.addMoney(c.reward); else g.money = Math.round((g.money || 0) + c.reward); }
  return { name: c.name, story: c.story, thanks: c.thanks, reward: c.reward };
}

const CARD8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const bearingWord = (fx, fz, tx, tz) => CARD8[Math.round(((Math.atan2(tx - fx, -(tz - fz)) * 180 / Math.PI + 360) % 360) / 45) % 8];
const kmText = (m) => (m >= 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 50) * 50} m`);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wrapPi = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
// the look of the people on a ship (no names in the draft: the skipper and hands)
const HANDS = [{ palette: 'storm', hat: 'cap' }, { palette: 'amber', hat: false }, { palette: 'moss', hat: true }];
// each rescued crew member's look (character.js builders); villagers.js uses the same table
export const LOOKS = {
  hedra:  { palette: { skin: '#f3cba8', skinShade: '#dba483', hair: '#a0452a', shirt: '#b8433a', stripe: '#f6efe0', trim: '#f6efe0', shorts: '#3b4a5c', accent: '#f2c14e' }, hair: 'pony', hat: false, top: 'jersey', legs: 'trousers', feet: 'boot', face: { eyes: 'almond', brows: 'fine', freckles: true, lashes: true } },
  agnes:  { palette: { skin: '#e8b48e', skinShade: '#cc9270', hair: '#c9c4bc', shirt: '#5a7a8c', stripe: '#e9e2d0', trim: '#e9e2d0', shorts: '#4a4038', accent: '#c96f4a' }, hair: 'bob', hat: false, top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'round', brows: 'soft', lashes: true } },
  bram:   { palette: { skin: '#c98d62', skinShade: '#a8704a', hair: '#3a2a22', shirt: '#e6dcc4', stripe: '#8a6a4a', trim: '#8a6a4a', shorts: '#2e3a4a', accent: '#2e6fa8' }, hair: 'crop', hat: 'cap', top: 'vest', sleeve: 'none', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'thick', beard: 'stubble' } },
  maud:   { palette: { skin: '#f0c4a0', skinShade: '#d8a07c', hair: '#5a3a24', shirt: '#e9e2d0', stripe: '#c96f4a', trim: '#c96f4a', shorts: '#6a4a3a', accent: '#f2c14e' }, hair: 'bob', hat: 'bandana', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'sandal', face: { eyes: 'almond', brows: 'arched', lashes: true } },
  ansel:  { palette: { skin: '#f6cfae', skinShade: '#e2a987', hair: '#d9b25f', shirt: '#4f9a58', stripe: '#e9f3c9', trim: '#e9f3c9', shorts: '#efe3c2', accent: '#ffc233' }, hair: 'tousle', hat: true, top: 'camp', sleeve: 'short', legs: 'shorts', feet: 'bare', face: { eyes: 'round', brows: 'fine', freckles: true } },
  cadan:  { palette: { skin: '#e8b48e', skinShade: '#c99270', hair: '#ece8e0', shirt: '#6b4a32', stripe: '#d9cfb8', trim: '#d9cfb8', shorts: '#3d4a52', accent: '#b87f2e' }, hair: 'crop', hat: 'cap', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'thick', nose: 'broad', beard: 'full' } },
  hester: { palette: { skin: '#b97a50', skinShade: '#9c6040', hair: '#17161a', shirt: '#7a55b0', stripe: '#f2d9ff', trim: '#f2d9ff', shorts: '#3b3f52', accent: '#e8553d' }, hair: 'curls', hat: 'bandana', top: 'vest', sleeve: 'none', legs: 'trousers', feet: 'boot', face: { eyes: 'almond', brows: 'thick', lashes: true } },
  iwan:   { palette: { skin: '#f3cba8', skinShade: '#dba483', hair: '#2a2420', shirt: '#2c4f73', stripe: '#c3d3dc', trim: '#c3d3dc', shorts: '#2b3440', accent: '#ffd23c' }, hair: 'tousle', hat: false, top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'almond', brows: 'soft', beard: 'stubble' } },
  nell:   { palette: { skin: '#8a563a', skinShade: '#70422c', hair: '#8a8580', shirt: '#d8443c', stripe: '#fff6dc', trim: '#fff6dc', shorts: '#2b3440', accent: '#2f9c98' }, hair: 'pony', hat: 'cap', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'arched', lashes: true } },
  tilda:  { palette: { skin: '#d6a06c', skinShade: '#b97f50', hair: '#4a2a1a', shirt: '#f2b93b', stripe: '#fff6dc', trim: '#fff6dc', shorts: '#1f7a78', accent: '#7d2f24' }, hair: 'bob', hat: 'bandana', top: 'camp', sleeve: 'short', legs: 'trousers', feet: 'sandal', face: { eyes: 'almond', brows: 'soft', lashes: true } },
  peter:  { palette: { skin: '#f0b888', skinShade: '#d9946a', hair: '#b8b2aa', shirt: '#465c6e', stripe: '#c3d3dc', trim: '#c3d3dc', shorts: '#3a3028', accent: '#d8a83a' }, hair: 'crop', hat: true, top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'round', brows: 'thick', nose: 'broad', beard: 'stubble' } },
  rosa:   { palette: { skin: '#c48a5c', skinShade: '#a56e44', hair: '#1c1613', shirt: '#27b3a6', stripe: '#ffe9d6', trim: '#ffe9d6', shorts: '#6b4a32', accent: '#f0705a' }, hair: 'pony', hat: false, top: 'vest', sleeve: 'none', legs: 'shorts', feet: 'boot', face: { eyes: 'almond', brows: 'arched', lashes: true } },
};
export function buildPerson(look) { return personOf(buildCharacter({ kit: false, ...look })); }
/** The same person in slices (character.js buildCharacterSteps, the very rig): step(ms) until true, then finish() returns what buildPerson returns. */
export function buildPersonSteps(look) { const job = buildCharacterSteps({ kit: false, ...look }); let pr = null; return { step: job.step, finish() { if (!pr) pr = personOf(job.finish()); return pr; } }; }
function personOf(rig) {
  rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return { rig, anim: createAnimator(rig), S: { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 } };
}

export function createRescues({ scene, world, state, player, boat, ocean = null, weather = null, camera = null, net = null, journal = null,
  getTides = () => null, getTown = () => null } = {}) {
  const roster = getRoster(state);
  const savedFns = [];
  let R = null, g0 = null;
  const save = () => {
    if (!state.g.people || typeof state.g.people !== 'object') state.g.people = {};
    if (state.g !== g0 || !R || state.g.people.r !== R) { g0 = state.g; R = state.g.people.r = cleanRescueSave(state.g.people.r); drop(); }
    return R;
  };
  // (a toast's title is a <b> and its text a <span> after it: a line break between them, as other toasts have; spoken plain, a full stop)
  const say = (html, secs = 6) => { html = String(html).replace(/(<\/b>[^<]*)<span>/, '$1<br><span>'); if (journal && journal.toast) journal.toast(html, secs); else if (player.say) player.say(html.replace(/<br>/g, '. ').replace(/<[^>]+>/g, ''), player._t); };
  const isGuest = () => !!(net && net.mode === 'guest');
  const hourAbs = () => (state.g.day - 1) * 24 + state.hour();
  const reef = () => (world.reef && Number.isFinite(world.reef.x) ? world.reef : null);
  const tidePh = () => { try { const T = getTides(); return T ? T.phase() : null; } catch (e) { return null; } };
  const wxAt = (x, z) => { try { return weather && weather.at ? weather.at(x, z).kind : 'calm'; } catch (e) { return 'calm'; } };
  const focus = () => (player.mode === 'helm' ? boat.position : player.position);

  // ───────── putting a boat in trouble ─────────
  function start(kind, ref, site) {
    const r = save(), s = SITES[ref];
    r.inc = { id: ref + '-' + state.g.day, kind, ref, x: site.x, z: site.z, h: site.h, type: s.type, step: 0, born: hourAbs(), seen: false, near: false,
      sink: TUNE.sinkSeconds, towing: false, pump: 0, taken: 0, wx: wxAt(site.x, site.z) };   // wx: the weather where she was found (achievements.js)
    r.n++;
    drop();
  }
  function hourly() {
    if (isGuest()) return;
    const r = save(), hk = Math.floor(hourAbs());
    if (hk === r.lastCheck) return;
    r.lastCheck = hk;
    const inc = r.inc;
    if (inc) {   // a boat nobody reached is gone after a while (a sinking one has its own clock once seen)
      if (!inc.near && !SITES[inc.ref].quest && hourAbs() - inc.born > TUNE.expireHours) {
        if (inc.seen) say(`<b>${esc(incidentInfo(inc.kind, inc.ref).boat.replace(/^the /, 'The '))}</b><span>Another boat reached her first. Her people are safe.</span>`);
        endIncident(false, true);
      }
      return;
    }
    const f = focus();
    const pick = pickIncident({ day: state.g.day, hour: state.hour(), saved: r.saved, ships: r.ships, fail: r.fail, px: f.x, pz: f.z, wxAt, tide: tidePh(), reef: reef() });
    if (pick) start(pick.kind, pick.ref, pick.site);
  }
  function endIncident(ok, quiet = false) {
    const r = save(), inc = r.inc; if (!inc) return;
    if (!ok) r.fail[inc.ref] = state.g.day;
    else if (inc.kind === 'ship') r.ships[inc.ref] = state.g.day;
    r.inc = null; drop(); unmark();
    if (!quiet) state.emit('change');
  }

  // ───────── the scene: the boat, her people, the signs ─────────
  let built = null;
  const sceneGroup = new THREE.Group(); sceneGroup.name = 'rescue'; scene.add(sceneGroup);
  const flagMat = new THREE.MeshBasicMaterial({ color: 0xd8302a, side: THREE.DoubleSide });
  const flareMat = new THREE.MeshBasicMaterial({ color: 0xff4a30, toneMapped: false });
  const lineMat = new THREE.LineBasicMaterial({ color: 0xe2d2a6 }), poleMat = new THREE.MeshBasicMaterial({ color: 0x6b4c32 });
  const flareGeo = new THREE.SphereGeometry(1, 8, 6), flagGeo = new THREE.PlaneGeometry(0.9, 0.55).translate(0.45, 0, 0);
  const poleGeo = new THREE.CylinderGeometry(0.03, 0.03, 2.4, 5).translate(0, 1.2, 0);
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  // The boat and her people are made in slices as you come within buildDist (they were made in one frame: a hull and up to four whole people).
  // Near by (a jump, an incident that starts beside you) what is left is made at once.
  const NEAR_NOW = 250; let prep = null, sliceMs = 1e9;
  const keyOf = (inc) => `${inc.ref} ${inc.kind} ${inc.type} ${inc.taken || 0}`;
  function* partsOf(inc) {
    const info = incidentInfo(inc.kind, inc.ref);
    const T = yield* traderSteps(inc.kind === 'crew' ? '#e9e0c8' : '#d9cfb3', ['#6a4a36', '#2f4a5e', '#7a2f2a', '#3b3b40', '#4d6b4a'][hashInt(inc.ref.length * 7 + inc.ref.charCodeAt(0)) % 5], 40 + inc.ref.length), people = [];
    for (let i = 0; i < (inc.kind === 'crew' ? 1 : info.people) - (inc.taken || 0); i++) {
      yield; const job = buildPersonSteps(inc.kind === 'crew' ? LOOKS[inc.ref] : HANDS[i % HANDS.length]); while (!job.step(sliceMs)) yield;
      yield; people.push(job.finish());
    }
    return { T, people };
  }
  /** Builds for about ms; true once the parts are made. */
  function stepParts(inc, ms) {
    const key = keyOf(inc), t0 = performance.now(); if (!prep || prep.key !== key) prep = { key, gen: partsOf(inc), made: null };
    while (!prep.made) { sliceMs = ms - (performance.now() - t0); if (!(sliceMs > 0)) return false; const q = prep.gen.next(); if (q.done) prep.made = q.value; }
    return true;
  }
  function buildSoon(inc, d) {
    if (d < NEAR_NOW) { build(inc); return; }
    let done = false; frameBudget.run('rescue', 1.5, (ms) => { done = stepParts(inc, ms); }, { d }); if (done) build(inc);
  }
  function build(inc) {
    const info = incidentInfo(inc.kind, inc.ref), s = SITES[inc.ref], sc = TUNE.scale; stepParts(inc, 1e9); const { T, people: made } = prep.made; prep = null;
    const root = new THREE.Group(); root.name = 'rescue-' + inc.ref;
    T.root.scale.setScalar(sc); root.add(T.root);
    for (const p of T.pivots) p.g.visible = !!s.sails;
    swingSync(T.hull);   // her hull and sails are one mesh (trader-boat.js)
    const flag = new THREE.Group(); flag.position.set(0.3, 0.95, -2.9); root.add(flag);   // a red cloth on an oar at the stern
    flag.add(new THREE.Mesh(poleGeo, poleMat));
    const cloth = new THREE.Mesh(flagGeo, flagMat); cloth.position.y = 2.2; flag.add(cloth);
    const people = [];
    const n = inc.kind === 'crew' ? 1 : info.people;
    for (let i = 0; i < n - (inc.taken || 0); i++) {
      const pr = made[i];
      pr.rig.root.position.set((i - (n - 1) / 2) * 0.6, 0.72, -2.2 + (i % 2) * 0.5); pr.rig.root.rotation.y = Math.PI * (i % 2 ? 0.8 : -0.85);
      root.add(pr.rig.root); people.push(pr);
    }
    let smoke = null;
    if (inc.type === 'wreck') { smoke = plume(inc.x, 0, inc.z, { count: 30, rise: 27, spread: 2.2, size: [4, 19], life: 14, opacity: 0.6, color: '#77746f', lean: 1.2, name: 'rescue-smoke' }); sceneGroup.add(smoke.obj); }
    const flare = new THREE.Mesh(flareGeo, flareMat); flare.visible = false; flare.name = 'rescue-flare'; sceneGroup.add(flare);
    const tow = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), lineMat);
    tow.frustumCulled = false; tow.visible = false; sceneGroup.add(tow);
    let anchor = null;
    if ((s.help || []).includes('dive')) {   // the Linen Gull: her anchor under a fallen trunk, ahead of the bow
      anchor = new THREE.Group();
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.35, 7, 7).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5a4632 }));
      const fl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.5), new THREE.MeshLambertMaterial({ color: 0x3a3a3a })); fl.position.set(0.4, 0.2, 0);
      anchor.add(log, fl); sceneGroup.add(anchor);
    }
    sceneGroup.add(root);
    let sea = null; if (ocean && ocean.hulls && ocean.hulls.add) { const P = traderProfile(), d = P.data.map((v, i) => (i % 4 === 3 ? v : v * sc)); sea = ocean.hulls.add({ object: root, profile: { z0: P.z0 * sc, z1: P.z1 * sc, data: d } }); }   // she is solid, and the sea parts round her
    built = { inc, info, root, sea, T, flag, cloth, people, smoke, flare, tow, anchor, flareT: 3, flareAge: 9, x: inc.x, z: inc.z, h: inc.h, sw: null, target: null };
    place(0, 0);
  }
  function drop() {
    prep = null; if (!built) return;
    const B = built; built = null; if (B.sea) B.sea.remove();
    for (const o of [B.root, B.smoke?.obj, B.flare, B.tow, B.anchor]) if (o && o.parent) o.parent.remove(o);
    B.root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry !== flareGeo && o.geometry !== flagGeo && o.geometry !== poleGeo) o.geometry.dispose(); });
    if (B.tow) B.tow.geometry.dispose(); if (B.smoke) B.smoke.dispose();
    if (B.anchor) B.anchor.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    if (B.sw && B.sw.rig.root.parent) B.sw.rig.root.parent.remove(B.sw.rig.root);
  }
  function place(dt, t) {
    const B = built, inc = B.inc, s = SITES[inc.ref];
    const wy = ocean && ocean.heightAt ? ocean.heightAt(B.x, B.z, t) : 0;
    let y = wy, pitch = Math.sin(t * 0.9 + 1) * 0.03, roll = Math.sin(t * 0.7) * 0.05;
    if (inc.type === 'wreck') { const gy = world.groundAt(B.x, B.z); y = Math.max(gy + 0.4, wy - 0.35); roll = s.heel || 0.3; pitch = 0.05; }
    else if (inc.type === 'sinking') { const k = 1 - Math.max(0, inc.sink) / TUNE.sinkSeconds; y = wy - 0.25 - 1.4 * k; pitch = -0.06 - 0.22 * k; }
    if (B.sea) B.sea.solid = !inc.towing && inc.type !== 'wreck';   // (on your towline she follows close; aground the reef under her stops you)
    _e.set(pitch, B.h, roll, 'YXZ');
    B.root.position.set(B.x, y, B.z); B.root.quaternion.setFromEuler(_e);
    if (inc.type !== 'wreck') { const full = inc.type === 'sinking'; floatOn(B.root, ocean, t, B.x, B.z, B.h, full ? SUNK_FLOAT : ADRIFT_FLOAT); if (full) { _q.setFromAxisAngle(_xAxis, pitch); B.root.quaternion.multiply(_q); } B.root.position.y += y - wy; }   // (on the water under her: the fuller she is the slower she answers it)
    B.cloth.rotation.y = Math.sin(t * 5.3) * 0.35 + 0.4;
    // people wave (the last one on the boat), and stand still otherwise
    for (let i = 0; i < B.people.length; i++) {
      const pr = B.people[i];
      if (dt > 0 && camDist(B.x, B.z) < 120) pr.anim.update(dt, t, pr.S);
      if (i === 0 && !inc.near) { pr.rig.R.sh.rotation.z = -2.5 + Math.sin(t * 6) * 0.35; pr.rig.R.el.rotation.x = -0.3; }
    }
    if (B.anchor) { const a = B.h, ax = B.x + Math.sin(a) * 7, az = B.z + Math.cos(a) * 7; B.anchor.position.set(ax, world.groundAt(ax, az) + 0.25, az); B.anchor.rotation.y = a; }
  }
  const camDist = (x, z) => Math.hypot((camera ? camera.position.x : focus().x) - x, (camera ? camera.position.z : focus().z) - z);
  function signs(dt, t, night) {
    const B = built, inc = B.inc;
    // smoke: a slow column, leaning downwind
    if (B.smoke) {
      const w = weather?.state?.wind, dir = w ? w.dir : 0, k = 0.09 * Math.min(w ? w.speed : 4, 12);
      B.smoke.obj.position.set(B.x, B.root.position.y + 1.2, B.z); B.smoke.wind(Math.sin(dir) * k, Math.cos(dir) * k); B.smoke.update(dt, t);
    }
    // flares: one every 25 s (every 12 s at night) until you are close; it climbs, hangs and falls
    B.flareT -= dt; B.flareAge += dt;
    if (!inc.near && B.flareT <= 0) { B.flareT = night ? 12 : 25; B.flareAge = 0; }
    const a = B.flareAge, on = a < 7;
    B.flare.visible = on;
    if (on) {
      const hgt = a < 1.6 ? a / 1.6 * 70 : 70 - (a - 1.6) * 6;
      B.flare.position.set(B.x + a * 2, B.root.position.y + hgt, B.z);
      B.flare.scale.setScalar(Math.max(0.5, camDist(B.x, B.z) * 0.0045) * (a > 6 ? (7 - a) : 1));
    }
  }

  // ───────── map marker ─────────
  let marked = null;
  function mark(inc) {
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    unmark(); marked = { id: 'rescue', kind: 'landmark', name: 'A boat in trouble', x: inc.x, z: inc.z, always: true }; world.mapPlaces.push(marked);
  }
  function unmark() { if (!marked || !Array.isArray(world.mapPlaces)) { marked = null; return; } const i = world.mapPlaces.indexOf(marked); if (i >= 0) world.mapPlaces.splice(i, 1); marked = null; }

  // ───────── what E does here ─────────
  const ACT = { crew: 'E take the crew aboard', swim: 'E help them into the water', tow: 'E pass a towline', pump: 'E pass a pump across', cut: 'E cut the trailing rigging free', dive: 'E free the anchor', waitTide: 'Wait for the flood to lift her' };
  let action = null;   // the action E would do now, or null
  const hull = () => (boat.hullBow ?? 3.5), STERN = 3.3;   // (every hull has her stern 3.3 m aft of her origin, ship.js hullMaskProfile; only the bow is further on a longer boat: the towline is made fast at the stern)
  function nowAction() {
    const inc = isGuest() ? gInc : save().inc; if (!inc || !built) return null;
    const step = built.info.help[inc.step]; if (!step) return null;
    const m = player.mode, bd = Math.hypot(boat.position.x - built.x, boat.position.z - built.z);
    const pd = Math.hypot(player.position.x - built.x, player.position.z - built.z);
    if (built.sw) return null;   // already swimming someone back
    if (step === 'dive') {
      if (m !== 'dive' && m !== 'swim') return null;
      const a = built.h, ax = built.x + Math.sin(a) * 7, az = built.z + Math.cos(a) * 7;
      return Math.hypot(player.position.x - ax, player.position.z - az) < TUNE.diveReach && (m === 'dive' || player.depth > TUNE.diveDepth) ? 'dive' : null;
    }
    if ((m === 'helm' || m === 'crew') && bd < TUNE.alongside + hull() && Math.abs(boat.speed) < TUNE.alongsideSpeed && !player.indoors) {
      if (step === 'tow' && SITES[inc.ref].flood) { const ph = tidePh(); if (ph != null && (ph >= 0.5 || (TIDE_SEA.on && ph < 0.15))) return 'waitTide'; }
      if (step === 'tow' && inc.towing) return null;
      if (step === 'pump' && inc.pump > 0) return null;
      return step;
    }
    if (m === 'swim' && step === 'crew' && pd < TUNE.swimReach + 2) return 'swim';
    return null;
  }
  function act(a, t) {
    if (isGuest()) { guestAct(a); return; }
    const r = save(), inc = r.inc, info = incidentInfo(inc.kind, inc.ref);
    if (a === 'waitTide') { say(`<b>${esc(cap(info.boat))}</b><span>She is hard aground. Wait for the flood to lift her.</span>`); return; }
    if (a === 'crew') { if (t !== 0) state.emit('rescue-aboard', { by: (net && net.selfPeer) || 'self', ref: inc.ref }); takeAboard(info.people - (inc.taken || 0)); return; }   // t 0: a guest's request (below)
    if (a === 'swim') {   // the first person on board goes into the water with you
      const pr = built.people.shift(); if (!pr) return;
      pr.rig.root.parent.remove(pr.rig.root); scene.add(pr.rig.root); built.sw = pr;
      say(`<b>${esc(info.name)}</b><span>Swim back to your boat. They will hold on.</span>`);
      return;
    }
    if (a === 'tow') { inc.towing = true; built.tow.visible = true; say(`<b>Towline across</b><span>Tow her to ${esc(towTarget(inc).name)}. Keep your speed down.</span>`); return; }
    if (a === 'pump') { inc.pump = 0.001; say(`<b>Pump across</b><span>Stay alongside while they pump her out.</span>`); return; }
    if (a === 'cut') { say(`<b>Rigging cut free</b><span>The mast and the strip of sail drift clear.</span>`); nextStep(); return; }
    if (a === 'dive') { say(`<b>Anchor free</b><span>The anchor comes out from under the trunk.</span>`); nextStep(); return; }
    void t;
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function takeAboard(n, fromGuest = false) {
    const r = save(), inc = r.inc; if (!inc) return;
    inc.taken = (inc.taken || 0) + n;
    if (built && !fromGuest) for (const pr of built.people.splice(0, n)) if (pr.rig.root.parent) pr.rig.root.parent.remove(pr.rig.root);
    if (built && built.sw && n > 0 && !fromGuest) { if (built.sw.rig.root.parent) built.sw.rig.root.parent.remove(built.sw.rig.root); built.sw = null; }
    if (inc.kind === 'crew') { rescued(inc.ref); return; }
    if (inc.taken >= incidentInfo(inc.kind, inc.ref).people) nextStep();
  }
  function nextStep() {
    const r = save(), inc = r.inc, info = incidentInfo(inc.kind, inc.ref);
    inc.step++; inc.pump = 0;
    if (inc.step >= info.help.length) {
      const pay = TUNE.reward[info.help[info.help.length - 1]] || 0, quest = SITES[inc.ref].quest;   // (a quest pays by itself: quests.js finish)
      if (pay && !quest) state.addMoney(pay);
      if (pay && !quest) for (const peer of joiners(inc)) coopHub.inst.grant(peer, 'coins', pay, `${cap(info.boat)}: the skipper pays you ${pay} coins.`.slice(0, 64));
      if (!quest) say(`<b>${esc(info.name)}</b><span>${esc(info.thanks)}${pay ? ` The skipper pays you ${pay} coins.` : ''}</span>`, 8);
      state.emit('rescue', { kind: 'ship', ref: inc.ref, people: info.people, taken: inc.taken | 0, wx: inc.wx || null, tow: info.help.includes('tow'), quest: !!quest });
      endIncident(true);
    }
  }
  function rescued(id) {
    const r = save(), c = CREW.find((o) => o.id === id);
    r.saved[id] = state.g.day;
    const m = roster.add({ id, name: c.name, source: 'rescue', status: 'crew', job: null }) || roster.get(id);
    if (m && m.status !== 'crew') roster.setStatus(id, 'crew');
    say(`<b>${esc(c.name)} is aboard</b><span>Rescued from the ${esc(SITES[id].boat)}. Open the People page in your journal (J) to give ${esc(c.name)} a station.</span>`, 8);
    if (r.inc) for (const peer of joiners(r.inc)) coopHub.inst.grant(peer, 'note', 0, `${c.name} is aboard, rescued from the ${SITES[id].boat}.`.slice(0, 64));
    state.emit('rescue', { kind: 'crew', ref: id, people: 1, taken: 1, wx: r.inc ? r.inc.wx || null : null, tow: false });
    endIncident(true);
    for (const fn of savedFns) { try { fn(roster.get(id)); } catch (e) { console.error(e); } }
    state.save();
  }
  function towTarget(inc) {
    let to = SITES[inc.ref].to || {};
    if (to.by) { const q = state.g.quests && state.g.quests.d && state.g.quests.d[to.by], p = to[q && q.c] || to.b; to = { ...to, at: p }; }   // (the landing marked in an earlier quest)
    if (to.quay) { const T = getTown(), q = T && T.layout && T.layout.spots && T.layout.spots.quayEnd; return q ? { x: q.x, z: q.z, r: 40, name: to.name } : { ...HARBOUR, r: TUNE.towArrive, name: to.name }; }
    if (to.harbour) return { ...HARBOUR, r: TUNE.towArrive, name: to.name };
    const p = siteXZ(to); return { x: p.x, z: p.z, r: to.r || TUNE.towArrive, name: to.name };
  }

  if (player) {   // E and the prompt: in front of whatever is there (only while an action applies)
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const mineI = (t) => { if (action && player.prompt === ACT[action] && action !== 'waitTide') { act(action, t); return true; } if (action === 'waitTide' && player.prompt === ACT.waitTide) { act('waitTide', t); return true; } return otherI ? otherI(t) : false; };
    const mineN = () => {
      if (otherN) otherN();
      action = nowAction();
      if (action && (isPlainPrompt(player.prompt) || (isGuest() && !/^E /.test(player.prompt)))) player.prompt = ACT[action];   // a guest on deck: over crew.js's "Ana has the helm"
      else if (action && player.prompt !== ACT[action]) action = null;
    };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }

  // ───────── co-op (coophome.js) ─────────
  let gc = 0, gcRef = '', pubT = 0;
  const acted = new Set();   // host: guests who helped with the incident now
  function joiners(inc) {
    const C = coopHub.inst; if (!C || C.mode !== 'host') return [];
    const players = C.guests().map((i) => { const pl = i.p && i.p.pl, on = pl && (pl.m === 'crew' || pl.m === 'helm');
      return { peer: i.peer, role: 'guest', x: on ? boat.position.x : pl ? +pl.x : NaN, z: on ? boat.position.z : pl ? +pl.z : NaN }; });
    return rescueJoiners(players, inc.x, inc.z, acted);
  }
  function hostCoop(dt) {
    const C = coopHub.inst; if (!C || C.mode !== 'host') return;
    const inc = save().inc;
    if (!inc || inc.ref !== gcRef) { gc = 0; gcRef = inc ? inc.ref : ''; acted.clear(); }
    if ((pubT -= dt) > 0) return; pubT = 0.25;
    C.publish('rs', encodeRescue(inc, gc));
  }
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (!req || req.k !== 'rsc' || isGuest() || !net || net.mode !== 'host') return;
    const r = save(), inc = r.inc; if (!inc || req.r !== inc.ref) return;
    acted.add(peer);
    if (!built) build(inc);
    const info = incidentInfo(inc.kind, inc.ref), step = info.help[inc.step], C = coopHub.inst, who = C ? C.peerName(peer) : 'Your friend';
    if (req.a === 'swim') { if (step !== 'crew') return; gc++; const pr = built.people.shift(); if (pr && pr.rig.root.parent) pr.rig.root.parent.remove(pr.rig.root); say(`<b>${esc(info.name)}</b><span>${esc(who)} swims one of them back to the boat.</span>`); return; }
    if (req.a === 'in') { if (gc > 0) gc--; if (step === 'crew') { state.emit('rescue-aboard', { by: peer, ref: inc.ref }); takeAboard(1, true); } return; }
    if (req.a === step && ['crew', 'tow', 'pump', 'cut', 'dive'].includes(step)) {
      if (step === 'tow' && inc.towing) return; if (step === 'pump' && inc.pump > 0) return;
      say(`<b>${esc(who)}</b><span>${esc({ crew: 'takes the crew aboard.', tow: 'passes a towline across.', pump: 'passes a pump across.', cut: 'cuts the trailing rigging free.', dive: 'frees the anchor.' }[step])}</span>`, 4);
      if (step === 'crew') state.emit('rescue-aboard', { by: peer, ref: inc.ref });
      act(step, 0);
    }
  });
  // a guest: the host's incident, drawn and joined
  let gInc = null, gMarked = false;
  const total = (inc) => (inc.kind === 'crew' ? 1 : incidentInfo(inc.kind, inc.ref).people);
  function guestAct(a) {
    const inc = gInc, C = coopHub.inst; if (!inc || !C || !built) return;
    const info = incidentInfo(inc.kind, inc.ref);
    if (a === 'waitTide') { say(`<b>${esc(cap(info.boat))}</b><span>She is hard aground. Wait for the flood to lift her.</span>`); return; }
    if (a === 'swim') {
      const pr = built.people.shift(); if (!pr) return;
      pr.rig.root.parent.remove(pr.rig.root); scene.add(pr.rig.root); built.sw = pr;
      C.send('rsc', { a: 'swim', r: inc.ref });
      say(`<b>${esc(info.name)}</b><span>Swim back to the boat. They will hold on.</span>`);
      return;
    }
    C.send('rsc', { a, r: inc.ref });
    say(`<b>${esc(info.name)}</b><span>${esc({ crew: 'You help them aboard.', tow: `Towline across. Tow her to ${towTarget(inc).name}, slowly.`, pump: 'Pump across. Stay alongside while they pump her out.', cut: 'You cut the trailing rigging free.', dive: 'You free the anchor.' }[a] || '')}</span>`);
  }
  function guestUpdate(dt, t) {
    const C = coopHub.inst, g = C ? decodeRescue(C.hostW('rs')) : null;
    if (!g || !SITES[g.ref]) { if (gInc) { drop(); unmark(); gInc = null; gMarked = false; } return; }
    if (!gInc || gInc.ref !== g.ref) { drop(); unmark(); gMarked = false; gInc = { id: g.ref + '-host', kind: g.kind, ref: g.ref, x: g.x, z: g.z, h: g.h, type: SITES[g.ref].type, step: 0, born: 0, seen: false, near: false, sink: g.sink, towing: false, pump: 0, taken: 0 }; }
    const inc = gInc;
    inc.step = g.step; inc.taken = g.taken; inc.towing = g.towing; inc.sink = g.sink; inc.seen = g.seen; inc.pump = g.pump; inc.x = g.x; inc.z = g.z; inc.h = g.h;
    const f = focus(), d = Math.hypot(f.x - inc.x, f.z - inc.z), info = incidentInfo(inc.kind, inc.ref);
    if (inc.seen && !gMarked) { gMarked = true; mark(inc); say(`<b>A boat in trouble</b><span>${esc(cap(info.boat))} is in trouble to the ${bearingWord(f.x, f.z, inc.x, inc.z)}, about ${kmText(d)} off. It is marked on your map.</span>`, 8); }
    if (!built && d < TUNE.buildDist) buildSoon(inc, d);
    else if (built && d > TUNE.dropDist && !inc.towing) drop();
    if (!built) return;
    built.inc = inc;
    const k = Math.min(1, dt * 4); built.x += (inc.x - built.x) * k; built.z += (inc.z - built.z) * k; built.h += wrapPi(inc.h - built.h) * k;
    const want = Math.max(0, total(inc) - inc.taken - Math.max(g.gc, built.sw ? 1 : 0));
    if (built.people.length > want) for (const pr of built.people.splice(0, built.people.length - want)) if (pr.rig.root.parent) pr.rig.root.parent.remove(pr.rig.root);
    else if (built.people.length < want && !built.sw) { drop(); build(inc); }
    if (!inc.near && d < 60) { inc.near = true; say(inc.kind === 'crew' ? `<b>${esc(info.name)}</b><span>“${esc(info.call)}”</span>` : `<b>${esc(info.name)}</b><span>On arrival: ${esc(info.arrival)} Help: ${esc(info.helpText)}</span>`, inc.kind === 'crew' ? 7 : 10); }
    built.tow.visible = inc.towing;
    if (inc.towing) {
      const h = boat.heading, pa = built.tow.geometry.attributes.position;
      pa.setXYZ(0, boat.position.x - Math.sin(h) * (STERN + 0.3), 0.9, boat.position.z - Math.cos(h) * (STERN + 0.3));
      pa.setXYZ(1, built.x + Math.sin(built.h) * 3.6, 0.9, built.z + Math.cos(built.h) * 3.6); pa.needsUpdate = true;
    }
    if (built.sw) {   // swimming one of them back to the host's boat
      const pr = built.sw, fx = Math.sin(player.facing), fz = Math.cos(player.facing), tx = player.position.x - fx * 1.3, tz = player.position.z - fz * 1.3;
      pr.rig.root.position.set(tx, (ocean && ocean.heightAt ? ocean.heightAt(tx, tz, t) : 0) - 1.25, tz); pr.rig.root.rotation.y = player.facing; bodyWater.step(pr.bw ??= {}, pr.rig, 'swim', dt, t);
      if (Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < TUNE.swimHome + hull() || player.mode === 'helm' || player.mode === 'crew') {
        if (pr.rig.root.parent) pr.rig.root.parent.remove(pr.rig.root); built.sw = null; C.send('rsc', { a: 'in', r: inc.ref });
        say(`<b>${esc(info.name)}</b><span>You help them up the side and aboard.</span>`);
      }
    }
    place(dt, t); signs(dt, t, state.isNight ? state.isNight() : false);
  }
  let wasGuest = false;

  // ───────── per frame ─────────
  let lastHour = -1, warnT = 0;
  const api = {
    get incident() { return isGuest() ? gInc : save().inc; },
    update(dt, t) {
      if (isGuest()) { wasGuest = true; guestUpdate(dt, t); return; }
      if (wasGuest) { wasGuest = false; drop(); unmark(); gInc = null; gMarked = false; }   // back to my own game
      hostCoop(dt);
      const r = save();
      const hk = Math.floor(hourAbs()); if (hk !== lastHour && !(guided() && noteHeld('rescue'))) { lastHour = hk; hourly(); }   // (the guided first hour holds new incidents, hour-flag.js; the hour's check is then made as soon as it is over)
      const inc = r.inc; if (!inc) { if (built) drop(); return; }
      const f = focus(), mine = Math.hypot(f.x - inc.x, f.z - inc.z);
      const d = net && net.mode === 'host' ? Math.min(mine, Math.hypot(boat.position.x - inc.x, boat.position.z - inc.z)) : mine;   // (co-op: a friend may have our boat there while we are ashore: she is there for the boat too, solid and found)
      if (!built && d < TUNE.buildDist) buildSoon(inc, d);
      else if (built && d > TUNE.dropDist && !inc.towing) drop();
      // first sight
      const night = state.isNight ? state.isNight() : false;
      if (!inc.seen || (inc.type === 'sinking' && !inc.run)) {
        const fog = weather && weather.state ? weather.state.fog : 0;
        let sight = fog > 0.5 ? TUNE.sightFog : night ? TUNE.sightNight : TUNE.sightDay;
        if (roster.at('look')) sight *= TUNE.lookoutSight;
        if (d < sight) inc.run = true;   // (sighted: a quest marks her as seen from the start, and her clock must wait till you are there to see her)
        if (d < sight && !inc.seen) {
          inc.seen = true; mark(inc);
          const sign = night ? 'A flare goes up' : inc.type === 'wreck' ? 'Smoke and a red flag' : 'A red distress flag';
          say(`<b>A boat in trouble</b><span>${sign} to the ${bearingWord(f.x, f.z, inc.x, inc.z)}, about ${kmText(mine)} off. It is marked on your map.</span>`, 8);
        }
      }
      // a sinking boat's clock runs from when she is first sighted, drawn or not: far off, or while she is still being made, it does not stand still
      if (inc.type === 'sinking' && inc.seen && (inc.run || inc.sink < TUNE.sinkSeconds) && inc.sink > 0 && !(inc.kind === 'ship' && inc.step > 0 && SITES[inc.ref].help[0] === 'pump')) {
        inc.sink -= dt; warnT -= dt;
        if (warnT <= 0) { warnT = inc.sink < 60 ? 15 : 45; const info = incidentInfo(inc.kind, inc.ref); say(`<b>${esc(cap(info.boat))} is going down</b><span>About ${Math.max(1, Math.ceil(inc.sink / 60))} minute${inc.sink > 60 ? 's' : ''} left to take her people off.</span>`, 5); }
        if (inc.sink <= 0) {
          const info = incidentInfo(inc.kind, inc.ref);
          say(`<b>${esc(cap(info.boat))} has gone down</b><span>A boat from Gullhaven picked up her people. They are safe.</span>`, 8);
          endIncident(false); return;
        }
      }
      if (!built) return;
      // reached
      if (!inc.near && d < 60) {
        inc.near = true;
        const info = incidentInfo(inc.kind, inc.ref);
        if (mine >= 60) { /* our friend is there and hears it (guestUpdate); we are not */ }
        else if (inc.kind === 'crew') say(`<b>${esc(info.name)}</b><span>“${esc(info.call)}”</span>`, 7);
        else say(`<b>${esc(info.name)}</b><span>On arrival: ${esc(info.arrival)} Help: ${esc(info.helpText)}</span>`, 10);
      }
      // pumping alongside
      if (inc.pump > 0) {
        const bd = Math.hypot(boat.position.x - built.x, boat.position.z - built.z);
        if (bd < TUNE.alongside + hull() + 4) { inc.pump += dt; if (inc.pump >= TUNE.pumpSeconds) { say('<b>Pumped out</b><span>The water is below the floorboards again.</span>'); nextStep(); return; } }
        else { inc.pump = 0; say('<b>The pump hose pulled out</b><span>Come back alongside and pass it across again.</span>'); }
      }
      // towing: she follows on the line
      if (inc.towing) {
        const h = boat.heading, L = TUNE.towLength + STERN + 3.6;
        const tx = boat.position.x - Math.sin(h) * L, tz = boat.position.z - Math.cos(h) * L;
        const dx = tx - built.x, dz = tz - built.z, dd = Math.hypot(dx, dz);
        if (dd > TUNE.towBreak) { inc.towing = false; built.tow.visible = false; say('<b>The towline parted</b><span>Come back alongside and pass another.</span>'); }
        else {
          const k = Math.min(1, dt * 0.8); built.x += dx * k; built.z += dz * k;
          const want = Math.atan2(boat.position.x - built.x, boat.position.z - built.z); built.h += wrapPi(want - built.h) * Math.min(1, dt * 0.9);
          inc.x = built.x; inc.z = built.z; inc.h = built.h; built.tow.visible = true;   // (also when she was made again under tow, from a save)
          const pa = built.tow.geometry.attributes.position;
          pa.setXYZ(0, boat.position.x - Math.sin(h) * (STERN + 0.3), 0.9, boat.position.z - Math.cos(h) * (STERN + 0.3));
          pa.setXYZ(1, built.x + Math.sin(built.h) * 3.6, 0.9, built.z + Math.cos(built.h) * 3.6); pa.needsUpdate = true;
          const T = built.target || (built.target = towTarget(inc));
          if (Math.hypot(built.x - T.x, built.z - T.z) < T.r) { inc.towing = false; built.tow.visible = false; nextStep(); return; }
        }
      }
      // swimming someone back
      if (built.sw) {
        const pr = built.sw, fx = Math.sin(player.facing), fz = Math.cos(player.facing);
        const tx = player.position.x - fx * 1.3, tz = player.position.z - fz * 1.3;
        pr.rig.root.position.set(tx, (ocean && ocean.heightAt ? ocean.heightAt(tx, tz, t) : 0) - 1.25, tz); pr.rig.root.rotation.y = player.facing; bodyWater.step(pr.bw ??= {}, pr.rig, 'swim', dt, t);
        if (player.mode !== 'swim' && player.mode !== 'dive' && player.mode !== 'helm' && player.mode !== 'crew') { /* on land: they wade out with you */ }
        if (Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < TUNE.swimHome + hull() || player.mode === 'helm' || player.mode === 'crew') takeAboard(1);
      }
      if (!built || !r.inc) return;   // taken aboard this frame
      place(dt, t); signs(dt, t, night);
    },
    force(ref) { const s = SITES[ref]; if (!s) return false; const kind = CREW.some((c) => c.id === ref) ? 'crew' : 'ship'; const r = save(); r.inc = null; drop(); start(kind, ref, siteXZ(s, reef())); return true; },
    clear() { const r = save(); r.inc = null; drop(); unmark(); },
    /** The boat a side quest wants out now (a QUEST_SITES id), or null: called a few times a second. She waits while another boat you have seen is
     *  in trouble; choosing how to help swaps her for the same boat with that help. */
    questBoat(ref) {
      if (isGuest()) return; const r = save(), inc = r.inc, mine = inc && SITES[inc.ref].quest;
      if (!ref || (inc && inc.ref === ref)) { if (!ref && mine) api.clear(); return; }
      if (inc && !mine && inc.seen) return;
      const keep = mine && inc.ref.slice(0, 3) === ref.slice(0, 3) ? { x: inc.x, z: inc.z, h: inc.h, near: inc.near } : null;
      r.inc = null; drop(); unmark(); start('ship', ref, keep || siteXZ(SITES[ref])); r.inc.seen = true; if (keep) r.inc.near = keep.near;   // (seen: quests.js marks her on the chart)
    },
    onSaved(fn) { savedFns.push(fn); },
    get built() { return built; },
    get action() { return action; },
    save,
  };
  state.on('load', () => { save(); unmark(); });
  return api;
}
