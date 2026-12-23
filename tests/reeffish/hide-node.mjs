// The reef near a diver (reef-life.js REEF_FISH.hide, clean, near).
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/reeffish/hide-node.mjs
//   1. a wrasse cloud shrinks into the coral before a diver who comes on, and comes back out to one who hangs still
//   2. a fish of the head's school comes down to the cleaner shrimps on a big head while a diver watches, and leaves again
//   3. the fish close to the lens take their full shape, one drawing each, never drawn twice, never more than the mesh holds
import * as THREE from 'three';
const { createWorld } = await import('../../world.js'); const { SHARED } = await import('../../shared.js'); const RL = await import('../../reef-life.js');
let bad = 0; const ok = (m, c) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) { bad++; process.exitCode = 1; } };
const scene = new THREE.Scene(), w = createWorld(scene), cam = new THREE.PerspectiveCamera(60, 1.78, 0.1, 400), life = RL.createReefLife({ scene, world: w, camera: cam });
const S = life.systems.swarms, RF = RL.REEF_FISH, arr = S.mesh.instanceMatrix.array, near = scene.getObjectByName('reeflife-swarm-near') ?? life.root.getObjectByName('reeflife-swarm-near');
SHARED.night.value = 0; let T = 0;
const big = S.heads.slice().sort((a, b) => b.r - a.r)[0], cloud = S.groups.find((g) => g.mode === 'cloud' && S.heads[g.h] === big);
const out = () => { let n = 0; for (let i = cloud.i0; i < cloud.i1; i++) if (Math.hypot(arr[i * 16], arr[i * 16 + 1], arr[i * 16 + 2]) > 0.001) n++; return n; };
const step = (p, n, each) => { for (let k = 0; k < n; k++) { T += 1 / 30; const q = typeof p === 'function' ? p(k / 30) : p; cam.position.set(q.x, q.y + 0.2, q.z); cam.lookAt(big.x, big.y, big.z); cam.updateMatrixWorld(); life.update(1 / 30, T, q, 'dive'); each?.(k / 30); } };
const d = big.r + 1.1, still = { x: big.x + d, y: big.y + 0.5, z: big.z }, far = { x: big.x + big.r + 6, y: big.y + 1, z: big.z };
step(far, 300); const before = out();
step((t) => ({ x: far.x + (still.x - far.x) * Math.min(1, t / 3.5), y: far.y + (still.y - far.y) * Math.min(1, t / 3.5), z: far.z }), 105); let least = out(); step(still, 60, () => { least = Math.min(least, out()); });
step(still, 360); const after = out();
console.log(`wrasse out over the biggest head: ${before} before, ${least} as the diver came, ${after} after he hung still for 12 s`);
ok('the cloud shrinks before a diver', least < before * 0.65); ok('and comes back out to a still one', after > before * 0.85);
let came = 0, left = 0, was = false, n = 0, most = 0, twice = 0; const kd = S.mesh.geometry.getAttribute('aKind').array;
step(still, 1800, () => { const c = !!big.client; if (c && !was) came++; if (!c && was) left++; was = c; most = Math.max(most, near.count); let f = 0; for (let i = 0; i < S.count; i++) if (kd[i * 2 + 1] > 50) f++; if (near.count > RF.near.max) n++; if (near.count > f) twice++; });
console.log(`clients at the cleaning station in a minute: ${came} came, ${left} left; near fish at most ${most}`);
ok('fish come to be cleaned and leave again', came >= 2 && left >= 1);
ok('near fish: some, within the mesh, none drawn twice', most > 0 && n === 0 && twice === 0);
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
