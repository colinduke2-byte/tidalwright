// Tidewright: the day of Gullhaven's townsfolk. Who is where at what hour, what a storm does, whom they notice and what they make of
// a big fish or a fine boat. Pure rules and data (no three.js, no page): town.js updateFolk walks the people, folk-acts.js poses them.
//
//   PLAN              id -> slots [hour, place, kind]: from that hour they set off for place (a town.js layout.spots name) to do kind:
//                       'work' their work there (folk-acts.js TOWN_WORK), 'chat' talk with the other one sent there, 'eat' a midday bowl
//                       on a bench (place 'tavern': the tables; 'square': the square's benches), 'eve' the evening at the tavern,
//                       'in' indoors at that door ('home' or a layout.doors key). A slot may give several [place, kind]: one a day.
//   slotAt(id, day, h)  the index of the slot that holds at hour h of that day; slotPlace / slotKind(id, i, day)
//   createDay(o)      the live part, one per town: day.frame(dt) once a frame, day.person(F, dt) for each person
//
// Everything a person plans comes from the clock and the day (nothing random), so two players see the same day. Two days differ: each
// slot moves by up to TUNE.shift hours and the choices change. A walk across town takes one to two hours of the day's twenty minutes.
export const TUNE = {
  shift: 0.3,                               // h: a slot starts up to this much earlier or later, by day
  stormOn: 0.55, stormOff: 0.38,            // weather.state.storm: indoors above, out again below (and never while kind is 'storm')
  stormDelay: 7, stormLast: 16,             // s: how long people take to drop what they are doing; the last ones (LAST_IN)
  stormHurry: 1.75,                         // their walking pace then
  easeGap: 9,                               // s between one or two coming out and the next, when it is over
  rainSit: 0.3,                             // rain above this: nobody sits outside
  noticeR: 7, noticeEye: 1.95, headMax: 1.05,   // m; rad off straight ahead they still see you; how far the head turns
  noticeFor: 3.6, noticeRest: 8,            // s they look, s before they look again
  greetR: 5, meetR: 16,                     // m: a greeting once, and again only after you have been this far away
  bigFish: 6, showFish: 8, reactR: 15, reactGap: 18,   // kg landed near them, kg carried past them; m; s between two such stirs
  keepOff: 2.0,                             // m they keep from you when they come to look
  boatNear: 34, boatFar: 80, boatSlow: 3.2, bigBoat: 12,   // m from the berth, m she must have been off, m/s, m of length that draws a crowd
};
/** The last ones in when a storm comes: the lamplighter sees to his lamps, the harbour master to her boats. */
export const LAST_IN = ['lamp', 'morwenna'];

const W = 'work', E = 'eat', C = 'chat', V = 'eve', I = 'in';
export const PLAN = {
  morwenna: [[0, 'office', W], [8.3, 'quayEnd', W], [9.6, 'office', W], [12.2, 'home', I], [13.2, 'office', W], [15, 'quayRoot', C], [15.9, 'office', W], [17.3, ['quayEnd', W], ['quayRoot', W]], [18.3, 'office', W]],
  tam: [[0, 'tavern', W], [9.8, 'head', C], [11.8, 'tavern', E], [13.2, 'tavern', W], [14.8, ['head', W], ['tavern', W]], [16.6, 'tavern', W], [17.8, 'tavern', V]],
  jory: [[0, 'loft1', W], [9.0, ['quayRoot', W], ['loft2', W], ['loft1', W]], [11.7, 'tavern', E], [13.1, 'loft2', W], [15.3, 'loft1', W], [16.6, 'head', C], [17.7, ['tavern', V], ['loft1', W], ['tavern', V]]],
  elowen: [[0, 'chandlery', W], [8.4, 'quayRoot', W], [9.4, 'chandlery', W], [10.4, 'chandlery', C], [11.3, 'chandlery', W], [12.4, 'home', I], [13.4, 'chandlery', W], [15.6, 'quayRoot', W], [16.6, 'chandlery', W], [17.9, ['tavern', V], ['chandlery', W]]],
  piran: [[0, 'slipShed', W], [7.9, 'slip', W], [10.3, 'slipShed', W], [12.1, 'home', I], [13.1, 'slip', W], [15.2, 'slipShed', W], [16.5, 'head', C], [17.6, ['tavern', V], ['slip', W]]],
  demelza: [[0, 'quayEnd', W], [10.2, 'quayRoot', W], [11.8, 'tavern', E], [13.2, 'quayRoot', W], [14.5, 'market', C], [15.6, 'quayEnd', W], [17.3, 'tavern', V]],
  lamp: [[0, 'head', W], [9.3, 'square', C], [11.5, 'home', I], [12.7, ['office', W], ['head', W]], [15.6, 'quayRoot', W], [17.3, 'tavern', V]],
  tegan: [[0, 'market', W], [10.0, 'chandlery', C], [11.2, 'market', W], [13.3, 'home', I], [14.3, 'market', W], [16.2, 'quayEnd', W], [17.2, 'market', W], [18.2, ['tavern', V], ['market', W]]],
  loveday: [[0, 'square', W], [8.2, 'market', W], [11.4, ['tavern', E], ['home', I]], [12.4, 'market', W], [14.5, 'market', C], [15.6, 'market', W], [17.5, ['tavern', V], ['quayRoot', W], ['tavern', V]]],
  pasco: [[0, 'icehouse', W], [8.8, 'slip', W], [10.2, 'icehouse', W], [12.0, 'icehouse', I], [13.2, 'slip', W], [15.0, 'icehouse', W], [16.5, 'slip', C], [17.6, ['tavern', V], ['slip', W]]],
  cador: [[0, 'quayEnd', W], [9.2, 'quayRoot', W], [10.6, 'quayEnd', W], [12.1, 'tavern', E], [13.5, 'quayRoot', W], [14.9, 'quayRoot', C], [15.9, 'quayEnd', W], [17.7, 'tavern', V]],
  treve: [[0, 'slip', W], [9.7, 'head', C], [11.6, 'tavern', E], [13.0, ['quayEnd', W], ['slip', W]], [15.6, 'slip', W], [16.5, 'slip', C], [17.7, ['slip', W], ['tavern', V]]],
  nance: [[0, 'school', W], [12.1, 'school', I], [13.2, ['square', W], ['school', W]], [15.2, 'quayEnd', W], [18.2, 'quayRoot', W]],
  quayle: [[0, 'aquarium', W], [8.0, 'museum', W], [9.7, 'square', C], [12.0, 'square', E], [13.3, 'museum', W], [14.7, ['quayEnd', W], ['head', W]], [16.2, 'museum', W], [17.3, 'tavern', V]],
};

