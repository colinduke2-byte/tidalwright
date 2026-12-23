// Tidewright: the cairns of Longfjord (Phase 13, task 2.6): places the story thread's cairns (regions/north/story.js) on the fjord's
// shores and reads them. Built as regions/coral/stones.js builds the reef stones (the same thread rules and save keys), from global
// kits only (three, shore.js materials): no home-bound import, and nothing of the coral package's.
//
//   createThread({ state, story }) -> thread        the rules and the save, pure (no three.js, no DOM): node tests walk it
//     thread.read(id) -> { first, n, total, done }  read cairn `id`: saved as state.g.found['<thread>/<id>'] = day, then state.save()
//     thread.isRead(id), count() -> [read, total], order() (the cairns in thread order), nextUnread(), done (every cairn read)
//     thread.pages() -> the journal pages unlocked so far, journalHTML() (the "Cairns" journal page)
//   placeCairns(story, groundAt) -> [{ ...cairn, ground, low, foot, top, sea }]   where each stands: the pile's foot on the ground at its
//                                  middle (above the spring tides), rough blocks built up under its downhill side from the lowest
//                                  ground round it (`low`); the pile to `top`; sea is the bearing of the face stone, out over the water
//   placePaving(discs, groundAt) -> [{ id, x, z, r, top, low }]   the flagstones under a disc whose site has `pave` (the hall's, by the
//                                  door: town.js, task 2.4's file, draws no paving there), drawn in the cairns' mesh
//   cairnSolids(sites) -> [{ x, z, r }]   the piles for someone on foot; addSolids(world, list) -> undo   puts them into
//                                  world.obstaclesNear while the system stands
//   createCairns(ctx) -> { update, hide, dispose, read(id), thread, sites, paves, mesh, card, stats }   the system (systems.js installs it).
//     It reads these keys of the systems ctx (regions/loader.js lists them) and leaves out what is missing: world.groundAt (the
//     footings), pkg (the story), scene (one merged mesh), state (the save, and E through state.addInteractable with region 'north'),
//     journal (journal.addPage) and player (player.say for the line when the thread is done). The page card is a small DOM panel of
//     its own. With no scene or state (a node test) it only places.
import * as THREE from 'three';
import { mats } from '../../shore.js';
import { FJORD } from './layout.js';

export const FOOT_MIN = 1.7;      // m above mean sea: the lowest a footing's top may be (spring tides reach 1.15 m, the wet band 1.6 m)
export const PILE_H = 2.3;        // m: the pile above its footing
export const REACH = 8;           // m: E reads a cairn from this far (a walker at its foot, or a swimmer at the water's edge below it)
const FOOT_R = 1.7;               // m: the footing's half width

/** Where each cairn stands, on ground from groundAt(x, z) (region-local metres). */
export function placeCairns(story, groundAt) {
  return story.cairns.map((c) => {
    let lo = Infinity;
    for (let k = 0; k <= 8; k++) {
      const a = k * Math.PI / 4, r = k === 8 ? 0 : FOOT_R, g = groundAt(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r);
      const h = Number.isFinite(g) ? g : 0; if (h < lo) lo = h;
    }
    const g = groundAt(c.x, c.z), ground = Number.isFinite(g) ? g : 0, foot = Math.max(FOOT_MIN, ground + 0.1);
    const m = FJORD.frame(c.x, c.z), side = m.u >= 0 ? 1 : -1;   // out over the water: across the fjord, toward its middle
    let sea = Math.atan2(-side * FJORD.n.x, -side * FJORD.n.z), gx = 0, gz = 0;
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, h = groundAt(c.x + Math.sin(a) * 2.6, c.z + Math.cos(a) * 2.6); if (Number.isFinite(h)) { gx -= Math.sin(a) * h; gz -= Math.cos(a) * h; } }
    const down = Math.atan2(gx, gz), off = Math.atan2(Math.sin(down - sea), Math.cos(down - sea)); if (Math.hypot(gx, gz) > 1 && Math.abs(off) > 0.5) sea = down;   // on the mouth's headland the ground falls to the open sea, not across the fjord
    return { ...c, ground, low: lo, foot, top: foot + PILE_H, sea };
  });
}

/** The flagstone patches the package's discs lie on (a disc's site.pave { r, lift }): { x, z, r, top, low }. */
export function placePaving(discs, groundAt) {
  return (Array.isArray(discs) ? discs : []).filter((d) => d.site && d.site.pave).map((d) => {
    const S = d.site, g0 = groundAt(S.x, S.z), top = (Number.isFinite(g0) ? g0 : 0) + S.pave.lift;
    let low = top;
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, g = groundAt(S.x + Math.sin(a) * S.pave.r, S.z + Math.cos(a) * S.pave.r); if (Number.isFinite(g)) low = Math.min(low, g); }
    return { id: d.id, x: S.x, z: S.z, r: S.pave.r, top, low };
  });
}

