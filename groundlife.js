// Tidewright ground life: the small growth at a walker's feet, on every island. The islands' own plants (flora.js, farmland.js) are
// instanced sets for a whole island, so there can never be enough of them to hide the ground between; from eye height that ground was
// a bare painted sheet. This draws grass, leafy weeds, flowers and small stones in a ring round the walker only, and takes what grows,
// and its colour, from the ground itself (the field's height and paint), so it needs no plan, fits any island wherever it stands and
// always matches the turf it comes out of.
//
// createGroundLife({ world, parent }) -> { group, update(dt, focus), clear(), stats }
//   The ground is dressed in cells of CELL metres, made nearest first inside the frame's build ledger (lod.js frameBudget), kept while the
//   walker is about and packed into five instanced meshes (near grass, far grass, weeds, flowers, stones) when he has moved a little.
//   Every place is a pure function of its own coordinates: the same tuft stands on the same spot each time.
//   What keeps it off: the waterline, steep rock, marked ways, colliders, docks and floors (world.walkHeight), and everything flat that is
//   drawn on the ground (paving, steps, garden beds, plinths): scan() reads that off the drawn meshes round the walker.
//   In the shader each plant shrinks away toward its own range from the walker, so nothing pops; no shadows are cast.
// growth(g, h, slope, r) is the rule of what grows, by the ground's colour; tests/land/groundlife-node.mjs checks it.
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { foliageMaterial, frond } from './foliage.js';
import { frameBudget } from './lod.js';
import { onShift } from './origin.js';
import { GROUND_WAYS } from './ground-ways.js';
import { LIVE, FOOTPATHS, distToTrail, TRAIL } from './trails.js';
import { mulberry, sm, clamp, N } from './islands/common.js';

export const LIFE = {
  on: true,
  cell: 4, step: 0.52,          // m: the cells, and the places tried inside one
  R: 40, near: 17,              // m: the ring; inside `near` everything is drawn, outside only every third plant, in a plainer model
  grow: 3,                      // m walked before the meshes are packed again
  ms: 1.2,                      // ms of building asked for in a frame
  minH: 0.55, maxSlope: 0.95,
  cap: { tuft: 3600, far: 6000, weed: 900, flower: 520, stone: 800 },
};
const V3 = THREE.Vector3, C = (h) => new THREE.Color(h);

