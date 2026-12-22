// A new terrain tile eases from its parent's shape and colour (tile-morph.js, terrain.js openness), checked without a browser.
//   node --import ./tests/zone/on-index.mjs tests/land/tile-morph-node.mjs
// 1. with the ease at 1 a child tile draws exactly its parent's surface (height, normal, colour, far shore) at every vertex and
//    in between; at 0 the shader adds nothing and the vertex buffers are the plain ones;
// 2. when it runs: not on the first load, after prime or a teleport; on a split and on a merge while sailing; never two levels at
//    once; a rebuild and a move of the origin in the middle do no harm; the pool gets every set back;
//    the shadow stand-in (every second vertex) does not move while its tile eases: it is the parent's drawn surface already;
// 3. cost: memory, the time to fill a set, the time to build a tile, the frame's work; the skirts cover the cracks.
// 4. three's real renderer on a GL that records: the pooled buffers survive a tile's disposal and no buffer leaks.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const T = await import('../../terrain.js');
const { TILE_MORPH, morphStats, createTileMorph, SET_BYTES_PER_VERTEX } = await import('../../tile-morph.js');
const { ISLANDS } = await import('../../atlas.js');
const { mockGL } = await import('../perf/mock-gl.mjs');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== '' ? '  (' + info + ')' : '')); if (!cond) fails++; };
const realNow = performance.now.bind(performance); let skew = 0; performance.now = () => realNow() + skew;   // (frames of 1/60 s without waiting)

const V = ISLANDS.find((q) => q.id === 'volcano'), field = T.createField({});
const mat = { onBeforeCompile: null, needsUpdate: false }, sun = new THREE.Vector3(0.45, 0.8, 0.35).normalize();
const TN = 64, TV = 65, NT = TV * TV, NV = NT + TV * 4;
const make = (material = mat) => { const parent = new THREE.Group(), t = T.createTerrainTiles({ field, material, parent }); t.setSun(sun, 90); return t; };
const shown = (t) => t.group.children.filter((m) => m.name === 'tile' && m.visible);
const visit = (t, f) => { const go = (n) => { f(n); if (n.children) n.children.forEach(go); }; t.roots.forEach(go); };
const easingOf = (t) => { let k = 0; visit(t, (n) => { if (n.ease) k++; }); return k; };
const setsOut = () => morphStats.sets - morphStats.free;

