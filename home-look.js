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

const { PAL, lin, hash, ROOFC } = Kit;
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const THATCH = lin('#b59a5e'), SOIL = lin('#4a3a2a'), WATER = lin('#2f6f7a'), WATER_D = lin('#1f4f5c'), SAND = lin('#d9c79a');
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
/** A fish on a board with a plaque under it (trophy mounts); len in metres, facing +z. */
function fishMount(K, lx, ly, lz, len, seed) {
  const L = Math.max(0.35, Math.min(2.4, len)), body = mixc(lin('#7f98a8'), lin('#9a8a5a'), hash(seed, 2)), belly = lin('#e8e4d6');
  K.P.box(lx, ly, lz - 0.02, L * 1.25, Math.max(0.36, L * 0.38), 0.05, mulc(WOOD_D, 1.1));
  K.P.push(lx, ly + 0.02, lz + 0.06, 0, 0, Math.PI / 2);
  K.P.lathe(0, -L * 0.42, 0, [[0, 0], [L * 0.08, L * 0.12], [L * 0.12, L * 0.38], [L * 0.09, L * 0.62], [L * 0.03, L * 0.8], [0, L * 0.82]], 6, (x, y, z) => (z > 0.0 ? body : mixc(body, belly, 0.5)), { sz: 0.45 });
  K.P.pop();
  K.P.tri([lx + L * 0.4, ly + 0.02, lz + 0.06], [lx + L * 0.58, ly + L * 0.16, lz + 0.06], [lx + L * 0.58, ly - L * 0.14, lz + 0.06], mulc(body, 0.85));
  K.P.box(lx, ly - Math.max(0.36, L * 0.38) / 2 - 0.1, lz, 0.32, 0.1, 0.03, PAL.brass);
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
      let c = toneOf(mixc(o.col, lin('#b9775a'), hash(k * 50, r) * 0.45), k, 0.42); if (o.soot) c = mixc(c, PAL.soot, o.soot((p + q) / 2, ya) * 0.8);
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
  for (const sz of o.one ? [1] : [1, -1]) { const sk = { skip: sz > 0 ? '-z' : '+z' }; for (const v of y) P.box(w / 2, v, sz * 0.04, w - 0.08, 0.11, 0.035, mulc(col, 0.7), sk); if (o.brace) P.beam([0.1, y[1] + 0.05, sz * 0.038], [w - 0.1, y[0] - 0.05, sz * 0.038], 0.03, mulc(col, 0.74), 0.1); }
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
  else if (k === 'tongs') for (const s of [-1, 1]) { P.beam([s * 0.05, -0.62, 0], [-s * 0.03, -0.16, 0], 0.022, PAL.iron); P.beam([-s * 0.03, -0.16, 0], [s * 0.04, 0, 0], 0.026, PAL.iron); }
  else if (k === 'coil') { P.push(0, -0.2, 0, 0, Math.PI / 2); P.lathe(0, -0.03, 0, [[0.12, 0], [0.2, 0], [0.2, 0.07], [0.12, 0.07]], 8, PAL.rope); P.pop(); }
  else if (k === 'brace') { P.box(0, -0.05, 0, 0.09, 0.04, 0.04, H, B); P.beam([0, -0.05, 0], [0, -0.14, 0], 0.025, M); P.beam([0, -0.14, 0], [0.11, -0.16, 0], 0.025, M); P.beam([0.11, -0.16, 0], [0.11, -0.3, 0], 0.03, H); P.beam([0.11, -0.3, 0], [0, -0.32, 0], 0.025, M); P.beam([0, -0.32, 0], [0, -0.55, 0], 0.022, M); }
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
  P.beam([x, y + 0.02, z + 0.2], [x, y + 0.02, z + 0.36], 0.045, IRON_L); P.beam([x - 0.15, y - 0.02, z + 0.34], [x + 0.15, y + 0.06, z + 0.34], 0.025, IRON_L);
}
/** Trodden ground round a working building: flush with the yard, its edge sunk into the grass, with chips or ash scattered on it. */
function shopYard(K, f, cx, cz, rx, rz, seed, col, fleck = null, n = 20) {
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
  for (let k = 0; k < n; k++) { Wl.gquad([x, y, z], p(0.5, k), p(0.5, k + 1), [x, y, z], c0, c0, c0, c0, C[0], C[1], C[1], C[0]); Wl.gquad(p(0.5, k), p(1, k), p(1, k + 1), p(0.5, k + 1), c0, c0, c0, c0, C[1], C[2], C[2], C[1]); }
}
/** A soft glow in the air in front of a fire, facing the frame's +z at z. */
function shopHalo(K, x, y, z, rx, ry, s, tag = 1, n = 12) {
  const Wl = K.Wl, c0 = [0, 0, 0], C = [s, s * 0.4, 0].map((k) => mulc(PAL.glow, k)), p = (r, k) => { const a = k / n * Math.PI * 2; return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r, z]; }; Wl.tag = tag;
  for (let k = 0; k < n; k++) { Wl.gquad([x, y, z], p(0.45, k), p(0.45, k + 1), [x, y, z], c0, c0, c0, c0, C[0], C[1], C[1], C[0]); Wl.gquad(p(0.45, k), p(1, k), p(1, k + 1), p(0.45, k + 1), c0, c0, c0, c0, C[1], C[2], C[2], C[1]); }
}
/** A bed of coals w x d at (x, y, z): glowing lumps, dull red by day and bright at night, on a dark bed. */
function shopEmbers(K, x, y, z, w, d, seed, n = 9) {
  K.P.box(x, y - 0.03, z, w, 0.06, d, COAL); K.G.tag = 1;
  for (let i = 0; i < n; i++) {
    const h = hash(i, seed, 1), px = x + (hash(i, seed, 2) - 0.5) * w * 0.78, pz = z + (hash(i, seed, 3) - 0.5) * d * 0.78, r = (0.09 + 0.07 * h) * Math.min(1.2, w * 1.4), t = 0.05 + 0.06 * h, dk = lin('#5a1c0c'), md = lin('#e0641c'), lo = lin('#a8300c'), hi = lin('#ffb04a');
    for (let k = 0; k < 4; k++) { const a = k * 1.571 + h * 3, b = a + 1.571; K.G.gquad([px + Math.sin(a) * r, y - 0.005, pz + Math.cos(a) * r], [px + Math.sin(b) * r, y - 0.005, pz + Math.cos(b) * r], [px, y + t, pz], [px, y + t, pz], dk, dk, md, md, lo, lo, hi, hi); }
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
  P.beam([x0, y, z0], [x1, y, z1], 0.045, mulc(DRIFT_D, 0.8));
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
  const e = X + 0.5, T = { col: THATCH, seed, th: 0.12, rag: 0.55, v: 0.3, under: mulc(THATCH, 0.42) };
  shopCourses(P, [-e, 2.0, zf + 0.72], [e, 2.0, zf + 0.72], [e, hr + 0.1, zr], [-e, hr + 0.1, zr], 4, 9, T);
  shopCourses(P, [e, 1.73, zb - 0.62], [-e, 1.73, zb - 0.62], [-e, hr + 0.1, zr], [e, hr + 0.1, zr], 5, 9, { ...T, seed: seed + 3, moss: 0.12 });
  shopLog(P, [-e - 0.06, hr + 0.14, zr], [e + 0.06, hr + 0.14, zr], 0.15, 0.15, mulc(THATCH, 0.8), 7);
  for (let i = 0; i < 5; i++) { const x = -2.4 + i * 1.2; P.beam([x - 0.16, hr - 0.08, zr + 0.42], [x + 0.1, hr + 0.36, zr - 0.06], 0.045, DRIFT_D); P.beam([x + 0.16, hr - 0.08, zr - 0.42], [x - 0.1, hr + 0.36, zr + 0.06], 0.045, DRIFT_D); }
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
  P.lathe(2.0, -0.1, 0.05, [[0.25, 0], [0.23, 0.5], [0, 0.5]], 8, (x, y) => (y > f.y + 0.38 ? CHIP : WOOD)); P.beam([2.0, 0.42, 0.05], [2.22, 0.78, 0.22], 0.04, lin('#a8713f')); P.box(2.0, 0.44, 0.05, 0.05, 0.16, 0.2, IRON_L, { ry: 0.9 });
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
  const y = q.v1 + 0.02 - h * 0.9 * Math.cos(open), z = 0.07 + h * 0.9 * Math.sin(open); P.beam([q.u1 - 0.12, q.v0 - 0.02, 0.08], [q.u1 - 0.12, y, z - 0.03], 0.035, DRIFT);
}
/** Workshop, step 2: lapped boards on a stone sill, shutters propped open on every side, the bench with its vice under a board of tools. */
function shopToolShop(K, f, seed) {
  const P = K.P, X = 2.7, Z = 2.0, H = 2.6, rh = 1.55, sy = 0.32, wall = lin('#94724f'), TEAL = lin('#3f7476'), TRIM = lin('#e4dac2'), bx = [], fl = 0.06;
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
  shopGable(P, -X, X, -Z, Z, H, rh, 'x', { col: lin('#75614c'), seed, th: 0.045, rag: 0.3, step: true, v: 0.4, moss: 0.16, trim: TRIM, rows: 6, cols: 11 });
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
  P.lathe(-1.2, fl, -0.55, [[0.05, 0], [0.05, 0.5], [0.19, 0.5], [0.19, 0.56], [0, 0.57]], 8, WOOD); for (const a of [0, 2.1, 4.2]) P.beam([-1.2 + Math.cos(a) * 0.2, fl, -0.55 + Math.sin(a) * 0.2], [-1.2 + Math.cos(a) * 0.08, 0.55, -0.55 + Math.sin(a) * 0.08], 0.04, WOOD_D); bx.push(wallBox(-1.36, -1.04, -0.71, -0.39));
  // outside: a rack of planks and oars along the back, a grindstone by the left wall, a crate and a butt by the door
  for (const x of [-1.7, 0, 1.7]) footPost(K, f, x, -Z - 0.62, 1.55, 0.09, WOOD_D);
  P.push(0, 0, -Z - 0.32, Math.PI); for (const x of [-1.7, 0, 1.7]) { for (const y of [0.45, 1.0]) P.box(x, y, 0.02, 0.07, 0.07, 0.6, WOOD_D); }
  for (let i = 0; i < 7; i++) { const r = i < 4 ? 0 : 1; P.box((hash(i, 3) - 0.5) * 0.7, 0.51 + r * 0.55 + (i % 2) * 0.06, (((i * 5) % 4) - 1.5) * 0.12, 4.1 - hash(i, 5) * 0.8, 0.05, 0.13, toneOf(i % 3 ? WOOD_L : DRIFT, hash(i, 7), 0.4)); } P.pop();
  bx.push(wallBox(-2.2, 2.2, -Z - 0.66, -Z - 0.06));
  P.push(-X - 0.62, 0, 0.95, 0.0); P.push(0, 0.62, 0, 0, 0, Math.PI / 2); P.lathe(0, -0.06, 0, [[0, 0], [0.33, 0], [0.33, 0.12], [0, 0.12]], 12, toneOf(PAL.stoneL, 0.4)); P.pop(); for (const s of [-1, 1]) for (const t of [-1, 1]) P.beam([s * 0.13, -0.1, t * 0.36], [s * 0.13, 0.62, t * 0.05], 0.06, WOOD); P.box(0, 0.2, 0, 0.2, 0.16, 0.62, WOOD_D); P.beam([0.0, 0.62, 0], [-0.3, 0.62, 0], 0.035, PAL.iron); P.beam([-0.3, 0.62, 0], [-0.3, 0.42, 0.06], 0.03, PAL.iron); P.pop(); bx.push(wallBox(-X - 0.95, -X - 0.42, 0.55, 1.35));
  prop(K, 'barrel', 2.95, Z + 0.35, 0, f, 11); prop(K, 'crate', 2.2, Z + 0.5, 0.25, f, 0.75, 3); bx.push(wallBox(1.9, 3.3, Z + 0.1, Z + 0.8));
  // the sign: a mallet and a chisel crossed on a round board
  P.beam([0.86, 2.5, Z], [0.86, 2.5, Z + 0.85], 0.045, PAL.iron); P.beam([0.86, 2.2, Z + 0.03], [0.86, 2.48, Z + 0.5], 0.03, PAL.iron); for (const z of [0.4, 0.74]) P.box(0.86, 2.43, Z + z, 0.02, 0.12, 0.02, PAL.iron);
  P.push(0.86, 2.13, Z + 0.57, Math.PI / 2); P.push(0, 0, 0, 0, Math.PI / 2); P.lathe(0, -0.025, 0, [[0, 0], [0.27, 0], [0.27, 0.05], [0, 0.05]], 10, TRIM); P.pop(); for (const s of [-1, 1]) { P.box(-0.02, 0, s * 0.035, 0.035, 0.34, 0.02, WOOD_D, { rz: 0.7 }); P.box(0.1, 0.12, s * 0.036, 0.17, 0.1, 0.025, WOOD, { rz: 0.7 }); P.box(0.02, 0, s * 0.04, 0.035, 0.36, 0.02, TEAL, { rz: -0.7 }); } P.pop();
  // light: one lantern over the bench, one by the door
  shopLamp(K, -0.35, 2.12, -0.95, 0.3); P.beam([-0.92, 2.42, Z], [-0.92, 2.42, Z + 0.42], 0.04, PAL.iron); shopLamp(K, -0.92, 2.1, Z + 0.4, 0.04);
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
  P.push(x, y, z); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.2; P.beam([Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18, 0], [Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3, 0], 0.045, mulc(c, 1.15)); } P.pop();
}
/** A smith's hearth: a brick table with the fire on it, a brick hood on iron straps narrowing into the chimney; it faces +z. */
function shopHearth(K, x, z, w, d, top, seed) {
  const P = K.P, br = lin('#94503a'), y0 = -0.1, h = 0.84, hy = 1.72, h2 = 2.55, cw = 0.36, soot = (u, y) => (y > 0.5 ? 0.35 : 0);
  P.push(x, 0, z); K.G.push(x, 0, z); K.Wl.push(x, 0, z);
  shopBrickBox(P, -w / 2, w / 2, -d / 2, d / 2, y0, h, { col: br, seed, soot, ops: { f: [{ u0: -0.28, u1: 0.28, v0: 0.05, v1: 0.45 }] } }); P.box(0, h + 0.03, 0, w + 0.1, 0.07, d + 0.1, PAL.iron);
  P.box(0, 0.2, d / 2 - 0.2, 0.56, 0.5, 0.02, COAL); P.box(0, 0.06, d / 2 - 0.08, 0.5, 0.06, 0.24, mulc(PAL.stoneD, 0.8));
  for (const s of [-1, 1]) { P.box(s * (w / 2 - 0.1), h + 0.14, -0.05, 0.16, 0.18, d - 0.25, br); P.box(s * (w / 2 - 0.04), (h + hy) / 2, d / 2 - 0.05, 0.05, hy - h, 0.05, PAL.iron); }
  P.box(0, (h + hy) / 2, -d / 2 + 0.07, w, hy - h + 0.1, 0.14, mixc(br, PAL.soot, 0.75)); shopEmbers(K, 0, h + 0.11, 0.02, w - 0.44, d - 0.34, seed, 11); for (const [a, b] of [[-0.25, 0.4], [0.22, -0.5]]) P.beam([a - 0.18, h + 0.14, b * 0.2], [a + 0.2, h + 0.2, -b * 0.2], 0.07, COAL);
  P.beam([0.05, h + 0.17, 0.02], [0.25, h + 0.17, d / 2 + 0.35], 0.03, IRON_L);   // a bar heating in the fire
  P.box(0, hy, 0, w + 0.08, 0.1, d + 0.08, PAL.iron, { skip: '-y' });
  const c = (yy, a, b) => [[-a, yy, b], [a, yy, b], [a, yy, -b], [-a, yy, -b]], lo = c(hy + 0.05, w / 2, d / 2), hi = c(h2, cw, cw), H1 = 3; for (let i = 0; i < 4; i++) for (let j = 0; j < H1; j++) { const g = (k, t) => [0, 1, 2].map((q) => lo[k % 4][q] + (hi[k % 4][q] - lo[k % 4][q]) * t); P.quad(g(i, j / H1), g(i + 1, j / H1), g(i + 1, (j + 1) / H1), g(i, (j + 1) / H1), toneOf(mixc(br, PAL.soot, j ? 0.05 : 0.3), hash(i, j, seed), 0.35)); }
  shopBrickBox(P, -cw, cw, -cw, cw, h2, top - 0.35, { col: br, seed: seed + 3, h: 0.26, bw: 0.4, skip: 0.42 });
  P.box(0, top - 0.3, 0, 2 * cw + 0.16, 0.12, 2 * cw + 0.16, PAL.stoneD); shopBrickBox(P, -cw, cw, -cw, cw, top - 0.24, top - 0.04, { col: mixc(br, PAL.soot, 0.5), seed, h: 0.2, skip: 1 }); P.box(0, top, 0, 2 * cw + 0.2, 0.1, 2 * cw + 0.2, PAL.stoneL);
  for (const s of [-1, 1]) P.lathe(s * 0.17, top + 0.04, 0, [[0.13, 0], [0.11, 0.26], [0.14, 0.32], [0.09, 0.34]], 7, lin('#b0603f'));
  shopHalo(K, 0, h + 0.38, d / 2 - 0.1, w * 0.62, 0.62, 0.75); P.pop(); K.G.pop(); K.Wl.pop();
}
/** Workshop, step 3: a tall fitting hall with its gable to the front and wide doors on the long assembly bench; beside it an open forge. */
function shopFitting(K, f, seed) {
  const P = K.P, x0 = -1.7, x1 = 3.7, z0 = -2.4, z1 = 2.3, hx = 1.0, hz = -0.05, W = x1 - x0, D = z1 - z0, H = 3.05, rh = 1.95, sy = 0.42, fl = 0.05, bx = [], wall = lin('#4b4540'), RED = lin('#a4432f'), TRIM = lin('#ebe3d0'), ROOF = lin('#66786c');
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
  for (const s of [-1, 1]) { P.push(hx + s * 1.36 - (s < 0 ? 1.2 : 0), 2.52, z1 + 0.17); shopLeaf(P, 1.2, 2.42, RED, seed + s, { brace: true, straps: true, ring: true, right: s < 0, one: true }); P.pop(); }
  P.box(hx, H + rh - 0.42, z1 + 0.55, 0.17, 0.2, 1.7, WOOD_D); P.beam([hx, H + rh - 1.0, z1 + 0.05], [hx, H + rh - 0.5, z1 + 0.85], 0.1, WOOD_D);
  { const hy = H + rh - 0.52, zz = z1 + 1.2; P.box(hx, hy - 0.08, zz, 0.04, 0.2, 0.04, PAL.iron); P.box(hx, hy - 0.28, zz, 0.12, 0.26, 0.2, lin('#8a5a34')); for (const s of [-1, 1]) P.box(hx, hy - 0.8, zz + s * 0.07, 0.025, 0.85, 0.025, PAL.rope); P.box(hx, hy - 1.28, zz, 0.12, 0.24, 0.18, lin('#8a5a34')); P.box(hx, hy - 1.47, zz, 0.035, 0.18, 0.035, PAL.iron); P.box(hx + 0.05, hy - 1.56, zz, 0.13, 0.035, 0.035, PAL.iron); P.beam([hx, hy - 0.3, zz], [hx + 1.5, 1.5, z1 + 0.24], 0.022, PAL.rope); P.box(hx + 1.5, 1.45, z1 + 0.25, 0.05, 0.24, 0.05, PAL.iron); }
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
  for (let i = 0; i < 6; i++) P.beam([x1 - 0.62 + (i % 2) * 0.09, fl, 1.15 + i * 0.13], [x1 - 0.16, 2.55 + 0.35 * hash(i, 4), 1.2 + i * 0.12], 0.045, toneOf(i % 2 ? WOOD_L : DRIFT, hash(i, 2), 0.35), 0.13); bx.push(wallBox(x1 - 0.72, x1, 1.05, 1.9));
  // the forge: brick at the back, a low wall on the weather side, open to the front, the hearth and its bellows, anvil, quench tub
  const fx = -4.5, fz = 0.95, br = lin('#94503a'), yr = (x) => 1.98 + (x - fx) * 0.27;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const a = fx + i * 0.7, c = z0 + j * 0.67; P.quad([a + 0.015, 0.0, c + 0.655], [a + 0.685, 0.0, c + 0.655], [a + 0.685, 0.0, c + 0.015], [a + 0.015, 0.0, c + 0.015], toneOf(lin('#8d877b'), hash(i, j, 5), 0.3)); } P.box((fx + x0) / 2, -0.07, (z0 + fz) / 2, x0 - fx, 0.12, fz - z0, mulc(PAL.stoneD, 0.6), { skip: '-y' });
  shopBrickBox(P, fx - 0.1, x0, z0 - 0.08, z0 + 0.14, -0.2, 1.84, { col: br, seed: seed + 6, skip: 0.45, no: 'r' }); P.push((fx + x0) / 2, 0, z0 + 0.02, Math.PI); shopBoards(P, x0 - fx, 1.84, (u) => yr((fx + x0) / 2 - u) - 0.04, [], { col: wall, seed, v: 0.3 }); P.pop();
  shopBrickBox(P, fx - 0.1, fx + 0.12, z0 + 0.14, fz - 0.08, -0.2, 0.92, { col: br, seed: seed + 7, skip: 0.45, no: 'b' }); P.box(fx + 0.01, 0.95, (z0 + fz) / 2, 0.3, 0.07, fz - z0 + 0.1, PAL.stoneL);
  for (const [x, z] of [[fx, fz], [x0 - 0.14, fz]]) post(K, x, z, -0.2, yr(x) - 0.05, 0.16, WOOD_D); post(K, fx, -0.75, 0.95, yr(fx) - 0.05, 0.13, WOOD_D); P.beam([fx - 0.2, yr(fx - 0.2) - 0.1, fz], [x0, yr(x0) - 0.1, fz], 0.14, WOOD_D); P.box(fx, yr(fx) - 0.1, (z0 + fz) / 2, 0.14, 0.14, fz - z0, WOOD_D); P.beam([fx + 0.05, 1.45, fz], [fx + 0.6, yr(fx + 0.6) - 0.12, fz], 0.08, WOOD_D);
  shopCourses(P, [fx - 0.45, yr(fx - 0.45), z0 - 0.35], [fx - 0.45, yr(fx - 0.45), fz + 0.4], [x0, yr(x0), fz + 0.4], [x0, yr(x0), z0 - 0.35], 5, 6, { col: ROOF, seed: seed + 2, th: 0.045, rag: 0.25, step: true, v: 0.32, moss: 0.1 });
  for (const z of [z0 - 0.35, fz + 0.4]) P.beam([fx - 0.47, yr(fx - 0.47) - 0.05, z], [x0, yr(x0) - 0.05, z], 0.06, TRIM, 0.17); P.box(fx - 0.46, yr(fx - 0.46) - 0.06, (z0 + fz) / 2, 0.05, 0.12, fz - z0 + 0.75, mulc(TRIM, 0.85));
  shopHearth(K, -2.78, -1.68, 1.4, 1.0, 5.75, seed + 1);
  P.push(-4.02, 0.98, -1.68, Math.PI / 2); for (const s of [-1, 1]) P.box(0, s * 0.13 + 0.05, -0.1, 0.5, 0.04, 0.6, WOOD, { rx: s * -0.12 }); P.box(0, 0.05, -0.12, 0.44, 0.2, 0.5, lin('#5a2f22')); P.beam([0, 0.05, 0.18], [0, -0.03, 0.62], 0.08, PAL.iron); P.box(0, -0.5, -0.1, 0.4, 0.88, 0.36, WOOD_D); P.beam([0.2, 0.22, -0.3], [0.32, 0.42, 0.75], 0.045, WOOD_L); P.pop();
  shopAnvil(P, -3.35, -0.2, 0, 0.35); P.lathe(-4.05, 0, 0.35, [[0.26, 0], [0.31, 0.55], [0.27, 0.55], [0.26, 0.45]], 9, toneOf(WOOD, 0.7)); P.lathe(-4.05, 0.47, 0.35, [[0.27, 0], [0, 0.001]], 9, WATER_D); for (const y of [0.12, 0.42]) P.lathe(-4.05, y, 0.35, [[0.285 + y * 0.09, 0], [0.285 + y * 0.09, 0.05]], 9, PAL.iron);
  P.push(x0 - 0.12, 0, -0.35, -Math.PI / 2); P.box(0, 1.8, 0.03, 1.2, 0.07, 0.05, WOOD); for (const [k, x] of [['tongs', -0.4], ['hammer', -0.05], ['tongs', 0.35]]) shopTool(P, k, x, 1.78); P.pop();
  bx.push(wallBox(fx - 0.12, x0, z0 - 0.1, z0 + 0.16), wallBox(fx - 0.14, fx + 0.14, z0, fz + 0.08), wallBox(-3.52, -2.04, z0, -1.1), wallBox(-4.38, -3.52, z0, -1.35), wallBox(-3.62, -3.05, -0.45, 0.05), wallBox(-4.36, -3.74, 0.05, 0.66), wallBox(x0 - 0.24, x0, fz - 0.1, fz + 0.1));
  // outside: an anchor against the right-hand wall, a butt, iron bar stock by the forge
  P.push(x1 + 0.32, 0, -0.1, Math.PI / 2, -0.2); P.box(0, 0.72, 0, 0.1, 1.55, 0.1, PAL.iron); P.box(0, 1.28, 0, 0.09, 0.09, 1.0, WOOD_D); for (const s of [-1, 1]) { P.beam([0, 0.0, 0], [s * 0.38, 0.16, 0], 0.1, PAL.iron); P.beam([s * 0.38, 0.16, 0], [s * 0.5, 0.42, 0], 0.09, PAL.iron); P.box(s * 0.47, 0.36, 0.0, 0.05, 0.22, 0.2, PAL.iron, { rz: s * -0.4 }); } P.pop(); P.push(x1 + 0.3, 1.5, -0.1, 0, 0, Math.PI / 2); P.lathe(0, -0.02, 0, [[0.07, 0], [0.12, 0], [0.12, 0.04], [0.07, 0.04]], 8, PAL.iron); P.pop();
  bx.push(wallBox(x1, x1 + 0.72, -0.65, 0.45));
  // light: a lantern over the bench, one on the hoist beam's side of the doors, the fire in the forge
  shopLamp(K, hx, 2.35, -0.6, 0.6); P.beam([x0 + 0.02, 2.6, z1], [x0 + 0.02, 2.6, z1 + 0.42], 0.04, PAL.iron); shopLamp(K, x0 + 0.02, 2.28, z1 + 0.4, 0.04);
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
  shopLog(P, [0, hr + 0.52, -Z - 0.3], [0, hr + 0.52, Z + 0.3], 0.1, 0.1, mulc(THATCH, 0.78), 7); for (let i = 0; i < 4; i++) { const z = -1.35 + i * 0.9; for (const s of [-1, 1]) P.beam([s * 0.34, hr + 0.36, z - s * 0.1], [-s * 0.08, hr + 0.68, z + s * 0.08], 0.035, DRIFT_D); }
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
  const { P, G, Wl } = K, X = 1.38, Z = 1.32, br = lin('#a65d45'), TILE = lin('#b4603f'), DOOR = lin('#5d7f6a'), sy = 0.34, fl = 0.05, sooty = (u, y) => Math.max(0, (y - H + 0.9)) * 0.5, dr = { u0: -0.6, u1: 0.6, v0: fl, v1: 2.06 };
  pushAll(K, cx, 0, 0);
  for (const [x, z, ry, W, ops, k] of [[0, Z, 0, 2 * X, [dr], 0], [0, -Z, Math.PI, 2 * X, [], 1], [X, 0, Math.PI / 2, 2 * Z, [], 2], [-X, 0, -Math.PI / 2, 2 * Z, [], 3]]) {
    P.push(x, 0, z, ry); shopBricks(P, W, sy, H, ops, { col: br, seed: seed + k, h: 0.21, bw: 0.47, skip: 0.45, soot: sooty });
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
  for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.2; P.box(Math.sin(a) * 0.98, dr.v1 - 0.72 + Math.cos(a) * 0.86, Z + 0.03, 0.17, 0.27, 0.07, toneOf(lin('#c07a5c'), hash(i, seed), 0.3), { rz: -a, skip: '-z' }); }   // a shallow arch of brick over the door
  // the fish: three tiers of rails down each side, two across the back, clear down the middle
  for (const s of [-1, 1]) { for (const z of [-0.95, 0.9]) P.box(s * 0.72, 1.42, z, 0.07, 2.76, 0.07, WOOD_D, { skip: '-y+y' }); for (const [y, i] of [[2.72, 0], [2.14, 1], [1.56, 2]]) { smokeBar(P, s * 0.9, -1.1, s * 0.9, 1.1, y, 6, Math.PI / 2, seed + i + s * 5, 1.05, i === 2 ? 0.3 : 0); if (i) P.beam([s * 0.72, y - 0.05, -1.1], [s * 0.72, y - 0.05, 1.1], 0.05, WOOD_D); } }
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
  for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.32; P.box(Math.sin(a) * 0.42, 0.52 + Math.cos(a) * 0.4, 0.03, 0.15, 0.17, 0.06, toneOf(lin('#c07a5c'), hash(i, seed, 2), 0.3), { rz: -a, skip: '-z' }); } P.box(0, 0.25, 0.07, 0.78, 0.07, 0.2, PAL.stoneL);
  P.push(-0.33, 0.57, 0.04, -Math.PI / 2 - 0.5); P.box(0.27, 0, 0, 0.54, 0.5, 0.04, PAL.iron); P.box(0.46, 0, 0.05, 0.04, 0.14, 0.05, PAL.brass); P.pop(); P.pop();
  G.push(fx, 0, FZ - 0.28); P.push(fx, 0, FZ - 0.28); shopEmbers({ P, G }, 0, 0.35, 0, 0.5, 0.46, seed, 7); shopLog(P, [-0.2, 0.42, -0.1], [0.16, 0.47, 0.12], 0.055, 0.05, mixc(WOOD_D, COAL, 0.5), 5); P.pop(); G.pop();
  P.quad([fx - 0.65, 1.13, FZ + 0.1], [-X + 0.02, 1.62, FZ + 0.1], [-X + 0.02, 1.62, -0.5], [fx - 0.65, 1.13, -0.5], PAL.stoneL); for (const z of [FZ + 0.1, -0.5]) P.quad([fx - 0.65, 1.02, z], [-X + 0.02, 1.02, z], [-X + 0.02, 1.62, z], [fx - 0.65, 1.13, z], mulc(PAL.stone, 0.9)); P.quad([fx - 0.65, 1.02, FZ + 0.1], [fx - 0.65, 1.02, -0.5], [fx - 0.65, 1.13, -0.5], [fx - 0.65, 1.13, FZ + 0.1], mulc(PAL.stone, 0.8));
  // cord wood behind the firebox and against the back wall, under a board
  P.push(fx + 0.02, -0.08, -0.92, -Math.PI / 2); shopStack(P, 0.86, 1.0, 1.05, seed + 1); P.pop(); P.push(0, -0.08, -Z - 0.36, Math.PI); shopStack(P, 2.4, 1.05, 0.5, seed + 2, 's'); P.box(0, 1.2, 0.02, 2.7, 0.05, 0.75, toneOf(DRIFT, 0.4), { rx: 0.12 }); for (const s of [-1, 1]) P.box(s * 1.27, 0.58, 0.18, 0.08, 1.22, 0.08, WOOD_D); P.pop();
  // light: the fire's glow out of the firebox, a red warmth in the room, a lantern by the door
  shopHalo(K, fx, 0.56, FZ + 0.12, 0.62, 0.55, 0.8); shopPool(K, fx, FZ + 0.75, -0.02, 0.95, 0.85, 0.9); shopPool(K, 0, 0, fl + 0.02, 0.62, 1.2, 0.55); shopHalo(K, 0, 1.0, -r + 0.05, 1.05, 1.1, 0.32); P.beam([0.95, 2.36, Z], [0.95, 2.36, Z + 0.36], 0.04, PAL.iron); shopLamp(K, 0.95, 2.04, Z + 0.34, 0.04); shopPool(K, 0.6, Z + 1.1, -0.02, 1.5, 1.05, 0.55);
  popAll(K); const B = (a, b, c, d) => bx.push(wallBox(cx + a, cx + b, c, d));
  B(-X - 0.06, -0.6, r, Z + 0.1); B(0.6, X + 0.06, r, Z + 0.1); B(-X - 0.1, X + 0.1, -Z - 0.72, -r); B(-X - 0.1, -0.68, -Z, Z); B(0.68, X + 0.1, -Z, Z); B(-0.8, -0.64, Z, Z + 1.16); B(fx - 0.66, -X, -0.5, FZ + 0.1); B(fx - 0.56, -X, -1.42, -0.4);
  return yt + 1.9;
}
/** Smokehouse, step 2: the brick smoke room alone, with a chopping block and the salt barrel by it. */
function smokeHouse(K, f, seed) {
  const P = K.P, cx = 0.35, bx = [];
  shopYard(K, f, 0.05, 0.5, 3.2, 3.0, seed, mixc(TROD, lin('#6b6052'), 0.35), lin('#4c443c')); const top = smokeTower(K, f, cx, seed, 3.35, bx);
  P.box(cx, -0.03, 1.72, 1.5, 0.12, 0.7, toneOf(PAL.stoneL, 0.3));
  P.push(-0.5, 0, 0.1); P.lathe(-2.1, -0.1, 2.0, [[0.27, 0], [0.25, 0.52], [0, 0.52]], 8, toneOf(WOOD, 0.6)); P.beam([-2.1, 0.44, 2.0], [-1.86, 0.84, 2.14], 0.04, lin('#a8713f')); P.box(-2.1, 0.47, 2.0, 0.05, 0.16, 0.2, IRON_L, { ry: 1.0 }); for (let i = 0; i < 4; i++) shopLog(P, [-1.75 - i * 0.24, 0.02, 2.62 + (i % 2) * 0.14], [-1.45 - i * 0.2, 0.05, 2.36 + (i % 2) * 0.2], 0.075, 0.07, toneOf(i % 2 ? CHIP : WOOD, hash(i, 4), 0.3), 5); P.pop(); bx.push(wallBox(-2.85, -2.35, 1.85, 2.35));
  prop(K, 'barrel', cx + 1.72, 1.55, 0, f, 6); P.lathe(cx + 1.72, 0.91, 1.55, [[0.26, 0], [0.12, 0.09], [0, 0.12]], 8, SALT); prop(K, 'fishBox', cx + 1.62, 2.3, 0.35, f, 7); bx.push(wallBox(cx + 1.36, cx + 2.08, 1.2, 1.92));
  return { boxes: bx, walk: [{ x0: cx - 1.2, x1: cx + 1.2, z0: -1.15, z1: 1.4, y: 0.05 }, { x0: cx - 0.75, x1: cx + 0.75, z0: 1.37, z1: 2.07, y: 0.03 }, { x0: -3.0, x1: 3.0, z0: -2.3, z1: 3.3, y: -0.045 }], spots: { racks: [cx + 0.1, 0, 2.05], fire: [cx - 1.94, 0, 1.55], door: [cx + 0.25, 0, 2.85] }, top: f.y + top };
}
/** Smokehouse, step 3: the same smoke room with a long tiled wing beside it: the salting bench under cover, then the dry store. */
function smokeCuring(K, f, seed) {
  const { P, G } = K, cx = -1.8, bx = [], x0 = cx + 1.38, xm = 1.85, x1 = 4.05, zb = -1.45, zf = 1.4, H = 2.42, rh = 1.2, br = lin('#a65d45'), TILE = lin('#b4603f'), TRIM = lin('#ebe3d0'), GRN = lin('#5d7f6a'), hz = (zb + zf) / 2, D = zf - zb;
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
  P.lathe(xm - 0.42, 0.02, 0.35, [[0.3, 0], [0.34, 0.5], [0.3, 0.5], [0.29, 0.42]], 9, toneOf(WOOD, 0.7)); P.lathe(xm - 0.42, 0.45, 0.35, [[0.3, 0], [0.14, 0.11], [0, 0.15]], 9, SALT); P.beam([xm - 0.5, 0.5, 0.42], [xm - 0.2, 0.92, 0.22], 0.035, WOOD_L); for (const y of [0.14, 0.4]) P.lathe(xm - 0.42, y, 0.35, [[0.315 + y * 0.05, 0], [0.315 + y * 0.05, 0.045]], 9, PAL.iron); bx.push(wallBox(xm - 0.76, xm, 0.0, 0.7));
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
    P.quad([-3.0, 2.0, 2.32], [3.0, 2.0, 2.32], [3.0, 3.3, 0.45], [-3.0, 3.3, 0.45], THATCH); P.quad([3.0, 1.73, -2.22], [-3.0, 1.73, -2.22], [-3.0, 3.3, 0.45], [3.0, 3.3, 0.45], mulc(THATCH, 0.86));
    for (const x of [-2.5, 0, 2.5]) for (const z of [-1.6, 1.6]) P.box(x, z < 0 ? 0.85 : 1.05, z, 0.15, z < 0 ? 1.9 : 2.3, 0.15, DRIFT_D, { skip: '-y+y' }); farPane(P, -2.5, 2.5, 0.2, 1.3, -1.66, DRIFT); farBox(P, -1.8, 1.1, -1.3, -0.7, 0.68, 0.84, DRIFT, '-y');
  } else if (l === 2) {
    farBox(P, -2.62, 2.62, -1.92, 1.92, -0.3, 2.6, lin('#8a6a4a')); farGable(P, -3.05, 3.05, -2.4, 2.4, 2.29, 4.15, 'x', lin('#6f5b48'), lin('#8a6a4a'));
    farPane(P, -0.7, 0.6, 0, 2.1, 1.96, lin('#33261c')); for (const s of [-1, 1]) farPane(P, s * 1.65 - 0.6, s * 1.65 + 0.6, 1.4, 2.0, 1.96, lin('#3f7476'));
  } else {
    const w = lin('#4b4540'), g = lin('#66786c'), b = lin('#94503a'), R = lin('#a4432f');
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
  const cx = l === 2 ? 0.35 : -1.8, H = l === 2 ? 3.35 : 3.7, b = lin('#955240'), t = lin('#b4603f'), e = 1.78, yt = H + 1.12, ye = H - 0.27;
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

// ───────────── the buildings ─────────────
// Each returns { boxes: local [{ x, z, hw, hd }], spots: local { name: [lx, ly, lz] } }; drawBuilding turns them to world space.
const B = {
  house(K, f, lv) {
    const seed = 11, s = lv === 1
      ? { boards: true, wall: lin('#8a6a4a'), roof: THATCH, moss: 0.15, chimney: false, canopy: false, seed, door: lin('#5a3d28'), stoop: 0.6 }
      : lv === 2 ? { wall: lin('#e6d6b0'), roof: ROOFC.shingle, shutters: lin('#3f6f7f'), chimneys: [-1], seed, door: lin('#3f6f7f'), quoins: true, moss: 0.3 }
        : { boards: true, wall: lin('#dfe6e0'), roof: ROOFC.slate, shutters: lin('#3f6f7f'), chimneys: [-1, 1], seed, door: lin('#7a3a2a'), canopy: false, stoop: 2.3,
          leanTo: { w: 2.6, d: 4.0, h: 2.6, col: lin('#dfe6e0') } };
    const w = [4.4, 6.0, 7.4][lv - 1], d = [3.6, 4.6, 5.0][lv - 1], fx = { ...f, w, d, x: f.x, z: f.z };
    const b = Kit.buildHouse(K, fx, s);
    frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 3) {   // the veranda: a deck along the front, posts, a pent roof and a rail
      deck(K, -w / 2 - 0.2, w / 2 + 0.2, d / 2, d / 2 + 2.0, 0.08, WOOD_L);
      for (let i = 0; i <= 4; i++) { const x = -w / 2 + w * i / 4; post(K, x, d / 2 + 1.9, 0, 2.55, 0.14, PAL.trim); }
      K.P.push(0, 0, d / 2); Kit.leanTo(K.P, w + 0.4, 2.0, 2.9, 2.5, roofFn(ROOFC.slate, seed, 0.2), PAL.trim); K.P.pop();
      rail(K, [[-w / 2, d / 2 + 1.9], [-0.7, d / 2 + 1.9]], 0.9, PAL.trim); rail(K, [[0.7, d / 2 + 1.9], [w / 2, d / 2 + 1.9]], 0.9, PAL.trim);
      prop(K, 'bench', -w / 2 + 1.3, d / 2 + 0.5, Math.PI, f, 1.6, 3);
    }
    if (lv === 1) { prop(K, 'coil', w / 2 + 0.6, d / 2 + 0.3, 0, f, 2); }
    if (lv >= 2) { prop(K, 'tub', -w / 2 - 0.4, d / 2 + 0.6, 0, f, 4); }
    return { boxes: [{ x: 0, z: 0, hw: w / 2 + (lv === 3 ? 2.6 : 0.2), hd: d / 2 + 0.2 }], spots: { door: [0, 0, d / 2 + (lv === 3 ? 2.6 : 1.4)], bed: [0, 0.3, 0] }, top: b.top };
  },
  smokehouse(K, f, lv) {
    const seed = 21; frames(K, f.x, f.y, f.z, f.ry);
    return lv === 1 ? smokeShed(K, f, seed) : lv === 2 ? smokeHouse(K, f, seed) : smokeCuring(K, f, seed);
  },
  workshop(K, f, lv) {
    const seed = 31; frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 1) return shopShelter(K, f, seed);
    return lv === 2 ? shopToolShop(K, f, seed) : shopFitting(K, f, seed);
  },
  boatshed(K, f, lv) {   // on the shore: the slip runs down the local +z axis into the sea
    const seed = 41; frames(K, f.x, f.y, f.z, f.ry);
    const L = 11, W = 6.4, z0 = -L / 2, z1 = L / 2, sea = z1 + 5, slipY = (z) => f.y - 0.9 - (z - z0) / (sea - z0) * (f.y + 1.6) - f.y;   // local y of the slip
    // the slip: rails and sleepers from the head of the shed down into the water
    for (let z = z0 + 0.4; z < sea; z += 0.9) K.P.box(0, slipY(z) - 0.05, z, 2.4, 0.12, 0.22, WOOD_D);
    for (const sx of [-0.8, 0.8]) K.P.beam([sx, slipY(z0) + 0.05, z0], [sx, slipY(sea) + 0.05, sea], 0.14, WOOD);
    // walkways either side
    for (const sd of [-1, 1]) {
      deck(K, sd * 1.6 - 0.6, sd * 1.6 + 0.6, z0, z1 + 1, 0, WOOD_L, 'z');
      for (let z = z0 + 0.5; z <= z1 + 1; z += 2.5) footPost(K, f, sd * 1.6, z, 0, 0.14);
    }
    if (lv >= 2) {   // stone walls and timber gates enclose the basin
      for (const sd of [-1, 1]) { K.P.box(sd * 2.6, -0.9, (z0 + sea) / 2 + 0.5, 0.7, 2.4, sea - z0 + 1, (x, y, z) => mulc(PAL.stone, 0.75 + 0.25 * hash(Math.floor(y / 0.4), Math.floor(z / 0.8), seed))); K.P.box(sd * 2.6, 0.32, (z0 + sea) / 2 + 0.5, 0.8, 0.08, sea - z0 + 1.1, PAL.granite); }
      for (const sd of [-1, 1]) { K.P.box(sd * 1.1, -0.4, sea + 0.6, 2.2, 1.7, 0.18, WOOD_D); K.P.beam([sd * 2.2, 0.4, sea + 0.7], [sd * 0.05, -1.0, sea + 0.7], 0.1, WOOD); }
      for (let i = 0; i < 3; i++) K.P.box(0, slipY(z0 + 2 + i * 2.4) + 0.25, z0 + 2 + i * 2.4, 1.2, 0.4, 0.4, WOOD);   // keel blocks
    }
    const h = lv === 3 ? 5.2 : 3.4;
    openShed(K, f, W, L, h, lv === 3 ? ROOFC.slate : ROOFC.tarred, seed, { rh: lv === 3 ? 2.0 : 1.5 });
    // the winch at the head of the slip, a boat on it
    K.P.box(0, 0.5, z0 - 0.6, 1.4, 0.12, 0.5, WOOD); for (const sx of [-0.6, 0.6]) post(K, sx, z0 - 0.6, 0, 1.1, 0.14);
    K.P.push(0, 0.9, z0 - 0.6, 0, 0, Math.PI / 2); K.P.lathe(0, -0.5, 0, [[0.22, 0], [0.22, 1.0]], 8, WOOD_D); K.P.pop();
    K.P.beam([0, 0.9, z0 - 0.4], [0, slipY(z0 + 2) + 0.6, z0 + 2], 0.03, PAL.rope);
    K.P.push(0, slipY(z0 + 3.2) + 0.55, z0 + 3.2, 0, 0.2, 0); Kit.drawBoat(K.P, 'punt', lin('#4f8fa8'), 5); K.P.pop();
    if (lv === 3) { K.P.push(2.0, 0, z0 - 0.3); Kit.prop.pump(K.P); K.P.pop(); lantern(K, -1.6, 2.6, z0 + 0.2); }
    prop(K, 'coil', -1.6, z0 + 1, 0, f, 3);
    return { boxes: [{ x: -2.2, z: 0, hw: 0.15, hd: L / 2 }, { x: 2.2, z: 0, hw: 0.15, hd: L / 2 }, { x: 0, z: z0 - 0.6, hw: 0.8, hd: 0.3 }], walk: [{ x0: -2.2, x1: -1.0, z0, z1: z1 + 1, y: 0.02 }, { x0: 1.0, x1: 2.2, z0, z1: z1 + 1, y: 0.02 }],
      spots: { slip: [0, slipY(z0 + 3), z0 + 3], winch: [0, 0.9, z0 - 0.6], door: [-1.6, 0, z0 - 1.2] } };
  },
  docks(K, f, lv) {   // a jetty from the root (local origin) along local +z: the deck at y 0 is set by home.js at 1.2 above the sea
    const seed = 51, len = [12, 26, 34][lv - 1], hw = 1.1; frames(K, f.x, f.y, f.z, f.ry);
    const gy = (lx, lz) => { const [wx, wz] = toWorld(f, lx, lz); return K.H(wx, wz) - f.y; };
    deck(K, -hw, hw, -1.5, len, 0, WOOD_L, 'z');
    for (const sd of [-1, 1]) K.P.box(sd * (hw - 0.1), -0.2, (len - 1.5) / 2, 0.16, 0.2, len + 1.5, WOOD_D);
    for (let z = 0; z <= len; z += 3.2) for (const sd of [-1, 1]) { const g = Math.min(gy(sd * hw, z), -0.1) - 0.4; post(K, sd * (hw + 0.05), z, g, 0.5, 0.2, WOOD_D); }
    const ring = (lx, lz) => { K.P.push(lx, 0.12, lz); K.P.lathe(0, 0, 0, [[0.2, 0], [0.24, 0.06], [0.2, 0.12]], 8, PAL.iron); K.P.pop(); };
    const bollard = (lx, lz) => { K.P.lathe(lx, 0, lz, [[0.16, 0], [0.13, 0.4], [0.2, 0.46], [0.0, 0.5]], 8, PAL.iron); };
    ring(0.6, len - 0.6);
    const berths = [];
    if (lv >= 2) {   // steps down the side at different heights for boarding as the tide changes
      for (let i = 0; i < 6; i++) K.P.box(hw + 0.35, -0.2 - i * 0.28, len - 6 + i * 0.36, 0.7, 0.08, 0.36, WOOD);
      for (const z of [len * 0.5, len - 1]) for (const sd of [-1, 1]) bollard(sd * (hw - 0.25), z);
    }
    let walk = [{ x0: -hw, x1: hw, z0: -1.5, z1: len, y: 0 }];
    if (lv === 3) {   // the outer landing: a wide end berth, cargo stacked on it, a lantern
      const hz0 = len, hz1 = len + 4.5, hx = 4.5;
      deck(K, -hx, hx, hz0, hz1, 0, WOOD_L, 'x');
      for (let x = -hx; x <= hx; x += 3) for (const z of [hz0 + 0.2, hz1]) { const g = Math.min(gy(x, z), -0.1) - 0.4; post(K, x, z, g, 0.5, 0.2, WOOD_D); }
      for (const x of [-hx + 0.4, hx - 0.4]) bollard(x, hz1 - 0.4);
      prop(K, 'crate', -2.8, hz0 + 1.5, 0.1, f, 0.9, 1); prop(K, 'crate', -2.8, hz0 + 2.4, -0.2, f, 0.9, 2); prop(K, 'barrel', 3.2, hz0 + 1.2, 0, f, 3); prop(K, 'fishBox', 2.2, hz0 + 2.6, 0.4, f, 4);
      lantern(K, 0, 0, hz1 - 0.3);
      walk.push({ x0: -hx, x1: hx, z0: hz0, z1: hz1, y: 0 });
    }
    // berths along the outer part of the jetty (both sides), and the end berth
    const bz = lv === 3 ? len + 2.2 : len - 5;
    berths.push({ lx: hw + 1.6, lz: Math.max(4, len - 7), side: 'right' }, { lx: -hw - 1.6, lz: Math.max(4, len - 7), side: 'left' });
    if (lv === 3) berths.push({ lx: 0, lz: len + 4.5 + 2.0, side: 'end' });
    // obstacles: the posts stand at the deck edge, so the walker only needs the deck rectangles
    return { boxes: [], walk, berths, spots: { end: [0, 0, lv === 3 ? len + 3 : len - 0.5], root: [0, 0, 0], steps: [hw + 0.4, -1.6, len - 4.5], berthZ: [0, 0, bz] }, len };
  },
  garden(K, f, lv) {
    const seed = 61; frames(K, f.x, f.y, f.z, f.ry);
    Kit.plot(K, { ...f, w: 7.6, d: 5.6 }, { seed, stoop: 0.3 }); frames(K, f.x, f.y, f.z, f.ry);
    const beds = [];
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {   // raised beds: board frames with soil
      const cx = -2.0 + i * 4.0, cz = -1.4 + j * 2.8; beds.push([cx, cz]);
      for (const sd of [-1, 1]) { K.P.box(cx, 0.15, cz + sd * 0.95, 3.0, 0.3, 0.08, WOOD); K.P.box(cx + sd * 1.5, 0.15, cz, 0.08, 0.3, 1.9, WOOD); }
      K.P.quad([cx - 1.46, 0.26, cz + 0.91], [cx + 1.46, 0.26, cz + 0.91], [cx + 1.46, 0.26, cz - 0.91], [cx - 1.46, 0.26, cz - 0.91], (x, y, z) => mulc(SOIL, 0.85 + 0.3 * Kit.vnoise(x * 2, z * 2, seed)));
    }
    if (lv >= 2) {   // a low stone wall with a gate gap at the front, and a rain barrel by the gate
      const hw = 4.6, hd = 3.4, wall = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 0.9)); for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, ax = x0 + (x1 - x0) * t0, az = z0 + (z1 - z0) * t0, bx = x0 + (x1 - x0) * t1, bz = z0 + (z1 - z0) * t1; K.P.box((ax + bx) / 2, 0.38, (az + bz) / 2, Math.abs(bx - ax) + 0.4, 0.76, Math.abs(bz - az) + 0.4, mulc(PAL.stone, 0.8 + 0.25 * hash(k, x0 + z0, seed))); } };
      wall(-hw, -hd, hw, -hd); wall(-hw, -hd, -hw, hd); wall(hw, -hd, hw, hd); wall(-hw, hd, -0.8, hd); wall(0.8, hd, hw, hd);
      prop(K, 'barrel', 1.3, hd + 0.5, 0, f, 12);
    }
    if (lv === 3) {   // fruit trees shading the path, and a covered bench for seedlings
      for (const [tx, tz] of [[-3.9, 0], [3.9, 0], [0, -2.9]]) {
        K.P.lathe(tx, 0, tz, [[0.13, 0], [0.1, 1.5], [0.0, 1.6]], 5, WOOD_D);
        K.P.lathe(tx, 1.2, tz, [[0, 0], [0.9, 0.3], [1.1, 0.8], [0.8, 1.4], [0, 1.6]], 7, (x, y, z) => mixc(lin('#3f7a3a'), lin('#6aa24f'), Kit.vnoise(x * 2, y * 2 + z, seed)));
        for (let k = 0; k < 5; k++) K.P.box(tx + (hash(k, tx, 1) - 0.5) * 1.4, 1.6 + hash(k, tz, 2) * 0.6, tz + (hash(k, tz, 3) - 0.5) * 1.4, 0.13, 0.13, 0.13, k % 2 ? lin('#9acb3c') : lin('#e8b03a'));
      }
      prop(K, 'bench', 0, 2.3, Math.PI, f, 1.4, 5);
      for (const sx of [-0.8, 0.8]) post(K, sx, 2.6, 0, 1.7, 0.08);
      K.P.push(0, 0, 2.6, Math.PI); Kit.leanTo(K.P, 1.8, 0.7, 1.75, 1.55, roofFn(ROOFC.shingle, seed), PAL.trim); K.P.pop();
    }
    const bx = lv >= 2 ? [{ x: 0, z: -3.4, hw: 4.8, hd: 0.25 }, { x: -4.6, z: 0, hw: 0.25, hd: 3.6 }, { x: 4.6, z: 0, hw: 0.25, hd: 3.6 }, { x: -2.7, z: 3.4, hw: 1.9, hd: 0.25 }, { x: 2.7, z: 3.4, hw: 1.9, hd: 0.25 }] : [];
    return { boxes: bx, beds: beds.map(([x, z]) => ({ x, z, w: 2.8, d: 1.7, y: 0.27 })), spots: { gate: [0, 0, 3.9], beds: [0, 0.3, 0], door: [0, 0, 3.9] } };
  },
  aquarium(K, f, lv) {   // tide-fed pools at the shore; local +z faces the sea
    const seed = 71; frames(K, f.x, f.y, f.z, f.ry);
    const wy = -f.y + 0.02;   // the sea level in the local frame: the pools fill with the tide
    deck(K, -4.6, 4.6, -3.6, -2.3, 0, PAL.stoneL, 'x');
    if (lv === 1) { pool(K, -2.2, 2.2, -1.8, 1.6, 0.12, wy, wy - 1.2, WATER, seed); }
    else {
      pool(K, -4.0, -0.3, -1.8, 1.6, 0.12, wy, wy - 1.3, WATER, seed);
      pool(K, 0.4, 4.0, -1.8, 1.6, 0.12, wy, wy - 1.0, lin('#4f8f8a'), seed + 1);
      for (let i = 0; i < 4; i++) K.P.lathe(-3.2 + i * 0.7, wy - 1.3, -1.0 + (i % 2) * 1.4, [[0.4, 0], [0.32, 0.5], [0.15, 0.8], [0, 0.85]], 6, mulc(PAL.stoneD, 0.8 + 0.3 * hash(i, seed)));   // reef rock
    }
    // the shaded viewing edge: posts and a pent roof along the landward side
    for (let i = 0; i <= 3; i++) post(K, -4.4 + i * 8.8 / 3, -2.4, 0, 2.3, 0.12);
    K.P.push(0, 0, -3.6); Kit.leanTo(K.P, 9.2, 1.4, 2.55, 2.25, roofFn(THATCH, seed, 0.15), PAL.trim); K.P.pop();
    prop(K, 'bench', -2.0, -3.1, 0, f, 1.8, 6); prop(K, 'bench', 2.0, -3.1, 0, f, 1.8, 7);
    // the channel to the sea, with a gate
    K.P.box(lv === 1 ? 0 : 2.2, wy - 0.3, 3.2, 0.9, 0.7, 2.8, WATER_D); for (const sd of [-1, 1]) K.P.box((lv === 1 ? 0 : 2.2) + sd * 0.6, wy - 0.2, 3.2, 0.3, 1.2, 2.8, PAL.stone);
    if (lv === 3) {   // deep basins and the viewing house with its glass panes at eye level
      pool(K, -4.0, 4.0, -7.6, -5.2, 0.12, wy, wy - 2.2, WATER_D, seed + 2);
      K.P.box(-2.2, wy - 0.3, -4.3, 0.9, 0.7, 1.6, WATER_D);
      frames(K, f.x, f.y, f.z, f.ry);
      pushAll(K, 0, 0, -4.4, Math.PI);
      const hw = 4.6, hh = 2.6, panes = [-3.2, -1.6, 0, 1.6, 3.2];
      const op = panes.map((u) => ({ u0: u - 0.6, u1: u + 0.6, v0: 0.6, v1: 1.9, dp: 0.15 }));
      Kit.wallFace(K.P, hw * 2, 0, hh, op, (x, y, z) => mulc(PAL.stone, 0.8 + 0.2 * Kit.vnoise(x * 2, y * 2 + z, seed)), { floorY: 0 });
      for (const q of op) Kit.dressOpening(K.P, K.G, q, { tag: 1, noBars: false, wall: PAL.stone });
      popAll(K);
      K.P.push(0, 0, -6.4); Kit.leanTo(K.P, 9.4, 2.2, 2.8, 2.6, roofFn(ROOFC.slate, seed, 0.2), PAL.trim); K.P.pop();
      for (const sx of [-4.6, 4.6]) K.P.box(sx, 1.3, -6.4, 0.3, 2.6, 4.0, mulc(PAL.stone, 0.85));
    }
    return { boxes: lv === 3 ? [{ x: 0, z: -6.4, hw: 4.8, hd: 2.0 }] : [], obstacles: [], spots: { pool: [0, wy, 0], view: [0, 0, -3.0], door: [0, 0, -3.0] } };
  },
  carepen(K, f, lv) {   // a quiet pen near the shore; local +z faces the sea
    const seed = 81; frames(K, f.x, f.y, f.z, f.ry);
    Kit.plot(K, { ...f, w: 5.0, d: 4.0 }, { seed, stoop: 0.3 }); frames(K, f.x, f.y, f.z, f.ry);
    fence(K, f, [[-3.2, 2.6], [-3.2, -2.4], [3.2, -2.4], [3.2, 2.6], [0.8, 2.6]], 1.0);
    for (const sx of [-1, 1]) for (const sz of [-1, 0.2]) post(K, sx * 1.5 - 1.2, sz * 1.2 - 0.9, 0, 1.9, 0.1);
    K.P.push(-1.2, 0, -2.1); Kit.leanTo(K.P, 3.4, 2.0, 2.05, 1.75, roofFn(THATCH, seed, 0.1), PAL.trim); K.P.pop();
    K.P.beam([1.2, 0.7, -1.4], [2.4, 0.7, -1.4], 0.08, WOOD); for (const x of [1.3, 2.3]) post(K, x, -1.4, 0, 0.7, 0.08);   // dry perch
    K.P.box(-1.2, 0.15, -1.2, 2.2, 0.3, 1.0, lin('#c9b48a'));   // straw
    if (lv >= 2) {   // the shallow wash pool and a separate shelter
      pool(K, 0.6, 2.4, 0.4, 1.9, 0.18, 0.04, -0.4, WATER, seed);
      K.P.push(-4.6, 0, 0.4); K.P.box(0, 0.9, 0, 1.8, 1.8, 1.8, boards(WOOD_L, f.y, seed, f.ry)); K.P.pop();
      K.P.push(-4.6, 1.8, 1.3); Kit.leanTo(K.P, 2.2, 0.0, 0.5, 0.3, roofFn(ROOFC.shingle, seed), PAL.trim); K.P.pop();
      K.P.box(-4.6, 1.85, 0.4, 2.2, 0.1, 2.2, roofFn(ROOFC.shingle, seed));
    }
    if (lv === 3) {   // a fenced tidal pen down the beach and a covered handling bay
      fence(K, f, [[-3.2, 2.6], [-3.2, 11.0], [3.2, 11.0], [3.2, 2.6]], 1.3, 1.6);
      K.P.push(4.6, 0, -0.6); openShed({ ...K, P: K.P }, { ...f, ...(() => { const [x, z] = toWorld(f, 4.6, -0.6); return { x, z }; })() }, 2.4, 2.6, 2.3, ROOFC.shingle, seed, { rh: 0.9 }); prop(K, 'table', 0, 0, 0, f, 13); K.P.pop();
    }
    return { boxes: lv >= 2 ? [{ x: -4.6, z: 0.4, hw: 0.95, hd: 0.95 }] : [], obstacles: [], spots: { pen: [0, 0, 0], gate: [2.0, 0, 3.2], tidal: [0, -f.y, 7.0], door: [2.0, 0, 3.2] } };
  },
  trophy(K, f, lv, extra) {   // mounted fish on a wall facing local +z
    const seed = 91; frames(K, f.x, f.y, f.z, f.ry);
    const mounts = (extra && extra.trophies) || [];
    if (lv === 1) {   // a broad plank under a short eave, one mount
      Kit.plot(K, { ...f, w: 3.2, d: 1.2 }, { seed, stoop: 0.8 }); frames(K, f.x, f.y, f.z, f.ry);
      for (const sx of [-1.4, 1.4]) post(K, sx, -0.3, 0, 2.6, 0.16);
      K.P.box(0, 1.5, -0.3, 3.0, 1.4, 0.1, boards(WOOD, f.y, seed, f.ry));
      K.P.push(0, 0, -0.35); Kit.leanTo(K.P, 3.2, 0.9, 2.75, 2.45, roofFn(ROOFC.shingle, seed), PAL.trim); K.P.pop();
      if (mounts[0]) fishMount(K, 0, 1.55, -0.2, Math.min(2.6, mounts[0].len), 1);
      return { boxes: [{ x: 0, z: -0.3, hw: 1.6, hd: 0.25 }], spots: { wall: [0, 1.5, 0.2], door: [0, 0, 1.6] } };
    }
    const w = lv === 2 ? 5.0 : 7.0, d = lv === 2 ? 1.6 : 3.6, h = lv === 2 ? 2.8 : 3.0;
    Kit.plot(K, { ...f, w, d }, { seed, stoop: 0.8 }); frames(K, f.x, f.y, f.z, f.ry);
    const wall = boards(lv === 2 ? WOOD : lin('#d8d0bc'), f.y, seed, f.ry);
    K.P.box(0, h / 2, -d / 2, w, h, 0.14, wall); K.P.box(-w / 2, h / 2, 0, 0.14, h, d, wall); K.P.box(w / 2, h / 2, 0, 0.14, h, d, wall);
    deck(K, -w / 2, w / 2, -d / 2, d / 2, 0.06, WOOD_L);
    for (const sx of [-w / 2 + 0.1, 0, w / 2 - 0.1]) if (lv === 3 && sx !== 0) post(K, sx, d / 2 - 0.1, 0, h, 0.16, PAL.trim);
    const rf = Kit.roof(K.P, w, d, h, { col: roofFn(ROOFC.slate, seed), wallCol: wall, rh: d * 0.45, oe: 0.5, ov: 0.3, vent: false });
    void rf;
    for (let r = 0; r < (lv === 2 ? 1 : 2); r++) K.P.box(0, 0.9 + r * 1.2, -d / 2 + 0.25, w - 0.4, 0.05, 0.3, WOOD_L);   // shelves
    const n = lv === 2 ? 4 : 8, cols = lv === 2 ? 4 : 4;
    for (let i = 0; i < Math.min(n, mounts.length); i++) {
      const row = Math.floor(i / cols), col = i % cols, x = -w / 2 + w * (col + 0.5) / cols;
      fishMount(K, x, lv === 3 ? 1.4 + row * 1.15 : 1.55, -d / 2 + 0.12, Math.min(w / cols - 0.25, mounts[i].len), i + 2);   // level 3: two rows, one above each shelf
    }
    if (lv === 3) prop(K, 'bench', 0, 0.2, 0, f, 2.2, 8);
    return { boxes: [{ x: 0, z: -d / 2, hw: w / 2, hd: 0.15 }, { x: -w / 2, z: 0, hw: 0.15, hd: d / 2 }, { x: w / 2, z: 0, hw: 0.15, hd: d / 2 }], spots: { wall: [0, 1.5, -d / 2 + 0.5], door: [0, 0, d / 2 + 1.0] } };
  },
  lookout(K, f, lv) {
    const seed = 101; frames(K, f.x, f.y, f.z, f.ry);
    const H = lv === 3 ? 8.0 : 5.0, hw = 1.4;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { footPost(K, f, sx * hw, sz * hw, H + 1.1, 0.22); }
    for (let y = 1.5; y < H; y += 2.2) for (const sd of [-1, 1]) { K.P.beam([-hw, y, sd * hw], [hw, y + 1.6, sd * hw], 0.08, WOOD); K.P.beam([sd * hw, y, -hw], [sd * hw, y + 1.6, hw], 0.08, WOOD); }
    deck(K, -hw - 0.3, hw + 0.3, -hw - 0.3, hw + 0.3, H, WOOD_L);
    rail(K, [[-hw - 0.3, -hw - 0.3], [hw + 0.3, -hw - 0.3], [hw + 0.3, hw + 0.3], [-hw - 0.3, hw + 0.3], [-hw - 0.3, -hw - 0.3]], H + 1.0);
    ladder(K, 0, hw + 0.6, -0.2, H + 0.6, 0);
    if (lv >= 2) Kit.roof(K.P, 2 * hw + 0.6, 2 * hw + 0.6, H + 2.3, { col: roofFn(lv === 3 ? ROOFC.slate : THATCH, seed), wallCol: WOOD, hip: true, rh: 1.2, oe: 0.3, ov: 0.3, vent: false });
    if (lv >= 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(K, sx * (hw + 0.2), sz * (hw + 0.2), H, H + 2.3, 0.12);
    if (lv === 3) {   // signal mast with flags, and an oil lamp
      K.P.lathe(hw + 0.9, 0, -hw, [[0.1, 0], [0.06, H + 6], [0, H + 6.1]], 5, WOOD_L);
      for (let i = 0; i < 3; i++) K.P.quad([hw + 0.95, H + 5.6 - i * 0.7, -hw], [hw + 1.8, H + 5.6 - i * 0.7, -hw], [hw + 1.8, H + 5.1 - i * 0.7, -hw], [hw + 0.95, H + 5.1 - i * 0.7, -hw], [lin('#c43c2e'), lin('#f2c14e'), lin('#2e5fa0')][i]);
      lantern(K, 0, H + 1.05, -hw - 0.1);
    }
    return { boxes: [], obstacles: [[-hw, -hw, 0.2], [hw, -hw, 0.2], [-hw, hw, 0.2], [hw, hw, 0.2]], spots: { top: [0, H + 0.1, 0], ladder: [0, 0, hw + 1.2], door: [0, 0, hw + 1.2] }, top: H };
  },
  icehouse(K, f, lv) {
    const seed = 111; frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 1) {
      const b = Kit.buildHouse(K, { ...f, w: 3.2, d: 2.8 }, { boards: true, wall: lin('#6f6150'), roof: THATCH, seed, chimney: false, canopy: false, moss: 0.1, door: lin('#4e3a2c') });
      return { boxes: [{ x: 0, z: 0, hw: 1.8, hd: 1.6 }], spots: { door: [0, 0, 2.4] }, top: b.top };
    }
    if (lv === 2) {   // an earth bank over the room, the stone door front showing
      Kit.plot(K, { ...f, w: 4.0, d: 3.6 }, { seed, stoop: 0.5 }); frames(K, f.x, f.y, f.z, f.ry);
      K.P.lathe(0, -0.2, -0.3, [[2.6, 0], [2.4, 0.9], [1.8, 1.8], [0.9, 2.4], [0, 2.6]], 9, (x, y, z) => mixc(lin('#5d7a34'), lin('#7d9a4c'), Kit.vnoise(x * 1.5, z * 1.5 + y, seed)), { sz: 0.85 });
      K.P.box(0, 1.0, 1.6, 2.2, 2.0, 0.5, (x, y, z) => mulc(PAL.stone, 0.75 + 0.25 * hash(Math.floor(y / 0.4), Math.floor((x + z) / 0.6), seed)));
      K.P.box(0, 0.9, 1.86, 0.9, 1.7, 0.06, WOOD_D);
      K.P.box(0.9, 0.1, 2.2, 0.3, 0.12, 0.8, PAL.stoneD);   // the meltwater drain
      return { boxes: [{ x: 0, z: -0.3, hw: 2.4, hd: 2.1 }], spots: { door: [0, 0, 2.5] } };
    }
    const b = Kit.buildHouse(K, { ...f, w: 4.0, d: 3.6 }, { wall: lin('#b3ad9e'), roof: ROOFC.slateD, seed, chimney: false, canopy: true, quoins: true, door: lin('#3a3a3a'), moss: 0.5, leanTo: { w: 2.0, d: 2.6, h: 2.2, col: lin('#b3ad9e') } });
    frames(K, f.x, f.y, f.z, f.ry);
    K.P.box(0, 1.1, 2.3, 1.6, 2.2, 0.8, PAL.stoneD, { skip: '-z' }); K.P.box(0, 1.0, 2.71, 0.9, 1.8, 0.04, WOOD_D);   // the outer door of the double doorway
    prop(K, 'fishBox', 3.0, 1.8, 0, f, 8); prop(K, 'fishBox', 3.3, 1.5, 0.3, f, 9);
    return { boxes: [{ x: 0.5, z: 0, hw: 3.0, hd: 2.0 }], spots: { door: [0, 0, 3.2], bench: [3.0, 0.8, 1.8] }, top: b.top };
  },
  netloft(K, f, lv) {
    const seed = 121; frames(K, f.x, f.y, f.z, f.ry);
    const netRack = (x0) => {
      for (const sx of [0, 4.0]) for (const sz of [-0.6, 0.6]) post(K, x0 + sx, sz, -0.2, 2.2, 0.12);
      for (const sz of [-0.6, 0.6]) K.P.box(x0 + 2.0, 2.1, sz, 4.2, 0.08, 0.08, WOOD);
      for (let i = 0; i < 4; i++) { const u = x0 + 0.2 + i * 1.0; K.P.quad([u, 0.4, 0.62], [u + 0.95, 0.5, 0.62], [u + 0.95, 2.08, 0.62], [u, 2.08, 0.62], mulc(NETC, 0.8 + 0.3 * hash(i, seed))); K.P.quad([u + 0.95, 0.5, -0.62], [u, 0.4, -0.62], [u, 2.08, -0.62], [u + 0.95, 2.08, -0.62], mulc(NETC, 0.8 + 0.3 * hash(i, seed, 2))); }
      K.P.push(x0 + 2.0, 0, 0); Kit.roof(K.P, 4.4, 1.6, 2.2, { col: roofFn(THATCH, seed, 0.1), wallCol: WOOD, rh: 0.6, oe: 0.2, ov: 0.2, vent: false }); K.P.pop();
    };
    if (lv === 1) {
      Kit.plot(K, { ...f, w: 4.4, d: 1.6 }, { seed, stoop: 0.6 }); frames(K, f.x, f.y, f.z, f.ry);
      netRack(-2.0); prop(K, 'netHeap', 2.8, 1.0, 0, f, 3);
      return { boxes: [{ x: 0, z: 0, hw: 2.3, hd: 0.8 }], spots: { rack: [0, 1.0, 1.0], door: [0, 0, 1.6] } };
    }
    const b = Kit.buildHouse(K, { ...f, w: 5.4, d: 4.0 }, { storeys: 2, boards: true, wall: lin('#5f574c'), roof: ROOFC.tarred, seed, chimney: false, loft: true, shutters: lin('#7a4a2a'), hoist: lv === 3, canopy: false, moss: 0.3, door: lin('#4e3a2c') });
    frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 3) { prop(K, 'netHeap', 3.6, 1.6, 0, f, 4); prop(K, 'netHeap', -3.6, 1.4, 0.4, f, 5); for (const sx of [-3.6, 3.6]) for (const sz of [-1.6]) post(K, sx, sz, 0, 2.6, 0.1); K.P.box(0, 2.55, -1.6, 7.4, 0.07, 0.07, WOOD); }
    return { boxes: [{ x: 0, z: 0, hw: 2.9, hd: 2.2 }], spots: { door: [0, 0, 3.2], rack: [0, 1.0, 2.0] }, top: b.top };
  },
};
export const BUILDING_IDS = Object.keys(B);

