// What the worked land (farmland.js plans) costs in a view, without a browser: tests/perf/views.mjs counts a frame in the real renderer; this
// counts, by the same rules, the part of that frame the plans can change: the island's own near group.
//   node --import ./tests/reef/register.mjs tests/land/view-cost-node.mjs [island,...] [--keys] [--all]
// Each island is built twice, with its plan and without (LANDS and LAND_PATHS emptied first, as farmland-node.mjs does), and drawn on paper:
//   focus    the boat at the helm, the walker on foot: res.update(focus) re-packs lod.js's near and far sets and the shadow stand-ins
//   camera   camera.js at rest: 38 degrees, 16:9, far plane 2000; the helm's boom 78 m at 0.185 rad with its look ahead, the walker's 9 m at 0.3
//   main     every visible mesh whose bounding sphere meets the camera's frustum: count x triangles; an empty set is no draw (three r160)
//   shadow   every caster whose sphere meets the sun's shadow box (180 m wide, 300 m deep, 11 o'clock sun), and the stand-ins, which are never culled
// Not counted, since no plan changes them: ground tiles, water, sky, town, boats, people, the mirrored pass and the far shadow (both draw
// landproxy.js's coarse islands). A total here is therefore the island's part of a view, not the view.
// Views: views.mjs's <island>-300m and Gullhaven harbour ones, then the worst place on each planned island: a walker at every yard, building,
// gate, plot and path bend, looking every way (12 bearings).
// Fails when a plan adds more than SEA or FOOT triangles or MAX_CALLS draws to any view, or a view whose whole cost is known passes the budget.
// --keys: the props that cost most in every view (always printed for the dearest and for a view that fails); --all: every island's worst five.
import * as THREE from 'three';
import * as S from '../../shore.js';
import * as F from '../../farmland.js';
import * as T from '../../trails.js';
import '../../flora.js';
import { hookShadowPass, SHADOW_ONLY_LAYER } from '../../lod.js';
import { keyDirAt } from '../../sky.js';
import { ISLANDS } from '../../atlas.js';
import { makeToonMaterial, SHARED } from '../../shared.js';
import { mulberry } from '../../islands/common.js';
// What a plan may add to one view: SEA for the views from a boat, FOOT for a walker in the middle of the fields, who sees none of the harbour's ships
// and little of the town. Both leave Gullhaven's known frames at least 10 % under the budget (the whole-frame checks below are the real limit).
export const SEA = 135000, FOOT = 280000, MAX_CALLS = 40, BUDGET = { tris: 1.7e6, calls: 400 };
// Whole frames measured in the real renderer before the plans were made; the plans' difference is added to them. Harbour and cliffs-300m triangles:
// docs/BACKLOG.md, Phase 14 islands review group B. The rest are the dearest of the runs kept in tests/perf/out (cliffs-300m draws p8shores, the quay polish
// and barque); the ship is the harbour view plus what the dearest full ship added to it there (55 to 68 k triangles in before.json
// and now.json, 41 draws in barque.json), rounded up.
const MEASURED = { 'gullhaven-harbour-helm': { tris: 1.34e6, calls: 270 }, 'cliffs-300m': { tris: 0.94e6, calls: 178 }, 'gullhaven-quay-walk': { tris: 1.138e6, calls: 206 }, 'gullhaven-harbour, a ship': { tris: 1.41e6, calls: 312 } };
const args = process.argv.slice(2), KEYS = args.includes('--keys'), ALL = args.includes('--all'), only = (args.find((a) => !a.startsWith('--')) || '').split(',').filter(Boolean);
let bad = 0; const fail = (m) => { console.log('  FAIL ' + m); bad++; };
hookShadowPass({ shadowMap: { render() {} } });   // the game's own setting: stand-ins live on the shadow pass's layer (before anything is built)
const sun = keyDirAt(11, SHARED.sunDir.value) || SHARED.sunDir.value;

