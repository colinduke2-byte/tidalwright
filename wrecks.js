// Tidewright wreck dives (Phase 4, agent D): ships you can swim into, each from a different age, with its own loot,
// salvage, hazards and a short story to read.
//
//   createWrecks({ scene, world, zones, state, player, ocean, camera, market?, boat?, danger? }) -> api
//     api.update(dt, t, focus)       call every frame after zones.update (streams the interiors, fish, silt, salvage)
//     api.collide(p, r) -> bool      push a sphere out of hulls, decks, bulkheads and furniture (the lead chains it into
//                                    world.reefCollide); api.solidAt(x, y, z) -> bool for cam.solidAt; api.airAt(p)
//     api.darkness                   0..1 where the player is (deep in a hold = 1)
//     api.stories                    [{ id, name, era, pages: [{ id, title, text, found }] }] for the journal;
//                                    api.onPage(fn) fn(story, page) when a page is first read
//     api.sections, api.stats, api.buildNow(x, z, r), api.measure(), api.dispose()
//
// The wrecks and their ages:
//   ancient trader  (wreck field)        amphorae, an oil lamp, a bronze mirror; a bronze statue to raise
//   the galleon     (wreck field)        gun deck, hold, great cabin with an air pocket; silver, instruments, two cannon
//   the schooner    (wreck field)        a smuggler: hold with a false bulkhead; rum, tobacco, a strongbox, a swivel gun
//   the steamer     (wreck field)        broken in two: cargo hold and forepeak; engine room and shaft tunnel
//   the seaplane    (shallows off home)  a patrol flying boat set down and sunk at her mooring; cockpit and cabin
//   the submarine   (trench lip)         dark and tight, an air pocket in the conning tower; why she sank is in her log
//   the home wreck  (home reef)          a short covered swim-through
// The galleon, schooner and steamer hulls are zones.js's (exact shell and deck colliders are rebuilt here from the plates
// zones.js records); the rest are built here. Every interior is one vertex-coloured mesh with a light field: a grid
// flood-fill from open water through the holes, so holds are dark, hatches throw light, and the dive light lifts the dark.
// Everything streams: a section builds over frames (a time budget per frame) when its wreck comes near, and is disposed
// when far. Pickups and read pages are saved in state.g.found (no respawn); lift bags and raised salvage in state.g.wrecks.
//
// Region wrecks (Phase 12, task 1.7). Away from home the wrecks are the current package's `atlas.wrecks`, which zones.js
// draws (the hull) and hands to us through zones.onWreck as at home. Their interiors and their own pickups are built here.
// The contract for one entry of a package's atlas.wrecks (the zones.js fields first, then ours, all optional):
//   { id, type, name, x, z, heading, roll, r, seed      zones.js: the hull. type 'galleon' | 'schooner' | 'steamer' gets that
//                                                       type's interior (holds, bulkheads, rooms, light) without any of the
//                                                       home wreck's pickups, pages or salvage; any other type ('trawler')
//                                                       gets the hull's colliders only, and only when it has pick points.
//     loot:  { <lootId>: { name, weight, length, price } }   bag items of this wreck's own, beside the home WRECK_LOOT ids
//                                                       (which a pick may also use). price is in coins; it is added to
//                                                       catch.js LOOT_PRICES as 'loot-<lootId>' when the wreck is first read.
//     era:   'A cargo steamer, about ninety years ago'  shown under each page and in the journal (default: none)
//     pages: [{ id, title, text }]                      the wreck's story, a page at a time, in reading order
//     pick:  [{ id, kind, x, y, z, ry?, part?, loot?, amount?, page?, label?, look? }]   the pickup points:
//              kind    'loot' (loot id), 'chest' (loot id and amount coins), 'money' (amount coins), 'page' (page id)
//              x y z   metres in the hull's frame: bow toward +z, y up from the keel, as the home wrecks' own points;
//                      ry turns the drawn object about y
//              part    'bow' | 'stern' on a steamer (the hull is in two halves), else left out
//              label   the E prompt; default 'take the <loot name>', 'open the chest', 'pick up the coins',
//                      'read the <page title>'
//              look    how it is drawn: 'chest', 'coins', 'amphora', 'bell', 'paper', 'crate', 'cask', 'bale' or a home
//                      loot's drawer ('astrolabe', 'spyglass', 'sextant' ...); default by kind (a loot uses its own
//                      id's drawer when there is one, else a crate)
//   }
// Saved state: a region pick or page is found under `<wreck id>/<point id>` (or `<wreck id>/<page id>`) in state.g.found, so
// wreck ids must be unique across regions (prefix them with the region id, as 'test-schooner'). The journal's
// api.stories lists the home stories first, then each region wreck with pages read this session (its pages' ids are the
// saved keys). Region wrecks have no salvage; the glassy fish and the big grouper live in theirs where the region's waters have such fish; a falling beam in a region interior saves under the wreck id too.
// The module is home-bound (regions/modules.js): the region gate skips its home step away from home, and wrecks.js runs
// its region step after the gated one (see `api.update` below). At home nothing of this runs.
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { hullW, sheerY, wreckMaterial, GALLEON } from './zones.js';
import { sdCapsule, pushOut, noise3 } from './poi-sdf.js';
import { livesHere } from './sealife.js';
import * as P from './poi-props.js';
import { ISLANDS, ZONES } from './atlas.js';
import { kbd } from './controls-settings.js';   // hints show the player's chosen key
import { partOf } from './oneworld.js';
import { homeLayer, atHome } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside
import { LOOT_PRICES } from './catch.js';   // Phase 12 (1.7): a region wreck's own loot gets its price there
import { upTo } from './instup.js';   // perf review 2 (P2-05): only the drawn instances are sent
import { toolPic } from './shop-pics.js';   // a small picture for each thing on sale

const TAU = Math.PI * 2, BIG = 1e9;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------------------------------------------------------------
// Loot, salvage and stories
// ---------------------------------------------------------------------------------------------------------------------
// Bag items (prices in catch.js LOOT_PRICES as 'loot-<id>'). weight kg, length m.
export const WRECK_LOOT = {
  amphora:    { name: 'Old amphora', weight: 6, length: 0.7 },
  oillamp:    { name: 'Clay oil lamp', weight: 0.3, length: 0.14 },
  mirror:     { name: 'Bronze mirror', weight: 0.9, length: 0.22 },
  silver:     { name: 'Silver bar', weight: 3, length: 0.2 },
  astrolabe:  { name: 'Brass astrolabe', weight: 1.4, length: 0.2 },
  spyglass:   { name: 'Brass spyglass', weight: 0.8, length: 0.45 },
  bell:       { name: 'Ship\'s bell', weight: 14, length: 0.4 },
  porcelain:  { name: 'Crate of porcelain', weight: 7, length: 0.6 },
  goblet:     { name: 'Silver goblet', weight: 0.4, length: 0.18 },
  rum:        { name: 'Cask of old rum', weight: 9, length: 0.5 },
  tobacco:    { name: 'Bale of tobacco', weight: 5, length: 0.5 },
  pistol:     { name: 'Flintlock pistol', weight: 1.2, length: 0.4 },
  telegraph:  { name: 'Engine-room telegraph', weight: 9, length: 0.5 },
  gauge:      { name: 'Brass pressure gauge', weight: 1.5, length: 0.2 },
  sewing:     { name: 'Sewing machine', weight: 12, length: 0.5 },
  watch:      { name: 'Pocket watch', weight: 0.15, length: 0.05 },
  sextant:    { name: 'Navigator\'s sextant', weight: 1.6, length: 0.3 },
  flaregun:   { name: 'Brass flare pistol', weight: 1.1, length: 0.3 },
  avwatch:    { name: 'Aviator\'s watch', weight: 0.1, length: 0.05 },
  depthgauge: { name: 'Faulty depth gauge', weight: 2, length: 0.25 },
  chrono:     { name: 'Marine chronometer', weight: 3, length: 0.2 },
  binoculars: { name: 'Officer\'s binoculars', weight: 1.1, length: 0.2 },
};
// Too heavy to carry: raised with a lift bag (market, Salvage tab), towed home behind the boat and sold at the dock.
// drag: what each costs a boat of the sloop's length that tows it (1/s, boat.towLoad): one takes 6 % of her speed, a big hull hardly feels it
export const SALVAGE = {
  cannon:  { name: 'Bronze cannon', price: 900, drag: 0.05 },
  swivel:  { name: 'Swivel gun', price: 420, drag: 0.025 },
  statue:  { name: 'Bronze statue', price: 1400, drag: 0.05 },
};
export const LIFT_BAG = { price: 150, max: 3 };

// Short stories, one per wreck, read a page at a time (E). Plain sentences, nothing supernatural.
export const STORIES = [
  { id: 'ancient', name: 'The ancient trader', era: 'Over two thousand years ago', pages: [
    { id: 'pg-anc-1', title: 'A lead cargo tag', text: 'Forty jars of oil and twenty of wine, for the house of Lykos at the harbour of the white cliffs. Paid in full. Keep Dion away from the wine.' },
    { id: 'pg-anc-2', title: 'A clay token', text: 'Scratched in one hand: thanks to the sea for a safe crossing. Below it, in another hand, smaller: we did not get one.' },
  ] },
  { id: 'galleon', name: 'The San Telmo', era: 'A treasure galleon, about four hundred years ago', pages: [
    { id: 'pg-gal-1', title: 'The master\'s log, first page', text: 'The San Telmo, out of the western isles with silver for the crown. Three days of calm. The men say this water is cursed. I say it is badly charted.' },
    { id: 'pg-gal-2', title: 'The master\'s log, last page', text: 'Struck in the night on a bank that is on no chart. The hold is filling. I have had the silver carried to my cabin and locked away. If it can be raised, it is there. Juan Ortega, master.' },
  ] },
  { id: 'schooner', name: 'The Kittiwake', era: 'A smuggling schooner, about two hundred years ago', pages: [
    { id: 'pg-sch-1', title: 'A smudged letter', text: 'Tom. The customs cutter watches the Lantern Cays now. Run the casks in past the old wrecks at night; nobody fishes there. Same price as before. Your brother, Will.' },
    { id: 'pg-sch-2', title: 'A manifest that lies', text: 'Declared: salt fish, forty barrels. In pencil underneath: twelve rum, six tobacco, and the box behind the boards. Do not open the box.' },
  ] },
  { id: 'steamer', name: 'The Corrib', era: 'A cargo steamer, about a hundred and thirty years ago', pages: [
    { id: 'pg-stm-1', title: 'A cargo manifest', text: 'Steamer Corrib, bound for Gullhaven. Forty crates of sewing machines, two hundred cases of tinned peaches, three sacks of mail, one strongbox for the Gullhaven bank, stowed in the forepeak.' },
    { id: 'pg-stm-2', title: 'A page of the log', text: 'Took on a passenger at Driftwood Key, a Captain Hale, who asks every man aboard about old charts and the temple off Emberpeak. Glass falling fast. A heavy sea on the beam and the shaft is knocking.' },
  ] },
  { id: 'plane', name: 'The patrol seaplane', era: 'A flying boat, about eighty years ago', pages: [
    { id: 'pg-pln-1', title: 'A pilot\'s kneeboard note', text: 'Patrol leg three. Port engine coughing since the cays and the fuel pump has quit. Setting her down in the lee of Driftwood Key on a flat sea. We will wait for the morning boat.' },
    { id: 'pg-pln-2', title: 'A letter, never posted', text: 'Dear Ruth. The islands are lovely and there is nothing out here to worry about. The swell got up in the night and filled her through the bow hatch, so we are swimming home. Tell Dad the watch kept time. Love, Sam.' },
  ] },
  { id: 'sub', name: 'The lost submarine', era: 'A patrol submarine, about seventy years ago', pages: [
    { id: 'pg-sub-1', title: 'Control room log', text: '0310. Running deep to pass under the storm. Depth gauge reads forty metres and steady. The navigator says the sounding does not agree with the chart.' },
    { id: 'pg-sub-2', title: 'An engineer\'s note', text: 'The control room depth gauge sticks. I have told the captain twice. When it sticks it shows the depth you had, not the depth you have.' },
    { id: 'pg-sub-3', title: 'The last entry', text: '0342. Struck bottom on the lip of the trench, bow up. Stern flooding through the shaft seals. All hands mustered forward and the escape hatch is clear. We go up in pairs. The gauge was wrong, not the sea. Lieutenant Okafor.' },
  ] },
];
const PAGE = {}; for (const S of STORIES) S.pages.forEach((p, i) => { PAGE[p.id] = { story: S, page: p, n: i + 1 }; });

// ---------------------------------------------------------------------------------------------------------------------
// Region wrecks (Phase 12, task 1.7; the contract is in the header)
// ---------------------------------------------------------------------------------------------------------------------
const REGION_WRECKS = new Map();   // wreck id -> { id, name, story, picks } read from its atlas entry (once per session)
const PICK_KINDS = new Set(['loot', 'chest', 'money', 'page']);
const unArticle = (s) => s.replace(/^(A|An|The) /, '').toLowerCase();
/** Read a region wreck's own loot, pages and pick points (an atlas.wrecks entry, or zones.js's copy of one). */
export function readRegionWreck(w) {
  const have = REGION_WRECKS.get(w.id); if (have) return have;
  const key = (id) => `${w.id}/${id}`;
  const own = w.loot && typeof w.loot === 'object' ? w.loot : {};
  for (const [id, L] of Object.entries(own)) if (Number.isFinite(L.price) && !LOOT_PRICES['loot-' + id]) LOOT_PRICES['loot-' + id] = { base: L.price, perKg: 0 };
  const lootOf = (id) => own[id] || WRECK_LOOT[id] || null;
  const pages = Array.isArray(w.pages) ? w.pages : [];
  const story = pages.length ? { id: w.id, name: w.name || 'A wreck', era: w.era || '', region: true, pages: pages.map((p) => ({ ...p, id: key(p.id), own: p.id })) } : null;
  const pageRef = {}; if (story) story.pages.forEach((p, i) => { pageRef[p.own] = { story, page: p, n: i + 1 }; });
  const picks = [];
  for (const q of Array.isArray(w.pick) ? w.pick : []) {
    const bad = (why) => console.error(`Wrecks: ${w.id} pick ${q && q.id}: ${why}; it is left out.`);
    if (!q || !q.id || !PICK_KINDS.has(q.kind) || ![q.x, q.y, q.z].every(Number.isFinite)) { bad('it needs an id, a kind (loot, chest, money or page) and x, y, z'); continue; }
    const item = q.kind === 'loot' || q.kind === 'chest' ? lootOf(q.loot) : null;
    if ((q.kind === 'loot' || q.kind === 'chest') && !item) { bad(`no loot called "${q.loot}" in its own loot or WRECK_LOOT`); continue; }
    if ((q.kind === 'chest' || q.kind === 'money') && !(q.amount > 0)) { bad('a chest or money point needs an amount of coins'); continue; }
    const ref = q.kind === 'page' ? pageRef[q.page] : null;
    if (q.kind === 'page' && !ref) { bad(`no page called "${q.page}" in its pages`); continue; }
    const label = q.label || (q.kind === 'loot' ? 'take the ' + item.name.toLowerCase() : q.kind === 'chest' ? 'open the chest' : q.kind === 'money' ? 'pick up the coins' : 'read the ' + unArticle(ref.page.title));
    const look = q.look || (q.kind === 'page' ? 'paper' : q.kind === 'chest' ? 'chest' : q.kind === 'money' ? 'coins' : q.loot);
    const x = q.x, y = q.y, z = q.z, ry = q.ry || 0, seed = picks.length * 13 + 7;
    picks.push({ id: key(q.id), x, y, z, kind: q.kind, loot: q.loot ?? undefined, amount: q.amount, label, part: q.part || null,
      item: item || undefined, pageRef: ref || undefined, draw: (b) => drawLook(b, look, x, y, z, ry, seed) });
  }
  const R = { id: w.id, name: w.name || 'A wreck', story, picks };
  REGION_WRECKS.set(w.id, R);
  return R;
}
function drawLook(b, look, x, y, z, ry, seed) {
  if (look === 'chest') P.chest(b, x, y, z, ry, 0.8);
  else if (look === 'coins') P.coins(b, x, y, z, 8, 0.3, mulberry(seed));
  else if (look === 'amphora') P.amphora(b, x, y, z, ry, true, 0.95);
  else if (look === 'bell') D.bell(b, x, y, z, 1);
  else if (look === 'goblet' || look === 'watch' || look === 'avwatch') (look === 'goblet' ? D.goblet : D.watch)(b, x, y, z);
  else if (look !== 'cannon' && look !== 'swivel' && look !== 'statue' && typeof D[look] === 'function') D[look](b, x, y, z, ry);
  else D.crate(b, x, y, z, ry, 0.8);
}

// ---------------------------------------------------------------------------------------------------------------------
// Signed distance primitives in a section's local frame
// ---------------------------------------------------------------------------------------------------------------------
const SH_OFF = 0.08, SH_T = 0.17;   // hull plate collider: centred 8 cm inboard (ribs), 17 cm half thickness
const _e = new THREE.Euler(), _m4 = new THREE.Matrix4();
function sdObox(x, y, z, b) {
  let dx = x - b.cx, dy = y - b.cy, dz = z - b.cz;
  const m = b.m;
  if (m) { const qx = m[0] * dx + m[1] * dy + m[2] * dz, qy = m[3] * dx + m[4] * dy + m[5] * dz, qz = m[6] * dx + m[7] * dy + m[8] * dz; dx = qx; dy = qy; dz = qz; }
  const ax = Math.abs(dx) - b.hx, ay = Math.abs(dy) - b.hy, az = Math.abs(dz) - b.hz;
  const ox = ax > 0 ? ax : 0, oy = ay > 0 ? ay : 0, oz = az > 0 ? az : 0;
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(ax, ay, az), 0);
}
// rim distance helper: in a hole cell (i, j) at fractions (fx, fy), the nearest solid neighbouring cell's edge
function rim(isHole, i, j, fx, fy, du, dv) {
  let best = 1e9;
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    if ((!di && !dj) || isHole(i + di, j + dj)) continue;
    const ex = di < 0 ? fx * du : di > 0 ? (1 - fx) * du : 0, ey = dj < 0 ? fy * dv : dj > 0 ? (1 - fy) * dv : 0, e2 = ex * ex + ey * ey;
    if (e2 < best) best = e2;
  }
  return best;
}
// a ship's side: the same plates (and holes) as zones.js hullShell, or our own
function makeHullSheet(H, side, z0, z1, NZ, NY, hole) {
  const holes = new Uint8Array(NZ * NY), dz = (z1 - z0) / NZ;
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NY; j++) holes[i * NY + j] = hole && hole(z0 + (i + 0.5) * dz, (j + 0.5) / NY) ? 1 : 0;
  const S = { H, side, z0, z1, NZ, NY, dz, holes, half: H.L * 0.5 };
  S.isHole = (i, j) => (i < 0 || i >= NZ || j < 0 || j >= NY ? true : holes[i * NY + j] === 1);
  return S;
}
function hullSheetD(S, x, y, z) {
  const H = S.H, half = S.half, zn = z / half;
  if (zn < S.z0 - 0.08 || zn > S.z1 + 0.08 || y < 0 || Math.abs(x) > H.B * 0.5 + 1.5) return BIG;
  const znc = clamp(zn, -1, 1), sy = sheerY(H, znc), yn = y / sy;
  if (yn > 1.3) return BIG;
  const ync = Math.min(yn, 1.1), w = hullW(H, znc, ync), e = 0.08;
  const ya = Math.max(0, y - e), yb = y + e;
  const dwy = (hullW(H, znc, Math.min(yb / sy, 1.1)) - hullW(H, znc, Math.min(ya / sy, 1.1))) / (yb - ya);
  const za = Math.max(-1, znc - e / half), zb = Math.min(1, znc + e / half);
  const dwz = zb > za ? (hullW(H, zb, ync) - hullW(H, za, ync)) / ((zb - za) * half) : 0;
  const s = (S.side * x - w) / Math.sqrt(1 + dwy * dwy + dwz * dwz) + SH_OFF;
  const fu = (zn - S.z0) / S.dz, fv = yn * S.NY, i = Math.floor(fu), j = Math.floor(fv);
  if (!S.isHole(i, j)) return Math.abs(s) - SH_T;
  const b2 = rim(S.isHole, i, j, fu - i, fv - j, S.dz * half, sy / S.NY);
  return b2 > 4 ? BIG : Math.sqrt(b2 + s * s) - SH_T;
}
// a plank deck recorded by zones.js deck(): the same rows, planks and holes
function makeDeckSheet(H, rec) {
  const half = H.L * 0.5, rows = [];
  for (let zz = rec.z0 * half; zz < rec.z1 * half; zz += rec.row) {
    const zn = zz / half, y = rec.yn * sheerY(H, zn), w = hullW(H, zn, rec.yn) * 0.98, holes = [];
    for (let x = -w; x < w - rec.plank * 0.5; x += rec.plank) holes.push(rec.hole && rec.hole(zn, x / Math.max(w, 0.1)) ? 1 : 0);
    rows.push({ y, w, holes });
  }
  const D = { rows, zs: rec.z0 * half, row: rec.row, plank: rec.plank, yMin: Math.min(...rows.map((r) => r.y)), yMax: Math.max(...rows.map((r) => r.y)), wMax: Math.max(...rows.map((r) => r.w)) };
  D.isHole = (k, p) => { if (k < 0 || k >= rows.length) return true; const R = rows[k]; return p < 0 || p >= R.holes.length || R.holes[p] === 1; };
  return D;
}
function deckSheetD(D, x, y, z) {
  if (y < D.yMin - 1.2 || y > D.yMax + 1.2 || Math.abs(x) > D.wMax + 1.2) return BIG;
  const fk = (z - D.zs) / D.row, k = Math.floor(fk);
  if (k < -2 || k > D.rows.length + 1) return BIG;
  const R = D.rows[clamp(k, 0, D.rows.length - 1)], fp = (x + R.w) / D.plank, p = Math.floor(fp), s = y - R.y;
  if (!D.isHole(k, p)) return Math.abs(s) - 0.06;
  // in a hole: the nearest solid plank in this row or the rows either side (rows differ in width, so each has its own index)
  const fz = fk - k; let b2 = 1e9;
  for (let dk = -1; dk <= 1; dk++) {
    const q = k + dk; if (q < 0 || q >= D.rows.length) continue;
    const Rq = D.rows[q], fq = (x + Rq.w) / D.plank, pq = Math.floor(fq), fx = fq - pq, ez = dk < 0 ? fz * D.row : dk > 0 ? (1 - fz) * D.row : 0;
    for (let dp = -1; dp <= 1; dp++) {
      if ((!dk && !dp) || D.isHole(q, pq + dp)) continue;
      const ex = dp < 0 ? fx * D.plank : dp > 0 ? (1 - fx) * D.plank : 0, e2 = ex * ex + ez * ez;
      if (e2 < b2) b2 = e2;
    }
  }
  return b2 > 4 ? BIG : Math.sqrt(b2 + s * s) - 0.06;
}
// a tube along z (a submarine's pressure hull, a flying boat's fuselage): R(z), centre height cy(z), cells around and along
function makeTube({ z0, z1, NA, NZ, R, cy, hole, t = 0.12 }) {
  const holes = new Uint8Array(NZ * NA), dz = (z1 - z0) / NZ;
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) holes[i * NA + j] = hole && hole(i, j, z0 + (i + 0.5) * dz, ((j + 0.5) / NA) * TAU - Math.PI) ? 1 : 0;
  const T = { z0, z1, NA, NZ, dz, R, cy, holes, t };
  T.isHole = (i, j) => { if (i < 0 || i >= NZ) return true; j = ((j % NA) + NA) % NA; return holes[i * NA + j] === 1; };
  return T;
}
function tubeD(T, x, y, z) {
  if (z < T.z0 - 1.2 || z > T.z1 + 1.2) return BIG;
  const zc = clamp(z, T.z0, T.z1), r = T.R(zc), dy = y - T.cy(zc), rho = Math.sqrt(x * x + dy * dy);
  if (rho > r + 1.5) return BIG;
  const s = rho - r, fu = (z - T.z0) / T.dz, a = Math.atan2(x, dy), fv = (a + Math.PI) / TAU * T.NA, i = Math.floor(fu), j = Math.floor(fv);
  if (!T.isHole(i, j)) return Math.abs(s) - T.t;
  const b2 = rim(T.isHole, i, j, fu - i, fv - j, T.dz, TAU * r / T.NA);
  return b2 > 4 ? BIG : Math.sqrt(b2 + s * s) - T.t;
}
// a round bulkhead across a tube, with a rectangular door
function discD(Q, x, y, z) {
  const dz = Math.abs(z - Q.zc) - Q.t;
  if (dz > 1.5) return BIG;
  let d = Math.max(Math.hypot(x, y - Q.cy) - Q.R, dz);
  if (Q.door) {
    const o = Q.door, qx = Math.abs(x - (o.x0 + o.x1) / 2) - (o.x1 - o.x0) / 2, qy = Math.abs(y - (o.y0 + o.y1) / 2) - (o.y1 - o.y0) / 2;
    const dd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
    d = Math.max(d, -dd);
  }
  return d;
}

