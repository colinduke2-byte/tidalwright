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
// Each site in its island's own stuff (the brief for a site is its `where` and the island round it): colours over COL, what the hut
// stands on (base), what covers it (roof) and what its walls are (wall). buildOutpostGeometry hands it to every builder as B.S, and
// boardWall, opening, gableRoof and stoneBase read it there, so a builder gets the site's colours from the helpers without asking.
//   base: 'stilts' | 'stone' | 'coral' | 'piles'     roof: 'thatch' | 'palm' | 'shingle' | 'slate' | 'turf'     wall: 'boards' | 'lap' | 'stone' | 'wattle'
const STYLES = {
  'cay-landing': { base: 'coral', roof: 'shingle', wall: 'lap',      // the keeper's: whitewash and bleached shingle on coral blocks, her lamp-room red
    col: { wood: '#ddd6c4', woodL: '#ebe5d6', dark: '#a89c86', deck: '#c9b48e', thatch: '#c3b69a', thatchD: '#9d9079', stone: '#d8cdb6', stoneD: '#b3a68e', stripe: '#b5493c', cloth: '#f0e8d4', tar: '#8b8577', basket: '#c9a66a' } },
  'lee-berth': { base: 'stilts', roof: 'shingle', wall: 'boards',    // whalers' weathered grey boards and split shingles, a faded sea green
    col: { wood: '#8e8a7f', woodL: '#a39e90', dark: '#5b5850', deck: '#9d988a', thatch: '#7f7a6e', thatchD: '#605c53', stone: '#8d9096', stoneD: '#696d73', stripe: '#4c7a78', cloth: '#d5d2c2', tar: '#3d3e40' } },
  'cinder-shelter': { base: 'stone', roof: 'turf', wall: 'stone',    // black lava stone, charred timber, ember-red cloth
    col: { wood: '#6b4c37', woodL: '#86603f', dark: '#3a2b24', deck: '#7d5f47', thatch: '#8a7a4c', thatchD: '#5f5638', stone: '#4a4446', stoneD: '#2f2b2e', stripe: '#b8502e', cloth: '#d8c4a0', tar: '#2a2424' } },
  'root-landing': { base: 'piles', roof: 'thatch', wall: 'wattle',   // a platform among the mangroves: red-brown poles, green stain, wet thatch
    col: { wood: '#7d6a4a', woodL: '#94805a', dark: '#4c4230', deck: '#8b8259', thatch: '#a39a5c', thatchD: '#75733f', stone: '#7c806c', stoneD: '#5b6150', stripe: '#6f8f4a', cloth: '#d6d2ac', tar: '#38382c', moss: '#5f7a3c' } },
  'kelp-steps': { base: 'stone', roof: 'slate', wall: 'stone',       // cut rock and slate, blue-grey, with a kelp-gold trim
    col: { wood: '#77706a', woodL: '#978b7c', dark: '#454448', deck: '#8b8477', thatch: '#59646f', thatchD: '#414b56', stone: '#8d949a', stoneD: '#636b73', stripe: '#c08a3a', cloth: '#dcd6c4', tar: '#33383e' } },
  'reef-edge-hut': { base: 'stilts', roof: 'palm', wall: 'wattle',   // driftwood and palm on the sand, lagoon-blue cloth
    col: { wood: '#b79b74', woodL: '#cdb48c', dark: '#87694a', deck: '#c4a87c', thatch: '#cdb069', thatchD: '#a78847', stone: '#d9cbaa', stoneD: '#b8a888', stripe: '#2f94a0', cloth: '#f1e6c8', basket: '#d0aa62' } },
};
const _styles = {};
/** The site's style: every COL colour (its own where STYLES says so), and { id, base, roof, wall }. The same object each time. */
export function outpostStyle(P) {
  const id = P && P.id; if (_styles[id]) return _styles[id];
  const T = STYLES[id] || { base: 'stilts', roof: 'thatch', wall: 'boards', col: {} }, S = { ...COL, moss: COL.wood, id, base: T.base, roof: T.roof, wall: T.wall };
  for (const [k, v] of Object.entries(T.col)) S[k] = new THREE.Color(v);
  return (_styles[id] = S);
}
const fract = (x) => x - Math.floor(x);
const hh = (a, b = 0) => fract(Math.sin(a * 127.1 + b * 311.7 + 1.3) * 43758.5453);
const _jc = new THREE.Color();
/** col shaded by up to +-k, the same for the same seed (boards, stones and courses each their own shade). */
const jit = (col, k, s1, s2 = 0) => _jc.copy(col).multiplyScalar(1 + (hh(s1, s2) - 0.5) * 2 * k).clone();
class Builder {
  constructor(S = COL) { this.p = []; this.c = []; this.i = []; this.S = S; }   // S: the site's style (outpostStyle)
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
function buildStall(B, Q, ry, g) {
  const F = frameOf(Q, ry), seed = Q.x * 0.71 + Q.z, gy = Q.y, cH = 1.0;
  // the counter: boards in front, a top, two legs behind
  boardWall(B, F, ry, 'x', -0.4, -1.2, 1.2, gy, cH - 0.06, [], COL.woodL, seed, 0.06);
  for (const s of [-1, 1]) boardWall(B, F, ry, 'z', s * 1.2, -0.4, 0.4, gy, cH - 0.06, [], COL.wood, seed + s, 0.06);
  { const [x, z] = F(0, 0); B.box(x, gy + cH, z, 2.6, 0.08, 0.95, ry, COL.dark); }
  // posts (the back ones taller: the awning runs down to the front) and the awning in stripes, with a scalloped edge
  const fH = 2.15, bH = 2.55;
  for (const [u, v, h] of [[-1.25, -0.5, fH], [1.25, -0.5, fH], [-1.25, 0.95, bH], [1.25, 0.95, bH]]) { const [x, z] = F(u, v), y = Math.min(g(x, z), gy) - 0.25; B.box(x, (y + gy + h) / 2, z, 0.12, gy + h - y, 0.12, ry, COL.dark); }
  const ang = Math.atan2(bH - fH, 1.45), Lw = Math.hypot(1.45, bH - fH) + 0.5;
  for (let k = 0; k < 7; k++) { const u = -1.35 + 0.45 * k, [x, z] = F(u, 0.225); B.box(x, gy + (fH + bH) / 2 + 0.06, z, 0.45, 0.04, Lw, ry, k & 1 ? COL.stripe : COL.cloth, -ang); }
  for (let k = 0; k < 7; k++) { const u = -1.35 + 0.45 * k, [x, z] = F(u, -0.78); B.box(x, gy + fH - 0.05, z, 0.42, 0.2, 0.03, ry, k & 1 ? COL.stripe : COL.cloth); }
  // the catch on the counter, a basket, a hanging scale; crates and a sign board beside it
  for (let k = 0; k < 4; k++) { const [x, z] = F(-0.9 + k * 0.3, -0.1 + (k & 1) * 0.15); B.box(x, gy + cH + 0.08, z, 0.1, 0.07, 0.42, ry + 0.2 * (k - 1.5), k & 1 ? COL.fishB : COL.fish); }
  { const [x, z] = F(0.55, 0.05); B.cyl(x, gy + cH + 0.04, z, 0.24, 0.2, COL.basket, 8); }
  { const [x, z] = F(0.75, -0.42); B.box(x, gy + fH - 0.4, z, 0.02, 0.5, 0.02, ry, COL.iron); B.box(x, gy + fH - 0.65, z, 0.4, 0.03, 0.03, ry, COL.iron); for (const s of [-1, 1]) { const [px, pz] = F(0.75 + s * 0.2, -0.42); B.cyl(px, gy + fH - 0.9, pz, 0.1, 0.03, COL.iron, 6); } }
  for (const [u, v, h, r] of [[1.75, 0.2, 0.55, 0.2], [1.75, 0.2, 0.42, 0.1], [-1.8, 0.4, 0.5, -0.15]]) { const [x, z] = F(u, v); const y = g(x, z); B.box(x, y + (r === 0.1 ? 0.55 + h / 2 : h / 2) - 0.03, z, 0.6, h, 0.5, ry + r, jit(COL.woodL, 0.12, seed, u * 3 + h)); }
  { const [x, z] = F(-1.75, -0.6); const y = g(x, z); B.box(x, y + 0.8, z, 0.09, 1.7, 0.09, ry, COL.dark); B.box(x, y + 1.5, z, 0.75, 0.45, 0.05, ry, COL.stripe); B.box(x, y + 1.5, z - 0.0, 0.62, 0.32, 0.06, ry, COL.cloth); }
}
function buildStore(B, Q, ry, g) {
  const D = DIM.store, F = frameOf(Q, ry), seed = Q.x * 0.53 + Q.z;
  let lo = Infinity, hi = -Infinity; for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = F(u * D.w / 2, v * D.d / 2); const y = g(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const fy = hi + 0.18; stoneBase(B, F, ry, D.w, D.d, lo - 0.15, fy, seed);
  const hF = 1.95, hB = 1.55, h = (v) => hF + (hB - hF) * (v + D.d / 2) / D.d;   // a lean-to: high at the front, low at the back
  const dw = { u0: -0.6, u1: 0.6, y0: 0, y1: 1.7 };
  boardWall(B, F, ry, 'x', -D.d / 2, -D.w / 2, D.w / 2, fy, hF, [dw], COL.tar, seed);
  boardWall(B, F, ry, 'x', D.d / 2, -D.w / 2, D.w / 2, fy, hB, [], COL.tar, seed + 1);
  for (const s of [-1, 1]) boardWall(B, F, ry, 'z', s * D.w / 2, -D.d / 2, D.d / 2, fy, h, [], COL.tar, seed + 2 + s);
  for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const [x, z] = F(u * D.w / 2, v * D.d / 2), hh2 = v < 0 ? hF : hB; B.box(x, fy + hh2 / 2, z, 0.14, hh2, 0.14, ry, COL.dark); }
  // two doors of boards with a Z brace, the wide way in for crates
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) { const [x, z] = F(s * (0.15 + 0.3 * k), -D.d / 2 - 0.05); B.box(x, fy + 0.85, z, 0.29, 1.7, 0.05, ry, jit(COL.wood, 0.1, seed, s * 3 + k)); }
    const [x, z] = F(s * 0.3, -D.d / 2 - 0.09); B.box(x, fy + 0.85, z, 0.08, 1.7, 0.04, ry, COL.dark, 0); B.box(x, fy + 0.3, z, 0.55, 0.08, 0.04, ry, COL.dark); B.box(x, fy + 1.4, z, 0.55, 0.08, 0.04, ry, COL.dark);
  }
  { const [x, z] = F(0, -D.d / 2 - 0.06); B.box(x, fy + 1.8, z, 1.45, 0.1, 0.12, ry, COL.dark); }
  // the roof: one slope of boards, the courses dark with tar
  const run = D.d + 0.6, ang = Math.atan2(hF - hB, D.d), L = run / Math.cos(ang);
  { const [x, z] = F(0, 0); B.box(x, fy + (hF + hB) / 2 + 0.1, z, D.w + 0.5, 0.1, L, ry, COL.dark, ang); }
  for (let k = 0; k < 5; k++) { const v = -D.d / 2 - 0.2 + (D.d + 0.4) * (k + 0.5) / 5, [x, z] = F(0, v); B.box(x, fy + h(v) + 0.17, z, D.w + 0.52, 0.04, 0.1, ry, COL.tar, ang); }
  // crates, a barrel and a fish basket by the side
  for (const [u, v, y, r] of [[D.w / 2 + 0.45, -0.5, 0, 0.1], [D.w / 2 + 0.45, -0.5, 0.55, -0.2], [D.w / 2 + 0.5, 0.25, 0, 0.3]]) { const [x, z] = F(u, v); B.box(x, g(x, z) + y + 0.25, z, 0.6, 0.5, 0.55, ry + r, jit(COL.woodL, 0.12, seed, u + v + y)); }
  { const [x, z] = F(-D.w / 2 - 0.45, -0.4), y = g(x, z); B.cyl(x, y - 0.05, z, 0.3, 0.85, COL.wood, 8, COL.dark); B.cyl(x, y + 0.15, z, 0.315, 0.06, COL.iron); B.cyl(x, y + 0.6, z, 0.315, 0.06, COL.iron); }
  { const [x, z] = F(-D.w / 2 - 0.4, 0.45), y = g(x, z); B.cyl(x, y - 0.03, z, 0.28, 0.3, COL.basket, 8); }
}
function buildSmoke(B, Q, ry, g) {
  const D = DIM.smoke, F = frameOf(Q, ry), seed = Q.x * 0.29 + Q.z;
  let lo = Infinity, hi = -Infinity; for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = F(u * D.w / 2, v * D.d / 2); const y = g(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const fy = hi + 0.12, sH = 0.9, wH = 1.85;
  stoneBase(B, F, ry, D.w, D.d, lo - 0.15, fy + sH, seed);   // stone to waist height, then boards
  const dw = { u0: -0.4, u1: 0.4, y0: 0, y1: 0.9 };
  boardWall(B, F, ry, 'x', -D.d / 2, -D.w / 2, D.w / 2, fy + sH, wH - sH, [dw], COL.dark, seed);
  boardWall(B, F, ry, 'x', D.d / 2, -D.w / 2, D.w / 2, fy + sH, wH - sH, [], COL.dark, seed + 1);
  for (const s of [-1, 1]) boardWall(B, F, ry, 'z', s * D.w / 2, -D.d / 2, D.d / 2, fy + sH, wH - sH, [], COL.dark, seed + 2 + s);
  { const [x, z] = F(0, -D.d / 2 - 0.02); B.box(x, fy + sH / 2 + 0.1, z, 0.8, sH - 0.2, 0.05, ry, COL.soot); }   // the stoke hole, sooty
  opening(B, F, ry, 'x', -D.d / 2, -1, -0.4, 0.4, fy + sH, fy + wH - 0.1, 'door', seed + 3);
  const R = gableRoof(B, F, ry, D.w, D.d, fy + wH, 1.0, COL.thatchD, COL.dark, seed, 0.35);
  // the chimney: stone, up past the ridge at the back end, black at the top
  { const [x, z] = F(D.w / 2 - 0.35, 0.5); for (let y = fy + sH; y < R.ridge + 0.5; y += 0.3) B.box(x, y + 0.15, z, 0.55, 0.28, 0.55, ry + (y * 7 % 1) * 0.05, jit(COL.stone, 0.12, seed, y * 3)); B.box(x, R.ridge + 0.65, z, 0.6, 0.12, 0.6, ry, COL.soot); }
  // a fish rack beside it: two posts, a bar, fish hanging in a row
  { const [ax, az] = F(D.w / 2 + 0.7, -0.9), [bx, bz] = F(D.w / 2 + 0.7, 0.9), ya = g(ax, az), yb = g(bx, bz), yt = Math.max(ya, yb) + 1.7;
    B.box(ax, (ya + yt) / 2 - 0.1, az, 0.1, yt - ya + 0.2, 0.1, ry, COL.dark); B.box(bx, (yb + yt) / 2 - 0.1, bz, 0.1, yt - yb + 0.2, 0.1, ry, COL.dark);
    const [mx, mz] = F(D.w / 2 + 0.7, 0); B.box(mx, yt, mz, 0.07, 0.07, 2.0, ry, COL.wood);
    for (let k = 0; k < 6; k++) { const [fx, fz] = F(D.w / 2 + 0.7, -0.75 + k * 0.3); B.box(fx, yt - 0.3, fz, 0.06, 0.45, 0.13, ry, k & 1 ? COL.basket : new THREE.Color('#8a5a3a')); } }
}
function buildBeacon(B, Q, ry, g) {
  const seed = Q.x * 0.17 + Q.z;
  for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + hh(seed, k), r = 0.45 + 0.2 * hh(k, seed), x = Q.x + Math.sin(a) * r, z = Q.z + Math.cos(a) * r, s = 0.35 + 0.2 * hh(seed + k, 3); B.box(x, g(x, z) + s * 0.35, z, s, s * 0.75, s * 0.9, a, jit(COL.stone, 0.15, seed, k)); }
  for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.4, x = Q.x + Math.sin(a) * 0.25, z = Q.z + Math.cos(a) * 0.25; B.box(x, Q.y + 0.75, z, 0.3, 0.25, 0.3, a, jit(COL.stoneD, 0.15, seed, k + 20)); }
  B.box(Q.x, Q.y + 3, Q.z, 0.22, 5.4, 0.22, ry, COL.dark);
  for (let y = Q.y + 1.1; y < Q.y + 5.4; y += 0.4) { const x = Q.x + Math.sin(ry) * 0.14, z = Q.z + Math.cos(ry) * 0.14; B.box(x, y, z, 0.4, 0.04, 0.05, ry, COL.wood); }   // rungs
  B.box(Q.x, Q.y + 5.6, Q.z, 1.1, 0.1, 0.12, ry, COL.dark);   // the arm, and the lamp's cage on the post's top
  B.box(Q.x, Q.y + 5.75, Q.z, 0.66, 0.08, 0.66, ry, COL.dark);
  for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = Q.x + (Math.cos(ry) * u + Math.sin(ry) * v) * 0.27, z = Q.z + (-Math.sin(ry) * u + Math.cos(ry) * v) * 0.27; B.box(x, Q.y + 6.05, z, 0.05, 0.55, 0.05, ry, COL.iron); }
  B.box(Q.x, Q.y + 6.35, Q.z, 0.72, 0.08, 0.72, ry, COL.iron);
  B.cyl(Q.x, Q.y + 6.39, Q.z, 0.12, 0.22, COL.iron, 6);
}
export function buildOutpostGeometry(P, built, g) {
  const B = new Builder(outpostStyle(P)), a = P.a, dx = Math.sin(a), dz = Math.cos(a), ry = a, has = (s) => built.includes(s);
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
  if (has('stall')) { put(P.stall, -1.3, 1.3, -0.55, 1.0); post(P.stall, 1.75, 0.2, 0.38); post(P.stall, -1.8, 0.4, 0.36); post(P.stall, -1.75, -0.6, 0.12); }
  if (has('store')) { const D = DIM.store; put(P.store, -D.w / 2 - 0.1, D.w / 2 + 0.1, -D.d / 2 - 0.15, D.d / 2 + 0.1); post(P.store, D.w / 2 + 0.45, -0.5, 0.38); post(P.store, D.w / 2 + 0.5, 0.25, 0.38); post(P.store, -D.w / 2 - 0.45, -0.4, 0.33); }
  if (has('smoke')) { const D = DIM.smoke; put(P.smoke, -D.w / 2 - 0.1, D.w / 2 + 0.1, -D.d / 2 - 0.1, D.d / 2 + 0.1); post(P.smoke, D.w / 2 + 0.7, -0.9, 0.1); post(P.smoke, D.w / 2 + 0.7, 0.9, 0.1); }
  if (has('beacon')) obs.push({ x: P.beacon.x, z: P.beacon.z, r: 0.75 });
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
    sites.push({ ...S, islandName: I.name, ...P, mesh: null, glow: null, key: '', col: null, colKey: null });
  }
  const byId = Object.fromEntries(sites.map((s) => [s.id, s]));
  // co-op (coophome.js): a guest sees the host's outposts (hostBuilt), and may sell at their stalls; only the host builds and stores
  let hostBuilt = null, hostSig = '', coopT = 0;
  const builtOf = (id) => (hostBuilt ? hostBuilt[id] || [] : (O().sites[id] && O().sites[id].built) || []);
  const has = (id, step) => builtOf(id).includes(step);

  // ---- meshes ----
  const mat = makeToonMaterial({ vertexColors: true });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.95, fog: false });
  const glowGeo = new THREE.SphereGeometry(0.35, 10, 8);
  const haloTex = (() => {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
    const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,220,150,1)'); gr.addColorStop(0.3, 'rgba(255,190,100,0.5)'); gr.addColorStop(1, 'rgba(255,170,80,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv);
  })();
  function dropMesh(s) {
    if (s.mesh) { scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh = null; }
    if (s.glow) { scene.remove(s.glow); s.glow = null; }
    s.key = '';
  }
  function makeMesh(s) {
    const built = builtOf(s.id), key = built.join(',') || '-';
    if (s.mesh && s.key === key) return;
    dropMesh(s);
    const m = new THREE.Mesh(buildOutpostGeometry(s, built, g), mat);
    m.name = 'tw-outpost-' + s.id; m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    scene.add(m); s.mesh = m; s.key = key;
    if (built.includes('beacon')) {
      const G = new THREE.Group(); G.position.set(s.beacon.x, s.beacon.y + 6.0, s.beacon.z);
      G.add(new THREE.Mesh(glowGeo, glowMat));
      if (haloTex) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: '#ffcf80', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.scale.setScalar(9); G.add(sp); }
      G.visible = false; scene.add(G); s.glow = G;
    }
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
        const d = Math.hypot(fx - s.x, fz - s.z);
        if (d < OUTPOST.drawNear) makeMesh(s); else if (d > OUTPOST.drawFar && s.mesh) dropMesh(s);
      }
    }
    const lit = SHARED.night.value > 0.35;
    for (const s of sites) if (s.glow && s.glow.visible !== lit) s.glow.visible = lit;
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
