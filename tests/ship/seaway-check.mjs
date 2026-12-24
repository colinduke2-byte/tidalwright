// Seaway physics checks (headless, in node): the water moves the boat, with pass / fail limits. Every boat size.
//   node tests/ship/seaway-check.mjs [calm,surf,head,comfort,gust,field] [tiers, default 0,1,2,3,4,5]
// calm   the tests/ship/trace.mjs script with no cat's-paws (gust 0) must match tests/ship/trace-old.json within CALM_TOL;
//        with the default cat's-paws of a fair breeze it prints how far it moves (documented, not a limit)
// surf   running dead before a storm sea: speed against the same leg with the wave push switched off (no surfing):
//        mean and top speed must rise, she must spend time surfing; and no runaway
// head   close-hauled into a storm sea: mean speed must drop against the same leg without the wave push, but she must
//        keep sailing (no stall)
// comfort close-hauled into a breezy and a storm sea: the motion must be kind (no jolts in her way, no hard pitching):
//        surge (fore and aft deceleration) and pitch acceleration, with limits
// gust   a beam reach through a breezy sea's cat's-paws: heel in the paws against the lulls, and its correlation with the
//        field the water draws
// field  the gust field the water draws (the texture of gusts.js) is the one the boat reads (ocean.gustAt)
import { register } from 'node:module';
import fs from 'node:fs';
register('./hooks.mjs', import.meta.url);
const here = new URL('.', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, IRONS } = await import('../../ocean.js');
const { refitBoatModel } = await import('../../ship.js');
const { applyTune, createSailPlan } = await import('../../shipyard.js');
const { GUST } = await import('../../gusts.js'), { FORCE } = await import('../../seaforce.js');

const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : ['calm', 'surf', 'head', 'comfort', 'gust', 'field'];
const tiers = process.argv[3] ? process.argv[3].split(',').map(Number) : [0, 1, 2, 3, 4, 5];
const NAMES = ['sloop', 'cutter', 'schooner', 'three-master', 'dinghy', 'flats skiff'];
const CALM_TOL = 1e-9;
const h = 1 / 30, TAU = Math.PI * 2, WAVE_DIR = 0.8;
const wrapPi = (a) => a - TAU * Math.round(a / TAU), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const SEAS = { breezy: { windSpeed: 9.5, wave: 1.4, chop: 1.3, reef: 0 }, storm: { windSpeed: 16, wave: 3.1, chop: 2.3, reef: 2 } };
let fails = 0;
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++; };

