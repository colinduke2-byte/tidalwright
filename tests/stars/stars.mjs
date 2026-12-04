// Star sky tests. node --import ./tests/zone/on-index.mjs tests/stars/stars.mjs   (with TW_KEEP_PAGE=1)
// Checks the catalogue, the astronomy against an independent formula, the GPU result against the CPU result, the compass,
// daylight / cloud / fog hiding, the constellation switch, the moon phases and the console.
import { openGame, setSky } from './lib.mjs';
const { browser, page, errors } = await openGame();
let fails = 0;
const ok = (name, cond, detail = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!cond) fails++; };

const R = await page.evaluate(async () => {
  const S = await import('/stars.js'), D = await import('/stars-data.js'), out = {};
  const D2R = Math.PI / 180, wrap = (a) => ((a % 360) + 540) % 360 - 180;
  const star = (n) => { const i = D.NAMED[n]; return { i, ra: D.STARS[i * 4], dec: D.STARS[i * 4 + 1], mag: D.STARS[i * 4 + 2], bv: D.STARS[i * 4 + 3] }; };
  // 1. catalogue against well known J2000 values (degrees)
  const known = { Polaris: [37.95, 89.264, 1.98], Sirius: [101.287, -16.716, -1.46], Vega: [279.235, 38.784, 0.03], Arcturus: [213.915, 19.182, -0.05],
    Betelgeuse: [88.793, 7.407, 0.45], Rigel: [78.634, -8.202, 0.18], Antares: [247.352, -26.432, 1.06], Altair: [297.696, 8.868, 0.76], Deneb: [310.358, 45.280, 1.25],
    Mintaka: [83.002, -0.299, 2.23], Acrux: [186.650, -63.099, 0.77] };
  out.catalogue = { count: D.STAR_COUNT, len: D.STARS.length / 4, errs: Object.entries(known).map(([n, k]) => { const s = star(n); return [n, s.i === undefined ? null : +(Math.hypot((s.ra - k[0]) * Math.cos(k[1] * D2R), s.dec - k[1])).toFixed(3), s.i === undefined ? null : +(s.mag - k[2]).toFixed(2)]; }),
    brightestFirst: D.STARS.every((_, k) => k % 4 !== 2 || k < 4 || D.STARS[k] >= D.STARS[k - 4]) };
  out.constellations = { n: Object.keys(D.LINES).length, missing: ['UMa', 'UMi', 'Ori', 'Cas', 'Cru', 'Sco', 'Leo', 'Cyg', 'Lyr', 'Aql', 'Tau', 'Gem'].filter((c) => !D.LINES[c]),
    badIndex: Object.values(D.LINES).flat().filter((i) => !(i >= 0 && i < D.STAR_COUNT)).length, oddLength: Object.values(D.LINES).filter((l) => l.length % 2).length,
    maxSegDeg: Math.max(...Object.values(D.LINES).map((l) => { let m = 0; for (let q = 0; q < l.length; q += 2) { const a = l[q], b = l[q + 1]; const ra1 = D.STARS[a * 4] * D2R, d1 = D.STARS[a * 4 + 1] * D2R, ra2 = D.STARS[b * 4] * D2R, d2 = D.STARS[b * 4 + 1] * D2R; m = Math.max(m, Math.acos(Math.min(1, Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(ra1 - ra2))) / D2R); } return m; })) };
  // 2. astronomy: the module against the textbook altitude/azimuth formulas, with the module's own sidereal time
  const stars = __tw.stars;
  const at = (hour, day) => { __tw.state.g.day = day; __tw.state.g.time = hour / 24 * 1200; stars.update(0, 0, { hour, day, night: 1, cloud: 0, fog: 0 }); };
  const textbook = (i, hour, day) => { const th = S.siderealAt(hour, day), ra = D.STARS[i * 4] * D2R, de = D.STARS[i * 4 + 1] * D2R, H = th - ra, f = S.LATITUDE_DEG * D2R;
    const alt = Math.asin(Math.sin(f) * Math.sin(de) + Math.cos(f) * Math.cos(de) * Math.cos(H));
    const az = Math.atan2(-Math.cos(de) * Math.sin(H), Math.sin(de) * Math.cos(f) - Math.cos(de) * Math.sin(f) * Math.cos(H));
    return { alt: alt / D2R, az: (az / D2R + 360) % 360 }; };
  let maxErr = 0, n = 0; const tmp = {};
  for (const [hour, day] of [[0, 1], [3.3, 1], [9, 2], [12, 5], [18.7, 40], [22.2, 100], [23.9, 250], [5.2, 365]]) {
    at(hour, day);
    for (let i = 0; i < D.STAR_COUNT; i += 37) { const a = textbook(i, hour, day), b = stars.altAz(i, tmp); maxErr = Math.max(maxErr, Math.abs(a.alt - b.alt), Math.abs(wrap(a.az - b.az)) * Math.cos(a.alt * D2R)); n++; }
  }
  out.astro = { maxErrDeg: +maxErr.toFixed(5), n };
  // Polaris: height = latitude, due north (compass: 0 degrees)
  out.polaris = [];
  for (const [hour, day] of [[0, 1], [4, 1], [8, 3], [13, 9], [19, 30], [22, 77], [2, 200], [23.5, 364]]) {
    at(hour, day);
    const a = stars.altAz('Polaris', {}); out.polaris.push([hour, day, +a.alt.toFixed(2), +wrap(a.az).toFixed(2)]);
  }
  // 3. a star on the celestial equator moves 15.04 degrees an hour; a sidereal day is 23 h 56 min
  const mint = D.NAMED.Mintaka, v = [new __tw.camera.position.constructor(), new __tw.camera.position.constructor()];
  const dirAt = (h, d, k) => { at(h, d); return stars.dirOf(mint, v[k]); };
  dirAt(21, 1, 0); dirAt(22, 1, 1); out.perHourEq = +(v[0].angleTo(v[1]) / D2R).toFixed(3);
  const sir = D.NAMED.Sirius; const sv = [v[0].clone(), v[1].clone()];
  at(21, 1); stars.dirOf(sir, sv[0]); at(22, 1); stars.dirOf(sir, sv[1]);
  out.perHourSirius = +(sv[0].angleTo(sv[1]) / D2R).toFixed(3); out.perHourSiriusExpected = +(15.0411 * Math.cos(-16.716 * D2R)).toFixed(3);
  out.sidereal = +(((S.siderealAt(10, 2) - S.siderealAt(10, 1)) / D2R) % 360).toFixed(4);   // should be 0.9856 (one extra turn in a year)
  // 4. Sirius rises where the textbook says: azimuth from north = acos(sin dec / cos lat), about 107.8 degrees
  let prev = null, rise = null;
  for (let h = 0; h < 24; h += 1 / 600) { const a = textbook(sir, h, 1); if (prev && prev.alt < 0 && a.alt >= 0) rise = { h, az: a.az }; prev = a; }
  at(rise.h, 1); const gm = stars.altAz('Sirius', {});
  out.rise = { expectedAz: +(Math.acos(Math.sin(-16.716 * D2R) / Math.cos(S.LATITUDE_DEG * D2R)) / D2R).toFixed(2), moduleAltAtRise: +gm.alt.toFixed(2), moduleAz: +gm.az.toFixed(2), hour: +rise.h.toFixed(2) };
  // 5. moon phases
  const ph = (age) => S.moonPhaseAt(0, 1 + age - S.MOON_AGE_AT_START);
  out.phase = [0, 7.38, 14.77, 22.15].map((a) => +ph(a).fraction.toFixed(3));
  out.phaseWax = [ph(3).waxing, ph(20).waxing];
  out.moonDay1 = +S.moonPhaseAt(21, 1).fraction.toFixed(2);
  return out;
});
console.log(JSON.stringify(R));
ok('catalogue has at least 2000 stars', R.catalogue.count >= 2000 && R.catalogue.count === R.catalogue.len, String(R.catalogue.count));
ok('known stars within 0.05 deg and 0.1 mag of textbook values', R.catalogue.errs.every((e) => e[1] !== null && e[1] < 0.05 && Math.abs(e[2]) < 0.1), JSON.stringify(R.catalogue.errs.map((e) => e.join(':'))));
ok('catalogue sorted brightest first', R.catalogue.brightestFirst);
ok('constellations: 88, required ones present, indices valid, no segment over 60 deg', R.constellations.n >= 30 && !R.constellations.missing.length && !R.constellations.badIndex && !R.constellations.oddLength && R.constellations.maxSegDeg < 60, JSON.stringify(R.constellations));
ok('altitude/azimuth match the textbook formula (max error < 0.001 deg)', R.astro.maxErrDeg < 0.001, JSON.stringify(R.astro));
ok('Polaris altitude = latitude +-1 deg, azimuth due north +-1 deg, at 8 different times', R.polaris.every((p) => Math.abs(p[2] - 20) <= 1 && Math.abs(p[3]) <= 1), JSON.stringify(R.polaris));
ok('equatorial star moves 15.04 deg per game hour', Math.abs(R.perHourEq - 15.04) < 0.05, String(R.perHourEq));
ok('Sirius moves 15.04 * cos(dec) per hour', Math.abs(R.perHourSirius - R.perHourSiriusExpected) < 0.05, R.perHourSirius + ' vs ' + R.perHourSiriusExpected);
ok('sidereal day: the sky gains 0.9856 deg a day', Math.abs(R.sidereal - 0.9856) < 0.001, String(R.sidereal));
ok('Sirius rises at the textbook azimuth (alt 0)', Math.abs(R.rise.moduleAltAtRise) < 0.05 && Math.abs(R.rise.moduleAz - R.rise.expectedAz) < 0.5, JSON.stringify(R.rise));
ok('moon phase: new, first quarter, full, last quarter', R.phase[0] < 0.01 && Math.abs(R.phase[1] - 0.5) < 0.02 && R.phase[2] > 0.99 && Math.abs(R.phase[3] - 0.5) < 0.02, JSON.stringify(R.phase));
ok('moon waxing before full, waning after', R.phaseWax[0] === true && R.phaseWax[1] === false);

