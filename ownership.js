// Making the boat yours (docs/BOATS.md 1b, "Customising"; PHASE6.md fleet wave 2, agent "mine"): the helm (the tiller's
// style, the ship's bell, the pet's bed), the lights (string lights dressed from the masts to the rail, and their colour),
// her name (the nameboard's style and lettering on the transom, boards on both bows, the home port line), a burgee for each
// island that knows you, and the cabin you set out yourself (a saloon table, a chart table, a wall shelf with your trophies
// on it, a framed chart of the islands you have found, the bunk quilt). Rugs, pictures and the bulkhead lamp are
// boatlooks.js's (the Paint tab's "Below deck" cards); this module adds what was missing.
//
// Bought in the shipyard's Paint tab (shipyard.js lookPanels), paid per boat: price times the boat's factor (boatlooks.js
// boatFactor, docs/PROGRESSION.md item 4). Some things are found (the old bell from a wreck) or earned (burgees, trophies).
// Saved in state.g.own; sent to the crew in co-op as sharedW.own (the host's boat as the host set her out).
//
// How it draws: on deck one group on the boat (a toon mesh for the fittings, the lamps' glass on a material of their own,
// the bow boards on their name texture, the bell on its own pivot so it swings when rung, the lamps' glow as Points) and a
// sleeve on the tiller; below, furniture built into the cabin as cabins.js builds it (CABIN_HOOKS). The transom's name and
// the burgee are the boat's own meshes with a new texture. No three.js lights: the string lights add to the deck's pool of
// lamplight in the free lamp slot through boatlooks.js (lampExtra), which respects the shipyard's hold on it.
//
// Data-driven: where each thing goes is measured on the boat as built (her RIG entry, her cabin's SPECS, and rays cast at
// her own meshes), so a new boat takes them without code. RIG[tier].own = { bell: false, ... } turns a thing off for a boat.
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import * as THREE from 'three';
import { RIG, makeBatch, SHIP_NAME } from './ship.js';
import { TIERS, lookPanels } from './shipyard.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { WHEEL } from './helmseats.js';   // the ships' wheel, which wears the tiller's dress
import { CABIN_HOOKS, hasCabinFor, cabinSpec, tableSeat, SIT_LABEL } from './cabins.js';
import { boatFactor, deckY, railAt, DECK_PANEL_MORE } from './boatlooks.js';
import { PET_HOOKS } from './pet.js';
import { ISLANDS } from './atlas.js';
import { audio } from './audio.js';
import { LOOT_PRICES } from './catch.js';
import SPECIES_DATA from './species/index.js';
import { createFlags, burgeeFlies } from './flags.js';

// ───────── every number in one place ─────────
// The price list (coins for a boat of factor 1) and the options. Index 0 is always the boat as built (free). New keys go at
// the end: the co-op string lists them in this order. `need` on an option: found or earned first (see earned()).
export const OWN = {
  tiller:   { name: 'Tiller', group: 'helm', price: 220, hint: 'The tiller you steer by.', opts: [
    ['Plain varnished', 0, '#b07a48'], ['Turk\'s heads and a leather grip', 1, '#6e4528'], ['Brass-capped', 2, '#d0a548'], ['Carved mahogany', 3, '#7e3f24']] },
  bell:     { name: 'Ship\'s bell', group: 'helm', price: 300, hint: 'On the after face of the cabin, or its forward face where the after one is taken. E beside it rings it.', opts: [
    ['None', 0], ['Brass bell', 1, '#d6ad4f'], ['Bronze bell with a bell rope', 2, '#a8743a'], ['The old wreck bell', 3, '#6f8f74', 'loot-bell']] },
  bed:      { name: 'Pet\'s bed', group: 'helm', price: 150, hint: 'Where the ship\'s cat sleeps at night, aft of the cabin.', opts: [
    ['None', 0], ['Wicker basket', 1, '#c99b5b'], ['Sea-chest bed', 2, '#7a4b2c'], ['Rope mat', 3, '#cdb48a']] },
  string:   { name: 'String lights', group: 'lights', price: 450, hint: 'Lamps strung from the masts to the rail. Hung when the sails are down; lit at dusk.', opts: [
    ['None', 0], ['Glass lanterns', 1, '#ffd28a'], ['Paper lanterns', 2, '#e0794f']] },
  lampcol:  { name: 'Lamp colour', group: 'lights', price: 120, hint: 'The colour of the string lights and of the light they throw on deck.', opts: [
    ['Warm amber', 0, '#ffb45c'], ['Red', 1, '#ff6a4a'], ['Green', 2, '#7be08a'], ['Blue', 3, '#7fb2ff'], ['White', 4, '#fff4e2']] },
  board:    { name: 'Nameboard', group: 'name', price: 260, hint: 'How her name is set out on the transom.', opts: [
    ['Painted on', 0, '#ffe7ad'], ['Carved board, gilt letters', 1, '#5a3418'], ['Black board, white letters', 2, '#1d1d1f'], ['Brass letters', 3, '#d0a548']] },
  letters:  { name: 'Lettering', group: 'name', price: 120, hint: 'The letters of her name.', opts: [['Serif italic', 0], ['Roman capitals', 1], ['Script', 2], ['Block capitals', 3]] },
  bows:     { name: 'Bow boards', group: 'name', price: 300, hint: 'Her name on a board on both bows.', opts: [['None', 0], ['Name on both bows', 1]] },
  port:     { name: 'Home port', group: 'name', price: 60, hint: 'The line under her name. Any island you have found.', opts: ISLANDS.map((I, i) => [I.name, i]) },
  burgee:   { name: 'Burgee', group: 'name', price: 80, hint: 'An island\'s burgee, flown where the island knows you.', opts: [['Plain blue', 0, '#2a8fa8'],
    ...ISLANDS.map((I, i) => [I.name, i + 1, null, 'burgee:' + I.id])] },
  table:    { name: 'Saloon table', group: 'cabin', below: true, price: 350, hint: 'A table on one leg: forward in a cabin you stand in, between the berths in a small one.', opts: [
    ['None', 0], ['Drop-leaf table', 1, '#8a5a34'], ['Table with an oil lamp', 2, '#d6a94c']] },
  chart:    { name: 'Chart table', group: 'cabin', below: true, price: 420, hint: 'Against the forward bulkhead, under the chart. Cabins you stand in only.', opts: [
    ['None', 0], ['Chart table', 1, '#7a4b2c'], ['Chart table with a lamp', 2, '#d6a94c']] },
  shelves:  { name: 'Wall shelf', group: 'cabin', below: true, price: 200, hint: 'Along the port side of the cabin, under the portholes.', opts: [
    ['None', 0], ['Oak shelf', 1, '#b58a58'], ['Painted shelf', 2, '#efe8da']] },
  trophies: { name: 'Trophies', group: 'cabin', below: true, price: 150, hint: 'Your biggest catches, rare finds and journal medals, set out on the wall shelf.', opts: [
    ['Put away', 0], ['Set out on the shelf', 1, '#d0a548']] },
  charts:   { name: 'Wall chart', group: 'cabin', below: true, price: 180, hint: 'A framed chart of the islands you have found, aft to starboard.', opts: [
    ['None', 0], ['Chart of your islands', 1, '#9fc3cf']] },
  quilt:    { name: 'Bunk quilt', group: 'cabin', below: true, price: 160, hint: 'On the made-up bunk (the bunk part).', opts: [
    ['As made', 0], ['Patchwork', 1, '#b4553f'], ['Striped blanket', 2, '#3f6e9e'], ['Navy wool, red band', 3, '#22324d']] },
};
export const OWN_KEYS = Object.keys(OWN);
export const ownPrice = (k, tier) => Math.round(OWN[k].price * boatFactor(tier) / 5) * 5;
// A found or earned option is free to choose once you have it, but the shipwright takes a fee to fit it (a found bell).
export const FIT_FEE = { bell: 60 };

export const N = {
  // the bell (m, boat space; k scales it on boats over 10 m)
  bellR: 0.072, bellH: 0.13, bellArm: 0.15, bellSwing: 0.55, bellDecay: 2.2, bellReach: 0.95,
  // the pet's bed
  bedR: 0.17, bedLift: 0.05,
  // string lights: hung this far down the mast from its top, every `lampStep` along a line, kept `clear` from other gear
  houndsK: 0.7, lampStep: 0.5, lampEnd: 0.4, sag: 0.035, clear: 0.07, stowWait: 2.5, lineR: 0.006,
  tubeR: 0.3,                       // a mast's own section is narrower than this (m); a wider ring at a height is its crosstrees or spreaders
  poolK: 0.55,                      // the lamps' share of the deck's pool of light (boatlooks: rail lamps 0.7, cabin glow 0.45)
  // bow boards (one board's size on a 7 m boat; bigger boats scale it by length / 7, up to 1.7)
  bowW: 0.78, bowH: 0.15, bowCols: 10, bowBelowRail: 0.04,
  // below: the furniture's measures
  tableTop: 0.74, tableW: 0.6, tableD: 0.5, tableLeaf: 0.17, sitTableW: 0.44, sitTableD: 0.36, sitTableUp: 0.3,
  chartD: 0.42, chartW: 0.6, chartTop: 0.78, walkRoom: 0.34, bodyR: 0.24,
  shelfD: 0.13, trophyMaxH: 0.17, wallChartW: 0.34, wallChartH: 0.26,
  // co-op: how many fish and finds the crew sees on the host's shelf
  fishShown: 3, findsShown: 6, findRare: 100,
};

// ───────── which boats take what (from her shape; RIG[tier].own overrides) ─────────
// Measured, not guessed: the lugger's cabin is too low under her deckhouse for a shelf under the portholes (the side deck
// comes up to them), so she has no wall shelf and no trophies. The racing yacht's doghouse is too short and too low for one:
// 0.17 m of wall between the hanging locker and the end of its roof, and 5 cm under its portholes (forward of it her flush
// deck comes down to the settee backs). tests/own/own-node.mjs checks every boat that offers a thing really builds it.
export const NO_ROOM = { lugger: ['shelves', 'trophies'], yacht: ['shelves', 'trophies'] };
export function traitsOf(tier) {
  const G = RIG[tier]; if (!G) return {};
  const small = !!G.small, houses = (G.houses || []).filter((h) => !h.low), cab = hasCabinFor(tier), S = cabinSpec(tier);
  const t = {
    tiller: true, bell: !small && houses.length > 0, bed: !small, string: !small && !!(G.masts && G.masts.length) && !!(G.deck && G.deck.rail && G.deck.rail.length > 2),
    lampcol: !small && !!(G.masts && G.masts.length), board: true, letters: true, bows: !small, port: true, burgee: burgeeFlies(tier),   // (flags.js flies it over another masthead where ship.js left it off)
    table: cab, chart: cab && !(S && S.sit), shelves: cab, trophies: cab, charts: cab, quilt: cab,
  };
  for (const k of NO_ROOM[TIERS[tier] && TIERS[tier].id] || []) t[k] = false;
  return Object.assign(t, G.own || {});
}
export const fits = (tier, k) => !!traitsOf(tier)[k];

// ───────── the saved record: state.g.own = { v: 1, boats: { tier: { look, paid } }, finds: { lootId: day } } ─────────
const clampI = (v, n) => { v = v | 0; return v > 0 && v < n ? v : 0; };
export function cleanOwn(raw) {
  const out = { v: 1, boats: {}, finds: {} }, src = raw && typeof raw === 'object' && raw.boats && typeof raw.boats === 'object' ? raw.boats : {};
  for (const t of Object.keys(src)) {
    const tier = +t; if (!Number.isInteger(tier) || tier < 0 || tier > 63) continue;
    const b = src[t] || {}, look = {}, paid = {};
    for (const k of OWN_KEYS) {
      const n = OWN[k].opts.length;
      const have = Array.isArray(b.paid?.[k]) ? [...new Set(b.paid[k].map((v) => clampI(v, n)).filter((v) => v > 0))] : [];
      if (have.length) paid[k] = have;
      const v = clampI(b.look?.[k], n); if (v && have.includes(v)) look[k] = v;
    }
    if (Object.keys(look).length || Object.keys(paid).length) out.boats[tier] = { look, paid };
  }
  const f = raw && typeof raw === 'object' && raw.finds && typeof raw.finds === 'object' ? raw.finds : {};
  for (const id of Object.keys(f).slice(0, 80)) if (/^loot-[a-z0-9-]{1,24}$/.test(id)) out.finds[id] = Math.max(0, +f[id] || 0);
  return out;
}
const CODE = '0123456789abcdefghijklmnopqrstuvwxyz';
export function encodeOwn(look) { let s = ''; for (const k of OWN_KEYS) s += CODE[clampI(look && look[k], OWN[k].opts.length)]; return s.replace(/0+$/, ''); }
export function decodeOwn(s) {
  const look = {}; if (typeof s !== 'string') return look;
  OWN_KEYS.forEach((k, i) => { const v = clampI(CODE.indexOf(s[i] || '0'), OWN[k].opts.length); if (v) look[k] = v; });
  return look;
}
/** The look as drawn on a boat: only what fits her (trophies need the shelf). */
export function fittedLook(look, tier) {
  const out = {}; for (const k of OWN_KEYS) if (look[k] && fits(tier, k)) out[k] = look[k];
  if (!out.shelves) delete out.trophies;
  return out;
}
/** What the trophies are, as the crew is sent them: up to 3 fish (id, kg), up to 6 rare finds (ids), the medals, the islands. */
export function encodeTrophies(T) {
  const out = [`i${T.islands.toString(36)}.s${T.sets | 0}`];
  for (const [id, kg] of T.fish.slice(0, N.fishShown)) out.push(`f${String(id).slice(0, 40)}:${Math.round(kg * 10) / 10}`);
  let f = 'x'; for (const id of T.finds.slice(0, N.findsShown)) { const s = String(id).replace(/^loot-/, ''); if (f.length + s.length + 1 > 64) break; f += (f.length > 1 ? '.' : '') + s; }
  out.push(f);
  return out;
}
export function decodeTrophies(arr) {
  const T = { islands: 1, sets: 0, fish: [], finds: [] };
  if (!Array.isArray(arr)) return T;
  for (const s of arr) {
    if (typeof s !== 'string') continue;
    if (s[0] === 'i') { const m = s.match(/^i([0-9a-z]+)\.s(\d+)$/); if (m) { T.islands = parseInt(m[1], 36) | 0; T.sets = Math.min(20, +m[2] | 0); } }
    else if (s[0] === 'f') { const m = s.match(/^f([a-z0-9_-]{1,40}):([\d.]+)$/i); if (m && T.fish.length < N.fishShown) T.fish.push([m[1], Math.min(9999, +m[2] || 0)]); }
    else if (s[0] === 'x') for (const id of s.slice(1).split('.')) if (/^[a-z0-9-]{1,24}$/.test(id) && T.finds.length < N.findsShown) T.finds.push('loot-' + id);
  }
  return T;
}

// ───────── burgees: which islands know you ─────────
// Reputation exists in two places: Gullhaven's harbour (missions.js, state.g.town.m.rep, 35 = "Trusted hand") and the two
// quay markets (cooking.js, state.g.cook.rep.home and .gull, 45 = the third standing). The other islands keep no
// reputation, so there the burgee is earned by knowing the island: found, and every hidden place in its waters found
// (discoveries' places within the island's radius plus 400 m); an island with no hidden places of its own asks for
// the journal's "Every island" set instead.
export const BURGEE_RULE = { gullRep: 35, cookRep: 45, waters: 400 };
export function earnedBurgees(g, ctx = {}) {
  const out = new Set(), found = ctx.found || new Set(['home']), places = ctx.places || [];
  const town = g && g.town && g.town.m ? +g.town.m.rep || 0 : 0, cook = (g && g.cook && g.cook.rep) || {};
  if ((+cook.home || 0) >= BURGEE_RULE.cookRep) out.add('home');
  if (town >= BURGEE_RULE.gullRep || (+cook.gull || 0) >= BURGEE_RULE.cookRep) out.add('cliffs');
  for (const I of ISLANDS) {
    if (I.id === 'home' || I.id === 'cliffs' || !found.has(I.id)) continue;
    const mine = places.filter((p) => Number.isFinite(p.x) && Math.hypot(p.x - I.x, p.z - I.z) < I.r + BURGEE_RULE.waters);
    if (mine.length ? mine.every((p) => p.found) : !!ctx.allIslands) out.add(I.id);
  }
  return out;
}
export function burgeeHow(id) {
  if (id === 'home') return `Reach the third standing at the Driftwood Key quay market (${BURGEE_RULE.cookRep} standing).`;
  if (id === 'cliffs') return 'Become a trusted hand in Gullhaven, or reach the third standing at its quay market.';
  return 'Find the island and every hidden place in its waters.';
}

