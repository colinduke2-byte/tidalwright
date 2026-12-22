// The shore from afar (Phase 8, shores): node --import ./tests/zone/on-index.mjs tests/shore/far-shore.mjs
// Node only. Checks
//   1. the haze at a far island's foot (horizon.js seaBand / farHaze, the JS mirror of the shader): land at the waterline takes
//      exactly the sea's own melt, it thins smoothly with height above the SEA (no step at the eye's level, which is what cut
//      every far island off along a straight line), and the sea 2 km off keeps some water colour for a shore to stand in;
//   2. what every tile vertex near the water carries (terrain.js shoreAt): a beach where the real shore is gentle and none under
//      a cliff, the beach's own colour (black on Emberpeak, pale on the cays), surf on open shores and none in the mangroves;
//   1c. low land from afar (horizon.js LOW_LAND, Phase 14 I-06): with the real air sky.js and world.js set, a low island reads at
//      2.5 km from the helm in clear weather and is faint by 4 km; nothing changes within 1.1 km, in rain or in fog, or with the
//      switch off; and from high up over a hazed sea its foot is as soft as it was; through a long lens (photo mode) an island
//      stands off the last water by no more rows of the screen than through the game's own lens before its foot melts;
//   1b. each island's own tint and low mist from afar (horizon.js ISLE_AIR), and none of it close by;
//   3. that the streamed tiles carry it (the aShore attribute) at every size the far shore is drawn on.
import { loadField } from '../geo/field.mjs';
import { ISLANDS } from '../../atlas.js';
const { T, field } = await loadField();
const { seaBand, farHaze } = await import('../../horizon.js');
const THREE = await import('three');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- 1. the foot of a far island ----
for (const cam of [3, 12, 30]) for (const d of [600, 2000, 5000]) {
  const sea = seaBand(d, cam / d) * 0.97, foot = farHaze(d, 0, cam);
  ok(foot >= sea - 1e-9 && foot - sea <= 0.0301, `eye ${cam} m, ${d} m off: land at the waterline is hazed like the sea beside it (${foot.toFixed(3)})`);
  let mono = true, step = 0; for (let y = 0.5; y <= 120; y += 0.5) { const a = farHaze(d, y - 0.5, cam), b = farHaze(d, y, cam); if (b > a + 1e-12) mono = false; step = Math.max(step, a - b); }
  const rowM = d * 0.0012;   // about one screen row at this range (720 rows, 50 degree lens)
  let rowStep = 0; for (let y = 0; y <= 120; y += rowM) rowStep = Math.max(rowStep, farHaze(d, y, cam) - farHaze(d, y + rowM, cam));
  ok(mono && rowStep < 0.2, `eye ${cam} m, ${d} m off: the foot thins steadily with height, at most ${(rowStep * 100).toFixed(0)}% a screen row (no cut)`);
  ok(foot === 0 || Math.abs(farHaze(d, cam + 1, cam) / farHaze(d, cam - 1, cam) - farHaze(d, cam + 41, cam) / farHaze(d, cam + 39, cam)) < 1e-9, `eye ${cam} m, ${d} m off: nothing special happens at the eye's own level (the same falloff there as 40 m higher)`);
}
ok(seaBand(2000, 12 / 2000) < 0.4, `the sea 2 km off keeps its colour for a far shore to stand in (band ${seaBand(2000, 0.006).toFixed(2)}; it was 0.78)`);
ok(seaBand(4500, 12 / 4500) > 0.97 && seaBand(8000, 12 / 8000) > 0.99, 'from 4.5 km the sea melts into the horizon as before');
ok(seaBand(100, 0.001) === 0, 'no melt close by');
{ // far off, where the sea at the foot is gone (its distance haze is full), the land comes out of the mist slowly: from a tenth
  // to half of what the distance haze leaves of it (12%) takes at least five screen rows, so a faint silhouette has no bottom edge
  const d = 4500, cam = 27, rowM = d * 0.0012; let y10 = -1, y50 = -1;
  for (let y = 0; y < 300; y += 0.25) { const c = 1 - farHaze(d, y, cam, 1); if (y10 < 0 && c >= 0.012) y10 = y; if (y50 < 0 && c >= 0.06) y50 = y; }
  ok(farHaze(d, 0, cam, 1) > 0.995 && (y50 - y10) / rowM >= 5, `4.5 km off, the sea there gone: the foot comes out of the mist over ${((y50 - y10) / rowM).toFixed(1)} screen rows`);
  ok(farHaze(2000, 20, 12, 0.66) < 0.1, `2 km off by day (the sea there two thirds hazed) the mist at the foot stays low (${farHaze(2000, 20, 12, 0.66).toFixed(2)} at 20 m)`);
  ok(Math.abs(farHaze(600, 0, 3, 1) - farHaze(600, 0, 3, 0)) < 1e-9, 'close by, thick weather adds no foot mist of its own');
}

