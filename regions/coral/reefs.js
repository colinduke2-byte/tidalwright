// Tidewright: the far coral chain's reef dressing plan (Phase 12, task 2.1; docs/PHASE12.md section 4). Data and small pure
// functions only: no three.js and no home-bound module (regions/modules.js). corals.js builds from it (createRegionReef) when the
// zones.js outer-reef hook asks for one of the chain's reef zones (zones.js -> reef-life.js -> reef.js buildReefFor -> corals.js
// regionReefFor), and only in this region: at home nothing reads this file.
//
// The plan cuts each reef zone into cells about 40 m along the reef, each in one band (what grows there, how deep, which rock):
//   coral-longreef        the Long Reef: the crest (awash), the spur-and-groove front to 26 m, the back reef and its thickets
//   coral-wall            the Blue Edge: the terrace at 28 to 40 m, the edge (the drop to about 130 m: outcrops, overhangs and
//                         giant sea fans) and the deep face below it (rock and colour only)
//   coral-ringwater-reef  Ringwater: the ring's outer face (on the windward side it is a wall as well), its lagoon side, the
//                         lagoon floor's coral heads (an 80 m grid; empty sand builds nothing), the Gate and Manta Rock
// and names a few dive sites (`sites`) where reef life lives (reef-life.js builds it for a site once its cells are built).
//
// Bearings and frames as in layout.js: x = sin, z = cos; a cell has (tx, tz) along the reef and (nx, nz) toward the open water
// (out of the face); w is its length along, l its depth across, both in metres.
import { ISLANDS, ZONES as ATLAS_ZONES, LONG_REEF, crestX, WRECKS, SITES } from './layout.js';
import { ringPlan, GATE } from './islands/plan.js';
import { angDiff, mulberry } from '../../islands/common.js';

export const REGION = 'coral';

// ---- what grows where --------------------------------------------------------------------------------------------------------
// Indo-Pacific zonation by depth (m): weights per corals.js kit kind, blended between neighbouring stages. The kit is the home
// sea's (corals.js CORAL_KINDS); the Caribbean-only kinds (elkhorn, pillar, the azure vase, rope sponges) do not grow here, and
// the kit's plates stand in for the table corals, its star corals for the massive Porites heads.
export const ZONATION = [
  [0, { plate: 3.2, star: 2.4, finger: 2.2, brain: 1.4, fire: 1.4, staghorn: 1.0, encrust: 1.0, coralline: 1.8, zoanthid: 1.2, anemone: 0.08 }],
  [5, { plate: 3.0, staghorn: 2.6, star: 2.0, brain: 1.6, finger: 1.2, lettuce: 1.2, whip: 0.5, fan: 0.4, encrust: 0.8, anemone: 0.12, carpet: 0.05 }],
  [14, { plate: 2.4, staghorn: 1.4, star: 1.8, lettuce: 1.0, fan: 1.6, whip: 1.4, barrel: 0.8, tube: 0.8, encrust: 1.0, anemone: 0.05 }],
  [30, { fan: 2.6, whip: 1.8, plate: 1.8, barrel: 1.4, black: 1.0, tube: 1.0, encrust: 1.2, star: 0.6 }],
  [55, { fan: 3.0, black: 2.6, whip: 1.8, plate: 0.9, tube: 0.8, encrust: 1.6, cup: 0.6, barrel: 0.5 }],
];
/** The kinds the chain grows (the near build warms only these). */
export const KINDS = ['plate', 'star', 'finger', 'brain', 'fire', 'staghorn', 'encrust', 'coralline', 'zoanthid', 'anemone', 'carpet',
  'lettuce', 'whip', 'fan', 'barrel', 'tube', 'black', 'cup', 'grass', 'pen', 'rubble'];
/** Kinds drawn in one variant only here (small or flat ones): fewer pools, fewer draw calls. */
export const ONE_VARIANT = ['encrust', 'coralline', 'zoanthid', 'carpet', 'cup', 'grass', 'pen', 'rubble', 'anemone', 'finger', 'tube'];

