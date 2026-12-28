// Tidewright mission board: daily jobs for extra money, at Gullhaven (the harbour office board) and on the home dock.
//
// const missions = createMissions({ state, world, boat, player, net, journal, sharedW, get });
//   missions.update(dt)                once per frame (cheap: the checks run a few times a second)
//   missions.setBoard(id, { x, z, moorX, moorZ, name })   where a board stands (town.js places 'gull'; 'home' sits on the home dock)
//   missions.openBoard(id) / closeBoard() / isOpen        the board panel (E at a board)
//   missions.offers(id) / active() / accept(id, board) / deliver(id) / abandon(id)   (also what the panel buttons call)
//   missions.rep / repTier / maxActive
//   missions.addOfferSource({ id, offer(boardId) -> [job], check?(job) -> {ok,reason}, accepted?(job) })   jobs another module makes on the spot
//                                      (starvoyage.js: the night voyage, only offered under a clear night sky); missions.fail(id)
//   missions.addBoard(id, { name, short, x, z, r, far })   a board with only such jobs, opened by a person (townjobs.js: Ravenhithe, Brightwater)
//   missions.peerCatch(speciesId, kg)  a friend in the session landed a fish (town.js reads it from their presence)
//   missions.KINDS, MISSION_TYPES      the data (add a job type by adding an entry to MISSION_TYPES)
//
// How it works. Each in-game day each board gets a fresh set of jobs (Gullhaven 3 to 6, the home dock 2 or 3), made by a
// seeded generator from the world's real data: species (zones, rarity, how they are caught, their weight and price),
// wreck loot still lying in the wrecks, landmarks and secret places not yet found, the islands, the weather forecast and
// fishing events. A solvability check drops any job the player cannot do (a species that is never caught that way,
// loot already raised, a place already found, hand collecting while nothing can be picked up by hand). The same seed,
// day and board give the same jobs, so in co-op the guests see the host's board (the host shares its seed and day in
// w.town). Jobs carry a tier (1 to 3), a reward that beats selling the same fish at the market, a deadline in days and
// reputation. Reputation with Gullhaven unlocks harder jobs, more jobs at once and a few rare rewards.
//
// Saved compactly in state.g.town.m: { v, seed, day, act: [job], rep, done, earned, got: [reward ids], tags: {itemId: tag},
// hist: [[day, title, pay]], bucket }. A job is a small object (see makeJob). About 1 to 2 KB with a full list.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { ALL_SPECIES, SPECIES, weightOf } from './sealife.js';
import { PRICES } from './market.js';
import { LOOT_PRICES } from './catch.js';
import { ISLANDS as NEAR } from './atlas.js';
import { ONE, FAR_ISLANDS, HARBOURS } from './oneworld.js';
const ISLANDS = ONE ? [...NEAR, ...FAR_ISLANDS.map((I) => (I.id === 'north-longfjord' ? { ...I, x: HARBOURS.ravenhithe.x, z: HARBOURS.ravenhithe.z, r: 500 } : I))] : NEAR;   // (Longfjord is 9 km across: its goods go to Ravenhithe)
/** An island's name by its id (the id itself when there is none). */
const islandName = (id) => ISLANDS.find((I) => I.id === id)?.name ?? id;
//   // couriers run to every island of the one connected sea
import { ENCOUNTERS } from './encounters.js';
import { TACKLE_BY } from './tackle.js';
import { turns } from './reward-turns.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { UI_SCALE_CSS, scalePx } from './ui-style.js';   // the panels' shared size rule

