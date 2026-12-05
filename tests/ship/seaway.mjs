// Rough-water A/B for "the water moves the boat" (headless, in node). Every boat size, fixed scripts, numbers only.
//   node tests/ship/seaway.mjs old [rev]   -> runs the ocean.js of git <rev> (default: the branch base), writes tests/ship/seaway-old.json
//   node tests/ship/seaway.mjs new         -> runs the working-tree ocean.js, prints before / after side by side
//   node tests/ship/seaway.mjs new 0,3 run,beat squall   -> some tiers, scenarios (adrift run quarter beam beat gust) and seas only
//   (old takes the same filters, with 'all' for any of them; its results are merged into seaway-old.json)
// What it measures, per tier (0 sloop .. 3 three-master) and sea state:
//   follow   how well the hull rides the surface: hull waterline height minus the real wave height (m, rms and worst)
//            at the bow, the stern and both sides amidships (the steady lean from the wind is taken out for the sides),
//            and over 9 stations along both sides
//   run      running before a following sea: mean and top speed, surf rides (speed held 15% over the flat-water speed for 1 s)
//   beat     close-hauled into a head sea: mean speed (the old boat ignores the waves, so old = flat water), worst dips
//   gust     heel and wind when a gust patch crosses her (once the gust field exists)
import { register } from 'node:module';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
register('./hooks.mjs', import.meta.url);
const which = process.argv[2] || 'new', here = new URL('.', import.meta.url);
const BASE = 'c4c54c5';   // the snapshot the seaway branch started from
let modUrl = new URL('../../ocean.js', here).href;
if (which === 'old') {
  const src = execSync(`git show ${BASE}:ocean.js`, { cwd: new URL('../..', here).pathname, maxBuffer: 1 << 26 }).toString()
    .replaceAll("from './", "from '../../");
  fs.writeFileSync(new URL('.old-ocean.mjs', here), src);
  modUrl = new URL('.old-ocean.mjs', here).href;
}
if (which === 'new' && process.env.SEAWAY_OCEAN) {   // try an ocean.js that lives somewhere else (work in progress)
  fs.writeFileSync(new URL('.wip-ocean.mjs', here), fs.readFileSync(process.env.SEAWAY_OCEAN, 'utf8').replaceAll("from './", "from '../../"));
  modUrl = new URL('.wip-ocean.mjs', here).href;
}
const arg = (i) => (process.argv[i] && process.argv[i] !== 'all' ? process.argv[i].split(',') : null);
const onlyTiers = arg(3), onlyScenes = arg(4), onlySeas = arg(5), want = (sc) => !onlyScenes || onlyScenes.includes(sc);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import(modUrl);
const { hullMaskProfile, HULL_MASK_N, refitBoatModel } = await import('../../ship.js');
const { applyTune, createSailPlan } = await import('../../shipyard.js');

const TUNE = process.env.SEAWAY_TUNE ? JSON.parse(process.env.SEAWAY_TUNE) : null;   // tuning sweeps: {"ride":{"lead":0.5}}
const h = 1 / 30, TAU = Math.PI * 2, WAVE_DIR = 0.8;
const wrapPi = (a) => a - TAU * Math.round(a / TAU), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const SEAS = {   // weather.js numbers: breezy / squall / storm
  calm: { windSpeed: 7, wave: 1, chop: 1, reef: 0 },
  breezy: { windSpeed: 9.5, wave: 1.4, chop: 1.3, reef: 0 },
  squall: { windSpeed: 12.6, wave: 2.0, chop: 1.7, reef: 1 },
  storm: { windSpeed: 16, wave: 3.1, chop: 2.3, reef: 2 },
};

