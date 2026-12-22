// The home islands from afar (farmland-far.js and each island's buildFar), without a browser:
//   node --import ./tests/reef/register.mjs tests/land/far-node.mjs [island,...]            checks
//   node --import ./tests/reef/register.mjs tests/land/far-node.mjs --stands [island,...]   writes islands-extra/far-stands.js again from the near islands
//  1. the worked land's far pieces: every building, wall, hedge and tree mass has its near one within 1.5 m, on the same ground, inside the
//     triangle allowance, no NaN, nothing under a gate wide enough to see;
//  2. the far trees and rocks: each stands within a few metres of near ones, most near trees have a far mass by them, none on a plot or a yard;
//  3. the far group costs no more draw calls than ALLOW_CALLS says, and builds in under 1.3 times what it takes without the worked land's far look.
import * as THREE from 'three';
import { writeFileSync, readFileSync } from 'node:fs';
import * as S from '../../shore.js';
import * as F from '../../farmland.js';
import * as FF from '../../farmland-far.js';
import { STANDS } from '../../islands-extra/far-stands.js';
import '../../flora.js';
import { ISLANDS } from '../../atlas.js';
import { makeToonMaterial } from '../../shared.js';
import { mulberry } from '../../islands/common.js';
const args = process.argv.slice(2), write = args.includes('--stands'), only = (args.find((a) => !a.startsWith('--')) || '').split(',').filter(Boolean);
let bad = 0; const fail = (m) => { console.log('  FAIL ' + m); bad++; };
const ctxOf = (I) => ({ makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } }), modOf = (I) => import(`../../islands/${I.kind}.js`);
let SNAP = null; S.onFinishIsland(function* (K) { SNAP = new Map([...K.sc.items].map(([k, l]) => [k, l.slice()])); });
const nearOf = async (I) => { const mod = await modOf(I), res = S.runToEnd(mod.build(I, ctxOf(I))); res.group.updateMatrixWorld(true); return { mod, res, snap: SNAP, H: mod.shape(I).height }; };

// ── the near trees and rocks of an island, by the kind of far mass that stands for them
const KIND = (name) => (/^isle-windtree$/.test(name) ? 'wind' : /^isle-(gumbo|pine)$/.test(name) ? 'gumbo' : /^isle-(buttonwood|seagrape)$/.test(name) ? 'bush' : /^mangrove-crown(-inland)?$|^isle-blackmangrove$/.test(name) ? 'mangrove' : /^isle-(rock[ABC]|slab|limeA)$/.test(name) ? 'rock' : /^isle-(canopy|bayrum)$/.test(name) ? 'canopy' : /^isle-palm\d$/.test(name) ? 'palm' : name === 'isle-shrubA' ? 'shrub' : null);
const WANT = { whalebone: { wind: 40, gumbo: 40, bush: 30, rock: 40 }, cliffs: { wind: 90, gumbo: 12, bush: 60, rock: 24 }, mangrove: { mangrove: 290 }, kelprock: { rock: 60 },
  volcano: { canopy: 170, palm: 36, shrub: 170 } };   // the most masses of each kind
