// Voyage fronts and the ocean swell (Phase 11 task 3.2), node only:
//   node --import ./tests/zone/on-index.mjs tests/voyage/fronts.mjs
// weather.js routeFronts(voyage): deterministic for the same voyage and day, one to three fronts per 100 km leg, held in global
// metres and drifting with the climate's prevailing wind; the barometer (glassNote) warns of one coming; the swell holds
// state.wave at 1.1..1.4 only while a voyage is set; co-op guests get the host's fronts from snapshot(); and with no voyage the
// home weather is exactly what it was before this task (pinned hashes taken from weather.js on main at 695d226, before the moving origin; still the same after it;
// the first hash renewed 24 Dec for the cloud deck that closes before the rain: without that one term of `cloud` the old hash, 5a6e9f8715e30944, comes back).
import '../region/as-made.mjs';   // the far seas as they were made, each beyond the open sea (the one sea's own planner and chart: tests/oneworld, tests/map)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import {
  createWeather, routeFronts, routeForecast, frontCentre, frontField, normVoyage, weatherSample, swellAt, FRONTS,
} from '../../weather.js';
import { ORIGIN, shift } from '../../origin.js';
import { createVoyage } from '../../voyage.js';
import { createGameState } from '../../state.js';
import { CLIMATE } from '../../atlas.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const DAY = 1200;
const V = { seed: 'driftwood-to-test', from: { x: 40000, z: 0 }, to: { x: 250000, z: 50000 }, day: 4 };
const mk = (state = null, net = null) => {
  const sets = []; const ocean = { weather: { windDir: 0.8, windSpeed: 7 }, setWeather(o) { sets.push(o); }, heightAt: () => 0 };
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 3, 0);
  return { w: createWeather({ scene: new THREE.Scene(), camera, ocean, state, net }), sets };
};
const step = (w, state, secs, focus, dt = 0.5) => {
  for (let i = 0; i < secs / dt; i++) { if (state) { state.g.time += dt; if (state.g.time >= DAY) { state.g.time -= DAY; state.g.day++; } } w.update(dt, 0, focus); }
};

ok('home weather with no voyage is exactly as on main (pinned hashes of 2400 s of outputs and 40 days of weather.at)', () => {
  const state = { g: { day: 2, time: 300 } }, { w, sets } = mk(state);
  const h = createHash('sha256');
  for (let i = 0; i < 9600; i++) {
    state.g.time += 0.25; if (state.g.time >= DAY) { state.g.time -= DAY; state.g.day++; }
    w.update(0.25, i * 0.25, { x: 300, z: -600 });
    const S = w.state, o = sets[sets.length - 1];
    h.update(JSON.stringify([S.wind.dir, S.wind.speed, S.rain, S.fog, S.storm, S.cloud, S.wave, S.chop, S.kind, o.windDir, o.windSpeed, o.wave, o.chop, o.cap, o.murk]));
  }
  const at = []; for (let T = 0; T < 40 * DAY; T += 37) { const o = w.at(300, -600, T); at.push(o.sigma, o.fog, o.veer); }
  assert.equal(h.digest('hex').slice(0, 16), '3ec2678ebaa98864');
  assert.equal(createHash('sha256').update(JSON.stringify(at)).digest('hex').slice(0, 16), 'f827bf41ee56988f');
  assert.equal(w.voyage, null); assert.deepEqual(w.fronts, []);
  assert.equal('v' in w.snapshot(), false, 'no voyage key in the home snapshot');
});

ok('fronts are deterministic for the same voyage and day, and change with the day or the voyage', () => {
  const a = routeFronts(V), b = routeFronts(JSON.parse(JSON.stringify(V)));
  assert.ok(a.length > 0); assert.deepEqual(a, b);
  assert.deepEqual(routeFronts(normVoyage(V)), a, 'normalising twice gives the same fronts');
  assert.notDeepEqual(routeFronts({ ...V, day: 5 }), a);
  assert.notDeepEqual(routeFronts({ ...V, seed: 'another' }), a);
  assert.deepEqual(routeFronts({ ...V, time: 0 }), a, 'day 4 at time 0 is day 4');
  assert.deepEqual(routeFronts(null), []); assert.deepEqual(routeFronts({ from: { x: 0, z: 0 } }), []);
});

