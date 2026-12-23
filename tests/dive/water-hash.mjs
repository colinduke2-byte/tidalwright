// A region's underwater colour leaves home alone (Phase 13, task 1.3), and the coral chain has a clear ocean blue of its own. Browser, a few minutes, one at a time:
//   node --import ./tests/zone/on-index.mjs tests/dive/water-hash.mjs [home|region]
// In one page per place (pixels are not compared across pages): three home dive frames (the reef at 3 m, looking up at 9 m, the
// deep at 34 m) and the far coral chain's wall at 40 m (tests/coral/squares.mjs's view). Each frame is hashed with dive.js's region
// water on (S.water, the region's look.water colour and absorb), off (home's numbers) and on again, the sim frozen and dive.update(0)
// re-run between them; the three hashes must be equal at home; in the coral chain on and off must differ. As a check that the switch is live, home's reef frame is then drawn with a
// green-grey test water (look.water { colour, absorb } set on the current package for one frame) and must differ; its picture goes
// to p4shots/water/test-green-10m.png beside home's at the same place. Prints PASS or FAIL per frame and exits 1 on a failure.
import { open } from './harness.mjs';
import { crestX } from '../../regions/coral/layout.js';
import { createHash } from 'crypto';
import { mkdirSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/water/';
mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '';
const TEST_WATER = { vis: 25, colour: '#2f6f5a', absorb: [0.2, 0.06, 0.09] };
let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${why ? '  ' + why : ''}`); };

// the picture alone (no HUD), after the frozen sim's look is recomputed with the region water on or off
async function hash(h, on, path) {
  await h.ev((on) => { __tw.dive.debug.S.water = on; __tw.dive.update(0); }, on);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const png = await h.page.screenshot(path ? { path } : {});
  return createHash('sha1').update(png).digest('hex').slice(0, 12);
}
async function frame(h, name, at, own = false) {   // own: the place has a water of its own, so off must differ from on
  const r = await h.go(...at);
  await h.ev(() => { for (const e of document.querySelectorAll('body > *:not(canvas)')) if (e.tagName !== 'SCRIPT') e.style.visibility = 'hidden'; });
  await hash(h, true);   // one frame to settle (the first after a move can still differ from the next with nothing changed)
  const a = await hash(h, true, OUT + name + '.png'), b = await hash(h, false), c = await hash(h, true);
  ok(`${name}: under water at ${r.cam.join(' ')}, on ${a}, off ${b}, on ${c}`, r.under && a === c && (a === b) !== own);
  return r;
}

if (!only || only === 'home') {
  const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 960, height: 540 });
  const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
  for (let i = 0; i < 10; i++) await h.adv(0.5);   // let home stream in
  await frame(h, 'home-reef', [R.x, -3, R.z - 6, 0, 0.2]);
  await frame(h, 'home-look-up', [R.x - 30, -9, R.z - 34, 0.6, -0.95]);
  await frame(h, 'home-deep', [-1200, -34, 5585, 0.1, 0.5, 4]);
  // the switch is live: a green-grey test water at 10 m by the reef differs from home's there
  const W = await h.ev(() => { const g = __tw.world.groundAt; for (let r = 20; r < 400; r += 10) for (let k = 0; k < 16; k++) { const x = __tw.world.reef.x + Math.cos(k * Math.PI / 8) * r, z = __tw.world.reef.z + Math.sin(k * Math.PI / 8) * r; if (g(x, z) < -14 && g(x, z) > -22) return { x, z, g: g(x, z) }; } return null; });
  if (!W) { fails++; console.log('FAIL no seabed 14 to 22 m deep within 400 m of the reef'); }
  await frame(h, 'home-10m', [W.x, -10, W.z, 0, 0.1]);
  const home10 = await hash(h, true);
  const green = await h.ev(async (w) => {
    const Rg = await import('./region.js'), P = Rg.current(), had = P.look; P.look = { ...(had || {}), water: w };
    __tw.dive.update(0); window.__twWaterRestore = () => { P.look = had; };
    const { SHARED } = await import('./shared.js'); const f = SHARED.uwFog.vec[1], a = SHARED.uwAbs.value;
    return { fog: [f.r, f.g, f.b].map((q) => +q.toFixed(4)), abs: [a.x, a.y, a.z].map((q) => +q.toFixed(4)) };
  }, TEST_WATER);
  const g = await hash(h, true, OUT + 'test-green-10m.png');
  await h.ev(() => { window.__twWaterRestore(); __tw.dive.update(0); });
  const back = await hash(h, true);
  ok(`a test water ${TEST_WATER.colour} at 10 m differs from home's (${g} vs ${home10}); level water ${green.fog.join(' ')}, absorb ${green.abs.join(' ')}`, g !== home10 && green.fog[1] > green.fog[2]);
  ok(`home's look restored gives home's frame again (${back})`, back === home10);
  await h.close();
  if (h.errors.length) { fails++; console.log('FAIL console errors on the home page'); }
}
if (!only || only === 'region') {
  const h = await open('index.html', 'region=coral&hour=11&mute=1&x=3300&z=760', { width: 960, height: 540 });
  await h.page.waitForFunction(() => __tw.regionLoader?.state === 'coral', null, { timeout: 300000 });
  const z = 800, x = crestX(z) + 247;
  await h.go(x, -40, z, -Math.PI / 2, 0.15, 1);
  for (let i = 0; i < 20; i++) await h.adv(0.5);   // let the reef stream in
  await frame(h, 'coral-wall', [x, -40, z, -Math.PI / 2, 0.15, 1], true);
  await h.close();
  if (h.errors.length) { fails++; console.log('FAIL console errors on the coral page'); }
}
console.log(fails ? `FAIL: ${fails}` : 'ALL PASS');
process.exit(fails ? 1 : 0);