// what the shader draws at a vertex (tile-morph.js vertNormal and vert, in numbers)
const E = TILE_MORPH.uniforms.uTmE.value;
function drawn(g, v) {
  const A = g.attributes, e = E[A.aTmC.array[v * 4 + 3]], P = A.position.array, N = A.normal.array, C = A.color.array, S = A.aShore.array, H = A.aTmH.array, n = A.aTmN.array, c = A.aTmC.array, s = A.aTmS.array;
  const sq = (b) => (b / 255) ** 2, m = (own, par) => own + (par - own) * e;
  const nn = [0, 1, 2].map((q) => m(N[v * 3 + q], Math.max(-1, n[v * 4 + q] / 32767))), l = Math.hypot(...nn);
  const k = Math.floor(S[v * 4 + 3] / 4) / 63, f = (S[v * 4 + 3] % 4) / 3;
  return { x: P[v * 3], y: Math.fround(P[v * 3 + 1] + H[v] * e), z: P[v * 3 + 2], n: nn.map((q) => q / l), c: [0, 1, 2].map((q) => m(C[v * 3 + q], sq(c[v * 4 + q]))), s: [0, 1, 2].map((q) => m(sq(S[v * 4 + q]), sq(s[v * 4 + q]))), k: [m(k, s[v * 4 + 3] / 255), m(f, n[v * 4 + 3] / 32767)] };
}
// a tile's surface at a point: found by walking its real index, so it does not lean on the bake's own arithmetic
function surface(g) {
  const idx = g.index.array, cells = Array.from({ length: TN * TN }, () => []);
  for (let t = 0; t < TN * TN * 6; t += 3) { const a = [idx[t], idx[t + 1], idx[t + 2]], i = Math.min(...a.map((v) => v % TV)), j = Math.min(...a.map((v) => (v / TV) | 0)); cells[j * TN + i].push(a); }
  const at = new Map(), D = (v) => { if (!at.has(v)) at.set(v, drawn(g, v)); return at.get(v); };
  return (x, z) => {
    const p0 = D(0), cell = (D(TN).x - p0.x) / TN, i = Math.min(TN - 1, Math.floor((x - p0.x) / cell)), j = Math.min(TN - 1, Math.floor((z - p0.z) / cell));
    for (const tri of cells[j * TN + i]) {
      const [a, b, c] = tri.map(D), d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d, v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const mixv = (k) => a[k].map((q, h) => q * u + b[k][h] * v + c[k][h] * w), n = mixv('n'), l = Math.hypot(...n);
      return { y: a.y * u + b.y * v + c.y * w, n: n.map((q) => q / l), c: mixv('c'), s: mixv('s'), k: mixv('k') };
    }
    throw new Error('no triangle at ' + x + ',' + z);
  };
}
const worst = () => ({ y: 0, n: 0, c: 0, s: 0, k: 0 });
const cmp = (W, a, b) => { W.y = Math.max(W.y, Math.abs(a.y - b.y)); for (const k of ['n', 'c', 's', 'k']) a[k].forEach((q, i) => { W[k] = Math.max(W[k], Math.abs(q - b[k][i])); }); };
const show = (W) => Object.entries(W).map(([k, v]) => k + ' ' + v.toExponential(1)).join(', ');

// ---- first load ----
const tiles = make(), focus = { x: V.x + 1500, y: 12, z: V.z };
tiles.prime(focus, 60000);
ok('first load: nothing eases, every tile points at the shared zeros', easingOf(tiles) === 0 && setsOut() === 0 && !tiles.stats.bakes && shown(tiles).every((m) => m.geometry.attributes.aTmH === shown(tiles)[0].geometry.attributes.aTmH));
ok('the shared zeros: slot 0, ease 0', shown(tiles)[0].geometry.attributes.aTmC.array.every((b) => b === 0) && E[0] === 0);
const step = (t, f, dt = 1 / 60) => { skew += dt * 1000; t.update(f, 40, true); };

