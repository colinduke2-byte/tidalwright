// Node test: a fish on a rod in its holder is drawn in and counted once, on every boat, over her stern rail and not through it.
//   node --import ./tests/zone/on-index.mjs tests/fishing/troll-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three'), { RIG } = await import('../../ship.js'), C = await import('../../crew.js'), T = await import('../../trollstrike.js'), P = await import('../../pothaul.js'), { speciesById } = await import('../../sealife.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const bad = [], n = [], sp = speciesById('mahi');
RIG.forEach((G, tier) => {
  const scene = new THREE.Scene(), group = new THREE.Group(); scene.add(group); group.position.set(100, 0.1, -40); group.rotation.y = 1.1; group.updateMatrixWorld(true); C.setDeck(tier ? G.deck : null);
  const boat = { group, deck: tier ? G.deck : null, heading: 1.1 }, s = T.createTrollStrike({ boat }), D = tier ? G.deck : C.SLOOP_DECK; let count = 0, at = 0, t = 0, thru = '';
  if (!s.show(sp, 0.9, tier % 2, tier, () => { count++; at = t; })) { bad.push(tier + ' not shown'); return; }
  if (s.show(sp, 0.9, 0, tier, () => {})) bad.push(tier + ' two at once');
  const q = new THREE.Vector3(), M = new THREE.Matrix4(), rail = P.railAt(G.deck.rail, D.zmin);
  while (s.busy && t < 12) { s.update(1 / 30, t); t += 1 / 30; const m = scene.children.find((o) => o.name === 'troll-fish'); m.getMatrixAt(0, M); q.setFromMatrixPosition(M); group.worldToLocal(q); if (!count && q.z > D.zmin - 0.35 && q.z < D.zmin && q.y < rail.y - 0.02 && !thru) thru = `z ${q.z.toFixed(2)} y ${q.y.toFixed(2)} rail ${rail.y.toFixed(2)}`; }
  if (thru) bad.push(tier + ' through the stern ' + thru); if (count !== 1) bad.push(`${tier} counted ${count}`); if (Math.abs(q.x) > rail.x || q.z < D.zmin - 0.01) bad.push(tier + ' not aboard'); n.push(at);
});
C.setDeck(null);
ok('drawn in, over the stern and counted once on all 16 boats', !bad.length, bad.join(' | ')); ok('it takes about five seconds', n.every((v) => v > 4 && v < 5.5), n[0]?.toFixed(1));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
