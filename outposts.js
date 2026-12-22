// Tidewright outposts: small outposts on the islands that have no town (ROADMAP Phase 6, agent travel).
//
// const outposts = createOutposts({ scene, world, state, player, boat, market, camera, home });
//   outposts.update(dt, t, focus)   once per frame: builds the near outposts' meshes, lights the beacons at night
//   outposts.sites                  every site: { id, name, island, islandName, where, x, z, ... } once placed (see findSite)
//   outposts.siteNear(x, z, r)      the site within r m of (x, z) (its jetty root, hut or berth), or null
//   outposts.berthNear(x, z, r)     the built jetty whose berth is within r m, or null (travel.js: a boat lying there is docked)
//   outposts.built(id) -> ['jetty', 'hut', ...]   outposts.has(id, step) -> bool   outposts.mine() -> sites with a jetty
//   outposts.quote(id, step, ctx) -> { ok, reason?, coins, mats, hours }   outposts.build(id, step) -> the same, and builds
//   outposts.mats                   { get(), add({ wood, stone, rope }), take(...) }: a view of the ONE material store, home.js's
//                                   (home.materials() / home.addMaterial(id, n)): wood is home's sawn timber, stone and rope
//                                   are the same (MAT_HOME). Without home.js (node tests) it falls back to state.g.outposts.mats.
//   outposts.store(id, items) / unstore(id, ids)   storage at an outpost: fish left there (state.js counts their ids)
//   outposts.onOpen = (siteId) => {}  travel.js sets it: what E at an outpost opens (its panel)
//   outposts.onSleep = () => {}       travel.js sets it: E at a built hut after dark (sleep until morning, saves)
//
// Placement (decided here, the drafts leave it to us): one outpost per island without a town, named from
// docs/drafts/phase6-home-market.md section E. Each site is searched on the real ground (world.groundAt) when the game
// starts: rays from the island's centre find the shore, and a site must have
//   - a landing: water deep enough for a boat within a short jetty's reach, with no land between;
//   - flat dry ground a few metres inland for the hut;
//   - shelter: the shore faces away from the prevailing wind (atlas CLIMATE), and within the sector the draft names
//     ("behind Whalebone's west point", "Emberpeak's east shore").
// The search is deterministic, so a save only stores the site id and what is built there.
//
// Save: state.g.outposts = { v: 1, sites: { <id>: { built: ['jetty', ...], store: [fish items], storedAt: game s } },
//                            mats: { wood, stone, rope } }. A save without it is a game with no outposts. With home.js the
// materials live in state.g.home.mat; an older save's outposts.mats are moved there when it loads (and mats left at 0).
//   outposts.dockSpec(id)           the built jetty of a site as a docking.js dock spec (docking.addDock), or null
import * as THREE from 'three';
import { makeToonMaterial, SHARED } from './shared.js';
import { ISLANDS, CLIMATE } from './atlas.js';
import { coopHub } from './coophome.js';
import { encodeOutposts, decodeOutposts } from './coophome-rules.js';
import { tipsOf } from './tips.js';   // discover: which sites you have been near (state.g.tips.outposts)
import { keeperJetty } from './islands/cays.js';                      // Phase 9: the Cay landing is the keeper's jetty
import { POOLS as MANGROVE_POOLS } from './islands/mangrove.js';      // Phase 9: Root landing keeps away from the hidden pools
import { lightsLayer } from './town-kit.js';                         // the lamps and lit windows as soft points, as the towns and the Key show theirs
import { SITE_TABLE } from './outposts-sites.js';                    // perf review 2 (P2-07): the sites findSite finds, kept as data

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrapPi = (a) => a - TAU * Math.round(a / TAU);

// ───────────────────────── Data (the economy agent tunes these) ─────────────────────────
// Prices from docs/PROGRESSION.md section 3.3. Materials are the second price; hours are game hours the work takes.
export const OUTPOST_STEPS = [
  { id: 'jetty', name: 'Jetty', coins: 500, mats: { wood: 20, rope: 6 }, hours: 3, needs: [],
    does: 'A timber jetty to tie up at. Fast travel needs a jetty at both ends.', work: 'You set the posts and lay the decking' },
  { id: 'hut', name: 'Hut', coins: 700, mats: { wood: 24, stone: 6, rope: 4 }, hours: 4, needs: ['jetty'],
    does: 'A timber room with a palm roof. Sleep here after dark, and the game is saved.', work: 'You raise the frame and thatch the roof' },
  { id: 'stall', name: 'Trading stall', coins: 900, mats: { wood: 14, rope: 4 }, hours: 2, needs: ['hut'],
    does: 'Sell the catch on the spot, from your bag and from the hold of a boat at the jetty.', work: 'You build the counter and stretch the awning' },
  { id: 'store', name: 'Storage', coins: 600, mats: { wood: 16, stone: 8 }, hours: 2, needs: ['hut'],
    does: 'A store shed. Leave fish here and take them back later.', work: 'You build the shed and stack the crates' },
  { id: 'smoke', name: 'Smokehouse', coins: 1200, mats: { wood: 12, stone: 20 }, hours: 4, needs: ['store'],
    does: 'A low shed with a fire pit and bars for hanging fish. Fish in storage here stop losing freshness.', work: 'You lay the fire pit and hang the bars' },
  { id: 'beacon', name: 'Beacon', coins: 1500, mats: { wood: 10, stone: 12, rope: 8 }, hours: 3, needs: ['hut'],
    does: 'An oil lamp on a tall post, lit from dusk to dawn. Fast travel to here costs a quarter less.', work: 'You raise the post and hang the lamp' },
];
export const STEP = Object.fromEntries(OUTPOST_STEPS.map((s) => [s.id, s]));
/** The steps as a site shows them: a site may word a step its own way (the Cays repair the keeper's jetty), the costs stay the same. */
export function stepsFor(id) { const site = SITES.find((s) => s.id === id); return OUTPOST_STEPS.map((st) => (site && site.steps && site.steps[st.id] ? { ...st, ...site.steps[st.id] } : st)); }
const stepOf = (id, step) => stepsFor(id).find((s) => s.id === step);
// The outposts' three materials are home.js's (MAT_HOME): names and prices are home.js MATERIALS (one store, one price list).
export const MATERIALS = {
  wood: { name: 'Sawn timber', price: 6 }, stone: { name: 'Building stone', price: 3 }, rope: { name: 'Rope', price: 5 },
};
export const MAT_HOME = { wood: 'timber', stone: 'stone', rope: 'rope' };
export const OUTPOST = {
  storeKg: 200,          // what the store shed holds
  reach: 150,            // m: how close you (or the boat) must be to build or use an outpost
  useR: 5,               // m: E reach at the hut spot
  drawNear: 1800, drawFar: 2200,   // m: meshes are built inside drawNear and dropped beyond drawFar
  lodD: 380, lodBack: 430,         // m: nearer than lodD the full mesh, past lodBack the far one (through a lens the distance counts as what it shows)
  lightD: 750,           // m: the lit panes and the glow on the ground show within this (a beacon's as far as the site is drawn)
  deckY: 1.0,            // jetty deck height above the mean sea level, m
  maxJetty: 34,          // longest jetty, m
  berth: 10,             // m of each side a boat can lie against (S-08, Phase 14): the jetty runs on out until it has them
  stepDy: 1.5,           // m: the stall, store and smokehouse stand within this of the hut's ground where the site allows (S-06)
};
// The sites. sector: [a0, a1] bearings from the island's centre the draft's words allow (null: anywhere on the shore);
// a bearing a points along (sin a, cos a) in world x, z, so east (+x) is PI/2, west is -PI/2, north (-z) is PI.
// depth: water wanted at the jetty end, m. land: the lowest ground that counts as the shore, m.
const ROOT_WHERE = 'A timber platform where the north channel forks, on the way into the mangroves.';
export const SITES = [
  // Phase 9 (isles): the Cays have one landing, the old keeper's jetty (islands/cays.js keeperJetty), which runs across the bar to
  // deep water. The outpost does not build a second jetty beside it: its first step repairs hers, and the hut goes on the sand west
  // of it, clear of her path, cottage and tower.
  { id: 'cay-landing', name: 'Cay landing', island: 'cays', sector: null, depth: 1.8, land: 0.35, keeper: true,
    where: 'The old keeper\'s jetty below the lighthouse, out across the bar to deep water. Repair it and it is your landing, with a hut on the sand beside it.',
    steps: { jetty: { name: 'Repair the keeper\'s jetty', does: 'New planks, piles and bollards on the old keeper\'s jetty, which reaches deep water across the bar. Fast travel needs a jetty at both ends.', work: 'You lift the rotten planks and drive new piles', done: 'The keeper\'s jetty is repaired' } } },
  { id: 'lee-berth', name: 'Lee berth', island: 'whalebone', sector: [-2.4, -0.7], depth: 2.4, land: 0.4,
    where: 'A landing tucked behind Whalebone\'s west point.' },
  // (the draft's Ash landing is on Emberpeak's east shore, which faces the prevailing wind: its Cinder shelter has no side named, so it goes in the lee)
  { id: 'cinder-shelter', name: 'Cinder shelter', island: 'volcano', sector: null, depth: 2.4, land: 0.4,
    where: 'A low hut on the path above Emberpeak\'s black ledge, with a jetty below it in the lee.' },
  // (Phase 9: kept at least 80 m from the hidden pools, so its jetty and beacon do not give the Still Pool away)
  { id: 'root-landing', name: 'Root landing', island: 'mangrove', sector: null, depth: 1.5, land: 0.2, avoid: 'mangrove-pools',
    where: ROOT_WHERE },
  { id: 'kelp-steps', name: 'Kelp steps', island: 'kelprock', sector: null, depth: 2.4, land: 0.4,
    where: 'A landing cut into rock above a sheltered kelp bed.' },
  { id: 'reef-edge-hut', name: 'Reef edge hut', island: 'atoll', sector: null, depth: 2.3, land: 0.35,   // (Phase 9: 2.3, was 1.8: a dinghy floats at its jetty at low springs)
    where: 'A hut on a sandy islet overlooking a gap in the reef.' },
];

// ───────────────────────── Save ─────────────────────────
export function cleanOutposts(o) {
  const out = { v: 1, sites: {}, mats: { wood: 0, stone: 0, rope: 0 } };
  if (!o || typeof o !== 'object') return out;
  if (o.mats && typeof o.mats === 'object') for (const k of Object.keys(out.mats)) out.mats[k] = Math.max(0, Math.round(+o.mats[k] || 0));
  if (o.sites && typeof o.sites === 'object') for (const S of SITES) {
    const s = o.sites[S.id]; if (!s || typeof s !== 'object') continue;
    const built = Array.isArray(s.built) ? OUTPOST_STEPS.map((x) => x.id).filter((id) => s.built.includes(id)) : [];
    out.sites[S.id] = { built, store: Array.isArray(s.store) ? s.store.filter((f) => f && Number.isFinite(f.id)) : [], storedAt: Number.isFinite(s.storedAt) ? s.storedAt : 0 };
  }
  return out;
}

// ───────────────────────── Rules (pure, tested in node) ─────────────────────────
/** What building `step` at site `id` needs, and whether you can: ctx = { money, near (bool), solo (bool) }. */
export function quoteStep(O, id, step, ctx = {}) {
  const S = STEP[step] && stepOf(id, step), site = SITES.find((s) => s.id === id);
  if (!S || !site) return { ok: false, reason: 'There is no such outpost or building.' };
  const built = (O.sites[id] && O.sites[id].built) || [];
  const res = { ok: false, coins: S.coins, mats: { ...S.mats }, hours: S.hours, step: S };
  if (built.includes(step)) return { ...res, reason: site.steps && site.steps[step] ? `${S.name}: done already.` : `The ${S.name.toLowerCase()} at ${site.name} is already built.` };
  const miss = S.needs.filter((n) => !built.includes(n));
  if (miss.length) {
    const own = miss.find((n) => site.steps && site.steps[n]);   // a site's own wording ("Repair the keeper's jetty first.")
    return { ...res, reason: own ? `${stepOf(id, own).name} first.` : `Build the ${miss.map((n) => STEP[n].name.toLowerCase()).join(' and the ')} first.` };
  }
  if (ctx.solo === false) return { ...res, reason: 'Outposts are built in solo games for now.' };
  if (ctx.near === false) return { ...res, reason: `Come within ${OUTPOST.reach} m of ${site.name} to build there.` };
  const lack = Object.entries(S.mats).filter(([k, n]) => (O.mats[k] | 0) < n).map(([k, n]) => `${n - (O.mats[k] | 0)} ${MATERIALS[k].name.toLowerCase()}`);
  if (lack.length) return { ...res, reason: `Not enough materials: you need ${lack.join(', ')} more.` };
  if ((ctx.money ?? 0) < S.coins) return { ...res, reason: `Not enough money: it costs ${S.coins} coins and you have ${ctx.money ?? 0}.` };
  return { ...res, ok: true };
}
/** Builds it (after quoteStep says ok): takes the materials, adds the step. Coins are the caller's (state.addMoney). */
export function applyStep(O, id, step) {
  const S = STEP[step];
  for (const [k, n] of Object.entries(S.mats)) O.mats[k] = (O.mats[k] | 0) - n;
  const s = O.sites[id] || (O.sites[id] = { built: [], store: [], storedAt: 0 });
  s.built = OUTPOST_STEPS.map((x) => x.id).filter((x) => x === step || s.built.includes(x));
  return s;
}

/**
 * Finds the outpost's place on island I with the ground function g(x, z) (world.groundAt). Pure and deterministic.
 * Returns null when no shore of the island passes (then the outpost is left out, never put somewhere silly), else
 * { x, z (jetty root on the shore), a (bearing out to sea), len, end {x,z}, berth {x,z,heading}, hut {x,z,y},
 *   stall, store, smoke, beacon {x,z,y}, slope, exposure, depth }.
 */
export function findSite(g, I, spec, windFrom = CLIMATE.prevailingDir) {
  if (spec.keeper) return keeperSite(g, I, spec, windFrom);
  const ux = Math.sin(windFrom), uz = Math.cos(windFrom);   // towards where the wind comes from
  const avoid = (spec.avoid && AVOID[spec.avoid] ? AVOID[spec.avoid](I) : []);   // [{ x, z, r }]: no part of the site within r m
  const clear = (x, z) => avoid.every((q) => Math.hypot(x - q.x, z - q.z) >= q.r);
  let best = null, bestScore = Infinity;
  const a0 = spec.sector ? spec.sector[0] : -Math.PI, a1 = spec.sector ? spec.sector[1] : Math.PI;
  const mid = (a0 + a1) / 2, stepA = Math.PI / 90;
  for (let a = a0; a <= a1 + 1e-9; a += stepA) {
    const dx = Math.sin(a), dz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
    // the shore: the outermost land on this ray (marching in from the edge of the island's reach)
    let r = I.r * 1.45, shore = -1;
    for (; r > 4; r -= 2) if (g(I.x + dx * r, I.z + dz * r) > spec.land) { shore = r; break; }
    if (shore < 0) continue;
    const sx = I.x + dx * shore, sz = I.z + dz * shore;
    // the landing: the jetty runs out to sea along the ray until the water is deep enough, over water all the way
    let len = -1;
    for (let L = 6; L <= OUTPOST.maxJetty; L += 2) {
      const h = g(sx + dx * L, sz + dz * L);
      if (h > -0.3 && L > 4) { if (h > 0.2) break; }
      if (-h >= spec.depth && -g(sx + dx * (L + 8), sz + dz * (L + 8)) >= spec.depth + 0.4
        && -g(sx + dx * (L + 8) + tx * 5, sz + dz * (L + 8) + tz * 5) >= spec.depth) { len = L; break; }
    }
    if (len < 0) continue;
    let dry = true;   // no rock or bar between the shore and the jetty end
    for (let L = 3; L < len; L += 1.5) if (g(sx + dx * L, sz + dz * L) > 0.25) { dry = false; break; }
    if (!dry) continue;
    // the hut: flat dry ground a few metres inland
    let hut = null, hs = Infinity;
    for (let k = 5; k <= 22; k += 1.5) for (const off of [0, -3, 3]) {
      const hx = sx - dx * k + tx * off, hz = sz - dz * k + tz * off, h = g(hx, hz);
      if (h < 0.5 || h > 9) continue;
      let lo = h, hi = h;
      for (const [px, pz] of [[2, 2], [-2, 2], [2, -2], [-2, -2], [3.2, 0], [-3.2, 0]]) { const y = g(hx + px, hz + pz); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (lo < 0.35) continue;
      const slope = (hi - lo) / 4.5, sc = slope * 6 + k * 0.03 + Math.abs(off) * 0.05;
      if (slope < 0.42 && sc < hs) { hs = sc; hut = { x: hx, z: hz, y: h, slope }; }
    }
    if (!hut) continue;
    if (avoid.length && !(clear(sx, sz) && clear(hut.x, hut.z) && clear(sx + dx * len, sz + dz * len))) continue;
    const exposure = dx * ux + dz * uz;   // 1 facing straight into the prevailing wind, -1 in its lee
    const score = Math.max(0, exposure + 0.25) * 4 + hut.slope * 5 + len / 12 + (spec.sector ? Math.abs(wrapPi(a - mid)) * 0.4 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { x: sx, z: sz, a, len, exposure, slope: hut.slope, depth: -g(sx + dx * len, sz + dz * len), hut,
        end: { x: sx + dx * len, z: sz + dz * len },
        berth: { x: sx + dx * (len + 6) + tx * 4.5, z: sz + dz * (len + 6) + tz * 4.5, heading: a } };
    }
  }
  if (!best) return null;
  lengthen(g, best, spec);
  return placeRest(g, best, best.a);
}
// S-08 (Phase 14): the jetty runs on out until each side has OUTPOST.berth metres of face standing in water a boat can lie in
// (docking.js dockBerths: DOCK.shallow 0.6 m, 1.2 m out from the face), over water all the way, at most OUTPOST.maxJetty. The
// root stays where the search put it, so the site is the same place; only the jetty is longer.
export function berthRun(g, P, len = P.len) {
  const dx = Math.sin(P.a), dz = Math.cos(P.a), px = -dz, pz = dx, c = 1.0 + 1.2;
  let least = Infinity;
  for (const s of [-1, 1]) {
    let a0 = len; for (let a = 0; a < len; a += 0.5) if (g(P.x + dx * a + px * s * c, P.z + dz * a + pz * s * c) < -0.6) { a0 = a; break; }
    least = Math.min(least, len - a0);
  }
  return least;
}
function lengthen(g, P, spec) {
  const dx = Math.sin(P.a), dz = Math.cos(P.a);
  let len = P.len;
  while (berthRun(g, P, len) < OUTPOST.berth && len + 2 <= OUTPOST.maxJetty) {
    const h = g(P.x + dx * (len + 2), P.z + dz * (len + 2)), h8 = g(P.x + dx * (len + 10), P.z + dz * (len + 10));
    if (h > -spec.depth || h8 > -spec.depth) break;   // still deep at the new end, and beyond it
    len += 2;
  }
  if (len === P.len) return;
  const tx = Math.cos(P.a), tz = -Math.sin(P.a);
  P.len = len; P.end = { x: P.x + dx * len, z: P.z + dz * len }; P.depth = -g(P.end.x, P.end.z);
  P.berth = { x: P.x + dx * (len + 6) + tx * 4.5, z: P.z + dz * (len + 6) + tz * 4.5, heading: P.a };
}
// the other buildings round the hut, along the shore and further in, each on its own patch of level ground near the hut's own
// height (S-06, Phase 14: within OUTPOST.stepDy of it where the ground allows, never on a ledge far above or below it), clear of
// the hut, of each other and of the path from the jetty to the hut's door. fa: the bearing the hut's frame faces (out to sea);
// the beacon stands by the jetty root unless the site already set one
function placeRest(g, best, fa, keepOff = () => true) {
  const a = fa, dx = Math.sin(a), dz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a), H = best.hut;
  const taken = [{ x: H.x, z: H.z, r: 3.4 }];
  const door = { x: H.x + dx * 3, z: H.z + dz * 3 }, root = { x: best.x, z: best.z };
  const segD = (px, pz, p, q) => { const ux = q.x - p.x, uz = q.z - p.z, f = Math.max(0, Math.min(1, ((px - p.x) * ux + (pz - p.z) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(px - p.x - ux * f, pz - p.z - uz * f); };
  const level = (x, z) => { let lo = Infinity, hi = -Infinity; for (const [u, v] of [[1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4], [0, 0]]) { const y = g(x + u, z + v); lo = Math.min(lo, y); hi = Math.max(hi, y); } return { lo, hi }; };
  const place = (along, inland, r) => {
    for (const dyMax of [OUTPOST.stepDy, OUTPOST.stepDy * 1.7, Infinity]) {
      let pick = null, ps = Infinity;
      for (const k of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 7.5, -7.5]) for (const m of [0, 2, -2, 4, -4, 6]) {
        const x = H.x + tx * (along + k) - dx * (inland + m), z = H.z + tz * (along + k) - dz * (inland + m), y = g(x, z);
        if (y < 0.45 || !keepOff(x, z)) continue;
        if (taken.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + r) || segD(x, z, root, door) < r + 1.2) continue;
        const L = level(x, z); if (L.lo < 0.35) continue;
        const dy = Math.abs(y - H.y); if (dy > dyMax) continue;
        const s = (L.hi - L.lo) + dy * 0.6 + Math.abs(k) * 0.08 + Math.abs(m) * 0.08;
        if (s < ps) { ps = s; pick = { x, z, y }; }
      }
      if (pick) { taken.push({ x: pick.x, z: pick.z, r }); return pick; }
    }
    const x = H.x + tx * along - dx * inland, z = H.z + tz * along - dz * inland;
    return { x, z, y: Math.max(0.5, g(x, z)) };
  };
  best.stall = place(6, 0, 1.8); best.store = place(-6, 0, 1.8); best.smoke = place(-6, 6, 1.9);
  if (!best.beacon) best.beacon = { x: best.x + tx * 3 - dx * 2, z: best.z + tz * 3 - dz * 2, y: Math.max(0.3, g(best.x + tx * 3 - dx * 2, best.z + tz * 3 - dz * 2)) };
  return best;
}

// The sites as data (perf review 2, P2-07: findSite cost about a second of ground lookups at boot, on the volcano islands most).
// outposts-sites.js holds what findSite returns for each site in the home world, with the ground heights at a few dozen probe points
// (the site's own points and three rings over its island). placeSite answers from the table only when the island, the spec and every
// probe height are the very same numbers; anything else (another ground, a changed island) runs the search. A change to findSite or
// what it reads must be followed by `tests/perf/builders-node.mjs --write`, which rebuilds the table; the test fails until then.
const siteKey = (I, S, windFrom = CLIMATE.prevailingDir) => JSON.stringify([I.id, I.kind, I.x, I.z, I.r, S.island, S.sector, S.depth, S.land, !!S.keeper, S.avoid || null, OUTPOST.maxJetty, windFrom]);
export function siteProbe(g, I, P) {
  const pts = [P, P.end, P.hut, P.berth, P.stall, P.store, P.smoke, P.beacon].filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z)).map((q) => [q.x, q.z]);
  for (const f of [0.6, 1.0, 1.3]) for (let k = 0; k < 16; k++) pts.push([I.x + Math.sin(k / 16 * TAU) * I.r * f, I.z + Math.cos(k / 16 * TAU) * I.r * f]);
  return pts.map(([x, z]) => g(x, z));
}
export function siteEntry(g, I, S) { const site = findSite(g, I, S); return { key: siteKey(I, S), site, probe: site ? siteProbe(g, I, site) : null }; }
export const SITE_STATS = { table: 0, search: 0 };
export function placeSite(g, I, S, table = SITE_TABLE) {
  const T = table && table[S.id];
  if (T && T.site && T.key === siteKey(I, S)) { const h = siteProbe(g, I, T.site); if (h.length === T.probe.length && h.every((v, i) => Object.is(v, T.probe[i]))) { SITE_STATS.table++; return JSON.parse(JSON.stringify(T.site)); } }
  SITE_STATS.search++;
  return findSite(g, I, S);
}

