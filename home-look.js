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
  icehouse(K, f, lv) { frames(K, f.x, f.y, f.z, f.ry); return [icehouseShed, icehouseBank, icehouseStone][lv - 1](K, f); },
  netloft(K, f, lv) { frames(K, f.x, f.y, f.z, f.ry); return [netloftRack, netloftMending, netloftFull][lv - 1](K, f); },
};
export const BUILDING_IDS = Object.keys(B);

// ───────────── the ice house and the net loft: parts they share ─────────────
const ICE = lin('#d3ecf0'), ICE_D = lin('#8fc0d0'), SAWDUST = lin('#c99f60'), DRIFT = lin('#9d8c74'), DRIFT_D = lin('#6f6150'), DOOR_ICE = lin('#3f6f7a');
const TURF = lin('#6f8f3e'), TURF_D = lin('#4f6d2c'), EARTH = lin('#6b563e'), BARK = lin('#a8653a'), NETG = lin('#3f6d66'), NETD = lin('#4a4b3c'), CORK = lin('#d08a45'), TARRED = lin('#3b332e'), REDOX = lin('#a8452f');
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
const icenetThatch = (seed, o = {}) => ({ row: 0.5, cw: 0.25, thick: 0.15, lip: 0.085, hv: 0.12, jit: 0.24, seed, under: lin('#5a4a30'), verge: lin('#7d683c'), ridgeW: 0.36, ridgeCw: 0.3, ridgeJit: 0.18, hv: 0.12, ridge: (i) => icenetTone(lin('#8d7440'), seed, i, 9), col: (i, j) => mixc(icenetTone(mixc(THATCH, lin('#d0b06a'), 0.5 * hash(j, 3, seed)), seed, i, j, 0.2), PAL.moss, 0.45 * icenetStep(0.62, 0.85, Kit.vnoise(i * 0.35 + 9, j * 0.7, seed))), ...o });
const icenetShingle = (base, seed, o = {}) => ({ row: 0.46, cw: 0.6, thick: 0.05, lip: 0.035, jit: 0.12, seed, col: (i, j) => mixc(icenetTone(base, seed, i, j, 0.42), PAL.moss, hash(i, j, seed + 3) > 1 - (o.moss ?? 0.1) ? 0.45 : 0), ...o });

