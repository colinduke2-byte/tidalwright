import { open } from '../zone/harness.mjs';
const h = await open('index-kelp.html', 'play=1');
const r = await h.ev(() => {
  const W = window.__tw.world, rows = [];
  for (let dz = -950; dz <= 950; dz += 100) { let s = ''; for (let dx = -950; dx <= 950; dx += 50) { const g = W.groundAt(-4300 + dx, -1900 + dz); s += g > 0 ? ' ##' : String(Math.round(-g)).padStart(3); } rows.push(s); }
  return rows.join('\n');
});
console.log(r); console.log(h.errors); await h.close();
