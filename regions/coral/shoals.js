// Tidewright: the fish close round a diver on the reefs of the coral chain. Clouds of anthias and chromis over every bommie and along the lip,
// snapper, bannerfish and triggers in schools, tangs and unicornfish grazing, a ring of trevally, cleaning stations with a big fish hanging
// still, and now and then something large going by. sealife.js keeps the wide sea's animals (it puts them out past 60 m, a few of each kind over some 140 m)
// and reef-life.js the named dive sites, 800 m apart: this fills what lies between, with kinds the chain already has (species/farcoral.js and the shared ones).
//   installShoals(ctx) -> { update, hide, dispose, stats }     a region system (systems.js)
//   down a wall: clouds along the lips of the ledges and fish at home under them (ledges.js), large shapes out in the blue
//   shoalPlan(ground, ix, iz, clear) -> the groups of one 24 m cell (pure: the same on every visit and for everyone)
// Every fish's place is worked out from the clock (no neighbour search, nothing kept but how high the ground is under it), so all players see the same
// school. The small ones share two meshes (reef-life.js reefSwarm), the larger have two each (schools.js FishPool). Fewer are drawn with distance.
// Nothing is allocated in a frame.
import { mulberry, sm, TAU } from '../../islands/common.js';
import { SHARED } from '../../shared.js';
import { SEA } from '../../sealevel.js';
import { speciesById } from '../../sealife.js';
import { FishPool } from '../../schools.js';
import { reefSwarm, reefSpear } from '../../reef-life.js';
import { GARDEN, bommies } from './garden.js';
import { LEDGES, ledgesAt } from './ledges.js';

export const SHOALS = { cell: 24, reach: 62, fade: 12, big: 96,   // m: how far the small ones are drawn, over how many they fade, and how far the large
  swarm: 420, near: 20, nearR: 6, poolNear: 13, pools: { unicornfish: 26, bluetang: 26, bigeyetrevally: 44, sweetlips: 10, coraltrout: 6, cleanerwrasse: 18, bumpheadparrot: 14, napoleonwrasse: 3, greyreefshark: 6, blacktipreef: 5, moorishidol: 14, rainbowrunner: 30, manta: 4 } };
// The swarm's kinds (reef-life.js INDO_KINDS, in its order) and how large each is drawn beside its real length, as sealife.js draws its small fish larger (`show`).
const CHROMIS = 0, ANTHIAS = 1, SNAPPER = 2, BANNER = 3, TRIGGER = 4, TANG = 5, SOLDIER = 6;
const SWARM = [{ id: 'greenchromis', L: [0.17, 0.24] }, { id: 'lyretailanthias', L: [0.2, 0.3] }, { id: 'bluestripesnapper', L: [0.34, 0.48] }, { id: 'pennantbanner', L: [0.3, 0.4] }, { id: 'redtoothtrigger', L: [0.36, 0.52] }, { id: 'yellowtang', L: [0.28, 0.36] }, { id: 'soldierfish', L: [0.28, 0.38] }];
// One table of places and moods for all fish: x, y, z in the unit ball, a phase.
const TN = 512, T = new Float32Array(TN * 4); { const r = mulberry(90210); for (let i = 0; i < TN; i++) { let x, y, z; do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1); T.set([x, y, z, r() * TAU], i * 4); } }

/** The groups of one cell: { m: 'cloud' | 'ring' | 'clean', k: a swarm kind or a species id, n, x, y, z (its home), ... }.
 *  cloud: r, h (half height), night 1: out only at night, den 1: at home in its hollow at all hours. ring: R, e (how round), w (rad/s), wide, tall, len (rad it is strung out over), low: how close over the ground it may go, graze. */
