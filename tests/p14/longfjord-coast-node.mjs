// Phase 14, islands review I-13: Longfjord's outer coast (regions/north/layout.js `coast`, islands/fjordland.js outerCoast).
//   node --import ./tests/zone/on-index.mjs tests/p14/longfjord-coast-node.mjs
// 1. the mouth and the way in from the Skerries: deep water, clear of the new rocks;
// 2. the outer coast: coves (water at their middle, beaches that shelve gently), rocks off it (in water), sea cliffs on the mouth's
//    south-east headland, a sheer stack off it, and a waterline that wanders (no longer the capsule's smooth one);
// 3. what must not change: the ground over Ravenhithe's plan, shelf and anchorage, the channel, the cairns, discs, sites and
//    approaches is, to the bit, that of the island without the coast; and no water a boat could lie in has turned to land or
//    shallows but at the rocks and the stack themselves;
// 4. walking: from a cove's shore the backs cannot be walked straight up, but for the way up behind a beach, which can;
// 5. the plateau: the rock piles stand on the record's tors (the three the plateau has always had among them);
// 6. the walls: hanging valleys lower their skyline, gullies wander as they climb but not at the foot nor by the town;
// 8. the feet of the rocks and the stack run down to the sea floor with no rim, and they stand close in (old saves: the water a passing boat lay in stays water);
// 9. the first shape() is cheap (no table over the whole island), the same whoever asks first, and the far model's coast is found in few steps.
// 7. the cost: a point in the channel, the town, over the ice or on the inner plateau reads no cove, cliff or rock (the grid's bits).
import { readFileSync } from 'node:fs';
const LY = await import('../../regions/north/layout.js');
const FL = await import('../../regions/north/islands/fjordland.js');
const { seabed } = await import('../../regions/north/seabed.js');
const { STORY } = await import('../../regions/north/story.js');
const { DISCS } = await import('../../regions/north/discs.js');
const TN = await import('../../regions/north/town.js');
const S = await import('../../shore.js');
const { mulberry } = await import('../../islands/common.js');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); if (!cond) fails++; };
const deg = (t) => (Math.atan(t) * 180) / Math.PI;

const LF = LY.ISLANDS.find((I) => I.kind === 'fjordland'), shp = FL.shape(LF), H = shp.height, G = shp.plan, P = G.P;
const ground = (x, z) => H(x, z) ?? seabed(x, z), depth = (p) => -ground(p.x, p.z);
const bare = FL.shape({ ...LF, coast: undefined }), old = (x, z) => bare.height(x, z) ?? seabed(x, z);

// ---- 1. the mouth and the way in ----
let mouth = 1e9; for (let s = -700; s <= 300; s += 10) for (let u = -P.halfW(s) * 0.5; u <= P.halfW(s) * 0.5; u += 20) mouth = Math.min(mouth, depth(P.at(s, u)));
ok(`the mouth: over 20 m of water across its middle half from 700 m out to s 300 (least ${mouth.toFixed(1)} m)`, mouth > 20);
const from = LY.APPROACHES.find((a) => a.id === 'skerries-south'), to = P.at(-120, 0);
let lane = 1e9; { const L = Math.hypot(to.x - from.x, to.z - from.z), ux = (to.x - from.x) / L, uz = (to.z - from.z) / L;
  for (let t = 0; t <= L; t += 15) for (let w = -200; w <= 200; w += 25) lane = Math.min(lane, depth({ x: from.x + ux * t - uz * w, z: from.z + uz * t + ux * w })); }
ok(`the way in: a lane 400 m wide from the Skerries' approach to the mouth has over 10 m of water (least ${lane.toFixed(1)} m)`, lane > 10);
let fair = 1e9; for (let s = -120; s <= P.town.s; s += 10) for (let u = -200; u <= 200; u += 25) fair = Math.min(fair, depth(P.at(s, u)));
ok(`the fairway from the mouth to Ravenhithe: over 20 m of water 200 m either side of the middle (least ${fair.toFixed(1)} m)`, fair > 20);