function make(tier, sea, heading) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  ocean.setWeather({ windDir: WAVE_DIR, windSpeed: sea.windSpeed, wave: sea.wave, chop: sea.chop, gust: sea.gust ?? 0 }); ocean.setRogue(null);
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading } });
  if (tier) { refitBoatModel(boat.debug.model, ocean.look, { tier }); }
  applyTune(boat, tier, {}); const plan = createSailPlan(boat, tier); if (plan) { plan.auto = true; plan.followReef(sea.reef); }
  boat.autoTrim = true; boat.reef = sea.reef;
  if (TUNE && boat.debug.seaway) { for (const k of Object.keys(TUNE)) { const o = boat.debug.seaway[k]; if (o && typeof o === 'object') Object.assign(o, TUNE[k]); } boat.debug.seaway.shape?.(99); }
  const mask = new Float32Array(HULL_MASK_N * 4), Z = hullMaskProfile(tier, mask);
  const st = (zb, k) => { const u = clamp((zb - Z.z0) / (Z.z1 - Z.z0), 0, 1) * (HULL_MASK_N - 1), i = Math.min(Math.floor(u), HULL_MASK_N - 2), f = u - i; return mask[i * 4 + k] + (mask[i * 4 + 4 + k] - mask[i * 4 + k]) * f; };
  const half = (zb) => st(zb, 0) * Math.pow(clamp((0 - st(zb, 2)) / Math.max(st(zb, 1) - st(zb, 2), 1e-3), 0, 1), st(zb, 3));   // half beam on the design waterline
  const L = Z.z1 - Z.z0, mid = (Z.z0 + Z.z1) / 2;
  const pts = { bow: [0, Z.z1 - 0.06 * L], stern: [0, Z.z0 + 0.06 * L], port: [half(mid), mid], starboard: [-half(mid), mid] };
  const line = []; for (let i = 0; i < 9; i++) { const z = Z.z0 + L * (0.04 + 0.92 * i / 8); line.push([half(z) + 1e-3, z], [-half(z) - 1e-3, z]); }
  const S = { scene, ocean, boat, plan, t: 0, input: { rudder: 0, trim: 0 }, course: heading, pts, line, L, Z, freeboardBow: st(Z.z1 - 0.06 * L, 1) };
  const o3 = new THREE.Object3D(), v = new THREE.Vector3(); o3.rotation.order = 'YXZ';
  // Height of a hull waterline point above the real water there (m), with the wind's steady lean taken out.
  S.pose = () => { const d = boat.debug.st, lean = d.heel + d.kick - d.yawRate * boat.speed * 0.02; o3.position.copy(boat.position); o3.position.y = d.heave; o3.rotation.set(-d.pitch, boat.heading, d.roll - lean); o3.updateMatrix(); };
  S.gap = (p) => { v.set(p[0], 0, p[1]).applyMatrix4(o3.matrix); return v.y - ocean.heightAt(v.x, v.z, S.t); };
  S.step = (each) => {
    S.t += h; SHARED.time.value = S.t;
    if (S.course != null) S.input.rudder = clamp(3 * wrapPi(S.course - boat.heading) - 1.2 * boat.yawRate, -1, 1);
    if (plan) plan.dt = h;
    ocean.update(S.t, boat.position); boat.update(h, S.t, boat.crewed ? S.input : null);
    if (each) each(S);
  };
  S.run = (sec, each) => { for (let n = 0; n < Math.round(sec / h); n++) S.step(each); };
  return S;
}
const acc = () => ({ n: 0, s: 0, s2: 0, max: 0, min: 1e9, add(x) { this.n++; this.s += x; this.s2 += x * x; if (Math.abs(x) > this.max) this.max = Math.abs(x); if (x < this.min) this.min = x; }, get mean() { return this.s / this.n; }, get rms() { return Math.sqrt(this.s2 / this.n); } });
const r2 = (x) => +x.toFixed(2), r3 = (x) => +x.toFixed(3);

