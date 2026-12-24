// Tidewright: how the Driftwood Key buildings look (agent home). Geometry only; the rules, the save and the hooks are in home.js.
// Every building is written with town-kit.js (the Gullhaven kit) into three merged targets: solid (toon, vertex colour), glass
// (windows, with a lit colour for the night) and glow (warm spill on the ground). home.js caches the triangles per building and
// level and merges them into one mesh per target, so the whole Key stays three draw calls however much is built.
//
// drawBuilding(K, plot, level, extra) -> { boxes, obstacles, walk, spots, top }
//   K      a town-kit kit (Kit.makeKit(H))
//   plot   { id, x, z, ry, w, d, y } from home.js PLOTS (y is the floor height, decided by floorOf)
//   level  1..3
//   extra  { trophies: [{ name, kg, len, day }], jetty: { len } }
// boxes / obstacles / walk are in world space: the walker's colliders and standing surfaces.
// farShell(K, plot, level) writes a cheap version (a box and a roof) for the far view and the shadow caster.
import * as Kit from './town-kit.js';
import { craftAt } from './npcboats.js';   // the boats in the docks
import { herb, mass } from './town-leaves.js';   // garden plants as leaf cards, where the pen has a leaf target (P.leaves); without one (far shells, node tests) they are the plain lumps

const { PAL, lin, hash, ROOFC } = Kit;
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const THATCH = lin('#bda363'), SOIL = lin('#4a3a2a'), WATER = lin('#2f6f7a'), WATER_D = lin('#1f4f5c'), SAND = lin('#d9c79a');
const WOOD = PAL.wood, WOOD_D = PAL.woodD, WOOD_L = PAL.woodL, NETC = lin('#5d6b5a');

/** Floor height for a plot: the highest ground under the footprint, a little proud (the downhill side gets a retaining wall). */
export function floorOf(H, p) {
  const c = Math.cos(p.ry), s = Math.sin(p.ry); let hi = -1e9;
  for (let u = -1; u <= 1; u += 0.5) for (let v = -1; v <= 1; v += 0.5) {
    const lx = u * p.w / 2, lz = v * p.d / 2; hi = Math.max(hi, H(p.x + lx * c + lz * s, p.z - lx * s + lz * c));
  }
  return Math.max(hi, p.minFloor ?? 0.9) + 0.08;
}
/** Local (lx, lz) of a plot to world (x, z). */
export function toWorld(p, lx, lz) { const c = Math.cos(p.ry), s = Math.sin(p.ry); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; }

function frames(K, x, y, z, ry) { K.P.at(x, y, z, ry); K.G.at(x, y, z, ry); K.Wl.at(x, y, z, ry); }
function pushAll(K, ...a) { K.P.push(...a); K.G.push(...a); K.Wl.push(...a); }
function popAll(K) { K.P.pop(); K.G.pop(); K.Wl.pop(); }
const roofFn = (base, seed, moss = 0.3) => Kit.roofPaint(base, seed, { moss });
const boards = (base, y, seed, ry) => Kit.boardPaint(base, y, seed, ry);

// ───────────── small parts (local frame of K.P) ─────────────
function post(K, lx, lz, y0, y1, t = 0.16, col = WOOD_D) { K.P.box(lx, (y0 + y1) / 2, lz, t, y1 - y0, t, col); }
/** A post from the floor (local y 0) down into the ground below it, so nothing floats on a slope. */
/** A beam without its two end faces, for braces and rails whose ends are buried in what they join. */
function spar(P, a, b, t, col, th = t) { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], L = Math.hypot(x, y, z); if (L > 1e-4) P.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, t, th, L, col, { ry: Math.atan2(x, z), rx: -Math.asin(y / L), skip: '-z+z' }); }
function footPost(K, f, lx, lz, y1, t = 0.16, col = WOOD_D) {
  const [wx, wz] = toWorld(f, lx, lz), g = K.H(wx, wz) - f.y - 0.3; post(K, lx, lz, Math.min(g, -0.05), y1, t, col);
}
/** An open shed: posts at the corners (and along the long sides), a pitched roof; local frame at the floor. */
function openShed(K, f, w, d, h, roofCol, seed, o = {}) {
  const n = Math.max(1, Math.round(w / 2.6));
  for (let i = 0; i <= n; i++) for (const sd of [-1, 1]) footPost(K, f, -w / 2 + w * i / n, sd * d / 2, h);
  for (const sd of [-1, 1]) K.P.box(0, h - 0.08, sd * d / 2, w + 0.2, 0.16, 0.14, WOOD);
  for (const sx of [-1, 1]) K.P.box(sx * w / 2, h - 0.08, 0, 0.14, 0.16, d, WOOD);
  return Kit.roof(K.P, w, d, h, { col: roofFn(roofCol, seed, o.moss ?? 0.25), wallCol: WOOD_L, rh: o.rh ?? Math.min(d * 0.32, 1.6), oe: 0.4, ov: 0.3, vent: false, hip: o.hip });
}
/** A plank floor (deck) on the local frame at height y. */
function deck(K, x0, x1, z0, z1, y, col = WOOD_L, along = 'x') {
  const len = along === 'x' ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 0.3));
  for (let i = 0; i < n; i++) {
    const a = (along === 'x' ? x0 : z0) + len * i / n, b = a + len / n - 0.02, c = mulc(col, 0.82 + 0.3 * hash(i, x0 + z0, 3));
    if (along === 'x') K.P.box((a + b) / 2, y - 0.05, (z0 + z1) / 2, b - a, 0.1, z1 - z0, c, { skip: '-y' });
    else K.P.box((x0 + x1) / 2, y - 0.05, (a + b) / 2, x1 - x0, 0.1, b - a, c, { skip: '-y' });
  }
}
function rail(K, pts, y, col = WOOD) { for (let i = 0; i + 1 < pts.length; i++) K.P.beam([pts[i][0], y, pts[i][1]], [pts[i + 1][0], y, pts[i + 1][1]], 0.07, col); }
function fence(K, f, pts, h = 1.0, step = 1.4, col = WOOD) {   // posts along a polyline with two rails, posts sunk into the ground
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step));
    for (let k = 0; k <= n; k++) { const t = k / n, lx = ax + (bx - ax) * t, lz = az + (bz - az) * t, [wx, wz] = toWorld(f, lx, lz), g = K.H(wx, wz) - f.y; post(K, lx, lz, g - 0.3, g + h, 0.1, WOOD_D); }
    for (const y of [0.45, 0.9].map((k) => k * h)) {
      const [wa, wza] = toWorld(f, ax, az), [wb, wzb] = toWorld(f, bx, bz), ga = K.H(wa, wza) - f.y, gb = K.H(wb, wzb) - f.y;
      K.P.beam([ax, ga + y, az], [bx, gb + y, bz], 0.06, col);
    }
  }
}
function rackFish(K, lx, ly, lz, w, n, seed) {   // split fish hanging from a bar
  K.P.box(lx, ly, lz, w, 0.05, 0.05, WOOD_D);
  for (let i = 0; i < n; i++) { const x = lx - w / 2 + 0.2 + (w - 0.4) * i / Math.max(1, n - 1), l = 0.4 + 0.2 * hash(i, seed); K.P.box(x, ly - l / 2 - 0.03, lz, 0.14, l, 0.03, mixc(lin('#b0773f'), lin('#7a4a28'), hash(i, seed, 2))); }
}
// ───────────── parts of the workshop and the smokehouse ─────────────
// Boards, laps, bricks and roof courses are single faces, each with its own tone (the material shows both sides), so the open sheds and
// the rooms you walk into read from inside too without a second skin.
const DRIFT = lin('#a3927c'), DRIFT_D = lin('#75654f'), CHIP = lin('#dcc090'), TROD = lin('#8d7752'), IRON_L = lin('#7f878c'), COAL = lin('#1d1a1a'), LIME = lin('#e6dfcd'), SALT = lin('#f4f3ee');
const toneOf = (c, h, v = 0.3) => mulc(c, 1 - v / 2 + v * h);
/** A round pole or log from a to b. */
function shopLog(P, a, b, r0, r1, col, sides = 6) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
  P.push(a[0], a[1], a[2], Math.atan2(dx, dz), Math.acos(Math.max(-1, Math.min(1, dy / L)))); P.lathe(0, 0, 0, [[0, 0], [r0, 0], [r1, L], [0, L]], sides, col); P.pop();
}
/** A pole standing in the ground, up to y1, leaning by (ax, az) at the top, with a rope lashing under its head. */
function shopPole(K, f, x, z, y1, r = 0.09, seed = 0, ax = 0, az = 0) {
  const [wx, wz] = toWorld(f, x, z), g = Math.min(-0.1, K.H(wx, wz) - f.y) - 0.25, c = toneOf(mixc(DRIFT, DRIFT_D, 0.35), hash(seed, x, z), 0.35);
  shopLog(K.P, [x - ax, g, z - az], [x, y1, z], r * 1.15, r * 0.9, c);
}
function shopLash(P, x, y, z, r = 0.12, h = 0.16) { P.lathe(x, y - h / 2, z, [[r, 0], [r * 1.08, h * 0.5], [r, h]], 6, toneOf(PAL.rope, hash(x, y, z), 0.3)); }
/**
 * A roof plane laid in overlapping courses: a, b the eave corners (left to right seen from outside), c, d the ridge corners over b and a.
 * o: { col, seed, th (how proud a course's foot stands), rag (how uneven its edge is, in courses), v (spread of tone), moss, under }.
 */
function shopCourses(P, a, b, c, d, rows, cols, o) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [(c[0] + d[0] - a[0] - b[0]) / 2, (c[1] + d[1] - a[1] - b[1]) / 2, (c[2] + d[2] - a[2] - b[2]) / 2];
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const nl = Math.hypot(...n); n = n.map((q) => q / nl);
  const at = (s, t, h) => [0, 1, 2].map((k) => (a[k] + (b[k] - a[k]) * s) * (1 - t) + (d[k] + (c[k] - d[k]) * s) * t + n[k] * h), th = o.th ?? 0.05, sd = o.seed ?? 1, v = o.v ?? 0.3, rag = o.rag ?? 0;
  const under = o.under ?? mulc(o.col, 0.55); P.quad(at(1, 0, -0.03), at(0, 0, -0.03), at(0, 1, -0.03), at(1, 1, -0.03), under);
  for (let j = 0; j < rows; j++) {
    const t0 = j / rows, t1 = Math.min(1, (j + 1.12) / rows), e = (i) => t0 - (j ? rag * hash(i, j, sd) : rag * 0.45 * hash(i, 9, sd)) / rows;
    for (let i = 0; i < cols; i++) {
      const s0 = i / cols, s1 = (i + 1) / cols, h = hash(i * 1.7, j * 2.3, sd), e0 = e(i), e1 = o.step ? e0 : e(i + 1), tk = th * (0.75 + 0.5 * hash(i, j, sd + 4));
      let col = toneOf(o.col, h, v); const m = (o.moss ?? 0) * (1 - t0 * 0.7); if (hash(i, j, sd + 8) < m) col = mixc(col, PAL.moss, 0.3 + 0.35 * hash(j, i, sd));
      const A = at(s0, e0, tk), B = at(s1, e1, tk), lo = mulc(col, 1.1), hi = mulc(col, 0.74);
      P.gquad(A, B, at(s1, t1, 0.012), at(s0, t1, 0.012), lo, lo, hi, hi);
      P.gquad(at(s0, e0, -0.03), at(s1, e1, -0.03), B, A, mulc(col, 0.5), mulc(col, 0.5), mulc(col, 0.8), mulc(col, 0.8));
    }
  }
}
/** The spans of [-half, half] that openings leave free over the height y0..y1. */
function shopSpans(x0, x1, y0, y1, ops) {
  let S = [[x0, x1]]; const m = (y0 + y1) / 2;
  for (const q of ops) if (m > q.v0 && m < q.v1) S = S.flatMap(([a, b]) => (q.u1 <= a || q.u0 >= b ? [[a, b]] : [[a, q.u0], [q.u1, b]].filter(([c, d]) => d - c > 0.02)));
  return S;
}
/** Rows of heights from y0 to y1 about h tall that also break at the openings' heads and sills. */
function shopRows(y0, y1, ops, h) {
  const V = [...new Set([y0, y1, ...ops.flatMap((q) => [q.v0, q.v1])])].filter((v) => v >= y0 && v <= y1).sort((a, b) => a - b), R = [];
  for (let i = 0; i + 1 < V.length; i++) { const n = Math.max(1, Math.round((V[i + 1] - V[i]) / h)); for (let k = 0; k < n; k++) R.push([V[i] + (V[i + 1] - V[i]) * k / n, V[i] + (V[i + 1] - V[i]) * (k + 1) / n]); }
  return R;
}
/** Lapped weatherboards on the face z = 0 facing +z; half(y) gives the half width at a height (a gable narrows). */
function shopLaps(P, W, y0, y1, ops, o) {
  const half = o.half ?? (() => W / 2);
  shopRows(y0, y1, ops, o.h ?? 0.23).forEach(([ya, yb], r) => {
    const ha = half(ya), hb = half(yb), cut = (hash(r, o.seed, 6) - 0.5) * W * 0.6;
    for (const [a, b] of shopSpans(-ha, ha, ya, yb, ops)) for (const [s, e] of (cut > a + 0.4 && cut < b - 0.4 ? [[a, cut], [cut, b]] : [[a, b]])) {
      let c = toneOf(o.col, hash(r, Math.round(s * 5), o.seed), o.v ?? 0.3); if (ya < 0.5 && !o.clean) c = mulc(mixc(c, PAL.weed, 0.15), 0.8);
      const s1 = s === -ha ? -hb : s, e1 = e === ha ? hb : e, lo = mulc(c, 1.06), hi = mulc(c, 0.84);
      P.gquad([s, ya, 0.04], [e, ya, 0.04], [e1, yb, 0.008], [s1, yb, 0.008], lo, lo, hi, hi); P.quad([s, ya, 0], [e, ya, 0], [e, ya, 0.04], [s, ya, 0.04], mulc(c, 0.45));
    }
  });
}
/** Upright boards on the face z = 0 facing +z, tops at top(u), with battens over every other joint when o.batten. */
function shopBoards(P, W, y0, top, ops, o) {
  const T = typeof top === 'number' ? () => top : top, U = [...new Set([-W / 2, W / 2, ...(o.peak ? [0] : []), ...ops.flatMap((q) => [q.u0, q.u1])])].sort((a, b) => a - b), bw = o.bw ?? 0.27; let id = 0;
  for (let i = 0; i + 1 < U.length; i++) {
    const n = Math.max(1, Math.round((U[i + 1] - U[i]) / bw));
    for (let k = 0; k < n; k++, id++) {
      const a = U[i] + (U[i + 1] - U[i]) * k / n, b = U[i] + (U[i + 1] - U[i]) * (k + 1) / n, um = (a + b) / 2, z = o.flat ? 0 : (id % 2) * 0.007, c = toneOf(o.col, hash(id, o.seed, 5), o.v ?? 0.34);
      let S = [[y0, 1e9]]; for (const q of ops) if (um > q.u0 && um < q.u1) S = S.flatMap(([p, r]) => (q.v1 <= p || q.v0 >= r ? [[p, r]] : [[p, q.v0], [q.v1, r]].filter(([s, e]) => e - s > 0.03)));
      for (const [p, r] of S) {
        const ta = Math.min(r, T(a)), tb = Math.min(r, T(b)), rg = o.rag ? -o.rag * hash(id, 3, o.seed) : 0; if (Math.max(ta, tb) - p < 0.03) continue;
        const lo = mulc(p < 0.4 ? mixc(c, PAL.weed, 0.12) : c, 0.72);
        P.gquad([a - 0.02, p, z], [b + 0.02, p, z], [b + 0.02, tb + rg, z], [a - 0.02, ta + rg, z], lo, lo, c, c);
        if (o.batten && (o.batten === 1 ? k % 2 : k)) P.box(a, (p + ta) / 2, 0.035, 0.05, ta - p, 0.05, mulc(c, 0.8), { skip: '-z-y+y' });
      }
    }
  }
}
/** Brickwork on the face z = 0 facing +z: a mortar-dark ground and most of the bricks proud of it, each its own tone. */
function shopBricks(P, W, y0, y1, ops, o) {
  const h = o.h ?? 0.2, bw = o.bw ?? 0.46, R = shopRows(y0, y1, ops, h);
  for (const [ya, yb] of shopRows(y0, y1, ops, 9)) for (const [a, b] of shopSpans(-W / 2, W / 2, ya, yb, ops)) P.quad([a, ya, 0], [b, ya, 0], [b, yb, 0], [a, yb, 0], mulc(o.col, 0.72));
  R.forEach(([ya, yb], r) => {
    for (const [a, b] of shopSpans(-W / 2, W / 2, ya, yb, ops)) for (let u = a - (r % 2) * bw / 2; u < b; u += bw) {
      const p = Math.max(a, u) + 0.015, q = Math.min(b, u + bw) - 0.015, k = hash(r, Math.round(u * 9), o.seed); if (q - p < 0.08 || k < (o.skip ?? 0.12)) continue;
      let c = toneOf(mixc(o.col, lin('#ab7862'), hash(k * 50, r) * 0.45), k, 0.42); if (o.soot) c = mixc(c, PAL.soot, o.soot((p + q) / 2, ya) * 0.8);
      P.quad([p, ya + 0.013, 0.016], [q, ya + 0.013, 0.016], [q, yb - 0.013, 0.016], [p, yb - 0.013, 0.016], c);
    }
  });
}
/** A brick box: four faces of brickwork standing on y0, a flat top. */
function shopBrickBox(P, x0, x1, z0, z1, y0, y1, o) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (const [x, z, ry, W, k] of [[cx, z1, 0, x1 - x0, 'f'], [cx, z0, Math.PI, x1 - x0, 'b'], [x1, cz, Math.PI / 2, z1 - z0, 'r'], [x0, cz, -Math.PI / 2, z1 - z0, 'l']]) {
    if ((o.no || '').includes(k)) continue; P.push(x, 0, z, ry); shopBricks(P, W, y0, y1, (o.ops && o.ops[k]) || [], { ...o, seed: o.seed + k.charCodeAt(0) }); P.pop();
  }
  P.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], mulc(o.col, 0.6));
}
/** A stone sill under a wall: coursed blocks outside, a flat top, W long and t thick, on the face frame. */
function shopSill(P, W, y0, y1, t, seed) { P.box(0, (y0 + y1) / 2, -t / 2, W, y1 - y0, t, mulc(PAL.stone, 0.62), { skip: '-y' }); P.push(0, 0, 0.035); Kit.blocksFace(P, W, y0, y1 + 0.01, (u, y) => toneOf(PAL.stone, hash(Math.round(u * 5), Math.round(y * 9), seed), 0.4), 0.26, 0.85, seed); P.pop(); P.box(0, y1 + 0.02, -t / 2 + 0.03, W + 0.06, 0.05, t + 0.11, mulc(PAL.stoneL, 0.92)); }
/** Posts, head and sill round an opening. */
function shopFrame(P, q, col, t = 0.1, d = 0.16, win = false) {   // win: a glazed window, whose own sill and reveal follow
  const h = q.v1 - q.v0, u = (q.u0 + q.u1) / 2, w = q.u1 - q.u0;
  for (const s of [-1, 1]) P.box(u + s * (w / 2 + t / 2), (q.v0 + q.v1) / 2, win ? d / 2 : 0, t, h, d, col, { skip: win ? '-y+y-z' : '-y+y' });
  P.box(u, q.v1 + t / 2, win ? d / 2 + 0.01 : 0.01, w + 2 * t + 0.08, t, d + 0.03, mulc(col, 1.05), { skip: win ? '-z' : '' }); if (q.v0 > 0.3 && !win) P.box(u, q.v0 - t / 2, 0.02, w + 2 * t + 0.1, t, d + 0.08, mulc(col, 0.95));
}
/** The flat casing of a window on the room's side. */
function shopCasing(P, q, col, z = -0.075, w = 0.1) {
  const a = q.u0, b = q.u1, c = q.v0, d = q.v1, Q = (u0, u1, v0, v1) => P.quad([u1, v0, z], [u0, v0, z], [u0, v1, z], [u1, v1, z], col);
  Q(a - w, a + 0.02, c - w, d + w); Q(b - 0.02, b + w, c - w, d + w); Q(a, b, d - 0.02, d + w); Q(a, b, c - w, c + 0.02);
}
/** A plank leaf (door or shutter) hanging down from y 0 to -h, u 0..w, with ledges and iron straps. */
function shopLeaf(P, w, h, col, seed, o = {}) {
  const n = Math.max(2, Math.round(w / 0.24));
  for (let i = 0; i < n; i++) P.box((i + 0.5) * w / n, -h / 2, (i % 2) * 0.008, w / n, h - 0.02 * hash(i, seed), 0.045, toneOf(col, hash(i, seed, 2), 0.3), { skip: (i ? '-x' : '') + (i < n - 1 ? '+x' : '') + (o.one ? '-z' : '') });
  const y = o.ledges ?? [-0.16 * h, -0.84 * h];
  for (const sz of o.one ? [1] : [1, -1]) { const sk = { skip: sz > 0 ? '-z' : '+z' }; for (const v of y) P.box(w / 2, v, sz * 0.04, w - 0.08, 0.11, 0.035, mulc(col, 0.7), sk); if (o.brace && !o.one) spar(P, [0.1, y[1] + 0.05, sz * 0.038], [w - 0.1, y[0] - 0.05, sz * 0.038], 0.03, mulc(col, 0.74), 0.1); }
  if (o.brace && o.one) {   // folded back on a wall: the brace has no back either. With your own back to the leaf the camera is behind it, and a brace seen from there lay across the whole view
    const x0 = 0.1, y0 = y[1] + 0.05, x1 = w - 0.1, y1 = y[0] - 0.05, l = Math.hypot(x1 - x0, y1 - y0), ux = -(y1 - y0) / l * 0.05, uy = (x1 - x0) / l * 0.05, f = 0.053, k = 0.02, c = mulc(col, 0.74), A = (z) => [x0 - ux, y0 - uy, z], B = (z) => [x1 - ux, y1 - uy, z], C = (z) => [x1 + ux, y1 + uy, z], D = (z) => [x0 + ux, y0 + uy, z];
    P.quad(A(f), B(f), C(f), D(f), c); P.quad(A(k), B(k), B(f), A(f), c); P.quad(D(f), C(f), C(k), D(k), c); }
  if (o.straps) for (const v of y) P.box(o.right ? w - w * 0.33 : w * 0.33, v, 0.062, w * 0.62, 0.05, 0.02, PAL.iron, { skip: '-z-y' });
  if (o.ring) P.box(o.right ? 0.14 : w - 0.14, -h * 0.52, 0.05, 0.05, 0.18, 0.05, PAL.iron);
}
/** A tool hanging on a wall (face z = 0, facing +z), its top at (x, y). */
function shopTool(P, k, x, y) {
  const H = lin('#a8713f'), M = IRON_L, B = { skip: '-z' }; P.push(x, y, 0.045);
  P.box(0, 0.02, -0.01, 0.03, 0.03, 0.09, WOOD_D, { skip: '-z-y' });
  if (k === 'saw') { P.box(0, -0.09, 0, 0.15, 0.17, 0.035, H, B); P.quad([-0.07, -0.17, 0], [0.07, -0.17, 0], [0.03, -0.68, 0], [-0.03, -0.68, 0], M); }
  else if (k === 'hammer') { P.box(0, -0.06, 0, 0.2, 0.07, 0.06, M, B); P.box(0, -0.24, 0, 0.035, 0.34, 0.035, H, B); }
  else if (k === 'mallet') { P.box(0, -0.08, 0, 0.22, 0.13, 0.1, mulc(H, 1.2), B); P.box(0, -0.28, 0, 0.035, 0.3, 0.035, H, B); }
  else if (k === 'axe') { P.box(0, -0.3, 0, 0.035, 0.56, 0.035, H, B); P.quad([-0.02, -0.2, 0.01], [-0.02, -0.06, 0.01], [0.17, -0.02, 0.01], [0.17, -0.25, 0.01], M); }
  else if (k === 'square') { P.box(0, -0.2, 0, 0.05, 0.36, 0.025, H, B); P.box(0.13, -0.05, 0, 0.26, 0.05, 0.012, M, B); }
  else if (k === 'chisel') { P.box(0, -0.08, 0, 0.045, 0.15, 0.045, H, B); P.box(0, -0.24, 0, 0.032, 0.18, 0.015, M, B); }
  else if (k === 'tongs') for (const s of [-1, 1]) { spar(P, [s * 0.05, -0.62, 0], [-s * 0.03, -0.16, 0], 0.022, PAL.iron); spar(P, [-s * 0.03, -0.16, 0], [s * 0.04, 0, 0], 0.026, PAL.iron); }
  else if (k === 'coil') { P.push(0, -0.2, 0, 0, Math.PI / 2); P.lathe(0, -0.03, 0, [[0.12, 0], [0.2, 0], [0.2, 0.07], [0.12, 0.07]], 8, PAL.rope); P.pop(); }
  else if (k === 'brace') { P.box(0, -0.05, 0, 0.09, 0.04, 0.04, H, B); spar(P, [0, -0.05, 0], [0, -0.14, 0], 0.025, M); spar(P, [0, -0.14, 0], [0.11, -0.16, 0], 0.025, M); spar(P, [0.11, -0.16, 0], [0.11, -0.3, 0], 0.03, H); spar(P, [0.11, -0.3, 0], [0, -0.32, 0], 0.025, M); spar(P, [0, -0.32, 0], [0, -0.55, 0], 0.022, M); }
  P.pop();
}
/** A work bench standing on y0: a thick plank top at h, legs, a shelf, along local x. */
function shopBench(P, len, dep, h, y0, col, seed, o = {}) {
  const n = 3; for (let i = 0; i < n; i++) P.box(0, h - 0.05, -dep / 2 + dep * (i + 0.5) / n, len + 0.06 * hash(i, seed), 0.1, dep / n - 0.012, toneOf(col, hash(i, seed, 3), 0.25));
  const m = Math.max(1, Math.round(len / 1.6)); for (let i = 0; i <= m; i++) for (const s of [-1, 1]) P.box(-len / 2 + 0.12 + (len - 0.24) * i / m, (y0 + h - 0.1) / 2, s * (dep / 2 - 0.1), 0.11, h - 0.1 - y0, 0.11, mulc(col, 0.62), { skip: '-y+y' });
  P.box(0, h - 0.17, dep / 2 - 0.1, len - 0.16, 0.13, 0.06, mulc(col, 0.72)); if (o.shelf !== false) P.box(0, y0 + 0.24, 0, len - 0.12, 0.05, dep - 0.16, mulc(col, 0.66));
}
function shopVice(P, x, y, z) {   // jaws to the front, the screw and its bar
  const c = lin('#3f5560'); P.box(x, y + 0.09, z - 0.06, 0.2, 0.18, 0.12, c); P.box(x, y + 0.02, z + 0.1, 0.1, 0.1, 0.26, mulc(c, 0.8)); P.box(x, y + 0.09, z + 0.14, 0.2, 0.18, 0.08, c);
  spar(P, [x, y + 0.02, z + 0.2], [x, y + 0.02, z + 0.36], 0.045, IRON_L); spar(P, [x - 0.15, y - 0.02, z + 0.34], [x + 0.15, y + 0.06, z + 0.34], 0.025, IRON_L);
}
/**
 * What a working building stands on where nobody has levelled the ground (the islands' homesteads): a flagged platform with walls of the
 * island's stone down to the ground, or a boarded one on piles; steps down in front, and a rail with a wall for the walker where it stands high.
 */
function shopFooting(K, f, x0, x1, z0, z1, seed) {
  const P = K.P, y = -0.045, gy = (x, z) => K.H(...toWorld(f, x, z)) - f.y, piles = STYLE.base === 'piles', W = x1 - x0, D = z1 - z0, plank = lin(STYLE.woodL), dark = lin(STYLE.dark);
  const low = (ax, az, bx, bz) => { let m = 0; for (let i = 0; i <= 6; i++) m = Math.min(m, gy(ax + (bx - ax) * i / 6, az + (bz - az) * i / 6)); return m; };
  if (piles) for (let i = 0, n = Math.round(D / 0.36); i < n; i++) P.box((x0 + x1) / 2 + 0.05 * (hash(i, seed) - 0.5), y - 0.03, z0 + D * (i + 0.5) / n, W + 0.16, 0.06, D / n - 0.02, mulc(plank, 0.78 + 0.3 * hash(i, seed, 3)), { skip: '-y' });
  else {
    P.quad([x0, y - 0.02, z1], [x1, y - 0.02, z1], [x1, y - 0.02, z0], [x0, y - 0.02, z0], mulc(PAL.stoneD, 0.8));
    const nz = Math.round(D / 0.85); for (let j = 0; j < nz; j++) { const n = Math.round(W / 1.1), a = z0 + D * j / nz + 0.02, b = z0 + D * (j + 1) / nz - 0.02, sh = (j % 2) * 0.5; for (let i = 0; i <= n; i++) { const p = Math.max(x0, x0 + W * (i - sh) / n + 0.02), q = Math.min(x1, x0 + W * (i + 1 - sh) / n - 0.02); if (q - p > 0.06) P.quad([p, y, b], [q, y, b], [q, y, a], [p, y, a], mulc(PAL.stoneL, 0.74 + 0.26 * hash(i, j, seed))); } }
  }
  // the steps: before the door, or at the end of the platform where the ground comes nearest to it (a bank as steep as they are would never meet them)
  const mid = Math.max(x0 + 1.1, Math.min(x1 - 1.1, W > 8 ? 1.0 : 0)), run = (e, c) => { const o = (d) => (e === 'f' ? [c, z1 + d] : [e === 'r' ? x1 + d : x0 - d, c]), L = []; for (let i = 0; i < 14; i++) { const h = y - (i + 1) * 0.22, g = gy(...o(i * 0.36 + 0.18)); if (g > h - 0.03) break; L.push([i * 0.36, h, g]); } return { e, c, L }; };
  let ST = run('f', mid); if (ST.L.length > 5) for (const e of ['r', 'l']) { const q = run(e, z1 - 1.0); if (q.L.length < ST.L.length - 2) ST = q; }
  for (const [k, cx, cz, ry, L, ax, az, bx, bz] of [['f', (x0 + x1) / 2, z1, 0, W, x0, z1, x1, z1], ['b', (x0 + x1) / 2, z0, Math.PI, W, x1, z0, x0, z0], ['r', x1, (z0 + z1) / 2, Math.PI / 2, D, x1, z1, x1, z0], ['l', x0, (z0 + z1) / 2, -Math.PI / 2, D, x0, z0, x0, z1]]) {
    const lo = low(ax, az, bx, bz); if (lo > y - 0.02) continue;
    P.push(cx, 0, cz, ry);
    if (piles) {
      P.box(0, y - 0.14, 0, L + 0.1, 0.18, 0.1, mulc(dark, 1.15)); const n = Math.max(2, Math.round(L / 1.7)), at = (u) => [ax + (bx - ax) * u, az + (bz - az) * u];
      for (let i = 0; i < n + (k === 'f' || k === 'b' ? 1 : 0); i++) { const u = i / n; if ((k === 'l' || k === 'r') && (i === 0 || i === n)) continue; const g = gy(...at(u)); if (g < y - 0.2) { P.lathe(-L / 2 + L * u, g - 0.3, -0.12, [[0.13, 0], [0.105, y - g + 0.26]], 6, mulc(dark, 0.85 + 0.3 * hash(i, seed, 7))); if (i < n && g < -0.75) spar(P, [-L / 2 + L * u, g + 0.05, -0.1], [-L / 2 + L * (i + 1) / n, y - 0.25, -0.1], 0.06, dark); } }
      P.quad([-L / 2 + 0.3, lo - 0.2, -0.75], [L / 2 - 0.3, lo - 0.2, -0.75], [L / 2 - 0.3, y - 0.06, -0.75], [-L / 2 + 0.3, y - 0.06, -0.75], mulc(dark, 0.3));   // the dark under the boards
    } else { Kit.blocksFace(P, L, lo - 0.25, y - 0.1, (u, v) => mixc(mulc(PAL.stone, 0.74 + 0.4 * hash(Math.round(u * 5), Math.round(v * 9), seed)), PAL.moss, v < lo + 0.3 ? 0.22 : 0), 0.32, 0.72, seed + cx); P.box(0, y - 0.05, -0.1, L + 0.12, 0.11, 0.34, mulc(PAL.stoneL, 0.95), { skip: '-y-z' }); }
    P.pop();
    // where it stands more than a step high: a rail, and nobody walks off it (but for the steps)
    if (lo < -0.8) for (const [u0, u1] of k === ST.e ? (k === 'f' ? [[0, (ST.c - 1 - x0) / W], [(ST.c + 1 - x0) / W, 1]] : k === 'r' ? [[(z1 - ST.c + 1) / D, 1]] : [[0, (ST.c - 1 - z0) / D]]) : [[0, 1]]) {
      const p = (u, h) => [ax + (bx - ax) * u, h, az + (bz - az) * u], n = Math.max(1, Math.round((u1 - u0) * L / 1.7)); if ((u1 - u0) * L < 0.3) continue;
      for (const h of [0.5, 0.92]) P.beam(p(u0, h), p(u1, h), 0.06, plank); for (let i = 0; i <= n; i++) { const q = p(u0 + (u1 - u0) * i / n, 0); P.box(q[0], 0.46, q[2], 0.09, 1.02, 0.09, dark, { skip: '-y' }); }
      const a = p(u0, 0), b = p(u1, 0); MORE.boxes.push({ x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, hw: Math.abs(b[0] - a[0]) / 2 + 0.06, hd: Math.abs(b[2] - a[2]) / 2 + 0.06 });
    }
  }
  MORE.walk.push({ x0, x1, z0, z1, y });
  for (const [i, [d, h, g]] of ST.L.entries()) {
    const fr = ST.e === 'f', sd = ST.e === 'l' ? -1 : 1, cx = fr ? ST.c : (sd > 0 ? x1 : x0) + sd * (d + 0.18), cz = fr ? z1 + d + 0.18 : ST.c, w = 1.9 - 0.06 * hash(i, seed), c = mulc(piles ? plank : PAL.stoneL, 0.8 + 0.2 * hash(i, seed, 5));
    P.box(cx, (h + g - 0.2) / 2, cz, fr ? w : 0.38, h - g + 0.2, fr ? 0.38 : w, c, { skip: '-y' }); MORE.walk.push({ x0: cx - (fr ? 0.95 : 0.18), x1: cx + (fr ? 0.95 : 0.18), z0: cz - (fr ? 0.18 : 0.95), z1: cz + (fr ? 0.18 : 0.95), y: h });
  }
}
/** Trodden ground round a working building: flush with the yard, its edge sunk into the grass, with chips or ash scattered on it. */
function shopYard(K, f, cx, cz, rx, rz, seed, col, fleck = null, n = 20) {
  if (STYLE) return shopFooting(K, f, cx - rx, cx + rx, cz - rz, cz + rz, seed);
  const P = K.P, y = -0.045, R = [], O = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (0.92 + 0.16 * hash(i, seed, 1)) / Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(s), 4), 0.25), x = cx + c * rx * k, z = cz + s * rz * k, ox = cx + c * (rx * k + 0.35), oz = cz + s * (rz * k + 0.35), [wx, wz] = toWorld(f, ox, oz);
    R.push([x, y, z]); O.push([ox, Math.min(K.H(wx, wz) - f.y - 0.04, y), oz]);
  }
  const mid = mulc(col, 1.08), rim = mulc(col, 0.95), gr = mixc(col, lin('#5d7a34'), 0.6);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; P.gquad([cx, y, cz], R[j], R[i], [cx, y, cz], mid, rim, rim, mid); P.gquad(R[i], R[j], O[j], O[i], rim, rim, gr, gr); }
  if (fleck) for (let i = 0; i < 22; i++) { const a = hash(i, seed, 3) * 6.28, r = Math.sqrt(hash(i, seed, 4)) * 0.85, x = cx + Math.cos(a) * rx * r, z = cz + Math.sin(a) * rz * r, s = 0.04 + 0.06 * hash(i, 5, seed), t = hash(i, 6, seed) * 3; P.quad([x - s * Math.cos(t), y + 0.012, z + s * Math.sin(t)], [x + s, y + 0.012, z + s * 0.4], [x + s * Math.cos(t), y + 0.012, z - s * Math.sin(t)], [x - s * 0.6, y + 0.012, z - s * 0.7], toneOf(fleck, hash(i, seed), 0.4)); }
}
/** A lantern hanging at (x, y, z) from `up` m above it: iron cage, four panes that light at night. */
function shopLamp(K, x, y, z, up = 0.4, tag = 1) {
  const { P, G } = K, lit = [1.0, 0.8, 0.46], hot = [1, 0.94, 0.72], off = [0.4, 0.38, 0.3];
  P.box(x, y - 0.15, z, 0.24, 0.05, 0.24, PAL.iron); P.lathe(x, y + 0.13, z, [[0.18, 0], [0.06, 0.11], [0.0, 0.14]], 4, PAL.iron); P.box(x, y + 0.24 + up / 2, z, 0.025, up + 0.04, 0.025, PAL.iron);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(x + sx * 0.1, y, z + sz * 0.1, 0.025, 0.28, 0.025, PAL.iron, { skip: '-y+y' });
  G.tag = tag; for (const [sx, sz, ry] of [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) { G.push(x + sx * 0.085, y, z + sz * 0.085, ry); G.gquad([-0.085, -0.13, 0], [0.085, -0.13, 0], [0.085, 0.13, 0], [-0.085, 0.13, 0], off, off, mulc(off, 0.8), mulc(off, 0.8), lit, lit, hot, hot); G.pop(); }
}
/** Warm light on the floor (seen from above) round (x, z), fading out over r (rx, rz when not round); additive, lit at night. */
function shopPool(K, x, z, y, rx, rz, s, tag = 1, n = 12) {
  const Wl = K.Wl, c0 = [0, 0, 0], C = [s, s * 0.55, 0].map((k) => mulc(PAL.glow, k)), p = (r, k) => { const a = k / n * Math.PI * 2; return [x + Math.sin(a) * rx * r, y, z + Math.cos(a) * rz * r]; }; Wl.tag = tag;
  for (let k = 0; k < n; k++) { if (k % 2) Wl.gquad([x, y, z], p(0.5, k - 1), p(0.5, k), p(0.5, k + 1), c0, c0, c0, c0, C[0], C[1], C[1], C[1]); Wl.gquad(p(0.5, k), p(1, k), p(1, k + 1), p(0.5, k + 1), c0, c0, c0, c0, C[1], C[2], C[2], C[1]); }
}
/** A soft glow in the air in front of a fire, facing the frame's +z at z. */
function shopHalo(K, x, y, z, rx, ry, s, tag = 1, n = 12) {
  const Wl = K.Wl, c0 = [0, 0, 0], C = [s, s * 0.4, 0].map((k) => mulc(PAL.glow, k)), p = (r, k) => { const a = k / n * Math.PI * 2; return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, z]; }; Wl.tag = tag;
  for (let k = 0; k < n; k++) { if (k % 2) Wl.gquad([x, y, z], p(0.45, k - 1), p(0.45, k), p(0.45, k + 1), c0, c0, c0, c0, C[0], C[1], C[1], C[1]); Wl.gquad(p(0.45, k), p(1, k), p(1, k + 1), p(0.45, k + 1), c0, c0, c0, c0, C[1], C[2], C[2], C[1]); }
}
/** A bed of coals w x d at (x, y, z): glowing lumps, dull red by day and bright at night, on a dark bed. */
function shopEmbers(K, x, y, z, w, d, seed, n = 9) {
  K.P.box(x, y - 0.03, z, w, 0.06, d, COAL); K.G.tag = 1;
  for (let i = 0; i < n; i++) {
    const h = hash(i, seed, 1), px = x + (hash(i, seed, 2) - 0.5) * w * 0.78, pz = z + (hash(i, seed, 3) - 0.5) * d * 0.78, r = (0.09 + 0.07 * h) * Math.min(1.2, w * 1.4), t = 0.05 + 0.06 * h, dk = lin('#5a1c0c'), md = lin('#e0641c'), lo = lin('#d0501a'), hi = lin('#ffd27a'), q = (k) => [px + Math.sin(k * 1.571 + h * 3) * r, y - 0.005, pz + Math.cos(k * 1.571 + h * 3) * r];
    for (const k of [0, 2]) K.G.gquad([px, y + t, pz], q(k), q(k + 1), q(k + 2), md, dk, dk, dk, hi, lo, lo, lo);
  }
}
/** Cord wood stacked along local x: len long, h high, dep deep, log ends to +z. Only the top row and the outer logs are whole; the rest are ends on a dark core. */
function shopStack(P, len, h, dep, seed, whole = 'ts') {   // whole: the top row (t), the outer logs (s)
  const r = 0.115, rows = Math.max(2, Math.round(h / (r * 1.75))), n = Math.round(len / (r * 2.05)), W = n * r * 2.05;
  P.box(0, (rows - 1) * r * 0.875, 0, W - 0.12, (rows - 1) * r * 1.75, dep - 0.1, mulc(DRIFT_D, 0.6), { skip: '-y' });
  for (let j = 0; j < rows; j++) for (let i = 0; i < n - (j % 2); i++) {
    const x = -W / 2 + r + (i + (j % 2) * 0.5) * r * 2.05, y = r * 0.9 + j * r * 1.75, k = hash(i, j, seed), top = j === rows - 1, side = (i === 0 || i === n - 1 - (j % 2)) && whole.includes('s'), q = r * (0.9 + 0.2 * k); if (top && k < 0.35) continue;
    P.push(x, y, dep / 2 + 0.05 * (k - 0.5), 0.05 * (k - 0.5), -Math.PI / 2); P.lathe(0, 0, 0, [[0, 0], [q, 0]], 6, toneOf(CHIP, k, 0.35)); if ((top && whole.includes('t')) || side) P.lathe(0, 0, 0, [[q, 0], [q, dep]], 5, toneOf(k < 0.5 ? WOOD : DRIFT_D, k, 0.4)); P.pop();
  }
}
/** Split fish hanging by the tail from (x, y, z): two sides opened flat, copper from the smoke (or pale: salted, not yet smoked). */
function smokeFish(P, x, y, z, ry, seed, s = 1, pale = 0) {
  const h = hash(seed, 3, 7), c = mixc(mixc(lin('#c98a45'), lin('#8a4f28'), h), lin('#d9cdb4'), pale), d = mulc(c, 0.62), e = mulc(c, 1.25), L = (0.4 + 0.12 * h) * s, w = 0.1 * s;
  P.push(x, y, z, ry + (h - 0.5) * 0.5); const Q = (a, b, q, r, ca, cb, cq, cr) => P.gquad(a, b, q, r, ca, cb, cq, cr);
  P.tri([-0.05 * s, 0.02, 0], [0.05 * s, 0.02, 0], [0, -0.1 * s, 0], d);
  for (const k of [-1, 1]) Q([0, -0.08 * s, 0], [k * w, -L * 0.45, 0.035], [k * w * 0.6, -L, 0.02], [0, -L * 0.93, -0.01], d, c, d, e);
  P.pop();
}
/** A bar of hanging fish from (x0, y, z0) to (x1, y, z1), n fish turned by ry. */
function smokeBar(P, x0, z0, x1, z1, y, n, ry, seed, s = 1, pale = 0) {
  spar(P, [x0, y, z0], [x1, y, z1], 0.045, mulc(DRIFT_D, 0.8));
  for (let i = 0; i < n; i++) { const t = (i + 0.5 + 0.3 * (hash(i, seed) - 0.5)) / n; smokeFish(P, x0 + (x1 - x0) * t, y - 0.02, z0 + (z1 - z0) * t, ry, seed * 7 + i, s, pale); }
}
/** Local boxes from edges: x0, x1, z0, z1. */
const wallBox = (x0, x1, z0, z1) => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2 });

/** Workshop, step 1: a saltbox roof of thatch on driftwood poles, a split-log bench with the tools hung over it, a plank on sawhorses. */
function shopShelter(K, f, seed) {
  const P = K.P, X = 2.5, zb = -1.6, zf = 1.6, hb = 2.02, hf = 2.42, zr = 0.45, hr = 3.2, bx = [];
  shopYard(K, f, 0, 0.2, 3.2, 2.5, seed, TROD, CHIP);
  // poles: three along the front, three at the back, two up to the ridge; plates, braces and lashings
  [-X, 0, X].forEach((x, i) => { shopPole(K, f, x, zf, hf, 0.095, i + 1, (hash(i, 3) - 0.5) * 0.24, 0.05); shopPole(K, f, x, zb, hb, 0.09, i + 5, (hash(i, 8) - 0.5) * 0.2, -0.05); bx.push(wallBox(x - 0.12, x + 0.12, zf - 0.12, zf + 0.12)); });
  const dk = toneOf(DRIFT_D, 0.6);
  shopLog(P, [-X - 0.45, hf, zf], [X + 0.4, hf + 0.03, zf], 0.075, 0.085, dk); shopLog(P, [-X - 0.4, hb, zb], [X + 0.45, hb - 0.02, zb], 0.08, 0.07, dk); shopLog(P, [-X - 0.5, hr, zr], [X + 0.5, hr, zr], 0.085, 0.08, dk);
  for (const x of [-X, X]) { shopLog(P, [x, hb - 0.1, zb - 0.4], [x, hr, zr], 0.055, 0.055, DRIFT); shopLog(P, [x, hf - 0.25, zf + 0.35], [x, hr, zr], 0.055, 0.055, DRIFT); shopLog(P, [x, hf - 0.02, zf], [x, hb - 0.02, zb], 0.06, 0.06, dk); shopLog(P, [x, 2.2, zr], [x, hr, zr], 0.06, 0.06, DRIFT); }
  for (const x of [-X, 0, X]) { shopLash(P, x, hf - 0.02, zf); shopLash(P, x, hb - 0.03, zb); }
  for (const s of [-1, 1]) shopLog(P, [s * X, 1.75, zf], [s * (X - 0.6), hf - 0.02, zf], 0.045, 0.045, DRIFT);
  // the thatch: a long slope to the back, a short one to the front, a bound ridge
  const straw = STYLE ? HC.thatch : THATCH, e = X + 0.5, T = { col: straw, seed, th: 0.12, rag: 0.55, v: 0.3, under: mulc(straw, 0.42) };
  shopCourses(P, [-e, 2.0, zf + 0.72], [e, 2.0, zf + 0.72], [e, hr + 0.1, zr], [-e, hr + 0.1, zr], 4, 9, T);
  shopCourses(P, [e, 1.73, zb - 0.62], [-e, 1.73, zb - 0.62], [-e, hr + 0.1, zr], [e, hr + 0.1, zr], 5, 9, { ...T, seed: seed + 3, moss: 0.12 });
  shopLog(P, [-e - 0.06, hr + 0.14, zr], [e + 0.06, hr + 0.14, zr], 0.15, 0.15, mulc(straw, 0.8), 7);
  for (let i = 0; i < 5; i++) { const x = -2.4 + i * 1.2; spar(P, [x - 0.16, hr - 0.08, zr + 0.42], [x + 0.1, hr + 0.36, zr - 0.06], 0.045, DRIFT_D); spar(P, [x + 0.16, hr - 0.08, zr - 0.42], [x - 0.1, hr + 0.36, zr + 0.06], 0.045, DRIFT_D); }
  // a windbreak of odd boards on the weather end and along the back
  P.push(X + 0.02, 0, -0.55, Math.PI / 2); shopBoards(P, 2.1, -0.14, (u) => 1.45 - 0.12 * u, [], { col: DRIFT, seed, rag: 0.22, bw: 0.24, v: 0.45 }); P.box(0, 0.35, -0.05, 2.1, 0.09, 0.05, DRIFT_D); P.box(0, 1.08, -0.05, 2.1, 0.09, 0.05, DRIFT_D); P.pop();
  P.push(0, 0, zb - 0.06, Math.PI); shopLaps(P, 2 * X, 0.25, 1.3, [], { col: DRIFT, seed: seed + 2, v: 0.5, h: 0.26 }); P.pop();
  bx.push(wallBox(X - 0.1, X + 0.12, zb, 0.55), wallBox(-X - 0.1, X, zb - 0.12, zb + 0.08));
  // the bench: half a driftwood log, flat side up, on two stumps
  P.push(-0.35, 0, -1.0); P.box(0, 0.79, 0, 2.9, 0.1, 0.62, toneOf(DRIFT, 0.75)); P.box(0, 0.7, 0, 2.7, 0.09, 0.42, DRIFT_D);
  for (const x of [-1.05, 1.0]) P.lathe(x, -0.12, 0, [[0.27, 0], [0.23, 0.2], [0.22, 0.79]], 7, toneOf(WOOD, hash(x, 2), 0.3)); P.pop();
  P.push(-1.2, 0.84, -1.0, 0.5); P.box(0, 0.05, 0, 0.3, 0.1, 0.1, lin('#a8713f')); P.box(0.02, 0.12, 0, 0.05, 0.07, 0.04, WOOD_D); P.pop();   // a plane, a mallet, a boat's block under repair
  P.push(0.1, 0.84, -0.9, -0.4); P.box(0, 0.06, 0, 0.2, 0.12, 0.12, CHIP); P.box(0.22, 0.05, 0, 0.3, 0.035, 0.035, WOOD); P.pop(); P.lathe(-0.5, 0.84, -1.05, [[0.09, 0], [0.12, 0.06], [0.09, 0.12], [0, 0.13]], 7, WOOD_D);
  bx.push(wallBox(-1.8, 1.1, -1.35, -0.68));
  // the tool pole over it
  shopLog(P, [-2.2, 1.72, zb + 0.12], [2.2, 1.7, zb + 0.12], 0.04, 0.04, DRIFT_D); for (const x of [-2.2, 2.2]) shopLog(P, [x, 1.71, zb + 0.14], [Math.sign(x) * X, 1.71, zb], 0.035, 0.035, DRIFT_D);
  P.push(0, 0, zb + 0.14); [['saw', -1.7], ['hammer', -1.25], ['axe', -0.85], ['brace', -0.35], ['mallet', 0.1], ['chisel', 0.45], ['coil', 0.95]].forEach(([k, x]) => shopTool(P, k, x, 1.68)); P.pop();
  // sawhorses with a plank half sawn through, the saw still in it
  P.push(0.85, 0, 0.75, 0.12); for (const sx of [-0.62, 0.62]) { P.box(sx, 0.6, 0, 0.09, 0.09, 0.62, WOOD); for (const a of [-1, 1]) for (const b of [-1, 1]) P.beam([sx + a * 0.16, -0.08, b * 0.26], [sx, 0.6, b * 0.2], 0.055, WOOD_D); }
  P.box(-0.12, 0.67, 0.08, 1.75, 0.05, 0.26, toneOf(CHIP, 0.6)); P.box(0.02, 0.66, -0.17, 1.95, 0.05, 0.16, toneOf(WOOD_L, 0.8)); P.push(0.38, 0.92, 0.08, 0, 0.5); P.quad([0, -0.26, 0.3], [0, 0.02, 0.24], [0, -0.06, -0.38], [0, -0.16, -0.38], IRON_L); P.box(0, -0.12, 0.36, 0.035, 0.17, 0.14, lin('#a8713f')); P.pop(); P.pop();
  P.lathe(1.2, -0.045, 0.85, [[0.42, 0], [0.2, 0.05], [0, 0.08]], 7, CHIP);
  bx.push(wallBox(-0.1, 1.85, 0.42, 1.08));
  // driftwood waiting its turn, a chopping block with the hatchet in it, a bucket
  P.push(-2.1, 0, -0.1, 1.45); for (let i = 0; i < 6; i++) { const z = ((i % 3) - 1) * 0.17 + (i > 2 ? 0.08 : 0), y = i > 2 ? 0.2 : 0.03; shopLog(P, [-0.7 - 0.1 * hash(i, 2), y, z], [0.65 + 0.2 * hash(i, 4), y + 0.02, z + 0.06], 0.085, 0.06, toneOf(DRIFT, hash(i, 6), 0.45), 5); } P.pop();
  P.lathe(2.0, -0.1, 0.05, [[0.25, 0], [0.23, 0.5], [0, 0.5]], 8, (x, y) => (y > f.y + 0.38 ? CHIP : WOOD)); spar(P, [2.0, 0.42, 0.05], [2.22, 0.78, 0.22], 0.04, lin('#a8713f')); P.box(2.0, 0.44, 0.05, 0.05, 0.16, 0.2, IRON_L, { ry: 0.9 });
  bx.push(wallBox(1.8, 2.25, -0.17, 0.28));
  shopLamp(K, -1.1, 1.82, 0.45, 1.1); shopPool(K, -0.6, 0.3, -0.02, 2.6, 2.0, 0.5); shopHalo(K, -0.6, 1.25, zb + 0.32, 1.7, 0.75, 0.25);
  return { boxes: bx, walk: [{ x0: -3.0, x1: 3.0, z0: -2.0, z1: 2.4, y: -0.045 }], spots: { bench: [-0.6, 0, -0.1], door: [-1.25, 0, 2.7] }, top: f.y + hr + 0.4 };
}

/** Shingled gable roof over x0..x1, z0..z1 with the ridge along x ('x') or z ('z'), eaves at y, rise rh; verge boards and a ridge board. */
function shopGable(P, x0, x1, z0, z1, y, rh, ax, o) {
  const oe = o.oe ?? 0.4, ov = o.ov ?? 0.35, L = ax === 'x' ? x1 - x0 : z1 - z0, D = ax === 'x' ? z1 - z0 : x1 - x0, sl = rh / (D / 2), h = L / 2 + ov, e = D / 2 + oe, ye = y - oe * sl, yr = y + rh, tr = o.trim ?? PAL.trim;
  P.push((x0 + x1) / 2, 0, (z0 + z1) / 2, ax === 'x' ? 0 : Math.PI / 2);
  shopCourses(P, [-h, ye, e], [h, ye, e], [h, yr, 0], [-h, yr, 0], o.rows ?? 7, o.cols ?? 12, o); shopCourses(P, [h, ye, -e], [-h, ye, -e], [-h, yr, 0], [h, yr, 0], o.rows ?? 7, o.cols ?? 12, { ...o, seed: o.seed + 5 });
  for (const s of [-1, 1]) for (const d of [-1, 1]) P.beam([s * h, ye - 0.05, d * e], [s * h, yr - 0.03, 0], 0.07, tr, 0.2);
  for (const d of [-1, 1]) { P.box(0, ye - 0.07, d * (e - 0.03), 2 * h, 0.11, 0.05, mulc(tr, 0.85)); }
  P.box(0, yr + 0.05, 0, 2 * h + 0.06, 0.1, 0.2, mulc(o.col, 0.7)); P.pop();
}
/** A shutter over the opening q hung from its head and propped open by a stick. */
function shopHatch(P, q, col, seed, open = 1.0) {
  const w = q.u1 - q.u0 + 0.12, h = q.v1 - q.v0 + 0.06; P.push(q.u0 - 0.06, q.v1 + 0.02, 0.07, 0, -open); shopLeaf(P, w, h, col, seed); P.pop();
  const y = q.v1 + 0.02 - h * 0.9 * Math.cos(open), z = 0.07 + h * 0.9 * Math.sin(open); spar(P, [q.u1 - 0.12, q.v0 - 0.02, 0.08], [q.u1 - 0.12, y, z - 0.03], 0.035, DRIFT);
}
/** Workshop, step 2: lapped boards on a stone sill, shutters propped open on every side, the bench with its vice under a board of tools. */
function shopToolShop(K, f, seed) {
  const P = K.P, X = 2.7, Z = 2.0, H = 2.6, rh = 1.55, sy = 0.32, wall = tint('swall', '#94724f'), TEAL = tint('sdoor', '#3f7476'), TRIM = lin('#e4dac2'), bx = [], fl = 0.06;
  shopYard(K, f, 0, 0.5, 3.7, 3.1, seed, TROD, CHIP);
  const door = { u0: -0.74, u1: 0.6, v0: fl, v1: 2.12 }, wl = { u0: -2.25, u1: -1.05, v0: 1.0, v1: 1.95 }, wr = { u0: 1.05, u1: 2.25, v0: 1.0, v1: 1.95 }, side = { u0: -0.65, u1: 0.65, v0: 1.0, v1: 1.95 };
  const gab = (y) => (y <= H ? Z : Z * Math.max(0.02, 1 - (y - H) / rh)), LP = { col: wall, seed, v: 0.34 };
  // front, back, right, left: a stone sill, boards, frames
  for (const [x, z, ry, W, ops, k] of [[0, Z, 0, 2 * X, [door, wl, wr], 0], [0, -Z, Math.PI, 2 * X, [], 1], [X, 0, Math.PI / 2, 2 * Z, [side], 2], [-X, 0, -Math.PI / 2, 2 * Z, [side], 3]]) {
    P.push(x, 0, z, ry);
    if (k === 0) for (const [a, b] of [[-X - 0.02, -0.74], [0.6, X + 0.02]]) { P.push((a + b) / 2, 0, 0.02); shopSill(P, b - a, -0.2, sy, 0.2, seed + a); P.pop(); } else { P.push(0, 0, 0.02); shopSill(P, W + 0.08, -0.2, sy, 0.2, seed + k); P.pop(); }
    shopLaps(P, W, sy, k < 2 ? H : H + rh, ops, { ...LP, seed: seed + k, half: k < 2 ? undefined : gab, clean: true });
    for (const q of ops) shopFrame(P, q, TRIM, 0.09, 0.15); if (k !== 1) for (const q of ops) if (q !== door) shopHatch(P, q, TEAL, seed + k + q.u0, k === 3 ? 0.62 : 1.02);
    for (const s of [-1, 1]) P.box(s * (W / 2 - 0.02), (sy + H - 0.12) / 2, 0.02, 0.13, H - sy - 0.12, 0.13, TRIM, { skip: '-y+y' });
    if (k > 1) { P.box(0, 3.35, 0.05, 0.46, 0.5, 0.05, TRIM); for (let i = 0; i < 4; i++) P.box(0, 3.18 + i * 0.11, 0.09, 0.36, 0.08, 0.02, TEAL, { rx: 0.6 }); }
    P.pop();
  }
  bx.push(wallBox(-X - 0.08, -0.74, Z - 0.12, Z + 0.1), wallBox(0.6, X + 0.08, Z - 0.12, Z + 0.1), wallBox(-X - 0.08, X + 0.08, -Z - 0.1, -Z + 0.12), wallBox(X - 0.12, X + 0.1, -Z, Z), wallBox(-X - 0.1, -X + 0.12, -Z, Z));
  shopGable(P, -X, X, -Z, Z, H, rh, 'x', { col: tint('sroof', '#75614c'), seed, th: 0.045, rag: 0.3, step: true, v: 0.4, moss: 0.16, trim: TRIM, rows: 6, cols: 11 });
  for (const x of [-X + 0.1, 0, X - 0.1]) { P.box(x, H - 0.06, 0, 0.13, 0.15, 2 * Z - 0.1, WOOD_D); for (const s of [-1, 1]) P.beam([x, H, s * (Z - 0.05)], [x, H + rh - 0.1, 0], 0.09, WOOD_D); }
  // floor, doorstep, the door standing open into the room
  shopFloor(P, -X + 0.02, X - 0.02, -Z + 0.02, Z - 0.02, fl, toneOf(WOOD_L, 0.4), seed); P.box(-0.07, fl - 0.04, Z, 1.34, 0.08, 0.3, PAL.stoneL); P.box(-0.07, -0.06, Z + 0.42, 1.6, 0.1, 0.5, toneOf(PAL.stone, 0.8));
  P.push(-0.68, 2.1, Z - 0.05, Math.PI / 2 - 0.03); shopLeaf(P, 1.2, 2.0, TEAL, seed + 9, { brace: true, straps: true, ring: true }); P.pop(); bx.push(wallBox(-0.76, -0.6, 0.76, Z));
  // the bench along the back wall, its vice, and the tool board over it
  P.push(-0.35, 0, -1.48); shopBench(P, 3.7, 0.78, 0.92, fl, toneOf(WOOD_L, 0.5), seed); shopVice(P, 1.2, 0.92, 0.36); P.pop(); bx.push(wallBox(-2.25, 1.55, -1.9, -1.07));
  P.push(-0.35, 0, -Z + 0.05); shopBoards(P, 3.5, 1.2, 2.32, [], { col: lin('#d8c79e'), seed: seed + 4, flat: true, v: 0.16, bw: 0.35 }); P.box(0, 2.34, 0.03, 3.6, 0.06, 0.08, TEAL); P.box(0, 1.2, 0.03, 3.6, 0.06, 0.08, TEAL);
  [['saw', -1.5, 2.26], ['saw', -1.22, 2.26], ['axe', -0.9, 2.24], ['hammer', -0.5, 2.24], ['mallet', -0.14, 2.24], ['brace', 0.2, 2.24], ['square', 0.45, 2.24], ['chisel', 0.92, 2.22], ['chisel', 1.04, 2.22], ['chisel', 1.16, 2.22], ['tongs', 1.4, 2.24], ['chisel', -0.5, 1.72], ['chisel', -0.38, 1.72], ['square', 0.72, 1.6]].forEach(([k, x, y]) => shopTool(P, k, x, y)); P.pop();
  P.push(-1.5, 0.92, -1.4, 0.3); P.box(0, 0.05, 0, 0.34, 0.1, 0.1, lin('#a8713f')); P.box(0.05, 0.13, 0, 0.05, 0.08, 0.04, WOOD_D); P.pop(); P.push(-0.5, 0.92, -1.4, -0.15); P.box(0, 0.04, 0, 1.3, 0.05, 0.14, CHIP); P.pop();
  P.push(0.85, 1.05, -1.02, 0, 0, 0.1); P.box(0, 0.02, 0, 0.05, 0.32, 0.05, WOOD_L); P.pop();   // an oar's loom held in the vice
  // a shelf of tins and a nail chest under the right-hand shutter, a stool
  P.box(2.38, 0.42, 0.5, 0.42, 0.74, 1.7, toneOf(WOOD, 0.4)); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { P.box(2.155, 0.24 + j * 0.33, -0.06 + i * 0.55, 0.03, 0.27, 0.48, toneOf(WOOD_L, hash(i, j)), { skip: '+x' }); P.box(2.13, 0.24 + j * 0.33, -0.06 + i * 0.55, 0.03, 0.04, 0.12, PAL.brass, { skip: '+x-z+z' }); }
  [['#b0402f', 0.0], ['#e0b04a', 0.28], ['#3f6f8a', 0.52], ['#efe6d2', 1.05]].forEach(([c, z], i) => P.lathe(2.4, 0.79, z, [[0.09, 0], [0.09, 0.17], [0, 0.17]], 7, lin(c))); bx.push(wallBox(2.13, 2.6, -0.4, 1.38));
  P.lathe(-1.2, fl, -0.55, [[0.05, 0], [0.05, 0.5], [0.19, 0.5], [0.19, 0.56], [0, 0.57]], 8, WOOD); for (const a of [0, 2.1, 4.2]) spar(P, [-1.2 + Math.cos(a) * 0.2, fl, -0.55 + Math.sin(a) * 0.2], [-1.2 + Math.cos(a) * 0.08, 0.55, -0.55 + Math.sin(a) * 0.08], 0.04, WOOD_D); bx.push(wallBox(-1.36, -1.04, -0.71, -0.39));
  // outside: a rack of planks and oars along the back, a grindstone by the left wall, a crate and a butt by the door
  for (const x of [-1.7, 0, 1.7]) footPost(K, f, x, -Z - 0.62, 1.55, 0.09, WOOD_D);
  P.push(0, 0, -Z - 0.32, Math.PI); for (const x of [-1.7, 0, 1.7]) { for (const y of [0.45, 1.0]) P.box(x, y, 0.02, 0.07, 0.07, 0.6, WOOD_D); }
  for (let i = 0; i < 7; i++) { const r = i < 4 ? 0 : 1; P.box((hash(i, 3) - 0.5) * 0.7, 0.51 + r * 0.55 + (i % 2) * 0.06, (((i * 5) % 4) - 1.5) * 0.12, 4.1 - hash(i, 5) * 0.8, 0.05, 0.13, toneOf(i % 3 ? WOOD_L : DRIFT, hash(i, 7), 0.4)); } P.pop();
  bx.push(wallBox(-2.2, 2.2, -Z - 0.66, -Z - 0.06));
  P.push(-X - 0.62, 0, 0.95, 0.0); P.push(0, 0.62, 0, 0, 0, Math.PI / 2); P.lathe(0, -0.06, 0, [[0, 0], [0.33, 0], [0.33, 0.12], [0, 0.12]], 12, toneOf(PAL.stoneL, 0.4)); P.pop(); for (const s of [-1, 1]) for (const t of [-1, 1]) P.beam([s * 0.13, -0.1, t * 0.36], [s * 0.13, 0.62, t * 0.05], 0.06, WOOD); P.box(0, 0.2, 0, 0.2, 0.16, 0.62, WOOD_D); spar(P, [0.0, 0.62, 0], [-0.3, 0.62, 0], 0.035, PAL.iron); spar(P, [-0.3, 0.62, 0], [-0.3, 0.42, 0.06], 0.03, PAL.iron); P.pop(); bx.push(wallBox(-X - 0.95, -X - 0.42, 0.55, 1.35));
  prop(K, 'barrel', 2.95, Z + 0.35, 0, f, 11); prop(K, 'crate', 2.2, Z + 0.5, 0.25, f, 0.75, 3); bx.push(wallBox(1.9, 3.3, Z + 0.1, Z + 0.8));
  // the sign: a mallet and a chisel crossed on a round board
  spar(P, [0.86, 2.5, Z], [0.86, 2.5, Z + 0.85], 0.045, PAL.iron); spar(P, [0.86, 2.2, Z + 0.03], [0.86, 2.48, Z + 0.5], 0.03, PAL.iron); for (const z of [0.4, 0.74]) P.box(0.86, 2.43, Z + z, 0.02, 0.12, 0.02, PAL.iron);
  P.push(0.86, 2.13, Z + 0.57, Math.PI / 2); P.push(0, 0, 0, 0, Math.PI / 2); P.lathe(0, -0.025, 0, [[0, 0], [0.27, 0], [0.27, 0.05], [0, 0.05]], 10, TRIM); P.pop(); for (const s of [-1, 1]) { P.box(-0.02, 0, s * 0.035, 0.035, 0.34, 0.02, WOOD_D, { rz: 0.7 }); P.box(0.1, 0.12, s * 0.036, 0.17, 0.1, 0.025, WOOD, { rz: 0.7 }); P.box(0.02, 0, s * 0.04, 0.035, 0.36, 0.02, TEAL, { rz: -0.7 }); } P.pop();
  // light: one lantern over the bench, one by the door
  shopLamp(K, -0.35, 2.12, -0.95, 0.3); spar(P, [-0.92, 2.42, Z], [-0.92, 2.42, Z + 0.42], 0.04, PAL.iron); shopLamp(K, -0.92, 2.1, Z + 0.4, 0.04);
  K.Wl.push(-0.35, 0, -Z + 0.14); shopHalo(K, 0, 1.6, 0, 2.1, 1.0, 0.42); K.Wl.pop(); shopPool(K, -0.3, -0.4, fl + 0.02, 1.9, 1.4, 0.55); shopPool(K, -0.3, Z + 1.3, -0.02, 1.7, 1.25, 0.6);
  return { boxes: bx, walk: [{ x0: -X, x1: X, z0: -Z, z1: Z + 0.15, y: fl }, { x0: -3.4, x1: 3.4, z0: -2.7, z1: 3.3, y: -0.045 }], spots: { bench: [0.4, 0, -0.35], door: [0, 0, Z + 1.3] }, top: f.y + H + rh + 0.3 };
}
/** An anvil on its stump at (x, z), the horn along local +x turned by ry. */
function shopAnvil(P, x, z, y0, ry) {
  P.push(x, y0, z, ry); P.lathe(0, 0, 0, [[0.27, 0], [0.24, 0.48], [0, 0.48]], 8, toneOf(WOOD, 0.4)); P.lathe(0, 0.36, 0, [[0.262, 0], [0.262, 0.06]], 8, PAL.iron);
  const c = lin('#4a4f55'); P.box(0, 0.52, 0, 0.34, 0.08, 0.22, c); P.box(0, 0.6, 0, 0.18, 0.1, 0.13, mulc(c, 0.8)); P.box(-0.02, 0.71, 0, 0.44, 0.13, 0.17, c); P.box(-0.02, 0.78, 0, 0.42, 0.012, 0.15, IRON_L);
  P.push(0.2, 0.72, 0, 0, 0, -Math.PI / 2); P.lathe(0, 0, 0, [[0.075, 0], [0.05, 0.14], [0, 0.26]], 6, c); P.pop(); P.box(0.02, 0.81, 0.02, 0.05, 0.05, 0.34, lin('#a8713f'), { ry: 0.5 }); P.box(-0.06, 0.82, -0.12, 0.17, 0.07, 0.07, IRON_L, { ry: 0.5 }); P.pop();
}
/** A plank floor to walk on inside: boards along z between x0 and x1, no undersides. */
function shopFloor(P, x0, x1, z0, z1, y, col, seed) {
  P.quad([x0, y - 0.02, z1], [x1, y - 0.02, z1], [x1, y - 0.02, z0], [x0, y - 0.02, z0], mulc(col, 0.35)); const n = Math.round((x1 - x0) / 0.27), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) { const a = x0 + i * w, m = z0 + (z1 - z0) * (0.25 + 0.5 * hash(i, seed, 7)); for (const [p, q, k] of [[z0, m, 1], [m, z1, 2]]) P.quad([a + 0.012, y, q - 0.006], [a + w - 0.012, y, q - 0.006], [a + w - 0.012, y, p + 0.006], [a + 0.012, y, p + 0.006], toneOf(col, hash(i, seed, k), 0.3)); }
}
/** A ship's wheel in the plane z = 0, r to the rim. */
function shopWheel(P, x, y, z, r) {
  const c = lin('#8a4f2a'); P.push(x, y, z, 0, Math.PI / 2); P.lathe(0, -0.03, 0, [[r, 0], [r, 0.06], [r * 0.82, 0.06], [r * 0.82, 0]], 12, c); P.lathe(0, -0.05, 0, [[r * 0.2, 0], [r * 0.2, 0.1], [0, 0.12]], 7, PAL.brass); P.pop();
  P.push(x, y, z); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.2; spar(P, [Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18, 0], [Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3, 0], 0.045, mulc(c, 1.15)); } P.pop();
}
/** A smith's hearth: a brick table with the fire on it, a brick hood on iron straps narrowing into the chimney; it faces +z. */
function shopHearth(K, x, z, w, d, top, seed) {
  const P = K.P, br = lin('#8b5342'), y0 = -0.1, h = 0.84, hy = 1.72, h2 = 2.55, cw = 0.36, soot = (u, y) => (y > 0.5 ? 0.35 : 0);
  P.push(x, 0, z); K.G.push(x, 0, z); K.Wl.push(x, 0, z);
  shopBrickBox(P, -w / 2, w / 2, -d / 2, d / 2, y0, h, { col: br, seed, soot, ops: { f: [{ u0: -0.28, u1: 0.28, v0: 0.05, v1: 0.45 }] } }); P.box(0, h + 0.03, 0, w + 0.1, 0.07, d + 0.1, PAL.iron);
  P.box(0, 0.2, d / 2 - 0.2, 0.56, 0.5, 0.02, COAL); P.box(0, 0.06, d / 2 - 0.08, 0.5, 0.06, 0.24, mulc(PAL.stoneD, 0.8));
  for (const s of [-1, 1]) { P.box(s * (w / 2 - 0.1), h + 0.14, -0.05, 0.16, 0.18, d - 0.25, br); P.box(s * (w / 2 - 0.04), (h + hy) / 2, d / 2 - 0.05, 0.05, hy - h, 0.05, PAL.iron); }
  P.box(0, (h + hy) / 2, -d / 2 + 0.07, w, hy - h + 0.1, 0.14, mixc(br, PAL.soot, 0.75)); shopEmbers(K, 0, h + 0.11, 0.02, w - 0.44, d - 0.34, seed, 11); for (const [a, b] of [[-0.25, 0.4], [0.22, -0.5]]) P.beam([a - 0.18, h + 0.14, b * 0.2], [a + 0.2, h + 0.2, -b * 0.2], 0.07, COAL);
  spar(P, [0.05, h + 0.17, 0.02], [0.25, h + 0.17, d / 2 + 0.35], 0.03, IRON_L);   // a bar heating in the fire
  P.box(0, hy, 0, w + 0.08, 0.1, d + 0.08, PAL.iron, { skip: '-y' });
  const c = (yy, a, b) => [[-a, yy, b], [a, yy, b], [a, yy, -b], [-a, yy, -b]], lo = c(hy + 0.05, w / 2, d / 2), hi = c(h2, cw, cw), H1 = 3; for (let i = 0; i < 4; i++) for (let j = 0; j < H1; j++) { const g = (k, t) => [0, 1, 2].map((q) => lo[k % 4][q] + (hi[k % 4][q] - lo[k % 4][q]) * t); P.quad(g(i, j / H1), g(i + 1, j / H1), g(i + 1, (j + 1) / H1), g(i, (j + 1) / H1), toneOf(mixc(br, PAL.soot, j ? 0.05 : 0.3), hash(i, j, seed), 0.35)); }
  shopBrickBox(P, -cw, cw, -cw, cw, h2, top - 0.35, { col: br, seed: seed + 3, h: 0.26, bw: 0.4, skip: 0.42 });
  P.box(0, top - 0.3, 0, 2 * cw + 0.16, 0.12, 2 * cw + 0.16, PAL.stoneD); shopBrickBox(P, -cw, cw, -cw, cw, top - 0.24, top - 0.04, { col: mixc(br, PAL.soot, 0.5), seed, h: 0.2, skip: 1 }); P.box(0, top, 0, 2 * cw + 0.2, 0.1, 2 * cw + 0.2, PAL.stoneL);
  for (const s of [-1, 1]) P.lathe(s * 0.17, top + 0.04, 0, [[0.13, 0], [0.11, 0.26], [0.14, 0.32], [0.09, 0.34]], 7, lin('#b0603f'));
  shopHalo(K, 0, h + 0.38, d / 2 - 0.1, w * 0.62, 0.62, 0.75); P.pop(); K.G.pop(); K.Wl.pop();
}
/** Workshop, step 3: a tall fitting hall with its gable to the front and wide doors on the long assembly bench; beside it an open forge. */
function shopFitting(K, f, seed) {
  const P = K.P, x0 = -1.7, x1 = 3.7, z0 = -2.4, z1 = 2.3, hx = 1.0, hz = -0.05, W = x1 - x0, D = z1 - z0, H = 3.05, rh = 1.95, sy = 0.42, fl = 0.05, bx = [], wall = tint('swall', '#4b4540'), RED = lin('#a4432f'), TRIM = lin('#ebe3d0'), ROOF = tint('sroof', '#66786c');
  shopYard(K, f, 0.1, 0.55, 4.9, 3.5, seed, mixc(TROD, lin('#7d7568'), 0.3), lin('#5a5650'), 26);
  const dr = { u0: -1.3, u1: 1.3, v0: fl, v1: 2.55 }, gw = { u0: -0.42, u1: 0.42, v0: 3.47, v1: 4.22, dp: 0.1 }, bw = [-1, 1].map((s) => ({ u0: s * 1.65 - 0.6, u1: s * 1.65 + 0.6, v0: 1.4, v1: 2.35, dp: 0.1 })), sw = [-1.1, 1.0].map((u) => ({ u0: u - 0.5, u1: u + 0.5, v0: 1.25, v1: 2.3, dp: 0.1 }));
  const peak = (u) => H + rh * (1 - Math.abs(u) / (W / 2)), BO = { col: wall, seed, batten: 1, v: 0.42, bw: 0.24 };
  for (const [x, z, ry, w, ops, k] of [[hx, z1, 0, W, [dr, gw], 0], [hx, z0, Math.PI, W, bw, 1], [x1, hz, Math.PI / 2, D, sw, 2], [x0, hz, -Math.PI / 2, D, [], 3]]) {
    pushAll(K, x, 0, z, ry);
    if (k === 0) for (const s of [-1, 1]) { P.push(s * (W / 2 + 1.3) / 2, 0, 0.03); shopSill(P, W / 2 - 1.3 + 0.06, -0.2, sy, 0.22, seed + s); P.pop(); } else { P.push(0, 0, 0.03); shopSill(P, w + 0.1, -0.2, sy, 0.22, seed + k); P.pop(); }
    shopBoards(P, w, sy, k < 2 ? peak : H, ops, { ...BO, seed: seed + k, peak: k < 2 }); for (const s of [-1, 1]) P.box(s * (w / 2 - 0.02), (sy + H - 0.12) / 2, 0.03, 0.15, H - sy - 0.12, 0.14, TRIM, { skip: '-y+y' });
    for (const q of ops) if (q === dr) shopFrame(P, q, TRIM, 0.13, 0.22); else { shopFrame(P, q, TRIM, 0.08, 0.07, true); Kit.dressOpening(P, K.G, q, { frame: TRIM, noLintel: true, wall, tag: 1 }); shopCasing(P, q, mulc(TRIM, 0.8)); }
    if (k < 2) P.box(0, H + 0.02, 0.05, W - 0.12, 0.13, 0.07, TRIM, { skip: '-z' }); popAll(K);
  }
  bx.push(wallBox(x0 - 0.1, hx - 1.3, z1 - 0.12, z1 + 0.16), wallBox(hx + 1.3, x1 + 0.1, z1 - 0.12, z1 + 0.16), wallBox(x0 - 0.1, x1 + 0.1, z0 - 0.12, z0 + 0.12), wallBox(x1 - 0.12, x1 + 0.12, z0, z1), wallBox(x0 - 0.12, x0 + 0.12, z0, z1));
  // the roof, with a louvred lantern along the ridge that lets the heat and the glue pot's smell out
  shopGable(P, x0, x1, z0, z1, H, rh, 'z', { col: ROOF, seed, th: 0.045, rag: 0.25, step: true, v: 0.32, moss: 0.1, trim: TRIM, rows: 6, cols: 9 });
  P.push(hx, H + rh, hz); for (const s of [-1, 1]) { P.quad([s * 0.46, -0.34, 1.25], [s * 0.46, 0.43, 1.25], [s * 0.46, 0.43, -1.25], [s * 0.46, -0.34, -1.25], mulc(wall, 0.8)); for (const t of [-1, 1]) P.quad([0, 0, t * 1.25], [s * 0.46, -0.34, t * 1.25], [s * 0.46, 0.43, t * 1.25], [0, 0.43, t * 1.25], wall); for (let i = 0; i < 3; i++) P.box(s * 0.48, 0.07 + i * 0.13, 0, 0.1, 0.03, 2.3, toneOf(TRIM, hash(i, s), 0.15), { rz: s * -0.6, skip: '-z+z-y' }); for (const z of [-1.24, 1.24]) P.box(s * 0.47, 0.18, z, 0.08, 0.5, 0.09, TRIM); } P.pop();
  shopGable(P, hx - 0.46, hx + 0.46, hz - 1.25, hz + 1.25, H + rh + 0.43, 0.36, 'z', { col: ROOF, seed: seed + 9, th: 0.04, step: true, v: 0.3, trim: TRIM, rows: 2, cols: 4, oe: 0.2, ov: 0.15 });
  for (const z of [hz - 0.6, hz + 1.2]) { P.box(hx, H - 0.02, z, W - 0.1, 0.17, 0.15, WOOD_D); P.box(hx, H + rh / 2, z, 0.13, rh, 0.13, WOOD_D); for (const s of [-1, 1]) P.beam([hx + s * 1.3, H, z], [hx + s * 0.02, H + rh * 0.62, z], 0.09, WOOD_D); }
  // the wide doors folded back on the front wall, and the hoist over them
  for (const s of [-1, 1]) { P.push(hx + s * 1.36 - (s < 0 ? 1.2 : 0), 2.52, z1 + 0.17); shopLeaf(P, 1.2, 2.42, tint('sdoor', '#b58a3e'), seed + s, { brace: true, straps: true, ring: true, right: s < 0, one: true }); P.pop(); }
  P.box(hx, H + rh - 0.42, z1 + 0.55, 0.17, 0.2, 1.7, WOOD_D); P.beam([hx, H + rh - 1.0, z1 + 0.05], [hx, H + rh - 0.5, z1 + 0.85], 0.1, WOOD_D);
  { const hy = H + rh - 0.52, zz = z1 + 1.2; P.box(hx, hy - 0.08, zz, 0.04, 0.2, 0.04, PAL.iron); P.box(hx, hy - 0.28, zz, 0.12, 0.26, 0.2, lin('#8a5a34')); for (const s of [-1, 1]) P.box(hx, hy - 0.8, zz + s * 0.07, 0.025, 0.85, 0.025, PAL.rope); P.box(hx, hy - 1.28, zz, 0.12, 0.24, 0.18, lin('#8a5a34')); P.box(hx, hy - 1.47, zz, 0.035, 0.18, 0.035, PAL.iron); P.box(hx + 0.05, hy - 1.56, zz, 0.13, 0.035, 0.035, PAL.iron); spar(P, [hx, hy - 0.3, zz], [hx + 1.5, 1.5, z1 + 0.24], 0.022, PAL.rope); P.box(hx + 1.5, 1.45, z1 + 0.25, 0.05, 0.24, 0.05, PAL.iron); }
  // the floor and the ramp up to it
  shopFloor(P, x0 + 0.02, x1 - 0.02, z0 + 0.02, z1 - 0.1, fl, toneOf(WOOD_L, 0.25), seed); P.quad([hx - 1.3, -0.06, z1 + 0.6], [hx + 1.3, -0.06, z1 + 0.6], [hx + 1.3, fl, z1 - 0.12], [hx - 1.3, fl, z1 - 0.12], toneOf(PAL.stoneL, 0.3));
  // the long assembly bench across the back: a ship's wheel in hand, a run of brass fittings, two vices
  P.push(hx, 0, z0 + 0.62); shopBench(P, W - 0.35, 0.92, 0.94, fl, lin('#b48a5c'), seed); shopVice(P, -1.75, 0.94, 0.44); shopVice(P, 1.9, 0.94, 0.44); shopWheel(P, 0, 1.6, -0.36, 0.44); P.box(0, 0.98, -0.3, 0.7, 0.08, 0.2, WOOD_D);
  for (let i = 0; i < 5; i++) { const x = 0.55 + i * 0.2, y = 0.94; if (i % 2) { P.box(x, y + 0.03, 0.12, 0.05, 0.06, 0.05, PAL.brass, { skip: '-y+y' }); P.box(x, y + 0.07, 0.12, 0.05, 0.035, 0.24, PAL.brass); } else { P.box(x, y + 0.05, 0.12, 0.03, 0.1, 0.03, PAL.brass, { skip: '-y+y' }); P.lathe(x, y + 0.1, 0.12, [[0.03, 0], [0.075, 0.05], [0.07, 0.09]], 6, PAL.brass); } }
  P.push(-0.9, 0.94, 0.1, 0.25); P.box(0, 0.05, 0, 0.36, 0.1, 0.11, lin('#a8713f')); P.box(0.05, 0.13, 0, 0.05, 0.08, 0.04, WOOD_D); P.pop(); P.push(-2.2, 0.94, -0.1); P.box(0, 0.12, 0, 0.36, 0.24, 0.34, toneOf(WOOD, 0.6)); P.pop(); P.push(1.3, 0.94, -0.2); P.lathe(0, 0, 0, [[0.13, 0], [0.13, 0.17], [0, 0.17]], 7, lin('#3f6f8a')); P.pop(); P.pop();
  bx.push(wallBox(x0 + 0.15, x1 - 0.15, z0 + 0.1, z0 + 1.12));
  // tools between the windows and along the left wall over a chest of drawers; a pillar drill and planks on the right
  P.push(x0 + 0.05, 0, 0.35, Math.PI / 2); shopBoards(P, 2.5, 1.25, 2.4, [], { col: lin('#d8c79e'), seed: seed + 4, flat: true, v: 0.16, bw: 0.35 }); [['saw', -1.0], ['axe', -0.6], ['hammer', -0.2], ['mallet', 0.18], ['brace', 0.52], ['chisel', 0.82], ['chisel', 0.96]].forEach(([k, x]) => shopTool(P, k, x, 2.3));
  P.box(0, 0.5, 0.24, 2.3, 0.9, 0.44, toneOf(WOOD, 0.4)); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { P.box(-0.84 + i * 0.56, 0.3 + j * 0.4, 0.475, 0.5, 0.34, 0.03, toneOf(WOOD_L, hash(i, j, 4)), { skip: '-z' }); P.box(-0.84 + i * 0.56, 0.3 + j * 0.4, 0.5, 0.13, 0.04, 0.03, PAL.brass, { skip: '-z-x+x' }); } shopLog(P, [-0.6, 1.02, 0.22], [0.5, 1.02, 0.28], 0.07, 0.05, CHIP); P.pop(); bx.push(wallBox(x0, x0 + 0.56, -0.85, 1.55));
  { const c = lin('#3f5a4a'), X = x1 - 0.55, Zp = 0.2; P.box(X, fl + 0.05, Zp, 0.5, 0.1, 0.6, c); P.lathe(X, fl + 0.1, Zp, [[0.07, 0], [0.07, 1.75]], 7, IRON_L); P.box(X - 0.12, 0.95, Zp, 0.42, 0.06, 0.4, c); P.box(X - 0.12, 1.66, Zp, 0.42, 0.3, 0.24, c); P.lathe(X - 0.26, 1.2, Zp, [[0.02, 0], [0.045, 0.1], [0.045, 0.34]], 6, IRON_L); P.push(X - 0.12, 1.7, Zp + 0.16, 0, Math.PI / 2); P.lathe(0, -0.02, 0, [[0.19, 0], [0.25, 0], [0.25, 0.04], [0.19, 0.04]], 10, RED); P.pop(); P.box(X - 0.12, 1.7, Zp + 0.17, 0.44, 0.03, 0.03, RED); P.box(X - 0.12, 1.7, Zp + 0.17, 0.03, 0.44, 0.03, RED); bx.push(wallBox(X - 0.36, x1, Zp - 0.32, Zp + 0.32)); }
  for (let i = 0; i < 6; i++) spar(P, [x1 - 0.62 + (i % 2) * 0.09, fl, 1.15 + i * 0.13], [x1 - 0.16, 2.55 + 0.35 * hash(i, 4), 1.2 + i * 0.12], 0.045, toneOf(i % 2 ? WOOD_L : DRIFT, hash(i, 2), 0.35), 0.13); bx.push(wallBox(x1 - 0.72, x1, 1.05, 1.9));
  // the forge: brick at the back, a low wall on the weather side, open to the front, the hearth and its bellows, anvil, quench tub
  const fx = -4.5, fz = 0.95, br = lin('#8b5342'), yr = (x) => 1.98 + (x - fx) * 0.27;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const a = fx + i * 0.7, c = z0 + j * 0.67; P.quad([a + 0.015, 0.0, c + 0.655], [a + 0.685, 0.0, c + 0.655], [a + 0.685, 0.0, c + 0.015], [a + 0.015, 0.0, c + 0.015], toneOf(lin('#8d877b'), hash(i, j, 5), 0.3)); } P.box((fx + x0) / 2, -0.07, (z0 + fz) / 2, x0 - fx, 0.12, fz - z0, mulc(PAL.stoneD, 0.6), { skip: '-y' });
  shopBrickBox(P, fx - 0.1, x0, z0 - 0.08, z0 + 0.14, -0.2, 1.84, { col: br, seed: seed + 6, skip: 0.52, no: 'r' }); P.push((fx + x0) / 2, 0, z0 + 0.02, Math.PI); shopBoards(P, x0 - fx, 1.84, (u) => yr((fx + x0) / 2 - u) - 0.04, [], { col: wall, seed, v: 0.3 }); P.pop();
  shopBrickBox(P, fx - 0.1, fx + 0.12, z0 + 0.14, fz - 0.08, -0.2, 0.92, { col: br, seed: seed + 7, skip: 0.52, no: 'b' }); P.box(fx + 0.01, 0.95, (z0 + fz) / 2, 0.3, 0.07, fz - z0 + 0.1, PAL.stoneL);
  for (const [x, z] of [[fx, fz], [x0 - 0.14, fz]]) post(K, x, z, -0.2, yr(x) - 0.05, 0.16, WOOD_D); post(K, fx, -0.75, 0.95, yr(fx) - 0.05, 0.13, WOOD_D); P.beam([fx - 0.2, yr(fx - 0.2) - 0.1, fz], [x0, yr(x0) - 0.1, fz], 0.14, WOOD_D); P.box(fx, yr(fx) - 0.1, (z0 + fz) / 2, 0.14, 0.14, fz - z0, WOOD_D); P.beam([fx + 0.05, 1.45, fz], [fx + 0.6, yr(fx + 0.6) - 0.12, fz], 0.08, WOOD_D);
  shopCourses(P, [fx - 0.45, yr(fx - 0.45), z0 - 0.35], [fx - 0.45, yr(fx - 0.45), fz + 0.4], [x0, yr(x0), fz + 0.4], [x0, yr(x0), z0 - 0.35], 5, 6, { col: ROOF, seed: seed + 2, th: 0.045, rag: 0.25, step: true, v: 0.32, moss: 0.1 });
  for (const z of [z0 - 0.35, fz + 0.4]) P.beam([fx - 0.47, yr(fx - 0.47) - 0.05, z], [x0, yr(x0) - 0.05, z], 0.06, TRIM, 0.17); P.box(fx - 0.46, yr(fx - 0.46) - 0.06, (z0 + fz) / 2, 0.05, 0.12, fz - z0 + 0.75, mulc(TRIM, 0.85));
  shopHearth(K, -2.78, -1.68, 1.4, 1.0, 5.75, seed + 1);
  P.push(-4.02, 0.98, -1.68, Math.PI / 2); for (const s of [-1, 1]) P.box(0, s * 0.13 + 0.05, -0.1, 0.5, 0.04, 0.6, WOOD, { rx: s * -0.12 }); P.box(0, 0.05, -0.12, 0.44, 0.2, 0.5, lin('#5a2f22')); P.beam([0, 0.05, 0.18], [0, -0.03, 0.62], 0.08, PAL.iron); P.box(0, -0.5, -0.1, 0.4, 0.88, 0.36, WOOD_D); spar(P, [0.2, 0.22, -0.3], [0.32, 0.42, 0.75], 0.045, WOOD_L); P.pop();
  shopAnvil(P, -3.35, -0.2, 0, 0.35); P.lathe(-4.05, 0, 0.35, [[0.26, 0], [0.31, 0.55], [0.27, 0.55], [0.26, 0.45]], 9, toneOf(WOOD, 0.7)); P.lathe(-4.05, 0.47, 0.35, [[0.27, 0], [0, 0.001]], 9, WATER_D); for (const y of [0.12, 0.42]) P.lathe(-4.05, y, 0.35, [[0.285 + y * 0.09, 0], [0.285 + y * 0.09, 0.05]], 9, PAL.iron);
  P.push(x0 - 0.12, 0, -0.35, -Math.PI / 2); P.box(0, 1.8, 0.03, 1.2, 0.07, 0.05, WOOD); for (const [k, x] of [['tongs', -0.4], ['hammer', -0.05], ['tongs', 0.35]]) shopTool(P, k, x, 1.78); P.pop();
  bx.push(wallBox(fx - 0.12, x0, z0 - 0.1, z0 + 0.16), wallBox(fx - 0.14, fx + 0.14, z0, fz + 0.08), wallBox(-3.52, -2.04, z0, -1.1), wallBox(-4.38, -3.52, z0, -1.35), wallBox(-3.62, -3.05, -0.45, 0.05), wallBox(-4.36, -3.74, 0.05, 0.66), wallBox(x0 - 0.24, x0, fz - 0.1, fz + 0.1));
  // outside: an anchor against the right-hand wall, a butt, iron bar stock by the forge
  P.push(x1 + 0.32, 0, -0.1, Math.PI / 2, -0.2); P.box(0, 0.72, 0, 0.1, 1.55, 0.1, PAL.iron); P.box(0, 1.28, 0, 0.09, 0.09, 1.0, WOOD_D); for (const s of [-1, 1]) { P.beam([0, 0.0, 0], [s * 0.38, 0.16, 0], 0.1, PAL.iron); P.beam([s * 0.38, 0.16, 0], [s * 0.5, 0.42, 0], 0.09, PAL.iron); P.box(s * 0.47, 0.36, 0.0, 0.05, 0.22, 0.2, PAL.iron, { rz: s * -0.4 }); } P.pop(); P.push(x1 + 0.3, 1.5, -0.1, 0, 0, Math.PI / 2); P.lathe(0, -0.02, 0, [[0.07, 0], [0.12, 0], [0.12, 0.04], [0.07, 0.04]], 8, PAL.iron); P.pop();
  bx.push(wallBox(x1, x1 + 0.72, -0.65, 0.45));
  // light: a lantern over the bench, one on the hoist beam's side of the doors, the fire in the forge
  shopLamp(K, hx, 2.35, -0.6, 0.6); spar(P, [x0 + 0.02, 2.6, z1], [x0 + 0.02, 2.6, z1 + 0.42], 0.04, PAL.iron); shopLamp(K, x0 + 0.02, 2.28, z1 + 0.4, 0.04);
  K.Wl.push(hx, 0, z0 + 0.16); shopHalo(K, 0, 1.6, 0, 2.6, 1.25, 0.45); K.Wl.pop(); shopPool(K, hx, 0, fl + 0.02, 2.5, 1.9, 0.6); shopPool(K, hx, z1 + 1.5, -0.02, 2.0, 1.4, 0.75); shopPool(K, -2.9, -0.4, 0.02, 1.5, 1.2, 0.9); shopPool(K, -3.0, 1.7, -0.02, 1.7, 1.0, 0.5);
  return { boxes: bx, walk: [{ x0, x1, z0, z1: z1 + 0.12, y: fl }, { x0: fx, x1: x0, z0, z1: fz, y: 0 }, { x0: -4.6, x1: 4.8, z0: -2.8, z1: 3.9, y: -0.045 }], spots: { bench: [hx, 0, -0.75], door: [hx - 0.4, 0, z1 + 1.4] }, top: f.y + 6.1 };
}
/** Stone flags over x0..x1, z0..z1, each its own grey, on a dark bed. */
function shopFlags(P, x0, x1, z0, z1, y, seed, col = lin('#8d877b')) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.68)), m = Math.max(1, Math.round((z1 - z0) / 0.62)), w = (x1 - x0) / n, d = (z1 - z0) / m; P.box((x0 + x1) / 2, y - 0.1, (z0 + z1) / 2, x1 - x0, 0.18, z1 - z0, mulc(col, 0.55), { skip: '-y' });
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = x0 + i * w, c = z0 + j * d; P.quad([a + 0.015, y, c + d - 0.015], [a + w - 0.015, y, c + d - 0.015], [a + w - 0.015, y, c + 0.015], [a + 0.015, y, c + 0.015], toneOf(col, hash(i, j, seed), 0.32)); }
}
/** A full sack slumped on the floor at (x, y, z). */
function smokeSack(P, x, y, z, seed, s = 1, n = 6, col = lin('#cdbb93')) { const h = hash(seed, 4); P.push(x, y, z, h * 3, 0, (h - 0.5) * 0.2); P.lathe(0, 0, 0, [[0.21 * s, 0], [0.25 * s, 0.16 * s], [0.18 * s, 0.42 * s], [0.06 * s, 0.5 * s], [0.12 * s, 0.6 * s]], n, toneOf(col, h, 0.25), { sz: 0.8 }); P.pop(); }

/** Smokehouse, step 1: a low thatched shed with its gables open, a gap along the ridge for the smoke, and two tiers of fish over a fire pit. */
function smokeShed(K, f, seed) {
  const P = K.P, X = 2.1, Z = 1.7, H = 1.66, hr = 3.12, sl = (hr - H) / X, bx = [], dk = toneOf(DRIFT_D, 0.55);
  shopYard(K, f, 0, 0.35, 2.9, 2.7, seed, mixc(TROD, lin('#6b6052'), 0.35), lin('#4c443c'));
  for (const s of [-1, 1]) {
    for (const [z, i] of [[Z, 1], [-Z, 2]]) { shopPole(K, f, s * X, z, H + 0.04, 0.09, i + s, s * 0.05, 0); shopLash(P, s * X, H - 0.02, z); shopLog(P, [s * (X + 0.42), H - 0.3, z], [-s * 0.16, hr + 0.12, z], 0.055, 0.045, DRIFT); bx.push(wallBox(s * X - 0.12, s * X + 0.12, z - 0.12, z + 0.12)); }
    shopLog(P, [s * X, H, -Z - 0.4], [s * X, H + 0.02, Z + 0.4], 0.07, 0.075, dk); shopLog(P, [s * 0.52, hr - 0.4, -Z - 0.3], [s * 0.52, hr - 0.4, Z + 0.3], 0.045, 0.045, dk);
    // walls of odd boards at the sides, to keep the wind off the smoke
    P.push(s * (X + 0.03), 0, 0, s * Math.PI / 2); shopBoards(P, 2 * Z - 0.16, -0.14, 1.52, [], { col: DRIFT, seed: seed + s, v: 0.5, rag: 0.12, bw: 0.26 }); for (const y of [0.35, 1.2]) P.box(0, y, -0.05, 2 * Z - 0.1, 0.09, 0.05, DRIFT_D); P.pop(); bx.push(wallBox(s * X - 0.1, s * X + 0.12, -Z, Z));
    // the thatch, stopping short of the ridge
    const T = { col: THATCH, seed: seed + s * 2, th: 0.12, rag: 0.55, v: 0.3, moss: s > 0 ? 0.1 : 0, under: mulc(THATCH, 0.34) }, e = X + 0.52, ye = H - 0.52 * sl + 0.06, xr = 0.3, yr = hr - 0.3 * sl + 0.06, E = Z + 0.5;
    if (s > 0) shopCourses(P, [e, ye, E], [e, ye, -E], [xr, yr, -E], [xr, yr, E], 5, 7, T); else shopCourses(P, [-e, ye, -E], [-e, ye, E], [-xr, yr, E], [-xr, yr, -E], 5, 7, T);
    // the raised cap over the gap
    const C = [s * 0.62, hr + 0.1, E - 0.25], D = [s * 0.62, hr + 0.1, 0.25 - E], R = [0, hr + 0.5, 0.25 - E], S = [0, hr + 0.5, E - 0.25]; if (s > 0) shopCourses(P, C, D, R, S, 2, 6, T); else shopCourses(P, D, C, S, R, 2, 6, T);
    for (const z of [-1.3, 0, 1.3]) shopLog(P, [s * 0.36, hr - 0.32, z], [s * 0.3, hr + 0.3, z], 0.035, 0.035, DRIFT_D, 5);
  }
  shopLog(P, [0, hr + 0.52, -Z - 0.3], [0, hr + 0.52, Z + 0.3], 0.1, 0.1, mulc(THATCH, 0.78), 7); for (let i = 0; i < 4; i++) { const z = -1.35 + i * 0.9; for (const s of [-1, 1]) spar(P, [s * 0.34, hr + 0.36, z - s * 0.1], [-s * 0.08, hr + 0.68, z + s * 0.08], 0.035, DRIFT_D); }
  for (const z of [Z, -Z]) { shopLog(P, [-1.46, H + 0.42, z], [1.46, H + 0.42, z], 0.055, 0.055, dk); shopLog(P, [0, H + 0.42, z], [0, hr + 0.45, z], 0.045, 0.045, DRIFT); }
  // the rack over the fire: four posts, two tiers of bars
  const rx = 0.78, z0 = -0.72, z1 = 0.52;
  for (const x of [-rx, rx]) for (const z of [z0, z1]) shopLog(P, [x * 1.12, -0.2, z * 1.1], [x, 2.36, z], 0.05, 0.042, DRIFT_D); for (const y of [2.28, 1.74]) for (const x of [-rx, rx]) shopLog(P, [x, y, z0 - 0.16], [x, y, z1 + 0.16], 0.035, 0.035, DRIFT);
  for (let t = 0; t < 2; t++) for (let i = 0; i < 4; i++) { const z = z0 + 0.06 + (z1 - z0 - 0.12) * i / 3; smokeBar(P, -rx - 0.14, z, rx + 0.14, z, (t ? 2.32 : 1.78), 5, 0, seed + t * 9 + i, 1, t ? 0.35 : 0); }
  // the fire pit
  const cz = -0.1; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, h = hash(i, seed); P.push(Math.cos(a) * 0.56, -0.08, cz + Math.sin(a) * 0.52, a + h); P.lathe(0, 0, 0, [[0.15 + 0.03 * h, 0], [0.16 + 0.03 * h, 0.12], [0.09, 0.22 + 0.05 * h], [0, 0.24 + 0.05 * h]], 5, toneOf(PAL.stoneD, h, 0.4)); P.pop(); }
  shopEmbers(K, 0, 0.03, cz, 0.84, 0.76, seed, 9); for (const [a, h] of [[0.4, 0.08], [2.0, 0.13], [3.4, 0.1]]) shopLog(P, [Math.cos(a) * 0.5, h, cz + Math.sin(a) * 0.5], [-Math.cos(a) * 0.22, h + 0.1, cz - Math.sin(a) * 0.22], 0.06, 0.05, mixc(WOOD_D, COAL, 0.5), 5);
  bx.push(wallBox(-rx - 0.08, rx + 0.08, z0 - 0.06, z1 + 0.06));
  // by the walls: cord wood under the eaves, the salt tub, a box of the morning's catch, a splitting board on a stump
  P.push(X + 0.42, -0.08, 0.1, Math.PI / 2); shopStack(P, 2.5, 0.85, 0.5, seed); P.pop(); bx.push(wallBox(X + 0.1, X + 0.72, -1.2, 1.4));
  P.lathe(-1.95, -0.1, 2.35, [[0.3, 0], [0.27, 0.72], [0, 0.72]], 8, toneOf(WOOD, 0.5)); P.box(-1.95, 0.65, 2.35, 0.78, 0.07, 0.5, WOOD_L, { ry: 0.2 }); P.push(-2.0, 0.7, 2.35, 0.2, -Math.PI / 2); smokeFish(P, 0, 0.18, 0, 0, 5, 0.95, 0.9); P.pop(); P.box(-1.7, 0.7, 2.42, 0.28, 0.015, 0.05, IRON_L, { ry: 0.6 }); bx.push(wallBox(-2.34, -1.56, 2.08, 2.62));
  P.push(-2.62, -0.05, 1.7, 0.5); Kit.prop.fishBox(P, 3); for (let i = 0; i < 3; i++) P.box(-0.14 + i * 0.13, 0.26, 0, 0.09, 0.05, 0.3, toneOf(lin('#9fb4bd'), hash(i, 3), 0.4), { ry: 0.3 * i - 0.3 }); P.pop();
  shopPool(K, 0, cz, -0.02, 2.0, 1.9, 0.8); shopHalo(K, 0, 0.35, z1 + 0.02, 0.8, 0.55, 0.55); K.Wl.push(0, 0, 0, Math.PI); shopHalo(K, 0, 0.35, -z0 + 0.02, 0.8, 0.55, 0.55); K.Wl.pop();
  shopLamp(K, -1.35, 1.75, Z + 0.02, 0.1);
  return { boxes: bx, walk: [{ x0: -2.6, x1: 2.6, z0: -2.1, z1: 2.8, y: -0.045 }], spots: { racks: [0, 0, 1.15], fire: [0, 0, 1.15], door: [0, 0, 2.6] }, top: f.y + hr + 0.7 };
}

/** The brick smoke room at local x cx: a tall chamber with fish on rails inside, a louvred vent on its tiled roof, and the firebox at its left side. */
function smokeTower(K, f, cx, seed, H, bx) {
  const { P, G, Wl } = K, X = 1.38, Z = 1.32, br = lin('#96604d'), TILE = lin('#9c5a44'), DOOR = lin('#5d7f6a'), sy = 0.34, fl = 0.05, sooty = (u, y) => Math.max(0, (y - H + 0.9)) * 0.5, dr = { u0: -0.6, u1: 0.6, v0: fl, v1: 2.06 };
  pushAll(K, cx, 0, 0);
  for (const [x, z, ry, W, ops, k] of [[0, Z, 0, 2 * X, [dr], 0], [0, -Z, Math.PI, 2 * X, [], 1], [X, 0, Math.PI / 2, 2 * Z, [], 2], [-X, 0, -Math.PI / 2, 2 * Z, [], 3]]) {
    P.push(x, 0, z, ry); shopBricks(P, W, sy, H, ops, { col: br, seed: seed + k, h: 0.21, bw: 0.47, skip: 0.52, soot: sooty });
    if (k === 0) for (const s of [-1, 1]) { P.push(s * (X + 0.6) / 2, 0, 0.03); shopSill(P, X - 0.6 + 0.06, -0.2, sy, 0.22, seed + s); P.pop(); } else { P.push(0, 0, 0.03); shopSill(P, W + 0.08, -0.2, sy, 0.22, seed + k); P.pop(); }
    // corbelled courses under the eaves, an iron tie at the middle of each wall
    P.box(0, H - 0.28, 0.03, W + 0.06, 0.1, 0.06, toneOf(br, 0.8), { skip: '-z' }); P.box(0, H - 0.1, 0.06, W + 0.12, 0.2, 0.12, toneOf(br, 0.35), { skip: '-z' });
    if (k !== 2) for (const a of [-0.8, 0.8]) P.box(0, H - 0.68, 0.035, 0.05, 0.44, 0.03, PAL.iron, { rz: a, skip: '-z' });
    P.pop();
  }
  // the room inside, black with smoke, and the thickness of its doorway
  const q = X - 0.2, r = Z - 0.2, s1 = mixc(br, PAL.soot, 0.72), s2 = mixc(br, PAL.soot, 0.9), wq = (a, b) => P.gquad([a[0], fl, a[1]], [b[0], fl, b[1]], [b[0], H + 0.1, b[1]], [a[0], H + 0.1, a[1]], s1, s1, s2, s2);
  wq([-q, -r], [q, -r]); wq([q, -r], [q, r]); wq([-q, r], [-q, -r]); wq([q, r], [0.6, r]); wq([-0.6, r], [-q, r]); P.quad([0.6, dr.v1, r], [-0.6, dr.v1, r], [-0.6, H, r], [0.6, H, r], s2);
  for (const s of [-1, 1]) P.quad([s * 0.6, fl, Z], [s * 0.6, dr.v1, Z], [s * 0.6, dr.v1, r], [s * 0.6, fl, r], mulc(br, 0.6)); P.quad([-0.6, dr.v1, Z], [0.6, dr.v1, Z], [0.6, dr.v1, r], [-0.6, dr.v1, r], mulc(br, 0.45));
  shopFlags(P, -q, q, -r, Z + 0.06, fl, seed, lin('#7d7064'));
  for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.2; P.box(Math.sin(a) * 0.98, dr.v1 - 0.72 + Math.cos(a) * 0.86, Z + 0.03, 0.17, 0.27, 0.07, toneOf(lin('#b07c64'), hash(i, seed), 0.3), { rz: -a, skip: '-z' }); }   // a shallow arch of brick over the door
  // the fish: three tiers of rails down each side, two across the back, clear down the middle
  for (const s of [-1, 1]) { for (const z of [-0.95, 0.9]) P.box(s * 0.72, 1.42, z, 0.07, 2.76, 0.07, WOOD_D, { skip: '-y+y' }); for (const [y, i] of [[2.72, 0], [2.14, 1], [1.56, 2]]) { smokeBar(P, s * 0.9, -1.1, s * 0.9, 1.1, y, 6, Math.PI / 2, seed + i + s * 5, 1.05, i === 2 ? 0.3 : 0); if (i) spar(P, [s * 0.72, y - 0.05, -1.1], [s * 0.72, y - 0.05, 1.1], 0.05, WOOD_D); } }
  for (const [y, i] of [[2.5, 0], [1.9, 1]]) smokeBar(P, -0.7, -0.98, 0.7, -0.98, y, 5, 0, seed + 30 + i, 1.1);
  P.push(-0.62, dr.v1 - 0.02, Z + 0.05, -Math.PI / 2 - 0.12); shopLeaf(P, 1.14, 1.96, DOOR, seed, { brace: true, straps: true, ring: true }); P.pop();
  // the roof: four tiled slopes up to the vent, its louvres, a cap and an iron fish for the wind
  const e = 0.42, u = 0.44, yt = H + 1.12, sl = (yt - H) / (X + 0.02 - u), ye = H - e * sl * 0.55, RT = { col: TILE, seed, th: 0.055, rag: 0.12, step: true, v: 0.34, moss: 0.07, under: s2 }, cn = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
  for (let k = 0; k < 4; k++) { const a = cn[k], b = cn[(k + 1) % 4]; shopCourses(P, [a[0] * (X + e), ye, a[1] * (Z + e)], [b[0] * (X + e), ye, b[1] * (Z + e)], [b[0] * u, yt, b[1] * u], [a[0] * u, yt, a[1] * u], 5, 5, { ...RT, seed: seed + k * 3 }); P.beam([a[0] * (X + e), ye + 0.04, a[1] * (Z + e)], [a[0] * u, yt + 0.03, a[1] * u], 0.14, mulc(TILE, 0.75), 0.1); }
  for (const [x, z, sx, sz] of [[0, Z + e - 0.03, 2 * (X + e), 0.05], [0, -Z - e + 0.03, 2 * (X + e), 0.05], [X + e - 0.03, 0, 0.05, 2 * (Z + e)], [-X - e + 0.03, 0, 0.05, 2 * (Z + e)]]) P.box(x, ye - 0.09, z, sx, 0.13, sz, mulc(PAL.trim, 0.8));
  P.box(0, yt + 0.32, 0, 0.7, 0.75, 0.7, COAL, { skip: '-y+y' }); P.box(0, yt + 0.02, 0, 1.0, 0.09, 1.0, PAL.trim);
  for (let k = 0; k < 4; k++) { P.push(0, yt, 0, k * Math.PI / 2); P.box(0.4, 0.36, 0.4, 0.11, 0.66, 0.11, PAL.trim, { skip: '-y+y' }); for (let i = 0; i < 3; i++) P.box(0, 0.16 + i * 0.18, 0.39, 0.72, 0.03, 0.17, toneOf(DOOR, hash(i, k), 0.2), { rx: 0.65, skip: '-x+x' }); P.pop(); }
  P.push(0, yt + 0.68, 0, Math.PI / 4); P.lathe(0, 0, 0, [[0, 0], [0.92, 0], [0.92, 0.05], [0.1, 0.52], [0, 0.56]], 4, TILE); P.pop(); P.lathe(0, yt + 1.18, 0, [[0.03, 0], [0.025, 0.62]], 5, PAL.iron); P.lathe(0, yt + 1.3, 0, [[0, 0], [0.07, 0.07], [0, 0.14]], 6, PAL.brass);
  P.push(0, yt + 1.72, 0, 0.6); P.tri([-0.36, 0, 0], [-0.05, 0.13, 0], [0.26, 0, 0], PAL.brass); P.tri([-0.36, 0, 0], [-0.05, -0.12, 0], [0.26, 0, 0], mulc(PAL.brass, 0.8)); P.tri([0.2, 0, 0], [0.42, 0.13, 0], [0.42, -0.13, 0], PAL.brass); P.pop();
  // the firebox: a brick arch with the fire in it, its iron door swung back, a sloping stone cap into the wall
  const fx = -X - 0.56, FZ = 0.86, hole = { u0: -0.29, u1: 0.29, v0: 0.3, v1: 0.84 };
  shopBrickBox(P, fx - 0.55, fx + 0.6, -0.4, FZ, -0.2, 1.16, { col: br, seed: seed + 8, skip: 0.3, no: 'r', ops: { f: [hole] }, soot: (a, y) => (Math.abs(a) < 0.45 && y > 0.6 ? 0.55 : 0) });
  P.push(fx, 0, FZ); P.box(0, 0.27, -0.28, 0.58, 0.05, 0.56, COAL); P.box(0, 0.57, -0.55, 0.6, 0.56, 0.03, COAL); for (const s of [-1, 1]) P.quad([s * 0.29, 0.3, 0], [s * 0.29, 0.84, 0], [s * 0.29, 0.84, -0.55], [s * 0.29, 0.3, -0.55], mixc(br, COAL, 0.6)); P.quad([-0.29, 0.84, 0], [0.29, 0.84, 0], [0.29, 0.84, -0.55], [-0.29, 0.84, -0.55], COAL);
  for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.32; P.box(Math.sin(a) * 0.42, 0.52 + Math.cos(a) * 0.4, 0.03, 0.15, 0.17, 0.06, toneOf(lin('#b07c64'), hash(i, seed, 2), 0.3), { rz: -a, skip: '-z' }); } P.box(0, 0.25, 0.07, 0.78, 0.07, 0.2, PAL.stoneL);
  P.push(-0.33, 0.57, 0.04, -Math.PI / 2 - 0.5); P.box(0.27, 0, 0, 0.54, 0.5, 0.04, PAL.iron); P.box(0.46, 0, 0.05, 0.04, 0.14, 0.05, PAL.brass); P.pop(); P.pop();
  G.push(fx, 0, FZ - 0.28); P.push(fx, 0, FZ - 0.28); shopEmbers({ P, G }, 0, 0.35, 0, 0.5, 0.46, seed, 7); shopLog(P, [-0.2, 0.42, -0.1], [0.16, 0.47, 0.12], 0.055, 0.05, mixc(WOOD_D, COAL, 0.5), 5); P.pop(); G.pop();
  P.quad([fx - 0.65, 1.13, FZ + 0.1], [-X + 0.02, 1.62, FZ + 0.1], [-X + 0.02, 1.62, -0.5], [fx - 0.65, 1.13, -0.5], PAL.stoneL); for (const z of [FZ + 0.1, -0.5]) P.quad([fx - 0.65, 1.02, z], [-X + 0.02, 1.02, z], [-X + 0.02, 1.62, z], [fx - 0.65, 1.13, z], mulc(PAL.stone, 0.9)); P.quad([fx - 0.65, 1.02, FZ + 0.1], [fx - 0.65, 1.02, -0.5], [fx - 0.65, 1.13, -0.5], [fx - 0.65, 1.13, FZ + 0.1], mulc(PAL.stone, 0.8));
  // cord wood behind the firebox and against the back wall, under a board
  P.push(fx + 0.02, -0.08, -0.92, -Math.PI / 2); shopStack(P, 0.86, 1.0, 1.05, seed + 1); P.pop(); P.push(0, -0.08, -Z - 0.36, Math.PI); shopStack(P, 2.4, 1.05, 0.5, seed + 2, 's'); P.box(0, 1.2, 0.02, 2.7, 0.05, 0.75, toneOf(DRIFT, 0.4), { rx: 0.12 }); for (const s of [-1, 1]) P.box(s * 1.27, 0.58, 0.18, 0.08, 1.22, 0.08, WOOD_D); P.pop();
  // light: the fire's glow out of the firebox, a red warmth in the room, a lantern by the door
  shopHalo(K, fx, 0.56, FZ + 0.12, 0.62, 0.55, 0.8); shopPool(K, fx, FZ + 0.75, -0.02, 0.95, 0.85, 0.9); shopPool(K, 0, 0, fl + 0.02, 0.62, 1.2, 0.55); shopHalo(K, 0, 1.0, -r + 0.05, 1.05, 1.1, 0.32); spar(P, [0.95, 2.36, Z], [0.95, 2.36, Z + 0.36], 0.04, PAL.iron); shopLamp(K, 0.95, 2.04, Z + 0.34, 0.04); shopPool(K, 0.6, Z + 1.1, -0.02, 1.5, 1.05, 0.55);
  popAll(K); const B = (a, b, c, d) => bx.push(wallBox(cx + a, cx + b, c, d));
  B(-X - 0.06, -0.6, r, Z + 0.1); B(0.6, X + 0.06, r, Z + 0.1); B(-X - 0.1, X + 0.1, -Z - 0.72, -r); B(-X - 0.1, -0.68, -Z, Z); B(0.68, X + 0.1, -Z, Z); B(-0.8, -0.64, Z, Z + 1.16); B(fx - 0.66, -X, -0.5, FZ + 0.1); B(fx - 0.56, -X, -1.42, -0.4);
  return yt + 1.9;
}
/** Smokehouse, step 2: the brick smoke room alone, with a chopping block and the salt barrel by it. */
function smokeHouse(K, f, seed) {
  const P = K.P, cx = 0.35, bx = [];
  shopYard(K, f, 0.05, 0.5, 3.2, 3.0, seed, mixc(TROD, lin('#6b6052'), 0.35), lin('#4c443c')); const top = smokeTower(K, f, cx, seed, 3.35, bx);
  P.box(cx, -0.03, 1.72, 1.5, 0.12, 0.7, toneOf(PAL.stoneL, 0.3));
  P.push(-0.5, 0, 0.1); P.lathe(-2.1, -0.1, 2.0, [[0.27, 0], [0.25, 0.52], [0, 0.52]], 8, toneOf(WOOD, 0.6)); spar(P, [-2.1, 0.44, 2.0], [-1.86, 0.84, 2.14], 0.04, lin('#a8713f')); P.box(-2.1, 0.47, 2.0, 0.05, 0.16, 0.2, IRON_L, { ry: 1.0 }); for (let i = 0; i < 4; i++) shopLog(P, [-1.75 - i * 0.24, 0.02, 2.62 + (i % 2) * 0.14], [-1.45 - i * 0.2, 0.05, 2.36 + (i % 2) * 0.2], 0.075, 0.07, toneOf(i % 2 ? CHIP : WOOD, hash(i, 4), 0.3), 5); P.pop(); bx.push(wallBox(-2.85, -2.35, 1.85, 2.35));
  prop(K, 'barrel', cx + 1.72, 1.55, 0, f, 6); P.lathe(cx + 1.72, 0.91, 1.55, [[0.26, 0], [0.12, 0.09], [0, 0.12]], 8, SALT); prop(K, 'fishBox', cx + 1.62, 2.3, 0.35, f, 7); bx.push(wallBox(cx + 1.36, cx + 2.08, 1.2, 1.92));
  return { boxes: bx, walk: [{ x0: cx - 1.2, x1: cx + 1.2, z0: -1.15, z1: 1.4, y: 0.05 }, { x0: cx - 0.75, x1: cx + 0.75, z0: 1.37, z1: 2.07, y: 0.03 }, { x0: -3.0, x1: 3.0, z0: -2.3, z1: 3.3, y: -0.045 }], spots: { racks: [cx + 0.1, 0, 2.05], fire: [cx - 1.94, 0, 1.55], door: [cx + 0.25, 0, 2.85] }, top: f.y + top };
}
/** Smokehouse, step 3: the same smoke room with a long tiled wing beside it: the salting bench under cover, then the dry store. */
function smokeCuring(K, f, seed) {
  const { P, G } = K, cx = -1.8, bx = [], x0 = cx + 1.38, xm = 1.85, x1 = 4.05, zb = -1.45, zf = 1.4, H = 2.42, rh = 1.2, br = lin('#96604d'), TILE = lin('#9c5a44'), TRIM = lin('#ebe3d0'), GRN = lin('#5d7f6a'), hz = (zb + zf) / 2, D = zf - zb;
  shopYard(K, f, -0.15, 0.4, 4.0, 2.75, seed, mixc(TROD, lin('#6b6052'), 0.35), lin('#e9e4d6'), 26); const top = smokeTower(K, f, cx, seed, 3.7, bx); P.box(cx, -0.03, 1.72, 1.5, 0.12, 0.7, toneOf(PAL.stoneL, 0.3));
  // the wing's roof, running into the smoke room's wall
  shopGable(P, x0 + 0.28, x1, zb, zf, H, rh, 'x', { col: TILE, seed: seed + 4, th: 0.055, rag: 0.12, step: true, v: 0.34, moss: 0.08, trim: TRIM, rows: 5, cols: 8, oe: 0.45, ov: 0.3, under: lin('#5a4030') });
  // the salting bay: posts and a beam in front, boards at the back, flags underfoot
  shopFlags(P, x0, xm, zb, zf + 0.25, 0.02, seed); for (const x of [x0 + 0.12, xm - 0.06]) { post(K, x, zf - 0.05, -0.15, H, 0.16, WOOD_D); P.box(x, 0.1, zf - 0.05, 0.28, 0.24, 0.28, PAL.stoneL); } P.box((x0 + x1) / 2, H - 0.09, zf - 0.05, x1 - x0, 0.18, 0.15, WOOD_D); for (const [x, s] of [[x0 + 0.16, 1], [xm - 0.1, -1]]) P.beam([x, H - 0.62, zf - 0.05], [x + s * 0.5, H - 0.12, zf - 0.05], 0.09, WOOD_D);
  P.push((x0 + xm) / 2 - 0.09, 0, zb, Math.PI); shopSill(P, xm - x0 + 0.18, -0.2, 0.34, 0.2, seed + 3); shopBoards(P, xm - x0 + 0.18, 0.34, H, [], { col: LIME, seed: seed + 3, v: 0.2, batten: 1 }); P.pop(); for (const s of [0, 1]) P.box((x0 + xm) / 2, 0.9 + s * 0.95, zb + 0.06, xm - x0, 0.09, 0.07, WOOD);
  bx.push(wallBox(x0, xm, zb - 0.14, zb + 0.1), wallBox(xm - 0.16, xm + 0.04, zf - 0.15, zf + 0.05));
  // the salting bench: a trough of salt with fish laid in it, a splitting board and knife, salted fish hung over it to drain
  const bc = (x0 + xm) / 2 + 0.02; P.push(bc, 0, zb + 0.56); shopBench(P, 2.0, 0.78, 0.86, 0.02, WOOD_L, seed, {}); const q = 0.86;
  P.box(-0.42, q + 0.08, 0, 1.06, 0.16, 0.7, toneOf(WOOD, 0.6), { skip: '-y+y' }); P.quad([-0.92, q + 0.1, 0.33], [0.08, q + 0.1, 0.33], [0.08, q + 0.13, -0.33], [-0.92, q + 0.13, -0.33], SALT); for (let i = 0; i < 4; i++) { P.push(-0.8 + i * 0.24, q + 0.14, -0.22, 0.08 * (i - 1.5), -Math.PI / 2); smokeFish(P, 0, 0, 0, 0, 40 + i, 0.95, 0.75); P.pop(); }
  P.box(0.58, q + 0.03, 0.04, 0.62, 0.05, 0.42, CHIP); P.push(0.42, q + 0.08, -0.14, 0.3, -Math.PI / 2); smokeFish(P, 0, 0, 0, 0, 51, 0.9, 1); P.pop(); P.box(0.76, q + 0.07, 0.1, 0.24, 0.015, 0.045, IRON_L, { ry: 0.9 }); P.box(0.84, q + 0.07, -0.02, 0.1, 0.03, 0.035, WOOD_D, { ry: 0.9 }); P.pop();
  bx.push(wallBox(bc - 1.02, bc + 1.02, zb + 0.1, zb + 0.98)); smokeBar(P, x0 + 0.02, zb + 0.42, xm, zb + 0.42, 2.12, 8, 0, seed + 60, 0.95, 0.85); smokeBar(P, x0 + 0.02, zb + 0.95, xm, zb + 0.95, 2.3, 7, 0, seed + 61, 0.95, 0.7);
  P.lathe(xm - 0.42, 0.02, 0.35, [[0.3, 0], [0.34, 0.5], [0.3, 0.5], [0.29, 0.42]], 9, toneOf(WOOD, 0.7)); P.lathe(xm - 0.42, 0.45, 0.35, [[0.3, 0], [0.14, 0.11], [0, 0.15]], 9, SALT); spar(P, [xm - 0.5, 0.5, 0.42], [xm - 0.2, 0.92, 0.22], 0.035, WOOD_L); for (const y of [0.14, 0.4]) P.lathe(xm - 0.42, y, 0.35, [[0.315 + y * 0.05, 0], [0.315 + y * 0.05, 0.045]], 9, PAL.iron); bx.push(wallBox(xm - 0.76, xm, 0.0, 0.7));
  // the dry store: stone to the waist, limewashed boards above, a stable door with its top half open on the shelves
  const sx = (xm + x1) / 2, SW = x1 - xm, ds = { u0: -0.46, u1: 0.46, v0: 0.08, v1: 2.02 }, lv = { u0: -0.42, u1: 0.42, v0: 1.3, v1: 1.95 }, st = 0.82, gab = (u) => H + rh * (1 - Math.abs(u) / (D / 2));
  for (const [x, z, ry, W, ops, k] of [[sx, zf, 0, SW, [ds], 0], [sx, zb, Math.PI, SW, [], 1], [x1, hz, Math.PI / 2, D, [lv], 2]]) {
    P.push(x, 0, z, ry); if (k === 0) for (const s of [-1, 1]) { P.push(s * (SW / 2 + 0.46) / 2, 0, 0.03); shopSill(P, SW / 2 - 0.46 + 0.05, -0.2, st, 0.24, seed + s); P.pop(); } else { P.push(0, 0, 0.03); shopSill(P, W + 0.06, -0.2, st, 0.24, seed + 9 + k); P.pop(); }
    shopBoards(P, W, st, k === 2 ? gab : H, ops, { col: LIME, seed: seed + k, v: 0.2, batten: 1, peak: k === 2 }); for (const s of [-1, 1]) if (!(k === 0 && s < 0)) P.box(s * (W / 2 - 0.02), (st + H - 0.12) / 2, 0.03, 0.13, H - st - 0.12, 0.12, GRN, { skip: '-y+y' });
    for (const o of ops) shopFrame(P, o, GRN, 0.09, 0.14); if (k === 2) { P.quad([lv.u0, lv.v0, -0.1], [lv.u1, lv.v0, -0.1], [lv.u1, lv.v1, -0.1], [lv.u0, lv.v1, -0.1], COAL); for (let i = 0; i < 5; i++) P.box(0, lv.v0 + 0.08 + i * 0.125, -0.02, 0.84, 0.02, 0.13, toneOf(GRN, hash(i, 2), 0.2), { rx: 0.7, skip: '-x+x' }); P.box(0, H + 0.02, 0.05, W - 0.1, 0.12, 0.07, GRN, { skip: '-z' }); }
    P.pop();
  }
  P.push(xm, 0, hz, -Math.PI / 2); shopBoards(P, D, 0, gab, [], { col: LIME, seed: seed + 7, v: 0.22, batten: 1, peak: true }); P.pop();
  P.push(sx - 0.46, 1.06, zf + 0.02); shopLeaf(P, 0.92, 0.96, GRN, seed, { straps: true, one: true }); P.pop(); P.push(sx + 0.48, 2.02, zf + 0.06, -0.35); shopLeaf(P, 0.9, 0.92, GRN, seed + 2, { straps: true, ring: true }); P.pop(); P.box(sx, 1.09, zf, 0.96, 0.06, 0.24, TRIM); P.box(sx, 0.0, zf + 0.25, 1.2, 0.14, 0.5, toneOf(PAL.stoneL, 0.3));
  P.quad([xm + 0.03, 0.9, zb + 0.06], [x1 - 0.03, 0.9, zb + 0.06], [x1 - 0.03, H, zb + 0.06], [xm + 0.03, H, zb + 0.06], lin('#8a7a62')); P.box(sx, 0.62, hz, SW - 0.1, 0.04, D - 0.1, lin('#4a3c2e'));
  for (const y of [1.14, 1.66]) P.box(sx, y, zb + 0.3, SW - 0.1, 0.05, 0.5, WOOD); for (let i = 0; i < 4; i++) { if (i < 3) smokeSack(P, xm + 0.42 + i * 0.6, 1.16, zb + 0.32, i + 3, 0.82, 5); if (i !== 1) P.lathe(xm + 0.36 + i * 0.46, 1.68, zb + 0.32, [[0.13, 0], [0.16, 0.12], [0.12, 0.3], [0.13, 0.33], [0, 0.34]], 7, toneOf(i % 2 ? lin('#a86a48') : lin('#c9b48a'), hash(i, 6), 0.3)); } for (const [x, z, i] of [[-0.4, 0.1, 1], [0.4, -0.05, 2]]) smokeSack(P, sx + x, 0.62, hz + z, i + 8, 1.05);
  bx.push(wallBox(xm - 0.1, x1 + 0.1, zb - 0.1, zf + 0.12)); shopLamp(K, sx - 0.05, 1.98, 0.35, 0.35);
  // outside: dried fish strung along the gable wall, sacks by the door
  P.push(x1 + 0.16, 0, hz, Math.PI / 2); smokeBar(P, -1.2, 0, 1.2, 0, 2.22, 7, 0, seed + 70, 0.95, 0.15); for (const s of [-1, 1]) P.box(s * 1.15, 2.22, -0.08, 0.05, 0.05, 0.2, WOOD_D); P.pop();
  smokeSack(P, x1 - 0.62, -0.04, zf + 0.42, 21, 1.1); smokeSack(P, x1 - 0.38, -0.04, zf + 0.86, 22, 1.0); bx.push(wallBox(x1 - 0.85, x1 - 0.05, zf + 0.12, zf + 1.05));
  shopLamp(K, bc, 1.95, zf - 0.35, 0.32); K.Wl.push(bc, 0, zb + 0.14); shopHalo(K, 0, 1.5, 0, 1.15, 0.85, 0.42); K.Wl.pop(); shopPool(K, bc, 0.25, 0.04, 1.15, 1.2, 0.6); shopPool(K, bc, zf + 1.1, -0.02, 1.5, 0.95, 0.5); K.Wl.push(sx, 0, zb + 0.62); shopHalo(K, 0, 1.55, 0, 0.95, 0.75, 0.45); K.Wl.pop();
  return { boxes: bx, walk: [{ x0: cx - 1.2, x1: cx + 1.2, z0: -1.15, z1: 1.4, y: 0.05 }, { x0: cx - 0.75, x1: cx + 0.75, z0: 1.37, z1: 2.07, y: 0.03 }, { x0, x1: xm, z0: zb, z1: zf + 0.25, y: 0.02 }, { x0: -4.0, x1: 3.9, z0: -2.3, z1: 3.1, y: -0.045 }],
    spots: { racks: [cx + 0.1, 0, 2.05], fire: [cx - 1.94, 0, 1.55], door: [-0.2, 0, 2.9], bench: [bc - 0.3, 0, 0.1] }, top: f.y + top };
}
// Far shells of the two (also the shadow casters near by, so they stand just inside the real walls and leave the open sides open).
function farBox(P, x0, x1, z0, z1, y0, y1, col, skip = '-y') { P.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col, { skip }); }
/** Two roof planes and the gables under them; ridge along 'x' or 'z', ye at the eaves (x0..x1, z0..z1 to the overhang), yr at the ridge; wall: gable colour. */
function farGable(P, x0, x1, z0, z1, ye, yr, ax, col, wall, inset = 0.4) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, dk = mulc(col, 0.86), k = 1 - 0.03;
  if (ax === 'x') { P.quad([x0, ye, z1], [x1, ye, z1], [x1, yr, cz], [x0, yr, cz], col); P.quad([x1, ye, z0], [x0, ye, z0], [x0, yr, cz], [x1, yr, cz], dk); if (wall) for (const x of [x0 + inset, x1 - inset]) P.tri([x, ye, z0], [x, ye, z1], [x, yr * k, cz], wall); }
  else { P.quad([x1, ye, z1], [x1, ye, z0], [cx, yr, z0], [cx, yr, z1], col); P.quad([x0, ye, z0], [x0, ye, z1], [cx, yr, z1], [cx, yr, z0], dk); if (wall) for (const z of [z0 + inset, z1 - inset]) P.tri([x0, ye, z], [x1, ye, z], [cx, yr * k, z], wall); }
}
const farPane = (P, x0, x1, y0, y1, z, col) => P.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col);
function farWorkshop(P, l) {
  if (l === 1) {
    P.quad([-3.0, 2.0, 2.32], [3.0, 2.0, 2.32], [3.0, 3.3, 0.45], [-3.0, 3.3, 0.45], (STYLE ? HC.thatch : THATCH)); P.quad([3.0, 1.73, -2.22], [-3.0, 1.73, -2.22], [-3.0, 3.3, 0.45], [3.0, 3.3, 0.45], mulc((STYLE ? HC.thatch : THATCH), 0.86));
    for (const x of [-2.5, 0, 2.5]) for (const z of [-1.6, 1.6]) P.box(x, z < 0 ? 0.85 : 1.05, z, 0.15, z < 0 ? 1.9 : 2.3, 0.15, DRIFT_D, { skip: '-y+y' }); farPane(P, -2.5, 2.5, 0.2, 1.3, -1.66, DRIFT); farBox(P, -1.8, 1.1, -1.3, -0.7, 0.68, 0.84, DRIFT, '-y');
  } else if (l === 2) {
    farBox(P, -2.62, 2.62, -1.92, 1.92, -0.3, 2.6, tint('swall', '#8a6a4a')); farGable(P, -3.05, 3.05, -2.4, 2.4, 2.29, 4.15, 'x', tint('sroof', '#6f5b48'), tint('swall', '#8a6a4a'));
    farPane(P, -0.7, 0.6, 0, 2.1, 1.96, lin('#33261c')); for (const s of [-1, 1]) farPane(P, s * 1.65 - 0.6, s * 1.65 + 0.6, 1.4, 2.0, 1.96, tint('sdoor', '#3f7476'));
  } else {
    const w = tint('swall', '#4b4540'), g = tint('sroof', '#66786c'), b = lin('#8b5342'), R = tint('sdoor', '#b58a3e');
    farBox(P, -1.6, 3.6, -2.3, 2.2, -0.3, 3.05, w, '-y+y'); farGable(P, -2.1, 4.1, -2.75, 2.65, 2.76, 5.0, 'z', g, w); farBox(P, 0.56, 1.44, -1.28, 1.18, 4.6, 5.42, w, '-y+y'); farGable(P, 0.34, 1.66, -1.45, 1.35, 5.28, 5.79, 'z', g, null);
    farPane(P, -0.3, 2.3, 0, 2.5, 2.24, lin('#2a211a')); farPane(P, -1.55, -0.3, 0.1, 2.5, 2.24, R); farPane(P, 2.3, 3.55, 0.1, 2.5, 2.24, R);
    P.quad([-4.95, 1.86, -2.75], [-4.95, 1.86, 1.35], [-1.7, 2.73, 1.35], [-1.7, 2.73, -2.75], mulc(g, 0.95)); farPane(P, -4.5, -1.7, -0.3, 2.0, -2.4, b); farBox(P, -4.52, -4.4, -2.3, 0.9, -0.3, 0.95, b); farBox(P, -3.12, -2.44, -2.02, -1.34, 0, 5.8, b);
  }
}
function farSmokehouse(P, l) {
  if (l === 1) {
    for (const s of [-1, 1]) { P.quad([s * 2.62, 1.36, 2.2], [s * 2.62, 1.36, -2.2], [s * 0.3, 2.97, -2.2], [s * 0.3, 2.97, 2.2], mulc(THATCH, s > 0 ? 1 : 0.86)); P.quad([s * 0.62, 3.22, 1.95], [s * 0.62, 3.22, -1.95], [0, 3.62, -1.95], [0, 3.62, 1.95], mulc(THATCH, s > 0 ? 1 : 0.86)); farBox(P, s * 2.1 - 0.05, s * 2.1 + 0.05, -1.65, 1.65, -0.3, 1.5, DRIFT); farBox(P, s * 0.78 - 0.04, s * 0.78 + 0.04, -0.7, 0.5, 1.3, 2.3, lin('#8a4f28'), '-y+y'); }
    return;
  }
  const cx = l === 2 ? 0.35 : -1.8, H = l === 2 ? 3.35 : 3.7, b = lin('#875443'), t = lin('#9c5a44'), e = 1.78, yt = H + 1.12, ye = H - 0.27;
  farBox(P, cx - 1.3, cx + 1.3, -1.24, 1.24, -0.3, H, b, '-y+y'); const C = [[-1, 1], [1, 1], [1, -1], [-1, -1]]; for (let k = 0; k < 4; k++) { const p = C[k], q = C[(k + 1) % 4]; P.quad([cx + p[0] * e, ye, p[1] * (e - 0.06)], [cx + q[0] * e, ye, q[1] * (e - 0.06)], [cx + q[0] * 0.44, yt, q[1] * 0.44], [cx + p[0] * 0.44, yt, p[1] * 0.44], mulc(t, k % 2 ? 0.88 : 1)); P.tri([cx + p[0] * 0.64, yt + 0.7, p[1] * 0.64], [cx + q[0] * 0.64, yt + 0.7, q[1] * 0.64], [cx, yt + 1.22, 0], mulc(t, k % 2 ? 0.88 : 1)); }
  farBox(P, cx - 0.42, cx + 0.42, -0.42, 0.42, yt - 0.05, yt + 0.7, lin('#6f8574'), '-y+y'); farPane(P, cx - 0.6, cx + 0.6, 0, 2.2, 1.28, lin('#2a1c18')); farBox(P, cx - 2.45, cx - 1.3, -0.35, 0.8, -0.3, 1.25, b);
  if (l === 3) { farGable(P, -0.4, 4.35, -1.9, 1.85, 2.02, 3.62, 'x', t, null); P.tri([3.95, 2.3, -1.4], [3.95, 2.3, 1.35], [3.95, 3.5, -0.03], LIME); farBox(P, 1.9, 3.98, -1.38, 1.33, -0.3, 2.35, mulc(LIME, 0.9), '-y+y'); farPane(P, -0.6, 1.9, -0.2, 2.35, -1.4, mulc(LIME, 0.8)); farPane(P, -0.38, -0.22, -0.1, 2.35, 1.35, WOOD_D); farPane(P, 2.5, 3.4, 0.1, 1.05, 1.37, lin('#5d7f6a')); }
}
// (end of the workshop and the smokehouse)
function waterQuad(K, x0, x1, z0, z1, y, col = WATER) { K.P.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col); }
/** Stone pool: rim walls 0.35 thick round x0..x1, z0..z1 from deep below up to the rim height, a water surface at wy. */
function pool(K, x0, x1, z0, z1, rim, wy, bottom, col = WATER, seed = 1) {
  const t = 0.35, st = (x, y, z) => mulc(PAL.stone, 0.75 + 0.25 * hash(Math.floor(y / 0.35), Math.floor((x + z) * 1.2), seed));
  K.P.box((x0 + x1) / 2, (rim + bottom) / 2, z0 - t / 2, x1 - x0 + 2 * t, rim - bottom, t, st);
  K.P.box((x0 + x1) / 2, (rim + bottom) / 2, z1 + t / 2, x1 - x0 + 2 * t, rim - bottom, t, st);
  K.P.box(x0 - t / 2, (rim + bottom) / 2, (z0 + z1) / 2, t, rim - bottom, z1 - z0, st);
  K.P.box(x1 + t / 2, (rim + bottom) / 2, (z0 + z1) / 2, t, rim - bottom, z1 - z0, st);
  K.P.box((x0 + x1) / 2, rim + 0.04, z0 - t / 2, x1 - x0 + 2 * t + 0.1, 0.08, t + 0.1, PAL.granite);
  K.P.box((x0 + x1) / 2, rim + 0.04, z1 + t / 2, x1 - x0 + 2 * t + 0.1, 0.08, t + 0.1, PAL.granite);
  K.P.quad([x0, bottom, z1], [x1, bottom, z1], [x1, bottom, z0], [x0, bottom, z0], SAND);
  waterQuad(K, x0, x1, z0, z1, wy, col);
}
function ladder(K, lx, lz, y0, y1, ry = 0) {
  K.P.push(lx, 0, lz, ry);
  for (const s of [-0.25, 0.25]) K.P.box(s, (y0 + y1) / 2, 0, 0.07, y1 - y0, 0.07, WOOD_D);
  for (let y = y0 + 0.3; y < y1; y += 0.32) K.P.box(0, y, 0, 0.5, 0.05, 0.05, WOOD);
  K.P.pop();
}
function prop(K, name, lx, lz, ry, f, ...a) {   // a town-kit prop standing on the plot's floor
  K.P.push(lx, 0, lz, ry); Kit.prop[name](K.P, ...a); K.P.pop();
}
function lantern(K, lx, ly, lz) { K.P.push(lx, ly, lz); K.G.push(lx, ly, lz); Kit.prop.lantern(K.P, K.G, 0.6); K.P.pop(); K.G.pop(); }

// ───────────── the jetty's parts (docks) ─────────────
/** Timber that stands in the sea: silvered above, dark where the waves wet it, weed below. base: the dry colour. */
function docksWet(base, seed) {
  return (x, y, z) => {
    const n = Kit.vnoise(x * 3, y * 2.5 + z * 3, seed), h = y + (n - 0.5) * 0.3, c = mulc(base, 0.82 + 0.36 * n);
    return h < 0.12 ? mixc(mulc(c, 0.55), PAL.weed, 0.6) : h < 0.5 ? mulc(c, 0.6) : c;
  };
}
/** A round pile at (lx, lz) from under the seabed up to local y1, a little out of true. */
function docksPile(K, f, lx, lz, y1, r, seed, lean = 0.02, sides = 5, col = lin('#6b5644')) {
  const [wx, wz] = toWorld(f, lx, lz), y0 = Math.min(K.H(wx, wz) - f.y, y1 - 0.6) - 0.45, L = y1 - y0, paint = docksWet(col, seed), wy = -f.y;
  K.P.push(lx, y1, lz, hash(lx, lz, seed) * 3, (hash(lz, seed) - 0.5) * lean * 2, (hash(lx + lz, seed) - 0.5) * lean * 2);
  const mid = wy + 0.35 - y1;   // a ring at the wave line, so the wet foot shows as one
  K.P.lathe(0, 0, 0, mid > -L + 0.2 && mid < -0.3 ? [[r * 1.08, -L], [r * 1.04, mid], [r * 0.96, -0.02], [0, 0.035]] : [[r * 1.05, -L], [r * 0.96, -0.02], [0, 0.035]], sides, paint);
  K.P.pop();
}
/** Deck planks laid across the jetty from z0 to z1. rough: uneven widths, ends and heights (no two alike). */
function docksPlanks(K, x0, x1, z0, z1, pitch, seed, rough = 0, col = WOOD_L) {
  const n = Math.max(1, Math.round((z1 - z0) / pitch)), p = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const h = hash(i, z0, seed), g = hash(i, seed, 7), gap = 0.02 + rough * 0.035 * h, a = z0 + i * p + gap / 2, w = p - gap, e0 = rough * 0.16 * g, e1 = rough * 0.16 * hash(i, seed, 9);
    const c = mixc(mulc(col, 0.78 + 0.34 * h), lin('#b5ab98'), 0.18 + 0.4 * g * (0.6 + rough * 0.4));
    K.P.box((x0 + x1 + e1 - e0) / 2, -0.05 - rough * 0.02 * g, a + w / 2, x1 - x0 + e0 + e1, 0.1, w, c, { skip: rough ? '-y' : '-y+z-z', ry: rough * (h - 0.5) * 0.025 });
  }
}
/** Iron bollard: a flared foot, a waist and a mushroom cap, with a turn of rope left on some. */
function docksBollard(K, lx, lz, rope = false) {
  K.P.lathe(lx, 0, lz, [[0.19, 0], [0.115, 0.09], [0.105, 0.32], [0.19, 0.39], [0.16, 0.47], [0, 0.5]], 6, PAL.iron);
  if (rope) K.P.lathe(lx, 0.12, lz, [[0.12, 0], [0.165, 0.04], [0.13, 0.08], [0.165, 0.12], [0.12, 0.16]], 6, PAL.rope);
}
/** A big iron ring lying on the deck in its eye, for a bow line. */
function docksRing(K, lx, y, lz, r = 0.2) {
  const n = 8; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832; spar(K.P, [lx + Math.cos(a) * r, y, lz + r + Math.sin(a) * r], [lx + Math.cos(b) * r, y, lz + r + Math.sin(b) * r], 0.045, PAL.iron); }
  K.P.box(lx, y, lz, 0.16, 0.09, 0.09, mulc(PAL.iron, 0.8));
}
/** Rope fender hanging on the pier's side: two plaited bolsters on a lanyard. sd: which side (-1 | 1). */
function docksFender(K, x, z, sd) {
  spar(K.P, [x - sd * 0.1, 0.02, z], [x + sd * 0.03, -0.2, z], 0.035, PAL.rope);
  K.P.lathe(x + sd * 0.02, -0.82, z, [[0, 0], [0.09, 0.1], [0.09, 0.54], [0, 0.64]], 5, (a, y, b) => mulc(PAL.rope, 0.62 + 0.3 * hash(Math.floor(y * 12), 3)));
}
/** Coursed stone all round a block x0..x1, z0..z1 from y0 up to y1 (faces listed in sides), weedy by the sea; the top is paved. */
function docksStone(K, f, x0, x1, z0, z1, y0, y1, seed, o = {}) {
  const P = K.P, bp = Kit.blockPaint(o.col ?? PAL.stone, { seed, tide: 0.1 }), W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ch = o.ch ?? 0.36, bw = o.bw ?? 0.85;
  for (const [k, w, x, z, ry] of [['+z', W, cx, z1, 0], ['-z', W, cx, z0, Math.PI], ['+x', D, x1, cz, Math.PI / 2], ['-x', D, x0, cz, -Math.PI / 2]]) {
    if (!(o.sides ?? '+z-z+x-x').includes(k)) continue;
    P.push(x, 0, z, ry); Kit.blocksFace(P, w, y0, y1, (u, y) => { const q = P.W([u, y, 0]); return bp(q[0], q[1], q[2]); }, ch, bw, seed + ry); P.pop();
  }
}
/** Flagstones over a rectangle at height y (a mosaic of unequal slabs); wear: how much sand and moss lies in it. */
function docksFlags(K, x0, x1, z0, z1, y, seed, size = 0.8, col = PAL.stoneL) {
  const nz = Math.max(1, Math.round((z1 - z0) / size)), dz = (z1 - z0) / nz;
  for (let j = 0; j < nz; j++) {
    const nx = Math.max(1, Math.round((x1 - x0) / (size * (0.8 + 0.6 * hash(j, seed, 2))))), dx = (x1 - x0) / nx, za = z0 + j * dz, zb = za + dz;
    for (let i = 0; i < nx; i++) { const a = x0 + i * dx, b = a + dx, c = mixc(mulc(col, 0.72 + 0.26 * hash(i, j, seed)), PAL.moss, 0.16 * hash(i, j, seed + 5)); K.P.quad([a, y, zb], [b, y, zb], [b, y, za], [a, y, za], (x, yy, z) => mulc(c, 0.9 + 0.16 * Kit.vnoise(x * 1.7, z * 1.7, seed))); }
  }
}
/** A ship's lantern standing (or, with hang, hung) at local (lx, y, lz): four panes in a light iron frame. */
function docksLantern(K, lx, y, lz, hang = 0) {
  const P = K.P, G = K.G, lit = [1.0, 0.82, 0.5], hot = [1, 0.95, 0.75], off = [0.28, 0.33, 0.37], dim = mulc(off, 0.8);
  P.box(lx, y + 0.02, lz, 0.3, 0.05, 0.3, PAL.iron); P.lathe(lx, y + 0.42, lz, [[0.23, 0], [0.09, 0.13], [0, 0.2]], 4, PAL.iron, {});
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(lx + sx * 0.12, y + 0.23, lz + sz * 0.12, 0.028, 0.4, 0.028, PAL.iron, { skip: '+y-y' });
  if (hang) spar(P, [lx, y + 0.56, lz], [lx, y + 0.56 + hang, lz], 0.03, PAL.iron);
  G.tag = 1; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; G.push(lx + Math.sin(a) * 0.105, y + 0.23, lz + Math.cos(a) * 0.105, a); G.gquad([-0.105, -0.18, 0], [0.105, -0.18, 0], [0.105, 0.18, 0], [-0.105, 0.18, 0], off, off, dim, dim, lit, lit, hot, hot); G.pop(); }
}
/** A cask, standing (or lying along local x): fewer faces than the town's, as they stand in heaps here. */
function docksCask(K, x, y, z, seed, lying = false) {
  const c = mulc(lin('#8a6238'), 0.8 + 0.4 * hash(seed, 2)); K.P.push(x, y + (lying ? 0.34 : 0), z, 0, 0, lying ? Math.PI / 2 : 0); if (lying) K.P.push(0, -0.45, 0);
  K.P.lathe(0, 0, 0, [[0.27, 0], [0.33, 0.2], [0.36, 0.46], [0.33, 0.7], [0.27, 0.9], [0, 0.88]], 7, c);
  for (const h of [0.16, 0.68]) K.P.lathe(0, h, 0, [[0.325, 0], [0.335, 0.07]], 7, PAL.iron);
  K.P.lathe(0, 0, 0, [[0, 0], [0.27, 0.001]], 7, mulc(c, 0.8)); if (lying) K.P.pop(); K.P.pop();
}
/** Lamplight on a floor at height y, kept to the rectangle [x0, x1, z0, z1] so none of it hangs in the air past the edge. */
function docksGlow(K, lx, lz, y, [x0, x1, z0, z1], r = 2.8, strength = 0.5) {
  const nx = Math.max(2, Math.round((x1 - x0) / 0.9)), nz = Math.max(2, Math.round((z1 - z0) / 0.9)), c0 = [0, 0, 0], X = (i) => x0 + (x1 - x0) * i / nx, Z = (j) => z0 + (z1 - z0) * j / nz;
  const lit = (x, z) => { const k = Math.max(0, 1 - Math.hypot(x - lx, z - lz) / r); return mulc(PAL.glow, strength * k * k * (1.6 - 0.6 * k)); };
  K.Wl.tag = 1;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const q = [[X(i), Z(j + 1)], [X(i + 1), Z(j + 1)], [X(i + 1), Z(j)], [X(i), Z(j)]], L = q.map(([x, z]) => lit(x, z)); if (L.every((c) => c[0] < 1e-3)) continue; K.Wl.gquad(...q.map(([x, z]) => [x, y, z]), c0, c0, c0, c0, ...L); }
}
/** A lamp on a timber post, on the deck, with its light on the planks. */
function docksLamp(K, f, lx, lz, h = 2.1, y = 0, o = {}) {
  K.P.box(lx, y + h / 2, lz, 0.13, h, 0.13, WOOD_D); K.P.beam([lx, y + h - 0.35, lz], [lx, y + h + 0.02, lz], 0.17, WOOD);
  docksLantern(K, lx, y + h + 0.02, lz);
  const [x, z] = toWorld(f, lx, lz); Kit.lampHalo(K, x, f.y + y + h + 0.26, z, 0.7, 0.45); K.Wl.at(f.x, f.y, f.z, f.ry); docksGlow(K, lx, lz, y + 0.02, o.in ?? [-1.08, 1.08, lz - 2.8, lz + 2.8]);
}
/** Boulders heaped at (lx, lz), half in the sand. */
function docksRocks(K, f, list, seed) {
  for (const [i, [lx, lz, r]] of list.entries()) {
    const [wx, wz] = toWorld(f, lx, lz), g = K.H(wx, wz) - f.y, c = mulc(mixc(PAL.stone, PAL.stoneD, hash(i, seed)), 0.95), sq = 0.75 + 0.4 * hash(i, seed, 2);
    K.P.push(lx, g - r * 0.35, lz, hash(i, seed, 3) * 6, (hash(i, seed, 4) - 0.5) * 0.4, 0);
    K.P.lathe(0, 0, 0, [[r * 0.8, 0], [r, r * 0.35], [r * 0.82, r * 0.8], [r * 0.4, r * 1.08], [0, r * 1.12]], 6, (x, y, z) => { const k = mulc(c, 0.8 + 0.35 * Kit.vnoise(x * 2.5, z * 2.5 + y * 2, seed)); return y < 0.15 ? mixc(mulc(k, 0.6), PAL.weed, 0.4) : k; }, { sz: sq });
    K.P.pop();
  }
}

/** The outer landing across the end of the jetty: 9 x 4.5 m of deck, cargo under a derrick, a lee stage for small boats at the +x end. */
function docksHead(K, f, len, seed, o) {
  const { walk, boxes, obstacles } = o, z0 = len, z1 = len + 4.5, hx = 4.5, sea = -f.y;
  docksPlanksX(K, -hx, hx, z0, z1, 0.4, seed + 3); walk.push({ x0: -hx, x1: hx, z0, z1, y: 0 });
  for (const z of [z0 + 0.12, (z0 + z1) / 2, z1 - 0.12]) K.P.box(0, -0.22, z, 2 * hx + 0.1, 0.24, 0.2, WOOD_D);
  // piles: the outer row is where integrate.js ties lines (every 3 m along the face)
  for (let x = -hx; x <= hx + 1e-6; x += 3) for (const z of [z0 + 0.2, z1]) docksPile(K, f, x, z, z === z1 ? 0.3 : -0.1, 0.15, seed + 20, 0.01, z === z1 ? 5 : 4), obstacles.push([x, z, 0.03]);
  for (const x of [-hx, hx]) docksPile(K, f, x, (z0 + z1) / 2, 0.3, 0.14, seed + 21, 0.01), obstacles.push([x, (z0 + z1) / 2, 0.03]);
  for (let x = -hx; x < hx - 0.1; x += 3) { K.P.beam([x, -0.35, z1 - 0.12], [x + 3, sea - 0.4, z1 - 0.12], 0.09, docksWet(WOOD, seed), 0.14); K.P.beam([x + 3, -0.35, z1 - 0.2], [x, sea - 0.4, z1 - 0.2], 0.09, docksWet(WOOD, seed), 0.14); }
  K.P.box(0, 0.05, z1 - 0.07, 2 * hx, 0.1, 0.12, mulc(WOOD, 1.1), { skip: '-y' });
  for (const x of [-3, 0, 3]) { K.P.push(x, 0, z1, Math.PI / 2); docksFender(K, 0.02, 0, 1); K.P.pop(); }
  for (const x of [-hx + 0.4, hx - 0.4]) { docksBollard(K, x, z1 - 0.4); obstacles.push([x, z1 - 0.4, 0.12]); }
  // the derrick: a stayed mast at the cargo end, its boom swung out over the seaward face, a net of sacks on the hook
  const mx = -2.6, mz = z0 + 2.5, mh = 5.2, bx = -0.9, bz = z1 + 0.3, by = 4.3;
  K.P.lathe(mx, -0.3, mz, [[0.17, 0], [0.15, 1.5], [0.11, mh], [0.13, mh + 0.05], [0, mh + 0.2]], 7, WOOD); K.P.lathe(mx, 0, mz, [[0.32, 0], [0.32, 0.16], [0.2, 0.2]], 8, PAL.iron); K.P.lathe(mx, 0.95, mz, [[0.21, 0], [0.21, 0.09], [0.14, 0.09]], 8, PAL.iron);
  K.P.beam([mx, 1.0, mz], [bx, by, bz], 0.13, WOOD_L); K.P.beam([mx, mh - 0.45, mz], [bx, by, bz], 0.03, PAL.rope); K.P.beam([mx, mh - 0.45, mz], [mx, 1.35, mz + 0.16], 0.03, PAL.rope);
  for (const [sx, sz] of [[-hx + 0.12, z0 + 0.3], [-hx + 0.12, z1 - 0.9]]) K.P.beam([mx, mh - 0.4, mz], [sx, 0.02, sz], 0.03, PAL.iron);
  K.P.push(mx + 0.16, 1.25, mz + 0.06, 0.5, 0, Math.PI / 2); K.P.lathe(0, -0.2, 0, [[0.1, 0], [0.12, 0.05], [0.09, 0.08], [0.09, 0.32], [0.12, 0.35], [0.1, 0.4]], 7, PAL.iron); K.P.pop(); K.P.beam([mx + 0.2, 1.25, mz + 0.3], [mx + 0.2, 1.55, mz + 0.42], 0.045, PAL.iron);
  K.P.beam([bx, by, bz], [bx, 2.75, bz], 0.03, PAL.rope); K.P.box(bx, by - 0.16, bz, 0.12, 0.26, 0.16, WOOD_D); K.P.box(bx, 2.75, bz, 0.09, 0.2, 0.09, PAL.iron);
  for (let k = 0; k < 4; k++) { const a = k * 1.5708 + 0.5; K.P.beam([bx, 2.7, bz], [bx + Math.cos(a) * 0.38, 2.12, bz + Math.sin(a) * 0.38], 0.025, PAL.rope); }
  K.P.push(bx, 1.4, bz, 0.5); Kit.prop.crate(K.P, 1.0, 12); K.P.pop();
  obstacles.push([mx, mz, 0.26]);
  // the cargo: crates two high, casks, a stack of sacks under a tarpaulin, clear of the way to the end
  const box = (x, z, hw, hd) => boxes.push({ x, z, hw, hd }), at = (x, y, z, ry, fn) => { K.P.push(x, y, z, ry); fn(); K.P.pop(); };
  at(-3.75, 0, z0 + 0.65, 0.08, () => Kit.prop.crate(K.P, 1.05, 1)); at(-2.9, 0, z0 + 0.6, -0.12, () => Kit.prop.crate(K.P, 0.95, 2)); at(-3.35, 0.77, z0 + 0.62, 0.3, () => Kit.prop.crate(K.P, 0.9, 5)); box(-3.35, z0 + 0.62, 0.86, 0.45);
  docksCask(K, -3.9, 0, z0 + 1.65, 3); docksCask(K, -3.95, 0, z0 + 2.4, 6); docksCask(K, -3.92, 0.88, z0 + 2.03, 9, true); box(-3.92, z0 + 2.02, 0.36, 0.75);
  { const x = 2.7, z = z0 + 0.95, tarp = lin('#7f8f63'), T = [[-0.95, 0], [-0.8, 0.62], [-0.25, 0.95], [0.35, 0.92], [0.82, 0.55], [0.95, 0]];   // the tarpaulin, humped over what is under it and roped down
    for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) { const h = (a, b) => T[a][1] * (b === 0 || b === 4 ? 0.12 : 0.86 + 0.24 * hash(a, b, seed)), zz = (b) => z - 0.72 + b * 0.36, c = mulc(tarp, 0.82 + 0.3 * hash(i, j, seed)); K.P.quad([x + T[i][0], h(i, j + 1), zz(j + 1)], [x + T[i + 1][0], h(i + 1, j + 1), zz(j + 1)], [x + T[i + 1][0], h(i + 1, j), zz(j)], [x + T[i][0], h(i, j), zz(j)], c); }
    for (const u of [-0.45, 0.45]) { K.P.beam([x + u, 0.02, z - 0.78], [x + u, u < 0 ? 0.92 : 0.96, z - 0.36], 0.035, PAL.rope); K.P.beam([x + u, u < 0 ? 0.92 : 0.96, z - 0.36], [x + u, u < 0 ? 0.92 : 0.96, z + 0.36], 0.035, PAL.rope); K.P.beam([x + u, u < 0 ? 0.92 : 0.96, z + 0.36], [x + u, 0.02, z + 0.78], 0.035, PAL.rope); }
    box(x, z, 0.92, 0.7); }
  at(1.75, 0, z0 + 0.35, 0.2, () => Kit.prop.fishBox(K.P, 4)); at(1.78, 0.24, z0 + 0.36, -0.1, () => Kit.prop.fishBox(K.P, 7));
  // two lamps on the outer corners, one at the head of the walk
  for (const [x, z, h] of [[-hx + 1.0, z1 - 0.2, 2.5], [hx - 1.0, z1 - 0.2, 2.5], [-0.98, z0 - 0.4, 2.1]]) { docksLamp(K, f, x, z, h, 0, z < z0 ? {} : { in: [Math.max(-hx, x - 2.8), Math.min(hx, x + 2.8), z0, z1] }); obstacles.push([x, z, 0.09]); }
  // the sheltered side: steps down to a low stage at the lee end, behind a screen of close-set piles, with a punt lying to it
  const sx0 = hx, sx1 = hx + 1.7, sz0 = z0 + 0.5, sz1 = z1 - 0.45, sy = -0.72, tr = [-0.18, -0.36, -0.54], sw = sx1 - sx0;   // (steps as wide as the stage, no more than 0.75 m of them: player.js looks 0.6 m to each side and 1.2 m up a stair, and takes a drop off its edge or a deck above that for a cliff)
  for (const [i, y] of tr.entries()) { const a = sz1 - 0.45 - i * 0.34; K.P.box(sx0 + sw / 2, y - 0.05, a, sw, 0.1, 0.32, mulc(WOOD_L, 0.75 + 0.1 * i)); }
  for (const x of [sx0 + 0.05, sx1 - 0.04]) K.P.beam([x, -0.2, sz1 - 0.2], [x, sy, sz1 - 1.5], 0.08, docksWet(WOOD_D, seed), 0.2);
  K.P.box(sx0 + sw / 2, -0.05, sz1 - 0.12, sw, 0.1, 0.36, WOOD_L);
  walk.push({ x0: sx0, x1: sx1, z0: sz1 - 0.3, z1: sz1 + 0.06, y: 0 }); for (const [i, y] of tr.entries()) walk.push({ x0: sx0, x1: sx1, z0: sz1 - 0.62 - i * 0.34, z1: sz1 - 0.28 - i * 0.34, y });
  { const e = sz1 - 1.3, re = sz1 - 0.98, hr = [[sx0 - 0.04, z0 + 0.1], [sx0 - 0.04, re]];   // re: the rail stops beside the second step, so there is 1.1 m between it and the screen
    rail(K, hr, 0.95, mulc(WOOD, 1.15)); rail(K, hr, 0.5, WOOD); for (const z of [z0 + 0.1, z0 + 1.6, re]) post(K, sx0 - 0.04, z, -0.1, 0.98, 0.09, WOOD); boxes.push({ x: sx0 - 0.02, z: (z0 + re + 0.05) / 2, hw: 0.05, hd: (re + 0.05 - z0) / 2 }, { x: sx0 + 0.02, z: z0 + 0.42, hw: 0.02, hd: 0.02 });
    K.P.push((sx0 + sx1) / 2, sy, (sz0 + e) / 2); const n = Math.round((e - sz0) / 0.3); for (let i = 0; i < n; i++) K.P.box(0, -0.05, -(e - sz0) / 2 + (i + 0.5) * (e - sz0) / n, sx1 - sx0, 0.1, (e - sz0) / n - 0.02, mulc(mixc(WOOD_L, PAL.weed, 0.22), 0.8 + 0.3 * hash(i, seed, 4))); K.P.pop();
    walk.push({ x0: sx0, x1: sx1, z0: sz0, z1: e, y: sy });
    for (const x of [sx0 + 0.1, sx1 - 0.1]) for (const z of [sz0 + 0.1, e - 0.1]) docksPile(K, f, x, z, x > sx0 + 1 ? sy + 0.35 : sy, 0.11, seed + 30, 0.01);
    K.P.box((sx0 + sx1) / 2, sy - 0.16, (sz0 + e) / 2, sx1 - sx0, 0.14, 0.16, WOOD_D);
    const px = sx1 + 1.15, pz = (sz0 + e) / 2 - 0.5; K.P.push(px, sea + 0.02, pz, 0.04); craftAt(K.P, 'punt', '#d2694a', 8); K.P.pop();
    K.P.beam([sx1 - 0.1, sy + 0.3, e - 0.1], [px - 0.2, sea + 0.42, pz + 1.25], 0.035, PAL.rope); K.P.beam([sx1 - 0.1, sy + 0.3, sz0 + 0.1], [px - 0.3, sea + 0.4, pz - 1.4], 0.035, PAL.rope); }
  for (let i = 0; i < 9; i++) { const x = sx0 + 0.32 + i * 0.36, t = 0.55 + 0.16 * hash(i, seed, 6) - i * 0.03; K.P.box(x, (t + sea - 0.6) / 2, z1 - 0.12 + 0.05 * (i % 2), 0.33, t - sea + 0.6, 0.22, docksWet(mulc(WOOD, 0.75 + 0.4 * hash(i, seed, 8)), seed + i), { skip: '-y', ry: 0.2 * (hash(i, seed, 9) - 0.5) }); if (i % 4 === 0) docksPile(K, f, x, z1 - 0.32, 0.3, 0.13, seed + 40 + i); }
  for (const y of [0.2, -0.75]) K.P.box(sx0 + 1.8, y, z1 - 0.32, 3.3, 0.16, 0.1, docksWet(WOOD_D, seed));
  boxes.push({ x: sx0 + 1.8, z: z1 - 0.15, hw: 1.7, hd: 0.15 });
}
/** The landing's planks, laid along the jetty's line (across its beams). */
function docksPlanksX(K, x0, x1, z0, z1, pitch, seed) {
  const n = Math.round((x1 - x0) / pitch), p = (x1 - x0) / n;
  for (let i = 0; i < n; i++) K.P.box(x0 + (i + 0.5) * p, -0.05, (z0 + z1) / 2, p - 0.02, 0.1, z1 - z0, mixc(mulc(WOOD_L, 0.78 + 0.34 * hash(i, seed, 1)), lin('#b5ab98'), 0.18 + 0.35 * hash(i, seed, 2)), { skip: '-y+x-x' });
}

// ───────────── the boat shed's parts ─────────────
const BOATSHED_RED = lin('#8f4a35');
const boatshedG = (K, f, lx, lz) => { const [wx, wz] = toWorld(f, lx, lz); return K.H(wx, wz) - f.y; };
/** A squared timber from a to b that is dark on its lower side; used for frames, braces and trusses. */
function boatshedPole(K, a, b, t, col = WOOD, th = t) { K.P.beam(a, b, t, mulc(col, 0.88 + 0.24 * hash(a[0] + b[2], a[2], b[1])), th); }
/** One pitched roof over the dock's axis: ridge along local z from z0 to z1, eaves at x = +-w, open gables with bargeboards. */
function boatshedRoof(K, z0, z1, w, yRidge, yEave, col, trim) {
  const nz = Math.max(3, Math.round((z1 - z0) / 1.2)), sl = (yRidge - yEave) / w, W = w + 0.3, ye = yRidge - sl * W, nx = Math.max(1, Math.round(Math.hypot(W, yRidge - ye) / 0.8));
  for (const sd of [-1, 1]) {
    const at = (i, j) => [sd * W * (1 - j / nx), ye + (yRidge - ye) * j / nx, z0 + (z1 - z0) * i / nz];
    for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) if (sd > 0) K.P.quad(at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1), col); else K.P.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), col);
    K.P.quad([sd * W, ye - 0.12, z0], [sd * W, ye - 0.12, z1], [sd * W, ye, z1], [sd * W, ye, z0], trim); for (const z of [z0, z1]) K.P.beam([sd * W, ye - 0.03, z], [0, yRidge - 0.03, z], 0.08, trim, 0.2);
  }
  K.P.box(0, yRidge + 0.03, (z0 + z1) / 2, 0.3, 0.13, z1 - z0 + 0.06, (x, y, z) => mulc(col(x, y, z), 0.72));
}
/**
 * A planked hull, bow to +z, her waterline at y 0: len metres long, a cap rail, keel, stem and rudder. o: { deck: false for an open boat seen
 * from below; open: an open boat with her inside; anti: the paint under water; ribs: planks off the starboard bow quarter (+x) with her frames showing; house: a small wheelhouse; mast }.
 */
function boatshedHull(K, len, col, seed, o = {}) {
  const P = K.P, k = len / 6.2, B = 1.16 * k, N = 9, anti = o.anti ?? lin('#7a2f28'), white = lin('#eee9dc'), new_ = lin('#c39a68'), S = [];
  const hb = (t) => B * (t < 0.45 ? 0.76 + 0.24 * Math.sin(t / 0.45 * Math.PI / 2) : Math.pow(Math.cos(Math.pow((t - 0.45) / 0.55, 1.5) * Math.PI / 2), 0.75)), sheer = (t) => k * (0.82 + 0.5 * Math.pow(t, 2.2) + 0.12 * (1 - t) * (1 - t));
  for (let i = 0; i < N; i++) { const t = i / (N - 1), h = Math.max(0.045 * k, hb(t)), kl = k * (-0.5 + 0.62 * Math.pow(Math.max(0, t - 0.78) / 0.22, 2)), sh = sheer(t), full = 1 - 0.55 * Math.max(0, t - 0.6) / 0.4;
    S.push([[0.05 * k, kl], [h * 0.62 * full, kl + 0.16 * k], [h * 0.92 * full, Math.max(kl + 0.3 * k, -0.02 * k)], [h * 0.99, Math.max(0.4 * k, kl + 0.5 * k)], [h, sh]].map(([x, y]) => [x, y, len * (t - 0.5) + 0.4 * k * Math.pow(t, 5) * (y - kl) / (sh - kl)])); }
  const tone = (i, j) => { const h = hash(i, j, seed); if (o.ribs && h > 0.8) return mulc(new_, 0.9 + 0.2 * h); return mulc(j < 2 ? anti : j === 2 ? mixc(anti, col, 0.75) : col, 0.86 + 0.22 * h); };
  for (const sd of [-1, 1]) for (let i = 0; i + 1 < N; i++) for (let j = 0; j < 4; j++) {
    const m = (p) => [sd * p[0], p[1], p[2]], a = m(S[i][j]), b = m(S[i + 1][j]), c = m(S[i + 1][j + 1]), d = m(S[i][j + 1]);
    if (o.ribs && sd > 0 && i >= 4 && i <= 6 && j >= 2 && !(i === 6 && j === 3)) { const f = (p) => [p[0] * 0.55, p[1], p[2]]; P.quad(f(a), f(b), f(c), f(d), mulc(PAL.woodD, 0.7)); for (const u of [0.2, 0.7]) { const l = (p, q) => p.map((v, n) => (v + (q[n] - v) * u) * (n ? 1 : 0.97)); P.beam(l(a, b), l(d, c), 0.075, new_, 0.09); } continue; }
    P.quad(a, b, c, d, tone(i, j));
  }
  for (const sd of [-1, 1]) for (let i = 0; i + 1 < N; i++) { const a = S[i][4], b = S[i + 1][4], q = (p, dx, dy) => [sd * (p[0] + dx), p[1] + dy, p[2]]; P.quad(q(a, 0.05, 0.04), q(b, 0.05, 0.04), q(b, -0.1 * k, 0.04), q(a, -0.1 * k, 0.04), PAL.woodD); P.quad(q(a, 0.05, -0.07), q(b, 0.05, -0.07), q(b, 0.05, 0.04), q(a, 0.05, 0.04), mulc(PAL.woodD, 0.85)); }
  const T = S[0], tr = [...T.map((p) => p), ...T.slice().reverse().map((p) => [-p[0], p[1], p[2]])]; for (let i = 1; i + 1 < tr.length; i++) P.tri(tr[0], tr[i], tr[i + 1], mulc(col, 0.92));   // the transom
  P.box(0, -0.56 * k, -0.35 * k, 0.12 * k, 0.16 * k, len * 0.82, anti); P.beam([0, -0.5 * k, len * 0.37], [0, sheer(1) + 0.12 * k, len * 0.5 + 0.42 * k], 0.13 * k, PAL.woodD); P.box(0, 0.05 * k, -len / 2 - 0.12 * k, 0.06, 1.15 * k, 0.34 * k, mulc(anti, 0.9)); P.box(0, 0.66 * k, -len / 2 - 0.12 * k, 0.09, 0.2, 0.42 * k, PAL.woodD);
  if (o.open) {   // an open boat: her inner skin, floor, thwarts, and the oars stowed on them
    const inn = (p, sd) => [sd * Math.max(0, p[0] - 0.045), p[1] + (p[0] < 0.06 ? 0.07 : 0.015), p[2] - (p[2] > len * 0.42 ? 0.05 : 0)];
    for (const sd of [-1, 1]) for (let i = 0; i + 1 < N; i++) for (let j = 0; j < 4; j++) P.quad(inn(S[i][j], sd), inn(S[i][j + 1], sd), inn(S[i + 1][j + 1], sd), inn(S[i + 1][j], sd), mulc(PAL.woodL, 0.74 + 0.26 * hash(i, j, seed + 1)));
    for (const [t, w] of [[1, 0.42], [3, 0.24], [5, 0.24], [7, 0.3]]) P.box(0, S[t][4][1] - 0.13, S[t][4][2], 1.84 * S[t][4][0], 0.045, w, mulc(PAL.woodL, 1.02)); for (let i = 0; i + 1 < N; i++) { const w = (n) => 0.93 * S[n][3][0], q = (n, sd) => [sd * w(n), 0.12, S[n][3][2] - (n === N - 1 ? 0.12 : 0)]; P.quad(q(i, -1), q(i + 1, -1), q(i + 1, 1), q(i, 1), mulc(PAL.wood, 0.9 + 0.2 * hash(i, seed, 3))); }   // bottom boards, above the waterline so no sea shows inside
    for (const sd of [-1, 1]) { const x = sd * B * 0.34, y = S[4][4][1] - 0.03; P.beam([x, y - 0.05, -len * 0.4], [x * 0.7, y + 0.03, len * 0.2], 0.05, PAL.woodL); P.box(x * 0.62, y + 0.035, len * 0.27, 0.15, 0.03, 0.5, mulc(PAL.woodL, 1.1), { ry: -sd * 0.06 }); P.box(sd * (S[3][4][0] - 0.02), S[3][4][1] + 0.09, S[3][4][2] + 0.3, 0.05, 0.11, 0.13, PAL.iron); }
    return;
  }
  if (o.deck === false) { for (const t of [2, 4, 6]) P.box(0, S[t][4][1] - 0.18 * k, S[t][4][2], 2 * S[t][4][0], 0.05, 0.2, PAL.woodL); return; }
  for (let i = 0; i + 1 < N; i++) { const y = (n) => S[n][4][1] - 0.2 * k, w = (n) => S[n][4][0] * 0.98; if (o.well && i > 0 && i < 3) { P.quad([-w(i), 0.25, S[i][4][2]], [-w(i + 1), 0.25, S[i + 1][4][2]], [w(i + 1), 0.25, S[i + 1][4][2]], [w(i), 0.25, S[i][4][2]], mulc(PAL.wood, 0.8)); continue; } for (let n = -2; n < 2; n++) P.quad([w(i) * n / 2, y(i), S[i][4][2]], [w(i + 1) * n / 2, y(i + 1), S[i + 1][4][2]], [w(i + 1) * (n + 1) / 2, y(i + 1), S[i + 1][4][2]], [w(i) * (n + 1) / 2, y(i), S[i][4][2]], mulc(PAL.woodL, 0.78 + 0.3 * hash(i, n, seed))); }
  if (o.well) for (const i of [1, 3]) { const w = S[i][4][0] * 0.98, z = S[i][4][2], y = S[i][4][1] - 0.2; P.quad([-w * 0.93, 0.2, z], [w * 0.93, 0.2, z], [w, y, z], [-w, y, z], mulc(PAL.wood, 0.95)); }   // bulkheads fore and aft of the well
  if (o.house) { const y = S[4][4][1] - 0.2, z = -0.1, h = 1.35; P.box(0, y + h / 2, z, 1.2, h, 1.35, mulc(white, 0.92), { skip: '-y' }); P.box(0, y + h + 0.05, z, 1.44, 0.1, 1.65, mulc(col, 0.9)); for (const [x, zz, w, d] of [[-0.3, 0.68, 0.46, 0.03], [0.3, 0.68, 0.46, 0.03], [0.605, 0.2, 0.03, 0.6], [-0.605, 0.2, 0.03, 0.6]]) P.box(x, y + 0.93, z + zz, w, 0.42, d, lin('#2a3a44')); P.box(0.05, y + 0.62, z - 0.685, 0.6, 1.2, 0.03, PAL.woodD); P.lathe(-0.35, y + h + 0.05, z - 0.35, [[0.08, 0], [0.08, 0.55], [0, 0.56]], 6, PAL.iron); }
  if (o.mast) { const z = 1.45, y = S[6][4][1] - 0.25; P.lathe(0, y, z, [[0.08, 0], [0.05, 3.3], [0, 3.36]], 6, PAL.woodL); P.beam([0, y + 1.42, z], [0, y + 1.62, -1.3], 0.08, PAL.woodL); P.beam([0, y + 3.2, z], [0, y + 1.62, -1.3], 0.02, PAL.rope); P.beam([0, y + 1.54, z - 0.05], [0, y + 1.74, -1.1], 0.17, lin('#a8503a'), 0.2); P.beam([0, y + 3.2, z], [0, S[8][4][1] + 0.05, S[8][4][2]], 0.02, PAL.rope); for (const sd of [-1, 1]) P.beam([0, y + 3.1, z], [sd * S[5][4][0], S[5][4][1], S[5][4][2] + 0.2], 0.02, PAL.rope); }
}
/** Upright boards with a gap between, from (ax, az) to (bx, bz) along one axis: weathered, ends uneven. y0(t) and y1(t): the foot and the head. */
function boatshedBoards(K, ax, az, bx, bz, y0, y1, pitch, col, seed, t = 0.04) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / pitch)), alongX = Math.abs(bx - ax) > Math.abs(bz - az), w = L / n - 0.015;
  for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, x = ax + (bx - ax) * k, z = az + (bz - az) * k, lo = y0(k) + 0.05 * hash(i, seed), hi = y1(k) - 0.04 * hash(i, seed, 3); if (hi - lo > 0.05) K.P.box(x, (lo + hi) / 2, z, alongX ? w : t, hi - lo, alongX ? t : w, mixc(mulc(col, 0.74 + 0.42 * hash(i, seed, 5)), lin('#b5ab98'), 0.22 * hash(i, seed, 6)), { skip: '-y+y' }); }
}
/** Step 1: a pole shed over a slip. Boards on the weather side, a walk down either side, a windlass at the head and a punt on its cradle. */
const SLIP_ROOF = lin('#81766a');
function boatshedSlip(K, f, seed) {
  const g = (x, z) => boatshedG(K, f, x, z), slip = (z) => -0.33 - 0.101 * (z + 5.5), walk = [], boxes = [], obstacles = [], H = 2.95, w = 2.75, zA = -5.5, zB = 2.7;
  const pole = (a, b, t, col = lin('#85745f'), th = t) => boatshedPole(K, a, b, t, col, th);   // the first shed is beach timber, like its neighbours
  // the slip: sleepers bedded in the beach, greased ways on them, down into the water
  for (let z = -4.7; z < 10.6; z += 0.95) K.P.box(0.06 * (hash(z, seed) - 0.5), slip(z) - 0.17, z, 2.3 + 0.3 * hash(z, seed, 2), 0.34, 0.24, docksWet(mulc(WOOD_D, 0.9 + 0.5 * hash(z, seed, 3)), seed), { skip: '-y' });
  for (const sx of [-0.62, 0.62]) for (let z = -4.9; z < 10; z += 5.1) K.P.beam([sx, slip(z) + 0.06, z], [sx, slip(z + 5.15) + 0.06, z + 5.15], 0.15, docksWet(WOOD, seed + z), 0.14);
  for (let z = -4.95; z < 9; z += 0.9) walk.push({ x0: -1.3, x1: 1.3, z0: z, z1: z + 0.9, y: slip(z + 0.45) + 0.0 });
  // the head stage and the two walks beside the slip
  const st = (x0, x1, z0, z1, s2) => { const n = Math.round((z1 - z0) / 0.32); for (let i = 0; i < n; i++) { const h = hash(i, s2, x0), a = z0 + (z1 - z0) * (i + 0.5) / n; K.P.box((x0 + x1) / 2 + 0.05 * (h - 0.5), -0.05, a, x1 - x0 + 0.1 * hash(i, s2, 2), 0.1, (z1 - z0) / n - 0.03, mixc(mulc(WOOD_L, 0.76 + 0.34 * h), lin('#b5ab98'), 0.2 + 0.4 * hash(i, s2, 3)), { skip: '-y', ry: 0.02 * (h - 0.5) }); } };
  st(-2.55, 2.55, -6.95, -4.95, 1); walk.push({ x0: -2.58, x1: 2.58, z0: -6.95, z1: -4.95, y: 0 });
  for (const sd of [-1, 1]) {
    st(sd < 0 ? -2.55 : 1.35, sd < 0 ? -1.35 : 2.55, -4.95, 5.0, 4 + sd); walk.push({ x0: sd < 0 ? -2.58 : 1.32, x1: sd < 0 ? -1.32 : 2.58, z0: -4.95, z1: 5.02, y: 0 });
    for (const x of [1.45, 2.45]) { K.P.box(sd * x, -0.17, -0.95, 0.12, 0.15, 11.9, WOOD_D); for (const z of [-6.7, -4.6, -1.4, 1.8, 4.8]) footPost(K, f, sd * x, z, -0.1, 0.15, docksWet(WOOD_D, seed)); }
  }
  for (const [z, y] of [[-7.12, -0.2], [-7.46, -0.4]]) { K.P.box(0, y - 0.15, z, 2.5, 0.3, 0.34, DRIFT_D); walk.push({ x0: -1.25, x1: 1.25, z0: z - 0.17, z1: z + 0.17, y }); }   // two sleepers for steps
  // the frame: four pairs of driftwood posts with plates, ties, knees and a ridge pole
  const zs = [zA, zA + (zB - zA) / 3, zA + (zB - zA) * 2 / 3, zB];
  for (const [i, z] of zs.entries()) {
    for (const sd of [-1, 1]) { docksPile(K, f, sd * w, z, H, 0.14, seed + i * 3 + sd, 0.012, 6, lin('#85776a')); obstacles.push([sd * w, z, 0.13]); pole( [sd * w, H - 0.8, z], [sd * (w - 0.75), H - 0.02, z], 0.1); if (i < 3) pole( [sd * w, H - 0.7, z], [sd * w, H, z + 0.7], 0.09); if (i > 0) pole( [sd * w, H - 0.7, z], [sd * w, H, z - 0.7], 0.09); }
    pole( [-w - 0.25, H + 0.03, z], [w + 0.25, H + 0.03, z], 0.17); pole( [0, H, z], [0, H + 1.55, z], 0.13);
    for (const sd of [-1, 1]) pole( [sd * (w + 0.3), H + 0.02, z], [0, H + 1.6, z], 0.11);
  }
  for (const sd of [-1, 1]) pole( [sd * w, H + 0.02, zA - 0.4], [sd * w, H + 0.02, zB + 0.4], 0.16); pole( [0, H + 1.6, zA - 0.4], [0, H + 1.6, zB + 0.4], 0.13);
  boatshedRoof(K, zA - 0.65, zB + 0.65, w + 0.1, H + 1.74, H + 0.2, roofFn(SLIP_ROOF, seed, 0.4), DRIFT_D);
  // boards: the gable over the head, and the weather side at the landward end
  boatshedBoards(K, -w, zA - 0.08, w, zA - 0.08, () => H + 0.06, (t) => H + 0.1 + 1.5 * (1 - Math.abs(t * 2 - 1)), 0.34, mulc(DRIFT, 1.05), seed + 2);
  boatshedBoards(K, -w - 0.16, zs[0] + 0.1, -w - 0.16, zs[1] - 0.02, (t) => Math.min(-0.35, g(-w - 0.16, zs[0] + 2.6 * t) - 0.1), () => H - 0.02, 0.33, mulc(DRIFT, 1.05), seed + 3);
  boxes.push({ x: -w - 0.16, z: (zs[0] + zs[1]) / 2, hw: 0.06, hd: (zs[1] - zs[0]) / 2 }); for (const y of [0.5, 2.0]) pole( [-w - 0.08, y, zs[0]], [-w - 0.08, y, zs[1]], 0.09);
  K.P.box(-w + 0.08, 1.35, (zs[0] + zs[1]) / 2, 0.24, 0.05, 1.9, WOOD); for (let i = 0; i < 5; i++) K.P.lathe(-w + 0.08, 1.37, zs[0] + 0.6 + i * 0.36, [[0.075, 0], [0.08, 0.16], [0, 0.17]], 6, [lin('#c8603a'), lin('#4f8fa8'), lin('#e6d6b0'), PAL.tar, lin('#5f8a4a')][i]);   // paint tins on a shelf
  // the windlass: a log drum in two cheeks with a crank at each end, its rope to the punt's stem
  { const z = -5.35, y = 0.72; for (const sx of [-0.62, 0.62]) { pole( [sx, 0, z - 0.34], [sx, y + 0.12, z], 0.13, WOOD_D); pole( [sx, 0, z + 0.34], [sx, y + 0.12, z], 0.13, WOOD_D); K.P.box(sx, 0.07, z, 0.16, 0.14, 0.95, WOOD_D); }
    K.P.push(0, y, z, 0, 0, Math.PI / 2); K.P.lathe(0, -0.8, 0, [[0, 0], [0.05, 0], [0.05, 0.2], [0.15, 0.2], [0.15, 1.4], [0.05, 1.4], [0.05, 1.6], [0, 1.6]], 7, WOOD_L); for (let i = 0; i < 4; i++) K.P.lathe(0, -0.2 + i * 0.1, 0, [[0.15, 0], [0.19, 0.05], [0.15, 0.1]], 7, PAL.rope); K.P.pop();
    for (const sd of [-1, 1]) { pole( [sd * 0.8, y, z], [sd * 0.8, y + sd * 0.36, z + 0.1], 0.05, PAL.iron); pole( [sd * 0.78, y + sd * 0.36, z + 0.1], [sd * 1.05, y + sd * 0.36, z + 0.1], 0.05, WOOD_L); }
    boxes.push({ x: 0, z, hw: 0.85, hd: 0.36 }); spar(K.P, [0, y + 0.17, z], [0, slip(-3.7) + 0.72, -3.72], 0.035, PAL.rope); }
  // the punt, bow up, on a cradle with rollers
  { const z = -1.95, y = slip(z) + 0.13; K.P.push(0, y, z, 0, 0.1, 0); for (const cz of [-1.05, 0.95]) { K.P.box(0, 0.07, cz, 1.75, 0.13, 0.17, WOOD); for (const sd of [-1, 1]) K.P.box(sd * 0.62, 0.24, cz, 0.12, 0.34, 0.15, WOOD_D, { rz: sd * -0.35 }); } K.P.push(0, 0.42, 0, Math.PI); craftAt(K.P, 'punt', '#4f8fa8', 5); K.P.pop(); K.P.pop(); boxes.push({ x: 0, z, hw: 0.7, hd: 1.8 }); }
  // what lies about: oars against the post, rope, a tar barrel, a hung lamp
  K.P.push(w - 0.25, 0, zs[1] + 0.3, -Math.PI / 2); Kit.prop.oars(K.P); K.P.pop(); prop(K, 'coil', 2.0, -6.4, 0, f, 3); docksCask(K, -2.15, 0, -6.45, 4); obstacles.push([-2.15, -6.45, 0.33]); prop(K, 'pot', 1.95, 3.9, 0.7, f, 6); obstacles.push([1.95, 3.9, 0.3]);
  docksRocks(K, f, [[2.95, 3.9, 0.45], [3.2, 5.1, 0.36], [-3.0, 4.6, 0.4], [-3.35, 3.5, 0.3]], seed);
  docksLantern(K, -1.4, H - 0.72, zs[1], 0.16); { const [x, z] = toWorld(f, -1.4, zs[1]); Kit.lampHalo(K, x, f.y + H - 0.48, z, 0.7, 0.5); K.Wl.at(f.x, f.y, f.z, f.ry); docksGlow(K, -1.4, zs[1], 0.02, [-2.5, 2.5, -6.9, -4.98], 3.6, 0.4); docksGlow(K, -1.4, zs[1], 0.02, [-2.5, -1.38, -4.95, 0.5], 3.4, 0.5); }
  return { boxes, obstacles, walk, spots: { slip: [-0.95, slip(0.7), 0.7], winch: [0, 0, -6.25], door: [-1.3, 0, -6.6] }, top: f.y + H + 1.8 };
}
/** Stone round the basin: two quays, the head between them, faces down to the seabed. half: basin half width, q: quay outer edge. */
function boatshedQuays(K, f, seed, half, q, zh, zs, ze, ch, bw) {
  const g = (x, z) => boatshedG(K, f, x, z), cut = [zs, zh, 3.4, ze];
  for (const sd of [-1, 1]) for (let i = 0; i + 1 < cut.length; i++) {   // the outer faces follow the beach down in three lengths; the inner ones start at the basin's head
    const a = cut[i], b = cut[i + 1], lo = Math.min(g(sd * q, a), g(sd * q, b)) - 0.25, li = Math.min(g(sd * half, a), g(sd * half, b)) - 0.2;
    docksStone(K, f, -q, q, a, b, lo, -0.1, seed + i, { sides: sd > 0 ? '+x' : '-x', ch, bw });
    if (i) { K.P.push(0, 0, 0); docksStone(K, f, sd > 0 ? half : -half - 1, sd > 0 ? half + 1 : -half, a, b, li, -0.1, seed + 7 + i, { sides: sd > 0 ? '-x' : '+x', ch, bw }); K.P.pop(); }
  }
  docksStone(K, f, -q, q, zs, zh, g(q, zs) - 0.25, -0.1, seed + 3, { sides: '-z', ch, bw }); docksStone(K, f, -half, half, zs, zh, -0.9, -0.1, seed + 4, { sides: '+z', ch, bw });
  for (const sd of [-1, 1]) docksStone(K, f, sd > 0 ? half : -q, sd > 0 ? q : -half, zh, ze, g(sd * q, ze) - 0.3, -0.1, seed + 5, { sides: '+z', ch, bw });
  // the pavement, with granite edges standing a little proud
  docksFlags(K, -q, q, zs, zh, 0.0, seed, 1.05); for (const sd of [-1, 1]) docksFlags(K, sd > 0 ? half : -q, sd > 0 ? q : -half, zh, ze, 0.0, seed + 1 + sd, 1.0);
  const gr = (x, z, w, d) => K.P.box(x, -0.045, z, w, 0.12, d, (a, b, c) => mulc(PAL.granite, 0.84 + 0.2 * hash(Math.floor(a * 0.9), Math.floor(c * 0.9), seed)), { skip: '-y' });
  for (const sd of [-1, 1]) { gr(sd * (half + 0.13), (zh + ze) / 2, 0.36, ze - zh); gr(sd * (q - 0.1), (zs + ze) / 2, 0.36, ze - zs); gr(sd * (half + q) / 2, ze - 0.1, q - half, 0.36); } gr(0, zh - 0.13, 2 * half, 0.36); gr(0, zs + 0.1, 2 * q, 0.36);
}
/** A lock gate's leaf from (hx, z) to the middle: planks on a frame, iron straps, and a white-tipped balance beam out over the quay. */
function boatshedGate(K, sd, half, z, y0, y1, reach, seed) {
  const bow = 0.42, A = [sd * half, z], B = [sd * 0.02, z + bow], n = 7, at = (t, off = 0) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + off], ry = Math.atan2(-(B[1] - A[1]), B[0] - A[0]), L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  for (let i = 0; i < n; i++) { const [x, zz] = at((i + 0.5) / n); K.P.box(x, (y0 + y1) / 2, zz, L / n - 0.015, y1 - y0, 0.1, docksWet(mulc(WOOD, 0.75 + 0.5 * hash(i, seed, sd)), seed), { ry, skip: '-y' }); }
  for (const off of [-0.1, 0.1]) { for (const y of [y1 - 0.12, (y0 + y1) / 2, y0 + 0.25]) { const [x, zz] = at(0.5, off); K.P.box(x, y, zz, L, 0.17, 0.09, docksWet(WOOD_D, seed), { ry }); } const [ax, az] = at(0.04, off), [bx, bz] = at(0.96, off); K.P.beam([ax, y0 + 0.3, az], [bx, y1 - 0.2, bz], 0.09, docksWet(WOOD_D, seed), 0.14); }
  K.P.lathe(A[0] - sd * 0.02, y0, A[1], [[0.15, 0], [0.15, y1 - y0 + 0.72], [0, y1 - y0 + 0.8]], 7, docksWet(WOOD_D, seed)); K.P.box(B[0] + sd * 0.05, (y0 + y1) / 2 + 0.1, B[1], 0.14, y1 - y0 + 0.2, 0.2, docksWet(WOOD_D, seed), { ry });
  // the balance beam: in line with the leaf, heavy end out over the quay
  const dx = Math.cos(ry) * sd * Math.sign(Math.cos(ry)), dz = -(B[1] - A[1]) / L, P0 = [A[0] - dx * 0.9, y1 + 0.55, A[1] - dz * 0.9], P1 = [A[0] + dx * reach, y1 + 0.62, A[1] + dz * reach], P2 = [A[0] + dx * (reach + 0.34), y1 + 0.63, A[1] + dz * (reach + 0.34)];
  K.P.beam(P0, P1, 0.24, WOOD, 0.26); K.P.beam(P1, P2, 0.3, PAL.trim, 0.32); boatshedPole(K, [P0[0], y1 + 0.5, P0[2]], [P0[0] - dx * 0.1, y1 - 0.05, P0[2]], 0.09, WOOD_D);
  K.P.beam([A[0] - dx * 0.8, y1 + 0.35, A[1] - dz * 0.8], [A[0] - dx * 0.8, y1 - 0.4, A[1] - dz * 0.8 + 0.12], 0.05, PAL.iron); K.P.box(A[0] - dx * 0.8, y1 + 0.72, A[1] - dz * 0.8, 0.09, 0.26, 0.09, PAL.iron);   // the paddle's rack
}
/** A boat on keel blocks with raking shores, level on a floor at floor(z); y: her waterline. */
function boatshedOnBlocks(K, z, y, floor, col, seed, dry) {
  for (const dz of [-2.5, -0.9, 0.8, 2.4]) { const a = floor(z + dz), top = y - 0.63 + (dz > 2 ? 0.1 : 0); let h = a - 0.05, i = 0; while (h < top - 0.03) { const t = Math.min(0.22, top - h); K.P.box(0, h + t / 2, z + dz, i % 2 ? 0.34 : 0.95, t - 0.01, i % 2 ? 0.7 : 0.3, docksWet(mulc(WOOD, 0.8 + 0.4 * hash(i, dz, seed)), seed), { skip: '-y' }); h += t; i++; } }
  K.P.push(0, y, z); if (dry) boatshedHull(K, 6.2, col, seed, { ribs: true, house: true }); else craftAt(K.P, 'crabber', col, seed); K.P.pop();
  for (const dz of dry ? [-1.8, 1.5] : [-1.9, 0.2, 1.8]) for (const sd of [-1, 1]) { const b = dz > 1.6 ? 0.88 : dz > 1 ? 0.96 : 1.09; K.P.beam([sd * b, y + 0.28, z + dz], [sd * (b + 0.42), floor(z + dz) - 0.03, z + dz], 0.1, WOOD_L); K.P.box(sd * (b + 0.42), floor(z + dz) + 0.02, z + dz, 0.3, 0.07, 0.24, WOOD_D); }
}
/** Steps 2 and 3: the stone dock. Step 2 stands under the open sky, half full, with sheerlegs and a pantiled store; step 3 is dry under a great trussed roof. */
function boatshedDock(K, f, lv, seed) {
  const g = (x, z) => boatshedG(K, f, x, z), dry = lv === 3, half = 2.2, q = 3.6, zs = -5.6, zh = -1.5, zg = 8.7, ze = 9.6, walk = [], boxes = [], obstacles = [], box = (x, z, hw, hd) => boxes.push({ x, z, hw, hd });
  const floor = (z) => (dry ? -0.7 : -0.66 - 0.113 * (z - zh));
  boatshedQuays(K, f, seed, half, q, zh, zs, ze, dry ? 0.52 : 0.42, dry ? 1.6 : 1.2);
  walk.push({ x0: -q - 0.1, x1: q + 0.1, z0: zs - 0.1, z1: zh + 0.05, y: 0 }, { x0: -q - 0.1, x1: -half + 0.09, z0: zh, z1: ze + 0.1, y: 0 }, { x0: half - 0.09, x1: q + 0.1, z0: zh, z1: ze + 0.1, y: 0 });
  for (const [i, y] of [-0.22, -0.44].entries()) { const z = zs - 0.26 - i * 0.34; K.P.box(0, y - 0.2, z, 2.6, 0.4, 0.36, mulc(PAL.granite, 0.9 - 0.08 * i), { skip: '-y' }); walk.push({ x0: -1.3, x1: 1.3, z0: z - 0.18, z1: z + 0.2, y }); }
  // the basin floor (stone sets), and steps down to it in the corner
  const rows = 10; for (let i = 0; i < rows; i++) { const a = zh + (zg - zh) * i / rows, b = zh + (zg - zh) * (i + 1) / rows, n = 4 + (i % 2); for (let k = 0; k < n; k++) { const u = -half + 2 * half * k / n, v = u + 2 * half / n, c0 = mulc(mixc(PAL.stone, PAL.stoneD, 0.35), 0.72 + 0.24 * hash(i, k, seed)), wet = dry ? 0 : Math.max(0, Math.min(1, (i - 2) / 4)), c = mixc(mulc(c0, 1 - 0.3 * wet), PAL.weed, 0.5 * wet * hash(i, k, seed + 2) + (dry ? 0.12 * hash(k, i, seed) : 0.1)); K.P.quad([u, floor(b), b], [v, floor(b), b], [v, floor(a), a], [u, floor(a), a], c); } }
  for (let z = zh; z < zg - 0.05; z += 0.68) walk.push({ x0: -half, x1: half, z0: z, z1: Math.min(zg, z + 0.68), y: floor(z + 0.34) });
  for (const [i, y] of [-0.23, -0.46].entries()) { const z = zh + 0.17 + i * 0.34; K.P.box(-half + 0.6, (y + floor(z) - 0.1) / 2, z, 1.2, y - floor(z) + 0.1, 0.34, mulc(PAL.granite, 0.86 - 0.06 * i), { skip: '-y' }); walk.push({ x0: -half, x1: -half + 1.2, z0: z - 0.17, z1: z + 0.17, y }); }
  // the gates, mitred against the sea, on a granite sill
  const fl = floor(zg); K.P.box(0, fl - 0.35, zg + 0.25, 2 * half, 0.75, 1.0, docksWet(PAL.granite, seed), { skip: '-y' });
  for (const sd of [-1, 1]) boatshedGate(K, sd, half, zg, fl - 0.05, 0.02, 1.75, seed);
  box(0, zg + 0.2, half, 0.35); for (const sd of [-1, 1]) box(sd * (half + 0.9), zg - 0.15, 1.05, 0.3);
  if (!dry) for (const sd of [-1, 1]) box(sd * (half - 0.03), 7.0, 0.03, 1.7);   // the deep end's walls (deeper than a step, so they need a collider)
  for (const sd of [-1, 1]) { docksBollard(K, sd * 2.95, 6.9, sd > 0 && !dry); obstacles.push([sd * 2.95, 6.9, 0.14]); }
  // a mooring chain's rings and a tide board on the basin wall
  K.P.box(-half + 0.03, -0.55, 5.2, 0.04, 1.1, 0.16, PAL.trim); for (let i = 0; i < 4; i++) K.P.box(-half + 0.05, -1.0 + i * 0.28, 5.2, 0.04, 0.13, 0.17, i === 3 ? lin('#b8402e') : PAL.tar);
  const spots = { slip: [0.4, 0, -2.3], door: [-1.3, g(-1.3, -6.75), -6.75], winch: [0, 0, 0] };
  boatshedOnBlocks(K, 3.55, dry ? 0.12 : -0.1, floor, dry ? lin('#2f6f73') : lin('#d8b45a'), seed + 2, dry); box(0, 3.6, 1.22, 3.42);
  (dry ? boatshedHall : boatshedYard)(K, f, seed, { half, q, zs, zh, zg, ze, g, floor, box, obstacles, walk, spots });
  return { boxes, obstacles, walk, spots, top: f.y + (dry ? 8.6 : 6.8) };
}
/** Step 2's yard: sheerlegs over the boat, a capstan, a small stone store with a tiled roof, timber and an anchor. */
function boatshedYard(K, f, seed, o) {
  const { box, obstacles, spots } = o, P = K.P;
  const top = [0, 6.7, 1.0], feet = 3.05, zf = -0.85;   // sheerlegs: two spars crossed at the head, stayed back to the landward corners
  for (const sd of [-1, 1]) { P.beam([sd * feet, 0.05, zf], [-sd * 0.16, top[1] + 0.35, top[2] + 0.08], 0.2, mulc(WOOD, 1.05)); P.box(sd * feet, 0.09, zf, 0.5, 0.18, 0.5, WOOD_D); obstacles.push([sd * feet, zf, 0.2]); spar(P, [sd * 0.05, top[1] - 0.1, top[2]], [sd * 3.35, 0.06, -5.35], 0.035, PAL.rope); docksRing(K, sd * 3.35, 0.04, -5.42, 0.1); }
  { const t = 0.44, u = 1 - t; for (const [a, b] of [[0.44, 0.44]]) P.beam([-feet * u + 0.1 * t, 6.9 * a, zf + 1.9 * t], [feet * u - 0.1 * t, 6.9 * b, zf + 1.9 * t], 0.13, WOOD); }
  for (const y of [top[1] - 0.05, top[1] - 0.2]) P.box(0, y, top[2], 0.42, 0.09, 0.36, PAL.rope);   // the head lashing
  spar(P, [0, top[1] - 0.2, top[2] + 0.1], [0, top[1] - 0.6, top[2] + 0.15], 0.05, PAL.iron); P.box(0, top[1] - 0.72, top[2] + 0.15, 0.16, 0.34, 0.24, WOOD_D); for (const sx of [-0.06, 0.06]) spar(P, [sx, top[1] - 0.8, top[2] + 0.15], [sx, 3.3, top[2] + 0.15], 0.025, PAL.rope);
  P.box(0, 3.15, top[2] + 0.15, 0.15, 0.3, 0.22, WOOD_D); spar(P, [0, 3.02, top[2] + 0.15], [0, 2.82, top[2] + 0.15], 0.05, PAL.iron); spar(P, [0, 2.84, top[2] + 0.15], [0, 2.78, top[2] + 0.32], 0.05, PAL.iron);
  // the capstan at the head: a ribbed barrel with four bars shipped, its fall led up to the sheers
  const cx = -1.15, cz = -3.5; P.lathe(cx, 0, cz, [[0.42, 0], [0.42, 0.1], [0.24, 0.14], [0.2, 0.55], [0.3, 0.72], [0.34, 0.76], [0.34, 0.98], [0.1, 1.04], [0, 1.04]], 9, (x, y, z) => mulc(WOOD, 0.7 + 0.5 * hash(Math.floor(Math.atan2(z, x) * 200), 3, seed))); P.lathe(cx, 0.8, cz, [[0.35, 0], [0.36, 0.12]], 9, PAL.iron);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.5; P.beam([cx + Math.cos(a) * 0.2, 0.87, cz + Math.sin(a) * 0.2], [cx + Math.cos(a) * 1.0, 0.89, cz + Math.sin(a) * 1.0], 0.065, WOOD_L); }
  for (const y of [0.26, 0.36, 0.46]) P.lathe(cx, y, cz, [[0.2, 0], [0.26, 0.05], [0.21, 0.1]], 8, PAL.rope); spar(P, [cx + 0.22, 0.42, cz], [0.0, 0.2, -1.75], 0.035, PAL.rope); P.box(0, 0.12, -1.72, 0.14, 0.24, 0.2, PAL.iron); spar(P, [0, 0.2, -1.7], [0.05, top[1] - 0.65, top[2] + 0.1], 0.025, PAL.rope);
  obstacles.push([cx, cz, 0.75]); spots.winch = [cx + 0.2, 0, cz - 1.25];
  // the store: rough stone, a tiled roof, a teal door and a lit window
  const sx = 2.45, sz = -4.4, sw = 2.0, sd = 2.1, h = 2.35, st = Kit.blockPaint(PAL.stoneL, { seed, tide: -9 });
  P.push(sx, 0, sz);
  for (const [w, x, z, ry] of [[sw, 0, sd / 2, 0], [sw, 0, -sd / 2, Math.PI], [sd, sw / 2, 0, Math.PI / 2], [sd, -sw / 2, 0, -Math.PI / 2]]) { P.push(x, 0, z, ry); Kit.blocksFace(P, w, 0, h, (u, y) => { const p = P.W([u, y, 0]); return st(p[0], p[1], p[2]); }, 0.36, 0.7, seed + ry); P.pop(); }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (let k = 0; k < 4; k++) P.box(a * (sw / 2 - 0.1), 0.3 + k * 0.6, b * (sd / 2 - 0.1), k % 2 ? 0.34 : 0.24, 0.52, k % 2 ? 0.24 : 0.34, mulc(PAL.granite, 0.85 + 0.2 * hash(k, a, b)), { skip: '-y+y' });
  Kit.roof(P, sw, sd, h, { col: roofFn(ROOFC.shingle, seed, 0.35), wallCol: mulc(PAL.stoneL, 0.8), rh: 1.0, oe: 0.3, ov: 0.22, vent: false, trim: mulc(WOOD, 1.1) });
  P.push(-sw / 2, 0, 0.25, -Math.PI / 2); P.box(0, 0.98, 0.03, 1.0, 1.96, 0.07, PAL.granite); for (let i = 0; i < 5; i++) P.box(-0.34 + i * 0.17, 0.92, 0.09, 0.16, 1.8, 0.05, mulc(lin('#3f6f7f'), 0.85 + 0.3 * hash(i, seed))); for (const y of [0.45, 1.45]) P.box(-0.05, y, 0.125, 0.66, 0.06, 0.02, PAL.iron); P.pop();
  P.pop();
  { const q = { u0: -0.35, u1: 0.35, v0: 1.05, v1: 1.75, dp: -0.04 }; pushAll(K, sx, 0, sz + sd / 2); Kit.dressOpening(P, K.G, q, { frame: PAL.trim, wall: PAL.stoneL, noLintel: false }); popAll(K); }
  box(sx, sz, sw / 2 + 0.04, sd / 2 + 0.04);
  // timber and gear along the far side
  for (let i = 0; i < 7; i++) { const row = i < 4 ? 0 : 1; P.box(-3.2 + (row ? 0.13 : 0) + (i - row * 4) * 0.25, 0.13 + row * 0.24, -4.55 + 0.1 * hash(i, seed), 0.23, 0.22, 1.75 + 0.35 * hash(i, seed, 2), mulc(WOOD_L, 0.75 + 0.4 * hash(i, seed, 3))); } box(-2.85, -4.5, 0.55, 1.05);
  { const ax = -3.25, az = 1.4; P.beam([ax - 0.05, 0.05, az - 0.6], [ax - 0.05, 1.0, az + 0.35], 0.09, PAL.iron); P.beam([ax - 0.35, 0.92, az + 0.3], [ax + 0.25, 0.96, az + 0.34], 0.07, WOOD_D); for (const s2 of [-1, 1]) { P.beam([ax - 0.05, 0.08, az - 0.6], [ax - 0.05 + s2 * 0.38, 0.32, az - 0.42], 0.09, PAL.iron); } spar(P, [ax, 0.06, az - 0.4], [ax, 0.95, az + 0.75], 0.05, WOOD_D); obstacles.push([ax, az, 0.35]); }
  docksCask(K, 3.2, 0, 1.0, 5); docksCask(K, 3.15, 0, 1.8, 8); obstacles.push([3.2, 1.0, 0.34], [3.15, 1.8, 0.34]); prop(K, 'coil', 2.9, 3.4, 0, f, 5);
  for (const [x, z] of [[-3.35, -2.5], [3.35, 4.6], [-3.35, 5.0]]) { docksLamp(K, f, x, z, 2.2, 0, { in: z < 0 ? [-3.5, 0, -5.5, -1.6] : [x < 0 ? -3.5 : 2.3, x < 0 ? -2.3 : 3.5, z - 2.8, Math.min(9.4, z + 2.8)] }); obstacles.push([x, z, 0.1]); }
}
/** Step 3's hall: a slated roof on trusses over the whole dock, a boarded shop at its landward end, a hoist with a punt in its slings, a pump and a geared winch. */
function boatshedHall(K, f, seed, o) {
  const { q, box, obstacles, spots, zs } = o, P = K.P, H = 4.9, px = q - 0.18, R = H + 2.75, bays = [-5.4, -2.6, 0.2, 3.1, 6.1, 9.12], sl = lin('#7a6350');
  for (const [i, z] of bays.entries()) {
    for (const sd of [-1, 1]) {
      const x = sd * px; P.box(x, 0.2, z, 0.42, 0.42, 0.42, mulc(PAL.granite, 0.9), { skip: '-y' }); P.box(x, H / 2 + 0.2, z, 0.25, H - 0.4, 0.25, sl, { skip: '-y+y' }); obstacles.push([x, z, 0.2]);
      P.beam([x, H - 1.1, z], [sd * (px - 1.05), H - 0.02, z], 0.14, sl); if (i > 1) P.beam([x, H - 0.95, z], [x, H, z - 0.95], 0.12, sl);
      P.beam([sd * (px + 0.35), H + 0.04, z], [0, R - 0.12, z], 0.15, sl, 0.2); P.beam([0, H + 0.25, z], [sd * px * 0.5, H + 1.42, z], 0.11, sl);
    }
    P.box(0, H + 0.08, z, 2 * px + 0.4, 0.24, 0.18, sl); P.box(0, (H + R) / 2, z, 0.17, R - H - 0.1, 0.17, sl, { skip: '-y+y' });
  }
  for (const sd of [-1, 1]) { P.box(sd * px, H + 0.06, 1.86, 0.22, 0.24, 15.05, sl); P.box(sd * px * 0.52, H + 1.33, 1.8, 0.12, 0.14, 15.2, sl, { skip: '-z+z' }); }
  const slate = roofFn(ROOFC.slate, seed, 0.28); boatshedRoof(K, zs - 0.35, 9.6, px + 0.2, R + 0.03, H + 0.28, slate, PAL.trim);
  // the louvred lantern along the ridge, glazed both sides
  const l0 = -2.4, l1 = 6.2, lw = 0.72, ly = R - 0.62, lt = R + 0.5; for (const sd of [-1, 1]) { P.box(sd * lw, ly + 0.14, (l0 + l1) / 2, 0.08, 0.28, l1 - l0, PAL.trim); P.box(sd * lw, lt, (l0 + l1) / 2, 0.1, 0.12, l1 - l0, PAL.trim); for (let i = 0; i <= 5; i++) P.box(sd * lw, (ly + lt) / 2 + 0.1, l0 + (l1 - l0) * i / 5, 0.1, lt - ly - 0.2, 0.1, PAL.trim, { skip: '-y+y' });
    K.G.push(sd * lw, 0, (l0 + l1) / 2, sd * Math.PI / 2); K.G.tag = 1; const hl = (l1 - l0) / 2, t0 = mulc(PAL.glassOff, 1.25), t1 = mulc(PAL.glassOff, 0.8); for (let i = 0; i < 5; i++) { const a = -hl + 2 * hl * i / 5 + 0.05, b = -hl + 2 * hl * (i + 1) / 5 - 0.05; K.G.gquad([a, ly + 0.28, 0], [b, ly + 0.28, 0], [b, lt - 0.06, 0], [a, lt - 0.06, 0], t0, t0, t1, t1, PAL.glassOn, PAL.glassOn, PAL.glassOnD, PAL.glassOnD); } K.G.pop(); }
  boatshedRoof(K, l0 - 0.2, l1 + 0.2, lw, lt + 0.5, lt + 0.08, slate, PAL.trim); for (const z of [l0, l1]) { P.quad([-lw, ly - 0.2, z], [lw, ly - 0.2, z], [lw, lt + 0.05, z], [-lw, lt + 0.05, z], BOATSHED_RED); P.tri([-lw, lt + 0.05, z], [lw, lt + 0.05, z], [0, lt + 0.48, z], BOATSHED_RED); }
  // the shop end: red boards on the landward gable (a wide way in the middle) and one bay down each side
  const paint = boards(BOATSHED_RED, f.y, seed, f.ry), win = { frame: PAL.trim, wall: BOATSHED_RED, noLintel: true };
  const wall = (W, x, z, ry, ops) => { pushAll(K, x, 0, z, ry); Kit.wallFace(P, W, 0, H, ops, paint, { floorY: 0 }); for (const w of ops) if (!w.door) Kit.dressOpening(P, K.G, w, win); popAll(K); };
  const gate = { u0: -1.35, u1: 1.35, v0: 0, v1: 3.1, door: true, dp: 0.16 };
  wall(2 * px, 0, -5.54, Math.PI, [gate]);
  for (const sd of [-1, 1]) { wall(2.8, sd * (px + 0.13), -4.0, sd * Math.PI / 2, [{ u0: -0.95, u1: -0.1, v0: 1.1, v1: 2.3, dp: 0.1 }, { u0: 0.1, u1: 0.95, v0: 1.1, v1: 2.3, dp: 0.1 }]); box(sd * (px + 0.1), -4.0, 0.1, 1.5); box(sd * 2.42, -5.5, 1.06, 0.12); for (const z of [-5.52, -2.6]) P.box(sd * (px + 0.13), H / 2, z, 0.12, H, 0.16, PAL.trim, { skip: '-y+y' }); }
  P.tri([-px - 0.1, H, -5.56], [px + 0.1, H, -5.56], [0, R - 0.1, -5.56], paint); P.box(0, H + 0.02, -5.6, 2 * px + 0.3, 0.16, 0.08, PAL.trim); for (const sd of [-1, 1]) P.box(sd * 1.42, 1.58, -5.62, 0.16, 3.16, 0.12, PAL.trim, { skip: '-y' }); P.box(0, 3.2, -5.62, 3.0, 0.18, 0.12, PAL.trim);
  { const w = { u0: -0.5, u1: 0.5, v0: H + 0.55, v1: H + 1.4, dp: -0.03 }; pushAll(K, 0, 0, -5.57, Math.PI); Kit.dressOpening(P, K.G, w, win); popAll(K); }
  for (const sd of [-1, 1]) { P.box(sd * 2.0, 1.52, -5.68, 1.15, 0.14, 0.05, mulc(BOATSHED_RED, 0.7)); boatshedBoards(K, sd * 1.5, -5.74, sd * 2.75, -5.74, () => 0.05, () => 3.05, 0.25, lin('#6f8f8a'), seed + sd); for (const y of [0.6, 2.4]) P.box(sd * 2.12, y, -5.78, 1.2, 0.12, 0.04, mulc(lin('#6f8f8a'), 0.75)); }   // the sliding doors, run back
  P.box(0, 3.4, -5.76, 5.7, 0.07, 0.06, PAL.iron);
  // the hoist: an iron rail under the ties, a trolley, chains and a punt in the slings over the shop floor
  P.box(0, H - 0.14, 1.3, 0.12, 0.2, 13.0, PAL.iron, { skip: '-z' }); const hz = -3.7, hy = 3.0; P.box(0, H - 0.34, hz, 0.34, 0.22, 0.5, lin('#c9a14a')); for (const x of [-0.07, 0.07]) P.beam([x, H - 0.4, hz], [x, 4.15, hz], 0.03, PAL.iron); P.box(0, 4.08, hz, 0.16, 0.2, 0.2, PAL.iron); P.box(0, 3.94, hz, 0.1, 0.1, 1.7, WOOD_D);
  for (const dz of [-0.8, 0.8]) for (const sd of [-1, 1]) { P.beam([0, 3.95, hz + dz], [sd * 0.64, hy + 0.5, hz + dz], 0.035, PAL.rope); P.beam([sd * 0.64, hy + 0.5, hz + dz], [0, hy - 0.24, hz + dz], 0.05, PAL.rope); }
  K.P.push(0, hy, hz); craftAt(K.P, 'punt', '#c8603a', 6, { bare: true }); K.P.pop(); for (const dz of [-0.1, 0.06]) P.beam([0.17, H - 0.3, hz + dz], [0.17, 1.3, hz + dz], 0.022, PAL.iron);
  // the geared winch
  { const x = -2.55, z = -2.35; for (const s2 of [-0.42, 0.42]) { P.beam([x + s2, 0, z - 0.34], [x + s2, 0.95, z], 0.09, PAL.iron); P.beam([x + s2, 0, z + 0.34], [x + s2, 0.95, z], 0.09, PAL.iron); } P.push(x, 0.86, z, 0, 0, Math.PI / 2); P.lathe(0, -0.36, 0, [[0.2, 0], [0.14, 0.03], [0.14, 0.62], [0.2, 0.65]], 8, PAL.rope); P.lathe(0, 0.4, 0, [[0, 0], [0.38, 0], [0.38, 0.07], [0, 0.07]], 12, lin('#5d6f63')); P.lathe(0, 0.55, 0, [[0, 0], [0.035, 0], [0.035, 0.2], [0, 0.2]], 5, PAL.iron); P.pop(); P.push(x, 0.5, z + 0.27, 0, 0, Math.PI / 2); P.lathe(0, 0.4, 0, [[0, 0], [0.13, 0], [0.13, 0.08], [0, 0.08]], 8, PAL.brass); P.pop(); P.beam([x - 0.7, 0.86, z], [x - 0.7, 0.56, z + 0.25], 0.05, PAL.iron); P.beam([x - 0.7, 0.56, z + 0.25], [x - 0.9, 0.56, z + 0.25], 0.05, WOOD_L); box(x, z, 0.62, 0.36); spots.winch = [x + 0.95, 0, z - 0.3]; }
  // the hand pump at the basin's head, clear of the way onto the quay: a long lever, its pipe over the floor, along the quay and out past the gate
  { const x = 1.55, u = 2.45, z = -2.0, gc = lin('#3d5a4a'); P.lathe(x, 0, z, [[0.3, 0], [0.3, 0.08], [0.17, 0.12], [0.16, 0.95], [0.21, 1.0], [0.21, 1.08], [0, 1.14]], 8, gc); P.beam([x, 1.06, z], [x, 1.32, z], 0.09, PAL.iron); P.beam([x, 1.12, z - 0.95], [x, 1.42, z + 0.45], 0.07, PAL.iron); P.beam([x - 0.3, 1.1, z - 1.05], [x + 0.3, 1.1, z - 1.05], 0.06, WOOD_L); P.beam([x, 0.3, z], [x - 0.35, 0.05, z + 0.62], 0.1, gc); P.beam([x - 0.35, 0.08, z + 0.6], [x - 0.35, -0.6, z + 0.62], 0.1, gc); P.beam([x, 0.72, z], [x + 0.36, 0.07, z + 0.02], 0.1, gc); P.beam([x + 0.33, 0.06, z + 0.02], [u + 0.05, 0.06, z + 0.02], 0.1, gc); P.beam([u, 0.06, z], [u, 0.08, 9.8], 0.1, gc); P.beam([u, 0.1, 9.75], [u, -0.35, 9.86], 0.1, gc); for (const pz of [1.6, 5.6]) P.box(u, 0.08, pz, 0.17, 0.17, 0.07, PAL.brass); obstacles.push([x, z, 0.3]); }
  // the bench along one wall with its vice and lamp, planks racked along the other, a ladder to the boat's rail
  P.push(2.95, 0, -4.15, Math.PI / 2); Kit.prop.table(P, 4); P.box(0.3, 0.88, 0.05, 0.2, 0.16, 0.24, PAL.iron); P.box(-0.35, 0.82, 0, 0.4, 0.06, 0.2, WOOD_L); P.box(-0.1, 0.83, -0.25, 0.3, 0.08, 0.08, lin('#b8402e')); P.pop(); box(2.95, -4.15, 0.47, 0.67);
  for (const z of [-5.0, -3.4]) for (const y of [0.55, 1.15]) P.beam([-3.4, y, z], [-2.75, y + 0.04, z], 0.08, WOOD_D); for (let i = 0; i < 6; i++) P.box(-3.24 + (i % 3) * 0.2, (i < 3 ? 0.63 : 1.23), -4.2 + 0.12 * (hash(i, seed) - 0.5), 0.18, 0.08, 2.3, mulc(WOOD_L, 0.75 + 0.4 * hash(i, seed, 2))); for (const z of [-5.0, -3.4]) P.box(-2.76, 0.6, z, 0.09, 1.25, 0.09, WOOD_D); box(-3.05, -4.2, 0.36, 1.2);
  { const x = 1.42, z = 1.2; for (const dz of [-0.2, 0.2]) P.beam([x + 0.35, -0.7, z + dz], [x - 0.3, 1.25, z + dz], 0.06, WOOD_L); for (let i = 1; i < 6; i++) { const t = i / 6; P.box(x + 0.35 - 0.65 * t, -0.7 + 1.95 * t, z, 0.05, 0.05, 0.4, WOOD); } }
  docksCask(K, 3.24, 0, 1.55, 5); obstacles.push([3.24, 1.55, 0.34]); { P.push(-3.15, 0, 4.4, 0.1); Kit.prop.crate(P, 0.85, 3); P.pop(); box(-3.15, 4.4, 0.34, 0.34); }
  // lamps hung from the ties, and their light on the floor
  for (const [x, z, y, r] of [[-1.7, bays[1], 3.6, [-3.4, 3.4, -5.4, -1.6]], [-2.7, bays[3], 3.5, [-3.5, -2.3, 0.2, 5.9]], [2.7, bays[3], 3.5, [2.3, 3.5, 0.2, 5.9]], [0, bays[5], 3.3, null]]) { docksLantern(K, x, y, z, H - 0.6 - y); const [wx, wz] = toWorld(f, x, z); Kit.lampHalo(K, wx, f.y + y + 0.24, wz, 0.9, 0.55); K.Wl.at(f.x, f.y, f.z, f.ry); if (r) docksGlow(K, x, z, 0.03, r, 3.8, 0.55); }
}

/**
 * What you stand on and bump into round a Kit.plot (also under Kit.buildHouse): the terrace, its stair down to the ground (one rectangle a
 * tread) and the stair's two side walls. s as passed to Kit.plot: { stoop, doorX }. Returns { walk, boxes } in the plot's local frame.
 */
export function plotWalk(K, f, w, d, s = {}) {
  const x0 = -w / 2 - 1.0, x1 = w / 2 + 1.0, z0 = -d / 2 - 0.9, z1 = d / 2 + (s.stoop ?? 0.5), top = -0.03, doorX = s.doorX ?? 0, walk = [{ x0, x1, z0, z1, y: top }], boxes = [];
  let zEnd = z1;
  for (let i = 0; i < 24; i++) {   // town-kit.js plot(): the same treads
    const lz = z1 + 0.18 + i * 0.36, y = top - (i + 1) * 0.22, [wx, wz] = toWorld(f, doorX, lz), g = K.H(wx, wz) - f.y;
    if (g > y - 0.02) break;
    walk.push({ x0: doorX - 0.8, x1: doorX + 0.8, z0: lz - 0.18, z1: lz + 0.18, y }); zEnd = lz + 0.18;
    if (y - g < 0.27) break;
  }
  if (zEnd > z1) for (const sd of [-1, 1]) boxes.push({ x: doorX + sd * 0.89, z: (z1 + zEnd) / 2, hw: 0.1, hd: (zEnd - z1) / 2 });
  return { walk, boxes };
}

// ───────────── parts for the house, the trophy wall and the lookout (local frame) ─────────────
// Real courses, boards and stones instead of one painted plane: near by you see laths, tiles and thatch, and they catch the light.
const HC = { grey: lin('#9c8f7c'), greyD: lin('#75695a'), greyL: lin('#b8ab94'), white: PAL.trim, thatch: lin('#c4aa69'), thatchD: lin('#9a8250'), blue: lin('#3f7f96'), oil: lin('#e2b23a'), red: lin('#b8442f'), leaf: lin('#5a8a3a'), leafD: lin('#3f6a30'), canvas: lin('#e6dcc4'), flag: lin('#2e5fa0') };
const houseLerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const HOUSE_LEAF = ['#5a8a3a', '#6d9c45', '#47752f'].map(lin), HOUSE_BLOOM = ['#e86f8f', '#f2c14e', '#f4f0e6', '#e8553d', '#a98be0'].map(lin);
/** Tile colours: each its own tone, moss low down and in patches. t runs from the eave (0) to the ridge (1). */
const houseTone = (base, seed, moss = 0.3, spread = 0.24) => (u, t, k, j) => {
  const c = mulc(base, 1 - spread / 2 + spread * hash(k, j, seed)), m = Kit.vnoise(u * 7 + seed, t * 4, 3) - 0.35 - t * 0.35 + 0.15 * hash(k, j, 5);
  return m > 0 ? mixc(c, PAL.moss, Math.min(0.7, m * 2.4) * moss * 2) : c;
};
/**
 * One roof slope laid in courses: A, B the eave (left, right seen from outside), C, D the ridge (right, left). Every course laps the one
 * below and stands proud of it by `lip`; `rag` lets the lower edge wander (thatch: a ragged fringe, shingles: uneven butts).
 * o: { n, cols, col(u, t, k, j), lip, rag, zig, seed }
 */
function houseCourses(P, A, B, C, D, o) {
  const pt = (u, t) => houseLerp(houseLerp(A, B, u), houseLerp(D, C, u), t), e1 = [0, 1, 2].map((i) => B[i] - A[i]), e2 = [0, 1, 2].map((i) => D[i] + C[i] - A[i] - B[i]);
  const N = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], nl = Math.hypot(...N), up = (p, h) => [0, 1, 2].map((i) => p[i] + N[i] / nl * h);
  const { n, cols, seed = 0 } = o, lip = o.lip ?? 0.045, rag = o.rag ?? 0.12;
  for (let j = 0; j < n; j++) {
    const sh = (j % 2) * 0.5, E = [0]; for (let k = 0; k <= cols; k++) { const u = (k + sh) / cols; if (u > 0.02 && u < 0.98) E.push(u); } E.push(1);
    const lo = (k) => (j - 0.12 * (j ? 1 : 0) - rag * hash(k, j, seed + 3)) / n, t1 = (j + 1) / n;
    for (let k = 0; k + 1 < E.length; k++) {
      const u0 = E[k], u1 = E[k + 1], ta = lo(k), tb = o.zig ? lo(k + 1) : ta, a0 = pt(u0, ta), b0 = pt(u1, tb), a = up(a0, lip), b = up(b0, lip), c = up(pt(u1, t1), 0.012), d = up(pt(u0, t1), 0.012);
      const cl = o.col((u0 + u1) / 2, j / n, k, j), lit = mulc(cl, 1.08), shade = mulc(cl, 0.7), dark = mulc(cl, 0.52);
      P.gquad(a, b, c, d, lit, lit, shade, shade); P.gquad(a0, b0, b, a, dark, dark, mulc(cl, 0.8), mulc(cl, 0.8));
      if (!k) P.tri(a0, a, d, dark); if (k + 2 === E.length) P.tri(b0, c, b, dark);
    }
  }
}
/**
 * A pitched roof in courses, ridge along local x, centred on z 0: walls end at half depth a and height y; oe, ov the overhangs at eaves and
 * verges (ovL, ovR for each side); valF, valB: where the front or back eave stops short at a valley. front, rear: false leaves a slope out. Returns { slope, y1, ze } (also what Kit.dormer reads).
 */
function houseRoof(P, W, a, y, rh, o) {
  const sl = rh / a, oe = o.oe ?? 0.4, xl = -W / 2 - (o.ovL ?? o.ov ?? 0.3), xr = W / 2 + (o.ovR ?? o.ov ?? 0.3), y1 = y + rh, ze = a + oe, ye = y - oe * sl, L = Math.hypot(ze, y1 - ye), n = o.n ?? Math.max(3, Math.round(L / (o.course ?? 0.42))), cols = o.cols ?? Math.max(4, Math.round((xr - xl) / (o.tile ?? 0.6)));
  const back = o.oeB ?? oe, zb = -a - back, yb = y - back * sl;
  const vf = o.valF ?? xr, vb = o.valB ?? xr; if (o.front !== false) houseCourses(P, [xl, ye, ze], [vf, ye, ze], [xr, y1, 0], [xl, y1, 0], { ...o, n, cols });
  if (o.rear !== false) houseCourses(P, [vb, yb, zb], [xl, yb, zb], [xl, y1, 0], [xr, y1, 0], { ...o, n, cols, seed: (o.seed ?? 0) + 17 });
  const trim = o.trim, soff = mulc(trim || WOOD_D, 0.62);
  P.quad([xl, ye - 0.05, ze - 0.03], [vf, ye - 0.05, ze - 0.03], [vf, y - 0.05, a - 0.05], [xl, y - 0.05, a - 0.05], soff); P.quad([vb, yb - 0.05, zb + 0.03], [xl, yb - 0.05, zb + 0.03], [xl, y - 0.05, -a + 0.05], [vb, y - 0.05, -a + 0.05], soff);
  if (trim) {   // fascia and bargeboards with a little depth
    P.box((xl + vf) / 2, ye - 0.05, ze - 0.03, vf - xl, 0.14, 0.05, trim); P.box((xl + vb) / 2, yb - 0.05, zb + 0.03, vb - xl, 0.14, 0.05, trim);
    for (const [x, on] of [[xl, o.bargeL ?? 1], [xr, o.bargeR ?? 1]]) if (on) { P.beam([x, ye - 0.02, ze], [x, y1 + 0.02, 0], 0.07, trim, 0.22); P.beam([x, yb - 0.02, zb], [x, y1 + 0.02, 0], 0.07, trim, 0.22); }
  }
  const rc = o.ridge ?? mulc(o.col(0.5, 0.99, 1, 1), 0.8), rn = Math.max(3, Math.round((xr - xl) / 1.0));   // ridge tiles
  for (let i = 0; i < rn; i++) { const w = (xr - xl) / rn; P.box(xl + w * (i + 0.5), y1 + 0.05, 0, w + 0.02, 0.1 + 0.03 * (i % 2), 0.26, mulc(rc, 0.88 + 0.24 * hash(i, o.seed ?? 0, 4))); }
  return { slope: sl, y1, ze: a + 0.42, ye };
}
/** Vertical boards on the face z = 0 (facing +z), from y0 up to top(u), cut round the openings; each board its own width, tone and depth. */
function houseBoards(P, W, y0, top, ops, col, o = {}) {
  const bw = o.bw ?? 0.24, seed = o.seed ?? 0, cuts = [-W / 2, W / 2, ...(o.cuts || []), ...ops.flatMap((q) => [q.u0, q.u1])].filter((u) => u >= -W / 2 - 1e-6 && u <= W / 2 + 1e-6).sort((a, b) => a - b); let id = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const L = cuts[i + 1] - cuts[i]; if (L < 0.02) continue; const n = Math.max(1, Math.round(L / bw)), w = []; let s = 0; for (let k = 0; k < n; k++) { w.push(0.7 + 0.6 * hash(k, i, seed)); s += w[k]; }
    let u = cuts[i];
    for (let k = 0; k < n; k++) {
      const a = u, b = u + w[k] / s * L, m = (a + b) / 2, z = 0.012 + 0.03 * hash(++id, seed, 2), c = col(m, id), rough = (o.rough ?? 0) * (hash(id, seed, 6) - 0.5); u = b;
      const holes = ops.filter((q) => m > q.u0 && m < q.u1).sort((p, q) => p.v0 - q.v0), seg = []; let y = y0; for (const h of holes) { if (h.v0 > y + 0.02) seg.push([y, h.v0, 0]); y = Math.max(y, h.v1); } seg.push([y, null, 1]);
      for (const [ya, yb, end] of seg) {
        const ta = end ? top(a) + rough : yb, tb = end ? top(b) + rough : yb; if (Math.max(ta, tb) < ya + 0.02) continue;
        const foot = mulc(mixc(c, PAL.weed, ya <= y0 + 0.01 ? 0.25 : 0), ya <= y0 + 0.01 ? 0.62 : 1), hi = mulc(c, 1.08);
        P.gquad([a, ya, z], [b, ya, z], [b, tb, z], [a, ta, z], foot, foot, hi, hi);
        P.quad([b, ya, z], [b, ya, -0.03], [b, tb, -0.03], [b, tb, z], mulc(c, 0.5)); P.quad([a, ya, -0.03], [a, ya, z], [a, ta, z], [a, ta, -0.03], mulc(c, 0.5));
      }
    }
  }
}
/** Lapped weatherboards on the face z = 0, y0 to y1; half(y) gives half the wall's width at a height (a gable narrows), centred on u = cu. */
function houseClap(P, y0, y1, half, ops, base, seed, o = {}) {
  const n = Math.round((y1 - y0) / (o.h ?? 0.29)), h = (y1 - y0) / n, cu = o.cu ?? 0;
  for (let j = 0; j < n; j++) {
    const ya = y0 + j * h, yb = ya + h, wa = half(ya + 0.01), wb = half(yb - 0.01); if (wa < 0.04) continue;
    const cut = ops.filter((q) => q.v0 < (ya + yb) / 2 && q.v1 > (ya + yb) / 2).sort((p, q) => p.u0 - q.u0), runs = []; let u = cu - wa; for (const q of cut) { if (q.u0 > u + 0.02) runs.push([u, q.u0]); u = q.u1; } if (cu + wa > u + 0.02) runs.push([u, cu + wa]);
    for (const [a, b] of runs) {
      const c = mulc(base, 0.93 + 0.1 * hash(j, Math.round(a * 9), seed)), low = ya - y0 < 0.7 && !o.noGrime ? 1 - (0.7 - (ya - y0)) * 0.45 : 1, cc = mulc(c, low), a1 = a <= cu - wa + 1e-6 ? cu - wb : a, b1 = b >= cu + wa - 1e-6 ? cu + wb : b;
      P.gquad([a, ya, 0.035], [b, ya, 0.035], [b1, yb, 0.008], [a1, yb, 0.008], mulc(cc, 1.05), mulc(cc, 1.05), mulc(cc, 0.8), mulc(cc, 0.8)); P.quad([a, ya, 0], [b, ya, 0], [b, ya, 0.035], [a, ya, 0.035], mulc(cc, 0.45));
    }
  }
}
/** A wall in an island's own way (STYLE.face): upright boards, or stone up to the sills with boards above. Like houseClap. */
function houseFace(P, y0, y1, half, ops, base, seed) {
  const top = (u) => { let a = y0, b = y1; if (half(b) >= Math.abs(u) - 1e-6) return b; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (half(m) >= Math.abs(u)) a = m; else b = m; } return a; }, W = 2 * half(y0), wins = ops.filter((q) => !q.door), sill = STYLE.face === 'stone' ? Math.min(y0 + 1.1, ...wins.map((q) => q.v0)) - 0.02 : y0;
  if (sill > y0) {
    for (const [a, b] of shopSpans(-W / 2, W / 2, y0, sill, ops)) P.quad([a, y0, 0], [b, y0, 0], [b, sill, 0], [a, sill, 0], mulc(PAL.stoneD, 0.6));
    shopRows(y0, sill, [], 0.3).forEach(([ya, yb], r) => { for (const [a, b] of shopSpans(-W / 2, W / 2, ya, yb, ops)) { let u = a; for (let k = 0; u < b - 0.02; k++) { let q = Math.min(b, u + 0.36 + 0.5 * hash(k, r, seed)); if (b - q < 0.2) q = b; P.quad([u + 0.012, ya + 0.012, 0.03], [q - 0.012, ya + 0.012, 0.03], [q - 0.012, yb - 0.012, 0.03], [u + 0.012, yb - 0.012, 0.03], mulc(PAL.stone, 0.76 + 0.42 * hash(k, r, seed + 4))); u = q; } } });
    for (const [a, b] of shopSpans(-W / 2, W / 2, sill, sill + 0.01, ops)) P.box((a + b) / 2, sill + 0.03, 0.02, b - a, 0.08, 0.1, PAL.stoneL, { skip: '-y-z' });
  }
  houseBoards(P, W, sill, top, ops, (u, i) => mulc(base, 0.82 + 0.3 * hash(i, seed, 8)), { seed, bw: 0.27, cuts: half(y1) < W / 2 - 0.1 ? [0] : [] });
}
/** An island roof's courses: thatch lies thick and ragged where shingles lie flat. */
const houseCover = (o) => (STYLE && STYLE.cover === 'thatch' ? { ...o, ...(o.cols ? { cols: Math.round(o.cols * 1.5) } : { tile: 0.44, course: 0.46 }), rag: 0.5, lip: 0.1, zig: true } : o);
/** The sides of an opening, `dp` deep (a door has no bottom). */
function houseReveal(P, q, col) {
  const d = q.dp ?? 0.16, { u0, u1, v0, v1 } = q, k = mulc(col, 0.55);
  P.quad([u0, v0, -d], [u0, v1, -d], [u0, v1, 0.03], [u0, v0, 0.03], k); P.quad([u1, v0, 0.03], [u1, v1, 0.03], [u1, v1, -d], [u1, v0, -d], k); P.quad([u0, v1, -d], [u1, v1, -d], [u1, v1, 0.03], [u0, v1, 0.03], mulc(k, 0.7));
  if (!q.door) P.quad([u0, v0, 0.03], [u1, v0, 0.03], [u1, v0, -d], [u0, v0, -d], mulc(col, 0.8));
}
/** A window in an opening of the face: glass that lights at night, frame, bars, sill and head. o: { trim, shut (colour), box (flowers), curtain, tag, bars: [across, up] } */
function houseWindow(K, q, o = {}) {
  const { P, G } = K, d = q.dp ?? 0.16, w = q.u1 - q.u0, h = q.v1 - q.v0, cu = (q.u0 + q.u1) / 2, cv = (q.v0 + q.v1) / 2, tr = o.trim ?? PAL.trim, [nb, nv] = o.bars ?? [2, 2], gz = -d + 0.02, bot = mulc(PAL.glassOff, 1.3), top = mixc(PAL.glassOff, [0.1, 0.14, 0.2], 0.5);
  G.tag = o.tag ?? 1; G.gquad([q.u0, q.v0, gz], [q.u1, q.v0, gz], [q.u1, q.v1, gz], [q.u0, q.v1, gz], bot, bot, top, top, PAL.glassOn, PAL.glassOn, PAL.glassOnD, PAL.glassOnD);
  if (o.curtain) for (const s of [-1, 1]) P.gquad([cu + s * w * 0.48, q.v0 + 0.03, gz + 0.012], [cu + s * w * 0.3, q.v0 + 0.03, gz + 0.012], [cu + s * w * 0.12, q.v1 - 0.03, gz + 0.012], [cu + s * w * 0.48, q.v1 - 0.03, gz + 0.012], mulc(o.curtain, 0.8), mulc(o.curtain, 0.8), o.curtain, o.curtain);
  const bar = (u0, u1, v0, v1, z) => P.quad([u0, v0, z], [u1, v0, z], [u1, v1, z], [u0, v1, z], tr), fz = gz + 0.05;
  for (const s of [-1, 1]) P.box(cu + s * (w / 2 - 0.035), cv, fz - 0.02, 0.07, h, 0.05, tr, { skip: s > 0 ? '-z-y+y+x' : '-z-y+y-x' });
  P.box(cu, q.v0 + 0.035, fz - 0.02, w, 0.07, 0.05, tr, { skip: '-z-x+x-y' }); bar(q.u0, q.u1, q.v1 - 0.07, q.v1, fz);
  for (let i = 1; i < nb; i++) { const u = q.u0 + w * i / nb; bar(u - 0.02, u + 0.02, q.v0, q.v1, fz - 0.01); }
  for (let i = 1; i < nv; i++) { const y = q.v0 + h * i / nv; bar(q.u0, q.u1, y - 0.02, y + 0.02, fz - 0.012); }
  const f = o.face ?? 0.04, tc = o.case ?? tr;   // casing on the wall
  for (const s of [-1, 1]) P.box(cu + s * (w / 2 + 0.056), cv, f, 0.1, h + 0.02, 0.06, tc, { skip: '-z-y+y' });
  P.box(cu, q.v1 + 0.07, f + 0.01, w + 0.3, 0.14, 0.09, tc, { skip: '-z' }); P.box(cu, q.v0 - 0.045, f + 0.05, w + 0.3, 0.09, 0.2, o.sill ?? tc, { skip: '-z' });
  if (o.shut) for (const s of [-1, 1]) {   // board shutters on strap hinges, standing a little off the wall
    P.push(cu + s * (w / 2 + 0.12), cv, f + 0.03, s * -0.16); const sw = w / 2 + 0.02, sc = o.shut;
    for (let i = 0; i < 3; i++) P.box(s * sw * (i + 0.5) / 3, 0, 0, sw / 3 - 0.012, h + 0.04, 0.035, mulc(sc, 0.88 + 0.22 * hash(i, Math.round(cu * 10 + s), 4)), { skip: i === 2 ? (s > 0 ? '-z-x-y+y' : '-z+x-y+y') : '-z-x+x-y+y' });
    for (const y of [-0.32, 0.32]) { P.box(s * sw / 2, y * h, 0.03, sw - 0.04, 0.09, 0.03, mulc(sc, 0.8), { skip: '-z-x+x+y' }); P.box(s * sw * 0.36, y * h, 0.05, sw * 0.72, 0.035, 0.012, PAL.iron, { skip: '-z-x+x-y+y' }); }
    P.pop();
  }
  if (o.box) houseFlowers(P, cu, q.v0 - 0.2, f + 0.2, w + 0.16, o.box);
}
/** A small bloom: five open petals round a pale eye, nodding its own way (without leaf cards: a plain cup). */
function houseBloom(P, x, y, z, r, col) {
  if (!P.leaves) return P.lathe(x, y, z, [[0, 0], [r * 1.15, r * 1.3]], 4, col);
  const h = hash(x * 13, y * 7, z * 11), R = r * 1.25; P.push(x, y, z, h * 6.28, 0.35 + 0.6 * hash(z * 9, x * 5));
  for (let k = 0; k < 5; k++) { const a = k * 1.2566, p = (q, d, up) => [Math.sin(q) * d, up, Math.cos(q) * d]; P.quad([0, 0, 0], p(a - 0.5, R * 0.68, R * 0.3), p(a, R * 1.12, R * 0.4), p(a + 0.5, R * 0.68, R * 0.3), mulc(col, 0.84 + 0.13 * (k % 3))); }
  P.lathe(0, R * 0.1, 0, [[R * 0.3, 0], [0, R * 0.26]], 4, [0.85, 0.6, 0.16]); P.pop();
}
/** One plant of a bed, knee high at r = 0.25: four habits by turns, so that no two neighbours are the same. Returns how high its flowers stand. */
function housePlant(P, x, y, z, r, k, seed) {
  const c = mulc(HOUSE_LEAF[(k + seed + 9) % 3], 0.62 + 0.22 * hash(k, seed, 3)), kind = (((k * 3 + seed) % 5) + 5) % 5;
  if (kind === 0) { mass(P, x, y + r * 0.95, z, r * 1.15, r * 0.95, 9, c, { size: [r * 0.95, r * 1.45], cells: ['bushy'], core: 0.45, sway: 0.01, belly: 0.75, small: true }); return r * 1.75; }
  if (kind === 1) { herb(P, x, y, z, r * 1.2, r * 1.3, mulc(c, 1.12), { cells: ['rosette'], n: 5 }); return r * 1.35; }
  if (kind === 2) { herb(P, x, y, z, r * 0.95, r * 2.1, mulc(c, 0.95), { cells: ['glossy', 'twig'], n: 5 }); return r * 2.0; }
  if (kind === 3) { herb(P, x, y, z, r * 1.25, r * 1.1, mulc(c, 1.2), { cells: ['spoon', 'bushy'], n: 6 }); return r * 1.2; }
  mass(P, x, y + r * 0.8, z, r * 1.05, r * 0.8, 7, mulc(c, 1.05), { size: [r * 0.9, r * 1.3], cells: ['round', 'bushy'], core: 0.4, sway: 0.01, belly: 0.75, small: true }); return r * 1.5;
}
/** A planter full of leaves and flowers (a window box, or a tub's top): its board front faces +z. */
function houseFlowers(P, x, y, z, w, seed, bare) {
  if (!bare) { P.box(x, y, z, w, 0.22, 0.24, mulc(WOOD, 0.95)); for (const s of [-1, 1]) P.box(x + s * w * 0.36, y - 0.15, z - 0.08, 0.05, 0.14, 0.1, WOOD_D); }
  const n = Math.max(3, Math.round(w / 0.26));
  for (let i = 0; i < n; i++) {
    const px = x - w / 2 + w * (i + 0.5) / n, r = 0.15 + 0.05 * hash(i, seed), pz = z + 0.03 * (hash(i, seed, 2) - 0.5);
    if (P.leaves) {   // leaves crowding over the board, some hanging, and blooms on top of them
      const c = mulc(HOUSE_LEAF[((i + seed) % 3 + 3) % 3], 0.62 + 0.2 * hash(i, seed, 3)); herb(P, px, y + 0.03, pz + 0.02, r * 1.05, r * 1.7, c, { cells: [['bushy', 'glossy', 'rosette'][((i + seed) % 3 + 3) % 3]], n: 5 }); if (i % 2) herb(P, px + 0.06, y - 0.13, pz + 0.13, 0.12, 0.26, mulc(c, 1.1), { cells: ['twig', 'succ'], n: 2 });
      for (let k = 0; k < 3; k++) houseBloom(P, px + (hash(i, k, seed) - 0.5) * 0.24, y + 0.13 + r * (0.7 + 0.8 * hash(k, i, seed)), pz + 0.02 + 0.13 * hash(i, k, seed + 1), 0.045 + 0.015 * hash(k, i, 5), HOUSE_BLOOM[(((i >> 1) + (k === 2 ? 2 : 0) + seed) % 5 + 5) % 5]);
      continue;
    }
    P.lathe(px, y + 0.06, pz, [[r, 0], [r * 0.85, r * 0.9], [0, r * 1.7]], 5, mulc(HOUSE_LEAF[(i + seed) % 3], 0.85 + 0.3 * hash(i, seed, 3)));
    for (let k = 0; k < 2; k++) houseBloom(P, px + (hash(i, k, seed) - 0.5) * 0.2, y + 0.15 + r * hash(k, i, seed), pz + 0.05 + 0.09 * hash(i, k, seed + 1), 0.06, HOUSE_BLOOM[(i + k + seed) % 5]);
  }
}
/** A plank door shut in its opening: boards, ledges, strap hinges, a ring, casing and a threshold. o.pane: a lit pane in the upper half. */
function houseDoor(K, q, col, o = {}) {
  const { P, G } = K, d = q.dp ?? 0.16, w = q.u1 - q.u0, h = q.v1 - q.v0, cu = (q.u0 + q.u1) / 2, cv = (q.v0 + q.v1) / 2, tr = o.trim ?? PAL.trim, n = 5, z = -d + 0.05, f = o.face ?? 0.04;
  if (!o.open) { for (let i = 0; i < n; i++) P.box(q.u0 + w * (i + 0.5) / n, cv, z, w / n - 0.012, h, 0.05, mulc(col, 0.85 + 0.28 * hash(i, q.v1, 7)), { skip: '-z-y' });
  P.quad([q.u0, q.v0, z - 0.01], [q.u1, q.v0, z - 0.01], [q.u1, q.v1, z - 0.01], [q.u0, q.v1, z - 0.01], PAL.soot);
  for (const y of [0.2, o.pane ? 0.5 : 0.8]) { P.box(cu, q.v0 + h * y, z + 0.035, w - 0.08, 0.14, 0.04, mulc(col, 0.8), { skip: '-z' }); P.box(cu - 0.06, q.v0 + h * y, z + 0.06, w - 0.2, 0.035, 0.012, PAL.iron, { skip: '-z' }); }
  if (o.pane) { G.tag = 1; const a = cu - w * 0.27, b = cu + w * 0.27, y0 = q.v0 + h * 0.6, y1 = q.v0 + h * 0.9, zz = z + 0.034, off = PAL.glassOff; G.gquad([a, y0, zz], [b, y0, zz], [b, y1, zz], [a, y1, zz], off, off, off, off, PAL.glassOn, PAL.glassOn, PAL.glassOnD, PAL.glassOnD); P.box(cu, (y0 + y1) / 2, zz + 0.01, 0.035, y1 - y0, 0.03, tr, { skip: '-z' }); P.box(cu, (y0 + y1) / 2, zz + 0.01, b - a, 0.035, 0.03, tr, { skip: '-z' }); for (const y of [y0, y1]) P.box(cu, y, zz + 0.012, b - a + 0.1, 0.05, 0.04, tr, { skip: '-z' }); for (const x of [a, b]) P.box(x, (y0 + y1) / 2, zz + 0.012, 0.05, y1 - y0, 0.04, tr, { skip: '-z' }); }
  P.lathe(q.u1 - 0.13, q.v0 + h * 0.46, z + 0.05, [[0, -0.05], [0.05, 0], [0, 0.05]], 6, PAL.brass, { sz: 0.8 }); }
  for (const s of [-1, 1]) P.box(cu + s * (w / 2 + 0.077), cv, f, 0.14, h, 0.09, tr, { skip: '-z' });
  P.box(cu, q.v1 + 0.09, f + 0.01, w + 0.4, 0.18, 0.12, tr, { skip: '-z' }); P.box(cu, q.v0 + 0.015, -d / 2 + 0.06, w + 0.2, 0.05, d + 0.14, o.step ?? PAL.stoneL);
}
/** Warm light falling from an opening onto what lies in front of it: from (x0..x1, z) out along +z. y(x, z) is the surface it falls on. */
function houseSpill(K, x0, x1, z, len, y, k = 1) {
  const Wl = K.Wl; Wl.tag = 1; const c0 = [0, 0, 0], C = [1.2, 0.7, 0.26, 0].map((q) => mulc(PAL.glow, q * k)), E = mulc(PAL.glow, 0.12 * k), s = 0.42 * len, p = (i, e) => { const t = i / 3, x = (x0 + x1) / 2 + e * ((x1 - x0) / 2 + s * t), zz = z + len * t; return [x, y(x, zz) + 0.06, zz]; };
  for (let i = 0; i < 3; i++) for (const e of [-1, 1]) { const a = i ? c0 : E, q = [p(i, 0), p(i, e), p(i + 1, e), p(i + 1, 0)], L = [C[i], a, c0, C[i + 1]]; if (e < 0) { q.reverse(); L.reverse(); } Wl.gquad(...q, c0, c0, c0, c0, ...L); }   // brightest down the middle, soft at the sides
}
/** A small lamp (four panes, a cap and a ring) with its foot at y: stands on something, or hangs (hang: the length of its cord). s: size. */
/** Where a lamp hangs, for the camera (boom-cover.js). */
const lampSpot = (K, x, y, z) => { const e = K.P.m.elements; (K.lampAt ??= []).push({ x: e[0] * x + e[4] * y + e[8] * z + e[12], y: e[1] * x + e[5] * y + e[9] * z + e[13], z: e[2] * x + e[6] * y + e[10] * z + e[14] }); };
function houseLamp(K, x, y, z, s = 1, hang = 0) {
  const { P, G } = K, w = 0.11 * s, h = 0.26 * s; lampSpot(K, x, y + h / 2, z); P.box(x, y + 0.02, z, w * 2.7, 0.04, w * 2.7, PAL.iron); P.lathe(x, y + h + 0.04, z, [[w * 1.6, 0], [w * 0.5, 0.12 * s], [0, 0.17 * s]], 4, PAL.brass);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(x + sx * w, y + 0.04 + h / 2, z + sz * w, 0.022, h, 0.022, PAL.iron, { skip: '-y+y' });
  G.tag = 1; const off = [0.3, 0.33, 0.34], lit = [1, 0.84, 0.52], hot = [1, 0.95, 0.75];
  for (let i = 0; i < 4; i++) { G.push(x, y + 0.04, z, i * Math.PI / 2); G.gquad([-w, 0, w * 0.94], [w, 0, w * 0.94], [w, h, w * 0.94], [-w, h, w * 0.94], off, off, mulc(off, 0.8), mulc(off, 0.8), hot, hot, lit, lit); G.pop(); }
  if (hang) spar(P, [x, y + h + 0.18 * s, z], [x, y + h + 0.18 * s + hang, z], 0.022, PAL.iron);
}
/** A soft halo round a lamp at a local point (turned back to the plot's frame after). */
function houseHalo(K, f, x, y, z, r, k = 0.6) { const [wx, wz] = toWorld(f, x, z); Kit.lampHalo(K, wx, f.y + y, wz, r, k); K.Wl.at(f.x, f.y, f.z, f.ry); }
/** A rough round post, a little bent (driftwood), from y0 to y1; sinks to the ground when y0 is null. */
function housePole(K, f, x, z, y0, y1, r, col, seed = 0, lean = 0) {
  const b = y0 ?? K.H(...toWorld(f, x, z)) - f.y - 0.25, H = y1 - b, P = K.P, bx = (hash(seed, 1) - 0.5) * lean, bz = (hash(seed, 2) - 0.5) * lean, n = lean ? 3 : 1, at = (t) => [x + bx * Math.sin(t * Math.PI), b + H * t, z + bz * Math.sin(t * Math.PI)];
  for (let i = 0; i < n; i++) houseLog(P, at(i / n), at((i + 1) / n), r * (1 - 0.18 * i / n), r * (1 - 0.18 * (i + 1) / n), mulc(col, 0.9 + 0.2 * hash(i, seed, 3)), 6, i === n - 1);
}
/** A round log between two points. */
function houseLog(P, a, b, ra, rb, col, sides = 6, cap = true) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, yaw = Math.atan2(d[0], d[2]), pitch = Math.acos(Math.max(-1, Math.min(1, d[1] / L)));
  P.push(a[0], a[1], a[2], yaw, pitch); P.lathe(0, 0, 0, cap ? [[ra, 0], [rb, L], [0, L]] : [[ra, 0], [rb, L]], sides, col); if (cap) P.lathe(0, 0, 0, [[0, 0], [ra, 0]], sides, mulc(col, 1.2)); P.pop();
}
/** Rope wound round a post or a joint. */
const houseLash = (P, x, y, z, r, h = 0.16) => P.lathe(x, y - h / 2, z, [[r, 0], [r + 0.03, h * 0.3], [r + 0.03, h * 0.7], [r, h]], 5, PAL.rope);
/** A line of boulders along a wall's foot. */
function houseBoulders(K, f, x0, z0, x1, z1, seed, r = 0.2, step = 0.46) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / step));
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, q = r * (0.8 + 0.5 * hash(i, seed)), g = K.H(...toWorld(f, x, z)) - f.y; K.P.push(x, g - 0.08, z, hash(i, seed, 2) * 3); K.P.lathe(0, 0, 0, [[q * 1.1, 0], [q * 0.85, q * 0.8], [0, q * 1.15]], 5, mulc(PAL.stone, 0.72 + 0.4 * hash(i, seed, 3))); K.P.pop(); }
}
/** A chimney stack of real stones from y0 to y1, w along x and d along z, narrowing at the shoulders [y, w, d]. Returns the top. */
function houseStack(P, x, z, y0, y1, steps, seed, o = {}) {
  const base = o.col ?? PAL.stone, ch = o.course ?? 0.3, n = Math.round((y1 - y0) / ch), h = (y1 - y0) / n;
  for (let j = 0; j < n; j++) {
    const y = y0 + (j + 0.5) * h, s = steps.filter((q) => q[0] <= y).pop() || steps[0], w = s[1], d = s[2], xo = s[3] ?? 0, m = Math.max(1, Math.round(Math.max(w, d) / 0.55)), long = d >= w, sh = (hash(j, seed) - 0.5) * 0.25, soot = Math.max(0, 1 - (y1 - y) / 1.0) * 0.5;
    for (let k = 0; k < m; k++) {
      const L = long ? d : w, c0 = k ? -L / 2 + L * (k / m) + sh * L / m : -L / 2, c1 = k < m - 1 ? -L / 2 + L * ((k + 1) / m) + sh * L / m : L / 2, c = mixc(mulc(base, 0.74 + 0.42 * hash(j, k, seed)), PAL.soot, soot), out = 0.03 * hash(j, k, seed + 2);
      if (long) P.box(x + xo, y, z + (c0 + c1) / 2, w + out, h - 0.012, c1 - c0 - 0.004, c, { skip: '-y' + (k ? '-z' : '') + (k < m - 1 ? '+z' : '') }); else P.box(x + xo + (c0 + c1) / 2, y, z, c1 - c0 - 0.004, h - 0.012, d + out, c, { skip: '-y' + (k ? '-x' : '') + (k < m - 1 ? '+x' : '') });
    }
  }
  const s = steps[steps.length - 1], X = x + (s[3] ?? 0); P.box(X, y1 + 0.05, z, s[1] + 0.2, 0.12, s[2] + 0.2, PAL.stoneL);
  const pots = o.pots ?? 2; for (let i = 0; i < pots; i++) { const pz = z + (pots === 1 ? 0 : (i - 0.5) * s[2] * 0.5); P.lathe(X, y1 + 0.1, pz, [[0.14, 0], [0.12, 0.3], [0.16, 0.36], [0.1, 0.36]], 7, PAL.brick); P.lathe(X, y1 + 0.43, pz, [[0.1, 0], [0, 0]], 7, PAL.soot); }
}
/** The coursed stone foot of a building: a band out to the ground on all four sides, with a dressed top. x0..x1, z0..z1, from below the ground to y. */
function houseFoot(K, f, x0, x1, z0, z1, y, seed, o = {}) {
  let lo = o.lo ?? -0.3; if (STYLE) for (const x of [x0, (x0 + x1) / 2, x1]) for (const z of [z0, (z0 + z1) / 2, z1]) lo = Math.min(lo, K.H(...toWorld(f, x, z)) - f.y - 0.25);   // (on an island nobody has levelled the ground: down to the lowest of it)
  const piles = STYLE && STYLE.base === 'piles', F = [[(x0 + x1) / 2, z1, 0, x1 - x0], [(x0 + x1) / 2, z0, Math.PI, x1 - x0], [x1, (z0 + z1) / 2, Math.PI / 2, z1 - z0], [x0, (z0 + z1) / 2, -Math.PI / 2, z1 - z0]];
  for (const [i, [x, z, ry, L]] of F.entries()) { if ((o.skip || '').includes('fbrl'[i])) continue; K.P.push(x, 0, z, ry);
    if (piles) {   // round piles under a sill beam, the dark between them, and a cross of laths where it is high
      const P = K.P, dk = lin(STYLE.dark), n = Math.max(1, Math.round(L / 1.5)); P.quad([-L / 2, lo, -0.2], [L / 2, lo, -0.2], [L / 2, y, -0.2], [-L / 2, y, -0.2], mulc(dk, 0.32)); P.box(0, y - 0.09, -0.03, L + 0.06, 0.18, 0.16, mulc(dk, 1.2));
      for (let k = 0; k <= n; k++) { const u = -L / 2 + 0.1 + (L - 0.2) * k / n; P.lathe(u, lo, -0.1, [[0.14, 0], [0.11, y - 0.16 - lo]], 6, mulc(dk, 0.85 + 0.35 * hash(k, i, seed))); if (k < n && y - lo > 0.9) spar(P, [u, lo + 0.25, -0.06], [u + (L - 0.2) / n, y - 0.25, -0.06], 0.05, mulc(dk, 1.1)); }
      P.pop(); continue;
    }
    Kit.blocksFace(K.P, L, lo, y, (u, v) => mixc(mulc(o.col ?? PAL.stone, 0.72 + 0.4 * hash(Math.round(u * 5), Math.round(v * 9), seed + i)), PAL.moss, v < 0.1 ? 0.18 : 0), 0.26, o.bw ?? 0.62, seed + i); K.P.box(0, y, -0.03, L + 0.06, 0.07, 0.12, o.cap ?? PAL.stoneL, { skip: '-y' }); K.P.pop(); }
}
/** Floor boards along z between x0..x1, z0..z1 with their tops at y, and their ends showing at the front. */
function houseDeck(P, x0, x1, z0, z1, y, col, seed = 0) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.3)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) { const a = x0 + w * i, b = a + w - 0.018, c = mulc(col, 0.82 + 0.3 * hash(i, seed, 3)); P.quad([a, y, z1], [b, y, z1], [b, y, z0], [a, y, z0], c); P.quad([a, y - 0.1, z1], [b, y - 0.1, z1], [b, y, z1], [a, y, z1], mulc(c, 0.8)); }
  P.quad([x0, y - 0.03, z1 - 0.01], [x1, y - 0.03, z1 - 0.01], [x1, y - 0.03, z0], [x0, y - 0.03, z0], mulc(col, 0.4)); for (const x of [x0, x1]) P.quad([x, y - 0.1, z0], [x, y - 0.1, z1], [x, y, z1], [x, y, z0], mulc(col, 0.75));
}
/** Flagstones set in the grass along the local z axis from the door out. */
function houseFlags(K, f, x, z0, z1, seed, w = 1.0) {
  for (let z = z0, i = 0; z < z1; i++) { const l = 0.42 + 0.2 * hash(i, seed), ox = x + (hash(i, seed, 2) - 0.5) * 0.3, g = K.H(...toWorld(f, ox, z + l / 2)) - f.y; K.P.box(ox, g - 0.02, z + l / 2, w * (0.75 + 0.3 * hash(i, seed, 3)), 0.12, l - 0.05, mulc(PAL.stoneL, 0.78 + 0.25 * hash(i, seed, 4)), { skip: '-y', ry: (hash(i, seed, 5) - 0.5) * 0.3 }); z += l + 0.05; }
}
/** Low planting along a line: leafy mounds with flowers, on the ground (knee high, so you can brush past). */
function houseBed(K, f, x0, z0, x1, z1, seed, r = 0.24) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / (r * 1.7)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, q = r * (0.75 + 0.55 * hash(i, seed)), g = K.H(...toWorld(f, x, z)) - f.y - 0.04;
    if (K.P.leaves) {
      const px = x + (hash(i, seed, 6) - 0.5) * 0.1, pz = z + (hash(i, seed, 7) - 0.5) * 0.1, top = housePlant(K.P, px, g, pz, q, i, seed); if (hash(i, seed, 9) < 0.5) herb(K.P, px + q * (hash(i, seed, 10) < 0.5 ? 1 : -1), g, pz + q * 0.5, q * 0.6, q * 0.7, mulc(HOUSE_LEAF[1], 0.75), { cells: ['bushy'], n: 2 });
      if (i % 3 !== 2) for (let k = 0; k < 5; k++) { const a = k * 2.4 + i, d = q * (0.25 + 0.5 * hash(k, i, seed)); houseBloom(K.P, px + Math.cos(a) * d, g + top * (0.92 + 0.22 * hash(i, k, seed)), pz + Math.sin(a) * d, 0.05 + 0.02 * hash(k, seed, i), HOUSE_BLOOM[(((i + (k === 4 ? 1 : 0)) + seed) % 5 + 5) % 5]); }
      continue;
    }
    K.P.lathe(x, g, z, [[q, 0], [q * 0.8, q * 1.1], [0, q * 1.55]], 5, mulc(HOUSE_LEAF[(i + seed) % 3], 0.8 + 0.3 * hash(i, seed, 3)));
    if (i % 3 !== 2) for (let k = 0; k < 3; k++) { const a = k * 2.1 + i; houseBloom(K.P, x + Math.cos(a) * q * 0.6, g + q * (1.05 + 0.3 * hash(k, i, seed)), z + Math.sin(a) * q * 0.6, 0.065, HOUSE_BLOOM[(i + seed) % 5]); }
  }
}
const houseGround = (K, f) => (x, z) => K.H(...toWorld(f, x, z)) - f.y;
/** Step 1, the shore hut: a driftwood room under one deep thatch that reaches out over a porch, a hammock slung from its corner. */
function houseHut(K, f) {
  const { P } = K, seed = 11, gy = houseGround(K, f); frames(K, f.x, f.y, f.z, f.ry);
  const W = 4.2, zb = -2.0, zf = 0.55, a = 2.0, y = 2.4, rh = 1.8, sl = rh / a, fl = 0.08, drift = (u, i) => mixc(mixc(HC.grey, lin('#8a6a4a'), hash(i, seed) * 0.75), HC.greyL, 0.35 * hash(i, seed, 5));
  const under = (z) => y + (a - Math.abs(z)) * sl - 0.02;
  houseBoulders(K, f, -W / 2, zb - 0.08, W / 2, zb - 0.08, seed); houseBoulders(K, f, -W / 2 - 0.08, zb, -W / 2 - 0.08, 2.1, seed + 1); houseBoulders(K, f, W / 2 + 0.08, zb, W / 2 + 0.08, 2.1, seed + 2);
  deck(K, -W / 2 - 0.1, W / 2 + 0.1, zf - 0.05, 2.15, fl, HC.greyL, 'x'); P.box(0, -0.08, 2.12, W + 0.2, 0.24, 0.1, HC.greyD);
  // the room: board walls, a door, a window with its flap propped open
  const door = { u0: -1.42, u1: -0.52, v0: fl, v1: 1.95, dp: 0.12, door: true }, win = { u0: 0.95, u1: 1.75, v0: 0.95, v1: 1.7, dp: 0.12 }, back = { u0: -0.9, u1: -0.2, v0: 1.0, v1: 1.7, dp: 0.12 }, mid = (zf + zb) / 2, D = zf - zb;
  const face = (x, z, ry, L, top, ops, sd, cuts) => { pushAll(K, x, 0, z, ry); houseBoards(P, L, -0.05, top, ops, drift, { seed: sd, cuts }); for (const q of ops) houseReveal(P, q, HC.grey); if (sd === seed) { houseDoor(K, door, lin('#7a5a3a'), { trim: HC.greyL, step: HC.greyL }); houseWindow(K, win, { trim: HC.greyL, bars: [2, 1], curtain: lin('#c46a5a') }); } if (sd === seed + 1) houseWindow(K, back, { trim: HC.greyL, bars: [2, 1] }); popAll(K); };
  face(0, zf, 0, W, () => under(zf), [door, win], seed); face(0, zb, Math.PI, W, () => y, [back], seed + 1);
  face(W / 2, mid, Math.PI / 2, D, (u) => under(mid - u), [], seed + 2, [mid]); face(-W / 2, mid, -Math.PI / 2, D, (u) => under(mid + u), [], seed + 3, [-mid]);
  for (const s of [-1, 1]) for (const z of [zb, zf]) housePole(K, f, s * (W / 2 + 0.02), z, null, z === zb ? y + 0.05 : under(zf), 0.12, HC.greyD, z + s, 0.05);
  // a flap over the window, held up by a stick
  P.push(1.35, 1.78, zf + 0.06, 0, 0.95); for (let i = 0; i < 4; i++) P.box(-0.36 + i * 0.24, 0, 0.34, 0.225, 0.04, 0.68, drift(0, i + 40)); P.pop(); spar(P, [1.68, 1.02, zf + 0.12], [1.68, 1.36, zf + 0.42], 0.035, HC.greyL);
  // porch posts, plates, rafters and the ridge poles that cross over the gables
  const pc = [-W / 2 - 0.02, 0.35, W / 2 + 0.02]; for (const [i, x] of pc.entries()) { housePole(K, f, x, 2.0, null, y + 0.02, 0.12, HC.greyL, i + 5, 0.14); houseLash(P, x, y - 0.14, 2.0, 0.115); }
  for (const z of [2.0, -2.0]) houseLog(P, [-W / 2 - 0.5, y - 0.13, z], [W / 2 + 0.5, y - 0.12, z], 0.09, 0.08, HC.grey);
  for (const s of [-1, 1]) { const x = s * (W / 2 + 0.36); for (const d of [-1, 1]) houseLog(P, [x, y - 0.42, d * 2.44], [x + s * 0.02, y + rh + 0.34, d * -0.42], 0.07, 0.05, HC.greyL, 5); houseLash(P, x, y + rh + 0.0, 0, 0.13, 0.26); houseLog(P, [s * W / 2, y, -1.9], [s * W / 2, y, 2.0], 0.075, 0.07, HC.greyD, 5); }
  for (let i = 0; i < 5; i++) { const x = -1.7 + i * 0.85; houseLog(P, [x, y - 0.02, 2.05], [x, under(zf) - 0.1, zf], 0.045, 0.045, HC.grey, 4, false); }
  // the thatch: thick ragged courses, then a rolled ridge tied down with rope
  const straw = (u, t, k, j) => { const c = mixc(mulc(HC.thatch, 0.8 + 0.36 * hash(k, j, seed)), HC.thatchD, 0.45 * hash(k, j, 9)); return mixc(c, HC.grey, t > 0.7 ? 0.1 : 0.3 * hash(k, j, 2)); }, xl = W / 2 + 0.42, ye = y - 0.45 * sl, y1 = y + rh;
  const o = { n: 6, cols: 13, col: straw, lip: 0.13, rag: 0.55, zig: true, seed }; houseCourses(P, [-xl, ye, 2.45], [xl, ye, 2.45], [xl, y1, 0], [-xl, y1, 0], o); houseCourses(P, [xl, ye, -2.45], [-xl, ye, -2.45], [-xl, y1, 0], [xl, y1, 0], { ...o, seed: seed + 5 });
  for (const d of [-1, 1]) for (const s of [-1, 1]) P.beam([s * xl, ye + 0.0, d * 2.45], [s * xl, y1, 0], 0.1, HC.thatchD, 0.16);
  P.push(0, y1 + 0.04, 0, 0, 0, Math.PI / 2); P.lathe(0, -xl - 0.06, 0, [[0.2, 0], [0.25, 0.12], [0.22, xl * 0.6], [0.25, xl + 0.06], [0.22, xl * 1.4], [0.25, 2 * xl], [0.2, 2 * xl + 0.12]], 7, (x, yy, z) => mulc(HC.thatch, 0.7 + 0.4 * Kit.vnoise(x * 3, z * 3 + yy, 2))); for (const s of [-1, 1]) P.lathe(0, s * (xl + 0.06), 0, [[0, 0], [0.2, 0]], 7, HC.thatchD); P.pop();
  for (let i = 0; i < 6; i++) { const x = -xl + 0.4 + i * (2 * xl - 0.8) / 5; for (const d of [-1, 1]) spar(P, [x + d * 0.13, y1 - 0.42, d * 0.6], [x - d * 0.1, y1 + 0.3, d * -0.02], 0.04, HC.greyL); }
  // coat pegs by the door, a bench, a sea chest under the window, a lamp and floats on a line
  P.box(0.2, 1.72, zf + 0.06, 0.95, 0.1, 0.05, HC.greyL); for (let i = 0; i < 4; i++) P.box(-0.14 + i * 0.23, 1.7, zf + 0.12, 0.035, 0.035, 0.12, HC.greyD);
  houseCoat(P, -0.12, 1.68, zf + 0.17, HC.oil); houseCoat(P, 0.36, 1.68, zf + 0.17, lin('#4a6a78'), 0.85); P.lathe(0.58, 1.6, zf + 0.17, [[0.2, 0], [0.2, 0.012], [0.125, 0.05], [0.118, 0.062], [0.108, 0.14], [0.08, 0.175], [0, 0.185]], 16, (px, py) => mulc(HC.oil, py > 1.645 && py < 1.665 ? 0.6 : 0.95));
  P.box(1.35, 0.32, zf + 0.34, 0.86, 0.42, 0.44, mulc(WOOD, 1.05)); { const zc = zf + 0.34, n = 6, lid = (r, i) => { const a = i / n * Math.PI; return [0.54 + 0.17 * r * Math.sin(a), zc + 0.24 * r * Math.cos(a)]; };   // the chest's lid, coopered: six staves, two iron straps over it, handles
    for (let i = 0; i < n; i++) { const [y0, z0] = lid(1, i), [y1, z1] = lid(1, i + 1), c = mulc(WOOD_L, 0.88 + 0.2 * hash(i, seed, 8)); P.quad([0.9, y0, z0], [1.8, y0, z0], [1.8, y1, z1], [0.9, y1, z1], c); for (const s of [-0.3, 0.3]) { const [p0, q0] = lid(1.05, i), [p1, q1] = lid(1.05, i + 1); P.quad([1.35 + s - 0.028, p0, q0], [1.35 + s + 0.028, p0, q0], [1.35 + s + 0.028, p1, q1], [1.35 + s - 0.028, p1, q1], PAL.iron); }
      for (const e of [-1, 1]) { const x = 1.35 + e * 0.45, a = [x, y0, z0], b = [x, y1, z1], m = [x, 0.54, zc]; P.quad(m, e > 0 ? a : b, e > 0 ? b : a, m, mulc(WOOD, 0.9)); } }
    for (const s of [-0.3, 0.3]) P.box(1.35 + s, 0.325, zc, 0.056, 0.43, 0.455, PAL.iron); for (const e of [-1, 1]) for (const [a, b] of [[[0.4, -0.07], [0.33, -0.06]], [[0.33, -0.06], [0.33, 0.06]], [[0.33, 0.06], [0.4, 0.07]]]) spar(P, [1.35 + e * 0.455, a[0], zc + a[1]], [1.35 + e * 0.455, b[0], zc + b[1]], 0.022, PAL.rope); } P.box(1.35, 0.46, zf + 0.58, 0.1, 0.12, 0.03, PAL.brass);
  houseLamp(K, -0.35, 1.72, 1.96, 1, 0.34); houseHalo(K, f, -0.35, 1.9, 1.96, 0.5, 0.7);
  for (let i = 0; i < 5; i++) P.lathe(0.75 + i * 0.29, y - 0.4 - 0.1 * Math.sin((i + 0.5) / 5 * Math.PI), 1.98, [[0.012, 0], [0.055, 0.015], [0.085, 0.05], [0.09, 0.085], [0.085, 0.12], [0.055, 0.155], [0.02, 0.17], [0.02, 0.2]], 12, [HC.red, HC.canvas, HC.blue][i % 3]); spar(P, [0.45, y - 0.2, 1.98], [2.05, y - 0.2, 1.98], 0.02, PAL.rope);
  for (const [i, x] of [-1.98, -1.82].entries()) { spar(P, [x, fl, 1.2 + i * 0.12], [x - 0.08, 2.9, 0.62 + i * 0.1], 0.035, WOOD_L); }   // rods in the corner
  // the hammock, from the corner post to a leaning driftwood trunk
  housePole(K, f, 4.75, 1.75, null, 1.75, 0.13, HC.greyL, 31, 0.2); houseLog(P, [4.74, 1.0, 1.75], [5.05, 1.95, 1.95], 0.06, 0.03, HC.greyL, 5); houseLash(P, 4.75, 1.42, 1.75, 0.125, 0.2); houseLash(P, W / 2 + 0.02, 1.42, 2.0, 0.115, 0.2);
  houseHammock(P, [W / 2 + 0.12, 1.42, 2.0], [4.64, 1.42, 1.75]);
  prop(K, 'coil', -2.75, 1.55, 0, f, 2); P.push(-2.85, gy(-2.85, 0.3), 0.3, 0.3); Kit.prop.barrel(P, 3, 0.8); P.pop(); houseLog(P, [-3.1, gy(-3.1, -1.5) + 0.12, -1.7], [-2.6, gy(-2.6, -0.6) + 0.14, -0.35], 0.13, 0.1, HC.greyL);
  houseFlags(K, f, -0.97, 2.35, 3.9, seed, 0.9); houseBed(K, f, 2.6, -1.7, 2.6, 0.2, seed, 0.26);
  houseSpill(K, -1.5, 0.3, 2.2, 1.7, gy, 0.6); houseSpill(K, 0.95, 1.75, zf + 0.6, 0.95, () => fl, 0.7); houseSpill(K, -0.85, 0.15, zf + 0.15, 1.4, () => fl, 0.6);
  return { walk: [{ x0: -W / 2 - 0.1, x1: W / 2 + 0.1, z0: zf, z1: 2.17, y: fl }],
    boxes: [{ x: 0, z: mid, hw: W / 2 + 0.12, hd: D / 2 + 0.08 }, { x: 1.35, z: zf + 0.34, hw: 0.45, hd: 0.26 }, { x: 3.4, z: 1.88, hw: 1.2, hd: 0.3 }, { x: -2.85, z: 0.3, hw: 0.32, hd: 0.32 }],
    obstacles: [...pc.map((x) => [x, 2.0, 0.14]), [4.75, 1.75, 0.16]], spots: { door: [-0.97, fl, 1.35], bed: [0, 0.3, mid] }, top: f.y + y1 + 0.5 };
}
/** A coat on a peg: its collar at (x, y, z), hanging down. */
function houseCoat(P, x, y, z, col, s = 1) {
  // hangs from its loop: sloping shoulders, folds that open towards the hem, a turned-down collar, round sleeves with a cuff, a flap with its buttons
  P.push(x, y - 0.95 * s, z); P.lathe(0, 0, 0, [[0.205 * s, 0], [0.185 * s, 0.35 * s], [0.165 * s, 0.68 * s], [0.13 * s, 0.8 * s], [0.055 * s, 0.88 * s], [0.045 * s, 0.93 * s]], 14, (px, py, pz) => mulc(col, 0.86 + 0.17 * Math.cos(Math.atan2(pz, px) * 7) * Math.max(0.15, 1 - py / (0.8 * s))), { sz: 0.42 });
  P.lathe(0, 0.84 * s, 0.012 * s, [[0.085 * s, 0], [0.095 * s, 0.02 * s], [0.055 * s, 0.1 * s], [0.03 * s, 0.09 * s]], 12, mulc(col, 0.78), { sz: 0.62 });
  for (const d of [-1, 1]) { P.push(d * 0.135 * s, 0.77 * s, 0.01 * s, 0, 0, d * 0.19 + Math.PI); P.lathe(0, 0, 0, [[0, -0.05 * s], [0.045 * s, -0.025 * s], [0.055 * s, 0.05 * s], [0.05 * s, 0.3 * s], [0.056 * s, 0.5 * s], [0.06 * s, 0.505 * s], [0.06 * s, 0.56 * s], [0.03 * s, 0.55 * s]], 9, (px, py) => mulc(col, py > 0.5 * s ? 0.74 : 0.88)); P.pop(); }
  P.beam([0, 0.05 * s, 0.09 * s], [0, 0.8 * s, 0.06 * s], 0.045 * s, mulc(col, 0.72), 0.014 * s); for (let i = 0; i < 4; i++) P.box(0, (0.24 + i * 0.15) * s, (0.0955 - 0.0064 * i) * s, 0.022 * s, 0.022 * s, 0.014, PAL.brass, { skip: '-z' }); P.pop();
}
/** A striped canvas hammock slung between two points. */
function houseHammock(P, A, B) {
  const n = 9, dx = B[0] - A[0], dz = B[2] - A[2], L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, at = (t, s) => { const w = 0.42 * Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * t)), 0.6), y = A[1] + (B[1] - A[1]) * t - 0.78 * Math.sin(Math.PI * t) + Math.abs(s) * 0.16 * Math.sin(Math.PI * t); return [A[0] + dx * t + nx * s * w, y, A[2] + dz * t + nz * s * w]; };
  const T = (i) => 0.12 + 0.76 * i / n; for (let i = 0; i < n; i++) for (const [s0, s1] of [[-1, 0], [0, 1]]) P.quad(at(T(i), s1), at(T(i + 1), s1), at(T(i + 1), s0), at(T(i), s0), i % 3 === 1 ? HC.blue : HC.canvas);
  for (const [e, t] of [[A, T(0)], [B, T(n)]]) for (const s of [-1, 0, 1]) spar(P, e, at(t, s), 0.022, PAL.rope);
}
/**
 * The room inside a house: R = { x0, x1, z0, z1 (the outer wall faces), fl, h (the ceiling), door: [x0, x1, top], wins: [[side, c, w, v0, v1]],
 * hearth: z on the wall at x0 }. Boards, limed walls, beams, a hearth, a bed, a table and a shelf; the door's leaf stands open against the wall.
 * Windows are bright panes by day and dark ones at night. Returns { walk, boxes, obstacles, bed, room } for the walker and the camera (roomSolid).
 */
const ROOM_T = 0.22;
/** Whoever furnishes the rooms (town-rooms.js puts itself here when it loads: it needs this file, not the other way round). plan(kind, f, box) -> where the furniture stands */
export const ROOMER = { plan: null };
function houseInside(K0, R, col, seed) {
  const t = ROOM_T, X0 = R.x0 + t, X1 = R.x1 - t, Z0 = R.z0 + t, Z1 = R.z1 - t, fl = R.fl, h = R.h, lime = lin('#d9cfb8'), dark = lin('#5e4632'), [d0, d1, dt] = R.door, xc = (X0 + X1) / 2, zc = (Z0 + Z1) / 2;
  K0.P.quad([X0, fl - 0.015, Z1], [X1, fl - 0.015, Z1], [X1, fl - 0.015, Z0], [X0, fl - 0.015, Z0], dark); K0.P.quad([X0, fl, Z0 - 0.05], [X1, fl, Z0 - 0.05], [X1, h, Z0 - 0.05], [X0, h, Z0 - 0.05], mulc(lime, 0.4));   // (what the open door shows from far off)
  // the room for town-rooms.js: a frame of its own in the middle of the floor (its boards 0.06 over the frame), the openings of each wall as that wall counts them
  const v = 0.06 - fl, [wx, wz] = toWorld(R.f, xc, zc), f = { x: wx, y: R.f.y - v, z: wz, ry: R.f.ry, w: X1 - X0 + 0.48, d: Z1 - Z0 + 0.48 }, faces = {}, ops = []; for (const k of 'fbrl') faces[k] = [0, 0, 0, 0, []];
  for (const [side, c, w, v0, v1] of R.wins) { const u = side === 'f' ? c - xc : side === 'b' ? xc - c : zc - c, q = { side, u0: u - w / 2, u1: u + w / 2, v0: v0 + v, v1: v1 + v }; faces[side][4].push(q); ops.push(q); }
  faces.f[4].push({ u0: d0 - xc, u1: d1 - xc, v0: 0.06, v1: dt + v, door: true });
  const box = { faces, ops, h: h + v, top: h, plot: { cx: 0, cz: 0, hw: f.w / 2, hd: f.d / 2 }, hearth: R.hearth - zc, col, seed, keep: KEEP || '', plate: keepsakePlate }, plan = ROOMER.plan ? ROOMER.plan('homestead', f, box) : { boxes: [], obstacles: [], bed: [0, 0] };
  return { inside: { kind: 'homestead', f, box }, walk: [{ x0: X0, x1: X1, z0: Z0, z1: Z1, y: fl }, { x0: d0, x1: d1, z0: Z1, z1: R.z1 + 0.12, y: fl }], bed: [xc + plan.bed[0], fl, zc + plan.bed[1]],
    boxes: [{ x: (R.x0 + R.x1) / 2, z: (R.z0 + Z0) / 2 - 0.03, hw: (R.x1 - R.x0) / 2 + 0.06, hd: t / 2 + 0.03 }, ...[[R.x0 - 0.06, X0], [X1, R.x1 + 0.06]].map(([a, b]) => ({ x: (a + b) / 2, z: (R.z0 + R.z1) / 2, hw: (b - a) / 2, hd: (R.z1 - R.z0) / 2 + 0.06 })), ...[[R.x0 - 0.06, d0], [d1, R.x1 + 0.06]].map(([a, b]) => ({ x: (a + b) / 2, z: (Z1 + R.z1) / 2 + 0.05, hw: (b - a) / 2, hd: t / 2 + 0.05 })),
      ...plan.boxes.map((b) => ({ ...b, x: b.x + xc, z: b.z + zc, top: b.top - v }))].map((b) => ({ top: h + 0.6, ...b })), obstacles: plan.obstacles.map(([x, z, r]) => [x + xc, z + zc, r]),
    room: { x0: X0, x1: X1, z0: Z0, z1: Z1, y0: fl, y1: h - 0.18, ox0: R.x0, ox1: R.x1, oz0: R.z0, oz1: R.z1, d0, d1, dt } };
}
/** For the camera: is (x, y, z) in the walls, the ceiling or the roof of the room someone at (px, py, pz) stands in? r: a drawBuilding room. */
export function roomSolid(r, px, py, pz, x, y, z) {
  if (!r) return false; const { p } = r, c = Math.cos(p.ry), s = Math.sin(p.ry), ax = (px - p.x) * c - (pz - p.z) * s, az = (px - p.x) * s + (pz - p.z) * c, m = 0.12;
  if (ax < r.x0 || ax > r.x1 || az < r.z0 || az > r.z1 || py < p.y + r.y0 - 0.6 || py > p.y + r.y1) return false;
  const lx = (x - p.x) * c - (z - p.z) * s, lz = (x - p.x) * s + (z - p.z) * c, ly = y - p.y;
  if (lx > r.x0 + m && lx < r.x1 - m && lz > r.z0 + m && lz < r.z1 - m) return ly > r.y1;
  return !(lz >= r.z1 - m && lx > r.d0 + m && lx < r.d1 - m && ly < r.dt - m);   // (out through the open door is clear)
}
/** Step 2, the shuttered cottage: limewashed walls on a stone foot, a great hearth stack on the gable, blue shutters, a hooded door. */
function houseCottage(K, f) {
  const { P } = K, seed = 12, gy = houseGround(K, f); frames(K, f.x, f.y, f.z, f.ry);
  const W = 6.0, D = 4.4, a = D / 2, y = 2.75, rh = 2.05, sl = rh / a, fl = 0.1, foot = 0.55, wash = tint('wall', '#ecdfc0'), paint = Kit.wallPaint(wash, f.y + foot, seed, { grime: 0.45, fade: 0.1 }), y1 = y + rh;
  houseFoot(K, f, -W / 2 - 0.05, W / 2 + 0.05, -a - 0.05, a + 0.05, foot, seed, { skip: 'f' }); for (const s of [-1, 1]) houseFoot(K, f, s < 0 ? -W / 2 - 0.05 : 0.5, s < 0 ? -0.5 : W / 2 + 0.05, -a - 0.05, a + 0.05, foot, seed, { skip: 'brl' });   // (open at the door)
  const door = { u0: -0.5, u1: 0.5, v0: fl, v1: 2.12, dp: 0.2, door: true }, w1 = { u0: -2.45, u1: -1.45, v0: 0.95, v1: 2.05, dp: 0.2 }, w2 = { u0: 1.45, u1: 2.45, v0: 0.95, v1: 2.05, dp: 0.2 }, wb = [{ u0: -2.0, u1: -1.2, v0: 1.0, v1: 1.95, dp: 0.2 }, { u0: 1.0, u1: 1.8, v0: 1.0, v1: 1.95, dp: 0.2 }], wr = { u0: -0.45, u1: 0.45, v0: 0.95, v1: 1.95, dp: 0.2 }, loft = { u0: -0.3, u1: 0.3, v0: 3.15, v1: 3.8, dp: 0.16 };
  const blue = tint('trim', '#3f7f96'), wood = lin('#8a6a48'), own = STYLE && STYLE.face, face = (x, z, ry, L, ops, fn) => { pushAll(K, x, 0, z, ry); if (own) { const end = L === D, q2 = end && x > 0 ? [...ops, loft] : ops; houseFace(P, foot - 0.02, end ? y1 - 0.04 : y, end ? (v) => (v < y ? a : (y1 - v) / sl) : () => L / 2, q2, wash, seed + x + z); for (const q of ops) houseReveal(P, q, wash); } else Kit.wallFace(P, L, foot - 0.02, y, ops.filter((q) => q !== loft), paint, { floorY: f.y + foot, cellU: 1.2 }); fn && fn(); popAll(K); };
  const curt = (i) => [lin('#c46a5a'), lin('#e8d9c0')][i % 2];
  face(0, a, 0, W, [door, w1, w2], () => {
    houseDoor(K, door, blue, { trim: wood, open: true }); for (const [i, q] of [w1, w2].entries()) houseWindow(K, q, { shut: blue, box: i + 3, curtain: curt(i), case: wood, sill: PAL.stoneL });
    for (const s of [-1, 1]) P.quad([s * 0.5, fl, 0.06], [s * 0.5, foot + 0.05, 0.06], [s * 0.5, foot + 0.05, -0.2], [s * 0.5, fl, -0.2], mulc(PAL.stone, 0.6));
  });
  face(0, -a, Math.PI, W, wb, () => { for (const [i, q] of wb.entries()) houseWindow(K, q, { shut: i ? null : blue, case: wood, sill: PAL.stoneL, curtain: curt(i + 1) }); });
  face(W / 2, 0, Math.PI / 2, D, [wr], () => { houseWindow(K, wr, { shut: blue, box: 7, case: wood, sill: PAL.stoneL, curtain: curt(1) }); });
  face(-W / 2, 0, -Math.PI / 2, D, []);
  // the gables above: rendered, with a little loft window at the right
  for (const s of [-1, 1]) {
    pushAll(K, s * W / 2, 0, 0, s * Math.PI / 2); const h = (v) => (y1 - v) / sl, vs = [y, 3.15, 3.8, y1];
    if (!own) for (let i = 0; i < 3; i++) { const A = h(vs[i]), B = h(vs[i + 1]), hole = s > 0 && i === 1; for (const [u0, u1, t0, t1] of hole ? [[-A, -0.3, -B, -0.3], [0.3, A, 0.3, B]] : [[-A, 0, -B, 0], [0, A, 0, B]]) P.quad([u0, vs[i], 0], [u1, vs[i], 0], [t1, vs[i + 1], 0], [t0, vs[i + 1], 0], paint); }
    if (s > 0) { houseReveal(P, loft, wash); houseWindow(K, loft, { case: wood, bars: [2, 2], sill: PAL.stoneL }); }
    popAll(K);
  }
  // dressed corner stones, and patches where the render has worn off the stone
  if (own) for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * W / 2, (foot + y) / 2, sz * a, 0.2, y - foot, 0.2, wood, { skip: '-y+y' });
  else for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 5; i++) { const lg = i % 2, h = 0.4, yy = foot + 0.24 + i * 0.43, c = mulc(PAL.stoneL, 0.8 + 0.25 * hash(i, sx * 2 + sz, seed)); P.box(sx * (W / 2 + 0.03 - (lg ? 0.24 : 0.15)), yy, sz * (a + 0.0), lg ? 0.52 : 0.34, h, 0.07, c, { skip: sz > 0 ? '-z-y+y' : '+z-y+y' }); P.box(sx * (W / 2 + 0.0), yy, sz * (a + 0.03 - (lg ? 0.15 : 0.24)), 0.07, h, lg ? 0.34 : 0.52, c, { skip: sx > 0 ? '-x-y+y' : '+x-y+y' }); }
  if (!own) for (const [x, z, ry, u, v] of [[0, a, 0, 0.98, 0.82], [W / 2, 0, Math.PI / 2, 1.3, 2.25]]) { P.push(x, 0, z, ry); for (const [i, [q, r, l]] of [[0, 0, 0.3], [0.32, 0.01, 0.2], [-0.1, 0.14, 0.22], [0.14, 0.15, 0.34], [0.06, 0.29, 0.24]].entries()) { const p = [u + q, v + r]; P.quad([p[0], p[1], 0.012], [p[0] + l, p[1], 0.012], [p[0] + l - 0.02, p[1] + 0.12, 0.012], [p[0] + 0.02, p[1] + 0.12, 0.012], mulc(PAL.stone, 0.75 + 0.35 * hash(i, u, v))); } P.pop(); }
  // roof of split shingles
  houseRoof(P, W, a, y, rh, houseCover({ col: houseTone(tint('roof', '#80685a'), seed, 0.35, 0.34), trim: lin('#efe6d0'), course: 0.41, tile: 0.56, rag: 0.16, lip: 0.05, oe: 0.42, ov: 0.24, ovL: 0.2, seed }));
  // the hearth stack, shouldered in twice on its way up, and the woodpile in its lee
  houseStack(P, -W / 2 - 0.34, -0.1, -0.35, y1 + 0.95, [[-1, 0.86, 1.9], [1.75, 0.8, 1.45, 0.02], [2.65, 0.72, 0.95, 0.04]], seed, { course: 0.36 });
  for (const [yy, d0, d1, w] of [[1.72, 1.9, 1.45, 0.86], [2.62, 1.45, 0.95, 0.8]]) for (const s of [-1, 1]) P.quad([-W / 2 - 0.34 - w / 2, yy, -0.1 + s * d0 / 2], [-W / 2 + 0.02, yy, -0.1 + s * d0 / 2], [-W / 2 + 0.02, yy + 0.32, -0.1 + s * d1 / 2], [-W / 2 - 0.34 - w / 2 + 0.03, yy + 0.32, -0.1 + s * d1 / 2], PAL.stoneL);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 5 - (j % 2); i++) { const z = 1.08 + i * 0.2 + (j % 2) * 0.1, yy = gy(-3.4, 1.4) + 0.1 + j * 0.17; P.push(-W / 2 - 0.12, yy, z, 0, 0, Math.PI / 2); P.lathe(0, 0, 0, [[0.095, 0], [0.095, 0.62 + 0.08 * hash(i, j)]], 5, mulc(WOOD, 0.75 + 0.4 * hash(i, j, 3))); P.lathe(0, 0.64 + 0.08 * hash(i, j) - 0.02, 0, [[0.095, 0], [0, 0.01]], 5, mulc(WOOD_L, 0.9 + 0.3 * hash(i, j, 4))); P.pop(); }
  // hood over the door on brackets, a lamp beside it, the step
  for (const s of [-1, 1]) { P.beam([s * 0.72, 2.0, a + 0.05], [s * 0.72, 2.42, a + 0.62], 0.08, wood); P.box(s * 0.72, 2.2, a + 0.05, 0.09, 0.5, 0.09, wood); P.box(s * 0.72, 2.46, a + 0.36, 0.09, 0.09, 0.72, wood); }
  { const tn = houseTone(tint('roof', '#80685a'), seed + 3, 0.2, 0.34), o = houseCover({ n: 3, cols: 3, col: tn, lip: 0.04, seed: 5 }), z0 = a, z1 = a + 0.86, e = 2.42, t = 2.98; houseCourses(P, [-0.95, e, z0], [-0.95, e, z1], [0, t, z1], [0, t, z0], o); houseCourses(P, [0.95, e, z1], [0.95, e, z0], [0, t, z0], [0, t, z1], o); P.box(0, t + 0.04, (z0 + z1) / 2, 0.16, 0.08, z1 - z0, lin('#6a564a')); P.tri([-0.82, e + 0.06, z1 - 0.1], [0.82, e + 0.06, z1 - 0.1], [0, t - 0.03, z1 - 0.1], wash); for (const s of [-1, 1]) spar(P, [s * 0.97, e - 0.01, z1], [0, t + 0.03, z1], 0.05, lin('#efe6d0'), 0.14); }
  P.box(0.92, 1.95, a + 0.14, 0.04, 0.04, 0.3, PAL.iron); houseLamp(K, 0.92, 1.58, a + 0.27, 0.95); houseHalo(K, f, 0.92, 1.72, a + 0.27, 0.55, 0.7);
  P.box(0, -0.02, a + 0.42, 1.5, 0.24, 0.74, mulc(PAL.stoneL, 0.95), { skip: '-y' });
  // rain barrel under the gutter's pipe, beds along the front and side, a flagged path, washing out of the way at the back
  P.box(W / 2 - 0.12, 1.75, a + 0.09, 0.08, 1.75, 0.08, PAL.iron); P.push(W / 2 - 0.1, gy(W / 2, a + 0.5), a + 0.5, 0); Kit.prop.barrel(P, 5, 0.95); P.pop();
  houseBed(K, f, -2.9, a + 0.34, -0.95, a + 0.34, seed, 0.21); houseBed(K, f, 0.95, a + 0.34, 2.4, a + 0.34, seed + 2, 0.21); houseBed(K, f, W / 2 + 0.36, -1.8, W / 2 + 0.36, 1.9, seed + 4, 0.25);
  for (const x of [-2.95, -0.88, 0.88]) P.box(x, gy(x, a + 0.4) + 0.02, a + 0.36, 0.1, 0.22, 0.5, PAL.stone); for (const [x0, x1] of [[-3, -0.84], [0.84, 2.45]]) for (let i = 0, n = Math.round((x1 - x0) / 0.3); i < n; i++) P.box(x0 + (x1 - x0) * (i + 0.5) / n, gy(x0, a + 0.62) + 0.04, a + 0.64, 0.27, 0.2 + 0.06 * hash(i, seed), 0.12, mulc(PAL.stoneL, 0.75 + 0.3 * hash(i, seed, 2)), { skip: '-y' });
  houseFlags(K, f, 0, a + 0.86, 4.0, seed + 1, 1.15);
  prop(K, 'bench', 1.55, -a - 0.45, Math.PI, f, 1.5, 3);
  houseSpill(K, -0.5, 0.5, a + 0.85, 1.5, gy, 0.8); houseSpill(K, -2.45, -1.45, a + 0.75, 1.5, gy, 0.8); houseSpill(K, 1.45, 2.45, a + 0.75, 1.5, gy, 0.8);
  { const Wl = K.Wl; Wl.push(W / 2, 0, 0, Math.PI / 2); houseSpill(K, -0.45, 0.45, 0.6, 1.8, (x, z) => gy(W / 2 + z, -x), 0.7); Wl.pop(); }
  const I = houseInside(K, { f, x0: -W / 2, x1: W / 2, z0: -a, z1: a, fl, h: 2.62, door: [-0.5, 0.5, 2.12], wins: [['f', -1.95, 1, 0.95, 2.05], ['f', 1.95, 1, 0.95, 2.05], ['b', 1.6, 0.8, 1, 1.95], ['b', -1.4, 0.8, 1, 1.95], ['r', 0, 0.9, 0.95, 1.95]], hearth: -0.1 }, blue, seed);
  return { room: I.room, inside: I.inside, walk: [{ x0: -0.75, x1: 0.75, z0: a, z1: a + 0.79, y: 0.1 }, ...I.walk], boxes: [...I.boxes, { x: -W / 2 - 0.4, z: -0.1, hw: 0.42, hd: 0.98 }, { x: -W / 2 - 0.42, z: 1.55, hw: 0.36, hd: 0.55 }, { x: 1.55, z: -a - 0.45, hw: 0.75, hd: 0.22 }],
    obstacles: [[W / 2 - 0.1, a + 0.5, 0.36], ...I.obstacles], spots: { door: [0, 0.1, a + 1.3], bed: I.bed }, top: f.y + y1 + 1.6 };
}
/**
 * Step 3, the veranda house: weatherboards and slate, the cottage's hearth stack kept, a tall cross gable on the right for the spare room
 * and a veranda you can walk along the whole front. The floor stands 0.34 m up on a stone foot; one tread leads to the veranda.
 */
function houseVeranda(K, f) {
  const { P } = K, seed = 13, gy = houseGround(K, f); frames(K, f.x, f.y, f.z, f.ry);
  const fl = 0.34, x0 = -4.0, x1 = 2.0, cz = -0.6, a = 2.0, zf = cz + a, zb = cz - a, y = 3.3, rh = 2.2, sl = rh / a, y1 = y + rh;   // the main house
  const wx = 3.45, wa = 1.45, wz0 = zb, wz1 = 2.5, wl = rh / wa, vz = 3.3, vx0 = -4.2, vx1 = 2.0, dx = -0.95;                             // the spare room wing, the veranda, the door
  const clap = tint('wall', '#cfdcd6'), trim = PAL.trim, blue = tint('trim', '#33677d'), red = lin('#8a3a2a'), slate = houseTone(tint('roof', '#566470'), seed, 0.22, 0.26), curt = [lin('#e8d9c0'), lin('#c46a5a'), lin('#8aa7b8')];
  // stone foot, floor boards
  houseFoot(K, f, x0 - 0.04, x1, zb - 0.04, zf, fl, seed, { skip: 'fr', bw: 0.8 }); houseFoot(K, f, x1 - 0.02, wx + wa + 0.04, wz0 - 0.04, wz1 + 0.04, fl, seed + 2, { bw: 0.8 });
  houseDeck(P, vx0, vx1, zf - 0.02, vz, fl, lin('#b08a62'), seed);
  houseFoot(K, f, vx0 + 0.06, vx1, zf, vz - 0.06, fl - 0.1, seed + 5, { skip: 'br', cap: WOOD_D });
  // the walls
  const win = (u, w = 0.95, v0 = 0.8, v1 = 2.0) => ({ u0: u - w / 2, u1: u + w / 2, v0: fl + v0, v1: fl + v1, dp: 0.14 }), wide = { bars: [2, 3], trim, curtain: curt[0] };
  const face = (x, z, ry, half, top, ops, fn, sd) => { pushAll(K, x, 0, z, ry); if (STYLE && STYLE.face) houseFace(P, fl, top, half, ops, clap, sd); else houseClap(P, fl, top, half, ops, clap, sd, { h: 0.33 }); for (const q of ops) houseReveal(P, q, clap); fn && fn(); popAll(K); };
  const mx = (x0 + x1) / 2, mw = (x1 - x0) / 2, door = { u0: dx - mx - 0.55, u1: dx - mx + 0.55, v0: fl, v1: fl + 2.1, dp: 0.16, door: true }, fw = [win(-2.0, 1.0, 0.55), win(2.0, 1.0, 0.55)];
  face(mx, zf, 0, () => mw, y, [door, ...fw], () => { houseDoor(K, door, red, { trim, open: true, step: WOOD_L }); for (const [i, q] of fw.entries()) houseWindow(K, q, { ...wide, shut: blue, curtain: curt[i] }); }, seed);
  const bw = [win(-1.8, 0.8, 1.0), win(1.4, 0.8, 1.0)]; face(mx, zb, Math.PI, () => mw, y, bw, () => { for (const q of bw) houseWindow(K, q, { trim, bars: [2, 2], shut: blue, curtain: curt[2] }); }, seed + 1);
  face(x0, cz, -Math.PI / 2, (v) => (v < y ? a : (y1 - v) / sl), y1 - 0.05, [], null, seed + 2);
  const gw = (v) => (v < y ? wa : (y1 - v) / wl), spare = win(0, 1.35, 0.7, 2.1), attic = { u0: -0.28, u1: 0.28, v0: 3.75, v1: 4.45, dp: 0.12 };
  face(wx, wz1, 0, gw, y1 - 0.05, [spare, attic], () => { houseWindow(K, spare, { trim, bars: [3, 3], shut: blue, box: 4, curtain: curt[1] }); houseWindow(K, attic, { trim, bars: [2, 2] }); }, seed + 3);
  face(wx, wz0, Math.PI, gw, y1 - 0.05, [win(0, 0.8, 1.0)], () => houseWindow(K, win(0, 0.8, 1.0), { trim, bars: [2, 2], shut: blue }), seed + 4);
  const sw = [win(-0.9, 0.9), win(1.25, 0.9)]; face(wx + wa, (wz0 + wz1) / 2, Math.PI / 2, () => (wz1 - wz0) / 2, y, sw, () => { for (const [i, q] of sw.entries()) houseWindow(K, q, { trim, bars: [2, 3], shut: blue, curtain: curt[i + 1] }); }, seed + 5);
  face(wx - wa, (zf + wz1) / 2, -Math.PI / 2, () => (wz1 - zf) / 2, y, [], null, seed + 6);
  for (const [x, z] of [[x0, zf], [x0, zb], [wx - wa, wz1], [wx + wa, wz1], [wx + wa, wz0], [wx - wa, wz0]]) P.box(x, (fl + y) / 2 - 0.12, z, 0.17, y - fl - 0.2, 0.17, trim, { skip: '-y+y' });   // corner boards
  // the roofs: the main ridge runs into the cross gable's
  P.push(0, 0, cz); { const xm = (x0 - 0.32 + wx) / 2, val = (oe) => wx - xm - (rh + oe * sl) / wl + 0.06; houseRoofPart(P, x0 - 0.32, wx, a, y, rh, houseCover({ col: slate, trim, oe: 0.12, oeB: 0.42, valF: val(0.12), valB: val(0.42) - 0.1, course: 0.5, tile: 0.92, seed, barge: 'l' })); } P.pop();
  // the wing's ridge runs along z: its east slope whole, its west one only where it shows, before and behind the main roof
  { const zc = (wz0 + wz1) / 2, L = (wz1 - wz0) / 2 + 0.36, sw = houseTone(tint('roof', '#566470'), seed + 7, 0.22, 0.26), ye = y - 0.32 * wl, hipZ = cz - zc; P.push(wx, 0, zc, Math.PI / 2);
    houseRoofPart(P, -L, L, wa, y, rh, houseCover({ col: sw, trim, oe: 0.32, course: 0.5, tile: 0.92, seed: seed + 7, barge: 'lr', rear: false }));
    const c = { n: 4, col: sw, seed: seed + 9 }, zz = -(wa + 0.32); houseCourses(P, [-(zf - zc) + 0.1, ye, zz], [-L, ye, zz], [-L, y1, 0], [-hipZ, y1, 0], houseCover({ ...c, cols: 3 })); houseCourses(P, [L, ye, zz], [-(zb - zc) - 0.1, ye, zz], [-hipZ, y1, 0], [L, y1, 0], houseCover({ ...c, cols: 3 })); P.pop(); }
  P.lathe(wx, y1 - 0.1, wz1 + 0.36, [[0.06, 0], [0.06, 0.45], [0.11, 0.55], [0.03, 0.7], [0, 0.95]], 5, trim); spar(P, [wx - 0.62, y1 - 0.92, wz1 + 0.33], [wx + 0.62, y1 - 0.92, wz1 + 0.33], 0.05, trim, 0.1); spar(P, [wx, y1 - 0.92, wz1 + 0.33], [wx, y1, wz1 + 0.33], 0.05, trim, 0.08);   // finial and collar
  // two dormers over the windows
  P.push(0, 0, cz); K.G.push(0, 0, cz); for (const x of [-3.0 + 0.02, 0.35]) houseDormer(K, x, { y1, sl, trim, clap, blue, col: slate, seed: x }); P.pop(); K.G.pop();
  // the veranda: posts with curved brackets, a slate pent roof, rails with turned balusters
  const vp = [vx0 + 0.1, -2.05, 0.15, vx1 - 0.1], vh = 2.86, pr = vz - 0.12;
  for (const [i, x] of vp.entries()) {
    P.box(x, (fl + vh) / 2, pr, 0.13, vh - fl, 0.13, trim, { skip: '-y+y' }); P.box(x, fl + 0.12, pr, 0.2, 0.24, 0.2, trim, { skip: '-y+y' }); P.box(x, vh - 0.42, pr, 0.18, 0.06, 0.18, trim, { skip: '-y' });
    for (const s of [-1, 1]) { if ((i === 0 && s < 0) || (i === 3 && s > 0)) continue; spar(P, [x, vh - 0.46, pr], [x + s * 0.2, vh - 0.16, pr], 0.05, trim, 0.09); spar(P, [x + s * 0.2, vh - 0.16, pr], [x + s * 0.46, vh - 0.02, pr], 0.05, trim, 0.09); }
  }
  P.box((vx0 + vx1) / 2, vh + 0.06, pr, vx1 - vx0, 0.16, 0.12, trim); P.box(vx0 + 0.1, vh + 0.06, (zf + pr) / 2, 0.12, 0.16, pr - zf, trim);
  { const eo = vz + 0.22, hy = y - 0.14, ly = vh + 0.1; houseCourses(P, [vx0 - 0.25, ly, eo], [vx1 + 0.02, ly, eo], [vx1 + 0.02, hy, zf], [vx0 - 0.25, hy, zf], houseCover({ n: 4, cols: 9, col: houseTone(tint('roof', '#566470'), seed + 9, 0.2, 0.26), seed: 9, rag: 0.08 })); P.quad([vx0 - 0.2, ly - 0.03, eo - 0.02], [vx1, ly - 0.03, eo - 0.02], [vx1, hy - 0.05, zf], [vx0 - 0.2, hy - 0.05, zf], lin('#a9c4c2')); P.box((vx0 + vx1) / 2 - 0.12, ly - 0.04, eo, vx1 - vx0 + 0.28, 0.13, 0.05, trim); P.beam([vx0 - 0.25, ly, eo], [vx0 - 0.25, hy, zf], 0.06, trim, 0.18);
    P.quad([vx0 + 0.1, vh, zf], [vx0 + 0.1, vh, pr], [vx0 + 0.1, ly + 0.03, pr], [vx0 + 0.1, hy, zf], clap); }
  const bal = (ax, az, bx, bz) => { const D = Math.hypot(bx - ax, bz - az), n = Math.round(D / 0.3); P.beam([ax, fl + 0.92, az], [bx, fl + 0.92, bz], 0.1, trim, 0.07); P.beam([ax, fl + 0.14, az], [bx, fl + 0.14, bz], 0.06, trim, 0.06); for (let i = 1; i < n; i++) P.box(ax + (bx - ax) * i / n, fl + 0.53, az + (bz - az) * i / n, 0.045, 0.74, 0.045, trim, { skip: '-y+y' }); };
  bal(vp[0], pr, vp[1], pr); bal(vp[2], pr, vp[3], pr); bal(vp[0], zf + 0.05, vp[0], pr);
  // the step up to the boards, then a stone stair down the bank in front (it falls away a pace from the veranda), between low walls with a
  // potted plant at the head of each; along the front of the veranda the way stays open on both sides
  P.box(dx, -0.03, vz + 0.2, 2.0, 0.3, 0.42, mulc(PAL.stoneL, 0.98), { skip: '-y-z' });
  const st = [{ x0: dx - 1, x1: dx + 1, z0: vz + 0.41, z1: vz + 0.95, y: -0.06 }], run = 0.36;
  for (let i = 1; i < 12; i++) { const z0 = vz + 0.95 + (i - 1) * run, y = -0.06 - i * 0.25; if (gy(dx, z0 + run) > y - 0.03) break; st.push({ x0: dx - 0.95, x1: dx + 0.95, z0, z1: z0 + run, y }); }
  const foot = st[st.length - 1], low = gy(dx, foot.z1) - 0.12, wz = vz + 1.15;
  for (const [i, q] of st.entries()) { const lo = i ? low : -0.4; P.box(dx + 0.05 * (hash(i, seed, 8) - 0.5), (q.y + lo) / 2, (q.z0 + q.z1) / 2 + 0.02, q.x1 - q.x0 - 0.06 * hash(i, seed, 9), q.y - lo, q.z1 - q.z0 + 0.04, mulc(PAL.stoneL, 0.84 + 0.16 * hash(i, seed, 7)), { skip: '-y-z' }); }
  for (const s of [-1, 1]) {
    const x = dx + s * 1.1, X = (o) => x + s * o, z1 = foot.z1 + 0.05, ya = 0.12, yb = foot.y + 0.2, c = mulc(PAL.stone, 0.86);
    for (const o of [-0.15, 0.15]) P.quad([X(o), low, wz], [X(o), low, z1], [X(o), yb, z1], [X(o), ya, wz], c); P.quad([X(-0.15), low, z1], [X(0.15), low, z1], [X(0.15), yb, z1], [X(-0.15), yb, z1], c); P.beam([x, ya + 0.02, wz + 0.1], [x, yb + 0.02, z1 + 0.04], 0.36, PAL.stoneL, 0.08);
    P.box(x, (0.16 + low) / 2, wz, 0.44, 0.16 - low, 0.44, mulc(PAL.stone, 0.95), { skip: '-y' }); P.push(x, 0.15, wz);
    withPlant(P, () => { P.lathe(0, 0, 0, [[0.15, 0], [0.22, 0.3], [0.17, 0.32]], 6, PAL.brick); if (P.leaves) P.lathe(0, 0.3, 0, [[0.2, 0], [0, 0.01]], 6, SOIL); }); if (P.leaves) { mass(P, 0, 0.5, 0, 0.27, 0.22, 11, mulc(HOUSE_LEAF[1], 0.72), { size: [0.22, 0.34], cells: ['bushy', 'glossy'], core: 0.45, sway: 0.01, belly: 0.4, small: true }); for (let k = 0; k < 9; k++) houseBloom(P, Math.cos(k * 2.4) * 0.07 * Math.sqrt(k), 0.72 - 0.014 * k, Math.sin(k * 2.4) * 0.07 * Math.sqrt(k), 0.055, HOUSE_BLOOM[k % 4 === 1 ? 0 : 2]); P.pop(); continue; }
    P.lathe(0, 0.27, 0, [[0.22, 0], [0.27, 0.18], [0, 0.44]], 6, HOUSE_LEAF[1]); for (let k = 0; k < 4; k++) houseBloom(P, Math.cos(k * 1.57) * 0.19, 0.44 + 0.05 * (k % 2), Math.sin(k * 1.57) * 0.19, 0.07, HOUSE_BLOOM[k % 2 ? 0 : 2]); P.pop();
  }
  houseFlags(K, f, dx, foot.z1 + 0.1, foot.z1 + 1.0, seed, 1.2);
  houseBed(K, f, vx0 + 0.1, vz + 0.2, -2.4, vz + 0.2, seed, 0.28); houseBed(K, f, 0.5, vz + 0.2, 2.0, vz + 0.2, seed + 1, 0.28); houseBed(K, f, 2.3, wz1 + 0.35, 4.7, wz1 + 0.35, seed + 2, 0.34);
  // on the veranda: a bench by the window, a rocking chair and a little table, a lamp each side of the door, a life ring on the rail
  P.push(-3.0, fl, zf + 0.32); Kit.prop.bench(P, 1.5, 3); P.pop(); P.box(-3.35, fl + 0.55, zf + 0.33, 0.36, 0.14, 0.3, HC.red, { ry: 0.2, skip: '-y' }); P.box(-2.68, fl + 0.55, zf + 0.33, 0.34, 0.14, 0.3, HC.oil, { ry: -0.15, skip: '-y' });
  houseRocker(P, 1.3, fl, zf + 0.95, -0.5); P.lathe(0.55, fl, zf + 0.5, [[0.2, 0], [0.05, 0.06], [0.05, 0.5], [0.27, 0.52], [0.27, 0.57], [0, 0.57]], 8, WOOD); P.lathe(0.5, fl + 0.57, zf + 0.5, [[0.05, 0], [0.06, 0.1], [0, 0.1]], 6, HC.blue);
  for (const x of [dx - 1.6, dx + 1.75]) { houseLamp(K, x, 2.3, 2.45, 1.05, 0.24); houseHalo(K, f, x, 2.46, 2.45, 0.5, 0.7); }
  houseRing(P, -3.08, fl + 0.55, pr + 0.06, 0.26);
  // chimneys: the cottage's hearth stack on the left gable, a small brick one at the back of the wing; a vane on the ridge
  houseStack(P, x0 - 0.3, cz, -0.4, y1 + 1.0, [[-1, 0.8, 1.8], [2.0, 0.74, 1.35, 0.02], [3.1, 0.66, 0.9, 0.06]], seed, { course: 0.54 });
  for (const [yy, d0, d1, w] of [[1.95, 1.8, 1.35, 0.8], [3.05, 1.35, 0.9, 0.74]]) for (const s of [-1, 1]) P.quad([x0 - 0.3 - w / 2, yy, cz + s * d0 / 2], [x0 + 0.02, yy, cz + s * d0 / 2], [x0 + 0.02, yy + 0.36, cz + s * d1 / 2], [x0 - 0.3 - w / 2 + 0.03, yy + 0.36, cz + s * d1 / 2], PAL.stoneL);
  Kit.chimney(P, wx, wz0 + 1.0, y1 - 0.5, y1 + 0.95, { w: 0.62, d: 0.62, pots: 1, seed }); houseVane(P, 0.0 - 1.3, y1 + 0.1, cz);
  // light on the boards and the grass
  houseSpill(K, dx - 0.55, dx + 0.55, zf + 0.1, 1.75, () => fl, 1); for (const q of fw) houseSpill(K, mx + q.u0, mx + q.u1, zf + 0.1, 1.75, () => fl, 0.85);
  houseSpill(K, dx - 0.9, dx + 0.9, vz + 0.45, 1.3, gy, 0.7); houseSpill(K, wx - 0.67, wx + 0.67, wz1 + 0.15, 1.7, gy, 0.9);
  { const Wl = K.Wl, X = wx + wa; Wl.push(X, 0, 0.0, Math.PI / 2); for (const q of sw) houseSpill(K, q.u0 + 0.05, q.u1 + 0.05, 0.15, 1.6, (x, z) => gy(X + z, -x), 0.7); Wl.pop(); }
  const rb = (ax, bx) => ({ x: (ax + bx) / 2, z: pr, hw: (bx - ax) / 2 + 0.07, hd: 0.08 });
  const I = houseInside(K, { f, x0, x1: x1 - 0.16, z0: zb, z1: zf, fl, h: 3.0, door: [dx - 0.55, dx + 0.55, fl + 2.1], wins: [...fw.map((q) => ['f', mx + (q.u0 + q.u1) / 2, q.u1 - q.u0, q.v0, q.v1]), ...bw.map((q) => ['b', mx - (q.u0 + q.u1) / 2, q.u1 - q.u0, q.v0, q.v1])], hearth: cz }, red, seed);
  return { room: I.room, inside: I.inside, walk: [...I.walk, { x0: vx0, x1: vx1, z0: zf, z1: vz, y: fl }, { x0: dx - 1, x1: dx + 1, z0: vz, z1: vz + 0.41, y: 0.12 }, ...st],
    boxes: [...[-1, 1].flatMap((s) => [{ x: dx + s * 1.1, z: (wz + foot.z1) / 2 + 0.1, hw: 0.16, hd: (foot.z1 - wz) / 2 }, { x: dx + s * 1.1, z: wz, hw: 0.22, hd: 0.22 }]), ...I.boxes, { x: x0 - 0.35, z: cz, hw: 0.4, hd: 0.94 }, { x: wx, z: (wz0 + wz1) / 2, hw: wa + 0.08, hd: (wz1 - wz0) / 2 + 0.08 }, rb(vp[0], vp[1]), rb(vp[2], vp[3]), { x: vp[0], z: (zf + pr) / 2, hw: 0.08, hd: (pr - zf) / 2 }, { x: -3.0, z: zf + 0.3, hw: 0.76, hd: 0.22 }],
    obstacles: [[1.3, zf + 0.95, 0.34], [0.55, zf + 0.5, 0.27], ...I.obstacles], spots: { door: [dx, fl, zf + 0.85], bed: I.bed }, top: f.y + y1 + 1.6 };
}
/** A roof between xl and xr like houseRoof, with bargeboards only where asked ('l', 'r') and no fascia where another roof meets it. */
function houseRoofPart(P, xl, xr, a, y, rh, o) { P.push((xl + xr) / 2, 0, 0); houseRoof(P, xr - xl, a, y, rh, { ...o, ov: 0, bargeL: o.barge.includes('l') ? 1 : 0, bargeR: o.barge.includes('r') ? 1 : 0 }); P.pop(); }
/** A gabled dormer on the front slope of a roof (ridge at y1, z 0, slope sl), its window looking out along +z. */
function houseDormer(K, x, o) {
  const { P } = K, zf = 1.42, yb = o.y1 - zf * o.sl, hw = 0.52, yt = yb + 0.92, r = 0.52, back = (v) => (o.y1 - v) / o.sl, q = { u0: -0.32, u1: 0.32, v0: yb + 0.16, v1: yb + 0.84, dp: 0.1 };
  P.push(x, 0, 0); K.G.push(x, 0, 0); P.push(0, 0, zf); K.G.push(0, 0, zf);
  houseClap(P, yb - 0.1, yt, () => hw, [q], o.clap, 3, { noGrime: true }); houseReveal(P, q, o.clap); houseWindow(K, q, { trim: o.trim, bars: [2, 2] }); P.tri([-hw, yt, 0], [hw, yt, 0], [0, yt + r - 0.04, 0], o.clap); P.pop(); K.G.pop();
  for (const s of [-1, 1]) {
    P.tri([s * hw, yb - 0.1, zf], [s * hw, yt, zf], [s * hw, yt, back(yt)], mulc(o.clap, 0.92)); P.box(s * hw, (yb + yt) / 2, zf, 0.1, yt - yb, 0.1, o.trim, { skip: '-y+y' });
    const e = yt - 0.12, z1 = zf + 0.24, E = [s * (hw + 0.13), e, z1], F = [s * (hw + 0.13), e, back(e)], T = [0, yt + r, z1], U = [0, yt + r, back(yt + r)], c = { n: 3, cols: 2, col: o.col, seed: 4, rag: 0.05, lip: 0.035 };
    if (s > 0) houseCourses(P, E, F, U, T, c); else houseCourses(P, F, E, T, U, c); spar(P, [E[0], E[1] - 0.02, z1], [0, yt + r + 0.02, z1], 0.05, o.trim, 0.13);
  }
  P.box(0, yt + r + 0.03, (zf + 0.24 + back(yt + r)) / 2, 0.14, 0.07, zf + 0.24 - back(yt + r), mulc(o.col(0.5, 1, 1, 1), 0.8)); P.pop(); K.G.pop();
}
/** A rocking chair. */
function houseRocker(P, x, y, z, ry) {
  const c = mulc(WOOD, 1.1), d = WOOD_D; P.push(x, y, z, ry);
  for (const s of [-0.25, 0.25]) { for (const [p, q] of [[[-0.42, 0.13], [-0.15, 0.03]], [[-0.15, 0.03], [0.2, 0.03]], [[0.2, 0.03], [0.42, 0.12]]]) spar(P, [s, p[1], p[0]], [s, q[1], q[0]], 0.05, d); spar(P, [s, 0.04, 0.2], [s, 0.68, 0.24], 0.05, d); spar(P, [s, 0.04, -0.18], [s, 1.15, -0.4], 0.05, d); spar(P, [s, 0.68, 0.28], [s, 0.66, -0.3], 0.07, c, 0.04); }
  P.box(0, 0.42, 0.03, 0.54, 0.06, 0.5, c); for (let i = 0; i < 4; i++) spar(P, [-0.17 + i * 0.113, 0.45, -0.24], [-0.17 + i * 0.113, 1.08, -0.38], 0.05, c, 0.025); P.box(0, 1.1, -0.39, 0.56, 0.14, 0.05, c); P.box(0, 0.5, 0.03, 0.44, 0.1, 0.42, HC.blue, { skip: '-y' }); P.pop();
}
/** A life ring on a wall, red and white. */
function houseRing(P, x, y, z, r) {
  const p = (k, q, d) => [x + Math.cos(k / 8 * Math.PI * 2) * q, y + Math.sin(k / 8 * Math.PI * 2) * q, z + d];
  for (let k = 0; k < 8; k++) { const c = k % 2 ? HC.white : HC.red; P.quad(p(k, r + 0.07, 0), p(k + 1, r + 0.07, 0), p(k + 1, r, 0.07), p(k, r, 0.07), c); P.quad(p(k, r, 0.07), p(k + 1, r, 0.07), p(k + 1, r - 0.07, 0), p(k, r - 0.07, 0), mulc(c, 0.85)); }
}
/** A weather vane: a brass fish over an iron cross, on a rod from y. */
function houseVane(P, x, y, z) {
  P.lathe(x, y - 0.15, z, [[0.035, 0], [0.025, 1.15], [0, 1.25]], 5, PAL.iron); P.box(x, y + 0.45, z, 0.62, 0.03, 0.03, PAL.iron); P.box(x, y + 0.45, z, 0.03, 0.03, 0.62, PAL.iron);
  P.push(x, y + 0.86, z, 0.5, 0, Math.PI / 2); P.lathe(0, -0.42, 0, [[0, 0], [0.13, 0.14], [0.15, 0.34], [0.05, 0.66], [0, 0.68]], 6, PAL.brass, { sz: 0.3 }); P.tri([0, 0.2, 0], [0.17, 0.42, 0], [-0.17, 0.42, 0], PAL.brass); P.pop();
}
// ───────────── the trophy wall ─────────────
/** A mounted fish on its board with a brass plaque, facing +z: t is a trophy ({ speciesId, len }) or null (an empty board with its hooks). Its look comes from the species. */
function trophyFish(K, f, x, y, z, len, t, n = 0) {
  // (the board and its fish as they are from near by are open-rooms.js trophyPlace's; this is the board there is from further off)
  (K.mounts ||= []).push({ x, y, z, len: Math.max(0.42, len), id: t ? t.speciesId : null, n }); void f;
  const P = K.P, L = Math.max(0.42, len) * 0.9, bh = Math.max(0.3, L * 0.34), bw = L * 1.1, wood = mulc(WOOD, 0.9 + 0.2 * hash(n, 5));
  const c = 0.07; for (const [s, k, d] of [[1, 1, 0], [0.93, 0.8, 0.018]]) { const hw = bw / 2 * s, hh = bh / 2 * k, q = [[-hw + c, -hh], [hw - c, -hh], [hw, -hh + c], [hw, hh - c], [hw - c, hh], [-hw + c, hh], [-hw, hh - c], [-hw, -hh + c]]; for (let i = 0; i < 8; i++) { const a = q[i], b = q[(i + 1) % 8]; P.tri([x, y, z + d + 0.04], [x + a[0], y + a[1], z + d + 0.04], [x + b[0], y + b[1], z + d + 0.04], mulc(wood, d ? 1.25 : 0.8)); if (!d) P.quad([x + a[0], y + a[1], z], [x + b[0], y + b[1], z], [x + b[0], y + b[1], z + 0.04], [x + a[0], y + a[1], z + 0.04], mulc(wood, 0.6)); } }
}
/** Things people keep on a shelf, from x0 to x1 at height y: record books, a jar, floats, a shell, a cup. */
function trophyShelf(P, x0, x1, y, z, seed, d = 0.24) {
  P.box((x0 + x1) / 2, y - 0.02, z, x1 - x0, 0.045, d, WOOD_L, { skip: '-z' }); for (let i = 0, n = Math.max(2, Math.round((x1 - x0) / 1.4)); i < n; i++) { const x = x0 + 0.15 + (x1 - x0 - 0.3) * i / (n - 1); spar(P, [x, y - 0.25, z - d / 2 + 0.02], [x, y - 0.04, z + d * 0.35], 0.04, WOOD_D); }
  void seed;   // (what stands on it: open-rooms.js trophyPlace)
}
/** Step 1, the catch board: broad driftwood planks between two bent posts, under a little shingled roof, for the one best fish. */
function trophyBoard(K, f, mounts) {
  const { P } = K, seed = 91, gy = houseGround(K, f), z = -0.35; frames(K, f.x, f.y, f.z, f.ry);
  for (const s of [-1, 1]) { housePole(K, f, s * 1.55, z, null, 2.72, 0.13, HC.greyL, s + 3, 0.16); houseLog(P, [s * 1.55, gy(s * 1.55, z - 0.85) - 0.1, z - 0.85], [s * 1.55, 1.75, z - 0.06], 0.075, 0.06, HC.greyD, 5); houseBoulders(K, f, s * 1.55 - 0.32, z + 0.2, s * 1.55 + 0.32, z + 0.22, seed + s, 0.17, 0.3); }
  for (let i = 0; i < 4; i++) { const y = 0.92 + i * 0.36, d = (hash(i, seed) - 0.5) * 0.16; P.box(d, y, z + 0.1 + 0.012 * (i % 2), 3.05 + 0.25 * hash(i, seed, 2), 0.345, 0.07, mixc(HC.grey, lin('#8a6a4a'), 0.2 + 0.5 * hash(i, seed, 3)), { rz: (hash(i, seed, 4) - 0.5) * 0.015 }); }
  for (const s of [-1, 1]) for (const y of [0.92, 1.28, 1.64, 2.0]) P.box(s * 1.45, y, z + 0.15, 0.05, 0.05, 0.03, PAL.iron, { skip: '-z' }); for (const s of [-1, 1]) houseLash(P, s * 1.55, 2.3, z, 0.12, 0.2);
  houseLog(P, [-1.9, 2.62, z], [1.9, 2.64, z], 0.08, 0.07, HC.grey); for (const s of [-1, 1]) { for (const d of [-1, 1]) houseLog(P, [s * 1.62, 2.38, z + d * 0.72], [s * 1.62, 3.0, z], 0.05, 0.045, HC.greyL, 5); houseLog(P, [s * 1.62, 2.42, z - 0.68], [s * 1.62, 2.42, z + 0.68], 0.045, 0.045, HC.greyD, 5); }
  P.push(0, 0, z); houseRoof(P, 3.5, 0.62, 2.5, 0.54, { col: houseTone(lin('#8f8069'), seed, 0.3, 0.36), course: 0.24, tile: 0.36, rag: 0.25, lip: 0.045, oe: 0.2, ov: 0.12, ridge: HC.greyD, seed }); P.pop();
  trophyFish(K, f, 0, 1.52, z + 0.15, mounts[0] ? Math.min(2.3, mounts[0].len) : 1.5, mounts[0], 1);
  // net and floats at one end, an oar at the other, a lamp, and a log to sit on
  for (let i = 0; i < 4; i++) spar(P, [1.38, 2.2 - i * 0.02, z + 0.19], [0.92 + i * 0.17, 1.02 + 0.06 * i, z + 0.2], 0.018, PAL.rope); for (let i = 0; i < 4; i++) spar(P, [1.33 - i * 0.09, 1.95 - i * 0.26, z + 0.2], [1.39 + 0.02 * i, 1.9 - i * 0.24, z + 0.2], 0.018, PAL.rope); for (let i = 0; i < 3; i++) P.lathe(1.06 + i * 0.16, 0.86 + i * 0.05, z + 0.24, [[0, 0], [0.085, 0.05], [0.085, 0.1], [0, 0.15]], 6, [HC.red, HC.oil, HC.blue][i]);
  P.beam([-1.98, gy(-2, z + 0.3), z + 0.42], [-1.72, 2.35, z + 0.1], 0.055, WOOD_L); P.box(-1.7, 2.45, z + 0.09, 0.17, 0.62, 0.035, HC.red, { rz: -0.11 });
  spar(P, [1.55, 2.32, z + 0.05], [1.55, 2.36, z + 0.62], 0.05, HC.greyD); houseLamp(K, 1.55, 1.82, z + 0.58, 1, 0.08); houseHalo(K, f, 1.55, 1.98, z + 0.58, 0.6, 0.7); houseSpill(K, 0.4, 1.9, z + 0.75, 1.5, gy, 0.5);
  houseLog(P, [-0.75, gy(-0.7, 1.75) + 0.2, 1.72], [0.75, gy(0.7, 1.8) + 0.2, 1.82], 0.21, 0.19, HC.grey, 7); houseBed(K, f, -1.2, z + 0.45, 1.1, z + 0.45, seed, 0.17); houseBed(K, f, 2.05, -0.7, 2.1, 0.5, seed + 2, 0.24);
  return { boxes: [{ x: 0, z: z + 0.05, hw: 1.75, hd: 0.2 }], obstacles: [[-1.55, z - 0.5, 0.2], [1.55, z - 0.5, 0.2]], spots: { wall: [0, 0, 0.75], door: [0, 0, 1.1] }, top: f.y + 3.2 };
}
/** Step 2, the trophy wall: an open-fronted shelter with a deep shingled roof, shelves for the record books and room for four mounts. */
function trophyWall(K, f, mounts) {
  const { P } = K, seed = 92, gy = houseGround(K, f), W = 5.2, zb = -1.1, zf = 1.1, fl = 0.1, y = 2.75; frames(K, f.x, f.y, f.z, f.ry);
  const oak = lin('#8a6446'), tone = (u, i) => mulc(oak, 0.8 + 0.36 * hash(i, seed)), wood = lin('#c9ab7c');
  houseFoot(K, f, -W / 2 - 0.05, W / 2 + 0.05, zb - 0.05, zf + 0.12, fl - 0.1, seed, { cap: WOOD_D }); houseDeck(P, -W / 2, W / 2, zb, zf + 0.1, fl, WOOD_L, seed);
  const sl = 1.05 / 1.1, up = (z) => y + (1.1 - Math.abs(z)) * sl;
  P.push(0, 0, zb, Math.PI); houseBoards(P, W, fl - 0.05, () => y, [], tone, { seed, bw: 0.28 }); P.pop(); P.push(0, 0, zb); houseBoards(P, W, fl, () => y, [], (u, i) => mulc(lin('#a07a56'), 0.84 + 0.28 * hash(i, seed, 1)), { seed: seed + 1, bw: 0.3 }); P.pop();
  for (const s of [-1, 1]) {   // side walls: boarded, with an opening to see out of
    const q = { u0: -0.45, u1: 0.5, v0: 1.05, v1: 2.0, dp: 0.06 }; P.push(s * W / 2, 0, 0, s * Math.PI / 2); houseBoards(P, 2.2, fl - 0.05, (u) => up(u), [q], tone, { seed: seed + 2 + s, bw: 0.28, cuts: [0] });
    for (const v of [q.v0, q.v1]) P.box((q.u0 + q.u1) / 2, v, 0, q.u1 - q.u0 + 0.24, 0.1, 0.16, wood); for (const u of [q.u0 - 0.058, q.u1 + 0.058]) P.box(u, 1.52, 0, 0.1, 0.95, 0.14, wood, { skip: '-y+y' }); P.beam([-1.02, 0.3, 0.06], [1.02, 0.96, 0.06], 0.1, wood, 0.05); P.pop();
    for (const z of [zb, zf]) P.box(s * W / 2, (y - 0.4) / 2, z, 0.18, y + 0.3, 0.18, wood, { skip: '-y+y' });
    for (const [a, b] of [[[s * W / 2, y - 0.75, zf], [s * (W / 2 - 0.35), y - 0.28, zf]], [[s * (W / 2 - 0.35), y - 0.28, zf], [s * (W / 2 - 0.85), y - 0.06, zf]]]) P.beam(a, b, 0.12, wood, 0.12);
  }
  P.box(0, y - 0.13, zf, W + 0.5, 0.2, 0.16, wood); P.box(0, y - 0.11, zb, W + 0.5, 0.16, 0.14, wood); for (const x of [-W / 4, W / 4, 0]) { P.box(x, y - 0.1, 0, 0.12, 0.14, 2.2, wood); P.beam([x, y + 0.05, 0], [x, y + 1.0, 0], 0.1, wood); }
  houseRoof(P, W, 1.1, y + 0.08, 1.05, { col: houseTone(lin('#6d5c50'), seed, 0.45, 0.32), trim: lin('#e8dcc0'), course: 0.38, tile: 0.55, rag: 0.16, lip: 0.05, oe: 0.62, oeB: 0.35, ov: 0.38, seed });
  // the catch: the best fish over the middle, the others beside it, shelves under them and at the sides
  const zw = zb + 0.06, spot = [[0, 1.68, 2.1], [-1.86, 1.98, 1.12], [1.86, 1.98, 1.12], [-1.86, 1.34, 1.12]]; for (const [i, [x, yy, L]] of spot.entries()) trophyFish(K, f, x, yy, zw, mounts[i] ? Math.min(L, mounts[i].len) : L * 0.7, mounts[i], i + 2);
  trophyShelf(P, -W / 2 + 0.15, W / 2 - 0.15, 0.88, zb + 0.18, seed, 0.28); trophyShelf(P, 1.3, 2.42, 1.42, zb + 0.16, seed + 4, 0.22);
  for (let i = 0; i < 3; i++) spar(P, [-W / 2 + 0.42, fl, 0.62 + i * 0.12], [-W / 2 + 0.1, 2.2, 0.66 + i * 0.1], 0.035, [WOOD_L, HC.red, WOOD_L][i]); P.push(W / 2 - 0.42, fl, zb + 0.5, 0.2); Kit.prop.crate(P, 0.65, 3); P.pop();
  for (const x of [-1.35, 1.35]) { houseLamp(K, x, 2.08, zf - 0.02, 1.0, 0.04); houseHalo(K, f, x, 2.16, zf - 0.02, 0.36, 0.8); houseSpill(K, x - 0.7, x + 0.7, zf + 0.2, 1.5, gy, 0.55); } houseSpill(K, -2.0, 2.0, zb + 0.4, 1.6, () => fl, 0.5);
  for (const s of [-1, 1]) { P.push(s * W / 2, 0, 0, s * Math.PI / 2); trophyCarving(P, 0, y + 0.18, 0.05, 1.05); P.pop(); }
  for (const s of [-1, 1]) { P.push(s * (W / 2 + 0.42), gy(s * 3, 0.9), 0.95); Kit.prop.tub(P, s + 3); P.pop(); }
  P.push(0.35, gy(0.3, 2.4), 2.45, Math.PI); Kit.prop.bench(P, 1.7, 5); P.pop(); houseBed(K, f, -W / 2 + 0.2, zf + 0.42, -0.9, zf + 0.42, seed, 0.2); houseBed(K, f, W / 2 + 0.35, -0.95, W / 2 + 0.35, 0.45, seed + 1, 0.24); houseBed(K, f, -W / 2 - 0.35, -0.95, -W / 2 - 0.35, 0.45, seed + 2, 0.24);
  return { walk: [{ x0: -W / 2, x1: W / 2, z0: zb, z1: zf + 0.12, y: fl }], boxes: [{ x: 0, z: zb + 0.12, hw: W / 2 + 0.1, hd: 0.22 }, { x: -W / 2, z: 0, hw: 0.1, hd: 1.2 }, { x: W / 2, z: 0, hw: 0.1, hd: 1.2 }, { x: -W / 2 + 0.25, z: 0.74, hw: 0.2, hd: 0.18 }, { x: W / 2 - 0.42, z: zb + 0.5, hw: 0.28, hd: 0.28 }, { x: 0.35, z: 2.45, hw: 0.85, hd: 0.22 }],
    obstacles: [], spots: { wall: [0, fl, 0.1], door: [-1.3, 0, zf + 0.95] }, top: f.y + y + 1.4 };
}
/** A carved and gilded fish, flat on a beam or a gable, L long. */
function trophyCarving(P, x, y, z, L, col = PAL.brass) {
  const o = [[-0.5, 0], [-0.36, 0.12], [-0.1, 0.19], [0.16, 0.12], [0.3, 0.04], [0.5, 0.18], [0.44, 0], [0.5, -0.18], [0.3, -0.04], [0.16, -0.12], [-0.1, -0.17], [-0.36, -0.11]], p = (q, d, k = 1) => [x + q[0] * L * k, y + q[1] * L * k, z + d];
  for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; P.tri([x - 0.02 * L, y, z + 0.07], p(a, 0.03), p(b, 0.03), mulc(col, 0.86 + 0.3 * (i % 2))); P.quad(p(a, 0), p(b, 0), p(b, 0.03), p(a, 0.03), mulc(col, 0.55)); }
  P.box(x - L * 0.36, y + L * 0.03, z + 0.05, L * 0.04, L * 0.04, 0.03, PAL.soot, { skip: '-z' });
}
/** Step 3, the catch gallery: a red boarded hall you can walk into, on a stone foot, with a gabled porch, eight mounts, pictures and a long bench. */
function trophyGallery(K, f, mounts) {
  const { P } = K, seed = 93, gy = houseGround(K, f), W = 7.0, a = 1.9, fl = 0.12, y = 3.05, rh = 1.75, sl = rh / a, y1 = y + rh, ow = 1.75, pz = 2.75, gr = 1.55, ga = 2.0; frames(K, f.x, f.y, f.z, f.ry);
  const red = lin('#9c4a38'), trim = lin('#f0e6cf'), tone = (u, i) => mulc(red, 0.84 + 0.3 * hash(i, seed)), slate = houseTone(lin('#5a6670'), seed, 0.25, 0.26), plaster = (x, yy, z) => mulc(lin('#efe4c8'), 0.86 + 0.16 * Kit.vnoise(x * 1.3 + yy, z * 1.3, 2));
  houseFoot(K, f, -W / 2 - 0.06, W / 2 + 0.06, -a - 0.06, a + 0.06, 0.52, seed, { skip: 'f' }); for (const s of [-1, 1]) { P.push(s * (W / 2 + ow) / 2, 0, a + 0.06); Kit.blocksFace(P, W / 2 - ow + 0.1, -0.3, 0.52, (u, v) => mulc(PAL.stone, 0.74 + 0.38 * hash(Math.round(u * 5), Math.round(v * 9), seed + s)), 0.26, 0.62, seed + s); P.box(0, 0.52, -0.03, W / 2 - ow + 0.14, 0.07, 0.12, PAL.stoneL, { skip: '-y' }); P.pop(); }
  houseDeck(P, -W / 2 + 0.05, W / 2 - 0.05, -a, a, fl, lin('#b98e60'), seed); houseDeck(P, -ow - 0.2, ow + 0.2, a, pz + 0.12, fl, WOOD_L, seed + 1);
  P.box(0, (fl - 0.45) / 2 - 0.05, pz + 0.08, 2 * ow + 0.36, 0.42, 0.06, mulc(PAL.stone, 0.8)); for (const s of [-1, 1]) P.box(s * (ow + 0.17), (fl - 0.45) / 2 - 0.05, (a + pz) / 2 + 0.05, 0.06, 0.42, pz - a, mulc(PAL.stone, 0.8));
  // walls: red boards outside, limewash inside
  const wq = { u0: -0.5, u1: 0.5, v0: 1.05, v1: 2.35, dp: 0.12 }, sq = { u0: -0.95, u1: 0.0, v0: 1.05, v1: 2.35, dp: 0.12 }, sq2 = { u0: 0.0, u1: 0.95, v0: 1.05, v1: 2.35, dp: 0.12 };
  const inner = (L, ops, top) => { P.push(0, 0, -0.13); for (const q of ops) { P.box((q.u0 + q.u1) / 2, q.v0 - 0.05, -0.03, q.u1 - q.u0 + 0.2, 0.08, 0.1, trim); P.box((q.u0 + q.u1) / 2, (q.v0 + q.v1) / 2, -0.015, 0.05, q.v1 - q.v0, 0.03, trim, { skip: '+z-y+y' }); P.box((q.u0 + q.u1) / 2, (q.v0 + q.v1) / 2, -0.015, q.u1 - q.u0, 0.05, 0.03, trim, { skip: '+z-x+x' }); } Kit.wallFace(P, L, fl, top, ops.map((q) => ({ ...q, dp: 0.01 })), plaster, { floorY: fl, cellU: 3.6 }); P.pop(); };
  const wall = (x, z, ry, L, ops, top, sd, cuts, w) => { pushAll(K, x, 0, z, ry); houseBoards(P, L, 0.5, top, ops, tone, { seed: sd, bw: 0.3, cuts }); for (const q of ops) { houseReveal(P, q, red); houseWindow(K, q, { trim, bars: [2, 3], ...w }); } inner(L, ops, y); popAll(K); };
  for (const s of [-1, 1]) wall(s * (W / 2 + ow) / 2, a, 0, W / 2 - ow, [wq], () => y, seed + s, [], { shut: null, box: s + 3 });
  wall(0, -a, Math.PI, W, [], () => y, seed + 4, []);
  wall(W / 2, 0, Math.PI / 2, 2 * a, [sq], (u) => y + (a - Math.abs(u)) * sl, seed + 5, [0]); wall(-W / 2, 0, -Math.PI / 2, 2 * a, [sq2], (u) => y + (a - Math.abs(u)) * sl, seed + 6, [0]);
  for (const s of [-1, 1]) { for (const z of [-a, a]) P.box(s * W / 2, (0.55 + y) / 2 - 0.12, z, 0.17, y - 0.78, 0.17, trim, { skip: '-y+y' }); P.push(s * W / 2, 0, 0, s * Math.PI / 2); P.box(0, y - 0.02, 0.05, 2 * a - 0.1, 0.14, 0.05, trim, { skip: '-z' }); trophyRound(K, 0, y + 0.72, 0.03, 0.33, trim); P.pop(); }
  P.box(0, y - 0.2, -a - 0.04, W, 0.14, 0.05, trim, { skip: '+z' });
  // the roof, and the porch gable that runs into it
  houseRoof(P, W, a, y, rh, { col: slate, trim, course: 0.46, tile: 0.8, oe: 0.4, ov: 0.34, seed });
  const zr = a * (1 - (gr) / rh), zv = a + 0.42; { const L = pz + 0.36, gt = houseTone(lin('#5a6670'), seed + 3, 0.2, 0.26), ye = y - 0.24 * gr / ga, ex = ga + 0.24, yr = y + gr, c = { n: 4, cols: 4, col: gt, seed: seed + 5 }; houseCourses(P, [ex, ye, L], [ex, ye, zv - 0.3], [0, yr, zr], [0, yr, L], c); houseCourses(P, [-ex, ye, zv - 0.3], [-ex, ye, L], [0, yr, L], [0, yr, zr], { ...c, seed: 3 });
    for (const s of [-1, 1]) { P.beam([s * (ex + 0.02), ye - 0.03, L], [0, yr + 0.02, L], 0.07, trim, 0.24); P.box(s * ex, ye - 0.05, (L + a + 0.4) / 2, 0.05, 0.13, L - a - 0.4, trim); P.quad([s * ex, ye - 0.06, a + 0.2], [s * ex, ye - 0.06, L], [s * ow, y - 0.02, L], [s * ow, y - 0.02, a + 0.2], mulc(trim, 0.6)); } for (let i = 0; i < 3; i++) P.box(0, yr + 0.05, L - (i + 0.5) * (L - zr) / 3, 0.26, 0.1, (L - zr) / 3 - 0.01, mulc(lin('#5a6670'), 0.75 + 0.1 * i));
    P.push(0, 0, pz + 0.02); houseClap(P, y + 0.04, yr - 0.06, (v) => (y + gr - v) * ga / gr - 0.08, [], lin('#efe4c8'), seed, { noGrime: true, h: 0.26 }); trophyCarving(P, 0, y + 0.55, 0.05, 1.7); P.pop(); }
  // porch posts on stones, beam and curved brackets, lamps
  for (const s of [-1, 1]) { P.box(s * ow, 0.32, pz, 0.36, 0.86, 0.36, mulc(PAL.stone, 0.95), { skip: '-y' }); P.box(s * ow, 0.78, pz, 0.42, 0.07, 0.42, PAL.stoneL); P.box(s * ow, (0.8 + y) / 2, pz, 0.18, y - 0.8, 0.18, trim, { skip: '-y+y' }); P.beam([s * ow, y - 0.72, pz], [s * (ow - 0.32), y - 0.26, pz], 0.1, trim, 0.12); P.beam([s * (ow - 0.32), y - 0.26, pz], [s * (ow - 0.8), y - 0.05, pz], 0.1, trim, 0.12); P.box(s * ow, y, (a + pz) / 2, 0.14, 0.16, pz - a, trim); P.box(s * ow, (fl + y) / 2, a, 0.16, y - fl, 0.22, trim, { skip: '-y+y' }); P.box(s * ow, 1.98, pz + 0.16, 0.05, 0.05, 0.26, PAL.iron); houseLamp(K, s * ow, 1.56, pz + 0.28, 1); houseHalo(K, f, s * ow, 1.72, pz + 0.28, 0.6, 0.7); }
  P.box(0, y, pz, 2 * ow + 0.3, 0.2, 0.16, trim); P.box(0, y - 0.04, a, 2 * ow, 0.18, 0.2, trim);
  for (const s of [-1, 1]) { P.push(s * (ow - 0.1), fl, a - 0.12, s * -1.05); P.box(0, 1.03, -0.43, 0.05, 2.0, 0.84, HC.blue); P.box(0, 1.4, -0.43, 0.06, 0.9, 0.58, lin('#9fb8bf')); P.box(0, 1.4, -0.43, 0.075, 0.05, 0.58, HC.blue); P.box(0, 1.4, -0.43, 0.075, 0.9, 0.05, HC.blue); P.box(0, 0.45, -0.43, 0.07, 0.5, 0.56, mulc(HC.blue, 1.25)); P.pop(); }   // the glazed doors, open
  // inside: mounts in two rows, pictures at the sides, a long bench, a stand with the record book, lamps on the tie beams
  const zw = -a + 0.15, S = [[0, 2.24, 2.3], [-2.3, 2.2, 1.75], [2.3, 2.2, 1.75], [-2.75, 1.32, 1.12], [-1.38, 1.32, 1.12], [0, 1.32, 1.12], [1.38, 1.32, 1.12], [2.75, 1.32, 1.12]]; for (const [i, [x, yy, L]] of S.entries()) trophyFish(K, f, x, yy, zw, mounts[i] ? Math.min(L, mounts[i].len) : L * 0.7, mounts[i], i + 2);
  P.box(0, 0.8, zw - 0.02, W - 0.3, 0.09, 0.07, WOOD_D, { skip: '-z' }); P.box(0, 0.24, zw - 0.02, W - 0.3, 0.2, 0.05, WOOD_D, { skip: '-z' });
  for (const s of [-1, 1]) { P.push(s * (W / 2 - 0.15), 0, 0, -s * Math.PI / 2); const U = (u) => u * s; trophyPicture(P, U(-1.32), 1.95, 0.02, 0.62, 0.46, 1 + s); trophyPicture(P, U(-1.32), 1.35, 0.02, 0.5, 0.4, 4 + s); trophyPicture(P, U(1.32), 1.72, 0.02, 0.5, 0.66, 7 + s); P.pop(); }
  P.box(0, fl + 0.45, -0.1, 3.0, 0.08, 0.44, mulc(WOOD, 1.15)); for (const x of [-1.25, 0, 1.25]) { P.box(x, fl + 0.21, -0.1, 0.09, 0.42, 0.36, WOOD_D, { skip: '-y' }); } P.box(0, fl + 0.16, -0.1, 2.5, 0.06, 0.08, WOOD_D);
  P.lathe(2.95, fl, 0.72, [[0.24, 0], [0.07, 0.07], [0.06, 0.95], [0.12, 1.0]], 6, WOOD_D); P.box(2.95, fl + 1.06, 0.72, 0.56, 0.05, 0.42, WOOD, { rx: 0.35 }); for (const s of [-1, 1]) P.box(2.95 + s * 0.12, fl + 1.105, 0.72, 0.225, 0.03, 0.3, HC.canvas, { rx: 0.35, rz: s * 0.05 });
  P.push(-2.95, fl, 0.7); Kit.prop.barrel(P, 4, 0.7); P.pop(); for (let i = 0; i < 4; i++) spar(P, [-2.95 + (i - 1.5) * 0.06, fl + 0.6, 0.7], [-2.95 + (i - 1.5) * 0.17, 2.2 + 0.1 * (i % 2), 0.7 + (i % 2) * 0.12], 0.035, [WOOD_L, HC.red, WOOD_L, HC.blue][i]);
  for (const x of [-ow, ow]) { P.box(x, y + 0.02, 0, 0.14, 0.18, 2 * a - 0.2, WOOD); P.beam([x, y + 0.1, 0], [x, y1 - 0.12, 0], 0.12, WOOD); } for (const x of [-ow, 0, ow]) { if (!x) P.box(0, y + 0.02, 0, 0.14, 0.18, 2 * a - 0.2, WOOD); houseLamp(K, x, 2.62, 0.1, 1, 0.02); houseHalo(K, f, x, 2.78, 0.1, 0.45, 0.6); }
  houseSpill(K, -2.9, 2.9, -a + 0.35, 2.2, () => fl, 0.6); houseSpill(K, -1.5, 1.5, a, 1.0, () => fl, 0.7); houseSpill(K, -1.3, 1.3, pz + 0.25, 1.6, gy, 0.9); for (const s of [-1, 1]) houseSpill(K, s * 2.62 - 0.5, s * 2.62 + 0.5, a + 0.35, 1.4, gy, 0.8);
  houseFlags(K, f, 0, pz + 0.25, 4.6, seed, 1.5); for (const s of [-1, 1]) { houseBed(K, f, s * 2.15, a + 0.4, s * 3.4, a + 0.4, seed + s, 0.22); houseBed(K, f, s * (W / 2 + 0.4), -1.5, s * (W / 2 + 0.4), 1.5, seed + s + 2, 0.27); }
  return { walk: [{ x0: -W / 2, x1: W / 2, z0: -a, z1: a, y: fl }, { x0: -ow - 0.2, x1: ow + 0.2, z0: a, z1: pz + 0.13, y: fl }],
    boxes: [{ x: 0, z: -a, hw: W / 2 + 0.1, hd: 0.2 }, { x: -W / 2, z: 0, hw: 0.16, hd: a + 0.1 }, { x: W / 2, z: 0, hw: 0.16, hd: a + 0.1 }, { x: -(W / 2 + ow) / 2, z: a, hw: (W / 2 - ow) / 2 + 0.1, hd: 0.16 }, { x: (W / 2 + ow) / 2, z: a, hw: (W / 2 - ow) / 2 + 0.1, hd: 0.16 }, { x: 0, z: -0.1, hw: 1.5, hd: 0.22 }],
    obstacles: [[-ow, pz, 0.24], [ow, pz, 0.24], [2.95, 0.72, 0.3], [-2.95, 0.7, 0.3], ...[-1, 1].flatMap((s) => [0.25, 0.6].map((k) => [s * (ow - 0.1 + k * 0.87), a - 0.12 - k * 0.5, 0.16]))], spots: { wall: [0, fl, -0.95], door: [0, 0, pz + 0.7] }, top: f.y + y1 + 0.4 };
}
/** A round window in a gable, lit at night. */
function trophyRound(K, x, y, z, r, trim) {
  const { P } = K, n = 10, p = (k, q, d = 0) => [x + Math.cos(k / n * Math.PI * 2) * q, y + Math.sin(k / n * Math.PI * 2) * q, z + d];
  for (let k = 0; k < n; k++) { P.quad(p(k, r + 0.09, 0.0), p(k + 1, r + 0.09, 0.0), p(k + 1, r + 0.07, 0.07), p(k, r + 0.07, 0.07), mulc(trim, 0.7)); P.quad(p(k, r + 0.07, 0.07), p(k + 1, r + 0.07, 0.07), p(k + 1, r - 0.02, 0.07), p(k, r - 0.02, 0.07), trim); }
  K.G.push(0, 0, 0); K.G.m.copy(P.m); K.G.tag = 1; for (let k = 0; k < n; k += 2) { const g = mulc(PAL.glassOff, 1.1); K.G.gquad([x, y, z + 0.045], p(k, r, 0.045), p(k + 1, r, 0.045), p(k + 2, r, 0.045), g, g, g, g, PAL.glassOn, PAL.glassOnD, PAL.glassOnD, PAL.glassOnD); } K.G.pop();
  P.box(x, y, z + 0.06, 2 * r, 0.04, 0.02, trim, { skip: '-z' }); P.box(x, y, z + 0.06, 0.04, 2 * r, 0.02, trim, { skip: '-z' });
}
/** A framed drawing or photograph: a boat, a fish or a headland in a few strokes. */
function trophyPicture(P, x, y, z, w, h, k) {
  const sepia = k % 2, paper = sepia ? lin('#d8c49a') : lin('#f2ecd8'), ink = sepia ? lin('#6a4a30') : lin('#3f6f86'), q = (u0, v0, u1, v1, u2, v2, u3, v3, c, d) => P.quad([x + u0 * w, y + v0 * h, z + d], [x + u1 * w, y + v1 * h, z + d], [x + u2 * w, y + v2 * h, z + d], [x + u3 * w, y + v3 * h, z + d], c);
  P.box(x, y, z, w + 0.1, h + 0.1, 0.05, k % 3 ? WOOD_D : PAL.brass, { skip: '-z' }); q(-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5, paper, 0.03); q(-0.42, -0.4, 0.42, -0.4, 0.42, -0.12, -0.42, -0.16, mixc(ink, paper, 0.35), 0.034);
  if (k % 3 === 0) { q(-0.3, 0.02, 0.0, -0.12, 0.2, 0.02, 0.0, 0.16, ink, 0.038); q(0.17, 0.02, 0.32, -0.12, 0.28, 0.02, 0.32, 0.16, ink, 0.038); } else if (k % 3 === 1) { q(-0.25, -0.12, 0.22, -0.12, 0.3, 0.0, -0.3, 0.0, ink, 0.038); q(-0.02, 0.02, 0.24, 0.04, 0.0, 0.42, -0.02, 0.42, ink, 0.038); q(-0.2, 0.04, -0.05, 0.02, -0.05, 0.36, -0.06, 0.36, mixc(ink, paper, 0.3), 0.038); } else { q(-0.42, -0.14, 0.1, -0.12, -0.1, 0.22, -0.3, 0.12, ink, 0.038); q(0.16, 0.2, 0.28, 0.2, 0.28, 0.32, 0.16, 0.32, mixc(ink, paper, 0.4), 0.038); }
}
/**
 * What the people of the quests gave you, where it belongs (quests.js keepsakes; extra.keep: a string of their letters, KEEPSAKES): f the flounder
 * print, p and c the pelican and cuckoo plates, b the burgee, n the net needle. A picture is w wide on the face frame at (x, y, z).
 */
export const KEEPSAKES = { b: 'A release-class burgee', n: 'A net needle', f: 'An aquarium print', p: 'A pelican plate', c: 'A cuckoo plate' };
function keepsakePlate(P, x, y, z, w, k) {
  const h = w * 0.78, paper = lin('#efe6cc'), ink = lin(k === 'f' ? '#7a6440' : k === 'p' ? '#6f6a62' : '#5f6d78'), pale = mixc(ink, paper, 0.55); P.push(x, y, z);
  P.box(0, 0, 0, w + 0.1, h + 0.1, 0.05, WOOD_D, { skip: '-z' }); P.quad([-w / 2, -h / 2, 0.03], [w / 2, -h / 2, 0.03], [w / 2, h / 2, 0.03], [-w / 2, h / 2, 0.03], paper);
  const fan = (c, pts, col, d = 0.036) => { for (let i = 0; i + 1 < pts.length; i++) P.tri([c[0] * w, c[1] * h, d], [pts[i][0] * w, pts[i][1] * h, d], [pts[i + 1][0] * w, pts[i + 1][1] * h, d], col); }, oval = (cx, cy, rx, ry, col, d, n = 10) => fan([cx, cy], Array.from({ length: n + 1 }, (q, i) => [cx + Math.cos(i / n * 6.2832) * rx, cy + Math.sin(i / n * 6.2832) * ry]), col, d);
  if (k === 'f') { oval(0.03, 0.02, 0.33, 0.33, pale, 0.034, 12); oval(0.04, 0.02, 0.27, 0.2, ink, 0.037, 12); fan([-0.2, 0.02], [[-0.42, 0.2], [-0.38, 0.02], [-0.42, -0.16]], ink, 0.037); for (const [u, v] of [[0.23, 0.1], [0.24, -0.02]]) oval(u, v, 0.022, 0.03, paper, 0.04, 6); for (const [u, v] of [[-0.02, 0.1], [0.08, -0.06], [-0.1, -0.03], [0.05, 0.08]]) oval(u, v, 0.03, 0.035, pale, 0.04, 6); }   // both eyes on one side
  else if (k === 'p') { oval(-0.06, -0.08, 0.24, 0.17, ink, 0.036); fan([0.08, 0.02], [[0.13, -0.06], [0.2, 0.22], [0.13, 0.26], [0.02, 0.04]], pale, 0.037); oval(0.17, 0.26, 0.055, 0.065, paper.map((v) => v * 0.8), 0.038, 7); fan([0.2, 0.28], [[0.21, 0.22], [0.36, -0.02], [0.21, 0.29]], lin('#c98a3e'), 0.039); for (const u of [-0.1, 0]) P.quad([(u - 0.012) * w, -0.38 * h, 0.036], [(u + 0.012) * w, -0.38 * h, 0.036], [(u + 0.012) * w, -0.22 * h, 0.036], [(u - 0.012) * w, -0.22 * h, 0.036], ink); }
  else { fan([-0.05, 0.02], [[0.2, 0.02], [0.1, 0.18], [-0.1, 0.1], [-0.42, -0.22], [-0.36, -0.28], [-0.02, -0.12], [0.2, 0.02]], ink, 0.036); oval(0.17, 0.12, 0.085, 0.1, ink, 0.037, 8); oval(0.02, 0.0, 0.13, 0.07, lin('#d9b98a'), 0.038, 8); fan([0.22, 0.14], [[0.24, 0.08], [0.35, 0.05], [0.24, 0.16]], lin('#c9a24a'), 0.039); P.quad([-0.44 * w, -0.34 * h, 0.035], [0.4 * w, -0.2 * h, 0.035], [0.4 * w, -0.16 * h, 0.035], [-0.44 * w, -0.3 * h, 0.035], pale); }
  P.pop();
}
/** The print on its own stand by the aquarium: two posts, the picture under a little shingled hood, seen from both sides. */
function keepsakeStand(K, f, x, z, ry) {
  const P = K.P, g = K.H(...toWorld(f, x, z)) - f.y; P.push(x, 0, z, ry); for (const s of [-1, 1]) P.box(s * 0.5, (1.95 + g) / 2 - 0.1, 0, 0.08, 1.95 - g + 0.2, 0.08, WOOD_D, { skip: '-y' });
  keepsakePlate(P, 0, 1.4, 0.03, 0.84, 'f'); P.box(0, 1.4, -0.02, 0.94, 0.76, 0.03, WOOD, { skip: '+z' }); for (const s of [-1, 1]) P.quad(...(s > 0 ? [[-0.66, 1.9, 0.26], [0.66, 1.9, 0.26], [0.66, 2.1, 0], [-0.66, 2.1, 0]] : [[0.66, 1.9, -0.26], [-0.66, 1.9, -0.26], [-0.66, 2.1, 0], [0.66, 2.1, 0]]), mulc(WOOD_L, s > 0 ? 0.9 : 0.75)); P.pop();
}
/**
 * The lookout: a lashed log platform (1), the same with half walls and a thatched cap (2), and the watch tower (3): twice as high, a boarded
 * store at its foot, a gallery all round a glazed watch room, an oil lamp on the roof and signal flags on a mast. The legs lean in as they rise.
 */
function lookoutTower(K, f, lv) {
  const { P } = K, seed = 101 + lv, gy = houseGround(K, f), T = lv === 3; frames(K, f.x, f.y, f.z, f.ry);
  const H = T ? 8.0 : 4.7, b0 = T ? 1.75 : 1.55, b1 = T ? 1.12 : 1.25, dk = T ? 2.0 : 1.72, col = T ? lin('#7a5f48') : HC.grey, colD = T ? lin('#5c4636') : HC.greyD, at = (y) => b0 + (b1 - b0) * y / H, S = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  // legs on footing stones, rings and braces, lashed or bolted at the joints
  for (const [i, [sx, sz]] of S.entries()) {
    const g = gy(sx * b0, sz * b0); P.lathe(sx * b0, g - 0.25, sz * b0, [[0.34, 0], [0.32, 0.34], [0.2, 0.42], [0, 0.42]], 7, mulc(PAL.stone, 0.85 + 0.2 * hash(i, seed)));
    houseLog(P, [sx * at(g), g + 0.1, sz * at(g)], [sx * b1, H - 0.1, sz * b1], T ? 0.17 : 0.14, T ? 0.13 : 0.11, mulc(col, 0.9 + 0.2 * hash(i, seed, 2)), 7);
  }
  const tiers = T ? [2.7, 5.0, 7.3] : [2.15, 4.2], joint = (x, y, z) => (T ? P.box(x, y, z, 0.2, 0.2, 0.2, PAL.iron) : houseLash(P, x, y, z, 0.14, 0.2));
  const side = (i, y, t) => { const A = S[i], B = S[(i + 1) % 4], q = at(y) + 0.09, m = t; return [(A[0] + (B[0] - A[0]) * m) * q, y, (A[1] + (B[1] - A[1]) * m) * q]; };
  for (const [k, y] of tiers.entries()) for (let i = 0; i < 4; i++) {
    houseLog(P, side(i, y, -0.06), side(i, y, 1.06), 0.075, 0.07, colD, 5, false); joint(S[i][0] * (at(y) + 0.02), y, S[i][1] * (at(y) + 0.02));
    if (k + 1 < tiers.length) { const y1 = tiers[k + 1]; spar(P, side(i, y + 0.1, 0.03), side(i, y1 - 0.1, 0.97), 0.07, col, 0.11); const A = side(i, y + 0.1, 0.97), B = side(i, y1 - 0.1, 0.03), o = [[0, -0.06], [0.06, 0], [0, 0.06], [-0.06, 0]][i]; spar(P, [A[0] + o[0], A[1], A[2] + o[1]], [B[0] + o[0], B[1], B[2] + o[1]], 0.07, mulc(col, 0.85), 0.11); }
    if (!T && !k) for (const s of [0, 1]) spar(P, side(i, y - 0.85, s ? 0.99 : 0.01), side(i, y - 0.05, s ? 0.72 : 0.28), 0.08, col);   // knee braces, clear of your head
  }
  // the deck on its joists, struts out to its edge
  for (const z of [-b1, 0, b1]) P.box(0, H - 0.17, z, dk * 2, 0.16, 0.13, colD); for (const x of [-b1, b1]) P.box(x, H - 0.31, 0, 0.13, 0.14, dk * 2 - 0.1, colD);
  houseDeck(P, -dk, dk, -dk, dk, H, T ? WOOD_L : HC.greyL, seed); P.quad([dk, H - 0.1, -dk], [-dk, H - 0.1, -dk], [-dk, H, -dk], [dk, H, -dk], mulc(HC.greyL, 0.7));
  for (let i = 0; i < 4; i++) for (const s of T ? [0, 0.5, 1] : [0, 1]) { const a = side(i, H - 1.0, s), n = [[0, -1], [1, 0], [0, 1], [-1, 0]][i], k = dk - 0.1 - at(H - 1); if (T || s === 0) spar(P, a, [a[0] + n[0] * k, H - 0.12, a[2] + n[1] * k], 0.08, col); }
  // rail all round, a gap at the ladder's head
  const lx = T ? -0.85 : 0, gap = 0.42, r = dk - 0.08, RH = 1.0, rails = [[[-r, -r], [r, -r]], [[r, -r], [r, r]], [[r, r], [lx + gap, r]], [[lx - gap, r], [-r, r]], [[-r, r], [-r, -r]]];
  for (const [i, [a, b]] of rails.entries()) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.15));
    for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (k === n && i !== 2 && i !== 3) continue; if (T) P.box(x, H + RH / 2, z, 0.09, RH, 0.09, col, { skip: '-y' }); else houseLog(P, [x, H - 0.2, z], [x, H + RH + 0.08, z], 0.055, 0.045, HC.greyL, 5); }
    if (T) { spar(P, [a[0], H + RH, a[1]], [b[0], H + RH, b[1]], 0.12, lin('#8a6a4c'), 0.07); spar(P, [a[0], H + 0.12, a[1]], [b[0], H + 0.12, b[1]], 0.06, colD); for (let k = 0; k < n; k++) { const q = (t, y) => [a[0] + (b[0] - a[0]) * (k + t) / n, H + y, a[1] + (b[1] - a[1]) * (k + t) / n]; spar(P, q(0.05, 0.16), q(0.95, RH - 0.06), 0.045, colD); spar(P, q(0.95, 0.16), q(0.05, RH - 0.06), 0.045, colD); } }
    else { houseLog(P, [a[0], H + RH, a[1]], [b[0], H + RH + 0.02, b[1]], 0.055, 0.045, HC.grey, 5); if (lv === 1) for (let k = 0; k < n; k++) { const p = (t) => [a[0] + (b[0] - a[0]) * (k + t) / n, H + 0.55 - 0.09 * Math.sin(Math.PI * t), a[1] + (b[1] - a[1]) * (k + t) / n]; spar(P, p(0), p(0.5), 0.03, PAL.rope); spar(P, p(0.5), p(1), 0.03, PAL.rope); } }
  }
  // the ladder: it leans on the deck's edge and stands a metre proud of it
  const zf = T ? dk + 0.42 : dk + 1.05, zt = dk + 0.1, g = gy(lx, zf) - 0.05, LT = H + 0.95, lz = (y) => zf + (zt - zf) * (y - g) / (LT - g);
  for (const s of [-0.26, 0.26]) P.beam([lx + s, g, zf], [lx + s, LT, zt], 0.08, T ? lin('#8a6a4c') : HC.greyL); for (let y = g + 0.35; y < H + 0.1; y += 0.36) P.box(lx, y, lz(y), 0.5, 0.05, 0.06, T ? col : HC.grey, { skip: '-x+x' });
  if (T) for (const y of [2.7, 5.0]) for (const s of [-0.26, 0.26]) spar(P, [lx + s, y, lz(y)], [lx + s, y, at(y) + 0.05], 0.04, PAL.iron);
  const out = { boxes: [], obstacles: S.map(([a, b]) => [a * b0, b * b0, T ? 0.22 : 0.18]), spots: { top: [0, H, 0], ladder: [lx, 0, zf + 0.75], door: [T ? 0.45 : 0, 0, zf + 0.75] }, top: f.y + H }; out.obstacles.push([lx - 0.14, zf - 0.05, 0.2], [lx + 0.14, zf - 0.05, 0.2]);
  if (!T) {
    // a hoist arm with a bucket for the watch's supper, and what gathers under a platform
    houseLog(P, [0.4, H + 0.85, -0.9], [dk + 0.85, H + 1.35, -0.9], 0.06, 0.05, HC.greyL, 5); P.beam([dk - 0.06, H + 1.0, -0.9], [dk - 0.06, H - 0.05, -0.9], 0.08, HC.grey); P.lathe(dk + 0.75, H + 1.13, -0.9, [[0, 0], [0.09, 0.02], [0.09, 0.08], [0, 0.1]], 6, PAL.iron); spar(P, [dk + 0.78, H + 1.15, -0.9], [dk + 0.78, 2.5, -0.9], 0.025, PAL.rope); for (const s of [-1, 1]) spar(P, [dk + 0.78, 2.52, -0.9], [dk + 0.78 + s * 0.18, 2.24, -0.9], 0.022, PAL.iron);
    P.lathe(dk + 0.78, 1.98, -0.9, [[0.13, 0], [0.19, 0.3], [0, 0.26]], 7, mulc(WOOD, 1.05)); P.lathe(dk + 0.78, 2.12, -0.9, [[0.165, 0], [0.18, 0.04]], 7, PAL.iron);
    P.push(-0.75, gy(-0.75, -0.8), -0.85, 0.25); Kit.prop.crate(P, 0.85, 4); P.pop(); P.push(-0.05, gy(0, -0.95), -1.0, 0); Kit.prop.barrel(P, 6, 0.85); P.pop(); P.push(0.75, gy(0.7, -0.8), -0.85, 0); Kit.prop.coil(P, 3); P.pop();
    out.boxes.push({ x: -0.75, z: -0.85, hw: 0.36, hd: 0.36 }); out.obstacles.push([-0.05, -1.0, 0.33]);
    lookoutGlass(P, 0.95, H, 0.75, 0.75); P.lathe(-0.2, H, -0.95, [[0.2, 0], [0.17, 0.42], [0.2, 0.46], [0, 0.46]], 7, WOOD);
    if (lv === 1) {   // canvas laced to the weather side, a lamp on a corner, a pennant
      for (const [a, b] of [[[-r, r], [-r, -r]], [[-r, -r], [0.55, -r]]]) for (let k = 0; k < 4; k++) { const p = (t, y) => [a[0] + (b[0] - a[0]) * t, H + y, a[1] + (b[1] - a[1]) * t]; P.quad(p(k / 4, 0.1 + 0.05 * (k % 2)), p((k + 1) / 4, 0.1 + 0.05 * ((k + 1) % 2)), p((k + 1) / 4, 0.94), p(k / 4, 0.94), mulc(HC.canvas, 0.9 + 0.1 * (k % 2))); }
      houseLog(P, [r, H - 0.2, r], [r, H + 2.1, r], 0.055, 0.045, HC.greyL, 5); houseLamp(K, r - 0.36, H + 1.35, r, 1, 0.02); spar(P, [r, H + 1.78, r], [r - 0.44, H + 1.78, r], 0.05, HC.greyL); houseHalo(K, f, r - 0.36, H + 1.5, r, 0.55, 0.7);
      houseLog(P, [-r, H - 0.2, -r], [-r, H + 3.0, -r], 0.055, 0.035, HC.greyL, 5); lookoutFlag(P, [-r, H + 2.95, -r], 0.95, 0.42, [HC.red], 0.6);
    } else {   // half walls of boards, corner posts, a thatched cap, a bench, a bell and the lamp
      const tone = (u, i) => mixc(HC.greyL, lin('#94714e'), 0.15 + 0.6 * hash(i, seed));
      for (const [x, z, ry, W] of [[0, -r, Math.PI, 2 * r], [-r, 0, -Math.PI / 2, 2 * r], [r, 0, Math.PI / 2, 2 * r], [(gap + r) / 2, r, 0, r - gap], [-(gap + r) / 2, r, 0, r - gap]]) { P.push(x, 0, z, ry); houseBoards(P, W, H - 0.12, () => H + 0.86, [], tone, { seed: seed + x, bw: 0.3 }); P.pop(); }
      const ph = H + 2.25; for (const [sx, sz] of S) { houseLog(P, [sx * r, H - 0.25, sz * r], [sx * r, ph, sz * r], 0.085, 0.07, HC.greyL, 6); houseLash(P, sx * r, ph - 0.16, sz * r, 0.085, 0.18); } for (let i = 0; i < 4; i++) { const A = S[i], B = S[(i + 1) % 4]; houseLog(P, [A[0] * r * 1.12, ph - 0.03, A[1] * r * 1.12], [B[0] * r * 1.12, ph - 0.03, B[1] * r * 1.12], 0.07, 0.065, HC.grey, 5); for (const [p, q] of [[A, B], [B, A]]) P.beam([p[0] * r, ph - 0.6, p[1] * r], [p[0] * r + (q[0] - p[0]) * r * 0.28, ph - 0.06, p[1] * r + (q[1] - p[1]) * r * 0.28], 0.06, HC.greyL); }
      const e = r + 0.55, ey = ph - 0.3, ay = ph + 1.75, straw = (u, t, k, j) => mixc(mixc(mulc(HC.thatch, 0.82 + 0.34 * hash(k, j, seed)), HC.thatchD, 0.4 * hash(k, j, 9)), HC.grey, 0.25 * hash(k, j, 2));
      for (let i = 0; i < 4; i++) { const A = S[(i + 1) % 4], B = S[i]; houseCourses(P, [A[0] * e, ey, A[1] * e], [B[0] * e, ey, B[1] * e], [0, ay, 0], [0, ay, 0], { n: 5, cols: 7, col: straw, lip: 0.12, rag: 0.5, zig: true, seed: i }); P.beam([A[0] * (e + 0.02), ey + 0.02, A[1] * (e + 0.02)], [0, ay + 0.04, 0], 0.13, HC.thatchD, 0.1); }
      P.lathe(0, ay - 0.35, 0, [[0.36, 0], [0.26, 0.3], [0.13, 0.42], [0.17, 0.52], [0, 0.8]], 7, HC.thatchD); houseLash(P, 0, ay + 0.06, 0, 0.13, 0.12); houseLog(P, [0, ay + 0.3, 0], [0, ay + 1.25, 0], 0.04, 0.025, HC.greyL, 5); lookoutFlag(P, [0, ay + 1.22, 0], 0.85, 0.36, [HC.oil], 0.6);
      P.push(-0.55, H, -r + 0.3); Kit.prop.bench(P, 1.6, 4); P.pop(); houseLamp(K, 0, H + 1.55, 0, 1.15, 0.9); houseHalo(K, f, 0, H + 1.72, 0, 0.7, 0.7); houseSpill(K, -0.7, 0.7, -0.6, 1.6, () => H, 0.6);
      spar(P, [-r + 0.02, ph - 0.36, r + 0.02], [-r + 0.02, ph - 0.36, r + 0.42], 0.05, PAL.iron); P.lathe(-r + 0.02, ph - 0.8, r + 0.34, [[0.17, 0], [0.13, 0.08], [0.1, 0.24], [0.04, 0.32], [0, 0.44]], 8, PAL.brass); spar(P, [-r + 0.02, ph - 0.5, r + 0.34], [-r + 0.02, ph - 1.15, r + 0.34], 0.02, PAL.rope);
    }
    return out;
  }
  // step 3: the boarded store between the legs, on a stone foot
  const w0 = b0 - 0.06, w1 = at(2.7) - 0.02, tone = (u, i) => mulc(lin('#7d6047'), 0.78 + 0.4 * hash(i, seed)), dr = { u0: 0.0, u1: 0.9, v0: 0.06, v1: 2.0, dp: 0.12, door: true }, wq = { u0: -0.4, u1: 0.4, v0: 1.15, v1: 1.95, dp: 0.12 };
  houseFoot(K, f, -b0, b0, -b0, b0, 0.34, seed, { bw: 0.7, skip: 'f' }); for (const [a, b] of [[-b0, -0.1], [1.0, b0]]) { P.push((a + b) / 2, 0, b0); Kit.blocksFace(P, b - a, -0.3, 0.34, (u, v) => mulc(PAL.stone, 0.75 + 0.35 * hash(Math.round(u * 5), Math.round(v * 9), seed)), 0.26, 0.7, seed); P.pop(); }
  const lean = Math.atan2(w0 - w1, 2.7);
  for (let i = 0; i < 4; i++) { const [x, z, ry] = [[0, w0, 0], [w0, 0, Math.PI / 2], [0, -w0, Math.PI], [-w0, 0, -Math.PI / 2]][i], ops = i === 0 ? [dr] : i === 2 ? [] : [wq]; pushAll(K, x, 0, z, ry); pushAll(K, 0, 0, 0, 0, -lean); houseBoards(P, w0 * 2 - 0.08, 0.2, () => 2.72, ops, tone, { seed: seed + i, bw: 0.3 }); for (const q of ops) { houseReveal(P, q, lin('#7d6047')); if (q.door) houseDoor(K, q, HC.blue, { trim: lin('#a98660') }); else houseWindow(K, q, { trim: lin('#a98660'), bars: [2, 2] }); } popAll(K); popAll(K); }
  houseLamp(K, 1.24, 1.62, w0 + 0.12, 0.95); P.box(1.24, 1.6, w0 + 0.05, 0.05, 0.05, 0.26, PAL.iron); houseHalo(K, f, 1.24, 1.78, w0 + 0.14, 0.5, 0.7); houseSpill(K, 0, 0.9, w0 + 0.3, 1.8, gy, 0.7);
  { const q = w1 + 0.14, e = 2.76; for (let i = 0; i < 4; i++) { const A = S[(i + 1) % 4], B = S[i], n = 0.42; houseCourses(P, [A[0] * (q + n), e - 0.1, A[1] * (q + n)], [B[0] * (q + n), e - 0.1, B[1] * (q + n)], [B[0] * (q - 0.24), e + 0.26, B[1] * (q - 0.24)], [A[0] * (q - 0.24), e + 0.26, A[1] * (q - 0.24)], { n: 2, cols: 6, col: houseTone(lin('#6b5a4c'), seed + i, 0.35, 0.3), seed: i }); } const k = q - 0.2; P.quad([-k, e + 0.24, k], [k, e + 0.24, k], [k, e + 0.24, -k], [-k, e + 0.24, -k], lin('#5c4e42')); }   // a skirt roof sheds the rain off the store
  // the watch room: glass on every side, half boarded; a hip roof with the great lamp on top
  const c = 1.08, y0 = H + 0.02, yh = H + 2.15, pane = (x, w) => ({ u0: x - w / 2, u1: x + w / 2, v0: H + 0.95, v1: H + 1.95, dp: 0.1 }), trim = PAL.trim, clap = lin('#d8d3c2'), wd = { u0: -0.42, u1: 0.42, v0: H + 0.04, v1: H + 1.95, dp: 0.1, door: true };
  for (let i = 0; i < 4; i++) { const [x, z, ry] = [[0, c, 0], [c, 0, Math.PI / 2], [0, -c, Math.PI], [-c, 0, -Math.PI / 2]][i], ops = i === 0 ? [wd] : [pane(-0.5, 0.86), pane(0.5, 0.86)]; pushAll(K, x, 0, z, ry); houseClap(P, y0, yh, () => c, ops, clap, seed + i, { noGrime: true, h: 0.3 }); for (const q of ops) { houseReveal(P, q, clap); if (q.door) houseDoor(K, q, HC.blue, { trim, pane: true, step: WOOD_L }); else houseWindow(K, q, { trim, bars: [2, 2] }); } popAll(K); }
  for (const [sx, sz] of S) P.box(sx * c, (y0 + yh) / 2, sz * c, 0.13, yh - y0, 0.13, trim, { skip: '-y+y' });
  const e = c + 0.62, ey = yh - 0.12, ay = yh + 0.86, q = 0.42, rt = houseTone(lin('#9a4e38'), seed, 0.12, 0.26);
  for (let i = 0; i < 4; i++) { const A = S[(i + 1) % 4], B = S[i], p = (V, k, y) => [V[0] * k, y, V[1] * k]; houseCourses(P, p(A, e, ey), p(B, e, ey), p(B, q, ay), p(A, q, ay), { n: 4, cols: 5, col: rt, seed: i }); P.beam(p(A, e + 0.01, ey + 0.03), p(A, q, ay + 0.03), 0.13, mulc(lin('#9a4e38'), 0.75), 0.08); const n = [[0, -1], [1, 0], [0, 1], [-1, 0]][i]; P.box(n[0] * e, ey - 0.05, n[1] * e, n[0] ? 0.05 : 2 * e, 0.13, n[0] ? 2 * e : 0.05, trim); P.quad(p(A, e, ey - 0.06), p(B, e, ey - 0.06), p(B, c, yh - 0.02), p(A, c, yh - 0.02), mulc(trim, 0.6)); }
  P.box(0, ay + 0.03, 0, 1.0, 0.12, 1.0, trim); const lh = 0.62, lw = 0.3;   // the oil lamp in its glass house
  K.G.tag = 1; const off = mulc(PAL.glassOff, 1.2), hot = [1, 0.95, 0.75], warm = [1, 0.8, 0.45]; for (let i = 0; i < 4; i++) { K.G.push(0, ay + 0.1, 0, i * Math.PI / 2); K.G.gquad([-lw, 0, lw], [lw, 0, lw], [lw, lh, lw], [-lw, lh, lw], off, off, mulc(off, 0.8), mulc(off, 0.8), hot, hot, warm, warm); K.G.pop(); P.box(S[i][0] * lw, ay + 0.1 + lh / 2, S[i][1] * lw, 0.055, lh, 0.055, PAL.brass, { skip: '-y+y' }); }
  P.lathe(0, ay + 0.1 + lh, 0, [[0.52, 0], [0.5, 0.06], [0.2, 0.34], [0.1, 0.42], [0.12, 0.5], [0, 0.6]], 8, lin('#3d6a62')); P.lathe(0, ay + 0.66 + lh, 0, [[0.03, 0], [0.02, 0.4], [0, 0.5]], 5, PAL.brass); houseHalo(K, f, 0, ay + 0.42, 0, 1.7, 0.95);
  // the mast on the back corner of the gallery: a yard, and two hoists of signal flags down to the rail
  const mx = dk + 0.12, mz = -dk - 0.12, mt = H + 6.0; houseLog(P, [mx, H - 1.3, mz], [mx, mt, mz], 0.085, 0.045, lin('#b08a62'), 6); for (const y of [H - 0.1, H + 0.95]) P.box(mx - 0.06, y, mz + 0.06, 0.26, 0.09, 0.26, PAL.iron); P.beam([mx, H - 1.2, mz], [b1, H - 1.2, -b1], 0.08, col); P.lathe(mx, mt, mz, [[0, 0], [0.09, 0.07], [0, 0.16]], 6, PAL.brass);
  const ya = H + 4.7, d = 0.72; houseLog(P, [mx - d, ya, mz - d], [mx + d, ya, mz + d], 0.045, 0.045, lin('#b08a62'), 5);
  const FL = [HC.red, HC.oil, HC.flag, HC.white, lin('#3f7a4a')], line = (a, b, s0) => { spar(P, a, b, 0.018, PAL.rope); for (let k = 0; k < 6; k++) { const t0 = 0.08 + k * 0.145, t1 = t0 + 0.115, p = houseLerp(a, b, t0), r2 = houseLerp(a, b, t1), sag = 0.42, m = houseLerp(p, r2, 0.5), cl = FL[(k + s0) % 5], c2 = FL[(k * 2 + s0 + 3) % 5]; if (k % 3 === 1) P.tri(p, [m[0], m[1] - sag * 1.15, m[2]], r2, cl); else { const pd = [p[0], p[1] - sag, p[2]], rd = [r2[0], r2[1] - sag, r2[2]]; P.quad(pd, houseLerp(pd, rd, 0.5), m, p, cl); P.quad(houseLerp(pd, rd, 0.5), rd, r2, m, k % 3 ? c2 : cl); } } };
  line([mx - d, ya, mz - d], [-r, H + RH, -r], 0); line([mx + d, ya, mz + d], [r, H + RH, r], 2); lookoutFlag(P, [mx, mt - 0.08, mz], 1.35, 0.62, [lin('#2f7f7a'), HC.canvas, lin('#2f7f7a')], 0.6);
  // on the gallery: the glass on its stand, a lamp each side of the door
  lookoutGlass(P, 1.5, H, 1.45, 0.75); for (const s of [-0.68, 0.68]) { houseLamp(K, s, H + 1.42, c + 0.16, 0.9); P.box(s, H + 1.4, c + 0.1, 0.05, 0.05, 0.2, PAL.iron); } houseSpill(K, -0.42, 0.42, c + 0.05, 0.8, () => H, 0.8); { for (const a of [Math.PI / 2, Math.PI, -Math.PI / 2]) { K.Wl.push(0, 0, 0, a); houseSpill(K, -0.8, 0.8, c + 0.03, 0.85, () => H, 0.7); K.Wl.pop(); } }
  P.push(-0.1, gy(0, -2.2), -b0 - 0.42, 0.1); Kit.prop.crate(P, 0.8, 5); P.pop(); P.push(0.75, gy(0.75, -2.2), -b0 - 0.4, 0); Kit.prop.barrel(P, 8, 0.85); P.pop(); houseFlags(K, f, 0.45, b0 + 0.1, 3.7, seed, 0.95);
  out.boxes.push({ x: 0, z: 0, hw: b0 + 0.06, hd: b0 + 0.06 }, { x: 0.3, z: -b0 - 0.42, hw: 0.8, hd: 0.36 }); return out;
}
/** A brass spyglass on a tripod, its foot at y. */
function lookoutGlass(P, x, y, z, ry) { for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.4; spar(P, [x + Math.cos(a) * 0.26, y, z + Math.sin(a) * 0.26], [x, y + 1.15, z], 0.04, WOOD_D); } P.push(x, y + 1.22, z, ry, Math.PI / 2 - 0.12); P.lathe(0, -0.36, 0, [[0, 0], [0.045, 0], [0.045, 0.34], [0.06, 0.36], [0.06, 0.7], [0.075, 0.74], [0, 0.74]], 7, PAL.brass); P.pop(); }
/** A flag blowing from the top of a pole: stripes from top to bottom, a wave along it; it tapers a little. dir: the way it flies. */
function lookoutFlag(P, p, L, h, cols, dir) {
  const n = 4, at = (t, v) => { const w = 0.1 * Math.sin(t * 5) * t, hh = h * (1 - 0.35 * t); return [p[0] + Math.cos(dir) * L * t - Math.sin(dir) * w, p[1] - v * hh - 0.12 * t * t, p[2] + Math.sin(dir) * L * t + Math.cos(dir) * w]; };
  for (let i = 0; i < n; i++) for (let k = 0; k < cols.length; k++) P.quad(at(i / n, (k + 1) / cols.length), at((i + 1) / n, (k + 1) / cols.length), at((i + 1) / n, k / cols.length), at(i / n, k / cols.length), mulc(cols[k], i % 2 ? 1 : 0.86));
}
// ───────────── far versions (also the shadow casters): what a box and a roof can't say ─────────────
const shellBox = (P, x, y0, y1, z, w, d, col) => P.box(x, (y0 + y1) / 2, z, w, y1 - y0, d, col, { skip: '-y' });
/** A post or a brace as one plate (two triangles), set across the diagonal so it shows from the front and from the side. */
const shellBar = (P, a, b, w, col, dx = 0.7, dz = -0.7) => P.quad([a[0] - w * dx, a[1], a[2] - w * dz], [a[0] + w * dx, a[1], a[2] + w * dz], [b[0] + w * dx, b[1], b[2] + w * dz], [b[0] - w * dx, b[1], b[2] - w * dz], col);
/** A plain gable roof for the far view: ridge along x between x0 and x1, half depth a at height y, rising rh to z 0; w: the ends' wall colour. */
function shellRoof(P, x0, x1, a, y, rh, col, w, zf = a) {
  const e = [[x0, y, a], [x1, y, a], [x1, y + rh, 0], [x0, y + rh, 0], [x0, y, -a], [x1, y, -a]], yf = y - (zf - a) * rh / a; P.quad([x0, yf, zf], [x1, yf, zf], e[2], e[3], col); P.quad(e[5], e[4], e[3], e[2], mulc(col, 0.92));
  if (w) { P.tri(e[1], e[5], e[2], w); P.tri(e[4], e[0], e[3], w); }
}
const NOBOX = { w: 0, d: 0, h: 0 };
const houseShell = (l) => (l === 1 ? { w: 4.2, d: 2.55, oz: -0.73, h: 2.44, col: lin('#85776a'), draw: (P) => { shellRoof(P, -2.5, 2.5, 2.0, 2.45, 1.85, HC.thatch, lin('#85776a'), 2.45); for (const x of [-2.1, 0.35, 2.1]) shellBar(P, [x, -0.3, 2.0], [x, 2.25, 2.0], 0.15, HC.grey); } }
  : l === 2 ? { w: 6.0, d: 4.4, h: 2.79, col: tint('wall', '#e6d9ba'), draw: (P) => { shellRoof(P, -3.2, 3.24, 2.2, 2.8, 2.05, tint('roof', '#7a6456'), tint('wall', '#e6d9ba'), 2.6); shellBox(P, -3.36, -0.3, 5.75, -0.1, 0.8, 1.2, PAL.stone); } }
    : { w: 6.0, d: 4.0, ox: -1.0, oz: -0.6, h: 3.33, col: tint('wall', '#cfdcd6'), draw: (P) => {
      const s = tint('roof', '#4f5d68'), c = tint('wall', '#cfdcd6'); P.push(0, 0, -0.6); shellRoof(P, -4.32, 3.4, 2.0, 3.34, 2.2, s, c); P.pop(); P.push(3.45, 0, -0.05, Math.PI / 2); shellRoof(P, -2.6, 2.6, 1.45, 3.34, 2.2, s, c, 1.7); P.pop();
      shellBox(P, 3.45, -0.3, 3.33, -0.05, 2.84, 5.0, c); P.quad([-4.4, 2.96, 3.5], [2, 2.96, 3.5], [2, 3.2, 1.4], [-4.4, 3.2, 1.4], s); shellBox(P, -1.1, -0.3, 0.32, 2.35, 6.2, 1.8, WOOD_L); for (const x of [-4.1, -2.05, 0.15, 1.9]) shellBar(P, [x, 0.3, 3.18], [x, 2.95, 3.18], 0.11, HC.white); shellBox(P, -4.3, -0.3, 6.5, -0.6, 0.75, 1.1, PAL.stone);
    } });
/** A hipped cap on four corners: from half width e at y0 up to q at y1. */
function shellHip(P, e, y0, q, y1, col) { for (let i = 0; i < 4; i++) { P.push(0, 0, 0, i * Math.PI / 2); if (q) P.quad([-e, y0, e], [e, y0, e], [q, y1, q], [-q, y1, q], mulc(col, i % 2 ? 0.92 : 1)); else P.tri([-e, y0, e], [e, y0, e], [0, y1, 0], mulc(col, i % 2 ? 0.92 : 1)); P.pop(); } }
const lookoutShell = (l) => ({ ...NOBOX, draw: (P) => {
  const T = l === 3, H = T ? 8 : 4.7, a = T ? 1.75 : 1.55, b = T ? 1.12 : 1.25, d = T ? 2 : 1.72, c = T ? lin('#7a5f48') : HC.grey, o = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [i, [x, z]] of o.entries()) { const [u, w] = o[(i + 1) % 4], y0 = T ? 2.8 : 2.2, k = a + (b - a) * y0 / H; shellBar(P, [x * a, -0.3, z * a], [x * b, H, z * b], 0.19, c, 0.7, -0.7 * x * z); shellBar(P, [x * k, y0, z * k], [u * b, H - 0.3, w * b], 0.1, c); }
  shellBox(P, 0, H - 0.2, H + 0.05, 0, 2 * d, 2 * d, c);
  if (l === 1) { for (const [x, z, w, e] of [[-d, 0, 0.06, 2 * d], [0, -d, 2 * d, 0.06]]) shellBox(P, x, H, H + 0.95, z, w, e, HC.canvas); }
  if (l === 2) { shellBox(P, 0, H, H + 0.9, 0, 2 * d - 0.1, 2 * d - 0.1, HC.grey); for (const [x, z] of o) shellBar(P, [x * 1.62, H, z * 1.62], [x * 1.62, H + 2.1, z * 1.62], 0.1, HC.greyL); shellHip(P, 2.2, H + 1.95, 0, H + 4.1, HC.thatch); }
  if (T) { shellBox(P, 0, -0.3, 2.8, 0, 3.3, 3.3, lin('#6f563f')); shellBox(P, 0, H, H + 2.15, 0, 2.16, 2.16, lin('#c9cbc2')); shellHip(P, 1.7, H + 2.03, 0.42, H + 3.0, lin('#94503c')); shellBox(P, 0, H + 3.0, H + 3.9, 0, 0.7, 0.7, lin('#3d6a62')); shellBar(P, [d + 0.12, H - 1.3, -d - 0.12], [d + 0.12, H + 6, -d - 0.12], 0.08, lin('#b08a62')); }
} });
const trophyShell = (l) => ({ ...NOBOX, draw: (P) => {
  if (l === 1) { shellBox(P, 0, 0.75, 2.2, -0.25, 3.1, 0.12, HC.grey); for (const x of [-1.55, 1.55]) shellBar(P, [x, -0.3, -0.35], [x, 2.6, -0.35], 0.12, HC.greyL); P.push(0, 0, -0.35); shellRoof(P, -1.88, 1.88, 0.82, 2.4, 0.7, lin('#867861')); P.pop(); return; }
  const g = l === 3, W = g ? 7 : 5.2, a = g ? 1.9 : 1.1, y = g ? 3.1 : 2.85, rh = g ? 1.75 : 1.05, c = g ? lin('#94483a') : lin('#7f5d42');   // open at the front, so you see (and the sun sees) into it
  for (const [x, z, w, d] of [[0, -a + 0.06, W, 0.12], [-W / 2 + 0.06, 0, 0.12, 2 * a], [W / 2 - 0.06, 0, 0.12, 2 * a], ...(g ? [[-2.62, a - 0.06, 1.76, 0.12], [2.62, a - 0.06, 1.76, 0.12]] : [])]) shellBox(P, x, -0.3, y - 0.05, z, w, d, c);
  shellRoof(P, -W / 2 - 0.34, W / 2 + 0.34, a, y, rh, g ? lin('#55616b') : lin('#66574b'), c, a + (g ? 0.4 : 0.62));
  if (g) { const s = lin('#55616b'), t = lin('#efe4c8'); P.quad([-2.2, 2.9, 3.1], [0, 4.62, 3.1], [0, 4.62, 0.2], [-2.2, 2.9, 1.9], s); P.quad([0, 4.62, 3.1], [2.2, 2.9, 3.1], [2.2, 2.9, 1.9], [0, 4.62, 0.2], mulc(s, 0.92)); P.tri([-2, 3, 2.8], [2, 3, 2.8], [0, 4.55, 2.8], t); for (const x of [-1.75, 1.75]) shellBar(P, [x, -0.3, 2.75], [x, 3.05, 2.75], 0.16, t); }
} });

// ───────────── the buildings ─────────────
// Each returns { boxes: local [{ x, z, hw, hd }], spots: local { name: [lx, ly, lz] } }; drawBuilding turns them to world space.
const B = {
  house(K, f, lv) { return [houseHut, houseCottage, houseVeranda][lv - 1](K, f); },
  smokehouse(K, f, lv) {
    const seed = 21; frames(K, f.x, f.y, f.z, f.ry);
    return lv === 1 ? smokeShed(K, f, seed) : lv === 2 ? smokeHouse(K, f, seed) : smokeCuring(K, f, seed);
  },
  workshop(K, f, lv) {
    const seed = 31; frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 1) return shopShelter(K, f, seed);
    return lv === 2 ? shopToolShop(K, f, seed) : shopFitting(K, f, seed);
  },
  boatshed(K, f, lv) {   // on the shore: the slip, later the dock's basin, runs down the local +z axis into the sea
    const seed = 41; frames(K, f.x, f.y, f.z, f.ry);
    return lv === 1 ? boatshedSlip(K, f, seed) : boatshedDock(K, f, lv, seed);
  },
  docks(K, f, lv) {   // a jetty from the root (local origin) along local +z: the deck at y 0 is set by home.js at 1.2 above the sea
    const seed = 51, len = [12, 26, 34][lv - 1], hw = 1.1, sea = -f.y; frames(K, f.x, f.y, f.z, f.ry);
    const gy = (lx, lz) => { const [wx, wz] = toWorld(f, lx, lz); return K.H(wx, wz) - f.y; };
    const walk = [], boxes = [], obstacles = [], berths = [], spots = { root: [0, 0, 0] };
    // integrate.js homeJettySpecs ties lines to these: piles every 3.2 m just outside the deck (tops 0.3 up), bollards, the ring
    const piles = (z0) => { for (let i = 0; i * 3.2 <= len + 1e-6; i++) if (i * 3.2 >= z0) for (const sd of [-1, 1]) obstacles.push([sd * (hw + 0.05), i * 3.2, 0.03]), docksPile(K, f, sd * (hw + 0.05), i * 3.2, lv === 1 ? 0.3 + 0.18 * (hash(i, sd, seed) - 0.3) : 0.3, lv === 1 ? 0.12 : 0.14, seed + i, lv === 1 ? 0.035 : 0.012); };
    const bents = (z0, step) => {   // cross-beams on the piles, and braces between them where the legs are long
      for (let z = z0; z <= len + 1e-6; z += step) {
        K.P.box(0, -0.3, z, 2 * hw + 0.34, 0.2, 0.18, WOOD_D);
        const g = Math.max(gy(0, z), sea - 0.9); if (g < -1.25 && (lv < 3 || Math.round(z / step) % 2)) { K.P.beam([-hw - 0.05, -0.4, z + 0.1], [hw + 0.05, g + 0.25, z + 0.1], 0.09, docksWet(WOOD, seed), 0.13); K.P.beam([hw + 0.05, -0.4, z - 0.1], [-hw - 0.05, g + 0.25, z - 0.1], 0.09, docksWet(WOOD, seed), 0.13); }
      }
    };
    if (lv === 1) {   // rough: driftwood legs, planks of all widths, boulders at the foot of it, one stout post with the ring
      docksPlanks(K, -hw, hw, -1.5, len, 0.33, seed, 1);
      for (const sd of [-1, 1]) for (let z = -1.3; z < len - 0.2; z += 3.2) K.P.beam([sd * 0.85, -0.2, z], [sd * 0.85, -0.2, Math.min(len - 0.1, z + 3.35)], 0.15, mulc(WOOD_D, 0.9 + 0.3 * hash(z, sd)), 0.2);
      piles(0); bents(3.2, 3.2);
      for (const sd of [-1, 1]) docksPile(K, f, sd * (hw + 0.05), len - 0.15, sd > 0 ? 0.5 : 0.28, 0.13, seed + 9, 0.03), obstacles.push([sd * (hw + 0.05), len - 0.15, 0.03]);
      docksRocks(K, f, [[-1.75, -0.7, 0.42], [-1.6, 0.6, 0.55], [-2.2, 1.6, 0.4], [-1.7, 2.7, 0.36], [1.7, -0.4, 0.5], [1.95, 0.9, 0.38], [1.65, 1.9, 0.52], [2.3, 2.6, 0.34], [1.8, 4.0, 0.4], [-1.9, 4.4, 0.3], [-1.5, -1.9, 0.3], [1.55, -1.7, 0.34]], seed);
      obstacles.push([-1.6, 0.6, 0.4], [1.7, -0.4, 0.35], [1.65, 1.9, 0.4]);
      docksRing(K, 0.6, 0.03, len - 0.75, 0.19); prop(K, 'coil', -0.68, len - 0.9, 0, f, 2); prop(K, 'pot', -0.72, 5.3, 0.4, f, 3);
      obstacles.push([-0.72, 5.3, 0.2]);
      ladder(K, 0, len + 0.09, sea - 0.7, 0.28);
      docksLamp(K, f, -1.0, len - 2.4, 1.5); obstacles.push([-1.0, len - 2.4, 0.09]);
      walk.push({ x0: -hw, x1: hw, z0: -1.5, z1: len, y: 0 });
      Object.assign(spots, { end: [0, 0, len - 0.5], steps: [0, 0, len - 0.6], berthZ: [0, 0, len - 5] });
    } else {
      // the stone root: a paved causeway out to where the water starts, the pier proper beyond it
      const rz = 5.6; docksStone(K, f, -hw - 0.12, hw + 0.12, -1.7, rz, gy(0, rz) - 0.5, -0.12, seed, { sides: '+z+x-x' });
      K.P.box(0, -0.06, (rz - 1.7) / 2, 2 * hw + 0.36, 0.115, rz + 1.8, mulc(PAL.granite, 0.86), { skip: '-y' }); docksFlags(K, -hw, hw, -1.65, rz, 0.006, seed, 0.75);
      docksRocks(K, f, [[-1.95, 3.4, 0.5], [1.95, 4.3, 0.55], [1.8, 5.6, 0.4], [-1.8, 4.7, 0.4], [1.95, 2.9, 0.4], [-1.75, 2.0, 0.34]].slice(0, lv === 2 ? 6 : 4), seed);
      // the tide stair is cut into the +x (sheltered) side, so a boat lies flush along the pier: a landing at half tide and one near the water
      const nx = 0.05, n0 = len - 7.6, n1 = n0 + 4.0, L1 = -0.54, L2 = -0.9;
      const pitch = lv === 2 ? 0.34 : 0.45, wood = lv === 2 ? lin('#9c7f5e') : WOOD_L;
      docksPlanks(K, -hw, hw, rz, n0, pitch, seed, 0, wood); docksPlanks(K, -hw, nx, n0, n1, pitch, seed + 1, 0, wood); docksPlanks(K, -hw, hw, n1, len, pitch, seed + 2, 0, wood);
      walk.push({ x0: -hw - 0.2, x1: hw + 0.2, z0: -1.7, z1: rz, y: 0 }, { x0: -hw - 0.04, x1: hw + 0.04, z0: rz, z1: n0, y: 0 }, { x0: -hw - 0.04, x1: nx, z0: n0, z1: n1, y: 0 }, { x0: -hw - 0.04, x1: hw + 0.04, z0: n1, z1: len, y: 0 });
      for (const [x, a, b] of [[-0.95, rz, len], [0.95, rz, n0], [0.95, n1, len], [nx - 0.08, rz, len]]) K.P.box(x, -0.21, (a + b) / 2, 0.16, 0.22, b - a, WOOD_D);
      for (const sd of [-1, 1]) for (const [a, b] of sd < 0 ? [[rz, len]] : [[rz, n0], [n1, len]]) K.P.box(sd * (hw - 0.03), 0.05, (a + b) / 2, 0.1, 0.1, b - a, mulc(WOOD, 1.1), { skip: '-y' });   // a toe rail along the edges
      const tread = (z0, z1, y) => {   // one landing or step of the tide stair: planks on a frame, weedy the lower it stands
        const n = Math.max(1, Math.round((z1 - z0) / 0.3)), c = mixc(wood, PAL.weed, Math.min(0.55, -y * 0.45));
        for (let i = 0; i < n; i++) K.P.box((nx + hw) / 2, y - 0.04, z0 + (z1 - z0) * (i + 0.5) / n, hw - nx, 0.08, (z1 - z0) / n - 0.02, mulc(c, 0.8 + 0.3 * hash(i, z0, seed)));
        walk.push({ x0: nx, x1: hw, z0, z1, y });
      };
      tread(n0, n0 + 0.32, -0.18); tread(n0 + 0.32, n0 + 0.64, -0.36); tread(n0 + 0.64, n0 + 1.96, L1); tread(n0 + 1.96, n0 + 2.28, -0.72); tread(n0 + 2.28, n1, L2);
      K.P.box(nx + 0.03, -0.55, (n0 + n1) / 2, 0.07, 0.95, n1 - n0, (x, y, z) => docksWet(mulc(WOOD, 0.8 + 0.4 * hash(Math.floor((x + z) * 4), seed)), seed)(x, y, z));   // the boarded wall behind it
      for (const z of [n0, n1]) K.P.box((nx + hw) / 2, -0.55, z, hw - nx, 0.95, 0.07, docksWet(WOOD, seed));
      for (const [z, y] of [[n0 + 0.7, L1], [n0 + 1.9, L1], [n0 + 2.4, L2], [n1 - 0.12, L2]]) for (const x of [nx + 0.12, hw - 0.06]) post(K, x, z, Math.max(gy(x, z), sea - 0.9) - 0.1, y - 0.06, 0.12, docksWet(WOOD_D, seed));
      for (let i = 0; i < 3; i++) K.P.box(hw - 0.12, L2 - 0.3 - i * 0.28, n1 - 0.5, 0.06, 0.06, 0.7, docksWet(WOOD, seed));   // rungs on down into the water
      for (const x of [hw - 0.12]) for (const z of [n1 - 0.85, n1 - 0.15]) post(K, x, z, L2 - 1.0, L2 - 0.05, 0.07, docksWet(WOOD_D, seed));
      K.P.box(nx + 0.09, -0.35, n0 + 2.12, 0.03, 1.5, 0.16, PAL.trim); for (let i = 0; i < 5; i++) K.P.box(nx + 0.11, -0.95 + i * 0.28, n0 + 2.12, 0.03, 0.13, 0.17, i === 4 ? lin('#b8402e') : PAL.tar);   // the tide board
      // a handrail between the walk and the lower landing (deeper than a step), and across its far end
      for (const z of [n0 + 0.7, n0 + 2.3, n1 - 0.05]) post(K, nx, z, -0.6, 0.98, 0.09, WOOD); rail(K, [[nx, n0 + 0.7], [nx, n1 - 0.05], [hw - 0.02, n1 - 0.05]], 0.95, mulc(WOOD, 1.15)); rail(K, [[nx, n0 + 0.7], [nx, n1 - 0.05], [hw - 0.02, n1 - 0.05]], 0.5, WOOD); post(K, hw - 0.02, n1 - 0.05, -0.6, 0.98, 0.09, WOOD);
      boxes.push({ x: nx, z: (n0 + 0.65 + n1) / 2, hw: 0.05, hd: (n1 - n0 - 0.65) / 2 }, { x: (nx + hw) / 2, z: n1 - 0.02, hw: (hw - nx) / 2, hd: 0.05 });
      piles(6); bents(6.4, 3.2);
      for (let z = 8; z < len; z += lv === 2 ? 6.4 : 12.8) { docksFender(K, -hw - 0.05, z, -1); if (z < n0 - 0.5 || z > n1 + 0.5) docksFender(K, hw + 0.05, z, 1); }
      for (const z of [len * 0.5, len - 1]) for (const sd of [-1, 1]) docksBollard(K, sd * (hw - 0.25), z, sd > 0 && z > len - 2);
      docksRing(K, 0.6, 0.03, len - 0.75, 0.19);
      for (const z of [len * 0.5, len - 1]) for (const sd of [-1, 1]) obstacles.push([sd * (hw - 0.25), z, 0.12]);
      const lamp = (x, z, h) => { docksLamp(K, f, x, z, h); obstacles.push([x, z, 0.09]); };
      lamp(-0.98, 5.0, 2.1); lamp(0.98, n0 - 0.5, 2.1);
      Object.assign(spots, { steps: [(nx + hw) / 2, L2, n1 - 0.9], end: [0, 0, lv === 3 ? len + 3 : len - 0.5], berthZ: [lv === 3 ? 0 : -0.5, 0, lv === 3 ? len + 2.2 : len - 5] });
      if (lv === 2) { ladder(K, 0, len + 0.09, sea - 0.7, 0.28); lamp(-0.98, len - 2.2, 2.1); prop(K, 'coil', -0.66, len * 0.5 + 1.0, 0, f, 3); }
    }
    // berths along the outer part of the jetty (both sides), and the end berth
    berths.push({ lx: hw + 1.6, lz: Math.max(4, len - 7), side: 'right' }, { lx: -hw - 1.6, lz: Math.max(4, len - 7), side: 'left' });
    if (lv === 3) berths.push({ lx: 0, lz: len + 4.5 + 2.0, side: 'end' });
    if (lv === 3) docksHead(K, f, len, seed, { walk, boxes, obstacles, gy });
    return { boxes, obstacles, walk, berths, spots, len };
  },
  garden(K, f, lv) {   // four raised beds round a crossing path; home.js grows the crops on the beds it returns
    const seed = 61, P = K.P, boxes = [], obstacles = [], walk = []; frames(K, f.x, f.y, f.z, f.ry);
    const hw = 4.6, hd = 3.4, beds = [];
    // the path: from the gate to the back between the beds, and across: raked shell grit, then flags
    const flag = lv === 1 ? lin('#cbbd98') : lin('#b3ad9e'), slab = (x0, x1, z0, z1, k) => { const e = lv === 1 ? 0 : 0.03, j = (n) => (hash(k, n, seed) - 0.5) * (lv === 1 ? 0.14 : 0.05); P.quad([x0 + e + j(1), -0.03, z1 - e], [x1 - e + j(2), -0.03, z1 - e], [x1 - e + j(3), -0.03, z0 + e], [x0 + e + j(4), -0.03, z0 + e], mulc(flag, 0.82 + 0.28 * hash(k, seed, 5))); };
    const zb = lv === 3 ? -4.6 : -2.5;
    for (let z = zb, k = 0; z < 4.4; k++) { const n = 0.5 + 0.22 * hash(k, seed, 2), z1 = Math.min(4.6, z + n), m = (hash(k, seed, 3) - 0.5) * 0.3; if (lv === 1) slab(-0.46, 0.46, z, z1, k); else { slab(-0.5, m, z, z1, k); slab(m, 0.5, z, z1, k + 50); } z = z1; }
    for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) slab(sd > 0 ? 0.5 + i * 0.6 : -1.1 - i * 0.6, sd > 0 ? 1.1 + i * 0.6 : -0.5 - i * 0.6, -0.36, 0.36, 90 + i + sd * 7);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const cx = -2.0 + i * 4.0, cz = -1.4 + j * 2.8; beds.push([cx, cz]); gdBed(K, cx, cz, lv, seed + i * 2 + j); walk.push({ x0: cx - 1.5, x1: cx + 1.5, z0: cz - 0.95, z1: cz + 0.95, y: 0.27 }); }
    if (lv === 1) {   // a scarecrow, a compost bin, a bean wigwam, and the tools left where they were used
      gdScarecrow(K, 0, -3.0, seed); obstacles.push([0, -3.0, 0.12]);
      P.push(-4.3, 0, -1.7);   // the compost bin: slats on four stakes, dark heap inside
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * 0.5, 0.3, sz * 0.5, 0.09, 0.96, 0.09, gdDrift(sx + sz * 3, seed));
      for (let q = 0; q < 4; q++) for (const sd of [-1, 1]) { const y = 0.1 + q * 0.19; P.box(0, y, sd * 0.53, 1.14, 0.13, 0.035, gdDrift(q + sd, seed)); P.box(sd * 0.53, y + 0.02, 0, 0.035, 0.13, 1.1, gdDrift(q + sd * 4, seed)); }
      gdBlob(P, 0, 0.42, 0, 0.55, 0.3, seed, [lin('#3a2e20'), lin('#5d6a34')], 3, 7);
      P.pop(); boxes.push({ x: -4.3, z: -1.7, hw: 0.56, hd: 0.56 });
      gdWigwam(K, 4.3, -1.5, seed); obstacles.push([4.3, -1.5, 0.42]);
      gdSpade(P, 0.75, 2.75, 0.3); gdCan(P, -0.95, 2.8, 0.7);
      P.push(4.15, 0, 1.6, 0.4); gdBasket(P, seed); P.pop();
      for (let i = 0; i < 5; i++) { const a = 2.4 + i * 0.55; P.lathe(Math.sin(a) * 4.4, -0.12, 2.6 + Math.cos(a) * 0.5 - i * 0.05, [[0.16, 0], [0.18, 0.12], [0.09, 0.2], [0, 0.22]], 5, mulc(PAL.stone, 0.85 + 0.25 * hash(i, seed))); }
    } else {
      // the dry stone wall with its gate gap; at step 3 it opens at the back into the potting bay
      const wl = (x0, z0, x1, z1, k) => { gdWall(K, x0, z0, x1, z1, 0.8, seed + k); boxes.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: Math.abs(x1 - x0) / 2 + 0.2, hd: Math.abs(z1 - z0) / 2 + 0.2 }); };
      wl(-hw, -hd + 0.2, -hw, hd - 0.2, 1); wl(hw, -hd + 0.2, hw, hd - 0.2, 2); wl(-hw - 0.2, hd, -1.05, hd, 3); wl(1.05, hd, hw + 0.2, hd, 4);
      if (lv === 2) wl(-hw - 0.2, -hd, hw + 0.2, -hd, 5); else { wl(-hw - 0.2, -hd, -1.75, -hd, 5); wl(1.75, -hd, hw + 0.2, -hd, 6); }
      gdGate(K, 0, hd, lv, seed); for (const sx of [-1, 1]) boxes.push({ x: sx * 0.86, z: hd, hw: 0.1, hd: 0.12 });
      boxes.push({ x: -0.9, z: hd + 0.8, hw: 0.05, hd: 0.7 });   // the open leaf
      gdRain(K, 1.95, hd + 0.62, seed); obstacles.push([1.95, hd + 0.62, 0.4], [1.42, hd + 1.0, 0.06], [2.48, hd + 1.0, 0.06]);
      gdSpill(K, f, 0, hd + 0.4, 2.6, 0.4);
    }
    if (lv === 2) {   // beans on a trellis along the back wall, and the scarecrow kept from before
      gdScarecrow(K, 0, -2.85, seed); obstacles.push([0, -2.85, 0.12]);
      for (const sd of [-1, 1]) { gdTrellis(K, sd * 2.5, -3.08, 2.6, 1.75, seed + sd); boxes.push({ x: sd * 2.5, z: -3.08, hw: 1.3, hd: 0.06 }); }
      gdCan(P, -1.0, 2.75, 0.7); P.push(4.05, 0, 0, 0.3); gdBasket(P, seed); P.pop();
    }
    if (lv === 3) {   // fruit trees over the path and against the wall, and the glazed potting bay
      const kinds = ['lime', 'mango', 'bread', 'mango', 'lime', 'bread'], T = [[-1.3, 2.82, 1.0], [1.3, 2.82, 1.06], [-4.0, 0.05, 0.92], [4.0, -0.05, 0.96], [-3.2, -2.85, 1.08], [3.2, -2.85, 1.0]];
      T.forEach(([x, z, s], i) => { gdTree(K, x, z, s, kinds[i], seed + i * 5, i < 2 ? 5 : 4); obstacles.push([x, z, 0.17]); });
      gdSeedRow(P, 2, -1.4 + 0.567, seed); gdSeedRow(P, 2, 1.4 - 0.567, seed + 1); gdSeedRow(P, 2, 1.4, seed + 2);
      gdPotting(K, seed); boxes.push({ x: 0, z: -4.75, hw: 1.85, hd: 0.14 }, { x: -1.75, z: -4.1, hw: 0.14, hd: 0.75 }, { x: 1.75, z: -4.1, hw: 0.14, hd: 0.75 }, { x: 0, z: -4.33, hw: 1.5, hd: 0.3 });
      gdSpill(K, f, 0, -3.6, 2.4, 0.5);
    }
    return { boxes, obstacles, walk, beds: beds.map(([x, z]) => ({ x, z, w: 2.8, d: 1.7, y: 0.27 })), spots: { gate: [0, 0, 3.9], beds: [0, 0.3, 0], door: [0, 0, 3.9] } };
  },
  aquarium(K, f, lv, extra) {
    POOL = []; const r = this.aquariumAt(K, f, lv); r.pools = { lv, f: { x: f.x, y: f.y, z: f.z, ry: f.ry }, fish: POOL }; POOL = null; if (extra && extra.keep && extra.keep.includes('f')) { const x = lv === 1 ? 2.68 : 4.42, z = -2.62; keepsakeStand(K, f, x, z, -Math.PI / 2); r.boxes.push({ x, z, hw: 0.14, hd: 0.55 }); }
    return r;
  },
  aquariumAt(K, f, lv) {   // tide-fed pools at the shore; local +z faces the sea, the footpath comes to the landward side
    const seed = 71, P = K.P, boxes = [], obstacles = [], walk = [], wy = -0.2; frames(K, f.x, f.y, f.z, f.ry);
    const slope = (x, z) => -0.55 - (z + 0.9) * 0.1;   // the pool bed: always above the beach under it, deeper towards the sea
    const bench = (x, z, len, k, ry = 0) => { prop(K, 'bench', x, z, ry, f, len, k); boxes.push({ x, z: z - (ry ? -0.03 : 0.03), hw: len / 2, hd: 0.2 }); };
    if (lv === 1) {   // one pool walled with beach boulders, and a thatched shade on driftwood posts
      const pts = [[-1.3, 3.1], [1.3, 3.1], [2.5, 2.1], [2.6, 0.2], [1.6, -0.9], [-1.6, -0.9], [-2.6, 0.2], [-2.5, 2.1]];
      aqPool(K, f, pts, { floor: slope, wy, seed, rough: true, bed: lin('#d6c597') });
      for (let i = 0; i < 5; i++) aqRock(P, [-1.7, 1.5, -0.4, 1.9, 0.7][i], slope(0, 0.4 + i * 0.5) - 0.08, [0.5, 0.3, 2.4, 1.9, 1.5][i], 0.26 + 0.2 * hash(i, seed), seed + i, wy);
      for (let i = 0; i < 7; i++) { const x = -1.3 + i * 0.42, z = 0.3 + 1.9 * hash(i, seed, 3); aqFish(P, x, slope(x, z) + 0.13, z, 1.2 + i * 0.9, 0.36 + 0.1 * hash(i, 4), i % 3, 0.72, true); }
      aqWeed(P, -0.9, slope(0, 1.9), 1.9, 0.34, seed, 6); aqWeed(P, 1.3, slope(0, 2.4), 2.5, 0.38, seed + 1, 6);
      boxes.push({ x: 0, z: 1.1, hw: 2.95, hd: 1.35 }, { x: 0, z: 1.1, hw: 1.95, hd: 2.4 });
      aqDeck(K, f, -2.9, 2.9, -4.0, -1.25, 0, seed, true); walk.push({ x0: -2.9, x1: 2.9, z0: -4.0, z1: -1.25, y: 0 });
      for (const sx of [-2.65, 0, 2.65]) for (const [z, y] of [[-3.75, 2.25], [-1.5, 2.6]]) { if (sx === 0 && z > -2) continue; const [wx, wz] = toWorld(f, sx, z), g = K.H(wx, wz) - f.y - 0.3; gdLimb(P, [sx + 0.05, g, z], [sx - 0.03, y, z], 0.1, 0.075, gdDrift(sx + z, seed), 6); obstacles.push([sx, z, 0.1]); }
      P.beam([-2.95, 2.6, -1.5], [2.95, 2.62, -1.5], 0.13, gdDrift(3, seed)); P.beam([-2.95, 2.26, -3.75], [2.95, 2.23, -3.75], 0.13, gdDrift(4, seed)); for (const sx of [-2.65, 0, 2.65]) P.beam([sx, 2.62, -1.4], [sx, 2.24, -3.85], 0.09, gdDrift(5 + sx, seed));
      P.push(0, 0, -1.05, Math.PI); aqThatch(P, 5.7, 2.85, 2.78, 2.3, seed); P.pop();
      bench(1.35, -3.45, 1.7, 6); prop(K, 'coil', -2.2, -3.2, 0, f, 3);
      aqSluice(K, f, 0, 3.35, 1, seed); for (const sd of [-1, 1]) boxes.push({ x: sd * 0.62, z: 4.45, hw: 0.16, hd: 0.75 });
      return { boxes, obstacles, walk, spots: { pool: [0, wy, 1.1], view: [0, 0, -1.9], door: [0, 0, -3.1] } };
    }
    // two dressed pools with a boarded walk between them: rock and coral in one, open sand in the other
    const deep = lv === 3, L = (s, a, b) => (s < 0 ? [[-b, 2.6], [-b + 0.5, 3.1], [-a, 3.1], [-a, -0.9], [-b + 0.5, -0.9], [-b, -0.4]] : [[a, 3.1], [b - 0.5, 3.1], [b, 2.6], [b, -0.4], [b - 0.5, -0.9], [a, -0.9]]);
    aqPool(K, f, L(-1, 0.98, 4.2), { floor: slope, wy, seed, bed: lin('#bda981'), deep }); aqPool(K, f, L(1, 0.98, 4.2), { floor: slope, wy, seed: seed + 1, bed: lin('#ead9ac'), deep });
    for (let i = 0; i < 7; i++) { const x = -3.7 + 2.3 * hash(i, seed, 1), z = -0.3 + i * 0.47; aqRock(P, x, slope(x, z) - 0.1, z, 0.3 + 0.24 * hash(i, seed, 2), seed + i, wy); }
    for (let i = 0; i < 7; i++) { const x = -3.5 + (i * 0.83) % 2.3, z = -0.1 + i * 0.42; aqCoral(P, x, slope(x, z) + 0.12, z, 0.3 + 0.1 * hash(i, seed, 6), i, seed + i, wy); }
    for (let i = 0; i < 9; i++) aqFish(P, -3.6 + (i * 0.71) % 2.3, wy - 0.13 - 0.05 * (i % 3), 0.0 + (i * 0.37) % 2.7, i * 1.3, 0.3 + 0.14 * hash(i, 7), i % 5, 0.72, true);
    for (let i = 0; i < 3; i++) aqRay(P, 1.7 + i * 0.85, slope(0, 0.4 + i * 0.95) + 0.05, 0.2 + i * 1.05, 0.6 + i * 1.5, 0.52 - i * 0.06, seed + i);
    for (let i = 0; i < 5; i++) aqStar(P, 1.4 + (i * 0.97) % 2.4, slope(0, i * 0.6) + 0.03, 0.1 + i * 0.6, 0.13, i);
    aqWeed(P, 3.7, slope(0, 2.5), 2.6, 0.4, seed + 5, 7); aqRock(P, 3.6, slope(0, -0.3) - 0.08, -0.3, 0.3, seed + 20, wy);
    for (const s of [-1, 1]) boxes.push({ x: s * 2.63, z: 1.1, hw: 1.97, hd: 2.4 });
    // the walk between the pools, out to a landing over the sea wall
    aqDeck(K, f, -0.66, 0.66, -1.25, 3.5, 0.14, seed, false, 'z'); aqDeck(K, f, -1.5, 1.5, 3.5, 4.9, 0.14, seed + 3, false); walk.push({ x0: -0.66, x1: 0.66, z0: -1.3, z1: 3.5, y: 0.14 }, { x0: -1.5, x1: 1.5, z0: 3.5, z1: 4.9, y: 0.14 });
    P.box(0, -0.5, 1.1, 0.8, 1.1, 4.4, PAL.stoneD);
    aqRail(K, [[-1.45, 3.62], [-1.45, 4.85], [1.45, 4.85], [1.45, 3.62]], 0.14, seed); boxes.push({ x: 0, z: 4.87, hw: 1.5, hd: 0.06 }, { x: -1.47, z: 4.25, hw: 0.06, hd: 0.65 }, { x: 1.47, z: 4.25, hw: 0.06, hd: 0.65 });
    aqSluice(K, f, -2.6, 3.35, lv, seed); aqSluice(K, f, 2.6, 3.35, lv, seed + 1); for (const x of [-2.6, 2.6]) for (const sd of [-1, 1]) boxes.push({ x: x + sd * 0.62, z: 4.65, hw: 0.16, hd: 0.95 });
    if (lv === 2) {   // the shaded edge: a long thatched pavilion
      aqDeck(K, f, -4.5, 4.5, -4.0, -1.25, 0, seed, false); walk.push({ x0: -4.5, x1: 4.5, z0: -4.0, z1: -1.25, y: 0 });
      for (const sx of [-4.2, -1.45, 1.45, 4.2]) for (const z of [-3.8, -1.45]) { footPost(K, f, sx, z, 2.35, 0.15); obstacles.push([sx, z, 0.1]); P.beam([sx, 1.95, z], [sx + (sx > 0 ? -0.4 : 0.4), 2.32, z], 0.08, WOOD); }
      for (const z of [-3.8, -1.45]) P.box(0, 2.36, z, 8.7, 0.15, 0.15, WOOD); for (const sx of [-4.2, -1.45, 1.45, 4.2]) P.box(sx, 2.36, -2.62, 0.13, 0.13, 2.4, WOOD);
      P.push(0, 0, -2.62); Kit.roof(P, 8.7, 2.6, 2.44, { col: aqStraw(seed), wallCol: WOOD_L, rh: 1.15, oe: 0.45, ov: 0.35, hip: true, vent: false, trim: lin('#8f7440') }); P.pop();
      bench(-2.8, -3.45, 1.8, 6); bench(2.8, -3.45, 1.8, 7); gdLampPost(K, 1.2, 4.6, 0.14, 1.5); gdSpill(K, f, 0, 4.1, 1.7, 0.45, 0.14);
      return { boxes, obstacles, walk, spots: { pool: [-2.6, wy, 1.1], view: [0, 0, -2.0], door: [0, 0, -3.2] } };
    }
    aqHall(K, f, seed, boxes, obstacles, walk);
    for (const sx of [-2.9, 2.9]) bench(sx, -1.62, 1.8, 6, Math.PI);   // facing the glass
    for (const sx of [-1.2, 1.2]) gdLampPost(K, sx, 4.6, 0.14, 1.5); gdSpill(K, f, 0, 4.1, 1.9, 0.55, 0.14);
    return { boxes, obstacles, walk, spots: { pool: [-2.6, wy, 1.1], view: [0, 0, -2.7], door: [0, 0.28, -5.7] }, top: f.y + 5.6 };
  },
  carepen(K, f, lv) {   // a quiet pen on the level ground above the beach; local +z faces the sea, the footpath runs through both gates
    const seed = 81, P = K.P, boxes = [], obstacles = [], walk = []; frames(K, f.x, f.y, f.z, f.ry);
    const run = (style, ...pts) => { for (let i = 0; i + 1 < pts.length; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; cpFence(K, f, ax, az, bx, bz, style, seed + i * 7 + ax * 3 + az); boxes.push({ x: (ax + bx) / 2, z: (az + bz) / 2, hw: Math.abs(bx - ax) / 2 + 0.07, hd: Math.abs(bz - az) / 2 + 0.07 }); } };
    const gate = (x, z, sd, style) => { cpGate(K, f, x, z, sd, style, seed); for (const s of [-1, 1]) obstacles.push([x + s * 0.8, z, 0.1]); boxes.push({ x: x - 0.8, z: z + sd * 0.78, hw: 0.05, hd: 0.68 }); };
    const xl = lv === 1 ? -3.3 : -4.9, xr = 3.3, zb = -2.6, zf = 2.6, wall = lv === 1 ? 'drift' : 'reed', front = lv === 1 ? 'drift' : 'rail';
    // the enclosure: woven driftwood at first, then a reed screen on the landward sides with rope mesh towards the sea
    run(wall, [-0.8, zb], [xl, zb], [xl, zf]); run(front, [xl, zf], [-0.8, zf]); run(front, [0.8, zf], [xr, zf]);
    if (lv < 3) run(wall, [xr, zf], [xr, zb], [0.8, zb]); else { run(wall, [xr, zb], [0.8, zb]); run(front, [xr, zf], [xr, 0.55]); }
    gate(0, zf, 1, front); gate(0, zb, -1, wall);
    for (let k = 0; k < 16; k++) { const x = -0.6 + 1.2 * hash(k, seed), z = -2.4 + k * 0.33, a = hash(k, seed, 2) * 3, w = 0.16 + 0.12 * hash(k, seed, 3), q = (u, v) => [x + u * w, cpG(K, f, x + u * w, z + v * w) + 0.03, z + v * w]; P.quad(q(-1, 0.6), q(1, 0.8), q(0.8, -0.6), q(-0.9, -0.7), mulc(lin('#d8c9a2'), 0.8 + 0.12 * a)); }   // shell grit trodden along the walk
    // the shade: thatch on driftwood posts over a deep straw bed
    const sx0 = -3.05, sx1 = -1.05; for (const x of [sx0, sx1]) for (const [z, y] of [[-2.3, 2.2], [-0.45, 1.85]]) { gdLimb(P, [x + 0.04, -0.4, z], [x - 0.02, y, z], 0.095, 0.07, lv === 1 ? gdDrift(x + z, seed) : WOOD_D, 6); obstacles.push([x, z, 0.09]); }
    for (const [z, y] of [[-2.3, 2.2], [-0.45, 1.85]]) P.beam([sx0 - 0.25, y, z], [sx1 + 0.25, y + 0.02, z], 0.11, gdDrift(z, seed)); for (const x of [sx0, sx1]) P.beam([x, 2.24, -2.45], [x, 1.84, -0.3], 0.08, gdDrift(x, seed));
    P.push((sx0 + sx1) / 2, 0, -2.62); aqThatch(P, 2.5, 2.35, 2.42, 1.93, seed); P.pop();
    cpNest(P, -2.05, -1.45, 0.82, seed);
    // the dry perch: a rope-bound cross pole, a lower branch beside it, and a stone water bowl
    cpPerch(P, 2.2, -1.65, seed); obstacles.push([2.2, -1.65, 0.12]);
    if (lv === 1) { P.lathe(1.9, -0.12, 0.5, [[0.42, 0], [0.46, 0.16], [0.36, 0.19], [0.3, 0.12], [0, 0.11]], 8, mulc(PAL.stone, 0.95)); P.lathe(1.9, 0.045, 0.5, [[0.34, 0], [0, 0.005]], 8, AQ_WATER); P.push(2.6, -0.06, 1.7, 0.4); cpPail(P, seed); P.pop(); cpBird(P, 0.8, cpG(K, f, 0.8, zf) + 1.13, zf, 0.5, gdDrift(1, seed), gdDrift(4, seed)); }
    if (lv >= 2) {   // the wash pool with its pump and a ramp to walk up, and the small shelter on its own at the quiet end
      const c = [], R = 0.86, px = 1.88, pz = 1.12; for (let i = 0; i < 8; i++) { const a = -Math.PI / 8 + i / 8 * Math.PI * 2; c.push([px - Math.sin(-a) * R, pz + Math.cos(a) * R]); }
      aqPool(K, f, c, { floor: () => -0.01, wy: 0.24, rim: 0.3, seed: seed + 3, bed: lin('#cfc09a'), low: true }); boxes.push({ x: px, z: pz, hw: 1.2, hd: 0.5 }, { x: px, z: pz, hw: 0.5, hd: 1.2 });
      P.beam([px, 0.38, pz - 0.9], [px, -0.08, pz - 1.75], 0.42, WOOD_L, 0.05); for (let i = 0; i < 4; i++) P.box(px, 0.36 - i * 0.1, pz - 1.0 - i * 0.185, 0.42, 0.035, 0.04, WOOD_D, { skip: '-y' });
      P.push(2.9, -0.06, -0.25, -Math.PI / 2 - 0.35); Kit.prop.pump(P); P.pop(); obstacles.push([2.9, -0.25, 0.2]);
      cpHut(K, -4.02, 0.55, seed); boxes.push({ x: -4.12, z: 0.55, hw: 0.62, hd: 0.85 });
      cpBird(P, 0.8, cpG(K, f, 0.8, zf) + 1.24, zf, 0.5, lin('#eef0ea'), lin('#8f9ba3')); P.push(-2.3, -0.06, 2.1, 0.3); cpPail(P, seed); P.pop();
      P.box(-0.8, 1.3, zf + 0.16, 0.05, 0.05, 0.3, PAL.iron); gdLamp(K, -0.8, 0.98, zf + 0.26); gdSpill(K, f, 0, zf + 0.6, 2.2, 0.45);
    }
    if (lv === 3) {
      cpBay(K, f, seed, boxes, obstacles, walk);
      // the tidal pen down the beach: tall netted posts out into the water, with a boarded walk along it for the carer
      const x0 = -3.4, x1 = 1.7, z0 = 5.3, z1 = 12.0; run('net', [-1.75, z0], [x0, z0], [x0, z1], [-1.6, z1]); run('net', [-0.1, z1], [x1, z1], [x1, z0], [-0.15, z0]);
      gate(-0.95, z0, -1, 'net'); cpWaterGate(K, f, -0.85, z1, seed); boxes.push({ x: -0.85, z: z1, hw: 0.8, hd: 0.07 });
      aqDeck(K, f, 1.88, 3.1, 4.3, 12.1, -0.38, seed, false, 'z'); walk.push({ x0: 1.8, x1: 3.15, z0: 4.2, z1: 12.15, y: -0.38 });
      for (const z of [4.4, 6.9, 9.4, 12.0]) { const g = cpG(K, f, 3.06, z); P.box(3.06, (g - 0.3 + 0.62) / 2, z, 0.13, 0.92 - g, 0.13, WOOD_D); obstacles.push([3.06, z, 0.09]); if (z < 12) { const m = [3.06, 0.3, z + 1.25]; spar(P, [3.06, 0.52, z], m, 0.045, PAL.rope); spar(P, m, [3.06, 0.52, z + 2.5], 0.045, PAL.rope); } }
      P.push(2.62, -0.36, 11.3); Kit.prop.coil(P, seed); P.pop(); gdLampPost(K, 3.06, 12.0, -0.1, 1.45); gdSpill(K, f, 2.5, 11.4, 1.9, 0.5, -0.36); cpRing(P, 1.7, 0.42, 7.4, Math.PI / 2);
    }
    return { boxes, obstacles, walk, spots: { pen: [0, 0, 0], gate: [0, 0, 3.5], tidal: [-0.9, -f.y, 8.6], door: [0, 0, 3.5] }, top: f.y + (lv === 3 ? 4.2 : 2.6) };
  },
  trophy(K, f, lv, extra) { K.mounts = []; const r = [trophyBoard, trophyWall, trophyGallery][lv - 1](K, f, (extra && extra.trophies) || []); r.trophy = { lv, f: { x: f.x, y: f.y, z: f.z, ry: f.ry }, mounts: K.mounts }; return r; },
  lookout(K, f, lv) { return lookoutTower(K, f, lv); },
  icehouse(K, f, lv) { frames(K, f.x, f.y, f.z, f.ry); return [icehouseShed, icehouseBank, icehouseStone][lv - 1](K, f); },
  netloft(K, f, lv) { frames(K, f.x, f.y, f.z, f.ry); return [netloftRack, netloftMending, netloftFull][lv - 1](K, f); },
};
export const BUILDING_IDS = Object.keys(B).filter((k) => k !== 'aquariumAt');

// ───────────── the ice house and the net loft: parts they share ─────────────
const ICE = lin('#d3ecf0'), ICE_D = lin('#8fc0d0'), SAWDUST = lin('#c99f60'), IN_DRIFT = lin('#9d8c74'), IN_DRIFT_D = lin('#6f6150'), DOOR_ICE = lin('#3f6f7a');
const TURF = lin('#6f8f3e'), TURF_D = lin('#4f6d2c'), EARTH = lin('#6b563e'), BARK = lin('#a8653a'), NETG = lin('#3f6d66'), NETD = lin('#4a4b3c'), CORK = lin('#d08a45'), TARRED = lin('#3b332e'), NET_TILE = lin('#985842'), NET_BLUE = lin('#3f7f86');
const icenetStep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const icenetTone = (c, seed, i, j = 0, a = 0.3) => mulc(c, 1 - a / 2 + a * hash(i, j, seed));
/** A round pole between two points (driftwood, spars, rope at a small radius). */
function icenetPole(P, a, b, r0, r1, col, n = 5, cap = r1 > 0.035) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, w = d.map((v) => v / L), h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let u = [h[1] * w[2] - h[2] * w[1], h[2] * w[0] - h[0] * w[2], h[0] * w[1] - h[1] * w[0]]; const ul = Math.hypot(...u); u = u.map((v) => v / ul);
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const at = (q, r, k) => { const t = k / n * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; return [q[0] + u[0] * c + v[0] * s, q[1] + u[1] * c + v[1] * s, q[2] + u[2] * c + v[2] * s]; };
  for (let k = 0; k < n; k++) { P.quad(at(a, r0, k), at(a, r0, k + 1), at(b, r1, k + 1), at(b, r1, k), col); if (cap) { P.tri(at(b, r1, k), at(b, r1, k + 1), b, mulc(col, 1.12)); P.tri(at(a, r0, k + 1), at(a, r0, k), a, mulc(col, 0.8)); } }
}
/**
 * A roof slope with real courses: thatch, shingles, slates or tiles by the size of the pieces. p0, p1 the eave (left, right seen from outside),
 * r1, r0 the ridge over them. o: row, cw (size of a piece), thick, lip (how proud each course stands), jit (ragged lower edges), col(i, j), under, verge.
 */
function icenetSlope(P, p0, p1, r1, r0, o) {
  const mx = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], at = (s, t) => mx(mx(p0, p1, s), mx(r0, r1, s), t);
  const u = [0, 1, 2].map((k) => p1[k] - p0[k]), v = [0, 1, 2].map((k) => r0[k] - p0[k]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], cl = Math.hypot(...c), N = c.map((x) => x / cl);
  const up = (p, h) => [p[0] + N[0] * h, p[1] + N[1] * h, p[2] + N[2] * h], n = Math.max(1, Math.round(Math.hypot(...v) / o.row)), m = Math.max(2, Math.round(Math.hypot(...u) / o.cw)), th = o.thick ?? 0.06, lip = o.lip ?? 0.05, jit = o.jit ?? 0, sd = o.seed ?? 1;
  for (let j = 0; j < n; j++) {
    const S = [0]; for (let i = 1; i < m + (j % 2); i++) S.push((i - (j % 2) * 0.5) / m); S.push(1);
    for (let i = 0; i + 1 < S.length; i++) {
      const q = hash(i, j, sd), t0 = (j - jit * q) / n, t1 = (j + 1) / n, hl = th + lip * (1 - (o.hv ?? 0.5) / 2 + (o.hv ?? 0.5) * q), cc = o.col(i, j), a = at(S[i], t0), b = at(S[i + 1], t0), d = at(S[i + 1], t1), e = at(S[i], t1), lo = j ? th - 0.01 : 0;
      P.quad(up(a, hl), up(b, hl), up(d, th + 0.005), up(e, th + 0.005), cc); P.quad(up(a, lo), up(b, lo), up(b, hl), up(a, hl), mulc(cc, 0.62));
    }
  }
  const un = o.under ?? WOOD_D, ve = o.verge ?? mulc(o.col(0, 0), 0.75), E = (s, t, h) => up(at(s, t), h);
  P.quad(at(1, 0), at(0, 0), at(0, 1), at(1, 1), un);
  P.quad(E(0, 1, 0), E(0, 0, 0), E(0, 0, th + lip), E(0, 1, th + lip), ve); P.quad(E(1, 0, 0), E(1, 1, 0), E(1, 1, th + lip), E(1, 0, th + lip), ve);
}
/** A pitched roof of such slopes over W x D, ridge along local x, with a ridge cap. Returns the height of the ridge. */
function icenetRoof(P, W, D, y, rh, o) {
  const a = D / 2, sl = rh / a, oe = o.oe ?? 0.35, L = W / 2 + (o.ov ?? 0.3), ye = y - oe * sl, y1 = y + rh, th = o.thick ?? 0.06;
  icenetSlope(P, [-L, ye, a + oe], [L, ye, a + oe], [L, y1, 0], [-L, y1, 0], o); icenetSlope(P, [L, ye, -a - oe], [-L, ye, -a - oe], [-L, y1, 0], [L, y1, 0], { ...o, seed: (o.seed ?? 1) + 5 });
  const r = o.ridgeW ?? 0.26, C = { ...o, row: 9, cw: o.ridgeCw ?? 0.6, thick: th + 0.045, jit: o.ridgeJit ?? 0, lip: o.ridgeLip ?? 0.03, col: o.ridge ?? ((i) => mulc(o.col(i, 1), 0.82)), under: o.under };
  const L2 = L + 0.04;
  icenetSlope(P, [-L2, y1 - r * sl, r], [L2, y1 - r * sl, r], [L2, y1, 0], [-L2, y1, 0], C); icenetSlope(P, [L2, y1 - r * sl, -r], [-L2, y1 - r * sl, -r], [-L2, y1, 0], [L2, y1, 0], C);
  const q = Math.sqrt(1 + sl * sl), hr = th + 0.05, cy = y1 + hr / q + 0.05; P.box(0, cy - 0.05, 0, 2 * L2, 0.12, 2 * hr * sl / q + 0.1, mulc(o.ridge ? o.ridge(3) : o.col(3, 1), 0.7), { skip: '-y' });   // closes the gap along the top
  return cy + 0.01;
}
const icenetThatch = (seed, o = {}) => ({ row: 0.5, cw: 0.25, thick: 0.15, lip: 0.085, hv: 0.12, jit: 0.24, seed, under: lin('#5a4a30'), verge: lin('#7d683c'), ridgeW: 0.36, ridgeCw: 0.3, ridgeJit: 0.18, ridge: (i) => icenetTone(lin('#8d7440'), seed, i, 9), col: (i, j) => mixc(icenetTone(mixc(THATCH, lin('#d0b06a'), 0.5 * hash(j, 3, seed)), seed, i, j, 0.2), PAL.moss, 0.45 * icenetStep(0.62, 0.85, Kit.vnoise(i * 0.35 + 9, j * 0.7, seed))), ...o });
const icenetShingle = (base, seed, o = {}) => ({ row: 0.46, cw: 0.6, thick: 0.05, lip: 0.035, jit: 0.12, seed, col: (i, j) => mixc(icenetTone(base, seed, i, j, 0.42), PAL.moss, hash(i, j, seed + 3) > 1 - (o.moss ?? 0.1) ? 0.45 : 0), ...o });

/** The colours of a coursed stone wall: three warm greys, damp and green at the foot. */
const icenetStone = (seed, o = {}) => { const T = o.tints ?? [lin('#aaa392'), lin('#b4aa94'), lin('#98968b')]; return (u, y) => { const q = hash(Math.round(u * 5), Math.round(y * 7), seed), c = mulc(T[Math.floor(q * 3) % 3], 0.84 + 0.28 * hash(Math.round(u * 9), Math.round(y * 5), seed + 2)); return mixc(c, PAL.weed, 0.42 * (1 - icenetStep(0.0, 0.9, y)) * (0.5 + 0.5 * q)); }; };
/** One coursed face in the z = 0 plane with openings ({ u0, u1, v0, v1, dp }) left out, and their stone reveals. */
function icenetStoneFace(P, W, y0, y1, ops, seed, o = {}) {
  const col = icenetStone(seed, o), ch = o.ch ?? 0.36, bw = o.bw ?? 0.8, part = (a, b, c, d) => { if (b - a < 0.05 || d - c < 0.05) return; P.push((a + b) / 2, 0, 0); Kit.blocksFace(P, b - a, c, d, (u, y) => col(u + (a + b) / 2, y), ch, bw, seed); P.pop(); };
  let u = -W / 2;
  for (const q of [...ops].sort((a, b) => a.u0 - b.u0)) {
    part(u, q.u0, y0, y1); part(q.u0, q.u1, q.v1, y1); part(q.u0, q.u1, y0, q.v0); u = q.u1;
    const dp = q.dp ?? 0.25, j = lin('#7f7a6c');
    P.quad([q.u0, q.v0, -dp], [q.u0, q.v0, 0], [q.u0, q.v1, 0], [q.u0, q.v1, -dp], j); P.quad([q.u1, q.v0, 0], [q.u1, q.v0, -dp], [q.u1, q.v1, -dp], [q.u1, q.v1, 0], mulc(j, 0.85));
    P.quad([q.u0, q.v1, 0], [q.u1, q.v1, 0], [q.u1, q.v1, -dp], [q.u0, q.v1, -dp], mulc(j, 0.6)); P.quad([q.u0, q.v0, -dp], [q.u1, q.v0, -dp], [q.u1, q.v0, 0], [q.u0, q.v0, 0], PAL.stoneL);
  }
  part(u, W / 2, y0, y1);
}
/** A block of masonry: four coursed faces (o.skip leaves out 'f', 'b', 'l' or 'r') and a top slab. */
function icenetBlock(P, cx, cz, w, d, y0, y1, seed, o = {}) {
  const sk = o.skip ?? '';
  for (const [k, x, z, r, L] of [['f', cx, cz + d / 2, 0, w], ['b', cx, cz - d / 2, Math.PI, w], ['r', cx + w / 2, cz, Math.PI / 2, d], ['l', cx - w / 2, cz, -Math.PI / 2, d]]) { if (sk.includes(k)) continue; P.push(x, 0, z, r); icenetStoneFace(P, L, y0, y1, [], seed + k.charCodeAt(0), o); P.pop(); }
  if (o.cap) P.box(cx, y1 + o.cap / 2, cz, w + (o.lap ?? 0.12), o.cap, d + (o.lap ?? 0.12), icenetTone(PAL.stoneL, seed, 3, 1, 0.2)); else P.quad([cx - w / 2, y1, cz + d / 2], [cx + w / 2, y1, cz + d / 2], [cx + w / 2, y1, cz - d / 2], [cx - w / 2, y1, cz - d / 2], PAL.stone);
}
/** Upright boards in the z = 0 plane, each its own width, tone and depth; openings left out; top a height or a function of u (a gable). */
function icenetBoards(P, W, y0, top, ops, base, seed, o = {}) {
  const ty = typeof top === 'function' ? top : () => top, E = new Set([-W / 2, W / 2]), bw = o.bw ?? 0.24; for (const q of ops) { E.add(q.u0); E.add(q.u1); } if (o.peak) E.add(0);
  const B0 = [...E].sort((a, b) => a - b), e = []; for (let i = 0; i + 1 < B0.length; i++) { const L = B0[i + 1] - B0[i], n = Math.max(1, Math.round(L / bw)); for (let k = 0; k < n; k++) e.push([B0[i] + L * k / n, B0[i] + L * (k + 1) / n]); }
  e.forEach(([a, b], i) => {
    const um = (a + b) / 2, S = []; let y = y0;
    for (const q of ops.filter((r) => um > r.u0 && um < r.u1).sort((r, s) => r.v0 - s.v0)) { if (q.v0 - y > 0.03) S.push([y, q.v0, q.v0]); y = q.v1; }
    if (Math.max(ty(a), ty(b)) - y > 0.03) S.push([y, Math.max(y, ty(a)), Math.max(y, ty(b))]);
    const c = icenetTone(base, seed, i, 1, o.vary ?? 0.42), z = 0.012 + 0.022 * hash(i, 5, seed), foot = o.foot ? (x, wy) => mixc(c, PAL.weed, 0.4 * (1 - icenetStep(0, 1.0, wy - o.foot))) : c;
    for (const [l, ha, hb] of S) { P.quad([a + 0.009, l, z], [b - 0.009, l, z], [b - 0.009, hb, z], [a + 0.009, ha, z], foot); P.quad([b, l, -0.03], [a, l, -0.03], [a, ha, -0.03], [b, hb, -0.03], mulc(o.inside ?? base, 0.55 + 0.2 * hash(i, 6, seed))); }
  });
}
/** A timber frame round an opening: posts, head and (o.sill) a sill. */
function icenetFrame(P, q, col, o = {}) {
  const t = o.t ?? 0.1, w = q.u1 - q.u0, cu = (q.u0 + q.u1) / 2, z = 0.02, dz = 0.12;
  for (const s of [-1, 1]) P.box(cu + s * (w / 2 + t / 2 - 0.02), (q.v0 + q.v1) / 2, z, t, q.v1 - q.v0, dz, col, { skip: '-z-y+y' });
  P.box(cu, q.v1 + t / 2 - 0.01, z + 0.01, w + 2 * t + 0.08, t + 0.02, dz + 0.03, mulc(col, 1.1), { skip: '-z' }); if (o.sill) P.box(cu, q.v0 - 0.03, z + 0.05, w + 2 * t + 0.1, 0.07, dz + 0.12, mulc(col, 1.1));
}
/** A small paned window in an opening: glass that lights up, glazing bars, a timber frame and a sill. */
function icenetWindow(K, q, col, o = {}) {
  const w = q.u1 - q.u0, h = q.v1 - q.v0, cu = (q.u0 + q.u1) / 2, z = -(o.dp ?? 0.05), a = mulc(PAL.glassOff, 1.3), b = mulc(PAL.glassOff, 0.8);
  K.G.tag = o.tag ?? 1; K.G.gquad([q.u0, q.v0, z], [q.u1, q.v0, z], [q.u1, q.v1, z], [q.u0, q.v1, z], a, a, b, b, PAL.glassOn, PAL.glassOn, PAL.glassOnD, PAL.glassOnD);
  if (w > 0.6) K.P.box(cu, (q.v0 + q.v1) / 2, z + 0.03, 0.045, h, 0.04, col, { skip: '-z-y+y' }); K.P.box(cu, q.v0 + h * 0.55, z + 0.03, w, 0.045, 0.04, col, { skip: '-z-x+x' }); icenetFrame(K.P, q, col, { t: 0.08, sill: true });
}
/** A plank door leaf from u0 to u1, standing in the plane z = 0: boards, ledges, iron straps and a ring. frost: pale rime round its edge. */
function icenetDoor(P, u0, u1, v0, v1, col, seed, o = {}) {
  const n = Math.max(3, Math.round((u1 - u0) / 0.2)), t = o.t ?? 0.08;
  for (let i = 0; i < n; i++) { const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n, c = icenetTone(col, seed, i, 2, 0.35), fr = o.frost ? (x, y) => mixc(c, ICE, 0.6 * (1 - icenetStep(0.0, 0.55, y - o.frost - v0))) : c; P.box((a + b) / 2, (v0 + v1) / 2, t / 2, b - a - 0.012, v1 - v0, t + 0.012 * hash(i, seed), fr, { skip: (o.back ? '-y' : '-y-z') + (i ? '-x' : '') + (i < n - 1 ? '+x' : '') }); }
  for (const k of [0.16, 0.8]) { const y = v0 + (v1 - v0) * k; P.box((u0 + u1) / 2, y, t + 0.02, (u1 - u0) * 0.92, 0.08, 0.025, PAL.iron, { skip: '-z' }); if (o.back) P.box((u0 + u1) / 2, y, -0.02, (u1 - u0) * 0.9, 0.14, 0.04, mulc(col, 0.7)); }
  if (!o.back) P.quad([u0, v0, 0.01], [u1, v0, 0.01], [u1, v1, 0.01], [u0, v1, 0.01], mulc(col, 0.4));   // nothing shows between the boards
  const s = o.ring ?? 1, x = s > 0 ? u1 - 0.14 : u0 + 0.14; P.box(x, v0 + (v1 - v0) * 0.5, t + 0.03, 0.05, 0.2, 0.05, PAL.brass);
}
/** A small oil lantern hanging at (x, y, z) from its ring, with a soft halo; spill lights the ground round it. Call it in the building's own frame. */
function icenetLamp(K, f, x, y, z, o = {}) {
  const P = K.P; P.box(x, y + 0.31, z, 0.025, 0.14, 0.025, PAL.iron); P.lathe(x, y + 0.14, z, [[0.15, 0], [0.05, 0.1], [0, 0.12]], 5, PAL.brass); P.box(x, y - 0.16, z, 0.2, 0.035, 0.2, PAL.iron);
  for (const [a, b] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) P.box(x + a * 0.085, y, z + b * 0.085, 0.022, 0.3, 0.022, PAL.iron, { skip: '-y+y' + (a > 0 ? '-x' : '+x') + (b > 0 ? '-z' : '+z') });
  K.G.tag = 1; const off = [0.36, 0.38, 0.36], lit = [1, 0.8, 0.46], hot = [1, 0.95, 0.72];
  for (let k = 0; k < 4; k++) { K.G.push(x, y, z, k * Math.PI / 2); K.G.gquad([-0.075, -0.13, 0.078], [0.075, -0.13, 0.078], [0.075, 0.14, 0.078], [-0.075, 0.14, 0.078], off, off, mulc(off, 0.8), mulc(off, 0.8), hot, hot, lit, lit); K.G.pop(); }
  const w = P.W([x, y, z]); Kit.lampHalo(K, w[0], w[1], w[2], o.halo ?? 0.7, 0.55); if (o.r) Kit.lampSpill(K, w[0], w[2], o.r, o.s ?? 0.5, 1, o.floor ? f.y : null); K.Wl.at(f.x, f.y, f.z, f.ry);
}
/** Uneven flagstones over x0..x1, z0..z1 with their tops at y. keep(x, z) false leaves one out. */
function icenetFlags(P, x0, x1, z0, z1, y, seed, keep = null, sz = 0.72) {
  const m = Math.max(1, Math.round((x1 - x0) / sz)), n = Math.max(1, Math.round((z1 - z0) / (sz * 0.9)));
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
    const w = (x1 - x0) / m, d = (z1 - z0) / n, x = x0 + w * (i + 0.5), z = z0 + d * (j + 0.5); if (keep && !keep(x, z)) continue;
    P.box(x, y - 0.13 + 0.008 * hash(i, j, seed), z, w - 0.05 - 0.05 * hash(i, j, seed + 1), 0.26, d - 0.05 - 0.05 * hash(i, j, seed + 2), icenetTone(hash(i, j, seed + 4) > 0.5 ? lin('#a79f8d') : lin('#b9ab8e'), seed, i, j, 0.25), { skip: '-y', ry: 0.05 * (hash(i, j, seed + 3) - 0.5) });
  }
}
/** Knotted net on a surface S(u, v) -> [x, y, z] (u along the headrope 0..W, v down 0..H): diamonds of twine you can see through. gap(u, v): a tear. */
function icenetNet(P, S, W, H, col, o = {}) {
  const sp = o.mesh ?? 0.24, t = (o.t ?? 0.024) * 0.7, seg = o.seg ?? 0.8;
  for (const dir of [1, -1]) for (let c = dir > 0 ? -H : 0; c <= (dir > 0 ? W : W + H) + 1e-6; c += sp) {
    let a = dir > 0 ? Math.max(0, -c) : Math.max(0, c - W), b = dir > 0 ? Math.min(H, W - c) : Math.min(H, c); if (b - a < 0.04) continue;
    const n = Math.max(1, Math.round((b - a) / seg)), k = mulc(col, 0.85 + 0.35 * hash(Math.round(c * 9), dir, 3));
    for (let i = 0; i < n; i++) { const v0 = a + (b - a) * i / n, v1 = a + (b - a) * (i + 1) / n, u0 = c + dir * v0, u1 = c + dir * v1; if (o.gap && o.gap((u0 + u1) / 2, (v0 + v1) / 2)) continue; P.quad(S(u0 - t, v0), S(u0 + t, v0), S(u1 + t, v1), S(u1 - t, v1), k); }
  }
  if (o.floats) { const n = Math.round(W / o.floats); for (let i = 0; i <= n; i++) { const p = S(W * i / n, 0); P.box(p[0], p[1], p[2], 0.13, 0.09, 0.09, i % 3 ? CORK : lin('#e8dcc0')); } }
  const rope = (v, r) => { const n = Math.max(2, Math.round(W / 0.9)); for (let i = 0; i < n; i++) icenetPole(P, S(W * i / n, v), S(W * (i + 1) / n, v), r, r, PAL.rope, 3); }; if (o.head !== false) rope(0, 0.022); if (o.foot) rope(H, 0.022);
}
/** Net bunched over a pole: a lumpy roll along x from x0 to x1. */
function icenetRoll(P, x0, x1, y, z, r, col, seed) { const n = Math.max(2, Math.round((x1 - x0) / 0.5)); let p = [x0, y, z], q = r * 0.6; for (let i = 1; i <= n; i++) { const e = i === n ? r * 0.55 : r * (0.75 + 0.5 * hash(i, seed)), b = [x0 + (x1 - x0) * i / n, y - 0.03 * hash(i, seed, 2), z + 0.03 * (hash(i, seed, 4) - 0.5)]; icenetPole(P, p, b, q, e, icenetTone(col, seed, i, 0, 0.4), 6, i === n); p = b; q = e; } }
const icenetFloat = (P, x, y, z, r, col) => P.lathe(x, y - r, z, [[0, 0], [r * 0.95, r * 0.52], [r * 0.95, r * 1.48], [0, r * 2]], 5, col);
function icenetBasket(P, x, z, r, h, seed, y = 0) { const c = lin('#b08a52'); P.lathe(x, y - 0.06, z, [[r * 0.78, 0], [r * 0.95, h * 0.4], [r, h], [r * 0.86, h + 0.02], [0, h - 0.08]], 8, (px, py) => mulc(c, 0.75 + 0.4 * hash(Math.floor(py / 0.09), Math.floor(px * 6), seed))); P.lathe(x, y + h - 0.1, z, [[r + 0.02, 0], [r + 0.035, 0.05], [r, 0.07]], 8, mulc(c, 0.7)); }

// ───────────── the ice house ─────────────
const icehouseIce = (seed) => (x, y, z) => mixc(ICE_D, ICE, Math.min(1, 0.25 + 1.1 * Kit.vnoise(x * 3.1 + seed, z * 3.1 + y * 2.7, seed)));
function icehouseBlockIce(P, x, y, z, w, h, d, seed, ry = 0) { P.box(x, y + h / 2, z, w, h, d, icehouseIce(seed), { ry }); P.box(x, y + h + 0.008, z, w * 0.86, 0.016, d * 0.86, mixc(ICE, [1, 1, 1], 0.5), { ry, skip: '-y' }); }
/** A hand sledge with blocks of ice bedded in sawdust; it stands on the ground at the plot's (x, z). */
function icehouseSledge(P, x, z, ry, y = -0.08) {
  P.push(x, y, z, ry);
  for (const s of [-0.36, 0.36]) { P.box(s, 0.08, 0, 0.07, 0.16, 1.5, IN_DRIFT_D); P.beam([s, 0.1, 0.72], [s, 0.34, 1.0], 0.07, IN_DRIFT_D); }
  for (let i = 0; i < 4; i++) P.box(0, 0.19, -0.6 + i * 0.4, 0.94, 0.06, 0.34, icenetTone(IN_DRIFT, 7, i));
  P.lathe(0, 0.2, -0.02, [[0.62, 0], [0.5, 0.12], [0, 0.16]], 8, SAWDUST, { sx: 0.72, sz: 1.1 });
  icehouseBlockIce(P, -0.2, 0.26, -0.3, 0.4, 0.36, 0.5, 3, 0.08); icehouseBlockIce(P, 0.21, 0.26, -0.26, 0.36, 0.36, 0.5, 4, -0.05); icehouseBlockIce(P, 0.02, 0.26, 0.28, 0.46, 0.34, 0.44, 5, 0.2);
  icenetPole(P, [-0.36, 0.34, 1.0], [0, 0.12, 1.5], 0.018, 0.018, PAL.rope, 3); icenetPole(P, [0.36, 0.34, 1.0], [0, 0.12, 1.5], 0.018, 0.018, PAL.rope, 3); P.pop();
}
function icehouseTongs(P, x, y, z) { P.push(x, y, z); for (const s of [-1, 1]) { spar(P, [s * 0.05, 0, 0], [s * 0.14, -0.3, 0], 0.03, PAL.iron); spar(P, [s * 0.14, -0.3, 0], [-s * 0.03, -0.5, 0], 0.03, PAL.iron); } P.box(0, 0.0, 0, 0.16, 0.03, 0.03, PAL.iron); P.pop(); }
/** Turf over an earth bank: h(x, z) its height over the floor, in cells over x0..x1, z0..z1; grass tufts and a few flowers on top. */
function icehouseTurf(K, f, h, x0, x1, z0, z1, seed, m = 12, n = 10, tufts = 16) {
  const P = K.P, G = (x, z) => { const [a, b] = toWorld(f, x, z); return K.H(a, b) - f.y; }, V = [];
  for (let j = 0; j <= n; j++) { V.push([]); for (let i = 0; i <= m; i++) { const x = x0 + (x1 - x0) * i / m, z = z0 + (z1 - z0) * j / n, inner = i > 0 && i < m && j > 0 && j < n, xx = x + (inner ? 0.12 * (hash(i, j, seed) - 0.5) : 0), zz = z + (inner ? 0.12 * (hash(i, j, seed + 1) - 0.5) : 0); V[j].push([xx, Math.max(h(xx, zz) + (h(xx, zz) > 0.25 ? 0.1 * (hash(i, j, seed + 2) - 0.5) : 0), G(xx, zz) - 0.12), zz]); } }
  const col = (a, b, c, i, j) => { const y = (a[1] + b[1] + c[1]) / 3, st = Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]); let k = mixc(TURF_D, TURF, Math.min(1, 0.15 + 0.9 * Kit.vnoise(a[0] * 1.3 + seed, a[2] * 1.3, 4) + 0.12 * y)); k = mulc(k, 0.9 + 0.2 * hash(i, j, seed + 6)); return st > 0.42 && y < 0.7 ? mixc(k, EARTH, 0.3 + 0.35 * hash(i, j, seed + 7)) : k; };
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { const a = V[j][i], b = V[j][i + 1], c = V[j + 1][i + 1], d = V[j + 1][i]; if (Math.max(...[a, b, c, d].map((q) => q[1] - G(q[0], q[2]))) < -0.05) continue; if ((i + j) % 2) { P.tri(d, c, b, col(d, c, b, i, j)); P.tri(d, b, a, col(d, b, a, j, i)); } else { P.tri(d, c, a, col(d, c, a, i, j)); P.tri(c, b, a, col(c, b, a, j, i)); } }
  for (let k = 0; k < tufts; k++) {
    const x = x0 + (x1 - x0) * (0.08 + 0.84 * hash(k, seed, 11)), z = z0 + (z1 - z0) * (0.08 + 0.84 * hash(k, seed, 12)), y = h(x, z); if (y < 0.12) continue;
    const c = icenetTone(lin('#86a44a'), seed, k, 0, 0.4); for (let q = 0; q < 4; q++) { const a = q * 1.6 + k, r = 0.13 + 0.06 * hash(k, q), t = 0.24 + 0.16 * hash(k, q, 2); P.tri([x - Math.sin(a) * 0.05, y - 0.08, z + Math.cos(a) * 0.05], [x + Math.sin(a) * 0.05, y - 0.08, z - Math.cos(a) * 0.05], [x + Math.cos(a) * r, y + t, z + Math.sin(a) * r], c); }
    if (k % 3 === 0) P.box(x + 0.06, y + 0.3, z, 0.09, 0.09, 0.09, [lin('#f4f0e6'), lin('#f2c14e'), lin('#e58fae')][k % 9 / 3 | 0]);
  }
}
/** Step 1, the ice chest shed: an open shed of driftwood under deep thatch, louvred for air, with the big insulated chest at the back. */
function icehouseShed(K, f) {
  const P = K.P, seed = 111, hw = 1.75, hd = 1.4;
  icenetFlags(P, -hw, hw, -hd, hd + 0.35, 0.02, seed); icenetFlags(P, -0.6, 0.6, hd + 0.4, hd + 1.7, -0.05, seed + 1);
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) { const s = 0.05 * (hash(x, z, 3) - 0.5); icenetPole(P, [x + s, -0.4, z], [x - s, 2.3, z], 0.12, 0.095, icenetTone(IN_DRIFT, seed, x, z), 7); }
  for (const z of [-hd, hd]) icenetPole(P, [-hw - 0.3, 2.24, z], [hw + 0.3, 2.28, z], 0.085, 0.075, icenetTone(IN_DRIFT, seed, z, 4), 6);
  for (const x of [-hw, hw]) { icenetPole(P, [x, 2.33, -hd - 0.25], [x, 2.33, hd + 0.25], 0.07, 0.07, IN_DRIFT_D, 5); icenetPole(P, [x, 2.3, 0], [x, 3.3, 0], 0.06, 0.05, IN_DRIFT_D, 5); }
  // louvre boards on three sides, tilted to keep the sun out and let the air through
  for (let i = 0; i < 7; i++) {
    const y = 0.2 + i * 0.29; P.box(0.02 * (i % 2), y, -hd, 2 * hw + 0.1, 0.25, 0.035, icenetTone(IN_DRIFT, seed, i, 1, 0.4), { rx: 0.22 });
    for (const s of [-1, 1]) P.box(s * hw, y, -0.02, 0.035, 0.25, 2 * hd - 0.05, icenetTone(IN_DRIFT, seed, i, 2 + s, 0.4), { rz: s * 0.22 });
  }
  const reed = (x, y, z) => mulc(lin('#8f7a4c'), 0.75 + 0.45 * hash(Math.floor((x + z) * 7), 1, seed));   // reed gables
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const a = -1.35 + k * 0.45, b = a + 0.44, t = (z) => 2.3 + (1.4 - Math.abs(z)) * 0.72; P.quad([s * hw, 2.28, a], [s * hw, 2.28, b], [s * hw, t(b), b], [s * hw, t(a), a], reed); }
  icenetRoof(P, 2 * hw, 2 * hd, 2.28, 1.1, icenetThatch(seed, { oe: 0.45, ov: 0.42 }));
  for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const s of [-1, 1]) icenetPole(P, [x + s * 0.13, 3.34, s * 0.34], [x - s * 0.1, 3.86, -s * 0.12], 0.035, 0.025, IN_DRIFT_D, 4);   // sticks pinning the ridge
  // the chest: double boards with straw packed between them, one lid thrown back on the ice
  P.push(-0.25, 0, -0.78); const cw = 2.2, cd = 0.98;
  for (let k = 0; k < 4; k++) P.box(0, 0.15 + k * 0.235, 0, cw - 0.02 * (k % 2), 0.225, cd, icenetTone(lin('#8a5f3c'), seed, k, 7, 0.35), { skip: '-y' });
  for (const x of [-0.85, 0, 0.85]) P.box(x, 0.5, 0, 0.08, 0.98, cd + 0.03, PAL.iron, { skip: '-y' });
  P.box(0, 1.0, 0, cw, 0.06, cd, lin('#d6b765')); P.box(-0.54, 1.035, 0, 0.98, 0.012, 0.8, SAWDUST);
  icehouseBlockIce(P, -0.8, 0.94, -0.14, 0.4, 0.2, 0.42, 3, 0.05); icehouseBlockIce(P, -0.36, 0.94, -0.1, 0.36, 0.26, 0.44, 4, -0.08); icehouseBlockIce(P, -0.6, 0.94, 0.26, 0.5, 0.15, 0.26, 6, 0.1);
  P.box(0.56, 1.09, 0, 1.08, 0.1, cd + 0.08, lin('#9a6b43')); for (const x of [0.2, 0.92]) P.box(x, 1.155, 0, 0.1, 0.05, cd + 0.02, lin('#7a5233')); P.box(0.56, 1.17, 0.4, 0.3, 0.05, 0.05, PAL.rope);
  P.box(-0.54, 1.5, -0.47, 1.06, 0.98, 0.09, lin('#9a6b43'), { rx: -0.13 }); P.box(-0.54, 1.5, -0.41, 0.9, 0.82, 0.03, lin('#d6b765'), { rx: -0.13 });
  icenetPole(P, [1.05, 0.2, 0.1], [1.42, 0.27, 0.16], 0.03, 0.03, PAL.brass, 5); P.pop();   // the meltwater spout and its pail
  P.lathe(1.2, 0.0, -0.62, [[0.17, 0], [0.22, 0.3], [0.2, 0.3], [0.19, 0.24], [0, 0.24]], 8, (x, y) => (y > f.y + 0.235 && y < f.y + 0.25 ? WATER : lin('#8a5f3c'))); P.lathe(1.2, 0.2, -0.62, [[0.208, 0], [0.222, 0.04]], 8, PAL.iron);
  icehouseTongs(P, 1.66, 1.75, 0.35); P.push(-hw + 0.08, 0, 0.4, Math.PI / 2); icehouseTongs(P, 0, 1.75, 0); P.pop(); P.lathe(1.2, 0.02, 0.75, [[0.26, 0], [0.3, 0.2], [0.24, 0.42], [0.1, 0.5], [0.14, 0.58], [0, 0.56]], 7, lin('#c7b48a'));   // a sack of sawdust
  // a reed blind half let down over the sunny side
  for (let i = 0; i < 8; i++) P.box(-1.56 + i * 0.17, 1.98, hd + 0.06, 0.155, 0.5, 0.025, icenetTone(lin('#c2a566'), seed, i, 8, 0.35)); icenetPole(P, [-1.68, 1.72, hd + 0.08], [-0.32, 1.72, hd + 0.08], 0.06, 0.06, lin('#a88a4e'), 6);
  icenetLamp(K, f, 1.1, 1.86, hd, { r: 2.4, s: 0.4 });
  icehouseSledge(P, -2.65, 0.75, 0.12); P.push(2.3, -0.08, 0.85); Kit.prop.barrel(P, 3); P.pop(); P.push(2.45, -0.08, 0.02, 0.4); Kit.prop.fishBox(P, 2); P.pop(); P.push(2.45, 0.13, 0.0, 0.55); Kit.prop.fishBox(P, 5); P.pop();
  return {
    boxes: [{ x: 0, z: -hd, hw: hw + 0.05, hd: 0.09 }, { x: -hw, z: 0, hw: 0.09, hd: hd + 0.05 }, { x: hw, z: 0, hw: 0.09, hd: hd + 0.05 }, { x: -0.25, z: -0.78, hw: 1.12, hd: 0.52 }, { x: -2.65, z: 0.8, hw: 0.45, hd: 0.8 }],
    obstacles: [[1.2, -0.62, 0.22], [1.2, 0.75, 0.26], [2.3, 0.85, 0.36]], walk: [{ x0: -hw, x1: hw, z0: -hd, z1: hd + 0.35, y: 0.02 }], spots: { door: [0, 0, 2.4] }, top: f.y + 4,
  };
}
/** Step 2, the banked ice store: a turfed bank of earth over the room, a stepped stone front with a round-headed door, a cowl on top and the drain. */
function icehouseBank(K, f) {
  const P = K.P, seed = 113, zf = 1.75, zb = 1.2, top = 2.75;
  const h = (x, z) => { const r = Math.hypot(x / 3.35, Math.min(0, z + 0.35) / 2.85); return r >= 1 ? -0.4 : top * Math.pow(Math.cos(r * Math.PI / 2), 0.8) - 0.12; };
  icehouseTurf(K, f, h, -3.5, 3.5, -3.4, zb + 0.15, seed, 14, 10, 34);
  // the front: a tall middle, stepped down on both sides to hold the bank
  const q = { u0: -0.6, u1: 0.6, v0: 0, v1: 2.1, dp: 0.42 };
  P.push(0, 0, zf); icenetStoneFace(P, 2.9, -0.4, 3.05, [q], seed, { bw: 0.6 }); P.pop();
  for (const s of [-1, 1]) { P.push(s * 1.45, 0, (zf + zb) / 2, s * Math.PI / 2); icenetStoneFace(P, zf - zb, 1.4, 3.05, [], seed + s); P.pop(); }
  P.push(0, 0, zb, Math.PI); icenetStoneFace(P, 2.9, 1.9, 3.05, [], seed + 5); P.pop();
  P.box(0, 3.11, (zf + zb) / 2, 3.1, 0.13, zf - zb + 0.16, PAL.stoneL); icenetBlock(P, 0, (zf + zb) / 2, 1.3, zf - zb, 3.17, 3.5, seed + 9, { cap: 0.12, bw: 0.45 });
  for (const s of [-1, 1]) { icenetBlock(P, s * 1.85, 1.46, 0.82, 0.5, -0.5, 2.2, seed + 2 + s, { cap: 0.12 }); icenetBlock(P, s * 2.62, 1.44, 0.74, 0.48, -0.5, 1.42, seed + 12 + s, { cap: 0.12 }); icenetBlock(P, s * 3.24, 1.42, 0.52, 0.6, -0.6, 0.78, seed + 22 + s, { cap: 0.14 }); }
  // the round head of the doorway: wedge stones, the stone filled in over them
  const R = 0.6, sy = 1.46, n = 9; for (let k = 0; k < n; k++) {
    const a = Math.PI * (k + 0.5) / n, a0 = Math.PI * k / n, a1 = Math.PI * (k + 1) / n, r = R + 0.13, X = (t) => Math.cos(t) * R, Y = (t) => sy + Math.sin(t) * R;
    P.box(Math.cos(a) * r, sy + Math.sin(a) * r, zf + 0.03, 0.235, k === 4 ? 0.42 : 0.3, 0.16, icenetTone(PAL.stoneL, seed, k, 3, 0.25), { rz: a - Math.PI / 2 });
    P.quad([X(a1), Y(a1), zf - 0.02], [X(a0), Y(a0), zf - 0.02], [X(a0), 2.12, zf - 0.02], [X(a1), 2.12, zf - 0.02], PAL.stoneD); P.quad([X(a0), Y(a0), zf], [X(a1), Y(a1), zf], [X(a1), Y(a1), zf - 0.42], [X(a0), Y(a0), zf - 0.42], lin('#6d685c'));
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) P.box(s * (0.6 + (i % 2 ? 0.16 : 0.1)), 0.2 + i * 0.36, zf + 0.02, i % 2 ? 0.34 : 0.22, 0.34, 0.12, icenetTone(PAL.stoneL, seed, i, s, 0.22), { skip: '-z' });
  P.push(0, 0, zf - 0.44); icenetDoor(P, -0.6, 0.6, 0.03, 2.08, DOOR_ICE, seed, { frost: f.y, t: 0.1 }); P.pop(); P.box(0, 0.0, zf - 0.1, 1.24, 0.14, 0.75, PAL.stoneL);
  // the cowl that lets the damp out of the top of the store
  P.push(0, h(0, -0.8) - 0.2, -0.85); icenetBlock(P, 0, 0, 0.72, 0.72, 0, 0.45, seed + 40, { cap: 0.08, bw: 0.36, ch: 0.23 }); for (const x of [-0.26, 0.26]) for (const z of [-0.26, 0.26]) P.box(x, 0.75, z, 0.07, 0.5, 0.07, IN_DRIFT_D);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { P.box(0, 0.62 + i * 0.13, s * 0.27, 0.5, 0.09, 0.03, IN_DRIFT, { rx: s * 0.5, skip: '-x+x' }); P.box(s * 0.27, 0.62 + i * 0.13, 0, 0.03, 0.09, 0.5, IN_DRIFT, { rz: -s * 0.5 }); }
  P.lathe(0, 0.97, 0, [[0.0, 0], [0.56, 0], [0.5, 0.06], [0, 0.42]], 4, (x, y) => mulc(ROOFC.shingle, 0.8 + 0.4 * hash(Math.floor(y * 9), Math.floor(x * 5), 2))); P.pop();
  // the meltwater drain: from under the wall, along a stone gutter to a sunk basin
  P.box(1.12, 0.12, zf + 0.02, 0.44, 0.4, 0.1, PAL.stoneL); P.box(1.12, 0.08, zf + 0.06, 0.24, 0.2, 0.08, lin('#1d2426'));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) P.box(1.12 + s * 0.2, -0.05, zf + 0.33 + i * 0.5, 0.14, 0.16, 0.47, icenetTone(PAL.stone, seed, i, s + 5)); waterQuad(K, 1.05, 1.19, zf + 0.05, zf + 2.05, -0.03, lin('#6fb0ba'));
  P.lathe(1.12, -0.3, zf + 2.4, [[0.46, 0], [0.48, 0.34], [0.36, 0.36], [0.34, 0.27], [0, 0.27]], 9, (x, y) => (y > f.y - 0.05 && y < f.y - 0.01 ? lin('#6fb0ba') : icenetTone(PAL.stone, seed, Math.round(x * 4), 1)));
  icenetFlags(P, -0.65, 0.65, zf + 0.35, zf + 2.3, -0.04, seed + 1);
  // ice coming in: a sledge of blocks, a heap of sawdust with its shovel, tongs on the wall
  icehouseSledge(P, -1.95, 2.85, 1.2); P.lathe(2.75, -0.15, 2.55, [[0.78, 0], [0.62, 0.28], [0.3, 0.52], [0, 0.6]], 8, (x, y, z) => mulc(SAWDUST, 0.8 + 0.35 * hash(Math.round(x * 4), Math.round(z * 4), 1)), { sz: 0.8 });
  icenetPole(P, [2.7, 0.25, 2.5], [3.0, 1.35, 2.25], 0.025, 0.025, IN_DRIFT, 4); P.box(3.0, 1.36, 2.24, 0.22, 0.04, 0.05, IN_DRIFT_D); icehouseTongs(P, -1.1, 1.75, zf + 0.06);
  icenetPole(P, [0.98, 2.22, zf], [0.98, 2.28, zf + 0.42], 0.025, 0.025, PAL.iron, 4); icenetLamp(K, f, 0.98, 1.88, zf + 0.4, { r: 3.0, s: 0.55 });
  return {
    boxes: [{ x: 0, z: (zf + zb) / 2 - 0.1, hw: 3.5, hd: 0.36 }, { x: 0, z: 0, hw: 2.95, hd: 1.2 }, { x: 0, z: -1.6, hw: 2.35, hd: 0.75 }, { x: 0, z: -2.4, hw: 1.5, hd: 0.4 }],
    obstacles: [[2.75, 2.55, 0.5], [-2.3, 2.72, 0.48], [-1.6, 2.98, 0.48]], spots: { door: [0, 0, 2.9] }, top: f.y + 4.3,
  };
}
/** Step 3, the stone ice house: thick walls and crow-stepped gables, a porch that makes the doorway double, and a slate-roofed bay with the packing bench. */
function icehouseStone(K, f) {
  const P = K.P, seed = 117, x1 = 2.1, z0 = -2.1, z1 = 1.5, hy = 3.0, T = { tints: [lin('#b5ad9b'), lin('#c4b698'), lin('#9da09c')], bw: 0.8, ch: 0.38 };
  // walls on a wider foot, long and short stones at the corners
  icenetBlock(P, 0, (z0 + z1) / 2 - 0.26, 2 * x1 + 0.34, z1 - z0 - 0.18, -0.6, 0.5, seed, { ...T, bw: 1.0, skip: 'f' }); P.box(0, 0.54, (z0 + z1) / 2 - 0.27, 2 * x1 + 0.4, 0.09, z1 - z0 - 0.14, PAL.stoneL);
  for (const s of [-1, 1]) { icenetBlock(P, s * 1.41, z1 - 0.09, 1.72, 0.52, -0.6, 0.5, seed + 70 + s, { ...T, bw: 1.0, skip: 'b' }); P.box(s * 1.42, 0.54, z1 - 0.075, 1.76, 0.09, 0.55, PAL.stoneL); }   // (the foot stops at the doorway)
  P.push(0, 0, z1); icenetStoneFace(P, 2 * x1, 0.58, hy, [{ u0: -0.55, u1: 0.55, v0: 0.58, v1: 2.1, dp: 0.16 }], seed, T); P.pop(); P.push(0, 0, z0, Math.PI); icenetStoneFace(P, 2 * x1, 0.58, hy, [], seed + 1, T); P.pop();
  for (const s of [-1, 1]) { P.push(s * x1, 0, (z0 + z1) / 2, s * Math.PI / 2); icenetStoneFace(P, z1 - z0, 0.58, hy, [], seed + 3 + s, T); P.pop(); }
  for (const sx of [-1, 1]) for (const z of [z0, z1]) for (let i = 0; i < 6; i++) { const L = i % 2, y = 0.8 + i * 0.4; P.box(sx * (x1 - (L ? 0.16 : 0.06)), y, z - Math.sign(z) * (L ? 0.06 : 0.16), L ? 0.42 : 0.22, 0.36, L ? 0.22 : 0.42, icenetTone(PAL.stoneL, seed, i, sx + z, 0.2), { skip: '-y' + (sx > 0 ? '-x' : '+x') + (z > 0 ? '-z' : '+z') }); }
  // crow-stepped gables, front and back
  for (const z of [z0 + 0.24, z1 - 0.24]) for (let i = 0; i < 5; i++) {
    const w = 2 * (2.25 - i * 0.44), y = hy + i * 0.46; icenetBlock(P, 0, z, w, 0.48, y, y + 0.47, seed + i + (z > 0 ? 20 : 30), { ...T, bw: 0.75, ch: 0.47 });
    for (const s of i < 4 ? [-1, 1] : [0]) P.box(s * (w / 2 - 0.2), y + 0.5, z, s ? 0.52 : w + 0.12, 0.1, 0.62, icenetTone(PAL.stoneL, seed, i, s + z, 0.15), { skip: '-y' });
  }
  for (const s of [-1, 1]) P.box(s * 2.18, hy, z1 - 0.24, 0.36, 0.16, 0.62, PAL.stoneL);
  P.lathe(0, 5.32, z1 - 0.24, [[0.12, 0], [0.09, 0.1], [0.17, 0.24], [0.12, 0.4], [0, 0.46]], 7, PAL.stoneL);
  const slate = (sd, o) => icenetShingle(lin('#55616c'), sd, { row: 0.42, cw: 0.6, jit: 0.05, under: WOOD_D, ridge: (i) => icenetTone(lin('#6d7378'), sd, i, 2), ...o });
  P.push(0, 0, (z0 + z1) / 2, Math.PI / 2); icenetRoof(P, z1 - z0 - 0.94, 2 * x1, hy + 0.03, 2.0, slate(seed, { oe: 0.36, ov: 0.02 })); P.pop();
  // the cowl on the ridge
  P.push(0, 4.85, -0.3); P.box(0, 0.2, 0, 0.84, 0.5, 0.84, icenetTone(IN_DRIFT_D, 1, 1)); for (const x of [-0.34, 0.34]) for (const z of [-0.34, 0.34]) P.box(x, 0.72, z, 0.09, 0.56, 0.09, IN_DRIFT_D); P.box(0, 0.7, 0, 0.5, 0.5, 0.5, lin('#22201e'));
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { P.box(0, 0.52 + i * 0.13, s * 0.35, 0.62, 0.1, 0.025, IN_DRIFT, { rx: s * 0.55, skip: '-x+x' + (s > 0 ? '-z' : '+z') }); P.box(s * 0.35, 0.52 + i * 0.13, 0, 0.025, 0.1, 0.62, IN_DRIFT, { rz: -s * 0.55, skip: '-z+z' + (s > 0 ? '-x' : '+x') }); }
  P.push(0, 0, 0, Math.PI / 4); P.lathe(0, 0.98, 0, [[0, 0], [0.76, 0], [0.7, 0.07], [0, 0.62]], 4, (x, y) => icenetTone(lin('#55616c'), 4, Math.floor(y * 8), Math.floor(x * 4))); P.pop(); P.lathe(0, 1.56, 0, [[0.035, 0], [0.09, 0.12], [0.03, 0.24], [0, 0.42]], 6, PAL.brass); P.pop();
  // the porch: the outer doors stand open, the inner one is shut, so the cold stays in
  const pz = 3.05, pw = 1.2; for (const s of [-1, 1]) { icenetBlock(P, s * 0.99, (z1 + pz) / 2, 0.42, pz - z1, -0.6, 2.35, seed + 50 + s, { ...T, bw: 0.85, skip: 'bf' }); icenetBlock(P, s * 0.93, pz - 0.14, 0.58, 0.36, -0.6, 2.2, seed + 54 + s, { ...T, bw: 0.6, skip: 'b' }); }
  P.box(0, 2.3, pz - 0.12, 2.36, 0.27, 0.46, PAL.stoneL); const gt = (i) => 2.47 + (pw - Math.abs(i)) * 0.88;
  for (let i = 0; i < 6; i++) { const a = -pw + i * 0.4, b = a + 0.4; P.quad([a, 2.45, pz - 0.02], [b, 2.45, pz - 0.02], [b, gt(b), pz - 0.02], [a, gt(a), pz - 0.02], icenetTone(T.tints[i % 3], seed, i, 4)); }
  P.push(0, 2.95, pz); for (let k = 0; k < 3; k++) P.box(0, 0, 0.02, 0.46, 0.06, 0.07, PAL.stoneL, { rz: k * Math.PI / 3 }); P.pop();   // a carved ice star
  P.push(0, 0, (z1 + pz) / 2 + 0.1, Math.PI / 2); icenetRoof(P, pz - z1 + 0.05, 2 * pw, 2.42, 1.06, slate(seed + 2, { oe: 0.24, ov: 0.14 })); P.pop();
  icenetFlags(P, -0.8, 0.8, z1 - 0.05, pz + 0.05, 0.02, seed + 4); icenetFlags(P, -0.75, 0.75, pz + 0.1, pz + 1.5, -0.04, seed + 5);
  P.push(0, 0, z1 - 0.1); icenetDoor(P, -0.56, 0.56, 0.0, 2.08, DOOR_ICE, seed, { frost: f.y, t: 0.1 }); icenetFrame(P, { u0: -0.55, u1: 0.55, v0: 0, v1: 2.08 }, IN_DRIFT_D, { t: 0.14 }); P.pop();
  for (const s of [-1, 1]) { P.push(s * 0.68, 0, pz + 0.04, s > 0 ? -Math.PI / 2 - 0.16 : Math.PI / 2 + 0.16); const u0 = s > 0 ? 0 : -0.64; icenetDoor(P, u0, u0 + 0.64, 0.02, 2.04, DOOR_ICE, seed + s, { t: 0.06, ring: s, back: true }); P.box(u0 + 0.32, 1.03, -0.05, 0.56, 1.9, 0.05, lin('#c9a860')); P.pop(); }   // cork on their inner side
  icenetLamp(K, f, 0, 2.02, 2.35, {});
  { const c = [0, 0, 0], a = mulc(PAL.glow, 0.5), b = mulc(PAL.glow, 0.42); K.Wl.tag = 1; K.Wl.gquad([-0.78, 0.07, z1 + 0.05], [0.78, 0.07, z1 + 0.05], [0.62, 0.07, pz], [-0.62, 0.07, pz], c, c, c, c, a, a, b, b); K.Wl.gquad([-0.62, 0.05, pz], [0.62, 0.05, pz], [1.0, 0.04, pz + 1.9], [-1.0, 0.04, pz + 1.9], c, c, c, c, b, b, c, c); }   // it falls out through the open doors
  // the packing bay on the lee side: a hatch in the wall, a chute, the bench with its trough of crushed ice
  const bx = 4.15, bz0 = -1.75, bz1 = 1.3;
  for (const z of [bz0 + 0.1, -0.2, bz1 - 0.1]) { P.box(bx - 0.08, 1.0, z, 0.17, 2.7, 0.17, IN_DRIFT_D); P.box(bx - 0.08, 0.1, z, 0.34, 0.5, 0.34, PAL.stone); P.beam([bx - 0.08, 1.85, z], [bx - 0.6, 2.42, z], 0.09, IN_DRIFT_D); P.beam([x1, 2.86, z], [bx + 0.05, 2.27, z], 0.12, IN_DRIFT_D); }
  P.box(bx - 0.08, 2.3, (bz0 + bz1) / 2, 0.16, 0.16, bz1 - bz0 + 0.3, IN_DRIFT_D); icenetSlope(P, [bx + 0.35, 2.24, bz1 + 0.25], [bx + 0.35, 2.24, bz0 - 0.25], [x1 - 0.02, 2.95, bz0 - 0.25], [x1 - 0.02, 2.95, bz1 + 0.25], slate(seed + 6));
  icenetFlags(P, x1 + 0.15, bx, bz0, bz1 + 0.1, 0.0, seed + 7);
  P.push((x1 + bx) / 2, 0, bz0, 0); icenetBoards(P, bx - x1, -0.2, (u) => 2.45 - u * 0.3, [], IN_DRIFT, seed + 8, { foot: f.y }); P.pop(); P.box((x1 + bx) / 2 + 0.1, 1.5, bz0 + 0.17, 1.7, 0.05, 0.28, IN_DRIFT_D); for (const [x, c] of [[2.7, 1], [3.05, 5], [3.7, 3]]) P.lathe(x, 1.52, bz0 + 0.17, [[0.09, 0], [0.11, 0.12], [0.07, 0.24], [0.08, 0.28], [0, 0.28]], 6, [lin('#8a5a3a'), lin('#5f7f86'), lin('#c9b48a')][c % 3]);
  P.push(x1, 0, -0.65, Math.PI / 2); P.box(0, 1.62, 0.03, 0.78, 0.74, 0.1, PAL.stoneL); icenetDoor(P, -0.29, 0.29, 1.32, 1.92, DOOR_ICE, seed + 9, { t: 0.1 }); P.pop(); P.box(x1 + 0.3, 1.22, -0.65, 0.62, 0.05, 0.5, IN_DRIFT, { rz: -0.32 });
  const wx = x1 + 0.48, wz = -0.25, wl = 2.3; P.box(wx, 0.86, wz, 0.74, 0.08, wl, lin('#a8794c')); for (const z of [wz - wl / 2 + 0.15, wz + wl / 2 - 0.15]) for (const x of [-0.28, 0.28]) P.box(wx + x, 0.4, z, 0.09, 0.86, 0.09, IN_DRIFT_D); P.box(wx, 0.28, wz, 0.6, 0.05, wl - 0.2, IN_DRIFT_D);
  for (const s of [-1, 1]) { P.box(wx + s * 0.31, 0.97, wz - 0.36, 0.05, 0.16, 1.4, IN_DRIFT_D); P.box(wx, 0.97, wz - 0.36 + s * 0.7, 0.66, 0.16, 0.05, IN_DRIFT_D); }
  P.box(wx, 0.95, wz - 0.36, 0.58, 0.12, 1.34, icehouseIce(2)); for (let i = 0; i < 8; i++) P.box(wx - 0.2 + 0.4 * hash(i, 1, seed), 1.03, wz - 0.95 + 1.2 * hash(i, 2, seed), 0.15, 0.09, 0.15, icehouseIce(i), { skip: '-y', ry: i, rx: i * 0.7 });
  for (let i = 0; i < 4; i++) { P.push(wx + 0.05 * (i % 2), 1.08, wz - 0.75 + i * 0.27, Math.PI / 2 + 0.2 * (hash(i, seed) - 0.5)); const c = [lin('#7f9fb0'), lin('#c98a6a'), lin('#8fa58a')][i % 3]; P.beam([0, 0, -0.2], [0, 0.01, 0.15], 0.1, c, 0.06); P.quad([-0.08, 0.01, 0.27], [0.08, 0.01, 0.27], [0.03, 0.02, 0.14], [-0.03, 0.02, 0.14], mulc(c, 0.8)); P.pop(); }
  const FB = (x, y, z, r, i) => { P.push(x, y, z, r); Kit.prop.fishBox(P, i); P.pop(); }; FB(wx, 0.9, 0.62, 0.1, 8); FB(3.55, 0.0, -1.35, 0, 1); FB(3.57, 0.22, -1.34, 0.08, 2); FB(3.53, 0.44, -1.36, -0.05, 9); FB(3.56, 0.66, -1.34, 0.1, 5); FB(wx, 0.3, -0.7, 0.06, 4); FB(wx, 0.3, 0.1, -0.05, 3);
  P.box(3.6, 2.42, 1.0, 0.03, 0.3, 0.03, PAL.iron); P.box(3.6, 2.2, 1.0, 0.12, 0.24, 0.05, PAL.brass); P.lathe(3.6, 1.72, 1.0, [[0, 0], [0.2, 0.05], [0.22, 0.1], [0.18, 0.08], [0, 0.03]], 8, PAL.brass); for (const s of [-1, 1]) icenetPole(P, [3.6 + s * 0.2, 1.8, 1.0], [3.6, 2.09, 1.0], 0.008, 0.008, PAL.iron, 3);   // the hanging scale
  icenetLamp(K, f, 3.35, 2.0, -0.2, { r: 2.0, s: 0.6, floor: true });
  // the weather side: two buttresses, a drain, a turfed bank left from the old store behind
  for (const z of [-1.55, 0.95]) { const a = -x1, b = -x1 - 0.75, S = icenetStone(seed + 60), y = [-0.6, 0.6, 2.1]; P.push(0, 0, z); P.box((a + b) / 2, 0.0, 0, 0.75, 1.2, 0.56, S(1, 0.6)); P.quad([b, y[1], 0.28], [a, y[1], 0.28], [a, y[2], 0.28], [a - 0.2, y[2], 0.28], S(2, 1)); P.quad([a, y[1], -0.28], [b, y[1], -0.28], [a - 0.2, y[2], -0.28], [a, y[2], -0.28], S(3, 1)); for (let i = 0; i < 4; i++) { const t = i / 4, u = t + 0.25, X = (k) => b + (a - 0.2 - b) * k, Y = (k) => y[1] + (y[2] - y[1]) * k; P.quad([X(t), Y(t), -0.3], [X(t), Y(t), 0.3], [X(u), Y(u), 0.3], [X(u), Y(u), -0.3], icenetTone(PAL.stoneL, seed, i, 7)); } P.box(a - 0.08, y[2] + 0.04, 0, 0.34, 0.1, 0.66, PAL.stoneL); P.pop(); }
  P.box(-x1 - 0.2, 0.3, -0.3, 0.3, 0.12, 0.26, PAL.stoneL); P.box(-x1 - 0.3, 0.36, -0.3, 0.22, 0.05, 0.14, lin('#1d2426')); P.lathe(-x1 - 0.62, -0.2, -0.3, [[0.34, 0], [0.36, 0.32], [0.27, 0.34], [0.25, 0.25], [0, 0.25]], 9, (x, y) => (y > f.y + 0.03 && y < f.y + 0.07 ? lin('#6fb0ba') : icenetTone(PAL.stone, seed, Math.round(x * 4), 2)));
  { const y = 1.7; P.push(-x1, 0, -0.3, -Math.PI / 2); P.box(0, y, 0.03, 0.72, 0.62, 0.1, PAL.stoneL); P.box(0, y, 0.07, 0.44, 0.36, 0.05, lin('#1d2022')); for (let i = -1; i < 2; i++) P.box(i * 0.13, y, 0.1, 0.035, 0.38, 0.03, PAL.iron); P.pop(); }
  const hb = (x, z) => 1.35 * Math.cos(Math.min(1, Math.max(0, -(z - z0) / 1.45)) * Math.PI / 2) * Math.pow(Math.max(0, Math.cos(Math.min(1, Math.abs(x + 0.2) / 2.9) * Math.PI / 2)), 0.85) - 0.12;
  icehouseTurf(K, f, hb, -3.0, 2.6, z0 - 1.6, z0 - 0.1, seed + 1, 10, 4, 14);
  icehouseSledge(P, -2.2, 2.75, 0.5);
  return {
    boxes: [{ x: 0, z: (z0 + z1) / 2, hw: x1 + 0.17, hd: (z1 - z0) / 2 + 0.1 }, { x: -0.99, z: 2.28, hw: 0.24, hd: 0.78 }, { x: 0.99, z: 2.28, hw: 0.24, hd: 0.78 }, { x: -0.78, z: pz + 0.36, hw: 0.07, hd: 0.33 }, { x: 0.78, z: pz + 0.36, hw: 0.07, hd: 0.33 },
      { x: (x1 + bx) / 2, z: bz0, hw: (bx - x1) / 2, hd: 0.1 }, { x: wx, z: wz, hw: 0.37, hd: wl / 2 }, { x: 3.55, z: -1.38, hw: 0.3, hd: 0.22 }, { x: -2.48, z: -1.55, hw: 0.4, hd: 0.3 }, { x: -2.48, z: 0.95, hw: 0.4, hd: 0.3 }, { x: -0.2, z: z0 - 0.5, hw: 2.2, hd: 0.55 }],
    obstacles: [[bx - 0.08, bz0 + 0.1, 0.14], [bx - 0.08, -0.2, 0.14], [bx - 0.08, bz1 - 0.1, 0.14], [-x1 - 0.62, -0.3, 0.3], [-2.37, 2.45, 0.46], [-2.0, 3.1, 0.46]],
    walk: [{ x0: -0.8, x1: 0.8, z0: z1, z1: pz + 0.05, y: 0.02 }, { x0: x1, x1: bx, z0: bz0, z1: bz1 + 0.1, y: 0.0 }], spots: { door: [0, 0, 4.1], bench: [3.4, 0, 0.1] }, top: f.y + 7,
  };
}
/** A plain pitched roof for the far versions, ridge along x: two slopes and two gable ends (6 triangles). */
function icenetShellRoof(P, W, D, y, rh, col, wall, oe = 0.35, ov = 0.3) {
  const a = D / 2, sl = rh / a, L = W / 2 + ov, ye = y - oe * sl, y1 = y + rh, z = a + oe;
  P.quad([-L, ye, z], [L, ye, z], [L, y1, 0], [-L, y1, 0], col); P.quad([L, ye, -z], [-L, ye, -z], [-L, y1, 0], [L, y1, 0], col); P.tri([W / 2, y, a], [W / 2, y, -a], [W / 2, y1 - 0.05, 0], wall); P.tri([-W / 2, y, -a], [-W / 2, y, a], [-W / 2, y1 - 0.05, 0], wall);
}
/** A hung net for the far versions: crossed strips, so neither it nor its shadow is a solid sheet. S(u, v) with u, v 0..1. */
function icenetShellNet(P, S, n, col, t = 0.05) { for (let i = 0; i < n; i++) for (const d of [0, 1]) { const a = i / n + 0.02, b = Math.min(1, a + 0.7 / n), q = (u, v) => S(d ? 1 - u : u, v); P.quad(q(a, 0), q(a + t, 0), q(b + t, 1), q(b, 1), col); } P.quad(S(0, 0), S(1, 0), S(1, 0.09), S(0, 0.09), col); }
/** The far version (and the shadow) of the ice house, by step; its walls stand just inside the real ones, so they don't shade them. */
function icehouseShell(P, l) {
  const st = lin('#a89f8c'), sl = lin('#55616c');
  if (l === 1) { P.box(0, 0.9, -0.05, 3.4, 2.7, 2.6, IN_DRIFT_D, { skip: '-y' }); icenetShellRoof(P, 3.45, 2.8, 2.36, 1.12, THATCH, lin('#8f7a4c'), 0.42, 0.4); P.box(-2.65, 0.25, 0.75, 0.7, 0.55, 0.95, ICE, { skip: '-y' }); return; }
  if (l === 2) { P.lathe(0, -0.4, -0.75, [[3.2, 0], [2.65, 1.2], [1.5, 2.4], [0, 2.95]], 8, TURF, { sz: 0.74 }); P.box(0, 1.2, 1.47, 2.8, 3.95, 0.45, st, { skip: '-y' }); P.box(0, 0.8, 1.46, 4.4, 2.6, 0.4, st, { skip: '-y' }); P.quad([-0.58, 0, 1.705], [0.58, 0, 1.705], [0.58, 2.05, 1.705], [-0.58, 2.05, 1.705], mulc(DOOR_ICE, 1.3)); return; }
  P.box(0, 1.2, -0.3, 4.1, 3.6, 3.5, st, { skip: '-y+y' }); P.push(0, 0, -0.3, Math.PI / 2); icenetShellRoof(P, 3.5, 4.1, 3.03, 2.05, sl, st, 0.32, 0.02); P.pop(); for (const z of [-1.86, 1.26]) P.box(0, 4.3, z, 1.7, 1.7, 0.4, st, { skip: '-y' });
  P.box(0, 0.9, 2.28, 2.3, 3.0, 1.4, st, { skip: '-y-z' }); P.quad([-0.6, 0, 2.99], [0.6, 0, 2.99], [0.6, 2.05, 2.99], [-0.6, 2.05, 2.99], DOOR_ICE); P.push(0, 0, 2.35, Math.PI / 2); icenetShellRoof(P, 1.55, 2.4, 2.42, 1.08, sl, st, 0.2, 0.12); P.pop(); P.box(0, 5.4, -0.3, 0.72, 1.2, 0.72, IN_DRIFT_D, { skip: '-y' }); P.quad([4.45, 2.26, 1.5], [4.45, 2.26, -1.95], [2.08, 2.97, -1.95], [2.08, 2.97, 1.5], sl);
}

// ───────────── the net loft ─────────────
/** Boards on a gable or a wall from y0 up to a ridge line: the height at u for a roof of half span a, eaves y, rise rh. */
const netloftGable = (a, y, rh) => (u) => y + rh * Math.max(0, 1 - Math.abs(u) / a);
/** An outside stair along the right-hand wall (x0..x1), climbing from z0 toward the back to a landing z1..z2 at height top: treads, strings, a rail. Returns its walk rectangles and boxes. */
function netloftStair(P, x0, x1, z0, z1, z2, top, col, seed) {
  const n = Math.round(top / 0.27), run = (z0 - z1) / (n - 1), rise = top / n, cx = (x0 + x1) / 2, w = x1 - x0, walk = [];
  for (let i = 0; i < n - 1; i++) { const z = z0 - run * (i + 0.5), y = rise * (i + 1); P.box(cx, y - 0.035, z, w, 0.07, run + 0.04, icenetTone(col, seed, i, 1), {}); walk.push({ x0, x1, z0: z - run / 2, z1: z + run / 2, y }); }
  P.box(cx, -0.1, z0 + 0.22, w + 0.16, 0.38, 0.46, PAL.stoneL); walk.push({ x0, x1, z0, z1: z0 + 0.45, y: 0.09 });   // a stone to step up from
  for (const x of [x0 + 0.04, x1 - 0.02]) P.beam([x, 0.02, z0 + 0.12], [x, top - 0.12, z1], 0.07, WOOD_D, 0.24);
  const m = Math.round((z1 - z2) / 0.3); for (let i = 0; i < m; i++) P.box(cx, top - 0.04, z1 - (z1 - z2) * (i + 0.5) / m, w + 0.06, 0.08, (z1 - z2) / m - 0.02, icenetTone(col, seed, i, 3)); walk.push({ x0, x1, z0: z2, z1, y: top });
  for (const z of [z1 - 0.06, z2 + 0.06]) { P.box(x1 - 0.06, top / 2 - 0.2, z, 0.14, top + 0.3, 0.14, WOOD_D); P.box(cx, top - 0.14, z, w, 0.14, 0.1, WOOD_D); } P.beam([x1 - 0.06, 0.1, z1 - 0.1], [x1 - 0.06, top - 0.2, z2 + 0.1], 0.07, WOOD_D);
  const xr = x1 - 0.03, H = 0.98, pts = [[z0 - 0.05, 0.25], [(z0 + z1) / 2, top / 2 + 0.1], [z1, top]]; for (const [z, y] of pts) P.box(xr, y + H / 2 - 0.1, z, 0.09, H + 0.2, 0.09, WOOD_D); P.box(xr, top + H / 2, z2 + 0.04, 0.09, H, 0.09, WOOD_D); P.box(x0 + 0.08, top + H / 2, z2 + 0.04, 0.08, H, 0.08, WOOD_D);
  for (const k of [H, 0.5]) { P.beam([xr, pts[0][1] + k, pts[0][0]], [xr, top + k, z1], 0.07, col); P.box(xr, top + k, (z1 + z2) / 2, 0.07, 0.07, z1 - z2, col); P.box(cx, top + k, z2 + 0.04, w, 0.07, 0.07, col); }
  return { walk, boxes: [{ x: x1 + 0.06, z: (z0 + z2) / 2, hw: 0.08, hd: (z0 - z2) / 2 }, { x: cx, z: z2 - 0.06, hw: w / 2 + 0.1, hd: 0.08 }] };
}
/** A lit room seen through a wide opening: a back wall that glows at night, ceiling, floor and ends, u0..u1, v0..v1, depth dp behind the z = 0 plane. */
function netloftRoom(K, u0, u1, v0, v1, dp, k = 1) {
  const P = K.P, d = lin('#3a2a1e'), e = lin('#5a4230'), hot = mulc(PAL.glassOnD, 0.95 * k), dim = mulc(PAL.glassOnD, 0.5 * k); K.G.tag = 1;
  K.G.gquad([u0, v0, -dp], [u1, v0, -dp], [u1, v1, -dp], [u0, v1, -dp], e, e, d, d, hot, hot, dim, dim);
  P.quad([u0, v0, 0], [u0, v0, -dp], [u0, v1, -dp], [u0, v1, 0], e); P.quad([u1, v0, -dp], [u1, v0, 0], [u1, v1, 0], [u1, v1, -dp], e); P.quad([u0, v1, 0], [u1, v1, 0], [u1, v1, -dp], [u0, v1, -dp], d); P.quad([u0, v0, 0], [u1, v0, 0], [u1, v0, -dp], [u0, v0, -dp], WOOD);
}
/** A broad shutter hinged along its top edge and propped open: at the wall face z = 0, u0..u1, its hinge at y. */
function netloftFlap(P, u0, u1, y, h, col, seed, a = 1.0) {
  P.push((u0 + u1) / 2, y, 0.05, 0, -a, 0); const w = u1 - u0, n = Math.max(3, Math.round(w / 0.3)); for (let i = 0; i < n; i++) P.box(-w / 2 + w * (i + 0.5) / n, -h / 2, 0.02, w / n - 0.015, h, 0.045, icenetTone(col, seed, i, 4, 0.3), { skip: '-y' }); for (const k of [0.18, 0.82]) P.box(0, -h * k, -0.025, w * 0.94, 0.1, 0.05, mulc(col, 0.7)); P.pop();
  const zz = Math.sin(a) * h * 0.86, yy = y - Math.cos(a) * h * 0.86; for (const u of [u0 + 0.12, u1 - 0.12]) icenetPole(P, [u, y - h + 0.03, 0.06], [u, yy, zz], 0.022, 0.022, IN_DRIFT, 4);
}
/** Floats, a coil and a pail: the small gear that lies round nets. */
function netloftGear(P, x, z, seed, y = -0.08) { P.push(x, y, z, seed); Kit.prop.coil(P, seed); P.pop(); for (let i = 0; i < 4; i++) { const a = i * 1.7 + seed; icenetFloat(P, x + Math.cos(a) * 0.62, y + 0.12, z + Math.sin(a) * 0.5, 0.13, i % 2 ? CORK : [lin('#5f9a94'), lin('#c9583f')][i >> 1]); } }
/** Step 1, the net rack: crossed driftwood spars under a ridge of thatch, small nets hung to drain on both sides. */
function netloftRack(K, f) {
  const P = K.P, seed = 121;
  for (const x of [-2.25, 0, 2.25]) for (const s of [-1, 1]) icenetPole(P, [x + s * 0.05, -0.4, s * 1.32], [x + s * 0.05, 3.75, -s * 0.24], 0.1, 0.06, icenetTone(IN_DRIFT, seed, x, s), 6);
  icenetPole(P, [-2.75, 3.1, 0], [2.75, 3.14, 0], 0.08, 0.065, IN_DRIFT_D, 6); for (const s of [-1, 1]) { icenetPole(P, [-2.6, 2.05, s * 0.6], [2.6, 2.09, s * 0.6], 0.06, 0.05, IN_DRIFT, 6); icenetPole(P, [-2.5, 0.62, s * 1.07], [2.5, 0.6, s * 1.07], 0.045, 0.045, IN_DRIFT_D, 5); }
  icenetRoof(P, 4.9, 1.7, 2.32, 0.86, icenetThatch(seed, { oe: 0.34, ov: 0.12, row: 0.4 }));
  const hang = (x0, s, W, H, sag) => (u, v) => { const t = v / H, sw = Math.abs(Math.sin(u / W * Math.PI * 2)); return [x0 + u, 2.06 - v + sag * sw * t * 0.5, s * (0.68 + 0.42 * t + 0.05 * Math.sin(u * 5) * t)]; };
  icenetNet(P, hang(-2.15, 1, 2.05, 1.6, 0.2), 2.05, 1.6, BARK, { floats: 0.4, foot: true, mesh: 0.21, t: 0.028 }); icenetNet(P, hang(0.12, 1, 1.95, 1.25, 0.3), 1.95, 1.25, NETG, { floats: 0.45, foot: true, mesh: 0.18, t: 0.028 });
  icenetNet(P, hang(-2.1, -1, 4.2, 1.5, 0.25), 4.2, 1.5, NETD, { foot: true, mesh: 0.24, t: 0.028 }); icenetRoll(P, -2.2, 2.1, 2.12, -0.62, 0.12, NETD, seed); icenetRoll(P, -2.2, -0.1, 2.13, 0.62, 0.11, BARK, seed + 1); icenetRoll(P, 0.05, 2.15, 2.12, 0.62, 0.1, NETG, seed + 2);
  // shingle to drain into, and a duckboard along the front
  for (let i = 0; i < 18; i++) { const x = -2.4 + 4.8 * hash(i, 1, seed), z = -1.1 + 2.1 * hash(i, 2, seed), r = 0.13 + 0.14 * hash(i, 3, seed); P.lathe(x, -0.14, z, [[r, 0], [r * 0.75, r * 0.55], [0, r * 0.7]], 5, icenetTone(PAL.stone, seed, i, 4, 0.5)); }
  for (const z of [1.5, 1.95]) P.box(0, -0.06, z, 3.4, 0.1, 0.09, IN_DRIFT_D); for (let i = 0; i < 11; i++) P.box(-1.6 + i * 0.32, 0.01, 1.72, 0.26, 0.05, 0.72, icenetTone(IN_DRIFT, seed, i, 6), { skip: '-y' });
  icenetBasket(P, 2.85, 1.05, 0.36, 0.46, seed, -0.08); icenetFloat(P, 2.78, 0.44, 1.05, 0.13, CORK); icenetFloat(P, 2.98, 0.43, 0.95, 0.12, lin('#c9583f')); icenetFloat(P, 2.9, 0.44, 1.22, 0.12, lin('#5f9a94'));
  P.push(-2.95, -0.08, 0.95, 0.4); Kit.prop.netHeap(P, 3); P.pop();
  icenetPole(P, [2.3, 2.08, 0.6], [2.62, 1.5, 0.75], 0.012, 0.012, PAL.rope, 3); for (let i = 0; i < 3; i++) icenetFloat(P, 2.5 + 0.05 * i, 1.72 - i * 0.2, 0.7 + 0.03 * i, 0.11, [lin('#5f9a94'), CORK, lin('#6fae9c')][i]);
  icenetLamp(K, f, -2.5, 1.72, 0.6, { r: 2.4, s: 0.4 });
  return { boxes: [{ x: 0, z: 0, hw: 2.4, hd: 1.05 }], obstacles: [[2.85, 1.05, 0.34], [-2.95, 0.95, 0.5]], walk: [{ x0: -1.75, x1: 1.75, z0: 1.38, z1: 2.08, y: 0.03 }], spots: { rack: [0.4, 0, 1.75], door: [0, 0, 2.4] }, top: f.y + 4 };
}
/** Step 2, the mending loft: a stone store below, a boarded room jettied out over it with three broad shutters, a stair to its door, drying poles at the side. */
function netloftMending(K, f) {
  const P = K.P, seed = 123, x1 = 2.6, z0 = -1.95, z1 = 1.75, zj = 2.25, y1 = 2.6, ye = 4.75, SH = lin('#3f7f86'), BD = lin('#8d7658');
  // ground floor: stone, a door in the middle and a window on each side
  const qs = [{ u0: -0.55, u1: 0.55, v0: 0, v1: 2.08, dp: 0.25 }, { u0: -2.05, u1: -1.25, v0: 0.95, v1: 1.85, dp: 0.22 }, { u0: 1.25, u1: 2.05, v0: 0.95, v1: 1.85, dp: 0.22 }];
  P.push(0, 0, z1); K.G.push(0, 0, z1); icenetStoneFace(P, 2 * x1, -0.5, y1, qs, seed); for (const q of qs.slice(1)) icenetWindow(K, q, IN_DRIFT_D, { dp: 0.16 }); P.pop(); K.G.pop();
  P.push(0, 0, z1 - 0.22); icenetDoor(P, -0.55, 0.55, 0.02, 2.06, SH, seed); P.pop(); P.push(0, 0, z1); icenetFrame(P, qs[0], IN_DRIFT_D, { t: 0.13 }); P.pop(); P.box(0, -0.02, z1 + 0.16, 1.5, 0.16, 0.6, PAL.stoneL);
  { const q = { u0: -1.45, u1: -0.75, v0: 1.1, v1: 1.8, dp: 0.22 }; pushAll(K, 0, 0, z0, Math.PI); icenetStoneFace(P, 2 * x1, -0.5, y1, [q], seed + 1); icenetWindow(K, q, IN_DRIFT_D, { dp: 0.16 }); popAll(K); }   // the back looks on the path from the smokehouse
  for (const s of [-1, 1]) { P.push(s * x1, 0, (z0 + z1) / 2, s * Math.PI / 2); icenetStoneFace(P, z1 - z0, -0.5, y1, [], seed + 2 + s); P.pop(); }
  // the loft floor on its joists, jettied over the front on brackets
  P.box(0, y1 + 0.06, (z0 + zj) / 2, 2 * x1 + 0.16, 0.18, zj - z0 + 0.16, WOOD_D); for (let i = 0; i < 7; i++) P.box(-2.4 + i * 0.8, y1 - 0.09, (z1 + zj) / 2 + 0.06, 0.13, 0.15, zj - z1 + 0.2, WOOD_D); for (const x of [-2.4, -0.8, 0.8, 2.4]) P.beam([x, 1.98, z1 + 0.03], [x, y1 - 0.1, zj], 0.11, WOOD_D);
  // the boarded room: three broad openings to the front with their shutters propped up, the bench and the nets inside
  const yb = y1 + 0.14, ov = [[-2.3, -0.9], [-0.7, 0.7], [0.9, 2.3]].map(([u0, u1]) => ({ u0, u1, v0: 3.35, v1: 4.45 }));
  pushAll(K, 0, 0, zj); icenetBoards(P, 2 * x1, yb, ye, ov, BD, seed); for (const q of ov) { icenetFrame(P, q, WOOD_D, { sill: true }); netloftRoom(K, q.u0 - 0.1, q.u1 + 0.1, 3.0, 4.6, 1.15); netloftFlap(P, q.u0 - 0.03, q.u1 + 0.03, 4.52, 1.12, SH, seed + q.u0, 1.05); }
  for (const q of ov) { P.box((q.u0 + q.u1) / 2, 3.4, -0.36, 1.55, 0.07, 0.6, lin('#b58a58')); } popAll(K);
  icenetNet(P, (u, v) => [-2.25 + u, 4.5 - v, zj - 0.95 + 0.15 * Math.sin(u * 3)], 1.35, 0.95, BARK, { mesh: 0.2, seg: 1.2 }); icenetNet(P, (u, v) => [0.95 + u, 4.5 - v, zj - 0.95 + 0.15 * Math.sin(u * 2)], 1.3, 0.95, NETG, { mesh: 0.2, seg: 1.2 });
  icenetNet(P, (u, v) => { const t = Math.min(1, v / 0.55); return [-0.6 + u * 1.0, 3.47 - Math.max(0, v - 0.45) * 0.95, zj - 0.5 + (v < 0.5 ? v * 1.24 : 0.62) + 0.01 * t]; }, 1.15, 1.15, BARK, { mesh: 0.17, floats: 0.3, seg: 0.3, head: false, foot: true });   // a net over the bench, hanging out over the sill
  for (const [x, c] of [[-1.9, CORK], [-1.65, lin('#c9583f')], [1.4, lin('#5f9a94')], [1.75, CORK]]) icenetFloat(P, x, 3.55, zj - 0.3, 0.11, c);
  // sides and back; the ridge runs along the front
  const a = (zj - z0) / 2, zc = (zj + z0) / 2, rh = 1.75, G = netloftGable(a, ye, rh);
  const lw = { u0: -0.45, u1: 0.45, v0: 3.45, v1: 4.45 }, ld = { u0: 1.2, u1: 2.0, v0: yb + 0.02, v1: 4.62 };
  pushAll(K, -x1, 0, zc, -Math.PI / 2); icenetBoards(P, 2 * a, yb, G, [lw], BD, seed + 4, { peak: true }); icenetWindow(K, lw, IN_DRIFT_D); popAll(K);
  pushAll(K, x1, 0, zc, Math.PI / 2); icenetBoards(P, 2 * a, yb, G, [ld], BD, seed + 5, { peak: true }); P.push(0, 0, -0.1); icenetDoor(P, ld.u0, ld.u1, ld.v0, ld.v1, SH, seed + 6); P.pop(); icenetFrame(P, ld, WOOD_D); const pk = { u0: -0.28, u1: 0.28, v0: 5.05, v1: 5.6 }; P.box(0, 5.32, 0.02, 0.66, 0.66, 0.08, WOOD_D); K.G.push(0, 0, 0.12); icenetWindow(K, pk, IN_DRIFT_D); K.G.pop(); popAll(K);
  const bo = [{ u0: -1.7, u1: -0.5, v0: 3.4, v1: 4.4 }, { u0: 0.7, u1: 1.6, v0: 3.45, v1: 4.35 }]; pushAll(K, 0, 0, z0, Math.PI); icenetBoards(P, 2 * x1, yb, ye, bo, BD, seed + 7); netloftRoom(K, -1.8, -0.4, 3.1, 4.55, 0.7); icenetFrame(P, bo[0], WOOD_D, { sill: true }); netloftFlap(P, -1.73, -0.47, 4.47, 1.02, SH, seed + 8, 0.95); icenetWindow(K, bo[1], IN_DRIFT_D); popAll(K);
  for (const sx of [-1, 1]) for (const z of [z0, zj]) P.box(sx * x1, (yb + ye) / 2, z, 0.17, ye - yb, 0.17, WOOD_D);
  P.push(0, 0, zc); icenetRoof(P, 2 * x1, 2 * a, ye - 0.02, rh, icenetShingle(lin('#7d6a55'), seed, { row: 0.5, cw: 0.62, oe: 0.42, ov: 0.36, moss: 0.12 })); P.pop();
  const st = netloftStair(P, x1 + 0.06, x1 + 1.16, z1 + 0.35, -0.72, -1.95, yb + 0.04, lin('#a5865f'), seed);
  // drying poles: two tall masts and spars from the gable, long nets hung over them well above your head
  for (const z of [-1.35, 1.35]) { icenetPole(P, [-4.05, -0.5, z], [-4.05, 4.55, z], 0.1, 0.07, IN_DRIFT, 6); icenetPole(P, [-4.45, 4.3, z], [-x1 + 0.1, 4.42, z], 0.06, 0.055, IN_DRIFT, 5); P.beam([-4.05, 3.7, z], [-3.6, 4.32, z], 0.07, IN_DRIFT_D); }
  for (const x of [-3.95, -3.3]) icenetPole(P, [x, 4.42, -1.85], [x, 4.42, 1.85], 0.05, 0.05, IN_DRIFT, 5);
  const side = (x, z, W, H) => (u, v) => [x + 0.07 * Math.sin(u * 3 + v), 4.4 - v + 0.18 * Math.abs(Math.sin(u / W * Math.PI * 1.5)) * v / H, z + u]; icenetNet(P, side(-3.98, -1.6, 3.2, 1.9), 3.2, 1.9, NETG, { floats: 0.45, foot: true, mesh: 0.27, seg: 1, t: 0.03 }); icenetNet(P, side(-3.28, -1.5, 2.2, 1.5), 2.2, 1.5, BARK, { foot: true, mesh: 0.25, t: 0.028 });
  P.push(-3.95, 4.46, 0, Math.PI / 2); icenetRoll(P, -1.6, 1.6, 0, 0, 0.11, NETG, seed); P.pop();
  P.push(-1.95, -0.08, 2.75, 0.3); Kit.prop.netHeap(P, 4); P.pop(); icenetBasket(P, 1.75, 2.15, 0.34, 0.45, seed, -0.08); for (let i = 0; i < 4; i++) icenetFloat(P, 1.62 + (i % 2) * 0.24, 0.42, 2.05 + (i >> 1) * 0.2, 0.12, [CORK, lin('#5f9a94'), lin('#c9583f'), CORK][i]); P.push(3.35, -0.08, -1.35); Kit.prop.barrel(P, 4); P.pop();
  icenetFlags(P, -0.65, 0.65, z1 + 0.55, z1 + 2.4, -0.04, seed + 1);
  icenetLamp(K, f, 0.95, 2.02, zj - 0.12, { r: 3.0, s: 0.5 }); icenetPole(P, [x1, yb + 2.7, -1.05], [x1 + 0.32, yb + 2.7, -1.05], 0.02, 0.02, PAL.iron, 4); icenetLamp(K, f, x1 + 0.3, yb + 2.3, -1.05, {});
  return { boxes: [{ x: 0, z: (z0 + z1) / 2, hw: x1 + 0.03, hd: (z1 - z0) / 2 + 0.05 }, ...st.boxes], obstacles: [[-4.05, -1.35, 0.12], [-4.05, 1.35, 0.12], [-1.95, 2.75, 0.5], [1.75, 2.15, 0.32]], walk: st.walk, spots: { door: [0, 0, 3.0], rack: [-3.4, 0, 0.6] }, top: f.y + 7.5 };
}
/** Step 3, the full net loft: tarred and tall with its gable to the landing, a hoist beam and tackle over the front, and a clear open floor you can walk in on with a whole net spread out. */
function netloftFull(K, f) {
  const P = K.P, seed = 127, x1 = 2.95, z0 = -2.35, z1 = 2.2, y1 = 2.85, ye = 5.35, rh = 2.75, BD = TARRED, DR = NET_BLUE, TR = lin('#c6b592'), G = netloftGable(x1, ye, rh), inside = lin('#8a6c4a');
  const big = { u0: -1.45, u1: 1.45, v0: 0, v1: 2.5 }, loft = { u0: -0.8, u1: 0.8, v0: 3.15, v1: 5.05 }, wl = { u0: -2.45, u1: -1.75, v0: 3.6, v1: 4.6 }, wr = { u0: 1.75, u1: 2.45, v0: 3.6, v1: 4.6 }, eye = { u0: -0.36, u1: 0.36, v0: 5.75, v1: 6.4 };
  // stone footing and floor
  for (const s of [-1, 1]) P.box(s * x1, -0.15, (z0 + z1) / 2, 0.36, 0.7, z1 - z0 + 0.36, icenetTone(PAL.stone, seed, s)); P.box(0, -0.15, z0, 2 * x1, 0.7, 0.36, PAL.stone); for (const s of [-1, 1]) P.box(s * 2.25, -0.15, z1, 1.5, 0.7, 0.36, icenetTone(PAL.stone, seed, s, 1));
  for (let i = 0; i < 11; i++) P.box(-x1 + 2 * x1 * (i + 0.5) / 11, -0.02, (z0 + z1) / 2 + 0.06, 2 * x1 / 11 - 0.015, 0.1, z1 - z0 + 0.25, icenetTone(lin('#b39468'), seed, i, 9, 0.22), { skip: '-y' });
  P.box(0, -0.12, z1 + 0.62, 3.1, 0.2, 0.85, PAL.stoneL);
  // the front gable
  pushAll(K, 0, 0, z1); icenetBoards(P, 2 * x1, 0.18, G, [big, loft, wl, wr, eye], BD, seed, { peak: true, inside, vary: 0.5, foot: f.y }); icenetFrame(P, big, TR, { t: 0.14 }); icenetFrame(P, loft, TR, { t: 0.12, sill: true }); for (const q of [wl, wr, eye]) icenetWindow(K, q, TR); netloftRoom(K, loft.u0 - 0.15, loft.u1 + 0.15, 3.0, 5.1, 1.3); icenetPole(P, [-1, 4.85, -0.7], [1, 4.8, -0.7], 0.05, 0.05, IN_DRIFT_D, 5); icenetNet(P, (u, v) => [-0.85 + u, 4.8 - v, -0.7 + 0.1 * Math.sin(u * 4)], 0.95, 1.2, BARK, { mesh: 0.24, seg: 1.5, head: false }); for (let i = 0; i < 3; i++) icenetFloat(P, 0.38 + 0.13 * (i % 2), 4.55 - i * 0.25, -0.7, 0.12, [CORK, lin('#5f9a94'), lin('#c9583f')][i]); popAll(K);
  // ground doors folded back on the wall, loft doors beside their opening
  for (const s of [-1, 1]) { P.push(s * 2.2, 0, z1 + 0.07); icenetDoor(P, -0.68, 0.68, 0.06, 2.5, DR, seed + s, { ring: s, t: 0.07 }); P.beam([-0.6 * s, 0.5, 0.11], [0.6 * s, 2.0, 0.11], 0.12, mulc(DR, 0.75), 0.03); P.pop(); P.push(s * 0.88, 0, z1 + 0.08, -s * 0.95); const u0 = s > 0 ? 0 : -0.76; icenetDoor(P, u0, u0 + 0.76, 3.17, 5.03, DR, seed + 3 + s, { ring: s, t: 0.06, back: true }); P.pop(); }
  // sides, back
  const zc = (z0 + z1) / 2, a = (z1 - z0) / 2, sw = [{ u0: -1.5, u1: -0.7, v0: 3.6, v1: 4.6 }, { u0: 0.7, u1: 1.5, v0: 3.6, v1: 4.6 }], ld = { u0: 1.25, u1: 2.05, v0: y1 + 0.14, v1: 4.9 }, rw = [{ u0: -1.6, u1: -0.8, v0: 3.6, v1: 4.6 }, ld];
  pushAll(K, -x1, 0, zc, -Math.PI / 2); icenetBoards(P, 2 * a, 0.18, ye, sw, BD, seed + 4, { inside, vary: 0.5 }); for (const q of sw) icenetWindow(K, q, TR); popAll(K);
  pushAll(K, x1, 0, zc, Math.PI / 2); icenetBoards(P, 2 * a, 0.18, ye, rw, BD, seed + 5, { inside, vary: 0.5, foot: f.y }); icenetWindow(K, rw[0], TR); P.push(0, 0, -0.1); icenetDoor(P, ld.u0, ld.u1, ld.v0, ld.v1, DR, seed + 6); P.pop(); icenetFrame(P, ld, TR); popAll(K);
  const bg = { u0: -1.0, u1: 1.0, v0: 3.5, v1: 4.7 }, bl = { u0: -0.45, u1: 0.45, v0: 1.1, v1: 1.95 }; pushAll(K, 0, 0, z0, Math.PI); icenetBoards(P, 2 * x1, 0.18, G, [bg, bl], BD, seed + 7, { peak: true, inside, vary: 0.5, foot: f.y }); netloftRoom(K, -1.1, 1.1, 3.2, 4.8, 0.9); icenetFrame(P, bg, TR, { sill: true }); netloftFlap(P, -1.03, 1.03, 4.78, 1.22, DR, seed + 8, 1.0); icenetWindow(K, bl, TR); popAll(K);
  for (const sx of [-1, 1]) for (const z of [z0, z1]) P.box(sx * x1, ye / 2, z, 0.18, ye, 0.18, WOOD_D); P.box(0, y1 + 0.02, z1 + 0.03, 2 * x1 + 0.1, 0.14, 0.12, TR);
  P.push(0, 0, zc, Math.PI / 2); const top = icenetRoof(P, 2 * a, 2 * x1, ye - 0.02, rh, { ...icenetShingle(NET_TILE, seed, { row: 0.6, cw: 0.8, thick: 0.07, lip: 0.06, jit: 0.03, moss: 0.07 }), oe: 0.42, ov: 0.45, verge: TR, ridge: (i) => icenetTone(lin('#844a39'), seed, i, 2) }); P.pop();
  // the ground room: beams overhead, the net spread on the boards with its tear, a bench under the wall, nets and lines hung up
  P.quad([-x1, y1 - 0.1, z0], [-x1, y1 - 0.1, z1], [x1, y1 - 0.1, z1], [x1, y1 - 0.1, z0], inside); for (const z of [-1.5, -0.1, 1.3]) P.box(0, y1 - 0.2, z, 2 * x1, 0.2, 0.18, WOOD_D);
  const tear = (u, v) => Math.hypot((u - 2.3) / 0.42, (v - 1.75) / 0.3) < 1; icenetNet(P, (u, v) => [-2.0 + u + 0.05 * Math.sin(v * 3), 0.045 + 0.012 * Math.sin(u * 4 + v * 3), -1.75 + v + 0.06 * Math.sin(u * 2.4)], 3.7, 3.0, lin('#3a5f5a'), { mesh: 0.3, floats: 0.6, foot: true, seg: 0.75, t: 0.03, gap: tear });
  for (let i = 0; i < 7; i++) { const t = i / 7 * 6.283; icenetPole(P, [0.3 + Math.cos(t) * 0.42, 0.05, 0.0 + Math.sin(t) * 0.3], [0.3 + Math.cos(t + 1) * 0.42, 0.05, Math.sin(t + 1) * 0.3], 0.018, 0.018, lin('#e07a3a'), 3); }   // the torn edge marked with bright twine
  P.box(2.6, 0.72, -0.5, 0.52, 0.08, 2.9, lin('#a8794c')); for (const z of [-1.8, -0.5, 0.8]) P.box(2.6, 0.36, z, 0.4, 0.68, 0.09, WOOD_D); for (const [z, c, r] of [[-1.5, CORK, 0.13], [-1.2, lin('#c9583f'), 0.12], [0.55, lin('#5f9a94'), 0.12]]) icenetFloat(P, 2.62, 0.76 + r, z, r, c); P.lathe(2.6, 0.76, -0.3, [[0.17, 0], [0.22, 0.06], [0.17, 0.12], [0.12, 0.06], [0.17, 0]], 7, PAL.rope);
  const wall = (z, W, H, k) => (u, v) => [-x1 + 0.2 + 0.1 * Math.abs(Math.sin(u * 2.2)) * (1 - v / H * 0.4), 2.45 - v + k * Math.abs(Math.sin(u * 1.6)) * v / H, z + u]; icenetNet(P, wall(-2.0, 1.9, 1.7, 0.2), 1.9, 1.7, BARK, { mesh: 0.26, seg: 0.9, foot: true }); icenetNet(P, wall(0.15, 1.6, 1.5, 0.3), 1.6, 1.5, NETG, { mesh: 0.26, seg: 0.9, floats: 0.4 }); P.push(-x1 + 0.2, 2.47, 0, Math.PI / 2); icenetPole(P, [-1.95, 0, 0], [2.1, 0, 0], 0.045, 0.045, IN_DRIFT, 5); P.pop();
  icenetBasket(P, -2.35, -1.95, 0.3, 0.5, seed); icenetLamp(K, f, 0, 2.2, 0.4, { r: 2.85, s: 0.8, floor: true });
  // the hoist: a beam out of the gable under its hood, blocks and a three-part tackle, a heavy wet net on the hook
  const hz = 4.25, by = 6.72; P.box(0, by, (hz + 0.5) / 2 + 0.4, 0.26, 0.3, hz - 0.5 + 0.3, WOOD_D); P.beam([0, 5.6, z1 + 0.03], [0, by - 0.12, z1 + 1.05], 0.16, WOOD_D); P.box(0, by, hz + 0.29, 0.3, 0.34, 0.08, PAL.iron); for (const z of [2.75, 3.75]) P.box(0, by, z, 0.29, 0.33, 0.07, PAL.iron);
  const bk = (y) => { P.box(0, y, hz, 0.2, 0.3, 0.14, lin('#9a6b43')); P.box(0, y, hz, 0.23, 0.09, 0.17, PAL.iron); P.box(0, y + 0.2, hz, 0.05, 0.16, 0.05, PAL.iron); }; bk(6.32); bk(4.95); for (const x of [-0.07, 0, 0.07]) icenetPole(P, [x, 5.05, hz], [x, 6.25, hz], 0.014, 0.014, PAL.rope, 3);
  icenetPole(P, [0.09, 6.3, hz], [1.62, 1.25, z1 + 0.24], 0.016, 0.016, PAL.rope, 3); P.box(1.62, 1.2, z1 + 0.2, 0.09, 0.36, 0.1, PAL.iron); P.push(1.62, 0.92, z1 + 0.2, 0, Math.PI / 2 - 0.08); P.lathe(0, 0, 0, [[0.17, 0], [0.24, 0.05], [0.17, 0.1], [0.11, 0.05], [0.17, 0]], 8, PAL.rope, { sz: 1.35 }); P.pop();
  P.box(0, 4.68, hz, 0.05, 0.26, 0.05, PAL.iron); const wet = lin('#3f4d44'); P.lathe(0, 3.15, hz, [[0, 0], [0.3, 0.08], [0.56, 0.42], [0.5, 0.8], [0.26, 1.16], [0.06, 1.42]], 8, (x, y, z) => mulc(wet, 0.7 + 0.6 * hash(Math.round(x * 6), Math.round(y * 6), Math.round(z * 6))));
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2 + 0.4, c = Math.cos(t), s = Math.sin(t); icenetPole(P, [c * 0.59, 3.58, hz + s * 0.59], [0, 4.6, hz], 0.016, 0.016, PAL.rope, 3); icenetPole(P, [c * 0.59, 3.58, hz + s * 0.59], [0, 3.13, hz], 0.016, 0.016, PAL.rope, 3); } for (let k = 0; k < 5; k++) { const t = k * 1.3; icenetFloat(P, Math.cos(t) * 0.55, 3.45 + 0.1 * k, hz + Math.sin(t) * 0.55, 0.09, k % 2 ? CORK : lin('#e8dcc0')); }
  icenetNet(P, (u, v) => [-0.42 + u * 0.8 + 0.1 * v, 3.3 - v * 0.8, hz + 0.22 * Math.sin(u * 5)], 1.0, 0.8, wet, { mesh: 0.17, seg: 1, head: false });
  // the store for spars and floats along the left, under its own slope of tiles
  const lx = -x1 - 1.15; pushAll(K, -x1 - 0.6, 0, 1.5); icenetBoards(P, 1.1, -0.2, (u) => 2.55 + u * 0.5, [], mulc(BD, 1.35), seed + 9, { foot: f.y }); popAll(K); P.push(-x1 - 0.6, 0, z0 + 0.1, Math.PI); icenetBoards(P, 1.1, -0.2, (u) => 2.55 - u * 0.5, [], mulc(BD, 1.35), seed + 10); P.pop();
  P.push(lx, 0, (1.5 + z0 + 0.1) / 2, -Math.PI / 2); icenetBoards(P, 1.5 - z0 - 0.1, -0.2, 1.0, [], mulc(BD, 1.35), seed + 11); P.pop(); for (const z of [1.45, -0.4, z0 + 0.15]) P.box(lx + 0.03, 1.1, z, 0.13, 2.45, 0.13, WOOD_D); P.box(lx + 0.03, 2.27, -0.4, 0.14, 0.14, 3.9, WOOD_D);
  icenetSlope(P, [lx - 0.28, 2.18, z0 - 0.15], [lx - 0.28, 2.18, 1.75], [-x1, 2.84, 1.75], [-x1, 2.84, z0 - 0.15], icenetShingle(NET_TILE, seed + 2, { row: 0.46, cw: 0.55, thick: 0.06, lip: 0.05, jit: 0.03, verge: TR }));
  for (let i = 0; i < 5; i++) icenetPole(P, [lx + 0.2 + (i % 3) * 0.2, 1.05 + 0.13 * (i >> 1), z0 + 0.25 + 0.1 * i], [lx + 0.2 + (i % 3) * 0.2, 1.05 + 0.13 * (i >> 1), 1.42 - 0.12 * i], 0.05, 0.035, icenetTone(IN_DRIFT, seed, i, 7), 5); for (let i = 0; i < 4; i++) icenetFloat(P, lx - 0.12, 0.72, -1.7 + i * 0.75, 0.15, [CORK, lin('#5f9a94'), lin('#c9583f'), lin('#e8dcc0')][i]);
  const st = netloftStair(P, x1 + 0.08, x1 + 1.14, 2.35, -0.55, -1.95, y1 + 0.12, lin('#a5865f'), seed); P.push(3.6, -0.08, -1.45); Kit.prop.barrel(P, 4); P.pop();
  P.push(-2.55, -0.08, 3.35, 0.4); Kit.prop.netHeap(P, 5); P.pop(); netloftGear(P, -3.6, 2.6, 1); icenetBasket(P, 2.35, 3.0, 0.34, 0.45, seed, -0.08); for (let i = 0; i < 4; i++) icenetFloat(P, 2.22 + (i % 2) * 0.24, 0.42, 2.9 + (i >> 1) * 0.2, 0.12, [lin('#5f9a94'), CORK, CORK, lin('#c9583f')][i]);
  // a brass fish on the ridge to show the wind
  P.push(0, top - 0.05, z1 - 0.3); P.box(0, 0.3, 0, 0.035, 0.7, 0.035, PAL.iron); P.box(0, 0.35, 0, 0.5, 0.03, 0.03, PAL.iron); P.box(0, 0.35, 0, 0.03, 0.03, 0.5, PAL.iron); P.push(0, 0.72, 0, 0.7); const br = PAL.brass; P.quad([-0.3, 0, 0], [0, -0.13, 0], [0.34, 0, 0], [0, 0.13, 0], br); P.tri([-0.27, 0, 0], [-0.48, 0.15, 0], [-0.48, -0.15, 0], br); P.pop(); P.pop();
  for (const s of [-1, 1]) { const x = s * 1.62; icenetPole(P, [x, 2.78, z1 + 0.06], [x, 2.78, z1 + 0.42], 0.02, 0.02, PAL.iron, 4); icenetLamp(K, f, x, 2.38, z1 + 0.4, { r: s > 0 ? 3.2 : 2.6, s: 0.5 }); } icenetPole(P, [x1, 5.06, -0.62], [x1 + 0.24, 5.06, -0.62], 0.02, 0.02, PAL.iron, 4); icenetLamp(K, f, x1 + 0.22, 4.68, -0.62, {});
  return {
    boxes: [{ x: -x1, z: zc, hw: 0.12, hd: a + 0.05 }, { x: x1, z: zc, hw: 0.12, hd: a + 0.05 }, { x: 0, z: z0, hw: x1, hd: 0.12 }, { x: -2.2, z: z1 + 0.04, hw: 0.75, hd: 0.14 }, { x: 2.2, z: z1 + 0.04, hw: 0.75, hd: 0.14 }, { x: 2.6, z: -0.5, hw: 0.28, hd: 1.45 }, { x: -x1 - 0.6, z: -0.4, hw: 0.62, hd: 1.95 }, ...st.boxes],
    obstacles: [[-2.35, -1.95, 0.32], [-2.55, 3.35, 0.5], [2.35, 3.0, 0.32]],
    walk: [{ x0: -x1, x1, z0, z1: z1 + 0.18, y: 0.03 }, { x0: -1.55, x1: 1.55, z0: z1 + 0.18, z1: z1 + 1.05, y: -0.02 }, ...st.walk], spots: { door: [0, 0, 3.5], rack: [-1.9, 0.03, 0.9] }, top: f.y + 9.5,
  };
}
/** The far version (and the shadow) of the net loft, by step. */
function netloftShell(P, l) {
  const steps = (x, z0, z1, y) => { P.quad([x - 0.5, -0.1, z0], [x + 0.5, -0.1, z0], [x + 0.5, y, z1], [x - 0.5, y, z1], lin('#a5865f')); P.box(x, y - 0.05, z1 - 0.65, 1.05, 0.1, 1.25, WOOD, { skip: '-z' }); };
  if (l === 1) { for (const [s, c] of [[1, BARK], [-1, NETD]]) icenetShellNet(P, (u, v) => [-2.1 + 4.2 * u, 2.1 - 1.6 * v, s * (0.62 + 0.4 * v)], 5, c, 0.04); icenetShellRoof(P, 4.9, 1.7, 2.45, 0.88, THATCH, IN_DRIFT_D, 0.32, 0.12); return; }
  if (l === 2) {
    P.box(0, 0.7, -0.1, 5.05, 3.6, 3.55, lin('#a39a86'), { skip: '-y+y' }); P.quad([-0.55, 0, 1.685], [0.55, 0, 1.685], [0.55, 2.1, 1.685], [-0.55, 2.1, 1.685], lin('#3f7f86')); P.box(0, 3.7, 0.15, 5.05, 2.1, 4.05, lin('#8d7658'), { skip: '+y' }); P.push(0, 0, 0.15); icenetShellRoof(P, 5.1, 4.2, 4.77, 1.76, lin('#7d6a55'), lin('#8d7658'), 0.4, 0.42); P.pop();
    P.quad([-2.3, 3.98, 3.2], [2.3, 3.98, 3.2], [2.3, 4.5, 2.3], [-2.3, 4.5, 2.3], lin('#3f7f86')); steps(3.21, 2.1, -0.72, 2.75); icenetShellNet(P, (u, v) => [-3.98, 4.4 - 1.9 * v, -1.6 + 3.2 * u], 4, NETG); for (const z of [-1.35, 1.35]) P.box(-4.05, 2.1, z, 0.13, 4.8, 0.13, IN_DRIFT, { skip: '-y+y' }); return;
  }
  P.box(0, 2.5, -0.07, 5.75, 5.7, 4.35, TARRED, { skip: '-y+y' }); P.push(0, 0, -0.07, Math.PI / 2); icenetShellRoof(P, 4.4, 5.9, 5.36, 2.78, NET_TILE, TARRED, 0.4, 0.5); P.pop();
  for (const [a, b, y0, y, c] of [[-1.45, 1.45, 0, 2.5, lin('#8a6c4a')], [-2.8, -1.45, 0, 2.5, NET_BLUE], [1.45, 2.8, 0, 2.5, NET_BLUE], [-0.8, 0.8, 3.1, 5.0, lin('#6b4a33')]]) P.quad([a, y0, 2.115], [b, y0, 2.115], [b, y, 2.115], [a, y, 2.115], c);   // its doors, seen from the water
  P.box(0, 6.72, 3.3, 0.24, 0.28, 2.3, WOOD_D, { skip: '-z' }); P.lathe(0, 3.2, 4.25, [[0, 0], [0.5, 0.5], [0, 1.4]], 5, NETD); steps(3.56, 2.35, -0.55, 2.95);
  P.box(-3.5, 0.9, -0.4, 1.05, 2.5, 3.6, mulc(TARRED, 1.35), { skip: '-y+x' }); P.quad([-4.4, 2.2, -2.5], [-4.4, 2.2, 1.75], [-2.9, 2.88, 1.75], [-2.9, 2.88, -2.5], NET_TILE);
}

/** Write one building at one level into the kit. Returns its colliders, standing surfaces and named spots in world space. */
// The colours an owner chose for a house (homestead.js PAINTS): walls, roof, doors and shutters. extra.paint / farShell's paint =
// { wall, roof, trim } as '#rrggbb', any of them missing: as built. Set only while one building is drawn.
let PAINT = null, STYLE = null, KEEP = '', MORE = null;   // MORE: floors and walls the parts of a building add on their own (shopFooting)
function tint(k, built) { return lin((PAINT && PAINT[k]) || (STYLE && STYLE[k]) || built); }
/** What a homestead looks like on each island until its owner paints it (extra.style; the Key's own has none): the same stuff the landing there is
 *  built of (outposts.js STYLES). wall, roof, trim: the house. face: its walls ('' as built, 'boards' upright, 'stone' to the sills and boards
 *  above). cover: 'thatch' for a shaggy roof. base: what it all stands on, 'stone' or 'piles'. stone..: that stone, everywhere. swall, sroof,
 *  sdoor: the workshop. wood.., thatch..: the shore hut. */
export const ISLAND_STYLES = {
  cays: { wall: '#f0e8d6', roof: '#b5a88e', trim: '#b5493c', face: '', base: 'stone', stone: '#cfc3aa', stoneL: '#e6dcc6', stoneD: '#a99b82', swall: '#d9ceb6', sroof: '#a39678', sdoor: '#b5493c', wood: '#cbc2ae', woodL: '#e4dccb', dark: '#a89c86', thatch: '#c9bc9e', thatchD: '#9d9079' },   // whitewash and bleached shingle on coral stone, the keeper's red
  whalebone: { wall: '#9a9588', roof: '#6c675d', trim: '#4c7a78', face: 'boards', base: 'piles', stone: '#8d9096', stoneL: '#a9acb0', stoneD: '#5f6368', swall: '#7f7a6e', sroof: '#5a564d', sdoor: '#4c7a78', wood: '#8e8a7f', woodL: '#a9a496', dark: '#5b5850', thatch: '#8f8978', thatchD: '#67635a' },   // whalers' weathered grey boards, a faded sea green
  volcano: { wall: '#8a5b3d', roof: '#93824f', trim: '#b8502e', face: 'stone', cover: 'thatch', base: 'stone', stone: '#57504f', stoneL: '#6d6562', stoneD: '#332e30', swall: '#5b3f30', sroof: '#7b6d44', sdoor: '#b8502e', wood: '#7d5a42', woodL: '#96704f', dark: '#4a362b', thatch: '#9c8b56', thatchD: '#6d6240' },   // black lava stone, red-brown timber, ember
  mangrove: { wall: '#9a8658', roof: '#a59b5e', trim: '#5f8a4c', face: 'boards', cover: 'thatch', base: 'piles', stone: '#7c806c', stoneL: '#989c86', stoneD: '#555a48', swall: '#7d6a4a', sroof: '#8b8450', sdoor: '#5f8a4c', wood: '#7d6a4a', woodL: '#94805a', dark: '#4c4230', thatch: '#a39a5c', thatchD: '#75733f' },   // a platform on piles, green and brown, wet thatch
  kelprock: { wall: '#a8987f', roof: '#59626b', trim: '#b98f45', face: 'stone', base: 'stone', stone: '#8d949a', stoneL: '#a9b0b5', stoneD: '#5f676e', swall: '#6d6a66', sroof: '#4f5860', sdoor: '#b98f45', wood: '#77706a', woodL: '#978b7c', dark: '#454448', thatch: '#94907a', thatchD: '#6a6a5c' },   // cut rock and slate, kelp gold
  atoll: { wall: '#dcc69c', roof: '#cdb069', trim: '#2f94a0', face: '', cover: 'thatch', base: 'piles', stone: '#cfc0a0', stoneL: '#e4d7ba', stoneD: '#a8987a', swall: '#b79b74', sroof: '#bfa25f', sdoor: '#2f94a0', wood: '#b79b74', woodL: '#cdb48c', dark: '#87694a', thatch: '#cdb069', thatchD: '#a78847' },   // driftwood and palm, lagoon blue
};
/** Draw fn's building in the owner's colours and an island's stuff: for the time of the drawing the stone and the hut's wood are that island's. */
function painted(paint, fn, style = null) {
  PAINT = paint || null; STYLE = style; if (!style) { try { return fn(); } finally { PAINT = null; } }
  const p0 = { stone: PAL.stone, stoneL: PAL.stoneL, stoneD: PAL.stoneD }, h0 = { ...HC }; for (const k in p0) PAL[k] = lin(style[k]);
  for (const [k, v] of [['grey', 'wood'], ['greyL', 'woodL'], ['greyD', 'dark'], ['thatch', 'thatch'], ['thatchD', 'thatchD']]) HC[k] = lin(style[v]);
  try { return fn(); } finally { PAINT = STYLE = null; Object.assign(PAL, p0); Object.assign(HC, h0); }
}
export function drawBuilding(K, plot, level, extra = {}) {
  const f = plot; MORE = { boxes: [], walk: [] }; KEEP = extra.keep || ''; const r = painted(extra.paint, () => B[plot.id](K, f, level, extra), extra.style) || {}, more = MORE; MORE = null;
  if (more.walk.length) { r.walk = [...(r.walk || []), ...more.walk]; r.boxes = [...(r.boxes || []), ...more.boxes]; }
  frames(K, 0, 0, 0, 0);
  const W = (lx, lz) => toWorld(f, lx, lz);
  const boxes = (r.boxes || []).map((b) => { const [x, z] = W(b.x, b.z); return { x, z, hw: b.hw, hd: b.hd, rot: f.ry, home: plot.id, ...(b.top != null ? { top: f.y + b.top } : {}) }; });
  const obstacles = (r.obstacles || []).map(([lx, lz, rr]) => { const [x, z] = W(lx, lz); return { x, z, r: rr, home: plot.id }; });
  const walk = (r.walk || []).map((s) => ({ ...s, y: f.y + s.y }));   // local rectangles (home.js tests them in the plot frame)
  const spots = {}; for (const k in r.spots || {}) { const [lx, ly, lz] = r.spots[k], [x, z] = W(lx, lz); spots[k] = { x, y: f.y + ly, z }; }
  const berths = (r.berths || []).map((b) => { const [x, z] = W(b.lx, b.lz); return { x, z, y: f.y, heading: f.ry, side: b.side }; });
  const beds = (r.beds || []).map((b) => { const [x, z] = W(b.x, b.z); return { x, z, y: f.y + b.y, w: b.w, d: b.d, ry: f.ry }; });
  return { boxes, obstacles, walk, spots, berths, beds, room: r.room ? { ...r.room, p: f } : null, inside: r.inside || null, trophy: r.trophy || null, pools: r.pools || null, len: r.len, top: r.top ?? f.y + 4 };
}

/** The far version: one box and a roof per building, in the plot's footprint (also the shadow caster near by). */
export function farShell(K, plot, level, paint = null, style = null) { return painted(paint, () => farShell0(K, plot, level), style); }
function farShell0(K, plot, level) {
  const f = plot, P = K.P, sz = SHELL[plot.id](level), col = sz.col ?? WOOD;
  P.at(f.x, f.y, f.z, f.ry);
  if (sz.h > 0) P.box(sz.ox ?? 0, (sz.h - 1.2) / 2, sz.oz ?? 0, sz.w, sz.h + 1.2, sz.d, col, { skip: '-y' });
  if (sz.roof) { P.push(sz.ox ?? 0, 0, sz.oz ?? 0); Kit.roof(P, sz.w, sz.d, sz.h, { col: () => sz.roof, wallCol: col, coarse: true, vent: false, rh: sz.rh, hip: sz.hip }); P.pop(); }
  if (sz.draw) sz.draw(P, f);   // what a box and a roof can't say (verandas, legs, open fronts), in the plot's frame
  if (sz.deck) { const L = sz.deck; P.box(0, -0.05, L / 2 - 0.75, 2.2, 0.12, L + 1.5, WOOD_L); }
  P.at(0, 0, 0, 0);
}
const SHELL = {
  house: houseShell,

  // smokehouse

  smokehouse: (l) => ({ h: 0, draw: (P) => farSmokehouse(P, l) }),

  // workshop

  workshop: (l) => ({ h: 0, draw: (P) => farWorkshop(P, l) }),

  // boatshed

  boatshed: (l) => ({ w: 0, d: 0, h: 0, draw: (P) => {   // the slip shed; the open dock with its sheerlegs, boat and store; the great roof on its shop end
    const gable = (x, z0, z1, w, y0, y1, col) => { for (const sd of [-1, 1]) P.quad([x + sd * w, y0, z0], [x + sd * w, y0, z1], [x, y1, z1], [x, y1, z0], col); for (const z of [z0, z1]) P.tri([x - w, y0, z], [x + w, y0, z], [x, y1, z], mulc(col, 0.8)); };
    if (l === 1) { gable(0, -6.1, 3.3, 3.15, 2.95, 4.7, SLIP_ROOF); for (const sd of [-1, 1]) { P.box(sd * 1.95, -0.15, -0.9, 1.2, 0.3, 11.9, WOOD_L, { skip: '-y' }); for (const z of [-5.5, 2.7]) P.box(sd * 2.75, 1.2, z, 0.3, 3.6, 0.3, DRIFT_D, { skip: '-y+y' }); } return; }
    P.box(0, -0.7, -3.55, 7.2, 1.4, 4.1, PAL.stone, { skip: '-y' }); for (const sd of [-1, 1]) P.box(sd * 2.9, -1.1, 4.05, 1.4, 2.2, 11.1, PAL.stone, { skip: '-y-z' }); P.box(0, -0.9, 8.9, 4.4, 1.8, 0.3, WOOD_D, { skip: '-y' });
    if (l === 2) { P.box(0, 0.5, 3.6, 2.2, 1.2, 6.0, lin('#d8b45a'), { skip: '-y' }); P.box(2.45, 1.15, -4.4, 2.0, 2.3, 2.1, PAL.stoneL, { skip: '-y+y' }); gable(2.45, -5.6, -3.2, 1.3, 2.3, 3.4, ROOFC.shingle); for (const sd of [-1, 1]) P.beam([sd * 3.05, 0, -0.85], [0, 7, 1.05], 0.24, WOOD); return; }
    P.box(0, 2.4, -4.05, 7.2, 4.9, 3.0, BOATSHED_RED, { skip: '-y+y' }); gable(0, -5.95, 9.6, 3.95, 4.9, 7.7, ROOFC.slate); for (const sd of [-1, 1]) for (const z of [3.1, 9.1]) P.box(sd * 3.4, 2.4, z, 0.3, 4.9, 0.3, WOOD_D, { skip: '-y+y' });
  } }),

  // docks

  docks: (l) => ({ w: 0, d: 0, h: 0, deck: [12, 26, 34][l - 1], draw: (P) => {   // legs, the stone root; the outer landing, its derrick and cargo
    for (let z = 7; z < [12, 26, 34][l - 1]; z += 7.5) P.quad([-1.1, -2.2, z], [1.1, -2.2, z], [1.1, 0, z], [-1.1, 0, z], WOOD_D);
    if (l > 1) P.box(0, -0.6, 1.95, 2.46, 1.24, 7.3, PAL.stone, { skip: '-y-z' }); if (l < 3) return;
    P.box(0, -0.12, 36.25, 9.1, 0.28, 4.5, WOOD_L, { skip: '-y' }); P.box(-3.4, 0.75, 35.0, 1.7, 1.5, 1.5, WOOD, { skip: '-y' }); P.box(-2.6, 2.6, 36.5, 0.24, 5.2, 0.24, WOOD_D, { skip: '-y+y' });
  } }),

  // garden

  garden: (l) => ({ h: 0, draw: (P) => gdFar(P, l) }),

  // aquarium

  aquarium: (l) => ({ h: 0, draw: (P) => aqFar(P, l) }),

  // carepen

  carepen: (l) => ({ h: 0, draw: (P) => cpFar(P, l) }),

  // trophy

  trophy: trophyShell,

  // lookout

  lookout: lookoutShell,

  // icehouse

  icehouse: (l) => ({ w: 0, d: 0, h: 0, draw: (P) => icehouseShell(P, l) }),

  // netloft

  netloft: (l) => ({ w: 0, d: 0, h: 0, draw: (P) => netloftShell(P, l) }),
};

// ───────────── the garden's parts ─────────────
const GD_DRIFT = lin('#b3a68f'), GD_LEAF = [lin('#2f5f2c'), lin('#79ab4c')];
function gdDrift(k, seed) { return mulc(GD_DRIFT, 0.72 + 0.4 * hash(k, seed, 8)); }   // sun-bleached driftwood, every piece its own tone
/** A tapered limb between two points (trunks, branches, canes, antlers of driftwood). */
function gdLimb(P, a, b, ra, rb, col, n = 5) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, u = d.map((v) => v / L), s = Math.abs(u[1]) > 0.95 ? [1, 0, 0] : [u[2], 0, -u[0]], sl = Math.hypot(...s), e = s.map((v) => v / sl);
  const g = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]], at = (o, r, k) => { const t = k / n * Math.PI * 2, c = Math.cos(t) * r, q = Math.sin(t) * r; return [o[0] + e[0] * c + g[0] * q, o[1] + e[1] * c + g[1] * q, o[2] + e[2] * c + g[2] * q]; };
  for (let k = 0; k < n; k++) P.quad(at(a, ra, k), at(a, ra, k + 1), at(b, rb, k + 1), at(b, rb, k), col);
}
/** A lumpy round mass (leaves, straw, compost): rows of jittered rings, [low colour, high colour]. sy squashes it. */
function gdBlob(P, x, y, z, r, sy, seed, cols, rows = 4, n = 7) {
  const at = (i, k) => { const t = i / rows * Math.PI, a = (k % n) / n * Math.PI * 2 + i * 0.4, j = i === 0 || i === rows ? 1 : 0.84 + 0.32 * hash(i, k % n, seed); return [x + Math.sin(t) * Math.sin(a) * r * j, y - Math.cos(t) * r * sy * (0.9 + 0.1 * j), z + Math.sin(t) * Math.cos(a) * r * j]; };
  for (let i = 0; i < rows; i++) for (let k = 0; k < n; k++) {
    const t = (i + 0.5) / rows, c = mulc(mixc(cols[0], cols[1], t * t * 0.7 + t * 0.3), 0.86 + 0.28 * hash(i, k, seed + 3));
    if (i === 0) P.tri(at(0, 0), at(1, k + 1), at(1, k), c); else if (i === rows - 1) P.tri(at(i, k), at(i, k + 1), at(rows, 0), c); else P.quad(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), c);
  }
}
/** What a small plant stands in, drawn into the plant's own mesh: the small parts of a building go out at 21-35 m (home.js DETAIL), the leaves later, and
 *  a seedling must not hang in the air without its pot. */
function withPlant(P, draw) {
  if (!P.leaves) return draw(); const L = P.L, b = P.leaves.small[0], pad = () => { for (const k of ['lf', 'nrm']) while (b[k].length < b.pos.length) b[k].push(0); };
  pad(); P.L = b; draw(); P.L = L; pad();
}
/** Leaves: a crown or a clump of cards where the pen has them, else gdBlob's lump. */
function gdLeaves(P, x, y, z, r, sy, seed, cols, rows, n, o = {}) {
  if (!P.leaves) return gdBlob(P, x, y, z, r, sy, seed, cols, rows, n);
  const c = mixc(cols[0], cols[1], 0.35 + 0.2 * hash(seed, 71)); if (r > 0.4) return mass(P, x, y, z, r * 1.06, r * sy * 1.04, 15, mulc(c, 0.8), { cells: o.cells ?? ['bushy', 'glossy'], size: [r * 0.62, r * 0.95], sway: 0.03, core: 0.36 });
  herb(P, x, y - r * sy, z, r * 1.1, r * sy * 2.1, mulc(c, 0.85), { cells: o.cells ?? ['bushy'], n: o.n ?? 4 });
}
function gdGem(P, x, y, z, r, col) {
  if (P.leaves) return P.lathe(x, y - r, z, [[0, 0], [r * 0.85, r * 0.5], [r * 0.8, r * 1.4], [0, r * 1.9]], 5, col);   // round, where the plants are leaves
  const T = [x, y + r, z], B = [x, y - r, z], q = [0, 1, 2].map((k) => [x + r * 1.1 * Math.cos(k * 2.094), y, z + r * 1.1 * Math.sin(k * 2.094)]); for (let k = 0; k < 3; k++) { const a = q[k], b = q[(k + 1) % 3]; P.tri(b, a, T, mulc(col, 1.1)); P.tri(a, b, B, mulc(col, 0.8)); } }
/** A small hanging lantern (0.3 m): cage, cap and four lit panes. */
function gdLamp(K, x, y, z, s = 1) {
  lampSpot(K, x, y + 0.12 * s, z); const P = K.P, G = K.G, r = 0.1 * s, h = 0.24 * s, off = [0.42, 0.4, 0.32], lit = [1.0, 0.82, 0.5]; G.tag = 1;
  P.box(x, y - 0.02, z, r * 2.5, 0.04, r * 2.5, PAL.iron); P.lathe(x, y + h, z, [[r * 1.7, 0], [r * 0.5, 0.09 * s], [0, 0.12 * s]], 4, PAL.brass); for (const sd of [-1, 1]) P.box(x + sd * r, y + h / 2, z + sd * r, 0.022, h, 0.022, PAL.iron, { skip: '-y+y' });
  for (let k = 0; k < 4; k++) { G.push(x, y, z, k * Math.PI / 2); G.gquad([-r, 0, r], [r, 0, r], [r, h, r], [-r, h, r], off, off, mulc(off, 0.8), mulc(off, 0.8), lit, lit, [1, 0.95, 0.75], [1, 0.95, 0.75]); G.pop(); }
}
/** Warm light on the ground under a lamp (writes in world space, then puts the plot's frame back). */
function gdSpill(K, f, lx, lz, r, k, y = null) { const [x, z] = toWorld(f, lx, lz); Kit.lampSpill(K, x, z, r, k, 1, y == null ? null : f.y + y); frames(K, f.x, f.y, f.z, f.ry); }
/** One raised bed: boards round furrowed soil. Step 1 is found driftwood, step 2 sawn boards on corner posts, step 3 adds a cap rail. */
function gdBed(K, cx, cz, lv, seed) {
  const P = K.P, W = lv === 1 ? null : lin('#8a6446');
  for (const sd of [-1, 1]) for (let r = 0; r < 2; r++) {
    const e = lv === 1 ? (hash(r, sd, seed) - 0.3) * 0.22 : 0, dy = lv === 1 ? (hash(r, sd, seed + 1) - 0.5) * 0.05 : 0, c = (k) => (lv === 1 ? gdDrift(k + r * 3 + sd, seed) : mulc(W, 0.85 + 0.3 * hash(k, r + sd, seed)));
    P.box(cx + e * 0.4, 0.03 + r * 0.17 + dy, cz + sd * 0.95, 3.06 + e, 0.165, 0.08, c(1), { rz: dy * 0.4, skip: '-y-x+x' }); P.box(cx + sd * 1.5, 0.03 + r * 0.17 - dy, cz, 0.08, 0.165, 1.9, c(2), { skip: '-y-z+z' });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const h = lv === 1 ? 0.34 + 0.2 * hash(sx, sz, seed) : 0.38; P.box(cx + sx * 1.5, h / 2 - 0.08, cz + sz * 0.95, 0.13, h + 0.16, 0.13, lv === 1 ? gdDrift(sx * 2 + sz, seed + 2) : WOOD_D, { skip: '-y' }); }
  if (lv === 3) for (const sd of [-1, 1]) { P.box(cx, 0.31, cz + sd * 0.97, 2.9, 0.045, 0.17, WOOD_L, { skip: '-x+x' }); P.box(cx + sd * 1.52, 0.31, cz, 0.17, 0.045, 1.8, WOOD_L, { skip: '-z+z' }); }
  const zs = [-0.91, -0.72, -0.567, -0.28, 0, 0.28, 0.567, 0.72, 0.91], ys = [0.19, 0.19, 0.28, 0.19, 0.28, 0.19, 0.28, 0.19, 0.19];   // three furrowed rows, where the crops stand
  for (let k = 0; k < 8; k++) for (let i = 0; i < 2; i++) { const x0 = cx - 1.46 + i * 1.46, x1 = x0 + 1.46; P.quad([x0, ys[k + 1], cz + zs[k + 1]], [x1, ys[k + 1], cz + zs[k + 1]], [x1, ys[k], cz + zs[k]], [x0, ys[k], cz + zs[k]], mulc(SOIL, 0.85 + 0.35 * hash(k, i, seed))); }
}
function gdScarecrow(K, x, z, seed) {   // an old oilskin and a straw hat on crossed poles
  const P = K.P, coat = lin('#c98a34'), straw = lin('#d9bd74'); P.push(x, 0, z, 0.12);
  P.box(0, 0.7, 0, 0.08, 1.7, 0.08, WOOD_D); P.beam([-0.72, 1.24, 0], [0.72, 1.32, 0], 0.06, WOOD_D);
  P.lathe(0, 0.6, 0, [[0.34, 0], [0.24, 0.35], [0.2, 0.62], [0.09, 0.76]], 7, (px, py) => mulc(coat, 0.8 + 0.3 * hash(Math.floor(py * 6), Math.floor(px * 9), seed)), { sz: 0.7 });
  for (const sd of [-1, 1]) { gdLimb(P, [sd * 0.12, 1.24 + sd * 0.01, 0], [sd * 0.56, 1.27 + sd * 0.03, 0.02], 0.11, 0.13, mulc(coat, 0.9)); for (let k = 0; k < 3; k++) spar(P, [sd * 0.54, 1.27 + sd * 0.03, 0], [sd * 0.74, 1.17 + k * 0.08, (k - 1) * 0.08], 0.03, straw); }
  gdBlob(P, 0, 1.5, 0, 0.15, 1.1, seed, [mulc(PAL.rope, 0.8), PAL.rope], 4, 6);
  P.lathe(0, 1.58, 0, [[0.36, 0], [0.15, 0.05], [0.12, 0.2], [0, 0.23]], 8, straw); P.lathe(0, 1.63, 0, [[0.155, 0], [0.145, 0.05]], 8, lin('#a33a2c'));
  P.pop();
}
function gdWigwam(K, x, z, seed) {   // canes tied at the top with beans climbing them
  const P = K.P; P.push(x, 0, z);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, b = [Math.sin(a) * 0.5, -0.1, Math.cos(a) * 0.5], t = [-Math.sin(a) * 0.09, 2.15, -Math.cos(a) * 0.09], at = (q) => b.map((v, i) => v + (t[i] - v) * q); spar(P, b, t, 0.035, WOOD_L); for (let q = 0; q < 3; q++) { const [px, py, pz] = at(0.16 + q * 0.23 + 0.07 * hash(k, q, seed)); gdLeaves(P, px, py, pz, 0.17 - q * 0.02, 0.8, seed + k * 3 + q, [lin('#3a6e30'), lin('#7fb050')], 3, 5); if ((k + q) % 2) gdGem(P, px * 1.18, py - 0.06, pz * 1.18, 0.045, lin('#d0462e')); } }
  P.lathe(0, 1.98, 0, [[0.07, 0], [0.07, 0.08]], 6, PAL.rope); P.pop();
}
function gdSpade(P, x, z, ry) { P.push(x, 0, z, ry, 0.12); P.box(0, 0.02, 0, 0.18, 0.28, 0.03, PAL.iron); P.box(0, 0.6, 0, 0.04, 0.95, 0.04, WOOD_L); P.box(0, 1.08, 0, 0.18, 0.045, 0.045, WOOD_D); P.pop(); }
function gdCan(P, x, z, ry) { const c = lin('#6f8a86'); P.push(x, 0, z, ry); P.lathe(0, -0.08, 0, [[0.15, 0], [0.14, 0.32], [0.0, 0.33]], 7, c); gdLimb(P, [0.12, 0.02, 0], [0.36, 0.3, 0], 0.035, 0.025, c, 4); P.box(0.38, 0.32, 0, 0.05, 0.1, 0.1, mulc(c, 0.8)); spar(P, [-0.13, 0.05, 0], [-0.22, 0.3, 0], 0.03, mulc(c, 0.7)); spar(P, [-0.22, 0.3, 0], [0.05, 0.4, 0], 0.03, mulc(c, 0.7)); P.pop(); }
function gdBasket(P, seed) { P.lathe(0, -0.08, 0, [[0.2, 0], [0.29, 0.22], [0.26, 0.23], [0.2, 0.17]], 8, (x, y) => mulc(PAL.rope, 0.7 + 0.35 * hash(Math.floor(y * 14), Math.floor(x * 12), seed))); for (let i = 0; i < 6; i++) gdGem(P, Math.sin(i * 1.05) * 0.13, 0.12, Math.cos(i * 1.05) * 0.13, 0.085, [lin('#c9b26a'), lin('#d0462e'), lin('#5f9a3c')][i % 3]); spar(P, [-0.26, 0.13, 0], [0, 0.42, 0], 0.03, PAL.rope); spar(P, [0, 0.42, 0], [0.26, 0.13, 0], 0.03, PAL.rope); }
/** A dry stone wall: two broken courses and uneven coping stones, no two alike. */
function gdWall(K, x0, z0, x1, z1, h, seed, base = -0.35) {
  const P = K.P, L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), tone = (a, b) => mixc(mulc(PAL.stone, 0.72 + 0.4 * hash(a, b, seed)), PAL.moss, hash(b, a, seed + 4) > 0.8 ? 0.28 : 0.04); P.push((x0 + x1) / 2, 0, (z0 + z1) / 2, yaw);
  for (let c = 0; c < 2; c++) { let u = -L / 2, k = 0; const y0 = c ? h * 0.4 : base, y1 = c ? h * 0.8 : h * 0.4; while (u < L / 2 - 0.01) { let w = 0.6 + 0.55 * hash(k, c, seed); if (L / 2 - u - w < 0.35) w = L / 2 - u; P.box(u + w / 2, (y0 + y1) / 2, 0, w - 0.03, y1 - y0 - 0.02, 0.38 - c * 0.04 + 0.05 * hash(k, c + 5, seed), tone(k, c), { skip: '-y' + (u > -L / 2 + 0.01 ? '-x' : '') + (u + w < L / 2 - 0.02 ? '+x' : '') }); u += w; k++; } }
  P.box(0, (base + h * 0.8) / 2, 0, L - 0.02, h * 0.8 - base - 0.04, 0.3, mulc(PAL.stoneD, 0.45), { skip: '-y-x+x' });   // the dark between the stones
  let u = -L / 2 - 0.02, k = 0; while (u < L / 2) { let w = 0.45 + 0.32 * hash(k, 9, seed); if (L / 2 + 0.02 - u - w < 0.3) w = L / 2 + 0.02 - u; const t = 0.13 + 0.09 * hash(k, 8, seed); P.box(u + w / 2, h * 0.79 + t / 2, 0, w - 0.03, t, 0.46, mulc(tone(k, 7), 1.12), { skip: '-y', rz: (hash(k, 6, seed) - 0.5) * 0.1, ry: (hash(k, 5, seed) - 0.5) * 0.12 }); u += w; k++; }
  P.pop();
}
/** The gate: two capped posts and a braced leaf standing open to the outside; a lamp on one post (both at step 3). */
function gdGate(K, x, z, lv, seed) {
  const P = K.P, c = lin('#4f7f7a'); P.push(x, 0, z); K.G.push(x, 0, z);
  for (const sd of [-1, 1]) { P.box(sd * 0.86, 0.5, 0, 0.18, 1.6, 0.18, WOOD_D); P.lathe(sd * 0.86, 1.3, 0, [[0.16, 0], [0.16, 0.05], [0, 0.17]], 4, WOOD_D); }
  P.push(-0.88, 0, 0.12, 0); for (let k = 0; k < 6; k++) P.box(0, 0.52 + 0.08 * Math.sin(k / 5 * Math.PI), 0.12 + k * 0.25, 0.04, 0.84 + 0.16 * Math.sin(k / 5 * Math.PI), 0.17, mulc(c, 0.85 + 0.25 * hash(k, seed))); for (const y of [0.3, 0.78]) P.box(0.045, y, 0.72, 0.05, 0.09, 1.42, mulc(c, 0.75)); spar(P, [0.045, 0.32, 0.1], [0.045, 0.76, 1.36], 0.05, mulc(c, 0.75), 0.08); P.pop();
  for (const sd of lv === 3 ? [-1, 1] : [1]) { spar(P, [sd * 0.86, 1.2, 0], [sd * 0.86, 1.24, 0.34], 0.045, PAL.iron); spar(P, [sd * 0.86, 1.24, 0.32], [sd * 0.86, 1.14, 0.32], 0.02, PAL.iron); gdLamp(K, sd * 0.86, 0.82, 0.32); }
  P.pop(); K.G.pop();
}
/** The rain barrel on its stone, under a shingled catch roof whose gutter runs into it. */
function gdRain(K, x, z, seed) {
  const P = K.P; P.push(x, 0, z);
  P.lathe(0, -0.3, 0, [[0.52, 0], [0.5, 0.36], [0, 0.36]], 7, mulc(PAL.stoneD, 0.95)); P.push(0, 0.06, 0); Kit.prop.barrel(P, seed, 1.05); P.pop();
  P.lathe(0, 1.1, 0, [[0.25, 0], [0, 0.012]], 8, WATER); P.box(0.0, 0.32, 0.39, 0.06, 0.06, 0.12, PAL.brass); P.box(0, 0.38, 0.42, 0.1, 0.03, 0.03, PAL.brass);
  for (const sd of [-1, 1]) { P.box(sd * 0.53, 0.98, 0.38, 0.09, 2.3, 0.09, WOOD_D); P.beam([sd * 0.53, 1.62, 0.38], [sd * 0.53, 1.82, -0.18], 0.06, WOOD_D); }
  const col = roofFn(ROOFC.shingle, seed, 0.4);
  for (let k = 0; k < 3; k++) { const z0 = 0.62 - k * 0.31, y0 = 2.2 - k * 0.13; P.box(0, y0, z0 - 0.17, 1.36, 0.05, 0.38, col, { rx: -0.36 }); }   // it falls towards the wall, into the gutter
  P.beam([-0.72, 1.86, -0.34], [0.72, 1.8, -0.34], 0.1, PAL.woodL, 0.07); gdLimb(P, [0.05, 1.8, -0.3], [0.02, 1.13, -0.08], 0.035, 0.035, PAL.brass, 4);
  P.pop();
}
function gdTrellis(K, x, z, w, h, seed) {   // laths with beans and flowers climbing them
  const P = K.P; P.push(x, 0, z); const n = Math.round(w / 0.43);
  for (let i = 0; i <= n; i++) P.box(-w / 2 + w * i / n, h / 2 - 0.1, 0, i % 3 ? 0.035 : 0.07, h + 0.2, 0.04, WOOD_L); for (let y = 0.45; y < h; y += 0.42) P.box(0, y, 0.03, w, 0.035, 0.03, WOOD_L);
  for (let k = 0; k < 9; k++) { const px = -w / 2 + 0.2 + (w - 0.4) * ((k * 0.38 + 0.13 * hash(k, seed)) % 1), py = 0.35 + (h - 0.45) * hash(k, seed, 4); gdLeaves(P, px, py, 0.05, 0.2 + 0.1 * hash(k, seed, 5), 0.8, seed + k, [lin('#37692e'), lin('#84b356')], 3, 5); gdGem(P, px + 0.08, py + 0.05, 0.27, 0.05, k % 3 ? lin('#e9e2f0') : lin('#8a5aa8')); }
  P.pop();
}
/** A small fruit tree: a leaning forked trunk, a crown of leaf masses round its limbs, fruit hanging under them. */
function gdTree(K, x, z, s, kind, seed, n = 5) {
  const P = K.P, bark = kind === 'bread' ? lin('#8a7a66') : lin('#6a5140'), h = (a, b) => hash(a, b, seed), leaf = { lime: [lin('#2f6a2e'), lin('#86b84e')], mango: [lin('#2c5a34'), lin('#6c9c46')], bread: [lin('#33602a'), lin('#97b255')] }[kind], fr = { lime: lin('#b5d83c'), mango: lin('#ef9a2e'), bread: lin('#a9c054') }[kind];
  P.push(x, 0, z, h(1, 1) * 6);
  const k0 = [0.1 * s, 0.72 * s, 0], k1 = [0.02, 1.42 * s, 0.07]; gdLimb(P, [0, -0.25, 0], k0, 0.16 * s, 0.115 * s, mulc(bark, 0.9)); gdLimb(P, k0, k1, 0.115 * s, 0.1 * s, bark);
  for (let k = 0; k < 3; k++) { const a = k * 2.1 + h(k, 2); gdLimb(P, [0, -0.2, 0], [Math.sin(a) * 0.32, -0.16, Math.cos(a) * 0.32], 0.09, 0.04, mulc(bark, 0.8), 3); }   // root flare
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 + h(k, 3) * 0.5, d = (0.62 + 0.18 * h(k, 4)) * s, y = (1.95 + 0.4 * h(k, 5)) * s, r = (0.58 + 0.14 * h(k, 6)) * s, c = [Math.sin(a) * d, y, Math.cos(a) * d];
    gdLimb(P, k1, [c[0] * 0.8, c[1] - r * 0.25, c[2] * 0.8], 0.075 * s, 0.035 * s, bark, 3); gdLeaves(P, c[0], c[1], c[2], r, 0.78, seed + k * 7, leaf, 4, n + 2);
    for (let q = 0; q < 2; q++) { const b = a + (q - 0.7) * 0.75, rr = d + r * 0.7, fy = y - r * (0.42 + 0.16 * h(k, q + 9)); const R = (kind === 'lime' ? 0.075 : kind === 'mango' ? 0.1 : 0.13) * s, c = mulc(fr, 0.9 + 0.2 * h(q, k));
      if (!P.leaves) { gdGem(P, Math.sin(b) * rr, fy, Math.cos(b) * rr, R, c); continue; }
      const X = Math.sin(b) * rr * 0.92, Z = Math.cos(b) * rr * 0.92, T = kind === 'mango' ? 1.25 : 1, f0 = fy + 0.05 * s;   // round, on a stalk up into the leaves
      P.lathe(X, f0 - R * T, Z, [[0, 0], [R * 0.75, R * 0.4 * T], [R * 0.95, R * 1.05 * T], [R * 0.62, R * 1.7 * T], [0, R * 1.95 * T]], 6, c);
      P.beam([X, f0 + R * 0.85 * T, Z], [X * 0.94, f0 + R * T + 0.24 * s, Z * 0.94], 0.018 * s, bark); }
  }
  gdLeaves(P, 0.05, 2.75 * s, 0, 0.74 * s, 0.75, seed + 77, leaf, 4, n + 2);
  P.pop();
}
/** The potting bay in the back wall: low stone walls, old window glass above them on three sides, a shingled roof, the seedling bench. */
function gdPotting(K, seed) {
  const P = K.P, G = K.G, z0 = -4.75, w = 1.75, pot = lin('#b5613c');
  gdWall(K, -w, z0, w, z0, 0.8, seed + 7); gdWall(K, -w, z0 + 0.2, -w, -3.62, 0.8, seed + 8); gdWall(K, w, z0 + 0.2, w, -3.62, 0.8, seed + 9);
  for (const sx of [-1, 1]) { P.box(sx * w, 1.1, -3.48, 0.13, 2.6, 0.13, WOOD_D); P.box(sx * w, 1.25, z0, 0.13, 1.4, 0.13, WOOD_D); P.box(sx * w, 2.12, -4.1, 0.12, 0.13, 1.4, WOOD); } P.box(0, 2.36, -3.48, 2 * w + 0.2, 0.15, 0.13, WOOD); P.box(0, 1.92, z0, 2 * w + 0.2, 0.12, 0.13, WOOD);
  const pane = (W2, n) => {   // glazed frame in the local xy plane, seen from both sides
    G.tag = 1; const y0 = 0.94, y1 = 1.88, dim = [0.4, 0.55, 0.56], hi = [0.62, 0.76, 0.76], a = PAL.glassOn, b = PAL.glassOnD;
    for (const sd of [1, -1]) { G.push(0, 0, sd * 0.012, sd > 0 ? 0 : Math.PI); G.gquad([-W2, y0, 0], [W2, y0, 0], [W2, y1, 0], [-W2, y1, 0], dim, dim, hi, hi, mulc(a, 0.8), mulc(a, 0.8), mulc(b, 0.7), mulc(b, 0.7)); G.pop(); }
    for (let i = 0; i <= n; i++) P.box(-W2 + 2 * W2 * i / n, (y0 + y1) / 2, 0, 0.05, y1 - y0 + 0.06, 0.06, PAL.trim, { skip: '-y+y' }); P.box(0, y0 - 0.02, 0, 2 * W2, 0.06, 0.09, PAL.trim); P.box(0, y0 + 0.5, 0, 2 * W2, 0.035, 0.05, PAL.trim); P.box(0, y1, 0, 2 * W2, 0.06, 0.07, PAL.trim);
  };
  P.push(0, 0, z0); G.push(0, 0, z0); pane(w - 0.1, 5); P.pop(); G.pop();
  for (const sx of [-1, 1]) { P.push(sx * w, 0, -4.1, Math.PI / 2); G.push(sx * w, 0, -4.1, Math.PI / 2); pane(0.56, 2); P.pop(); G.pop(); }
  P.push(0, 0, -3.2, Math.PI); Kit.leanTo(P, 2 * w + 0.1, 1.5, 2.52, 1.98, roofFn(ROOFC.shingle, seed, 0.35), PAL.trim); P.pop();
  // the bench: trays and pots of seedlings, more pots stacked under it, a hanging lamp
  P.box(0, 0.8, -4.33, 2.96, 0.06, 0.6, WOOD_L); P.box(0, 0.3, -4.33, 2.8, 0.05, 0.5, WOOD); for (const sx of [-1.38, 0, 1.38]) for (const sz of [-4.08, -4.58]) P.box(sx, 0.36, sz, 0.08, 0.88, 0.08, WOOD_D, { skip: '-y+y' });
  for (let i = 0; i < 7; i++) { const x = -1.26 + i * 0.42; if (i === 2 || i === 5) { withPlant(P, () => P.box(x, 0.88, -4.34, 0.38, 0.1, 0.46, WOOD_D, { skip: '-y' })); for (let q = 0; q < 4; q++) gdLeaves(P, x - 0.09 + (q % 2) * 0.18, 0.99, -4.45 + (q >> 1) * 0.22, 0.07, 1.1, seed + q, [lin('#5a9a3a'), lin('#a8d468')], 2, 5); continue; }
    withPlant(P, () => P.lathe(x, 0.83, -4.3 - (i % 2) * 0.12, [[0.075, 0], [0.11, 0.17], [0, 0.16]], 6, mulc(pot, 0.85 + 0.3 * hash(i, seed)))); gdLeaves(P, x, 1.09, -4.3 - (i % 2) * 0.12, 0.11 + 0.04 * hash(i, seed, 2), 1.15, seed + i, [lin('#3f7a34'), lin('#8fc45a')], 3, 5); }
  for (let i = 0; i < 4; i++) for (let q = 0; q < 2; q++) P.lathe(-1.0 + i * 0.62, 0.33 + q * 0.1, -4.3, [[0.1, 0], [0.13, 0.18], [0, 0.17]], 6, mulc(pot, 0.75 + 0.35 * hash(i, q, seed)));
  spar(P, [0, 2.36, -3.75], [0, 1.98, -3.75], 0.02, PAL.iron); gdLamp(K, 0, 1.68, -3.75, 1.1);
}
/** What grows on a garden's beds, three rows of six to a bed: each crop with its own leaf, height and fruit. beds: drawBuilding's; crops: PANTRY ids, a row each by
 *  turns; full(id): how ripe, 0 to 1; own: the garden is step 3, which has young plants of its own in three rows. */
export function drawCrops(K, beds, crops, full = () => 1, own = false) {
  const P = K.P; if (!crops.length) return; const dot = (x, y, z, r, c) => gdGem(P, x, y, z, r, lin(c));
  beds.forEach((b, bi) => {
    P.at(b.x, b.y, b.z, b.ry);
    for (let k = 0; k < 18; k++) {
      const row = Math.floor(k / 6), id = crops[(bi * 3 + row) % crops.length]; if (!id || (own && (bi === 2 ? row === 2 : bi === 3 && row !== 1))) continue; const f = full(id), h = (q) => hash(k, bi, q), s = (0.72 + 0.28 * f) * (0.86 + 0.28 * h(1)), x = (((k % 6) + 0.5) / 6 - 0.5) * b.w + 0.08 * (h(2) - 0.5), z = ((row + 0.5) / 3 - 0.5) * b.d + 0.07 * (h(3) - 0.5), y = 0.0;
      const leaf = (r, t, c, cells, n) => (P.leaves ? herb(P, x, y, z, r * s, t * s, mulc(lin(c), 0.8 + 0.2 * h(4)), { cells, n }) : P.lathe(x, y, z, [[r * 0.4, 0], [r, t * 0.4], [0, t]], 5, lin(c))), fruit = (n, r, y0, y1, c) => { for (let i = 0; i < Math.round(n * f); i++) { const a = i * 2.4 + h(5) * 6, d = 0.15 * s; dot(x + Math.sin(a) * d, y + (y0 + (y1 - y0) * hash(i, k, bi)) * s, z + Math.cos(a) * d, r, c); } };
      if (id === 'onion') { leaf(0.12, 0.42, '#5f9a5a', ['spoon'], 4); P.lathe(x, y - 0.02, z, [[0.05, 0], [0.075, 0.05], [0.02, 0.11]], 6, lin('#c9a45a')); }
      else if (id === 'chives') { leaf(0.13, 0.34, '#4a8a3c', ['fern3'], 5); if (h(6) < 0.5) dot(x, y + 0.36 * s, z, 0.035, '#a98be0'); }
      else if (id === 'mint') leaf(0.2, 0.27, '#5fa04a', ['rosette', 'bushy'], 5);
      else if (id === 'tomato') { spar(P, [x, -0.05, z], [x + 0.02, 0.62, z], 0.025, WOOD_L); leaf(0.2, 0.6, '#3f7434', ['bushy', 'pinnate'], 6); fruit(4, 0.05, 0.16, 0.42, i3(k) ? '#d0462e' : '#d8622e'); }
      else if (id === 'pepper') { leaf(0.19, 0.44, '#3a7434', ['glossy'], 5); fruit(3, 0.045, 0.14, 0.3, i3(k) ? '#4f8f2e' : '#e0b02e'); }
      else if (id === 'chilli') { leaf(0.17, 0.38, '#47803a', ['twig', 'glossy'], 5); fruit(4, 0.03, 0.16, 0.32, '#c8281e'); }
      else if (id === 'ginger') leaf(0.2, 0.56, '#568f42', ['paddle'], 5);
      else if (id === 'seaweed') leaf(0.22, 0.14, '#5a6a34', ['notch', 'succ'], 5);
      else if (id === 'lime' || id === 'mango' || id === 'breadfruit' || id === 'coconut') { if (k % 2) continue; P.beam([x, -0.05, z], [x + 0.03, 0.42 * s, z + 0.02], 0.035, lin('#6a5140')); const y1 = 0.38 * s; if (P.leaves) herb(P, x + 0.03, y1 - 0.06, z, 0.2 * s, 0.42 * s, lin(id === 'mango' ? '#35682f' : id === 'coconut' ? '#5f8f3a' : '#47803a'), { cells: [id === 'coconut' ? 'frond' : id === 'breadfruit' ? 'round' : 'glossy'], n: 6 }); else P.lathe(x, y1, z, [[0.05, 0], [0.2, 0.15], [0, 0.4]], 5, lin('#47803a')); }   // (young trees, brought on in the bed)
      else leaf(0.18, 0.24, '#5f8f45', ['bushy', 'twig'], 5);   // wild herbs
    }
  }); frames(K, 0, 0, 0, 0);
}
const i3 = (k) => k % 3 > 0;
/** Step 3's young plants in the bed rows that home.js leaves empty (the fruit it counts there grows on the trees). */
function gdSeedRow(P, cx, cz, seed) { for (let i = 0; i < 6; i++) { const x = cx - 1.17 + i * 0.467, z = cz + (hash(i, seed) - 0.5) * 0.08; gdLeaves(P, x, 0.36, z, 0.17, 0.7, seed + i, [lin('#4a7a34'), lin('#9cc65a')], 2, 6); gdGem(P, x + 0.03, 0.5, z, 0.06, i % 2 ? lin('#f0b43c') : lin('#e8743a')); } }
/** The far version: walls or bed boards, soil, crowns and the potting bay's roof (open inside, so it does not shade the beds). */
function gdFar(P, lv) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.quad([sx * 2 - 1.5, 0.25, sz * 1.4 + 0.95], [sx * 2 + 1.5, 0.25, sz * 1.4 + 0.95], [sx * 2 + 1.5, 0.25, sz * 1.4 - 0.95], [sx * 2 - 1.5, 0.25, sz * 1.4 - 0.95], lv === 1 ? SOIL : lin('#4f6a34'));
  if (lv === 1) { for (const sx of [-1, 1]) P.box(sx * 2, 0.08, 0, 3.0, 0.3, 4.7, GD_DRIFT, { skip: '-y+y' }); P.box(0, 0.8, -3.0, 0.4, 1.7, 0.2, lin('#c98a34'), { skip: '-y' }); return; }
  for (const sx of [-1, 1]) { P.box(sx * 4.6, 0.25, 0, 0.36, 1.1, 7.1, PAL.stone, { skip: '-y+z' }); P.box(sx * 2.9, 0.25, 3.4, 3.7, 1.1, 0.36, PAL.stone, { skip: '-y' }); }
  if (lv === 2) { P.box(0, 0.25, -3.4, 9.5, 1.1, 0.36, PAL.stone, { skip: '-y' }); return; }
  P.box(0, 0.8, -4.75, 3.7, 2.2, 0.2, PAL.stoneL, { skip: '-y' }); P.box(0, 2.2, -4.1, 4.0, 0.1, 2.0, ROOFC.shingle, { rx: -0.3 });
  for (const [x, z] of [[-1.3, 2.8], [1.3, 2.8], [-3.7, -1.3], [3.7, -1.3]]) P.lathe(x, 1.5, z, [[0, 0], [1.4, 0.7], [0, 2.1]], 4, GD_LEAF[1], { sz: Math.abs(x) > 2 ? 1.8 : 1 });
}

// ───────────── the aquarium's parts ─────────────
const AQ_WATER = lin('#2a8f98'), AQ_DEEP = lin('#0f6488');
const aqStraw = (seed) => (x, y, z) => mulc(THATCH, 0.78 + 0.34 * hash(Math.floor(y * 7), Math.floor((x + z) * 2.2), seed) + 0.12 * Kit.vnoise(x * 0.9, z * 0.9, seed));
/** A colour seen through `d` metres of pool water. */
const aqTint = (c, d, w = AQ_WATER) => (d <= 0 ? c : mixc(c, w, 1 - Math.exp(-d * 1.05)));
/** Paints tank scenery into the glass target: unlit by day, still lit at night (kept under the level at which town-kit reads a pane as a lamp). */
function aqTankPen(G) { const T = Object.create(G); T.jit = 0.06; T._vtx = function (w, col, j, lit) { const c = typeof col === 'function' ? col(w[0], w[1], w[2]) : col, k = Math.min(1, 0.95 / (c[0] + c[1] + c[2] + 1e-3)); G._vtx(w, c, j, lit || [c[0] * k * 0.9, c[1] * k, c[2] * k]); }; return T; }
function aqRock(P, x, y, z, r, seed, wy) { const c = mulc(PAL.stoneD, 0.8 + 0.35 * hash(seed, 3)), t = (k, d) => aqTint(k, d); gdBlob(P, x, y + r * 0.35, z, r, 0.8, seed, [t(mulc(c, 0.55), wy - y), t(mixc(c, PAL.weed, 0.2), Math.max(0, wy - y - r * 0.9))], 4, 6); }
/** One coral or sponge: branches, a brain, a fan, tubes or a plate by k. */
function aqCoral(P, x, y, z, s, k, seed, wy = null) {
  const C = [lin('#e8735a'), lin('#e8b34a'), lin('#c46aa8'), lin('#7ac07a'), lin('#e89a6a'), lin('#8f7ad0')][k % 6], t = (c) => (wy == null ? c : aqTint(c, Math.max(0, wy - y - s * 0.5) * 0.8)), c = t(C), d = t(mulc(C, 0.6)), kind = k % 5;
  if (kind === 0) for (let i = 0; i < 5; i++) { const a = i * 1.26 + seed, e = [x + Math.sin(a) * s * 0.55, y + s * (0.75 + 0.35 * hash(i, seed)), z + Math.cos(a) * s * 0.55], m = [x + Math.sin(a) * s * 0.28, y + s * 0.42, z + Math.cos(a) * s * 0.28]; gdLimb(P, [x, y - 0.05, z], m, s * 0.12, s * 0.09, d, 4); gdLimb(P, m, e, s * 0.09, s * 0.045, c, 4); }
  else if (kind === 1) gdBlob(P, x, y + s * 0.25, z, s * 0.6, 0.75, seed, [d, c], 4, 7);
  else if (kind === 2) for (const sd of [1, -1]) for (let i = 0; i < 6; i++) { const a0 = -1.15 + i * 0.38, a1 = a0 + 0.38, q = (a, r) => [x + Math.sin(a) * r, y + Math.cos(a) * r, z + 0.02 * sd + Math.abs(Math.sin(a)) * 0.05], r0 = s * (0.85 + 0.25 * hash(i, seed)), A = q(a0, r0), B = q(a1, r0 * 0.96), O = [x, y - 0.03, z + 0.02 * sd]; if (sd > 0) P.tri(O, B, A, i % 2 ? c : d); else P.tri(O, A, B, i % 2 ? c : d); }
  else if (kind === 3) for (let i = 0; i < 4; i++) { const a = i * 1.7 + seed, h = s * (0.6 + 0.5 * hash(i, seed, 2)); P.lathe(x + Math.sin(a) * s * 0.24, y - 0.04, z + Math.cos(a) * s * 0.24, [[s * 0.1, 0], [s * 0.15, h], [s * 0.09, h], [s * 0.05, h * 0.6]], 6, (px, py) => (i % 2 ? c : t(mulc(C, 1.15)))); }
  else { P.lathe(x, y - 0.05, z, [[s * 0.14, 0], [s * 0.12, s * 0.45], [s * 0.7, s * 0.62], [s * 0.62, s * 0.7], [0, s * 0.56]], 8, (px, py) => c); }
}
function aqWeed(P, x, y, z, h, seed, n) { for (let i = 0; i < n; i++) { const a = i * 2.4, bx = x + Math.sin(a) * 0.12, bz = z + Math.cos(a) * 0.12, k = h * (0.6 + 0.4 * hash(i, seed)), sx = (hash(i, seed, 2) - 0.5) * 0.24, c = mixc(lin('#3f7a34'), lin('#8fae4a'), hash(i, seed, 3)), w = 0.035 + h * 0.03, m = [bx + sx * 0.3, y + k * 0.5, bz + 0.03], t = [bx + sx, y + k, bz]; for (const s of [1, -1]) { const L = [bx - s * w * 0.6, y - 0.04, bz], R = [bx + s * w * 0.6, y - 0.04, bz], ml = [m[0] - s * w, m[1], m[2]], mr = [m[0] + s * w, m[1], m[2]]; P.tri(L, R, mr, mulc(c, 0.7)); P.tri(L, mr, ml, mulc(c, 0.7)); P.tri(ml, mr, t, c); P.tri(ml, t, mr, mulc(c, 0.9)); } } }
const AQ_FISH = [['#f07a2a', '#f6d9b0', '#fff4e2'], ['#f2c62e', '#f8e48a', '#3a3426'], ['#2f7fd0', '#a8d4ea', '#f2c62e'], ['#c9d6dc', '#f4f6f2', '#5a7a90'], ['#d0486a', '#f3b8b0', '#f8efe2']].map((c) => c.map(lin));
/** A little reef fish (nose along local +z): a round body shaded from its back to its belly, a coloured band, eyes, a forked tail and fins. k picks its colours; small: fewer faces. */
let POOL = null; const AQ_BODY = [[0, 0.03], [0.07, 0.42], [0.2, 0.8], [0.38, 1], [0.56, 0.9], [0.74, 0.52], [0.89, 0.21], [1, 0.19]], AQ_SMALL = [0, 2, 3, 5, 7].map((i) => AQ_BODY[i]);
function aqFish(P, x, y, z, ry, L, k, deep = 0.72, small = false) {
  if (POOL) { POOL.push({ x, y, z, ry, L, k, deep }); return; }   // (the aquarium's are drawn as the animals they are: open-rooms.js poolPlace)
  const [back, belly, band] = AQ_FISH[k % 5], w = L * 0.13, h = L * 0.5 * deep * 0.52, S = small ? AQ_SMALL : AQ_BODY, n = small ? 6 : 8, zu = (t) => (0.5 - 0.82 * t) * L; P.push(x, y, z, ry);
  const pt = (i, q) => { const a = (q + 0.5) / n * Math.PI * 2, r = S[i][1], g = Math.min(1, r * (1.12 - 0.35 * S[i][0])); return [Math.cos(a) * w * g, Math.sin(a) * h * r, zu(S[i][0])]; };
  for (let i = 0; i + 1 < S.length; i++) for (let q = 0; q < n; q++) { const v = Math.sin((q + 1) / n * Math.PI * 2), m = (S[i][0] + S[i + 1][0]) / 2, t = Math.min(1, Math.max(0, v * 0.62 + 0.5)); let c = mixc(belly, back, t * t * (3 - 2 * t)); if (m > 0.42 && m < 0.6) c = mixc(band, back, 0.15 + 0.2 * t); if (m < 0.05) c = mixc(c, belly, 0.4); P.quad(pt(i, q), pt(i, (q + 1) % n), pt(i + 1, (q + 1) % n), pt(i + 1, q), mulc(c, 0.9 + 0.14 * v)); }
  const fin = mixc(back, band, 0.35), both = (a, b, c, col) => { P.tri(a, b, c, col); P.tri(a, c, b, mulc(col, 0.92)); }, t = zu(0.97), e = -0.54 * L;
  both([0, h * 0.18, t], [0, h * 1.05, e], [0, 0, e + 0.07 * L], fin); both([0, -h * 0.18, t], [0, 0, e + 0.07 * L], [0, -h * 0.98, e], fin); both([0, h * 0.18, t], [0, 0, e + 0.07 * L], [0, -h * 0.18, t], fin);
  both([0, h * 0.86, zu(0.24)], [0, h * 1.42, zu(0.5)], [0, h * 0.8, zu(0.62)], fin); both([0, h * 0.8, zu(0.62)], [0, h * 1.42, zu(0.5)], [0, h * 1.02, zu(0.8)], fin);
  if (!small) { both([0, -h * 0.8, zu(0.56)], [0, -h * 1.3, zu(0.7)], [0, -h * 0.5, zu(0.78)], fin); for (const s of [-1, 1]) { both([s * w * 0.95, -h * 0.1, zu(0.3)], [s * w * 1.9, -h * 0.42, zu(0.5)], [s * w * 1.05, -h * 0.42, zu(0.34)], fin); const ex = s * w * 0.79, ey = h * 0.24, ez = zu(0.13), r = L * 0.036, disc = (o, rr, c) => { for (let q = 0; q < 6; q++) { const a = q / 6 * Math.PI * 2, b = (q + 1) / 6 * Math.PI * 2, A = [ex + s * o, ey + Math.sin(a) * rr, ez + Math.cos(a) * rr], B = [ex + s * o, ey + Math.sin(b) * rr, ez + Math.cos(b) * rr], O = [ex + s * o, ey, ez]; if (s < 0) P.tri(O, A, B, c); else P.tri(O, B, A, c); } }; disc(0.006 + L * 0.01, r, [0.92, 0.9, 0.8]); disc(0.008 + L * 0.013, r * 0.58, [0.02, 0.025, 0.03]); } }
  P.pop();
}
function aqRay(P, x, y, z, ry, s, seed) { const c = aqTint(lin('#8a7452'), 0.25), e = mulc(c, 0.8), u = 0.05; P.push(x, y, z, ry); const N = [0, u, s * 0.5], R = [s * 0.55, 0.0, 0], B = [0, u * 0.6, -s * 0.42], L = [-s * 0.55, 0.0, 0], C = [0, u * 1.8, 0.04]; P.tri(N, R, C, c); P.tri(R, B, C, e); P.tri(B, L, C, c); P.tri(L, N, C, e); spar(P, [0, 0.03, -s * 0.38], [0.04, 0.01, -s * 1.05], 0.022, e); for (const sx of [-1, 1]) P.box(sx * s * 0.08, u * 1.7, s * 0.2, 0.035, 0.035, 0.05, lin('#2c2620')); P.pop(); }
function aqStar(P, x, y, z, r, k) { const c = aqTint([lin('#d8603a'), lin('#a04a78'), lin('#e0a040')][k % 3], 0.3), q = (i) => { const a = i / 10 * Math.PI * 2 + k, d = i % 2 ? r * 0.42 : r; return [x + Math.sin(a) * d, y, z + Math.cos(a) * d]; }; for (let i = 0; i < 10; i++) P.tri(q(i), q(i + 1), [x, y + 0.045, z], i % 2 ? c : mulc(c, 0.85)); }
/**
 * A tide pool over a polygon (counter-clockwise from above, +z first): coursed sea wall outside, coping stones, a wet inner face with a pale
 * water line, a bed coloured through the water, and a faint sheen at the surface (additive, by day too). o.rough: boulders for coping.
 */
function aqPool(K, f, pts, o) {
  const P = K.P, { floor, wy, seed, rim = 0.06 } = o, n = pts.length, cx = pts.reduce((a, p) => a + p[0], 0) / n, cz = pts.reduce((a, p) => a + p[1], 0) / n, w = o.deep ? AQ_DEEP : AQ_WATER, E = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), [wx, wz] = toWorld(f, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2), g = Math.min(K.H(wx, wz) - f.y - 0.3, o.low ? -0.25 : -0.7);
    P.push((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, yaw);   // local x along the edge, +z outwards
    const hgt = rim - g, nc = o.low ? 1 : Math.max(1, Math.round(hgt / 0.44)), m = Math.max(1, Math.round((L + 0.3) / (o.rough ? 0.85 : 1.25)));
    for (let c = 0; c < nc; c++) for (let k = 0; k < m + (c % 2); k++) {
      const LL = L + 0.34, u0 = Math.max(-LL / 2, -LL / 2 + (k - (c % 2) * 0.5) * LL / m), u1 = Math.min(LL / 2, -LL / 2 + (k + 1 - (c % 2) * 0.5) * LL / m), y0 = g + hgt * c / nc, y1 = g + hgt * (c + 1) / nc; if (u1 - u0 < 0.1) continue;
      const wet = o.low ? 0 : Math.max(0, Math.min(1, (-0.55 - (y0 + y1) / 2) / 0.5)), col = mixc(mulc(PAL.stone, 0.72 + 0.36 * hash(k + i * 7, c, seed)), PAL.weed, wet * 0.55);
      P.box((u0 + u1) / 2, (y0 + y1) / 2, 0.17 + (o.rough ? 0.05 * hash(k, c, seed + i) : 0), u1 - u0 - 0.025, y1 - y0 - 0.02, 0.3, col, { skip: '-y-z' + (c < nc - 1 ? '+y' : '') + (u0 > -LL / 2 + 0.01 ? '-x' : '') + (u1 < LL / 2 - 0.01 ? '+x' : '') });
    }
    P.quad([-L / 2 - 0.1, g, 0.09], [L / 2 + 0.1, g, 0.09], [L / 2 + 0.1, rim - 0.02, 0.09], [-L / 2 - 0.1, rim - 0.02, 0.09], mulc(PAL.stoneD, 0.4));   // the dark behind the joints
    if (o.rough) { const q = Math.max(2, Math.round(L / 0.52)); for (let k = 0; k < q; k++) gdBlob(P, -L / 2 + L * (k + 0.5) / q, 0.02, 0.2, 0.3 + 0.1 * hash(k, i, seed), 0.62, seed + i * 9 + k, [mulc(PAL.stoneD, 0.8), mixc(PAL.stoneL, PAL.stone, hash(k, i, seed + 2))], 3, 6); }
    else { const q = Math.max(1, Math.round(L / 0.8)); for (let k = 0; k < q; k++) P.box(-L / 2 - 0.1 + (L + 0.2) * (k + 0.5) / q, rim + 0.03, 0.2, (L + 0.2) / q - 0.02, 0.12, 0.48, mulc(PAL.granite, 0.85 + 0.24 * hash(k, i, seed)), { skip: '-y' + (k ? '-x' : '') + (k < q - 1 ? '+x' : '') }); }
    // the inner face: wet stone, the water line, then the wall going down into the water
    const y0 = Math.min(floor(...a), floor(...b)) - 0.05, x0 = -L / 2, x1 = L / 2, wet = mulc(PAL.stoneD, 0.7), low = aqTint(wet, 0.55, w), face = (ya, yb, ca, cb) => P.gquad([x1, ya, 0], [x0, ya, 0], [x0, yb, 0], [x1, yb, 0], ca, ca, cb, cb);
    face(wy + 0.03, rim, mulc(wet, 0.8), PAL.stone); face(wy - 0.02, wy + 0.03, [0.62, 0.78, 0.74], [0.62, 0.78, 0.74]); face(y0, wy - 0.02, low, aqTint(wet, 0.1, w));
    P.pop(); const s = Math.max(1, Math.round(L / 0.8)); for (let k = 0; k < s; k++) E.push([a[0] + (b[0] - a[0]) * k / s, a[1] + (b[1] - a[1]) * k / s]);
  }
  const R = [0, 0.4, 0.75, 1], at = (r, k) => { const e = E[k % E.length], x = cx + (e[0] - cx) * R[r], z = cz + (e[1] - cz) * R[r]; return [x, floor(x, z) - (r < 2 ? 0.02 : 0), z]; }, bed = (x, y, z) => { const v = Kit.vnoise(x * 2.3, z * 2.3, seed), l = Kit.vnoise(x * 4.1 + 7, z * 4.1, seed + 3), d = f.y + wy - y; return mulc(aqTint(o.bed, d * (o.deep ? 2.6 : 1.25) * (0.7 + 0.6 * v), w), 0.88 + (l > 0.62 ? 0.34 : 0.1 * l)); };
  for (let k = 0; k < E.length; k++) { P.tri(at(0, k), at(1, k), at(1, k + 1), bed); for (let r = 1; r < 3; r++) P.quad(at(r, k), at(r + 1, k), at(r + 1, k + 1), at(r, k + 1), bed); }
  const W = K.Wl, S = o.deep ? [0.012, 0.07, 0.085] : [0.02, 0.085, 0.085], S2 = mulc(S, 1.9), N = [0.004, 0.02, 0.024], tp = (e, s) => [cx + (e[0] - cx) * s, wy, cz + (e[1] - cz) * s]; W.tag = 1;
  for (let k = 0; k < E.length; k++) { const a = tp(E[k], 1), b = tp(E[(k + 1) % E.length], 1), c = [cx, wy, cz]; W.gquad(c, a, b, c, S, S2, S2, S, N, N, N, N); }
  for (let k = 0; k < 9; k++) { const x = cx + (hash(k, seed, 11) - 0.5) * 2.2, z = cz + (hash(k, seed, 12) - 0.5) * 2.8, l = 0.22 + 0.3 * hash(k, seed, 13), g = [0.16, 0.2, 0.19], z0 = [0, 0, 0], c1 = [x - l, wy + 0.012, z + 0.03], c2 = [x, wy + 0.012, z + 0.06], c3 = [x + l, wy + 0.012, z], c4 = [x, wy + 0.012, z - 0.01]; W.gquad(c1, c2, c3, c4, z0, g, z0, g, z0, N, z0, N); }   // glints
}
/** Boards on bearers, with posts down to the beach under the edges. rough: driftwood, uneven ends. */
function aqDeck(K, f, x0, x1, z0, z1, y, seed, rough, along = 'x') {
  const P = K.P, len = along === 'x' ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 0.42));
  for (let i = 0; i < n; i++) { const a = (along === 'x' ? x0 : z0) + len * i / n, m = a + len / n / 2, w = len / n - 0.025, e = rough ? 0.16 * hash(i, seed, 2) : 0, c = rough ? gdDrift(i, seed) : mulc(WOOD_L, 0.8 + 0.3 * hash(i, seed, 3)); if (along === 'x') P.box(m, y - 0.04, (z0 + z1) / 2 - e / 2, w, 0.08, z1 - z0 + e, c, { skip: '-y' }); else P.box((x0 + x1) / 2, y - 0.04, m, x1 - x0 + e, 0.08, w, c, { skip: '-y' }); }
  const C = rough ? gdDrift(9, seed) : WOOD_D, nx = Math.max(1, Math.round((x1 - x0) / 2.6)), nz = Math.max(1, Math.round((z1 - z0) / 2.6));
  for (const z of [z0 + 0.12, z1 - 0.12]) P.box((x0 + x1) / 2, y - 0.16, z, x1 - x0 - 0.04, 0.16, 0.12, C, { skip: '-y' });
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const lx = x0 + 0.12 + (x1 - x0 - 0.24) * i / nx, lz = z0 + 0.12 + (z1 - z0 - 0.24) * j / nz, [wx, wz] = toWorld(f, lx, lz), g = K.H(wx, wz) - f.y; if (g < y - 0.14) P.box(lx, (y - 0.1 + g - 0.3) / 2, lz, 0.15, y - 0.1 - g + 0.3, 0.15, C, { skip: '-y+y' }); }
}
function aqThatch(P, W, D, y0, y1, seed) {   // a thick pent thatch with a ragged edge
  const c = aqStraw(seed); Kit.leanTo(P, W, D, y0, y1, c, lin('#8f7440')); const n = Math.round(W / 0.24), w = W + 0.5;
  for (let i = 0; i < n; i++) { const u0 = -w / 2 + w * i / n, u1 = u0 + w / n, d = 0.16 + 0.12 * hash(i, seed, 4); P.tri([u0, y1 - 0.03, D + 0.32], [(u0 + u1) / 2, y1 - d - 0.05, D + 0.33], [u1, y1 - 0.03, D + 0.32], mulc(THATCH, 0.7 + 0.35 * hash(i, seed, 5))); }
  P.box(0, y0 + 0.02, 0.06, w, 0.14, 0.24, mulc(THATCH, 0.8));
}
function aqRail(K, pts, y, seed) {   // posts, a hand rail and a slack rope under it
  const P = K.P; for (let i = 0; i < pts.length; i++) { const [x, z] = pts[i]; P.box(x, y + 0.45, z, 0.1, 1.0, 0.1, WOOD_D); if (i + 1 < pts.length) { const [bx, bz] = pts[i + 1], m = [(x + bx) / 2, y + 0.42, (z + bz) / 2]; spar(P, [x, y + 0.93, z], [bx, y + 0.93, bz], 0.09, WOOD, 0.06); spar(P, [x, y + 0.6, z], m, 0.035, PAL.rope); spar(P, m, [bx, y + 0.6, bz], 0.035, PAL.rope); } }
}
/** The gated channel to the sea in the pool's outer wall: stone cheeks, a board gate in a frame; an iron wheel lifts it from step 2 on. */
function aqSluice(K, f, x, z, lv, seed) {
  const P = K.P, h = lv === 1 ? 0.75 : lv === 2 ? 1.15 : 1.5, len = lv === 1 ? 1.5 : 1.9, [wx, wz] = toWorld(f, x, z + 1), g = K.H(wx, wz) - f.y - 0.35; P.push(x, 0, z);
  for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) { const t = -0.55 - k * 0.1 + 0.05 * hash(k, sd, seed); P.box(sd * 0.62, (t + g) / 2, 0.35 + (k + 0.5) * len / 3, 0.32, t - g, len / 3 - 0.02, mixc(mulc(PAL.stone, 0.75 + 0.3 * hash(k, sd, seed)), PAL.weed, 0.25), { skip: '-y' }); }
  P.quad([-0.46, -0.93, 0.35 + len], [0.46, -0.93, 0.35 + len], [0.46, -0.86, 0.2], [-0.46, -0.86, 0.2], (px, py, pz) => mixc(AQ_WATER, [0.75, 0.88, 0.85], hash(Math.floor(px * 5), Math.floor(pz * 5), seed) * 0.35));
  const c = lv === 3 ? PAL.iron : WOOD_D; for (const sd of [-1, 1]) P.box(sd * 0.5, (h - 1.0) / 2, 0.36, 0.14, h + 1.0, 0.16, c); P.box(0, h, 0.36, 1.3, 0.14, 0.2, c);
  for (let k = 0; k < 3; k++) P.box(-0.28 + k * 0.28, -0.42, 0.36, 0.265, 0.95, 0.07, mulc(lin('#4f7f7a'), 0.8 + 0.3 * hash(k, seed))); P.box(0, -0.12, 0.41, 0.8, 0.08, 0.04, PAL.iron); P.box(0, h / 2, 0.36, 0.06, h + (lv > 1 ? 0.42 : 0.1), 0.05, PAL.iron);
  if (lv > 1) { P.push(0, h + 0.14, 0.36); P.lathe(0, 0, 0, [[0.27, 0.02], [0.34, 0], [0.34, 0.06], [0.27, 0.02]], 9, lv === 3 ? PAL.brass : PAL.iron); for (const a of [0, Math.PI / 2]) P.box(0, 0.03, 0, 0.56, 0.035, 0.05, PAL.iron, { ry: a }); P.pop(); }
  P.pop();
}
function gdLampPost(K, x, z, y, h) { K.P.box(x, y + h / 2 - 0.05, z, 0.1, h + 0.1, 0.1, WOOD_D); gdLamp(K, x, y + h + 0.02, z, 1.15); }
/** Step 3's viewing hall: two tanks as big as rooms, glass towards the pools and towards the passage between them, one slate roof over it all. */
function aqHall(K, f, seed, boxes, obstacles, walk) {
  const P = K.P, G = K.G, T = aqTankPen(G), W = K.Wl, stone = mulc(PAL.stoneD, 0.8), fr = lin('#2f6a72'), fy = 0.28;
  aqDeck(K, f, -4.7, 4.7, -4.1, -1.25, 0, seed, false); walk.push({ x0: -4.7, x1: 4.7, z0: -4.2, z1: -1.25, y: 0 }, { x0: -1.35, x1: 1.35, z0: -7.9, z1: -4.1, y: fy });
  for (let j = 0; j < 6; j++) for (let i = 0; i < 3; i++) P.box(-0.86 + i * 0.86, fy - 0.31, -7.58 + j * 0.64, 0.84, 0.62, 0.62, mulc(PAL.granite, 0.78 + 0.28 * hash(i, j, seed)), { skip: j === 5 ? '-y-x+x-z' : '-y-x+x-z+z' });   // the passage floor
  P.box(0, fy - 0.31, -4.1, 2.7, 0.6, 0.14, PAL.granite, { skip: '-y' });
  for (const s of [-1, 1]) {
    const X = (u) => s * u, x0 = 1.3, x1 = 4.55, z0 = -7.45, z1 = -4.15, y0 = 0.62, y1 = 2.0, top = 2.78, bx = (a, b, c, d, e, q, col, o) => P.box(X((a + b) / 2), (c + d) / 2, (e + q) / 2, b - a, d - c, q - e, col, o);
    boxes.push({ x: X((x0 + x1) / 2), z: (z0 + z1) / 2, hw: (x1 - x0) / 2 + 0.05, hd: (z1 - z0) / 2 + 0.05 });
    // masonry: plinth and head all round, blind walls landward and at the end, piers beside the glass
    bx(x0, x1, -0.7, y0, z0, z1, stone, { skip: '-y' }); bx(x0, x1, y1, top, z0, z1, stone, { skip: '+y' }); bx(x0 - 0.06, x1 + 0.06, y0 - 0.09, y0, z0 - 0.06, z1 + 0.06, PAL.granite); bx(x0 - 0.05, x1 + 0.05, y1, y1 + 0.1, z0 - 0.05, z1 + 0.05, PAL.granite);
    bx(x1 - 0.22, x1, y0, y1, z0, z1, stone, { skip: '-y+y' }); bx(x0, x1, y0, y1, z0, z0 + 0.22, stone, { skip: '-y+y' }); bx(x0, x0 + 0.3, y0, y1, z1 - 0.3, z1, mulc(PAL.stoneL, 0.86), { skip: '-y+y' }); bx(x0, x0 + 0.24, y0, y1, z0 + 0.22, z0 + 0.62, mulc(PAL.stoneL, 0.86), { skip: '-y+y' }); bx(x1 - 0.5, x1 + 0.006, y0, y1, z1 - 0.24, z1 + 0.006, mulc(PAL.stoneL, 0.86), { skip: '-y+y' });
    // the water inside: painted walls (light at the top, dark below), the bed and the bright surface seen from under
    const hi = s < 0 ? [0.16, 0.58, 0.6] : [0.1, 0.42, 0.6], lo = s < 0 ? [0.03, 0.2, 0.3] : [0.015, 0.1, 0.24], cap = (c) => { const k = Math.min(1, 0.95 / (c[0] + c[1] + c[2])); return mulc(c, k * 0.85); }, wall = (a, b) => { const q = (p, y) => [X(p[0]), y, p[1]], [l, r] = s > 0 ? [a, b] : [b, a]; G.gquad(q(l, y0), q(r, y0), q(r, y1), q(l, y1), lo, lo, hi, hi, cap(lo), cap(lo), cap(hi), cap(hi)); };
    G.tag = 1; const ix0 = x0 + 0.08, ix1 = x1 - 0.245, iz0 = z0 + 0.245, iz1 = z1 - 0.08; wall([ix0, iz0], [ix1, iz0]); wall([ix1, iz0], [ix1, iz1]);  
    const bed = (x, y, z) => mulc(mixc(lin('#d9c79a'), hi, 0.35), 0.75 + 0.35 * Kit.vnoise(x * 2.4, z * 2.4, seed)), nX = 4, nZ = 4;
    for (let i = 0; i < nX; i++) for (let j = 0; j < nZ; j++) { const a = ix0 + (ix1 - ix0) * i / nX, b = ix0 + (ix1 - ix0) * (i + 1) / nX, c = iz0 + (iz1 - iz0) * j / nZ, d = iz0 + (iz1 - iz0) * (j + 1) / nZ, h = (x, z) => y0 + 0.02 + 0.16 * Math.max(0, (iz1 - z) / 3 + (x - ix0) / 3 - 0.55), q = (x, z) => [X(x), h(x, z), z]; if (s > 0) T.quad(q(a, d), q(b, d), q(b, c), q(a, c), bed); else T.quad(q(b, d), q(a, d), q(a, c), q(b, c), bed); }
    { const A = [X(ix0), y1 - 0.02, iz0], B = [X(ix1), y1 - 0.02, iz0], C = [X(ix1), y1 - 0.02, iz1], D = [X(ix0), y1 - 0.02, iz1], c = [0.42, 0.78, 0.76]; if (s > 0) G.gquad(A, B, C, D, c, c, c, c, cap(c), cap(c), cap(c), cap(c)); else G.gquad(B, A, D, C, c, c, c, c, cap(c), cap(c), cap(c), cap(c)); }
    aqTankScene(T, s, seed, x0, x1, z0, z1, y0);
    // coursed stone over the plain blocks, a stone a quad
    const face = (px, pz, ry, w, ya, yb, k) => { P.push(px, 0, pz, ry); aqAshlar(P, w, ya, yb, seed + k); P.pop(); };
    face(X((x0 + x1) / 2), z0 - 0.015, Math.PI, x1 - x0, 0.0, y0 - 0.09, 1); face(X((x0 + x1) / 2), z0 - 0.015, Math.PI, x1 - x0, y0, y1, 2); face(X((x0 + x1) / 2), z0 - 0.015, Math.PI, x1 - x0, y1 + 0.1, top, 3);
    face(X(x1 + 0.015), (z0 + z1) / 2, s * Math.PI / 2, z1 - z0, -0.45, y0 - 0.09, 4); face(X(x1 + 0.015), (z0 + z1) / 2, s * Math.PI / 2, z1 - z0, y0, y1, 5); face(X(x1 + 0.015), (z0 + z1) / 2, s * Math.PI / 2, z1 - z0, y1 + 0.1, top, 6);
    face(X((x0 + x1) / 2), z1 + 0.015, 0, x1 - x0, 0.0, y0 - 0.09, 7); face(X((x0 + x1) / 2), z1 + 0.015, 0, x1 - x0, y1 + 0.1, top, 8); face(X(x0 - 0.015), (z0 + z1) / 2, -s * Math.PI / 2, z1 - z0, fy, y0 - 0.09, 9); face(X(x0 - 0.015), (z0 + z1) / 2, -s * Math.PI / 2, z1 - z0, y1 + 0.1, top, 10);
    // glass: iron-blue frames with one bar, and a thin sheen on the panes
    const pane = (px, pz, ry, w) => {
      P.push(px, 0, pz, ry); W.push(px, 0, pz, ry); const ym = (y0 + y1) / 2, h = y1 - y0;
      for (const y of [y0 + 0.03, y1 - 0.03]) P.box(0, y, 0, w, 0.07, 0.1, fr, { skip: '-x+x-z' }); for (const u of [-w / 2 + 0.035, w * 0.02, w / 2 - 0.035]) P.box(u, ym, 0, u === w * 0.02 ? 0.045 : 0.07, h, 0.1, fr, { skip: '-y+y-z' }); for (const sx of [-1, 1]) for (const y of [y0 + 0.03, y1 - 0.03]) P.box(sx * (w / 2 - 0.035), y, 0.055, 0.06, 0.06, 0.03, PAL.brass, { skip: '-z' });
      const z = [0, 0, 0], a = [0.035, 0.05, 0.05], b = [0.1, 0.125, 0.12]; W.tag = 1; W.gquad([-w / 2, y0, 0.02], [w / 2, y0, 0.02], [w / 2, y1, 0.02], [-w / 2, y1, 0.02], z, a, a, z, z, z, z, z);
      for (const [u, t] of [[-w * 0.3, 0.2], [w * 0.14, 0.32]]) W.gquad([u, y0, 0.03], [u + t, y0, 0.03], [u + t + 0.5, y1, 0.03], [u + 0.5, y1, 0.03], z, z, b, b, z, z, z, z);
      const gl = [0.01, 0.16, 0.18]; for (const [r0, r1, k0, k1] of [[0.06, 0.8, 1, 0.45], [0.8, 1.9, 0.45, 0]]) for (const e of [-1, 1]) { const y = (ry ? fy : 0) + 0.03, a = [e * w * 0.55, y, r1], b = [0, y, r1], c = [0, y, r0], d = [e * w * 0.5, y, r0], h = mulc(gl, k1), g = mulc(gl, k0); if (e < 0) W.gquad(a, b, c, d, z, z, z, z, z, h, g, z); else W.gquad(b, a, d, c, z, z, z, z, h, z, z, g); }   // blue-green light on the floor at night
      P.pop(); W.pop();
    };
    pane(X((x0 + 0.3 + x1 - 0.5) / 2), z1 - 0.03, 0, x1 - x0 - 0.8); pane(X(x0 + 0.03), (z0 + 0.62 + z1 - 0.3) / 2, -s * Math.PI / 2, z1 - z0 - 0.92);
    // a round port in the landward wall, and the sea pipe down the end wall
    P.push(X(2.9), 1.5, z0 - 0.02, Math.PI); G.push(X(2.9), 1.5, z0 - 0.05, Math.PI); P.push(0, 0, 0, 0, Math.PI / 2); P.lathe(0, 0, 0, [[0.52, -0.02], [0.52, 0.09], [0.4, 0.09], [0.4, -0.02]], 12, PAL.brass); P.pop();
    for (let k = 0; k < 12; k += 2) { const q = (i) => [Math.sin(i / 12 * Math.PI * 2) * 0.42, Math.cos(i / 12 * Math.PI * 2) * 0.42, 0], c = (p) => mixc(lo, hi, (p[1] + 0.42) / 0.84), a = q(k + 2), b = q(k + 1), d = q(k), o = [0, 0, 0]; G.gquad(o, a, b, d, c(o), c(a), c(b), c(d), cap(c(o)), cap(c(a)), cap(c(b)), cap(c(d))); }
    const T2 = aqTankPen(G); T2.push(0, 0, 0.05); const pool = POOL; POOL = null; aqFish(T2, -0.06, 0.06, 0, Math.PI / 2, 0.34, s < 0 ? 0 : 2); aqFish(T2, 0.12, -0.16, 0, Math.PI / 2, 0.2, 1); POOL = pool; T2.pop(); P.pop(); G.pop();
    gdLimb(P, [X(4.72), -1.1, -4.6], [X(4.72), 2.25, -4.6], 0.09, 0.09, lin('#5a6a5e'), 6); gdLimb(P, [X(4.72), 2.2, -4.6], [X(4.4), 2.2, -4.6], 0.09, 0.09, lin('#5a6a5e'), 6); for (const y of [0.5, 1.5]) P.lathe(X(4.72), y, -4.6, [[0.13, 0], [0.13, 0.08], [0.09, 0.08]], 6, PAL.brass); obstacles.push([X(4.72), -4.6, 0.12]);
  }
  // the front of the roof stands on white posts along the pools; a glazed lantern on the ridge lets the light in
  for (const x of [-4.45, -1.35, 1.35, 4.45]) { footPost(K, f, x, -1.55, 2.78, 0.17, PAL.trim); obstacles.push([x, -1.55, 0.12]); for (const sd of [-1, 1]) if (Math.abs(x + sd) < 4.6) P.beam([x, 2.25, -1.55], [x + sd * 0.45, 2.68, -1.55], 0.08, PAL.trim); }
  P.box(0, 2.74, -1.55, 9.2, 0.18, 0.18, PAL.trim); for (const x of [-4.45, -1.35, 1.35, 4.45]) P.box(x, 2.74, -2.85, 0.14, 0.16, 2.6, PAL.trim); P.box(0, 2.72, -7.35, 2.7, 0.2, 0.2, PAL.trim); P.box(0, 2.72, -4.25, 2.7, 0.2, 0.2, PAL.trim);
  P.push(0, 0, -4.5); const R = Kit.roof(P, 9.2, 6.0, 2.82, { col: roofFn(ROOFC.slate, seed, 0.2), wallCol: PAL.trim, rh: 1.75, oe: 0.35, hip: true, vent: false }); P.pop();
  const cy = 2.82 + 1.75 - 0.35, cw = 0.85, cd = 0.5; P.box(0, cy + 0.12, -4.5, 2 * cw + 0.1, 0.36, 2 * cd + 0.1, PAL.trim);
  for (const [px, pz, ry, w] of [[0, cd, 0, cw], [0, -cd, Math.PI, cw], [cw, 0, Math.PI / 2, cd], [-cw, 0, -Math.PI / 2, cd]]) { G.push(px, cy, -4.5 + pz, ry); G.tag = 1; const a = [0.35, 0.45, 0.5], b = [0.55, 0.68, 0.72]; G.gquad([-w, 0.3, 0], [w, 0.3, 0], [w, 0.78, 0], [-w, 0.78, 0], a, a, b, b, PAL.glassOn, PAL.glassOn, PAL.glassOnD, PAL.glassOnD); G.pop(); P.push(px, cy, -4.5 + pz, ry); for (let i = 0; i <= (w > 0.6 ? 4 : 2); i++) P.box(-w + 2 * w * i / (w > 0.6 ? 4 : 2), 0.54, 0, 0.06, 0.5, 0.06, PAL.trim, { skip: '-y+y' }); P.pop(); }
  P.push(0, cy + 0.8, -4.5); P.box(0, 0, 0, 2 * cw + 0.3, 0.08, 2 * cd + 0.3, PAL.trim); P.lathe(0, 0.03, 0, [[1.38, 0], [0, 0.62]], 4, roofFn(ROOFC.slate, seed, 0.1), { sx: 1.02, sz: 0.66 });
  P.pop(); P.box(0, cy + 1.6, -4.5, 0.04, 0.6, 0.04, PAL.iron); { const pool = POOL; POOL = null; aqFish(aqBrass(P), 0, cy + 1.9, -4.5, 1.1, 0.75, 0); POOL = pool; }   // a brass fish for a weather vane
  void R;
  for (const sx of [-1, 1]) { spar(P, [sx * 1.32, 2.15, -7.5], [sx * 1.32, 2.2, -7.85], 0.05, PAL.iron); gdLamp(K, sx * 1.32, 1.82, -7.84, 1.1); spar(P, [sx * 1.32, 2.12, -7.84], [sx * 1.32, 2.22, -7.84], 0.03, PAL.iron); }
  gdSpill(K, f, 0, -8.8, 2.2, 0.5);
}
/** Coursed stones on a wall face (local +z), one flat quad a stone with the joint showing between them. */
function aqAshlar(P, W, y0, y1, seed) {
  const n = Math.max(1, Math.round((y1 - y0) / 0.42)), h = (y1 - y0) / n; for (let c = 0; c < n; c++) { let u = -W / 2 + 0.02, k = 0; while (u < W / 2 - 0.05) { let w = 0.8 + 0.55 * hash(k, c, seed); if (W / 2 - u - w < 0.5) w = W / 2 - 0.02 - u; const t = hash(k + 3, c, seed), col = mixc(mulc(PAL.stoneL, 0.74 + 0.3 * t), lin('#b9a98a'), 0.3 * hash(k, c + 9, seed)); P.quad([u, y0 + c * h + 0.012, 0], [u + w - 0.025, y0 + c * h + 0.012, 0], [u + w - 0.025, y0 + (c + 1) * h - 0.012, 0], [u, y0 + (c + 1) * h - 0.012, 0], col); u += w; k++; } }
}
function aqBrass(P) { const T = Object.create(P); T._vtx = function (w, col, j, lit) { P._vtx(w, PAL.brass, j, lit); }; return T; }
/** What lives behind the glass: a coral garden with bright reef fish (s < 0), a kelp stand with a silver shoal and two big groupers (s > 0). */
function aqTankScene(T, s, seed, x0, x1, z0, z1, y0) {
  const X = (u) => s * u, stone = lin('#6a6f72'), rock = (x, y, z, r, k) => gdBlob(T, X(x), y, z, r, 0.8, seed + k, [mixc(mulc(stone, 0.5), [0.02, 0.2, 0.3], 0.4), mixc(stone, [0.1, 0.45, 0.5], 0.25)], 4, 6);
  if (s < 0) {
    rock(3.4, y0 + 0.15, -6.1, 0.55, 1); rock(2.5, y0 + 0.1, -5.9, 0.42, 2); rock(3.6, y0 + 0.1, -5.0, 0.36, 3); rock(1.95, y0 + 0.06, -6.5, 0.3, 4);
    [[3.35, 0.5, -6.0, 0.42, 0], [2.5, 0.38, -5.85, 0.36, 2], [3.6, 0.32, -4.95, 0.34, 3], [2.9, 0.06, -4.85, 0.32, 1], [2.0, 0.24, -6.4, 0.34, 4], [2.15, 0.06, -5.0, 0.3, 5], [3.9, 0.1, -5.7, 0.4, 8], [2.95, 0.12, -6.6, 0.4, 7], [1.75, 0.05, -5.6, 0.24, 6]].forEach(([x, y, z, q, k], i) => aqCoral(T, X(x), y0 + y, z, q, k, seed + i));
    [[2.4, 0.72, -5.0, 0.4, 0, 1.4], [2.95, 0.95, -5.3, 0.34, 1, 1.9], [3.4, 0.62, -4.6, 0.3, 0, -1.5], [2.0, 1.0, -5.7, 0.42, 2, 0.4], [3.1, 1.12, -5.9, 0.3, 4, 1.7], [2.2, 0.5, -4.7, 0.24, 4, -1.2], [1.85, 0.75, -6.2, 0.3, 1, 0.1], [3.7, 1.05, -5.0, 0.36, 2, -1.8], [2.7, 0.42, -4.6, 0.22, 1, 1.2]].forEach(([x, y, z, L, k, ry]) => aqFish(T, X(x), y0 + y, z, ry, L, k));
  } else {
    rock(3.5, y0 + 0.1, -6.2, 0.55, 5); rock(2.2, y0 + 0.05, -6.7, 0.4, 6); rock(3.7, y0 + 0.05, -4.8, 0.3, 7);
    for (const [x, z, h] of [[3.8, -6.4, 1.3], [3.0, -6.6, 1.25], [2.0, -6.4, 1.1], [3.9, -5.4, 1.2], [1.85, -5.9, 0.7], [3.5, -4.8, 0.7]]) aqWeed(T, X(x), y0 + 0.05, z, h, seed + x * 3, 6);
    aqCoral(T, X(2.6), y0 + 0.05, -4.8, 0.3, 3, seed); aqStar(T, X(3.0), y0 + 0.05, -4.6, 0.15, 0); aqStar(T, X(1.8), y0 + 0.05, -5.0, 0.13, 2);
    for (let i = 0; i < 12; i++) aqFish(T, X(1.95 + (i * 0.37) % 1.7), y0 + 0.72 + 0.42 * hash(i, seed, 1), -5.9 + (i * 0.29) % 1.35, 1.35 + 0.3 * hash(i, seed, 2), 0.23, 3, 0.55, true);
    aqFish(T, X(2.75), y0 + 0.4, -5.1, -1.3, 0.72, 2, 0.8); aqFish(T, X(2.1), y0 + 0.36, -6.1, 0.3, 0.6, 4, 0.8);
  }
}
/** A closed low hipped roof for the far versions (eight triangles). */
function aqFarHip(P, w, d, y, rh, col) { const a = w / 2, b = d / 2, r = Math.max(0.1, a - b), A = [-a, y, b], B = [a, y, b], C = [a, y, -b], D = [-a, y, -b], L = [-r, y + rh, 0], R = [r, y + rh, 0]; P.quad(A, B, R, L, col); P.quad(C, D, L, R, col); P.tri(B, C, R, col); P.tri(D, A, L, col); P.quad(D, C, B, A, mulc(col, 0.6)); }
/** The far version: pool walls round open water, the shade roof, and at step 3 the two tanks under slate. */
function aqFar(P, lv) {
  const tank = (x, w) => { P.box(x, -0.7, 1.1, w, 1.6, 4.7, PAL.stone, { skip: '-y+y' }); P.quad([x - w / 2, 0.08, 3.45], [x + w / 2, 0.08, 3.45], [x + w / 2, 0.08, -1.25], [x - w / 2, 0.08, -1.25], PAL.granite); P.quad([x - w / 2 + 0.4, 0.11, 3.05], [x + w / 2 - 0.4, 0.11, 3.05], [x + w / 2 - 0.4, 0.11, -0.85], [x - w / 2 + 0.4, 0.11, -0.85], lv === 3 ? AQ_DEEP : AQ_WATER); };
  const D = lv === 1 ? 2.9 : 4.6; P.quad([-D, -0.02, -1.25], [D, -0.02, -1.25], [D, -0.02, -4.0], [-D, -0.02, -4.0], lv === 1 ? GD_DRIFT : WOOD_L);
  if (lv === 1) { tank(0, 5.4); P.box(0, 2.5, -2.7, 6.2, 0.14, 3.1, THATCH, { rx: -0.16 }); return; }
  tank(-2.6, 3.9); tank(2.6, 3.9);
  if (lv === 2) { P.push(0, 0, -2.62); aqFarHip(P, 9.6, 3.5, 2.2, 1.35, THATCH); P.pop(); return; }
  for (const s of [-1, 1]) P.box(s * 2.93, 1.05, -5.8, 3.1, 3.3, 3.15, PAL.stoneL, { skip: '-y+y' });
  P.push(0, 0, -4.5); aqFarHip(P, 9.9, 6.7, 2.62, 1.92, ROOFC.slate); P.box(0, 4.7, 0, 1.7, 0.7, 1.0, PAL.trim, { skip: '-y+y' }); aqFarHip(P, 2.0, 1.4, 5.0, 0.6, ROOFC.slate); P.pop();
}

// ───────────── the care pen's parts ─────────────
const CP_REED = lin('#cdb277'), CP_BLUE = lin('#7fa9ae');
function cpG(K, f, lx, lz) { const [x, z] = toWorld(f, lx, lz); return K.H(x, z) - f.y; }
/** One straight run of fence, its posts sunk in the ground: 'drift' woven driftwood, 'reed' a tall screen, 'rail' rails and rope mesh, 'net' a netted sea fence with floats. */
function cpFence(K, f, ax, az, bx, bz, style, seed) {
  const P = K.P, L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / (style === 'net' ? 1.75 : 1.35))), h = { drift: 1.05, reed: 1.6, rail: 1.05, net: 1.5 }[style], u = [(bx - ax) / L, (bz - az) / L], at = (t, o = 0) => [ax + (bx - ax) * t - u[1] * o, az + (bz - az) * t + u[0] * o], H = (k) => hash(k, seed, 6);
  const topAt = (t) => { const [x, z] = at(t), g = cpG(K, f, x, z); return style === 'net' ? Math.max(g + h, -f.y + 1.15) : g + h; };
  for (let k = 0; k <= n; k++) { const [x, z] = at(k / n), g = cpG(K, f, x, z), y = topAt(k / n); if (style === 'drift') gdLimb(P, [x + 0.05 * (H(k) - 0.5), g - 0.35, z], [x, y + 0.02 + 0.2 * H(k + 9), z], 0.085, 0.055, gdDrift(k, seed), 5); else { P.box(x, (g - 0.35 + y + 0.08) / 2, z, 0.12, y + 0.08 - g + 0.35, 0.12, style === 'net' ? PAL.tar : WOOD_D, { skip: '-y+y' }); P.lathe(x, y + 0.08, z, [[0.11, 0], [0, 0.09]], 4, style === 'net' ? PAL.rope : WOOD); } }
  for (let k = 0; k < n; k++) {
    const t0 = k / n, t1 = (k + 1) / n, y0 = topAt(t0) - h, y1 = topAt(t1) - h, line = (yy, o0, o1, r, col) => { const a = at(t0, o0), b = at(t1, o1); gdLimb(P, [a[0], y0 + yy, a[1]], [b[0], y1 + yy, b[1]], r * 0.7, r * 0.7, col, 4); };
    if (style === 'drift') for (let q = 0; q < 5; q++) { const s = (q + k) % 2 ? 1 : -1, a = at(t0 - 0.12 / L, s * 0.075), b = at(t1 + 0.12 / L, -s * 0.075), y = 0.16 + q * 0.19; gdLimb(P, [a[0], y0 + y + 0.06 * (H(q + k * 5) - 0.5), a[1]], [b[0], y1 + y + 0.06 * (H(q + k * 7) - 0.5), b[1]], 0.05 + 0.02 * H(q), 0.035, gdDrift(q + k * 5, seed), 4); }
    else if (style === 'reed') {
      const m = 7; for (let q = 0; q < m; q++) { const a = at(t0 + (t1 - t0) * q / m), b = at(t0 + (t1 - t0) * (q + 1) / m), o = q % 2 ? 0.02 : -0.02, yb0 = y0 + (y1 - y0) * q / m + 0.02, tp = h - 0.12 + 0.12 * H(q + k * 11), c = mulc(CP_REED, 0.74 + 0.36 * H(q * 3 + k)); P.quad([a[0] - u[1] * o, yb0, a[1] + u[0] * o], [b[0] - u[1] * o, yb0, b[1] + u[0] * o], [b[0] - u[1] * o, yb0 + tp, b[1] + u[0] * o], [a[0] - u[1] * o, yb0 + tp - 0.03, a[1] + u[0] * o], c); }
      for (const yy of [0.3, 0.85, 1.36]) line(yy, 0.045, 0.045, 0.055, WOOD);
    } else {
      line(h - 0.06, 0, 0, 0.075, style === 'net' ? PAL.rope : WOOD); line(style === 'net' ? 0.35 : 0.2, 0, 0, 0.055, style === 'net' ? PAL.rope : WOOD);
      const m = style === 'net' ? 3 : 4, lo = style === 'net' ? 0.35 : 0.2, hi = h - 0.08, w = 0.016, p = (t, y) => { const q = at(t0 + (t1 - t0) * t); return [q[0], y0 + (y1 - y0) * t + y, q[1]]; }, c = style === 'net' ? lin('#6f8f86') : PAL.rope, dt = (hi - lo) / (L / n);   // cords crossing at about 45 degrees
      for (let q = -Math.ceil(dt * m); q < m; q++) for (const s of [0, 1]) { let a = q / m, b = a + dt, ya = lo, yb = hi; if (b <= 0.01) continue; if (a < 0) { ya = lo + (hi - lo) * (-a / dt); a = 0; } if (b > 1) { yb = lo + (hi - lo) * ((1 - (q / m)) / dt); b = 1; } const A = s ? 1 - a : a, B = s ? 1 - b : b; P.quad([p(A, ya)[0], p(A, ya)[1] - w, p(A, ya)[2]], [p(B, yb)[0], p(B, yb)[1] - w, p(B, yb)[2]], [p(B, yb)[0], p(B, yb)[1] + w, p(B, yb)[2]], [p(A, ya)[0], p(A, ya)[1] + w, p(A, ya)[2]], mulc(c, 0.85 + 0.25 * H(q + s * 5))); }
      if (style === 'net' && Math.max(y0, y1) < -f.y + 0.02) { const q = at((t0 + t1) / 2, 0.02); gdBlob(P, q[0], -f.y + 0.07, q[1], 0.13, 0.85, seed + k, [lin('#a8452e'), lin('#e8703a')], 3, 5); spar(P, [q[0], -f.y + 0.1, q[1]], [q[0], (y0 + y1) / 2 + h - 0.06, q[1]], 0.025, PAL.rope); }
    }
  }
}
/** Two gate posts (0.8 m either side) and a leaf standing open to side sd (+1 seawards). */
function cpGate(K, f, x, z, sd, style, seed) {
  const P = K.P, g = cpG(K, f, x, z), h = style === 'reed' ? 1.7 : style === 'net' ? 1.6 : 1.2, c = style === 'drift' ? null : style === 'net' ? PAL.tar : WOOD_D;
  for (const s of [-1, 1]) if (c) { P.box(x + s * 0.8, g + (h - 0.35) / 2, z, 0.17, h + 0.35, 0.17, c); P.lathe(x + s * 0.8, g + h, z, [[0.15, 0], [0.15, 0.04], [0, 0.13]], 4, WOOD); } else gdLimb(P, [x + s * 0.82, g - 0.4, z], [x + s * 0.8, g + h, z], 0.12, 0.09, gdDrift(s, seed), 6);
  P.push(x - 0.8, 0, z + sd * 0.12, sd > 0 ? 0 : Math.PI); const ge = cpG(K, f, x - 0.8, z + sd * 0.8), y = Math.max(g, ge) + 0.1, w = 1.3, col = (k) => (c ? mulc(style === 'net' ? CP_BLUE : lin('#6f9a96'), 0.8 + 0.3 * hash(k, seed, 9)) : gdDrift(k + 20, seed)), hh = h - 0.32;
  for (const u of [0.04, w]) P.box(0, y + hh / 2, u, 0.07, hh, 0.09, col(1)); for (const q of [0.08, hh / 2, hh - 0.06]) P.box(0, y + q, w / 2, 0.05, 0.09, w, col(q * 9), { skip: '-z+z' }); spar(P, [0.02, y + 0.1, 0.06], [0.02, y + hh - 0.1, w - 0.04], 0.04, col(5), 0.08); for (let k = 1; k < 4; k++) P.box(-0.03, y + hh / 2, w * k / 4, 0.025, hh - 0.1, 0.13, col(k + 6), { skip: '-y+y' }); P.pop();
}
function cpNest(P, x, z, r, seed) {   // straw heaped in a ring, soft in the middle
  const c = lin('#dcc27a'), n = 11, at = (rr, k, y) => { const a = (k % n) / n * Math.PI * 2, j = 0.88 + 0.24 * hash(k % n, seed, y * 10 | 0); return [x + Math.sin(a) * rr * r * j, y, z + Math.cos(a) * rr * r * j]; }, R = [[1.12, -0.1], [0.95, 0.16], [0.7, 0.24], [0.45, 0.08], [0.001, 0.06]];
  for (let i = 0; i < 4; i++) for (let k = 0; k < n; k++) P.quad(at(R[i][0], k, R[i][1]), at(R[i][0], k + 1, R[i][1]), at(R[i + 1][0], k + 1, R[i + 1][1]), at(R[i + 1][0], k, R[i + 1][1]), mulc(c, 0.8 + 0.1 * i + 0.16 * hash(i, k, seed)));
  for (let k = 0; k < 16; k++) { const a = k * 2.4, d = r * (0.75 + 0.4 * hash(k, seed, 4)), p = [x + Math.sin(a) * d, 0.12 + 0.08 * hash(k, seed, 5), z + Math.cos(a) * d]; spar(P, p, [p[0] + Math.cos(a) * 0.24, p[1] + 0.1 * (hash(k, seed) - 0.3), p[2] - Math.sin(a) * 0.24], 0.018, mulc(c, 1.1)); }
}
function cpPerch(P, x, z, seed) {
  gdLimb(P, [x, -0.4, z], [x + 0.03, 1.25, z], 0.075, 0.055, gdDrift(1, seed), 6); gdLimb(P, [x - 0.62, 1.2, z + 0.05], [x + 0.66, 1.27, z - 0.05], 0.05, 0.04, gdDrift(2, seed), 6); gdLimb(P, [x, 0.5, z], [x - 0.5, 0.86, z + 0.32], 0.045, 0.028, gdDrift(3, seed)); gdLimb(P, [x + 0.01, 0.68, z], [x + 0.36, 0.95, z + 0.26], 0.04, 0.025, gdDrift(4, seed));
  P.lathe(x + 0.03, 1.14, z, [[0.085, 0], [0.09, 0.09], [0.08, 0.18]], 6, PAL.rope); for (const s of [-0.4, 0.42]) P.box(x + s, 1.235 + s * 0.05, z - s * 0.08, 0.26, 0.12, 0.12, mulc(PAL.rope, 0.85)); P.box(x, 0.02, z + 0.35, 0.55, 0.012, 0.42, lin('#d9bd74'));
  gdLimb(P, [x + 0.55, -0.2, z + 0.75], [x + 0.55, 0.36, z + 0.72], 0.19, 0.17, gdDrift(6, seed), 7); P.lathe(x + 0.55, 0.355, z + 0.72, [[0.17, 0], [0, 0.01]], 7, gdDrift(9, seed));
}
function cpPail(P, seed) { P.lathe(0, 0, 0, [[0.13, 0], [0.18, 0.3], [0.155, 0.3], [0.13, 0.2], [0, 0.19]], 8, lin('#8fa3a0')); for (let i = 0; i < 3; i++) aqFish(P, -0.05 + i * 0.05, 0.24, (i - 1) * 0.05, i * 1.9, 0.24, 3, 0.55, true); spar(P, [-0.17, 0.29, 0], [0, 0.42, 0.08], 0.018, PAL.iron); spar(P, [0, 0.42, 0.08], [0.17, 0.29, 0], 0.018, PAL.iron); }
/** A carved seabird on a gate post: the pen's mark, driftwood first and painted later. */
function cpBird(P, x, y, z, s, c, wing) { P.push(x, y, z, 0.7); gdBlob(P, 0, 0.16 * s, 0, 0.2 * s, 0.8, 5, [mulc(c, 0.8), c], 4, 6); gdLimb(P, [0, 0.2 * s, 0.1 * s], [0, 0.42 * s, 0.2 * s], 0.08 * s, 0.065 * s, c); gdBlob(P, 0, 0.46 * s, 0.22 * s, 0.095 * s, 1, 6, [c, c], 3, 5); gdLimb(P, [0, 0.46 * s, 0.28 * s], [0, 0.43 * s, 0.46 * s], 0.035 * s, 0.01, lin('#e0a040'), 4); for (const sd of [-1, 1]) P.tri([sd * 0.13 * s, 0.27 * s, 0.12 * s], [sd * 0.2 * s, 0.14 * s, -0.05 * s], [sd * 0.05 * s, 0.2 * s, -0.46 * s], wing); P.tri([-0.09 * s, 0.2 * s, -0.15 * s], [0.09 * s, 0.2 * s, -0.15 * s], [0, 0.2 * s, -0.42 * s], c); P.pop(); }
/** The separate shelter: a small boarded hut on corner stones, a dark round-topped doorway full of straw towards the yard. */
function cpHut(K, x, z, seed) {
  const P = K.P, b = (k) => mulc(CP_BLUE, 0.8 + 0.28 * hash(k, seed, 2)), w = 0.6, d = 0.82, h = 1.12; P.push(x - 0.1, 0, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * (w - 0.1), -0.02, sz * (d - 0.1), 0.26, 0.26, 0.26, PAL.stoneD);
  P.box(0, 0.13, 0, 2 * w, 0.08, 2 * d, WOOD); for (let k = 0; k < 6; k++) { const u = -d + (k + 0.5) * d / 3; P.box(-w, 0.125 + h / 2, u, 0.05, h - 0.05, d / 3 - 0.012, b(k), { skip: '-y+y-z+z' }); } for (const sz of [-1, 1]) for (let k = 0; k < 4; k++) { const u = -w + (k + 0.5) * w / 2; P.box(u, 0.15 + h / 2, sz * d, w / 2 - 0.012, h, 0.05, b(k + 10 * sz), { skip: '-y-x+x' }); }
  for (const sz of [-1, 1]) P.box(w, 0.125 + h / 2, sz * (d - 0.2), 0.05, h - 0.05, 0.4, b(20 + sz), { skip: '-y' }); P.box(w, 0.15 + h - 0.18, 0, 0.05, 0.26, 0.86, b(22)); for (const sz of [-1, 1]) spar(P, [w + 0.01, 0.82, sz * 0.43], [w + 0.01, 1.03, sz * 0.2], 0.05, b(23), 0.12); P.box(w - 0.03, 0.6, 0, 0.02, 0.94, 0.86, lin('#2a231d')); gdBlob(P, w - 0.2, 0.17, 0, 0.4, 0.45, seed, [lin('#b89a56'), lin('#e0c678')], 4, 9);
  P.push(0, 0, 0, Math.PI / 2); Kit.roof(P, 2 * d, 2 * w, 0.15 + h, { col: roofFn(ROOFC.shingle, seed, 0.45), wallCol: b(30), rh: 0.5, oe: 0.16, ov: 0.14, vent: false, trim: PAL.trim }); P.pop();
  P.pop();
}
/** The covered handling bay beside the yard: a boarded lean-to with a work table, shelves, a sling balance and a lamp. */
function cpBay(K, f, seed, boxes, obstacles, walk) {
  const P = K.P, x0 = 3.45, x1 = 5.85, z0 = -2.45, z1 = 0.65, fy = 0.12, cx = (x0 + x1) / 2, b = (k) => mulc(CP_BLUE, 0.78 + 0.3 * hash(k, seed, 12)); aqDeck(K, f, x0 - 0.2, x1 + 0.1, z0 - 0.05, z1 + 0.15, fy, seed, false); walk.push({ x0: x0 - 0.25, x1: x1 + 0.1, z0: z0 - 0.05, z1: z1 + 0.15, y: fy });
  for (const x of [x0, x1]) for (const [z, h] of [[z0, 2.33], [z1, 2.33]]) { footPost(K, f, x, z, h, 0.15); if (z === z1) { obstacles.push([x, z, 0.1]); P.beam([x, 1.95, z], [x + (x === x0 ? 0.42 : -0.42), 2.26, z], 0.08, WOOD); } }
  const nb = 7; for (let k = 0; k < nb; k++) { const w = (x1 - x0) / nb; P.box(x0 + w * (k + 0.5), fy + 1.12, z0, w - 0.005, 2.2, 0.05, b(k), { skip: '-y+y-x+x' }); } for (let k = 0; k < 8; k++) { const w = (z1 - z0) / 8, h = k < 5 ? 2.2 : 1.1; P.box(x1, fy + h / 2, z0 + w * (k + 0.5), 0.05, h, w - 0.005, b(k + 20), { skip: '-y+y-z' }); } P.box(x1, fy + 1.13, z1 - 0.6, 0.12, 0.05, 1.2, WOOD_L);
  for (const s of [-1, 1]) { P.beam([cx - s * 0.85, fy + 0.45, z0 - 0.05 - 0.03 * (s + 1)], [cx + s * 0.62, fy + 1.75, z0 - 0.05 - 0.03 * (s + 1)], 0.05, WOOD_L); P.box(cx + s * 0.78, fy + 1.89, z0 - 0.05 - 0.03 * (s + 1), 0.46, 0.15, 0.03, PAL.trim, { rz: s * 0.724 }); }   // the skiff's oars, crossed on the wall by the path
  boxes.push({ x: cx, z: z0, hw: (x1 - x0) / 2 + 0.08, hd: 0.08 }, { x: x1, z: (z0 + z1) / 2, hw: 0.08, hd: (z1 - z0) / 2 + 0.08 });
  for (const z of [z0, -0.95, 0.1, z1]) P.box(cx, 2.32, z, x1 - x0 + 0.06, 0.13, 0.12, WOOD); for (const x of [x0, x1]) P.box(x, 2.3, (z0 + z1) / 2, 0.1, 0.14, z1 - z0, WOOD);
  P.push(cx, 0, (z0 + z1) / 2, Math.PI / 2); Kit.roof(P, z1 - z0, x1 - x0, 2.45, { col: roofFn(ROOFC.green, seed, 0.25), wallCol: b(40), rh: 0.95, oe: 0.4, ov: 0.35, vent: false, trim: PAL.trim }); P.pop();
  // the table with a towel and a carrying box on it, shelves of jars, a sink under the shelf
  const tx = 4.75, tz = -0.75; P.box(tx, fy + 0.84, tz, 0.95, 0.07, 1.5, WOOD_L); for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(tx + sx * 0.4, fy + 0.4, tz + sz * 0.66, 0.08, 0.82, 0.08, WOOD_D, { skip: '-y+y' }); P.box(tx, fy + 0.25, tz, 0.8, 0.04, 1.36, WOOD); boxes.push({ x: tx, z: tz, hw: 0.48, hd: 0.76 });
  P.box(tx - 0.06, fy + 0.9, tz + 0.3, 0.7, 0.05, 0.62, lin('#f0ece0')); P.box(tx, fy + 0.95, tz + 0.12, 0.5, 0.06, 0.14, lin('#d98a72')); P.push(tx + 0.05, fy + 0.875, tz - 0.42, 0.2); P.box(0, 0.17, 0, 0.52, 0.34, 0.42, WOOD); P.box(0, 0.35, 0, 0.44, 0.03, 0.34, lin('#e0c678')); spar(P, [-0.24, 0.34, 0], [0, 0.56, 0], 0.03, PAL.rope); spar(P, [0, 0.56, 0], [0.24, 0.34, 0], 0.03, PAL.rope); P.pop();
  P.push(tx - 0.1, fy + 0.27, tz + 0.2, 0.5); Kit.prop.fishBox(P, 3); P.pop();
  for (const [y, n] of [[1.25, 6], [1.68, 5]]) { P.box(cx, fy + y, z0 + 0.17, 1.9, 0.045, 0.28, WOOD_L); for (const s of [-1, 1]) P.box(cx + s * 0.8, fy + y - 0.1, z0 + 0.12, 0.05, 0.18, 0.18, WOOD_D); for (let i = 0; i < n; i++) { const c = [lin('#c9762e'), lin('#5a9aa0'), lin('#e9e2cc'), lin('#7f9a4a')][Math.floor(hash(i, seed, y * 7) * 4)], hh = 0.13 + 0.12 * hash(i, seed, 9); P.lathe(cx - 0.75 + i * (1.5 / (n - 1)), fy + y + 0.02, z0 + 0.17, [[0.065, 0], [0.065, hh], [0, hh + 0.06]], 5, c); } }
  P.box(4.0, fy + 0.42, z0 + 0.36, 0.8, 0.84, 0.55, b(50), { skip: '-y' }); P.box(4.0, fy + 0.86, z0 + 0.36, 0.86, 0.05, 0.6, PAL.stoneL); P.box(4.0, fy + 0.89, z0 + 0.38, 0.52, 0.012, 0.36, AQ_WATER); boxes.push({ x: 4.0, z: z0 + 0.36, hw: 0.43, hd: 0.3 });
  spar(P, [5.36, 2.28, 0.1], [5.36, 2.02, 0.1], 0.022, PAL.iron); P.lathe(5.36, 1.88, 0.1, [[0.02, 0], [0.09, 0.03], [0.09, 0.12], [0.02, 0.15]], 7, PAL.brass); for (const s of [-1, 1]) { spar(P, [5.36, 1.88, 0.1], [5.36 + s * 0.26, 1.42, 0.1], 0.018, PAL.rope); } P.box(5.36, 1.4, 0.1, 0.56, 0.03, 0.36, lin('#e9e2cc'), { rz: 0.03 });   // the sling balance
  spar(P, [cx, 2.28, -0.95], [cx, 2.2, -0.95], 0.03, PAL.iron); gdLamp(K, cx, 1.86, -0.95, 1.2); gdSpill(K, f, cx, -0.1, 2.6, 0.55, fy);
}
/** The gate to the open sea: a netted hatch raised between two tall posts by a rope over a pulley. */
function cpWaterGate(K, f, x, z, seed) {
  const P = K.P, sea = -f.y, top = sea + 2.35, g = cpG(K, f, x, z); for (const s of [-1, 1]) { P.box(x + s * 0.75, (g - 0.4 + top) / 2, z, 0.17, top - g + 0.4, 0.17, PAL.tar); P.lathe(x + s * 0.75, top, z, [[0.14, 0], [0, 0.12]], 4, PAL.rope); }
  P.box(x, top - 0.1, z, 1.85, 0.15, 0.2, WOOD); P.lathe(x, top - 0.32, z, [[0.03, 0], [0.09, 0.04], [0.03, 0.14]], 6, PAL.brass);
  const y0 = g - 0.05, y1 = sea + 0.62; for (const y of [y0 + 0.1, y1]) P.box(x, y, z, 1.32, 0.09, 0.07, CP_BLUE); for (let k = 0; k < 6; k++) P.box(x - 0.6 + k * 0.24, (y0 + y1) / 2, z, 0.045, y1 - y0, 0.045, mulc(CP_BLUE, 0.85 + 0.25 * hash(k, seed)), { skip: '-y+y' });
  spar(P, [x, y1, z], [x, top - 0.3, z], 0.035, PAL.rope); spar(P, [x + 0.05, top - 0.3, z], [x + 0.72, sea + 1.0, z + 0.1], 0.03, PAL.rope);
}
function cpRing(P, x, y, z, ry) { P.push(x, y, z, ry, Math.PI / 2); for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, b = (k + 1) / 10 * Math.PI * 2; gdLimb(P, [Math.sin(a) * 0.27, 0.11, Math.cos(a) * 0.27], [Math.sin(b) * 0.27, 0.11, Math.cos(b) * 0.27], 0.075, 0.075, k % 5 < 1 ? lin('#f1ede2') : lin('#d8492e'), 4); } P.pop(); }   // a life ring
/** The far version: fence lines, the two or three roofs, and at step 3 the tidal pen's posts and walk. */
function cpFar(P, lv) {
  const c = lv === 1 ? GD_DRIFT : CP_REED, h = lv === 1 ? 0.95 : 1.55, xl = lv === 1 ? -3.3 : -4.9, wall = (x, z, w, d, hh, col) => P.box(x, hh / 2 - 0.2, z, w, hh + 0.3, d, col, { skip: '-y+y' + (w > d ? '-x+x' : '-z+z') });
  wall((xl - 0.8) / 2, -2.6, -0.8 - xl, 0.07, h, c); wall(2.05, -2.6, 2.5, 0.07, h, c); wall(xl, 0, 0.07, 5.2, h, c); if (lv < 3) wall(3.3, 0, 0.07, 5.2, h, c);
  P.box(-2.05, 2.16, -1.35, 3.0, 0.14, 2.8, THATCH, { rx: 0.18 }); if (lv === 1) return;
  P.box(-4.1, 0.6, 0.55, 1.2, 1.3, 1.6, CP_BLUE, { skip: '-y+y' }); P.push(-4.12, 0, 0.55, Math.PI / 2); aqFarHip(P, 1.9, 1.5, 1.2, 0.55, ROOFC.shingle); P.pop(); P.quad([1.0, 0.3, 2.0], [2.75, 0.3, 2.0], [2.75, 0.3, 0.25], [1.0, 0.3, 0.25], AQ_WATER);
  if (lv === 2) return;
  P.box(4.65, 1.1, -2.45, 2.4, 2.5, 0.1, CP_BLUE, { skip: '-y+y' }); P.box(5.85, 1.1, -1.1, 0.1, 2.5, 2.6, CP_BLUE, { skip: '-y+y' }); P.push(4.65, 0, -0.9, Math.PI / 2); aqFarHip(P, 3.8, 3.2, 2.15, 1.25, ROOFC.green); P.pop();
  P.box(2.5, -0.45, 8.2, 1.25, 0.12, 7.8, WOOD_L, { skip: '-y' }); for (const [x, z] of [[-3.4, 12], [-3.4, 8], [1.7, 12]]) P.box(x, -0.9, z, 0.14, 2.4, 0.14, PAL.tar, { skip: '-y+y' });
}
export { houseCourses, houseBoards, houseReveal, houseLog, houseLash, HC };   // key-hut.js builds the hut at the camp with them
