// Tidewright: the homestead (user's request: a home that grows, on the Key or on another island, all bought through the shop).
//
// - On Driftwood Key the page (homestead-ui.js) sells the Key's own buildings (home.js) without gathering first: coins for what is missing.
// - At an outpost's landing with its jetty and hut, three buildings make it a home: the house (the outpost's store holds more), the garden
//   (the island's own crops each morning, for the pantry) and the workshop (a craft bench there, and cheaper repairs).
// - An order comes by boat the next morning; then the carpenters need 1, 2 or 3 days (the step). The building stands part-built meanwhile.
// - House colours: walls, roof, doors and shutters, from a short list.
// Drawn with the Key's own buildings (home-look.js), placed by a search for level ground near the landing (never by a sea position):
// the place is kept in the save as an offset from the jetty's root.
//
// Save: state.g.homestead = { v: 1, sites: { [site]: { lv: { house, garden, workshop }, at: { [b]: [dx, dz, ry] }, paint: [w, r, t], crops, cropDay } },
//   key: { paint }, orders: [{ site, b, lv, day, coins, mats }] }. Read with cleanHomestead; nothing paid for is dropped.
// Co-op: the host's is shown (sharedW.hs: steps, colours and offsets from each jetty root, no sea positions); only the host orders.
// Nothing here is made while homestead-text.js HOMESTEAD_TEXT_OK is false (it is on since its words were approved).
import * as THREE from 'three';
import { makeToonMaterial, SHARED } from './shared.js';
import { makeKit, lin, PAL, hash } from './town-kit.js';
import { craftAt } from './npcboats.js';
import { drawBuilding, drawCrops, farShell, floorOf, toWorld, roomSolid, ISLAND_STYLES } from './home-look.js';
import { COVERS, coverOf } from './boom-cover.js';   // the porch roofs and lamps, for the camera
import { leafTarget, leavesNow } from './town-leaves.js';   // the gardens' plants as leaf cards
import { BUILDINGS, IDS, PLOTS, MATERIALS, costOf, levelOf, workOrder, countBelow } from './home.js';
import { PANTRY_BY } from './cooking.js';
import { frameBudget } from './lod.js';
import { onFinishIsland } from './shore.js';
import { CLEARINGS } from './mangroves.js';
import { coopHub } from './coophome.js';
import { craftHooks } from './crafting.js';
import { oneRoom } from './town-rooms.js';
import { HT } from './homestead-text.js';

export const KEY = 'key';
export const AWAY = ['house', 'garden', 'workshop'];
export const HS = {
  away: 1.25,                       // coins on another island, against the Key's
  boat: { key: 60, away: 180 },     // coins for the delivery boat, each order
  wood: 3,                          // coins a piece of driftwood counts as (nobody sells it)
  arrive: 6,                        // o'clock the boat is in, the day after the order
  storeKg: [200, 400, 800], repairK: [0.85, 0.7, 0.5], crops: [2, 4, 7], cropCap: 3,   // house, workshop, garden by step; crops kept: days' worth
  drawR: 900, nearR: 260, nearBack: 300, detailR: 220, search: 46, far: 85,
};
/** What each island's garden grows, in the order the beds come on (cooking.js PANTRY ids). */
export const ISLAND_CROPS = { atoll: ['coconut', 'lime', 'breadfruit'], volcano: ['pepper', 'ginger', 'tomato'], mangrove: ['mango', 'ginger', 'herbs'], cays: ['lime', 'herbs', 'tomato'], whalebone: ['onion', 'herbs', 'seaweed'], kelprock: ['seaweed', 'herbs', 'onion'] };
export const PAINTS = {
  wall: ['#f0ebdc', '#e2c98c', '#d9a08c', '#a9c4cf', '#a8b894'], roof: ['#a5553c', '#566470', '#7a5a44', '#5d7259'], trim: ['#33677d', '#4d7a55', '#a8412f', '#d6a63a', '#efe9da'],
};
const PK = ['wall', 'roof', 'trim'], obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), int = (x, a, b) => Math.max(a, Math.min(b, Math.round(+x) || 0));
const cleanPaint = (p) => PK.map((k, i) => int(Array.isArray(p) ? p[i] : 0, 0, PAINTS[k].length));
/** [w, r, t] (0: as built) -> home-look.js extra.paint, or null. */
export function paintOf(p) { const q = cleanPaint(p); return q.some(Boolean) ? Object.fromEntries(PK.map((k, i) => [k, q[i] ? PAINTS[k][q[i] - 1] : null])) : null; }
export function cleanHomestead(x) {
  const o = obj(x), out = { v: 1, sites: {}, key: { paint: cleanPaint(obj(o.key).paint) }, orders: [] };
  for (const [id, s0] of Object.entries(obj(o.sites))) {
    const s = obj(s0), q = { lv: {}, at: {}, paint: cleanPaint(s.paint), crops: {}, cropDay: Math.max(0, s.cropDay | 0) };
    for (const b of AWAY) { const l = int(obj(s.lv)[b], 0, 3); if (l) q.lv[b] = l; const a = obj(s.at)[b]; if (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)) q.at[b] = a.slice(); }
    for (const [c, n] of Object.entries(obj(s.crops))) if (n > 0 && PANTRY_BY[c]) q.crops[c] = n | 0;
    out.sites[id] = q;
  }
  for (const r0 of Array.isArray(o.orders) ? o.orders : []) { const r = obj(r0); if (r.site && (r.site === KEY ? IDS : AWAY).includes(r.b) && r.lv >= 1 && r.lv <= 3) out.orders.push({ site: String(r.site), b: r.b, lv: r.lv | 0, day: r.day | 0, coins: Math.max(0, r.coins | 0), mats: { ...obj(r.mats) } }); }
  return out;
}
/** Get (and tidy once) the save's homestead. */
export function homesteadOf(g) { if (!g.homestead || g.homestead.v !== 1 || !g.homestead.orders) g.homestead = cleanHomestead(g.homestead); return g.homestead; }
export const siteOf = (h, id) => h.sites[id] || (h.sites[id] = { lv: {}, at: {}, paint: [0, 0, 0], crops: {}, cropDay: 0 });
export const stepAt = (h, id, b) => (h.sites[id] && h.sites[id].lv[b]) | 0;
export const daysOf = (lv) => lv;
/** Days since midnight of day 0, the clock the orders run by. */
export const clockOf = (g, hour) => g.day + hour / 24;
/** How far an order is: { at: 'sea' } until the boat is in, then { at: 'work', k: 0..1, left: whole days }, then { at: 'done' }. */
export function progress(o, now) {
  const t0 = o.day + 1 + HS.arrive / 24, n = daysOf(o.lv); if (now < t0) return { at: 'sea', k: 0, left: n + 1 };
  const k = (now - t0) / n; return k >= 1 ? { at: 'done', k: 1, left: 0 } : { at: 'work', k, left: Math.max(1, Math.ceil((1 - k) * n)) };
}
/** The price of the next step of b at a site: { lv, coins (all told), boat, use: own materials that go in, buy: { mat: n } }. mats: the store. */
export function priceOf(b, lv, key, mats = {}) {
  const c = costOf(b, lv); if (!c) return null; let coins = key ? c.coins : Math.round(c.coins * HS.away / 10) * 10; const use = {}, buy = {};
  for (const m in c.mats) { const have = Math.min(c.mats[m], mats[m] | 0), n = c.mats[m] - have; if (have) use[m] = have; if (n) { buy[m] = n; coins += n * (MATERIALS[m].price ?? HS.wood); } }
  const boat = key ? HS.boat.key : HS.boat.away; return { lv, coins: coins + boat, boat, use, buy };
}
/** What a garden of step lv on an island gives each morning: { crop: n }. */
export function cropsAtSite(island, lv) { const L = ISLAND_CROPS[island] || ISLAND_CROPS.cays, out = {}; for (let i = 0; i < (HS.crops[lv - 1] || 0); i++) { const c = L[i % Math.min(L.length, lv + 1)]; out[c] = (out[c] || 0) + 1; } return out; }
export function growSite(s, island, day) {
  const lv = s.lv.garden | 0, n = Math.min(HS.cropCap, Math.max(0, day - (s.cropDay || day))); s.cropDay = day; if (!lv || !n) return false;
  for (const [c, k] of Object.entries(cropsAtSite(island, lv))) s.crops[c] = Math.min(k * HS.cropCap, (s.crops[c] | 0) + k * n); return true;
}

