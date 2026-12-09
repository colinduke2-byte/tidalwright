// Sea caves and lagoons (Phase 8, caves): candidate sites on an island's real coast, headless in node. Prints numbers only, no verdict.
//   node tests/caves/probe.mjs <island id> [cliff|rim|flat]
// cliff: a coast point with deep water off it and high ground behind (a cave mouth); rim: low land between the sea and deeper
// water (a lagoon behind a passage); flat: shallow flats beside low islets (a lagoon behind a cut). The placed sites in seacaves.js
// and lagoons.js were chosen from this list and then checked in the game (tests/caves/place.mjs).
import { loadField } from '../geo/field.mjs';
const { ISLANDS } = await import('../../atlas.js');
const { field } = await loadField();
const id = process.argv[2] || 'cliffs', mode = process.argv[3] || 'cliff';
const I = ISLANDS.find((i) => i.id === id), G = (x, z) => field.groundAt(x, z), out = [];
for (let deg = 0; deg < 360; deg += 2) {
  const th = deg * Math.PI / 180, sx = Math.sin(th), sz = Math.cos(th);
  let R = null; for (let r = I.r * 1.5; r > 10; r -= 1) if (G(I.x + sx * r, I.z + sz * r) > 0) { R = r; break; }
  if (R == null) continue;
  const mx = I.x + sx * (R + 3), mz = I.z + sz * (R + 3), at = (s) => G(mx - sx * s, mz - sz * s);   // s > 0 inland
  const sea = [at(-15), at(-30), at(-60)], land = [at(10), at(25), at(40), at(60), at(80)];
  let score;
  if (mode === 'cliff') score = Math.min(-sea[0], 6) + Math.min(-sea[1], 8) + Math.min(land[1], 14) + Math.min(land[2], 14) * 0.5 - (land[0] < 1 ? 10 : 0);
  else if (mode === 'rim') score = Math.min(-sea[1], 8) + (land.slice(0, 3).every((h) => h > -1.2 && h < 4) ? 10 : 0) + Math.min(-sea[0], 5);
  else score = (sea.every((h) => h < -0.4 && h > -3.5) ? 10 : 0) + (land[0] > -0.8 ? 3 : 0);
  out.push({ deg, x: +mx.toFixed(1), z: +mz.toFixed(1), a: +(th + Math.PI).toFixed(3), R, sea: sea.map((v) => +v.toFixed(1)), land: land.map((v) => +v.toFixed(1)), score: +score.toFixed(1) });
}
out.sort((a, b) => b.score - a.score);
for (const o of out.slice(0, +(process.env.N || 14))) console.log(JSON.stringify(o));