/** The colours of a coursed stone wall: three warm greys, damp and green at the foot. */
const icenetStone = (seed, o = {}) => { const T = o.tints ?? [lin('#aaa392'), lin('#bdae90'), lin('#8f918c')]; return (u, y) => { const q = hash(Math.round(u * 5), Math.round(y * 7), seed), c = mulc(T[Math.floor(q * 3) % 3], 0.8 + 0.34 * hash(Math.round(u * 9), Math.round(y * 5), seed + 2)); return mixc(c, PAL.weed, 0.42 * (1 - icenetStep(0.0, 0.9, y)) * (0.5 + 0.5 * q)); }; };
/** One coursed face in the z = 0 plane with openings ({ u0, u1, v0, v1, dp }) left out, and their stone reveals. */
function icenetStoneFace(P, W, y0, y1, ops, seed, o = {}) {
  const col = icenetStone(seed, o), ch = o.ch ?? 0.36, bw = o.bw ?? 0.72, part = (a, b, c, d) => { if (b - a < 0.05 || d - c < 0.05) return; P.push((a + b) / 2, 0, 0); Kit.blocksFace(P, b - a, c, d, (u, y) => col(u + (a + b) / 2, y), ch, bw, seed); P.pop(); };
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
  for (let i = 0; i < n; i++) { const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n, c = icenetTone(col, seed, i, 2, 0.35), fr = o.frost ? (x, y) => mixc(c, ICE, 0.6 * (1 - icenetStep(0.0, 0.55, y - o.frost - v0))) : c; P.box((a + b) / 2, (v0 + v1) / 2, t / 2, b - a - 0.012, v1 - v0, t + 0.012 * hash(i, seed), fr, { skip: o.back ? '-y' : '-y-z' }); }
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
  const w = P.W([x, y, z]); Kit.lampHalo(K, w[0], w[1], w[2], o.halo ?? 0.7, 0.55); if (o.r) Kit.lampSpill(K, w[0], w[2], o.r, o.s ?? 0.5, 1, o.floor ? f.y + 0.0 : null); K.Wl.at(f.x, f.y, f.z, f.ry);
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
const icenetFloat = (P, x, y, z, r, col) => P.lathe(x, y - r, z, [[0, 0], [r * 0.93, r * 0.52], [r * 0.93, r * 1.48], [0, r * 2]], 6, col);
function icenetBasket(P, x, z, r, h, seed, y = 0) { const c = lin('#b08a52'); P.lathe(x, y - 0.06, z, [[r * 0.78, 0], [r * 0.95, h * 0.4], [r, h], [r * 0.86, h + 0.02], [0, h - 0.08]], 8, (px, py) => mulc(c, 0.75 + 0.4 * hash(Math.floor(py / 0.09), Math.floor(px * 6), seed))); P.lathe(x, y + h - 0.1, z, [[r + 0.02, 0], [r + 0.035, 0.05], [r, 0.07]], 8, mulc(c, 0.7)); }

// ───────────── the ice house ─────────────
const icehouseIce = (seed) => (x, y, z) => mixc(ICE_D, ICE, Math.min(1, 0.25 + 1.1 * Kit.vnoise(x * 3.1 + seed, z * 3.1 + y * 2.7, seed)));
function icehouseBlockIce(P, x, y, z, w, h, d, seed, ry = 0) { P.box(x, y + h / 2, z, w, h, d, icehouseIce(seed), { ry }); P.box(x, y + h + 0.008, z, w * 0.86, 0.016, d * 0.86, mixc(ICE, [1, 1, 1], 0.5), { ry, skip: '-y' }); }
/** A hand sledge with blocks of ice bedded in sawdust; it stands on the ground at the plot's (x, z). */
function icehouseSledge(P, x, z, ry, y = -0.08) {
  P.push(x, y, z, ry);
  for (const s of [-0.36, 0.36]) { P.box(s, 0.08, 0, 0.07, 0.16, 1.5, DRIFT_D); P.beam([s, 0.1, 0.72], [s, 0.34, 1.0], 0.07, DRIFT_D); }
  for (let i = 0; i < 4; i++) P.box(0, 0.19, -0.6 + i * 0.4, 0.94, 0.06, 0.34, icenetTone(DRIFT, 7, i));
  P.lathe(0, 0.2, -0.02, [[0.62, 0], [0.5, 0.12], [0, 0.16]], 8, SAWDUST, { sx: 0.72, sz: 1.1 });
  icehouseBlockIce(P, -0.2, 0.26, -0.3, 0.4, 0.36, 0.5, 3, 0.08); icehouseBlockIce(P, 0.21, 0.26, -0.26, 0.36, 0.36, 0.5, 4, -0.05); icehouseBlockIce(P, 0.02, 0.26, 0.28, 0.46, 0.34, 0.44, 5, 0.2);
  icenetPole(P, [-0.36, 0.34, 1.0], [0, 0.12, 1.5], 0.018, 0.018, PAL.rope, 3); icenetPole(P, [0.36, 0.34, 1.0], [0, 0.12, 1.5], 0.018, 0.018, PAL.rope, 3); P.pop();
}
function icehouseTongs(P, x, y, z) { P.push(x, y, z); for (const s of [-1, 1]) { P.beam([s * 0.05, 0, 0], [s * 0.14, -0.3, 0], 0.03, PAL.iron); P.beam([s * 0.14, -0.3, 0], [-s * 0.03, -0.5, 0], 0.03, PAL.iron); } P.box(0, 0.0, 0, 0.16, 0.03, 0.03, PAL.iron); P.pop(); }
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
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) { const s = 0.05 * (hash(x, z, 3) - 0.5); icenetPole(P, [x + s, -0.4, z], [x - s, 2.3, z], 0.12, 0.095, icenetTone(DRIFT, seed, x, z), 7); }
  for (const z of [-hd, hd]) icenetPole(P, [-hw - 0.3, 2.24, z], [hw + 0.3, 2.28, z], 0.085, 0.075, icenetTone(DRIFT, seed, z, 4), 6);
  for (const x of [-hw, hw]) { icenetPole(P, [x, 2.33, -hd - 0.25], [x, 2.33, hd + 0.25], 0.07, 0.07, DRIFT_D, 5); icenetPole(P, [x, 2.3, 0], [x, 3.3, 0], 0.06, 0.05, DRIFT_D, 5); }
  // louvre boards on three sides, tilted to keep the sun out and let the air through
  for (let i = 0; i < 7; i++) {
    const y = 0.2 + i * 0.29; P.box(0.02 * (i % 2), y, -hd, 2 * hw + 0.1, 0.25, 0.035, icenetTone(DRIFT, seed, i, 1, 0.4), { rx: 0.22 });
    for (const s of [-1, 1]) P.box(s * hw, y, -0.02, 0.035, 0.25, 2 * hd - 0.05, icenetTone(DRIFT, seed, i, 2 + s, 0.4), { rz: s * 0.22 });
  }
  const reed = (x, y, z) => mulc(lin('#8f7a4c'), 0.75 + 0.45 * hash(Math.floor((x + z) * 7), 1, seed));   // reed gables
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const a = -1.35 + k * 0.45, b = a + 0.44, t = (z) => 2.3 + (1.4 - Math.abs(z)) * 0.72; P.quad([s * hw, 2.28, a], [s * hw, 2.28, b], [s * hw, t(b), b], [s * hw, t(a), a], reed); }
  icenetRoof(P, 2 * hw, 2 * hd, 2.28, 1.1, icenetThatch(seed, { oe: 0.45, ov: 0.42 }));
  for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const s of [-1, 1]) icenetPole(P, [x + s * 0.13, 3.34, s * 0.34], [x - s * 0.1, 3.86, -s * 0.12], 0.035, 0.025, DRIFT_D, 4);   // sticks pinning the ridge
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
  P.push(0, h(0, -0.8) - 0.2, -0.85); icenetBlock(P, 0, 0, 0.72, 0.72, 0, 0.45, seed + 40, { cap: 0.08, bw: 0.36, ch: 0.23 }); for (const x of [-0.26, 0.26]) for (const z of [-0.26, 0.26]) P.box(x, 0.75, z, 0.07, 0.5, 0.07, DRIFT_D);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { P.box(0, 0.62 + i * 0.13, s * 0.27, 0.5, 0.09, 0.03, DRIFT, { rx: s * 0.5, skip: '-x+x' }); P.box(s * 0.27, 0.62 + i * 0.13, 0, 0.03, 0.09, 0.5, DRIFT, { rz: -s * 0.5 }); }
  P.lathe(0, 0.97, 0, [[0.0, 0], [0.56, 0], [0.5, 0.06], [0, 0.42]], 4, (x, y) => mulc(ROOFC.shingle, 0.8 + 0.4 * hash(Math.floor(y * 9), Math.floor(x * 5), 2))); P.pop();
  // the meltwater drain: from under the wall, along a stone gutter to a sunk basin
  P.box(1.12, 0.12, zf + 0.02, 0.44, 0.4, 0.1, PAL.stoneL); P.box(1.12, 0.08, zf + 0.06, 0.24, 0.2, 0.08, lin('#1d2426'));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) P.box(1.12 + s * 0.2, -0.05, zf + 0.33 + i * 0.5, 0.14, 0.16, 0.47, icenetTone(PAL.stone, seed, i, s + 5)); waterQuad(K, 1.05, 1.19, zf + 0.05, zf + 2.05, -0.03, lin('#6fb0ba'));
  P.lathe(1.12, -0.3, zf + 2.4, [[0.46, 0], [0.48, 0.34], [0.36, 0.36], [0.34, 0.27], [0, 0.27]], 9, (x, y) => (y > f.y - 0.05 && y < f.y - 0.01 ? lin('#6fb0ba') : icenetTone(PAL.stone, seed, Math.round(x * 4), 1)));
  icenetFlags(P, -0.65, 0.65, zf + 0.35, zf + 2.3, -0.04, seed + 1);
  // ice coming in: a sledge of blocks, a heap of sawdust with its shovel, tongs on the wall
  icehouseSledge(P, -1.95, 2.85, 1.2); P.lathe(2.75, -0.15, 2.55, [[0.78, 0], [0.62, 0.28], [0.3, 0.52], [0, 0.6]], 8, (x, y, z) => mulc(SAWDUST, 0.8 + 0.35 * hash(Math.round(x * 4), Math.round(z * 4), 1)), { sz: 0.8 });
  icenetPole(P, [2.7, 0.25, 2.5], [3.0, 1.35, 2.25], 0.025, 0.025, DRIFT, 4); P.box(3.0, 1.36, 2.24, 0.22, 0.04, 0.05, DRIFT_D); icehouseTongs(P, -1.1, 1.75, zf + 0.06);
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
  for (const s of [-1, 1]) P.box(s * 2.18, hy + 0.0, z1 - 0.24, 0.36, 0.16, 0.62, PAL.stoneL);
  P.lathe(0, 5.32, z1 - 0.24, [[0.12, 0], [0.09, 0.1], [0.17, 0.24], [0.12, 0.4], [0, 0.46]], 7, PAL.stoneL);
  const slate = (sd, o) => icenetShingle(lin('#55616c'), sd, { row: 0.42, cw: 0.6, jit: 0.05, under: WOOD_D, ridge: (i) => icenetTone(lin('#6d7378'), sd, i, 2), ...o });
  P.push(0, 0, (z0 + z1) / 2, Math.PI / 2); icenetRoof(P, z1 - z0 - 0.94, 2 * x1, hy + 0.03, 2.0, slate(seed, { oe: 0.36, ov: 0.02 })); P.pop();
  // the cowl on the ridge
  P.push(0, 4.85, -0.3); P.box(0, 0.2, 0, 0.84, 0.5, 0.84, icenetTone(DRIFT_D, 1, 1)); for (const x of [-0.34, 0.34]) for (const z of [-0.34, 0.34]) P.box(x, 0.72, z, 0.09, 0.56, 0.09, DRIFT_D); P.box(0, 0.7, 0, 0.5, 0.5, 0.5, lin('#22201e'));
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { P.box(0, 0.52 + i * 0.13, s * 0.35, 0.62, 0.1, 0.025, DRIFT, { rx: s * 0.55, skip: '-x+x' + (s > 0 ? '-z' : '+z') }); P.box(s * 0.35, 0.52 + i * 0.13, 0, 0.025, 0.1, 0.62, DRIFT, { rz: -s * 0.55, skip: '-z+z' + (s > 0 ? '-x' : '+x') }); }
  P.push(0, 0, 0, Math.PI / 4); P.lathe(0, 0.98, 0, [[0, 0], [0.76, 0], [0.7, 0.07], [0, 0.62]], 4, (x, y) => icenetTone(lin('#55616c'), 4, Math.floor(y * 8), Math.floor(x * 4))); P.pop(); P.lathe(0, 1.56, 0, [[0.035, 0], [0.09, 0.12], [0.03, 0.24], [0, 0.42]], 6, PAL.brass); P.pop();
  // the porch: the outer doors stand open, the inner one is shut, so the cold stays in
  const pz = 3.05, pw = 1.2; for (const s of [-1, 1]) { icenetBlock(P, s * 0.99, (z1 + pz) / 2, 0.42, pz - z1, -0.6, 2.35, seed + 50 + s, { ...T, bw: 0.85, skip: 'bf' }); icenetBlock(P, s * 0.93, pz - 0.14, 0.58, 0.36, -0.6, 2.2, seed + 54 + s, { ...T, bw: 0.6, skip: 'b' }); }
  P.box(0, 2.3, pz - 0.12, 2.36, 0.27, 0.46, PAL.stoneL); const gt = (i) => 2.47 + (pw - Math.abs(i)) * 0.88;
  for (let i = 0; i < 6; i++) { const a = -pw + i * 0.4, b = a + 0.4; P.quad([a, 2.45, pz - 0.02], [b, 2.45, pz - 0.02], [b, gt(b), pz - 0.02], [a, gt(a), pz - 0.02], icenetTone(T.tints[i % 3], seed, i, 4)); }
  P.push(0, 2.95, pz); for (let k = 0; k < 3; k++) P.box(0, 0, 0.02, 0.46, 0.06, 0.07, PAL.stoneL, { rz: k * Math.PI / 3 }); P.lathe(0, 0, 0, [[0, 0]], 3, PAL.stoneL); P.pop();   // a carved ice star
  P.push(0, 0, (z1 + pz) / 2 + 0.1, Math.PI / 2); icenetRoof(P, pz - z1 + 0.05, 2 * pw, 2.42, 1.06, slate(seed + 2, { oe: 0.24, ov: 0.14 })); P.pop();
  icenetFlags(P, -0.8, 0.8, z1 - 0.05, pz + 0.05, 0.02, seed + 4); icenetFlags(P, -0.75, 0.75, pz + 0.1, pz + 1.5, -0.04, seed + 5);
  P.push(0, 0, z1 - 0.1); icenetDoor(P, -0.56, 0.56, 0.0, 2.08, DOOR_ICE, seed, { frost: f.y, t: 0.1 }); icenetFrame(P, { u0: -0.55, u1: 0.55, v0: 0, v1: 2.08 }, DRIFT_D, { t: 0.14 }); P.pop();
  for (const s of [-1, 1]) { P.push(s * 0.68, 0, pz + 0.04, s > 0 ? -Math.PI / 2 - 0.16 : Math.PI / 2 + 0.16); const u0 = s > 0 ? 0 : -0.64; icenetDoor(P, u0, u0 + 0.64, 0.02, 2.04, DOOR_ICE, seed + s, { t: 0.06, ring: s, back: true }); P.box(u0 + 0.32, 1.03, -0.05, 0.56, 1.9, 0.05, lin('#c9a860')); P.pop(); }   // cork on their inner side
  icenetLamp(K, f, 0, 2.02, 2.35, {});
  { const c = [0, 0, 0], a = mulc(PAL.glow, 0.5), b = mulc(PAL.glow, 0.42); K.Wl.tag = 1; K.Wl.gquad([-0.78, 0.07, z1 + 0.05], [0.78, 0.07, z1 + 0.05], [0.62, 0.07, pz], [-0.62, 0.07, pz], c, c, c, c, a, a, b, b); K.Wl.gquad([-0.62, 0.05, pz], [0.62, 0.05, pz], [1.0, 0.04, pz + 1.9], [-1.0, 0.04, pz + 1.9], c, c, c, c, b, b, c, c); }   // it falls out through the open doors
  // the packing bay on the lee side: a hatch in the wall, a chute, the bench with its trough of crushed ice
  const bx = 4.15, bz0 = -1.75, bz1 = 1.3;
  for (const z of [bz0 + 0.1, -0.2, bz1 - 0.1]) { P.box(bx - 0.08, 1.0, z, 0.17, 2.7, 0.17, DRIFT_D); P.box(bx - 0.08, 0.1, z, 0.34, 0.5, 0.34, PAL.stone); P.beam([bx - 0.08, 1.85, z], [bx - 0.6, 2.42, z], 0.09, DRIFT_D); P.beam([x1, 2.86, z], [bx + 0.05, 2.27, z], 0.12, DRIFT_D); }
  P.box(bx - 0.08, 2.3, (bz0 + bz1) / 2, 0.16, 0.16, bz1 - bz0 + 0.3, DRIFT_D); icenetSlope(P, [bx + 0.35, 2.24, bz1 + 0.25], [bx + 0.35, 2.24, bz0 - 0.25], [x1 - 0.02, 2.95, bz0 - 0.25], [x1 - 0.02, 2.95, bz1 + 0.25], slate(seed + 6));
  icenetFlags(P, x1 + 0.15, bx, bz0, bz1 + 0.1, 0.0, seed + 7);
  P.push((x1 + bx) / 2, 0, bz0, 0); icenetBoards(P, bx - x1, -0.2, (u) => 2.45 - u * 0.3, [], DRIFT, seed + 8, { foot: f.y }); P.pop(); P.box((x1 + bx) / 2 + 0.1, 1.5, bz0 + 0.17, 1.7, 0.05, 0.28, DRIFT_D); for (const [x, c] of [[2.7, 1], [3.05, 5], [3.7, 3]]) P.lathe(x, 1.52, bz0 + 0.17, [[0.09, 0], [0.11, 0.12], [0.07, 0.24], [0.08, 0.28], [0, 0.28]], 6, [lin('#8a5a3a'), lin('#5f7f86'), lin('#c9b48a')][c % 3]);
  P.push(x1, 0, -0.65, Math.PI / 2); P.box(0, 1.62, 0.03, 0.78, 0.74, 0.1, PAL.stoneL); icenetDoor(P, -0.29, 0.29, 1.32, 1.92, DOOR_ICE, seed + 9, { t: 0.1 }); P.pop(); P.box(x1 + 0.3, 1.22, -0.65, 0.62, 0.05, 0.5, DRIFT, { rz: -0.32 });
  const wx = x1 + 0.48, wz = -0.25, wl = 2.3; P.box(wx, 0.86, wz, 0.74, 0.08, wl, lin('#a8794c')); for (const z of [wz - wl / 2 + 0.15, wz + wl / 2 - 0.15]) for (const x of [-0.28, 0.28]) P.box(wx + x, 0.4, z, 0.09, 0.86, 0.09, DRIFT_D); P.box(wx, 0.28, wz, 0.6, 0.05, wl - 0.2, DRIFT_D);
  for (const s of [-1, 1]) { P.box(wx + s * 0.31, 0.97, wz - 0.36, 0.05, 0.16, 1.4, DRIFT_D); P.box(wx, 0.97, wz - 0.36 + s * 0.7, 0.66, 0.16, 0.05, DRIFT_D); }
  P.box(wx, 0.95, wz - 0.36, 0.58, 0.12, 1.34, icehouseIce(2)); for (let i = 0; i < 8; i++) P.box(wx - 0.2 + 0.4 * hash(i, 1, seed), 1.03, wz - 0.95 + 1.2 * hash(i, 2, seed), 0.15, 0.09, 0.15, icehouseIce(i), { skip: '-y', ry: i, rx: i * 0.7 });
  for (let i = 0; i < 4; i++) { P.push(wx + 0.05 * (i % 2), 1.08, wz - 0.75 + i * 0.27, Math.PI / 2 + 0.2 * (hash(i, seed) - 0.5)); const c = [lin('#7f9fb0'), lin('#c98a6a'), lin('#8fa58a')][i % 3]; P.beam([0, 0, -0.2], [0, 0.01, 0.15], 0.1, c, 0.06); P.quad([-0.08, 0.01, 0.27], [0.08, 0.01, 0.27], [0.03, 0.02, 0.14], [-0.03, 0.02, 0.14], mulc(c, 0.8)); P.pop(); }
  const FB = (x, y, z, r, i) => { P.push(x, y, z, r); Kit.prop.fishBox(P, i); P.pop(); }; FB(wx, 0.9, 0.62, 0.1, 8); FB(3.55, 0.0, -1.35, 0, 1); FB(3.57, 0.22, -1.34, 0.08, 2); FB(3.53, 0.44, -1.36, -0.05, 9); FB(3.56, 0.66, -1.34, 0.1, 5); FB(wx, 0.3, -0.7, 0.06, 4); FB(wx, 0.3, 0.1, -0.05, 3);
  P.box(3.6, 2.42, 1.0, 0.03, 0.3, 0.03, PAL.iron); P.box(3.6, 2.2, 1.0, 0.12, 0.24, 0.05, PAL.brass); P.lathe(3.6, 1.72, 1.0, [[0, 0], [0.2, 0.05], [0.22, 0.1], [0.18, 0.08], [0, 0.03]], 8, PAL.brass); for (const s of [-1, 1]) icenetPole(P, [3.6 + s * 0.2, 1.8, 1.0], [3.6, 2.09, 1.0], 0.008, 0.008, PAL.iron, 3);   // the hanging scale
  icenetLamp(K, f, 3.35, 2.0, -0.2, { r: 2.0, s: 0.6, floor: true });
  // the weather side: two buttresses, a drain, a turfed bank left from the old store behind
  for (const z of [-1.55, 0.95]) { const a = -x1, b = -x1 - 0.75, S = icenetStone(seed + 60), y = [-0.6, 0.6, 2.1]; P.push(0, 0, z); P.box((a + b) / 2, 0.0, 0, 0.75, 1.2, 0.56, S(1, 0.6)); P.quad([b, y[1], 0.28], [a, y[1], 0.28], [a, y[2], 0.28], [a - 0.2, y[2], 0.28], S(2, 1)); P.quad([a, y[1], -0.28], [b, y[1], -0.28], [a - 0.2, y[2], -0.28], [a, y[2], -0.28], S(3, 1)); for (let i = 0; i < 4; i++) { const t = i / 4, u = t + 0.25, X = (k) => b + (a - 0.2 - b) * k, Y = (k) => y[1] + (y[2] - y[1]) * k; P.quad([X(t), Y(t), -0.3], [X(t), Y(t), 0.3], [X(u), Y(u), 0.3], [X(u), Y(u), -0.3], icenetTone(PAL.stoneL, seed, i, 7)); } P.box(a - 0.08, y[2] + 0.04, 0, 0.34, 0.1, 0.66, PAL.stoneL); P.pop(); }
  P.box(-x1 - 0.2, 0.3, -0.3, 0.3, 0.12, 0.26, PAL.stoneL); P.box(-x1 - 0.3, 0.36, -0.3, 0.22, 0.05, 0.14, lin('#1d2426')); P.lathe(-x1 - 0.62, -0.2, -0.3, [[0.34, 0], [0.36, 0.32], [0.27, 0.34], [0.25, 0.25], [0, 0.25]], 9, (x, y) => (y > f.y + 0.03 && y < f.y + 0.07 ? lin('#6fb0ba') : icenetTone(PAL.stone, seed, Math.round(x * 4), 2)));
  for (const y of [1.7]) for (const z of [-0.3]) { P.push(-x1, 0, z, -Math.PI / 2); P.box(0, y, 0.03, 0.72, 0.62, 0.1, PAL.stoneL); P.box(0, y, 0.07, 0.44, 0.36, 0.05, lin('#1d2022')); for (let i = -1; i < 2; i++) P.box(i * 0.13, y, 0.1, 0.035, 0.38, 0.03, PAL.iron); P.pop(); }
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
  if (l === 1) { P.box(0, 0.9, -0.05, 3.4, 2.7, 2.6, DRIFT_D, { skip: '-y' }); icenetShellRoof(P, 3.45, 2.8, 2.36, 1.12, THATCH, lin('#8f7a4c'), 0.42, 0.4); P.box(-2.65, 0.25, 0.75, 0.7, 0.55, 0.95, ICE, { skip: '-y' }); return; }
  if (l === 2) { P.lathe(0, -0.4, -0.75, [[3.2, 0], [2.65, 1.2], [1.5, 2.4], [0, 2.95]], 8, TURF, { sz: 0.74 }); P.box(0, 1.2, 1.47, 2.8, 3.95, 0.45, st, { skip: '-y' }); P.box(0, 0.8, 1.46, 4.4, 2.6, 0.4, st, { skip: '-y' }); P.quad([-0.58, 0, 1.705], [0.58, 0, 1.705], [0.58, 2.05, 1.705], [-0.58, 2.05, 1.705], mulc(DOOR_ICE, 1.3)); return; }
  P.box(0, 1.2, -0.3, 4.1, 3.6, 3.5, st, { skip: '-y+y' }); P.push(0, 0, -0.3, Math.PI / 2); icenetShellRoof(P, 3.5, 4.1, 3.03, 2.05, sl, st, 0.32, 0.02); P.pop(); for (const z of [-1.86, 1.26]) P.box(0, 4.3, z, 1.7, 1.7, 0.4, st, { skip: '-y' });
  P.box(0, 0.9, 2.28, 2.3, 3.0, 1.4, st, { skip: '-y-z' }); P.quad([-0.6, 0, 2.99], [0.6, 0, 2.99], [0.6, 2.05, 2.99], [-0.6, 2.05, 2.99], DOOR_ICE); P.push(0, 0, 2.35, Math.PI / 2); icenetShellRoof(P, 1.55, 2.4, 2.42, 1.08, sl, st, 0.2, 0.12); P.pop(); P.box(0, 5.4, -0.3, 0.72, 1.2, 0.72, DRIFT_D, { skip: '-y' }); P.quad([4.45, 2.26, 1.5], [4.45, 2.26, -1.95], [2.08, 2.97, -1.95], [2.08, 2.97, 1.5], sl);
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
  const zz = Math.sin(a) * h * 0.86, yy = y - Math.cos(a) * h * 0.86; for (const u of [u0 + 0.12, u1 - 0.12]) icenetPole(P, [u, y - h + 0.03, 0.06], [u, yy, zz], 0.022, 0.022, DRIFT, 4);
}
/** Floats, a coil and a pail: the small gear that lies round nets. */
function netloftGear(P, x, z, seed, y = -0.08) { P.push(x, y, z, seed); Kit.prop.coil(P, seed); P.pop(); for (let i = 0; i < 4; i++) { const a = i * 1.7 + seed; icenetFloat(P, x + Math.cos(a) * 0.62, y + 0.12, z + Math.sin(a) * 0.5, 0.13, i % 2 ? CORK : [lin('#5f9a94'), lin('#c9583f')][i >> 1]); } }
/** Step 1, the net rack: crossed driftwood spars under a ridge of thatch, small nets hung to drain on both sides. */
function netloftRack(K, f) {
  const P = K.P, seed = 121;
  for (const x of [-2.25, 0, 2.25]) for (const s of [-1, 1]) icenetPole(P, [x + s * 0.05, -0.4, s * 1.32], [x + s * 0.05, 3.75, -s * 0.24], 0.1, 0.06, icenetTone(DRIFT, seed, x, s), 6);
  icenetPole(P, [-2.75, 3.1, 0], [2.75, 3.14, 0], 0.08, 0.065, DRIFT_D, 6); for (const s of [-1, 1]) { icenetPole(P, [-2.6, 2.05, s * 0.6], [2.6, 2.09, s * 0.6], 0.06, 0.05, DRIFT, 6); icenetPole(P, [-2.5, 0.62, s * 1.07], [2.5, 0.6, s * 1.07], 0.045, 0.045, DRIFT_D, 5); }
  icenetRoof(P, 4.9, 1.7, 2.32, 0.86, icenetThatch(seed, { oe: 0.34, ov: 0.12, row: 0.4 }));
  const hang = (x0, s, W, H, sag) => (u, v) => { const t = v / H, sw = Math.abs(Math.sin(u / W * Math.PI * 2)); return [x0 + u, 2.06 - v + sag * sw * t * 0.5, s * (0.68 + 0.42 * t + 0.05 * Math.sin(u * 5) * t)]; };
  icenetNet(P, hang(-2.15, 1, 2.05, 1.6, 0.2), 2.05, 1.6, BARK, { floats: 0.4, foot: true, mesh: 0.21, t: 0.028 }); icenetNet(P, hang(0.12, 1, 1.95, 1.25, 0.3), 1.95, 1.25, NETG, { floats: 0.45, foot: true, mesh: 0.18, t: 0.028 });
  icenetNet(P, hang(-2.1, -1, 4.2, 1.5, 0.25), 4.2, 1.5, NETD, { foot: true, mesh: 0.24, t: 0.028 }); icenetRoll(P, -2.2, 2.1, 2.12, -0.62, 0.12, NETD, seed); icenetRoll(P, -2.2, -0.1, 2.13, 0.62, 0.11, BARK, seed + 1); icenetRoll(P, 0.05, 2.15, 2.12, 0.62, 0.1, NETG, seed + 2);
  // shingle to drain into, and a duckboard along the front
  for (let i = 0; i < 18; i++) { const x = -2.4 + 4.8 * hash(i, 1, seed), z = -1.1 + 2.1 * hash(i, 2, seed), r = 0.13 + 0.14 * hash(i, 3, seed); P.lathe(x, -0.14, z, [[r, 0], [r * 0.75, r * 0.55], [0, r * 0.7]], 5, icenetTone(PAL.stone, seed, i, 4, 0.5)); }
  for (const z of [1.5, 1.95]) P.box(0, -0.06, z, 3.4, 0.1, 0.09, DRIFT_D); for (let i = 0; i < 11; i++) P.box(-1.6 + i * 0.32, 0.01, 1.72, 0.26, 0.05, 0.72, icenetTone(DRIFT, seed, i, 6), { skip: '-y' });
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
  P.push(0, 0, z1); K.G.push(0, 0, z1); icenetStoneFace(P, 2 * x1, -0.5, y1, qs, seed); for (const q of qs.slice(1)) icenetWindow(K, q, DRIFT_D, { dp: 0.16 }); P.pop(); K.G.pop();
  P.push(0, 0, z1 - 0.22); icenetDoor(P, -0.55, 0.55, 0.02, 2.06, SH, seed); P.pop(); P.push(0, 0, z1); icenetFrame(P, qs[0], DRIFT_D, { t: 0.13 }); P.pop(); P.box(0, -0.02, z1 + 0.16, 1.5, 0.16, 0.6, PAL.stoneL);
  P.push(0, 0, z0, Math.PI); icenetStoneFace(P, 2 * x1, -0.5, y1, [], seed + 1); P.pop(); for (const s of [-1, 1]) { P.push(s * x1, 0, (z0 + z1) / 2, s * Math.PI / 2); icenetStoneFace(P, z1 - z0, -0.5, y1, [], seed + 2 + s); P.pop(); }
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
  pushAll(K, -x1, 0, zc, -Math.PI / 2); icenetBoards(P, 2 * a, yb, G, [lw], BD, seed + 4, { peak: true }); icenetWindow(K, lw, DRIFT_D); popAll(K);
  pushAll(K, x1, 0, zc, Math.PI / 2); icenetBoards(P, 2 * a, yb, G, [ld], BD, seed + 5, { peak: true }); P.push(0, 0, -0.1); icenetDoor(P, ld.u0, ld.u1, ld.v0, ld.v1, SH, seed + 6); P.pop(); icenetFrame(P, ld, WOOD_D); const pk = { u0: -0.28, u1: 0.28, v0: 5.05, v1: 5.6 }; P.box(0, 5.32, 0.02, 0.66, 0.66, 0.08, WOOD_D); K.G.push(0, 0, 0.12); icenetWindow(K, pk, DRIFT_D); K.G.pop(); popAll(K);
  const bo = [{ u0: -1.7, u1: -0.5, v0: 3.4, v1: 4.4 }, { u0: 0.7, u1: 1.6, v0: 3.45, v1: 4.35 }]; pushAll(K, 0, 0, z0, Math.PI); icenetBoards(P, 2 * x1, yb, ye, bo, BD, seed + 7); netloftRoom(K, -1.8, -0.4, 3.1, 4.55, 0.7); icenetFrame(P, bo[0], WOOD_D, { sill: true }); netloftFlap(P, -1.73, -0.47, 4.47, 1.02, SH, seed + 8, 0.95); icenetWindow(K, bo[1], DRIFT_D); popAll(K);
  for (const sx of [-1, 1]) for (const z of [z0, zj]) P.box(sx * x1, (yb + ye) / 2, z, 0.17, ye - yb, 0.17, WOOD_D);
  P.push(0, 0, zc); icenetRoof(P, 2 * x1, 2 * a, ye - 0.02, rh, icenetShingle(lin('#7d6a55'), seed, { row: 0.5, cw: 0.62, oe: 0.42, ov: 0.36, moss: 0.12 })); P.pop();
  const st = netloftStair(P, x1 + 0.06, x1 + 1.16, z1 + 0.35, -0.72, -1.95, yb + 0.04, lin('#a5865f'), seed);
  // drying poles: two tall masts and spars from the gable, long nets hung over them well above your head
  for (const z of [-1.35, 1.35]) { icenetPole(P, [-4.05, -0.5, z], [-4.05, 4.55, z], 0.1, 0.07, DRIFT, 6); icenetPole(P, [-4.45, 4.3, z], [-x1 + 0.1, 4.42, z], 0.06, 0.055, DRIFT, 5); P.beam([-4.05, 3.7, z], [-3.6, 4.32, z], 0.07, DRIFT_D); }
  for (const x of [-3.95, -3.3]) icenetPole(P, [x, 4.42, -1.85], [x, 4.42, 1.85], 0.05, 0.05, DRIFT, 5);
  const side = (x, z, W, H) => (u, v) => [x + 0.07 * Math.sin(u * 3 + v), 4.4 - v + 0.18 * Math.abs(Math.sin(u / W * Math.PI * 1.5)) * v / H, z + u]; icenetNet(P, side(-3.98, -1.6, 3.2, 1.9), 3.2, 1.9, NETG, { floats: 0.45, foot: true, mesh: 0.27, seg: 1, t: 0.03 }); icenetNet(P, side(-3.28, -1.5, 2.2, 1.5), 2.2, 1.5, BARK, { foot: true, mesh: 0.25, t: 0.028 });
  P.push(-3.95, 4.46, 0, Math.PI / 2); icenetRoll(P, -1.6, 1.6, 0, 0, 0.11, NETG, seed); P.pop();
  P.push(-1.95, -0.08, 2.75, 0.3); Kit.prop.netHeap(P, 4); P.pop(); icenetBasket(P, 1.75, 2.15, 0.34, 0.45, seed, -0.08); for (let i = 0; i < 4; i++) icenetFloat(P, 1.62 + (i % 2) * 0.24, 0.42, 2.05 + (i >> 1) * 0.2, 0.12, [CORK, lin('#5f9a94'), lin('#c9583f'), CORK][i]); P.push(3.35, -0.08, -1.35); Kit.prop.barrel(P, 4); P.pop();
  icenetFlags(P, -0.65, 0.65, z1 + 0.55, z1 + 2.4, -0.04, seed + 1);
  icenetLamp(K, f, 0.95, 2.02, zj - 0.12, { r: 3.0, s: 0.5 }); icenetPole(P, [x1, yb + 2.7, -1.05], [x1 + 0.32, yb + 2.7, -1.05], 0.02, 0.02, PAL.iron, 4); icenetLamp(K, f, x1 + 0.3, yb + 2.3, -1.05, {});
  return { boxes: [{ x: 0, z: (z0 + z1) / 2, hw: x1 + 0.03, hd: (z1 - z0) / 2 + 0.05 }, ...st.boxes], obstacles: [[-4.05, -1.35, 0.12], [-4.05, 1.35, 0.12], [-1.95, 2.75, 0.5], [1.75, 2.15, 0.32]], walk: st.walk, spots: { door: [0, 0, 3.0], rack: [-3.4, 0, 0.6] }, top: f.y + 7.5 };
}
/** Step 3, the full net loft: tarred and tall with its gable to the landing, a hoist beam and tackle over the front, and a clear open floor you can walk in on with a whole net spread out. */
function netloftFull(K, f) {
  const P = K.P, seed = 127, x1 = 2.95, z0 = -2.35, z1 = 2.2, y1 = 2.85, ye = 5.35, rh = 2.75, BD = TARRED, DR = REDOX, TR = lin('#b39a78'), G = netloftGable(x1, ye, rh), inside = lin('#8a6c4a');
  const big = { u0: -1.45, u1: 1.45, v0: 0, v1: 2.5 }, loft = { u0: -0.8, u1: 0.8, v0: 3.15, v1: 5.05 }, wl = { u0: -2.45, u1: -1.75, v0: 3.6, v1: 4.6 }, wr = { u0: 1.75, u1: 2.45, v0: 3.6, v1: 4.6 }, eye = { u0: -0.36, u1: 0.36, v0: 5.75, v1: 6.4 };
  // stone footing and floor
  for (const s of [-1, 1]) P.box(s * x1, -0.15, (z0 + z1) / 2, 0.36, 0.7, z1 - z0 + 0.36, icenetTone(PAL.stone, seed, s)); P.box(0, -0.15, z0, 2 * x1, 0.7, 0.36, PAL.stone); for (const s of [-1, 1]) P.box(s * 2.25, -0.15, z1, 1.5, 0.7, 0.36, icenetTone(PAL.stone, seed, s, 1));
  for (let i = 0; i < 11; i++) P.box(-x1 + 2 * x1 * (i + 0.5) / 11, -0.02, (z0 + z1) / 2 + 0.06, 2 * x1 / 11 - 0.015, 0.1, z1 - z0 + 0.25, icenetTone(lin('#b39468'), seed, i, 9, 0.22), { skip: '-y' });
  P.box(0, -0.12, z1 + 0.62, 3.1, 0.2, 0.85, PAL.stoneL);
  // the front gable
  pushAll(K, 0, 0, z1); icenetBoards(P, 2 * x1, 0.18, G, [big, loft, wl, wr, eye], BD, seed, { peak: true, inside, vary: 0.5, foot: f.y }); icenetFrame(P, big, TR, { t: 0.14 }); icenetFrame(P, loft, TR, { t: 0.12, sill: true }); for (const q of [wl, wr, eye]) icenetWindow(K, q, TR); netloftRoom(K, loft.u0 - 0.15, loft.u1 + 0.15, 3.0, 5.1, 1.3); icenetPole(P, [-1, 4.85, -0.7], [1, 4.8, -0.7], 0.05, 0.05, DRIFT_D, 5); icenetNet(P, (u, v) => [-0.85 + u, 4.8 - v, -0.7 + 0.1 * Math.sin(u * 4)], 0.95, 1.2, BARK, { mesh: 0.24, seg: 1.5, head: false }); for (let i = 0; i < 3; i++) icenetFloat(P, 0.38 + 0.13 * (i % 2), 4.55 - i * 0.25, -0.7, 0.12, [CORK, lin('#5f9a94'), lin('#c9583f')][i]); popAll(K);
  // ground doors folded back on the wall, loft doors beside their opening
  for (const s of [-1, 1]) { P.push(s * 2.2, 0, z1 + 0.07); icenetDoor(P, -0.68, 0.68, 0.06, 2.5, DR, seed + s, { ring: s, t: 0.07 }); P.beam([-0.6 * s, 0.5, 0.11], [0.6 * s, 2.0, 0.11], 0.12, mulc(DR, 0.75), 0.03); P.pop(); P.push(s * 0.88, 0, z1 + 0.08, -s * 0.95); const u0 = s > 0 ? 0 : -0.76; icenetDoor(P, u0, u0 + 0.76, 3.17, 5.03, DR, seed + 3 + s, { ring: s, t: 0.06, back: true }); P.pop(); }
  // sides, back
  const zc = (z0 + z1) / 2, a = (z1 - z0) / 2, sw = [{ u0: -1.5, u1: -0.7, v0: 3.6, v1: 4.6 }, { u0: 0.7, u1: 1.5, v0: 3.6, v1: 4.6 }], ld = { u0: 1.25, u1: 2.05, v0: y1 + 0.14, v1: 4.9 }, rw = [{ u0: -1.6, u1: -0.8, v0: 3.6, v1: 4.6 }, ld];
  pushAll(K, -x1, 0, zc, -Math.PI / 2); icenetBoards(P, 2 * a, 0.18, ye, sw, BD, seed + 4, { inside, vary: 0.5 }); for (const q of sw) icenetWindow(K, q, TR); popAll(K);
  pushAll(K, x1, 0, zc, Math.PI / 2); icenetBoards(P, 2 * a, 0.18, ye, rw, BD, seed + 5, { inside, vary: 0.5, foot: f.y }); icenetWindow(K, rw[0], TR); P.push(0, 0, -0.1); icenetDoor(P, ld.u0, ld.u1, ld.v0, ld.v1, DR, seed + 6); P.pop(); icenetFrame(P, ld, TR); popAll(K);
  const bg = { u0: -1.0, u1: 1.0, v0: 3.5, v1: 4.7 }, bl = { u0: -0.45, u1: 0.45, v0: 1.1, v1: 1.95 }; pushAll(K, 0, 0, z0, Math.PI); icenetBoards(P, 2 * x1, 0.18, G, [bg, bl], BD, seed + 7, { peak: true, inside, vary: 0.5, foot: f.y }); netloftRoom(K, -1.1, 1.1, 3.2, 4.8, 0.9); icenetFrame(P, bg, TR, { sill: true }); netloftFlap(P, -1.03, 1.03, 4.78, 1.22, DR, seed + 8, 1.0); icenetWindow(K, bl, TR); popAll(K);
  for (const sx of [-1, 1]) for (const z of [z0, z1]) P.box(sx * x1, ye / 2, z, 0.18, ye, 0.18, WOOD_D); P.box(0, y1 + 0.02, z1 + 0.03, 2 * x1 + 0.1, 0.14, 0.12, TR);
  P.push(0, 0, zc, Math.PI / 2); const top = icenetRoof(P, 2 * a, 2 * x1, ye - 0.02, rh, { ...icenetShingle(lin('#b0573a'), seed, { row: 0.56, cw: 0.7, thick: 0.07, lip: 0.06, jit: 0.03, moss: 0.07 }), oe: 0.42, ov: 0.45, verge: TR, ridge: (i) => icenetTone(lin('#9a4a32'), seed, i, 2) }); P.pop();
  // the ground room: beams overhead, the net spread on the boards with its tear, a bench under the wall, nets and lines hung up
  for (const s of [0]) P.quad([-x1, y1 - 0.1, z0 + s], [-x1, y1 - 0.1, z1], [x1, y1 - 0.1, z1], [x1, y1 - 0.1, z0], inside); for (const z of [-1.5, -0.1, 1.3]) P.box(0, y1 - 0.2, z, 2 * x1, 0.2, 0.18, WOOD_D);
  const tear = (u, v) => Math.hypot((u - 2.3) / 0.42, (v - 1.75) / 0.3) < 1; icenetNet(P, (u, v) => [-2.0 + u + 0.05 * Math.sin(v * 3), 0.045 + 0.012 * Math.sin(u * 4 + v * 3), -1.75 + v + 0.06 * Math.sin(u * 2.4)], 3.7, 3.0, lin('#3a5f5a'), { mesh: 0.3, floats: 0.6, foot: true, seg: 0.75, t: 0.03, gap: tear });
  for (let i = 0; i < 7; i++) { const t = i / 7 * 6.283; icenetPole(P, [0.3 + Math.cos(t) * 0.42, 0.05, 0.0 + Math.sin(t) * 0.3], [0.3 + Math.cos(t + 1) * 0.42, 0.05, Math.sin(t + 1) * 0.3], 0.018, 0.018, lin('#e07a3a'), 3); }   // the torn edge marked with bright twine
  P.box(2.6, 0.72, -0.5, 0.52, 0.08, 2.9, lin('#a8794c')); for (const z of [-1.8, -0.5, 0.8]) P.box(2.6, 0.36, z, 0.4, 0.68, 0.09, WOOD_D); for (const [z, c, r] of [[-1.5, CORK, 0.13], [-1.2, lin('#c9583f'), 0.12], [0.55, lin('#5f9a94'), 0.12]]) icenetFloat(P, 2.62, 0.76 + r, z, r, c); P.lathe(2.6, 0.76, -0.3, [[0.17, 0], [0.22, 0.06], [0.17, 0.12], [0.12, 0.06], [0.17, 0]], 7, PAL.rope);
  const wall = (z, W, H, k) => (u, v) => [-x1 + 0.2 + 0.1 * Math.abs(Math.sin(u * 2.2)) * (1 - v / H * 0.4), 2.45 - v + k * Math.abs(Math.sin(u * 1.6)) * v / H, z + u]; icenetNet(P, wall(-2.0, 1.9, 1.7, 0.2), 1.9, 1.7, BARK, { mesh: 0.26, seg: 0.9, foot: true }); icenetNet(P, wall(0.15, 1.6, 1.5, 0.3), 1.6, 1.5, NETG, { mesh: 0.26, seg: 0.9, floats: 0.4 }); P.push(-x1 + 0.2, 2.47, 0, Math.PI / 2); icenetPole(P, [-1.95, 0, 0], [2.1, 0, 0], 0.045, 0.045, DRIFT, 5); P.pop();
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
  icenetSlope(P, [lx - 0.28, 2.18, z0 - 0.15], [lx - 0.28, 2.18, 1.75], [-x1, 2.84, 1.75], [-x1, 2.84, z0 - 0.15], icenetShingle(lin('#b0573a'), seed + 2, { row: 0.46, cw: 0.55, thick: 0.06, lip: 0.05, jit: 0.03, verge: TR }));
  for (let i = 0; i < 5; i++) icenetPole(P, [lx + 0.2 + (i % 3) * 0.2, 1.05 + 0.13 * (i >> 1), z0 + 0.25 + 0.1 * i], [lx + 0.2 + (i % 3) * 0.2, 1.05 + 0.13 * (i >> 1), 1.42 - 0.12 * i], 0.05, 0.035, icenetTone(DRIFT, seed, i, 7), 5); for (let i = 0; i < 4; i++) icenetFloat(P, lx - 0.12, 0.72, -1.7 + i * 0.75, 0.15, [CORK, lin('#5f9a94'), lin('#c9583f'), lin('#e8dcc0')][i]);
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
  if (l === 1) { for (const [s, c] of [[1, BARK], [-1, NETD]]) icenetShellNet(P, (u, v) => [-2.1 + 4.2 * u, 2.1 - 1.6 * v, s * (0.62 + 0.4 * v)], 5, c, 0.04); icenetShellRoof(P, 4.9, 1.7, 2.45, 0.88, THATCH, DRIFT_D, 0.32, 0.12); return; }
  if (l === 2) {
    P.box(0, 0.7, -0.1, 5.05, 3.6, 3.55, lin('#a39a86'), { skip: '-y+y' }); P.quad([-0.55, 0, 1.685], [0.55, 0, 1.685], [0.55, 2.1, 1.685], [-0.55, 2.1, 1.685], lin('#3f7f86')); P.box(0, 3.7, 0.15, 5.05, 2.1, 4.05, lin('#8d7658'), { skip: '+y' }); P.push(0, 0, 0.15); icenetShellRoof(P, 5.1, 4.2, 4.77, 1.76, lin('#7d6a55'), lin('#8d7658'), 0.4, 0.42); P.pop();
    P.quad([-2.3, 3.98, 3.2], [2.3, 3.98, 3.2], [2.3, 4.5, 2.3], [-2.3, 4.5, 2.3], lin('#3f7f86')); steps(3.21, 2.1, -0.72, 2.75); icenetShellNet(P, (u, v) => [-3.98, 4.4 - 1.9 * v, -1.6 + 3.2 * u], 4, NETG); for (const z of [-1.35, 1.35]) P.box(-4.05, 2.1, z, 0.13, 4.8, 0.13, DRIFT, { skip: '-y+y' }); return;
  }
  P.box(0, 2.5, -0.07, 5.75, 5.7, 4.35, TARRED, { skip: '-y+y' }); P.push(0, 0, -0.07, Math.PI / 2); icenetShellRoof(P, 4.4, 5.9, 5.36, 2.78, lin('#b0573a'), TARRED, 0.4, 0.5); P.pop();
  for (const [a, b, y0, y, c] of [[-1.45, 1.45, 0, 2.5, lin('#8a6c4a')], [-2.8, -1.45, 0, 2.5, REDOX], [1.45, 2.8, 0, 2.5, REDOX], [-0.8, 0.8, 3.1, 5.0, lin('#6b4a33')]]) P.quad([a, y0, 2.115], [b, y0, 2.115], [b, y, 2.115], [a, y, 2.115], c);   // its doors, seen from the water
  P.box(0, 6.72, 3.3, 0.24, 0.28, 2.3, WOOD_D, { skip: '-z' }); P.lathe(0, 3.2, 4.25, [[0, 0], [0.5, 0.5], [0, 1.4]], 5, NETD); steps(3.56, 2.35, -0.55, 2.95);
  P.box(-3.5, 0.9, -0.4, 1.05, 2.5, 3.6, mulc(TARRED, 1.35), { skip: '-y+x' }); P.quad([-4.4, 2.2, -2.5], [-4.4, 2.2, 1.75], [-2.9, 2.88, 1.75], [-2.9, 2.88, -2.5], lin('#b0573a'));
}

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
  if (sz.draw) sz.draw(P);   // a shape a box and a roof can't say
  P.at(0, 0, 0, 0);
}
const SHELL = {
  house: (l) => [{ w: 4.4, d: 3.6, h: 2.75, col: lin('#8a6a4a'), roof: THATCH }, { w: 6.0, d: 4.6, h: 2.75, col: lin('#e6d6b0'), roof: ROOFC.shingle }, { w: 7.4, d: 5.0, h: 2.75, col: lin('#dfe6e0'), roof: ROOFC.slate }][l - 1],

  // smokehouse

  smokehouse: (l) => (l === 1 ? { w: 3.6, d: 3.0, h: 1.9, roof: THATCH, rh: 0.9 } : { w: 4.0, d: 3.4, h: 2.75, col: lin('#9a5a44'), roof: ROOFC.pantile }),

  // workshop

  workshop: (l) => (l === 1 ? { w: 4.4, d: 3.2, h: 2.3, roof: THATCH, rh: 1.0 } : { w: l === 2 ? 5.4 : 7.0, d: 4.2, h: 2.75, col: lin('#7d6a52'), roof: ROOFC.tarred }),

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

  icehouse: (l) => ({ w: 0, d: 0, h: 0, draw: (P) => icehouseShell(P, l) }),

  // netloft

  netloft: (l) => ({ w: 0, d: 0, h: 0, draw: (P) => netloftShell(P, l) }),
};