// Places a site keeps clear of (findSite spec.avoid): the mangrove pools are hidden, found only up their spur canals
const AVOID = {
  'mangrove-pools': (I) => MANGROVE_POOLS.map((p) => ({ x: I.x + p.x, z: I.z + p.z, r: p.r + 80 })),
};
/**
 * The Cay landing (Phase 9): the old keeper's jetty is the landing (islands/cays.js keeperJetty), so the site is laid on it, and the
 * hut, stall, store and smokehouse go on the sand west of it, clear of her path, cottage, shed and tower. The beacon stands on the
 * jetty head. Same result shape as findSite.
 */
function keeperSite(g, I, spec, windFrom) {
  const J = keeperJetty(I), a = 0, x = J.x, z = J.rz, len = J.len, T = J.tower;
  const path = [[x, z - 2.5], [x + 2, z - 9], [T.x - 9, T.z + 9], [T.x - 1, T.z + 7]];   // as islands/cays.js lays her path of white stones
  const segD = (px, pz, p, q) => { const ux = q[0] - p[0], uz = q[1] - p[1], f = Math.max(0, Math.min(1, ((px - p[0]) * ux + (pz - p[1]) * uz) / (ux * ux + uz * uz))); return Math.hypot(px - p[0] - ux * f, pz - p[1] - uz * f); };
  const keepOff = (px, pz) => path.every((p, i) => i + 1 >= path.length || segD(px, pz, p, path[i + 1]) > 3.4)
    && Math.hypot(px - T.x, pz - T.z) > 12 && Math.hypot(px - T.x - 8.5, pz - T.z - 2) > 9 && !(Math.abs(px - x) < 3.5 && pz > z - 5);
  let hut = null, hs = Infinity;
  for (let k = 5; k <= 26; k += 1.5) for (let m = -16; m <= 4; m += 1.5) {   // west of the jetty root (k), a little up or down the shore (m)
    const hx = x - k, hz = z + m, h = g(hx, hz); if (h < 0.6 || h > 6 || !keepOff(hx, hz)) continue;
    let lo = h, hi = h;
    for (const [px, pz] of [[2, 2], [-2, 2], [2, -2], [-2, -2], [3.2, 0], [-3.2, 0], [0, 3.2], [0, -3.2]]) { const y = g(hx + px, hz + pz); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (lo < 0.45) continue;
    const slope = (hi - lo) / 4.5, sc = slope * 6 + Math.hypot(k, m) * 0.04;
    if (slope < 0.42 && sc < hs) { hs = sc; hut = { x: hx, z: hz, y: h, slope }; }
  }
  if (!hut) return null;
  const ux = Math.sin(windFrom), uz = Math.cos(windFrom), end = { x, z: z + len };
  const best = { x, z, a, len, exposure: Math.sin(a) * ux + Math.cos(a) * uz, slope: hut.slope, depth: -g(end.x, end.z), hut, end, keeper: true,
    berth: { x: x + 6.2, z: z + len - 1.5, heading: a },
    beacon: { x: x - 1.9, z: z + len - 0.6, y: 1.12 } };   // the lamp post on the jetty head, the deck's own height
  return placeRest(g, best, Math.PI / 2, keepOff);   // the frame faces east to the jetty, so the other buildings go along the shore and west, away from her path
}

// ───────────────────────── Meshes: one merged mesh per outpost ─────────────────────────
// S-06 (Phase 14): timber buildings, not boxes. Board walls with battens and corner posts, framed doors and shuttered windows,
// thatch in courses with a ridge and gable ends, the hut raised on stilts over its slope with steps down from a porch, the stall
// with a striped awning, a counter and the catch on it, a tarred store shed on a stone sill, a smokehouse of stone and timber
// with its chimney and a fish rack, a beacon on a cairn. Still one merged, vertex-coloured mesh per outpost.
const COL = { wood: new THREE.Color('#8a6644'), dark: new THREE.Color('#5a412b'), deck: new THREE.Color('#a8865f'), thatch: new THREE.Color('#c9a96a'),
  stone: new THREE.Color('#8f8f88'), cloth: new THREE.Color('#d9cfb4'), stripe: new THREE.Color('#3f6f9a'), rope: new THREE.Color('#c8b48a'), soot: new THREE.Color('#3a3430'),
  woodL: new THREE.Color('#a98660'), tar: new THREE.Color('#3b3330'), thatchD: new THREE.Color('#a88a52'), glass: new THREE.Color('#2e3a40'),
  stoneD: new THREE.Color('#6f6f69'), fish: new THREE.Color('#a9b8bf'), fishB: new THREE.Color('#5d7f8c'), iron: new THREE.Color('#34373c'), basket: new THREE.Color('#b8955a') };
const fract = (x) => x - Math.floor(x);
const hh = (a, b = 0) => fract(Math.sin(a * 127.1 + b * 311.7 + 1.3) * 43758.5453);
const _jc = new THREE.Color();
/** col shaded by up to +-k, the same for the same seed (boards, stones and courses each their own shade). */
const jit = (col, k, s1, s2 = 0) => _jc.copy(col).multiplyScalar(1 + (hh(s1, s2) - 0.5) * 2 * k).clone();
class Builder {
  constructor() { this.p = []; this.c = []; this.i = []; }
  /** A box centred at (x, y, z) in a frame turned by ry about y, size w (along x'), h, d (along z'), optional pitch about x'. */
  box(x, y, z, w, h, d, ry, col, tilt = 0) {
    const cr = Math.cos(ry), sr = Math.sin(ry), ct = Math.cos(tilt), st = Math.sin(tilt), base = this.p.length / 3;
    for (const [sx, sy, sz] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) {
      let lx = sx * w / 2, ly = sy * h / 2, lz = sz * d / 2;
      const ty = ly * ct - lz * st, tz = ly * st + lz * ct; ly = ty; lz = tz;
      this.p.push(x + lx * cr + lz * sr, y + ly, z - lx * sr + lz * cr); this.c.push(col.r, col.g, col.b);
    }
    for (const f of [[0, 2, 1, 0, 3, 2], [4, 5, 6, 4, 6, 7], [0, 1, 5, 0, 5, 4], [3, 7, 6, 3, 6, 2], [0, 4, 7, 0, 7, 3], [1, 2, 6, 1, 6, 5]]) for (const k of f) this.i.push(base + k);
  }
  /** A triangle seen from both sides (gable ends). Points [x, y, z]. */
  tri(a, b, c, col) {
    const base = this.p.length / 3;
    for (const q of [a, b, c]) { this.p.push(q[0], q[1], q[2]); this.c.push(col.r, col.g, col.b); }
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 1);
  }
  /** An upright n-sided post or drum of radius r from y up h (barrels, baskets, the lamp). */
  cyl(x, y, z, r, h, col, n = 8, top = null) {
    const base = this.p.length / 3, ct = top || col;
    for (let k = 0; k < n; k++) { const a = k / n * TAU; this.p.push(x + Math.sin(a) * r, y, z + Math.cos(a) * r, x + Math.sin(a) * r, y + h, z + Math.cos(a) * r); this.c.push(col.r, col.g, col.b, ct.r, ct.g, ct.b); }
    this.p.push(x, y + h, z, x, y, z); this.c.push(ct.r, ct.g, ct.b, col.r, col.g, col.b);
    const T = base + 2 * n, Bm = T + 1;
    for (let k = 0; k < n; k++) { const a0 = base + 2 * k, a1 = base + 2 * ((k + 1) % n); this.i.push(a0, a1, a1 + 1, a0, a1 + 1, a0 + 1, a0 + 1, a1 + 1, T, a0, Bm, a1); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); const ng = g.toNonIndexed(); g.dispose(); ng.computeVertexNormals(); return ng;
  }
}
// a building's frame: local (lx, lz) to world (x, z), turned by ry about Q (Builder.box's own convention); -lz faces the sea
const frameOf = (Q, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return (lx, lz) => [Q.x + lx * c + lz * s, Q.z - lx * s + lz * c]; };
// the sizes every building is drawn and made solid with (outpostColliders reads the same)
const DIM = { hut: { w: 3.6, d: 3.0, wall: 2.1, porch: 1.2 }, stall: { w: 2.4, d: 1.6 }, store: { w: 2.6, d: 2.2 }, smoke: { w: 2.4, d: 2.4 } };
/** Where the hut's floor goes and how its steps come down: the highest ground under it, the steps from the porch to the ground in front. */
function hutLevels(P, g) {
  const D = DIM.hut, hry = P.keeper ? -Math.PI / 2 : P.a + Math.PI, F = frameOf(P.hut, hry);
  let lo = Infinity, hi = -Infinity;
  for (const lx of [-D.w / 2 - 0.1, 0, D.w / 2 + 0.1]) for (const lz of [-D.d / 2 - D.porch, -D.d / 2, 0, D.d / 2 + 0.1]) { const [x, z] = F(lx, lz); const y = g(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const fy = hi + 0.35, front = -D.d / 2 - D.porch, [fx, fz] = F(0, front - 0.4), gF = g(fx, fz);
  const n = Math.max(1, Math.min(10, Math.ceil((fy - gF) / 0.22)));
  return { hry, F, lo, hi, fy, front, gF, n, rise: (fy - gF) / n };
}
// boards standing side by side along a wall from u0 to u1 (local x when ax = 'x', else local z), at the other coordinate `at`,
// from y0 to y0 + h(u) high, with openings [{ u0, u1, y0, y1 }] (y above y0) left out
function boardWall(B, F, ry, ax, at, u0, u1, y0, h, openings, col, seed, t = 0.08) {
  const n = Math.max(1, Math.round((u1 - u0) / 0.3)), bw = (u1 - u0) / n;
  for (let k = 0; k < n; k++) {
    const u = u0 + bw * (k + 0.5), H = typeof h === 'function' ? h(u) : h, c = jit(col, 0.09, seed, k);
    const cuts = openings.filter((o) => u > o.u0 && u < o.u1);
    const spans = cuts.length ? [[0, cuts[0].y0], [cuts[0].y1, H]] : [[0, H]];
    for (const [a, b] of spans) {
      if (b - a < 0.04) continue;
      const [x, z] = ax === 'x' ? F(u, at) : F(at, u), ww = bw - 0.02;
      B.box(x, y0 + (a + b) / 2, z, ax === 'x' ? ww : t, b - a, ax === 'x' ? t : ww, ry, c);
    }
  }
}
// a framed opening in a wall: jambs, head and sill; a door leaf of boards, or dark glass with two shutters folded back
function opening(B, F, ry, ax, at, out, u0, u1, y0, y1, kind, seed) {
  const P = (u, v) => (ax === 'x' ? F(u, at + out * v) : F(at + out * v, u)), W = (a, b) => (ax === 'x' ? [a, b] : [b, a]);
  for (const u of [u0 - 0.05, u1 + 0.05]) { const [x, z] = P(u, 0.05); const [w, d] = W(0.1, 0.14); B.box(x, (y0 + y1) / 2, z, w, y1 - y0 + 0.1, d, ry, COL.dark); }
  { const [x, z] = P((u0 + u1) / 2, 0.06); const [w, d] = W(u1 - u0 + 0.3, 0.16); B.box(x, y1 + 0.06, z, w, 0.12, d, ry, COL.dark); }
  if (kind === 'door') {
    const n = 3, bw = (u1 - u0) / n;
    for (let k = 0; k < n; k++) { const [x, z] = P(u0 + bw * (k + 0.5), -0.01); const [w, d] = W(bw - 0.015, 0.06); B.box(x, (y0 + y1) / 2, z, w, y1 - y0, d, ry, jit(COL.woodL, 0.1, seed, k)); }
    for (const yy of [y0 + 0.35, y1 - 0.35]) { const [x, z] = P((u0 + u1) / 2, 0.03); const [w, d] = W(u1 - u0 - 0.06, 0.05); B.box(x, yy, z, w, 0.1, d, ry, COL.dark); }
    { const [x, z] = P(u1 - 0.14, 0.06); B.box(x, (y0 + y1) / 2, z, 0.05, 0.05, 0.05, ry, COL.iron); }
  } else {
    { const [x, z] = P((u0 + u1) / 2, -0.02); const [w, d] = W(u1 - u0, 0.04); B.box(x, (y0 + y1) / 2, z, w, y1 - y0, d, ry, COL.glass); }
    { const [x, z] = P((u0 + u1) / 2, 0.08); const [w, d] = W(u1 - u0 + 0.24, 0.2); B.box(x, y0 - 0.05, z, w, 0.07, d, ry, COL.wood); }
    const sw = (u1 - u0) / 2;
    for (const [u, s] of [[u0 - 0.1 - sw / 2, 0], [u1 + 0.1 + sw / 2, 1]]) { const [x, z] = P(u, 0.06); const [w, d] = W(sw, 0.04); B.box(x, (y0 + y1) / 2, z, w, y1 - y0, d, ry, jit(COL.stripe, 0.12, seed, s)); }
  }
}
// a pitched roof along local x over a w by d building: slabs in courses, a ridge, gable triangles down to the wall plates
function gableRoof(B, F, ry, w, d, wallTop, rise, col, colD, seed, over = 0.45) {
  const run = d / 2 + over, ang = Math.atan2(rise, d / 2), L = run / Math.cos(ang);
  const ridge = wallTop + rise, eaveY = ridge - run * Math.tan(ang);
  for (const s of [-1, 1]) {
    const [x, z] = F(0, s * run / 2); B.box(x, (ridge + eaveY) / 2 + 0.06, z, w + 2 * over, 0.2, L, ry, jit(col, 0.05, seed, s), s * ang);
    for (let k = 1; k <= 3; k++) {   // the courses: a lip of darker thatch across the slope
      const f = k / 4.2, lz = s * run * (1 - f), y = eaveY + (ridge - eaveY) * f + 0.17, [cx, cz] = F(0, lz);
      B.box(cx, y, cz, w + 2 * over + 0.02, 0.07, 0.16, ry, jit(colD, 0.08, seed, k + s * 5), s * ang);
    }
  }
  { const [x, z] = F(0, 0); B.box(x, ridge + 0.16, z, w + 2 * over + 0.06, 0.16, 0.42, ry, colD); }
  for (const s of [-1, 1]) {   // gable ends, boarded
    const p = (lz, y) => { const [x, z] = F(s * w / 2, lz); return [x, y, z]; };
    B.tri(p(-d / 2, wallTop), p(d / 2, wallTop), p(0, ridge - 0.05), jit(COL.wood, 0.06, seed, 9 + s));
  }
  return { ridge, eaveY, run };
}
// stone courses round a footprint from y lo up to y top (a low sill: the level search keeps it low)
function stoneBase(B, F, ry, w, d, lo, top, seed) {
  const rows = Math.max(1, Math.ceil((top - lo) / 0.26)), rh = (top - lo) / rows;
  for (let r = 0; r < rows; r++) {
    const y = lo + rh * (r + 0.5), off = (r & 1) * 0.25;
    for (const [ax, at, u0, u1] of [['x', -d / 2, -w / 2, w / 2], ['x', d / 2, -w / 2, w / 2], ['z', -w / 2, -d / 2, d / 2], ['z', w / 2, -d / 2, d / 2]]) {
      for (let u = u0 - off; u < u1; u += 0.5) {
        const a = Math.max(u0, u), b = Math.min(u1, u + 0.5); if (b - a < 0.08) continue;
        const [x, z] = ax === 'x' ? F((a + b) / 2, at) : F(at, (a + b) / 2), c = jit(COL.stone, 0.13, seed + r * 7, u * 3 + at);
        B.box(x, y, z, ax === 'x' ? b - a - 0.03 : 0.32, rh - 0.03, ax === 'x' ? 0.32 : b - a - 0.03, ry, c);
      }
    }
  }
  const [x, z] = F(0, 0); B.box(x, top - 0.04, z, w - 0.2, 0.08, d - 0.2, ry, COL.dark);
}
// log steps up a slope from a to b (world points): one where the ground climbs more than 0.3 m in a metre
function logSteps(B, g, a, b, seed) {
  const L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 1.5) return;
  const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, ry = Math.atan2(ux, uz);
  for (let t = 0.6; t < L - 0.6; t += 0.8) {
    const x = a.x + ux * t, z = a.z + uz * t, y = g(x, z), y2 = g(x + ux * 0.8, z + uz * 0.8);
    if (Math.abs(y2 - y) < 0.24) continue;
    B.box(x, y + 0.03, z, 1.1, 0.16, 0.22, ry, jit(COL.dark, 0.12, seed, t));
    for (const s of [-1, 1]) B.box(x + Math.cos(ry) * s * 0.6, y + 0.08, z - Math.sin(ry) * s * 0.6, 0.07, 0.3, 0.07, ry, COL.dark);
  }
}
function buildHut(B, P, g) {
  const D = DIM.hut, Lv = hutLevels(P, g), { F, fy } = Lv, ry = Lv.hry, seed = P.hut.x * 0.37 + P.hut.z;
  // stilts and floor
  for (const lx of [-D.w / 2 + 0.1, 0, D.w / 2 - 0.1]) for (const lz of [-D.d / 2 - D.porch + 0.1, -D.d / 2 + 0.1, D.d / 2 - 0.1]) {
    const [x, z] = F(lx, lz), gy = g(x, z) - 0.3; B.box(x, (gy + fy) / 2, z, 0.2, fy - gy, 0.2, ry, COL.dark);
  }
  { const [x, z] = F(0, 0); B.box(x, fy - 0.09, z, D.w + 0.2, 0.18, D.d + 0.2, ry, COL.dark); }
  for (let k = 0; k < 4; k++) { const [x, z] = F(0, -D.d / 2 - 0.15 - k * 0.3); B.box(x, fy - 0.05, z, D.w + 0.2, 0.1, 0.28, ry, jit(COL.deck, 0.1, seed, k)); }   // the porch boards
  // walls of boards: the door and a window at the front, a window in each end
  const y0 = fy, Wh = D.wall, dW = { u0: -0.45, u1: 0.45, y0: 0, y1: 1.85 }, wF = { u0: 0.85, u1: 1.45, y0: 0.95, y1: 1.55 }, wS = { u0: -0.35, u1: 0.35, y0: 0.95, y1: 1.55 };
  boardWall(B, F, ry, 'x', -D.d / 2, -D.w / 2, D.w / 2, y0, Wh, [dW, wF], COL.wood, seed);
  boardWall(B, F, ry, 'x', D.d / 2, -D.w / 2, D.w / 2, y0, Wh, [], COL.wood, seed + 1);
  boardWall(B, F, ry, 'z', -D.w / 2, -D.d / 2, D.d / 2, y0, Wh, [wS], COL.wood, seed + 2);
  boardWall(B, F, ry, 'z', D.w / 2, -D.d / 2, D.d / 2, y0, Wh, [wS], COL.wood, seed + 3);
  for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const [x, z] = F(lx * D.w / 2, lz * D.d / 2); B.box(x, y0 + Wh / 2, z, 0.18, Wh + 0.05, 0.18, ry, COL.dark); }
  for (const lz of [-D.d / 2, D.d / 2]) { const [x, z] = F(0, lz); B.box(x, y0 + Wh - 0.05, z, D.w + 0.1, 0.12, 0.14, ry, COL.dark); }
  opening(B, F, ry, 'x', -D.d / 2, -1, dW.u0, dW.u1, y0, y0 + dW.y1, 'door', seed);
  opening(B, F, ry, 'x', -D.d / 2, -1, wF.u0, wF.u1, y0 + wF.y0, y0 + wF.y1, 'win', seed + 4);
  opening(B, F, ry, 'z', -D.w / 2, -1, wS.u0, wS.u1, y0 + wS.y0, y0 + wS.y1, 'win', seed + 5);
  opening(B, F, ry, 'z', D.w / 2, 1, wS.u0, wS.u1, y0 + wS.y0, y0 + wS.y1, 'win', seed + 6);
  const R = gableRoof(B, F, ry, D.w, D.d, y0 + Wh, 1.25, COL.thatch, COL.thatchD, seed);
  // the porch: two posts and a rail each side, a bench by the door, a net hung on the end wall, a water butt, an oar
  for (const s of [-1, 1]) {
    const [x, z] = F(s * (D.w / 2 - 0.05), -D.d / 2 - D.porch + 0.08); B.box(x, fy + (R.eaveY - fy) / 2, z, 0.14, R.eaveY - fy + 0.1, 0.14, ry, COL.dark);
    const [rx, rz] = F(s * (D.w / 2 - 0.05), -D.d / 2 - D.porch / 2); B.box(rx, fy + 0.85, rz, 0.08, 0.08, D.porch, ry, COL.wood);
  }
  { const [x, z] = F(0, -D.d / 2 - D.porch + 0.08); B.box(x, R.eaveY - 0.04, z, D.w + 0.1, 0.1, 0.12, ry, COL.dark); }
  { const [x, z] = F(-1.2, -D.d / 2 - 0.3); B.box(x, fy + 0.42, z, 1.0, 0.07, 0.32, ry, COL.woodL); for (const u of [-1.6, -0.8]) { const [bx, bz] = F(u, -D.d / 2 - 0.3); B.box(bx, fy + 0.2, bz, 0.07, 0.4, 0.28, ry, COL.dark); } }
  { const [x, z] = F(D.w / 2 + 0.06, 0.3); B.box(x, fy + 1.0, z, 0.03, 1.1, 1.3, ry, new THREE.Color('#6d7a6a')); for (let k = 0; k < 4; k++) { const [fx2, fz2] = F(D.w / 2 + 0.08, -0.25 + k * 0.37); B.box(fx2, fy + 0.5, fz2, 0.06, 0.07, 0.07, ry, COL.basket); } }
  { const [x, z] = F(-D.w / 2 - 0.45, D.d / 2 - 0.35), gy = g(x, z); B.cyl(x, gy - 0.05, z, 0.32, 0.85, COL.dark, 8, COL.soot); B.cyl(x, gy + 0.2, z, 0.34, 0.06, COL.iron); B.cyl(x, gy + 0.6, z, 0.34, 0.06, COL.iron); }
  { const [x, z] = F(D.w / 2 + 0.2, -D.d / 2 + 0.25); B.box(x, fy + 1.0, z, 0.06, 2.3, 0.12, ry, COL.woodL, 0.12); }
  // a stovepipe through the back slope
  { const [x, z] = F(1.0, D.d / 4 + 0.2); B.cyl(x, y0 + Wh - 0.2, z, 0.1, R.ridge - y0 - Wh + 0.5, COL.iron); B.cyl(x, R.ridge + 0.28, z, 0.15, 0.06, COL.soot); }
  // steps down from the porch, the ground in front of them
  for (let i = 0; i < Lv.n; i++) {
    const top = fy - Lv.rise * (i + 1), lz = Lv.front - 0.15 - 0.3 * i, [x, z] = F(0, lz), bot = Math.min(Lv.gF, g(x, z)) - 0.1;
    if (top - bot < 0.03) continue;
    B.box(x, (top + bot) / 2, z, 1.1, top - bot, 0.3, ry, jit(COL.deck, 0.1, seed + 11, i));
  }
}
// the site's own colours (outpostStyle), for what is drawn outside buildOutpostGeometry
const siteStyle = (P) => (typeof outpostStyle === 'function' ? outpostStyle(P) : COL);
// ---- the shared small parts of the stall, store, smokehouse and beacon (local frame: +x right, -z the front, F as frameOf gives it)
const opAt = (F, lx, y, lz) => { const [x, z] = F(lx, lz); return [x, y, z]; };
const opMix = (a, b, t) => a.clone().lerp(b, t);
/** A flat face seen from one side: world points, anticlockwise from where it is seen. */
function opFace(B, pts, col) {
  const base = B.p.length / 3;
  for (const q of pts) { B.p.push(q[0], q[1], q[2]); B.c.push(col.r, col.g, col.b); }
  for (let k = 1; k + 1 < pts.length; k++) B.i.push(base, base + k, base + k + 1);
}
const opBoth = (B, pts, col) => { opFace(B, pts, col); opFace(B, [...pts].reverse(), col); };
/** A slab standing out of a wall: the outline [[u, y], ...] (any order round) in the wall's plane, from v0 (its back, left out) to v1 (its face).
 *  ax 'x': the wall runs along local x and faces out along z; 'z': along z, facing along x. out: +1 or -1, the way it faces.
 *  foot false: the edge from the first corner to the second (its underside, never seen) is left open. */
