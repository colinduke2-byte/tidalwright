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
  const n = 8; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832; K.P.beam([lx + Math.cos(a) * r, y, lz + r + Math.sin(a) * r], [lx + Math.cos(b) * r, y, lz + r + Math.sin(b) * r], 0.045, PAL.iron); }
  K.P.box(lx, y, lz, 0.16, 0.09, 0.09, mulc(PAL.iron, 0.8));
}
/** Rope fender hanging on the pier's side: two plaited bolsters on a lanyard. sd: which side (-1 | 1). */
function docksFender(K, x, z, sd) {
  K.P.beam([x - sd * 0.1, 0.02, z], [x + sd * 0.03, -0.2, z], 0.035, PAL.rope);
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
  if (hang) P.beam([lx, y + 0.56, lz], [lx, y + 0.56 + hang, lz], 0.03, PAL.iron);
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
  const [x, z] = toWorld(f, lx, lz); Kit.lampHalo(K, x, f.y + y + h + 0.26, z, 0.8, 0.6); K.Wl.at(f.x, f.y, f.z, f.ry); docksGlow(K, lx, lz, y + 0.02, o.in ?? [-1.08, 1.08, lz - 2.8, lz + 2.8]);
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
  const sx0 = hx, sx1 = hx + 1.7, sz0 = z0 + 0.5, sz1 = z1 - 0.45, sy = -0.86;
  for (const [i, y] of [-0.22, -0.43, -0.65].entries()) { const a = sz1 - 0.45 - i * 0.34; K.P.box(sx0 + 0.55, y - 0.05, a, 1.1, 0.1, 0.32, mulc(WOOD_L, 0.75 + 0.1 * i)); }
  for (const x of [sx0 + 0.05, sx0 + 1.06]) K.P.beam([x, -0.2, sz1 - 0.2], [x, sy, sz1 - 1.5], 0.08, docksWet(WOOD_D, seed), 0.2);
  K.P.box(sx0 + 0.55, -0.05, sz1 - 0.12, 1.1, 0.1, 0.36, WOOD_L);
  walk.push({ x0: sx0, x1: sx0 + 1.1, z0: sz1 - 0.3, z1: sz1 + 0.06, y: 0 }); for (const [i, y] of [-0.22, -0.43, -0.65].entries()) walk.push({ x0: sx0, x1: sx0 + 1.1, z0: sz1 - 0.62 - i * 0.34, z1: sz1 - 0.28 - i * 0.34, y });
  { const e = sz1 - 1.3, hr = [[sx0 - 0.04, z0 + 0.1], [sx0 - 0.04, sz1 - 0.42]]; rail(K, hr, 0.95, mulc(WOOD, 1.15)); rail(K, hr, 0.5, WOOD); for (const z of [z0 + 0.1, z0 + 1.9, sz1 - 0.42]) post(K, sx0 - 0.04, z, -0.1, 0.98, 0.09, WOOD); boxes.push({ x: sx0 - 0.02, z: (z0 + sz1 - 0.35) / 2, hw: 0.05, hd: (sz1 - 0.35 - z0) / 2 }, { x: sx0 + 0.02, z: z0 + 0.42, hw: 0.02, hd: 0.02 });
    K.P.push((sx0 + sx1) / 2, sy, (sz0 + e) / 2); const n = Math.round((e - sz0) / 0.3); for (let i = 0; i < n; i++) K.P.box(0, -0.05, -(e - sz0) / 2 + (i + 0.5) * (e - sz0) / n, sx1 - sx0, 0.1, (e - sz0) / n - 0.02, mulc(mixc(WOOD_L, PAL.weed, 0.22), 0.8 + 0.3 * hash(i, seed, 4))); K.P.pop();
    walk.push({ x0: sx0, x1: sx1, z0: sz0, z1: e, y: sy });
    for (const x of [sx0 + 0.1, sx1 - 0.1]) for (const z of [sz0 + 0.1, e - 0.1]) docksPile(K, f, x, z, x > sx0 + 1 ? sy + 0.35 : sy, 0.11, seed + 30, 0.01);
    K.P.box((sx0 + sx1) / 2, sy - 0.16, (sz0 + e) / 2, sx1 - sx0, 0.14, 0.16, WOOD_D);
    const px = sx1 + 1.15, pz = (sz0 + e) / 2 - 0.5; K.P.push(px, sea + 0.06, pz, 0.04); boatshedHull(K, 3.4, lin('#d2694a'), 8, { open: true }); K.P.pop();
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
function boatshedSlip(K, f, seed) {
  const g = (x, z) => boatshedG(K, f, x, z), slip = (z) => -0.33 - 0.101 * (z + 5.5), walk = [], boxes = [], obstacles = [], H = 2.95, w = 2.75, zA = -5.5, zB = 2.7;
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
  for (const [z, y] of [[-7.12, -0.2], [-7.46, -0.4]]) { K.P.box(0, y - 0.15, z, 2.5, 0.3, 0.34, mulc(WOOD, 0.95)); walk.push({ x0: -1.25, x1: 1.25, z0: z - 0.17, z1: z + 0.17, y }); }   // two sleepers for steps
  // the frame: four pairs of driftwood posts with plates, ties, knees and a ridge pole
  const zs = [zA, zA + (zB - zA) / 3, zA + (zB - zA) * 2 / 3, zB];
  for (const [i, z] of zs.entries()) {
    for (const sd of [-1, 1]) { docksPile(K, f, sd * w, z, H, 0.14, seed + i * 3 + sd, 0.012, 6, lin('#7d6955')); obstacles.push([sd * w, z, 0.13]); boatshedPole(K, [sd * w, H - 0.8, z], [sd * (w - 0.75), H - 0.02, z], 0.1); if (i < 3) boatshedPole(K, [sd * w, H - 0.7, z], [sd * w, H, z + 0.7], 0.09); if (i > 0) boatshedPole(K, [sd * w, H - 0.7, z], [sd * w, H, z - 0.7], 0.09); }
    boatshedPole(K, [-w - 0.25, H + 0.03, z], [w + 0.25, H + 0.03, z], 0.17); boatshedPole(K, [0, H, z], [0, H + 1.55, z], 0.13);
    for (const sd of [-1, 1]) boatshedPole(K, [sd * (w + 0.3), H + 0.02, z], [0, H + 1.6, z], 0.11);
  }
  for (const sd of [-1, 1]) boatshedPole(K, [sd * w, H + 0.02, zA - 0.4], [sd * w, H + 0.02, zB + 0.4], 0.16); boatshedPole(K, [0, H + 1.6, zA - 0.4], [0, H + 1.6, zB + 0.4], 0.13);
  boatshedRoof(K, zA - 0.65, zB + 0.65, w + 0.1, H + 1.74, H + 0.2, roofFn(ROOFC.shingle, seed, 0.55), mulc(WOOD, 1.15));
  // boards: the gable over the head, and the weather side at the landward end
  boatshedBoards(K, -w, zA - 0.08, w, zA - 0.08, () => H + 0.06, (t) => H + 0.1 + 1.5 * (1 - Math.abs(t * 2 - 1)), 0.34, lin('#a3805a'), seed + 2);
  boatshedBoards(K, -w - 0.16, zs[0] + 0.1, -w - 0.16, zs[1] - 0.02, (t) => Math.min(-0.35, g(-w - 0.16, zs[0] + 2.6 * t) - 0.1), () => H - 0.02, 0.33, lin('#a3805a'), seed + 3);
  boxes.push({ x: -w - 0.16, z: (zs[0] + zs[1]) / 2, hw: 0.06, hd: (zs[1] - zs[0]) / 2 }); for (const y of [0.5, 2.0]) boatshedPole(K, [-w - 0.08, y, zs[0]], [-w - 0.08, y, zs[1]], 0.09);
  K.P.box(-w + 0.08, 1.35, (zs[0] + zs[1]) / 2, 0.24, 0.05, 1.9, WOOD); for (let i = 0; i < 5; i++) K.P.lathe(-w + 0.08, 1.37, zs[0] + 0.6 + i * 0.36, [[0.075, 0], [0.08, 0.16], [0, 0.17]], 6, [lin('#c8603a'), lin('#4f8fa8'), lin('#e6d6b0'), PAL.tar, lin('#5f8a4a')][i]);   // paint tins on a shelf
  // the windlass: a log drum in two cheeks with a crank at each end, its rope to the punt's stem
  { const z = -5.35, y = 0.72; for (const sx of [-0.62, 0.62]) { boatshedPole(K, [sx, 0, z - 0.34], [sx, y + 0.12, z], 0.13, WOOD_D); boatshedPole(K, [sx, 0, z + 0.34], [sx, y + 0.12, z], 0.13, WOOD_D); K.P.box(sx, 0.07, z, 0.16, 0.14, 0.95, WOOD_D); }
    K.P.push(0, y, z, 0, 0, Math.PI / 2); K.P.lathe(0, -0.8, 0, [[0, 0], [0.05, 0], [0.05, 0.2], [0.15, 0.2], [0.15, 1.4], [0.05, 1.4], [0.05, 1.6], [0, 1.6]], 7, WOOD_L); for (let i = 0; i < 4; i++) K.P.lathe(0, -0.2 + i * 0.1, 0, [[0.15, 0], [0.19, 0.05], [0.15, 0.1]], 7, PAL.rope); K.P.pop();
    for (const sd of [-1, 1]) { boatshedPole(K, [sd * 0.8, y, z], [sd * 0.8, y + sd * 0.36, z + 0.1], 0.05, PAL.iron); boatshedPole(K, [sd * 0.78, y + sd * 0.36, z + 0.1], [sd * 1.05, y + sd * 0.36, z + 0.1], 0.05, WOOD_L); }
    boxes.push({ x: 0, z, hw: 0.85, hd: 0.36 }); K.P.beam([0, y + 0.17, z], [0, slip(-3.7) + 0.72, -3.72], 0.035, PAL.rope); }
  // the punt, bow up, on a cradle with rollers
  { const z = -1.95, y = slip(z) + 0.13; K.P.push(0, y, z, 0, 0.1, 0); for (const cz of [-1.05, 0.95]) { K.P.box(0, 0.07, cz, 1.75, 0.13, 0.17, WOOD); for (const sd of [-1, 1]) K.P.box(sd * 0.62, 0.24, cz, 0.12, 0.34, 0.15, WOOD_D, { rz: sd * -0.35 }); } K.P.push(0, 0.5, 0, Math.PI); boatshedHull(K, 3.5, lin('#4f8fa8'), 5, { open: true }); K.P.pop(); K.P.pop(); boxes.push({ x: 0, z, hw: 0.7, hd: 1.8 }); }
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
  K.P.push(0, y, z); boatshedHull(K, 6.2, col, seed, dry ? { ribs: true, house: true } : { house: true, mast: true, well: true }); K.P.pop();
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
  for (const sd of [-1, 1]) { P.beam([sd * feet, 0.05, zf], [-sd * 0.16, top[1] + 0.35, top[2] + 0.08], 0.2, mulc(WOOD, 1.05)); P.box(sd * feet, 0.09, zf, 0.5, 0.18, 0.5, WOOD_D); obstacles.push([sd * feet, zf, 0.2]); P.beam([sd * 0.05, top[1] - 0.1, top[2]], [sd * 3.35, 0.06, -5.35], 0.035, PAL.rope); docksRing(K, sd * 3.35, 0.04, -5.42, 0.1); }
  { const t = 0.44, u = 1 - t; for (const [a, b] of [[0.44, 0.44]]) P.beam([-feet * u + 0.1 * t, 6.9 * a, zf + 1.9 * t], [feet * u - 0.1 * t, 6.9 * b, zf + 1.9 * t], 0.13, WOOD); }
  for (const y of [top[1] - 0.05, top[1] - 0.2]) P.box(0, y, top[2], 0.42, 0.09, 0.36, PAL.rope);   // the head lashing
  P.beam([0, top[1] - 0.2, top[2] + 0.1], [0, top[1] - 0.6, top[2] + 0.15], 0.05, PAL.iron); P.box(0, top[1] - 0.72, top[2] + 0.15, 0.16, 0.34, 0.24, WOOD_D); for (const sx of [-0.06, 0.06]) P.beam([sx, top[1] - 0.8, top[2] + 0.15], [sx, 3.3, top[2] + 0.15], 0.025, PAL.rope);
  P.box(0, 3.15, top[2] + 0.15, 0.15, 0.3, 0.22, WOOD_D); P.beam([0, 3.02, top[2] + 0.15], [0, 2.82, top[2] + 0.15], 0.05, PAL.iron); P.beam([0, 2.84, top[2] + 0.15], [0, 2.78, top[2] + 0.32], 0.05, PAL.iron);
  // the capstan at the head: a ribbed barrel with four bars shipped, its fall led up to the sheers
  const cx = -1.15, cz = -3.5; P.lathe(cx, 0, cz, [[0.42, 0], [0.42, 0.1], [0.24, 0.14], [0.2, 0.55], [0.3, 0.72], [0.34, 0.76], [0.34, 0.98], [0.1, 1.04], [0, 1.04]], 9, (x, y, z) => mulc(WOOD, 0.7 + 0.5 * hash(Math.floor(Math.atan2(z, x) * 200), 3, seed))); P.lathe(cx, 0.8, cz, [[0.35, 0], [0.36, 0.12]], 9, PAL.iron);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.5; P.beam([cx + Math.cos(a) * 0.2, 0.87, cz + Math.sin(a) * 0.2], [cx + Math.cos(a) * 1.0, 0.89, cz + Math.sin(a) * 1.0], 0.065, WOOD_L); }
  for (const y of [0.26, 0.36, 0.46]) P.lathe(cx, y, cz, [[0.2, 0], [0.26, 0.05], [0.21, 0.1]], 8, PAL.rope); P.beam([cx + 0.22, 0.42, cz], [0.0, 0.2, -1.75], 0.035, PAL.rope); P.box(0, 0.12, -1.72, 0.14, 0.24, 0.2, PAL.iron); P.beam([0, 0.2, -1.7], [0.05, top[1] - 0.65, top[2] + 0.1], 0.025, PAL.rope);
  obstacles.push([cx, cz, 0.75]); spots.winch = [cx + 0.2, 0, cz - 1.25];
  // the store: rough stone, a tiled roof, a teal door and a lit window
  const sx = 2.45, sz = -4.4, sw = 2.0, sd = 2.1, h = 2.35, st = Kit.blockPaint(PAL.stoneL, { seed, tide: -9 });
  P.push(sx, 0, sz);
  for (const [w, x, z, ry] of [[sw, 0, sd / 2, 0], [sw, 0, -sd / 2, Math.PI], [sd, sw / 2, 0, Math.PI / 2], [sd, -sw / 2, 0, -Math.PI / 2]]) { P.push(x, 0, z, ry); Kit.blocksFace(P, w, 0, h, (u, y) => { const p = P.W([u, y, 0]); return st(p[0], p[1], p[2]); }, 0.36, 0.7, seed + ry); P.pop(); }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (let k = 0; k < 4; k++) P.box(a * (sw / 2 - 0.1), 0.3 + k * 0.6, b * (sd / 2 - 0.1), k % 2 ? 0.34 : 0.24, 0.52, k % 2 ? 0.24 : 0.34, mulc(PAL.granite, 0.85 + 0.2 * hash(k, a, b)), { skip: '-y+y' });
  Kit.roof(P, sw, sd, h, { col: roofFn(ROOFC.pantile, seed, 0.35), wallCol: mulc(PAL.stoneL, 0.8), rh: 1.0, oe: 0.3, ov: 0.22, vent: false, trim: mulc(WOOD, 1.1) });
  P.push(-sw / 2, 0, 0.25, -Math.PI / 2); P.box(0, 0.98, 0.03, 1.0, 1.96, 0.07, PAL.granite); for (let i = 0; i < 5; i++) P.box(-0.34 + i * 0.17, 0.92, 0.09, 0.16, 1.8, 0.05, mulc(lin('#3f6f7f'), 0.85 + 0.3 * hash(i, seed))); for (const y of [0.45, 1.45]) P.box(-0.05, y, 0.125, 0.66, 0.06, 0.02, PAL.iron); P.pop();
  P.pop();
  { const q = { u0: -0.35, u1: 0.35, v0: 1.05, v1: 1.75, dp: -0.04 }; pushAll(K, sx, 0, sz + sd / 2); Kit.dressOpening(P, K.G, q, { frame: PAL.trim, wall: PAL.stoneL, noLintel: false }); popAll(K); }
  box(sx, sz, sw / 2 + 0.04, sd / 2 + 0.04);
  // timber and gear along the far side
  for (let i = 0; i < 7; i++) { const row = i < 4 ? 0 : 1; P.box(-3.2 + (row ? 0.13 : 0) + (i - row * 4) * 0.25, 0.13 + row * 0.24, -4.55 + 0.1 * hash(i, seed), 0.23, 0.22, 1.75 + 0.35 * hash(i, seed, 2), mulc(WOOD_L, 0.75 + 0.4 * hash(i, seed, 3))); } box(-2.85, -4.5, 0.55, 1.05);
  { const ax = -3.25, az = 1.4; P.beam([ax - 0.05, 0.05, az - 0.6], [ax - 0.05, 1.0, az + 0.35], 0.09, PAL.iron); P.beam([ax - 0.35, 0.92, az + 0.3], [ax + 0.25, 0.96, az + 0.34], 0.07, WOOD_D); for (const s2 of [-1, 1]) { P.beam([ax - 0.05, 0.08, az - 0.6], [ax - 0.05 + s2 * 0.38, 0.32, az - 0.42], 0.09, PAL.iron); } P.beam([ax, 0.06, az - 0.4], [ax, 0.95, az + 0.75], 0.05, WOOD_D); obstacles.push([ax, az, 0.35]); }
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
  K.P.push(0, hy, hz); boatshedHull(K, 3.4, lin('#c8603a'), 6, { deck: false }); K.P.pop(); for (const dz of [-0.1, 0.06]) P.beam([0.17, H - 0.3, hz + dz], [0.17, 1.3, hz + dz], 0.022, PAL.iron);
  // the geared winch
  { const x = -2.55, z = -2.35; for (const s2 of [-0.42, 0.42]) { P.beam([x + s2, 0, z - 0.34], [x + s2, 0.95, z], 0.09, PAL.iron); P.beam([x + s2, 0, z + 0.34], [x + s2, 0.95, z], 0.09, PAL.iron); } P.push(x, 0.86, z, 0, 0, Math.PI / 2); P.lathe(0, -0.36, 0, [[0.2, 0], [0.14, 0.03], [0.14, 0.62], [0.2, 0.65]], 8, PAL.rope); P.lathe(0, 0.4, 0, [[0, 0], [0.38, 0], [0.38, 0.07], [0, 0.07]], 12, lin('#5d6f63')); P.lathe(0, 0.55, 0, [[0, 0], [0.035, 0], [0.035, 0.2], [0, 0.2]], 5, PAL.iron); P.pop(); P.push(x, 0.5, z + 0.27, 0, 0, Math.PI / 2); P.lathe(0, 0.4, 0, [[0, 0], [0.13, 0], [0.13, 0.08], [0, 0.08]], 8, PAL.brass); P.pop(); P.beam([x - 0.7, 0.86, z], [x - 0.7, 0.56, z + 0.25], 0.05, PAL.iron); P.beam([x - 0.7, 0.56, z + 0.25], [x - 0.9, 0.56, z + 0.25], 0.05, WOOD_L); box(x, z, 0.62, 0.36); spots.winch = [x + 0.95, 0, z - 0.3]; }
  // the hand pump at the basin's head: a long lever, its pipe along the quay and out past the gate
  { const x = 2.65, z = -2.0, gc = lin('#3d5a4a'); P.lathe(x, 0, z, [[0.3, 0], [0.3, 0.08], [0.17, 0.12], [0.16, 0.95], [0.21, 1.0], [0.21, 1.08], [0, 1.14]], 8, gc); P.beam([x, 1.06, z], [x, 1.32, z], 0.09, PAL.iron); P.beam([x - 0.95, 1.12, z], [x + 0.45, 1.42, z], 0.07, PAL.iron); P.beam([x - 1.05, 1.1, z - 0.3], [x - 1.05, 1.1, z + 0.3], 0.06, WOOD_L); P.beam([x, 0.3, z], [x - 0.35, 0.05, z + 0.62], 0.1, gc); P.beam([x - 0.35, 0.08, z + 0.6], [x - 0.35, -0.6, z + 0.62], 0.1, gc); P.beam([x, 0.72, z], [x - 0.22, 0.72, z + 0.02], 0.1, gc); P.beam([x - 0.2, 0.74, z], [x - 0.2, 0.07, z + 0.02], 0.1, gc); P.beam([x - 0.2, 0.08, z], [x - 0.2, 0.08, 9.8], 0.1, gc); P.beam([x - 0.2, 0.1, 9.75], [x - 0.2, -0.35, 9.86], 0.1, gc); for (const pz of [1.6, 5.6]) P.box(x - 0.2, 0.08, pz, 0.17, 0.17, 0.07, PAL.brass); obstacles.push([x, z, 0.3]); }
  // the bench along one wall with its vice and lamp, planks racked along the other, a ladder to the boat's rail
  P.push(2.95, 0, -4.15, Math.PI / 2); Kit.prop.table(P, 4); P.box(0.3, 0.88, 0.05, 0.2, 0.16, 0.24, PAL.iron); P.box(-0.35, 0.82, 0, 0.4, 0.06, 0.2, WOOD_L); P.box(-0.1, 0.83, -0.25, 0.3, 0.08, 0.08, lin('#b8402e')); P.pop(); box(2.95, -4.15, 0.47, 0.67);
  for (const z of [-5.0, -3.4]) for (const y of [0.55, 1.15]) P.beam([-3.4, y, z], [-2.75, y + 0.04, z], 0.08, WOOD_D); for (let i = 0; i < 6; i++) P.box(-3.24 + (i % 3) * 0.2, (i < 3 ? 0.63 : 1.23), -4.2 + 0.12 * (hash(i, seed) - 0.5), 0.18, 0.08, 2.3, mulc(WOOD_L, 0.75 + 0.4 * hash(i, seed, 2))); for (const z of [-5.0, -3.4]) P.box(-2.76, 0.6, z, 0.09, 1.25, 0.09, WOOD_D); box(-3.05, -4.2, 0.36, 1.2);
  { const x = 1.42, z = 1.2; for (const dz of [-0.2, 0.2]) P.beam([x + 0.35, -0.7, z + dz], [x - 0.3, 1.25, z + dz], 0.06, WOOD_L); for (let i = 1; i < 6; i++) { const t = i / 6; P.box(x + 0.35 - 0.65 * t, -0.7 + 1.95 * t, z, 0.05, 0.05, 0.4, WOOD); } }
  docksCask(K, 3.15, 0, 1.55, 5); obstacles.push([3.15, 1.55, 0.34]); { P.push(-2.95, 0, 4.4, 0.1); Kit.prop.crate(P, 0.85, 3); P.pop(); box(-2.95, 4.4, 0.34, 0.34); }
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
    if (lv === 1) {   // a low timber shed with a fire pit and bars of split fish
      Kit.plot(K, { ...f, w: 3.6, d: 3.0 }, { seed, stoop: 0.5 }); frames(K, f.x, f.y, f.z, f.ry);
      openShed(K, f, 3.6, 3.0, 1.9, THATCH, seed, { rh: 0.9 });
      for (let i = 0; i < 3; i++) rackFish(K, 0, 1.55, -0.9 + i * 0.9, 3.2, 7, seed + i);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; K.P.box(Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55, 0.22, 0.18, 0.22, mulc(PAL.stoneD, 0.9 + 0.2 * hash(i, seed))); }
      K.P.box(0, 0.03, 0, 0.9, 0.04, 0.9, PAL.soot);
      return { boxes: [{ x: 0, z: 0, hw: 2.0, hd: 1.7 }], spots: { racks: [0, 1.5, 0], fire: [0, 0.1, 0], door: [0, 0, 2.4] } };
    }
    const s = { wall: lin('#9a5a44'), roof: ROOFC.pantile, seed, door: lin('#4e3a2c'), chimneys: [1], pots: 1, canopy: lv === 2, moss: 0.35, brick: lin('#7a4232') };
    if (lv === 3) s.leanTo = { w: 2.6, d: 3.2, h: 2.4, col: lin('#c9b48a') };
    const b = Kit.buildHouse(K, { ...f, w: 4.0, d: 3.4 }, s);
    frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 3) {   // the salting bench under a canopy on the open side
      K.P.push(-2.0, 0, 0.4, -Math.PI / 2); Kit.leanTo(K.P, 3.0, 1.6, 2.5, 2.1, roofFn(ROOFC.pantile, seed), PAL.trim); K.P.pop();
      for (const sz of [-1.2, 1.2]) post(K, -3.5, 0.4 + sz, 0, 2.15, 0.12);
      prop(K, 'table', -2.9, 0.4, Math.PI / 2, f, 5); prop(K, 'barrel', -3.0, -1.0, 0, f, 6); prop(K, 'fishBox', -2.8, 1.6, 0.3, f, 7);
    }
    return { boxes: [{ x: lv === 3 ? 0.3 : 0, z: 0, hw: lv === 3 ? 3.9 : 2.2, hd: 1.9 }], spots: { racks: [0, 1.5, 0], fire: [1.5, 0.1, 0], door: [0, 0, 3.0], bench: [-2.9, 0.8, 0.4] }, top: b.top };
  },
  workshop(K, f, lv) {
    const seed = 31; frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 1) {
      Kit.plot(K, { ...f, w: 4.4, d: 3.2 }, { seed, stoop: 0.5 }); frames(K, f.x, f.y, f.z, f.ry);
      openShed(K, f, 4.4, 3.2, 2.3, THATCH, seed, { rh: 1.0 });
      prop(K, 'table', 0, -0.8, 0, f, 8); prop(K, 'crate', 1.5, -0.9, 0.2, f, 0.8, 3); prop(K, 'oars', -1.9, -1.2, 0.4, f);
      for (const sx of [-0.6, 0.6]) { K.P.beam([sx, 0, 0.6], [sx + 0.2, 0.6, 0.8], 0.06, WOOD); K.P.beam([sx, 0, 1.0], [sx + 0.2, 0.6, 0.8], 0.06, WOOD); }   // sawhorses
      K.P.box(0, 0.62, 0.8, 1.7, 0.05, 0.25, WOOD_L);
      return { boxes: [{ x: 0, z: 0, hw: 2.4, hd: 1.8 }], spots: { bench: [0, 0.8, -0.8], door: [0, 0, 2.6] } };
    }
    const w = lv === 2 ? 5.4 : 7.0, s = { boards: true, wall: lin('#7d6a52'), roof: ROOFC.tarred, seed, big: { u: 0.6 }, chimney: lv === 3, chimneys: lv === 3 ? [-1] : [], moss: 0.4, canopy: false, door: lin('#4e3a2c') };
    const b = Kit.buildHouse(K, { ...f, w, d: 4.2 }, s);
    frames(K, f.x, f.y, f.z, f.ry);
    if (lv === 3) {   // the metalworking hearth under its own hood at the back corner, and the long assembly bench outside
      K.P.box(-w / 2 + 0.9, 0.5, -2.6, 1.4, 1.0, 1.0, PAL.brick); Kit.chimney(K.P, -w / 2 + 0.9, -2.6, 1.0, 4.6, { col: PAL.brick, seed, pots: 1, w: 0.6, d: 0.6 });
      prop(K, 'table', 2.0, 3.0, 0, f, 9); prop(K, 'table', 3.4, 3.0, 0, f, 10); prop(K, 'barrel', -2.4, 2.6, 0, f, 11);
    }
    return { boxes: [{ x: 0, z: lv === 3 ? -0.4 : 0, hw: w / 2 + 0.2, hd: lv === 3 ? 2.7 : 2.3 }], spots: { bench: [2.6, 0.8, 3.0], door: [0, 0, 3.2] }, top: b.top };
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
  if (sz.draw) sz.draw(P, f);
  P.at(0, 0, 0, 0);
}
const SHELL = {
  house: (l) => [{ w: 4.4, d: 3.6, h: 2.75, col: lin('#8a6a4a'), roof: THATCH }, { w: 6.0, d: 4.6, h: 2.75, col: lin('#e6d6b0'), roof: ROOFC.shingle }, { w: 7.4, d: 5.0, h: 2.75, col: lin('#dfe6e0'), roof: ROOFC.slate }][l - 1],

  // smokehouse

  smokehouse: (l) => (l === 1 ? { w: 3.6, d: 3.0, h: 1.9, roof: THATCH, rh: 0.9 } : { w: 4.0, d: 3.4, h: 2.75, col: lin('#9a5a44'), roof: ROOFC.pantile }),

  // workshop

  workshop: (l) => (l === 1 ? { w: 4.4, d: 3.2, h: 2.3, roof: THATCH, rh: 1.0 } : { w: l === 2 ? 5.4 : 7.0, d: 4.2, h: 2.75, col: lin('#7d6a52'), roof: ROOFC.tarred }),

  // boatshed

  boatshed: (l) => ({ w: 0, d: 0, h: 0, draw: (P) => {   // the slip shed; the open dock with its sheerlegs, boat and store; the great roof on its shop end
    const gable = (x, z0, z1, w, y0, y1, col) => { for (const sd of [-1, 1]) P.quad([x + sd * w, y0, z0], [x + sd * w, y0, z1], [x, y1, z1], [x, y1, z0], col); for (const z of [z0, z1]) P.tri([x - w, y0, z], [x + w, y0, z], [x, y1, z], mulc(col, 0.8)); };
    if (l === 1) { gable(0, -6.1, 3.3, 3.15, 2.95, 4.7, ROOFC.shingle); for (const sd of [-1, 1]) { P.box(sd * 1.95, -0.15, -0.9, 1.2, 0.3, 11.9, WOOD_L, { skip: '-y' }); for (const z of [-5.5, 2.7]) P.box(sd * 2.75, 1.2, z, 0.3, 3.6, 0.3, WOOD_D, { skip: '-y+y' }); } return; }
    P.box(0, -0.7, -3.55, 7.2, 1.4, 4.1, PAL.stone, { skip: '-y' }); for (const sd of [-1, 1]) P.box(sd * 2.9, -1.1, 4.05, 1.4, 2.2, 11.1, PAL.stone, { skip: '-y-z' }); P.box(0, -0.9, 8.9, 4.4, 1.8, 0.3, WOOD_D, { skip: '-y' });
    if (l === 2) { P.box(0, 0.5, 3.6, 2.2, 1.2, 6.0, lin('#d8b45a'), { skip: '-y' }); P.box(2.45, 1.15, -4.4, 2.0, 2.3, 2.1, PAL.stoneL, { skip: '-y+y' }); gable(2.45, -5.6, -3.2, 1.3, 2.3, 3.4, ROOFC.pantile); for (const sd of [-1, 1]) P.beam([sd * 3.05, 0, -0.85], [0, 7, 1.05], 0.24, WOOD); return; }
    P.box(0, 2.4, -4.05, 7.2, 4.9, 3.0, BOATSHED_RED, { skip: '-y+y' }); gable(0, -5.95, 9.6, 3.95, 4.9, 7.7, ROOFC.slate); for (const sd of [-1, 1]) for (const z of [3.1, 9.1]) P.box(sd * 3.4, 2.4, z, 0.3, 4.9, 0.3, WOOD_D, { skip: '-y+y' });
  } }),

  // docks

  docks: (l) => ({ w: 0, d: 0, h: 0, deck: [12, 26, 34][l - 1], draw: (P) => {   // legs, the stone root; the outer landing, its derrick and cargo
    for (let z = 7; z < [12, 26, 34][l - 1]; z += 7.5) P.quad([-1.1, -2.2, z], [1.1, -2.2, z], [1.1, 0, z], [-1.1, 0, z], WOOD_D);
    if (l > 1) P.box(0, -0.6, 1.95, 2.46, 1.24, 7.3, PAL.stone, { skip: '-y-z' }); if (l < 3) return;
    P.box(0, -0.12, 36.25, 9.1, 0.28, 4.5, WOOD_L, { skip: '-y' }); P.box(-3.4, 0.75, 35.0, 1.7, 1.5, 1.5, WOOD, { skip: '-y' }); P.box(-2.6, 2.6, 36.5, 0.24, 5.2, 0.24, WOOD_D, { skip: '-y+y' });
  } }),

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
