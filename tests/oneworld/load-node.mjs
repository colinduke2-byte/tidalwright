// Old saves put back in the one sea through the real region loader, as index.html applyWorld does: node tests/oneworld/load-node.mjs   (no browser)
//   version 3 saves made on each far island and off it: brought to version 4 (one-save.js), the part they are in fetched, entered, and the ground
//   they are judged on answers at once (on foot on land, afloat in the water that was there), under that part's own rules
import './lib.mjs';
import { readFileSync } from 'node:fs';
const { migrateSave } = await import('../../save-migrate.js'), { createGameState } = await import('../../state.js'), { PLACE } = await import('../../places.js'), Isl = (await import('./lib.mjs')).O.FAR_ISLANDS;
const THREE = await import('three'), { W } = await import('../layout/world-node.mjs'), O = await import('../../origin.js'), Rg = await import('../../region.js');
const { createRegionLoader } = await import('../../regions/loader.js'), { createWarmer } = await import('../../prewarm.js');
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${w !== '' ? '  ' + w : ''}`); };
let scene = W._tiles.group; while (scene.parent) scene = scene.parent;
const L = createRegionLoader({ world: W, warmer: createWarmer({ renderer: { info: { programs: [] }, compile() {}, initTexture() {} }, scene, camera: new THREE.PerspectiveCamera() }) });
const fx = (f) => JSON.parse(readFileSync(new URL('../saves/fixtures/history/' + f, import.meta.url), 'utf8')), base = createGameState().g;
const C = await import('../../regions/coral/layout.js'), N = await import('../../regions/north/layout.js');
const back = (S, id) => ({ x: S.x - PLACE[id].x, z: S.z - PLACE[id].z });   // a place of the one sea in the package's old metres
const AT = { coral: { ix: -22, iz: 19 }, north: { ix: 4, iz: -32 } }, save = (region, boat, player = boat) => ({ version: 3, world: { boat: { ...boat, heading: 1, anchor: 1, reef: 0 }, player: { mode: player === boat ? 'helm' : 'walk', ...player }, region, origin: AT[region] } });
const spring = back(C.SITES.spring, 'coral-shearwater'), stack = back(N.SITES.puffinStack, 'north-skerries'), sk = back(N.APPROACHES[0], 'north-skerries'), sw = back(C.APPROACHES[1], 'coral-shearwater');
for (const [name, g, part, dry] of [
  ['the fixture at Brightwater', fx('v3-coral.json'), 'coral', true], ['the fixture at Ravenhithe', fx('v3-north.json'), 'north', true],
  ['at the spring on Shearwater Isle', save('coral', sw, spring), 'coral', true], ['on Puffin Stack', save('north', sk, stack), 'north', true],
  ['at anchor mid-lagoon', save('coral', back({ x: C.SITES.lagoon.x + 300, z: C.SITES.lagoon.z - 200 }, 'coral-ringwater')), 'coral', false], ['over the wreck on the Sill', save('north', back(N.SITES.wreck, 'north-longfjord')), 'north', false],
  ['on the open sea', fx('v3-sea.json'), null, false],
]) {
  const m = migrateSave(g, base), w = m.world, b = w.boat, p = w.player; if (!L.ready('home', b.x, b.z)) await L.prefetch('home', b.x, b.z);
  L.enter(w.region, w.origin.ix * 4096, w.origin.iz * 4096, b.x, b.z); const gb = W.groundAt(b.x, b.z), gp = W.groundAt(p.x, p.z);
  ok(`${name}: the sea she lies in is ready and floats her`, L.ready('home', b.x, b.z) && gb < -2, `${gb.toFixed(1)} m`);
  ok(`${name}: ${dry ? 'on foot on dry land' : 'aboard, over water'}`, dry ? gp > -0.75 && p.mode === 'walk' : gp < -2 && p.mode === 'helm', `${gp.toFixed(1)} m`);
  if (part) ok(`${name}: the rules of the ${part} hold there, in the home sea's own frame`, Rg.REGION.id === part && Rg.worldId() === 'home' && O.ORIGIN.x === 0 && O.ORIGIN.z === 0 && Rg.islands().length > 8, `${Rg.REGION.id}, ${Rg.islands().length} islands`);
}
L.enter('home', 0, 0, 0, 200); ok('and a save at the Key after that has the home rules', Rg.isHome() && O.ORIGIN.x === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
