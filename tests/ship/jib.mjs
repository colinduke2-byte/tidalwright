// Does the jib cut through the mainsail, the mast or the shrouds? (headless, node)
//   node tests/ship/jib.mjs [1|2|3]     (a number runs only that part)
// Holds the boat on every heading round the compass, on each sheet setting and reef, then turns her through tacks and gybes,
// and tests the two cloth grids against each other every sampled frame: edge-through-triangle crossings and nearest distance.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { rigLines, SAIL_ROWS, SAIL_COLS } = await import('../../ship.js');
const h = 1 / 30, W = SAIL_COLS + 1, NV = (SAIL_ROWS + 1) * W;
const RIG = rigLines(), FAR = 0.5;

// Grid topology: triangles and unique edges.
const TRI = [], EDGE = [];
for (let i = 0; i < SAIL_ROWS; i++) for (let j = 0; j < SAIL_COLS; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; TRI.push([a, b, c], [b, d, c]); }
for (let i = 0; i <= SAIL_ROWS; i++) for (let j = 0; j <= SAIL_COLS; j++) { const a = i * W + j; if (j < SAIL_COLS) EDGE.push([a, a + 1]); if (i < SAIL_ROWS) EDGE.push([a, a + W]); if (i < SAIL_ROWS && j < SAIL_COLS) EDGE.push([a + 1, a + W]); }

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Segment p-q through triangle a,b,c (Moller-Trumbore). Touching at the very ends does not count.
function segTri(p, q, a, b, c) {
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), pv = cross(d, e2), det = dot(e1, pv);
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det, tv = sub(p, a), u = dot(tv, pv) * inv; if (u < 0 || u > 1) return false;
  const qv = cross(tv, e1), v = dot(d, qv) * inv; if (v < 0 || u + v > 1) return false;
  const t = dot(e2, qv) * inv; return t > 1e-6 && t < 1 - 1e-6;
}
// Distance from point p to triangle a,b,c (Ericson).
function ptTri(p, a, b, c) {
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
// Distance from point p to the tapered rod a-b, measured to its surface.
function ptRod(p, a, b, r0, r1) {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)));
  return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t) - (r0 + (r1 - r0) * t);
}

const v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
function verts(mesh, root) {   // the cloth grid in the boat's frame
  m4.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const a = mesh.geometry.attributes.position.array, out = new Array(NV);
  for (let k = 0; k < NV; k++) { v3.set(a[k * 3], a[k * 3 + 1], a[k * 3 + 2]).applyMatrix4(m4); out[k] = [v3.x, v3.y, v3.z]; }
  return out;
}
const rig = RIG.map(([a, b, r0, r1, name]) => ({ a: a.toArray(), b: b.toArray(), r0, r1, name }));

function check(S) {
  const model = S.boat.debug.model;
  if (!model.jib.visible) return null;
  S.boat.group.updateMatrixWorld(true);
  const J = verts(model.jib, model.root), M = verts(model.main, model.root);
  let cut = 0, dMain = FAR, dRig = 1e9, rigCut = 0, rigName = '', aft = -1e9;
  // Main cloth lying wholly more than FAR aft of the aftmost jib point can neither cut the jib nor be nearer than FAR:
  // it is left out, so "nearest main" is exact below FAR and reads FAR otherwise.
  let jz = 1e9; for (let k = 0; k < NV; k++) jz = Math.min(jz, J[k][2]);
  const tris = TRI.filter(([x, y, z]) => Math.max(M[x][2], M[y][2], M[z][2]) > jz - FAR), edges = EDGE.filter(([a, b]) => Math.max(M[a][2], M[b][2]) > jz - FAR);
  for (const [a, b] of EDGE) for (const [x, y, z] of tris) if (segTri(J[a], J[b], M[x], M[y], M[z])) cut++;
  for (const [a, b] of edges) for (const [x, y, z] of TRI) if (segTri(M[a], M[b], J[x], J[y], J[z])) cut++;
  for (let k = 0; k < NV; k++) {
    for (const [x, y, z] of tris) { const d = ptTri(J[k], M[x], M[y], M[z]); if (d < dMain) dMain = d; }
    for (const r of rig) { const d = ptRod(J[k], r.a, r.b, r.r0, r.r1); if (d < dRig) { dRig = d; rigName = r.name; } }
    if (J[k][2] > aft) aft = J[k][2];
  }
  let aftMost = 1e9; for (let k = 0; k < NV; k++) aftMost = Math.min(aftMost, J[k][2]);
  for (const r of rig) for (const [x, y, z] of TRI) if (segTri(r.a, r.b, J[x], J[y], J[z])) { rigCut++; rigName = r.name; }
  const js = model.jib.userData.jibState || {};
  return { cut, dMain, dRig, rigCut, rigName, aftMost, held: Math.abs((js.angle ?? 0) - (js.want ?? 0)) > 0.02, flat: (js.slack ?? 1) < 0.999 };
}

