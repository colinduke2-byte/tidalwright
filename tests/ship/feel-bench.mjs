// Every boat's feel in numbers (node only): node tests/ship/feel-bench.mjs [root folder of another copy] [--tier=0,3] [--json=file]
// Not a test: a table to compare two versions of the game with. In 7 m/s of wind on flat water:
//   to90 s from rest to 90 % of her beam reach speed; coast s from that speed to half of it with the sails down
//   half s for half a turn, full helm; loss % of her speed gone at the end of it; dia m across the turn; skid m/s sideways at most in it
//   tack s from close-hauled (52 deg) on one side to settled 52 deg on the other; low m/s least speed in it; back s until 90 % again
//   yaw63 s from putting the helm over to 63 % of her full rate of turn
// In the sea (wind 7, 9.5, 12.6, 16 m/s; wave 1, 1.4, 2, 3.1; reefed 0, 0, 1, 2): roll and pitch in degrees, rms about the mean and the
// most, on a beam reach; heave rms m; speed mean and its swing (rms) running before the sea; us: microseconds for one step of the boat.
import { register } from 'node:module';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
register('./hooks.mjs', import.meta.url);
const argv = process.argv.slice(2), root = argv.find((a) => !a.startsWith('--')), at = (f) => (root ? pathToFileURL(root.replace(/\/?$/, '/') + f).href : new URL('../../' + f, import.meta.url).href);
const opt = (n) => (argv.find((a) => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
const THREE = await import('three');
const { SHARED } = await import(at('shared.js')), { createOcean, createBoat } = await import(at('ocean.js')), { TIERS, applyTune, createSailPlan } = await import(at('shipyard.js')), { RIG, refitBoatModel } = await import(at('ship.js'));
{ const F = (await import(at('seaforce.js'))).FORCE; if (F && !argv.includes('--shoal')) F.shoal = 0; }   // she starts at home's shallows: the open sea is measured here (shoals: shoal-node.mjs)
if (process.env.TUNE) for (const [id, t] of Object.entries(JSON.parse(process.env.TUNE))) Object.assign(TIERS.find((T) => T.id === id).tune, t);   // try other numbers: TUNE='{"yacht":{"acc":1.1}}'
const h = 1 / 60, D = Math.PI / 180, wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), cl = (x) => Math.max(-1, Math.min(1, x));
export const SEAS = [[7, 1, 0], [9.5, 1.4, 0], [12.6, 2, 1], [16, 3.1, 2]];
export function make(tier, ws, wave, twa, reef = 0, opts = {}) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: ws, wave, chop: wave, gust: opts.gust ?? 0 });
  const wind = { dir: ocean.wind.dir, speed: ws }; ocean.windAt = () => wind;
  const boat = createBoat(scene, ocean, { groundAt: opts.groundAt || (() => -60), spawn: { x: 0, z: 0, heading: 0 } });
  if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier });
  applyTune(boat, tier, {}); const plan = createSailPlan(boat, tier); if (plan) plan.auto = true; boat.autoTrim = true;
  if (reef) { boat.restoreRig({ reef }); if (plan) plan.followReef(reef); }
  boat.heading = wind.dir + Math.PI - twa * D; let t = opts.t0 ?? 0; const cz = tier ? RIG[tier].cz : 0;
  const S = { scene, ocean, boat, wind, plan, get t() { return t; }, us: 0, n: 0, y: 0, pitch: 0, roll: 0,
    step(rudder, input = {}) {
      t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h;
      const h0 = boat.heading, a = process.hrtime.bigint(); boat.update(h, t, { rudder, trim: 0, crewed: true, ...input }); S.us += Number(process.hrtime.bigint() - a) / 1000; S.n++;
      if (cz) { const p = boat.position, h1 = boat.heading; p.x -= cz * (Math.sin(h1) - Math.sin(h0)); p.z -= cz * (Math.cos(h1) - Math.cos(h0)); p.y -= cz * Math.sin(boat.debug.st.pitch); }   // (as shipyard.js turns and pitches a long hull)
      S.pitch = boat.debug.st.pitch / D; S.roll = boat.debug.st.roll / D; S.y = boat.position.y + cz * Math.sin(boat.debug.st.pitch);
    },
    hold(a, secs, f) { for (let n = 0; n < secs / h; n++) { S.step(cl(3 * wrapPi(boat.twa - a * D) - 1.5 * boat.yawRate)); if (f) f(); } } };
  return S;
}
const stat = () => { let n = 0, s = 0, s2 = 0, lo = 1e9, hi = -1e9; return { add(x) { n++; s += x; s2 += x * x; lo = Math.min(lo, x); hi = Math.max(hi, x); }, get mean() { return s / n; }, get rms() { return Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)); }, get peak() { return Math.max(hi - s / n, s / n - lo); } }; };
export function flat(tier) {
  const r = {};
  { const S = make(tier, 7, 0.3, 90); S.hold(90, 110); const top = S.boat.speed; r.kn = top * 1.944;
    { const A = make(tier, 7, 0.3, 90); while (A.boat.speed < 0.9 * top && A.t < 150) A.hold(90, h); r.to90 = A.t; }
    { const t0 = S.t; let n = 0; const B = make(tier, 7, 0.3, 90); B.hold(90, 0.5); B.boat.speed = top; const c0 = B.t; while (B.boat.speed > top / 2 && n++ < 9000) B.step(0, { crewed: false }); r.coast = B.t - c0; void t0; }
    const h0 = S.boat.heading, t0 = S.t, p0 = S.boat.position.clone(), rate = []; let sk = 0; while (Math.abs(S.boat.heading - h0) < Math.PI && S.t - t0 < 80) { S.step(1); rate.push(Math.abs(S.boat.yawRate)); sk = Math.max(sk, Math.abs(S.boat.debug.st.lee)); }
    r.half = S.t - t0; r.loss = 100 * (1 - S.boat.speed / top); r.dia = Math.hypot(S.boat.position.x - p0.x, S.boat.position.z - p0.z); r.skid = sk; const m = Math.max(...rate); r.yaw63 = (rate.findIndex((x) => x > 0.63 * m) + 1) * h; }
  { const a = tier === TIERS.findIndex((T) => T.id === 'fjordboat') ? 66 : tier === TIERS.findIndex((T) => T.id === 'barque') ? 60 : 52; const S = make(tier, 7, 0.3, a); S.hold(a, 110); const v0 = S.boat.speed, t0 = S.t, s0 = Math.sign(S.boat.twa); let low = 9, t1 = 0;
    // the helm full over through the wind, met as she comes onto the other tack
    while (!t1 && S.t - t0 < 200) { const e = wrapPi(S.boat.twa + s0 * a * D); S.step(cl(3 * e - 1.5 * S.boat.yawRate)); low = Math.min(low, S.boat.speed); if (Math.abs(e) < 6 * D) t1 = S.t; }
    r.tack = t1 ? t1 - t0 : NaN; r.low = low; while (S.boat.speed < 0.9 * v0 && S.t - t0 < 300) S.step(cl(3 * wrapPi(S.boat.twa + s0 * a * D) - 1.5 * S.boat.yawRate)); r.back = S.t - t0; }
  return r;
}
export function sea(tier, k) {
  const [ws, wave, reef] = SEAS[k], r = {}, S = make(tier, ws, wave, 90, reef); S.hold(90, 40); S.us = S.n = 0; const R = stat(), P = stat(), Y = stat();
  S.hold(90, 90, () => { R.add(S.roll); P.add(S.pitch); Y.add(S.y); });
  r.roll = R.rms; r.rollMax = R.peak; r.pitch = P.rms; r.pitchMax = P.peak; r.heave = Y.rms; r.us = S.us / S.n;
  const Q = make(tier, ws, wave, 160, reef); Q.hold(160, 40); const V = stat(), H = stat(); Q.hold(160, 90, () => { V.add(Q.boat.speed); H.add(wrapPi(Q.boat.twa - 160 * D) / D); }); r.run = V.mean * 1.944; r.swing = V.rms * 1.944; r.top = (V.mean + V.peak) * 1.944; r.yaw = H.rms;
  return r;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = opt('tier') ? opt('tier').split(',').map(Number) : TIERS.map((T, i) => i), out = {};
  const f = (x, d = 1, w = 6) => (Number.isFinite(x) ? x.toFixed(d) : '-').padStart(w);
  console.log('boat         kn   to90  coast   half   loss    dia   skid  yaw63   tack    low   back');
  for (const i of only) { const r = out[TIERS[i].id] = flat(i); console.log(TIERS[i].id.padEnd(9) + f(r.kn) + f(r.to90, 1, 7) + f(r.coast, 1, 7) + f(r.half, 1, 7) + f(r.loss, 0, 7) + f(r.dia, 0, 7) + f(r.skid, 2, 7) + f(r.yaw63, 2, 7) + f(r.tack, 1, 7) + f(r.low, 2, 7) + f(r.back, 1, 7)); }
  if (!argv.includes('--flat')) for (let k = 0; k < SEAS.length; k++) { if (opt('sea') && !opt('sea').split(',').includes(String(k))) continue;
    console.log(`\nwind ${SEAS[k][0]} m/s, wave ${SEAS[k][1]}, reef ${SEAS[k][2]}\nboat       roll   (max)  pitch  (max)  heave     run  swing    top  yaw    us`);
    for (const i of only) { const r = sea(i, k); out[TIERS[i].id]['sea' + k] = r; console.log(TIERS[i].id.padEnd(9) + f(r.roll, 2) + f(r.rollMax, 1, 8) + f(r.pitch, 2, 7) + f(r.pitchMax, 1, 7) + f(r.heave, 2, 7) + f(r.run, 1, 8) + f(r.swing, 2, 7) + f(r.top, 1, 7) + f(r.yaw, 1, 5) + f(r.us, 0, 6)); }
  }
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(out));
}
