// Layout review (Phase 8): measures every building, dock, street, mark and stone against the ground it stands on, and against
// each other. Prints one line per finding; nothing here fails a build (the regression tests are tests/layout/fixes-node.mjs).
//   node --import ./tests/reef/register.mjs tests/layout/checks-node.mjs [layout.json]
import { writeFileSync } from 'node:fs';
const { collect } = await import('./collect-node.mjs');
const C = await collect(); const W = C.W, G = (x, z) => W.groundAt(x, z);
const LAT = -1.15;   // lowest spring tide (tides.js SPRING): the depth a berth or a landing has at the worst low water
const DRAUGHT = { sloop: 1.65, cutter: 1.65, schooner: 1.8, 'three-master': 1.95, dinghy: 0.8, skiff: 0.5, smack: 1.9, yacht: 2.65 };
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const out = []; const say = (sev, where, what) => { out.push({ sev, where, what }); };
// oriented rectangle corners (the game's convention: front faces (sin ry, cos ry), x = p.x + lx c + lz s, z = p.z - lx s + lz c)
const corners = (b, pad = 0) => { const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), hw = b.w / 2 + pad, hd = b.d / 2 + pad;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [b.x + lx * c + lz * s, b.z - lx * s + lz * c]); };
const toLocal = (b, x, z) => { const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), dx = x - b.x, dz = z - b.z; return [dx * c - dz * s, dx * s + dz * c]; };
function sat(A, B) {   // convex polygons overlap?
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % 4], nx = z1 - z0, nz = x0 - x1;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of A) { const d = x * nx + z * nz; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const [x, z] of B) { const d = x * nx + z * nz; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
// 1. buildings on their ground
for (const b of C.buildings) {
  let lo = Infinity, hi = -Infinity, wet = 0, n = 0;
  for (let u = -1; u <= 1.001; u += 0.25) for (let v = -1; v <= 1.001; v += 0.25) {
    const c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0), lx = u * b.w / 2, lz = v * b.d / 2, h = G(b.x + lx * c + lz * s, b.z - lx * s + lz * c);
    lo = Math.min(lo, h); hi = Math.max(hi, h); n++; if (h < 0.5) wet++;
  }
  const floor = b.y ?? hi + 0.08, ped = floor - lo, tag = `${b.town} ${b.id} (${f1(b.x)}, ${f1(b.z)})`;
  b.check = { lo, hi, floor, ped, wet: wet / n };
  if (!b.shore && wet / n > 0.05) say(wet / n > 0.3 ? 'A' : 'B', tag, `${Math.round(wet / n * 100)}% of the footprint is below 0.5 m (lowest ${f1(lo)} m): on the beach or in the sea`);
  if (ped > 1.6) say(ped > 2.6 ? 'A' : 'B', tag, `floor ${f1(floor)} m over ground as low as ${f1(lo)} m: ${f1(ped)} m of plinth on the low side`);
  if (hi - floor > 0.3 && !b.shore) say('B', tag, `ground rises ${f1(hi - floor)} m above the floor: the uphill wall is buried`);
  if (b.shore) { const front = corners(b).map(([x, z]) => G(x, z)); say('i', tag, `shore building, corner ground ${front.map(f1).join(' / ')} m, floor ${f1(floor)}`); }
}
// 2. overlaps: buildings with each other and with the fixed things that stand near them
const fixed = [
  ...C.places.filter((p) => p.cat === 'carving').map((p) => ({ name: p.name, x: p.x, z: p.z, r: 1.0 })),
  ...C.places.filter((p) => p.cat === 'dive').map((p) => ({ name: p.name + ' deck', x: p.x, z: p.z, r: 1.5 })),
  ...C.places.filter((p) => p.cat === 'home').map((p) => ({ name: p.name, x: p.x, z: p.z, r: p.name === 'Hut' ? 3.5 : 1.5 })),
  { name: 'market stall', x: 19, z: -23, r: 3 }, { name: 'Driftwood Key jetty root', x: 0.5, z: -23, r: 2 },
];
for (let i = 0; i < C.buildings.length; i++) for (let j = i + 1; j < C.buildings.length; j++) {
  const a = C.buildings[i], b = C.buildings[j]; if ((a.town === 'gull') !== (b.town === 'gull')) continue;
  if (sat(corners(a), corners(b))) say('A', `${a.town} ${a.id} / ${b.town} ${b.id}`, 'footprints overlap');
  else if (sat(corners(a, 0.6), corners(b, 0.6))) say('B', `${a.town} ${a.id} / ${b.town} ${b.id}`, 'less than 1.2 m between the walls (no room to walk between)');
}
for (const b of C.buildings) for (const f of fixed) {
  const [lx, lz] = toLocal(b, f.x, f.z);
  if (Math.abs(lx) < b.w / 2 + f.r && Math.abs(lz) < b.d / 2 + f.r) say(Math.abs(lx) < b.w / 2 && Math.abs(lz) < b.d / 2 ? 'A' : 'B', `${b.town} ${b.id} (${f1(b.x)}, ${f1(b.z)})`, `${f.name} at (${f1(f.x)}, ${f1(f.z)}) stands ${Math.abs(lx) < b.w / 2 && Math.abs(lz) < b.d / 2 ? 'inside' : 'against'} the footprint (local ${f1(lx)}, ${f1(lz)})`);
}
// 3. lines: the street and the trail
for (const L of C.lines) {
  let wet = 0, steep = 0, worst = 0;
  for (let i = 0; i < L.pts.length; i++) {
    const [x, z] = L.pts[i], g = G(x, z); if (g < 0.3) wet++;
    if (i) { const [x0, z0] = L.pts[i - 1], d = Math.hypot(x - x0, z - z0), s = Math.abs(g - G(x0, z0)) / Math.max(0.1, d); worst = Math.max(worst, s); if (s > 0.25) steep++; }
  }
  say(wet ? 'B' : 'i', L.name, `${L.pts.length} points, ${wet} below 0.3 m, steepest ${f1(worst * 100)}%, ${steep} legs over 25%`);
}
// 4. docks: depth along the end at the lowest spring tide
for (const D of C.docks) {
  const b = D.berth; if (!b) { say('i', D.name, 'no berth (a landmark dock record without a deck)'); continue; }
  const len = b.len ?? (D.home ? D.home.zroot - D.home.zend : 0), px = -b.dz, pz = b.dx;
  const prof = []; for (let a = 0; a <= len + 0.01; a += Math.max(2, len / 8)) prof.push(G(b.x0 + b.dx * a, b.z0 + b.dz * a));
  const head = []; for (const s of [-1, 1]) head.push(G(b.x0 + b.dx * (len - 1.5) + px * s * (b.w / 2 + 2.2), b.z0 + b.dz * (len - 1.5) + pz * s * (b.w / 2 + 2.2)));
  const best = Math.max(...head.map((h) => -h + LAT));
  const fits = Object.entries(DRAUGHT).filter(([, d]) => best >= d + 0.3).map(([k]) => k);
  say(best < 1.95 ? 'B' : 'i', `${D.name} (${f1(b.x0)}, ${f1(b.z0)})`, `length ${f1(len)} m, ground along it ${prof.map(f1).join(' ')}; alongside the head ${head.map(f1).join(' / ')} m, so ${f1(best)} m of water at the lowest spring tide: room for ${fits.join(', ') || 'nothing that floats'}`);
}
// 5. outposts
for (const p of C.places.filter((q) => q.cat === 'outpost')) {
  const s = p.site; if (!s) { say('A', p.name, 'no site found'); continue; }
  say(s.depth + LAT < 1 ? 'B' : 'i', `${p.name} (${p.isle})`, `jetty ${s.len} m from (${f1(s.x)}, ${f1(s.z)}) to ${f1(s.depth)} m (${f1(s.depth + LAT)} m at low springs), hut at ground ${f1(s.hut.y)} slope ${f1(s.slope)}, faces the wind ${f1(s.exposure)}`);
}
// 6. cliff-dive marks: the landing at low springs
for (const p of C.places.filter((q) => q.cat === 'dive')) {
  const d = -p.landing.g + LAT; say(d < p.need ? 'B' : 'i', p.name, `landing (${f1(p.landing.x)}, ${f1(p.landing.z)}) ground ${f1(p.landing.g)} m: ${f1(d)} m of water at low springs, needs ${f1(p.need)} m (the mark closes below that)`);
}
// 7. carvings: on dry land, at the shore, on the side that faces the destination
const ISL = Object.fromEntries(C.islands.map((I) => [I.id, I]));
for (const p of C.places.filter((q) => q.cat === 'carving')) {
  const I = ISL[p.from], T = ISL[p.to], toDest = Math.atan2(T.x - I.x, T.z - I.z), at = Math.atan2(p.x - I.x, p.z - I.z), off = Math.abs(Math.atan2(Math.sin(at - toDest), Math.cos(at - toDest))) * 180 / Math.PI;
  let sea = Infinity; for (let k = 0; k < 36; k++) { const a = k / 36 * 2 * Math.PI; for (let d = 2; d < 200; d += 2) if (G(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d) < 0) { sea = Math.min(sea, d); break; } }
  say(p.g < 0.6 || off > 75 ? 'B' : 'i', p.name, `ground ${f1(p.g)} m, ${sea} m from the sea, ${Math.round(off)} degrees round the island from the side facing ${T.name}`);
}
// 8. lamps standing in water, sea landmarks that should be at the surface
for (const p of C.places.filter((q) => q.cat === 'lamp')) if (p.g < 0.2) { const onQuay = C.town && p.x >= C.town.quay.x0 - 0.5 && p.x <= C.town.quay.x1 + 0.5 && p.z >= C.town.quay.z0 - 0.5 && p.z <= C.town.quay.z1 + 0.5; if (!onQuay) say('B', 'Gullhaven lamp', `at (${f1(p.x)}, ${f1(p.z)}) over ground ${f1(p.g)} m, not on the quay`); }
// 9. the islands' spacing
const isl = C.islands; for (const I of isl) {
  let best = null; for (const J of isl) if (J !== I) { const d = Math.hypot(I.x - J.x, I.z - J.z); if (!best || d < best.d) best = { J, d }; }
  say('i', I.name, `nearest ${best.J.name} ${f1(best.d / 1000)} km centre to centre, ${f1((best.d - I.r - best.J.r) / 1000)} km of open water between their shelves`);
}
const rank = { A: 0, B: 1, i: 2 }; out.sort((a, b) => rank[a.sev] - rank[b.sev]);
for (const o of out) console.log(o.sev, '|', o.where, '|', o.what);
console.log('errors', C.errors.join(' | ') || 'none');
if (process.argv[2]) { delete C.W; writeFileSync(process.argv[2], JSON.stringify({ ...C, findings: out }, (k, v) => (typeof v === 'function' ? undefined : v && v.isObject3D ? undefined : v))); }