function nearThings(res, H, kinds) {
  const out = {}, m = new THREE.Matrix4(), bb = new THREE.Box3(), col = {}, ic = new THREE.Color();
  res.group.traverse((o) => {
    const k = o.isInstancedMesh && KIND(o.name); if (!k || !(k in kinds)) return; const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const ca = g.attributes.color, lf = g.attributes.aLf, mean = [0, 0, 0]; let mc = 0; for (let i = 0; i < ca.count; i++) { if (lf && !(lf.getZ(i) > 0)) continue; mean[0] += ca.getX(i); mean[1] += ca.getY(i); mean[2] += ca.getZ(i); mc++; } for (let i = 0; i < 3; i++) mean[i] /= mc;   // of its leaves, where it has any
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); bb.copy(g.boundingBox).applyMatrix4(m); const x = (bb.min.x + bb.max.x) / 2, z = (bb.min.z + bb.max.z) / 2, y = H(x, z) ?? 0, h = bb.max.y - y, r = (bb.max.x - bb.min.x + bb.max.z - bb.min.z) / 4 * (k === 'rock' ? 0.8 : 0.82);
      if (k === 'rock' ? r < 1.9 || h < 1.3 || y + h < 1.2 : h < 1.5) continue; (out[k] ||= []).push({ x, z, r, h: h * (k === 'rock' ? 0.9 : 0.95) });
      if (o.instanceColor) o.getColorAt(i, ic); else ic.set(1, 1, 1); const c = (col[k] ||= [0, 0, 0, 0]), w = r * r; c[0] += mean[0] * ic.r * w; c[1] += mean[1] * ic.g * w; c[2] += mean[2] * ic.b * w; c[3] += w;
    }
  });
  return { out, col };
}
function merge(list, max) {   // the biggest first, each taking in those within `join` m of it; join grows until there are few enough
  for (let join = 1.5; ; join *= 1.15) {
    const M = []; for (const t of list.slice().sort((a, b) => b.r - a.r)) { let q = null, bd = join; for (const c of M) { const d = Math.hypot(c.x - t.x, c.z - t.z); if (d < bd) { bd = d; q = c; } } if (q) { q.a += t.r * t.r; q.sx += t.x * t.r * t.r; q.sz += t.z * t.r * t.r; q.sh += t.h * t.r * t.r; q.hi = Math.max(q.hi, t.h); } else M.push({ x: t.x, z: t.z, r: t.r, a: t.r * t.r, sx: t.x * t.r * t.r, sz: t.z * t.r * t.r, sh: t.h * t.r * t.r, hi: t.h }); }
    if (M.length <= max || join > 14) return M.sort((a, b) => b.a - a.a).slice(0, max).map((q) => ({ x: q.sx / q.a, z: q.sz / q.a, r: Math.min(Math.sqrt(q.a), q.r + join * 0.45), h: q.sh / q.a * 0.4 + q.hi * 0.6 }));
  }
}
if (write) {
  const all = { ...STANDS }; for (const id in WANT) { if (only.length ? !only.includes(id) : !STANDS[id]) continue; const I = ISLANDS.find((i) => i.id === id), { res, H } = await nearOf(I), { out, col } = nearThings(res, H, WANT[id]); all[id] = {};
    for (const k in WANT[id]) if (out[k]) { const M = merge(out[k], WANT[id][k]), c = col[k], hex = '#' + new THREE.Color(c[0] / c[3], c[1] / c[3], c[2] / c[3]).getHexString(); all[id][k] = [hex, M.flatMap((q) => [Math.round(q.x - I.x), Math.round(q.z - I.z), Math.round(q.r * 2), Math.max(1, Math.round(q.h * 2))])]; console.log(`${id} ${k}: ${out[k].length} near, ${M.length} far, ${hex}`); } }
  const head = "// Tidewright: where the home islands' far trees and big rocks stand (farmland-far.js farStands). Written by tests/land/far-node.mjs --stands from the\n// near islands: do not edit by hand. kind: [mean colour, [x, z from the island's middle (m), radius, height (half metres), ...]]\n";
  writeFileSync(new URL('../../islands-extra/far-stands.js', import.meta.url), head + 'export const STANDS = {\n' + Object.entries(all).map(([id, D]) => `  ${id}: {\n` + Object.entries(D).map(([k, [hex, l]]) => `    ${k}: ['${hex}', [${l.join(',')}]],`).join('\n') + '\n  },').join('\n') + '\n};\n'); process.exit(0);
}

