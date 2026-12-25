// Tidewright: Gullhaven drawn by parts. The near town is one long list of triangles (town-kit.js writes it, town.js makes it one
// buffer); drawn whole from anywhere it was the largest thing in every harbour view, even with your back to it. This module puts the
// same triangles in another order, so that the card can leave some out:
//   by area     the town falls into seven areas (AREAS). Each is a mesh of its own over a stretch of the one buffer, with its own
//               sphere, so what is behind you is not drawn.
//   by size     inside an area the body comes first (walls, roofs, paving, hedges: whatever closes a surface), then the small things,
//               the farthest seen first: window bars, flowers, floats, hinges, scrapers. Each of them has the distance at which it is
//               too small to see (seenTo), and the area draws its stretch only as far as those that are still seen. No second mesh, no
//               second draw: one number changes. The distances differ a little from piece to piece, and there are many steps, so no
//               two flowers of a bed go at once.
// The kit notes a small piece as it writes it (Poly.box and Poly.lathe, only into a target that has a `det` list): a box or a
// turned piece is a thing standing on or against something, never a surface with nothing behind it. Quads are never noted.
//
//   splitSolid(b, frame, over)      generator: { whole, chunks, tier }: the town's geometry, its meshes' stretches, the step of each triangle (as written)
//   splitLamp(lampGeo, tier, frame) the same for the lamplight on it: a piece of light goes with the triangle it lies on
//   createLod(chunks)               .update(camera, px): sets what each area draws; no allocation
import * as THREE from 'three';

// How small is too small, for the game's lens (38 degrees up and down) on 1080 lines: a metre at d metres is LENS / d pixels.
const LENS = 540 / Math.tan(19 * Math.PI / 180);
export const LOD = {
  long: 3.2,        // a piece whose longest side is under this many pixels is a speck ...
  wide: 0.6,        // ... and one whose width is under this is a hair (a window bar, a rope): it only tints what is behind it
  near: 60, far: 420,   // nothing goes nearer than this; what is seen farther than that stays for good (m)
  steps: 16,        // the distances between them, each a seventh farther than the last
  slack: 0.03,      // a step is taken this much later than its distance, going and coming, so standing on the edge does not flicker
};
const RATIO = Math.log(LOD.far / LOD.near) / (LOD.steps - 1);
/** The distance (m) of each step: a piece of step s (1 to steps) is drawn within REACH[s]; step 0 is the body, always drawn. Nearer steps come later. */
export const REACH = Float64Array.from({ length: LOD.steps + 1 }, (_, s) => (s ? LOD.far * Math.exp(-RATIO * (s - 1)) : Infinity));

/** How far off a piece with these sides (m) can still be seen (m). */
export function seenTo(sx, sy, sz) {
  const a = Math.max(sx, sy, sz), c = Math.min(sx, sy, sz), b = sx + sy + sz - a - c;
  return Math.min(a * LENS / LOD.long, b * LENS / LOD.wide);
}
/** Note the piece written from index p0 of the target's positions on: its triangles, and how far it is seen. */
export function noteSmall(L, p0, sx, sy, sz) {
  const d = seenTo(sx, sy, sz); if (d < LOD.far * 1.15) L.det.push(p0 / 9, L.pos.length / 9, d);
}
const stepOf = (d) => (d >= LOD.far ? 0 : d <= LOD.near ? LOD.steps : 1 + Math.floor(Math.log(LOD.far / d) / RATIO));   // (never nearer than its own distance)
const fract = (x) => x - Math.floor(x);

// The areas, in the harbour frame (town-plan.js: u out to sea, v across). The cuts run between the houses.
export const AREAS = ['trail', 'quay', 'west', 'tavern', 'east', 'combe', 'school'];
function areaAt(u, v) {
  if (v > 88) return 0;                          // the trail and the lookout
  if (u < -56) return 6;                         // the combe above the square, with the school
  if (u < -9) return 5;                          // the combe's foot and the square
  if (v > 0) return 4;                           // the east bank
  return u > 55 ? 1 : u > 27 ? 2 : 3;            // the quay with the office and the market; cannery and chandlery; tavern and the hard
}
const LAMP_AREA = [2, 0, 0, 0, 2, 1, 1];         // the lamplight in three: the west bank, the combe, the east bank and the trail
const KEYS = LOD.steps + 1;

/**
 * Where each key (area x steps) starts when the triangles go in the order of their keys; those of one key keep the order they had:
 * a face that lies on another in the same area and step is still drawn after it.
 */
