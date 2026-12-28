// The fair wind of the first trip (windfield.js TRIP, weather.js, firsthour.js tripWind): only for a player on the guided route, from the step that
// sends her to Gullhaven until she is there; slow, smooth, moderate, no squall; the outlook, the sea and the sails say the same; it survives a save.
//   node --import ./tests/zone/on-index.mjs tests/wx/first-trip-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three'), { TRIP, tripAt, withTrip } = await import('../../windfield.js'), { createWeather } = await import('../../weather.js'), { firstHourOf, freshFirstHour, tripWind, skipFirstHour } = await import('../../firsthour.js'), { islands } = await import('../../region.js');
let bad = 0; const ok = (n, c, v = '') => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${v}`); };
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), { from: A, to: B } = TRIP, on = (f) => ({ x: A.x + (B.x - A.x) * f, y: 0, z: A.z + (B.z - A.z) * f }), course = Math.atan2(B.x - A.x, B.z - A.z);
const wx = (state, focus, net = null) => { const ocean = { weather: { windDir: 0.8, windSpeed: 7 }, setWeather(q) { ocean.o = q; } }; const w = createWeather({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), ocean, state, net });
  return { w, get o() { return ocean.o; }, go(dt, t) { w.update(dt, t, focus); return ocean.o; } }; };
const game = (day, time, f = {}) => ({ day, time, stats: {}, firstHour: { ...freshFirstHour(), choice: 'guided', at: 'gull', ...f } });

// ── when it blows ──
{ const g = game(2, 300); tripWind(g); ok('it begins with the step to Gullhaven', g.firstHour.wind.a === 1500 && g.firstHour.wind.b === undefined);
  const back = JSON.parse(JSON.stringify(g)); firstHourOf(back); back.time = 400; tripWind(back); ok('a save and a load keep it', back.firstHour.wind.a === 1500 && back.firstHour.wind.b === undefined);
  back.firstHour.at = 'yard'; back.time = 900; tripWind(back); back.time = 950; tripWind(back); ok('it is over when she is there, once', back.firstHour.wind.b === 2100);
  const off = game(2, 300); tripWind(off); off.firstHour.off = true; off.time = 360; tripWind(off); ok('and when the guide is turned off', off.firstHour.wind.b === 1560);
  const none = [game(1, 400, { at: 'fish' }), game(1, 400, { choice: 'skipped' }), game(1, 400, { choice: 'none', done: true }), game(1, 400, { done: true }), { day: 9, time: 1, stats: {} }];
  const sk = game(1, 400, { choice: null, at: 'steer' }); sk.yard = null; skipFirstHour(sk, {}); none.push(sk);
  for (const q of none) tripWind(q); ok('nobody else has it: another step, "I know my way around", Creative, the guide done, an old save', none.every((q) => !q.firstHour.wind));
  const junk = game(1, 1, { at: 'yard', wind: { a: 'x' } }); firstHourOf(junk); ok('a broken one is dropped', junk.firstHour.wind === undefined && tripAt({ a: NaN }, 0, 0, 5) === 0 && tripAt('x', 0, 0, 5) === 0 && tripAt(null, 0, 0, 5) === 0); }

// ── the real weather, day after day, sailed from the one harbour to the other ──
{ let apart = 0, worst = 0, wet = 0, slow = 99, fast = 0, stepD = 0, stepV = 0, gone = 0, off = 0, n = 0, seen = 0;
  for (let day = 1; day <= 40; day++) {
    const g = game(day, 450); tripWind(g); const s = { g }, P = { x: 0, y: 0, z: 0 }, W = wx(s, P), dt = 0.5; let t = 0, last = null;
    const plain = wx({ g: { day, time: 450 } }, P); Object.assign(P, on(0)); plain.go(dt, 0); W.go(dt, 0);
    for (; t < 1100; t += dt) {
      g.time += dt; if (g.time >= 1200) { g.time -= 1200; g.day++; } if (t === 700) { g.firstHour.at = 'yard'; } tripWind(g);
      Object.assign(P, on(Math.min(1, t / 700))); const o = W.go(dt, t), T = (g.day - 1) * 1200 + g.time, wind = W.w.at(P.x, P.z).wind;   // (the outlook's speed: a squall that is about when it begins has gusts of its own)
      if (last) { stepD = Math.max(stepD, Math.abs(wrap(o.windDir - last.d))); stepV = Math.max(stepV, Math.abs(wind - last.v)); } last = { d: o.windDir, v: wind };
      if (t > 260 && t < 690) { const q = W.w.at(P.x, P.z); n++; apart = Math.max(apart, Math.abs(wrap(0.8 + q.veer - o.windDir)), Math.abs(q.wind - o.windSpeed)); worst = Math.max(worst, Math.abs(wrap(o.windDir - TRIP.dir))); wet = Math.max(wet, W.w.at(P.x, P.z).sigma, o.rain); slow = Math.min(slow, o.windSpeed); fast = Math.max(fast, o.windSpeed); off = Math.max(off, Math.abs(o.turned - 1)); }
      if (t > 860 && t < 870) { const q = W.w.at(P.x, P.z), r = plain.w.at(P.x, P.z, T); gone = Math.max(gone, Math.abs(q.veer - r.veer), Math.abs(q.wind - r.wind)); seen++; }
    }
  }
  const twa = Math.abs(wrap(TRIP.dir + Math.PI - course)); ok('the wind is on her side all the way', worst < 0.02 && twa > 1.4 && twa < 1.9, `${(twa * 57.3).toFixed(0)} degrees off the bow`);
  ok('moderate, no rain, no squall, 40 days out of 40', wet < 0.02 && slow > 8.5 && fast < 9.5, `${slow.toFixed(1)} to ${fast.toFixed(1)} m/s`); ok('the outlook says the wind that blows', apart < 0.05, apart.toFixed(3)); ok('the seas have gone round with it', off === 0);
  ok('it goes round slowly', stepD / 0.5 * 57.3 < 1.8 && stepV / 0.5 < 0.3, `at most ${(stepD / 0.5 * 57.3).toFixed(2)} degrees a second, ${(stepV / 0.5).toFixed(2)} m/s a second`); ok('and three minutes after she is there the weather is its own again', gone < 1e-9 && seen > 100, gone); }

// ── where and for whom ──
{ const w = { a: 0 }; let same = true; for (const I of islands()) { const d = Math.hypot(I.x - (A.x + B.x) / 2, I.z - (A.z + B.z) / 2); if (d > 5200) same = same && tripAt(w, I.x, I.z, 1e4) === 0; } ok('only between the two harbours', same && tripAt(w, on(0.5).x, on(0.5).z, 1e4) === 1);
  let j = 0; for (let x = -6000; x < 4000; x += 20) j = Math.max(j, Math.abs(tripAt(w, x, -1500, 1e4) - tripAt(w, x + 20, -1500, 1e4))); ok('no edge to it', j < 0.03, j.toFixed(3));
  const v = { dir: 0.8, speed: 7 }; ok('no trip, not a bit of a change', withTrip(v, 0) === v && v.dir === 0.8 && v.speed === 7);
  // a guest: never her own, the host's while there is one
  const H = game(3, 500, { wind: { a: 2500 } }), P = on(0.4), host = wx({ g: H }, P); host.go(0.1, 0); const mine = game(3, 500, { wind: { a: 0 } }), guest = wx({ g: mine }, P, { mode: 'guest' }), veteran = wx({ g: { day: 3, time: 500 } }, P); veteran.go(0.1, 0);
  const send = (from) => JSON.parse(JSON.stringify(from.w.snapshot())); guest.w.apply(send(veteran)); guest.go(0.1, 0); ok('a guest with a guide of her own has the host\'s ordinary wind', Math.abs(guest.o.windDir - veteran.o.windDir) < 1e-9 && send(veteran).w === undefined);
  guest.w.apply(send(host)); H.time = 700; host.go(0.1, 200); const g2 = wx({ g: mine }, P, { mode: 'guest' }); g2.w.apply(send(host)); g2.go(0.1, 0); ok('a guest aboard a host on his first trip has the same wind as he', Math.abs(g2.o.windDir - host.o.windDir) < 1e-6 && Math.abs(host.o.windDir - TRIP.dir) < 1e-6, `${g2.o.windDir.toFixed(3)} ${host.o.windDir.toFixed(3)}`);
  H.firstHour.wind.b = 2900; H.day = 4; host.go(0.1, 300); ok('and it is not sent once it is over', send(host).w === undefined); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