// ---------------------------------------------------------------------------------------------------------------------
// The kit a section is built with: everything drawn is also solid unless told otherwise (what you see is what you hit)
// ---------------------------------------------------------------------------------------------------------------------
const COL = { wood: '#b78a5a', woodD: '#7d5a3a', woodL: '#d8b483', iron: '#5d6266', brass: '#d8b25a', rust: '#9a4f34', rustD: '#6e3727',
  steel: '#8a8478', paint: '#c9c3b2', silt: '#a89c80', grey: '#6f7478', olive: '#5f6a52' };
let TORUS = null; const torusG = () => TORUS || (TORUS = new THREE.TorusGeometry(0.5, 0.12, 6, 14));
class Kit {
  constructor(id) {
    this.id = id; this.b = new LazyBatch(); this.pk = [];   // static geometry, pickups (drawn into their own batch)
    this.boxes = []; this.caps = []; this.hulls = []; this.decks = []; this.tubes = []; this.discs = [];
    this.salvage = []; this.air = []; this.shafts = []; this.rooms = []; this.beams = []; this.schools = []; this.groupers = [];
    this.lo = new THREE.Vector3(1e9, 1e9, 1e9); this.hi = new THREE.Vector3(-1e9, -1e9, -1e9);
  }
  grow(x0, y0, z0, x1, y1, z1) { const l = this.lo, h = this.hi; l.x = Math.min(l.x, x0); l.y = Math.min(l.y, y0); l.z = Math.min(l.z, z0); h.x = Math.max(h.x, x1); h.y = Math.max(h.y, y1); h.z = Math.max(h.z, z1); }
  /** Box centred at (x, y, z), half sizes, optional rotation (XYZ Euler). */
  box(x, y, z, hx, hy, hz, color, { rx = 0, ry = 0, rz = 0, solid = true, draw = true, jitter = 0.08 } = {}) {
    if (draw) this.b.add(P.boxG(), x, y, z, { rx, ry, rz, sx: hx * 2, sy: hy * 2, sz: hz * 2, color, jitter });
    if (solid) {
      let m = null;
      if (rx || ry || rz) { _e.set(rx, ry, rz, 'XYZ'); _m4.makeRotationFromEuler(_e); const e = _m4.elements; m = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]; }
      const R = Math.hypot(hx, hy, hz), rec = { cx: x, cy: y, cz: z, hx, hy, hz, m, R };
      this.boxes.push(rec); this.grow(x - R, y - R, z - R, x + R, y + R, z + R);
    }
    return this;
  }
  /** Cylinder from a to b, radius r (a capsule collider). */
  cap(ax, ay, az, bx, by, bz, r, color, { solid = true, draw = true, ends = false, seg = 10 } = {}) {
    const L = Math.hypot(bx - ax, by - ay, bz - az);
    if (draw) {
      this.b.add(seg === 6 ? P.cylG() : P.cylG(), (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, { ry: Math.atan2(bx - ax, bz - az), rx: Math.atan2(Math.hypot(bx - ax, bz - az), by - ay), order: 'YXZ', sx: r * 2, sy: L, sz: r * 2, color });
      if (ends) { this.b.add(P.sphG(), ax, ay, az, { sx: r * 2, sy: r * 2, sz: r * 2, color }); this.b.add(P.sphG(), bx, by, bz, { sx: r * 2, sy: r * 2, sz: r * 2, color }); }
    }
    if (solid) { this.caps.push({ ax, ay, az, bx, by, bz, r }); this.grow(Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r); }
    return this;
  }
  ball(x, y, z, r, color, solid = true) { this.b.add(P.sphG(), x, y, z, { sx: r * 2, sy: r * 2, sz: r * 2, color }); if (solid) this.cap(x, y, z, x, y + 1e-3, z, r, color, { draw: false }); }
  ring(x, y, z, r, color, o = {}) { this.b.add(torusG(), x, y, z, { ...o, sx: r * 2, sy: r * 2, sz: r * 2, color }); }
  quad(a, b, c, d, color) { this.b.ops.push([QUAD, a, b, c, d, color]); }   // a flat quad (hull plates, tube skins)
  /** A zones.js hull shell (H.shells record) or deck (H.decks record): solid only, zones draws them. */
  hullFrom(H) {
    for (const S of H.shells || []) { this.hulls.push(makeHullSheet(H, S.side, S.z0, S.z1, S.NZ, S.NY, S.hole)); }
    for (const D of H.decks || []) this.decks.push(makeDeckSheet(H, D));
    for (const q of H.solids || []) this.box(q.x, q.y, q.z, q.hx, q.hy, q.hz, null, { draw: false });
    for (const c of H.caps || []) this.cap(c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.r, null, { draw: false });
    const top = Math.max(...[-1, -0.5, 0, 0.5, 1].map((zn) => sheerY(H, zn)));
    const sh = H.shells || [], za = sh.length ? Math.min(...sh.map((q) => q.z0)) : -1, zb = sh.length ? Math.max(...sh.map((q) => q.z1)) : 1;   // a half hull (the steamer) covers only its own half
    this.grow(-H.B * 0.5 - 0.5, 0, za * H.L * 0.5 - 0.5, H.B * 0.5 + 0.5, top + 0.5, zb * H.L * 0.5 + 0.5);
  }
  /** Our own hull side: drawn plate by plate (holes left out) and solid. */
  hullDraw(H, side, z0, z1, NZ, NY, hole, colFn) {
    const S = makeHullSheet(H, side, z0, z1, NZ, NY, hole); this.hulls.push(S);
    const Pt = (zn, yn) => [side * hullW(H, zn, yn), yn * sheerY(H, zn), zn * H.L * 0.5];
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NY; j++) {
      if (S.holes[i * NY + j]) continue;
      const za = z0 + i * S.dz, zb = za + S.dz, ya = j / NY, yb = (j + 1) / NY, col = colFn(i, j);
      if (side > 0) this.quad(Pt(za, ya), Pt(zb, ya), Pt(zb, yb), Pt(za, yb), col); else this.quad(Pt(za, ya), Pt(za, yb), Pt(zb, yb), Pt(zb, ya), col);
    }
    this.grow(-H.B * 0.5 - 0.5, 0, H.L * 0.5 * z0 - 0.5, H.B * 0.5 + 0.5, sheerY(H, 1) + 0.5, H.L * 0.5 * z1 + 0.5);
  }
  /** A tube skin (see makeTube): drawn cell by cell and solid. */
  tube(o, colFn) {
    const T = makeTube(o); this.tubes.push(T);
    const Pt = (z, a) => { const r = T.R(z); return [Math.sin(a) * r, T.cy(z) + Math.cos(a) * r, z]; };
    for (let i = 0; i < T.NZ; i++) for (let j = 0; j < T.NA; j++) {
      if (T.holes[i * T.NA + j]) continue;
      const za = T.z0 + i * T.dz, zb = za + T.dz, aa = j / T.NA * TAU - Math.PI, ab = aa + TAU / T.NA;
      this.quad(Pt(za, aa), Pt(zb, aa), Pt(zb, ab), Pt(za, ab), colFn(i, j));
    }
    let rMax = 0, yLo = 1e9, yHi = -1e9; for (let z = T.z0; z <= T.z1; z += 0.5) { rMax = Math.max(rMax, T.R(z)); yLo = Math.min(yLo, T.cy(z) - T.R(z)); yHi = Math.max(yHi, T.cy(z) + T.R(z)); }
    this.grow(-rMax - 0.3, yLo - 0.3, T.z0 - 0.3, rMax + 0.3, yHi + 0.3, T.z1 + 0.3);
    return T;
  }
  /** A round bulkhead at z = zc across a tube (radius R, centre height cy) with an optional door {x0, x1, y0, y1}. */
  disc(zc, cy, R, door, color, t = 0.07) {
    this.discs.push({ zc, cy, R, t, door });
    for (let x = -R + 0.14; x < R; x += 0.28) {
      const h = Math.sqrt(Math.max(0, R * R - x * x)) - 0.03; if (h < 0.1) continue;
      const pieces = door && x > door.x0 - 0.14 && x < door.x1 + 0.14 ? [[cy - h, door.y0], [door.y1, cy + h]] : [[cy - h, cy + h]];
      for (const [y0, y1] of pieces) if (y1 - y0 > 0.02) this.b.add(P.boxG(), x, (y0 + y1) / 2, zc, { sx: 0.27, sy: y1 - y0, sz: t * 2, color, jitter: 0.1 });
    }
  }
  /** Floor across a hull at height y from za to zb (rows 0.9 m long, boards across), with a rectangular cut {x0,x1,z0,z1}. */
  floor(H, y, za, zb, color, cut = null, inset = 0.06) {
    const half = H.L * 0.5;
    for (let z = za; z < zb - 0.05; z += 0.9) {
      const z1 = Math.min(zb, z + 0.9), zm = (z + z1) / 2, zn = zm / half, w = Math.max(0, hullW(H, clamp(zn, -1, 1), clamp(y / sheerY(H, zn), 0, 1)) - inset);
      if (w < 0.3) continue;
      const pieces = cut && z1 > cut.z0 && z < cut.z1 ? [[-w, cut.x0], [cut.x1, w]] : [[-w, w]];
      if (cut && z1 > cut.z0 && z < cut.z1) {   // rows only partly cut: the uncut ends of the row
        if (z < cut.z0) this.box(0, y, (z + cut.z0) / 2, w, 0.05, (cut.z0 - z) / 2, null, { draw: false });
        if (z1 > cut.z1) this.box(0, y, (cut.z1 + z1) / 2, w, 0.05, (z1 - cut.z1) / 2, null, { draw: false });
      }
      for (const [x0, x1] of pieces) if (x1 - x0 > 0.05) this.box((x0 + x1) / 2, y, zm, (x1 - x0) / 2, 0.05, (z1 - z) / 2, null, { draw: false });
      // boards (drawn): 0.3 m wide, a little jitter, gaps
      for (let x = -w; x < w - 0.05; x += 0.3) {
        const xc = Math.min(w, x + 0.3), inCut = cut && xc > cut.x0 && x < cut.x1 && z1 > cut.z0 && z < cut.z1;
        if (inCut) continue;
        this.b.add(P.boxG(), (x + xc) / 2, y, zm, { sx: (xc - x) * 0.92, sy: 0.1, sz: (z1 - z) * 0.97, color, jitter: 0.14 });
      }
    }
  }
  /** Transverse bulkhead at z from y0 to y1, planked in 0.35 m strakes that follow the hull, with doors [{x, w, y0, h}]. */
  bulkhead(H, z, y0, y1, doors, color, t = 0.06) {
    const half = H.L * 0.5, zn = clamp(z / half, -1, 1);
    for (let y = y0; y < y1 - 0.02; y += 0.35) {
      const ya = y, yb = Math.min(y1, y + 0.35), ym = (ya + yb) / 2, w = Math.max(0, hullW(H, zn, clamp(ym / sheerY(H, zn), 0, 1.05)) - 0.04);
      if (w < 0.1) continue;
      let segs = [[-w, w]];
      for (const d of doors || []) {
        if (yb <= d.y0 || ya >= d.y0 + d.h) continue;
        const out = []; for (const [a, b] of segs) { if (d.x + d.w / 2 <= a || d.x - d.w / 2 >= b) out.push([a, b]); else { if (d.x - d.w / 2 > a) out.push([a, d.x - d.w / 2]); if (d.x + d.w / 2 < b) out.push([d.x + d.w / 2, b]); } }
        segs = out;
      }
      for (const [a, b] of segs) if (b - a > 0.04) this.box((a + b) / 2, ym, z, (b - a) / 2, (yb - ya) / 2 * 0.97, t, color, { jitter: 0.12 });
    }
  }
  /** Pickup (local position). kind: 'loot' | 'money' | 'chest' | 'page'. draw(batch, x, y, z) draws it. */
  pick(o) { this.pk.push(o); }
  page(id, x, y, z, draw) { const P0 = PAGE[id]; this.pk.push({ id, x, y, z, kind: 'page', label: 'read the ' + P0.page.title.replace(/^(A|An|The) /, '').toLowerCase(), draw }); }
}

// Drawing is recorded while a section is laid out and replayed into a real P.Batch over several frames (buildSection).
const QUAD = {};
class LazyBatch { constructor() { this.ops = []; } add(g, x, y, z, o) { this.ops.push([g, x, y, z, o]); return this; } }
function quadInto(B, a, b, c, d, color) {
  const base = B.pos.length / 3, col = typeof color === 'string' ? P.C(color) : color;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  B.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  for (let k = 0; k < 4; k++) { B.nor.push(nx, ny, nz); B.col.push(col.r, col.g, col.b); }
  B.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

// ---------------------------------------------------------------------------------------------------------------------
// Small drawn things (into a P.Batch)
// ---------------------------------------------------------------------------------------------------------------------
const D = {
  paper(b, x, y, z, ry = 0, col = '#efe6cf') { b.add(P.boxG(), x, y + 0.012, z, { ry, sx: 0.24, sy: 0.012, sz: 0.3, color: col, jitter: 0.03 }); },
  tag(b, x, y, z, ry = 0) { b.add(P.boxG(), x, y + 0.02, z, { ry, sx: 0.14, sy: 0.02, sz: 0.09, color: '#8d9196', jitter: 0.05 }); },
  token(b, x, y, z) { b.add(P.cylG(), x, y + 0.02, z, { sx: 0.12, sy: 0.03, sz: 0.12, color: '#a8643f' }); },
  bell(b, x, y, z, s = 1, tilt = 1.2) {
    b.add(P.coneG(), x, y + 0.2 * s, z, { rz: tilt, sx: 0.42 * s, sy: 0.42 * s, sz: 0.42 * s, color: '#b98a3c' });
    b.add(torusG(), x - Math.sin(tilt) * 0.2 * s, y + 0.2 * s - Math.cos(tilt) * 0.2 * s + 0.2 * s, z, { rz: tilt, rx: Math.PI / 2, sx: 0.4 * s, sy: 0.4 * s, sz: 0.4 * s, color: '#a57a33' });
  },
  astrolabe(b, x, y, z, ry = 0) { b.add(torusG(), x, y + 0.03, z, { rx: Math.PI / 2, ry, sx: 0.22, sy: 0.22, sz: 0.22, color: '#d9b35c' }); b.add(P.boxG(), x, y + 0.03, z, { ry, sx: 0.2, sy: 0.015, sz: 0.02, color: '#c9a24a' }); },
  spyglass(b, x, y, z, ry = 0) { b.add(P.cylG(), x, y + 0.04, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.07, sy: 0.45, sz: 0.07, color: '#c9a24a' }); },
  crate(b, x, y, z, ry = 0, s = 1, col = '#8a6a48') { b.add(P.boxG(), x, y + 0.3 * s, z, { ry, sx: 0.8 * s, sy: 0.6 * s, sz: 0.6 * s, color: col, jitter: 0.12 }); b.add(P.boxG(), x, y + 0.3 * s, z, { ry, sx: 0.84 * s, sy: 0.08 * s, sz: 0.64 * s, color: '#5e452e' }); },
  cask(b, x, y, z, ry = 0) { b.add(P.cylG(), x, y + 0.28, z, { ry, rz: Math.PI / 2, order: 'YXZ', sx: 0.5, sy: 0.7, sz: 0.5, color: '#7a5636' }); b.add(P.cylG(), x, y + 0.28, z, { ry, rz: Math.PI / 2, order: 'YXZ', sx: 0.52, sy: 0.08, sz: 0.52, color: '#4c4c4c' }); },
  bale(b, x, y, z, ry = 0) { b.add(P.boxG(), x, y + 0.22, z, { ry, sx: 0.7, sy: 0.44, sz: 0.5, color: '#9a7d4e', jitter: 0.18 }); },
  silverBar(b, x, y, z, ry = 0) { b.add(P.boxG(), x, y + 0.04, z, { ry, sx: 0.24, sy: 0.08, sz: 0.1, color: '#c9ced3', jitter: 0.03 }); },
  goblet(b, x, y, z) { P.goblet(b, x, y, z); },
  lamp(b, x, y, z, ry = 0) { b.add(P.sphG(), x, y + 0.05, z, { ry, sx: 0.16, sy: 0.08, sz: 0.11, color: '#b8734a' }); b.add(P.coneG(), x + Math.sin(ry) * 0.09, y + 0.06, z + Math.cos(ry) * 0.09, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.05, sy: 0.08, sz: 0.05, color: '#a4643f' }); },
  mirror(b, x, y, z, ry = 0) { b.add(P.cylG(), x, y + 0.015, z, { ry, sx: 0.2, sy: 0.02, sz: 0.2, color: '#8fae8a' }); b.add(P.boxG(), x + Math.sin(ry) * 0.15, y + 0.015, z + Math.cos(ry) * 0.15, { ry, sx: 0.04, sy: 0.02, sz: 0.12, color: '#6f8a6a' }); },
  telegraph(b, x, y, z, ry = 0) { b.add(P.cylG(), x, y + 0.45, z, { ry, sx: 0.12, sy: 0.9, sz: 0.12, color: '#c9a24a' }); b.add(P.cylG(), x, y + 1.0, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.42, sy: 0.14, sz: 0.42, color: '#d9b35c' }); b.add(P.cylG(), x + Math.sin(ry) * 0.07, y + 1.0, z + Math.cos(ry) * 0.07, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.34, sy: 0.02, sz: 0.34, color: '#efe6cf' }); },
  gauge(b, x, y, z, ry = 0) { b.add(P.cylG(), x, y, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.2, sy: 0.07, sz: 0.2, color: '#c9a24a' }); b.add(P.cylG(), x + Math.sin(ry) * 0.04, y, z + Math.cos(ry) * 0.04, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.16, sy: 0.01, sz: 0.16, color: '#efe6cf' }); },
  sewing(b, x, y, z, ry = 0) { D.crate(b, x, y, z, ry, 0.8, '#7a5a3a'); },
  watch(b, x, y, z) { b.add(P.cylG(), x, y + 0.012, z, { sx: 0.06, sy: 0.02, sz: 0.06, color: '#d9b35c' }); },
  sextant(b, x, y, z, ry = 0) { b.add(P.coneG(), x, y + 0.04, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.26, sy: 0.03, sz: 0.24, color: '#c9a24a' }); },
  flaregun(b, x, y, z, ry = 0) { b.add(P.boxG(), x, y + 0.04, z, { ry, sx: 0.06, sy: 0.07, sz: 0.24, color: '#c9a24a' }); b.add(P.cylG(), x, y + 0.08, z + 0.05, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.09, sy: 0.18, sz: 0.09, color: '#b8893a' }); },
  binoculars(b, x, y, z, ry = 0) { for (const s of [-1, 1]) b.add(P.cylG(), x + Math.cos(ry) * s * 0.05, y + 0.05, z - Math.sin(ry) * s * 0.05, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.08, sy: 0.16, sz: 0.08, color: '#2f3134' }); },
  chrono(b, x, y, z, ry = 0) { b.add(P.boxG(), x, y + 0.09, z, { ry, sx: 0.22, sy: 0.18, sz: 0.22, color: '#6a4a2e' }); b.add(P.cylG(), x, y + 0.19, z, { ry, sx: 0.16, sy: 0.02, sz: 0.16, color: '#d9b35c' }); },
  depthgauge(b, x, y, z, ry = 0) { D.gauge(b, x, y, z, ry); },
  pistol(b, x, y, z, ry = 0) { b.add(P.boxG(), x, y + 0.03, z, { ry, sx: 0.05, sy: 0.05, sz: 0.3, color: '#4b4f52' }); b.add(P.boxG(), x, y + 0.03, z - 0.14, { ry, sx: 0.06, sy: 0.08, sz: 0.1, color: '#6a4a2e' }); },
  cannon(b, x, y, z, ry = 0, len = 2.1) { b.add(P.cylG(), x, y + 0.22, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.36, sy: len, sz: 0.36, color: '#5b7a5e' }); b.add(P.sphG(), x - Math.sin(ry) * len * 0.5, y + 0.22, z - Math.cos(ry) * len * 0.5, { sx: 0.42, sy: 0.42, sz: 0.42, color: '#52705a' }); },
  swivel(b, x, y, z, ry = 0) { D.cannon(b, x, y, z, ry, 1.1); b.add(P.boxG(), x, y + 0.1, z, { ry, sx: 0.35, sy: 0.2, sz: 0.1, color: '#4b4f52' }); },
  statue(b, x, y, z, ry = 0) {   // a bronze figure lying on its back: body, head, an arm
    const c = '#4f7a64', fx = Math.sin(ry), fz = Math.cos(ry);
    b.add(P.cylG(), x, y + 0.28, z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.52, sy: 1.4, sz: 0.42, color: c });
    b.add(P.sphG(), x + fx * 0.95, y + 0.3, z + fz * 0.95, { sx: 0.4, sy: 0.4, sz: 0.44, color: c });
    for (const s of [-1, 1]) b.add(P.cylG(), x - fx * 1.15 + fz * s * 0.13, y + 0.22, z - fz * 1.15 - fx * s * 0.13, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.2, sy: 0.95, sz: 0.2, color: c });
    b.add(P.cylG(), x + fx * 0.3 + fz * 0.42, y + 0.45, z + fz * 0.3 - fx * 0.42, { ry: ry + 0.6, rx: 1.1, order: 'YXZ', sx: 0.15, sy: 0.8, sz: 0.15, color: c });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// The sections (local frames: bow toward +z, y up)