const hash = (a, b, c = 0) => { let h = Math.imul(a + 1, 0x9E3779B1) ^ Math.imul(b + 7, 0x85EBCA6B) ^ Math.imul(c + 3, 0xC2B2AE35); h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const code = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h & 0xffff; };
const CODE = Object.fromEntries(Object.keys(PLAN).map((id) => [id, code(id)]));
const CHAT = code('chat');
const pick = (id, i, day) => { const s = PLAN[id][i]; return Array.isArray(s[1]) ? s[1 + ((day * 7 + CODE[id] + i) % (s.length - 1))] : null; };
export const slotPlace = (id, i, day) => { const p = pick(id, i, day); return p ? p[0] : PLAN[id][i][1]; };
export const slotKind = (id, i, day) => { const p = pick(id, i, day); return p ? p[1] : PLAN[id][i][2]; };
/** The hour slot i starts that day. The two of a chat start together (their hours in PLAN are set by how far each has to come). */
export const slotHour = (id, i, day) => { const h = PLAN[id][i][0]; if (!h) return 0; return h + (hash(day, slotKind(id, i, day) === C ? CHAT : CODE[id], slotKind(id, i, day) === C ? 0 : i) - 0.5) * 2 * TUNE.shift; };
export function slotAt(id, day, h) { let k = 0; for (let i = 1; i < PLAN[id].length; i++) if (h >= slotHour(id, i, day)) k = i; return k; }

const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** A clear place to stand near (x, z): out of the props, the walls, the water, the spots used with E, the other people's places and, where
 *  there is a choice, the middle of the street. T: { obstacles, boxes, keep: [{x, z, r}], taken: [{x, z}], nodes, adj, ground(x, z), from? }.
 *  Returns { x, z, ok }. Not for every frame: a slot's start, or a stir. */