function opSlab(B, F, ax, out, v0, v1, poly, col, side = col, foot = true) {
  let A = 0; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length]; A += a[0] * b[1] - b[0] * a[1]; }
  const P = (A > 0) === (ax === 'x' ? out > 0 : out < 0) ? poly : [...poly].reverse();   // anticlockwise from outside
  const at = (q, v) => (ax === 'x' ? opAt(F, q[0], q[1], v) : opAt(F, v, q[1], q[0]));
  opFace(B, P.map((q) => at(q, v1)), col);
  for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length]; if (!foot && (a === poly[0] || a === poly[1]) && (b === poly[0] || b === poly[1])) continue; opFace(B, [at(b, v1), at(a, v1), at(a, v0), at(b, v0)], side); }
}
/** A turned piece round the upright through (x, z): rings [[radius, y, colour], ...] from the bottom up, n sides, open below. */
function opTurn(B, x, z, rings, n = 8, ry = 0) {
  const P = (r, y, k) => { const a = ry + (k + 0.5) / n * TAU; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; };
  for (let j = 0; j + 1 < rings.length; j++) {
    const [r0, y0] = rings[j], [r1, y1, c] = rings[j + 1];
    for (let k = 0; k < n; k++) opFace(B, r1 < 1e-3 ? [P(r0, y0, k), P(r0, y0, k + 1), P(0, y1, k)] : r0 < 1e-3 ? [P(0, y0, k), P(r1, y1, k + 1), P(r1, y1, k)] : [P(r0, y0, k), P(r0, y0, k + 1), P(r1, y1, k + 1), P(r1, y1, k)], c);
  }
  const [rt, yt, ct] = rings[rings.length - 1]; if (rt > 1e-3) opFace(B, Array.from({ length: n }, (_, k) => P(rt, yt, k)), ct);
}
/** A pole, spar or rope from a to b (world points), radius r (r2 at b), n sides; end: the colour of its cut ends (none: left
 *  open); both false: only the end at b is seen. */
function opPole(B, a, b, r, n, col, end = null, r2 = r, both = true) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u);
  const P = (q, rr, k) => { const t = (k + 0.5) / n * TAU, c = Math.cos(t) * rr, s = Math.sin(t) * rr; return [q[0] + u.x * c + v.x * s, q[1] + u.y * c + v.y * s, q[2] + u.z * c + v.z * s]; };
  for (let k = 0; k < n; k++) opFace(B, [P(a, r, k), P(a, r, k + 1), P(b, r2, k + 1), P(b, r2, k)], col);
  if (end) { opFace(B, Array.from({ length: n }, (_, k) => P(b, r2, k)), end); if (both) opFace(B, Array.from({ length: n }, (_, k) => P(a, r, n - 1 - k)), end); }
}
/** A fish: a plump lozenge and a tail. c the middle, dir the way its head points (world unit vector), up its back. */
function opFish(B, c, dir, up, L, col, colB) {
  const D = new THREE.Vector3(...dir).normalize(), U = new THREE.Vector3(...up).normalize(), S = D.clone().cross(U).normalize(); U.copy(S).cross(D);
  const P = (d, u, s) => [c[0] + D.x * d + U.x * u + S.x * s, c[1] + D.y * d + U.y * u + S.y * s, c[2] + D.z * d + U.z * u + S.z * s];
  const h = L * 0.17, t = L * 0.09, nose = P(L * 0.5, 0, 0), root = P(-L * 0.36, 0, 0), T = P(L * 0.16, h, 0), Bt = P(L * 0.16, -h, 0), Lf = P(L * 0.16, 0, -t), Rt = P(L * 0.16, 0, t);
  for (const [a, b, q] of [[T, Rt, colB], [Rt, Bt, col], [Bt, Lf, col], [Lf, T, colB]]) { opFace(B, [nose, a, b], q); opFace(B, [root, b, a], q); }
  B.tri(P(-L * 0.24, 0, 0), P(-L * 0.54, h * 1.15, 0), P(-L * 0.54, -h * 1.15, 0), colB);
}
/** A barrel, bellied, with two iron hoops. y the ground under it. */
function opBarrel(B, x, y, z, r, h, col, top, iron, n = 7) {
  opTurn(B, x, z, [[r * 0.84, y, col], [r * 1.02, y + h * 0.2, col], [r * 1.05, y + h * 0.29, iron], [r * 1.05, y + h * 0.7, col], [r * 1.02, y + h * 0.79, iron], [r * 0.84, y + h, col]], n);
  { const c = [x, y + h + 0.012, z], a = (k) => (k + 0.5) / n * TAU; opFace(B, Array.from({ length: n }, (_, k) => [c[0] + Math.sin(a(k)) * r * 0.72, c[1], c[2] + Math.cos(a(k)) * r * 0.72]), top); }
}
function opBasket(B, x, y, z, r, h, st, seed) {
  opTurn(B, x, z, [[r * 0.72, y, st.basket], [r, y + h * 0.75, st.basket], [r * 1.08, y + h, st.rope], [r * 0.9, y + h, opMix(st.basket, st.dark, 0.55)]], 7, hh(seed, 1));
}
/** A crate: a box with a lip of darker battens. y its foot. */
function opCrate(B, x, y, z, w, h, d, ry, st, seed) {
  B.box(x, y + h / 2, z, w, h, d, ry, jit(st.woodL, 0.12, seed, w * 7 + h));
  B.box(x, y + h - 0.035, z, w + 0.05, 0.1, d + 0.05, ry, jit(st.wood, 0.1, seed, h * 9));
}
/** A lantern hanging from (x, y, z) (the ring it hangs by): a peaked iron cap, a pane each side, a base. Its panes are st.glass, so
 *  buildOutpostLights finds and lights them. About 0.42 m high at s = 1. */
function opLantern(B, x, y, z, ry, st, s = 1) {
  B.box(x, y - 0.03 * s, z, 0.03, 0.1 * s, 0.03, ry, st.iron);
  opTurn(B, x, z, [[0.02, y - 0.14 * s, st.iron], [0.15 * s, y - 0.17 * s, st.iron], [0.035 * s, y - 0.06 * s, st.iron]], 4, ry);
  B.box(x, y - 0.27 * s, z, 0.17 * s, 0.22 * s, 0.17 * s, ry, st.glass);
  B.box(x, y - 0.4 * s, z, 0.22 * s, 0.05 * s, 0.22 * s, ry, st.iron);
}
/** A wall of upright boards with battens over the joints, seen from outside only: along local x (ax 'x') or z at `at`, facing out (+-1),
 *  from y0 (a height or a function of u) to top (the same). holes: [{ u0, u1, y0, y1 }] in world heights. */
function opBoards(B, F, ax, at, out, u0, u1, y0, top, holes, col, bat, seed, bw = 0.32) {
  const f = (h, u) => (typeof h === 'function' ? h(u) : h), cuts = [u0, u1, ...holes.flatMap((h) => [h.u0, h.u1])].sort((a, b) => a - b), us = [];
  for (let k = 0; k + 1 < cuts.length; k++) { const n = Math.max(1, Math.round((cuts[k + 1] - cuts[k]) / bw)); for (let j = 0; j < n; j++) us.push(cuts[k] + (cuts[k + 1] - cuts[k]) * j / n); }
  us.push(u1);
  const at3 = (u, y, v) => (ax === 'x' ? opAt(F, u, y, at + out * v) : opAt(F, at + out * v, y, u)), ccw = ax === 'x' ? out > 0 : out < 0;
  const quad = (a, b, ya, yb, ta, tb, v, c) => { const q = [at3(a, ya, v), at3(b, yb, v), at3(b, tb, v), at3(a, ta, v)]; opFace(B, ccw ? q : q.reverse(), c); };
  const mid = typeof top === 'function' && top.peak != null ? top.peak : null;   // a gable: split the board under the ridge so its top is true
  for (let k = 0; k + 1 < us.length; k++) {
    const a = us[k], b = us[k + 1], m = (a + b) / 2, h = holes.find((q) => m > q.u0 && m < q.u1), c = jit(col, 0.1, seed, k);
    const cols = mid != null && a < mid - 0.01 && b > mid + 0.01 ? [[a, mid], [mid, b]] : [[a, b]];
    for (const [p, q] of cols) {
      if (h) { if (h.y0 - f(y0, m) > 0.03) quad(p, q, f(y0, p), f(y0, q), h.y0, h.y0, 0, c); if (f(top, m) - h.y1 > 0.03) quad(p, q, h.y1, h.y1, f(top, p), f(top, q), 0, c); } else quad(p, q, f(y0, p), f(y0, q), f(top, p), f(top, q), 0, c);
    }
    if (k > 0 && !holes.some((q) => a > q.u0 - 0.02 && a < q.u1 + 0.02)) {
      const w = 0.035, t0 = f(y0, a), t1 = f(top, a) - 0.03, q = [[a - w, t0], [a + w, t0], [a + w, t1], [a - w, t1]];
      const e = (i, v) => at3(q[i][0], q[i][1], v), S = [[e(0, 0.035), e(1, 0.035), e(2, 0.035), e(3, 0.035)], [e(1, 0.035), e(1, 0), e(2, 0), e(2, 0.035)], [e(0, 0), e(0, 0.035), e(3, 0.035), e(3, 0)]];
      for (const s of S) opFace(B, ccw ? s : s.reverse(), bat);
    }
  }
}
/** A pitched roof in overlapping courses, its ridge along local x: hx half its length with the overhang, hd half the span at the walls,
 *  rise from the wall tops to the ridge, over the eaves' overhang. Each course is broken into pieces of their own shade. */
function opRoof(B, F, { hx, hd, wallTop, rise, over, courses = 5, pieces = 4, col, edge, under, seed, t = 0.07, gap = 0 }) {
  const slope = rise / hd, run = hd + over, ridge = wallTop + rise, yAt = (v) => ridge - Math.abs(v) * slope, P = (u, y, v) => opAt(F, u, y, v);
  for (const s of [-1, 1]) {
    const q = [P(-hx + 0.03, yAt(run) - 0.01, s * run), P(hx - 0.03, yAt(run) - 0.01, s * run), P(hx - 0.03, ridge - 0.01, 0), P(-hx + 0.03, ridge - 0.01, 0)];
    opFace(B, s < 0 ? q : q.reverse(), under);   // the soffit, seen from below
    { const r = [P(-hx + 0.03, yAt(run) + 0.01, s * run), P(hx - 0.03, yAt(run) + 0.01, s * run), P(hx - 0.03, ridge + 0.01, 0), P(-hx + 0.03, ridge + 0.01, 0)]; opFace(B, s > 0 ? r : r.reverse(), edge); }   // dark behind the joints
    for (let k = 0; k < courses; k++) {
      const v0 = run - (run - gap) * k / courses, v1 = run - (run - gap) * (k + 1) / courses, off = (k & 1) * 0.5;
      for (let j = 0; j < pieces + (k & 1); j++) {
        const a = Math.max(-hx, -hx + 2 * hx * (j - off) / pieces), b = Math.min(hx, -hx + 2 * hx * (j + 1 - off) / pieces), c = jit(col, 0.1, seed + s * 3, k * 9 + j), dv = (hh(seed + j, k + s) - 0.5) * 0.05;
        const vu = v1 > gap + 0.05 ? v1 - 0.07 : v1;   // its head runs on under the course above, its foot stands proud of the one below
        const y0 = yAt(v0 + dv), y1 = yAt(vu), lo = 2 * t, hi = t * 0.6;
        const e = [P(a, y0 + lo, s * (v0 + dv)), P(b, y0 + lo, s * (v0 + dv)), P(b, y1 + hi, s * vu), P(a, y1 + hi, s * vu), P(a, y0, s * (v0 + dv)), P(b, y0, s * (v0 + dv))];
        const face = (i, cc) => opFace(B, s > 0 ? i.map((n) => e[n]) : i.map((n) => e[n]).reverse(), cc);
        face([0, 1, 2, 3], c); face([4, 5, 1, 0], edge);
        if (a < -hx + 0.01) opFace(B, s > 0 ? [e[4], e[0], e[3]] : [e[3], e[0], e[4]], edge);
        if (b > hx - 0.01) opFace(B, s > 0 ? [e[5], e[2], e[1]] : [e[1], e[2], e[5]], edge);
      }
    }
  }
  return { ridge, eaveY: yAt(run), run, yAt };
}
/** The ridge cap and the barge boards of an opRoof. */
function opTrim(B, F, R, hx, t, col) {
  const v = 0.16, yl = R.yAt(v) + 1.5 * t, yh = R.ridge + 2 * t, u = hx + 0.03;
  for (const s of [-1, 1]) { const q = [opAt(F, -u, yl, s * v), opAt(F, u, yl, s * v), opAt(F, u, yh, 0), opAt(F, -u, yh, 0)]; opFace(B, s > 0 ? q : q.reverse(), col); }
  for (const e of [-1, 1]) {
    const q = [[-v, yl], [0, yh], [v, yl], [0, R.ridge - 0.02]].map(([z, y]) => opAt(F, e * u, y, z)); opFace(B, e > 0 ? q : q.reverse(), col);
    for (const s of [-1, 1]) { const v0 = s * (R.run + 0.01), y0 = R.yAt(R.run); opSlab(B, F, 'z', e, e * (hx - 0.05), e * (hx + 0.035), [[v0, y0 - 0.05], [v0, y0 + 0.07], [0, R.ridge + 0.06], [0, R.ridge - 0.13]], col); }
  }
}
/** The inside of an opening seen from in front: back, floor, ceiling and cheeks, facing in. v0 the front, v1 the back (local z). */
function opNook(B, at, u0, u1, y0, y1, v0, v1, col, floor = col) {
  const p = (u, y, v) => at(u, y, v);
  opFace(B, [p(u1, y0, v1), p(u0, y0, v1), p(u0, y1, v1), p(u1, y1, v1)], col);
  opFace(B, [p(u0, y0, v1), p(u1, y0, v1), p(u1, y0, v0), p(u0, y0, v0)], floor); opFace(B, [p(u0, y1, v0), p(u1, y1, v0), p(u1, y1, v1), p(u0, y1, v1)], col);
  opFace(B, [p(u1, y0, v0), p(u1, y0, v1), p(u1, y1, v1), p(u1, y1, v0)], col); opFace(B, [p(u0, y0, v1), p(u0, y0, v0), p(u0, y1, v0), p(u0, y1, v1)], col);
}
/** Dressed stones round a footprint from the ground up to top: a dark core, and stones standing out of it in rows; nothing under the
 *  ground is built. holes: [{ ax, at, u0, u1, y0, y1 }] a gap in a side (the mouth of the fire). taper: how far it draws in per metre. */
