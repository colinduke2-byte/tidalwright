// Tidewright: the reef stones of Ringwater (Phase 12, task 2.6): places the story thread's navigation stones (regions/coral/story.js)
// on the reef rim and reads them. Global kits only (three, shore.js materials): no home-bound import.
//
//   createThread({ state, story }) -> thread        the rules and the save, pure (no three.js, no DOM): node tests walk it
//     thread.read(id) -> { first, n, total, done }  read stone `id`: saved as state.g.found['<thread>/<id>'] = day, then state.save()
//     thread.isRead(id), count() -> [read, total], order() (the stones in thread order), nextUnread(), done (every stone read)
//     thread.pages() -> the closing pages unlocked so far, journalHTML() (the "Reef stones" journal page)
//   placeStones(story, groundAt) -> [{ ...stone, ground, foot, top }]   where each stands: a footing of coral blocks on the flat,
//                                  its top FOOT_TOP above the mean sea, above the highest spring tide (tides.js SPRING 1.15 m)
//   stoneSolids(sites) -> [{ x, z, r }]   the footings and the ring's posts, for someone on foot; addSolids(world, list) -> undo   puts them
//                                  into world.obstaclesNear while the system stands
//   createStones(ctx) -> { update, hide, dispose, read(id), thread, sites, mesh, card, stats }   the system (systems.js installs
//     it). It reads these keys of the systems ctx (regions/loader.js lists them, task 1.3) and leaves out what is missing:
//     world.groundAt (the stones' footing), pkg (the story), scene (one merged mesh), state (the save, and E through
//     state.addInteractable with region 'coral'), journal (journal.addPage) and player (player.say for the line when the
//     thread is done). The page card is a small DOM panel of its own. With no scene or state (a node test) it only places.
import * as THREE from 'three';
import { mats } from '../../shore.js';

export const FOOT_TOP = 1.55;     // m above mean sea: the footing's top (spring tides reach 1.15 m)
export const STONE_H = 2.1;       // m: the stone above its footing
export const REACH = 3.2;         // m: E reads a stone from this far (a wader on the flat, or a boat's dinghy alongside)

/** Where each stone stands, on ground from groundAt(x, z) (region-local metres). */
export function placeStones(story, groundAt) {
  return story.stones.map((s) => {
    const g = groundAt(s.x, s.z), ground = Number.isFinite(g) ? g : -1, foot = Math.max(FOOT_TOP, ground + 0.25);
    return { ...s, ground, foot, top: foot + STONE_H };
  });
}

export function createThread({ state, story }) {
  const T = story.thread, order = story.stones, byId = new Map(order.map((s, i) => [s.id, { s, n: i + 1 }]));
  const found = () => { const g = state.g; if (!g.found || typeof g.found !== 'object') g.found = {}; return g.found; };
  const key = (id) => `${T}/${id}`;
  const isRead = (id) => !!found()[key(id)];
  const count = () => [order.filter((s) => isRead(s.id)).length, order.length];
  const api = {
    order: () => order.slice(),
    isRead, count,
    get done() { return count()[0] === order.length; },
    nextUnread: () => order.find((s) => !isRead(s.id)) || null,
    read(id) {
      const r = byId.get(id); if (!r) { console.error(`Reef stones: there is no stone called "${id}" in the ${T} thread.`); return null; }
      const first = !isRead(id);
      if (first) { found()[key(id)] = state.g.day || 1; if (state.emit) state.emit('change'); if (state.save) state.save(); }
      return { first, n: r.n, total: order.length, done: api.done, stone: r.s };
    },
    pages: () => (story.pages || []).filter((p) => p.needs !== 'all' || api.done),
    journalHTML() {
      const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const [n, N] = count();
      const rows = order.map((s, i) => (isRead(s.id)
        ? `<div class="jr-item"><b>${i + 1}. ${esc(s.title)}</b><br><i>${esc(s.what)}</i><p>${esc(s.text)}</p></div>`
        : `<div class="jr-item"><b>${i + 1}. Not read yet</b></div>`));
      const end = api.pages().map((p) => `<div class="jr-item"><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div>`);
      return `<h3>${esc(story.name)}</h3><p>${n} of ${N} stones read. They are listed in the order they stand on the rim.</p>${rows.join('')}${end.join('')}`;
    },
  };
  return api;
}

