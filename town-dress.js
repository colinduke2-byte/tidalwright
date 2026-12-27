// Tidewright: what finishes Gullhaven's buildings, its quay and the harbour side of the quay street. town-kit.js makes the
// houses (walls, openings, roofs) and the bare quay; this file hangs the rest on them, written into the same merged solid mesh:
//   dressHouse   gutters and downpipes with a butt under one, slate-hung and weatherboarded upper walls, corner stones, stone
//                window surrounds, a tarred skirting, loft hatches in the gables, roof ladders, lead ridges, creepers, floats and
//                oars on the walls, an outside stair and a loading stage on the net lofts, the school's vane
//   dressQuay    a hand crane, turns of rope on the bollards, rope fenders, weed, a beam scale, a sack barrow, boxes and barrels,
//                nets on poles, and worn stone steps from the quay's root down to the foreshore
//   dressFront   the water side of the quay street: a boat on trestles, nets and a sail drying, spars on bearers, pots, barrows
//   makeSmoke    the smoke of the chimneys: one Points draw for the whole town, near and far, moved by its shader
// Nothing here moves or resizes a wall, a door or a window. What hangs on a house stays within 0.6 m of its wall, where the
// house's own box (town.js boxes: the wall and 0.25 m, and the walker's own 0.35 m) already stops a walker, so it needs no collider;
// what stands clear of a wall brings its own.
import * as THREE from 'three';
import * as Kit from './town-kit.js';
import { HAZE, SKY_GLSL, HAZE_GLSL } from './horizon.js';
import { SHARED } from './shared.js';
import { craftAt } from './npcboats.js';

const { PAL, ROOFC, lin, hash, vnoise, prop } = Kit;
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const LEAD = lin('#8e979d'), GUTTER = lin('#3b4246'), TARRED = lin('#35312f'), LIME = lin('#e9e4d6'), SHELL = lin('#d8d2c4');
const FLOATS = ['#e8553d', '#f2c14e', '#e9e4d6', '#4d7ea8', '#3f7a5a'].map(lin), NETS = [lin('#5d6b5a'), lin('#6f5f48')], TAN = lin('#9a4f34');
const LEAF = ['#4f7a34', '#5d8a3a', '#3f6429', '#6a8f42'].map(lin);

// ───────────────────────── what each house gets ─────────────────────────
// clad: { faces, from (storey line, m), kind: slate | board, col }. gable: faces whose gable is boarded; hatch: a loft hatch in it.
// butt: a water butt under the front downpipe. surround: stone round the windows that have no shutters. band: a skirting painted along the foot of the walls. creeper: [face, side, kind].
const D = {
  office: { quoins: true, lead: true, surround: true },
  tavern: { butt: true, quoins: true, logs: 0.2, band: TARRED, creeper: ['r', 1, 'rose'], lead: true, ladder: -1, scraper: true, surround: true },
  chandlery: { butt: true, band: lin('#355e45'), floats: ['r'], hatch: ['f'], scraper: true, surround: true },
  loft1: { stair: true, pots: 1, oarsOn: 'l' },
  loft2: { butt: true, stage: true, pots: 1, oarsOn: 'r', floats: ['l'] },
  slipShed: { oarsOn: 'l', hatch: ['f', 'b'], floats: ['b'] },
  cannery: { vents: true, surround: true, band: lin('#6d6a62') },
  icehouse: { quoins: true, gutter: false },
  school: { vane: true, quoins: true, surround: true, dove: 'l', scraper: true },
  museum: { quoins: true, lead: true, surround: true },
  aquarium: { band: lin('#46707f'), gable: ['l', 'r'], gableCol: LIME, surround: true },
  cottage0: { band: TARRED, ladder: 1, floats: ['b'], bench: 1, hatch: ['r'], gable: ['l'], gableCol: lin('#6b6f70') },
  cottage1: { logs: 0.24, butt: true, clad: { faces: 'fbrl', kind: 'slate' }, quoins: 2.6, surround: true },
  cottage2: { quoins: true, surround: true, creeper: ['l', 1, 'ivy'], lead: true },
  cottage3: { gable: ['f', 'b'], gableCol: lin('#7a5b44'), hatch: ['f'], band: lin('#5b6a72'), surround: true },
  cottage4: { butt: true, clad: { faces: 'fbrl', kind: 'board', col: TARRED }, surround: true, bench: 1 },
  cottage5: { butt: true, creeper: ['l', -1, 'rose'], band: lin('#4a5a68'), hatch: ['r', 'l'], surround: true },
  cottage6: { butt: true, quoins: true, surround: true, ladder: 1, floats: ['l'] },
  cottage7: { band: TARRED, gable: ['l', 'r'], gableCol: lin('#8d9890'), creeper: ['b', -1, 'ivy'], surround: true },
  cottage8: { ladder: 1, clad: { faces: 'bl', kind: 'slate' }, quoins: true, surround: true },
  cottage9: { butt: true, band: lin('#6a3d34'), hatch: ['l', 'r'], surround: true, bench: -1 },
  cottage10: { gable: ['f', 'b'], gableCol: ROOFC.slate, hatch: ['f'], quoins: true, surround: true },
  cottage11: { logs: -0.05, butt: true, clad: { faces: 'fbrl', kind: 'board', col: lin('#c9c4b4') }, band: TARRED, surround: true, floats: ['r'] },
};
/** The kit options (town-kit.js buildHouse) this file wants for a house, over the ones it has. */
export const kitOptions = (key) => { const d = D[key]; return d ? { rainPipe: d.gutter === false, quoins: false } : null; };

/** The upper wall of a house hung with slates or boards all round, for the far town (town-kit.js buildFarSteps s.upper): from what height, what colour. */
export const upperWall = (key) => { const c = D[key]?.clad; return c && c.faces.length === 4 ? { y: 2.7, col: c.kind === 'slate' ? mul(ROOFC.slate, 1.05) : c.col } : undefined; };