// ---- sail towards the island: splits ----
let frames = 0, splits = 0, twoLevels = 0, maxEase = 0, jumpY = 0, firstParent = 0, firstWorst = worst(), midWorst = worst(), endWorst = worst(), crack = 0, crackShare = 0;
const before = new Map();   // node -> open, last frame
let checked = 0, lodN = 0;
const cast = { sets: 0, shown: 0, eased: 0, sink: 0, off: 0, over: -1e9, lost: 0 }, castSeen = new Set();
function watchCast(t) {   // the shape that casts while a tile eases (terrain.js refine)
  visit(t, (n) => {
    if (!n.set || !n.sh || !n.sh.visible) return;
    const g = n.sh.geometry, A = g.attributes, y = n.sh.matrix.elements[13], rest = -0.15 - n.size / TN * 0.12; cast.shown++; if (n.set.e < 0.99 && n.set.e > 0.01) cast.eased++;
    cast.sink = Math.max(cast.sink, Math.abs(y - rest));
    if (castSeen.has(n.set.slot + ',' + n.x + ',' + n.z + ',' + n.size)) return; castSeen.add(n.set.slot + ',' + n.x + ',' + n.z + ',' + n.size); cast.sets++;
    for (const v of g.index.array) cast.off = Math.max(cast.off, Math.abs(A.aTmH.array[v]));
    let down = 0; for (let v = 0; v < NT; v++) down = Math.max(down, -A.aTmH.array[v]); cast.lost = Math.max(cast.lost, down);   // (what the whole stand-in used to be lowered by)
    if (n.set.e > 0.999) { const S = surface(n.full), I = g.index.array, P = A.position.array;   // the first frame: middle of every stand-in triangle against what is drawn there
      for (let q = 0; q < TN * TN / 4 * 6; q += 3) { const m = [0, 1, 2].map((k) => (P[I[q] * 3 + k] + P[I[q + 1] * 3 + k] + P[I[q + 2] * 3 + k]) / 3); cast.over = Math.max(cast.over, m[1] + y - S(m[0], m[2]).y); } }
  });
}
function watch(t, deep = true) {
  visit(t, (n) => {
    const was = before.get(n) ?? 0; before.set(n, n.open);
    if (n.ease && n.open > 0 && n.open < 1) { maxEase = Math.max(maxEase, easingOf(t)); if (n.children.some((c) => c.open > 0 || (c.children && c.children.some((g) => g.mesh && g.mesh.visible)))) twoLevels++; }
    if (deep && was === 0 && n.open > 0 && n.open < 1) {   // the first frame of a split: the picture must be the parent's
      splits++;
      if (n.land && (n.size > 512 ? checked - lodN < 3 : lodN < 9)) {
        checked++; if (n.size <= 512) lodN++;
        const P = surface(n.full);
        for (const c of n.children) {
          const g = c.mesh.geometry; if (!c.mesh.visible) firstParent++;
          for (let v = 0; v < NT; v++) { const d = drawn(g, v); cmp(firstWorst, d, P(d.x, d.z)); }
          const C = surface(g), x0 = c.x - c.size / 2, z0 = c.z - c.size / 2;
          for (let q = 0; q < 400; q++) { const x = x0 + c.size * ((q * 0.618034) % 1), z = z0 + c.size * ((q * 0.754878) % 1); cmp(midWorst, C(x, z), P(x, z)); }
          const drop = g.attributes.position.array[1] - g.attributes.position.array[NT * 3 + 1];
          for (let k = 0; k < TV * 4; k++) { const h = Math.abs(g.attributes.aTmH.array[NT + k]); crack = Math.max(crack, h); crackShare = Math.max(crackShare, h / drop); }
          if (c.set.e < 0.999999) jumpY++;
        }
      }
    }
  });
}
const shoreX = V.x + 250;
for (let x = focus.x; x > shoreX; x -= 1.5) { focus.x = x; step(tiles, focus); frames++; watch(tiles); }
for (let x = shoreX; x > V.x; x -= 0.8) { focus.x = x; step(tiles, focus); watchCast(tiles); }   // (over the land: the tiles near the sun's shadow box split)
ok('the shape that casts stays put while its tile eases', cast.eased > 20 && cast.sink === 0, `${cast.sets} easing casters over ${cast.shown} frames, moved by ${cast.sink} m; it used to sink by up to ${cast.lost.toFixed(1)} m`);
ok('it is the parent\'s surface: every vertex it uses is one of the parent\'s', cast.sets > 3 && cast.off === 0);
ok('and at the first frame it lies just under what is drawn, everywhere (no ground shading itself)', cast.over < -0.2, `${cast.over.toFixed(2)} m at the closest`);
ok('sailing towards Emberpeak tiles split and ease', splits >= 4 && checked >= 3 && lodN > 0, `${splits} splits in ${frames} frames, at most ${maxEase} easing at once, ${checked} looked at closely`);
ok('first frame of a split: the children draw the parent\'s surface at every vertex', firstWorst.y < 2e-3 && firstWorst.n < 1e-3 && firstWorst.c < 6e-3 && firstWorst.s < 6e-3 && firstWorst.k < 0.01 && !firstParent && !jumpY, show(firstWorst));
ok('and in between the vertices (the triangles agree; the normal to a degree at creases, where interpolated normals differ in length)', midWorst.y < 2e-3 && midWorst.n < 0.02 && midWorst.c < 6e-3 && midWorst.k < 0.01, show(midWorst));
ok('one level at a time', twoLevels === 0);
ok('while easing, the skirts cover the gap to a neighbour that does not', crackShare < 1, `up to ${crack.toFixed(2)} m, ${(crackShare * 100).toFixed(0)}% of the skirt`);

