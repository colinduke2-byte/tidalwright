// Does the mainsail (or the boom) go through the mast, the shrouds, the spreaders or the backstay? (headless, node)
//   node tests/ship/mainrig.mjs [1|2|3]     (a number runs only that part)
// 1. every 15 degrees round the compass, several sheet settings, each reef, light and strong wind;
// 2. circling with the helm over (tacks, gybes, flogging through the wind); 3. head to wind and lowering/hoisting in a gale.
// Counts frames where a rig wire's centre line passes through a main triangle, where a cloth vertex (not the luff, which
// runs in the mast track) is inside a spar or wire, or where the boom touches a shroud. Target: zero.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { rigLines, SAIL_ROWS, SAIL_COLS, MAST_Z, MAST_TOP, BOOM_LEN } = await import('../../ship.js');
const h = 1 / 30, W = SAIL_COLS + 1, NV = (SAIL_ROWS + 1) * W;
const RIG = rigLines().map(([a, b, r0, r1, name]) => ({ a: a.toArray(), b: b.toArray(), r0, r1, name }));
RIG.push({ a: [0, MAST_TOP - 0.02, MAST_Z], b: [0, 2.75, -2.62], r0: 0.011, r1: 0.011, name: 'backstay' });
const TRI = [];
for (let i = 0; i < SAIL_ROWS; i++) for (let j = 0; j < SAIL_COLS; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; TRI.push([a, b, c], [b, d, c]); }
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function segTri(p, q, a, b, c) {
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), pv = cross(d, e2), det = dot(e1, pv);
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det, tv = sub(p, a), u = dot(tv, pv) * inv; if (u < 0 || u > 1) return false;
  const qv = cross(tv, e1), v = dot(d, qv) * inv; if (v < 0 || u + v > 1) return false;
  const t = dot(e2, qv) * inv; return t > 1e-6 && t < 1 - 1e-6;
}
function ptRod(p, a, b, r0, r1) {
  const ab = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)));
  return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t) - (r0 + (r1 - r0) * t);
}
function segSeg(p1, q1, p2, q2) {   // closest distance between two segments
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2), dn = a * e - b * b;
  let s = dn > 1e-12 ? Math.max(0, Math.min(1, (b * f - c * e) / dn)) : 0, t = (b * s + f) / e;
  if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
  return Math.hypot(p1[0] + d1[0] * s - p2[0] - d2[0] * t, p1[1] + d1[1] * s - p2[1] - d2[1] * t, p1[2] + d1[2] * s - p2[2] - d2[2] * t);
}
const v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
function verts(mesh, root) {
  m4.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const a = mesh.geometry.attributes.position.array, out = new Array(NV);
  for (let k = 0; k < NV; k++) { v3.set(a[k * 3], a[k * 3 + 1], a[k * 3 + 2]).applyMatrix4(m4); out[k] = [v3.x, v3.y, v3.z]; }
  return out;
}
function check(S) {
  const model = S.boat.debug.model;
  if (S.boat.hoist < 0.05) return null;
  S.boat.group.updateMatrixWorld(true);
  const M = verts(model.main, model.root);
  let cut = 0, inside = 0, boom = 0, dMin = 1e9, name = '';
  for (const r of RIG) {
    for (const [x, y, z] of TRI) if (segTri(r.a, r.b, M[x], M[y], M[z])) { cut++; name = r.name; if (process.env.DBG && cut < 3) console.log('cut', r.name, 'tri', (x / W) | 0, x % W, M[x].map((v) => v.toFixed(2)).join(' '), M[y].map((v) => v.toFixed(2)).join(' '), M[z].map((v) => v.toFixed(2)).join(' ')); }
    for (let k = 0; k < NV; k++) {
      if (k % W === 0 || k >= SAIL_ROWS * W) continue;   // the luff runs in the mast track; the head row is one point, the head
      const d = ptRod(M[k], r.a, r.b, r.r0, r.r1);
      if (d < 0) { inside++; name = r.name; if (process.env.DBG && inside < 4) console.log('inside', r.name, 'row', (k / W) | 0, 'col', k % W, M[k].map((v) => v.toFixed(3)).join(' '), 'luff', M[k - (k % W)].map((v) => v.toFixed(3)).join(' ')); }
      if (d < dMin) dMin = d;
    }
  }
  // The boom: from the gooseneck out to its end, in the boat frame.
  const piv = model.boomPivot; piv.updateMatrix();
  const b0 = new THREE.Vector3(0, 0, 0).applyMatrix4(piv.matrix).toArray(), b1 = new THREE.Vector3(0, 0, -BOOM_LEN).applyMatrix4(piv.matrix).toArray();
  for (const r of RIG) if (r.name !== 'mast' && segSeg(b0, b1, r.a, r.b) < 0.05 + r.r0) { boom++; name = 'boom on ' + r.name; }
  return { bad: cut + inside + boom > 0, cut, inside, boom, dMin, name };
}
function make(windSpeed) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather?.({ windDir: 0.8, windSpeed, wave: 1, chop: 1 }); ocean.setRogue?.(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
  const S = { scene, ocean, boat, t: 0, input: { rudder: 0, trim: 0 }, hold: null, sheet: null };
  S.step = (inp = S.input) => { S.t += h; SHARED.time.value = S.t; if (S.hold !== null) boat.heading = S.hold; if (S.sheet !== null) boat.sheet = S.sheet; ocean.update(S.t, boat.position); boat.update(h, S.t, inp); };
  return S;
}
const WIND_DIR = 0.8, ONLY = process.argv[2] || '';
const rows = [], total = { frames: 0, badFrames: 0, cutFrames: 0, insideFrames: 0, boomFrames: 0, minClear: 1e9, first: null, byPart: {} };
function tally(row, r, label) {
  if (!r) return;
  row.frames++; total.frames++;
  if (r.bad) { row.bad++; total.badFrames++; if (!total.first) total.first = label + ' ' + r.name; row.what[r.name] = (row.what[r.name] || 0) + 1; }
  if (r.cut) total.cutFrames++; if (r.inside) total.insideFrames++; if (r.boom) total.boomFrames++;
  total.minClear = Math.min(total.minClear, r.dMin); row.dMin = Math.min(row.dMin, r.dMin);
}
const newRow = (label) => { const r = { label, frames: 0, bad: 0, dMin: 1e9, what: {} }; rows.push(r); return r; };
if (!ONLY || ONLY === '1') for (const ws of [7, 13]) for (const reef of [0, 1, 2, 3]) for (const sheet of ['auto', 0.13, 0.45, 0.8, 1.15, 1.5]) {
  if (ws === 13 && sheet !== 'auto' && sheet !== 0.13 && sheet !== 1.5) continue;
  const S = make(ws); S.boat.reef = reef; S.boat.autoTrim = sheet === 'auto'; S.sheet = sheet === 'auto' ? null : sheet;
  const row = newRow(`steady wind ${ws} reef ${reef} sheet ${sheet}`);
  for (let deg = -180; deg < 180; deg += 15) {
    S.hold = WIND_DIR + Math.PI - deg * Math.PI / 180;
    for (let n = 0; n < 240; n++) { S.step(); if (n % 4 === 0) tally(row, check(S), `${row.label} twa ${deg} +${(n * h).toFixed(1)}s`); }
  }
}
if (!ONLY || ONLY === '2') for (const ws of [7, 16]) for (const reef of [0, 2]) for (const dir of [1, -1]) for (const auto of [true, false]) {
  const S = make(ws); S.boat.reef = reef; S.boat.autoTrim = auto; S.boat.heading = 2.2;
  const row = newRow(`circling wind ${ws} reef ${reef} ${dir > 0 ? 'port' : 'starboard'} ${auto ? 'auto' : 'hand'}`);
  for (let n = 0; n < 30 * 120; n++) {
    S.input.rudder = n < 300 ? 0 : dir * (Math.floor(n / 600) % 2 ? 1 : 0.5); S.input.trim = auto ? 0 : Math.sin(n * 0.004);
    S.step(); if (n % 3 === 0) tally(row, check(S), `${row.label} t ${(n * h).toFixed(1)}`);
  }
}
if (!ONLY || ONLY === '3') for (const ws of [7, 22]) for (const reef of [0, 2]) {
  const S = make(ws); S.boat.reef = reef; S.boat.autoTrim = true;
  const row = newRow(`flogging and hoisting wind ${ws} reef ${reef}`);
  for (const deg of [0, 10, -10, 25, -25, 40, 170, 180, -170]) {
    S.hold = WIND_DIR + Math.PI - deg * Math.PI / 180;
    for (let n = 0; n < 330; n++) {
      const crewed = n < 150 || n >= 230; S.boat.crewed = crewed;
      S.step(crewed ? S.input : null); if (n % 3 === 0) tally(row, check(S), `${row.label} twa ${deg} +${(n * h).toFixed(1)}s`);
    }
  }
}
console.log('scenario                                         frames  bad   nearest rig (m)  what');
for (const r of rows) console.log(`${r.label.padEnd(48)} ${String(r.frames).padEnd(7)} ${String(r.bad).padEnd(5)} ${r.dMin.toFixed(3).padEnd(16)} ${JSON.stringify(r.what)}`);
console.log(JSON.stringify(total, null, 1));
process.exitCode = total.badFrames ? 1 : 0;
