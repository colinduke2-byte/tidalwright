// The walking slope limit (Phase 14, I-05), node only:  node --import ./tests/zone/on-index.mjs tests/land/walk-slope-node.mjs [island,...]
// player.js canStep refuses an uphill step onto natural ground steeper than SLOPE_MAX (a built stair or deck keeps SLOPE_MAX_BUILT), and
// slideBack slides you down ground steeper than SLIDE_AT. This walks the game's own ground with those numbers (read from player.js):
//  1. every footpath and named trail on the home islands (trails.js, built headless), both ways: no uphill step it refuses, nowhere on
//     it steep enough to slide (a marked path's cut steps climb as a built stair: trails.js onMarkedWay);
//  2. every route in Ravenhithe (regions/north/town.js) and Brightwater (regions/coral/village.js), the same;
//  3. reach: a walker's flood fill from the shore of every island at the old limit (2.0) and at SLOPE_MAX. Every place on dry land the
//     other modules fixed (islands/landform.js KEEP: dive decks, nests, outposts, the town, the lookout ...), every trail end, every
//     dock root, the summit, the region sites on land (layout.js SITES) and the cairns: reached at the old limit means reached now;
//  4. Puffin Stack (I-12): no ground to walk up behind its cliff faces from any side;
//  5. the fjord walls (Longfjord): straight up the fall line from the shore at 13 places on each side, the walker is held under 30 m
//     (at the old limit the same walks climbed 250 m or more), and the town's shelf is still walked.
// Prints PASS / FAIL lines and exits 1 on a failure.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readFileSync } from 'node:fs';

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const only = (process.argv[2] || '').split(',').filter(Boolean), want = (id) => !only.length || only.includes(id);

// ---- the walker's numbers, from player.js itself ---------------------------------------------------------------------------------
const SRC = readFileSync(new URL('../../player.js', import.meta.url), 'utf8');
const num = (name) => { const m = SRC.match(new RegExp(`const ${name} = ([0-9.]+)`)) || SRC.match(new RegExp(`[ ,]${name} = ([0-9.]+)`)); if (!m) throw new Error(`player.js: no ${name}`); return +m[1]; };
const SLOPE_MAX = num('SLOPE_MAX'), SLOPE_MAX_BUILT = num('SLOPE_MAX_BUILT'), SLOPE_PROBE = num('SLOPE_PROBE'), SLIDE_AT = num('SLIDE_AT'), OLD = 2.0;
console.log(`player.js: SLOPE_MAX ${SLOPE_MAX} (${(Math.atan(SLOPE_MAX) * 180 / Math.PI).toFixed(0)} degrees), SLOPE_PROBE ${SLOPE_PROBE} m, SLIDE_AT ${SLIDE_AT}`);
ok('the limit is lower than the old 2.0 (63 degrees) and 1.0 or more (45 degrees)', SLOPE_MAX < OLD && SLOPE_MAX >= 1.0);
ok('you slide only on ground steeper than you may climb', SLIDE_AT > SLOPE_MAX);