// ───────── the module ─────────
export function createOwnership({ state, boat, yard, net = null, w = null, player = null, crew = null, pet = null, journal = null, map = null }) {
  const model = boat.debug.model, st = boat.debug.st;
  let D = cleanOwn(state.g.own); state.g.own = D;
  state.on('load', () => { D = cleanOwn(state.g.own); state.g.own = D; });
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const boatRec = (tier) => D.boats[tier] || (D.boats[tier] = { look: {}, paid: {} });
  const myTier = () => yard.record.tier;
  const shownTier = () => ((yard.shown || yard.record).tier | 0);

  // ── finds: every bit of loot that goes in the bag is noted (the rare ones are trophies) ──
  if (typeof state.addLoot === 'function') {
    const base = state.addLoot;
    state.addLoot = (entry) => { const r = base.call(state, entry); if (r && entry && typeof entry.speciesId === 'string' && /^loot-[a-z0-9-]{1,24}$/.test(entry.speciesId) && !(entry.speciesId in D.finds)) { D.finds[entry.speciesId] = state.g.day | 0; } return r; };
  }
  const hasFound = (id) => id in D.finds || (state.g.bag || []).concat(state.g.hold || []).some((f) => f && f.speciesId === id);

  // ── what you have done: the islands found, the hidden places, the journal's sets ──
  const tw = () => (typeof window !== 'undefined' && window.__tw) || {};
  function foundIslands() {
    const out = new Set(['home']), m = String(state.g.explored || '').match(/;i=([^;]*)/);
    if (m) for (const id of m[1].split('.')) if (id) out.add(id);
    if (map && map.isFound) for (const I of ISLANDS) if (map.isFound(I.id)) out.add(I.id);
    return out;
  }
  function places() {
    const Dd = tw().discoveries, pl = Dd && Array.isArray(Dd.places) ? Dd.places : [];
    return pl.filter((p) => p && p.id != null).map((p) => ({ x: p.x, z: p.z, found: !!(p.found || (Dd.isFound && Dd.isFound(p.id))) }));
  }
  const sets = () => { try { return journal && journal.sets ? journal.sets() : []; } catch (e) { return []; } };
  let burgeeMemo = null, burgeeAt = -1;
  function burgees() {   // (a second's memo: the shipyard renders the panel often)
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (!burgeeMemo || now - burgeeAt > 1000) { const s = sets(); burgeeMemo = earnedBurgees(state.g, { found: foundIslands(), places: places(), allIslands: s.some((x) => x.id === 'islands' && x.done) }); burgeeAt = now; }
    return burgeeMemo;
  }
  /** Can this option be chosen yet? null when it can, else the plain reason. */
  function locked(k, i) {
    const need = OWN[k].opts[i] && OWN[k].opts[i][3];
    if (k === 'port' && i) { const I = ISLANDS[i]; return foundIslands().has(I.id) ? null : `Find ${I.name} first.`; }
    if (!need) return null;
    if (need.startsWith('loot-')) return hasFound(need) ? null : 'Found in a wreck: bring up an old ship\'s bell first.';
    if (need.startsWith('burgee:')) { const id = need.slice(7); return burgees().has(id) ? null : burgeeHow(id); }
    return null;
  }
  // the trophies as they stand now (mine), or as the host sent them
  function myTrophies() {
    const best = (state.g.stats && state.g.stats.best) || {};
    const fish = Object.keys(best).filter((id) => +best[id] > 0 && !id.startsWith('loot-')).map((id) => [id, +best[id]]).sort((a, b) => b[1] - a[1]).slice(0, N.fishShown);
    const LP = lootPrices();
    const finds = Object.keys(D.finds).filter((id) => (LP[id] ? LP[id].base : 0) >= N.findRare).sort((a, b) => (LP[b].base - LP[a].base) || (a < b ? -1 : 1)).slice(0, N.findsShown);
    let islands = 0; const fi = foundIslands(); ISLANDS.forEach((I, i) => { if (fi.has(I.id)) islands |= 1 << i; });
    return { fish, finds, sets: paidSets(), islands };
  }
  // The medals: how many of the journal's sets are paid. Counting them runs every set (P2-11, 1 ms or more), and a set is paid
  // only when its id joins the journal's paid list (journal.js checkRewards: r only grows, and a load swaps the whole record),
  // so the count is taken again when that list changes, not on the trophies' 2 s timer. While some paid id has no set in the
  // list yet (a module that adds its sets later: birding.js, the hidden places), it stays on the 2 s timer as before; and it
  // is recounted every 30 s in any case. A journal without data() (tests) is counted each time, as before.
  const paidMemo = { r: null, n: -1, at: -1, count: 0, ids: 0 }, paidStats = { counts: 0 };
  function paidSets() {
    const r = journal && typeof journal.data === 'function' ? journal.data()?.r : null, now = typeof performance !== 'undefined' ? performance.now() : 0;
    const wait = paidMemo.count < paidMemo.ids ? 2000 : 30000;
    if (!Array.isArray(r) || r !== paidMemo.r || r.length !== paidMemo.n || !(now - paidMemo.at <= wait)) {
      paidMemo.count = sets().filter((s) => s.paid).length; paidStats.counts++;
      paidMemo.r = Array.isArray(r) ? r : null; paidMemo.n = Array.isArray(r) ? r.length : -1; paidMemo.ids = Array.isArray(r) ? new Set(r).size : 0; paidMemo.at = now;
    }
    return paidMemo.count;
  }
  const lootPrices = () => LOOT_PRICES;

  // ── what is drawn ──
  const group = new THREE.Group(); group.name = 'own-looks';
  const toonMat = makeToonMaterial({ vertexColors: true, key: 'own-looks' });
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });   // the lamps' glass: lit at night in the lamp colour
  const bellMat = makeToonMaterial({ vertexColors: true, key: 'own-bell' });
  let solid = null, lamps = null, glow = null, bows = null, bowTex = null, bellG = null, tillerM = null, strung = null;
  const glowU = { uK: { value: 0 }, uH: { value: 600 }, uC: { value: new THREE.Color(1, 0.7, 0.36) } };
  const glowMat = new THREE.ShaderMaterial({ uniforms: glowU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aSize; uniform float uH; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uH / max(0.5, -mv.z), 1.0, 120.0); }`,
    fragmentShader: `uniform float uK; uniform vec3 uC; void main() { vec2 d = gl_PointCoord - 0.5; float a = smoothstep(1.0, 0.0, length(d) * 2.0); a *= a; gl_FragColor = vec4(uC * a * uK, 1.0); }` });
  let shownKey = '', shownLook = {}, drawnTier = -1, hostStr = null, hostLook = {}, hostTroph = null, hostTrophStr = '', stowedFor = 0, stringKey = '';
  const bellState = { swing: 0, v: 0, at: null, spot: null, k: 1 };
  let lampCount = 0;
  // ?own=full: every option on whatever boat is drawn (tests, the frame budget: the worst case)
  const FULL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('own') === 'full'
    ? { tiller: 1, bell: 2, bed: 1, string: 1, lampcol: 0, board: 1, letters: 1, bows: 1, port: 0, burgee: 0, table: 2, chart: 2, shelves: 1, trophies: 1, charts: 1, quilt: 1 } : null;

  function clearGroup() {
    for (const m of [solid, lamps, glow, bows]) if (m) { group.remove(m); m.geometry.dispose(); }
    if (bellG) { group.remove(bellG); bellG.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    if (bowTex) { bowTex.dispose(); bowTex = null; }
    solid = lamps = glow = bows = bellG = null; bellState.spot = null; stringKey = '';
    clearString();
  }
  function clearString() { if (strung) { for (const m of strung) { group.remove(m); m.geometry.dispose(); } strung = null; } }

  // ───────── the boat as built: her parts, measured in her own frame ─────────
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), _v = new THREE.Vector3();
  const partAt = (mesh, vi) => { const ps = mesh.userData.parts; if (!ps) return ''; let lo = 0; for (let i = 0; i < ps.length; i++) if (ps[i][1] <= vi) lo = i; else break; return ps[lo] ? ps[lo][0] : ''; };
  const boatMeshes = () => [model.hull, model.detail, model.rig].filter(Boolean);
  // Points along the boat's gear (each part's triangles: corners, centres and the edges every 8 cm), boat space, for clearances.
  function gearCloud(skip, extra = true) {
    model.root.updateMatrixWorld(true); inv.copy(model.root.matrixWorld).invert();
    const pts = [], names = [], A = new THREE.Vector3(), Bv = new THREE.Vector3(), Cv = new THREE.Vector3();
    let cur = '';
    const scan = (mesh, s, e) => {
      rel.multiplyMatrices(inv, mesh.matrixWorld); const P = mesh.geometry.attributes.position, n = Math.min(e, mesh.geometry.drawRange.count === Infinity ? P.count : mesh.geometry.drawRange.count);
      for (let t = s; t + 2 < n; t += 3) {
        A.fromBufferAttribute(P, t).applyMatrix4(rel); Bv.fromBufferAttribute(P, t + 1).applyMatrix4(rel); Cv.fromBufferAttribute(P, t + 2).applyMatrix4(rel);
        for (const [p, q] of [[A, Bv], [Bv, Cv], [Cv, A]]) { const k = Math.max(1, Math.ceil(p.distanceTo(q) / 0.08)); for (let j = 0; j < k; j++) { const u = j / k; pts.push(p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u, p.z + (q.z - p.z) * u); names.push(cur); } }
        pts.push((A.x + Bv.x + Cv.x) / 3, (A.y + Bv.y + Cv.y) / 3, (A.z + Bv.z + Cv.z) / 3); names.push(cur);
      }
    };
    for (const m of boatMeshes()) {
      if (m.geometry.index) continue;
      const ps = m.userData.parts || [], n = m.geometry.attributes.position.count;
      ps.forEach(([name, s], i) => { if (!skip.test(name)) { cur = name; scan(m, s, i + 1 < ps.length ? ps[i + 1][1] : n); } });
    }
    if (extra) {   // the spars on their pivots, the furled cloth, the lanterns and lights
      cur = 'spars';
      for (const p of [model.boomPivot, ...((model.extra && model.extra.booms) || []).map((b) => b.pivot)]) if (p) p.traverse((o) => { if (o.isMesh && o.visible && !o.geometry.index) scan(o, 0, o.geometry.attributes.position.count); });
      const Bn = model.bundles; if (Bn && Bn.mesh.visible && !Bn.mesh.geometry.index) scan(Bn.mesh, 0, Bn.mesh.geometry.attributes.position.count);
      { const Q = model.extra && model.extra.square; if (Q && Q.masts && Q.yards.visible && !Q.yards.geometry.index) { cur = 'yards'; scan(Q.yards, 0, Q.yards.geometry.attributes.position.count); cur = 'spars'; } }   // (the barque's yards, all masts in one mesh on the boat: brig.js buildSquareRigs)
      for (const c of model.root.children) if (c.isMesh && (c.material === model.lanternMat || c.material === model.navMat) && !c.geometry.index) scan(c, 0, c.geometry.attributes.position.count);
      model.tiller.traverse((o) => { if (o.isMesh && o !== tillerM && !o.geometry.index) scan(o, 0, o.geometry.attributes.position.count); });
    }
    return hashCloud(pts, names);
  }
  function hashCloud(pts, names = null, C = 0.2) {
    const G = new Map();
    for (let i = 0; i < pts.length; i += 3) { const k = `${Math.floor(pts[i] / C)},${Math.floor(pts[i + 1] / C)},${Math.floor(pts[i + 2] / C)}`; let a = G.get(k); if (!a) G.set(k, a = []); a.push(i); }
    return { pts, G, C, hit: '',
      /** Any gear point within r of (x, y, z)? */
      near(x, y, z, r) { const c = this.C; for (let ix = Math.floor((x - r) / c); ix <= Math.floor((x + r) / c); ix++) for (let iy = Math.floor((y - r) / c); iy <= Math.floor((y + r) / c); iy++) for (let iz = Math.floor((z - r) / c); iz <= Math.floor((z + r) / c); iz++) {
        const a = this.G.get(`${ix},${iy},${iz}`); if (a) for (const i of a) if (Math.abs(pts[i] - x) < r && Math.abs(pts[i + 1] - y) < r && Math.abs(pts[i + 2] - z) < r && Math.hypot(pts[i] - x, pts[i + 1] - y, pts[i + 2] - z) < r) { this.hit = names ? names[i / 3] : ''; return true; } }
        return false; },
      /** Any gear point inside the box? */
      inBox(x0, y0, z0, x1, y1, z1) { const c = this.C; for (let ix = Math.floor(x0 / c); ix <= Math.floor(x1 / c); ix++) for (let iy = Math.floor(y0 / c); iy <= Math.floor(y1 / c); iy++) for (let iz = Math.floor(z0 / c); iz <= Math.floor(z1 / c); iz++) {
        const a = this.G.get(`${ix},${iy},${iz}`); if (a) for (const i of a) if (pts[i] > x0 && pts[i] < x1 && pts[i + 1] > y0 && pts[i + 1] < y1 && pts[i + 2] > z0 && pts[i + 2] < z1) { this.hit = names ? names[i / 3] : ''; return true; } }
        return false; } };
  }
  // A ray at the boat's own meshes, boat space in and out: { p, n, part } of the first hit on a part `want` accepts, or null.
  const rc = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _nm = new THREE.Matrix3();
  function cast(o, d, want, far = 20) {
    model.root.updateMatrixWorld(true);
    _o.copy(o).applyMatrix4(model.root.matrixWorld); _d.copy(d).transformDirection(model.root.matrixWorld);
    rc.set(_o, _d); rc.far = far;
    const hits = rc.intersectObjects(boatMeshes(), false);
    inv.copy(model.root.matrixWorld).invert();
    for (const h of hits) {
      const part = partAt(h.object, h.face.a);
      if (!want.test(part)) { if (/^(cap|bulwark|rails)$/.test(part) && want.source.includes('hull')) return null; continue; }
      const p = h.point.clone().applyMatrix4(inv), n = h.face.normal.clone().applyMatrix3(_nm.getNormalMatrix(rel.multiplyMatrices(inv, h.object.matrixWorld))).normalize();
      return { p, n, part };
    }
    return null;
  }
  const scaleOf = (G) => Math.min(1.7, Math.max(1, (G.L || 7) / 7));

  // ───────── the deck things ─────────
  const why = [], lastLines = [];   // (tests: why something was left off this boat; the string lights' lines, end to end)
  function build(L, tier) {
    clearGroup(); why.length = 0;
    const G = RIG[tier], S = makeBatch(), Lm = makeBatch();
    if (L.bell) buildBell(G, L.bell);
    if (L.bed) buildBed(S, G, L.bed);
    if (L.bows) buildBows(G, L);
    if (S.triangles) { solid = S.mesh(toonMat); solid.name = 'own-solid'; solid.castShadow = true; group.add(solid); }
    if (Lm.triangles) { lamps = Lm.mesh(lampMat); lamps.name = 'own-lamps'; group.add(lamps); }
    buildTiller(G, L.tiller | 0);
  }

  // The tiller's dress: on the tiller's own group (it turns with the rudder). The rod as ship.js builds it (keelboats and the
  // small boats differ), so the sleeve fits it; the helmsman's hand is at 0.95 m along.
  const ROD = { keel: { a: [0, 0.02, 0], b: [0, 0.103, 1.265], r0: 0.04, r1: 0.026 }, small: { a: [0, 0.085, -0.1], b: [0, 0.097, 1.02], r0: 0.024, r1: 0.018 } };
  // A boat steered from a wheel (helmseats.js buildWheel) wears the same three dresses on her wheel, and they turn with it.
  function dressWheel(G, style) {
    const r = G.wheel.r, cat = !!G.cat, w = cat ? 0.021 : WHEEL.rimW, n = cat ? 6 : WHEEL.spokes, h1 = r + (cat ? 0.12 : WHEEL.handle), hr = cat ? 0.019 : 0.017, T = makeBatch(), V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
    const P = (a, q, z = 0) => V(q * Math.sin(a), q * Math.cos(a), z);
    const arc = (a0, a1, rad, col, seg = 7) => { const m = Math.max(2, Math.ceil((a1 - a0) / 0.16)); for (let i = 0; i < m; i++) T.rod(P(a0 + (a1 - a0) * i / m, r), P(a0 + (a1 - a0) * (i + 1) / m, r), rad, rad, col, seg); };
    T.tag('owntiller');
    if (style === 1) {   // leather where the two hands go, a rope knot at each end of it
      for (const s of [1, -1]) { const c = s * WHEEL.grip, d = 0.34; arc(c - d, c + d, w + 0.005, '#6e4528'); for (const e of [-d, d]) arc(c + e - 0.035, c + e + 0.035, w + 0.011, '#efe3c6', 8); }
    } else if (style === 2) {   // brass caps on the handles, a brass sleeve round the rim at every spoke
      for (let k = 0; k < n; k++) { const a = k * 2 * Math.PI / n, p = P(a, h1); T.geo(new THREE.SphereGeometry(hr + 0.007, 8, 6), '#d0a548', T.at(p.x, p.y, 0)); arc(a - 0.07, a + 0.07, w + 0.005, '#d0a548', 8); }
    } else {   // carved: mahogany between the spokes with rings cut in it, a scroll knob on each handle
      for (let k = 0; k < n; k++) { const a = k * 2 * Math.PI / n, g = 2 * Math.PI / n, p = P(a, h1); arc(a + 0.14, a + g - 0.14, w + 0.004, '#7e3f24'); for (const f of [0.3, 0.5, 0.7]) arc(a + g * f - 0.018, a + g * f + 0.018, w + 0.008, '#5c2c18'); T.geo(new THREE.SphereGeometry(hr + 0.008, 8, 6), '#7e3f24', T.at(p.x, p.y, 0, 0, 0, -a, 1, 1.25, 1)); }
    }
    tillerM = T.mesh(toonMat); tillerM.name = 'own-tiller'; tillerM.castShadow = true; tillerM.frustumCulled = false; model.helmWheel.bone.add(tillerM);
  }
  function buildTiller(G, style) {
    if (tillerM) { if (tillerM.parent) tillerM.parent.remove(tillerM); tillerM.geometry.dispose(); tillerM = null; }
    if (!style) return;
    if (G.wheel && model.helmWheel && model.helmWheel.bone) { dressWheel(G, style); return; }
    const R = G.small ? ROD.small : ROD.keel, a = new THREE.Vector3(...R.a), b = new THREE.Vector3(...R.b), len = a.distanceTo(b);
    const at = (s) => a.clone().lerp(b, s / len), rAt = (s) => R.r0 + (R.r1 - R.r0) * s / len, T = makeBatch();
    T.tag('owntiller');
    const knot = (s, col) => { const p = at(s), q = at(s + 0.001), dir = q.sub(p).normalize(), m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir), new THREE.Vector3(1, 1, 1));
      T.geo(new THREE.TorusGeometry(rAt(s) + 0.004, 0.0075, 5, 12), col, m); };
    const sleeve = (s0, s1, col, dr = 0.004, seg = 10) => T.rod(at(s0), at(s1), rAt(s0) + dr, rAt(s1) + dr, col, seg, true);
    const end = len - 0.005;
    if (style === 1) {   // a leather grip where the hand goes, a Turk's head at each end of it and one at the rudder head
      sleeve(len - 0.42, len - 0.06, '#6e4528'); knot(len - 0.43, '#efe3c6'); knot(len - 0.05, '#efe3c6'); knot(len - 0.47, '#efe3c6'); knot(0.16, '#efe3c6');
    } else if (style === 2) {   // a brass knob on the end and a brass ferrule at the rudder head
      const p = at(end); T.geo(new THREE.SphereGeometry(rAt(end) + 0.012, 10, 7), '#d0a548', T.at(p.x, p.y, p.z)); sleeve(len - 0.05, end, '#d0a548', 0.003);
      sleeve(0.04, 0.12, '#d0a548', 0.005);
    } else {   // carved: a mahogany sleeve with rings cut in it and a scroll knob
      sleeve(len - 0.5, len - 0.02, '#7e3f24', 0.003);
      for (let s = len - 0.46; s < len - 0.05; s += 0.06) knot(s, '#5c2c18');
      const p = at(end); T.geo(new THREE.SphereGeometry(rAt(end) + 0.014, 10, 7), '#7e3f24', T.at(p.x, p.y + 0.004, p.z, 0, 0, 0, 1, 0.8, 1.25));
    }
    tillerM = T.mesh(model.tiller.children[0] ? model.tiller.children[0].material : toonMat);   // (the tiller's own material: it follows it in and out of the far view)
    tillerM.name = 'own-tiller'; tillerM.castShadow = true; model.tiller.add(tillerM);
  }

  // The bell: on a bracket on the after face of the cabin house, to port of the companionway (starboard if port is taken),
  // found by casting at the house and kept clear of what is on that face (doors, glass, a life ring). A boat over 10 m hangs
  // the bigger bell (k 1.2); where her house's faces are too low to hang it clear of the deck (the racing yacht's 0.4 m
  // doghouse), the ordinary bell (k 1) is tried in the same places.
  function bellPlace(G, style) {
    const h = (G.houses || []).filter((q) => !q.low).sort((p, q) => p.z0 - q.z0)[0]; if (!h) return null;
    const cloud = gearCloud(/^(deck|hull|keel|house\d+|cap|bulwark)$/);
    for (const k of G.L > 10 ? [1.2, 1] : [1]) { const P = bellPlaceK(G, style, h, k, cloud); if (P) return P; }
    return null;
  }
  function bellPlaceK(G, style, h, k, cloud) {
    const r = N.bellR * k, drop0 = 0.05 * k + N.bellH * k + 0.03;
    // the after face first (to port, then starboard, high then lower), then the forward face; each spot clear of the gear on that face
    for (const s of [-1, 1]) for (const yk of [0.8, 0.62]) for (const sx of [1, -1]) for (let x = 0.3; x < h.w - 0.1; x += 0.04) {
      const zf = s < 0 ? h.z0 : h.z1, y = deckY(G, zf) + h.h * yk - 0.05 * k, X = sx * x;
      const rope = style === 2 ? Math.max(0, Math.min(0.1 * k, y - drop0 - deckY(G, zf) - 0.08)) : 0, drop = drop0 + rope;   // (a bell rope as long as the face allows)
      if (y - drop < deckY(G, zf) + 0.05) { if (x === 0.3 && sx > 0) why.push(`bell ${s < 0 ? 'aft' : 'fwd'} at ${yk}: too low on the face`); continue; }
      const hit = cast(new THREE.Vector3(X, y, zf + s * 2), new THREE.Vector3(0, 0, -s), /^house\d+$/, 4);
      if (!hit || Math.abs(hit.p.z - zf) > 0.25) continue;
      const z = hit.p.z, arm = N.bellArm * k, za = Math.min(z, z + s * (arm + r + 0.05)), zb = Math.max(z, z + s * (arm + r + 0.05));
      if (cloud.inBox(X - r - 0.04, y - drop - 0.03, za, X + r + 0.04, y + 0.06, zb)) { why.push(`bell ${s < 0 ? 'aft' : 'fwd'} x ${X.toFixed(2)}: ${cloud.hit} in the way`); continue; }
      return { x: X, y, z, k, s, rope };
    }
    return null;
  }
  function buildBell(G, style) {
    const P = bellPlace(G, style); if (!P) return;
    const { x, y, z, k, s } = P, metal = OWN.bell.opts[style][2], dark = '#3b3631';
    const fix = makeBatch(), sw = makeBatch(), arm = N.bellArm * k, ax = z + s * arm;
    fix.tag('ownbell');
    fix.box(0.05 * k, 0.17 * k, 0.016, dark, x, y, z + s * 0.008);                       // the backing plate on the house
    fix.rod(new THREE.Vector3(x, y + 0.04 * k, z + s * 0.01), new THREE.Vector3(x, y + 0.04 * k, ax), 0.012 * k, 0.01 * k, dark, 6, true);   // the arm
    fix.rod(new THREE.Vector3(x, y - 0.05 * k, z + s * 0.01), new THREE.Vector3(x, y + 0.035 * k, ax - s * 0.05 * k), 0.008 * k, 0.008 * k, dark, 5, true);   // its brace
    fix.geo(new THREE.TorusGeometry(0.018 * k, 0.005 * k, 5, 10), dark, fix.at(x, y + 0.025 * k, ax, 0, Math.PI / 2, 0));   // the eye the bell hangs from
    // the bell itself, about its pivot (the eye): a lathed bell, its crown, the clapper and (bronze) a bell rope
    sw.tag('ownbell');
    const R = N.bellR * k, H = N.bellH * k, prof = [];
    for (let i = 0; i <= 8; i++) { const u = i / 8, rr = R * (0.52 + 0.48 * Math.pow(u, 2.2)) + (u > 0.9 ? 0.006 * k : 0); prof.push(new THREE.Vector2(rr, -0.03 * k - H * u)); }
    prof.unshift(new THREE.Vector2(0.001, -0.025 * k), new THREE.Vector2(R * 0.5, -0.03 * k));
    sw.geo(new THREE.LatheGeometry(prof, 14), metal, sw.at(0, 0, 0));
    sw.geo(new THREE.CylinderGeometry(0.012 * k, 0.016 * k, 0.03 * k, 8), metal, sw.at(0, -0.012 * k, 0));    // the crown, through the eye
    sw.rod(new THREE.Vector3(0, -0.03 * k, 0), new THREE.Vector3(0, -0.03 * k - H * 0.9, 0), 0.004 * k, 0.004 * k, dark, 4);
    sw.geo(new THREE.SphereGeometry(0.016 * k, 8, 6), dark, sw.at(0, -0.03 * k - H * 0.92, 0));             // the clapper
    if (style === 2 && P.rope > 0.02) {   // a bell rope with a Turk's head
      sw.rod(new THREE.Vector3(0, -0.03 * k - H * 0.92, 0), new THREE.Vector3(0, -0.03 * k - H - P.rope, 0), 0.007 * k, 0.007 * k, '#cdb48a', 5);
      sw.geo(new THREE.SphereGeometry(0.016 * k, 8, 6), '#efe3c6', sw.at(0, -0.03 * k - H - P.rope - 0.01 * k, 0, 0, 0, 0, 1, 1.4, 1));
    }
    if (style === 3) for (let i = 0; i < 5; i++) { const a = i * 1.3; sw.geo(new THREE.SphereGeometry(0.012 * k, 5, 4), '#9fb89a', sw.at(Math.cos(a) * R * 0.8, -0.03 * k - H * (0.35 + 0.1 * i), Math.sin(a) * R * 0.8, 0, 0, 0, 1, 0.5, 1)); }   // (verdigris and old growth)
    bellG = new THREE.Group(); bellG.name = 'own-bell';
    const fm = fix.mesh(bellMat); fm.name = 'own-bell-fix'; fm.castShadow = true; bellG.add(fm);
    const piv = new THREE.Group(); piv.position.set(x, y + 0.025 * k, ax); bellG.add(piv);
    const bm = sw.mesh(bellMat); bm.name = 'own-bell-bell'; bm.castShadow = true; piv.add(bm);
    bellG.userData.pivot = piv; group.add(bellG);
    bellState.spot = { x, y, z: ax, k, s }; bellState.swing = 0; bellState.v = 0;
  }

  // The pet's bed: at the cat's place for the night (pet.js layout.spots.night: a free cell aft of the cabin, to port), on
  // the deck or the cockpit sole found by casting down.
  function bedSpot(G) {
    let s = null, lay = null;
    try { s = pet && pet.debug && pet.debug.spot ? pet.debug.spot('night') : null; lay = pet && pet.debug ? pet.debug.layout : null; } catch (e) { s = null; }
    if (!s) { const h = (G.houses || []).filter((q) => !q.low).sort((p, q) => p.z0 - q.z0)[0]; if (!h) return null; s = { x: 0.62, z: h.z0 - 0.45 }; }
    // from the cat's night spot outward, the first place that is flat underfoot and clear of the gear (a livewell, a cooler, lines)
    const cloud = gearCloud(/^(deck|cockpit|floor|hull|keel)$/), r = N.bedR + 0.02, down = new THREE.Vector3(0, -1, 0), o = new THREE.Vector3();
    for (let ring = 0; ring <= 6; ring++) for (let k = 0; k < (ring ? 8 : 1); k++) {
      const a = k * Math.PI / 4, x = s.x + Math.cos(a) * ring * 0.1, z = s.z + Math.sin(a) * ring * 0.1;
      if (lay && lay.isFree && !lay.isFree(x, z)) continue;
      const hit = cast(o.set(x, 6, z), down, /^(deck|cockpit|floor|hull)$/, 9); if (!hit || hit.n.y < 0.9) continue;
      let flat = true; for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const q = cast(o.set(x + dx, 6, z + dz), down, /^(deck|cockpit|floor|hull)$/, 9); if (!q || Math.abs(q.p.y - hit.p.y) > 0.03) { flat = false; break; } }
      if (!flat) continue;
      if (cloud.inBox(x - r, hit.p.y + 0.01, z - r, x + r, hit.p.y + 0.16, z + r)) { why.push(`bed at ${x.toFixed(2)}, ${z.toFixed(2)}: ${cloud.hit} in the way`); continue; }
      if (lay && lay.spots) lay.spots.night = lay.isFree && lay.isFree(x, z) ? { x, z } : (lay.nearest(x, z) || lay.spots.night);   // (the cat sleeps in it)
      return { x, z, y: hit.p.y };
    }
    why.push('bed: no clear place near the cat\'s spot');
    return null;
  }
  function buildBed(S, G, style) {
    const P = bedSpot(G); if (!P) return;
    const { x, y, z } = P, r = N.bedR;
    S.tag('ownbed');
    if (style === 1) {   // a round wicker basket with a cushion
      S.geo(new THREE.CylinderGeometry(r, r * 0.88, 0.1, 16, 1, true), '#c99b5b', S.at(x, y + 0.05, z));
      S.geo(new THREE.CylinderGeometry(r * 0.88, r * 0.88, 0.012, 16), '#b08850', S.at(x, y + 0.006, z));
      S.geo(new THREE.TorusGeometry(r, 0.016, 5, 18), '#b58a50', S.at(x, y + 0.1, z, Math.PI / 2, 0, 0));
      for (let i = 0; i < 3; i++) S.geo(new THREE.TorusGeometry(r * (0.9 + 0.035 * i), 0.006, 3, 18), '#a87d45', S.at(x, y + 0.025 + 0.025 * i, z, Math.PI / 2, 0, 0));
      S.geo(new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.04, 14), '#a8433a', S.at(x, y + 0.03, z));
    } else if (style === 2) {   // a low sea chest, its lid off, a blanket in it
      S.box(0.34, 0.1, 0.26, '#7a4b2c', x, y + 0.05, z);
      S.box(0.35, 0.016, 0.27, '#4f2f1b', x, y + 0.1, z);
      S.box(0.3, 0.03, 0.22, '#3f6b50', x, y + 0.1, z);
      for (const sz of [1, -1]) S.box(0.024, 0.03, 0.05, '#d0a548', x + 0.16, y + 0.06, z + sz * 0.08);
    } else {   // a coiled rope mat
      for (let i = 0; i < 4; i++) S.geo(new THREE.TorusGeometry(0.04 + i * 0.035, 0.016, 4, 20), i % 2 ? '#cdb48a' : '#bfa476', S.at(x, y + 0.016, z, Math.PI / 2, 0, 0));
    }
  }

  // String lights: from each mast down to the rail (the foremost mast to the bow quarters, the aftmost to the stern quarters)
  // and from mast to mast, sagging, with a lamp every half metre. Hung only when the sails are down (built the first time
  // she lies so after a change, round the furled sails as they lie then), each line kept clear of every wire, spar and sail.
  function buildString(L, tier) {
    clearString();
    const G = RIG[tier]; if (!G.masts || !G.deck || !G.deck.rail) return;
    const cloud = gearCloud(/^(deck|hull|keel|house\d+|cap|bulwark|rails|cockpit|plate|mast\d+)$/);   // (the masts they are tied to are left out: the lines start on them)
    const withMasts = gearCloud(/^(deck|hull|keel|house\d+|cap|bulwark|rails|cockpit|plate)$/);   // (the lamps keep clear of the masts too)
    const masts = [...G.masts].sort((p, q) => q.z - p.z), r = G.deck.rail, q = { x: 0, y: 0 };
    const axis = mastAxes(G);
    const S = makeBatch(), Lm = makeBatch(), pts = [], paper = L.string === 2;
    S.tag('ownlights'); Lm.tag('ownlamps');
    const lines = [], HOUNDS = [N.houndsK, N.houndsK - 0.08, N.houndsK - 0.16, N.houndsK - 0.24];
    const tryLine = (A, list) => {   // the first foot in the list whose line is clear
      for (const F of list) { const c = catenary(A, F); if (clearLine(c, cloud, A, F)) return c; }
      return null;
    };
    const lifel = (() => { const mid = r[r.length >> 1]; return mid[2] - deckY(G, mid[0]) > 0.5; })();
    const footAt = (z, sx) => { railAt(G, z, q); return lifel ? new THREE.Vector3(sx * q.x, q.y - 0.003, z) : new THREE.Vector3(sx * (q.x - 0.04), q.y + 0.01, z); };   // (on a lifeline boat, tied to the wire)
    masts.forEach((m, i) => {
      const ax = axis[G.masts.indexOf(m)]; if (!ax) return;
      for (const sx of [1, -1]) {
        if (i === 0) {   // the foremost: forward to the bow quarter
          const z0 = r[r.length - 1][0] - 0.55;
          for (const hk of HOUNDS) { const A = ax.at(hk, sx, 1); const c = tryLine(A, [0, -0.35, -0.7, -1.05].map((dz) => footAt(z0 + dz, sx))); if (c) { lines.push(c); break; } }
        }
        if (i === masts.length - 1) {   // the aftmost: aft to the stern quarter
          const z0 = r[0][0] + 0.45;
          for (const hk of HOUNDS) { const A = ax.at(hk, sx, -1); const c = tryLine(A, [0, 0.35, 0.7, 1.05].map((dz) => footAt(z0 + dz, sx))); if (c) { lines.push(c); break; } }
        }
      }
      if (i > 0) {   // mast to mast, a little to port of the middle
        const prev = axis[G.masts.indexOf(masts[i - 1])];
        for (const hk of HOUNDS.slice(1)) { const A = ax.at(hk, 0, 1), B = prev.at(hk, 0, -1); const c = catenary(A, B); if (clearLine(c, cloud, A, B)) { lines.push(c); break; } }
      }
    });
    lastLines.length = 0; for (const c of lines) lastLines.push([c[0].toArray().map((v) => +v.toFixed(2)), c[c.length - 1].toArray().map((v) => +v.toFixed(2))]);
    const lampCols = paper ? ['#e0794f', '#f2d27a', '#d8574f', '#f6efe0'] : null;
    let n = 0;
    for (const c of lines) {
      for (let i = 0; i + 1 < c.length; i++) S.rod(c[i], c[i + 1], N.lineR, N.lineR, '#4a4038', 3);
      // lamps along it, clear of its ends
      const len = c.reduce((s, p, i) => (i ? s + p.distanceTo(c[i - 1]) : 0), 0), cnt = Math.max(0, Math.floor((len - 2 * N.lampEnd) / N.lampStep) + 1);
      for (let j = 0; j < cnt; j++) {
        const p = alongLine(c, N.lampEnd + j * (len - 2 * N.lampEnd) / Math.max(1, cnt - 1 || 1));
        if (!p || withMasts.near(p.x, p.y - 0.08, p.z, 0.09)) continue;
        S.rod(p, new THREE.Vector3(p.x, p.y - 0.035, p.z), 0.004, 0.004, '#3b3631', 3);
        if (paper) { Lm.geo(new THREE.SphereGeometry(0.05, 9, 6), lampCols[n % 4], Lm.at(p.x, p.y - 0.085, p.z, 0, 0, 0, 1, 1.15, 1)); S.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 8), '#3b3631', S.at(p.x, p.y - 0.032, p.z)); }
        else { S.geo(new THREE.ConeGeometry(0.035, 0.03, 6), '#3b3631', S.at(p.x, p.y - 0.045, p.z)); Lm.geo(new THREE.CylinderGeometry(0.026, 0.022, 0.065, 7), '#ffffff', Lm.at(p.x, p.y - 0.093, p.z)); S.geo(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 7), '#3b3631', S.at(p.x, p.y - 0.13, p.z)); }
        pts.push(p.x, p.y - 0.09, p.z); n++;
      }
    }
    strung = [];
    if (S.triangles) { const m = S.mesh(toonMat); m.name = 'own-string'; m.castShadow = false; strung.push(m); group.add(m); }
    if (Lm.triangles) { const m = Lm.mesh(lampMat); m.name = 'own-stringlamps'; m.castShadow = m.receiveShadow = false; strung.push(m); group.add(m); }
    if (pts.length) {
      const g = new THREE.BufferGeometry(), Sz = new Float32Array(pts.length / 3).fill(0.3);
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3)); g.setAttribute('aSize', new THREE.BufferAttribute(Sz, 1));
      const gl = new THREE.Points(g, glowMat); gl.name = 'own-glow'; gl.frustumCulled = false; gl.renderOrder = 5; strung.push(gl); group.add(gl);
    }
    lampCount = n;
  }
  // each mast's axis, from its own geometry: at(k, sx, sz) is a point on the mast's surface k of the way up its length (0 at
  // the deck, 1 at the truck), toward the side sx (x) and the end sz (z) the line leads to
  function mastAxes(G) {
    const out = [], m = model.rig; if (!m || !m.userData.parts) return out;
    model.root.updateMatrixWorld(true); inv.copy(model.root.matrixWorld).invert(); rel.multiplyMatrices(inv, m.matrixWorld);
    const ps = m.userData.parts, P = m.geometry.attributes.position, nAll = P.count, I = m.geometry.index;
    G.masts.forEach((mm, i) => {
      const pi = ps.findIndex((p) => p[0] === 'mast' + i); if (pi < 0) { out.push(null); return; }
      const s = ps[pi][1], e = pi + 1 < ps.length ? ps[pi + 1][1] : nAll; let lo = 1e9, hi = -1e9;
      const V = [];
      for (let k = s; k < e; k++) { _v.fromBufferAttribute(P, k).applyMatrix4(rel); V.push(_v.x, _v.y, _v.z); lo = Math.min(lo, _v.y); hi = Math.max(hi, _v.y); }
      const yd = deckY(G, mm.z), y0 = Math.max(lo, yd);
      const ring = (y, w) => { let sx = 0, sz = 0, rr = 0, c = 0; for (let k = 0; k < V.length; k += 3) if (Math.abs(V[k + 1] - y) < w) { sx += V[k]; sz += V[k + 2]; c++; } if (!c) return null; const cx = sx / c, cz = sz / c; for (let k = 0; k < V.length; k += 3) if (Math.abs(V[k + 1] - y) < w) rr = Math.max(rr, Math.hypot(V[k] - cx, V[k + 2] - cz)); return { x: cx, z: cz, r: rr }; };
      // (a tall tapered mast has few rings: with none within 12 cm, lerp between the rings just below and above, so the line still starts on the raked mast.
      // Only the mast's own tube counts: a ring wider than N.tubeR is its crosstrees or spreaders, which would start the line in the air.)
      const tube = (y, w) => { const q = ring(y, w); return q && q.r < N.tubeR ? q : null; };
      const centre = (y) => { const r0 = tube(y, 0.12); if (r0) return r0; let a = null, b = null, yl = y, yh = y;
        for (let d = 0.05; d < hi - lo + 0.1 && !(a && b); d += 0.05) { if (!a && y - d >= lo - 0.01) { a = tube(y - d, 0.03); yl = y - d; } if (!b && y + d <= hi + 0.01) { b = tube(y + d, 0.03); yh = y + d; } }
        if (!a || !b) return a || b || null; const u = (y - yl) / (yh - yl || 1); return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, r: a.r + (b.r - a.r) * u }; };
      // the mast's own triangles (boat space): the line's end is put on the nearest point of them, so it is tied to the spar itself
      // (the widest vertex of a ring can be a collar or a band, a few centimetres proud of the spar between)
      const T = [], ix = (j) => (I ? I.getX(j) : j), nIdx = I ? I.count : nAll;
      for (let j = 0; j + 2 < nIdx; j += 3) { const a0 = ix(j); if (a0 < s || a0 >= e) continue; const t = []; for (let q = 0; q < 3; q++) t.push(new THREE.Vector3().fromBufferAttribute(P, ix(j + q)).applyMatrix4(rel)); T.push(new THREE.Triangle(t[0], t[1], t[2])); }
      const onSpar = (p, ux, uz) => { let best = 1e9; const q = new THREE.Vector3(), b = new THREE.Vector3();
        for (const t of T) { if (Math.min(t.a.y, t.b.y, t.c.y) > p.y + 0.3 || Math.max(t.a.y, t.b.y, t.c.y) < p.y - 0.3) continue; t.closestPointToPoint(p, q); const d = q.distanceToSquared(p); if (d < best) { best = d; b.copy(q); } }
        return best < 0.0225 ? p.set(b.x + ux * 0.004, b.y, b.z + uz * 0.004) : p; };   // (within 15 cm: never jump to another part of the spar)
      out.push({ at(k, sx, sz) { const y = y0 + (hi - y0) * k, c = centre(y) || { x: 0, z: mm.z, r: 0.08 }, d = Math.hypot(sx * 0.6, sz) || 1, ux = sx * 0.6 / d, uz = sz / d; return onSpar(new THREE.Vector3(c.x + ux * (c.r + 0.004), y, c.z + uz * (c.r + 0.004)), ux, uz); } });
    });
    return out;
  }
  function catenary(A, B) { const n = Math.max(6, Math.ceil(A.distanceTo(B) / 0.3)), out = [], sag = N.sag * A.distanceTo(B); for (let i = 0; i <= n; i++) { const u = i / n; out.push(new THREE.Vector3(A.x + (B.x - A.x) * u, A.y + (B.y - A.y) * u - 4 * sag * u * (1 - u), A.z + (B.z - A.z) * u)); } return out; }
  function clearLine(c, cloud, A, B) {
    for (let i = 0; i + 1 < c.length; i++) { const p = c[i], q2 = c[i + 1], n = Math.ceil(p.distanceTo(q2) / 0.04);
      for (let j = 0; j <= n; j++) { const x = p.x + (q2.x - p.x) * j / n, y = p.y + (q2.y - p.y) * j / n, z = p.z + (q2.z - p.z) * j / n;
        if (Math.hypot(x - A.x, y - A.y, z - A.z) < 0.04 || Math.hypot(x - B.x, y - B.y, z - B.z) < 0.12) continue;
        if (cloud.near(x, y, z, N.clear) || cloud.near(x, y - 0.1, z, N.clear)) return false; } }   // (and the lamps that hang under it)
    return true;
  }
  function alongLine(c, s) { for (let i = 1; i < c.length; i++) { const d = c[i].distanceTo(c[i - 1]); if (s <= d) return c[i - 1].clone().lerp(c[i], s / d); s -= d; } return null; }

  // Bow boards: her name on a board that follows the planking on each bow, cast onto her hull column by column.
  function buildBows(G, L) {
    if (!G.deck || !G.deck.rail) return;
    const k = scaleOf(G), W = N.bowW * k, H = N.bowH * k, cloud = gearCloud(/^(deck|hull|keel|cap|bulwark|plate)$/, false), q = { x: 0, y: 0 };
    const B = makeBatch(); B.tag('ownbow');
    const pos = [], uv = [];
    let ok = 0;
    const lifel = (() => { const mid = G.deck.rail[G.deck.rail.length >> 1]; return mid[2] - deckY(G, mid[0]) > 0.5; })();
    const cands = [];   // forward first, then aft along the bow; at the sheer, then a little lower
    for (let dz = 0; dz < 2.6 * k; dz += 0.1) for (const dy of [0, 0.08 * k]) cands.push([G.bow - 0.45 - W / 2 - dz, dy]);
    for (const sx of [1, -1]) {
      for (const [zc, dy] of cands) {
        railAt(G, zc, q);
        const yTop = (lifel ? Math.min(q.y, deckY(G, zc) + 0.08) : q.y - 0.06) - N.bowBelowRail * k - dy, grid = [];
        let bad = false;
        for (let i = 0; i <= N.bowCols && !bad; i++) {
          const z = zc + W / 2 - W * i / N.bowCols, col = [];
          for (const y of [yTop, yTop - H]) {
            const h = cast(new THREE.Vector3(sx * 6, y, z), new THREE.Vector3(-sx, 0, 0), /^(hull|bulwark)$/, 8);
            if (!h || h.n.x * sx < 0.3) { bad = true; break; }
            col.push(h.p.addScaledVector(h.n, 0.006));
          }
          grid.push(col);
        }
        if (bad) continue;
        const xs = grid.map((c) => Math.abs(c[0].x)), x0 = Math.min(...xs) - 0.01, x1 = Math.max(...xs) + 0.05;
        if (cloud.inBox(sx > 0 ? x0 : -x1, yTop - H - 0.03, zc - W / 2 - 0.03, sx > 0 ? x1 : -x0, yTop + 0.03, zc + W / 2 + 0.03)) continue;
        for (let i = 0; i < N.bowCols; i++) {
          const a = grid[i][1], b = grid[i + 1][1], c = grid[i + 1][0], d = grid[i][0], u0 = i / N.bowCols, u1 = (i + 1) / N.bowCols;
          const ua = sx > 0 ? u0 : 1 - u0, ub = sx > 0 ? u1 : 1 - u1;   // reads bow to stern to port, stern to bow to starboard (both from outside)
          const nrm = new THREE.Vector3(sx, 0, 0);
          B.quad(a, b, c, d, '#ffffff', nrm, nrm, nrm, nrm);
          pos.push([ua, ub]);
        }
        ok++; break;
      }
    }
    if (ok < 2) { why.push('bow boards: no clear place on both bows'); if (!ok) return; }
    const m = B.mesh(null), g = m.geometry, arr = new Float32Array(g.attributes.position.count * 2);
    pos.forEach(([ua, ub], qd) => arr.set([ua, 0, ub, 0, ub, 1, ua, 0, ub, 1, ua, 1], qd * 12));   // (quad corners go a b c a c d)
    g.setAttribute('uv', new THREE.BufferAttribute(arr, 2));
    bowTex = nameTexture(nameNow(), '', L.board | 0, L.letters | 0, 384, 72);
    const mat = makeToonMaterial({ color: 0xffffff, key: 'own-bows' }); if (bowTex) { mat.map = bowTex; mat.emissiveMap = bowTex; mat.emissive.set('#444444'); }
    mat.alphaTest = 0.4; mat.side = THREE.FrontSide;
    bows = new THREE.Mesh(g, mat); bows.userData.parts = m.userData.parts; bows.name = 'own-bows'; bows.castShadow = false; group.add(bows);
  }
  const nameNow = () => { const s = yard.shown || yard.record; return (s && s.name) || (yard.record && yard.record.name) || SHIP_NAME; };

  // The transom: the boat's own name plate with a texture drawn in the chosen style (ship.js draws the plain one).
  let plateTex = null, plateKey = '', plateFor = null;
  const plateMesh = () => { for (const c of model.root.children) if (c.isMesh && c.material && c.material.map && (c.material.map === model.plateTex || (plateTex && c.material.map === plateTex))) return c; return null; };
  function applyPlate(L) {
    const plain = !(L.board | 0) && !(L.letters | 0) && !(L.port | 0);
    const key = `${L.board | 0}|${L.letters | 0}|${L.port | 0}|${nameNow()}`;
    if (model.plateTex !== plateFor) { plateFor = model.plateTex; plateKey = ''; }
    if (key === plateKey) return; plateKey = key;
    const pm = plateMesh(); if (!pm) return;
    if (plateTex) { if (pm.material.map === plateTex) { pm.material.map = model.plateTex; pm.material.emissiveMap = model.plateTex; } plateTex.dispose(); plateTex = null; }
    if (plain) { pm.material.map = model.plateTex; pm.material.emissiveMap = model.plateTex; pm.material.needsUpdate = true; return; }
    plateTex = nameTexture(nameNow(), ISLANDS[L.port | 0].name, L.board | 0, L.letters | 0, 512, 128);
    if (plateTex) { pm.material.map = plateTex; pm.material.emissiveMap = plateTex; pm.material.needsUpdate = true; }
  }

  // The burgee: the boat's own streamer with the island's burgee drawn on it.
  let burgeeTex = null, burgeeIdx = 0, burgeeMat = null, burgeeCol = null, burgeeEm = null;
  function applyBurgee(i) {
    const m = model.burgee; if (!m) return;
    if (m.material !== burgeeMat) { burgeeMat = m.material; burgeeCol = burgeeMat.color.clone(); burgeeEm = burgeeMat.emissive.clone(); burgeeIdx = -1; }
    if (i === burgeeIdx) return; burgeeIdx = i;
    if (burgeeTex) { burgeeTex.dispose(); burgeeTex = null; }
    if (!i) { burgeeMat.map = null; burgeeMat.emissiveMap = null; burgeeMat.color.copy(burgeeCol); burgeeMat.needsUpdate = true; return; }
    const g = m.geometry;
    if (!g.attributes.uv) { const n = g.attributes.position.count, uv = new Float32Array(n * 2); for (let k = 0; k < n / 2; k++) { uv[k * 4] = k / (n / 2 - 1); uv[k * 4 + 1] = 1; uv[k * 4 + 2] = k / (n / 2 - 1); uv[k * 4 + 3] = 0; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    burgeeTex = burgeeTexture(ISLANDS[i - 1].id);
    if (burgeeTex) { burgeeMat.map = burgeeTex; burgeeMat.emissiveMap = burgeeTex; burgeeMat.color.set('#ffffff'); burgeeMat.needsUpdate = true; }
  }

  // ───────── below deck: built into the cabin (CABIN_HOOKS) ─────────
  let belowKey = '', belowLook = {}, belowTroph = null;
  CABIN_HOOKS.key.push(() => belowKey);
  CABIN_HOOKS.build.push((c) => { const r = buildCabin(c, belowLook, belowTroph || emptyT()); lastCabin = r; });
  CABIN_HOOKS.plan.push((plan, c) => planCabin(plan, c, belowLook, lastCabin));
  CABIN_HOOKS.use.push((sp, t) => {
    if (sp.id !== 'own-trophies') return false;
    if (player && player.say) player.say(trophyLine(belowTroph || emptyT()), t);
    return true;
  });
  let lastCabin = null;
  function trophyLine(T) {
    const sp = speciesNames(), bits = [];
    if (T.fish.length) bits.push(`your biggest ${T.fish.map(([id, kg]) => `${(sp[id] || id).toLowerCase()} (${kg.toFixed(1)} kg)`).join(', ')}`);
    if (T.finds.length) bits.push(`${T.finds.length} rare ${T.finds.length === 1 ? 'find' : 'finds'} from the sea`);
    if (T.sets) bits.push(`${T.sets} journal ${T.sets === 1 ? 'medal' : 'medals'}`);
    return bits.length ? `On the shelf: ${bits.join('; ')}.` : 'The shelf is waiting for your first big catch, a rare find or a journal medal.';
  }
  let spNames = null; const speciesNames = () => spNames || (spNames = Object.fromEntries(SPECIES_DATA.map((q) => [q.id, q.name])));

  // ───────── the panel in the shipyard's Paint tab ─────────
  // (the lights are cards in boatlooks.js's "Deck and lights" group: one heading for every lamp on deck)
  const GROUPS = [['helm', 'At the helm'], ['name', 'Her name and burgee'], ['cabin', 'Setting out the cabin']];
  function cards(ctx, tier, keys) {
    const B = boatRec(tier); let h = '';
    for (const k of keys) {
      const Lk = OWN[k], cur = B.look[k] | 0, price = ownPrice(k, tier);
      const note = k === 'trophies' && !(B.look.shelves | 0) ? ' They need the wall shelf.' : k === 'table' && tableNote(tier, B.look) ? ` ${tableNote(tier, B.look)}` : k === 'quilt' && !(yard.record.up && yard.record.up.bunk) ? ' It shows when the bunk is fitted.' : '';
      h += `<div class="twy-card"><div class="twy-cardhead"><div><b>${ctx.esc(Lk.name)}</b><small>${ctx.esc(Lk.hint)}${ctx.esc(note)} ${price} coins for a new one.</small></div></div><div class="twy-swatches">`;
      Lk.opts.forEach(([oname, , sw], i) => {
        const owned = i === 0 || (B.paid[k] || []).includes(i), lock = owned ? null : locked(k, i), fee = feeOf(k, i, tier);
        h += `<button class="twy-sw${i === cur ? ' on' : ''}${lock ? ' locked' : ''}" data-act="own" data-k="${k}" data-i="${i}" data-key="o${k}${i}" aria-pressed="${i === cur}"${lock ? ` title="${ctx.esc(lock)}"` : ''}>${sw ? `<i style="background:${sw}"></i>` : ''}${ctx.esc(oname)}${owned ? '' : `<small>${lock ? 'Not yet' : fee}</small>`}</button>`;
      });
      h += '</div></div>';
    }
    return h;
  }
  DECK_PANEL_MORE.push((ctx, tier) => cards(ctx, tier, OWN_KEYS.filter((k) => OWN[k].group === 'lights' && fits(tier, k))));
  lookPanels.push({
    render(ctx) {
      const tier = myTier(), name = TIERS[tier].name.toLowerCase();
      let h = '';
      for (const [gid, title] of GROUPS) {
        const keys = OWN_KEYS.filter((k) => OWN[k].group === gid && fits(tier, k));
        if (!keys.length) continue;
        h += `<h3 class="twy-group">${title}</h3>${gid === 'helm' ? `<p class="twy-lead">Making her yours: bought for this boat, paid once, and kept with her. Prices are for the ${ctx.esc(name)}.</p>` : ''}<div class="twy-cards">${cards(ctx, tier, keys)}</div>`;
      }
      return h;
    },
    act(a, d, ctx) { return a === 'own' ? setOwn(d.k, +d.i, ctx) : null; },
  });
  const feeOf = (k, i, tier) => { const need = OWN[k].opts[i] && OWN[k].opts[i][3]; return need && need.startsWith('loot-') ? Math.round((FIT_FEE[k] || 0) * boatFactor(tier) / 5) * 5 : ownPrice(k, tier); };
  function tableNote(tier, look) {
    const S = cabinSpec(tier); if (!S || S.sit || !(look.table | 0) || !(look.chart | 0)) return '';
    const f = forwardPlan(S, { zr: S.zf, zFoot: S.za + 0.5 + S.ladder + 0.2 }, look);
    return f.table || (S.fwd && (S.fwd.door || 'door') === 'door') ? '' : 'There is no room for it with the chart table: it is left out while the chart table is there.';
  }
  function setOwn(k, i, ctx) {
    const Lk = OWN[k], tier = myTier();
    if (!Lk || !(i >= 0 && i < Lk.opts.length)) return { ok: false, reason: 'There is no such option.' };
    if (!fits(tier, k)) return { ok: false, reason: `The ${TIERS[tier].name.toLowerCase()} has no place for ${Lk.name.toLowerCase()}.` };
    const B = boatRec(tier), owned = i === 0 || (B.paid[k] || []).includes(i);
    const lock = owned ? null : locked(k, i); if (lock) return { ok: false, reason: lock };
    const price = owned ? 0 : feeOf(k, i, tier);
    const r = ctx ? ctx.pay(price, `${Lk.name.toLowerCase()} (${Lk.opts[i][0].toLowerCase()})`) : { ok: false, reason: 'Open the shipyard first.' };
    if (!r.ok) return r;
    if (!owned) (B.paid[k] || (B.paid[k] = [])).push(i);
    if (i) B.look[k] = i; else delete B.look[k];
    ctx.done();
    const extra = k === 'string' && i ? ' They are hung when the sails are down.' : k === 'trophies' && i && !(B.look.shelves | 0) ? ' Fit the wall shelf to set them out.' : k === 'bell' && i ? ' Stand beside it on deck and press E to ring it.' : '';
    return { ok: true, text: `${Lk.name}: ${Lk.opts[i][0].toLowerCase()}.${extra}` };
  }

  // ───────── the bell: E beside it rings it ─────────
  const _lq = new THREE.Quaternion(), _lv = new THREE.Vector3();
  function localOf(p) { _lv.set(p.x - boat.group.position.x, p.y - boat.group.position.y, p.z - boat.group.position.z).applyQuaternion(_lq.setFromEuler(boat.group.rotation).invert()); return _lv; }
  let bellPrompt = false;
  const BELL_TEXT = 'E ring the ship\'s bell';
  function nearBell() {
    const s = bellState.spot; if (!s || !player || player.mode !== 'crew' || player.indoors || !bellG) return false;
    const p = localOf(player.position); return Math.hypot(p.x - s.x, p.z - (s.z + s.s * 0.3)) < N.bellReach;
  }
  function ring(t = 0) {
    bellState.v = (bellState.v >= 0 ? -1 : 1) * N.bellSwing * 6; bellState.at = t;
    playBell(shownLook.bell | 0);
    return true;
  }
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const mineI = (t) => { if (bellPrompt && player.prompt === BELL_TEXT) return ring(t); return otherI ? otherI(t) : false; };
    const mineN = () => {
      if (otherN) otherN();
      bellPrompt = false;
      const p = player.prompt || '';
      if (!isPlainPrompt(p)) return;   // a seat, the hatch, the pet or a fitting comes first
      if (!nearBell()) return;
      bellPrompt = true; player.prompt = BELL_TEXT; if (crew) crew.prompt = player.prompt;
    };
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => mineI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => mineN, set: (f) => { otherN = f; } });
  }
  PET_HOOKS.bedLift = () => (shownLook.bed ? N.bedLift : 0);

  // ───────── each frame ─────────
  let viewH = 600;
  const lampCol = new THREE.Color(), extra = { k: 0, col: new THREE.Color() };
  function update(dt = 0) {
    if (state.g.own !== D) { D = cleanOwn(state.g.own); state.g.own = D; }
    if (group.parent !== model.root) model.root.add(group);
    const m = mode(), tier = shownTier();
    let look, T;
    if (m === 'guest') {
      const o = net.hostPresence()?.w?.own, s = Array.isArray(o) ? o[0] : null;
      if (s !== hostStr) { hostStr = s; hostLook = decodeOwn(s); }
      const ts = Array.isArray(o) ? o.slice(1).join('|') : '';
      if (ts !== hostTrophStr || !hostTroph) { hostTrophStr = ts; hostTroph = decodeTrophies(Array.isArray(o) ? o.slice(1) : []); }
      look = hostLook; T = hostTroph;
    } else { hostStr = null; look = boatRec(tier).look; T = trophNow(); }
    if (m === 'host' && w) w.own = [encodeOwn(fittedLook(boatRec(myTier()).look, myTier())), ...encodeTrophies(trophNow())];
    if (FULL) look = FULL;
    const L = fittedLook(look, tier), key = `${tier}|${encodeOwn(L)}|${geomKey()}|${nameNow()}`;
    if (key !== shownKey) {
      shownKey = key; shownLook = L; drawnTier = tier;
      build(L, tier);
      stowedFor = 0;
      belowLook = {}; for (const k of OWN_KEYS) if (OWN[k].below && L[k]) belowLook[k] = L[k];
    }
    if (tillerM && tillerM.parent !== (model.helmWheel && model.helmWheel.bone || model.tiller)) buildTiller(RIG[tier], shownLook.tiller | 0);   // (a refit empties the tiller's group)
    const tk = belowLook.trophies || belowLook.charts ? trophKey(T) : '';
    belowTroph = T; belowKey = Object.keys(belowLook).length ? `|own${encodeOwn(belowLook)}${tk}` : '';
    applyPlate(shownLook);
    applyBurgee(shownLook.burgee | 0);
    if (burgeeTex && burgeeMat) { const g = burgeeEm.g > 1e-4 ? burgeeMat.emissive.g / burgeeEm.g : 0; burgeeMat.emissive.setScalar(0.32 * g); }   // (ocean.js lights the flag by day in its own colour)
    // string lights: hung once the sails have been down a while; built then, round the furled sails as they lie
    if (shownLook.string) {
      const stowed = st.hoist < 0.03 || !!FULL;
      stowedFor = stowed ? stowedFor + dt : 0;
      if (stowedFor > N.stowWait && stringKey !== shownKey) { stringKey = shownKey; buildString(shownLook, drawnTier); }
      if (strung) for (const s of strung) s.visible = stowed;
    }
    // the lamps' colour, lit at night
    const night = SHARED.lamp.value, lit = !!(strung && strung[0] && strung[0].visible);
    lampCol.set(OWN.lampcol.opts[shownLook.lampcol | 0][2]);
    lampMat.color.setRGB(0.8 + lampCol.r * 1.6 * night, 0.8 + lampCol.g * 1.6 * night, 0.8 + lampCol.b * 1.6 * night);
    glowU.uC.value.copy(lampCol); glowU.uK.value = lit ? night * 0.6 : 0;
    if (typeof window !== 'undefined' && window.innerHeight !== viewH) viewH = window.innerHeight;
    glowU.uH.value = viewH * 0.9;
    extra.k = lit && night > 0.02 ? N.poolK * Math.min(1, lampCount / 8 + 0.5) : 0; extra.col.copy(lampCol);
    // the bell swings and settles
    if (bellG) {
      const h = Math.min(dt, 0.05); bellState.v += (-36 * bellState.swing - N.bellDecay * bellState.v) * h; bellState.swing += bellState.v * h;
      bellState.swing = Math.max(-0.7, Math.min(0.7, bellState.swing));
      const piv = bellG.userData.pivot; if (piv) piv.rotation.x = bellState.swing;
    }
  }
  let trophMemo = null, trophAt = -1;
  function trophNow() { const now = typeof performance !== 'undefined' ? performance.now() : 0; if (!trophMemo || now - trophAt > 2000) { trophMemo = myTrophies(); trophAt = now; } return trophMemo; }
  const trophKey = (T) => `|${T.islands}.${T.sets}.${T.fish.map((f) => f[0]).join(',')}.${T.finds.join(',')}`;
  const geomKey = () => boatMeshes().map((q) => q.geometry.id).join(',') + ':' + (model.plateTex ? model.plateTex.id : '');
  const yu = yard.looks;
  if (yu) yu.lampExtra = () => (extra.k > 0 ? extra : null);

  const api = {
    update, group, setOwn, ring,
    get record() { return D; },
    get shown() { return shownLook; },
    look: (tier = myTier()) => ({ ...boatRec(tier).look }),
    trophies: () => trophNow(), paidStats, burgees: () => [...burgees()], locked,
    get bell() { return bellState.spot ? { ...bellState.spot, swing: bellState.swing } : null; },
    get strung() { return strung; }, get lampExtra() { return extra; },
    triangles: () => [solid, lamps, bows, tillerM, ...(strung || []).filter((m) => m.isMesh)].reduce((n, q) => n + (q ? q.geometry.attributes.position.count / 3 : 0), 0)
      + (bellG ? bellG.children.reduce((n, c) => n + (c.isMesh ? c.geometry.attributes.position.count / 3 : c.children.reduce((s, q) => s + q.geometry.attributes.position.count / 3, 0)), 0) : 0),
    /** Tests and previews: choose and pay for everything at once on the boat being shown (free; no panel needed). */
    giveAll(look) { const tier = shownTier(), B = boatRec(tier); for (const k of OWN_KEYS) { const i = clampI(look[k], OWN[k].opts.length); if (!i) { delete B.look[k]; continue; } (B.paid[k] || (B.paid[k] = [])).includes(i) || B.paid[k].push(i); B.look[k] = i; } },
    /** Tests: as the host sent it. */
    debug: { why, lastLines, get cabin() { return lastCabin; }, forwardPlan, earnedBurgees, gearCloud, stringNow: () => buildString(shownLook, drawnTier), get stowedFor() { return stowedFor; } },
  };
  const baseUpdate = yard.update; yard.update = (dt, t) => { baseUpdate(dt, t); update(dt); };   // after the shipyard and the deck looks
  yard.own = api;
  // carving, gold leaf, the sail emblem, signal flags and the burgee where ship.js had no place for it (flags.js), measured with these tools
  api.flags = createFlags({ state, boat, yard, net, w, tools: { cast, gearCloud, plateMesh } });
  return api;
}
const emptyT = () => ({ islands: 1, sets: 0, fish: [], finds: [] });

// ───────── below deck: the furniture, each in its place from the cabin's own measures ─────────
/** Where the forward furniture goes in a standing cabin, and how far forward you can then walk. Pure (tests). */
export function forwardPlan(S, dims, look) {
  const zf = S.zf, out = { chart: null, table: null, walkZ1: S.walkZ1 ?? zf - 0.25, dropped: false };
  if (S.sit) {
    if (look.table | 0) {
      const seatZ = S.seatZ ?? (S.za + zf) / 2 + 0.05, zg = S.galley ? zf - S.galley : zf;
      let z0 = seatZ + 0.22, z1 = z0 + N.sitTableD; if (z1 > zg - 0.05) { z1 = zg - 0.05; z0 = z1 - N.sitTableD; }
      if (z1 > zf - 0.15) { z1 = zf - 0.15; z0 = z1 - N.sitTableD; }
      out.table = { z0, z1 };
    }
    return out;
  }
  if (dims.door && dims.door.kind === 'door') {   // you walk on through a door in the forward bulkhead (cabins.js walkForward): the desk stands beside it to starboard, the table by the berth, half of it over the edge
    const x1 = dims.door.x0 - 0.03, x0 = Math.max(x1 - N.chartW, -(S.xs - 0.04)), zt = dims.zFoot + 0.42;
    if (look.chart | 0) out.chart = { z0: zf - 0.01 - N.chartD, z1: zf - 0.01, x0, x1 };
    if (look.table | 0) out.table = { z0: zt - 0.21, z1: zt + 0.21, x0: S.xs - 0.24, x1: S.xs + 0.16 };
    return out;
  }
  let front = zf;
  if (look.chart | 0) { out.chart = { z0: zf - 0.01 - N.chartD, z1: zf - 0.01 }; front = out.chart.z0; }
  if (look.table | 0) { const z1 = out.chart ? out.chart.z0 - 0.08 : zf - 0.05; out.table = { z0: z1 - N.tableD, z1 }; }
  const lead = out.table ? out.table.z0 : front;
  let wz = Math.min(out.walkZ1, lead - N.bodyR);
  if (out.table && out.chart && wz - dims.zFoot < N.walkRoom) { out.table = null; out.dropped = true; wz = Math.min(out.walkZ1, front - N.bodyR); }
  out.walkZ1 = wz;
  return out;
}
export function planCabin(plan, c, L, built) {
  const S = c.S, zFoot = plan.walk.z0, f = forwardPlan(S, { zr: plan.zr, zFoot, door: plan.door }, L), low = S.sit && S.roam && !S.house;
  for (const q of [f.table, f.chart]) if (q && q.x0 != null) plan.blocks.push({ x0: q.x0 - 0.15, x1: q.x1 + 0.15, z0: q.z0 - 0.15, z1: q.z1 + 0.15 });
  if (!S.sit && f.walkZ1 < plan.walk.z1) {
    plan.walk.z1 = Math.max(zFoot, f.walkZ1);
    for (const sp of plan.spots) {   // what lay ahead of the new end of the walk stays in reach from it
      if (sp.zr) { if (sp.z - sp.zr > plan.walk.z1 + 0.6 * sp.r) sp.z = plan.walk.z1 + sp.zr + 0.3 * sp.r; }
      else if (sp.z > plan.walk.z1 + 0.6 * sp.r) sp.z = plan.walk.z1 + 0.3 * sp.r;
    }
  }
  const zs = plan.walk.zones;   // (a bulkhead with only a hatch in it, the smack's: the furniture still stands across the way)
  if (zs && (f.table || f.chart) && (f.table || f.chart).x0 == null && !low && !S.sit) { zs.length = 1; zs[0].z1 = plan.walk.z1; }
  const jr = S.sit ? null : plan.spots.find((sp) => sp.id === 'journal');
  if (jr && plan.walk.z1 - 0.05 < jr.z) jr.z = Math.max(zFoot, plan.walk.z1 - 0.05);   // the shortened walk still reaches the journal, not just the end of its reach
  if (built && built.sit && built.sit.seat) plan.spots.push({ id: 'own-sit', at: built.sit.at, x: built.sit.at[0], z: built.sit.at[1], y: built.sit.y, r: 1.2, label: SIT_LABEL, seat: built.sit.seat });
  if (built && built.shelf && built.trophies && !S.sit) {
    // The trophies' band is the shelf's length of the walk, but E must still be the journal somewhere: where the journal is on the shelf's
    // side of the cabin, the band starts clear of it (its reach, less a hand's breadth) instead of covering it.
    let lo = Math.max(plan.walk.z0, built.shelf.z0);
    if (jr && Math.abs(jr.x - plan.walk.x) < 0.3) lo = Math.max(lo, Math.min(plan.walk.z1, jr.z + 0.6 * jr.r));
    const hi = Math.max(lo, Math.min(plan.walk.z1, built.shelf.z1)), z = (lo + hi) / 2;
    plan.spots.push({ id: 'own-trophies', x: plan.walk.x, z, zr: hi - z, r: 0.42, label: 'E look at your trophies' });
  }
}

const SPECIES_COL = ['#c0663e', '#3f7fa8', '#7a8f5a', '#b0a04a', '#8a5a7a', '#d08a4a', '#5a8f8a'];
const hashOf = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
function buildCabin(c, L, T) {
  const { S, group, lamps, LAMPS, xh, yd, xWall, yc, za, zf, zr, sole, codes, COL, ports, py, PR, chartZ, chartY } = c;
  const B = c.makeBatch(), V3 = (x, y, z) => new THREE.Vector3(x, y, z), out = { parts: [] };
  if (!Object.keys(L).length) return out;
  const box = (w, h, d, col, x, y, z, code = codes.PANEL, rx = 0, ry = 0, rz = 0) => B.geo(new THREE.BoxGeometry(w, h, d), col, B.at(x, y, z, rx, ry, rz), code);
  const cyl = (r0, r1, h, col, x, y, z, code = codes.PANEL, seg = 10) => B.geo(new THREE.CylinderGeometry(r1, r0, h, seg), col, B.at(x, y, z), code);
  const wood = '#8a5a34', woodDark = COL.woodDark || '#5b3a22', brass = COL.brass || '#d0a548';
  const zFoot = za + 0.5 + S.ladder + 0.2, f = forwardPlan(S, { zr, zFoot, door: c.door }, L);
  // ── the saloon table ──
  if (f.table) {
    B.tag('own-table'); const { z0, z1 } = f.table, zc = (z0 + z1) / 2, d = z1 - z0; let lampAt = [0.08, zc + 0.04];
    // where you sit at it (cabins.js tableSeat): under the house's roof where that lets you sit up, not under the side deck
    const wallX = zc < zr ? xWall(yc, zc) : 9, sx = Math.max(S.xs + 0.24, Math.min(S.xs + 0.3, wallX - 0.01)), bunkAt = (z) => c.bunk && z > (!S.sit && zf - za - 0.5 > 3.2 ? zf - 2.3 : za + 0.5);
    if (S.house) {   // (the catamaran's saloon has a dinette, and you walk where a table down the middle would stand: hers is a bedside table at the foot of the bunk, by the door)
      const x0 = 0.4, x1 = 0.76, a = za + 0.05, b = za + 0.38, top = sole + 0.52, xc = (x0 + x1) / 2, zt = (a + b) / 2;
      box(x1 - x0, 0.024, b - a, wood, xc, top - 0.012, zt);
      for (const x of [x0 + 0.007, x1 - 0.007]) box(0.014, 0.024, b - a, woodDark, x, top + 0.012, zt);
      box(0.014, 0.024, x1 - x0, woodDark, xc, top + 0.012, b - 0.007, codes.PANEL, 0, Math.PI / 2);
      for (const x of [x0 + 0.02, x1 - 0.02]) for (const z of [a + 0.02, b - 0.02]) box(0.026, top - 0.024 - sole, 0.026, woodDark, x, (sole + top - 0.024) / 2, z);
      out.table = { x0, x1, y0: sole, y1: top + 0.03, z0: a, z1: b }; lampAt = [xc, zt];
    } else if (S.sit && S.roam) {   // a low cabin you walk through: a flap hinged on her side over the port berth
      const top = c.bunk ? S.berth + 0.36 : S.seat + 0.24, xo = Math.min(xh(z0, top), xh(z1, top)) - (c.bunk ? 0.19 : 0.03), xi = Math.max(S.xs + 0.02, xo - 0.42), xc = (xo + xi) / 2;
      box(xo - xi, 0.022, d, wood, xc, top - 0.011, zc); box(0.014, 0.03, d, woodDark, xi + 0.007, top + 0.004, zc);
      for (const sz of [1, -1]) B.rod(V3(xi + 0.05, top - 0.02, zc + sz * (d / 2 - 0.04)), V3(xo - 0.02, S.seat + 0.09, zc + sz * (d / 2 - 0.04)), 0.01, 0.01, brass, 5);
      out.table = { x0: xi, x1: xo, y0: S.seat, y1: top + 0.03, z0, z1 }; lampAt = [xc, zc];
      out.sit = { at: [xc, zc], y: top, seat: tableSeat(c, Math.max(S.xs + 0.08, Math.min(xc - (c.bunk ? 0.03 : 0.13), wallX - 0.12)), z0 - 0.24, bunkAt(z0 - 0.24) ? S.berth + 0.15 : S.seat + 0.02, 0, top) };   // sat on the berth abaft it, legs under the flap
    } else if (S.sit) {
      const top = S.seat + N.sitTableUp, wmax = Math.min(N.sitTableW, 2 * (S.xs - 0.04), 2 * Math.min(xh(z0, top), xh(z1, top)) - 0.12), w2 = wmax / 2;
      box(wmax, 0.024, d, wood, 0, top - 0.012, zc);
      for (const sx of [1, -1]) box(0.014, 0.024, d - 0.02, woodDark, sx * (w2 - 0.007), top + 0.012, zc);   // the fiddles
      cyl(0.035, 0.035, top - 0.024 - sole, woodDark, 0, (sole + top - 0.024) / 2, zc);
      box(0.24, 0.02, 0.2, woodDark, 0, sole + 0.01, zc);
      out.table = { x0: -w2, x1: w2, y0: sole, y1: top + 0.03, z0, z1 };
    } else if (f.table.x0 != null) {   // by the berth: a leg in the way of your knees and no more, the leaf hanging on the aisle side
      const { x0, x1 } = f.table, top = sole + N.tableTop, xc = (x0 + x1) / 2;
      box(x1 - x0, 0.028, d, wood, xc, top - 0.014, zc);
      box(0.012, N.tableLeaf, d - 0.02, wood, x0 - 0.008, top - 0.03 - N.tableLeaf / 2, zc);
      for (const x of [x0 + 0.01, x1 - 0.01]) box(0.014, 0.024, d - 0.03, woodDark, x, top + 0.012, zc);
      for (const sz of [1, -1]) { box(x1 - x0 - 0.03, 0.024, 0.014, woodDark, xc, top + 0.012, zc + sz * (d / 2 - 0.01)); B.rod(V3(x0 + 0.05, sole, zc + sz * (d / 2 - 0.05)), V3(x0 + 0.05, top - 0.028, zc + sz * (d / 2 - 0.05)), 0.02, 0.018, woodDark, 6); }
      out.table = { x0: x0 - 0.02, x1, y0: sole, y1: top + 0.03, z0, z1 }; lampAt = [xc + 0.03, zc];
      out.sit = { at: [xc, zc], y: top, seat: tableSeat(c, sx, bunkAt(zc) ? zc + 0.2 : zc, bunkAt(zc) ? S.berth + 0.15 : S.seat + 0.02, -Math.PI / 2, top) };   // sat on the port settee behind it, or on the bunk (clear of the book on its quilt)
    } else {
      const top = sole + N.tableTop, w2 = Math.min(N.tableW / 2, S.xs - 0.1), leaf = N.tableLeaf;
      box(2 * w2, 0.028, d, wood, 0, top - 0.014, zc);
      for (const sx of [1, -1]) { box(0.012, leaf, d - 0.02, wood, sx * (w2 + 0.008), top - 0.03 - leaf / 2, zc); box(0.014, 0.024, d - 0.03, woodDark, sx * (w2 - 0.01), top + 0.012, zc); }   // the drop leaves hang down; fiddles
      for (const sz of [1, -1]) box(2 * w2 - 0.03, 0.024, 0.014, woodDark, 0, top + 0.012, zc + sz * (d / 2 - 0.01));
      cyl(0.05, 0.045, top - 0.028 - sole, woodDark, 0, (sole + top - 0.028) / 2, zc, codes.PANEL, 12);
      box(0.34, 0.025, 0.3, woodDark, 0, sole + 0.0125, zc);
      out.table = { x0: -w2 - 0.02, x1: w2 + 0.02, y0: sole, y1: top + 0.03, z0, z1 };
      out.sit = { at: [0.1, zc], y: top, seat: bunkAt(zc) ? tableSeat(c, sx, z0 - 0.1, S.berth + 0.15, -Math.PI / 2 + 0.6, top) : tableSeat(c, sx, zc, S.seat + 0.02, -Math.PI / 2, top) };   // sat on the port settee at its end; on the bunk, at the table's corner, clear of the pillow
    }
    if ((L.table | 0) === 2) {   // an oil lamp on it
      B.tag('own-tablelamp'); const y = out.table.y1 - (S.house ? 0.03 : 0.006), [x, z] = lampAt;
      cyl(0.045, 0.04, 0.05, brass, x, y + 0.025, z, codes.METAL, 12); cyl(0.012, 0.012, 0.02, brass, x, y + 0.06, z, codes.METAL);
      B.geo(new THREE.CylinderGeometry(0.022, 0.03, 0.09, 12, 1, true), COL.glowLamp || '#ffe0a0', B.at(x, y + 0.11, z), codes.GLOW);
      out.table.y1 = y + 0.16;
      if (lamps.length < LAMPS) lamps.push({ local: V3(x, y + 0.12, z), col: new THREE.Color('#ffc274'), power: S.sit ? 0.07 : 0.1, flicker: 0.5 });
    }
    out.parts.push(['own-table', out.table]);
  }
  // ── the chart table (standing cabins): a desk with a sloped lid against the forward bulkhead, a chart on it ──
  if (f.chart) {
    B.tag('own-charttable'); const { z0, z1 } = f.chart, zc = (z0 + z1) / 2, d = z1 - z0;
    const top = Math.min(sole + N.chartTop, yd(z1) - 0.3), ch = f.chart, w2 = ch.x0 != null ? (ch.x1 - Math.max(ch.x0, 0.04 - xh(z1, sole + 0.05))) / 2 : Math.min(N.chartW / 2, S.xs - 0.08, xh(z1, top) - 0.06, xh(z1, sole + 0.05) - 0.04), cx = ch.x0 != null ? ch.x1 - w2 : 0;
    box(2 * w2, top - sole - 0.04, d - 0.02, wood, cx, (sole + top - 0.04) / 2, zc + 0.01);
    for (let k = 0; k < 2; k++) box(2 * w2 - 0.08, 0.1, 0.012, woodDark, cx, top - 0.12 - k * 0.14, z0 + 0.009);   // drawers
    for (let k = 0; k < 2; k++) B.geo(new THREE.SphereGeometry(0.012, 6, 4), brass, B.at(cx, top - 0.12 - k * 0.14, z0 + 0.002), codes.METAL);
    const lid = 0.1, lidL = d / Math.cos(lid);
    box(2 * w2 + 0.02, 0.025, lidL, wood, cx, top - 0.02 + Math.sin(lid) * d / 2 - 0.02, zc, codes.PANEL, -lid);
    box(2 * w2 + 0.02, 0.03, 0.016, woodDark, cx, top - 0.03 + 0.012, z0 + 0.004);   // the fiddle at its foot
    // a chart on the lid, a pair of dividers and a pencil
    const ly = (z) => top - 0.02 + Math.sin(lid) * (z - z0) - 0.02 + 0.014;
    box(2 * w2 - 0.12, 0.003, d - 0.1, '#e9dfc2', cx, ly(zc) + 0.002, zc, codes.CLOTH, -lid);
    box(2 * w2 - 0.24, 0.003, 0.012, '#7fa6b8', cx, ly(zc - 0.06) + 0.004, zc - 0.06, codes.CLOTH, -lid);
    B.rod(V3(cx + w2 * -0.12 / 0.3, ly(zc + 0.02) + 0.006, zc + 0.02), V3(cx + w2 * -0.02 / 0.3, ly(zc + 0.08) + 0.006, zc + 0.08), 0.004, 0.004, brass, 4);
    B.rod(V3(cx + w2 * -0.12 / 0.3, ly(zc + 0.02) + 0.006, zc + 0.02), V3(cx + w2 * -0.05 / 0.3, ly(zc - 0.04) + 0.006, zc - 0.04), 0.004, 0.004, brass, 4);
    B.rod(V3(cx + w2 * 0.1 / 0.3, ly(zc) + 0.008, zc), V3(cx + w2 * 0.2 / 0.3, ly(zc + 0.03) + 0.008, zc + 0.03), 0.004, 0.004, '#d8b34a', 5);
    out.chart = { x0: cx - w2 - 0.01, x1: cx + w2 + 0.01, y0: sole, y1: ly(z1) + 0.02, z0, z1 };
    if ((L.chart | 0) === 2) {   // a chart lamp on a gooseneck from the bulkhead, its shade low over the chart
      B.tag('own-chartlamp'); const x = cx + w2 - 0.12, yb = Math.min(top + 0.36, yd(z1) - 0.08, (chartZ === zf ? chartY(0.36) - 0.18 - 0.04 : 9)), zb = z1 - 0.004;
      box(0.05, 0.05, 0.012, brass, x, yb, zb - 0.006, codes.METAL);
      const p1 = V3(x, yb, zb - 0.012), p2 = V3(x, yb + 0.02, zb - 0.12), p3 = V3(x - 0.02, yb - 0.04, zb - 0.2);
      B.rod(p1, p2, 0.007, 0.007, brass, 5, true); B.rod(p2, p3, 0.007, 0.007, brass, 5, true);
      B.geo(new THREE.CylinderGeometry(0.02, 0.05, 0.06, 12, 1, true), '#2f4f3a', B.at(p3.x, p3.y - 0.02, p3.z), codes.PANEL);
      B.geo(new THREE.SphereGeometry(0.016, 6, 4), COL.glowLamp || '#ffe0a0', B.at(p3.x, p3.y - 0.04, p3.z), codes.GLOW);
      out.chart.y1 = Math.max(out.chart.y1, yb + 0.03);
      if (lamps.length < LAMPS) lamps.push({ local: V3(p3.x, p3.y - 0.09, p3.z), col: new THREE.Color('#ffd08a'), power: 0.08, flicker: 0.3 });
    }
    out.parts.push(['own-charttable', out.chart]);
  }
  // ── the wall shelf: along the port house wall, between the hanging locker and where the roof ends, under the portholes ──
  let shelf = null;
  if (L.shelves) {
    const z0 = za + 0.56, z1 = Math.min(zr, zf - (c.bunk && !S.sit ? 0.3 : 0)) - 0.14;
    const y = Math.max(yd(z0), yd(z1), yd((z0 + z1) / 2)) + 0.03, room = py - PR - 0.06 - y;   // (above the side deck; the trophies clear of the portholes' dogs)
    if (z1 - z0 > 0.4 && room > 0.09 && y + 0.06 < yc) {
      B.tag('own-shelf');
      const col = (L.shelves | 0) === 2 ? '#efe8da' : '#b58a58', n = Math.max(2, Math.ceil((z1 - z0) / 0.2));
      const xw = (z) => xWall(y, z);
      for (let i = 0; i < n; i++) {   // the board follows the wall as it leans and narrows
        const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n, up = V3(0, 1, 0);
        B.quad(V3(xw(a) - N.shelfD, y, a), V3(xw(b) - N.shelfD, y, b), V3(xw(b) - 0.002, y, b), V3(xw(a) - 0.002, y, a), col, up, up, up, up, codes.PANEL);
        B.quad(V3(xw(a) - N.shelfD, y - 0.022, a), V3(xw(b) - N.shelfD, y - 0.022, b), V3(xw(b) - 0.002, y - 0.022, b), V3(xw(a) - 0.002, y - 0.022, a), col, V3(0, -1, 0), V3(0, -1, 0), V3(0, -1, 0), V3(0, -1, 0), codes.PANEL);
        const fn = V3(-1, 0, 0);
        B.quad(V3(xw(a) - N.shelfD, y - 0.022, a), V3(xw(b) - N.shelfD, y - 0.022, b), V3(xw(b) - N.shelfD, y + 0.035, b), V3(xw(a) - N.shelfD, y + 0.035, a), col === '#efe8da' ? '#d8cfbd' : woodDark, fn, fn, fn, fn, codes.PANEL);   // the fiddle
      }
      for (const z of [z0 + 0.06, (z0 + z1) / 2, z1 - 0.06]) {   // brackets under it
        const x = xw(z) - 0.004;
        B.geo(new THREE.BoxGeometry(0.012, 0.09, 0.02), woodDark, B.at(x - 0.006, y - 0.067, z), codes.PANEL);
        B.rod(V3(x - 0.01, y - 0.1, z), V3(x - N.shelfD + 0.02, y - 0.024, z), 0.006, 0.006, woodDark, 4);
      }
      for (const sz of [z0, z1]) B.geo(new THREE.BoxGeometry(N.shelfD, 0.06, 0.012), col === '#efe8da' ? '#d8cfbd' : woodDark, B.at(xw(sz) - N.shelfD / 2, y + 0.008, sz), codes.PANEL);
      shelf = { z0, z1, y, hmax: Math.min(N.trophyMaxH, room), xw, x0: xw((z0 + z1) / 2) - N.shelfD - 0.01, x1: xw((z0 + z1) / 2), y0: y - 0.11, y1: y + 0.04 };
      out.shelf = shelf; out.parts.push(['own-shelf', shelf]);
    }
  }
  // ── trophies on the shelf: the journal's medals in a case, the biggest fish on standing plaques, the rare finds ──
  if (L.trophies && shelf && shelf.hmax > 0.08) {
    B.tag('own-trophies');
    const items = [];
    if (T.sets) items.push(['medals', 0.2]);
    for (const fsh of T.fish) items.push(['fish', 0.22, fsh]);
    for (const id of T.finds) items.push(['find', 0.11, id]);
    let z = shelf.z0 + 0.06, top = shelf.y;
    const placed = [];
    for (const it of items) {
      if (z + it[1] > shelf.z1 - 0.04) break;
      const zc = z + it[1] / 2, xb = shelf.xw(zc) - 0.012, x = xb - N.shelfD / 2 + 0.01, h = shelf.hmax;
      if (it[0] === 'medals') {   // a shallow case leaning on the wall, a medal for each set
        const hh = Math.min(h, 0.15), lean = 0.12;
        B.geo(new THREE.BoxGeometry(0.03, hh, it[1]), woodDark, B.at(xb - 0.02, top + hh / 2 + 0.002, zc, 0, 0, lean), codes.PANEL);
        B.geo(new THREE.BoxGeometry(0.004, hh - 0.025, it[1] - 0.025), '#244a3a', B.at(xb - 0.036, top + hh / 2 + 0.002, zc, 0, 0, lean), codes.CLOTH);
        const n = Math.min(T.sets, 8), cols = Math.min(4, n), rows = Math.ceil(n / cols);
        for (let k = 0; k < n; k++) { const r = Math.floor(k / cols), cc = k % cols, yy = top + 0.02 + (hh - 0.04) * (rows === 1 ? 0.5 : 1 - r / (rows - 1) * 0.8 - 0.1), zz = zc - it[1] / 2 + 0.03 + (it[1] - 0.06) * (cols === 1 ? 0.5 : cc / (cols - 1));
          const xx = xb - 0.04 - Math.sin(lean) * (yy - top);
          B.geo(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 10), k % 3 ? brass : '#c9ccd0', B.at(xx, yy, zz, 0, 0, Math.PI / 2 + lean), codes.METAL); }
      } else if (it[0] === 'fish') {   // a standing board with the fish carved on it, a brass plate under
        const hh = Math.min(h, 0.15), w = it[1] - 0.02, lean = 0.1, colF = SPECIES_COL[hashOf(it[2][0]) % SPECIES_COL.length];
        B.geo(new THREE.BoxGeometry(0.018, hh, w), '#6e4528', B.at(xb - 0.012, top + hh / 2 + 0.002, zc, 0, 0, lean), codes.PANEL);
        const fx = xb - 0.03 - Math.sin(lean) * hh * 0.55, fy = top + hh * 0.58;
        B.geo(new THREE.SphereGeometry(1, 10, 6), colF, B.at(fx, fy, zc + 0.01, 0, 0, lean, 0.012, hh * 0.2, w * 0.3), codes.PANEL);
        B.geo(new THREE.ConeGeometry(hh * 0.18, w * 0.2, 4), colF, B.at(fx, fy, zc - w * 0.33, -Math.PI / 2, 0, 0, 1, 1, 0.12), codes.PANEL);
        B.geo(new THREE.BoxGeometry(0.004, 0.02, w * 0.5), brass, B.at(xb - 0.024 - Math.sin(lean) * 0.03, top + 0.03, zc, 0, 0, lean), codes.METAL);
      } else findModel(B, it[2], x, top, zc, Math.min(h, 0.13), codes, brass);
      placed.push([it[0], zc]); z += it[1] + 0.035;
    }
    out.trophies = placed;
  }
  // ── the wall chart: framed, aft to starboard (on the after bulkhead above the side deck; in a small cabin beside the hatch) ──
  if (L.charts) {
    const W = N.wallChartW, H = N.wallChartH, zb = za + 0.004;
    let y = S.sit ? Math.min(sole + 1.3, yc - 0.3) - 0.02 : Math.min(yd(za) + 0.06 + H / 2, yc - H / 2 - 0.06);
    const xIn = 0.3; let xOut = (c.aftX ? c.aftX(y + H / 2) : xWall(y, za)) - 0.04;
    if (S.sit && xOut - xIn <= 0.2 && c.aftX) {   // a house too narrow aft to take it beside the hatch (the racing yacht's doghouse): lower,
      const y2 = yd(za) - 0.06 - H / 2, x2 = Math.min(c.aftX(y2 + H / 2), c.aftX(y2 - H / 2)) - 0.04;   // on the bulkhead under the deck, where her hull is wider
      if (x2 - xIn > 0.2 && y2 - H / 2 > S.seat + 0.1) { y = y2; xOut = x2; }
    }
    if (xOut - xIn > 0.2) {
      const w = Math.min(W, xOut - xIn - 0.02), hgt = w * H / W, x = -(xIn + w / 2 + 0.01);
      B.tag('own-wallchart');
      B.geo(new THREE.BoxGeometry(w + 0.03, hgt + 0.03, 0.016), woodDark, B.at(x, y, zb + 0.008), codes.PANEL);
      const P = c.makeBatch(), nz = V3(0, 0, 1), zz = zb + 0.0165;
      P.quad(V3(x - w / 2, y - hgt / 2, zz), V3(x + w / 2, y - hgt / 2, zz), V3(x + w / 2, y + hgt / 2, zz), V3(x - w / 2, y + hgt / 2, zz), '#ffffff', nz, nz, nz, nz);
      const pg = P.mesh(null).geometry; pg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2));
      const tex = islandsChart(T.islands);
      const pm = new THREE.Mesh(pg, c.material({ map: tex })); if (!tex) pm.material.color.set('#9fc3cf');
      pm.name = 'own-wallchart'; pm.frustumCulled = false; pm.castShadow = pm.receiveShadow = false; group.add(pm);
      out.wallChart = { x0: x - w / 2 - 0.016, x1: x + w / 2 + 0.016, y0: y - hgt / 2 - 0.016, y1: y + hgt / 2 + 0.016, z0: zb, z1: zb + 0.018 };
      out.parts.push(['own-wallchart', out.wallChart]);
    }
  }
  // ── the quilt: a pattern over the bunk's quilt (its own vertex colours, run by run) ──
  if (L.quilt && c.bunk) {
    const body = c.body, a = body.geometry.attributes.color.array, dk = body.geometry.attributes.aDeck.array, P = body.geometry.attributes.position.array;
    const pal = { 1: ['#b4553f', '#e2c27a', '#3f6e9e', '#5f8a5a', '#efe6d2'], 2: ['#3f6e9e', '#efe6d2'], 3: ['#22324d', '#22324d', '#22324d', '#a8433a'] }[L.quilt], col = new THREE.Color();
    for (let v = 0; v + 5 < dk.length; v += 6) {
      if (Math.round(dk[v]) !== codes.QUILT) continue;
      const zc = (P[v * 3 + 2] + P[v * 3 + 8] + P[v * 3 + 5]) / 3, xc = (P[v * 3] + P[v * 3 + 3] + P[v * 3 + 6]) / 3;
      const i = Math.floor((zc - za) / 0.16), j = Math.round(xc * 4);
      col.set(L.quilt === 1 ? pal[(i * 2 + j) % 5 < 0 ? 0 : (i * 2 + j) % 5] : L.quilt === 2 ? pal[i % 2] : pal[i % 7 === 3 ? 3 : 0]);
      for (let k = 0; k < 6; k++) { a[(v + k) * 3] = col.r; a[(v + k) * 3 + 1] = col.g; a[(v + k) * 3 + 2] = col.b; }
    }
    body.geometry.attributes.color.needsUpdate = true;
    out.quilt = L.quilt;
  }
  if (B.triangles) { const m = B.mesh(c.mats.body); m.name = 'own-furniture'; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; group.add(m); out.mesh = m; }
  out.trophiesShown = !!out.trophies;
  return out;
}
// A rare find, small, on the shelf: by what it is (its id), else a curio on a stand.
function findModel(B, id, x, y, z, h, codes, brass) {
  const s = id.replace(/^loot-/, ''), lathe = (pts, col, code = codes.METAL) => B.geo(new THREE.LatheGeometry(pts.map(([r, yy]) => new THREE.Vector2(r * h, yy * h)), 12), col, B.at(x, y, z), code);
  if (/pearl/.test(s)) { B.geo(new THREE.SphereGeometry(0.05, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#e8d9cf', B.at(x, y + 0.03, z, 0, 0, 0, 1, 0.5, 1), codes.PANEL); B.geo(new THREE.SphereGeometry(s.includes('giant') ? 0.024 : 0.016, 10, 7), s.includes('black') ? '#3a3940' : '#f6f2ea', B.at(x, y + 0.034, z), codes.METAL); }
  else if (/bell/.test(s)) lathe([[0.01, 1], [0.12, 0.98], [0.2, 0.8], [0.26, 0.4], [0.36, 0.04], [0.38, 0]], '#9a7a3a');
  else if (/goblet|chalice|silver/.test(s)) lathe([[0.01, 0], [0.22, 0], [0.22, 0.04], [0.05, 0.1], [0.04, 0.45], [0.26, 0.6], [0.3, 0.95], [0.27, 0.97]], s === 'silver' ? '#c9ccd0' : '#d8b34a');
  else if (/amphora|jar|porcelain|rum|lamp/.test(s)) lathe([[0.01, 0], [0.12, 0], [0.26, 0.2], [0.3, 0.45], [0.2, 0.75], [0.1, 0.85], [0.13, 0.95], [0.11, 1]], s === 'porcelain' ? '#e9eef2' : s === 'rum' ? '#4a6a3a' : '#b46a46', codes.PANEL);
  else if (/compass|watch|chrono|gauge|astro|sextant|telegraph|clock/.test(s)) { B.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.016, 14), brass, B.at(x, y + 0.055, z, 0, 0, Math.PI / 2 + 0.25), codes.METAL); B.geo(new THREE.CircleGeometry(0.036, 12), '#efe8d8', B.at(x - 0.01, y + 0.057, z, 0, -Math.PI / 2, 0.25), codes.PANEL); B.geo(new THREE.BoxGeometry(0.04, 0.012, 0.05), '#5b3a22', B.at(x + 0.01, y + 0.006, z), codes.PANEL); }
  else if (/spyglass|binocular|pistol|flare/.test(s)) { B.geo(new THREE.BoxGeometry(0.05, 0.02, 0.012), '#5b3a22', B.at(x, y + 0.01, z - 0.03), codes.PANEL); B.geo(new THREE.BoxGeometry(0.05, 0.02, 0.012), '#5b3a22', B.at(x, y + 0.01, z + 0.03), codes.PANEL); B.rod(new THREE.Vector3(x, y + 0.034, z - 0.05), new THREE.Vector3(x, y + 0.034, z + 0.05), 0.018, 0.014, brass, 8, true); }
  else if (/obsidian|moonstone|opal|ore|sulphur|crystal|salt|glass/.test(s)) { B.geo(new THREE.BoxGeometry(0.06, 0.016, 0.06), '#5b3a22', B.at(x, y + 0.008, z), codes.PANEL); B.geo(new THREE.OctahedronGeometry(0.035), /obsidian/.test(s) ? '#2a2a33' : /opal/.test(s) ? '#e97a4a' : /moon/.test(s) ? '#d8e4f0' : '#d9c45a', B.at(x, y + 0.05, z, 0, 0.4, 0, 0.8, 1.2, 0.8), codes.METAL); }
  else if (/tooth|scrimshaw|bone|tusk/.test(s)) B.geo(new THREE.ConeGeometry(0.02, 0.1, 8), '#efe6d2', B.at(x, y + 0.03, z, 0, 0, 1.2), codes.PANEL);
  else { B.geo(new THREE.CylinderGeometry(0.03, 0.035, 0.016, 10), '#5b3a22', B.at(x, y + 0.008, z), codes.PANEL); B.geo(new THREE.DodecahedronGeometry(0.03), /idol|pendant|armband|earring|ring/.test(s) ? '#d8b34a' : '#8fa6a0', B.at(x, y + 0.045, z, 0, 0.3, 0, 0.9, 1.3, 0.9), codes.METAL); }
}

// ───────── textures ─────────
const FONTS = [
  (px) => `italic 700 ${px}px Georgia, "Times New Roman", serif`,
  (px) => `700 ${Math.round(px * 0.86)}px "Times New Roman", Georgia, serif`,
  (px) => `italic 400 ${Math.round(px * 1.05)}px "Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive`,
  (px) => `900 ${Math.round(px * 0.8)}px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif`];