// ---- a finished tile is the plain one ----
for (let k = 0; k < 400; k++) step(tiles, focus);
ok('standing still everything settles and every set is back in the pool', easingOf(tiles) === 0 && setsOut() === 0, `${setsOut()} out`);
{
  TILE_MORPH.on = false; const plain = make(); plain.prime(focus, 60000); TILE_MORPH.on = true;
  const byKey = new Map(shown(plain).map((m) => [m.userData.node.x + ',' + m.userData.node.z + ',' + m.userData.node.size, m])); let same = 0, diff = 0;
  for (const m of shown(tiles)) { const n = m.userData.node, p = byKey.get(n.x + ',' + n.z + ',' + n.size); if (!p) { diff++; continue; } let good = true;
    for (const a of ['position', 'normal', 'color', 'aShore']) { const A = m.geometry.attributes[a].array, B = p.geometry.attributes[a].array; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { good = false; break; } }
    for (let v = 0; v < NV && good; v += 7) { const d = drawn(m.geometry, v), A = p.geometry.attributes; if (d.y !== A.position.array[v * 3 + 1] || d.c[0] !== A.color.array[v * 3]) good = false; }
    if (good) same++; else diff++; }
  ok('settled, the same tiles are drawn as without easing, bit for bit', diff === 0 && same === byKey.size, `${same} tiles`);
  ok('with TILE_MORPH.on false: no attributes', !shown(plain)[0].geometry.attributes.aTmH);
  plain.dispose();
}

// ---- sail away: merges ----
{
  let merges = 0, last = worst(), looked = 0; const prev = new Map(); visit(tiles, (n) => prev.set(n, { open: n.open }));
  for (let x = focus.x; x < V.x + 1500; x += 1.5) {
    focus.x = x; step(tiles, focus);
    visit(tiles, (n) => {
      const was = prev.get(n); const now = { open: n.open }; prev.set(n, now);
      if (was && was.open > 0 && was.open < 1 && n.open === 0) { merges++; if (was.open > 0.12) last.y = 99;   // (a frame is a ninth of the ease at most)
        }
      if (n.ease && n.open > 0.9999 && n.open < 1 && looked < 2) { looked++; for (const c of n.children) for (let v = 0; v < NT; v += 5) { const d = drawn(c.mesh.geometry, v); if (Math.abs(d.y - c.full.attributes.position.array[v * 3 + 1]) > 1e-3) last.y = 98; } }
    });
  }
  ok('sailing away tiles merge by easing back, from their own look to the parent\'s', merges >= 3 && last.y === 0 && looked > 0, `${merges} merges`);
  for (let k = 0; k < 400; k++) step(tiles, focus);
  ok('and the sets come back', setsOut() === 0 && easingOf(tiles) === 0);
}

// ---- a teleport ----
{
  const bakes = tiles.stats.bakes; focus.x = V.x + 300; let k = 0;
  do { step(tiles, focus); k++; } while (tiles.stats.queued && k < 4000);
  ok('a teleport: the place builds without easing', tiles.stats.bakes === bakes && easingOf(tiles) === 0, `${k} frames`);
}