const B = SLOPE_PROBE;
const grad = (G, x, z) => Math.hypot(G(x + B, z) - G(x - B, z), G(x, z + B) - G(x, z - B)) / (2 * B);
/** Walk a polyline [[x, z]] both ways in 0.2 m steps as canStep judges each: { refused, slide, worst } (worst: the steepest ground met uphill). */
function walkLine(G, pts, surf = G, onWay = () => false) {
  const P = []; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.2)); for (let k = 0; k < n; k++) P.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
  if (pts.length) P.push(pts[pts.length - 1]);
  let refused = 0, slide = 0, worst = 0, where = '';
  for (const dir of [1, -1]) for (let k = 0; k + 1 < P.length; k++) {
    const i = dir > 0 ? k : P.length - 1 - k, j = i + dir, [x, z] = P[i], [nx, nz] = P[j], d = Math.hypot(nx - x, nz - z) || 1e-6;
    const here = surf(x, z), s = surf(nx, nz); if (s <= here + Math.min(0.02, 0.1 * d) + 0.05 * d) continue;
    const px = x + (nx - x) / d * B, pz = z + (nz - z) / d * B, built = surf(px, pz) > G(px, pz) + 0.02 || onWay(px, pz), g = grad(G, px, pz);
    if (g > worst) worst = g;
    if (g > (built ? SLOPE_MAX_BUILT : SLOPE_MAX)) { refused++; if (!where) where = `${x.toFixed(1)}, ${z.toFixed(1)} (${g.toFixed(2)})`; }
  }
  for (const [x, z] of P) if (!(surf(x, z) > G(x, z) + 0.02) && !onWay(x, z) && grad(G, x, z) > SLIDE_AT) slide++;
  return { refused, slide, worst, where, n: P.length };
}
/** Flood fill from the shore (dry ground under 1.2 m), 8 neighbours: a step up onto ground steeper than lim is refused. */
function reachGrid(G, I, R, cell) {
  const n = Math.ceil(2 * R / cell) + 1, x0 = I.x - R, z0 = I.z - R, H = new Float32Array(n * n), GR = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + i * cell, z = z0 + j * cell, h = G(x, z); H[j * n + i] = h; GR[j * n + i] = h > -0.5 ? grad(G, x, z) : 0; }
  const fill = (lim) => {
    const seen = new Uint8Array(n * n), q = [];
    for (let k = 0; k < n * n; k++) if (H[k] > 0.2 && H[k] < 1.2) { seen[k] = 1; q.push(k); }
    while (q.length) {
      const k = q.pop(), i = k % n, j = (k / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= n || b >= n) continue; const m = b * n + a; if (seen[m] || H[m] < -0.9) continue;
        const up = H[m] - H[k]; if (up > 0.05 * cell && GR[m] > lim) continue; if (up / (cell * Math.hypot(di, dj)) > lim * 1.15) continue;
        seen[m] = 1; q.push(m);
      }
    }
    return seen;
  };
  const at = (seen) => (x, z) => { const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < n && b < n && seen[b * n + a]) return true; } return false; };
  const share = (seen) => { let l = 0, r = 0; for (let k = 0; k < n * n; k++) if (H[k] > 0.3) { l++; if (seen[k]) r++; } return r / Math.max(1, l); };
  const so = fill(OLD), sn = fill(SLOPE_MAX);
  return { old: at(so), now: at(sn), shareOld: share(so), shareNow: share(sn), top: (() => { let t = { y: -1e9 }; for (let k = 0; k < n * n; k++) if (H[k] > t.y) t = { y: H[k], x: x0 + (k % n) * cell, z: z0 + ((k / n) | 0) * cell }; return t; })() };
}
function reachCheck(label, G, I, R, cell, pois) {
  const r = reachGrid(G, I, R, cell), lost = [];
  pois.push({ name: `the summit (${r.top.y.toFixed(0)} m)`, x: r.top.x, z: r.top.z });
  let kept = 0;
  for (const p of pois) { if (G(p.x, p.z) < 0.5) continue; if (r.old(p.x, p.z)) { kept++; if (!r.now(p.x, p.z)) lost.push(p.name); } }
  ok(`${label}: every place reached at the old limit is still reached (${kept} places; ${(100 * r.shareNow).toFixed(0)}% of the land reached, was ${(100 * r.shareOld).toFixed(0)}%)`, !lost.length, lost.join('; '));
  return r;
}