export function createThread({ state, story }) {
  const T = story.thread, order = story.cairns, byId = new Map(order.map((s, i) => [s.id, { s, n: i + 1 }]));
  const found = () => { const g = state.g; if (!g.found || typeof g.found !== 'object') g.found = {}; return g.found; };
  const key = (id) => `${T}/${id}`;
  const isRead = (id) => !!found()[key(id)];
  const count = () => [order.filter((s) => isRead(s.id)).length, order.length];
  const unlocked = (p) => {
    if (!p.needs) return true;
    if (!api.done) return false;
    if (p.needs === 'all') return true;
    const also = p.needs.also; if (!also) return true;
    const f = found(); return also.ids.every((id) => !!f[`${also.thread}/${id}`]);
  };
  const api = {
    order: () => order.slice(),
    isRead, count,
    get done() { return count()[0] === order.length; },
    nextUnread: () => order.find((s) => !isRead(s.id)) || null,
    read(id) {
      const r = byId.get(id); if (!r) { console.error(`Cairns: there is no cairn called "${id}" in the ${T} thread.`); return null; }
      const first = !isRead(id);
      if (first) { found()[key(id)] = state.g.day || 1; if (state.emit) state.emit('change'); if (state.save) state.save(); }
      return { first, n: r.n, total: order.length, done: api.done, cairn: r.s };
    },
    pages: () => (story.pages || []).filter(unlocked),
    journalHTML() {
      const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const [n, N] = count();
      const rows = order.map((s, i) => (isRead(s.id)
        ? `<div class="jr-item"><b>${i + 1}. ${esc(s.title)}</b><br><i>${esc(s.what)}</i><p>${esc(s.text)}</p></div>`
        : `<div class="jr-item"><b>${i + 1}. Not read yet</b></div>`));
      const end = api.pages().map((p) => `<div class="jr-item"><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div>`);
      return `<h3>${esc(story.name)}</h3><p>${n} of ${N} cairns read. They are listed in the order they stand, from the ice to the sea.</p>${rows.join('')}${end.join('')}`;
    },
  };
  return api;
}

