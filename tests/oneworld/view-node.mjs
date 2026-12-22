// What is in view each minute of a crossing, from crossings-node.mjs's tracks: node tests/oneworld/view-node.mjs runs.json [leg,leg] [boat] [wind]
//   land    the nearest shore and its distance; then the land that stands highest over the horizon inside 8 km (a clear day's haze in the
//           rough version), its height in degrees and the part of the compass off the bow
//   life    pelagic.js's own background cells (fixed by place) passed inside 150 m in that minute; warm-water kinds dropped in the north
//   ships   trading ships inside 1.5 km (traders.js createFleet, on today's rounds, six starting hours; the mean number)
//   meet    the chance that encounters.js has started dolphins or a whale by then (its own odds by day: a check every 4 s, 150 s between two)
import { readFileSync } from 'node:fs';
import { O, field, ALL } from './lib.mjs';
const [file, only = '', boat = 'cutter', wind = 'place'] = process.argv.slice(2), runs = JSON.parse(readFileSync(file, 'utf8'));
const { createFleet } = await import('../../traders.js');
const pts = {}; for (const I of ALL) { const P = [], st = I.kind === 'ringatoll' ? 14 : Math.max(20, I.r / 45), R = I.r * 1.3; if (I.id === 'home') { for (let a = 0; a < 24; a++) P.push([140 * Math.sin(a), 140 * Math.cos(a), 10]); } else for (let x = I.x - R; x < I.x + R; x += st) for (let z = I.z - R; z < I.z + R; z += st) { const h = field.meshHeight(x, z); if (h > 0) P.push([x, z, h]); } pts[I.id] = P; }
const CELL = 200;   // (pelagic.js CELL and hash)
const hash = (ix, iz, k) => { let h = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(k, 83492791); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const kind = (h) => (h < 0.1 ? 'jelly' : h < 0.19 ? 'turtle' : h < 0.225 ? 'manta' : h < 0.33 ? 'weed' : h < 0.37 ? 'birds working' : null);
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
for (const r of runs) {
  if ((only && !only.split(',').includes(r.leg)) || r.boat !== boat || r.wind !== wind || r.back) continue;
  const n = r.track.length, ships = new Array(n).fill(0), H = 6;
  for (let s = 0; s < H; s++) { const F = createFleet({ depthAt: field.groundAt }); F.place(s * 1777); for (let i = 0; i < n; i++) { const [x, z] = r.track[i]; for (let k = 0; k < 60; k++) F.step(1, { windDir: 0.8, windSpeed: 7, px: x, pz: z, hail: -1 }); ships[i] += F.ships.filter((q) => Math.hypot(q.x - x, q.z - z) < 1500).length / H; } }
  console.log(`\n${r.name}, ${r.boat}, ${r.min.toFixed(1)} minutes`); let pD = 1, pW = 1, dull = 0, dullMax = 0, hz = 0, hzMax = 0; const seen = new Set(); let noShip = 0;
  r.track.forEach(([x, z, v, hd], i) => {
    let near = null, nd = 1e9, top = null, ta = 0, td = 0;
    for (const I of ALL) for (const [a, b, h] of pts[I.id]) { const d = Math.hypot(a - x, b - z); if (d < nd) { nd = d; near = I; } if (d < 8000 && (h - 3) / Math.max(d, 50) > ta) { ta = (h - 3) / Math.max(d, 50); top = I; td = Math.atan2(a - x, b - z); } }
    const cold = O.climateAt(x, z).north > 0.5, life = {}, next = r.track[i + 1] || [x, z];
    for (let f = 0; f < 1; f += 0.1) { const px = x + (next[0] - x) * f, pz = z + (next[1] - z) * f; for (let ix = Math.floor(px / CELL) - 2; ix <= Math.floor(px / CELL) + 2; ix++) for (let iz = Math.floor(pz / CELL) - 2; iz <= Math.floor(pz / CELL) + 2; iz++) { const cx = (ix + 0.2 + 0.6 * hash(ix, iz, 1)) * CELL, cz = (iz + 0.2 + 0.6 * hash(ix, iz, 2)) * CELL, k = kind(hash(ix, iz, 3)), key = ix + ',' + iz; if (!k || seen.has(key) || (cold && k !== 'jelly') || Math.hypot(cx - px, cz - pz) > 150 || field.groundAt(cx, cz) > -9) continue; seen.add(key); life[k] = (life[k] || 0) + 1; } }
    pD *= (1 - 0.03) ** 15; pW *= (1 - 0.012) ** 15;
    const L = Object.entries(life).map(([k, q]) => `${q} ${k}`).join(', ') || 'none', rel = Math.round(wrap(td - hd) * 57.3), empty = nd > 1200 && ta * 57.3 < 1 && L === 'none' && ships[i] < 0.3; dull = empty ? dull + 1 : 0; dullMax = Math.max(dullMax, dull); hz = nd > 3000 && L === 'none' && ships[i] < 0.3 ? hz + 1 : 0; hzMax = Math.max(hzMax, hz); noShip += ships[i] < 0.3 ? 1 : 0;
    console.log(`  ${String(i).padStart(2)}  ${near.name} ${(nd / 1000).toFixed(2)} km; ${top ? `${top.name} ${(ta * 57.3).toFixed(1)} deg, ${Math.abs(rel)} ${rel > 0 ? 'port' : 'starboard'}` : 'no land above the haze'}; life ${L}; ships ${ships[i].toFixed(1)}; dolphins ${Math.round((1 - pD) * 100)}%, whale ${Math.round((1 - pW) * 100)}%${empty ? '   EMPTY' : ''}`);
  });
  console.log(`  longest stretch with no land over 1 degree or inside 1200 m, no life and no ship: ${dullMax} minutes in clear air, ${hzMax} in haze that hides land past 3 km; minutes with no trading ship near: ${noShip} of ${n}`);
}
