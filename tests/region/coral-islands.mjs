// The far coral chain's island generators, regions/coral/islands/ (Phase 12 task 1.2). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-islands.mjs
// The generators are imported directly with small inline island records (the package's layout is task 1.1's), so this checks
// the generators themselves:
// 1. The islands/ contract (shape, build, buildFar) and no home-bound import in regions/coral/islands/.
// 2. Ringwater (ringatoll): the shape is finite inside 1.6 r and null outside; the lagoon is 15 to 30 m deep (coral heads aside,
//    which keep 4.5 m over them); land only on three motu on the rim and the Gate's small palm islet (p14); the ring is closed to a keel boat (2 m) everywhere but the
//    Gate, which lies on the lee side and is 15 m or more deep from the lagoon to the open sea; Manta Rock stands in the pass
//    off its axis; the windward face drops past 300 m within 400 m of the crest (the Blue Edge).
// 3. Shearwater Isle (highisle): finite and null as above; a worn summit 80 to 160 m; cliffs on the windward side, a reef flat
//    on the lee; the spring is a level pool on land; the colony is on the windward cliff top.
// 4. Both build headless through the frame ledger as world.js drives them (lod.js frameBudget, a 3 ms slice a frame), with no
//    step much past its slice, no NaN, triangles under the near budget and only materials the home islands already draw; one
//    buildFar each, cheap, with the atoll's surf open at the Gate.
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES } from '../../regions/modules.js';
import { ROOT, importsOf } from './graph.mjs';

const THREE = await import('three');
const shore = await import('../../shore.js');
const { twinBase } = await import('../../shared.js');   // perf review 2 (P2-09): a twin shares its material's program
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry, angDiff } = await import('../../islands/common.js');
const { frameBudget } = await import('../../lod.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const HI = await import('../../regions/coral/islands/highisle.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };

// the island records, as task 1.1's layout will give them (region-local metres; wind is the climate's FROM bearing)
const WIND = 2.4;
const RING = { id: 'coral-ringwater', name: 'Ringwater', kind: 'ringatoll', x: -1200, z: 900, r: 2200, seed: 301, wind: WIND };
const ISLE = { id: 'coral-shearwater', name: 'Shearwater Isle', kind: 'highisle', x: 4600, z: -3400, r: 450, seed: 302, wind: WIND };

// ---- 1. the contract and the imports ------------------------------------------------------------------------------------------
for (const [I, M] of [[RING, RA], [ISLE, HI]]) ok(`${I.kind}: exports shape, build and buildFar`, ['shape', 'build', 'buildFar'].every((f) => typeof M[f] === 'function'));
const files = readdirSync(join(ROOT, 'regions/coral/islands')).filter((f) => f.endsWith('.js')).map((f) => `regions/coral/islands/${f}`);
const direct = files.flatMap((f) => importsOf(f).filter((t) => !t.startsWith('regions/coral/')).map((t) => [f, t]));
const homeBound = direct.filter(([, t]) => MODULES[t]?.[0] === 'home-bound').map(([f, t]) => `${f} -> ${t}`);
ok(`the ${files.length} generator files import no home-bound module`, files.length >= 2 && !homeBound.length, homeBound.join(', '));
const unknown = [...new Set(direct.map(([, t]) => t).concat(files))].filter((t) => !MODULES[t]);
ok('the generators and everything they import are in the module table', !unknown.length, unknown.join(', '));

