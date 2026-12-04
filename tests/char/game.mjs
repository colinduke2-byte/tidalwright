// node tests/char/game.mjs <scenario.mjs> [page] [port]   scenario: export default async (h) => {}
// Drives the real game (index-char.html?play=1) with the sim frozen, and takes close-up shots of the player.
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { execFileSync } from 'child_process';
import { unlinkSync } from 'fs';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const [scn, pageName = 'index-char.html', port = '8786'] = process.argv.slice(2);
const OUT = new URL('../../p3shots/char/', import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.addInitScript(() => { delete Element.prototype.requestPointerLock; });   // no mouse capture: clicks go straight to the game
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL/.test(m.text()))) logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
const h = {
  page, OUT, logs,
  async open(query = '', wait = 2500) {
    await page.goto(`http://127.0.0.1:${port}/${pageName}?play=1&${query}`);
    await page.waitForFunction(() => window.__tw, null, { timeout: 90000 });
    await page.waitForTimeout(wait);
    await page.evaluate(() => { __tw.freeze = true; __tw.noRender = true; });
  },
  ev: (fn, arg) => page.evaluate(fn, arg),
  adv: (s) => page.evaluate((s) => { __tw.advance(s); }, s),
  keys: (down = [], up = []) => page.evaluate(([d, u]) => { for (const k of u) __tw.keys.delete(k); for (const k of d) { __tw.keys.add(k); __tw.pressed.add(k); } }, [down, up]),
  clear: () => page.evaluate(() => __tw.keys.clear()),
  P: () => page.evaluate(() => { const p = __tw.player; return { mode: p.mode, x: +p.position.x.toFixed(2), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(2), sea: +__tw.ocean.heightAt(p.position.x, p.position.z, p._t).toFixed(2), clip: p.animState.clip, tr: p.animState.transit, u: +p.animState.u.toFixed(2), msg: p.message }; }),
  // close-up: camera `dist` m from the player at angle `ang` (0 = in front of the face), `up` m above the feet; game camera otherwise
  async shot(name, dist = 0, ang = 0.5, up = 1.2, aimY = 0.9, clip) {
    await page.evaluate(([dist, ang, up, aimY]) => {
      const t = __tw, p = t.player, c = t.camera;
      const helm = p.mode === 'helm', q = helm && p.captain ? p.captain.getWorldPosition(new t.scene.position.constructor()) : p.position.clone();
      if (helm) q.y -= 0.42;
      if (dist > 0) { const a = p.facing + ang; c.position.set(q.x + Math.sin(a) * dist, q.y + up, q.z + Math.cos(a) * dist); c.lookAt(q.x, q.y + aimY, q.z); c.updateMatrixWorld(true); }
      t.renderer.render(t.scene, c);
    }, [dist, ang, up, aimY]);
    await page.screenshot({ path: OUT + name + '.png', clip });
  },
  // contact sheet: frames = [[label, fn]] ; each fn sets things up; then one cropped shot per frame
  cells: [],
  async cell(dist = 3.2, ang = 0.6, up = 1.3, aimY = 0.8, size = 400) {
    const f = OUT + `_tmp_${h.cells.length}.png`;
    await h.shot(`_tmp_${h.cells.length}`, dist * 1.75, ang, up + 0.5, aimY, { x: 640 - size / 2, y: 360 - size / 2, width: size, height: size });
    h.cells.push(f);
  },
  sheet(name, cols = 4) {
    execFileSync('python3', [new URL('./mont.py', import.meta.url).pathname, OUT + name + '.png', String(cols), ...h.cells]);
    for (const f of h.cells) unlinkSync(f);
    h.cells = [];
  },
  info: () => page.evaluate(() => { const r = __tw.renderer.info.render; return { calls: r.calls, triangles: r.triangles }; }),
  log: (...a) => console.log(...a),
};
try { await (await import(pathToFileURL(scn).href)).default(h); } catch (e) { console.log('SCENARIO ERROR', e); }
console.log(logs.length ? 'CONSOLE:\n' + logs.slice(0, 20).join('\n') : 'no console errors');
await browser.close();
