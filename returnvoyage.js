// Tidewright: the return voyage. From hour 40 (or once every quest is done) the two harbour boards offer up to three voyages back to coasts
// the captain knows: a short round near home, a return to the cold north or the coral islands, and a freight round for the big ships.
//   const voyages = createReturnVoyage({ state, player, boat, world, missions, journal, quests, get });   missions.js draws and ticks it
//   voyages.offered()              has this captain the voyages yet
//   voyages.cards(board)          the cards on a board ('gull' or 'home'), made from the saved seed
//   voyages.take(board, kind, lots) / putBack()      one voyage at a time; putting it back costs nothing
//   voyages.html(board) / act(name, data, board)     the section of the board panel
//   voyages.hudRow()              what to do next, for the row of jobs
//   voyages.complete() / marks()  is every quest done, and the captain's own marks (waterschart.js draws them in the museum)
// The rules below createReturnVoyage's line are pure, so node tests walk them (tests/voyage/return-node.mjs).
//
// Saved in state.g.rv (optional; old saves have none): { v: 1, seed, n: voyages finished, last: [[stop ids], ...], a: the voyage under way or null }
//   a: { k: kind, b: board, s: [[stop id, task id], ...], i: legs done, m: metres sailed on this leg, n: marks passed of a channel, lots: [..], boat }
// Names, distances and pay are not saved: they come from the stops, so a card never changes with the season, the tide or the prices.
// A leg is paid in the same step as i moves on and the game is saved, so it is paid once whatever happens in the middle.
import { ISLANDS as NEAR } from './atlas.js';
import { ONE, FAR_ISLANDS } from './oneworld.js';
import { playHours, partDone, PART } from './quest-parts.js';
import { QUESTS } from './quests.js';
import { SAY } from './quests-more.js';
import { TIERS } from './shipyard.js';
import { draftOf } from './damage-rules.js';

export const RV = {
  hours: 40,               // hours of play before the boards offer them
  base: 60, perKm: 55,     // coins of a leg: base + perKm for each straight km between the two stops
  lotKg: 100,              // kg of a lot of freight
  lotKm: 2.1,                // coins for each lot aboard, each km of a leg (tests/voyage/fee-table.mjs)
  reach: 75,               // m from the berth or from where she lies off: the ship is at this harbour
  under: 0.3,              // m of water a ship wants under her at a berth
  bigKg: 4000,             // a hold of this size: the freight round comes first on the board
  load: 140,               // m from the board's harbour to take freight in
  sailed: 0.7, slack: 260, // a leg counts as sailed at this part of the straight way, less the room about both ends
  jump: 400,               // m between two looks (half a second): she was moved, not sailed
  home: 10.5, alone: 12,   // km a short round may have with two places on the way; with one (Whalebone lies a little farther out)
};

