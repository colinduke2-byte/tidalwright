// Layout review (Phase 8): the game's whole ground in node, built the way index.html builds it (every island generator,
// the discoveries' carves, the ruins' drowned hill, the landmarks' banks, the seafloor features, the cliff-dive pools).
// import { W, ISLANDS, field } from './world-node.mjs'   W.groundAt(x, z) is the same height the game walks on and sails over.
import * as THREE from 'three';
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.removeEventListener ??= () => {};
globalThis.document ??= { createElement: () => ({ getContext: () => null, style: {}, appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {}, toggle() {} } }), head: { appendChild() {} }, body: { appendChild() {}, prepend() {} } };
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const terrainNS = await import('../../terrain.js');
const { createWorld } = await import('../../world.js');
const { withDiscoveries } = await import('../../discoveries.js');
const { installRuinsGround } = await import('../../ruins.js');
const { withLandmarks } = await import('../../landmarks.js');
const { withSeafloor } = await import('../../seafloor.js');
await import('../../cliffdive.js');
export const { ISLANDS } = await import('../../atlas.js');
const kinds = {};
for (const k of ['home', 'atoll', 'volcano', 'mangrove', 'cliffs', 'cays', 'kelprock', 'whalebone']) kinds[k] = await import(`../../islands/${k}.js`);
installRuinsGround(terrainNS); withLandmarks(); withSeafloor();
{ const { ONE } = await import('../../places.js'); if (ONE) Object.assign(kinds, await (await import('../../oneworld-land.js')).farKinds()); }   // (the far islands stand in the same sea, as in index.html)
const shore = await import('../../shore.js');
export const W = createWorld(new THREE.Scene(), { kinds: withDiscoveries(kinds), shore });
export const kindsMod = kinds;