// ───────────────────────── the plants ─────────────────────────
const blank = () => ({ rng: mulberry(4417), pos: [], col: [], sway: [], lf: [], nrm: [] });
function finish(b) {
  const g = new THREE.BufferGeometry(), f = (k, n) => g.setAttribute(k[0], new THREE.Float32BufferAttribute(b[k[1]], n));
  f(['position', 'pos'], 3); f(['color', 'col'], 3); f(['aSway', 'sway'], 1); f(['aLf', 'lf'], 3); f(['normal', 'nrm'], 3);
  g.computeBoundingSphere(); return g;
}
const v = (b, p, k, sway, n = [0, 1, 0], c = null) => { b.pos.push(p[0], p[1], p[2]); if (c) b.col.push(c.r * k, c.g * k, c.b * k); else b.col.push(k, k, k * 0.92); b.sway.push(sway); b.lf.push(0, 0, 0); b.nrm.push(...n); };
/** A blade from (x, z), leaning out along a; seg 2: a bent blade of three triangles, 1: one triangle. Its tone runs from the ground's own at the foot to lighter at the tip. */
function blade(b, x, z, a, L, w, out, seg, tone) {
  const dx = Math.sin(a), dz = Math.cos(a), sx = dz * w, sz = -dx * w, nrm = [dx * 0.25, 0.94, dz * 0.25];
  const p0 = [x - sx, -0.06, z - sz], p1 = [x + sx, -0.06, z + sz], tip = [x + dx * out, L * (1 - 0.18 * out / L), z + dz * out];
  if (seg < 2) { v(b, p0, 0.86 * tone, 0, nrm); v(b, p1, 0.86 * tone, 0, nrm); v(b, tip, 1.3 * tone, L * 0.12, nrm); return; }
  const m = 0.5, mx = x + dx * out * 0.3, mz = z + dz * out * 0.3, my = L * m, q0 = [mx - sx * 0.8, my, mz - sz * 0.8], q1 = [mx + sx * 0.8, my, mz + sz * 0.8], t1 = 1.08 * tone, s1 = L * 0.03;
  v(b, p0, 0.84 * tone, 0, nrm); v(b, p1, 0.84 * tone, 0, nrm); v(b, q1, t1, s1, nrm); v(b, p0, 0.84 * tone, 0, nrm); v(b, q1, t1, s1, nrm); v(b, q0, t1, s1, nrm);
  v(b, q0, t1, s1, nrm); v(b, q1, t1, s1, nrm); v(b, tip, 1.36 * tone, L * 0.13, nrm);
}
function tuftGeo(n, seg, wide) {   // about 0.28 m tall at scale 1, 0.3 m across
  const b = blank(), r = b.rng;
  for (let i = 0; i < n; i++) { const a = (i + r() * 0.7) / n * Math.PI * 2, d = 0.03 + r() * 0.1, L = 0.17 + r() * 0.17; blade(b, Math.sin(a) * d, Math.cos(a) * d, a + (r() - 0.5) * 0.9, L, (0.013 + r() * 0.008) * wide, 0.07 + r() * 0.15, seg, 0.92 + r() * 0.16); }
  return finish(b);
}
/** A low leafy weed: five broad leaves from one root, lying out and up (the leaf atlas's fern and paddle leaves). */
function weedGeo() {
  const b = blank(), r = b.rng, tone = new THREE.Color();
  for (let i = 0; i < 6; i++) {
    const a = (i + r() * 0.5) / 6 * Math.PI * 2, L = 0.24 + r() * 0.14, dx = Math.sin(a), dz = Math.cos(a), up = 0.12 + r() * 0.12, side = new V3(dz, 0, -dx), k = 0.95 + r() * 0.25;
    frond(b, { cen: [new V3(dx * 0.02, 0, dz * 0.02), new V3(dx * L * 0.55, up, dz * L * 0.55), new V3(dx * L, up * 0.75, dz * L)], side: [side], hw: [0.05, 0.085, 0.05], cell: i % 2 ? 'frond2' : 'fern3', col: (p, s) => tone.setScalar(k * (0.85 + 0.4 * s)), sway: (p) => p.y * 0.12 });
  }
  return finish(b);
}
/** A sprig of flowers: three thin stems with a five-petalled star each, over two blades. The instance colour is the petals'; the stems are dark enough to take it. */
function flowerGeo() {
  const b = blank(), r = b.rng, green = new THREE.Color(0.24, 0.36, 0.14), eye = new THREE.Color(1.15, 0.9, 0.35), up = [0, 1, 0];
  for (let i = 0; i < 4; i++) {
    const a = i * 1.65 + r(), d = 0.03 + r() * 0.12, x = Math.sin(a) * d, z = Math.cos(a) * d, L = 0.17 + r() * 0.13, tx = x * 1.7, tz = z * 1.7, w = 0.006;
    for (const [p, q, t] of [[[x - w, -0.05, z], [x + w, -0.05, z], [tx, L, tz]], [[x, -0.05, z + w], [x, -0.05, z - w], [tx, L, tz]]]) { v(b, p, 1, 0, up, green); v(b, q, 1, 0, up, green); v(b, t, 1, L * 0.1, up, green); }
    const R = 0.03 + r() * 0.016, a0 = r() * 6;
    for (let k = 0; k < 5; k++) { const c = a0 + k * 1.2566, P = (q, f) => [tx + Math.sin(q) * R * f, L + (f > 0.8 ? 0.012 : 0.004) - Math.cos(q) * R * 0.3 * f, tz + Math.cos(q) * R * f]; v(b, [tx, L - 0.004, tz], 0.8, L * 0.1, up, k % 2 ? null : eye); v(b, P(c - 0.62, 1), 1, L * 0.1, up); v(b, P(c + 0.62, 1), 1.08, L * 0.1, up); }
  }
  return finish(b);
}
/** Two or three small stones lying together, flat sided. */
function stoneGeo() {
  const b = blank(), r = b.rng, ico = new THREE.IcosahedronGeometry(1, 0), P = ico.attributes.position, a = new V3(), c = new V3(), d = new V3(), n = new V3();
  for (const [x, z, s] of [[0, 0, 0.1], [0.15, 0.06, 0.055]]) {
    const ry = r() * 6, cs = Math.cos(ry), sn = Math.sin(ry), sx = s * (1 + r() * 0.5), sy = s * (0.5 + r() * 0.25), at = (i, o) => { const u = P.getX(i) * sx, w = P.getZ(i) * s; return o.set(x + u * cs + w * sn, P.getY(i) * sy + sy * 0.35, z - u * sn + w * cs); };
    for (let i = 0; i < P.count; i += 3) { at(i, a); at(i + 1, c); at(i + 2, d); if ((a.y + c.y + d.y) / 3 < s * 0.12) continue; n.crossVectors(c.clone().sub(a), d.clone().sub(a)).normalize(); const k = 0.8 + 0.3 * n.y + r() * 0.08; for (const q of [a, c, d]) v(b, [q.x, q.y, q.z], k, 0, [n.x, n.y, n.z]); }
  }
  return finish(b);
}
const KINDS = ['tuft', 'far', 'weed', 'flower', 'stone'];
let GEO = null; const geos = () => (GEO ||= { tuft: tuftGeo(7, 2, 1.25), far: tuftGeo(5, 1, 2.3), weed: weedGeo(), flower: flowerGeo(), stone: stoneGeo() });

