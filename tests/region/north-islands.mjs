// The cold north's island generators, regions/north/islands/ (Phase 13 task 1.2). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/north-islands.mjs
// The generators are imported directly with the package's own island records (regions/north/layout.js). The ground is what
// terrain.js createField draws: the shape where it gives a height, seabed.js's elsewhere (islands/plan.js header). The fjord's
// depths, the Sill and Kelp Sound's bank are seabed.js's and tests/region/north-region.mjs checks them; this file checks the drawing:
// 1. The islands/ contract (shape, build, buildFar, warm) and no home-bound import in regions/north/islands/.
// 2. Longfjord (fjordland): no NaN, null past 1.6 r, and the ground continuous where the shape hands over to the seabed; the shape
//    null in the channel (the water is the seabed's) save the beach off Ravenhithe; about 8.6 by 6 km of land; the channel's walls on
//    the plan's halfW; keel water from the open sea to the ice; walls whose steepest stretch is 50 to 60 degrees (none past 66) and
//    that average over 42 degrees up their first 250 m; a plateau 380 to 720 m up; snow on the tops and not low down; the Ice Wall
//    35 to 46 m high over water 20 m or more deep, the tongue climbing to the ice field and painted as ice; the Ice Wall's face one
//    continuous cliff 38 to 70 m high with bays and buttresses and grooves with no rhythm, the glacier's crevasses irregularly spaced; Ravenhithe's shelf flat
//    enough for the town (1.5 to 8 m, no slope over 1 in 10) with 4 m of water within 40 m of it; the coast lines on the waterline.
// 3. The Skerries: no NaN, null away from the rocks, continuous at the hand-over; land only on the plan's rocks; Puffin Stack 50 to
//    65 m high and sheer; the low rocks 1 to 9.5 m high; each seal ledge flat and just above the water; Kelp Sound 6 to 20 m deep.
// 4. Both build headless through the frame ledger as world.js drives them (lod.js frameBudget, a 3 ms slice a frame), with no step
//    of 30 ms or more, no NaN, triangles under the near budget, and only the kit's materials or those warm() lists; one buildFar
//    each, under 20000 triangles and 30 ms (world.js builds it in one frame).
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
const { mulberry } = await import('../../islands/common.js');
const { frameBudget } = await import('../../lod.js');
const { ISLANDS } = await import('../../regions/north/layout.js');
const { seabed } = await import('../../regions/north/seabed.js');
const FL = await import('../../regions/north/islands/fjordland.js');
const SK = await import('../../regions/north/islands/skerries.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };
const deg = (t) => (Math.atan(t) * 180) / Math.PI;
const FJ = ISLANDS.find((I) => I.kind === 'fjordland'), SKR = ISLANDS.find((I) => I.kind === 'skerries');

// ---- 1. the contract and the imports ------------------------------------------------------------------------------------------
for (const [I, M] of [[FJ, FL], [SKR, SK]]) ok(`${I.kind}: exports shape, build, buildFar and warm, and is no placeholder`, ['shape', 'build', 'buildFar', 'warm'].every((f) => typeof M[f] === 'function') && !M.PLACEHOLDER);
const files = readdirSync(join(ROOT, 'regions/north/islands')).filter((f) => f.endsWith('.js')).map((f) => `regions/north/islands/${f}`);
const direct = files.flatMap((f) => importsOf(f).filter((t) => !t.startsWith('regions/north/')).map((t) => [f, t]));
const homeBound = direct.filter(([, t]) => MODULES[t]?.[0] === 'home-bound').map(([f, t]) => `${f} -> ${t}`);
ok(`the ${files.length} generator files import no home-bound module`, files.length >= 3 && !homeBound.length, homeBound.join(', '));
const unknown = [...new Set(direct.map(([, t]) => t).concat(files))].filter((t) => !MODULES[t]);
ok('the generators and everything they import are in the module table', !unknown.length, unknown.join(', '));

/** The hand-over: over a grid, wherever the shape gives a height at one point and none at its neighbour 2 m away, the shape's
 *  height at the edge between them must agree with the seabed there to within tol metres. Returns { n (points), bad (NaN), nulls (not null past R), seams, worst }. */
function handover(H, cx, cz, R, step, tol) {
  let n = 0, bad = 0, nulls = 0, seams = 0, worst = 0; const where = [];
  for (let x = -R - 60; x <= R + 60; x += step) for (let z = -R - 60; z <= R + 60; z += step) {
    const X = cx + x, Z = cz + z, d = Math.hypot(x, z), h = H(X, Z);
    if (d > R + 1) { if (h != null) nulls++; continue; }
    n++; if (h != null && !Number.isFinite(h)) { bad++; continue; }
    for (const [ox, oz] of [[2, 0], [0, 2]]) {
      const g = H(X + ox, Z + oz); if ((h == null) === (g == null)) continue;
      // bisect to the edge of the shape's ground (to well under a millimetre) and compare it with the seabed there
      let a = 0, b = 1; const inA = h != null;
      for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if ((H(X + ox * m, Z + oz * m) != null) === inA) a = m; else b = m; }
      const k = inA ? a : b, hx = X + ox * k, hz = Z + oz * k, hv = H(hx, hz), e = Math.abs(hv - seabed(hx, hz));
      seams++; if (e > worst) worst = e; if (e > tol && where.length < 4) where.push(`${hx.toFixed(0)},${hz.toFixed(0)} ${e.toFixed(2)} m`);
    }
  }
  return { n, bad, nulls, seams, worst, where };
}