// ---- turning round, a rebuild and a move of the origin in the middle ----
{
  const go = (d, want, max = 3000) => { for (let k = 0; k < max; k++) { focus.x += d; const was = new Map(); visit(tiles, (n) => was.set(n, n.open)); step(tiles, focus); let hit = null; visit(tiles, (n) => { if (n.ease && n.open > 0.3 && n.open < 0.7 && was.get(n) < n.open) hit = n; }); if (hit && (!want || want(hit))) return hit; } return null; };
  focus.x = V.x + 1500; do step(tiles, focus); while (tiles.stats.queued); for (let k = 0; k < 30; k++) step(tiles, focus);
  let n = go(-1.5);
  ok('a tile caught half way', !!n, n && `${n.size} m, ${n.open.toFixed(2)}`);
  const back = n.open; let up = n.open, big = 0;
  for (let k = 0; k < 10; k++) { focus.x += 40; const o = n.open; step(tiles, focus); big = Math.max(big, Math.abs(n.open - o)); }
  ok('turned round half way: it eases back from where it is', n.open < back && big < 0.12, `${back.toFixed(2)} to ${n.open.toFixed(2)}`);
  for (let k = 0; k < 400; k++) step(tiles, focus);
  ok('settled', setsOut() === 0);
  n = go(-1.5); const c = n.children[1]; c.stale = true; const old = c.full;
  // (the child is asked for as a stale tile that is drawn)
  let k = 0; while (c.full === old && k++ < 50) step(tiles, focus, 0.002);
  ok('a child rebuilt while it eases shows its new mesh plainly', c.full !== old && c.set === null && c.full.attributes.aTmC.array[3] === 0 && n.children[0].set !== null);
  for (let q = 0; q < 200; q++) step(tiles, focus);
  ok('settled again', setsOut() === 0 && easingOf(tiles) === 0);
  n = go(-1.5); const o0 = n && n.open;
  if (n) { tiles.shift(4096, 0); focus.x -= 4096; step(tiles, focus); }
  ok('the origin moves half way through: it goes on', n && n.open > o0 && n.open < 1 && !!n.ease, n && `${o0.toFixed(2)} to ${n.open.toFixed(2)}`);
  tiles.dispose();
  ok('dispose half way: every set is back', setsOut() === 0, `${morphStats.made} sets ever made`);
}

// ---- cost ----
{
  const M = createTileMorph({ TN, SKIRT_N: TV * 4, edge: () => 0 }), time = (on) => { TILE_MORPH.on = on; const t = make(); const a = realNow(); let k = 0; t.prime({ x: V.x + 300, y: 12, z: V.z }, 60000); const ms = realNow() - a; const s = { ms, built: t.stats.built, tile: t.stats.tileMs, t }; return s; };
  time(false).t.dispose(); time(true).t.dispose(); let a = [], b = []; for (let k = 0; k < 6; k++) { let q = time(false); a.push(q.ms / q.built); q.t.dispose(); q = time(true); b.push(q.ms / q.built); if (k < 5) q.t.dispose(); else {
    const n = q.t.roots.find((r) => r.children && r.children[0].mesh), sets = M.take4(), ts = [];
    for (let i = 0; i < 200; i++) { const t0 = realNow(); M.bake(sets[i & 3], n.full.attributes, n.children[i & 3].full.attributes, i & 1, (i >> 1) & 1); ts.push(realNow() - t0); }
    { const P = n.full, up = P.clone(), a = up.attributes.position.array; for (let v = 0; v < NV; v++) a[v * 3 + 1] -= 0.7; M.bake(sets[0], P.attributes, n.children[0].full.attributes, 0, 0); const l0 = sets[0].lift; M.bake(sets[0], up.attributes, n.children[0].full.attributes, 0, 0);
      ok('ground that changed between the two builds: the stand-in goes under what is drawn by just that much', l0 === 0 && Math.abs(sets[0].lift - 0.7) < 1e-4, `${l0} and ${sets[0].lift.toFixed(3)} m`); }
    sets.forEach(M.give); ts.sort((x, y) => x - y);
    console.log(`filling one child's set: ${ts[100].toFixed(2)} ms (median), ${ts[190].toFixed(2)} ms (95th)`);
    ok('filling a set stays under 1 ms', ts[100] < 1);
    q.t.dispose(); } }
  const lo = (x) => Math.min(...x); console.log(`build, ms a tile: ${lo(a).toFixed(2)} before, ${lo(b).toFixed(2)} after`);
  ok('building a tile costs no more (the build itself is the same; the margin is for a busy machine)', lo(b) < lo(a) * 1.25);
  const own = NV * (36 + 4), set = NV * SET_BYTES_PER_VERTEX;
  console.log(`memory: ${(own / 1024).toFixed(0)} KB a tile as before; a set ${(set / 1024).toFixed(0)} KB, at most ${morphStats.sets} sets and the zeros = ${((morphStats.sets + 1) * set / 1048576).toFixed(1)} MB in all, whatever the number of tiles`);
}