async function build(I, plan) {
  F.LANDS.delete(I.id); T.LAND_PATHS.delete(I.id); if (plan) F.registerLand(I.id, plan);
  const mod = await import(`../../islands/${I.kind}.js`);
  const res = S.runToEnd(mod.build(I, { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } }));
  res.group.updateMatrixWorld(true);
  const list = [];   // every drawable, with its sphere in world metres (the sets only re-pack: the sphere holds them all)
  res.group.traverse((o) => { if (!(o.isMesh || o.isPoints || o.isLine) || o.material?.colorWrite === false && !o.castShadow) return;
    if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); } else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    list.push({ o, s: (o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere).clone().applyMatrix4(o.matrixWorld) }); });
  return { I, res, list, H: (x, z) => mod.shape(I).height(x, z) ?? -40 };
}
const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000), sh = new THREE.OrthographicCamera(-90, 90, 90, -90, 1, 300), m4 = new THREE.Matrix4(), fr = new THREE.Frustum(), fs = new THREE.Frustum(), at = new THREE.Vector3();
function aim(v, H) {   // camera.js, settled
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), helm = v.kind === 'helm', k = v.boat || 1, d = helm ? 78 * k : 9, p = helm ? 0.185 : 0.3, lead = helm ? 0.27 * d : 0, side = helm ? 0 : 0.1 * d;
  at.set(v.x + fx * lead - fz * side, 0, v.z + fz * lead + fx * side); if (!helm) at.y = Math.max(v.y + 1.5, H(at.x, at.z) + 0.4);
  cam.position.set(at.x - fx * Math.cos(p) * d, at.y + Math.sin(p) * d, at.z - fz * Math.cos(p) * d); if (!helm) cam.position.y = Math.max(cam.position.y, H(cam.position.x, cam.position.z) + 0.6);
  cam.lookAt(at); cam.updateMatrixWorld(true); fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
}
function light(v) { sh.position.set(v.x + sun.x * 120, v.y + sun.y * 120, v.z + sun.z * 120); at.set(v.x, v.y, v.z); sh.lookAt(at); sh.updateMatrixWorld(true); fs.setFromProjectionMatrix(m4.multiplyMatrices(sh.projectionMatrix, sh.matrixWorldInverse)); }
const shown = (o) => { for (let q = o; q; q = q.parent) if (q.visible === false) return false; return true; };
const trisOf = (o) => { if (!o.isMesh) return 0; const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count, r = g.drawRange.count; return Math.min(n, r) / 3 * (o.isInstancedMesh ? o.count : 1); };
const drawsOf = (o) => { const m = Array.isArray(o.material) ? o.material : [o.material]; return m.reduce((a, q) => a + (q.transparent && q.side === THREE.DoubleSide && q.forceSinglePass === false ? 2 : 1), 0); };
/** One frame of a built island: { tris, calls, keys: name -> [draws, triangles] }. The sets must be packed for v already (pack). */
function count(B, v, keys = null) {
  let tris = 0, calls = 0; const add = (o, n, pass) => { const t = trisOf(o) * n; tris += t; calls += n; if (keys) { const k = pass + ' ' + (o.name || o.type).replace(/^shadow-/, '').replace(/-far$/, ''), e = keys.get(k) || [0, 0]; e[0] += n; e[1] += t; keys.set(k, e); } };
  for (const { o, s } of B.list) {
    if ((o.isInstancedMesh && !o.count) || !shown(o)) continue; const only = o.layers.mask === 1 << SHADOW_ONLY_LAYER;
    if (!only && (!o.frustumCulled || fr.intersectsSphere(s)) && o.material.colorWrite !== false) add(o, drawsOf(o), 'main');
    if (o.castShadow && o.isMesh && (!o.frustumCulled || fs.intersectsSphere(s))) add(o, 1, 'shadow');
  }
  return { tris: Math.round(tris), calls };
}
const pack = (B, v) => { for (let i = 0; i < 2; i++) B.res.update(0.016, 1 + i * 0.016, { x: v.x, y: v.y, z: v.z }); };
const M = (n) => (n / 1e6).toFixed(3) + ' M', D = (n) => (n < 0 ? '-' : '+') + Math.round(Math.abs(n) / 100) / 10 + ' k';

