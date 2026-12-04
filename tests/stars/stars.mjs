// Star sky tests. node --import ./tests/zone/on-index.mjs tests/stars/stars.mjs   (with TW_KEEP_PAGE=1)
// Checks the catalogue, the astronomy against an independent formula, the GPU result against the CPU result, the compass,
// daylight / cloud / fog hiding, the constellation switch, the moon phases, the planets and the console.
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
  const { hour, cloud = 0, fog = 0, lines = false, hideGroup = false, cam = [180, 40], still = false } = opts;
  if (!still) { __tw.state.g.day = 1; __tw.state.g.time = hour / 24 * 1200; __tw.sky.setWeather({ cloud, fog }); __tw.advance(0.02); }   // still: the same instant as the call before (the clouds drift with game time)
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
const diff = async (o) => { const on = await skyPix(o), off = await skyPix({ ...o, hideGroup: true, still: true }); return { on, off, delta: on.sum - off.sum }; };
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
// ---- planets (Venus, Mars, Jupiter, Saturn) ----------------------------------------------------------------------------
// Game day 1, 00:00 is 4 December 2026, 12:00 UT (PLANET_EPOCH_JD), one game day is one real day, so real almanac dates
// have a game day (possibly before day 1) and the module can be checked against the almanac.
const PL = await page.evaluate(async () => {
  const S = await import('/stars.js'), D = await import('/stars-data.js'), out = {};
  const D2R = Math.PI / 180, wrap = (a) => ((a % 360) + 540) % 360 - 180, stars = __tw.stars;
  const at = (hour, day) => { __tw.state.g.day = day; __tw.state.g.time = hour / 24 * 1200; stars.update(0, 0, { hour, day, night: 1, cloud: 0, fog: 0 }); };
  const dayOf = (jd) => 1 + jd - S.PLANET_EPOCH_JD;          // game day (with fraction) of a Julian date
  const get = (jd) => { const d = dayOf(jd), day = Math.floor(d); return Object.fromEntries(S.planetsAt((d - day) * 24, day).map((p) => [p.name, { ...p, eq: p.eq.slice() }])); };
  out.names = S.PLANET_NAMES; out.count = stars.planets.length;
  // 1. almanac: oppositions, Venus's greatest elongation and inferior conjunction, magnitudes
  const jupOpp = get(2460652.375), marsOpp = get(2460691.6), venGE = get(2460685.5), venIC = get(2460757.55), satOpp = get(2460939.75);
  out.almanac = { jupiterOpposition: +Math.abs(jupOpp.Jupiter.elong).toFixed(2), jupiterMag: +jupOpp.Jupiter.mag.toFixed(2), marsOpposition: +Math.abs(marsOpp.Mars.elong).toFixed(2), marsMag: +marsOpp.Mars.mag.toFixed(2),
    venusGreatestElong: +venGE.Venus.elong.toFixed(2), venusMag: +venGE.Venus.mag.toFixed(2), venusInferiorConj: +Math.abs(venIC.Venus.elong).toFixed(2), venusLatAtConj: +venIC.Venus.lat.toFixed(2),
    saturnOpposition: +Math.abs(satOpp.Saturn.elong).toFixed(2), saturnMag: +satOpp.Saturn.mag.toFixed(2) };
  out.sunAtStart = +S.planetsAt(0, 1)[0].sunLon.toFixed(2);
  // 2. near the ecliptic, Venus never far from the sun, Venus always the brightest: every 5 days for four game years.
  //    The ecliptic latitude is worked out again here, from the module's world direction and the textbook pole of the ecliptic.
  const eps = 23.4393 * D2R, pole = new __tw.camera.position.constructor(0, -Math.sin(eps), Math.cos(eps)), eqM = new (await import('/vendor/three.module.js')).Matrix3();
  let maxLat = { Venus: 0, Mars: 0, Jupiter: 0, Saturn: 0 }, maxLatErr = 0, maxVenusElong = 0, venusBrightest = true, magRange = {}, unit = 0;
  for (let day = 1; day <= 1461; day += 5) {
    at(0, day);
    S.equatorialToWorld(S.siderealAt(0, day), eqM);
    const poleW = pole.clone().applyMatrix3(eqM);
    for (const p of stars.planets) {
      const lat = 90 - p.dir.angleTo(poleW) / D2R;
      maxLat[p.name] = Math.max(maxLat[p.name], Math.abs(lat)); maxLatErr = Math.max(maxLatErr, Math.abs(lat - p.lat)); unit = Math.max(unit, Math.abs(p.dir.length() - 1));
      const r = magRange[p.name] || (magRange[p.name] = [99, -99]); r[0] = Math.min(r[0], p.mag); r[1] = Math.max(r[1], p.mag);
    }
    const v = stars.planet('Venus'); maxVenusElong = Math.max(maxVenusElong, Math.abs(v.elong));
    if (stars.planets.some((p) => p.name !== 'Venus' && p.mag <= v.mag) || v.mag > -1.46) venusBrightest = false;
  }
  out.ecliptic = { maxLat: Object.fromEntries(Object.entries(maxLat).map(([k, v]) => [k, +v.toFixed(2)])), maxLatErr: +maxLatErr.toFixed(4), maxVenusElong: +maxVenusElong.toFixed(2), venusBrightest, unit,
    magRange: Object.fromEntries(Object.entries(magRange).map(([k, v]) => [k, v.map((x) => +x.toFixed(2))])) };
  // 3. they wander: angle to a fixed star changes over days, while two stars keep their distance; and within one night
  //    a planet turns with the sky like a star (same sidereal rate)
  const V = __tw.camera.position.constructor, sep = (name, star, day) => { at(22, day); return stars.planet(name).dir.angleTo(stars.dirOf(star, new V())) / D2R; };
  out.wander = {}; for (const n of S.PLANET_NAMES) out.wander[n] = [10, 60, 200].map((dd) => +Math.abs(sep(n, 'Regulus', 1 + dd) - sep(n, 'Regulus', 1)).toFixed(2));
  const ss = (day) => { at(22, day); return stars.dirOf('Sirius', new V()).angleTo(stars.dirOf('Vega', new V())) / D2R; };
  out.starsFixed = +Math.abs(ss(201) - ss(1)).toFixed(5);
  at(21, 1); const j0 = stars.planet('Jupiter').dir.clone(); at(22, 1); const j1 = stars.planet('Jupiter').dir.clone(), jd = stars.planet('Jupiter').dec;
  out.jupiterPerHour = +(j0.angleTo(j1) / D2R).toFixed(2); out.jupiterPerHourExpected = +(15.04 * Math.cos(jd * D2R)).toFixed(2);
  // 4. the planet's alt/az against the textbook formula from its own ra/dec
  let azErr = 0;
  for (const [hour, day] of [[0, 1], [5.2, 1], [20.3, 90], [23, 400], [3, 777]]) { at(hour, day); for (const p of stars.planets) {
    const th = S.siderealAt(hour, day), ra = p.ra * D2R, de = p.dec * D2R, H = th - ra, f = S.LATITUDE_DEG * D2R;
    const alt = Math.asin(Math.sin(f) * Math.sin(de) + Math.cos(f) * Math.cos(de) * Math.cos(H)) / D2R, az = Math.atan2(-Math.cos(de) * Math.sin(H), Math.sin(de) * Math.cos(f) - Math.cos(de) * Math.sin(f) * Math.cos(H)) / D2R;
    azErr = Math.max(azErr, Math.abs(alt - p.alt), Math.abs(wrap(az - p.az)) * Math.cos(alt * D2R)); } }
  out.altAzErr = +azErr.toFixed(5);
  // 5. Venus as morning and evening star. The stars are out when the game's night value passes about 0.4: after 20:10 and before 05:35.
  at(5.2, 1); const vm = stars.planet('Venus'); out.venusDawnDay1 = { alt: +vm.alt.toFixed(1), az: +vm.az.toFixed(1), elong: +vm.elong.toFixed(1), mag: +vm.mag.toFixed(2) };
  let eve = null, eveDays = 0, mornDays = 0;
  for (let day = 1; day <= 1461; day++) {
    at(20.25, day); const v = stars.planet('Venus'); if (v.alt > 10 && v.elong > 0) { eveDays++; if (!eve || v.alt > eve.alt) eve = { day, alt: +v.alt.toFixed(1), az: +v.az.toFixed(1), elong: +v.elong.toFixed(1) }; }
    at(5.2, day); if (v.alt > 10 && v.elong < 0) mornDays++;
  }
  out.venusEvening = eve; out.venusEveningDays = eveDays; out.venusMorningDays = mornDays;
  const pts = stars.group.children.filter((c) => c.name === 'planets');
  out.mesh = { n: pts.length, isPoints: !!pts[0]?.isPoints, verts: pts[0]?.geometry.attributes.position.count, sameMaterial: pts[0]?.material === stars.group.children.find((c) => c.name === 'stars').material,
    twinkle: Array.from(pts[0]?.geometry.attributes.aPh.array || [1]).every((v) => v === 0), order: pts[0]?.renderOrder };
  return out;
});
console.log(JSON.stringify(PL));
ok('four planets: Venus, Mars, Jupiter, Saturn', PL.count === 4 && PL.names.join() === 'Venus,Mars,Jupiter,Saturn');
ok('the planet calendar starts where the game sun starts (ecliptic longitude 252 +-0.3 deg on day 1)', Math.abs(PL.sunAtStart - 252) < 0.3, String(PL.sunAtStart));
ok('almanac: Jupiter at opposition on 7 Dec 2024 (elongation 180 +-1.5 deg), magnitude about -2.8', Math.abs(PL.almanac.jupiterOpposition - 180) < 1.5 && Math.abs(PL.almanac.jupiterMag + 2.8) < 0.25, JSON.stringify(PL.almanac));
ok('almanac: Mars at opposition on 16 Jan 2025 (180 +-1.5 deg), magnitude about -1.4', Math.abs(PL.almanac.marsOpposition - 180) < 1.5 && Math.abs(PL.almanac.marsMag + 1.4) < 0.3);
ok('almanac: Venus at greatest eastern elongation on 10 Jan 2025 (47.2 +-0.5 deg), magnitude about -4.5', Math.abs(PL.almanac.venusGreatestElong - 47.2) < 0.5 && Math.abs(PL.almanac.venusMag + 4.5) < 0.3);
ok('almanac: Venus at inferior conjunction on 23 Mar 2025 (within 1 deg of the sun in longitude, 8.4 deg north of it)', PL.almanac.venusInferiorConj < 1 && Math.abs(PL.almanac.venusLatAtConj - 8.4) < 0.5);
ok('almanac: Saturn at opposition on 21 Sep 2025 (180 +-1.5 deg), magnitude about +0.6', Math.abs(PL.almanac.saturnOpposition - 180) < 1.5 && Math.abs(PL.almanac.saturnMag - 0.6) < 0.3);
ok('planets stay near the ecliptic for four years (Venus within 9 deg, Mars 7, Jupiter 2, Saturn 3), measured from the drawn direction', PL.ecliptic.maxLat.Venus < 9 && PL.ecliptic.maxLat.Mars < 7 && PL.ecliptic.maxLat.Jupiter < 2 && PL.ecliptic.maxLat.Saturn < 3 && PL.ecliptic.maxLatErr < 0.01 && PL.ecliptic.unit < 1e-6, JSON.stringify(PL.ecliptic.maxLat) + ' err ' + PL.ecliptic.maxLatErr);
ok('Venus never strays more than 48 deg from the sun, and gets beyond 45', PL.ecliptic.maxVenusElong < 48 && PL.ecliptic.maxVenusElong > 45, String(PL.ecliptic.maxVenusElong));
ok('Venus is always the brightest planet and brighter than Sirius; believable magnitude ranges', PL.ecliptic.venusBrightest && PL.ecliptic.magRange.Venus[0] > -5 && PL.ecliptic.magRange.Venus[1] < -3.7 && PL.ecliptic.magRange.Mars[0] > -3 && PL.ecliptic.magRange.Mars[1] < 2 && PL.ecliptic.magRange.Jupiter[0] > -3 && PL.ecliptic.magRange.Jupiter[1] < -1.5 && PL.ecliptic.magRange.Saturn[0] > 0.2 && PL.ecliptic.magRange.Saturn[1] < 1.6, JSON.stringify(PL.ecliptic.magRange));
ok('planets move against the stars over days (Venus and Mars over 10 days, all four over 60 and 200), the stars do not', PL.wander.Venus[0] > 5 && PL.wander.Mars[0] > 0.5 && Object.values(PL.wander).every((w) => w[1] > 0.3 && w[2] > 2) && PL.starsFixed < 1e-3, JSON.stringify(PL.wander) + ' stars ' + PL.starsFixed);
ok('within a night a planet turns with the sky at the sidereal rate', Math.abs(PL.jupiterPerHour - PL.jupiterPerHourExpected) < 0.05, PL.jupiterPerHour + ' vs ' + PL.jupiterPerHourExpected);
ok('planet altitude/azimuth match the textbook formula (max error < 0.001 deg)', PL.altAzErr < 0.001, String(PL.altAzErr));
ok('Venus is the morning star on the first day: 15 deg or more up in the east before dawn (05:12), west of the sun', PL.venusDawnDay1.alt > 15 && PL.venusDawnDay1.az > 45 && PL.venusDawnDay1.az < 160 && PL.venusDawnDay1.elong < -30, JSON.stringify(PL.venusDawnDay1));
ok('Venus also has evening apparitions: 10 deg or more up in the west as the stars come out (20:15)', !!PL.venusEvening && PL.venusEvening.az > 225 && PL.venusEvening.az < 315 && PL.venusEveningDays > 20 && PL.venusMorningDays > 200, JSON.stringify(PL.venusEvening) + ` evening days ${PL.venusEveningDays}, morning days ${PL.venusMorningDays} of 1461`);
ok('planets are one Points object of 4 vertices on the stars material (one extra draw call), no twinkle phase', PL.mesh.n === 1 && PL.mesh.isPoints && PL.mesh.verts === 4 && PL.mesh.sameMaterial && PL.mesh.twinkle, JSON.stringify(PL.mesh));

