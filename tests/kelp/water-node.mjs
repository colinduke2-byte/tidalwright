// The north's underwater look (Phase 13 visual pass; regions/north/region.js look.water, regions/north/kelp.js water, shade and
// look, kelpforest.js section 6 waterIn). Node only:
//   node --import ./tests/zone/on-index.mjs tests/kelp/water-node.mjs
// 1. The numbers: the north's look.water is clear enough to read in daylight (vis 30 to 60 m, under home's 105), keeps some red to
//    10 m (absorb red under home's 0.14 and over green; blue faster than green), and its colour is a valid hex; Kelp Sound's
//    water multiplier and shade are in range; the plants' colours are brown (red over green over blue), so they read brown and gold.
// 2. A region forest's water (kelp.js `water`): dive.js's three water colours and the background are scaled channel by channel by
//    it, in full where zones.js's kelp weight is 1, by half way at 0.5, not at all at 0, above the surface or with no `water`.
// 3. Home: the home kelp package has no `water` or `shade` (home's forest never runs waterIn), and the home package has no look.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const KF = await import('../../kelpforest.js');
const { createWorld } = await import('../../world.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: P } = await import('../../regions/north/region.js');
const { KELP: SPEC } = await import('../../regions/north/kelp.js');

let fails = 0;
const ok = (name, cond, info = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); };
const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };

// ---- 1. the numbers ---------------------------------------------------------------------------------------------------------------
const W = P.look.water, A = W.absorb;
ok('the north\'s water is clear enough to read in daylight (vis 30 to 60 m, home 105)', W.vis >= 30 && W.vis <= 60, `${W.vis} m`);
ok('it keeps some red to 10 m (red absorb under home\'s 0.14, over green) and blue goes faster than green', A[0] < 0.14 && A[0] > A[1] && A[2] > A[1] && A[2] < A[0], A.join(' '));
const t10 = A.map((a) => Math.exp(-10 * a));
ok('at 10 m over a third of the red light is left', t10[0] > 0.33, t10.map((v) => v.toFixed(2)).join(' '));
ok('look.water.colour is a hex colour', /^#[0-9a-f]{6}$/i.test(W.colour), W.colour);
ok('Kelp Sound\'s water multiplier: three numbers above 0 and under 4', Array.isArray(SPEC.water) && SPEC.water.length === 3 && SPEC.water.every((v) => v > 0 && v < 4), String(SPEC.water));
ok('Kelp Sound\'s shade is lighter than home\'s 0.3 (short plants, no canopy overhead)', SPEC.shade >= 0 && SPEC.shade < 0.3, String(SPEC.shade));
const brown = ['stipeLo', 'stipeHi', 'bladeLo', 'bladeHi', 'sugarLo', 'sugarHi', 'sugarEdge'].filter((k) => { const [r, g, b] = rgb(SPEC.look[k]); return !(r > g * 1.6 && g > b * 1.5); });
ok('the plants\' colours are brown (red well over green, green over blue)', brown.length === 0, brown.join() || 'all brown');

// ---- 2. the forest's water ----------------------------------------------------------------------------------------------------------
const kinds = {}; for (const k of ['home', 'kelprock']) kinds[k] = await import(`../../islands/${k}.js`);
const shore = await import('../../shore.js');
const world = createWorld(new THREE.Scene(), { kinds, shore });
const dive = { under: true, update() {} }, zones = { weights: { kelp: 1 } };
const scene = new THREE.Scene(); scene.background = new THREE.Color();
const kelp = KF.createKelpForest({ scene, world, dive, zones });
const far = { x: 1e5, z: 1e5 };   // far from the zone: nothing builds, only the water is set
const base = [[0.3, 0.4, 0.5], [0.2, 0.3, 0.25], [0.05, 0.1, 0.12]];
const run = (spec, kelpW, under) => {
  const RF = kelp.regionForest({ id: 'north', ...spec }, () => -12);
  zones.weights.kelp = kelpW; dive.under = under;
  SHARED.uwFog.vec.forEach((c, i) => c.setRGB(...base[i])); scene.background.setRGB(...base[1]);
  RF.update(1 / 30, 10, far);
  const out = { fog: SHARED.uwFog.vec.map((c) => [c.r, c.g, c.b]), bg: [scene.background.r, scene.background.g, scene.background.b] };
  RF.dispose();
  return out;
};
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
const m = SPEC.water, half = m.map((v) => 1 + (v - 1) * 0.5);
const full = run(SPEC, 1, true);
ok('in the kelp zone the water colours are scaled by kelp.js water', full.fog.every((c, i) => near(c, base[i].map((v, j) => v * m[j]))) && near(full.bg, base[1].map((v, j) => v * m[j])), full.fog[1].map((v) => v.toFixed(3)).join(' '));
const mid = run(SPEC, 0.5, true);
ok('half way where the zone weight is 0.5', mid.fog.every((c, i) => near(c, base[i].map((v, j) => v * half[j]))));
ok('not at all outside the zone', run(SPEC, 0, true).fog.every((c, i) => near(c, base[i])));
ok('not at all above the surface', run(SPEC, 1, false).fog.every((c, i) => near(c, base[i])));
const { water: _w, ...noWater } = SPEC;
ok('not at all for a forest with no water', run(noWater, 1, true).fog.every((c, i) => near(c, base[i])));
ok('not at all for a bad water (a zero or a missing channel)', run({ ...SPEC, water: [0, 1, 1] }, 1, true).fog.every((c, i) => near(c, base[i])) && run({ ...SPEC, water: [1, 1] }, 1, true).fog.every((c, i) => near(c, base[i])));
kelp.dispose();

// ---- 3. home --------------------------------------------------------------------------------------------------------------------------
const HK = HOME.life && HOME.life.kelp;
ok('home has no region kelp water or shade, and no look (dive.js and kelpforest.js keep home\'s numbers)', (!HK || (HK.water === undefined && HK.shade === undefined)) && HOME.look === null);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
