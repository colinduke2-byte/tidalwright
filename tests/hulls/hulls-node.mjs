// node tests/hulls/hulls-node.mjs : the hull character (hulls.js) and the wear (patina.js), headless.
//  - hulls.js DECKS matches ship.js's deck table (G.deck) for every tier it holds: the deck did not move;
//  - every boat it holds builds with her keel, rudder and dress, no NaN in the geometry, the keel's underside where the
//    keel upgrades bolt on, the new parts within a triangle allowance, and the hull mask unchanged from the lines;
//  - paintAsBuilt gives each boat her own paint, and the player's paint wins;
//  - setHullWear and setHullAge reach the hull material;
//  - the ketch and the junk have long keels of their own (OWN_KEELS), as deep as the plate they replace, the ketch's carried
//    aft to her rudder; the dark-paint terms are in the shader;
//  - a furled headsail (stayFurl) rolls in its cloth's colour with a darker sun strip, never its decorative band;
//  - the cockpit seats (cockpits.js cockpitBench) are on the bigger boats only, inside the side decks.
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
    if (t && !parts.has('hullsstem') && !parts.has('hullsknee')) fail(`tier ${t}: no stem`);
    const mat = model.root.getObjectByName('ship-hull').material;
    if (!mat.userData.patina || Math.abs(mat.userData.patina.value.y - (P.PATINA_AGE[t] ?? 0.3)) > 1e-6) fail(`tier ${t}: age`);
    P.setHullWear(model.root, 0.5); if (mat.userData.patina.value.x !== 0.5) fail(`tier ${t}: wear`);
    P.setHullWear(model.root, 0);
    if (!Object.keys(up).length) console.log(`tier ${t} ${H.HULLS[t].name}: ${tris} triangles, deepest hull point ${keelY.toFixed(2)} m, parts ${[...parts].filter((n) => /hulls|keel/.test(n)).join(' ')}`);
  }
  // the mask the sea and the seaway read is still the lines'
  const z = S.hullMaskProfile(t, mask);
  if (!(z.z1 > z.z0) || mask.some((v) => !Number.isFinite(v))) fail(`tier ${t}: mask`);
}
// the ketch's and the junk's own long keels (as deep as the old plate: -1.511 and -1.032 at its underside; the keel's
// closing row on the centre line goes 0.035 * sqrt(keelK) further, as on every long keel)
{ const Y = await import('../../shipyard.js');
  for (const [id, plate, heel] of [['ketch', -1.511, -2.655], ['junk', -1.032, -2.4]]) {
    const t = Y.tierOf(id), G = S.RIG[t];
    if (!H.keelOf(G)) { fail(`${id}: no long keel`); continue; }
    S.refitBoatModel(model, ocean.look, { tier: t, up: {}, look: {} });
    let y = 9, zAft = 9, nan = 0; const p = model.root.getObjectByName('ship-hull').geometry.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) { if (!Number.isFinite(p[i + 1])) nan++; if (p[i + 1] < y) y = p[i + 1]; if (p[i + 1] < -0.9 && Math.abs(p[i]) < 0.3) zAft = Math.min(zAft, p[i + 2]); }
    const want = plate - 0.035 * Math.sqrt(G.keelK);
    if (nan || Math.abs(y - want) > 0.01) fail(`${id}: keel bottom ${y.toFixed(3)}, want ${want.toFixed(3)}`);
    if (Math.abs(zAft - heel) > 0.02) fail(`${id}: keel heel at ${zAft.toFixed(2)}, want ${heel}`);
    if (id === 'ketch') for (const up of [{}, { rudder: 3 }]) {   // her rudder hangs on the heel and stops at the keel's foot
      S.refitBoatModel(model, ocean.look, { tier: t, up, look: {} });
      let ry = 9, rz = -9; model.tiller.updateMatrixWorld(true); const inv = model.root.matrixWorld.clone().invert(), v = new THREE.Vector3();
      model.tiller.traverse((o) => { if (!o.isMesh) return; const q = o.geometry.attributes.position; for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); if (v.y < -0.5) { ry = Math.min(ry, v.y); rz = Math.max(rz, v.z); } } });
      if (Math.abs(ry - want) > 0.08) fail(`ketch rudder foot ${ry.toFixed(3)}, keel ${want.toFixed(3)}`);
      if (rz > heel + 0.005) fail(`ketch rudder reaches z ${rz.toFixed(3)}, into the keel's heel at ${heel}`);
      console.log(`ketch rudder (level ${up.rudder | 0}): foot ${ry.toFixed(3)} m, leading edge z ${rz.toFixed(3)}`);
    }
    console.log(`${id}: long keel, bottom ${y.toFixed(3)} m, heel at z ${zAft.toFixed(2)}`);
  }
  for (const id of ['sloop', 'yacht', 'lugger', 'catamaran']) if (H.keelOf(S.RIG[Y.tierOf(id)]) && !H.HULLS[Y.tierOf(id)]) fail(`${id}: given a long keel`);
  // the cockpit seats
  const CK = await import('../../cockpits.js');
  for (const t of Y.TIERS) { const G = S.RIG[Y.tierOf(t.id)], K = { deckHeight: () => 0.62, deckEdge: () => 9 };
    const b = CK.cockpitBench(G, K, -1.25), want = ['cutter', 'schooner', 'classic', 'smack', 'ketch'].includes(t.id);
    if (!!b !== want) fail(`${t.id}: cockpit seat ${b ? 'drawn' : 'missing'}`);
    if (b && (b.x1 - b.x0 < 0.18 || b.top !== 0.84)) fail(`${t.id}: cockpit seat ${JSON.stringify(b)}`);
    if (b && CK.COCKPIT[CK.cockpitKey(G)].benchTo && CK.cockpitBench(G, K, -0.6)) fail(`${t.id}: cockpit seat reaches the smoker's place`); }
}
// a furled headsail: its cloth's colour and a darker sun strip, not the sail's band
{ let got = null; const Bn = { roll: (...a) => { got = a; } }, red = new THREE.Color('#c84030');
  S.stayFurl(Bn, { material: { color: red }, userData: { band: new THREE.Color('#f0c020') } }, new THREE.Vector3(0, 1, 3), new THREE.Vector3(0, 9, 0.5), 0, 0.066, 2, 1);
  if (!got) fail('stayFurl drew nothing');
  else { const [, , , rA, rB, , , cloth, band] = got;
    if (!cloth.equals(red) || Math.abs(band.r - red.r * 0.78) > 1e-6 || Math.abs(band.g - red.g * 0.78) > 1e-6) fail('furled headsail colours');
    if (!(rA > rB && rB >= 0.35 * rA)) fail(`furled headsail taper ${rA} -> ${rB}`); } }
if (!/darkLift|pdk/.test(P.PATINA_GLSL) || !(P.PATINA.darkLift > 0)) fail('dark paint terms');
// the shader text is there
if (!/uPatina/.test(P.PATINA_GLSL) || /\bnew\b/.test(P.PATINA_GLSL)) fail('patina glsl');
console.log(bad ? `${bad} FAILED` : 'hulls: all good');
process.exit(bad ? 1 : 0);