// ---- 2. the outer coast ----
ok(`coves on the approach side (${G.coves.length}), rocks off it (${G.rocks.length})`, G.coves.length >= 3 && G.rocks.length >= 4);
for (const [i, C] of G.coves.entries()) {
  const d0 = depth(C);
  let beach = null;
  if (C.beach >= 0.9) {   // walk in from the middle: the first dry ground, and the next 30 m of it
    let best = 0;
    for (let a = 0; a < 6.28; a += 0.2) {
      let x = C.x, z = C.z, k = 0; while (ground(x, z) < 0.05 && k < 400) { x += Math.sin(a); z += Math.cos(a); k++; }
      if (k >= 400) continue;
      const h1 = ground(x + Math.sin(a) * 30, z + Math.cos(a) * 30); if (h1 > 0 && h1 / 30 < 0.12) best++;
    }
    beach = best;
  }
  ok(`cove ${i + 1}: water at its middle (${d0.toFixed(1)} m)${beach != null ? `, a beach that rises under 1 in 8 for its first 30 m on ${beach} bearings` : ''}`, d0 > 1 && (beach == null || beach >= 4));
}
const line = (p) => { const L = Math.hypot(to.x - from.x, to.z - from.z); return Math.abs(((p.x - from.x) * (to.z - from.z) - (p.z - from.z) * (to.x - from.x)) / L); };
for (const [i, R] of G.rocks.entries()) {
  const top = ground(R.x, R.z); let wet = 0; for (let a = 0; a < 6.28; a += 0.4) if (depth({ x: R.x + Math.sin(a) * R.r * 2.5, z: R.z + Math.cos(a) * R.r * 2.5 }) > 3) wet++;
  ok(`rock ${i + 1}: ${top.toFixed(1)} m above the water, in water all round (${wet} of 16 bearings over 3 m at 2.5 radii), ${line(R).toFixed(0)} m off the way in`, top > 1.5 && wet >= 12 && line(R) > 400);
}
const st = G.stack;
{
  const top = ground(st.x, st.z); let steep = 0; for (let a = 0; a < 6.28; a += 0.1) for (let r = st.r * 0.6; r < st.r * 1.3; r += 1) { const x = st.x + Math.sin(a) * r, z = st.z + Math.cos(a) * r, t = (ground(x - Math.sin(a), z - Math.cos(a)) - ground(x + Math.sin(a), z + Math.cos(a))) / 2; steep = Math.max(steep, t); }
  let foot = 0; for (let a = 0; a < 6.28; a += 0.4) if (depth({ x: st.x + Math.sin(a) * st.r * 1.7, z: st.z + Math.cos(a) * st.r * 1.7 }) > 2) foot++;
  const f = P.frame(st.x, st.z);
  ok(`the stack: ${top.toFixed(0)} m high, sheer (${deg(steep).toFixed(0)} degrees), standing in the sea (${foot} of 16 bearings), ${(Math.abs(f.u) - P.halfW(0)).toFixed(0)} m outside the mouth's line`, top > 55 && deg(steep) > 70 && foot >= 12 && Math.abs(f.u) > P.halfW(0) + 150);
}
{   // the mouth's south-east headland: the outer face is a cliff (some stretch over 60 degrees) within 500 m of the mouth
  let best = 0;
  for (let at = 0; at <= 500; at += 25) {
    const w = G.outer.onCoast(at);
    for (let c = 2; c < 200; c += 4) { const a = ground(w.x - w.ox * c, w.z - w.oz * c), b = ground(w.x - w.ox * (c + 8), w.z - w.oz * (c + 8)); best = Math.max(best, (b - a) / 8); }
  }
  ok(`the mouth's south-east headland: sea cliffs (the steepest stretch ${deg(best).toFixed(0)} degrees)`, deg(best) > 60);
}

{   // the waterline wanders: longer than the capsule's own (its lines break where a ray jumps over a bay's mouth), with bays all along it
  let len = 0, base = 0, bays = 0, inBay = false; const n = 1800, g = {}; let a = null;
  const lines = S.runToEnd(FL.coastLines(G, 12)).filter((L) => !L.fjord);
  for (const L of lines) for (let i = 2; i < L.pts.length; i += 2) len += Math.hypot(L.pts[i] - L.pts[i - 2], L.pts[i + 1] - L.pts[i - 1]);
  for (let i = 0; i <= n; i++) {
    const w = G.coastAt((i / n) * 2 * Math.PI); bare.geo(w.x, w.z, g); if (g.cV < 2 && !g.ice) { a = null; continue; }
    if (a) base += Math.hypot(w.x - a.x, w.z - a.z); a = w;
    const wet = depth(w) > 1; if (wet && !inBay) bays++; inBay = wet;
  }
  ok(`the waterline: ${(len / 1000).toFixed(1)} km where the capsule's own is ${(base / 1000).toFixed(1)} km, with ${bays} bays and coves bitten into it`, len > base * 1.05 && bays >= 20);
}

