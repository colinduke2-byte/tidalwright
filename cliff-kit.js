// Tidewright cliff faces (terrain pass): the same chalk or rock faces as shore.js cliffMesh, laid along the coast contour,
// but without the saw teeth. The old builder decided column by column whether the shore was a cliff, so where the test
// flickered on and off (beside a bay, on a shoulder) it drew runs of one or two full-height columns: triangular spikes.
// Here every column is decided first, short gaps are filled, runs shorter than minRun are dropped, the top is smoothed along
// the run, and the first and last few columns sink into the hillside, so a face starts and ends as a ramp. Rows carry strata:
// a ledge every few rows instead of a per-row zigzag.
//   cliffFaces(lines, H, opts) -> generator yielding while it works, returns a Mesh or null (same options as cliffMesh,
//   plus minRun, gap, taper, ledge)
import * as THREE from 'three';
import { Builder, inland, mats, C } from './shore.js';
import { N, mix, sm, resample } from './islands/common.js';

const NOPACE = { due: () => false, resume() {} };
const V3 = THREE.Vector3;

export function* cliffFaces(lines, H, opts = {}) {
  const pace = opts.pace ?? NOPACE;
  const ds = opts.ds ?? 3, minTop = opts.minTop ?? 4, jag = opts.jag ?? 0.7, rows = opts.rows ?? 7, seed = opts.seed ?? 1;
  const minRun = opts.minRun ?? 5, gap = opts.gap ?? 3, taper = opts.taper ?? 4, ledge = opts.ledge ?? 0.55;
  const bands = (opts.bands ?? ['#d9d4c6', '#efeadc', '#c8c2b2', '#f4f0e4']).map(C), lip = C(opts.lip ?? '#7aa85a'), foot = C(opts.foot ?? '#9a948a');
  const b = new Builder(seed), n = [0, 0], tc = new THREE.Color();
  for (const L of lines) {
    const pts = resample(L.pts, ds, L.closed), np = pts.length;
    if (np < 3) continue;
    // 1. per point: is it a cliff, how high, how far inland is the top
    const ok = new Uint8Array(np), top = new Float32Array(np), dTop = new Float32Array(np), nx = new Float32Array(np), nz = new Float32Array(np);
    for (let i = 0; i < np; i++) {
      const [x, z] = pts[i]; inland(H, x, z, n, 1.2); nx[i] = n[0]; nz[i] = n[1];
      let tp = 0, dt = 0, last = H(x, z), steepRun = 0;
      for (let s = 1; s <= (opts.maxRun ?? 30); s += 1) { const h = H(x + n[0] * s, z + n[1] * s); if (h - last < (opts.steep ?? 0.75) && s > 2) break; if (h - last >= 1) steepRun++; tp = h; dt = s; last = h; }
      if (opts.maxTop) tp = Math.min(tp, opts.maxTop);
      top[i] = tp; dTop[i] = dt;
      ok[i] = tp >= minTop && steepRun >= 2 && !(opts.skip && opts.skip(x, z)) ? 1 : 0;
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
          const f = r / rows, y = mix(-2.5, tp + 0.25, f);
          let s = 0; for (let q = 0; q <= dt; q += 0.5) { if (H(x + n[0] * q, z + n[1] * q) >= y) { s = q; break; } s = q; }
          const strata = (r % 3 === 1 ? ledge : 0) + jag * (0.5 + 0.5 * N(x * 0.05 + r * 0.9 + seed, z * 0.05 - r * 0.7));
          const out = (0.9 + strata + (r === rows ? -0.6 : 0)) * sm(0, 1, end);
          col.push(new V3(x + n[0] * (s - out), y + 0.2 * N(x * 0.2 + r, z * 0.2), z + n[1] * (s - out)));
        }
        if (prevCol) {
          for (let r = 0; r < rows; r++) {
            const a = prevCol[r], bq = col[r], c = prevCol[r + 1], d = col[r + 1];
            const t = (a.y + 2.5) / (tp + 2.75), bi = Math.min(bands.length - 1, Math.floor((a.y + 2.5 + 3 * N(a.x * 0.05, a.z * 0.05)) / 4.5) % bands.length);
            const cc = r === rows - 1 ? lip : a.y < 0.6 ? foot : bands[Math.abs(bi)];
            const j = 0.9 + 0.16 * N(a.x * 0.7 + r, a.z * 0.7);
            tc.copy(cc).multiplyScalar(j * (0.92 + 0.12 * t));
            const g = new THREE.BufferGeometry().setFromPoints([a, c, bq, bq, c, d]);
            b.add(g, null, tc.clone(), { jitter: 0.06 }); g.dispose();
          }
        }
        prevCol = col;
        if (pace.due()) { yield; pace.resume(); }
      }
    }
  }
  if (!b.tris) return null;
  const m = new THREE.Mesh(b.geometry(), mats().solid2); m.castShadow = true; m.receiveShadow = true; m.name = 'isle-cliffs';
  return m;
}