// ---- 1 and 3: the home islands ---------------------------------------------------------------------------------------------------
const homeIds = ['home', 'atoll', 'volcano', 'mangrove', 'cliffs', 'cays', 'kelprock', 'whalebone'];
if (homeIds.some(want)) {
  const { W, ISLANDS } = await import('../layout/world-node.mjs');
  const S = await import('../../shore.js'), T = await import('../../trails.js'), THREE = await import('three');
  await import('../../flora.js');   // its island hook plans the trails and footpaths (as the game does)
  const { makeToonMaterial } = await import('../../shared.js'), { mulberry } = await import('../../islands/common.js'), { KEEP } = await import('../../islands/landform.js');
  const G = (x, z) => W.groundAt(x, z);
  for (const id of homeIds) {
    if (!want(id)) continue;
    const I = ISLANDS.find((q) => q.id === id), mod = await import(`../../islands/${I.kind}.js`);
    let K = null; S.onFinishIsland(function* (k) { if (k.I.id === id) K = k; });
    const ctx = { makeToonMaterial, THREE, groundAt: I.kind === 'home' ? G : null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } };
    const res = S.runToEnd(mod.build(I, ctx));
    const ways = [...(T.LIVE.get(id) || []), ...(T.FOOTPATHS.get(id) || [])];
    for (const tr of ways) {
      const w = walkLine(G, tr.pts, G, T.onMarkedWay), bare = walkLine(G, tr.pts);
      ok(`${id}: ${tr.name || tr.id} (${w.n} points) walks both ways as a marked path: no step refused, no sliding (steepest ${w.worst.toFixed(2)}; ${bare.refused ? bare.refused + ' steps it climbs only as a marked path' : 'all of it within the natural limit'})`, !w.refused && !w.slide, `${w.refused} refused at ${w.where}, ${w.slide} sliding`);
      if (!T.onMarkedWay(tr.pts[(tr.pts.length / 2) | 0][0], tr.pts[(tr.pts.length / 2) | 0][1])) ok(`${id}: ${tr.name || tr.id} is a marked way (trails.js onMarkedWay)`, false);
    }
    const pois = (KEEP[I.kind] || []).map((k) => ({ name: k.what, x: k.x, z: k.z }));
    for (const tr of ways) { const a = tr.pts[0], b = tr.pts[tr.pts.length - 1]; pois.push({ name: `${tr.name || tr.id} start`, x: a[0], z: a[1] }, { name: `${tr.name || tr.id} end`, x: b[0], z: b[1] }); }
    for (const dk of res.docks || []) pois.push({ name: `dock at ${dk.x.toFixed(0)}, ${dk.z.toFixed(0)}`, x: dk.x, z: dk.z });
    reachCheck(id, G, I, I.r * 1.15, 1.5, pois);
    res.dispose?.();
  }
}

