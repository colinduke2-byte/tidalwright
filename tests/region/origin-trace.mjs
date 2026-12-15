// Phase 11 task 1.1: the moving origin (origin.js) against the sailing model. Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/origin-trace.mjs
// It sails the 150 s script of tests/ship/trace.mjs from global (131072, -40960), about 137 km out, twice:
//   run A  unshifted: the origin stays at home, so every number is a global one (the way the game would do it without origin.js);
//   run B  local: the origin stands on the start (shiftTo), the boat starts at local 0, and at t = 60 s the origin shifts by
//          (4096, -4096) under her (boat.shift, the ocean's and the gusts' subscribers).
// With the origin added back, B must follow A within 1e-6 m and 1e-9 rad (bit identity across a shift is impossible: local
// numbers round more finely, which is the point). Both with the cat's-paws on (gusts sampled by global place) and off, and
// for the three set-ups of trace.mjs. Also: the origin rule (shiftFor), whole steps only, w.ph exactly 0 at home, the
// gust field the same at a global place whatever the origin, and the weather sampled region-local.
// Prints `ALL PASS` or FAIL lines (exit 1).
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const O = await import('../../origin.js');
const { createGusts } = await import('../../gusts.js');
const { weatherSample, createWeather } = await import('../../weather.js');

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

// The input script of tests/ship/trace.mjs.
function script(t) {
  const i = { rudder: 0, trim: 0, crewed: true };
  if (t >= 12 && t < 16) i.rudder = 1;
  if (t >= 22 && t < 25) i.trim = 1;
  if (t >= 30 && t < 39) i.rudder = -1;
  if (t >= 39 && t < 43) i.trim = -1;
  if (t >= 50 && t < 62) i.rudder = 1;
  if (t >= 62 && t < 64) i.trim = 1;
  if (t >= 75 && t < 81) i.rudder = -0.5;
  if (t >= 81 && t < 86) i.trim = -1;
  if (t >= 95 && t < 104) i.rudder = -1;
  if (t >= 112 && t < 118) i.crewed = false;
  if (t >= 125 && t < 131) i.rudder = 1;
  if (t >= 131 && t < 134) i.trim = 1;
  return i;
}
const START = { x: 131072, z: -40960 }, SHIFT_AT_T = 60, SHIFT = { x: 4096, z: -4096 };

function run({ local, gust, autoTrim, driveMult }) {
  O.shiftTo(local ? START.x : 0, local ? START.z : 0);
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ gust: gust ? null : 0 });   // (module-wide: set every run)
  const world = { groundAt: () => -30, spawn: { x: local ? 0 : START.x, z: local ? 0 : START.z, heading: 2.2 } };
  const boat = createBoat(scene, ocean, world);
  boat.autoTrim = autoTrim; boat.driveMult = driveMult;
  const rows = [], h = 1 / 30;
  let t = 0, shifted = false, gustMax = 0;
  for (let n = 0; n < 150 * 30; n++) {
    t += h; SHARED.time.value = t;
    if (local && !shifted && t >= SHIFT_AT_T) { shifted = true; O.shift(SHIFT.x, SHIFT.z); }   // the top of the frame
    const inp = script(t);
    boat.crewed = inp.crewed;
    ocean.update(t, boat.position);
    boat.update(h, t, inp.crewed ? inp : null);
    gustMax = Math.max(gustMax, boat.gust);
    if (n % 15 === 14) rows.push([t, boat.position.x + O.ORIGIN.x, boat.position.z + O.ORIGIN.z, boat.heading, boat.speed, boat.heel,
      boat.group.rotation.x, boat.group.rotation.z, boat.position.y, boat.boomAngle]);
  }
  ocean.offShift(); boat.offShift();
  O.shiftTo(0, 0);
  return { rows, gustMax, shifted };
}

