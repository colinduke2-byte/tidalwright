// The boat leaves the one sea while a far shore is still being installed: nothing of it is left in sight (regions/near.js rest()).
//   node --import ./tests/zone/on-index.mjs tests/oneworld/near-rest-node.mjs
const { createNear } = await import('../../regions/near.js');
let bad = 0; const ok = (n, c) => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}`); };
const seen = new Set(), names = ['people', 'boats', 'ice'];
const systems = { *installSteps() { for (const n of names) { seen.add(n); yield; } return { hide(h) { for (const n of names) if (h) seen.delete(n); else seen.add(n); }, update() {}, dispose() { seen.clear(); } }; } };
const near = createNear({ world: { disposer: { push() {} } }, far: [{ id: 'coral', load: async () => ({ id: 'coral', systems: async () => systems }) }] });
await near.fetch('coral'); const R = near.get('coral'), { FAR_ISLANDS } = await import('../../oneworld.js'), at = FAR_ISLANDS.find((I) => /^coral-/.test(I.id));
near.placeAt(0, 0); near.update(0.016, at.x, at.z);
ok('half of it stands', R.dist < 3200 && !!R.making && seen.size > 0 && seen.size < 3);
near.rest(); ok('left then: none of it is in sight', seen.size === 0 && !R.shown && !R.making);
near.update(0.016, at.x, at.z); ok('back again: all of it is', seen.size === 3 && R.shown);
console.log(bad ? `FAIL ${bad}` : 'PASS all'); process.exit(bad ? 1 : 0);