// ───────────────────────── walls ─────────────────────────
/** The parts of a wall from u0 to u1 between heights va and vb that no opening takes (pad: how far to stay off one). */
function free(ops, u0, u1, va, vb, pad = 0) {
  let S = [[u0, u1]];
  for (const q of ops) {
    if (q.v0 - pad >= vb || q.v1 + pad <= va) continue;
    const N = []; for (const [a, b] of S) { if (q.u0 - pad > a) N.push([a, Math.min(b, q.u0 - pad)]); if (q.u1 + pad < b) N.push([Math.max(a, q.u1 + pad), b]); } S = N.filter(([a, b]) => b - a > 0.05);
  }
  return S;
}
/** One course of slates or a board: leaning out at the foot, in lengths of their own tone. tone(k, x, y) gives the colour. */
function course(P, spans, va, vb, len, out, seed, r, tone, narrow = 0) {
  for (const [a, b] of spans) {
    let u = a, k = 0;
    while (u < b - 0.02) {
      const l = Math.min(b - u, len * (0.7 + 0.6 * hash(r, k + Math.floor(a * 5), seed))), e = b - u - l < 0.2 ? b : u + l, c = tone(hash(k * 3 + r, r, seed), u, va);
      const n0 = narrow && u === a ? narrow : 0, n1 = narrow && e === b ? narrow : 0;   // (in a gable the ends follow the rake)
      P.quad([u, va, out], [e, va, out], [e - n1, vb, 0.026], [u + n0, vb, 0.026], c); u = e; k++;
    }
  }
}
const slateTone = (h, u, v) => mix(mul(h < 0.12 ? mix(ROOFC.slate, PAL.stone, 0.45) : ROOFC.slate, 0.88 + 0.42 * hash(h * 91, 2)), PAL.lichen, 0.22 * vnoise(u * 1.3, v * 1.3, 6));
const boardTone = (col) => (h, u, v) => mix(mul(col, 0.8 + 0.4 * h), PAL.weed, 0.12 * vnoise(u * 0.9, v * 1.7, 4));
/** Hang a wall face (its own frame, W wide) with slates or boards from height v0 up to v1, round its openings; a drip board at the foot. */
function clad(P, W, v0, v1, ops, o, seed) {
  const slate = o.kind === 'slate', n = Math.max(1, Math.round((v1 - v0) / (slate ? 0.3 : 0.24))), dy = (v1 - v0) / n, tone = slate ? slateTone : boardTone(o.col);
  for (let r = 0; r < n; r++) {
    const va = v0 + dy * r, vb = va + dy, lay = (spans, a, b) => course(P, spans, a, b, slate ? 0.75 : 2.6, 0.048, seed, r, tone); lay(free(ops, -W / 2, W / 2, va, vb), va - 0.015, vb);
    for (const q of ops) { if (q.v0 > va + 0.02 && q.v0 < vb) lay([[q.u0, q.u1]], va - 0.015, q.v0); if (q.v1 > va && q.v1 < vb - 0.02) lay([[q.u0, q.u1]], q.v1, vb); }   // cut slates under a sill and over a head
  }
  for (const [a, b] of free(ops, -W / 2 - 0.05, W / 2 + 0.05, v0 - 0.06, v0)) P.box((a + b) / 2, v0 - 0.03, 0.035, b - a, 0.06, 0.09, slate ? LEAD : mul(PAL.trim, 0.85), { skip: '-z' });
}
/** Boards over a gable's triangle (base W wide at height y, rh high). */
function gableBoards(P, W, y, rh, col, seed) {
  const n = Math.max(3, Math.round(rh / 0.24)), dy = rh * 0.93 / n, half = (v) => (W / 2) * (1 - (v - y) / rh);
  for (let r = 0; r < n; r++) { const va = y + dy * r, vb = va + dy; course(P, [[-half(va), half(va)]], va - (r ? 0.012 : 0), vb, 2.4, 0.036, seed, r, boardTone(col), half(va) - half(vb)); }
  P.box(0, y - 0.06, 0.035, W + 0.04, 0.09, 0.08, mul(PAL.trim, 0.85), { skip: '-z' });
}
/** A loft hatch in a gable: boards on strap hinges in a frame, an iron ring to haul on. */
function hatch(P, y, seed) {
  const w = 0.66, h = 0.8, c = [lin('#6e4b3a'), lin('#35506a'), lin('#4e6b4a')][Math.floor(hash(seed, 31) * 3)];
  P.box(0, y + h / 2, 0.03, w + 0.16, h + 0.16, 0.06, PAL.trim, { skip: '-z' });
  for (let i = 0; i < 4; i++) P.box((i - 1.5) * w / 4, y + h / 2, 0.065, w / 4 - 0.015, h, 0.03, mul(c, 0.85 + 0.3 * hash(i, seed, 32)), { skip: '-z' });
  for (const k of [0.2, 0.8]) P.box(-0.06, y + h * k, 0.085, w * 0.8, 0.05, 0.015, PAL.iron, { skip: '-z' });
  P.box(0, y - 0.1, 0.07, w + 0.24, 0.05, 0.16, PAL.stoneL, { skip: '-z' });
}
/** Dressed stone round a window (one without shutters): a jamb each side; on the street front (fine) long stones bonded into it and a keystone. */
function surround(P, q, seed, fine) {
  const h = q.v1 - q.v0, cu = (q.u0 + q.u1) / 2, c = mul(PAL.stoneL, 0.86 + 0.14 * hash(cu, q.v0, seed));
  for (const s of [-1, 1]) {
    const u = s < 0 ? q.u0 : q.u1;
    P.box(u + s * 0.065, (q.v0 + q.v1) / 2, 0.025, 0.13, h, 0.05, c, { skip: '-z-y+y' });
    if (fine) for (const k of [0.16, 0.66]) P.box(u + s * 0.11, q.v0 + h * k, 0.03, 0.22, h * 0.25, 0.056, mul(c, 0.9 + 0.2 * hash(k, u, seed)), { skip: s > 0 ? '-z-y-x' : '-z-y+x' });
  }
  if (fine) P.box(cu, q.v1 + 0.1, 0.04, 0.2, 0.24, 0.09, PAL.stoneL, { skip: '-z-y' });
}
/** Corner stones, long and short by turns, on all four corners up to height top. */
function quoins(P, w, d, top, seed, out = 0.035) {   // out: how proud of the wall
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 12; i++) {
    const y = 0.7 + i * 0.44; if (y > top - 0.2) break;
    const lg = i % 2 === 0, lx = lg ? 0.52 : 0.26, lz = lg ? 0.26 : 0.52, c = mul(PAL.stoneL, 0.82 + 0.24 * hash(i, sx * 2 + sz, seed));
    P.box(sx * (w / 2 + out - lx / 2), y, sz * (d / 2 + out - lz / 2), lx, 0.4, lz, c, { skip: sx > 0 ? '-x-y' : '+x-y' });
  }
}
/** Ivy or a climbing rose over a wall face: a stem and leafy clumps thinning upward, off the openings. s: which half of the wall it grows from. */
function creeper(P, W, H, ops, s, rose, seed) {
  const u0 = s * (W / 2 - 0.35), rise = H * (rose ? 0.86 : 0.94), n = Math.round(rise * 26);
  P.beam([u0, 0, 0.05], [u0 - s * 0.15, rise * 0.5, 0.05], 0.06, PAL.woodD); P.beam([u0 - s * 0.15, rise * 0.5, 0.05], [u0 - s * 0.5, rise * 0.85, 0.05], 0.045, PAL.woodD);
  const over = (u, v, r) => ops.some((q) => u > q.u0 - r && u < q.u1 + r && v > q.v0 - r - 0.05 && v < q.v1 + r + 0.08);   // over a window, its frame or its lintel
  { let ok = true; for (let t = 0; t <= 1; t += 0.1) if (over(u0 - s * (0.1 + (W * 0.3 - 0.1) * t), rise * (0.35 + 0.35 * t), 0.1)) ok = false; if (ok) P.beam([u0 - s * 0.1, rise * 0.35, 0.05], [u0 - s * W * 0.3, rise * 0.7, 0.05], 0.04, PAL.woodD); }
  for (let i = 0; i < n; i++) {
    const a = hash(i, 1, seed), b = hash(i, 2, seed), v = 0.15 + a * rise, reach = W * (0.16 + 0.42 * Math.sin(Math.PI * Math.min(1, a * 0.9 + 0.12))), u = u0 + s * 0.25 - s * Math.pow(b, 1.4) * reach;
    const r = 0.13 + 0.12 * hash(i, 3, seed);
    if (Math.abs(u) > W / 2 - r * 0.6 || v > H - 0.36 || over(u, v, r + 0.14)) continue;
    const c = mul(LEAF[Math.floor(hash(i, 4, seed) * 4)], 0.8 + 0.35 * hash(i, 5, seed)), t = hash(i, 6, seed) * 6.3, out = 0.09 + 0.09 * hash(i, 7, seed), p = (k) => [u + Math.cos(t + k * 1.571) * r, v + Math.sin(t + k * 1.571) * r, 0.025];
    for (let k = 0; k < 4; k++) P.tri(p(k), p(k + 1), [u, v + 0.03, out], k % 2 ? c : mul(c, 0.86));
    if (rose && hash(i, 8, seed) < 0.34) { const z = out + 0.03, f = 0.055, fc = hash(i, 9, seed) < 0.75 ? lin('#e59aa8') : lin('#f4e6e2'); P.quad([u - f, v, z], [u, v - f, z], [u + f, v, z], [u, v + f, z], fc); }
  }
}
/** A string of cork and glass floats and small buoys, slung between two pegs on a wall. */
function floats(P, u0, u1, y, seed) {
  const n = 5, at = (t) => [u0 + (u1 - u0) * t, y - 0.42 * Math.sin(Math.PI * t), 0.1];
  for (const u of [u0, u1]) P.box(u, y, 0.06, 0.05, 0.05, 0.14, PAL.iron, { skip: '-z' });
  for (let i = 0; i < n; i++) P.beam(at(i / n), at((i + 1) / n), 0.022, PAL.rope);
  for (let i = 0; i < n; i++) {
    const [x, yy, z] = at((i + 0.5) / n), c = FLOATS[Math.floor(hash(i, seed, 41) * 5)], r = 0.085 + 0.045 * hash(i, seed, 42), long = i % 3 === 1;
    P.lathe(x, yy - r - (long ? 0.26 : 0.12), z, long ? [[0, 0], [r * 0.75, 0.04], [r * 0.75, 0.26], [0, 0.34]] : [[0, 0], [r, r * 0.7], [r * 0.9, r * 1.4], [0, r * 2]], 6, long ? (x0, y0) => (hash(Math.floor(y0 * 8), i) < 0.5 ? c : LIME) : c);
  }
}
/** A pair of oars and a boathook laid on pegs along a wall. */
function wallOars(P, W, y, seed) {
  const l = Math.min(3.2, W - 0.7);
  for (const s of [-1, 1]) P.box(s * l * 0.28, y - 0.06, 0.1, 0.06, 0.07, 0.2, PAL.woodD, { skip: '-z' });
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, yy = y + 0.02 + i * 0.09, z = 0.09 + i * 0.05, c = mul(PAL.woodL, 0.85 + 0.25 * hash(i, seed, 51));
    P.beam([-s * l / 2, yy, z], [s * (l / 2 - 0.6), yy, z], 0.05, c); P.box(s * (l / 2 - 0.3), yy, z, 0.6, 0.15, 0.03, i ? c : lin('#c9d3cf'), { skip: '-z' });
  }
  P.beam([-l * 0.45, y - 0.36, 0.06], [l * 0.45, y - 0.36, 0.06], 0.035, PAL.woodD); P.box(l * 0.46, y - 0.4, 0.06, 0.05, 0.13, 0.04, PAL.brass);
  for (const s of [-1, 1]) P.box(s * l * 0.3, y - 0.42, 0.07, 0.05, 0.06, 0.14, PAL.iron, { skip: '-z' });
}