// each plant shrinks to nothing toward its own range from the walker: aRange (m)
const CENTRE = { value: new THREE.Vector3() };
function material() {
  return foliageMaterial('tw-groundlife', (sh) => {
    sh.uniforms.uLifeAt = CENTRE;
    sh.vertexShader = sh.vertexShader.replace('attribute vec3 aLf;', 'attribute vec3 aLf;\nattribute float aRange;\nuniform vec3 uLifeAt;')
      .replace('vLf = aLf;', 'vLf = aLf;\n  #ifdef USE_INSTANCING\n  transformed *= 1.0 - smoothstep(aRange * 0.72, aRange, distance(instanceMatrix[3].xz, uLifeAt.xz));\n  #endif');
  }).mat;
}

// ───────────────────────── what grows ─────────────────────────
/**
 * What the ground of colour g (r, g, b: linear) bears at height h (m) on slope (rise over run): { grass, tall, weed, flower, stone } 0..1 each.
 * Green ground bears grass, the greener the thicker; brown and dry ground thin, short grass and stones; sand scattered shells and a few blades; bare rock stones.
 */
export function growth(g, h, slope, o = {}) {
  const top = Math.max(g.r, g.g, g.b) || 1e-3, green = clamp((g.g - g.r * 0.92) / top * 3.2, 0, 1), sat = 1 - Math.min(g.r, g.g, g.b) / top;
  const sand = clamp((g.r - g.g * 1.02) / top * 5, 0, 1) * sm(0.32, 0.5, top) * (1 - green), dry = (1 - green) * (1 - sand) * sm(0.12, 0.35, sat), rock = (1 - green) * (1 - sm(0.12, 0.3, sat));
  const snow = sm(0.4, 0.54, top) * (1 - sm(0.12, 0.22, sat)) * sm(-0.01, 0.01, g.b - g.r), lie = (1 - sm(0.45, LIFE.maxSlope, slope)) * (1 - snow);   // (nothing grows through snow)
  const heath = clamp((Math.min(g.r, g.b) - g.g) / top * 4, 0, 1);   // (mauve ground is a heath in flower: thick low growth of its own colour)
  const straw = dry * sm(0.3, 0.42, top) * sm(0.6, 0.69, sat);   // bleached grass stands taller, and in seed
  o.grass = lie * clamp(straw * 0.25 + green * 1.05 + dry * 0.62 + dry * dry * sm(0.42, 0.6, sat) * 0.25 + sand * 0.07 * sm(1.0, 1.8, h) + heath * 1.2, 0, 1); o.tall = 0.55 + 0.75 * green + 0.4 * straw + 0.4 * dry; o.weed = lie * (green * 0.2 + dry * 0.05); o.flower = lie * (green * 0.12 + dry * 0.05 + sand * 0.008);
  o.stone = (1 - sm(0.8, 1.2, slope)) * (0.02 + dry * 0.1 + rock * 0.2 + sand * 0.07) * (1 - snow); o.green = green; o.sand = sand; o.rock = rock; o.dry = dry; o.heath = heath; return o;
}
/**
 * The colour a plant takes from ground painted half stone, half turf (the fjord, the skerries): rock-look.js draws such ground as green turf with stone breaking
 * through, not as the painted grey green, and grass that took the paint as it stands was grey on a green sward. The same sum as there. y: height (m).
 */