// ---- the shader's pieces and three's buffers ----
{
  TILE_MORPH.on = true;
  const { makeToonMaterial } = await import('../../shared.js');
  const { gl: base, canvas } = mockGL(); const live = new Set(), srcs = []; let bufs = 0; const attribs = ['position', 'normal', 'color', 'aShore', 'aTmH', 'aTmN', 'aTmC', 'aTmS'];
  const gl = new Proxy(base, { get: (t, k) => k === 'createBuffer' ? () => { const b = { b: ++bufs }; live.add(b); return b; } : k === 'deleteBuffer' ? (b) => live.delete(b) : k === 'shaderSource' ? (s, src) => srcs.push(src)
    : k === 'getProgramParameter' ? (p, q) => (q === base.ACTIVE_ATTRIBUTES ? attribs.length : q === base.ACTIVE_UNIFORMS ? 0 : true) : k === 'getActiveAttrib' ? (p, i) => ({ name: attribs[i], type: 0, size: 1 }) : k === 'getAttribLocation' ? (p, n) => attribs.indexOf(n) : t[k] });
  canvas.getContext = () => gl;
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 20000);
  scene.add(new THREE.HemisphereLight(), new THREE.DirectionalLight());
  const t = T.createTerrainTiles({ field, material: makeToonMaterial({ vertexColors: true, key: 'tw-terrain' }), parent: scene }), f = { x: V.x + 1400, y: 12, z: V.z };
  t.prime(f, 60000); camera.position.set(f.x + 300, 500, f.z); camera.lookAt(V.x, 0, V.z); camera.updateMatrixWorld();
  renderer.render(scene, camera); const b0 = live.size;
  let b1 = 0; for (let round = 0; round < 3; round++) { for (let x = 1400; x > 800; x -= 6) { f.x = V.x + x; step(t, f); renderer.render(scene, camera); } for (let x = 800; x < 1400; x += 6) { f.x = V.x + x; step(t, f); renderer.render(scene, camera); } for (let k = 0; k < 500; k++) step(t, f); renderer.render(scene, camera); if (round === 0) b1 = live.size; }
  const b3 = live.size, dis = t.stats.disposed; t.dispose();
  ok('sailing in and out three times: with the tiles gone only the pool\'s buffers and the zeros are left', live.size <= 4 * (morphStats.made + 1) + 2 && dis > 0, `${b0} buffers at first, ${b1} after one trip, ${b3} after three, ${live.size} without tiles, ${morphStats.made} sets of 4`);
  const vs = srcs.find((s) => s.includes('aTmH') && s.includes('gl_Position')), count = (w) => vs.split(w).length - 1;
  ok('the terrain vertex shader holds each piece once', vs && count('attribute float aTmH') === 1 && count('objectNormal += (aTmN') === 1 && count('transformed.y += aTmH') === 1);
  ok('in the right order', vs && vs.indexOf('#include') < 0 && vs.lastIndexOf('vColor') > 0 && vs.indexOf('vec3 objectNormal =') < vs.indexOf('objectNormal += (aTmN') && vs.indexOf('objectNormal += (aTmN') < vs.indexOf('vec3 transformedNormal') && vs.indexOf('vec3 transformed =') < vs.indexOf('transformed.y += aTmH') && vs.indexOf('transformed.y += aTmH') < vs.indexOf('vTwWorld = twWp') && vs.indexOf('vTwShore = ') < vs.indexOf('vTwShore += '));
  if (process.env.TW_DUMP_VS) (await import('fs')).writeFileSync(process.env.TW_DUMP_VS, vs);
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
