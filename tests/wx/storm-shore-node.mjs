// A storm's sea at the shore (weather.js STORM_SHORE), the closed dry deck of an overcast day, and the soft light of fog (sky.js applyWeather).
// Run: node --import ./tests/zone/on-index.mjs tests/wx/storm-shore-node.mjs   Prints ALL PASS.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createWeather } = await import('../../weather.js');
const { applyWeather } = await import('../../sky.js');
const { broke, FIELD, createWaveField } = await import('../../wavefield.js');
let bad = 0; const ok = (n, c, v = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${v}`); };
// shelter(x, z): the share of the swell that gets to a place
const run = (force, shelter, focus, boat = null) => {
  const L = { k: 0, x: 0 }, ocean = { field: { setLee(x, z, k) { L.k = k; L.x = x; }, leeAt: () => 1 }, weather: { windDir: 0.8, windSpeed: 7 }, wind: { dir: 0.8, speed: 7 }, setWeather() {}, heightAt: () => 0, force: { shelterAt: shelter } }, camera = new THREE.PerspectiveCamera(); camera.position.set(0, 3, 0);
  let last = null; const w = createWeather({ scene: new THREE.Scene(), camera, ocean, sky: { setWeather(o) { last = o; } }, state: { g: { day: 2, time: 300 } }, boat });
  w.force(force); for (let i = 0; i < 2400; i++) w.update(0.25, i * 0.25, focus); return { ...w.state, sky: { ...last }, lee: L.k, leeX: L.x };
};
const beach = { x: 0, z: 0 }, sea = { x: 3000, z: 1200 }, open = () => 1, lee = () => 0.2, moored = { position: new THREE.Vector3(40, 0, 0), moor: { on: true } }, anchored = { position: new THREE.Vector3(40, 0, 0), anchored: true, moor: { on: false } }, free = { position: new THREE.Vector3(40, 0, 0), moor: { on: false } };
const far = run('storm', open, sea).wave, exp = run('storm', open, beach).wave, quiet = run('storm', lee, beach).wave;
ok('a storm at sea is as high as it was', Math.abs(far - 3.268) < 0.35, far.toFixed(3));
ok('the shore it blows on gets most of it', exp > 0.75 * far && exp < far, exp.toFixed(3));
ok('a lee shore stays as quiet as it was', quiet < 1.5, quiet.toFixed(3));
for (const [n, b] of [['made fast', moored], ['at anchor', anchored]]) { const r = run('storm', open, beach, b); ok(`with her ${n} there the shore keeps its surf and she the sea she had`, Math.abs(r.wave - exp) < 1e-6 && Math.abs(r.wave * (1 - r.lee) - quiet) < 0.02 && r.leeX === 40, `${r.wave.toFixed(2)} ashore, ${(r.wave * (1 - r.lee)).toFixed(3)} where she lies`); }
ok('nothing of it when she is under way, on a lee shore, in fair weather', run('storm', open, beach, free).lee === 0 && run('storm', lee, beach, anchored).lee === 0 && run('breezy', open, beach, anchored).lee === 0);
{ const F = createWaveField({ waves: [], islands: () => [] }), R = FIELD.berth; F.setLee(100, 50, 0.4); F.uniforms.uFldR.value.w = 1; const near = F.near(100, 50), s = [...F.at(100, 50)], far = [...F.at(100 + R[1] + 1, 50)];
  ok('round her every wave is that much lower, and none a little way off', near && Math.abs(s[3] - 0.6) < 1e-6 && Math.abs(s[7] - 0.6) < 1e-6 && Math.abs(s[8] - 0.6) < 1e-6 && far[3] === 1 && F.leeAt(100 + R[1], 50) === 1, s[3].toFixed(2)); F.setLee(0, 0, 0); ok('and gone with her', !F.near(100, 50) && F.at(100, 50)[3] === 1); }
for (const k of ['calm', 'breezy']) ok(`${k}: nothing of this`, Math.abs(run(k, open, beach).wave - run(k, lee, beach).wave) < 1e-9);
const o = run('overcast', open, sea), b = run('breezy', open, sea);
ok('overcast is grey and dry', o.cloud > 0.55 && o.rain === 0, `cloud ${o.cloud.toFixed(2)} rain ${o.rain}`); ok('a breezy day is as bright as it was', b.cloud < 0.13, b.cloud.toFixed(3));
// the light: a palette's numbers, with the sun faded and part of it given back as sky light; a full storm as before (0.28 of the sun)
const pal = () => { const C = {}, col = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.Color(0.6, 0.7, 0.8)) }); return new Proxy({ keyI: 2.2, hemiI: 1.1 }, { get: (t, k) => (k in t ? t[k] : /I$|K$|sail|stars|lamp|clarity|gSat|gBloom|gVig|gCon|gExp|cCov|fogNear|fogRange|bio/.test(k) ? 1 : col[k]), set: (t, k, v) => { t[k] = v; return true; } }); };
const lit = (W) => { const P = pal(); applyWeather(P, { cloud: 0, rain: 0, fog: 0, flash: 0, ...W }); return P; };
const fog = lit({ cloud: 0.55, fog: 1 }), storm = lit({ cloud: 1, rain: 1 }), rain = lit({ cloud: 0.616, rain: 0.43 }), dull = lit({ cloud: 0.6 });
ok('fog takes four fifths of the sun and gives sky light for it', fog.keyI < 0.3 && fog.hemiI > 1.5, `${fog.keyI.toFixed(2)} ${fog.hemiI.toFixed(2)}`);
ok('rain and a closed deck soften it less', rain.keyI > fog.keyI && rain.keyI < 0.5 && dull.keyI > fog.keyI, `${rain.keyI.toFixed(2)} ${dull.keyI.toFixed(2)}`);
ok('inside a storm the light is what it was', Math.abs(storm.keyI - 2.2 * 0.28) < 1e-9 && Math.abs(storm.hemiI - 1.1 * 0.78) < 1e-9, `${storm.keyI.toFixed(3)} ${storm.hemiI.toFixed(3)}`);
// the run-up: more only where a wader stands, only for a storm's swell
ok('a storm swell runs further up the sand', 1.9 * broke(0, 1.9) > 1.7 * FIELD.steep * FIELD.wash, (1.9 * broke(0, 1.9)).toFixed(2));
ok('a fair swell, and any water a boat floats in, as before', [[0, 1.1], [0.5, 0.8], [1.6, 2], [3, 2], [8, 2]].every(([h, a]) => { const r = a / (FIELD.steep * (h + FIELD.wash)); return Math.abs(broke(h, a) - 1 / (1 + r ** 4) ** 0.25) < 1e-9; }));
{ const w = createWeather({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), ocean: { weather: { windDir: 0.8, windSpeed: 7 }, setWeather() {}, heightAt: () => 0 }, state: { g: { day: 1, time: 0 } } }); let n = 0, m = 0; for (let T = 0; T < 200 * 1200; T += 37) { const q = w.at(sea.x, sea.z, T); n++; if (q.sigma > 0.215 && q.sigma < 0.42) m++; } console.log(`     (the sky is greyer than before ${(100 * m / n).toFixed(1)} % of the time off the home island)`); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
