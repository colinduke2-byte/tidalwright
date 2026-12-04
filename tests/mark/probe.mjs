// Sample the seabed at the landmark sites (agent J). node tests/mark/probe.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1');
const r = await h.ev(() => {
  const W = window.__tw.world, G = (x, z) => Math.round(W.groundAt(x, z) * 10) / 10;
  const S = { light: [-150, 3300], stack: [-2700, -1150], buoy: [900, 2050], raft: [2900, 900], breaker: [300, -2300], steam: [-3800, 200], crown: [1600, 4100], arch: [-1900, -500], fall: [3800, 1700], fans: [-3300, -2900], chim: [-1600, 5600], road: [-1700, 700], ring: [1500, 1000] };
  const out = {};
  for (const [k, [x, z]] of Object.entries(S)) out[k] = [G(x, z), G(x + 100, z), G(x - 100, z), G(x, z + 100), G(x, z - 100)];
  // trench edge profile along a few north-south lines
  const tr = {};
  for (const x of [-2600, -1600, -600, 1800, 3000]) { const row = []; for (let z = 4800; z <= 6600; z += 150) row.push(G(x, z)); tr[x] = row.join(' '); }
  return { out, tr };
});
console.log(JSON.stringify(r.out)); for (const [k, v] of Object.entries(r.tr)) console.log(k, v);
console.log(h.errors.join('\n') || 'no errors');
await h.close();