// ---- 1b. each island's own air from afar (horizon.js ISLE_AIR) ----
{
  const { isleAir, ISLE_AIR, HAZE, HAZE_GLSL } = await import('../../horizon.js');
  ok(ISLANDS.every((I) => ISLE_AIR[I.id]), 'every island has its own air in the table');
  ok(HAZE.isle.vec.length === 8 && HAZE.isleTint.vec.length === 8 && HAZE.isle.value instanceof Float32Array && HAZE.isle.value.length === 32 && HAZE.isleTint.value.length === 32 && /uniform vec4 uIsleAir\[8\]/.test(HAZE_GLSL), 'the shader gets eight islands');
  const seen = new Set();
  for (const I of ISLANDS) {
    const near = isleAir(I.x, 3, I.z, 250), far = isleAir(I.x, 0, I.z, 3000), high = isleAir(I.x, 150, I.z, 3000), off = isleAir(I.x + I.r * 1.6, 3, I.z, 3000);
    ok(near.a === 0 && near.r === 1 && near.g === 1 && near.b === 1, `${I.id}: nothing changes within 300 m`);
    ok(off.a === 0 && off.r === 1, `${I.id}: nothing beyond its reach`);
    ok(Math.abs(far.a - ISLE_AIR[I.id].mist) < 1e-6 && high.a <= far.a && far.a <= 0.5, `${I.id}: mist ${far.a.toFixed(2)} at the water, ${high.a.toFixed(2)} at 150 m`);
    seen.add([far.r, far.g, far.b].map((v) => v.toFixed(2)).join());
  }
  ok(seen.size >= 6, `the far silhouettes differ in hue (${seen.size} tints)`);
}

