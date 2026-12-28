// Chromium (Playwright's) with the same face as firefox.mjs, for files.mjs. A frame in the page is on another site here, as it is where the game is published:
// the harder case, since the browser's own clipboard call is refused there.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
export async function open({ page: at = 'index.html', query = '', width = 960, height = 540, downloads = '' } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--site-per-process'] });
  const context = await browser.newContext({ viewport: { width, height } }), page = await context.newPage(), errors = [], warnings = [];
  await context.route('**/*', (r) => { const u = new URL(r.request().url()), f = join(ROOT, decodeURIComponent(u.pathname)); if (!/\.test$/.test(u.hostname) || !existsSync(f)) return r.fulfill({ status: 404, body: '' });
    let body = readFileSync(f); if (f.endsWith('frame.html')) body = String(body).replace("'../../index.html", "'http://game.test/index.html"); return r.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body }); });
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => (m.type() === 'error' ? errors : warnings).push(m.text()));
  page.on('download', (d) => { if (downloads) d.saveAs(join(downloads, d.suggestedFilename())).catch(() => {}); });
  await page.goto(`http://outer.test/${at}?${query}`);
  return { name: 'chromium', version: browser.version(), errors, warnings, crossFrame: true,
    ev: (fn, arg, frame = false) => (frame ? page.frames()[1] : page).evaluate(fn, arg),
    key: (c, down) => page.keyboard[down ? 'down' : 'up'](c), click: (x, y) => page.mouse.click(x, y), shot: (path) => page.screenshot({ path, type: 'jpeg', quality: 70 }),
    pick: async (path, press) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), press()]); await fc.setFiles(path); },
    close: () => browser.close() };
}