const DAY_SECONDS = 20 * 60;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtKg = (kg) => (kg >= 10 ? `${Math.round(kg)} kg` : kg >= 1 ? `${kg.toFixed(1)} kg` : `${Math.round(kg * 1000)} g`);
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const num = (n) => NUM[n] ?? String(n);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = (rng, a) => a[Math.floor(rng() * a.length) % a.length];
const lower = (s) => (/^[A-Z][a-z]/.test(s) && !/^(Old|The|California|Atlantic|Pacific|Nassau|Napoleon|Spanish|Humboldt|European|Moorish|Dungeness|Sally|Banggai)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

// ───────────────────────────── reputation ─────────────────────────────
export const REP_TIERS = [
  { at: 0, name: 'Stranger', jobs: 3, text: 'Gullhaven does not know you yet. Small jobs only.' },
  { at: 12, name: 'Known face', jobs: 4, text: 'People nod at you on the quay. Harder jobs open up.' },
  { at: 35, name: 'Trusted hand', jobs: 5, text: 'The harbour master gives you the jobs that pay.' },
  { at: 80, name: 'Friend of the harbour', jobs: 6, text: 'The whole town knows your boat. The best jobs are yours.' },
];
export const repTierOf = (rep) => { let t = 0; for (let i = 0; i < REP_TIERS.length; i++) if (rep >= REP_TIERS[i].at) t = i; return t; };
// Rare rewards the town gives once, when reputation first reaches a mark (and now and then on top of a hard job).
export const RARE_REWARDS = [
  { id: 'lure', at: 15, text: 'The chandler hands you a lure he made himself' },
  { id: 'chart', at: 45, text: 'The harbour master unrolls an old chart for you' },
  { id: 'sail', at: 90, text: 'The sailmaker offers to dye your sails, free' },
];

// ───────────────────────────── the data: job types ─────────────────────────────
// kind: one of KINDS below (the code for that kind of job). tiers: [lowest, highest] difficulty it comes in. weight: how
// often it is drawn. boards: where it is offered. needs: modules that must be running (checked through get()).
// Everything else is read by that kind's make(): clients, wording, sizes. Add a new job by adding an entry here.
export const MISSION_TYPES = [
  { id: 'inn-weight', kind: 'kg', tiers: [1, 2], weight: 3, boards: ['gull', 'home'], kg: [[3, 6], [8, 16]],
    clients: ['the Gull and Anchor', 'Mrs Penhale\'s smokery', 'the cannery', 'the harbour cook'], text: '{kg} of {species} for {client}' },
  { id: 'fish-count', kind: 'count', tiers: [1, 3], weight: 3, boards: ['gull', 'home'], n: [[3, 6], [3, 5], [2, 3]],
    clients: ['the Gull and Anchor', 'the fish market at Gullhaven', 'a wedding on the quay', 'the lighthouse keepers'], text: '{n} {species} for {client}' },
  { id: 'trophy', kind: 'size', tiers: [2, 3], weight: 2, boards: ['gull'], n: [[1, 2], [1, 2]], over: [1.15, 1.35],
    clients: ['the taxidermist', 'Captain Rowe\'s wall', 'the harbour office trophy case'], text: '{n} {species} over {min} for {client}' },
  { id: 'aquarium', kind: 'live', tiers: [2, 3], weight: 1.6, boards: ['gull', 'home'], maxKg: 2.4,
    clients: ['the harbour aquarium', 'Dr Quayle, the naturalist', 'the school on the hill'], text: 'One live {species} for {client}' },
  { id: 'spear', kind: 'method', method: 'spear', tiers: [1, 3], weight: 1.6, boards: ['gull', 'home'],
    clients: ['the spearfishing club', 'a bet in the tavern'], text: 'Spear {a} {species}' },
  { id: 'lure', kind: 'method', method: 'rod', lure: true, tiers: [2, 3], weight: 1.6, boards: ['gull'],
    clients: ['the tackle maker, to prove his lures', 'a bet in the tavern'], text: '{A} {species} on a {lure}' },
  { id: 'gather', kind: 'hand', tiers: [1, 2], weight: 2, boards: ['gull', 'home'], needs: ['critters'], n: [[3, 6], [4, 8]],
    clients: ['the Gull and Anchor kitchen', 'the cannery', 'Dr Quayle, the naturalist'], text: 'Gather {n} {species} by hand' },
  { id: 'salvage', kind: 'salvage', tiers: [2, 3], weight: 1.4, boards: ['gull'], needs: ['wrecks'],
    clients: ['the harbour museum', 'the Corrib\'s insurers', 'a collector in the tavern'], text: 'Raise {loot} from {wreck}' },
  { id: 'survey', kind: 'survey', tiers: [1, 3], weight: 1.4, boards: ['gull', 'home'],
    clients: ['the harbour office chart room', 'Dr Quayle, the naturalist'], text: 'Find and log {place}' },
  { id: 'observe', kind: 'observe', tiers: [1, 3], weight: 1.2, boards: ['gull', 'home'], needs: ['encounters'],
    clients: ['Dr Quayle, the naturalist', 'the school on the hill'], text: 'See {sight}' },
  { id: 'courier', kind: 'courier', tiers: [1, 3], weight: 1.6, boards: ['gull', 'home'],
    cargo: ['a crate of nets', 'the mail sacks', 'a barrel of salt', 'a coil of new rope', 'medicine for the keeper', 'a crate of tinned peaches', 'a box of lamp oil'],
    clients: ['the harbour office', 'the chandlery'], text: 'Deliver {cargo} to {island} by day {due}' },
  { id: 'storm', kind: 'weather', tiers: [1, 2], weight: 6, boards: ['gull', 'home'], needs: ['weather'], kg: [[10, 20], [20, 40]],
    clients: ['the fish market'], text: 'Bring {kg} of fish in before the storm' },
  { id: 'event', kind: 'event', tiers: [1, 2], weight: 6, boards: ['gull', 'home'], needs: ['events'],
    clients: ['the Gull and Anchor', 'the fish market'], text: '{n} {species} from the {event}' },
  { id: 'giant', kind: 'coop', tiers: [3, 3], weight: 5, boards: ['gull'], needs: ['session'],
    clients: ['the whole harbour'], text: 'Land a {species} over {min} together' },
];

// difficulty knobs per tier (index 1..3)
const MULT = [0, 1.5, 2.2, 3.25];          // reward over the market value of the same catch
const COURIER_KM = [0, 55, 80, 120];       // coins a kilometre: a long run must beat staying at home to fish
const DAYS = [0, [1, 2], [2, 3], [3, 4]];  // deadline: days after today
const REP = [0, 2, 4, 7];
const RARITY_OK = [null, ['common'], ['common', 'uncommon'], ['common', 'uncommon', 'rare']];
const SEA_BEH = new Set(['school', 'reef', 'patrol', 'cruise', 'pod']);
const HAND_BEH = new Set(['crawl', 'sessile', 'den', 'hover', 'burrow', 'drift']);
const LURE_FAMS = { spoon: 'spoon', popper: 'popper', jig: 'jig', plug: 'trolling plug' };

const priceOf = (sp, kg) => { const p = PRICES[sp.id] ?? sp.price ?? { base: 5, perKg: 1 }; const base = typeof p === 'number' ? 0 : p.base ?? 0, per = typeof p === 'number' ? p : p.perKg ?? 0; return base + per * kg; };
const typKg = (sp) => weightOf(sp, sp.length || ((sp.size?.[0] ?? 0.3) + (sp.size?.[1] ?? 0.5)) / 2);
const spName = (sp) => lower(sp.name);
const plural = (name, n) => (n === 1 ? name : /(fish|bass|sheephead|sheepshead|cod|pollack|redfish|mullet|seatrout|squid|grouse|tuna|bonito|halibut|sole|flounder|trout|mackerel|perch|snook|drum|wahoo|cobia|permit|tarpon|milkfish|mahi-mahi)$/i.test(name) ? name : /(sh|ch|ss|x)$/.test(name) ? name + 'es' : /[^aeiou]y$/.test(name) ? name.slice(0, -1) + 'ies' : name + 's');
const article = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

// Species pools by how they are taken, built once from the data.
let POOLS = null;
function pools() {
  if (POOLS) return POOLS;
  const ok = (sp) => !sp.protected && sp.rarity !== 'legendary' && Array.isArray(sp.zones) && sp.zones.length && (PRICES[sp.id] || sp.price);
  const lureList = (sp) => { const L = sp.catch?.lures; return Array.isArray(L) ? L : L && typeof L === 'object' ? Object.keys(L).filter((k) => L[k] > 0.6) : []; };
  POOLS = {
    rod: SPECIES.filter((sp) => ok(sp) && sp.family === 'bony' && SEA_BEH.has(sp.behaviour) && sp.catch?.rod && lureList(sp).length),
    spear: SPECIES.filter((sp) => ok(sp) && SEA_BEH.has(sp.behaviour) && sp.catch?.spear),
    hand: ALL_SPECIES.filter((sp) => ok(sp) && HAND_BEH.has(sp.behaviour) && sp.catch?.hand && !sp.lake),   // not the crater lake fish
    lureList,
  };
  POOLS.food = POOLS.rod.filter((sp) => typKg(sp) >= 0.25);   // nobody orders kilos of neon gobies
  return POOLS;
}

// ───────────────────────────── the kinds: the code behind each kind of job ─────────────────────────────
// make(type, tier, rng, G) -> job fields or null (G: the generation context). match(job, item, M) -> does this bag or hold
// item count for it. Delivery kinds share one progress rule (have / need), event kinds complete themselves.
export const KINDS = {
  kg: {
    deliver: true,
    make(T, tier, rng, G) {
      const sp = G.species(rng, tier, 'food'); if (!sp) return null;
      const [a, b] = T.kg[tier - 1] ?? T.kg[0], w0 = typKg(sp);
      const kg = Math.max(Math.ceil(w0 * 2), Math.round(a + rng() * (b - a)));
      if (kg / w0 > 14) return null;                                  // too many tiny fish to be fun
      const pay = (priceOf(sp, kg) + (priceOf(sp, 0)) * (kg / w0 - 1)) * MULT[tier];
      return { sp: sp.id, kg, pay, fresh: 1, words: { kg: `${kg} kg`, species: spName(sp) } };
    },
    match: (j, it, M) => it.speciesId === j.sp && M.fresh(it),
    measure: (j, items) => items.reduce((a, f) => a + f.weight, 0), need: (j) => j.kg,
    unit: (v, j) => `${fmtKg(v)} of ${fmtKg(j.kg)}`,
  },
  count: {
    deliver: true,
    make(T, tier, rng, G) {
      const sp = G.species(rng, tier, rng() < 0.5 ? 'food' : 'spear', (s) => typKg(s) >= 0.25); if (!sp) return null;   // table fish, not aquarium minnows
      const [a, b] = T.n[tier - 1] ?? T.n[0], n = Math.round(a + rng() * (b - a));
      return { sp: sp.id, n, pay: n * priceOf(sp, typKg(sp)) * MULT[tier], fresh: 1, words: { n: num(n), species: plural(spName(sp), n) } };
    },
    match: (j, it, M) => it.speciesId === j.sp && M.fresh(it), measure: (j, items) => items.length, need: (j) => j.n,
    unit: (v, j) => `${Math.min(v, j.n)} of ${j.n}`,
  },
  size: {
    deliver: true,
    make(T, tier, rng, G) {
      const sp = G.species(rng, tier, 'food', (s) => typKg(s) >= 1.5); if (!sp) return null;
      const [a, b] = T.n[tier - 2] ?? T.n[0], n = Math.round(a + rng() * (b - a)), over = T.over[tier - 2] ?? 1.2;
      let min = typKg(sp) * over; min = min >= 20 ? Math.round(min / 5) * 5 : min >= 4 ? Math.round(min) : Math.round(min * 10) / 10;
      return { sp: sp.id, n, min, pay: n * priceOf(sp, min) * MULT[tier] * 1.25 + 30, words: { n: num(n), species: plural(spName(sp), n), min: fmtKg(min) } };
    },
    match: (j, it) => it.speciesId === j.sp && it.weight >= j.min, measure: (j, items) => items.length, need: (j) => j.n,
    unit: (v, j) => `${Math.min(v, j.n)} of ${j.n} over ${fmtKg(j.min)}`,
  },
  live: {
    deliver: true,
    make(T, tier, rng, G) {
      const sp = G.species(rng, tier, 'rod', (s) => typKg(s) <= T.maxKg && typKg(s) >= 0.05); if (!sp) return null;
      return { sp: sp.id, n: 1, max: T.maxKg, pay: priceOf(sp, typKg(sp)) * 3 + 55 * tier, words: { species: spName(sp) } };
    },
    match: (j, it, M) => it.speciesId === j.sp && M.alive(it), measure: (j, items) => items.length, need: () => 1,
    unit: (v) => (v ? 'alive and ready' : 'not yet (needs a livewell or a bait bucket)'),
  },
  method: {
    deliver: true,
    make(T, tier, rng, G) {
      const P = pools();
      if (T.method === 'spear') {
        const sp = G.species(rng, tier, 'spear'); if (!sp) return null;
        return { sp: sp.id, n: 1, how: 'spear', pay: priceOf(sp, typKg(sp)) * MULT[tier] * 1.4 + 20, words: { a: article(spName(sp)), species: spName(sp) } };
      }
      const sp = G.species(rng, tier, 'rod', (s) => P.lureList(s).some((l) => LURE_FAMS[l])); if (!sp) return null;
      const fams = P.lureList(sp).filter((l) => LURE_FAMS[l]), fam = pick(rng, G.lead ? G.lead.lures(fams) : fams);
      return { sp: sp.id, n: 1, how: 'rod:' + fam, pay: priceOf(sp, typKg(sp)) * MULT[tier] * 1.4 + 25, words: { A: cap(article(spName(sp))), species: spName(sp), lure: LURE_FAMS[fam] } };
    },
    match: (j, it, M) => it.speciesId === j.sp && M.tagOf(it).startsWith(j.how), measure: (j, items) => items.length, need: () => 1,
    unit: (v, j) => (v ? 'ready' : j.how === 'spear' ? 'speared fish only' : `caught on a ${LURE_FAMS[j.how.slice(4)] ?? 'lure'} only`),
  },
  hand: {
    deliver: true,
    make(T, tier, rng, G) {
      const sp = G.species(rng, tier, 'hand'); if (!sp) return null;
      const [a, b] = T.n[tier - 1] ?? T.n[0], n = Math.round(a + rng() * (b - a));
      return { sp: sp.id, n, pay: n * Math.max(6, priceOf(sp, typKg(sp))) * MULT[tier], words: { n: num(n), species: plural(spName(sp), n) } };
    },
    match: (j, it) => it.speciesId === j.sp, measure: (j, items) => items.length, need: (j) => j.n,
    unit: (v, j) => `${Math.min(v, j.n)} of ${j.n}`,
  },
  salvage: {
    deliver: true,
    make(T, tier, rng, G) {
      const S = G.salvage(rng); if (!S) return null;
      const base = (LOOT_PRICES['loot-' + S.loot]?.base ?? 80);
      return { loot: S.loot, pick: S.pick, x: S.x, z: S.z, pay: base * 1.6 + 60 * tier, words: { loot: S.what, wreck: S.wreck } };
    },
    match: (j, it) => it.speciesId === 'loot-' + j.loot, measure: (j, items) => items.length, need: () => 1,
    unit: (v) => (v ? 'in your bag' : 'still on the wreck'),
  },
  survey: {
    auto: true,
    make(T, tier, rng, G) {
      const P = G.place(rng, tier); if (!P) return null;
      return { key: P.key, x: P.x, z: P.z, pay: 70 + 45 * tier + P.dist / 40, words: { place: P.name } };
    },
    check: (j, M) => M.found(j.key) && !j.had,
    unit: (v) => (v ? 'found' : 'not found yet'),
  },
  observe: {
    auto: true,
    make(T, tier, rng, G) {
      const E = G.sight(rng, tier); if (!E) return null;
      return { enc: E.id, sp: E.species, pay: 60 + 55 * tier, words: { sight: E.text }, hint: E.hint };
    },
    unit: (v) => (v ? 'seen' : 'not seen yet'),
  },
  courier: {
    auto: true,
    make(T, tier, rng, G) {
      const I = G.island(rng, tier); if (!I) return null;
      const extra = Math.ceil(I.dist / 3000);
      return { to: I.id, x: I.x, z: I.z, r: I.r, days: extra, pay: 60 + I.dist / 1000 * COURIER_KM[tier], words: { cargo: pick(rng, T.cargo), island: I.name } };
    },
    unit: (v, j) => (v ? 'delivered' : j.load ? 'aboard, sail it over' : 'load it at the quay (bring the boat close)'),
  },
  // A voyage steered by the stars (starvoyage.js). Never drawn by the daily generator (make returns null): starvoyage.js offers it
  // through addOfferSource, only at night under a clear sky, and finishes it. noPenalty: giving up or running out of time costs no reputation.
  starvoyage: {
    auto: true, noPenalty: true,
    make: () => null,
    unit: (v, j) => (v ? 'arrived' : `under way to ${islandName(j.to)} by the stars`),
  },
  weather: {
    deliver: true,
    make(T, tier, rng, G) {
      const F = G.storm(); if (!F) return null;
      const [a, b] = T.kg[tier - 1] ?? T.kg[0], kg = Math.round(a + rng() * (b - a));
      return { kg, byHour: F.hour, pay: kg * 6 * MULT[tier] + 40, sameDay: true, words: { kg: `${kg} kg` }, hint: `The glass is falling. A storm is due about ${String(Math.floor(F.hour)).padStart(2, '0')}:00.` };
    },
    match: (j, it, M) => !it.loot && M.fresh(it), measure: (j, items) => items.reduce((a, f) => a + f.weight, 0), need: (j) => j.kg,
    unit: (v, j) => `${fmtKg(v)} of ${fmtKg(j.kg)}, before ${String(Math.floor(j.byHour)).padStart(2, '0')}:00`,
  },
  event: {
    deliver: true,
    make(T, tier, rng, G) {
      const E = G.event(); if (!E) return null;
      // events.js names species groups (tuna, snapper, squid...); pick a priced rod fish from them, the same one for everyone
      const P = pools(), inG = function (s) { return (this && this.species ? this.species : E.species).some((g) => (G.groups && G.groups[g] ? G.groups[g].test(s.id) : g === s.id)); };
      const fit = (s) => typKg(s) >= 0.2 && typKg(s) <= 60, main = { species: [E.species[0]] };
      let list = P.rod.filter((s) => fit(s) && inG.call(main, s));   // the event's headline fish first (tuna for a tuna run)
      if (!list.length) list = P.rod.filter((s) => fit(s) && inG(s)); if (!list.length) return null;
      const sp = list[Math.floor(rng() * list.length)];
      const n = 2 + Math.floor(rng() * (2 + tier));
      return { sp: sp.id, n, ev: E.id, pay: n * priceOf(sp, typKg(sp)) * MULT[tier] + 30, sameDay: true, words: { n: num(n), species: plural(spName(sp), n), event: E.name } };
    },
    match: (j, it, M) => it.speciesId === j.sp && M.fresh(it), measure: (j, items) => items.length, need: (j) => j.n,
    unit: (v, j) => `${Math.min(v, j.n)} of ${j.n}`,
  },
  coop: {
    auto: true, coop: true,
    make(T, tier, rng, G) {
      const sp = G.species(rng, 3, 'rod', (s) => typKg(s) >= 60); if (!sp) return null;
      let min = typKg(sp) * 1.1; min = Math.round(min / 10) * 10;
      return { sp: sp.id, min, pay: priceOf(sp, min) * 2.2 + 250, words: { species: spName(sp), min: fmtKg(min) },
        hint: 'Needs two or more of you: one on the helm, one on the rod and the gaff. Everyone who took the job is paid.' };
    },
    unit: (v) => (v ? 'landed' : 'needs a crew of two or more'),
  },
};

// ───────────────────────────── jobs that lead somewhere ─────────────────────────────
// The board leans towards jobs that take this player to a place they have not been, or to a piece of gear they do not have and can pay for
// now (the shop price, not a coin of it taken). Pay, tiers, deadlines and words are the same jobs' as before. With friends in the game the
// board is the host's for everyone and nothing leans.
const FAM_BY = { spoon: ['spoon'], popper: ['popper'], jig: ['jig'], plug: ['plug'] };
export function leadOf(g) {
  const money = +g?.money || 0, up = (g?.yard && g.yard.up) || {}, own = new Set((g?.tackle && g.tackle.own) || []), been = new Set(['home']);
  const m = String(g?.explored || '').match(/;i=([^;]*)/); if (m) for (const id of m[1].split('.')) if (id) been.add(id);   // map.js: the islands found
  const tank = !!up.livewell || !!(g?.town && g.town.m && g.town.m.bucket), missing = ISLANDS.some((I) => !been.has(I.id));
  const wants = (fam) => (FAM_BY[fam] || []).some((id) => TACKLE_BY[id] && !own.has(id) && money >= (TACKLE_BY[id].price || 0));
  return {
    been,
    type: (t) => (t.kind === 'courier' ? (missing ? 1.5 : 1) : t.kind === 'survey' ? 1.5 : t.kind === 'live' ? (!tank && money >= LEAD_TANK ? 1.6 : 1) : 1),
    lures(fams) { const L = fams.filter(wants); return L.length ? [...fams, ...L] : fams; },
  };
}
const LEAD_TANK = 40;   // coins: the chandler's bait bucket, the first thing that keeps a fish alive (town.js BUCKET_PRICE)

// ───────────────────────────── createMissions ─────────────────────────────
export function createMissions({ state, world = null, boat = null, player = null, net = null, journal = null, sharedW = null,
  get = (k) => (typeof window !== 'undefined' && window.__tw ? window.__tw[k] ?? null : null) } = {}) {
  const extra = { wreckLoot: null, landmarks: null, trails: null, events: null, groups: null };
  import('./events.js').then((m) => { extra.groups = m.GROUPS || null; cache.clear(); }).catch(() => {});
  // optional data from modules that may not be wired yet (each loads on its own; a missing one only removes its jobs)
  import('./wrecks.js').then((m) => { extra.wreckLoot = m.WRECK_LOOT; extra.stories = m.STORIES; }).catch(() => {});
  import('./landmarks.js').then((m) => { extra.landmarks = m.LANDMARKS; }).catch(() => {});
  import('./guides.js').then((m) => { extra.trails = m.TRAILS ?? (Array.isArray(m.PLACES) ? m.PLACES.map((p) => ({ id: p.id, place: p.id })) : null); }).catch(() => {});

  const boards = {
    gull: { id: 'gull', name: 'Gullhaven harbour office', short: 'Gullhaven', x: NaN, z: NaN, moorX: NaN, moorZ: NaN, size: [3, 6] },
    home: { id: 'home', name: 'Driftwood Key notice board', short: 'home dock', x: NaN, z: NaN, moorX: NaN, moorZ: NaN, size: [2, 3] },
  };
  if (world && world.dock) { const D = world.dock; boards.home.x = D.x + 1.6; boards.home.z = D.zroot - 1.5; boards.home.moorX = D.x; boards.home.moorZ = (D.zroot + D.zend) / 2; }

  // ---- saved data
  function M() {
    let t = state.g.town; if (!t || typeof t !== 'object') t = state.g.town = {};
    let m = t.m;
    if (!m || typeof m !== 'object' || m.v !== 1) m = t.m = { v: 1, seed: (Math.random() * 1e9) | 0, act: [], rep: 0, done: 0, earned: 0, got: [], tags: {}, hist: [], bucket: false, taken: {} };
    if (!Array.isArray(m.act)) m.act = []; if (!Array.isArray(m.got)) m.got = []; if (!Array.isArray(m.hist)) m.hist = [];
    if (!m.tags || typeof m.tags !== 'object') m.tags = {}; if (!m.taken || typeof m.taken !== 'object') m.taken = {};
    return m;
  }
  const rep = () => M().rep | 0;
  const repTier = () => repTierOf(rep());
  const maxActive = () => REP_TIERS[repTier()].jobs;
  const has = (k) => {
    if (k === 'session') return !!net && net.mode !== 'solo' && net.peers().length > 0;
    if (k === 'critters') return !!get('critters');
    if (k === 'wrecks') return !!get('wrecks') && !!extra.wreckLoot;
    if (k === 'landmarks') return !!get('landmarks') && !!extra.landmarks;
    if (k === 'guides') return !!get('guides') && !!extra.trails;
    if (k === 'encounters') return !!get('encounters');
    if (k === 'weather') return !!get('weather') && typeof get('weather').at === 'function';
    if (k === 'events') { const E = get('events'); return !!E && typeof E.active === 'function'; }
    return !!get(k);
  };
  const found = (key) => !!(state.g.found && state.g.found[key]);

  // ---- the board generator. Same (seed, day, board, flags) -> same jobs; then a per-player solvability filter.
  function genParams() {
    if (net && net.mode === 'guest') { const w = net.hostPresence()?.w?.town; if (w && Number.isFinite(w.s) && Number.isFinite(w.d)) return { seed: w.s | 0, day: w.d | 0, coop: !!w.c, shared: true }; }
    return { seed: seed6(), day: state.g.day | 0, coop: has('session'), shared: has('session') };
  }
  const cache = new Map();
  const seed6 = () => Math.abs(M().seed | 0) % 1000000;   // net.js clamps shared numbers to 1e6: the board seed fits under it
  function offers(boardId) {
    const P = genParams(), key = `${boardId}:${P.seed}:${P.day}:${P.coop ? 1 : 0}${P.shared ? 's' : ''}:${has('wrecks') ? 1 : 0}${has('landmarks') ? 1 : 0}${has('critters') ? 1 : 0}${has('encounters') ? 1 : 0}${has('weather') ? 1 : 0}${has('events') ? 1 : 0}`;
    let list = cache.get(key);
    if (!list) { list = boards[boardId].size ? generate(boardId, P) : []; cache.set(key, list); if (cache.size > 12) cache.delete(cache.keys().next().value); }
    const act = M().act, taken = M().taken;
    const out = list.filter((j) => !taken[j.id] && !act.some((a) => a.id === j.id) && solvable(j));
    for (const S of sources) { let l = []; try { l = S.offer(boardId) || []; } catch (e) { l = []; } for (const j of l) if (!taken[j.id] && !act.some((a) => a.id === j.id)) out.push({ ...j, src: S.id }); }
    return out;
  }
  const sources = [];
  function addOfferSource(S) { if (S && S.id && typeof S.offer === 'function' && !sources.some((q) => q.id === S.id)) sources.push(S); }
  function generate(boardId, P) {
    const B = boards[boardId], rng = mulberry(hashStr(`${P.seed}|${P.day}|${boardId}`));
    const [lo, hi] = B.size, count = lo + Math.floor(rng() * (hi - lo + 1));
    const types = MISSION_TYPES.filter((T) => T.boards.includes(boardId) && (T.needs ?? []).every((n) => n === 'session' ? P.coop : has(n)));
    const out = [], usedSp = new Set(), usedKinds = {};
    const lead = P.shared ? null : leadOf(state.g), G = genContext(boardId, rng, usedSp, P, lead);
    for (let tries = 0; out.length < count && tries < 60; tries++) {
      // the first two jobs on every board are ones a newcomer can take (tier 1)
      const pickFrom = out.length < 2 ? types.filter((t) => t.tiers[0] <= 1) : types;
      const wOf = (t) => t.weight * (lead ? lead.type(t) : 1);
      let tw = 0; for (const T of pickFrom) tw += wOf(T) / (1 + (usedKinds[T.id] ?? 0) * 2.5);
      let r = rng() * tw, T = pickFrom[0];
      for (const t of pickFrom) { r -= wOf(t) / (1 + (usedKinds[t.id] ?? 0) * 2.5); if (r <= 0) { T = t; break; } }
      if (!T) break;
      // tiers spread across the board: the first job is easy, later ones harder (the home dock tops out at tier 2)
      const maxT = boardId === 'home' ? 2 : 3, want = out.length < 2 ? 1 : clamp(1 + Math.floor((out.length / Math.max(1, count - 1)) * maxT + rng() * 0.8), 1, maxT);
      const tier = clamp(want, T.tiers[0], Math.min(T.tiers[1], maxT));
      const K = KINDS[T.kind]; if (!K) continue;
      const f = K.make(T, tier, rng, G); if (!f) { usedKinds[T.id] = (usedKinds[T.id] ?? 0) + 0.5; continue; }
      const due = f.sameDay ? P.day : P.day + (f.days ?? 0) + DAYS[tier][0] + Math.floor(rng() * (DAYS[tier][1] - DAYS[tier][0] + 1));
      const job = makeJob(T, K, tier, f, boardId, P.day, out.length, due, rng);
      if (job.sp) usedSp.add(job.sp);
      usedKinds[T.id] = (usedKinds[T.id] ?? 0) + 1;
      out.push(job);
    }
    // (integration) a live fishing event always gets one job on the board: with every module in the game the weighted
    // draw above left it out on most days. It takes the last slot (tier 1, due today), drawn from the same seeded rng.
    const evT = types.find((t) => t.id === 'event');
    if (evT && out.length && !out.some((j) => j.ev)) {
      const f = KINDS.event.make(evT, 1, rng, G);
      if (f) out[out.length - 1] = makeJob(evT, KINDS.event, 1, f, boardId, P.day, out.length - 1, P.day, rng);
    }
    return out;
  }
  function makeJob(T, K, tier, f, boardId, day, i, due, rng) {
    const homeK = boardId === 'home' ? 0.85 : 1;
    const words = { ...f.words, client: pick(rng, T.clients), due: String(due) };
    const title = T.text.replace(/\{(\w+)\}/g, (m, k) => words[k] ?? m);
    const job = { id: `${boardId}${day}-${i}`, t: T.id, k: T.kind, tier, b: boardId, day, due, title: cap(title), client: words.client,
      pay: Math.max(15, Math.round(f.pay * homeK * (tier === 3 && repTier() === 3 ? 1.25 : 1) / 5) * 5), rep: REP[tier] };
    for (const k of ['sp', 'kg', 'n', 'min', 'max', 'how', 'loot', 'pick', 'x', 'z', 'r', 'key', 'to', 'enc', 'byHour', 'ev', 'hint', 'fresh']) if (f[k] != null) job[k] = f[k];
    if (K.coop) job.coop = 1;
    if (tier === 3 && rng() < 0.22) job.bonus = 'rare';   // a rare reward on top, now and then
    return job;
  }
  function genContext(boardId, rng, usedSp, P, lead = null) {
    const B = boards[boardId], from = { x: Number.isFinite(B.x) ? B.x : boardId === 'home' ? 0 : -1600, z: Number.isFinite(B.z) ? B.z : boardId === 'home' ? 0 : -3300 };
    const P0 = pools();
    return {
      groups: extra.groups, lead,
      species(rng2, tier, how, extraOk = null) {
        const pool = (P0[how] ?? P0.rod).filter((sp) => RARITY_OK[tier].includes(sp.rarity) && !usedSp.has(sp.id) && (!extraOk || extraOk(sp)));
        if (!pool.length) return null;
        // home leans to reef and open-water fish; Gullhaven to anything
        const w = pool.map((sp) => (boardId === 'home' && !sp.zones.some((z) => z === 'reef' || z === 'open') ? 0.25 : 1) * (sp.rarity === 'common' ? 1 : sp.rarity === 'uncommon' ? 0.7 : 0.35));
        let tw = 0; for (const x of w) tw += x; let r = rng2() * tw;
        for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
        return pool[pool.length - 1];
      },
      salvage(rng2) {
        const L = extra.wreckLoot; if (!L) return null;
        const list = SALVAGE_SPOTS.filter((s) => L[s.loot] && !found(s.pick));
        if (!list.length) return null;
        const s = pick(rng2, list);
        return { ...s, what: s.what ?? `the ${lower(L[s.loot].name)}` };
      },
      place(rng2, tier) {
        const list = [];
        if (has('landmarks')) for (const L of extra.landmarks) if (!found('lm:' + L.id)) list.push({ key: 'lm:' + L.id, name: L.name, x: L.x, z: L.z, dist: Math.hypot(L.x - from.x, L.z - from.z), under: !L.surface });
        if (has('guides')) for (const tr of extra.trails) if (GUIDE_NAMES[tr.place] && !found('place:guide-' + tr.place)) list.push({ key: 'place:guide-' + tr.place, name: GUIDE_NAMES[tr.place], x: NaN, z: NaN, dist: 2500, under: true });
        const fit = list.filter((p) => (tier === 1 ? p.dist < 3500 && !p.under : tier === 2 ? p.dist < 6000 : true));
        return fit.length ? pick(rng2, fit) : null;
      },
      sight(rng2, tier) {
        const list = ENCOUNTERS.filter((E) => SIGHTS[E.id] && SIGHTS[E.id].tier <= tier + 0 && SIGHTS[E.id].tier >= tier - 1);
        if (!list.length) return null;
        const E = pick(rng2, list);
        return { id: E.id, species: E.species, text: SIGHTS[E.id].text, hint: E.hint };
      },
      island(rng2, tier) {
        const list = ISLANDS.filter((I) => I.id !== (boardId === 'home' ? 'home' : 'cliffs')).map((I) => ({ ...I, dist: Math.hypot(I.x - from.x, I.z - from.z) }))
          .filter((I) => (tier === 1 ? I.dist < 3500 : tier === 2 ? I.dist >= 2000 && I.dist < 6500 : I.dist >= 3500));
        for (const I of list.slice()) if (I.id === 'kelprock' && state.g.found && state.g.found['place:kelprock']) list.push(I);   // Stillwater Rock, once seen: twice as likely, so there is a reason to go back
        if (lead) for (const I of list.slice()) if (!lead.been.has(I.id)) list.push(I);   // an island you have not been to: twice as likely
        return list.length ? pick(rng2, list) : null;
      },
      storm() {
        const W = get('weather'); if (!W || typeof W.at !== 'function') return null;
        const T0 = ((P.day - 1) * DAY_SECONDS);           // weather is a pure function of the clock: forecast the whole day
        for (let h = 9; h <= 19; h += 1) { const w = W.at(from.x, from.z, T0 + h * DAY_SECONDS / 24); if (w && w.sigma > 0.42) return { hour: h }; }
        return null;
      },
      event() {
        // a fishing event live now or starting later today (events.js); not the contest, not the sky shows
        const E = get('events'); if (!E || typeof E.active !== 'function') return null;
        const today = [...(E.active() || []), ...(typeof E.upcoming === 'function' ? E.upcoming(1) : [])]
          .filter((e) => e && e.id && !e.sky && e.kind !== 'contest' && Math.floor((e.start ?? 0) / 24) + 1 <= P.day && (e.end ?? 0) > (P.day - 1) * 24);
        for (const e of today) { const sp = Array.isArray(e.species) ? e.species : e.species ? [e.species] : []; if (sp.length) return { id: e.id, name: lower(e.name), species: sp }; }
        return null;
      },
    };
  }

  // ---- matching items, live fish, tags
  const itemsOf = (boardId) => {
    const out = [...state.g.bag];
    if (!boardId || holdReach(boardId)) out.push(...state.g.hold);
    return out;
  };
  function holdReach(boardId) {
    const B = boards[boardId]; if (!B || !boat || !Number.isFinite(B.moorX)) return !boardId;
    return Math.hypot(boat.position.x - B.moorX, boat.position.z - B.moorZ) < (B.moorR || 55);
  }
  const matchCtx = {
    fresh: (it) => !it.loot && state.freshness(it) >= 0.7,
    tagOf: (it) => M().tags[it.id] ?? '',
    alive: (it) => {
      if (it.loot || M().tags[it.id]?.startsWith('spear')) return false;
      const yard = state.g.yard, age = (state.g.day - it.caughtDay) + (state.g.time - it.caughtTime) / DAY_SECONDS;
      if (state.isLive ? state.isLive(it) : (yard && yard.up && yard.up.livewell && state.g.hold.includes(it) && it.weight < 3)) return true;     // the shipyard's livewell (galley.js: a tank holds so many)
      return !!M().bucket && it.weight <= 2.5 && age <= 0.5;                                                    // a bait bucket: half a day
    },
    found,
  };
  function progress(j, boardId = null) {
    const K = KINDS[j.k]; if (!K) return { have: 0, need: 1, ready: false, text: '' };
    if (K.deliver) {
      const items = itemsOf(boardId).filter((it) => K.match(j, it, matchCtx));
      const have = K.measure(j, items), need = K.need(j), late = j.byHour != null && (state.g.day > j.due || state.hour() >= j.byHour);
      return { have, need, ready: have >= need - 1e-6 && !late, items, text: K.unit(have, j) };
    }
    const done = !!j.ok;
    return { have: done ? 1 : 0, need: 1, ready: done, text: K.unit(done ? 1 : 0, j) };
  }

  // ---- actions
  let note = '', noteBad = false;
  function accept(id, boardId) {
    const m = M(), list = offers(boardId), j = list.find((x) => x.id === id);
    if (!j) return { ok: false, reason: 'That job is no longer on the board.' };
    if (j.tier > repTier() + 1 && !KINDS[j.k].open) return { ok: false, reason: `This job needs more standing in Gullhaven: you are a ${REP_TIERS[repTier()].name.toLowerCase()}. Finish smaller jobs first.` };
    if (m.act.length >= maxActive()) return { ok: false, reason: `You already have ${m.act.length} jobs, the most a ${REP_TIERS[repTier()].name.toLowerCase()} can take. Finish or drop one first.` };
    if (j.coop && !has('session')) return { ok: false, reason: 'This job needs at least two players in the same game.' };
    const src = j.src ? sources.find((S) => S.id === j.src) : null;
    if (src && src.check) { const c = src.check(j); if (c && c.ok === false) return { ok: false, reason: c.reason }; }
    const a = { ...j, at: state.g.day }; delete a.src;
    if (a.k === 'survey') a.had = found(a.key) ? 1 : 0;
    if (a.k === 'courier') a.load = holdReach(boardId) || (boat && Math.hypot(boat.position.x - (boards[boardId].x || 0), boat.position.z - (boards[boardId].z || 0)) < 90) ? 1 : 0;
    m.act.push(a); m.taken[j.id] = 1;
    if (src && src.accepted) src.accepted(a);
    state.emit('change'); state.save && state.save();
    return { ok: true, job: a };
  }
  function abandon(id) {
    const m = M(), i = m.act.findIndex((x) => x.id === id); if (i < 0) return { ok: false, reason: 'You do not have that job.' };
    const j = m.act[i]; m.act.splice(i, 1); const free = !!KINDS[j.k]?.noPenalty; if (!free) m.rep = Math.max(0, m.rep - 1); else delete m.taken[j.id];   // a free job can be taken again
    state.emit('mission', 'dropped', j); state.emit('change'); state.save && state.save();
    return { ok: true, text: free ? `You gave up the job: ${j.title}. Nobody minds.` : `You dropped the job: ${j.title}. The town will remember it a little.` };
  }
  function deliver(id, boardId) {
    const m = M(), j = m.act.find((x) => x.id === id); if (!j) return { ok: false, reason: 'You do not have that job.' };
    const K = KINDS[j.k];
    if (!K.deliver) return { ok: false, reason: 'This job finishes by itself when you do it.' };
    if (boardId && j.b !== boardId && j.b === 'gull') return { ok: false, reason: 'This job is for Gullhaven. Deliver it at the harbour office there.' };
    if (boardId && j.b !== boardId && j.b === 'home') return { ok: false, reason: 'This job is for Driftwood Key. Deliver it at the notice board on the home dock.' };
    if (boardId && j.b !== boardId && boards[j.b].far) return { ok: false, reason: `This job is for ${boards[j.b].short}. Deliver it there.` };
    const P = progress(j, boardId);
    if (!P.ready) {
      if (j.byHour != null && state.hour() >= j.byHour) return { ok: false, reason: 'Too late: the storm is here and the market has closed.' };
      const inHold = !holdReach(boardId) && state.g.hold.some((it) => K.match(j, it, matchCtx));
      return { ok: false, reason: inHold ? 'Some of it is in the boat\'s hold. Bring the boat alongside to unload it.' : `Not enough yet: ${P.text}.` };
    }
    // take what is needed, freshest and smallest-sufficient first
    const take = []; let have = 0; const need = K.need(j);
    const sorted = P.items.slice().sort((a, b) => (j.k === 'kg' || j.k === 'weather' || K.byKg ? b.weight - a.weight : a.weight - b.weight));
    for (const it of sorted) { if (have >= need - 1e-6) break; take.push(it.id); have += j.k === 'kg' || j.k === 'weather' || K.byKg ? it.weight : 1; }
    state.removeFish(take);
    return complete(j);
  }
  function complete(j, quiet = false) {
    const m = M(), i = m.act.indexOf(j); if (i < 0) return { ok: false, reason: 'That job is already finished.' };   // (paid once, whoever calls)
    m.act.splice(i, 1);
    const before = repTier();
    m.rep += j.rep; m.done++; m.earned += j.pay;
    state.addMoney(j.pay);
    const st = state.g.stats; st.earned = (st.earned ?? 0) + j.pay;
    m.hist.unshift([state.g.day, j.title, j.pay]); if (m.hist.length > 12) m.hist.length = 12;
    const extras = [];
    if (j.bonus) { const r = grantRare(true); if (r) extras.push(r); }
    for (const R of RARE_REWARDS) if (m.rep >= R.at && !m.got.includes(R.id)) { const r = grantRare(false, R.id); if (r) extras.push(r); }
    const up = repTier() > before ? `You are now a ${REP_TIERS[repTier()].name.toLowerCase()} in Gullhaven.${repTier() >= 2 ? ' The harbour master trusts you with larger consignments.' : ''}` : '';
    toast(`Job done: <b>${esc(j.title)}</b><span>${j.pay} coins${j.rep ? ` · reputation +${j.rep}` : ''}${up ? ' · ' + esc(up) : ''}${extras.map((e) => '<br>' + esc(e)).join('')}</span>`);
    state.emit('mission', 'done', j);
    state.emit('change'); state.save && state.save();
    void quiet;
    return { ok: true, text: `Paid ${j.pay} coins for: ${j.title}.`, extras };
  }
  function fail(j) {
    const m = M(), i = m.act.indexOf(j); if (i >= 0) m.act.splice(i, 1);
    const free = !!KINDS[j.k]?.noPenalty; if (!free) m.rep = Math.max(0, m.rep - 2); else delete m.taken[j.id];
    toast(`Job missed: <b>${esc(j.title)}</b><span>${free ? 'The time ran out. No harm done.' : 'The deadline passed. Reputation -2.'}</span>`, true);
    state.emit('mission', 'failed', j); state.emit('change');
  }
  // the rare rewards: a unique lure, a chart, a sail colour (each once; repeats give coins)
  function grantRare(bonus, id = null) {
    const m = M();
    const order = id ? [id] : ['lure', 'chart', 'sail'].filter((k) => !m.got.includes(k));
    for (const k of order) {
      if (k === 'lure') {
        const t = state.g.tackle, giveId = RARE_LURES.find((x) => TACKLE_BY[x] && !(t && t.n && t.n[x] > 0));
        if (t && t.n && Array.isArray(t.own) && giveId) { t.n[giveId] = (t.n[giveId] ?? 0) + 1; if (!t.own.includes(giveId)) t.own.push(giveId); }
        else state.addMoney(150);
        m.got.push('lure'); return `${RARE_REWARDS[0].text}${giveId && t ? `: ${lower(TACKLE_BY[giveId].name)}.` : ' (you have them all: he pays you 150 coins instead).'}`;
      }
      if (k === 'chart') {
        if (!Array.isArray(state.g.charts)) state.g.charts = [];
        const c = CHART_ORDER.find((x) => !state.g.charts.includes(x));
        if (c) { state.g.charts.push(c); state.emit('chart', c); } else state.addMoney(200);
        m.got.push('chart'); return `${RARE_REWARDS[1].text}${c ? ': it shows waters you have not charted.' : ' (you have every chart: 200 coins instead).'}`;
      }
      if (k === 'sail') {
        const y = state.g.yard;
        if (y && typeof y === 'object') { if (!y.paid || typeof y.paid !== 'object') y.paid = {}; const p = Array.isArray(y.paid.sail) ? y.paid.sail : (y.paid.sail = []); for (const v of [1, 3, 6]) if (!p.includes(v)) p.push(v); }
        m.got.push('sail'); return `${RARE_REWARDS[2].text}: tanbark, saffron and rose sail colours are yours at the shipyard.`;
      }
    }
    if (bonus) { state.addMoney(120); return 'A bonus of 120 coins from a grateful client.'; }
    return null;
  }

  // ---- events that finish jobs
  state.on('catch', (item) => {
    if (!item) return;
    // remember how it was caught: spear, or the rod with the lure family on the line
    let tag = item.method || '';
    if (item.method === 'rod') {
      const cur = state.g.tackle && state.g.tackle.cur, fam = (cur && TACKLE_BY[cur] && TACKLE_BY[cur].fam) || { bait: 1 };
      let best = 'bait', bw = 0; for (const f in fam) if (fam[f] > bw) { bw = fam[f]; best = f; }
      tag = 'rod:' + best;
    }
    const m = M(); m.tags[item.id] = tag;
    // co-op giant: landed here while friends are in the session
    for (const j of m.act.slice()) if (j.k === 'coop' && item.speciesId === j.sp && item.weight >= j.min && has('session')) { j.ok = 1; complete(j); }
  });
  state.on('sighting', (spId) => { for (const j of M().act.slice()) if (j.k === 'observe' && !j.ok && j.sp === spId && j.enc === 'whaleshark') { j.ok = 1; complete(j); } });
  state.on('encounter', (encId) => { for (const j of M().act.slice()) if (j.k === 'observe' && !j.ok && j.enc === encId) { j.ok = 1; complete(j); } });
  state.on('load', () => { turns.drop('missions'); cache.clear(); if (isOpen) render(); });   // (a notice still waiting belongs to the game before)
  function peerCatch(spId, kg) {
    for (const j of M().act.slice()) if (j.k === 'coop' && spId === j.sp && kg >= j.min) { j.ok = 1; complete(j); }
  }

  // ---- per frame
  let tick = 0, lastDay = -1;
  const _pos = { x: 0, z: 0 };
  function update(dt) {
    tick -= dt; if (tick > 0) { hudTick(dt); return; }
    tick = 0.5;
    const m = M();
    // co-op: the host shares its board seed and day
    if (net && net.mode === 'host' && sharedW) {
      const T = sharedW.town || (sharedW.town = {}); T.s = seed6(); T.d = state.g.day; T.c = has('session') ? 1 : 0;
    }
    if (lastDay !== state.g.day) { lastDay = state.g.day; if (isOpen) render(); }
    const pm = player && (player.mode === 'helm' || player.mode === 'crew') && boat ? boat.position : player ? player.position : null;
    if (pm) { _pos.x = pm.x; _pos.z = pm.z; }
    // tidy the catch tags (only fish still carried need one: in the bag, the hold, or the hold of a boat left at the yard)
    if (Math.random() < 0.02) { const keep = new Set([...state.g.bag, ...state.g.hold, ...Object.values((state.g.yard && state.g.yard.fleet) || {}).flatMap((b) => (b && Array.isArray(b.hold) ? b.hold : []))].filter(Boolean).map((f) => String(f.id))); for (const k in m.tags) if (!keep.has(k)) delete m.tags[k]; }
    for (const j of m.act.slice()) {
      if (state.g.day > j.due || (j.byHour != null && state.g.day >= j.due && state.hour() >= j.byHour + 2)) { fail(j); continue; }
      if (j.k === 'survey' && !j.ok && found(j.key) && !j.had) { j.ok = 1; complete(j); continue; }
      if (j.k === 'courier' && pm) {
        const B = boards[j.b];
        if (!j.load && boat && Number.isFinite(B.moorX) && Math.hypot(boat.position.x - B.moorX, boat.position.z - B.moorZ) < 90) { j.load = 1; toast(`Loaded aboard: <b>${esc(j.title.replace(/^Deliver /, '').replace(/ to .*/, ''))}</b><span>Sail it to ${esc(islandName(j.to))}.</span>`); }
        if (j.load && boat && Math.hypot(boat.position.x - j.x, boat.position.z - j.z) < j.r * 0.95) { j.ok = 1; complete(j); }
      }
    }
    hudTick(0);
  }

  // ───────────────────────────── UI: board panel, HUD tracker, toasts ─────────────────────────────
  injectCss();
  const root = document.createElement('div'); root.className = 'twb-root';
  root.innerHTML = '<div class="twb-panel" role="dialog" aria-label="Job board"></div>';
  const panel = root.firstChild;
  let isOpen = false, at = 'gull', tab = 'board';
  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' });
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { act(b.dataset.act, b.dataset); return; } if (e.target === root) closeBoard(); });
  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) closeBoard(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);
  let unsub = null;
  function openBoard(boardId = 'gull') {
    if (isOpen) return; if (!boards[boardId]) return;
    at = boardId; isOpen = true; tab = 'board'; note = '';
    pauseHold(state, 'missions', () => isOpen);
    document.body.appendChild(root); render();
    unsub = state.on('change', () => { if (isOpen) render(); });
  }
  function closeBoard() { if (!isOpen) return; isOpen = false; root.remove(); pauseRelease(state, 'missions'); if (unsub) { unsub(); unsub = null; } }
  function act(a, d) {
    if (a === 'close') return closeBoard();
    if (voyages && a.startsWith('rv-')) { const r = voyages.act(a, d, at); note = r ? r.note : ''; noteBad = !!(r && r.bad); return render(); }   // returnvoyage.js
    if (a === 'tab') { tab = d.tab; note = ''; return render(); }
    if (a === 'accept') { const r = accept(d.id, at); note = r.ok ? `Taken: ${r.job.title}. ${r.job.k === 'starvoyage' ? 'The compass and your position stay hidden until you arrive or give up (Give up, under Your jobs).' : KINDS[r.job.k].auto ? '' : KINDS[r.job.k].due ? `Deliver it here ${KINDS[r.job.k].due(r.job)}.` : `Deliver it here by the end of day ${r.job.due}.`}` : r.reason; noteBad = !r.ok; return render(); }
    if (a === 'deliver') { const r = deliver(d.id, at); note = r.ok ? r.text : r.reason; noteBad = !r.ok; return render(); }
    if (a === 'drop') { const r = abandon(d.id); note = r.ok ? r.text : r.reason; noteBad = !r.ok; return render(); }
  }
  // a notice pinned above the jobs: the Gullhaven fishing contest and other fishing events (run by events.js)
  function whatsOn() {
    const E = get('events'); if (!E || typeof E.upcoming !== 'function') return '';
    const out = [];
    try {
      const C = typeof E.contest === 'function' ? E.contest() : null;
      if (C && C.live) out.push(`<b>The Gullhaven fishing contest is on today.</b> Biggest fish in Gullhaven waters by sundown wins${C.event && C.event.prize ? ` ${C.event.prize} coins` : ' the prize'}.${C.best ? ` Your best so far: ${esc(C.best.name ?? '')} ${C.best.kg ?? ''} kg.` : ''}${C.rival ? ` To beat: ${esc(C.rival.name)} with ${esc(C.rival.fishName)}, ${C.rival.now ?? C.rival.kg} kg.` : ''}`);
      for (const e of E.upcoming(3)) { if (out.length >= 3) break; if (e.sky) continue; if (e.kind === 'contest' || e.known) out.push(`${esc(e.name)}${e.place ? ` at ${esc(e.place)}` : ''}: ${esc(e.when)}.`); }
    } catch (err) { return ''; }
    return out.length ? `<div class="twb-quiet twb-on"><b>Coming up</b><br>${out.join('<br>')}</div>` : '';
  }
  function dueText(j) {
    const d = j.due - state.g.day, own = KINDS[j.k]?.due?.(j); if (own) return own;   // (a job with an hour of its own: townjobs.js)
    if (j.k === 'starvoyage') {
      if (j.dl == null) return `${Math.round(j.budget / 60)} minutes to sail once you take it`;
      const left = Math.max(0, j.dl - ((state.g.day - 1) * DAY_SECONDS + state.g.time)), h = (j.dl % DAY_SECONDS) / DAY_SECONDS * 24;
      return `${left < 90 ? 'under a minute left' : `${Math.round(left / 60)} min left`}, by ${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
    }
    if (j.byHour != null) return `today before ${String(Math.floor(j.byHour)).padStart(2, '0')}:00`;
    return d <= 0 ? 'due today' : d === 1 ? 'due tomorrow' : `due day ${j.due} (${d} days)`;
  }
  function jobCard(j, mode) {
    const P = mode === 'offer' ? null : progress(j, at), locked = mode === 'offer' && j.tier > repTier() + 1 && !KINDS[j.k].open;
    const stars = '<i class="on"></i>'.repeat(j.tier) + '<i></i>'.repeat(3 - j.tier);
    const where = j.k === 'courier' || j.k === 'starvoyage' ? ` · to ${esc(islandName(j.to))}` : '';
    const bonus = j.bonus ? '<em>Rare reward</em>' : j.coop ? '<em>Co-op</em>' : '';
    let btn = '';
    if (mode === 'offer') btn = locked ? `<button disabled title="Needs more reputation">Locked</button>` : `<button class="go" data-act="accept" data-id="${j.id}">Take it</button>`;
    else {
      const K = KINDS[j.k];
      if (K.deliver) btn = `<button class="${P.ready ? 'go' : ''}" data-act="deliver" data-id="${j.id}">Deliver</button>`;
      btn += `<button data-act="drop" data-id="${j.id}" title="${KINDS[j.k].noPenalty ? 'Give up this job (no penalty)' : 'Drop this job (reputation -1)'}">${KINDS[j.k].noPenalty ? 'Give up' : 'Drop'}</button>`;
    }
    const prog = P ? `<div class="twb-prog"><i style="width:${Math.round(clamp(P.have / P.need, 0, 1) * 100)}%"></i></div><span class="twb-ptxt">${esc(P.text)}</span>` : '';
    const hint = j.hint ? `<span class="twb-hint">${esc(j.hint)}</span>` : '';
    return `<div class="twb-card${locked ? ' locked' : ''}${P && P.ready && KINDS[j.k].deliver ? ' ready' : ''}"><div class="twb-main"><div class="twb-stars" title="Difficulty ${j.tier} of 3">${stars}</div>
      <b>${esc(j.title)}</b>${bonus}<span>For ${esc(j.client)} · ${dueText(j)}${where}${j.b !== at && mode !== 'offer' ? ` · ${esc(boards[j.b]?.short ?? '')} job` : ''}</span>${hint}${prog}</div>
      <div class="twb-pay">${j.pay}<small> coins</small>${j.rep ? `<small class="rep">+${j.rep} rep</small>` : ''}</div><div class="twb-btns">${btn}</div></div>`;
  }
  function render() {
    if (!isOpen) return;
    const m = M(), B = boards[at], list = offers(at), T = REP_TIERS[repTier()], next = REP_TIERS[repTier() + 1];
    let body = '';
    if (tab === 'board') {
      body = list.length ? list.map((j) => jobCard(j, 'offer')).join('') : `<p class="twb-empty">${B.far ? 'No more work today. Ask again tomorrow.' : 'No more jobs today. New ones go up on the board every morning.'}</p>`;
      if (!B.far) body = whatsOn() + body;
      if (net && net.mode === 'guest') body = `<p class="twb-quiet">This is the host's board: everyone in your game sees the same jobs. Pay goes to whoever takes and finishes a job.</p>` + body;
    } else if (tab === 'voyage') { body = voyages.html(at);
    } else if (tab === 'mine') {
      body = m.act.length ? m.act.map((j) => jobCard(j, 'mine')).join('') : `<p class="twb-empty">You have no jobs. Take one from the board.</p>`;
      body += chainsHtml();
      body += `<p class="twb-quiet">Fish for a job must be fresh. Fish in the boat's hold count when the boat is moored close by. ${m.bucket ? 'Your bait bucket keeps one small fish alive for half a day.' : 'Live fish need the shipyard\'s livewell, or a bait bucket from the chandlery in Gullhaven.'}</p>`;
    } else {
      const pct = next ? Math.round(clamp((m.rep - T.at) / (next.at - T.at), 0, 1) * 100) : 100;
      body = `<div class="twb-rep"><b>${esc(T.name)}</b><span>${esc(T.text)}</span><div class="twb-prog"><i style="width:${pct}%"></i></div>
        <span class="twb-ptxt">Reputation ${m.rep}${next ? ` · ${next.at - m.rep} more to become a ${esc(next.name.toLowerCase())}` : ''} · up to ${T.jobs} jobs at once</span></div>
        <p class="twb-quiet">${m.done} jobs done for ${m.earned} coins. Rare rewards: ${RARE_REWARDS.map((R) => `${R.id === 'lure' ? 'a hand-made lure' : R.id === 'chart' ? 'an old chart' : 'free sail colours'} at ${R.at}${m.got.includes(R.id) ? ' (yours)' : ''}`).join(', ')}.</p>
        ${m.hist.length ? `<div class="twb-hist">${m.hist.map(([d, t, p]) => `<div><span>Day ${d}</span>${esc(t)}<b>${p}</b></div>`).join('')}</div>` : ''}`;
    }
    const tabs = [['board', `Today's jobs (${list.length})`], ['mine', `Your jobs (${m.act.length} of ${maxActive()})`], ['rep', 'Standing']]; if (B.far) tabs.pop();   // (the standing is Gullhaven's)
    if (!B.far && voyages && voyages.offered()) tabs.splice(1, 0, ['voyage', voyages.active() ? 'Your voyage' : 'A return voyage']);
    panel.innerHTML = `<div class="twb-head"><div><b>${esc(B.name)}</b><span>${esc(state.clockText())}</span></div><div class="twb-money">${state.g.money} coins</div>
      <button class="twb-x" data-act="close" aria-label="Close">Esc</button></div>
      <div class="twb-tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${n}</button>`).join('')}</div>
      <div class="twb-body">${body}</div>${note ? `<div class="twb-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`;
  }

  let voyages = null;   // the return voyage (returnvoyage.js): a section of the board and a row of the HUD

  // Longer quest chains from other modules (lighthouse.js): missions.addChain({ id, title, list() -> [{ id, title, text, state: 'done'|'active'|'open', where? }], onChange(fn) })
  const chains = [];
  function addChain(C) {
    if (!C || typeof C.list !== 'function' || chains.some((q) => q.id === C.id)) return;
    chains.push({ id: String(C.id), title: String(C.title || C.id), list: C.list });
    if (typeof C.onChange === 'function') C.onChange(() => { hudSig = ''; if (isOpen) render(); });
  }
  function chainSteps(C) { try { const l = C.list(); return Array.isArray(l) ? l : []; } catch (e) { return []; } }
  function chainsHtml() {
    let out = '';
    for (const C of chains) {
      const steps = chainSteps(C); if (!steps.length || steps.every((s) => s.state === 'done')) continue;
      const done = steps.filter((s) => s.state === 'done').length;
      out += `<div class="twb-card"><div class="twb-main"><b>${esc(C.title)}</b><span>${done} of ${steps.length} done</span>${steps.filter((s) => s.state === 'active').slice(0, 3).map((s) => `<span class="twb-hint">${esc(s.title)}: ${esc(s.text)}</span>`).join('')}</div></div>`;
    }
    return out;
  }

  // HUD tracker: the active jobs at the left edge, under the map button (the right edge holds coins, sonar and the fishing panel)
  const hud = document.createElement('div'); hud.className = 'twb-hud'; hud.setAttribute('aria-live', 'polite'); document.body.appendChild(hud);
  let hudSig = '', hudT = 0;
  function hudTick(dt) {
    hudT -= dt; if (hudT > 0) return; hudT = 0.5;
    const m = M(), V = voyages && !state.paused ? voyages.hudRow() : null, hidden = state.paused || !(m.act.length || V);
    let sig = hidden ? 'h' : V ? V.title + V.text : '';
    const rows = [];
    if (!hidden) for (const j of m.act.slice(0, 4)) { const P = progress(j); const r = `${j.title}|${P.text}|${dueText(j)}|${P.ready}`; sig += r; rows.push([j, P]); }
    if (sig === hudSig) return; hudSig = sig;
    hud.classList.toggle('off', hidden);
    if (hidden) return;
    hud.innerHTML = (V ? `<h4>Your voyage</h4><div><b>${esc(V.title)}</b><span>${esc(V.text)}</span></div>` : '') + (rows.length ? `<h4>Jobs</h4>` : '') + rows.map(([j, P]) => `<div class="${P.ready ? 'ready' : ''}"><b>${esc(j.title)}</b><span>${P.text ? esc(P.text) + ' · ' : ''}${esc(dueText(j))}</span></div>`).join('')
      + (m.act.length > 4 ? `<small>and ${m.act.length - 4} more (J, Jobs)</small>` : '');
  }
  const toastEl = document.createElement('div'); toastEl.className = 'twb-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl);
  let toastTimer = 0;
  const toast = (html, warn = false) => turns.take(() => putToast(html, warn), 5200, 'missions');   // (two jobs done by one landfall: one after the other)
  function putToast(html, warn) {
    toastEl.innerHTML = html; toastEl.classList.toggle('warn', !!warn); toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 5200);
  }

  // journal page
  if (journal && typeof journal.addPage === 'function') {
    journal.addPage({ id: 'jobs', label: 'Jobs', count: () => { const m = M(); return [m.done, m.done + m.act.length]; },
      html: () => {
        const m = M(), T = REP_TIERS[repTier()];
        return `<h3>Jobs and reputation</h3><p>${esc(T.name)} in Gullhaven: reputation ${m.rep}. ${m.done} jobs done for ${m.earned} coins.</p>`
          + (m.act.length ? `<h4>Taken</h4><ul>${m.act.map((j) => { const P = progress(j); return `<li><b>${esc(j.title)}</b> for ${esc(j.client)}. ${P.text ? esc(P.text) + ', ' : ''}${esc(dueText(j))}.${j.hint ? ' ' + esc(j.hint) : ''}</li>`; }).join('')}</ul>` : '<p>No jobs taken. The boards are at the Gullhaven harbour office and on the home dock.</p>')
          + chains.map((C) => { const st = chainSteps(C); return st.length ? `<h4>${esc(C.title)}</h4><ul>${st.map((x) => `<li>${x.state === 'done' ? '<s>' : ''}<b>${esc(x.title)}</b>${x.state === 'done' ? '</s>' : ''}${x.state === 'active' ? ': ' + esc(x.text) : x.state === 'open' ? ' (not started)' : ''}</li>`).join('')}</ul>` : ''; }).join('')
          + (m.hist.length ? `<h4>Done</h4><ul>${m.hist.map(([d, t, p]) => `<li>Day ${d}: ${esc(t)} (${p} coins)</li>`).join('')}</ul>` : '');
      } });
  }

  const api = {
    update, openBoard, closeBoard, get isOpen() { return isOpen; }, boards,
    addVoyages(v) { voyages = v; }, addChain, get chains() { return chains.map((C) => ({ id: C.id, title: C.title, steps: chainSteps(C) })); },
    addBoard(id, o) { if (!boards[id]) boards[id] = { id, x: NaN, z: NaN, ...o, moorX: o.x ?? NaN, moorZ: o.z ?? NaN, moorR: o.r, size: null }; }, genParams,
    setBoard(id, o) { const B = boards[id]; if (B) Object.assign(B, o); cache.clear(); },
    offers, active: () => M().act, accept, deliver, abandon, progress, complete: (id) => { const j = M().act.find((x) => x.id === id); return j ? complete(j) : null; },
    get rep() { return rep(); }, set rep(v) { M().rep = Math.max(0, v | 0); }, get repTier() { return repTier(); }, get maxActive() { return maxActive(); },
    peerCatch, data: M, has, toast, addOfferSource, fail: (id) => { const j = M().act.find((x) => x.id === id); if (j) fail(j); return !!j; },
    get bucket() { return !!M().bucket; }, set bucket(v) { M().bucket = !!v; },
    hud, root, KINDS, MISSION_TYPES,
    /** For tests: the board as generated before the per-player filter. */
    _generate: (boardId, day) => generate(boardId, { ...genParams(), day: day ?? genParams().day }),
    _solvable: (j) => solvable(j),
  };

  // a job is possible for this player: the species is still catchable that way, loot still on its wreck, the place unfound
  function solvable(j) {
    if (j.k === 'salvage') return !found(j.pick) || [...state.g.bag].some((it) => it.speciesId === 'loot-' + j.loot);
    if (j.k === 'survey') return !found(j.key);
    if (j.k === 'hand') return has('critters');
    if (j.k === 'coop') return has('session');
    if (j.k === 'weather' || j.k === 'event') return state.g.day <= j.due && (j.byHour == null || state.hour() < j.byHour - 1);
    if (j.sp && j.k !== 'observe') { const P = pools(); const ok = (j.how === 'spear' ? P.spear : j.k === 'hand' ? P.hand : [...P.rod, ...P.spear]).some((s) => s.id === j.sp); return ok; }
    return true;
  }
  return api;
}