// ---------------------------------------------------------------------------------------------------------------------
const LOOTPICK = (K, id, loot, x, y, z, draw, label) => K.pick({ id, x, y, z, kind: 'loot', loot, label: label || 'take the ' + WRECK_LOOT[loot].name.toLowerCase(), draw });

function makeGalleon(K, H) {
  const G = GALLEON, half = H.L * 0.5, gd = G.gunDeck, hf = G.holdFloor, deckY = (z) => 0.72 * sheerY(H, z / half);
  K.hullFrom(H);
  // floors: the hold (with a crawl room forward) and the gun deck, which also floors the great cabin
  K.floor(H, hf, -7, 12, COL.woodD);
  K.floor(H, gd, -13.2, 10.8, COL.wood, { x0: -0.75, x1: 0.75, z0: 3.6, z1: 5.0 });
  // bulkheads: hold aft (solid), hold forward with a low crawl gap, gun deck forward, the great cabin's door
  K.bulkhead(H, -7, hf + 0.05, gd - 0.05, [], COL.woodD);
  K.bulkhead(H, 9.5, hf + 0.05, gd - 0.05, [{ x: 0.5, w: 1.05, y0: hf + 0.05, h: 1.05 }], COL.woodD);
  K.bulkhead(H, 10.8, gd + 0.05, deckY(10.8) - 0.05, [], COL.wood);
  K.bulkhead(H, -8.4, gd + 0.05, deckY(-8.4) - 0.04, [{ x: 0.2, w: 1.1, y0: gd + 0.05, h: 1.45 }], COL.wood);
  // the great cabin: a ceiling under the poop, and the window wall facing the broken stern (the big window is broken out)
  const cy = deckY(-8.4) - 0.1, czA = -13.25, czB = -8.4;
  K.floor(H, cy, czA, czB, COL.woodL);
  K.bulkhead(H, czA, gd + 0.05, cy - 0.05, [{ x: -1.15, w: 0.55, y0: gd + 0.6, h: 0.55 }, { x: 0, w: 1.05, y0: gd + 0.3, h: 1.15 }, { x: 1.15, w: 0.55, y0: gd + 0.6, h: 0.55 }], COL.woodL);
  // cabin furniture: desk, chair, bunk, a hanging lantern
  // desk and bunk run right to the ship's side (no gap behind them for a diver to jam in)
  const wall = (z, y) => hullW(H, z / half, y / sheerY(H, z / half)) - 0.05, wd = Math.min(wall(-12.35, gd + 0.4), wall(-10.85, gd + 0.4)), wb = Math.min(wall(-11.6, gd + 0.35), wall(-9.6, gd + 0.35));
  K.box((0.55 + wd) / 2, gd + 0.4, -11.6, (wd - 0.55) / 2, 0.35, 0.75, COL.woodD); K.box((0.5 + wd) / 2, gd + 0.78, -11.6, (wd - 0.5) / 2 + 0.03, 0.03, 0.8, COL.wood);
  K.box(0.2, gd + 0.25, -11.4, 0.22, 0.25, 0.22, COL.wood, { ry: 0.4 });
  K.box(-(0.8 + wb) / 2, gd + 0.35, -10.6, (wb - 0.8) / 2, 0.3, 1.0, COL.woodD); K.box(-(0.83 + wb) / 2, gd + 0.67, -10.6, (wb - 0.83) / 2, 0.05, 0.95, '#8a7a6a');
  P.lantern(K.b, -0.2, cy - 0.65, -9.6);
  K.air.push({ x0: -1.7, x1: 1.7, y0: gd + 0.2, y1: cy - 0.06, z0: czA + 0.15, z1: czB - 0.15 });
  // gun deck: carriages under the guns run out through the ports (zones.js draws the barrels), shot, a gun fallen over
  for (const i of [13, 19, 23]) { const zn = (i + 0.5) / 34 * 2 - 1, z = zn * half, w = hullW(H, zn, (G.portJ + 0.5) / 9); K.box(-w + 1.25, gd + 0.25, z, 0.5, 0.2, 0.42, COL.woodD); K.cap(-w + 1.0, gd + 0.55, z, -w + 1.8, gd + 0.55, z, 0.2, COL.iron, { ends: true }); }
  K.cap(1.6, gd + 0.25, -5.5, 1.9, gd + 0.25, -3.5, 0.2, COL.iron, { ends: true });
  for (let k = 0; k < 7; k++) K.ball(-1.5 + (k % 3) * 0.2, gd + 0.12 + (k > 4 ? 0.15 : 0), 7.0 + Math.floor(k / 3) * 0.2, 0.1, COL.iron, false);
  // hold: cargo crates (porcelain) stacked aft of the hatch, a broken beam hanging over the passage, ballast stones
  for (const [x, z, y] of [[-1.0, 0.0, 0], [-1.0, 0.9, 0], [-0.95, 0.45, 0.62], [1.05, -1.2, 0], [1.1, -0.3, 0]]) K.box(x, hf + 0.36 + y, z, 0.42, 0.31, 0.4, '#8a6a48', { ry: 0.05 });
  for (let k = 0; k < 10; k++) P.rocks(K.b, -1.2 + (k % 5) * 0.6, hf + 0.04, 6.5 + Math.floor(k / 5) * 0.8, 0.45, mulberry(k + 3), '#857f74');
  K.beams.push({ id: 'wk-beam-galleon', a: [1.0, gd - 0.12, -3.4], b0: [-0.45, hf + 0.95, -2.5], b1: [-0.85, hf + 0.2, -2.1], r: 0.15, col: COL.woodD });
  // light through the deck's holes and down the hatch
  K.shafts.push({ x: 1.4, y0: deckY(-2), y1: gd + 0.1, z: -2, r: 0.9 }, { x: 1.9, y0: deckY(2.5), y1: gd + 0.1, z: 2.5, r: 0.8 }, { x: 0, y0: gd + 0.05, y1: hf + 0.1, z: 4.3, r: 0.5 });
  // where to go when it is dark: each room's way out (to the breach in the high side, or the cabin's broken window)
  const breach = [[1.9, gd + 0.8, 0.5], [4.6, gd + 0.9, 0.5]], hatchUp = [[0, gd - 0.6, 4.3], [0, gd + 0.7, 4.3]];
  K.rooms.push(
    { name: 'hold', lo: [-1.8, hf, -7], hi: [1.8, gd, 9.5], path: [...hatchUp, ...breach] },
    { name: 'crawl', lo: [-1.5, hf, 9.5], hi: [1.5, gd, 12.5], path: [[0.5, hf + 0.55, 9.5], [0.3, hf + 0.8, 5.5], ...hatchUp, ...breach] },
    { name: 'gundeck-fwd', lo: [-2.6, gd, 5.2], hi: [2.6, gd + 1.8, 10.8], path: [[1.5, gd + 0.8, 4.5], ...breach] },
    { name: 'gundeck-aft', lo: [-2.6, gd, -8.4], hi: [2.6, gd + 1.8, -5.0], path: [[1.4, gd + 0.8, -3], ...breach] },
    { name: 'cabin', lo: [-2, gd, czA], hi: [2, cy, czB], path: [[0, gd + 0.95, czA + 0.6], [0, gd + 0.88, czA - 0.2], [0, gd + 0.88, czA - 2.2]] });
  K.schools.push({ n: 34, lo: [-2.2, gd + 0.4, 5.8], hi: [2.2, gd + 1.35, 10.2] }, { n: 16, lo: [-1.2, hf + 0.4, 9.8], hi: [1.2, hf + 1.3, 11.8] });
  K.groupers.push({ lo: [-1.4, hf + 0.5, -6.2], hi: [1.4, gd - 0.45, 8.6], den: [0.2, hf + 0.8, -5.8], s: 1.15 });
  // loot
  const cf = gd + 0.05;
  K.pick({ id: 'wk-gal-chest', x: -0.6, y: cf, z: -12.5, kind: 'chest', loot: 'silver', amount: 260, label: 'open the master\'s chest', draw: (b) => P.chest(b, -0.6, cf, -12.5, Math.PI, 1.0) });
  LOOTPICK(K, 'wk-gal-astrolabe', 'astrolabe', 1.2, gd + 0.81, -11.9, (b) => D.astrolabe(b, 1.2, gd + 0.81, -11.9, 0.4));
  K.page('pg-gal-2', 0.85, gd + 0.81, -11.3, (b) => D.paper(b, 0.85, gd + 0.81, -11.3, 0.3));
  LOOTPICK(K, 'wk-gal-spyglass', 'spyglass', -1.25, gd + 0.72, -10.0, (b) => D.spyglass(b, -1.25, gd + 0.72, -10.0, 0.2));
  K.page('pg-gal-1', -1.5, gd + 0.05, 8.2, (b) => D.paper(b, -1.5, gd + 0.05, 8.2, 1.1, '#e3d6b4'));
  LOOTPICK(K, 'wk-gal-bell', 'bell', 1.3, gd + 0.05, 9.6, (b) => D.bell(b, 1.3, gd + 0.05, 9.6, 1.1));
  K.pick({ id: 'wk-gal-coins', x: 0.9, y: gd + 0.05, z: -6.2, kind: 'money', amount: 70, label: 'pick up the gold coins', draw: (b) => P.coins(b, 0.9, gd + 0.05, -6.2, 12, 0.35, mulberry(21)) });
  LOOTPICK(K, 'wk-gal-porcelain-1', 'porcelain', -1.0, hf + 1.29, 0.45, (b) => D.crate(b, -1.0, hf + 1.29, 0.45 + 0.0, 0.1, 0.55, '#a08060'), 'open the crate of porcelain');
  LOOTPICK(K, 'wk-gal-porcelain-2', 'porcelain', 0.9, hf + 0.05, 2.3, (b) => D.crate(b, 0.9, hf + 0.05, 2.3, -0.3, 0.6, '#a08060'), 'open the crate of porcelain');
  LOOTPICK(K, 'wk-gal-goblet', 'goblet', -0.4, hf + 0.05, 11.2, (b) => D.goblet(b, -0.4, hf + 0.05, 11.2));
  K.pick({ id: 'wk-gal-crawl-coins', x: 0.5, y: hf + 0.05, z: 10.8, kind: 'money', amount: 55, label: 'pick up the silver coins', draw: (b) => P.coins(b, 0.5, hf + 0.05, 10.8, 10, 0.3, mulberry(22)) });
  // two cannon that fell out through the breach onto the sand: too heavy to carry
  K.salvage.push({ id: 'wk-gal-cannon-1', kind: 'cannon', lx: 6.5, lz: -2.5, ry: 0.4 }, { id: 'wk-gal-cannon-2', kind: 'cannon', lx: 7.8, lz: 3.5, ry: 2.1 });
}

function makeSchooner(K, H) {
  K.hullFrom(H);
  const hf = 0.85, dy = (z) => 0.96 * sheerY(H, z / 11);
  K.floor(H, hf, -6.5, 8.5, COL.woodD);
  K.bulkhead(H, -6.5, hf + 0.05, dy(-6.5) - 0.06, [], COL.woodD);
  K.bulkhead(H, 8.5, hf + 0.05, dy(8.5) - 0.06, [], COL.woodD);
  // the false bulkhead: boards with one loose panel (a gap you can just get through) hiding the smugglers' locker
  K.bulkhead(H, 6.3, hf + 0.05, dy(6.3) - 0.06, [{ x: 0.35, w: 0.98, y0: hf + 0.1, h: 1.05 }], '#86664a');
  K.box(1.35, hf + 0.55, 5.8, 0.3, 0.5, 0.03, '#86664a', { rx: 0.15, rz: 0.3 });   // the panel, pulled aside
  // cargo: salt-fish barrels (the cover), casks, bales
  for (let k = 0; k < 6; k++) { const x = (k % 2 ? 0.75 : -0.75), z = -5.6 + Math.floor(k / 2) * 1.05; K.cap(x, hf + 0.05, z, x, hf + 0.95, z, 0.38, '#7a5636', { ends: false }); }
  K.box(-0.8, hf + 0.3, 4.2, 0.4, 0.3, 0.55, '#7a5a3a'); K.box(0.9, hf + 0.25, 4.8, 0.35, 0.25, 0.4, '#9a7d4e');
  K.shafts.push({ x: 0, y0: dy(2.5) + 0.3, y1: hf + 0.1, z: 2.5, r: 0.6 });
  const out = [[0, hf + 1.0, 2.5], [0, dy(2.5) + 0.9, 2.5]];
  K.rooms.push({ name: 'hold', lo: [-1.6, hf, -6.5], hi: [1.6, dy(0), 6.3], path: out },
    { name: 'locker', lo: [-1.3, hf, 6.3], hi: [1.3, dy(7), 8.5], path: [[0.35, hf + 0.62, 6.5], [0.35, hf + 0.62, 6.0], [0.0, hf + 1.15, 4.0], ...out] });
  K.schools.push({ n: 26, lo: [-1.1, hf + 0.4, -4.5], hi: [1.1, hf + 1.6, 0.5] });
  K.page('pg-sch-1', 0.9, hf + 0.55, 4.8, (b) => D.paper(b, 0.9, hf + 0.55, 4.8, 0.5, '#e8dcbc'));
  K.page('pg-sch-2', -0.5, hf + 0.05, 7.7, (b) => D.paper(b, -0.5, hf + 0.05, 7.7, -0.4));
  LOOTPICK(K, 'wk-sch-rum-1', 'rum', -0.9, hf + 0.05, 1.6, (b) => D.cask(b, -0.9, hf + 0.05, 1.6, 0.3), 'take the cask of rum');
  LOOTPICK(K, 'wk-sch-rum-2', 'rum', 0.8, hf + 0.05, -0.8, (b) => D.cask(b, 0.8, hf + 0.05, -0.8, 1.2), 'take the cask of rum');
  LOOTPICK(K, 'wk-sch-tobacco', 'tobacco', -0.8, hf + 0.62, 4.2, (b) => D.bale(b, -0.8, hf + 0.62, 4.2, 0.1));
  K.pick({ id: 'wk-sch-box', x: 0.45, y: hf + 0.05, z: 7.6, kind: 'chest', loot: 'pistol', amount: 220, label: 'open the box behind the boards', draw: (b) => P.chest(b, 0.45, hf + 0.05, 7.6, 0.2, 0.75) });
  K.salvage.push({ id: 'wk-sch-swivel', kind: 'swivel', lx: -5.5, lz: 3.0, ry: 0.9 });
}

function makeSteamerBow(K, H) {
  K.hullFrom(H);
  const hf = 1.3, deck = (z) => sheerY(H, z / 23);
  K.floor(H, hf, 2.4, 19.6, '#6b5a4a');
  K.bulkhead(H, 19.6, 0.1, deck(19.6) - 0.06, [], COL.rust);   // the collision bulkhead: closes the narrow bow below and ahead of the floor
  K.bulkhead(H, 14, hf + 0.05, deck(14) - 0.06, [{ x: -0.8, w: 1.1, y0: hf + 0.05, h: 1.6 }], COL.rust);
  // cargo: crates of sewing machines and peaches in stacks, the hatch coaming above
  const rng = mulberry(77);
  // crates stowed tight against the ship's sides, rows touching (no crevices to jam a diver in)
  for (let k = 0; k < 20; k++) { const sd = k % 2 ? 1 : -1, z = 3.2 + Math.floor(k / 2) * 0.95, zn = z / 23, w = Math.min(hullW(H, zn, (hf + 0.05) / sheerY(H, zn)), hullW(H, zn, (hf + 1.3) / sheerY(H, zn))) - 0.05, x = sd * (w - 0.5), lv = rng() < 0.4 ? 1 : 0; K.box(x, hf + 0.35, z, 0.5, 0.3, 0.45, '#7a5a3a', { ry: (rng() - 0.5) * 0.12 }); if (lv) K.box(x, hf + 0.97, z + 0.02, 0.47, 0.3, 0.43, '#8a6a48', { ry: (rng() - 0.5) * 0.2 }); }
  for (let k = 0; k < 4; k++) K.box(-0.6 + k * 0.45, hf + 0.15, 11.5 + (k % 2) * 0.5, 0.2, 0.15, 0.25, '#b0a080');
  // the forepeak: chain locker, the strongbox, the bell fallen off its bracket
  K.cap(1.2, hf + 0.05, 17.8, 1.2, deck(17.8) - 0.1, 17.8, 0.35, COL.iron);
  for (let k = 0; k < 6; k++) K.ring(1.0 + (k % 2) * 0.25, hf + 0.1 + k * 0.03, 16.6 + k * 0.12, 0.16, COL.iron, { rx: Math.PI / 2 });
  K.shafts.push({ x: 0, y0: deck(7) + 0.4, y1: hf + 0.1, z: 7, r: 1.1 });
  const up = [[0, deck(7) - 1.5, 7], [0, deck(7) + 1.2, 7]];
  K.rooms.push({ name: 'hold', lo: [-3.4, hf, 2.4], hi: [3.4, deck(7), 14], path: up },
    { name: 'forepeak', lo: [-2.4, hf, 14], hi: [2.4, deck(17), 19.6], path: [[-0.8, hf + 0.8, 14], [0, hf + 2, 9], ...up] });
  K.schools.push({ n: 30, lo: [-1.6, hf + 0.4, 14.5], hi: [1.4, hf + 2.0, 18.6] });
  K.groupers.push({ lo: [-2.5, hf + 0.6, 3.0], hi: [2.5, hf + 3.5, 13.2], den: [-0.4, hf + 0.8, 12.6], s: 1.25 });
  K.page('pg-stm-1', 0.6, hf + 0.33, 11.4, (b) => D.paper(b, 0.6, hf + 0.33, 11.4, 0.2));
  LOOTPICK(K, 'wk-stm-sewing', 'sewing', -2.2, hf + 0.67, 9.3, (b) => D.sewing(b, -2.2, hf + 0.67, 9.3, 0.2), 'take the sewing machine');
  K.pick({ id: 'wk-stm-strongbox', x: -1.0, y: hf + 0.05, z: 16.4, kind: 'chest', loot: 'watch', amount: 320, label: 'open the bank\'s strongbox', draw: (b) => P.chest(b, -1.0, hf + 0.05, 16.4, 0.4, 0.9) });
  LOOTPICK(K, 'wk-stm-bell', 'bell', 0.2, hf + 0.05, 18.4, (b) => D.bell(b, 0.2, hf + 0.05, 18.4, 1.0, 1.4));
}