function opStones(B, F, g, hw, hd, lo, top, st, seed, o = {}) {
  const rh = o.rh ?? 0.37, rows = Math.max(1, Math.round((top - lo) / rh)), h = (top - lo) / rows, core = opMix(st.stoneD, st.soot, 0.45), k0 = 0.05;
  for (const [ax, out, half, along] of [['x', -1, hd, hw], ['x', 1, hd, hw], ['z', -1, hw, hd], ['z', 1, hw, hd]]) {
    const at = out * half, G = (u) => { const [x, z] = ax === 'x' ? F(u, at) : F(at, u); return g(x, z); }, hole = (o.holes || []).find((q) => q.ax === ax && q.out === out);
    for (const [a, b, y0, y1] of hole ? [[-along, hole.u0, lo, top], [hole.u1, along, lo, top], [hole.u0, hole.u1, lo, hole.y0], [hole.u0, hole.u1, hole.y1, top]] : [[-along, along, lo, top]]) {
      if (y1 - y0 < 0.02) continue;
      const q = [[a, y0], [b, y0], [b, y1], [a, y1]].map(([u, y]) => (ax === 'x' ? opAt(F, u, y, at) : opAt(F, at, y, u))); opFace(B, (ax === 'x' ? out > 0 : out < 0) ? q : q.reverse(), core);
    }
    for (let r = 0; r < rows; r++) {
      const y0 = lo + h * r + 0.012, y1 = lo + h * (r + 1) - 0.012; let u = -along - k0, j = 0;
      while (u < along + k0 - 0.01) {
        let e = u + 0.52 + 0.44 * hh(seed + r * 3.1 + out, j * 1.7 + half * 5 + (ax === 'x' ? 0 : 9)); if (along + k0 - e < 0.3) e = along + k0;
        const a = u + (u > -along ? 0.012 : 0), b = e - (e < along ? 0.012 : 0), m = (a + b) / 2; u = e; j++;
        if (y1 < Math.min(G(a), G(b), G(m)) - 0.02) continue;
        const c = jit(hh(seed + j, r + half) < 0.22 ? st.stoneD : st.stone, 0.12, seed + r * 7, j * 3 + out), d = k0 + 0.03 * hh(seed + j * 2, r * 5), sag = 0.02 * (hh(seed + j, r + 40) - 0.5);
        const cut = hole && y0 < hole.y1 - 0.02 && y1 > hole.y0 + 0.02 ? [[a, Math.min(b, hole.u0)], [Math.max(a, hole.u1), b]] : [[a, b]];
        for (const [p, q] of cut) if (q - p > 0.05) opSlab(B, F, ax, out, at, at + out * (p < -along || q > along ? k0 : d), [[p, y0], [q, y0 + sag], [q, y1], [p, y1 + sag]], c, c, false);
      }
    }
  }
  if (o.lid !== false) B.box(...opAt(F, 0, top - 0.035, 0), 2 * hw + 0.02, 0.07, 2 * hd + 0.02, o.ry, st.dark);
}
/** The lowest and highest ground under a footprint, and at its foot in front. */
function opLevels(Q, F, g, hw, hd) {
  let lo = Infinity, hi = -Infinity; for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const [x, z] = F(u * hw, v * hd), y = g(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const f = (lz) => { const [x, z] = F(0, lz); return g(x, z); };
  return { lo, hi, f };
}
/** Steps of stone from a floor at fy down to the ground in front of a doorway at local lz = front: how many, each 0.28 m deep. */
function opSteps(L, fy, front) { let n = 0; while (n < 6 && fy - 0.24 * (n + 1) > L.f(front - 0.28 * n - 0.14) + 0.03) n++; return n; }
function opStepBlocks(B, F, L, fy, front, n, w, ry, st, seed) {
  for (let i = 0; i < n; i++) { const top = fy - 0.24 * (i + 1), lz = front - 0.28 * i - 0.14, bot = Math.min(L.f(lz), L.f(lz - 0.14), top - 0.1) - 0.12; for (const s of [-1, 1]) B.box(...opAt(F, s * w / 4 + (hh(seed, i) - 0.5) * 0.1, (top + bot) / 2, lz), w / 2 - 0.02, top - bot, 0.3, ry, jit(st.stone, 0.12, seed, i * 2 + s)); }
}
// the floor and steps of the stall, store and smokehouse: the meshes, the colliders and the far version all read these
const stallAt = (Q, ry, g) => { const F = frameOf(Q, ry), L = opLevels(Q, F, g, 1.2, 0.5), fr = (g(...F(-1, -1.1)) + g(...F(1, -1.1))) / 2 - Q.y; return { F, L, gy: Q.y + clamp(fr * 0.55, -0.42, 0.12) }; };
const storeAt = (Q, ry, g) => { const D = DIM.store, F = frameOf(Q, ry), L = opLevels(Q, F, g, D.w / 2, D.d / 2), fy = L.hi + 0.14, front = -D.d / 2 - 0.08; return { F, L, fy, front, n: opSteps(L, fy, front) }; };
const smokeAt = (Q, ry, g) => { const D = DIM.smoke, F = frameOf(Q, ry), L = opLevels(Q, F, g, D.w / 2, D.d / 2); return { F, L, fy: L.hi + 0.08 }; };
const BRASS = new THREE.Color('#c0913c'), ICE = new THREE.Color('#dbe8ea'), EMBER = new THREE.Color('#8a3a20'), SMOKED = new THREE.Color('#a8662f'), SMOKED2 = new THREE.Color('#7d4526'), GILT = new THREE.Color('#c9a24a');
// The stall: a boarded counter whose front is an iced tray tipped towards the buyer, the catch laid on it, a sagging striped awning on
// four posts with a cut-out fish over it, the scale hanging from its front pole and a lantern beside it.
function buildStall(B, Q, ry, g, st = B.S || COL) {
  const { F, gy } = stallAt(Q, ry, g), seed = Q.x * 0.71 + Q.z, at = (u, y, v) => opAt(F, u, gy + y, v), box = (u, y, v, w, h, d, col, r = 0, tilt = 0) => B.box(...at(u, y, v), w, h, d, ry + r, col, tilt);
  const cH = 0.98, foot = (u, v) => { const [x, z] = F(u, v); return Math.min(g(x, z), gy) - 0.12; }, W2 = 1.22;
  // the counter: boards down to the ground in front and at the ends, a rail and a foot board, a plank top, the tray
  opBoards(B, F, 'x', -0.42, -1, -W2, W2, (u) => foot(u, -0.42), gy + 0.72, [], st.woodL, st.wood, seed, 0.31);
  opBoards(B, F, 'x', 0.42, 1, -W2, W2, (u) => foot(u, 0.42), gy + cH - 0.05, [], st.wood, st.dark, seed + 5, 0.41);
  for (const s of [-1, 1]) opBoards(B, F, 'z', s * W2, s, -0.42, 0.42, (v) => foot(s * W2, v), gy + 0.72, [], st.woodL, st.wood, seed + s, 0.28);
  for (const s of [-1, 1]) opSlab(B, F, 'z', s, s * (W2 - 0.05), s * W2, [[-0.42, gy + 0.72], [0.42, gy + 0.72], [0.42, gy + cH], [0.02, gy + cH]], st.wood);
  for (let k = 0; k < 2; k++) box(0, cH, 0.12 + k * 0.27, 2.62, 0.07, 0.26, jit(st.woodL, 0.08, seed, k + 30));
  { const tl = Math.atan2(0.27, 0.46); box(0, 0.84, -0.24, 2.5, 0.06, 0.6, st.dark, 0, -tl); box(0, 0.875, -0.235, 2.36, 0.06, 0.5, ICE, 0, -tl); box(0, 0.72, -0.5, 2.56, 0.13, 0.05, st.stripe); }
  // the catch on the ice, a basket of shellfish and a cutting board with a knife on the top
  const tilt = (v) => 0.93 + (v + 0.235) * 0.587;
  for (let k = 0; k < 8; k++) {
    const u = -1.03 + k * 0.29, big = hh(seed, k + 4), v = -0.235 + (hh(k, seed) - 0.5) * 0.06, r = (hh(seed + 3, k) - 0.5) * 0.35, c = Math.cos(ry), s = Math.sin(ry), lx = Math.sin(r), lz = -Math.cos(r);
    opFish(B, at(u, tilt(v) + 0.006, v), [lx * c + lz * s, -0.5 * Math.cos(r), -lx * s + lz * c], [c, 0, -s], 0.42 + big * 0.12, k % 3 === 2 ? opMix(st.fish, st.stripe, 0.3) : st.fish, k % 3 === 2 ? st.stripe : st.fishB);
  }
  opBasket(B, ...at(0.86, cH + 0.035, 0.24), 0.2, 0.2, st, seed); for (let k = 0; k < 3; k++) { const a = k * 2.1; opTurn(B, ...[0, 2].map((i) => at(0.86 + Math.sin(a) * 0.09, 0, 0.24 + Math.cos(a) * 0.09)[i]), [[0.085, gy + cH + 0.18, EMBER], [0.0001, gy + cH + 0.29, EMBER]], 5, a); }
  box(-0.75, cH + 0.05, 0.24, 0.52, 0.03, 0.28, st.wood, 0.12); opFish(B, at(-0.78, cH + 0.1, 0.24), [Math.cos(ry), 0, -Math.sin(ry)], [Math.sin(ry), 0.3, Math.cos(ry)], 0.4, st.fish, st.fishB); box(-0.45, cH + 0.075, 0.26, 0.03, 0.02, 0.24, st.iron, 0.5);
  // four posts from the ground, roped at their heads, and the poles the awning is laced to
  const fH = 2.2, bH = 2.66, vF = -0.72, vB = 0.92, pu = 1.3;
  for (const s of [-1, 1]) for (const [v, h] of [[vF, fH], [vB, bH]]) {
    const [x, z] = F(s * pu, v), y = Math.min(g(x, z), gy) - 0.25; opPole(B, [x, y, z], [x, gy + h + 0.06, z], 0.075, 5, st.dark, st.woodL, 0.06, false);
    opTurn(B, x, z, [[0.085, gy + h - 0.2, st.rope], [0.095, gy + h - 0.06, st.rope]], 5);
  }
  for (const s of [-1, 1]) opPole(B, at(s * pu, 1.62, vB), at(s * pu, 2.3, -0.02), 0.04, 4, st.dark);   // a brace each side
  opPole(B, at(-pu - 0.22, fH, vF), at(pu + 0.22, fH, vF), 0.045, 5, st.wood, st.woodL); opPole(B, at(-pu - 0.22, bH, vB), at(pu + 0.22, bH, vB), 0.045, 5, st.wood, st.woodL);
  // the awning: nine stripes of cloth hanging in a shallow curve between the poles, their front ends in points
  const N = 9, aw = (f) => [vB + 0.1 + (vF - 0.32 - vB - 0.1) * f, bH + 0.07 + (fH - 0.1 - bH) * f - 0.15 * Math.sin(Math.PI * Math.min(1, f * 1.15))], uA = (k) => -1.5 + 3.0 * k / N;
  for (let k = 0; k < N; k++) {
    const a = uA(k), b = uA(k + 1), c = jit(k & 1 ? st.stripe : st.cloth, 0.05, seed, k), cu = opMix(c, st.dark, 0.35);
    for (let j = 0; j < 3; j++) { const [v0, y0] = aw(j / 3), [v1, y1] = aw((j + 1) / 3); const q = [at(a, y1, v1), at(a, y0, v0), at(b, y0, v0), at(b, y1, v1)]; opFace(B, [...q].reverse(), c); opFace(B, q.map((p) => [p[0], p[1] - 0.012, p[2]]), cu); }
    const [v1, y1] = aw(1); opBoth(B, [at(a, y1, v1), at(a, y1 - 0.15, v1 - 0.02), at((a + b) / 2, y1 - 0.25, v1 - 0.03), at(b, y1 - 0.15, v1 - 0.02), at(b, y1, v1)], c);
  }
  // the cut-out fish over the front pole, painted, on two short stays
  { const v = vF - 0.02, y = fH + 0.52, fish = [[-0.62, 0], [-0.4, 0.17], [-0.05, 0.24], [0.28, 0.13], [0.42, 0.04], [0.68, 0.22], [0.62, 0], [0.68, -0.22], [0.42, -0.04], [0.28, -0.12], [-0.05, -0.2], [-0.4, -0.14]];
    const part = (ids, col, w = 0.035) => { for (const o of [-1, 1]) opSlab(B, F, 'x', o, v, v + o * w, ids.map((i) => [fish[i][0], gy + y + fish[i][1]]), col); };
    part([0, 1, 11], st.cloth); part([1, 2, 3, 4, 9, 10, 11], st.stripe); part([4, 5, 6, 7, 9], opMix(st.stripe, st.dark, 0.35));
    for (const o of [-1, 1]) opSlab(B, F, 'x', o, v + o * 0.03, v + o * 0.045, [[-0.44, gy + y + 0.03], [-0.39, gy + y + 0.03], [-0.39, gy + y + 0.08], [-0.44, gy + y + 0.08]], st.soot);
    for (const u of [-0.25, 0.22]) opPole(B, at(u, fH, vF), at(u, y - 0.08, v), 0.025, 4, st.iron); }
  // the scale: a brass beam on a chain from the front pole, a pan on each end, over the tray
  { const u = 0.62, v = vF, y = fH - 0.42, tip = 0.03, arm = 0.24;
    opPole(B, at(u, fH, v), at(u, y, v), 0.012, 3, st.iron); opPole(B, at(u - arm, y + tip, v), at(u + arm, y - tip, v), 0.018, 4, BRASS, BRASS);
    for (const s of [-1, 1]) { const px = u + s * arm, py = y - s * tip, pan = py - 0.3, [cx, , cz] = at(px, 0, v); for (const a of [0.5, 2.6, 4.7]) opPole(B, at(px, py, v), [cx + Math.sin(a) * 0.1, gy + pan + 0.02, cz + Math.cos(a) * 0.1], 0.006, 3, st.iron); opTurn(B, cx, cz, [[0.0001, gy + pan - 0.025, BRASS], [0.12, gy + pan + 0.02, BRASS], [0.0001, gy + pan, BRASS]], 6); } }
  { const [x, y, z] = at(-0.62, fH - 0.02, vF); opLantern(B, x, y, z, ry, st, 1.05); }
  // fish hung to dry along the back pole, a stool behind, crates and a barrel at the ends
  for (let k = 0; k < 3; k++) { const u = 0.2 + k * 0.3, [x, y, z] = at(u, bH - 0.03, vB); opPole(B, [x, y, z], [x, y - 0.14, z], 0.008, 3, st.rope); opFish(B, [x, y - 0.33, z], [0, -1, 0], [Math.cos(ry), 0, -Math.sin(ry)], 0.4, k & 1 ? SMOKED : st.fish, k & 1 ? SMOKED2 : st.fishB); }
  const gr = (u, v) => { const [x, z] = F(u, v); return [x, g(x, z) - 0.04, z]; };
  opCrate(B, ...gr(1.72, -0.22), 0.6, 0.46, 0.5, ry + 0.12, st, seed); { const [x, y, z] = gr(1.72, -0.22); opCrate(B, x, y + 0.45, z, 0.54, 0.4, 0.46, ry - 0.1, st, seed + 1); }
  { const [x, y, z] = gr(-1.72, 0.1); opBarrel(B, x, y, z, 0.28, 0.78, st.wood, ICE, st.iron); for (const [dx, dz, a] of [[-0.06, 0.05, 0.4], [0.08, -0.04, -0.5], [0, -0.1, 0.1]]) opFish(B, [x + dx, y + 0.84, z + dz], [Math.sin(a) * 0.4, 0.9, Math.cos(a) * 0.4], [Math.cos(a), 0, -Math.sin(a)], 0.34, st.fish, st.fishB); }
}
// The store: a small tarred warehouse, its gable to the sea, a hoist beam and tackle over the loft door; one leaf of the double door
// stands folded back on the crates inside.
function buildStore(B, Q, ry, g, st = B.S || COL) {
  const D = DIM.store, { F, L, fy, front, n } = storeAt(Q, ry, g), seed = Q.x * 0.53 + Q.z, w = D.w / 2, d = D.d / 2, at = (u, y, v) => opAt(F, u, fy + y, v), box = (u, y, v, W, H, Dp, col, r = 0, t = 0) => B.box(...at(u, y, v), W, H, Dp, ry + r, col, t);
  opStones(B, F, g, w, d, L.lo - 0.12, fy, st, seed, { ry });
  const Wh = 1.72, rise = 1.12, over = 0.24, dh = 1.52, dx = 0.58, slope = rise / w, gab = (k) => Object.assign((u) => fy + Wh + rise - Math.abs(u) * slope - k, { peak: 0 });
  // walls: tarred boards with paler battens, the gable ends boarded up to the ridge, the doorway and the loft door left open in front
  const tar = opMix(st.tar, st.dark, 0.25), bat = opMix(st.tar, st.dark, 0.7);
  opBoards(B, F, 'x', -d, -1, -w, w, fy, gab(0.02), [{ u0: -dx, u1: dx, y0: fy, y1: fy + dh }, { u0: -0.3, u1: 0.3, y0: fy + Wh + 0.02, y1: fy + Wh + 0.55 }], tar, bat, seed);
  opBoards(B, F, 'x', d, 1, -w, w, fy, gab(0.02), [], tar, bat, seed + 1, 0.52);
  for (const s of [-1, 1]) opBoards(B, F, 'z', s * w, s, -d, d, fy, fy + Wh, [], tar, bat, seed + 2 + s, 0.37);
  for (const u of [-1, 1]) for (const v of [-1, 1]) box(u * w, (Wh - 0.09) / 2, v * d, 0.14, Wh - 0.09, 0.14, st.wood);
  // the doorway: a pale frame, the dark inside with crates and a barrel in it, the left leaf shut, the right one folded back
  opNook(B, at, -w + 0.08, w - 0.08, 0.012, Wh, -d + 0.005, 0.1, st.soot, opMix(st.deck, st.soot, 0.55));
  for (const s of [-1, 1]) box(s * (dx + 0.05), dh / 2, -d - 0.04, 0.11, dh, 0.14, st.woodL);
  box(0, dh + 0.06, -d - 0.05, 2 * dx + 0.34, 0.13, 0.17, st.woodL);
  { const [x, y, z] = at(0.3, 0.02, -0.55); opCrate(B, x, y, z, 0.5, 0.42, 0.44, ry + 0.1, st, seed + 3); opCrate(B, x, y + 0.42, z, 0.44, 0.36, 0.4, ry - 0.16, st, seed + 4); B.box(x, y + 0.95, z, 0.36, 0.3, 0.3, ry + 0.3, st.cloth); }
  const leaf = (u0, u1, v) => { const m = (u0 + u1) / 2; for (let k = 0; k < 2; k++) box(u0 + (u1 - u0) * (k + 0.5) / 2, dh / 2, v, (u1 - u0) / 2 - 0.012, dh - 0.04, 0.05, jit(st.stripe, 0.1, seed, k + u0)); for (const y of [0.25, dh - 0.28]) box(m, y, v - 0.035, u1 - u0 - 0.04, 0.1, 0.03, st.iron); const s = Math.sign(m); opSlab(B, F, 'x', -1, v - 0.02, v - 0.045, [[m - s * 0.2, fy + 0.3], [m - s * 0.1, fy + 0.3], [m + s * 0.2, fy + dh - 0.33], [m + s * 0.1, fy + dh - 0.33]], st.woodL); };
  leaf(-dx, -0.01, -d - 0.02); leaf(dx + 0.12, dx * 2 + 0.1, -d - 0.12);
  // the loft door, shut, under the hoist: a beam out of the gable, its tackle, and the fall made fast on the wall
  { const y = Wh + 0.285; for (const s of [-1, 1]) box(s * 0.15, y, -d - 0.005, 0.285, 0.5, 0.05, jit(st.stripe, 0.1, seed, s + 9)); box(0, y - 0.29, -d - 0.04, 0.74, 0.07, 0.12, st.woodL); box(0, y + 0.29, -d - 0.04, 0.74, 0.07, 0.12, st.woodL); box(0, y, -d - 0.035, 0.05, 0.12, 0.05, st.iron); }
  const hb = Wh + rise - 0.2; opPole(B, at(0, hb, -d + 0.05), at(0, hb + 0.03, -d - 0.92), 0.065, 4, st.woodL, st.wood); opPole(B, at(0, hb - 0.34, -d), at(0, hb - 0.03, -d - 0.42), 0.035, 4, st.dark);
  { const [x, y, z] = at(0, hb - 0.03, -d - 0.78); opPole(B, [x, y, z], [x, y - 0.12, z], 0.012, 3, st.iron); B.box(x, y - 0.2, z, 0.09, 0.17, 0.12, ry, st.dark); for (const s of [-0.035, 0.035]) { const [px, pz] = F(s, -d - 0.78); opPole(B, [px, y - 0.26, pz], [px, y - 0.62, pz], 0.012, 3, st.rope); } B.box(x, y - 0.68, z, 0.1, 0.14, 0.1, ry, st.dark); opPole(B, [x, y - 0.74, z], [x, y - 0.86, z], 0.015, 4, st.iron); B.box(...opAt(F, 0.035, y - 0.87, -d - 0.78), 0.1, 0.03, 0.03, ry, st.iron); }
  // the roof: boards in courses, tarred at the ridge; its ridge runs front to back, so it is laid in a frame turned a quarter
  const F2 = (u, v) => F(v, -u), over2 = 0.36;
  { const R = opRoof(B, F2, { hx: d + over2, hd: w, wallTop: fy + Wh, rise, over, courses: 5, pieces: 2, col: opMix(st.wood, st.tar, 0.35), edge: st.dark, under: opMix(st.dark, st.soot, 0.4), seed, t: 0.055 }); opTrim(B, F2, R, d + over2, 0.055, st.woodL); }
  opStepBlocks(B, F, L, fy, front, n, 1.25, ry, st, seed);
  // outside: crates and a sack at one end, a barrel, a coil of rope on its peg and two oars at the other
  const gr = (u, v) => { const [x, z] = F(u, v); return [x, g(x, z) - 0.05, z]; };
  { const a = gr(w + 0.42, -0.45), b = gr(w + 0.45, 0.3); opCrate(B, ...a, 0.58, 0.5, 0.52, ry + 0.08, st, seed + 5); opCrate(B, a[0], a[1] + 0.49, a[2], 0.5, 0.4, 0.46, ry - 0.16, st, seed + 6); opCrate(B, ...b, 0.6, 0.46, 0.56, ry + 0.25, st, seed + 7); opTurn(B, b[0], b[2], [[0.2, b[1] + 0.46, st.cloth], [0.24, b[1] + 0.58, st.cloth], [0.17, b[1] + 0.74, st.cloth], [0.06, b[1] + 0.79, st.rope], [0.1, b[1] + 0.87, st.cloth]], 6); }
  { const [x, y, z] = gr(-w - 0.4, 0.42); opBarrel(B, x, y, z, 0.27, 0.8, st.wood, st.dark, st.iron); }
  for (let k = 0; k < 7; k++) { const a0 = k / 7 * TAU, a1 = (k + 1) / 7 * TAU, p = (a) => at(-w - 0.07, 1.15 + Math.cos(a) * 0.2, 0.42 + Math.sin(a) * 0.16); opPole(B, p(a0), p(a1), 0.05, 3, st.rope); }
  for (const [v, t] of [[-0.55, 0.1], [-0.36, -0.06]]) { const a = gr(-w - 0.42, v + t), top = at(-w - 0.05, Wh - 0.16, v); opPole(B, a, top, 0.025, 4, st.woodL); const f = 0.24, m = [a[0] + (top[0] - a[0]) * f, a[1] + (top[1] - a[1]) * f, a[2] + (top[2] - a[2]) * f]; B.box((a[0] + m[0]) / 2, (a[1] + m[1]) / 2 + 0.06, (a[2] + m[2]) / 2, 0.035, 0.52, 0.17, ry, st.stripe); }
}
// The smokehouse: a stone fire box to the waist with an arched mouth, dark boards over it, the hatch open on fish hanging in the smoke,
// a steep roof with a louvred vent along the ridge; a drying rack one side, split wood stacked the other.
function buildSmoke(B, Q, ry, g, st = B.S || COL) {
  const D = DIM.smoke, { F, L, fy } = smokeAt(Q, ry, g), seed = Q.x * 0.29 + Q.z, w = D.w / 2, d = D.d / 2, at = (u, y, v) => opAt(F, u, fy + y, v), box = (u, y, v, W, H, Dp, col, r = 0, t = 0) => B.box(...at(u, y, v), W, H, Dp, ry + r, col, t);
  const sH = 0.92, Wh = 1.98, rise = 1.25, mr = 0.4, mh = 0.66, gab = Object.assign((v) => fy + Wh + rise - Math.abs(v) * rise / d - 0.02, { peak: 0 });
  opStones(B, F, g, w, d, L.lo - 0.12, fy + sH, st, seed, { ry, lid: false, holes: [{ ax: 'x', out: -1, u0: -mr, u1: mr, y0: fy + 0.02, y1: fy + mh }] });
  // the mouth: an arch of cut stones, a sooty hearth going in, charred logs on the embers
  { const cy = 0.3, r0 = mr - 0.02, r1 = mr + 0.17, N = 7; for (let k = 0; k < N; k++) { const a0 = Math.PI * k / N + 0.015, a1 = Math.PI * (k + 1) / N - 0.015, p = (a, r) => [Math.cos(a) * r, fy + cy + Math.sin(a) * r * 0.9]; opSlab(B, F, 'x', -1, -d + 0.02, -d - 0.1 - (k === 3 ? 0.03 : 0), [p(a0, r0), p(a0, k === 3 ? r1 + 0.05 : r1), p(a1, k === 3 ? r1 + 0.05 : r1), p(a1, r0)], jit(k === 3 ? st.stone : st.stoneD, 0.12, seed, k + 60)); }
    for (const s of [-1, 1]) opSlab(B, F, 'x', -1, -d + 0.02, -d - 0.1, [[s * r0, fy + 0.02], [s * r1, fy + 0.02], [s * r1, fy + cy - 0.01], [s * r0, fy + cy - 0.01]], jit(st.stoneD, 0.1, seed, s + 70));
    opNook(B, at, -mr, mr, 0.02, mh, -d, -0.35, st.soot, opMix(st.stoneD, st.soot, 0.7));
    const [ex, ey, ez] = at(0, 0.02, -0.82); opTurn(B, ex, ez, [[0.3, ey, EMBER], [0.17, ey + 0.09, EMBER], [0.001, ey + 0.11, EMBER]], 7, ry);
    for (const [a, b] of [[[-0.3, 0.07, -0.98], [0.22, 0.14, -0.7]], [[0.28, 0.07, -1.0], [-0.18, 0.18, -0.66]], [[-0.05, 0.07, -1.06], [0.05, 0.22, -0.62]]]) opPole(B, at(...a), at(...b), 0.05, 5, opMix(st.dark, st.soot, 0.6), st.woodL); }
  box(0, sH + 0.02, 0, D.w + 0.16, 0.09, D.d + 0.16, st.dark);   // the plate the boards stand on
  // dark boards, smoke-stained; the hatch in front stands open on two bars of fish
  const wall = opMix(st.dark, st.wood, 0.35), hu = 0.56, h0 = sH + 0.1, h1 = Wh - 0.25;
  opBoards(B, F, 'x', -d, -1, -w, w, fy + sH + 0.06, fy + Wh, [{ u0: -hu, u1: hu, y0: fy + h0, y1: fy + h1 }], wall, st.soot, seed);
  opBoards(B, F, 'x', d, 1, -w, w, fy + sH + 0.06, fy + Wh, [], wall, st.soot, seed + 1, 0.48);
  for (const s of [-1, 1]) opBoards(B, F, 'z', s * w, s, -d, d, fy + sH + 0.06, gab, [], wall, st.soot, seed + 2 + s, 0.4);
  for (const u of [-1, 1]) for (const v of [-1, 1]) box(u * w, (sH + Wh - 0.12) / 2, v * d, 0.15, Wh - 0.12 - sH, 0.15, st.wood);   // (their heads stay under the roof)
  opNook(B, at, -w + 0.1, w - 0.1, h0 - 0.02, Wh, -d + 0.01, -d + 0.66, st.soot);
  for (const [v, y] of [[-d + 0.12, h1 - 0.07], [-d + 0.38, h1 - 0.02]]) { opPole(B, at(-hu - 0.1, y, v), at(hu + 0.1, y, v), 0.022, 4, st.iron); for (let k = 0; k < 4; k++) { const u = -0.42 + k * 0.26 + (v > -d + 0.2 ? 0.13 : 0); if (u > hu || (k & 1 && v > -d + 0.2)) continue; const [x, yy, z] = at(u, y - 0.25 - hh(seed + k, v) * 0.05, v); opFish(B, [x, yy, z], [0, -1, 0], [Math.cos(ry), 0, -Math.sin(ry)], 0.46, SMOKED, SMOKED2); } }
  for (const s of [-1, 1]) { box(s * (hu + 0.04), (h0 + h1) / 2, -d - 0.03, 0.09, h1 - h0, 0.12, st.wood); const m = s * (hu + 0.36), lw = 0.54; for (let k = 0; k < 2; k++) box(m + (k - 0.5) * lw / 2, (h0 + h1) / 2, -d - 0.09, lw / 2 - 0.012, h1 - h0 - 0.02, 0.04, jit(st.stripe, 0.1, seed, k + s * 3)); for (const y of [h0 + 0.14, h1 - 0.14]) box(m, y, -d - 0.12, lw - 0.03, 0.07, 0.03, st.iron); }
  for (const y of [h0 - 0.03, h1 + 0.04]) box(0, y, -d - 0.04, 2 * hu + 0.3, 0.09, 0.15, st.wood);
  // the roof in split shingles, blackening to the ridge, and the vent: two louvred sides under a cap of its own
  const hx = w + 0.3, shg = opMix(st.thatchD, st.dark, 0.3), R = opRoof(B, F, { hx, hd: d, wallTop: fy + Wh, rise, over: 0.32, courses: 5, pieces: 3, col: shg, edge: st.dark, under: st.soot, seed, t: 0.05, gap: 0.12 });
  opTrim(B, F, R, hx, 0.05, st.wood);
  { const y0 = R.ridge - 0.22, vw = 0.72, vd = 0.24, vh = 0.52; box(0, y0 + vh / 2 - fy, 0, 2 * vw - 0.06, vh, 2 * vd - 0.08, st.soot);
    for (const s of [-1, 1]) { for (let k = 0; k < 3; k++) box(0, y0 + 0.22 + k * 0.12 - fy, s * (vd - 0.02), 2 * vw - 0.04, 0.03, 0.12, st.wood, 0, s * 0.6); for (const u of [-1, 1]) box(u * (vw - 0.03), y0 + vh / 2 - fy, s * (vd - 0.02), 0.08, vh, 0.08, st.dark); }
    const V = opRoof(B, F, { hx: vw + 0.14, hd: vd, wallTop: y0 + vh, rise: 0.24, over: 0.16, courses: 2, pieces: 2, col: shg, edge: st.dark, under: st.soot, seed: seed + 9, t: 0.045 }); opTrim(B, F, V, vw + 0.14, 0.045, st.wood);
    // a fish for a wind vane
    const vy = V.ridge - fy + 0.1; opPole(B, at(0, vy - 0.1, 0), at(0, vy + 0.42, 0), 0.018, 4, st.iron); const q = (u, y) => at(u, vy + 0.46 + y, 0); opBoth(B, [q(-0.34, 0), q(-0.1, -0.1), q(0.16, -0.03), q(0.16, 0.03), q(-0.1, 0.11)], BRASS); opBoth(B, [q(0.16, -0.03), q(0.36, -0.12), q(0.3, 0), q(0.36, 0.12), q(0.16, 0.03)], BRASS); }
  // the drying rack: two crossed frames, two bars, the split fish over them
  { const u = w + 0.62, gy = (v, o) => { const [x, z] = F(u + o, v); return [x, g(x, z) - 0.12, z]; }, yt = Math.max(gy(-0.85, 0)[1], gy(0.85, 0)[1]) + 1.78, P = (o, y, v) => { const [x, z] = F(u + o, v); return [x, y, z]; };
    for (const v of [-0.85, 0.85]) for (const s of [-1, 1]) opPole(B, gy(v, s * 0.26), P(-s * 0.1, yt + 0.12, v), 0.04, 5, st.dark, st.woodL);
    for (const [o, y] of [[0, yt], [-0.17, yt - 0.5]]) { opPole(B, P(o, y, -1.02), P(o, y, 1.02), 0.03, 5, st.wood, st.woodL); for (let k = 0; k < 5; k++) opFish(B, P(o, y - 0.23, -0.66 + k * 0.32 + (o ? 0.1 : 0)), [0, -1, 0], [Math.sin(ry), 0, Math.cos(ry)], 0.42, k & 1 ? SMOKED : opMix(SMOKED, st.basket, 0.6), k & 1 ? SMOKED2 : SMOKED); } }
  // split wood against the other end, between two stakes
  { const u = -w - 0.3, base = (v) => { const [x, z] = F(u, v); return g(x, z); }, y0 = Math.min(base(-0.6), base(0.6)) - 0.02; let i = 0;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 5 - (r & 1); k++) { const v = -0.58 + (k + (r & 1) * 0.5) * 0.29, y = Math.max(y0, base(v) - 0.06) + 0.13 + r * 0.25, e = (hh(seed, i) - 0.5) * 0.08; if (r === 2 && k === 4) continue; const [ax, az] = F(u - 0.25 + e, v), [bx, bz] = F(u + 0.24 + e, v); opPole(B, [bx, y, bz], [ax, y, az], 0.142, 5, jit(st.wood, 0.15, seed, i), jit(st.woodL, 0.12, seed, i + 40), 0.142, false); i++; }
    for (const v of [-0.8, 0.8]) opPole(B, opAt(F, u, base(v) - 0.1, v), opAt(F, u, base(v) + 0.95, v), 0.045, 5, st.dark, st.woodL); }
}
// The beacon: an island light. A cairn of dressed stone, four raking legs up to a gallery, slats across them painted in bands (the
// daymark, seen from the sea by day), a ladder on the land side, and a lamp house with a peaked cap.
const BEACON = { deck: 5.25, lamp: 5.92, r: 1.02, rDeck: 0.72 };   // the gallery's floor and the middle of the lamp over the site's ground, m
function buildBeacon(B, Q, ry, g, st = B.S || COL) {
  const F = frameOf(Q, ry), seed = Q.x * 0.17 + Q.z, onDeck = Q.y - g(Q.x, Q.z) > 1.2, at = (u, y, v) => opAt(F, u, Q.y + y, v), box = (u, y, v, w, h, d, col, r = 0) => B.box(...at(u, y, v), w, h, d, ry + r, col);
  // (+v is out to sea here: the beacon is turned as the jetty is)
  const top0 = onDeck ? 0.55 : 0.85, legs = 0.5, legT = 0.33, yT = BEACON.deck;
  if (onDeck) {   // on a jetty head: a crib of timbers full of stones, as a pier's light has
    const c = BEACON.rDeck - 0.12; for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { box(s * c, 0.09 + k * 0.19, 0, 0.17, 0.17, 2 * c + 0.3, jit(st.dark, 0.1, seed, k + s)); box(0, 0.09 + k * 0.19 + 0.02, s * c, 2 * c + 0.3, 0.15, 0.17, jit(st.wood, 0.1, seed, k * 3 + s)); }
    for (let k = 0; k < 9; k++) { const u = ((k % 3) - 1) * 0.32, v = (Math.floor(k / 3) - 1) * 0.32; box(u + (hh(seed, k) - 0.5) * 0.08, 0.46, v, 0.33, 0.2 + 0.12 * hh(k, seed), 0.33, jit(k & 1 ? st.stone : st.stoneD, 0.12, seed, k + 9), hh(seed, k + 3)); }
  } else {   // on the ground: rings of wedge stones, drawing in, from the lowest ground up
    const n = 8, rAt = (y) => 0.74 + (top0 - y) * 0.27; let lo = Infinity; for (let k = 0; k < n; k++) lo = Math.min(lo, g(Q.x + Math.sin(k / n * TAU) * 1.0, Q.z + Math.cos(k / n * TAU) * 1.0) - Q.y);
    lo = Math.max(lo - 0.15, -2.6); const rows = Math.max(3, Math.round((top0 - lo) / 0.38)), h = (top0 - lo) / rows, core = opMix(st.stoneD, st.soot, 0.45);
    opTurn(B, Q.x, Q.z, [[Math.min(1.4, rAt(lo)) - 0.05, Q.y + lo, core], [rAt(top0) - 0.05, Q.y + top0 - 0.02, st.stoneD]], n);
    for (let r = 0; r < rows; r++) for (let k = 0; k < n; k++) {
      const y0 = lo + r * h + 0.012, y1 = y0 + h - 0.024, a0 = (k + (r & 1) * 0.5) / n * TAU + 0.02, a1 = (k + 1 + (r & 1) * 0.5) / n * TAU - 0.02, bump = 0.04 * hh(seed + r, k), R0 = Math.min(1.4, rAt(y0)) + bump, R1 = Math.min(1.4, rAt(y1)) + bump, P = (a, rr, y) => [Q.x + Math.sin(a) * rr, Q.y + y, Q.z + Math.cos(a) * rr];
      const am = (a0 + a1) / 2; if (g(Q.x + Math.sin(am) * R1, Q.z + Math.cos(am) * R1) - Q.y > y1 + 0.05) continue;
      const c = jit(hh(seed + k, r + 2) < 0.25 ? st.stoneD : st.stone, 0.13, seed + r, k), i = 0.09, A = P(a0, R0, y0), Bq = P(a1, R0, y0), C = P(a1, R1, y1), Dq = P(a0, R1, y1), Ai = P(a0, R0 - i, y0), Bi = P(a1, R0 - i, y0), Ci = P(a1, R1 - i, y1), Di = P(a0, R1 - i, y1);
      opFace(B, [A, Bq, C, Dq], c); opFace(B, [Dq, C, Ci, Di], c); opFace(B, [Bq, Bi, Ci, C], c); opFace(B, [Ai, A, Dq, Di], c);
    }
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + 0.5; B.box(Q.x + Math.sin(a) * 0.36, Q.y + top0 + 0.02, Q.z + Math.cos(a) * 0.36, 0.42, 0.2, 0.36, a, jit(st.stone, 0.13, seed, k + 80)); }
  }
  // the legs, a cross of ties at the foot of the slats, and the slats in bands on the three sides the sea sees
  const half = (y) => legs + (legT - legs) * (y - top0) / (yT - top0);
  for (const s of [-1, 1]) for (const t of [-1, 1]) opPole(B, at(s * (legs + 0.02), top0 - 0.15, t * (legs + 0.02)), at(s * legT, yT, t * legT), 0.085, 5, st.dark, null, 0.07);
  for (const y of [1.35, 2.1]) for (const s of [-1, 1]) { const h = half(y); opPole(B, at(-h, y, s * h), at(h, y, s * h), 0.045, 4, st.dark); opPole(B, at(s * h, y - 0.09, -h), at(s * h, y - 0.09, h), 0.045, 4, st.dark); }
  const N = 6, sy0 = 2.42, pitch = (yT - 0.16 - sy0) / N;
  for (let k = 0; k < N; k++) {
    const y = sy0 + pitch * (k + 0.5), h = half(y) + 0.1, sh = pitch - 0.05, c = jit(Math.floor(k / 2) & 1 ? st.cloth : st.stripe, 0.05, seed, k + 90);
    for (const [ax, out] of [['x', 1], ['z', 1], ['z', -1]]) { const e = h - (ax === 'z' ? 0.03 : -0.02); opSlab(B, F, ax, out, out * (h - 0.035), out * h, [[-e, Q.y + y - sh / 2], [e, Q.y + y - sh / 2], [e, Q.y + y + sh / 2], [-e, Q.y + y + sh / 2]], c); const q = [[-e, y - sh / 2], [e, y - sh / 2], [e, y + sh / 2], [-e, y + sh / 2]].map(([u, yy]) => (ax === 'x' ? at(u, yy, out * (h - 0.036)) : at(out * (h - 0.036), yy, u))); opFace(B, (ax === 'x') === (out > 0) ? q.reverse() : q, opMix(c, st.dark, 0.5)); }
  }
  // the ladder up the land side, through the gallery's floor
  { const y0 = top0 - 0.1, v0 = -legs - 0.17, v1 = -legT - 0.15, vA = (y) => v0 + (v1 - v0) * (y - y0) / (yT - y0); for (const s of [-1, 1]) opPole(B, at(s * 0.19, y0, v0), at(s * 0.19, yT + 0.75, vA(yT + 0.75)), 0.03, 4, st.woodL, st.wood); for (let y = y0 + 0.3; y < yT + 0.1; y += 0.36) opPole(B, at(-0.2, y, vA(y)), at(0.2, y, vA(y)), 0.028, 3, st.wood);
    for (const y of [1.35, 3.6]) for (const s of [-1, 1]) box(s * 0.19, y, vA(y) + 0.08, 0.05, 0.05, 0.2, st.dark); }
  // the gallery: brackets, a floor of planks, a rail
  const gw = BEACON.rDeck; for (const s of [-1, 1]) for (const t of [-1, 1]) opPole(B, at(s * half(yT - 0.55), yT - 0.55, t * half(yT - 0.55)), at(s * (gw - 0.08), yT - 0.04, t * (gw - 0.08)), 0.035, 4, st.dark);
  for (let k = 0; k < 4; k++) box(0, yT + 0.02, -gw + (k + 0.5) * gw * 0.5, 2 * gw, 0.09, gw * 0.5 - 0.02, jit(st.deck, 0.1, seed, k + 50));
  for (const s of [-1, 1]) for (const t of [-1, 1]) opPole(B, at(s * (gw - 0.05), yT, t * (gw - 0.05)), at(s * (gw - 0.05), yT + 0.62, t * (gw - 0.05)), 0.035, 4, st.woodL, st.woodL);
  for (const y of [0.32, 0.6]) { opPole(B, at(-gw, yT + y, gw - 0.05), at(gw, yT + y, gw - 0.05), 0.022, 4, st.woodL); for (const s of [-1, 1]) { opPole(B, at(s * (gw - 0.05), yT + y, -gw), at(s * (gw - 0.05), yT + y, gw), 0.022, 4, st.woodL); opPole(B, at(s * gw, yT + y, -gw + 0.05), at(s * 0.21, yT + y, -gw + 0.05), 0.022, 4, st.woodL); } }
  // the lamp house: a painted base, a pane each side in an iron frame, a peaked cap with a vent ball
  const lh = 0.3, y0 = yT + 0.06, gy0 = BEACON.lamp - 0.3, gy1 = BEACON.lamp + 0.3;
  box(0, (y0 + gy0) / 2, 0, 2 * lh, gy0 - y0, 2 * lh, st.cloth); box(0, gy0, 0, 2 * lh + 0.1, 0.06, 2 * lh + 0.1, st.iron);
  box(0, BEACON.lamp, 0, 2 * lh - 0.08, gy1 - gy0, 2 * lh - 0.08, st.glass);
  for (const s of [-1, 1]) for (const t of [-1, 1]) box(s * (lh - 0.03), BEACON.lamp, t * (lh - 0.03), 0.06, gy1 - gy0, 0.06, st.iron);
  opTurn(B, Q.x, Q.z, [[0.3, Q.y + gy1 + 0.01, st.iron], [0.62, Q.y + gy1, st.stripe], [0.56, Q.y + gy1 + 0.08, st.stripe], [0.2, Q.y + gy1 + 0.42, st.stripe], [0.09, Q.y + gy1 + 0.52, st.stripe], [0.09, Q.y + gy1 + 0.58, GILT], [0.14, Q.y + gy1 + 0.67, GILT], [0.09, Q.y + gy1 + 0.76, GILT], [0.012, Q.y + gy1 + 0.8, GILT], [0.012, Q.y + gy1 + 1.15, st.iron]], 4, ry);
}
/** The lantern on the jetty's head: a post at its corner, an arm over the deck, the lantern under it. At the Cays it stands on the
 *  keeper's jetty head, across from the beacon. */