function countOut(keys, nArea) {
  const n = new Uint32Array(nArea * KEYS + 1); for (let t = 0; t < keys.length; t++) n[keys[t] + 1]++;
  for (let k = 0; k < nArea * KEYS; k++) n[k + 1] += n[k];
  return n;
}
const _b = new Float64Array(7);   // a stretch's box, and the square of its sphere's radius
/** The box of vertices [i0, i1) of P into _b, and how far (squared) the farthest of them is from its middle. A plain function, called a run at a time: the engine makes it fast. */
function boxRun(P, i0, i1) { let x0 = _b[0], y0 = _b[1], z0 = _b[2], x1 = _b[3], y1 = _b[4], z1 = _b[5]; for (let i = i0; i < i1; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; } _b[0] = x0; _b[1] = y0; _b[2] = z0; _b[3] = x1; _b[4] = y1; _b[5] = z1; }
function farRun(P, i0, i1) { const cx = (_b[0] + _b[3]) / 2, cy = (_b[1] + _b[4]) / 2, cz = (_b[2] + _b[5]) / 2; let r = _b[6]; for (let i = i0; i < i1; i += 3) { const dx = P[i] - cx, dy = P[i + 1] - cy, dz = P[i + 2] - cz, q = dx * dx + dy * dy + dz * dz; if (q > r) r = q; } _b[6] = r; }
/** The stretches: one geometry an area over the shared arrays, its sphere and box, and how many vertices it draws at each step. */
function* stretches(whole, start, nArea, names, over) {
  const out = [], P = whole.attributes.position.array, RUN = 9 * 2048;
  for (let a = 0; a < nArea; a++) {
    const t0 = start[a * KEYS], t1 = start[(a + 1) * KEYS]; if (t1 === t0) continue;
    const g = new THREE.BufferGeometry(); for (const k in whole.attributes) g.setAttribute(k, whole.attributes[k]);
    _b.fill(Infinity, 0, 3); _b.fill(-Infinity, 3, 6); _b[6] = 0;   // (nothing gives way inside an area: _b is shared)
    for (let i = t0 * 9; i < t1 * 9; i += RUN) boxRun(P, i, Math.min(t1 * 9, i + RUN));
    for (let i = t0 * 9; i < t1 * 9; i += RUN) farRun(P, i, Math.min(t1 * 9, i + RUN));
    const box = g.boundingBox = new THREE.Box3(new THREE.Vector3(_b[0], _b[1], _b[2]), new THREE.Vector3(_b[3], _b[4], _b[5]));
    g.boundingSphere = new THREE.Sphere(box.getCenter(new THREE.Vector3()), Math.sqrt(_b[6]) + 1e-3);
    const upTo = Uint32Array.from({ length: KEYS }, (_, s) => (start[a * KEYS + s + 1] - t0) * 3);   // vertices, with every step up to s
    g.setDrawRange(t0 * 3, upTo[KEYS - 1]);
    out.push({ name: names[a], geo: g, first: t0, tris: t1 - t0, upTo, box, step: KEYS - 1 });
    if (over()) yield 'mesh:chunks';
  }
  return out;
}