// ───────────────────────── roofs and eaves ─────────────────────────
/** Gutters along the eaves and a downpipe at two corners, on the side walls, clear of the street windows; a butt stands under the front one. */
function rainwater(P, f, s, rf, wallH, o) {
  const w = f.w, d = f.d, z = s.ridge === 'z', y = rf.ye - 0.07, zg = rf.ze + 0.05, c = GUTTER, hip = !!s.hip;
  P.push(0, 0, 0, z ? Math.PI / 2 : 0);
  for (const sd of [-1, 1]) P.box(0, y, sd * zg, 2 * rf.ex + (hip ? 0.2 : 0.04), 0.09, 0.11, c);
  if (hip) for (const sx of [-1, 1]) P.box(sx * (rf.ex + 0.05), y, 0, 0.11, 0.09, 2 * zg, c);
  P.pop();
  const left = s.leanTo || o.left, sx = left ? -1 : 1;
  for (const [k, sz] of [[sx, 1], [left ? -1 : -sx, -1]]) {   // (a lean-to or the loft's stair takes the right-hand wall)
    const px = k * (w / 2 + 0.07), pz = sz * (d / 2 - 0.13), top = y - 0.5;
    if (z) P.beam([k * (w / 2 + 0.47), y - 0.03, pz], [px, top, pz], 0.075, c); else P.beam([px, y - 0.03, sz * zg], [px, top, pz], 0.075, c);
    const foot = sz > 0 && o.butt ? 0.95 : 0.12;
    P.box(px, (top + foot) / 2, pz, 0.075, top - foot, 0.075, c, { skip: '-y' });
    P.box(px - k * 0.01, foot + (top - foot) * 0.6, pz, 0.09, 0.045, 0.13, PAL.iron, { skip: '-y' });
    if (sz > 0 && o.butt) {   // the butt on two stones, a lid with a dipper on it
      P.push(k * (w / 2 + 0.34), -0.03, d / 2 - 0.36); P.box(0, 0.06, 0, 0.5, 0.14, 0.42, PAL.stoneD, { skip: '-y' });
      P.lathe(0, 0.12, 0, [[0.23, 0], [0.29, 0.36], [0.24, 0.78], [0.27, 0.78], [0.27, 0.83], [0, 0.84]], 8, (x, y, q) => (Math.abs(y - f.y - 0.25) < 0.02 ? PAL.iron : mul(lin('#6d4f38'), 0.75 + 0.35 * hash(Math.floor((x + q) * 7), 3)))); P.pop();
      P.beam([px, foot + 0.05, pz], [k * (w / 2 + 0.3), 0.93, d / 2 - 0.3], 0.07, c);
    } else P.box(px + k * 0.03, 0.12, pz, 0.13, 0.09, 0.08, c);
  }
}
/** A ladder laid up the back slope of the roof to the ridge, by the chimney, hooked over the ridge. */
function roofLadder(P, rf, x) {
  const p = (t, off) => [-(rf.ze * (1 - t)), rf.ye + (rf.y1 - rf.ye) * t + off], n = Math.max(4, Math.round(Math.hypot(rf.ze, rf.y1 - rf.ye) / 0.36));
  for (const s of [-1, 1]) { const [z0, y0] = p(0.1, 0.13), [z1, y1] = p(1, 0.17); P.beam([x + s * 0.19, y0, z0], [x + s * 0.19, y1, z1], 0.055, PAL.woodL, 0.07); }
  for (let i = 0; i < n; i++) { const [z, y] = p(0.15 + 0.8 * i / (n - 1), 0.16); P.box(x, y, z, 0.38, 0.035, 0.05, mul(PAL.woodL, 0.85), { skip: '-x+x' }); }
}
const leadRidge = (P, s, rf) => { P.box(0, rf.y1 + 0.085, 0, 2 * rf.Lr + 0.14, 0.09, 0.34, LEAD); if (s.hip) for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.beam([sx * rf.Lr, rf.y1 + 0.05, 0], [sx * rf.ex, rf.ye + 0.1, sz * rf.ze], 0.17, LEAD, 0.08); };
/** Louvred ventilators astride the cannery's ridge. */
function ridgeVents(P, rf) {
  for (const x of [-3.2, 0.2]) {
    P.box(x, rf.y1 + 0.18, 0, 1.3, 0.95, 1.0, mul(PAL.woodL, 0.72), { skip: '-y' });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) P.box(x, rf.y1 + 0.2 + i * 0.16, s * 0.52, 1.1, 0.05, 0.07, PAL.woodD, { rx: s * 0.5 });
    const y = rf.y1 + 0.64, h = 0.42, L = 0.82, a = 0.72;
    P.quad([x - L, y, a], [x + L, y, a], [x + L, y + h, 0], [x - L, y + h, 0], mul(ROOFC.slate, 0.95)); P.quad([x + L, y, -a], [x - L, y, -a], [x - L, y + h, 0], [x + L, y + h, 0], mul(ROOFC.slate, 0.88));
    for (const s of [-1, 1]) P.tri([x + s * 0.64, y, s * 0.5], [x + s * 0.64, y, -s * 0.5], [x + s * 0.64, y + h * 0.95, 0], mul(PAL.woodL, 0.6));
  }
}
/** The school's vane, on the staff the turret already has: arms for the four winds and a gilded fish over them. */
function vane(P, rf) {
  const y = rf.y1 - 0.5 + 4.98, g = lin('#d8b04e');
  P.lathe(0, y - 0.05, 0, [[0.03, 0], [0.025, 0.75], [0, 0.8]], 5, PAL.iron); P.lathe(0, y + 0.02, 0, [[0, 0], [0.07, 0.06], [0, 0.13]], 6, g);
  for (const a of [0, Math.PI / 2]) P.box(0, y + 0.2, 0, 0.9, 0.025, 0.025, PAL.iron, { ry: a });
  for (let k = 0; k < 4; k++) P.box(Math.cos(k * 1.5708) * 0.45, y + 0.2, Math.sin(k * 1.5708) * 0.45, 0.09, 0.12, 0.09, PAL.iron);
  P.push(0, y + 0.62, 0, 0.7);
  const F = [[-0.5, 0], [-0.22, 0.14], [0.12, 0.17], [0.36, 0.08], [0.5, 0], [0.36, -0.07], [0.12, -0.14], [-0.22, -0.12]];
  for (const z of [-0.02, 0.02]) for (let k = 0; k < 8; k++) { const a = F[k], b = F[(k + 1) % 8]; P.tri([0, 0, z * 1.5], [a[0], a[1], z], [b[0], b[1], z], g); }
  P.quad([-0.44, 0, 0], [-0.7, -0.18, 0], [-0.62, 0, 0], [-0.7, 0.18, 0], g); P.quad([-0.05, 0.15, 0], [0.12, 0.16, 0], [0.02, 0.28, 0], [-0.12, 0.27, 0], g);
  P.pop();
}
/** A dovecote board high in a gable: six holes and two ledges under a little pent roof. */
function dovecote(P, y) {
  P.box(0, y + 0.3, 0.06, 1.0, 0.62, 0.12, LIME, { skip: '-z' });
  for (let r = 0; r < 2; r++) { P.box(0, y + 0.03 + r * 0.29, 0.15, 1.04, 0.03, 0.16, PAL.woodD, { skip: '-z' }); for (let i = 0; i < 3; i++) P.box(-0.31 + i * 0.31, y + 0.14 + r * 0.29, 0.122, 0.13, 0.17, 0.006, PAL.soot, { skip: '-z' }); }
  P.quad([-0.6, y + 0.58, 0.3], [0.6, y + 0.58, 0.3], [0.6, y + 0.72, 0.0], [-0.6, y + 0.72, 0.0], ROOFC.slate);
  for (const [u, yy] of [[-0.3, 0.05], [0.24, 0.34]]) { P.lathe(u, y + yy, 0.19, [[0, 0], [0.06, 0.04], [0.05, 0.09], [0, 0.13]], 5, lin('#eef0f0'), { sz: 1.5 }); P.lathe(u, y + yy + 0.1, 0.25, [[0, 0], [0.032, 0.03], [0, 0.065]], 4, lin('#e2e6e8')); }
}

/**
 * Close the back of a dormer (town-kit.js dormer). It is as deep as it is tall, so on a low roof it runs on past the ridge, and from the lane
 * and the hill one looked into its open end over a gap: fill the cheeks down to the back slope and wall up the end.
 */
function dormerBack(P, rf, lx, wall) {
  const sl = rf.slope, zf = (rf.ze - 0.42) * 0.38, ysf = rf.y1 - zf * sl, yt = ysf + 1.45, zb = zf - (1.45 / sl + 0.1), hw = 0.625; if (zb > -0.05) return;
  const yb = rf.y1 + zb * sl, y2 = yt + hw * 0.8 - 0.02;
  for (const s of [-1, 1]) P.quad([lx + s * hw, rf.y1 - 0.02, 0.02], [lx + s * hw, yb, zb], [lx + s * hw, yt, zb], [lx + s * hw, yt, zb + 0.12], wall);
  P.quad([lx + hw, yb - 0.03, zb], [lx - hw, yb - 0.03, zb], [lx - hw, yt, zb], [lx + hw, yt, zb], wall); P.tri([lx + hw, yt, zb], [lx - hw, yt, zb], [lx, y2, zb], wall);
  P.push(lx, 0, zb, Math.PI); clad(P, 2 * hw, yb + 0.06, yt, [], { kind: 'slate' }, lx * 7); P.pop();   // hung with slates against the hill's weather
  P.box(lx, yb + 0.02, zb - 0.06, 2 * hw + 0.1, 0.05, 0.16, LEAD, { skip: '+z' });
}
/** Split logs stacked against a wall under a strip of old boards (wall frame, centred on u = 0). */
function logStack(P, seed) {
  const W = 1.9, R = 5, h = 0.19;
  P.box(0, h * R / 2, 0.24, W, h * R, 0.4, mul(PAL.woodD, 0.6), { skip: '-z-y' });
  for (let r = 0; r < R; r++) for (let i = 0; i < 9; i++) { const u = (i - 4 + (r % 2) * 0.35 - 0.17) * 0.205, q = 0.085 + 0.015 * hash(i, r, seed), y = h * (r + 0.5), c = mul(PAL.woodL, 0.75 + 0.5 * hash(i, r, seed + 1)); P.quad([u - q, y - q * 0.9, 0.45], [u + q, y - q * 0.7, 0.45], [u + q * 0.8, y + q, 0.45], [u - q * 0.9, y + q * 0.85, 0.45], c); }
  P.box(0, h * R + 0.05, 0.26, W + 0.16, 0.04, 0.52, mul(PAL.wood, 0.8), { rx: 0.12, skip: '-y' });
}

