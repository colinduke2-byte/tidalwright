// Gullhaven's near build in steps the frame ledger can share: no single step of town.js buildGen over about 30 ms.
//   node --import ./tests/zone/on-index.mjs tests/region/town-steps.mjs      Node only, about 20 s. Prints PASS / FAIL lines.
// The town is built from nothing three times on the game's own ground (as on arrival), one town.update per frame with the
// ledger's begin() between; town.stats.steps keeps the longest time of each named step. A step's cost is the least of its
// three longest times (another process can stall any one run); each must be at most 30 ms. The split must not change what is
// built: the triangle and vertex counts are pinned (189613 and 458016 since one walks into the market, the shed, the office and the museum: the hall's counters and steps, the office's extra step; 189357 and 457224 since barrels have real hoops and fish boxes are trays of ice and fish (town-kit.js); 189083 and 456384 since the flowers have petals, the fish stall has a catch on ice and the barrow has real produce (town-kit.js, town-yards.js); 175477 and 416541 since the flat panes of the four fronts gave way to rooms with their own meshes (town-fronts.js); 175704 since the rooms have their own library of goods (room-kit.js); 175705 since the moored boats and those drawn up ashore have meshes of their own (moorings.js, npcboats.js); before that 181162 triangles since the lamps throw a smaller, softer pool, 433626 vertices in the near mesh since the trees' and hedges' leaves
// have a mesh of their own (town-leaves.js), the quay is laid in setts and the yards have hedges; 175121 and 497817 before that; the pin before that, 93788 and 267738, was already stale: the ground had changed under it).
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;
const { createTown } = await import('../../town.js');
const { frameBudget } = await import('../../lod.js');
const { buildCharacter } = await import('../../character.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => 11, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
const player = { mode: 'walk', position: new THREE.Vector3() };
const make = () => createTown({ scene: new THREE.Scene(), world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera: new THREE.PerspectiveCamera(), cam: null, net: null, get: () => null });
const q = make().computeLayout().spots.quayRoot; player.position.set(q.x, 0, q.z);   // on the quay
for (let i = 0; i < 3; i++) buildCharacter({});   // (as in the game, where the player's own rig is long built when the town comes: the first ones made are three times as slow)
const least = {};
let parts = null, frames = 0;
for (let run = 0; run < 3; run++) {
  const T = make(); let n = 0;
  while (!T.built && n < 3000) { frameBudget.begin(6); T.update(1 / 60); n++; }
  ok(T.built, `run ${run + 1}: the town is built from nothing`, `${n} updates`);
  for (const [k, v] of Object.entries(T.stats.steps)) least[k] = Math.min(least[k] ?? Infinity, v);
  parts = T.parts; frames = n;
}
const top = Object.entries(least).sort((a, b) => b[1] - a[1]);
ok(['street:quay', 'mesh:solid', 'folk:finish', 'done'].every((k) => k in least), 'the build has its split steps (street:quay, mesh:solid, folk:finish) and finishes', top.length);
ok(top[0][1] <= 30, 'no build step over 30 ms (least of three runs)', top.slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
ok(parts.tris === 189613 && parts.mesh.geometry.attributes.position.count === 458016, 'the same town as pinned',
  { tris: parts.tris, verts: parts.mesh.geometry.attributes.position.count });
console.log(`${fails ? 'FAIL' : 'ALL PASS'} (${frames} updates in the last run)`);
process.exit(fails ? 1 : 0);