// ---- the stops -----------------------------------------------------------------------------------------------------------------
// x, z in metres of the one sea. A harbour has a berth `at` and a place `off` it with 7 m of water, where the big ships lie.
// Tasks: call { say } lie at the harbour; go / shot / route are quest-parts.js' own steps; ice: a whale's picture, or the edge of the ice.
const K = 'Driftwood Key', at = (x, z) => [x, z];
export const STOPS = {
  key: { name: K, been: 'home', at: at(1, -51), off: at(1, -159), goods: 'flour, nails and lamp glass',
    tasks: [{ id: 'post', k: 'call', text: 'Bring the post in to the home dock.' }] },
  cliffs: { name: 'Gullhaven', been: 'cliffs', at: at(-1504, -3050), off: at(-1444, -2990), goods: 'timber, rope and roofing slate',
    tasks: [{ id: 'post', k: 'call', text: 'Bring the post in to the quay.' },
      { id: 'channel', quest: 'q01', k: 'route', on: 'boat', slow: 0, text: 'Come in to the quay by the channel you marked.',
        a: { pts: [at(-1506, -2940), at(-1513, -2988), at(-1514, -3032)], r: 16 }, b: { pts: [at(-1448, -2938), at(-1470, -2988), at(-1494, -3036)], r: 18 } }] },
  arch: { name: 'Gannet Arch', been: 'cliffs', at: at(-1100, -3633), tasks: [{ id: 'shot', k: 'shot', on: 'any', r: 140, look: at(-1228, -3633), text: 'Photograph the arch from the water, east of it.' }] },
  atoll: { name: 'Palm Ring', been: 'atoll', at: at(1985, -1597), off: at(1985, -1657), goods: 'water casks, netting and rice',
    tasks: [{ id: 'post', k: 'call', text: 'Bring the post to the hut on the reef edge.' }, { id: 'wall', k: 'go', on: 'boat', at: at(1838, -1274), r: 24, slow: 1, secs: 4, text: 'Stop slowly over the straight wall in the lagoon.' }] },
  volcano: { name: 'Emberpeak', been: 'volcano', at: at(-2941, 1688), off: at(-2977, 1712), goods: 'sacking, tools and lamp oil',
    tasks: [{ id: 'post', k: 'call', text: 'Bring the post in to Cinder shelter.' }, { id: 'beach', k: 'go', on: 'land', at: at(-2514, 1454), r: 14, text: 'Go ashore and walk to Ember beach.' }] },
  mangrove: { name: 'Tangle Isles', been: 'mangrove', at: at(2290, 2355), off: at(2290, 1935), goods: 'boards, rice and iron hooks',
    tasks: [{ id: 'post', k: 'call', text: 'Bring the post to the landing among the roots.' }] },
  cays: { name: 'Lantern Cays', been: 'cays', at: at(4280, -234), off: at(4244, -186), goods: 'lime, bricks and lamp oil',
    tasks: [{ id: 'post', k: 'call', text: 'Bring the post in to the jetty.' }, { id: 'light', k: 'shot', on: 'any', at: at(4226, -188), r: 170, look: at(4310, -300), text: 'Photograph the lighthouse from the water.' }] },
  whalebone: { name: 'Whalebone', been: 'whalebone', at: at(430, 5790), off: at(394, 5826), goods: 'coal, canvas and tinned food',
    tasks: [{ id: 'post', k: 'call', text: 'Bring the post to the lee shore.' },
      { id: 'landing', quest: 'q31', k: 'go', on: 'boat', slow: 1, secs: 3, r: 22, text: 'Bring a boat in to the landing you marked.', a: { at: at(484, 5400) }, b: { at: at(560, 5354) } },
      { id: 'bones', k: 'shot', on: 'land', at: at(714, 5405), r: 40, look: at(714, 5405), text: 'Go ashore and photograph the whale skeleton.' }] },
  kelprock: { name: 'Stillwater Rock', been: 'kelprock', at: at(-4425, -1826), tasks: [{ id: 'stop', k: 'go', on: 'boat', r: 90, slow: 1, secs: 6, text: 'Stop slowly off the kelp and listen for the seals.' }] },
  needle: { name: 'The Needle', found: 'lm:needle', at: at(-2700, -1330), tasks: [{ id: 'shot', k: 'shot', on: 'any', r: 260, look: at(-2700, -1150), text: 'Photograph the pillar of rock.' }] },
  kestrel: { name: 'Kestrel Light', found: 'lm:lighthouse', at: at(-150, 3480), tasks: [{ id: 'shot', k: 'shot', on: 'any', r: 260, look: at(-150, 3300), text: 'Photograph the leaning lighthouse.' }] },
  bell: { name: 'Mareth bell buoy', found: 'lm:buoy', at: at(900, 1960), tasks: [{ id: 'stop', k: 'go', on: 'boat', r: 110, slow: 1, secs: 6, text: 'Stop slowly within sound of the bell.' }] },
  breaker: { name: 'White Horses', found: 'lm:breaker', at: at(300, -2540), tasks: [{ id: 'shot', k: 'shot', on: 'any', r: 260, look: at(300, -2300), text: 'Photograph the surf from clear water.' }] },
  smoke: { name: 'Smoke Water', found: 'lm:steam', at: at(-3800, 440), tasks: [{ id: 'shot', k: 'shot', on: 'any', r: 260, look: at(-3800, 200), text: 'Photograph the steam on the sea.' }] },
  // the cold north
  ravenhithe: { name: 'Ravenhithe', region: 'north', been: 'north-longfjord', at: at(-1246, -8968),
    tasks: [{ id: 'post', k: 'call', r: 150, text: 'Bring the post to the anchorage.' }, { id: 'walk', k: 'go', on: 'land', at: at(-1450.9, -9172.8), r: 30, text: 'Go ashore and walk up into the village.' }] },
  stack: { name: 'Puffin Stack', region: 'north', been: 'north-skerries', at: at(-4060, -6560), tasks: [{ id: 'shot', k: 'shot', on: 'any', r: 260, look: at(-4240, -6352), text: 'Photograph the stack from Kelp Sound.' }] },
  sill: { name: 'The Sill', region: 'north', been: 'north-longfjord', at: at(-1586, -7865), tasks: [{ id: 'stop', k: 'go', on: 'boat', r: 140, slow: 1, secs: 6, text: 'Stop slowly at the mouth of Longfjord.' }] },
  ice: { name: 'The Ice Wall', region: 'north', been: 'north-longfjord', at: at(2500, -12100), tasks: [{ id: 'ice', k: 'ice', r: 160, near: 1500, text: 'Look for whales off the ice and photograph one.', hint: 'If the whales stay down, mark the edge of the ice from open water.' }] },
  // the coral islands
  gate: { name: 'The Gate', region: 'coral', been: 'coral-ringwater', at: at(7000, 760), tasks: [{ id: 'shot', k: 'shot', on: 'any', r: 260, look: at(7312.7, 750.7), text: 'Photograph the way in to the lagoon.' }] },
  brightwater: { name: 'Brightwater', region: 'coral', been: 'coral-ringwater', at: at(9900, -500),
    tasks: [{ id: 'post', k: 'call', r: 150, text: 'Bring the post in off the village.' }, { id: 'walk', k: 'go', on: 'land', at: at(10119.3, -706.6), r: 30, text: 'Go ashore and walk into the village.' }] },
  shearwater: { name: 'Shearwater Isle', region: 'coral', been: 'coral-shearwater', at: at(5080, 4227),
    tasks: [{ id: 'stop', k: 'go', on: 'boat', r: 140, slow: 1, secs: 6, text: 'Stop slowly in the lee of the island.' }, { id: 'spring', k: 'go', on: 'land', at: at(5878.2, 4255.8), r: 14, text: 'Go ashore and walk up to the spring.' }] },
};
export const BOARD = { gull: 'cliffs', home: 'key' };          // the harbour each board stands at
export const HARBOUR_IDS = Object.keys(STOPS).filter((id) => STOPS[id].goods);
export const WHALES = ['humpback', 'orca'];                    // whose picture answers for the ice
export const TITLES = { home: 'A short round near home', north: 'Back to the cold north', coral: 'Back to the coral islands', freight: 'A freight round' };