function make(windSpeed) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather?.({ windDir: 0.8, windSpeed, wave: 1, chop: 1 }); ocean.setRogue?.(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
  const S = { scene, ocean, boat, t: 0, input: { rudder: 0, trim: 0 }, hold: null, sheet: null };
  S.step = () => { S.t += h; SHARED.time.value = S.t; if (S.hold !== null) boat.heading = S.hold; if (S.sheet !== null) boat.sheet = S.sheet; ocean.update(S.t, boat.position); boat.update(h, S.t, S.input); };
  return S;
}
const WIND_DIR = 0.8;
const total = { frames: 0, cutFrames: 0, rigCutFrames: 0, dMain: 1e9, dRig: 1e9, worst: null, worstRig: null };
function tally(r, label) {
  if (!r) return;
  total.frames++; if (r.held) total.heldFrames = (total.heldFrames || 0) + 1; if (r.flat) total.flattenedFrames = (total.flattenedFrames || 0) + 1;
  if (r.cut) { total.cutFrames++; if (!total.firstCut) total.firstCut = label; }
  if (r.rigCut) { total.rigCutFrames++; if (!total.firstRigCut) total.firstRigCut = label + ' ' + r.rigName; }
  if (r.dMain < total.dMain) { total.dMain = r.dMain; total.worst = label; }
  if (r.dRig < total.dRig) { total.dRig = r.dRig; total.worstRig = label + ' ' + r.rigName; }
}
const rows = [];
// 1. Steady: every 15 degrees round the compass, sheet auto and five fixed settings, each reef, two wind strengths.
const ONLY = process.argv[2] || '';
if (!ONLY || ONLY === '1') for (const ws of [7, 13]) for (const reef of [0, 1, 2, 3]) for (const sheet of ['auto', 0.13, 0.45, 0.8, 1.15, 1.5]) {
  if (ws === 13 && sheet !== 'auto' && sheet !== 0.13 && sheet !== 1.5) continue;
  const S = make(ws); S.boat.reef = reef; S.boat.autoTrim = sheet === 'auto'; S.sheet = sheet === 'auto' ? null : sheet;
  const row = { ws, reef, sheet, frames: 0, cutFrames: 0, rigCutFrames: 0, dMain: 1e9, dRig: 1e9, at: '' };
  for (let deg = -180; deg < 180; deg += 15) {
    S.hold = WIND_DIR + Math.PI - deg * Math.PI / 180;       // true wind angle = deg
    for (let n = 0; n < 240; n++) {                           // 8 s: the first part is the tack or gybe onto this heading
      S.step();
      if (n % 4) continue;
      const label = `wind ${ws} reef ${reef} sheet ${sheet} twa ${deg} +${(n * h).toFixed(1)}s`, r = check(S);
      tally(r, label);
      if (r) { row.frames++; if (r.cut) row.cutFrames++; if (r.rigCut) row.rigCutFrames++; if (r.dMain < row.dMain) { row.dMain = r.dMain; row.at = `twa ${deg}`; } row.dRig = Math.min(row.dRig, r.dRig); }
    }
  }
  rows.push(row);
}
// 2. Free sailing with the helm hard over: round and round through tacks and gybes, both ways, each reef.
if (!ONLY || ONLY === '2') for (const reef of [0, 1, 2, 3]) for (const dir of [1, -1]) for (const auto of [true, false]) {
  const S = make(7); S.boat.reef = reef; S.boat.autoTrim = auto; S.boat.heading = 2.2;
  const row = { ws: 7, reef, sheet: (auto ? 'auto' : 'hand') + (dir > 0 ? ', circling to port' : ', circling to starboard'), frames: 0, cutFrames: 0, rigCutFrames: 0, dMain: 1e9, dRig: 1e9, at: '' };
  for (let n = 0; n < 30 * 150; n++) {
    S.input.rudder = n < 300 ? 0 : dir * (Math.floor(n / 600) % 2 ? 1 : 0.5); S.input.trim = auto ? 0 : Math.sin(n * 0.004);
    S.step(); if (n % 3) continue;
    const r = check(S); tally(r, `circling reef ${reef} dir ${dir} auto ${auto} t ${(n * h).toFixed(1)}`);
    if (r) { row.frames++; if (r.cut) row.cutFrames++; if (r.rigCut) row.rigCutFrames++; if (r.dMain < row.dMain) { row.dMain = r.dMain; row.at = `t ${(n * h).toFixed(0)} s`; } row.dRig = Math.min(row.dRig, r.dRig); }
  }
  rows.push(row);
}
// 3. Sails coming down and going up again (nobody at the helm, then back), and a gale: several headings, reefs 0..2.
if (!ONLY || ONLY === '3') for (const ws of [7, 22]) for (const reef of [0, 1, 2]) {
  const S = make(ws); S.boat.reef = reef; S.boat.autoTrim = true;
  const row = { ws, reef, sheet: 'auto, lowering and hoisting sail', frames: 0, cutFrames: 0, rigCutFrames: 0, dMain: 1e9, dRig: 1e9, at: '' };
  for (let deg = -170; deg < 180; deg += 40) {
    S.hold = WIND_DIR + Math.PI - deg * Math.PI / 180;
    for (let n = 0; n < 360; n++) {
      const crewed = n < 90 || n >= 220; S.boat.crewed = crewed;
      S.t += h; SHARED.time.value = S.t; S.boat.heading = S.hold; S.ocean.update(S.t, S.boat.position); S.boat.update(h, S.t, crewed ? S.input : null);
      if (n % 3) continue;
      const r = check(S); tally(r, `hoist wind ${ws} reef ${reef} twa ${deg} +${(n * h).toFixed(1)}s hoist ${S.boat.hoist.toFixed(2)}`);
      if (r) { row.frames++; if (r.cut) row.cutFrames++; if (r.rigCut) row.rigCutFrames++; if (r.dMain < row.dMain) { row.dMain = r.dMain; row.at = `twa ${deg}`; } row.dRig = Math.min(row.dRig, r.dRig); }
    }
  }
  rows.push(row);
}
console.log('wind reef sheet                          frames  jib-through-main  jib-through-rig  nearest main (m)  nearest rig (m)');
for (const r of rows) console.log(`${String(r.ws).padEnd(4)} ${String(r.reef).padEnd(4)} ${String(r.sheet).padEnd(34)} ${String(r.frames).padEnd(7)} ${String(r.cutFrames).padEnd(17)} ${String(r.rigCutFrames).padEnd(16)} ${r.dMain > 1e8 ? '-' : r.dMain.toFixed(3).padEnd(8)} ${r.at.padEnd(9)} ${r.dRig > 1e8 ? '-' : r.dRig.toFixed(3)}`);
console.log(JSON.stringify(total, null, 1));
process.exitCode = total.cutFrames || total.rigCutFrames ? 1 : 0;