/** Write one building at one level into the kit. Returns its colliders, standing surfaces and named spots in world space. */
export function drawBuilding(K, plot, level, extra = {}) {
  const f = plot, r = B[plot.id](K, f, level, extra) || {};
  frames(K, 0, 0, 0, 0);
  const W = (lx, lz) => toWorld(f, lx, lz);
  const boxes = (r.boxes || []).map((b) => { const [x, z] = W(b.x, b.z); return { x, z, hw: b.hw, hd: b.hd, rot: f.ry, home: plot.id }; });
  const obstacles = (r.obstacles || []).map(([lx, lz, rr]) => { const [x, z] = W(lx, lz); return { x, z, r: rr, home: plot.id }; });
  const walk = (r.walk || []).map((s) => ({ ...s, y: f.y + s.y }));   // local rectangles (home.js tests them in the plot frame)
  const spots = {}; for (const k in r.spots || {}) { const [lx, ly, lz] = r.spots[k], [x, z] = W(lx, lz); spots[k] = { x, y: f.y + ly, z }; }
  const berths = (r.berths || []).map((b) => { const [x, z] = W(b.lx, b.lz); return { x, z, y: f.y, heading: f.ry, side: b.side }; });
  const beds = (r.beds || []).map((b) => { const [x, z] = W(b.x, b.z); return { x, z, y: f.y + b.y, w: b.w, d: b.d, ry: f.ry }; });
  return { boxes, obstacles, walk, spots, berths, beds, len: r.len, top: r.top ?? f.y + 4 };
}

