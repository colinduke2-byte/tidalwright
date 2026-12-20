// Phase 14 (I-06): the far landmarks of the low islands (farmarks.js). Node only, about 10 s.
//   node --import ./tests/zone/on-index.mjs tests/isle/farmarks-node.mjs
// 1. The landmark air: the toon haze line it replaces is in the shader; it is the ground's own haze within 1.1 km and past 7 km;
//    at 2.5 km a crown shows as the ground does at 1.3 km (it is spared only the melt into the sea mist); never clearer in fog.
// 2. Each low island's far version (Driftwood Key, Palm Ring, the Tangle Isles, Lantern Cays, Gullhaven, the Skerries, Ringwater)
//    carries its landmarks: crowns or stacks in the landmark air, a band, surf on the reef (not in the mangroves), birds over
//    Gullhaven's stack and the Skerries, the Lantern Cays light; at most one draw call more (two at the Key, which had none),
//    and a small triangle cost; all of it within reach of the island, nothing tall, nothing bright-coloured.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const W = await import('../layout/world-node.mjs');
const shore = await import('../../shore.js');
const FM = await import('../../farmarks.js');
const { HAZE_LINE, MARK, markHaze, markMaterial, markSoftMaterial, warmMarks } = FM;
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); if (!cond) fails++; };

// ---- 1. the landmark air -------------------------------------------------------------------------------------------------------
{
  const run = (mat) => { const sh = { vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader, uniforms: {} }; mat.onBeforeCompile(sh, null); return sh; };
  const plain = run(shore.mats().solid);
  ok('the toon haze line farmarks.js replaces is in shared.js\'s fog block', plain.fragmentShader.includes(HAZE_LINE));
  const a = run(markMaterial()), b = run(markSoftMaterial());
  ok('the landmark material carries the landmark air', a.fragmentShader.includes('farmarks.js: the landmark air') && !a.fragmentShader.includes('gl_FragColor.a *='));
  ok('the soft one too, fading close in, with the birds\' wheel in the vertex shader', b.fragmentShader.includes('farmarks.js: the landmark air') && b.fragmentShader.includes('gl_FragColor.a *=') && b.vertexShader.includes('attribute vec4 aBird'));
  ok('the soft one is drawn see-through, without depth (after the sea)', markSoftMaterial().transparent && !markSoftMaterial().depthWrite);
  ok('their programs have keys of their own', markMaterial().customProgramCacheKey() !== shore.mats().solid.customProgramCacheKey() && markSoftMaterial().customProgramCacheKey() !== markMaterial().customProgramCacheKey());
  const w = warmMarks(); ok('warmMarks: a stand-in for each program', w.length === 2 && w[1].geometry.attributes.aBird && w[1].geometry.attributes.color.itemSize === 4);
  // the ground's haze from horizon.js (its JS twin of the shader): on a clear day the distance haze is 0.88 from 805 m (sky.js DAY
  // fogNear 90 and fogRange 700, the camera 15 m off its focus); past that the sea-foot melt (farHaze, the sea there already lost
  // in the haze) takes over low down. A 12 m palm crown seen from a 4 m eye.
  const { farHaze } = await import('../../horizon.js');
  const day = [1, 150, 0.88], fog = [3.2, 70, 0.985];
  const ground = (d, y = 12, P = day) => Math.max(d < 805 ? 0.5 : P[2], farHaze(d, y, 4, d < 805 ? 0 : 1));
  ok('within 1.1 km a landmark takes the ground\'s own haze', [300, 800, 1000, 1100].every((d) => Math.abs(markHaze(ground(d), d, day) - ground(d)) < 1e-9));
  const g25 = ground(2900), at25 = markHaze(g25, 2900, day), g12 = ground(1300);
  ok('2.5 km off a low island a palm crown shows as the ground shows from 1.3 km, no clearer', Math.abs(at25 - g12) < 0.005 && g25 > 0.96, `haze ${at25.toFixed(3)}, the ground ${g25.toFixed(3)} there, ${g12.toFixed(3)} at 1.3 km`);
  ok('past 7 km it is the ground\'s haze again', Math.abs(markHaze(ground(7200), 7200, day) - ground(7200)) < 1e-9);
  let mono = true, last = 0; for (let d = 300; d <= 7500; d += 50) for (const y of [2, 12, 40]) { const t = markHaze(ground(d, y), d, day); if (y === 12) { if (t < last - 1e-3) mono = false; last = t; } if (t > ground(d, y) + 1e-9) mono = false; }
  ok('it only thickens with distance (within 0.001, at the end of the ramp), and is never hazier than the ground', mono);
  const f = markHaze(0.985, 2900, fog);
  ok('in fog it is no clearer than the most the fog lets anything be', f >= 0.985 - 1e-9, f.toFixed(3));
}