// ── the checks
const ALLOW_CALLS = { cliffs: 5, volcano: 3, atoll: 2, mangrove: 1, whalebone: 3, cays: 4, kelprock: 2 };
const far3 = (g) => { let n = 0, t = 0, nan = 0; g.traverse((o) => { if (!o.isMesh) { if (o.isPoints) n++; return; } n++; t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; for (const k in o.geometry.attributes) if (!o.geometry.attributes[k].array.every(Number.isFinite)) nan++; }); return [n, t, nan]; };
for (const [id, plan] of F.LANDS) {
  if (only.length && !only.includes(id)) continue;
  const I = ISLANDS.find((i) => i.id === id), { mod, res, snap, H } = await nearOf(I), P = [], tris = FF.farLandTris(I, H, plan, { pieces: P }), max = FF.FAR_MAX[id] ?? FF.FAR_MAX.other, kinds = {};
  for (const p of P) kinds[p.kind] = (kinds[p.kind] || 0) + 1; console.log(`${id}: ${tris.length} triangles of far land: ${JSON.stringify(kinds)}`);
  if (tris.length > max) fail(`${tris.length} triangles (allowance ${max})`); if (tris.some(([a, b, c]) => ![...a, ...b, ...c].every(Number.isFinite))) fail('a corner that is not a number');
  if (P.reduce((a, p) => a + p.n, 0) !== tris.length) fail('the pieces do not add up to the triangles');
  const at = (re) => [...snap].filter(([k]) => re.test(k)).flatMap(([, l]) => { const o = []; for (let i = 0; i < l.length; i += 13) o.push([l[i], l[i + 2], l[i + 1]]); return o; }), nearest = (L, x, z) => L.reduce((b, p) => { const d = Math.hypot(p[0] - x, p[1] - z); return d < b[0] ? [d, p] : b; }, [Infinity, null]);
  const walls = at(/^field-wall/), hedges = at(/^field-hedge/), miss = {}, bump = (k) => { miss[k] = (miss[k] || 0) + 1; };
  for (const p of P) {
    if (F.BUILD[p.kind]) { if (!plan.buildings.some((b) => b.kind === p.kind && Math.hypot(b.x - p.x, b.z - p.z) < 1.5)) bump(p.kind); continue; }
    if (p.ends) {   // along the strip every metre: a section within 1.5 m, but for the openings (a gate, a trail); and it lies on the ground
      const L = p.kind === 'hedge' ? hedges : walls, [a, b] = p.ends, len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(2, Math.round(len)); let off = 0;
      for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[2] + (b[2] - a[2]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; if (nearest(L, x, z)[0] > 1.5) off++; if (Math.abs(y - H(x, z)) > 1) bump('ground'); }
      if (off > 7 || off > n * 0.6) bump(p.kind); continue;
    }
    if (nearest(at(new RegExp(`^${p.kind}$`)), p.x, p.z)[0] > 1.5) { bump(p.kind); if (args.includes('--say')) console.log('  no near', p.kind, p.x.toFixed(1), p.z.toFixed(1)); }
  }
  for (const k in miss) if (miss[k] > (/^crop/.test(k) ? Math.max(1, kinds[k] * 0.2) : (kinds[k] || P.length) * 0.08))   // (the near planting leaves out one tree in twenty at random, and more by the ways)
    fail(`${miss[k]} of ${kinds[k] ?? P.length} far ${k} pieces have no near one within 1.5 m`);
  // the trees and rocks
  const D = STANDS[id]; if (D) {   // (a wind-bent tree's crown may hang over a field wall by a couple of metres: on a plot means further in than that)
    const { out } = nearThings(res, H, WANT[id]);
    for (const k in WANT[id]) {
      const N = out[k] || [], M = []; const l = D[k]?.[1] || []; for (let i = 0; i < l.length; i += 4) M.push({ x: I.x + l[i], z: I.z + l[i + 1], r: l[i + 2] / 2 });
      const lone = M.filter((q) => !N.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < q.r + 3)).length, bare = N.filter((t) => !M.some((q) => Math.hypot(t.x - q.x, t.z - q.z) < q.r + 12)).length, plots = k === 'rock' ? 0 : M.filter((q) => (plan.fields || []).some((f) => F.inPoly(f.pts, q.x, q.z) && F.edgeDist(f.pts, q.x, q.z) > 2.5) && !(plan.props || []).some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 6)).length;
      console.log(`  ${k}: ${M.length} far for ${N.length} near, ${lone} with no near one by them, ${bare} near ones with no far one by them, ${plots} on plots`);
      if (lone > M.length * 0.1 || bare > N.length * (k === 'rock' ? 0.4 : 0.2)) fail(`the far ${k} stands no longer match the near ones: run this test with --stands ${id}`); if (plots > M.length * 0.03) fail(`${plots} far ${k} stands on plots`);
    }
  }
  // the group: calls, numbers, time. The old time is the group's now, less what this work takes, plus the default far fur where the stands took its place
  const ctx = ctxOf(I), g0 = mod.buildFar(I, ctx), g = g0.group || g0, [calls, all, nan] = far3(g); if (calls > ALLOW_CALLS[id]) fail(`${calls} far draw calls (${ALLOW_CALLS[id]} allowed)`); if (nan) fail(`${nan} far attributes hold NaN`);
  const shp = mod.shape(I), furred = D && id !== 'kelprock'; let whole = Infinity, own = Infinity, fur = furred ? Infinity : 0; for (let k = 0; k < 5; k++) { let t = performance.now(); const q = mod.buildFar(I, ctx); whole = Math.min(whole, performance.now() - t); S.disposeTree(q.group || q); t = performance.now(); FF.farLandTris(I, H, plan); FF.farStands(I, H); own = Math.min(own, performance.now() - t); if (furred) { t = performance.now(); const m = S.farFur(I, { ...shp, fur: undefined }, id === 'mangrove' ? { count: 650 } : id === 'volcano' ? {} : { count: 110 }); fur = Math.min(fur, performance.now() - t); m?.geometry.dispose(); } }
  const land = []; g.traverse((o) => { if (o.userData.land) land.push(o.name); });
  console.log(`  far group: ${calls} calls, ${Math.round(all)} triangles${land.length ? `, the land in ${land[0]}` : ', no far land yet'}; built in ${whole.toFixed(0)} ms, ${own.toFixed(1)} of it for this (${(whole - own + fur).toFixed(0)} ms without it)`);
  if (land.length) { const old = whole - own + fur; if (whole > old * 1.3 + 2) fail(`the far group takes ${(whole / old).toFixed(2)} times as long to build`); }
  S.disposeTree(g); res.dispose();
}
console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);
