// Every number the kelp forest draws with is a real one, no browser:  node --import ./tests/zone/on-index.mjs tests/kelp/finite-node.mjs
// All geometry (plants, floating mats, crabs, otters, sea lions, props, lights) and the instance matrices and colours in use, seen from above and
// from under water, at several places, while time runs. Also: the floating canopy is drawn above and below the surface alike. Exit code 1 on a failure.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const KF = await import('../../kelpforest.js'), { createWorld } = await import('../../world.js'), { createOcean } = await import('../../ocean.js');
let fails = 0; const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };
const kinds = {}; for (const k of ['home', 'kelprock']) kinds[k] = await import(`../../islands/${k}.js`);
const world = createWorld(new THREE.Scene(), { kinds, shore: await import('../../shore.js') }), scene = new THREE.Scene(); scene.background = new THREE.Color();
const ocean = createOcean(scene), dive = { under: false, update() {} }, camera = new THREE.PerspectiveCamera(), player = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), mode: 'helm' };
const kelp = KF.createKelpForest({ scene, world, ocean, camera, player, dive, zones: { weights: { kelp: 1 } } });
const bad = new Set(), kinds2 = new Set(); let looked = 0;
const scan = (where) => kelp.root.traverse((o) => {
  if (!o.geometry) return; kinds2.add(o.name || o.type);
  const real = (a, n) => { looked += n; for (let i = 0; i < n; i++) if (!Number.isFinite(a[i])) return false; return true; };
  for (const [k, a] of Object.entries(o.geometry.attributes)) { const v = a.array || a.data.array; if (!real(v, v.length)) bad.add(`${o.name || o.type} ${k}, ${where}`); }
  if (o.geometry.index) for (const i of o.geometry.index.array) if (i >= o.geometry.attributes.position.count) { bad.add(`${o.name} index, ${where}`); break; }
  o.geometry.computeBoundingSphere(); if (!Number.isFinite(o.geometry.boundingSphere.radius)) bad.add(`${o.name || o.type} radius, ${where}`);
  if (o.isInstancedMesh) { if (!real(o.instanceMatrix.array, o.count * 16)) bad.add(`${o.name} matrix, ${where}`); if (o.instanceColor && !real(o.instanceColor.array, o.count * 3)) bad.add(`${o.name} colour, ${where}`); }
});
const mats = () => kelp.root.children.find((o) => o.name === 'kelp-mat'); let t = 0; const n = {};
for (const [x, z] of [[-3924, -1640], [-3896, -1700], [-3921, -1628], [-3924, -1900]]) for (const under of [false, true, false]) {
  dive.under = under; player.mode = under ? 'dive' : 'helm'; player.position.set(x, under ? -5 : 0, z); camera.position.set(x - 4, under ? -4 : 3, z - 4);
  for (let k = 0; k < 300; k++) { t += 0.1; kelp.update(0.1, t, player.position, player.mode); }   // (half a minute: sea lions come by)
  scan(`${x},${z} ${under ? 'under' : 'above'}`); (n[under] ??= []).push(mats().visible ? mats().count : 0);
}
ok('every number is a real one', !bad.size, [...bad].slice(0, 6).join('; ') || `${kinds2.size} meshes, ${(looked / 1e6).toFixed(1)} million numbers`);
ok('the floating canopy is there from above and from below', n[true].every((c) => c > 100) && n[false].every((c) => c > 100), `below ${n[true]}, above ${n[false]}`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
