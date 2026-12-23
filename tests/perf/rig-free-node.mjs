// A person who goes away leaves nothing on the graphics card: whoever drops a rig frees the mesh that shows (root.traverse,
// geometry.dispose), and the models put by for other distances, the bathing suit's and the bones' texture go with it.
//   node --import ./tests/zone/on-index.mjs tests/perf/rig-free-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { buildCharacter } = await import('../../character.js');
let fails = 0; const ok = (name, cond, more = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}  ${more}`); };

const drop = (rig) => rig.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
const every = (rig) => { const s = new Set(); for (const suit of [false, true]) { rig.setSuit(suit); for (const l of [0, 1, 2]) { rig.setLOD(l); s.add(rig.mesh.geometry); } } rig.setSuit(false); rig.setLOD(0); return [...s]; };
const watch = (list) => { const n = new Map(list.map((g) => [g, 0])); for (const g of list) g.addEventListener('dispose', () => n.set(g, n.get(g) + 1)); return n; };
const bytes = (g) => Object.values(g.attributes).reduce((a, b) => a + b.array.byteLength, 0);

for (const [name, opts, want] of [['a villager', { kit: false }, 3], ['one with a bathing suit', { suit: { outfit: { top: 'none' } } }, 6]]) {
  for (const lod of [0, 2]) {
    const rig = buildCharacter(opts), all = every(rig), n = watch(all); rig.setLOD(lod); rig.mesh.skeleton.computeBoneTexture(); const tex = rig.mesh.skeleton.boneTexture; let t = 0; tex.addEventListener('dispose', () => t++);
    drop(rig);
    ok(`${name}, last seen at level ${lod}: every model is freed, each once`, all.length === want && [...n.values()].every((v) => v === 1), `${all.length} models, ${(all.reduce((a, g) => a + bytes(g), 0) / 1e6).toFixed(1)} MB, freed ${[...n.values()].join(' ')}`);
    ok('  and the texture of the bones', t === 1 && rig.mesh.skeleton.boneTexture === null);
  }
}
{ // another look: the old models go, the new ones stay until the person goes
  const rig = buildCharacter({ kit: false }), old = watch(every(rig)); rig.restyle({ kit: false, palette: 'islander' }); const now = every(rig), n = watch(now);
  ok('a new look frees the old models', [...old.values()].every((v) => v === 1) && now.every((g) => !old.has(g)));
  drop(rig); ok('and its own when the person goes', now.length === 3 && [...n.values()].every((v) => v === 1), [...n.values()].join(' '));
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
