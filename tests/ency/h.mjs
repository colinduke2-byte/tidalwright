// Encyclopedia test helper: serves the repo by routing (like tests/zone/harness.mjs) with its own screenshot folder.
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire('/opt/node-tools/node_modules/playwright/index.js')('/opt/node-tools/node_modules/playwright');
export const ROOT = new URL('../../', import.meta.url).pathname;
export const OUT = join(ROOT, 'p4shots/ency/'); mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const CLONES = `const ALL_SPECIES = () => { const base = [...(SL.ALL_SPECIES || SPECIES), ...EXTRA_SPECIES.filter((s) => !(SL.ALL_SPECIES || SPECIES).some((b) => b.id === s.id))], out = [...base], Z = ['reef','kelp','wreck','flats','open','deep'], R = ['common','common','uncommon','rare','legendary'], T = ['day','night','dusk','any'];
  for (let i = 0; out.length < (globalThis.__N || 260); i++) { const b = base[i % 14]; out.push({ ...b, id: 'x' + i, name: 'Test fish ' + (i + 1) + ' of the ' + Z[i % 6], latin: 'Testus fishus ' + i, zones: [Z[i % 6], Z[(i * 5 + 1) % 6]], rarity: R[i % 5], time: T[i % 4], depth: [1 + (i % 7), 8 + i % 40], size: [0.2 + (i % 9) * 0.1, 0.5 + (i % 9) * 0.3], facts: ['It is a test fish number ' + i + '.', 'It lives where the test says.'], encounter: false, protect: undefined }); }
  return out; };`;
export async function open(pageName = 'index-ency.html', query = 'play=1', { width = 1280, height = 720, dpr = 1, clones = false } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    let body = readFileSync(f);
    if (clones && u.pathname === '/journal.js') body = body.toString().replace(/const ALL_SPECIES = \(\) => \{ const base = SL[^\n]*\n/, CLONES + '\n');   // 112 species for scale tests
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body });
  });
  await page.goto(`http://tw.test/${pageName}?${query}`);
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
  return { browser, page, errors, ev: (fn, arg) => page.evaluate(fn, arg),
    async shot(name) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: OUT + name + '.png', timeout: 240000 }); },
    async close() { await browser.close(); } };
}