function makeSteamerStern(K, H) {
  K.hullFrom(H);
  const ef = 2.0, deck = (z) => sheerY(H, z / 23);
  K.floor(H, ef, -11, -1.4, '#55595c');
  // the engine: bedplate, three cylinders, the crank pit; a catwalk girder hangs loose aft
  K.box(0, ef + 0.75, -7, 0.85, 0.75, 2.3, '#4f5356');
  for (const z of [-8.5, -7, -5.5]) { K.cap(0, ef + 1.5, z, 0, ef + 2.9, z, 0.55, '#5d6266'); K.cap(0, ef + 2.9, z, 0, ef + 3.3, z, 0.25, COL.brass); }
  K.cap(0, ef + 0.9, -9.8, 0, ef + 0.9, -4.3, 0.18, COL.steel);
  K.box(-2.0, ef + 0.55, -2.6, 0.35, 0.55, 0.3, '#4f5356');   // the control stand
  K.beams.push({ id: 'wk-beam-steamer', a: [2.3, ef + 2.9, -9.5], b0: [0.95, ef + 1.9, -9.7], b1: [0.6, ef + 0.25, -9.8], r: 0.13, col: COL.rustD });
  // aft bulkhead with the door to the shaft tunnel; the tunnel and its escape trunk up to the deck
  K.bulkhead(H, -11, ef + 0.05, deck(-11) - 0.06, [{ x: 0, w: 1.2, y0: ef + 0.05, h: 1.4 }], COL.rust);
  const tf = 1.95, tc = 3.45, tz0 = -20.1, tz1 = -11, trA = -20.0, trB = -18.3;
  K.box(0, tf - 0.05, (tz0 + tz1) / 2, 0.82, 0.05, (tz1 - tz0) / 2, '#55595c');
  for (const s of [-1, 1]) K.box(s * 0.82, (tf + tc) / 2, (tz0 + tz1) / 2, 0.06, (tc - tf) / 2, (tz1 - tz0) / 2, COL.rust);
  K.box(0, tc + 0.05, (trB + tz1) / 2, 0.88, 0.05, (tz1 - trB) / 2, COL.rust);
  K.box(0, (tf + tc) / 2, tz0 - 0.06, 0.88, (tc - tf) / 2 + 0.1, 0.06, COL.rust);
  K.cap(0.55, tf + 0.25, tz0, 0.55, tf + 0.25, tz1, 0.1, COL.steel);
  const dT = deck(-19.15);
  for (const s of [-1, 1]) { K.box(s * 0.76, (tc + dT) / 2, (trA + trB) / 2, 0.06, (dT - tc) / 2, (trB - trA) / 2 + 0.06, COL.rust); K.box(0, (tc + dT) / 2, s < 0 ? trA - 0.04 : trB + 0.04, 0.76, (dT - tc) / 2, 0.06, COL.rust); }
  for (let y = tc + 0.3; y < dT - 0.1; y += 0.4) K.box(-0.55, y, trB - 0.03, 0.18, 0.02, 0.02, COL.iron, { solid: false });
  K.shafts.push({ x: 0, y0: dT + 0.3, y1: tc + 0.2, z: (trA + trB) / 2, r: 0.5 });
  const brk = [[0, ef + 2.6, -2.5], [0, ef + 3.1, 1.5]], trunk = [[0, tf + 0.7, -19.15], [0, dT + 1.0, -19.15]];
  K.rooms.push({ name: 'engine', lo: [-2.9, ef, -11], hi: [2.9, deck(-6), -1.4], path: brk },
    { name: 'tunnel-fwd', lo: [-0.8, tf, -15], hi: [0.8, tc, -11], path: [[0, ef + 0.72, -11.4], [0, ef + 0.72, -10.6], [-1.5, ef + 0.9, -10.0], [-1.5, ef + 1.4, -4.0], ...brk] },
    { name: 'tunnel-aft', lo: [-0.8, tf, trB], hi: [0.8, tc, -15], path: trunk },
    { name: 'trunk', lo: [-0.76, tf, trA], hi: [0.76, dT, trB], path: [[0, dT + 1.0, -19.15]] });
  K.schools.push({ n: 22, lo: [-0.6, tf + 0.35, -18.6], hi: [0.5, tc - 0.3, -12] });
  K.groupers.push({ lo: [-2.4, ef + 0.5, -10.6], hi: [2.4, ef + 2.8, -2.2], den: [-1.6, ef + 0.9, -10.2], s: 1.3 });
  LOOTPICK(K, 'wk-stm-telegraph', 'telegraph', -2.2, ef + 0.05, -3.6, (b) => D.telegraph(b, -2.2, ef + 0.05, -3.6, 0.3));
  LOOTPICK(K, 'wk-stm-gauge', 'gauge', 1.8, ef + 1.2, -2.0, (b) => D.gauge(b, 1.8, ef + 1.2, -2.0, -0.6));
  K.page('pg-stm-2', -2.0, ef + 1.12, -2.6, (b) => D.paper(b, -2.0, ef + 1.12, -2.6, 0.8));
  K.pick({ id: 'wk-stm-tin', x: -0.3, y: tf, z: -16.5, kind: 'money', amount: 45, label: 'open the engineer\'s tin', draw: (b) => { b.add(P.boxG(), -0.3, tf + 0.06, -16.5, { sx: 0.22, sy: 0.12, sz: 0.16, color: '#7a7f84' }); P.coins(b, -0.3, tf, -16.25, 5, 0.12, mulberry(5)); } });
}

function makeHome(K) {
  // the home wreck (world.js): ribs and a planked side; a roof of fallen deck planks over the middle makes a short
  // covered swim-through. Local frame as world.js builds it: arc(z, side, phi) = (side*hw*sin phi, 0.3 + 2.6*(1 - cos phi), z)
  const hw = (z) => 2.5 * Math.sqrt(Math.max(0, 1 - (z / 8.5) ** 2)), z0 = -3.2, z1 = 3.2;
  for (let z = z0; z < z1; z += 0.32) { const w = hw(z) * 0.97; K.box(0, 2.56, z + 0.16, w, 0.05, 0.15, (Math.round(z * 3) & 1) ? '#e3b47a' : '#c99a60', { rz: 0.03 * Math.sin(z * 3), jitter: 0.12 }); }
  // the planked side (+1, drawn by world.js): solid; the open side (-1): a few strakes low down, a gap you can look out of
  for (let lv = 0; lv < 5; lv++) {
    const phi = (lv + 0.5) / 5 * (Math.PI / 2 * 0.93), w = hw(0), x = w * Math.sin(phi), y = 0.3 + 2.6 * (1 - Math.cos(phi)), th = Math.atan2(-(w * Math.cos(phi)), 2.6 * Math.sin(phi));
    K.box(x, y, 0, 0.05, 0.31, (z1 - z0) / 2, null, { rz: th, draw: false });
    if (lv < 2) K.box(-x, y, 0, 0.05, 0.31, (z1 - z0) / 2, '#d7a66c', { rz: -th });
    else if (lv === 2) for (const [a, b] of [[z0, -0.6], [1.2, z1]]) K.box(-x, y, (a + b) / 2, 0.05, 0.31, (b - a) / 2, '#cf9d62', { rz: -th });
  }
  K.grow(-3, 0, -9, 3, 3.5, 9);
  const out = (z) => [[0, 1.4, z], [0, 1.6, z * 1.6]];
  K.rooms.push({ name: 'tunnel-a', lo: [-2.2, 0.4, z0], hi: [2.2, 2.5, 0], path: out(z0 - 0.5) }, { name: 'tunnel-b', lo: [-2.2, 0.4, 0], hi: [2.2, 2.5, z1], path: out(z1 + 0.5) });
  K.schools.push({ n: 18, lo: [-1.2, 0.9, -2.4], hi: [1.2, 2.0, 2.4] });
  K.pick({ id: 'wk-home-coins', x: -0.6, y: 0.45, z: 0.6, kind: 'money', amount: 30, label: 'pick up the coins', draw: (b) => P.coins(b, -0.6, 0.45, 0.6, 8, 0.3, mulberry(31)) });
  LOOTPICK(K, 'wk-home-spyglass', 'spyglass', 0.9, 0.5, -1.6, (b) => D.spyglass(b, 0.9, 0.5, -1.6, 1.0));
}

// the ancient trader: a low open hull half under the sand, a mound of amphorae
const ANC_H = { L: 15, B: 4.6, D: 1.9, bowP: 1.8, sternP: 1.8, transom: 0, bilge: 0.55, tumble: 0, sheer: 0.4, sternRise: 0.5, bowRise: 0.6 };
function makeAncient(K) {
  const H = ANC_H, rot = (zn, yn) => yn > 0.45 && noise3(zn * 7, yn * 5, 3) > 0.15 || yn > 0.8 && noise3(zn * 11, 1, 7) > -0.3;
  const col = (i, j) => (j % 2 ? '#7d6448' : '#6a5440');
  K.hullDraw(H, 1, -1, 1, 20, 5, rot, col); K.hullDraw(H, -1, -1, 1, 20, 5, (zn, yn) => rot(zn + 0.3, yn) || (yn > 0.35 && zn > -0.2 && zn < 0.25), col);
  for (let k = -6; k <= 6; k += 1.5) for (const s of [-1, 1]) { const zn = k / 7.5, w = hullW(H, zn, 0.8); K.cap(s * hullW(H, zn, 0.1) * 0.9, 0.2, k, s * w * 0.93, 0.8 * sheerY(H, zn), k, 0.08, '#5d4a36', { solid: false }); }
  const rng = mulberry(505);
  for (let k = 0; k < 34; k++) { const x = (rng() - 0.5) * 2.4, z = (rng() - 0.5) * 8, y = 0.75 + rng() * 0.5; P.amphora(K.b, x, y, z, rng() * TAU, rng() < 0.8, 0.9, rng() < 0.5 ? '#a8643f' : '#b8794a'); }
  K.cap(0, 1.0, -3.8, 0, 1.0, 3.8, 1.05, null, { draw: false });   // the mound
  K.rooms.push({ name: 'mound', lo: [-1.8, 2.15, -6], hi: [1.8, 3.2, 6], path: [[0, 2.6, 0], [0, 4.5, 0]] });
  K.schools.push({ n: 16, lo: [-1.5, 2.3, -3], hi: [1.5, 3.3, 3] });
  LOOTPICK(K, 'wk-anc-amphora-1', 'amphora', 1.0, 1.85, -1.5, (b) => P.amphora(b, 1.0, 1.85, -1.5, 1.2, false, 0.95));
  LOOTPICK(K, 'wk-anc-amphora-2', 'amphora', -1.1, 1.7, 2.4, (b) => P.amphora(b, -1.1, 1.7, 2.4, 0.4, true, 0.95));
  LOOTPICK(K, 'wk-anc-lamp', 'oillamp', 0.3, 2.05, 0.8, (b) => D.lamp(b, 0.3, 2.05, 0.8, 0.6));
  LOOTPICK(K, 'wk-anc-mirror', 'mirror', -0.5, 2.05, -2.6, (b) => D.mirror(b, -0.5, 2.05, -2.6, 2.0));
  K.pick({ id: 'wk-anc-coins', x: 0.4, y: 1.98, z: -0.6, kind: 'money', amount: 35, label: 'pick up the old silver coins', draw: (b) => P.coins(b, 0.4, 1.98, -0.6, 9, 0.25, mulberry(55)) });
  K.page('pg-anc-1', -0.3, 2.06, 3.2, (b) => D.tag(b, -0.3, 2.06, 3.2, 0.4));
  K.page('pg-anc-2', 0.6, 2.0, -3.4, (b) => D.token(b, 0.6, 2.0, -3.4));
  K.salvage.push({ id: 'wk-anc-statue', kind: 'statue', lx: 4.2, lz: 1.0, ry: 1.2 });
}

// the patrol seaplane: a flying boat with one wing torn off, the cockpit and the cabin to swim through
function makePlane(K) {
  const cy = (z) => (z < -3 ? 1.35 + (-3 - z) * 0.12 : z > 5 ? 1.35 - (z - 5) * 0.05 : 1.35);
  const R = (z) => (z < -3 ? 1.25 - (-3 - z) * 0.13 : z > 5 ? 1.25 - (z - 5) * 0.3 : 1.25);
  const NA = 16, z0 = -8, z1 = 7, NZ = 20, dz = (z1 - z0) / NZ;
  const hole = (i, j, z, a) => (z > -3.4 && z < -1.6 && Math.abs(Math.abs(a) - 1.0) < 0.45)   // the waist blisters, both sides
    || (z > 4.3 && z < 5.8 && Math.abs(a) < 0.62)                                                                    // the cockpit glazing, gone
    || (z > -0.2 && z < 0.55 && Math.abs(a - 2.4) < 0.4);                                                           // a rip on the low side
  const paint = (i, j) => { const a = (j + 0.5) / NA * TAU - Math.PI; return Math.abs(a) > 2.1 ? '#e6e2d8' : (i + j) % 7 === 0 ? '#41556a' : '#4a6178'; };
  K.tube({ z0, z1, NA, NZ, R, cy, hole, t: 0.1 }, paint);
  K.disc(z1, cy(z1), R(z1), null, '#41556a'); K.disc(z0, cy(z0), R(z0), null, '#41556a');
  K.disc(-5.5, cy(-5.5), R(-5.5) - 0.03, null, '#41556a');   // the tail is too narrow to swim into: closed off
  K.disc(1.0, cy(1), R(1) - 0.05, { x0: -0.52, x1: 0.52, y0: 0.9, y1: 2.25 }, '#5c6c7a');
  // floor, seats, panel, the navigator's table
  for (let z = -5.45; z < 6.2; z += 0.75) { const zz = z + 0.375, h = cy(zz) - 0.72, w = Math.sqrt(Math.max(0, R(zz) ** 2 - (cy(zz) - h) ** 2)) - 0.08; if (w > 0.2) K.box(0, h, zz, w, 0.04, 0.375, '#5a5e60'); }
  for (const s of [-1, 1]) { K.box(s * 0.58, 0.85, 3.6, 0.53, 0.2, 0.25, '#6b5a44'); K.box(s * 0.58, 1.0, 3.38, 0.4, 0.12, 0.04, '#6b5a44', { rx: 1.2 }); }   // seats, backs broken flat
  K.box(0, 1.08, 4.4, 0.9, 0.45, 0.35, '#3a4046'); K.box(0, 1.6, 4.55, 0.75, 0.2, 0.1, '#2f3438', { rx: -0.4 });   // the instrument console, seats right up against it
  K.box(0.7, 1.2, 2.6, 0.35, 0.05, 0.5, '#6b5a44'); K.box(-0.75, 1.05, 2.6, 0.25, 0.4, 0.35, '#4b5358');
  // wing on its pylon (the starboard half; the port half lies on the sand), engines, the tail
  K.box(0, 3.15, 1.5, 0.28, 0.85, 1.1, '#4a6178');
  K.box(6.2, 4.15, 1.5, 6.2, 0.18, 1.4, '#4a6178'); K.box(0.4, 4.15, 1.5, 0.6, 0.18, 1.4, '#4a6178');
  K.cap(3.2, 4.0, 0.2, 3.2, 4.0, 3.4, 0.55, '#3c4c5e', { ends: true });
  for (let k = 0; k < 3; k++) { const a = k * TAU / 3 + 0.3; K.box(3.2 + Math.sin(a) * 0.7, 4.0 + Math.cos(a) * 0.7, 3.6, 0.1, 0.7, 0.03, '#2a2a2a', { rz: -a }); }
  K.box(-5.5, 0.25, 2.4, 5.5, 0.16, 1.4, '#4a6178', { ry: 0.35, rz: 0.12 }); K.cap(-3.3, 0.6, 0.6, -2.4, 0.55, 3.6, 0.52, '#3c4c5e', { ends: true });
  K.box(0, cy(-7.5) + 1.3, -7.4, 0.07, 1.0, 0.8, '#4a6178'); K.box(0, cy(-7.5) + 0.6, -7.3, 2.6, 0.05, 0.6, '#4a6178');
  K.rooms.push({ name: 'cockpit', lo: [-1, 0.7, 1.05], hi: [1, 2.4, 4.0], path: [[0, 1.6, 0.6], [0.6, 1.9, -2.4], [2.6, 2.2, -2.4]] },
    { name: 'cabin', lo: [-1.1, 0.7, -5.4], hi: [1.1, 2.6, 1.0], path: [[0.6, 1.95, -2.4], [2.6, 2.2, -2.4]] });
  K.schools.push({ n: 20, lo: [-0.7, 1.0, -5.2], hi: [0.7, 1.8, -3.2] });
  K.page('pg-pln-1', 0.45, 1.06, 3.6, (b) => D.paper(b, 0.45, 1.06, 3.6, 0.2, '#e8e4d0'));
  K.page('pg-pln-2', 0.7, 1.26, 2.4, (b) => D.paper(b, 0.7, 1.26, 2.4, -0.3));
  LOOTPICK(K, 'wk-pln-avwatch', 'avwatch', -0.45, 1.06, 3.6, (b) => D.watch(b, -0.45, 1.06, 3.6));
  LOOTPICK(K, 'wk-pln-sextant', 'sextant', 0.75, 1.26, 2.85, (b) => D.sextant(b, 0.75, 1.26, 2.85, 0.5));
  LOOTPICK(K, 'wk-pln-flaregun', 'flaregun', -0.3, 0.68, -4.4, (b) => D.flaregun(b, -0.3, 0.68, -4.4, 1.0));
}