// ---- 2, 3 and 4: the regions -----------------------------------------------------------------------------------------------------
if (['coral-ringwater', 'coral-shearwater'].some(want)) {
  const { default: P } = await import('../../regions/coral/region.js'), L = await import('../../regions/coral/layout.js'), V = await import('../../regions/coral/village.js');
  for (const I of P.atlas.islands) {
    if (!want(I.id)) continue;
    const mod = await P.kinds[I.kind](), shp = mod.shape(I), G = (x, z) => shp.height(x, z) ?? P.seabed(x, z);
    const pois = Object.entries(L.SITES).filter(([, s]) => s.land && s.island === I.id).map(([k, s]) => ({ name: k, x: s.x, z: s.z }));
    if (I.kind === 'ringatoll') {
      const plan = V.villagePlan(I, shp.height), ids = Object.keys(plan.places), decks = plan.walk || [];
      const surf = (x, z) => { for (const r of decks) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return Math.max(r.y, G(x, z)); return G(x, z); };
      let refused = 0, slide = 0, worst = 0, n = 0;
      for (const b of ids.slice(1)) { const pts = V.routePoints(V.routeBetween(plan, ids[0], b), 0.5).map((p) => [p.x, p.z]); if (pts.length < 2) continue; const w = walkLine(G, pts, surf); refused += w.refused; slide += w.slide; worst = Math.max(worst, w.worst); n++; pois.push({ name: b, x: plan.places[b].x, z: plan.places[b].z }); }
      ok(`Brightwater: ${n} routes from ${ids[0]} walk both ways (steepest ${worst.toFixed(2)})`, n > 5 && !refused && !slide, `${refused} refused, ${slide} sliding`);
      reachCheck(I.id, G, I, I.r * 1.2, 3, pois);
    } else {
      pois.push({ name: 'the colony', x: shp.plan.colony.x, z: shp.plan.colony.z });
      reachCheck(I.id, G, I, I.r * 1.2, 1.5, pois);
    }
  }
}
if (['north-longfjord', 'north-skerries'].some(want)) {
  const { default: P } = await import('../../regions/north/region.js'), L = await import('../../regions/north/layout.js'), TN = await import('../../regions/north/town.js');
  for (const I of P.atlas.islands) {
    if (!want(I.id)) continue;
    const mod = await P.kinds[I.kind](), shp = mod.shape(I), G = (x, z) => shp.height(x, z) ?? P.seabed(x, z);
    const pois = Object.entries(L.SITES).filter(([, s]) => s.land && s.island === I.id).map(([k, s]) => ({ name: k, x: s.x, z: s.z }));
    if (I.kind === 'fjordland') {
      const plan = TN.townPlan(I), decks = plan.walk || [];
      const surf = (x, z) => { for (const r of decks) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return Math.max(r.y, G(x, z)); return G(x, z); };
      let refused = 0, slide = 0, worst = 0, n = 0;
      for (const pl of Object.values(plan.places)) { if (!pl.route) continue; const w = walkLine(G, TN.routePoints(pl.route, 0.5).map((p) => [p.x, p.z]), surf); refused += w.refused; slide += w.slide; worst = Math.max(worst, w.worst); n++; pois.push({ name: pl.id, x: pl.x, z: pl.z }); }
      ok(`Ravenhithe: ${n} routes from the yard walk both ways (steepest ${worst.toFixed(2)})`, n > 5 && !refused && !slide, `${refused} refused, ${slide} sliding`);
      const story = (await import('../../regions/north/story.js')).STORY ?? P.story;
      for (const c of story?.cairns || []) pois.push({ name: `cairn ${c.id}`, x: c.x, z: c.z });
      // the walls: up the fall line from the shore, as a player holding W (searching 50 degrees either side for a step it may take)
      const F = L.FJORD, gv = (x, z) => [(G(x + B, z) - G(x - B, z)) / (2 * B), (G(x, z + B) - G(x, z - B)) / (2 * B)];
      const climb = (x, z, lim) => { let top = G(x, z); for (let k = 0; k < 6000; k++) { const [gx, gz] = gv(x, z); if (Math.hypot(gx, gz) < 1e-4) break; let moved = false;
        for (const da of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) { const a = Math.atan2(gx, gz) + da, ux = Math.sin(a), uz = Math.cos(a), nx = x + ux * 0.25, nz = z + uz * 0.25; if (G(nx, nz) <= G(x, z) + 0.002) continue; const [hx, hz] = gv(x + ux * B, z + uz * B); if (Math.hypot(hx, hz) > lim) continue; x = nx; z = nz; moved = true; break; }
        if (!moved) break; top = Math.max(top, G(x, z)); } return top; };
      const nowTops = [], oldTops = []; let byArm = 0;
      for (let s = 400; s <= 6600; s += 500) for (const side of [-1, 1]) {
        let p = null; for (let u = F.halfW(s) * 0.8; u < F.halfW(s) + 400; u += 1) { p = F.at(s, side * u); if (G(p.x, p.z) > 0.6) break; }
        if (shp.geo && shp.geo(p.x, p.z).cA < 200) { byArm++; continue; }   // (Phase 14, I-13: where a side arm leaves the fjord the shore is a spur's nose, not the wall)
        nowTops.push(climb(p.x, p.z, SLOPE_MAX)); oldTops.push(climb(p.x, p.z, OLD));
      }
      const hiOld = oldTops.filter((t) => t > 250).length;
      ok(`the fjord walls: straight up from the shore at ${nowTops.length} places (${byArm} by a side arm left out), held under 30 m (highest ${Math.max(...nowTops).toFixed(0)} m; at the old limit ${hiOld} of them climbed past 250 m)`, Math.max(...nowTops) < 30 && hiOld >= 10 && byArm <= 4, nowTops.map((t) => t.toFixed(0)).join(' '));
      reachCheck(I.id, G, I, I.r * 1.2, 8, pois);
    } else {
      reachCheck(I.id, G, I, I.r * 1.2, 1.5, pois);
      // I-12: Puffin Stack's cliff faces stand on its waterline; a walker coming ashore anywhere round it is held below them
      const st = shp.plan.stack; let worst = -9;
      for (let k = 0; k < 72; k++) {
        const a = k / 72 * 2 * Math.PI; let x = st.x + Math.sin(a) * st.rad * 1.6, z = st.z + Math.cos(a) * st.rad * 1.6, top = G(x, z);
        for (let i = 0; i < 800; i++) { const ux = st.x - x, uz = st.z - z, d = Math.hypot(ux, uz), nx = x + ux / d * 0.2, nz = z + uz / d * 0.2; if (G(nx, nz) > G(x, z) + 0.01 && grad(G, x + ux / d * B, z + uz / d * B) > SLOPE_MAX) break; x = nx; z = nz; top = Math.max(top, G(x, z)); }
        worst = Math.max(worst, top);
      }
      ok(`Puffin Stack: walking in from 72 bearings, a walker is held at the foot of its faces (highest ground reached ${worst.toFixed(2)} m, under 1 m)`, worst < 1);
    }
  }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