// ---- the drawn cairns: one merged mesh in the shore kit's rock material (warmed with the package) -----------------------------
// Made again 22 Dec 2026. Each stands on a terrace laid up from the rock below in courses of fitted stone, its rim set with a ring of small
// kerb stones, open toward the water. The pile on it has its own build (stepped blocks at the quarry, a hive of flat slabs, a slim spire, a broad
// low one with an old hearth by it, a drum with a cone on it at the mouth), all with a long sight stone across the top toward the next cairn, and
// a big carved stone in the seaward face: what its line in story.js says is cut there and nothing else. About 1300 triangles each (tests/region/north-story.mjs keeps them under 8000).
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const GREYS = ['#7a7f83', '#6a7075', '#646a6e', '#83877f', '#747972', '#8d908b'];
const TERRACE_R = 1.95;           // m: the terrace's rim
const TINT = { heart: '#4c5154', cut: '#2f3335', lip: '#b9bcb4', face: '#92968f', sight: '#8b8f8a', lichen: ['#b98f3e', '#9aa07a', '#c2c0ae'], quartz: '#e6e6e0', wood: '#857762', char: '#2b2826', rope: '#8c7350', bone: '#d9d3c3' };
// each pile: its courses from the foot up [radius, height, stones], how deep and long the stones are, how true they are laid, and its rock
const PILES = {
  quarry: { courses: [[1.12, 0.62, 6], [0.86, 0.56, 5], [0.6, 0.5, 4]], deep: 0.5, wide: 1.05, rough: 0.35, square: true },
  raft: { courses: [[1.02, 0.3, 7], [1.05, 0.28, 7], [0.98, 0.28, 7], [0.84, 0.27, 6], [0.66, 0.27, 5], [0.46, 0.28, 4]], deep: 0.42, wide: 1.0, rough: 0.7 },
  sky: { courses: [[0.98, 0.44, 7], [0.76, 0.42, 6], [0.58, 0.42, 5], [0.45, 0.4, 4]], deep: 0.4, wide: 1.0, rough: 1 },
  cold: { courses: [[1.24, 0.5, 8], [1.02, 0.44, 7], [0.76, 0.4, 5], [0.5, 0.36, 4]], deep: 0.5, wide: 0.98, rough: 1.2 },
  last: { courses: [[1.14, 0.4, 8], [1.12, 0.4, 7], [1.06, 0.4, 7], [0.66, 0.48, 5]], deep: 0.46, wide: 1.0, rough: 0.6 },
};
// what is cut in each face stone: grooves [u, v, u, v, width?] on a face 1 wide and 1 high (v up from its foot), and pits [u, v, r]
const wave = (y) => [-0.36, -0.24, -0.12, 0, 0.12, 0.24].map((u, i) => [u, y + (i % 2 ? 0.045 : -0.02), u + 0.12, y + (i % 2 ? -0.02 : 0.045), 0.035]);
const CUTS = {
  quarry: { lines: [[-0.42, 0.66, -0.34, 0.5], [-0.34, 0.5, -0.12, 0.5], [-0.12, 0.5, -0.04, 0.64], [-0.42, 0.66, -0.04, 0.64, 0.03], [-0.05, 0.6, 0.12, 0.42, 0.022], [0.12, 0.5, 0.44, 0.5], [0.44, 0.5, 0.44, 0.34], [0.44, 0.34, 0.12, 0.34], [0.12, 0.34, 0.12, 0.5]], pits: [] },   // a boat towing a long block
  raft: { lines: [[-0.44, 0.7, 0.44, 0.7, 0.05], [-0.44, 0.62, -0.38, 0.4], [-0.38, 0.4, -0.26, 0.4], [-0.26, 0.4, -0.2, 0.62], [0.2, 0.62, 0.26, 0.4], [0.26, 0.4, 0.38, 0.4], [0.38, 0.4, 0.44, 0.62], [-0.07, 0.68, -0.07, 0.46, 0.022], [0.07, 0.68, 0.07, 0.46, 0.022], [-0.13, 0.46, 0.13, 0.46], [0.13, 0.46, 0.13, 0.24], [0.13, 0.24, -0.13, 0.24], [-0.13, 0.24, -0.13, 0.46]], pits: [] },   // two boats and a block slung between them
  sky: { lines: [...wave(0.78), ...wave(0.64), ...wave(0.5)], pits: [[-0.34, 0.27, 0.035], [-0.17, 0.27, 0.035], [0, 0.27, 0.05], [0.17, 0.27, 0.035], [0.34, 0.27, 0.035]] },   // wavy lines over a row of stars
  cold: { lines: [[-0.12, 0.16, 0.12, 0.16, 0.06], [-0.1, 0.22, -0.09, 0.38], [-0.09, 0.38, 0, 0.64], [0, 0.64, 0.09, 0.38], [0.09, 0.38, 0.1, 0.22], [-0.03, 0.24, 0, 0.42, 0.03], [0, 0.42, 0.03, 0.24, 0.03], ...[-1, 1].flatMap((k) => [[k * 0.31, 0.62, k * 0.4, 0.44, 0.075], [k * 0.4, 0.44, k * 0.41, 0.2, 0.075], [k * 0.41, 0.2, k * 0.25, 0.36, 0.055], [k * 0.25, 0.36, k * 0.23, 0.14, 0.05], [k * 0.33, 0.55, k * 0.2, 0.46, 0.035]])], pits: [[-0.27, 0.75, 0.075], [0.27, 0.75, 0.075]] },   // a fire, and two people sitting close to it
  last: { lines: [[-0.2, 0.66, 0, 0.86, 0.06], [0, 0.86, 0.2, 0.66, 0.06], [0.2, 0.66, 0.04, 0.5, 0.06], [-0.04, 0.5, -0.2, 0.66, 0.06], [0, 0.52, 0, 0.1, 0.06]], pits: [] },   // the turning knot, as seacaves.js cuts it
};
/** The kerb stones round a terrace: { x, z, a, r, h }, a ring open toward the water (where you stand to read it). */
function kerbOf(S, si, groundAt) {
  const rng = mulberry(77 + si * 13), out = [];
  for (let k = 0; k < 11; k++) { const a = S.sea + (k + 0.5) / 11 * Math.PI * 2; if (k === 0 || k === 10) continue; const x = S.x + Math.sin(a) * (TERRACE_R - 0.16), z = S.z + Math.cos(a) * (TERRACE_R - 0.16), g = groundAt ? groundAt(x, z) : NaN, r = 0.17 + rng() * 0.05, h = 0.16 + rng() * 0.2; if (g > S.foot + 0.3) continue;   // (none on the rock wall the terrace is built against)
    out.push({ x, z, a, r, h }); }
  return out;
}
/** What is solid at the cairns for someone on foot: { x, z, r } (the pile and its terrace's kerb). */
export function cairnSolids(sites) { return sites.map((S) => ({ x: S.x, z: S.z, r: TERRACE_R - 0.15 })); }