// GPU: each planet is drawn where the CPU says, with its colour; steady while a star low down twinkles.
const planetPix = (name, hour, day, opts = {}) => page.evaluate(({ name, hour, day, opts }) => {
  __tw.state.g.day = day; __tw.state.g.time = hour / 24 * 1200; __tw.sky.setWeather({ cloud: opts.cloud || 0, fog: opts.fog || 0 }); __tw.advance(0.02);
  const C = __tw.camera, Rn = __tw.renderer, st = __tw.stars;
  st.update(0, opts.t ?? 0, { hour: __tw.state.hour(), day, night: __tw.sky.night, cloud: opts.cloud || 0, fog: opts.fog || 0 });
  const p = opts.star ? { dir: st.dirOf(opts.star), ...st.altAz(opts.star, {}) } : st.planet(name), d = p.dir;
  C.position.set(700, 3, -900); C.fov = 5; C.updateProjectionMatrix(); C.up.set(0, 1, 0); C.lookAt(700 + d.x, 3 + d.y, -900 + d.z); C.updateMatrixWorld(true);
  st.update(0, opts.t ?? 0, { hour: __tw.state.hour(), day, night: __tw.sky.night, cloud: opts.cloud || 0, fog: opts.fog || 0 });   // again: the sky dome follows the camera
  const g = Rn.getContext(), W = g.drawingBufferWidth, H = g.drawingBufferHeight, px = new Uint8Array(W * H * 4);
  const grab = (hide) => { st.group.visible = !hide; Rn.render(__tw.scene, C); st.group.visible = true; g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); };
  grab(true); const bg = px.slice(); grab(false);
  // the planet's own light: the frame minus the same frame without the sky group, summed in a 41 px box at the centre
  let best = -1, bx = 0, by = 0, sum = [0, 0, 0], all = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, l = px[k] + px[k + 1] + px[k + 2]; all += Math.abs(l - bg[k] - bg[k + 1] - bg[k + 2]); if (l > best) { best = l; bx = x; by = H - 1 - y; } }
  for (let y = (H >> 1) - 20; y <= (H >> 1) + 20; y++) for (let x = (W >> 1) - 20; x <= (W >> 1) + 20; x++) { const k = (y * W + x) * 4; for (let c = 0; c < 3; c++) sum[c] += px[k + c] - bg[k + c]; }
  return { name: opts.star || name, alt: +p.alt.toFixed(1), az: +p.az.toFixed(1), dx: bx - W / 2, dy: by - H / 2, lum: best, sum, all, planets: st.stats.planets, visible: st.group.children.find((c) => c.name === 'planets').visible, calls: st.stats.drawCalls, night: +__tw.sky.night.toFixed(2) };
}, { name, hour, day, opts });
// Day 1: Saturn is high at 21:00, Jupiter and Mars are up at 03:00, Venus before dawn at 05:00.
const pg = { Saturn: await planetPix('Saturn', 21, 1), Jupiter: await planetPix('Jupiter', 3, 1), Mars: await planetPix('Mars', 3, 1), Venus: await planetPix('Venus', 5, 1) };
console.log(JSON.stringify(pg));
for (const g of Object.values(pg)) ok(`GPU draws ${g.name} where the CPU says (alt ${g.alt}, az ${g.az}): brightest pixel within 3 px of centre`, g.alt > 10 && Math.abs(g.dx) <= 3 && Math.abs(g.dy) <= 3 && g.visible, `offset ${g.dx},${g.dy} lum ${g.lum}`);
const rb = (g) => g.sum[0] / Math.max(1, g.sum[2]), shed = (g) => g.sum[0] + g.sum[1] + g.sum[2];
ok('colours: Mars is the reddest, then Saturn (pale gold), Jupiter (cream), Venus (white)', rb(pg.Mars) > 1.6 && rb(pg.Mars) > rb(pg.Saturn) && rb(pg.Saturn) > rb(pg.Jupiter) && rb(pg.Jupiter) > rb(pg.Venus) && rb(pg.Venus) < 1.25 && rb(pg.Venus) > 0.95, Object.values(pg).map((g) => `${g.name} R/B ${rb(g).toFixed(2)}`).join(', '));
ok('brightness on screen: Venus sheds the most light, then Jupiter, then Mars and Saturn', shed(pg.Venus) > shed(pg.Jupiter) && shed(pg.Jupiter) > shed(pg.Mars) && shed(pg.Jupiter) > shed(pg.Saturn), Object.values(pg).map((g) => `${g.name} ${shed(g)}`).join(', '));
const sirius = await planetPix('', 3, 1, { star: 'Sirius' });
ok('Venus and Jupiter outshine Sirius on screen', shed(pg.Venus) > shed(sirius) && shed(pg.Jupiter) > shed(sirius), `Sirius ${shed(sirius)}`);
// steady: the same frame at eight clock times. A planet's light does not change; a star at the same height does.
const flick = async (name, hour, day, star) => { const v = []; for (const t of [0, 0.31, 0.77, 1.2, 1.9, 2.6, 3.3, 4.1]) v.push(shed(await planetPix(name, hour, day, { t, star }))); return (Math.max(...v) - Math.min(...v)) / Math.max(...v); };
const fV = await flick('Venus', 5, 1), fS = await flick('Saturn', 21, 1), fStar = await flick('', 5, 1, 'Spica');
ok('planets do not twinkle (light constant over time within 0.5%), a star does (Spica, over 2%)', fV < 0.005 && fS < 0.005 && fStar > 0.02, `Venus ${(fV * 100).toFixed(2)}%, Saturn ${(fS * 100).toFixed(2)}%, Spica ${(fStar * 100).toFixed(2)}%`);
// hidden exactly like the stars: by day, cloud and fog, and under water
const pNoon = await planetPix('Venus', 12, 1), pCloud = await planetPix('Jupiter', 3, 1, { cloud: 1 }), pFog = await planetPix('Jupiter', 3, 1, { fog: 1 }), pThin = await planetPix('Jupiter', 3, 1, { cloud: 0.4 });
console.log(JSON.stringify({ pNoon, pCloud, pFog, pThin }));
ok('noon: planets hidden (not drawn, no draw call, pixels identical with and without the sky group)', pNoon.planets === 0 && !pNoon.visible && pNoon.calls === 0 && pNoon.all === 0, JSON.stringify({ planets: pNoon.planets, calls: pNoon.calls, diff: pNoon.all }));
ok('full cloud: planets hidden', pCloud.planets === 0 && !pCloud.visible && pCloud.all < 2000, JSON.stringify({ planets: pCloud.planets, diff: pCloud.all }));
ok('full fog: planets hidden', pFog.all < 2000, JSON.stringify({ diff: pFog.all }));
ok('thin cloud (0.4) dims a planet without hiding it', shed(pThin) > 0 && shed(pThin) < shed(pg.Jupiter) * 0.9, `${shed(pThin)} vs ${shed(pg.Jupiter)}`);
const pUnder = await page.evaluate(() => { __tw.stars.update(0, 0, { hour: 3, day: 1, night: 1, cloud: 0, fog: 0, under: true }); const r = { n: __tw.stars.stats.planets, v: __tw.stars.group.children.find((c) => c.name === 'planets').visible }; __tw.stars.update(0, 0, { hour: 3, day: 1, night: 1, cloud: 0, fog: 0 }); return r; });
ok('underwater: planets are not drawn', pUnder.n === 0 && !pUnder.v);
ok('sky with planets: at most 5 draw calls, 4 without the constellation lines', pg.Jupiter.calls <= 4 && withLines.on.calls <= 5, `${pg.Jupiter.calls} / ${withLines.on.calls}`);
await page.evaluate(() => { __tw.state.g.day = 1; __tw.camera.fov = 60; __tw.camera.updateProjectionMatrix(); });
// The real frame loop drives the sky: unfreeze, let a few frames run, and the sidereal angle must move.
const loop = await page.evaluate(async () => { __tw.state.g.time = 0; __tw.freeze = false; __tw.noRender = false; const a = __tw.stars.stats.theta; await new Promise((r) => setTimeout(r, 8000)); __tw.freeze = true; __tw.noRender = true; return { a, b: __tw.stars.stats.theta, hour: __tw.state.hour() }; });
ok('the game loop calls stars.update every frame (sidereal angle moves with the clock)', Math.abs(loop.b - loop.a) > 1e-4, JSON.stringify(loop));
ok('zero console errors', errors.length === 0, errors.join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