// ---- the drawn stones: one merged mesh in the shore kit's rock material (warmed with the package) -----------------------------
// S-12 (Phase 14), made again 22 Dec 2026: each stone stands on three courses of fitted coral rock, rough and weedy at the tide and flat on top,
// inside a ring of small coral posts on the flat, open on the side you sight from; the post across from the opening is the foresight. The slab
// stands broad across its sight line, so its notch opens on the next stone when you stand behind it. Every slab has its own shape and wear, and
// carries what its line in story.js says is cut there (nothing else), as sunk grooves with a lit lower lip; each has its own few gifts at the
// foot. Still one mesh and one draw call, about 1200 triangles a stone (tests/region/coral-story.mjs keeps the six under 8000).
const RING_R = 2.75;              // m: the ring of small posts (inside REACH, so a wader in the ring can read)
const h1 = (a, b) => { const t = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return t - Math.floor(t); };
/** The posts of the ring round a stone: { x, z, r, h, sight, fell } (h: its top above mean sea). Open toward the reader's side (-face). */
function ringOf(S, si) {
  const out = [];
  for (let k = 0; k < 9; k++) {
    const a = S.face + (k - 4) * 0.62 + (k === 4 ? 0 : (h1(si, k + 60) - 0.5) * 0.16), d = RING_R + (k === 4 ? 0 : (h1(si, k + 70) - 0.5) * 0.3), sight = k === 4;
    out.push({ x: S.x + Math.sin(a) * d, z: S.z + Math.cos(a) * d, a, r: sight ? 0.27 : 0.2 + h1(si, k + 80) * 0.09, h: sight ? 0.85 : 0.12 + h1(si, k + 90) ** 2 * 0.5, sight, fell: !sight && h1(si, k + 100) < (S.id === 'storm' ? 0.5 : 0.12) });
  }
  return out;
}
/** What is solid at the stones for someone on foot: the footing and the ring's posts, { x, z, r }. */
export function stoneSolids(sites) {
  return sites.flatMap((S, si) => [{ x: S.x, z: S.z, r: 1.55 }, ...ringOf(S, si).filter((p) => !p.fell).map((p) => ({ x: p.x, z: p.z, r: p.r }))]);
}

const COLR = { rock: ['#cfc4a8', '#bdb292', '#d9cfb6', '#c6b79c', '#b3a98c'], low: ['#8e8768', '#7d785c', '#9a9172'], cap: '#e3d9c0', cut: '#4b4235', lip: '#e4dac2', lime: '#f4efe2', bird: '#efece2', rope: '#b48a52', ropeD: '#8a6538', lichen: ['#c9a94e', '#a7a86c', '#d8c98e'], shell: '#fbeee0', shellIn: '#f0b89c', leaf: '#5f8f45', leafD: '#47753a', petal: ['#f7f3e6', '#f2c14e', '#e2705c'], wood: '#a08d72', husk: '#8a6a42' };
// each slab: rows [height, half width, half thickness, shift along its width] up to the shoulders, then its two horns (half gap, width, top, how far
// they spread), and its rock
const SHAPES = {
  pass: { rows: [[0, 0.68, 0.29], [0.5, 0.74, 0.28], [1.15, 0.71, 0.24], [1.68, 0.6, 0.2]], gap: 0.1, tops: [2.0, 1.92], spread: 0, c: '#bdb29a' },       // broad in the beam, like a hull on end
  count: { rows: [[0, 0.57, 0.27], [0.6, 0.55, 0.25], [1.2, 0.54, 0.23], [1.8, 0.53, 0.21]], gap: 0.1, tops: [2.0, 2.02], spread: 0, c: '#aca795' },       // a straight tablet
  storm: { rows: [[0, 0.66, 0.31], [0.5, 0.63, 0.29], [0.92, 0.6, 0.27]], gap: 0.1, tops: [1.94, 1.76], spread: 0, c: '#a39d90', broken: true },           // broken, and set back a little out of true
  navigator: { rows: [[0, 0.52, 0.27], [0.55, 0.47, 0.24], [1.05, 0.44, 0.22], [1.56, 0.42, 0.2]], gap: 0.09, tops: [2.1, 2.1], spread: 0, c: '#c6bda8', deep: true },   // tall, dressed smooth, its notch cut deep
  knot: { rows: [[0, 0.6, 0.3], [0.46, 0.47, 0.27], [1.0, 0.52, 0.25], [1.7, 0.62, 0.22]], gap: 0.11, tops: [1.98, 2.04], spread: 0, c: '#b5a68e' },      // waisted, like a bow post
  home: { rows: [[0, 0.78, 0.33], [0.6, 0.7, 0.3], [1.2, 0.62, 0.26], [1.7, 0.56, 0.22]], gap: 0.11, tops: [2.1, 2.06], spread: 0, c: '#c8ba9c' },         // the biggest, broad at the foot
};
// the knot as the game cuts it everywhere (seacaves.js CARVES.knot): a turn, and the loose end passing under it and running on, long
const KNOT = [[-0.15, 0.1, 0.0, 0.25], [0.0, 0.25, 0.15, 0.1], [0.15, 0.1, 0.03, -0.02], [-0.03, -0.02, -0.15, 0.1], [0.0, 0.0, 0.0, -0.52]];