// ---- 2. Longfjord ------------------------------------------------------------------------------------------------------------
const fs = FL.shape(FJ), H = fs.height, G = fs.plan, P = G.P, R1 = FJ.r * 1.6;
const ground = (x, z) => H(x, z) ?? seabed(x, z);
const atSU = (s, u) => { const p = P.at(s, u); return ground(p.x, p.z); };
{
  const r = handover(H, FJ.x, FJ.z, R1, 23, 0.1);
  console.log(`fjordland: ${r.n} points inside 1.6 r, ${r.seams} hand-overs to the seabed, the largest step there ${r.worst.toFixed(2)} m`);
  ok('fjordland: no NaN inside 1.6 r and null outside', r.bad === 0 && r.nulls === 0, `${r.bad} NaN, ${r.nulls} not null`);
  ok('fjordland: the ground is continuous where the shape hands over to the seabed (within 0.1 m at its edge)', r.seams > 100 && r.worst <= 0.1, r.where.join(', '));
  // the channel is the seabed's: past the walls' foot (60 m in from each shore) the shape gives no height in it, or the seabed's own
  let own = 0, n = 0;
  for (let s = 0; s <= G.len - 10; s += 20) for (let u = -P.halfW(s) + 61; u <= P.halfW(s) - 61; u += 37) {
    const p = P.at(s, u), h = H(p.x, p.z); n++;
    if (h != null && Math.abs(h - seabed(p.x, p.z)) > 1e-6) own++;
  }
  ok(`fjordland: the shape leaves the channel to the seabed past the walls' foot (${n} points)`, own === 0, `${own} points`);
  // the land's extent along the axis and across it
  let aLo = 0, aHi = 0, bLo = 0, bHi = 0;
  for (let a = -5000; a <= 5000; a += 25) for (let b = -3500; b <= 3500; b += 25) {
    const x = FJ.x + P.d.x * a + P.n.x * b, z = FJ.z + P.d.z * a + P.n.z * b, h = H(x, z);
    if (h != null && h > 0) { aLo = Math.min(aLo, a); aHi = Math.max(aHi, a); bLo = Math.min(bLo, b); bHi = Math.max(bHi, b); }
  }
  const len = aHi - aLo, wid = bHi - bLo;
  console.log(`land: ${(len / 1000).toFixed(2)} km along the axis, ${(wid / 1000).toFixed(2)} km across`);
  ok('fjordland: about 8.6 by 6 km of land (8.3 to 8.9 by 5.7 to 6.3 km), all within r', len > 8300 && len < 8900 && wid > 5700 && wid < 6300 && Math.max(-aLo, aHi, -bLo, bHi) < FJ.r, `${len} by ${wid}`);
}
// the channel: its walls on the plan's halfW, keel water all the way in
{
  let worst = 0, n = 0;
  for (let s = 300; s <= G.len - 60; s += 100) for (const side of [-1, 1]) {
    if (G.shelfK(s, side) > 0) continue;
    const hw = P.halfW(s); let e = null;
    for (let u = hw - 30; u <= hw + 30; u += 0.5) if (atSU(s, side * u) >= 0) { e = u - hw; break; }
    n++; worst = Math.max(worst, e == null ? 99 : Math.abs(e));
  }
  ok('the fjord: its shores on the plan\'s halfW from the Sill to the ice (within 2 m)', n > 100 && worst <= 2, `${worst.toFixed(1)} m`);
  let keel = 1e9; for (let s = -700; s < G.len - 8; s += 5) keel = Math.min(keel, -atSU(s, 0));
  ok('keel water (over 20 m) from the open sea all the way to the Ice Wall', keel > 20, keel.toFixed(1));
}
// the walls: steepest stretch 50 to 60 degrees, and steep on average up their first 250 m
{
  const steepest = [], means = []; let over = 0;
  for (let s = 300; s < G.len - 200; s += 150) for (const side of [-1, 1]) {
    if (G.shelfK(s, side) > 0 || (side === G.tSide && Math.abs(s - G.tS) < 500)) continue;
    let best = 0, c250 = null;
    for (let c = 0; c < 700; c += 5) {
      const a = G.shore(s, side, c), b = G.shore(s, side, c + 20), ha = ground(a.x, a.z), hb = ground(b.x, b.z), t = (hb - ha) / 20;
      if (ha < 320) best = Math.max(best, t);
      if (c250 == null && ha >= 250) c250 = c;
    }
    steepest.push(deg(best)); if (deg(best) > 66) over++;
    if (c250 != null) means.push(deg(250 / Math.max(1, c250)));
  }
  steepest.sort((a, b) => a - b); means.sort((a, b) => a - b);
  const inBand = steepest.filter((d) => d >= 48 && d <= 62).length / steepest.length;
  console.log(`walls: steepest stretch ${steepest[0].toFixed(0)} to ${steepest[steepest.length - 1].toFixed(0)} deg (median ${steepest[steepest.length >> 1].toFixed(0)}), ${(100 * inBand).toFixed(0)}% within 48 to 62; mean up the first 250 m ${means[0].toFixed(0)} to ${means[means.length - 1].toFixed(0)} deg`);
  ok('the walls: the steepest stretch is 50 to 60 degrees (90% of sections within 48 to 62)', inBand >= 0.9, `${(100 * inBand).toFixed(0)}%`);
  ok('the walls: no stretch steeper than 66 degrees (the heightfield cannot overhang)', over === 0, `${over} sections`);
  ok('the walls: over 42 degrees on average up their first 250 m', means.length > 30 && means[0] > 42, means[0]?.toFixed(1));
}
// the tops, the snow
{
  let top = -1e9; const plateau = [];
  for (let a = -4500; a <= 4500; a += 40) for (let b = -3200; b <= 3200; b += 40) { const h = H(FJ.x + P.d.x * a + P.n.x * b, FJ.z + P.d.z * a + P.n.z * b); if (h != null && h > top) top = h; }
  for (let s = 300; s < G.len - 500; s += 250) for (const side of [-1, 1]) { const p = G.shore(s, side, 1000); if (G.geo(p.x, p.z).cE > 900) plateau.push(H(p.x, p.z)); }
  console.log(`the tops: highest ${top.toFixed(0)} m, the plateau 1 km back from the walls (and from the outer coast) ${Math.min(...plateau).toFixed(0)} to ${Math.max(...plateau).toFixed(0)} m`);
  ok('the tops: the walls rise to a plateau 380 to 720 m up, nothing over 720 m', plateau.length > 10 && Math.min(...plateau) >= 380 && Math.max(...plateau) <= 720 && top <= 720, `${Math.min(...plateau).toFixed(0)} to ${Math.max(...plateau).toFixed(0)}, top ${top.toFixed(0)}`);
  const c = new THREE.Color(); let snowHi = 0, snowLo = 0, nHi = 0, nLo = 0;
  for (let s = 300; s < G.len - 500; s += 97) for (const side of [-1, 1]) {
    const p = G.shore(s, side, 1100), h = H(p.x, p.z); if (G.geo(p.x, p.z).cE < 900) continue;
    fs.color(p.x, p.z, h, 0.97, c); nHi++; if (c.r > 0.8 && c.b > 0.8) snowHi++;
    const q = G.shore(s, side, 40), hq = H(q.x, q.z); fs.color(q.x, q.z, hq, 0.9, c); nLo++; if (c.r > 0.8 && c.b > 0.8) snowLo++;
  }
  ok('snow: on the plateau (90% of points), not on the low slopes (under 5%)', nHi > 20 && snowHi / nHi > 0.9 && snowLo / nLo < 0.05, `${snowHi}/${nHi} high, ${snowLo}/${nLo} low`);
}
// the Ice Wall and the glacier tongue
{
  const front = [], foot = [];
  for (let u = -G.hwH * 0.6; u <= G.hwH * 0.6; u += 20) { front.push(atSU(G.len + 12, u)); foot.push(-atSU(G.len - 6, u)); }
  const fLo = Math.min(...front), fHi = Math.max(...front), footMin = Math.min(...foot);
  console.log(`the Ice Wall: top ${fLo.toFixed(1)} to ${fHi.toFixed(1)} m, water at its foot ${footMin.toFixed(1)} m or more; ${(G.hwH * 2).toFixed(0)} m across`);
  ok('the Ice Wall: 35 to 46 m high across its middle', fLo >= 35 && fHi <= 46, `${fLo.toFixed(1)} to ${fHi.toFixed(1)}`);
  ok('the Ice Wall: 20 m of water or more at its foot across its middle', footMin >= 20, footMin.toFixed(1));
  const up = atSU(G.len + 900, 0);
  ok('the glacier: the tongue climbs to the ice field (over 300 m, 900 m behind the front)', up > 300, up.toFixed(0));
  const c = new THREE.Color(), p = P.at(G.len + 150, 0); fs.color(p.x, p.z, H(p.x, p.z), 0.98, c);
  ok('the glacier is painted as ice (pale and blue)', c.b > 0.75 && c.b >= c.r, c.getHexString());
}
// the Ice Wall's face (the Ice Wall look pass): one continuous cliff, not a row of slabs; bays and buttresses; a ragged top; crevasse
// grooves with no rhythm; the glacier's crevasses in arcs with no regular spacing
{
  const W = FL.iceWallPlan(G, FJ.seed), tops = [], outs = [];
  for (let v = -G.hwH; v <= G.hwH; v += 1) { tops.push(W.top(v)); outs.push(W.out(v)); }
  let jump = 0; for (let i = 1; i < outs.length; i++) jump = Math.max(jump, Math.abs(outs[i] - outs[i - 1]));   // (the top's serac teeth are sharp)
  const oMid = outs.slice(outs.length * 0.2, outs.length * 0.8);
  console.log(`the Ice Wall's face: ${(2 * W.hw).toFixed(0)} m across, top ${Math.min(...tops).toFixed(1)} to ${Math.max(...tops).toFixed(1)} m, ${Math.min(...oMid).toFixed(1)} to ${Math.max(...oMid).toFixed(1)} m out from the ramp, its line moving at most ${jump.toFixed(2)} m in a metre along it`);
  ok('the Ice Wall\'s face: one continuous cliff across the fjord (its line never steps more than 1 m in a metre along it), 38 to 70 m high', W.hw * 2 > 2 * G.hwH && jump < 1 && Math.min(...tops) >= 38 && Math.max(...tops) <= 70, `${jump.toFixed(2)} m`);
  ok('the Ice Wall\'s face: bays and buttresses (its line wanders over 10 m across its middle, always out over the water)', Math.max(...oMid) - Math.min(...oMid) > 10 && Math.min(...outs) >= 5, `${Math.min(...oMid).toFixed(1)} to ${Math.max(...oMid).toFixed(1)}`);
  const gaps = W.grooves.slice(1).map((q, i) => q.c - W.grooves[i].c), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const cv = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) * (b - mean), 0) / gaps.length) / mean, depths = W.grooves.map((q) => q.d);
  console.log(`the Ice Wall's grooves: ${W.grooves.length}, ${Math.min(...gaps).toFixed(1)} to ${Math.max(...gaps).toFixed(1)} m apart (spread ${cv.toFixed(2)} of the mean), ${Math.min(...depths).toFixed(1)} to ${Math.max(...depths).toFixed(1)} m deep`);
  ok('the Ice Wall\'s grooves: 20 or more, with no rhythm (spacing spread over half the mean) and depths from under 2 to over 5 m', W.grooves.length >= 20 && cv > 0.5 && Math.min(...depths) < 2 && Math.max(...depths) > 5, `${W.grooves.length}, ${cv.toFixed(2)}`);
  // the glacier's crevasses up its middle: where each crossing is, then the spread of the gaps between them; and the arcs: the same
  // crevasse field lies nearer the front at the middle than toward the sides
  const cross = (q) => { const at = []; let was = false; for (let a = 40; a < 700; a += 0.5) { const p = P.at(G.len + a, q * G.hwG(a)), on = FL.iceSurface(p.x, p.z, a, q, G.hwG(a), G.sd).crev > 0.5; if (on && !was) at.push(a); was = on; } return at; };
  const mid = cross(0), mg = mid.slice(1).map((a, i) => a - mid[i]), mm = mg.reduce((a, b) => a + b, 0) / Math.max(1, mg.length);
  const mcv = Math.sqrt(mg.reduce((a, b) => a + (b - mm) * (b - mm), 0) / Math.max(1, mg.length)) / mm;
  console.log(`the glacier's crevasses up its middle: ${mid.length} crossings over 660 m, ${Math.min(...mg).toFixed(1)} to ${Math.max(...mg).toFixed(1)} m apart (spread ${mcv.toFixed(2)})`);
  ok('the glacier\'s crevasses: 15 or more across its middle in its last 700 m, irregularly spaced (spread over 0.4 of the mean)', mid.length >= 15 && mcv > 0.4, `${mid.length}, ${mcv.toFixed(2)}`);
}
// Ravenhithe's shelf
{
  let lo = 1e9, hi = -1e9, steep = 0;
  for (let ds = -220; ds <= 220; ds += 4) for (let c = 25; c <= 180; c += 4) {
    const a = G.shore(G.tS + ds, G.tSide, c), b = G.shore(G.tS + ds + 4, G.tSide, c), d = G.shore(G.tS + ds, G.tSide, c + 4), h = ground(a.x, a.z);
    lo = Math.min(lo, h); hi = Math.max(hi, h); if (Math.abs(ground(b.x, b.z) - h) / 4 > 0.1 || Math.abs(ground(d.x, d.z) - h) / 4 > 0.1) steep++;
  }
  console.log(`Ravenhithe's shelf (440 by 155 m): ${lo.toFixed(1)} to ${hi.toFixed(1)} m, ${steep} steps steeper than 1 in 10`);
  ok('the shelf: flat enough for the town (1.5 to 8 m up, no slope over 1 in 10)', lo >= 1.5 && hi <= 8 && steep === 0, `${lo.toFixed(1)} to ${hi.toFixed(1)}, ${steep} steep`);
  let deep = null; for (let c = 0; c > -60; c -= 1) { const p = G.shore(G.tS, G.tSide, c); if (ground(p.x, p.z) <= -4) { deep = -c; break; } }
  ok('the shelf: 4 m of water within 40 m of its shore (for a quay)', deep != null && deep <= 40, `${deep}`);
}
// the coast lines lie on the waterline
{
  const lines = shore.runToEnd(FL.coastLines(G, 6));
  let n = 0, off = 0, len = 0;
  for (const L of lines) for (let i = 0; i < L.pts.length; i += 2) { n++; if (Math.abs(ground(L.pts[i], L.pts[i + 1])) > 0.05) off++; if (i) len += Math.hypot(L.pts[i] - L.pts[i - 2], L.pts[i + 1] - L.pts[i - 1]); }
  console.log(`coast lines: ${lines.length} lines, ${(len / 1000).toFixed(1)} km`);
  ok('the coast lines sit on the waterline (within 5 cm)', n > 3000 && off === 0, `${off} of ${n} off`);
}