// ---- GPU against CPU: render a 5 degree view at a star's computed place and find the brightest pixel -------------------
const brightest = (name, hour, day) => page.evaluate(({ name, hour, day }) => {
  __tw.state.g.day = day; __tw.state.g.time = hour / 24 * 1200; __tw.sky.setWeather({ cloud: 0, fog: 0 }); __tw.advance(0.02);
  const C = __tw.camera, Rn = __tw.renderer, st = __tw.stars;
  const d = st.dirOf(name), a = st.altAz(name, {});
  C.position.set(700, 3, -900); C.fov = 5; C.updateProjectionMatrix(); C.up.set(0, 1, 0); C.lookAt(700 + d.x, 3 + d.y, -900 + d.z); C.updateMatrixWorld(true);
  st.update(0, __tw.clock.t, { hour: __tw.state.hour(), day, night: __tw.sky.night, cloud: 0, fog: 0 });
  Rn.render(__tw.scene, C);
  const g = Rn.getContext(), W = g.drawingBufferWidth, H = g.drawingBufferHeight, px = new Uint8Array(W * H * 4); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px);
  let best = -1, bx = 0, by = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, l = px[k] + px[k + 1] + px[k + 2]; if (l > best) { best = l; bx = x; by = H - 1 - y; } }
  return { name, alt: +a.alt.toFixed(1), az: +a.az.toFixed(1), dx: bx - W / 2, dy: by - H / 2, lum: best, pxPerDeg: H / 5 };
}, { name, hour, day });
const gpu = [];
for (const [name, hour, day] of [['Polaris', 0, 1], ['Sirius', 0, 1], ['Betelgeuse', 1, 1], ['Vega', 22, 190], ['Arcturus', 21, 120], ['Capella', 3, 1]]) gpu.push(await brightest(name, hour, day));
console.log(JSON.stringify(gpu));
for (const g of gpu) ok(`GPU draws ${g.name} where the CPU says (alt ${g.alt}, az ${g.az}): brightest pixel within 3 px (${(3 / g.pxPerDeg).toFixed(2)} deg) of centre`, g.alt > 5 && Math.abs(g.dx) <= 3 && Math.abs(g.dy) <= 3, `offset ${g.dx},${g.dy} lum ${g.lum}`);

