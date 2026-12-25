// Tidewright cliff faces (terrain pass): the same chalk or rock faces as shore.js cliffMesh, laid along the coast contour,
// but without the saw teeth. The old builder decided column by column whether the shore was a cliff, so where the test
// flickered on and off (beside a bay, on a shoulder) it drew runs of one or two full-height columns: triangular spikes.
// Here every column is decided first, short gaps are filled, runs shorter than minRun are dropped, the top is smoothed along
// the run, and the first and last few columns sink into the hillside, so a face starts and ends as a ramp. Rows carry strata:
// a ledge every few rows instead of a per-row zigzag.
//   cliffFaces(lines, H, opts) -> generator yielding while it works, returns a Mesh or null (same options as cliffMesh,
//   plus minRun, gap, taper, ledge, apron (how far the foot leans out, m), soft (0..1, how smooth the shading is))
//   The strata are drawn per pixel by strataMaterial at true heights; softenNormals blends facet normals toward smooth ones.
import * as THREE from 'three';
import { Builder, inland, C } from './shore.js';
import { makeToonMaterial } from './shared.js';
import { rockV2, rockUniforms, STONE_HEAD, FACE_FRAG2 } from './rock-look.js';
import { N, mix, sm, resample } from './islands/common.js';

const NOPACE = { due: () => false, resume() {} };
const V3 = THREE.Vector3;

const CHALK = { bands: ['#d9d4c6', '#efeadc', '#c8c2b2', '#f4f0e4'], foot: '#9a948a' };   // the default faces: Gullhaven's chalk
/** The prewarm (performance package E): the chalk faces' material (Gullhaven's cliffs, near and far), for the loading card. */
export function chalkMaterial() { return strataMaterial(CHALK.bands.map(C), C(CHALK.foot)); }