// The clearest water in the game shows the colour: brighter and bluer than the home sea's earth tones (corals.js PAL), still mostly
// soft, with the accents of the Indo-Pacific (red and orange fans, yellow whips, blue-tipped branches, purple and pink crusts).
export const PALETTE = {   // (few blues: the water lends its own, and a blue coral on a deep wall is lost in it)
  plate: ['#84a678', '#c8a26a', '#b89c62', '#7ea678', '#c4907a', '#b07aa6'],
  star: ['#c2a066', '#a484b8', '#98a86a', '#c07c86', '#cf9a80'],
  finger: ['#c2b08c', '#b4a6b8', '#a8b49a'],
  brain: ['#98a85c', '#b09450', '#78a886', '#bc8a5a'],
  fire: ['#d0b456', '#c4aa5c'],
  staghorn: ['#a8b6c0', '#b8a88a', '#9cb4a8', '#c4b49a'],
  encrust: ['#b27a9a', '#9a7ab4', '#c48a7a', '#c09a6a', '#b4906c'],
  coralline: ['#c890a6', '#bc86a0', '#d09cb0'],
  zoanthid: ['#a8b468', '#8cb48a', '#b4a46a'],
  anemone: ['#d8a0a8', '#e0b49c', '#c4a8c8'],
  carpet: ['#88b096', '#a0a878'],
  lettuce: ['#9c9a6a', '#8aa08a', '#a68c74'],
  whip: ['#d4b040', '#c8743c', '#b84a4a', '#d6c060'],
  fan: ['#c4503c', '#d07a38', '#b84660', '#d8a040', '#9c5a8a'],
  barrel: ['#8c5c4a', '#7c6a52', '#946a5a'],
  tube: ['#a06ab0', '#c08040', '#b0a040'],
  black: ['#e8e4c8', '#d8e0b8', '#e4d6b0'],
  cup: ['#e08a2c', '#d6782e', '#3c5a3a'],
  grass: ['#ffffff', '#eaffd8'],
  pen: ['#d0b07a', '#c4a080'],
  rubble: ['#e4dcc6', '#d8ceb4', '#cfc5ac'],
};
export const ROCK = {   // reef rock: grey limestone furred pink and lilac with coralline algae; darker deep down
  shallow: ['#a89c8c', '#b0a48e', '#9e968a'],
  wall: ['#b09a98', '#b8a09c', '#a8988e', '#bca48c'],
  deep: ['#98847e', '#a48c84', '#8e8280'],
  lagoon: ['#c8bca4', '#bcb29c', '#d0c4aa'],
};