export function shoalPlan(ground, ix, iz, clear = null) {
  const out = [], L = SHOALS.cell, r = mulberry((Math.imul(ix, 83492791) ^ Math.imul(iz, 29986577) ^ 0x51f0) >>> 0), cx = (ix + 0.5) * L, cz = (iz + 0.5) * L, g0 = ground(cx, cz);
  if (!Number.isFinite(g0) || g0 > -2.6 || g0 < -92) return out;
  const gx = (ground(cx + 5, cz) - ground(cx - 5, cz)) / 10, gz = (ground(cx, cz + 5) - ground(cx, cz - 5)) / 10, slope = Math.hypot(gx, gz), wall = sm(0.4, 0.9, slope), d = -g0, sl = slope || 1, ox = -gx / sl, oz = -gz / sl;   // (o: out from the face)
  const add = (g) => { g.s = (r() * TN) | 0; g.a = r() * TAU; g.v = r(); g.ix = ix; g.iz = iz; if (g.R) { g.fl = new Float32Array(g.n).fill(NaN); g.ext = g.R * 1.15 + (g.wide || 0) + 1; } else g.ext = (g.r || 1) + 1.5; out.push(g); };
  // over the bommies: a cloud of anthias, chromis above it in the light, soldierfish out of its holes at night
  const C = GARDEN.cell, heads = []; for (let a = 0; a < L / C; a++) for (let b = 0; b < L / C; b++) heads.push(...bommies(ground, ix * (L / C) + a, iz * (L / C) + b, clear));
  heads.sort((a, b) => b.R - a.R);
  for (let i = 0; i < heads.length; i++) {
    const B = heads[i], top = B.y + B.h, room = -0.9 - top, q = r();
    if (q < 0.74) add({ m: 'cloud', k: q < 0.5 || B.y < -20 ? ANTHIAS : CHROMIS, n: Math.round(9 + 8 * B.R + 6 * r()), x: B.x, y: top + Math.min(0.75, room * 0.5), z: B.z, r: B.R + 0.7, h: Math.min(0.75, room * 0.45), y0: top });
    if (i < 2 && B.y > -24 && room > 1.6) add({ m: 'cloud', k: CHROMIS, n: 10 + ((r() * 10) | 0), x: B.x, y: top + Math.min(1.9, room * 0.6), z: B.z, r: B.R + 1.4, h: Math.min(0.8, room * 0.35), y0: top });
    if (r() < 0.45) add({ m: 'cloud', k: SOLDIER, n: 5 + ((r() * 5) | 0), x: B.x, y: B.y + B.h * 0.7, z: B.z, r: B.R + 0.8, h: 0.4, y0: top, night: 1 });
  }
  // down a face: ribbons of anthias standing off it, thickest along the lip
  if (wall > 0.25) for (let i = 0, n = 2 + Math.round((d < 34 ? 4.2 : 3.4) * wall * (0.6 + 0.8 * r())); i < n; i++) {
    const x = (ix + r()) * L, z = (iz + r()) * L, y = ground(x, z); if (y > -4 || y < -82 || clear && clear(x, z)) continue; const off = 2.6 + 1.4 * r(), w = r();
    add({ m: 'cloud', k: w < 0.6 ? ANTHIAS : w < 0.72 ? CHROMIS : w < 0.86 ? BANNER : SNAPPER, n: 20 + ((r() * 18) | 0), x: x + ox * off, y: y + 0.6, z: z + oz * off, r: 2.3 + 1.2 * r(), h: 1.3, y0: y });
  }
  // the ledges of a face: anthias pouring over the lip and hanging under it, soldierfish by day in the dark of a cave, a snapper school under a roof, a trout on the watch
  if (wall > 0.25) for (const l of ledgesAt(ground, Math.floor(cx / LEDGES.cell), Math.floor(cz / LEDGES.cell), clear)) {
    if (l.y < -85) continue; const q = r(), off = l.D * 1.15, at = (u, o) => [l.x + l.tx * u * l.w + l.ox * o, l.z + l.tz * u * l.w + l.oz * o];
    if (q < (l.y > -50 ? 0.8 : 0.5)) { const [x, z] = at(-0.4 + 0.8 * r(), off + 0.7); add({ m: 'cloud', k: r() < 0.85 ? ANTHIAS : CHROMIS, n: 24 + ((r() * 18) | 0), x, y: l.y + 0.7, z, r: Math.min(3.8, 1.6 + l.w * 0.25), h: 1.3, y0: l.y }); }
    if (l.cave) { const [x, z] = at(-0.25 + 0.5 * r(), l.D * 0.72), y = l.y - 0.42 * l.H; add({ m: 'cloud', k: SOLDIER, n: 7 + ((r() * 7) | 0), x, y, z, r: Math.min(1.7, l.w * 0.24), h: 0.45, y0: y, den: 1 }); }
    else if (r() < 0.5) { const [x, z] = at(0.2, off + 0.9), y = l.y - 0.4 * l.H; add({ m: 'cloud', k: r() < 0.5 ? SNAPPER : r() < 0.6 ? BANNER : TRIGGER, n: 10 + ((r() * 10) | 0), x, y, z, r: 2, h: 0.7, y0: y }); }
    if (r() < 0.22) { const [x, z] = at(-0.5 + r(), off + 0.9); add({ m: 'cloud', k: l.y > -60 ? 'coraltrout' : 'sweetlips', n: 1, x, y: l.y + 0.7, z, r: 0.5, h: 0.2, y0: l.y }); }
  }
  // the cell's school
  const q = r();
  const ring = (k, n, o) => { const x = cx + (r() - 0.5) * L * 0.6, z = cz + (r() - 0.5) * L * 0.6, y = ground(x, z); if (y > -3 || clear && clear(x, z)) return; add({ m: 'ring', k, n, x: x + ox * (o.off || 0), z: z + oz * (o.off || 0), y: Math.min(-1.6, y + (o.up || 1)), R: o.R, e: 0.6 + 0.4 * r(), w: (r() < 0.5 ? -1 : 1) * o.sp / o.R, wide: o.wide || 1, tall: o.tall || 0.6, len: Math.min(TAU, (o.len || 5) / o.R), low: o.low ?? 0.7, graze: o.graze || 0 }); };
  if (wall > 0.4 || d > 26) {
    if (q < 0.42) ring(TRIGGER, 18 + ((r() * 14) | 0), { R: 5 + 4 * r(), sp: 0.5, up: 3 + 3 * r(), off: 4 + 3 * r(), wide: 2.6, tall: 1.8, len: 16 });
    else if (q < 0.54) ring('bigeyetrevally', 26 + ((r() * 14) | 0), { R: 4 + 2 * r(), sp: 0.9, up: 6 + 3 * r(), off: 8, wide: 1.4, tall: 2.6, len: 99 });
    else if (q < 0.72) ring('unicornfish', 9 + ((r() * 6) | 0), { R: 9, sp: 0.6, up: 3, off: 3, wide: 1.8, tall: 1, len: 9 });
    else if (q < 0.84) ring(BANNER, 9 + ((r() * 8) | 0), { R: 3.5, sp: 0.2, up: 2.4, off: 2, wide: 1, tall: 0.8, len: 5 });
    else if (wall > 0.4) ring(SNAPPER, 14 + ((r() * 12) | 0), { R: 4.5, sp: 0.22, up: 2.6, off: 2.6, wide: 1.1, tall: 0.7, len: 6 });
  } else {
    if (q < 0.24) ring(SNAPPER, 16 + ((r() * 14) | 0), { R: 4 + 2 * r(), sp: 0.24, up: 1.2, wide: 1.1, tall: 0.55, len: 5, low: 0.5 });
    else if (q < 0.42) ring(TANG, 12 + ((r() * 10) | 0), { R: 6 + 3 * r(), sp: 0.34, up: 0.5, wide: 1.4, tall: 0.3, len: 6, low: 0.25, graze: 1 });
    else if (q < 0.56) ring('bluetang', 10 + ((r() * 6) | 0), { R: 7 + 3 * r(), sp: 0.4, up: 0.5, wide: 1.5, tall: 0.35, len: 6, low: 0.3, graze: 1 });
    else if (q < 0.68) ring(BANNER, 8 + ((r() * 8) | 0), { R: 3.4, sp: 0.2, up: 1.6, wide: 0.9, tall: 0.6, len: 4 });
    else if (q < 0.76 && d > 7) ring('rainbowrunner', 12 + ((r() * 8) | 0), { R: 15, sp: 1.6, up: d * 0.55, wide: 1.6, tall: 0.8, len: 12, low: 1.5 });
    if (r() < 0.3) ring('moorishidol', 2 + ((r() * 3) | 0), { R: 4 + 3 * r(), sp: 0.3, up: 0.9, wide: 0.5, tall: 0.25, len: 1.4, low: 0.5 });
  }
  // every other cell or so with a bommie: a cleaning station, a big fish hanging nose up over the coral while the wrasse work it over, another waiting
  if (heads.length && ((ix * 3 + iz * 5) & 3) === 0 && heads[0].y + heads[0].h < -3.4) { const B = heads[0]; add({ m: 'clean', k: B.y < -14 && r() < 0.5 ? 'coraltrout' : 'sweetlips', n: 2, x: B.x, y: B.y + B.h + 0.85, z: B.z, r: B.R + 1.6, y0: B.y + B.h }); }
  // one cell in five: something large going by on a wide round
  if (((ix * 7 + iz * 11) % 5 + 5) % 5 === 0) {
    const w = r(), o = { R: 20 + 8 * r(), sp: 1.1, wide: 2.5, tall: 0.8, low: 1.6 };
    if (d < 7) ring('blacktipreef', 1 + ((r() * 2) | 0), { ...o, R: 13, up: 1.2, low: 0.8, len: 3 });
    else if (wall > 0.3 || d > 30) ring(w < 0.7 ? 'greyreefshark' : 'napoleonwrasse', w < 0.7 ? 1 + ((r() * 2.4) | 0) : 1, { ...o, up: 5, off: 6, len: 12, sp: w < 0.7 ? 1.2 : 0.7 });
    else if (w < 0.4) ring('bumpheadparrot', 5 + ((r() * 3) | 0), { ...o, R: 14, sp: 0.55, up: 1, low: 0.9, wide: 1.6, len: 5, graze: 1 });
    else if (w < 0.7) ring('napoleonwrasse', 1, { ...o, R: 15, sp: 0.6, up: 2, len: 1 });
    else ring('greyreefshark', 1 + ((r() * 2) | 0), { ...o, up: 3, len: 10 });
  }
  // off a wall, three cells in five: something large passing in the open water, out where it stands dark against the blue
  const m5 = ((ix * 7 + iz * 11) % 5 + 5) % 5; if (wall > 0.4 && d > 18 && m5 === 4) ring('bigeyetrevally', 22 + ((r() * 14) | 0), { R: 6 + 3 * r(), sp: 1, up: 8 + 5 * r(), off: 17, wide: 1.6, tall: 2.2, len: 99, low: 3 });
  if (wall > 0.4 && d > 18 && (m5 === 2 || m5 === 3)) { const w = r(); if (m5 === 2) ring(w < 0.75 ? 'manta' : 'greyreefshark', w < 0.75 ? 1 : 2 + ((r() * 2) | 0), { R: 15 + 5 * r(), sp: w < 0.75 ? 0.8 : 1.1, up: 7 + 6 * r(), off: 15, wide: 2.5, tall: 1.2, len: 3, low: 2.5 }); else ring('greyreefshark', 1, { R: 13, sp: 1.2, up: 5, off: 12, wide: 2.5, tall: 1, len: 1, low: 2 }); }
  return out;
}