/** Level dry ground near c for a building w by d with d2 metres of room before its door, front to (faceX, faceZ). keep: [{ x, z, r }]. */
export function findPlot(g, c, w, d, keep, o = {}) {
  const hw = w / 2, hd = d / 2, fr = o.front ?? 1.6, R = o.search ?? HS.search; let best = null, bs = Infinity;
  for (let ring = 0; ring <= R; ring += 1.5) {
    const n = ring ? Math.max(8, Math.round(ring * 3)) : 1;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, x = c.x + Math.sin(a) * ring, z = c.z + Math.cos(a) * ring, h0 = g(x, z); if (h0 < 0.9) continue; const ry0 = Math.atan2(c.faceX - x, c.faceZ - z);
      for (const turn of [0, 0.6, -0.6, 1.2, -1.2]) {
        const ry = ry0 + turn, cs = Math.cos(ry), sn = Math.sin(ry), at = (lx, lz) => g(x + lx * cs + lz * sn, z - lx * sn + lz * cs); let lo = h0, hi = h0;
        for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, -hd], [0, hd], [-hw, 0], [hw, 0]]) { const h = at(lx, lz); if (h < lo) lo = h; if (h > hi) hi = h; }
        const door = at(0, hd + fr); if (lo < 0.9 || hi - lo > (o.slope ?? 1.9) || hi - door > 1.5 || door - hi > 0.8) continue;
        const s = (hi - lo) * 9 + Math.max(0, hi - door) * 5 + ring + Math.abs(turn) * 2; if (s >= bs) continue;
        if (keep.some((k) => { const dx = k.x - x, dz = k.z - z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, ex = Math.max(0, Math.abs(lx) - hw - 0.4), ez = Math.max(0, lz > 0 ? lz - hd - fr : -lz - hd - 0.4); return Math.hypot(ex, ez) < k.r; })) continue;
        bs = s; best = { x, z, ry, lo, hi };
      }
    }
    if (best && ring > bs) break;
  }
  return best;
}
/** The circles a landing's own things take: its outpost plots, the way up from the jetty, and other plots of the homestead. */
export function siteKeep(s) {
  const out = []; for (const [k, r] of [['hut', 5.2], ['stall', 2.4], ['store', 2.8], ['smoke', 2.8], ['beacon', 1.8]]) if (s[k]) out.push({ x: s[k].x, z: s[k].z, r });
  const to = s.door || s.hut, L = Math.hypot(to.x - s.x, to.z - s.z); for (let u = 0; u <= L; u += 0.8) out.push({ x: s.x + (to.x - s.x) * u / L, z: s.z + (to.z - s.z) * u / L, r: 1.5 });
  for (const p of s.keep || []) out.push(p); return out;
}
export const plotKeep = (p, w, d) => { const out = []; for (let u = -0.5; u <= 0.5; u += 0.25) for (const v of [-0.5, 0, 0.5]) { const [x, z] = toWorld(p, u * w, v * d); out.push({ x, z, r: 1.2 }); } const [x, z] = toWorld(p, 0, d / 2 + 1.5); out.push({ x, z, r: 1.2 }); return out; };
/** Where b stands at site s: the saved offset, or the best place there is now. null: no room. */
export function plotFor(g, s, h, b, keep = [], o = {}) {
  const P = PLOTS[b], a = h && h.at[b]; let q;
  if (a) q = { x: s.x + a[0], z: s.z + a[1], ry: a[2] };
  else {
    const K = [...siteKeep(s), ...keep]; for (const n of AWAY) if (n !== b && h && h.at[n]) { const [dx, dz, ry] = h.at[n]; K.push(...plotKeep({ x: s.x + dx, z: s.z + dz, ry }, PLOTS[n].w, PLOTS[n].d)); }
    q = findPlot(g, { x: s.hut.x, z: s.hut.z, faceX: s.x, faceZ: s.z }, P.w, P.d, K, o); if (!q) return null;
  }
  const p = { id: b, x: q.x, z: q.z, ry: q.ry, w: P.w, d: P.d }; p.y = floorOf(g, p); return p;
}

