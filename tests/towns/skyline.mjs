// Skyline of an island seen from the sea (node, no browser), to judge a silhouette while shaping it:
//   node tests/towns/skyline.mjs <id> <bearing deg, from the island centre toward the eye> <distance m> out.json
// For each view direction across a 70 degree field, the highest elevation angle of the terrain (eye 3 m above the sea).
const [, , id, brgS, distS, out] = process.argv;
process.argv = [process.argv[0], process.argv[1], id];
const { I, shp } = await import('./hmap.mjs');
const brg = (+brgS * Math.PI) / 180, D = +distS, ex = I.x + Math.sin(brg) * D, ez = I.z + Math.cos(brg) * D, ey = 3;
const look = Math.atan2(I.x - ex, I.z - ez), N = 450, sky = [];
for (let i = 0; i < N; i++) {
  const a = look + ((i / (N - 1)) - 0.5) * (70 * Math.PI / 180), sx = Math.sin(a), sz = Math.cos(a);
  let best = 0;
  for (let r = D - I.r * 1.7; r < D + I.r * 1.7; r += 3) { if (r < 20) continue; const h = shp.height(ex + sx * r, ez + sz * r); if (h == null) continue; const e = Math.atan2(h - ey, r); if (e > best) best = e; }
  sky.push(best * 180 / Math.PI);
}
const fs = await import('node:fs');
fs.writeFileSync(out, JSON.stringify({ id, brg: +brgS, D, sky, rows: [], scale: 40 }));
console.log('max elevation', Math.max(...sky).toFixed(2), 'deg');