// ---- pure rules ----------------------------------------------------------------------------------------------------------------
const rngOf = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const taskOf = (id, t) => (STOPS[id] ? STOPS[id].tasks.find((T) => T.id === t) || null : null);
const five = (v) => Math.round(v / 5) * 5;
/** Straight km between two stops: always between their fixed points, whatever is asked there. */
export const kmOf = (a, b) => Math.hypot(STOPS[a].at[0] - STOPS[b].at[0], STOPS[a].at[1] - STOPS[b].at[1]) / 1000;
export const legPay = (km) => five(RV.base + RV.perKm * km);
export const freightPay = (lots, km) => five(lots * km * RV.lotKm);
/** The legs of a voyage: [{ id, task, km, pay, fee, aboard, lots }]; aboard: lots carried on this leg, lots: those put ashore at its end. */
export function legsOf(v) {
  let from = BOARD[v.b], aboard = (v.lots || []).reduce((a, n) => a + n, 0);
  return v.s.map(([id, t], i) => { const km = kmOf(from, id), lots = v.lots ? v.lots[i] || 0 : 0, L = { id, task: taskOf(id, t), km, pay: legPay(km), fee: v.lots ? freightPay(aboard, km) : 0, aboard, lots }; from = id; aboard -= lots; return L; });
}
/** n lots shared out over the stops; what does not divide goes to the far ones. */
export const share = (n, stops) => Array.from({ length: stops }, (_, i) => Math.floor((n + i) / stops));
/** Kilograms of freight still aboard. */
export const freightKg = (a) => (a && a.lots ? a.lots.slice(a.i).reduce((s, n) => s + n, 0) * RV.lotKg : 0);

/** Where the captain has been: island ids, and 'lm:' ids of the sea marks found. */
export function beenOf(g) {
  const s = new Set(['home']), m = String((g && g.explored) || '').match(/;i=([^;]*)/);
  if (m) for (const id of m[1].split('.')) if (id) s.add(id);
  for (const k in (g && g.found) || {}) if (k.startsWith('lm:') && g.found[k]) s.add(k);
  return s;
}
export const allDone = (g, list = QUESTS) => { const d = g && g.quests && g.quests.d; return !!d && typeof d === 'object' && list.length > 0 && list.every((Q) => !!d[Q.id]); };
export const mayVoyage = (g) => playHours(g) >= RV.hours || allDone(g);

/** The cards of a board. Pure: the same seed, count, places and last voyages make the same cards.
 *  o: { seed, n, board, been: Set, last: [[ids]], done: g.quests.d } -> [{ k, b, s }] */
export function makeCards({ seed, n, board, been, last = [], done = {} }) {
  const start = BOARD[board], other = start === 'cliffs' ? 'key' : 'cliffs', recent = new Set(last.slice(-2).flat());
  const known = (id) => { const S = STOPS[id]; return S.found ? been.has(S.found) : been.has(S.been); };
  const all = Object.keys(STOPS).filter((id) => known(id)), out = [];
  const rng = (k) => rngOf(hash(`${seed}:${n}:${board}:${k}`));
  /** Those not sailed to in the last two voyages; when they are too few, the ones longest ago as well. */
  const fresh = (ids, need) => { const f = ids.filter((id) => !recent.has(id)); if (f.length >= need) return f; const old = ids.filter((id) => recent.has(id)).sort((a, b) => ago(b) - ago(a)); return [...f, ...old.slice(0, need - f.length)]; };
  const ago = (id) => { for (let i = 1; i <= last.length; i++) if (last[last.length - i].includes(id)) return i; return 99; };
  const pick = (r, L) => L.splice(Math.floor(r() * L.length), 1)[0];
  const task = (r, id) => { const T = STOPS[id].tasks.filter((t) => !t.quest || (done[t.quest] && done[t.quest].c)), own = T.find((t) => t.quest); return [id, (own || T[Math.floor(r() * T.length)]).id]; };
  const way = (ids) => { let km = 0, a = start; for (const id of ids) { km += kmOf(a, id); a = id; } return km; };
  /** The order that makes the shortest way, with the last stop kept last. */
  const ordered = (mid, end) => (mid.length < 2 ? [...mid, end] : [[mid[0], mid[1], end], [mid[1], mid[0], end]].sort((a, b) => way(a) - way(b))[0]);
  { // a short round near home: one or two places, then back to this harbour
    const r = rng('home'), L = fresh(all.filter((id) => !STOPS[id].region && id !== start && way([id, start]) <= RV.alone), 3);
    if (L.length) {
      const a = pick(r, L), next = L.filter((id) => way(ordered([a, id], start)) <= RV.home && kmOf(a, id) > 0.8), mid = next.length ? [a, pick(r, next)] : [a];
      out.push({ k: 'home', b: board, s: ordered(mid, start).map((id) => task(r, id)) });
    }
  }
  { // back to a region already visited, and home again
    const r = rng('far'), regions = ['north', 'coral'].filter((q) => all.some((id) => STOPS[id].region === q));
    if (regions.length) {
      const q = regions[(n + (seed & 1)) % regions.length], L = fresh(all.filter((id) => STOPS[id].region === q), 1), mid = [pick(r, L)]; if (L.length) mid.push(pick(r, L));
      const end = been.has('cliffs') && (q === 'north' || start === 'cliffs') ? 'cliffs' : 'key';
      out.push({ k: q, b: board, s: ordered(mid, end).map((id) => task(r, id)) });
    }
  }
  { // freight: one or two harbours, then the harbour of the other board, where the next voyage waits
    const r = rng('freight'), end = known(other) ? other : start, L = fresh(all.filter((id) => STOPS[id].goods && id !== start && id !== end), 2), mid = [];
    if (L.length) { mid.push(pick(r, L)); if (L.length && r() < 0.65) mid.push(pick(r, L)); }
    if (mid.length) out.push({ k: 'freight', b: board, s: ordered(mid, end).map((id) => [id, 'freight']) });
  }
  return out;
}

