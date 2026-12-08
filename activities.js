// Tidewright activities (Phase 6, agent "world"): things to do in the world.
//
//   const act = createActivities({ state, world, weather, boat, player, schools, ocean, market, view })
//   act.update(dt, t, focus)      once per frame, after the animals; all time comes from the game clock (state.g.day, state.g.time)
//   act.status()                  what is going on, for tests and the journal
//   state.g.activities            everything saved (see defaults()); old saves load with the defaults
//
// This file has no three.js: the rules and the save live here and run in node (tests/world/activities-rules.mjs). What you
// see (pot and buoy, finds on the sand, floating logs, the bird on the rail, the beach fire) is drawn by activities-view.js,
// which createActivities drives through `view` (optional: without it everything still works, nothing is drawn).
//
//   1. Crab and lobster pots   2. Beachcombing   3. Floating logs and debris   4. Fish frenzies   5. Tired seabirds
//   6. Shaking trees           7. Campfire nights
// Every number you might want to tune is in TUNE below. Prices of finds are in FINDS (coins) and reach the market through
// FIND_PRICES (catch.js adds them to LOOT_PRICES). Text of finds and stories is from docs/drafts/campfire-beachcombing.md.
import SPECIES_DATA from './species/index.js';
import { ISLANDS, zoneAt, islandNear } from './atlas.js';
import { DAY_SECONDS } from './state.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hyp = Math.hypot;
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function hash3(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------------------------
// TUNE: every number of this module in one place (the economy agent can change them here)
// ---------------------------------------------------------------------------------------------
export const TUNE = {
  // 1. pots
  potPrice: 18,            // coins for one pot at the market's Shore tab
  potStart: 1,             // pots you own in a new game
  potMax: 4,               // pots you may own, and so set, at once
  potDepth: [1.5, 40],     // m of water a pot may be set in (the buoy line is about 1.3 x the depth; the flats are 1 to 4 m deep)
  potSpacing: 12,          // m between two of your pots
  potReach: 7,             // m from the boat a buoy can be hauled
  potSoak: 0.5,            // game days a pot must soak before it can be checked, and it must also be a new day
  potDaysCap: 3,           // days that add to the catch
  potPerDay: 1.6,          // animals per soaked day, on average
  potCatchMax: 5,          // animals in one pot
  potEmpty: 0.1,           // chance a pot comes up empty
  potSlope: 0.45,          // steepest bottom a pot sits on (rise over run)
  // 2. beachcombing
  stormOn: 0.55, stormOff: 0.2,       // weather.at(island).sigma: above stormOn is a storm, below stormOff it is over
  stormCheck: 2,           // s between looks at the weather of each island
  findsBase: 3,            // finds on a beach that has had no storm in your game
  findsStorm: [6, 12],     // finds after a storm: from + power * (to - from)
  findHeight: [0.45, 1.25],// m above the sea: the wrack line (shore.js draws its wrack line at about 0.75)
  findReach: 1.7,          // m to pick one up
  findNear: 220,           // m: finds are placed for an island once you are this close to its coast
  rareStorm: 2.2,          // a big storm makes rare finds this much likelier
  pocketStack: 10,         // commons of one kind in one pocket stack
  pocketMax: 40,           // commons in the pocket in all
  // 3. debris
  debrisCell: 420, debrisChance: 0.34, debrisMinDepth: 25, debrisMinCoast: 300, debrisSee: 160, debrisKinds: { small: 0.6, mahi: 0.28, turtle: 0.12 },
  // 4. frenzies
  frenzyBoil: 0.6, frenzySee: 1100, frenzyJoin: 55,
  // 5. seabirds
  birdSea: 450,            // m from land at least
  birdChancePerHour: 0.5,  // chance a tired bird comes in each game hour at sea (more in wind), 0 in calm and short of 1 knot
  birdWind: 8,             // m/s of wind that tires them
  birdStay: [0.25, 0.9],   // game hours it rides along (it leaves at once when you come close or go below)
  birdScare: 1.7,          // m: you walk this close and it flies
  // 6. trees
  palmReach: 2.4, palmRefresh: 3, palmCoconuts: [1, 3], palmGreen: 0.25,
  // 7. campfire
  fireWood: 2, fireHours: 6, fireReach: 3.6, fireWind: 0.5, fireRain: 0.55, sleepStorm: 0.55,
  // coins
  coconut: 3, greenCoconut: 2,
};

// ---------------------------------------------------------------------------------------------
// The save: state.g.activities
// ---------------------------------------------------------------------------------------------
export function defaults() {
  return { v: 1, pots: [], potsOwned: TUNE.potStart, potSeq: 1, stats: { potCatch: 0, hauls: 0, finds: 0, coconuts: 0, frenzies: 0, debris: 0, birds: 0, nights: 0, stories: 0, meals: 0 },
    beach: { gen: {}, taken: {}, power: {} }, pocket: {}, trees: {}, heard: [], fire: null, fireNight: null, seen: { debris: {}, bird: 0 } };
}
/** Make sure g.activities exists and has every field (old saves, hand-edited saves). Returns it. */
export function ensure(g) {
  const d = defaults(), a = g.activities && typeof g.activities === 'object' ? g.activities : (g.activities = d);
  for (const k of Object.keys(d)) if (a[k] === undefined || a[k] === null || typeof a[k] !== typeof d[k] || Array.isArray(a[k]) !== Array.isArray(d[k])) a[k] = d[k];
  for (const k of Object.keys(d.stats)) if (!Number.isFinite(a.stats[k])) a.stats[k] = 0;
  for (const k of Object.keys(d.beach)) if (!a.beach[k] || typeof a.beach[k] !== 'object') a.beach[k] = {};
  a.pots = a.pots.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.setAbs));
  a.potsOwned = clamp(Math.floor(a.potsOwned) || 0, a.pots.length, TUNE.potMax);
  if (!a.seen || typeof a.seen !== 'object') a.seen = d.seen;
  return a;
}
/** Game seconds since day 1, 00:00. */
export const absTime = (g) => (g.day - 1) * DAY_SECONDS + g.time;