const drain = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
export function cairnGeometry(sites, paves = [], groundAt = null) { return drain(cairnGeometrySteps(sites, paves, groundAt)); }
/** A cairn a step (near.js takes a step a frame as she sails in). */
function* cairnGeometrySteps(sites, paves, groundAt) {
  const pos = [], nor = [], col = [];
  const tri = (a, b, d, ca, cb = ca, cd = ca) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    pos.push(...a, ...b, ...d); for (let i = 0; i < 3; i++) nor.push(nx, ny, nz); for (const q of [ca, cb, cd]) col.push(q.r, q.g, q.b);
  };
  /** Rings of points, bottom to top, each anticlockwise seen from above: the sides and the top. cols: a colour per ring. */
  const loft = (rings, cols, top = true) => {
    for (let r = 0; r + 1 < rings.length; r++) { const A = rings[r], B = rings[r + 1], n = A.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(A[i], A[j], B[j], cols[r], cols[r], cols[r + 1]); tri(A[i], B[j], B[i], cols[r], cols[r + 1], cols[r + 1]); } }
    if (top) { const T = rings[rings.length - 1], k = cols[cols.length - 1]; for (let i = 1; i + 1 < T.length; i++) tri(T[0], T[i], T[i + 1], k); }
  };
  const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k), round = (x, y, z, r, n, a0 = 0) => { const R = []; for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; R.push([x + Math.sin(a) * r, y, z + Math.cos(a) * r]); } return R; };   // (sin, cos): anticlockwise from above
  for (let si = 0; si < sites.length; si++) {
    const S = sites[si]; if (si) yield;
    const rng = mulberry(1306 + si * 97), grey = () => GREYS[Math.floor(rng() * GREYS.length)], G = (x, z) => { const g = groundAt ? groundAt(x, z) : S.ground; return Number.isFinite(g) ? g : S.ground; };
    const sx = Math.sin(S.sea), sz = Math.cos(S.sea), P = PILES[S.id] || PILES.sky, at = (u, y, v) => [S.x + sz * u + sx * v, y, S.z - sx * u + sz * v];   // v out to sea, u to the right as you look at the face from the water
    /** A rough stone: w along ry's right, d deep; rough 0..1. soft: its shoulders worn off (18 triangles, or 10 square). */
    const stone = (x, y0, z, w, h, d, ry, hex, { rough = 1, soft = true, tilt = 0 } = {}) => {
      const cs = Math.cos(ry), sn = Math.sin(ry), C4 = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => [a * w / 2 * (1 - rng() * 0.16 * rough), b * d / 2 * (1 - rng() * 0.16 * rough)]), R = [], lean = (rng() - 0.5) * 0.1 * rough;
      for (const [k, s] of soft ? [[0, 0.96], [0.72, 1.02], [1, 0.82]] : [[0, 1], [1, 0.94]]) R.push(C4.map(([a, b]) => { const u = a * s + lean * k * h, v = b * s; return [x + cs * u + sn * v, y0 + k * h + (k ? (rng() - 0.5) * 0.07 * h * rough + tilt * u : 0), z - sn * u + cs * v]; }));
      const k = 0.9 + rng() * 0.2, L = rng() < 0.16 ? new THREE.Color(TINT.lichen[(rng() * 3) | 0]).lerp(new THREE.Color(hex), soft ? 0.45 : 0.72) : shade(hex, k * 1.08); loft(R, soft ? [shade(hex, k * 0.78), shade(hex, k), L] : [shade(hex, k * 0.82), L]);
    };
    // ---- the terrace: courses of long stones laid up from the rock, breaking joint, battered a little; the packed heart behind; the floor
    const CH = 0.4, NB = 10; let lo = S.foot; for (let k = 0; k < 24; k++) lo = Math.min(lo, G(S.x + Math.sin(k / 24 * 6.2832) * (TERRACE_R + 0.2), S.z + Math.cos(k / 24 * 6.2832) * (TERRACE_R + 0.2)));
    const nc = Math.min(12, Math.ceil((S.foot - lo + 0.15) / CH));
    for (let c = 0; c < nc; c++) for (let j = 0; j < NB; j++) {
      const y1 = S.foot - 0.05 - c * CH, a = S.sea + (j + (c % 2) * 0.5 + (rng() - 0.5) * 0.14) / NB * Math.PI * 2, d = TERRACE_R - 0.24 + c * 0.05 + (rng() - 0.5) * 0.07, x = S.x + Math.sin(a) * d, z = S.z + Math.cos(a) * d, ox = x + Math.sin(a) * 0.28, oz = z + Math.cos(a) * 0.28, g = Math.min(G(ox, oz), G(ox + Math.cos(a) * 0.5, oz - Math.sin(a) * 0.5), G(ox - Math.cos(a) * 0.5, oz + Math.sin(a) * 0.5));
      if (g > y1 - 0.04) continue; const h = c === nc - 1 || g > y1 - CH ? CH + 0.22 : CH * (0.98 + rng() * 0.06);
      stone(x, y1 - h, z, 1.12 + rng() * 0.18, h, 0.56, a, grey(), { rough: 0.6, soft: c === 0 });
    }
    loft([round(S.x, lo - 0.1, S.z, TERRACE_R - 0.3 + nc * 0.05, 9), round(S.x, S.foot - 0.07, S.z, TERRACE_R - 0.32, 9)], [shade(TINT.heart, 0.9), shade('#7d807a', 1)]);
    for (let k = 0; k < 5; k++) { const a = S.sea + (k - 2) * 0.5, d = 1.48, x = S.x + Math.sin(a) * d, z = S.z + Math.cos(a) * d; if (G(x, z) > S.foot) continue; stone(x, S.foot - 0.12, z, 0.68 + rng() * 0.1, 0.13 + rng() * 0.02, 0.56, a, '#8f928c', { rough: 0.6, soft: false }); }   // the flags where people stand to read it, worn pale
    for (const K of kerbOf(S, si, groundAt)) { const y = Math.max(S.foot - 0.1, G(K.x, K.z) - 0.08); stone(K.x, y, K.z, K.r * 1.9, K.h + 0.12, K.r * 1.5, K.a + (rng() - 0.5) * 0.5, grey(), { rough: 1 }); }
    yield;
    // ---- the pile
    let y = S.foot - 0.04; const H0 = P.courses.reduce((q, [, h]) => q + h, 0), fit = (PILE_H - 0.3) / H0;
    P.courses.forEach(([r, h0, n], ci) => {
      const h = h0 * fit, a0 = P.square ? S.face + (ci % 2) * 0.12 : rng() * 6; loft([round(S.x, y, S.z, r * 0.72, 6, a0), round(S.x, y + h, S.z, r * 0.62, 6, a0)], [shade(TINT.heart, 0.8), shade(TINT.heart, 1)]);
      for (let j = 0; j < n; j++) {
        const a = a0 + (j + (ci % 2) * 0.5 + (rng() - 0.5) * 0.2 * P.rough) / n * Math.PI * 2, d = r - P.deep * 0.45 + (rng() - 0.5) * 0.07 * P.rough, w = 2 * Math.PI * (r - P.deep * 0.25) / n * P.wide;
        stone(S.x + Math.sin(a) * d, y, S.z + Math.cos(a) * d, w, h * (0.99 + rng() * 0.09 * P.rough), P.deep, a + (rng() - 0.5) * 0.22 * P.rough, grey(), { rough: P.rough * 0.9, tilt: (rng() - 0.5) * 0.12 * P.rough });
      }
      y += h;
    });
    // ---- the sight stone: a long six-sided stone across the top along the line to the next cairn, tapering to its far end, which is raised a little
    stone(S.x, y - 0.03, S.z, 0.66, 0.13, 0.62, S.face + 0.5, '#777c7b', { rough: 0.5 });
    { const fx = Math.sin(S.face), fz = Math.cos(S.face), sec = (d, w, h, yy) => [[-0.5, 0.1], [-0.28, 0], [0.28, 0], [0.5, 0.1], [0.36, 0.95], [-0.36, 1]].map(([u, v]) => [S.x + fx * d + fz * u * w, yy + v * h, S.z + fz * d - fx * u * w]);
      const Q = [sec(-1.12, 0.36, 0.26, y + 0.05), sec(-0.2, 0.42, 0.31, y + 0.09), sec(0.7, 0.34, 0.27, y + 0.14), sec(1.32, 0.17, 0.15, y + 0.21)], k = [0.86, 1, 1.04, 1.1].map((q) => shade(TINT.sight, q));
      for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { const m = (j + 1) % 6; tri(Q[i][j], Q[i][m], Q[i + 1][m], k[i], k[i], k[i + 1]); tri(Q[i][j], Q[i + 1][m], Q[i + 1][j], k[i], k[i + 1], k[i + 1]); }
      for (let j = 1; j < 5; j++) { tri(Q[0][0], Q[0][j + 1], Q[0][j], k[0]); tri(Q[3][0], Q[3][j], Q[3][j + 1], k[3]); } }
    // ---- the face stone: a big upright slab set into the seaward side, leaning back on the pile, its face dressed and cut
    const FW = 1.12, FH = 1.16, r0 = P.courses[0][0], back = S.id === 'last' || S.id === 'raft' ? 0.04 : 0.17, foot = S.foot - 0.02, fp = (u, v, e) => at(u * FW, foot + v * FH, r0 + 0.27 - v * FH * back + e);
    { const O = [[-0.5, 0], [0.5, 0], [0.53, 0.55], [0.42, 0.93], [0.08, 1.02], [-0.36, 0.96], [-0.52, 0.6]], A = O.map(([u, v]) => fp(u * 1.06, v * 1.03, -0.09)), B = O.map(([u, v]) => fp(u * 0.94, 0.02 + v * 0.95, 0)), Z = O.map(([u, v]) => fp(u, v, -0.5)), kf = shade(TINT.face, 1.02), ke = shade(TINT.face, 0.8);
      for (let i = 0; i < 7; i++) { const j = (i + 1) % 7; tri(Z[i], Z[j], A[j], ke); tri(Z[i], A[j], A[i], ke); tri(A[i], A[j], B[j], ke, ke, kf); tri(A[i], B[j], B[i], ke, kf, kf); } for (let i = 1; i < 6; i++) tri(B[0], B[i], B[i + 1], kf); }
    const cutC = new THREE.Color(TINT.cut), lipC = new THREE.Color(TINT.lip), C = CUTS[S.id] || CUTS.last;
    for (const [ua, va, ub, vb, w = 0.042] of C.lines) {
      const l = Math.hypot(ub - ua, vb - va), tx = (ub - ua) / l, ty = (vb - va) / l; let nx = -ty, ny = tx; if (ny < 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; } const e = w * 0.35, ccw = tx * ny - ty * nx > 0;
      for (const [o0, o1, z, k] of [[-w / 2, w / 2, 0.006, cutC], [-w * 0.95, -w / 2, 0.005, lipC]]) { const p = (u, v, o) => fp(u + nx * o, v + ny * o, z), a = p(ua - tx * e, va - ty * e, o0), b = p(ub + tx * e, vb + ty * e, o0), d = p(ub + tx * e, vb + ty * e, o1), f = p(ua - tx * e, va - ty * e, o1); if (ccw) { tri(a, b, d, k); tri(a, d, f, k); } else { tri(a, d, b, k); tri(a, f, d, k); } }
    }
    for (const [u, v, r] of C.pits) for (const [q, z, k, dv] of [[r * 1.35, 0.005, lipC, -0.012], [r, 0.007, cutC, 0]]) { const O = fp(u, v + dv, z), n = 6; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832; tri(O, fp(u + Math.cos(a) * q, v + dv + Math.sin(a) * q, z), fp(u + Math.cos(b) * q, v + dv + Math.sin(b) * q, z), k); } }
    // ---- what lies by it: its own few things, on the terrace to one side of the reader
    const rod = (A, B, r, hex, hex2 = hex) => { const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], l = Math.hypot(dx, dy, dz) || 1, q = Math.hypot(dx, dz) || 1, hx = dz / q, hz = -dx / q, wx = dy * hz / l, wy = (dz * hx - dx * hz) / l, wz = -dy * hx / l, k = [new THREE.Color(hex), new THREE.Color(hex2)], ring = (T) => [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => [T[0] + (hx * a + wx * b) * r, T[1] + wy * b * r, T[2] + (hz * a + wz * b) * r]), U = ring(A), V = ring(B); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(U[i], V[j], U[j], k[0], k[1], k[0]); tri(U[i], V[i], V[j], k[0], k[1], k[1]); } tri(V[0], V[1], V[2], k[1]); tri(V[0], V[2], V[3], k[1]); };
    const F = S.foot + 0.02, coil = (u, v, r) => { for (let q = 0; q < 2; q++) { const p = at(u, F + q * 0.06, v), R = round(p[0], p[1], p[2], r - q * 0.03, 8); for (let i = 0; i < 8; i++) rod(R[i], R[(i + 1) % 8], 0.035, q ? TINT.rope : '#75603f'); } };
    if (S.id === 'quarry') {   // a long block left half split, the wedge slots along it, and two chips off it
      const p = at(1.28, 0, 0.72); stone(p[0], S.foot - 0.1, p[2], 1.25, 0.42, 0.42, S.sea + 1.25, '#989c98', { rough: 0.15, soft: false });
      for (let i = 0; i < 5; i++) { const t = (i - 2) * 0.22, ry = S.sea + 1.25, x = p[0] + Math.cos(ry) * t, z = p[2] - Math.sin(ry) * t; stone(x, S.foot + 0.27, z, 0.1, 0.065, 0.05, ry, TINT.cut, { rough: 0, soft: false }); }
      for (const [u, v] of [[-1.15, 1.0], [-1.0, 1.25]]) { const q = at(u, 0, v); stone(q[0], F - 0.04, q[2], 0.26, 0.15, 0.2, rng() * 3, '#a3a6a1', { rough: 1.2, soft: false }); }
    } else if (S.id === 'raft') { coil(1.12, 1.02, 0.24); rod(at(-1.1, F + 0.02, 1.25), at(-0.78, F + 1.75, 0.62), 0.035, TINT.wood); { const b = at(-1.1, F, 1.25); stone(b[0], b[1], b[2], 0.17, 0.46, 0.05, S.sea, TINT.wood, { rough: 0.3, soft: false }); } }   // a coil of old rope, and an oar leant on the pile
    else if (S.id === 'sky') { for (let i = 0; i < 8; i++) { const a = -0.95 + i * 0.27, p = at(Math.sin(a) * 1.4, 0, Math.cos(a) * 1.4); if (Math.abs(a) < 0.2) continue; stone(p[0], F, p[2], 0.15 + rng() * 0.05, 0.11, 0.13, rng() * 3, TINT.quartz, { rough: 1.2, soft: false }); } }   // white stones left by those who lay here to watch
    else if (S.id === 'cold') {   // an old hearth: a ring of blackened stones, burnt ends, and dry wood laid by for the next
      const O = [1.2, 0.98]; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832, p = at(O[0] + Math.sin(a) * 0.27, 0, O[1] + Math.cos(a) * 0.27); stone(p[0], F - 0.03, p[2], 0.2, 0.14, 0.15, S.sea - a, '#4a4a48', { rough: 1, soft: false }); }
      for (const a of [0.3, 1.5, 2.6]) rod(at(O[0] - Math.sin(a) * 0.2, F + 0.03, O[1] - Math.cos(a) * 0.2), at(O[0] + Math.sin(a) * 0.14, F + 0.11, O[1] + Math.cos(a) * 0.14), 0.032, TINT.char, '#5a4a3c');
      for (let i = 0; i < 5; i++) rod(at(-1.42 + (i % 3) * 0.1, F + 0.04 + (i > 2) * 0.08, 0.55), at(-1.18 + (i % 3) * 0.1, F + 0.04 + (i > 2) * 0.08, 1.15), 0.045, TINT.wood);
    } else if (S.id === 'last') { rod(at(1.05, F - 0.05, 1.2), at(1.3, F + 0.62, 1.02), 0.075, TINT.bone); rod(at(1.3, F + 0.62, 1.02), at(1.2, F + 1.15, 0.72), 0.055, TINT.bone); coil(-1.1, 1.08, 0.2); { const p = at(-1.1, 0, 1.08); stone(p[0], F, p[2], 0.16, 0.12, 0.13, 1, TINT.quartz, { rough: 1.2 }); } }   // a whale's rib stood in the kerb, a last coil of rope with a white stone in it
  }
  yield;
  // the flagstones a disc lies on (regions/north/discs.js site.pave): flat slabs in a rough ring round a middle one, their tops level
  // at the patch's top, sunk deep enough to meet the ground on its low side
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), bp = box.attributes.position.array, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  const add = (x, y, z, sx, sy, sz, ry, hex) => { m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, ry, 0)), new THREE.Vector3(sx, sy, sz)); const k = new THREE.Color(hex), T = []; for (let i = 0; i < bp.length; i += 3) { v.set(bp[i], bp[i + 1], bp[i + 2]).applyMatrix4(m); T.push([v.x, v.y, v.z]); if (T.length === 3) tri(...T.splice(0), k); } };
  paves.forEach((F, pi) => {
    const rng = mulberry(4411 + pi * 31), top = F.top, deep = top - F.low + 0.15;
    add(F.x, top - deep / 2, F.z, 0.95, deep, 0.85, 0.4, '#8a8c86');
    for (let j = 0; j < 7; j++) {
      const a = j / 7 * Math.PI * 2 + rng() * 0.4, d = 0.95 + rng() * 0.35, w = 0.6 + rng() * 0.3, t = top - (j % 3 === 0 ? 0.015 : 0);
      if (d > F.r) continue;
      add(F.x + Math.sin(a) * d, t - deep / 2, F.z + Math.cos(a) * d, w * 1.15, deep, w, a + rng() * 0.5, j % 2 ? '#7b7e79' : '#90928b');
    }
  });
  box.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/**
 * Put the solids { x, z, r } into what world.obstaclesNear answers while this system stands (away from home the region's loaded islands answer
 * it, and the cairns are no island's): the property is wrapped and put back by the function returned.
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
  const el = doc.createElement('div'); el.className = 'rs-card'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'A cairn');
  Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '92px', transform: 'translateX(-50%)', width: 'min(460px, calc(100vw - 32px))',
    background: '#e2e2dc', color: '#2a2c2c', borderRadius: '6px', padding: '16px 18px 12px', font: '15px/1.5 Georgia, serif', boxShadow: '0 8px 28px rgba(0,0,0,.4)', zIndex: 22, display: 'none' });
  doc.body.appendChild(el);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const card = {
    open: false,
    show(title, what, text, foot) {
      el.innerHTML = `<h3 style="margin:0 0 4px;font:600 13px system-ui,sans-serif;color:#4c5458">${esc(title)}</h3><small style="display:block;margin-bottom:6px;font:12px system-ui,sans-serif;color:#5f676a">${esc(what)}</small><p style="margin:0 0 8px">${esc(text)}</p><small style="display:block;font:12px system-ui,sans-serif;color:#5f676a">${esc(foot)}</small>`;
      el.style.display = 'block'; card.open = true;
    },
    hide() { el.style.display = 'none'; card.open = false; },
    dispose() { if (el.remove) el.remove(); },
  };
  el.addEventListener && el.addEventListener('pointerdown', (e) => { e.stopPropagation(); card.hide(); });
  return card;
}

export function createCairns(ctx = {}) { return drain(cairnSteps(ctx)); }
export function* cairnSteps(ctx = {}) {
  const story = ctx.pkg && ctx.pkg.story, stats = { updates: 0, hidden: false, disposed: false, drawn: false, interactables: 0 };
  if (!story || !Array.isArray(story.cairns)) return { stats, thread: null, sites: [], mesh: null, update() {}, hide() {}, dispose() {} };
  const groundAt = ctx.world && typeof ctx.world.groundAt === 'function' ? (x, z) => ctx.world.groundAt(x, z) : () => 2;
  const sites = placeCairns(story, groundAt); yield;
  const paves = placePaving(ctx.pkg.discs, groundAt);
  const state = ctx.state && ctx.state.g ? ctx.state : null;
  const thread = state ? createThread({ state, story }) : null;
  const doc = typeof document !== 'undefined' ? document : null;
  const card = makeCard(state ? doc : null);
  const undo = [];
  let mesh = null;
  if (ctx.scene && ctx.scene.add) {
    mesh = new THREE.Mesh(yield* cairnGeometrySteps(sites, paves, groundAt), mats().rock); mesh.name = 'north-cairns'; mesh.castShadow = true; mesh.receiveShadow = true;
    ctx.scene.add(mesh); stats.drawn = true;
  }
  if (stats.drawn && ctx.world) undo.push(addSolids(ctx.world, cairnSolids(sites)));   // nobody walks through them
  const toast = (title, line) => { if (ctx.player && ctx.player.say) ctx.player.say(`${title}. ${line}`); };
  function readCairn(S) {
    const r = thread.read(S.id); if (!r) return r;
    card.show(S.title, S.what, S.text, `${story.name}: cairn ${r.n} of ${r.total}.`);
    if (r.first && r.done) toast('The line of cairns', 'Every cairn is read. The last points south over the sea, toward home.');
    return r;
  }
  if (thread && typeof ctx.state.addInteractable === 'function') {
    for (const S of sites) {
      const name = S.title.replace(/^The /, '').toLowerCase();
      const label = () => (thread.isRead(S.id) ? `E read the ${name} again` : `E read the ${name}`);
      undo.push(ctx.state.addInteractable({ id: `${story.thread}/${S.id}`, region: ctx.pkg.id, x: S.x, z: S.z, r: REACH, get label() { return label(); }, use: () => readCairn(S) }));
      stats.interactables++;
    }
  }
  if (thread && ctx.journal && typeof ctx.journal.addPage === 'function') ctx.journal.addPage({ id: story.thread, label: story.label || 'Cairns', count: () => thread.count(), html: () => thread.journalHTML() });
  const onKey = (e) => { if (card.open && (e.code === 'Escape' || e.code === 'Enter')) card.hide(); };
  if (state && typeof addEventListener === 'function') { addEventListener('keydown', onKey, true); undo.push(() => removeEventListener('keydown', onKey, true)); }
  return {
    stats, thread, sites, paves, mesh, card, read: (id) => { const S = sites.find((s) => s.id === id); return S && thread ? readCairn(S) : null; },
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