// the lost submarine: four compartments behind round doors, a conning tower with air trapped at the top
const SUB = { R: 2.3, cy: 2.3, z0: -22, z1: 22, floor: 0.9 };
function makeSub(K) {
  const { R, cy, z0, z1 } = SUB, fl = SUB.floor, NA = 24, NZ = 44;
  const top = (j) => j === 11 || j === 12;   // the two cells either side of the top
  const hole = (i, j, z, a) => (top(j) && (i === 37 || i === 38))     // the forward escape hatch, open
    || (top(j) && (i === 26 || i === 27))                                // into the conning tower
    || ((i === 3 || i === 4) && (j === 17 || j === 18));                 // the stern rupture (shaft seals)
  const paint = (i, j) => ((i * 3 + j) % 11 === 0 ? '#3d4a46' : j > 15 && j < 22 && i < 9 ? '#5a4a3c' : '#46534f');
  K.tube({ z0, z1, NA, NZ, R: () => R, cy: () => cy, hole, t: 0.12 }, paint);
  K.disc(z1, cy, R, null, '#3d4a46'); K.disc(z0, cy, R, null, '#3d4a46');
  const door = { x0: -0.58, x1: 0.58, y0: fl + 0.12, y1: fl + 1.36 };
  for (const z of [12, 2, -6, -14]) { K.disc(z, cy, R - 0.06, door, '#56625c'); K.ring(0, (door.y0 + door.y1) / 2, z + 0.1, 0.72, '#3d4a46', { }); }
  const hw = Math.sqrt(R * R - (cy - fl) ** 2) - 0.05;
  for (let z = z0 + 0.5; z < z1 - 0.5; z += 1) K.box(0, fl, z + 0.5, hw, 0.05, 0.5, (Math.floor(z) & 1) ? '#4a4e4c' : '#545856');
  // the casing on top, the conning tower (hollow, roofed: its air never got out), the hatch lid standing open
  const ct = cy + R;
  for (const [a, b] of [[-17, 3.2], [7.8, 15], [17, 19]]) K.box(0, ct + 0.15, (a + b) / 2, 0.95, 0.06, (b - a) / 2, '#3d4a46');
  const tw = { x: 1.0, z0: 3.2, z1: 7.8, y1: ct + 3.6 };
  for (const s of [-1, 1]) { K.box(s * tw.x, (ct + tw.y1) / 2, (tw.z0 + tw.z1) / 2, 0.08, (tw.y1 - ct) / 2, (tw.z1 - tw.z0) / 2, '#46534f'); K.box(0, (ct + tw.y1) / 2, s < 0 ? tw.z0 : tw.z1, tw.x, (tw.y1 - ct) / 2, 0.08, '#46534f'); }
  K.box(0, tw.y1 + 0.08, (tw.z0 + tw.z1) / 2, tw.x + 0.08, 0.08, (tw.z1 - tw.z0) / 2 + 0.08, '#3d4a46');
  K.cap(0.3, tw.y1, 6.0, 0.3, tw.y1 + 2.4, 6.0, 0.12, COL.grey); K.cap(-0.3, tw.y1, 5.4, -0.3, tw.y1 + 1.6, 5.4, 0.1, COL.grey);
  K.box(0.75, ct + 0.55, 16, 0.05, 0.5, 0.5, '#3d4a46', { rz: 0.5 });
  for (let y = fl + 0.4; y < ct; y += 0.4) K.box(-0.45, y, 16.2, 0.12, 0.02, 0.02, COL.iron, { solid: false });
  for (let y = fl + 0.4; y < tw.y1 - 0.2; y += 0.4) K.box(-0.45, y, 5.0, 0.12, 0.02, 0.02, COL.iron, { solid: false });
  // nose and tail cones, planes, propeller, rudder (outside)
  K.cap(0, cy, z1, 0, cy - 0.2, z1 + 3.2, 1.4, '#46534f', { ends: true }); K.cap(0, cy, z0, 0, cy + 0.2, z0 - 3.5, 1.1, '#46534f');
  for (const s of [-1, 1]) { K.box(s * 2.9, cy, 19.5, 0.9, 0.06, 0.6, '#3d4a46'); K.box(s * 2.0, cy, -24.5, 1.0, 0.06, 0.6, '#3d4a46'); }
  K.box(0, cy + 1.0, -25.2, 0.07, 1.0, 0.7, '#3d4a46');
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.3; K.box(Math.sin(a) * 0.6, cy + 0.2 + Math.cos(a) * 0.6, -26.1, 0.13, 0.55, 0.04, COL.brass, { rz: -a }); }
  // forward torpedo room: tube doors, torpedoes on racks
  for (const [x, y] of [[-0.6, 1.8], [0.6, 1.8], [-0.6, 2.9], [0.6, 2.9]]) { K.cap(x, y, 20.6, x, y, 21.9, 0.33, '#5a5e60'); K.ring(x, y, 20.55, 0.36, COL.brass); }
  for (const s of [-1, 1]) { K.cap(s * 1.15, fl + 0.55, 13.2, s * 1.15, fl + 0.55, 19.4, 0.27, '#6a6f6c', { ends: true }); K.box(s * 1.15, fl + 0.18, 16.3, 0.25, 0.14, 3.0, COL.iron); }
  // control room: periscope column, chart table, the gauge board on the forward bulkhead, valve wheels
  K.cap(0, fl, 8.6, 0, ct, 8.6, 0.14, COL.grey);
  K.box(1.25, fl + 0.75, 10.0, 0.4, 0.04, 0.6, '#5a4a3c'); K.box(1.25, fl + 0.37, 10.0, 0.08, 0.36, 0.08, COL.iron);
  K.box(-1.15, fl + 1.5, 11.7, 0.5, 0.45, 0.12, '#3a403e');
  for (let k = 0; k < 4; k++) K.ring(-1.6, fl + 0.8 + k * 0.5, 4 + k * 1.2, 0.16, '#a84a3a', { ry: Math.PI / 2 });
  // crew space: bunks either side, a galley locker
  // (each stack is solid for the diver: the gaps between bunks are too low to get into, and would only trap you)
  for (const s of [-1, 1]) { for (let lv = 0; lv < 3; lv++) K.box(s * 1.4, fl + 0.45 + lv * 0.75, -2.05, 0.47, 0.05, 3.88, '#6a6248', { solid: false }); K.box(s * 1.45, fl + 1.1, -2.05, 0.52, 1.1, 3.88, null, { draw: false }); }
  // engine room: two diesels with an aisle between
  for (const s of [-1, 1]) { K.box(s * 1.25, fl + 0.75, -10, 0.45, 0.7, 3.88, '#4a4e4c'); for (let k = 0; k < 4; k++) K.cap(s * 1.25, fl + 1.45, -12.4 + k * 1.6, s * 1.25, fl + 1.75, -12.4 + k * 1.6, 0.2, '#5a5e60'); }
  // after room: the motor, the shaft; a cable tray hangs loose by the rupture
  K.box(0, fl + 0.6, -18.5, 0.7, 0.55, 1.4, '#4a4e4c'); K.cap(0, fl + 0.6, -20, 0, fl + 0.6, -21.9, 0.15, COL.steel);
  K.beams.push({ id: 'wk-beam-sub', a: [-1.3, cy + 1.7, -16.5], b0: [-0.2, cy + 0.6, -16.8], b1: [0.3, fl + 0.25, -16.9], r: 0.12, col: '#5a4a3c' });
  K.air.push({ x0: -0.9, x1: 0.9, y0: ct - 0.4, y1: tw.y1, z0: tw.z0 + 0.1, z1: tw.z1 - 0.1 });
  K.shafts.push({ x: 0, y0: ct + 1.2, y1: fl + 0.2, z: 16.0, r: 0.5 });
  const fwdOut = [[0, ct - 0.8, 16], [0, ct + 1.6, 16]], rup = [[1.25, 2.3, -16.4], [1.25, 2.3, -18], [3.4, 2.3, -18]], fwdDoor = [[0, fl + 0.75, 11.6], [0, fl + 0.75, 12.4], ...fwdOut];
  K.rooms.push(
    { name: 'torpedo', lo: [-1.8, fl, 12], hi: [1.8, ct, 22], path: fwdOut },
    { name: 'control', lo: [-1.8, fl, 2], hi: [1.8, ct, 12], path: [[-0.8, fl + 1.0, 8.6], ...fwdDoor] },
    { name: 'tower', lo: [-0.9, ct, tw.z0], hi: [0.9, tw.y1, tw.z1], path: [[0, ct - 0.6, 5.0], [-0.8, fl + 1.0, 7.0], [-0.8, fl + 1.0, 9.6], ...fwdDoor] },
    { name: 'crew', lo: [-1.8, fl, -6], hi: [1.8, ct, 2], path: [[0, fl + 0.75, 1.6], [0, fl + 0.75, 2.4], [-0.8, fl + 1.0, 4], [-0.8, fl + 1.0, 9.6], ...fwdDoor] },
    { name: 'engine', lo: [-1.8, fl, -14], hi: [1.8, ct, -6], path: [[0, fl + 0.75, -13.6], [0, fl + 0.75, -14.4], ...rup] },
    { name: 'after', lo: [-1.8, fl, -22], hi: [1.8, ct, -14], path: rup });
  K.schools.push({ n: 30, lo: [-1.3, fl + 0.9, 13], hi: [1.3, ct - 0.6, 19.5] });
  K.groupers.push({ lo: [-1.4, fl + 0.5, 2.6], hi: [1.4, ct - 0.8, 11.4], den: [-1.1, fl + 0.7, 2.8], s: 1.2 });
  K.page('pg-sub-1', 1.25, fl + 0.8, 10.0, (b) => D.paper(b, 1.25, fl + 0.8, 10.0, 0.1));
  K.page('pg-sub-2', 1.05, fl + 0.5, -3.5, (b) => D.paper(b, 1.05, fl + 0.5, -3.5, -0.2, '#e3dcc6'));
  K.page('pg-sub-3', 0.4, fl + 0.05, 15.4, (b) => D.paper(b, 0.4, fl + 0.05, 15.4, 0.6));
  LOOTPICK(K, 'wk-sub-depthgauge', 'depthgauge', -1.15, fl + 1.5, 11.55, (b) => D.depthgauge(b, -1.15, fl + 1.5, 11.55, Math.PI));
  LOOTPICK(K, 'wk-sub-chrono', 'chrono', 1.1, fl + 0.79, 9.6, (b) => D.chrono(b, 1.1, fl + 0.79, 9.6, 0.3));
  LOOTPICK(K, 'wk-sub-binoculars', 'binoculars', -1.05, fl + 1.25, -1.0, (b) => D.binoculars(b, -1.05, fl + 1.25, -1.0, 0.4));
}

// ---------------------------------------------------------------------------------------------------------------------
// Light field: a 0.5 m grid over a section, flood-filled from open water through the holes
// ---------------------------------------------------------------------------------------------------------------------
function* lightField(sdf, lo, hi, clock, h = 0.5, decay = 0.86) {
  const x0 = lo.x - 1, y0 = Math.max(-0.5, lo.y - 1), z0 = lo.z - 1;
  const nx = Math.ceil((hi.x + 1 - x0) / h) + 1, ny = Math.ceil((hi.y + 1 - y0) / h) + 1, nz = Math.ceil((hi.z + 1 - z0) / h) + 1, sxy = nx * ny;
  const solid = new Uint8Array(nx * ny * nz), L = new Float32Array(nx * ny * nz), id = (i, j, k) => i + j * nx + k * sxy;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { for (let i = 0; i < nx; i++) solid[id(i, j, k)] = sdf(x0 + i * h, y0 + j * h, z0 + k * h) < 0.12 ? 1 : 0; if ((j & 3) === 3 && clock.over()) yield; }
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    let open = true;
    for (let j = ny - 1; j >= 0; j--) { const n = id(i, j, k); if (solid[n]) { open = false; continue; } L[n] = open || i === 0 || i === nx - 1 || k === 0 || k === nz - 1 ? 1 : 0; }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 1; k < nz - 1; k++) { for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const n = id(i, j, k); if (solid[n]) continue; const m = Math.max(L[n - 1], L[n - nx], L[n - sxy], L[n + 1], L[n + nx], L[n + sxy]) * decay; if (m > L[n]) L[n] = m; } if (clock.over()) yield; }
    for (let k = nz - 2; k >= 1; k--) { for (let j = ny - 2; j >= 1; j--) for (let i = nx - 2; i >= 1; i--) { const n = id(i, j, k); if (solid[n]) continue; const m = Math.max(L[n - 1], L[n - nx], L[n - sxy], L[n + 1], L[n + nx], L[n + sxy]) * decay; if (m > L[n]) L[n] = m; } if (clock.over()) yield; }
  }
  return function lightAt(x, y, z) {
    const fi = (x - x0) / h, fj = (y - y0) / h, fk = (z - z0) / h;
    if (fi < 0 || fj < 0 || fk < 0 || fi >= nx - 1 || fj >= ny - 1 || fk >= nz - 1) return 1;
    const i0 = Math.floor(fi), j0 = Math.floor(fj), k0 = Math.floor(fk), u = fi - i0, v = fj - j0, w = fk - k0;
    let acc = 0, ws = 0, best = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1, b = (c >> 1) & 1, d = (c >> 2) & 1, n = id(i0 + a, j0 + b, k0 + d);
      if (solid[n]) continue;
      const wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w) + 1e-4; acc += L[n] * wt; ws += wt; if (L[n] > best) best = L[n];
    }
    return ws > 0 ? Math.max(acc / ws, best * 0.7) : 0;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Materials: fish (per-instance cave light) and silt
// ---------------------------------------------------------------------------------------------------------------------
function fishMaterial(key, opts = {}) {
  const m = makeToonMaterial({ vertexColors: true, key, onShader(shader) {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWkL;\nvarying float vWkL;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWkL = aWkL;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWkL;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n        gl_FragColor.rgb *= mix(vWkL, 1.0, clamp(dot(twLamp + twSpot(vTwWorld, twNn), vec3(0.4)) * 1.6, 0.0, 1.0));' + (opts.glassy ? '\n        gl_FragColor.a = 0.72;' : ''));
  } });
  if (opts.glassy) { m.transparent = true; m.depthWrite = false; }
  return m;
}
function fishGeo(kind) {
  const b = new P.Batch();
  if (kind === 'sweeper') {   // deep-bodied, big-eyed, coppery glass; 14 cm
    const ico = new THREE.IcosahedronGeometry(0.5, 0), tail = new THREE.ConeGeometry(0.5, 1, 4, 1);   // low poly: there are hundreds
    b.add(ico, 0, 0, 0, { sx: 0.035, sy: 0.075, sz: 0.14, color: '#e0a47c', jitter: 0.1 });
    b.add(tail, 0, 0, -0.085, { rx: -Math.PI / 2, sx: 0.06, sy: 0.05, sz: 0.012, color: '#d08a66' });
    b.add(ico, 0, 0.012, 0.045, { sx: 0.04, sy: 0.026, sz: 0.026, color: '#1c1c1c' });
    ico.dispose(); tail.dispose();
  } else {   // grouper: heavy brown body, mottled, broad tail, big mouth; 1 m before scaling
    b.add(P.sphG(), 0, 0, 0, { sx: 0.34, sy: 0.38, sz: 1.0, color: '#7b6a4c', jitter: 0.3 });
    b.add(P.sphG(), 0, -0.05, 0.38, { sx: 0.3, sy: 0.28, sz: 0.32, color: '#6a5a40', jitter: 0.25 });
    b.add(P.coneG(), 0, 0, -0.56, { rx: -Math.PI / 2, sx: 0.36, sy: 0.24, sz: 0.06, color: '#5e5038' });
    b.add(P.boxG(), 0, 0.2, -0.05, { sx: 0.03, sy: 0.12, sz: 0.5, color: '#5e5038' });
    for (const s of [-1, 1]) { b.add(P.sphG(), s * 0.12, 0.08, 0.38, { sx: 0.06, sy: 0.06, sz: 0.06, color: '#d8c890' }); b.add(P.boxG(), s * 0.17, -0.08, 0.15, { rz: s * 0.5, sx: 0.02, sy: 0.12, sz: 0.18, color: '#5e5038' }); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setIndex(b.idx); g.computeBoundingSphere();
  return g;
}
const SILT_N = 320;
function siltPoints() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SILT_N * 3).fill(-9999), 3));
  g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(SILT_N), 1));
  g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(SILT_N), 1));
  g.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(SILT_N), 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(COL.silt) }, uAmb: { value: new THREE.Color('#3a6a78') }, uScale: { value: 600 }, uSpotPos: SHARED.spotPos, uSpotDir: SHARED.spotDir, uSpotCol: SHARED.spotCol, uAbs: SHARED.uwAbs },
    vertexShader: `uniform vec3 uAbs; varying vec3 vW; attribute float aA; attribute float aS; attribute float aL; uniform float uScale; uniform vec4 uSpotPos; uniform vec4 uSpotDir; uniform vec3 uSpotCol;
      varying float vA; varying float vL; varying float vSp;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aA; vL = aL; vW = exp(-max(-position.y, 0.0) * uAbs);   // (the daylight left at its depth: open-water silt was brown and dark in blue water)
        vec3 d = position - uSpotPos.xyz; float dl = length(d);
        vSp = uSpotPos.w > 0.0 ? smoothstep(uSpotDir.w, mix(uSpotDir.w, 1.0, 0.5), dot(d / max(dl, 0.01), uSpotDir.xyz)) * (1.0 - smoothstep(uSpotPos.w * 0.5, uSpotPos.w, dl)) : 0.0;
        gl_PointSize = aS * uScale / max(0.4, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform vec3 uAmb; uniform vec3 uSpotCol; varying vec3 vW; varying float vA; varying float vL; varying float vSp;
      void main() { vec2 q = gl_PointCoord - 0.5; float r = length(q); if (r > 0.5) discard; float a = smoothstep(0.5, 0.05, r) * vA;
        vec3 c = mix(uAmb * 0.35, uCol * vW * 1.1 + uAmb * 1.1, vL) + uCol * uSpotCol * vSp * 0.9; gl_FragColor = vec4(c, a); }`,
    transparent: true, depthWrite: false, fog: false,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 4; pts.name = 'wrecks-silt';
  return pts;
}