/** The town's solid mesh: b the kit's target (pos, col, det), frame the harbour's { hx, hz, ax, az, px, pz }. Yields when over() says the step's time is up. */
export function* splitSolid(b, frame, over = () => false) {
  const P = b.pos, C = b.col, D = b.det || [], n = P.length / 9, tier = new Uint8Array(n), keys = new Uint8Array(n);
  for (let i = 0; i < D.length; i += 3) { const s = stepOf(D[i + 2] * (0.86 + 0.28 * fract(Math.sin(i * 12.9898) * 43758.5453))); if (s) tier.fill(s, D[i], D[i + 1]); }
  for (let t = 0; t < n; t += 4096) { keyRun(P, t, Math.min(n, t + 4096), frame, keys, tier, null, null); if (over()) yield 'mesh:sort'; }
  const start = countOut(keys, AREAS.length); if (over()) yield 'mesh:sort'; const at = start.slice(), whole = new THREE.BufferGeometry();
  const leaf = b.lf && b.lf.length ? b.geometry() : null;   // (leaf cards bring normals and an attribute of their own: made as before, then put in order)
  if (leaf) {
    const to = new Uint32Array(n); for (let t = 0; t < n; t++) to[t] = at[keys[t]]++;
    for (const k in leaf.attributes) { const A = leaf.attributes[k], w = A.itemSize * 3, o = new Float32Array(A.array.length); for (let t = 0; t < n; t++) for (let j = 0; j < w; j++) o[to[t] * w + j] = A.array[t * w + j]; whole.setAttribute(k, new THREE.BufferAttribute(o, A.itemSize)); yield 'mesh:pos'; }
    leaf.dispose();
  } else {
    const pa = new Float32Array(n * 9); if (over()) yield 'mesh:pos'; const ca = new Float32Array(n * 9); if (over()) yield 'mesh:pos'; const na = new Float32Array(n * 9);
    for (let t = 0; t < n; t += 4096) { putRun(P, C, keys, at, t, Math.min(n, t + 4096), pa, ca, na); if (over()) yield 'mesh:pos'; }
    whole.setAttribute('position', new THREE.BufferAttribute(pa, 3)); whole.setAttribute('color', new THREE.BufferAttribute(ca, 3)); whole.setAttribute('normal', new THREE.BufferAttribute(na, 3));
  }
  if (over()) yield 'mesh:chunks';
  return { whole, chunks: yield* stretches(whole, start, AREAS.length, AREAS, over), tier };
}
/** The step of a piece of light that lies on the ground itself (a lamp's pool, cut small where the ground bends): from its own three sides. */
function poolStep(P, i) {
  const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2], bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2];
  const l = Math.sqrt(Math.max(ax * ax + ay * ay + az * az, bx * bx + by * by + bz * bz, (ax - bx) ** 2 + (ay - by) ** 2 + (az - bz) ** 2)) || 1e-6;
  const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; return stepOf(seenTo(l, Math.sqrt(nx * nx + ny * ny + nz * nz) / l, 0));
}
/** The keys of triangles [t0, t1), by where their middle is: src (the lamplight) names the town's triangle whose step each takes. */
function keyRun(P, t0, t1, frame, keys, tier, src, group) {
  const hx = frame.hx, hz = frame.hz, ax = frame.ax, az = frame.az, px = frame.px, pz = frame.pz;
  for (let t = t0; t < t1; t++) {
    const i = t * 9, x = (P[i] + P[i + 3] + P[i + 6]) / 3 - hx, z = (P[i + 2] + P[i + 5] + P[i + 8]) / 3 - hz, a = areaAt(x * ax + z * az, x * px + z * pz), q = src ? src[t] : t;
    keys[t] = (group ? group[a] : a) * KEYS + (q < 0 ? poolStep(P, i) : tier[q]);
  }
}
/** Triangles [t0, t1) into their places, with the face's normal at each corner (three vertices a face, none shared). */
function putRun(P, C, keys, at, t0, t1, pa, ca, na) {
  for (let t = t0; t < t1; t++) {
    const i = t * 9, o = at[keys[t]]++ * 9;
    for (let k = 0; k < 9; k++) { pa[o + k] = P[i + k]; ca[o + k] = C[i + k]; }
    if (!na) continue;
    // (as Builder.geometry: the edges from the second corner, in the precision of the array)
    const bx = pa[o + 3], by = pa[o + 4], bz = pa[o + 5], cx = pa[o + 6] - bx, cy = pa[o + 7] - by, cz = pa[o + 8] - bz, x = pa[o] - bx, y = pa[o + 1] - by, z = pa[o + 2] - bz;
    let nx = cy * z - cz * y, ny = cz * x - cx * z, nz = cx * y - cy * x; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx *= 1 / l; ny *= 1 / l; nz *= 1 / l;
    for (let k = 0; k < 9; k += 3) { na[o + k] = nx; na[o + k + 1] = ny; na[o + k + 2] = nz; }
  }
}
/** The lamplight ({ pos, col, src: the town's triangle each piece lies on, or -1 for the open ground and the doors }) in the same way. */
export function* splitLamp(lamp, tier, frame, over = () => false) {
  const P = lamp.pos, n = P.length / 9, keys = new Uint8Array(n);
  for (let t = 0; t < n; t += 4096) { keyRun(P, t, Math.min(n, t + 4096), frame, keys, tier, lamp.src, LAMP_AREA); if (over()) yield 'lamplight:sort'; }
  const start = countOut(keys, 3), at = start.slice(), whole = new THREE.BufferGeometry(), pa = new Float32Array(n * 9), ca = new Float32Array(n * 9);
  for (let t = 0; t < n; t += 4096) { putRun(P, lamp.col, keys, at, t, Math.min(n, t + 4096), pa, ca, null); if (over()) yield 'lamplight:sort'; }
  whole.setAttribute('position', new THREE.BufferAttribute(pa, 3)); whole.setAttribute('color', new THREE.BufferAttribute(ca, 3));
  return { whole, chunks: yield* stretches(whole, start, 3, ['west', 'combe', 'east'], over) };
}

/** What each stretch draws, by how far the camera is from its box (nothing of it is nearer than that). */
export function createLod(chunks) {
  const all = KEYS - 1;
  return {
    chunks,
    /** lines: how many pixel lines the picture has. A longer lens or a finer screen sees the same thing from farther off. */
    update(camera, lines = 1080) {
      const p = camera.position, k = (540 * camera.projectionMatrix.elements[5] / LENS) * Math.max(1, lines / 1080);
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i], b = c.box, dx = Math.max(b.min.x - p.x, 0, p.x - b.max.x), dy = Math.max(b.min.y - p.y, 0, p.y - b.max.y), dz = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) / k; let s = c.step;
        while (s > 0 && d > REACH[s] * (1 + LOD.slack)) s--;
        while (s < all && d < REACH[s + 1] * (1 - LOD.slack)) s++;
        if (s !== c.step) { c.step = s; c.geo.drawRange.count = c.upTo[s]; }
      }
    },
    whole() { for (const c of chunks) { c.step = all; c.geo.drawRange.count = c.upTo[all]; } },
  };
}
