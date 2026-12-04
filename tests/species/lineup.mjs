// node tests/species/lineup.mjs [new|old|both] [query]  -> p4shots/species/lineup-<src>.png (a contact sheet of every species)
// Extra query string is passed to lineup.html (e.g. "ids=sardine,tuna&w=400&h=300" or "group=reef").
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const which = process.argv[2] || 'both', extra = process.argv[3] || '', tag = process.argv[4] || '';
const OUT = ROOT + 'p4shots/species/'; mkdirSync(OUT, { recursive: true });
for (const src of which === 'both' ? ['old', 'new'] : [which]) {
  const { chromium } = await import('playwright').catch(async () => (await import('module')).createRequire(import.meta.url)('playwright'));
  const { readFileSync, existsSync } = await import('fs'); const { join, extname } = await import('path');
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
  await page.route('http://tw.test/**', (route) => {
    const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(`http://tw.test/tests/species/lineup.html?src=${src}&${extra}`);
  const n = await page.waitForFunction(() => window.__lineupDone, null, { timeout: 300000 }).then((h) => h.jsonValue()).catch(() => 0);
  const file = OUT + `lineup-${src}${tag ? '-' + tag : ''}.png`;
  await page.screenshot({ path: file, fullPage: true });
  console.log(src, n, 'species ->', file, errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
  await browser.close();
}