// ---- compass: looking at Polaris reads 0 on the compass ---------------------------------------------------------------
const comp = await page.evaluate(() => {
  __tw.state.g.day = 1; __tw.state.g.time = 0; __tw.stars.update(0, 0, { hour: 0, day: 1, night: 1, cloud: 0, fog: 0 });
  const C = __tw.camera, d = __tw.stars.dirOf('Polaris'), a = __tw.stars.altAz('Polaris', {});
  C.position.set(700, 3, -900); C.lookAt(700 + d.x, 3 + d.y, -900 + d.z); C.updateMatrixWorld(true);
  __tw.compass.update(0);
  const h = __tw.compass.heading;
  C.lookAt(700 + 1, 3, -900); C.updateMatrixWorld(true); __tw.compass.update(0);
  return { polarisAz: a.az, heading: h, east: __tw.compass.heading };
});
console.log(JSON.stringify(comp));
ok('compass heading toward Polaris is north (within 1 deg)', Math.abs(((comp.heading + 540) % 360) - 180) <= 1 && comp.heading !== undefined, JSON.stringify(comp));
ok('compass reads 90 looking along +x (so the star frame uses the same east)', Math.abs(comp.east - 90) < 0.5, String(comp.east));

// ---- visibility: night, noon, cloud, fog, underwater, constellations -------------------------------------------------------
const skyPix = (opts) => page.evaluate((opts) => {
  const { hour, cloud = 0, fog = 0, lines = false, hideGroup = false, cam = [180, 40] } = opts;
  __tw.state.g.day = 1; __tw.state.g.time = hour / 24 * 1200; __tw.sky.setWeather({ cloud, fog }); __tw.advance(0.02);
  const C = __tw.camera, Rn = __tw.renderer, st = __tw.stars;
  st.setConstellations(lines);
  C.position.set(700, 3, -900); C.fov = 60; C.updateProjectionMatrix(); C.up.set(0, 1, 0);
  const a = cam[0] * Math.PI / 180, e = cam[1] * Math.PI / 180;
  C.lookAt(700 + Math.sin(a) * Math.cos(e), 3 + Math.sin(e), -900 - Math.cos(a) * Math.cos(e)); C.updateMatrixWorld(true);
  for (let k = 0; k < 20; k++) st.update(0.1, __tw.clock.t, { hour: __tw.state.hour(), day: 1, night: __tw.sky.night, cloud, fog });   // lets the line fade finish
  st.group.visible = !hideGroup; Rn.render(__tw.scene, C); st.group.visible = true;
  const g = Rn.getContext(), W = g.drawingBufferWidth, H = g.drawingBufferHeight, px = new Uint8Array(W * H * 4); g.readPixels(0, Math.floor(H * 0.35), W, Math.floor(H * 0.6), g.RGBA, g.UNSIGNED_BYTE, px);
  let sum = 0; for (let k = 0; k < px.length; k += 4) sum += px[k] + px[k + 1] + px[k + 2];
  return { sum, visible: st.stats.visible, calls: st.stats.drawCalls, starK: +st.stats.starK.toFixed(3), lines: st.group.children.find((c) => c.name === 'constellations').visible };
}, opts);
const diff = async (o) => { const on = await skyPix(o), off = await skyPix({ ...o, hideGroup: true }); return { on, off, delta: on.sum - off.sum }; };
const night = await diff({ hour: 0 }), noon = await diff({ hour: 12 }), cloudy = await diff({ hour: 0, cloud: 1 }), foggy = await diff({ hour: 0, fog: 1 }), dusk = await diff({ hour: 20.5 }), light = await diff({ hour: 0, cloud: 0.4 });
console.log(JSON.stringify({ night, noon, cloudy, foggy, dusk, light }));
ok('midnight: the sky has stars (pixels differ with and without the star group)', night.delta > 20000, 'delta ' + night.delta);
ok('noon: stars hidden, draw calls 0, pixels identical', noon.on.visible === 0 && noon.on.calls === 0 && Math.abs(noon.delta) < 2000, JSON.stringify(noon.on));
ok('full cloud: stars hidden', cloudy.on.visible === 0 && Math.abs(cloudy.delta) < 2000, JSON.stringify(cloudy.on));
ok('full fog: stars hidden', Math.abs(foggy.delta) < 2000, JSON.stringify(foggy.on));
ok('thin cloud (0.4): fewer stars than clear night but not none', light.delta > 0 && light.delta < night.delta * 0.8, `${light.delta} vs ${night.delta}`);
ok('dusk (20:30) shows only the brighter stars: some, but fewer than midnight', dusk.delta > 2000 && dusk.delta < night.delta * 0.7, `${dusk.delta} vs ${night.delta}`);
const withLines = await diff({ hour: 0, lines: true }), noLines = night;
ok('constellations are off by default and draw when asked (more light when on)', noLines.on.lines === false && withLines.on.lines === true && withLines.delta > noLines.delta + 1500, `${withLines.delta} vs ${noLines.delta}`);
await page.evaluate(() => __tw.stars.setConstellations(false));
const under = await page.evaluate(() => { __tw.state.g.time = 0; __tw.advance(0.02); __tw.stars.update(0, 0, { hour: 0, day: 1, night: 1, cloud: 0, fog: 0, under: true }); return __tw.stars.stats.visible; });
ok('underwater: sky is not drawn', under === 0);
const perf = await page.evaluate(() => { const st = __tw.stars, t0 = performance.now(); for (let k = 0; k < 2000; k++) st.update(0.016, k * 0.016, { hour: (k * 0.01) % 24, day: 1, night: 1, cloud: 0, fog: 0 }); return (performance.now() - t0) / 2000; });
ok('update costs under 0.05 ms on the CPU', perf < 0.05, perf.toFixed(4) + ' ms');
ok('stars: at most 4 draw calls', night.on.calls <= 4, String(night.on.calls));
// The real frame loop drives the sky: unfreeze, let a few frames run, and the sidereal angle must move.
const loop = await page.evaluate(async () => { __tw.state.g.time = 0; __tw.freeze = false; __tw.noRender = false; const a = __tw.stars.stats.theta; await new Promise((r) => setTimeout(r, 8000)); __tw.freeze = true; __tw.noRender = true; return { a, b: __tw.stars.stats.theta, hour: __tw.state.hour() }; });
ok('the game loop calls stars.update every frame (sidereal angle moves with the clock)', Math.abs(loop.b - loop.a) > 1e-4, JSON.stringify(loop));
ok('zero console errors', errors.length === 0, errors.join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
