// The cold north's weather and lights, pictures (Phase 13 task 3.2). One headless browser, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/wx/north-shots.mjs [out-dir] [names...]
// Names: aurora (a night in the fjord basin under the north's lights, calm water), mirror (the same, low over the water), snow (a
// snow shower against the Ice Wall by day), smoke (sea smoke over the inner fjord on a cold still evening). Prints what each shot
// shows (the sky's status and the weather's state) and the console errors (none expected).
import { open } from '../dive/harness.mjs';
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/north/region.js');
const LY = await import('../../regions/north/layout.js');
const E = await import('../../events.js');
const OUT = (process.argv[2] && !/^[a-z]+$/.test(process.argv[2]) ? process.argv[2] : new URL('../../p4shots/north-wx/', import.meta.url).pathname).replace(/\/?$/, '/');
const only = process.argv.slice(2).filter((a) => /^[a-z]+$/.test(a));
const want = (n) => !only.length || only.includes(n);
const { mkdirSync } = await import('node:fs'); mkdirSync(OUT, { recursive: true });
const F = LY.FJORD, S = P.sites;
let night = 3; while (!E.regionSkyNight(night, P.look.sky.aurora).aurora) night++;

const h = await open('index.html', `region=north&hour=10&mute=1&x=${S.harbour.x.toFixed(1)}&z=${S.harbour.z.toFixed(1)}`, { width: 1100, height: 620 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
await h.ev(() => { window.__tw.noRender = true; });
const shot = async (name) => {
  await h.ev(() => { window.__tw.noRender = false; });
  await h.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: OUT + name + '.png', timeout: 180000 });
  await h.ev(() => { window.__tw.noRender = true; });
  console.log('shot', OUT + name + '.png');
};
// put the boat at (x, z), set the day, hour and weather (a kind, or null for the clock's own), run a while, then a camera beside it
const setup = (o) => h.ev(async (o) => {
  const tw = window.__tw;
  tw.state.g.day = o.day; tw.state.g.time = o.hour / 24 * 1200;
  tw.player.setMode('helm'); tw.boat.position.set(o.x, 0, o.z); tw.boat.heading = o.h; tw.boat.speed = 0;
  tw.weather.force(o.wx, { instant: true });
  tw.cam.reset(o.yaw, 0.1); tw.cam.settle();
  for (let k = 0; k < (o.adv ?? 30); k++) { tw.advance(0.2); tw.state.g.day = o.day; tw.state.g.time = o.hour / 24 * 1200; }
  const c = tw.camera, fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
  c.position.set(o.x - fx * 10 + fz * 3, o.y, o.z - fz * 10 - fx * 3);
  c.lookAt(c.position.x + fx * 100, c.position.y + Math.tan(o.pitch) * 100, c.position.z + fz * 100); c.updateMatrixWorld();
  tw.weather.update(0.02, 0, tw.boat.position); tw.sky.update(0.02, tw.boat.position);
  const W = tw.weather.state, sky = tw.events.status().sky;
  return { day: o.day, hour: o.hour, kind: W.kind, rain: +W.rain.toFixed(2), snow: +W.snow.toFixed(2), smoke: +W.smoke.toFixed(2), gust: +W.gust.toFixed(2), air: W.air === null ? null : +W.air.toFixed(1), wind: +W.wind.speed.toFixed(1), sky };
}, o);
const along = (s, u = 0) => F.at(s, u);
try {
  if (want('aurora')) {
    const p = along(2400); console.log('aurora', JSON.stringify(await setup({ ...p, h: 3.4, day: night, hour: 23.6, wx: 'calm', yaw: Math.atan2(F.d.x, F.d.z) - 0.5, pitch: 0.38, y: 4 })));
    await shot('north-aurora-fjord');
  }
  if (want('mirror')) {
    const p = along(2000); console.log('mirror', JSON.stringify(await setup({ ...p, h: 3.4, day: night, hour: 23.8, wx: 'calm', yaw: Math.atan2(F.d.x, F.d.z) - 0.5, pitch: 0.05, y: 2.2 })));
    await shot('north-aurora-mirror');
  }
  if (want('snow')) {
    const p = along(6100); console.log('snow', JSON.stringify(await setup({ ...p, h: F.wind, day: 6, hour: 11, wx: 'squall', yaw: Math.atan2(F.d.x, F.d.z), pitch: 0.06, y: 3.2, adv: 200 })));
    await shot('north-snow-shower');
  }
  if (want('smoke')) {
    // a cold still evening by the ice: the first clock time the inner fjord has thick smoke (weather.at), with its own weather
    const p = along(6200);
    const T = await h.ev(async (p) => { const w = window.__tw.weather; for (let T = 2 * 1200; T < 60 * 1200; T += 20) { const o = w.at(p.x, p.z, T); if (o.smoke > 0.7 && o.gust < 0.05) return T; } return null; }, p);
    if (T !== null) { console.log('smoke', JSON.stringify(await setup({ ...p, h: 3.4, day: Math.floor(T / 1200) + 1, hour: (T % 1200) / 50, wx: null, yaw: Math.atan2(F.d.x, F.d.z) + 0.3, pitch: 0.02, y: 3, adv: 80 })));
      await shot('north-sea-smoke'); } else console.log('smoke: no time with thick smoke found');
  }
} finally { await h.close(); }
