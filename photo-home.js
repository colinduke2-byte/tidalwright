// Tidewright: the home sea's landscape places for your camera (split out of photocam.js in Phase 12, task 1.3, so photocam.js can
// be generic). The list is the one photocam.js made before, unchanged: every home island, the surface landmarks, the Lantern Cays
// lighthouse, the home wrecks and the wreck off Driftwood Key, in home metres.
//   homePlaces(world?) -> [{ id, name, x, y, z, r, ground?, under }]   y null: under water, filled from the sea floor by photocam.js
// Home-bound (regions/modules.js): it names the home sea's islands, landmarks, tower and wrecks. photocam.js uses it only at home.
import { ISLANDS } from './atlas.js';
import { LANDMARKS } from './landmarks.js';
import { WRECKS } from './zones.js';
import { TOWER } from './lighthouse.js';

export function homePlaces(world = null) {
  const out = [];
  for (const I of ISLANDS) out.push({ id: 'isle-' + I.id, name: I.name, x: I.x, y: 18, z: I.z, r: I.r * 0.55, ground: I.r * 0.7, under: false });
  for (const L of LANDMARKS) if (L.surface) out.push({ id: 'mark-' + L.id, name: L.name, x: L.x, y: 8, z: L.z, r: L.kind === 'lighthouse' || L.kind === 'stack' ? 26 : 18, under: false });
  if (TOWER) out.push({ id: 'lighthouse', name: 'The Lantern Cays lighthouse', x: TOWER.X, y: TOWER.FLOOR + TOWER.H * 0.55, z: TOWER.Z, r: TOWER.H * 0.6, under: false });
  for (const W of WRECKS) out.push({ id: 'wreck-' + W.id, name: W.name.replace(/^The /, 'The wrecked '), x: W.x, y: null, z: W.z, r: W.r * 0.5, under: true });
  const hw = world && world.wreck;
  if (hw && Number.isFinite(hw.x)) out.push({ id: 'wreck-home', name: 'The wreck off Driftwood Key', x: hw.x, y: Number.isFinite(hw.y) ? hw.y + 2 : null, z: hw.z, r: 8, under: true });
  return out;
}
