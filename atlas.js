// Tidewright world layout (Phase 3). Owned by the lead. Every module that needs to know where things are reads this.
// World: 16 km x 16 km, x and z in metres from -8000 to 8000, home island at the origin. +z is "south" in older comments
// (the dock side of the home island); the map draws -z at the top.

import { NUM } from './regs.js';   // numbers handed over without garbage

export const WORLD_HALF = 8000;

// Islands. r = rough radius of land plus its shallow shelf (m). kind picks the generator in islands/*.js.
export const ISLANDS = [
  { id: 'home',      name: 'Driftwood Key',  kind: 'home',      x: 0,     z: 0,     r: 170, seed: 1,
    note: 'Starting island: dock, hut, market. Calm reef to the north-east.' },
  { id: 'atoll',     name: 'Palm Ring',      kind: 'atoll',     x: 1900,  z: -1300, r: 420, seed: 2,
    note: 'Ring of sandy islets around a turquoise lagoon with one boat passage; rich reef outside, calm water inside.' },
  { id: 'volcano',   name: 'Emberpeak',      kind: 'volcano',   x: -2700, z: 1500,  r: 520, seed: 3,
    note: 'Tall volcanic cone, black-sand beaches, lava-rock arches, steaming vent, steep drop to deep water.' },
  { id: 'mangrove',  name: 'Tangle Isles',   kind: 'mangrove',  x: 2300,  z: 2500,  r: 380, seed: 4,
    note: 'Low muddy islets laced with mangrove channels a boat can thread; seagrass flats, murky green water.' },
  { id: 'cliffs',    name: 'Gullhaven',      kind: 'cliffs',    x: -1600, z: -3300, r: 650, seed: 5,
    note: 'Largest island: white cliffs, sea stacks, a sheltered harbour bay (future town site), grassy uplands.' },
  { id: 'cays',      name: 'Lantern Cays',   kind: 'cays',      x: 4300,  z: -300,  r: 360, seed: 6,
    note: 'Chain of five tiny sand cays on a long sandbar; shallow, bright, sharks patrol the edge; old lighthouse ruin.' },
  { id: 'kelprock',  name: 'Stillwater Rock',kind: 'kelprock',  x: -4300, z: -1900, r: 200, seed: 7,
    note: 'Bare granite islet with seals and birds, ringed by a cold kelp forest.' },
  { id: 'whalebone', name: 'Whalebone',      kind: 'whalebone', x: 700,   z: 5700,  r: 460, seed: 8,
    note: 'Remote windswept island with a giant whale skeleton on the beach, near the deep trench. Storms are common here.' },
];

// Sea zones. shape: circle {x,z,r} or ellipse {x,z,rx,rz,rot}. Later entries win where they overlap.
// open ocean is the default everywhere not covered; depth (seabed) is set by the world agent from these.
export const ZONES = [
  { id: 'deep-north',  name: 'The trench', kind: 'deep',  x: 600,   z: 6900,  rx: 4200, rz: 1300, rot: 0.08, note: 'The trench: seabed falls past 200 m. Dark blue water, big pelagics.' },
  { id: 'deep-west',   kind: 'deep',  x: -7000, z: 0,     rx: 1400, rz: 6500, rot: 0, note: 'Western deep.' },
  { id: 'kelp',        kind: 'kelp',  x: -4300, z: -1900, r: 950, note: 'Kelp forest, 8 to 25 m deep, cooler green water.' },
  { id: 'wrecks',      kind: 'wreck', x: 3100,  z: -3200, r: 700, note: 'Wreck field: 3 to 5 sunken ships on a sandy plain 12 to 30 m deep.' },
  { id: 'reef-home',   kind: 'reef',  x: 0,     z: 0,     r: 420, note: 'Home reef (reef.js).' },
  { id: 'reef-atoll',  kind: 'reef',  x: 1900,  z: -1300, r: 700, note: 'Outer reef of the atoll.' },
  { id: 'reef-cays',   kind: 'reef',  x: 4300,  z: -300,  rx: 900, rz: 450, rot: 0.3, note: 'Sandbar reef along the cays.' },
  { id: 'flats-mangrove', kind: 'flats', x: 2300, z: 2500, r: 650, note: 'Seagrass flats, 1 to 4 m deep.' },
];

// Wind climate: prevailing direction (radians, direction the wind blows FROM, same convention as ocean.js wind.dir)
// and how stormy each area tends to be (0 calm .. 1 often stormy). weather.js reads these.
export const CLIMATE = {
  prevailingDir: 1.2,
  storminess: [ { x: 700, z: 5700, r: 3500, k: 0.85 }, { x: -6000, z: 0, r: 3000, k: 0.6 }, { x: 0, z: 0, r: 2500, k: 0.15 } ],
  baseStorminess: 0.35,
};

// The trench lies south of Whalebone and the dock (north is -z), so `deep-north` is a misleading id. Saves, charts and the shark
// tables already use it, so it stays as the stored id; the player sees `name`. A newer id is accepted wherever a saved id is read.
export const ZONE_ALIASES = { 'deep-south': 'deep-north' };
export const canonicalZoneId = (id) => ZONE_ALIASES[id] ?? id;

/** Zone kind at a point ('open' if none). Cheap: fine to call per fish or per tile, not per vertex. */
export function zoneAt(x, z) {
  let kind = 'open', id = null;
  for (const Z of ZONES) if (inShape(Z, x, z)) { kind = Z.kind; id = Z.id; }
  return { kind, id };
}
export function inShape(S, x, z) { NUM[0] = x; NUM[1] = z; return inShapeIn(S); }
/** The same with the place in NUM (regs.js), which is left as it was. */
export function inShapeIn(S) {
  const dx = NUM[0] - S.x, dz = NUM[1] - S.z;
  if (S.r != null) return dx * dx + dz * dz <= S.r * S.r;
  const c = Math.cos(S.rot || 0), s = Math.sin(S.rot || 0), u = (dx * c + dz * s) / S.rx, v = (-dx * s + dz * c) / S.rz;
  return u * u + v * v <= 1;
}
export function islandNear(x, z, pad = 0) {
  let best = null, bd = Infinity;
  for (const I of ISLANDS) { const d = Math.hypot(x - I.x, z - I.z) - I.r - pad; if (d < bd) { bd = d; best = I; } }
  return { island: best, dist: bd };
}
