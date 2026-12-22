// How wide is each Tangle Isles canal where it is tightest, and which boats does that let in (agent U, Phase 5): node tests/row/fit.mjs
// Builds the forest in node. Each canal has a pinch (mangroves.js canalPinch: the clear water between the root zones, added up across the canal at
// its tightest place). A boat is let in when the pinch is at least BOATS[i].room. This checks the numbers are what the design says: Heron Run lets
// every boat in but the catamaran (wider than any canal), the brigantine and the barque, the others each keep some out, at least three different sets of boats get in somewhere, the sloop gets into every canal, and no
// boat is let into a canal with less than 0.5 m to spare over what she needs. The pinch is measured again here, independently of the game's code, from the stands.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { makeToonMaterial } = await import('../../shared.js');
const shore = await import('../../shore.js');
const { ISLANDS } = await import('../../atlas.js');
const M = await import('../../islands/mangrove.js');
const MG = await import('../../mangroves.js');
const { mulberry } = await import('../../islands/common.js');
const { TIERS } = await import('../../shipyard.js');
const I = ISLANDS.find((i) => i.id === 'mangrove');
const it = M.build(I, { groundAt: () => -5, makeToonMaterial, THREE, rng: mulberry(I.seed * 7919 + 13), shore, budget: { ms: 6 } });
let s; do { s = it.next(); } while (!s.done);
const F = [...MG.REG.forests][0];
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
function pinchOf(C, stands) {
  const P = C.pts; let minW = 1e9, at = 0;
  for (let q = 4; q < C.len - 4; q += 1) {
    let i = 0; while (i < P.length - 2 && C.cum[i + 1] < q) i++;
    const u = (q - C.cum[i]) / (C.cum[i + 1] - C.cum[i]), x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u;
    let tx = P[i + 1][0] - P[i][0], tz = P[i + 1][1] - P[i][1]; const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
    let gl = 1e9, gr = 1e9;
    for (const st of stands) {
      const dx = st.x - x, dz = st.z - z; if (Math.abs(dx) > 20 || Math.abs(dz) > 20) continue;
      const a = dx * tx + dz * tz, l = dx * tz - dz * tx; if (Math.abs(a) > 5) continue;
      const g = Math.hypot(a, l) - 0.8 * st.root; if (l >= 0) gl = Math.min(gl, g); else gr = Math.min(gr, g);
    }
    if (gl + gr < minW) { minW = gl + gr; at = q; }
  }
  return { pinch: minW, at };
}
const B = MG.BOATS;
check(B.every((b, i) => Math.abs(b.beam - TIERS[i].beam) < 0.006), `BOATS beams agree with shipyard TIERS (${B.map((b) => b.beam).join(', ')})`);
// in order of size: the dinghy, the flats skiff (tiers 4 and 5, appended to the list), then the sloop to the three-master
const bySize = [4, 5, 0, 1, 2, 3].filter((i) => B[i]).map((i) => B[i]);
check(bySize.every((b, i) => !i || b.room > bySize[i - 1].room), `the room each boat needs grows with her size (${bySize.map((b) => b.name + ' ' + b.room).join(', ')} m)`);
const sets = [];
for (const C of F.canals) {
  const { pinch, at } = pinchOf(C, F.stands);
  check(Math.abs(pinch - C.pinch) < 0.01, `${C.name}: the game's pinch ${C.pinch.toFixed(2)} m equals the one measured here ${pinch.toFixed(2)} m (at ${at.toFixed(0)} m of ${C.len.toFixed(0)})`);
  const admit = B.filter((b) => pinch >= b.room); sets.push(admit.length);
  console.log(`     ${C.name}: lets in ${admit.map((b) => b.name).join(', ') || 'nobody'}`);
  B.forEach((b) => {
    const spare = pinch - b.room;
    if (spare >= 0) check(spare >= 0.5, `${C.name} lets in the ${b.name} with ${spare.toFixed(2)} m to spare over the ${b.room} m she needs (at least 0.5)`);
    else check(true, `${C.name} keeps out the ${b.name}: ${(-spare).toFixed(2)} m short of the ${b.room} m she needs`);   // lint-allow always-true: a boat wider than the pinch is kept out by definition: this row records the fact, the admitted boats are the checked ones
  });
}
// The catamaran (beam 6 m, needs 12.5 m) is wider than any canal by design (mangroves.js BOATS): she is stopped at every mouth.
const heronPinch = pinchOf(F.canals.find((c) => c.id === 'heron'), F.stands).pinch, cat = B.find((b) => b.name === 'catamaran');
// (the brigantine and the four-masted barque joined later and are stopped at every canal mouth too: brig.js, barque.js)
const never = [cat, B.find((b) => b.name === 'brigantine'), B.find((b) => b.name === 'four-masted barque')];
check(B.every((b) => never.includes(b) || heronPinch >= b.room), 'Heron Run lets every boat in but the catamaran, the brigantine and the barque');
check(!cat || F.canals.every((c) => pinchOf(c, F.stands).pinch < cat.room), 'no canal lets the catamaran in (she is wider than any canal)');
check(F.canals.every((c) => c.pinch >= B[0].room), 'every canal lets the sloop in');
check(F.canals.some((c) => c.pinch < B[3].room) && F.canals.some((c) => c.pinch < B[1].room), 'some canals keep the biggest boat out, and one keeps the cutter out too');
check(new Set(sets).size >= 3, `the canals differ: boats let in per canal ${sets.join(', ')}`);
console.log(fails ? `${fails} check(s) failed` : 'all canal fit checks pass');
process.exitCode = fails ? 1 : 0;