export function clearSpot(T, x, z, { r = 4.5, seed = 0, gap = 1.05, away = null, awayR = 0, street = 1.15 } = {}) {
  const y0 = T.ground(x, z);
  let bx = x, bz = z, bs = Infinity;
  for (let ring = 0; ring <= Math.ceil(r / 0.6); ring++) {
    const rr = ring * 0.6, n = ring ? 6 + ring * 2 : 1;
    if (rr * 0.8 > bs) break;
    for (let k = 0; k < n; k++) {
      const a = seed * 2.4 + k / n * Math.PI * 2, px = x + Math.sin(a) * rr, pz = z + Math.cos(a) * rr;
      let s = rr;
      if (s >= bs || !clearAt(T, px, pz, gap)) continue;
      if (away && Math.hypot(px - away.x, pz - away.z) < awayR) continue;
      const d = netDist(T, px, pz); if (d < street) s += (street - d) * 1.6;
      if (s >= bs) continue;
      const q = nodeNear(T, px, pz);
      if (q) { if (!legFree(T, q.x, q.z, px, pz)) continue; if (!propFree(T, q.x, q.z, px, pz)) { s += 3; if (s >= bs) continue; } }   // a straight walk in from the street, if there is one
      const y = T.ground(px, pz); if (y < 0.75 || Math.abs(y - y0) > 0.25 + rr * 0.45) continue;
      bs = s; bx = px; bz = pz;
    }
  }
  return { x: bx, z: bz, ok: bs < Infinity };
}
function clearAt(T, x, z, gap) {
  for (const o of T.obstacles) { const rr = o.r + 0.55; if (o.r >= 0.1 && (o.x - x) ** 2 + (o.z - z) ** 2 < rr * rr) return false; }
  if (inWall(T, x, z, 0.45)) return false;
  for (const k of T.keep) if ((k.x - x) ** 2 + (k.z - z) ** 2 < k.r * k.r) return false;
  if (gap > 0) for (const q of T.taken) if ((q.x - x) ** 2 + (q.z - z) ** 2 < gap * gap) return false;
  return true;
}
function inWall(T, x, z, m) {
  for (const b of T.boxes) {
    const dx = x - b.x, dz = z - b.z, r = b.hw + b.hd + 2 * m; if (dx * dx + dz * dz > r * r || Math.abs(dx) + Math.abs(dz) > 20) continue;   // (further off than its corners: no turning needed)
    const cs = Math.cos(b.rot), sn = Math.sin(b.rot); if (Math.abs(dx * cs - dz * sn) < b.hw + m && Math.abs(dx * sn + dz * cs) < b.hd + m) return true;
  }
  return false;
}
const nodeNear = (T, x, z) => { let b = null, bd = Infinity; for (const n of T.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = n; } } return b; };
/** No wall on the straight way from a to b. */
export function legFree(T, ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4), mx = (ax + bx) / 2, mz = (az + bz) / 2, h = Math.hypot(bx - ax, bz - az) / 2 + 0.21; BY.boxes.length = 0;
  for (const b of T.boxes) { const dx = mx - b.x, dz = mz - b.z, r = h + b.hw + b.hd; if (dx * dx + dz * dz <= r * r) BY.boxes.push(b); }   // only the walls that stand near the way
  for (let i = 1; i <= n; i++) if (inWall(BY, ax + (bx - ax) * i / n, az + (bz - az) * i / n, 0.1)) return false; return true;
}
const BY = { boxes: [] };
/** No prop on the straight way from a to b (walkers slide round one, but not out of a pocket between two). */
function propFree(T, ax, az, bx, bz, m = 0.29) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
  for (const o of T.obstacles) { const u = clamp(((o.x - ax) * dx + (o.z - az) * dz) / L2, 0, 1); if (Math.hypot(ax + dx * u - o.x, az + dz * u - o.z) < o.r + m) return false; }
  return true;
}
const NEAR = { obstacles: [], boxes: [], ground: null };
/** The point to the side that makes the shortest clear way from a to b, or null. even: over even, dry ground only (off the streets). */
function around(T0, x, z, bx, bz, even) {
  const dx = bx - x, dz = bz - z, L = Math.hypot(dx, dz) || 1; let best = null, bl = Infinity;
  const mx = (x + bx) / 2, mz = (z + bz) / 2, R = L / 2 + 5.5, T = NEAR;     // only what stands near this leg
  T.ground = T0.ground; T.obstacles.length = T.boxes.length = 0;
  for (const o of T0.obstacles) if (Math.abs(o.x - mx) < R + o.r && Math.abs(o.z - mz) < R + o.r) T.obstacles.push(o);
  for (const b of T0.boxes) { const r = R + Math.hypot(b.hw, b.hd); if (Math.abs(b.x - mx) < r && Math.abs(b.z - mz) < r) T.boxes.push(b); }
  for (let u = 0.2; u < 0.9; u += 0.15) for (let k = 1; k <= 8; k++) for (let sd = -1; sd <= 1; sd += 2) {
    const o = k * 0.6 * sd, qx = x + dx * u - dz / L * o, qz = z + dz * u + dx / L * o, l = Math.hypot(qx - x, qz - z) + Math.hypot(bx - qx, bz - qz);
    if (l >= bl) continue;
    if (even ? direct(T, x, z, qx, qz) && direct(T, qx, qz, bx, bz) : propFree(T, x, z, qx, qz) && propFree(T, qx, qz, bx, bz) && T.ground(qx, qz) > 0.6 && legFree(T, x, z, qx, qz) && legFree(T, qx, qz, bx, bz)) { bl = l; best = { x: qx, z: qz }; }
  }
  return best;
}
/** Round what stands in the way (the street's own line runs through the hull on the slip): a route's legs that a prop blocks get one more
 *  point to the side, the shortest way round that is clear of props and walls. path is changed in place; from (x, z). */