/** The far version: one box and a roof per building, in the plot's footprint (also the shadow caster near by). */
export function farShell(K, plot, level) {
  const f = plot, P = K.P, sz = SHELL[plot.id](level), col = sz.col ?? WOOD;
  P.at(f.x, f.y, f.z, f.ry);
  if (sz.h > 0) P.box(sz.ox ?? 0, (sz.h - 1.2) / 2, sz.oz ?? 0, sz.w, sz.h + 1.2, sz.d, col, { skip: '-y' });
  if (sz.roof) { P.push(sz.ox ?? 0, 0, sz.oz ?? 0); Kit.roof(P, sz.w, sz.d, sz.h, { col: () => sz.roof, wallCol: col, coarse: true, vent: false, rh: sz.rh, hip: sz.hip }); P.pop(); }
  if (sz.deck) { const L = sz.deck; P.box(0, -0.05, L / 2 - 0.75, 2.2, 0.12, L + 1.5, WOOD_L); }
  if (sz.more) sz.more(P);   // what a box and a roof cannot say (drawn in the plot's frame)
  P.at(0, 0, 0, 0);
}
const SHELL = {
  house: (l) => [{ w: 4.4, d: 3.6, h: 2.75, col: lin('#8a6a4a'), roof: THATCH }, { w: 6.0, d: 4.6, h: 2.75, col: lin('#e6d6b0'), roof: ROOFC.shingle }, { w: 7.4, d: 5.0, h: 2.75, col: lin('#dfe6e0'), roof: ROOFC.slate }][l - 1],

  // smokehouse

  smokehouse: (l) => ({ h: 0, more: (P) => farSmokehouse(P, l) }),

  // workshop

  workshop: (l) => ({ h: 0, more: (P) => farWorkshop(P, l) }),

  // boatshed

  boatshed: (l) => ({ w: 6.4, d: 11, h: l === 3 ? 5.2 : 3.4, roof: l === 3 ? ROOFC.slate : ROOFC.tarred, rh: l === 3 ? 2.0 : 1.5, col: WOOD_D }),

  // docks

  docks: (l) => ({ w: 0, d: 0, h: 0, deck: [12, 26, 34][l - 1] }),

  // garden

  garden: (l) => ({ w: 8, d: 6, h: l >= 2 ? 0.76 : 0.3, col: l >= 2 ? PAL.stone : WOOD }),

  // aquarium

  aquarium: (l) => (l === 3 ? { w: 9.2, d: 2.2, h: 2.6, oz: -6.4, col: PAL.stone, roof: ROOFC.slate, rh: 0.4 } : { w: 9.2, d: 1.4, h: 2.3, oz: -3.0, col: WOOD, roof: THATCH, rh: 0.3 }),

  // carepen

  carepen: () => ({ w: 3.4, d: 2.0, h: 1.9, ox: -1.2, oz: -1.1, col: WOOD, roof: THATCH, rh: 0.4 }),

  // trophy

  trophy: (l) => [{ w: 3.0, d: 0.4, h: 2.4, oz: -0.3, col: WOOD }, { w: 5.0, d: 1.6, h: 2.8, col: WOOD, roof: ROOFC.slate }, { w: 7.0, d: 3.6, h: 3.0, col: lin('#d8d0bc'), roof: ROOFC.slate }][l - 1],

  // lookout

  lookout: (l) => ({ w: 3.4, d: 3.4, h: l === 3 ? 9.0 : 6.0, col: WOOD_D, roof: l >= 2 ? ROOFC.shingle : null, hip: true, rh: 1.2 }),

  // icehouse

  icehouse: (l) => [{ w: 3.2, d: 2.8, h: 2.75, col: lin('#6f6150'), roof: THATCH }, { w: 4.6, d: 4.0, h: 1.8, col: lin('#5d7a34') }, { w: 4.0, d: 3.6, h: 2.75, col: lin('#b3ad9e'), roof: ROOFC.slateD }][l - 1],

  // netloft

  netloft: (l) => (l === 1 ? { w: 4.4, d: 1.6, h: 2.2, roof: THATCH, rh: 0.6, col: NETC } : { w: 5.4, d: 4.0, h: 5.0, col: lin('#5f574c'), roof: ROOFC.tarred }),
};