export function* cliffFaces(lines, H, opts = {}) {
  const pace = opts.pace ?? NOPACE;
  const ds = opts.ds ?? 3, minTop = opts.minTop ?? 4, jag = opts.jag ?? 0.7, rows = opts.rows ?? 7, seed = opts.seed ?? 1;
  const minRun = opts.minRun ?? 5, gap = opts.gap ?? 3, taper = opts.taper ?? 4, ledge = opts.ledge ?? 0.55;
  const bands = (opts.bands ?? CHALK.bands).map(C), lip = C(opts.lip ?? '#7aa85a'), foot = C(opts.foot ?? CHALK.foot);
  const b = new Builder(seed), n = [0, 0], tc = new THREE.Color();
  for (const L of lines) {
    const pts = resample(L.pts, ds, L.closed), np = pts.length;
    if (np < 3) continue;
    // 1. per point: is it a cliff, how high, how far inland is the top
    const ok = new Uint8Array(np), top = new Float32Array(np), dTop = new Float32Array(np), nx = new Float32Array(np), nz = new Float32Array(np);
    for (let i = 0; i < np; i++) {
      const [x, z] = pts[i]; inland(H, x, z, n, 1.2); nx[i] = n[0]; nz[i] = n[1];
      let tp = 0, dt = 0, last = H(x, z), steepRun = 0;
      for (let s = 1; s <= (opts.maxRun ?? 30); s += 1) { const h = H(x + n[0] * s, z + n[1] * s); if (h - last < (opts.steep ?? 0.75) && s > 2) break; if (h - last >= 1) steepRun += Math.floor(h - last); tp = h; dt = s; last = h; }
      if (opts.maxTop) tp = Math.min(tp, opts.maxTop);
      top[i] = tp; dTop[i] = dt;
      ok[i] = tp >= minTop && steepRun >= 2   // steepRun: metres climbed in steps of a metre or more (a wall that rises in one step counts in full)
        && !(opts.skip && opts.skip(x, z)) ? 1 : 0;
      if (pace.due()) { yield; pace.resume(); }
    }
    // 2. fill short gaps, then find runs (a closed line wraps)
    const at = (i) => (L.closed ? ((i % np) + np) % np : i);
    for (let i = 0; i < np; i++) if (!ok[i]) {
      let a = i; while (a > i - gap - 1 && (L.closed || a > 0) && !ok[at(a - 1)]) a--;
      let c = i; while (c < i + gap + 1 && (L.closed || c < np - 1) && !ok[at(c + 1)]) c++;
      const before = (L.closed || a > 0) && ok[at(a - 1)], after = (L.closed || c < np - 1) && ok[at(c + 1)];
      if (before && after && c - a + 1 <= gap) for (let k = a; k <= c; k++) { const q = at(k); ok[q] = 2; top[q] = mix(top[at(a - 1)], top[at(c + 1)], (k - a + 1) / (c - a + 2)); dTop[q] = Math.max(dTop[at(a - 1)], dTop[at(c + 1)]); }
    }
    const runs = [];
    if (L.closed && ok.every((v) => v)) runs.push({ s: 0, len: np, loop: true });
    else {
      let s0 = 0; if (L.closed) { while (s0 < np && ok[s0]) s0++; }   // start just after a gap so no run is split at the seam
      for (let k = 0; k < np; k++) {
        const i = at(s0 + k); if (!ok[i]) continue;
        let len = 0; while (len < np && ok[at(s0 + k + len)] && (L.closed || s0 + k + len < np)) len++;
        runs.push({ s: s0 + k, len }); k += len - 1;
      }
    }
    // 3. build each run: smoothed top, tapered ends
    for (const R of runs) {
      if (R.len < minRun) continue;
      const tops = []; for (let k = 0; k < R.len; k++) tops.push(top[at(R.s + k)]);
      for (let it = 0; it < 3; it++) for (let k = 1; k < R.len - 1; k++) tops[k] = (tops[k - 1] + tops[k] * 2 + tops[k + 1]) / 4;
      let prevCol = null;
      const cnt = R.loop ? R.len + 1 : R.len;
      for (let k = 0; k < cnt; k++) {
        const i = at(R.s + k), [x, z] = pts[i]; n[0] = nx[i]; n[1] = nz[i];
        const kk = k % R.len, tp = tops[kk], dt = dTop[i];
        const end = R.loop ? 1 : Math.min(1, (kk + 0.5) / taper, (R.len - 0.5 - kk) / taper);   // 0 at the ends of a run, 1 inside
        const col = [];
        for (let r = 0; r <= rows; r++) {
          const f = opts.cap && r < rows ? (r / (rows - 1)) * (1 - opts.cap) : r / rows, y = mix(-2.5, tp + 0.25, f);
          let s = 0; for (let q = 0; q <= dt; q += 0.5) { if (H(x + n[0] * q, z + n[1] * q) >= y) { s = q; break; } s = q; }
          const strata = (r % 3 === 1 ? ledge : 0) + jag * (0.5 + 0.5 * N(x * 0.05 + r * 0.9 + seed, z * 0.05 - r * 0.7));
          // the foot leans out (up to opts.apron metres at the waterline) so the coarser streamed ground, whose triangles bridge from the sea
          // floor to the cliff top, cannot poke out in front of the face as grey teeth
          const out = (0.9 + strata + (r === rows ? -0.6 : 0) + (opts.apron ?? 2.5) * (1 - sm(-1, 7, y))) * sm(0, 1, end);
          col.push(new V3(x + n[0] * (s - out), y + 0.2 * N(x * 0.2 + r, z * 0.2), z + n[1] * (s - out)));
        }
        if (prevCol) {
          for (let r = 0; r < rows; r++) {
            const a = prevCol[r], bq = col[r], c = prevCol[r + 1], d = col[r + 1];
            // colour per vertex, never a tone per quad (that read as a chequerboard): a pale-to-grey wash at large scale, and the grass lip
            // on the top row. The strata bands and the wet foot are drawn per pixel by the material (strataMaterial), at true heights, so
            // they run level along the face whatever the mesh rows do.
            const colAt = r === rows - 1 ? lip : (v) => tc.copy(bands[0]).lerp(bands[1], 0.5 + 0.5 * N(v.x * 0.03, v.z * 0.03)).multiplyScalar(0.96 + 0.06 * N(v.x * 0.07 + 3, v.z * 0.07 + v.y * 0.05));
            const g = new THREE.BufferGeometry().setFromPoints([a, c, bq, bq, c, d]);
            b.add(g, null, colAt); g.dispose();
          }
        }
        prevCol = col;
        if (pace.due()) { yield; pace.resume(); }
      }
    }
  }
  if (!b.tris) return null;
  if (pace.due()) { yield; pace.resume(); }
  const flat = b.geometry(); if (pace.due()) { yield; pace.resume(); }
  const geo = yield* softenSteps(flat, opts.soft ?? 0.55, pace); if (pace.due()) { yield; pace.resume(); }
  const m = new THREE.Mesh(geo, strataMaterial(bands, foot)); m.castShadow = true; m.receiveShadow = true; m.name = 'isle-cliffs';
  return m;
}

/**
 * Blend a flat-shaded triangle soup's normals toward smooth ones: vertices at the same spot (to 1 cm) share the average of their
 * faces' normals, and each vertex gets mix(flat, smooth, k). The facets still catch the light a little, but a face of many quads
 * shades as one surface, not a chequer of light and dark tiles. Returns geo.
 */