/** The stones' geometry, a stone at a time (a generator: near.js takes a step a frame as she sails in). */
function* stoneGeometry(sites, groundAt) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), t1 = new THREE.Color();
  const tri = (a, b, d, ca, cb = ca, cd = ca) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    pos.push(...a, ...b, ...d); for (let i = 0; i < 3; i++) nor.push(nx, ny, nz); for (const q of [ca, cb, cd]) col.push(q.r, q.g, q.b);
  };
  /** Rings of points, bottom to top, each anticlockwise seen from above: the sides and the top. cols: a colour per ring (the top takes the last). */
  const loft = (rings, cols, top = true) => {
    for (let r = 0; r + 1 < rings.length; r++) { const A = rings[r], B = rings[r + 1], n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(A[i], A[j], B[j], cols[r], cols[r], cols[r + 1]); tri(A[i], B[j], B[i], cols[r], cols[r + 1], cols[r + 1]); } }
    if (top) { const T = rings[rings.length - 1], k = cols[cols.length - 1]; for (let i = 1; i + 1 < T.length; i++) tri(T[0], T[i], T[i + 1], k); }
  };
  const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
  const gy = (x, z, d) => { const g = groundAt(x, z); return Number.isFinite(g) ? g : d; };
  for (let si = 0; si < sites.length; si++) {
    const S = sites[si]; if (si) yield;
    let q = si * 57 + 3; const rnd = () => h1(q++, si + 0.5), pick = (L) => L[(rnd() * L.length) | 0];
    const fx = Math.sin(S.face), fz = Math.cos(S.face), px = fz, pz = -fx, base = S.ground;
    const at = (u, y, v) => [S.x + px * u + fx * v, y, S.z + pz * u + fz * v];   // u across the sight line, v along it
    /** A rough block: n corners, its shoulders rounded off; long along ry's right. */
    const block = (x, y0, z, w, h, d, ry, hex, n = 4, bev = 0.28) => {
      const cs = Math.cos(ry), sn = Math.sin(ry), off = [], lean = (rnd() - 0.5) * 0.12, R = [];
      for (let i = 0; i < n; i++) { const a = -(i + 0.5 + (rnd() - 0.5) * 0.4) / n * Math.PI * 2, k = n === 4 ? 1.38 : 1.06; off.push([Math.cos(a) * w / 2 * k, Math.sin(a) * d / 2 * k]); }
      for (const [y, s] of [[0, 0.95], [h * (1 - bev), 1.02], [h, 0.76]]) R.push(off.map(([a, b]) => { const j = 1 + (rnd() - 0.5) * 0.1, u = a * s * j + lean * y, v = b * s * j; return [x + cs * u + sn * v, y0 + y + (y ? (rnd() - 0.5) * 0.05 * h : 0), z - sn * u + cs * v]; }));
      const k = 0.92 + rnd() * 0.16; loft(R, [shade(hex, k * 0.82), shade(hex, k), shade(hex, k * 1.07)]);
    };
    // ---- the footing: big weedy heads at the tide, a fitted course, a smaller one, and the cap
    const fh = S.foot - base;
    for (let k = 0; k < 8; k++) { const a = S.face + (k + rnd() * 0.3) / 8 * Math.PI * 2, d = 1.12 + rnd() * 0.14; block(S.x + Math.sin(a) * d, base - 0.25, S.z + Math.cos(a) * d, 0.92 + rnd() * 0.2, fh * (0.4 + rnd() * 0.13) + 0.25, 0.7 + rnd() * 0.15, a, pick(COLR.low), 5, 0.35); }
    yield; loft([[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => [a, b]).reduce((R, [a, b]) => { R[0].push(at(a * 0.86, base, b * 0.86)); R[1].push(at(a * 0.66, S.foot - 0.12, b * 0.66)); return R; }, [[], []]), [shade('#6c664e', 1), shade('#8d8468', 1)], false);   // the packed heart behind the courses
    for (let k = 0; k < 7; k++) { const a = S.face + (k + 0.5 + rnd() * 0.25) / 7 * Math.PI * 2, d = 0.8 + rnd() * 0.07; block(S.x + Math.sin(a) * d, base + fh * 0.34, S.z + Math.cos(a) * d, 0.72 + rnd() * 0.12, fh * (0.35 + rnd() * 0.05), 0.55, a, pick(COLR.rock), 4, 0.22); }
    yield;
    for (let k = 0; k < 6; k++) { const a = S.face + (k + rnd() * 0.25) / 6 * Math.PI * 2, d = 0.62 + rnd() * 0.05; block(S.x + Math.sin(a) * d, base + fh * 0.66, S.z + Math.cos(a) * d, 0.78 + rnd() * 0.08, fh * 0.29, 0.5, a, pick(COLR.rock), 4, 0.2); }
    { const n = 9, r0 = [], r1 = [], r2 = []; for (let i = 0; i < n; i++) { const a = -i / n * Math.PI * 2, r = 0.93 + (rnd() - 0.5) * 0.1, cx = Math.cos(a), cz = Math.sin(a); r0.push(at(cx * r * 0.95, S.foot - 0.17, cz * r * 0.92)); r1.push(at(cx * r, S.foot - 0.05, cz * r * 0.96)); r2.push(at(cx * r * 0.93, S.foot, cz * r * 0.89)); } loft([r0, r1, r2], [shade(COLR.cap, 0.8), shade(COLR.cap, 0.95), shade(COLR.cap, 1)]); }
    yield;
    // ---- the slab: eight-sided rows with chamfered corners, broad across the sight line
    const F = SHAPES[S.id] || SHAPES.count, y0 = S.foot - 0.02, sway = (rnd() - 0.5) * 0.07, col0 = new THREE.Color(F.c);
    const rowAt = (y) => { const R = F.rows; let i = 0; while (i + 2 < R.length && y > R[i + 1][0]) i++; const k = (y - R[i][0]) / (R[i + 1][0] - R[i][0]); return [R[i][1] + (R[i + 1][1] - R[i][1]) * k, R[i][2] + (R[i + 1][2] - R[i][2]) * k]; };
    const ringAt = (y, w, t, o = 0, tw = 0, j = 0.03) => [[-w, -t * 0.45], [-w * 0.84, -t], [w * 0.84, -t], [w, -t * 0.45], [w, t * 0.45], [w * 0.84, t], [-w * 0.84, t], [-w, t * 0.45]].reverse().map(([u, v], i) => { const e = i % 4 === 0 || i % 4 === 3 ? j : 0; return at(u + o + sway * y + (rnd() - 0.5) * e * 2, y0 + y + (e ? (rnd() - 0.5) * 0.05 : 0), v + tw * u); });   // (only the thin edges are ragged: the faces stay true for the carving)
    const tone = (y) => col0.clone().multiplyScalar(0.84 + 0.14 * y).lerp(t1.set('#7f8465'), Math.max(0, 0.35 - y * 0.6));   // stained by spray at the foot, bleached toward the top
    const R = F.rows.map(([y, w, t]) => ringAt(y, w, t)); let shoulder = F.rows[F.rows.length - 1], tw = 0, ox = 0;
    if (F.broken) {   // the storm's work: a slanting break packed with coral lime, and the top set back on it a little turned
      const [y, w, t] = shoulder, slant = (R0, k) => R0.map((p) => { const u = (p[0] - S.x) * px + (p[2] - S.z) * pz; return [p[0], p[1] + u * k, p[2]]; });
      R[R.length - 1] = slant(R[R.length - 1], 0.34); loft(R, F.rows.map((r) => tone(r[0])));
      loft([slant(ringAt(y - 0.03, w * 1.05, t * 1.12), 0.34), slant(ringAt(y + 0.05, w * 1.07, t * 1.18, 0.015), 0.34), slant(ringAt(y + 0.13, w * 0.98, t * 1.04, 0.03), 0.34)], [shade(COLR.lime, 0.9), shade(COLR.lime, 1), shade(COLR.lime, 0.96)], false);
      ox = 0.055; tw = 0.1; shoulder = [1.5, 0.44, 0.2]; const A = slant(ringAt(y + 0.1, w * 0.95, t * 0.98, ox, tw), 0.34), B = ringAt(1.5, 0.44, 0.2, ox, tw); loft([A, B], [tone(1), tone(1.5)]);
    } else { loft(R, F.rows.map((r) => tone(r[0]))); }
    // the horns, one each side of the sight line, and the notch's worn floor between them
    for (const sd of [-1, 1]) {
      const [ys, w, t] = shoulder, top = F.tops[sd > 0 ? 1 : 0], u0 = F.gap, u1 = w * 0.97, m = (top - ys), P = (ua, ub, y, tt, o) => [[ua, -tt], [ub, -tt], [ub, tt], [ua, tt]].map(([u, v]) => at((sd * (u + o)) + ox + sway * y, y0 + y, v + tw * sd * u)), fl = (Q) => (sd > 0 ? Q.reverse() : Q);
      const cut = F.deep ? 0 : 0.03;   // the navigator's notch is cut square; the rest are worn open
      loft([fl(P(u0, u1, ys - 0.03, t * 0.98, 0)), fl(P(u0 + cut, u1 - 0.02, ys + m * 0.55, t * 0.84, F.spread * 0.4)), fl(P(u0 + cut * 1.8, u1 - (F.deep ? 0.03 : 0.07 + 0.05 * (sd > 0)), top, t * (F.deep ? 0.8 : 0.66), F.spread))], [tone(ys), tone(ys + 0.2), t1.clone().copy(tone(top)).lerp(new THREE.Color(COLR.bird), 0.55)]);
    }
    if (F.deep) { const [ys, , t] = shoulder, a = (u, v) => at(u + sway * ys, y0 + ys + 0.006, v); const k = shade('#e8dfca', 1); tri(a(-F.gap, -t), a(-F.gap, t), a(F.gap, t), k); tri(a(-F.gap, -t), a(F.gap, t), a(F.gap, -t), k); }   // rubbed pale by three summers of sighting
    yield;
    // ---- what is cut: a dark groove, and a pale lip along its lower edge that catches the light
    /** A point on the slab's face (side sd of the sight line: -1 the reader's side, 1 the far side), u to the right as you look at it. */
    const onFace = (u, y, sd, e = 0.004) => { const [, t] = rowAt(y); return at(sd * u + sway * y, y0 + y, sd * (t + e)); };
    const groove = (ua, ya, ub, yb, w, sd, lip = true) => {
      const l = Math.hypot(ub - ua, yb - ya) || 1, tx = (ub - ua) / l, ty = (yb - ya) / l; let nx = -ty, ny = tx; if (ny < 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }   // n points up
      const strip = (o0, o1, e, k) => { const p = (u, y, o) => onFace(u + nx * o, y + ny * o, sd, e), A = p(ua - tx * w * 0.35, ya - ty * w * 0.35, o0), B = p(ub + tx * w * 0.35, yb + ty * w * 0.35, o0), D = p(ub + tx * w * 0.35, yb + ty * w * 0.35, o1), E = p(ua - tx * w * 0.35, ya - ty * w * 0.35, o1), s = (tx * ny - ty * nx) > 0; if (s) { tri(A, B, D, k); tri(A, D, E, k); } else { tri(A, D, B, k); tri(A, E, D, k); } };
      strip(-w / 2, w / 2, 0.005, c.set(COLR.cut).clone()); if (lip) strip(-w * 0.95, -w / 2, 0.0045, c.set(COLR.lip).clone());
    };
    const disc = (u, y, r, sd, hex, e, n = 6) => { const k = new THREE.Color(hex), O = onFace(u, y, sd, e); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2; tri(O, onFace(u + Math.cos(a) * r, y + Math.sin(a) * r, sd, e), onFace(u + Math.cos(b) * r, y + Math.sin(b) * r, sd, e), k); } };
    const knot = (sd, y, s, w) => { for (const [a, b, d, e] of KNOT) groove(a * s, y + b * s, d * s, y + e * s, w, sd); };
    if (S.id === 'pass') for (const sd of [-1, 1]) {   // a boat with eyes: a deep hull with a tall stem, her strakes, and two almond eyes at the bow
      const K = [[-0.55, 1.33], [-0.47, 0.98], [-0.32, 0.74], [0.24, 0.7], [0.42, 0.9], [0.48, 1.16], [0.54, 1.48]], T = [[-0.55, 1.33], [-0.4, 1.16], [0.34, 1.16], [0.54, 1.48]];
      for (const L of [K, T]) for (let i = 0; i + 1 < L.length; i++) groove(...L[i], ...L[i + 1], 0.045, sd);
      groove(-0.44, 1.02, 0.0, 1.0, 0.022, sd, false); groove(-0.38, 0.87, 0.3, 0.84, 0.022, sd, false);
      for (const u of [0.12, 0.3]) { const y = 1.02; for (const k of [1, -1]) { groove(u - 0.075, y, u, y + 0.045 * k, 0.018, sd, false); groove(u, y + 0.045 * k, u + 0.075, y, 0.018, sd, false); } disc(u, y, 0.024, sd, COLR.cut, 0.006, 5); }
    }
    if (S.id === 'count') for (const sd of [-1, 1]) for (let r = 0; r < (sd < 0 ? 5 : 2); r++) { const n = 9 - (r === 4 ? 4 : 0); for (let i = 0; i < n; i++) { const u = -0.36 + i * 0.085 + (rnd() - 0.5) * 0.015, y = 1.6 - r * 0.21, k = (rnd() - 0.5) * 0.02; groove(u + k, y, u - k, y - 0.12 - rnd() * 0.02, 0.022, sd, false); } }   // rows of short strokes, the last not full
    if (S.id === 'knot') for (const sd of [-1, 1]) knot(sd, 1.2, 1.35, 0.055);
    if (S.id === 'home') knot(1, 1.14, 1.5, 0.06);   // on the seaward face alone
    yield;
    // lichen: thin crusts low on the faces and up one side, clear of the cutting
    for (let k = 0; k < 6; k++) { const sd = k % 2 ? 1 : -1, bare = (S.id === 'home' && sd < 0) || F.broken || F.deep, y = bare ? 0.3 + rnd() * (F.rows[F.rows.length - 1][0] - 0.4) : 0.12 + rnd() * 0.3, w = rowAt(y)[0] * 0.8, u = (rnd() * 2 - 1) * (w - 0.12); disc(u, y, 0.06 + rnd() * 0.06, sd, pick(COLR.lichen), 0.003, 5); }
    yield;
    // the stones that wedge its foot
    for (const [u, v] of [[-0.42, -0.38], [0.36, -0.4], [0.4, 0.38], [-0.3, 0.4]]) block(at(u, 0, v)[0], S.foot - 0.05, at(u, 0, v)[2], 0.26 + rnd() * 0.1, 0.17 + rnd() * 0.06, 0.18, S.face + (rnd() - 0.5) * 0.5, pick(COLR.rock), 4, 0.3);
    yield;
    // ---- the gifts at its foot, on the reader's side
    const Y = S.foot, spot = (u, v) => at(u, Y, v);
    const cone = (p, dir, len, r0, r1, n, hex, hex2 = hex, lift = 0) => { const dx = Math.sin(dir), dz = Math.cos(dir), rr = Math.max(r0, r1), ring = (k, r) => { const a = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; a.push([p[0] + dx * len * k + dz * Math.cos(t) * r, p[1] + rr * 0.9 + lift * k + Math.sin(t) * r, p[2] + dz * len * k - dx * Math.cos(t) * r]); } return a; }; loft([ring(0, r0), ring(0.35, r1), ring(1, 0.012)], [new THREE.Color(hex2), new THREE.Color(hex), shade(hex, 0.92)], false); { const A = ring(0, r0), k = new THREE.Color(hex2); for (let i = 1; i + 1 < n; i++) tri(A[0], A[i + 1], A[i], k); } };
    const conch = (u, v, s, dir) => { const p = spot(u, v); cone(p, dir, 0.36 * s, 0.05 * s, 0.13 * s, 6, COLR.shell, COLR.shellIn); cone([p[0] + Math.sin(dir) * 0.1 * s, p[1], p[2] + Math.cos(dir) * 0.1 * s], dir + Math.PI, 0.2 * s, 0.12 * s, 0.1 * s, 5, '#f0d8be'); };
    const clam = (u, v, s, dir) => { const p = spot(u, v), n = 7, O = [p[0] - Math.sin(dir) * s * 0.4, p[1] + 0.02, p[2] - Math.cos(dir) * s * 0.4], M = [p[0], p[1] + s * 0.34, p[2]]; let L = null; for (let i = 0; i <= n; i++) { const a = dir + (i / n - 0.5) * 3.4, r = s * (0.52 + (i % 2) * 0.07), E = [p[0] + Math.sin(a) * r, p[1] + 0.01, p[2] + Math.cos(a) * r]; if (L) { tri(M, L, E, shade(COLR.shell, 1), shade(i % 2 ? '#e8d5c0' : COLR.shell, 1), shade('#e8d5c0', 0.95)); if (i === 1) tri(O, L, M, shade('#e8d5c0', 0.9)); if (i === n) tri(O, M, E, shade('#e8d5c0', 0.9)); } L = E; } };
    const nut = (u, v, r, hex) => { const p = spot(u, v); block(p[0], p[1] - 0.01, p[2], r * 1.9, r * 1.7, r * 1.7, rnd() * 3, hex, 5, 0.5); };
    const rod = (A, B, r, hex) => { const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], l = Math.hypot(dx, dy, dz) || 1, hx = dz / (Math.hypot(dx, dz) || 1), hz = -dx / (Math.hypot(dx, dz) || 1), wx = dy * hz / l, wy = (dz * hx - dx * hz) / l, wz = -dy * hx / l, k = [shade(hex, 0.9), shade(hex, 1.05)], ring = (P) => [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => [P[0] + (hx * a + wx * b) * r, P[1] + wy * b * r, P[2] + (hz * a + wz * b) * r]); const P = ring(A), Q = ring(B); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(P[i], Q[j], P[j], k[i & 1]); tri(P[i], Q[i], Q[j], k[i & 1]); } };
    /** A flower: four petals round a yellow eye, looking up, or (hang) toward the reader. */
    const flower = (p, r, hex, hang = false) => { const k = new THREE.Color(hex), m = new THREE.Color('#f6d36a'), P = (a, b, o) => (hang ? [p[0] - px * a * r - fx * o * r, p[1] + b * r, p[2] - pz * a * r - fz * o * r] : [p[0] + b * r, p[1] + o * r, p[2] + a * r]), T = P(0, 0, 0.6); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, b = a + Math.PI / 2; tri(T, P(Math.cos(a), Math.sin(a), 0), P(Math.cos(b), Math.sin(b), 0), m, k, k); } };
    if (S.id === 'pass') { conch(-0.36, -0.66, 1.15, S.face + 2.2); conch(0.42, -0.6, 0.8, S.face - 2.0); nut(0.06, -0.76, 0.12, COLR.husk); clam(0.68, 0.08, 0.26, S.face + 1.6); }
    if (S.id === 'count') for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 1.9; const p = at(Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.76); block(p[0], Y - 0.01, p[2], 0.12, 0.08 + rnd() * 0.02, 0.1, rnd() * 3, i === 8 ? '#efe9da' : '#d8cfba', 4, 0.45); }   // a pebble for each count, laid in a row
    if (S.id === 'storm') { rod(spot(-0.74, -0.42), spot(0.52, -0.76).map((v, i) => (i === 1 ? v + 0.1 : v)), 0.07, COLR.wood); rod(spot(-0.1, -0.6), [spot(0.18, -0.86)[0], Y + 0.22, spot(0.18, -0.86)[2]], 0.035, COLR.wood); block(at(0.75, 0, 0.12)[0], Y - 0.02, at(0.75, 0, 0.12)[2], 0.3, 0.22, 0.24, 1.1, F.c, 5, 0.3); clam(-0.5, -0.68, 0.2, S.face + 3); }   // driftwood, and a piece of the old top
    if (S.id === 'navigator') { clam(0, -0.62, 0.36, S.face + Math.PI); conch(-0.55, -0.46, 0.7, S.face + 1.9); nut(0.5, -0.52, 0.09, '#e9e0cc'); nut(0.6, -0.38, 0.07, '#e9e0cc'); }
    if (S.id === 'knot') {   // a rope round its waist, tied on the reader's side, the loose end long over the cap
      for (const y of [0.42, 0.52]) { const [w, t] = rowAt(y), a = ringAt(y - 0.045, w + 0.02, t + 0.025, 0, 0, 0), b = ringAt(y, w + 0.055, t + 0.06, 0, 0, 0), d = ringAt(y + 0.045, w + 0.02, t + 0.025, 0, 0, 0), k = y < 0.5 ? 0.92 : 1; loft([a, b, d], [shade(COLR.ropeD, k), shade(COLR.rope, k), shade(COLR.rope, k * 1.08)], false); }
      const K = at(0.12, y0 + 0.46, -0.36), E1 = at(0.2, Y + 0.12, -0.5), E2 = at(0.1, Y + 0.035, -0.74), E3 = at(-0.34, Y + 0.035, -0.8); block(K[0], K[1] - 0.09, K[2], 0.2, 0.18, 0.14, S.face, COLR.rope, 5, 0.45); rod(K, E1, 0.032, COLR.rope); rod(E1, E2, 0.032, COLR.rope); rod(E2, E3, 0.032, COLR.ropeD); conch(0.58, -0.5, 0.75, S.face - 2.2);
    }
    if (S.id === 'home') {   // a garland hung from horn to horn on the reader's side, leaves and flowers, and a big shell under it
      let L = null; for (let i = 0; i <= 8; i++) { const k = i / 8 * 2 - 1, y = 1.68 - 0.42 * (1 - k * k), p = at(k * 0.55 + sway * y, y0 + y, -(rowAt(Math.min(y, 1.6))[1] + 0.05)); if (L) rod(L, p, 0.03, i % 2 ? COLR.leaf : COLR.leafD); if (i && i < 8) flower([p[0] - fx * 0.03, p[1] - 0.01, p[2] - fz * 0.03], 0.085, COLR.petal[i % 3], true); L = p; }
      clam(-0.1, -0.66, 0.38, S.face + Math.PI + 0.3); conch(0.5, -0.52, 1.0, S.face - 2.1); for (let i = 0; i < 3; i++) { const p = spot(-0.62 + i * 0.12, -0.46 - i * 0.08); flower([p[0], Y + 0.01, p[2]], 0.07, COLR.petal[i]); }
    }
    yield;
    // ---- on the flat: slabs laid round the foot where people stand, and the ring of small posts
    for (let k = 0; k < 7; k++) { const a = S.face + Math.PI + (k - 3) * 0.5 + (rnd() - 0.5) * 0.12, d = 2.05 + (k % 2) * 0.24, x = S.x + Math.sin(a) * d, z = S.z + Math.cos(a) * d, g = gy(x, z, base), n = 5, r0 = [], r1 = [], w = 0.36 + rnd() * 0.1; for (let i = 0; i < n; i++) { const t = -(i + rnd() * 0.5) / n * Math.PI * 2; r0.push([x + Math.cos(t) * w * 1.05, g - 0.14, z + Math.sin(t) * w * 1.05]); r1.push([x + Math.cos(t) * w, g + 0.06, z + Math.sin(t) * w]); } loft([r0, r1], [shade('#cdbf9e', 0.8), shade('#e6d9bc', 0.96 + rnd() * 0.08)]); }
    for (const P of ringOf(S, si)) {
      if (P.sight) yield; const g = gy(P.x, P.z, base), hex = pick(COLR.rock);
      if (P.fell) { block(P.x, g - 0.05, P.z, 0.95, 0.3, 0.36, P.a + 0.5, hex, 5, 0.4); continue; }
      const n = 5, tw0 = rnd() * 3, lx = (rnd() - 0.5) * 0.12, lz = (rnd() - 0.5) * 0.12, RR = [[g - 0.15, 1.25], [0.05, 1.05], [P.h - 0.14, 0.85], [P.h, 0.42]].map(([y, s], i) => { const a = []; for (let j = 0; j < n; j++) { const t = -(j / n) * Math.PI * 2 + tw0, r = P.r * s * (0.9 + h1(j, tw0 + i) * 0.2); a.push([P.x + Math.cos(t) * r + (P.sight ? 0 : lx * i), y, P.z + Math.sin(t) * r + (P.sight ? 0 : lz * i)]); } return a; });
      loft(RR, [shade(hex, 0.75), shade(hex, 0.85), shade(hex, 1), t1.clone().set(hex).lerp(new THREE.Color(COLR.bird), 0.5)]);
    }
  }
  yield;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/**
 * Put the solids { x, z, r } into what world.obstaclesNear answers while this system stands (away from home the region's loaded islands answer
 * it, and the stones are no island's): the property is wrapped and put back by the function returned.
 */
