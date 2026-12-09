// warmup.js: what play attaches to the scene is compiled once, before it is drawn; what is not attached, or already has its
// programs, is left alone (node, no browser).   node --import ./tests/zone/on-index.mjs tests/perf/warmup-node.mjs
import * as THREE from 'three';
import { createWarmup } from '../../warmup.js';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
const P = new WeakMap(), compiled = [];
const renderer = {
  properties: { get: (m) => { if (!P.has(m)) P.set(m, {}); return P.get(m); } },
  compile(o, cam, target) { compiled.push({ o, target }); o.traverse((x) => { if (x.material) for (const m of [].concat(x.material)) P.get(m).currentProgram = 1; }); },
};
const warm = createWarmup({ renderer, scene, camera });
const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());
// a piece built off the scene (children added first), then attached
const island = new THREE.Group(); island.add(mesh(), mesh());
warm.update();
ok('nothing is compiled while a piece is still off the scene', compiled.length === 0, `${compiled.length}`);
scene.add(island); warm.update();
ok('a newly attached piece is compiled once, as one subtree', compiled.length === 1 && compiled[0].o === island, `${compiled.length}`);
ok('it is compiled for the game scene (its lights and fog)', compiled[0].target === scene);
const known = mesh(); renderer.properties.get(known.material).currentProgram = 1; scene.add(known); warm.update();
ok('a piece whose materials already have programs is left alone', compiled.length === 1, `${compiled.length}`);
const late = mesh(); island.add(late); warm.update();
ok('a mesh added later to a piece in the scene is compiled', compiled.length === 2 && compiled[1].o === late);
warm.update();
ok('nothing is compiled twice', compiled.length === 2);
ok('every attached piece was looked at', warm.stats.queued >= 2);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
