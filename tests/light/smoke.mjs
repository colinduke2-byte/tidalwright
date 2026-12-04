// Lighthouse smoke: page loads with zero console errors; prints the tower layout, part sites and reef marks.
import { open } from '../zone/harness.mjs';
const page = process.argv[2] || 'index-light.html';
const h = await open(page, 'play=1&hour=11');
const r = await h.ev(() => {
  const tw = window.__tw, L = tw.lighthouse; tw.freeze = true; tw.advance(0.5);
  if (!L) return { none: true };
  const T = L.TOWER, W = tw.world;
  const ring = []; for (let a = 0; a < 6.28; a += 0.5) { const x = T.X + Math.sin(a) * 5.2, z = T.Z + Math.cos(a) * 5.2; ring.push(+W.groundAt(x, z).toFixed(2)); }
  return { T: { X: T.X, Z: T.Z, G0: T.G0, FLOOR: T.FLOOR, TOP: T.TOP, DOOR_A: T.DOOR_A, GAL_A: T.GAL_A }, ring, parts: L.parts, marks: { edge: L.marks.edge.length, gate: L.marks.gate.length, lane: L.marks.lane.length, passage: L.marks.passage }, stats: L.stats };
});
console.log(JSON.stringify(r, null, 1));
console.log('errors', h.errors);
await h.close();
