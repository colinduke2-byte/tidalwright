// The farmland kit on show, for tests/land/look-node.mjs: a made-up island ('kit') with every building, prop, crop and boundary of farmland.js
// set out twice, on level ground (west) and on a bumpy hillside of about 0.28 (east), built by the real builder (landDress and the footpaths).
//   node --import ./tests/reef/register.mjs tests/land/look-node.mjs kit <out.png> on:<name>,<metres>[,<bearing>[,<eye height>]] ...
//     name: a building kind, a prop key, a crop, or edge-wall, edge-hedge, edge-rail, path; with ~ after it the one on the hillside (on:byre~,12,30)
//     --far draws every far look-alike in place of its near model; top: and eye: views work as on an island
//   Run by itself it checks what a picture can miss, and ends in PASS: rays at every solid model and building meet a front face first (solid
//   materials are single sided: a back face is a hole), wall and rail sections meet end to end on the hillside, crops stand on the ground.
import * as THREE from 'three';
import * as S from '../../shore.js';
import * as F from '../../farmland.js';
import { planIslandTrails, LAND_PATHS } from '../../trails.js';
import { pathToFileURL } from 'node:url';
import { makeToonMaterial } from '../../shared.js';
import { N, sm, mulberry } from '../../islands/common.js';

export const I = { id: 'kit', name: 'kit', kind: 'kit', x: 0, z: 0, r: 190, seed: 7 };
const height = (x, z) => 34 + sm(-6, 14, x) * (0.27 * z + 1.1 * N(x * 0.07, z * 0.07) + 0.3 * N(x * 0.23 + 4, z * 0.21)) - 90 * sm(190, 230, Math.hypot(x, z));
const at = {}, rect = (x, z, w, d, k = 0) => [[x - w / 2, z - d / 2 + k], [x + w / 2 - k, z - d / 2], [x + w / 2, z + d / 2 - k * 0.5], [x - w / 2 + k * 0.6, z + d / 2]];
export const PLAN = { stone: ['#efeadd', '#dcd6c6', '#f4f0e6', '#cfc8b6'], fields: [], buildings: [], props: [], paths: [], yards: [], joins: [] };
for (const [side, tag] of [[-1, ''], [1, '~']]) {
  let i = 0; const spot = (n, x, z) => { at[n + tag] = [x, z]; return [x, z]; };
  for (const kind of Object.keys(F.BUILD)) { const [x, z] = spot(kind, side * (20 + 13 * (i % 8)), -62 + 16 * Math.floor(i / 8)); PLAN.buildings.push({ kind, x, z, ry: 0.35, look: side < 0 ? 0 : 1 }); i++; }
  i = 0; for (const key of Object.keys(F.LAND_PROPS)) { if (/^(field|crop)-/.test(key)) continue; const [x, z] = spot(key, side * (20 + 4 * (i % 24)), -34 + 5 * Math.floor(i / 24)); PLAN.props.push({ key, x, z, ry: 0.5 }); i++; }
  i = 0; for (const crop of Object.keys(F.CROPS)) { const [x, z] = spot(crop, side * (24 + 19 * (i % 6)), -10 + 22 * Math.floor(i / 6)); PLAN.fields.push({ id: crop + tag, pts: rect(x, z, 17, 18, 1), crop, rows: 0.2, edge: null }); i++; }
  for (const [n, kind] of ['wall', 'hedge', 'rail'].entries()) {
    const [x, z] = spot('edge-' + kind, side * (32 + 34 * n), 52);
    PLAN.fields.push({ id: 'edge-' + kind + tag, pts: rect(x - 7, z, 14, 20, 2), edge: kind, crop: n === 0 ? 'greens' : null, ground: 'pasture', rows: 0, tumble: 0.12, gates: [{ e: 2, t: 0.5 }, { e: 0, t: 0.5, kind: 'stile' }] });
    PLAN.fields.push({ id: 'edge2-' + kind + tag, tumble: side > 0 ? 0.75 : 0.05, pts: [[x, z - 10], [x + 13, z - 12], [x + 15, z + 8], [x - 0.0, z + 9]], edge: [kind, kind, kind, null], ground: 'hay', strips: 4, gates: [{ e: 1, t: 0.4, kind: 'gap' }] });
  }
  spot('path', side * 60, 80); PLAN.paths.push({ id: 'way' + tag, pts: [[side * 14, 74], [side * 40, 82], [side * 60, 80], [side * 74, 64], [side * 82, 88], [side * 110, 84]], surface: 'grit' });
  spot('gate', side * 32 - 7, 62);
}
/** Build the scene as an island would: { base, res, at }. */
export function kitScene() {
  F.registerLand(I.id, PLAN); const land = F.landPaint(PLAN), base = { height }, paint = S.makePainter({});
  base.color = (x, z, h, ny, out) => land(x, z, h, ny, paint(x, z, h, ny, out));
  const res = S.runToEnd((function* () {
    const K = yield* S.beginIsland(I, base, { makeToonMaterial, THREE, groundAt: null, rng: mulberry(13), shore: S, budget: { ms: 6 } }, { cell: 8 });
    const t = performance.now(), trails = yield* planIslandTrails(K); yield* F.landDress(K, trails); F.LANDS.delete(I.id); LAND_PATHS.delete(I.id); /* flora.js's own hook, if it is loaded, must not dress it again */ const ms = performance.now() - t, items = new Map([...K.sc.items].map(([k, l]) => [k, l.slice()])), r = yield* S.finishIsland(K, null); return Object.assign(r, { items, landMs: ms });
  })());
  return { I, base, res, at };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let bad = 0; const fail = (m) => { console.log('  FAIL ' + m); bad++; };
  // 1. first hits from outside, from all round and above
  const rays = (name, pos, allow) => {
    const T = pos.length / 9, rng = mulberry(77), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i++) { const k = i % 3; if (k === 1 && pos[i] < 0) continue; lo[k] = Math.min(lo[k], pos[i]); hi[k] = Math.max(hi[k], pos[i]); }
    const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); let hit = 0, back = 0;
    for (let q = 0; q < 700; q++) {
      const t = [0, 1, 2].map((k) => lo[k] + (hi[k] - lo[k]) * rng()), a = rng() * 6.283, e = rng() * 1.1, d = [-Math.sin(a) * Math.cos(e), -Math.sin(e), -Math.cos(a) * Math.cos(e)], o = t.map((v, k) => v - d[k] * size * 2); let bf = 1e9, bb = 1e9;
      for (let i = 0; i < T; i++) {   // Moller and Trumbore, both faces
        const j = i * 9, e1 = [pos[j + 3] - pos[j], pos[j + 4] - pos[j + 1], pos[j + 5] - pos[j + 2]], e2 = [pos[j + 6] - pos[j], pos[j + 7] - pos[j + 1], pos[j + 8] - pos[j + 2]], p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-9) continue;
        const s = [o[0] - pos[j], o[1] - pos[j + 1], o[2] - pos[j + 2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det; if (u < 0 || u > 1) continue; const r = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det; if (v < 0 || u + v > 1) continue;
        const w = (e2[0] * r[0] + e2[1] * r[1] + e2[2] * r[2]) / det; if (o[1] + d[1] * w < 0) continue; if (det > 0) bf = Math.min(bf, w); else bb = Math.min(bb, w);
      }
      if (bf < 1e8 || bb < 1e8) { hit++; if (bb < bf - 0.004) back++; }
    }
    if (back > hit * allow) fail(`${name}: ${back} of ${hit} rays meet a back face first`); return back / Math.max(1, hit);
  };
  let worst = ['', 0]; const note = (n, v) => { if (v > worst[1]) worst = [n, v]; };
  for (const [k, d] of Object.entries(F.LAND_PROPS)) if (d[1] === 'solid') { note(k, rays(k, S.libGeo(k).geo.attributes.position.array, /wall/.test(k) ? 0.06 : 0.03));   // (a wall section's ends are open: a joint or a pier always covers them)
    if (d[3]) note(k + ' (far)', rays(k + ' (far)', d[3]().attributes.position.array, 0.03)); }
  for (const [k, D] of Object.entries(F.BUILD)) for (const look of [0, 1]) { const b = new S.Builder(1); D.draw(F.frameAt(b, 0, 0, 0, 0), { look }, mulberry(5), ['#ddd', '#ccc', '#eee'].map((c) => new THREE.Color(c))); note(`${k} ${look}`, rays(`${k} look ${look}`, b.pos, 0.03)); }
  console.log(`faces: worst ${worst[0]} ${(worst[1] * 100).toFixed(1)}% of rays`);
  // 2. joints: every section end that has a neighbour's end near it meets it in height
  const { res } = kitScene(), ends = [], off = {}; let joints = 0, gaps = 0, most = 0;
  for (const [key, l] of res.items) for (let i = 0; i < l.length; i += 13) {
    if (/^field-(wall|rail|hedge)/.test(key)) { const L = (/rail/.test(key) ? F.RAIL.seg : F.WALL.seg) * l[i + 7] / 2, t = l[i + 8], a = l[i + 3]; if (/hedge/.test(key) && l[i + 7] < 0.6) continue; for (const s of [-1, 1]) ends.push([l[i] + s * L * Math.cos(t) * Math.sin(a), l[i + 1] - s * L * Math.sin(t), l[i + 2] + s * L * Math.cos(t) * Math.cos(a), i, key.slice(0, 9)]); }
    if (/^crop-/.test(key)) { const g = height(l[i], l[i + 2]), d = l[i + 1] - g; if (d > 0.1 || d < -0.6) off[key] = (off[key] || 0) + 1; }
  }
  for (const e of ends) for (const f of ends) if (f !== e && f[4] === e[4] && f[3] !== e[3] && Math.hypot(e[0] - f[0], e[2] - f[2]) < 0.05) { joints++; const d = Math.abs(e[1] - f[1]); most = Math.max(most, d); if (d > 0.12) gaps++; }
  console.log(`joints: ${joints / 2}, most out of line ${(most * 100).toFixed(1)} cm`); if (!joints) fail('no joints found'); if (gaps > joints * 0.02) fail(`${gaps / 2} of ${joints / 2} joints more than 12 cm apart`); for (const [k, n] of Object.entries(off)) fail(`${n} ${k} off the ground`);
  console.log(`land built in ${res.landMs.toFixed(0)} ms`); console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);
}