const okStop = (q) => Array.isArray(q) && typeof q[0] === 'string' && Object.hasOwn(STOPS, q[0]);
const int = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : d);
/** A saved record put right: whatever cannot be read is left out, and a voyage that cannot be followed is put back. null: nothing saved. */
export function cleanVoyage(r) {
  if (r == null || typeof r !== 'object' || Array.isArray(r)) return null;
  const out = { v: 1, seed: int(r.seed, 0, 4294967295, 1), n: int(r.n, 0, 1e6, 0), last: [], a: null };
  if (Array.isArray(r.last)) out.last = r.last.filter(Array.isArray).map((L) => L.filter((id) => typeof id === 'string' && Object.hasOwn(STOPS, id)).slice(0, 3)).slice(-3);
  const a = r.a;
  if (a && typeof a === 'object' && Object.hasOwn(TITLES, a.k) && Object.hasOwn(BOARD, a.b) && Array.isArray(a.s) && a.s.length >= 1 && a.s.length <= 3 && a.s.every(okStop)) {
    const freight = a.k === 'freight', lots = freight && Array.isArray(a.lots) && a.lots.length === a.s.length && a.lots.every((q) => Number.isFinite(q) && q >= 0 && q <= 500) ? a.lots.map(Math.floor) : null;
    const boat = TIERS.some((T) => T.id === a.boat) ? a.boat : null;
    const good = freight ? !!lots && !!boat : a.s.every(([id, t]) => !!taskOf(id, t));
    if (good && Number.isInteger(a.i) && a.i >= 0 && a.i < a.s.length) {
      out.a = { k: a.k, b: a.b, s: a.s.map(([id, t]) => [id, freight ? 'freight' : t]), i: a.i, m: Number.isFinite(a.m) ? Math.max(0, a.m) : 0 };
      if (int(a.n, 0, 9, 0)) out.a.n = int(a.n, 0, 9, 0);
      if (freight) { out.a.lots = lots; out.a.boat = boat; }
    }
  }
  return out;
}

// ---- the captain's own marks -----------------------------------------------------------------------------------------------------
const FROM_HOME = Object.fromEntries(NEAR.map((I) => [I.id, I]));
/** What the captain charted: [{ id, name, x, z, pts? }] in metres of the sea, from the quests' own record (an older one without its place takes the
 *  place of the last step). pts: the way of the channel. */
export function ownMarks(g, list = QUESTS) {
  const d = (g && g.quests && g.quests.d) || {}, out = [];
  for (const Q of list) {
    const q = d[Q.id]; if (!q || typeof q !== 'object') continue;
    const c = q.c === 'b' ? 'b' : 'a', keep = (Q.keep && (Q.keep[c] || Q.keep.a)) || ''; if (!/(mark|stop|markers|trail|chart)$/.test(keep)) continue;
    let isle = Q.island, p = Array.isArray(q.mp) && q.mp.length === 2 && q.mp.every(Number.isFinite) ? q.mp : null, pts = null;
    for (const S0 of [...Q.steps].reverse()) {
      const S = S0.k === 'branch' ? { island: S0.island, ...S0[c] } : S0;
      if (S.k === 'route' && Array.isArray(S.pts) && !pts && (!S.island || S.island === Q.island)) pts = S.pts;
      if (!p && Array.isArray(S.at) && (!S.island || S.island === Q.island)) p = S.at;
    }
    if (!p && pts) p = pts[pts.length - 1];
    const I = FROM_HOME[isle]; if (!I) continue;
    if (!p) { const a = hash(Q.id) % 628 / 100; p = [Math.sin(a) * I.r * 0.8, Math.cos(a) * I.r * 0.8]; }   // (an old record of a quest with no fixed place: off its island)
    const n = keep.replace(/^An? /, ''), m = { id: Q.id, c, name: n.charAt(0).toUpperCase() + n.slice(1), island: I.id, x: I.x + p[0], z: I.z + p[1] };
    if (Q.id === 'q01' && pts) m.pts = pts.map(([x, z]) => [I.x + x, I.z + z]);
    const L = Q.id === 'q31' && (Q.props || []).find((q) => q.k === 'landmark' && (!q.c || q.c === c)); if (L) m.post = [I.x + L.at[0], I.z + L.at[1]];   // (the post set up on the shore)
    out.push(m);
  }
  return out;
}

// ---- live ------------------------------------------------------------------------------------------------------------------------
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Math.round(n).toLocaleString('en-US');
const ISLES = ONE ? [...NEAR, ...FAR_ISLANDS] : NEAR;

