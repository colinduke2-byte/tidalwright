// The one sea's layout (oneworld.js), checked: node tests/oneworld/layout-node.mjs [grid.bin]   (no browser, about 20 s)
//   1. the home waters are bit for bit the home sea of today   2. the far land is the packages' own land, moved
//   3. no two islands' land or shape rings overlap             4. gaps shore to shore and the depth along each crossing
//   5. races, wrecks, landmarks and trading routes keep clear water   6. what can be seen from where
import { readFileSync, writeFileSync } from 'node:fs';
import { T, O, L, A, field, homeField, ALL } from './lib.mjs';
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${w ? '  ' + w : ''}`); };
const S = T.seabed;
// 1
let n = 0, bad = 0, worst = 0, at = null;
for (let x = -8000; x <= 8000; x += 40) for (let z = -8000; z <= 8000; z += 40) { if (L.homeOut(x, z) > 0) continue; n++; const d = Math.abs(field.meshHeight(x, z) - homeField.meshHeight(x, z)); if (d > 1e-9) { bad++; if (d > worst) { worst = d; at = [x, z]; } } }
ok('the home waters are unchanged', bad === 0, `${n} places, ${bad} differ, worst ${worst.toFixed(1)} m at ${at}`);
// 2 the package's own field against the moved land
const pk = {};
for (const [r, ids] of Object.entries(O.PARTS)) {
  const lay = await import(`../../regions/${r}/layout.js`), sb = await import(`../../regions/${r}/seabed.js`), ks = {};
  for (const I of lay.ISLANDS) ks[I.kind] = await import(`../../regions/${r}/islands/${I.kind}.js`);
  const f = T.createField({ kinds: ks, islands: lay.ISLANDS, seabed: sb.seabed, zones: lay.ZONES, mods: false });
  for (const id of ids) {
    const I = lay.ISLANDS.find((q) => q.id === id), P = O.PLACE[id]; let m = 0, wrong = 0, wd = 0, ll = 0, wl = 0;
    for (let x = I.x - I.r * 1.6; x <= I.x + I.r * 1.6; x += I.r / 60) for (let z = I.z - I.r * 1.6; z <= I.z + I.r * 1.6; z += I.r / 60) {
      if (Math.hypot(x - I.x, z - I.z) > I.r * 1.6 || O.FAR_ISLANDS.some((Q) => Q.id !== id && Math.hypot(x + P.x - Q.x, z + P.z - Q.z) < Q.r * 1.6 && Q.r < I.r)) continue;   // (not the smaller neighbour that now stands in its reach)
      const a = f.meshHeight(x, z), b = field.meshHeight(x + P.x, z + P.z);
      if (a > -8) { m++; const d = Math.abs(a - b); if (d > 0.05) wrong++; wd = Math.max(wd, d); } if (a > 0 !== b > 0 && Math.abs(a - b) > 0.05) wl++; }
    ok(`${id}: land and shallows (above -8 m) as made`, wrong / Math.max(1, m) < 0.01 && wl < 3, `${m} places, ${wrong} differ, worst ${wd.toFixed(2)} m, ${wl} change between land and water`);
  }
}
// shore outlines: land samples of each island
const land = {};
for (const I of ALL) { const R = I.r * 1.3, st = I.kind === 'ringatoll' ? 14 : Math.max(12, I.r / 60), P = []; if (I.id === 'home') { for (let a = 0; a < 40; a++) P.push([Math.sin(a) * 150, Math.cos(a) * 150]); land.home = P; continue; }
  for (let x = I.x - R; x <= I.x + R; x += st) for (let z = I.z - R; z <= I.z + R; z += st) if (Math.hypot(x - I.x, z - I.z) < R && field.meshHeight(x, z) > 0) P.push([x, z, field.meshHeight(x, z)]); land[I.id] = P; }
const gap = (a, b) => { let d = Infinity, p; for (const q of land[a]) for (const r of land[b]) { const e = (q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2; if (e < d) { d = e; p = [q, r]; } } return { d: Math.sqrt(d), p }; };
// 3
for (let i = 0; i < ALL.length; i++) for (let j = i + 1; j < ALL.length; j++) { const a = ALL[i], b = ALL[j], d = Math.hypot(a.x - b.x, a.z - b.z) - 1.6 * (a.r + b.r); if (d < 0) console.log(`NOTE  shape rings touch: ${a.id} and ${b.id} by ${-d | 0} m`); }
// 4
const min = (m) => (m / 4.9 / 60).toFixed(1), home = A.ISLANDS.map((I) => I.id), farIds = O.FAR_ISLANDS.map((I) => I.id);
console.log('\ngaps, land to land (minutes for the cutter at 4.9 m/s):');
for (const f of farIds) console.log('  ' + f.padEnd(18) + [...home, ...farIds.filter((q) => q !== f)].map((h) => ({ h, ...gap(f, h) })).sort((a, b) => a.d - b.d).slice(0, 5).map((g) => `${g.h} ${(g.d / 1000).toFixed(2)} km (${min(g.d)})`).join(', '));
console.log('\ndepth along each crossing (land to land, nearest points): shallowest and deepest between 150 m off each end');
for (const [a, b] of [['north-longfjord', 'cliffs'], ['north-skerries', 'cliffs'], ['north-skerries', 'kelprock'], ['north-skerries', 'north-longfjord'], ['coral-ringwater', 'cays'], ['coral-ringwater', 'mangrove'], ['coral-shearwater', 'mangrove'], ['coral-shearwater', 'whalebone'], ['coral-shearwater', 'coral-ringwater']]) {
  const g = gap(a, b), [p, q] = g.p; let hi = -1e9, lo = 1e9; for (let s = 150; s < g.d - 150; s += 10) { const h = field.meshHeight(p[0] + (q[0] - p[0]) * s / g.d, p[1] + (q[1] - p[1]) * s / g.d); hi = Math.max(hi, h); lo = Math.min(lo, h); }
  console.log(`  ${a} to ${b}: ${(g.d / 1000).toFixed(2)} km, ${(-hi).toFixed(0)} to ${(-lo).toFixed(0)} m deep`); }
// 5
const J = JSON.parse(readFileSync(new URL('../../layout.json', import.meta.url), 'utf8')), farD = (x, z) => { const d = O.partDistance(x, z); return Math.min(d.north, d.coral); };
{ let w = Infinity, who; for (const p of J.places) { const d = farD(p.x, p.z); if (d < w) { w = d; who = p.name; } ok.q = Math.max(ok.q || 0, L.homeOut(p.x, p.z)); }
  ok('every home place (125) is over 1.5 km from any far shore and inside the unchanged waters', w > 1500 && ok.q === 0, `nearest ${who}, ${w | 0} m; furthest outside ${ok.q | 0} m`); }
const { WRECKS } = await import('../../regions/home/wrecks.js'); ok('the home wrecks keep over 3 km from the far shores', WRECKS.every((w) => farD(w.x, w.z) > 3000), WRECKS.map((w) => `${w.id} ${farD(w.x, w.z) | 0}`).join(', '));
const { COURSES } = await import('../../regatta.js'); for (const c of COURSES) { const m = c.marks.map((q) => farD(q.x, q.z)); ok(`race ${c.id}: marks over 1.5 km from far shores`, Math.min(...m) > 1500, `${Math.min(...m) | 0} m`); }
for (const W of O.FAR_WRECKS) console.log(`  far wreck ${W.id}: ${(-field.meshHeight(W.x, W.z)).toFixed(1)} m deep`);
for (const [k, h] of Object.entries(O.HARBOURS)) { const g = field.meshHeight(h.x, h.z); ok(`harbour ${k} floats a keel boat`, g < -4, `${(-g).toFixed(1)} m`); }
// 6 sight lines: how high the land stands (degrees) from a deck 3 m up, and how much of it other land hides (the curve of the sea is not drawn)
console.log('\nsight: apparent height of far land from the water (degrees; a fist at arm\'s length is about 10)');
for (const [k, h] of Object.entries(O.HARBOURS)) console.log('  ' + k.padEnd(11) + farIds.map((f) => { let e = 0, d = 0; for (const [x, z, y] of land[f]) { const r = Math.hypot(x - h.x, z - h.z), a = (y - 3) / Math.max(r, 50); if (a <= e) continue; let clear = true; for (let s = 60; s < r - 60 && clear; s += 60) if (field.meshHeight(h.x + (x - h.x) * s / r, h.z + (z - h.z) * s / r) > 3 + a * s) clear = false; if (clear) { e = a; d = r; } } return `${f.split('-')[1]} ${(e * 57.3).toFixed(2)} (${(d / 1000).toFixed(1)} km)`; }).join('  '));
for (const f of farIds) console.log(`  top of ${f}: ${Math.max(...land[f].map((p) => p[2])).toFixed(0)} m`);
if (process.argv[2]) { const N = 820, a = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) a[j * N + i] = field.meshHeight(-10000 + i * 34, -17000 + j * 34); writeFileSync(process.argv[2], a); }
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