// ---- 2. each island's far version ----------------------------------------------------------------------------------------------
const CAYS = W.kindsMod.cays;
const jobs = [];
const ctx0 = { groundAt: W.W.groundAt };
for (const id of ['atoll', 'mangrove', 'cays', 'cliffs']) { const I = W.ISLANDS.find((i) => i.id === id); jobs.push({ id, I, mod: W.kindsMod[I.kind], ctx: ctx0 }); }
{ const I = W.ISLANDS.find((i) => i.kind === 'home'); jobs.push({ id: 'home', I, mod: W.kindsMod.home, ctx: { ...ctx0, palms: W.W.palms } }); }
for (const [reg, kind] of [['north', 'skerries'], ['coral', 'ringatoll']]) {
  const pkg = (await import(`../../regions/${reg}/region.js`)).default, I = pkg.atlas.islands.find((i) => i.kind === kind);
  jobs.push({ id: kind, I, mod: await import(`../../regions/${reg}/islands/${kind}.js`), ctx: ctx0 });
}
// what each island must show (by its id): crowns (the meshes in the landmark air), surf, birds, tower
const WANT = {
  home: { air: ['far-props'], surf: true }, atoll: { air: ['far-fur', 'far-props'], surf: true }, mangrove: { air: ['far-fur'], surf: false },
  cays: { air: ['far-props'], surf: true, tower: true }, cliffs: { air: ['far-fur', 'far-stacks'], surf: true, birds: true },
  skerries: { air: ['far-stack'], surf: true, birds: true }, ringatoll: { air: ['far-fur'], surf: true },
};
const calls0 = { atoll: 3, mangrove: 1, cays: 4, cliffs: 5, home: 0, skerries: 2, ringatoll: 6 };   // the far versions before I-06 (wip/p14-int 47ead5e)
const hsl = {};
for (const J of jobs) {
  const wt = WANT[J.id], runs = J.id === 'cays' ? [false, true] : [null];
  for (const tower of runs) {
    if (tower !== null) CAYS.hooks.tower = tower;
    const tag = J.id + (tower === null ? '' : tower ? ' (with lighthouse.js)' : ' (alone)');
    const g0 = J.mod.buildFar(J.I, J.ctx), g = g0 && (g0.group || g0);
    ok(`${tag}: builds a far version`, !!g);
    if (!g) continue;
    const st = shore.stats(g), meshes = []; g.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const marks = meshes.find((m) => m.name.startsWith('farmarks-')), air = meshes.filter((m) => m.material === markMaterial()).map((m) => m.name);
    ok(`${tag}: one soft landmark mesh, drawn after the sea`, meshes.filter((m) => m.name.startsWith('farmarks-')).length === 1 && marks.renderOrder > 1 && marks.material === markSoftMaterial());
    ok(`${tag}: ${wt.air.join(' and ')} in the landmark air`, wt.air.every((n) => air.includes(n)), air.join(', '));
    const u = marks.userData.marks;
    ok(`${tag}: a pale band along the shore`, u.band >= 6, `${u.band} band steps`);
    ok(`${tag}: ${wt.surf ? 'surf on the reef' : 'no surf (sheltered water)'}`, wt.surf ? u.surf >= 4 : u.surf === 0, `${u.surf} surf steps`);
    ok(`${tag}: ${wt.birds ? 'birds over the colony' : 'no birds'}`, wt.birds ? u.birds >= 100 : u.birds === 0, `${u.birds} birds`);
    const extra = J.id === 'home' ? 2 : 1;   // the Key had no far version: its palms and the soft mesh
    ok(`${tag}: the landmarks cost at most ${extra} draw call${extra > 1 ? 's' : ''} more and under 5000 triangles of their own`, st.calls - calls0[J.id] <= extra && shore.stats(marks).tris < 5000, `${calls0[J.id]} -> ${st.calls} calls, marks ${shore.stats(marks).tris} tris, far ${st.tris}`);
    if (J.id === 'cays') {
      const t = meshes.find((m) => m.name === (tower ? 'far-tower' : 'far-lighthouse'));
      ok(`${tag}: the light stands in the landmark air${tower ? ', a little wider than lighthouse.js\'s far tower' : ''}`, !!t && t.material === markMaterial());
      if (tower && t) {
        const LH = await import('../../lighthouse.js'), T = LH.TOWER; t.geometry.computeBoundingBox(); const bb = t.geometry.boundingBox;
        ok(`${tag}: it stands where lighthouse.js's tower stands, as tall`, Math.abs((bb.min.x + bb.max.x) / 2 - T.X) < 0.3 && Math.abs((bb.min.z + bb.max.z) / 2 - T.Z) < 0.3 && bb.max.y > T.TOP + T.LANT_H && bb.max.y < T.TOP + T.LANT_H + 2.5 && (bb.max.x - bb.min.x) / 2 >= T.RO0 * 1.02,
          `top ${bb.max.y.toFixed(1)} (lantern top ${(T.TOP + T.LANT_H).toFixed(1)}), half width ${((bb.max.x - bb.min.x) / 2).toFixed(2)} >= ${T.RO0}`);
      }
    }
    // within reach, nothing tall, nothing bright-coloured; every number finite
    const p = marks.geometry.attributes.position.array, c = marks.geometry.attributes.color.array, bd = marks.geometry.attributes.aBird.array;
    let fin = true, far = 0, top = -1e9, sat = 0, col = new THREE.Color(), hs = {};
    for (let i = 0; i < p.length / 3; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; if (![x, y, z].every(Number.isFinite)) fin = false;
      far = Math.max(far, Math.hypot(x - J.I.x, z - J.I.z) + bd[i * 4]); top = Math.max(top, y + 4);
      col.setRGB(c[i * 4], c[i * 4 + 1], c[i * 4 + 2]); col.getHSL(hs); if (c[i * 4 + 3] > 0.05) sat = Math.max(sat, hs.s * Math.min(hs.l, 1 - hs.l) * 2);
    }
    ok(`${tag}: every vertex finite, all within ${(J.I.r * 1.6).toFixed(0)} m of the island's centre`, fin && far < J.I.r * 1.6, `${far.toFixed(0)} m`);
    const tallest = J.id === 'cliffs' || J.id === 'skerries' ? 220 : 12;
    ok(`${tag}: nothing in it stands over ${tallest} m (no pins, no beacons)`, top < tallest, `${top.toFixed(0)} m`);
    ok(`${tag}: its colours are pale or dark, none bright (chroma under 0.25)`, sat < 0.25, sat.toFixed(2));
    hsl[tag] = st;
    shore.disposeTree(g);
  }
}
CAYS.hooks.tower = false;
console.log(Object.entries(hsl).map(([k, s]) => `${k}: ${s.calls} calls, ${s.tris} tris`).join('\n'));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
