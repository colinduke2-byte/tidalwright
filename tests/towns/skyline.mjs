// Skyline of an island seen from the sea (node, no browser), to judge a silhouette while shaping it:
//   node tests/towns/skyline.mjs <id> <bearing deg, from the island centre toward the eye> <distance m> out.json
// With no arguments it runs as a self-check: cliffs from due north at three island radii, written to the OS temp dir,
// and fails unless the island stands above the horizon and the profile is finite.
// For each view direction across a 70 degree field, the highest elevation angle of the terrain (eye 3 m above the sea).
const selfCheck = process.argv.length <= 2;
const [, , id = 'cliffs', brgS = '0', distS, outArg] = process.argv;
process.argv = [process.argv[0], process.argv[1], id];
const { I, shp } = await import('./hmap.mjs');
const out = outArg ?? (await import('node:path')).join((await import('node:os')).tmpdir(), `skyline-${id}.json`);
const brg = (+brgS * Math.PI) / 180, D = distS == null ? I.r * 3 : +distS, ex = I.x + Math.sin(brg) * D, ez = I.z + Math.cos(brg) * D, ey = 3;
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
if (selfCheck) {
  const top = Math.max(...sky), good = sky.length === N && sky.every(Number.isFinite) && top > 0.2;
  console.log(`${good ? 'PASS' : 'FAIL'} skyline of ${id} from ${D.toFixed(0)} m: ${N} finite directions, top ${top.toFixed(2)} deg (above 0.2), written to ${out}`);
  if (!good) process.exit(1);
}