// ---------------------------------------------------------------------------------------------
// 1. Crab and lobster pots
// ---------------------------------------------------------------------------------------------
// You own a few pots (the market's Shore tab sells them). On deck, away from the helm, E sets one over the side: it sinks on
// the bottom with a buoy at the surface. Come back the next game day and E hauls it: the catch is rolled from the species whose
// data says catch.trap, that live in this kind of bottom at this depth (rarer ones less often). Saved in state.g.activities.pots.
const TRAP_SPECIES = SPECIES_DATA.filter((e) => e.catch && e.catch.trap === true && !e.protected && Array.isArray(e.size) && Array.isArray(e.zones));
export const trapSpecies = () => TRAP_SPECIES.map((e) => e.id);
const RARITY_W = { common: 1, uncommon: 0.45, rare: 0.12, legendary: 0.03 };

/** What kind of bottom a pot at (x, z) sits on: the atlas zone, or, on an island's shelf, flats (shallow) or reef (deeper). null: nothing lives there. */
export function potZone(x, z, depth) {
  const k = zoneAt(x, z).kind;
  if (k && k !== 'open') return k === 'deep' ? null : k;
  const n = islandNear(x, z, 0);
  if (n.island && n.dist < 220) return depth < 6 ? 'flats' : 'reef';
  return null;
}
/** Where may a pot go? groundAt(x, z) is the seabed height (negative under water). Returns { ok, reason?, depth, zone }. */
export function potSpot(groundAt, x, z) {
  const h = groundAt(x, z), depth = -h;
  if (!(depth >= TUNE.potDepth[0])) return { ok: false, reason: depth <= 0 ? 'There is no water here to set a pot in.' : `The water is only ${depth.toFixed(1)} m deep here. A pot needs at least ${TUNE.potDepth[0]} m to stay covered at low tide.`, depth };
  if (depth > TUNE.potDepth[1]) return { ok: false, reason: `The bottom is ${Math.round(depth)} m down here. The buoy line would be too long to haul: set it in less than ${TUNE.potDepth[1]} m.`, depth };
  const e = 1.5, sl = hyp(groundAt(x + e, z) - groundAt(x - e, z), groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
  if (sl > TUNE.potSlope) return { ok: false, reason: 'The bottom slopes too steeply here. The pot would slide off into deeper water.', depth };
  const zone = potZone(x, z, depth);
  if (!zone) return { ok: false, reason: 'The bottom here is bare sand and open sea. Try the flats, the reef or the kelp.', depth };
  if (!potTable(zone, depth).length) return { ok: false, reason: 'Nothing that walks into a pot lives on this bottom.', depth, zone };
  return { ok: true, depth, zone };
}
/** The animals a pot can catch on this bottom: [{ sp, w }] (weights: rarity, and night animals count more because a pot soaks overnight). */
export function potTable(zone, depth) {
  const out = [];
  for (const sp of TRAP_SPECIES) {
    if (!sp.zones.includes(zone)) continue;
    const d = sp.depth || [0, 999]; if (depth < d[0] || depth > d[1]) continue;
    out.push({ sp, w: (RARITY_W[sp.rarity] ?? 0.5) * (sp.time === 'night' ? 1.6 : 1) });
  }
  return out;
}
/** Roll what is in a pot after `days` game days on the bottom. Deterministic from the pot. Returns [{ speciesId, name, length, weight }]. */
export function rollPot(pot, days) {
  const rng = mulberry(hash3(pot.id, Math.round(pot.setAbs / 60), 7) * 4294967296), table = potTable(pot.zone, pot.depth), out = [];
  if (!table.length || rng() < TUNE.potEmpty) return out;
  const n = clamp(Math.round(TUNE.potPerDay * Math.min(TUNE.potDaysCap, days) * (0.4 + rng() * 1.2)), 1, TUNE.potCatchMax);
  const total = table.reduce((a, q) => a + q.w, 0);
  for (let i = 0; i < n; i++) {
    let r = rng() * total, pick = table[0];
    for (const q of table) { r -= q.w; if (r <= 0) { pick = q; break; } }
    const sp = pick.sp, L = sp.size[0] + (sp.size[1] - sp.size[0]) * Math.pow(rng(), 1.4);
    out.push({ speciesId: sp.id, name: sp.name, length: +L.toFixed(3), weight: +((sp.weightK ?? 12) * L * L * L).toFixed(3) });
  }
  return out;
}
/** Can this pot be checked now? It must have soaked potSoak days and a new game day must have begun. */
export function potReady(pot, g) { return absTime(g) - pot.setAbs >= TUNE.potSoak * DAY_SECONDS && g.day > pot.setDay; }
export const potDays = (pot, g) => (absTime(g) - pot.setAbs) / DAY_SECONDS;

// ---------------------------------------------------------------------------------------------
// createActivities
// ---------------------------------------------------------------------------------------------
export function createActivities({ state, world, weather = null, boat = null, player = null, schools = null, ocean = null, market = null, view = null } = {}) {
  const G = () => ensure(state.g);
  const say = (text) => { if (player && player.say) player.say(text, player._t ?? 0); else state.emit('message', text); };
  const gnd = (x, z) => world.groundAt(x, z);
  const api = { TUNE };
  let T = 0;                                  // seconds since the module started (animation only; never game logic)

  // Boat-local position of a world point (boat frame as player.js: +x port, +z bow).
  const local = (x, z) => { const h = boat.heading, c = Math.cos(h), s = Math.sin(h), dx = x - boat.position.x, dz = z - boat.position.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };
  const world2 = (lx, lz) => { const h = boat.heading, c = Math.cos(h), s = Math.sin(h); return { x: boat.position.x + lx * c + lz * s, z: boat.position.z - lx * s + lz * c }; };
  /** Standing on deck, clear of the helm seat: where pots go over the side. */
  const onDeckStation = () => {
    if (!boat || !player || player.mode !== 'crew' || player.indoors) return null;
    const l = local(player.position.x, player.position.z);
    if (l.z < 0.6 || l.z > 2.6 || Math.abs(l.x) > 1.9) return null;
    return l;
  };

  // ---- 1. pots
  api.potsAvailable = () => { const a = G(); return a.potsOwned - a.pots.length; };
  api.buyPot = () => {
    const a = G();
    if (a.potsOwned >= TUNE.potMax) return { ok: false, reason: `You already own ${TUNE.potMax} pots, as many as you can look after.` };
    if (state.g.money < TUNE.potPrice) return { ok: false, reason: `Not enough money: a pot costs ${TUNE.potPrice} coins and you have ${state.g.money}.` };
    state.addMoney(-TUNE.potPrice); a.potsOwned++; state.emit('change'); return { ok: true };
  };
  /** Set a pot at (x, z). Returns { ok, reason?, pot? }. */
  api.setPot = (x, z) => {
    const a = G();
    if (a.potsOwned - a.pots.length <= 0) return { ok: false, reason: a.potsOwned ? 'All your pots are already down. Haul one first.' : 'You have no pot. The market sells them.' };
    const sp = potSpot(gnd, x, z); if (!sp.ok) return sp;
    for (const p of a.pots) if (hyp(p.x - x, p.z - z) < TUNE.potSpacing) return { ok: false, reason: `Another of your pots is only ${Math.round(hyp(p.x - x, p.z - z))} m away. Keep them ${TUNE.potSpacing} m apart.` };
    const pot = { id: a.potSeq++, x: +x.toFixed(2), z: +z.toFixed(2), depth: +sp.depth.toFixed(1), zone: sp.zone, setDay: state.g.day, setAbs: absTime(state.g), catch: null };
    a.pots.push(pot); view && view.potAdded && view.potAdded(pot); state.emit('change');
    return { ok: true, pot, text: `You set the pot in ${Math.round(pot.depth)} m of water on ${potZoneName(pot.zone)}. Come back tomorrow.` };
  };
  const potZoneName = (z) => ({ flats: 'seagrass and sand', reef: 'reef rock', kelp: 'kelp and rock', wreck: 'a sandy wreck field' }[z] || 'the bottom');
  /** Haul a pot (by id). Returns { ok, reason?, got: [...], left }. The animals go in the bag (or the hold); what does not fit stays in the pot. */
  api.haulPot = (id, { nearBoat = true } = {}) => {
    const a = G(), i = a.pots.findIndex((p) => p.id === id); if (i < 0) return { ok: false, reason: 'There is no such pot.' };
    const pot = a.pots[i];
    if (!pot.catch && !potReady(pot, state.g)) {
      const left = Math.max(0, TUNE.potSoak * DAY_SECONDS - (absTime(state.g) - pot.setAbs)) / DAY_SECONDS * 24;
      return { ok: false, reason: pot.setDay === state.g.day ? 'The pot has been down only a few hours. Leave it until tomorrow.' : `The pot needs about ${Math.max(1, Math.ceil(left))} more hours on the bottom.` };
    }
    if (!pot.catch) pot.catch = rollPot(pot, potDays(pot, state.g));
    const got = [];
    while (pot.catch.length) {
      const c = pot.catch[0], where = state.addCatch({ ...c, method: 'trap' }, { nearBoat });
      if (!where) break;
      pot.catch.shift(); got.push(c);
    }
    G().stats.potCatch += got.length;
    if (pot.catch.length) { say(`${got.length ? `Landed ${got.length}. ` : ''}Your bag and hold are full. The other ${pot.catch.length} stay in the pot: make room and haul it again.`); return { ok: true, got, left: pot.catch.length }; }
    a.pots.splice(i, 1); G().stats.hauls++; view && view.potRemoved && view.potRemoved(pot.id); state.emit('change');
    return { ok: true, got, left: 0, empty: !got.length };
  };
  const potText = (r) => {
    if (!r.got.length) return 'The pot comes up empty. Set it again, or try another bottom.';
    const names = {}; for (const c of r.got) names[c.name] = (names[c.name] || 0) + 1;
    return `In the pot: ${Object.entries(names).map(([n, k]) => (k > 1 ? `${n} (${k})` : n)).join(', ')}. The pot is back aboard.`;
  };
  const nearestPot = (x, z, r) => { let best = null, bd = r; for (const p of G().pots) { const d = hyp(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; };
  api.nearestPot = nearestPot;

  // ---- E key and prompt (chained in front of the others, like discs.js)
  const interactFns = [], nearFns = [];
  function hook() {
    if (!player) return;
    for (const [key, list] of [['onInteract', interactFns], ['onNear', nearFns]]) {
      const prev = Object.getOwnPropertyDescriptor(player, key);
      let other = prev && !prev.get ? prev.value : null;
      const inner = () => (prev && prev.get ? prev.get() : other);
      const mine = key === 'onInteract' ? (t) => { for (const f of list) if (f(t)) return true; return false; } : () => { for (const f of list) f(); };
      const fn = key === 'onInteract' ? (t) => mine(t) || (inner() ? inner()(t) : false) : () => { const f = inner(); if (f) f(); mine(); };
      Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
    }
  }
  api.onInteract = (f) => interactFns.push(f);
  api.onNear = (f) => nearFns.push(f);
  api.prompt = (text) => { if (!player.prompt) player.prompt = text; };

  api.onInteract(() => {
    const l = onDeckStation(); if (!l) return false;
    const near = nearestPot(boat.position.x, boat.position.z, TUNE.potReach + 3);
    if (near && hyp(near.x - boat.position.x, near.z - boat.position.z) <= TUNE.potReach + 1.5) {
      const r = api.haulPot(near.id); say(r.ok ? potText(r) : r.reason); return true;
    }
    if (api.potsAvailable() <= 0) return false;                 // nothing to set: E does what it did (over the side)
    const side = l.x >= 0 ? 1 : -1, p = world2(side * 3.2, l.z), r = api.setPot(p.x, p.z);
    say(r.ok ? r.text : r.reason); return true;
  });
  api.onNear(() => {
    const l = onDeckStation(); if (!l) return;
    const near = nearestPot(boat.position.x, boat.position.z, TUNE.potReach + 3);
    if (near && hyp(near.x - boat.position.x, near.z - boat.position.z) <= TUNE.potReach + 1.5) { player.prompt = potReady(near, state.g) || near.catch ? 'E haul the pot' : 'E look at the pot'; return; }
    if (api.potsAvailable() > 0) player.prompt = 'E set a pot over the side';
  });

  // ---- the market's Shore tab: buy pots (and, later, sell the pocket)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const shoreSections = [];
  api.addShoreSection = (fn) => shoreSections.push(fn);
  api.addShoreSection(() => {
    const a = G(), n = a.potsOwned, down = a.pots.length;
    return `<section class="twd-shop"><h3>Crab and lobster pots</h3>
      <p class="q">A pot sits on the bottom with a buoy on a line. Stand on deck, away from the helm, and press E to set one over the side, in ${TUNE.potDepth[0]} to ${TUNE.potDepth[1]} m of water on the flats, the reef or the kelp. Check it the next game day.</p>
      <div class="twd-row"><div><b>Pot</b><span>You own ${n} of ${TUNE.potMax}; ${down} ${down === 1 ? 'is' : 'are'} down.</span></div>
      <button class="${n < TUNE.potMax && state.g.money >= TUNE.potPrice ? 'go' : ''}" data-act="shore-buypot" data-key="sh-pot">Buy <small>${TUNE.potPrice}</small></button></div></section>`;
  });
  function shoreAct(a) {
    if (a === 'shore-buypot') { const r = api.buyPot(); return r.ok ? { note: `Bought a pot. You own ${G().potsOwned}.` } : { note: r.reason, bad: true }; }
    for (const f of api.shoreActs || []) { const r = f(a); if (r !== undefined) return r; }
    return undefined;
  }
  api.shoreActs = [];
  if (market && market.addTab) market.addTab({ id: 'shore', label: 'Shore', render: () => shoreSections.map((f) => f()).join(''), act: shoreAct });

  // ---- per frame
  const updaters = [];
  api.addUpdater = (f) => updaters.push(f);
  const loaders = [];
  api.onReload = (f) => loaders.push(f);
  function reload() {
    const a = G();
    if (view && view.reset) view.reset();
    for (const p of a.pots) view && view.potAdded && view.potAdded(p);
    for (const f of loaders) f();
  }
  api.update = (dt, t, focus) => {
    T += dt;
    if (view && view.update) view.update(dt, t, focus, { pots: G().pots, ready: (p) => potReady(p, state.g) || !!p.catch });
    for (const f of updaters) f(dt, t, focus);
  };
  api.status = () => { const a = G(); return { pots: a.pots.map((p) => ({ id: p.id, x: p.x, z: p.z, depth: p.depth, zone: p.zone, ready: potReady(p, state.g) })), potsOwned: a.potsOwned, stats: { ...a.stats } }; };
  api.reload = reload;
  state.on('load', reload);
  hook();
  G();
  reload();
  return api;
}

// ---------------------------------------------------------------------------------------------
// Prices of everything found (catch.js adds these to LOOT_PRICES, so the market's Sell tab and price list know them)
// ---------------------------------------------------------------------------------------------
export const FIND_PRICES = { 'loot-coconut': { base: TUNE.coconut, perKg: 0 }, 'loot-greencoconut': { base: TUNE.greenCoconut, perKg: 0 } };