// ---- 2. Ringwater ------------------------------------------------------------------------------------------------------------
const rs = RA.shape(RING), RH = rs.height, P = rs.plan, R1 = RING.r * 1.6;
{
  let bad = 0, nulls = 0, n = 0;
  for (let x = -R1 - 80; x <= R1 + 80; x += 40) for (let z = -R1 - 80; z <= R1 + 80; z += 40) {
    const d = Math.hypot(x, z), h = RH(RING.x + x, RING.z + z);
    if (d > R1 + 1) { if (h != null) nulls++; continue; }
    if (d > R1 - 1) continue;
    n++; if (h == null || !Number.isFinite(h)) bad++;
  }
  ok(`ringatoll: a finite height everywhere inside 1.6 r (${n} points)`, bad === 0, `${bad} bad`);
  ok('ringatoll: null outside 1.6 r', nulls === 0, `${nulls} not null`);
  ok('ringatoll: the ring is about 3.5 km across (3.2 to 3.9 km)', P.R0 * 2 > 3200 && P.R0 * 2 < 3900, `${(P.R0 * 2).toFixed(0)} m`);
}
// the lagoon: every point more than 300 m inside the reef flat's inner edge
{
  const g = {}; let n = 0, inRange = 0, deepest = 0, shallowest = 1e9;
  for (let x = -P.R0; x <= P.R0; x += 25) for (let z = -P.R0; z <= P.R0; z += 25) {
    const X = RING.x + x, Z = RING.z + z; rs.geo(X, Z, g);
    if (-g.q - g.hw < 300) continue;
    const dpt = -RH(X, Z); n++;
    if (dpt >= 15 && dpt <= 30) inRange++;
    deepest = Math.max(deepest, dpt); shallowest = Math.min(shallowest, dpt);
  }
  console.log(`lagoon: ${n} points, ${(100 * inRange / n).toFixed(1)}% 15 to 30 m deep, ${shallowest.toFixed(1)} to ${deepest.toFixed(1)} m`);
  ok('lagoon: at least 85% of it 15 to 30 m deep (the rest coral heads)', n > 5000 && inRange / n >= 0.85, `${(100 * inRange / n).toFixed(1)}%`);
  ok('lagoon: never deeper than 30 m', deepest <= 30, deepest.toFixed(1));
  ok('lagoon: the coral heads keep 4.5 m of water over them', shallowest >= 4.5, shallowest.toFixed(1));
}
// land: only on the three motu
{
  const owner = (x, z) => P.motu.findIndex((m) => Math.hypot(x - m.x, z - m.z) < m.len + m.w);
  const GI = P.gateIslet, onIslet = (x, z) => Math.hypot(x - GI.x, z - GI.z) < GI.r * 1.6;   // p14 (I-08): the Gate's palm islet, its mark
  const area = [0, 0, 0]; let stray = [], islet = 0;
  for (let x = -R1; x <= R1; x += 6) for (let z = -R1; z <= R1; z += 6) {
    const X = RING.x + x, Z = RING.z + z, h = RH(X, Z); if (h == null || h <= 0) continue;
    if (onIslet(X, Z)) { islet += 36; continue; }
    const i = owner(X, Z); if (i < 0) stray.push(`${x},${z}`); else area[i] += 36;
  }
  console.log(`motu land: ${area.map((a) => Math.round(a)).join(', ')} m2; the Gate's islet ${islet} m2`);
  ok('ringatoll: land only on the motu and the Gate\'s islet', !stray.length, stray.slice(0, 5).join(' '));
  const giLat = Math.abs(angDiff(Math.atan2(GI.x - RING.x, GI.z - RING.z), P.thG)) * P.R0;
  ok('the Gate\'s islet: a small cay (300 to 3000 m2) on the flat beside the pass, clear of it', islet >= 300 && islet <= 3000 && giLat > RA.GATE.edge + 40 && giLat < RA.GATE.edge + 160, `${islet} m2, ${giLat.toFixed(0)} m off the axis`);
  ok('ringatoll: three motu, each 5000 m2 or more of land, the village motu the largest', area.every((a) => a > 5000) && area[0] === Math.max(...area), area.join(', '));
  ok('ringatoll: the motu stand on the rim (within 80 m of the flat\'s centre line)', P.motu.every((m) => { const g = rs.geo(m.x, m.z, {}); return Math.abs(g.q) < 80 && RH(m.x, m.z) > 1.5; }));
}
// the ring is closed but for the Gate; the Gate is on the lee side, deep from the lagoon to the open sea
const radialMax = (th, a, b) => { let top = -1e9; for (let s = a; s <= b; s += 4) top = Math.max(top, RH(RING.x + Math.sin(th) * s, RING.z + Math.cos(th) * s)); return top; };
{
  const a = P.R0 - 520, b = P.R0 + 480, open = [];
  for (let k = 0; k < 1440; k++) {
    const th = (k / 1440) * Math.PI * 2, lat = Math.abs(angDiff(th, P.thG)) * P.R0;
    if (lat < RA.GATE.edge + 30) continue;
    const top = radialMax(th, a, b); if (top < -2) open.push(`${(th * 180 / Math.PI).toFixed(1)} deg (${top.toFixed(1)} m)`);
  }
  ok('the ring: no keel-boat way through (shallower than 2 m) anywhere but the Gate', !open.length, open.slice(0, 6).join(', '));
  const lee = WIND + Math.PI;
  ok('the Gate faces the lee (within 20 degrees of downwind)', Math.abs(angDiff(P.thG, lee)) < 0.35, `${(angDiff(P.thG, lee) * 180 / Math.PI).toFixed(1)} deg`);
  let worst = -1e9;
  for (let lat = -30; lat <= 30; lat += 10) { const th = P.thG + lat / P.R0; worst = Math.max(worst, radialMax(th, a, b)); }
  console.log(`the Gate: the shallowest point on its middle 60 m from lagoon to sea is ${(-worst).toFixed(1)} m deep`);
  ok('the Gate: 15 m or more deep across its middle 60 m, all the way from the lagoon to the open sea', worst <= -15, `${(-worst).toFixed(1)} m`);
  const mr = P.mantaRock, top = RH(mr.x, mr.z), lat = angDiff(Math.atan2(mr.x - RING.x, mr.z - RING.z), P.thG) * P.R0;
  ok('Manta Rock: a bommie in the pass, its top 7 to 11 m down, 30 to 60 m off the axis', -top >= 7 && -top <= 11 && Math.abs(lat) > 30 && Math.abs(lat) < 60, `top ${top.toFixed(1)} m, ${lat.toFixed(0)} m off`);
}
// the Blue Edge: on the windward side the outer face passes 300 m within 400 m of the reef crest
{
  const th = WIND, g = rs.geo(RING.x + Math.sin(th) * P.R0, RING.z + Math.cos(th) * P.R0, {}), crest = g.R + g.hw;
  const d400 = -RH(RING.x + Math.sin(th) * (crest + 400), RING.z + Math.cos(th) * (crest + 400));
  const leeG = rs.geo(RING.x - Math.sin(th) * P.R0, RING.z - Math.cos(th) * P.R0, {}), leeD = -RH(RING.x - Math.sin(th) * (leeG.R + leeG.hw + 400), RING.z - Math.cos(th) * (leeG.R + leeG.hw + 400));
  console.log(`400 m outside the crest: ${d400.toFixed(0)} m deep to windward, ${leeD.toFixed(0)} m in the lee`);
  ok('the Blue Edge: deeper than 300 m within 400 m of the windward crest', d400 > 300, d400.toFixed(0));
  ok('the lee face is gentler than the windward wall', leeD < d400 - 50);
}