const rows = [];
function show(name, v, on, off) {
  aim(v, on.H); light(v); const ka = new Map(), kb = new Map(), a = count(on, v, ka), b = count(off, v, kb), dt = a.tris - b.tris, dc = a.calls - b.calls;
  rows.push({ name, dt, dc, on: a, off: b }); console.log(`  ${name.padEnd(30)} with ${M(a.tris)} ${String(a.calls).padStart(3)}   without ${M(b.tris)} ${String(b.calls).padStart(3)}   plan ${D(dt)}, ${dc >= 0 ? '+' : ''}${dc} calls`);
  const most = /^\w+: /.test(name) || /walk/.test(name) ? FOOT : SEA, over = dt > most || dc > MAX_CALLS;
  if (KEYS || over) { const df = [...new Set([...ka.keys(), ...kb.keys()])].map((k) => { const p = ka.get(k) || [0, 0], q = kb.get(k) || [0, 0]; return [k, p[0] - q[0], p[1] - q[1]]; }).filter((r) => r[1] || r[2]).sort((p, q) => q[2] - p[2]); for (const [k, c, t] of [...df.slice(0, 9), ...df.slice(9).slice(-3)]) console.log(`      ${k.padEnd(28)} ${D(t)}, ${c >= 0 ? '+' : ''}${c}`); }
  if (dt > most) fail(`${name}: the plan adds ${dt} triangles (at most ${most})`); if (dc > MAX_CALLS) fail(`${name}: the plan adds ${dc} draws (at most ${MAX_CALLS})`);
  const w = MEASURED[name]; if (w) { const t = w.tris + dt, c = w.calls ? w.calls + dc : null; console.log(`      whole view: ${M(w.tris)} measured + plan = ${M(t)}${c ? `, ${w.calls} + ${dc} = ${c} calls` : ''} (budget 1.7 M, 400): ${((1 - t / BUDGET.tris) * 100).toFixed(0)} % to spare`); if (t > BUDGET.tris || c > BUDGET.calls) fail(`${name} passes the view budget`); }
}
for (const [id, plan] of [...F.LANDS]) {
  if (only.length && !only.includes(id)) continue; const I = ISLANDS.find((i) => i.id === id); if (!plan || !I) continue;
  const off = await build(I, null), on = await build(I, plan), H = on.H, both = (v) => { pack(on, v); pack(off, v); };
  console.log(`${id} (near group ${M(on.res.stats.near.tris)}, ${M(off.res.stats.near.tris)} without its plan)`);
  const helm = (name, x, z, tx, tz, o = {}) => { const v = { kind: 'helm', x, y: 0, z, yaw: Math.atan2(tx - x, tz - z), ...o }; both(v); show(name, v, on, off); };
  { const l = Math.hypot(I.x, I.z), d = I.r + 300; helm(`${id}-300m`, I.x - I.x / l * d, I.z - I.z / l * d, I.x, I.z); }
  if (id === 'cliffs') {   // town.js: the quay runs from (-1543, -3056.5) 29 m east; its end is 2 m short of that, and the harbour view 70 m further out
    helm('gullhaven-harbour-helm', -1446, -3056.5, -1543, -3056.5); helm('gullhaven-harbour, a ship', -1446, -3056.5, -1543, -3056.5, { boat: 1.7 });
    { const v = { kind: 'walk', x: -1540, y: 1.35, z: -3056.5, yaw: Math.atan2(0.83, 0.56) + 2.4 }; both(v); show('gullhaven-quay-walk', v, on, off); }
    helm('gullhaven, the approach', -1440, -2850, -1560, -3100); helm('gullhaven, the inlet mouth', -1500, -3010, -1540, -3180);
  }
  // the worst place to stand
  const mid = (f) => f.pts.reduce((a, p) => [a[0] + p[0] / f.pts.length, a[1] + p[1] / f.pts.length], [0, 0]), spots = [...(plan.yards || []).map((y) => [y.x, y.z]), ...(plan.buildings || []).map((b) => [b.x + Math.sin(b.ry || 0) * 5, b.z + Math.cos(b.ry || 0) * 5]), ...(plan.fields || []).map(mid), ...(plan.paths || []).flatMap((p) => p.pts.filter((_, i) => i % 3 === 0))], tried = [];
  for (const [x, z] of spots) { const y = H(x, z); if (y < 0.4) continue; const v = { kind: 'walk', x, y, z }; both(v); light(v); for (let k = 0; k < 12; k++) { v.yaw = k / 12 * Math.PI * 2; aim(v, H); const a = count(on, v), b = count(off, v); tried.push({ v: { ...v }, dt: a.tris - b.tris, dc: a.calls - b.calls, t: a.tris }); } }
  const seen = new Set(), say = (what, q) => { const k = [q.v.x, q.v.z, q.v.yaw].join(); if (seen.has(k)) return; seen.add(k); both(q.v); show(`${id}: ${what} (${q.v.x.toFixed(0)}, ${q.v.z.toFixed(0)}) ${(q.v.yaw * 180 / Math.PI).toFixed(0)}°`.padEnd(30), q.v, on, off); };
  if (tried.length) { const by = (k) => tried.slice().sort((a, b) => b[k] - a[k]); for (const q of by('dt').slice(0, ALL ? 5 : 1)) say('most added', q); say('most draws added', by('dc')[0]); say('dearest', by('t')[0]); }
  on.res.dispose(); off.res.dispose();
}
if (rows.length) {
  const w = (k) => rows.reduce((a, b) => (b[k] > a[k] ? b : a)), t = w('dt'), c = w('dc'); console.log(`most triangles added: ${D(t.dt)} in ${t.name.trim()}; most draws added: ${c.dc} in ${c.name.trim()}`);
  // a bound for the views on foot that nobody has measured: all that is not the island on the quay (the whole town, ground, water, boats, people) with the dearest island view
  const g = rows.filter((r) => r.name.startsWith('cliffs: ')), q = rows.find((r) => r.name === 'gullhaven-quay-walk'); if (q && g.length) { const m = MEASURED[q.name], t = m.tris - q.off.tris + Math.max(...g.map((r) => r.on.tris)), k = m.calls - q.off.calls + Math.max(...g.map((r) => r.on.calls)); console.log(`Gullhaven on foot, at most: ${M(t)}, ${k} calls (all else on the quay ${M(m.tris - q.off.tris)}, ${m.calls - q.off.calls}, + the dearest island part): ${((1 - t / BUDGET.tris) * 100).toFixed(0)} % to spare`); if (t > BUDGET.tris || k > BUDGET.calls) fail('Gullhaven on foot may pass the view budget'); }
}
console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);