// ───────────────────────── at the doors, on the lofts ─────────────────────────
function scraper(P, u, z) { for (const s of [-1, 1]) P.box(u + s * 0.12, 0.08, z, 0.03, 0.2, 0.04, PAL.iron, { skip: '-y' }); P.box(u, 0.12, z, 0.24, 0.025, 0.03, PAL.iron, { skip: '-x+x' }); P.box(u, 0, z, 0.36, 0.05, 0.2, PAL.stoneD, { skip: '-y' }); }
function porchBench(P, u, z, seed) {
  const c = mul([PAL.woodL, lin('#5d7f8a'), lin('#7a8a5a')][Math.floor(hash(seed, 61) * 3)], 0.9);
  for (let i = 0; i < 3; i++) P.box(u, 0.42, z + 0.09 + i * 0.12, 1.15, 0.04, 0.105, mul(c, 0.9 + 0.2 * hash(i, seed, 62)));
  for (const s of [-1, 1]) { P.box(u + s * 0.46, 0.19, z + 0.2, 0.07, 0.44, 0.32, mul(c, 0.7)); } P.box(u, 0.72, z + 0.045, 1.15, 0.14, 0.035, c);
}
/** The outside stair of a net loft: up its right-hand wall from the front to a landing with a plank door at the back. Local frame of that wall. */
function loftStair(P, W, seed) {
  const wd = 0.62, y1 = 2.72, u0 = -W / 2 + 0.15, u1 = W / 2 - 1.05, n = 13, c = lin('#6a5743'), post = mul(c, 0.75);   // local u runs from the front (-) to the back (+)
  const du = (u1 - u0) / n, dy = y1 / n;
  for (let i = 0; i < n; i++) P.box(u0 + du * (i + 0.5), dy * (i + 1) - 0.02, 0.05 + wd / 2, Math.abs(du) + 0.05, 0.045, wd, mul(c, 0.85 + 0.3 * hash(i, seed, 71)));
  for (const z of [0.07, wd + 0.05]) P.beam([u0 - 0.1, -0.05, z], [u1, y1 - 0.12, z], 0.05, post, 0.2);
  P.box((u1 + W / 2) / 2 + 0.02, y1, 0.05 + wd / 2, W / 2 - u1 + 0.06, 0.06, wd + 0.04, c);                                                      // the landing
  for (const u of [W / 2 - 0.06, u1]) { P.box(u, y1 / 2 - 0.02, wd, 0.1, y1, 0.1, post); P.box(u, y1 + 0.48, wd + 0.02, 0.06, 0.95, 0.06, post); }
  P.beam([W / 2 - 0.06, 0.9, wd], [u1, 2.1, wd], 0.06, post, 0.08);
  P.beam([u0, dy + 0.9, wd + 0.04], [u1, y1 + 0.9, wd + 0.04], 0.05, c, 0.07); P.beam([u1, y1 + 0.92, wd + 0.03], [W / 2 - 0.03, y1 + 0.92, wd + 0.03], 0.05, c, 0.07); P.beam([W / 2 - 0.03, y1 + 0.92, wd + 0.03], [W / 2 - 0.03, y1 + 0.92, 0], 0.05, c, 0.07);
  for (let i = 0; i < 4; i++) { const k = 1 + i * 3.4, u = u0 + du * k; P.box(u, dy * k + 0.47, wd + 0.04, 0.05, 0.92, 0.05, post); }
  const dc = (u1 + W / 2) / 2 + 0.02;                                                                                                             // the door at its head
  P.box(dc, y1 + 0.95, 0.03, 0.86, 1.86, 0.05, lin('#8a7a62'), { skip: '-z' }); for (let i = 0; i < 4; i++) P.box(dc + (i - 1.5) * 0.18, y1 + 0.92, 0.06, 0.165, 1.74, 0.03, mul(PAL.wood, 0.85 + 0.3 * hash(i, seed, 72)), { skip: '-z' });
  for (const k of [0.4, 1.5]) P.box(dc, y1 + k, 0.08, 0.66, 0.05, 0.015, PAL.iron, { skip: '-z' });
}
/** An iron loading stage under a loft door (front wall frame): planks on brackets, a rail at each end. */
function loftStage(P, seed) {
  const y = 2.94, dp = 0.8, w = 1.7;
  for (let i = 0; i < 5; i++) P.box(0, y, 0.08 + i * dp / 5 + 0.03, w, 0.05, dp / 5 - 0.015, mul(PAL.woodL, 0.7 + 0.3 * hash(i, seed, 75)));
  for (const s of [-1, 1]) {
    P.box(s * (w / 2 - 0.05), y - 0.06, dp / 2 + 0.03, 0.06, 0.08, dp, PAL.iron); P.beam([s * (w / 2 - 0.05), y - 0.32, 0.03], [s * (w / 2 - 0.05), y - 0.08, dp * 0.55], 0.045, PAL.iron);
    P.box(s * (w / 2 - 0.05), y + 0.9, dp / 2 + 0.03, 0.04, 0.04, dp, PAL.iron); for (let i = 0; i < 4; i++) P.box(s * (w / 2 - 0.05), y + 0.46, 0.1 + i * (dp - 0.1) / 3, 0.03, 0.9, 0.03, PAL.iron);
  }
}
/** Lobster pots stacked against a back wall (n across, one row on another), a coil on top. */
function potStack(P, u, z, n, seed) {
  for (let i = 0; i < n; i++) { P.push(u + i * 0.84, 0, z, hash(i, seed) * 0.6); prop.pot(P, i + seed); P.pop(); }
  for (let i = 0; i + 1 < n; i++) { P.push(u + 0.42 + i * 0.84, 0.36, z, 0.4 + i); prop.pot(P, i + seed + 5); P.pop(); }
  P.push(u + 0.42, 0.78, z, 0); P.lathe(0, 0, 0, [[0.2, 0], [0.26, 0.05], [0.2, 0.1], [0.14, 0.05], [0.2, 0]], 7, PAL.rope); P.pop();
}

/**
 * Finish a house that town-kit.js buildHouse has just built. f: its site; sp: { key, s } (town.js houseSpecs); box: what buildHouse
 * returned (box.faces: each wall's place, width and openings; box.rf: the roof). obstacles: circles that block walkers.
 */
export function dressHouse(...a) { const g = dressHouseSteps(...a); while (!g.next().done); }
/** The same a wall at a time, giving way where over() says so (town.js). */
export function* dressHouseSteps(K, f, sp, box, obstacles, over = () => false) {
  const o = D[sp.key]; if (!o) return;
  const { P } = K, s = sp.s, seed = (s.seed ?? 1) + 100, { rf, wallH, faces } = box, w = f.w, d = f.d, z = s.ridge === 'z', two = (s.storeys ?? 1) === 2;
  const gables = s.hip ? [] : z ? ['f', 'b'] : ['l', 'r'];
  P.at(f.x, f.y, f.z, f.ry);
  const on = (k, fn) => { const [px, pz, pr, W, ops] = faces[k]; P.push(px, 0, pz, pr); fn(W, ops); P.pop(); };
  for (const k of 'fbrl') { on(k, (W, ops) => {
    if (o.band) for (const [a, b] of free(ops, -W / 2 - 0.02, W / 2 + 0.02, 0.47, 0.8, k === 'f' ? 0.13 : 0)) P.box((a + b) / 2, 0.63, 0.012, b - a, 0.34, 0.024, (x, y, zz) => mul(o.band, 0.85 + 0.35 * vnoise(x * 1.7, zz * 1.7, seed)), { skip: '-z-y' });
    const cl = o.clad && o.clad.faces.includes(k) ? o.clad : null;
    if (cl) clad(P, W, two ? 2.72 : 1.0, wallH - 0.05, ops, cl, seed + k.charCodeAt(0));
    if (o.surround) for (const q of ops) if (!q.door && !q.shut) surround(P, q, seed, k === 'f');
    if (cl && gables.includes(k)) gableBoards(P, W, wallH, rf.rh, cl.col ?? ROOFC.slate, seed);
    else if (o.gable?.includes(k) && gables.includes(k)) gableBoards(P, W, wallH, rf.rh, o.gableCol, seed);
    if (o.hatch?.includes(k) && gables.includes(k)) hatch(P, wallH + 0.22, seed + k.charCodeAt(0));
    if (o.dove === k) dovecote(P, wallH + 0.3);
    if (o.creeper && o.creeper[0] === k) creeper(P, W, wallH, ops, o.creeper[1], o.creeper[2] === 'rose', seed);
    if (o.oarsOn === k) wallOars(P, W, two ? 2.3 : 2.28, seed);
    if (o.floats?.includes(k)) floats(P, k === 'b' ? 0 : -W * 0.36, k === 'b' ? W * 0.43 : W * 0.36, two ? 2.95 : 2.5, seed + 3);
    if (o.stair && k === 'r') loftStair(P, W, seed);
    if (o.stage && k === 'f') loftStage(P, seed);
  }); if (over()) yield 'house'; }
  if (o.clad) for (const [k, sx, sz] of [['fr', 1, 1], ['fl', -1, 1], ['br', 1, -1], ['bl', -1, -1]]) {   // a corner board where a hung wall ends (corner stones do it on the others)
    if (o.quoins === true || !(o.clad.faces.includes(k[0]) || o.clad.faces.includes(k[1]))) continue;
    P.box(sx * (w / 2 + 0.005), (2.7 + wallH) / 2 - 0.03, sz * (d / 2 + 0.005), 0.13, wallH - 2.76, 0.13, o.clad.kind === 'slate' ? mul(LEAD, 0.75) : mul(o.clad.col, 1.12), { skip: '-y+y' });
  }
  if (s.dormers && !z) for (const lx of s.dormers) dormerBack(P, rf, lx, Kit.wallPaint(s.wall, f.y, seed, {}));
  if (o.logs) { P.push(o.logs * w, 0, -d / 2, Math.PI); logStack(P, seed); P.pop(); }
  if (o.quoins) quoins(P, w, d, o.quoins === true ? wallH : o.quoins, seed, o.clad && o.quoins === true ? 0.066 : 0.035);
  if (o.gutter !== false) rainwater(P, f, s, rf, wallH, { butt: !!o.butt, left: !!o.stair });
  P.push(0, 0, 0, z ? Math.PI / 2 : 0);
  if (o.lead) leadRidge(P, s, rf);
  if (o.ladder) roofLadder(P, rf, o.ladder * (rf.Lr - 1.75));
  if (o.vents) ridgeVents(P, rf);
  if (o.vane) vane(P, rf);
  P.pop();
  const door = s.doorX ?? 0;
  if (o.scraper || sp.key.startsWith('cottage')) scraper(P, door + 0.78, d / 2 + 0.3);
  if (o.bench) porchBench(P, o.bench * (w / 2 - 0.85), d / 2 + 0.02, seed);
  if (o.pots) {
    P.push(0, -0.03, 0); potStack(P, -w / 2 + 0.7, -d / 2 - 0.46, 3, seed); P.pop();
    const cs = Math.cos(f.ry), sn = Math.sin(f.ry); for (let i = 0; i < (3); i++) { const lx = -w / 2 + 0.7 + i * 0.84, lz = -d / 2 - 0.46; obstacles.push({ x: f.x + lx * cs + lz * sn, z: f.z - lx * sn + lz * cs, r: 0.44 }); }
  }
  if (o.stair) { const cs = Math.cos(f.ry), sn = Math.sin(f.ry); for (let i = 0; i < 6; i++) { const lx = w / 2 + 0.4, lz = -d / 2 + 0.3 + i * (d - 0.6) / 5; obstacles.push({ x: f.x + lx * cs + lz * sn, z: f.z - lx * sn + lz * cs, r: 0.32 }); } }
}

