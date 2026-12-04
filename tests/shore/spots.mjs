// node tests/shore/spots.mjs [oldWorld.js] : print where the home dock, hut, fire, rowboat and market stall land, and the
// spots on every island's dock; with a path, also with that world.js served in place of the current one, for comparing.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };
async function spots(worldFile) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()); let f = join(ROOT, decodeURIComponent(u.pathname));
    if (worldFile && u.pathname === '/world.js') f = worldFile;
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto('http://tw.test/index-shore.html?play=1');
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const w = window.__tw.world, m = window.__tw.market, f = (v) => Math.round(v * 100) / 100;
    const st = m.stall || m.stallPos || m.spot || null;
    return { dock: w.dock, hut: w.hut, fire: w.fire, deck: { y: w.dockDeck.y }, stall: st && { x: f(st.x ?? st.position?.x), z: f(st.z ?? st.position?.z) },
      obstacles: w.obstacles.length, obsList: w.obstacles.map((o) => `${f(o.x)},${f(o.z)},${f(o.r)}`), boxes: w.boxes.length, marketKeys: Object.keys(m).slice(0, 40) };
  });
  await browser.close();
  return { r, errors };
}
const now = await spots(null), brief = (x) => JSON.stringify({ ...x.r, obsList: undefined, marketKeys: undefined, errors: x.errors });
console.log('now ', brief(now));
if (process.argv[2]) {
  const then = await spots(process.argv[2]); console.log('then', brief(then));
  const A = new Set(now.r.obsList), B = new Set(then.r.obsList);
  console.log('props only now:', [...A].filter((k) => !B.has(k)).join(' ') || 'none');
  console.log('props only then:', [...B].filter((k) => !A.has(k)).join(' ') || 'none');
}
