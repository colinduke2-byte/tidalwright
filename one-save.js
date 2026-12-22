// Tidewright: an old save brought into the one connected sea (save version 3 to 4; save-migrate.js). Pure: no page, no storage.
//
// Up to version 3 the coral chain and the north were seas of their own, each in its own metres, 100 km and more from home. In version 4
// they lie in the home sea (places.js), so every saved place that was not in the home sea is put where that place is now:
//   in a far region    the island it was nearest to moves, and it moves with it: exactly, within 800 m of the shore (berths, beaches,
//                      anchorages, wading water); further out it is drawn in toward that island (PULL), since the waters between
//                      the shores are narrower now, so nobody wakes on another island
//   on the open sea    the approach of the shore the voyage was bound for; with no voyage, of the shore she was nearest to
// What moves: the boat and the player, the ship at anchor while her boat is out, salvage in tow, the waypoint, the charts of the far regions (into the one
// map), the route log's points. A voyage under way is over (the crossing needs no stores now). Nothing is dropped but the open water that
// is no longer there. Pots carry no region, so activities.js settles them when it can see the sea floor (activities.v3pots).
import { FAR_ISLANDS, partDistance } from './oneworld.js';
import { PLACE, CHART } from './places.js';
import { APPROACHES as CORAL_APPROACHES } from './regions/coral/layout.js';
import { APPROACHES as NORTH_APPROACHES } from './regions/north/layout.js';

const STEP = 4096, CELL = 50;
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o), fin = Number.isFinite;
/** The far regions as they were: their centre in the old global metres, and their names (chart.regions). */
export const OLD_AT = { home: { x: 0, z: 0 }, coral: { x: -90112, z: 77824 }, north: { x: 16384, z: -131072 } };
const APPROACH = { home: { x: -1150, z: -2560 }, coral: CORAL_APPROACHES[0], north: NORTH_APPROACHES.find((a) => a.id === 'longfjord-mouth') || NORTH_APPROACHES[0] };
export const PULL = { from: 800, k: 0.2 };
const shoreD = (I, x, z) => (I.id === 'north-longfjord' || I.id === 'coral-ringwater' ? distOf(I, x, z) : Math.max(0, Math.hypot(x - I.x, z - I.z) - I.r));
function distOf(I, x, z) { const d = partDistance(x, z); return I.id === 'north-longfjord' ? Math.min(d.north, 1e9) : d.coral; }

/** Metres to add to a place of a far region's own metres: { dx, dz }. */
export function moveOf(region, x, z) {
  let best = null, bd = Infinity;
  for (const I of FAR_ISLANDS) if (I.id.startsWith(region + '-')) { const s = PLACE[I.id], d = Math.max(0, Math.hypot(x + s.x - I.x, z + s.z - I.z) - I.r); if (d < bd) { bd = d; best = I; } }
  if (!best) return { dx: 0, dz: 0 };
  const s = PLACE[best.id], nx = x + s.x, nz = z + s.z, d = shoreD(best, nx, nz);
  if (!(d > PULL.from)) return { dx: s.x, dz: s.z };
  const cx = best.x - nx, cz = best.z - nz, l = Math.hypot(cx, cz) || 1, m = Math.min((d - PULL.from) * (1 - PULL.k), l);
  return { dx: s.x + cx / l * m, dz: s.z + cz / l * m };
}
const nearestOld = (gx, gz) => Object.keys(OLD_AT).reduce((a, b) => (Math.hypot(gx - OLD_AT[b].x, gz - OLD_AT[b].z) < Math.hypot(gx - OLD_AT[a].x, gz - OLD_AT[a].z) ? b : a));
const isFar = (r) => r === 'coral' || r === 'north';

/** Where a pot of a version 3 save lies now: pots carried no region. It is a home pot when the home sea floor there is as deep as the pot
 *  says; else it belongs to the far region the player had been to (`been`) whose shore it was set nearest. homeDepth: metres there now. */
export function potPlace(pot, been, homeDepth) {
  if (Math.abs(homeDepth - pot.depth) < 1.5 || !been.length) return { x: pot.x, z: pot.z };
  let best = null, bd = Infinity;
  for (const id of been) for (const I of FAR_ISLANDS) if (I.id.startsWith(id + '-')) { const s = PLACE[I.id], d = Math.hypot(pot.x + s.x - I.x, pot.z + s.z - I.z) - I.r; if (d < bd) { bd = d; best = id; } }
  if (!best || bd > 1500) return { x: pot.x, z: pot.z };
  const m = moveOf(best, pot.x, pot.z); return { x: pot.x + m.dx, z: pot.z + m.dz };
}

