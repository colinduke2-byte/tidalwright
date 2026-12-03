// Shared helpers for the camera tests (port 8775, index-cam.html).
import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
export const PORT = 8775, SHOTS = new URL('../../p2shots/cam/', import.meta.url).pathname;
export async function launch({ width = 1280, height = 720, headless = true } = {}) {
  const browser = await chromium.launch({ headless, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width, height } });
  const errors = [];
  async function open(query, { page = 'index-cam.html', freeze = true } = {}) {
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(() => { try { if (!sessionStorage.getItem('twc')) { localStorage.clear(); sessionStorage.setItem('twc', '1'); } } catch (e) { /* */ } });
    await p.goto(`http://localhost:${PORT}/${page}?play=1&${query}`);
    await p.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
    if (freeze) await p.evaluate(() => { window.__tw.freeze = true; });
    return p;
  }
  return { browser, ctx, open, errors };
}
export const adv = (p, s) => p.evaluate((s) => window.__tw.advance(s), s);
export const ev = (p, fn, arg) => p.evaluate(fn, arg);
export async function shot(p, name) { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.screenshot({ path: SHOTS + name + '.png' }); }
export const r3 = (x) => Math.round(x * 1000) / 1000;