// One sailing leg: follow numbers, speed numbers, slam numbers.
function leg(tier, seaName, courseOff, secs = 150, ref = null) {
  const sea = SEAS[seaName], S = make(tier, sea, WAVE_DIR + courseOff), B = S.boat, d = B.debug.st;
  S.run(20);
  const E = { bow: acc(), stern: acc(), port: acc(), starboard: acc(), line: acc() }, sp = acc(), pitch = acc(), roll = acc();
  let buried = 0, slam35 = 0, slam90 = 0, broach = 0, n = 0, surfT = 0, rides = 0, ride = 0, longest = 0, dips = 0, bad = false;
  S.run(secs, () => {
    S.pose();
    for (const k of ['bow', 'stern', 'port', 'starboard']) E[k].add(S.gap(S.pts[k]));
    for (const p of S.line) E.line.add(S.gap(p));
    if (S.gap(S.pts.bow) < -S.freeboardBow) buried++;
    sp.add(B.speed); pitch.add(d.pitch); roll.add(d.roll - d.heel);
    const slam = Math.max(0, -d.pitchV); if (slam > 0.35) slam35++; if (slam > 0.9) slam90++;
    if (B.broaching) broach++;
    if (ref && B.speed > 1.15 * ref) { ride += h; surfT += h; } else { if (ride >= 1) { rides++; longest = Math.max(longest, ride); } ride = 0; }
    if (ref && B.speed < 0.7 * ref) dips++;
    if (!Number.isFinite(B.speed + B.position.x + d.pitch + d.roll + d.heave)) bad = true;
    n++;
  });
  if (ride >= 1) { rides++; longest = Math.max(longest, ride); }
  return {
    follow: { bow: [r3(E.bow.rms), r2(E.bow.max)], stern: [r3(E.stern.rms), r2(E.stern.max)], port: [r3(E.port.rms), r2(E.port.max)], starboard: [r3(E.starboard.rms), r2(E.starboard.max)], line: r3(E.line.rms) },
    speed: { mean: r2(sp.mean), max: r2(sp.max), min: r2(sp.min) }, pitchRms: r3(pitch.rms), rollRms: r3(roll.rms), bowUnderPct: r2(100 * buried / n),
    slam35Pct: r2(100 * slam35 / n), slam90Pct: r2(100 * slam90 / n), broachPct: r2(100 * broach / n),
    surf: ref ? { ridesPerMin: r2(rides / (secs / 60)), pctTime: r2(100 * surfT / secs), longest: r2(longest) } : null,
    dipsPct: ref ? r2(100 * dips / n) : null, finite: !bad,
  };
}
// Lying to with nobody aboard (no sails, no heel): pure wave following.
function adrift(tier, seaName) {
  const S = make(tier, SEAS[seaName], WAVE_DIR + 1.2), B = S.boat; B.crewed = false; S.course = null;
  S.run(15);
  const E = { bow: acc(), stern: acc(), port: acc(), starboard: acc(), line: acc() };
  S.run(60, () => { S.pose(); for (const k of ['bow', 'stern', 'port', 'starboard']) E[k].add(S.gap(S.pts[k])); for (const p of S.line) E.line.add(S.gap(p)); });
  return { bow: [r3(E.bow.rms), r2(E.bow.max)], stern: [r3(E.stern.rms), r2(E.stern.max)], port: [r3(E.port.rms), r2(E.port.max)], starboard: [r3(E.starboard.rms), r2(E.starboard.max)], line: r3(E.line.rms) };
}
// Gusts: a beam reach through the gust field. Heel against the wind she feels; how far ahead a patch can be seen.
function gusts(tier, seaName, gust) {
  const sea = { ...SEAS[seaName], gust }, S = make(tier, sea, WAVE_DIR + Math.PI / 2), B = S.boat, O = S.ocean;
  if (!O.gustAt) return null;
  S.run(30);
  const rows = []; let n = 0; const g = acc(), heel = acc();
  S.run(180, () => {
    const k = O.gustAt(B.position.x, B.position.z, S.t); g.add(k); heel.add(Math.abs(B.heel));
    if (n++ % 6 === 0) rows.push([k, Math.abs(B.heel), B.speed, B.aws]);
  });
  // heel response: mean |heel| in the strongest fifth of the gust field against the weakest fifth; the correlation of the two
  const srt = rows.slice().sort((a, b) => a[0] - b[0]), q = Math.floor(rows.length / 5), mean = (a, c) => a.reduce((s, r) => s + r[c], 0) / a.length;
  const lo = srt.slice(0, q), hi = srt.slice(-q);
  const mg = mean(rows, 0), mh = mean(rows, 1); let sgh = 0, sgg = 0, shh = 0;
  // the heel lags the wind by about half a second: correlate with the gust 0.6 s earlier
  for (let i = 3; i < rows.length; i++) { const a = rows[i - 3][0] - mg, b = rows[i][1] - mh; sgh += a * b; sgg += a * a; shh += b * b; }
  return { gustMin: r3(g.min), gustMax: r3(g.max), gustRms: r3(g.rms), heelLull: r3(mean(lo, 1)), heelGust: r3(mean(hi, 1)), heelMax: r3(heel.max), speedLull: r2(mean(lo, 2)), speedGust: r2(mean(hi, 2)),
    corr: r2(sgh / Math.sqrt(sgg * shh + 1e-12)) };
}

