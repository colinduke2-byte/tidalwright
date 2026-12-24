// Tidewright: the tidal stream round an island. The sea sets past every coast one way on the flood and back on the ebb (tides.js phase); how
// it goes round is worked out once per island, from the depth, with the rest of its patch (wavefield.js solve): the stream function psi of a
// flow that keeps its water,  div( grad psi / H ) = 0,  even far from land, with land as water too thin to flow in. So it splits round an
// island, runs hard past a headland, over a sill and through a gap, and lies slack in a bay, without a rule for any of them.
// The answer is a vector a cell (m/s at the full flood of a spring tide); ocean.force.currentAt and the water's shader read the same one.
export const STREAM = {
  open: 0.155,           // m/s well off the land, before `deep` thins it out
  set: 0.7,              // rad: where the flood sets (0 = +z, as a heading): one way for the whole sea
  H: [7, 26],            // m: water shallower than the first carries as if it were this much deeper (the ground holds it); deeper than the second is one
  most: 0.55,            // m/s: it never runs harder: a swimmer makes 1.3, a dinghy under oars about 1.5
  shore: [0.35, 2.6],    // m of water over which it dies at the beach
  deep: [17, 34],        // m of water over which it dies toward the open sea
  sor: 1.75, sweeps: [[8, 140], [4, 70], [2, 40], [1, 14]], full: 70000,   // the solver: from coarse to fine, and the most cells it takes at full size
  chop: 0.42, chop21: 0.22,   // wind against stream: the short waves stand up by up to this share (and lie down by it with the stream)
  chopAt: 0.45,          // m/s against the wind for all of it
};
/** Fish feed where the stream carries food past them: the mean wait for a bite there, for a stream of v m/s (1 at slack). */
export const streamBite = (v) => 1 - 0.2 * sm(0.12, 0.34, v);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** The stream function of the open sea at (x, z): it grows across the stream, and along a streamline it stays the same. */
export const psiOpen = (x, z) => STREAM.open * (STREAM.H[0] + STREAM.H[1]) * (Math.sin(STREAM.set) * z - Math.cos(STREAM.set) * x);
/** One sweep over the grid (a plain function: the engine makes it fast, which it does not a loop inside a generator). */
function relax(P, K, n, m, s, sor) {
  for (let j = 1; j < m - 1; j++) for (let i = 1 + ((j + s) & 1); i < n - 1; i += 1) {
    const o = j * n + i, k = K[o], a = k + K[o - 1], b = k + K[o + 1], c = k + K[o - n], d = k + K[o + n];
    P[o] += sor * ((a * P[o - 1] + b * P[o + 1] + c * P[o - n] + d * P[o + n]) / (a + b + c + d) - P[o]);
  }
}
/** D: depths (m, > 0 water), nx * nz cells of C m, the first at (X0, Z0). Yields now and then; returns Float32Array [x, z, psi] a cell. */
export function* solveStream(D, nx, nz, C, X0 = 0, Z0 = 0) {
  const fx = Math.sin(STREAM.set), fz = Math.cos(STREAM.set), out = new Float32Array(nx * nz * 3), Q = STREAM.open * (STREAM.H[0] + STREAM.H[1]);
  let top = 1e9; for (let i = 0; i < D.length; i++) if (D[i] < top) top = D[i];
  if (top > STREAM.deep[0]) return out;   // no shoal, no land: nothing for a stream to run round
  let psi = null, pn = 0, pm = 0, pq = 0;
  for (const [q, sweeps] of STREAM.sweeps) {
    if (Math.min(nx, nz) / q < 6 || (q === 1 && nx * nz > STREAM.full)) continue;
    const n = Math.floor((nx - 1) / q) + 1, m = Math.floor((nz - 1) / q) + 1, K = new Float32Array(n * m), P = new Float64Array(n * m), rows = Math.max(1, Math.floor(6000 / n));
    for (let j = 0; j < m; j++) { if (j % rows === rows - 1) yield; for (let i = 0; i < n; i++) {
      const o = j * n + i, h = D[Math.min(nz - 1, j * q) * nx + Math.min(nx - 1, i * q)];
      K[o] = h > 0.15 ? 1 / (STREAM.H[0] + Math.min(h, STREAM.H[1])) * (1 + 4 * (1 - sm(0.15, 2, h))) : 4;
      // (the far flow along (fx, fz): psi grows across it) from the coarser answer where there is one
      if (psi && i && j && i < n - 1 && j < m - 1) { const u = Math.min(i * q / pq, pn - 1.001), v = Math.min(j * q / pq, pm - 1.001), a = u | 0, b = v | 0, s = u - a, t = v - b, r = b * pn + a; P[o] = (psi[r] * (1 - s) + psi[r + 1] * s) * (1 - t) + (psi[r + pn] * (1 - s) + psi[r + pn + 1] * s) * t; }
      else P[o] = Q * C * q * (fx * j - fz * i);
    } }
    yield;
    for (let s = 0; s < sweeps; s++) {
      relax(P, K, n, m, s, STREAM.sor);
      if (n * m > 8000 || (s & 7) === 7) yield;
    }
    psi = P; pn = n; pm = m; pq = q;
  }
  if (!psi) return out;
  const at = (i, j) => { const u = clamp(i / pq, 0, pn - 1.001), v = clamp(j / pq, 0, pm - 1.001), a = u | 0, b = v | 0, s = u - a, t = v - b, r = b * pn + a; return (psi[r] * (1 - s) + psi[r + 1] * s) * (1 - t) + (psi[r + pn] * (1 - s) + psi[r + pn + 1] * s) * t; };
  const psi0 = psiOpen(X0, Z0), e = pq, d2 = 2 * e * C, out16 = Math.max(1, Math.floor(3000 / nx));
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const o = j * nx + i, h = D[o]; out[o * 3 + 2] = at(i, j) + psi0; if (!(h > STREAM.shore[0]) || h > STREAM.deep[1]) continue;
      let w = 0; for (let b = Math.max(0, j - 1); b <= Math.min(nz - 1, j + 1); b++) for (let c = Math.max(0, i - 1); c <= Math.min(nx - 1, i + 1); c++) if (D[b * nx + c] > STREAM.shore[0]) w++;
      if (w < 4) continue;   // a creek narrower than the cells: they cannot tell along it from across it, so it lies slack
      const H = STREAM.H[0] + Math.min(h, STREAM.H[1]), i0 = Math.max(0, i - e), i1 = Math.min(nx - 1, i + e), j0 = Math.max(0, j - e), j1 = Math.min(nz - 1, j + e);
      let x = (at(i, j1) - at(i, j0)) / d2 / H, z = -(at(i1, j) - at(i0, j)) / d2 / H;
      const v = Math.hypot(x, z), k = sm(3, 7, w) * sm(STREAM.shore[0], STREAM.shore[1], h) * (1 - sm(STREAM.deep[0], STREAM.deep[1], h)) / Math.sqrt(Math.sqrt(1 + (v / STREAM.most) ** 4));   // (a sharp limit: what runs harder keeps its lead)
      out[o * 3] = x * k; out[o * 3 + 1] = z * k;
    }
    if (!(j % out16)) yield;
  }
  return out;
}
