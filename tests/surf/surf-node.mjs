// Node checks for the surf on the reef crests (surf.js, Phase 9 workstream C): the crest lines it finds, the budget,
// the break rule (calm, fair, storm, gaps, sets) and the beach-surf numbers the water shader takes.
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/surf/surf-node.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const C = await import('../../corals.js');
const kinds = {}; for (const k of ['home', 'atoll', 'cays']) kinds[k] = await import(`../../islands/${k}.js`);
const shore = await import('../../shore.js');
const { withDiscoveries } = await import('../../discoveries.js');
const { createOcean } = await import('../../ocean.js');
const S = await import('../../surf.js');
let bad = 0; const fail = (m) => { bad++; console.log('FAIL', m); };
const ok = (name, cond, info = '') => { console.log(cond ? 'ok  ' : 'FAIL', name, info); if (!cond) bad++; };

const scene = new THREE.Scene();
const w = createWorld(scene, { kinds: withDiscoveries(kinds), shore });
const ocean = createOcean(scene);
const corals = C.createCoralReefs({ scene, world: w, camera: new THREE.PerspectiveCamera() });
const surf = S.createSurf({ scene, ocean, world: w, corals });
console.log('stats', JSON.stringify(surf.stats), 'lines', surf.lines.map((L) => `${L.id}:${L.pts.length}`).join(' '));

// 1. the lines and the budget
ok('surf finds crest lines', surf.stats.lines >= 2, surf.stats.lines);
ok('draw calls within budget', surf.meshes.length >= 1 && surf.meshes.length <= S.SURF.maxMeshes, surf.meshes.length);
ok('triangles within budget', surf.stats.triangles > 0 && surf.stats.triangles <= S.SURF.maxTris, surf.stats.triangles);
ok('everything under one root in the scene', surf.root.parent === scene && surf.meshes.every((m) => m.parent === surf.root));
let stBad = 0;
for (const L of surf.lines) for (const p of L.pts) if (!(p.depth >= -S.SURF.seabed[1] - 1e-6 && p.depth <= -S.SURF.seabed[0] + 1e-6 && p.k >= 0 && p.k <= 1 && Math.abs(Math.hypot(p.nx, p.nz) - 1) < 0.02)) stBad++;
ok('every station on a shallow crest, with a unit normal and k in 0..1', stBad === 0, stBad);
ok('every line at least four stations', surf.lines.every((L) => L.pts.length >= 4));
const mat = surf.material;
ok('one shared material, transparent, no depth write, fog', mat && surf.meshes.every((m) => m.material === mat) && mat.transparent && !mat.depthWrite && mat.fog);
const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
mat.onBeforeCompile(sh);
ok('material reads the ocean swell uniforms', sh.uniforms.uWaveA === ocean.uniforms.uWaveA && sh.uniforms.uT === ocean.uniforms.uT && sh.uniforms.uWaveN === ocean.uniforms.uWaveN && mat.customProgramCacheKey() === 'tw-surf');
ok('material patch lands in both stages', sh.vertexShader.includes('twSurfCycle(p0') && sh.vertexShader.includes('attribute vec4 aSurf') && sh.fragmentShader.includes('vec4 diffuseColor = vec4(fc,') && !sh.fragmentShader.includes('vec4( diffuse, opacity )'));
// the CPU copy of the timing reads the same along-the-crest distance the ribbon carries, line by line and mesh by mesh
let alongBad = 0;
for (const [l, L] of surf.lines.entries()) {
  const m = surf.meshes.find((mm) => mm.name === 'tw-surf-' + L.island); if (!m) { alongBad++; continue; }
  const P = m.geometry.getAttribute('position'), A = m.geometry.getAttribute('aSurf'), R = S.SURF.rows.length;
  for (const i of [0, L.pts.length >> 1, L.pts.length - 1]) {
    let v = -1; for (let q = 0; q < P.count; q += R) if (Math.abs(P.getX(q) - (L.pts[i].x + L.pts[i].nx * S.SURF.rows[0])) < 1e-3 && Math.abs(P.getZ(q) - (L.pts[i].z + L.pts[i].nz * S.SURF.rows[0])) < 1e-3) { v = q; break; }
    let a = L.along0; for (let r = 1; r <= i; r++) a += Math.hypot(L.pts[r].x - L.pts[r - 1].x, L.pts[r].z - L.pts[r - 1].z);
    if (v < 0 || Math.abs(A.getY(v) - a) > 1e-2) alongBad++;
  }
}
ok('CPU timing copy uses each mesh\'s own along-the-crest distance', alongBad === 0 && surf.lines.length > 1, alongBad);

