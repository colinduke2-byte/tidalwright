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
  return placeRest(g, best, best.a);
}
// the other buildings round the hut, along the shore and further in; each on its own patch of dry ground. fa: the bearing the hut's
// frame faces (out to sea); the beacon stands by the jetty root unless the site already set one
function placeRest(g, best, fa, keepOff = () => true) {
  const a = fa, dx = Math.sin(a), dz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a), H = best.hut;
  const place = (along, inland) => {
    let pick = null, ps = Infinity;
    for (const k of [0, 1.5, -1.5, 3, -3]) for (const m of [0, 2, 4]) {
      const x = H.x + tx * (along + k) - dx * (inland + m), z = H.z + tz * (along + k) - dz * (inland + m), y = g(x, z);
      if (y < 0.45 || !keepOff(x, z)) continue;
      const sl = Math.abs(g(x + 1.5, z) - g(x - 1.5, z)) + Math.abs(g(x, z + 1.5) - g(x, z - 1.5));
      const s = sl + Math.abs(k) * 0.1 + m * 0.1;
      if (s < ps) { ps = s; pick = { x, z, y }; }
    }
    return pick || { x: H.x + tx * along - dx * inland, z: H.z + tz * along - dz * inland, y: Math.max(0.5, g(H.x + tx * along - dx * inland, H.z + tz * along - dz * inland)) };
  };
  best.stall = place(6, 0); best.store = place(-6, 0); best.smoke = place(-6, 6);
  if (!best.beacon) best.beacon = { x: best.x + tx * 3 - dx * 2, z: best.z + tz * 3 - dz * 2, y: Math.max(0.3, g(best.x + tx * 3 - dx * 2, best.z + tz * 3 - dz * 2)) };
  return best;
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
const COL = { wood: new THREE.Color('#8a6644'), dark: new THREE.Color('#5a412b'), deck: new THREE.Color('#a8865f'), thatch: new THREE.Color('#c9a96a'),
  stone: new THREE.Color('#8f8f88'), cloth: new THREE.Color('#d9cfb4'), stripe: new THREE.Color('#3f6f9a'), rope: new THREE.Color('#c8b48a'), soot: new THREE.Color('#3a3430') };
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
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); const ng = g.toNonIndexed(); g.dispose(); ng.computeVertexNormals(); return ng;
  }
}
function buildOutpostGeometry(P, built, g) {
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
  // jetty: deck from a little inland to the end, posts every 3 m, a bollard at the end
  const Y = OUTPOST.deckY, L = P.len + 2, cx = P.x + dx * (L / 2 - 2), cz = P.z + dz * (L / 2 - 2);
  B.box(cx, Y, cz, 1.9, 0.16, L, ry, COL.deck);
  for (let s = -1.5; s <= P.len + 0.01; s += 3) for (const side of [-0.85, 0.85]) {
    const px = P.x + dx * s + Math.cos(a) * side, pz = P.z + dz * s - Math.sin(a) * side, gy = Math.min(g(px, pz), Y - 0.3) - 0.4;
    B.box(px, (gy + Y) / 2, pz, 0.2, Y - gy, 0.2, ry, COL.dark);
  }
  B.box(P.end.x, Y + 0.35, P.end.z, 0.26, 0.6, 0.26, ry, COL.dark);
  }
  const H = P.hut, hry = P.keeper ? -Math.PI / 2 : a + Math.PI;   // the hut's door faces the sea (at the Cays, east to the jetty)
  const pad = (Q, w, d) => { B.box(Q.x, Q.y - 0.4, Q.z, w + 0.4, 0.9, d + 0.4, hry, COL.stone); return Q.y + 0.05; };
  if (has('hut')) {
    const fy = pad(H, 3.8, 3.2);
    B.box(H.x, fy + 1.1, H.z, 3.6, 2.2, 3.0, hry, COL.wood);
    for (const s of [-1, 1]) B.box(H.x + Math.sin(hry) * s * 0.82, fy + 2.62, H.z + Math.cos(hry) * s * 0.82, 4.2, 0.14, 2.05, hry, COL.thatch, s * 0.55);   // the two slopes of the roof
    B.box(H.x - Math.sin(hry) * 1.52, fy + 0.85, H.z - Math.cos(hry) * 1.52, 0.9, 1.7, 0.06, hry, COL.dark);   // the door, facing the sea
  }
  if (has('stall')) {
    const Q = P.stall, fy = Q.y;
    B.box(Q.x, fy + 0.5, Q.z, 2.4, 1.0, 0.9, hry, COL.wood);
    for (const [u, v] of [[-1.1, -0.4], [1.1, -0.4], [-1.1, 0.9], [1.1, 0.9]]) B.box(Q.x + Math.cos(hry) * u + Math.sin(hry) * v, fy + 1.15, Q.z - Math.sin(hry) * u + Math.cos(hry) * v, 0.1, 2.3, 0.1, hry, COL.dark);
    B.box(Q.x + Math.sin(hry) * 0.25, fy + 2.35, Q.z + Math.cos(hry) * 0.25, 2.7, 0.06, 1.8, hry, COL.stripe, 0.18);
  }
  if (has('store')) {
    const Q = P.store, fy = pad(Q, 2.6, 2.2);
    B.box(Q.x, fy + 0.85, Q.z, 2.4, 1.7, 2.0, hry, COL.dark);
    B.box(Q.x, fy + 1.85, Q.z, 2.8, 0.12, 2.5, hry, COL.thatch, 0.22);
    for (const k of [-0.7, 0.4]) B.box(Q.x + Math.cos(hry) * 1.6, fy + 0.3, Q.z - Math.sin(hry) * 1.6 + k, 0.6, 0.6, 0.6, hry, COL.wood);
  }
  if (has('smoke')) {
    const Q = P.smoke, fy = pad(Q, 2.4, 2.4);
    B.box(Q.x, fy + 0.8, Q.z, 2.2, 1.6, 2.2, hry, COL.wood);
    B.box(Q.x, fy + 1.75, Q.z, 2.6, 0.12, 2.6, hry, COL.thatch, 0.2);
    B.box(Q.x + Math.cos(hry) * 0.7, fy + 1.6, Q.z - Math.sin(hry) * 0.7, 0.5, 3.2, 0.5, hry, COL.stone);
    B.box(Q.x + Math.cos(hry) * 0.7, fy + 3.25, Q.z - Math.sin(hry) * 0.7, 0.36, 0.12, 0.36, hry, COL.soot);
  }
  if (has('beacon')) {
    const Q = P.beacon;
    B.box(Q.x, Q.y + 0.25, Q.z, 1.2, 0.5, 1.2, ry, COL.stone);
    B.box(Q.x, Q.y + 3, Q.z, 0.22, 5.4, 0.22, ry, COL.dark);
    B.box(Q.x, Q.y + 5.75, Q.z, 0.6, 0.12, 0.6, ry, COL.dark);
    B.box(Q.x, Q.y + 6.35, Q.z, 0.5, 0.1, 0.5, ry, COL.dark);
  }
  return B.geometry();
}