// Each band: the depth window (m) where coral grows; cover (coral clusters per 100 m2 of plan area); mul, multipliers on ZONATION
// (a kind the zonation lacks at that depth stays out), and add, kinds added outright; lumps (the far colour patches per 100 m2);
// outcrops, overhangs and fans (giant sea fans and black coral) per cell on its steep face (wall: the face is a wall); heads (rock
// domes, their tops kept under the surface); the rock colour set; exposure (0 sheltered .. 1 surf); sand (sand patches for
// garden eels and rays); onHeads (the lagoon: coral only where the floor stands this far over the cell's lowest ground), with
// sandCover clusters per 100 m2 of sandKinds on the sand between the heads; faceLumps, the share of a wall's face points that
// get a colour patch as well (a wall's plan area is a fraction of its face's); towers: stacks of reef rock standing high off the bottom, n a
// cell, h metres tall (their tops kept `top` metres under the surface), r metres wide, coral on their tops and flanks.
export const BANDS = {
  crest: { name: 'The reef crest', depth: [0.6, 4], cover: 8, lumps: 1.1, heads: 3, rock: 'shallow', exposure: 0.95, mul: { plate: 1.3, star: 1.4, fire: 1.4, coralline: 1.4 } },
  front: { name: 'The spur-and-groove front', depth: [1.5, 30], cover: 9, lumps: 1.0, heads: 4, rock: 'shallow', exposure: 0.7, sand: 2, mul: { plate: 1.4, staghorn: 1.3 } },
  back: { name: 'The back reef', depth: [3, 24], cover: 2.2, lumps: 0.8, heads: 4, rock: 'lagoon', exposure: 0.15, sand: 3, towers: { n: 1.1, h: [2.5, 7], r: [1.8, 3.4], top: 2.2 }, mul: { staghorn: 2.2, finger: 1.6, lettuce: 1.4, fan: 0.3, whip: 0.4 }, add: { grass: 0.3, rubble: 0.4, pen: 0.1 } },
  terrace: { name: 'The terrace', depth: [26, 42], cover: 6, lumps: 0.8, heads: 3, outcrops: 2, rock: 'wall', exposure: 0.4, sand: 2, towers: { n: 1.3, h: [6, 16], r: [2.6, 4.6], top: 12 }, mul: { barrel: 1.4, fan: 1.2 } },
  edge: { name: 'The Blue Edge', depth: [36, 135], cover: 7, lumps: 1.8, faceLumps: 0.55, lumpRock: 0.45, lumpSize: 0.62, outcrops: 14, overhangs: 6, fans: 24, rock: 'wall', exposure: 0.5, wall: true, towers: { n: 1.2, h: [9, 22], r: [3, 5.2], top: 14 }, mul: { fan: 1.4, black: 1.3 } },
  deep: { name: 'The deep face', depth: [130, 320], cover: 0, lumps: 1.0, faceLumps: 0.25, outcrops: 8, rock: 'deep', exposure: 0.2, wall: true, mul: {} },
  rimFace: { name: 'Ringwater\'s outer face', depth: [0.8, 40], cover: 7, lumps: 1.0, heads: 2, outcrops: 2, rock: 'shallow', exposure: 0.8, mul: { plate: 1.3 } },
  rimWall: { name: 'Ringwater\'s windward wall', depth: [25, 135], cover: 6, lumps: 1.4, faceLumps: 0.45, lumpRock: 0.45, lumpSize: 0.62, outcrops: 12, overhangs: 6, fans: 20, rock: 'wall', exposure: 0.5, wall: true, towers: { n: 1, h: [8, 18], r: [2.8, 4.8], top: 12 }, mul: { fan: 1.4 } },
  rimInner: { name: 'The lagoon side of the ring', depth: [0.8, 22], cover: 6, lumps: 0.9, heads: 3, rock: 'lagoon', exposure: 0.2, sand: 2, towers: { n: 0.7, h: [2.5, 7], r: [1.8, 3], top: 2.2 }, mul: { staghorn: 2.0, finger: 1.4, lettuce: 1.3 } },
  lagoon: { name: 'Ringwater lagoon', depth: [3, 30], cover: 6, lumps: 2.5, onHeads: 4, rock: 'lagoon', exposure: 0.1, sand: 4, towers: { n: 1.4, h: [4, 15], r: [2.4, 4.6], top: 3.5 }, mul: { staghorn: 2.4, finger: 1.8, star: 1.4, anemone: 3, fan: 0.4, whip: 0.6 },
    sandCover: 0.3, sandKinds: { rubble: 2, grass: 0.8, pen: 0.7, star: 0.5, finger: 0.4, brain: 0.2 } },
  gate: { name: 'The Gate', depth: [2, 30], cover: 5, lumps: 0.8, heads: 3, outcrops: 2, rock: 'wall', exposure: 0.6, sand: 2, mul: { fan: 2.4, whip: 2.2, barrel: 1.4, plate: 1.2, staghorn: 0.4 } },
  manta: { name: 'Manta Rock', depth: [3, 26], cover: 6, lumps: 1.2, rock: 'shallow', exposure: 0.5, mul: { plate: 1.4, star: 1.4, fan: 1.2 } },
};

// ---- the cells ---------------------------------------------------------------------------------------------------------------
const CELL = 40;   // m along the reef
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) % 900001 + 7; };
const cell = (id, band, x, z, tx, tz, w, l, extra = {}) => ({ id, band, x, z, tx, tz, nx: tz, nz: -tx, w, l, seed: hash(id), ...extra });
const WRECK_CLEAR = WRECKS.map((W) => ({ x: W.x, z: W.z, r: W.r + 30 }));   // the steamer keeps a clear ring (zones.js dresses wrecks)
const clearOfWrecks = (c) => WRECK_CLEAR.every((W) => Math.hypot(c.x - W.x, c.z - W.z) > W.r + c.w * 0.5);
/** metres from a point to an atlas zone's edge (negative inside), as zones.js and region.js shape it */
export function zoneDist(Z, x, z) {
  const dx = x - Z.x, dz = z - Z.z; if (Z.r) return Math.hypot(dx, dz) - Z.r;
  const c = Math.cos(Z.rot || 0), s = Math.sin(Z.rot || 0), u = dx * c - dz * s, v = dx * s + dz * c;
  return (Math.hypot(u / Z.rx, v / Z.rz) - 1) * Math.min(Z.rx, Z.rz);
}
const zoneOf = (id) => ATLAS_ZONES.find((Z) => Z.id === id);