// Salvage targets: loot that lies in a wreck (wrecks.js pickup ids), with a name for the job.
const SALVAGE_SPOTS = [
  { loot: 'bell', pick: 'wk-stm-bell', what: 'the Corrib\'s bell', wreck: 'the steamer in the wreck field' },
  { loot: 'bell', pick: 'wk-gal-bell', what: 'the San Telmo\'s bell', wreck: 'the galleon in the wreck field' },
  { loot: 'telegraph', pick: 'wk-stm-telegraph', wreck: 'the steamer\'s engine room' },
  { loot: 'astrolabe', pick: 'wk-gal-astrolabe', wreck: 'the galleon' },
  { loot: 'sewing', pick: 'wk-stm-sewing', what: 'a sewing machine', wreck: 'the steamer\'s hold' },
  { loot: 'sextant', pick: 'wk-pln-sextant', wreck: 'the seaplane west of home' },
  { loot: 'chrono', pick: 'wk-sub-chrono', wreck: 'the submarine on the lip of the trench' },
  { loot: 'amphora', pick: 'wk-anc-amphora-1', what: 'an old amphora', wreck: 'the ancient trader' },
  { loot: 'rum', pick: 'wk-sch-rum-1', what: 'a cask of the Kittiwake\'s rum', wreck: 'the schooner' },
].map((s) => ({ ...s, x: NaN, z: NaN }));
const GUIDE_NAMES = { grotto: 'the turtle grotto', lagoon: 'the dolphin lagoon', beach: 'the hidden cove under the cliffs', glowpool: 'the glowing sand bowl', hideaway: 'Pip\'s hideaway' };
const SIGHTS = {
  whale: { tier: 1, text: 'a humpback whale passing' }, dolphins: { tier: 1, text: 'dolphins riding your bow' },
  mantas: { tier: 2, text: 'mantas feeding at dusk' }, nesting: { tier: 2, text: 'a turtle nesting on a beach' },
  whaleshark: { tier: 2, text: 'a whale shark' }, sealions: { tier: 2, text: 'the sea lions at Stillwater Rock' },
  barnacle: { tier: 3, text: 'Old Barnacle, the ancient turtle' },
};
// the chandler's gift: the first of these (tackle.js ids) the player does not own yet
const RARE_LURES = ['octopus-skirt', 'glow', 'skirt', 'stickbait', 'slow-pitch', 'deep-diver'];
const CHART_ORDER = ['kelp', 'wrecks', 'trench', 'volcano', 'mangrove', 'cays', 'cliffs'];

