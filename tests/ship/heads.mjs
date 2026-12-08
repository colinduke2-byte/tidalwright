// Do the headsails cut through one another? (headless, node; the multi-headsail rigs: cutter, schooner, three-master)
//   node tests/ship/heads.mjs [tiers] [p1|p2|p3]     (tiers default 1,2,3; p1, p2 or p3 runs only that part)
// Builds each tier with every upgrade fitted, then, as tests/ship/jib.mjs does for the sloop:
//   1. holds every true wind angle round the compass (30 degree steps and close-hauled at 38 and 45) on each sheet setting, with the headsail group
//      eased and hardened apart from the main (plan off), and reefed once with the sheet trimmed for her, the first seconds being the tack or gybe;
//   2. sails free with the helm hard over, round and round through tacks and gybes, both ways, sheet by hand and auto;
//   3. lowers and hoists the sails on several headings.
// Every sampled frame tests each pair of headsail cloth grids against each other: edges through triangles, both ways,
// and the nearest distance from one cloth's points to the other's surface. Exit code 1 if any frame has a crossing.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const args = process.argv.slice(2);
const tiers = (args.find((a) => /^[1-3](,[1-3])*$/.test(a)) || '1,2,3').split(',').map(Number);
const ONLY = args.find((a) => /^p[1-3]$/.test(a))?.slice(1) || '';
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const { refitBoatModel, drawExtraRig, SAIL_ROWS, SAIL_COLS } = await import('../../ship.js');
const h = 1 / 30, W = SAIL_COLS + 1, NV = (SAIL_ROWS + 1) * W, FAR = 0.5, WIND_DIR = 0.8;

const TRI = [], EDGE = [];
for (let i = 0; i < SAIL_ROWS; i++) for (let j = 0; j < SAIL_COLS; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; TRI.push([a, b, c], [b, d, c]); }
for (let i = 0; i <= SAIL_ROWS; i++) for (let j = 0; j <= SAIL_COLS; j++) { const a = i * W + j; if (j < SAIL_COLS) EDGE.push([a, a + 1]); if (i < SAIL_ROWS) EDGE.push([a, a + W]); if (i < SAIL_ROWS && j < SAIL_COLS) EDGE.push([a + 1, a + W]); }
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function segTri(p, q, a, b, c) {   // segment p-q through triangle a,b,c (Moller-Trumbore); touching at the very ends does not count
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), pv = cross(d, e2), det = dot(e1, pv);
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det, tv = sub(p, a), u = dot(tv, pv) * inv; if (u < 0 || u > 1) return false;
  const qv = cross(tv, e1), v = dot(d, qv) * inv; if (v < 0 || u + v > 1) return false;
  const t = dot(e2, qv) * inv; return t > 1e-6 && t < 1 - 1e-6;
}
function ptTri(p, a, b, c) {   // distance from p to triangle a,b,c (Ericson)
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  let q;
  if (d1 <= 0 && d2 <= 0) q = a; else {
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) q = b; else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); q = [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v]; } else {
        const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
        if (d6 >= 0 && d5 <= d6) q = c; else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); q = [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w]; } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); q = [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w]; } else {
              const dn = 1 / (va + vb + vc), v = vb * dn, w = vc * dn; q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
            }
          }
        }
      }
    }
  }
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
function verts(mesh, root) {   // the cloth grid in the boat's frame
  m4.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const a = mesh.geometry.attributes.position.array, out = new Array(NV);
  for (let k = 0; k < NV; k++) { v3.set(a[k * 3], a[k * 3 + 1], a[k * 3 + 2]).applyMatrix4(m4); out[k] = [v3.x, v3.y, v3.z]; }
  return out;
}
const boxOf = (P) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of P) for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } return [lo, hi]; };
const inBox = (pts, [lo, hi], m) => pts.some((p) => p[0] > lo[0] - m && p[0] < hi[0] + m && p[1] > lo[1] - m && p[1] < hi[1] + m && p[2] > lo[2] - m && p[2] < hi[2] + m);
// One pair of cloths: crossings both ways, and the nearest distance (exact below FAR, FAR above it).
function pair(A, B) {
  const bA = boxOf(A), bB = boxOf(B);
  const tB = TRI.filter((t) => inBox(t.map((i) => B[i]), bA, FAR)), tA = TRI.filter((t) => inBox(t.map((i) => A[i]), bB, FAR));
  const eA = EDGE.filter((e) => inBox(e.map((i) => A[i]), bB, 0)), eB = EDGE.filter((e) => inBox(e.map((i) => B[i]), bA, 0));
  let cut = 0, d = FAR;
  for (const [a, b] of eA) for (const [x, y, z] of tB) if (segTri(A[a], A[b], B[x], B[y], B[z])) cut++;
  for (const [a, b] of eB) for (const [x, y, z] of tA) if (segTri(B[a], B[b], A[x], A[y], A[z])) cut++;
  if (tB.length) for (let k = 0; k < NV; k++) if (inBox([A[k]], bB, FAR)) for (const [x, y, z] of tB) { const q = ptTri(A[k], B[x], B[y], B[z]); if (q < d) d = q; }
  return { cut, d };
}

