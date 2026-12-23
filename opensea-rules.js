// Tidewright: the open water between the islands of the one connected sea: what lies there and when. Data and pure functions only
// (no three.js), so tests/oneworld/life-node.mjs measures the very same things the game shows.
//
//   PLACES       hand-made places in the new water between the home islands and the far shores, built and streamed by landmarks.js
//                (opensea-places.js has the models). They are quiet: neither map nor journal speaks of one until it
//                is found (then its name stands there), and only four say a line; a mast, a tower, birds or
//                pale water shows from the boat. seen: metres at which one can be made out from a deck by day; lit: its light at night.
//   GROUNDS      fishing grounds where a few lamp boats lie to their nets, by night with lamps you can see across the water
//   herringAt    boils of herring in the cold water with gannets and kittiwakes on them (the warm bait balls stop at the cold water)
//   blowsAt      whales travelling the deep channels: their blows stand up a mile off
//   driftAt      wreckage adrift: spars, casks, crates, now and then a sea chest
//   lampNight, ghostNight   two quiet things of the night
// Everything that comes and goes is a function of the place and the game clock (seconds since day 1, 00:00), so co-op players see the same.
import { climateAt } from './oneworld.js';

const TAU = Math.PI * 2;
export const DAY = 1200;
/** 0..1 from whole numbers. */
export function hash(a, b = 0, c = 0) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
export const hourOf = (G) => (((G % DAY) + DAY) % DAY) / 50;
export const isDay = (h) => h > 6 && h < 19;

// top: the bank it stands on (m below the sea), rx: how wide the bank's foot is; life: landmarks.js lifeSpots (warm water only)
export const PLACES = [
  // cold water, toward the Skerries and Longfjord
  { id: 'os-steeple', name: 'The drowned steeple', line: 'A church tower, and no town for miles.', kind: 'steeple', x: -3600, z: -4350, findR: 160, seen: 1500, lit: 1500, bank: { rx: 300, top: -7, inner: 0.16, rough: 0.8 }, life: {} },
  { id: 'os-steamer', name: 'The steamer\'s bow', kind: 'steamer', x: -1480, z: -5300, findR: 160, seen: 1400, bank: { rx: 260, top: -17, inner: 0.16, rough: 2 }, life: {} },
  { id: 'os-organ', name: 'The basalt pillars', kind: 'organ', x: -1550, z: -6650, findR: 160, seen: 1300, bank: { rx: 220, top: -15, inner: 0.12, rough: 2 }, life: {} },
  // the edge of the home sea
  { id: 'os-masts', name: 'Three masts', kind: 'masts', x: 2500, z: -4900, findR: 150, seen: 1200, bank: { rx: 280, top: -19, inner: 0.2, rough: 1 }, life: { bait: 1 } },
  { id: 'os-lightship', name: 'The old lightship', line: 'Nobody aboard. The lamp still turns.', kind: 'lightship', x: 3350, z: 4800, findR: 140, seen: 1300, lit: 3000, bank: null, life: { mahi: 4 } },
  // warm water, toward the coral chain
  { id: 'os-temple', name: 'The drowned temple', line: 'The floor is just under the water.', kind: 'temple', x: 5600, z: 760, findR: 170, seen: 1100, lit: 700, bank: { rx: 330, top: -4.6, inner: 0.3, rough: 0.5 }, life: { bait: 1, turtles: 2 } },
  { id: 'os-wreck', name: 'The stranded ship', kind: 'wreck', x: 4250, z: 3620, findR: 170, seen: 1500, bank: { rx: 300, top: -4.2, inner: 0.24, rough: 1.4 }, life: { bait: 2, turtles: 1, birds: 5 } },
  { id: 'os-watchman', name: 'The stone watchman', line: 'It has held the light up for a long time.', kind: 'watchman', x: 6330, z: 2400, findR: 170, seen: 1400, lit: 500, bank: { rx: 280, top: -5.5, inner: 0.26, rough: 0.7 }, life: { bait: 1, turtles: 1 } },
];
export const PLACE = Object.fromEntries(PLACES.map((p) => [p.id, p]));