export function installShoals(ctx = {}) {
  const { scene = null, camera = null, world = null, player = null, clear = null } = ctx, stats = { on: false, cells: 0, groups: 0, fish: 0, tris: 0, planMs: 0 };
  if (!scene || !camera || !camera.getWorldDirection || !world || typeof world.groundAt !== 'function') return { update() {}, hide() {}, dispose() {}, stats };
  const ground = (x, z) => world.groundAt(x, z), L = SHOALS.cell, cells = new Map(), list = [], pools = {}, F = { x: 0, y: 0, z: 0 }, D = { x: 0, y: -999, z: 0, sp: 0, on: false }, f = camera.position.clone();
  let swarm = null, hidden = false, frame = 0, lx = NaN, lz = NaN, pend = false, clock = 0;
  // what was drawn this frame, for the spear: place, heading, which group and fish
  const RN = 1000, RP = new Float32Array(RN * 4), RG = new Array(RN).fill(null), RI = new Uint16Array(RN); let rn = 0; const taken = new Map(), hits = new Map();
  const keyOf = (g, i) => ((g.ix & 0xfff) * 4096 + (g.iz & 0xfff)) * 65536 + g.no * 256 + i;
  const lenOf = (g, v) => { if (typeof g.k === 'number') { const l = SWARM[g.k].L; return l[0] + (l[1] - l[0]) * v; } const sp = speciesById(g.k); return sp ? sp.length * (0.82 + 0.3 * v) : 1; };
  function spearNear(x, y, z, r, out) {
    if (hidden || !stats.on) return; const r2 = r * r;
    for (let i = 0; i < rn; i++) { const o = i * 4, dx = RP[o] - x, dy = RP[o + 1] - y, dz = RP[o + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > r2) continue;
      const g = RG[i], sp = reefSpear.speciesOf(typeof g.k === 'number' ? SWARM[g.k].id : g.k); if (!sp) continue; const key = keyOf(g, RI[i]); let h = hits.get(key);
      if (!h) { if (hits.size > 400) hits.clear(); hits.set(key, h = reefSpear.hit(sp, lenOf(g, T[((g.s + RI[i]) % TN) * 4 + 3] / TAU), () => taken.set(key, clock + 420))); }
      const w = g.R ? g.w * g.R : 0; reefSpear.put(h, RP[o], RP[o + 1], RP[o + 2], Math.sin(RP[o + 3]) * Math.abs(w), 0, Math.cos(RP[o + 3]) * Math.abs(w), RP[o + 3], d2, out); }
  }
  reefSpear.speared.add(spearNear);
  /** A pool made the first time its kind is about (its program is every fish's; its shape is built then). */
  const poolOf = (id) => { if (pools[id] !== undefined) return pools[id]; const sp = speciesById(id); return (pools[id] = sp ? new FishPool(scene, sp, SHOALS.pools[id] || 8, true) : null); };
  function plan(x, z) {   // one cell a frame, the nearest first; the list of groups is made afresh when it changes
    const n = Math.ceil(SHOALS.big / L), ix = Math.floor(x / L), iz = Math.floor(z / L);
    if (!pend && ix === lx && iz === lz) return; lx = ix; lz = iz; pend = false;
    for (let r = 0; r <= n; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r || Math.hypot(a, b) > n + 0.7) continue; const k = (ix + a) * 100003 + iz + b; if (cells.has(k)) continue;
      const t0 = performance.now(), l = shoalPlan(ground, ix + a, iz + b, clear); l.ix = ix + a; l.iz = iz + b; for (let i = 0; i < l.length; i++) l[i].no = i; cells.set(k, l); stats.planMs = Math.max(stats.planMs, performance.now() - t0); pend = true; r = n + 1; a = n + 1; break; }
    for (const [k, l] of cells) if (Math.abs(l.ix - ix) > n + 1 || Math.abs(l.iz - iz) > n + 1) cells.delete(k);
    list.length = 0; for (const l of cells.values()) for (const g of l) list.push(g); stats.cells = cells.size; stats.groups = list.length;
  }
  /** One fish, pushed out round the diver, into its mesh. */
  function put(g, i, v, x, y, z, yaw, pitch, amp, k, bend = 0) {
    if (taken.size) { const q = keyOf(g, i), u = taken.get(q); if (u) { if (clock < u) return; taken.delete(q); } }
    if (D.on) { const dx = x - D.x, dy = y - D.y, dz = z - D.z, m = g.wide === 2.5 ? 0 : 1, R = m ? 1.5 + 0.5 * Math.min(2, D.sp) : 9, d2 = dx * dx + dy * dy + dz * dz; if (d2 < R * R) { const d = Math.sqrt(d2) || 0.01, q = (R - d) * (1 - 0.35 * d / R) / d; x += dx * q; y += dy * q * 0.7; z += dz * q; if (m) amp *= 1.5; }   // (the great ones give him, and the camera behind him, a wide berth)
    }
    const lid = SEA.y - 0.45; if (y > lid) y = lid;
    const ex = x - F.x, ey = y - F.y, ez = z - F.z, d = Math.sqrt(ex * ex + ey * ey + ez * ez); if (d < 0.5) return;
    if (typeof g.k === 'number') swarm.add(g.k, v, x, y, z, yaw, pitch, lenOf(g, v) * k, d < SHOALS.nearR); else { const P = poolOf(g.k); if (P) P.add(x, y, z, yaw, pitch, lenOf(g, v) / P.sp.length * k, g.k === 'manta' ? v * TAU + clock * 1.9 : v * TAU + clock * 5 * (0.7 + 0.5 * amp), g.k === 'manta' ? 0.8 : 0.1 + 0.12 * amp, d < SHOALS.poolNear && P.a < 9, bend); }
    if (rn < RN && d < 40) { const o = rn * 4; RP[o] = x; RP[o + 1] = y; RP[o + 2] = z; RP[o + 3] = yaw; RG[rn] = g; RI[rn] = i; rn++; }
  }
  function drawGroup(g, t, night, dist, edge) {
    const day = 1 - night, big = typeof g.k === 'string', k = 1 - sm(edge - SHOALS.fade, edge, dist); if (k <= 0.02) return;
    let n = g.n; if (!big || n > 8) n = Math.ceil(n * (1 - 0.78 * sm(10, 40, dist)));   // (a cloud far off needs fewer to be one)
    if (g.m === 'cloud') {
      const out = g.den ? 1 : g.night ? night : g.k === SOLDIER ? night : day; if (out < 0.03) return; const near = D.on ? sm(4.5, 1.5, Math.hypot(g.x - D.x, g.y - D.y, g.z - D.z) - g.r) * Math.min(1, D.sp / 1.6) : 0, tight = (0.35 + 0.65 * out) * (1 - 0.4 * near), cur = 0.6 + 0.9 * Math.sin(t * 0.021 + g.a) + g.a;
      for (let i = 0; i < n; i++) { const o = ((g.s + i) % TN) * 4, ph = T[o + 3], v = ph / TAU, own = Math.min(1, out * 1.6 - v * 0.6); if (own < 0.05) continue;   // (each to its bed at its own time)
        const s = Math.sin(t * 0.55 + ph), c = Math.cos(t * 0.43 + ph * 1.7), dart = Math.max(0, Math.sin(t * 0.31 + ph * 5) - 0.86) * 5, x = g.x + T[o] * g.r * tight + 0.3 * s + dart * 0.4 * c, z = g.z + T[o + 2] * g.r * tight + 0.3 * c + dart * 0.4 * s, y = g.y + T[o + 1] * g.h * tight + 0.12 * Math.sin(t * 0.9 + ph * 1.3) - (1 - own) * (g.y - g.y0) - near * 0.3;
        put(g, i, v, x, y, z, cur + 0.7 * Math.sin(t * 0.3 + ph * 2.3) + dart * 0.6, 0.18 * Math.cos(t * 0.9 + ph * 1.3), 0.6 + dart, k * own); }
    } else if (g.m === 'ring') {
      const sleep = typeof g.k === 'number' || g.graze ? night : 0, k2 = k * (1 - 0.9 * sleep); if (k2 < 0.05) return; const ww = g.w * (1 - 0.5 * night), sg = Math.sign(g.w), lone = g.n < 4;
      for (let i = 0; i < n; i++) { const o = ((g.s + i) % TN) * 4, ph = T[o + 3], v = ph / TAU, a = g.a + ww * t + (lone ? i / g.n * g.len : T[o + 2] * g.len * 0.5) + 0.05 * Math.sin(t * 0.4 + ph), R = g.R + T[o] * g.wide * (1 + 0.12 * Math.sin(t * 0.5 + ph)), sa = Math.sin(a), ca = Math.cos(a), x = g.x + sa * R, z = g.z + ca * R * g.e;
        if (!(g.fl[i] > -1e4)) g.fl[i] = ground(x, z); else if (((frame + i) & 7) === 0) g.fl[i] += (ground(x + ca * sg * 0.6, z - sa * g.e * sg * 0.6) - g.fl[i]) * 0.45;
        const peck = g.graze ? Math.max(0, Math.sin(t * 0.33 + ph * 3) - 0.35) * 1.5 : 0, lo = g.fl[i] + g.low + (g.graze ? 0.3 * (1 + T[o + 1]) : (T[o + 1] + 1) * g.tall * 0.5); let y = g.graze ? lo - peck * 0.22 * g.low : Math.max(lo, g.y + T[o + 1] * g.tall + 0.7 * Math.sin(a * 2 + g.a));
        if (sleep) y += (g.fl[i] + 0.3 - y) * sleep;
        put(g, i, v, x, y, z, Math.atan2(ca * sg, -sa * g.e * sg) + 0.12 * Math.sin(t * 0.8 + ph), -0.55 * peck + 0.08 * Math.sin(t * 0.7 + ph), 0.5 + Math.abs(g.w * g.R) * 0.4, k2, 0.25 * sg); }
    } else {   // the station: the client over the coral, turning slowly, nose up; the next in line a little way off; the wrasse in and out round the first
      if (night > 0.6) return; const L0 = lenOf(g, 0.8), a = g.a + t * 0.05, up = 0.6 + 0.1 * Math.sin(t * 0.4); put(g, 0, 0.8, g.x, g.y + 0.06 * Math.sin(t * 0.7), g.z, a, up, 0.25, k); put(g, 1, 0.35, g.x + Math.sin(g.a) * g.r, g.y + 0.25, g.z + Math.cos(g.a) * g.r, g.a + Math.PI + 0.3 * Math.sin(t * 0.2), 0.1, 0.4, k);
      const P = dist < 40 ? poolOf('cleanerwrasse') : null; if (P) for (let i = 0; i < 4; i++) { const b = t * (0.9 + 0.2 * i) + i * 1.9, q = Math.sin(t * 0.7 + i * 2.1), x = g.x + Math.sin(b) * L0 * 0.3 + Math.sin(a) * q * L0 * 0.4, z = g.z + Math.cos(b) * L0 * 0.3 + Math.cos(a) * q * L0 * 0.4, y = g.y + q * L0 * 0.22 + 0.1 * Math.sin(b * 1.7), dx = x - F.x, dy = y - F.y, dz = z - F.z; P.add(x, y, z, b + Math.PI / 2, 0.3 * Math.cos(b), k, i + clock * 9, 0.22, dx * dx + dy * dy + dz * dz < 40, 0); }
    }
  }
  const byD = (a, b) => a.d - b.d;
  let px = NaN, py = 0, pz = 0, seenT = 0;
  return {
    stats, pools,
    update(dt, t) {
      const p = camera.position, on = !hidden && p.y < SEA.y + 0.2 && !GARDEN.indoors(); if (!on) { if (stats.on) { stats.on = false; rn = 0; if (swarm) { swarm.begin(); swarm.end(); } for (const k in pools) if (pools[k]) { pools[k].begin(); pools[k].end(); } } return; }
      const g0 = ground(p.x, p.z); if (!(g0 < -2)) { if (!stats.on) return; }
      stats.on = true; frame++; clock = Number.isFinite(t) ? t : Number.isFinite(ctx.clock?.t) ? ctx.clock.t : SHARED.time.value; if (!swarm) swarm = reefSwarm(scene, SHOALS.swarm, SHOALS.near);
      F.x = p.x; F.y = p.y; F.z = p.z; plan(p.x, p.z);
      const q = player && player.position, dv = q && (player.mode === 'dive' || player.mode === 'swim'); D.on = !!dv; if (dv) { const h = dt > 0 ? Math.hypot(q.x - px, q.y - py, q.z - pz) / dt : 0; if (px === px && h < 20) D.sp += (h - D.sp) * Math.min(1, (dt || 0) * 4); px = q.x; py = q.y; pz = q.z; D.x = q.x; D.y = q.y; D.z = q.z; }
      if (pend || frame % 24 === 1) { for (let i = 0; i < list.length; i++) { const g = list[i]; g.d = Math.hypot(g.x - p.x, g.y - p.y, g.z - p.z); } list.sort(byD); }   // (the nearest first: when the meshes are full it is the far ones that go without)
      camera.getWorldDirection(f); swarm.begin(); for (const k in pools) if (pools[k]) pools[k].begin(); rn = 0;
      const night = sm(0.35, 0.85, SHARED.night.value); let best = null, bd = 6;
      for (let i = 0; i < list.length; i++) { const g = list[i], dx = g.x - p.x, dy = g.y - p.y, dz = g.z - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), edge = typeof g.k === 'string' ? SHOALS.big : SHOALS.reach; if (d - g.ext > edge) continue;
        const along = dx * f.x + dy * f.y + dz * f.z; if (along < -g.ext || d > g.ext + 2 && along + g.ext * 0.8 < 0.42 * d) continue;   // (the view is some 95 degrees wide)
        drawGroup(g, clock, night, Math.max(0, d - g.ext * 0.4), edge); const e = d - g.ext * 0.6; if (e < bd && !(g.night && night < 0.4)) { bd = e; best = g; } }
      swarm.end(); let fish = swarm.meshes[0].count + swarm.meshes[1].count, tris = swarm.tris; for (const k in pools) if (pools[k]) { pools[k].end(); fish += pools[k].a + pools[k].b; tris += pools[k].tris; } stats.fish = fish; stats.tris = tris;
      seenT -= dt || 0; if (best && D.on && seenT <= 0) { seenT = 1; reefSpear.sighted(typeof best.k === 'number' ? SWARM[best.k].id : best.k, clock); }   // (the journal: he swam up to it and looked)
    },
    hide(v = true) { hidden = !!v; if (hidden) this.update(0, clock); },
    dispose() { reefSpear.speared.delete(spearNear); if (swarm) swarm.dispose(); swarm = null; for (const k in pools) { if (pools[k]) pools[k].dispose(); delete pools[k]; } cells.clear(); list.length = 0; hits.clear(); taken.clear(); stats.on = false; },
  };
}