const jettyLamp = (P) => (P.keeper ? { x: P.x + 2.25, z: P.z + P.len - 4.3, y: 1.12, in: -1, a: 0 } : (() => { const dx = Math.sin(P.a), dz = Math.cos(P.a), tx = dz, tz = -dx, s = P.len - 0.22; return { x: P.x + dx * s + tx * 0.84, z: P.z + dz * s + tz * 0.84, y: OUTPOST.deckY + 0.05, in: -1, a: P.a }; })());
function buildJettyLamp(B, P, st = B.S || COL) {
  const J = jettyLamp(P), F = frameOf(J, J.a), at = (u, y, v = 0) => opAt(F, u, J.y + y, v);
  opPole(B, at(0, -0.25), at(0, 2.3), 0.07, 6, st.dark, st.woodL, 0.055); opTurn(B, J.x, J.z, [[0.085, J.y + 1.72, st.rope], [0.09, J.y + 1.8, st.rope], [0.08, J.y + 1.88, st.rope]], 6);
  opPole(B, at(0.1, 2.16), at(-0.46, 2.2), 0.035, 4, st.dark, st.woodL); opPole(B, at(0, 1.8), at(-0.3, 2.16), 0.025, 4, st.dark);
  { const [x, y, z] = at(-0.4, 2.17); opLantern(B, x, y, z, J.a, st, 1.15); }
}
export function buildOutpostGeometry(P, built, g) {
  const B = new Builder(), a = P.a, dx = Math.sin(a), dz = Math.cos(a), ry = a, has = (s) => built.includes(s);
  if (!has('jetty')) {   // an unbuilt site: a surveyor's stake with a strip of cloth on the shore (beside the keeper's jetty at the Cays)
    const ox = P.keeper ? -2.2 : 0, y = g(P.x + ox, P.z); B.box(P.x + ox, y + 0.7, P.z, 0.12, 1.8, 0.12, ry, COL.wood); B.box(P.x + ox + 0.25 * Math.cos(a), y + 1.4, P.z - 0.25 * Math.sin(a), 0.45, 0.28, 0.03, ry, COL.stripe);
    return B.geometry();
  }
  if (P.keeper) {   // the keeper's jetty repaired (islands/cays.js draws the jetty): new pale planks laid over hers, fresh piles, bollards, a rope coil
    const Y = 1.1 + 0.02, fresh = new THREE.Color('#d9c29a');
    for (let s = 1.5; s < P.len - 1; s += 2.6 + (Math.floor(s) % 3) * 0.7) B.box(P.x, Y, P.z + s, 2.05, 0.05, 0.22 + 0.2 * ((Math.floor(s * 3.1) % 3) / 2), 0, fresh);
    for (let s = 4; s < P.len - 2; s += 9.6) for (const side of [-1.2, 1.2]) { const gy = Math.min(g(P.x + side, P.z + s), 0.4) - 0.3; B.box(P.x + side, (gy + Y + 0.3) / 2, P.z + s, 0.24, Y + 0.3 - gy, 0.24, 0, COL.wood); }
    for (const [u, v] of [[2.1, P.len - 0.6], [2.1, P.len - 3.6], [-2.1, P.len - 2.2]]) { B.box(P.x + u, Y + 0.25, P.z + v, 0.3, 0.5, 0.3, 0, COL.dark); B.box(P.x + u, Y + 0.53, P.z + v, 0.38, 0.08, 0.38, 0, COL.wood); }
    B.box(P.x + 0.9, Y + 0.08, P.z + P.len - 2.4, 0.7, 0.14, 0.7, 0.4, COL.rope);
  } else {
  // jetty: boards across from a little inland to the end on two stringers, piles every 3 m whose heads stand above the deck
  // (the posts docking.js leads the lines to: integrate.js outpostJettySpec), a bollard and a ladder at the end
  const Y = OUTPOST.deckY, tx = Math.cos(a), tz = -Math.sin(a), seed = P.x * 0.13 + P.z;
  for (let s = -2; s < P.len; s += 0.25) { const x = P.x + dx * (s + 0.12), z = P.z + dz * (s + 0.12), k = Math.floor(s * 4); B.box(x, Y - 0.01 + (hh(seed, k) - 0.5) * 0.012, z, 1.9 + (hh(k, seed) - 0.5) * 0.1, 0.12, 0.22, ry, jit(COL.deck, 0.1, seed, k)); }
  for (const side of [-0.55, 0.55]) { const L = P.len + 2, cx = P.x + dx * (L / 2 - 2) + tx * side, cz = P.z + dz * (L / 2 - 2) + tz * side; B.box(cx, Y - 0.15, cz, 0.14, 0.18, L, ry, COL.dark); }
  for (let s = -1.5; s <= P.len + 0.01; s += 3) for (const side of [-0.85, 0.85]) {
    const px = P.x + dx * s + tx * side, pz = P.z + dz * s + tz * side, gy = Math.min(g(px, pz), Y - 0.3) - 0.4;
    B.box(px, (gy + Y + 0.3) / 2, pz, 0.2, Y + 0.3 - gy, 0.2, ry, COL.dark);
  }
  B.box(P.end.x, Y + 0.35, P.end.z, 0.26, 0.6, 0.26, ry, COL.dark);
  { const lo = Math.max(Math.min(g(P.end.x + dx * 0.1, P.end.z + dz * 0.1), 0.4) - 0.3, -1.4), lx = P.end.x + dx * 0.12 - tx * 0.4, lz = P.end.z + dz * 0.12 - tz * 0.4;
    for (const s of [-0.22, 0.22]) B.box(lx + tx * s, (Y + lo) / 2, lz + tz * s, 0.06, Y - lo, 0.06, ry, COL.dark);
    for (let yy = Y - 0.35; yy > lo + 0.1; yy -= 0.3) B.box(lx, yy, lz, 0.5, 0.05, 0.06, ry, COL.wood); }
  }
  const hry = P.keeper ? -Math.PI / 2 : a + Math.PI;   // every building's door faces the sea (at the Cays, east to the jetty)
  if (has('hut')) {
    buildHut(B, P, g);
    const Lv = hutLevels(P, g), [fx, fz] = Lv.F(0, Lv.front - 0.3 * Lv.n - 0.3);
    logSteps(B, g, { x: P.x - dx * 1.5, z: P.z - dz * 1.5 }, { x: fx, z: fz }, 1);   // up from the jetty to the hut's steps
  }
  const foot = (Q, d) => { const [x, z] = frameOf(Q, hry)(0, -d); return { x, z }; };
  if (has('stall')) { buildStall(B, P.stall, hry, g); if (has('hut')) logSteps(B, g, foot(P.hut, 3.6), foot(P.stall, 1.4), 2); }
  if (has('store')) { buildStore(B, P.store, hry, g); if (has('hut')) logSteps(B, g, foot(P.hut, 3.6), foot(P.store, 1.8), 3); }
  if (has('smoke')) { buildSmoke(B, P.smoke, hry, g); logSteps(B, g, foot(P.store, 1.8), foot(P.smoke, 1.8), 4); }
  if (has('beacon')) buildBeacon(B, P.beacon, ry, g);
  buildJettyLamp(B, P);
  return B.geometry();
}
// ───────────────────────── After dark ─────────────────────────
// The panes are found, not listed: while paneLog is set every box drawn in the glass colour (a window, a lantern, the beacon's lamp) is
// noted, so the lights sit on whatever windows the builders make.
let paneLog = null;
{ const draw = Builder.prototype.box; Builder.prototype.box = function (x, y, z, w, h, d, ry, col, ...o) { if (paneLog && (col === COL.glass || (this.S && col === this.S.glass))) paneLog.push({ x, y, z, w, h, d, ry }); draw.call(this, x, y, z, w, h, d, ry, col, ...o); }; }
/** The glass boxes of a site: [{ x, y, z, w, h, d, ry }]. */
export function outpostPanes(P, built, g) { const log = paneLog = []; try { buildOutpostGeometry(P, built, g).dispose(); } finally { paneLog = null; } return log; }
const GLOW = { win: [1.0, 0.62, 0.24], winHi: [1.0, 0.8, 0.45], lamp: [1.0, 0.84, 0.52], spill: [1.0, 0.56, 0.2], fire: [1.0, 0.34, 0.07] };   // linear light
/**
 * What shines at a built outpost between dusk and dawn, pure: { glass, glow, points }. glass: the lit panes, a little proud of the day
 * panes; glow: soft light on the ground, the deck and in the smokehouse, added over what is there; both { pos, col, lit } flat arrays of
 * triangles (col by day, lit by night). points: town-kit lightsLayer's { pos, lit, size, fade, sway }, the lamps and windows as seen
 * from far off. panes: outpostPanes, if the caller has them already.
 */
