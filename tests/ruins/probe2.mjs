import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1');
const out = await h.ev(async () => {
  const { ISLANDS } = await import('/atlas.js'); const sky = await import('/sky.js'); const THREE = await import('three');
  const W = window.__tw.world, G = (x, z) => +W.groundAt(x, z).toFixed(1), rows = [];
  const v = new THREE.Vector3(); for (const hr of [6.5, 12, 17.5, 18.5]) { sky.keyDirAt(hr, v); rows.push('sun ' + hr + ' ' + v.x.toFixed(2) + ',' + v.y.toFixed(2) + ',' + v.z.toFixed(2)); }
  const I = ISLANDS.find((q) => q.id === 'cliffs'), thB = Math.atan2(-I.x, -I.z);
  const cliffs = await import('/islands/cliffs.js');
  const wi = W.islands.find((q) => q.id === 'cliffs'); rows.push('cliffs anchors ' + JSON.stringify(wi && wi.anchors && wi.anchors.stacks));
  // atoll lagoon west: grid
  const A = ISLANDS.find((q) => q.id === 'atoll');
  for (let dz = -240; dz <= 240; dz += 30) { let s = 'atoll dz' + dz + ': '; for (let dx = -270; dx <= 0; dx += 15) s += G(A.x + dx, A.z + dz) + ' '; rows.push(s); }
  // seamount candidates
  for (const [x, z] of [[-1500, 900], [-900, 3000], [-1200, 2600], [1200, 2600], [-400, -1500], [3300, 1500]]) rows.push('open ' + x + ',' + z + ' ' + G(x, z));
  const Wb = ISLANDS.find((q) => q.id === 'whalebone');
  for (let d = 380; d <= 640; d += 20) rows.push('whale south d' + d + ' ' + G(Wb.x, Wb.z - d) + ' / b2.9 ' + G(Wb.x + Math.sin(2.9) * d, Wb.z + Math.cos(2.9) * d));
  const Cy = ISLANDS.find((q) => q.id === 'cays');
  for (let d = 300; d <= 520; d += 20) rows.push('cays east d' + d + ' ' + G(Cy.x + Math.sin(1.18) * d, Cy.z + Math.cos(1.18) * d) + ' b1.25 ' + G(Cy.x + Math.sin(1.25) * d, Cy.z + Math.cos(1.25) * d));
  const M = ISLANDS.find((q) => q.id === 'mangrove');
  for (let d = 480; d <= 600; d += 10) rows.push('mangrove b3.9 d' + d + ' ' + G(M.x + Math.sin(3.9) * d, M.z + Math.cos(3.9) * d));
  return rows.join('\n');
});
console.log(out); console.log(h.errors.join('\n')); await h.close();
