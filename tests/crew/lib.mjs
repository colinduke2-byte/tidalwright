// Shared helpers for the crew tests: pages of one browser context, stepped in lockstep on simulation time.
import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
// Run it through the routing hook (no web server): node --import ./tests/zone/on-index.mjs tests/crew/coop.mjs
// index-crew.html carries the fake network (fnet=), so the hook must keep that page instead of sending it to index.html.
process.env.TW_KEEP_PAGE ??= '1';
export const PORT = Number(process.env.PORT) || 8772, H = 1 / 30;
export async function launch() {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const errors = [];
  async function open(query, tag) {
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag}: ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`${tag}: ${e}`));
    await p.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* */ } });
    await p.goto(`http://127.0.0.1:${PORT}/index-crew.html?play=1&${query}`, { timeout: 120000 });
    await p.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 90000 });
    await p.evaluate(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true;
      tw.sample = () => { const b = tw.boat, pl = tw.player; return { t: tw.clock.t, x: b.position.x, z: b.position.z, y: b.position.y, h: b.heading, spd: b.speed, sheet: b.sheet, hoist: b.hoist,
        mode: pl.mode, seat: tw.crew.mySeat, px: pl.position.x, py: pl.position.y, pz: pl.position.z, prompt: pl.prompt, msg: pl.message, seats: { ...tw.crew.seats }, net: tw.net ? tw.net.mode : 'none' }; };
      // the player's place in boat space, from the boat's full transform (heave, pitch, roll and heading)
      tw.local = () => { tw.boat.group.updateMatrixWorld(true); const v = tw.player.position.clone(); tw.boat.group.worldToLocal(v); return [v.x, v.y, v.z]; };
    });
    return p;
  }
  return { browser, ctx, open, errors };
}
// Advance all pages n steps in lockstep; fn(k, samples[]) is called after each step when given.
export async function run(pages, seconds, fn) {
  const n = Math.round(seconds / H);
  for (let k = 0; k < n; k++) {
    const out = [];
    for (const p of pages) out.push(await p.evaluate(fn ? () => { window.__tw.advance(1 / 30); return window.__tw.sample(); } : () => { window.__tw.advance(1 / 30); }));
    if (fn) fn(k, out);
  }
}
export const press = (p, key) => p.evaluate((k) => window.__tw.pressed.add(k), key);
export const hold = (p, key) => p.evaluate((k) => window.__tw.keys.add(k), key);
export const lift = (p, key) => p.evaluate((k) => window.__tw.keys.delete(k), key);
export const sample = (p) => p.evaluate(() => window.__tw.sample());
export const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
export const max = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export const f = (v, d = 3) => (typeof v === 'number' ? +v.toFixed(d) : v);