const tiers = onlyTiers ? onlyTiers.map(Number) : [0, 1, 2, 3];
const oldFile = new URL('seaway-old.json', here);
const old = fs.existsSync(oldFile) ? JSON.parse(fs.readFileSync(oldFile)) : {};
const out = {};
for (const tier of tiers) {
  const T = out[tier] = {};
  for (const sea of ['calm', 'breezy', 'squall', 'storm']) {
    if (onlySeas && !onlySeas.includes(sea)) continue;
    const o = which === 'new' ? old[tier]?.[sea] : null, R = T[sea] = {};
    if (want('adrift')) R.adrift = adrift(tier, sea);
    if (want('run')) R.run = leg(tier, sea, 0, 150, o?.run?.speed.mean ?? null);                 // dead before the sea
    if (want('quarter')) R.quarter = leg(tier, sea, 0.5, 150, o?.quarter?.speed.mean ?? null);   // sea on the quarter
    if (want('beam')) R.beam = leg(tier, sea, Math.PI / 2, 150, o?.beam?.speed.mean ?? null);
    if (want('beat')) R.beat = leg(tier, sea, Math.PI - 0.9, 150, o?.beat?.speed.mean ?? null);   // close-hauled into it
    if (want('gust') && sea !== 'calm') R.gust = gusts(tier, sea, sea === 'breezy' ? 0.5 : 1);
    if (which === 'old') { old[tier] ??= {}; old[tier][sea] = { ...old[tier][sea], ...R }; fs.writeFileSync(oldFile, JSON.stringify(old)); }
    process.stderr.write(`tier ${tier} ${sea} done\n`);
  }
}
if (which === 'old') fs.unlinkSync(new URL('.old-ocean.mjs', here));
const NAMES = ['sloop', 'cutter', 'schooner', 'three-master', 'dinghy', 'flats skiff'];
const pad = (s, n) => String(s).padEnd(n), ab = (a, b) => (a == null ? '   -  ' : (+a).toFixed(2)) + ' > ' + (+b).toFixed(2);
for (const tier of tiers) {
  console.log(`\n== tier ${tier} (${NAMES[tier]}) ==  before > after`);
  for (const sea of Object.keys(out[tier])) {
    const N = out[tier][sea], O = which === 'new' ? old[tier]?.[sea] : null;
    for (const sc of Object.keys(N)) {
      const n = N[sc], o = O?.[sc];
      if (!n) continue;
      if (sc === 'gust') { console.log(`  ${pad(sea, 7)} gust     field ${n.gustMin}..${n.gustMax}  |heel| lull ${n.heelLull} gust ${n.heelGust} max ${n.heelMax} rad  speed lull ${n.speedLull} gust ${n.speedGust}  corr(heel, gust) ${n.corr}`); continue; }
      const f = sc === 'adrift' ? n : n.follow, fo = o ? (sc === 'adrift' ? o : o.follow) : null;
      let s = `  ${pad(sea, 7)} ${pad(sc, 8)} follow rms m: bow ${ab(fo?.bow[0], f.bow[0])}  stern ${ab(fo?.stern[0], f.stern[0])}  sides ${ab(fo && (fo.port[0] + fo.starboard[0]) / 2, (f.port[0] + f.starboard[0]) / 2)}  waterline ${ab(fo?.line, f.line)}  worst bow ${ab(fo?.bow[1], f.bow[1])}`;
      console.log(s);
      if (sc !== 'adrift') {
        console.log(`  ${pad('', 16)} speed mean ${ab(o?.speed.mean, n.speed.mean)} max ${ab(o?.speed.max, n.speed.max)} min ${ab(o?.speed.min, n.speed.min)}` +
          (n.surf ? `  surf rides/min ${n.surf.ridesPerMin} (${n.surf.pctTime}% of the time, longest ${n.surf.longest} s)  dips<70% ${n.dipsPct}%` : '') +
          `  bow under ${ab(o?.bowUnderPct, n.bowUnderPct)}%  slam>0.35 ${ab(o?.slam35Pct, n.slam35Pct)}% >0.9 ${ab(o?.slam90Pct, n.slam90Pct)}%  broach ${ab(o?.broachPct, n.broachPct)}%${n.finite ? '' : '  NOT FINITE'}`);
      }
    }
  }
}
if (which === 'new') fs.writeFileSync(new URL('seaway-new.json', here), JSON.stringify(out));