// ───────────────────────── the quay ─────────────────────────
/** A hand crane: an iron post in a stone socket, a swinging jib with a stay, a geared crab with its handles, a hook and a sling of boxes. */
function crane(P) {
  P.lathe(0, 0, 0, [[0.36, 0], [0.34, 0.16], [0.2, 0.2], [0.13, 0.26], [0.11, 2.9], [0.15, 2.92], [0.15, 3.02], [0, 3.1]], 8, (x, y, z) => mul(PAL.iron, 0.9 + 0.4 * vnoise(x * 6, z * 6 + y * 2, 3)));
  P.beam([0, 0.85, 0.08], [0, 3.05, 2.05], 0.13, lin('#44576a'), 0.15); P.beam([0, 2.95, 0.05], [0, 3.1, 2.05], 0.035, PAL.iron); P.beam([0, 1.7, 0.1], [0, 1.95, 1.05], 0.07, lin('#44576a'));
  P.push(0, 3.06, 2.08, 0, 0, Math.PI / 2); P.lathe(0, -0.05, 0, [[0, 0], [0.13, 0], [0.1, 0.05], [0.13, 0.1], [0, 0.1]], 6, PAL.iron); P.pop();
  // the crab on the post: drum, a toothed wheel, two crank handles
  P.push(0, 1.05, -0.2, 0, 0, Math.PI / 2); P.lathe(0, -0.22, 0, [[0.05, -0.12], [0.05, 0], [0.13, 0], [0.13, 0.36], [0.27, 0.36], [0.27, 0.41], [0.05, 0.41], [0.05, 0.56]], 6, (x, y, z) => mul(mix(PAL.iron, PAL.rope, 0.3), 0.8 + 0.4 * hash(Math.floor(x * 9), Math.floor(z * 9)))); P.pop();
  for (const s of [-1, 1]) { P.beam([s * 0.34, 1.05, -0.2], [s * 0.34, 1.05 + s * 0.3, -0.3], 0.035, PAL.iron); P.beam([s * 0.34, 1.05 + s * 0.3, -0.3], [s * 0.52, 1.05 + s * 0.3, -0.3], 0.045, PAL.woodL); P.box(s * 0.17, 1.0, -0.1, 0.05, 0.34, 0.3, PAL.iron); }
  P.beam([0, 1.18, -0.2], [0, 3.16, 2.02], 0.022, PAL.rope); P.beam([0, 3.0, 2.2], [0, 1.62, 2.2], 0.022, PAL.rope); P.box(0, 1.58, 2.2, 0.09, 0.16, 0.07, PAL.iron);
}
/** Two or three turns of rope round a bollard at the frame's origin, and the tail lying on the stones. */
function ropeTurns(P, seed) {
  const n = 2 + (hash(seed, 81) < 0.5 ? 1 : 0), prof = []; for (let i = 0; i < n; i++) prof.push([0.155, 0.13 + i * 0.075], [0.205, 0.165 + i * 0.075]); prof.push([0.15, 0.14 + n * 0.075]);
  P.lathe(0, 0, 0, prof, 7, (x, y) => mul(PAL.rope, 0.78 + 0.4 * hash(Math.floor(y * 27), seed)));
}
/** A beam scale on a tripod, a brass dial and a pan with a box of fish in it. */
function tripodScale(P) {
  for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5; P.beam([Math.sin(a) * 0.52, 0, Math.cos(a) * 0.52], [Math.sin(a) * 0.03, 2.0, Math.cos(a) * 0.03], 0.055, mul(PAL.woodL, 0.8 + 0.1 * k)); }
  P.box(0, 1.98, 0, 0.14, 0.08, 0.14, PAL.iron); P.box(0, 1.84, 0, 0.03, 0.2, 0.03, PAL.iron);
  P.push(0, 1.6, -0.03, 0, Math.PI / 2, 0); P.lathe(0, 0, 0, [[0, 0], [0.16, 0], [0.16, 0.07], [0.13, 0.08], [0, 0.08]], 10, PAL.brass); P.pop();
  P.box(0, 1.6, 0.055, 0.2, 0.2, 0.008, lin('#f4efe0')); P.box(0.02, 1.63, 0.062, 0.016, 0.12, 0.006, PAL.iron, { rz: -0.5 });
  for (const [x, z] of [[-0.22, -0.16], [0.22, -0.16], [0, 0.22]]) P.beam([0, 1.43, 0], [x, 0.84, z], 0.014, PAL.iron);
  P.lathe(0, 0.78, 0, [[0, 0], [0.24, 0.01], [0.32, 0.08], [0.3, 0.08], [0, 0.03]], 7, mul(PAL.brass, 0.7));
  P.push(0, 0.84, 0, 0.3); P.box(0, 0.05, 0, 0.36, 0.1, 0.24, lin('#c9d3cf')); for (let i = 0; i < 4; i++) P.box((i - 1.5) * 0.08, 0.115, 0, 0.055, 0.04, 0.21, mul(lin('#9fb0bc'), 0.8 + 0.4 * hash(i, 83)), { ry: 0.15 * (i - 1.5) }); P.pop();
}
/** A sack barrow standing on its toe with boxes on it. */
function sackBarrow(P, seed) {
  for (const s of [-1, 1]) {
    P.beam([s * 0.2, 0.05, 0], [s * 0.24, 1.25, -0.16], 0.05, PAL.woodD); P.beam([s * 0.24, 1.25, -0.16], [s * 0.25, 1.36, -0.32], 0.045, PAL.woodL);
    P.push(s * 0.29, 0.13, -0.08, 0, 0, Math.PI / 2); P.lathe(0, -0.03, 0, [[0, 0], [0.13, 0], [0.13, 0.06], [0, 0.06]], 7, PAL.iron); P.pop();
  }
  for (let i = 0; i < 4; i++) P.box(0, 0.25 + i * 0.27, -0.02 - i * 0.035, 0.42, 0.05, 0.035, PAL.woodD);
  P.box(0, 0.03, 0.14, 0.42, 0.025, 0.28, PAL.iron);
  for (let i = 0; i < 3; i++) { P.push(0, 0.045 + i * 0.22, 0.2 - i * 0.02, (hash(i, seed) - 0.5) * 0.12); prop.fishBox(P, i + seed, i === 2 ? 1 + seed % 2 * 2 : -1); P.pop(); }
}
const stack = (P, n, seed, yaw = 0.16) => { for (let i = 0; i < n; i++) { P.push((hash(i, seed, 84) - 0.5) * 0.06, i * 0.22, 0, (hash(i, seed, 85) - 0.5) * yaw * 2); prop.fishBox(P, i + seed, i === n - 1 ? [3, 0, 1, 1, 0, 3, 0][seed * 3 % 7] : -1); P.pop(); } };
/** Nets (or a tan sail) hung to dry between poles. pts: the poles' feet in the frame, [x, y, z], in a line; top: the rail's height. */
function dryingRail(P, pts, top, kind, seed) {
  const n = pts.length, A = pts[0], B = pts[n - 1], at = (t, y, o = 0) => [A[0] + (B[0] - A[0]) * t + o, y, A[2] + (B[2] - A[2]) * t];
  for (const [x, y, z] of pts) { P.lathe(x, y - 0.3, z, [[0.065, 0], [0.05, top - y + 0.38], [0, top - y + 0.44]], 5, PAL.woodD); }
  P.beam(at(-0.03, top), at(1.03, top), 0.05, PAL.woodL);
  if (kind === 'sail') {   // a lugsail over the rail, bellying a little, with its reef points and an older patch
    const cols = 6, rows = 4, hh = (t) => 1.55 + 0.35 * t, q = (i, r) => { const t = 0.06 + 0.86 * i / cols, v = r / rows; return at(t, top - 0.03 - v * hh(t), (0.06 + 0.14 * Math.sin(Math.PI * v) * (0.6 + 0.4 * Math.sin(i * 1.3)))); };
    for (let i = 0; i < cols; i++) for (let r = 0; r < rows; r++) P.quad(q(i, r + 1), q(i + 1, r + 1), q(i + 1, r), q(i, r), i === 4 && r === 2 ? lin('#c08a5e') : mul(TAN, 0.8 + 0.3 * hash(i, 0, seed) + 0.1 * hash(i, r, seed)));
    for (let i = 0; i < cols; i++) { const p = q(i, 3); P.beam(p, [p[0] + 0.05, p[1] - 0.24, p[2]], 0.02, PAL.rope); }
    return;
  }
  const cols = 8, c = NETS[Math.floor(hash(seed, 86) * 2)], low = (i) => 1.25 + 0.4 * Math.abs(Math.sin(i * 0.9 + seed));
  const q = (i, r) => { const t = 0.03 + 0.94 * i / cols; return at(t, top - 0.02 - low(i) * r / 3, 0.05 + 0.1 * Math.sin(i * 1.7 + r)); };
  for (let i = 0; i < cols; i++) for (let r = 0; r < 3; r++) { if (r === 2 && hash(i, seed, 87) < 0.3) continue; P.quad(q(i, r + 1), q(i + 1, r + 1), q(i + 1, r), q(i, r), mul(c, 0.72 + 0.5 * hash(i, r, seed))); }
  for (let i = 0; i < 7; i++) { const p = at(0.08 + i * 0.14, top + 0.02, 0); P.lathe(p[0], p[1], p[2], [[0, 0], [0.075, 0.05], [0.075, 0.1], [0, 0.15]], 5, FLOATS[i % 2 ? 0 : 1]); }
}