// ---- 1c. low land from afar (horizon.js LOW_LAND) ----
{
  const { HAZE, LOW_LAND, seaGone, HAZE_GLSL, MELT_GLSL } = await import('../../horizon.js'), { VIEW_STRETCH } = await import('../../world.js');
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
  // the air as sky.js sets it (fogNear, fogRange and hazeK of its DAY, MORNING and dusk palettes; rain and fog as applyWeather), stretched by world.js, the camera 80 m off its focus
  const air = (n, r, k, day = 1, rain = 0, fog = 0) => { const w = Math.max(fog, 0.8 * rain), near = 80 + lerp(n, 4, w), far = near + lerp(r, lerp(230, 75, fog), w) * VIEW_STRETCH;
    return { near, far, p: [Math.min(3.2, k * day * (1 + 0.7 * rain) * (1 + 1.2 * fog) * (1 + 0.12 * rain)), lerp(150, 70, fog) * (1 + 0.4 * rain), lerp(0.88, 0.985, Math.max(fog, 0.7 * rain))] }; };
  const AIR = { noon: air(90, 700, 1), 'a hazy noon': air(90, 700, 1, 1.2), morning: air(80, 650, 1.12), dusk: air(50, 520, 1.15), rain: air(90, 700, 1, 1, 1), fog: air(90, 700, 1, 1, 0, 1) };
  const thru = (h0, h1, P) => { const a = Math.max(h0, 0) / P[1], b = Math.max(h1, 0) / P[1], d = b - a; return (Math.abs(d) < 0.002 ? Math.exp(-0.5 * (a + b)) : (Math.exp(-a) - Math.exp(-b)) / d) * P[0]; };
  // how much of its own colour land y m high keeps (shared.js's toon haze block), on: LOW_LAND in force
  const zoomOf = (fov) => new THREE.PerspectiveCamera(fov, 16 / 9, 0.5, 9000).projectionMatrix.elements[5];
  const shows = (A, d, y, eye, on = true, fov = 38) => { HAZE.p.value.set(A.p[0], A.p[1], A.p[2], on ? seaGone(A.near, A.far, A.p[0], zoomOf(fov)) : 0);
    const k = (h) => ss(A.near, A.far, d * thru(eye, h, A.p)); return 1 - Math.max(k(y) * A.p[2], farHaze(d, y, eye, k(0))); };
  // the melt as it was before LOW_LAND, written out
  const was = (d, y, eye, fog) => { const sea = seaBand(d, Math.max(eye, 0.3) / d) * 0.97, gone = ss(0.85, 0.98, 1 - (1 - fog) * (1 - sea)) * ss(900, 2200, d); return (sea + (1 - sea) * gone) * Math.exp(-y / (1.5 + d * (0.006 + 0.12 * gone))); };
  const pc = (v) => (v * 100).toFixed(1);
  for (const [n, A] of Object.entries(AIR)) for (const eye of [3, 15]) console.log(`${n.padEnd(11)} eye ${String(eye).padStart(2)} m, shows (crown 12 m, land 4 m, beach 1 m) before > now:` +
    [1500, 2000, 2500, 3000, 4000, 5000].map((d) => ` ${d / 1000} km ` + [12, 4, 1].map((y) => `${pc(shows(A, d, y, eye, false))}>${pc(shows(A, d, y, eye))}`).join(' ')).join(';'));
  for (const n of ['noon', 'a hazy noon', 'morning', 'dusk']) for (const eye of [3, 15]) {
    const A = AIR[n];
    ok(shows(A, 2500, 12, eye) >= 0.115 && shows(A, 2500, 4, eye) >= 0.115 && shows(A, 2500, 1, eye) >= 0.03, `${n}, eye ${eye} m: at 2.5 km crowns and low land take no more than the air's own haze, and a hint of beach shows (${pc(shows(A, 2500, 12, eye))}, ${pc(shows(A, 2500, 4, eye))}, ${pc(shows(A, 2500, 1, eye))}%)`);
    ok(shows(A, 4000, 12, eye) < 0.05 && shows(A, 5000, 12, eye) < 0.025, `${n}, eye ${eye} m: faint by 4 km (${pc(shows(A, 4000, 12, eye))}%) and 5 km (${pc(shows(A, 5000, 12, eye))}%)`);
  }
  let same = 0, worse = 0, wet = 0, step = 0;
  for (const A of Object.values(AIR)) for (const eye of [0.5, 3, 15, 40]) for (const y of [0, 1, 4, 12, 60]) {
    for (let d = 100; d <= 1100; d += 50) same = Math.max(same, Math.abs(shows(A, d, y, eye) - shows(A, d, y, eye, false)));
    for (let d = 100, last = null; d <= 9000; d += 25) { const v = shows(A, d, y, eye); worse = Math.max(worse, shows(A, d, y, eye, false) - v); if (last !== null) step = Math.max(step, v - last); last = v;
      if (A === AIR.rain || A === AIR.fog) wet = Math.max(wet, Math.abs(v - shows(A, d, y, eye, false))); }
  }
  ok(same === 0, 'nothing changes within 1.1 km');
  ok(wet === 0, 'nothing changes in rain or fog: they hide a low island as before');
  ok(worse < 1e-9, 'nowhere is land hazier than it was');
  ok(step < 1e-3, `land only fades with distance (it never comes back by more than ${pc(step)}%)`);
  let off = 0; HAZE.p.value.set(1, 150, 0.88, 0); for (const eye of [3, 15, 30]) for (const f of [0, 0.5, 0.9, 1]) for (let d = 200; d < 7000; d += 90) for (const y of [0, 2, 9, 70]) off = Math.max(off, Math.abs(farHaze(d, y, eye, f) - was(d, y, eye, f)));
  ok(off < 1e-12, 'with no sea line given (uHazeP.w 0: LOW_LAND.on false) the melt is the one of before');
  LOW_LAND.on = false; ok(seaGone(170, 3110, 1) === 0, 'LOW_LAND.on = false gives no sea line'); LOW_LAND.on = true;
  // a cut-out over pale sea is what the tall melt is for: from 40 m up at dusk the last water and a foot 3 km off are 19 rows apart, and the melt there is the old one
  { const A = AIR.dusk; ok(Math.abs(shows(A, 3000, 12, 40) - shows(A, 3000, 12, 40, false)) < 1e-9, 'from 40 m up at dusk a low island 3 km off keeps the tall soft foot'); }
  { // the lens: gap is an angle made for the game's own 38 degrees; a longer lens shrinks it, a wider one leaves it
    const line = (A) => (A.near + 0.713 * (A.far - A.near)) / A.p[0], share = (fov) => 2 * (seaGone(170, 3110, 1, zoomOf(fov)) % 1);
    ok(share(38) > 0.9999 && share(55) === 1 && share(100) === 1 && 2 * (seaGone(170, 3110, 1) % 1) === 1, 'the game\'s own lens and every wider one keep the whole gap');
    // as it was before the lens came in, written out (gap whole, the sea line not rounded to a metre)
    const plain = (A, d, y, eye) => { const w = line(A), k = (h) => ss(A.near, A.far, d * thru(eye, h, A.p)), fog = k(0), sea = seaBand(d, Math.max(eye, 0.3) / d) * 0.97, gone = ss(0.85, 0.98, 1 - (1 - fog) * (1 - sea)) * ss(900, 2200, d), L = LOW_LAND;
      const tall = gone * (1 - ss(...L.from, d) * (1 - ss(...L.ramp, d)) * (1 - ss(...L.gap, Math.max(eye, 0.3) * (1 / w - 1 / d))) * (1 - ss(...L.thick, A.p[2])));
      return 1 - Math.max(k(y) * A.p[2], (sea + (1 - sea) * gone) * Math.exp(-y / (1.5 + d * (0.006 + 0.12 * tall)))); };
    let moved = 0; for (const A of Object.values(AIR)) for (const fov of [38, 45, 55, 75]) for (const eye of [3, 8, 15, 22]) for (const y of [0, 1, 4, 12, 60]) for (let d = 100; d <= 7000; d += 50) moved = Math.max(moved, Math.abs(shows(A, d, y, eye, true, fov) - plain(A, d, y, eye)));
    ok(moved < 1e-3, `at 38 to 75 degrees, eye 3 to 22 m, nothing moves (at most ${(moved * 100).toFixed(3)}%)`);
    // how much of the low melt is left (1: the foot stands on the sea, 0: the tall soft foot), by how many screen rows (720) of pale band lie under the foot
    const lowPart = (A, d, eye, fov) => { const s = shows(A, d, 4, eye, true, fov), a = shows(A, d, 4, eye, false), P = HAZE.p.value; P.w = 0; const dist = ss(...LOW_LAND.from, d) * (1 - ss(...LOW_LAND.ramp, d)); return dist ? { s, a } : null; };
    const rows = (A, d, eye, fov) => eye * (1 / line(A) - 1 / d) / (2 * Math.tan(fov * Math.PI / 360) / 720);
    for (const n of ['noon', 'dusk']) console.log(`${n}, land 4 m high 2.5 and 3 km off, rows of pale band under it: colour left:` + [38, 24, 15, 12].map((f) => ` ${f} deg ` + [15, 22].map((e) => [2500, 3000].map((d) => `${rows(AIR[n], d, e, f).toFixed(1)}: ${pc(shows(AIR[n], d, 4, e, true, 38))}>${pc(shows(AIR[n], d, 4, e, true, f))}`).join(' ')).join(' ')).join(';'));
    let cut = 0, far = 0; for (const A of Object.values(AIR)) for (const fov of [38, 30, 24, 15, 12]) for (const eye of [3, 8, 15, 22, 40, 80]) for (let d = 1650; d <= 5000; d += 50) if (rows(A, d, eye, fov) > 10) { far++; const q = lowPart(A, d, eye, fov); if (q) cut = Math.max(cut, q.s - q.a); }
    ok(far > 100 && cut < 1e-9, `through any lens a foot more than 10 rows over the last water is the tall soft one (${far} places)`);
    const A = AIR.dusk; const under = rows(A, 3000, 15, 15); ok(under <= 10 || shows(A, 3000, 4, 15, true, 15) < 0.4 * shows(A, 3000, 4, 15, true, 38), `${under.toFixed(1)} rows of pale band under it (10 and fewer: it stands on water you can see, so it stays); at 15 degrees a low shore 3 km off at dusk melts away instead of hovering (${pc(shows(A, 3000, 4, 15, true, 38))} > ${pc(shows(A, 3000, 4, 15, true, 15))}%)`);
    ok(Math.abs(shows(AIR.noon, 2300, 4, 3, true, 15) - shows(AIR.noon, 2300, 4, 3)) < 1e-3, 'where the sea still reaches the shore (2.3 km at noon, from the helm) a long lens changes nothing');
  }
{ // the shader's own text, run as JS, against farHaze (and what landproxy.js and the toon haze both draw with)
    const js = MELT_GLSL.replace(/uniform vec4 uHazeP;/, '').replace(/float (tw\w+)\(([^)]*)\) \{/g, (m, n, a) => `function ${n}(${a.replace(/float /g, '')}) {`).replace(/\bfloat /g, 'let ');
    const melt = new Function('uHazeP', 'smoothstep', 'mix', 'max', 'abs', 'exp', 'floor', 'fract', `${js}\nreturn twFootMelt;`)(HAZE.p.value, ss, lerp, Math.max, Math.abs, Math.exp, Math.floor, (v) => v - Math.floor(v)); let diff = 0, n = 0;
    for (const A of Object.values(AIR)) for (const fov of [38, 15]) { HAZE.p.value.set(...A.p, seaGone(A.near, A.far, A.p[0], zoomOf(fov))); for (const eye of [0.2, 3, 15, 40]) for (const f of [0, 0.6, 0.95, 1]) for (let d = 150; d < 8000; d += 130) for (const y of [0, 3, 12, 90]) { diff = Math.max(diff, Math.abs(melt(d, y, eye, f) - farHaze(d, y, eye, f))); n++; } }
    ok(diff < 1e-9 && HAZE_GLSL.includes(MELT_GLSL), `the shader's melt is the one tested here (${n} points)`);
    const land = await (await import('fs')).promises.readFile(new URL('../../landproxy.js', import.meta.url), 'utf8');
    ok(land.includes('${MELT_GLSL}') && land.includes('twFootMelt(d, vW.y, eye'), 'the mirrored land (landproxy.js) fades by the same melt');
  }
  HAZE.p.value.set(1, 150, 0.9, 0);
}

