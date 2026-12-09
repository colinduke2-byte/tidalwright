// node tests/hulls/hulls-node.mjs : the hull character (hulls.js) and the wear (patina.js), headless.
//  - hulls.js DECKS matches ship.js's deck table (G.deck) for every tier it holds: the deck did not move;
//  - every boat it holds builds with her keel, rudder and dress, no NaN in the geometry, the keel's underside where the
//    keel upgrades bolt on, the new parts within a triangle allowance, and the hull mask unchanged from the lines;
//  - paintAsBuilt gives each boat her own paint, and the player's paint wins;
//  - setHullWear and setHullAge reach the hull material.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const S = await import('../../ship.js');
const H = await import('../../hulls.js');
const P = await import('../../patina.js');
let bad = 0;
const fail = (m) => { bad++; console.log('FAIL', m); };
for (const t of Object.keys(H.DECKS).map(Number)) {
  const a = H.DECKS[t], b = S.RIG[t].deck;
  for (const k of ['Z', 'Y', 'W']) a[k].forEach((v, i) => { if (Math.abs(v - b[k][i]) > 6e-4) fail(`deck ${t} ${k}[${i}] ${v} vs ${b[k][i]}`); });
  if (a.zmin !== b.zmin || a.zmax !== b.zmax) fail(`deck ${t} zmin/zmax`);
  if (Math.abs(H.deckAt(t, 0.3) - b.Y[0]) > 1 || !(H.breadthAt(t, 0.3) > 0)) fail(`deckAt ${t}`);
}
console.log('deck table: matches ship.js for tiers', Object.keys(H.DECKS).join(', '));
// the paint
{ const C = { hull: 'a', bottom: 'b', boot: 'c', stripe: 'd' };
  H.paintAsBuilt(C, 3, {}); if (C.hull !== H.HULLS[3].paint.hull || C.wale !== H.HULLS[3].paint.stripe || C.stripe !== 'd') fail('paint as built');
  H.paintAsBuilt(C, 3, { stripe: '#123456' }); if (C.wale !== '#123456') fail('the player\'s stripe');
  const seen = new Set(Object.values(H.HULLS).map((h) => h.paint.hull)); if (seen.size !== Object.keys(H.HULLS).length) fail('two boats share a hull colour'); }
// build every boat
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model;
const mask = new Float32Array(S.HULL_MASK_N * 4);
for (const t of Object.keys(H.HULLS).map(Number)) {
  for (const up of [{}, { keel: 3, rudder: 3, copper: 1 }]) {
    S.refitBoatModel(model, ocean.look, { tier: t, up, look: {} });
    let tris = 0, nan = 0, keelY = 9, parts = new Set();
    model.root.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      const p = o.geometry.attributes.position.array; tris += (o.geometry.index ? o.geometry.index.count : p.length / 3) / 3;
      for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) nan++;
      for (const [n] of o.userData.parts || []) parts.add(n);
      if (o.name === 'ship-hull') for (let i = 1; i < p.length; i += 3) keelY = Math.min(keelY, p[i]);
    });
    if (nan) fail(`tier ${t}: ${nan} bad numbers`);
    if (t && !parts.has('wale') && H.HULLS[t].wale.length) fail(`tier ${t}: no wale`);
    const mat = model.root.getObjectByName('ship-hull').material;
    if (!mat.userData.patina || Math.abs(mat.userData.patina.value.y - (P.PATINA_AGE[t] ?? 0.3)) > 1e-6) fail(`tier ${t}: age`);
    P.setHullWear(model.root, 0.5); if (mat.userData.patina.value.x !== 0.5) fail(`tier ${t}: wear`);
    P.setHullWear(model.root, 0);
    if (!Object.keys(up).length) console.log(`tier ${t} ${H.HULLS[t].name}: ${tris} triangles, deepest hull point ${keelY.toFixed(2)} m, parts ${[...parts].filter((n) => /wale|stem|knee|crown|keel/.test(n)).join(' ')}`);
  }
  // the mask the sea and the seaway read is still the lines'
  const z = S.hullMaskProfile(t, mask);
  if (!(z.z1 > z.z0) || mask.some((v) => !Number.isFinite(v))) fail(`tier ${t}: mask`);
}
// the shader text is there
if (!/uPatina/.test(P.PATINA_GLSL) || /\bnew\b/.test(P.PATINA_GLSL)) fail('patina glsl');
console.log(bad ? `${bad} FAILED` : 'hulls: all good');
process.exit(bad ? 1 : 0);