function injectCss() {
  if (document.getElementById('twb-css')) return;
  const s = document.createElement('style'); s.id = 'twb-css';
  s.textContent = UI_SCALE_CSS + scalePx(`
.twb-root{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.35);font:13.5px/1.35 system-ui,sans-serif;color:#eaf7ff;
  padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.twb-panel{box-sizing:border-box;width:min(680px,100%);max-height:min(680px,100%);display:flex;flex-direction:column;background:rgba(8,30,46,.92);border:1px solid rgba(190,230,255,.18);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden;backdrop-filter:blur(6px)}
.twb-head{display:flex;align-items:center;gap:14px;padding:12px 14px;border-bottom:1px solid rgba(190,230,255,.12)}
.twb-head>div:first-child{flex:1}.twb-head b{font-size:16px}.twb-head span{margin-left:10px;color:#a9cbe0;font-size:12.5px}
.twb-money{color:#ffd27a;font-weight:600;font-size:15px}
.twb-panel button{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.12);border:1px solid rgba(190,230,255,.2);border-radius:8px;padding:6px 11px;cursor:pointer}
.twb-panel button:hover{background:rgba(190,230,255,.22)}.twb-panel button:focus-visible{outline:2px solid #ffd27a;outline-offset:1px}
.twb-panel button.go{background:#ffd27a;border-color:#ffd27a;color:#2a1c00;font-weight:600}.twb-panel button.go:hover{background:#ffe19c}
.twb-panel button[disabled]{opacity:.45;cursor:default}
.twb-x{padding:4px 9px!important;font-size:12px;color:#a9cbe0!important}
.twb-tabs{display:flex;gap:6px;padding:10px 14px 0;flex-wrap:wrap}.twb-tabs button{border-radius:8px 8px 0 0;border-bottom:none;background:transparent}.twb-tabs button.on{background:rgba(255,210,122,.18);color:#ffd27a;border-color:rgba(255,210,122,.4)}
.twb-body{padding:12px 14px;overflow-y:auto;overflow-x:hidden;flex:1 1 auto;min-height:0;overscroll-behavior:contain;border-top:1px solid rgba(190,230,255,.12);display:flex;flex-direction:column;gap:8px}
.twb-card{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:8px;background:rgba(190,230,255,.07)}
.twb-card.locked{opacity:.6}.twb-card.ready{box-shadow:inset 0 0 0 1px rgba(255,210,122,.6);background:rgba(255,210,122,.1)}
.twb-main{flex:1;min-width:0}.twb-main b{font-size:14px}.twb-main>span{display:block;color:#a9cbe0;font-size:12.5px;margin-top:2px}
.twb-main em{font-style:normal;font-size:11px;color:#2a1c00;background:#ffd27a;border-radius:6px;padding:1px 6px;margin-left:8px}
.twb-hint{display:block;color:#cfe3ef;font-size:12px;margin-top:3px;font-style:italic}
.twb-stars{display:inline-flex;gap:2px;margin-right:8px;vertical-align:1px}.twb-stars i{width:7px;height:7px;border-radius:2px;background:rgba(190,230,255,.2);display:block}.twb-stars i.on{background:#ffd27a}
.twb-pay{text-align:right;color:#ffd27a;font-weight:600;font-size:15px;white-space:nowrap}.twb-pay small{display:block;color:#a9cbe0;font-weight:400;font-size:11px}.twb-pay small.rep{color:#9fe3b4}
.twb-btns{display:flex;flex-direction:column;gap:5px}
.twb-prog{height:6px;border-radius:3px;background:rgba(255,255,255,.12);margin-top:6px;overflow:hidden}.twb-prog i{display:block;height:100%;background:#8fe3ff;border-radius:3px}
.twb-ptxt{display:block;color:#a9cbe0;font-size:12px;margin-top:3px}
.twb-empty,.twb-quiet{color:#a9cbe0;margin:4px 2px}.twb-quiet{font-size:12.5px}
.twb-rep{padding:10px;border-radius:8px;background:rgba(190,230,255,.07)}.twb-rep b{font-size:15px;color:#ffd27a}.twb-rep>span{display:block;color:#cfe3ef;margin-top:2px}
.twb-hist div{display:flex;gap:10px;padding:4px 2px;border-bottom:1px solid rgba(190,230,255,.08);font-size:12.5px}.twb-hist span{color:#a9cbe0;min-width:46px}.twb-hist b{margin-left:auto;color:#ffd27a}
.twb-note{padding:9px 14px;border-top:1px solid rgba(190,230,255,.12);color:#cfe9d8}.twb-note.bad{color:#ffb4a0}
.twb-hud{position:fixed;left:max(16px,env(safe-area-inset-left));top:calc(max(16px,env(safe-area-inset-top)) + 184px);width:min(250px,40vw);padding:8px 10px;background:rgba(8,30,46,.66);
  border-radius:10px;font:12px/1.3 system-ui,sans-serif;color:#eaf7ff;pointer-events:none;z-index:9;transition:opacity .25s}
.twb-hud.off{opacity:0}.twb-hud h4{margin:0 0 4px;font-size:11.5px;color:#ffd27a;font-weight:600;letter-spacing:.02em}
.twb-hud div{padding:3px 0;border-top:1px solid rgba(190,230,255,.1)}.twb-hud div b{display:block;font-weight:600;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.twb-hud div span{color:#a9cbe0;font-size:11.5px}.twb-hud div.ready b{color:#ffd27a}.twb-hud small{color:#a9cbe0}
.twb-toast{position:fixed;left:50%;top:calc(150px + env(safe-area-inset-top,0px));transform:translate(-50%,-10px);background:rgba(8,30,46,.9);color:#eaf7ff;padding:10px 16px;border-radius:10px;
  font:14px/1.35 system-ui,sans-serif;opacity:0;transition:opacity .3s,transform .3s;pointer-events:none;text-align:center;max-width:calc(100vw - 64px);z-index:21}
.twb-toast.show{opacity:1;transform:translate(-50%,0)}.twb-toast b{color:#ffd27a}.twb-toast span{display:block;color:#a9cbe0;font-size:12.5px;margin-top:2px}.twb-toast.warn b{color:#ffb4a0}
@media (max-width:560px){.twb-card{flex-wrap:wrap}.twb-pay{text-align:left}.twb-btns{flex-direction:row}}
.twb-head,.twb-tabs,.twb-note{flex:none}.twb-card{flex:none}
`, /^\.twb-(hud|toast)/);
  document.head.appendChild(s);
}