// ---- the lamp boats: they lie to their nets from late afternoon to dawn, some grounds by day too; each boat drifts round its own berth
export const GROUNDS = [
  { id: 'cays', x: 3560, z: 1240, n: 2, day: 0.3 }, { id: 'smoke', x: -3260, z: -620, n: 2, day: 0.3 }, { id: 'gull', x: -1230, z: -4640, n: 2, day: 0.3 },
  { id: 'sound', x: -2950, z: -3620, n: 2, day: 0.4 }, { id: 'ring', x: 6060, z: 1640, n: 3, day: 0.4 }, { id: 'channel', x: -2450, z: -7020, n: 2, day: 0.4 },
];
/** Is ground i worked at game second G? On most nights (not in the last hour before dawn), and on some days. */
export function groundOn(i, G) { const h = hourOf(G), night = h >= 17.5 || h < 5.5, d = Math.floor((G - 5.5 * 50) / DAY); return hash(i, d, night ? 40 : 41) < (night ? 0.72 : GROUNDS[i].day); }
const _b = { x: 0, z: 0, h: 0 };
/** Where boat k of ground i lies: she swings slowly round her net. */
export function lampBoat(i, k, G, out = _b) {
  const g = GROUNDS[i], a = hash(i, k, 42) * TAU + k * TAU / g.n, r = 60 + 60 * hash(i, k, 43), w = G / 900 + hash(i, k, 44) * TAU;
  out.x = g.x + Math.sin(a) * r + 14 * Math.sin(w); out.z = g.z + Math.cos(a) * r + 14 * Math.cos(w * 0.8); out.h = hash(i, k, 45) * TAU + 0.35 * Math.sin(w * 0.7); return out;
}

// ---- herring boils in the cold water, by day ----
export const HERRING = { cell: 900, slot: 260, chance: 0.42 };
/** fn(x, z, id) for every boil within r of a place at game second G. depth(x, z): metres of water. */
export function herringAt(x, z, r, G, depth, fn) {
  const h = hourOf(G); if (h < 5.5 || h > 19) return;
  const C = HERRING.cell, s = Math.floor(G / HERRING.slot), u = (G - s * HERRING.slot) / HERRING.slot; if (u < 0.06 || u > 0.94) return;
  for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
    if (hash(i, j, s * 7 + 51) > HERRING.chance) continue;
    const bx = (i + 0.15 + 0.7 * hash(i, j, s * 7 + 52)) * C + 25 * u, bz = (j + 0.15 + 0.7 * hash(i, j, s * 7 + 53)) * C - 18 * u;
    if (Math.hypot(bx - x, bz - z) > r || climateAt(bx, bz).north < 0.35 || depth(bx, bz) < 14) continue;
    fn(bx, bz, `h${i},${j},${s}`);
  }
}

// ---- whales on passage, by day: a few in company, blowing; they cross a 2 km cell in one slot ----
export const BLOWS = { cell: 2000, slot: 420, chance: 0.27, speed: 1.6 };
export function blowsAt(x, z, r, G, depth, fn) {
  const h = hourOf(G); if (h < 5.8 || h > 19) return;
  const C = BLOWS.cell, s = Math.floor(G / BLOWS.slot), age = G - s * BLOWS.slot; if (age < 12 || age > BLOWS.slot - 12) return;
  for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
    if (hash(i, j, s * 5 + 61) > BLOWS.chance) continue;
    const a = hash(i, j, s * 5 + 64) * TAU, m = (age - BLOWS.slot / 2) * BLOWS.speed, bx = (i + 0.3 + 0.4 * hash(i, j, s * 5 + 62)) * C + Math.sin(a) * m, bz = (j + 0.3 + 0.4 * hash(i, j, s * 5 + 63)) * C + Math.cos(a) * m;
    if (Math.hypot(bx - x, bz - z) > r || depth(bx, bz) < 45) continue;
    fn(bx, bz, a, 2 + Math.floor(3 * hash(i, j, s * 5 + 65)), `w${i},${j},${s}`);
  }
}

// ---- wreckage adrift. Each cell may hold one tangle for a day and a half; it drifts slowly and is gone ----
export const DRIFT = { cell: 1000, slot: 1800, chance: 0.5, kinds: ['spars', 'casks', 'crates', 'boat', 'chest'] };
export function driftAt(x, z, r, G, depth, fn) {
  const C = DRIFT.cell;
  for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
    const tt = G + hash(i, j, 70) * DRIFT.slot, s = Math.floor(tt / DRIFT.slot), age = tt - s * DRIFT.slot;
    if (hash(i, j, s * 9 + 71) > DRIFT.chance) continue;
    const a = hash(i, j, s * 9 + 72) * TAU, bx = (i + 0.15 + 0.7 * hash(i, j, s * 9 + 73)) * C + Math.sin(a) * 0.05 * age, bz = (j + 0.15 + 0.7 * hash(i, j, s * 9 + 74)) * C + Math.cos(a) * 0.05 * age;
    if (Math.hypot(bx - x, bz - z) > r || depth(bx, bz) < 22) continue;
    const q = hash(i, j, s * 9 + 75), kind = DRIFT.kinds[q < 0.26 ? 0 : q < 0.48 ? 1 : q < 0.7 ? 2 : q < 0.84 ? 3 : 4];
    fn(bx, bz, kind, hash(i, j, s * 9 + 76), `d${i},${j},${s}`, Math.min(1, age / 12, (DRIFT.slot - age) / 12));
  }
}

