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
  aquarium(K, f, lv) {   // tide-fed pools at the shore; local +z faces the sea, the footpath comes to the landward side
    const seed = 71, P = K.P, boxes = [], obstacles = [], walk = [], wy = -0.2; frames(K, f.x, f.y, f.z, f.ry);
    const slope = (x, z) => -0.55 - (z + 0.9) * 0.1;   // the pool bed: always above the beach under it, deeper towards the sea
    const bench = (x, z, len, k, ry = 0) => { prop(K, 'bench', x, z, ry, f, len, k); boxes.push({ x, z: z - (ry ? -0.03 : 0.03), hw: len / 2, hd: 0.2 }); };
    if (lv === 1) {   // one pool walled with beach boulders, and a thatched shade on driftwood posts
      const pts = [[-1.3, 3.1], [1.3, 3.1], [2.5, 2.1], [2.6, 0.2], [1.6, -0.9], [-1.6, -0.9], [-2.6, 0.2], [-2.5, 2.1]];
      aqPool(K, f, pts, { floor: slope, wy, seed, rough: true, bed: lin('#d6c597') });
      for (let i = 0; i < 5; i++) aqRock(P, [-1.7, 1.5, -0.4, 1.9, 0.7][i], slope(0, 0.4 + i * 0.5) - 0.08, [0.5, 0.3, 2.4, 1.9, 1.5][i], 0.26 + 0.2 * hash(i, seed), seed + i, wy);
      for (let i = 0; i < 7; i++) { const x = -1.3 + i * 0.42, z = 0.3 + 1.9 * hash(i, seed, 3); aqFish(P, x, slope(x, z) + 0.13, z, 1.2 + i * 0.9, 0.36 + 0.1 * hash(i, 4), i % 3); }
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
    for (let i = 0; i < 9; i++) aqFish(P, -3.6 + (i * 0.71) % 2.3, wy - 0.13 - 0.05 * (i % 3), 0.0 + (i * 0.37) % 2.7, i * 1.3, 0.3 + 0.14 * hash(i, 7), i % 5);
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
      for (const z of [4.4, 6.9, 9.4, 12.0]) { const g = cpG(K, f, 3.06, z); P.box(3.06, (g - 0.3 + 0.62) / 2, z, 0.13, 0.92 - g, 0.13, WOOD_D); obstacles.push([3.06, z, 0.09]); if (z < 12) { const m = [3.06, 0.3, z + 1.25]; P.beam([3.06, 0.52, z], m, 0.045, PAL.rope); P.beam(m, [3.06, 0.52, z + 2.5], 0.045, PAL.rope); } }
      P.push(2.62, -0.36, 11.3); Kit.prop.coil(P, seed); P.pop(); gdLampPost(K, 3.06, 12.0, -0.1, 1.45); gdSpill(K, f, 2.5, 11.4, 1.9, 0.5, -0.36); cpRing(P, 1.7, 0.42, 7.4, Math.PI / 2);
    }
    return { boxes, obstacles, walk, spots: { pen: [0, 0, 0], gate: [0, 0, 3.5], tidal: [-0.9, -f.y, 8.6], door: [0, 0, 3.5] }, top: f.y + (lv === 3 ? 4.2 : 2.6) };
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

  smokehouse: (l) => (l === 1 ? { w: 3.6, d: 3.0, h: 1.9, roof: THATCH, rh: 0.9 } : { w: 4.0, d: 3.4, h: 2.75, col: lin('#9a5a44'), roof: ROOFC.pantile }),

  // workshop

  workshop: (l) => (l === 1 ? { w: 4.4, d: 3.2, h: 2.3, roof: THATCH, rh: 1.0 } : { w: l === 2 ? 5.4 : 7.0, d: 4.2, h: 2.75, col: lin('#7d6a52'), roof: ROOFC.tarred }),

  // boatshed

  boatshed: (l) => ({ w: 6.4, d: 11, h: l === 3 ? 5.2 : 3.4, roof: l === 3 ? ROOFC.slate : ROOFC.tarred, rh: l === 3 ? 2.0 : 1.5, col: WOOD_D }),

  // docks

  docks: (l) => ({ w: 0, d: 0, h: 0, deck: [12, 26, 34][l - 1] }),

  // garden

  garden: (l) => ({ h: 0, more: (P) => gdFar(P, l) }),

  // aquarium

  aquarium: (l) => ({ h: 0, more: (P) => aqFar(P, l) }),

  // carepen

  carepen: (l) => ({ h: 0, more: (P) => cpFar(P, l) }),

  // trophy

  trophy: (l) => [{ w: 3.0, d: 0.4, h: 2.4, oz: -0.3, col: WOOD }, { w: 5.0, d: 1.6, h: 2.8, col: WOOD, roof: ROOFC.slate }, { w: 7.0, d: 3.6, h: 3.0, col: lin('#d8d0bc'), roof: ROOFC.slate }][l - 1],

  // lookout

  lookout: (l) => ({ w: 3.4, d: 3.4, h: l === 3 ? 9.0 : 6.0, col: WOOD_D, roof: l >= 2 ? ROOFC.shingle : null, hip: true, rh: 1.2 }),

  // icehouse

  icehouse: (l) => [{ w: 3.2, d: 2.8, h: 2.75, col: lin('#6f6150'), roof: THATCH }, { w: 4.6, d: 4.0, h: 1.8, col: lin('#5d7a34') }, { w: 4.0, d: 3.6, h: 2.75, col: lin('#b3ad9e'), roof: ROOFC.slateD }][l - 1],

  // netloft

  netloft: (l) => (l === 1 ? { w: 4.4, d: 1.6, h: 2.2, roof: THATCH, rh: 0.6, col: NETC } : { w: 5.4, d: 4.0, h: 5.0, col: lin('#5f574c'), roof: ROOFC.tarred }),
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
function gdGem(P, x, y, z, r, col) { const T = [x, y + r, z], B = [x, y - r, z], q = [[x + r, y, z], [x, y, z + r], [x - r, y, z], [x, y, z - r]]; for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4]; P.tri(b, a, T, mulc(col, 1.1)); P.tri(a, b, B, mulc(col, 0.8)); } }
/** A small hanging lantern (0.3 m): cage, cap and four lit panes. */
function gdLamp(K, x, y, z, s = 1) {
  const P = K.P, G = K.G, r = 0.1 * s, h = 0.24 * s, off = [0.42, 0.4, 0.32], lit = [1.0, 0.82, 0.5]; G.tag = 1;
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
  for (const sd of [-1, 1]) { gdLimb(P, [sd * 0.12, 1.24 + sd * 0.01, 0], [sd * 0.56, 1.27 + sd * 0.03, 0.02], 0.11, 0.13, mulc(coat, 0.9)); for (let k = 0; k < 3; k++) P.beam([sd * 0.54, 1.27 + sd * 0.03, 0], [sd * 0.74, 1.17 + k * 0.08, (k - 1) * 0.08], 0.03, straw); }
  gdBlob(P, 0, 1.5, 0, 0.15, 1.1, seed, [mulc(PAL.rope, 0.8), PAL.rope], 4, 6);
  P.lathe(0, 1.58, 0, [[0.36, 0], [0.15, 0.05], [0.12, 0.2], [0, 0.23]], 8, straw); P.lathe(0, 1.63, 0, [[0.155, 0], [0.145, 0.05]], 8, lin('#a33a2c'));
  P.pop();
}
function gdWigwam(K, x, z, seed) {   // canes tied at the top with beans climbing them
  const P = K.P; P.push(x, 0, z);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, b = [Math.sin(a) * 0.5, -0.1, Math.cos(a) * 0.5], t = [-Math.sin(a) * 0.09, 2.15, -Math.cos(a) * 0.09], at = (q) => b.map((v, i) => v + (t[i] - v) * q); P.beam(b, t, 0.035, WOOD_L); for (let q = 0; q < 3; q++) { const [px, py, pz] = at(0.16 + q * 0.23 + 0.07 * hash(k, q, seed)); gdBlob(P, px, py, pz, 0.17 - q * 0.02, 0.8, seed + k * 3 + q, [lin('#3a6e30'), lin('#7fb050')], 3, 5); if ((k + q) % 2) gdGem(P, px * 1.18, py - 0.06, pz * 1.18, 0.045, lin('#d0462e')); } }
  P.lathe(0, 1.98, 0, [[0.07, 0], [0.07, 0.08]], 6, PAL.rope); P.pop();
}
function gdSpade(P, x, z, ry) { P.push(x, 0, z, ry, 0.12); P.box(0, 0.02, 0, 0.18, 0.28, 0.03, PAL.iron); P.box(0, 0.6, 0, 0.04, 0.95, 0.04, WOOD_L); P.box(0, 1.08, 0, 0.18, 0.045, 0.045, WOOD_D); P.pop(); }
function gdCan(P, x, z, ry) { const c = lin('#6f8a86'); P.push(x, 0, z, ry); P.lathe(0, -0.08, 0, [[0.15, 0], [0.14, 0.32], [0.0, 0.33]], 7, c); gdLimb(P, [0.12, 0.02, 0], [0.36, 0.3, 0], 0.035, 0.025, c, 4); P.box(0.38, 0.32, 0, 0.05, 0.1, 0.1, mulc(c, 0.8)); P.beam([-0.13, 0.05, 0], [-0.22, 0.3, 0], 0.03, mulc(c, 0.7)); P.beam([-0.22, 0.3, 0], [0.05, 0.4, 0], 0.03, mulc(c, 0.7)); P.pop(); }
function gdBasket(P, seed) { P.lathe(0, -0.08, 0, [[0.2, 0], [0.29, 0.22], [0.26, 0.23], [0.2, 0.17]], 8, (x, y) => mulc(PAL.rope, 0.7 + 0.35 * hash(Math.floor(y * 14), Math.floor(x * 12), seed))); for (let i = 0; i < 6; i++) gdGem(P, Math.sin(i * 1.05) * 0.13, 0.12, Math.cos(i * 1.05) * 0.13, 0.085, [lin('#c9b26a'), lin('#d0462e'), lin('#5f9a3c')][i % 3]); P.beam([-0.26, 0.13, 0], [0, 0.42, 0], 0.03, PAL.rope); P.beam([0, 0.42, 0], [0.26, 0.13, 0], 0.03, PAL.rope); }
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
  P.push(-0.88, 0, 0.12, 0); for (let k = 0; k < 6; k++) P.box(0, 0.52 + 0.08 * Math.sin(k / 5 * Math.PI), 0.12 + k * 0.25, 0.04, 0.84 + 0.16 * Math.sin(k / 5 * Math.PI), 0.17, mulc(c, 0.85 + 0.25 * hash(k, seed))); for (const y of [0.3, 0.78]) P.box(0.045, y, 0.72, 0.05, 0.09, 1.42, mulc(c, 0.75)); P.beam([0.045, 0.32, 0.1], [0.045, 0.76, 1.36], 0.05, mulc(c, 0.75), 0.08); P.pop();
  for (const sd of lv === 3 ? [-1, 1] : [1]) { P.beam([sd * 0.86, 1.2, 0], [sd * 0.86, 1.24, 0.34], 0.045, PAL.iron); P.beam([sd * 0.86, 1.24, 0.32], [sd * 0.86, 1.14, 0.32], 0.02, PAL.iron); gdLamp(K, sd * 0.86, 0.82, 0.32); }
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
  for (let k = 0; k < 9; k++) { const px = -w / 2 + 0.2 + (w - 0.4) * ((k * 0.38 + 0.13 * hash(k, seed)) % 1), py = 0.35 + (h - 0.45) * hash(k, seed, 4); gdBlob(P, px, py, 0.05, 0.2 + 0.1 * hash(k, seed, 5), 0.8, seed + k, [lin('#37692e'), lin('#84b356')], 3, 5); gdGem(P, px + 0.08, py + 0.05, 0.27, 0.05, k % 3 ? lin('#e9e2f0') : lin('#8a5aa8')); }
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
    gdLimb(P, k1, [c[0] * 0.8, c[1] - r * 0.25, c[2] * 0.8], 0.075 * s, 0.035 * s, bark, 3); gdBlob(P, c[0], c[1], c[2], r, 0.78, seed + k * 7, leaf, 4, n + 2);
    for (let q = 0; q < 2; q++) { const b = a + (q - 0.7) * 0.75, rr = d + r * 0.7, fy = y - r * (0.42 + 0.16 * h(k, q + 9)); gdGem(P, Math.sin(b) * rr, fy, Math.cos(b) * rr, (kind === 'lime' ? 0.075 : kind === 'mango' ? 0.1 : 0.13) * s, mulc(fr, 0.9 + 0.2 * h(q, k))); }
  }
  gdBlob(P, 0.05, 2.75 * s, 0, 0.74 * s, 0.75, seed + 77, leaf, 4, n + 2);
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
  for (let i = 0; i < 7; i++) { const x = -1.26 + i * 0.42; if (i === 2 || i === 5) { P.box(x, 0.88, -4.34, 0.38, 0.1, 0.46, WOOD_D, { skip: '-y' }); for (let q = 0; q < 4; q++) gdBlob(P, x - 0.09 + (q % 2) * 0.18, 0.99, -4.45 + (q >> 1) * 0.22, 0.07, 1.1, seed + q, [lin('#5a9a3a'), lin('#a8d468')], 2, 5); continue; }
    P.lathe(x, 0.83, -4.3 - (i % 2) * 0.12, [[0.075, 0], [0.11, 0.17], [0, 0.16]], 6, mulc(pot, 0.85 + 0.3 * hash(i, seed))); gdBlob(P, x, 1.09, -4.3 - (i % 2) * 0.12, 0.11 + 0.04 * hash(i, seed, 2), 1.15, seed + i, [lin('#3f7a34'), lin('#8fc45a')], 3, 5); }
  for (let i = 0; i < 4; i++) for (let q = 0; q < 2; q++) P.lathe(-1.0 + i * 0.62, 0.33 + q * 0.1, -4.3, [[0.1, 0], [0.13, 0.18], [0, 0.17]], 6, mulc(pot, 0.75 + 0.35 * hash(i, q, seed)));
  P.beam([0, 2.36, -3.75], [0, 1.98, -3.75], 0.02, PAL.iron); gdLamp(K, 0, 1.68, -3.75, 1.1);
}
/** Step 3's young plants in the bed rows that home.js leaves empty (the fruit it counts there grows on the trees). */
function gdSeedRow(P, cx, cz, seed) { for (let i = 0; i < 6; i++) { const x = cx - 1.17 + i * 0.467, z = cz + (hash(i, seed) - 0.5) * 0.08; gdBlob(P, x, 0.36, z, 0.17, 0.7, seed + i, [lin('#4a7a34'), lin('#9cc65a')], 2, 6); gdGem(P, x + 0.03, 0.5, z, 0.06, i % 2 ? lin('#f0b43c') : lin('#e8743a')); } }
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
/** A little reef fish (nose along local +z): a diamond section body with a coloured band, a tail and a back fin. k picks its colours. */
function aqFish(P, x, y, z, ry, L, k, deep = 0.72, small = false) {
  const [back, belly, band] = AQ_FISH[k % 5], w = L * 0.15, h = L * 0.5 * deep; P.push(x, y, z, ry);
  const R = [[0, 0.5, 0], [h * 0.5, 0.2, w], [h * 0.52, -0.04, w * 0.95], [h * 0.12, -0.32, w * 0.25]].map(([hh, u, ww]) => [[0, hh, u * L], [ww, 0, u * L], [0, -hh * 0.9, u * L], [-ww, 0, u * L]]);
  if (small) R.splice(2, 1);
  for (let i = 0; i + 1 < R.length; i++) for (let q = 0; q < 4; q++) { const a = R[i][q], b = R[i][(q + 1) % 4], c = R[i + 1][(q + 1) % 4], d = R[i + 1][q], col = i === 1 ? band : q === 0 || q === 3 ? back : belly; if (i === 0) P.tri(a, c, d, col); else P.quad(a, b, c, d, col); }
  const t = -0.3 * L, e = -0.52 * L; for (const s of [1, -1]) { const V = [[0, 0, t], [0, h * 0.55, e], [0, -h * 0.5, e]], D = [[0, h * 0.48, 0.16 * L], [0, h * 0.8, -0.12 * L], [0, h * 0.3, -0.2 * L]]; for (const T of small ? [V] : [V, D]) P.tri(T[0], s > 0 ? T[1] : T[2], s > 0 ? T[2] : T[1], s > 0 ? back : mulc(back, 0.92)); }
  P.pop();
}
function aqRay(P, x, y, z, ry, s, seed) { const c = aqTint(lin('#8a7452'), 0.25), e = mulc(c, 0.8), u = 0.05; P.push(x, y, z, ry); const N = [0, u, s * 0.5], R = [s * 0.55, 0.0, 0], B = [0, u * 0.6, -s * 0.42], L = [-s * 0.55, 0.0, 0], C = [0, u * 1.8, 0.04]; P.tri(N, R, C, c); P.tri(R, B, C, e); P.tri(B, L, C, c); P.tri(L, N, C, e); P.beam([0, 0.03, -s * 0.38], [0.04, 0.01, -s * 1.05], 0.022, e); for (const sx of [-1, 1]) P.box(sx * s * 0.08, u * 1.7, s * 0.2, 0.035, 0.035, 0.05, lin('#2c2620')); P.pop(); }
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
      P.box((u0 + u1) / 2, (y0 + y1) / 2, 0.17 + (o.rough ? 0.05 * hash(k, c, seed + i) : 0), u1 - u0 - 0.025, y1 - y0 - 0.02, 0.3, col, { skip: '-y-z' + (c < nc - 1 ? '+y' : '') });
    }
    P.quad([-L / 2 - 0.1, g, 0.09], [L / 2 + 0.1, g, 0.09], [L / 2 + 0.1, rim - 0.02, 0.09], [-L / 2 - 0.1, rim - 0.02, 0.09], mulc(PAL.stoneD, 0.4));   // the dark behind the joints
    if (o.rough) { const q = Math.max(2, Math.round(L / 0.52)); for (let k = 0; k < q; k++) gdBlob(P, -L / 2 + L * (k + 0.5) / q, 0.02, 0.2, 0.3 + 0.1 * hash(k, i, seed), 0.62, seed + i * 9 + k, [mulc(PAL.stoneD, 0.8), mixc(PAL.stoneL, PAL.stone, hash(k, i, seed + 2))], 3, 6); }
    else { const q = Math.max(1, Math.round(L / 0.8)); for (let k = 0; k < q; k++) P.box(-L / 2 - 0.1 + (L + 0.2) * (k + 0.5) / q, rim + 0.03, 0.2, (L + 0.2) / q - 0.02, 0.12, 0.48, mulc(PAL.granite, 0.85 + 0.24 * hash(k, i, seed)), { skip: '-y' }); }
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
  const P = K.P; for (let i = 0; i < pts.length; i++) { const [x, z] = pts[i]; P.box(x, y + 0.45, z, 0.1, 1.0, 0.1, WOOD_D); if (i + 1 < pts.length) { const [bx, bz] = pts[i + 1], m = [(x + bx) / 2, y + 0.42, (z + bz) / 2]; P.beam([x, y + 0.93, z], [bx, y + 0.93, bz], 0.09, WOOD, 0.06); P.beam([x, y + 0.6, z], m, 0.035, PAL.rope); P.beam(m, [bx, y + 0.6, bz], 0.035, PAL.rope); } }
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
      for (const y of [y0 + 0.03, y1 - 0.03]) P.box(0, y, 0, w, 0.07, 0.1, fr); for (const u of [-w / 2 + 0.035, w * 0.02, w / 2 - 0.035]) P.box(u, ym, 0, u === w * 0.02 ? 0.045 : 0.07, h, 0.1, fr, { skip: '-y+y' }); for (const sx of [-1, 1]) for (const y of [y0 + 0.03, y1 - 0.03]) P.box(sx * (w / 2 - 0.035), y, 0.055, 0.06, 0.06, 0.03, PAL.brass, { skip: '-z' });
      const z = [0, 0, 0], a = [0.035, 0.05, 0.05], b = [0.1, 0.125, 0.12]; W.tag = 1; W.gquad([-w / 2, y0, 0.02], [w / 2, y0, 0.02], [w / 2, y1, 0.02], [-w / 2, y1, 0.02], z, a, a, z, z, z, z, z);
      for (const [u, t] of [[-w * 0.3, 0.2], [w * 0.14, 0.32]]) W.gquad([u, y0, 0.03], [u + t, y0, 0.03], [u + t + 0.5, y1, 0.03], [u + 0.5, y1, 0.03], z, z, b, b, z, z, z, z);
      const gl = [0.01, 0.16, 0.18]; for (const [r0, r1, k0, k1] of [[0.06, 0.8, 1, 0.45], [0.8, 1.9, 0.45, 0]]) for (const e of [-1, 1]) { const y = (ry ? fy : 0) + 0.03, a = [e * w * 0.55, y, r1], b = [0, y, r1], c = [0, y, r0], d = [e * w * 0.5, y, r0], h = mulc(gl, k1), g = mulc(gl, k0); if (e < 0) W.gquad(a, b, c, d, z, z, z, z, z, h, g, z); else W.gquad(b, a, d, c, z, z, z, z, h, z, z, g); }   // blue-green light on the floor at night
      P.pop(); W.pop();
    };
    pane(X((x0 + 0.3 + x1 - 0.5) / 2), z1 - 0.03, 0, x1 - x0 - 0.8); pane(X(x0 + 0.03), (z0 + 0.62 + z1 - 0.3) / 2, -s * Math.PI / 2, z1 - z0 - 0.92);
    // a round port in the landward wall, and the sea pipe down the end wall
    P.push(X(2.9), 1.5, z0 - 0.02, Math.PI); G.push(X(2.9), 1.5, z0 - 0.05, Math.PI); P.push(0, 0, 0, 0, Math.PI / 2); P.lathe(0, 0, 0, [[0.52, -0.02], [0.52, 0.09], [0.4, 0.09], [0.4, -0.02]], 12, PAL.brass); P.pop();
    for (let k = 0; k < 12; k += 2) { const q = (i) => [Math.sin(i / 12 * Math.PI * 2) * 0.42, Math.cos(i / 12 * Math.PI * 2) * 0.42, 0], c = (p) => mixc(lo, hi, (p[1] + 0.42) / 0.84), a = q(k + 2), b = q(k + 1), d = q(k), o = [0, 0, 0]; G.gquad(o, a, b, d, c(o), c(a), c(b), c(d), cap(c(o)), cap(c(a)), cap(c(b)), cap(c(d))); }
    const T2 = aqTankPen(G); T2.push(0, 0, 0.05); aqFish(T2, -0.06, 0.06, 0, Math.PI / 2, 0.34, s < 0 ? 0 : 2); aqFish(T2, 0.12, -0.16, 0, Math.PI / 2, 0.2, 1); T2.pop(); P.pop(); G.pop();
    gdLimb(P, [X(4.72), -1.1, -4.6], [X(4.72), 2.25, -4.6], 0.09, 0.09, lin('#5a6a5e'), 6); gdLimb(P, [X(4.72), 2.2, -4.6], [X(4.4), 2.2, -4.6], 0.09, 0.09, lin('#5a6a5e'), 6); for (const y of [0.5, 1.5]) P.lathe(X(4.72), y, -4.6, [[0.13, 0], [0.13, 0.08], [0.09, 0.08]], 6, PAL.brass); obstacles.push([X(4.72), -4.6, 0.12]);
  }
  // the front of the roof stands on white posts along the pools; a glazed lantern on the ridge lets the light in
  for (const x of [-4.45, -1.35, 1.35, 4.45]) { footPost(K, f, x, -1.55, 2.78, 0.17, PAL.trim); obstacles.push([x, -1.55, 0.12]); for (const sd of [-1, 1]) if (Math.abs(x + sd) < 4.6) P.beam([x, 2.25, -1.55], [x + sd * 0.45, 2.68, -1.55], 0.08, PAL.trim); }
  P.box(0, 2.74, -1.55, 9.2, 0.18, 0.18, PAL.trim); for (const x of [-4.45, -1.35, 1.35, 4.45]) P.box(x, 2.74, -2.85, 0.14, 0.16, 2.6, PAL.trim); P.box(0, 2.72, -7.35, 2.7, 0.2, 0.2, PAL.trim); P.box(0, 2.72, -4.25, 2.7, 0.2, 0.2, PAL.trim);
  P.push(0, 0, -4.5); const R = Kit.roof(P, 9.2, 6.0, 2.82, { col: roofFn(ROOFC.slate, seed, 0.2), wallCol: PAL.trim, rh: 1.75, oe: 0.35, hip: true, vent: false }); P.pop();
  const cy = 2.82 + 1.75 - 0.35, cw = 0.85, cd = 0.5; P.box(0, cy + 0.12, -4.5, 2 * cw + 0.1, 0.36, 2 * cd + 0.1, PAL.trim);
  for (const [px, pz, ry, w] of [[0, cd, 0, cw], [0, -cd, Math.PI, cw], [cw, 0, Math.PI / 2, cd], [-cw, 0, -Math.PI / 2, cd]]) { G.push(px, cy, -4.5 + pz, ry); G.tag = 1; const a = [0.35, 0.45, 0.5], b = [0.55, 0.68, 0.72]; G.gquad([-w, 0.3, 0], [w, 0.3, 0], [w, 0.78, 0], [-w, 0.78, 0], a, a, b, b, PAL.glassOn, PAL.glassOn, PAL.glassOnD, PAL.glassOnD); G.pop(); P.push(px, cy, -4.5 + pz, ry); for (let i = 0; i <= (w > 0.6 ? 4 : 2); i++) P.box(-w + 2 * w * i / (w > 0.6 ? 4 : 2), 0.54, 0, 0.06, 0.5, 0.06, PAL.trim, { skip: '-y+y' }); P.pop(); }
  P.push(0, cy + 0.8, -4.5); P.box(0, 0, 0, 2 * cw + 0.3, 0.08, 2 * cd + 0.3, PAL.trim); P.lathe(0, 0.03, 0, [[1.38, 0], [0, 0.62]], 4, roofFn(ROOFC.slate, seed, 0.1), { sx: 1.02, sz: 0.66 });
  P.pop(); P.box(0, cy + 1.6, -4.5, 0.04, 0.6, 0.04, PAL.iron); aqFish(aqBrass(P), 0, cy + 1.9, -4.5, 1.1, 0.75, 0);   // a brass fish for a weather vane
  void R;
  for (const sx of [-1, 1]) { P.beam([sx * 1.32, 2.15, -7.5], [sx * 1.32, 2.2, -7.85], 0.05, PAL.iron); gdLamp(K, sx * 1.32, 1.82, -7.84, 1.1); P.beam([sx * 1.32, 2.12, -7.84], [sx * 1.32, 2.22, -7.84], 0.03, PAL.iron); }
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
      if (style === 'net' && Math.max(y0, y1) < -f.y + 0.02) { const q = at((t0 + t1) / 2, 0.02); gdBlob(P, q[0], -f.y + 0.07, q[1], 0.13, 0.85, seed + k, [lin('#a8452e'), lin('#e8703a')], 3, 5); P.beam([q[0], -f.y + 0.1, q[1]], [q[0], (y0 + y1) / 2 + h - 0.06, q[1]], 0.025, PAL.rope); }
    }
  }
}
/** Two gate posts (0.8 m either side) and a leaf standing open to side sd (+1 seawards). */
function cpGate(K, f, x, z, sd, style, seed) {
  const P = K.P, g = cpG(K, f, x, z), h = style === 'reed' ? 1.7 : style === 'net' ? 1.6 : 1.2, c = style === 'drift' ? null : style === 'net' ? PAL.tar : WOOD_D;
  for (const s of [-1, 1]) if (c) { P.box(x + s * 0.8, g + (h - 0.35) / 2, z, 0.17, h + 0.35, 0.17, c); P.lathe(x + s * 0.8, g + h, z, [[0.15, 0], [0.15, 0.04], [0, 0.13]], 4, WOOD); } else gdLimb(P, [x + s * 0.82, g - 0.4, z], [x + s * 0.8, g + h, z], 0.12, 0.09, gdDrift(s, seed), 6);
  P.push(x - 0.8, 0, z + sd * 0.12, sd > 0 ? 0 : Math.PI); const ge = cpG(K, f, x - 0.8, z + sd * 0.8), y = Math.max(g, ge) + 0.1, w = 1.3, col = (k) => (c ? mulc(style === 'net' ? CP_BLUE : lin('#6f9a96'), 0.8 + 0.3 * hash(k, seed, 9)) : gdDrift(k + 20, seed)), hh = h - 0.32;
  for (const u of [0.04, w]) P.box(0, y + hh / 2, u, 0.07, hh, 0.09, col(1)); for (const q of [0.08, hh / 2, hh - 0.06]) P.box(0, y + q, w / 2, 0.05, 0.09, w, col(q * 9), { skip: '-z+z' }); P.beam([0.02, y + 0.1, 0.06], [0.02, y + hh - 0.1, w - 0.04], 0.04, col(5), 0.08); for (let k = 1; k < 4; k++) P.box(-0.03, y + hh / 2, w * k / 4, 0.025, hh - 0.1, 0.13, col(k + 6), { skip: '-y+y' }); P.pop();
}
function cpNest(P, x, z, r, seed) {   // straw heaped in a ring, soft in the middle
  const c = lin('#dcc27a'), n = 11, at = (rr, k, y) => { const a = (k % n) / n * Math.PI * 2, j = 0.88 + 0.24 * hash(k % n, seed, y * 10 | 0); return [x + Math.sin(a) * rr * r * j, y, z + Math.cos(a) * rr * r * j]; }, R = [[1.12, -0.1], [0.95, 0.16], [0.7, 0.24], [0.45, 0.08], [0.001, 0.06]];
  for (let i = 0; i < 4; i++) for (let k = 0; k < n; k++) P.quad(at(R[i][0], k, R[i][1]), at(R[i][0], k + 1, R[i][1]), at(R[i + 1][0], k + 1, R[i + 1][1]), at(R[i + 1][0], k, R[i + 1][1]), mulc(c, 0.8 + 0.1 * i + 0.16 * hash(i, k, seed)));
  for (let k = 0; k < 16; k++) { const a = k * 2.4, d = r * (0.75 + 0.4 * hash(k, seed, 4)), p = [x + Math.sin(a) * d, 0.12 + 0.08 * hash(k, seed, 5), z + Math.cos(a) * d]; P.beam(p, [p[0] + Math.cos(a) * 0.24, p[1] + 0.1 * (hash(k, seed) - 0.3), p[2] - Math.sin(a) * 0.24], 0.018, mulc(c, 1.1)); }
}
function cpPerch(P, x, z, seed) {
  gdLimb(P, [x, -0.4, z], [x + 0.03, 1.25, z], 0.075, 0.055, gdDrift(1, seed), 6); gdLimb(P, [x - 0.62, 1.2, z + 0.05], [x + 0.66, 1.27, z - 0.05], 0.05, 0.04, gdDrift(2, seed), 6); gdLimb(P, [x, 0.5, z], [x - 0.5, 0.86, z + 0.32], 0.045, 0.028, gdDrift(3, seed)); gdLimb(P, [x + 0.01, 0.68, z], [x + 0.36, 0.95, z + 0.26], 0.04, 0.025, gdDrift(4, seed));
  P.lathe(x + 0.03, 1.14, z, [[0.085, 0], [0.09, 0.09], [0.08, 0.18]], 6, PAL.rope); for (const s of [-0.4, 0.42]) P.box(x + s, 1.235 + s * 0.05, z - s * 0.08, 0.26, 0.12, 0.12, mulc(PAL.rope, 0.85)); P.box(x, 0.02, z + 0.35, 0.55, 0.012, 0.42, lin('#d9bd74'));
  gdLimb(P, [x + 0.55, -0.2, z + 0.75], [x + 0.55, 0.36, z + 0.72], 0.19, 0.17, gdDrift(6, seed), 7); P.lathe(x + 0.55, 0.355, z + 0.72, [[0.17, 0], [0, 0.01]], 7, gdDrift(9, seed));
}
function cpPail(P, seed) { P.lathe(0, 0, 0, [[0.13, 0], [0.18, 0.3], [0.155, 0.3], [0.13, 0.2], [0, 0.19]], 8, lin('#8fa3a0')); for (let i = 0; i < 3; i++) aqFish(P, -0.05 + i * 0.05, 0.24, (i - 1) * 0.05, i * 1.9, 0.24, 3, 0.55, true); P.beam([-0.17, 0.29, 0], [0, 0.42, 0.08], 0.018, PAL.iron); P.beam([0, 0.42, 0.08], [0.17, 0.29, 0], 0.018, PAL.iron); }
/** A carved seabird on a gate post: the pen's mark, driftwood first and painted later. */
function cpBird(P, x, y, z, s, c, wing) { P.push(x, y, z, 0.7); gdBlob(P, 0, 0.16 * s, 0, 0.2 * s, 0.8, 5, [mulc(c, 0.8), c], 4, 6); gdLimb(P, [0, 0.2 * s, 0.1 * s], [0, 0.42 * s, 0.2 * s], 0.08 * s, 0.065 * s, c); gdBlob(P, 0, 0.46 * s, 0.22 * s, 0.095 * s, 1, 6, [c, c], 3, 5); gdLimb(P, [0, 0.46 * s, 0.28 * s], [0, 0.43 * s, 0.46 * s], 0.035 * s, 0.01, lin('#e0a040'), 4); for (const sd of [-1, 1]) P.tri([sd * 0.13 * s, 0.27 * s, 0.12 * s], [sd * 0.2 * s, 0.14 * s, -0.05 * s], [sd * 0.05 * s, 0.2 * s, -0.46 * s], wing); P.tri([-0.09 * s, 0.2 * s, -0.15 * s], [0.09 * s, 0.2 * s, -0.15 * s], [0, 0.2 * s, -0.42 * s], c); P.pop(); }
/** The separate shelter: a small boarded hut on corner stones, a dark round-topped doorway full of straw towards the yard. */
function cpHut(K, x, z, seed) {
  const P = K.P, b = (k) => mulc(CP_BLUE, 0.8 + 0.28 * hash(k, seed, 2)), w = 0.6, d = 0.82, h = 1.12; P.push(x - 0.1, 0, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(sx * (w - 0.1), -0.02, sz * (d - 0.1), 0.26, 0.26, 0.26, PAL.stoneD);
  P.box(0, 0.13, 0, 2 * w, 0.08, 2 * d, WOOD); for (let k = 0; k < 6; k++) { const u = -d + (k + 0.5) * d / 3; P.box(-w, 0.125 + h / 2, u, 0.05, h - 0.05, d / 3 - 0.012, b(k), { skip: '-y+y-z+z' }); } for (const sz of [-1, 1]) for (let k = 0; k < 4; k++) { const u = -w + (k + 0.5) * w / 2; P.box(u, 0.15 + h / 2, sz * d, w / 2 - 0.012, h, 0.05, b(k + 10 * sz), { skip: '-y-x+x' }); }
  for (const sz of [-1, 1]) P.box(w, 0.125 + h / 2, sz * (d - 0.2), 0.05, h - 0.05, 0.4, b(20 + sz), { skip: '-y' }); P.box(w, 0.15 + h - 0.18, 0, 0.05, 0.26, 0.86, b(22)); for (const sz of [-1, 1]) P.beam([w + 0.01, 0.82, sz * 0.43], [w + 0.01, 1.03, sz * 0.2], 0.05, b(23), 0.12); P.box(w - 0.03, 0.6, 0, 0.02, 0.94, 0.86, lin('#2a231d')); gdBlob(P, w - 0.2, 0.17, 0, 0.4, 0.45, seed, [lin('#b89a56'), lin('#e0c678')], 4, 9);
  P.push(0, 0, 0, Math.PI / 2); Kit.roof(P, 2 * d, 2 * w, 0.15 + h, { col: roofFn(ROOFC.shingle, seed, 0.45), wallCol: b(30), rh: 0.5, oe: 0.16, ov: 0.14, vent: false, trim: PAL.trim }); P.pop();
  P.pop();
}
/** The covered handling bay beside the yard: a boarded lean-to with a work table, shelves, a sling balance and a lamp. */
function cpBay(K, f, seed, boxes, obstacles, walk) {
  const P = K.P, x0 = 3.45, x1 = 5.85, z0 = -2.45, z1 = 0.65, fy = 0.12, cx = (x0 + x1) / 2, b = (k) => mulc(CP_BLUE, 0.78 + 0.3 * hash(k, seed, 12)); aqDeck(K, f, x0 - 0.2, x1 + 0.1, z0 - 0.05, z1 + 0.15, fy, seed, false); walk.push({ x0: x0 - 0.25, x1: x1 + 0.1, z0: z0 - 0.05, z1: z1 + 0.15, y: fy });
  for (const x of [x0, x1]) for (const [z, h] of [[z0, 2.33], [z1, 2.33]]) { footPost(K, f, x, z, h, 0.15); if (z === z1) { obstacles.push([x, z, 0.1]); P.beam([x, 1.95, z], [x + (x === x0 ? 0.42 : -0.42), 2.26, z], 0.08, WOOD); } }
  const nb = 7; for (let k = 0; k < nb; k++) { const w = (x1 - x0) / nb; P.box(x0 + w * (k + 0.5), fy + 1.12, z0, w - 0.005, 2.2, 0.05, b(k), { skip: '-y+y-x+x' }); } for (let k = 0; k < 8; k++) { const w = (z1 - z0) / 8, h = k < 5 ? 2.2 : 1.1; P.box(x1, fy + h / 2, z0 + w * (k + 0.5), 0.05, h, w - 0.005, b(k + 20), { skip: '-y+y-z' }); } P.box(x1, fy + 1.13, z1 - 0.6, 0.12, 0.05, 1.2, WOOD_L);
  boxes.push({ x: cx, z: z0, hw: (x1 - x0) / 2 + 0.08, hd: 0.08 }, { x: x1, z: (z0 + z1) / 2, hw: 0.08, hd: (z1 - z0) / 2 + 0.08 });
  for (const z of [z0, -0.95, 0.1, z1]) P.box(cx, 2.32, z, x1 - x0 + 0.06, 0.13, 0.12, WOOD); for (const x of [x0, x1]) P.box(x, 2.3, (z0 + z1) / 2, 0.1, 0.14, z1 - z0, WOOD);
  P.push(cx, 0, (z0 + z1) / 2, Math.PI / 2); Kit.roof(P, z1 - z0, x1 - x0, 2.45, { col: roofFn(ROOFC.green, seed, 0.25), wallCol: b(40), rh: 0.95, oe: 0.4, ov: 0.35, vent: false, trim: PAL.trim }); P.pop();
  // the table with a towel and a carrying box on it, shelves of jars, a sink under the shelf
  const tx = 4.75, tz = -0.75; P.box(tx, fy + 0.84, tz, 0.95, 0.07, 1.5, WOOD_L); for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(tx + sx * 0.4, fy + 0.4, tz + sz * 0.66, 0.08, 0.82, 0.08, WOOD_D, { skip: '-y+y' }); P.box(tx, fy + 0.25, tz, 0.8, 0.04, 1.36, WOOD); boxes.push({ x: tx, z: tz, hw: 0.48, hd: 0.76 });
  P.box(tx - 0.06, fy + 0.9, tz + 0.3, 0.7, 0.05, 0.62, lin('#f0ece0')); P.box(tx, fy + 0.95, tz + 0.12, 0.5, 0.06, 0.14, lin('#d98a72')); P.push(tx + 0.05, fy + 0.875, tz - 0.42, 0.2); P.box(0, 0.17, 0, 0.52, 0.34, 0.42, WOOD); P.box(0, 0.35, 0, 0.44, 0.03, 0.34, lin('#e0c678')); P.beam([-0.24, 0.34, 0], [0, 0.56, 0], 0.03, PAL.rope); P.beam([0, 0.56, 0], [0.24, 0.34, 0], 0.03, PAL.rope); P.pop();
  P.push(tx - 0.1, fy + 0.27, tz + 0.2, 0.5); Kit.prop.fishBox(P, 3); P.pop();
  for (const [y, n] of [[1.25, 6], [1.68, 5]]) { P.box(cx, fy + y, z0 + 0.17, 1.9, 0.045, 0.28, WOOD_L); for (const s of [-1, 1]) P.box(cx + s * 0.8, fy + y - 0.1, z0 + 0.12, 0.05, 0.18, 0.18, WOOD_D); for (let i = 0; i < n; i++) { const c = [lin('#c9762e'), lin('#5a9aa0'), lin('#e9e2cc'), lin('#7f9a4a')][Math.floor(hash(i, seed, y * 7) * 4)], hh = 0.13 + 0.12 * hash(i, seed, 9); P.lathe(cx - 0.75 + i * (1.5 / (n - 1)), fy + y + 0.02, z0 + 0.17, [[0.065, 0], [0.065, hh], [0.035, hh + 0.05], [0, hh + 0.05]], 5, c); } }
  P.box(4.0, fy + 0.42, z0 + 0.36, 0.8, 0.84, 0.55, b(50), { skip: '-y' }); P.box(4.0, fy + 0.86, z0 + 0.36, 0.86, 0.05, 0.6, PAL.stoneL); P.box(4.0, fy + 0.89, z0 + 0.38, 0.52, 0.012, 0.36, AQ_WATER); boxes.push({ x: 4.0, z: z0 + 0.36, hw: 0.43, hd: 0.3 });
  P.beam([5.36, 2.28, 0.1], [5.36, 2.02, 0.1], 0.022, PAL.iron); P.lathe(5.36, 1.88, 0.1, [[0.02, 0], [0.09, 0.03], [0.09, 0.12], [0.02, 0.15]], 7, PAL.brass); for (const s of [-1, 1]) { P.beam([5.36, 1.88, 0.1], [5.36 + s * 0.26, 1.42, 0.1], 0.018, PAL.rope); } P.box(5.36, 1.4, 0.1, 0.56, 0.03, 0.36, lin('#e9e2cc'), { rz: 0.03 });   // the sling balance
  P.beam([cx, 2.28, -0.95], [cx, 2.2, -0.95], 0.03, PAL.iron); gdLamp(K, cx, 1.86, -0.95, 1.2); gdSpill(K, f, cx, -0.1, 2.6, 0.55, fy);
}
/** The gate to the open sea: a netted hatch raised between two tall posts by a rope over a pulley. */
function cpWaterGate(K, f, x, z, seed) {
  const P = K.P, sea = -f.y, top = sea + 2.35, g = cpG(K, f, x, z); for (const s of [-1, 1]) { P.box(x + s * 0.75, (g - 0.4 + top) / 2, z, 0.17, top - g + 0.4, 0.17, PAL.tar); P.lathe(x + s * 0.75, top, z, [[0.14, 0], [0, 0.12]], 4, PAL.rope); }
  P.box(x, top - 0.1, z, 1.85, 0.15, 0.2, WOOD); P.lathe(x, top - 0.32, z, [[0.03, 0], [0.09, 0.04], [0.03, 0.14]], 6, PAL.brass);
  const y0 = g - 0.05, y1 = sea + 0.62; for (const y of [y0 + 0.1, y1]) P.box(x, y, z, 1.32, 0.09, 0.07, CP_BLUE); for (let k = 0; k < 6; k++) P.box(x - 0.6 + k * 0.24, (y0 + y1) / 2, z, 0.045, y1 - y0, 0.045, mulc(CP_BLUE, 0.85 + 0.25 * hash(k, seed)), { skip: '-y+y' });
  P.beam([x, y1, z], [x, top - 0.3, z], 0.035, PAL.rope); P.beam([x + 0.05, top - 0.3, z], [x + 0.72, sea + 1.0, z + 0.1], 0.03, PAL.rope);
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