/**
 * The working quay. Q: town.js layout.quay. Lays its things out in the quay's own frame: a metres along it from the root, lat metres
 * across (positive toward the berth). What stands on it keeps to |lat| - r >= 0.8, so a lane 1.6 m wide stays free down the middle, and
 * nothing new stands on the berth side past 11 m. walk: the town's walk surfaces ({x0, x1, z0, z1, y}): the steps add theirs.
 */
export function dressQuay(K, Q, obstacles, walk) { const s = dressQuaySteps(K, Q, obstacles, walk); while (!s.next().done); }
/** The same in parts: it gives way wherever over() says the step's time is up. */
export function* dressQuaySteps(K, Q, obstacles, walk, over = () => false) {
  const { P, H } = K, sa = [-Q.dv[1], Q.dv[0]], bt = Math.sign((Q.moor.x - Q.root.x) * sa[0] + (Q.moor.z - Q.root.z) * sa[1]) || 1, yaw = Math.atan2(Q.dv[0], Q.dv[1]);
  const wx = (a, l) => [Q.root.x + Q.dv[0] * a + sa[0] * bt * l, Q.root.z + Q.dv[1] * a + sa[1] * bt * l];
  const X = (l) => -bt * l;                                                    // local x of a lateral offset in the frame below (local z runs along the quay)
  P.at(Q.root.x, Q.y, Q.root.z, yaw);
  const put = (a, l, r, turn, fn) => { P.push(X(l), 0, a, turn); fn(P); P.pop(); if (r) { const [x, z] = wx(a, l); obstacles.push({ x, z, r }); } };
  const water = (l) => (X(l) > 0 ? Math.PI / 2 : -Math.PI / 2);                // turn local +z to face off that side of the quay
  put(5.7, -1.5, 0.4, water(-1) + 0.45 * Math.sign(X(-1)), (p) => { crane(p); p.push(0, 0.92, 2.2, 0.2); stack(p, 2, 3); for (const s of [-1, 1]) p.beam([s * 0.26, 0.46, 0], [0, 0.64, 0], 0.02, PAL.rope); p.pop(); });
  if (over()) yield 'quay:goods';
  put(11.7, -1.5, 0.5, water(1), (p) => tripodScale(p));
  if (over()) yield 'quay:goods';
  put(14.4, -1.55, 0.4, 0.15, (p) => stack(p, 3, 6));   // (the head of the quay is kept clear: people come and go there)
  if (over()) yield 'quay:goods';
  put(6.5, 1.5, 0.42, water(-1) + 0.3, (p) => sackBarrow(p, 2));
  if (over()) yield 'quay:goods';
  put(10.0, 1.55, 0.42, 0.2, (p) => stack(p, 3, 11)); put(10.75, 1.6, 0, 0.9, (p) => stack(p, 1, 15));
  if (over()) yield 'quay:goods';
  put(24.7, -1.5, 0.4, 0, (p) => prop.barrel(p, 31)); put(25.5, -1.5, 0.4, 0.3, (p) => prop.barrel(p, 34, 0.8)); put(26.4, -1.52, 0.42, 1.4, (p) => stack(p, 3, 19));
  if (over()) yield 'quay:goods';
  // nets on three poles along the edge between the ladder and the next bollard
  dryingRail(P, [20.45, 21.4, 22.35].map((a) => [X(-1.82), 0, a]), 2.2, 'net', 4);
  for (const a of [20.45, 21.0, 21.4, 21.8, 22.35]) { const [x, z] = wx(a, -1.82); obstacles.push({ x, z, r: 0.2 }); }
  if (over()) yield 'quay:goods';
  // turns of rope on most of the bollards, the tail led off along the coping
  for (let a = 3, i = 0; a < Q.len - 0.5; a += 5) for (const l of [-1.68, 1.68]) if (hash(i++, 88) < 0.72) P.push(X(l), 0, a), ropeTurns(P, i), P.beam([0.14, 0.17, 0.1], [0.05 * l, 0.03, 0.75], 0.04, PAL.rope), P.beam([0.05 * l, 0.03, 0.75], [-0.06 * l, 0.03, 1.35], 0.04, PAL.rope), P.pop();
  if (over()) yield 'quay:goods';
  // rope fenders between the fender timbers (no prouder than those, docking.js quaySpec) and tufts of weed along the tide line
  for (const l of [-1, 1]) {
    if (over()) yield 'quay:weed';
    const gate = l > 0 ? Q.len - 5.5 : Q.len - 9.5;   // the ladder on that side
    for (let a = 6.45; a < Q.len - 0.6; a += 3.1) {
      if (Math.abs(a - gate) < 0.6) continue;
      P.push(X(l * 2.17), 0, a); P.beam([X(-l * 0.09), -0.16, 0], [0, -0.55, 0], 0.03, PAL.rope); P.lathe(0, -1.12, 0, [[0.03, 0], [0.07, 0.07], [0.075, 0.3], [0.07, 0.52], [0.02, 0.6]], 6, (x, y, z) => mul(PAL.rope, 0.55 + 0.35 * hash(Math.floor(y * 14), 3))); P.pop();
    }
    if (over()) yield 'quay:weed';
    for (let i = 0; i < 64; i++) {
      const a = 5 + (Q.len - 5.3) * hash(i, l, 89), y = -Q.y + 0.02 + 0.32 * hash(i, l, 90), w = 0.12 + 0.22 * hash(i, l, 91), h = 0.18 + 0.4 * hash(i, l, 92), x = X(l * 2.122), c = mul(mix(PAL.weed, lin('#5e4f22'), hash(i, l, 93) * 0.7), 0.75 + 0.4 * hash(i, l, 94));
      P.tri([x, y, a - w], [x, y + 0.05, a + w], [X(l * 2.15), y - h, a + w * 0.3], c); if (i % 2) P.tri([x, y + 0.02, a - w * 0.4], [x, y, a + w * 1.2], [X(l * 2.15), y - h * 0.7, a + w * 0.9], mul(c, 1.15));
    }
  }
  if (over()) yield 'quay:goods';
  // worn stone steps from the root down to the foreshore on the inner side, treads the walker can climb
  const run = 0.34, rise = 0.17, l0 = -2.12, l1 = -3.12;
  for (let i = 0; i < 12; i++) {
    const a = 0.9 + i * run, top = -rise * (i + 1), [gx, gz] = wx(a + run / 2, (l0 + l1) / 2), g = H(gx, gz) - Q.y; if (top < g + 0.03) break;
    const lo = Math.min(g, H(...wx(a, l1)) - Q.y, H(...wx(a + run, l1)) - Q.y) - 0.3, c = mul(PAL.granite, 0.8 + 0.22 * hash(i, 95));
    P.box(X((l0 + l1) / 2), (top + lo) / 2, a + run / 2, 1.0, top - lo, run - 0.012, (x, y, z) => mix(c, PAL.weed, 0.3 * vnoise(x * 2.3, z * 2.3, 9) * (y < Q.y + top - 0.02 ? 1 : 0.35)), { skip: '-y' });
    P.box(X((l0 + l1) / 2 + 0.04), top + 0.003, a + run * 0.62, 0.52, 0.008, run * 0.5, mul(c, 0.84), { skip: '-y' });   // worn hollow in the middle
    const A = wx(a, l0), B = wx(a + run, l1); walk.push({ x0: Math.min(A[0], B[0]), x1: Math.max(A[0], B[0]), z0: Math.min(A[1], B[1]), z1: Math.max(A[1], B[1]), y: Q.y + top + 0.01 });
  }
}

