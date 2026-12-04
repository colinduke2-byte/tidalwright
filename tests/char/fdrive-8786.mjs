// Scripted play for player.js tests. Usage: node fdrive.mjs <scenario.mjs> ; scenario exports default async (h) => {}
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { execFileSync } from 'child_process';
import { unlinkSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [scn, page_ = 'index-fable.html'] = process.argv.slice(2);
const OUT = new URL('./p1shots/fable/', import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL/.test(m.text()))) logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
const h = {
  page, OUT,
  async open(query, wait = 1500) { await page.goto(`http://127.0.0.1:8786/${page_}?manual=1&play=1&${query}`); await page.waitForTimeout(wait); await page.evaluate(() => { __tw.freeze = true; }); await h.adv(0.1); },
  ev: (fn, arg) => page.evaluate(fn, arg),
  adv: (s) => page.evaluate((s) => { __tw.advance(s); }, s),
  keys: (down = [], up = []) => page.evaluate(([d, u]) => { for (const k of u) __tw.keys.delete(k); for (const k of d) { __tw.keys.add(k); __tw.pressed.add(k); } }, [down, up]),
  clear: () => page.evaluate(() => __tw.keys.clear()),
  async render() { await page.evaluate(() => new Promise((r) => { window.__twRender = true; const f0 = window.__twFrames || 0; const w = () => ((window.__twFrames || 0) >= f0 + 2 ? r() : requestAnimationFrame(w)); w(); })); },
  async shot(name, clip) { return;  await h.render(); await page.screenshot({ path: OUT + name + '.png', clip }); await page.evaluate(() => { window.__twRender = false; }); },
  // contact sheet: n frames, `step` seconds apart, cropped (size px) around the player; optional per-frame hook
  async seq(name, n, step, size = 260, cols = 8, each = null) {
    const files = [];
    for (let i = 0; i < n; i++) {
      if (each) await each(i);
      await h.adv(step);
      const c = await page.evaluate(() => { const p = __tw.player.position, v = p.clone().project(__tw.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; });
      const w = size, x = Math.max(0, Math.min(1280 - w, c.x - w / 2)), y = Math.max(0, Math.min(720 - w, c.y - w / 2));
      await h.render();
      const f = OUT + `_tmp_${name}_${i}.png`; await page.screenshot({ path: f, clip: { x, y, width: w, height: w } }); files.push(f);
      await page.evaluate(() => { window.__twRender = false; });
    }
    execFileSync('python3', [new URL('./fmont.py', import.meta.url).pathname, OUT + name + '.png', String(cols), ...files]);
    for (const f of files) unlinkSync(f);
  },
  // screen position of a world point
  proj: (p) => page.evaluate((p) => { const v = __tw.camera.position.clone().set(p.x, p.y, p.z).project(__tw.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, p),
  P: () => page.evaluate(() => { const p = __tw.player; return { mode: p.mode, x: +p.position.x.toFixed(3), y: +p.position.y.toFixed(3), sea: +__tw.ocean.heightAt(p.position.x, p.position.z, __tw.clock.t).toFixed(2), z: +p.position.z.toFixed(3), vx: +p.velocity.x.toFixed(3), vz: +p.velocity.z.toFixed(3), sp: +Math.hypot(p.velocity.x, p.velocity.z).toFixed(3), f: +p.facing.toFixed(3), breath: +p.breath.toFixed(3), prompt: p.prompt, msg: p.message, spearOut: p.spearOut }; }),
  log: (...a) => console.log(...a),
};
try { await (await import(pathToFileURL(scn).href)).default(h); } catch (e) { console.log('SCENARIO ERROR', e); }
console.log(logs.length ? 'CONSOLE:\n' + logs.slice(0, 20).join('\n') : 'no console errors');
await browser.close();