export function createReturnVoyage({ state, player = null, boat = null, world = null, missions = null, journal = null, quests = null, get = () => (typeof window !== 'undefined' ? window.__tw : null) }) {
  const tw = () => get() || {};
  const g = () => state.g;
  /** The saved record; made when the board first needs one. */
  function D(make = false) { let r = g().rv; if (!r && make) r = g().rv = { v: 1, seed: (Math.random() * 4294967296) >>> 0, n: 0, last: [], a: null }; return r || null; }
  const active = () => { const r = D(); return r && r.a ? r.a : null; };
  const tierNow = () => TIERS[(tw().yard && tw().yard.record ? tw().yard.record.tier : (g().yard && g().yard.tier) || 0) | 0] || TIERS[0];
  const keel = () => ((tw().yard && tw().yard.record && tw().yard.record.up ? tw().yard.record.up.keel : 0) | 0) > 0;
  const boatName = (id) => (TIERS.find((T) => T.id === id) || TIERS[0]).name.toLowerCase();
  /** Where the ship lies: at her anchor while her small boat is out. */
  const shipAt = () => { const s = g().shipsBoat; return s && s.out && Number.isFinite(s.x) && Number.isFinite(s.z) ? s : boat ? boat.position : null; };
  const near = (p, q, r) => !!p && !!q && Math.hypot(p.x - q[0], p.z - q[1]) <= r;
  const atHarbour = (id, p, r) => { const S = STOPS[id]; return near(p, S.at, r) || (!!S.off && near(p, S.off, r)); };
  const offered = () => !!active() || mayVoyage(g());

  // the freight is weight in the hold of the ship it was put into; she cannot be sold with it (shipyard.js sellBoat asks the economy)
  const aboard = (id) => { const a = active(); return a && a.boat === id ? freightKg(a) : 0; };
  const used = state.holdKgUsed ? state.holdKgUsed.bind(state) : () => 0;
  state.holdKgUsed = () => used() + aboard(tierNow().id);
  { const E = tw().economy; if (E && E.cargoKgOf) { const f = E.cargoKgOf; E.cargoKgOf = (id) => f(id) + aboard(id); } }
  const maxLots = () => Math.max(0, Math.floor((state.stat('holdKg') - state.holdKgUsed()) / RV.lotKg + 1e-9));

  const cards = (board) => { const r = D(true); return makeCards({ seed: r.seed, n: r.n, board, been: beenOf(g()), last: r.last, done: (g().quests && g().quests.d) || {} }); };
  const keepIt = () => { state.emit('change'); if (state.save) state.save(); mark(); };

  function take(board, kind, lots = 0) {
    if (!offered()) return { ok: false, reason: 'There is no voyage on this board yet.' };
    if (active()) return { ok: false, reason: 'You are already on a voyage. Finish it or put it back first.' };
    const c = cards(board).find((q) => q.k === kind); if (!c) return { ok: false, reason: 'That voyage is no longer on the board.' };
    const a = { k: c.k, b: board, s: c.s.map((q) => [...q]), i: 0, m: 0 };
    if (kind === 'freight') {
      const n = Math.floor(lots), max = maxLots(), T = tierNow();
      if (!atHarbour(BOARD[board], shipAt(), RV.load)) return { ok: false, reason: 'Bring your boat to this harbour first, so the freight can be loaded.' };
      if (max < 1) return { ok: false, reason: `There is no room for a lot in the ${T.name.toLowerCase()}'s hold. A lot weighs ${RV.lotKg} kg.` };
      if (!(n >= 1)) return { ok: false, reason: 'Choose at least one lot.' };
      if (n > max) return { ok: false, reason: `Her hold has room for ${max} ${max === 1 ? 'lot' : 'lots'} now.` };
      a.lots = share(n, a.s.length); a.boat = T.id;
    }
    const r = D(true); r.a = a; r.last = [...r.last, a.s.map(([id]) => id)].slice(-3); was = null; keepIt();
    return { ok: true, voyage: a };
  }
  /** Put the voyage back. Nothing is lost or paid; with no leg sailed the same cards stay on the board. */
  function putBack() {
    const r = D(), a = active(); if (!a) return { ok: false, reason: 'You are not on a voyage.' };
    r.a = null; if (a.i > 0) r.n++; else r.last = r.last.slice(0, -1);
    was = null; keepIt(); return { ok: true, text: a.lots ? 'You put the voyage back. The harbour takes the freight off your hands. It costs nothing.' : 'You put the voyage back. It costs nothing.' };
  }

  // ---- a leg done
  const sailedEnough = (a, km) => a.m >= Math.max(0, RV.sailed * km * 1000 - RV.slack);
  function legDone() {
    const r = D(), a = r.a, L = legsOf(a)[a.i], own = sailedEnough(a, L.km), pay = own ? L.pay + L.fee : 0, last = a.i === a.s.length - 1;
    // the count moves on, the coins come in and the game is saved in one step: a leg is paid once
    if (last) { r.a = null; r.n++; } else { a.i++; a.m = 0; delete a.n; }
    if (pay) { state.addMoney(pay); const st = g().stats; if (st) st.earned = (st.earned || 0) + pay; }
    stand = 0; was = null; keepIt();
    if (state.emit) state.emit('voyage', last ? 'done' : 'leg', L.id);
    const next = last ? null : legsOf(a)[a.i];
    const did = L.lots ? `${L.lots} ${L.lots === 1 ? 'lot' : 'lots'} put ashore. ` : '';
    if (missions && missions.toast) missions.toast(`${esc(STOPS[L.id].name)}: <b>${last ? 'voyage done' : 'leg done'}</b><span>${did}${pay ? `${num(pay)} coins.` : 'You did not sail this leg yourself, so it is not paid.'}${next ? ` Next: ${esc(STOPS[next.id].name)}.` : ''}</span>`);
    return pay;
  }

  // ---- is the stop done? the steps of quest-parts.js, asked in metres of the whole sea
  const Q = { id: 'rv', island: 'home' };
  let stand = 0, was = null, lookT = 0, hinted = -99, clock = 0;
  const ctx = { pos: { x: 0, z: 0 }, mode: 'walk', rowing: false, speed: 0, dt: 0, hour: 12, day: 1, look: null, under: false, has: () => true, missing: () => '', fits: () => '', choiceOf: () => 'a',
    hint: (t) => { if (clock - hinted < 20) return; hinted = clock; if (player && player.say) player.say(t); } };
  function readCtx() {
    const T = tw(), p = player ? player.position : null; ctx.mode = player ? player.mode : 'walk';
    if (p) { ctx.pos.x = p.x; ctx.pos.z = p.z; } if (ctx.mode === 'helm' && boat) { ctx.pos.x = boat.position.x; ctx.pos.z = boat.position.z; }
    ctx.rowing = !!(T.rowing && T.rowing.out); ctx.speed = boat ? Math.abs(boat.speed || 0) : 0;
    const e = T.camera && T.camera.matrixWorld && T.camera.matrixWorld.elements; ctx.look = e ? { x: -e[8], z: -e[10] } : null; return ctx;
  }
  /** The step of a leg as quest-parts.js reads it. */
  function stepOf(L) {
    const T = L.task, S = STOPS[L.id]; if (!T) return { k: 'call', text: `Put ${L.lots} ${L.lots === 1 ? 'lot' : 'lots'} ashore.` };
    const own = T.quest ? T[((g().quests && g().quests.d && g().quests.d[T.quest]) || {}).c === 'b' ? 'b' : 'a'] : null;
    return { at: S.at, ...T, ...own };
  }
  function tick(ev, dt = 0) {
    const a = active(); if (!a) return; readCtx(); ctx.dt = dt;
    const L = legsOf(a)[a.i], S = stepOf(L); let done = false;
    if (S.k === 'call') {
      if (ev) return; const freight = !!a.lots, p = freight ? shipAt() : ctx.pos;
      if (freight && tierNow().id !== a.boat) return;
      if (!atHarbour(L.id, p, S.r || RV.reach)) { stand = 0; return; }
      if ((ctx.mode === 'helm' || ctx.mode === 'crew') && ctx.speed > PART.slow) { stand = 0; ctx.hint(SAY.slow); return; }
      stand += dt; done = stand >= 2;
    } else if (S.k === 'ice') {
      if (ev) done = WHALES.includes(ev.key) && near(ctx.pos, S.at, S.near);
      else { const rec = { w: stand }; done = !!partDone(Q, { ...S, k: 'go', on: 'boat', slow: 1, secs: 8 }, ctx, null, rec); stand = rec.w || 0; }
    } else {
      const rec = { w: stand, n: a.n || 0 }; done = !!partDone(Q, S, ctx, ev, rec); stand = rec.w || 0; if (rec.n) a.n = rec.n;
    }
    if (done) legDone();
  }
  /** Twice a second while a voyage is under way; nothing at all without one. */
  function update(dt) {
    if (seen) chart(dt);
    const a = active(); if (!a) return; clock += dt; if ((lookT -= dt) > 0) return; const span = 0.5 - lookT; lookT = 0.5;
    readCtx(); const p = ctx.mode === 'helm' || ctx.mode === 'crew' ? ctx.pos : null;   // (the way made in a boat; a hired skipper or the rescue moves her in one jump)
    if (p) { if (was) { const d = Math.hypot(p.x - was.x, p.z - was.z); if (d < RV.jump) a.m += d; } was = { x: p.x, z: p.z }; } else was = null;
    if (dt > 0) tick(null, span);
  }
  state.on('photo', (s) => { if (s && active()) tick({ type: 'photo', key: s.key, stars: s.stars }); });

  // ---- the mark on the chart: the stop you sail to
  function mark() {
    const W = world || tw().world; if (!W) return; if (!Array.isArray(W.mapPlaces)) W.mapPlaces = []; const M = W.mapPlaces; for (let i = M.length - 1; i >= 0; i--) if (M[i].voyage) M.splice(i, 1);
    const a = active(); if (!a) return; const L = legsOf(a)[a.i], p = goal(a, L); M.push({ id: 'voyage-stop', kind: 'landmark', name: `${STOPS[L.id].name}, next on your voyage`, x: p[0], z: p[1], always: true, voyage: true });
  }
  /** Where to go: the berth, or where she lies off when the berth is too shallow for her. */
  function goal(a, L) { const S = STOPS[L.id], T = stepOf(L); if (T.k === 'call') return S.off && shallow(L.id) ? S.off : S.at; return T.pts ? T.pts[Math.min(a.n || 0, T.pts.length - 1)] : T.at; }

  // ---- too shallow? the game's own draught (damage-rules.js) against the water at the berth
  const depthAt = (p) => { const W = world || tw().world; return W && W.groundAt ? -W.groundAt(p[0], p[1]) : 99; };
  const draught = () => draftOf(tierNow(), keel());
  const shallow = (id, p = STOPS[id].at) => depthAt(p) < draught() + RV.under;
  function warning(a, L) {
    const S = STOPS[L.id], T = stepOf(L), nm = tierNow().name.toLowerCase(), dr = (draught() + RV.under).toFixed(1);
    if (T.k === 'call' && shallow(L.id)) return `Too shallow alongside: ${depthAt(S.at).toFixed(1)} m, and the ${nm} needs ${dr} m. Lie off where the chart marks it.`;
    if (T.quest) { const P = T.pts || [T.at], d = Math.min(...P.map(depthAt)); if (d < draught() + RV.under) return `Too shallow for the ${nm}: ${d.toFixed(1)} m, and she needs ${dr} m. Lie off and take a smaller boat in.`; }
    return '';
  }

  // ---- the board
  let lots = null, lotsFor = '';
  function chartlet(a) {   // the way on a small chart: the islands near it, the legs and the stops
    const P = [STOPS[BOARD[a.b]].at, ...a.s.map(([id]) => STOPS[id].at)], x0 = Math.min(...P.map((p) => p[0])), x1 = Math.max(...P.map((p) => p[0])), z0 = Math.min(...P.map((p) => p[1])), z1 = Math.max(...P.map((p) => p[1]));
    const W = 132, H = 104, s = Math.min((W - 30) / Math.max(1200, x1 - x0), (H - 30) / Math.max(1200, z1 - z0)), X = (x) => (W / 2 + (x - (x0 + x1) / 2) * s).toFixed(1), Y = (z) => (H / 2 + (z - (z0 + z1) / 2) * s).toFixed(1);
    const land = ISLES.map((I) => { const r = I.r * s * (I.r > 2000 ? 0.62 : 0.9), x = +X(I.x), y = +Y(I.z); return x < -r || y < -r || x > W + r || y > H + r ? '' : `<circle cx="${x}" cy="${y}" r="${Math.max(2, r).toFixed(1)}"/>`; }).join('');
    const seen2 = new Map(), dots = P.map((p, i) => { const k = p.join(); if (seen2.has(k)) return ''; seen2.set(k, 1); return `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="${i ? 6 : 3.5}" class="${i ? (i <= a.i ? 'done' : 'stop') : 'from'}"/>${i ? `<text x="${X(p[0])}" y="${(+Y(p[1]) + 3).toFixed(1)}">${i}</text>` : ''}`; }).join('');
    return `<svg class="rv-map" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><g class="land">${land}</g><path d="M${P.map((p) => `${X(p[0])} ${Y(p[1])}`).join('L')}"/>${dots}</svg>`;
  }
  function rows(a) {
    return legsOf(a).map((L, i) => {
      const S = STOPS[L.id], T = stepOf(L), st = i < a.i ? 'done' : a.on && i === a.i ? 'now' : '', w = i >= a.i ? warning(a, L) : '', all = L.pay + L.fee;
      const what = a.lots ? `${num(L.lots)} ${L.lots === 1 ? 'lot' : 'lots'} of ${S.goods}, ${num(L.lots * RV.lotKg)} kg` : T.text;
      return `<li class="${st}"><i>${i + 1}</i><div><b>${esc(S.name)}</b><small>${L.km.toFixed(1)} km</small><span>${esc(what)}</span>${T.hint ? `<span>${esc(T.hint)}</span>` : ''}${w ? `<span class="warn">${esc(w)}</span>` : ''}</div><em>${st === 'done' ? 'done' : `${num(all)}<small> coins</small>`}</em></li>`;
    }).join('');
  }
  function card(c, board, on) {
    const freight = c.k === 'freight', a = on ? { ...c, on: 1 } : { ...c, i: 0 }; let pick = '', max = 0;
    if (freight && !on) {
      max = maxLots(); const key = tierNow().id + ':' + D(true).n + board; if (lotsFor !== key || lots == null) { lots = max; lotsFor = key; } lots = Math.max(Math.min(1, max), Math.min(max, lots));
      a.lots = share(lots, a.s.length);
      const b = (d, t, off) => `<button data-act="rv-lots" data-d="${d}" ${off ? 'disabled' : ''}>${t}</button>`;
      pick = max < 1 ? `<p class="rv-note">There is no room for a lot in the ${esc(tierNow().name.toLowerCase())}'s hold. A lot weighs ${RV.lotKg} kg.</p>`
        : `<div class="rv-pick"><span>Lots of ${RV.lotKg} kg in the ${esc(tierNow().name.toLowerCase())}</span>${b(-10, '−10', lots <= 1)}${b(-1, '−1', lots <= 1)}<b>${num(lots)} <small>of ${num(max)}</small></b>${b(1, '+1', lots >= max)}${b(10, '+10', lots >= max)}${b(1e6, 'Fill', lots >= max)}</div>`;
    }
    const L = legsOf(a), km = L.reduce((s, q) => s + q.km, 0), pay = L.reduce((s, q, i) => s + (i < a.i ? 0 : q.pay + q.fee), 0);
    const btn = on ? '<button data-act="rv-back">Put it back</button>' : `<button class="go" data-act="rv-take" data-k="${c.k}" ${freight && max < 1 ? 'disabled' : ''}>Take it</button>`;
    const note = freight ? `<p class="rv-note">${on ? `The freight is in the ${esc(boatName(c.boat))}. Only she can deliver it, and it stays aboard her if you sail another boat.` : 'The freight is not yours to sell. It fills the hold and stays in this boat if you sail another.'}</p>` : '';
    return `<div class="rv-card${on ? ' on' : ''}"><div class="rv-top">${chartlet(a)}<div class="rv-main"><b>${TITLES[c.k]}</b><span>${L.length} legs, ${km.toFixed(1)} km in all</span><ol>${rows(a)}</ol></div></div>${pick}${note}
      <div class="rv-foot"><span>${on ? 'Still to come' : 'For all the legs'}: <b>${num(pay)} coins</b>, paid leg by leg</span>${btn}</div></div>`;
  }
  function html(board) {
    css(); const a = active();
    const head = '<div class="rv-head"><b>A return voyage</b><span>Choose a passage when you feel like sailing again.</span></div>';
    const foot = '<p class="twb-quiet">A leg is paid when you have sailed it yourself. There is no hurry, and you can put a voyage back at any time.</p>';
    if (a) return `<div class="rv-head"><b>Your voyage</b><span>Leg ${a.i + 1} of ${a.s.length}</span></div>${card(a, a.b, true)}${foot}`;
    const L = cards(board); if (state.stat('holdKg') >= RV.bigKg) L.sort((p, q) => (q.k === 'freight') - (p.k === 'freight'));   // (a big ship's own work first)
    return head + L.map((c) => card(c, board, false)).join('') + foot;
  }
  /** A button of the section. Returns { note, bad } for the panel's line, or null. */
  function act(name, d, board) {
    if (name === 'rv-lots') { const k = +d.d; lots = Math.max(1, Math.min(maxLots(), (lots || 0) + k)); return null; }
    if (name === 'rv-take') { const r = take(board, d.k, d.k === 'freight' ? lots || 0 : 0); if (!r.ok) return { note: r.reason, bad: true }; lots = null; return { note: `Taken. First: ${STOPS[r.voyage.s[0][0]].name}. The chart marks it.`, bad: false }; }
    if (name === 'rv-back') { const r = putBack(); lots = null; return { note: r.ok ? r.text : r.reason, bad: !r.ok }; }
    return null;
  }
  /** For the row of jobs at the left edge: { title, text } or null. */
  function hudRow() {
    const a = active(); if (!a) return null; const L = legsOf(a)[a.i], S = stepOf(L), p = goal(a, L); readCtx(); const d = Math.hypot(ctx.pos.x - p[0], ctx.pos.z - p[1]);
    const wrong = a.lots && tierNow().id !== a.boat ? `The freight is in the ${boatName(a.boat)}.` : '';
    return { title: STOPS[L.id].name, text: `${wrong || S.text} ${S.hint && d < 3000 ? S.hint + ' ' : ''}Leg ${a.i + 1} of ${a.s.length}, ${d < 950 ? `${Math.round(d / 50) * 50} m` : `${(d / 1000).toFixed(1)} km`}` };
  }

  // ---- the ending: every quest done
  const complete = () => allDone(g()), marks = () => ownMarks(g());
  let seen = false, chartWork = null, chartMod = null;
  function entry() {
    const L = marks(), by = (id) => L.find((m) => m.id === id), rest = L.filter((m) => m.id !== 'q01' && m.id !== 'q31').length;
    return `<h3>The waters you charted</h3><p>Every quest in the book is done. The harbour museum in Gullhaven has framed a chart of your own marks and hung it on the wall.${by('q01') ? ` It shows the ${by('q01').c === 'b' ? 'deep' : 'shallow'} channel you sounded at the quay` : ''}${by('q31') ? `${by('q01') ? ' and' : ' It shows'} the landing you marked on Whalebone` : ''}${by('q01') || by('q31') ? `, with ${rest} more` : ''}.</p>`;
  }
  if (quests && quests.journalPage) { const P = quests.journalPage, h = P.html; P.html = () => (complete() ? entry() : '') + h(); }
  function check() { seen = complete(); }
  state.on('quest', () => { const had = seen; check(); if (seen && !had && journal && journal.toast) journal.toast('<b>The waters you charted</b><br>The harbour museum in Gullhaven has hung a chart of your own marks.', 9); });
  /** The framed chart: drawn a step at a time when somebody comes near the museum, and only then loaded. */
  function chart(dt) {
    const T = tw(), R = T.town && T.town.parts ? T.town.parts.rooms : null, room = R ? R.rooms.find((q) => q.kind === 'museum') : null;
    if (!room || !room.ready) return;
    if (!chartMod) { chartMod = import('./waterschart.js').then((m) => { chartWork = m.createWatersChart({ world: world || tw().world }); }).catch((e) => console.error(e)); return; }
    if (chartWork) chartWork.update(room, marks, dt);
  }
  state.on('load', () => { const had = g().rv, r = cleanVoyage(had); if (r) g().rv = r; else if (had !== undefined) delete g().rv; was = null; stand = 0; lots = null; check(); if (!seen && chartWork) chartWork.hide(); mark(); });
  { const r = cleanVoyage(g() && g().rv); if (r) g().rv = r; else if (g() && g().rv !== undefined) delete g().rv; check(); mark(); }

  return { offered, cards, take, putBack, update, html, act, hudRow, active, complete, marks, entry, maxLots, freightKg: aboard, legs: () => (active() ? legsOf(active()) : []), data: () => D(), tick, get chart() { return chartWork; } };
}

