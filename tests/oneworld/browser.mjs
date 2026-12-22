// The rough one sea in the real page: node --import ./tests/zone/on-index.mjs tests/oneworld/browser.mjs <outdir> [off|shots] [name ...]   (through blane.sh)
//   off     index.html without the flag: the home package holds the atlas's own arrays, no far island is loaded, no hook is set
//   shots   with ?oneworld=1: the boat put at places along the crossings, six seconds of the game each, a picture and counts
import { open } from '../dive/harness.mjs';
const [out, what = 'shots', ...names] = process.argv.slice(2); let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); };
const SPOTS = { // boat x, z, heading the camera looks along
  gull: [-1000, -4300, Math.atan2(-500, -3400)], north2: [-1200, -5700, Math.PI], mouth: [-1450, -7000, 2.6], fjord: [-1000, -8100, 2.4], skerries: [-2700, -5000, Math.atan2(-900, -1500)], backhome: [-1200, -5700, 0],
  cays: [5000, 500, 1.55], ring: [6500, 650, 1.55], gate: [7250, 700, 1.55], shear: [4500, 3700, 1.2], shear2: [5500, 3700, 0.8], tangle: [3100, 3100, 1.0],
};
const t0 = Date.now(), h = await open('index.html', `play=1&x=5000&z=500&h=1.55&hour=11&wx=calm&mute=1${what === 'off' ? '' : '&oneworld=1'}`, { width: 960, height: 540 });
if (what === 'off') {
  const r = await h.ev(async () => { const H = (await import('./regions/home/region.js')).default, A = await import('./atlas.js'), W = await import('./weather.js'); return { same: H.atlas.islands === A.ISLANDS && H.atlas.zones === A.ZONES, seabed: H.seabed, turn: W.WEATHER_HOOKS.turn, stretch: __tw.world.viewStretch, got: performance.getEntriesByType('resource').filter((e) => /oneworld/.test(e.name)).length, n: __tw.world.islands?.length }; });
  ok('without the flag the home package is the atlas itself', r.same && r.seabed === null, JSON.stringify(r)); ok('no hook set and no file fetched', r.turn === null && r.got === 0);
} else {
  for (const n of (names.length ? names : Object.keys(SPOTS))) {
    const [x, z, hd] = SPOTS[n], a = Date.now();
    await h.ev(([x, z, hd]) => { const b = __tw.boat; b.position.set(x, 0, z); b.speed = 3; b.heading = hd; __tw.player.setMode('helm'); __tw.cam.reset(hd); __tw.cam.settle(); }, [x, z, hd]);
    for (let i = 0; i < 6; i++) await h.adv(1);
    const s = await h.ev(() => { const b = __tw.boat, i = __tw.renderer.info.render; return { at: [b.position.x | 0, b.position.z | 0], floor: +__tw.world.groundAt(b.position.x, b.position.z).toFixed(1), wind: +__tw.ocean.wind.dir.toFixed(2), far: Math.round(__tw.camera.far), fogFar: Math.round(__tw.scene.fog?.far) }; });
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 82 });
    console.log(n, JSON.stringify(s), `${((Date.now() - a) / 1000).toFixed(0)} s`);
  }
}
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 6).join(' | '));
await h.browser.close(); console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(fails ? 1 : 0);