// ───────────────────────── The module ─────────────────────────
export function createOutposts({ scene, world, state, player, boat, market, camera, home = null }) {
  const O = () => { if (!state.g.outposts || state.g.outposts.v !== 1) state.g.outposts = cleanOutposts(state.g.outposts); return state.g.outposts; };
  state.on('load', () => { state.g.outposts = cleanOutposts(state.g.outposts); moveMats(); rebuildAll(); refreshMap(); });
  const g = (x, z) => world.groundAt(x, z);
  const say = (text) => { if (player && player.say) player.say(text); else state.emit('message', text); };

  // place every site once (a few thousand ground samples per island, at start)
  const sites = [];
  for (const S of SITES) {
    const I = ISLANDS.find((i) => i.id === S.island); if (!I) continue;
    let P = null; try { P = findSite(g, I, S); } catch (e) { console.warn(`outposts: ${S.id} not placed (${e.message})`); }
    if (!P) { console.info(`outposts: no landing passed the checks on ${I.name}, ${S.name} is left out`); continue; }
    sites.push({ ...S, islandName: I.name, ...P, mesh: null, glow: null, key: '' });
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

  // ---- E at an outpost ----
  for (const s of sites) {
    state.addInteractable({ id: 'outpost-' + s.id, x: s.hut.x, z: s.hut.z, r: OUTPOST.useR, label: `E ${s.name}: build, trade and rest`,
      enabled: () => !(has(s.id, 'hut') && night()), use: () => api.onOpen && api.onOpen(s.id) });
    state.addInteractable({ id: 'outpost-root-' + s.id, x: s.x, z: s.z, r: 3.5, label: `E ${s.name}: build, trade and rest`,
      enabled: () => true, use: () => api.onOpen && api.onOpen(s.id) });
    state.addInteractable({ id: 'outpost-bed-' + s.id, x: s.hut.x, z: s.hut.z, r: OUTPOST.useR, label: 'E sleep in the hut until morning',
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
    debug: { findSite, quoteStep, applyStep },
  };
  return api;
}