// ---- the map's fog ----
/** Explored cells of a fog string as [x, z] cell middles, and its lists of islands and zones; null when it cannot be read here. */
export function readFog(str) {
  if (typeof str !== 'string' || !/^e[23]:/.test(str)) return null;
  const parts = str.split(';'), h = parts[0].split(':'), e3 = h[0] === 'e3', cell = Number(h[1]), half = Number(h[2]), mx = e3 ? Number(h[3]) : 0, mz = e3 ? Number(h[4]) : 0;
  if (!(cell > 0) || !(half > 0)) return null;
  const n = half * 2 / cell, cells = [], ids = { i: [], z: [] }; let q = 0, cur = 0;
  for (const tok of (h[e3 ? 5 : 3] || '').split(',')) { if (!tok) continue; const m = parseInt(tok, 36); if (!(m >= 0) || q + m > n * n) return null;
    if (cur) for (let k = q; k < q + m; k++) cells.push([mx - half + ((k % n) + 0.5) * cell, mz - half + (Math.floor(k / n) + 0.5) * cell]);
    q += m; cur ^= 1; }
  for (const p of parts.slice(1)) { const [k, v] = p.split('='); if (ids[k]) ids[k] = (v || '').split('.').filter(Boolean); }
  return { cells, islands: ids.i, zones: ids.z };
}
/** The fog string of the one map (map.js HEAD and encodeRuns) for cells and names. */
export function writeFog(cells, islands, zones) {
  const { x: mx, z: mz, half } = CHART, n = half * 2 / CELL, on = new Uint8Array(n * n), out = [];
  for (const [x, z] of cells) { const i = Math.floor((x - mx + half) / CELL), j = Math.floor((z - mz + half) / CELL); if (i >= 0 && j >= 0 && i < n && j < n) on[j * n + i] = 1; }
  let run = 0, cur = 0; for (let k = 0; k < on.length; k++) { if (on[k] !== cur) { out.push(run.toString(36)); run = 0; cur = on[k]; } run++; }
  if (cur) out.push(run.toString(36));
  return `e3:${CELL}:${half}:${mx}:${mz}:${out.join(',')};i=${[...new Set(islands)].join('.')};z=${[...new Set(zones)].join('.')}`;
}

