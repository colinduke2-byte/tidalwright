// Tidewright ground painter (terrain pass): the colour of island ground, driven by how far a point is from the sea, how
// steep it is and large-scale noise, not by its height. The old painter (shore.js makePainter) went wet, sand, grass by
// height alone, so every beach edge and grass line followed a contour: a hard ring round each island, and on a flat valley
// floor a wide even apron of sand. Here:
//   - distance to the waterline is estimated from the point itself: height over slope (h / tan of the slope angle), the
//     horizontal run to the sea if the ground kept falling at its local grade. No extra height samples, so painting a tile
//     costs what it did. On a valley floor a few metres up the estimate is long, so it turns to grass; on a beach it is short.
//   - the beach is a band of that distance, its width varied by large noise (wide sandy bays, narrow stony strips), with a
//     broken wrack line at the high-water mark and a damp lower beach; the tide's moving wet band is drawn by the terrain
//     shader (terrain.js, uWet), which darkens anything that is not green.
//   - inland, grass varies in large patches (lush, dry, heath-dark), bare soil shows on moderate slopes and in scuffed
//     patches, scrub mottles the sand-to-grass edge, and rock takes over by slope with a noisy threshold, plus outcrops.
// makeGroundPainter(P) -> (x, z, h, ny, out) -> out. P takes makePainter's palette keys (wet, sand, sandHi, grass,
// grassDark, grassLight, rock, rockDark, shallow, reef, deep) plus soil, dry, wrack (colours) and beach (m, typical beach
// width from the waterline), highWater (m, the wrack line; below it is always beach), beachMax (m above the sea where sand always gives way), rockSlope (normal y where rock starts).
import * as THREE from 'three';
import { sm, noises, fbmIn } from './islands/common.js';
import { NUM } from './regs.js';

const C = (c) => new THREE.Color(c);

export function makeGroundPainter(P = {}) {
  const K = {
    wet: C(P.wet ?? '#b89a68'), sand: C(P.sand ?? '#efd6a0'), sandHi: C(P.sandHi ?? '#f6e4ba'),
    grass: C(P.grass ?? '#7cc06a'), grassDark: C(P.grassDark ?? '#4d9a58'), grassLight: C(P.grassLight ?? '#a8da7c'),
    rock: C(P.rock ?? '#8f8a84'), rockDark: C(P.rockDark ?? '#6f6a66'), shallow: C(P.shallow ?? '#e2c993'),
    reef: C(P.reef ?? '#c9ad7c'), deep: C(P.deep ?? '#8c8774'),
    soil: C(P.soil ?? '#8f7656'), dry: C(P.dry ?? '#b5b06a'), wrack: C(P.wrack ?? '#6f6450'),
  };
  const hwm = P.highWater ?? 1.05, beach = P.beach ?? 12, beachMax = P.beachMax ?? 3.2, rockSlope = P.rockSlope ?? 0.74, grassVar = P.grassVar ?? 1;
  const tRock = Math.sqrt(1 - rockSlope * rockSlope) / rockSlope;   // the slope (rise over run) where rock starts
  const tc = new THREE.Color(), to = new THREE.Color();
  const { x: AX, z: AZ } = P.at || { x: 0, z: 0 };   // at: metres to take off before the noise is read (a far island moved to its place in the one sea)
  const fn = (X, Z, h, ny, out) => {
    const x = X - AX, z = Z - AZ;
    NUM[0] = x * 0.21 + 9; NUM[1] = z * 0.21 + 2; NUM[2] = x * 0.6 + 3; NUM[3] = z * 0.6 - 7; noises(2); const nS = NUM[0], nF = NUM[1];   // (regs.js: numbers handed on without garbage)
    if (h >= -0.05) {
      NUM[0] = x * 0.007 + 3.1; NUM[1] = z * 0.007 - 1.7; fbmIn(2); const nL = NUM[0];              // large patches (about 150 m)
      NUM[0] = x * 0.03; NUM[1] = z * 0.03; fbmIn(3); const nM = NUM[0];
      const t = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05);   // slope, rise over run
      // how far to the sea, and so how much of a beach this is
      const d = Math.max(h, 0) / Math.max(t, 0.012);
      const bw = beach * (0.75 + 0.55 * nL) + 3 * nM;
      // below the high-water mark it is always beach (the tide covers it); above, beach while near the sea and not too high
      const hw = sm(hwm + 0.45 + 0.25 * nM, hwm - 0.15 + 0.25 * nM, h + 0.1 * nF);
      const sandK = Math.max(hw, (1 - sm(bw * 0.55, bw * 1.25, d + 2.5 * nS)) * sm(beachMax + 0.8 * nL + 0.6, beachMax + 0.8 * nL - 0.6, h));
      // the beach: damp low down (soft, noisy edge), drier and paler higher up, a broken wrack line at the high-water mark
      out.copy(K.wet).lerp(K.sand, sm(-0.05, 0.75, h + 0.18 * nF + 0.12 * nM)).lerp(K.sandHi, sm(0.9, 2.2, h + 0.5 * nM) * 0.5 * (0.5 + 0.5 * nS));
      out.multiplyScalar(1 + 0.05 * nS + 0.03 * nF);
      const wr = Math.max(0, 1 - Math.abs(h - hwm - 0.22 * nM) / 0.16) * sm(0.05, 0.45, nS + 0.3 * nM) * 0.55;
      if (wr > 0) out.lerp(K.wrack, wr);
      // the sand-to-grass edge: scrub mottling, not a line
      const edge = sandK * (1 - sandK) * 4;
      let landK = 1 - sandK; if (edge > 0) landK = Math.min(1, Math.max(0, landK + edge * 0.45 * nF));
      if (landK > 0) {
        // land: grass in large patches (lush, dry), bare soil on moderate slopes and in scuffed patches
        tc.copy(K.grassDark).lerp(K.grass, sm(-0.45, 0.35, nS * 0.6 + nM)).lerp(K.grassLight, sm(0.15, 0.75, nM * grassVar + 0.3 * nF + 0.3 * nL) * 0.85);
        tc.lerp(K.dry, sm(0.15, 0.6, nL) * 0.45 * sm(0.4, 0.05, t));       // drier on flat open ground
        tc.lerp(to.copy(K.soil).multiplyScalar(0.92 + 0.12 * nF), Math.min(0.85, sm(0.32, 0.75, t + 0.25 * nM) * 0.6 + sm(0.55, 0.85, nS * 0.5 + nM * 0.7) * 0.5));
        out.lerp(tc, landK);
      }
      // rock: by slope with a noisy threshold, and outcrops through the turf on rises
      const rk = sm(tRock * (0.8 + 0.25 * nM), tRock * (1.25 + 0.25 * nM), t) + sm(0.62, 0.85, nS * 0.55 + nM * 0.6) * sm(0.15, 0.45, t) * 0.8;
      if (rk > 0) out.lerp(to.copy(K.rock).lerp(K.rockDark, sm(-0.3, 0.5, nS + 0.4 * nF)), Math.min(1, rk) * sm(0.3, 1.2, h));
      return out;
    }
    const dd = -h;
    out.copy(K.shallow).lerp(K.reef, sm(1.0, 6, dd) * 0.6);
    out.multiplyScalar(1 + 0.06 * nS + 0.03 * nF);
    out.lerp(K.deep, sm(6, 26, dd) * 0.8);
    out.lerp(K.wet, 1 - sm(0.0, 0.7, dd));
    out.lerp(to.copy(K.rockDark), sm(0.86, 0.66, ny) * 0.7);
    return out;
  };
  fn.K = K;
  return fn;
}