// ---- 2. what the shore looks like, per island ----
const out = new Uint8Array(4), lum = (o) => { const r = (o[0] / 255) ** 2, g = (o[1] / 255) ** 2, b = (o[2] / 255) ** 2; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const rows = {};
for (const I of ISLANDS.filter((q) => q.kind !== 'home')) {
  const R = { n: 0, beach: 0, surf: 0, lum: 0, found: 0 };
  for (let a = 0; a < 360; a += 3) {
    const dx = Math.sin(a * Math.PI / 180), dz = Math.cos(a * Math.PI / 180);
    let r = I.r * 1.5; while (r > 0 && field.meshHeight(I.x + dx * r, I.z + dz * r) < 0) r -= 4;   // the outer shore on this bearing
    if (r <= 0) continue;
    for (const cell of [8, 32]) {   // as a tile of that cell size would ask, from a vertex a little inland
      const x = I.x + dx * (r - cell * 0.4), z = I.z + dz * (r - cell * 0.4), h = field.meshHeight(x, z);
      const gx = (field.meshHeight(x + cell, z) - field.meshHeight(x - cell, z)) / (2 * cell), gz = (field.meshHeight(x, z + cell) - field.meshHeight(x, z - cell)) / (2 * cell);
      T.shoreAt(field, x, z, h, gx, gz, Math.hypot(gx, gz), cell, out, 0); R.n++;
      if (out[0] + out[1] + out[2] + out[3] === 0) continue;
      R.found++; R.beach += Math.floor(out[3] / 4) / 63; R.surf += (out[3] % 4) / 3; R.lum += lum(out);
    }
  }
  R.beach /= R.found || 1; R.surf /= R.found || 1; R.lum /= R.found || 1; rows[I.id] = R;
  console.log(`${I.id.padEnd(10)} shore found at ${R.found}/${R.n} vertices  beach ${R.beach.toFixed(2)}  surf ${R.surf.toFixed(2)}  beach colour luminance ${R.lum.toFixed(3)}`);
  ok(R.found > R.n * 0.6, `${I.id}: the waterline is found from most vertices beside it`);
}
ok(rows.volcano.lum < 0.12, 'Emberpeak: the beach is black sand');
ok(rows.cays.lum > 0.5 && rows.atoll.lum > 0.5, 'Lantern Cays and Palm Ring: the beach is pale sand');
ok(rows.cays.beach > 0.6 && rows.atoll.beach > 0.45, 'the cays and the atoll are mostly beach');
ok(rows.mangrove.surf < 0.01, 'Tangle Isles: no surf among the mangroves');
ok(rows.volcano.surf > 0.5 && rows.whalebone.surf > 0.5 && rows.kelprock.surf > 0.5, 'open shores carry surf');
{ // under Gullhaven's cliffs there is surf but no beach; in its harbour bay there is a beach
  const I = ISLANDS.find((q) => q.id === 'cliffs'); let cliff = 0, cliffN = 0, bay = 0;
  for (let a = 0; a < 360; a += 2) {
    const dx = Math.sin(a * Math.PI / 180), dz = Math.cos(a * Math.PI / 180);
    let r = I.r * 1.5; while (r > 0 && field.meshHeight(I.x + dx * r, I.z + dz * r) < 0) r -= 3;
    const top = field.meshHeight(I.x + dx * (r - 30), I.z + dz * (r - 30)), x = I.x + dx * (r - 4), z = I.z + dz * (r - 4), h = field.meshHeight(x, z);
    const gx = (field.meshHeight(x + 8, z) - field.meshHeight(x - 8, z)) / 16, gz = (field.meshHeight(x, z + 8) - field.meshHeight(x, z - 8)) / 16;
    T.shoreAt(field, x, z, h, gx, gz, Math.hypot(gx, gz), 8, out, 0);
    const b = Math.floor(out[3] / 4) / 63;
    if (top > 25) { cliffN++; cliff += b; } else if (top < 5) bay = Math.max(bay, b);
  }
  ok(cliffN > 20 && cliff / cliffN < 0.1, `Gullhaven: no beach under the cliffs (mean ${(cliff / Math.max(1, cliffN)).toFixed(2)} over ${cliffN} bearings)`);
  ok(bay > 0.6, `Gullhaven: a beach where the shore is low (${bay.toFixed(2)})`);
}
{ // away from any shore a vertex carries nothing
  T.shoreAt(field, 3000, 1200, field.meshHeight(3000, 1200), 0.01, 0, 0.01, 32, out, 0); ok(out[3] === 0, 'open sea: nothing');
  const V = ISLANDS.find((q) => q.id === 'volcano'); T.shoreAt(field, V.x, V.z, field.meshHeight(V.x, V.z), 0.3, 0, 0.3, 32, out, 0); ok(out[3] === 0, 'the top of Emberpeak: nothing');
}

// ---- 3. the tiles carry it ----
{
  const mat = { onBeforeCompile: null, needsUpdate: false }, parent = new THREE.Group();
  const tiles = T.createTerrainTiles({ field, material: mat, parent });
  const V = ISLANDS.find((q) => q.id === 'volcano');
  tiles.prime({ x: V.x + 900, y: 12, z: V.z }, 20000);
  let withShore = 0, total = 0, marked = 0; const sizes = new Set();
  for (const m of tiles.group.children) { if (m.name !== 'tile') continue; total++; const a = m.geometry.attributes.aShore; if (!a) continue; let n = 0; for (let i = 3; i < a.array.length; i += 4) if (a.array[i]) n++; if (n) { withShore++; marked += n; sizes.add(m.userData.node.size); } }
  console.log(`tiles: ${total} built, ${withShore} carry a shore (${marked} vertices), sizes ${[...sizes].sort((a, b) => a - b).join(', ')} m`);
  ok(tiles.group.children.every((m) => m.name !== 'tile' || (m.geometry.attributes.aShore && m.geometry.attributes.aShore.normalized && m.geometry.attributes.aShore.itemSize === 4)), 'every tile has the aShore attribute (four normalised bytes)');
  ok(withShore >= 3 && sizes.size >= 2, 'tiles of several sizes along Emberpeak carry its shore');
  // the shader patch is installed and compiles its pieces in
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>' };
  mat.onBeforeCompile(sh, null);
  ok(sh.vertexShader.includes('aShore') && sh.fragmentShader.includes('twFsNoise') && sh.fragmentShader.includes('uFsPx') && sh.uniforms.uFsNear && sh.uniforms.uWet, 'the terrain shader draws the far shore (and still the wet sand)');
  ok(T.FAR_SHORE.near[0] >= 100, 'nothing is added close by (the real beach is there)');
  tiles.dispose();
  // a region switch makes fresh tiles on the same material (world.js setRegion): the patch goes in once, or the program fails to link
  const again = T.createTerrainTiles({ field, material: mat, parent }), again2 = T.createTerrainTiles({ field, material: mat, parent });
  const sh2 = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>' };
  mat.onBeforeCompile(sh2, null);
  const count = (s, w) => s.split(w).length - 1;
  ok(count(sh2.fragmentShader, 'float twWetK') === 1 && count(sh2.fragmentShader, 'varying vec2 vTwShoreK') === 1 && count(sh2.vertexShader, 'attribute vec4 aShore') === 1,
    `three sets of tiles on one material patch its shader once (twWetK ${count(sh2.fragmentShader, 'float twWetK')}, vTwShoreK ${count(sh2.fragmentShader, 'varying vec2 vTwShoreK')})`);
  again.dispose(); again2.dispose();
}
console.log(fails ? `${fails} check(s) failed` : 'far shore: all checks pass');
process.exit(fails ? 1 : 0);