// ---- 3. Shearwater Isle ------------------------------------------------------------------------------------------------------
const hs = HI.shape(ISLE), HH = hs.height, HP = hs.plan, Q1 = ISLE.r * 1.6;
{
  let bad = 0, nulls = 0, land = 0, top = -1e9;
  for (let x = -Q1 - 20; x <= Q1 + 20; x += 4) for (let z = -Q1 - 20; z <= Q1 + 20; z += 4) {
    const d = Math.hypot(x, z), h = HH(ISLE.x + x, ISLE.z + z);
    if (d > Q1 + 1) { if (h != null) nulls++; continue; }
    if (d > Q1 - 1) continue;
    if (h == null || !Number.isFinite(h)) { bad++; continue; }
    if (h > 0) land += 16; top = Math.max(top, h);
  }
  console.log(`highisle: land ${Math.round(land)} m2, top ${top.toFixed(1)} m`);
  ok('highisle: a finite height everywhere inside 1.6 r, null outside', bad === 0 && nulls === 0, `${bad} bad, ${nulls} not null`);
  ok('highisle: a small island (0.1 to 0.5 km2) with a worn summit 80 to 160 m high', land > 1e5 && land < 5e5 && top > 80 && top < 160, `${Math.round(land)} m2, ${top.toFixed(0)} m`);
  // the coast: steep to windward (cliffs), a shelving beach and a reef flat in the lee
  const coastRise = (th) => { const R = HP.coastR(th); let best = 0; for (let s = R - 60; s <= R + 10; s += 1) { const x = ISLE.x + Math.sin(th) * s, z = ISLE.z + Math.cos(th) * s; best = Math.max(best, shore.slopeAt(HH, x, z, 2)); } return best; };
  const wSlope = coastRise(WIND), lSlope = coastRise(WIND + Math.PI);
  ok('highisle: cliffs to windward, a gentler shore in the lee', wSlope > 1 && lSlope < wSlope * 0.6, `windward ${wSlope.toFixed(2)}, lee ${lSlope.toFixed(2)}`);
  const flatAt = (th) => { const R = HP.coastR(th) + 40; return -HH(ISLE.x + Math.sin(th) * R, ISLE.z + Math.cos(th) * R); };
  ok('highisle: a reef flat in the lee (under 2.5 m deep 40 m out), deep water off the cliffs', flatAt(WIND + Math.PI) < 2.5 && flatAt(WIND) > 10, `lee ${flatAt(WIND + Math.PI).toFixed(1)}, windward ${flatAt(WIND).toFixed(1)}`);
  const sp = hs.spring; let spread = 0; for (let i = 0; i < 8; i++) spread = Math.max(spread, Math.abs(HH(sp.x + Math.sin(i) * 4.2, sp.z + Math.cos(i) * 4.2) - sp.y));
  ok('the spring: on land, in the lee, on a level terrace (its rim within 0.3 m)', sp.y > 10 && Math.abs(angDiff(Math.atan2(sp.x - ISLE.x, sp.z - ISLE.z), WIND + Math.PI)) < 1.2 && spread < 0.3, `y ${sp.y.toFixed(1)}, rim ${spread.toFixed(2)}`);
  ok('the spring: its pool lies in a dip (the middle lower than the rim)', HH(sp.x, sp.z) < sp.y - 0.3);
  const co = HP.colony, cy = HH(co.x, co.z);
  ok('the colony: on the windward cliff top (over 15 m up)', cy > 15 && Math.abs(angDiff(Math.atan2(co.x - ISLE.x, co.z - ISLE.z), WIND)) < 0.6, `${cy.toFixed(1)} m`);
}