export function addSolids(world, solids) {
  const d = world && Object.getOwnPropertyDescriptor(world, 'obstaclesNear'); if (!d || !d.configurable || !solids.length) return () => {};
  const inner = () => (d.get ? d.get.call(world) : d.value);
  const near = (x, z, r) => { const f = inner(), out = (typeof f === 'function' && f(x, z, r)) || []; for (let i = 0; i < solids.length; i++) { const o = solids[i], dx = o.x - x, dz = o.z - z, rr = r + o.r; if (dx * dx + dz * dz <= rr * rr) out.push(o); } return out; };
  const mine = { configurable: true, enumerable: true, get: () => near, set(f) { if (d.set) d.set.call(world, f); else d.value = f; } };
  Object.defineProperty(world, 'obstaclesNear', mine);
  return () => { const now = Object.getOwnPropertyDescriptor(world, 'obstaclesNear'); if (now && now.get === mine.get) Object.defineProperty(world, 'obstaclesNear', d); else solids.length = 0; };
}

/** The page card: title, what, text and the place in the thread, closed by E, Esc, Enter or a click. */
function makeCard(doc) {
  if (!doc || !doc.createElement || !doc.body) return { show() {}, hide() {}, dispose() {}, open: false };
  const el = doc.createElement('div'); el.className = 'rs-card'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'A reef stone');
  Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '92px', transform: 'translateX(-50%)', width: 'min(460px, calc(100vw - 32px))',
    background: '#e6dfcf', color: '#2f2a22', borderRadius: '6px', padding: '16px 18px 12px', font: '15px/1.5 Georgia, serif', boxShadow: '0 8px 28px rgba(0,0,0,.4)', zIndex: 22, display: 'none' });
  doc.body.appendChild(el);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const card = {
    open: false,
    show(title, what, text, foot) {
      el.innerHTML = `<h3 style="margin:0 0 4px;font:600 13px system-ui,sans-serif;color:#6a5a3e">${esc(title)}</h3><small style="display:block;margin-bottom:6px;font:12px system-ui,sans-serif;color:#7a6a52">${esc(what)}</small><p style="margin:0 0 8px">${esc(text)}</p><small style="display:block;font:12px system-ui,sans-serif;color:#7a6a52">${esc(foot)}</small>`;
      el.style.display = 'block'; card.open = true;
    },
    hide() { el.style.display = 'none'; card.open = false; },
    dispose() { if (el.remove) el.remove(); },
  };
  el.addEventListener && el.addEventListener('pointerdown', (e) => { e.stopPropagation(); card.hide(); });
  return card;
}