/** Her name (and the home port under it) in a style: 0 painted on, 1 a carved board with gilt letters, 2 a black board, 3 brass letters. */
export function nameTexture(text, port, board = 0, letters = 0, W = 512, H = 128) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'); if (!g) return null;
  const s = W / 512, caps = letters === 1 || letters === 3, name = caps ? text.toUpperCase() : text;
  const hasPort = !!port, ny = hasPort ? H * 0.36 : H * 0.5;
  g.clearRect(0, 0, W, H);
  if (board === 1 || board === 2) {   // the board: rounded ends with a notch, a bead round its edge
    const pad = 6 * s, r = H * 0.32;
    const path = () => { g.beginPath(); g.moveTo(pad + r, pad); g.lineTo(W - pad - r, pad); g.quadraticCurveTo(W - pad, pad, W - pad, H / 2 - r * 0.4); g.lineTo(W - pad - r * 0.35, H / 2); g.lineTo(W - pad, H / 2 + r * 0.4); g.quadraticCurveTo(W - pad, H - pad, W - pad - r, H - pad);
      g.lineTo(pad + r, H - pad); g.quadraticCurveTo(pad, H - pad, pad, H / 2 + r * 0.4); g.lineTo(pad + r * 0.35, H / 2); g.lineTo(pad, H / 2 - r * 0.4); g.quadraticCurveTo(pad, pad, pad + r, pad); g.closePath(); };
    path();
    if (board === 1) { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#6b3f1f'); gr.addColorStop(0.5, '#4f2c14'); gr.addColorStop(1, '#3c210e'); g.fillStyle = gr; } else g.fillStyle = '#18181b';
    g.fill(); g.lineWidth = 4 * s; g.strokeStyle = board === 1 ? '#d9b24c' : '#c9c2b0'; g.stroke();
    g.save(); g.translate(W / 2, H / 2); g.scale(0.94, 0.86); g.translate(-W / 2, -H / 2); path(); g.lineWidth = 1.5 * s; g.strokeStyle = board === 1 ? '#a8822e' : '#6f6a60'; g.stroke(); g.restore();
  }
  const px = Math.round((hasPort ? 66 : 82) * s * (H / 128 > 0.7 ? 1 : 0.9));
  g.font = FONTS[letters](px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  try { g.letterSpacing = caps ? `${Math.round(5 * s)}px` : '0px'; } catch (e) { /* older canvas */ }
  const maxW = W - (board === 1 || board === 2 ? 80 : 22) * s;
  if (board === 3) { const gr = g.createLinearGradient(0, ny - px / 2, 0, ny + px / 2); gr.addColorStop(0, '#fff1b8'); gr.addColorStop(0.45, '#d9a83c'); gr.addColorStop(0.55, '#a8761e'); gr.addColorStop(1, '#f0cf73'); g.lineWidth = 7 * s; g.strokeStyle = '#3b2610'; g.strokeText(name, W / 2, ny, maxW); g.fillStyle = gr; g.fillText(name, W / 2, ny, maxW); }
  else if (board === 1) { g.lineWidth = 5 * s; g.strokeStyle = '#2a170a'; g.strokeText(name, W / 2, ny, maxW); const gr = g.createLinearGradient(0, ny - px / 2, 0, ny + px / 2); gr.addColorStop(0, '#ffe9a0'); gr.addColorStop(0.6, '#d4a238'); gr.addColorStop(1, '#f6d77c'); g.fillStyle = gr; g.fillText(name, W / 2, ny, maxW); }
  else if (board === 2) { g.fillStyle = '#f4efe2'; g.fillText(name, W / 2, ny, maxW); }
  else { g.lineWidth = 10 * s; g.strokeStyle = '#4a2a14'; g.strokeText(name, W / 2, ny, maxW); g.fillStyle = '#ffe7ad'; g.fillText(name, W / 2, ny, maxW); }
  if (hasPort) {
    g.font = `600 ${Math.round(28 * s)}px Georgia, "Times New Roman", serif`; try { g.letterSpacing = `${Math.round(3 * s)}px`; } catch (e) { /* older canvas */ }
    const py = H * 0.8, pw = W - (board === 1 || board === 2 ? 110 : 60) * s, ps = port.toUpperCase();
    if (board === 2) g.fillStyle = '#d9d2c0'; else if (board === 1 || board === 3) g.fillStyle = '#e6c25a'; else g.fillStyle = '#ffe7ad';
    if (board === 0 || board === 3) { g.lineWidth = 6 * s; g.strokeStyle = board === 3 ? '#3b2610' : '#4a2a14'; g.strokeText(ps, W / 2, py, pw); }
    g.fillText(ps, W / 2, py, pw);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
// Each island's burgee: its field, a band and an emblem at the hoist (original designs).
export const BURGEES = {
  home:      { field: '#2f6f9e', band: '#f2e6c8', mark: 'star' },
  atoll:     { field: '#2aa39a', band: '#f5e7b4', mark: 'palm' },
  volcano:   { field: '#2b2523', band: '#e8553d', mark: 'flame' },
  mangrove:  { field: '#3f6b3f', band: '#c9b36a', mark: 'roots' },
  cliffs:    { field: '#f1efe8', band: '#2c4a5e', mark: 'gull' },
  cays:      { field: '#e9c46a', band: '#2a6f8f', mark: 'lantern' },
  kelprock:  { field: '#5f6b73', band: '#9fc3b0', mark: 'seal' },
  whalebone: { field: '#1f3550', band: '#e7e2d6', mark: 'tail' },
};
export function burgeeTexture(id) {
  if (typeof document === 'undefined') return null;
  const B = BURGEES[id] || BURGEES.home, cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
  const g = cv.getContext('2d'); if (!g) return null;
  g.fillStyle = B.field; g.fillRect(0, 0, 128, 64);
  g.fillStyle = B.band; g.fillRect(0, 27, 128, 10);
  const cx = 26, cy = 32; g.fillStyle = B.band; g.strokeStyle = B.band; g.lineWidth = 3;
  g.beginPath(); g.arc(cx, cy, 17, 0, Math.PI * 2); g.fillStyle = B.field; g.fill(); g.stroke(); g.fillStyle = B.band;
  const m = B.mark;
  if (m === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 5 : 12; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.fill(); }
  else if (m === 'palm') { g.fillRect(cx - 1.5, cy - 4, 3, 16); for (const a of [-2.6, -2.0, -1.2, -0.5]) { g.beginPath(); g.ellipse(cx + Math.cos(a) * 7, cy - 5 + Math.sin(a) * 4, 8, 2.5, a, 0, Math.PI * 2); g.fill(); } }
  else if (m === 'flame') { g.beginPath(); g.moveTo(cx, cy - 13); g.quadraticCurveTo(cx + 11, cy, cx + 5, cy + 10); g.lineTo(cx - 5, cy + 10); g.quadraticCurveTo(cx - 11, cy, cx, cy - 13); g.fill(); }
  else if (m === 'roots') { g.lineWidth = 2.5; for (const dx of [-8, -3, 3, 8]) { g.beginPath(); g.moveTo(cx, cy - 8); g.quadraticCurveTo(cx + dx, cy, cx + dx * 1.2, cy + 11); g.stroke(); } g.beginPath(); g.arc(cx, cy - 9, 6, 0, Math.PI * 2); g.fill(); }
  else if (m === 'gull') { g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 12, cy - 2); g.quadraticCurveTo(cx - 6, cy - 9, cx, cy + 1); g.quadraticCurveTo(cx + 6, cy - 9, cx + 12, cy - 2); g.stroke(); }
  else if (m === 'lantern') { g.fillRect(cx - 5, cy - 7, 10, 14); g.fillRect(cx - 7, cy - 10, 14, 3); g.fillRect(cx - 7, cy + 7, 14, 3); g.fillStyle = B.field; g.fillRect(cx - 2.5, cy - 4, 5, 8); }
  else if (m === 'seal') { g.beginPath(); g.ellipse(cx, cy + 3, 11, 5, -0.25, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(cx - 9, cy - 3, 4.5, 0, Math.PI * 2); g.fill(); }
  else { g.beginPath(); g.moveTo(cx, cy + 10); g.lineTo(cx, cy - 2); g.quadraticCurveTo(cx - 13, cy - 4, cx - 12, cy - 12); g.quadraticCurveTo(cx - 5, cy - 6, cx, cy - 4); g.quadraticCurveTo(cx + 5, cy - 6, cx + 12, cy - 12); g.quadraticCurveTo(cx + 13, cy - 4, cx, cy - 2); g.fill(); g.fillRect(cx - 1.5, cy - 3, 3, 13); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
// A chart of the islands you have found (bit i of mask: ISLANDS[i]), drawn on old paper.
function islandsChart(mask) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 196; const g = cv.getContext('2d'); if (!g) return null;
  g.fillStyle = '#e9dfc2'; g.fillRect(0, 0, 256, 196); g.fillStyle = '#bcd3d6'; g.fillRect(8, 8, 240, 180);
  g.strokeStyle = 'rgba(60,80,90,0.25)'; g.lineWidth = 1; for (let x = 8; x <= 248; x += 30) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x, 188); g.stroke(); } for (let y = 8; y <= 188; y += 30) { g.beginPath(); g.moveTo(8, y); g.lineTo(248, y); g.stroke(); }
  const xs = ISLANDS.map((I) => I.x), zs = ISLANDS.map((I) => I.z), x0 = Math.min(...xs) - 700, x1 = Math.max(...xs) + 700, z0 = Math.min(...zs) - 700, z1 = Math.max(...zs) + 700;
  const sk = Math.min(232 / (x1 - x0), 172 / (z1 - z0)), px = (x) => 12 + (x - x0) * sk, pz = (z) => 12 + (z - z0) * sk;
  g.font = '600 9px Georgia, serif'; g.textAlign = 'center';
  ISLANDS.forEach((I, i) => {
    if (!(mask & (1 << i))) return;
    const r = Math.max(4, I.r * sk), x = px(I.x), y = pz(I.z);
    g.fillStyle = '#d8c48f'; g.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, rr = r * (0.8 + 0.25 * Math.sin(k * 2.3 + i)); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill();
    g.strokeStyle = '#7a6a4a'; g.stroke(); g.fillStyle = '#3a3226'; g.fillText(I.name, x, y + r + 9);
  });
  g.strokeStyle = '#7a3a2a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(228, 30); g.lineTo(228, 14); g.stroke(); g.fillStyle = '#7a3a2a'; g.font = '700 9px Georgia, serif'; g.fillText('N', 228, 40);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ───────── the bell's sound: struck metal, a few inharmonic partials dying away ─────────
const BELL_TONE = { 1: [880, 1.0], 2: [700, 1.2], 3: [560, 1.5] };
function playBell(style) {
  const c = audio && audio.ctx; if (!c || c.state !== 'running' || audio.muted || !audio.out) return;
  const [f0, dur] = BELL_TONE[style] || BELL_TONE[1], t = c.currentTime + 0.01;
  for (let k = 0; k < 2; k++) for (const [m, amp, dk] of [[1, 0.22, 1], [2.0, 0.1, 0.7], [2.76, 0.08, 0.5], [5.4, 0.04, 0.3]]) {
    const o = c.createOscillator(), gn = c.createGain(), at = t + k * 0.42;
    o.type = 'sine'; o.frequency.value = f0 * m * (1 + 0.002 * k); gn.gain.setValueAtTime(0.0001, at); gn.gain.exponentialRampToValueAtTime(amp, at + 0.004); gn.gain.exponentialRampToValueAtTime(0.0001, at + dur * dk * 1.6);
    o.connect(gn); gn.connect(audio.out); o.start(at); o.stop(at + dur * dk * 1.6 + 0.05);
  }
}
