// The Phase 8 land rework (agent landforms) with no page: node tests/land/landforms-node.mjs
// Prints PASS or FAIL per check and exits 1 on a failure. It checks:
//   - every place another module fixed on an island's ground (dive marks, nests, star stones) is inside a kept circle
//     (islands/landform.js KEEP), and the ground there is exactly what it was without the land rework
//   - the Emberpeak trail, crater lake, hot springs, rope bridge and the lava tube and temple (discoveries.js) are where
//     they were, and no stream crosses the trail or the springs
//   - the streams (streams.js): the bed never rises downstream, the water never stands above its banks or floats over
//     lower ground, each fall drops as much as the table says into its pool, each pool is held by its rim, and the swim
//     rules read as the draft says
//   - Whalebone's new coves and headland are in its coastline, its dry valleys are lower than the ground beside them,
//     the wave-cut platforms are level rock just above the sea
//   - the height lookups cost at most 1.6 times what they did (or at most 0.6 microseconds more)
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.removeEventListener ??= () => {};

let fails = 0;
const ok = (name, cond, extra = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`); };

const { ISLANDS } = await import('../../atlas.js');
const LF = await import('../../islands/landform.js');
const ST = await import('../../streams.js');
const CD = await import('../../cliffdive.js');
const NC = await import('../../nestclimb.js');
const { CARVINGS } = await import('../../carvings.js');
const D = await import('../../discoveries.js');
const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
const kinds = {};
for (const k of ['volcano', 'whalebone', 'cliffs', 'kelprock']) kinds[k] = await import(`../../islands/${k}.js`);

// shapes with the rework on and off (shape() reads the switch when it runs; whalebone's height reads it per call, so each
// check below runs its "off" lookups with the switch off)
const shapes = (on) => { LF.LANDFORMS.on = on; const w = D.withDiscoveries(kinds), out = {}; for (const k in kinds) out[k] = w[k].shape(ISL[k]); LF.LANDFORMS.on = true; return out; };
const OFF = shapes(false), ON = shapes(true);
const TAU48 = Math.PI * 2 / 48;
const hOff = (k, x, z) => { LF.LANDFORMS.on = false; const h = OFF[k].height(x, z); LF.LANDFORMS.on = true; return h; };
const hOn = (k, x, z) => ON[k].height(x, z);

// ---- 0. cost (first, before the checks below switch the rework on and off thousands of times) -------------------------------------------------------------------------------------------------------
for (const k of ['volcano', 'whalebone']) {
  const I = ISL[k], N = 20000, xs = new Float64Array(N), zs = new Float64Array(N);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * I.r * 1.4; xs[i] = I.x + Math.sin(a) * d; zs[i] = I.z + Math.cos(a) * d; }
  const once = (on) => { const S = on ? ON[k] : OFF[k]; LF.LANDFORMS.on = on; const t0 = performance.now(); let s = 0; for (let i = 0; i < N; i++) s += S.height(xs[i], zs[i]) ?? 0; const t = performance.now() - t0; LF.LANDFORMS.on = true; return t; };
  let a = Infinity, b = Infinity;
  const cheap = () => b / a <= 1.6 || (b - a) / N * 1000 <= 0.6;
  for (let tryN = 0; tryN < 3 && !cheap(); tryN++) for (let r = 0; r < 31; r++) { a = Math.min(a, once(false)); b = Math.min(b, once(true)); }   // short runs alternated, best of 31 (the machine is shared and noisy)
  ok(`${k}: a height lookup costs at most 1.6 times what it did, or at most 0.6 us more`, cheap(), `${(a / N * 1000).toFixed(2)} -> ${(b / N * 1000).toFixed(2)} us`);
}

// ---- 1. fixed places are kept, and their ground is unchanged -------------------------------------------------------
const fixed = [];
for (const s of CD.DIVE.spots) if (ON[s.isle]) { fixed.push({ who: `dive mark ${s.id}`, isle: s.isle, x: s.x, z: s.z }); if (s.foot) fixed.push({ who: `dive mark ${s.id} foot`, isle: s.isle, x: s.foot.x, z: s.foot.z }); }
for (const s of NC.NESTS.sites) if (ON[s.isle]) for (const k of ['nest', 'view', 'foot', 'feather']) if (s[k]) fixed.push({ who: `nest ${s.id} ${k}`, isle: s.isle, x: s[k].x, z: s[k].z });
for (const c of CARVINGS) { const I = ISLANDS.find((q) => Math.hypot(q.x - c.site.x, q.z - c.site.z) < q.r * 1.3); if (I && ON[I.id]) fixed.push({ who: `star stone ${c.id}`, isle: I.id, x: c.site.x, z: c.site.z }); }
ok('the fixed places on the reworked islands are found (dive marks, nests, star stones)', fixed.length >= 20, `${fixed.length} places`);
for (const f of fixed) {
  const inKeep = LF.KEEP[f.isle].some((k) => Math.hypot(f.x - k.x, f.z - k.z) <= k.r - 4);
  let worst = 0;
  for (let a = 0; a < 16; a++) for (const r of [0, 3, 6]) {
    const x = f.x + Math.sin(a * 0.3927) * r, z = f.z + Math.cos(a * 0.3927) * r, d = Math.abs((hOn(f.isle, x, z) ?? 0) - (hOff(f.isle, x, z) ?? 0));
    if (d > worst) worst = d;
  }
  ok(`${f.who} (${f.isle}): inside a kept circle and the ground within 6 m is as it was`, inKeep && worst < 1e-6, `change ${worst.toExponential(1)} m`);
}

// every kept circle (towns, harbours, caves, arches, docks ...): on an island this rework reshapes, the ground inside the circle
// (its centre and rings at a third, two thirds and the edge less 4 m) is what it was; on the islands it does not reshape
// (Palm Ring, Lantern Cays) the circle is listed for the next change of their shape
{
  let n = 0, bad = [];
  for (const [isle, list] of Object.entries(LF.KEEP)) for (const k of list) {
    if (!ON[isle]) continue;
    let worst = 0;
    for (const f of [0, 1 / 3, 2 / 3, 1]) for (let a = 0; a < 16; a++) {
      const r = Math.max(0, k.r - 4) * f, x = k.x + Math.sin(a * 0.3927) * r, z = k.z + Math.cos(a * 0.3927) * r;
      worst = Math.max(worst, Math.abs((hOn(isle, x, z) ?? 0) - (hOff(isle, x, z) ?? 0)));
    }
    n++; if (worst >= 1e-6) bad.push(`${k.what} ${worst.toFixed(3)} m`);
  }
  ok('every kept circle on a reshaped island keeps its ground as it was', n > 40 && !bad.length, bad.length ? bad.join('; ') : `${n} circles`);
}
{ // the kept circles named after another module's place stand where that module puts it
  const SC = await import('../../seacaves.js'), GH = await import('../../islands-extra/gullhaven.js'), LH = await import('../../lighthouse.js');
  const near = (isle, x, z, tol) => (LF.KEEP[isle] || []).some((k) => Math.hypot(k.x - x, k.z - z) <= tol);
  const caves = SC.CAVES || SC.SEACAVES || [];
  ok('every sea cave mouth has a kept circle round it', caves.length >= 4 && caves.every((C) => (LF.KEEP[C.isle] || []).some((k) => Math.hypot(k.x - C.x, k.z - C.z) <= 2)), `${caves.length} caves`);
  const G = GH.gullPlan(ISL.cliffs, null), V = ON.volcano.plan, E = ON.volcano.ember;
  ok('Gullhaven: the arches, the tide-gate cave and the lookout are kept', G.arches.every((A) => near('cliffs', A.x, A.z, 1)) && near('cliffs', G.cave.x, G.cave.z, 1) && near('cliffs', G.look.x, G.look.z, 1));
  ok('Emberpeak: the hot springs, the rope bridge, the trail foot, the vent and the crater are kept', E.pools.every((q) => near('volcano', q.x, q.z, 1)) && near('volcano', E.bridge.x, E.bridge.z, 1) && near('volcano', E.start.x, E.start.z, 1) && near('volcano', V.vent.x, V.vent.z, 1) && near('volcano', ISL.volcano.x, ISL.volcano.z, 1));
  ok('Lantern Cays: the tower is kept', near('cays', LH.TOWER.X, LH.TOWER.Z, 1));
}

// ---- 2. Emberpeak's own places -----------------------------------------------------------------------------------
const E0 = OFF.volcano.ember, E1 = ON.volcano.ember;
ok('Emberpeak: the trail is the same', E0 && E1 && E0.trail.pts.length === E1.trail.pts.length && E0.trail.pts.every((p, i) => p[0] === E1.trail.pts[i][0] && p[1] === E1.trail.pts[i][1]));
{
  let worst = 0; for (const p of E1.trail.pts) worst = Math.max(worst, Math.abs(hOn('volcano', p[0], p[1]) - hOff('volcano', p[0], p[1])));
  for (const q of [...E1.pools, ...E1.fumaroles, E1.bridge]) if (q) worst = Math.max(worst, Math.abs(hOn('volcano', q.x, q.z) - hOff('volcano', q.x, q.z)));
  ok('Emberpeak: the ground under the trail, the hot springs, the vents and the rope bridge is as it was', worst < 1e-6, `change ${worst.toExponential(1)} m`);
  const I = ISL.volcano; let crater = 0; for (let a = 0; a < 24; a++) for (const r of [0, 20, 40, 60]) { const x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r; crater = Math.max(crater, Math.abs(hOn('volcano', x, z) - hOff('volcano', x, z))); }
  ok('Emberpeak: the crater and its lake are as they were', crater < 1e-6);
}
{ // discoveries.js sites the lava tube and the temple terrace by marching out along a bearing until the sea floor is deep
  // enough (its march() and TM.Y = -23): the same march on both grounds must stop at the same place, on the same ground
  const I = ISL.volcano, march = (h, b, from, to, test) => { for (let d = from; d <= to; d += 3) { const x = I.x + Math.sin(b) * d, z = I.z + Math.cos(b) * d; if (test(h(x, z))) return { x, z, d }; } return null; };
  const sites = (h) => { const a = march(h, 1.95, 60, 1200, (v) => v < -7.5), b = a && march(h, 1.95, a.d + 20, a.d + 110, (v) => v < -22), c = march(h, 2.75, 60, 1200, (v) => v < -22); return [a, b, c]; };
  const s0 = sites((x, z) => hOff('volcano', x, z)), s1 = sites((x, z) => hOn('volcano', x, z));
  let worst = 0;
  for (const p of s1) if (p) for (let k = 0; k < 40; k++) { const x = p.x + (k % 8 - 4) * 4, z = p.z + ((k / 8 | 0) - 2) * 6; worst = Math.max(worst, Math.abs(hOn('volcano', x, z) - hOff('volcano', x, z))); }
  ok('Emberpeak: the lava tube and the temple terrace (discoveries.js) are sited where they were, on the same ground', JSON.stringify(s0) === JSON.stringify(s1) && worst < 1e-6, `change ${worst.toExponential(1)} m`);
}

{ // outposts.js searches the shore for its sites when the game starts: they must come out where they did
  const O = await import('../../outposts.js');
  for (const S of O.SITES.filter((q) => ON[q.island])) {
    const I = ISL[S.island], a = O.findSite((x, z) => hOff(S.island, x, z) ?? -50, I, S), b = O.findSite((x, z) => hOn(S.island, x, z) ?? -50, I, S);
    ok(`outpost ${S.id}: the shore search finds the same place`, !!a && !!b && Math.hypot(a.x - b.x, a.z - b.z) < 0.01, a && b ? `${Math.hypot(a.x - b.x, a.z - b.z).toFixed(2)} m apart` : 'not found');
  }
}

// ---- 3. streams -----------------------------------------------------------------------------------------------------
const chans = [...(ON.volcano.streams || []), ...(ON.whalebone.streams || []), ...(ON.cliffs.streams || [])];
ok('four streams are cut (Fern fall, Shingle run, Spring cut, and the nameless bourne on Gullhaven)', chans.map((c) => c.def.id).sort().join() === 'fern-fall,shingle-run,spring-cut,west-bourne');
ok('the nameless bourne is listed nowhere a player reads', !ST.streamSites().some((s) => !s.name || s.id === 'west-bourne'));
for (const C of chans) {
  const id = C.def.id, isle = C.def.isle, H = (x, z) => hOn(isle, x, z);
  let up = 0; for (let i = 1; i < C.n; i++) up = Math.max(up, C.bed[i] - C.bed[i - 1]);
  ok(`${id}: the bed never rises downstream`, up <= 1e-6, `largest rise ${up.toFixed(4)} m`);
  ok(`${id}: it starts on land and reaches the sea`, C.bed[0] > 8 && C.bed[C.n - 1] < 0, `source ${C.bed[0].toFixed(1)} m, mouth ${C.bed[C.n - 1].toFixed(1)} m`);
  let floatW = 0, spill = 0, wetN = 0;
  for (let i = 1; i < C.n - 1; i++) {
    const y = C.bed[i] + C.water; if (y < 0.3 || C.pools.some((Q) => Math.abs(C.s[i] - Q.s) < Q.r + 2) || C.falls.some((F) => Math.abs(C.s[i] - F.s) < 3)) continue;
    wetN++;
    const dx = C.P[i + 1][0] - C.P[i - 1][0], dz = C.P[i + 1][1] - C.P[i - 1][1], l = Math.hypot(dx, dz), px = -dz / l, pz = dx / l, w = C.W[i];
    floatW = Math.max(floatW, H(C.P[i][0], C.P[i][1]) - y);                                         // ground above the water in mid-stream
    for (const sd of [-1, 1]) spill = Math.max(spill, y - H(C.P[i][0] + px * w * 1.05 * sd, C.P[i][1] + pz * w * 1.05 * sd));   // banks lower than the water
  }
  ok(`${id}: the water runs in its bed (mid-stream ground below the water) over ${wetN} samples`, wetN > 20 && floatW <= 0.02, `worst ${floatW.toFixed(3)} m`);
  ok(`${id}: the banks hold the water (ground at the bed's edge at most 10 cm below it)`, spill <= 0.1, `worst ${spill.toFixed(3)} m`);
  for (const F of C.falls) {
    const want = C.def.falls[0].drop;
    ok(`${id}: the fall drops ${want} m`, Math.abs(F.top - F.foot - want) < 0.6, `${(F.top - F.foot).toFixed(2)} m`);
    let gap = -1; for (let i = F.i + 1; i < C.n && gap < 0; i++) if (C.bed[i] < 0) gap = C.s[i] - C.s[F.i];
    if (id === 'west-bourne') { ok(`${id}: the fall lands in the sea`, F.foot < 0.8 && gap >= 0 && gap < 6, `foot ${F.foot.toFixed(2)} m, the bed is under the sea ${gap.toFixed(1)} m on`); continue; }   // a cliff-top stream: no plunge pool
    ok(`${id}: the fall lands in its pool`, C.pools.some((Q) => Math.hypot(Q.x - F.x, Q.z - F.z) < Q.r + 14 && Math.abs(Q.level - F.foot) < 0.8));
  }
  for (const Q of C.pools) {
    let low = Infinity, n = 0;
    for (let a = 0; a < 48; a++) {
      const x = Q.x + Math.sin(a * TAU48) * Q.r * 1.15, z = Q.z + Math.cos(a * TAU48) * Q.r * 1.15, o = C.near(x, z);
      if (o.d < C.W[o.i] + 1.2 && o.s > Q.s) continue;   // the outflow
      low = Math.min(low, H(x, z) - Q.level); n++;
    }
    ok(`${id}: the pool is held by its rim (ground round it at or above the water)`, low >= -0.02, `lowest ${low.toFixed(3)} m over ${n} points`);
    const mid = H(Q.x, Q.z); ok(`${id}: the pool is ${C.def.pools[0].depth} m deep in the middle`, Math.abs(Q.level - mid - C.def.pools[0].depth) < 0.35, `${(Q.level - mid).toFixed(2)} m`);
  }
}
{
  const sites = ST.streamSites(); const ff = sites.find((s) => s.id === 'fern-fall'), sr = sites.find((s) => s.id === 'shingle-run'), sc = sites.find((s) => s.id === 'spring-cut');
  ok('the stream sites are published for trails and land animals', sites.length === 3 && sites.every((s) => s.built && s.pool && s.fauna.length === 2 && s.drink === false));
  ok('Fern fall has an overlook across the ravine, above the pool', !!ff.overlook && hOn('volcano', ff.overlook.x, ff.overlook.z) > ff.pool.y + 4, ff.overlook ? `${(hOn('volcano', ff.overlook.x, ff.overlook.z) - ff.pool.y).toFixed(1)} m above` : '');
  { // the overlook sees the fall: the line from eye height to the middle of the fall is clear of the ground
    const o = ff.overlook, f = ff.fall, ey = hOn('volcano', o.x, o.z) + 1.6, ty = (f.top + f.foot) / 2; let clear = true;
    for (let t = 0.02; t < 0.9; t += 0.01) { const x = o.x + (f.x - o.x) * t, z = o.z + (f.z - o.z) * t; if (hOn('volcano', x, z) > ey + (ty - ey) * t + 0.2) clear = false; }
    ok('Fern fall can be seen from its overlook', clear);
  }
  ok('Shingle run has a footbridge upstream of its pool', !!sr.bridge && Math.hypot(sr.bridge.x - sr.pool.x, sr.bridge.z - sr.pool.z) < 40 && sr.bridge.y > sr.pool.y);
  ok('no stream crosses the Emberpeak trail', chans.filter((C) => C.def.isle === 'volcano').every((C) => E1.trail.pts.every((p) => C.near(p[0], p[1]).d > C.RV[C.near(p[0], p[1]).i] + 2)));
  const nearKeep = chans.every((C) => LF.KEEP[C.def.isle].every((k) => { let m = Infinity; for (const p of C.P) m = Math.min(m, Math.hypot(p[0] - k.x, p[1] - k.z)); return m > k.r + 30; }));
  ok('no stream runs through a kept place', nearKeep);
  ok('swim rules: Fern fall never', ST.poolOpen('fern-fall').open === false && /churns over rock/.test(ST.poolOpen('fern-fall').why));
  ok('swim rules: Shingle run after the check, closed after heavy rain', ST.poolOpen('shingle-run', { rainHours: 30, checked: true }).open && !ST.poolOpen('shingle-run', { rainHours: 2 }).open && !ST.poolOpen('shingle-run', { checked: false }).open);
  ok('swim rules: Spring cut is too shallow', !ST.poolOpen('spring-cut').open && /too shallow/.test(ST.poolOpen('spring-cut').why) && sc.swim === 'never');
  ok('every swim rule is a plain sentence', ['fern-fall', 'shingle-run', 'spring-cut'].flatMap((id) => [ST.poolOpen(id), ST.poolOpen(id, { rainHours: 1 }), ST.poolOpen(id, { checked: false })]).every((r) => /^[A-Z].*\.$/.test(r.why)));
}

// ---- 4. Whalebone's coast, valleys and platforms ----------------------------------------------------------------------
{
  const I = ISL.whalebone, W = await import('../../islands/whalebone.js'), coastR = (th, on) => { LF.LANDFORMS.on = on; const s = W.shape(I); LF.LANDFORMS.on = true; return s.coast(Math.cos(th), Math.sin(th)); };
  for (const L of W.LAND.lobes) {
    const d = coastR(L.th, true) - coastR(L.th, false);
    ok(`Whalebone: ${L.dr > 0 ? 'headland' : 'cove'} at bearing ${L.th} moves the coast ${L.dr} m`, Math.abs(d - L.dr) < 1, `${d.toFixed(1)} m`);
  }
  const beach = W.shape(I).plan.thB; let moved = 0;
  for (let a = -0.6; a <= 0.6; a += 0.05) moved = Math.max(moved, Math.abs(coastR(beach + a, true) - coastR(beach + a, false)));
  ok('Whalebone: the beach (skeleton, jetty, dunes) keeps its coast', moved < 0.05, `${moved.toFixed(3)} m`);
  const V = ON.whalebone.valleys;
  for (const [k, C] of V.entries()) {
    let deeper = 0, n = 0;
    for (let i = 4; i < C.n - 4; i += 4) {
      if (C.ground[i] < 2) continue; n++;
      const dx = C.P[i + 1][0] - C.P[i - 1][0], dz = C.P[i + 1][1] - C.P[i - 1][1], l = Math.hypot(dx, dz), px = -dz / l, pz = dx / l, x = C.P[i][0], z = C.P[i][1];
      const mid = hOn('whalebone', x, z), side = Math.min(hOn('whalebone', x + px * 14, z + pz * 14), hOn('whalebone', x - px * 14, z - pz * 14));
      if (side - mid > 0.8) deeper++;
    }
    ok(`Whalebone: dry valley ${k + 1} lies lower than the ground 14 m either side`, n > 5 && deeper / n >= 0.75, `${deeper} of ${n}`);
  }
  for (const B of W.LAND.benches) {
    let lvl = 0, n = 0;
    for (let d = 200; d < 420; d += 1) { const x = I.x + Math.sin(B.th) * d, z = I.z + Math.cos(B.th) * d, h = hOn('whalebone', x, z); if (h > 0.2 && h < 0.75) { lvl++; } if (h > -0.5 && h < 3) n++; }
    ok(`Whalebone: a level platform just above the sea at bearing ${B.th}`, lvl >= 3, `${lvl} m of ${n} m of shore band`);
  }
}

console.log(fails ? `${fails} FAILED` : 'All passed.');
process.exitCode = fails ? 1 : 0;
