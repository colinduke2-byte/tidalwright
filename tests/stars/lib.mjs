// Helpers shared by the star tests. Run through the integration preload:
//   TW_KEEP_PAGE=1 node --import ./tests/zone/on-index.mjs tests/stars/<test>.mjs
import { createRequire } from 'module';
import fs from 'fs';
export const { chromium } = createRequire(import.meta.url)('playwright');
export const OUT = new URL('../../p4shots/stars/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
export async function openGame(width = 1280, height = 720) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('http://127.0.0.1:8123/index-stars.html?play=1&hour=0');
  await page.waitForFunction(() => window.__tw && window.__tw.stars, null, { timeout: 180000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.noRender = true; __tw.stars.finishBake(); });
  return { browser, page, errors };
}
/** Set the game clock (hour 0..24, day), weather, advance one tiny step so sky and stars update. */
export const setSky = (page, { hour, day = 1, cloud = 0, fog = 0 }) => page.evaluate(({ hour, day, cloud, fog }) => {
  const S = __tw.state; S.g.day = day; S.g.time = hour / 24 * 1200;
  __tw.sky.setWeather({ cloud, fog });
  __tw.advance(0.02);
  __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day, night: __tw.sky.night, cloud, fog });   // advance() does not run the frame's view(): do the star update here
}, { hour, day, cloud, fog });
/** Point the camera (world az degrees 0 = north, altitude degrees) from a fixed spot above the sea, render, save a PNG. */
export async function shoot(page, name, { az, alt, fov = 70, w = 1280, h = 720 }) {
  const b64 = await page.evaluate(({ az, alt, fov }) => {
    const C = __tw.camera, R = __tw.renderer;
    const a = az * Math.PI / 180, e = alt * Math.PI / 180;
    C.position.set(700, 3, -900); C.fov = fov; C.near = 0.5; C.updateProjectionMatrix();
    C.up.set(0, 1, 0); C.lookAt(700 + Math.sin(a) * Math.cos(e), 3 + Math.sin(e), -900 - Math.cos(a) * Math.cos(e)); C.updateMatrixWorld(true);
    __tw.stars.update(1, __tw.clock.t, { hour: __tw.state.hour(), day: __tw.state.g.day, night: __tw.sky.night, cloud: __tw.sky.weather.cloud, fog: __tw.sky.weather.fog });
    R.render(__tw.scene, C);
    return R.domElement.toDataURL('image/png').split(',')[1];
  }, { az, alt, fov });
  fs.writeFileSync(OUT + name + '.png', Buffer.from(b64, 'base64'));
  return OUT + name + '.png';
}