export function buildOutpostLights(P, built, g, panes = outpostPanes(P, built, g)) {
  const glass = { pos: [], col: [], lit: [] }, glow = { pos: [], col: [], lit: [] }, points = { pos: [], lit: [], size: [], fade: [], sway: [] }, has = (s) => built.includes(s);
  const hry = P.keeper ? -Math.PI / 2 : P.a + Math.PI, put = (T, day, ...v) => { for (const [p, c] of v) { T.pos.push(p[0], p[1], p[2]); T.col.push(day[0], day[1], day[2]); T.lit.push(c[0], c[1], c[2]); } }, off = [0.18, 0.24, 0.27], none = [0, 0, 0], mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const quad = (T, day, a, b, c, d) => { put(T, day, a, b, c); put(T, day, a, c, d); };   // corners [point, colour], anticlockwise from outside
  // what the light falls on under (x, y, z): the hut's porch, else the ground; and whether that is the porch (a patch of light never
  // hangs from one to the other). The jetty's deck has a pool of its own (below)
  const Lv = has('hut') ? hutLevels(P, g) : null, D = DIM.hut, deckU = P.keeper ? [P.len - 4.5, P.len] : [-1.9, P.len + 0.05], deckW = P.keeper ? 2.4 : 0.94, deckY = P.keeper ? 1.15 : OUTPOST.deckY + 0.05, dx = Math.sin(P.a), dz = Math.cos(P.a);
  const porch = (x, z, y) => { if (!Lv || Lv.fy >= y) return false; const q = Lv.Q || P.hut, ox = x - q.x, oz = z - q.z, c = Math.cos(hry), s = Math.sin(hry), lx = ox * c - oz * s, lz = ox * s + oz * c; return Math.abs(lx) < D.w / 2 + 0.1 && lz < 0 && lz > -D.d / 2 - D.porch; };
  const under = (x, z, y) => (porch(x, z, y) ? Lv.fy : Math.max(g(x, z), -0.3)) + 0.07, same = (y, ...q) => { const a = porch(q[0][0][0], q[0][0][2], y); return q.every((e) => porch(e[0][0], e[0][2], y) === a && e[0][1] > 0.2); };
  const point = (x, y, z, r, col, k, fade) => { points.pos.push(x, y, z); points.lit.push(col[0] * k, col[1] * k, col[2] * k); points.size.push(r); points.fade.push(fade); points.sway.push(1); };
  // a round pool of light under a lamp, brightest in the middle, nothing at its rim: on the ground, or over the boards of the jetty
  const pool = (x, z, y, r, k, col = GLOW.spill) => {
    const u0 = (x - P.x) * dx + (z - P.z) * dz, v0 = (x - P.x) * dz - (z - P.z) * dx;
    if (u0 > deckU[0] && u0 < deckU[1] && Math.abs(v0) < deckW + 0.1) {
      const nu = 6, nv = 4, a0 = Math.max(deckU[0], u0 - r), a1 = Math.min(deckU[1], u0 + r), at = (i, j) => { const u = a0 + (a1 - a0) * i / nu, v = deckW * (2 * j / nv - 1), f = Math.max(0, 1 - Math.hypot(u - u0, v - v0) / r); return [[P.x + dx * u + dz * v, deckY + 0.05, P.z + dz * u - dx * v], mul(col, k * f * f)]; };
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) quad(glow, none, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
      return;
    }
    const n = 10, F = [0.45, 1], K = [mul(col, k * 0.42), none], at = (j, i) => { const a = i / n * TAU, px = x + Math.sin(a) * r * F[j], pz = z + Math.cos(a) * r * F[j]; return [[px, under(px, pz, y), pz], K[j]]; }, mid = [[x, under(x, z, y), z], mul(col, k)];
    for (let i = 0; i < n; i++) { const a = at(0, i), b = at(0, i + 1), c = at(1, i + 1), d = at(1, i); if (same(y, mid, a, b)) put(glow, none, mid, a, b); if (same(y, a, d, c, b)) quad(glow, none, a, d, c, b); }
  };
  for (const q of panes) {
    const c = Math.cos(q.ry), s = Math.sin(q.ry), thin = Math.min(q.w, q.d) < 0.08, big = !thin && q.w > 0.35;
    // the sides it has: a window only the one that faces out of its building, a lamp all four
    const sides = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(([a, b]) => !thin || (q.w > q.d ? a === 0 : b === 0));
    const home = thin ? [P.hut, P.stall, P.store, P.smoke].reduce((m, b) => (Math.hypot(b.x - q.x, b.z - q.z) < Math.hypot(m.x - q.x, m.z - q.z) ? b : m)) : null;
    for (const [a, b] of sides) {
      const nx = a * c + b * s, nz = -a * s + b * c; if (home && nx * (q.x - home.x) + nz * (q.z - home.z) < 0) continue;
      const e = (a ? q.w : q.d) / 2 + 0.014, hw = (a ? q.d : q.w) / 2, tx = nz, tz = -nx, at = (u, y) => [q.x + nx * e + tx * u, q.y + y, q.z + nz * e + tz * u];   // u to the right as you face it
      if (thin) {   // a window: four panes round a cross bar, hotter towards the lamp on the sill
        const m = 0.025; for (const u of [-1, 1]) for (const v of [-1, 1]) { const u0 = u < 0 ? -hw + 0.015 : m, u1 = u < 0 ? -m : hw - 0.015, y0 = v < 0 ? -q.h / 2 + 0.015 : m, y1 = v < 0 ? -m : q.h / 2 - 0.015, col = (y) => (y < 0 ? GLOW.winHi : mul(GLOW.win, 0.8)); quad(glass, off, [at(u0, y0), col(y0)], [at(u1, y0), col(y0)], [at(u1, y1), col(y1)], [at(u0, y1), col(y1)]); }
        const w = q.x + nx * 0.3, wz = q.z + nz * 0.3; point(w, q.y, wz, 0.45, GLOW.win, 1.5, 0.3);
        // its light on the ground in front: narrow and bright by the wall, wide and gone three metres out
        const rows = [[0.12, 0.8, 0.12], [0.75, 1.0, 0.5], [1.6, 1.5, 0.26], [2.9, 2.1, 0]], G = (r, j) => { const [o, wd, k] = rows[r], u = [-1, -0.4, 0.4, 1][j] * (hw + 0.18) * wd * 1.5, px = q.x + nx * o + tx * u, pz = q.z + nz * o + tz * u; return [[px, under(px, pz, q.y), pz], mul(GLOW.spill, j === 0 || j === 3 ? 0 : k)]; };
        for (let r = 0; r < 3; r++) for (let j = 0; j < 3; j++) { const p = [G(r + 1, j), G(r + 1, j + 1), G(r, j + 1), G(r, j)]; if (same(q.y, ...p)) quad(glow, none, ...p); }
      } else { const y = q.h / 2 - 0.012, w = hw - 0.012, C = mul(GLOW.lamp, big ? 1.25 : 1.05), E = mul(GLOW.winHi, big ? 1 : 0.85), mid = [at(0, 0), C], R = [at(-w, -y), at(w, -y), at(w, y), at(-w, y)].map((p) => [p, E]); for (let k = 0; k < 4; k++) put(glass, off, R[k], R[(k + 1) % 4], mid); }
    }
    if (big) { point(q.x, q.y, q.z, 1.1, GLOW.lamp, 2.2, 0); if (P.keeper) pool(q.x, q.z, q.y, 4.2, 0.2); }   // (on land the lamp is too high over the steep shore to light it)
    else if (!thin) { point(q.x, q.y, q.z, 0.5, GLOW.lamp, 1.6, 0); pool(q.x, q.z, q.y, 2.3, 0.62); }
  }
  // a hut you can walk into: the lamp on its table lights the room, and the open door the porch
  if (Lv && Lv.door) {
    const at = (u, y, v) => opAt(Lv.F, u, Lv.fy + y, v), hd = D.d / 2, lu = 1.5, lv = -0.62, N = 5, lay = (u0, u1, v0, v1, f) => { for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const p = (a, b) => f(u0 + (u1 - u0) * a / N, v0 + (v1 - v0) * b / 3); quad(glow, none, p(i, j + 1), p(i + 1, j + 1), p(i + 1, j), p(i, j)); } };
    lay(-1.68, 1.68, -hd + 0.08, hd - 0.08, (u, v) => { const f = Math.max(0, 1 - Math.hypot(u - lu, v - lv) / 3.8); return [at(u, 0.045, v), mul(GLOW.spill, 0.4 * f * f + 0.05)]; });   // its floor
    for (let i = 0; i < N; i++) { const p = (k, y) => { const u = -1.68 + 3.36 * k / N; return [at(u, y, hd - 0.12), mul(GLOW.spill, (0.1 + 0.12 * (k / N)) * (y > 1 ? 0.45 : 1))]; }; quad(glow, none, p(i + 1, 0.05), p(i, 0.05), p(i, 2.0), p(i + 1, 2.0)); }   // the wall you see from the door
    for (let k = 0; k < 6; k++) { const a = (q) => q / 6 * TAU, e = (q, r, h, c) => [at(lu + Math.sin(a(q)) * r, h, lv + Math.cos(a(q)) * r), c]; quad(glow, none, e(k, 0.062, 0.83, GLOW.lamp), e(k + 1, 0.062, 0.83, GLOW.lamp), e(k + 1, 0.062, 0.95, GLOW.winHi), e(k, 0.062, 0.95, GLOW.winHi)); }
    const rows = [[0.0, 0.55, 0.42], [0.7, 0.62, 0.26], [D.porch, 0.8, 0.06]], G = (r, j) => { const [o, w, k] = rows[r]; return [at([-1, 0, 1][j] * w, 0.05, -hd - 0.06 - o * 0.96), mul(GLOW.spill, j === 1 ? k : k * 0.45)]; };
    for (let r = 0; r < 2; r++) for (let j = 0; j < 2; j++) quad(glow, none, G(r, j), G(r, j + 1), G(r + 1, j + 1), G(r + 1, j));
  }
  // the smokehouse: the fire's bed and the glow in its mouth, a red light behind the fish, and the glow on the ground before it
  if (has('smoke')) {
    const D2 = DIM.smoke, { F, fy } = smokeAt(P.smoke, hry, g), d = D2.d / 2, at = (u, y, v) => opAt(F, u, fy + y, v), f = GLOW.fire, n = 7;
    for (let k = 0; k < n; k++) { const a0 = k / n * TAU, a1 = (k + 1) / n * TAU, p = (a, r, y) => at(Math.sin(a) * r, y, -0.82 + Math.cos(a) * r); put(glow, none, [at(0, 0.14, -0.82), mul([1, 0.6, 0.16], 1.3)], [p(a0, 0.18, 0.12), mul(f, 1)], [p(a1, 0.18, 0.12), mul(f, 1)]); quad(glow, none, [p(a0, 0.18, 0.12), mul(f, 1)], [p(a0, 0.36, 0.035), none], [p(a1, 0.36, 0.035), none], [p(a1, 0.18, 0.12), mul(f, 1)]); }
    { const v = -0.37, m = [at(0, 0.24, v), mul(f, 0.75)], arc = [[0.38, 0.03], [0.38, 0.4], [0.2, 0.64], [-0.2, 0.64], [-0.38, 0.4], [-0.38, 0.03]].map(([u, y]) => [at(-u, y, v), mul(f, 0.12)]); for (let k = 0; k < 6; k++) put(glow, none, m, arc[(k + 1) % 6], arc[k]); }   // the back of the hearth, lit by it
    { const v = -d + 0.65, y0 = 1.04, y1 = 1.86, e = (u, y, k) => [at(u, y, v), mul(f, k)]; for (const [a, b, ka, kb] of [[-0.95, 0, 0.05, 0.42], [0, 0.95, 0.42, 0.05]]) { quad(glow, none, e(b, y0, kb), e(a, y0, ka), e(a, y1, ka * 0.3), e(b, y1, kb * 0.3)); quad(glow, none, [at(b, 1.012, -d + 0.05), mul(f, kb * 0.35)], [at(a, 1.012, -d + 0.05), mul(f, ka * 0.35)], e(a, 1.012, ka), e(b, 1.012, kb)); } }
    const rows = [[0.16, 0.45, 0.4], [0.9, 0.75, 0.3], [2.1, 1.3, 0]], G = (r, j) => { const [o, w, k] = rows[r], [x, z] = F([-1, 0, 1][j] * w, -d - o), y = under(x, z, -1e9); return [[x, y, z], mul(f, j === 1 ? k : 0)]; };
    for (let r = 0; r < 2; r++) for (let j = 0; j < 2; j++) quad(glow, none, G(r, j + 1), G(r, j), G(r + 1, j), G(r + 1, j + 1));
    const [x, y, z] = at(0, 0.3, -d - 0.25); point(x, y, z, 0.45, f, 1.1, 0.3);
  }
  return { glass, glow, points };
}

// ───────────────────────── From afar ─────────────────────────
/** A plain gabled building for the far version: walls from y0 to wallTop, gable ends, a roof slab. Its ridge along local x. Colours: wall, roof. */
function opFarHouse(B, F, { w, d, y0, wallTop, rise, over, wall, roof, edge, t = 0.14 }) {
  const P = (u, y, v) => opAt(F, u, y, v), hw = w / 2, hd = d / 2, sl = rise / hd, run = hd + over, hx = hw + over, eave = wallTop + rise - run * sl, rg = wallTop + rise + t;
  for (const s of [-1, 1]) {
    const f = [P(-hw, y0, s * hd), P(hw, y0, s * hd), P(hw, wallTop, s * hd), P(-hw, wallTop, s * hd)]; opFace(B, s > 0 ? f : f.reverse(), wall);
    const e = [P(s * hw, y0, hd), P(s * hw, y0, -hd), P(s * hw, wallTop, -hd), P(s * hw, wallTop + rise, 0), P(s * hw, wallTop, hd)]; opFace(B, s > 0 ? e : e.reverse(), wall);
    const r = [P(-hx, eave + t, s * run), P(hx, eave + t, s * run), P(hx, rg, 0), P(-hx, rg, 0)]; opFace(B, s > 0 ? r : r.reverse(), roof);
    const u = [P(-hx, eave, s * run), P(hx, eave, s * run), P(hx, rg - 2 * t, 0), P(-hx, rg - 2 * t, 0)]; opFace(B, s > 0 ? u.reverse() : u, edge);
    const l = [P(-hx, eave, s * run), P(hx, eave, s * run), P(hx, eave + t, s * run), P(-hx, eave + t, s * run)]; opFace(B, s > 0 ? l : l.reverse(), edge);
    for (const q of [-1, 1]) { const b = [P(q * hx, eave, s * run), P(q * hx, rg - 2 * t, 0), P(q * hx, rg, 0), P(q * hx, eave + t, s * run)]; opFace(B, (s > 0) === (q > 0) ? b : b.reverse(), edge); }
  }
}
/**
 * The same outpost for anyone further off than OUTPOST.lodD: the same outline and colours in a few hundred triangles, one merged mesh.
 * Pure. It reads the same sizes and levels as the near builders (DIM, hutLevels, stallAt, storeAt, smokeAt, BEACON).
 */