// ---- the night of lamps: on calm nights, two in five, little clay lamps come down the stream from the drowned temple ----
export const LAMPS = { n: 34, hours: [20.5, 4.5], chance: 0.4 };
const nightOf = (G) => Math.floor((G - 12 * 50) / DAY);   // one number from noon to noon
export function lampNight(G) { const h = hourOf(G); return (h >= LAMPS.hours[0] || h < LAMPS.hours[1]) && hash(nightOf(G), 81) < LAMPS.chance; }
/** Lamp k: a long bent line of them going out from the temple steps, each the same distance behind the last. */
export function lampAt(k, G, out) {
  const T = PLACE['os-temple'], u = ((k + (G / 26) % 1) / LAMPS.n), s = 46 + u * 620, a = 2.55 + 0.75 * Math.sin(u * 2.6) + 0.02 * Math.sin(k * 2.4);   // bearing they leave on, bending away
  const side = 7 * Math.sin(k * 1.9 + G / 40) * (0.3 + u);
  out.x = T.x + Math.sin(a) * s + Math.cos(a) * side; out.z = T.z + Math.cos(a) * s - Math.sin(a) * side; out.k = Math.min(1, u * 12, (1 - u) * 6); return out;
}

// ---- the pale ship: late on one night in three she crosses open water, hull down in her own light ----
export const GHOST = { hours: [22.5, 4], chance: 0.34, speed: 2.2, near: 140,
  tracks: [[-2500, -4300, -500, -5900], [2900, 4300, 5000, 4850], [1500, -3900, 3400, -5300], [5000, 1500, 6100, 3000], [-3600, -3500, -2500, -5000]] };
/** { x, z, h, night } or null. */
export function ghostNight(G, out = {}) {
  const h = hourOf(G); if (h > GHOST.hours[1] && h < GHOST.hours[0]) return null;
  const n = nightOf(G); if (hash(n, 91) >= GHOST.chance) return null;
  const T = GHOST.tracks[Math.floor(hash(n, 92) * GHOST.tracks.length)], u = ((h - GHOST.hours[0] + 24) % 24) / ((GHOST.hours[1] - GHOST.hours[0] + 24) % 24), f = hash(n, 93) < 0.5 ? u : 1 - u;
  out.x = T[0] + (T[2] - T[0]) * f; out.z = T[1] + (T[3] - T[1]) * f; out.h = Math.atan2(T[2] - T[0], T[3] - T[1]) + (hash(n, 93) < 0.5 ? 0 : Math.PI); out.night = n; out.k = Math.min(1, u * 14, (1 - u) * 14); return out;
}

// ---- encounters.js: the open-sea encounters in the one connected sea ----
// They were made for the seas apart and asked for land more than 3 km off, which hardly a place in the one sea is. Here they are rolled
// beside the home table in deep water beyond the home sea (out) and off the shores (land: metres to the nearest shore's rough edge).
const sail = (c) => c.out && c.h > 6 && c.h < 19;
export const OPEN_WATER_ODDS = [
  { id: 'pod', chance: 0.005, cooldown: 2400, ok: (c) => sail(c) && c.dep > 40 && c.land > 500 },
  { id: 'derelict', chance: 0.0025, cooldown: 6000, ok: (c) => sail(c) && c.dep > 25 && c.land > 900 },
  { id: 'castaway', chance: 0.0015, cooldown: 7200, ok: (c) => sail(c) && c.dep > 25 && c.land > 1100 },
  { id: 'bottle', chance: 0.003, cooldown: 3600, ok: (c) => c.out && c.dep > 20 && c.land > 600 },
];

// ---- tests: what of all this shows from a boat at (x, z) ----
let depthFn = null;
export const setDepth = (fn) => { depthFn = fn; };
export function seenFrom(x, z, G, { day }) {
  const out = [], D = depthFn || (() => 60), near = (p, r) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r;
  for (const p of PLACES) if (near(p, day ? p.seen : p.lit || 0)) out.push(p.kind);
  for (let i = 0; i < GROUNDS.length; i++) if (near(GROUNDS[i], day ? 1100 : 1800) && groundOn(i, G)) { out.push('lamp boats'); break; }
  if (day) { herringAt(x, z, 500, G, D, () => { if (!out.includes('herring boil')) out.push('herring boil'); }); blowsAt(x, z, 900, G, D, () => { if (!out.includes('whale blows')) out.push('whale blows'); }); }
  driftAt(x, z, day ? 130 : 25, G, D, () => out.push('wreckage'));
  if (!day) { const q = {}; if (lampNight(G)) for (let k = 0; k < LAMPS.n; k += 4) if (near(lampAt(k, G, q), 700)) { out.push('lamps on the water'); break; } const g = ghostNight(G); if (g && near(g, 800)) out.push('pale ship'); }
  return out;
}