// ---------------------------------------------------------------------------------------------------------------------
// The module
// ---------------------------------------------------------------------------------------------------------------------
const LOAD_R = 420, DROP_R = 600, SHOW_R = 230, REACH = 2.1, TOW_HOOK = 9;
export function createWrecks({ scene, world, zones, state, player = null, ocean = null, camera = null, market = null, boat = null, danger = null } = {}) {
  const root = new THREE.Group(); root.name = 'wrecks'; scene.add(root);
  // Phase 12 (1.7): region wreck interiors hang here, not in root, which the region gate hides away from home
  const aroot = new THREE.Group(); aroot.name = 'wrecks-region'; scene.add(aroot);
  const rootOf = (s) => (s.region ? aroot : root);
  /** A region wreck's section: the type's interior, with this wreck's own picks in place of the home wreck's. */
  function regionKit(K, s) {
    const R = s.region, half = s.part ? s.part.half || null : null;
    K.pk = R.picks.filter((q) => q.part === half);
    K.salvage = [];
    for (const B of K.beams) B.id = R.id + '/' + B.id;
  }
  const G = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -30; };
  const foundMap = () => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const found = (id) => !!foundMap()[id];
  const markFound = (id) => { foundMap()[id] = state.g.day || 1; };
  const W = () => { const g = state.g; if (!g.wrecks || typeof g.wrecks !== 'object') g.wrecks = { bags: 0, salvage: {} }; if (!g.wrecks.salvage) g.wrecks.salvage = {}; return g.wrecks; };
  const ui = makeUI();
  const pageFns = [], itemFns = [];
  const clock = { t0: 0, ms: 2.5, over() { return performance.now() - this.t0 > this.ms; } };
  const stats = { live: 0, building: null, buildMs: 0, maxStepMs: 0, maxStepAt: '', maxFinishMs: 0, tris: {}, fish: 0, silt: 0 };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _pp = new THREE.Vector3();

  // ---------- sections ----------
  // { id, def, story, make, M, Mi, frame(), state: 'far'|'queued'|'building'|'live', kit, sdf, lightAt, group, ... }
  const sections = [];
  const defs = {
    galleon: { make: makeGalleon, story: 'galleon', name: 'The galleon' },
    schooner: { make: makeSchooner, story: 'schooner', name: 'The schooner' },
    'steamer-bow': { make: makeSteamerBow, story: 'steamer', name: 'The steamer, bow' },
    'steamer-stern': { make: makeSteamerStern, story: 'steamer', name: 'The steamer, stern' },
    home: { make: makeHome, story: null, name: 'The home wreck' },
    ancient: { make: makeAncient, story: 'ancient', name: 'The ancient trader' },
    plane: { make: makePlane, story: 'plane', name: 'The seaplane' },
    sub: { make: makeSub, story: 'sub', name: 'The submarine' },
    bare: { make: (K, H) => K.hullFrom(H), story: null, name: 'A wreck' },   // Phase 12 (1.7): a region wreck of a type with no interior
  };
  function addSection(id, type, frameFn, extra = {}) {
    const s = { id, type, def: defs[type], frameFn, state: 'far', M: new THREE.Matrix4(), Mi: new THREE.Matrix4(), cx: 0, cy: 0, cz: 0, R: 30, ...extra };
    s.frameFn(s.M); s.Mi.copy(s.M).invert(); s.cx = s.M.elements[12]; s.cy = s.M.elements[13]; s.cz = s.M.elements[14];
    sections.push(s); return s;
  }
  // own sites: home wreck, ancient trader (wreck field), seaplane (shallows west of home), submarine (lip of the trench)
  let sited = false;
  function siteOwn() {
    sited = true;
    const placed = (x, z, heading, pitch, roll, sink) => (M) => { _e.set(pitch, heading, roll, 'YXZ'); _q.setFromEuler(_e); M.compose(_a.set(x, G(x, z) - sink, z), _q, _s.set(1, 1, 1)); };
    const hw = world.wreck;
    if (hw && Number.isFinite(hw.x)) addSection('home', 'home', (M) => { _q.setFromAxisAngle(_b.set(0, 1, 0), hw.heading); M.compose(_a.set(hw.x, hw.y - 0.15, hw.z), _q, _s.set(1, 1, 1)); }, { R: 12 });
    const WZ = ZONES.find((z) => z.kind === 'wreck') ?? { x: 3100, z: -3200 };
    { const x = WZ.x + 40, z = WZ.z + 320; addSection('ancient', 'ancient', placed(x, z, 2.0, 0, 0.1, 1.0), { R: 12 }); }
    { // the seaplane: the first spot west of home that is 7.5 to 10 m deep and flat
      let S = null;
      for (const b of [4.5, 4.2, 4.8, 3.9]) { for (let d = 130; d < 1200 && !S; d += 4) { const x = Math.sin(b) * d, z = Math.cos(b) * d, h = G(x, z); if (h < -7.5 && h > -10 && Math.abs(G(x + 5, z) - G(x - 5, z)) < 0.9 && Math.abs(G(x, z + 5) - G(x, z - 5)) < 0.9) S = { x, z, b }; } if (S) break; }
      if (!S) S = { x: -420, z: -120, b: 4.5 };
      addSection('plane', 'plane', placed(S.x, S.z, S.b + Math.PI / 2 + 0.3, -0.04, 0.08, 0.35), { R: 16 });
    }
    { // the submarine: south of Whalebone where the shelf drops into the trench, lying along the contour
      const I = ISLANDS.find((q) => q.id === 'whalebone') ?? { x: 700, z: 5700, r: 460 }, Z = ZONES.find((z) => z.id === 'deep-north') ?? { x: 600, z: 6900 };
      const b = Math.atan2(Z.x - I.x, Z.z - I.z); let S = null;
      for (let d = I.r * 0.5; d < 3000 && !S; d += 5) { const x = I.x + Math.sin(b) * d, z = I.z + Math.cos(b) * d; if (G(x, z) < -32) S = { x, z }; }
      if (!S) S = { x: I.x + Math.sin(b) * 900, z: I.z + Math.cos(b) * 900 };
      // (integration) seafloor.js moved the trench lip north to the Whalebone Wall: with it in, she lies on the plateau right at
      // the lip (clear of the Brine Falls, the Hollow Tooth and the Sentinel). Without seafloor.js the search above still decides.
      const LIP = { x: 710, z: 6258 }, lipG = G(LIP.x, LIP.z);   // the flattest 36 m of shelf by the lip (ground within 1 m under the hull); the wall is 22 m north
      const onLip = lipG < -18 && lipG > -34 && G(LIP.x, LIP.z + 24) < lipG - 40;   // a shelf here with the wall just north of it
      if (onLip) S = LIP;
      // step back up the slope a little so she lies on the lip, not down the wall
      const gd = onLip ? 20 : 6, gx = G(S.x + gd, S.z) - G(S.x - gd, S.z), gz = G(S.x, S.z + gd) - G(S.x, S.z - gd), down = Math.atan2(-gx, -gz);
      addSection('sub', 'sub', placed(S.x, S.z, down + Math.PI / 2, -0.05, 0.18, 0.4), { R: 28 });
    }
  }
  // the zones.js wrecks: one section per enterable part. Away from home they are the region's (Phase 12, 1.7): their own picks.
  if (zones && zones.onWreck) zones.onWreck((w, ev) => {
    if (ev === 'in') {
      if (!w.parts) return;
      const type = w.type === 'steamer' ? null : w.type;
      const reg = atHome() && (partOf(w.id) || 'home') === 'home' ? null : readRegionWreck(w);
      for (const p of w.parts) {
        let t = w.type === 'steamer' ? 'steamer-' + p.half : type;
        if (reg && !defs[t] && reg.picks.some((q) => q.part === p.half)) t = 'bare';
        if (!defs[t]) continue;
        p.mesh.updateMatrixWorld(true);
        const s = addSection(w.id + (p.half ? '-' + p.half : ''), t, (M) => M.copy(p.mesh.matrixWorld), { zw: w, part: p, H: p.H, R: p.H.L * 0.6, region: reg });
        s.state = 'far';
      }
    } else {
      for (let i = sections.length - 1; i >= 0; i--) if (sections[i].zw === w) { disposeSection(sections[i]); sections.splice(i, 1); }
      w.interior = false;
    }
  });

  // ---------- building ----------
  let building = null;
  function* buildSection(s) {
    const K = new Kit(s.id);
    s.phase = 'make'; s.def.make(K, s.H);
    if (s.region) regionKit(K, s);
    s.phase = 'grid'; yield;
    // primitives into a bucket grid (2 m cells) for fast distance queries
    const lo = K.lo, hi = K.hi, CS = 2, gx = Math.max(1, Math.ceil((hi.x - lo.x) / CS)), gy = Math.max(1, Math.ceil((hi.y - lo.y) / CS)), gz = Math.max(1, Math.ceil((hi.z - lo.z) / CS));
    const cells = Array.from({ length: gx * gy * gz }, () => []);
    const put = (ref, x0, y0, z0, x1, y1, z1) => {
      const i0 = clamp(Math.floor((x0 - 1.2 - lo.x) / CS), 0, gx - 1), i1 = clamp(Math.floor((x1 + 1.2 - lo.x) / CS), 0, gx - 1), j0 = clamp(Math.floor((y0 - 1.2 - lo.y) / CS), 0, gy - 1), j1 = clamp(Math.floor((y1 + 1.2 - lo.y) / CS), 0, gy - 1), k0 = clamp(Math.floor((z0 - 1.2 - lo.z) / CS), 0, gz - 1), k1 = clamp(Math.floor((z1 + 1.2 - lo.z) / CS), 0, gz - 1);
      for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[i + j * gx + k * gx * gy].push(ref);
    };
    K.boxes.forEach((q) => put(q, q.cx - q.R, q.cy - q.R, q.cz - q.R, q.cx + q.R, q.cy + q.R, q.cz + q.R));
    K.caps.forEach((c) => { c.isCap = true; put(c, Math.min(c.ax, c.bx) - c.r, Math.min(c.ay, c.by) - c.r, Math.min(c.az, c.bz) - c.r, Math.max(c.ax, c.bx) + c.r, Math.max(c.ay, c.by) + c.r, Math.max(c.az, c.bz) + c.r); });
    const { hulls, decks, tubes, discs } = K, beams = [];
    const lx0 = lo.x - 1.5, ly0 = lo.y - 1.5, lz0 = lo.z - 1.5, lx1 = hi.x + 1.5, ly1 = hi.y + 1.5, lz1 = hi.z + 1.5;
    function sdf(x, y, z) {
      if (x < lx0 || y < ly0 || z < lz0 || x > lx1 || y > ly1 || z > lz1) return 1.5;
      let d = 1.5;
      const L = cells[clamp(Math.floor((x - lo.x) / CS), 0, gx - 1) + clamp(Math.floor((y - lo.y) / CS), 0, gy - 1) * gx + clamp(Math.floor((z - lo.z) / CS), 0, gz - 1) * gx * gy];
      for (let n = 0; n < L.length; n++) { const q = L[n], v = q.isCap ? sdCapsule(x, y, z, q.ax, q.ay, q.az, q.bx, q.by, q.bz, q.r) : sdObox(x, y, z, q); if (v < d) d = v; }
      for (let n = 0; n < hulls.length; n++) { const v = hullSheetD(hulls[n], x, y, z); if (v < d) d = v; }
      for (let n = 0; n < decks.length; n++) { const v = deckSheetD(decks[n], x, y, z); if (v < d) d = v; }
      for (let n = 0; n < tubes.length; n++) { const v = tubeD(tubes[n], x, y, z); if (v < d) d = v; }
      for (let n = 0; n < discs.length; n++) { const v = discD(discs[n], x, y, z); if (v < d) d = v; }
      for (let n = 0; n < beams.length; n++) { const B = beams[n]; const v = sdCapsule(x, y, z, B.a[0], B.a[1], B.a[2], B.p[0], B.p[1], B.p[2], B.r); if (v < d) d = v; }
      return d;
    }
    s.sdf = sdf; s.lo = lo.clone(); s.hi = hi.clone(); s.kit = K;
    s.R = Math.max(s.R, Math.hypot(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z) * 0.5 + 2);
    const mid = _a.set((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2).applyMatrix4(s.M); s.cx = mid.x; s.cy = mid.y; s.cz = mid.z;
    s.phase = 'field'; yield;
    s.lightAt = yield* lightField(sdf, lo, hi, clock);
    s.phase = 'mesh';
    // static mesh with two-sided light
    const group = new THREE.Group(); group.name = 'wrecks-' + s.id; group.matrixAutoUpdate = false; group.matrix.copy(s.M); group.matrixWorldNeedsUpdate = true;
    const real = new P.Batch(), ops = K.b.ops;
    for (let i = 0; i < ops.length; i++) { const o = ops[i]; if (o[0] === QUAD) quadInto(real, o[1], o[2], o[3], o[4], o[5]); else real.add(o[0], o[1], o[2], o[3], o[4]); if ((i & 31) === 31 && clock.over()) yield; }
    K.b = real;
    const mesh = yield* litMesh(K.b, s.lightAt);
    mesh.name = 'wrecks-interior-' + s.id; group.add(mesh); s.mesh = mesh;
    stats.tris[s.id] = K.b.tris;
    // the zones.js hull: light its plates from the field (each side of each plate on its own)
    s.phase = 'hull'; if (s.part) yield* lightHull(s.part.mesh.geometry, s.lightAt);
    s.phase = 'beams';
    // beams (each its own mesh so it can fall)
    s.beams = [];
    for (const B of K.beams) {
      const down = found(B.id), b = new P.Batch(), L = Math.hypot(B.b0[0] - B.a[0], B.b0[1] - B.a[1], B.b0[2] - B.a[2]);
      b.add(P.boxG(), 0, L / 2, 0, { sx: B.r * 2.2, sy: L, sz: B.r * 1.6, color: B.col, jitter: 0.15 });
      const m = yield* litMesh(b, () => s.lightAt(B.a[0], B.a[1], B.a[2]) * 0.8 + 0.1);
      m.matrixAutoUpdate = false; group.add(m);
      const rec = { ...B, L, mesh: m, p: (down ? B.b1 : B.b0).slice(), t: down ? 1 : 0, state: down ? 'down' : 'up', warn: 0 };
      s.beams.push(rec); beams.push(rec); placeBeam(rec);
    }
    // light shafts, the air pockets' mirror surfaces
    s.shafts = K.shafts.map((q) => { const m = P.lightShaft(q.x, q.y0, q.z, q.y1, q.r * 0.8, q.r * 1.25, '#e6f6ff', 0.3); group.add(m); return m; });
    s.air = K.air.map((A) => {
      let top = -1e9; for (const x of [A.x0, A.x1]) for (const z of [A.z0, A.z1]) top = Math.max(top, _a.set(x, A.y1, z).applyMatrix4(s.M).y);
      const airY = top - 0.6, c = _a.set((A.x0 + A.x1) / 2, A.y1, (A.z0 + A.z1) / 2).applyMatrix4(s.M);
      const surf = new THREE.Mesh(new THREE.PlaneGeometry((A.x1 - A.x0) * 0.8, (A.z1 - A.z0) * 0.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#bfe8f2', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      surf.position.set(c.x, airY, c.z); surf.rotation.y = Math.atan2(s.M.elements[8], s.M.elements[10]); surf.renderOrder = 3; surf.name = 'wrecks-air'; rootOf(s).add(surf);
      return { ...A, airY, top, surf };
    });
    s.group = group;
    s.pickups = K.pk.map((p) => ({ ...p })); s.pickMesh = null; s.glints = null;
    s.salvageDefs = K.salvage;
    yield;
    return group;
  }
  function* litMesh(batch, lightAt) {
    const n = batch.pos.length / 3, F = new Float32Array(n), B = new Float32Array(n), Pp = batch.pos, Nn = batch.nor;
    for (let i = 0; i < n; i++) {
      const x = Pp[i * 3], y = Pp[i * 3 + 1], z = Pp[i * 3 + 2], nx = Nn[i * 3] * 0.3, ny = Nn[i * 3 + 1] * 0.3, nz = Nn[i * 3 + 2] * 0.3;
      F[i] = 0.1 + 0.9 * lightAt(x + nx, y + ny, z + nz); B[i] = 0.1 + 0.9 * lightAt(x - nx, y - ny, z - nz);
      if ((i & 255) === 255 && clock.over()) yield;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(batch.col, 3));
    g.setAttribute('aLightF', new THREE.BufferAttribute(F, 1)); g.setAttribute('aLightB', new THREE.BufferAttribute(B, 1));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(batch.idx, 1) : new THREE.Uint16BufferAttribute(batch.idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, wreckMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true;
    return m;
  }
  function* lightHull(geo, lightAt) {
    const Pp = geo.attributes.position.array, Nn = geo.attributes.normal.array, F = geo.attributes.aLightF, B = geo.attributes.aLightB;
    if (!F || !B) return;
    const n = Pp.length / 3;
    for (let i = 0; i < n; i++) {
      const x = Pp[i * 3], y = Pp[i * 3 + 1], z = Pp[i * 3 + 2], nx = Nn[i * 3] * 0.3, ny = Nn[i * 3 + 1] * 0.3, nz = Nn[i * 3 + 2] * 0.3;
      F.array[i] = 0.1 + 0.9 * lightAt(x + nx, y + ny, z + nz); B.array[i] = 0.1 + 0.9 * lightAt(x - nx, y - ny, z - nz);
      if ((i & 511) === 511 && clock.over()) yield;
    }
    F.needsUpdate = true; B.needsUpdate = true;
  }
  function placeBeam(B) {
    // a box from a to p (the beam's free end)
    const dx = B.p[0] - B.a[0], dy = B.p[1] - B.a[1], dz = B.p[2] - B.a[2], L = Math.hypot(dx, dy, dz) || 1;
    _q.setFromUnitVectors(_b.set(0, 1, 0), _c.set(dx / L, dy / L, dz / L));
    B.mesh.matrix.compose(_a.set(B.a[0], B.a[1], B.a[2]), _q, _s.set(1, L / B.L, 1)); B.mesh.matrixWorldNeedsUpdate = true;
  }
  function finishSection(s, group) {
    rootOf(s).add(group);
    s.state = 'live'; stats.live++;
    const t0 = performance.now(); refreshPickups(s); const t1 = performance.now();
    if (s.zw) s.zw.interior = true;   // zones.js stops using its rough shell spheres for this wreck
    for (const sd of s.salvageDefs) salvageSeabed(s, sd); const t2 = performance.now();
    if (!s.region || livesHere('glassfish')) spawnFish(s); stats.finishParts = [t1 - t0, t2 - t1, performance.now() - t2].map((v) => +v.toFixed(1)).join('/');
  }
  function disposeSection(s) {
    if (s.state === 'building') { building = null; s.gen = null; }
    if (s.state === 'live') {
      rootOf(s).remove(s.group);
      s.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== wreckMaterial()) o.material.dispose(); });
      for (const a of s.air) { rootOf(s).remove(a.surf); a.surf.geometry.dispose(); a.surf.material.dispose(); }
      stats.live--;
      removeFish(s);
      for (const it of salv) if (it.sec === s && it.state === 'seabed') dropSalvageMesh(it);
      if (s.zw) s.zw.interior = false;
    }
    s.state = 'far'; s.group = null; s.mesh = null; s.sdf = null; s.lightAt = null; s.kit = null; s.pickMesh = null; s.glints = null;
  }
  function refreshPickups(s) {
    if (s.pickMesh) { s.group.remove(s.pickMesh); s.pickMesh.geometry.dispose(); s.pickMesh = null; }
    if (s.glints) { s.group.remove(s.glints); s.glints.geometry.dispose(); s.glints.material.dispose(); s.glints = null; }
    const b = new P.Batch(), pts = [];
    for (const p of s.pickups) if (!found(p.id)) { p.draw(b); pts.push(p.x, p.y + 0.3, p.z); }
    if (b.tris) { const gen = litMesh(b, s.lightAt); let r; do r = gen.next(); while (!r.done); s.pickMesh = r.value; s.pickMesh.name = 'wrecks-pickups-' + s.id; s.group.add(s.pickMesh); }
    if (pts.length) { s.glints = P.glowPoints(pts, '#fff2c4', 0.3, 1); s.glints.name = 'wrecks-glints'; s.group.add(s.glints); }
  }

  // ---------- collision, camera, air, light ----------
  const near = (s, p, pad) => { const dx = p.x - s.cx, dy = p.y - s.cy, dz = p.z - s.cz, R = s.R + pad; return dx * dx + dy * dy + dz * dz < R * R; };
  function collide(p, r = 0.45) {
    let moved = false;
    for (const s of sections) {
      if (s.state !== 'live' || !near(s, p, r + 1)) continue;
      _a.copy(p).applyMatrix4(s.Mi);
      if (pushOut(s.sdf, _a, r)) { _a.applyMatrix4(s.M); p.copy(_a); moved = true; }
    }
    return moved;
  }
  function solidAt(x, y, z) {
    _pp.set(x, y, z);
    for (const s of sections) { if (s.state !== 'live' || !near(s, _pp, 1)) continue; _a.copy(_pp).applyMatrix4(s.Mi); if (s.sdf(_a.x, _a.y, _a.z) < 0.25) return true; }
    return false;
  }
  function airAt(p) {
    for (const s of sections) {
      if (s.state !== 'live' || !s.air.length || !near(s, p, 1)) continue;
      _a.copy(p).applyMatrix4(s.Mi);
      for (const A of s.air) if (_a.x > A.x0 && _a.x < A.x1 && _a.z > A.z0 && _a.z < A.z1 && _a.y > A.y0 && p.y > A.airY - 0.4 && p.y < A.top + 0.3) return true;
    }
    return false;
  }
  function lightAtWorld(p) {
    let L = 1;   // the darkest of the sections the point is inside (their boxes can overlap)
    for (const s of sections) { if (s.state !== 'live' || !near(s, p, 0)) continue; _a.copy(p).applyMatrix4(s.Mi); if (_a.x > s.lo.x && _a.x < s.hi.x && _a.y > s.lo.y && _a.y < s.hi.y && _a.z > s.lo.z && _a.z < s.hi.z) L = Math.min(L, s.lightAt(_a.x, _a.y, _a.z)); }
    return L;
  }
  /** The section and room the point is in (local coordinates in out). */
  function roomAt(p, out) {
    for (const s of sections) {
      if (s.state !== 'live' || !near(s, p, 0)) continue;
      out.copy(p).applyMatrix4(s.Mi);
      for (const R of s.kit.rooms) if (out.x > R.lo[0] && out.x < R.hi[0] && out.y > R.lo[1] && out.y < R.hi[1] && out.z > R.lo[2] && out.z < R.hi[2]) return { s, R };
    }
    return null;
  }

  // ---------- fish: glassy sweepers in the dark rooms, one big grouper that lives inside ----------
  const SW_CAP = 220, GR_CAP = 8;
  const swMesh = new THREE.InstancedMesh(fishGeo('sweeper'), fishMaterial('wrecks-sweeper', { glassy: true }), SW_CAP);
  const grMesh = new THREE.InstancedMesh(fishGeo('grouper'), fishMaterial('wrecks-grouper'), GR_CAP);
  for (const [m, n] of [[swMesh, SW_CAP], [grMesh, GR_CAP]]) {
    m.geometry.setAttribute('aWkL', new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1));
    m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); aroot.add(m);   // (not in root, which is put away outside home waters)
  }
  swMesh.name = 'wrecks-sweepers'; grMesh.name = 'wrecks-groupers';
  const fish = [];   // { s, kind, x, y, z (local), vx, vy, vz, yaw, pitch, lo, hi, ... }
  function spawnFish(s) {
    const rng = mulberry(s.id.length * 97 + 13);
    for (const S of s.kit.schools) {
      const cxs = (S.lo[0] + S.hi[0]) / 2, cys = (S.lo[1] + S.hi[1]) / 2, czs = (S.lo[2] + S.hi[2]) / 2, school = { x: cxs, y: cys, z: czs, t: rng() * 10 };
      for (let i = 0; i < S.n; i++) fish.push({ s, kind: 's', school, lo: S.lo, hi: S.hi, x: cxs + (rng() - 0.5) * 1.2, y: cys + (rng() - 0.5) * 0.5, z: czs + (rng() - 0.5) * 1.2, vx: 0, vy: 0, vz: 0, yaw: rng() * TAU, ph: rng() * TAU, off: [(rng() - 0.5) * 1.4, (rng() - 0.5) * 0.6, (rng() - 0.5) * 1.4], L: 1 });
    }
    for (const Gr of s.kit.groupers) fish.push({ s, kind: 'g', lo: Gr.lo, hi: Gr.hi, den: Gr.den, sc: Gr.s, x: Gr.den[0], y: Gr.den[1], z: Gr.den[2], vx: 0, vy: 0, vz: 0, yaw: rng() * TAU, ph: 0, hx: (Gr.lo[0] + Gr.hi[0]) / 2, hy: (Gr.lo[1] + Gr.hi[1]) / 2, hz: (Gr.lo[2] + Gr.hi[2]) / 2, wait: 0, L: 1 });
  }
  function removeFish(s) { for (let i = fish.length - 1; i >= 0; i--) if (fish[i].s === s) fish.splice(i, 1); }
  let lightT = 0;
  function stepFish(dt, t) {
    const pl = player ? player.position : null;
    let ns = 0, ng = 0; lightT -= dt; const relight = lightT <= 0; if (relight) lightT = 0.25;
    const swL = swMesh.geometry.attributes.aWkL.array, grL = grMesh.geometry.attributes.aWkL.array;
    const spot = SHARED.spotPos.value.w > 0, spotP = SHARED.spotPos.value, spotD = SHARED.spotDir.value;
    for (const f of fish) {
      const s = f.s; if (!s.group || !s.group.visible) continue;
      // the diver (and the dive light's beam) in this section's frame
      let dx = 1e3, dy = 0, dz = 0, dd = 1e3, lit = 0;
      if (pl) { _a.copy(pl).applyMatrix4(s.Mi); dx = f.x - _a.x; dy = f.y - _a.y; dz = f.z - _a.z; dd = Math.hypot(dx, dy, dz) || 1e-3; }
      if (spot && dd < 9) { _b.set(f.x, f.y, f.z).applyMatrix4(s.M).sub(_c.set(spotP.x, spotP.y, spotP.z)); const l = _b.length() || 1; lit = (_b.x * spotD.x + _b.y * spotD.y + _b.z * spotD.z) / l > spotD.w ? 1 : 0; }
      if (f.kind === 's') {
        const S = f.school; S.t += dt * 0.002;
        // the school mills slowly around its room; members hold their place in it, and scatter from the diver and the light
        const tx = (f.lo[0] + f.hi[0]) / 2 + Math.sin(t * 0.13 + S.t) * (f.hi[0] - f.lo[0]) * 0.25 + f.off[0] * Math.cos(t * 0.3 + f.ph);
        const ty = (f.lo[1] + f.hi[1]) / 2 + Math.sin(t * 0.21 + f.ph) * 0.15 + f.off[1];
        const tz = (f.lo[2] + f.hi[2]) / 2 + Math.cos(t * 0.11 + S.t) * (f.hi[2] - f.lo[2]) * 0.25 + f.off[2] * Math.sin(t * 0.3 + f.ph);
        let ax = (tx - f.x) * 0.6, ay = (ty - f.y) * 0.6, az = (tz - f.z) * 0.6;
        const flee = (dd < 2.6 ? (2.6 - dd) * 3.5 : 0) + lit * 2.5;
        if (flee > 0) { ax += dx / dd * flee; ay += dy / dd * flee * 0.5; az += dz / dd * flee; }
        f.vx += (ax - f.vx * 1.6) * dt * 2; f.vy += (ay - f.vy * 1.6) * dt * 2; f.vz += (az - f.vz * 1.6) * dt * 2;
      } else {
        // the grouper: hangs near its den, turns to watch the diver, backs into its den when crowded, comes out again later
        let tx = f.hx, ty = f.hy, tz = f.hz;
        if (dd < 3.2) f.wait = 6; if (f.wait > 0) { f.wait -= dt; tx = f.den[0]; ty = f.den[1]; tz = f.den[2]; }
        else { tx += Math.sin(t * 0.05 + f.sc) * (f.hi[0] - f.lo[0]) * 0.3; tz += Math.cos(t * 0.04) * (f.hi[2] - f.lo[2]) * 0.3; }
        f.vx += ((tx - f.x) * 0.25 - f.vx * 0.9) * dt; f.vy += ((ty - f.y) * 0.25 - f.vy * 0.9) * dt; f.vz += ((tz - f.z) * 0.25 - f.vz * 0.9) * dt;
      }
      const sp = Math.hypot(f.vx, f.vy, f.vz), cap = f.kind === 's' ? 2.4 : 0.9; if (sp > cap) { f.vx *= cap / sp; f.vy *= cap / sp; f.vz *= cap / sp; }
      f.x = clamp(f.x + f.vx * dt, f.lo[0] + 0.15, f.hi[0] - 0.15); f.y = clamp(f.y + f.vy * dt, f.lo[1] + 0.15, f.hi[1] - 0.15); f.z = clamp(f.z + f.vz * dt, f.lo[2] + 0.15, f.hi[2] - 0.15);
      // face along the swim (or toward the diver when the grouper is just hanging there)
      let wantYaw = sp > 0.08 ? Math.atan2(f.vx, f.vz) : f.yaw;
      if (f.kind === 'g' && dd < 8 && sp < 0.35) wantYaw = Math.atan2(-dx, -dz);
      let dyaw = wantYaw - f.yaw; dyaw -= Math.round(dyaw / TAU) * TAU; f.yaw += dyaw * Math.min(1, dt * (f.kind === 's' ? 6 : 1.5));
      if (relight) f.L = 0.1 + 0.9 * s.lightAt(f.x, f.y, f.z);
      const sc = f.kind === 's' ? 1 : f.sc, wig = f.kind === 's' ? Math.sin(t * 9 + f.ph) * 0.15 : Math.sin(t * 1.3) * 0.06;
      _q.setFromEuler(_e.set(-f.vy * 0.25, f.yaw + wig, 0, 'YXZ'));
      _m.compose(_a.set(f.x, f.y, f.z), _q, _s.set(sc, sc, sc)).premultiply(s.M);
      if (f.kind === 's') { if (ns < SW_CAP) { _m.toArray(swMesh.instanceMatrix.array, ns * 16); swL[ns] = f.L; ns++; } }
      else if (ng < GR_CAP) { _m.toArray(grMesh.instanceMatrix.array, ng * 16); grL[ng] = f.L; ng++; }
    }
    swMesh.count = ns; grMesh.count = ng; stats.fish = ns + ng;
    // (perf review 2, P2-05: every matrix below the count is written above, so only that range is sent; the light, sent four
    // times a second, still goes whole so a fish that joins the count between two relights reads what it read before)
    if (ns) { upTo(swMesh.instanceMatrix, ns); if (relight) swMesh.geometry.attributes.aWkL.needsUpdate = true; }
    if (ng) { upTo(grMesh.instanceMatrix, ng); if (relight) grMesh.geometry.attributes.aWkL.needsUpdate = true; }
    swMesh.visible = ns > 0; grMesh.visible = ng > 0;
  }

  // ---------- silt: kicked up by fins near a floor, by a falling beam; it hangs, spreads and settles ----------
  const silt = siltPoints(); root.add(silt);
  const SA = silt.geometry.attributes, sp = new Float32Array(SILT_N * 4);   // per particle: vx, vy, vz, life
  let siltHead = 0, siltLive = 0, siltT = 0;
  function puff(x, y, z, n, spread, L) {
    for (let i = 0; i < n; i++) {
      const k = siltHead; siltHead = (siltHead + 1) % SILT_N;
      const a = Math.random() * TAU, r = Math.random() * spread;
      SA.position.array[k * 3] = x + Math.cos(a) * r; SA.position.array[k * 3 + 1] = y + Math.random() * 0.2; SA.position.array[k * 3 + 2] = z + Math.sin(a) * r;
      sp[k * 4] = Math.cos(a) * 0.25; sp[k * 4 + 1] = 0.12 + Math.random() * 0.2; sp[k * 4 + 2] = Math.sin(a) * 0.25; sp[k * 4 + 3] = 1;
      SA.aS.array[k] = 0.35 + Math.random() * 0.3; SA.aL.array[k] = L;
    }
  }
  function stepSilt(dt) {
    let live = 0;
    const pa = SA.position.array;
    for (let k = 0; k < SILT_N; k++) {
      let life = sp[k * 4 + 3]; if (life <= 0) continue;
      life -= dt / 9; sp[k * 4 + 3] = life;
      if (life <= 0) { SA.aA.array[k] = 0; pa[k * 3 + 1] = -9999; continue; }
      const damp = Math.exp(-dt * 0.8);
      sp[k * 4] *= damp; sp[k * 4 + 1] = sp[k * 4 + 1] * damp - dt * 0.015; sp[k * 4 + 2] *= damp;
      pa[k * 3] += sp[k * 4] * dt; pa[k * 3 + 1] += sp[k * 4 + 1] * dt; pa[k * 3 + 2] += sp[k * 4 + 2] * dt;
      SA.aS.array[k] += dt * 0.22; SA.aA.array[k] = 0.42 * Math.min(1, (1 - life) * 6) * Math.min(1, life * 2.5);
      live++;
    }
    siltLive = live; stats.silt = live;
    silt.visible = live > 0;
    if (live) { SA.position.needsUpdate = true; SA.aA.needsUpdate = true; SA.aS.needsUpdate = true; SA.aL.needsUpdate = true; }
    if (SHARED.uwFog && SHARED.uwFog.vec && SHARED.uwFog.vec[1]) silt.material.uniforms.uAmb.value.copy(SHARED.uwFog.vec[1]);
  }
  const _down = new THREE.Vector3();
  function kickSilt(dt) {
    if (!player || player.mode !== 'dive') return;
    const v = player.velocity, spd = Math.hypot(v.x, v.y, v.z); if (spd < 0.7) return;
    siltT -= dt; if (siltT > 0) return; siltT = 0.07;
    const p = player.position;
    // inside a section: a floor just under the diver
    for (const s of sections) {
      if (s.state !== 'live' || !near(s, p, 0)) continue;
      _a.copy(p).applyMatrix4(s.Mi);
      if (_a.x < s.lo.x || _a.x > s.hi.x || _a.z < s.lo.z || _a.z > s.hi.z) continue;
      _down.set(0, -1, 0).transformDirection(s.Mi);
      for (let h = 0.55; h <= 1.15; h += 0.3) {
        _b.copy(p).addScaledVector(_down.set(0, -h, 0), 1).applyMatrix4(s.Mi);
        if (s.sdf(_b.x, _b.y, _b.z) < 0.1) { _c.set(p.x - v.x * 0.15, p.y - h + 0.1, p.z - v.z * 0.15); puff(_c.x, _c.y, _c.z, 2 + Math.round(spd), 0.35, s.lightAt(_b.x, _b.y + 0.3, _b.z)); return; }
      }
    }
    // the sand around the wrecks
    for (const s of sections) if (s.state === 'live' && Math.hypot(p.x - s.cx, p.z - s.cz) < s.R + 25) { const g = G(p.x, p.z); if (p.y - g < 1.1) puff(p.x - v.x * 0.15, g + 0.1, p.z - v.z * 0.15, 1 + Math.round(spd * 0.6), 0.4, 1); return; }
  }

  // ---------- the way out: faint motes drift from you toward the nearest opening when you have been in the dark a while ----------
  const MOTE_N = 16, motePts = new Float32Array(MOTE_N * 3).fill(-9999);
  const motes = P.glowPoints(Array.from(motePts), '#bfe6ff', 0.14, 0.6); motes.name = 'wrecks-exit-motes'; motes.visible = false; root.add(motes);
  const guide = { t: 0, k: 0, path: [], len: 0, s: null, room: null };
  const _lp = new THREE.Vector3();
  function stepGuide(dt, dark) {
    const p = player ? player.position : null;
    const hit = p && player.mode === 'dive' ? roomAt(p, _lp) : null;
    guide.t = hit && dark > 0.45 ? guide.t + dt : Math.max(0, guide.t - dt * 2);
    const show = hit && guide.t > 3;
    guide.k += ((show ? 1 : 0) - guide.k) * Math.min(1, dt * 1.5);
    if (guide.k < 0.02) { motes.visible = false; return; }
    if (hit && (hit.R !== guide.room || hit.s !== guide.s || (guide.rt = (guide.rt || 0) - dt) < 0)) {
      guide.room = hit.R; guide.s = hit.s; guide.rt = 0.5;
      const pts = [[_lp.x, _lp.y, _lp.z], ...hit.R.path]; guide.path = pts; let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); guide.len = L;
    }
    if (!guide.s || guide.s.state !== 'live') { motes.visible = false; return; }
    motes.visible = true; motes.material.uniforms.uCol.value.setRGB(0.75, 0.9, 1).multiplyScalar(guide.k * 0.8);
    const arr = motes.geometry.attributes.position.array, T = SHARED.time.value, span = Math.min(guide.len, 9);
    for (let i = 0; i < MOTE_N; i++) {
      let d = ((T * 0.9 + i * span / MOTE_N) % span) + 0.6, k = 1, rest = d;
      for (; k < guide.path.length; k++) { const a = guide.path[k - 1], b = guide.path[k], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (rest <= l || k === guide.path.length - 1) { const f = Math.min(1, rest / (l || 1)); _a.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f + Math.sin(T * 1.7 + i) * 0.06, a[2] + (b[2] - a[2]) * f); break; } rest -= l; }
      _a.applyMatrix4(guide.s.M); arr[i * 3] = _a.x; arr[i * 3 + 1] = _a.y; arr[i * 3 + 2] = _a.z;
    }
    motes.geometry.attributes.position.needsUpdate = true;
  }

  // ---------- the falling beams ----------
  function stepBeams(dt) {
    const p = player ? player.position : null;
    for (const s of sections) {
      if (s.state !== 'live' || !s.beams.length) continue;
      for (const B of s.beams) {
        if (B.state === 'up' && p && player.mode === 'dive' && near(s, p, 0)) {
          _a.copy(p).applyMatrix4(s.Mi);
          if (sdCapsule(_a.x, _a.y, _a.z, B.a[0], B.a[1], B.a[2], B.p[0], B.p[1], B.p[2], B.r) < 0.45 + 0.35) { B.state = 'creak'; B.warn = 0.55; ui.toast('The beam creaks', 'Something above you is giving way.', true); }
        } else if (B.state === 'creak') { B.warn -= dt; if (B.warn <= 0) B.state = 'falling'; }
        else if (B.state === 'falling') {
          B.t = Math.min(1, B.t + dt * (0.6 + B.t * 3));   // accelerating
          const e = B.t * B.t;
          for (let k = 0; k < 3; k++) B.p[k] = B.b0[k] + (B.b1[k] - B.b0[k]) * e;
          placeBeam(B);
          if (B.t >= 1) {
            B.state = 'down'; markFound(B.id); state.save();
            _a.set(B.b1[0], B.b1[1], B.b1[2]).applyMatrix4(s.M); puff(_a.x, _a.y, _a.z, 46, 1.1, s.lightAt(B.b1[0], B.b1[1] + 0.4, B.b1[2]));
            if (p) {
              _b.copy(p).applyMatrix4(s.Mi);
              if (sdCapsule(_b.x, _b.y, _b.z, B.a[0], B.a[1], B.a[2], B.p[0], B.p[1], B.p[2], B.r) < 0.9) {
                if (danger && danger.hurt) danger.hurt(0.15, 'A falling beam hit you.');
                player.velocity.x += (p.x - _a.x) * 1.5; player.velocity.z += (p.z - _a.z) * 1.5;
                player.say?.('The beam knocks you sideways. Watch what you brush against in here.');
              } else player.say?.('The beam crashes down behind you in a cloud of silt.');
            }
          }
        }
      }
    }
  }

  // ---------- salvage: lift bags, rising, floating, towing, selling ----------
  const salv = [];   // { id, kind, sec, state: 'seabed'|'rising'|'surface'|'tow', x, y, z, ry, mesh, bag, k (inflate) }
  const bagGeo = new THREE.SphereGeometry(0.55, 12, 8);
  const bagMat = makeToonMaterial({ color: '#f07a2a', key: 'wrecks-liftbag' });
  const lineMat = new THREE.LineBasicMaterial({ color: '#efe6cf' });
  function salvMesh(kind) {
    const b = new P.Batch();
    if (kind === 'cannon') D.cannon(b, 0, 0, 0, 0, 2.2); else if (kind === 'swivel') D.swivel(b, 0, 0, 0, 0); else D.statue(b, 0, 0, 0, 0);
    const gen = litMesh(b, () => 1); let r; do r = gen.next(); while (!r.done);
    const m = r.value; m.matrixAutoUpdate = true; m.name = 'wrecks-salvage-' + kind; return m;
  }
  function salvageSeabed(s, sd) {
    const rec = W().salvage[sd.id];
    if (found(sd.id) || (rec && rec.s !== 'seabed')) return;
    if (salv.some((q) => q.id === sd.id)) return;
    _a.set(sd.lx, 0, sd.lz).applyMatrix4(s.M);
    const x = _a.x, z = _a.z, y = G(x, z);
    const it = { id: sd.id, kind: sd.kind, sec: s, state: 'seabed', x, y, z, ry: sd.ry + Math.atan2(s.M.elements[8], s.M.elements[10]), mesh: salvMesh(sd.kind), bag: null, k: 0 };
    it.mesh.position.set(x, y - 0.05, z); it.mesh.rotation.y = it.ry; root.add(it.mesh); salv.push(it);
  }
  function dropSalvageMesh(it) { if (it.mesh) { root.remove(it.mesh); it.mesh.geometry.dispose(); it.mesh = null; } if (it.bag) { root.remove(it.bag); it.bag = null; } if (it.line) { root.remove(it.line); it.line.geometry.dispose(); it.line = null; } const i = salv.indexOf(it); if (i >= 0) salv.splice(i, 1); }
  function salvBag(it) {
    if (!it.bag) { it.bag = new THREE.Mesh(bagGeo, bagMat); it.bag.name = 'wrecks-liftbag'; root.add(it.bag); }
    if (!it.line) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); it.line = new THREE.Line(g, lineMat); it.line.frustumCulled = false; root.add(it.line); }
  }
  function restoreFloating() {   // after a load: what was floating or in tow comes back
    for (const it of salv.slice()) if (it.state !== 'seabed') dropSalvageMesh(it);
    const S = W().salvage;
    for (const [id, rec] of Object.entries(S)) {
      if (found(id) || rec.s === 'seabed') continue;
      const kind = rec.kind || 'cannon', it = { id, kind, sec: null, state: rec.s === 'tow' ? 'tow' : 'surface', x: rec.x, y: 0, z: rec.z, ry: 0, mesh: salvMesh(kind), bag: null, k: 1 };
      root.add(it.mesh); salvBag(it); salv.push(it);
    }
  }
  function attachBag(it) {
    const w = W();
    if ((w.bags | 0) <= 0) { ui.toast(`The ${SALVAGE[it.kind].name.toLowerCase()} is far too heavy to lift`, 'A lift bag would raise it. The market sells them on the Salvage tab.', true); return; }
    w.bags--; it.state = 'rising'; it.k = 0; salvBag(it);
    w.salvage[it.id] = { s: 'surface', kind: it.kind, x: it.x, z: it.z };
    ui.toast('Lift bag attached', 'It fills from your air and lifts the ' + SALVAGE[it.kind].name.toLowerCase() + ' to the surface. Sail the boat up to it to take it in tow.');
    state.emit && state.emit('change'); state.save();
  }
  function boatAtDock() {
    const dk = world.dock; if (!boat || !dk) return false;
    const z = Math.min(dk.zroot, Math.max(dk.zend, boat.position.z));
    return Math.hypot(boat.position.x - dk.x, boat.position.z - z) <= 30;
  }
  function stepSalvage(dt, t) {
    let towK = 0, load = 0;
    for (const it of salv) {
      if (it.state === 'seabed') continue;
      const sea = ocean ? ocean.heightAt(it.x, it.z, t) : 0;
      if (it.state === 'rising') {
        it.k = Math.min(1, it.k + dt / 1.6);
        if (it.k >= 1) { it.y += dt * (0.5 + Math.min(1.2, (it.y - it.y0 || 0) * 0.15)); }
        if (it.y0 === undefined) it.y0 = it.y;
        if (it.y >= sea - 1.6) { it.y = sea - 1.6; it.state = 'surface'; ui.toast('The lift bag has surfaced', 'Bring the boat alongside it to take it in tow.'); }
        if (it.k >= 1 && Math.random() < dt * 6) puff(it.x, it.y - 0.2, it.z, 2, 0.4, 1);
      } else if (it.state === 'surface') {
        it.y = sea - 1.6; it.x += Math.sin(t * 0.1 + it.z) * dt * 0.05;
        if (boat && Math.hypot(boat.position.x - it.x, boat.position.z - it.z) < TOW_HOOK) {
          it.state = 'tow'; const w = W(); w.salvage[it.id] = { s: 'tow', kind: it.kind, x: it.x, z: it.z };
          ui.toast(`The ${SALVAGE[it.kind].name.toLowerCase()} is in tow`, 'Sail her home to the dock and sell it at the market, Salvage tab.'); state.save();
        }
      } else if (it.state === 'tow' && boat) {
        const h = boat.heading, d = 7 + towK * 3.2; towK++; load += SALVAGE[it.kind].drag || 0;
        const tx = boat.position.x - Math.sin(h) * d, tz = boat.position.z - Math.cos(h) * d, k = Math.min(1, dt * 1.2);
        it.x += (tx - it.x) * k; it.z += (tz - it.z) * k; it.y = sea - 1.6;
        const rec = W().salvage[it.id]; if (rec) { rec.x = it.x; rec.z = it.z; }
      }
      // the bag rides above the load; the load swings a little
      const bk = it.state === 'rising' ? it.k : 1;
      it.bag.scale.set(0.3 + 0.7 * bk, 0.25 + 0.95 * bk, 0.3 + 0.7 * bk);
      const by = it.state === 'rising' ? it.y + 1.4 * bk + 0.3 : Math.max(it.y + 1.0, sea - 0.15);
      it.bag.position.set(it.x, by, it.z);
      if (it.mesh) { it.mesh.position.set(it.x, it.y, it.z); it.mesh.rotation.set(0.05 * Math.sin(t * 0.7), it.ry, 0.04 * Math.sin(t * 0.5)); }
      const la = it.line.geometry.attributes.position.array; la[0] = it.x; la[1] = it.y + 0.35; la[2] = it.z; la[3] = it.x; la[4] = by - 0.4; la[5] = it.z; it.line.geometry.attributes.position.needsUpdate = true;
    }
    if (boat) boat.towLoad = load / Math.pow(((boat.hullBow ?? 3.5) + 3.3) / 6.8, 1.5);   // (ocean.js: what she pulls slows her, a small boat most)
  }
  function sellTow() {
    if (!boatAtDock()) return { note: 'Bring the boat to the dock first: the salvage is towed behind her.', bad: true };
    let total = 0, n = 0;
    for (const it of salv.slice()) if (it.state === 'tow') { total += SALVAGE[it.kind].price; n++; markFound(it.id); delete W().salvage[it.id]; dropSalvageMesh(it); }
    if (!n) return { note: 'Nothing in tow. Raise a cannon or the statue with a lift bag first.', bad: true };
    state.addMoney(total); state.save();
    return { note: `Sold ${n === 1 ? 'the salvage' : n + ' pieces of salvage'} for ${total} coins.` };
  }
  if (market && market.addTab) market.addTab({ id: 'salvage', label: 'Salvage', render: renderSalvage, act: actSalvage });
  function renderSalvage() {
    const w = W(), can = state.g.money >= LIFT_BAG.price && (w.bags | 0) < LIFT_BAG.max, tow = salv.filter((q) => q.state === 'tow'), atDock = boatAtDock();
    let h = '<p class="twm-hint top">Cannon and statues are too heavy to carry. Fix a lift bag to one with E, and it rises to the surface. Sail up to it to take it in tow, then bring it here.</p><div class="twm-rows">';
    h += `<div class="twm-row">${toolPic('liftbag')}<div class="twm-name"><b>Lift bag</b> <small>you have ${w.bags | 0} of ${LIFT_BAG.max}</small><span>Raises one heavy piece of salvage from the seabed.</span></div><div class="twm-val${can ? '' : ' dim'}">${LIFT_BAG.price}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="liftbag" data-key="wk-bag">Buy</button></div>`;
    const total = tow.reduce((a, q) => a + SALVAGE[q.kind].price, 0);
    h += `<div class="twm-row">${toolPic('tow')}<div class="twm-name"><b>In tow</b> <small>${tow.length ? tow.map((q) => SALVAGE[q.kind].name).join(', ') : 'nothing'}</small><span>${tow.length ? (atDock ? 'The boat is at the dock.' : 'Bring the boat to the dock to sell it.') : 'Raised salvage you tow home appears here.'}</span></div>`
      + (tow.length ? `<div class="twm-val${atDock ? '' : ' dim'}">${total}<small> coins</small></div><button class="${atDock ? 'go' : ''}" data-act="selltow" data-key="wk-sell">Sell</button>` : '<div class="twm-val dim">-</div>') + '</div>';
    return h + '</div>';
  }
  function actSalvage(a) {
    if (a === 'liftbag') {
      const w = W();
      if ((w.bags | 0) >= LIFT_BAG.max) return { note: `You can carry ${LIFT_BAG.max} lift bags at most.`, bad: true };
      if (state.g.money < LIFT_BAG.price) return { note: `Not enough money: a lift bag costs ${LIFT_BAG.price} coins and you have ${state.g.money}.`, bad: true };
      state.g.money -= LIFT_BAG.price; w.bags = (w.bags | 0) + 1; state.emit('money', state.g.money); state.emit('change'); state.save();
      return { note: `Bought a lift bag. You have ${w.bags}.` };
    }
    if (a === 'selltow') return sellTow();
    return undefined;
  }

  // ---------- pickups and E ----------
  let nearP = null;
  function nearest(pos, regionOnly = false) {
    let best = null, bd = Infinity;
    for (const s of sections) {
      if (s.state !== 'live' || !near(s, pos, 3) || (regionOnly && !s.region)) continue;
      _a.copy(pos).applyMatrix4(s.Mi);
      for (const p of s.pickups) { if (found(p.id)) continue; const d = Math.hypot(_a.x - p.x, (_a.y - p.y) * 0.8, _a.z - p.z); if (d < REACH && d < bd) { bd = d; best = { s, p, d }; } }
    }
    if (!regionOnly) for (const it of salv) if (it.state === 'seabed') { const d = Math.hypot(pos.x - it.x, (pos.y - it.y) * 0.8, pos.z - it.z); if (d < 2.6 && d < bd) { bd = d; best = { it, d }; } }
    return best;
  }
  const labelOf = (n) => (n.it ? ((W().bags | 0) > 0 ? `fix a lift bag to the ${SALVAGE[n.it.kind].name.toLowerCase()}` : `the ${SALVAGE[n.it.kind].name.toLowerCase()} is too heavy: you need a lift bag`) : n.p.label);
  function take(n) {
    if (n.it) { attachBag(n.it); return; }
    const { s, p } = n;
    if (p.kind === 'loot' || p.kind === 'chest') {
      const L = p.item || WRECK_LOOT[p.loot];   // p.item: a region wreck's pick (its own loot or a home one)
      const item = { speciesId: 'loot-' + p.loot, name: L.name, length: L.length, weight: L.weight, loot: p.loot };
      const where = state.bagFull && state.bagFull() ? null : state.addLoot ? state.addLoot(item) : null;
      if (!where) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true); return; }
      if (p.kind === 'chest') { state.addMoney(p.amount); ui.toast(`It held ${p.amount} coins and a ${L.name.toLowerCase()}`, 'The coins are in your purse; the rest is in your bag.'); }
      else ui.toast(`Found: ${L.name}`, 'It is in your bag. The market buys it.');
    } else if (p.kind === 'money') { state.addMoney(p.amount); ui.toast(`Found ${p.amount} coins`, 'They are in your purse.'); }
    else if (p.kind === 'page') {
      const P0 = p.pageRef || PAGE[p.id];
      ui.note(P0.page.title, P0.page.text, `${P0.story.name}: page ${P0.n} of ${P0.story.pages.length}. ${P0.story.era}.`);
      if (!found(p.id)) for (const fn of pageFns) { try { fn(P0.story, P0.page); } catch (e) { console.error(e); } }
    }
    markFound(p.id);
    refreshPickups(s);
    for (const fn of itemFns) { try { fn({ id: p.id, kind: p.kind, loot: p.loot ?? null, wreck: s.type }); } catch (e) { console.error(e); } }
    state.emit && state.emit('change'); state.save();
  }
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null, otherAir = player.airAt || null;
    const mineI = (t) => { const m = player.mode; if ((m === 'dive' || m === 'swim') && nearP) { take(nearP); nearP = nearest(player.position); return true; } return otherI ? otherI(t) : false; };
    const mineN = () => { if (otherN) otherN(); const m = player.mode; if ((m === 'dive' || m === 'swim') && nearP) player.prompt = 'E ' + labelOf(nearP); };
    // Phase 12 (1.7): away from home a region wreck's pickup in reach answers first, then the layers under ours
    const awayHere = () => { const m = player.mode; return (m === 'dive' || m === 'swim') && nearP && nearP.s && nearP.s.region; };
    const awayI = (t) => { if (awayHere()) { take(nearP); nearP = nearest(player.position, true); return true; } return otherI ? otherI(t) : false; };
    const awayN = () => { if (otherN) otherN(); if (awayHere()) player.prompt = 'E ' + labelOf(nearP); };
    const homeI = homeLayer(mineI, () => awayI), homeN = homeLayer(mineN, () => awayN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
    const mineAir = (p) => airAt(p) || (otherAir ? otherAir(p) : false);
    Object.defineProperty(player, 'airAt', { configurable: true, get: () => mineAir, set: (f) => { otherAir = f; } });
  }
  if (state.on) state.on('load', () => { for (const s of sections) if (s.state !== 'far') disposeSection(s); nearP = null; restoreFloating(); });
  restoreFloating();
  if (state.on) state.on('salvage', restoreFloating);   // Phase 11 (3.4): a piece lifted from a derelict at sea (encounters.js) joins what is in tow

  // ---------- per frame ----------
  let nearT = 0;
  const api = {
    sections, stats, root, darkness: 0, stories: null, WRECK_LOOT, SALVAGE, STORIES, LIFT_BAG,
    collide, solidAt, airAt, lightAtWorld, sellTow, buyLiftBag: () => actSalvage('liftbag'),
    /** Debugging: each collider family's distance at a local point of section s. */
    _probe(s, x, y, z) {
      const K = s.kit, out = { total: s.sdf(x, y, z), boxes: [], caps: [], hulls: K.hulls.map((S) => +hullSheetD(S, x, y, z).toFixed(3)), decks: K.decks.map((D2) => +deckSheetD(D2, x, y, z).toFixed(3)), tubes: K.tubes.map((T) => +tubeD(T, x, y, z).toFixed(3)), discs: K.discs.map((Q) => +discD(Q, x, y, z).toFixed(3)) };
      K.boxes.forEach((q, i) => { const d = sdObox(x, y, z, q); if (d < 1) out.boxes.push([i, +d.toFixed(3), q.cx, q.cy, q.cz, q.hx, q.hy, q.hz]); });
      out.rows = K.decks.map((D2) => { const k = Math.floor((z - D2.zs) / D2.row); return [k - 1, k, k + 1].filter((q) => q >= 0 && q < D2.rows.length).map((q) => ({ z: +(D2.zs + q * D2.row).toFixed(2), y: +D2.rows[q].y.toFixed(2), w: +D2.rows[q].w.toFixed(2), holes: D2.rows[q].holes.join('') })); });
      K.caps.forEach((q, i) => { const d = sdCapsule(x, y, z, q.ax, q.ay, q.az, q.bx, q.by, q.bz, q.r); if (d < 1) out.caps.push([i, +d.toFixed(3)]); });
      return out;
    },
    /** Distance from a world point to the nearest wreck surface (1.5 = nothing near): tests. */
    sdfAt(p) { let d = 1.5; for (const s of sections) { if (s.state !== 'live' || !near(s, p, 2)) continue; _a.copy(p).applyMatrix4(s.Mi); d = Math.min(d, s.sdf(_a.x, _a.y, _a.z)); } return d; },
    onPage(fn) { pageFns.push(fn); return () => { const i = pageFns.indexOf(fn); if (i >= 0) pageFns.splice(i, 1); }; },
    onItem(fn) { itemFns.push(fn); return () => { const i = itemFns.indexOf(fn); if (i >= 0) itemFns.splice(i, 1); }; },
    get near() { return nearP ? { label: labelOf(nearP), id: nearP.it ? nearP.it.id : nearP.p.id } : null; },
    get salvage() { return salv.map((q) => ({ id: q.id, kind: q.kind, state: q.state, x: q.x, y: q.y, z: q.z })); },
    /** World position of a pickup (tests, the journal's map). */
    pickupWorld(id) { for (const s of sections) if (s.state === 'live') for (const p of s.pickups) if (p.id === id) { const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(s.M); return { x: v.x, y: v.y, z: v.z, section: s.id }; } return null; },
    /** Local section point to world (tests). */
    toWorld(id, x, y, z) { const s = sections.find((q) => q.id === id); return s ? new THREE.Vector3(x, y, z).applyMatrix4(s.M) : null; },
    toLocal(id, p) { const s = sections.find((q) => q.id === id); return s ? new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(s.Mi) : null; },
    /** Build every section within r of (x, z) now (tests and teleports). */
    buildNow(x, z, r = 1e9) {
      if (!sited) siteOwn();
      for (const s of sections) {
        if (s.state === 'live' || Math.hypot(s.cx - x, s.cz - z) > r) continue;
        if (building && building !== s) continue;
        if (s.state !== 'building') { s.gen = buildSection(s); s.state = 'building'; }
        const saved = clock.ms; clock.ms = 1e9; clock.t0 = performance.now();
        let st; do st = s.gen.next(); while (!st.done);
        clock.ms = saved; s.gen = null; if (building === s) building = null; finishSection(s, st.value);
      }
    },
    update(dt, t, focus) {
      if (!sited) siteOwn();
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      // stream: one section builds at a time (a few ms a frame); far ones are dropped
      for (const s of sections) {
        if (s.zw && s.frameFn) { /* zones parts never move */ }
        const d = Math.hypot(focus.x - s.cx, focus.z - s.cz);
        if (s.state !== 'far' && d > DROP_R + s.R) { disposeSection(s); continue; }
        if (s.state === 'far' && !building && d < LOAD_R + s.R) { s.gen = buildSection(s); s.state = 'building'; building = s; }
      }
      if (building) {
        clock.t0 = performance.now();
        let st;
        try { st = building.gen.next(); }
        catch (e) { console.error(`Wrecks: building ${building.id} failed:`, e); building.state = 'failed'; building = null; st = null; }
        const ms = performance.now() - clock.t0; stats.lastStepMs = ms; stats.lastStepAt = building ? building.phase : 'finish'; if (ms > stats.maxStepMs) { stats.maxStepMs = ms; stats.maxStepAt = (st && st.done ? 'finish' : building ? building.phase : '?') + ' ' + (building ? building.id : ''); }
        if (building && st && st.done) { const s = building; building = null; s.gen = null; const t1 = performance.now(); finishSection(s, st.value); const f = performance.now() - t1; if (f > stats.maxFinishMs) stats.maxFinishMs = f; }
      }
      stats.building = building ? building.id : null;
      // show interiors near the camera only
      const cp = camera ? camera.position : focus;
      for (const s of sections) if (s.state === 'live') {
        const vis = Math.hypot(cp.x - s.cx, cp.z - s.cz) < SHOW_R + s.R; if (s.group.visible !== vis) s.group.visible = vis;
        if (vis) { const day = sstep(0.05, 0.4, SHARED.sunDir.value.y) * (1 - SHARED.night.value); for (const m of s.shafts) { m.userData.tick(t); m.material.uniforms.uK.value = 0.3 * day; m.visible = day > 0.02; } if (s.glints) s.glints.userData.tick(t); }
        for (const a of s.air) a.surf.visible = vis;
      }
      stepFish(dt, t); stepBeams(dt); kickSilt(dt); stepSilt(dt); stepSalvage(dt, t);
      if (motes.visible) motes.userData.tick(t);
      if (!player) return;
      const pos = player.position, m = player.mode;
      api.darkness = m === 'dive' ? 1 - lightAtWorld(pos) : 0;
      stepGuide(dt, api.darkness);
      nearT -= dt;
      if (nearT <= 0) { nearT = 0.1; nearP = m === 'dive' || m === 'swim' ? nearest(pos) : null; }
      if (nearP && camera) {
        if (nearP.it) _pp.set(nearP.it.x, nearP.it.y + 0.8, nearP.it.z); else _pp.set(nearP.p.x, nearP.p.y + 0.6, nearP.p.z).applyMatrix4(nearP.s.M);
        _pp.project(camera); ui.prompt(_pp.z < 1 ? labelOf(nearP) : null, (_pp.x + 1) / 2 * innerWidth, (1 - _pp.y) / 2 * innerHeight);
      } else ui.prompt(null);
    },
    /** Triangles and draw calls this module shows right now. */
    measure() {
      let tris = 0, calls = 0;
      const count = (o) => {
        if (!o.isMesh && !o.isPoints && !o.isLine) return;
        let vis = o.visible; for (let q = o.parent; q && vis; q = q.parent) vis = q.visible; if (!vis) return;
        if (o.isInstancedMesh && o.count === 0) return;
        const g = o.geometry, base = (g.index ? g.index.count : g.attributes.position.count) / 3;
        tris += o.isPoints || o.isLine ? 0 : o.isInstancedMesh ? base * o.count : base; calls++;
      };
      root.traverse(count); aroot.traverse(count);   // aroot: the region wrecks (empty at home)
      return { tris, drawCalls: calls };
    },
    dispose() {
      for (const s of sections) disposeSection(s);
      for (const it of salv.slice()) dropSalvageMesh(it);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      scene.remove(root); scene.remove(aroot); ui.dispose();
    },
  };
  const storyView = (S) => ({ id: S.id, name: S.name, era: S.era, pages: S.pages.map((p) => ({ id: p.id, title: p.title, text: p.text, found: found(p.id) })) });
  Object.defineProperty(api, 'stories', { get: () => {
    const out = STORIES.map(storyView);
    for (const R of REGION_WRECKS.values()) if (R.story) out.push(storyView(R.story));   // Phase 12 (1.7): region wrecks read this session
    return out;
  } });

  // ---------- Phase 12 (1.7): the region step ----------
  // index.html gates `update` as a home-bound module's (regiongate.homeBound): the gate reads api.update, wraps it so that it
  // runs only at home, and assigns the wrapper back. We keep that wrapper and, away from home, run the region step after it:
  // the region's own wrecks stream, build, show their pickups and answer E. At home the update is exactly the home step.
  const homeStep = api.update;
  function regionStep(dt, t, focus) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    if (building && !building.region) disposeSection(building);   // a home build cut short by the crossing
    for (const s of sections) {
      if (!s.region) continue;
      const d = Math.hypot(focus.x - s.cx, focus.z - s.cz);
      if (s.state !== 'far' && d > DROP_R + s.R) { disposeSection(s); continue; }
      if (s.state === 'far' && !building && d < LOAD_R + s.R) { s.gen = buildSection(s); s.state = 'building'; building = s; }
    }
    if (building) {
      clock.t0 = performance.now();
      let st;
      try { st = building.gen.next(); }
      catch (e) { console.error(`Wrecks: building ${building.id} failed:`, e); building.state = 'failed'; building = null; st = null; }
      const ms = performance.now() - clock.t0; stats.lastStepMs = ms; stats.lastStepAt = building ? building.phase : 'finish'; if (ms > stats.maxStepMs) { stats.maxStepMs = ms; stats.maxStepAt = (st && st.done ? 'finish' : building ? building.phase : '?') + ' ' + (building ? building.id : ''); }
      if (building && st && st.done) { const s = building; building = null; s.gen = null; finishSection(s, st.value); }
    }
    stats.building = building ? building.id : null;
    const cp = camera ? camera.position : focus;
    for (const s of sections) if (s.region && s.state === 'live') {
      const vis = Math.hypot(cp.x - s.cx, cp.z - s.cz) < SHOW_R + s.R; if (s.group.visible !== vis) s.group.visible = vis;
      if (vis) { const day = sstep(0.05, 0.4, SHARED.sunDir.value.y) * (1 - SHARED.night.value); for (const m of s.shafts) { m.userData.tick(t); m.material.uniforms.uK.value = 0.3 * day; m.visible = day > 0.02; } if (s.glints) s.glints.userData.tick(t); }
      for (const a of s.air) a.surf.visible = vis;
    }
    stepFish(dt, t); stepBeams(dt);
    if (!player) return;
    const pos = player.position, m = player.mode;
    api.darkness = m === 'dive' ? 1 - lightAtWorld(pos) : 0;
    nearT -= dt;
    if (nearT <= 0) { nearT = 0.1; nearP = m === 'dive' || m === 'swim' ? nearest(pos, true) : null; }
    if (nearP && camera) {
      _pp.set(nearP.p.x, nearP.p.y + 0.6, nearP.p.z).applyMatrix4(nearP.s.M);
      _pp.project(camera); ui.prompt(_pp.z < 1 ? labelOf(nearP) : null, (_pp.x + 1) / 2 * innerWidth, (1 - _pp.y) / 2 * innerHeight);
    } else ui.prompt(null);
  }
  const plain = (dt, t, focus) => (atHome() ? homeStep(dt, t, focus) : regionStep(dt, t, focus));   // no gate (a test page)
  let gated = null;
  const both = (dt, t, focus) => { gated(dt, t, focus); if (!atHome()) regionStep(dt, t, focus); };
  Object.defineProperty(api, 'update', { configurable: true, enumerable: true, get: () => (gated ? both : plain), set: (f) => { gated = f; } });
  api.regionStep = regionStep;   // tests
  return api;
}