ok('one to three fronts per 100 km leg, on the route, crossing it after the boat is due there on watch', () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const dist = 20000 + ((i * 7919) % 430000), a = i * 0.77, from = { x: (i % 13) * 4096 - 26000, z: -(i % 7) * 4096 };
    const v = { seed: i, from, to: { x: from.x + Math.sin(a) * dist, z: from.z + Math.cos(a) * dist }, day: 1 + (i % 9), time: (i * 37) % DAY };
    const fr = routeFronts(v), legs = Math.ceil(dist / 100000);
    for (let L = 0; L < legs; L++) { const c = fr.filter((f) => f.leg === L).length; assert.ok(c >= 1 && c <= 3, `leg ${L} of ${dist} m has ${c}`); seen.add(c); }
    assert.equal(fr.filter((f) => f.leg >= legs).length, 0);
    const T0 = normVoyage(v).T0;
    for (const f of fr) {
      assert.ok(f.along >= 0 && f.along <= dist + 1e-6);
      const u = f.along / dist; assert.ok(Math.abs(f.x - (from.x + (v.to.x - from.x) * u)) < 1e-6 && Math.abs(f.z - (from.z + (v.to.z - from.z) * u)) < 1e-6);
      const due = T0 + f.along / FRONTS.pace; assert.ok(f.Tc >= due && f.Tc <= due + FRONTS.late);
      assert.ok(f.Ta < f.Tc && f.Tb > f.Tc && f.e > 0 && f.e <= 1);
    }
  }
  assert.deepEqual([...seen].sort(), [1, 2, 3], 'every count from one to three occurs');
});

ok('fronts drift downwind with the climate prevailing wind (FROM, turned by PI), the region default and a given one', () => {
  for (const [v, from] of [[V, CLIMATE.prevailingDir], [{ ...V, prevailingDir: 0.3 }, 0.3], [{ ...V, prevailingDir: -2.2 }, -2.2]]) {
    for (const f of routeFronts(v)) {
      const p = frontCentre(f, f.Tc), q = frontCentre(f, f.Tc + 100), dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      assert.ok(Math.abs(d - 100 * f.speed) < 1e-6 && f.speed >= FRONTS.drift[0] && f.speed <= FRONTS.drift[1]);
      assert.ok(Math.abs(dx / d - Math.sin(from + Math.PI)) < 1e-9 && Math.abs(dz / d - Math.cos(from + Math.PI)) < 1e-9);
      assert.ok(Math.abs(p.x - f.x) < 1e-9 && Math.abs(p.z - f.z) < 1e-9, 'it is on the route when it crosses');
    }
  }
  // the weather itself moves: the band is over its crossing point at Tc, and a while later it is downwind, not there
  const f = routeFronts(V)[0], o = { sigma: 0, veer: 0 };
  assert.ok(frontField(f.x, f.z, f.Tc, [f], o).sigma > 0.2);
  const later = f.Tc + (f.r * 1.2) / f.speed;
  assert.equal(frontField(f.x, f.z, later, [f], o).sigma, 0);
  assert.ok(frontField(f.x + f.dx * f.r * 1.2, f.z + f.dz * f.r * 1.2, later, [f], o).sigma > 0.2);
  assert.ok(frontField(f.x, f.z, f.Tc, [f], o).veer !== 0, 'it brings a veer');
});

ok('fronts are held in global metres: across an origin shift they do not move, and the same place reads the same weather', () => {
  const state = { g: { day: 4, time: 0 } }, { w } = mk(state);
  const fr = w.setVoyage(V), before = JSON.stringify(fr), f = fr[0], T = f.Tc;
  const gx = f.x + 300, gz = f.z - 200, a = w.at(gx, gz, T);   // origin 0: local is global
  assert.ok(a.sigma > 0.2);
  const ox = 36864, oz = -4096;
  try {
    shift(ox, oz);
    assert.equal(ORIGIN.x, ox); assert.equal(JSON.stringify(w.fronts), before, 'the fronts (global) are untouched by the shift');
    const b = w.at(gx - ox, gz - oz, T);   // the same global place, now in local metres
    assert.equal(b.sigma, a.sigma); assert.equal(b.veer, a.veer); assert.equal(b.fog, a.fog);
    const c = { sigma: 0, fog: 0, veer: 0 }; weatherSample(gx, gz, T, c, fr); assert.equal(c.sigma, a.sigma, 'weatherSample takes the global place explicitly');
  } finally { shift(-ox, -oz); }
  assert.equal(ORIGIN.x, 0); assert.equal(ORIGIN.z, 0);
  const c = { sigma: 0, fog: 0, veer: 0 }; weatherSample(gx, gz, T, c); assert.equal(c.sigma, 0, 'no fronts passed: none felt');
});

