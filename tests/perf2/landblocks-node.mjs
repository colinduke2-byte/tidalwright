// The mirror's cheap land in blocks (landproxy.js inBlocks): Longfjord's grid cut up is the same land, triangle for triangle; far blocks take
// coarser steps over the same points and lose no block.  node --import ./tests/zone/on-index.mjs tests/perf2/landblocks-node.mjs
import * as THREE from 'three';
const { FAR_ISLANDS } = await import('../../oneworld.js'), { createLandProxies } = await import('../../landproxy.js'), { islands } = await import('../../region.js');
let bad = 0; const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${x}`); if (!c) bad++; };
const list = islands(), I = list.find((i) => i.proxyCell) || FAR_ISLANDS.find((i) => i.proxyCell); ok('one island asks for blocks', !!I, I && I.id);
const H = (x, z) => { const u = (x - I.x) / I.r, v = (z - I.z) / I.r; return 500 * (1 - u * u - v * v) * (0.4 + 0.6 * Math.sin(u * 9 + 1) * Math.cos(v * 7)) - 20; };   // ridges, inlets and holes
const world = { field: { meshHeight: H, paint: (x, z, h, n, c) => c.setRGB(h / 500, n, 0.5) } };
const make = () => { const L = createLandProxies({ world, sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight() }); L.prime({ x: I.x, z: I.z }); return L.list.find((E) => E.I.id === I.id).mesh; };
const cell = I.proxyCell, G = make(); ok('it is a group of blocks', !!G && G.userData.blocks?.length > 9, `${G?.userData.blocks?.length}`);
const tris = (g) => { const p = g.attributes.position.array, x = g.index.array, out = []; for (let k = 0; k < x.length; k += 3) out.push([x[k], x[k + 1], x[k + 2]].map((v) => `${p[v * 3]},${p[v * 3 + 1]},${p[v * 3 + 2]}`).join('|')); return out; };
// the old single mesh: every cell of the grid with a corner out of the water, split along the same diagonals
const pos = G.geometry.attributes.position.array, n = pos.length / 3; let nx = 1; while (pos[(nx) * 3 + 2] === pos[2]) nx++; const nz = n / nx, want = [];
const s = (v) => `${pos[v * 3]},${pos[v * 3 + 1]},${pos[v * 3 + 2]}`, h = Array.from({ length: n }, (_, v) => H(pos[v * 3], pos[v * 3 + 2]));
const X0 = pos[0], Z0 = pos[2]; ok('the grid is the island\'s own', Math.abs(pos[3] - X0 - cell) < 0.01, `${nx} x ${nz} points of ${cell} m`);
for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; if (Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) < 0.05) continue; for (const t of (i + j) & 1 ? [[a, c, b], [b, c, d]] : [[a, c, d], [a, d, b]]) want.push(t.map(s).join('|')); }
const near = G.userData.near; near({ x: I.x, z: I.z });
const got = G.userData.blocks.flatMap((B) => tris(B.lods[0])); want.sort(); got.sort();
ok('the blocks together are the whole land, no triangle more or less', got.length === want.length && got.every((t, k) => t === want[k]), `${got.length} of ${want.length}`);
ok('every block lies inside its box', G.userData.blocks.every((B) => { const g = B.lods[0], v = new THREE.Vector3(); for (const k of g.index.array) if (!B.box.containsPoint(v.fromArray(pos, k * 3))) return false; return true; }));
ok('over the island itself every block near is whole', G.userData.blocks.filter((B) => B.box.distanceToPoint(new THREE.Vector3(I.x, 0, I.z)) < 5000).every((B) => B.mesh.geometry === B.lods[0]));
near({ x: I.x + I.r + 20000, z: I.z }); const far = G.userData.blocks.reduce((a, B) => a + B.mesh.geometry.index.count / 3, 0);
ok('from 20 km off it is a fraction, and no block is empty', far < want.length / 8 && G.userData.blocks.every((B) => B.mesh.geometry.index.count > 0), `${far} triangles of ${want.length}`);
const seen = G.userData.blocks.every((B) => B.mesh.layers.mask === G.layers.mask); ok('on the mirror\'s and the far shadow\'s layers only', seen);
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