export function roundProps(T, path, x, z) {
  // straight on where the ground allows it, instead of back to the street's nearest corner and out again: at the start, and to a place to stand
  while (path.length > 1 && !path[0].tight && !path[1].tight && direct(T, x, z, path[1].x, path[1].z)) path.shift();
  const last = path[path.length - 1];
  if (path.length > 1 && !last.tight) {   // a place near by, with a crate between: round the crate, not round by the street
    const d = Math.hypot(last.x - x, last.z - z); let l = 0, ax = x, az = z; for (const p of path) { l += Math.hypot(p.x - ax, p.z - az); ax = p.x; az = p.z; }
    if (d < 26 && l > d * 1.4) { const q = around(T, x, z, last.x, last.z, true); if (q) { path.length = 0; path.push(q, last); return; } }
  }
  const e = path.length - (path.length > 1 && path[path.length - 1].seat ? 2 : 1);
  if (e >= 0 && !path[e].tight) for (let k = e; k > 0 && !path[k - 1].tight; k--) { const a = k > 1 ? path[k - 2] : null; if (!direct(T, a ? a.x : x, a ? a.z : z, path[k].x, path[k].z)) break; path.splice(k - 1, 1); }
  for (let i = 0; i < path.length && path.length < 60; i++) {
    const p = path[i];
    if (!p.tight && !propFree(T, x, z, p.x, p.z)) {
      const best = around(T, x, z, p.x, p.z, false);
      if (best) { path.splice(i, 0, best); i++; }
    }
    x = p.x; z = p.z;
  }
}
/** A short straight walk over even, dry ground with nothing in the way. */
function direct(T, ax, az, bx, bz) {
  const L = Math.hypot(bx - ax, bz - az); if (L > 26) return false;
  if (!propFree(T, ax, az, bx, bz) || !legFree(T, ax, az, bx, bz)) return false;     // (the ground is the dear part: last)
  const y0 = T.ground(ax, az), y1 = T.ground(bx, bz), n = Math.ceil(L); if (Math.abs(y1 - y0) > 0.4 + L * 0.2) return false;
  for (let i = 1; i < n; i++) { const y = T.ground(ax + (bx - ax) * i / n, az + (bz - az) * i / n); if (y < 0.75 || Math.abs(y - y0 - (y1 - y0) * i / n) > 0.35) return false; }
  return true;
}
function netDist(T, x, z) {
  let m = Infinity;
  for (let i = 0; i < T.nodes.length; i++) for (const j of T.adj[i]) {
    if (j < i) continue; const a = T.nodes[i], b = T.nodes[j], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9;
    const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / L2, 0, 1), d = Math.hypot(a.x + dx * u - x, a.z + dz * u - z); if (d < m) m = d;
  }
  return m;
}

// ───────────────────────── the live part ─────────────────────────
/** o: { state, player, boat, get, FA (folk-acts.js system), folk, ground(x, z), town() -> { L, built },
 *  route(F, s): walk there by the streets (town.js routeTo) }. */
