// How much the seafloor ground mods change the ground near other agents' sites (node). Prints the biggest change within 60 m.
import { loadField } from './field.mjs';
const S = await import('../../seafloor.js'); const { field } = await loadField(); S.withSeafloor();
const sites = [['seaplane (wrecks.js)', -172, -98], ['submarine (wrecks.js)', 661, 6159], ['galleon', 3250, -3240], ['schooner', 3040, -3450], ['steamer', 2870, -3090], ['trawler', 3390, -2970]];
for (const [name, x, z] of sites) {
  let worst = 0, wx = 0, wz = 0, at = Math.abs(field.groundAt(x, z) - field.baseHeight(x, z)), near = Infinity;
  for (let dx = -60; dx <= 60; dx += 2) for (let dz = -60; dz <= 60; dz += 2) { const r = Math.hypot(dx, dz); if (r > 60) continue; const d = Math.abs(field.groundAt(x + dx, z + dz) - field.baseHeight(x + dx, z + dz)); if (d > worst) { worst = d; wx = x + dx; wz = z + dz; } if (d > 0.05 && r < near) near = r; }
  console.log(`${name} (${x}, ${z}): ground there ${field.groundAt(x, z).toFixed(1)} m, changed by ${at.toFixed(2)} m at the point; biggest change within 60 m: ${worst.toFixed(2)} m at (${wx}, ${wz}); nearest change over 5 cm: ${near === Infinity ? 'none' : near.toFixed(0) + ' m away'}`);
}
const D = S.SEAFLOOR_LAYOUT.DUNE; console.log('dune field: centre', D.x, D.z, 'ellipse', D.rx, 'x', D.rz, 'rot', D.rot, 'box', D.box.join(', '));