function make(tier, windSpeed) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather?.({ windDir: WIND_DIR, windSpeed, wave: 1, chop: 1 }); ocean.setRogue?.(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
  const model = boat.debug.model, st = boat.debug.st;
  const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
  refitBoatModel(model, ocean.look, { tier, up, look: {} }); Y.applyTune(boat, tier, up);
  const plan = Y.createSailPlan(boat, tier); if (plan) plan.followReef(boat.reef);
  const S = { boat, ocean, model, plan, t: 0, input: { rudder: 0, trim: 0, crewed: true }, hold: null, sheet: null, off: 0, crewed: true };
  S.step = () => {
    S.t += h; SHARED.time.value = S.t; if (S.hold !== null) boat.heading = S.hold; if (S.sheet !== null) boat.sheet = S.sheet;
    if (plan) { plan.dt = h; for (const g of plan.groups) g.off = S.off; }
    ocean.update(S.t, boat.position); boat.crewed = S.crewed; boat.update(h, S.t, S.crewed ? S.input : null);
    drawExtraRig(model, st, boat.debug.mainClear, plan, h, S.t, 0.62, createMainClearance);
  };
  S.check = () => {
    const H = (model.extra?.heads || []).filter((x) => x.mesh.visible && x.mesh.parent?.visible !== false);
    if (H.length < 2) return null;
    model.root.updateMatrixWorld(true);
    const V = H.map((x) => verts(x.mesh, model.root)), r = { cut: 0, d: FAR, pair: '' };
    for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
      const p = pair(V[i], V[j]); r.cut += p.cut;
      if (p.cut && !r.cutPair) r.cutPair = H[i].name + ' x ' + H[j].name;
      if (p.d < r.d) { r.d = p.d; r.pair = H[i].name + ' x ' + H[j].name; }
    }
    return r;
  };
  return S;
}

// Headings: every 30 degrees round, and close-hauled on both tacks; 4 s on each (the first part is the tack or gybe onto it).
const TWAS = [0, 38, 45, 60, 90, 120, 150, 180, -150, -120, -90, -60, -45, -38];
const rows = [], grand = { frames: 0, cutFrames: 0, d: FAR, worst: '', firstCut: '' };
function run(tier, label, S, frames, every, body) {
  const row = { tier, label, frames: 0, cutFrames: 0, d: FAR, at: '' };
  for (let n = 0; n < frames; n++) {
    const tag = body(n); S.step(); if (n % every) continue;
    const r = S.check(); if (!r) continue;
    row.frames++; grand.frames++;
    if (r.cut) { row.cutFrames++; grand.cutFrames++; if (!grand.firstCut) grand.firstCut = `tier ${tier} ${label} ${tag} ${r.cutPair}`; }
    if (r.d < row.d) { row.d = r.d; row.at = `${tag} ${r.pair}`; }
    if (r.d < grand.d) { grand.d = r.d; grand.worst = `tier ${tier} ${label} ${tag} ${r.pair}`; }
  }
  rows.push(row);
}
for (const tier of tiers) {
  // 1. Steady on every heading: sheet auto and four fixed settings, the headsails eased (+) or hardened (-) apart.
  if (!ONLY || ONLY === '1') for (const reef of [0, 1]) for (const sheet of ['auto', 0.13, 0.6, 1.5]) for (const off of sheet === 'auto' ? [0] : [0, -0.7, 0.9]) {
    if (reef && (off || sheet !== 'auto')) continue;
    const S = make(tier, 7); S.boat.reef = reef; S.plan?.followReef(reef); S.boat.autoTrim = sheet === 'auto'; S.sheet = sheet === 'auto' ? null : sheet; S.off = off;
    let deg = 0;
    run(tier, `reef ${reef} sheet ${sheet}${off ? ' off ' + off : ''}`, S, TWAS.length * 120, 6, (n) => {
      if (n % 120 === 0) { deg = TWAS[n / 120]; S.hold = WIND_DIR + Math.PI - deg * Math.PI / 180; }
      return `twa ${deg} +${((n % 120) * h).toFixed(1)}s`;
    });
  }
  // 2. Free sailing with the helm hard over, through tacks and gybes.
  if (!ONLY || ONLY === '2') for (const reef of [0, 1, 2]) for (const dir of [1, -1]) for (const auto of [true, false]) {
    const S = make(tier, 7); S.boat.reef = reef; S.plan?.followReef(reef); S.boat.autoTrim = auto; S.boat.heading = 2.2;
    run(tier, `circling ${dir > 0 ? 'to port' : 'to starboard'} reef ${reef} ${auto ? 'auto' : 'by hand'}`, S, 30 * 120, 6, (n) => {
      S.input.rudder = n < 300 ? 0 : dir * (Math.floor(n / 600) % 2 ? 1 : 0.5); S.input.trim = auto ? 0 : Math.sin(n * 0.004);
      return `t ${(n * h).toFixed(1)}`;
    });
  }
  // 3. Sails lowered (nobody at the helm) and hoisted again, on several headings, in 7 and 22 m/s.
  if (!ONLY || ONLY === '3') for (const ws of [7, 22]) {
    const S = make(tier, ws); S.boat.autoTrim = true;
    let deg = 0;
    run(tier, `lowering and hoisting, wind ${ws}`, S, 9 * 360, 6, (n) => {
      const k = n % 360; if (k === 0) { deg = -170 + 40 * (n / 360); S.hold = WIND_DIR + Math.PI - deg * Math.PI / 180; }
      S.crewed = k < 90 || k >= 220;
      return `twa ${deg} +${(k * h).toFixed(1)}s hoist ${S.boat.hoist.toFixed(2)}`;
    });
  }
}
console.log('tier case                                        frames  crossing frames  nearest (m)');
for (const r of rows) console.log(`${String(r.tier).padEnd(4)} ${r.label.padEnd(43)} ${String(r.frames).padEnd(7)} ${String(r.cutFrames).padEnd(16)} ${r.d.toFixed(3)}  ${r.at}`);
console.log(JSON.stringify(grand, null, 1));
process.exitCode = grand.cutFrames ? 1 : 0;