// ───────────────────────── the water side of the quay street ─────────────────────────
// [segment of the quay street, metres along it, metres out toward the water, what, room it takes (m)]: chosen in the gaps the harbour
// edge's own bollards and coils leave (town.js), three metres clear of every spot. One that finds something in its way is left out.
const FRONT = [
  [1, 5.4, 2.8, 'boxes', 0.9], [2, 6.4, 2.85, 'net', 1.9], [3, 6.3, 2.75, 'dans', 1.0], [4, 5.9, 2.8, 'barrow', 0.9], [5, 6.7, 2.85, 'sail', 1.9], [6, 3.7, 2.7, 'barrels', 0.8],
  [7, 7.3, 2.95, 'trestles', 2.0], [14, 6.2, 2.95, 'spars', 2.4], [15, 6.6, 2.8, 'barrow', 0.9], [16, 6.2, 2.85, 'net', 1.9], [17, 6.3, 2.8, 'pots', 1.2],
];
/** Dress the water side of the quay street (L: town.js layout). Everything here stands on its own ground and brings its circles. */
export function dressFront(K, L, obstacles) { const g = dressFrontSteps(K, L, obstacles); while (!g.next().done); }
/** The same a place at a time: a yield once over() says the step's time is up. */
export function* dressFrontSteps(K, L, obstacles, over = () => false) {
  const { P, H } = K, S0 = L.streets.quay.pts;
  for (const [n, [i, s, off, what, room]] of FRONT.entries()) {
    if (n && over()) yield 'front';
    const a = S0[i], c = S0[i + 1]; if (!c) continue;
    const len = Math.hypot(c.x - a.x, c.z - a.z), ux = (c.x - a.x) / len, uz = (c.z - a.z) / len, side = L.toUV(a.x, a.z)[1] < 0 ? 1 : -1, k = (-uz * L.px + ux * L.pz) * side > 0 ? 1 : -1, nx = -uz * k, nz = ux * k;
    const x = a.x + ux * s + nx * off, z = a.z + uz * s + nz * off, yaw = Math.atan2(ux, uz), at = (l, o = 0) => [x + ux * l + nx * o, z + uz * l + nz * o];
    if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + room) || L.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < room + 0.3)) continue;
    const y = H(x, z), g = (l, o) => { const [gx, gz] = at(l, o); return H(gx, gz) - y; }, ox = Math.cos(yaw) * nx - Math.sin(yaw) * nz > 0 ? 1 : -1;   // local x toward the water
    const block = (l, r, o = 0) => { const [bx, bz] = at(l, o); obstacles.push({ x: bx, z: bz, r, front: true }); };   // (marked for the test)
    const seat = (l, o, turn, fn, r) => { const [gx, gz] = at(l, o); Kit.onGround(K, gx, gz, yaw + turn, 0.35, 0.7); fn(P); if (r) block(l, r, o); };
    if (what === 'net' || what === 'sail') {
      const ls = [-1.7, 0, 1.7]; P.at(x, y, z, yaw); dryingRail(P, ls.map((l) => [0, g(l, 0), l]), 2.25, what, n);
      for (const l of [-1.7, -1.13, -0.57, 0, 0.57, 1.13, 1.7]) block(l, 0.28);
      if (what === 'net') seat(1.0, 0.7, 0.4, (p) => prop.coil(p, n), 0.5);
    } else if (what === 'trestles') {   // a punt keel up across two trestles, half her bottom fresh with tar, the pot and brush under her
      P.at(x, y, z, yaw);
      for (const l of [-0.85, 0.85]) { const b0 = g(l, 0); P.box(0, 0.66, l, 1.5, 0.09, 0.12, PAL.woodL); for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.beam([sx * 0.6, 0.64, l], [sx * 0.68, b0 - 0.05, l + sz * 0.24], 0.06, PAL.woodD); }
      P.push(0, 1.29, 0, 0, 0.02, Math.PI); craftAt(P, 'punt', '#39606e', 41, { bare: true }); P.pop();
      P.beam([0, 1.5, -1.6], [0, 1.47, 1.25], 0.07, PAL.woodD, 0.09); for (const q of [-1, 1]) { P.beam([q * 0.36, 1.45, -1.55], [q * 0.3, 1.43, 1.0], 0.04, PAL.woodD, 0.04); P.beam([q * 0.62, 1.13, -1.5], [q * 0.6, 1.1, 0.9], 0.03, lin('#c9d3cf'), 0.07); }
      P.lathe(0.95 * ox, g(0.2, 0.95) - 0.02, 0.2, [[0.13, 0], [0.16, 0.24], [0.14, 0.24], [0, 0.19]], 7, PAL.tar); P.beam([0.95 * ox, 0.12, 0.2], [0.86 * ox, 0.5, 0.26], 0.03, PAL.woodL);
      for (const l of [-1.2, -0.4, 0.4, 1.2]) block(l, 0.75);
    } else if (what === 'spars') {   // masts and spars seasoning on bearers for the shipwright
      P.at(x, y, z, yaw); const top = Math.max(g(-1.6, 0), g(0, 0), g(1.6, 0)) + 0.16;
      for (const l of [-1.6, 0, 1.6]) { const b0 = Math.min(g(l, -0.4), g(l, 0.4)) - 0.08; P.box(0, (top + b0) / 2, l, 1.05, top - b0, 0.16, PAL.woodD, { skip: '-y' }); }
      for (let q = 0; q < 6; q++) { const r = 0.075 + 0.03 * hash(q, 96), low = q < 4, lx = low ? (q - 1.5) * 0.24 : (q - 4.5) * 0.24; P.push(lx, top + (low ? r : 0.27), (hash(q, 97) - 0.5) * 0.4, 0, Math.PI / 2); P.lathe(0, -2.2, 0, [[0, 0], [r * 0.7, 0], [r, 0.8], [r, 3.0], [r * 0.65, 4.4], [0, 4.4]], 5, mul(lin('#b8935f'), 0.75 + 0.35 * hash(q, 98))); P.pop(); }
      for (const l of [-1.8, -1.1, -0.37, 0.37, 1.1, 1.8]) block(l, 0.55);
    } else if (what === 'dans') {   // dan buoys for the pot lines: cane, cork and a flag, stood in a rack
      P.at(x, y, z, yaw); for (const l of [-0.75, 0.75]) P.lathe(0, g(l, 0) - 0.3, l, [[0.05, 0], [0.045, 1.35], [0, 1.4]], 5, PAL.woodD); P.beam([0, 0.95, -0.8], [0, 0.95, 0.8], 0.06, PAL.woodL);
      for (let q = 0; q < 6; q++) {
        const l = -0.6 + q * 0.24, b0 = g(l, 0.45), hgt = 2.35 + 0.3 * hash(q, 99), foot = [0.42 * ox, b0, l], tip = [-0.18 * ox, hgt, l + (hash(q, 100) - 0.5) * 0.2], m = (t) => foot.map((v, j) => v + (tip[j] - v) * t), f0 = m(0.98), f1 = m(0.86);
        P.beam(foot, tip, 0.032, mul(PAL.woodL, 1.1)); const p = m(0.3); P.lathe(p[0], p[1] - 0.12, p[2], [[0.04, 0], [0.12, 0.05], [0.12, 0.2], [0.04, 0.26]], 5, FLOATS[q % 4]);
        P.tri(f0, f1, [f1[0], (f0[1] + f1[1]) / 2 - 0.08, f1[2] + 0.36], q % 2 ? PAL.tar : FLOATS[0]);
      }
      block(-0.55, 0.45, 0.1); block(0, 0.5, 0.1); block(0.55, 0.45, 0.1);
    } else if (what === 'pots') {
      seat(0, 0, 0, (p) => { p.push(0, 0, -0.84); potStackAlong(p, 3, n); p.pop(); }); for (const l of [-0.84, 0, 0.84]) block(l, 0.46);
    } else if (what === 'barrow') { seat(0, 0, ox * Math.PI / 2 + Math.PI, (p) => sackBarrow(p, n), 0.42); seat(0.85, 0.1, 0.3, (p) => stack(p, 3, n + 20), 0.42); }
    else if (what === 'boxes') { seat(-0.4, 0, 0.1, (p) => stack(p, 5, n + 30), 0.42); seat(0.35, 0.1, -0.15, (p) => stack(p, 3, n + 33), 0.42); }
    else if (what === 'barrels') { seat(-0.42, 0, 0, (p) => prop.barrel(p, n), 0.4); seat(0.42, 0.08, 0, (p) => prop.barrel(p, n + 2, 0.8), 0.4); }
  }
  const M = L.B.market;   // boxes stacked against the market's side by the office, ready for the carts
  if (M) for (const [lx, lz, nB] of [[M.w / 2 + 0.78, -0.35, 4], [M.w / 2 + 0.78, -1.05, 5]]) {
    const cs = Math.cos(M.ry), sn = Math.sin(M.ry), x = M.x + lx * cs + lz * sn, z = M.z - lx * sn + lz * cs;
    Kit.onGround(K, x, z, M.ry + Math.PI / 2, 0.35, 0.5); stack(P, nB, nB + 40); obstacles.push({ x, z, r: 0.4, front: true });
  }
}
function potStackAlong(P, n, seed) {
  for (let i = 0; i < n; i++) { P.push(0, 0, i * 0.84, hash(i, seed) * 3); prop.pot(P, i + seed); P.pop(); }
  for (let i = 0; i + 1 < n; i++) { P.push(0, 0.36, 0.42 + i * 0.84, 1 + i); prop.pot(P, i + seed + 5); P.pop(); }
}