// ---- 3. what must not change ----
{
  const plan = TN.townPlan(LF), pts = [];
  const walk = (o) => { if (!o || typeof o !== 'object') return; if (typeof o.x === 'number' && typeof o.z === 'number') pts.push(o); for (const [k, v] of Object.entries(o)) if (typeof v === 'object' && k !== 'I' && k !== 'F') walk(v); };
  walk(plan);
  let diff = 0, n = 0; const same = (p) => { n++; if (ground(p.x, p.z) !== old(p.x, p.z)) diff++; };
  for (const p of pts) same(p);
  for (let s = 450; s <= 1700; s += 5) for (let u = P.halfW(s) - 320; u <= P.halfW(s) + 520; u += 5) same(P.at(s, u));
  ok(`Ravenhithe: the ground at ${pts.length} places of its plan and over its shelf and anchorage (s 450 to 1700) is unchanged (${n} points)`, pts.length > 100 && diff === 0, `${diff} differ`);
  n = 0; diff = 0; for (let s = -700; s <= 6990; s += 10) for (let u = -1; u <= 1; u += 0.05) same(P.at(s, u * P.halfW(Math.max(0, s))));
  ok(`the channel, wall to wall, from 700 m outside the mouth to the Ice Wall is unchanged (${n} points)`, diff === 0, `${diff} differ`);
  const fixed = [...STORY.cairns.map((c) => [c.id, c]), ...DISCS.filter((d) => d.site).map((d) => [d.id, d.site]), ...Object.entries(LY.SITES), ...LY.APPROACHES.map((a) => [a.id, a]), ...LY.WRECKS.map((w) => [w.id, w])];
  const moved = fixed.filter(([, p]) => { for (let dx = -8; dx <= 8; dx += 4) for (let dz = -8; dz <= 8; dz += 4) if (ground(p.x + dx, p.z + dz) !== old(p.x + dx, p.z + dz)) return true; return false; }).map(([id]) => id);
  ok(`the ground round every cairn, disc, site, approach and wreck is unchanged (${fixed.length})`, !moved.length, moved.join(', '));
  let land = 0, m = 0; const at = [];
  for (let a = -5400; a <= 5400; a += 12) for (let b = -4200; b <= 4200; b += 12) {
    const x = LF.x + P.d.x * a + P.n.x * b, z = LF.z + P.d.z * a + P.n.z * b, o = old(x, z); if (o > -3) continue; m++;
    if (ground(x, z) <= Math.max(-3, o)) continue;
    if ([...G.rocks, G.stack, G.stack.needle].some((q) => Math.hypot(q.x - x, q.z - z) < q.r * 1.8 + 6)) continue;
    land++; if (at.length < 4) at.push(`${x.toFixed(0)}, ${z.toFixed(0)}: ${o.toFixed(1)} to ${ground(x, z).toFixed(1)}`);
  }
  ok(`old water stays water: of ${m} places that had over 3 m, none is shallower than that now but at the rocks and the stack`, land === 0, `${land}: ${at.join('; ')}`);
}