/** All of it at once (a load, a teleport, a test). */
export function createStones(ctx = {}) { const g = stonesSteps(ctx); for (;;) { const r = g.next(); if (r.done) return r.value; } }
export function* stonesSteps(ctx = {}) {
  const story = ctx.pkg && ctx.pkg.story, stats = { updates: 0, hidden: false, disposed: false, drawn: false, interactables: 0 };
  if (!story || !Array.isArray(story.stones)) return { stats, thread: null, sites: [], mesh: null, update() {}, hide() {}, dispose() {} };
  const groundAt = ctx.world && typeof ctx.world.groundAt === 'function' ? (x, z) => ctx.world.groundAt(x, z) : () => -0.9;
  const sites = placeStones(story, groundAt);
  const state = ctx.state && ctx.state.g ? ctx.state : null;
  const thread = state ? createThread({ state, story }) : null;
  const doc = typeof document !== 'undefined' ? document : null;
  const card = makeCard(state ? doc : null);
  const undo = [];
  let mesh = null;
  if (ctx.scene && ctx.scene.add) {
    mesh = new THREE.Mesh(yield* stoneGeometry(sites, groundAt), mats().rock); mesh.name = 'coral-stones'; mesh.castShadow = true; mesh.receiveShadow = true;
    ctx.scene.add(mesh); stats.drawn = true;
  }
  if (stats.drawn && ctx.world) undo.push(addSolids(ctx.world, stoneSolids(sites)));   // nobody wades through them
  const toast = (title, line) => { if (ctx.player && ctx.player.say) ctx.player.say(`${title}. ${line}`); };
  function readStone(S) {
    const r = thread.read(S.id); if (!r) return r;
    card.show(S.title, S.what, S.text, `${story.name}: stone ${r.n} of ${r.total}.`);
    if (r.first && r.done) toast('The line of stones', 'Every stone on the rim is read. The last points out to sea, toward home.');
    return r;
  }
  if (thread && typeof ctx.state.addInteractable === 'function') {
    for (const S of sites) {
      const label = () => (thread.isRead(S.id) ? 'E read the ' + S.title.replace(/^The /, '').toLowerCase() + ' again' : 'E read the ' + S.title.replace(/^The /, '').toLowerCase());
      undo.push(ctx.state.addInteractable({ id: `${story.thread}/${S.id}`, region: ctx.pkg.id, x: S.x, z: S.z, r: REACH, get label() { return label(); }, use: () => readStone(S) }));
      stats.interactables++;
    }
  }
  if (thread && ctx.journal && typeof ctx.journal.addPage === 'function') ctx.journal.addPage({ id: story.thread, label: 'Reef stones', count: () => thread.count(), html: () => thread.journalHTML() });
  const onKey = (e) => { if (card.open && (e.code === 'Escape' || e.code === 'Enter')) card.hide(); };
  if (state && typeof addEventListener === 'function') { addEventListener('keydown', onKey, true); undo.push(() => removeEventListener('keydown', onKey, true)); }
  return {
    stats, thread, sites, mesh, card, read: (id) => { const S = sites.find((s) => s.id === id); return S && thread ? readStone(S) : null; },
    update() { if (stats.disposed) return; stats.updates++; },
    hide(on = true) { stats.hidden = !!on; if (mesh) mesh.visible = !on; if (on) card.hide(); },
    dispose() {
      if (stats.disposed) return; stats.disposed = true;
      for (const f of undo.splice(0)) { try { f(); } catch (e) { /* already gone */ } }
      if (mesh) { if (mesh.parent) mesh.parent.remove(mesh); mesh.geometry.dispose(); mesh = null; }
      card.hide(); card.dispose();
    },
  };
}