export function createDay({ state, player, boat, get, FA, folk, ground, town, route }) {
  const D = { storm: false, stormT: 0, calmT: 999, rain: 0 };
  const T = { obstacles: [], boxes: [], keep: [], taken: [], nodes: [], adj: [], ground: null };
  // heights for planning a walk, remembered on a 0.25 m grid: the island's height field is dear, and the town does not move
  const heights = new Map();
  T.ground = (x, z) => { const a = Math.round(x * 4), b = Math.round(z * 4), k = a * 65536 + b; let y = heights.get(k); if (y === undefined) { if (heights.size > 30000) heights.clear(); heights.set(k, y = ground(a / 4, b / 4)); } return y; };
  const order = folk.map((F) => F);     // the order they come out in after a storm
  let of = null, first = true;
  // one stir at a time: something to look at, for those near it
  const stir = { want: '', x: 0, z: 0, kg: 0, t: 0, rest: 0 };
  const B = { off: false, t: 0, tier: -1, had: false, live: 0, x: 0, z: 0 };
  let shown = 0, carryT = 0, pollT = 0, bollard = null;
  const today = () => state.g.day | 0;

  /** The town's props and walls, once each time it is built. */
  function built() {
    const { L, built: P } = town(); if (!P || of === P) return; of = P; heights.clear();
    T.obstacles = P.streetObs ?? P.obstacles; T.boxes = P.streetBoxes ?? P.boxes; T.nodes = L.net.nodes; T.adj = L.net.adj;
    T.keep.length = 0; for (const u of [L.boardAt, L.spots.chandlery, L.look && L.look.tel]) if (u) T.keep.push({ x: u.x, z: u.z, r: 2.95 });
    if (P.hall) { const f = P.hall.f; T.keep.push({ x: f.x + 4.2 * Math.sin(f.ry), z: f.z + 4.2 * Math.cos(f.ry), r: 1.9 }); }   // the steps up to the fish market
    if (L.spots.tavern) T.keep.push({ x: L.spots.tavern.x, z: L.spots.tavern.z, r: 1.5 });   // the tavern's step, where the door is used
    for (const u of [L.spots.slip, L.spots.slipShed, L.spots.office]) if (u) T.keep.push({ x: u.x, z: u.z, r: 2.0 });   // the shipwright's and the office's: used with E, or waited at for a favour (a walker halts up to 0.6 m short of a place)
    for (const k in L.doors) T.keep.push({ x: L.doors[k].fx, z: L.doors[k].fz, r: 0.9 });     // and every other doorstep
    const Q = L.quay, M = Q.moor, bx = clamp(M.x, Q.x0, Q.x1), bz = clamp(M.z, Q.z0, Q.z1);   // the quay's edge at the berth: where you step ashore
    T.keep.push({ x: bx, z: bz, r: 1.7 });
    const cx = clamp(M.x, Q.x0 + 1, Q.x1 - 1), cz = clamp(M.z, Q.z0 + 1, Q.z1 - 1), o = { x: cx + (Q.root.x - Q.end.x) / Q.len * 2.4, z: cz + (Q.root.z - Q.end.z) / Q.len * 2.4 };   // the bollard: a step back from the edge, toward the shore
    FA.readySeats?.(P.benches, (v) => !inWall(T, v.x, v.z, 0.12));
    T.taken.length = 0; bollard = clearSpot(T, o.x, o.z, { r: 3, street: 0 });
    first = true;
  }
  /** The town is unloaded: let go of its parts (the meshes hang on them), or they stay in memory until it is built again. */
  const drop = () => { of = null; bollard = null; BY.boxes.length = NEAR.obstacles.length = NEAR.boxes.length = 0; T.obstacles = []; T.boxes = []; T.keep.length = T.taken.length = 0; heights.clear(); };
  const takenBut = (F) => { T.taken.length = 0; for (const G of folk) if (G !== F && !G.inside) T.taken.push(G.goal.x || G.goal.z ? G.goal : G); };

  // ---- the storm
  function weather(dt) {
    const w = get('weather')?.state; D.rain = w ? +w.rain || 0 : 0;
    const s = w ? (w.kind === 'storm' ? 1 : +w.storm || 0) : 0, was = D.storm;
    D.storm = D.storm ? s > TUNE.stormOff : s > TUNE.stormOn;
    if (first) { first = false; D.stormT = D.calmT = 999; return; }      // built (or back) in the middle of a storm: everybody is in already
    if (D.storm !== was) { D.stormT = 0; D.calmT = 0; if (was) order.sort((a, b) => hash(today(), CODE[a.d.id], 9) - hash(today(), CODE[b.d.id], 9)); }
    if (D.storm) D.stormT += dt; else D.calmT += dt;
  }
  const LASTS = new Set(LAST_IN);
  /** Should this person be out of the storm by now? They go in one after another, and come out by ones and twos. */
  function stormIn(F) {
    const id = F.d.id;
    if (D.storm) return D.stormT > (LASTS.has(id) ? TUNE.stormLast + (id === LAST_IN[0] ? 4 : 0) : hash(CODE[id], 5) * TUNE.stormDelay);
    return F.inside && F.stormed && D.calmT < 4 + (order.indexOf(F) >> 1) * TUNE.easeGap + (order.indexOf(F) & 1) * 1.5;
  }
  /** The nearest door they belong to: home, a door they work behind, or the tavern. */
  function stormDoor(F, home) {
    const { L } = town(); let b = home, bd = Math.hypot(home.fx - F.x, home.fz - F.z);
    for (const k of F.d.stops.concat('tavern')) { const Dk = L.doors[k]; if (!Dk || Dk.idx < 0) continue; const d = Math.hypot(Dk.fx - F.x, Dk.fz - F.z); if (d < bd - 3) { bd = d; b = Dk; } }
    return b;
  }

  // ---- the plan
  /** The slot for now (its number, with a day and the rain in it, so a new day or a shower is a new plan), kept on F: place, kind. */
  function plan(F, h) {
    const id = F.d.id, day = today(), i = slotAt(id, day, h), k = slotKind(id, i, day), wet = D.rain > TUNE.rainSit && (k === E || k === V) ? 1 : 0, n = day * 64 + i * 2 + wet;
    if (F.slot === n) return false;
    F.slot = n; F.place = slotPlace(id, i, day); F.kind = k;
    if (wet && k === E) { F.kind = I; F.place = 'tavern'; }     // a bowl indoors when it rains
    return true;
  }
  /** Is this slot spent indoors, and behind which door? */
  const slotDoor = (F, home) => (F.kind === I ? (F.place === 'home' ? home : town().L.doors[F.place] ?? home) : null);
  /** Where to stand (or sit) for the slot: a route target for town.js routeTo. */
  function target(F, h) {
    const { L, built: P } = town(), s = L.spots[F.place] ?? L.spots.head;
    if (D.rain <= TUNE.rainSit && (F.kind === E || F.kind === V)) {
      const q = F.kind === E && F.place === 'square' ? FA.benchSeat(F, P.benches, s.x, s.z) : FA.seat(F, h, P.benches, true, 'tavern');
      if (q) { F.goal.x = q.x; F.goal.z = q.z; return q; }
    }
    FA.release(F); takenBut(F);
    let q = null;
    if (F.kind === C) { const G = folk.find((g) => g !== F && g.kind === C && g.place === F.place && !g.inside && (g.goal.x || g.goal.z)); if (G) q = beside(F, G); }
    q ??= clearSpot(T, s.x, s.z, { seed: F.seed, gap: F.kind === C ? 1.6 : 1.3 });
    if (q.ok === false) { const far = clearSpot(T, s.x, s.z, { r: 9, seed: F.seed, gap: 1.05 }); if (far.ok) q = far; }   // (round the office and the slip the props and the spots kept free fill the first ring)
    F.goal.x = q.x; F.goal.z = q.z;
    return { x: q.x, z: q.z };
  }
  /** A place 1.2 m from the one they talk with. */
  function beside(F, G) {
    for (let k = 0; k < 10; k++) { const a = G.seed + k * 0.63, x = G.goal.x + Math.sin(a) * 1.25, z = G.goal.z + Math.cos(a) * 1.25; if (clearAt(T, x, z, 0.8) && Math.abs(ground(x, z) - ground(G.goal.x, G.goal.z)) < 0.4 && legFree(T, x, z, G.goal.x, G.goal.z)) return { x, z }; }
    return null;
  }

  // ---- what they make of a fish or a boat
  const idle = (F) => F.on && !F.inside && !F.stand && F.st === 'out' && !F.re.on && !(F.talkT > 0) && !F.path.length && !FA.seatOf(F);
  const near = (F) => (F.path.length === 0 || !F.path[0].tight) && F.on && !F.inside && !F.stand && F.st === 'out' && !F.re.on && !(F.talkT > 0) && !FA.seatOf(F);
  function start(F, x, z, act, secs, tx, tz) {
    const R = F.re; R.on = true; R.act = act; R.t = secs; R.lx = x; R.lz = z;
    F.path.length = 0;
    if (tx != null) { F.goal.x = tx; F.goal.z = tz; F.path.push({ x: tx, z: tz }); }
  }
  /** The nearest n idle people within r of (x, z) come a few steps closer (never within TUNE.keepOff) and take it in. */
  function gather(x, z, n, r, acts, secs, closeTo = 3.2) {
    let got = 0; F0: for (; got < n;) {
      let b = null, bd = r;
      for (const F of folk) { if (!idle(F) || F.asked === stir.t0) continue; const d = Math.hypot(F.x - x, F.z - z); if (d < bd) { bd = d; b = F; } }
      if (!b) break F0;
      b.asked = stir.t0;
      if (bd > closeTo) {
        const k = Math.max(bd - 6, closeTo - 0.4) / bd; takenBut(b);
        const q = clearSpot(T, x + (b.x - x) * k, z + (b.z - z) * k, { r: 1.8, seed: b.seed, gap: 1.0, away: player.position, awayR: TUNE.keepOff, street: 0.9 });
        if (q.ok && Math.hypot(q.x - b.x, q.z - b.z) < 9 && legFree(T, b.x, b.z, q.x, q.z)) start(b, x, z, acts[got % acts.length], secs + 5, q.x, q.z);
        else start(b, x, z, acts[got % acts.length], secs);
      } else start(b, x, z, acts[got % acts.length], secs);
      got++;
    }
    return got;
  }
  const FISH_ACTS = [['point', 'clap', 'cheer'], ['clap', 'point', 'cheer'], ['cheer', 'clap', 'point']], SALE_ACTS = ['listen', 'point'], BOAT_ACTS = ['point', 'watch', 'watch'];
  const say = (kind, x, z, kg) => { if (stir.want && stir.kg >= kg) return; stir.want = kind; stir.x = x; stir.z = z; stir.kg = kg; stir.t = 6; };
  const here = () => { const { L } = town(); const p = player.mode === 'helm' ? boat.position : player.position; return L && Math.hypot(p.x - L.centre.x, p.z - L.centre.z) < 260 ? p : null; };
  // the game's own events (read only): a catch, a sale at the quay or the market
  state.on?.('catch', (item) => { const p = of && here(); if (!p || !item) return; shown = Math.max(shown, item.id | 0); if (item.weight >= TUNE.bigFish) say('fish', p.x, p.z, item.weight); });
  const sale = () => { const p = of && here(); if (p) say('sale', p.x, p.z, 1); };
  for (const e of ['sold', 'quay-sold', 'cargo-sold']) state.on?.(e, sale);

  function stirs(dt) {
    const p = here();
    stir.rest -= dt;
    if (p && player.mode === 'walk' && (carryT -= dt) <= 0) {   // a big fish carried up the quay in the bag: they see it once
      carryT = 1.5; const bag = state.g.bag;
      if (Array.isArray(bag)) for (let i = 0; i < bag.length; i++) { const f = bag[i]; if (!f.loot && f.weight >= TUNE.showFish && f.id > shown) { let any = false; for (const F of folk) if (idle(F) && Math.hypot(F.x - p.x, F.z - p.z) < 9) any = true; if (any) { shown = f.id; say('fish', p.x, p.z, f.weight); } break; } }
    }
    if (stir.want) {
      if (!p || (stir.t -= dt) < 0) { stir.want = ''; return; }
      if (stir.rest > 0) return;
      stir.t0 = (stir.t0 ?? 0) + 1;
      const n = stir.want === 'sale' ? 1 + (today() + stir.t0) % 2 : 1 + (stir.kg > 15 ? 1 : 0) + (stir.kg > 40 ? 1 : 0);
      const px = player.mode === 'helm' ? p.x : player.position.x, pz = player.mode === 'helm' ? p.z : player.position.z;
      if (gather(px, pz, n, TUNE.reactR, stir.want === 'sale' ? SALE_ACTS : FISH_ACTS[(stir.t0 + today()) % 3], stir.want === 'sale' ? 5 : 6)) { stir.rest = TUNE.reactGap; stir.want = ''; }
    }
  }
  /** Your boat comes in to the berth and slows: one or two on the quay turn to watch, the ferry hand goes to the bollard, a big or a
   *  new boat draws two or three more. Once each time she comes in from TUNE.boatFar. */
  function berth(dt) {
    const { L } = town(), M = L.quay.moor, d = Math.hypot(boat.position.x - M.x, boat.position.z - M.z);
    const v = B.had ? Math.hypot(boat.position.x - B.x, boat.position.z - B.z) / dt : 99; B.x = boat.position.x; B.z = boat.position.z; B.had = true;
    if (B.live > 0) {   // they follow her with their eyes until she lies still a while
      B.live -= dt; for (const F of folk) if (F.re.on && F.re.boat) { F.re.lx = B.x; F.re.lz = B.z; }
    }
    if (d > TUNE.boatFar) { B.off = true; return; }
    if (!B.off || d > TUNE.boatNear || v > TUNE.boatSlow || D.storm) return;
    B.off = false; B.live = 26; stir.t0 = (stir.t0 ?? 0) + 1;
    const tier = (get('yard')?.spec?.() ?? state.g.yard)?.tier | 0, len = YARD_TIERS?.[tier]?.lengthM ?? BOAT_LEN[tier] ?? 14, fresh = B.tier >= 0 && tier !== B.tier; B.tier = tier;
    const cador = folk.find((F) => F.d.id === 'cador');
    if (bollard?.ok && near(cador) && Math.hypot(cador.x - bollard.x, cador.z - bollard.z) < 45) {
      const c = Math.hypot(cador.x - bollard.x, cador.z - bollard.z);
      start(cador, B.x, B.z, 'haul', 14 + c / 1.1); route(cador, { x: bollard.x, z: bollard.z });
      cador.goal.x = bollard.x; cador.goal.z = bollard.z; cador.re.boat = true; cador.asked = stir.t0;
    }
    const crowd = fresh || len >= TUNE.bigBoat, n = crowd ? 2 + (today() % 2) : 1 + (today() % 2);
    let got = 0;
    const master = folk.find((F) => F.d.id === 'morwenna'), out = L.spots.office;   // the harbour master comes out of her office to see a boat in
    if (master && out && master.on && !master.inside && master.stand && master.stand.key === 'office' && !master.path.length && !master.re.on && !(master.talkT > 0) && master.st === 'out') {
      takenBut(master); const q = clearSpot(T, out.x, out.z, { r: 2.4, seed: master.seed, gap: 1.0 }), to = q.ok ? q : out; start(master, B.x, B.z, 'watch', (crowd ? 20 : 14) + 6); route(master, { x: to.x, z: to.z }); master.goal.x = to.x; master.goal.z = to.z; master.re.boat = true; master.asked = stir.t0; got++;
    }
    for (let i = got; i < n; i++) {
      let b = null, bd = crowd ? 48 : 34;
      for (const F of folk) { if (!idle(F) || F.asked === stir.t0) continue; const q = Math.hypot(F.x - M.x, F.z - M.z); if (q < bd) { bd = q; b = F; } }
      if (!b) break;
      b.asked = stir.t0; start(b, B.x, B.z, BOAT_ACTS[got % 3], crowd ? 20 : 11); b.re.boat = true; got++;
    }
  }

  // ---- once a frame, and once for each person
  function frame(dt) {
    built(); if (!of) return;
    if ((pollT += dt) < 0.25) return;
    const q = pollT; pollT = 0;
    weather(q); stirs(q); berth(q);
  }
  const friend = (F) => { const m = state.g.people && state.g.people.v && state.g.people.v.folk; return m && m[F.d.id] ? +m[F.d.id].f || 0 : 0; };   // villagers.js: 2 a regular, 6 a friend (read only)
  /** Notice the player, greet them, and see a reaction through. F.look: the head's turn (rad); F.waveT, F.nodT: a greeting under way (s). */
  function person(F, dt) {
    if (F.waveT > 0) F.waveT -= dt; if (F.nodT > 0) F.nodT -= dt;
    const R = F.re;
    if (R.on) {
      R.t -= dt;
      const going = F.path.length > 0;
      if (!going) { const a = wrap(Math.atan2(R.lx - F.x, R.lz - F.z) - F.yaw); F.yaw += a * Math.min(1, dt * 4); F.look = clamp(a, -TUNE.headMax, TUNE.headMax); }
      if (R.t <= 0 || F.st !== 'out' || F.inside) { R.on = false; R.boat = false; F.slot = -1; F.wait = Math.min(F.wait, 1.2); F.look = 0; }
      return;
    }
    if ((F.nT -= dt) > 0) { if (F.lookT > 0) aim(F); return; }
    F.nT = 0.3;
    if (F.lookT > 0) { F.lookT -= 0.3; if (F.lookT <= 0) { F.look = 0; F.restT = TUNE.noticeRest * (0.7 + 0.6 * hash(CODE[F.d.id], F.seen | 0)); } }
    else if (F.restT > 0) F.restT -= 0.3;
    const px = player.position.x - F.x, pz = player.position.z - F.z, d2 = px * px + pz * pz;
    if (d2 > TUNE.meetR * TUNE.meetR) { F.met = false; }
    if (d2 > TUNE.noticeR * TUNE.noticeR || player.mode !== 'walk' || F.st !== 'out' || F.inside || F.talkT > 0) { if (F.lookT > 0) { F.lookT = 0; } F.look = 0; return; }
    const a = Math.abs(wrap(Math.atan2(px, pz) - F.yaw)), sees = a < TUNE.noticeEye;
    if (!sees) { F.look = 0; F.lookT = 0; return; }
    if (!F.met && d2 < TUNE.greetR * TUNE.greetR) {     // a greeting, once a meeting: friends raise a hand, the rest nod (and some raise one)
      F.met = true; F.seen = (F.seen | 0) + 1; F.lookT = TUNE.noticeFor;
      if (friend(F) >= 2 || hash(CODE[F.d.id], today(), F.seen) < 0.35) F.waveT = friend(F) >= 6 ? 2.6 : 1.9;
      F.nodT = 0.84;
    } else if (!(F.lookT > 0) && !(F.restT > 0)) { F.seen = (F.seen | 0) + 1; F.lookT = TUNE.noticeFor * (0.6 + 0.6 * hash(F.seen, CODE[F.d.id])); }
    if (F.lookT > 0) aim(F);
  }
  function aim(F) {
    const a = wrap(Math.atan2(player.position.x - F.x, player.position.z - F.z) - F.yaw);
    F.look = Math.abs(a) > TUNE.noticeEye ? 0 : clamp(a, -TUNE.headMax, TUNE.headMax);
  }
  /** Standing with nothing in their hands while they look at you: they turn to you a little. Returns the yaw to turn to, or null. */
  const turnsTo = (F) => (F.lookT > 0 && !F.path.length && !FA.seatOf(F) && F.fa && (!F.fa.want || F.fa.want === 'wave' || F.fa.want === 'watch' || F.fa.want === 'pipe') ? Math.atan2(player.position.x - F.x, player.position.z - F.z) : null);
  /** The fields this module keeps on a person. */
  function init(F) { F.slot = -1; F.place = null; F.kind = null; F.goal = { x: 0, z: 0 }; F.re = { on: false, act: null, t: 0, lx: 0, lz: 0, boat: false }; F.look = 0; F.lookT = 0; F.restT = 0; F.nT = F.seed * 0.021; F.waveT = 0; F.nodT = 0; F.met = false; F.seen = 0; F.rest = 3; F.stormed = false; F.door = null; }
  for (const F of folk) init(F);
  return { frame, person, drop, round: (path, x, z) => { if (T.nodes.length) roundProps(T, path, x, z); }, plan, target, slotDoor, stormIn, stormDoor, turnsTo, T, D, B, stir, get wet() { return D.rain > TUNE.rainSit; }, get storm() { return D.storm; } };
}
// the boats' lengths by tier: from shipyard.js once it is there (loaded late, as town.js does), until then the first nine; the later ones are long
let YARD_TIERS = null; import('./shipyard.js').then((m) => { YARD_TIERS = m.TIERS; }).catch(() => {});
const BOAT_LEN = [7, 9.4, 13, 14.6, 3.5, 6, 12.2, 10, 12];
