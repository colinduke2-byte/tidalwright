// The farmland kit on show, for tests/land/look-node.mjs: a made-up island ('kit') with every building, prop, crop and boundary of farmland.js
// set out twice, on level ground (west) and on a bumpy hillside of about 0.28 (east), built by the real builder (landDress and the footpaths).
//   node --import ./tests/reef/register.mjs tests/land/look-node.mjs kit <out.png> on:<name>,<metres>[,<bearing>[,<eye height>]] ...
//     name: a building kind, a prop key, a crop, or edge-wall, edge-hedge, edge-rail, path; with ~ after it the one on the hillside (on:byre~,12,30)
//     --far draws every far look-alike in place of its near model; top: and eye: views work as on an island
//   Alone (no arguments): checks the winding and the joints of the kit (closed models face outward, sections meet, crops stand on the ground) and ends in PASS.
import * as THREE from 'three';
import * as S from '../../shore.js';
import * as F from '../../farmland.js';
import { planIslandTrails } from '../../trails.js';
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
    PLAN.fields.push({ id: 'edge2-' + kind + tag, pts: [[x, z - 10], [x + 13, z - 12], [x + 15, z + 8], [x - 0.0, z + 9]], edge: [kind, kind, kind, null], ground: 'hay', strips: 4, gates: [{ e: 1, t: 0.4, kind: 'gap' }] });
  }
  spot('path', side * 60, 80); PLAN.paths.push({ id: 'way' + tag, pts: [[side * 14, 74], [side * 40, 82], [side * 60, 80], [side * 74, 64], [side * 82, 88], [side * 110, 84]], surface: 'grit' });
  spot('gate', side * 32 - 7, 62);
}
/** Build the scene as an island would: { base, res, at }. */
export function kitScene() {
  F.registerLand(I.id, PLAN); const land = F.landPaint(PLAN), base = S.makePainter ? { height } : null, paint = S.makePainter({});
  base.color = (x, z, h, ny, out) => land(x, z, h, ny, paint(x, z, h, ny, out));
  const t0 = performance.now(), res = S.runToEnd((function* () {
    const K = yield* S.beginIsland(I, base, { makeToonMaterial, THREE, groundAt: null, rng: mulberry(13), shore: S, budget: { ms: 6 } }, { cell: 8 });
    const t = performance.now(), trails = yield* planIslandTrails(K); yield* F.landDress(K, trails); const ms = performance.now() - t, items = new Map([...K.sc.items].map(([k, l]) => [k, l.slice()])), r = yield* S.finishIsland(K, null); return Object.assign(r, { items, landMs: ms });
  })());
  void t0; return { I, base, res, at };
}