export function softenNormals(geo, k = 0.7) { const g = softenSteps(geo, k, NOPACE); for (;;) { const r = g.next(); if (r.done) return r.value; } }
// (in slices, with a pace: Gullhaven's faces were some 30 ms in one go. Spots are found by their whole centimetres in a table of numbers,
// where the first version made a string for every vertex; the sums run in the same order, so the normals are the same to the bit)
export function* softenSteps(geo, k, pace) {
  const p = geo.attributes.position, nm = geo.attributes.normal, n = p.count, of = new Int32Array(n);
  let bits = 4; while ((1 << bits) < n * 2) bits++;
  const mask = (1 << bits) - 1, tab = new Int32Array(mask + 1).fill(-1), at = new Float64Array(n * 3), acc = new Float64Array(n * 3); let m = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.round(p.getX(i) * 100), y = Math.round(p.getY(i) * 100), z = Math.round(p.getZ(i) * 100);
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)); h = (h ^ (h >>> 15)) & mask;
    let e = tab[h]; while (e >= 0 && !(at[e * 3] === x && at[e * 3 + 1] === y && at[e * 3 + 2] === z)) { h = (h + 1) & mask; e = tab[h]; }
    if (e < 0) { e = tab[h] = m++; at[e * 3] = x; at[e * 3 + 1] = y; at[e * 3 + 2] = z; }
    of[i] = e; e *= 3; acc[e] += nm.getX(i); acc[e + 1] += nm.getY(i); acc[e + 2] += nm.getZ(i);
    if ((i & 1023) === 1023 && pace.due()) { yield; pace.resume(); }
  }
  const v = new V3();
  for (let i = 0; i < n; i++) {
    const e = of[i] * 3, l = Math.hypot(acc[e], acc[e + 1], acc[e + 2]) || 1;
    v.set(nm.getX(i) * (1 - k) + acc[e] / l * k, nm.getY(i) * (1 - k) + acc[e + 1] / l * k, nm.getZ(i) * (1 - k) + acc[e + 2] / l * k).normalize();
    nm.setXYZ(i, v.x, v.y, v.z);
    if ((i & 1023) === 1023 && pace.due()) { yield; pace.resume(); }
  }
  nm.needsUpdate = true;
  return geo;
}

/**
 * The chalk face material: toon, double sided, vertex coloured, with level strata drawn per pixel from the world height: beds about 4.5 m
 * thick that wander gently along the coast, each its own shade of the band colours, with a thin shadowed ledge line at the top of each bed.
 * Since ROCK_LOOK.v 2 (rock-look.js) the bands are cut into the same uneven beds and blocks as the steep ground, and the turf of the lip hangs over them.
 * One material per set of band and foot colours (Gullhaven's chalk, Emberpeak's lava, Whalebone's dark rock).
 */
const STRATA = new Map();
export function strataMaterial(bands, foot) {
  const key = bands.map((c) => c.getHexString()).join('') + foot.getHexString();
  if (STRATA.has(key)) return STRATA.get(key);
  const C2 = (b) => `vec3(${b.r.toFixed(3)}, ${b.g.toFixed(3)}, ${b.b.toFixed(3)})`;
  const c = bands.slice(0, 4).map(C2);
  const M = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'cliff-strata-' + key, onShader: (sh) => {
    if (rockV2()) {   // the same stone as the ground beside it (rock-look.js)
      Object.assign(sh.uniforms, rockUniforms());
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + STONE_HEAD()).replace('#include <color_fragment>', '#include <color_fragment>' + FACE_FRAG2(c, C2(foot)));
      return;
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float sOff = 1.3 * sin(vTwWorld.x * 0.031 + vTwWorld.z * 0.017) + 0.8 * sin(vTwWorld.z * 0.043 - vTwWorld.x * 0.013);
        float sQ = (vTwWorld.y + 2.5 + sOff) / 4.5, sK = floor(sQ), sF = fract(sQ);
        float sH = fract(sin(sK * 12.9898 + 4.1) * 43758.5453);
        vec3 sB = sH < 0.25 ? ${c[0]} : sH < 0.5 ? ${c[1]} : sH < 0.75 ? ${c[2]} : ${c[3]};
        float sRock = 1.0 - smoothstep(0.02, 0.12, abs(diffuseColor.g - diffuseColor.r) - 0.06);   // not on the green lip
        vec3 sCol = diffuseColor.rgb * sB / max(vec3(0.01), ${c[0]}) ;
        sCol *= 1.0 - 0.16 * smoothstep(0.88, 0.97, sF) * (1.0 - smoothstep(0.97, 1.0, sF));   // the ledge line under each bed's top
        sCol = mix(${C2(foot)}, sCol, smoothstep(-0.4, 1.1, vTwWorld.y));   // the wet foot, a level line at the tide
        diffuseColor.rgb = mix(diffuseColor.rgb, sCol, sRock);
      }`);
  } });
  M.customProgramCacheKey = () => 'cliff-strata-' + key;   // (ROCK_LOOK is read at compile time, once per page)
  STRATA.set(key, M);
  return M;
}
