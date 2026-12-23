// Squalls seen from afar (squalls.js) stand where weather.js will bring them, and rain wets and dries things (wet.js). Node only.
//   node --import ./tests/zone/on-index.mjs tests/wx/squalls-node.mjs
const R = new URL('../../', import.meta.url).pathname; let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const ctx = () => new Proxy({}, { get: (t, k) => k in t ? t[k] : /ImageData/.test(String(k)) ? (w, h, a, b) => ({ data: new Uint8ClampedArray((a || w) * (b || h) * 4) }) : () => ({ addColorStop() {} }), set: (t, k, v) => (t[k] = v, true) });
globalThis.document ??= { createElement: () => ({ style: {}, getContext: ctx, addEventListener() {} }), addEventListener() {} };
const THREE = await import(R + 'vendor/three.module.js'), W = await import(R + 'weather.js'), O = await import(R + 'ocean.js'), Q = await import(R + 'squalls.js'), { WET, stepWet } = await import(R + 'wet.js'), { onShift } = await import(R + 'origin.js');
const scene = new THREE.Scene(), ocean = O.createOcean(scene), camera = new THREE.PerspectiveCamera(); camera.position.set(0, 5, 0);
const state = { g: { day: 1, time: 0 } }, wx = W.createWeather({ scene, camera, ocean, state }), focus = new THREE.Vector3();
let seen = 0, right = 0, dry = 0, falseA = 0, t = 0, ms = 0, n = 0; const o = {};
for (let day = 2; day < 40; day++) for (const time of [200, 800]) for (const p of [[900, -900], [-3000, 2500]]) {
  state.g.day = day; state.g.time = time; focus.set(p[0], 0, p[1]); wx.force(null, { instant: true }); wx.update(0.016, t += 1, focus);
  const T = (day - 1) * 1200 + time;
  for (const s of wx.squalls.slots) if (s.k > 0.5) { seen++; W.weatherSample(p[0] + s.x * s.d, p[1] + s.z * s.d, T, o); if (o.sigma >= 0.3) right++; W.weatherSample(p[0], p[1], T, o); if (o.sigma < 0.05) dry++; }
  // and nothing hidden: a wet middle within 5 km, in the clear here, shows
  W.weatherSample(p[0], p[1], T, o); if (o.sigma < 0.04 && o.fog < 0.1) { let wet = 0; for (let i = 0; i < W.WET_CELLS; i++) { const c = W.cellAt(i, T), d = Math.hypot(c.x - p[0], c.z - p[1]), x = c.x, z = c.z, r = c.r; W.weatherSample(x, z, T, o); if (d < 6000 && d > r && o.sigma > 0.45) wet = Math.max(wet, o.sigma), 0; } if (wet && !wx.squalls.slots.some((s) => s.k > 0.5)) falseA++; }
}
ok('every dark bank on the horizon has that weather under it', seen > 20 && right === seen, right + ' of ' + seen + ', ' + dry + ' of them seen from fair weather'); ok('and none that is near goes unseen', falseA === 0, falseA);
// The weather repeats past the square it was made for (weather.js fromCell): out there too, what stands on the horizon is what blows there, the
// cloud drawn reaches as far as the sky closes over (sigma 0.16) and the rain as far as rain falls (0.30). (Not all round: where
// two overlap, the middle is harder than its own cell alone, so on the side away from the other it is drawn somewhat too wide.)
let far = 0, farOk = 0, edge = 0, edgeOk = 0;
for (let day = 2; day < 30; day++) for (const p of [[15000, -9000], [-17000, 12000]]) {
  state.g.day = day; state.g.time = 500; focus.set(p[0], 0, p[1]); wx.force(null, { instant: true }); wx.update(0.016, t += 1, focus); const T = (day - 1) * 1200 + 500;
  for (const s of wx.squalls.slots) if (s.k > 0.5) { far++; W.weatherSample(s.px, s.pz, T, o); if (o.sigma >= 0.3) farOk++;
    for (let a = 0; a < 8; a++) { const x = Math.sin(a * 0.785), z = Math.cos(a * 0.785); edge++; W.weatherSample(s.px + x * s.Rr, s.pz + z * s.Rr, T, o); const wet = o.sigma >= 0.29; W.weatherSample(s.px + x * s.R, s.pz + z * s.R, T, o); if (wet && o.sigma >= 0.15) edgeOk++; } }
}
ok('so too beyond the home square', far > 10 && farOk === far, farOk + ' of ' + far); ok('its cloud and its rain reach as far as the weather does, for nine tenths of its edge', edgeOk > edge * 0.9, edgeOk + ' of ' + edge);
const u = O.LOOK?.cloud ?? ocean.look.cloud; wx.force('calm', { instant: true }); wx.update(0.016, t += 1, focus); for (let i = 0; i < 400; i++) wx.update(0.05, t += 0.05, focus); ok('forced weather shows none', wx.squalls.slots.every((s) => s.k === 0) && u.uCloudCell.value.every((v) => v.w === 0));
const L = [6000, 4000, 2500].map((d) => ({ ...Q.squallLook(d, 2000, 0.7, {}) })); ok('nearer: wider and higher', L[0].half < L[1].half && L[1].half < L[2].half && L[0].top < L[1].top && L[1].top < L[2].top); ok('inside it, it is the sky and no longer a bank', Q.squallLook(800, 2000, 0.7, {}).k === 0);
let lit = 0; for (let i = 0; i < 6000; i++) lit += Q.squallFlash(3, i / 100, 0.8) > 0.2; ok('lightning in a storm now and then, none in a shower', lit > 20 && lit < 1200 && Q.squallFlash(3, 5, 0.4) === 0, (lit / 100).toFixed(1) + ' s of 60 lit');
let w = 0; for (let i = 0; i < 20 * 60; i++) w = stepWet(w, 1 / 60, 0.7); const wet = w; let s = 0; while (w > 0 && s < 2000) { w = stepWet(w, 1, 0, 0.5, 7); s++; } ok('soaked in some 20 s of rain, dry again in 3 to 6 minutes', wet > 0.6 && s > 170 && s < 370, wet.toFixed(2) + ', ' + s + ' s');
wx.force('storm', { instant: true }); for (let i = 0; i < 40; i++) { state.g.time += 1; wx.update(1, t += 1, focus); } ok('the game wets the deck in a storm', WET.k.value.x > 0.8 && WET.k.value.y > 0.5, WET.k.value.x.toFixed(2)); wx.force('calm', { instant: true }); state.g.day++; wx.update(0.016, t += 1, focus); ok('a day slept through dries it', WET.k.value.x === 0);
wx.force(null, { instant: true }); for (let i = 0; i < 3000; i++) { const a = performance.now(); wx.update(0.016, t += 0.016, focus); if (i > 500) { ms += performance.now() - a; n++; } } console.log('weather.update', (ms / n).toFixed(4), 'ms a frame');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