// ───────────────────────── chimney smoke ─────────────────────────
// Every chimney somebody keeps a fire under gives a thin thread of smoke: PUFFS soft points a stack that rise, spread and lean with
// the wind in the vertex shader, one Points draw for the town. The same object serves the near and the far town, so it neither jumps nor
// doubles where one takes over. A house's fire (uUp) follows the clock: breakfast, dinner and the evening in the cottages, all day at the tavern.
export const PUFFS = 14, SMOKE_FAR = 2600;
const MAXH = 32;
/** The tops of a house's chimneys (or the cannery's stack), as buildHouse and buildFarSteps place them: [x, y, z] in the world. */
export function chimneyTops(f, s) {
  if (s.market || (s.hip && s.turret)) return [];   // (the harbour office: its hipped roof's short ridge puts both flues inside the clock turret)
  const w = f.w, d = f.d, z = s.ridge === 'z', L = (z ? d : w) / 2, a = (z ? w : d) / 2, rh = s.rh ?? Math.min(a * 0.78, 2.6), y1 = ((s.storeys ?? 1) === 2 ? 5.0 : 2.75) + rh, Lr = s.hip ? Math.max(0.25, L - a * 0.95) : L + 0.34;
  const out = (s.chimneys ?? (s.chimney === false ? [] : [-1])).map((k) => { const e = k * ((z ? d : w) / 2 - (s.hip ? (z ? 1 : Math.max(0.9, w / 2 - Lr)) : 0.55)); return z ? [0, y1 + 1.55, e] : [e, y1 + 1.55, 0]; });
  if (s.stack) out.push([w / 2 - 1.1, 10.75, -d / 2 + 0.95]);
  const cs = Math.cos(f.ry), sn = Math.sin(f.ry); return out.map(([x, y, q]) => [f.x + x * cs + q * sn, f.y + y, f.z - x * sn + q * cs]);
}
const ramp = (h, a, b) => Math.max(0, Math.min(1, (h - a) / 0.3)) * Math.max(0, Math.min(1, (b - h) / 0.5));
/** How well a house's fire draws at hour h, 0..1. */
export function fireAt(key, h) {
  if (key === 'tavern') return Math.max(ramp(h, 6.5, 24.6), h < 1 ? 0.6 * (1 - h) : 0);
  if (key === 'cannery') return ramp(h, 7, 17.5);
  if (key === 'office' || key === 'school') return 0.7 * ramp(h, 7.6, key === 'school' ? 15.2 : 17);
  if (key === 'museum' || key === 'aquarium' || key === 'chandlery') return 0.45 * ramp(h, 8.2, 13);
  if (!key.startsWith('cottage')) return 0;
  const n = +key.slice(7), q = (hash(n, 111) - 0.5) * 0.9;   // no two kitchens to the minute, and not every house lights a fire at noon
  return Math.max(ramp(h, 5.6 + q, 8.8 + q), n % 3 ? 0.8 * ramp(h, 11.6 + q, 13.6 + q) : 0, ramp(h, 16.8 + q, 22 + q));
}
const SMOKE_VERT = /* glsl */`
  attribute vec4 aS;                       // x: where in its life the puff starts, y: a number of its own, z: its stack's share, w: which house
  uniform float uT, uScale, uNight, uUp[${MAXH}], uTwHzNear, uTwHzFar;
  uniform vec3 uWind, uTone, uGlim;        // the way the wind blows (x, z) and its speed (m/s); the smoke's own colour; what the fire and the lit windows give its foot at night
  uniform float uDim, uThin, uTall;        // how dark it goes at night; how strong it is; how much higher than Gullhaven's it climbs
  varying vec4 vC;
  ${SKY_GLSL}
  ${HAZE_GLSL}
  void main() {
    float life = (9.0 + 3.0 * aS.y) * uTall, age = fract(uT / life + aS.x), up = uUp[int(aS.w + 0.5)] * aS.z, sp = min(uWind.z, 14.0);
    // it leaves the pot straight up and bends over: more wind, flatter and longer
    float rise = uTall * (6.2 - 0.28 * sp) * (1.0 - exp(-age * 2.0)), run = (0.8 + 0.95 * sp) * age * (0.35 + 0.65 * age);
    float wob = sin(uT * 0.7 + aS.y * 40.0 + age * 7.0) * 0.5 * age;
    vec3 p = position + vec3(uWind.x * run - uWind.y * wob, rise, uWind.y * run + uWind.x * wob);
    vec4 wp = modelMatrix * vec4(p, 1.0), mv = viewMatrix * wp;
    vec3 cr = wp.xyz - cameraPosition;
    float hd = length(cr), d = max(-mv.z, 0.5), rw = (0.2 + 1.25 * pow(age, 0.75)) * (0.85 + 0.3 * aS.y) * uScale / d, r = max(rw, 1.0);
    float hk = clamp(twAirK(uTwHzNear, uTwHzFar, hd * twHazeScale(cameraPosition.y, max(wp.y, 0.0))) * uHazeP.z, 0.0, 1.0);
    float a = uThin * up * smoothstep(0.0, 0.07, age) * pow(1.0 - age, 1.25) * (rw / r) * smoothstep(1.5, 6.0, d) * (1.0 - smoothstep(${(SMOKE_FAR * 0.6).toFixed(1)}, ${SMOKE_FAR.toFixed(1)}, hd));
    // lit by the sky it hangs in: near white by day, the horizon's own colour toward dusk, a dim grey at night
    vec3 c = mix(uTone, uHzCol, 0.38) * mix(1.0, uDim, uNight) * (0.9 + 0.16 * aS.y) + uGlim * uNight * exp(-6.0 * age);
    vC = vec4(mix(c, twHorizon(-cr), hk), a);
    gl_Position = projectionMatrix * mv; gl_PointSize = 2.0 * r;
    if (a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // a cold hearth: off screen, nothing drawn
  }`;
const SMOKE_FRAG = /* glsl */`
  varying vec4 vC;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 >= 1.0) discard;
    gl_FragColor = vec4(vC.rgb * (1.06 - 0.1 * q.y - 0.06), vC.a * (1.0 - r2) * (1.0 - 0.45 * r2));
    #include <colorspace_fragment>
  }`;
let _smokeMat = null;
/** The smoke's material (one, shared: town.js warm compiles it before the first sight of the town). */
export function smokeMaterial() { return _smokeMat ?? (_smokeMat = newSmoke()); }
function newSmoke() {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uT: { value: 0 }, uScale: { value: 400 }, uNight: { value: 0 }, uTone: { value: new THREE.Color(0.80, 0.81, 0.83) }, uGlim: { value: new THREE.Color(0, 0, 0) }, uDim: { value: 0.08 }, uThin: { value: 0.42 }, uTall: { value: 1 }, uUp: { value: new Array(MAXH).fill(0) }, uWind: { value: new THREE.Vector3(0, 1, 3) },
      uHzCol: HAZE.hz, uZenCol: HAZE.zen, uGlowCol: HAZE.glow, uGlowK: HAZE.glowK, uBandK: HAZE.bandK, uSkySun: SHARED.sunDir, uIsleAir: HAZE.isle, uIsleTint: HAZE.isleTint, uHazeP: HAZE.p, uTwHzNear: HAZE.near, uTwHzFar: HAZE.far,
    },
    vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
  });
  m.name = 'tw-town-smoke'; return m;
}
/** A stand-in for the compile pass (town.js warm). */
export function smokeStandIn() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute([0, 0, 0, 0], 4)); return new THREE.Points(g, smokeMaterial()); }
const _sz = new THREE.Vector2();
function smokeBeforeRender(renderer, scene, camera) {
  if (!camera.isPerspectiveCamera) return;
  renderer.getDrawingBufferSize(_sz); this.material.uniforms.uScale.value = _sz.y / (2 * Math.tan(camera.fov * Math.PI / 360) / (camera.zoom || 1));
}
/** Another town's chimneys (regions/north/lights.js), by the same shader. tops: [{ x, y, z, k (how much), key (whose fire, fireAt), base (the least it draws, 0..1) }].
 *  look: { tone, glim, dim, thin, tall, puffs, far (m) }. update(dt, t, h, night, wind, dist) as makeSmoke's. */
export function stackSmoke(tops, look = {}) {
  const pos = [], aS = [], n = look.puffs ?? PUFFS; tops = tops.slice(0, MAXH);
  tops.forEach(({ x, y, z, k = 1 }, s) => { const o = hash(x, z, 7); for (let i = 0; i < n; i++) { pos.push(x, y, z); aS.push((i + 0.6 * hash(i, x, 8)) / n + o, hash(i, z, 9), k, s); } });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 4)); if (pos.length) { geo.computeBoundingSphere(); geo.boundingSphere.radius += 16; }
  const mat = newSmoke(), U = mat.uniforms, mesh = new THREE.Points(geo, mat), up = U.uUp.value; mesh.renderOrder = 3; mesh.onBeforeRender = smokeBeforeRender; mesh.visible = false;
  if (look.tone) U.uTone.value.setRGB(...look.tone); if (look.glim) U.uGlim.value.setRGB(...look.glim); if (look.dim) U.uDim.value = look.dim; if (look.thin) U.uThin.value = look.thin; if (look.tall) U.uTall.value = look.tall;
  let first = true;
  return { mesh, update(dt, t, h, night, wind, dist) {
    mesh.visible = tops.length > 0 && dist < (look.far ?? SMOKE_FAR); if (!mesh.visible) return;
    for (let i = 0; i < tops.length; i++) { const g = Math.max(tops[i].base ?? 0, fireAt(tops[i].key ?? 'tavern', h)); up[i] += (g - up[i]) * (first ? 1 : Math.min(1, dt * 0.12)); } first = false;
    U.uT.value = t % 36000; U.uNight.value = night; if (wind) U.uWind.value.set(Math.sin(wind.dir ?? 0), Math.cos(wind.dir ?? 0), wind.speed ?? 3);
  } };
}
/** The town's smoke from its house specs (town.js houseSpecs). update(dt, t, h, night, wind, dist): the clock's hour, 0..1 night, ocean.wind, the camera's distance. */
export function makeSmoke(specs) {
  const pos = [], aS = [], keys = [];
  for (const { key, f, s } of specs) {
    const tops = chimneyTops(f, s); if (!tops.length || keys.length >= MAXH) continue;
    tops.forEach(([x, y, z], c) => { const share = tops.length > 1 && c ? 0.6 : 1, o = hash(x, z, 7); for (let i = 0; i < PUFFS; i++) { pos.push(x, y, z); aS.push((i + 0.6 * hash(i, x, 8)) / PUFFS + o, hash(i, z, 9), share, keys.length); } });
    keys.push(key);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 4));
  geo.computeBoundingSphere(); geo.boundingSphere.radius += 16;
  const mesh = new THREE.Points(geo, smokeMaterial()); mesh.name = 'town-smoke'; mesh.renderOrder = 3; mesh.castShadow = false; mesh.receiveShadow = false; mesh.onBeforeRender = smokeBeforeRender;
  mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.userData.staticMatrix = true; mesh.visible = false;
  const U = mesh.material.uniforms, up = U.uUp.value; up.fill(0); let any = false, next = 0, first = true;
  return {
    mesh, keys,
    update(dt, t, h, night, wind, dist) {
      next -= dt;
      if (first || next <= 0) {   // four times a second is plenty for a fire: about ten seconds to draw up or die down
        const k = first ? 1 : 0.03; next = 0.25; any = false;
        for (let i = 0; i < keys.length; i++) { const g = fireAt(keys[i], h); up[i] += (g - up[i]) * k; if (up[i] < 0.004 && g === 0) up[i] = 0; if (up[i] > 0) any = true; }
        first = false;
      }
      mesh.visible = any && dist < SMOKE_FAR; if (!mesh.visible) return;
      U.uT.value = t % 36000; U.uNight.value = night;
      if (wind) U.uWind.value.set(Math.sin(wind.dir), Math.cos(wind.dir), wind.speed ?? 3);
    },
    dispose() { geo.dispose(); },
  };
}
