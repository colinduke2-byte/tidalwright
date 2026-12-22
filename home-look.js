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

// ───────────── the garden's parts ─────────────
const GD_DRIFT = lin('#b3a68f'), GD_LEAF = [lin('#2f5f2c'), lin('#79ab4c')];
function gdDrift(k, seed) { return mulc(GD_DRIFT, 0.72 + 0.4 * hash(k, seed, 8)); }   // sun-bleached driftwood, every piece its own tone
/** A tapered limb between two points (trunks, branches, canes, antlers of driftwood). */
function gdLimb(P, a, b, ra, rb, col, n = 5) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, u = d.map((v) => v / L), s = Math.abs(u[1]) > 0.95 ? [1, 0, 0] : [u[2], 0, -u[0]], sl = Math.hypot(...s), e = s.map((v) => v / sl);
  const g = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]], at = (o, r, k) => { const t = k / n * Math.PI * 2, c = Math.cos(t) * r, q = Math.sin(t) * r; return [o[0] + e[0] * c + g[0] * q, o[1] + e[1] * c + g[1] * q, o[2] + e[2] * c + g[2] * q]; };
  for (let k = 0; k < n; k++) P.quad(at(a, ra, k + 1), at(a, ra, k), at(b, rb, k), at(b, rb, k + 1), col);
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