// ---- 3. the Skerries ---------------------------------------------------------------------------------------------------------
const ks = SK.shape(SKR), KH = ks.height, KP = ks.plan, kground = (x, z) => KH(x, z) ?? seabed(x, z);
{
  const r = handover(KH, SKR.x, SKR.z, SKR.r * 1.6, 3, 0.1);
  console.log(`skerries: ${r.n} points inside 1.6 r, ${r.seams} hand-overs to the seabed, the largest step there ${r.worst.toFixed(2)} m`);
  ok('skerries: no NaN, null outside 1.6 r, and continuous where the shape hands over to the seabed (within 0.1 m at its edge)', r.bad === 0 && r.nulls === 0 && r.seams > 100 && r.worst <= 0.1, `${r.bad} NaN, ${r.nulls} not null; ${r.where.join(', ')}`);
  const owner = (x, z) => KP.islets.findIndex((q) => Math.hypot(x - q.x, z - q.z) < q.rad * 1.4 + 8);
  let stray = 0, ownNull = 0;
  for (let x = -SKR.r; x <= SKR.r; x += 4) for (let z = -SKR.r; z <= SKR.r; z += 4) {
    const h = KH(SKR.x + x, SKR.z + z);
    if (h > 0 && owner(SKR.x + x, SKR.z + z) < 0) stray++;
    if (h != null && KP.islets.every((q) => Math.hypot(SKR.x + x - q.x, SKR.z + z - q.z) > q.rad * 2.4)) ownNull++;
  }
  ok('skerries: land only on the plan\'s rocks, and the shape null away from them (the sound is the seabed\'s)', !stray && !ownNull, `${stray} stray, ${ownNull} not null`);
  const st = KP.stack; let top = -1e9, steep = 0;
  for (let x = -st.rad; x <= st.rad; x += 2) for (let z = -st.rad; z <= st.rad; z += 2) { const h = kground(st.x + x, st.z + z); top = Math.max(top, h); steep = Math.max(steep, shore.slopeAt(kground, st.x + x, st.z + z, 1.5)); }
  ok('Puffin Stack: 50 to 65 m high and sheer (somewhere steeper than 70 degrees)', top >= 50 && top <= 65 && deg(steep) > 70, `${top.toFixed(1)} m, ${deg(steep).toFixed(0)} deg`);
  const low = KP.islets.filter((q) => !q.stack).map((q) => { let t = -1e9; for (let x = -q.rad; x <= q.rad; x += 3) for (let z = -q.rad; z <= q.rad; z += 3) t = Math.max(t, kground(q.x + x, q.z + z)); return t; });
  console.log(`low rocks: ${low.map((t) => t.toFixed(1)).join(', ')} m`);
  ok('skerries: five or more low rocks, 1 to 9.5 m high', low.length >= 5 && low.every((t) => t >= 1 && t <= 9.5), low.map((t) => t.toFixed(1)).join(', '));
  const ledges = KP.ledges.map((L) => { let lo = 1e9, hi = -1e9; for (let a = 0; a < 6.3; a += 0.4) for (const d of [0, 4, 9]) { const h = kground(L.x + Math.sin(a) * d, L.z + Math.cos(a) * d); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { lo, hi }; });
  ok(`the seal ledges: one on each low rock the plan gives the seals (${KP.ledges.length}), flat (within 0.3 m over 9 m) and just above the water (0.2 to 1 m)`, ledges.length >= 1 && ledges.length === KP.islets.filter((q) => q.seals).length && ledges.every((q) => q.hi - q.lo < 0.3 && q.lo > 0.2 && q.hi < 1), ledges.map((q) => `${q.lo.toFixed(2)}..${q.hi.toFixed(2)}`).join(' '));
  const K = KP.sound; let n = 0, inR = 0;
  for (let x = -K.r; x <= K.r; x += 5) for (let z = -K.r; z <= K.r; z += 5) { if (Math.hypot(x, z) > K.r) continue; const d = -kground(K.x + x, K.z + z); n++; if (d >= 6 && d <= 20) inR++; }
  console.log(`Kelp Sound: radius ${K.r.toFixed(0)} m, ${(100 * inR / n).toFixed(1)}% of ${n} points 6 to 20 m deep`);
  ok('Kelp Sound: all of it 6 to 20 m deep', n > 100 && inR === n, `${(100 * inR / n).toFixed(1)}%`);
}

// ---- 4. build both headless, through the frame ledger ----------------------------------------------------------------------
// the materials the home islands already draw (the kit's shared set and the far surf, a module singleton) and what warm() lists
const shared = new Set(Object.values(shore.mats()));
{ const KR = await import('../../islands/kelprock.js'), A = await import('../../atlas.js'), I = A.ISLANDS.find((q) => q.kind === 'kelprock');
  const f = KR.buildFar(I, {}); (f.group || f).traverse((o) => { if (o.material) for (const m of [].concat(o.material)) shared.add(m); }); }
// world.js's island slice is 3 ms (lod.js frameBudget; the kit's pace runs at half ctx.budget.ms). A step overruns its pace by what one
// unit of work costs, so on this shared machine steps run a few ms past it. The checks: a median within 6 ms, 90% within 15 ms, none
// at 30 ms or more (task 1.2's limit for any one frame).
const SLICE = 3, P50_MAX = 6, P90_MAX = 15, STEP_MAX = 30, FAR_MS = 30;
for (const [I, M, sh] of [[FJ, FL, fs], [SKR, SK, ks]]) {
  const warmed = new Set(M.warm());
  const groundAt = (x, z) => sh.height(x, z) ?? seabed(x, z);
  const ctx = { groundAt, makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };   // world.js Islands.ctx
  const it = M.build(I, ctx); let r = null, steps = 0, frames = 0, worst = 0, cpu = 0; const long = [], all = [];
  while (!r && frames < 40000) {   // a frame: world.js takes its slice from the ledger as a free taker and steps the generator in it
    frameBudget.begin(); frames++;
    const ms = frameBudget.take('islands', SLICE, true), f0 = performance.now();
    while (performance.now() - f0 < ms) {
      const c0 = performance.now(), s = it.next(), cm = performance.now() - c0; steps++; all.push(cm); cpu += cm;
      if (cm > worst) worst = cm; if (cm >= STEP_MAX) long.push(`${s.value ?? 'done'} ${cm.toFixed(0)} ms`);
      if (s.done) { r = s.value; break; }
    }
    frameBudget.spend('islands');
  }
  ok(`${I.id}: build() runs to the end (${steps} steps in ${frames} frames, ${(cpu / 1000).toFixed(1)} s of work, worst step ${worst.toFixed(1)} ms)`, !!r && !!r.group && typeof r.update === 'function' && typeof r.dispose === 'function');
  if (!r) continue;
  all.sort((a, b) => a - b); const p50 = all[Math.floor(all.length * 0.5)], p90 = all[Math.floor(all.length * 0.9)];
  ok(`${I.id}: steps stay near the ledger's ${SLICE} ms slice (median ${p50.toFixed(1)} ms, 90% within ${p90.toFixed(1)} ms, worst ${worst.toFixed(1)} ms)`,
    p50 <= P50_MAX && p90 <= P90_MAX && !long.length, `limits ${P50_MAX}, ${P90_MAX} and under ${STEP_MAX} ms; ${long.slice(0, 4).join(', ')}`);
  let meshes = 0, tris = 0, close = 0, badPos = 0; const mats = new Set(), per = {};
  r.group.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints) return;
    meshes++; const g = o.geometry, p = g.attributes.position, t = (g.index ? g.index.count : p.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    if (/^(ravenhithe-(boards|door)|town-room)/.test(o.name)) close += t; else tris += t; per[o.name] = (per[o.name] || 0) + t;
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { badPos++; break; }
    if (o.isInstancedMesh) for (let i = 0; i < o.count * 16; i++) if (!Number.isFinite(o.instanceMatrix.array[i])) { badPos++; break; }
    for (const m of [].concat(o.material)) mats.add(m);
  });
  console.log(`${I.id}: ${meshes} meshes, ${Math.round(tris)} triangles (${Object.entries(per).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}), ${r.obstacles.length} obstacles, anchors ${Object.keys(r.anchors).join(' ')}`);
  // Longfjord carries Ravenhithe (task 2.4) on top of the island guide: the town's own share, 25 000 (as north-region.mjs).
  const nearCap = ctx.budget.nearTris + (I.id === 'north-longfjord' && I.town ? 25000 : 0);
  ok(`${I.id}: the near group has triangles under the near budget (${nearCap})`, meshes > 0 && tris > 0 && tris < nearCap, `${Math.round(tris)}`);
  ok(`${I.id}: what is drawn only close by (Ravenhithe's boards within 330 m, its rooms one at a time) is under 60000`, close < 60000, `${Math.round(close)}`);
  ok(`${I.id}: no NaN in any vertex or instance`, badPos === 0, `${badPos} buffers`);
  const onIsle = (o) => { const h = groundAt(o.x, o.z); if (h > 0) return true; if (h < -4) return false; for (let a = 0; a < 6.3; a += 0.5) if (groundAt(o.x + Math.sin(a) * 12, o.z + Math.cos(a) * 12) > 0) return true; return false; };
  const floe = (o) => I === FJ && P.frame(o.x, o.z).s > G.len - 120 && P.frame(o.x, o.z).s < G.len;   // fallen ice at the Ice Wall's foot floats
  const off = r.obstacles.filter((o) => !onIsle(o) && !floe(o));
  ok(`${I.id}: obstacles lie on the island (ashore, rocks in the shallows within 4 m of the surface, or fallen ice at the Ice Wall)`, r.obstacles.length > 20 && !off.length, `${off.length} off: ${off.slice(0, 3).map((o) => `${o.x.toFixed(0)},${o.z.toFixed(0)} ${groundAt(o.x, o.z).toFixed(1)} m`).join(' ')}`);
  if (I === FJ) {
    const A = r.anchors;
    ok('fjordland: anchors for the town and its quay, the mouth, the Sill, the Ice Wall, the glacier, the fjord and the falls', ['town', 'mouth', 'sill', 'iceWall', 'glacier', 'fjord', 'falls'].every((k) => A[k]) && A.town.quay && A.town.quay.depth >= 4 && A.fjord.length >= 25 && A.falls.length >= 3 && A.iceWall.y === P.iceFront.height);
    // nothing of the island's dressing on Ravenhithe's footprint (task 2.4 builds there)
    const g = {}, inTown = (x, z) => { G.geo(x, z, g); return g.side === G.tSide && !g.ice && Math.abs(g.s - G.tS) < FL.SHELF.len / 2 - 20 && g.cV > 0 && g.cV < FL.SHELF.depth - 30; };
    let inside = 0; r.group.traverse((o) => { if (!o.isInstancedMesh || o.name.includes('gull')) return; const m = new THREE.Matrix4(), p = new THREE.Vector3(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); p.setFromMatrixPosition(m); if (inTown(p.x, p.z)) inside++; } });
    ok('fjordland: the town\'s footprint is left clear (no rock, tree or plant on it)', inside === 0, `${inside} props`);
  } else ok('skerries: anchors for the stack, the colony, the seal ledges, Kelp Sound and the islets', ['stack', 'colony', 'sealLedges', 'kelpSound', 'islets'].every((k) => r.anchors[k]) && r.anchors.sealLedges.length === KP.ledges.length && r.anchors.islets.length === KP.islets.length);
  // the far model: one per island, synchronous (world.js builds it in one go when the island comes within 7 km), so it must fit a frame
  M.buildFar(I, ctx);   // a first build warms the JIT, as a session has by then (the near build and other islands ran the same kit)
  const times = []; let fr = null;
  for (let k = 0; k < 3; k++) { const f0 = performance.now(); fr = M.buildFar(I, ctx); times.push(performance.now() - f0); }
  const fms = Math.min(...times), fg = fr && (fr.group || fr);
  let far = 0, ftris = 0, surf = null;
  if (fg) fg.traverse((o) => { if (o.isMesh || o.isLine) { far++; ftris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; if (o.name === 'far-surf') surf = o; for (const m of [].concat(o.material)) mats.add(m); } });
  console.log(`${I.id}: far model ${far} meshes, ${Math.round(ftris)} triangles, ${times.map((t) => t.toFixed(1)).join(', ')} ms`);
  ok(`${I.id}: buildFar() makes a far model with surf, under 20000 triangles and ${FAR_MS} ms`, !!fg && far >= 2 && !!surf && ftris < 20000 && fms < FAR_MS, `${far} meshes, ${Math.round(ftris)} tris, ${fms.toFixed(1)} ms`);
  // (the kit's plume makes a material a plume, all of one program that prewarm.js homeWarm links at the start: known by its text)
  const PL = shore.plume(0, 0, 0, { count: 1 }).obj.material, plumed = (m) => m.isShaderMaterial && m.vertexShader === PL.vertexShader && m.fragmentShader === PL.fragmentShader;
  const own = [...mats].filter((m) => !shared.has(twinBase(m) ?? m) && !warmed.has(m) && !plumed(m));
  ok(`${I.id}: every material is the kit's or one warm() lists`, !own.length, own.map((m) => m.name || m.type).join(', '));
  r.update(0.1, 1, { x: I.x, z: I.z }); r.dispose();
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