// 1. The rule.
{
  const r = O.shiftFor(6100, -6200), r2 = O.shiftFor(-14000, 9000);
  ok('shiftFor: inside 6144 m no shift, past it the nearest multiple of 4096', r.dx === 0 && r.dz === -8192 && r2.dx === -12288 && r2.dz === 8192, JSON.stringify([r, r2]));
  ok('maybeShift: never off the open sea', O.maybeShift(9000, 9000, false) === false && O.ORIGIN.x === 0 && O.ORIGIN.z === 0);
  let threw = false; try { O.shift(4000, 0); } catch { threw = true; }
  ok('shift: only whole steps of 4096 m', threw && O.ORIGIN.x === 0);
  const seen = []; const off = O.onShift((dx, dz) => seen.push([dx, dz, O.ORIGIN.x, O.ORIGIN.z]));
  O.maybeShift(7000, -100, true); off(); O.shiftTo(0, 0);
  ok('maybeShift: shifts on the open sea, subscribers see the new origin', seen.length === 1 && seen[0].join() === '8192,0,8192,0', JSON.stringify(seen));
}
// 2. Home is untouched: every wave phase is exactly +0 at the home origin.
{
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  const ph = ocean.uniforms.uWavePh.value;
  ok('w.ph is exactly 0 at home', ph.length === 8 && ph.every((v) => v === 0 && !Object.is(v, -0)), JSON.stringify(ph));
  const u = ocean.uniforms;
  ok('origin offsets are 0 at home', [u.uOrgWq.value, u.uOrgRip.value, u.uSdLace.value, u.uSdOrg.value].every((v) => v.toArray().every((x) => x === 0)));
  O.shiftTo(131072, -40960);
  ok('w.ph in [0, 2 pi) away from home', ph.every((v) => v >= 0 && v < Math.PI * 2) && ph.some((v) => v > 0));
  // heightAt at local (x, z) with the origin at O equals heightAt at global (x + O) with the origin at home (to float64 rounding)
  let worst = 0;
  const pts = [[0, 0], [123.4, -56.7], [-3000.5, 2500.25], [5000, 5000]];
  const local = pts.map(([x, z]) => ocean.heightAt(x, z, 37.5));
  O.shiftTo(0, 0);
  pts.forEach(([x, z], i) => { worst = Math.max(worst, Math.abs(local[i] - ocean.heightAt(x + 131072, z - 40960, 37.5))); });
  ok('heightAt: local + w.ph = global, within 1e-9 m', worst < 1e-9, `worst ${worst.toExponential(2)} m`);
  ocean.offShift();
}
// 3. The cat's-paws are hashed by global place: the same field before and after a shift.
{
  const G = createGusts(); let worst = 0, any = 0;
  const probe = [];
  G.update(50, 0.8, 7, 1, 10000, -2000);
  for (let i = 0; i < 400; i++) { const x = 9000 + (i % 20) * 97.3, z = -3000 + Math.floor(i / 20) * 101.1; const g = G.at(x, z, 50); probe.push(g); any += g > 0; }
  O.shift(8192, -4096);
  G.update(50, 0.8, 7, 1, 10000 - 8192, -2000 + 4096);
  for (let i = 0; i < 400; i++) { const x = 9000 + (i % 20) * 97.3 - 8192, z = -3000 + Math.floor(i / 20) * 101.1 + 4096; worst = Math.max(worst, Math.abs(G.at(x, z, 50) - probe[i])); }
  const win = G.uniforms.uGustWin.value.clone();
  O.shiftTo(0, 0);   // the gust subscriber moves the window back with the origin, before the next update
  const back = G.uniforms.uGustWin.value.x;
  ok('gusts: the same paws at a global place after a shift', worst < 1e-12 && any > 20, `worst ${worst.toExponential(2)}, ${any} of 400 points in a paw`);
  ok('gusts: the water\'s window is local', win.x === (Math.floor(10000 / 200) - 8) * 200 - 8192 && back === win.x + 8192, `window x ${win.x}, ${back} after the shift home`);
  G.offShift();
}
// 4. The sailing, shifted and unshifted.
for (const gust of [false, true]) {
  for (const [name, autoTrim, driveMult] of [['manual', false, 1], ['autoTrim', true, 1], ['upgraded', true, 1.3]]) {
    const A = run({ local: false, gust, autoTrim, driveMult }), B = run({ local: true, gust, autoTrim, driveMult });
    let dPos = 0, dAng = 0, dOther = 0;
    for (let i = 0; i < A.rows.length; i++) {
      const a = A.rows[i], b = B.rows[i];
      dPos = Math.max(dPos, Math.hypot(a[1] - b[1], a[2] - b[2]));
      dAng = Math.max(dAng, Math.abs(a[3] - b[3]), Math.abs(a[5] - b[5]), Math.abs(a[6] - b[6]), Math.abs(a[7] - b[7]), Math.abs(a[9] - b[9]));
      dOther = Math.max(dOther, Math.abs(a[4] - b[4]), Math.abs(a[8] - b[8]));
    }
    const end = A.rows.at(-1);
    ok(`${gust ? 'gusts on ' : 'gusts off'} ${name}: shifted run follows the unshifted one`, B.shifted && dPos < 1e-6 && dAng < 1e-9 && dOther < 1e-6,
      `position ${dPos.toExponential(2)} m, angles ${dAng.toExponential(2)} rad, speed/heave ${dOther.toExponential(2)}; strongest paw ${(A.gustMax * 100).toFixed(1)}%; end ${(end[1] - START.x).toFixed(2)} ${(end[2] - START.z).toFixed(2)} from the start`);
  }
}
// 5. The weather cells (last: createWeather sets the ocean's module-wide wind and sea) are region-local (origin.js REGION_FRAME, home 0): a local place reads the cells at local + ORIGIN -
// REGION_FRAME, and the latest lightning strike moves with a shift.
{
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), ocean = createOcean(scene);
  const W = createWeather({ scene, camera, ocean });
  W.update(1 / 30, 1, { x: 0, y: 0, z: 0 });
  const same = (a, b) => Math.abs(a.sigma - b.sigma) < 1e-12 && Math.abs(a.fog - b.fog) < 1e-12 && Math.abs(a.veer - b.veer) < 1e-12;   // ((x - 8192) + 8192 may round)
  let all = true, wet = 0;
  for (let i = 0; i < 60; i++) {
    const x = -7000 + i * 233.3, z = 6000 - i * 197.1, T = 900 + i * 377;
    const home = W.at(x, z, T), raw = weatherSample(x, z, T, { sigma: 0, fog: 0, veer: 0 });
    O.shiftTo(8192, -4096);
    const away = W.at(x - 8192, z + 4096, T);
    O.setRegionFrame(8192, -4096);
    const own = W.at(x, z, T);   // a region at (8192, -4096) with the origin on it: its own coordinates are local
    O.setRegionFrame(0, 0); O.shiftTo(0, 0);
    all = all && same(home, raw) && same(home, away) && same(home, own); wet += home.sigma > 0.06;
  }
  ok('weather: the cells are read region-local, whatever the origin', all && wet > 3, `${wet} of 60 samples under a cell`);
  W.strike(); const s0 = W.lastStrike;
  O.shift(4096, 0); const s1 = W.lastStrike; O.shiftTo(0, 0);
  ok('weather: the latest strike moves with the origin', s1.x === s0.x - 4096 && s1.z === s0.z, `${s0.x.toFixed(2)} -> ${s1.x.toFixed(2)}`);
  W.offShift(); ocean.offShift();
}
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