// ---- 4. build both headless, through the frame ledger ----------------------------------------------------------------------
// the materials the home islands already draw: the kit's shared set, and the far surf (a module singleton) from a home far build
const shared = new Set(Object.values(shore.mats()));
{ const KR = await import('../../islands/kelprock.js'), A = await import('../../atlas.js'), I = A.ISLANDS.find((q) => q.kind === 'kelprock');
  const f = KR.buildFar(I, {}); (f.group || f).traverse((o) => { if (o.material) for (const m of [].concat(o.material)) shared.add(m); }); }
// world.js's island slice with tiles building (ms); the generators pace themselves at 3 ms (shore.js makePace, half ctx.budget.ms).
// A step overruns its pace by what one unit of work costs (one scatter try, one contour row), so on this shared machine steps run
// a few ms past it. The home Palm Ring, stepped the same way here under load, measured a median step of 3.9 ms, 90% within 10 to
// 13 ms and its worst at 29 to 60 ms. The checks: a median within 6 ms, 90% of steps within 15 ms, none past 60 ms.
const SLICE = 3, P50_MAX = 6, P90_MAX = 15, STEP_MAX = 60;
for (const [I, M, sh] of [[RING, RA, rs], [ISLE, HI, hs]]) {
  const groundAt = (x, z) => sh.height(x, z) ?? -60;
  const ctx = { groundAt, makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };   // world.js Islands.ctx
  const it = M.build(I, ctx), t0 = performance.now(); let r = null, steps = 0, frames = 0, worst = 0; const long = [], all = [];
  while (!r && frames < 20000) {   // a frame: world.js takes its slice from the ledger as a free taker and steps the generator in it
    frameBudget.begin(); frames++;
    const ms = frameBudget.take('islands', SLICE, true), f0 = performance.now();
    while (performance.now() - f0 < ms) {
      const c0 = performance.now(), s = it.next(), cm = performance.now() - c0; steps++; all.push(cm);
      if (cm > worst) worst = cm; if (cm > STEP_MAX) long.push(`${s.value ?? 'done'} ${cm.toFixed(0)} ms`);
      if (s.done) { r = s.value; break; }
    }
    frameBudget.spend('islands');
  }
  const ms = performance.now() - t0;
  ok(`${I.id}: build() runs to the end (${steps} steps in ${frames} frames, ${ms.toFixed(0)} ms, worst step ${worst.toFixed(1)} ms)`, !!r && !!r.group && typeof r.update === 'function' && typeof r.dispose === 'function');
  if (!r) continue;
  all.sort((a, b) => a - b); const p50 = all[Math.floor(all.length * 0.5)], p90 = all[Math.floor(all.length * 0.9)];
  ok(`${I.id}: steps stay near the ledger's ${SLICE} ms slice (median ${p50.toFixed(1)} ms, 90% within ${p90.toFixed(1)} ms, worst ${worst.toFixed(1)} ms)`,
    p50 <= P50_MAX && p90 <= P90_MAX && !long.length, `limits ${P50_MAX}, ${P90_MAX} and ${STEP_MAX} ms; ${long.slice(0, 4).join(', ')}`);
  let meshes = 0, tris = 0, badPos = 0; const mats = new Set();
  r.group.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    meshes++; const g = o.geometry, p = g.attributes.position;
    if (!/^(brightwater-skin|town-room)/.test(o.name)) tris += (g.index ? g.index.count : p.count) / 3 * (o.isInstancedMesh ? o.count : 1);   // (Brightwater's close-up surfaces and rooms are drawn only near them and have caps of their own: coral-rooms-node.mjs)
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { badPos++; break; }
    if (o.isInstancedMesh) for (let i = 0; i < o.count * 16; i++) if (!Number.isFinite(o.instanceMatrix.array[i])) { badPos++; break; }
    for (const m of [].concat(o.material)) mats.add(m);
  });
  console.log(`${I.id}: ${meshes} meshes, ${Math.round(tris)} triangles, ${r.obstacles.length} obstacles, landmarks ${r.landmarks.map((l) => l.name).join(', ')}, anchors ${Object.keys(r.anchors).join(' ')}`);
  ok(`${I.id}: the near group has triangles under the near budget (${ctx.budget.nearTris})`, meshes > 0 && tris > 0 && tris < ctx.budget.nearTris, `${Math.round(tris)}`);
  ok(`${I.id}: no NaN in any vertex or instance`, badPos === 0, `${badPos} buffers`);
  // on the island: ashore, or a shore rock in the shallows (no deeper than 2 m, within 12 m of land)
  const onIsle = (o) => { if (sh.height(o.x, o.z) > 0) return true; if (sh.height(o.x, o.z) < -2) return false; for (let a = 0; a < 6.3; a += 0.5) if (sh.height(o.x + Math.sin(a) * 12, o.z + Math.cos(a) * 12) > 0) return true; return false; };
  const off = r.obstacles.filter((o) => !onIsle(o));
  ok(`${I.id}: obstacles lie on the island (ashore, or shore rocks in the shallows)`, r.obstacles.length > 20 && !off.length, `${off.length} off: ${off.slice(0, 3).map((o) => `${o.x.toFixed(0)},${o.z.toFixed(0)} ${sh.height(o.x, o.z).toFixed(1)} m`).join(' ')}`);
  if (I === RING) {
    ok('ringatoll: anchors for the lagoon, the Gate, Manta Rock, the motu and the village', ['lagoon', 'gate', 'mantaRock', 'motu', 'village'].every((k) => r.anchors[k]) && r.anchors.motu.length === 3);
    const v = r.anchors.village; ok('ringatoll: the village anchor is on the lagoon shore of the largest motu', Math.hypot(v.x - P.motu[0].x, v.z - P.motu[0].z) < P.motu[0].w + 40 && sh.height(v.x, v.z) < 0.5 && sh.height(v.x, v.z) > -3, `${sh.height(v.x, v.z).toFixed(2)} m`);
  } else ok('highisle: anchors for the summit, the spring and the colony', ['summit', 'spring', 'colony'].every((k) => r.anchors[k]));
  // the far model: one per island, cheap and synchronous (world.js builds it in one go when the island comes within 7 km)
  const f0 = performance.now(), fr = M.buildFar(I, ctx), fms = performance.now() - f0, fg = fr && (fr.group || fr);
  let far = 0, ftris = 0, surf = null;
  if (fg) fg.traverse((o) => { if (o.isMesh || o.isLine) { far++; ftris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; if (o.name === 'far-surf') surf = o; for (const m of [].concat(o.material)) mats.add(m); } });
  console.log(`${I.id}: far model ${far} meshes, ${Math.round(ftris)} triangles, ${fms.toFixed(0)} ms`);
  ok(`${I.id}: buildFar() makes a far model with surf and trees, under 20000 triangles and 200 ms`, !!fg && far >= 2 && !!surf && ftris < 20000 && fms < 200, `${far} meshes, ${Math.round(ftris)} tris, ${fms.toFixed(0)} ms`);
  if (I === RING && surf) {
    const p = surf.geometry.attributes.position.array; let inGate = 0, outer = 0;
    for (let i = 0; i < p.length; i += 3) { const x = p[i], z = p[i + 2]; if (Math.hypot(x - P.gate.x, z - P.gate.z) < RA.GATE.halfWidth) inGate++; if (Math.hypot(x - RING.x, z - RING.z) > P.R0 + 50) outer++; }
    ok('ringatoll far: surf all round the reef crest, none across the Gate', outer > 1000 && inGate === 0, `${outer} crest vertices, ${inGate} in the Gate`);
  }
  const own = [...mats].filter((m) => !shared.has(twinBase(m) ?? m));
  ok(`${I.id}: every material is one the home islands already draw (nothing for warm() to add)`, !own.length, own.map((m) => m.name || m.type).join(', '));
  r.update(0.1, 1, { x: I.x, z: I.z }); r.dispose();
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