export function buildOutpostFar(P, built, g) {
  const has = (s) => built.includes(s); if (!has('jetty')) return buildOutpostGeometry(P, built, g);   // the surveyor's stake is a few boxes already
  const st = siteStyle(P), B = new Builder(st), hry = P.keeper ? -Math.PI / 2 : P.a + Math.PI, mix = opMix;
  if (!P.keeper) {
    const dx = Math.sin(P.a), dz = Math.cos(P.a), L = P.len + 2, Y = OUTPOST.deckY; B.box(P.x + dx * (L / 2 - 2), Y - 0.09, P.z + dz * (L / 2 - 2), 1.9, 0.28, L, P.a, mix(st.deck, st.dark, 0.18));
    for (let s = 1.5; s <= P.len + 0.01; s += 3) for (const v of [-0.85, 0.85]) { const x = P.x + dx * s + dz * v, z = P.z + dz * s - dx * v, y = Math.max(-1.2, Math.min(g(x, z), Y - 0.3) - 0.3); opPole(B, [x, y, z], [x, Y + 0.3, z], 0.12, 4, st.dark); }
  }
  else if (typeof KEEPER === 'object') {   // the repair (buildKeeperRepair) on the jetty islands/cays.js draws: its edge boards, its planks and its new piles
    const Y = KEEPER.y + 0.035, hs = P.len - 4.6, w = KEEPER.side - 0.09, fresh = new THREE.Color('#dcc59c'), n = Math.ceil((hs - 1.4) / 2.7), plank = (s, hw, d) => opFace(B, [[P.x - hw, Y, P.z + s + d], [P.x + hw, Y, P.z + s + d], [P.x + hw, Y, P.z + s - d], [P.x - hw, Y, P.z + s - d]], fresh);
    for (const e of [-1, 1]) { B.box(P.x + e * w, KEEPER.y - 0.05, P.z + (1 + hs) / 2, 0.08, 0.17, hs - 1, 0, st.deck); B.box(P.x + e * (KEEPER.head - 0.1), KEEPER.y - 0.05, P.z + P.len - 2.3, 0.08, 0.17, 4.5, 0, st.deck); }
    for (let k = 0; k < n; k++) { const two = hh(k, 9) > 0.45; plank(1.6 + (hs - 2.2) * (k + 0.5 * hh(k, 5)) / n + (two ? 0.12 : 0), w, two ? 0.21 : 0.1); } for (let k = 0; k < 5; k++) plank(hs + 0.45 + k * 0.94, KEEPER.head - 0.1, 0.1);
    for (const q of keeperPiles(P, g)) opPole(B, [q.x, Math.max(-1.2, q.gy), q.z], [q.x, q.top, q.z], q.r * 1.1, 4, st.dark, fresh, q.r * 1.1, false);
  } else {   // (the jetty itself is islands/cays.js's: the new planks on it, and the fresh piles)
    const Y = 1.15, fresh = new THREE.Color('#d9c29a'); for (let s = 1.5; s < P.len - 1; s += 2.6 + (Math.floor(s) % 3) * 0.7) { const h = 0.11 + 0.1 * ((Math.floor(s * 3.1) % 3) / 2), z = P.z + s; opFace(B, [[P.x - 1.02, Y, z + h], [P.x + 1.02, Y, z + h], [P.x + 1.02, Y, z - h], [P.x - 1.02, Y, z - h]], fresh); }
    for (let s = 4; s < P.len - 2; s += 9.6) for (const u of [-1.2, 1.2]) opPole(B, [P.x + u, Math.max(-1.2, Math.min(g(P.x + u, P.z + s), 0.4) - 0.3), P.z + s], [P.x + u, Y + 0.3, P.z + s], 0.15, 4, st.wood, st.wood);
  }
  if (st.base === 'stone') { const x = P.x - Math.sin(P.a) * 0.9, z = P.z - Math.cos(P.a) * 0.9; B.box(x, 0.35, z, 1.6, 1.1, 2.2, P.a, mix(st.stone, st.stoneD, 0.4)); }   // where it leaves the shore
  { const J = jettyLamp(P), [ax, az] = frameOf(J, J.a)(-0.4, 0); opPole(B, [J.x, J.y - 0.2, J.z], [J.x, J.y + 2.3, J.z], 0.07, 3, st.dark); opTurn(B, ax, az, [[0.13, J.y + 1.7, st.iron], [0.13, J.y + 2.15, st.iron]], 4); }
  if (has('hut')) {
    const D = DIM.hut, Lv = hutLevels(P, g), { F, fy, lo } = Lv, solid = st.base === 'stone' || st.base === 'coral', post = solid ? mix(st.stone, st.stoneD, 0.4) : st.dark, wall = mix(st.wall === 'stone' ? mix(st.stone, st.wood, 0.55) : st.wood, st.dark, 0.14), at = (u, y, v) => opAt(F, u, y, v);
    opFarHouse(B, F, { w: D.w + 0.1, d: D.d + 0.1, y0: solid ? lo - 0.2 : fy - 0.15, wallTop: fy + D.wall, rise: D.rise || 1.25, over: 0.45, wall, roof: mix(st.thatch, st.thatchD, 0.3), edge: mix(st.thatch, st.dark, 0.35), t: 0.2 });
    if (!solid) for (const u of [-1, 1]) for (const v of [-D.d / 2 - D.porch + 0.1, D.d / 2 - 0.1]) { const [x, z] = F(u * (D.w / 2 - 0.1), v); opPole(B, [x, g(x, z) - 0.2, z], [x, fy, z], 0.12, 4, post); }
    B.box(...at(0, fy - 0.08, -D.d / 2 - D.porch / 2), D.w + 0.2, solid ? 0.16 : 0.18, D.porch, hry, mix(st.deck, st.dark, 0.2));
    if (solid) { const y = (fy - 0.15 + lo - 0.2) / 2; B.box(...at(0, y, -D.d / 2 - D.porch / 2), D.w, fy - 0.15 - lo + 0.2, D.porch - 0.05, hry, post); }
    const pr = D.rise ? { v0: -1.2, y0: fy + D.wall + D.rise * (1 - 1.2 / (D.d / 2)), v1: -D.d / 2 - D.porch - 0.32 } : null, pz = -D.d / 2 - D.porch + 0.1;   // (a hut whose front slope runs on over its porch)
    if (pr) {
      const y1 = pr.y0 + (pr.v1 - pr.v0) * 0.24, t = 0.17, hx = D.w / 2 + 0.44, rf = mix(st.thatch, st.thatchD, 0.3), ed = mix(st.thatch, st.dark, 0.35);
      opFace(B, [at(hx, y1 + t, pr.v1), at(-hx, y1 + t, pr.v1), at(-hx, pr.y0 + t, pr.v0), at(hx, pr.y0 + t, pr.v0)], rf); opFace(B, [at(-hx, y1, pr.v1), at(hx, y1, pr.v1), at(hx, pr.y0, pr.v0), at(-hx, pr.y0, pr.v0)], ed); opFace(B, [at(hx, y1, pr.v1), at(-hx, y1, pr.v1), at(-hx, y1 + t, pr.v1), at(hx, y1 + t, pr.v1)], ed);
      for (const q of [-1, 1]) { const e = [at(q * hx, y1, pr.v1), at(q * hx, y1 + t, pr.v1), at(q * hx, pr.y0 + t, pr.v0), at(q * hx, pr.y0, pr.v0)]; opFace(B, q > 0 ? e : e.reverse(), ed); }
    }
    for (const u of [-1, 1]) opPole(B, at(u * (D.w / 2 - 0.05), fy, pz), at(u * (D.w / 2 - 0.05), pr ? pr.y0 + (pz - pr.v0) * 0.24 : fy + D.wall - 0.5, pz), 0.08, 4, st.dark);
    { const c = D.rise ? mix(st.soot, st.woodL, 0.25) : st.woodL, v = -D.d / 2 - 0.09; opFace(B, [at(0.5, fy, v), at(-0.5, fy, v), at(-0.5, fy + 1.88, v), at(0.5, fy + 1.88, v)], c); }   // the doorway
    { const [x, z] = F(-D.w / 2 - 0.48, D.d / 2 - 0.35); B.box(x, g(x, z) + 0.38, z, 0.55, 0.85, 0.55, hry, D.rise ? mix(st.wood, st.dark, 0.2) : st.dark); }   // the water butt
    { const A = Lv.at || ((r) => [0, Lv.front - r]), n = Lv.n, w = Lv.hw || 0.55, side = (r, s, y) => { const [u, v] = A(r); return Lv.dir ? at(u, y, v + s * w) : at(u + s * w, y, v); }, y1 = fy - 0.02, y0 = Math.min(Lv.gF, fy - 0.1), L = n * 0.3, sc = solid ? st.stone : st.deck, sg = Lv.dir > 0 ? -1 : 1;
      const q = [side(L, sg, y0), side(L, -sg, y0), side(0, -sg, y1), side(0, sg, y1)]; opFace(B, q, mix(sc, st.dark, 0.15)); for (const s of [-1, 1]) opBoth(B, [side(L, s, y0), side(0, s, y1), side(0, s, y0 - 0.1)], mix(sc, st.dark, 0.3)); }
  }
  // the paths: logs across the steep of them (their stakes left out), or stepping stones all the way (logSteps' own rule)
  {
    const slabs = st.base === 'stone' || st.base === 'coral', from = (Q, d) => { const [x, z] = frameOf(Q, hry)(0, -d); return { x, z }; }, Lv = has('hut') ? hutLevels(P, g) : null, foot = Lv && ((q) => ({ x: q[0], z: q[1] }))(Lv.F(...(Lv.door || [0, Lv.front - 0.3 * Lv.n - 0.3])));
    const path = (a, b, seed) => {
      const L = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, r = Math.atan2(ux, uz); if (L < 1.5) return;
      for (let t = 0.6; t < L - 0.6; t += 0.8) {
        const x = a.x + ux * t, z = a.z + uz * t, y = g(x, z), steep = Math.abs(g(x + ux * 0.8, z + uz * 0.8) - y) >= 0.24;
        if (!slabs) { if (steep) B.box(x, y + 0.03, z, 1.1, 0.16, 0.22, r, st.dark); continue; }
        const o = steep ? 0 : (hh(seed, t) - 0.5) * 0.5, F = frameOf({ x: x + uz * o, z: z - ux * o }, r + (hh(t, seed) - 0.5) * (steep ? 0.2 : 0.9)), w = steep ? 0.6 : 0.31, h = y + (steep ? 0.14 : 0.07), q = [[-w, 0.24], [w, 0.24], [w, -0.24], [-w, -0.24]];
        opFace(B, q.map(([u, v]) => opAt(F, u, h, v)), st.stone); if (steep) opFace(B, [opAt(F, -w, h - 0.24, -0.24), opAt(F, -w, h, -0.24), opAt(F, w, h, -0.24), opAt(F, w, h - 0.24, -0.24)], st.stoneD);
      }
    };
    if (foot) path({ x: P.x - Math.sin(P.a) * 1.5, z: P.z - Math.cos(P.a) * 1.5 }, foot, 1);
    if (foot && has('stall')) path(foot, from(P.stall, 1.4), 2); if (foot && has('store')) path(foot, from(P.store, 1.8), 3); if (has('smoke')) path(from(P.store, 1.8), from(P.smoke, 1.8), 4);
  }
  if (has('stall')) {
    const { F, gy, L } = stallAt(P.stall, hry, g), at = (u, y, v) => opAt(F, u, gy + y, v), y0 = Math.min(L.lo, gy) - 0.1;
    B.box(...opAt(F, 0, (y0 + gy + 0.9) / 2, 0), 2.5, gy + 0.9 - y0, 0.84, hry, mix(st.woodL, st.dark, 0.2)); opFace(B, [at(1.2, 0.78, -0.46), at(-1.2, 0.78, -0.46), at(-1.2, 1.0, -0.02), at(1.2, 1.0, -0.02)], mix(ICE, st.fishB, 0.35));
    for (const u of [-1.3, 1.3]) for (const [v, h] of [[-0.72, 2.2], [0.92, 2.66]]) { const [x, z] = F(u, v); opPole(B, [x, Math.min(g(x, z), gy) - 0.1, z], [x, gy + h, z], 0.075, 4, st.dark); }
    for (let k = 0; k < 5; k++) { const a = -1.5 + 0.6 * k, b = a + 0.6, c = k & 1 ? st.stripe : mix(st.cloth, st.stripe, 0.12), q = [at(a, 2.05, -1.04), at(a, 2.4, 0.1), at(b, 2.4, 0.1), at(b, 2.05, -1.04)], r = [at(a, 2.4, 0.1), at(a, 2.73, 1.02), at(b, 2.73, 1.02), at(b, 2.4, 0.1)]; for (const e of [q, r]) opFace(B, e, c); }
    opFace(B, [at(-1.5, 2.04, -1.04), at(1.5, 2.04, -1.04), at(1.5, 2.72, 1.02), at(-1.5, 2.72, 1.02)], mix(st.cloth, st.dark, 0.5)); opBoth(B, [at(1.5, 1.86, -1.06), at(-1.5, 1.86, -1.06), at(-1.5, 2.06, -1.04), at(1.5, 2.06, -1.04)], mix(st.cloth, st.stripe, 0.45));
    opBoth(B, [at(-0.62, 2.72, -0.74), at(-0.05, 2.52, -0.74), at(0.42, 2.7, -0.74), at(0.42, 2.76, -0.74), at(-0.05, 2.96, -0.74)], st.stripe);
    for (const [u, v, s, h, c] of [[1.72, -0.22, 0.58, 0.86, st.woodL], [-1.72, 0.1, 0.5, 0.8, st.wood]]) { const [x, z] = F(u, v); B.box(x, g(x, z) + h / 2 - 0.04, z, s, h, s, hry, mix(c, st.dark, 0.15)); }
  }
  if (has('store')) {
    const D = DIM.store, { F, L, fy, front, n } = storeAt(P.store, hry, g), w = D.w / 2, d = D.d / 2, F2 = (u, v) => F(v, -u), at = (u, y, v) => opAt(F, u, fy + y, v), tar = mix(st.tar, st.dark, 0.4);
    B.box(...opAt(F, 0, (L.lo - 0.1 + fy) / 2, 0), D.w + 0.1, fy - L.lo + 0.1, D.d + 0.1, hry, mix(st.stone, st.stoneD, 0.35));
    opFarHouse(B, F2, { w: D.d + 0.1, d: D.w, y0: fy, wallTop: fy + 1.72, rise: 1.12, over: 0.28, wall: tar, roof: mix(mix(st.wood, st.tar, 0.35), st.dark, 0.2), edge: mix(st.woodL, st.dark, 0.35), t: 0.09 });
    for (const [u0, u1, v] of [[-0.58, 0, -0.08], [0.7, 1.26, -0.15]]) opFace(B, [at(u1, 0.02, -d + v), at(u0, 0.02, -d + v), at(u0, 1.5, -d + v), at(u1, 1.5, -d + v)], mix(st.stripe, st.dark, 0.15));
    opFace(B, [at(0.3, 1.76, -d - 0.08), at(-0.3, 1.76, -d - 0.08), at(-0.3, 2.26, -d - 0.08), at(0.3, 2.26, -d - 0.08)], st.stripe); opPole(B, at(0, 2.64, -d), at(0, 2.67, -d - 0.92), 0.07, 4, st.woodL, st.wood); opPole(B, at(0, 1.75, -d - 0.78), at(0, 2.6, -d - 0.78), 0.05, 3, st.dark);
    if (n) { const y1 = fy - 0.1, v0 = front - 0.28 * n; opFace(B, [opAt(F, 0.62, L.f(v0), v0), opAt(F, -0.62, L.f(v0), v0), opAt(F, -0.62, y1, front), opAt(F, 0.62, y1, front)], st.stone); for (const s of [-1, 1]) { const t = [opAt(F, s * 0.62, L.f(v0), v0), opAt(F, s * 0.62, y1, front), opAt(F, s * 0.62, L.lo - 0.1, front)]; opFace(B, s > 0 ? t : t.reverse(), st.stoneD); } }
    for (const [u, v, s, h, c] of [[w + 0.42, -0.45, 0.56, 0.88, st.woodL], [w + 0.45, 0.3, 0.6, 0.6, st.woodL], [-w - 0.4, 0.42, 0.48, 0.8, st.wood]]) { const [x, z] = F(u, v); B.box(x, g(x, z) + h / 2 - 0.04, z, s, h, s, hry, mix(c, st.dark, 0.15)); }
  }
  if (has('smoke')) {
    const D = DIM.smoke, { F, L, fy } = smokeAt(P.smoke, hry, g), w = D.w / 2, d = D.d / 2, at = (u, y, v) => opAt(F, u, fy + y, v), shg = mix(mix(st.thatchD, st.dark, 0.3), st.dark, 0.12);
    B.box(...opAt(F, 0, (L.lo - 0.1 + fy + 0.94) / 2, 0), D.w + 0.1, fy + 1.04 - L.lo, D.d + 0.1, hry, mix(st.stone, st.stoneD, 0.35));
    opFarHouse(B, F, { w: D.w, d: D.d, y0: fy + 0.94, wallTop: fy + 1.98, rise: 1.25, over: 0.31, wall: mix(mix(st.dark, st.wood, 0.35), st.soot, 0.2), roof: shg, edge: mix(st.wood, st.dark, 0.5), t: 0.08 });
    const face = (u0, u1, y0, y1, v, c) => opFace(B, [at(u1, y0, v), at(u0, y0, v), at(u0, y1, v), at(u1, y1, v)], c);
    face(-0.4, 0.4, 0.03, 0.62, -d - 0.07, st.soot); face(-0.56, 0.56, 1.02, 1.86, -d - 0.03, mix(st.soot, SMOKED2, 0.35)); for (const s of [-1, 1]) face(s * 0.92 - 0.27, s * 0.92 + 0.27, 1.02, 1.86, -d - 0.11, mix(st.stripe, st.dark, 0.1));
    { const y = fy + 3.01; B.box(...opAt(F, 0, y + 0.26, 0), 1.46, 0.52, 0.46, hry, mix(st.soot, st.wood, 0.3)); for (const s of [-1, 1]) { const q = [opAt(F, -0.86, y + 0.44, s * 0.4), opAt(F, 0.86, y + 0.44, s * 0.4), opAt(F, 0.86, y + 0.84, 0), opAt(F, -0.86, y + 0.84, 0)]; opFace(B, s > 0 ? q : q.reverse(), shg); } }
    { const u = w + 0.62, yt = Math.max(g(...F(u, -0.85)), g(...F(u, 0.85))) + 1.66; for (const v of [-0.85, 0.85]) { const [x, z] = F(u, v); opPole(B, [x, g(x, z) - 0.1, z], [x, yt + 0.1, z], 0.06, 3, st.dark); } for (const y of [yt, yt - 0.5]) opBoth(B, [opAt(F, u, y - 0.4, -0.75), opAt(F, u, y - 0.4, 0.75), opAt(F, u, y, 0.75), opAt(F, u, y, -0.75)].map((p) => p), mix(SMOKED, st.basket, 0.3)); }
    { const u = -w - 0.3, [x, z] = F(u, 0); B.box(x, g(x, z) + 0.36, z, 0.48, 0.8, 1.4, hry, mix(st.wood, st.woodL, 0.4)); }
  }
  if (has('beacon')) {
    const Q = P.beacon, F = frameOf(Q, P.a), at = (u, y, v) => opAt(F, u, Q.y + y, v), onDeck = Q.y - g(Q.x, Q.z) > 1.2, top0 = onDeck ? 0.55 : 0.85, yT = BEACON.deck, sq = Math.SQRT2;
    if (onDeck) B.box(...at(0, 0.3, 0), 1.35, 0.6, 1.35, P.a, mix(st.dark, st.stone, 0.4)); else { let lo = 0; for (let k = 0; k < 6; k++) lo = Math.min(lo, g(Q.x + Math.sin(k / 6 * TAU), Q.z + Math.cos(k / 6 * TAU)) - Q.y); lo = Math.max(lo - 0.15, -2.6); opTurn(B, Q.x, Q.z, [[Math.min(1.42, 0.78 + (top0 - lo) * 0.27), Q.y + lo, st.stone], [0.76, Q.y + top0, mix(st.stone, st.stoneD, 0.35)]], 7); }
    for (const s of [-1, 1]) for (const t of [-1, 1]) opPole(B, at(s * 0.52, top0 - 0.1, t * 0.52), at(s * 0.44, 2.45, t * 0.44), 0.085, 3, st.dark);
    const pr = (yT - 0.16 - 2.42) / 3, half = (y) => 0.6 - 0.17 * (y - top0) / (yT - top0);
    for (let k = 0; k < 3; k++) { const y0 = 2.42 + pr * k, y1 = y0 + pr; opTurn(B, Q.x, Q.z, [[half(y0) * sq, Q.y + y0, st.dark], [half(y1) * sq, Q.y + y1, mix(k & 1 ? st.cloth : st.stripe, st.dark, 0.1)]], 4, P.a); }
    B.box(...at(0, yT + 0.02, 0), 1.44, 0.12, 1.44, P.a, mix(st.deck, st.dark, 0.1)); for (const s of [-1, 1]) for (const [a, b] of [[[s, -1], [s, 1]], [[-1, s], [1, s]]]) { if (a[1] === -1 && b[1] === -1) continue; opPole(B, at(a[0] * 0.68, yT + 0.58, a[1] * 0.68), at(b[0] * 0.68, yT + 0.58, b[1] * 0.68), 0.035, 3, st.woodL); }
    opTurn(B, Q.x, Q.z, [[0.31 * sq, Q.y + yT, st.cloth], [0.31 * sq, Q.y + BEACON.lamp - 0.3, st.cloth], [0.31 * sq, Q.y + BEACON.lamp + 0.3, mix(st.glass, st.iron, 0.4)], [0.62, Q.y + BEACON.lamp + 0.3, st.stripe], [0.09, Q.y + BEACON.lamp + 0.82, st.stripe], [0.12, Q.y + BEACON.lamp + 0.98, GILT], [0.01, Q.y + BEACON.lamp + 1.12, GILT]], 4, P.a);
  }
  return B.geometry();
}
/**
 * What is solid at an outpost for someone on foot (world.boxesNear, world.obstaclesNear): { boxes: [{ x, z, hw, hd, rot }],
 * obs: [{ x, z, r }] }. The same footprints the meshes are drawn with; pure, so node tests read it.
 */
export function outpostColliders(P, built, g) {
  const boxes = [], obs = [], has = (s) => built.includes(s), hry = P.keeper ? -Math.PI / 2 : P.a + Math.PI;
  const put = (Q, lx0, lx1, lz0, lz1) => { const [x, z] = frameOf(Q, hry)((lx0 + lx1) / 2, (lz0 + lz1) / 2); boxes.push({ x, z, hw: (lx1 - lx0) / 2, hd: (lz1 - lz0) / 2, rot: hry }); };
  const post = (Q, lx, lz, r) => { const [x, z] = frameOf(Q, hry)(lx, lz); obs.push({ x, z, r }); };
  if (has('jetty') && !P.keeper) {
    const dx = Math.sin(P.a), dz = Math.cos(P.a), tx = Math.cos(P.a), tz = -Math.sin(P.a);
    obs.push({ x: P.end.x, z: P.end.z, r: 0.18 });
    for (let s = -1.5; s <= P.len + 0.01; s += 3) for (const side of [-0.85, 0.85]) obs.push({ x: P.x + dx * s + tx * side, z: P.z + dz * s + tz * side, r: 0.12 });
  }
  if (has('hut')) {
    const D = DIM.hut, Lv = hutLevels(P, g), steps = Lv.front - 0.3 * Lv.n;
    put(P.hut, -D.w / 2 - 0.1, D.w / 2 + 0.1, steps, D.d / 2 + 0.1);
    post(P.hut, -D.w / 2 - 0.45, D.d / 2 - 0.35, 0.35);   // the water butt
  }
  if (has('stall')) {   // the counter, reached from in front between the posts; you can walk round behind it
    put(P.stall, -1.32, 1.32, -0.56, 0.46);
    for (const u of [-1.3, 1.3]) for (const v of [-0.72, 0.92]) post(P.stall, u, v, 0.1);
    post(P.stall, 1.72, -0.22, 0.38); post(P.stall, -1.72, 0.1, 0.3);
  }
  if (has('store')) {
    const D = DIM.store, w = D.w / 2, d = D.d / 2, A = storeAt(P.store, hry, g); put(P.store, -w - 0.1, w + 0.1, -d - 0.2, d + 0.1);
    for (let k = 0; k < A.n; k++) for (const u of [-0.32, 0.32]) post(P.store, u, A.front - 0.14 - 0.28 * k, 0.3);   // the steps up to its door
    post(P.store, w + 0.42, -0.45, 0.37); post(P.store, w + 0.45, 0.3, 0.38); post(P.store, -w - 0.4, 0.42, 0.3); post(P.store, -w - 0.4, -0.45, 0.2);
  }
  if (has('smoke')) {
    const D = DIM.smoke, w = D.w / 2, d = D.d / 2; put(P.smoke, -w - 0.1, w + 0.1, -d - 0.15, d + 0.1);
    for (const v of [-0.85, -0.3, 0.3, 0.85]) post(P.smoke, w + 0.62, v, Math.abs(v) > 0.5 ? 0.26 : 0.16);   // the rack
    for (const v of [-0.55, 0, 0.55]) post(P.smoke, -w - 0.3, v, 0.3);   // the split wood
  }
  if (has('beacon')) obs.push({ x: P.beacon.x, z: P.beacon.z, r: P.keeper ? BEACON.rDeck + 0.04 : BEACON.r });
  if (has('jetty')) { const J = jettyLamp(P); obs.push({ x: J.x, z: J.z, r: 0.09 }); }
  return { boxes, obs };
}