// ---- 4. walking up from the coves ----
{
  const SRC = readFileSync(new URL('../../player.js', import.meta.url), 'utf8'), num = (k) => +SRC.match(new RegExp(`const ${k} = ([0-9.]+)|[ ,]${k} = ([0-9.]+)`)).slice(1).find(Boolean);
  const LIM = num('SLOPE_MAX'), B = num('SLOPE_PROBE'), gv = (x, z) => [(ground(x + B, z) - ground(x - B, z)) / (2 * B), (ground(x, z + B) - ground(x, z - B)) / (2 * B)];
  // as walk-slope-node: up the fall line, searching 50 degrees either side for a step it may take
  const climb = (x, z) => { let top = ground(x, z); for (let k = 0; k < 2600; k++) { const [gx, gz] = gv(x, z); if (Math.hypot(gx, gz) < 1e-4) break; let moved = false;
    for (const da of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) { const a = Math.atan2(gx, gz) + da, ux = Math.sin(a), uz = Math.cos(a), nx = x + ux * 0.25, nz = z + uz * 0.25; if (ground(nx, nz) <= ground(x, z) + 0.002) continue; const [hx, hz] = gv(x + ux * B, z + uz * B); if (Math.hypot(hx, hz) > LIM) continue; x = nx; z = nz; moved = true; break; }
    if (!moved) break; top = Math.max(top, ground(x, z)); } return top; };
  // (from the waterline; behind a beach from the foot of the ground at its back, 5 m up: a storm beach has a hollow behind it)
  for (const [i, C] of G.coves.entries()) {
    const back = Math.atan2(-C.ox, -C.oz), tops = [];
    for (let a = -1.5; a <= 1.51; a += 0.15) { const ux = Math.sin(back + a), uz = Math.cos(back + a); for (let t = 0; t < C.r * 2.2; t += 1) if (ground(C.x + ux * t, C.z + uz * t) > (C.beach > 0 ? 5 : 0.6)) { tops.push(climb(C.x + ux * t, C.z + uz * t)); break; } }
    const held = tops.filter((t) => t < 45).length, up = tops.filter((t) => t > 90).length;
    if (C.beach > 0) ok(`cove ${i + 1}: from its shore ${held} of ${tops.length} walks are held at the foot of the cliffs, and ${up} find the way up behind the beach`, held >= tops.length * 0.5 && up >= 1, tops.map((t) => t.toFixed(0)).join(' '));
    else ok(`cove ${i + 1}: no walking straight up out of it (${held} of ${tops.length} held under 45 m)`, held >= tops.length * 0.8, tops.map((t) => t.toFixed(0)).join(' '));
  }
}

// ---- 5. the plateau's rock piles ----
{
  let items = null; S.onFinishIsland(function* (K) { items = new Map([...K.sc.items].map(([k, l]) => [k, l.slice()])); });
  const ctx = { groundAt: ground, rng: mulberry((LF.seed || 1) * 7919 + 13), shore: S, budget: { ms: 6 }, obstacles: null };
  S.runToEnd(FL.build(LF, ctx));
  const count = (T) => { let n = 0; for (const k of ['graniteA', 'slab', 'rockB']) { const l = items.get(k) || []; for (let i = 0; i < l.length; i += 13) if (Math.hypot(l[i] - T.x, l[i + 2] - T.z) < T.r * 1.1) n++; } return n; };
  const n = G.outer.tors.map(count);
  ok(`the plateau's rock piles: blocks on every tor (${n.join(', ')})`, n.length >= 8 && n.every((q, i) => q >= (G.outer.tors[i].blocks ?? 7) * 0.8));
  const first = [[-1622, -1461], [-12, -2438], [1833, -721]].map(([x, z]) => Math.min(...G.outer.tors.map((T) => Math.hypot(T.x - x - (LF.x - 500), T.z - z - (LF.z + 500)))));
  ok(`the three great piles are where they were (${first.map((d) => d.toFixed(0)).join(', ')} m off)`, first.every((d) => d < 40));
  let rise = 0; for (const T of G.outer.tors) { let hi = -1e9, lo = 0; for (let a = 0; a < 6.3; a += 0.4) for (const r of [0, 0.3, 0.5]) hi = Math.max(hi, ground(T.x + Math.sin(a) * T.r * r, T.z + Math.cos(a) * T.r * r) - old(T.x + Math.sin(a) * T.r * r, T.z + Math.cos(a) * T.r * r)); if (hi > 6) rise++; }
  ok(`the tors stand up out of the snow (${rise} of ${G.outer.tors.length} over 6 m)`, rise >= G.outer.tors.length - 1);
}

// ---- 6. the fjord's walls: hanging valleys in the skyline, gullies that wander ----
{
  const V = LF.fjord.hanging, wall = (s, side, c) => { const p = G.shore(s, side, c); return ground(p.x, p.z); }, plain = FL.shape({ ...LF, fjord: { ...LF.fjord, hanging: [] } });
  const low = V.map((q) => { const c = 480, s = q.s + q.lean * c, p = G.shore(s, q.side, c); return (plain.height(p.x, p.z) ?? 0) - wall(s, q.side, c); });
  ok(`hanging valleys: the wall's top is lower where each comes in (${low.map((d) => d.toFixed(0)).join(', ')} m)`, V.length >= 5 && low.every((d) => d > 60));
  let off = 0, foot = 0, town = 0; for (let s = 2300; s < 6800; s += 100) for (const side of [-1, 1]) { if (Math.abs(G.crook(s, side, 220)) > 6) off++; if (G.crook(s, side, 8) !== 0) foot++; }
  for (let s = 300; s < 1900; s += 50) if (G.crook(s, G.tSide, 200) !== 0) town++;
  ok(`the gullies lean and crook up the walls (${off} of 90 places over 6 m), but not at the foot or by the town`, off > 45 && !foot && !town);
}