// The Long Reef's frame at z: the crest point, the tangent (along, +z) and the seaward normal (+x side).
function reefFrame(z) {
  const k = -LONG_REEF.bow / 2600 * Math.sin((z - LONG_REEF.z) / 2600), L = Math.hypot(k, 1);
  return { x: crestX(z), tx: k / L, tz: 1 / L };
}
/** Cells across the Long Reef at offsets u (m from the crest, + seaward), z from z0 to z1. */
function reefCells(prefix, bands, zMax, Z) {
  const out = [];
  for (let q = -zMax + CELL / 2; q < zMax; q += CELL) {   // q: along the reef from its middle
    const z = q + LONG_REEF.z, F = reefFrame(z), nx = F.tz, nz = -F.tx;
    for (const [band, u, l] of bands) {
      const c = cell(`${prefix}:${band}:${u}:${Math.round(q)}`, band, F.x + nx * u, z + nz * u, F.tx, F.tz, CELL, l, { u });
      if (clearOfWrecks(c) && zoneDist(Z, c.x, c.z) < 30) out.push(c);   // (the zone narrows toward the reef's ends)
    }
  }
  return out;
}
const LONG_Z = LONG_REEF.half - 250;   // the reef tapers out over its last few hundred metres (seabed.js)

function ringCells(I) {
  const P = ringPlan(I), out = [], step = CELL / P.R0;
  for (let th = -Math.PI; th < Math.PI; th += step) {
    const sx = Math.sin(th), cx = Math.cos(th), R = P.ringR(cx, sx), hw = P.flatW(cx, sx, th), tx = cx, tz = -sx;   // along: +th
    const dg = Math.abs(angDiff(th, P.thG)) * R;
    if (dg < GATE.edge + 30) continue;   // the Gate has its own cells (below)
    const at = (q) => ({ x: I.x + sx * (R + q), z: I.z + cx * (R + q) });
    const k = Math.round(th * 1000);
    // cell() sets n = (tz, -tx), which is (-sx, -cx) (toward the lagoon) for this along vector: the outer bands flip it
    const o1 = at(hw + 40); out.push(cell(`ring:rimFace:${k}`, 'rimFace', o1.x, o1.z, -tx, -tz, CELL, 80));
    if (P.windward(th) > 0.55) { const o2 = at(hw + 135); out.push(cell(`ring:rimWall:${k}`, 'rimWall', o2.x, o2.z, -tx, -tz, CELL, 110)); }
    const i1 = at(-hw - 50); out.push(cell(`ring:rimInner:${k}`, 'rimInner', i1.x, i1.z, tx, tz, CELL, 80));
  }
  // the Gate: rows across the pass from the lagoon floor out to the lee slope, along its axis
  const g = P.gate, gx = g.nx, gz = g.nz;   // outward along the pass
  for (let q = -260; q <= 300; q += CELL) for (const s of [-1, 0, 1]) {
    const x = g.x + gx * q + gz * s * 60, z = g.z + gz * q - gx * s * 60;
    out.push(cell(`ring:gate:${q}:${s}`, 'gate', x, z, gx, gz, CELL, 60));   // along the axis; n = across the pass
  }
  // Manta Rock: one cell on the bommie (its life is task 2.2's cleaning station)
  const M = P.mantaRock;
  out.push(cell('ring:manta', 'manta', M.x, M.z, gx, gz, M.r * 2 + 16, M.r * 2 + 16));
  // the lagoon floor: an 80 m grid inside the ring's lagoon side
  const RL = P.R0 - 330;
  for (let x = -RL; x <= RL; x += 80) for (let z = -RL; z <= RL; z += 80) {
    if (x * x + z * z > RL * RL) continue;
    out.push(cell(`ring:lagoon:${x}:${z}`, 'lagoon', I.x + x, I.z + z, 1, 0, 80, 80));
  }
  return { plan: P, cells: out };
}

const RINGWATER = ISLANDS.find((I) => I.kind === 'ringatoll');
let ringMemo = null;
const ring = () => (ringMemo ??= ringCells(RINGWATER));