function css() {
  if (document.getElementById('rv-css')) return; const s = document.createElement('style'); s.id = 'rv-css';
  s.textContent = `
.rv-head{flex:none;padding:2px 2px 4px}.rv-head b{font-size:15.5px;color:#ffd27a}.rv-head span{display:block;color:#a9cbe0;font-size:12.5px;margin-top:1px}
.rv-card{flex:none;border-radius:8px;background:rgba(190,230,255,.07);padding:10px}.rv-card.on{box-shadow:inset 0 0 0 1px rgba(255,210,122,.45)}
.rv-top{display:flex;gap:12px;align-items:flex-start}.rv-main{flex:1;min-width:0}.rv-main>b{font-size:14px}.rv-main>span{margin-left:9px;color:#a9cbe0;font-size:12.5px}
.rv-map{flex:none;border-radius:6px;background:#12394e}.rv-map .land{fill:#4f7e6c;stroke:rgba(214,238,226,.35);stroke-width:1.2}.rv-map path{fill:none;stroke:#ffd27a;stroke-width:1.6;stroke-dasharray:4 3;stroke-linejoin:round}
.rv-map .stop{fill:#ffd27a}.rv-map .done{fill:#8fb9a4}.rv-map .from{fill:#eaf7ff}.rv-map text{font:700 8.5px system-ui,sans-serif;fill:#2a1c00;text-anchor:middle}
.rv-main ol{list-style:none;margin:6px 0 0;padding:0}.rv-main li{display:flex;gap:9px;padding:5px 0;border-top:1px solid rgba(190,230,255,.1)}
.rv-main li>i{flex:none;width:18px;height:18px;margin-top:1px;border-radius:50%;background:rgba(255,210,122,.2);color:#ffd27a;font:600 11px/18px system-ui,sans-serif;text-align:center}
.rv-main li>div{flex:1;min-width:0}.rv-main li b{font-weight:600;font-size:13px}.rv-main li small{color:#a9cbe0;font-size:11.5px;margin-left:7px}.rv-main li span{display:block;color:#cfe3ef;font-size:12.5px}
.rv-main li span.warn{color:#ffc39a}.rv-main li em{flex:none;font-style:normal;font-weight:600;color:#ffd27a;font-size:13px;white-space:nowrap}.rv-main li em small{margin:0;font-weight:400}
.rv-main li.done{opacity:.55}.rv-main li.now>i{background:#ffd27a;color:#2a1c00}
.rv-pick{display:flex;align-items:center;gap:6px;margin-top:8px;padding-top:9px;border-top:1px solid rgba(190,230,255,.1);flex-wrap:wrap}.rv-pick>span{flex:1;color:#cfe3ef;font-size:12.5px;min-width:150px}
.rv-pick>b{min-width:86px;text-align:center;font-size:15px;color:#ffd27a}.rv-pick>b small{font-weight:400;font-size:12px;color:#a9cbe0}.rv-pick button{padding:4px 9px!important}
.rv-note{margin:8px 0 0;color:#a9cbe0;font-size:12.5px}
.rv-foot{display:flex;align-items:center;gap:10px;margin-top:9px;padding-top:9px;border-top:1px solid rgba(190,230,255,.1)}.rv-foot>span{flex:1;color:#a9cbe0;font-size:12.5px}.rv-foot b{color:#ffd27a;font-size:14px}
@media (max-width:560px){.rv-top{flex-direction:column}}`;
  document.head.appendChild(s);
}