// ── calm: the trace script ──
// The record was made with the helm of version 69 and before a boat felt her own wake (heel.js HELM_TABLE, seaforce.js createTrack): the old helm is put
// back and her own wake is off while this is sailed, so the limit still guards everything else to the last bit. Those two: turn-node.mjs.
// The same for the help a boat gets that lies dead in the wind after a missed tack (ocean.js IRONS: irons-node.mjs).
const OLD_HELM = { rateK: 1, lagK: 1, flowK: 1, turnDrag: 0.12, turnLean: -0.02, skid: 0 };
function trace(gust) { const wait = IRONS.wait; IRONS.wait = Infinity; try { return traceRun(gust); } finally { IRONS.wait = wait; } }
function traceRun(gust) {
  const script = (t) => {
    const i = { rudder: 0, trim: 0, crewed: true };
    if (t >= 12 && t < 16) i.rudder = 1; if (t >= 22 && t < 25) i.trim = 1; if (t >= 30 && t < 39) i.rudder = -1; if (t >= 39 && t < 43) i.trim = -1;
    if (t >= 50 && t < 62) i.rudder = 1; if (t >= 62 && t < 64) i.trim = 1; if (t >= 75 && t < 81) i.rudder = -0.5; if (t >= 81 && t < 86) i.trim = -1;
    if (t >= 95 && t < 104) i.rudder = -1; if (t >= 112 && t < 118) i.crewed = false; if (t >= 125 && t < 131) i.rudder = 1; if (t >= 131 && t < 134) i.trim = 1;
    return i;
  };
  const run = (autoTrim, driveMult) => {
    const scene = new THREE.Scene(), ocean = createOcean(scene);
    ocean.setWeather({ windDir: WAVE_DIR, windSpeed: 7, wave: 1, chop: 1, gust }); ocean.setRogue(null);
    const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 2.2 } });
    Object.assign(boat.tune, OLD_HELM);
    boat.autoTrim = autoTrim; boat.driveMult = driveMult;
    const rows = []; let t = 0, gmax = 0;
    for (let n = 0; n < 150 * 30; n++) {
      t += h; SHARED.time.value = t;
      const inp = script(t); boat.crewed = inp.crewed;
      ocean.update(t, boat.position); boat.update(h, t, inp.crewed ? inp : null);
      gmax = Math.max(gmax, boat.gust);
      if (n % 15 === 14) rows.push([+t.toFixed(3), boat.position.x, boat.position.z, boat.heading, boat.speed, boat.heel,
        boat.group.rotation.x, boat.group.rotation.z, boat.position.y, boat.sheet, boat.boomAngle, boat.hoist, boat.luffing, boat.trimQuality]);
    }
    rows.gmax = gmax;
    return rows;
  };
  return { manual: run(false, 1), autoTrim: run(true, 1), upgraded: run(true, 1.3) };
}
const COLS = ['x', 'z', 'heading', 'speed', 'heel', 'pitch', 'roll', 'heave', 'sheet', 'boom', 'hoist', 'luff', 'trim'];
function compare(old, now) {
  let worst = 0; const per = {};
  for (const k of Object.keys(old)) {
    const a = old[k], b = now[k], mx = COLS.map(() => 0);
    for (let i = 0; i < a.length; i++) for (let c = 1; c <= COLS.length; c++) mx[c - 1] = Math.max(mx[c - 1], Math.abs(a[i][c] - b[i][c]));
    per[k] = mx; worst = Math.max(worst, ...mx);
  }
  return { worst, per };
}
if (only.includes('calm')) {
  console.log('calm: the trace.mjs script, fair-weather sea (wave 1), sloop');
  const old = JSON.parse(fs.readFileSync(new URL('trace-old.json', here)));
  const own = FORCE.own; FORCE.own = 0;
  const c0 = compare(old, trace(0));
  check(c0.worst < CALM_TOL, `no cat's-paws: worst |new - old| over every column ${c0.worst.toExponential(2)} (limit ${CALM_TOL})`);
  const now = trace(null), c1 = compare(old, now); FORCE.own = own;
  for (const k of Object.keys(c1.per)) {
    const m = c1.per[k], spd = (r) => r.reduce((s, x) => s + x[4], 0) / r.length, hl = (r) => r.reduce((s, x) => s + Math.abs(x[5]), 0) / r.length;
    console.log(`  with the fair-breeze cat's-paws (${k}): strongest paw felt +${(100 * now[k].gmax).toFixed(0)}% wind; max |new - old| heel ${m[4].toFixed(3)} rad, speed ${m[3].toFixed(2)} m/s, heading ${m[2].toFixed(3)} rad, end position ${Math.hypot(now[k].at(-1)[1] - old[k].at(-1)[1], now[k].at(-1)[2] - old[k].at(-1)[2]).toFixed(1)} m;` +
      ` mean speed ${spd(old[k]).toFixed(3)} > ${spd(now[k]).toFixed(3)} m/s, mean |heel| ${hl(old[k]).toFixed(3)} > ${hl(now[k]).toFixed(3)} rad`);
  }
}