// ═════════════════════════════ drawing ═════════════════════════════
/** Poles, ledgers and planks round plot p up to top m, and the stacks the boat brought. Triangles; the stacks first. */
export function drawSite(K, p, g, top, cost, k = 0) {
  const P = K.P, pole = lin('#b3925f'), plank = lin('#c9a870'), dark = lin('#8f7046'), hw = p.w / 2 + 0.75, hd = p.d / 2 + 0.75, mulc = (a, q) => a.map((v) => v * q), gy = (lx, lz) => { const [x, z] = toWorld(p, lx, lz); return g(x, z) - p.y; };
  P.at(p.x, p.y, p.z, p.ry); let i = 0;
  for (const m of Object.keys(cost.mats).slice(0, 4)) {   // stacks to the left of the door, smaller as the work goes on
    const n = Math.ceil(7 * (1 - k * 0.85)), lx = -hw - 1.0 + (i % 2) * -1.6, lz = hd - 0.6 - Math.floor(i / 2) * 1.5; i++; P.push(lx, gy(lx, lz), lz, 0.3 * (hash(i, 3) - 0.5));
    if (m === 'stone' || m === 'brick') for (let q = 0; q < n; q++) P.box((q % 3 - 1) * 0.42, 0.14 + (q > 2 ? 0.26 : 0), (q % 2 - 0.5) * 0.3, 0.4, 0.26, 0.4, mulc(m === 'stone' ? PAL.stone : PAL.brick, 0.8 + 0.3 * hash(q, 3)), { ry: hash(q, 5) * 0.4 });
    else if (m === 'rope') P.lathe(0, 0, 0, [[0.3, 0], [0.36, 0.1], [0.32, 0.22], [0.16, 0.24], [0.14, 0.06]], 8, PAL.rope);
    else if (m === 'iron' || m === 'glass') { P.box(0, 0.24, 0, 0.7, 0.44, 0.5, dark); P.box(0, 0.48, 0, 0.76, 0.05, 0.56, plank); }
    else for (let q = 0; q < n; q++) P.box(0.1 * (hash(q, 2) - 0.5), 0.08 + Math.floor(q / 3) * 0.14, (q % 3 - 1) * 0.24, 1.5, 0.12, 0.2, mulc(m === 'timber' ? plank : lin('#b9a468'), 0.82 + 0.3 * hash(q, 4)));
    P.pop();
  }
  if (p.id === 'garden' || p.id === 'carepen' || p.id === 'docks') return;
  const lifts = []; for (let y = 2; y < Math.max(2.1, top - 0.6); y += 1.9) lifts.push(y); const h = lifts[lifts.length - 1] + 1;
  for (const [ax, az, bx, bz] of [[-hw, hd, hw, hd], [hw, -hd, -hw, -hd], [hw, hd, hw, -hd], [-hw, -hd, -hw, hd]]) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / 2.6)), ry = -Math.atan2(bz - az, bx - ax);
    for (let j = 0; j < n; j++) { const u = j / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u, y0 = Math.min(0, gy(x, z)); P.box(x, (h + y0 - 0.2) / 2, z, 0.09, h - y0 + 0.2, 0.09, mulc(pole, 0.85 + 0.25 * hash(j, L))); }
    for (const y of lifts) { P.beam([ax, y - 0.09, az], [bx, y - 0.09, bz], 0.07, dark); P.box((ax + bx) / 2, y, (az + bz) / 2, L, 0.05, 0.42, mulc(plank, 0.9), { ry }); }
    P.beam([ax, 0.1, az], [ax + (bx - ax) / n, lifts[0], az + (bz - az) / n], 0.06, pole);
  }
}
/** The delivery boat with what is still aboard, at the origin, bow to +z. */
export function drawSupply(K, k = 0) {
  const P = K.P; P.at(0, 0, 0, 0); craftAt(P, 'crabber', '#3f6f7c', 5, { bare: true });
  for (let i = 0; i < Math.ceil(10 * (1 - k)); i++) P.box((i % 4 - 1.5) * 0.3, 0.68 + Math.floor(i / 4) * 0.13, -1.6, 0.24, 0.12, 2.6, lin(i % 3 ? '#c9a870' : '#b08a58'));
  P.box(0, 1.08, 1.85, 0.72, 0.5, 0.5, lin('#8f7046'));   // (her own mast and derrick stand over the hold)
}
/** Water at least `deep` m deep beside a jetty, on the side away from the berth: { x, z, ry }. */
export function supplyBerth(g, s, deep = 0.8) {
  const sn = Math.sin(s.a), cs = Math.cos(s.a), side = s.berth && (s.berth.x - s.x) * cs - (s.berth.z - s.z) * sn > 0 ? -1 : 1;
  for (let u = s.len - 3; u < s.len + 40; u += 2) { const x = s.x + sn * u + cs * side * 3.4, z = s.z + cs * u - sn * side * 3.4; if ([-3, 0, 3].every((q) => g(x + sn * q, z + cs * q) < -deep)) return { x, z, ry: s.a }; } return null;
}
const meshOf = (pos, col, mat, name) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals(); geo.computeBoundingSphere(); const m = new THREE.Mesh(geo, mat); m.name = name; return m; };

