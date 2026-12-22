// Shearwater Isle and the Skerries, their land as reshaped on 22 Dec 2026 (node only):
//   node --import ./tests/zone/on-index.mjs tests/land/isles-node.mjs
// 1. Shearwater: the coast is no circle (bays and headlands), the skyline has more than one top from every side, the sites stand where
//    the layout has them, sand lies only in the lee's bays; the path climbs from the water past the spring to the summit and to the bird
//    cliff on ground a walker may climb (player.js SLOPE_MAX, no trail mark needed) with nothing solid in its way; the stream falls all the way
//    from its cleft to the sea; the cliffs have rock faces.
// 2. The Skerries: every rock its own outline, the smooth end gentler than the plucked lee, the two landings walk from the water to the
//    rock's back with nothing solid in the way (wherever the record stands), the pools lie clear of the seals' ledges, the stack's crowd still finds its ledges, the stack has two
//    tops, a notch between them and rock faces all round, and the near group keeps to 85,000 triangles.
// 3. Built twice from the same record, both islands are the same (co-op).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readFileSync } from 'node:fs';
const THREE = await import('three'), S = await import('../../shore.js');
await import('../../flora.js');
const { makeToonMaterial } = await import('../../shared.js'), { mulberry } = await import('../../islands/common.js');
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : ' ' + w}`); };
const SLOPE_MAX = +/const SLOPE_MAX = ([\d.]+)/.exec(readFileSync(new URL('../../player.js', import.meta.url), 'utf8'))[1], B = 0.6;
async function make(reg, id) {
  const P = (await import(`../../regions/${reg}/region.js`)).default, I = P.atlas.islands.find((i) => i.id === id), M = await P.kinds[I.kind](), shp = M.shape(I), G = (x, z) => shp.height(x, z) ?? P.seabed(x, z);
  const res = S.runToEnd(M.build(I, { groundAt: G, makeToonMaterial, THREE, rng: mulberry((I.seed || 1) * 7919 + 13), shore: S, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null }));
  return { I, M, P, shp, G, res };
}
const grad = (G, x, z) => Math.hypot(G(x + B, z) - G(x - B, z), G(x, z + B) - G(x, z - B)) / (2 * B);
/** Along a line in 0.3 m steps, over ground above -0.6 m: the steepest ground, and the solid things a 0.35 m walker would touch. */
function along(G, L, obs) {
  let worst = 0, len = 0; const hit = new Set();
  for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.3); len += d;
    for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n; if (G(x, z) < -0.6) continue; worst = Math.max(worst, grad(G, x, z)); for (const o of obs) if (!o.bush && Math.hypot(o.x - x, o.z - z) < (o.r || 0) + 0.35) hit.add(o); } }
  return { worst, len, hit: hit.size };
}
const sig = (res) => { let h = 0; res.group.traverse((o) => { if (o.isInstancedMesh) for (let i = 0; i < o.instanceMatrix.array.length; i += 7) h = (h * 31 + Math.round(o.instanceMatrix.array[i] * 1000)) | 0; }); return h; };

{ // ---- 1. Shearwater
  const { I, shp, G, res } = await make('coral', 'coral-shearwater'), L = await import('../../regions/coral/layout.js'), H = shp.height, PL = shp.plan;
  const R = []; for (let k = 0; k < 360; k++) { const a = k / 180 * Math.PI; let r = 420; while (r > 0 && H(I.x + Math.sin(a) * r, I.z + Math.cos(a) * r) < 0) r -= 1; R.push(r); }
  const mean = R.reduce((p, q) => p + q) / 360, sd = Math.sqrt(R.reduce((p, q) => p + (q - mean) ** 2, 0) / 360);
  ok(`the coast is no circle (radius ${Math.min(...R)} to ${Math.max(...R)} m, spread ${(sd / mean).toFixed(2)} of the mean, over 0.11)`, sd / mean > 0.11);
  const tops = []; for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), sky = []; for (let u = -330; u <= 330; u += 10) { let t = -9; for (let v = -330; v <= 330; v += 10) t = Math.max(t, H(I.x + u * ca + v * sa, I.z - u * sa + v * ca)); sky.push(t); }
    let n = 0; for (let i = 3; i < sky.length - 3; i++) if (sky[i] > 25 && sky[i] >= Math.max(...sky.slice(i - 3, i + 4))) n++; tops.push(n); }
  ok(`the skyline has two tops or more from most sides (${tops.join(' ')} from eight bearings)`, tops.filter((n) => n >= 2).length >= 5);
  ok('the spring and the bird cliff stand where the layout has them', Math.hypot(shp.spring.x - L.SITES.spring.x, shp.spring.z - L.SITES.spring.z) < 0.01 && H(PL.colony.x, PL.colony.z) > 25 && H(shp.spring.x, shp.spring.z) > 10);
  const top = res.anchors.summit; ok(`the summit is ${top.y.toFixed(0)} m, near the layout's ${PL.P.toFixed(0)}`, Math.abs(top.y - PL.P) < 4);
  let sandy = 0, n = 0; for (let k = 0; k < 360; k += 3) { const a = k / 180 * Math.PI, q = shp.shore(I.x + Math.sin(a), I.z + Math.cos(a)); n++; if (q.sand > 0.5) sandy++; }
  ok(`sand on a part of the shore only (${(100 * sandy / n).toFixed(0)}%, 5 to 35)`, sandy / n > 0.05 && sandy / n < 0.35);
  for (const [i, name] of ['the landing to the summit, past the spring', 'the summit path to the bird cliff'].entries()) { const w = along(G, shp.paths[i], res.obstacles); ok(`${name}: ${w.len.toFixed(0)} m, the steepest ground ${w.worst.toFixed(2)} (under ${SLOPE_MAX}), ${w.hit} things in the way`, w.worst < SLOPE_MAX && !w.hit); }
  { // the places the path goes to: basalt columns round each, room to stand at each, a way to the pool's edge
    const S0 = shp.summit, sp = shp.spring, cnt = (x, z, r) => res.obstacles.filter((o) => Math.hypot(o.x - x, o.z - z) < r).length, free = (x, z) => !res.obstacles.some((o) => !o.bush && Math.hypot(o.x - x, o.z - z) < (o.r || 0) + 0.35);
    const e = shp.paths[1][shp.paths[1].length - 1], far = Math.max(...res.obstacles.filter((o) => Math.hypot(o.x - S0.x, o.z - S0.z) < 13).map((o) => o.r));
    let edge = 0; for (let k = 0; k < 24; k++) if (free(sp.x + Math.sin(k / 24 * 6.283) * 3.6, sp.z + Math.cos(k / 24 * 6.283) * 3.6)) edge++;
    ok(`the summit has its crown of columns (${cnt(S0.x, S0.z, 13)}, none wider than ${far.toFixed(1)} m), the spring its wall (${cnt(sp.x, sp.z, 5)}), the bird cliff its seats (${cnt(e[0], e[1], 8)}); each leaves room to stand (${edge} of 24 places round the pool)`,
      cnt(S0.x, S0.z, 13) >= 25 && cnt(sp.x, sp.z, 5) >= 12 && cnt(e[0], e[1], 8) >= 10 && free(S0.x, S0.z) && free(e[0], e[1]) && edge >= 12); }
  const p0 = shp.paths[0], end = p0[p0.length - 1], near = Math.min(...p0.map(([x, z]) => Math.hypot(x - shp.spring.x, z - shp.spring.z)));
  ok(`the path starts at the water (${H(...p0[0]).toFixed(1)} m), passes ${near.toFixed(1)} m from the spring and ends on the summit`, H(...p0[0]) < 1 && H(...p0[0]) > -0.8 && near < 13 && Math.hypot(end[0] - top.x, end[1] - top.z) < 3);
  let up = 0; const hs = shp.stream.map(([x, z]) => H(x, z)); for (let i = 1; i < hs.length; i++) up = Math.max(up, hs[i] - Math.min(...hs.slice(0, i)));
  ok(`the stream falls from ${hs[0].toFixed(0)} m to the sea (the highest sill on its way ${up.toFixed(1)} m, under 0.7)`, hs[0] > 45 && hs[hs.length - 1] < 1.5 && up < 0.7);
  const cl = res.group.getObjectByName('shearwater-cliffs'), bb = cl && (cl.geometry.computeBoundingBox(), cl.geometry.boundingBox);
  ok(`the sea cliffs have rock faces (${cl ? cl.geometry.attributes.position.count / 3 : 0} triangles, up to ${bb ? bb.max.y.toFixed(0) : 0} m)`, !!cl && bb.max.y > 20);
  ok('built twice, the island is the same', sig(res) === sig((await make('coral', 'coral-shearwater')).res));
}
{ // ---- 2. the Skerries
  const { shp, G, res, P: PK, I } = await make('north', 'north-skerries'), P = shp.plan;
  const shapes = P.islets.filter((q) => !q.stack).map((q) => { const r = []; for (let k = 0; k < 72; k++) { const a = k / 36 * Math.PI; let d = q.rad * 1.5; while (d > 0 && G(q.x + Math.sin(a) * d, q.z + Math.cos(a) * d) < 0) d -= 0.5; r.push(d / q.rad); } return r; });
  let least = 9; for (let i = 0; i < shapes.length; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.sqrt(shapes[i].reduce((s, v, k) => s + (v - shapes[j][k]) ** 2, 0) / 72));
  ok(`no two rocks share an outline (the two most alike differ by ${least.toFixed(2)} of a radius, over 0.05)`, least > 0.05);
  for (const q of P.islets.filter((o) => !o.stack && o.top > 5)) {
    const mean = (sg) => { let s = 0, n = 0; for (let c = -0.3; c <= 0.3; c += 0.05) for (let t = 0.3; t < 1; t += 0.02) { const al = sg * t * q.rad, ac = c * q.rad * q.w, x = q.x - q.gs * al + q.gc * ac, z = q.z - q.gc * al - q.gs * ac; if (G(x, z) < 0.4) continue; s += grad(G, x, z); n++; } return s / Math.max(1, n); };
    const st = mean(-1), le = mean(1); ok(`${q.id}: the ice's side is smooth (mean slope ${st.toFixed(2)}), the lee broken (${le.toFixed(2)}, over 1.3 times it)`, le > 1.3 * st);
  }
  ok(`two rocks or more have a landing (${P.landings.map((q) => q.id).join(', ')})`, P.landings.length >= 2);
  const lineOf = (q) => { const L = q.landing, pts = []; for (let a = L.R + 12; a > 0; a -= 1) { const k = -1.6 * Math.sin(a * 0.12); pts.push([q.x + L.s * a + L.c * k, q.z + L.c * a - L.s * k]); } return pts; };
  for (const q of P.landings) { const pts = lineOf(q);
    const w = along(G, pts, res.obstacles); ok(`${q.id}: from the water (${G(...pts[0]).toFixed(1)} m deep off it) to the back (${G(...pts[pts.length - 1]).toFixed(1)} m), the steepest ground ${w.worst.toFixed(2)}, ${w.hit} things in the way`, G(...pts[0]) < -1.2 && G(...pts[pts.length - 1]) > 5 && w.worst < 0.7 && !w.hit); }
  // the landings stay clear wherever the record stands (the noise the stones are strewn by is read at world places, so a move deals them anew;
  // at each of these six a boulder once lay on a landing)
  let blocked = 0, ways = 0, tri = 0; for (const [dx, dz] of [[0, 2400], [2455, -350], [2422, 1111], [2814, 1700], [1277, -2254], [1891, -2599]]) {
    const J = { ...I, x: I.x + dx, z: I.z + dz }, M = await PK.kinds[I.kind](), sh = M.shape(J), g = (x, z) => sh.height(x, z) ?? PK.seabed(x, z);
    const r = S.runToEnd(M.build(J, { groundAt: g, makeToonMaterial, THREE, rng: mulberry((J.seed || 1) * 7919 + 13), shore: S, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null }));
    for (const q of sh.plan.landings) { ways++; blocked += along(g, lineOf(q), r.obstacles).hit; } }
  ok(`moved to six other places, the rocks' ${ways} landings stay clear (${blocked} things in the way)`, ways >= 12 && !blocked);
  res.group.traverse((o) => { if (o.isMesh && !/thrift|crowberry|lichen|heather/.test(o.name)) tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
  ok(`the near group is ${tri} triangles without its flora (85,000 or less)`, tri <= 85000);
  const pool = res.group.getObjectByName('isle-pool'), m = new THREE.Matrix4(), at = []; for (let i = 0; i < (pool?.count || 0); i++) { pool.getMatrixAt(i, m); at.push([m.elements[12], m.elements[13], m.elements[14]]); }
  ok(`tide pools (${at.length}) between 0.3 and 1.9 m, clear of the seals' ledges`, at.length >= 8 && at.every(([x, y, z]) => y > 0.3 && y < 1.9 && P.ledges.every((l) => Math.hypot(l.x - x, l.z - z) > l.r)));
  const near = res.obstacles.filter((o) => P.ledges.some((l) => Math.hypot(l.x - o.x, l.z - o.z) < l.r - 1)); ok('nothing solid on the seals\' ledges', !near.length, `${near.length}`);
  const bi = await import('../../birds.js'), C = PK.life.colonies.find((c) => c.id === 'puffin-stack'), W = bi.colonyCrowd(C, G); let off = 0, n = 0; for (const l of W.ledges) for (const [a, r] of l.pts) { n++; const s = Math.sin(a), c = Math.cos(a); if (!(G(C.x + s * (r - 1.2), C.z + c * (r - 1.2)) >= l.y - 0.3 && G(C.x + s * (r + 1.2), C.z + c * (r + 1.2)) <= l.y + 0.3)) off++; }
  ok(`the stack's crowd finds the wall on every tier (${n - off} of ${n} places on the face)`, off === 0);
  { const st = P.stack, tops = []; for (const side of [-1, 0, 1]) { let t = -9; for (let l = -0.12; l <= 0.12; l += 0.02) { let m = -9; for (let v = -0.9; v <= 0.9; v += 0.02) { const L = (l + side * 0.38 + 0.1 - 0.15 * v) * st.rad * 0.775, A = v * st.rad * 0.775; m = Math.max(m, G(st.x + st.tilt.x * A + st.tilt.z * L, st.z + st.tilt.z * A - st.tilt.x * L)); } t = side ? Math.max(t, m) : t < 0 ? m : Math.min(t, m); } tops.push(t); }
    ok(`Puffin Stack shows two tops and a notch between them from the sea (${tops.map((v) => v.toFixed(0)).join(', ')} m), its notch above the shelves`, Math.min(tops[0], tops[2]) > tops[1] + 6 && tops[1] > 46);
    const bin = new Uint8Array(72), ang = (p, k) => Math.atan2(p[k] - st.x, p[k + 2] - st.z); res.group.traverse((o) => { if (o.name !== 'north-stack-faces') return; const p = o.geometry.attributes.position.array, ix = o.geometry.index, n = ix ? ix.count : p.length / 3;
      for (let i = 0; i < n; i += 3) { const v = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k) * 3), y = v.map((k) => p[k + 1]); if (Math.max(...y) < 20 || Math.min(...y) > 20 || Math.hypot(p[v[0]] - st.x, p[v[0] + 2] - st.z) > st.rad) continue; const a0 = ang(p, v[0]); for (const k of v) for (let f = 0; f <= 1; f += 0.25) { let d = ang(p, k) - a0; d -= Math.round(d / 2 / Math.PI) * 2 * Math.PI; bin[(Math.floor((a0 + d * f) / 2 / Math.PI * 72) + 144) % 72] = 1; } } });
    const share = bin.reduce((u, v) => u + v, 0) / 72; ok(`rock faces all round the stack at 20 m (${(100 * share).toFixed(0)}% of the way round, over 90)`, share > 0.9); }
  void I; ok('built twice, the rocks are the same', sig(res) === sig((await make('north', 'north-skerries')).res));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