// ---- 7. the cost ----
{
  let n = 0, busy = 0; const look = (p) => { n++; if (G.outer.bits(p.x, p.z) & ~(1 << 27)) { busy++; if (process.env.TW_DETAIL) console.log(P.frame(p.x, p.z), G.outer.bits(p.x, p.z).toString(2)); } };
  for (let s = 2400; s <= 5600; s += 40) for (let u = -1; u <= 1; u += 0.1) look(P.at(s, u * P.halfW(s)));
  for (let s = 7000; s <= 7280; s += 20) for (let u = -300; u <= 300; u += 30) look(P.at(s, u));
  ok(`the basin and the glacier's front read none of the outer coast's features (${busy} of ${n} places)`, busy === 0);
}
// ---- 8. the feet of the rocks and the stack ----
{
  const g = {}, worst = [];
  for (const [i, R] of [...G.rocks, G.stack].entries()) {
    let rim = 0, off = 0;
    for (let a = 0; a < 6.28; a += 0.05) for (let r = R.r * 2.2; r < R.r * 4.4; r += 1) {   // (only where the rock's own ground is what stands there: seaward of the coast's foot)
      const at = (q) => ({ x: R.x + Math.sin(a) * q, z: R.z + Math.cos(a) * q }), p = at(r), q = at(r + 1), here = ground(p.x, p.z), next = ground(q.x, q.z);
      if (here <= Math.max(old(p.x, p.z), seabed(p.x, p.z)) + 0.01 && next <= Math.max(old(q.x, q.z), seabed(q.x, q.z)) + 0.01) continue;
      bare.geo(p.x, p.z, g); if (g.cE > -25) continue;
      rim = Math.max(rim, Math.abs(next - here));
    }
    bare.geo(R.x, R.z, g); off = -g.cE; worst.push([i + 1, rim, off + R.r]);
  }
  ok(`no rim round the rocks' and the stack's feet (at most ${Math.max(...worst.map((w) => w[1])).toFixed(1)} m in a metre)`, worst.every((w) => w[1] < 4), worst.map((w) => `${w[0]}: ${w[1].toFixed(1)}`).join(', '));
  ok(`they stand close in, within 160 m of the shore (${Math.max(...worst.map((w) => w[2])).toFixed(0)} m)`, worst.every((w) => w[2] < 160), worst.map((w) => `${w[0]}: ${w[2].toFixed(0)}`).join(', '));
}

// ---- 9. the first shape() ----
{
  // counted, not timed (the time is printed): the record's own coast asked in two orders, and how often the far lines ask where a place lies
  const pts = []; for (let i = 0; i < 4000; i++) { const a = i * 2.39996, r = LF.r * 1.3 * Math.sqrt((i + 0.5) / 4000); pts.push([LF.x + Math.sin(a) * r, LF.z + Math.cos(a) * r]); }
  const t0 = performance.now(), A = FL.shape({ ...LF }), t1 = performance.now(), B = FL.shape({ ...LF });
  const a = pts.map(([x, z]) => A.height(x, z)), b = pts.slice().reverse().map(([x, z]) => B.height(x, z)).reverse();
  ok(`the ground is the same whichever place is asked for first (${pts.length} places; a shape made in ${(t1 - t0).toFixed(1)} ms)`, a.every((h, i) => h === b[i]));
  let n = 0; const C = { ...G, geo: (...q) => { n++; return G.geo(...q); } }; S.runToEnd(FL.coastLines(C, 40));
  ok(`the far model's coast is found in few steps (${n} places asked, where it was over 8000)`, n < 5000);
  const src = readFileSync(new URL('../../regions/north/ice.js', import.meta.url), 'utf8'); const { ICE } = await import('../../regions/north/ice.js'), W = FL.iceWallPlan(G, LF.seed || 7);
  ok('the ice record works the front out only when asked, and it is the wall that is drawn', !/^const .*longfjord\(LF\), LF\.seed \|\| 7\);/m.test(src) && [-200, 0, 150].every((u) => ICE.front.out(u) === W.out(u)));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
