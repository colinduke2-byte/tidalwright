// Reference pictures: a fixed set of named views for before and after comparisons.
//   node tests/ref/shots.mjs <source folder> <out folder> <name or group,...>     (all: every view; list: print the names)
// The source folder is served to the page straight from disk (no server), so the same script can photograph an old and a
// new copy of the game. Views are in views.mjs, the page side in page.mjs. Pictures are 960x540 JPEG, quality 80.
// A name may be a whole view name, a group (islands boats cabins water under people ui) or a prefix (boats-08).
// Every view sets its own hour, weather, boat, camera and random seed. Exit code 1 if any view failed.
import { createRequire } from 'module';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, extname, resolve } from 'path';
import { VIEWS } from './views.mjs';
import { installRef } from './page.mjs';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/')('playwright')); }

const [src, out, pick] = process.argv.slice(2);
if (src === 'list' || pick === 'list') { for (const v of VIEWS) console.log(v.name); process.exit(0); }
if (!src || !out || !pick) { console.error('usage: node tests/ref/shots.mjs <source folder> <out folder> <name or group,...|all|list>'); process.exit(2); }
const ROOT = resolve(src);
const wanted = pick.split(',');
// taken in the order asked for, so a run that is cut short has the first ones
const views = [...new Set(wanted.flatMap((w) => VIEWS.filter((v) => w === 'all' || v.group === w || v.name === w || v.name.startsWith(w + '-'))))];
if (!views.length) { console.error('no view matches ' + pick); process.exit(2); }
mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];

async function openPage(region) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1, timezoneId: 'UTC', locale: 'en-GB' });
  await ctx.route('http://tw.test/**', (route) => {
    const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  // seeded randomness; the game starts frozen and not drawing, so nothing moves on the machine's own clock; Ultra graphics
  await ctx.addInitScript(() => {
    let s = 12345;
    Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    window.__reseed = (n) => { s = n | 0; };
    try { localStorage.setItem('tidewright.graphics.v1', JSON.stringify({ preset: 'ultra', scale: 1, shadows: true, shadowSize: 4096, reflections: true, farShadows: true, antialias: true, fps: false })); } catch (e) { /* no storage */ }
    let T;
    Object.defineProperty(window, '__tw', { configurable: true, get: () => T, set: (v) => { T = v; v.freeze = true; v.noRender = true; } });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${region}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${region}: ${m.text().slice(0, 200)}`); });
  await page.goto('http://tw.test/index.html?play=1');
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 180000 });
  await page.evaluate(`(${installRef.toString()})()`);
  if (region.split(':')[0] !== 'home') {
    await page.evaluate(async (id) => {
      const tw = window.__tw, Rg = await import('/region.js');
      let done = false, err = null;
      tw.regionLoader.jump(id).then((pkg) => { window.__region = pkg; done = true; }, (e) => { err = e; });
      for (let k = 0; k < 3000 && !done && !err; k++) { tw.advance(1 / 30); await new Promise((r) => setTimeout(r, 2)); }
      if (err || !done) throw new Error(`could not reach the ${id} region: ${err ? err.message : 'timed out in ' + Rg.REGION.id}`);
      // the boat must be placed in the region before the game steps, or the loader sees it far outside and crosses back
      const a = (window.__region.approaches || [])[0] || { x: 0, z: 0 };
      tw.boat.position.set(a.x, 0, a.z); tw.boat.speed = 0; tw.player.setMode('helm');
      for (let k = 0; k < 60; k++) { tw.advance(0.25); await new Promise((r) => setTimeout(r, 2)); }
      if (Rg.REGION.id !== id) throw new Error(`the game left the ${id} region for ${Rg.REGION.id}`);
    }, region);
  }
  return { ctx, page };
}

const t0 = Date.now();
let failed = 0;
const pages = [...new Set(views.map((v) => v.page || 'home'))];
for (const region of pages) {
  let opened;
  try { opened = await openPage(region); } catch (e) { const n = views.filter((q) => (q.page || 'home') === region).length; failed += n; console.log(`FAILED to open ${region} (${n} views): ${e.message.split('\n')[0].slice(0, 240)}`); continue; }
  const { ctx, page } = opened;
  for (const v of views.filter((q) => (q.page || 'home') === region)) {
    const t = Date.now();
    try {
      const url = await page.evaluate((view) => window.__ref(view), v);
      const file = join(out, v.name + '.jpg');
      if (url) writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      else await page.screenshot({ path: file, type: 'jpeg', quality: 80, timeout: 120000 });
      console.log(`${v.name}  ${((Date.now() - t) / 1000).toFixed(1)} s`);
    } catch (e) { failed++; console.log(`FAILED ${v.name}: ${e.message.split('\n')[0].slice(0, 240)}`); }
  }
  await ctx.close();
}
await browser.close();
const shown = errors.filter((e) => !/GPU stall|AudioContext/.test(e));
console.log(`${views.length - failed} of ${views.length} pictures in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${shown.length} console errors`);
for (const e of [...new Set(shown)].slice(0, 15)) console.log('  ' + e);
if (failed) process.exitCode = 1;