ok('a front brings rain, wind and a sea state through the weather outputs, and the glass warns of it first', () => {
  const fr = routeFronts(V), f = fr.reduce((m, x) => (x.e > m.e ? x : m)), state = { g: { day: 1, time: 0 } }, { w, sets } = mk(state);
  w.setVoyage(V);
  // a place just ahead of the band, downwind: clear now, under the front within the glass's six game hours
  const T = f.Tc, P = { x: f.x + f.dx * f.r * 1.03, z: f.z + f.dz * f.r * 1.03 }, o = { sigma: 0, veer: 0 };
  assert.equal(frontField(P.x, P.z, T, fr, o).sigma, 0);
  let comes = false; for (let k = 0; k <= FRONTS.glass.ahead; k += 5) comes ||= frontField(P.x, P.z, T + k, fr, o).sigma >= FRONTS.glass.sigma;
  assert.ok(comes, 'the chosen front reaches the place within the look-ahead');
  state.g.day = Math.floor(T / DAY) + 1; state.g.time = T - (state.g.day - 1) * DAY;
  step(w, state, 1, P);
  const note = w.glassNote(P.x, P.z); console.log('    glass: ' + note);
  assert.match(note, /^The glass is (falling fast\. A front is close: .+ within the hour|falling\. A front is due in about \d+ hours: .+), and the wind will shift\.$/, note);
  // and far from every front the glass says nothing about them
  assert.equal(w.glassNote(-200000, -200000), '');
  // under it: the wet weather comes through the usual outputs
  const kindsSeen = new Set(); let maxRain = 0, maxWave = 0, maxWind = 0;
  for (let s = 0; s < 1200; s += 10) {
    step(w, state, 10, P); kindsSeen.add(w.state.kind); maxRain = Math.max(maxRain, w.state.rain); maxWave = Math.max(maxWave, w.state.wave); maxWind = Math.max(maxWind, sets.at(-1).windSpeed);   // (ocean.setWeather: the stub ocean has no wind of its own)
  }
  if (f.e > 0.27) assert.ok(maxRain > 0.05, `rain ${maxRain}`);   // (a mild front brings wind but no rain)
  assert.ok(maxWave > 1.4 && maxWind > 7.5 && kindsSeen.size > 1, JSON.stringify({ maxWave, maxWind, kinds: [...kindsSeen] }));
  w.setVoyage(null); assert.equal(w.glassNote(P.x, P.z), '');
});

ok('the swell holds state.wave at 1.1..1.4 only while a voyage is set; the calm-day default is exact before and after', () => {
  const state = { g: { day: 3, time: 100 } }, { w, sets } = mk(state), far = { x: 60000, z: -60000 };   // no cell reaches here
  const Vaway = { ...V, from: { x: -400000, z: 300000 }, to: { x: -300000, z: 300000 } };   // its fronts are nowhere near
  step(w, state, 200, far);
  assert.equal(w.state.wave, 1); assert.equal(w.state.chop, 1); assert.equal(w.state.kind, 'calm'); assert.equal(sets.at(-1).wave, 1);
  w.setVoyage(Vaway);
  for (let i = 0; i < 4; i++) {
    step(w, state, 1200, far);
    const sw = swellAt(normVoyage(Vaway), (state.g.day - 1) * DAY + state.g.time);
    assert.ok(w.state.wave >= 1.1 - 1e-3 && w.state.wave <= 1.4 + 1e-3 && Math.abs(w.state.wave - sw) < 0.02, `wave ${w.state.wave} swell ${sw}`);
    assert.equal(w.state.kind, 'calm'); assert.equal(w.state.chop, 1);
  }
  for (let T = 0; T < 30 * DAY; T += 50) { const s = swellAt(normVoyage(Vaway), T); assert.ok(s >= 1.1 && s <= 1.4); }
  w.force('calm'); step(w, state, 1200, far); assert.equal(w.state.wave, 1, 'forced calm is the exact default even at sea'); w.force(null);
  w.setVoyage(null); step(w, state, 1500, far);
  assert.equal(w.state.wave, 1); assert.equal(w.state.chop, 1); assert.equal(w.state.kind, 'calm'); assert.equal(sets.at(-1).wave, 1);
});

ok('co-op: the snapshot carries the voyage and a guest runs the same fronts; the host clearing it clears the guest', () => {
  const hs = { g: { day: 4, time: 10 } }, H = mk(hs).w, G = mk(null, { mode: 'guest' }).w;
  H.setVoyage(V); step(H, hs, 1, { x: 0, z: 0 });
  const s = JSON.parse(JSON.stringify(H.snapshot()));
  assert.ok(Array.isArray(s.v) && s.v.length === 7 && JSON.stringify(s).length < 200, JSON.stringify(s));
  G.apply(s);
  assert.deepEqual(G.fronts, H.fronts); assert.deepEqual(G.voyage, H.voyage);
  const before = G.fronts; G.apply(JSON.parse(JSON.stringify(H.snapshot()))); assert.equal(G.fronts, before, 'an unchanged voyage is not rebuilt');
  G.apply({ ...s, v: [1, 2, 'x'] }); assert.equal(G.voyage, null, 'bad data is ignored and drops the host voyage');
  G.apply(s); H.setVoyage(null); const s2 = JSON.parse(JSON.stringify(H.snapshot())); assert.equal('v' in s2, false);
  G.apply(s2); assert.equal(G.voyage, null);
});

