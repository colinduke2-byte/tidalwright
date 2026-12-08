// node tests/anim/shots.mjs  ->  p4shots/anim/<name>.png : six-frame strips of the swimmers (real species shader, no game around it)
// Needs no web server: the repo is served through Playwright routing. Extra arg: a name filter.
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/anim/'; mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
export async function openStrip(query) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1800, height: 900 } }), errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('http://tw.test/**', (route) => {
    const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(`http://tw.test/tests/anim/strip.html?${query}`);
  await page.waitForFunction(() => window.__stripDone || window.__stripErr, null, { timeout: 120000 }).catch(() => {});
  return { browser, page, errors };
}
if (process.argv[1].endsWith('shots.mjs')) {
  const only = process.argv[2] || '';
  // name, query: one frame per sixth of a tail beat unless a range is given
  const SETS = [
    ['fish-reef', 'ids=muttonsnapper,emperorangel,barracuda&frames=6&range=6.283&amp=1&w=300&h=160'],
    ['fish-burst-glide', 'ids=muttonsnapper,sardine&frames=6&range=36&phase0=0&amp=1&w=300&h=160'],
    ['fish-turn', 'ids=muttonsnapper,barracuda&frames=6&range=0&amp=0.8&bends=-1,-0.5,0,0.5,1,0&w=300&h=160'],
    ['shark', 'ids=blacktip,tigershark&frames=6&range=6.283&amp=1&w=300&h=170'],
    ['shark-turn', 'ids=blacktip&frames=6&range=0&phase0=0.5&amp=0.9&bends=-1,-0.5,0,0.5,1,0&w=300&h=170'],
    ['dolphin', 'ids=dolphin&frames=6&range=6.283&amp=1&w=300&h=170'],
    ['whale', 'ids=humpback&frames=6&range=6.283&amp=1&w=300&h=170'],
    ['manta', 'ids=manta&frames=6&range=6.283&amp=1&w=300&h=200&front=manta'],
    ['manta-turn', 'ids=manta,ribbontail&frames=6&range=0&phase0=1.5&amp=0.8&bends=-1,-0.5,0,0.5,1,0&w=300&h=200'],
    ['turtle', 'ids=turtle&frames=6&range=6.283&amp=1&w=300&h=200'],
    ['turtle-front', 'ids=turtle&frames=6&range=6.283&amp=1&w=300&h=200&front=turtle'],
    ['breathe', 'ids=whaleshark,greatwhite,manta&frames=6&range=15&amp=0&w=300&h=200&zoom=head&view=side'],
    ['turtle-side', 'ids=turtle&frames=6&range=6.283&amp=1&w=300&h=200&view=side'],
  ];
  for (const [name, q] of SETS) {
    if (only && !name.includes(only)) continue;
    const { browser, page, errors } = await openStrip(q);
    await page.locator('#wrap').screenshot({ path: OUT + name + '.png' });
    console.log(name, errors.length ? 'ERRORS ' + errors.join(' | ') : 'ok');
    await browser.close();
  }
}