export function turfOf(c, y) {
  const top = Math.max(c.r, c.b, 1e-3), l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15, gr = (c.g - Math.max(c.r, c.b)) / Math.max(c.g, 1e-3), g = clamp(gr * 2.2, 0, 1);
  const k = clamp((g - 0.02) * 12, 0, 1) * (1 - sm(0.36, 0.48, (c.r - c.b) / top)) * sm(0.8, 2, y); if (k <= 0) return c;
  const p = clamp(g * 0.78 + Math.max(0, gr * 1.72 - 0.78), 0.4, 1), q = sm(0.5, 1, g), un = (v, t) => t * l * (1 - q) + Math.max(0, l + (v - l) / p) * q;
  return c.setRGB(c.r + (un(c.r, 0.84) - c.r) * k, c.g + (un(c.g, 1.16) - c.g) * k, c.b + (un(c.b, 0.5) - c.b) * k);
}
const hash = (a, b, c) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const PETALS = { warm: ['#fff3e0', '#ffd34a', '#f48fb0', '#ff9d5c', '#c9a0f0'], cold: ['#ffffff', '#f3b6cf', '#ffe27a', '#b9a4e6'] }, petal = (s) => PETALS[s].map(C), PC = { warm: petal('warm'), cold: petal('cold') };
const SHELL = [C('#fbf1e2'), C('#f1d3bf'), C('#e9dcc6')];

