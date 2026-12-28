// The cold north's weather and northern lights (Phase 13 task 3.2; weather.js, events.js sky split, regions/north/layout.js CLIMATE).
// Node only, a few seconds:
//   node --import ./tests/zone/on-index.mjs tests/wx/north-weather.mjs
// 1. Home and the far coral chain: weather runs of 2400 s (seeded days) through every output weather.js hands on (the wind, the
//    sea, the sky's look, weather.state, the rain mesh's uniforms) and 40 days of weather.at hash to the values pinned from main
//    before this task (d0af4f8); the home aurora nights (events.js skyNight, 400 nights) hash as before; no snow, sea smoke or
//    fall wind anywhere at home or in the coral chain.
// 2. The north by place and hour: the air is colder at night and by the Ice Wall; precipitation falls as snow there and as rain
//    (or sleet) on a mild afternoon on the outer coast; at night the wind falls down the fjord (weather.at: veer toward the mouth,
//    strength up) and not by day or outside the fjord; sea smoke over the inner fjord in still cold air, none in a breeze or by day.
// 3. More gales: squalls and storms over the north are more common than over home, with a storm corner off the outer coast (data only).
// 4. Co-op: a guest following the host's snapshot has the same snow, gust and smoke (no new snapshot field).
// 5. The aurora's odds: look.sky.aurora sets the north's nights (about 6 in 10), the open sea and the coral chain keep home's.
// Prints ALL PASS.
import { register } from 'node:module';
import { createHash } from 'node:crypto';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const Rg = await import('../../region.js');
const { createWeather } = await import('../../weather.js');
const E = await import('../../events.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const { default: OPEN } = await import('../../regions/open/region.js');
const { default: NORTH } = await import('../../regions/north/region.js');
const { airAt, snowShare } = await import('../../weather.js');
const PRINT = process.argv.includes('--print');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const DAY = 1200;
const mk = (state, net = null) => {
  const sets = [], skies = [];
  const ocean = { weather: { windDir: 0.8, windSpeed: 7 }, setWeather(o) { sets.push(o); }, heightAt: () => 0 };
  const sky = { setWeather(o) { skies.push(o); } };
  const camera = new THREE.PerspectiveCamera(); camera.position.set(0, 3, 0);
  const scene = new THREE.Scene();
  const w = createWeather({ scene, camera, ocean, sky, state, net });
  return { w, sets, skies, scene };
};
const r6 = (v) => Math.round(v * 1e9) / 1e9;
function runHash(focus, day = 2, time = 300) {
  const state = { g: { day, time } }, { w, sets, skies, scene } = mk(state);
  const rain = scene.getObjectByName('tw-rain'), U = rain.material.uniforms, smoke = scene.getObjectByName('tw-seasmoke');
  const h = createHash('sha256');
  let cold = 0;
  for (let i = 0; i < 9600; i++) {
    state.g.time += 0.25; if (state.g.time >= DAY) { state.g.time -= DAY; state.g.day++; }
    w.update(0.25, i * 0.25, focus);
    const S = w.state, o = sets[sets.length - 1], k = skies[skies.length - 1];
    h.update(JSON.stringify([S.wind.dir, S.wind.speed, S.rain, S.fog, S.storm, S.cloud, S.wave, S.chop, S.kind, o.windDir, o.windSpeed, o.wave, o.chop, o.cap, o.murk, o.rain,
      k.cloud, k.rain, k.fog, k.flash, rain.visible, U.uAmount.value, U.uOff.value.toArray().map(r6), U.uStreak.value.toArray().map(r6), U.uAlpha.value]));
    if (S.snow || S.smoke || S.gust || S.air !== null || U.uSnow.value || (smoke.visible && S.fog < 0.4)) cold++;   // a fog bank (0.45 and up) shows low wisps with the same mesh
  }
  const at = []; for (let T = 0; T < 40 * DAY; T += 37) { const o = w.at(focus.x, focus.z, T); at.push(o.sigma, o.fog, o.veer); if (o.gust || o.snow || o.smoke || o.air !== null) cold++; }
  return [h.digest('hex').slice(0, 16), createHash('sha256').update(JSON.stringify(at)).digest('hex').slice(0, 16), cold];
}
const skyHash = () => { const a = []; for (let d = 1; d <= 400; d++) a.push(JSON.stringify(E.skyNight(d))); return createHash('sha256').update(a.join('|')).digest('hex').slice(0, 16); };

// ---- 1. home and the coral chain, as on main -------------------------------------------------------------------------------
// Pinned on main at d0af4f8, before this task (the first home at() hash is tests/voyage/fronts.mjs's own pin).
const { ONE, shiftOf } = await import('../../places.js'), { climateAt } = await import('../../oneworld.js'), { storminessAt } = await import('../../weather.js');
const PIN = {   // (the four 2400 s outputs pinned anew when the overcast deck became grey, water5: with that one term of `cloud` taken out, all are the old numbers)
  home: [['a1dd582197a47a5d', 'f827bf41ee56988f'], ['a2d97910f8487807', '0c3c19c884f29226']],
  coral: [['d1290484bf60a9e0', '64950a847c287cb6'], ['48d4d0e07479cd33', '9e705338c8b61c11']],
  sky: 'ea7c5381a4e78c98',
};
if (ONE) PIN.coral = [['47f48848f3b305fa', '75c3a16b717e1281'], ['6f4365d9ea22716e', '8593e708028786a6']];   // the same cells over the same places, in the one sea's metres (and its fog bank)
const got = { home: [], coral: [] };
const { BREEZE } = await import('../../windfield.js'), lands = { ...BREEZE.lands }; for (const k in BREEZE.lands) delete BREEZE.lands[k];   // (the second home place lies off Whalebone: the pins hold with the sea breeze taken out, tests/wx/breeze-node.mjs has the breeze)
for (const [name, pkg, places] of [['home', HOME, [{ x: 300, z: -600 }, { x: 900, z: 5200 }]], ['coral', CORAL, [{ x: 0, z: 0 }, { x: 5200, z: 300 }].map((p) => ({ x: p.x + shiftOf('coral-ringwater').x, z: p.z + shiftOf('coral-ringwater').z }))]]) {
  Rg.setRegion(pkg);
  places.forEach((p, i) => {
    const [a, b, cold] = runHash(p, 2 + i * 3, 300 + i * 500); got[name].push([a, b]);
    ok(`${name} ${i + 1}: 2400 s of weather outputs hash as on main`, a === PIN[name][i][0], a);
    ok(`${name} ${i + 1}: 40 days of weather.at hash as on main`, b === PIN[name][i][1], b);
    ok(`${name} ${i + 1}: no snow, sea smoke, fall wind or air temperature anywhere in the run`, cold === 0, String(cold));
  });
}
Object.assign(BREEZE.lands, lands);
got.sky = skyHash();
if (PRINT) console.log(JSON.stringify(got));
ok('home aurora nights (skyNight, 400 nights) hash as on main', got.sky === PIN.sky, got.sky);
{ let same = true; for (let d = 1; d <= 400; d++) if (JSON.stringify(E.regionSkyNight(d, null)) !== JSON.stringify(E.skyNight(d))) same = false;
  ok('a region with no aurora odds has home\'s nights exactly', same); }
ok('home, the open sea and the coral chain set no aurora odds; the north sets 0.6', !HOME.look?.sky && !OPEN.look?.sky?.aurora && !CORAL.look?.sky && NORTH.look.sky.aurora === 0.6);

// ---- 2. the north by place and hour ---------------------------------------------------------------------------------------
Rg.setRegion(NORTH);
const ST = NORTH.sites, P = { ice: ST.iceWall, basin: ST.basin, harbour: ST.harbour, sill: ST.sill, kelp: ST.kelpSound, herring: ST.herring };
const N = mk(null).w;
const Tat = (day, hour) => (day - 1) * DAY + hour / 24 * DAY;
ok('the air is colder before dawn than on an afternoon, and colder by the Ice Wall',
  airAt(P.harbour.x, P.harbour.z, Tat(5, 3)) < airAt(P.harbour.x, P.harbour.z, Tat(5, 14)) - 4 && airAt(P.ice.x, P.ice.z, Tat(5, 3)) < airAt(P.harbour.x, P.harbour.z, Tat(5, 3)) - 3,
  [airAt(P.harbour.x, P.harbour.z, Tat(5, 3)), airAt(P.harbour.x, P.harbour.z, Tat(5, 14)), airAt(P.ice.x, P.ice.z, Tat(5, 3))].map((v) => v.toFixed(1)).join(' '));
{
  const a = N.at(P.ice.x, P.ice.z, Tat(7, 2)), b = N.at(P.harbour.x, P.harbour.z, Tat(7, 14)), c = N.at(P.kelp.x, P.kelp.z, Tat(7, 23));
  ok('snow: all snow by the Ice Wall at 02:00 and on the outer sound at 23:00, rain at Ravenhithe at 14:00', a.snow === 1 && c.snow > 0.9 && b.snow === 0 && snowShare(null) === 0,
    `${a.air.toFixed(1)}:${a.snow} ${c.air.toFixed(1)}:${c.snow.toFixed(2)} ${b.air.toFixed(1)}:${b.snow}`);
}
{
  // the fall wind: 30 nights, every 5 minutes of weather time, at the Sill, in the basin, by day and outside the fjord
  const st = { nightSill: [], daySill: 0, kelp: 0, herring: 0, turned: 0, strong: 0, nights: new Set() };
  for (let d = 2; d < 32; d++) for (let h = 0; h < 24; h += 0.1) {
    const T = Tat(d, h), night = h >= 21.5 || h < 6.5, day = h >= 9 && h < 19;
    const o = N.at(P.sill.x, P.sill.z, T);
    if (night) { st.nightSill.push(o.gust); if (o.gust > 0.6) { st.strong++; st.nights.add(h >= 12 ? d : d - 1); const dir = 0.8 + o.veer, fdir = Math.atan2(P.sill.x - P.ice.x, P.sill.z - P.ice.z); if (Math.abs(Math.atan2(Math.sin(dir - fdir), Math.cos(dir - fdir))) < 0.3) st.turned++; } }
    if (day && o.gust > 0) st.daySill++;
    if (N.at(P.kelp.x, P.kelp.z, T).gust > 0) st.kelp++;
    if (N.at(P.herring.x - 1500, P.herring.z + 1500, T).gust > 0) st.herring++;
  }
  const mean = st.nightSill.reduce((a, b) => a + b, 0) / st.nightSill.length;
  ok('gusts fall down the fjord at night: at the Sill the mean night strength is over 0.2 and most nights have a surge over 0.6', mean > 0.2 && st.nights.size >= 20, `mean ${mean.toFixed(2)}, ${st.nights.size} of 30 nights`);
  ok('in a surge weather.at turns the wind down the fjord, toward the mouth (within 0.3 rad)', st.strong > 0 && st.turned === st.strong, `${st.turned}/${st.strong}`);
  ok('no fall wind by day, in Kelp Sound or out at sea', st.daySill === 0 && st.kelp === 0 && st.herring === 0, `${st.daySill} ${st.kelp} ${st.herring}`);
  const gIn = N.at(P.basin.x, P.basin.z, Tat(9, 1)), w9 = N.at(P.basin.x, P.basin.z, Tat(9, 13));
  ok('weather.at reports the stronger wind in a surge', gIn.wind >= 7 * (1 + gIn.gust) * (1 - 0.5 * gIn.fog) - 1e-9 && w9.gust === 0, `${gIn.wind.toFixed(1)} ${gIn.gust.toFixed(2)}`);
}
{
  // a night run in the basin: the wind handed to the sea rises in the surges and swings down the fjord
  let T0 = null; for (let d = 2; d < 40 && T0 === null; d++) for (let h = 22; h < 28; h += 0.05) { const T = Tat(d, h); if (N.at(P.basin.x, P.basin.z, T).gust > 0.7) { T0 = T - 60; break; } }
  const state = { g: { day: Math.floor(T0 / DAY) + 1, time: T0 % DAY } }, R = mk(state);
  let peak = 0, gust = 0;
  for (let i = 0; i < 1200; i++) { state.g.time += 0.25; if (state.g.time >= DAY) { state.g.time -= DAY; state.g.day++; } R.w.update(0.25, i * 0.25, P.basin); const o = R.sets[R.sets.length - 1]; peak = Math.max(peak, o.windSpeed); gust = Math.max(gust, R.w.state.gust); }
  ok('a night in the basin: the sea gets the surge (wind over 12 m/s, weather.state.gust over 0.5)', peak > 12 && gust > 0.5, `${peak.toFixed(1)} m/s, gust ${gust.toFixed(2)}`);
}
{
  // sea smoke: over the inner fjord in still cold air; none in an afternoon, none in a squall
  let inner = 0, warm = 0, rough = 0;
  for (let d = 2; d < 32; d++) for (let h = 0; h < 24; h += 0.25) {
    const T = Tat(d, h), o = N.at(P.ice.x - 300 * Math.sign(P.ice.x - P.basin.x), P.ice.z - 300 * Math.sign(P.ice.z - P.basin.z), T);
    if (o.smoke > 0.4) inner++;
    if (h > 12 && h < 16 && N.at(P.harbour.x, P.harbour.z, T).smoke > 0) warm++;
    if (o.sigma > 0.3 && o.smoke > 0) rough++;
  }
  ok('sea smoke over the inner fjord on cold still nights (some hours of 30 days), none on an afternoon at Ravenhithe or in a squall', inner > 8 && warm === 0 && rough === 0, `${inner} ${warm} ${rough}`);
}
{
  // the rain mesh turns to snow: a shower at night is all flakes, one on a mild afternoon on the outer coast all rain
  const find = (p, h0, h1) => { for (let d = 2; d < 60; d++) for (let h = h0; h < h1; h += 0.05) { const T = Tat(d, h); if (N.at(p.x, p.z, T).sigma > 0.45) return T; } return null; };
  for (const [what, p, h0, h1, want] of [['a night shower in Kelp Sound', P.kelp, 22, 23.5, 'snow'], ['an afternoon shower off the coast', { x: -9000, z: 1500 }, 13, 15, 'rain']]) {
    const T0 = find(p, h0, h1), state = { g: { day: Math.floor(T0 / DAY) + 1, time: T0 % DAY } }, R = mk(state), U = R.scene.getObjectByName('tw-rain').material.uniforms;
    for (let i = 0; i < 400; i++) { state.g.time += 0.25; R.w.update(0.25, i * 0.25, p); }
    const S = R.w.state, mesh = R.scene.getObjectByName('tw-rain');
    ok(`${what}: the mesh falls as ${want}`, mesh.visible && S.rain > 0.1 && (want === 'snow' ? U.uSnow.value > 0.9 && S.snow > 0.9 : U.uSnow.value < 0.1 && S.snow < 0.1),
      `visible ${mesh.visible} rain ${S.rain.toFixed(2)} snow ${S.snow.toFixed(2)} uSnow ${U.uSnow.value.toFixed(2)} air ${S.air?.toFixed(1)}`);
  }
}

// ---- 3. more gales: the north's open water is stormier than home's ----------------------------------------------------------
const galeShare = (pkg, pts) => { Rg.setRegion(pkg); const w = mk(null).w; let n = 0, g = 0, st = 0; for (const p of pts) for (let T = 0; T < 60 * DAY; T += 61) { n++; const s = w.at(p.x, p.z, T).sigma; if (s > 0.27) g++; if (s > 0.55) st++; } return [g / n, st / n]; };
{
  const grid = (h) => { const a = []; for (let x = -h; x <= h; x += h / 3) for (let z = -h; z <= h; z += h / 3) a.push({ x, z }); return a; };
  const home = galeShare(HOME, grid(HOME.half * 0.9)), here = shiftOf('north-longfjord'), cold = (p) => ({ x: p.x + here.x, z: p.z + here.z });   // (the north's own open waters where they lie in the one sea, out of the fjord's lee: its square is shared with the open sea now)
  const north = galeShare(NORTH, grid(NORTH.half * 0.9).map(cold).filter((p) => !ONE || (climateAt(p.x, p.z).north > 0.9 && storminessAt(p.x, p.z) > 0.5))), corner = galeShare(NORTH, [cold({ x: -7500, z: 1500 })]);
  ok('more gales: squalls and worse over the north are over 1.5 times as common as over home, storms at least as common, and the outer coast is a storm corner',
    north[0] > 1.5 * home[0] && north[1] >= home[1] && corner[1] > 2 * home[1], `north ${north.map((v) => v.toFixed(3))} home ${home.map((v) => v.toFixed(3))} corner ${corner.map((v) => v.toFixed(3))}`);
  Rg.setRegion(NORTH);
}

// ---- 4. co-op: a guest following the host's snapshot has the same cold weather ---------------------------------------------------
{
  let T0 = null; for (let d = 3; d < 40 && T0 === null; d++) for (let h = 22; h < 28; h += 0.05) { const T = Tat(d, h); if (N.at(P.basin.x, P.basin.z, T).gust > 0.5) { T0 = T - 30; break; } }
  const state = { g: { day: Math.floor(T0 / DAY) + 1, time: T0 % DAY } }, H = mk(state), G = mk(null, { mode: 'guest' });
  let worst = 0, keys = '';
  for (let i = 0; i < 1600; i++) {
    state.g.time += 0.25; if (state.g.time >= DAY) { state.g.time -= DAY; state.g.day++; }
    H.w.update(0.25, i * 0.25, P.basin); const snap = JSON.parse(JSON.stringify(H.w.snapshot())); keys = Object.keys(snap).sort().join(',');
    G.w.apply(snap); G.w.update(0.25, i * 0.25, P.basin);
    if (i > 40) for (const k of ['gust', 'snow', 'smoke', 'rain']) worst = Math.max(worst, Math.abs(H.w.state[k] - G.w.state[k]));
    if (i > 40) worst = Math.max(worst, Math.abs(H.sets[H.sets.length - 1].windSpeed - G.sets[G.sets.length - 1].windSpeed) / 10);
  }
  ok('co-op: the guest\'s gusts, snow, smoke and wind follow the host\'s within 0.02 (the snapshot\'s clock only)', worst < 0.02, worst.toFixed(4));
  ok('co-op: the snapshot has no new field', keys === 'f,l,p,r,t', keys);
}

// ---- 5. the aurora's odds -------------------------------------------------------------------------------------------------------
{
  let a = 0, homeA = 0, moonSame = true;
  for (let d = 1; d <= 400; d++) {
    const R = E.regionSkyNight(d, 0.6), H = E.skyNight(d);
    if (R && R.aurora) a++; if (H && H.aurora) homeA++;
    if (H && R && (R.meteors !== H.meteors || R.eclipse !== H.eclipse || R.full !== H.full)) moonSame = false;
    if (H && !R) moonSame = false;
  }
  ok('the north has the lights on about 6 nights in 10 (look.sky.aurora 0.6); home stays near 1 in 15', a > 0.5 * 400 && a < 0.7 * 400 && homeA < 0.1 * 400, `${a} ${homeA}`);
  ok('the north shares home\'s moon, meteors and eclipses', moonSame);
  ok('regionSkyNight is pure (the same night twice)', JSON.stringify(E.regionSkyNight(77, 0.6)) === JSON.stringify(E.regionSkyNight(77, 0.6)));
}

Rg.setRegion(HOME);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