// ── rough-water legs ──
function make(tier, sea, heading, gust = 0) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windDir: WAVE_DIR, windSpeed: sea.windSpeed, wave: sea.wave, chop: sea.chop, gust }); ocean.setRogue(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading } });
  if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier });
  applyTune(boat, tier, {}); const plan = createSailPlan(boat, tier); if (plan) { plan.auto = true; plan.followReef(sea.reef); }
  boat.autoTrim = true; boat.reef = sea.reef;
  const S = { ocean, boat, t: 0, course: heading, input: { rudder: 0, trim: 0 } };
  S.run = (sec, each) => {
    for (let n = 0; n < Math.round(sec / h); n++) {
      S.t += h; SHARED.time.value = S.t;
      S.input.rudder = clamp(3 * wrapPi(S.course - boat.heading) - 1.2 * boat.yawRate, -1, 1);
      if (plan) plan.dt = h;
      ocean.update(S.t, boat.position); boat.update(h, S.t, S.input);
      if (each) each(S);
    }
  };
  return S;
}
// The wave push (surfing and head seas) switched off: the reference leg. These are the module's own tuning objects.
function withoutPush(fn) {
  const probe = make(0, SEAS.storm, 0).boat.debug.seaway, keep = { g: probe.surf.g, plane: probe.surf.plane, k: probe.head.k };
  probe.surf.g = 0; probe.surf.plane = 0; probe.head.k = 0;
  try { return fn(); } finally { probe.surf.g = keep.g; probe.surf.plane = keep.plane; probe.head.k = keep.k; }
}
function leg(tier, seaName, off, secs = 150) {
  const S = make(tier, SEAS[seaName], WAVE_DIR + off), B = S.boat;
  S.run(20);
  let n = 0, s = 0, max = 0, min = 1e9, surfT = 0, finite = true, slow = 0;
  S.run(secs, () => {
    n++; s += B.speed; max = Math.max(max, B.speed); min = Math.min(min, B.speed);
    if (B.surfing > 0.5) surfT += h;
    if (!Number.isFinite(B.speed + B.position.x + B.debug.st.pitch)) finite = false;
  });
  return { mean: s / n, max, min, surfPct: 100 * surfT / secs, finite };
}
const f2 = (x) => x.toFixed(2);
if (only.includes('surf')) {
  console.log('surf: running dead before a storm sea (wave 3.1, 16 m/s, second reef), 150 s');
  for (const tier of tiers) {
    const ref = withoutPush(() => leg(tier, 'storm', 0)), now = leg(tier, 'storm', 0);
    console.log(`  ${NAMES[tier]}: speed mean ${f2(ref.mean)} > ${f2(now.mean)} m/s (${f2(100 * (now.mean / ref.mean - 1))}%), top ${f2(ref.max)} > ${f2(now.max)} m/s (${f2(100 * (now.max / ref.max - 1))}%), surfing ${f2(now.surfPct)}% of the time`);
    check(now.finite && now.mean > ref.mean * 1.02, `${NAMES[tier]} gains way on following seas (mean +2% or more)`);
    check(now.max > ref.max * 1.1, `${NAMES[tier]} surfs (top speed +10% or more)`);
    check(now.surfPct > 3, `${NAMES[tier]} is carried on a face more than 3% of the time`);
    check(now.max < ref.max * 1.6, `${NAMES[tier]} no runaway (top speed under +60%)`);
  }
}
if (only.includes('head')) {
  console.log('head: close-hauled into a storm sea, 150 s');
  for (const tier of tiers) {
    const ref = withoutPush(() => leg(tier, 'storm', Math.PI - 0.9)), now = leg(tier, 'storm', Math.PI - 0.9);
    console.log(`  ${NAMES[tier]}: speed mean ${f2(ref.mean)} > ${f2(now.mean)} m/s (${f2(100 * (now.mean / ref.mean - 1))}%), min ${f2(ref.min)} > ${f2(now.min)} m/s`);
    check(now.finite && now.mean < ref.mean * 0.97, `${NAMES[tier]} is slowed by head seas (mean -3% or more)`);
    check(now.mean > ref.mean * 0.7, `${NAMES[tier]} keeps sailing (mean above 70% of flat-water)`);
  }
}
if (only.includes('comfort')) {
  // The jolts a person at the helm would feel: how hard her way is checked (deceleration, m/s^2) and how hard she is
  // pitched (pitch acceleration, deg/s^2). Before the comfort tuning the sloop was checked at up to 3.4 m/s^2 in a breezy
  // head sea and by more than 1 m/s^2 for 20% of the time in a storm.
  console.log('comfort: close-hauled into a breezy and a storm sea, 150 s');
  const LIM = { breezy: { decMax: 1.5, dec1: 1, pitchAcc: 32 }, storm: { decMax: 4, dec1: 11, pitchAcc: 60 } };   // (dec1 was 8 while a full storm's sea was 6 to 7 m; its long hills are 9 to 10 m now, and a schooner climbs them)
  for (const tier of tiers) for (const sea of ['breezy', 'storm']) {
    const S = make(tier, SEAS[sea], WAVE_DIR + Math.PI - 0.9), B = S.boat, d = B.debug.st;
    S.run(20);
    let n = 0, pa2 = 0, dec1 = 0, decMax = 0, pv = d.pitchV, v0 = B.speed;
    S.run(150, () => {
      const pa = (d.pitchV - pv) / h, ac = (B.speed - v0) / h; pv = d.pitchV; v0 = B.speed;
      n++; pa2 += pa * pa; if (ac < -1) dec1++; decMax = Math.max(decMax, -ac);
    });
    const L = LIM[sea], par = Math.sqrt(pa2 / n) * 180 / Math.PI, d1 = 100 * dec1 / n;
    console.log(`  ${NAMES[tier]} ${sea}: hardest check ${f2(decMax)} m/s^2, checked by more than 1 m/s^2 ${f2(d1)}% of the time, pitch acceleration rms ${par.toFixed(0)} deg/s^2`);
    check(decMax < L.decMax && d1 < L.dec1, `${NAMES[tier]} ${sea}: no jolts in her way (hardest under ${L.decMax} m/s^2, over 1 m/s^2 under ${L.dec1}% of the time)`);
    check(par < L.pitchAcc, `${NAMES[tier]} ${sea}: pitching kind enough (pitch acceleration rms under ${L.pitchAcc} deg/s^2)`);
  }
}
// 450 s: long enough that every boat, at her own speed, crosses at least one strong paw (at 300 s the flats skiff's
// track met nothing over +15%, which says nothing about her, only about where she happened to sail).
const GUST_SECS = 450;
if (only.includes('gust')) {
  // The same leg twice, without and with the paws; the wind's own swings over time (ocean.js windAt) are in both, so the
  // difference in heel is what the paws do. Pairs are taken at the same moment.
  console.log("gust: beam reach through a breezy sea (9.5 m/s), without and with its cat's-paws (gust strength 1), ${GUST_SECS} s");
  const reach = (tier, gust, side = 1) => {
    const S = make(tier, SEAS.breezy, WAVE_DIR + side * Math.PI / 2, gust), B = S.boat, O = S.ocean, rows = [];
    S.run(30); let k = 0;
    S.run(GUST_SECS, () => { if (k++ % 3 === 0) rows.push([O.gustAt(B.position.x, B.position.z, S.t), Math.abs(B.heel), B.speed]); });
    return rows;
  };
  for (const tier of tiers) {
    // the starboard reach first; a boat whose track there meets no strong paw (the three-master's, on main in December 2026)
    // sails the port reach instead: where she happened to sail says nothing about her
    let side = 1, calm = reach(tier, 0), rows = reach(tier, 1);
    if (Math.max(...rows.map((r) => r[0])) <= 0.15) { side = -1; calm = reach(tier, 0, side); rows = reach(tier, 1, side); }
    const mean = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
    const dh = rows.map((r, i) => r[1] - calm[i][1]), g = rows.map((r) => r[0]);
    const inPaw = rows.map((r, i) => i).filter((i) => g[i] >= 0.1), out = rows.map((r, i) => i).filter((i) => g[i] === 0);
    // heel lags the paw by the hull's feel (GUST_LAG) and the heel spring: correlate with the field LAG steps before
    let best = -1, lagAt = 0;
    for (let L = 0; L <= 20; L++) {
      const a = g.slice(0, g.length - L), b = dh.slice(L), ma = mean(a), mb = mean(b);
      let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
      const c = sab / Math.sqrt(saa * sbb + 1e-12); if (c > best) { best = c; lagAt = L; }
    }
    const gmax = Math.max(...g), hIn = mean(inPaw.map((i) => rows[i][1])), hOut = mean(out.map((i) => rows[i][1]));
    const dIn = mean(inPaw.map((i) => dh[i])), sIn = mean(inPaw.map((i) => rows[i][2] - calm[i][2]));
    console.log(`  ${NAMES[tier]}${side < 0 ? ' (port reach)' : ''}: strongest paw +${(100 * gmax).toFixed(0)}% wind, ${f2(100 * inPaw.length / rows.length)}% of the time in one of +10% or more;` +
      ` |heel| outside ${hOut.toFixed(3)}, in the paws ${hIn.toFixed(3)} rad, which is ${dIn.toFixed(3)} rad (${(dIn * 180 / Math.PI).toFixed(1)} deg) more than the same moment with no paws; speed +${f2(sIn)} m/s;` +
      ` corr(extra heel, field) ${f2(best)} with the heel ${(lagAt * 3 * h).toFixed(1)} s behind`);
    check(gmax > 0.15, `${NAMES[tier]} meets real cat's-paws (strongest +15% wind or more)`);
    check(dIn > 0.02, `${NAMES[tier]} heels more in the paws (+0.02 rad or more against no paws)`);
    check(best > 0.7, `${NAMES[tier]} extra heel follows the field the water draws (correlation above 0.7)`);
    check(lagAt * 3 * h < 2.5, `${NAMES[tier]} answers a paw within 2.5 s`);
  }
}
if (only.includes('field')) {
  console.log('field: the texture the water draws against ocean.gustAt');
  const S = make(0, SEAS.breezy, 0, 1), O = S.ocean, G = O.gusts, U = G.uniforms;
  let worst = 0, cover = 0, n = 0;
  for (let t = 10; t < 400; t += 37) {
    SHARED.time.value = t; O.update(t, new THREE.Vector3(130 * t % 900, 0, -70 * t % 700));
    const tex = U.uGustTex.value.image.data, win = U.uGustWin.value, dir = U.uGustDir.value;
    for (let k = 0; k < 400; k++) {
      const gap = (win.w * win.z - 600) / 19, x = win.x + 300 + ((k * 37) % 20) * gap, z = win.y + 300 + Math.floor(k / 20) * gap;   // (the whole window, 300 m in from its edges)
      // the shader's twGust, in JS, from the texture
      const cx = Math.floor((x - win.x) / win.z), cz = Math.floor((z - win.y) / win.z); let g = 0;
      for (let j = cz - 1; j <= cz + 1; j++) for (let i = cx - 1; i <= cx + 1; i++) {
        if (i < 0 || j < 0 || i >= win.w || j >= win.w) continue;
        const o = (j * win.w + i) * 4, a = tex[o + 3]; if (a <= 0) continue;
        const rx = x - win.x - tex[o], rz = z - win.y - tex[o + 1], al = (rx * dir.x + rz * dir.y) / (tex[o + 2] * GUST.stretch), ac = (rx * dir.y - rz * dir.x) / tex[o + 2];
        const s = Math.max(1 - (al * al + ac * ac), 0); g += a * s * s;
      }
      const gpu = Math.min(g, 1) * GUST.peak, cpu = O.gustAt(x, z, t);
      worst = Math.max(worst, Math.abs(gpu - cpu)); if (cpu > 0) cover++; n++;
    }
  }
  console.log(`  ${n} points: ${f2(100 * cover / n)}% under a paw; worst |drawn - felt| ${worst.toExponential(2)}`);
  check(worst < 1e-4, 'the water draws the field the boat feels (within 1e-4)');
  check(cover / n > 0.08 && cover / n < 0.6, "cat's-paws cover a sensible share of the sea (8% to 60%)");
}
console.log(fails ? `\n${fails} check(s) FAILED` : '\nall checks passed');
process.exitCode = fails ? 1 : 0;