ok('the planner forecast: one plain sentence naming each front, the same as routeFronts', () => {
  const fc = routeForecast(V), fr = routeFronts(V); console.log('    forecast: ' + fc.text);
  assert.equal(fc.fronts.length, fr.length);
  fc.fronts.forEach((x, i) => { assert.equal(x.km, Math.round(fr[i].along / 1000)); assert.ok(['breezy', 'squall', 'storm'].includes(x.kind)); assert.ok(x.day >= 4); });
  assert.match(fc.text, /^(One front|Two fronts|Three fronts|\d+ fronts|[A-Z][a-z]+ fronts?) on the way: .+ about \d+ km out on day \d+\.$/);
  const { w } = mk(); assert.deepEqual(w.forecast(V), fc); assert.equal(w.forecast().text, '');
  w.setVoyage(V); assert.deepEqual(w.forecast(), fc);
  assert.deepEqual(routeForecast(null), { fronts: [], text: '' });
});

ok('voyage.js: a watch with a destination sets the route fronts, ends with them, and a front arriving ends the watch', () => {
  const store = new Map();
  globalThis.localStorage ??= { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
  const S = createGameState(), { w } = mk(S);
  const boat = { position: new THREE.Vector3(), heading: 0, speed: 3, driveMult: 1, reef: 0, tune: {}, update() {} };
  const ocean = { wind: { dir: Math.PI / 2, speed: 7 }, weather: { wave: 1 } };
  const yard = { pilot: { on: true, twa: 1.6, compass: true, hdg: 0 }, shown: { tier: 0, up: { vane: 1 } } }; yard.record = yard.shown;
  const said = [], V = createVoyage({ state: S, boat, ocean, yard, weather: w, player: { mode: 'helm', say: (t) => said.push(t) }, islands: () => [], tierId: () => 'sloop' });
  // no destination: the watch runs and the weather gets no voyage (skipped, as documented)
  S.g.day = 2; S.g.time = 100; S.g.waypoint = null; boat.position.set(60000, 0, -60000);
  w.update(0.1, 0, boat.position);
  let r = V.start(); assert.ok(r.ok, r.text); assert.equal(w.voyage, null); V.stop('key');
  // a waypoint in this region: global = the region's at + the waypoint; the fronts are routeFronts of that route
  S.g.waypoint = { x: 150000, z: -60000 };
  r = V.start(); assert.ok(r.ok, r.text);
  assert.ok(w.voyage && w.voyage.to.x === 150000 && w.voyage.from.x === 60000 && w.fronts.length >= 1);
  assert.deepEqual(w.fronts, routeFronts({ seed: S.g.voyage.seed, ...S.g.voyage.route }));
  V.stop('key'); assert.equal(w.voyage, null, 'the voyage made for the watch is over, and so are its fronts');
  // a front arriving ends the watch: stand at its crossing point before it comes, then let the clock reach it
  const f = routeFronts({ seed: 77, from: { x: 60000, z: -60000 }, to: { x: 150000, z: -60000 }, day: 2, time: 100 })[0];
  S.g.voyage = { from: 'home', to: null, seed: 77, day0: 2, stores: null, legKm: 0, route: { from: { x: 60000, z: -60000 }, to: { x: 150000, z: -60000 }, day: 2, time: 100 } };
  const atT = (T) => { S.g.day = Math.floor(T / DAY) + 1; S.g.time = T - (S.g.day - 1) * DAY; w.update(0.1, 0, boat.position); };
  boat.position.set(f.x, 0, f.z); atT(f.Ta + 1);
  assert.ok(w.at(f.x, f.z).sigma < 0.05);
  r = V.start(); assert.ok(r.ok, r.text); assert.ok(w.voyage && w.voyage.seed === 77);
  atT(f.Tc); boat.position.set(f.x, 0, f.z);
  for (let i = 0; i < 400 && V.on; i++) V.update(0.05, i * 0.05);
  assert.equal(V.on, false); assert.equal(V.lastWhy, 'weather', 'the front ended the watch: ' + said.at(-1));
  assert.ok(w.voyage, 'a voyage under way keeps its fronts between watches');
  S.g.voyage = null; V.syncWeather(); assert.equal(w.voyage, null);
});

console.log(`${n} checks passed`);
console.log('ALL PASS');