/** Version 3 to version 4. g is a version 3 save (save-migrate.js); returns a new object, the one given is not touched. */
export function toOneWorld(g) {
  const out = { ...g }, v = isObj(g.voyage) ? g.voyage : null, w = isObj(g.world) ? g.world : null;
  const region = w && typeof w.region === 'string' ? w.region : 'home', ox = w && isObj(w.origin) ? (w.origin.ix | 0) * STEP : 0, oz = w && isObj(w.origin) ? (w.origin.iz | 0) * STEP : 0;
  const zero = { ix: 0, iz: 0 };
  let boatMove = null;   // { from: {x, z} global, dx, dz }: what the boat's own frame moved by, for the things beside her
  // a place saved in `rg` with the origin at (ox, oz): how to move its local metres
  const moveFor = (rg, x, z, ax, az) => {
    if (rg === 'home') return { dx: ax, dz: az };
    if (isFar(rg)) return moveOf(rg, x, z);
    const gx = ax + x, gz = az + z, to = v && OLD_AT[v.to] ? v.to : nearestOld(gx, gz), A = APPROACH[to];
    return { dx: A.x - x, dz: A.z - z };
  };
  if (w) {
    const b = isObj(w.boat) && fin(w.boat.x) && fin(w.boat.z) ? w.boat : isObj(w.player) && fin(w.player.x) ? w.player : null, W = { ...w, region: 'home', origin: zero };
    if (b) {
      const m = moveFor(region, b.x, b.z, ox, oz); boatMove = { region, ox, oz, x: b.x, z: b.z, ...m };
      if (isObj(w.boat)) W.boat = { ...w.boat, x: w.boat.x + m.dx, z: w.boat.z + m.dz, ...(isFar(region) ? { moved: 1 } : {}) };   // (moved: index.html placeWorld sees that all of her floats, once: the far shores have grown rock)
      if (isObj(w.player) && fin(w.player.x) && fin(w.player.z)) {   // (ashore, a long way from her: by the ground under the player's own feet)
        const apart = Math.hypot(w.player.x - b.x, w.player.z - b.z) > 60 && isFar(region), p = apart ? moveOf(region, w.player.x, w.player.z) : m;
        W.player = { ...w.player, x: w.player.x + p.dx, z: w.player.z + p.dz };
      }
    }
    out.world = W;
  }
  // salvage in tow, or afloat beside her, goes with her (wrecks.js keeps it without a region)
  if (boatMove && (boatMove.dx || boatMove.dz) && isObj(g.wrecks) && isObj(g.wrecks.salvage)) {
    const sv = {}; for (const [id, r] of Object.entries(g.wrecks.salvage)) sv[id] = isObj(r) && fin(r.x) && fin(r.z) && r.s !== 'seabed' && (r.s === 'tow' || Math.hypot(r.x - boatMove.x, r.z - boatMove.z) < 1500) ? { ...r, x: r.x + boatMove.dx, z: r.z + boatMove.dz } : r;
    out.wrecks = { ...g.wrecks, salvage: sv };
  }
  const S = g.shipsBoat;
  if (isObj(S) && fin(S.x) && fin(S.z)) {
    const rg = typeof S.region === 'string' ? S.region : 'home', ax = isObj(S.origin) ? (S.origin.ix | 0) * STEP : 0, az = isObj(S.origin) ? (S.origin.iz | 0) * STEP : 0;
    const by = boatMove && boatMove.region === rg && Math.hypot(ax + S.x - boatMove.ox - boatMove.x, az + S.z - boatMove.oz - boatMove.z) < 1500;
    const m = by ? { dx: boatMove.dx + ax - boatMove.ox, dz: boatMove.dz + az - boatMove.oz } : moveFor(rg, S.x, S.z, ax, az);
    out.shipsBoat = { ...S, x: S.x + m.dx, z: S.z + m.dz, region: 'home', origin: zero };
  }
  const P = g.waypoint;
  if (isObj(P) && fin(P.x) && fin(P.z)) {
    const rg = typeof P.region === 'string' ? P.region : 'home', m = rg === 'home' ? { dx: 0, dz: 0 } : moveFor(rg, P.x, P.z, fin(P.ox) ? P.ox * STEP : fin(P.gx) ? P.gx - P.x : 0, fin(P.oz) ? P.oz * STEP : fin(P.gz) ? P.gz - P.z : 0);
    out.waypoint = { x: Math.round((P.x + m.dx) * 10) / 10, z: Math.round((P.z + m.dz) * 10) / 10, region: 'home' };
  }
  // the charts: the far regions' own fog, islands and zones join the home sea's on the one map
  const C = isObj(g.chart) ? g.chart : { regions: {}, log: [] }, regions = { ...(isObj(C.regions) ? C.regions : {}) };
  const home = readFog(g.explored), cells = home ? home.cells : [], isl = home ? home.islands : [], zon = home ? home.zones : []; let far = false;
  for (const id of ['coral', 'north']) {
    const r = regions[id]; if (!isObj(r)) continue;
    const F = readFog(r.explored), { explored, ...rest } = r;
    if (F) { far = true; for (const [x, z] of F.cells) { const m = moveOf(id, x, z); cells.push([x + m.dx, z + m.dz]); } isl.push(...F.islands); zon.push(...F.zones); }
    regions[id] = { ...rest, state: rest.state === 'charted' || explored ? 'charted' : rest.state, at: { x: 0, z: 0 }, half: CHART.half, approaches: (id === 'coral' ? CORAL_APPROACHES : NORTH_APPROACHES).map((a) => ({ id: a.id, x: a.x, z: a.z, name: a.name })) };
  }
  if (home || far) out.explored = writeFog(cells, isl, zon);   // (an e1 string, older than the island seas, is left for map.js to read)
  // the route log: points off a far shore move with it, the open water between is left out, so a leg runs straight across
  const log = (Array.isArray(C.log) ? C.log : []).map((L) => {
    if (!isObj(L) || !Array.isArray(L.pts)) return L;
    let x = 0, z = 0; const pts = [];
    for (let i = 0; i + 1 < L.pts.length; i += 2) {
      x += L.pts[i] * 64; z += L.pts[i + 1] * 64;
      if (Math.hypot(x, z) < 14000) { pts.push([x, z]); continue; }
      for (const id of ['coral', 'north']) { const lx = x - OLD_AT[id].x, lz = z - OLD_AT[id].z; if (Math.hypot(lx, lz) < 14000) { const m = moveOf(id, lx, lz); pts.push([lx + m.dx, lz + m.dz]); } }
    }
    const flat = []; let px = 0, pz = 0; for (const p of pts) { const a = Math.round(p[0] / 64), b = Math.round(p[1] / 64); if (flat.length && a === px && b === pz) continue; flat.push(a - px, b - pz); px = a; pz = b; }
    const { open, ...rest } = L; return { ...rest, pts: flat, ...(open && L.day1 == null ? { day1: L.day0 } : {}) };
  });
  out.chart = { ...C, regions, log };
  if (v) out.voyage = null;
  out.port = isFar(region) ? (v && v.sea ? v.from || 'home' : region) : region === 'home' ? 'home' : (v && isObj(v) && OLD_AT[v.from] ? v.from : 'home');   // where she last made landfall (voyage.js)
  const been = ['coral', 'north'].filter((id) => id === region || (isObj(regions[id]) && regions[id].state === 'charted'));
  if (been.length && isObj(g.activities) && Array.isArray(g.activities.pots) && g.activities.pots.length) out.activities = { ...g.activities, v3pots: been };
  return out;
}