// 2. the hook into the reef layout's crest (world.reefApi.crestLine), with a gap and a deep stretch
const fakeLine = [];
for (let i = 0; i < 30; i++) fakeLine.push({ x: 100 + i * 2, z: 50, y: i >= 12 && i < 15 ? -12 : -1.4, gap: i >= 4 && i < 7 ? 1 : 0, nx: 0, nz: -1 });
const hooked = S.crestLines({ world: { groundAt: () => -1.4, reefApi: { crestLine: (step) => (step === S.SURF.step ? fakeLine : []) } }, corals: null });
ok('crest hook: deep stretch splits the line in two', hooked.length === 2 && hooked.every((L) => L.id === 'home-reef'), hooked.map((L) => L.pts.length).join(','));
ok('crest hook: a gap station does not break (k 0)', hooked[0]?.pts.slice(4, 7).every((p) => p.k === 0) && hooked[0]?.pts[0].k === 1);
ok('no reefs, no lines, no throw', S.crestLines({}).length === 0 && S.createSurf({}).stats.meshes === 0);

// 3. the break rule: grows with the sea, strongest on the full crest, zero in a gap, moves along the cycle
const i0 = surf.lines.findIndex((L) => L.pts.some((p) => p.k > 0.99));
const st = surf.lines[i0].pts.findIndex((p) => p.k > 0.99);
const peak = (n = 400) => { let m = 0, lo = 1, hi = 0; for (let j = 0; j < n; j++) { const r = surf.strengthAt(i0, st, j * 0.25); m = Math.max(m, r.k); lo = Math.min(lo, r.x); hi = Math.max(hi, r.x); } return { m, span: hi - lo }; };
ocean.setWeather({ wave: 0.3 }); const calm = peak();
ocean.setWeather({ wave: 0.7 }); const quiet = peak();   // the quietest sea weather.js makes (fog in shelter)
ocean.setWeather({ wave: 1 }); const fair = peak();
ocean.setWeather({ wave: 2.6 }); const storm = peak();
ocean.setWeather({ wave: 1 });
console.log('peak strength flat', calm.m.toFixed(3), 'quiet', quiet.m.toFixed(3), 'fair', fair.m.toFixed(3), 'storm', storm.m.toFixed(3));
ok('a flat sea breaks weaker than a fair swell', calm.m < fair.m * 0.8);
ok('the quietest weather still shows a line of surf', quiet.m > 0.25 && quiet.m < fair.m);
ok('a fair swell breaks clearly', fair.m > 0.35);
ok('a storm breaks at least as hard as a fair swell', storm.m >= fair.m - 1e-6);
ocean.setWeather({ wave: 2.6 }); const deepSt = surf.lines.flatMap((L, l) => L.pts.map((p, i) => ({ l, i, p }))).filter((o) => o.p.k > 0.99).sort((a, b) => b.p.depth - a.p.depth)[0];
let stDeep = 0; for (let j = 0; j < 400; j++) stDeep = Math.max(stDeep, surf.strengthAt(deepSt.l, deepSt.i, j * 0.25).k);
ocean.setWeather({ wave: 1 }); let fairDeep = 0; for (let j = 0; j < 400; j++) fairDeep = Math.max(fairDeep, surf.strengthAt(deepSt.l, deepSt.i, j * 0.25).k);
ok('on the deepest crest a storm breaks harder than a fair swell', stDeep > fairDeep + 0.02, `${deepSt.p.depth.toFixed(2)} m: ${fairDeep.toFixed(2)} -> ${stDeep.toFixed(2)}`);
ok('the break runs through the whole cycle', fair.span > 0.9);
const gapLine = surf.lines.findIndex((L) => L.pts.some((p) => p.k === 0));
ok('the reefs have surge channels', gapLine >= 0);
if (gapLine >= 0) { const gi = surf.lines[gapLine].pts.findIndex((p) => p.k === 0); ok('a surge channel never breaks', surf.strengthAt(gapLine, gi, 3).k === 0); }
let lowSet = 1, highSet = 0;
for (let j = 0; j < 800; j++) { const k = surf.strengthAt(i0, st, j * 0.5).k; lowSet = Math.min(lowSet, k); highSet = Math.max(highSet, k); }
ok('sets: some breaks bigger than others', highSet - lowSet > 0.15, `${lowSet.toFixed(2)}..${highSet.toFixed(2)}`);

// 4. the beach surf in the water: the numbers come from the table, and the water shader takes them
const glsl = S.surfWaterGlsl();
for (const d of ['SF_BREAK', 'SF_DB_MIN', 'SF_DB_MAX', 'SF_SHELTER', 'SF_PROBE', 'SF_SLOPE', 'SF_FAR_SLOPE', 'SF_SPACE', 'SF_SET', 'SF_SET_LOW', 'SF_FACE'])
  if (!new RegExp(`#define ${d} `).test(glsl)) fail('surfWaterGlsl lacks ' + d);
ok('defines carry the table values', glsl.includes(`#define SF_BREAK ${S.SURF.water.breakAt.toFixed(4)}`) || glsl.includes(`SF_BREAK ${S.SURF.water.breakAt}`), glsl.split('\n')[0]);
let waterFrag = '';
scene.traverse((o) => { const f = o.material?.fragmentShader; if (f && f.includes('SF_BREAK')) waterFrag = f; });
ok('the water shader carries the beach surf', waterFrag.includes(glsl) && /sfDb/.test(waterFrag));

surf.dispose();
ok('dispose takes the surf out of the scene', !surf.root.parent);
console.log(bad ? `${bad} FAILED` : 'all surf checks pass');
process.exit(bad ? 1 : 0);