// ───────────────────────── The module ─────────────────────────
export function createOutposts({ scene, world, state, player, boat, market, camera, home = null }) {
  const O = () => { if (!state.g.outposts || state.g.outposts.v !== 1) state.g.outposts = cleanOutposts(state.g.outposts); return state.g.outposts; };
  state.on('load', () => { state.g.outposts = cleanOutposts(state.g.outposts); moveMats(); rebuildAll(); refreshMap(); });
  const g = (x, z) => world.groundAt(x, z);
  const say = (text) => { if (player && player.say) player.say(text); else state.emit('message', text); };

  // place every site once (from the table when the ground is the table's; else a few thousand ground samples per island, at start)
  const sites = [];
  for (const S of SITES) {
    const I = ISLANDS.find((i) => i.id === S.island); if (!I) continue;
    let P = null; try { P = placeSite(g, I, S); } catch (e) { console.warn(`outposts: ${S.id} not placed (${e.message})`); }
    if (!P) { console.info(`outposts: no landing passed the checks on ${I.name}, ${S.name} is left out`); continue; }
    sites.push({ ...S, islandName: I.name, ...P, mesh: null, glow: null, lights: null, points: null, near: null, far: null, panes: null, key: '', col: null, colKey: null });
  }
  const byId = Object.fromEntries(sites.map((s) => [s.id, s]));
  // co-op (coophome.js): a guest sees the host's outposts (hostBuilt), and may sell at their stalls; only the host builds and stores
  let hostBuilt = null, hostSig = '', coopT = 0;
  const builtOf = (id) => (hostBuilt ? hostBuilt[id] || [] : (O().sites[id] && O().sites[id].built) || []);
  const has = (id, step) => builtOf(id).includes(step);

  // ---- meshes ----
  const mat = makeToonMaterial({ vertexColors: true });
  // the lit panes and the light on the ground, one mesh a site: added over the dark glass and the boards (home.js glowMat)
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const haloTex = (() => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
    const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,220,150,1)'); gr.addColorStop(0.3, 'rgba(255,190,100,0.5)'); gr.addColorStop(1, 'rgba(255,170,80,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv);
  })();
  function dropLights(s) {
    if (s.lights) { scene.remove(s.lights); s.lights.geometry.dispose(); s.lights = null; }
    if (s.points) { scene.remove(s.points.mesh); s.points.geo.dispose(); s.points = null; }
  }
  function dropMesh(s) {
    if (s.mesh) { scene.remove(s.mesh); s.mesh = null; for (const k of ['near', 'far']) if (s[k]) { s[k].dispose(); s[k] = null; } }
    dropLights(s);
    if (s.glow) { scene.remove(s.glow); for (const o of s.glow.children) o.material.dispose(); s.glow = null; }
    s.key = ''; s.panes = null;
  }
  // one mesh a site, its geometry the full one or the far one (setLod); the full one is built when you first come that near
  function makeMesh(s) {
    const built = builtOf(s.id), key = built.join(',') || '-';
    if (s.mesh && s.key === key) return;
    dropMesh(s);
    s.key = key; s.detail = 'far'; s.far = buildOutpostFar(s, built, g);
    const m = new THREE.Mesh(s.far, mat);
    m.name = 'tw-outpost-' + s.id; m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    scene.add(m); s.mesh = m; setLod(s);
    if (built.includes('beacon') && haloTex) {   // the beacon's halo, seen for miles; the lamp's own panes are in the lights mesh
      const G = new THREE.Group(); G.position.set(s.beacon.x, s.beacon.y + BEACON.lamp, s.beacon.z);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: '#ffcf80', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.scale.setScalar(9); G.add(sp);
      G.visible = false; scene.add(G); s.glow = G;
    }
  }
  function nearGeo(s) { if (!s.near) { const log = paneLog = []; try { s.near = buildOutpostGeometry(s, builtOf(s.id), g); } finally { paneLog = null; } s.panes = log; } return s.near; }
  // The full mesh or the far one, by how big the site looks: its distance, less when a lens is up (birding.js narrows camera.fov). The
  // swap is well past the sun's near shadow box (lod.js shadowHalf, 90 m), so no shadow changes with it.
  const FOV0 = Math.tan(38 * Math.PI / 360);   // index.html's camera
  function setLod(s) {
    const d = (s.d ?? 0) * (camera && camera.fov ? Math.min(1, Math.tan(camera.fov * Math.PI / 360) / FOV0) : 1);
    const want = d < (s.detail === 'near' ? OUTPOST.lodBack : OUTPOST.lodD) ? 'near' : 'far';
    if (want !== s.detail) { s.detail = want; s.mesh.geometry = want === 'near' ? nearGeo(s) : s.far; }
  }
  // the night's lights: made at the first dusk near the site, shown from dusk to dawn
  function makeLights(s) {
    nearGeo(s); const L = buildOutpostLights(s, builtOf(s.id), g, s.panes), geo = new THREE.BufferGeometry();   // (the full mesh knows where the panes are; kept for when you land)
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...L.glass.pos, ...L.glow.pos], 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute([...L.glass.lit, ...L.glow.lit], 3));
    const m = new THREE.Mesh(geo, lightMat); m.name = 'tw-outpost-lights-' + s.id; m.renderOrder = 2; m.castShadow = m.receiveShadow = false; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); s.lights = m;
    s.points = lightsLayer(L.points, 'tw-outpost-lamps-' + s.id); s.points.k = -1; scene.add(s.points.mesh);
  }
  function rebuildAll() { for (const s of sites) if (s.mesh) { dropMesh(s); } }

  // ---- walking on the jetty: its deck chains into world.walkHeight ----
  if (world.walkHeight) {
    const wh = world.walkHeight.bind(world);
    world.walkHeight = (x, z) => {
      for (let i = 0; i < sites.length; i++) {
        const s = sites[i]; if (!s.key || s.key === '-') continue;
        const ox = x - s.x, oz = z - s.z, u = ox * Math.sin(s.a) + oz * Math.cos(s.a), v = ox * Math.cos(s.a) - oz * Math.sin(s.a);
        if (u > -3.2 && u < s.len + 0.2 && Math.abs(v) < 0.95) { const gy = wh(x, z); return Math.max(gy, OUTPOST.deckY + 0.08); }
      }
      return wh(x, z);
    };
  }

  // ---- what is solid on foot (S-06, Phase 14): the buildings' walls and the posts, chained into the world's lists ----
  const colOf = (s) => { const b = builtOf(s.id), k = b.join(','); if (s.colKey !== k) { s.colKey = k; s.col = outpostColliders(s, b, g); } return s.col; };
  const nearOp = (s, x, z, r) => Math.abs(x - s.hut.x) < 60 + r && Math.abs(z - s.hut.z) < 60 + r;
  if (world.boxesNear) { const o = world.boxesNear.bind(world); world.boxesNear = (x, z, r) => { const out = o(x, z, r); for (const s of sites) if (nearOp(s, x, z, r)) { const L = colOf(s).boxes; for (let i = 0; i < L.length; i++) { const q = L[i]; if (Math.abs(x - q.x) < q.hw + q.hd + r && Math.abs(z - q.z) < q.hw + q.hd + r) out.push(q); } } return out; }; }
  if (world.obstaclesNear) { const o = world.obstaclesNear.bind(world); world.obstaclesNear = (x, z, r) => { const out = o(x, z, r); for (const s of sites) if (nearOp(s, x, z, r)) { const L = colOf(s).obs; for (let i = 0; i < L.length; i++) { const q = L[i]; if (Math.abs(x - q.x) < q.r + r && Math.abs(z - q.z) < q.r + r) out.push(q); } } return out; }; }

  // ---- E at an outpost: at the foot of the hut's steps (the hut itself is solid) ----
  for (const s of sites) { const L = hutLevels(s, g), [x, z] = L.F(0, L.front - 0.3 * L.n - 0.9); s.door = { x, z }; }
  for (const s of sites) {
    state.addInteractable({ id: 'outpost-' + s.id, x: s.door.x, z: s.door.z, r: OUTPOST.useR, label: `E ${s.name}: build, trade and rest`,
      enabled: () => !(has(s.id, 'hut') && night()), use: () => api.onOpen && api.onOpen(s.id) });
    state.addInteractable({ id: 'outpost-root-' + s.id, x: s.x, z: s.z, r: 3.5, label: `E ${s.name}: build, trade and rest`,
      enabled: () => true, use: () => api.onOpen && api.onOpen(s.id) });
    state.addInteractable({ id: 'outpost-bed-' + s.id, x: s.door.x, z: s.door.z, r: OUTPOST.useR, label: 'E sleep in the hut until morning',
      enabled: () => has(s.id, 'hut') && night(), use: () => api.onSleep && api.onSleep({ ashore: true, site: s.id }) });
  }
  const night = () => { const h = state.hour(); return h >= 18 || h < 5; };

  // ---- the map: built outposts as huts, sites you could build on as a dashed mark (once you have been near the site) ----
  function refreshMap() {
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const L = world.mapPlaces; for (let i = L.length - 1; i >= 0; i--) if (L[i].outpost) L.splice(i, 1);
    for (const s of sites) {
      const b = builtOf(s.id);
      if (b.length) L.push({ id: 'op-' + s.id, kind: b.includes('beacon') ? 'light-lit' : 'hut', name: s.name, x: s.hut.x, z: s.hut.z, outpost: true });
      else if (tipsOf(state).outposts[s.id]) L.push({ id: 'op-' + s.id, kind: 'landmark-rumour', name: `${s.name} (outpost site)`, x: s.x, z: s.z, outpost: true, always: true });   // marked once you have been near it (tips.js)
    }
  }
  refreshMap();

  // ---- materials: one store, home.js's. Without home.js (node) they stay in state.g.outposts.mats ----
  const H = () => { const h = home || (typeof window !== 'undefined' && window.__tw && window.__tw.home) || null; return h && typeof h.addMaterial === 'function' && typeof h.materials === 'function' ? h : null; };
  function moveMats() {   // an older save's outpost materials go into home's store, once
    const h = H(); if (!h) return; const M = O().mats; let any = false;
    for (const k of Object.keys(MATERIALS)) if ((M[k] | 0) > 0) { h.addMaterial(MAT_HOME[k], M[k] | 0); M[k] = 0; any = true; }
    if (any) state.emit('change');
  }
  const mats = {
    get() { const h = H(); if (!h) return { ...O().mats }; moveMats(); const hm = h.materials(), o = {}; for (const k of Object.keys(MATERIALS)) o[k] = hm[MAT_HOME[k]] | 0; return o; },
    add(m) {
      const h = H();
      if (h) { moveMats(); for (const k of Object.keys(MATERIALS)) if (m && m[k] > 0) h.addMaterial(MAT_HOME[k], Math.round(m[k])); }
      else { const M = O().mats; for (const k of Object.keys(MATERIALS)) if (m && m[k] > 0) M[k] = (M[k] | 0) + Math.round(m[k]); }
      state.emit('change');
    },
    take(m) {
      const have = mats.get(); for (const k of Object.keys(MATERIALS)) if (m && m[k] > 0 && (have[k] | 0) < m[k]) return false;
      const h = H();
      for (const k of Object.keys(MATERIALS)) if (m && m[k] > 0) { if (h) h.addMaterial(MAT_HOME[k], -m[k]); else O().mats[k] -= m[k]; }
      state.emit('change'); return true;
    },
  };
  moveMats();   // a save loaded before this module was made

  // ---- near ----
  function siteNear(x, z, r = OUTPOST.reach) {
    let best = null, bd = Infinity;
    for (const s of sites) { const d = Math.min(Math.hypot(x - s.x, z - s.z), Math.hypot(x - s.hut.x, z - s.hut.z), Math.hypot(x - s.berth.x, z - s.berth.z)); if (d <= r && d < bd) { bd = d; best = s; } }
    return best;
  }
  function berthNear(x, z, r) {
    for (const s of sites) if (has(s.id, 'jetty')) {
      const ox = x - s.x, oz = z - s.z, u = ox * Math.sin(s.a) + oz * Math.cos(s.a), v = ox * Math.cos(s.a) - oz * Math.sin(s.a);
      if ((u > 0 && u < s.len + r && Math.abs(v) < r) || Math.hypot(x - s.berth.x, z - s.berth.z) < r) return s;
    }
    return null;
  }
  const isSolo = () => { const n = window.__tw && window.__tw.net; return !n || !n.mode || n.mode === 'solo'; };
  const nearSite = (id) => { const s = byId[id]; if (!s) return false; const p = player.position, b = boat.position;
    return Math.min(Math.hypot(p.x - s.hut.x, p.z - s.hut.z), Math.hypot(b.x - s.x, b.z - s.z), Math.hypot(p.x - s.x, p.z - s.z)) <= OUTPOST.reach; };

  const view = () => ({ sites: O().sites, mats: mats.get() });   // the rules see the one store
  function quote(id, step) {
    if (hostBuilt) return { ok: false, coins: STEP[step] ? STEP[step].coins : 0, mats: { ...(STEP[step] ? STEP[step].mats : {}) }, hours: STEP[step] ? STEP[step].hours : 0, step: STEP[step], reason: 'The host builds the outposts in a co-op game. You can sell your catch at their stalls.' };
    return quoteStep(view(), id, step, { money: state.g.money, near: nearSite(id), solo: isSolo() || (coopHub.inst && coopHub.inst.mode === 'host') });
  }
  function build(id, step) {
    const q = quote(id, step); if (!q.ok) return q;
    if (!mats.take(q.mats)) return { ...q, ok: false, reason: 'Not enough materials.' };
    state.addMoney(-q.coins); applyStep({ sites: O().sites, mats: {} }, id, step);
    makeMesh(byId[id]); refreshMap(); state.emit('change');
    return q;
  }

  // ---- storage ----
  const storeKg = (id) => ((O().sites[id] && O().sites[id].store) || []).reduce((a, f) => a + (f.weight || 0), 0);
  function store(id, items) {
    if (hostBuilt) return { ok: false, text: 'The store shed is the host\'s. Keep your fish in your own bag and hold.' };
    if (!has(id, 'store')) return { ok: false, text: 'Build the store shed first.' };
    const s = O().sites[id]; let n = 0;
    for (const f of items) {
      if (storeKg(id) + f.weight > OUTPOST.storeKg) break;
      if (!state.removeFish([f.id])) continue;
      f.storedAt = state.g.day * 1e6 + state.g.time;   // when it went in (the smokehouse stops the clock on it)
      s.store.push(f); n++;
    }
    state.emit('change'); state.save();
    return { ok: n > 0, text: n ? `Left ${n} fish in the store at ${byId[id].name}.` : `The store is full: it holds ${OUTPOST.storeKg} kg.` };
  }
  const DAYS = 20 * 60;   // state.js DAY_SECONDS
  function unstore(id, ids) {
    const s = O().sites[id]; if (!s) return { ok: false, text: 'Nothing is stored here.' };
    const smoked = has(id, 'smoke'); let n = 0;
    for (const fid of ids) {
      const i = s.store.findIndex((f) => f.id === fid); if (i < 0) continue;
      if (state.bagFull()) break;
      const f = s.store[i];
      if (smoked && Number.isFinite(f.storedAt)) {   // hanging in the smoke: it comes out as fresh as it went in
        const inDay = Math.floor(f.storedAt / 1e6), inTime = f.storedAt - inDay * 1e6;
        const held = (state.g.day - inDay) * DAYS + (state.g.time - inTime);
        let t = (f.caughtTime || 0) + held, d = f.caughtDay || 1; while (t >= DAYS) { t -= DAYS; d++; }
        f.caughtDay = d; f.caughtTime = t;
      }
      delete f.storedAt;
      s.store.splice(i, 1); state.g.bag.push(f); n++;
    }
    state.emit('change'); state.save();
    return { ok: n > 0, text: n ? `Took ${n} fish from the store into your bag.` : 'Your fish bag is full.' };
  }

  // ---- stall: sell from the bag, and from the hold of a boat at the jetty ----
  const holdHere = (id) => { const s = byId[id]; return !!s && has(id, 'jetty') && Math.hypot(boat.position.x - s.berth.x, boat.position.z - s.berth.z) < 40; };
  const priceOf = (f) => (market && market.price ? market.price(f) : 0);
  const freshOf = (f) => (state.freshness ? state.freshness(f) : 1);
  // Phase 14 (SH-02, SH-05): the stall sells as every buyer does: by kind, one (the least fresh first) or all of a kind, or every fish with
  // one confirm (travel.js draws it). Fish only: treasure and finds have their own rows. It pays the Driftwood Key price (market.js), and
  // a sale there moves that price as a sale at the Key does (state 'sold' with the market id 'home': the falling-price rule).
  /** What the stall buys from you here: { fish, finds }, each least fresh first. The hold counts while the boat lies at the jetty. */
  function stallGoods(id) {
    const out = { fish: [], finds: [] }; if (!has(id, 'stall')) return out;
    for (const where of holdHere(id) ? ['bag', 'hold'] : ['bag']) for (const f of state.g[where] || []) {
      if (state.unsellable && state.unsellable(f)) continue;   // cooking.js: fish only the catch register pays for
      if (f.loot) { if (where === 'bag' && priceOf(f) > 0) out.finds.push(f); } else out.fish.push(f);
    }
    out.fish.sort((a, b) => freshOf(a) - freshOf(b));
    return out;
  }
  /** Sell items at the stall: ids (a list of item ids it buys here), or the old 'bag' / 'hold' (every fish there). -> { ok, text } */
  function sell(id, ids) {
    if (!has(id, 'stall')) return { ok: false, text: 'Build the trading stall first.' };
    const G = stallGoods(id), can = [...G.fish, ...G.finds];
    let items;
    if (ids === 'bag' || ids === 'hold') {
      if (ids === 'hold' && !holdHere(id)) return { ok: false, text: 'Bring the boat to the jetty to sell from the hold.' };
      const set = new Set((state.g[ids] || []).map((f) => f.id)); items = G.fish.filter((f) => set.has(f.id));
    } else { const want = new Set(Array.isArray(ids) ? ids : []); items = can.filter((f) => want.has(f.id)); }
    if (!items.length) return { ok: false, text: 'You have none of those here to sell.' };
    let total = 0; for (const f of items) total += priceOf(f);
    if (state.emit) state.emit('sold', items, 'home', total);   // cooking.js: the Key's moving prices and reputation, as a sale at the Key
    const n = state.removeFish(items.map((f) => f.id)); state.addMoney(total);
    const st = state.g.stats; st.sold = (st.sold ?? 0) + n; st.earned = (st.earned ?? 0) + total;
    state.save();
    const fish = items.every((f) => !f.loot);
    return { ok: true, text: n === 1 ? `Sold ${/^[A-Z][a-z]/.test(items[0].name) ? items[0].name.charAt(0).toLowerCase() + items[0].name.slice(1) : items[0].name} at ${byId[id].name} for ${total} coins.` : `Sold ${n} ${fish ? 'fish' : 'things'} at ${byId[id].name} for ${total} coins.` };
  }

  // ---- per frame ----
  let tick = 0;
  function coop(dt) {
    if ((coopT -= dt) > 0) return; coopT = 1;
    const C = coopHub.inst, m = C ? C.mode : 'solo';
    if (m === 'host') C.publish('op', encodeOutposts(O().sites));
    const hb = m === 'guest' ? decodeOutposts(C.hostW('op')) : null, sig = hb ? JSON.stringify(hb) : '';
    if (sig !== hostSig) { hostSig = sig; hostBuilt = hb; rebuildAll(); refreshMap(); tick = 0; }
  }
  function update(dt, t, focus) {
    coop(dt);
    tick -= dt;
    if (tick <= 0) {
      tick = 0.5;
      const fx = focus ? focus.x : player.position.x, fz = focus ? focus.z : player.position.z;
      for (const s of sites) {
        const d = s.d = Math.hypot(fx - s.x, fz - s.z);
        if (d < OUTPOST.drawNear) makeMesh(s); else if (d > OUTPOST.drawFar && s.mesh) dropMesh(s);
        if (s.mesh) setLod(s);
      }
    }
    const lit = SHARED.night.value > 0.35, k = Math.round(clamp((SHARED.night.value - 0.15) / 0.5, 0, 1) * 20) / 20;   // k: the lamps come up with the dusk, as the Key's do
    if (lightMat.opacity !== k) lightMat.opacity = k;
    for (const s of sites) {
      if (s.glow && s.glow.visible !== lit) s.glow.visible = lit;
      const on = k > 0 && !!s.mesh && s.key !== '-'; if (on && !s.lights) makeLights(s);
      if (!s.lights) continue;
      const near = on && (s.d < OUTPOST.lightD || (!!s.glow && lit)); if (s.lights.visible !== near) s.lights.visible = near;
      const Ly = s.points; if (Ly.mesh.visible !== on) Ly.mesh.visible = on;
      if (on && Ly.k !== k) { Ly.k = k; const a = Ly.attr.array; for (let i = 0; i < a.length; i++) a[i] = Ly.lit[i] * k; Ly.attr.needsUpdate = true; }
    }
  }

  const api = {
    sites, byId, update, siteNear, berthNear, quote, build, store, unstore, sell, stallGoods, holdHere, storeKg, mats, refreshMap,
    built: builtOf, has, nearSite,
    mine: () => sites.filter((s) => has(s.id, 'jetty')),
    onOpen: null, onSleep: null,
    get save() { return O(); },
    debug: { findSite, quoteStep, applyStep, colliders: colOf },
  };
  return api;
}