export function createGroundLife({ world, parent, cold = () => false }) {
  const G = geos(), mat = material(), group = new THREE.Group(); group.name = 'ground-life'; group.matrixAutoUpdate = false;
  const set = {};
  for (const k of KINDS) {
    const n = LIFE.cap[k], m = new THREE.InstancedMesh(G[k].clone(), mat, n); m.geometry.setAttribute('aRange', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.name = 'life-' + k; m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.raycast = () => {};
    set[k] = m; group.add(m);
  }
  parent.add(group);
  const cells = new Map(), key = (i, j) => (i + 32768) * 65536 + (j + 32768), S = LIFE.cell, NC = Math.ceil(LIFE.R / S);
  const ring = []; for (let i = -NC; i <= NC; i++) for (let j = -NC; j <= NC; j++) { const d = Math.hypot(i, j) * S; if (d < LIFE.R + S) ring.push([i, j, d]); } ring.sort((a, b) => a[2] - b[2]);
  const stats = { cells: 0, plants: 0, tris: 0, made: 0, packs: 0, ms: 0, scans: 0 };
  let px = 1e9, pz = 1e9, dirty = false, off = true;

  // ---- everything flat that is drawn on the ground: half metre squares, the two lowest up-facing surfaces of each ----
  const Q = 0.5, qk = (i, j) => (i + 65536) * 131072 + (j + 65536); let flat = new Map(), job = null, sx = 1e9, sz = 1e9, seen = '', look = 0;
  const HALF = 62;
  function meshes(x, z) {
    const out = []; let root = parent; while (root.parent) root = root.parent;
    const c = new V3(), walk = (o) => {
      if (!o.visible || o === group || /^(terrain|life-|far-|sky|ocean|isle-far|isle-cliffs|isle-swash|town-leaves|home-leaves|homestead-leaves|isle-sway)/.test(o.name)) return;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry?.attributes.position && !o.material.transparent && o.userData.life !== false) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const s = o.geometry.boundingSphere; c.copy(s.center).applyMatrix4(o.matrixWorld);
        if (s.radius < 2500 && Math.hypot(c.x - x, c.z - z) < s.radius + HALF && Math.abs(c.y) < s.radius + 400) out.push(o);
      }
      for (const k of o.children) walk(k);
    };
    walk(root); return out;
  }
  function* scan(x, z, list) {
    const next = new Map(), put = (k, y) => { const l = next.get(k); if (!l) next.set(k, [y, 1e9]); else if (y < l[0] - 0.02) { l[1] = l[0]; l[0] = y; } else if (y > l[0] + 0.02 && y < l[1]) l[1] = y; }, p = [0, 0, 0, 0, 0, 0, 0, 0, 0]; let n = 0;
    for (const o of list) {
      const A = o.geometry.attributes.position, G = o.geometry.attributes.color, green = G && !G.isInterleavedBufferAttribute && G.itemSize === 3 && G.count === A.count ? G.array : null, I = o.geometry.index, a = A.array, st = A.isInterleavedBufferAttribute ? 0 : 3, m = o.matrixWorld.elements, plain = m[0] === 1 && m[5] === 1 && m[10] === 1 && !m[12] && !m[13] && !m[14]; if (!st) continue;
      const cnt = (I ? I.count : A.count), end = Math.min(cnt, (o.geometry.drawRange.count === Infinity ? cnt : o.geometry.drawRange.start + o.geometry.drawRange.count));
      for (let t = o.geometry.drawRange.start; t + 2 < end; t += 3) {
        if (++n >= 4096) { n = 0; yield; }   // (n: triangles, and eight for each square written)
        let hit = false;
        for (let k = 0; k < 3; k++) { const q = (I ? I.array[t + k] : t + k) * 3, u = a[q], w = a[q + 1], s = a[q + 2]; if (plain) { p[k * 3] = u; p[k * 3 + 1] = w; p[k * 3 + 2] = s; } else { p[k * 3] = m[0] * u + m[4] * w + m[8] * s + m[12]; p[k * 3 + 1] = m[1] * u + m[5] * w + m[9] * s + m[13]; p[k * 3 + 2] = m[2] * u + m[6] * w + m[10] * s + m[14]; } if (Math.abs(p[k * 3] - x) < HALF && Math.abs(p[k * 3 + 2] - z) < HALF) hit = true; }
        if (!hit) continue;
        if (green) { const q = (I ? I.array[t] : t) * 3, r = green[q], g = green[q + 1], b = green[q + 2]; if (g > r * 1.18 && g > b * 1.7) continue; }   // a verge laid as turf (town-kit.js) is no floor: the grass grows through it
        const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2], bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz); if (ny < l * 0.6 || l < 1e-5) continue;   // up-facing only
        const x0 = Math.min(p[0], p[3], p[6]), x1 = Math.max(p[0], p[3], p[6]), z0 = Math.min(p[2], p[5], p[8]), z1 = Math.max(p[2], p[5], p[8]); if ((x1 - x0) * (z1 - z0) > 900) continue;
        const i0 = Math.floor(x0 / Q), i1 = Math.floor(x1 / Q), j0 = Math.floor(z0 / Q), j1 = Math.floor(z1 / Q), y = (p[1] + p[4] + p[7]) / 3; n += 8 * (i1 - i0 + 1) * (j1 - j0 + 1);
        if (i1 - i0 < 2 && j1 - j0 < 2) { for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) put(qk(i, j), y); continue; }
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {   // the squares the triangle reaches (its own plane's height there)
          const u = clamp((i + 0.5) * Q, x0, x1), w = clamp((j + 0.5) * Q, z0, z1), d = ny, e1 = ((u - p[0]) * bz - (w - p[2]) * bx) / -d, e2 = ((w - p[2]) * ax - (u - p[0]) * az) / -d; if (e1 < -0.3 || e2 < -0.3 || e1 + e2 > 1.3) continue;
          put(qk(i, j), p[1] - ((u - p[0]) * nx + (w - p[2]) * nz) / ny);
        }
      }
    }
    flat = next; stats.scans++;
    for (const c of cells.values()) c.old = true; dirty = true;   // looked at again, nearest first
  }
  const laid = (x, z, y) => { const l = flat.get(qk(Math.floor(x / Q), Math.floor(z / Q))); return !!l && ((l[0] > y - 0.1 && l[0] < y + 1.4) || (l[1] > y - 0.1 && l[1] < y + 1.4)); };

  // ---- one cell ----
  const hs = new Float32Array(36), pc = Array.from({ length: 9 }, () => new THREE.Color()), gc = new THREE.Color(), o = {}, tc = new THREE.Color();
  function make(i, j) {
    const x0 = i * S, z0 = j * S, F = world.field, out = { tuft: [], far: [], weed: [], flower: [], stone: [], old: false }; stats.made++;
    const mid = world.groundAt(x0 + S / 2, z0 + S / 2); if (mid == null || mid < -1.5) return out;
    let hi = -99; for (let b = 0; b < 6; b++) for (let a = 0; a < 6; a++) { const h = world.groundAt(x0 + (a - 0.5) * S / 4, z0 + (b - 0.5) * S / 4) ?? -9; hs[b * 6 + a] = h; if (h > hi) hi = h; } if (hi < LIFE.minH) return out;
    const H = (x, z) => { const u = clamp((x - x0) / S * 4 + 0.5, 0, 4.999), w = clamp((z - z0) / S * 4 + 0.5, 0, 4.999), a = u | 0, b = w | 0, f = u - a, g = w - b, k = b * 6 + a; return (hs[k] * (1 - f) + hs[k + 1] * f) * (1 - g) + (hs[k + 6] * (1 - f) + hs[k + 7] * f) * g; };
    for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) { const x = x0 + a * S / 2, z = z0 + b * S / 2, h = H(x, z), gx = (H(x + 0.8, z) - H(x - 0.8, z)) / 1.6, gz = (H(x, z + 0.8) - H(x, z - 0.8)) / 1.6; F.paint(x, z, h, 1 / Math.sqrt(1 + gx * gx + gz * gz), pc[b * 3 + a]); }
    const cx = x0 + S / 2, cz = z0 + S / 2, ways = []; for (const m of [LIVE, FOOTPATHS]) for (const l of m.values()) for (const T of l) if (distToTrail(T, cx, cz) < TRAIL.hw + 4) ways.push(T);
    const obs = [...(world.obstaclesNear(cx, cz, S) || [])], box = [...(world.boxesNear(cx, cz, S + 6) || [])], wind = cold(), n = Math.round(S / LIFE.step), ds = S / n;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const ia = i * n + a, jb = j * n + b, r1 = hash(ia, jb, 1), r2 = hash(ia, jb, 2), r3 = hash(ia, jb, 3), r4 = hash(ia, jb, 4), r5 = hash(ia, jb, 5), x = x0 + (a + r1) * ds, z = z0 + (b + r2) * ds, y = H(x, z); if (y < LIFE.minH) continue;
      const u = (x - x0) / S * 2, w = (z - z0) / S * 2, ka = Math.min(1, u | 0), kb = Math.min(1, w | 0), f = u - ka, g = w - kb, q = kb * 3 + ka;
      gc.copy(pc[q]).lerp(pc[q + 1], f); tc.copy(pc[q + 3]).lerp(pc[q + 4], f); gc.lerp(tc, g);
      const slope = Math.hypot(H(x + 0.6, z) - H(x - 0.6, z), H(x, z + 0.6) - H(x, z - 0.6)) / 1.2; if (slope > 1.2) continue;
      growth(gc, y, slope, o);
      const patch = 0.5 + 0.5 * N(x * 0.13 + 3, z * 0.13 - 5), pf = 0.5 + 0.5 * N(x * 0.07 - 11, z * 0.07 + 4);   // grass stands in thicker and thinner patches, flowers in drifts
      let kind = null; const t = r3, gk = Math.min(1, o.grass * (0.35 + 0.95 * sm(0.2, 0.7, patch) + 0.6 * o.heath));
      const pw = o.weed * sm(0.35, 0.75, 1 - patch) * 2, pq = o.flower * sm(0.5, 0.8, pf) * 2.6, ps = o.stone * (0.5 + sm(0.55, 0.8, 1 - pf) * 1.6);
      if (t < pq) kind = 'flower'; else if (t < pq + pw) kind = 'weed'; else if (t < pq + pw + ps) kind = 'stone'; else if (t < pq + pw + ps + gk * (1 - pq - pw - ps)) kind = 'tuft'; else continue;
      // what is in the way
      let stop = false; for (const T of ways) if (distToTrail(T, x, z) < TRAIL.hw + (kind === 'stone' ? -0.1 : 0.12 + r4 * 0.35)) { stop = true; break; } if (stop) continue;
      if (GROUND_WAYS.at(x, z) < (kind === 'stone' ? -0.2 : 0.1 + r4 * 0.3)) continue;   // (a way that is in no trail list: Brightwater's)
      for (const q2 of obs) if (!q2.bush && (q2.x - x) ** 2 + (q2.z - z) ** 2 < (q2.r + 0.08) ** 2) { stop = true; break; } if (stop) continue;
      for (const q2 of box) { const dx = x - q2.x, dz = z - q2.z, c = Math.cos(q2.rot || 0), s = Math.sin(q2.rot || 0); if (Math.abs(dx * c - dz * s) < q2.hw + 0.1 && Math.abs(dx * s + dz * c) < q2.hd + 0.1) { stop = true; break; } } if (stop) continue;
      if (laid(x, z, y) || laid(x + 0.2, z, y) || laid(x, z + 0.2, y) || laid(x - 0.2, z, y) || laid(x, z - 0.2, y)) continue;
      const top = world.walkHeight(x, z); if (top != null && top > (world.groundAt(x, z) ?? y) + 0.05) continue;
      const far = r5 < 0.36, range = far ? LIFE.R * (0.8 + 0.2 * r4) : LIFE.near * (0.72 + 0.28 * r4), ry = r4 * 6.283;
      let s = 0.8 + r5 * 0.5, low = 1, lean = 0; tc.copy(turfOf(gc, y));
      if (kind === 'tuft') { s = (0.72 + 0.6 * r1) * o.tall * (0.75 + 0.6 * patch); tc.multiplyScalar(0.98 + 0.16 * r2);
        if (wind) {   // the cold coast: short grass combed over by the wind, bleached straw among it, most on the open rises
          const l = tc.r * 0.3 + tc.g * 0.55 + tc.b * 0.15, k = clamp((r2 - 0.45) * 1.6, 0, 1) * (0.45 + 0.55 * (1 - patch)); lean = 0.25 + 0.45 * r1; low = 0.72 + 0.3 * patch; tc.setRGB(tc.r + (l * 1.75 - tc.r) * k, tc.g + (l * 1.4 - tc.g) * k, tc.b + (l * 0.72 - tc.b) * k);
        } if (o.heath > 0.15) { if (r2 < 0.4) tc.setRGB(0.13 + 0.05 * r1, 0.19 + 0.05 * r1, 0.06); else tc.setRGB(tc.r * (1.1 + 0.5 * r1), tc.g * (0.95 + 0.4 * r1), tc.b * (1.15 + 0.5 * r1)); s *= 1.75 + 0.6 * r5; low = 0.55; } /* low, wide sprigs, green ones among them */ if (o.sand > 0.5) { tc.setRGB(0.36, 0.42, 0.16); s *= 1.1; } }
      else if (kind === 'weed') { s = 0.75 + 0.8 * r1 * r1; tc.setRGB(gc.r * 0.8, gc.g * 1.0, gc.b * 0.85); }
      else if (kind === 'flower') { const L = wind ? PC.cold : PC.warm; tc.copy(L[(clamp(0.5 + 0.9 * N(x * 0.05 + 2, z * 0.05), 0, 0.999) * L.length) | 0]).multiplyScalar(0.9 + r1 * 0.15); s = 0.85 + 0.5 * r1; }
      else if (o.sand > 0.5) { if (r2 < 0.55) tc.copy(SHELL[(r1 * 3) | 0]); else tc.multiplyScalar(0.72 + 0.3 * r1); s = 0.3 + 0.5 * r1 * r1; }
      else { const m = (gc.r + gc.g + gc.b) / 3; tc.setRGB(gc.r * 0.35 + m * 0.75, gc.g * 0.35 + m * 0.75, gc.b * 0.3 + m * 0.75).multiplyScalar(0.9 + 0.35 * r2); s = 0.45 + 1.1 * r1 * r1; }
      out[kind].push(x, y, z, ry, s, s * low * (0.85 + 0.35 * r2), tc.r, tc.g, tc.b, range, lean);
    }
    return out;
  }
  // ---- packing ----
  function pack(cx, cz) {
    const n = { tuft: 0, far: 0, weed: 0, flower: 0, stone: 0 }, ci = Math.floor(cx / S), cj = Math.floor(cz / S); stats.packs++;
    for (const [i, j, d] of ring) {
      const c = cells.get(key(ci + i, cj + j)); if (!c) continue;
      for (const k of ['tuft', 'weed', 'flower', 'stone']) {
        const l = c[k];
        for (let q = 0; q < l.length; q += 11) {
          const dd = Math.hypot(l[q] - cx, l[q + 2] - cz); if (dd > l[q + 9] + LIFE.grow + 1) continue;
          const kk = k === 'tuft' && dd > LIFE.near - 1 ? 'far' : k, at = n[kk]; if (at >= LIFE.cap[kk]) continue; n[kk] = at + 1;
          const m = set[kk], a = m.instanceMatrix.array, e = at * 16, cs = Math.cos(l[q + 3]), sn = Math.sin(l[q + 3]), s = l[q + 4], sy = l[q + 5];
          a[e] = cs * s; a[e + 1] = 0; a[e + 2] = -sn * s; a[e + 3] = 0; a[e + 4] = sy * 0.83 * l[q + 10]; a[e + 5] = sy; a[e + 6] = sy * -0.56 * l[q + 10]; a[e + 7] = 0; a[e + 8] = sn * s; a[e + 9] = 0; a[e + 10] = cs * s; a[e + 11] = 0; a[e + 12] = l[q]; a[e + 13] = l[q + 1]; a[e + 14] = l[q + 2]; a[e + 15] = 1;
          const h = m.instanceColor.array; h[at * 3] = l[q + 6]; h[at * 3 + 1] = l[q + 7]; h[at * 3 + 2] = l[q + 8]; m.geometry.attributes.aRange.array[at] = l[q + 9];
        }
      }
    }
    stats.plants = 0; stats.tris = 0;
    for (const k of KINDS) { const m = set[k]; m.count = n[k]; m.visible = n[k] > 0; stats.plants += n[k]; stats.tris += n[k] * m.geometry.attributes.position.count / 3; for (const [b, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3], [m.geometry.attributes.aRange, 1]]) { b.clearUpdateRanges(); b.addUpdateRange(0, n[k] * w); b.needsUpdate = true; } }
    px = cx; pz = cz; dirty = false;
  }
  function hide() { if (off) return; off = true; for (const k of KINDS) { set[k].visible = false; set[k].count = 0; } px = pz = 1e9; }
  function clear() { cells.clear(); flat = new Map(); job = null; sx = sz = 1e9; seen = ''; hide(); }
  onShift(() => clear(), 'ground life');
  function work(ms, fx, fz) {
    const t0 = performance.now();
    // the drawn floors first: a new place, or new meshes about (an island or a town that has just been built)
    if (job) { while (performance.now() - t0 < ms) if (job.next().done) { job = null; break; } }
    if (job) return;
    const ci = Math.floor(fx / S), cj = Math.floor(fz / S);
    for (const [i, j] of ring) { if (performance.now() - t0 > ms) return; const k = key(ci + i, cj + j), c = cells.get(k); if (c && !c.old) continue; cells.set(k, make(ci + i, cj + j)); dirty = true; }
  }
  let since = 0;
  function update(dt, f) {
    const up = LIFE.on && f && f.y > TIDE.y - 0.8 && world.groundAt(f.x, f.z) > -2.2;
    if (!up) { hide(); return; }
    off = false; CENTRE.value.set(f.x, f.y, f.z);
    look -= dt; if (look <= 0 && !job) {   // twice a second: is there anything new to read?
      look = 0.5; const far = Math.hypot(f.x - sx, f.z - sz) > HALF - LIFE.R - 4, list = meshes(f.x, f.z), id = list.map((m) => m.geometry.id).join();
      if (far || id !== seen) { sx = f.x; sz = f.z; seen = id; job = scan(f.x, f.z, list); }
    }
    const t0 = performance.now(); frameBudget.run('ground life', LIFE.ms, (ms) => work(ms, f.x, f.z));
    since += dt; if (Math.hypot(f.x - px, f.z - pz) > LIFE.grow || (dirty && since > 0.25)) { pack(f.x, f.z); since = 0; }
    if (cells.size > 900) for (const [k] of cells) { const i = Math.floor(k / 65536) - 32768, j = k % 65536 - 32768; if (Math.hypot((i + 0.5) * S - f.x, (j + 0.5) * S - f.z) > LIFE.R + 30) cells.delete(k); }
    stats.cells = cells.size; stats.ms = performance.now() - t0;
  }
  return { group, update, clear, stats, set, make, laid };
}