// ---- the dive sites (reef life) -------------------------------------------------------------------------------------------------
// REEF_LIFE: whether the builder hands these sites to reef-life.js (zones.js hook). It was off while reef-life.js knew only the home
// sea's Caribbean small fish; its 'indo-' profiles are this chain's own (sea goldies, chromis, bluestripe snappers, bannerfish ...).
export const REEF_LIFE = true;
// A site's reef life (reef-life.js, task 2.2's) is built once the cells within its r are built near. theme: a reef-life profile.
// seek: the builder moves the site onto the highest ground within that many metres (the lagoon's sites: onto a coral head).
// No site carries features.station: the mantas of Manta Rock are task 2.2's own station.
function wallSites() {
  const out = [];
  for (let q = -3600, i = 1; q <= 3600; q += 800, i++) {
    const z = q + LONG_REEF.z, F = reefFrame(z), wz = WRECKS.some((W) => Math.abs(W.z - z) < 300);
    if (wz) continue;
    out.push({ id: `blue-edge-${i}`, name: 'The Blue Edge', theme: 'indo-wall', x: F.x + F.tz * 262, z: z - F.tx * 262, r: 45 });
  }
  return out;
}
function longSites() {
  const out = [];
  for (let q = -3150, i = 1; q <= 3600; q += 900, i++) { const z = q + LONG_REEF.z, F = reefFrame(z); out.push({ id: `long-reef-${i}`, name: 'The Long Reef', theme: 'indo-spurs', x: F.x + F.tz * 60, z: z - F.tx * 60, r: 45 }); }
  for (const q of [-1800, 1400]) { const z = q + LONG_REEF.z, F = reefFrame(z); out.push({ id: `back-reef-${q}`, name: 'The back reef', theme: 'indo-heart', x: F.x - F.tz * 230, z: z + F.tx * 230, r: 45 }); }
  return out;
}
function ringSites() {
  const { plan: P } = ring(), out = [];
  out.push({ id: 'the-gate', name: SITES.gate.name, theme: 'indo-gate', x: P.gate.x + P.gate.nx * 120, z: P.gate.z + P.gate.nz * 120, r: 45 });
  const lag = [[0.6, 700], [2.2, 900], [-1.4, 600], [-2.6, 1000]];
  lag.forEach(([a, d], i) => out.push({ id: `lagoon-${i + 1}`, name: SITES.lagoon.name, theme: 'indo-heart', x: RINGWATER.x + Math.sin(a) * d, z: RINGWATER.z + Math.cos(a) * d, r: 50, seek: 300 }));
  for (const a of [-0.5, 0.3, 1.1]) {   // the windward wall and the outer face: bearings from the wind
    const th = P.W + a, R = P.ringR(Math.cos(th), Math.sin(th)) + P.flatW(Math.cos(th), Math.sin(th), th) + 120;
    out.push({ id: `ringwater-wall-${a}`, name: 'Ringwater\'s wall', theme: 'indo-wall', x: RINGWATER.x + Math.sin(th) * R, z: RINGWATER.z + Math.cos(th) * R, r: 45 });
  }
  return out;
}

/** The plan of each reef zone by zone id: cells() and sites(), both lazily built and the same arrays on every call. */
const memo = (f) => { let v = null; return () => (v ??= f()); };
export const ZONES = {
  'coral-longreef': {
    cells: memo(() => reefCells('long', [['crest', -90, 110], ['front', 75, 100], ['back', -230, 110], ['back', -420, 260]], LONG_Z, zoneOf('coral-longreef'))),
    sites: memo(longSites),
  },
  'coral-wall': {
    cells: memo(() => reefCells('wall', [['terrace', 187, 95], ['edge', 262, 60], ['deep', 335, 80]], LONG_Z, zoneOf('coral-wall'))),
    sites: memo(wallSites),
  },
  'coral-ringwater-reef': {
    cells: memo(() => ring().cells),
    sites: memo(ringSites),
  },
};

/** Every cell of the chain (the tests count and check them). */
export const allCells = () => Object.values(ZONES).flatMap((Z) => Z.cells());
/** A cell's own random stream (seeded, so a cell is the same on every visit). k separates the far and the near build. */
export const cellRng = (c, k = 0) => mulberry(c.seed * 13 + k * 7919);
