// See an island without a browser: the island's real build (props, plants, trails, farmland) on the game's own ground and ground colours,
// drawn by a small software renderer to a PNG. Shapes, places, fit and colour only: flat light, no shadows, no toon ramp, no post pass, leaf
// cards cut out by their own atlas. It never replaces a look at the real game.
//   node --import ./tests/reef/register.mjs tests/land/look-node.mjs <island id> <out.png> <view> [<view> ...]   (the far islands too: coral-shearwater, north-longfjord ...)
//   view: top:x,z,half                     straight down, half metres to each side (north up)
//         eye:x,y,z,tx,ty,tz[,fov]         from a point at a point; y may be +h for h metres over the ground (or the sea), so eye:10,+1.7,20,...
//         on:name,...                      the kit's own show ground: island id 'kit' (kit-sheet-node.mjs says how)
//   --far draws every far look-alike in place of its near model (else from 170 m, as in the game)
//   --back draws the back faces of solid models in magenta: any seen is a hole or a face wound the wrong way
//   --life adds the small growth round the eye (groundlife.js); slower: it builds the whole home world for its ground
//   --gull (island cliffs) stands the real Gullhaven on it (town.js, by day, without its people)
//   --land draws farmland colliders in red; --plain leaves the plants out (paths, walls and buildings only)
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import * as S from '../../shore.js';
import '../../flora.js';
import { ISLANDS } from '../../atlas.js';
import { makeToonMaterial } from '../../shared.js';
import { mulberry } from '../../islands/common.js';
import { frameBudget } from '../../lod.js';
import { leafAtlas } from '../../foliage.js';
const args = process.argv.slice(2), flags = new Set(args.filter((a) => a.startsWith('--'))), [id, outFile, ...views] = args.filter((a) => !a.startsWith('--'));
// A tool, not a pass or fail test: with nothing to do (as when a sweep runs every file) it says how to run it; a wrong call still fails.
if (!id || !outFile) { console.log('usage: node --import ./tests/reef/register.mjs tests/land/look-node.mjs <island id> <out.png> <view> [<view> ...]'); process.exit(id ? 1 : 0); }
const isle = async () => {
  if (id === 'home') {   // Driftwood Key is the world's own (world.js), not an island module: the whole world is built and stood round the Key
    const { W: world } = await import('../layout/world-node.mjs'), f = world.field; for (let i = 0; i < 40; i++) { frameBudget.begin(1000); world.update(1 + i * 0.05, { x: 0, y: 5, z: 20 }); }
    const root = world.life.group.parent; root.traverse((o) => { if (/^(terrain|tile|life-)/.test(o.name)) o.visible = false; }); world.life.group.visible = false;
    return { I: ISLANDS.find((i) => i.id === id), base: { height: (x, z) => world.groundAt(x, z), color: (x, z, h, ny, out) => f.paint(x, z, h, ny, out) }, res: { group: root, walk: [], obstacles: world.obstacles, boxes: world.boxes, stats: { near: null } }, at: {} };
  }
  const rg = /^(coral|north)-/.exec(id)?.[1], I = (rg ? (await import(`../../regions/${rg}/layout.js`)).ISLANDS : ISLANDS).find((i) => i.id === id), mod = await import(`../../${rg ? `regions/${rg}/` : ''}islands/${I.kind}.js`), base = mod.shape(I);
  return { I, base, res: S.runToEnd(mod.build(I, { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } })), at: {} };
};
const { I, base, res, at: places } = id === 'kit' ? (await import('./kit-sheet-node.mjs')).kitScene() : await isle();
const H = (x, z) => base.height(x, z) ?? -40;
// the town's houses as plain blocks (town-plan.js by way of the layout review's collector is slow: only for Gullhaven, with --town)
const extra = []; if (flags.has('--town')) { const { collect } = await import('../layout/collect-node.mjs'), W = await collect(); for (const b of W.buildings) if (b.town === 'gull') extra.push({ ...b, y: b.y ?? H(b.x, b.z) }); }
const W = 960, HH = 600;
const LEAF = leafAtlas().image.data, _n = new THREE.Vector3(), _n2 = new THREE.Vector3();
let life = null;
if (flags.has('--gull')) {   // Gullhaven as it is really built (town.js), stood on the island; slow
  const { collect } = await import('../layout/collect-node.mjs'), { createTown } = await import('../../town.js'), C = await collect(), q = C.town.spots.quayRoot;
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
  const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) }), player = { mode: 'walk', position: new THREE.Vector3(q.x, 0, q.z) };
  const T = createTown({ scene: new THREE.Scene(), world: C.W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
  for (let n = 0; !T.built && n < 4000; n++) { frameBudget.begin(20); T.update(1 / 60); }
  res.group.add(T.parts.grp); for (const m of T.parts.leaves.meshes) m.visible = true; console.log('town', T.parts.tris, 'leaves', T.parts.leaves.tris, 'quayRoot', q.x.toFixed(0), q.z.toFixed(0), JSON.stringify(Object.fromEntries(Object.entries(C.town.spots).map(([k, s]) => [k, [Math.round(s.x), Math.round(s.z)]]))));
}
if (flags.has('--life')) {   // the ring round a walker, with this island's own colliders, floors and ways
  const { W: world } = await import('../layout/world-node.mjs'), { createGroundLife } = await import('../../groundlife.js'), sc = new THREE.Scene(); if (id !== 'home') sc.add(res.group); res.group.updateMatrixWorld(true);
  const wk = (x, z) => { for (const w of res.walk) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1) return typeof w.y === 'function' ? w.y(x, z) : w.y; return world.groundAt(x, z); };
  const near = (l, r0) => (x, z, r) => l.filter((o) => Math.hypot(o.x - x, o.z - z) < r + r0(o));
  life = createGroundLife({ world: { groundAt: world.groundAt, field: world.field, walkHeight: wk, obstaclesNear: near(res.obstacles, (o) => o.r), boxesNear: near(res.boxes, (b) => Math.hypot(b.hw, b.hd)) }, parent: sc });
}
function render(v) {
  if (v.startsWith('on:')) {   // the kit sheet's places: from d m off, on a bearing (degrees, 0 looks north)
    const [n, d = 8, b = 20, up = 1.7] = v.slice(3).split(','), [x, z] = places[n], a = +b * Math.PI / 180; v = `eye:${x + Math.sin(a) * d},+${up},${z + Math.cos(a) * d},${x},+0.9,${z}`;
  }
  const top = v.startsWith('top:'), n = v.slice(4).split(','), num = (s, x, z) => (s[0] === '+' ? Math.max(0, H(x, z)) + +s : +s);
  let eye, at, fov = 50, half = 0;
  if (top) { half = +n[2]; eye = [+n[0], 900, +n[1]]; at = [+n[0], 0, +n[1]]; } else { eye = [+n[0], num(n[1], +n[0], +n[2]), +n[2]]; at = [+n[3], num(n[4], +n[3], +n[5]), +n[5]]; if (n[6]) fov = +n[6]; }
  const F = new THREE.Vector3(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]).normalize(), R = top ? new THREE.Vector3(1, 0, 0) : F.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), U = top ? new THREE.Vector3(0, 0, -1) : R.clone().cross(F);
  const k = top ? HH / 2 / (half * HH / W) : HH / 2 / Math.tan(fov * Math.PI / 360), zb = new Float32Array(W * HH).fill(Infinity), px = new Float32Array(W * HH * 3), sun = new THREE.Vector3(-0.45, 0.8, 0.5).normalize();
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const t = y / HH, i = (y * W + x) * 3; px[i] = 0.35 + 0.3 * t; px[i + 1] = 0.6 + 0.2 * t; px[i + 2] = 0.85; }
  const q = new Float64Array(9); let seed = 1;
  const tri = (a, b, c, col, thin, uv, nr) => {   // world points, one colour per triangle
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    if (nx * (eye[0] - a[0]) + ny * (eye[1] - a[1]) + nz * (eye[2] - a[2]) < 0) { if (thin === 0) { if (!flags.has('--back')) return; col = [1, 0, 1]; } nx = -nx; ny = -ny; nz = -nz; }   // solid: back faces are not drawn, as in the game
    if (nr) { nx = nr[0]; ny = nr[1]; nz = nr[2]; }   // leaves are lit by their mass's rounded normals, as in the game
    const lit = 0.5 + 0.12 * ny + 0.6 * Math.max(0, nx * sun.x + ny * sun.y + nz * sun.z);
    let o = 0; for (const p of [a, b, c]) { const dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2], d = dx * F.x + dy * F.y + dz * F.z; if (d < 0.3) return; const w = top ? 1 : d; q[o++] = W / 2 + (dx * R.x + dy * R.y + dz * R.z) / w * k; q[o++] = HH / 2 - (dx * U.x + dy * U.y + dz * U.z) / w * k; q[o++] = d; }
    const x0 = Math.max(0, Math.floor(Math.min(q[0], q[3], q[6]))), x1 = Math.min(W - 1, Math.ceil(Math.max(q[0], q[3], q[6]))), y0 = Math.max(0, Math.floor(Math.min(q[1], q[4], q[7]))), y1 = Math.min(HH - 1, Math.ceil(Math.max(q[1], q[4], q[7])));
    if (x0 > x1 || y0 > y1) return; const A = (q[3] - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (q[4] - q[1]); if (Math.abs(A) < 1e-9) return;
    const haze = top ? 0 : Math.min(0.55, q[2] / 2600);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, b1 = ((X - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (Y - q[1])) / A, b2 = ((q[3] - q[0]) * (Y - q[1]) - (X - q[0]) * (q[4] - q[1])) / A, b0 = 1 - b1 - b2; if (b0 < 0 || b1 < 0 || b2 < 0) continue;
      const d = 1 / (b0 / q[2] + b1 / q[5] + b2 / q[8]), i = y * W + x; if (d >= zb[i]) continue; let g = 1; if (uv) { const u = d * (b0 * uv[0] / q[2] + b1 * uv[2] / q[5] + b2 * uv[4] / q[8]), w = d * (b0 * uv[1] / q[2] + b1 * uv[3] / q[5] + b2 * uv[5] / q[8]), j = (Math.min(1023, (w * 1024) | 0) * 512 + Math.min(511, (u * 512) | 0)) * 4; if (LEAF[j + 3] < (d > 60 ? 60 : 128)) continue; g = LEAF[j] / 255; }
      zb[i] = d; const m = 1 - haze; const lg = lit * m * g; px[i * 3] = col[0] * lg + 0.62 * haze; px[i * 3 + 1] = col[1] * lg + 0.76 * haze; px[i * 3 + 2] = col[2] * lg + 0.88 * haze;
    }
  };
  // the ground: finer near the eye
  const cx = top ? at[0] : eye[0], cz = top ? at[2] : eye[2], tc = new THREE.Color(), ground = (x0, z0, x1, z1, s, hole) => {
    const nx = Math.ceil((x1 - x0) / s), nz = Math.ceil((z1 - z0) / s), h = new Float32Array((nx + 1) * (nz + 1)); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) h[j * (nx + 1) + i] = H(x0 + i * s, z0 + j * s);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * s, z = z0 + j * s; if (hole && x >= hole[0] && x + s <= hole[2] && z >= hole[1] && z + s <= hole[3]) continue; const a = h[j * (nx + 1) + i], b = h[j * (nx + 1) + i + 1], c = h[(j + 1) * (nx + 1) + i], d = h[(j + 1) * (nx + 1) + i + 1]; if (Math.max(a, b, c, d) < -6) continue; const gx = (b - a) / s, gz = (c - a) / s; base.color(x + s / 2, z + s / 2, (a + b + c + d) / 4, 1 / Math.hypot(gx, 1, gz), tc); const cl = [tc.r, tc.g, tc.b]; tri([x, a, z], [x, c, z + s], [x + s, b, z], cl, 0); tri([x + s, b, z], [x, c, z + s], [x + s, d, z + s], cl, 0); }
  };
  if (top) ground(cx - half * 1.05, cz - half * 0.7, cx + half * 1.05, cz + half * 0.7, Math.max(0.5, half / 400)); else { const e = I.r * 1.2, n0 = [cx - 90, cz - 90, cx + 90, cz + 90].map((c) => Math.round(c / 5) * 5); ground(...n0, 0.75); const a = [I.x - e, I.z - e, I.x + e, I.z + e].map((c) => Math.round(c / 5) * 5); ground(a[0], a[1], a[2], a[3], I.r > 1000 ? 10 : 5, n0); }
  if (life && !top) { for (let i = 0; i < 60; i++) { frameBudget.begin(1000); life.update(0.5, { x: eye[0], y: Math.max(0, H(eye[0], eye[2])), z: eye[2] }); } }
  // everything the island built
  const m = new THREE.Matrix4(), v3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], ic = new THREE.Color();
  res.group.updateMatrixWorld(true);
  const each = (fn) => { res.group.traverse(fn); if (life && !top) life.group.traverse(fn); };
  each((o) => {
    if (!o.isMesh || !o.visible || /far|shadow|swash|sn-|glow|lights|lamplight/.test(o.name) || o.material.colorWrite === false || (o.userData.shadowOnly)) return;
    const plant = o.isInstancedMesh && !/field-|crop-|woodpile|trough|skep|barrow|creels|scarecrow/.test(o.name); if (flags.has('--plain') && plant) return;
    const sets = [o.geometry, o.userData.lodSplit?.mesh.geometry || o.geometry].map((g) => ({ p: g.attributes.position, c: g.attributes.color, ix: g.index, lf: g.attributes.aLf, nm: g.attributes.normal })), dbl = o.material.side === THREE.DoubleSide ? 0.4 : 0, count = o.isInstancedMesh ? o.count : 1;
    for (let q2 = 0; q2 < count; q2++) {
      let { p, c, ix, lf, nm } = sets[flags.has('--far') ? 1 : 0];
      if (o.isInstancedMesh) { o.getMatrixAt(q2, m); const e = m.elements, d = Math.hypot(e[12] - eye[0], e[14] - eye[2]); if (top ? Math.abs(e[12] - cx) > half + 8 || Math.abs(e[14] - cz) > half * 0.7 + 8 : d > 900) continue; if (d > 170 && !top) ({ p, c, ix, lf, nm } = sets[1]); if (o.instanceColor) o.getColorAt(q2, ic); else ic.set(1, 1, 1); if (life && o.parent === life.group) { const R = o.geometry.attributes.aRange.getX(q2), t = Math.min(1, Math.max(0, (d - R * 0.72) / (R * 0.28))), s = 1 - t * t * (3 - 2 * t); if (s <= 0) continue; m.scale(new THREE.Vector3(s, s, s)); } } else { m.copy(o.matrixWorld); ic.set(1, 1, 1); }
      const N = ix ? ix.count : p.count; for (let t = 0; t < N; t += 3) { const P = [0, 1, 2].map((j) => { const i = ix ? ix.getX(t + j) : t + j; v3[j].fromBufferAttribute(p, i).applyMatrix4(m); return [v3[j].x, v3[j].y, v3[j].z]; }), i0 = ix ? ix.getX(t) : t, i1 = ix ? ix.getX(t + 1) : t + 1, i2 = ix ? ix.getX(t + 2) : t + 2, cl = c ? [(c.getX(i0) + c.getX(i1) + c.getX(i2)) / 3 * ic.r, (c.getY(i0) + c.getY(i1) + c.getY(i2)) / 3 * ic.g, (c.getZ(i0) + c.getZ(i1) + c.getZ(i2)) / 3 * ic.b] : [0.6, 0.6, 0.6]; tri(P[0], P[1], P[2], cl, lf && lf.getZ(i0) > 0 ? 1 : dbl, lf && lf.getZ(i0) === 1 ? [lf.getX(i0), lf.getY(i0), lf.getX(i1), lf.getY(i1), lf.getX(i2), lf.getY(i2)] : null, lf && nm && lf.getZ(i0) === 1 ? _n.fromBufferAttribute(nm, i0).add(_n2.fromBufferAttribute(nm, i1)).add(_n2.fromBufferAttribute(nm, i2)).transformDirection(m).toArray() : null); }
    }
  });
  const boxTri = (x, y, z, hw, hh, hd, rot, cl, dbl) => { const M = S.mat(x, y, z, 0, rot, 0, hw * 2, hh * 2, hd * 2), g = S.unitBox.toNonIndexed().attributes.position; for (let t = 0; t < g.count; t += 3) { const P = [0, 1, 2].map((j) => { v3[j].fromBufferAttribute(g, t + j).applyMatrix4(M); return [v3[j].x, v3[j].y, v3[j].z]; }); tri(P[0], P[1], P[2], cl, dbl); } };
  for (const b of extra) boxTri(b.x, b.y + 1.8, b.z, b.w / 2, 2.4, b.d / 2, b.ry, [0.75, 0.6, 0.5], 0);
  if (flags.has('--land')) for (const b of res.boxes) boxTri(b.x, H(b.x, b.z) + 1.6, b.z, b.hw, 0.06, b.hd, b.rot || 0, [1, 0.05, 0.05], 0);
  // the sea
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let d; if (top) { d = eye[1]; } else { const dx = (x + 0.5 - W / 2) / k, dy = (HH / 2 - y - 0.5) / k, ry = F.y + dx * R.y + dy * U.y; if (ry >= -1e-5) continue; d = -eye[1] / ry; } if (d < zb[i]) { const deep = zb[i] === Infinity ? 1 : Math.min(1, (zb[i] - d) * (top ? 1 : 0.25) / 5); const m0 = 0.35 + 0.6 * deep; px[i * 3] = px[i * 3] * (1 - m0) + 0.06 * m0; px[i * 3 + 1] = px[i * 3 + 1] * (1 - m0) + 0.33 * m0; px[i * 3 + 2] = px[i * 3 + 2] * (1 - m0) + 0.42 * m0; } }
  const o = new Uint8Array(W * HH * 3); for (let i = 0; i < o.length; i++) o[i] = 255 * Math.pow(Math.max(0, Math.min(1, px[i])), 1 / 2.2); return o;
}
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4); return o; };
const cols = views.length > 1 ? 2 : 1, rows = Math.ceil(views.length / cols), SW = cols * W, SH = rows * HH, img = Buffer.alloc((SW * 3 + 1) * SH);
views.forEach((v, i) => { const o = render(v), ox = (i % cols) * W, oy = ((i / cols) | 0) * HH; for (let y = 0; y < HH; y++) img.set(o.subarray(y * W * 3, (y + 1) * W * 3), (oy + y) * (SW * 3 + 1) + 1 + ox * 3); });
const hd = Buffer.alloc(13); hd.writeUInt32BE(SW, 0); hd.writeUInt32BE(SH, 4); hd[8] = 8; hd[9] = 2;
writeFileSync(outFile, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(img)), chunk('IEND', Buffer.alloc(0))]));
if (life) console.log('ground life', life.stats);
console.log(`${id}: ${outFile} ${SW} x ${SH}; near ${JSON.stringify(res.stats.near)}`);
process.exit(0);