// ---------------------------------------------------------------------------------------------------------------------
// UI: a toast, the floating "E ..." prompt, the page card
// ---------------------------------------------------------------------------------------------------------------------
function makeUI() {
  const css = document.createElement('style');
  css.textContent = `
.wk-toast { position: fixed; left: 50%; top: calc(108px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font: 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; opacity: 0; transition: opacity .3s, transform .3s;
  pointer-events: none; text-align: center; max-width: calc(100vw - 64px); z-index: 21; }
.wk-toast.show { opacity: 1; transform: translate(-50%, 0); }
.wk-toast b { color: #ffd27a; font-weight: 600; } .wk-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.wk-toast.warn b { color: #ffb4a0; }
.wk-prompt { position: fixed; left: 0; top: 0; background: rgba(8, 30, 46, 0.8); color: #eaf7ff; padding: 4px 9px; border-radius: 7px;
  font: 12.5px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; white-space: nowrap; z-index: 6; display: none; }
.wk-prompt kbd { color: #ffd27a; font: inherit; font-weight: 600; margin-right: 4px; }
.wk-note { position: fixed; left: 50%; bottom: calc(92px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: min(460px, calc(100vw - 32px));
  background: #efe4c8; color: #3a2e1e; border-radius: 6px; padding: 16px 18px 12px; font: 15px/1.5 Georgia, "Times New Roman", serif; box-shadow: 0 8px 28px rgba(0,0,0,.4);
  z-index: 22; display: none; }
.wk-note h3 { margin: 0 0 6px; font: 600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a5a2e; }
.wk-note p { margin: 0 0 8px; } .wk-note small { display: block; font: 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #7a6a52; }`;
  document.head.appendChild(css);
  const toast = document.createElement('div'); toast.className = 'wk-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const prompt = document.createElement('div'); prompt.className = 'wk-prompt'; document.body.appendChild(prompt);
  const note = document.createElement('div'); note.className = 'wk-note'; note.setAttribute('role', 'dialog'); document.body.appendChild(note);
  let tt = 0, nt = 0, lastPrompt = '';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  note.addEventListener('pointerdown', (e) => { e.stopPropagation(); note.style.display = 'none'; });
  const onKey = (e) => { if (note.style.display === 'block' && (e.code === 'Escape' || e.code === 'Enter')) { note.style.display = 'none'; if (e.code === 'Escape') e.stopImmediatePropagation(); } };
  window.addEventListener('keydown', onKey, true);
  return {
    toast(title, sub = '', warn = false) {
      toast.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; toast.classList.toggle('warn', !!warn); toast.classList.add('show');
      clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 4200);
    },
    note(title, text, foot) {
      note.innerHTML = `<h3>${esc(title)}</h3><p>${esc(text)}</p><small>${esc(foot)}</small><small>Click or press Esc to put it away. Your journal keeps a copy.</small>`; note.style.display = 'block';
      clearTimeout(nt); nt = setTimeout(() => { note.style.display = 'none'; }, 22000);
    },
    prompt(label, x, y) {
      if (!label) { if (lastPrompt) { prompt.style.display = 'none'; lastPrompt = ''; } return; }
      if (label !== lastPrompt) { prompt.innerHTML = `${kbd('E')}${esc(label)}`; lastPrompt = label; prompt.style.display = 'block'; }
      prompt.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
    },
    get noteOpen() { return note.style.display === 'block'; },
    dispose() { window.removeEventListener('keydown', onKey, true); toast.remove(); prompt.remove(); note.remove(); css.remove(); },
  };
}