const onPlots = (plots, pad) => (x, z) => plots.some((p) => { const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < p.w / 2 + pad && lz > -p.d / 2 - pad && lz < p.d / 2 + pad + 1.6; });
/** Take an island's plants, stones and their colliders off the homestead's plots, as the island is built (shore.js onFinishIsland: K.sc.items
 *  and K.obstacles, before they become meshes). plots: [{ x, z, ry, w, d }]. Returns how many went. */
export function clearPlots(K, plots, pad = 1.4) {
  const on = onPlots(plots, pad); let n = 0;
  if (plots.length) for (const [key, l] of K.sc.items) { let w = 0; for (let i = 0; i < l.length; i += 13) { if (on(l[i], l[i + 2])) { n++; continue; } if (w !== i) for (let j = 0; j < 13; j++) l[w + j] = l[i + j]; w += 13; } if (w !== l.length) { if (w) l.length = w; else K.sc.items.delete(key); } }
  if (plots.length) K.obstacles = K.obstacles.filter((o) => !on(o.x, o.z)); return n;
}
/** The same on an island that already stands: its plants and stones on the plots shrink to nothing where they are drawn (shore.js's 'isle-' sets
 *  under root, and lod.js's own copies of their places). Returns how many went. */
export function clearLive(root, plots, pad = 1.4) {
  const on = onPlots(plots, pad); let n = 0;
  if (plots.length) root.traverse((o) => {
    if (!o.isInstancedMesh || !/^(shadow-)?isle-/.test(o.name)) return;
    for (const A of [o.instanceMatrix.array, ...(o.userData.srcs || [])]) { let hit = 0; for (let i = 0; i < A.length; i += 16) if (Math.abs(A[i + 5]) > 2e-3 && on(A[i + 12], A[i + 14])) { for (let j = 0; j < 12; j++) A[i + j] *= 1e-4; hit++; } if (hit && A === o.instanceMatrix.array) o.instanceMatrix.needsUpdate = true; n += hit; }
  });
  return n;
}
export function createHomestead({ scene, world, state, player = null, boat = null, camera = null, home, outposts, stalls = null, crafting = () => null, cooking = null, yardHooks = null, away = () => false } = {}) {
  const group = new THREE.Group(); group.name = 'homestead'; scene.add(group);
  const mat = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide }), glassMat = new THREE.MeshBasicMaterial({ vertexColors: true }), proxy = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const g = (x, z) => world.groundAt(x, z), now = () => { const c = guest() && coopHub.inst.hostW('clock'); return clockOf(c && Number.isInteger(c.day) ? c : state.g, state.hour ? state.hour() : 12); }, say = (t) => { if (player && player.say) player.say(t, player._t); };
  let hostH = null; const guest = () => !!(coopHub.inst && coopHub.inst.mode === 'guest'), H = () => (guest() ? hostH || cleanHomestead(null) : homesteadOf(state.g));
  homesteadOf(state.g);
  const sites = outposts ? outposts.sites : [], live = new Map(), byId = (id) => sites.find((s) => s.id === id);
  const nameOf = (b, lv) => BUILDINGS[b].levels[lv - 1].name.toLowerCase(), placeName = (id) => (id === KEY ? 'Driftwood Key' : byId(id)?.name || id);
  const orderAt = (id) => H().orders.find((o) => o.site === id) || null, levelAt = (id, b) => (id === KEY ? home.level(b) : stepAt(H(), id, b));

  // ---- where it stands
  function keepNow(s, roots = true, R = HS.search + 8) {
    const out = []; for (const o of world.obstaclesNear ? world.obstaclesNear(s.hut.x, s.hut.z, R) : []) if (!o.hs) out.push({ x: o.x, z: o.z, r: Math.max(o.r + 0.3, (roots && o.root) || 0) });
    for (const b of world.boxesNear ? world.boxesNear(s.hut.x, s.hut.z, R) : []) if (!b.hs) out.push({ x: b.x, z: b.z, r: Math.min(b.hw, b.hd) + 0.3 });
    for (const q of stalls ? stalls.stalls : []) if (q.S) out.push({ x: q.S.x, z: q.S.z, r: 2.6 }, { x: q.S.front.x, z: q.S.front.z, r: 1.6 });
    for (const q of stalls && stalls.yards ? stalls.yards : []) if (q.S) out.push({ x: q.S.x, z: q.S.z, r: 6.6 });   // the boatyard by the landing (shoreyards.js)
    return out;
  }
  /** Among rocks, further off and then on steeper ground (its footing takes that up). */
  const far = (s, q, b) => { const k = keepNow(s, false, HS.far + 8); for (const slope of [1.9, 2.8, 3.8]) { const p = plotFor(g, s, q, b, k, { search: HS.far, slope }); if (p) return p; } return null; };
  function plot(id, b, fix = false) { const s = byId(id); if (!s) return null; const q = H().sites[id], p = q && q.at[b] ? plotFor(g, s, q, b) : plotFor(g, s, q, b, keepNow(s)) || plotFor(g, s, q, b, keepNow(s, false)) || far(s, q, b); if (p && fix && !guest()) { siteOf(H(), id).at[b] = [p.x - s.x, p.z - s.z, p.ry]; forest(); clearLive(scene, [p]); } return p; }
  /** The mangrove forest grows clear of the plots (mangroves.js CLEARINGS, read when the island is built). */
  const mine = []; function forest() {
    for (const c of mine) { const i = CLEARINGS.indexOf(c); if (i >= 0) CLEARINGS.splice(i, 1); } mine.length = 0;
    for (const s of sites) if (s.island === 'mangrove' && H().sites[s.id]) for (const b of AWAY) { const a = H().sites[s.id].at[b]; if (!a) continue; const P = PLOTS[b], p = { x: s.x + a[0], z: s.z + a[1], ry: a[2] }, e = Math.max(0, (P.w - P.d) / 2), [ax, az] = toWorld(p, -e, 0.6), [bx, bz] = toWorld(p, e, 0.6); mine.push({ ax, az, bx, bz, r: P.d / 2 + 2 }); }
    CLEARINGS.push(...mine);
  }

  const partsOf = (s) => [['hut', 6], ['store', 3], ['stall', 3], ['smoke', 3]].filter(([k]) => s[k] && outposts.has && outposts.has(s.id, k)).map(([k, w]) => ({ x: s[k].x, z: s[k].z, ry: s[k].ry || 0, w, d: w }));
  if (state.on) state.on('outpost-built', (id) => { const s = byId(id); if (s) clearLive(scene, partsOf(s)); });
  onFinishIsland(function* (K) { const L = []; for (const s of sites) if (s.island === K.I.id && H().sites[s.id]) for (const b of AWAY) { const a = H().sites[s.id].at[b]; if (a) L.push({ x: s.x + a[0], z: s.z + a[1], ry: a[2], w: PLOTS[b].w, d: PLOTS[b].d }); }
    for (const s of sites) if (s.island === K.I.id) L.push(...partsOf(s));   // and no palm through the roof of the landing's own hut
    clearPlots(K, L); });   // (a plot chosen from afar, before the island's plants were there)
  // ---- buying
  function quote(id, b) {
    const key = id === KEY, lv = levelAt(id, b) + 1, q = lv <= 3 ? priceOf(b, lv, key, home.materials()) : null, no = (reason) => ({ ok: false, reason, ...(q || { lv: 4 }) });
    if (!q) return no(HT.finest); if (guest()) return no(HT.guest); if (orderAt(id)) return no(HT.busy);
    if (key) { const c = home.check(b); if (!c.claimed) return no(HT.needClaim); if (c.needs) return no(c.needs); }
    else {
      if (!outposts.has(id, 'jetty') || !outposts.has(id, 'hut')) return no(HT.needLanding);
      if (b === 'house' && !outposts.has(id, 'store')) return no(HT.needStore); if (!plot(id, b)) return no(HT.noRoom);
    }
    return { ok: state.g.money >= q.coins, short: Math.max(0, q.coins - state.g.money), ...q };
  }
  function order(id, b) {
    const q = quote(id, b); if (!q.ok) return q; const h = H();
    for (const m in q.use) home.addMaterial(m, -q.use[m]); state.addMoney(-q.coins);
    h.orders.push({ site: id, b, lv: q.lv, day: state.g.day, coins: q.coins, mats: q.use }); if (id !== KEY) plot(id, b, true);
    dirty(id); state.emit('change'); state.save && state.save(); return { ...q, text: HT.ordered(nameOf(b, q.lv)) };
  }
  function setPaint(id, k, i) {
    if (guest()) return false; const h = H(), q = id === KEY ? h.key : siteOf(h, id), n = PK.indexOf(k); if (n < 0) return false; q.paint = cleanPaint(q.paint); q.paint[n] = int(i, 0, PAINTS[k].length);
    if (id === KEY) keyPaint(); else dirty(id); state.emit('change'); state.save && state.save(); return true;
  }
  function keyPaint() { if (home.setPaint) home.setPaint(paintOf(H().key.paint)); }
  function finish(o) {   // the work is done: true when the order can be closed
    const h = H(); let text = HT.done(nameOf(o.b, o.lv), placeName(o.site));
    if (o.site === KEY) {
      if (home.level(o.b) >= o.lv) { state.addMoney(o.coins); for (const m in o.mats) home.addMaterial(m, o.mats[m]); text = HT.refund(o.coins); }
      else { if (home.setRising) home.setRising(null); const r = home.build(o.b, { free: true, instant: true }); if (!r.ok) return false; }   // (it went up day by day, build() above; home.js puts the finished one in its place)
    } else { const s = siteOf(h, o.site); if (o.b === 'garden' && !s.lv.garden) s.cropDay = state.g.day; s.lv[o.b] = Math.max(s.lv[o.b] | 0, o.lv); }
    h.orders.splice(h.orders.indexOf(o), 1); dirty(o.site); if (text) say(text); state.emit('homestead-built', o.site, o.b, o.lv); state.emit('change'); state.save && state.save(); return true;
  }

  // ---- meshes: one site at a time, near or far
  const dirty = (id) => { const L = live.get(id); if (L) L.sig = ''; };
  function drop(L) { for (const k of ['near', 'far', 'shade', 'glass', 'glow', 'work', 'old', 'scaf', 'ship']) if (L[k]) { group.remove(L[k]); if (k !== 'shade') L[k].geometry.dispose(); L[k] = null; } if (L.rooms) { group.remove(L.rooms.group); L.rooms.dispose(); L.rooms = null; } for (const c of L.covers || []) COVERS.delete(c); L.covers = []; if (L.leaves) { group.remove(...L.leaves.meshes); L.leaves.dispose(); L.leaves = null; } L.fresh = L.was = L.rise = null; L.boxes = []; L.obs = []; L.walk = []; L.spots = {}; L.room = null; }
  const sigOf = (id) => { const q = H().sites[id], o = orderAt(id), p = o ? progress(o, now()) : null; return JSON.stringify([q && q.lv, q && q.at, q && q.paint, o && [o.b, o.lv, p.at, Math.floor(p.k * 8)]]); };
  function build(L) {
    drop(L); const id = L.id, green = leafTarget(), q = H().sites[id], o = orderAt(id), pr = o ? progress(o, now()) : null, K = makeKit(g), F = makeKit(g), paint = q && paintOf(q.paint), style = (id !== KEY && ISLAND_STYLES[byId(id).island]) || null, add = (I, p) => { L.boxes.push(...I.boxes); L.obs.push(...I.obstacles); for (const w of I.walk) L.walk.push({ ...w, p }); };
    const rise = (p, b, lv, paint) => {   // the new step part by part, the old one going the same way
      const one = (l, on) => { const k = makeKit(g); k.P.leaves = on ? green : leafTarget(); const I = drawBuilding(k, p, l, { paint, style, trophies: id === KEY && home.trophies ? home.trophies() : [] }), pos = Float32Array.from(k.solid.pos.concat(k.glass.pos)), col = Float32Array.from(k.solid.col.concat(k.glass.col)); let top = 1; for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i] - p.y); return { pos, col, I, top }; };
      const A = one(o.lv, pr.k > 0.7), B = lv ? one(lv, pr.k <= 0.35) : null, top = Math.max(A.top, B ? B.top : 0), cut = (X, from, to) => { const { order, key } = workOrder(X.pos, p, top), i0 = countBelow(key, from), i1 = to >= 1 ? key.length : countBelow(key, to), pos = [], col = []; for (let i = i0; i < i1; i++) for (let j = 0; j < 9; j++) { pos.push(X.pos[order[i] * 9 + j]); col.push(X.col[order[i] * 9 + j]); } return { pos, col }; };
      const k = Math.max(0.04, Math.floor(pr.k * 8) / 8), a = cut(A, 0, k), c = B ? cut(B, Math.max(0, k - 0.05), 1) : { pos: [], col: [] }; K.solid.pos.push(...a.pos, ...c.pos); K.solid.col.push(...a.col, ...c.col);
      drawSite(K, p, g, top, costOf(b, o.lv), pr.k); if (id !== KEY || !lv) add(k > 0.5 || !B ? (k > 0.3 ? A.I : { boxes: [], obstacles: [], walk: [] }) : B.I, p); if (lv) farShell(F, p, lv, paint, style);
    };
    K.P.leaves = green; if (id !== KEY) for (const b of AWAY) {
      const lv = (q && q.lv[b]) | 0, rising = o && o.b === b && pr.at === 'work'; if (!lv && !rising) continue; const p = plot(id, b, true); if (!p) continue;
      if (rising) { rise(p, b, lv, paint); L.plots[b] = p; continue; }
      const from = K.solid.pos.length, I = drawBuilding(K, p, lv, { paint, style }); add(I, p); { const c = coverOf(K.solid.pos.slice(from), p.y, K.lampAt); K.lampAt = null; if (c) { L.covers.push(c); COVERS.add(c); } } if (I.beds.length) drawCrops(K, I.beds, (ISLAND_CROPS[byId(id).island] || ['herbs']).slice(0, lv + 1), undefined, lv > 2); farShell(F, p, lv, paint, style); L.spots[b] = I.spots || {}; if (I.room) { L.room = I.room; L.rooms = oneRoom(I.inside, 18, 'homestead-room'); group.add(L.rooms.group); } L.plots[b] = p;
    }
    if (id === KEY) { L.rise = o && pr.at === 'work' && home.level(o.b) ? o.b : null; if (L.riseOn && home.setRising) home.setRising(L.rise); }   // (home.js leaves it out while this draws it; from far off home.js draws the old one: update())
    if (o && pr.at === 'work') {
      if (id === KEY) { const p = { id: o.b, ...PLOTS[o.b] }; p.y = p.shore ? p.y : floorOf(g, p); rise(p, o.b, home.level(o.b), o.b === 'house' ? paintOf(H().key.paint) : null); }
      const s = id === KEY ? { x: PLOTS.docks.x, z: PLOTS.docks.z, a: PLOTS.docks.ry, len: 14, berth: null } : byId(id), w = supplyBerth(g, s);
      if (w) { const k = makeKit(g); drawSupply(k, pr.k); L.ship = meshOf(k.solid.pos, k.solid.col, mat, 'homestead-supply'); L.ship.position.set(w.x, 0, w.z); L.ship.rotation.y = w.ry; L.ship.userData.at = w; group.add(L.ship); }
    }
    const mk = (S, m, n) => { if (!S.pos.length) return null; const x = meshOf(S.pos, S.col, m, n); group.add(x); return x; };
    L.near = mk(K.solid, mat, 'homestead-' + id); if (L.near) L.near.receiveShadow = true;
    L.glass = mk(K.glass, glassMat, 'homestead-glass'); if (L.glass) { L.base = Float32Array.from(K.glass.col); L.lit = K.glass.lit; L.tag = K.glass.sway; L.k = -1; }
    if (K.glow.pos.length) { L.glow = meshOf(K.glow.pos, K.glow.lit, glowMat, 'homestead-glow'); L.glow.renderOrder = 2; group.add(L.glow); }
    L.far = mk(F.solid, mat, 'homestead-far'); if (L.far) { L.shade = new THREE.Mesh(L.far.geometry, proxy); L.shade.name = 'homestead-shade'; L.shade.castShadow = true; group.add(L.shade); }
    if (green.big.pos.length || green.small.some((b) => b.pos.length)) { L.leaves = leavesNow(green, 'homestead-leaves'); group.add(...L.leaves.meshes); }
    for (const b of L.boxes) b.hs = true; for (const b of L.obs) b.hs = true;
    L.floors = L.walk.map((w) => ({ ...w, c: Math.cos(w.p.ry), s: Math.sin(w.p.ry) })); L.R = Math.max(0, ...L.boxes.map((b) => Math.hypot(b.x - L.x, b.z - L.z))) + 16;
  }

  // ---- solid, and walked on
  const nearL = (x, z, r, fn) => { for (const L of live.values()) if (L.near && L.boxes && Math.hypot(x - L.x, z - L.z) < L.R + r) fn(L); };
  if (world.boxesNear) { const o = world.boxesNear.bind(world); world.boxesNear = (x, z, r) => { const out = o(x, z, r); nearL(x, z, r, (L) => { for (const b of L.boxes) if (Math.hypot(b.x - x, b.z - z) < r + Math.hypot(b.hw, b.hd)) out.push(b); }); return out; }; }
  if (world.obstaclesNear) { const o = world.obstaclesNear.bind(world); world.obstaclesNear = (x, z, r) => { const out = o(x, z, r); nearL(x, z, r, (L) => { for (const b of L.obs) if (Math.hypot(b.x - x, b.z - z) < r + b.r) out.push(b); }); return out; }; }
  /** The floor of a homestead at (x, z) for someone at height y, or null. */
  function walkAt(x, z, y = Infinity) {
    let out = null, over = null;
    nearL(x, z, 0, (L) => { for (const f of L.floors) { const dx = x - f.p.x, dz = z - f.p.z, lx = dx * f.c - dz * f.s, lz = dx * f.s + dz * f.c; if (lx < f.x0 || lx > f.x1 || lz < f.z0 || lz > f.z1) continue; if (f.y - 0.75 >= y) over = Math.max(over ?? -1e9, f.y); else out = Math.max(out ?? -1e9, f.y); } });
    return out ?? over;
  }
  if (world.walkHeight) { const o = world.walkHeight.bind(world); world.walkHeight = (x, z) => { const q = o(x, z), P = player && player.mode === 'walk' ? player.position : null, w = walkAt(x, z, P && Math.abs(P.x - x) < 2 && Math.abs(P.z - z) < 2 ? P.y : Infinity); return w != null && w > q ? w : q; }; }

  /** For the camera boom, as home.js's. */
  function solidAt(x, y, z) { const P = player && player.position; if (!P) return false; for (const L of live.values()) if (L.room && L.near && Math.hypot(P.x - L.x, P.z - L.z) < L.R && roomSolid(L.room, P.x, P.y, P.z, x, y, z)) return true; return false; }
  // ---- what they do
  if (outposts) outposts.moreKg = (id) => HS.storeKg[stepAt(H(), id, 'house') - 1] || 0;
  const workshopK = () => { const s = outposts && boat && !away() ? outposts.siteNear(boat.position.x, boat.position.z, 160) : null, lv = s ? stepAt(H(), s.id, 'workshop') : 0; return lv ? HS.repairK[lv - 1] : 1; };
  if (yardHooks) { const k0 = yardHooks.repairK; yardHooks.repairK = (t, q) => (k0 ? k0(t, q) : 1) * workshopK(); }
  function pick(id) {
    const s = H().sites[id]; let n = 0; if (!s || guest()) return 0;
    for (const [c, k] of Object.entries(s.crops)) if (k > 0 && cooking && cooking.addIngredient(c, k)) { n += k; state.emit('harvest', c, k, c, 'own'); delete s.crops[c]; }
    say(n ? `You pick ${n} from the garden for the pantry.` : 'There is nothing ripe to pick.'); if (n) { state.emit('change'); state.save && state.save(); } return n;
  }
  const spotOf = (id, b, names) => { const S = live.get(id)?.spots[b]; if (!S) return null; for (const n of names) if (S[n]) return S[n]; return null; };
  for (const s of sites) {
    const it = (b, names, r, label, enabled, use) => { const i = { id: `homestead-${b}-${s.id}`, r, label, enabled: () => !!spotOf(s.id, b, names) && enabled(), use }; Object.defineProperty(i, 'x', { get: () => spotOf(s.id, b, names)?.x ?? 1e9 }); Object.defineProperty(i, 'z', { get: () => spotOf(s.id, b, names)?.z ?? 1e9 }); state.addInteractable(i); };
    it('house', ['bed', 'door'], 2.4, 'E sleep in the hut until morning', () => { const h = state.hour(); return h >= 18 || h < 5; }, () => outposts.onSleep && outposts.onSleep({ ashore: true, site: s.id }));
    it('garden', ['gate', 'door'], 2.4, 'E pick from the garden', () => !guest() && Object.values(H().sites[s.id]?.crops || {}).some((n) => n > 0), () => pick(s.id));
    it('workshop', ['bench', 'door'], 2.4, 'E work at the bench', () => !!crafting() && !crafting().isOpen, () => crafting().open());
  }
  craftHooks.moreLevel = () => { const p = player && player.position; if (!p || away()) return 0; let lv = 0; for (const s of sites) { const q = spotOf(s.id, 'workshop', ['bench', 'door']); if (q && Math.hypot(q.x - p.x, q.z - p.z) < 6) lv = Math.max(lv, stepAt(H(), s.id, 'workshop')); } return lv; };

  // ---- each frame
  if (state.on) state.on('load', () => { state.g.homestead = cleanHomestead(state.g.homestead); for (const L of live.values()) L.sig = ''; keyPaint(); forest(); });
  keyPaint(); forest(); let tick = 0;
  const encode = () => { const h = H(); return [sites.map((s) => { const q = h.sites[s.id]; return q && (Object.keys(q.lv).length || Object.keys(q.at).length) ? [AWAY.map((b) => q.lv[b] | 0).join(''), q.paint, AWAY.map((b) => (q.at[b] ? q.at[b].map((v) => Math.round(v * 100) / 100) : 0))] : 0; }), h.key.paint, h.orders.map((o) => [o.site === KEY ? -1 : sites.findIndex((s) => s.id === o.site), o.b, o.lv, o.day])]; };
  function decode(w) {
    const h = cleanHomestead(null); if (!Array.isArray(w)) return h; h.key.paint = cleanPaint(w[1]);
    (Array.isArray(w[0]) ? w[0] : []).forEach((q, i) => { if (!sites[i] || !Array.isArray(q)) return; const s = { lv: {}, at: {}, paint: q[1] }; AWAY.forEach((b, j) => { s.lv[b] = +String(q[0])[j] || 0; const a = Array.isArray(q[2]) ? q[2][j] : 0; if (Array.isArray(a) && a.every((v) => Math.abs(v) < 200)) s.at[b] = a; }); h.sites[sites[i].id] = cleanHomestead({ sites: { q: s } }).sites.q; });
    h.orders = cleanHomestead({ orders: (Array.isArray(w[2]) ? w[2] : []).filter(Array.isArray).map(([i, b, lv, day]) => ({ site: i === -1 ? KEY : sites[i]?.id, b, lv, day })) }).orders;   // (a friend sees the work going up too)
    return h;
  }
  let sent = '';
  function coop() {
    const C = coopHub.inst, m = C ? C.mode : 'solo'; if (m === 'host') C.publish('hs', encode());
    const w = m === 'guest' ? C.hostW('hs') : null, sig = m + JSON.stringify(w); if (sig !== sent) { sent = sig; hostH = m === 'guest' ? decode(w) : null; forest(); for (const L of live.values()) L.sig = ''; keyPaint(); }
  }
  function update(dt = 0, t = 0, focus = null) {
    const p = focus || (camera && camera.position) || (player && player.position); if (!p) return;
    if ((tick -= dt) <= 0) { tick = 0.5; coop();
      const h = H(), n = now(); if (!guest()) { for (const o of h.orders.slice()) if (progress(o, n).at === 'done') finish(o); for (const id in h.sites) { const s = byId(id); if (s && h.sites[id].cropDay !== state.g.day) growSite(h.sites[id], s.island, state.g.day); } }
      for (const s of [...sites.map((q) => ({ id: q.id, x: q.hut.x, z: q.hut.z })), { id: KEY, x: 20, z: 5 }]) {
        let L = live.get(s.id); if (!L) live.set(s.id, L = { ...s, sig: '', boxes: [], obs: [], walk: [], floors: [], spots: {}, plots: {}, R: 0 }); L.d = Math.hypot(p.x - L.x, p.z - L.z);
        if (s.id === KEY && home.setRising) { L.riseOn = L.d < HS.drawR - (L.riseOn ? 0 : 40); home.setRising((L.near && L.riseOn && L.rise) || null); }
        if (L.d > HS.drawR + 100) { if (L.near || L.ship) { drop(L); L.sig = ''; } continue; }
        const sig = sigOf(s.id); if (sig !== L.sig) frameBudget.run('homestead', 1, () => { L.sig = sig; build(L); }, { d: Math.max(0, L.d - 60) });
      }
    }
    const k = Math.round(Math.max(0, Math.min(1, (SHARED.night.value - 0.15) / 0.5)) * 20) / 20; if (glowMat.opacity !== k) glowMat.opacity = k;
    for (const L of live.values()) {
      if (!L.near && !L.ship) continue; const on = L.d < HS.drawR && !(L.rise && !L.riseOn), near = on && (L.d < (L.isNear ? HS.nearBack : HS.nearR) || !L.far); L.isNear = near;
      if (L.rooms) L.rooms.update(near ? p : null, k); if (L.leaves) { for (const m of L.leaves.meshes) m.visible = near; if (near && camera) L.leaves.update(camera); } if (L.near) L.near.visible = near; if (L.far) { L.far.visible = on && !near; L.shade.visible = near; } if (L.glass) { L.glass.visible = near; if (near && L.k !== k) { L.k = k; const a = L.glass.geometry.attributes.color; for (let v = 0; v < L.tag.length; v++) for (let c = 0; c < 3; c++) a.array[v * 3 + c] = L.base[v * 3 + c] + (L.lit[v * 3 + c] - L.base[v * 3 + c]) * k * L.tag[v]; a.needsUpdate = true; } } if (L.glow) L.glow.visible = near && k > 0;
      if (L.ship) { const w = L.ship.userData.at, clear = !boat || Math.hypot(boat.position.x - w.x, boat.position.z - w.z) > 9; L.ship.visible = on && clear; L.ship.position.y = 0.05 * Math.sin(t * 1.1); L.ship.rotation.z = 0.03 * Math.sin(t * 0.9 + 1); }
    }
  }
  return { update, group, sites, live, quote, order, orderAt, levelAt, setPaint, plot, pick, walkAt, solidAt, workshopK, encode, decode, nameOf, placeName, progress: (o) => progress(o, now()), get save() { return H(); }, get guest() { return guest(); } };
}
