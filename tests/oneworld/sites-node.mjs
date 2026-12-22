// The far packages' named places in the one sea: node tests/oneworld/sites-node.mjs   (no browser)
//   every site at its depth, every approach in keel water off its own shore, every zone, wreck and landmark on the map, no hole in the floor,
//   and each place under its own climate
import { field, O, ALL } from './lib.mjs';
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${w !== '' ? '  ' + w : ''}`); };
const { CHART, PART_AREA } = await import('../../places.js'), { ISLANDS } = await import('../../atlas.js');
const inMap = (x, z, r = 0) => Math.abs(x - CHART.x) + r <= CHART.half && Math.abs(z - CHART.z) + r <= CHART.half;
for (const id of ['coral', 'north']) {
  const L = await import(`../../regions/${id}/layout.js`), P = (await import(`../../regions/${id}/region.js`)).default;
  for (const [k, S] of Object.entries(L.SITES)) {
    if (!Number.isFinite(S.x)) continue; const d = -field.groundAt(S.x, S.z), w = O.climateAt(S.x, S.z)[id];
    if (S.depth) ok(`${id} ${k}: ${S.depth.join(' to ')} m deep`, d >= S.depth[0] && d <= S.depth[1], `${d.toFixed(1)} m`); else ok(`${id} ${k}: land`, d < 0, `${(-d).toFixed(1)} m`);
    if (k !== 'blue') ok(`${id} ${k}: under its own climate`, w > 0.5, w.toFixed(2));
  }
  for (const a of L.APPROACHES) { const d = -field.groundAt(a.x, a.z), w = O.climateAt(a.x, a.z)[id]; ok(`${id} approach ${a.id}: 4 to 40 m of water, in that part`, d >= 4 && d <= 40 && w > 0.5, `${d.toFixed(1)} m, ${w.toFixed(2)}`); }
  ok(`${id}: every zone, wreck and landmark is on the map`, L.ZONES.every((Z) => inMap(Z.x, Z.z)) && L.WRECKS.every((W) => inMap(W.x, W.z)) && L.ISLANDS.every((I) => inMap(I.x, I.z, I.r)));
  ok(`${id}: the chart's circle takes in its islands`, L.ISLANDS.every((I) => Math.hypot(I.x - PART_AREA[id].x, I.z - PART_AREA[id].z) < PART_AREA[id].r));
  ok(`${id}: its island ids clash with none at home, and home knows it as the same world`, L.ISLANDS.every((I) => I.id.startsWith(id + '-') && !ISLANDS.some((H) => H.id === I.id)) && O.worldOf(id) === 'home' && !!P.kinds);
}
let nan = 0, n = 0, step = 0, at = ''; for (let x = -14000; x <= 22000; x += 250) { let last = null; for (let z = -22000; z <= 12000; z += 50) { const h = field.groundAt(x, z); n++; if (!Number.isFinite(h)) nan++; if (last != null && h < -5 && last < -5 && h > -900 && ALL.every((I) => Math.hypot(x - I.x, z - I.z) > I.r * 1.6 + 2500) && Math.abs(h - last) > step) { step = Math.abs(h - last); at = `(${x}, ${z})`; } last = h; } }
ok('the floor is a number everywhere', nan === 0, `${n} places`); ok('and has no step out past the last islands where it is less than 900 m down', step < 45, `at most ${step.toFixed(0)} m in 50 m ${at}`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
